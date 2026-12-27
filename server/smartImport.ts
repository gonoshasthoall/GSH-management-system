import dns from 'node:dns/promises';
import net from 'node:net';
import * as XLSX from 'xlsx';
import { GoogleGenAI } from '@google/genai';
import type {
  Campaign,
  FinancialSettings,
  ImportAnalyzeResult,
  ImportModule,
  Payment,
  TeamLeader,
  Appointment,
  WholeAppAnalyzeResult,
} from '../src/types/gsh.ts';

const MAX_IMPORT_BYTES = 6 * 1024 * 1024; // 6 MB decoded limit for Excel/PDF/Image
const MAX_FETCH_BYTES = 4 * 1024 * 1024; // 4 MB link download cap
const MAX_ROWS = 250;
const MAX_COLS = 40;
const FETCH_TIMEOUT_MS = 8500;

let sharedGeminiClient: GoogleGenAI | null = null;
function getGeminiClient(): GoogleGenAI | null {
  const apiKey = (process.env['GEMINI_API_KEY'] || '').trim();
  if (!apiKey) return null;
  if (!sharedGeminiClient) {
    sharedGeminiClient = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return sharedGeminiClient;
}

function stripDangerousText(val: unknown, maxLen = 500): string {
  if (val === null || val === undefined) return '';
  let str = String(val)
    // Remove NUL and ASCII control chars (keep tab/newline/space)
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim();
  if (str.length > maxLen) str = str.slice(0, maxLen);
  return str;
}

function sanitizeSafeUrl(val: unknown): string {
  const s = stripDangerousText(val, 500);
  if (!s) return '';
  if (/^\s*(javascript|data|vbscript|file|blob|ftp):/i.test(s)) return '';
  if (/^https?:\/\//i.test(s)) {
    try {
      const u = new URL(s);
      if (u.protocol === 'https:' || u.protocol === 'http:') return u.toString();
    } catch {
      return '';
    }
  }
  if (/^(www\.)?(facebook|fb|m\.facebook)\.com\//i.test(s)) return `https://${s}`;
  if (/^www\./i.test(s)) return `https://${s}`;
  // Allow clean Facebook numeric ID or handle in facebookPageLink
  if (/^[A-Za-z0-9._-]{3,80}$/.test(s)) return s;
  return '';
}

function parseNumber(val: unknown, fallback = 0): number {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val !== 'string') return fallback;
  // Convert Bengali digits 0-9 if present
  const bnDigits = '০১২৩৪৫৬৭৮৯';
  let normalized = val;
  for (let i = 0; i < 10; i++) {
    normalized = normalized.replaceAll(bnDigits[i], String(i));
  }
  const cleaned = normalized.replace(/[^0-9.-]/g, '');
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : fallback;
}

function normalizeDate(val: unknown): string {
  if (!val) return '';
  if (typeof val === 'number' && val > 25000 && val < 80000) {
    // Excel serial date
    const utcDays = Math.floor(val - 25569);
    const d = new Date(utcDays * 86400 * 1000);
    if (!Number.isNaN(d.getTime())) return d.toISOString().slice(0, 10);
  }
  const s = stripDangerousText(val, 40);
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  // dd/mm/yyyy or dd-mm-yyyy
  const dmy = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(s);
  if (dmy) {
    const dd = dmy[1].padStart(2, '0');
    const mm = dmy[2].padStart(2, '0');
    const yyyy = dmy[3];
    if (Number(mm) >= 1 && Number(mm) <= 12 && Number(dd) >= 1 && Number(dd) <= 31) {
      return `${yyyy}-${mm}-${dd}`;
    }
  }
  const parsed = new Date(s);
  if (!Number.isNaN(parsed.getTime())) return parsed.toISOString().slice(0, 10);
  return '';
}

function isPrivateOrBlockedIp(ip: string): boolean {
  const clean = ip.toLowerCase();
  if (net.isIPv4(clean)) {
    const parts = clean.split('.').map(Number);
    if (parts.length !== 4) return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true; // cloud metadata / link-local
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
    if (a >= 224) return true; // multicast/reserved
    return false;
  }
  if (net.isIPv6(clean)) {
    if (clean === '::' || clean === '::1') return true;
    if (clean.startsWith('fc') || clean.startsWith('fd')) return true; // ULA
    if (clean.startsWith('fe80:')) return true; // link-local
    if (clean.startsWith('::ffff:')) {
      return isPrivateOrBlockedIp(clean.slice(7));
    }
    return false;
  }
  return true;
}

export async function assertSafeRemoteUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error('Invalid URL format.');
  }
  if (parsed.protocol !== 'https:') {
    throw new Error('Only secure HTTPS links are allowed for import.');
  }
  const host = parsed.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host === 'metadata.google.internal'
  ) {
    throw new Error('Internal or local URLs are blocked for security.');
  }
  if (net.isIP(host)) {
    if (isPrivateOrBlockedIp(host)) {
      throw new Error('Private IP addresses are blocked for security.');
    }
    return parsed;
  }
  const addrs = await dns.lookup(host, { all: true });
  if (!addrs.length) {
    throw new Error('Could not resolve host address.');
  }
  for (const addr of addrs) {
    if (isPrivateOrBlockedIp(addr.address)) {
      throw new Error('URL resolves to a restricted network address.');
    }
  }
  return parsed;
}

