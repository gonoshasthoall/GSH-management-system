import { useEffect, useState } from 'react';
import {
  X,
  Mail,
  Phone,
  MessageSquare,
  MessageCircle,
  Facebook,
  Copy,
  Check,
  Bell,
  Info,
} from 'lucide-react';
import type { Campaign, FinancialSettings, Language } from '../types/gsh';
import { getCopy } from '../lib/i18n';
import {
  safeFacebookUrl,
  safeMailtoUrl,
  safeSmsUrl,
  safeTelUrl,
  safeWhatsAppUrl,
} from '../lib/contactLinks';
import { formatBdt, formatUsd } from '../lib/format';

export type NotifyChannel = 'email' | 'phone' | 'sms' | 'whatsapp' | 'facebook' | 'copy';

interface BoostDoneNotifyModalProps {
  campaign: Campaign | null;
  settings: FinancialSettings;
  language: Language;
  onClose: () => void;
  onLogChannel: (campaignId: string, channel: NotifyChannel, message: string) => void;
  onNotifyToast: (text: string, tone?: 'success' | 'error' | 'info') => void;
}

function buildDefaultMessage(c: Campaign, settings: FinancialSettings, language: Language): string {
  const name = language === 'bn' ? c.nameBn || c.name : c.name;
  const spendUsd = formatUsd(c.spendUsd, language, false, true);
  const spendBdt = formatBdt(c.spendUsd * settings.usdToBdtRate, language, false, true);
  const adType = c.adType || 'SMS / Messages';
  const result = c.resultsRaw || String(c.smsLeads || c.leads || 0);
  const dateStr = c.boostDoneDate || new Date().toISOString().slice(0, 10);

  if (language === 'bn') {
    return (
      `আসসালামু আলাইকুম ${name},\n` +
      `গণস্বাস্থ্য হোমিও (GSH) থেকে জানানো যাচ্ছে যে আপনার ${c.boostNo} ক্যাম্পেইনটি (${dateStr}) বুস্ট সম্পন্ন ✓ হয়েছে।\n` +
      `• অ্যাডের ধরন: ${adType}\n` +
      `• খরচ: ${spendUsd} (${spendBdt})\n` +
      `• ফলাফল / SMS/Leads: ${result}\n` +
      `• বিল অবস্থা: ${c.billStatus === 'done' ? 'পরিশোধিত ✓' : 'বাকি'}\n` +
      `ধন্যবাদ!`
    );
  }
  return (
    `Hello ${name},\n` +
    `Your ${c.boostNo} campaign with Gonoshastho Homeo (GSH) has been marked Boost Done ✓ on ${dateStr}.\n` +
    `• Ad Type: ${adType}\n` +
    `• Spend: ${spendUsd} (${spendBdt})\n` +
    `• Results / SMS/Leads: ${result}\n` +
    `• Bill Status: ${c.billStatus === 'done' ? 'Paid ✓' : 'Pending'}\n` +
    `Thank you!`
  );
}

