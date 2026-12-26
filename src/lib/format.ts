import type { CurrencyView, Language } from '../types/gsh';

const BN_DIGITS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];

export function toLocaleDigits(input: string | number, lang: Language = 'en'): string {
  const str = String(input);
  if (lang !== 'bn') return str;
  return str.replace(/\d/g, (d) => BN_DIGITS[Number(d)]);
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

export function formatDate(dateStr: string | null | undefined, lang: Language = 'en'): string {
  if (!dateStr) return '—';
  const parsed = new Date(dateStr.includes('T') ? dateStr : `${dateStr}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return toLocaleDigits(dateStr, lang);
  return new Intl.DateTimeFormat(lang === 'bn' ? 'bn-BD' : 'en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(parsed);
}

export function formatDateShort(dateStr: string | null | undefined, lang: Language = 'en'): string {
  if (!dateStr) return '—';
  const clean = dateStr.includes('T') ? dateStr.slice(0, 10) : dateStr.trim();
  const parts = clean.split('-');
  if (parts.length !== 3) return toLocaleDigits(dateStr, lang);
  return toLocaleDigits(`${parts[2]}/${parts[1]}/${parts[0]}`, lang);
}

export function formatDateTime(iso: string, lang: Language = 'en'): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return toLocaleDigits(iso, lang);
  return new Intl.DateTimeFormat(lang === 'bn' ? 'bn-BD' : 'en-GB', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(parsed);
}