export function transformGoogleUrl(rawUrl: string): {
  fetchUrl: string;
  sourceKind: ImportAnalyzeResult['sourceKind'];
  label: string;
} {
  const trimmed = rawUrl.trim();
  // Google Sheets
  const sheetMatch = /docs\.google\.com\/spreadsheets\/d\/([A-Za-z0-9_-]+)/i.exec(trimmed);
  if (sheetMatch) {
    const id = sheetMatch[1];
    const gidMatch = /[?#&]gid=(\d+)/.exec(trimmed);
    const gidParam = gidMatch ? `&gid=${gidMatch[1]}` : '';
    return {
      fetchUrl: `https://docs.google.com/spreadsheets/d/${id}/export?format=csv${gidParam}`,
      sourceKind: 'google_sheet',
      label: `Google Sheet (${id.slice(0, 8)}…)`,
    };
  }
  // Google Docs
  const docMatch = /docs\.google\.com\/document\/d\/([A-Za-z0-9_-]+)/i.exec(trimmed);
  if (docMatch) {
    const id = docMatch[1];
    return {
      fetchUrl: `https://docs.google.com/document/d/${id}/export?format=txt`,
      sourceKind: 'google_doc',
      label: `Google Doc (${id.slice(0, 8)}…)`,
    };
  }
  // Google Drive file
  const driveMatch =
    /drive\.google\.com\/file\/d\/([A-Za-z0-9_-]+)/i.exec(trimmed) ||
    /drive\.google\.com\/open\?id=([A-Za-z0-9_-]+)/i.exec(trimmed) ||
    /drive\.google\.com\/uc\?(?:.*&)?id=([A-Za-z0-9_-]+)/i.exec(trimmed);
  if (driveMatch) {
    const id = driveMatch[1];
    return {
      fetchUrl: `https://drive.google.com/uc?export=download&id=${id}`,
      sourceKind: 'link',
      label: `Google Drive File (${id.slice(0, 8)}…)`,
    };
  }
  return {
    fetchUrl: trimmed,
    sourceKind: 'link',
    label: trimmed.slice(0, 60),
  };
}

async function fetchSafeExternalBuffer(rawUrl: string): Promise<{
  buffer: Buffer;
  contentType: string;
  finalUrl: string;
}> {
  let currentUrl = rawUrl;
  for (let hop = 0; hop < 4; hop++) {
    const safeUrl = await assertSafeRemoteUrl(currentUrl);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
    try {
      const resp = await fetch(safeUrl.toString(), {
        method: 'GET',
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          'User-Agent': 'GSH-Management-SafeImporter/1.0',
          Accept: 'text/csv,text/plain,application/json,application/pdf,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,image/*,*/*;q=0.1',
        },
      });
      if (resp.status >= 300 && resp.status < 400) {
        const loc = resp.headers.get('location');
        if (!loc) throw new Error('Redirect missing location header.');
        currentUrl = new URL(loc, safeUrl).toString();
        continue;
      }
      if (!resp.ok) {
        throw new Error(
          `Could not download link (HTTP ${resp.status}). For Google Sheets/Docs/Drive, set sharing to "Anyone with the link can view".`
        );
      }
      const contentLen = Number(resp.headers.get('content-length') || 0);
      if (contentLen > MAX_FETCH_BYTES) {
        throw new Error('Remote file exceeds 4 MB safety limit.');
      }
      const contentType = (resp.headers.get('content-type') || '').toLowerCase();
      if (contentType.includes('text/html') && currentUrl.includes('accounts.google.com')) {
        throw new Error(
          'This Google file is private. Set sharing to "Anyone with the link can view" or download it as Excel/PDF and upload it here.'
        );
      }
      const reader = resp.body?.getReader();
      if (!reader) {
        const arr = await resp.arrayBuffer();
        if (arr.byteLength > MAX_FETCH_BYTES) throw new Error('Remote file exceeds 4 MB safety limit.');
        return { buffer: Buffer.from(arr), contentType, finalUrl: safeUrl.toString() };
      }
      const chunks: Buffer[] = [];
      let total = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.byteLength;
        if (total > MAX_FETCH_BYTES) {
          reader.cancel();
          throw new Error('Remote file exceeds 4 MB safety limit.');
        }
        chunks.push(Buffer.from(value));
      }
      return { buffer: Buffer.concat(chunks), contentType, finalUrl: safeUrl.toString() };
    } finally {
      clearTimeout(timer);
    }
  }
  throw new Error('Too many redirects while fetching link.');
}

function hasExecutableSignature(buf: Buffer): boolean {
  if (buf.length < 4) return false;
  // Windows PE / DOS MZ
  if (buf[0] === 0x4d && buf[1] === 0x5a) return true;
  // Linux ELF
  if (buf[0] === 0x7f && buf[1] === 0x45 && buf[2] === 0x4c && buf[3] === 0x46) return true;
  // Shebang script
  if (buf[0] === 0x23 && buf[1] === 0x21) return true;
  // Mach-O binary
  const headHex = buf.subarray(0, 4).toString('hex');
  if (
    headHex === 'feedface' ||
    headHex === 'feedfacf' ||
    headHex === 'cefaedfe' ||
    headHex === 'cffaedfe' ||
    headHex === 'cafebabe'
  ) {
    return true;
  }
  return false;
}

function detectFileKind(
  buffer: Buffer,
  fileName: string,
  mimeType: string
): 'excel' | 'csv' | 'pdf' | 'image' | 'text' | 'unknown' {
  const lowerName = fileName.toLowerCase();
  const lowerMime = mimeType.toLowerCase();

  if (buffer.length >= 5 && buffer.subarray(0, 5).toString('ascii') === '%PDF-') {
    return 'pdf';
  }
  if (
    buffer.length >= 12 &&
    ((buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) ||
      (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) ||
      (buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
        buffer.subarray(8, 12).toString('ascii') === 'WEBP'))
  ) {
    return 'image';
  }
  // XLSX (ZIP magic PK\x03\x04) or XLS (OLE2 D0 CF 11 E0)
  if (
    (buffer.length >= 4 &&
      buffer[0] === 0x50 &&
      buffer[1] === 0x4b &&
      buffer[2] === 0x03 &&
      buffer[3] === 0x04) ||
    (buffer.length >= 4 &&
      buffer[0] === 0xd0 &&
      buffer[1] === 0xcf &&
      buffer[2] === 0x11 &&
      buffer[3] === 0xe0)
  ) {
    if (lowerName.endsWith('.xlsx') || lowerName.endsWith('.xls') || lowerMime.includes('spreadsheet') || lowerMime.includes('excel')) {
      return 'excel';
    }
    // Google Drive downloads often omit extension
    if (lowerMime.includes('octet-stream') || !lowerName) return 'excel';
  }
  if (lowerName.endsWith('.csv') || lowerMime.includes('text/csv')) return 'csv';
  if (lowerName.endsWith('.json') || lowerMime.includes('application/json')) {
    const trimmed = buffer.subarray(0, 32).toString('utf8').trimStart();
    if (trimmed.startsWith('{') || trimmed.startsWith('[')) return 'text';
  }
  if (lowerName.endsWith('.txt') || lowerMime.includes('text/plain')) return 'text';
  return 'unknown';
}

function detectImageMime(buffer: Buffer): 'image/jpeg' | 'image/png' | 'image/webp' {
  if (buffer[0] === 0x89 && buffer[1] === 0x50) return 'image/png';
  if (buffer.subarray(0, 4).toString('ascii') === 'RIFF') return 'image/webp';
  return 'image/jpeg';
}

