/**
 * Safe URL & direct-action link builders for Call, SMS, WhatsApp, Email,
 * Facebook ID / Page links, Boost Post links, and general external URLs.
 * Strictly blocks javascript:, data:, vbscript:, and malformed schemes.
 */

const BLOCKED_SCHEMES = /^\s*(javascript|data|vbscript|file|blob|ftp):/i;

export function safeExternalUrl(raw?: string | null): string | null {
  if (!raw || typeof raw !== 'string') return null;
  let value = raw.trim();
  if (!value || value === '0' || value === '-') return null;
  if (BLOCKED_SCHEMES.test(value)) return null;

  // Bare domain or Facebook handle/path
  if (!/^https?:\/\//i.test(value)) {
    if (/^(www\.)?(facebook|fb|m\.facebook)\.com\//i.test(value)) {
      value = `https://${value}`;
    } else if (/^fb\.me\//i.test(value)) {
      value = `https://${value}`;
    } else if (/^wa\.me\//i.test(value)) {
      value = `https://${value}`;
    } else if (/^www\./i.test(value)) {
      value = `https://${value}`;
    } else if (/^[a-z0-9-]+(\.[a-z0-9-]+)+\/\S*$/i.test(value)) {
      value = `https://${value}`;
    } else {
      return null;
    }
  }

  try {
    const parsed = new URL(value);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    if (!parsed.hostname || !parsed.hostname.includes('.')) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

export function safeFacebookUrl(raw?: string | null): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed === '0' || trimmed === '-') return null;
  if (BLOCKED_SCHEMES.test(trimmed)) return null;

  const direct = safeExternalUrl(trimmed);
  if (direct) return direct;

  // Plain numeric Facebook ID or clean handle (@username or username)
  const handle = trimmed.replace(/^@/, '');
  if (/^\d{6,20}$/.test(handle)) {
    return `https://www.facebook.com/profile.php?id=${handle}`;
  }
  if (/^[A-Za-z0-9._-]{3,80}$/.test(handle)) {
    return `https://www.facebook.com/${encodeURIComponent(handle)}`;
  }
  return null;
}

export function cleanPhoneDigits(raw?: string | null): string {
  if (!raw || typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed || trimmed === '0' || trimmed === '-') return '';
  const hasPlus = trimmed.startsWith('+');
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length < 7 || digits.length > 15) return '';
  return hasPlus ? `+${digits}` : digits;
}

export function safeTelUrl(raw?: string | null): string | null {
  const cleaned = cleanPhoneDigits(raw);
  return cleaned ? `tel:${cleaned}` : null;
}

export function safeSmsUrl(raw?: string | null, body?: string): string | null {
  const cleaned = cleanPhoneDigits(raw);
  if (!cleaned) return null;
  if (body && body.trim()) {
    return `sms:${cleaned}?body=${encodeURIComponent(body.trim())}`;
  }
  return `sms:${cleaned}`;
}

export function safeWhatsAppUrl(raw?: string | null, message?: string): string | null {
  const cleaned = cleanPhoneDigits(raw);
  if (!cleaned) return null;
  let waNumber = cleaned.replace(/^\+/, '');
  // Normalize Bangladesh local numbers: 01XXXXXXXXX -> 8801XXXXXXXXX
  if (/^01[3-9]\d{8}$/.test(waNumber)) {
    waNumber = `88${waNumber}`;
  } else if (/^1[3-9]\d{8}$/.test(waNumber)) {
    waNumber = `880${waNumber}`;
  }
  const base = `https://wa.me/${waNumber}`;
  if (message && message.trim()) {
    return `${base}?text=${encodeURIComponent(message.trim())}`;
  }
  return base;
}

export function safeMailtoUrl(raw?: string | null, subject?: string): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const email = raw.trim();
  if (!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]{2,}$/.test(email)) return null;
  if (subject && subject.trim()) {
    return `mailto:${email}?subject=${encodeURIComponent(subject.trim())}`;
  }
  return `mailto:${email}`;
}

export function normalizePhoneKey(raw?: string | null): string {
  if (!raw) return '';
  const digits = String(raw).replace(/\D/g, '');
  if (!digits) return '';
  // Normalize BD numbers to last 11 digits starting with 01 if possible
  if (digits.startsWith('8801') && digits.length === 13) return digits.slice(2);
  if (digits.startsWith('01') && digits.length === 11) return digits;
  return digits;
}
