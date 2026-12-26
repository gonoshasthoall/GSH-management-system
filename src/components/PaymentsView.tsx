import { useMemo, useState } from 'react';
import { Search, Plus, Edit3, Trash2, CheckCircle2, DollarSign, Image as ImageIcon } from 'lucide-react';
import type {
  CurrencyView,
  FinancialSettings,
  Language,
  MonthlyMetric,
  Payment,
  PaymentStatus,
  ThemeMode,
} from '../types/gsh';
import { getCopy, localizeMethod } from '../lib/i18n';
import {
  formatBdt,
  formatDateShort,
  formatMoney,
  formatNumber,
  formatUsd,
  toLocaleDigits,
} from '../lib/format';
import { safeInternalUploadUrl } from '../lib/imageUpload';
import { PaymentStatusText } from './StatusIndicator';
import { PhoneQuickActions } from './ContactActions';

interface PaymentsViewProps {
  payments: Payment[];
  settings: FinancialSettings;
  monthlyMetrics: MonthlyMetric[];
  language: Language;
  theme: ThemeMode;
  currencyView: CurrencyView;
  isAdmin: boolean;
  onAdd: () => void;
  onEdit: (payment: Payment) => void;
  onMarkPaid: (payment: Payment) => void;
  onDelete: (payment: Payment) => void;
  onViewReceipt: (url: string, title: string) => void;
}

