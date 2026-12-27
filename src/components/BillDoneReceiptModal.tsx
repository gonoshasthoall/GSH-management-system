import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  FileText,
  Image as ImageIcon,
  MessageCircle,
  MessageSquare,
  Printer,
  X,
} from 'lucide-react';
import type { Campaign, FinancialSettings, Language, Payment } from '../types/gsh';
import { formatBdt, formatDateShort, formatUsd, getLocalTodayIso } from '../lib/format';
import { downloadBillDoneReceiptPdf, downloadBillDoneReceiptPng } from '../lib/exportSuite';
import { safeSmsUrl, safeWhatsAppUrl } from '../lib/contactLinks';

interface BillDoneReceiptModalProps {
  campaign: Campaign | null;
  payment?: Payment | null;
  settings: FinancialSettings;
  language: Language;
  onClose: () => void;
  onNotify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}

export function BillDoneReceiptModal({
  campaign,
  payment,
  settings,
  language,
  onClose,
  onNotify,
}: BillDoneReceiptModalProps) {
  const [msgLang, setMsgLang] = useState<Language>(language);

  useEffect(() => {
    setMsgLang(language);
  }, [campaign?.id, language]);

  if (!campaign) return null;

  const bn = msgLang === 'bn';
  const rate = payment?.exchangeRate || settings.usdToBdtRate || 145;
  const spendUsd = Number(campaign.spendUsd || 0);
  const totalBdt = spendUsd * rate;
  const receiptNo = payment?.invoiceNo || `RCP-${campaign.code || campaign.id.slice(0, 6).toUpperCase()}`;
  const paidDateIso = payment?.paidDate || getLocalTodayIso();
  const paidDate = formatDateShort(paidDateIso, msgLang);
  const startDisp = formatDateShort(campaign.startDate, msgLang);
  const endDisp = campaign.hasNoEndDate ? (bn ? 'চলমান' : 'Open') : formatDateShort(campaign.endDate, msgLang);

  const billMessage = bn
    ? `আসসালামু আলাইকুম ${campaign.nameBn || campaign.name},\n` +
      `গণস্বাস্থ্য হোমিও (GSH) থেকে আপনার ${campaign.boostNo} ক্যাম্পেইনের বিল পরিশোধিত (✓ Bill Done) হিসেবে নিশ্চিত করা হয়েছে।\n` +
      `• রসিদ নং: ${receiptNo}\n` +
      `• তারিখ: ${paidDate}\n` +
      `• ক্যাম্পেইন সময়কাল: ${startDisp} → ${endDisp}\n` +
      `• মোট বিল: ${formatBdt(totalBdt, 'bn', false, true)} (${formatUsd(spendUsd, 'bn', false, true)})\n` +
      `ধন্যবাদ!`
    : `Hello ${campaign.name},\n` +
      `Your bill for ${campaign.boostNo} campaign with Gonoshastho Homeo (GSH) is confirmed as Paid (✓ Bill Done).\n` +
      `• Receipt No: ${receiptNo}\n` +
      `• Date: ${paidDate}\n` +
      `• Campaign Period: ${startDisp} → ${endDisp}\n` +
      `• Total Bill: ${formatBdt(totalBdt, 'en', false, true)} (${formatUsd(spendUsd, 'en', false, true)})\n` +
      `Thank you!`;

  const waHref = safeWhatsAppUrl(campaign.mobileNo, billMessage);
  const smsHref = safeSmsUrl(campaign.mobileNo, billMessage);

  const handleCopyMsg = async () => {
    try {
      await navigator.clipboard.writeText(billMessage);
      onNotify(bn ? 'বিল মেসেজ কপি হয়েছে!' : 'Bill message copied!', 'success');
    } catch {
      onNotify(bn ? 'কপি করা যায়নি।' : 'Copy failed.', 'error');
    }
  };

  const handlePdf = () => {
    try {
      downloadBillDoneReceiptPdf(campaign, settings, payment);
      onNotify(bn ? 'Bill Done PDF রিসিপ্ট ডাউনলোড হয়েছে।' : 'Bill Done PDF receipt downloaded.', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'PDF download failed.', 'error');
    }
  };

  const handlePng = () => {
    try {
      downloadBillDoneReceiptPng(campaign, settings, payment);
      onNotify(bn ? 'Bill Done ছবি (PNG) রিসিপ্ট ডাউনলোড হয়েছে।' : 'Bill Done PNG receipt downloaded.', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Image download failed.', 'error');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label={bn ? 'বিল ডান রিসিপ্ট' : 'Bill Done Receipt'}
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg max-h-[92vh] overflow-y-auto gsh-scroll rounded-3xl bg-white dark:bg-[#121E19] border border-[#172B24]/10 dark:border-[#23372F] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="bg-[#103D2B] text-white px-6 py-5 flex items-start justify-between gap-3">
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-200">
              {bn ? 'অফিশিয়াল বিল ডান রিসিপ্ট' : 'Official Bill Done Receipt'}
            </div>
            <h3 className="mt-1 text-xl font-bold leading-snug">
              {bn ? campaign.nameBn || campaign.name : campaign.name}
            </h3>
            <p className="mt-1 text-xs text-emerald-100/80 tabular-nums">
              {receiptNo} · {paidDate}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <div className="inline-flex p-0.5 rounded-lg bg-white/15">
              <button
                type="button"
                onClick={() => setMsgLang('bn')}
                className={`h-7 px-2 rounded-md text-[11px] font-semibold cursor-pointer ${
                  msgLang === 'bn' ? 'bg-white text-[#103D2B]' : 'text-white/85'
                }`}
              >
                বাংলা
              </button>
              <button
                type="button"
                onClick={() => setMsgLang('en')}
                className={`h-7 px-2 rounded-md text-[11px] font-semibold cursor-pointer ${
                  msgLang === 'en' ? 'bg-white text-[#103D2B]' : 'text-white/85'
                }`}
              >
                EN
              </button>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label={bn ? 'বন্ধ করুন' : 'Close'}
              className="h-9 w-9 rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="p-6 space-y-4">
          <div className="rounded-2xl bg-[#16804A]/10 border border-[#16804A]/25 px-4 py-3.5 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-sm font-bold text-[#103D2B] dark:text-emerald-300">
              <CheckCircle2 className="h-5 w-5 text-[#16804A]" />
              <span>✓ Bill Done</span>
            </div>
            <div className="text-right tabular-nums">
              <div className="text-lg font-bold text-[#16804A] dark:text-emerald-300">
                {formatBdt(totalBdt, msgLang, false, true)}
              </div>
              <div className="text-xs text-[#5B6F67] dark:text-[#9EB3AA]">
                {formatUsd(spendUsd, msgLang, false, true)} @ ৳{rate.toFixed(2)}
              </div>
            </div>
          </div>

          <dl className="divide-y divide-[#172B24]/7 dark:divide-[#23372F] text-xs sm:text-sm">
            {[
              [bn ? 'মোবাইল' : 'Mobile', campaign.mobileNo || '—'],
              [bn ? 'টিম লিডার' : 'Team Leader', campaign.teamLeader || '—'],
              [bn ? 'বুস্ট নম্বর' : 'Boost No.', campaign.boostNo || '—'],
              [bn ? 'অ্যাড ধরন' : 'Ad Type', campaign.adType || 'SMS / Messages'],
              [bn ? 'তারিখ' : 'Campaign Dates', `${startDisp} → ${endDisp}`],
              [bn ? 'SMS / লিডস' : 'SMS / Leads', String(campaign.smsLeads || campaign.leads || 0)],
              [bn ? 'পেমেন্ট মাধ্যম' : 'Payment Method', payment?.method || (bn ? 'অ্যাডমিন নিশ্চিতকৃত' : 'Confirmed by Admin')],
            ].map(([k, v]) => (
              <div key={k} className="py-2 flex items-center justify-between gap-3">
                <dt className="text-[#5B6F67] dark:text-[#9EB3AA]">{k}</dt>
                <dd className="font-semibold text-right truncate max-w-[60%] tabular-nums">{v}</dd>
              </div>
            ))}
          </dl>

          {/* Quick Bill Message Copy / Send (Bangla / English) */}
          <div className="rounded-2xl bg-[#F5F7F6] dark:bg-[#1B2B24] p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2 text-xs font-semibold">
              <span>{bn ? 'বিল মেসেজ (বাংলা / English)' : 'Bill Message (Bangla / English)'}</span>
              <button
                type="button"
                onClick={handleCopyMsg}
                className="inline-flex items-center gap-1 h-7 px-2.5 rounded-lg bg-white dark:bg-[#121E19] border border-[#172B24]/10 text-[11px] font-semibold cursor-pointer"
              >
                <Copy className="h-3 w-3" />
                {bn ? 'কপি' : 'Copy'}
              </button>
            </div>
            <p className="text-[11px] leading-relaxed text-[#4A5E56] dark:text-[#B6C7BF] whitespace-pre-line">
              {billMessage}
            </p>
            {(waHref || smsHref) && (
              <div className="flex flex-wrap gap-2 pt-0.5">
                {waHref && (
                  <a
                    href={waHref}
                    target="_blank"
                    rel="noopener noreferrer nofollow"
                    className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-[#16804A] text-white text-[11px] font-semibold"
                  >
                    <MessageCircle className="h-3.5 w-3.5" />
                    WhatsApp
                  </a>
                )}
                {smsHref && (
                  <a
                    href={smsHref}
                    className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-[#D99A22] text-white text-[11px] font-semibold"
                  >
                    <MessageSquare className="h-3.5 w-3.5" />
                    SMS
                  </a>
                )}
              </div>
            )}
          </div>

          <div className="pt-1 grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <button
              type="button"
              onClick={handlePdf}
              className="h-11 px-4 rounded-xl bg-[#D92332] hover:bg-[#B41C29] text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <FileText className="h-4 w-4" />
              {bn ? 'PDF রিসিপ্ট' : 'Download PDF'}
            </button>
            <button
              type="button"
              onClick={handlePng}
              className="h-11 px-4 rounded-xl bg-[#103D2B] hover:bg-[#0B2A1E] dark:bg-[#16804A] text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <ImageIcon className="h-4 w-4" />
              {bn ? 'Image (PNG)' : 'Download PNG'}
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="h-11 px-4 rounded-xl bg-[#F5F7F6] dark:bg-[#1B2B24] border border-[#172B24]/12 dark:border-[#2B4339] text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Printer className="h-4 w-4" />
              {bn ? 'প্রিন্ট' : 'Print'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