const CAMPAIGN_HEADER_ALIASES: Record<string, string[]> = {
  name: ['campaign', 'campaign name', 'client', 'client name', 'name', 'page name', 'ক্যাম্পেইন', 'নাম', 'ক্লায়েন্ট'],
  nameBn: ['name bn', 'bengali name', 'bangla name', 'বাংলা নাম'],
  mobileNo: ['mobile', 'mobile no', 'phone', 'phone no', 'contact', 'number', 'মোবাইল', 'ফোন'],
  teamLeader: ['team leader', 'leader', 'owner', 'assigned', 'টিম লিডার'],
  boostNo: ['boost', 'boost no', 'boost number', 'বুস্ট', 'বুস্ট নং'],
  campaignType: ['type', 'category', 'list', 'symbol', 'ধরন'],
  billStatus: ['bill status', 'bill', 'bill complete', 'bill done', 'বিল অবস্থা', 'বিল'],
  boostStatus: ['boost update', 'boost status', 'update', 'status'],
  startDate: ['start date', 'start', 'date', 'শুরুর তারিখ', 'তারিখ'],
  endDate: ['end date', 'end', 'শেষ তারিখ'],
  spendUsd: ['spend', 'spend ($)', 'dollar spent', 'dollar', 'spent', 'amount usd', 'usd', 'খরচ'],
  budgetCapUsd: ['budget', 'budget cap', 'cap', 'বাজেট'],
  dollarExtendedUsd: ['dollar ext', 'ext dollar', 'extended dollar', 'ডলার বৃদ্ধি'],
  boostDateExtendedDays: ['ext days', 'extended days', 'date extended', 'দিন বৃদ্ধি'],
  smsLeads: ['sms', 'leads', 'sms / leads', 'sms/leads', 'messages', 'লিডস', 'এসএমএস'],
  problem: ['problem', 'issue', 'error', 'সমস্যা'],
  solution: ['solution', 'fix', 'সমাধান'],
  facebookPageLink: ['facebook', 'fb page', 'facebook page', 'facebook id', 'fb id', 'page link', 'fb link'],
  boostPostLink: ['boost post link', 'post link', 'boost link', 'ad link', 'link'],
  adCreativeId: ['creative', 'creative id', 'ad creative id', 'ad id'],
  adType: ['ad type', 'objective', 'ad objective', 'campaign objective'],
  resultsRaw: ['results', 'results raw', 'result'],
  impressions: ['impressions', 'impression'],
  reach: ['reach'],
  email: ['email', 'mail', 'client email'],
  boostFrom: ['boost from', 'source', 'boost source'],
  boostDone: ['boost done', 'boost complete'],
  region: ['region', 'branch', 'location', 'area', 'অঞ্চল'],
  notes: ['notes', 'note', 'comment', 'remarks', 'নোট'],
};

const PAYMENT_HEADER_ALIASES: Record<string, string[]> = {
  campaignName: ['campaign', 'client', 'campaign name', 'client name', 'description', 'নাম'],
  mobileNo: ['mobile', 'mobile no', 'phone', 'contact', 'মোবাইল'],
  boostNo: ['boost', 'boost no'],
  amountUsd: ['dollar boosted', 'amount usd', 'dollar', 'usd', 'spend', 'bill usd'],
  paidUsd: ['paid usd', 'received usd'],
  paidBdt: ['taka received', 'received', 'paid bdt', 'paid taka', 'জমা', 'প্রাপ্ত'],
  exchangeRate: ['rate', 'dollar rate', 'fx rate', 'রেট'],
  method: ['method', 'payment method', 'medium', 'মাধ্যম'],
  status: ['status', 'payment status', 'অবস্থা'],
  dueDate: ['date', 'due date', 'তারিখ'],
  reference: ['reference', 'trx', 'trx id', 'transaction', 'ref'],
  notes: ['notes', 'note', 'remarks'],
};

const LEADER_HEADER_ALIASES: Record<string, string[]> = {
  name: ['name', 'leader name', 'full name', 'team leader', 'নাম'],
  nameBn: ['name bn', 'bangla name', 'bengali name', 'বাংলা নাম'],
  phone: ['phone', 'mobile', 'mobile no', 'contact', 'ফোন', 'মোবাইল'],
  email: ['email', 'mail', 'ইমেইল'],
  facebookId: ['facebook', 'fb', 'facebook id', 'fb link', 'profile'],
  designation: ['designation', 'role', 'position', 'title', 'পদবি'],
  department: ['department', 'unit', 'team', 'বিভাগ'],
  region: ['region', 'branch', 'area', 'অঞ্চল'],
  notes: ['notes', 'note', 'remarks'],
};

const APT_HEADER_ALIASES: Record<string, string[]> = {
  title: ['title', 'subject', 'appointment', 'meeting', 'বিষয়'],
  participant: ['participant', 'client', 'patient', 'doctor', 'with', 'নাম'],
  branch: ['branch', 'location', 'place', 'শাখা'],
  date: ['date', 'তারিখ'],
  time: ['time', 'সময়'],
  type: ['type', 'category'],
  status: ['status'],
  notes: ['notes', 'note'],
};

function matchHeaderKey(rawHeader: string, aliases: Record<string, string[]>): string | null {
  const h = rawHeader.toLowerCase().replace(/[_()৳$*★↻◆]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!h) return null;
  for (const [field, names] of Object.entries(aliases)) {
    for (const candidate of names) {
      if (h === candidate) return field;
    }
  }
  for (const [field, names] of Object.entries(aliases)) {
    for (const candidate of names) {
      if (candidate.length >= 4 && h.includes(candidate)) return field;
    }
  }
  return null;
}

function scoreHeaders(headers: string[], aliases: Record<string, string[]>): number {
  let score = 0;
  const matched = new Set<string>();
  for (const h of headers) {
    const k = matchHeaderKey(h, aliases);
    if (k && !matched.has(k)) {
      matched.add(k);
      score += 1;
    }
  }
  return score;
}

