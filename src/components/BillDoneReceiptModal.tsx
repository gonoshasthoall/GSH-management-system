import { CheckCircle2, FileText, Image as ImageIcon, Printer, X } from 'lucide-react';
import type { Campaign, FinancialSettings, Language, Payment } from '../types/gsh';
import { formatBdt, formatUsd } from '../lib/format';
import { downloadBillDoneReceiptPdf, downloadBillDoneReceiptPng } from '../lib/exportSuite';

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
  if (!campaign) return null;
  const bn = language === 'bn';
  const rate = payment?.exchangeRate || settings.usdToBdtRate || 145;
  const spendUsd = Number(campaign.spendUsd || 0);
  const totalBdt = spendUsd * rate;
  const receiptNo = payment?.invoiceNo || `RCP-${campaign.code || campaign.id.slice(0, 6).toUpperCase()}`;
  const paidDate = payment?.paidDate || new Date().toISOString().slice(0, 10);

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
        className="w-full max-w-lg rounded-3xl bg-white dark:bg-[#121E19] border border-[#172B24]/10 dark:border-[#23372F] shadow-2xl overflow-hidden"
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
          <button
            type="button"
            onClick={onClose}
            aria-label={bn ? 'বন্ধ করুন' : 'Close'}
            className="h-9 w-9 rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-6 space-y-4">
          <div className="rounded-2xl bg-[#16804A]/10 border border-[#16804A]/25 px-4 py-3.5 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-sm font-bold text-[#103D2B] dark:text-emerald-300">
              <CheckCircle2 className="h-5 w-5 text-[#16804A]" />
              <span>✓ Bill Done</span>
            </div>
            <div className="text-right tabular-nums">
              <div className="text-lg font-bold text-[#16804A] dark:text-emerald-300">
                {formatBdt(totalBdt, language, false, true)}
              </div>
              <div className="text-xs text-[#5B6F67] dark:text-[#9EB3AA]">
                {formatUsd(spendUsd, language, false, true)} @ ৳{rate.toFixed(2)}
              </div>
            </div>
          </div>

          <dl className="divide-y divide-[#172B24]/7 dark:divide-[#23372F] text-xs sm:text-sm">
            {[
              [bn ? 'মোবাইল' : 'Mobile', campaign.mobileNo || '—'],
              [bn ? 'টিম লিডার' : 'Team Leader', campaign.teamLeader || '—'],
              [bn ? 'বুস্ট নম্বর' : 'Boost No.', campaign.boostNo || '—'],
              [bn ? 'অ্যাড ধরন' : 'Ad Type', campaign.adType || 'SMS / Messages'],
              [bn ? 'তারিখ' : 'Campaign Dates', `${campaign.startDate} → ${campaign.hasNoEndDate ? (bn ? 'চলমান' : 'Open') : campaign.endDate}`],
              [bn ? 'SMS / লিডস' : 'SMS / Leads', String(campaign.smsLeads || campaign.leads || 0)],
              [bn ? 'পেমেন্ট মাধ্যম' : 'Payment Method', payment?.method || (bn ? 'অ্যাডমিন নিশ্চিতকৃত' : 'Confirmed by Admin')],
            ].map(([k, v]) => (
              <div key={k} className="py-2 flex items-center justify-between gap-3">
                <dt className="text-[#5B6F67] dark:text-[#9EB3AA]">{k}</dt>
                <dd className="font-semibold text-right truncate max-w-[60%]">{v}</dd>
              </div>
            ))}
          </dl>

          <div className="pt-2 grid grid-cols-1 sm:grid-cols-3 gap-2.5">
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
