import 'dotenv/config';
import crypto from 'crypto';
import express, { type Request, type Response, type NextFunction } from 'express';
import fs from 'fs';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import * as XLSX from 'xlsx';
import {
  appendAudit,
  createBackupSnapshot,
  getDb,
  hashPassword,
  sanitizeUser,
  saveDb,
  verifyPassword,
  type StoredSession,
  type StoredUser,
} from './server/db.ts';
import type {
  Appointment,
  AppointmentStatus,
  AppointmentType,
  BillStatus,
  BoostUpdateStatus,
  CalculatorLogItem,
  Campaign,
  CampaignChannel,
  CampaignStatus,
  CampaignType,
  LiveLinkSource,
  LiveLinkSourceType,
  ManagedUser,
  Payment,
  PaymentMethod,
  PaymentStatus,
  ShareSnapshotPayload,
  TeamLeader,
  UserRole,
  UserStatus,
} from './src/types/gsh.ts';
import { calculateDollarRateBreakdown, round2 } from './src/lib/calculations.ts';
import { DEFAULT_CURRENCY_RATES } from './src/lib/currencies.ts';
import { normalizePhoneKey } from './src/lib/contactLinks.ts';
import {
  analyzeImportInput,
  analyzeWholeAppInput,
  assertSafeRemoteUrl,
} from './server/smartImport.ts';
import { buildSourceProjectZip } from './server/zipBuilder.ts';
import {
  OAUTH_STATE_COOKIE_NAME,
  consumeOAuthState,
  createOAuthState,
  getOAuthRedirectUri,
  renderOAuthCallbackHtml,
} from './server/oauthHelpers.ts';

// ----------------- REAL-TIME SSE BROADCASTER -----------------
const sseClients = new Set<Response>();
let sseDataVersion = Date.now();

function broadcastDataChange(module: string, action = 'update'): void {
  sseDataVersion += 1;
  const payload = JSON.stringify({
    type: 'data:changed',
    module,
    action,
    version: sseDataVersion,
    at: new Date().toISOString(),
  });
  const frame = `event: data_changed\ndata: ${payload}\n\n`;
  for (const client of sseClients) {
    try {
      client.write(frame);
    } catch {
      sseClients.delete(client);
    }
  }
}

function saveAndBroadcast(db: ReturnType<typeof getDb>, module: string, action = 'update'): void {
  saveDb(db);
  broadcastDataChange(module, action);
}

function pushBillDoneNotification(
  db: ReturnType<typeof getDb>,
  campaign: Campaign,
  actorName: string
): void {
  const rate = db.settings.usdToBdtRate || 145;
  const usd = Number(campaign.spendUsd || 0).toFixed(2);
  const bdt = Math.round((campaign.spendUsd || 0) * rate).toLocaleString('en-US');
  const nowIso = new Date().toISOString();
  db.notifications.unshift({
    id: `ntf-bill-${crypto.randomUUID().slice(0, 8)}`,
    title: `Bill Done: ${campaign.name}`,
    titleBn: `বিল ডান: ${campaign.nameBn || campaign.name}`,
    body: `${campaign.boostNo} · $${usd} (৳${bdt}) marked Bill Done by ${actorName}. Receipt is ready to download.`,
    bodyBn: `${campaign.boostNo} · $${usd} (৳${bdt}) ${actorName} দ্বারা বিল ডান করা হয়েছে। রিসিপ্ট ডাউনলোড করতে প্রস্তুত।`,
    severity: 'success',
    timestamp: nowIso,
    read: false,
    targetTab: 'bill_done_summary',
  });
  if (db.notifications.length > 80) {
    db.notifications = db.notifications.slice(0, 80);
  }
}

const UPLOADS_DIR = path.resolve(process.cwd(), 'data', 'uploads');
const MAX_UPLOAD_BYTES = 2 * 1024 * 1024; // 2 MB decoded image limit

function ensureUploadsDir(): void {
  if (!fs.existsSync(UPLOADS_DIR)) {
    fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  }
}

function detectImageExtension(buffer: Buffer): { ext: 'jpg' | 'png' | 'webp'; mime: string } | null {
  if (buffer.length < 12) return null;
  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { ext: 'jpg', mime: 'image/jpeg' };
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return { ext: 'png', mime: 'image/png' };
  }
  // WebP: RIFF....WEBP
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { ext: 'webp', mime: 'image/webp' };
  }
  return null;
}

function saveBase64Image(dataUrl: unknown): string {
  if (typeof dataUrl !== 'string') {
    throw new Error('Invalid image payload.');
  }
  const match = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=\s]+)$/.exec(dataUrl.trim());
  if (!match) {
    throw new Error('Only JPEG, PNG, or WebP images are allowed.');
  }
  const buffer = Buffer.from(match[2], 'base64');
  if (buffer.length === 0 || buffer.length > MAX_UPLOAD_BYTES) {
    throw new Error('Image size must be under 2 MB.');
  }
  const detected = detectImageExtension(buffer);
  if (!detected) {
    throw new Error('File content does not match a valid image.');
  }
  ensureUploadsDir();
  const filename = `${crypto.randomUUID()}.${detected.ext}`;
  const target = path.resolve(UPLOADS_DIR, filename);
  if (!target.startsWith(UPLOADS_DIR + path.sep)) {
    throw new Error('Invalid upload path.');
  }
  fs.writeFileSync(target, buffer);
  return `/api/uploads/${filename}`;
}

function isSafeInternalUploadUrl(url: unknown): url is string {
  return typeof url === 'string' && /^\/api\/uploads\/[a-f0-9-]+\.(jpg|png|webp)$/.test(url.trim());
}

function removeUploadFileIfLocal(url: string | undefined): void {
  if (!isSafeInternalUploadUrl(url)) return;
  const filename = path.basename(url);
  const target = path.resolve(UPLOADS_DIR, filename);
  if (!target.startsWith(UPLOADS_DIR + path.sep)) return;
  try {
    if (fs.existsSync(target)) {
      fs.unlinkSync(target);
    }
  } catch {
    // non-fatal cleanup error
  }
}

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

const SESSION_COOKIE_NAME = 'gsh_session';
const TOKEN_TTL_MS = 1000 * 60 * 60 * 12; // 12 hours
const REMEMBER_TTL_MS = 1000 * 60 * 60 * 24 * 30; // 30 days

interface AuthenticatedRequest extends Request {
  authUser?: ManagedUser;
  authTokenRaw?: string;
}

function hashToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

function isHttpsRequest(req: Request): boolean {
  const proto = String(req.headers['x-forwarded-proto'] || '').toLowerCase();
  return req.secure || proto.includes('https');
}

function parseCookieValue(req: Request, name: string): string | null {
  const rawHeader = req.headers.cookie;
  if (!rawHeader) return null;
  const parts = rawHeader.split(';');
  for (const part of parts) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    if (key === name) {
      return decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return null;
}

function createServerSession(
  userId: string,
  email: string,
  role: UserRole,
  rememberMe: boolean
): { token: string; ttlMs: number } {
  const db = getDb();
  const nowMs = Date.now();
  db.sessions = db.sessions.filter((s) => s.expiresAt > nowMs);

  const ttlMs = rememberMe ? REMEMBER_TTL_MS : TOKEN_TTL_MS;
  const token = crypto.randomBytes(32).toString('base64url');
  const session: StoredSession = {
    id: `ses-${crypto.randomUUID().slice(0, 8)}`,
    tokenHash: hashToken(token),
    userId,
    email,
    role,
    rememberMe,
    createdAt: new Date(nowMs).toISOString(),
    expiresAt: nowMs + ttlMs,
  };
  db.sessions.push(session);
  if (db.sessions.length > 200) {
    db.sessions = db.sessions.slice(-200);
  }
  return { token, ttlMs };
}

function setSessionCookie(req: Request, res: Response, token: string, rememberMe: boolean): void {
  const secure = isHttpsRequest(req);
  const attrs = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    secure ? 'SameSite=None' : 'SameSite=Lax',
  ];
  if (secure) attrs.push('Secure');
  if (rememberMe) attrs.push(`Max-Age=${Math.floor(REMEMBER_TTL_MS / 1000)}`);
  res.setHeader('Set-Cookie', attrs.join('; '));
}

function clearSessionCookie(req: Request, res: Response): void {
  const secure = isHttpsRequest(req);
  const attrs = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    secure ? 'SameSite=None' : 'SameSite=Lax',
    'Max-Age=0',
  ];
  if (secure) attrs.push('Secure');
  res.setHeader('Set-Cookie', attrs.join('; '));
}

function getEnvPasscode(): string {
  return (process.env.ADMIN_PASSCODE || '').trim();
}

function hasClaimedAdmin(): boolean {
  const db = getDb();
  return db.users.some((u) => u.role === 'admin' && u.status === 'active');
}

function extractRawToken(req: Request): string | null {
  const header = req.headers.authorization || '';
  if (header.startsWith('Bearer ')) {
    const t = header.slice(7).trim();
    if (t) return t;
  }
  return parseCookieValue(req, SESSION_COOKIE_NAME);
}

function resolveRequestUser(req: AuthenticatedRequest): ManagedUser | null {
  const rawToken = extractRawToken(req);
  if (!rawToken) return null;
  const tokenHash = hashToken(rawToken);
  const db = getDb();
  const session = db.sessions.find((s) => s.tokenHash === tokenHash);
  if (!session || session.expiresAt < Date.now()) return null;

  req.authTokenRaw = rawToken;

  if (session.userId === 'env-admin' && getEnvPasscode()) {
    return {
      id: 'env-admin',
      name: db.envAdminProfile?.name || 'GSH Administrator',
      email: session.email,
      role: 'admin',
      status: 'active',
      department: 'Executive Management',
      avatarUrl: db.envAdminProfile?.avatarUrl || '',
      createdAt: '2026-01-01T00:00:00.000Z',
      lastLoginAt: new Date().toISOString(),
    };
  }

  const user = db.users.find((u) => u.id === session.userId);
  if (!user || user.status !== 'active') return null;
  return sanitizeUser(user);
}

function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const user = resolveRequestUser(req);
  if (!user) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }
  req.authUser = user;
  next();
}

function requireAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const user = resolveRequestUser(req);
  if (!user) {
    res.status(401).json({ error: 'Administrator sign-in required for this action.' });
    return;
  }
  if (user.role !== 'admin') {
    res.status(403).json({ error: 'Permission denied. Viewer accounts have read-only access.' });
    return;
  }
  req.authUser = user;
  next();
}

// Validation helpers
const CAMPAIGN_STATUSES: CampaignStatus[] = ['active', 'paused', 'completed', 'draft'];
const CAMPAIGN_TYPES: CampaignType[] = ['new', 'old', 'other'];
const BILL_STATUSES: BillStatus[] = ['done', 'pending'];
const BOOST_STATUSES: BoostUpdateStatus[] = [
  'active',
  'recently_completed',
  'completed',
  'inactive',
  'error',
];
const CAMPAIGN_CHANNELS: CampaignChannel[] = [
  'Meta Ads',
  'Google Ads',
  'Community Outreach',
  'Print & Media',
  'Health Camp',
  'YouTube & Video',
];
const PAYMENT_STATUSES: PaymentStatus[] = ['paid', 'partial', 'pending'];
const PAYMENT_METHODS: PaymentMethod[] = [
  'Bank Transfer',
  'bKash',
  'Nagad',
  'Wire Transfer',
  'Card',
  'Cash',
];
const APPOINTMENT_STATUSES: AppointmentStatus[] = ['upcoming', 'completed', 'cancelled'];
const APPOINTMENT_TYPES: AppointmentType[] = [
  'Consultation',
  'Strategy Review',
  'Clinic Outreach',
  'Financial Audit',
];

function cleanStr(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function cleanHttpUrl(value: unknown): string {
  const raw = cleanStr(value, 400);
  if (!raw) return '';
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return '';
  } catch {
    return '';
  }
}

function finiteNonNeg(value: unknown, fallback = 0): number {
  const num = Number(value);
  if (!Number.isFinite(num) || num < 0) return fallback;
  return Number(num.toFixed(2));
}

function finiteInt(value: unknown, fallback = 0): number {
  const num = Math.floor(Number(value));
  if (!Number.isFinite(num) || num < 0) return fallback;
  return num;
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 160;
}

function csvCell(value: unknown): string {
  const str = String(value ?? '');
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${safe.replaceAll('"', '""')}"`;
}