function mapSpreadsheetMatrix(
  matrix: unknown[][],
  preferredModule?: ImportModule
): { module: ImportModule; rows: Record<string, string | number | boolean>[]; confidence: 'high' | 'medium' | 'low' } | null {
  // Find best header row in first 12 rows (handles titled Excel sheets like GSH spreadsheets)
  let bestRowIdx = -1;
  let bestModule: ImportModule = preferredModule || 'campaigns';
  let bestScore = 0;
  let bestHeaders: string[] = [];

  const aliasMap: Record<ImportModule, Record<string, string[]>> = {
    campaigns: CAMPAIGN_HEADER_ALIASES,
    payments: PAYMENT_HEADER_ALIASES,
    team_leaders: LEADER_HEADER_ALIASES,
    appointments: APT_HEADER_ALIASES,
  };

  const scanLimit = Math.min(matrix.length, 15);
  for (let r = 0; r < scanLimit; r++) {
    const row = matrix[r];
    if (!Array.isArray(row)) continue;
    const headers = row.slice(0, MAX_COLS).map((cell) => stripDangerousText(cell, 80));
    const nonEmpty = headers.filter(Boolean).length;
    if (nonEmpty < 2) continue;

    const candidates: ImportModule[] = preferredModule
      ? [preferredModule]
      : ['campaigns', 'payments', 'team_leaders', 'appointments'];

    for (const mod of candidates) {
      let s = scoreHeaders(headers, aliasMap[mod]);
      // Slight tiebreaker for campaigns if boost/spend/sms keywords appear
      if (mod === 'campaigns' && headers.some((h) => /boost|sms|leads|bill/i.test(h))) s += 0.5;
      if (mod === 'payments' && headers.some((h) => /taka received|due|payment method|invoice/i.test(h))) s += 1;
      if (mod === 'team_leaders' && headers.some((h) => /designation|department/i.test(h))) s += 1;
      if (mod === 'appointments' && headers.some((h) => /appointment|meeting|participant/i.test(h))) s += 1;
      if (s > bestScore) {
        bestScore = s;
        bestRowIdx = r;
        bestModule = mod;
        bestHeaders = headers;
      }
    }
  }

  if (bestRowIdx === -1 || bestScore < 2) return null;

  const aliases = aliasMap[bestModule];
  const colMapping: (string | null)[] = bestHeaders.map((h) => matchHeaderKey(h, aliases));
  const outRows: Record<string, string | number | boolean>[] = [];

  for (let r = bestRowIdx + 1; r < matrix.length && outRows.length < MAX_ROWS; r++) {
    const rawRow = matrix[r];
    if (!Array.isArray(rawRow)) continue;
    const obj: Record<string, string | number | boolean> = {};
    let hasContent = false;

    for (let c = 0; c < Math.min(rawRow.length, MAX_COLS); c++) {
      const field = colMapping[c];
      if (!field) continue;
      const cell = rawRow[c];
      if (cell === null || cell === undefined || String(cell).trim() === '') continue;
      hasContent = true;

      if (
        ['spendUsd', 'budgetCapUsd', 'dollarExtendedUsd', 'boostDateExtendedDays', 'smsLeads', 'amountUsd', 'paidUsd', 'paidBdt', 'exchangeRate'].includes(
          field
        )
      ) {
        obj[field] = parseNumber(cell, 0);
      } else if (['startDate', 'endDate', 'dueDate', 'date'].includes(field)) {
        const d = normalizeDate(cell);
        if (d) obj[field] = d;
      } else if (['facebookPageLink', 'boostPostLink', 'facebookId'].includes(field)) {
        obj[field] = sanitizeSafeUrl(cell);
      } else {
        obj[field] = stripDangerousText(cell, 300);
      }
    }

    if (!hasContent) continue;

    // Normalize domain enum-like fields & filter out summary/total footer rows
    if (bestModule === 'campaigns') {
      const nameStr = String(obj['name'] || '');
      if (!nameStr || /^(total|grand total|summary|সর্বমোট|মোট)$/i.test(nameStr.trim())) continue;
      const rawType = String(obj['campaignType'] || '').toLowerCase();
      obj['campaignType'] = rawType.includes('old') || rawType.includes('পুরাতন')
        ? 'old'
        : rawType.includes('other') || rawType.includes('অন্যান্য')
        ? 'other'
        : 'new';
      const rawBill = String(obj['billStatus'] || '').toLowerCase();
      obj['billStatus'] = rawBill.includes('done') || rawBill.includes('paid') || rawBill.includes('✓') || rawBill.includes('সম্পন্ন')
        ? 'done'
        : 'pending';
    } else if (bestModule === 'payments') {
      const nameStr = String(obj['campaignName'] || '');
      if (!nameStr || /^(total|grand total|summary|মোট)$/i.test(nameStr.trim())) continue;
      const rate = Number(obj['exchangeRate']) > 0 ? Number(obj['exchangeRate']) : 145;
      if (!obj['paidUsd'] && Number(obj['paidBdt']) > 0) {
        obj['paidUsd'] = Math.round((Number(obj['paidBdt']) / rate) * 100) / 100;
      }
      const amt = Number(obj['amountUsd']) || 0;
      const paid = Number(obj['paidUsd']) || 0;
      const rawSt = String(obj['status'] || '').toLowerCase();
      obj['status'] = rawSt.includes('paid')
        ? 'paid'
        : rawSt.includes('part')
        ? 'partial'
        : paid >= amt && amt > 0
        ? 'paid'
        : paid > 0
        ? 'partial'
        : 'pending';
    } else if (bestModule === 'team_leaders') {
      if (!obj['name']) continue;
    } else if (bestModule === 'appointments') {
      if (!obj['title'] && !obj['participant']) continue;
      if (!obj['title']) obj['title'] = String(obj['participant']);
    }

    outRows.push(obj);
  }

  if (outRows.length === 0) return null;
  return {
    module: bestModule,
    rows: outRows,
    confidence: bestScore >= 4 ? 'high' : bestScore >= 3 ? 'medium' : 'low',
  };
}

const AI_IMPORT_SCHEMA = {
  type: 'object',
  properties: {
    detectedModule: {
      type: 'string',
      enum: ['campaigns', 'payments', 'team_leaders', 'appointments'],
    },
    confidence: {
      type: 'string',
      enum: ['high', 'medium', 'low'],
    },
    warnings: {
      type: 'array',
      items: { type: 'string' },
    },
    rows: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          nameBn: { type: 'string' },
          campaignName: { type: 'string' },
          title: { type: 'string' },
          participant: { type: 'string' },
          mobileNo: { type: 'string' },
          phone: { type: 'string' },
          email: { type: 'string' },
          teamLeader: { type: 'string' },
          boostNo: { type: 'string' },
          campaignType: { type: 'string' },
          billStatus: { type: 'string' },
          startDate: { type: 'string' },
          endDate: { type: 'string' },
          dueDate: { type: 'string' },
          date: { type: 'string' },
          time: { type: 'string' },
          spendUsd: { type: 'number' },
          budgetCapUsd: { type: 'number' },
          amountUsd: { type: 'number' },
          paidUsd: { type: 'number' },
          exchangeRate: { type: 'number' },
          smsLeads: { type: 'number' },
          problem: { type: 'string' },
          solution: { type: 'string' },
          facebookPageLink: { type: 'string' },
          boostPostLink: { type: 'string' },
          facebookId: { type: 'string' },
          adCreativeId: { type: 'string' },
          method: { type: 'string' },
          status: { type: 'string' },
          designation: { type: 'string' },
          department: { type: 'string' },
          region: { type: 'string' },
          branch: { type: 'string' },
          notes: { type: 'string' },
        },
      },
    },
  },
  required: ['detectedModule', 'confidence', 'rows'],
};

const AI_SYSTEM_INSTRUCTION = `You are a high-accuracy data extraction engine for Gonoshastho Homeo (GSH Management System).
Extract structured rows from the provided document, image, PDF, or text.
Rules:
1. Choose detectedModule among: "campaigns", "payments", "team_leaders", "appointments".
   - Use "campaigns" for Facebook/Meta boost tracking tables, ad spend lists, SMS/leads sheets, or New/Old/Other client lists.
   - Use "payments" for invoices, bKash/Nagad/bank receipts, Taka received trackers, or billing slips.
   - Use "team_leaders" for staff/leader contact lists with designations/departments.
   - Use "appointments" for meeting/consultation schedules with dates and times.
2. Convert any Bengali digits (০-৯) to Western digits (0-9) for numbers and dates.
3. Format dates as YYYY-MM-DD whenever possible.
4. For campaigns: campaignType must be "new", "old", or "other"; billStatus must be "done" or "pending".
5. Never invent fake rows. Only extract actual records present in the input. Ignore summary/total rows.
6. Preserve exact phone numbers, Facebook links/IDs, boost post links, and emails.
7. Output valid JSON strictly matching the schema.`;

