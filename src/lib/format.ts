import type { CurrencyView, Language } from '../types/gsh.ts';

const BN_DIGITS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];

export function toLocaleDigits(input: string | number, lang: Language = 'en'): string {
  const str = String(input);
  if (lang !== 'bn') return str;
  return str.replace(/\d/g, (d) => BN_DIGITS[Number(d)]);
}

/**
 * Returns today's date in YYYY-MM-DD using the user's local timezone
 * (avoids UTC offset mismatches around midnight in Asia/Dhaka UTC+6).
 */
export function getLocalTodayIso(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatUsd(
  amount: number,
  lang: Language = 'en',
  compact = false,
  forceDecimals = false
): string {
  if (!Number.isFinite(amount)) return lang === 'bn' ? '$০' : '$0';
  let out: string;
  if (compact && Math.abs(amount) >= 1000) {
    out = `$${(amount / 1000).toFixed(amount % 1000 === 0 ? 0 : 1)}k`;
  } else {
    const decimals = forceDecimals ? 2 : amount % 1 === 0 ? 0 : 2;
    out = new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD',
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    }).format(amount);
  }
  return toLocaleDigits(out, lang);
}

export function formatBdt(
  amount: number,
  lang: Language = 'en',
  compact = false,
  forceDecimals = false
): string {
  if (!Number.isFinite(amount)) return lang === 'bn' ? '৳০' : '৳0';
  let out: string;
  if (compact && Math.abs(amount) >= 100000) {
    out = `৳${(amount / 100000).toFixed(1)}L`;
  } else {
    const decimals = forceDecimals ? 2 : 0;
    out = `৳${new Intl.NumberFormat('en-IN', {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    }).format(forceDecimals ? amount : Math.round(amount))}`;
  }
  return toLocaleDigits(out, lang);
}

export function formatDual(
  usd: number,
  rate: number,
  mode: CurrencyView = 'dual',
  lang: Language = 'en'
): { primary: string; secondary: string | null } {
  if (mode === 'usd') {
    return { primary: formatUsd(usd, lang), secondary: null };
  }
  if (mode === 'bdt') {
    return { primary: formatBdt(usd * rate, lang), secondary: null };
  }
  return {
    primary: formatUsd(usd, lang),
    secondary: formatBdt(usd * rate, lang),
  };
}

export function formatMoney(
  usd: number,
  rate: number,
  mode: CurrencyView = 'bdt',
  lang: Language = 'en',
  forceDecimals = true
): { primary: string; secondary: string; isDollarPrimary: boolean } {
  const safeRate = Number.isFinite(rate) && rate > 0 ? rate : 145;
  const usdStr = formatUsd(usd, lang, false, forceDecimals);
  const bdtStr = formatBdt(usd * safeRate, lang, false, forceDecimals);
  if (mode === 'usd') {
    return { primary: usdStr, secondary: bdtStr, isDollarPrimary: true };
  }
  return { primary: bdtStr, secondary: usdStr, isDollarPrimary: false };
}

export function formatNumber(value: number, lang: Language = 'en'): string {
  if (!Number.isFinite(value)) return lang === 'bn' ? '০' : '0';
  return toLocaleDigits(new Intl.NumberFormat('en-US').format(value), lang);
}

/**
 * Formats any ISO or YYYY-MM-DD date string strictly as dd/mm/yyyy.
 */
export function formatDateShort(dateStr: string | null | undefined, lang: Language = 'en'): string {
  if (!dateStr) return '—';
  const raw = dateStr.trim();
  // Already dd/mm/yyyy
  if (/^\d{2}\/\d{2}\/\d{4}$/.test(raw)) {
    return toLocaleDigits(raw, lang);
  }
  const clean = raw.includes('T') ? raw.slice(0, 10) : raw;
  const parts = clean.split('-');
  if (parts.length === 3 && parts[0].length === 4) {
    return toLocaleDigits(`${parts[2].padStart(2, '0')}/${parts[1].padStart(2, '0')}/${parts[0]}`, lang);
  }
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return toLocaleDigits(raw, lang);
  const d = String(parsed.getDate()).padStart(2, '0');
  const m = String(parsed.getMonth() + 1).padStart(2, '0');
  const y = parsed.getFullYear();
  return toLocaleDigits(`${d}/${m}/${y}`, lang);
}

/**
 * Alias outputting strict dd/mm/yyyy format across the entire app.
 */
export function formatDate(dateStr: string | null | undefined, lang: Language = 'en'): string {
  return formatDateShort(dateStr, lang);
}

/**
 * Formats an ISO timestamp strictly as "dd/mm/yyyy, HH:mm".
 */
export function formatDateTime(iso: string, lang: Language = 'en'): string {
  if (!iso) return '—';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return toLocaleDigits(iso, lang);
  const d = String(parsed.getDate()).padStart(2, '0');
  const m = String(parsed.getMonth() + 1).padStart(2, '0');
  const y = parsed.getFullYear();
  const hh = String(parsed.getHours()).padStart(2, '0');
  const mm = String(parsed.getMinutes()).padStart(2, '0');
  return toLocaleDigits(`${d}/${m}/${y}, ${hh}:${mm}`, lang);
}
