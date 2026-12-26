import { Phone, MessageSquare, MessageCircle, Mail, ExternalLink, Facebook } from 'lucide-react';
import {
  safeExternalUrl,
  safeFacebookUrl,
  safeMailtoUrl,
  safeSmsUrl,
  safeTelUrl,
  safeWhatsAppUrl,
} from '../lib/contactLinks';
import type { Language } from '../types/gsh';

interface PhoneActionsProps {
  phone?: string | null;
  language?: Language;
  showNumber?: boolean;
  compact?: boolean;
  whatsappMessage?: string;
}

export function PhoneQuickActions({
  phone,
  language = 'en',
  showNumber = true,
  compact = false,
  whatsappMessage,
}: PhoneActionsProps) {
  const telUrl = safeTelUrl(phone);
  const smsUrl = safeSmsUrl(phone);
  const waUrl = safeWhatsAppUrl(phone, whatsappMessage);

  if (!telUrl) {
    return <span className="text-[#8DA39A] text-xs">—</span>;
  }

  const callTitle = language === 'bn' ? 'কল করুন' : 'Call';
  const smsTitle = language === 'bn' ? 'SMS পাঠান' : 'Send SMS';
  const waTitle = language === 'bn' ? 'WhatsApp কল / মেসেজ' : 'WhatsApp Call / Chat';

  return (
    <div className="inline-flex flex-wrap items-center gap-1.5">
      {showNumber && (
        <a
          href={telUrl}
          onClick={(e) => e.stopPropagation()}
          className="font-medium tabular-nums text-[#103D2B] dark:text-emerald-300 hover:underline whitespace-nowrap"
          title={callTitle}
        >
          {phone?.trim()}
        </a>
      )}
      <div className="inline-flex items-center gap-1">
        <a
          href={telUrl}
          onClick={(e) => e.stopPropagation()}
          title={callTitle}
          aria-label={callTitle}
          className={`inline-flex items-center justify-center rounded-lg bg-[#103D2B]/10 text-[#103D2B] dark:bg-emerald-500/20 dark:text-emerald-300 hover:bg-[#103D2B] hover:text-white transition-colors ${
            compact ? 'h-6 w-6' : 'h-7 w-7'
          }`}
        >
          <Phone className={compact ? 'h-3 w-3' : 'h-3.5 w-3.5'} />
        </a>
        {smsUrl && (
          <a
            href={smsUrl}
            onClick={(e) => e.stopPropagation()}
            title={smsTitle}
            aria-label={smsTitle}
            className={`inline-flex items-center justify-center rounded-lg bg-[#D99A22]/15 text-[#9A6B10] dark:bg-amber-500/20 dark:text-amber-300 hover:bg-[#D99A22] hover:text-white transition-colors ${
              compact ? 'h-6 w-6' : 'h-7 w-7'
            }`}
          >
            <MessageSquare className={compact ? 'h-3 w-3' : 'h-3.5 w-3.5'} />
          </a>
        )}
        {waUrl && (
          <a
            href={waUrl}
            target="_blank"
            rel="noopener noreferrer nofollow"
            onClick={(e) => e.stopPropagation()}
            title={waTitle}
            aria-label={waTitle}
            className={`inline-flex items-center justify-center rounded-lg bg-[#16804A]/15 text-[#16804A] dark:bg-emerald-500/20 dark:text-emerald-300 hover:bg-[#16804A] hover:text-white transition-colors ${
              compact ? 'h-6 w-6' : 'h-7 w-7'
            }`}
          >
            <MessageCircle className={compact ? 'h-3 w-3' : 'h-3.5 w-3.5'} />
          </a>
        )}
      </div>
    </div>
  );
}

export function EmailQuickLink({
  email,
  language = 'en',
  showText = true,
}: {
  email?: string | null;
  language?: Language;
  showText?: boolean;
}) {
  const href = safeMailtoUrl(email);
  if (!href) return <span className="text-[#8DA39A] text-xs">—</span>;
  const label = language === 'bn' ? 'ইমেইল পাঠান' : 'Send Email';
  return (
    <a
      href={href}
      onClick={(e) => e.stopPropagation()}
      title={label}
      className="inline-flex items-center gap-1.5 text-xs font-medium text-[#103D2B] dark:text-emerald-300 hover:underline min-w-0"
    >
      <Mail className="h-3.5 w-3.5 shrink-0 text-[#16804A]" />
      {showText && <span className="truncate">{email?.trim()}</span>}
    </a>
  );
}

export function SafeExternalActionLink({
  url,
  label,
  facebook = false,
  compact = false,
}: {
  url?: string | null;
  label?: string;
  facebook?: boolean;
  compact?: boolean;
}) {
  const href = facebook ? safeFacebookUrl(url) : safeExternalUrl(url);
  if (!href) return <span className="text-[#8DA39A] text-xs">—</span>;
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer nofollow"
      onClick={(e) => e.stopPropagation()}
      className={`inline-flex items-center gap-1 rounded-lg font-semibold transition-colors whitespace-nowrap ${
        facebook
          ? 'bg-blue-600/10 text-blue-700 dark:bg-blue-500/20 dark:text-blue-300 hover:bg-blue-600 hover:text-white'
          : 'bg-[#16804A]/10 text-[#103D2B] dark:bg-emerald-500/15 dark:text-emerald-300 hover:bg-[#16804A] hover:text-white'
      } ${compact ? 'px-2 py-1 text-[11px]' : 'px-2.5 py-1.5 text-xs'}`}
    >
      {facebook ? (
        <Facebook className="h-3 w-3 shrink-0" />
      ) : (
        <ExternalLink className="h-3 w-3 shrink-0" />
      )}
      <span>{label || (facebook ? 'Facebook' : 'Open')}</span>
    </a>
  );
}