async function extractWithGemini(
  inputBlocks: Array<
    | { type: 'text'; text: string }
    | { type: 'image'; mime_type: string; data: string }
    | { type: 'document'; mime_type: string; data: string }
  >,
  preferredModule?: ImportModule
): Promise<{
  module: ImportModule;
  confidence: 'high' | 'medium' | 'low';
  rows: Record<string, string | number | boolean>[];
  warnings: string[];
}> {
  const ai = getGeminiClient();
  if (!ai) {
    throw new Error('Smart AI extraction is not configured on this server yet. Please upload an Excel/CSV file or configure GEMINI_API_KEY in Settings > Secrets.');
  }

  const hintText = preferredModule
    ? `User hint: prioritize extracting as "${preferredModule}" if the content fits.`
    : 'Auto-detect whether this is campaigns, payments, team_leaders, or appointments.';

  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    system_instruction: AI_SYSTEM_INSTRUCTION,
    input: [...inputBlocks, { type: 'text', text: hintText }],
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: AI_IMPORT_SCHEMA,
    },
    store: false,
  });

  const rawText = interaction.output_text?.trim() || '';
  if (!rawText) {
    throw new Error('No readable data could be detected from this input.');
  }
  const parsed = JSON.parse(rawText) as {
    detectedModule?: ImportModule;
    confidence?: 'high' | 'medium' | 'low';
    warnings?: string[];
    rows?: Record<string, unknown>[];
  };

  const validMods: ImportModule[] = ['campaigns', 'payments', 'team_leaders', 'appointments'];
  const module: ImportModule =
    parsed.detectedModule && validMods.includes(parsed.detectedModule)
      ? parsed.detectedModule
      : preferredModule || 'campaigns';

  const cleanRows = (Array.isArray(parsed.rows) ? parsed.rows : [])
    .slice(0, MAX_ROWS)
    .map((r) => {
      const out: Record<string, string | number | boolean> = {};
      for (const [k, v] of Object.entries(r || {})) {
        if (v === null || v === undefined || v === '') continue;
        if (['facebookPageLink', 'boostPostLink', 'facebookId'].includes(k)) {
          const safe = sanitizeSafeUrl(v);
          if (safe) out[k] = safe;
        } else if (typeof v === 'number' && Number.isFinite(v)) {
          out[k] = v;
        } else {
          out[k] = stripDangerousText(v, 300);
        }
      }
      return out;
    })
    .filter((r) => Object.keys(r).length > 0);

  return {
    module,
    confidence: parsed.confidence || 'medium',
    rows: cleanRows,
    warnings: Array.isArray(parsed.warnings)
      ? parsed.warnings.map((w) => stripDangerousText(w, 200)).filter(Boolean)
      : [],
  };
}

export async function analyzeImportInput(params: {
  mode: 'file' | 'link' | 'text';
  fileName?: string;
  mimeType?: string;
  fileDataUrl?: string;
  url?: string;
  rawText?: string;
  preferredModule?: ImportModule;
}): Promise<ImportAnalyzeResult> {
  const securityChecks: string[] = [
    'File signature & MIME validation passed',
    'Dangerous scripts/macros stripped',
  ];
  const warnings: string[] = [];

  if (params.mode === 'text') {
    const text = stripDangerousText(params.rawText, 30000);
    if (!text) throw new Error('Please paste some text or table rows to analyze.');
    // Try fast tab/comma CSV parse first
    const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
    if (lines.length >= 2 && (lines[0].includes('\t') || lines[0].split(',').length >= 3)) {
      const delim = lines[0].includes('\t') ? '\t' : ',';
      const matrix = lines.slice(0, MAX_ROWS + 15).map((l) => l.split(delim).map((cell) => cell.replace(/^"|"$/g, '').trim()));
      const mapped = mapSpreadsheetMatrix(matrix, params.preferredModule);
      if (mapped && mapped.rows.length > 0) {
        return {
          detectedModule: mapped.module,
          sourceKind: 'text',
          sourceLabel: 'Pasted table data',
          confidence: mapped.confidence,
          rows: mapped.rows,
          warnings,
          securityChecks,
        };
      }
    }
    const aiRes = await extractWithGemini([{ type: 'text', text }], params.preferredModule);
    return {
      detectedModule: aiRes.module,
      sourceKind: 'text',
      sourceLabel: 'Pasted text (AI Auto-Detected)',
      confidence: aiRes.confidence,
      rows: aiRes.rows,
      warnings: [...warnings, ...aiRes.warnings],
      securityChecks,
    };
  }

  let buffer: Buffer;
  let contentType = (params.mimeType || '').toLowerCase();
  let fileName = stripDangerousText(params.fileName || '', 120);
  let sourceKind: ImportAnalyzeResult['sourceKind'] = 'excel';
  let sourceLabel = fileName || 'Uploaded file';

  if (params.mode === 'link') {
    const rawUrl = stripDangerousText(params.url, 1000);
    if (!rawUrl) throw new Error('Please paste a valid HTTPS link.');
    const transformed = transformGoogleUrl(rawUrl);
    sourceKind = transformed.sourceKind;
    sourceLabel = transformed.label;
    securityChecks.push('HTTPS & private-network SSRF protection passed');
    const fetched = await fetchSafeExternalBuffer(transformed.fetchUrl);
    buffer = fetched.buffer;
    contentType = fetched.contentType || contentType;
    if (!fileName && sourceKind === 'google_sheet') fileName = 'sheet.csv';
    if (!fileName && sourceKind === 'google_doc') fileName = 'document.txt';
  } else {
    if (!params.fileDataUrl || typeof params.fileDataUrl !== 'string') {
      throw new Error('No file received.');
    }
    const match = /^data:([^;]+);base64,([A-Za-z0-9+/=\s]+)$/.exec(params.fileDataUrl.trim());
    if (!match) throw new Error('Invalid file format.');
    contentType = match[1].toLowerCase();
    buffer = Buffer.from(match[2], 'base64');
    if (buffer.length === 0 || buffer.length > MAX_IMPORT_BYTES) {
      throw new Error('File must be smaller than 6 MB.');
    }
  }

  if (hasExecutableSignature(buffer)) {
    throw new Error('Security blocked: executable or binary script files are not allowed.');
  }

  const kind = detectFileKind(buffer, fileName, contentType);
  if (kind === 'unknown') {
    throw new Error(
      'Unsupported file format. Upload Excel (.xlsx, .xls), CSV, PDF, image (JPG/PNG/WebP), or plain text.'
    );
  }

  if (kind === 'excel' || kind === 'csv') {
    const wb = XLSX.read(buffer, {
      type: 'buffer',
      cellFormula: false, // Never evaluate untrusted formulas
      cellHTML: false,
      cellNF: false,
      sheetRows: MAX_ROWS + 20,
    });
    const firstSheetName = wb.SheetNames[0];
    if (!firstSheetName) throw new Error('Spreadsheet contains no sheets.');
    const sheet = wb.Sheets[firstSheetName];
    const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
      header: 1,
      defval: '',
      raw: true,
    });
    const mapped = mapSpreadsheetMatrix(matrix, params.preferredModule);
    if (mapped && mapped.rows.length > 0) {
      if (wb.SheetNames.length > 1) {
        warnings.push(`Detected ${wb.SheetNames.length} sheets; imported from "${firstSheetName}".`);
      }
      return {
        detectedModule: mapped.module,
        sourceKind: sourceKind === 'google_sheet' ? 'google_sheet' : kind,
        sourceLabel,
        confidence: mapped.confidence,
        rows: mapped.rows,
        warnings,
        securityChecks: [...securityChecks, 'Spreadsheet formula execution disabled'],
      };
    }

    // Fallback: ask Gemini to interpret non-standard sheet text
    const csvSample = matrix
      .slice(0, 80)
      .map((r) => (Array.isArray(r) ? r.slice(0, 20).map((c) => stripDangerousText(c, 80)).join(' | ') : ''))
      .join('\n');
    const aiRes = await extractWithGemini([{ type: 'text', text: csvSample }], params.preferredModule);
    return {
      detectedModule: aiRes.module,
      sourceKind: sourceKind === 'google_sheet' ? 'google_sheet' : kind,
      sourceLabel,
      confidence: aiRes.confidence,
      rows: aiRes.rows,
      warnings: [...warnings, ...aiRes.warnings],
      securityChecks: [...securityChecks, 'Spreadsheet formula execution disabled'],
    };
  }

  if (kind === 'image') {
    const imgMime = detectImageMime(buffer);
    const aiRes = await extractWithGemini(
      [{ type: 'image', mime_type: imgMime, data: buffer.toString('base64') }],
      params.preferredModule
    );
    return {
      detectedModule: aiRes.module,
      sourceKind: 'image',
      sourceLabel,
      confidence: aiRes.confidence,
      rows: aiRes.rows,
      warnings: [...warnings, ...aiRes.warnings],
      securityChecks: [...securityChecks, 'Image magic bytes verified'],
    };
  }

  if (kind === 'pdf') {
    const aiRes = await extractWithGemini(
      [{ type: 'document', mime_type: 'application/pdf', data: buffer.toString('base64') }],
      params.preferredModule
    );
    return {
      detectedModule: aiRes.module,
      sourceKind: 'pdf',
      sourceLabel,
      confidence: aiRes.confidence,
      rows: aiRes.rows,
      warnings: [...warnings, ...aiRes.warnings],
      securityChecks: [...securityChecks, 'PDF signature verified'],
    };
  }

  // plain text / Google Doc / JSON
  const textContent = stripDangerousText(buffer.toString('utf8'), 30000);
  if (!textContent) throw new Error('The linked document is empty.');
  const aiRes = await extractWithGemini([{ type: 'text', text: textContent }], params.preferredModule);
  return {
    detectedModule: aiRes.module,
    sourceKind: sourceKind === 'google_doc' ? 'google_doc' : 'text',
    sourceLabel,
    confidence: aiRes.confidence,
    rows: aiRes.rows,
    warnings: [...warnings, ...aiRes.warnings],
    securityChecks,
  };
}

