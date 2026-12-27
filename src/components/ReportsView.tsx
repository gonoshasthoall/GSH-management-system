import { useMemo, useState } from 'react';
import {
  Printer,
  FileDown,
  Lock,
  CheckCircle2,
  Clock,
  Receipt,
  Users,
  Wallet,
  BarChart3,
} from 'lucide-react';
import type {
  Appointment,
  Campaign,
  CampaignType,
  CurrencyView,
  FinancialSettings,
  Language,
  Payment,
  TeamLeader,
} from '../types/gsh';
import { getCopy } from '../lib/i18n';
import { formatBdt, formatUsd, toLocaleDigits } from '../lib/format';
import { downloadProtectedCsv } from '../lib/api';
import { ExportBar } from './ExportBar';

interface ReportsViewProps {
  campaigns: Campaign[];
  payments: Payment[];
  appointments: Appointment[];
  teamLeaders: TeamLeader[];
  settings: FinancialSettings;
  language: Language;
  currencyView: CurrencyView;
  isAdmin: boolean;
  onNotify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}

export function ReportsView({
  campaigns,
  payments,
  appointments,
  teamLeaders,
  settings,
  language,
  currencyView,
  isAdmin,
  onNotify,
}: ReportsViewProps) {
  const t = getCopy(language);
  const r = t.reports;
  const rate = settings.usdToBdtRate || 145;
  const [downloading, setDownloading] = useState<string | null>(null);

  const formatMoney = (usd: number) =>
    currencyView === 'usd'
      ? formatUsd(usd, language, false, true)
      : formatBdt(usd * rate, language, false, true);

  const summary = useMemo(() => {
    const totalCampaigns = campaigns.length;
    const totalSpendUsd = campaigns.reduce((sum, c) => sum + (c.spendUsd || 0), 0);
    const billDoneList = campaigns.filter((c) => c.billStatus === 'done');
    const billPendingList = campaigns.filter((c) => c.billStatus !== 'done');
    const billDoneUsd = billDoneList.reduce((sum, c) => sum + (c.spendUsd || 0), 0);
    const billPendingUsd = billPendingList.reduce((sum, c) => sum + (c.spendUsd || 0), 0);

    const totalPayableUsd = payments.reduce((sum, p) => sum + (p.amountUsd || 0), 0);
    const totalCollectedUsd = payments.reduce((sum, p) => sum + (p.paidUsd || 0), 0);
    const totalDueUsd = Math.max(0, totalPayableUsd - totalCollectedUsd);
    const collectionRate = totalPayableUsd > 0 ? Math.round((totalCollectedUsd / totalPayableUsd) * 100) : 0;

    const paidCount = payments.filter((p) => p.status === 'paid').length;
    const partialCount = payments.filter((p) => p.status === 'partial').length;
    const pendingCount = payments.filter((p) => p.status === 'pending').length;
    const receiptsUploaded = payments.filter((p) => Boolean(p.receiptUrl)).length;

    return {
      totalCampaigns,
      totalSpendUsd,
      billDoneCount: billDoneList.length,
      billPendingCount: billPendingList.length,
      billDoneUsd,
      billPendingUsd,
      totalCollectedUsd,
      totalDueUsd,
      collectionRate,
      paidCount,
      partialCount,
      pendingCount,
      receiptsUploaded,
    };
  }, [campaigns, payments]);

  const typeBreakdown = useMemo(() => {
    const types: { key: CampaignType; label: string }[] = [
      { key: 'new', label: t.boost.newType },
      { key: 'old', label: t.boost.oldType },
      { key: 'other', label: t.boost.otherType },
    ];
    return types.map(({ key, label }) => {
      const list = campaigns.filter((c) => c.campaignType === key);
      const spendUsd = list.reduce((s, c) => s + (c.spendUsd || 0), 0);
      const remainingUsd = list.reduce(
        (s, c) => s + Math.max(0, (c.budgetCapUsd || settings.defaultBudgetCapUsd || 21) + (c.dollarExtendedUsd || 0) - (c.spendUsd || 0)),
        0
      );
      const doneList = list.filter((c) => c.billStatus === 'done');
      const doneUsd = doneList.reduce((s, c) => s + (c.spendUsd || 0), 0);
      const pendingUsd = Math.max(0, spendUsd - doneUsd);
      return {
        key,
        label,
        count: list.length,
        spendUsd,
        remainingUsd,
        doneCount: doneList.length,
        doneUsd,
        pendingUsd,
      };
    });
  }, [campaigns, settings.defaultBudgetCapUsd, t.boost.newType, t.boost.oldType, t.boost.otherType]);

  const leaderRows = useMemo(() => {
    const bucket = new Map<
      string,
      { name: string; count: number; doneCount: number; spendUsd: number; leads: number }
    >();

    for (const tl of teamLeaders) {
      const key = tl.name.trim().toLowerCase();
      if (!key) continue;
      bucket.set(key, {
        name: language === 'bn' && tl.nameBn ? tl.nameBn : tl.name,
        count: 0,
        doneCount: 0,
        spendUsd: 0,
        leads: 0,
      });
    }

    for (const c of campaigns) {
      const rawName = (c.teamLeader || c.owner || '').trim();
      const label = rawName || (language === 'bn' ? 'অনির্ধারিত' : 'Unassigned');
      const key = label.toLowerCase();
      const existing = bucket.get(key) || {
        name: label,
        count: 0,
        doneCount: 0,
        spendUsd: 0,
        leads: 0,
      };
      existing.count += 1;
      if (c.billStatus === 'done') existing.doneCount += 1;
      existing.spendUsd += c.spendUsd || 0;
      existing.leads += c.smsLeads || c.leads || 0;
      bucket.set(key, existing);
    }

    return Array.from(bucket.values()).sort((a, b) => b.spendUsd - a.spendUsd);
  }, [campaigns, teamLeaders, language]);

  const handleDownload = async (
    kind: 'campaigns' | 'payments' | 'appointments' | 'team_leaders' | 'audit'
  ) => {
    if (!isAdmin) return;
    setDownloading(kind);
    try {
      await downloadProtectedCsv(kind);
      onNotify(t.toasts.exportDone, 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : t.app.unableToLoad, 'error');
    } finally {
      setDownloading(null);
    }
  };

  const exportItems: {
    key: 'campaigns' | 'payments' | 'appointments' | 'team_leaders' | 'audit';
    label: string;
    count?: number;
  }[] = [
    { key: 'campaigns', label: r.exportCampaigns, count: campaigns.length },
    { key: 'payments', label: r.exportPayments, count: payments.length },
    { key: 'appointments', label: r.exportAppointments, count: appointments.length },
    { key: 'team_leaders', label: r.exportLeaders, count: teamLeaders.length },
    { key: 'audit', label: r.exportAudit },
  ];

  return (
    <div className="gsh-page-enter space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight">{r.title}</h2>
          <p className="mt-1 text-sm text-[#5B6F67] dark:text-[#9EB3AA]">{r.subtitle}</p>
        </div>
        <button
          type="button"
          onClick={() => window.print()}
          className="inline-flex items-center justify-center gap-2 h-11 px-5 rounded-xl bg-[#103D2B] text-white hover:bg-[#0B2A1E] dark:bg-[#16804A] dark:hover:bg-[#1F9A5B] text-sm font-semibold transition-colors cursor-pointer self-start sm:self-auto print:hidden"
        >
          <Printer className="h-4 w-4" />
          {r.printReport}
        </button>
      </div>

      {/* Executive Summary KPI Strip */}
      <section className="space-y-3">
        <div className="flex items-center gap-2 text-sm font-semibold text-[#395047] dark:text-[#C5D5CE]">
          <BarChart3 className="h-4 w-4 text-[#16804A]" />
          <h3>{r.summarySection}</h3>
        </div>
        <div className="grid grid-cols-2 lg:grid-cols-4 xl:grid-cols-7 gap-3">
          <div className="rounded-2xl bg-white dark:bg-[#121E19] border border-[#172B24]/8 dark:border-[#23372F] p-4">
            <div className="text-[11px] text-[#6B7F77] dark:text-[#8DA39A]">{r.totalCampaigns}</div>
            <div className="mt-1 text-xl font-bold tabular-nums">
              {toLocaleDigits(summary.totalCampaigns, language)}
            </div>
          </div>

          <div className="rounded-2xl bg-white dark:bg-[#121E19] border border-[#172B24]/8 dark:border-[#23372F] p-4">
            <div className="text-[11px] text-[#6B7F77] dark:text-[#8DA39A]">{r.totalSpend}</div>
            <div className="mt-1 text-lg font-bold tabular-nums text-[#103D2B] dark:text-emerald-300">
              {formatMoney(summary.totalSpendUsd)}
            </div>
            <div className="text-[10px] text-[#6B7F77] tabular-nums mt-0.5">
              {currencyView === 'usd'
                ? formatBdt(summary.totalSpendUsd * rate, language, false, true)
                : formatUsd(summary.totalSpendUsd, language, false, true)}
            </div>
          </div>

          <div className="rounded-2xl bg-[#16804A]/10 dark:bg-emerald-500/15 border border-[#16804A]/20 p-4">
            <div className="text-[11px] text-[#103D2B] dark:text-emerald-200 flex items-center gap-1">
              <CheckCircle2 className="h-3.5 w-3.5" />
              {r.billDone}
            </div>
            <div className="mt-1 text-lg font-bold tabular-nums text-[#16804A] dark:text-emerald-300">
              {formatMoney(summary.billDoneUsd)}
            </div>
            <div className="text-[10px] text-[#103D2B]/80 dark:text-emerald-200/80 tabular-nums mt-0.5">
              {toLocaleDigits(summary.billDoneCount, language)} {r.of}{' '}
              {toLocaleDigits(summary.totalCampaigns, language)}
            </div>
          </div>

          <div className="rounded-2xl bg-[#D92332]/8 dark:bg-rose-500/15 border border-[#D92332]/15 p-4">
            <div className="text-[11px] text-[#D92332] dark:text-rose-200 flex items-center gap-1">
              <Clock className="h-3.5 w-3.5" />
              {r.billPending}
            </div>
            <div className="mt-1 text-lg font-bold tabular-nums text-[#D92332] dark:text-rose-300">
              {formatMoney(summary.billPendingUsd)}
            </div>
            <div className="text-[10px] text-[#D92332]/80 dark:text-rose-200/80 tabular-nums mt-0.5">
              {toLocaleDigits(summary.billPendingCount, language)} {r.of}{' '}
              {toLocaleDigits(summary.totalCampaigns, language)}
            </div>
          </div>

          <div className="rounded-2xl bg-white dark:bg-[#121E19] border border-[#172B24]/8 dark:border-[#23372F] p-4">
            <div className="text-[11px] text-[#6B7F77] dark:text-[#8DA39A]">{r.totalCollected}</div>
            <div className="mt-1 text-lg font-bold tabular-nums text-[#16804A] dark:text-emerald-300">
              {formatMoney(summary.totalCollectedUsd)}
            </div>
          </div>

          <div className="rounded-2xl bg-white dark:bg-[#121E19] border border-[#172B24]/8 dark:border-[#23372F] p-4">
            <div className="text-[11px] text-[#6B7F77] dark:text-[#8DA39A]">{r.totalDue}</div>
            <div className="mt-1 text-lg font-bold tabular-nums text-[#D92332] dark:text-rose-300">
              {formatMoney(summary.totalDueUsd)}
            </div>
          </div>

          <div className="rounded-2xl bg-white dark:bg-[#121E19] border border-[#172B24]/8 dark:border-[#23372F] p-4">
            <div className="text-[11px] text-[#6B7F77] dark:text-[#8DA39A] flex items-center gap-1">
              <Receipt className="h-3.5 w-3.5" />
              {r.receiptsUploaded}
            </div>
            <div className="mt-1 text-xl font-bold tabular-nums">
              {toLocaleDigits(summary.receiptsUploaded, language)}
            </div>
          </div>
        </div>
      </section>

      {/* New / Old / Other Breakdown */}
      <section className="rounded-3xl bg-white dark:bg-[#121E19] border border-[#172B24]/8 dark:border-[#23372F] overflow-hidden">
        <div className="px-5 sm:px-6 py-4 border-b border-[#172B24]/8 dark:border-[#23372F]">
          <h3 className="text-base font-semibold">{r.typeBreakdownTitle}</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs sm:text-sm">
            <thead>
              <tr className="border-b border-[#172B24]/8 dark:border-[#23372F] text-[12px] font-semibold text-[#5B6F67] dark:text-[#9EB3AA]">
                <th className="py-3 px-5">{t.dashboard.category}</th>
                <th className="py-3 px-4 text-right">{t.dashboard.count}</th>
                <th className="py-3 px-4 text-right">{r.totalSpend}</th>
                <th className="py-3 px-4 text-right">{r.remaining}</th>
                <th className="py-3 px-4 text-right">{r.billDone}</th>
                <th className="py-3 px-4 text-right">{r.doneAmount}</th>
                <th className="py-3 px-5 text-right">{r.pendingAmount}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#172B24]/6 dark:divide-[#23372F]">
              {typeBreakdown.map((row) => (
                <tr key={row.key} className="hover:bg-[#F5F7F6] dark:hover:bg-[#1B2B24]/60">
                  <td className="py-3.5 px-5 font-semibold whitespace-nowrap">{row.label}</td>
                  <td className="py-3.5 px-4 text-right tabular-nums">
                    {toLocaleDigits(row.count, language)}
                  </td>
                  <td className="py-3.5 px-4 text-right tabular-nums font-medium whitespace-nowrap">
                    {formatMoney(row.spendUsd)}
                  </td>
                  <td className="py-3.5 px-4 text-right tabular-nums whitespace-nowrap">
                    {formatMoney(row.remainingUsd)}
                  </td>
                  <td className="py-3.5 px-4 text-right tabular-nums font-semibold text-[#16804A] dark:text-emerald-300">
                    {toLocaleDigits(row.doneCount, language)}
                  </td>
                  <td className="py-3.5 px-4 text-right tabular-nums font-semibold text-[#16804A] dark:text-emerald-300 whitespace-nowrap">
                    {formatMoney(row.doneUsd)}
                  </td>
                  <td className="py-3.5 px-5 text-right tabular-nums font-semibold text-[#D92332] dark:text-rose-300 whitespace-nowrap">
                    {formatMoney(row.pendingUsd)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Team Leader Performance + Payment Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <section className="lg:col-span-7 rounded-3xl bg-white dark:bg-[#121E19] border border-[#172B24]/8 dark:border-[#23372F] overflow-hidden">
          <div className="px-5 sm:px-6 py-4 border-b border-[#172B24]/8 dark:border-[#23372F] flex items-center gap-2">
            <Users className="h-4 w-4 text-[#16804A]" />
            <h3 className="text-base font-semibold">{r.leaderReportTitle}</h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-[#172B24]/8 dark:border-[#23372F] text-[12px] font-semibold text-[#5B6F67] dark:text-[#9EB3AA]">
                  <th className="py-3 px-5">{t.boost.teamLeader}</th>
                  <th className="py-3 px-3 text-right">{t.teamLeaders.campaignsCount}</th>
                  <th className="py-3 px-3 text-right">{t.teamLeaders.billDoneCount}</th>
                  <th className="py-3 px-3 text-right">{t.teamLeaders.totalSpend}</th>
                  <th className="py-3 px-5 text-right">{t.teamLeaders.totalLeads}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#172B24]/6 dark:divide-[#23372F]">
                {leaderRows.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-[#6B7F77]">
                      {t.teamLeaders.noResults}
                    </td>
                  </tr>
                ) : (
                  leaderRows.map((row) => (
                    <tr key={row.name} className="hover:bg-[#F5F7F6] dark:hover:bg-[#1B2B24]/60">
                      <td className="py-3 px-5 font-semibold whitespace-nowrap">{row.name}</td>
                      <td className="py-3 px-3 text-right tabular-nums">
                        {toLocaleDigits(row.count, language)}
                      </td>
                      <td className="py-3 px-3 text-right tabular-nums font-semibold text-[#16804A] dark:text-emerald-300">
                        {toLocaleDigits(row.doneCount, language)}
                      </td>
                      <td className="py-3 px-3 text-right tabular-nums font-medium whitespace-nowrap">
                        {formatMoney(row.spendUsd)}
                      </td>
                      <td className="py-3 px-5 text-right tabular-nums">
                        {toLocaleDigits(row.leads, language)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>

        <section className="lg:col-span-5 rounded-3xl bg-white dark:bg-[#121E19] border border-[#172B24]/8 dark:border-[#23372F] p-5 sm:p-6 space-y-5">
          <div className="flex items-center gap-2 pb-3 border-b border-[#172B24]/8 dark:border-[#23372F]">
            <Wallet className="h-4 w-4 text-[#16804A]" />
            <h3 className="text-base font-semibold">{r.paymentReportTitle}</h3>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs font-semibold">
              <span className="text-[#5B6F67] dark:text-[#9EB3AA]">{r.collectionRate}</span>
              <span className="tabular-nums text-[#16804A] dark:text-emerald-300">
                {toLocaleDigits(summary.collectionRate, language)}%
              </span>
            </div>
            <div className="h-3 rounded-full bg-[#F5F7F6] dark:bg-[#1B2B24] overflow-hidden">
              <div
                className="h-full rounded-full bg-[#16804A] transition-all"
                style={{ width: `${Math.min(100, Math.max(0, summary.collectionRate))}%` }}
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div className="rounded-2xl bg-[#16804A]/10 dark:bg-emerald-500/15 p-3 text-center">
              <div className="text-[11px] text-[#103D2B] dark:text-emerald-200">{r.paidCount}</div>
              <div className="mt-1 text-xl font-bold tabular-nums text-[#16804A] dark:text-emerald-300">
                {toLocaleDigits(summary.paidCount, language)}
              </div>
            </div>
            <div className="rounded-2xl bg-[#D99A22]/12 dark:bg-amber-500/15 p-3 text-center">
              <div className="text-[11px] text-[#8F6412] dark:text-amber-200">{r.partialCount}</div>
              <div className="mt-1 text-xl font-bold tabular-nums text-[#B57D14] dark:text-amber-300">
                {toLocaleDigits(summary.partialCount, language)}
              </div>
            </div>
            <div className="rounded-2xl bg-[#D92332]/10 dark:bg-rose-500/15 p-3 text-center">
              <div className="text-[11px] text-[#D92332] dark:text-rose-200">{r.pendingCount}</div>
              <div className="mt-1 text-xl font-bold tabular-nums text-[#D92332] dark:text-rose-300">
                {toLocaleDigits(summary.pendingCount, language)}
              </div>
            </div>
          </div>

          <div className="rounded-2xl bg-[#F5F7F6] dark:bg-[#1B2B24] px-4 py-3 flex items-center justify-between text-xs">
            <span className="flex items-center gap-2 font-medium text-[#395047] dark:text-[#C5D5CE]">
              <Receipt className="h-4 w-4 text-[#16804A]" />
              {r.receiptsUploaded}
            </span>
            <span className="text-sm font-bold tabular-nums">
              {toLocaleDigits(summary.receiptsUploaded, language)} {r.of}{' '}
              {toLocaleDigits(payments.length, language)}
            </span>
          </div>
        </section>
      </div>

      {/* Download CSV Reports */}
      <section className="rounded-3xl bg-white dark:bg-[#121E19] border border-[#172B24]/8 dark:border-[#23372F] p-5 sm:p-6 space-y-4 print:hidden">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-[#172B24]/8 dark:border-[#23372F]">
          <div className="flex items-center gap-2">
            <FileDown className="h-4 w-4 text-[#16804A]" />
            <h3 className="text-base font-semibold">{r.exportSectionTitle}</h3>
          </div>
          {!isAdmin && (
            <span className="inline-flex items-center gap-1.5 text-xs text-[#5B6F67] dark:text-[#9EB3AA]">
              <Lock className="h-3.5 w-3.5" />
              {r.adminExportHint}
            </span>
          )}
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

        <div className="pt-2 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          {exportItems.map((item) => (
            <button
              key={item.key}
              type="button"
              disabled={!isAdmin || downloading === item.key}
              onClick={() => handleDownload(item.key)}
              className="flex items-center justify-between gap-2 px-4 py-3.5 rounded-2xl bg-[#F5F7F6] dark:bg-[#1B2B24] border border-transparent hover:border-[#16804A]/40 disabled:opacity-50 disabled:cursor-not-allowed text-left transition-colors cursor-pointer"
            >
              <div>
                <div className="text-xs font-semibold">{item.label}</div>
                {typeof item.count === 'number' && (
                  <div className="text-[11px] text-[#6B7F77] dark:text-[#8DA39A] tabular-nums mt-0.5">
                    {toLocaleDigits(item.count, language)} {t.admin.recordsLabel}
                  </div>
                )}
              </div>
              <FileDown className="h-4 w-4 text-[#16804A] shrink-0" />
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
