import { useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import {
  Megaphone,
  Wallet,
  CheckCircle2,
  Clock,
  Plus,
  FileDown,
  ShieldCheck,
  ArrowUpRight,
  Calculator,
  AlertTriangle,
  Users,
  Layers,
  Zap,
  MessageSquare,
  PhoneCall,
  UserPlus,
} from 'lucide-react';
import type {
  AdminTab,
  Appointment,
  AuditLog,
  Campaign,
  CampaignType,
  CurrencyView,
  FinancialSettings,
  Language,
  MonthlyMetric,
  NavSection,
  Payment,
  ThemeMode,
} from '../types/gsh';
import { getCopy, localizeCampaignType, localizeModule } from '../lib/i18n';
import {
  formatBdt,
  formatDateShort,
  formatDateTime,
  formatMoney,
  formatNumber,
  formatUsd,
  getLocalTodayIso,
  toLocaleDigits,
} from '../lib/format';
import { computeCampaignDerived } from '../lib/calculations';
import { GshLogo } from './GshLogo';

interface DashboardViewProps {
  campaigns: Campaign[];
  payments: Payment[];
  appointments: Appointment[];
  settings: FinancialSettings;
  monthlyMetrics: MonthlyMetric[];
  recentActivities: AuditLog[];
  language: Language;
  theme: ThemeMode;
  currencyView: CurrencyView;
  isAdmin: boolean;
  userName: string | null;
  todayIso?: string;
  onNavigate: (tab: NavSection) => void;
  onOpenAdminTab: (tab: AdminTab) => void;
  onQuickAddCampaign: () => void;
  onQuickAddPayment: () => void;
  onQuickAddAppointment: () => void;
}

export function DashboardView({
  campaigns,
  payments,
  settings,
  monthlyMetrics,
  recentActivities,
  language,
  theme,
  currencyView,
  isAdmin,
  userName,
  todayIso: todayIsoProp,
  onNavigate,
  onOpenAdminTab,
  onQuickAddCampaign,
  onQuickAddPayment,
  onQuickAddAppointment,
}: DashboardViewProps) {
  const t = getCopy(language);
  const todayIso = todayIsoProp || getLocalTodayIso();
  const [range, setRange] = useState<'6m' | '3m'>('6m');
  const fx = settings.usdToBdtRate;
  const isDollar = currencyView === 'usd';
  const sym = isDollar ? '$' : '৳';
  const fmtPrimary = (usd: number) =>
    isDollar ? formatUsd(usd, language, false, true) : formatBdt(usd * fx, language, false, true);

  const greeting = useMemo(() => {
    const h = new Date().getHours();
    if (h < 12) return t.dashboard.welcomeMorning;
    if (h < 17) return t.dashboard.welcomeAfternoon;
    return t.dashboard.welcomeEvening;
  }, [t]);

  const metrics = useMemo(() => {
    const totalCampaigns = campaigns.length;
    const activeCount = campaigns.filter((c) => c.boostStatus === 'active' || c.status === 'active').length;
    const totalSpendUsd = campaigns.reduce((sum, c) => sum + c.spendUsd, 0);
    const totalSpendBdt = totalSpendUsd * fx;
    const billDoneCampaigns = campaigns.filter((c) => c.billStatus === 'done');
    const billPendingCampaigns = campaigns.filter((c) => c.billStatus !== 'done');
    const billDoneUsd = billDoneCampaigns.reduce((s, c) => s + c.spendUsd, 0);
    const billPendingUsd = billPendingCampaigns.reduce((s, c) => s + c.spendUsd, 0);

    const paidTotal = payments.filter((p) => p.status === 'paid').reduce((s, p) => s + p.amountUsd, 0);
    const partialTotal = payments.filter((p) => p.status === 'partial').reduce((s, p) => s + p.amountUsd, 0);
    const pendingTotal = payments.filter((p) => p.status === 'pending').reduce((s, p) => s + p.amountUsd, 0);

    const breakdownTypes: CampaignType[] = ['new', 'old', 'other'];
    const breakdown = breakdownTypes.map((type) => {
      const group = campaigns.filter((c) => c.campaignType === type);
      const spendUsd = group.reduce((s, c) => s + c.spendUsd, 0);
      const remainingUsd = group.reduce(
        (s, c) => s + computeCampaignDerived(c, settings, todayIso).remainingUsd,
        0
      );
      const doneGroup = group.filter((c) => c.billStatus === 'done');
      return {
        type,
        count: group.length,
        spendUsd,
        remainingUsd,
        remainingBdt: remainingUsd * fx,
        billDoneCount: doneGroup.length,
        doneUsd: doneGroup.reduce((s, c) => s + c.spendUsd, 0),
      };
    });

    const boostDoneCount = campaigns.filter((c) => Boolean(c.boostDone)).length;
    const runningCount = campaigns.filter((c) => c.boostStatus === 'active').length;
    const completedCount = campaigns.filter(
      (c) => c.boostStatus === 'completed' || c.boostStatus === 'recently_completed'
    ).length;
    const errorCount = campaigns.filter(
      (c) => c.boostStatus === 'error' || Boolean(c.problem && c.problem.trim())
    ).length;
    const pending7dCount = campaigns.filter((c) => {
      if (c.billStatus === 'done' && c.boostDone) return false;
      const d = computeCampaignDerived(c, settings, todayIso);
      return d.daysLeft <= -5;
    }).length;
    const alert1dCount = campaigns.filter((c) => {
      const d = computeCampaignDerived(c, settings, todayIso);
      return d.daysLeft >= -1 && d.daysLeft <= 1;
    }).length;
    const dueTodayCount = campaigns.filter(
      (c) => computeCampaignDerived(c, settings, todayIso).alertState === 'today'
    ).length;
    const updatedTodayCount = campaigns.filter(
      (c) => (c.updatedAt || '').slice(0, 10) === todayIso || c.startDate === todayIso || c.boostDoneDate === todayIso
    ).length;
    const paymentsTodayCount = payments.filter(
      (p) => p.paidDate === todayIso || p.dueDate === todayIso || (p.updatedAt || '').slice(0, 10) === todayIso
    ).length;

    // Team-wise Boost Status & Sources
    const teamMap = new Map<
      string,
      {
        leader: string;
        total: number;
        mdSir: number;
        gsh: number;
        personal: number;
        running: number;
        completed: number;
        boostDone: number;
        billDone: number;
        pending7d: number;
        alert1d: number;
        memberSet: Set<string>;
      }
    >();

    campaigns.forEach((c) => {
      const leader = (c.teamLeader || c.owner || 'Unassigned').trim();
      const row = teamMap.get(leader) || {
        leader,
        total: 0,
        mdSir: 0,
        gsh: 0,
        personal: 0,
        running: 0,
        completed: 0,
        boostDone: 0,
        billDone: 0,
        pending7d: 0,
        alert1d: 0,
        memberSet: new Set<string>(),
      };
      row.total += 1;
      const src = (c.boostFrom || '').toLowerCase();
      if (src.includes('md sir')) row.mdSir += 1;
      else if (src.includes('personal')) row.personal += 1;
      else row.gsh += 1;

      if (c.boostStatus === 'active') row.running += 1;
      if (c.boostStatus === 'completed' || c.boostStatus === 'recently_completed') row.completed += 1;
      if (c.boostDone) row.boostDone += 1;
      if (c.billStatus === 'done') row.billDone += 1;

      const d = computeCampaignDerived(c, settings, todayIso);
      if (!(c.billStatus === 'done' && c.boostDone) && d.daysLeft <= -5) row.pending7d += 1;
      if (d.daysLeft >= -1 && d.daysLeft <= 1) row.alert1d += 1;

      row.memberSet.add(c.name.trim().toLowerCase());
      teamMap.set(leader, row);
    });

    const teamWise = Array.from(teamMap.values()).sort((a, b) => b.total - a.total);
    const totalUniqueSum = teamWise.reduce((s, r) => s + r.memberSet.size, 0) || 1;
    const maxUnique = Math.max(...teamWise.map((r) => r.memberSet.size), 0);
    const teamSize = [...teamWise]
      .sort((a, b) => b.memberSet.size - a.memberSet.size || b.total - a.total)
      .map((r, idx) => ({
        leader: r.leader,
        uniqueMembers: r.memberSet.size,
        totalEntries: r.total,
        duplicatesMerged: Math.max(0, r.total - r.memberSet.size),
        sharePct: (r.memberSet.size / totalUniqueSum) * 100,
        rank: idx + 1,
        isLargest: r.memberSet.size === maxUnique && maxUnique > 0,
      }));

    return {
      totalCampaigns,
      activeCount,
      totalSpendUsd,
      totalSpendBdt,
      billDoneCount: billDoneCampaigns.length,
      billDoneUsd,
      billDoneBdt: billDoneUsd * fx,
      billPendingUsd,
      billPendingBdt: billPendingUsd * fx,
      paidTotal,
      partialTotal,
      pendingTotal,
      paidCount: payments.filter((p) => p.status === 'paid').length,
      partialCount: payments.filter((p) => p.status === 'partial').length,
      pendingCount: payments.filter((p) => p.status === 'pending').length,
      breakdown,
      dueTodayCount,
      updatedTodayCount,
      paymentsTodayCount,
      boostSummary: {
        total: totalCampaigns,
        boostDone: boostDoneCount,
        boostPending: totalCampaigns - boostDoneCount,
        running: runningCount,
        completed: completedCount,
        error: errorCount,
        pending7d: pending7dCount,
        alert1d: alert1dCount,
      },
      teamWise,
      teamSize,
    };
  }, [campaigns, payments, fx, settings, todayIso]);

  const smsChartData = useMemo(
    () =>
      [...campaigns]
        .sort((a, b) => (b.smsLeads || b.leads) - (a.smsLeads || a.leads))
        .slice(0, 10)
        .map((c) => ({
          name: language === 'bn' ? c.nameBn : c.name,
          sms: c.smsLeads || c.leads,
          adType: c.adType || 'SMS / Messages',
          resultsRaw: c.resultsRaw || String(c.smsLeads || c.leads || 0),
        })),
    [campaigns, language]
  );

  const spendChartData = useMemo(
    () =>
      [...campaigns]
        .sort((a, b) => b.spendUsd - a.spendUsd)
        .slice(0, 10)
        .map((c) => ({
          name: language === 'bn' ? c.nameBn : c.name,
          spend: Number((isDollar ? c.spendUsd : c.spendUsd * fx).toFixed(2)),
        })),
    [campaigns, language, isDollar, fx]
  );

  const chartData = useMemo(() => {
    const slice = range === '3m' ? monthlyMetrics.slice(-3) : monthlyMetrics;
    return slice.map((m) => ({
      label: language === 'bn' ? m.monthBn : m.month,
      spend: isDollar ? m.spendUsd : Number((m.spendUsd * fx).toFixed(2)),
      received: isDollar ? m.receivedUsd : Number((m.receivedUsd * fx).toFixed(2)),
    }));
  }, [monthlyMetrics, range, language, isDollar, fx]);

  const pieData = [
    { name: t.dashboard.paid, value: isDollar ? metrics.paidTotal : metrics.paidTotal * fx, usdValue: metrics.paidTotal, count: metrics.paidCount, color: '#16804A' },
    { name: t.dashboard.partial, value: isDollar ? metrics.partialTotal : metrics.partialTotal * fx, usdValue: metrics.partialTotal, count: metrics.partialCount, color: '#D99A22' },
    { name: t.dashboard.pending, value: isDollar ? metrics.pendingTotal : metrics.pendingTotal * fx, usdValue: metrics.pendingTotal, count: metrics.pendingCount, color: '#D92332' },
  ].filter((item) => item.value > 0);

  const axisColor = theme === 'dark' ? '#9EB3AA' : '#5B6F67';
  const gridColor = theme === 'dark' ? 'rgba(237,243,240,0.08)' : 'rgba(23,43,36,0.07)';
  const tooltipStyle = {
    backgroundColor: theme === 'dark' ? '#172821' : '#FFFFFF',
    borderColor: theme === 'dark' ? '#2B4339' : 'rgba(23,43,36,0.12)',
    borderRadius: '14px',
    fontSize: '12px',
    color: theme === 'dark' ? '#EDF3F0' : '#172B24',
  };

  return (
    <div className="gsh-page-enter space-y-6">
      {/* Executive Welcome Header */}
      <section className="rounded-3xl bg-[#103D2B] text-white p-6 sm:p-7 shadow-sm relative overflow-hidden">
        <div
          aria-hidden="true"
          className="absolute -right-16 -top-16 h-56 w-56 rounded-full bg-[#16804A]/25 blur-2xl pointer-events-none"
        />
        <div className="relative flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
          <div className="flex items-start gap-4 min-w-0">
            <GshLogo size="lg" className="hidden sm:flex" />
            <div className="min-w-0">
              <div className="text-xs font-medium text-emerald-200/90 flex items-center gap-2 flex-wrap">
                <span className="font-semibold text-white tabular-nums">
                  {language === 'bn' ? 'আজ (Today):' : 'Today:'} {formatDateShort(todayIso, language)}
                </span>
                <span aria-hidden="true">·</span>
                <span>{toLocaleDigits(settings.fiscalYear, language)}</span>
                <span aria-hidden="true">·</span>
                <span>{isAdmin ? t.role.admin : language === 'bn' ? 'মেম্বার' : 'Member'}</span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">
                  {toLocaleDigits(`$1 = ৳${fx.toFixed(2)}`, language)}
                </span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">
                  {t.dashboard.budgetCapLabel}: {formatUsd(settings.defaultBudgetCapUsd, language, false, true)}
                </span>
              </div>
              <h2 className="mt-1.5 text-2xl sm:text-[28px] font-semibold tracking-tight text-white">
                {greeting}
                {userName ? `, ${userName.split(' ')[0]}` : ''}
              </h2>
              <p className="mt-1.5 text-sm text-emerald-50/80 max-w-2xl leading-relaxed">
                {t.dashboard.welcomeSubtitle}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {isAdmin ? (
              <>
                <button
                  type="button"
                  onClick={onQuickAddCampaign}
                  className="inline-flex items-center gap-2 h-10 px-4 rounded-xl bg-white text-[#103D2B] hover:bg-emerald-50 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Plus className="h-4 w-4" strokeWidth={2.2} />
                  {t.dashboard.newCampaign}
                </button>
                <button
                  type="button"
                  onClick={onQuickAddPayment}
                  className="inline-flex items-center gap-2 h-10 px-4 rounded-xl bg-[#16804A] text-white hover:bg-[#1F9A5B] text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Wallet className="h-4 w-4" strokeWidth={2} />
                  {t.dashboard.recordPayment}
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => onNavigate('calculator')}
                className="inline-flex items-center gap-2 h-10 px-4 rounded-xl bg-white text-[#103D2B] hover:bg-emerald-50 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
              >
                <Calculator className="h-4 w-4" strokeWidth={2} />
                {t.dashboard.openCalculator}
              </button>
            )}
          </div>
        </div>

        {/* Auto-synced Today Snapshot Strip */}
        <div className="relative mt-5 pt-4 border-t border-white/15 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          <div>
            <div className="text-emerald-200/80">{language === 'bn' ? 'আজকের তারিখ' : 'Live Date'}</div>
            <div className="mt-0.5 font-semibold text-white tabular-nums">{formatDateShort(todayIso, language)}</div>
          </div>
          <div>
            <div className="text-emerald-200/80">{language === 'bn' ? 'আজকে শেষ / ডিউ' : 'Ending Today'}</div>
            <div className="mt-0.5 font-semibold text-amber-200 tabular-nums">{formatNumber(metrics.dueTodayCount, language)}</div>
          </div>
          <div>
            <div className="text-emerald-200/80">{language === 'bn' ? 'আজকে আপডেট ক্যাম্পেইন' : 'Updated Today'}</div>
            <div className="mt-0.5 font-semibold text-white tabular-nums">{formatNumber(metrics.updatedTodayCount, language)}</div>
          </div>
          <div>
            <div className="text-emerald-200/80">{language === 'bn' ? 'আজকের পেমেন্ট' : 'Payments Today'}</div>
            <div className="mt-0.5 font-semibold text-white tabular-nums">{formatNumber(metrics.paymentsTodayCount, language)}</div>
          </div>
        </div>
      </section>

      {/* Primary Live Summary KPI Row */}
      <section className="grid grid-cols-2 xl:grid-cols-4 gap-3.5 sm:gap-5">
        <button
          type="button"
          onClick={() => onNavigate('campaigns')}
          className="text-left rounded-2xl bg-white dark:bg-[#121E19] border border-[#172B24]/8 dark:border-[#23372F] p-4 sm:p-5 hover:border-[#103D2B]/30 dark:hover:border-[#16804A]/50 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#5B6F67] dark:text-[#9EB3AA]">
              {t.dashboard.activeCampaigns}
            </span>
            <Megaphone className="h-4 w-4 text-[#103D2B] dark:text-emerald-400" strokeWidth={1.85} />
          </div>
          <div className="mt-3 text-2xl sm:text-3xl font-semibold tabular-nums tracking-tight">
            {formatNumber(metrics.totalCampaigns, language)}
          </div>
          <div className="mt-1 text-xs text-[#5B6F67] dark:text-[#8DA39A] tabular-nums">
            {formatNumber(metrics.activeCount, language)} {t.dashboard.totalTracked}
          </div>
        </button>

        {(() => {
          const totalSpendM = formatMoney(metrics.totalSpendUsd, fx, currencyView, language);
          const billDoneM = formatMoney(metrics.billDoneUsd, fx, currencyView, language);
          const billPendingM = formatMoney(metrics.billPendingUsd, fx, currencyView, language);
          return (
            <>
              <button
                type="button"
                onClick={() => onNavigate('campaigns')}
                className="text-left rounded-2xl bg-white dark:bg-[#121E19] border border-[#172B24]/8 dark:border-[#23372F] p-4 sm:p-5 hover:border-[#103D2B]/30 dark:hover:border-[#16804A]/50 transition-colors cursor-pointer"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-[#5B6F67] dark:text-[#9EB3AA]">
                    {t.dashboard.usdBalance} ({sym})
                  </span>
                  <Wallet className="h-4 w-4 text-[#16804A] dark:text-emerald-400" strokeWidth={1.85} />
                </div>
                <div className="mt-3 text-2xl sm:text-3xl font-semibold tabular-nums tracking-tight">
                  {totalSpendM.primary}
                </div>
                <div className="mt-1 text-xs text-[#5B6F67] dark:text-[#8DA39A] tabular-nums">
                  {totalSpendM.secondary}
                </div>
              </button>

              <button
                type="button"
                onClick={() => onNavigate('payments')}
                className="text-left rounded-2xl bg-white dark:bg-[#121E19] border border-[#172B24]/8 dark:border-[#23372F] p-4 sm:p-5 hover:border-[#16804A]/40 transition-colors cursor-pointer"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-[#16804A] dark:text-emerald-400">
                    {t.dashboard.billDoneLabel} ({sym})
                  </span>
                  <CheckCircle2 className="h-4 w-4 text-[#16804A] dark:text-emerald-400" strokeWidth={1.85} />
                </div>
                <div className="mt-3 text-2xl sm:text-3xl font-semibold tabular-nums text-[#16804A] dark:text-emerald-300">
                  {billDoneM.primary}
                </div>
                <div className="mt-1 text-xs text-[#5B6F67] dark:text-[#8DA39A] tabular-nums">
                  {formatNumber(metrics.billDoneCount, language)} ✓ · {billDoneM.secondary}
                </div>
              </button>

              <button
                type="button"
                onClick={() => onNavigate('payments')}
                className="text-left rounded-2xl bg-white dark:bg-[#121E19] border border-[#172B24]/8 dark:border-[#23372F] p-4 sm:p-5 hover:border-[#D92332]/40 transition-colors cursor-pointer"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-[#D92332] dark:text-rose-400">
                    {t.dashboard.billPendingLabel} ({sym})
                  </span>
                  <Clock className="h-4 w-4 text-[#D92332] dark:text-rose-400" strokeWidth={1.85} />
                </div>
                <div className="mt-3 text-2xl sm:text-3xl font-semibold tabular-nums text-[#D92332] dark:text-rose-300">
                  {billPendingM.primary}
                </div>
                <div className="mt-1 text-xs text-[#5B6F67] dark:text-[#8DA39A] tabular-nums">
                  {billPendingM.secondary}
                </div>
              </button>
            </>
          );
        })()}
      </section>

      {/* New / Old / Other Breakdown Table */}
      <section className="rounded-3xl bg-white dark:bg-[#121E19] border border-[#172B24]/8 dark:border-[#23372F] overflow-hidden">
        <div className="px-5 sm:px-6 py-4 border-b border-[#172B24]/7 dark:border-[#23372F] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-semibold tracking-tight">{t.dashboard.breakdownTitle}</h3>
            <p className="text-xs text-[#5B6F67] dark:text-[#9EB3AA] mt-0.5 tabular-nums">
              {t.dashboard.fxRateLabel}: {toLocaleDigits(`@ ৳${fx.toFixed(2)}`, language)}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('campaigns')}
            className="inline-flex items-center gap-1 text-xs font-semibold text-[#16804A] dark:text-emerald-400 hover:underline self-start sm:self-auto cursor-pointer"
          >
            {t.dashboard.viewAll}
            <ArrowUpRight className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-[#172B24]/8 dark:border-[#23372F] text-[12px] font-semibold text-[#5B6F67] dark:text-[#9EB3AA]">
                <th className="py-3 px-5">{t.dashboard.category}</th>
                <th className="py-3 px-4 text-right">{t.dashboard.count}</th>
                <th className="py-3 px-4 text-right">{t.dashboard.spend} ({sym})</th>
                <th className={`py-3 px-4 text-right ${isDollar ? 'text-[#103D2B] dark:text-emerald-300' : ''}`}>
                  {t.dashboard.remainingUsdCol}
                </th>
                <th className={`py-3 px-4 text-right ${!isDollar ? 'text-[#103D2B] dark:text-emerald-300' : ''}`}>
                  {t.dashboard.remainingBdtCol}
                </th>
                <th className="py-3 px-4 text-right">{t.dashboard.billDoneCol}</th>
                <th className="py-3 px-5 text-right">{t.dashboard.billDoneLabel} ({sym})</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#172B24]/6 dark:divide-[#23372F]">
              {metrics.breakdown.map((row) => (
                <tr key={row.type} className="hover:bg-[#F5F7F6] dark:hover:bg-[#1B2B24]/70">
                  <td className="py-3.5 px-5 font-semibold whitespace-nowrap">
                    {localizeCampaignType(row.type, language)}
                  </td>
                  <td className="py-3.5 px-4 text-right tabular-nums">
                    {formatNumber(row.count, language)}
                  </td>
                  <td className="py-3.5 px-4 text-right tabular-nums font-semibold">
                    {fmtPrimary(row.spendUsd)}
                  </td>
                  <td
                    className={`py-3.5 px-4 text-right tabular-nums ${
                      isDollar
                        ? 'font-semibold text-[#103D2B] dark:text-emerald-300 bg-[#16804A]/[0.06] dark:bg-emerald-500/10'
                        : 'text-[#5B6F67] dark:text-[#9EB3AA]'
                    }`}
                  >
                    {formatUsd(row.remainingUsd, language, false, true)}
                  </td>
                  <td
                    className={`py-3.5 px-4 text-right tabular-nums ${
                      !isDollar
                        ? 'font-semibold text-[#103D2B] dark:text-emerald-300 bg-[#16804A]/[0.06] dark:bg-emerald-500/10'
                        : 'text-[#5B6F67] dark:text-[#9EB3AA]'
                    }`}
                  >
                    {formatBdt(row.remainingBdt, language, false, true)}
                  </td>
                  <td className="py-3.5 px-4 text-right tabular-nums text-[#16804A] dark:text-emerald-300 font-semibold">
                    {formatNumber(row.billDoneCount, language)} ✓
                  </td>
                  <td className="py-3.5 px-5 text-right tabular-nums font-semibold text-[#16804A] dark:text-emerald-300">
                    {fmtPrimary(row.doneUsd)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Boost Summary Overview Section */}
      <section className="rounded-3xl bg-white dark:bg-[#121E19] border border-[#172B24]/8 dark:border-[#23372F] p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-semibold tracking-tight flex items-center gap-2">
              <Layers className="h-4.5 w-4.5 text-sky-600 dark:text-sky-400" />
              {t.dashboard.boostSummaryTitle}
            </h3>
            <p className="text-xs text-[#5B6F67] dark:text-[#9EB3AA] mt-0.5">
              {t.dashboard.boostSummarySub}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('campaigns')}
            className="inline-flex items-center gap-1 text-xs font-semibold text-sky-700 dark:text-sky-300 hover:underline self-start sm:self-auto cursor-pointer"
          >
            {t.dashboard.viewAll}
            <ArrowUpRight className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-8 gap-2.5">
          {[
            { label: t.dashboard.totalBoostsLabel, val: metrics.boostSummary.total, cls: 'text-[#172B24] dark:text-white bg-[#F5F7F6] dark:bg-[#1B2B24]' },
            { label: t.dashboard.boostDoneLabel, val: metrics.boostSummary.boostDone, cls: 'text-sky-800 dark:text-sky-200 bg-sky-500/10' },
            { label: t.dashboard.boostPendingLabel, val: metrics.boostSummary.boostPending, cls: 'text-[#8C610B] dark:text-amber-200 bg-[#D99A22]/12' },
            { label: t.dashboard.runningLabel, val: metrics.boostSummary.running, cls: 'text-[#103D2B] dark:text-emerald-200 bg-[#16804A]/12' },
            { label: t.dashboard.completedLabel, val: metrics.boostSummary.completed, cls: 'text-[#172B24] dark:text-[#EDF3F0] bg-[#103D2B]/8 dark:bg-white/10' },
            { label: t.dashboard.errorLabel, val: metrics.boostSummary.error, cls: 'text-[#B81B28] dark:text-rose-200 bg-[#D92332]/10' },
            { label: t.dashboard.pending7dLabel, val: metrics.boostSummary.pending7d, cls: 'text-[#B81B28] dark:text-rose-200 bg-[#D92332]/8' },
            { label: t.dashboard.alert1dLabel, val: metrics.boostSummary.alert1d, cls: 'text-[#8C610B] dark:text-amber-200 bg-[#D99A22]/10' },
          ].map((k) => (
            <div key={k.label} className={`rounded-2xl px-3.5 py-3 ${k.cls}`}>
              <div className="text-[11px] font-medium opacity-85 truncate">{k.label}</div>
              <div className="mt-1 text-xl font-semibold tabular-nums">
                {formatNumber(k.val, language)}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Team-wise Boost Status & Sources + Team Size Summary */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <div className="xl:col-span-7 rounded-3xl bg-white dark:bg-[#121E19] border border-[#172B24]/8 dark:border-[#23372F] overflow-hidden">
          <div className="px-5 sm:px-6 py-4 border-b border-[#172B24]/7 dark:border-[#23372F]">
            <h3 className="text-base font-semibold tracking-tight">{t.dashboard.teamWiseTitle}</h3>
            <p className="text-xs text-[#5B6F67] dark:text-[#9EB3AA] mt-0.5">{t.dashboard.teamWiseSub}</p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs min-w-[640px]">
              <thead>
                <tr className="bg-[#103D2B] text-white text-[11px] font-semibold">
                  <th className="py-2.5 px-4">{t.boost.teamLeader}</th>
                  <th className="py-2.5 px-2.5 text-right">{t.dashboard.count}</th>
                  <th className="py-2.5 px-2.5 text-right">{t.dashboard.mdSirSource}</th>
                  <th className="py-2.5 px-2.5 text-right">{t.dashboard.gshSource}</th>
                  <th className="py-2.5 px-2.5 text-right">{t.dashboard.personalSource}</th>
                  <th className="py-2.5 px-2.5 text-right">{t.dashboard.runningLabel}</th>
                  <th className="py-2.5 px-2.5 text-right">{t.dashboard.completedLabel}</th>
                  <th className="py-2.5 px-2.5 text-right">{t.dashboard.pending7dLabel}</th>
                  <th className="py-2.5 px-3 text-right">{t.dashboard.alert1dLabel}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#172B24]/6 dark:divide-[#23372F]">
                {metrics.teamWise.map((row) => (
                  <tr key={row.leader} className="hover:bg-[#F5F7F6] dark:hover:bg-[#1B2B24]/70">
                    <td className="py-3 px-4 font-semibold whitespace-nowrap">{row.leader}</td>
                    <td className="py-3 px-2.5 text-right tabular-nums font-semibold">{formatNumber(row.total, language)}</td>
                    <td className="py-3 px-2.5 text-right tabular-nums">{formatNumber(row.mdSir, language)}</td>
                    <td className="py-3 px-2.5 text-right tabular-nums">{formatNumber(row.gsh, language)}</td>
                    <td className="py-3 px-2.5 text-right tabular-nums">{formatNumber(row.personal, language)}</td>
                    <td className="py-3 px-2.5 text-right tabular-nums text-[#16804A] dark:text-emerald-300 font-semibold">{formatNumber(row.running, language)}</td>
                    <td className="py-3 px-2.5 text-right tabular-nums">{formatNumber(row.completed, language)}</td>
                    <td className="py-3 px-2.5 text-right tabular-nums text-[#D92332] dark:text-rose-300 font-semibold">{formatNumber(row.pending7d, language)}</td>
                    <td className="py-3 px-3 text-right tabular-nums text-[#B57B0E] dark:text-amber-300 font-semibold">{formatNumber(row.alert1d, language)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="xl:col-span-5 rounded-3xl bg-white dark:bg-[#121E19] border border-[#172B24]/8 dark:border-[#23372F] overflow-hidden">
          <div className="px-5 sm:px-6 py-4 border-b border-[#172B24]/7 dark:border-[#23372F]">
            <h3 className="text-base font-semibold tracking-tight flex items-center gap-2">
              <Users className="h-4 w-4 text-[#16804A]" />
              {t.dashboard.teamSizeTitle}
            </h3>
            <p className="text-xs text-[#5B6F67] dark:text-[#9EB3AA] mt-0.5">{t.dashboard.teamSizeSub}</p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs min-w-[460px]">
              <thead>
                <tr className="bg-[#0B5D35] text-white text-[11px] font-semibold">
                  <th className="py-2.5 px-3">{t.dashboard.rankCol}</th>
                  <th className="py-2.5 px-3">{t.boost.teamLeader}</th>
                  <th className="py-2.5 px-2.5 text-right">{t.dashboard.uniqueMembersCol}</th>
                  <th className="py-2.5 px-2.5 text-right">{t.dashboard.totalEntriesCol}</th>
                  <th className="py-2.5 px-2.5 text-right">{t.dashboard.duplicatesCol}</th>
                  <th className="py-2.5 px-2.5 text-right">{t.dashboard.teamShareCol}</th>
                  <th className="py-2.5 px-3">{t.dashboard.teamStatusCol}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#172B24]/6 dark:divide-[#23372F]">
                {metrics.teamSize.map((row) => (
                  <tr
                    key={row.leader}
                    className={row.isLargest ? 'bg-[#D99A22]/10 dark:bg-amber-500/10' : 'hover:bg-[#F5F7F6] dark:hover:bg-[#1B2B24]/70'}
                  >
                    <td className="py-3 px-3 tabular-nums font-semibold">#{toLocaleDigits(row.rank, language)}</td>
                    <td className="py-3 px-3 font-semibold whitespace-nowrap">{row.leader}</td>
                    <td className="py-3 px-2.5 text-right tabular-nums font-semibold text-[#103D2B] dark:text-emerald-300">{formatNumber(row.uniqueMembers, language)}</td>
                    <td className="py-3 px-2.5 text-right tabular-nums">{formatNumber(row.totalEntries, language)}</td>
                    <td className="py-3 px-2.5 text-right tabular-nums text-[#6B7F77]">{formatNumber(row.duplicatesMerged, language)}</td>
                    <td className="py-3 px-2.5 text-right tabular-nums">{toLocaleDigits(`${row.sharePct.toFixed(1)}%`, language)}</td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      {row.isLargest ? (
                        <span className="font-semibold text-[#8C610B] dark:text-amber-300">
                          {t.dashboard.largestTeamBadge}
                        </span>
                      ) : (
                        <span className="text-[#5B6F67] dark:text-[#9EB3AA]">
                          {t.dashboard.standardTeamBadge}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* SMS/Leads & Dollar Spend Horizontal Bar Charts */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="rounded-3xl bg-white dark:bg-[#121E19] border border-[#172B24]/8 dark:border-[#23372F] p-5 sm:p-6">
          <h3 className="text-base font-semibold tracking-tight">{t.dashboard.smsLeadsChartTitle}</h3>
          <p className="text-xs text-[#5B6F67] dark:text-[#9EB3AA] mt-0.5 mb-4">
            {t.dashboard.smsLeadsChartSub}
          </p>
          <div className="h-[290px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={smsChartData} layout="vertical" margin={{ top: 0, right: 16, left: 8, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={gridColor} horizontal={false} />
                <XAxis
                  type="number"
                  tick={{ fill: axisColor, fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) => toLocaleDigits(v, language)}
                />
                <YAxis
                  type="category"
                  dataKey="name"
                  width={118}
                  tick={{ fill: axisColor, fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  contentStyle={tooltipStyle}
                  formatter={(v: unknown, _name: unknown, props: { payload?: { adType?: string; resultsRaw?: string } }) => [
                    `${formatNumber(Number(v), language)} (${props?.payload?.adType || 'SMS / Messages'})`,
                    t.dashboard.leads,
                  ]}
                />
                <Bar dataKey="sms" fill="#103D2B" radius={[0, 6, 6, 0]} maxBarSize={18} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-4 pt-3 border-t border-[#172B24]/7 dark:border-[#23372F] space-y-1.5 max-h-[150px] overflow-y-auto gsh-scroll">
            {smsChartData.slice(0, 6).map((item, idx) => (
              <div key={`${item.name}-${idx}`} className="flex items-center justify-between text-xs gap-2">
                <span className="truncate font-medium">
                  {toLocaleDigits(idx + 1, language)}. {item.name}
                </span>
                <span className="flex items-center gap-2 shrink-0">
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#16804A]/10 text-[#103D2B] dark:text-emerald-300 font-semibold">
                    {item.adType}
                  </span>
                  <span className="tabular-nums font-semibold">
                    {item.resultsRaw || formatNumber(item.sms, language)}
                  </span>
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-3xl bg-white dark:bg-[#121E19] border border-[#172B24]/8 dark:border-[#23372F] p-5 sm:p-6">
          <h3 className="text-base font-semibold tracking-tight">{t.dashboard.dollarSpendChartTitle}</h3>
          <p className="text-xs text-[#5B6F67] dark:text-[#9EB3AA] mt-0.5 mb-4">
            {t.dashboard.dollarSpendChartSub}
          </p>
          <div className="h-[290px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={spendChartData} layout="vertical" margin={{ top: 0, right: 16, left: 8, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={gridColor} horizontal={false} />
                <XAxis
                  type="number"
                  tick={{ fill: axisColor, fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) => toLocaleDigits(`${sym}${v}`, language)}
                />
                <YAxis
                  type="category"
                  dataKey="name"
                  width={118}
                  tick={{ fill: axisColor, fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  contentStyle={tooltipStyle}
                  formatter={(v: unknown) => [
                    isDollar
                      ? formatUsd(Number(v), language, false, true)
                      : formatBdt(Number(v), language, false, true),
                    t.dashboard.spend,
                  ]}
                />
                <Bar dataKey="spend" fill="#16804A" radius={[0, 6, 6, 0]} maxBarSize={18} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </section>

      {/* Monthly Performance & Payment Status Row */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-8 rounded-3xl bg-white dark:bg-[#121E19] border border-[#172B24]/8 dark:border-[#23372F] p-5 sm:p-6">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-5">
            <div>
              <h3 className="text-base font-semibold tracking-tight">
                {t.dashboard.campaignPerformance}
              </h3>
              <p className="text-xs text-[#5B6F67] dark:text-[#9EB3AA] mt-0.5">
                {t.dashboard.monthlySpendVsReceived}
              </p>
            </div>
            <div className="inline-flex items-center p-1 rounded-xl bg-[#F5F7F6] dark:bg-[#1B2B24] self-start">
              {(['3m', '6m'] as const).map((opt) => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => setRange(opt)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    range === opt
                      ? 'bg-white dark:bg-[#103D2B] text-[#103D2B] dark:text-white shadow-xs'
                      : 'text-[#5B6F67] dark:text-[#9EB3AA]'
                  }`}
                >
                  {opt === '3m' ? t.dashboard.range3m : t.dashboard.range6m}
                </button>
              ))}
            </div>
          </div>

          <div className="h-[240px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartData} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                <defs>
                  <linearGradient id="gshReceivedGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#16804A" stopOpacity={0.28} />
                    <stop offset="95%" stopColor="#16804A" stopOpacity={0.02} />
                  </linearGradient>
                  <linearGradient id="gshSpendGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#103D2B" stopOpacity={0.2} />
                    <stop offset="95%" stopColor="#103D2B" stopOpacity={0.01} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                <XAxis dataKey="label" tick={{ fill: axisColor, fontSize: 12 }} axisLine={false} tickLine={false} />
                <YAxis
                  tick={{ fill: axisColor, fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) => toLocaleDigits(`${sym}${v}`, language)}
                />
                <Tooltip
                  contentStyle={tooltipStyle}
                  formatter={(value: unknown, name: unknown) => [
                    isDollar
                      ? formatUsd(Number(value), language, false, true)
                      : formatBdt(Number(value), language, false, true),
                    String(name) === 'received' ? t.dashboard.received : t.dashboard.spend,
                  ]}
                />
                <Area type="monotone" dataKey="received" stroke="#16804A" strokeWidth={2.5} fill="url(#gshReceivedGrad)" />
                <Area
                  type="monotone"
                  dataKey="spend"
                  stroke={theme === 'dark' ? '#6EE7B7' : '#103D2B'}
                  strokeWidth={2}
                  strokeDasharray="4 4"
                  fill="url(#gshSpendGrad)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-4 rounded-3xl bg-white dark:bg-[#121E19] border border-[#172B24]/8 dark:border-[#23372F] p-5 sm:p-6 flex flex-col">
          <h3 className="text-base font-semibold tracking-tight">{t.dashboard.paymentStatusOverview}</h3>
          <p className="text-xs text-[#5B6F67] dark:text-[#9EB3AA] mt-0.5 tabular-nums">
            {formatNumber(payments.length, language)} {t.payments.invoicesRecorded}
          </p>

          <div className="h-[180px] w-full my-2">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={pieData} dataKey="value" nameKey="name" innerRadius={52} outerRadius={76} paddingAngle={3} stroke="none">
                  {pieData.map((entry) => (
                    <Cell key={entry.name} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip
                  contentStyle={tooltipStyle}
                  formatter={(value: unknown) =>
                    isDollar
                      ? formatUsd(Number(value), language, false, true)
                      : formatBdt(Number(value), language, false, true)
                  }
                />
              </PieChart>
            </ResponsiveContainer>
          </div>

          <div className="mt-auto space-y-2 pt-2 border-t border-[#172B24]/7 dark:border-[#23372F]">
            {pieData.map((item) => (
              <div key={item.name} className="flex items-center justify-between text-xs">
                <span className="inline-flex items-center gap-2 font-medium">
                  <span className="h-2.5 w-2.5 rounded-sm shrink-0" style={{ backgroundColor: item.color }} />
                  {item.name}
                  <span className="text-[#788C84] tabular-nums">({formatNumber(item.count, language)})</span>
                </span>
                <span className="font-semibold tabular-nums">{fmtPrimary(item.usdValue)}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Bottom Row: Recent Activities + Quick Access */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 rounded-3xl bg-white dark:bg-[#121E19] border border-[#172B24]/8 dark:border-[#23372F] p-5 sm:p-6">
          <div className="flex items-center justify-between pb-4 border-b border-[#172B24]/7 dark:border-[#23372F]">
            <h3 className="text-base font-semibold tracking-tight">{t.dashboard.recentActivities}</h3>
            {isAdmin && (
              <button
                type="button"
                onClick={() => onOpenAdminTab('audit')}
                className="text-xs font-semibold text-[#16804A] dark:text-emerald-400 hover:underline cursor-pointer"
              >
                {t.dashboard.viewAll}
              </button>
            )}
          </div>
          {recentActivities.length === 0 ? (
            <p className="py-8 text-sm text-[#5B6F67] dark:text-[#9EB3AA]">{t.dashboard.noActivities}</p>
          ) : (
            <div className="divide-y divide-[#172B24]/7 dark:divide-[#23372F]">
              {recentActivities.slice(0, 5).map((act) => (
                <div key={act.id} className="py-3.5 flex items-start gap-3">
                  <Clock className="h-4 w-4 text-[#16804A] dark:text-emerald-400 shrink-0 mt-0.5" strokeWidth={1.85} />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm leading-snug">{act.summary}</p>
                    <div className="mt-1 text-xs text-[#6B7F77] dark:text-[#8DA39A] flex items-center gap-2 flex-wrap">
                      <span>{act.actorName}</span>
                      <span aria-hidden="true">·</span>
                      <span>{localizeModule(act.module, language)}</span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">{formatDateTime(act.timestamp, language)}</span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-5 rounded-3xl bg-white dark:bg-[#121E19] border border-[#172B24]/8 dark:border-[#23372F] p-5 sm:p-6">
          <h3 className="text-base font-semibold tracking-tight pb-4 border-b border-[#172B24]/7 dark:border-[#23372F]">
            {t.dashboard.quickAccess}
          </h3>
          <div className="grid grid-cols-2 gap-2.5 pt-4">
            {[
              { id: 'team_leaders' as NavSection, label: language === 'bn' ? 'টিম (Team)' : 'Team', Icon: Users, color: 'text-[#103D2B] dark:text-emerald-300' },
              { id: 'bill_status' as NavSection, label: language === 'bn' ? 'বিল ডান (Bill Done)' : 'Bill Done', Icon: CheckCircle2, color: 'text-[#16804A] dark:text-emerald-400' },
              { id: 'boost_status' as NavSection, label: language === 'bn' ? 'বুস্ট ডান (Boost Done)' : 'Boost Done', Icon: Zap, color: 'text-[#0284C7] dark:text-sky-400' },
              { id: 'sms_leads' as NavSection, label: language === 'bn' ? 'SMS / লিডস' : 'SMS/Leads', Icon: MessageSquare, color: 'text-[#7C3AED] dark:text-violet-400' },
              { id: 'contact_info' as NavSection, label: language === 'bn' ? 'যোগাযোগ তথ্য' : 'Contact Info', Icon: PhoneCall, color: 'text-[#D99A22]' },
              { id: 'add_member' as NavSection, label: language === 'bn' ? 'নতুন সদস্য (Add Member)' : 'Add Member', Icon: UserPlus, color: 'text-[#D92332] dark:text-rose-400' },
              { id: 'whole_app_sync' as NavSection, label: language === 'bn' ? 'পুরো অ্যাপ আপডেট (Link Data)' : 'Link Data for Whole App Update', Icon: Layers, color: 'text-[#16804A] dark:text-emerald-300', wide: true },
            ].map(({ id, label, Icon, color, wide }) => (
              <button
                key={id}
                type="button"
                onClick={() => onNavigate(id)}
                className={`flex items-center gap-2.5 rounded-2xl bg-[#F5F7F6] dark:bg-[#1B2B24] p-3.5 hover:bg-[#103D2B]/8 transition-colors cursor-pointer text-left ${
                  wide ? 'col-span-2' : ''
                }`}
              >
                <Icon className={`h-5 w-5 shrink-0 ${color}`} strokeWidth={1.85} />
                <span className="text-xs sm:text-sm font-semibold leading-tight">{label}</span>
              </button>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