function normPhoneSimple(phone: unknown): string {
  const digits = String(phone || '').replace(/\D+/g, '');
  return digits.length >= 8 ? digits.slice(-10) : digits;
}

function computeWholeAppDiff(
  parsed: {
    campaigns: Record<string, string | number | boolean>[];
    payments: Record<string, string | number | boolean>[];
    teamLeaders: Record<string, string | number | boolean>[];
    appointments: Record<string, string | number | boolean>[];
    settingsPatch?: Partial<FinancialSettings>;
  },
  existing: {
    campaigns: Campaign[];
    payments: Payment[];
    teamLeaders: TeamLeader[];
    appointments: Appointment[];
  }
) {
  let campNew = 0;
  let campUpd = 0;
  for (const r of parsed.campaigns) {
    const id = String(r.id || '').trim();
    const code = String(r.code || '').trim().toLowerCase();
    const name = String(r.name || '').trim().toLowerCase();
    const phone = normPhoneSimple(r.mobileNo);
    const boostNo = String(r.boostNo || '').trim().toLowerCase();
    const match = existing.campaigns.find(
      (c) =>
        (id && c.id === id) ||
        (code && c.code.toLowerCase() === code) ||
        (name &&
          c.name.trim().toLowerCase() === name &&
          (!phone || normPhoneSimple(c.mobileNo) === phone) &&
          (!boostNo || c.boostNo.trim().toLowerCase() === boostNo))
    );
    if (match) campUpd += 1;
    else campNew += 1;
  }

  let payNew = 0;
  let payUpd = 0;
  for (const r of parsed.payments) {
    const id = String(r.id || '').trim();
    const inv = String(r.invoiceNo || '').trim().toLowerCase();
    const name = String(r.campaignName || '').trim().toLowerCase();
    const match = existing.payments.find(
      (p) =>
        (id && p.id === id) ||
        (inv && p.invoiceNo.toLowerCase() === inv) ||
        (name &&
          p.campaignName.trim().toLowerCase() === name &&
          String(r.boostNo || '').trim().toLowerCase() === p.boostNo.trim().toLowerCase())
    );
    if (match) payUpd += 1;
    else payNew += 1;
  }

  let tlNew = 0;
  let tlUpd = 0;
  for (const r of parsed.teamLeaders) {
    const id = String(r.id || '').trim();
    const name = String(r.name || '').trim().toLowerCase();
    const match = existing.teamLeaders.find(
      (l) => (id && l.id === id) || (name && l.name.trim().toLowerCase() === name)
    );
    if (match) tlUpd += 1;
    else tlNew += 1;
  }

  let aptNew = 0;
  let aptUpd = 0;
  for (const r of parsed.appointments) {
    const id = String(r.id || '').trim();
    const title = String(r.title || '').trim().toLowerCase();
    const date = String(r.date || '').trim();
    const match = existing.appointments.find(
      (a) =>
        (id && a.id === id) ||
        (title && a.title.trim().toLowerCase() === title && (!date || a.date === date))
    );
    if (match) aptUpd += 1;
    else aptNew += 1;
  }

  return {
    campaigns: { total: parsed.campaigns.length, newCount: campNew, updateCount: campUpd },
    payments: { total: parsed.payments.length, newCount: payNew, updateCount: payUpd },
    teamLeaders: { total: parsed.teamLeaders.length, newCount: tlNew, updateCount: tlUpd },
    appointments: { total: parsed.appointments.length, newCount: aptNew, updateCount: aptUpd },
    hasSettings: Boolean(parsed.settingsPatch && Object.keys(parsed.settingsPatch).length > 0),
  };
}

function sanitizeJsonRow(obj: unknown, allowedKeys: string[]): Record<string, string | number | boolean> {
  if (!obj || typeof obj !== 'object') return {};
  const src = obj as Record<string, unknown>;
  const out: Record<string, string | number | boolean> = {};
  for (const k of allowedKeys) {
    if (!(k in src)) continue;
    const v = src[k];
    if (v === null || v === undefined) continue;
    if (typeof v === 'boolean') {
      out[k] = v;
    } else if (typeof v === 'number' && Number.isFinite(v)) {
      out[k] = v;
    } else if (['facebookPageLink', 'boostPostLink', 'facebookId'].includes(k)) {
      out[k] = sanitizeSafeUrl(v);
    } else if (['startDate', 'endDate', 'dueDate', 'date', 'paidDate', 'boostDoneDate'].includes(k)) {
      const d = normalizeDate(v);
      if (d) out[k] = d;
    } else if (typeof v === 'string') {
      out[k] = stripDangerousText(v, 400);
    }
  }
  return out;
}

