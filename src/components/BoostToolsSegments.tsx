import React, { useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Bell,
  Search,
  MessageSquare,
  Phone,
  Mail,
  ExternalLink,
  UserPlus,
  Users,
  Megaphone,
  ShieldCheck,
  UploadCloud,
  Link2,
  FileSpreadsheet,
  FileText,
  Camera,
  Sparkles,
  AlertTriangle,
  Loader2,
  Lock,
  Layers,
  RefreshCw,
  Trash2,
  Receipt,
  Image as ImageIcon,
} from 'lucide-react';
import type {
  Appointment,
  Campaign,
  CurrencyView,
  FinancialSettings,
  Language,
  Payment,
  TeamLeader,
  UserRole,
  WholeAppAnalyzeResult,
} from '../types/gsh';
import { formatBdt, formatDateShort, formatUsd, toLocaleDigits } from '../lib/format';
import { apiRequest } from '../lib/api';
import { localizeBoostStatus, localizeCampaignType } from '../lib/i18n';
import {
  safeExternalUrl,
  safeMailtoUrl,
  safeFacebookUrl,
  safeSmsUrl,
  safeTelUrl,
  safeWhatsAppUrl,
} from '../lib/contactLinks';
import { compressImageFile, safeInternalUploadUrl } from '../lib/imageUpload';
import { ExportBar } from './ExportBar';
import { LiveLinksPanel } from './LiveLinksPanel';

function fmtCurrency(usd: number, rate: number, currencyView: CurrencyView, lang: Language) {
  return currencyView === 'usd'
    ? formatUsd(usd, lang, false, true)
    : formatBdt(usd * rate, lang, false, true);
}