function cleanFbIdOrLink(value: unknown): string {
  const raw = cleanStr(value, 300);
  if (!raw) return '';
  if (/^\s*(javascript|data|vbscript|file|blob|ftp):/i.test(raw)) return '';
  if (/^https?:\/\//i.test(raw)) return cleanHttpUrl(raw);
  if (/^(www\.)?(facebook|fb|m\.facebook)\.com\//i.test(raw)) return cleanHttpUrl(`https://${raw}`);
  const handle = raw.replace(/^@/, '');
  if (/^[A-Za-z0-9._-]{3,80}$/.test(handle)) return handle;
  return '';
}

function getRequestOriginHost(req: Request): string {
  const fwd = String(req.headers['x-forwarded-host'] || '').split(',')[0].trim().toLowerCase();
  if (fwd) return fwd;
  return String(req.headers.host || '').trim().toLowerCase();
}

function isTrustedMutationOrigin(req: Request): boolean {
  const origin = req.headers.origin;
  if (!origin) return true; // non-browser / same-origin clients without Origin header
  try {
    const originHost = new URL(origin).host.toLowerCase();
    const reqHost = getRequestOriginHost(req);
    if (reqHost && originHost === reqHost) return true;
    const appUrl = (process.env['APP_URL'] || '').trim();
    if (appUrl) {
      const appHost = new URL(appUrl).host.toLowerCase();
      if (originHost === appHost) return true;
    }
    return false;
  } catch {
    return false;
  }
}

function createRateLimiter(maxRequests: number, windowMs: number) {
  const buckets = new Map<string, { count: number; resetAt: number }>();
  return (req: Request, res: Response, next: NextFunction): void => {
    const now = Date.now();
    if (buckets.size > 2000) {
      for (const [k, v] of buckets.entries()) {
        if (v.resetAt <= now) buckets.delete(k);
      }
    }
    const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || 'unknown')
      .split(',')[0]
      .trim();
    const current = buckets.get(ip);
    if (!current || current.resetAt <= now) {
      buckets.set(ip, { count: 1, resetAt: now + windowMs });
      next();
      return;
    }
    current.count += 1;
    if (current.count > maxRequests) {
      res.status(429).json({
        error: 'Too many requests detected. Please wait a moment and try again.',
      });
      return;
    }
    next();
  };
}

function getOAuthProvidersStatus() {
  return {
    google: Boolean(
      (process.env['GOOGLE_CLIENT_ID'] || '').trim() &&
        (process.env['GOOGLE_CLIENT_SECRET'] || '').trim()
    ),
    facebook: Boolean(
      (process.env['FACEBOOK_CLIENT_ID'] || '').trim() &&
        (process.env['FACEBOOK_CLIENT_SECRET'] || '').trim()
    ),
  };
}

function setOAuthStateCookie(req: Request, res: Response, nonce: string): void {
  const secure = isHttpsRequest(req);
  const attrs = [
    `${OAUTH_STATE_COOKIE_NAME}=${encodeURIComponent(nonce)}`,
    'Path=/auth/callback',
    'HttpOnly',
    secure ? 'SameSite=None' : 'SameSite=Lax',
    'Max-Age=600',
  ];
  if (secure) attrs.push('Secure');
  res.setHeader('Set-Cookie', attrs.join('; '));
}

function clearOAuthStateCookie(req: Request, res: Response): void {
  const secure = isHttpsRequest(req);
  const attrs = [
    `${OAUTH_STATE_COOKIE_NAME}=`,
    'Path=/auth/callback',
    'HttpOnly',
    secure ? 'SameSite=None' : 'SameSite=Lax',
    'Max-Age=0',
  ];
  if (secure) attrs.push('Secure');
  res.setHeader('Set-Cookie', attrs.join('; '));
}

async function startServer(): Promise<void> {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(express.json({ limit: '10mb' }));

  const authRateLimit = createRateLimiter(25, 15 * 60 * 1000);
  const importRateLimit = createRateLimiter(20, 5 * 60 * 1000);
  const apiRateLimit = createRateLimiter(360, 60 * 1000);

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(self), microphone=(), geolocation=()');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    res.setHeader('X-DNS-Prefetch-Control', 'off');
    next();
  });

  // Automatically notify all connected real-time clients on any successful data mutation
  app.use('/api', (req, res, next) => {
    const method = req.method.toUpperCase();
    if (method === 'POST' || method === 'PUT' || method === 'PATCH' || method === 'DELETE') {
      const p = req.path || '';
      const skip =
        p.startsWith('/auth/') ||
        p.startsWith('/export/') ||
        p === '/import/analyze' ||
        p === '/import/whole-app-analyze';
      if (!skip) {
        res.on('finish', () => {
          if (res.statusCode >= 200 && res.statusCode < 300) {
            const seg = p.split('/').filter(Boolean)[0] || 'data';
            broadcastDataChange(seg, method.toLowerCase());
          }
        });
      }
    }
    next();
  });

  // Rate limit & Origin CSRF safeguard on cookie-authenticated mutations
  app.use('/api', apiRateLimit, (req, res, next) => {
    if (
      ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method) &&
      !req.headers.authorization &&
      req.headers.cookie?.includes(SESSION_COOKIE_NAME)
    ) {
      if (!isTrustedMutationOrigin(req)) {
        res.status(403).json({ error: 'Cross-origin request blocked for security.' });
        return;
      }
    }
    next();
  });

  // Protected uploaded image serving (avatars & bill receipts)
  app.get('/api/uploads/:filename', requireAuth, (req: AuthenticatedRequest, res) => {
    const filename = String(req.params.filename || '');
    if (!/^[a-f0-9-]+\.(jpg|png|webp)$/.test(filename)) {
      res.status(400).json({ error: 'Invalid file name.' });
      return;
    }
    const target = path.resolve(UPLOADS_DIR, filename);
    if (!target.startsWith(UPLOADS_DIR + path.sep) || !fs.existsSync(target)) {
      res.status(404).json({ error: 'File not found.' });
      return;
    }
    const ext = path.extname(filename).toLowerCase();
    const mime = ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
    res.setHeader('Content-Type', mime);
    res.setHeader('Cache-Control', 'private, max-age=3600');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.sendFile(target);
  });

  // Public auth status check ONLY (exposes zero business records)
  app.get('/api/auth/me', (req: AuthenticatedRequest, res) => {
    const envConfigured = getEnvPasscode().length > 0;
    const user = resolveRequestUser(req);
    res.json({
      user,
      needsAdminSetup: !envConfigured && !hasClaimedAdmin(),
      envPasscodeConfigured: envConfigured,
      oauthProviders: getOAuthProvidersStatus(),
    });
  });

  app.get('/api/auth/providers', (_req, res) => {
    res.json(getOAuthProvidersStatus());
  });

  // ----------------- GOOGLE & FACEBOOK POPUP OAUTH 2.0 -----------------
  app.get('/api/auth/oauth/:provider/url', (req, res) => {
    const provider = String(req.params.provider || '').toLowerCase();
    if (provider !== 'google' && provider !== 'facebook') {
      res.status(400).json({ error: 'Unsupported sign-in provider.' });
      return;
    }

    const clientId = (
      provider === 'google'
        ? process.env['GOOGLE_CLIENT_ID']
        : process.env['FACEBOOK_CLIENT_ID']
    )?.trim();
    const clientSecret = (
      provider === 'google'
        ? process.env['GOOGLE_CLIENT_SECRET']
        : process.env['FACEBOOK_CLIENT_SECRET']
    )?.trim();

    if (!clientId || !clientSecret) {
      res.status(503).json({
        error:
          provider === 'google'
            ? 'Google login requires GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in Settings > Secrets.'
            : 'Facebook login requires FACEBOOK_CLIENT_ID and FACEBOOK_CLIENT_SECRET in Settings > Secrets.',
      });
      return;
    }

    const { state, nonce } = createOAuthState(provider);
    setOAuthStateCookie(req, res, nonce);
    const redirectUri = getOAuthRedirectUri(provider);

    if (provider === 'google') {
      const params = new URLSearchParams({
        client_id: clientId,
        redirect_uri: redirectUri,
        response_type: 'code',
        scope: 'openid email profile',
        state,
        prompt: 'select_account',
      });
      res.json({ url: `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}` });
      return;
    }

    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: redirectUri,
      response_type: 'code',
      scope: 'email,public_profile',
      state,
    });
    res.json({ url: `https://www.facebook.com/v20.0/dialog/oauth?${params.toString()}` });
  });

  app.get(
    ['/auth/callback/google', '/auth/callback/google/', '/auth/callback/facebook', '/auth/callback/facebook/'],
    async (req, res) => {
      const provider: 'google' | 'facebook' = req.path.includes('/facebook') ? 'facebook' : 'google';
      const errorParam = typeof req.query['error'] === 'string' ? req.query['error'] : undefined;
      const code = typeof req.query['code'] === 'string' ? req.query['code'] : undefined;
      const state = typeof req.query['state'] === 'string' ? req.query['state'] : undefined;
      const stateNonce = parseCookieValue(req, OAUTH_STATE_COOKIE_NAME) || undefined;

      clearOAuthStateCookie(req, res);

      if (errorParam || !code || !consumeOAuthState(provider, state, stateNonce)) {
        res
          .status(400)
          .type('html')
          .send(renderOAuthCallbackHtml(false, errorParam || 'Invalid or expired sign-in state.'));
        return;
      }

      try {
        const redirectUri = getOAuthRedirectUri(provider);
        let profileEmail = '';
        let profileName = '';
        let profileProviderId = '';

        if (provider === 'google') {
          const tokenResp = await fetch('https://oauth2.googleapis.com/token', {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: new URLSearchParams({
              grant_type: 'authorization_code',
              code,
              client_id: (process.env['GOOGLE_CLIENT_ID'] || '').trim(),
              client_secret: (process.env['GOOGLE_CLIENT_SECRET'] || '').trim(),
              redirect_uri: redirectUri,
            }),
          });
          const tokenData = (await tokenResp.json()) as { access_token?: string; error?: string };
          if (!tokenResp.ok || !tokenData.access_token) {
            throw new Error(tokenData.error || 'Google token exchange failed.');
          }
          const infoResp = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
            headers: { Authorization: `Bearer ${tokenData.access_token}` },
          });
          const info = (await infoResp.json()) as {
            sub?: string;
            email?: string;
            name?: string;
            email_verified?: boolean;
          };
          if (!infoResp.ok || !info.sub || !info.email) {
            throw new Error('Could not retrieve Google profile.');
          }
          profileProviderId = info.sub;
          profileEmail = info.email.toLowerCase();
          profileName = cleanStr(info.name || info.email.split('@')[0], 80);
        } else {
          const tokenParams = new URLSearchParams({
            client_id: (process.env['FACEBOOK_CLIENT_ID'] || '').trim(),
            client_secret: (process.env['FACEBOOK_CLIENT_SECRET'] || '').trim(),
            redirect_uri: redirectUri,
            code,
          });
          const tokenResp = await fetch(
            `https://graph.facebook.com/v20.0/oauth/access_token?${tokenParams.toString()}`
          );
          const tokenData = (await tokenResp.json()) as { access_token?: string; error?: { message?: string } };
          if (!tokenResp.ok || !tokenData.access_token) {
            throw new Error(tokenData.error?.message || 'Facebook token exchange failed.');
          }
          const infoResp = await fetch(
            `https://graph.facebook.com/v20.0/me?fields=id,name,email&access_token=${encodeURIComponent(tokenData.access_token)}`
          );
          const info = (await infoResp.json()) as { id?: string; name?: string; email?: string };
          if (!infoResp.ok || !info.id) {
            throw new Error('Could not retrieve Facebook profile.');
          }
          profileProviderId = info.id;
          profileName = cleanStr(info.name || `FB User ${info.id.slice(-4)}`, 80);
          profileEmail = (info.email || `fb_${info.id}@facebook.gshomeo.local`).toLowerCase();
        }

        const db = getDb();
        let user = db.users.find(
          (u) =>
            (u.authProvider === provider && u.providerId === profileProviderId) ||
            u.email.toLowerCase() === profileEmail ||
            (provider === 'facebook' && u.facebookId && u.facebookId.toLowerCase() === profileProviderId.toLowerCase())
        );

        const now = new Date().toISOString();
        if (!user) {
          // New OAuth users always start as safe read-only Viewers
          const randomSecret = crypto.randomBytes(32).toString('hex');
          const { hash, salt } = hashPassword(randomSecret);
          user = {
            id: `usr-${crypto.randomUUID().slice(0, 8)}`,
            name: profileName,
            email: profileEmail,
            facebookId: provider === 'facebook' ? profileProviderId : undefined,
            authProvider: provider,
            providerId: profileProviderId,
            role: 'viewer',
            status: 'active',
            department: provider === 'google' ? 'Google Sign-In' : 'Facebook Sign-In',
            createdAt: now,
            lastLoginAt: now,
            passwordHash: hash,
            passwordSalt: salt,
          };
          db.users.push(user);
        } else {
          if (user.status !== 'active') {
            res
              .status(403)
              .type('html')
              .send(renderOAuthCallbackHtml(false, 'This account is suspended.'));
            return;
          }
          user.lastLoginAt = now;
          if (!user.providerId) {
            user.providerId = profileProviderId;
            user.authProvider = user.authProvider || provider;
          }
          if (provider === 'facebook' && !user.facebookId) {
            user.facebookId = profileProviderId;
          }
        }

        appendAudit(db, {
          actorEmail: user.email,
          actorName: user.name,
          actorRole: user.role,
          module: 'auth',
          action: 'login',
          entityId: user.id,
          summary: `${user.role === 'admin' ? 'Administrator' : 'Viewer'} signed in via ${provider === 'google' ? 'Google' : 'Facebook'}.`,
        });
        const { token } = createServerSession(user.id, user.email, user.role, true);
        saveDb(db);
        setSessionCookie(req, res, token, true);
        res.type('html').send(renderOAuthCallbackHtml(true));
      } catch (err) {
        console.error(`OAuth ${provider} callback error:`, err);
        res
          .status(500)
          .type('html')
          .send(renderOAuthCallbackHtml(false, 'Unable to complete sign-in. Please try again.'));
      }
    }
  );

  // Protected bootstrap payload — requires sign-in (Admin OR Viewer)
  app.get('/api/bootstrap', requireAuth, (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const envConfigured = getEnvPasscode().length > 0;
    const isAdmin = req.authUser!.role === 'admin';
    res.json({
      campaigns: db.campaigns,
      payments: db.payments,
      appointments: db.appointments,
      teamLeaders: db.teamLeaders,
      calculatorLogs: db.calculatorLogs,
      settings: db.settings,
      monthlyMetrics: db.monthlyMetrics,
      recentActivities: isAdmin
        ? db.auditLogs.slice(0, 12)
        : db.auditLogs.filter((l) => l.module !== 'users' && l.module !== 'auth').slice(0, 12),
      notifications: db.notifications,
      needsAdminSetup: !envConfigured && !hasClaimedAdmin(),
      envPasscodeConfigured: envConfigured,
    });
  });

  // One-time first-run Admin setup (locks itself permanently once claimed or when ADMIN_PASSCODE env is set)
  app.post('/api/auth/setup-admin', authRateLimit, (req, res) => {
    const envPasscode = getEnvPasscode();
    if (envPasscode) {
      res.status(409).json({
        error: 'An administrator passcode is already configured via server environment settings.',
      });
      return;
    }
    if (hasClaimedAdmin()) {
      res.status(409).json({
        error: 'The initial administrator account has already been set up. Please sign in.',
      });
      return;
    }

    const name = cleanStr(req.body?.name, 80);
    const email = cleanStr(req.body?.email, 160).toLowerCase();
    const phone = cleanStr(req.body?.phone, 30);
    const facebookId = cleanFbIdOrLink(req.body?.facebookId);
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (name.length < 2) {
      res.status(400).json({ error: 'Please enter a valid administrator name.' });
      return;
    }
    if (!isValidEmail(email)) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }
    if (password.length < 8 || password.length > 128) {
      res.status(400).json({ error: 'Password must be between 8 and 128 characters.' });
      return;
    }

    const db = getDb();
    const { hash, salt } = hashPassword(password);
    const now = new Date().toISOString();
    const adminUser: StoredUser = {
      id: `usr-${crypto.randomUUID().slice(0, 8)}`,
      name,
      email,
      phone,
      facebookId,
      authProvider: 'local',
      role: 'admin',
      status: 'active',
      department: 'Executive Management',
      createdAt: now,
      lastLoginAt: now,
      passwordHash: hash,
      passwordSalt: salt,
    };

    db.users.push(adminUser);
    appendAudit(db, {
      actorEmail: email,
      actorName: name,
      actorRole: 'admin',
      module: 'auth',
      action: 'setup',
      entityId: adminUser.id,
      summary: 'Initial administrator account configured and locked first-run setup.',
    });
    const rememberMe = Boolean(req.body?.rememberMe);
    const { token } = createServerSession(adminUser.id, adminUser.email, 'admin', rememberMe);
    saveDb(db);
    setSessionCookie(req, res, token, rememberMe);

    res.status(201).json({
      user: sanitizeUser(adminUser),
      token,
      needsAdminSetup: false,
      envPasscodeConfigured: false,
    });
  });

  // Email / Phone Number / Facebook ID + Password login (with optional process.env.ADMIN_PASSCODE override)
  app.post('/api/auth/login', authRateLimit, (req, res) => {
    const identifier = cleanStr(req.body?.identifier || req.body?.email, 200);
    const identifierLower = identifier.toLowerCase();
    const identifierPhoneKey = normalizePhoneKey(identifier);
    const identifierFbKey = identifierLower.replace(/^@/, '').replace(/^https?:\/\/(www\.|m\.)?(facebook|fb)\.com\//i, '').replace(/\/+$/, '');
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const rememberMe = Boolean(req.body?.rememberMe);
    const rawLoginAs = req.body?.loginAs;
    const loginAs: 'admin' | 'member' | undefined =
      rawLoginAs === 'admin'
        ? 'admin'
        : rawLoginAs === 'member' || rawLoginAs === 'user'
        ? 'member'
        : undefined;

    if (!password) {
      res.status(400).json({ error: 'Please enter your password.' });
      return;
    }

    const db = getDb();
    const envPasscode = getEnvPasscode();

    if (envPasscode) {
      const providedBuf = Buffer.from(password, 'utf-8');
      const envBuf = Buffer.from(envPasscode, 'utf-8');
      const matchesEnv =
        providedBuf.length === envBuf.length && crypto.timingSafeEqual(providedBuf, envBuf);

      if (matchesEnv) {
        if (loginAs === 'member') {
          res.status(403).json({
            error: 'This is an Administrator passcode. Please switch to "Login as Admin".',
          });
          return;
        }
        const actorEmail = isValidEmail(identifierLower) ? identifierLower : 'admin@gshomeo.org';
        const now = new Date().toISOString();
        appendAudit(db, {
          actorEmail,
          actorName: db.envAdminProfile?.name || 'GSH Administrator',
          actorRole: 'admin',
          module: 'auth',
          action: 'login',
          entityId: 'env-admin',
          summary: `Administrator signed in via passcode${rememberMe ? ' (Remember Me enabled)' : ''}.`,
        });
        const { token } = createServerSession('env-admin', actorEmail, 'admin', rememberMe);
        saveDb(db);
        setSessionCookie(req, res, token, rememberMe);

        res.json({
          user: {
            id: 'env-admin',
            name: db.envAdminProfile?.name || 'GSH Administrator',
            email: actorEmail,
            role: 'admin',
            status: 'active',
            department: 'Executive Management',
            avatarUrl: db.envAdminProfile?.avatarUrl || '',
            createdAt: '2026-01-01T00:00:00.000Z',
            lastLoginAt: now,
          },
          token,
          needsAdminSetup: false,
          envPasscodeConfigured: true,
        });
        return;
      }
    }

    if (!identifier) {
      res.status(401).json({ error: 'Invalid credentials.' });
      return;
    }

    const user = db.users.find((u) => {
      if (u.email.toLowerCase() === identifierLower) return true;
      if (identifierPhoneKey && u.phone && normalizePhoneKey(u.phone) === identifierPhoneKey) return true;
      if (u.facebookId && identifierFbKey) {
        const storedFb = u.facebookId
          .toLowerCase()
          .replace(/^@/, '')
          .replace(/^https?:\/\/(www\.|m\.)?(facebook|fb)\.com\//i, '')
          .replace(/\/+$/, '');
        if (storedFb === identifierFbKey) return true;
      }
      return false;
    });

    if (!user || !verifyPassword(password, user.passwordSalt, user.passwordHash)) {
      res.status(401).json({ error: 'Invalid email, phone number, Facebook ID, or password.' });
      return;
    }
    if (user.status !== 'active') {
      res.status(403).json({ error: 'This account is suspended. Contact an administrator.' });
      return;
    }
    if (loginAs === 'admin' && user.role !== 'admin') {
      res.status(403).json({
        error: 'This account is a Member account. Please switch to "Login as Member".',
      });
      return;
    }
    if (loginAs === 'member' && user.role === 'admin') {
      res.status(403).json({
        error: 'This is an Administrator account. Please switch to "Login as Admin".',
      });
      return;
    }

    user.lastLoginAt = new Date().toISOString();
    appendAudit(db, {
      actorEmail: user.email,
      actorName: user.name,
      actorRole: user.role,
      module: 'auth',
      action: 'login',
      entityId: user.id,
      summary: `${user.role === 'admin' ? 'Administrator' : 'Member'} signed in${rememberMe ? ' (Remember Me enabled)' : ''}.`,
    });
    const { token } = createServerSession(user.id, user.email, user.role, rememberMe);
    saveDb(db);
    setSessionCookie(req, res, token, rememberMe);

    res.json({
      user: sanitizeUser(user),
      token,
      needsAdminSetup: !envPasscode && !hasClaimedAdmin(),
      envPasscodeConfigured: envPasscode.length > 0,
    });
  });

  // Self-service Sign Up with server-side data-based role assignment & auto Sign In
  app.post('/api/auth/signup', authRateLimit, (req, res) => {
    const name = cleanStr(req.body?.name, 80);
    const email = cleanStr(req.body?.email, 160).toLowerCase();
    const phone = cleanStr(req.body?.phone, 30);
    const facebookId = cleanFbIdOrLink(req.body?.facebookId);
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const rememberMe = Boolean(req.body?.rememberMe);

    if (name.length < 2) {
      res.status(400).json({ error: 'Full name must be at least 2 characters.' });
      return;
    }
    if (!isValidEmail(email)) {
      res.status(400).json({ error: 'Valid email address is required.' });
      return;
    }
    if (password.length < 8 || password.length > 128) {
      res.status(400).json({ error: 'Password must be between 8 and 128 characters.' });
      return;
    }

    const db = getDb();
    if (db.users.some((u) => u.email.toLowerCase() === email)) {
      res.status(409).json({ error: 'An account with this email already exists. Please Sign In instead.' });
      return;
    }

    let avatarUrl = '';
    if (req.body?.avatarDataUrl) {
      try {
        avatarUrl = saveBase64Image(req.body.avatarDataUrl);
      } catch (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid profile image.' });
        return;
      }
    }

    const envPasscode = getEnvPasscode();
    const adminAllowlist = (process.env.ADMIN_EMAILS || '')
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);

    // Server-authoritative role detection based strictly on existing app data / server allowlist
    const isFirstAdmin = !envPasscode && !hasClaimedAdmin();
    const isAllowlistedAdmin = adminAllowlist.includes(email);
    const phoneKey = normalizePhoneKey(phone);
    const matchedLeader = db.teamLeaders.find((tl) => {
      if (tl.email && tl.email.trim().toLowerCase() === email) return true;
      if (phoneKey && tl.phone && normalizePhoneKey(tl.phone) === phoneKey) return true;
      return false;
    });
    const matchedCampaign = !matchedLeader
      ? db.campaigns.find((c) => {
          if (c.email && c.email.trim().toLowerCase() === email) return true;
          if (phoneKey && c.mobileNo && normalizePhoneKey(c.mobileNo) === phoneKey) return true;
          return false;
        })
      : undefined;

    const assignedRole: UserRole = isFirstAdmin || isAllowlistedAdmin ? 'admin' : 'viewer';
    const matchedRecordType: 'first_admin' | 'admin_allowlist' | 'team_leader' | 'campaign_member' | 'member' =
      isFirstAdmin
        ? 'first_admin'
        : isAllowlistedAdmin
        ? 'admin_allowlist'
        : matchedLeader
        ? 'team_leader'
        : matchedCampaign
        ? 'campaign_member'
        : 'member';

    const resolvedDepartment =
      assignedRole === 'admin'
        ? 'Executive Management'
        : matchedLeader
        ? matchedLeader.department || 'Team Leader'
        : matchedCampaign
        ? 'Member'
        : 'Member';

    const now = new Date().toISOString();
    const { hash, salt } = hashPassword(password);
    const newUser: StoredUser = {
      id: `usr-${crypto.randomUUID().slice(0, 8)}`,
      name: name || matchedLeader?.name || matchedCampaign?.name || email,
      email,
      phone: phone || matchedLeader?.phone || matchedCampaign?.mobileNo || '',
      facebookId: facebookId || matchedLeader?.facebookId || '',
      avatarUrl: avatarUrl || matchedLeader?.avatarUrl || '',
      authProvider: 'local',
      role: assignedRole,
      status: 'active',
      department: resolvedDepartment,
      createdAt: now,
      lastLoginAt: now,
      passwordHash: hash,
      passwordSalt: salt,
    };

    db.users.push(newUser);
    appendAudit(db, {
      actorEmail: newUser.email,
      actorName: newUser.name,
      actorRole: newUser.role,
      module: 'auth',
      action: 'setup',
      entityId: newUser.id,
      summary: `Signed up & auto signed in as ${assignedRole === 'admin' ? 'Admin' : 'Member'} (matched: ${matchedRecordType}).`,
    });
    const { token } = createServerSession(newUser.id, newUser.email, newUser.role, rememberMe);
    saveDb(db);
    setSessionCookie(req, res, token, rememberMe);

    res.status(201).json({
      user: sanitizeUser(newUser),
      token,
      autoAssignedRole: assignedRole,
      matchedRecordType,
      needsAdminSetup: !envPasscode && !hasClaimedAdmin(),
      envPasscodeConfigured: envPasscode.length > 0,
    });
  });

  app.post('/api/auth/logout', (req: AuthenticatedRequest, res) => {
    const rawToken = extractRawToken(req);
    const db = getDb();
    if (rawToken) {
      const th = hashToken(rawToken);
      const sess = db.sessions.find((s) => s.tokenHash === th);
      if (sess) {
        const actor = db.users.find((u) => u.id === sess.userId);
        appendAudit(db, {
          actorEmail: sess.email,
          actorName: actor?.name || (sess.userId === 'env-admin' ? 'GSH Administrator' : sess.email),
          actorRole: sess.role,
          module: 'auth',
          action: 'logout',
          entityId: sess.userId,
          summary: `${sess.role === 'admin' ? 'Administrator' : 'Viewer'} signed out.`,
        });
      }
      db.sessions = db.sessions.filter((s) => s.tokenHash !== th);
      saveDb(db);
    }
    clearSessionCookie(req, res);
    res.json({ ok: true });
  });

  app.post('/api/auth/change-password', requireAuth, (req: AuthenticatedRequest, res) => {
    const actor = req.authUser!;
    if (actor.id === 'env-admin') {
      res.status(400).json({
        error: 'Update ADMIN_PASSCODE in your environment settings to change this passcode.',
      });
      return;
    }
    const currentPassword = typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
    const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';
    if (newPassword.length < 8 || newPassword.length > 128) {
      res.status(400).json({ error: 'New password must be between 8 and 128 characters.' });
      return;
    }

    const db = getDb();
    const user = db.users.find((u) => u.id === actor.id);
    if (!user || !verifyPassword(currentPassword, user.passwordSalt, user.passwordHash)) {
      res.status(400).json({ error: 'Current password is incorrect.' });
      return;
    }
    const { hash, salt } = hashPassword(newPassword);
    user.passwordHash = hash;
    user.passwordSalt = salt;
    appendAudit(db, {
      actorEmail: actor.email,
      actorName: actor.name,
      actorRole: actor.role,
      module: 'auth',
      action: 'update',
      entityId: actor.id,
      summary: 'Updated account password.',
    });
    saveDb(db);
    res.json({ ok: true });
  });

  app.put('/api/auth/profile', requireAuth, (req: AuthenticatedRequest, res) => {
    const actor = req.authUser!;
    const body = req.body || {};
    const name = cleanStr(body.name, 80);
    if (!name) {
      res.status(400).json({ error: 'Display name cannot be empty.' });
      return;
    }

    const db = getDb();
    let nextAvatarUrl: string | undefined;
    if (body.avatarDataUrl) {
      try {
        nextAvatarUrl = saveBase64Image(body.avatarDataUrl);
      } catch (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid image upload.' });
        return;
      }
    } else if (body.avatarUrl === '') {
      nextAvatarUrl = '';
    }

    let updatedUser: ManagedUser;
    if (actor.id === 'env-admin') {
      const prevAvatar = db.envAdminProfile?.avatarUrl;
      db.envAdminProfile = {
        name,
        avatarUrl: nextAvatarUrl !== undefined ? nextAvatarUrl : prevAvatar || '',
      };
      if (nextAvatarUrl !== undefined && prevAvatar && prevAvatar !== nextAvatarUrl) {
        removeUploadFileIfLocal(prevAvatar);
      }
      updatedUser = {
        ...actor,
        name: db.envAdminProfile.name || name,
        avatarUrl: db.envAdminProfile.avatarUrl || '',
      };
    } else {
      const user = db.users.find((u) => u.id === actor.id);
      if (!user) {
        res.status(404).json({ error: 'User account not found.' });
        return;
      }
      const prevAvatar = user.avatarUrl;
      user.name = name;
      if (body.phone !== undefined) user.phone = cleanStr(body.phone, 30);
      if (body.facebookId !== undefined) user.facebookId = cleanFbIdOrLink(body.facebookId);
      if (nextAvatarUrl !== undefined) {
        user.avatarUrl = nextAvatarUrl;
        if (prevAvatar && prevAvatar !== nextAvatarUrl) {
          removeUploadFileIfLocal(prevAvatar);
        }
      }
      updatedUser = sanitizeUser(user);
    }

    appendAudit(db, {
      actorEmail: actor.email,
      actorName: updatedUser.name,
      actorRole: actor.role,
      module: 'auth',
      action: 'update',
      entityId: actor.id,
      summary: `Updated profile details (${updatedUser.name}).`,
    });
    saveDb(db);
    res.json({ user: updatedUser });
  });

  app.post('/api/notifications/mark-read', requireAuth, (_req, res) => {
    const db = getDb();
    db.notifications = db.notifications.map((n) => ({ ...n, read: true }));
    saveDb(db);
    res.json({ notifications: db.notifications });
  });

  // ----------------- CAMPAIGNS (Authenticated read, Admin write) -----------------
  app.get('/api/campaigns', requireAuth, (_req, res) => {
    res.json({ campaigns: getDb().campaigns });
  });

  app.post('/api/campaigns', requireAdmin, (req: AuthenticatedRequest, res) => {
    const body = req.body || {};
    const name = cleanStr(body.name, 120);
    if (!name) {
      res.status(400).json({ error: 'Campaign / Client name is required.' });
      return;
    }
    const db = getDb();
    const status = CAMPAIGN_STATUSES.includes(body.status) ? (body.status as CampaignStatus) : 'active';
    const campaignType = CAMPAIGN_TYPES.includes(body.campaignType)
      ? (body.campaignType as CampaignType)
      : 'new';
    const billStatus = BILL_STATUSES.includes(body.billStatus)
      ? (body.billStatus as BillStatus)
      : 'pending';
    const boostStatus = BOOST_STATUSES.includes(body.boostStatus)
      ? (body.boostStatus as BoostUpdateStatus)
      : 'active';
    const channel = CAMPAIGN_CHANNELS.includes(body.channel)
      ? (body.channel as CampaignChannel)
      : 'Meta Ads';

    const id = `cmp-${crypto.randomUUID().slice(0, 8)}`;
    const code =
      cleanStr(body.code, 24) || `GSH-${String(db.campaigns.length + 1).padStart(3, '0')}`;
    const leads = finiteInt(body.leads);
    const smsLeads = body.smsLeads !== undefined ? finiteInt(body.smsLeads) : leads;
    const budgetCapUsd =
      body.budgetCapUsd !== undefined && finiteNonNeg(body.budgetCapUsd) > 0
        ? finiteNonNeg(body.budgetCapUsd)
        : db.settings.defaultBudgetCapUsd;
    const dollarExtendedUsd = finiteNonNeg(body.dollarExtendedUsd);
    const spendUsd = finiteNonNeg(body.spendUsd);
    const budgetUsd =
      body.budgetUsd !== undefined && finiteNonNeg(body.budgetUsd) > 0
        ? finiteNonNeg(body.budgetUsd)
        : round2(budgetCapUsd + dollarExtendedUsd);

    const cleanEmail = (v: unknown): string => {
      const s = cleanStr(v, 160);
      return /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]{2,}$/.test(s) ? s : '';
    };
    const boostDone = Boolean(body.boostDone);
    const adType = cleanStr(body.adType, 60) || 'SMS / Messages';
    const resultsRaw = body.resultsRaw !== undefined ? cleanStr(body.resultsRaw, 60) : String(smsLeads);

    const campaign: Campaign = {
      id,
      code,
      name,
      nameBn: cleanStr(body.nameBn, 160) || name,
      mobileNo: cleanStr(body.mobileNo, 30),
      email: cleanEmail(body.email),
      teamLeader: cleanStr(body.teamLeader, 80) || cleanStr(body.owner, 80) || req.authUser!.name,
      boostNo: cleanStr(body.boostNo, 30) || '1st Boost',
      boostFrom: cleanStr(body.boostFrom, 80) || 'Gonoshastho Homeo',
      boostRequestDate: cleanStr(body.boostRequestDate, 20) || cleanStr(body.startDate, 20) || new Date().toISOString().slice(0, 10),
      joiningDate: cleanStr(body.joiningDate, 20),
      gender: body.gender === 'Male' || body.gender === 'Female' || body.gender === 'Other' ? body.gender : '',
      campaignType,
      adType,
      resultsRaw,
      billStatus,
      boostDone,
      boostDoneDate: boostDone ? cleanStr(body.boostDoneDate, 30) || new Date().toISOString().slice(0, 10) : null,
      websiteDone: Boolean(body.websiteDone),
      googleFormDone: Boolean(body.googleFormDone),
      boostStatus,
      channel,
      status,
      region: cleanStr(body.region, 80) || 'Dhaka Division',
      owner: cleanStr(body.owner, 80) || cleanStr(body.teamLeader, 80) || req.authUser!.name,
      startDate: cleanStr(body.startDate, 20) || new Date().toISOString().slice(0, 10),
      endDate: cleanStr(body.endDate, 20) || new Date().toISOString().slice(0, 10),
      hasNoEndDate: Boolean(body.hasNoEndDate),
      boostDateExtendedDays: finiteInt(body.boostDateExtendedDays),
      dollarExtendedUsd,
      budgetCapUsd,
      budgetUsd,
      spendUsd,
      reach: finiteInt(body.reach),
      impressions: finiteInt(body.impressions),
      leads,
      smsLeads,
      conversions: finiteInt(body.conversions),
      problem: cleanStr(body.problem, 400),
      solution: cleanStr(body.solution, 400),
      facebookPageLink: cleanHttpUrl(body.facebookPageLink),
      boostPostLink: cleanHttpUrl(body.boostPostLink),
      adCreativeId: cleanStr(body.adCreativeId, 60),
      notes: cleanStr(body.notes, 600),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    // Append at the end so the most recently added campaign appears last
    db.campaigns.push(campaign);

    // Auto-create linked Boost & Taka tracker payment if requested (default true when spend > 0)
    if (body.autoLinkPayment !== false && spendUsd > 0) {
      const payment: Payment = {
        id: `pay-${crypto.randomUUID().slice(0, 8)}`,
        invoiceNo: `BST-${new Date().getFullYear()}-${String(db.payments.length + 1).padStart(3, '0')}`,
        campaignId: campaign.id,
        campaignName: campaign.name,
        mobileNo: campaign.mobileNo,
        boostNo: campaign.boostNo,
        description: `${campaign.boostNo} Bill — ${campaign.name}`,
        amountUsd: spendUsd,
        paidUsd: billStatus === 'done' ? spendUsd : 0,
        exchangeRate: db.settings.usdToBdtRate,
        status: billStatus === 'done' ? 'paid' : 'pending',
        method: 'bKash',
        dueDate: campaign.endDate,
        paidDate: billStatus === 'done' ? new Date().toISOString().slice(0, 10) : null,
        reference: billStatus === 'done' ? 'AUTO-PAID' : 'AUTO-LINKED',
        notes: '',
        updatedAt: new Date().toISOString(),
      };
      db.payments.unshift(payment);
    }

    if (billStatus === 'done') {
      pushBillDoneNotification(db, campaign, req.authUser!.name);
    }

    appendAudit(db, {
      actorEmail: req.authUser!.email,
      actorName: req.authUser!.name,
      actorRole: req.authUser!.role,
      module: 'campaigns',
      action: 'create',
      entityId: campaign.id,
      summary: `Created boost campaign ${campaign.code} (${campaign.name}) — Spend $${campaign.spendUsd.toFixed(2)}.`,
    });
    saveDb(db);
    res.status(201).json({ campaign });
  });

  app.patch('/api/campaigns/:id/bill-status', requireAdmin, (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const idx = db.campaigns.findIndex((c) => c.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Campaign not found.' });
      return;
    }
    const billStatus: BillStatus = req.body?.billStatus === 'done' ? 'done' : 'pending';
    const campaign = db.campaigns[idx];
    const prevStatus = campaign.billStatus;
    campaign.billStatus = billStatus;
    campaign.updatedAt = new Date().toISOString();

    db.payments.forEach((p) => {
      if (p.campaignId === campaign.id) {
        p.status = billStatus === 'done' ? 'paid' : 'pending';
        p.paidUsd = billStatus === 'done' ? p.amountUsd : 0;
        p.paidDate = billStatus === 'done' ? new Date().toISOString().slice(0, 10) : null;
        p.updatedAt = new Date().toISOString();
      }
    });

    if (billStatus === 'done' && prevStatus !== 'done') {
      pushBillDoneNotification(db, campaign, req.authUser!.name);
    }

    appendAudit(db, {
      actorEmail: req.authUser!.email,
      actorName: req.authUser!.name,
      actorRole: req.authUser!.role,
      module: 'campaigns',
      action: 'status',
      entityId: campaign.id,
      summary: `Marked ${campaign.code} (${campaign.name}) bill as ${billStatus === 'done' ? 'Done' : 'Pending'}.`,
    });
    saveDb(db);
    res.json({ campaign, notifications: db.notifications });
  });

  app.patch('/api/campaigns/:id/boost-status', requireAdmin, (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const idx = db.campaigns.findIndex((c) => c.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Campaign not found.' });
      return;
    }
    const campaign = db.campaigns[idx];
    const nextDone = Boolean(req.body?.boostDone);
    const today = new Date().toISOString().slice(0, 10);
    campaign.boostDone = nextDone;
    campaign.boostDoneDate = nextDone ? today : null;
    if (req.body?.boostStatus && BOOST_STATUSES.includes(req.body.boostStatus)) {
      campaign.boostStatus = req.body.boostStatus as BoostUpdateStatus;
    }
    campaign.updatedAt = new Date().toISOString();

    if (nextDone) {
      db.notifications.unshift({
        id: `ntf-${crypto.randomUUID().slice(0, 8)}`,
        title: `Boost Done: ${campaign.name}`,
        titleBn: `বুস্ট সম্পন্ন: ${campaign.nameBn || campaign.name}`,
        body: `${campaign.boostNo} for ${campaign.name} was ticked Boost Done on ${today}. Send notification via Email, Phone, SMS, WhatsApp or Facebook.`,
        bodyBn: `${campaign.nameBn || campaign.name} এর ${campaign.boostNo} আজ (${today}) বুস্ট সম্পন্ন হয়েছে। ইমেইল, ফোন, SMS, WhatsApp বা Facebook-এ বিজ্ঞপ্তি পাঠান।`,
        severity: 'info',
        timestamp: new Date().toISOString(),
        read: false,
        targetTab: 'campaigns',
      });
      if (db.notifications.length > 50) {
        db.notifications = db.notifications.slice(0, 50);
      }
    }

    appendAudit(db, {
      actorEmail: req.authUser!.email,
      actorName: req.authUser!.name,
      actorRole: req.authUser!.role,
      module: 'campaigns',
      action: 'status',
      entityId: campaign.id,
      summary: `Marked ${campaign.code} (${campaign.name}) boost as ${nextDone ? 'Boost Done ✓' : 'Boost Pending'}.`,
    });
    saveDb(db);
    res.json({ campaign });
  });

  app.patch('/api/campaigns/:id/checklists', requireAdmin, (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const idx = db.campaigns.findIndex((c) => c.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Campaign not found.' });
      return;
    }
    const campaign = db.campaigns[idx];
    const parts: string[] = [];
    if (typeof req.body?.websiteDone === 'boolean') {
      campaign.websiteDone = req.body.websiteDone;
      parts.push(`Website=${req.body.websiteDone ? 'Done' : 'Pending'}`);
    }
    if (typeof req.body?.googleFormDone === 'boolean') {
      campaign.googleFormDone = req.body.googleFormDone;
      parts.push(`Google Form=${req.body.googleFormDone ? 'Done' : 'Pending'}`);
    }
    campaign.updatedAt = new Date().toISOString();

    if (parts.length > 0) {
      appendAudit(db, {
        actorEmail: req.authUser!.email,
        actorName: req.authUser!.name,
        actorRole: req.authUser!.role,
        module: 'campaigns',
        action: 'status',
        entityId: campaign.id,
        summary: `Updated checklist for ${campaign.code} (${campaign.name}): ${parts.join(', ')}.`,
      });
    }
    saveDb(db);
    res.json({ campaign });
  });

  app.post('/api/campaigns/:id/notify-boost-done', requireAdmin, (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const campaign = db.campaigns.find((c) => c.id === req.params.id);
    if (!campaign) {
      res.status(404).json({ error: 'Campaign not found.' });
      return;
    }
    const allowedChannels = ['email', 'phone', 'sms', 'whatsapp', 'facebook', 'copy'] as const;
    const channel = allowedChannels.includes(req.body?.channel) ? req.body.channel : 'copy';
    const note = cleanStr(req.body?.message, 300);

    appendAudit(db, {
      actorEmail: req.authUser!.email,
      actorName: req.authUser!.name,
      actorRole: req.authUser!.role,
      module: 'campaigns',
      action: 'update',
      entityId: campaign.id,
      summary: `Opened Boost Done notification for ${campaign.code} (${campaign.name}) via ${channel.toUpperCase()}${note ? ' (message prepared)' : ''}.`,
    });
    saveDb(db);
    res.json({ ok: true, channel });
  });

  app.put('/api/campaigns/:id', requireAdmin, (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const idx = db.campaigns.findIndex((c) => c.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Campaign not found.' });
      return;
    }
    const existing = db.campaigns[idx];
    const body = req.body || {};
    const name = body.name !== undefined ? cleanStr(body.name, 120) || existing.name : existing.name;
    const status = CAMPAIGN_STATUSES.includes(body.status)
      ? (body.status as CampaignStatus)
      : existing.status;
    const campaignType = CAMPAIGN_TYPES.includes(body.campaignType)
      ? (body.campaignType as CampaignType)
      : existing.campaignType;
    const billStatus = BILL_STATUSES.includes(body.billStatus)
      ? (body.billStatus as BillStatus)
      : existing.billStatus;
    const boostStatus = BOOST_STATUSES.includes(body.boostStatus)
      ? (body.boostStatus as BoostUpdateStatus)
      : existing.boostStatus;
    const channel = CAMPAIGN_CHANNELS.includes(body.channel)
      ? (body.channel as CampaignChannel)
      : existing.channel;

    const cleanEmail = (v: unknown): string => {
      const s = cleanStr(v, 160);
      return /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]{2,}$/.test(s) ? s : '';
    };
    const nextBoostDone =
      body.boostDone !== undefined ? Boolean(body.boostDone) : Boolean(existing.boostDone);

    const updated: Campaign = {
      ...existing,
      code: cleanStr(body.code, 24) || existing.code,
      name,
      nameBn: body.nameBn !== undefined ? cleanStr(body.nameBn, 160) || name : existing.nameBn,
      mobileNo: body.mobileNo !== undefined ? cleanStr(body.mobileNo, 30) : existing.mobileNo,
      email: body.email !== undefined ? cleanEmail(body.email) : existing.email ?? '',
      teamLeader: body.teamLeader !== undefined ? cleanStr(body.teamLeader, 80) : existing.teamLeader,
      boostNo: body.boostNo !== undefined ? cleanStr(body.boostNo, 30) || existing.boostNo : existing.boostNo,
      boostFrom: body.boostFrom !== undefined ? cleanStr(body.boostFrom, 80) : existing.boostFrom ?? 'Gonoshastho Homeo',
      boostRequestDate:
        body.boostRequestDate !== undefined ? cleanStr(body.boostRequestDate, 20) : existing.boostRequestDate ?? existing.startDate,
      joiningDate: body.joiningDate !== undefined ? cleanStr(body.joiningDate, 20) : existing.joiningDate ?? '',
      gender:
        body.gender !== undefined
          ? body.gender === 'Male' || body.gender === 'Female' || body.gender === 'Other'
            ? body.gender
            : ''
          : existing.gender ?? '',
      campaignType,
      adType: body.adType !== undefined ? cleanStr(body.adType, 60) || 'SMS / Messages' : existing.adType ?? 'SMS / Messages',
      resultsRaw: body.resultsRaw !== undefined ? cleanStr(body.resultsRaw, 60) : existing.resultsRaw ?? String(existing.smsLeads || existing.leads || 0),
      billStatus,
      boostDone: nextBoostDone,
      boostDoneDate: nextBoostDone
        ? (typeof body.boostDoneDate === 'string' && body.boostDoneDate.trim()
            ? cleanStr(body.boostDoneDate, 30)
            : existing.boostDoneDate || new Date().toISOString().slice(0, 10))
        : null,
      websiteDone:
        body.websiteDone !== undefined ? Boolean(body.websiteDone) : Boolean(existing.websiteDone),
      googleFormDone:
        body.googleFormDone !== undefined ? Boolean(body.googleFormDone) : Boolean(existing.googleFormDone),
      boostStatus,
      channel,
      status,
      region: body.region !== undefined ? cleanStr(body.region, 80) : existing.region,
      owner: body.owner !== undefined ? cleanStr(body.owner, 80) : existing.owner,
      startDate: body.startDate !== undefined ? cleanStr(body.startDate, 20) : existing.startDate,
      endDate: body.endDate !== undefined ? cleanStr(body.endDate, 20) : existing.endDate,
      hasNoEndDate: body.hasNoEndDate !== undefined ? Boolean(body.hasNoEndDate) : existing.hasNoEndDate,
      boostDateExtendedDays:
        body.boostDateExtendedDays !== undefined
          ? finiteInt(body.boostDateExtendedDays)
          : existing.boostDateExtendedDays,
      dollarExtendedUsd:
        body.dollarExtendedUsd !== undefined
          ? finiteNonNeg(body.dollarExtendedUsd)
          : existing.dollarExtendedUsd,
      budgetCapUsd:
        body.budgetCapUsd !== undefined && finiteNonNeg(body.budgetCapUsd) > 0
          ? finiteNonNeg(body.budgetCapUsd)
          : existing.budgetCapUsd,
      budgetUsd: body.budgetUsd !== undefined ? finiteNonNeg(body.budgetUsd) : existing.budgetUsd,
      spendUsd: body.spendUsd !== undefined ? finiteNonNeg(body.spendUsd) : existing.spendUsd,
      reach: body.reach !== undefined ? finiteInt(body.reach) : existing.reach,
      impressions: body.impressions !== undefined ? finiteInt(body.impressions) : existing.impressions ?? 0,
      leads: body.leads !== undefined ? finiteInt(body.leads) : existing.leads,
      smsLeads: body.smsLeads !== undefined ? finiteInt(body.smsLeads) : existing.smsLeads,
      conversions: body.conversions !== undefined ? finiteInt(body.conversions) : existing.conversions,
      problem: body.problem !== undefined ? cleanStr(body.problem, 400) : existing.problem,
      solution: body.solution !== undefined ? cleanStr(body.solution, 400) : existing.solution,
      facebookPageLink:
        body.facebookPageLink !== undefined
          ? cleanHttpUrl(body.facebookPageLink)
          : existing.facebookPageLink,
      boostPostLink:
        body.boostPostLink !== undefined
          ? cleanHttpUrl(body.boostPostLink)
          : existing.boostPostLink,
      adCreativeId:
        body.adCreativeId !== undefined ? cleanStr(body.adCreativeId, 60) : existing.adCreativeId,
      notes: body.notes !== undefined ? cleanStr(body.notes, 600) : existing.notes,
      updatedAt: new Date().toISOString(),
    };

    db.campaigns[idx] = updated;

    // Auto-sync linked payment metadata and boost spend if linked
    db.payments.forEach((p) => {
      if (p.campaignId === updated.id) {
        p.campaignName = updated.name;
        p.mobileNo = updated.mobileNo;
        p.boostNo = updated.boostNo;
        if (updated.billStatus === 'done' && p.status !== 'paid') {
          p.status = 'paid';
          p.paidUsd = p.amountUsd;
          p.paidDate = p.paidDate || new Date().toISOString().slice(0, 10);
        }
        p.updatedAt = new Date().toISOString();
      }
    });

    if (updated.billStatus === 'done' && existing.billStatus !== 'done') {
      pushBillDoneNotification(db, updated, req.authUser!.name);
    }

    appendAudit(db, {
      actorEmail: req.authUser!.email,
      actorName: req.authUser!.name,
      actorRole: req.authUser!.role,
      module: 'campaigns',
      action: 'update',
      entityId: updated.id,
      summary: `Updated campaign ${updated.code} (${updated.name}) — Boost: ${updated.boostStatus}, Bill: ${updated.billStatus}.`,
    });
    saveDb(db);
    res.json({ campaign: updated });
  });

  app.delete('/api/campaigns/:id', requireAdmin, (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const idx = db.campaigns.findIndex((c) => c.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Campaign not found.' });
      return;
    }
    const [removed] = db.campaigns.splice(idx, 1);
    appendAudit(db, {
      actorEmail: req.authUser!.email,
      actorName: req.authUser!.name,
      actorRole: req.authUser!.role,
      module: 'campaigns',
      action: 'delete',
      entityId: removed.id,
      summary: `Deleted campaign ${removed.code} (${removed.name}).`,
    });
    saveDb(db);
    res.json({ ok: true, id: removed.id });
  });

  // ----------------- PAYMENTS (Authenticated read, Admin write) -----------------
  app.get('/api/payments', requireAuth, (_req, res) => {
    res.json({ payments: getDb().payments });
  });

  app.post('/api/payments', requireAdmin, (req: AuthenticatedRequest, res) => {
    const body = req.body || {};
    const description = cleanStr(body.description, 160);
    if (!description) {
      res.status(400).json({ error: 'Payment description is required.' });
      return;
    }

    const db = getDb();
    const amountUsd = finiteNonNeg(body.amountUsd);
    if (amountUsd <= 0) {
      res.status(400).json({ error: 'Payment amount must be greater than zero.' });
      return;
    }

    const rawPaid = finiteNonNeg(body.paidUsd);
    const paidUsd = Math.min(amountUsd, rawPaid);
    let status: PaymentStatus = PAYMENT_STATUSES.includes(body.status)
      ? (body.status as PaymentStatus)
      : 'pending';
    if (paidUsd >= amountUsd) status = 'paid';
    else if (paidUsd > 0) status = 'partial';

    const finalPaidUsd = status === 'paid' ? amountUsd : status === 'pending' ? 0 : paidUsd;
    const campaign = db.campaigns.find((c) => c.id === body.campaignId);
    const method = PAYMENT_METHODS.includes(body.method)
      ? (body.method as PaymentMethod)
      : 'bKash';

    let receiptUrl = '';
    if (body.receiptDataUrl) {
      try {
        receiptUrl = saveBase64Image(body.receiptDataUrl);
      } catch (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid receipt image.' });
        return;
      }
    }

    const payment: Payment = {
      id: `pay-${crypto.randomUUID().slice(0, 8)}`,
      invoiceNo:
        cleanStr(body.invoiceNo, 30) ||
        `BST-${new Date().getFullYear()}-${String(db.payments.length + 1).padStart(3, '0')}`,
      campaignId: campaign?.id || cleanStr(body.campaignId, 40) || 'general',
      campaignName: campaign?.name || cleanStr(body.campaignName, 120) || 'General Operations',
      mobileNo: cleanStr(body.mobileNo, 30) || campaign?.mobileNo || '',
      boostNo: cleanStr(body.boostNo, 30) || campaign?.boostNo || '1st Boost',
      description,
      amountUsd,
      paidUsd: finalPaidUsd,
      exchangeRate:
        finiteNonNeg(body.exchangeRate) > 0
          ? finiteNonNeg(body.exchangeRate)
          : db.settings.usdToBdtRate,
      status,
      method,
      dueDate: cleanStr(body.dueDate, 20) || new Date().toISOString().slice(0, 10),
      paidDate:
        status === 'pending'
          ? null
          : cleanStr(body.paidDate, 20) || new Date().toISOString().slice(0, 10),
      reference: cleanStr(body.reference, 80) || 'REF-MANUAL',
      notes: cleanStr(body.notes, 300),
      receiptUrl,
      updatedAt: new Date().toISOString(),
    };

    if (campaign) {
      campaign.billStatus = status === 'paid' ? 'done' : 'pending';
    }

    db.payments.unshift(payment);
    appendAudit(db, {
      actorEmail: req.authUser!.email,
      actorName: req.authUser!.name,
      actorRole: req.authUser!.role,
      module: 'payments',
      action: 'create',
      entityId: payment.id,
      summary: `Recorded ${payment.status} bill ${payment.invoiceNo} ($${payment.amountUsd.toFixed(2)}) via ${payment.method}.`,
    });
    saveDb(db);
    res.status(201).json({ payment });
  });

  app.put('/api/payments/:id', requireAdmin, (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const idx = db.payments.findIndex((p) => p.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Payment record not found.' });
      return;
    }
    const existing = db.payments[idx];
    const body = req.body || {};

    const amountUsd =
      body.amountUsd !== undefined
        ? Math.max(0.01, finiteNonNeg(body.amountUsd, existing.amountUsd))
        : existing.amountUsd;
    const requestedStatus: PaymentStatus = PAYMENT_STATUSES.includes(body.status)
      ? (body.status as PaymentStatus)
      : existing.status;

    let paidUsd =
      body.paidUsd !== undefined
        ? Math.min(amountUsd, finiteNonNeg(body.paidUsd))
        : existing.paidUsd;
    let status: PaymentStatus = requestedStatus;
    if (requestedStatus === 'paid') {
      paidUsd = amountUsd;
    } else if (requestedStatus === 'pending') {
      paidUsd = 0;
    } else if (paidUsd >= amountUsd) {
      status = 'paid';
      paidUsd = amountUsd;
    } else if (paidUsd === 0) {
      status = 'pending';
    }

    const campaign = body.campaignId
      ? db.campaigns.find((c) => c.id === body.campaignId)
      : db.campaigns.find((c) => c.id === existing.campaignId);

    let receiptUrl = existing.receiptUrl || '';
    if (body.receiptDataUrl) {
      try {
        const savedUrl = saveBase64Image(body.receiptDataUrl);
        if (receiptUrl && receiptUrl !== savedUrl) {
          removeUploadFileIfLocal(receiptUrl);
        }
        receiptUrl = savedUrl;
      } catch (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid receipt image.' });
        return;
      }
    } else if (body.receiptUrl === '') {
      removeUploadFileIfLocal(receiptUrl);
      receiptUrl = '';
    }

    const updated: Payment = {
      ...existing,
      invoiceNo:
        body.invoiceNo !== undefined
          ? cleanStr(body.invoiceNo, 30) || existing.invoiceNo
          : existing.invoiceNo,
      campaignId: campaign?.id || existing.campaignId,
      campaignName: campaign?.name || cleanStr(body.campaignName, 120) || existing.campaignName,
      mobileNo:
        body.mobileNo !== undefined ? cleanStr(body.mobileNo, 30) : campaign?.mobileNo || existing.mobileNo,
      boostNo:
        body.boostNo !== undefined ? cleanStr(body.boostNo, 30) : campaign?.boostNo || existing.boostNo,
      description:
        body.description !== undefined
          ? cleanStr(body.description, 160) || existing.description
          : existing.description,
      amountUsd,
      paidUsd,
      exchangeRate:
        body.exchangeRate !== undefined && finiteNonNeg(body.exchangeRate) > 0
          ? finiteNonNeg(body.exchangeRate)
          : existing.exchangeRate,
      status,
      method: PAYMENT_METHODS.includes(body.method)
        ? (body.method as PaymentMethod)
        : existing.method,
      dueDate:
        body.dueDate !== undefined ? cleanStr(body.dueDate, 20) || existing.dueDate : existing.dueDate,
      paidDate:
        status === 'pending'
          ? null
          : body.paidDate !== undefined
          ? cleanStr(body.paidDate, 20) || new Date().toISOString().slice(0, 10)
          : existing.paidDate || new Date().toISOString().slice(0, 10),
      reference: body.reference !== undefined ? cleanStr(body.reference, 80) : existing.reference,
      notes: body.notes !== undefined ? cleanStr(body.notes, 300) : existing.notes,
      receiptUrl,
      updatedAt: new Date().toISOString(),
    };

    db.payments[idx] = updated;
    if (campaign) {
      campaign.billStatus = updated.status === 'paid' ? 'done' : 'pending';
    }

    appendAudit(db, {
      actorEmail: req.authUser!.email,
      actorName: req.authUser!.name,
      actorRole: req.authUser!.role,
      module: 'payments',
      action: 'update',
      entityId: updated.id,
      summary: `Updated bill ${updated.invoiceNo} — Paid $${updated.paidUsd.toFixed(2)} / $${updated.amountUsd.toFixed(2)} (${updated.status}).`,
    });
    saveDb(db);
    res.json({ payment: updated });
  });

  app.delete('/api/payments/:id', requireAdmin, (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const idx = db.payments.findIndex((p) => p.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Payment record not found.' });
      return;
    }
    const [removed] = db.payments.splice(idx, 1);
    appendAudit(db, {
      actorEmail: req.authUser!.email,
      actorName: req.authUser!.name,
      actorRole: req.authUser!.role,
      module: 'payments',
      action: 'delete',
      entityId: removed.id,
      summary: `Deleted bill ${removed.invoiceNo} (${removed.description}).`,
    });
    saveDb(db);
    res.json({ ok: true, id: removed.id });
  });

  // ----------------- CALCULATOR LOGS (Authenticated read, Admin write) -----------------
  app.get('/api/calculator-logs', requireAuth, (_req, res) => {
    res.json({ calculatorLogs: getDb().calculatorLogs });
  });

  app.post('/api/calculator-logs', requireAdmin, (req: AuthenticatedRequest, res) => {
    const body = req.body || {};
    const campaignName = cleanStr(body.campaignName, 120);
    if (!campaignName) {
      res.status(400).json({ error: 'Campaign name is required.' });
      return;
    }
    const db = getDb();
    const item: CalculatorLogItem = {
      id: `calc-${crypto.randomUUID().slice(0, 8)}`,
      campaignName,
      adDays: Math.min(365, Math.max(1, finiteInt(body.adDays, 7))),
      startDate: cleanStr(body.startDate, 20) || new Date().toISOString().slice(0, 10),
      baseTaka: finiteNonNeg(body.baseTaka, db.settings.baseTakaInput),
      dollarOverride:
        body.dollarOverride !== null && body.dollarOverride !== undefined && Number(body.dollarOverride) > 0
          ? finiteNonNeg(body.dollarOverride)
          : null,
      rate:
        finiteNonNeg(body.rate) > 0 ? finiteNonNeg(body.rate) : db.settings.usdToBdtRate,
      dollarCutUsd: finiteNonNeg(body.dollarCutUsd, 0),
      updatedAt: new Date().toISOString(),
    };
    db.calculatorLogs.push(item);
    appendAudit(db, {
      actorEmail: req.authUser!.email,
      actorName: req.authUser!.name,
      actorRole: req.authUser!.role,
      module: 'calculator',
      action: 'create',
      entityId: item.id,
      summary: `Added calculator plan "${item.campaignName}" (${item.adDays}d, ৳${item.baseTaka}).`,
    });
    saveDb(db);
    res.status(201).json({ item });
  });

  app.put('/api/calculator-logs/:id', requireAdmin, (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const idx = db.calculatorLogs.findIndex((i) => i.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Calculator row not found.' });
      return;
    }
    const existing = db.calculatorLogs[idx];
    const body = req.body || {};
    const updated: CalculatorLogItem = {
      ...existing,
      campaignName:
        body.campaignName !== undefined
          ? cleanStr(body.campaignName, 120) || existing.campaignName
          : existing.campaignName,
      adDays:
        body.adDays !== undefined
          ? Math.min(365, Math.max(1, finiteInt(body.adDays, existing.adDays)))
          : existing.adDays,
      startDate:
        body.startDate !== undefined
          ? cleanStr(body.startDate, 20) || existing.startDate
          : existing.startDate,
      baseTaka:
        body.baseTaka !== undefined ? finiteNonNeg(body.baseTaka, existing.baseTaka) : existing.baseTaka,
      dollarOverride:
        body.dollarOverride === null
          ? null
          : body.dollarOverride !== undefined
          ? finiteNonNeg(body.dollarOverride)
          : existing.dollarOverride,
      rate:
        body.rate !== undefined && finiteNonNeg(body.rate) > 0
          ? finiteNonNeg(body.rate)
          : existing.rate,
      dollarCutUsd:
        body.dollarCutUsd !== undefined
          ? finiteNonNeg(body.dollarCutUsd)
          : existing.dollarCutUsd,
      updatedAt: new Date().toISOString(),
    };
    db.calculatorLogs[idx] = updated;
    appendAudit(db, {
      actorEmail: req.authUser!.email,
      actorName: req.authUser!.name,
      actorRole: req.authUser!.role,
      module: 'calculator',
      action: 'update',
      entityId: updated.id,
      summary: `Updated calculator plan "${updated.campaignName}" (${updated.adDays}d, ৳${updated.baseTaka}).`,
    });
    saveDb(db);
    res.json({ item: updated });
  });

  app.delete('/api/calculator-logs/:id', requireAdmin, (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const idx = db.calculatorLogs.findIndex((i) => i.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Calculator row not found.' });
      return;
    }
    const [removed] = db.calculatorLogs.splice(idx, 1);
    appendAudit(db, {
      actorEmail: req.authUser!.email,
      actorName: req.authUser!.name,
      actorRole: req.authUser!.role,
      module: 'calculator',
      action: 'delete',
      entityId: removed.id,
      summary: `Removed calculator plan "${removed.campaignName}".`,
    });
    saveDb(db);
    res.json({ ok: true, id: removed.id });
  });

  // ----------------- APPOINTMENTS (Authenticated read, Admin write) -----------------
  app.get('/api/appointments', requireAuth, (_req, res) => {
    res.json({ appointments: getDb().appointments });
  });

  app.post('/api/appointments', requireAdmin, (req: AuthenticatedRequest, res) => {
    const body = req.body || {};
    const title = cleanStr(body.title, 120);
    if (!title) {
      res.status(400).json({ error: 'Appointment title is required.' });
      return;
    }

    const db = getDb();
    const appointment: Appointment = {
      id: `apt-${crypto.randomUUID().slice(0, 8)}`,
      title,
      titleBn: cleanStr(body.titleBn, 160) || title,
      type: APPOINTMENT_TYPES.includes(body.type)
        ? (body.type as AppointmentType)
        : 'Consultation',
      participant: cleanStr(body.participant, 100) || 'Operations Team',
      branch: cleanStr(body.branch, 100) || 'Dhanmondi Head Office',
      date: cleanStr(body.date, 20) || new Date().toISOString().slice(0, 10),
      time: cleanStr(body.time, 10) || '10:00',
      durationMins: Math.min(480, Math.max(15, finiteInt(body.durationMins, 45))),
      status: APPOINTMENT_STATUSES.includes(body.status)
        ? (body.status as AppointmentStatus)
        : 'upcoming',
      notes: cleanStr(body.notes, 500),
      updatedAt: new Date().toISOString(),
    };

    db.appointments.unshift(appointment);
    appendAudit(db, {
      actorEmail: req.authUser!.email,
      actorName: req.authUser!.name,
      actorRole: req.authUser!.role,
      module: 'appointments',
      action: 'create',
      entityId: appointment.id,
      summary: `Scheduled "${appointment.title}" on ${appointment.date} at ${appointment.time}.`,
    });
    saveDb(db);
    res.status(201).json({ appointment });
  });

  app.put('/api/appointments/:id', requireAdmin, (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const idx = db.appointments.findIndex((a) => a.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Appointment not found.' });
      return;
    }
    const existing = db.appointments[idx];
    const body = req.body || {};

    const updated: Appointment = {
      ...existing,
      title: body.title !== undefined ? cleanStr(body.title, 120) || existing.title : existing.title,
      titleBn:
        body.titleBn !== undefined ? cleanStr(body.titleBn, 160) || existing.titleBn : existing.titleBn,
      type: APPOINTMENT_TYPES.includes(body.type) ? (body.type as AppointmentType) : existing.type,
      participant:
        body.participant !== undefined ? cleanStr(body.participant, 100) : existing.participant,
      branch: body.branch !== undefined ? cleanStr(body.branch, 100) : existing.branch,
      date: body.date !== undefined ? cleanStr(body.date, 20) || existing.date : existing.date,
      time: body.time !== undefined ? cleanStr(body.time, 10) || existing.time : existing.time,
      durationMins:
        body.durationMins !== undefined
          ? Math.min(480, Math.max(15, finiteInt(body.durationMins, existing.durationMins)))
          : existing.durationMins,
      status: APPOINTMENT_STATUSES.includes(body.status)
        ? (body.status as AppointmentStatus)
        : existing.status,
      notes: body.notes !== undefined ? cleanStr(body.notes, 500) : existing.notes,
      updatedAt: new Date().toISOString(),
    };

    db.appointments[idx] = updated;
    appendAudit(db, {
      actorEmail: req.authUser!.email,
      actorName: req.authUser!.name,
      actorRole: req.authUser!.role,
      module: 'appointments',
      action: 'update',
      entityId: updated.id,
      summary: `Updated appointment "${updated.title}" — Status: ${updated.status}.`,
    });
    saveDb(db);
    res.json({ appointment: updated });
  });

  app.delete('/api/appointments/:id', requireAdmin, (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const idx = db.appointments.findIndex((a) => a.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Appointment not found.' });
      return;
    }
    const [removed] = db.appointments.splice(idx, 1);
    appendAudit(db, {
      actorEmail: req.authUser!.email,
      actorName: req.authUser!.name,
      actorRole: req.authUser!.role,
      module: 'appointments',
      action: 'delete',
      entityId: removed.id,
      summary: `Deleted appointment "${removed.title}".`,
    });
    saveDb(db);
    res.json({ ok: true, id: removed.id });
  });

  // ----------------- ADMIN ONLY: FINANCIAL SETTINGS & FX RATE -----------------
  app.put('/api/admin/settings', requireAdmin, (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const body = req.body || {};
    const mainDollarRate =
      body.mainDollarRate !== undefined
        ? finiteNonNeg(body.mainDollarRate, db.settings.mainDollarRate)
        : db.settings.mainDollarRate;
    const vatRatePercent =
      body.vatRatePercent !== undefined
        ? Math.min(100, finiteNonNeg(body.vatRatePercent, db.settings.vatRatePercent))
        : db.settings.vatRatePercent;
    const taxRatePercent =
      body.taxRatePercent !== undefined
        ? Math.min(100, finiteNonNeg(body.taxRatePercent, db.settings.taxRatePercent))
        : db.settings.taxRatePercent;
    const useCalculatedRate =
      body.useCalculatedRate !== undefined
        ? Boolean(body.useCalculatedRate)
        : db.settings.useCalculatedRate;

    const { totalRate } = calculateDollarRateBreakdown(
      mainDollarRate,
      vatRatePercent,
      taxRatePercent
    );
    const manualRate = finiteNonNeg(body.usdToBdtRate, db.settings.usdToBdtRate);
    const effectiveRate = useCalculatedRate ? totalRate : manualRate;

    if (effectiveRate <= 0 || effectiveRate > 500) {
      res.status(400).json({ error: 'Dollar rate must be between 1 and 500.' });
      return;
    }

    const defaultBudgetCapUsd =
      body.defaultBudgetCapUsd !== undefined && finiteNonNeg(body.defaultBudgetCapUsd) > 0
        ? finiteNonNeg(body.defaultBudgetCapUsd)
        : db.settings.defaultBudgetCapUsd;
    const baseTakaInput =
      body.baseTakaInput !== undefined && finiteNonNeg(body.baseTakaInput) > 0
        ? finiteNonNeg(body.baseTakaInput)
        : db.settings.baseTakaInput;

    const nextRates: Record<string, number> = {
      ...DEFAULT_CURRENCY_RATES,
      ...(db.settings.currencyRates || {}),
    };
    if (body.currencyRates && typeof body.currencyRates === 'object') {
      for (const [code, rawVal] of Object.entries(body.currencyRates as Record<string, unknown>)) {
        if (/^[A-Z]{3}$/.test(code) && code !== 'USD') {
          const num = Number(rawVal);
          if (Number.isFinite(num) && num > 0 && num < 100000) {
            nextRates[code] = Number(num.toFixed(4));
          }
        }
      }
    }
    nextRates.USD = 1;
    nextRates.BDT = effectiveRate;

    db.settings = {
      organizationName: cleanStr(body.organizationName, 100) || db.settings.organizationName,
      organizationNameBn: cleanStr(body.organizationNameBn, 120) || db.settings.organizationNameBn,
      mainDollarRate,
      vatRatePercent,
      taxRatePercent,
      useCalculatedRate,
      usdToBdtRate: effectiveRate,
      defaultBudgetCapUsd,
      baseTakaInput,
      fiscalYear: cleanStr(body.fiscalYear, 24) || db.settings.fiscalYear,
      defaultPaymentDueDays: Math.min(
        180,
        Math.max(1, finiteInt(body.defaultPaymentDueDays, db.settings.defaultPaymentDueDays))
      ),
      monthlyTargetUsd:
        body.monthlyTargetUsd !== undefined
          ? finiteNonNeg(body.monthlyTargetUsd, db.settings.monthlyTargetUsd)
          : db.settings.monthlyTargetUsd,
      taxId: cleanStr(body.taxId, 60) || db.settings.taxId,
      headOffice: cleanStr(body.headOffice, 200) || db.settings.headOffice,
      currencyRates: nextRates,
      updatedAt: new Date().toISOString(),
    };

    // Optionally apply updated rate to pending payments if requested
    if (body.applyRateToPendingPayments === true) {
      db.payments.forEach((p) => {
        if (p.status !== 'paid') {
          p.exchangeRate = effectiveRate;
        }
      });
    }

    appendAudit(db, {
      actorEmail: req.authUser!.email,
      actorName: req.authUser!.name,
      actorRole: req.authUser!.role,
      module: 'settings',
      action: 'update',
      entityId: 'financial-settings',
      summary: `Updated dollar rate to ৳${effectiveRate.toFixed(2)} (Base ৳${mainDollarRate.toFixed(2)}, VAT ${vatRatePercent}%, Tax ${taxRatePercent}%, Cap $${defaultBudgetCapUsd.toFixed(2)}).`,
    });
    saveDb(db);
    res.json({ settings: db.settings });
  });

  // ----------------- TEAM LEADERS (Authenticated read, Admin write) -----------------
  app.get('/api/team-leaders', requireAuth, (_req, res) => {
    res.json({ teamLeaders: getDb().teamLeaders });
  });

  app.post('/api/team-leaders', requireAdmin, (req: AuthenticatedRequest, res) => {
    const body = req.body || {};
    const name = cleanStr(body.name, 100);
    if (!name) {
      res.status(400).json({ error: 'Team leader name is required.' });
      return;
    }
    const emailRaw = cleanStr(body.email, 160);
    if (emailRaw && !isValidEmail(emailRaw)) {
      res.status(400).json({ error: 'Please provide a valid email address.' });
      return;
    }
    let avatarUrl = '';
    if (body.avatarDataUrl) {
      try {
        avatarUrl = saveBase64Image(body.avatarDataUrl);
      } catch (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid photo upload.' });
        return;
      }
    }

    const db = getDb();
    const nowIso = new Date().toISOString();
    const leader: TeamLeader = {
      id: `tl-${crypto.randomUUID().slice(0, 8)}`,
      name,
      nameBn: cleanStr(body.nameBn, 120) || name,
      phone: cleanStr(body.phone, 30),
      email: emailRaw,
      facebookId: cleanFbIdOrLink(body.facebookId),
      designation: cleanStr(body.designation, 80),
      department: cleanStr(body.department, 80),
      region: cleanStr(body.region, 80),
      avatarUrl,
      notes: cleanStr(body.notes, 400),
      status: body.status === 'inactive' ? 'inactive' : 'active',
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    db.teamLeaders.push(leader);
    appendAudit(db, {
      actorEmail: req.authUser!.email,
      actorName: req.authUser!.name,
      actorRole: req.authUser!.role,
      module: 'team_leaders',
      action: 'create',
      entityId: leader.id,
      summary: `Added team leader ${leader.name}.`,
    });
    saveDb(db);
    res.status(201).json({ teamLeader: leader });
  });

  app.put('/api/team-leaders/:id', requireAdmin, (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const idx = db.teamLeaders.findIndex((tl) => tl.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Team leader not found.' });
      return;
    }
    const existing = db.teamLeaders[idx];
    const body = req.body || {};
    const name = body.name !== undefined ? cleanStr(body.name, 100) : existing.name;
    if (!name) {
      res.status(400).json({ error: 'Team leader name is required.' });
      return;
    }
    const emailRaw = body.email !== undefined ? cleanStr(body.email, 160) : existing.email;
    if (emailRaw && !isValidEmail(emailRaw)) {
      res.status(400).json({ error: 'Please provide a valid email address.' });
      return;
    }

    let avatarUrl = existing.avatarUrl || '';
    if (body.avatarDataUrl) {
      try {
        const saved = saveBase64Image(body.avatarDataUrl);
        if (avatarUrl && avatarUrl !== saved) removeUploadFileIfLocal(avatarUrl);
        avatarUrl = saved;
      } catch (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid photo upload.' });
        return;
      }
    } else if (body.avatarUrl === '') {
      removeUploadFileIfLocal(avatarUrl);
      avatarUrl = '';
    }

    const updated: TeamLeader = {
      ...existing,
      name,
      nameBn: body.nameBn !== undefined ? cleanStr(body.nameBn, 120) || name : existing.nameBn,
      phone: body.phone !== undefined ? cleanStr(body.phone, 30) : existing.phone,
      email: emailRaw,
      facebookId: body.facebookId !== undefined ? cleanFbIdOrLink(body.facebookId) : existing.facebookId,
      designation: body.designation !== undefined ? cleanStr(body.designation, 80) : existing.designation,
      department: body.department !== undefined ? cleanStr(body.department, 80) : existing.department,
      region: body.region !== undefined ? cleanStr(body.region, 80) : existing.region,
      avatarUrl,
      notes: body.notes !== undefined ? cleanStr(body.notes, 400) : existing.notes,
      status: body.status === 'inactive' ? 'inactive' : body.status === 'active' ? 'active' : existing.status,
      updatedAt: new Date().toISOString(),
    };
    db.teamLeaders[idx] = updated;
    appendAudit(db, {
      actorEmail: req.authUser!.email,
      actorName: req.authUser!.name,
      actorRole: req.authUser!.role,
      module: 'team_leaders',
      action: 'update',
      entityId: updated.id,
      summary: `Updated team leader ${updated.name}.`,
    });
    saveDb(db);
    res.json({ teamLeader: updated });
  });

  app.delete('/api/team-leaders/:id', requireAdmin, (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const idx = db.teamLeaders.findIndex((tl) => tl.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Team leader not found.' });
      return;
    }
    const [removed] = db.teamLeaders.splice(idx, 1);
    removeUploadFileIfLocal(removed.avatarUrl);
    appendAudit(db, {
      actorEmail: req.authUser!.email,
      actorName: req.authUser!.name,
      actorRole: req.authUser!.role,
      module: 'team_leaders',
      action: 'delete',
      entityId: removed.id,
      summary: `Deleted team leader ${removed.name}.`,
    });
    saveDb(db);
    res.json({ ok: true });
  });

  // ----------------- ADMIN ONLY: USER MANAGEMENT -----------------
  app.get('/api/admin/users', requireAdmin, (_req, res) => {
    const db = getDb();
    res.json({ users: db.users.map(sanitizeUser) });
  });

  app.post('/api/admin/users', requireAdmin, (req: AuthenticatedRequest, res) => {
    const name = cleanStr(req.body?.name, 80);
    const email = cleanStr(req.body?.email, 160).toLowerCase();
    const department = cleanStr(req.body?.department, 80) || 'Operations';
    const role: UserRole = req.body?.role === 'admin' ? 'admin' : 'viewer';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (name.length < 2) {
      res.status(400).json({ error: 'Name must be at least 2 characters.' });
      return;
    }
    if (!isValidEmail(email)) {
      res.status(400).json({ error: 'Valid email address is required.' });
      return;
    }
    if (password.length < 8 || password.length > 128) {
      res.status(400).json({ error: 'Initial password must be between 8 and 128 characters.' });
      return;
    }

    const db = getDb();
    if (db.users.some((u) => u.email.toLowerCase() === email)) {
      res.status(409).json({ error: 'A user with this email already exists.' });
      return;
    }

    const { hash, salt } = hashPassword(password);
    const phone = cleanStr(req.body?.phone, 30);
    const facebookId = cleanFbIdOrLink(req.body?.facebookId);
    let avatarUrl = '';
    if (req.body?.avatarDataUrl) {
      try {
        avatarUrl = saveBase64Image(req.body.avatarDataUrl);
      } catch (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid member photo.' });
        return;
      }
    }
    const user: StoredUser = {
      id: `usr-${crypto.randomUUID().slice(0, 8)}`,
      name,
      email,
      phone,
      facebookId,
      avatarUrl,
      authProvider: 'local',
      role,
      status: 'active',
      department,
      createdAt: new Date().toISOString(),
      lastLoginAt: null,
      passwordHash: hash,
      passwordSalt: salt,
    };

    db.users.push(user);
    appendAudit(db, {
      actorEmail: req.authUser!.email,
      actorName: req.authUser!.name,
      actorRole: req.authUser!.role,
      module: 'users',
      action: 'create',
      entityId: user.id,
      summary: `Created ${role} account for ${user.name} (${user.email}).`,
    });
    saveDb(db);
    res.status(201).json({ user: sanitizeUser(user) });
  });

  app.put('/api/admin/users/:id', requireAdmin, (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const target = db.users.find((u) => u.id === req.params.id);
    if (!target) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }

    const nextRole: UserRole =
      req.body?.role === 'admin' || req.body?.role === 'viewer' ? req.body.role : target.role;
    const nextStatus: UserStatus =
      req.body?.status === 'active' || req.body?.status === 'suspended'
        ? req.body.status
        : target.status;

    const activeAdmins = db.users.filter((u) => u.role === 'admin' && u.status === 'active');
    const isDemotingLastAdmin =
      target.role === 'admin' &&
      target.status === 'active' &&
      (nextRole !== 'admin' || nextStatus !== 'active') &&
      activeAdmins.length <= 1 &&
      !getEnvPasscode();

    if (isDemotingLastAdmin) {
      res.status(400).json({ error: 'Cannot suspend or demote the last active administrator.' });
      return;
    }

    target.name = req.body?.name ? cleanStr(req.body.name, 80) || target.name : target.name;
    target.department = req.body?.department
      ? cleanStr(req.body.department, 80) || target.department
      : target.department;
    if (req.body?.phone !== undefined) target.phone = cleanStr(req.body.phone, 30);
    if (req.body?.facebookId !== undefined) target.facebookId = cleanFbIdOrLink(req.body.facebookId);
    if (req.body?.avatarDataUrl) {
      try {
        const saved = saveBase64Image(req.body.avatarDataUrl);
        if (target.avatarUrl && target.avatarUrl !== saved) {
          removeUploadFileIfLocal(target.avatarUrl);
        }
        target.avatarUrl = saved;
      } catch (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid member photo.' });
        return;
      }
    } else if (req.body?.avatarUrl === '') {
      if (target.avatarUrl) removeUploadFileIfLocal(target.avatarUrl);
      target.avatarUrl = '';
    }
    target.role = nextRole;
    target.status = nextStatus;

    appendAudit(db, {
      actorEmail: req.authUser!.email,
      actorName: req.authUser!.name,
      actorRole: req.authUser!.role,
      module: 'users',
      action: 'update',
      entityId: target.id,
      summary: `Updated user ${target.email} — Role: ${target.role}, Status: ${target.status}.`,
    });
    saveDb(db);
    res.json({ user: sanitizeUser(target) });
  });

  app.delete('/api/admin/users/:id', requireAdmin, (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const idx = db.users.findIndex((u) => u.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    const target = db.users[idx];
    if (target.id === req.authUser!.id) {
      res.status(400).json({ error: 'You cannot delete your own active account.' });
      return;
    }
    const activeAdmins = db.users.filter((u) => u.role === 'admin' && u.status === 'active');
    if (target.role === 'admin' && target.status === 'active' && activeAdmins.length <= 1 && !getEnvPasscode()) {
      res.status(400).json({ error: 'Cannot delete the last active administrator.' });
      return;
    }

    db.users.splice(idx, 1);
    appendAudit(db, {
      actorEmail: req.authUser!.email,
      actorName: req.authUser!.name,
      actorRole: req.authUser!.role,
      module: 'users',
      action: 'delete',
      entityId: target.id,
      summary: `Deleted user account ${target.email}.`,
    });
    saveDb(db);
    res.json({ ok: true, id: target.id });
  });

  // ----------------- ADMIN ONLY: AUDIT LOGS -----------------
  app.get('/api/admin/audit-logs', requireAdmin, (_req, res) => {
    res.json({ auditLogs: getDb().auditLogs });
  });

  // ----------------- ADMIN ONLY: EXPORT REPORTS (CSV) -----------------
  app.get('/api/admin/export', requireAdmin, (req: AuthenticatedRequest, res) => {
    const type = String(req.query.type || 'campaigns');
    const db = getDb();
    const fx = db.settings.usdToBdtRate;
    let filename = 'gsh-report.csv';
    let rows: string[] = [];

    if (type === 'campaigns') {
      filename = `gsh-campaigns-${new Date().toISOString().slice(0, 10)}.csv`;
      rows.push(
        [
          'Code',
          'Campaign / Client Name',
          'Mobile No',
          'Team Leader',
          'Boost No',
          'Type',
          'Bill Status',
          'Boost Status',
          'Channel',
          'Start Date',
          'End Date',
          'Extended Days',
          'Dollar Ext USD',
          'Budget Cap USD',
          'Spend USD',
          'Bill BDT',
          'SMS / Leads',
          'Problem',
          'Solution',
          'Facebook Page Link',
          'Boost Post Link',
          'Ad Creative ID',
        ]
          .map(csvCell)
          .join(',')
      );
      for (const c of db.campaigns) {
        rows.push(
          [
            c.code,
            c.name,
            c.mobileNo,
            c.teamLeader,
            c.boostNo,
            c.campaignType,
            c.billStatus,
            c.boostStatus,
            c.channel,
            c.startDate,
            c.hasNoEndDate ? 'No end date' : c.endDate,
            c.boostDateExtendedDays,
            c.dollarExtendedUsd.toFixed(2),
            c.budgetCapUsd.toFixed(2),
            c.spendUsd.toFixed(2),
            (c.spendUsd * fx).toFixed(2),
            c.smsLeads,
            c.problem,
            c.solution,
            c.facebookPageLink,
            c.boostPostLink,
            c.adCreativeId,
          ]
            .map(csvCell)
            .join(',')
        );
      }
    } else if (type === 'payments') {
      filename = `gsh-boost-payments-${new Date().toISOString().slice(0, 10)}.csv`;
      rows.push(
        [
          'Invoice',
          'Campaign / Client',
          'Mobile No',
          'Boost No',
          'Dollar Boosted USD',
          'Dollar Rate BDT',
          'Total Bill BDT',
          'Taka Received BDT',
          'Due BDT',
          'Method',
          'Status',
          'Due Date',
          'Paid Date',
          'Notes',
        ]
          .map(csvCell)
          .join(',')
      );
      for (const p of db.payments) {
        const billBdt = p.amountUsd * p.exchangeRate;
        const paidBdt = p.paidUsd * p.exchangeRate;
        rows.push(
          [
            p.invoiceNo,
            p.campaignName,
            p.mobileNo,
            p.boostNo,
            p.amountUsd.toFixed(2),
            p.exchangeRate.toFixed(2),
            billBdt.toFixed(2),
            paidBdt.toFixed(2),
            Math.max(0, billBdt - paidBdt).toFixed(2),
            p.method,
            p.status,
            p.dueDate,
            p.paidDate || '',
            p.notes,
          ]
            .map(csvCell)
            .join(',')
        );
      }
    } else if (type === 'appointments') {
      filename = `gsh-appointments-${new Date().toISOString().slice(0, 10)}.csv`;
      rows.push(
        ['Title', 'Type', 'Participant', 'Branch', 'Date', 'Time', 'Duration (min)', 'Status', 'Notes']
          .map(csvCell)
          .join(',')
      );
      for (const a of db.appointments) {
        rows.push(
          [a.title, a.type, a.participant, a.branch, a.date, a.time, a.durationMins, a.status, a.notes]
            .map(csvCell)
            .join(',')
        );
      }
    } else if (type === 'team_leaders') {
      filename = `gsh-team-leaders-${new Date().toISOString().slice(0, 10)}.csv`;
      rows.push(
        ['Name (EN)', 'Name (BN)', 'Phone', 'Email', 'Designation', 'Department', 'Region', 'Status', 'Campaigns', 'Bill Done', 'Total Spend USD', 'Total Leads', 'Notes']
          .map(csvCell)
          .join(',')
      );
      for (const tl of db.teamLeaders) {
        const matched = db.campaigns.filter(
          (c) => (c.teamLeader || c.owner || '').trim().toLowerCase() === tl.name.trim().toLowerCase()
        );
        const doneCount = matched.filter((c) => c.billStatus === 'done').length;
        const spendUsd = matched.reduce((s, c) => s + c.spendUsd, 0);
        const leads = matched.reduce((s, c) => s + (c.smsLeads || c.leads), 0);
        rows.push(
          [
            tl.name,
            tl.nameBn,
            tl.phone,
            tl.email,
            tl.designation,
            tl.department,
            tl.region,
            tl.status,
            matched.length,
            doneCount,
            spendUsd.toFixed(2),
            leads,
            tl.notes,
          ]
            .map(csvCell)
            .join(',')
        );
      }
    } else if (type === 'audit') {
      filename = `gsh-audit-logs-${new Date().toISOString().slice(0, 10)}.csv`;
      rows.push(
        ['Timestamp', 'Actor', 'Email', 'Role', 'Module', 'Action', 'Entity ID', 'Summary']
          .map(csvCell)
          .join(',')
      );
      for (const l of db.auditLogs) {
        rows.push(
          [l.timestamp, l.actorName, l.actorEmail, l.actorRole, l.module, l.action, l.entityId, l.summary]
            .map(csvCell)
            .join(',')
        );
      }
    } else {
      res.status(400).json({ error: 'Unknown export type.' });
      return;
    }

    appendAudit(db, {
      actorEmail: req.authUser!.email,
      actorName: req.authUser!.name,
      actorRole: req.authUser!.role,
      module: 'reports',
      action: 'export',
      entityId: type,
      summary: `Exported ${type} report (${rows.length - 1} rows).`,
    });
    saveDb(db);

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(`\uFEFF${rows.join('\n')}`);
  });

  // ----------------- SMART IMPORT (Admin only, anti-malware & SSRF safe) -----------------
  app.post('/api/import/analyze', requireAdmin, importRateLimit, async (req: AuthenticatedRequest, res) => {
    try {
      const body = req.body || {};
      const mode = body.mode === 'link' || body.mode === 'text' ? body.mode : 'file';
      const preferredModule = ['campaigns', 'payments', 'team_leaders', 'appointments'].includes(
        body.preferredModule
      )
        ? body.preferredModule
        : undefined;
      const result = await analyzeImportInput({
        mode,
        fileName: typeof body.fileName === 'string' ? body.fileName : undefined,
        mimeType: typeof body.mimeType === 'string' ? body.mimeType : undefined,
        fileDataUrl: typeof body.fileDataUrl === 'string' ? body.fileDataUrl : undefined,
        url: typeof body.url === 'string' ? body.url : undefined,
        rawText: typeof body.rawText === 'string' ? body.rawText : undefined,
        preferredModule,
      });
      res.json(result);
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Unable to analyze import source.',
      });
    }
  });

  app.post('/api/import/commit', requireAdmin, importRateLimit, (req: AuthenticatedRequest, res) => {
    const body = req.body || {};
    const targetModule = body.module;
    const rawRows = Array.isArray(body.rows) ? body.rows.slice(0, 250) : [];
    if (!['campaigns', 'payments', 'team_leaders', 'appointments'].includes(targetModule)) {
      res.status(400).json({ error: 'Invalid import module.' });
      return;
    }
    if (rawRows.length === 0) {
      res.status(400).json({ error: 'No rows selected to import.' });
      return;
    }

    const db = getDb();
    const nowIso = new Date().toISOString();
    const today = nowIso.slice(0, 10);
    let importedCount = 0;

    if (targetModule === 'campaigns') {
      for (const r of rawRows) {
        const name = cleanStr(r?.name || r?.campaignName, 120);
        if (!name) continue;
        const spendUsd = finiteNonNeg(r?.spendUsd);
        const budgetCapUsd = finiteNonNeg(r?.budgetCapUsd) || db.settings.defaultBudgetCapUsd || 21;
        const dollarExtendedUsd = finiteNonNeg(r?.dollarExtendedUsd);
        const campaignType: CampaignType =
          r?.campaignType === 'old' || r?.campaignType === 'other' ? r.campaignType : 'new';
        const billStatus: BillStatus = r?.billStatus === 'done' ? 'done' : 'pending';
        const smsLeads = finiteInt(r?.smsLeads ?? r?.leads);
        const campaign: Campaign = {
          id: `cmp-${crypto.randomUUID().slice(0, 8)}`,
          code: `GSH-${String(db.campaigns.length + 1).padStart(3, '0')}`,
          name,
          nameBn: cleanStr(r?.nameBn, 160) || name,
          mobileNo: cleanStr(r?.mobileNo || r?.phone, 30),
          teamLeader: cleanStr(r?.teamLeader, 80) || req.authUser!.name,
          boostNo: cleanStr(r?.boostNo, 30) || '1st Boost',
          campaignType,
          billStatus,
          boostStatus: 'active',
          channel: 'Meta Ads',
          status: billStatus === 'done' ? 'completed' : 'active',
          region: cleanStr(r?.region, 80) || 'Dhaka Division',
          owner: cleanStr(r?.teamLeader, 80) || req.authUser!.name,
          startDate: /^\d{4}-\d{2}-\d{2}$/.test(String(r?.startDate || '')) ? String(r.startDate) : today,
          endDate: /^\d{4}-\d{2}-\d{2}$/.test(String(r?.endDate || '')) ? String(r.endDate) : today,
          hasNoEndDate: false,
          boostDateExtendedDays: finiteInt(r?.boostDateExtendedDays),
          dollarExtendedUsd,
          budgetCapUsd,
          budgetUsd: round2(budgetCapUsd + dollarExtendedUsd),
          spendUsd,
          reach: 0,
          leads: smsLeads,
          smsLeads,
          conversions: 0,
          problem: cleanStr(r?.problem, 300),
          solution: cleanStr(r?.solution, 300),
          facebookPageLink: cleanFbIdOrLink(r?.facebookPageLink),
          boostPostLink: cleanHttpUrl(r?.boostPostLink),
          adCreativeId: cleanStr(r?.adCreativeId, 60),
          notes: cleanStr(r?.notes, 400),
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        db.campaigns.push(campaign);
        importedCount += 1;
      }
    } else if (targetModule === 'payments') {
      for (const r of rawRows) {
        const campaignName = cleanStr(r?.campaignName || r?.name, 120);
        if (!campaignName) continue;
        const rate = finiteNonNeg(r?.exchangeRate) || db.settings.usdToBdtRate || 145;
        const amountUsd = finiteNonNeg(r?.amountUsd || r?.spendUsd);
        const paidUsd = finiteNonNeg(r?.paidUsd);
        const status: PaymentStatus =
          r?.status === 'paid' || (amountUsd > 0 && paidUsd >= amountUsd)
            ? 'paid'
            : r?.status === 'partial' || paidUsd > 0
            ? 'partial'
            : 'pending';
        const method: PaymentMethod = PAYMENT_METHODS.includes(r?.method)
          ? (r.method as PaymentMethod)
          : 'bKash';
        const payment: Payment = {
          id: `pay-${crypto.randomUUID().slice(0, 8)}`,
          invoiceNo: `INV-${String(db.payments.length + 1).padStart(3, '0')}`,
          campaignId: '',
          campaignName,
          mobileNo: cleanStr(r?.mobileNo || r?.phone, 30),
          boostNo: cleanStr(r?.boostNo, 30) || '1st Boost',
          description: campaignName,
          amountUsd,
          paidUsd: status === 'paid' && paidUsd === 0 ? amountUsd : paidUsd,
          exchangeRate: rate,
          status,
          method,
          dueDate: /^\d{4}-\d{2}-\d{2}$/.test(String(r?.dueDate || r?.date || ''))
            ? String(r.dueDate || r.date)
            : today,
          paidDate: status === 'paid' ? today : null,
          reference: cleanStr(r?.reference, 80),
          notes: cleanStr(r?.notes, 400),
          updatedAt: nowIso,
        };
        db.payments.push(payment);
        importedCount += 1;
      }
    } else if (targetModule === 'team_leaders') {
      for (const r of rawRows) {
        const name = cleanStr(r?.name, 100);
        if (!name) continue;
        const emailRaw = cleanStr(r?.email, 160);
        const leader: TeamLeader = {
          id: `tl-${crypto.randomUUID().slice(0, 8)}`,
          name,
          nameBn: cleanStr(r?.nameBn, 120) || name,
          phone: cleanStr(r?.phone || r?.mobileNo, 30),
          email: emailRaw && isValidEmail(emailRaw) ? emailRaw : '',
          facebookId: cleanFbIdOrLink(r?.facebookId || r?.facebookPageLink),
          designation: cleanStr(r?.designation, 80),
          department: cleanStr(r?.department, 80),
          region: cleanStr(r?.region, 80),
          notes: cleanStr(r?.notes, 400),
          status: r?.status === 'inactive' ? 'inactive' : 'active',
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        db.teamLeaders.push(leader);
        importedCount += 1;
      }
    } else if (targetModule === 'appointments') {
      for (const r of rawRows) {
        const title = cleanStr(r?.title || r?.participant, 120);
        if (!title) continue;
        const apt: Appointment = {
          id: `apt-${crypto.randomUUID().slice(0, 8)}`,
          title,
          titleBn: cleanStr(r?.nameBn || r?.title, 140) || title,
          type: APPOINTMENT_TYPES.includes(r?.type) ? (r.type as AppointmentType) : 'Consultation',
          participant: cleanStr(r?.participant || r?.name, 120),
          branch: cleanStr(r?.branch || r?.region, 80) || 'Dhanmondi Head Office',
          date: /^\d{4}-\d{2}-\d{2}$/.test(String(r?.date || '')) ? String(r.date) : today,
          time: cleanStr(r?.time, 20) || '10:30',
          durationMins: 45,
          status: APPOINTMENT_STATUSES.includes(r?.status) ? (r.status as AppointmentStatus) : 'upcoming',
          notes: cleanStr(r?.notes, 400),
          updatedAt: nowIso,
        };
        db.appointments.push(apt);
        importedCount += 1;
      }
    }

    appendAudit(db, {
      actorEmail: req.authUser!.email,
      actorName: req.authUser!.name,
      actorRole: req.authUser!.role,
      module: 'import',
      action: 'create',
      entityId: targetModule,
      summary: `Smart-imported ${importedCount} ${targetModule.replace('_', ' ')} records.`,
    });
    saveAndBroadcast(db, targetModule, 'import');
    res.status(201).json({ importedCount, module: targetModule });
  });

  // ----------------- REAL-TIME LIVE SYNC (SSE, Auth-Gated) -----------------
  app.get('/api/events', requireAuth, (req: AuthenticatedRequest, res) => {
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    res.write(
      `event: connected\ndata: ${JSON.stringify({
        type: 'connected',
        version: sseDataVersion,
        at: new Date().toISOString(),
      })}\n\n`
    );

    sseClients.add(res);
    const heartbeat = setInterval(() => {
      try {
        res.write(`: heartbeat ${Date.now()}\n\n`);
      } catch {
        clearInterval(heartbeat);
        sseClients.delete(res);
      }
    }, 25000);

    req.on('close', () => {
      clearInterval(heartbeat);
      sseClients.delete(res);
    });
  });

  // ----------------- WHOLE-APP AUTO-ANALYSIS & MERGE/REPLACE IMPORT -----------------
  app.post(
    '/api/import/whole-app-analyze',
    requireAdmin,
    importRateLimit,
    async (req: AuthenticatedRequest, res) => {
      try {
        const body = req.body || {};
        const mode = body.mode === 'link' || body.mode === 'text' ? body.mode : 'file';
        const db = getDb();
        const result = await analyzeWholeAppInput(
          {
            mode,
            fileName: typeof body.fileName === 'string' ? body.fileName : undefined,
            mimeType: typeof body.mimeType === 'string' ? body.mimeType : undefined,
            fileDataUrl: typeof body.fileDataUrl === 'string' ? body.fileDataUrl : undefined,
            url: typeof body.url === 'string' ? body.url : undefined,
            rawText: typeof body.rawText === 'string' ? body.rawText : undefined,
          },
          {
            campaigns: db.campaigns,
            payments: db.payments,
            teamLeaders: db.teamLeaders,
            appointments: db.appointments,
          }
        );
        res.json(result);
      } catch (err) {
        res.status(400).json({
          error: err instanceof Error ? err.message : 'Unable to analyze whole-app update source.',
        });
      }
    }
  );

  const applyWholeAppDataset = (
    db: ReturnType<typeof getDb>,
    params: {
      importMode: 'merge' | 'replace';
      campaignsIn: Record<string, unknown>[];
      paymentsIn: Record<string, unknown>[];
      teamLeadersIn: Record<string, unknown>[];
      appointmentsIn: Record<string, unknown>[];
      settingsPatch: Record<string, unknown> | null;
      actorName: string;
      actorEmail: string;
      actorRole: UserRole;
      auditLabel?: string;
    }
  ) => {
    const {
      importMode,
      campaignsIn,
      paymentsIn,
      teamLeadersIn,
      appointmentsIn,
      settingsPatch,
      actorName,
      actorEmail,
      actorRole,
      auditLabel,
    } = params;

    let backupFilename = '';
    if (importMode === 'replace') {
      backupFilename = createBackupSnapshot(db, 'pre-replace');
    }

    const nowIso = new Date().toISOString();
    const today = nowIso.slice(0, 10);
    const counts = {
      campaignsAdded: 0,
      campaignsUpdated: 0,
      paymentsAdded: 0,
      paymentsUpdated: 0,
      teamLeadersAdded: 0,
      teamLeadersUpdated: 0,
      appointmentsAdded: 0,
      appointmentsUpdated: 0,
      settingsUpdated: false,
    };

    const buildCampaign = (r: Record<string, unknown>, existing?: Campaign): Campaign => {
      const spendUsd =
        r.spendUsd !== undefined ? finiteNonNeg(r.spendUsd) : existing?.spendUsd || 0;
      const budgetCapUsd =
        r.budgetCapUsd !== undefined && finiteNonNeg(r.budgetCapUsd) > 0
          ? finiteNonNeg(r.budgetCapUsd)
          : existing?.budgetCapUsd || db.settings.defaultBudgetCapUsd || 21;
      const dollarExtendedUsd =
        r.dollarExtendedUsd !== undefined
          ? finiteNonNeg(r.dollarExtendedUsd)
          : existing?.dollarExtendedUsd || 0;
      const campaignType: CampaignType =
        r.campaignType === 'old' || r.campaignType === 'other' || r.campaignType === 'new'
          ? r.campaignType
          : existing?.campaignType || 'new';
      const billStatus: BillStatus =
        r.billStatus === 'done' || r.billStatus === 'pending'
          ? r.billStatus
          : existing?.billStatus || 'pending';
      const smsLeads =
        r.smsLeads !== undefined || r.leads !== undefined
          ? finiteInt(r.smsLeads ?? r.leads)
          : existing?.smsLeads || existing?.leads || 0;
      const name = cleanStr(r.name, 120) || existing?.name || 'Untitled';
      const boostDone =
        typeof r.boostDone === 'boolean' ? r.boostDone : existing?.boostDone || false;
      return {
        id: existing?.id || cleanStr(r.id, 40) || `cmp-${crypto.randomUUID().slice(0, 8)}`,
        code:
          cleanStr(r.code, 30) ||
          existing?.code ||
          `GSH-${String(db.campaigns.length + counts.campaignsAdded + 1).padStart(3, '0')}`,
        name,
        nameBn: cleanStr(r.nameBn, 160) || existing?.nameBn || name,
        mobileNo: cleanStr(r.mobileNo, 30) || existing?.mobileNo || '',
        email: cleanStr(r.email, 160) || existing?.email || '',
        teamLeader: cleanStr(r.teamLeader, 80) || existing?.teamLeader || actorName,
        boostNo: cleanStr(r.boostNo, 30) || existing?.boostNo || '1st Boost',
        boostFrom: cleanStr(r.boostFrom, 80) || existing?.boostFrom || '',
        boostRequestDate:
          cleanStr(r.boostRequestDate, 20) || existing?.boostRequestDate || '',
        joiningDate: cleanStr(r.joiningDate, 20) || existing?.joiningDate || '',
        gender:
          r.gender === 'Male' || r.gender === 'Female' || r.gender === 'Other'
            ? r.gender
            : existing?.gender || '',
        campaignType,
        adType: cleanStr(r.adType, 60) || existing?.adType || 'SMS / Messages',
        resultsRaw: cleanStr(r.resultsRaw, 60) || existing?.resultsRaw || String(smsLeads),
        billStatus,
        boostDone,
        boostDoneDate: boostDone ? cleanStr(r.boostDoneDate, 20) || existing?.boostDoneDate || today : null,
        websiteDone:
          typeof r.websiteDone === 'boolean' ? r.websiteDone : existing?.websiteDone || false,
        googleFormDone:
          typeof r.googleFormDone === 'boolean'
            ? r.googleFormDone
            : existing?.googleFormDone || false,
        boostStatus: BOOST_STATUSES.includes(r.boostStatus as BoostUpdateStatus)
          ? (r.boostStatus as BoostUpdateStatus)
          : existing?.boostStatus || 'active',
        channel: CAMPAIGN_CHANNELS.includes(r.channel as CampaignChannel)
          ? (r.channel as CampaignChannel)
          : existing?.channel || 'Meta Ads',
        status: billStatus === 'done' ? 'completed' : existing?.status || 'active',
        region: cleanStr(r.region, 80) || existing?.region || 'Dhaka Division',
        owner: cleanStr(r.owner || r.teamLeader, 80) || existing?.owner || actorName,
        startDate: /^\d{4}-\d{2}-\d{2}$/.test(String(r.startDate || ''))
          ? String(r.startDate)
          : existing?.startDate || today,
        endDate: /^\d{4}-\d{2}-\d{2}$/.test(String(r.endDate || ''))
          ? String(r.endDate)
          : existing?.endDate || today,
        hasNoEndDate:
          typeof r.hasNoEndDate === 'boolean' ? r.hasNoEndDate : existing?.hasNoEndDate || false,
        boostDateExtendedDays:
          r.boostDateExtendedDays !== undefined
            ? finiteInt(r.boostDateExtendedDays)
            : existing?.boostDateExtendedDays || 0,
        dollarExtendedUsd,
        budgetCapUsd,
        budgetUsd: round2(budgetCapUsd + dollarExtendedUsd),
        spendUsd,
        reach: r.reach !== undefined ? finiteInt(r.reach) : existing?.reach || 0,
        impressions:
          r.impressions !== undefined ? finiteInt(r.impressions) : existing?.impressions || 0,
        leads: smsLeads,
        smsLeads,
        conversions:
          r.conversions !== undefined ? finiteInt(r.conversions) : existing?.conversions || 0,
        problem: cleanStr(r.problem, 300) || existing?.problem || '',
        solution: cleanStr(r.solution, 300) || existing?.solution || '',
        facebookPageLink:
          cleanFbIdOrLink(r.facebookPageLink) || existing?.facebookPageLink || '',
        boostPostLink: cleanHttpUrl(r.boostPostLink) || existing?.boostPostLink || '',
        adCreativeId: cleanStr(r.adCreativeId, 60) || existing?.adCreativeId || '',
        notes: cleanStr(r.notes, 400) || existing?.notes || '',
        createdAt: existing?.createdAt || nowIso,
        updatedAt: nowIso,
      };
    };

    if (campaignsIn.length > 0) {
      if (importMode === 'replace') {
        db.campaigns = [];
        for (const r of campaignsIn) {
          if (!cleanStr(r?.name, 120)) continue;
          db.campaigns.push(buildCampaign(r));
          counts.campaignsAdded += 1;
        }
      } else {
        for (const r of campaignsIn) {
          const name = cleanStr(r?.name, 120);
          if (!name) continue;
          const id = cleanStr(r?.id, 40);
          const code = cleanStr(r?.code, 30).toLowerCase();
          const phone = normalizePhoneKey(String(r?.mobileNo || ''));
          const boostNo = cleanStr(r?.boostNo, 30).toLowerCase();
          const idx = db.campaigns.findIndex(
            (c) =>
              (id && c.id === id) ||
              (code && c.code.toLowerCase() === code) ||
              (c.name.trim().toLowerCase() === name.toLowerCase() &&
                (!phone || normalizePhoneKey(c.mobileNo) === phone) &&
                (!boostNo || c.boostNo.trim().toLowerCase() === boostNo))
          );
          if (idx >= 0) {
            const prevBill = db.campaigns[idx].billStatus;
            const nextCampaign = buildCampaign(r, db.campaigns[idx]);
            db.campaigns[idx] = nextCampaign;
            counts.campaignsUpdated += 1;
            if (prevBill !== 'done' && nextCampaign.billStatus === 'done') {
              pushBillDoneNotification(db, nextCampaign, actorName);
            }
          } else {
            const created = buildCampaign(r);
            db.campaigns.push(created);
            counts.campaignsAdded += 1;
            if (created.billStatus === 'done') {
              pushBillDoneNotification(db, created, actorName);
            }
          }
        }
      }
    }

    if (paymentsIn.length > 0) {
      const makePay = (r: Record<string, unknown>, existing?: Payment): Payment => {
        const rate =
          r.exchangeRate !== undefined && finiteNonNeg(r.exchangeRate) > 0
            ? finiteNonNeg(r.exchangeRate)
            : existing?.exchangeRate || db.settings.usdToBdtRate || 145;
        const amountUsd =
          r.amountUsd !== undefined ? finiteNonNeg(r.amountUsd) : existing?.amountUsd || 0;
        const paidUsd =
          r.paidUsd !== undefined ? finiteNonNeg(r.paidUsd) : existing?.paidUsd || 0;
        const status: PaymentStatus =
          r.status === 'paid' || r.status === 'partial' || r.status === 'pending'
            ? r.status
            : amountUsd > 0 && paidUsd >= amountUsd
            ? 'paid'
            : paidUsd > 0
            ? 'partial'
            : existing?.status || 'pending';
        const method: PaymentMethod = PAYMENT_METHODS.includes(r.method as PaymentMethod)
          ? (r.method as PaymentMethod)
          : existing?.method || 'bKash';
        const campaignName =
          cleanStr(r.campaignName || r.description, 120) || existing?.campaignName || 'Client';
        return {
          id: existing?.id || cleanStr(r.id, 40) || `pay-${crypto.randomUUID().slice(0, 8)}`,
          invoiceNo:
            cleanStr(r.invoiceNo, 30) ||
            existing?.invoiceNo ||
            `INV-${String(db.payments.length + counts.paymentsAdded + 1).padStart(3, '0')}`,
          campaignId: cleanStr(r.campaignId, 40) || existing?.campaignId || '',
          campaignName,
          mobileNo: cleanStr(r.mobileNo, 30) || existing?.mobileNo || '',
          boostNo: cleanStr(r.boostNo, 30) || existing?.boostNo || '1st Boost',
          description: cleanStr(r.description, 160) || existing?.description || campaignName,
          amountUsd,
          paidUsd: status === 'paid' && paidUsd === 0 ? amountUsd : paidUsd,
          exchangeRate: rate,
          status,
          method,
          dueDate: /^\d{4}-\d{2}-\d{2}$/.test(String(r.dueDate || ''))
            ? String(r.dueDate)
            : existing?.dueDate || today,
          paidDate: status === 'paid' ? existing?.paidDate || today : null,
          reference: cleanStr(r.reference, 80) || existing?.reference || '',
          notes: cleanStr(r.notes, 400) || existing?.notes || '',
          receiptUrl: existing?.receiptUrl,
          updatedAt: nowIso,
        };
      };

      if (importMode === 'replace') {
        db.payments = [];
        for (const r of paymentsIn) {
          if (!cleanStr(r?.campaignName || r?.description, 120)) continue;
          db.payments.push(makePay(r));
          counts.paymentsAdded += 1;
        }
      } else {
        for (const r of paymentsIn) {
          const name = cleanStr(r?.campaignName || r?.description, 120);
          if (!name) continue;
          const id = cleanStr(r?.id, 40);
          const inv = cleanStr(r?.invoiceNo, 30).toLowerCase();
          const boostNo = cleanStr(r?.boostNo, 30).toLowerCase();
          const idx = db.payments.findIndex(
            (p) =>
              (id && p.id === id) ||
              (inv && p.invoiceNo.toLowerCase() === inv) ||
              (p.campaignName.trim().toLowerCase() === name.toLowerCase() &&
                p.boostNo.trim().toLowerCase() === boostNo)
          );
          if (idx >= 0) {
            db.payments[idx] = makePay(r, db.payments[idx]);
            counts.paymentsUpdated += 1;
          } else {
            db.payments.push(makePay(r));
            counts.paymentsAdded += 1;
          }
        }
      }
    }

    if (teamLeadersIn.length > 0) {
      const makeTl = (r: Record<string, unknown>, existing?: TeamLeader): TeamLeader => {
        const name = cleanStr(r.name, 100) || existing?.name || 'Leader';
        const emailRaw = cleanStr(r.email, 160);
        return {
          id: existing?.id || cleanStr(r.id, 40) || `tl-${crypto.randomUUID().slice(0, 8)}`,
          name,
          nameBn: cleanStr(r.nameBn, 120) || existing?.nameBn || name,
          phone: cleanStr(r.phone, 30) || existing?.phone || '',
          email: emailRaw && isValidEmail(emailRaw) ? emailRaw : existing?.email || '',
          facebookId: cleanFbIdOrLink(r.facebookId) || existing?.facebookId || '',
          designation: cleanStr(r.designation, 80) || existing?.designation || '',
          department: cleanStr(r.department, 80) || existing?.department || '',
          region: cleanStr(r.region, 80) || existing?.region || '',
          avatarUrl: existing?.avatarUrl || '',
          notes: cleanStr(r.notes, 400) || existing?.notes || '',
          status: r.status === 'inactive' ? 'inactive' : existing?.status || 'active',
          createdAt: existing?.createdAt || nowIso,
          updatedAt: nowIso,
        };
      };

      if (importMode === 'replace') {
        db.teamLeaders = [];
        for (const r of teamLeadersIn) {
          if (!cleanStr(r?.name, 100)) continue;
          db.teamLeaders.push(makeTl(r));
          counts.teamLeadersAdded += 1;
        }
      } else {
        for (const r of teamLeadersIn) {
          const name = cleanStr(r?.name, 100);
          if (!name) continue;
          const id = cleanStr(r?.id, 40);
          const idx = db.teamLeaders.findIndex(
            (l) => (id && l.id === id) || l.name.trim().toLowerCase() === name.toLowerCase()
          );
          if (idx >= 0) {
            db.teamLeaders[idx] = makeTl(r, db.teamLeaders[idx]);
            counts.teamLeadersUpdated += 1;
          } else {
            db.teamLeaders.push(makeTl(r));
            counts.teamLeadersAdded += 1;
          }
        }
      }
    }

    if (appointmentsIn.length > 0) {
      const makeApt = (r: Record<string, unknown>, existing?: Appointment): Appointment => {
        const title = cleanStr(r.title || r.participant, 120) || existing?.title || 'Appointment';
        return {
          id: existing?.id || cleanStr(r.id, 40) || `apt-${crypto.randomUUID().slice(0, 8)}`,
          title,
          titleBn: cleanStr(r.titleBn, 140) || existing?.titleBn || title,
          type: APPOINTMENT_TYPES.includes(r.type as AppointmentType)
            ? (r.type as AppointmentType)
            : existing?.type || 'Consultation',
          participant: cleanStr(r.participant, 120) || existing?.participant || '',
          branch: cleanStr(r.branch, 80) || existing?.branch || 'Dhanmondi Head Office',
          date: /^\d{4}-\d{2}-\d{2}$/.test(String(r.date || ''))
            ? String(r.date)
            : existing?.date || today,
          time: cleanStr(r.time, 20) || existing?.time || '10:30',
          durationMins:
            r.durationMins !== undefined ? finiteInt(r.durationMins) || 45 : existing?.durationMins || 45,
          status: APPOINTMENT_STATUSES.includes(r.status as AppointmentStatus)
            ? (r.status as AppointmentStatus)
            : existing?.status || 'upcoming',
          notes: cleanStr(r.notes, 400) || existing?.notes || '',
          updatedAt: nowIso,
        };
      };

      if (importMode === 'replace') {
        db.appointments = [];
        for (const r of appointmentsIn) {
          if (!cleanStr(r?.title || r?.participant, 120)) continue;
          db.appointments.push(makeApt(r));
          counts.appointmentsAdded += 1;
        }
      } else {
        for (const r of appointmentsIn) {
          const title = cleanStr(r?.title || r?.participant, 120);
          if (!title) continue;
          const id = cleanStr(r?.id, 40);
          const date = /^\d{4}-\d{2}-\d{2}$/.test(String(r?.date || '')) ? String(r.date) : '';
          const idx = db.appointments.findIndex(
            (a) =>
              (id && a.id === id) ||
              (a.title.trim().toLowerCase() === title.toLowerCase() && (!date || a.date === date))
          );
          if (idx >= 0) {
            db.appointments[idx] = makeApt(r, db.appointments[idx]);
            counts.appointmentsUpdated += 1;
          } else {
            db.appointments.push(makeApt(r));
            counts.appointmentsAdded += 1;
          }
        }
      }
    }

    if (settingsPatch) {
      if (typeof settingsPatch.usdToBdtRate === 'number' && settingsPatch.usdToBdtRate > 0 && settingsPatch.usdToBdtRate < 1000) {
        db.settings.usdToBdtRate = round2(settingsPatch.usdToBdtRate);
        counts.settingsUpdated = true;
      }
      if (typeof settingsPatch.mainDollarRate === 'number' && settingsPatch.mainDollarRate > 0 && settingsPatch.mainDollarRate < 1000) {
        db.settings.mainDollarRate = round2(settingsPatch.mainDollarRate);
        counts.settingsUpdated = true;
      }
      if (typeof settingsPatch.vatRatePercent === 'number' && settingsPatch.vatRatePercent >= 0 && settingsPatch.vatRatePercent <= 100) {
        db.settings.vatRatePercent = round2(settingsPatch.vatRatePercent);
        counts.settingsUpdated = true;
      }
      if (typeof settingsPatch.taxRatePercent === 'number' && settingsPatch.taxRatePercent >= 0 && settingsPatch.taxRatePercent <= 100) {
        db.settings.taxRatePercent = round2(settingsPatch.taxRatePercent);
        counts.settingsUpdated = true;
      }
      if (typeof settingsPatch.defaultBudgetCapUsd === 'number' && settingsPatch.defaultBudgetCapUsd > 0 && settingsPatch.defaultBudgetCapUsd <= 100000) {
        db.settings.defaultBudgetCapUsd = round2(settingsPatch.defaultBudgetCapUsd);
        counts.settingsUpdated = true;
      }
      if (counts.settingsUpdated) db.settings.updatedAt = nowIso;
    }

    const summary = `+${counts.campaignsAdded}/~${counts.campaignsUpdated} campaigns, +${counts.paymentsAdded}/~${counts.paymentsUpdated} payments, +${counts.teamLeadersAdded}/~${counts.teamLeadersUpdated} leaders, +${counts.appointmentsAdded}/~${counts.appointmentsUpdated} appointments`;
    appendAudit(db, {
      actorEmail,
      actorName,
      actorRole,
      module: 'import',
      action: 'update',
      entityId: importMode,
      summary: `${auditLabel || `Whole-app ${importMode.toUpperCase()} import`}: ${summary}${backupFilename ? ` (backup: ${backupFilename})` : ''}.`,
    });
    saveAndBroadcast(db, 'whole_app', importMode);
    return { counts, backupFilename, summary };
  };

  app.post(
    '/api/import/whole-app-apply',
    requireAdmin,
    importRateLimit,
    (req: AuthenticatedRequest, res) => {
      const body = req.body || {};
      const importMode: 'merge' | 'replace' = body.importMode === 'replace' ? 'replace' : 'merge';
      const confirmReplace = Boolean(body.confirmReplace);
      const campaignsIn = Array.isArray(body.campaigns) ? body.campaigns.slice(0, 250) : [];
      const paymentsIn = Array.isArray(body.payments) ? body.payments.slice(0, 250) : [];
      const teamLeadersIn = Array.isArray(body.teamLeaders) ? body.teamLeaders.slice(0, 250) : [];
      const appointmentsIn = Array.isArray(body.appointments) ? body.appointments.slice(0, 250) : [];
      const settingsPatch =
        body.settingsPatch && typeof body.settingsPatch === 'object' ? body.settingsPatch : null;

      if (importMode === 'replace' && !confirmReplace) {
        res.status(400).json({ error: 'Please confirm replacing all existing data.' });
        return;
      }
      if (
        campaignsIn.length === 0 &&
        paymentsIn.length === 0 &&
        teamLeadersIn.length === 0 &&
        appointmentsIn.length === 0 &&
        !settingsPatch
      ) {
        res.status(400).json({ error: 'No records available to apply.' });
        return;
      }

      const db = getDb();
      const { counts, backupFilename } = applyWholeAppDataset(db, {
        importMode,
        campaignsIn,
        paymentsIn,
        teamLeadersIn,
        appointmentsIn,
        settingsPatch,
        actorName: req.authUser!.name,
        actorEmail: req.authUser!.email,
        actorRole: req.authUser!.role,
      });
      res.json({ ok: true, importMode, counts, backupFilename });
    }
  );

  // =========================================================================
  // REAL-TIME LIVE LINKS (Meta Ads Sheet / Google Drive / CSV-JSON HTTPS)
  // =========================================================================
  const LIVE_LINK_TYPES: LiveLinkSourceType[] = [
    'meta_sheet',
    'google_sheet',
    'google_drive',
    'csv_json_url',
  ];
  const LIVE_INTERVALS = [5, 15, 30, 60] as const;
  const activeLiveSyncIds = new Set<string>();

  async function runLiveLinkSync(
    linkId: string,
    actor: { name: string; email: string; role: UserRole },
    trigger: 'manual' | 'auto'
  ): Promise<{ liveLink: LiveLinkSource; summary: string; counts: Record<string, number | boolean> }> {
    if (activeLiveSyncIds.has(linkId)) {
      throw new Error('This live link is already syncing. Please wait a moment.');
    }
    const db = getDb();
    const list = db.liveLinks || [];
    const idx = list.findIndex((l) => l.id === linkId);
    if (idx < 0) {
      throw new Error('Live link not found.');
    }
    const link = list[idx];
    activeLiveSyncIds.add(linkId);
    try {
      await assertSafeRemoteUrl(link.url);
      const analyzed = await analyzeWholeAppInput(
        { mode: 'link', url: link.url },
        {
          campaigns: db.campaigns,
          payments: db.payments,
          teamLeaders: db.teamLeaders || [],
          appointments: db.appointments,
        }
      );
      const totalDetected =
        analyzed.campaigns.length +
        analyzed.payments.length +
        analyzed.teamLeaders.length +
        analyzed.appointments.length;
      if (totalDetected === 0 && !analyzed.settingsPatch) {
        throw new Error('No campaign, payment, leader, or appointment rows were detected at this link.');
      }

      const applied = applyWholeAppDataset(db, {
        importMode: link.updateMode,
        campaignsIn: analyzed.campaigns,
        paymentsIn: analyzed.payments,
        teamLeadersIn: analyzed.teamLeaders,
        appointmentsIn: analyzed.appointments,
        settingsPatch: analyzed.settingsPatch || null,
        actorName: actor.name,
        actorEmail: actor.email,
        actorRole: actor.role,
        auditLabel: `Live link ${trigger.toUpperCase()} sync (${link.name})`,
      });

      const currentIdx = (db.liveLinks || []).findIndex((l) => l.id === linkId);
      const nowIso = new Date().toISOString();
      if (currentIdx >= 0 && db.liveLinks) {
        db.liveLinks[currentIdx] = {
          ...db.liveLinks[currentIdx],
          lastSyncAt: nowIso,
          lastSyncStatus: 'ok',
          lastSyncSummary: applied.summary,
          lastSyncError: '',
        };
        saveDb(db);
        return {
          liveLink: db.liveLinks[currentIdx],
          summary: applied.summary,
          counts: applied.counts,
        };
      }
      throw new Error('Live link was removed during sync.');
    } catch (err) {
      const msg = cleanStr(err instanceof Error ? err.message : 'Sync failed.', 240);
      const errDb = getDb();
      const errIdx = (errDb.liveLinks || []).findIndex((l) => l.id === linkId);
      if (errIdx >= 0 && errDb.liveLinks) {
        errDb.liveLinks[errIdx] = {
          ...errDb.liveLinks[errIdx],
          lastSyncAt: new Date().toISOString(),
          lastSyncStatus: 'error',
          lastSyncError: msg,
        };
        saveDb(errDb);
      }
      throw new Error(msg);
    } finally {
      activeLiveSyncIds.delete(linkId);
    }
  }

  app.get('/api/live-links', requireAuth, (_req, res) => {
    const db = getDb();
    res.json({ liveLinks: db.liveLinks || [] });
  });

  app.post('/api/live-links', requireAdmin, async (req: AuthenticatedRequest, res) => {
    try {
      const body = req.body || {};
      const name = cleanStr(body.name, 100);
      const rawUrl = cleanStr(body.url, 600);
      if (!name || !rawUrl) {
        res.status(400).json({ error: 'Name and secure HTTPS URL are required.' });
        return;
      }
      await assertSafeRemoteUrl(rawUrl);

      const sourceType: LiveLinkSourceType = LIVE_LINK_TYPES.includes(body.sourceType)
        ? body.sourceType
        : 'meta_sheet';
      const updateMode: 'merge' | 'replace' = body.updateMode === 'replace' ? 'replace' : 'merge';
      const intervalMinutes: 5 | 15 | 30 | 60 = LIVE_INTERVALS.includes(Number(body.intervalMinutes) as 5 | 15 | 30 | 60)
        ? (Number(body.intervalMinutes) as 5 | 15 | 30 | 60)
        : 15;
      const autoSyncEnabled = Boolean(body.autoSyncEnabled);

      const db = getDb();
      const liveLink: LiveLinkSource = {
        id: `llk-${crypto.randomUUID().slice(0, 8)}`,
        name,
        sourceType,
        url: rawUrl,
        updateMode,
        autoSyncEnabled,
        intervalMinutes,
        lastSyncAt: null,
        lastSyncStatus: 'idle',
        lastSyncSummary: '',
        lastSyncError: '',
        createdAt: new Date().toISOString(),
        createdByName: req.authUser!.name,
      };
      db.liveLinks = [liveLink, ...(db.liveLinks || [])].slice(0, 30);
      appendAudit(db, {
        actorEmail: req.authUser!.email,
        actorName: req.authUser!.name,
        actorRole: req.authUser!.role,
        module: 'import',
        action: 'create',
        entityId: liveLink.id,
        summary: `Added live sync link "${name}" (${sourceType}, ${updateMode}, auto: ${autoSyncEnabled ? `${intervalMinutes}m` : 'off'}).`,
      });
      saveDb(db);
      res.status(201).json({ liveLink });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to save live link.' });
    }
  });

  app.put('/api/live-links/:id', requireAdmin, async (req: AuthenticatedRequest, res) => {
    try {
      const db = getDb();
      const list = db.liveLinks || [];
      const idx = list.findIndex((l) => l.id === req.params.id);
      if (idx < 0) {
        res.status(404).json({ error: 'Live link not found.' });
        return;
      }
      const body = req.body || {};
      const existing = list[idx];
      let nextUrl = existing.url;
      if (typeof body.url === 'string' && body.url.trim()) {
        nextUrl = cleanStr(body.url, 600);
        await assertSafeRemoteUrl(nextUrl);
      }
      const nextInterval: 5 | 15 | 30 | 60 =
        body.intervalMinutes !== undefined &&
        LIVE_INTERVALS.includes(Number(body.intervalMinutes) as 5 | 15 | 30 | 60)
          ? (Number(body.intervalMinutes) as 5 | 15 | 30 | 60)
          : existing.intervalMinutes;
      list[idx] = {
        ...existing,
        name: typeof body.name === 'string' && body.name.trim() ? cleanStr(body.name, 100) : existing.name,
        sourceType: LIVE_LINK_TYPES.includes(body.sourceType) ? body.sourceType : existing.sourceType,
        url: nextUrl,
        updateMode:
          body.updateMode === 'replace' || body.updateMode === 'merge'
            ? body.updateMode
            : existing.updateMode,
        autoSyncEnabled:
          typeof body.autoSyncEnabled === 'boolean'
            ? body.autoSyncEnabled
            : existing.autoSyncEnabled,
        intervalMinutes: nextInterval,
      };
      db.liveLinks = list;
      saveDb(db);
      res.json({ liveLink: list[idx] });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to update live link.' });
    }
  });

  app.delete('/api/live-links/:id', requireAdmin, (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const before = (db.liveLinks || []).length;
    db.liveLinks = (db.liveLinks || []).filter((l) => l.id !== req.params.id);
    if (db.liveLinks.length === before) {
      res.status(404).json({ error: 'Live link not found.' });
      return;
    }
    appendAudit(db, {
      actorEmail: req.authUser!.email,
      actorName: req.authUser!.name,
      actorRole: req.authUser!.role,
      module: 'import',
      action: 'delete',
      entityId: req.params.id,
      summary: `Removed live sync link ${req.params.id}.`,
    });
    saveDb(db);
    res.json({ ok: true });
  });

  app.post(
    '/api/live-links/:id/sync',
    requireAdmin,
    importRateLimit,
    async (req: AuthenticatedRequest, res) => {
      try {
        const result = await runLiveLinkSync(
          req.params.id,
          {
            name: req.authUser!.name,
            email: req.authUser!.email,
            role: req.authUser!.role,
          },
          'manual'
        );
        res.json(result);
      } catch (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : 'Live link sync failed.' });
      }
    }
  );

  // Background auto-sync scheduler (checks every 60s; never overlaps an active sync)
  setInterval(() => {
    const db = getDb();
    const now = Date.now();
    for (const link of db.liveLinks || []) {
      if (!link.autoSyncEnabled) continue;
      if (activeLiveSyncIds.has(link.id)) continue;
      const lastTs = link.lastSyncAt ? Date.parse(link.lastSyncAt) : 0;
      const dueMs = (link.intervalMinutes || 15) * 60 * 1000;
      if (now - lastTs >= dueMs) {
        runLiveLinkSync(
          link.id,
          { name: 'Auto-Sync Scheduler', email: 'system@gsh.local', role: 'admin' },
          'auto'
        ).catch(() => {
          // error already persisted on link.lastSyncError
        });
      }
    }
  }, 60_000).unref();


  // ----------------- FULL MULTI-FORMAT EXPORT SUITE -----------------
  app.get('/api/export/excel', requireAuth, (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const rate = db.settings.usdToBdtRate || 145;
    const wb = XLSX.utils.book_new();

    const billDoneList = db.campaigns.filter((c) => c.billStatus === 'done');
    const billPendingList = db.campaigns.filter((c) => c.billStatus !== 'done');
    const totalSpendUsd = round2(db.campaigns.reduce((s, c) => s + (c.spendUsd || 0), 0));
    const billDoneUsd = round2(billDoneList.reduce((s, c) => s + (c.spendUsd || 0), 0));
    const billPendingUsd = round2(billPendingList.reduce((s, c) => s + (c.spendUsd || 0), 0));

    const summarySheet = XLSX.utils.json_to_sheet([
      { Metric: 'Organization', Value: db.settings.organizationName },
      { Metric: 'Exported At', Value: new Date().toISOString() },
      { Metric: 'USD to BDT Rate', Value: rate },
      { Metric: 'Total Campaigns', Value: db.campaigns.length },
      { Metric: 'Total Spend (USD)', Value: totalSpendUsd },
      { Metric: 'Total Spend (BDT)', Value: round2(totalSpendUsd * rate) },
      { Metric: 'Bill Done Count', Value: billDoneList.length },
      { Metric: 'Bill Done (USD)', Value: billDoneUsd },
      { Metric: 'Bill Done (BDT)', Value: round2(billDoneUsd * rate) },
      { Metric: 'Bill Pending Count', Value: billPendingList.length },
      { Metric: 'Bill Pending (USD)', Value: billPendingUsd },
      { Metric: 'Bill Pending (BDT)', Value: round2(billPendingUsd * rate) },
      { Metric: 'Boost Done Count', Value: db.campaigns.filter((c) => Boolean(c.boostDone)).length },
      { Metric: 'Total SMS/Leads', Value: db.campaigns.reduce((s, c) => s + (c.smsLeads || c.leads || 0), 0) },
      { Metric: 'Team Leaders Count', Value: db.teamLeaders.length },
      { Metric: 'Payments Count', Value: db.payments.length },
      { Metric: 'Appointments Count', Value: db.appointments.length },
    ]);
    XLSX.utils.book_append_sheet(wb, summarySheet, 'Summary');

    const campRows = db.campaigns.map((c, idx) => ({
      SL: idx + 1,
      ID: c.id,
      Code: c.code,
      'Campaign Name': c.name,
      'Name (BN)': c.nameBn,
      'Mobile No.': c.mobileNo,
      Email: c.email || '',
      'Team Leader': c.teamLeader,
      'Boost No.': c.boostNo,
      'Boost From': c.boostFrom || '',
      Type: c.campaignType,
      'Ad Type': c.adType || '',
      'Bill Status': c.billStatus === 'done' ? 'Bill Done' : 'Pending',
      'Boost Done': c.boostDone ? 'Yes' : 'No',
      'Boost Status': c.boostStatus,
      'Spend ($)': c.spendUsd,
      'Spend (৳)': round2((c.spendUsd || 0) * rate),
      'Budget Cap ($)': c.budgetCapUsd,
      'Extended ($)': c.dollarExtendedUsd,
      'SMS/Leads': c.smsLeads || c.leads || 0,
      Results: c.resultsRaw || '',
      Reach: c.reach || 0,
      Impressions: c.impressions || 0,
      'Start Date': c.startDate,
      'End Date': c.hasNoEndDate ? 'No end date' : c.endDate,
      Problem: c.problem || '',
      Solution: c.solution || '',
      'Facebook Link': c.facebookPageLink || '',
      'Boost Post Link': c.boostPostLink || '',
      Notes: c.notes || '',
    }));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(campRows), 'Campaigns');

    const doneRows = campRows.filter((r) => r['Bill Status'] === 'Bill Done');
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(doneRows.length ? doneRows : [{ Note: 'No Bill Done records yet' }]),
      'Bill Done Summary'
    );

    const payRows = db.payments.map((p, idx) => ({
      SL: idx + 1,
      Invoice: p.invoiceNo,
      'Campaign Name': p.campaignName,
      'Mobile No.': p.mobileNo,
      'Boost No.': p.boostNo,
      'Amount ($)': p.amountUsd,
      'Amount (৳)': round2((p.amountUsd || 0) * (p.exchangeRate || rate)),
      'Paid ($)': p.paidUsd,
      'Paid (৳)': round2((p.paidUsd || 0) * (p.exchangeRate || rate)),
      Rate: p.exchangeRate || rate,
      Status: p.status,
      Method: p.method,
      'Due Date': p.dueDate,
      'Paid Date': p.paidDate || '',
      Reference: p.reference || '',
      Notes: p.notes || '',
    }));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(payRows), 'Payments');

    const tlRows = db.teamLeaders.map((l, idx) => ({
      SL: idx + 1,
      Name: l.name,
      'Name (BN)': l.nameBn,
      Phone: l.phone,
      Email: l.email,
      'Facebook ID': l.facebookId || '',
      Designation: l.designation,
      Department: l.department,
      Region: l.region,
      Status: l.status,
      Notes: l.notes,
    }));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(tlRows), 'Team Leaders');

    const aptRows = db.appointments.map((a, idx) => ({
      SL: idx + 1,
      Title: a.title,
      'Title (BN)': a.titleBn,
      Participant: a.participant,
      Type: a.type,
      Branch: a.branch,
      Date: a.date,
      Time: a.time,
      Status: a.status,
      Notes: a.notes,
    }));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(aptRows), 'Appointments');

    const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
    const filename = `gsh-complete-report-${new Date().toISOString().slice(0, 10)}.xlsx`;
    appendAudit(db, {
      actorEmail: req.authUser!.email,
      actorName: req.authUser!.name,
      actorRole: req.authUser!.role,
      module: 'reports',
      action: 'export',
      entityId: 'excel',
      summary: `Exported complete multi-sheet Excel workbook (${db.campaigns.length} campaigns).`,
    });
    saveDb(db);

    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(buf);
  });

  app.get('/api/export/google-sheet-csv', requireAuth, (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const rate = db.settings.usdToBdtRate || 145;
    const esc = (v: unknown) => {
      const s = String(v ?? '');
      // Prevent CSV formula injection
      const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
      return `"${safe.replace(/"/g, '""')}"`;
    };
    const headers = [
      'SL', 'Code', 'Campaign Name', 'Mobile No.', 'Email', 'Team Leader', 'Boost No.', 'Boost From',
      'Type', 'Ad Type', 'Bill Status', 'Boost Done', 'Boost Status', 'Spend ($)', 'Spend (BDT)',
      'Budget Cap ($)', 'SMS/Leads', 'Results', 'Reach', 'Impressions', 'Start Date', 'End Date',
      'Problem', 'Solution', 'Facebook Link', 'Boost Post Link', 'Notes',
    ];
    const lines = [headers.map(esc).join(',')];
    db.campaigns.forEach((c, idx) => {
      lines.push(
        [
          idx + 1,
          c.code,
          c.name,
          c.mobileNo,
          c.email || '',
          c.teamLeader,
          c.boostNo,
          c.boostFrom || '',
          c.campaignType,
          c.adType || '',
          c.billStatus === 'done' ? 'Bill Done' : 'Pending',
          c.boostDone ? 'Yes' : 'No',
          c.boostStatus,
          c.spendUsd,
          round2((c.spendUsd || 0) * rate),
          c.budgetCapUsd,
          c.smsLeads || c.leads || 0,
          c.resultsRaw || '',
          c.reach || 0,
          c.impressions || 0,
          c.startDate,
          c.hasNoEndDate ? 'No end date' : c.endDate,
          c.problem || '',
          c.solution || '',
          c.facebookPageLink || '',
          c.boostPostLink || '',
          c.notes || '',
        ]
          .map(esc)
          .join(',')
      );
    });
    const filename = `gsh-google-sheet-${new Date().toISOString().slice(0, 10)}.csv`;
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(`\uFEFF${lines.join('\n')}`);
  });

  app.get('/api/export/drive-backup', requireAdmin, (req: AuthenticatedRequest, res) => {
    const db = getDb();
    // Strictly exclude users, sessions, passwordHash, passwordSalt
    const backup = {
      format: 'gsh-backup-v1',
      exportedAt: new Date().toISOString(),
      exportedBy: req.authUser!.name,
      settings: db.settings,
      campaigns: db.campaigns,
      payments: db.payments,
      teamLeaders: db.teamLeaders,
      appointments: db.appointments,
      calculatorLogs: db.calculatorLogs,
    };
    const filename = `gsh-drive-backup-${new Date().toISOString().slice(0, 10)}.json`;
    appendAudit(db, {
      actorEmail: req.authUser!.email,
      actorName: req.authUser!.name,
      actorRole: req.authUser!.role,
      module: 'reports',
      action: 'export',
      entityId: 'drive-backup',
      summary: `Exported Google Drive JSON backup (${db.campaigns.length} campaigns).`,
    });
    saveDb(db);
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(JSON.stringify(backup, null, 2));
  });

  app.post('/api/export/share-link', requireAdmin, (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const now = Date.now();
    const hours = Math.min(168, Math.max(1, Number(req.body?.expiresHours) || 24));
    const token = crypto.randomBytes(18).toString('base64url');
    const snapshot: ShareSnapshotPayload = {
      token,
      createdAt: new Date(now).toISOString(),
      expiresAt: new Date(now + hours * 3600 * 1000).toISOString(),
      createdByName: req.authUser!.name,
      settings: db.settings,
      campaigns: db.campaigns,
      payments: db.payments,
      teamLeaders: db.teamLeaders,
      appointments: db.appointments,
    };
    const active = (db.shareSnapshots || []).filter(
      (s) => new Date(s.expiresAt).getTime() > now
    );
    active.push(snapshot);
    db.shareSnapshots = active.slice(-20);

    appendAudit(db, {
      actorEmail: req.authUser!.email,
      actorName: req.authUser!.name,
      actorRole: req.authUser!.role,
      module: 'reports',
      action: 'export',
      entityId: 'share-link',
      summary: `Created read-only share snapshot link (expires in ${hours}h).`,
    });
    saveDb(db);

    const origin = `${req.protocol}://${req.get('host')}`;
    res.status(201).json({
      token,
      url: `${origin}/?snapshot=${encodeURIComponent(token)}`,
      expiresAt: snapshot.expiresAt,
    });
  });

  app.get('/api/export/snapshot/:token', (req, res) => {
    const token = cleanStr(req.params.token, 120);
    if (!token) {
      res.status(400).json({ error: 'Invalid snapshot token.' });
      return;
    }
    const db = getDb();
    const snap = (db.shareSnapshots || []).find((s) => s.token === token);
    if (!snap) {
      res.status(404).json({ error: 'Snapshot link not found or expired.' });
      return;
    }
    if (new Date(snap.expiresAt).getTime() < Date.now()) {
      res.status(410).json({ error: 'This snapshot link has expired.' });
      return;
    }
    res.json(snap);
  });

  app.get('/api/admin/export-source-zip', requireAdmin, (req: AuthenticatedRequest, res) => {
    try {
      const { buffer, fileCount } = buildSourceProjectZip(process.cwd());
      const db = getDb();
      appendAudit(db, {
        actorName: req.authUser!.name,
        actorEmail: req.authUser!.email,
        actorRole: req.authUser!.role,
        module: 'reports',
        action: 'export',
        entityId: 'source-zip',
        summary: `Exported full VS Code source project ZIP (${fileCount} files, live secrets excluded)`,
      });
      saveDb(db);
      const dateStr = new Date().toISOString().slice(0, 10);
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', `attachment; filename="gsh-management-vscode-${dateStr}.zip"`);
      res.setHeader('Content-Length', String(buffer.length));
      res.send(buffer);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Unable to generate source ZIP archive.',
      });
    }
  });

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  if (!isProduction) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`GSH Management System running at http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start GSH server:', err);
  process.exit(1);
});