export function BoostDoneNotifyModal({
  campaign,
  settings,
  language,
  onClose,
  onLogChannel,
  onNotifyToast,
}: BoostDoneNotifyModalProps) {
  const t = getCopy(language);
  const n = t.boostNotify;
  const [message, setMessage] = useState('');
  const [copied, setCopied] = useState(false);
  const [sentChannels, setSentChannels] = useState<Set<NotifyChannel>>(new Set());

  useEffect(() => {
    if (!campaign) return;
    setMessage(buildDefaultMessage(campaign, settings, language));
    setCopied(false);
    setSentChannels(new Set());
  }, [campaign, settings, language]);

  if (!campaign) return null;

  const subject = `${n.defaultSubject} — ${campaign.name} (${campaign.boostNo})`;
  const emailHref = safeMailtoUrl(campaign.email, subject);
  const emailFullHref = emailHref
    ? `${emailHref}&body=${encodeURIComponent(message)}`
    : null;
  const telHref = safeTelUrl(campaign.mobileNo);
  const smsHref = safeSmsUrl(campaign.mobileNo, message);
  const waHref = safeWhatsAppUrl(campaign.mobileNo, message);
  const fbHref = safeFacebookUrl(campaign.facebookPageLink || campaign.boostPostLink);

  const markChannel = (ch: NotifyChannel) => {
    setSentChannels((prev) => new Set(prev).add(ch));
    onLogChannel(campaign.id, ch, message);
  };

  const handleCopy = async (silent = false) => {
    try {
      await navigator.clipboard.writeText(message);
      setCopied(true);
      if (!silent) {
        onNotifyToast(n.copied, 'success');
        markChannel('copy');
      }
      setTimeout(() => setCopied(false), 2400);
    } catch {
      onNotifyToast(n.copied, 'info');
    }
  };

  const handleFacebook = async () => {
    await handleCopy(true);
    onNotifyToast(n.fbCopiedHint, 'info');
    markChannel('facebook');
  };

  const renderBadge = (ch: NotifyChannel) =>
    sentChannels.has(ch) ? (
      <span className="ml-auto text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[#16804A]/15 text-[#16804A] dark:text-emerald-300">
        ✓ {n.loggedBadge}
      </span>
    ) : null;

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-4">
      <div className="fixed inset-0 bg-black/55 backdrop-blur-[2px]" onClick={onClose} />
      <div className="gsh-modal-enter relative w-full max-w-lg max-h-[90vh] flex flex-col rounded-3xl bg-white dark:bg-[#121E19] border border-[#172B24]/10 dark:border-[#23372F] shadow-2xl overflow-hidden">
        <div className="flex items-start justify-between gap-3 px-6 py-4 border-b border-[#172B24]/8 dark:border-[#23372F] bg-[#103D2B] text-white">
          <div className="flex items-center gap-3 min-w-0">
            <div className="h-10 w-10 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
              <Bell className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-base font-semibold leading-snug">{n.title}</h3>
              <p className="text-xs text-emerald-100/85 truncate">
                {language === 'bn' ? campaign.nameBn || campaign.name : campaign.name} · {campaign.boostNo}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.common.close}
            className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl hover:bg-white/15 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto gsh-scroll p-6 space-y-5">
          <p className="text-xs text-[#5B6F67] dark:text-[#9EB3AA] leading-relaxed">
            {n.subtitle}
          </p>

          <label className="block space-y-1.5">
            <span className="text-xs font-semibold text-[#172B24] dark:text-[#EDF3F0]">
              {n.messageLabel}
            </span>
            <textarea
              rows={6}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              className="w-full p-3.5 rounded-2xl bg-[#F5F7F6] dark:bg-[#1B2B24] border border-[#172B24]/10 dark:border-[#2B4339] text-xs leading-relaxed outline-none focus:border-[#16804A]"
            />
          </label>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {emailFullHref ? (
              <a
                href={emailFullHref}
                onClick={() => markChannel('email')}
                className="flex items-center gap-2.5 px-4 h-11 rounded-xl bg-sky-600/10 text-sky-800 dark:bg-sky-500/20 dark:text-sky-200 hover:bg-sky-600 hover:text-white transition-colors text-xs font-semibold"
              >
                <Mail className="h-4 w-4 shrink-0" />
                <span>{n.sendEmail}</span>
                {renderBadge('email')}
              </a>
            ) : (
              <div className="flex items-center gap-2.5 px-4 h-11 rounded-xl bg-[#F5F7F6] dark:bg-[#1B2B24] text-[#8DA39A] text-xs">
                <Mail className="h-4 w-4 shrink-0" />
                <span className="truncate">{n.noEmail}</span>
              </div>
            )}

            {telHref ? (
              <a
                href={telHref}
                onClick={() => markChannel('phone')}
                className="flex items-center gap-2.5 px-4 h-11 rounded-xl bg-[#103D2B]/10 text-[#103D2B] dark:bg-emerald-500/20 dark:text-emerald-200 hover:bg-[#103D2B] hover:text-white transition-colors text-xs font-semibold"
              >
                <Phone className="h-4 w-4 shrink-0" />
                <span>{n.callPhone}</span>
                {renderBadge('phone')}
              </a>
            ) : (
              <div className="flex items-center gap-2.5 px-4 h-11 rounded-xl bg-[#F5F7F6] dark:bg-[#1B2B24] text-[#8DA39A] text-xs">
                <Phone className="h-4 w-4 shrink-0" />
                <span className="truncate">{n.noPhone}</span>
              </div>
            )}

            {smsHref ? (
              <a
                href={smsHref}
                onClick={() => markChannel('sms')}
                className="flex items-center gap-2.5 px-4 h-11 rounded-xl bg-[#D99A22]/15 text-[#8C610B] dark:bg-amber-500/20 dark:text-amber-200 hover:bg-[#D99A22] hover:text-white transition-colors text-xs font-semibold"
              >
                <MessageSquare className="h-4 w-4 shrink-0" />
                <span>{n.sendSms}</span>
                {renderBadge('sms')}
              </a>
            ) : (
              <div className="flex items-center gap-2.5 px-4 h-11 rounded-xl bg-[#F5F7F6] dark:bg-[#1B2B24] text-[#8DA39A] text-xs">
                <MessageSquare className="h-4 w-4 shrink-0" />
                <span className="truncate">{n.noPhone}</span>
              </div>
            )}

            {waHref ? (
              <a
                href={waHref}
                target="_blank"
                rel="noopener noreferrer nofollow"
                onClick={() => markChannel('whatsapp')}
                className="flex items-center gap-2.5 px-4 h-11 rounded-xl bg-[#16804A]/15 text-[#16804A] dark:bg-emerald-500/20 dark:text-emerald-200 hover:bg-[#16804A] hover:text-white transition-colors text-xs font-semibold"
              >
                <MessageCircle className="h-4 w-4 shrink-0" />
                <span>{n.sendWhatsApp}</span>
                {renderBadge('whatsapp')}
              </a>
            ) : (
              <div className="flex items-center gap-2.5 px-4 h-11 rounded-xl bg-[#F5F7F6] dark:bg-[#1B2B24] text-[#8DA39A] text-xs">
                <MessageCircle className="h-4 w-4 shrink-0" />
                <span className="truncate">{n.noPhone}</span>
              </div>
            )}

            {fbHref ? (
              <a
                href={fbHref}
                target="_blank"
                rel="noopener noreferrer nofollow"
                onClick={handleFacebook}
                className="flex items-center gap-2.5 px-4 h-11 rounded-xl bg-blue-600/10 text-blue-700 dark:bg-blue-500/20 dark:text-blue-200 hover:bg-blue-600 hover:text-white transition-colors text-xs font-semibold"
              >
                <Facebook className="h-4 w-4 shrink-0" />
                <span className="truncate">{n.openFacebook}</span>
                {renderBadge('facebook')}
              </a>
            ) : (
              <div className="flex items-center gap-2.5 px-4 h-11 rounded-xl bg-[#F5F7F6] dark:bg-[#1B2B24] text-[#8DA39A] text-xs">
                <Facebook className="h-4 w-4 shrink-0" />
                <span className="truncate">{n.noFacebook}</span>
              </div>
            )}

            <button
              type="button"
              onClick={() => handleCopy(false)}
              className="flex items-center gap-2.5 px-4 h-11 rounded-xl bg-[#172B24]/8 dark:bg-white/10 text-[#172B24] dark:text-white hover:bg-[#172B24]/15 transition-colors text-xs font-semibold cursor-pointer"
            >
              {copied ? <Check className="h-4 w-4 text-[#16804A] shrink-0" /> : <Copy className="h-4 w-4 shrink-0" />}
              <span>{copied ? n.copied : n.copyMsg}</span>
            </button>
          </div>

          <div className="rounded-2xl bg-[#D99A22]/10 dark:bg-amber-500/10 border border-[#D99A22]/25 p-3.5 flex items-start gap-2.5">
            <Info className="h-4 w-4 text-[#B57B0E] dark:text-amber-300 shrink-0 mt-0.5" />
            <div className="text-[11px] leading-relaxed text-[#6E4D0A] dark:text-amber-100/90">
              <div className="font-semibold mb-0.5">{n.noteTitle}</div>
              <div>{n.noteBody}</div>
            </div>
          </div>
        </div>

        <div className="px-6 py-3.5 border-t border-[#172B24]/8 dark:border-[#23372F] flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="h-10 px-5 rounded-xl bg-[#103D2B] text-white dark:bg-[#16804A] text-xs font-semibold cursor-pointer hover:opacity-95"
          >
            {n.doneBtn}
          </button>
        </div>
      </div>
    </div>
  );
}