// =========================================================================
// 1. BOOST STATUS SEGMENT
// =========================================================================
export function BoostStatusView({
  campaigns,
  settings,
  language,
  currencyView,
  isAdmin,
  onToggleBoostDone,
  onOpenNotifyModal,
  onEditCampaign,
}: {
  campaigns: Campaign[];
  settings: FinancialSettings;
  language: Language;
  currencyView: CurrencyView;
  isAdmin: boolean;
  onToggleBoostDone: (c: Campaign, next: boolean) => void;
  onOpenNotifyModal: (c: Campaign) => void;
  onEditCampaign: (c: Campaign) => void;
}) {
  const bn = language === 'bn';
  const rate = settings.usdToBdtRate || 145;
  const [filter, setFilter] = useState<'all' | 'done' | 'pending' | 'active' | 'error'>('all');
  const [q, setQ] = useState('');

  const doneCount = campaigns.filter((c) => Boolean(c.boostDone)).length;
  const pendingCount = campaigns.length - doneCount;
  const activeCount = campaigns.filter((c) => c.boostStatus === 'active').length;
  const errorCount = campaigns.filter((c) => c.boostStatus === 'error').length;

  const filtered = useMemo(() => {
    const query = q.trim().toLowerCase();
    return campaigns.filter((c) => {
      if (filter === 'done' && !c.boostDone) return false;
      if (filter === 'pending' && c.boostDone) return false;
      if (filter === 'active' && c.boostStatus !== 'active') return false;
      if (filter === 'error' && c.boostStatus !== 'error') return false;
      if (!query) return true;
      return (
        c.name.toLowerCase().includes(query) ||
        (c.mobileNo || '').toLowerCase().includes(query) ||
        (c.teamLeader || '').toLowerCase().includes(query) ||
        (c.adType || '').toLowerCase().includes(query)
      );
    });
  }, [campaigns, filter, q]);

  return (
    <div className="gsh-page-enter space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight">
            {bn ? 'বুস্ট স্ট্যাটাস' : 'Boost Status'}
          </h2>
          <p className="mt-1 text-sm text-[#5B6F67] dark:text-[#9EB3AA]">
            {bn
              ? 'কোন ক্যাম্পেইনের বুস্ট সম্পন্ন হয়েছে, কোনটি চলছে এবং বিজ্ঞপ্তি পাঠান।'
              : 'Tick Boost Done, track running/error status, and notify clients in one tap.'}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          { label: bn ? 'মোট বুস্ট' : 'Total Boosts', val: campaigns.length, tone: 'text-[#103D2B] dark:text-white' },
          { label: bn ? 'বুস্ট সম্পন্ন' : 'Boost Done', val: doneCount, tone: 'text-[#16804A] dark:text-emerald-300' },
          { label: bn ? 'বাকি / পেন্ডিং' : 'Boost Pending', val: pendingCount, tone: 'text-[#B57B0E] dark:text-amber-300' },
          { label: bn ? 'চালু / সমস্যা' : 'Active / Error', val: `${activeCount} / ${errorCount}`, tone: 'text-[#D92332] dark:text-rose-300' },
        ].map((k) => (
          <div key={k.label} className="rounded-2xl bg-white dark:bg-[#121E19] border border-[#172B24]/8 dark:border-[#23372F] p-4">
            <div className="text-[11px] font-medium text-[#6B7F77] dark:text-[#8DA39A]">{k.label}</div>
            <div className={`mt-1 text-2xl font-bold tabular-nums ${k.tone}`}>
              {typeof k.val === 'number' ? toLocaleDigits(k.val, language) : toLocaleDigits(k.val, language)}
            </div>
          </div>
        ))}
      </div>

      <div className="rounded-3xl bg-white dark:bg-[#121E19] border border-[#172B24]/8 dark:border-[#23372F] overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-[#172B24]/8 dark:border-[#23372F] flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5">
            {([
              ['all', bn ? 'সবগুলো' : 'All'],
              ['done', bn ? 'বুস্ট সম্পন্ন ✓' : 'Boost Done ✓'],
              ['pending', bn ? 'পেন্ডিং' : 'Pending'],
              ['active', bn ? 'চলছে' : 'Active'],
              ['error', bn ? 'সমস্যা' : 'Error'],
            ] as const).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setFilter(id)}
                className={`h-9 px-3 rounded-xl text-xs font-semibold cursor-pointer transition-colors ${
                  filter === id
                    ? 'bg-[#103D2B] text-white dark:bg-[#16804A]'
                    : 'bg-[#F5F7F6] dark:bg-[#1B2B24] text-[#4A5E56] dark:text-[#B6C7BF]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="relative w-full md:w-64">
            <Search className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-[#6B7F77]" />
            <input
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={bn ? 'নাম, মোবাইল বা লিডার খুঁজুন...' : 'Search client, phone, leader...'}
              className="w-full h-10 pl-9 pr-3 rounded-xl bg-[#F5F7F6] dark:bg-[#1B2B24] text-xs outline-none border border-transparent focus:border-[#16804A]"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs sm:text-sm">
            <thead>
              <tr className="border-b border-[#172B24]/8 dark:border-[#23372F] text-[12px] font-semibold text-[#5B6F67] dark:text-[#9EB3AA]">
                <th className="py-3 px-4">#</th>
                <th className="py-3 px-4">{bn ? 'ক্লায়েন্ট' : 'Client'}</th>
                <th className="py-3 px-3">{bn ? 'টিম লিডার' : 'Team Leader'}</th>
                <th className="py-3 px-3">{bn ? 'অ্যাড ধরন' : 'Ad Type'}</th>
                <th className="py-3 px-3">{bn ? 'অবস্থা' : 'Status'}</th>
                <th className="py-3 px-3 text-center">{bn ? 'বুস্ট টিক' : 'Boost Done'}</th>
                <th className="py-3 px-3 text-right">{bn ? 'খরচ' : 'Spend'}</th>
                <th className="py-3 px-4 text-right">{bn ? 'বিজ্ঞপ্তি' : 'Notify'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#172B24]/6 dark:divide-[#23372F]">
              {filtered.map((c, idx) => (
                <tr key={c.id} className={c.boostDone ? 'bg-[#16804A]/[0.06]' : 'hover:bg-[#F5F7F6] dark:hover:bg-[#1B2B24]/60'}>
                  <td className="py-3 px-4 tabular-nums text-[#6B7F77]">{toLocaleDigits(idx + 1, language)}</td>
                  <td className="py-3 px-4">
                    <button
                      type="button"
                      onClick={() => isAdmin && onEditCampaign(c)}
                      className="text-left font-semibold hover:text-[#16804A] cursor-pointer"
                    >
                      {bn ? c.nameBn : c.name}
                    </button>
                    <div className="text-[11px] text-[#6B7F77]">{c.boostNo} · {c.mobileNo || '—'}</div>
                  </td>
                  <td className="py-3 px-3 whitespace-nowrap">{c.teamLeader || '—'}</td>
                  <td className="py-3 px-3 whitespace-nowrap text-xs">{c.adType || 'SMS / Messages'}</td>
                  <td className="py-3 px-3 whitespace-nowrap">
                    <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#103D2B]/10 dark:bg-white/10">
                      {localizeBoostStatus(c.boostStatus, language)}
                    </span>
                  </td>
                  <td className="py-3 px-3 text-center">
                    {isAdmin ? (
                      <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={Boolean(c.boostDone)}
                          onChange={(e) => onToggleBoostDone(c, e.target.checked)}
                          className="h-4.5 w-4.5 accent-[#16804A] cursor-pointer"
                        />
                        <span className={`text-[11px] font-semibold ${c.boostDone ? 'text-[#16804A] dark:text-emerald-300' : 'text-[#6B7F77]'}`}>
                          {c.boostDone ? (bn ? 'বুস্ট সম্পন্ন' : 'Boost Done') : (bn ? 'পেন্ডিং' : 'Pending')}
                        </span>
                      </label>
                    ) : (
                      <span className={`text-[11px] font-semibold ${c.boostDone ? 'text-[#16804A]' : 'text-[#6B7F77]'}`}>
                        {c.boostDone ? (bn ? '✓ সম্পন্ন' : '✓ Done') : (bn ? 'পেন্ডিং' : 'Pending')}
                      </span>
                    )}
                  </td>
                  <td className="py-3 px-3 text-right tabular-nums font-medium whitespace-nowrap">
                    {fmtCurrency(c.spendUsd || 0, rate, currencyView, language)}
                  </td>
                  <td className="py-3 px-4 text-right">
                    <button
                      type="button"
                      onClick={() => onOpenNotifyModal(c)}
                      className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg bg-[#103D2B]/8 hover:bg-[#103D2B]/15 dark:bg-[#16804A]/20 text-[11px] font-semibold text-[#103D2B] dark:text-emerald-300 cursor-pointer"
                    >
                      <Bell className="h-3.5 w-3.5" />
                      {bn ? 'জানান' : 'Notify'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

// =========================================================================
// 2. BILL STATUS SEGMENT (STRICT "Bill Done" LABEL RULE)
// =========================================================================
export function BillStatusView({
  campaigns,
  settings,
  language,
  currencyView,
  isAdmin,
  onToggleBillStatus,
  onOpenReceipt,
  onOpenBillMessage,
}: {
  campaigns: Campaign[];
  settings: FinancialSettings;
  language: Language;
  currencyView: CurrencyView;
  isAdmin: boolean;
  onToggleBillStatus: (c: Campaign, nextDone: boolean) => void;
  onOpenReceipt?: (c: Campaign) => void;
  onOpenBillMessage?: (c: Campaign) => void;
}) {
  const bn = language === 'bn';
  const rate = settings.usdToBdtRate || 145;
  const [filter, setFilter] = useState<'all' | 'done' | 'pending'>('all');
  const [q, setQ] = useState('');

  const doneList = campaigns.filter((c) => c.billStatus === 'done');
  const pendingList = campaigns.filter((c) => c.billStatus !== 'done');
  const doneUsd = doneList.reduce((s, c) => s + (c.spendUsd || 0), 0);
  const pendingUsd = pendingList.reduce((s, c) => s + (c.spendUsd || 0), 0);

  const filtered = useMemo(() => {
    const query = q.trim().toLowerCase();
    return campaigns.filter((c) => {
      if (filter === 'done' && c.billStatus !== 'done') return false;
      if (filter === 'pending' && c.billStatus === 'done') return false;
      if (!query) return true;
      return (
        c.name.toLowerCase().includes(query) ||
        (c.mobileNo || '').toLowerCase().includes(query) ||
        (c.teamLeader || '').toLowerCase().includes(query)
      );
    });
  }, [campaigns, filter, q]);

  return (
    <div className="gsh-page-enter space-y-5">
      <div>
        <h2 className="text-2xl font-semibold tracking-tight">
          {bn ? 'বিল স্ট্যাটাস' : 'Bill Status'}
        </h2>
        <p className="mt-1 text-sm text-[#5B6F67] dark:text-[#9EB3AA]">
          {bn
            ? 'টিক বক্সে ক্লিক করলেই শুধুমাত্র সম্পন্ন বিলের পাশে "Bill Done" দেখাবে।'
            : 'Check the box to mark complete — "Bill Done" text only appears on completed bills.'}
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="rounded-2xl bg-[#16804A]/10 border border-[#16804A]/20 p-4">
          <div className="text-xs font-medium text-[#103D2B] dark:text-emerald-200 flex items-center gap-1.5">
            <CheckCircle2 className="h-4 w-4 text-[#16804A]" />
            {bn ? 'Bill Done সংখ্যা ও মোট' : 'Bill Done Count & Total'}
          </div>
          <div className="mt-1 text-2xl font-bold tabular-nums text-[#16804A] dark:text-emerald-300">
            {toLocaleDigits(doneList.length, language)} ✓ · {fmtCurrency(doneUsd, rate, currencyView, language)}
          </div>
        </div>
        <div className="rounded-2xl bg-[#D92332]/8 border border-[#D92332]/15 p-4">
          <div className="text-xs font-medium text-[#D92332] dark:text-rose-200 flex items-center gap-1.5">
            <Clock className="h-4 w-4" />
            {bn ? 'বাকি / পেন্ডিং' : 'Pending Count & Total'}
          </div>
          <div className="mt-1 text-2xl font-bold tabular-nums text-[#D92332] dark:text-rose-300">
            {toLocaleDigits(pendingList.length, language)} · {fmtCurrency(pendingUsd, rate, currencyView, language)}
          </div>
        </div>
        <div className="rounded-2xl bg-white dark:bg-[#121E19] border border-[#172B24]/8 dark:border-[#23372F] p-4">
          <div className="text-xs font-medium text-[#6B7F77]">{bn ? 'মোট বিল (সকল ক্যাম্পেইন)' : 'Total All Bills'}</div>
          <div className="mt-1 text-2xl font-bold tabular-nums">
            {fmtCurrency(doneUsd + pendingUsd, rate, currencyView, language)}
          </div>
        </div>
      </div>

      <div className="rounded-3xl bg-white dark:bg-[#121E19] border border-[#172B24]/8 dark:border-[#23372F] overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-[#172B24]/8 dark:border-[#23372F] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5">
            {([
              ['all', `${bn ? 'সব' : 'All'} (${toLocaleDigits(campaigns.length, language)})`],
              ['done', `✓ Bill Done (${toLocaleDigits(doneList.length, language)})`],
              ['pending', `${bn ? 'পেন্ডিং' : 'Pending'} (${toLocaleDigits(pendingList.length, language)})`],
            ] as const).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setFilter(id)}
                className={`h-9 px-3.5 rounded-xl text-xs font-semibold cursor-pointer ${
                  filter === id
                    ? 'bg-[#103D2B] text-white dark:bg-[#16804A]'
                    : 'bg-[#F5F7F6] dark:bg-[#1B2B24] text-[#4A5E56] dark:text-[#B6C7BF]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="relative w-full sm:w-64">
            <Search className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-[#6B7F77]" />
            <input
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={bn ? 'খুঁজুন...' : 'Search client or leader...'}
              className="w-full h-10 pl-9 pr-3 rounded-xl bg-[#F5F7F6] dark:bg-[#1B2B24] text-xs outline-none border border-transparent focus:border-[#16804A]"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs sm:text-sm">
            <thead>
              <tr className="border-b border-[#172B24]/8 dark:border-[#23372F] text-[12px] font-semibold text-[#5B6F67] dark:text-[#9EB3AA]">
                <th className="py-3 px-4">#</th>
                <th className="py-3 px-4">{bn ? 'ক্লায়েন্ট' : 'Client'}</th>
                <th className="py-3 px-3">{bn ? 'ধরন' : 'Type'}</th>
                <th className="py-3 px-3">{bn ? 'টিম লিডার' : 'Team Leader'}</th>
                <th className="py-3 px-3">{bn ? 'তারিখ' : 'Dates'}</th>
                <th className="py-3 px-3 text-right">{bn ? 'ডলার ($)' : 'Spend ($)'}</th>
                <th className="py-3 px-3 text-right">{bn ? 'টাকা (৳)' : 'Bill (৳)'}</th>
                <th className="py-3 px-4 text-center">{bn ? 'বিল অবস্থা' : 'Status'}</th>
                <th className="py-3 px-4 text-right">{bn ? 'রসিদ' : 'Receipt'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#172B24]/6 dark:divide-[#23372F]">
              {filtered.map((c, idx) => {
                const isDone = c.billStatus === 'done';
                return (
                  <tr key={c.id} className={isDone ? 'bg-[#16804A]/[0.08]' : 'hover:bg-[#F5F7F6] dark:hover:bg-[#1B2B24]/60'}>
                    <td className="py-3 px-4 tabular-nums text-[#6B7F77]">{toLocaleDigits(idx + 1, language)}</td>
                    <td className="py-3 px-4">
                      <div className="font-semibold">{bn ? c.nameBn : c.name}</div>
                      <div className="text-[11px] text-[#6B7F77]">{c.boostNo} · {c.mobileNo || '—'}</div>
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">{localizeCampaignType(c.campaignType, language)}</td>
                    <td className="py-3 px-3 whitespace-nowrap">{c.teamLeader || '—'}</td>
                    <td className="py-3 px-3 whitespace-nowrap tabular-nums text-xs">
                      {formatDateShort(c.startDate, language)}
                    </td>
                    <td className="py-3 px-3 text-right tabular-nums font-medium">{formatUsd(c.spendUsd || 0, language, false, true)}</td>
                    <td className="py-3 px-3 text-right tabular-nums font-semibold">{formatBdt((c.spendUsd || 0) * rate, language, false, true)}</td>
                    <td className="py-3 px-4 text-center whitespace-nowrap">
                      {isAdmin ? (
                        <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={isDone}
                            onChange={(e) => onToggleBillStatus(c, e.target.checked)}
                            aria-label={`${c.name} bill checkbox`}
                            className="h-4.5 w-4.5 accent-[#16804A] cursor-pointer"
                          />
                          {isDone ? (
                            <span className="inline-flex items-center px-2.5 py-0.5 rounded-md bg-[#16804A]/15 text-[#103D2B] dark:text-emerald-300 text-[11px] font-bold">
                              ✓ Bill Done
                            </span>
                          ) : (
                            <span className="text-[11px] font-medium text-[#B57B0E] dark:text-amber-300">
                              {bn ? 'পেন্ডিং' : 'Pending'}
                            </span>
                          )}
                        </label>
                      ) : isDone ? (
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-md bg-[#16804A]/15 text-[#103D2B] dark:text-emerald-300 text-[11px] font-bold">
                          ✓ Bill Done
                        </span>
                      ) : (
                        <span className="text-[11px] font-medium text-[#B57B0E] dark:text-amber-300">
                          {bn ? 'পেন্ডিং' : 'Pending'}
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        {onOpenBillMessage && (
                          <button
                            type="button"
                            onClick={() => onOpenBillMessage(c)}
                            title={bn ? 'বিল মেসেজ (বাংলা / English)' : 'Bill Message (Bangla / English)'}
                            className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg bg-[#103D2B]/8 hover:bg-[#103D2B]/15 dark:bg-[#16804A]/20 text-[#103D2B] dark:text-emerald-300 text-[11px] font-semibold cursor-pointer"
                          >
                            <MessageSquare className="h-3.5 w-3.5" />
                            {bn ? 'মেসেজ' : 'Msg'}
                          </button>
                        )}
                        {isDone && onOpenReceipt && (
                          <button
                            type="button"
                            onClick={() => onOpenReceipt(c)}
                            className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg bg-[#103D2B] text-white dark:bg-[#16804A] hover:bg-[#0B2A1E] text-[11px] font-semibold cursor-pointer"
                          >
                            <Receipt className="h-3.5 w-3.5" />
                            {bn ? 'রসিদ' : 'Receipt'}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

// =========================================================================
// 3. BILL DONE SUMMARY SEGMENT
// =========================================================================
export function BillDoneSummaryView({
  campaigns,
  payments,
  teamLeaders,
  appointments,
  settings,
  language,
  currencyView,
  isAdmin,
  onNotify,
  onOpenReceipt,
}: {
  campaigns: Campaign[];
  payments: Payment[];
  teamLeaders: TeamLeader[];
  appointments: Appointment[];
  settings: FinancialSettings;
  language: Language;
  currencyView: CurrencyView;
  isAdmin: boolean;
  onNotify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
  onOpenReceipt?: (c: Campaign) => void;
}) {
  const bn = language === 'bn';
  const rate = settings.usdToBdtRate || 145;
  const doneList = useMemo(() => campaigns.filter((c) => c.billStatus === 'done'), [campaigns]);
  const doneUsd = doneList.reduce((s, c) => s + (c.spendUsd || 0), 0);

  const byType = useMemo(() => {
    return (['new', 'old', 'other'] as const).map((type) => {
      const group = doneList.filter((c) => c.campaignType === type);
      const usd = group.reduce((s, c) => s + (c.spendUsd || 0), 0);
      return { type, count: group.length, usd };
    });
  }, [doneList]);

  const byLeader = useMemo(() => {
    const map = new Map<string, { leader: string; count: number; usd: number }>();
    for (const c of doneList) {
      const key = (c.teamLeader || 'Unassigned').trim();
      const cur = map.get(key) || { leader: key, count: 0, usd: 0 };
      cur.count += 1;
      cur.usd += c.spendUsd || 0;
      map.set(key, cur);
    }
    return Array.from(map.values()).sort((a, b) => b.usd - a.usd);
  }, [doneList]);

  return (
    <div className="gsh-page-enter space-y-5">
      <div>
        <h2 className="text-2xl font-semibold tracking-tight">
          {bn ? 'বিল ডান সারসংক্ষেপ' : 'Bill Done Summary'}
        </h2>
        <p className="mt-1 text-sm text-[#5B6F67] dark:text-[#9EB3AA]">
          {bn
            ? 'সম্পন্ন হওয়া সকল বিলের তালিকা, ধরন ও টিম-ভিত্তিক হিসাব এবং তাৎক্ষণিক ডাউনলোড।'
            : 'Complete breakdown of all Bill Done campaigns by category, leader, and multi-format export.'}
        </p>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-2xl bg-[#16804A] text-white p-4">
          <div className="text-[11px] opacity-85">{bn ? 'মোট Bill Done' : 'Total Bill Done'}</div>
          <div className="mt-1 text-2xl font-bold tabular-nums">{toLocaleDigits(doneList.length, language)} ✓</div>
        </div>
        <div className="rounded-2xl bg-white dark:bg-[#121E19] border border-[#172B24]/8 dark:border-[#23372F] p-4">
          <div className="text-[11px] text-[#6B7F77]">{bn ? 'মোট ডলার ($)' : 'Done Amount ($)'}</div>
          <div className="mt-1 text-2xl font-bold tabular-nums text-[#16804A] dark:text-emerald-300">
            {formatUsd(doneUsd, language, false, true)}
          </div>
        </div>
        <div className="rounded-2xl bg-white dark:bg-[#121E19] border border-[#172B24]/8 dark:border-[#23372F] p-4">
          <div className="text-[11px] text-[#6B7F77]">{bn ? 'মোট টাকা (৳)' : 'Done Amount (৳)'}</div>
          <div className="mt-1 text-2xl font-bold tabular-nums text-[#103D2B] dark:text-emerald-200">
            {formatBdt(doneUsd * rate, language, false, true)}
          </div>
        </div>
        <div className="rounded-2xl bg-white dark:bg-[#121E19] border border-[#172B24]/8 dark:border-[#23372F] p-4">
          <div className="text-[11px] text-[#6B7F77]">{bn ? 'সম্পন্নের হার' : 'Completion Rate'}</div>
          <div className="mt-1 text-2xl font-bold tabular-nums">
            {toLocaleDigits(campaigns.length ? Math.round((doneList.length / campaigns.length) * 100) : 0, language)}%
          </div>
        </div>
      </div>

      <section className="rounded-3xl bg-white dark:bg-[#121E19] border border-[#172B24]/8 dark:border-[#23372F] p-5 space-y-3">
        <h3 className="text-sm font-semibold">{bn ? 'সব ফরম্যাটে এক্সপোর্ট / ডাউনলোড' : 'Export in Any Format'}</h3>
        <ExportBar
          campaigns={campaigns}
          payments={payments}
          teamLeaders={teamLeaders}
          appointments={appointments}
          settings={settings}
          language={language}
          isAdmin={isAdmin}
          onNotify={onNotify}
        />
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="rounded-3xl bg-white dark:bg-[#121E19] border border-[#172B24]/8 dark:border-[#23372F] overflow-hidden">
          <div className="px-5 py-4 border-b border-[#172B24]/8 dark:border-[#23372F] font-semibold text-sm">
            {bn ? 'নতুন / পুরাতন / অন্যান্য (Bill Done)' : 'New / Old / Other (Bill Done)'}
          </div>
          <table className="w-full text-sm">
            <tbody className="divide-y divide-[#172B24]/6 dark:divide-[#23372F]">
              {byType.map((r) => (
                <tr key={r.type}>
                  <td className="py-3.5 px-5 font-semibold">{localizeCampaignType(r.type, language)}</td>
                  <td className="py-3.5 px-4 text-right tabular-nums">{toLocaleDigits(r.count, language)} ✓</td>
                  <td className="py-3.5 px-5 text-right tabular-nums font-bold text-[#16804A] dark:text-emerald-300">
                    {fmtCurrency(r.usd, rate, currencyView, language)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="rounded-3xl bg-white dark:bg-[#121E19] border border-[#172B24]/8 dark:border-[#23372F] overflow-hidden">
          <div className="px-5 py-4 border-b border-[#172B24]/8 dark:border-[#23372F] font-semibold text-sm">
            {bn ? 'টিম লিডার অনুযায়ী Bill Done' : 'Team-Wise Bill Done'}
          </div>
          <table className="w-full text-sm">
            <tbody className="divide-y divide-[#172B24]/6 dark:divide-[#23372F]">
              {byLeader.length === 0 ? (
                <tr><td className="py-6 text-center text-[#6B7F77]">{bn ? 'কোনো Bill Done নেই' : 'No Bill Done records yet'}</td></tr>
              ) : (
                byLeader.map((r) => (
                  <tr key={r.leader}>
                    <td className="py-3 px-5 font-semibold">{r.leader}</td>
                    <td className="py-3 px-3 text-right tabular-nums">{toLocaleDigits(r.count, language)} ✓</td>
                    <td className="py-3 px-5 text-right tabular-nums font-bold text-[#16804A] dark:text-emerald-300">
                      {fmtCurrency(r.usd, rate, currencyView, language)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="rounded-3xl bg-white dark:bg-[#121E19] border border-[#172B24]/8 dark:border-[#23372F] overflow-hidden">
        <div className="px-5 py-4 border-b border-[#172B24]/8 dark:border-[#23372F] font-semibold text-sm">
          {bn ? 'সম্পন্ন হওয়া বিলের সম্পূর্ণ তালিকা' : 'All Completed (Bill Done) Campaigns'}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs sm:text-sm text-left">
            <thead>
              <tr className="border-b border-[#172B24]/8 dark:border-[#23372F] text-[12px] text-[#5B6F67]">
                <th className="py-3 px-4">#</th>
                <th className="py-3 px-4">{bn ? 'নাম' : 'Campaign'}</th>
                <th className="py-3 px-3">{bn ? 'টিম লিডার' : 'Leader'}</th>
                <th className="py-3 px-3">{bn ? 'অবস্থা' : 'Badge'}</th>
                <th className="py-3 px-4 text-right">{bn ? 'ডলার ($)' : 'USD'}</th>
                <th className="py-3 px-4 text-right">{bn ? 'টাকা (৳)' : 'BDT'}</th>
                <th className="py-3 px-4 text-right">{bn ? 'রসিদ' : 'Receipt'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#172B24]/6 dark:divide-[#23372F]">
              {doneList.map((c, idx) => (
                <tr key={c.id} className="bg-[#16804A]/[0.05]">
                  <td className="py-3 px-4 tabular-nums">{toLocaleDigits(idx + 1, language)}</td>
                  <td className="py-3 px-4 font-semibold">{bn ? c.nameBn : c.name}</td>
                  <td className="py-3 px-3">{c.teamLeader || '—'}</td>
                  <td className="py-3 px-3">
                    <span className="inline-flex px-2 py-0.5 rounded-md bg-[#16804A]/15 text-[#103D2B] dark:text-emerald-300 text-[11px] font-bold">
                      ✓ Bill Done
                    </span>
                  </td>
                  <td className="py-3 px-4 text-right tabular-nums">{formatUsd(c.spendUsd || 0, language, false, true)}</td>
                  <td className="py-3 px-4 text-right tabular-nums font-semibold">{formatBdt((c.spendUsd || 0) * rate, language, false, true)}</td>
                  <td className="py-3 px-4 text-right whitespace-nowrap">
                    {onOpenReceipt && (
                      <button
                        type="button"
                        onClick={() => onOpenReceipt(c)}
                        className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-[#103D2B] text-white dark:bg-[#16804A] hover:bg-[#0B2A1E] text-[11px] font-semibold cursor-pointer"
                      >
                        <Receipt className="h-3.5 w-3.5" />
                        {bn ? 'রসিদ ডাউনলোড' : 'Receipt'}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

// =========================================================================
// 4. SMS / LEADS DIRECTORY
// =========================================================================
export function SmsLeadsDirectoryView({
  campaigns,
  settings,
  language,
  currencyView,
}: {
  campaigns: Campaign[];
  settings: FinancialSettings;
  language: Language;
  currencyView: CurrencyView;
}) {
  const bn = language === 'bn';
  const rate = settings.usdToBdtRate || 145;
  const [q, setQ] = useState('');

  const sorted = useMemo(() => {
    const query = q.trim().toLowerCase();
    return [...campaigns]
      .filter((c) => {
        if (!query) return true;
        return (
          c.name.toLowerCase().includes(query) ||
          (c.adType || '').toLowerCase().includes(query) ||
          (c.teamLeader || '').toLowerCase().includes(query)
        );
      })
      .sort((a, b) => (b.smsLeads || b.leads || 0) - (a.smsLeads || a.leads || 0));
  }, [campaigns, q]);

  const totalLeads = sorted.reduce((s, c) => s + (c.smsLeads || c.leads || 0), 0);
  const totalSpend = sorted.reduce((s, c) => s + (c.spendUsd || 0), 0);

  return (
    <div className="gsh-page-enter space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight flex items-center gap-2">
            <MessageSquare className="h-6 w-6 text-[#16804A]" />
            {bn ? 'SMS / লিডস রিপোর্ট' : 'SMS / Leads Leaderboard'}
          </h2>
          <p className="mt-1 text-sm text-[#5B6F67] dark:text-[#9EB3AA]">
            {bn
              ? 'কে কয়টি SMS / লিড পেল, কার কী ধরনের অ্যাড চলছে এবং প্রতি লিডের খরচ।'
              : 'Track who received the most SMS/Leads, ad objectives, raw results, and cost per lead.'}
          </p>
        </div>
        <div className="relative w-full sm:w-64">
          <Search className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-[#6B7F77]" />
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={bn ? 'ক্লায়েন্ট বা অ্যাড ধরন খুঁজুন...' : 'Search client or ad type...'}
            className="w-full h-10 pl-9 pr-3 rounded-xl bg-white dark:bg-[#121E19] border border-[#172B24]/10 dark:border-[#23372F] text-xs outline-none focus:border-[#16804A]"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="rounded-2xl bg-white dark:bg-[#121E19] border border-[#172B24]/8 dark:border-[#23372F] p-4">
          <div className="text-xs text-[#6B7F77]">{bn ? 'মোট SMS / লিডস' : 'Total SMS / Leads'}</div>
          <div className="mt-1 text-2xl font-bold tabular-nums text-[#16804A] dark:text-emerald-300">
            {toLocaleDigits(totalLeads, language)}
          </div>
        </div>
        <div className="rounded-2xl bg-white dark:bg-[#121E19] border border-[#172B24]/8 dark:border-[#23372F] p-4">
          <div className="text-xs text-[#6B7F77]">{bn ? 'মোট খরচ' : 'Total Spend'}</div>
          <div className="mt-1 text-2xl font-bold tabular-nums">
            {fmtCurrency(totalSpend, rate, currencyView, language)}
          </div>
        </div>
        <div className="rounded-2xl bg-white dark:bg-[#121E19] border border-[#172B24]/8 dark:border-[#23372F] p-4">
          <div className="text-xs text-[#6B7F77]">{bn ? 'গড় খরচ / লিড' : 'Avg Cost / Lead'}</div>
          <div className="mt-1 text-2xl font-bold tabular-nums">
            {totalLeads > 0 ? fmtCurrency(totalSpend / totalLeads, rate, currencyView, language) : '—'}
          </div>
        </div>
      </div>

      <div className="rounded-3xl bg-white dark:bg-[#121E19] border border-[#172B24]/8 dark:border-[#23372F] overflow-x-auto">
        <table className="w-full text-xs sm:text-sm text-left">
          <thead>
            <tr className="border-b border-[#172B24]/8 dark:border-[#23372F] text-[12px] text-[#5B6F67]">
              <th className="py-3 px-4">{bn ? 'র‍্যাংক' : 'Rank'}</th>
              <th className="py-3 px-4">{bn ? 'ক্লায়েন্ট' : 'Campaign'}</th>
              <th className="py-3 px-3">{bn ? 'টিম লিডার' : 'Leader'}</th>
              <th className="py-3 px-3">{bn ? 'অ্যাড ধরন' : 'Ad Type'}</th>
              <th className="py-3 px-3 text-right">SMS / Leads</th>
              <th className="py-3 px-3">{bn ? 'ফলাফল' : 'Results Raw'}</th>
              <th className="py-3 px-3 text-right">{bn ? 'খরচ' : 'Spend'}</th>
              <th className="py-3 px-4 text-right">{bn ? 'খরচ / লিড' : 'Cost / Lead'}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#172B24]/6 dark:divide-[#23372F]">
            {sorted.map((c, idx) => {
              const leads = c.smsLeads || c.leads || 0;
              return (
                <tr key={c.id} className="hover:bg-[#F5F7F6] dark:hover:bg-[#1B2B24]/60">
                  <td className="py-3 px-4 tabular-nums font-bold text-[#103D2B] dark:text-emerald-300">
                    #{toLocaleDigits(idx + 1, language)}
                  </td>
                  <td className="py-3 px-4 font-semibold">{bn ? c.nameBn : c.name}</td>
                  <td className="py-3 px-3 whitespace-nowrap">{c.teamLeader || '—'}</td>
                  <td className="py-3 px-3 whitespace-nowrap text-xs">{c.adType || 'SMS / Messages'}</td>
                  <td className="py-3 px-3 text-right tabular-nums font-bold text-[#16804A] dark:text-emerald-300">
                    {toLocaleDigits(leads, language)}
                  </td>
                  <td className="py-3 px-3 text-xs text-[#5B6F67]">{c.resultsRaw || '—'}</td>
                  <td className="py-3 px-3 text-right tabular-nums">
                    {fmtCurrency(c.spendUsd || 0, rate, currencyView, language)}
                  </td>
                  <td className="py-3 px-4 text-right tabular-nums">
                    {leads > 0 ? fmtCurrency((c.spendUsd || 0) / leads, rate, currencyView, language) : '—'}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// =========================================================================
// 5. CONTACT INFO DIRECTORY (1-TAP CALL / SMS / WHATSAPP / EMAIL / FB)
// =========================================================================
export function ContactInfoDirectoryView({
  campaigns,
  teamLeaders,
  language,
}: {
  campaigns: Campaign[];
  teamLeaders: TeamLeader[];
  language: Language;
}) {
  const bn = language === 'bn';
  const [tab, setTab] = useState<'clients' | 'leaders'>('clients');
  const [q, setQ] = useState('');

  const items = useMemo(() => {
    const query = q.trim().toLowerCase();
    const list =
      tab === 'leaders'
        ? teamLeaders.map((l) => ({
            id: l.id,
            name: bn && l.nameBn ? l.nameBn : l.name,
            sub: `${l.designation || 'Team Leader'} · ${l.region || ''}`,
            phone: l.phone,
            email: l.email,
            fb: l.facebookId || '',
            post: '',
            avatarUrl: l.avatarUrl || '',
          }))
        : campaigns.map((c) => ({
            id: c.id,
            name: bn ? c.nameBn : c.name,
            sub: `${c.teamLeader || '—'} · ${c.boostNo}`,
            phone: c.mobileNo,
            email: c.email || '',
            fb: c.facebookPageLink || '',
            post: c.boostPostLink || '',
            avatarUrl: '',
          }));
    return list.filter((it) => {
      if (!query) return true;
      return (
        it.name.toLowerCase().includes(query) ||
        (it.phone || '').toLowerCase().includes(query) ||
        (it.email || '').toLowerCase().includes(query) ||
        it.sub.toLowerCase().includes(query)
      );
    });
  }, [tab, campaigns, teamLeaders, q, bn]);

  return (
    <div className="gsh-page-enter space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight">
            {bn ? 'যোগাযোগের তথ্য (Contact Info)' : 'Contact Info Directory'}
          </h2>
          <p className="mt-1 text-sm text-[#5B6F67] dark:text-[#9EB3AA]">
            {bn
              ? 'এক ক্লিকে সরাসরি কল, SMS, WhatsApp, ইমেইল, ফেসবুক বা বুস্ট পোস্ট লিংক খুলুন।'
              : '1-tap Call, SMS, WhatsApp, Email, Facebook Profile, or Boost Post Link.'}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="inline-flex p-1 rounded-xl bg-white dark:bg-[#121E19] border border-[#172B24]/10 dark:border-[#23372F]">
            <button
              type="button"
              onClick={() => setTab('clients')}
              className={`h-8 px-3 rounded-lg text-xs font-semibold cursor-pointer ${
                tab === 'clients' ? 'bg-[#103D2B] text-white dark:bg-[#16804A]' : 'text-[#5B6F67]'
              }`}
            >
              {bn ? 'ক্লায়েন্ট' : 'Clients'} ({toLocaleDigits(campaigns.length, language)})
            </button>
            <button
              type="button"
              onClick={() => setTab('leaders')}
              className={`h-8 px-3 rounded-lg text-xs font-semibold cursor-pointer ${
                tab === 'leaders' ? 'bg-[#103D2B] text-white dark:bg-[#16804A]' : 'text-[#5B6F67]'
              }`}
            >
              {bn ? 'টিম লিডার' : 'Team Leaders'} ({toLocaleDigits(teamLeaders.length, language)})
            </button>
          </div>
        </div>
      </div>

      <div className="relative max-w-md">
        <Search className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-[#6B7F77]" />
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={bn ? 'নাম, ফোন বা ইমেইল খুঁজুন...' : 'Search name, phone, email...'}
          className="w-full h-11 pl-10 pr-4 rounded-xl bg-white dark:bg-[#121E19] border border-[#172B24]/10 dark:border-[#23372F] text-sm outline-none focus:border-[#16804A]"
        />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {items.map((it) => {
          const telHref = safeTelUrl(it.phone);
          const smsHref = safeSmsUrl(it.phone);
          const waHref = safeWhatsAppUrl(it.phone);
          const mailHref = safeMailtoUrl(it.email);
          const fbHref = safeFacebookUrl(it.fb);
          const postHref = safeExternalUrl(it.post);

          const avatarSrc = safeInternalUploadUrl(it.avatarUrl);
          const initials = it.name
            .split(/\s+/)
            .slice(0, 2)
            .map((w) => w[0] || '')
            .join('')
            .toUpperCase();

          return (
            <div key={it.id} className="rounded-2xl bg-white dark:bg-[#121E19] border border-[#172B24]/8 dark:border-[#23372F] p-4 space-y-3">
              <div className="flex items-center gap-3">
                {tab === 'leaders' && (
                  <div className="h-11 w-11 rounded-xl overflow-hidden bg-[#103D2B]/10 dark:bg-[#16804A]/20 flex items-center justify-center shrink-0 text-xs font-bold text-[#103D2B] dark:text-emerald-300">
                    {avatarSrc ? (
                      <img src={avatarSrc} alt={it.name} className="h-full w-full object-cover" />
                    ) : (
                      <span>{initials || 'TL'}</span>
                    )}
                  </div>
                )}
                <div className="min-w-0">
                  <div className="font-semibold text-sm truncate">{it.name}</div>
                  <div className="text-xs text-[#6B7F77] mt-0.5 truncate">{it.sub}</div>
                </div>
              </div>
              <div className="space-y-1 text-xs text-[#395047] dark:text-[#C5D5CE]">
                {it.phone && <div>{it.phone}</div>}
                {it.email && <div className="truncate">{it.email}</div>}
              </div>
              <div className="flex flex-wrap gap-1.5 pt-1">
                {telHref && (
                  <a href={telHref} className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg bg-[#16804A]/12 text-[#103D2B] dark:text-emerald-300 text-[11px] font-semibold">
                    <Phone className="h-3.5 w-3.5" /> Call
                  </a>
                )}
                {smsHref && (
                  <a href={smsHref} className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg bg-[#0284C7]/12 text-[#0369A1] dark:text-sky-300 text-[11px] font-semibold">
                    <MessageSquare className="h-3.5 w-3.5" /> SMS
                  </a>
                )}
                {waHref && (
                  <a href={waHref} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg bg-[#25D366]/15 text-[#128C7E] dark:text-emerald-300 text-[11px] font-semibold">
                    WhatsApp
                  </a>
                )}
                {mailHref && (
                  <a href={mailHref} className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg bg-[#D99A22]/15 text-[#8F6412] dark:text-amber-300 text-[11px] font-semibold">
                    <Mail className="h-3.5 w-3.5" /> Email
                  </a>
                )}
                {fbHref && (
                  <a href={fbHref} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg bg-[#1877F2]/12 text-[#1877F2] dark:text-blue-300 text-[11px] font-semibold">
                    FB <ExternalLink className="h-3 w-3" />
                  </a>
                )}
                {postHref && (
                  <a href={postHref} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg bg-[#103D2B]/10 text-[#103D2B] dark:text-emerald-200 text-[11px] font-semibold">
                    Post <ExternalLink className="h-3 w-3" />
                  </a>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// =========================================================================
// 6. ADD MEMBER SEGMENT (UNIFIED CAMPAIGN / TEAM LEADER / LOGIN USER)
// =========================================================================
export function AddMemberView({
  language,
  isAdmin,
  onAddCampaign,
  onAddTeamLeader,
  onCreateUser,
  onNotify,
}: {
  language: Language;
  isAdmin: boolean;
  onAddCampaign: () => void;
  onAddTeamLeader: () => void;
  onCreateUser: (payload: { name: string; email: string; phone?: string; facebookId?: string; password: string; role: UserRole; department: string; avatarDataUrl?: string }) => Promise<void>;
  onNotify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}) {
  const bn = language === 'bn';
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [facebookId, setFacebookId] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<UserRole>('viewer');
  const [department, setDepartment] = useState('Operations');
  const [avatarDataUrl, setAvatarDataUrl] = useState('');
  const [compressingPhoto, setCompressingPhoto] = useState(false);
  const [saving, setSaving] = useState(false);

  const handlePhotoPick = async (file: File) => {
    setCompressingPhoto(true);
    try {
      const compressed = await compressImageFile(file, 480, 0.8);
      setAvatarDataUrl(compressed);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : bn ? 'ছবি লোড করা যায়নি।' : 'Could not load photo.', 'error');
    } finally {
      setCompressingPhoto(false);
    }
  };

  if (!isAdmin) {
    return (
      <div className="gsh-page-enter rounded-3xl bg-white dark:bg-[#121E19] border border-[#172B24]/8 dark:border-[#23372F] p-10 text-center max-w-lg mx-auto mt-6">
        <Lock className="h-8 w-8 mx-auto text-[#103D2B] dark:text-emerald-300" />
        <h2 className="mt-4 text-lg font-semibold">{bn ? 'শুধু অ্যাডমিন অ্যাক্সেস' : 'Administrator Access Only'}</h2>
        <p className="mt-2 text-sm text-[#5B6F67] dark:text-[#9EB3AA]">
          {bn ? 'নতুন সদস্য বা টিম লিডার যোগ করতে অ্যাডমিন হিসেবে লগ ইন করুন।' : 'Sign in as an Administrator to add members, team leaders, or user accounts.'}
        </p>
      </div>
    );
  }

  const submitUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onCreateUser({
        name,
        email,
        phone,
        facebookId,
        password,
        role,
        department,
        ...(avatarDataUrl ? { avatarDataUrl } : {}),
      });
      setName('');
      setEmail('');
      setPhone('');
      setFacebookId('');
      setPassword('');
      setRole('viewer');
      setAvatarDataUrl('');
      onNotify(bn ? 'নতুন মেম্বার অ্যাকাউন্ট তৈরি হয়েছে!' : 'New member account created!', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to add member', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="gsh-page-enter space-y-6">
      <div>
        <h2 className="text-2xl font-semibold tracking-tight flex items-center gap-2.5">
          <UserPlus className="h-6 w-6 text-[#16804A]" />
          {bn ? 'নতুন সদস্য যোগ করুন (Add Member)' : 'Add Member'}
        </h2>
        <p className="mt-1 text-sm text-[#5B6F67] dark:text-[#9EB3AA]">
          {bn
            ? 'একই জায়গা থেকে নতুন ক্লায়েন্ট ক্যাম্পেইন, টিম লিডার অথবা লগ-ইন অ্যাকাউন্ট (Admin / User) যোগ করুন।'
            : 'Add a Campaign Client, Team Leader, or Login User/Admin account from one place.'}
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <button
          type="button"
          onClick={onAddCampaign}
          className="text-left rounded-3xl bg-white dark:bg-[#121E19] border border-[#172B24]/8 dark:border-[#23372F] hover:border-[#16804A]/45 p-6 flex items-start gap-4 transition-colors cursor-pointer"
        >
          <div className="h-12 w-12 rounded-2xl bg-[#16804A]/12 text-[#16804A] flex items-center justify-center shrink-0">
            <Megaphone className="h-6 w-6" />
          </div>
          <div>
            <div className="text-base font-semibold">{bn ? 'নতুন ক্যাম্পেইন / ক্লায়েন্ট' : 'New Campaign / Client'}</div>
            <p className="mt-1 text-xs text-[#5B6F67] dark:text-[#9EB3AA]">
              {bn ? 'বুস্ট নম্বর, ডলার বাজেট, মোবাইল, ফেসবুক ও পোস্ট লিংকসহ যুক্ত করুন।' : 'Add boost number, budget, phone, Facebook ID, and post link.'}
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={onAddTeamLeader}
          className="text-left rounded-3xl bg-white dark:bg-[#121E19] border border-[#172B24]/8 dark:border-[#23372F] hover:border-[#16804A]/45 p-6 flex items-start gap-4 transition-colors cursor-pointer"
        >
          <div className="h-12 w-12 rounded-2xl bg-[#103D2B]/12 text-[#103D2B] dark:text-emerald-300 flex items-center justify-center shrink-0">
            <Users className="h-6 w-6" />
          </div>
          <div>
            <div className="text-base font-semibold">{bn ? 'নতুন টিম লিডার' : 'New Team Leader'}</div>
            <p className="mt-1 text-xs text-[#5B6F67] dark:text-[#9EB3AA]">
              {bn ? 'পদবি, এলাকা, মোবাইল, ইমেইল ও ফেসবুক আইডিসহ যুক্ত করুন।' : 'Add designation, region, mobile, email, and Facebook ID.'}
            </p>
          </div>
        </button>
      </div>

      <form onSubmit={submitUser} className="rounded-3xl bg-white dark:bg-[#121E19] border border-[#172B24]/8 dark:border-[#23372F] p-5 sm:p-6 space-y-4">
        <div className="flex items-center gap-2 pb-3 border-b border-[#172B24]/8 dark:border-[#23372F]">
          <ShieldCheck className="h-5 w-5 text-[#16804A]" />
          <h3 className="text-base font-semibold">
            {bn ? 'অ্যাপ লগ-ইন মেম্বার (Admin / Member) তৈরি করুন' : 'Create App Login Member (Admin / Member)'}
          </h3>
        </div>

        {/* Member Photo Picker (Camera / Gallery) */}
        <div className="flex flex-wrap items-center gap-4 p-3.5 rounded-2xl bg-[#F5F7F6] dark:bg-[#1B2B24]">
          <div className="h-14 w-14 rounded-2xl overflow-hidden bg-[#103D2B]/10 dark:bg-white/10 flex items-center justify-center shrink-0">
            {avatarDataUrl ? (
              <img src={avatarDataUrl} alt="Member preview" className="h-full w-full object-cover" />
            ) : (
              <Users className="h-6 w-6 text-[#103D2B] dark:text-emerald-300" />
            )}
          </div>
          <div className="space-y-1.5">
            <div className="text-xs font-semibold text-[#395047] dark:text-[#C5D5CE]">
              {bn ? 'মেম্বারের ছবি (ক্যামেরা বা গ্যালারি)' : 'Member Photo (Camera or Gallery)'}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <label className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-white dark:bg-[#121E19] border border-[#172B24]/15 dark:border-[#2B4339] text-[11px] font-semibold cursor-pointer">
                <Camera className="h-3.5 w-3.5 text-[#16804A]" />
                {bn ? 'ক্যামেরা' : 'Camera'}
                <input
                  type="file"
                  accept="image/*"
                  capture="user"
                  className="sr-only"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = '';
                    if (f) handlePhotoPick(f);
                  }}
                />
              </label>
              <label className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-white dark:bg-[#121E19] border border-[#172B24]/15 dark:border-[#2B4339] text-[11px] font-semibold cursor-pointer">
                <ImageIcon className="h-3.5 w-3.5 text-[#16804A]" />
                {bn ? 'গ্যালারি' : 'Gallery'}
                <input
                  type="file"
                  accept="image/*"
                  className="sr-only"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = '';
                    if (f) handlePhotoPick(f);
                  }}
                />
              </label>
              {avatarDataUrl && (
                <button
                  type="button"
                  onClick={() => setAvatarDataUrl('')}
                  className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg text-[#D92332] hover:bg-[#D92332]/10 text-[11px] font-semibold cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  {bn ? 'বাদ দিন' : 'Remove'}
                </button>
              )}
              {compressingPhoto && <Loader2 className="h-4 w-4 animate-spin text-[#16804A]" />}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <label className="block space-y-1 text-xs font-medium">
            <span>{bn ? 'পূর্ণ নাম' : 'Full Name'} *</span>
            <input required value={name} onChange={(e) => setName(e.target.value)} className="w-full h-11 px-3.5 rounded-xl bg-[#F5F7F6] dark:bg-[#1B2B24] text-sm outline-none border border-transparent focus:border-[#16804A]" />
          </label>
          <label className="block space-y-1 text-xs font-medium">
            <span>{bn ? 'ইমেইল' : 'Email'} *</span>
            <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className="w-full h-11 px-3.5 rounded-xl bg-[#F5F7F6] dark:bg-[#1B2B24] text-sm outline-none border border-transparent focus:border-[#16804A]" />
          </label>
          <label className="block space-y-1 text-xs font-medium">
            <span>{bn ? 'মোবাইল নম্বর' : 'Phone Number'}</span>
            <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="017XXXXXXXX" className="w-full h-11 px-3.5 rounded-xl bg-[#F5F7F6] dark:bg-[#1B2B24] text-sm outline-none border border-transparent focus:border-[#16804A]" />
          </label>
          <label className="block space-y-1 text-xs font-medium">
            <span>{bn ? 'ফেসবুক আইডি / লিংক' : 'Facebook ID / Link'}</span>
            <input value={facebookId} onChange={(e) => setFacebookId(e.target.value)} className="w-full h-11 px-3.5 rounded-xl bg-[#F5F7F6] dark:bg-[#1B2B24] text-sm outline-none border border-transparent focus:border-[#16804A]" />
          </label>
          <label className="block space-y-1 text-xs font-medium">
            <span>{bn ? 'পাসওয়ার্ড (কমপক্ষে ৮ অক্ষর)' : 'Password (min 8 chars)'} *</span>
            <input type="password" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} className="w-full h-11 px-3.5 rounded-xl bg-[#F5F7F6] dark:bg-[#1B2B24] text-sm outline-none border border-transparent focus:border-[#16804A]" />
          </label>
          <label className="block space-y-1 text-xs font-medium">
            <span>{bn ? 'ভূমিকা (Role)' : 'Account Role'}</span>
            <select value={role} onChange={(e) => setRole(e.target.value as UserRole)} className="w-full h-11 px-3.5 rounded-xl bg-[#F5F7F6] dark:bg-[#1B2B24] text-sm outline-none border border-transparent focus:border-[#16804A]">
              <option value="viewer">{bn ? 'Member (শুধু দেখবে)' : 'Member (Read-only)'}</option>
              <option value="admin">{bn ? 'Admin (পূর্ণ নিয়ন্ত্রণ)' : 'Admin (Full control)'}</option>
            </select>
          </label>
          <label className="block space-y-1 text-xs font-medium sm:col-span-2 lg:col-span-1">
            <span>{bn ? 'বিভাগ' : 'Department'}</span>
            <input value={department} onChange={(e) => setDepartment(e.target.value)} className="w-full h-11 px-3.5 rounded-xl bg-[#F5F7F6] dark:bg-[#1B2B24] text-sm outline-none border border-transparent focus:border-[#16804A]" />
          </label>
        </div>

        <div className="flex justify-end pt-2">
          <button
            type="submit"
            disabled={saving || compressingPhoto}
            className="inline-flex items-center gap-2 h-11 px-6 rounded-xl bg-[#103D2B] text-white hover:bg-[#0B2A1E] dark:bg-[#16804A] text-sm font-semibold cursor-pointer disabled:opacity-60"
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <UserPlus className="h-4 w-4" />}
            {bn ? 'মেম্বার তৈরি করুন' : 'Create Member'}
          </button>
        </div>
      </form>
    </div>
  );
}

// =========================================================================
// 7. LINK DATA FOR WHOLE APP UPDATE (MERGE / REPLACE + ALL-FORMAT EXPORT)
// =========================================================================
export function WholeAppSyncView({
  campaigns,
  payments,
  teamLeaders,
  appointments,
  settings,
  language,
  isAdmin,
  onApplied,
  onNotify,
}: {
  campaigns: Campaign[];
  payments: Payment[];
  teamLeaders: TeamLeader[];
  appointments: Appointment[];
  settings: FinancialSettings;
  language: Language;
  isAdmin: boolean;
  onApplied: () => Promise<void>;
  onNotify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}) {
  const bn = language === 'bn';
  const [inputMode, setInputMode] = useState<'file' | 'link' | 'text'>('file');
  const [selectedFile, setSelectedFile] = useState<{ name: string; mimeType: string; dataUrl: string } | null>(null);
  const [url, setUrl] = useState('');
  const [rawText, setRawText] = useState('');
  const [analyzing, setAnalyzing] = useState(false);
  const [applying, setApplying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<WholeAppAnalyzeResult | null>(null);
  const [updateMode, setUpdateMode] = useState<'merge' | 'replace'>('merge');
  const [confirmReplace, setConfirmReplace] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const handleFile = (file: File) => {
    setError(null);
    if (file.size > 6 * 1024 * 1024) {
      setError(bn ? 'ফাইলের আকার ৬ মেগাবাইটের কম হতে হবে।' : 'File must be smaller than 6 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setSelectedFile({
          name: file.name,
          mimeType: file.type || 'application/octet-stream',
          dataUrl: reader.result,
        });
      }
    };
    reader.readAsDataURL(file);
  };

  const handleAnalyze = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    setError(null);
    setAnalyzing(true);
    try {
      const payload: Record<string, unknown> = { mode: inputMode };
      if (inputMode === 'file') {
        if (!selectedFile) throw new Error(bn ? 'প্রথমে একটি ফাইল নির্বাচন করুন।' : 'Choose a file first.');
        payload.fileName = selectedFile.name;
        payload.mimeType = selectedFile.mimeType;
        payload.fileDataUrl = selectedFile.dataUrl;
      } else if (inputMode === 'link') {
        if (!url.trim()) throw new Error(bn ? 'একটি HTTPS লিংক দিন।' : 'Paste an HTTPS link.');
        payload.url = url.trim();
      } else {
        if (!rawText.trim()) throw new Error(bn ? 'ডাটা পেস্ট করুন।' : 'Paste table/CSV/JSON data.');
        payload.rawText = rawText.trim();
      }
      const res = await apiRequest<WholeAppAnalyzeResult>('/api/import/whole-app-analyze', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setResult(res);
      setConfirmReplace(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Analysis failed.');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleApply = async () => {
    if (!result || !isAdmin) return;
    if (updateMode === 'replace' && !confirmReplace) {
      setError(bn ? 'সম্পূর্ণ ডাটা প্রতিস্থাপন করতে নিশ্চিতকরণ বক্সে টিক দিন।' : 'Check the confirmation box to replace all data.');
      return;
    }
    setApplying(true);
    setError(null);
    try {
      const res = await apiRequest<{
        ok: boolean;
        importMode: 'merge' | 'replace';
        backupFilename?: string;
        counts: Record<string, number | boolean>;
      }>('/api/import/whole-app-apply', {
        method: 'POST',
        body: JSON.stringify({
          importMode: updateMode,
          confirmReplace: updateMode === 'replace' ? confirmReplace : false,
          campaigns: result.campaigns,
          payments: result.payments,
          teamLeaders: result.teamLeaders,
          appointments: result.appointments,
          settingsPatch: result.settingsPatch,
        }),
      });
      onNotify(
        bn
          ? `পুরো অ্যাপ সফলভাবে আপডেট হয়েছে (${res.importMode === 'merge' ? 'মার্জ' : 'সম্পূর্ণ নতুন'})!`
          : `Whole app updated (${res.importMode === 'merge' ? 'Merged' : 'Replaced'}) successfully!`,
        'success'
      );
      setResult(null);
      setSelectedFile(null);
      setUrl('');
      setRawText('');
      setConfirmReplace(false);
      await onApplied();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Apply failed.');
    } finally {
      setApplying(false);
    }
  };

  return (
    <div className="gsh-page-enter space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight flex items-center gap-2.5">
            <Layers className="h-6 w-6 text-[#16804A]" />
            {bn ? 'পুরো অ্যাপ আপডেট (Link Data for Whole App Update)' : 'Link Data for Whole App Update'}
          </h2>
          <p className="mt-1 text-sm text-[#5B6F67] dark:text-[#9EB3AA] max-w-3xl">
            {bn
              ? 'Excel, Google Sheet, CSV, PDF, Drive ব্যাকআপ (.json), Doc, Image বা লিংক দিলে পুরো ডাটা অটো অ্যানালাইসিস হবে — বিদ্যমান ডাটার সাথে আপডেট (Merge) অথবা নতুন করে প্রতিস্থাপন (Replace) করতে পারবেন।'
              : 'Upload or paste Excel, Google Sheet, CSV, PDF, Drive backup (.json), Doc, Image, or HTTPS link to auto-analyze and update the whole app — Merge with existing data or Replace cleanly (auto-backup included).'}
          </p>
        </div>
        <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#16804A]/10 text-[#103D2B] dark:text-emerald-300 text-xs font-semibold">
          <ShieldCheck className="h-4 w-4 text-[#16804A]" />
          {bn ? 'ম্যালওয়্যার ও SSRF সুরক্ষিত' : 'Security Verified'}
        </div>
      </div>

      {/* Real-Time Live Links (Auto + Manual Sync) */}
      <LiveLinksPanel
        language={language}
        isAdmin={isAdmin}
        onSynced={onApplied}
        onNotify={onNotify}
      />

      {/* Export Bar */}
      <section className="rounded-3xl bg-white dark:bg-[#121E19] border border-[#172B24]/8 dark:border-[#23372F] p-5 space-y-3">
        <div>
          <h3 className="text-sm font-semibold">
            {bn ? 'ডাটা এক্সপোর্ট / ডাউনলোড (সব ফরম্যাট)' : 'Export / Download Whole App Data'}
          </h3>
          <p className="text-xs text-[#6B7F77] mt-0.5">
            {bn
              ? 'PDF, Image (PNG), Excel, Google Sheet (CSV/TSV), Drive Backup (.json) অথবা শেয়ারযোগ্য লিংক তৈরি করুন।'
              : 'Download as PDF, PNG Image, Excel workbook, Google Sheet CSV/TSV, Drive JSON backup, or expiring Share Link.'}
          </p>
        </div>
        <ExportBar
          campaigns={campaigns}
          payments={payments}
          teamLeaders={teamLeaders}
          appointments={appointments}
          settings={settings}
          language={language}
          isAdmin={isAdmin}
          onNotify={onNotify}
        />
      </section>

      {!isAdmin ? (
        <div className="rounded-3xl bg-white dark:bg-[#121E19] border border-[#172B24]/8 dark:border-[#23372F] p-8 text-center">
          <Lock className="h-7 w-7 mx-auto text-[#103D2B] dark:text-emerald-300" />
          <p className="mt-3 text-sm font-semibold">
            {bn ? 'ডাটা ইমপোর্ট ও আপডেট শুধু অ্যাডমিন করতে পারবেন।' : 'Only Administrators can import and update whole-app data.'}
          </p>
        </div>
      ) : (
        <section className="rounded-3xl bg-white dark:bg-[#121E19] border border-[#172B24]/8 dark:border-[#23372F] p-5 sm:p-6 space-y-5">
          <div className="inline-flex p-1 rounded-2xl bg-[#F5F7F6] dark:bg-[#1B2B24] gap-1">
            {([
              ['file', bn ? 'ফাইল আপলোড' : 'Upload File', FileSpreadsheet],
              ['link', bn ? 'লিংক / Drive / Sheet' : 'Link / Drive / Sheet', Link2],
              ['text', bn ? 'পেস্ট করুন (CSV/JSON)' : 'Paste Data', FileText],
            ] as const).map(([id, label, Icon]) => (
              <button
                key={id}
                type="button"
                onClick={() => {
                  setInputMode(id);
                  setError(null);
                }}
                className={`inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl text-xs font-semibold cursor-pointer ${
                  inputMode === id ? 'bg-[#103D2B] text-white dark:bg-[#16804A]' : 'text-[#5B6F67] dark:text-[#9EB3AA]'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {label}
              </button>
            ))}
          </div>

          <form onSubmit={handleAnalyze} className="space-y-4">
            {inputMode === 'file' && (
              <div className="rounded-2xl border-2 border-dashed border-[#172B24]/15 dark:border-[#2B4339] bg-[#F5F7F6]/60 dark:bg-[#1B2B24]/40 p-7 text-center">
                <UploadCloud className="h-8 w-8 mx-auto text-[#16804A]" />
                <p className="mt-2 text-sm font-semibold">
                  {bn ? 'Excel, CSV, JSON ব্যাকআপ, PDF বা ছবি নির্বাচন করুন' : 'Drop or select Excel, CSV, Drive JSON, PDF, or Image'}
                </p>
                <div className="mt-4 flex flex-wrap justify-center gap-2.5">
                  <label className="inline-flex items-center gap-2 h-10 px-4 rounded-xl bg-[#103D2B] text-white dark:bg-[#16804A] text-xs font-semibold cursor-pointer">
                    <FileSpreadsheet className="h-4 w-4" />
                    {bn ? 'ফাইল বেছে নিন' : 'Choose File'}
                    <input
                      ref={fileRef}
                      type="file"
                      accept=".xlsx,.xls,.csv,.json,.pdf,.jpg,.jpeg,.png,.webp,.txt"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        e.target.value = '';
                        if (f) handleFile(f);
                      }}
                      className="sr-only"
                    />
                  </label>
                  <label className="inline-flex items-center gap-2 h-10 px-4 rounded-xl bg-white dark:bg-[#121E19] border border-[#172B24]/15 text-xs font-semibold cursor-pointer">
                    <Camera className="h-4 w-4 text-[#16804A]" />
                    {bn ? 'ক্যামেরা' : 'Camera'}
                    <input
                      type="file"
                      accept="image/*"
                      capture="environment"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        e.target.value = '';
                        if (f) handleFile(f);
                      }}
                      className="sr-only"
                    />
                  </label>
                </div>
                {selectedFile && (
                  <div className="mt-4 inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[#16804A]/12 text-[#103D2B] dark:text-emerald-300 text-xs font-semibold">
                    <CheckCircle2 className="h-4 w-4" />
                    <span>{selectedFile.name}</span>
                    <button type="button" onClick={() => setSelectedFile(null)} className="text-[#D92332] cursor-pointer">
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
              </div>
            )}

            {inputMode === 'link' && (
              <div className="space-y-2">
                <input
                  type="url"
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  placeholder="https://docs.google.com/spreadsheets/d/...  or  https://drive.google.com/file/d/..."
                  className="w-full h-12 px-4 rounded-xl bg-[#F5F7F6] dark:bg-[#1B2B24] text-sm outline-none border border-transparent focus:border-[#16804A]"
                />
                <p className="text-xs text-[#6B7F77]">
                  {bn
                    ? 'Google Sheet, Doc বা Drive ফাইল অবশ্যই "Anyone with the link can view" হিসেবে শেয়ার করা থাকতে হবে।'
                    : 'Google Sheets/Docs/Drive links must be shared as "Anyone with the link can view".'}
                </p>
              </div>
            )}

            {inputMode === 'text' && (
              <textarea
                rows={6}
                value={rawText}
                onChange={(e) => setRawText(e.target.value)}
                placeholder={bn ? 'Google Sheet/Excel টেবিল, CSV অথবা GSH JSON ব্যাকআপ এখানে পেস্ট করুন...' : 'Paste Google Sheet/Excel rows, CSV, or GSH JSON backup here...'}
                className="w-full p-4 rounded-xl bg-[#F5F7F6] dark:bg-[#1B2B24] text-xs font-mono outline-none border border-transparent focus:border-[#16804A]"
              />
            )}

            {error && (
              <div className="flex items-start gap-2 rounded-xl bg-[#D92332]/10 text-[#D92332] dark:text-rose-300 px-4 py-3 text-xs font-medium">
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={analyzing}
                className="inline-flex items-center gap-2 h-11 px-6 rounded-xl bg-[#103D2B] text-white hover:bg-[#0B2A1E] dark:bg-[#16804A] text-sm font-semibold cursor-pointer disabled:opacity-60"
              >
                {analyzing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                {analyzing ? (bn ? 'অ্যানালাইসিস হচ্ছে...' : 'Analyzing...') : (bn ? 'পুরো ডাটা অ্যানালাইসিস করুন' : 'Analyze Whole Dataset')}
              </button>
            </div>
          </form>

          {result && (
            <div className="pt-5 border-t border-[#172B24]/10 dark:border-[#23372F] space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-semibold text-[#16804A] dark:text-emerald-300">
                  <CheckCircle2 className="h-5 w-5" />
                  <span>{bn ? 'শনাক্তকৃত ডাটা সারাংশ' : 'Detected Dataset Preview'} — {result.sourceLabel}</span>
                </div>
                <span className="text-[11px] uppercase font-semibold px-2.5 py-1 rounded-full bg-[#16804A]/12 text-[#103D2B] dark:text-emerald-300">
                  {result.confidence}
                </span>
              </div>

              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                {[
                  { label: bn ? 'ক্যাম্পেইন' : 'Campaigns', d: result.diff.campaigns },
                  { label: bn ? 'পেমেন্ট' : 'Payments', d: result.diff.payments },
                  { label: bn ? 'টিম লিডার' : 'Team Leaders', d: result.diff.teamLeaders },
                  { label: bn ? 'অ্যাপয়েন্টমেন্ট' : 'Appointments', d: result.diff.appointments },
                ].map(({ label, d }) => (
                  <div key={label} className="rounded-2xl bg-[#F5F7F6] dark:bg-[#1B2B24] p-4">
                    <div className="text-xs font-semibold text-[#5B6F67]">{label}</div>
                    <div className="mt-1 text-xl font-bold tabular-nums">{toLocaleDigits(d.total, language)}</div>
                    <div className="mt-1 text-[11px] text-[#6B7F77] tabular-nums">
                      +{toLocaleDigits(d.newCount, language)} {bn ? 'নতুন' : 'new'} · ~{toLocaleDigits(d.updateCount, language)} {bn ? 'আপডেট' : 'update'}
                    </div>
                  </div>
                ))}
              </div>

              {/* Merge vs Replace Mode Selector */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setUpdateMode('merge');
                    setConfirmReplace(false);
                  }}
                  className={`text-left rounded-2xl border-2 p-4 cursor-pointer transition-colors ${
                    updateMode === 'merge'
                      ? 'border-[#16804A] bg-[#16804A]/8'
                      : 'border-[#172B24]/10 dark:border-[#23372F]'
                  }`}
                >
                  <div className="flex items-center gap-2 font-semibold text-sm">
                    <RefreshCw className="h-4 w-4 text-[#16804A]" />
                    {bn ? 'বিদ্যমান ডাটার সাথে আপডেট (Merge)' : 'Merge / Update Existing Data'}
                  </div>
                  <p className="mt-1 text-xs text-[#5B6F67] dark:text-[#9EB3AA]">
                    {bn
                      ? 'মিল থাকা রেকর্ড আপডেট হবে, নতুনগুলো যুক্ত হবে, বাকি সব নিরাপদ থাকবে।'
                      : 'Updates matched records, appends new rows, and preserves untouched records.'}
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => setUpdateMode('replace')}
                  className={`text-left rounded-2xl border-2 p-4 cursor-pointer transition-colors ${
                    updateMode === 'replace'
                      ? 'border-[#D92332] bg-[#D92332]/8'
                      : 'border-[#172B24]/10 dark:border-[#23372F]'
                  }`}
                >
                  <div className="flex items-center gap-2 font-semibold text-sm text-[#B41C29] dark:text-rose-300">
                    <AlertTriangle className="h-4 w-4" />
                    {bn ? 'পুরো ডাটা নতুন করে আপডেট (Replace)' : 'Replace Whole Data (Fresh Update)'}
                  </div>
                  <p className="mt-1 text-xs text-[#5B6F67] dark:text-[#9EB3AA]">
                    {bn
                      ? 'স্বয়ংক্রিয় ব্যাকআপ রেখে শনাক্তকৃত মডিউলগুলোর সব পুরনো ডাটা নতুন ডাটা দিয়ে বদলে যাবে।'
                      : 'Creates an automatic backup snapshot first, then replaces detected modules with new data.'}
                  </p>
                </button>
              </div>

              {updateMode === 'replace' && (
                <label className="flex items-start gap-2.5 rounded-xl bg-[#D92332]/8 border border-[#D92332]/20 p-3 text-xs font-medium text-[#B41C29] dark:text-rose-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={confirmReplace}
                    onChange={(e) => setConfirmReplace(e.target.checked)}
                    className="h-4 w-4 accent-[#D92332] mt-0.5 cursor-pointer"
                  />
                  <span>
                    {bn
                      ? 'আমি নিশ্চিত করছি যে অটো-ব্যাকআপ রেখে শনাক্তকৃত মডিউলগুলোর সম্পূর্ণ ডাটা নতুন ডাটা দিয়ে প্রতিস্থাপন করা হবে।'
                      : 'I confirm replacing the detected modules with the new dataset (a backup snapshot will be saved automatically).'}
                  </span>
                </label>
              )}

              <div className="flex flex-wrap justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setResult(null)}
                  className="h-11 px-5 rounded-xl bg-[#F5F7F6] dark:bg-[#1B2B24] text-xs font-semibold cursor-pointer"
                >
                  {bn ? 'বাতিল' : 'Cancel'}
                </button>
                <button
                  type="button"
                  disabled={applying || (updateMode === 'replace' && !confirmReplace)}
                  onClick={handleApply}
                  className={`inline-flex items-center gap-2 h-11 px-6 rounded-xl text-white text-sm font-semibold cursor-pointer disabled:opacity-50 ${
                    updateMode === 'replace' ? 'bg-[#D92332] hover:bg-[#B41C29]' : 'bg-[#16804A] hover:bg-[#103D2B]'
                  }`}
                >
                  {applying ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
                  {updateMode === 'replace'
                    ? bn ? 'সম্পূর্ণ ডাটা প্রতিস্থাপন করুন' : 'Replace Whole Data Now'
                    : bn ? 'মার্জ ও আপডেট করুন' : 'Apply Merge Update'}
                </button>
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