export function PaymentsView({
  payments,
  settings,
  language,
  currencyView,
  isAdmin,
  onAdd,
  onEdit,
  onMarkPaid,
  onDelete,
  onViewReceipt,
}: PaymentsViewProps) {
  const t = getCopy(language);
  const fx = settings.usdToBdtRate;
  const isDollar = currencyView === 'usd';
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | PaymentStatus>('all');
  const [useLiveRate, setUseLiveRate] = useState(false);

  const effectiveRateFor = (p: Payment) => (useLiveRate ? fx : p.exchangeRate);

  const totals = useMemo(() => {
    const totalUsd = payments.reduce((s, p) => s + p.amountUsd, 0);
    const receivedUsd = payments.reduce((s, p) => s + p.paidUsd, 0);
    const dueUsd = Math.max(0, totalUsd - receivedUsd);
    const totalBdt = payments.reduce((s, p) => s + p.amountUsd * (useLiveRate ? fx : p.exchangeRate), 0);
    const receivedBdt = payments.reduce((s, p) => s + p.paidUsd * (useLiveRate ? fx : p.exchangeRate), 0);
    const dueBdt = Math.max(0, totalBdt - receivedBdt);
    return { totalUsd, receivedUsd, dueUsd, totalBdt, receivedBdt, dueBdt };
  }, [payments, useLiveRate, fx]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return payments.filter((p) => {
      if (statusFilter !== 'all' && p.status !== statusFilter) return false;
      if (!q) return true;
      return (
        p.invoiceNo.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        p.campaignName.toLowerCase().includes(q) ||
        p.mobileNo.toLowerCase().includes(q) ||
        p.boostNo.toLowerCase().includes(q) ||
        p.reference.toLowerCase().includes(q) ||
        p.notes.toLowerCase().includes(q)
      );
    });
  }, [payments, query, statusFilter]);

  return (
    <div className="gsh-page-enter space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight">{t.payments.title}</h2>
          <p className="mt-1 text-sm text-[#5B6F67] dark:text-[#9EB3AA]">{t.payments.subtitle}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          <label className="inline-flex items-center gap-2 h-10 px-3 rounded-xl bg-white dark:bg-[#121E19] border border-[#172B24]/10 dark:border-[#23372F] text-xs font-medium cursor-pointer">
            <input
              type="checkbox"
              checked={useLiveRate}
              onChange={(e) => setUseLiveRate(e.target.checked)}
              className="accent-[#16804A] h-3.5 w-3.5"
            />
            <span>{t.payments.useLiveRate} ({toLocaleDigits(`৳${fx.toFixed(2)}`, language)})</span>
          </label>
          {isAdmin && (
            <button
              type="button"
              onClick={onAdd}
              className="inline-flex items-center justify-center gap-2 h-10 px-4 rounded-xl bg-[#103D2B] text-white hover:bg-[#0B2A1E] dark:bg-[#16804A] text-xs font-semibold cursor-pointer whitespace-nowrap"
            >
              <Plus className="h-4 w-4" strokeWidth={2.2} />
              {t.payments.addPayment}
            </button>
          )}
        </div>
      </div>

      {/* Top 4-Card Summary Strip (Taka highlighted by default; Dollar highlighted when $ selected) */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div
          className={`rounded-3xl p-5 transition-colors ${
            !isDollar
              ? 'bg-[#103D2B] text-white'
              : 'bg-white dark:bg-[#121E19] border border-[#172B24]/8 dark:border-[#23372F]'
          }`}
        >
          <div className={`text-xs font-medium ${!isDollar ? 'text-emerald-200/90' : 'text-[#5B6F67] dark:text-[#9EB3AA]'}`}>
            {t.payments.bdtAllocated}
          </div>
          <div className="mt-3 text-3xl font-semibold tabular-nums tracking-tight">
            {formatBdt(totals.totalBdt, language, false, true)}
          </div>
          <div className={`mt-1.5 text-xs tabular-nums ${!isDollar ? 'text-emerald-100/75' : 'text-[#6B7F77]'}`}>
            {toLocaleDigits(`$1 = ৳${fx.toFixed(2)}`, language)}
          </div>
        </div>

        <div
          className={`rounded-3xl p-5 transition-colors ${
            isDollar
              ? 'bg-[#103D2B] text-white'
              : 'bg-white dark:bg-[#121E19] border border-[#172B24]/8 dark:border-[#23372F]'
          }`}
        >
          <div className={`flex items-center justify-between text-xs ${isDollar ? 'text-emerald-200/90' : 'text-[#5B6F67] dark:text-[#9EB3AA]'}`}>
            <span>{t.payments.usdAllocated}</span>
            <DollarSign className="h-4 w-4" />
          </div>
          <div className="mt-3 text-3xl font-semibold tabular-nums tracking-tight">
            {formatUsd(totals.totalUsd, language, false, true)}
          </div>
          <div className={`mt-1.5 text-xs tabular-nums ${isDollar ? 'text-emerald-100/75' : 'text-[#6B7F77]'}`}>
            {formatNumber(payments.length, language)} {t.payments.invoicesRecorded}
          </div>
        </div>

        <div className="rounded-3xl bg-white dark:bg-[#121E19] border border-[#16804A]/25 p-5">
          <div className="text-xs font-medium text-[#16804A] dark:text-emerald-400">
            {t.payments.totalReceived}
          </div>
          <div className="mt-3 text-3xl font-semibold tabular-nums text-[#16804A] dark:text-emerald-300">
            {isDollar
              ? formatUsd(totals.receivedUsd, language, false, true)
              : formatBdt(totals.receivedBdt, language, false, true)}
          </div>
          <div className="mt-1.5 text-xs text-[#6B7F77] tabular-nums">
            {isDollar
              ? formatBdt(totals.receivedBdt, language, false, true)
              : formatUsd(totals.receivedUsd, language, false, true)}
          </div>
        </div>

        <div className="rounded-3xl bg-white dark:bg-[#121E19] border border-[#D92332]/25 p-5">
          <div className="text-xs font-medium text-[#D92332] dark:text-rose-400">
            {t.payments.outstanding}
          </div>
          <div className="mt-3 text-3xl font-semibold tabular-nums text-[#D92332] dark:text-rose-300">
            {isDollar
              ? formatUsd(totals.dueUsd, language, false, true)
              : formatBdt(totals.dueBdt, language, false, true)}
          </div>
          <div className="mt-1.5 text-xs text-[#6B7F77] tabular-nums">
            {isDollar
              ? formatBdt(totals.dueBdt, language, false, true)
              : formatUsd(totals.dueUsd, language, false, true)}
          </div>
        </div>
      </section>

      {/* Filter Bar */}
      <section className="rounded-2xl bg-white dark:bg-[#121E19] border border-[#172B24]/8 dark:border-[#23372F] p-4 flex flex-col md:flex-row gap-3 md:items-center">
        <div className="relative flex-1">
          <Search className="h-4 w-4 text-[#788C84] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t.payments.searchPlaceholder}
            className="w-full h-11 pl-10 pr-4 rounded-xl bg-[#F5F7F6] dark:bg-[#1B2B24] text-sm outline-none border border-transparent focus:border-[#16804A]"
          />
        </div>
        <div className="flex items-center gap-1.5 overflow-x-auto">
          {(
            [
              ['all', t.payments.allStatuses],
              ['paid', t.payments.paid],
              ['partial', t.payments.partial],
              ['pending', t.payments.pending],
            ] as const
          ).map(([val, label]) => (
            <button
              key={val}
              type="button"
              onClick={() => setStatusFilter(val)}
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 ${
                statusFilter === val
                  ? 'bg-[#103D2B] text-white dark:bg-[#16804A]'
                  : 'bg-[#F5F7F6] dark:bg-[#1B2B24] text-[#4E625A] dark:text-[#A5B8B0]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </section>

      {/* Boost & Taka Received Table */}
      {filtered.length === 0 ? (
        <div className="rounded-3xl bg-white dark:bg-[#121E19] border border-[#172B24]/8 dark:border-[#23372F] px-6 py-12 text-center text-sm text-[#5B6F67]">
          {t.payments.noResults}
        </div>
      ) : (
        <>
          <div className="hidden md:block rounded-3xl bg-white dark:bg-[#121E19] border border-[#172B24]/8 dark:border-[#23372F] overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[#172B24]/8 dark:border-[#23372F] text-[11px] font-semibold text-[#5B6F67] dark:text-[#9EB3AA]">
                    <th className="py-3.5 px-3">{t.boost.sl}</th>
                    <th className="py-3.5 px-3">{t.payments.dueDate}</th>
                    <th className="py-3.5 px-3">{t.payments.description}</th>
                    <th className="py-3.5 px-3">{t.boost.mobileNo}</th>
                    <th className="py-3.5 px-3">{t.boost.boostNo}</th>
                    <th className={`py-3.5 px-3 text-right ${isDollar ? 'text-[#103D2B] dark:text-emerald-300' : ''}`}>
                      {t.payments.dollarBoosted}
                    </th>
                    <th className="py-3.5 px-3 text-right">{t.payments.dollarRate}</th>
                    <th className={`py-3.5 px-3 text-right ${!isDollar ? 'text-[#103D2B] dark:text-emerald-300' : ''}`}>
                      {t.payments.amount}
                    </th>
                    <th className="py-3.5 px-3 text-right">{t.payments.paidAmount}</th>
                    <th className="py-3.5 px-3 text-right">{t.payments.balance}</th>
                    <th className="py-3.5 px-3">{t.payments.method}</th>
                    <th className="py-3.5 px-3">{t.payments.status}</th>
                    <th className="py-3.5 px-3">{t.payments.receiptLabel}</th>
                    <th className="py-3.5 px-3">{t.campaigns.notes}</th>
                    {isAdmin && <th className="py-3.5 px-3 text-right">{t.campaigns.actions}</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#172B24]/6 dark:divide-[#23372F]">
                  {filtered.map((p, idx) => {
                    const rate = effectiveRateFor(p);
                    const totalBill = p.amountUsd * rate;
                    const received = p.paidUsd * rate;
                    const due = Math.max(0, totalBill - received);
                    const isPaid = p.status === 'paid';
                    const recM = formatMoney(p.paidUsd, rate, currencyView, language);
                    const dueM = formatMoney(Math.max(0, p.amountUsd - p.paidUsd), rate, currencyView, language);
                    return (
                      <tr
                        key={p.id}
                        className={`transition-colors ${
                          isPaid
                            ? 'bg-[#16804A]/[0.06] dark:bg-emerald-500/[0.08] hover:bg-[#16804A]/[0.11]'
                            : 'hover:bg-[#F5F7F6] dark:hover:bg-[#1B2B24]/70'
                        }`}
                      >
                        <td className="py-3 px-3 tabular-nums text-[#6B7F77]">{toLocaleDigits(idx + 1, language)}</td>
                        <td className="py-3 px-3 tabular-nums whitespace-nowrap">{formatDateShort(p.dueDate, language)}</td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          <div className="font-semibold">{p.campaignName}</div>
                          <div className="text-[11px] font-mono text-[#6B7F77]">{p.invoiceNo}</div>
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          <PhoneQuickActions phone={p.mobileNo} language={language} compact />
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">{p.boostNo || '—'}</td>
                        <td
                          className={`py-3 px-3 text-right tabular-nums whitespace-nowrap ${
                            isDollar
                              ? 'font-bold text-[#103D2B] dark:text-emerald-300 bg-[#16804A]/[0.06] dark:bg-emerald-500/10'
                              : 'text-[#5B6F67] dark:text-[#9EB3AA]'
                          }`}
                        >
                          {formatUsd(p.amountUsd, language, false, true)}
                        </td>
                        <td className="py-3 px-3 text-right tabular-nums whitespace-nowrap">
                          {formatBdt(rate, language, false, true)}
                        </td>
                        <td
                          className={`py-3 px-3 text-right tabular-nums whitespace-nowrap ${
                            !isDollar
                              ? 'font-bold text-[#103D2B] dark:text-emerald-300 bg-[#16804A]/[0.06] dark:bg-emerald-500/10'
                              : 'text-[#5B6F67] dark:text-[#9EB3AA]'
                          }`}
                        >
                          {formatBdt(totalBill, language, false, true)}
                        </td>
                        <td className="py-3 px-3 text-right tabular-nums whitespace-nowrap">
                          <div className="font-semibold text-[#16804A] dark:text-emerald-300">{recM.primary}</div>
                          <div className="text-[10px] text-[#6B7F77] dark:text-[#8DA39A]">{recM.secondary}</div>
                        </td>
                        <td
                          className={`py-3 px-3 text-right tabular-nums whitespace-nowrap ${
                            due > 0 ? 'text-[#D92332] dark:text-rose-300' : 'text-[#16804A] dark:text-emerald-400'
                          }`}
                        >
                          <div className="font-semibold">{dueM.primary}</div>
                          <div className="text-[10px] text-[#6B7F77] dark:text-[#8DA39A]">{dueM.secondary}</div>
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">{localizeMethod(p.method, language)}</td>
                        <td className="py-3 px-3">
                          <PaymentStatusText status={p.status} lang={language} />
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          {safeInternalUploadUrl(p.receiptUrl) ? (
                            <button
                              type="button"
                              onClick={() =>
                                onViewReceipt(
                                  safeInternalUploadUrl(p.receiptUrl)!,
                                  `${p.invoiceNo} — ${p.campaignName}`
                                )
                              }
                              className="inline-flex items-center gap-1 px-2.5 h-7 rounded-lg bg-[#16804A]/12 text-[#103D2B] dark:text-emerald-300 text-[11px] font-semibold cursor-pointer hover:bg-[#16804A]/20"
                            >
                              <ImageIcon className="h-3.5 w-3.5" />
                              {t.payments.viewReceipt}
                            </button>
                          ) : (
                            <span className="text-[#8A9E96]">—</span>
                          )}
                        </td>
                        <td className="py-3 px-3 max-w-[160px] truncate text-[#5B6F67] dark:text-[#9EB3AA]">
                          {p.notes || '—'}
                        </td>
                        {isAdmin && (
                          <td className="py-3 px-3 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-0.5">
                              {p.status !== 'paid' && (
                                <button
                                  type="button"
                                  onClick={() => onMarkPaid(p)}
                                  title={t.payments.markPaid}
                                  className="p-1.5 rounded-lg text-[#16804A] hover:bg-[#16804A]/10 cursor-pointer"
                                >
                                  <CheckCircle2 className="h-4 w-4" />
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => onEdit(p)}
                                aria-label={t.common.edit}
                                className="p-1.5 rounded-lg text-[#103D2B] dark:text-emerald-300 hover:bg-[#103D2B]/10 cursor-pointer"
                              >
                                <Edit3 className="h-4 w-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => onDelete(p)}
                                aria-label={t.common.delete}
                                className="p-1.5 rounded-lg text-[#D92332] hover:bg-[#D92332]/10 cursor-pointer"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </div>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Mobile Cards */}
          <div className="md:hidden space-y-3">
            {filtered.map((p) => {
              const rate = effectiveRateFor(p);
              const totalM = formatMoney(p.amountUsd, rate, currencyView, language);
              const recM = formatMoney(p.paidUsd, rate, currencyView, language);
              const dueM = formatMoney(Math.max(0, p.amountUsd - p.paidUsd), rate, currencyView, language);
              return (
                <div
                  key={p.id}
                  className={`rounded-2xl border p-4 space-y-3 ${
                    p.status === 'paid'
                      ? 'bg-[#16804A]/[0.06] dark:bg-emerald-500/[0.08] border-[#16804A]/20'
                      : 'bg-white dark:bg-[#121E19] border-[#172B24]/8 dark:border-[#23372F]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-[11px] font-mono text-[#6B7F77]">
                        {p.invoiceNo} · {p.boostNo} · {isDollar ? formatBdt(p.amountUsd * rate, language, false, true) : formatUsd(p.amountUsd, language, false, true)}
                      </div>
                      <div className="font-semibold text-sm truncate mt-0.5">{p.campaignName}</div>
                      <div className="mt-1">
                        <PhoneQuickActions phone={p.mobileNo} language={language} compact />
                      </div>
                    </div>
                    <PaymentStatusText status={p.status} lang={language} />
                  </div>

                  <div className="grid grid-cols-3 gap-2 text-xs pt-2 border-t border-[#172B24]/7 dark:border-[#23372F]">
                    <div>
                      <div className="text-[#6B7F77]">{t.payments.amount}</div>
                      <div className="font-semibold tabular-nums">{totalM.primary}</div>
                      <div className="text-[10px] text-[#6B7F77] tabular-nums">{totalM.secondary}</div>
                    </div>
                    <div>
                      <div className="text-[#6B7F77]">{t.payments.paidAmount}</div>
                      <div className="font-semibold tabular-nums text-[#16804A] dark:text-emerald-300">
                        {recM.primary}
                      </div>
                      <div className="text-[10px] text-[#6B7F77] tabular-nums">{recM.secondary}</div>
                    </div>
                    <div>
                      <div className="text-[#6B7F77]">{t.payments.balance}</div>
                      <div className="font-semibold tabular-nums text-[#D92332] dark:text-rose-300">
                        {dueM.primary}
                      </div>
                      <div className="text-[10px] text-[#6B7F77] tabular-nums">{dueM.secondary}</div>
                    </div>
                  </div>

                  {(safeInternalUploadUrl(p.receiptUrl) || isAdmin) && (
                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#172B24]/7 dark:border-[#23372F] flex-wrap">
                      <div>
                        {safeInternalUploadUrl(p.receiptUrl) && (
                          <button
                            type="button"
                            onClick={() =>
                              onViewReceipt(
                                safeInternalUploadUrl(p.receiptUrl)!,
                                `${p.invoiceNo} — ${p.campaignName}`
                              )
                            }
                            className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-[#16804A]/12 text-[#103D2B] dark:text-emerald-300 text-xs font-semibold cursor-pointer"
                          >
                            <ImageIcon className="h-3.5 w-3.5" />
                            {t.payments.viewReceipt}
                          </button>
                        )}
                      </div>
                      {isAdmin && (
                        <div className="flex items-center gap-2">
                          {p.status !== 'paid' && (
                            <button
                              type="button"
                              onClick={() => onMarkPaid(p)}
                              className="h-8 px-3 rounded-lg bg-[#16804A] text-white text-xs font-semibold cursor-pointer"
                            >
                              {t.payments.markPaid}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onEdit(p)}
                            className="h-8 px-3 rounded-lg bg-[#103D2B]/10 text-[#103D2B] dark:text-emerald-300 text-xs font-semibold cursor-pointer"
                          >
                            {t.common.edit}
                          </button>
                          <button
                            type="button"
                            onClick={() => onDelete(p)}
                            className="h-8 px-3 rounded-lg bg-[#D92332]/10 text-[#D92332] text-xs font-semibold cursor-pointer"
                          >
                            {t.common.delete}
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