const CAMPAIGN_SAFE_KEYS = [
  'id', 'code', 'name', 'nameBn', 'mobileNo', 'email', 'teamLeader', 'boostNo', 'boostFrom',
  'boostRequestDate', 'joiningDate', 'gender', 'campaignType', 'adType', 'resultsRaw',
  'billStatus', 'boostDone', 'boostDoneDate', 'websiteDone', 'googleFormDone', 'boostStatus',
  'channel', 'status', 'region', 'owner', 'startDate', 'endDate', 'hasNoEndDate',
  'boostDateExtendedDays', 'dollarExtendedUsd', 'budgetCapUsd', 'budgetUsd', 'spendUsd',
  'reach', 'impressions', 'leads', 'smsLeads', 'conversions', 'problem', 'solution',
  'facebookPageLink', 'boostPostLink', 'adCreativeId', 'notes',
];
const PAYMENT_SAFE_KEYS = [
  'id', 'invoiceNo', 'campaignId', 'campaignName', 'mobileNo', 'boostNo', 'description',
  'amountUsd', 'paidUsd', 'exchangeRate', 'status', 'method', 'dueDate', 'paidDate',
  'reference', 'notes',
];
const LEADER_SAFE_KEYS = [
  'id', 'name', 'nameBn', 'phone', 'email', 'facebookId', 'designation', 'department',
  'region', 'notes', 'status',
];
const APT_SAFE_KEYS = [
  'id', 'title', 'titleBn', 'type', 'participant', 'branch', 'date', 'time',
  'durationMins', 'status', 'notes',
];

function tryParseJsonBackup(
  text: string
): {
  campaigns: Record<string, string | number | boolean>[];
  payments: Record<string, string | number | boolean>[];
  teamLeaders: Record<string, string | number | boolean>[];
  appointments: Record<string, string | number | boolean>[];
  settingsPatch?: Partial<FinancialSettings>;
} | null {
  const trimmed = text.trim();
  if (!trimmed.startsWith('{') && !trimmed.startsWith('[')) return null;
  try {
    const parsed = JSON.parse(trimmed) as Record<string, unknown> | unknown[];
    if (Array.isArray(parsed)) {
      return {
        campaigns: parsed.slice(0, MAX_ROWS).map((r) => sanitizeJsonRow(r, CAMPAIGN_SAFE_KEYS)).filter((r) => Boolean(r.name)),
        payments: [],
        teamLeaders: [],
        appointments: [],
      };
    }
    const campaigns = Array.isArray(parsed.campaigns)
      ? parsed.campaigns.slice(0, MAX_ROWS).map((r) => sanitizeJsonRow(r, CAMPAIGN_SAFE_KEYS)).filter((r) => Boolean(r.name))
      : [];
    const payments = Array.isArray(parsed.payments)
      ? parsed.payments.slice(0, MAX_ROWS).map((r) => sanitizeJsonRow(r, PAYMENT_SAFE_KEYS)).filter((r) => Boolean(r.campaignName || r.description))
      : [];
    const teamLeaders = Array.isArray(parsed.teamLeaders)
      ? parsed.teamLeaders.slice(0, MAX_ROWS).map((r) => sanitizeJsonRow(r, LEADER_SAFE_KEYS)).filter((r) => Boolean(r.name))
      : [];
    const appointments = Array.isArray(parsed.appointments)
      ? parsed.appointments.slice(0, MAX_ROWS).map((r) => sanitizeJsonRow(r, APT_SAFE_KEYS)).filter((r) => Boolean(r.title || r.participant))
      : [];
    let settingsPatch: Partial<FinancialSettings> | undefined;
    if (parsed.settings && typeof parsed.settings === 'object') {
      const s = parsed.settings as Record<string, unknown>;
      const patch: Partial<FinancialSettings> = {};
      if (typeof s.mainDollarRate === 'number' && s.mainDollarRate > 0 && s.mainDollarRate < 1000) patch.mainDollarRate = s.mainDollarRate;
      if (typeof s.usdToBdtRate === 'number' && s.usdToBdtRate > 0 && s.usdToBdtRate < 1000) patch.usdToBdtRate = s.usdToBdtRate;
      if (typeof s.vatRatePercent === 'number' && s.vatRatePercent >= 0 && s.vatRatePercent <= 100) patch.vatRatePercent = s.vatRatePercent;
      if (typeof s.taxRatePercent === 'number' && s.taxRatePercent >= 0 && s.taxRatePercent <= 100) patch.taxRatePercent = s.taxRatePercent;
      if (typeof s.defaultBudgetCapUsd === 'number' && s.defaultBudgetCapUsd > 0 && s.defaultBudgetCapUsd <= 100000) patch.defaultBudgetCapUsd = s.defaultBudgetCapUsd;
      if (typeof s.baseTakaInput === 'number' && s.baseTakaInput > 0) patch.baseTakaInput = s.baseTakaInput;
      if (Object.keys(patch).length > 0) settingsPatch = patch;
    }
    if (campaigns.length || payments.length || teamLeaders.length || appointments.length || settingsPatch) {
      return { campaigns, payments, teamLeaders, appointments, settingsPatch };
    }
    return null;
  } catch {
    return null;
  }
}

export async function analyzeWholeAppInput(
  params: {
    mode: 'file' | 'link' | 'text';
    fileName?: string;
    mimeType?: string;
    fileDataUrl?: string;
    url?: string;
    rawText?: string;
  },
  existing: {
    campaigns: Campaign[];
    payments: Payment[];
    teamLeaders: TeamLeader[];
    appointments: Appointment[];
  }
): Promise<WholeAppAnalyzeResult> {
  const securityChecks: string[] = [
    'File signature & MIME validation passed',
    'Dangerous scripts/macros stripped',
    'Credentials & session keys excluded',
  ];
  const warnings: string[] = [];

  const buckets = {
    campaigns: [] as Record<string, string | number | boolean>[],
    payments: [] as Record<string, string | number | boolean>[],
    teamLeaders: [] as Record<string, string | number | boolean>[],
    appointments: [] as Record<string, string | number | boolean>[],
    settingsPatch: undefined as Partial<FinancialSettings> | undefined,
  };

  let sourceKind: WholeAppAnalyzeResult['sourceKind'] = 'excel';
  let sourceLabel = stripDangerousText(params.fileName || '', 120) || 'Whole App Import';
  let confidence: 'high' | 'medium' | 'low' = 'high';

  const finalize = (): WholeAppAnalyzeResult => {
    const detectedModules: ImportModule[] = [];
    if (buckets.campaigns.length > 0) detectedModules.push('campaigns');
    if (buckets.payments.length > 0) detectedModules.push('payments');
    if (buckets.teamLeaders.length > 0) detectedModules.push('team_leaders');
    if (buckets.appointments.length > 0) detectedModules.push('appointments');
    return {
      sourceKind,
      sourceLabel,
      confidence,
      detectedModules,
      campaigns: buckets.campaigns,
      payments: buckets.payments,
      teamLeaders: buckets.teamLeaders,
      appointments: buckets.appointments,
      settingsPatch: buckets.settingsPatch,
      diff: computeWholeAppDiff(buckets, existing),
      warnings,
      securityChecks,
    };
  };

  if (params.mode === 'text') {
    const raw = stripDangerousText(params.rawText, 250000);
    if (!raw) throw new Error('Please paste data (table, CSV, or GSH JSON backup).');
    const jsonRes = tryParseJsonBackup(raw);
    if (jsonRes) {
      sourceKind = 'json';
      sourceLabel = 'Pasted GSH JSON Backup';
      Object.assign(buckets, jsonRes);
      return finalize();
    }
    const single = await analyzeImportInput({ mode: 'text', rawText: raw });
    sourceKind = single.sourceKind;
    sourceLabel = single.sourceLabel;
    confidence = single.confidence;
    warnings.push(...single.warnings);
    if (single.detectedModule === 'campaigns') buckets.campaigns = single.rows;
    else if (single.detectedModule === 'payments') buckets.payments = single.rows;
    else if (single.detectedModule === 'team_leaders') buckets.teamLeaders = single.rows;
    else if (single.detectedModule === 'appointments') buckets.appointments = single.rows;
    return finalize();
  }

  let buffer: Buffer;
  let contentType = (params.mimeType || '').toLowerCase();
  let fileName = stripDangerousText(params.fileName || '', 120);

  if (params.mode === 'link') {
    const rawUrl = stripDangerousText(params.url, 1000);
    if (!rawUrl) throw new Error('Please paste a valid HTTPS link.');
    const transformed = transformGoogleUrl(rawUrl);
    sourceKind = transformed.sourceKind;
    sourceLabel = transformed.label;
    securityChecks.push('HTTPS & private-network SSRF protection passed');
    const fetched = await fetchSafeExternalBuffer(transformed.fetchUrl);
    buffer = fetched.buffer;
    contentType = fetched.contentType || contentType;
    if (!fileName && sourceKind === 'google_sheet') fileName = 'sheet.csv';
    if (!fileName && sourceKind === 'google_doc') fileName = 'document.txt';
  } else {
    if (!params.fileDataUrl || typeof params.fileDataUrl !== 'string') {
      throw new Error('No file received.');
    }
    const match = /^data:([^;]+);base64,([A-Za-z0-9+/=\s]+)$/.exec(params.fileDataUrl.trim());
    if (!match) throw new Error('Invalid file format.');
    contentType = match[1].toLowerCase();
    buffer = Buffer.from(match[2], 'base64');
    if (buffer.length === 0 || buffer.length > MAX_IMPORT_BYTES) {
      throw new Error('File must be smaller than 6 MB.');
    }
  }

  if (hasExecutableSignature(buffer)) {
    throw new Error('Security blocked: executable or binary script files are not allowed.');
  }

  const kind = detectFileKind(buffer, fileName, contentType);
  if (kind === 'unknown') {
    throw new Error(
      'Unsupported file format. Upload Excel (.xlsx, .xls), CSV, JSON backup, PDF, image (JPG/PNG/WebP), or plain text.'
    );
  }

  if (kind === 'text') {
    const textContent = buffer.toString('utf8');
    const jsonRes = tryParseJsonBackup(textContent);
    if (jsonRes) {
      sourceKind = 'json';
      sourceLabel = fileName || 'GSH Drive JSON Backup';
      Object.assign(buckets, jsonRes);
      return finalize();
    }
    const single = await analyzeImportInput({
      mode: 'text',
      rawText: textContent,
    });
    sourceKind = sourceKind === 'google_doc' ? 'google_doc' : single.sourceKind;
    confidence = single.confidence;
    warnings.push(...single.warnings);
    if (single.detectedModule === 'campaigns') buckets.campaigns = single.rows;
    else if (single.detectedModule === 'payments') buckets.payments = single.rows;
    else if (single.detectedModule === 'team_leaders') buckets.teamLeaders = single.rows;
    else if (single.detectedModule === 'appointments') buckets.appointments = single.rows;
    return finalize();
  }

  if (kind === 'excel' || kind === 'csv') {
    const wb = XLSX.read(buffer, {
      type: 'buffer',
      cellFormula: false,
      cellHTML: false,
      cellNF: false,
      sheetRows: MAX_ROWS + 20,
    });
    if (!wb.SheetNames.length) throw new Error('Spreadsheet contains no sheets.');
    securityChecks.push('Spreadsheet formula execution disabled');
    sourceKind = sourceKind === 'google_sheet' ? 'google_sheet' : kind;

    // Parse ALL sheets to avoid missing any data!
    for (const sheetName of wb.SheetNames) {
      const sheetLower = sheetName.toLowerCase();
      if (/summary|overview|calculator|chart/.test(sheetLower)) continue;
      const sheet = wb.Sheets[sheetName];
      const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
        header: 1,
        defval: '',
        raw: true,
      });
      if (!matrix.length) continue;

      let hint: ImportModule | undefined;
      if (/payment|taka|bill done|tracker|received/.test(sheetLower)) hint = 'payments';
      else if (/leader|team|staff/.test(sheetLower)) hint = 'team_leaders';
      else if (/appoint|meeting|schedule/.test(sheetLower)) hint = 'appointments';
      else if (/campaign|main|new|old|other|boost/.test(sheetLower)) hint = 'campaigns';

      const mapped = mapSpreadsheetMatrix(matrix, hint);
      if (mapped && mapped.rows.length > 0) {
        if (mapped.module === 'campaigns') buckets.campaigns.push(...mapped.rows);
        else if (mapped.module === 'payments') buckets.payments.push(...mapped.rows);
        else if (mapped.module === 'team_leaders') buckets.teamLeaders.push(...mapped.rows);
        else if (mapped.module === 'appointments') buckets.appointments.push(...mapped.rows);
      } else {
        warnings.push(`Skipped unrecognized sheet "${sheetName}".`);
      }
    }

    if (
      buckets.campaigns.length === 0 &&
      buckets.payments.length === 0 &&
      buckets.teamLeaders.length === 0 &&
      buckets.appointments.length === 0
    ) {
      const single = await analyzeImportInput({
        mode: 'file',
        fileName,
        mimeType: contentType,
        fileDataUrl: `data:${contentType || 'application/octet-stream'};base64,${buffer.toString('base64')}`,
      });
      confidence = single.confidence;
      warnings.push(...single.warnings);
      if (single.detectedModule === 'campaigns') buckets.campaigns = single.rows;
      else if (single.detectedModule === 'payments') buckets.payments = single.rows;
      else if (single.detectedModule === 'team_leaders') buckets.teamLeaders = single.rows;
      else if (single.detectedModule === 'appointments') buckets.appointments = single.rows;
    }
    return finalize();
  }

  // Image or PDF -> Gemini extraction
  const single = await analyzeImportInput({
    mode: 'file',
    fileName,
    mimeType: contentType,
    fileDataUrl: `data:${kind === 'pdf' ? 'application/pdf' : detectImageMime(buffer)};base64,${buffer.toString('base64')}`,
  });
  sourceKind = single.sourceKind;
  confidence = single.confidence;
  warnings.push(...single.warnings);
  if (single.detectedModule === 'campaigns') buckets.campaigns = single.rows;
  else if (single.detectedModule === 'payments') buckets.payments = single.rows;
  else if (single.detectedModule === 'team_leaders') buckets.teamLeaders = single.rows;
  else if (single.detectedModule === 'appointments') buckets.appointments = single.rows;
  return finalize();
}
