import React, { useMemo, useState } from 'react';
import {
  Search,
  AlertTriangle,
  CheckCircle2,
  Activity,
  ClipboardList,
  Pencil,
  RotateCcw,
  ArrowUpDown,
  Bell,
} from 'lucide-react';
import type {
  BillStatus,
  BoostUpdateStatus,
  Campaign,
  CurrencyView,
  FinancialSettings,
  Language,
} from '../types/gsh';
import {
  getCopy,
  localizeBoostStatus,
  localizeCampaignType,
} from '../lib/i18n';
import {
  formatBdt,
  formatDateShort,
  formatNumber,
  formatUsd,
  toLocaleDigits,
} from '../lib/format';
import { computeCampaignDerived } from '../lib/calculations';
import { PhoneQuickActions, SafeExternalActionLink } from './ContactActions';

interface BoostProblemLogViewProps {
  campaigns: Campaign[];
  settings: FinancialSettings;
  language: Language;
  currencyView: CurrencyView;
  isAdmin: boolean;
  onEditCampaign: (campaign: Campaign) => void;
  onToggleBillStatus: (campaign: Campaign, nextDone: boolean) => void;
  onToggleBoostDone: (campaign: Campaign, nextDone: boolean) => void;
  onOpenNotifyModal: (campaign: Campaign) => void;
}

export function BoostProblemLogView({
  campaigns,
  settings,
  language,
  currencyView,
  isAdmin,
  onEditCampaign,
  onToggleBillStatus,
  onToggleBoostDone,
  onOpenNotifyModal,
}: BoostProblemLogViewProps) {
  const t = getCopy(language);
  const pl = t.problemLog;
  const b = t.boost;
  const isDollar = currencyView === 'usd';

  const [query, setQuery] = useState('');
  const [teamLeaderFilter, setTeamLeaderFilter] = useState('all');
  const [billFilter, setBillFilter] = useState<'all' | BillStatus>('all');
  const [boostFilter, setBoostFilter] = useState<'all' | BoostUpdateStatus>('all');
  const [boostDoneFilter, setBoostDoneFilter] = useState<'all' | 'done' | 'pending'>('all');
  const [problemsOnly, setProblemsOnly] = useState(false);
  const [sortBy, setSortBy] = useState<'created_asc' | 'created_desc' | 'start_asc' | 'start_desc'>(
    'created_asc'
  );

  const teamLeaders = useMemo(() => {
    const set = new Set<string>();
    campaigns.forEach((c) => {
      const leader = (c.teamLeader || c.owner || '').trim();
      if (leader) set.add(leader);
    });
    return Array.from(set).sort((a, z) => a.localeCompare(z));
  }, [campaigns]);

  const stats = useMemo(() => {
    let activeCount = 0;
    let errorCount = 0;
    let doneCount = 0;
    campaigns.forEach((c) => {
      if (c.boostStatus === 'active') activeCount += 1;
      if (c.boostStatus === 'error' || (c.problem && c.problem.trim().length > 0)) {
        errorCount += 1;
      }
      if (c.billStatus === 'done') doneCount += 1;
    });
    return {
      total: campaigns.length,
      active: activeCount,
      errors: errorCount,
      done: doneCount,
    };
  }, [campaigns]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = campaigns.filter((c) => {
      const leader = (c.teamLeader || c.owner || '').trim();
      if (teamLeaderFilter !== 'all' && leader !== teamLeaderFilter) return false;
      if (billFilter !== 'all' && c.billStatus !== billFilter) return false;
      if (boostFilter !== 'all' && c.boostStatus !== boostFilter) return false;
      if (boostDoneFilter === 'done' && !c.boostDone) return false;
      if (boostDoneFilter === 'pending' && c.boostDone) return false;
      const hasProblem = Boolean(c.problem && c.problem.trim().length > 0);
      if (problemsOnly && !hasProblem && c.boostStatus !== 'error') return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.nameBn.toLowerCase().includes(q) ||
        c.mobileNo.toLowerCase().includes(q) ||
        leader.toLowerCase().includes(q) ||
        (c.adType || '').toLowerCase().includes(q) ||
        c.problem.toLowerCase().includes(q) ||
        c.solution.toLowerCase().includes(q) ||
        c.adCreativeId.toLowerCase().includes(q) ||
        c.boostNo.toLowerCase().includes(q)
      );
    });
    const getCreatedTime = (c: Campaign, fallbackIdx: number) => {
      const ts = c.createdAt ? Date.parse(c.createdAt) : NaN;
      return Number.isFinite(ts) ? ts : fallbackIdx;
    };
    const indexMap = new Map(campaigns.map((c, i) => [c.id, i]));
    return [...list].sort((a, z) => {
      if (sortBy === 'created_asc') {
        return getCreatedTime(a, indexMap.get(a.id) ?? 0) - getCreatedTime(z, indexMap.get(z.id) ?? 0);
      }
      if (sortBy === 'created_desc') {
        return getCreatedTime(z, indexMap.get(z.id) ?? 0) - getCreatedTime(a, indexMap.get(a.id) ?? 0);
      }
      if (sortBy === 'start_asc') return (a.startDate || '').localeCompare(z.startDate || '');
      return (z.startDate || '').localeCompare(a.startDate || '');
    });
  }, [campaigns, query, teamLeaderFilter, billFilter, boostFilter, boostDoneFilter, problemsOnly, sortBy]);

  const hasActiveFilters =
    query.trim() !== '' ||
    teamLeaderFilter !== 'all' ||
    billFilter !== 'all' ||
    boostFilter !== 'all' ||
    boostDoneFilter !== 'all' ||
    problemsOnly;

  const resetFilters = () => {
    setQuery('');
    setTeamLeaderFilter('all');
    setBillFilter('all');
    setBoostFilter('all');
    setBoostDoneFilter('all');
    setProblemsOnly(false);
  };

  const getBoostStatusClass = (status: BoostUpdateStatus) => {
    switch (status) {
      case 'active':
        return 'bg-[#16804A]/12 text-[#103D2B] dark:bg-[#16804A]/25 dark:text-emerald-300';
      case 'recently_completed':
        return 'bg-[#D99A22]/14 text-[#8C610B] dark:bg-[#D99A22]/25 dark:text-amber-200';
      case 'completed':
        return 'bg-[#103D2B]/10 text-[#103D2B] dark:bg-white/10 dark:text-[#EDF3F0]';
      case 'error':
        return 'bg-[#D92332]/12 text-[#B81B28] dark:bg-rose-500/20 dark:text-rose-300';
      default:
        return 'bg-[#172B24]/8 text-[#52655E] dark:bg-white/8 dark:text-[#9EB3AA]';
    }
  };

  return (
    <div className="gsh-page-enter space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight">{pl.title}</h2>
          <p className="mt-1 text-sm text-[#5B6F67] dark:text-[#9EB3AA]">{pl.subtitle}</p>
        </div>
        <div className="text-xs font-medium text-[#5B6F67] dark:text-[#9EB3AA] tabular-nums">
          {t.dashboard.fxRateLabel}: {formatBdt(settings.usdToBdtRate, language, false, true)}
        </div>
      </div>

      {/* 4 KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="rounded-2xl bg-white dark:bg-[#121E19] border border-[#172B24]/8 dark:border-[#23372F] p-4 sm:p-5">
          <div className="flex items-center justify-between text-[#5B6F67] dark:text-[#9EB3AA]">
            <span className="text-xs font-medium">{pl.summaryTotal}</span>
            <ClipboardList className="h-4 w-4 text-[#103D2B] dark:text-emerald-400" strokeWidth={1.85} />
          </div>
          <div className="mt-2 text-2xl font-semibold tabular-nums">
            {formatNumber(stats.total, language)}
          </div>
        </div>

        <div className="rounded-2xl bg-white dark:bg-[#121E19] border border-[#172B24]/8 dark:border-[#23372F] p-4 sm:p-5">
          <div className="flex items-center justify-between text-[#5B6F67] dark:text-[#9EB3AA]">
            <span className="text-xs font-medium">{pl.summaryActive}</span>
            <Activity className="h-4 w-4 text-[#16804A] dark:text-emerald-400" strokeWidth={1.85} />
          </div>
          <div className="mt-2 text-2xl font-semibold text-[#16804A] dark:text-emerald-400 tabular-nums">
            {formatNumber(stats.active, language)}
          </div>
        </div>

        <div className="rounded-2xl bg-white dark:bg-[#121E19] border border-[#172B24]/8 dark:border-[#23372F] p-4 sm:p-5">
          <div className="flex items-center justify-between text-[#5B6F67] dark:text-[#9EB3AA]">
            <span className="text-xs font-medium">{pl.summaryErrors}</span>
            <AlertTriangle className="h-4 w-4 text-[#D92332] dark:text-rose-400" strokeWidth={1.85} />
          </div>
          <div className="mt-2 text-2xl font-semibold text-[#D92332] dark:text-rose-400 tabular-nums">
            {formatNumber(stats.errors, language)}
          </div>
        </div>

        <div className="rounded-2xl bg-white dark:bg-[#121E19] border border-[#172B24]/8 dark:border-[#23372F] p-4 sm:p-5">
          <div className="flex items-center justify-between text-[#5B6F67] dark:text-[#9EB3AA]">
            <span className="text-xs font-medium">{pl.summaryDone}</span>
            <CheckCircle2 className="h-4 w-4 text-[#16804A] dark:text-emerald-400" strokeWidth={1.85} />
          </div>
          <div className="mt-2 text-2xl font-semibold tabular-nums">
            {formatNumber(stats.done, language)}
          </div>
        </div>
      </div>

      {/* Filters Toolbar */}
      <div className="rounded-2xl bg-white dark:bg-[#121E19] border border-[#172B24]/8 dark:border-[#23372F] p-3.5 sm:p-4 flex flex-col xl:flex-row gap-3">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="h-4 w-4 text-[#788C84] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={pl.searchPlaceholder}
            className="w-full h-10 pl-10 pr-4 rounded-xl bg-[#F5F7F6] dark:bg-[#1B2B24] text-sm outline-none border border-transparent focus:border-[#16804A]"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex items-center gap-1.5 h-10 px-3 rounded-xl bg-[#F5F7F6] dark:bg-[#1B2B24] text-xs font-semibold">
            <ArrowUpDown className="h-3.5 w-3.5 text-[#16804A]" />
            <select
              value={sortBy}
              onChange={(e) =>
                setSortBy(e.target.value as 'created_asc' | 'created_desc' | 'start_asc' | 'start_desc')
              }
              aria-label={b.sortSerialLabel}
              className="bg-transparent outline-none cursor-pointer text-xs font-semibold"
            >
              <option value="created_asc">{b.sortOldestFirst}</option>
              <option value="created_desc">{b.sortNewestFirst}</option>
              <option value="start_asc">{b.sortStartAsc}</option>
              <option value="start_desc">{b.sortStartDesc}</option>
            </select>
          </label>
          <select
            value={teamLeaderFilter}
            onChange={(e) => setTeamLeaderFilter(e.target.value)}
            aria-label={b.teamLeader}
            className="h-10 px-3 rounded-xl bg-[#F5F7F6] dark:bg-[#1B2B24] text-xs font-semibold outline-none cursor-pointer"
          >
            <option value="all">{pl.allLeaders}</option>
            {teamLeaders.map((leader) => (
              <option key={leader} value={leader}>
                {leader}
              </option>
            ))}
          </select>

          <select
            value={boostDoneFilter}
            onChange={(e) => setBoostDoneFilter(e.target.value as 'all' | 'done' | 'pending')}
            aria-label={b.boostDone}
            className="h-10 px-3 rounded-xl bg-sky-500/10 text-sky-800 dark:text-sky-200 text-xs font-semibold outline-none cursor-pointer"
          >
            <option value="all">{b.boostDone}: {b.filterAll}</option>
            <option value="done">✓ {b.boostDone}</option>
            <option value="pending">□ {b.boostPending}</option>
          </select>

          <select
            value={billFilter}
            onChange={(e) => setBillFilter(e.target.value as 'all' | BillStatus)}
            aria-label={b.billStatus}
            className="h-10 px-3 rounded-xl bg-[#16804A]/10 text-[#103D2B] dark:text-emerald-200 text-xs font-semibold outline-none cursor-pointer"
          >
            <option value="all">{pl.allBillStatuses}</option>
            <option value="done">✓ {b.billDone}</option>
            <option value="pending">□ {b.billPending}</option>
          </select>

          <select
            value={boostFilter}
            onChange={(e) => setBoostFilter(e.target.value as 'all' | BoostUpdateStatus)}
            aria-label={b.boostStatus}
            className="h-10 px-3 rounded-xl bg-[#F5F7F6] dark:bg-[#1B2B24] text-xs font-semibold outline-none cursor-pointer"
          >
            <option value="all">{pl.allBoostStatuses}</option>
            <option value="active">{b.statusActive}</option>
            <option value="recently_completed">{b.statusRecentlyCompleted}</option>
            <option value="completed">{b.statusCompleted}</option>
            <option value="inactive">{b.statusInactive}</option>
            <option value="error">{b.statusError}</option>
          </select>

          <button
            type="button"
            onClick={() => setProblemsOnly((prev) => !prev)}
            className={`h-10 px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
              problemsOnly
                ? 'bg-[#D92332] text-white'
                : 'bg-[#F5F7F6] dark:bg-[#1B2B24] text-[#B81B28] dark:text-rose-300 hover:bg-[#D92332]/10'
            }`}
          >
            <AlertTriangle className="h-3.5 w-3.5" />
            {pl.hasProblemOnly}
          </button>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="h-10 px-3 rounded-xl text-xs font-medium text-[#5B6F67] dark:text-[#9EB3AA] hover:bg-[#172B24]/6 dark:hover:bg-white/6 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              {t.campaigns.resetFilters}
            </button>
          )}
        </div>
      </div>

      {/* Empty State */}
      {filtered.length === 0 ? (
        <div className="rounded-3xl bg-white dark:bg-[#121E19] border border-[#172B24]/8 dark:border-[#23372F] px-6 py-16 text-center">
          <AlertTriangle className="mx-auto h-8 w-8 text-[#7D8F88]" strokeWidth={1.6} />
          <p className="mt-3 text-sm text-[#5B6F67] dark:text-[#9EB3AA]">{pl.noResults}</p>
        </div>
      ) : (
        <>
          {/* Desktop Full Problem Log Table */}
          <div className="hidden lg:block rounded-3xl bg-white dark:bg-[#121E19] border border-[#172B24]/8 dark:border-[#23372F] overflow-hidden">
            <div className="overflow-x-auto gsh-scroll">
              <table className="w-full text-left border-collapse min-w-[1480px]">
                <thead>
                  <tr className="bg-[#103D2B] text-white text-[11px] font-semibold">
                    <th className="py-3 px-3 whitespace-nowrap">{b.sl}</th>
                    <th className="py-3 px-3 whitespace-nowrap">{t.campaigns.campaign}</th>
                    <th className="py-3 px-3 whitespace-nowrap">{b.mobileNo}</th>
                    <th className="py-3 px-3 whitespace-nowrap">{b.teamLeader}</th>
                    <th className="py-3 px-3 whitespace-nowrap">{b.boostNo}</th>
                    <th className="py-3 px-3 whitespace-nowrap">{b.adType}</th>
                    <th className="py-3 px-3 whitespace-nowrap text-right">{b.smsLeads}</th>
                    <th className="py-3 px-3 whitespace-nowrap bg-sky-900">{b.boostDone}</th>
                    <th className="py-3 px-3 whitespace-nowrap bg-sky-900">{b.boostStatus}</th>
                    <th className="py-3 px-3 whitespace-nowrap bg-[#0B5D35]">{b.billStatus}</th>
                    <th className="py-3 px-3 whitespace-nowrap">{b.type}</th>
                    <th className="py-3 px-3 whitespace-nowrap">{b.startDate}</th>
                    <th className="py-3 px-3 whitespace-nowrap">{b.endDate}</th>
                    <th className="py-3 px-3 whitespace-nowrap text-right">{t.campaigns.spend}</th>
                    <th className="py-3 px-3 whitespace-nowrap text-right">{b.billBdt}</th>
                    <th className="py-3 px-3 whitespace-nowrap min-w-[170px]">{b.problem}</th>
                    <th className="py-3 px-3 whitespace-nowrap min-w-[170px]">{b.solution}</th>
                    <th className="py-3 px-3 whitespace-nowrap">{b.fbPage}</th>
                    <th className="py-3 px-3 whitespace-nowrap">{b.boostPostLink}</th>
                    <th className="py-3 px-3 whitespace-nowrap">{b.creativeId}</th>
                    {isAdmin && (
                      <th className="py-3 px-3 whitespace-nowrap text-right">{t.campaigns.actions}</th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#172B24]/7 dark:divide-[#23372F] text-xs">
                  {filtered.map((c, idx) => {
                    const derived = computeCampaignDerived(c, settings);
                    const isBillDone = c.billStatus === 'done';
                    const hasProblem = Boolean(c.problem && c.problem.trim().length > 0);
                    const displayName = language === 'bn' ? c.nameBn || c.name : c.name;
                    const leader = c.teamLeader || c.owner || '—';
                    return (
                      <tr
                        key={c.id}
                        className={`transition-colors ${
                          isBillDone
                            ? 'bg-[#16804A]/[0.07] dark:bg-[#16804A]/[0.14] hover:bg-[#16804A]/[0.11]'
                            : 'hover:bg-[#F5F7F6] dark:hover:bg-[#1B2B24]/70'
                        }`}
                      >
                        <td className="py-3 px-3 tabular-nums text-[#5B6F67] dark:text-[#9EB3AA]">
                          {toLocaleDigits(idx + 1, language)}
                        </td>
                        <td className="py-3 px-3 font-semibold text-[#172B24] dark:text-white whitespace-nowrap">
                          {displayName}
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          <PhoneQuickActions phone={c.mobileNo} language={language} compact />
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap text-[#395047] dark:text-[#C5D5CE]">
                          {leader}
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap font-medium">
                          {c.boostNo ? toLocaleDigits(c.boostNo, language) : '—'}
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap text-[11px] font-medium text-[#103D2B] dark:text-emerald-300">
                          {c.adType || 'SMS / Messages'}
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap text-right tabular-nums font-semibold">
                          {c.resultsRaw && c.resultsRaw !== String(c.smsLeads || c.leads || 0)
                            ? c.resultsRaw
                            : formatNumber(c.smsLeads || c.leads, language)}
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap bg-sky-500/[0.04]">
                          <div className="inline-flex items-center gap-1.5">
                            {isAdmin ? (
                              <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                                <input
                                  type="checkbox"
                                  checked={Boolean(c.boostDone)}
                                  onChange={(e) => onToggleBoostDone(c, e.target.checked)}
                                  className="h-4 w-4 rounded accent-sky-600 cursor-pointer"
                                />
                                <span className={`text-[11px] font-semibold ${c.boostDone ? 'text-sky-700 dark:text-sky-300' : 'text-[#6B7F77]'}`}>
                                  {c.boostDone ? 'Done' : 'Pending'}
                                </span>
                              </label>
                            ) : (
                              <span className={`text-[11px] font-semibold ${c.boostDone ? 'text-sky-700 dark:text-sky-300' : 'text-[#6B7F77]'}`}>
                                {c.boostDone ? '✓ Done' : '□ Pending'}
                              </span>
                            )}
                            {isAdmin && (
                              <button
                                type="button"
                                onClick={() => onOpenNotifyModal(c)}
                                title={b.notifyBtn}
                                className="p-1 rounded text-sky-700 dark:text-sky-300 hover:bg-sky-600/15 cursor-pointer"
                              >
                                <Bell className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap bg-sky-500/[0.04]">
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold ${getBoostStatusClass(
                              c.boostStatus
                            )}`}
                          >
                            {localizeBoostStatus(c.boostStatus, language)}
                          </span>
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap bg-[#16804A]/[0.05]">
                          {isAdmin ? (
                            <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                              <input
                                type="checkbox"
                                checked={isBillDone}
                                onChange={(e) => onToggleBillStatus(c, e.target.checked)}
                                className="h-4.5 w-4.5 rounded accent-[#16804A] cursor-pointer"
                              />
                              <span
                                className={`text-[11px] font-semibold ${
                                  isBillDone
                                    ? 'text-[#103D2B] dark:text-emerald-300'
                                    : 'text-[#8C610B] dark:text-amber-200'
                                }`}
                              >
                                {isBillDone ? (language === 'bn' ? '✓ Bill Done' : '✓ Bill Done') : b.billPending}
                              </span>
                            </label>
                          ) : (
                            <span
                              className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold ${
                                isBillDone
                                  ? 'bg-[#16804A]/15 text-[#103D2B] dark:text-emerald-300'
                                  : 'bg-[#D99A22]/15 text-[#8C610B] dark:text-amber-200'
                              }`}
                            >
                              {isBillDone ? '✓ Bill Done' : b.billPending}
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap font-medium text-[#103D2B] dark:text-emerald-300">
                          {localizeCampaignType(c.campaignType, language)}
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap tabular-nums">
                          {formatDateShort(c.startDate, language)}
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap tabular-nums">
                          {c.hasNoEndDate ? b.noEndDate : formatDateShort(c.endDate, language)}
                        </td>
                        <td
                          className={`py-3 px-3 whitespace-nowrap text-right tabular-nums ${
                            isDollar
                              ? 'font-bold text-[#103D2B] dark:text-emerald-300 bg-[#16804A]/[0.06] dark:bg-emerald-500/10'
                              : 'text-[#5B6F67] dark:text-[#9EB3AA]'
                          }`}
                        >
                          {formatUsd(c.spendUsd, language, false, true)}
                        </td>
                        <td
                          className={`py-3 px-3 whitespace-nowrap text-right tabular-nums ${
                            !isDollar
                              ? 'font-bold text-[#103D2B] dark:text-emerald-300 bg-[#16804A]/[0.06] dark:bg-emerald-500/10'
                              : 'text-[#5B6F67] dark:text-[#9EB3AA]'
                          }`}
                        >
                          {formatBdt(derived.billBdt, language, false, true)}
                        </td>
                        <td
                          className={`py-3 px-3 max-w-[220px] ${
                            hasProblem
                              ? 'bg-[#D92332]/[0.08] text-[#9E1723] dark:bg-rose-500/15 dark:text-rose-200 font-medium'
                              : 'text-[#8A9E96]'
                          }`}
                        >
                          {hasProblem ? c.problem : '—'}
                        </td>
                        <td className="py-3 px-3 max-w-[220px] text-[#395047] dark:text-[#C5D5CE]">
                          {c.solution && c.solution.trim() ? c.solution : '—'}
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          <SafeExternalActionLink url={c.facebookPageLink} label={b.openLink} facebook compact />
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          <SafeExternalActionLink url={c.boostPostLink} label={b.openLink} compact />
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap font-mono text-[11px] text-[#52655E] dark:text-[#9EB3AA]">
                          {c.adCreativeId || '—'}
                        </td>
                        {isAdmin && (
                          <td className="py-3 px-3 whitespace-nowrap text-right">
                            <button
                              type="button"
                              onClick={() => onEditCampaign(c)}
                              className="inline-flex items-center gap-1 px-2.5 h-8 rounded-lg bg-[#103D2B]/8 hover:bg-[#103D2B] hover:text-white dark:bg-[#16804A]/20 dark:hover:bg-[#16804A] text-[11px] font-semibold transition-colors cursor-pointer"
                            >
                              <Pencil className="h-3 w-3" />
                              {t.common.edit}
                            </button>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Mobile / Tablet Record Cards */}
          <div className="lg:hidden space-y-3">
            {filtered.map((c, idx) => {
              const derived = computeCampaignDerived(c, settings);
              const isBillDone = c.billStatus === 'done';
              const hasProblem = Boolean(c.problem && c.problem.trim().length > 0);
              const displayName = language === 'bn' ? c.nameBn || c.name : c.name;
              const leader = c.teamLeader || c.owner || '—';
              return (
                <div
                  key={c.id}
                  className={`rounded-2xl border p-4 space-y-3 ${
                    isBillDone
                      ? 'bg-[#16804A]/[0.06] dark:bg-[#16804A]/[0.12] border-[#16804A]/25'
                      : 'bg-white dark:bg-[#121E19] border-[#172B24]/8 dark:border-[#23372F]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-[11px] font-medium text-[#5B6F67] dark:text-[#9EB3AA] tabular-nums">
                        #{toLocaleDigits(idx + 1, language)} · {localizeCampaignType(c.campaignType, language)} · {c.boostNo ? toLocaleDigits(c.boostNo, language) : '—'}
                      </div>
                      <h3 className="mt-0.5 text-base font-semibold truncate">{displayName}</h3>
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[#5B6F67] dark:text-[#9EB3AA]">
                        <PhoneQuickActions phone={c.mobileNo} language={language} compact />
                        <span>· {leader}</span>
                      </div>
                    </div>
                    <span
                      className={`shrink-0 px-2.5 py-1 rounded-lg text-[11px] font-semibold ${getBoostStatusClass(
                        c.boostStatus
                      )}`}
                    >
                      {localizeBoostStatus(c.boostStatus, language)}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div className="rounded-xl bg-sky-500/[0.08] px-3 py-2 flex items-center justify-between">
                      {isAdmin ? (
                        <label className="inline-flex items-center gap-1.5 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={Boolean(c.boostDone)}
                            onChange={(e) => onToggleBoostDone(c, e.target.checked)}
                            className="h-4 w-4 accent-sky-600"
                          />
                          <span className="font-semibold text-sky-800 dark:text-sky-200 text-[11px]">
                            {b.boostDone}
                          </span>
                        </label>
                      ) : (
                        <span className="font-semibold text-sky-800 dark:text-sky-200 text-[11px]">
                          {c.boostDone ? `✓ ${b.boostDone}` : `□ ${b.boostPending}`}
                        </span>
                      )}
                      {isAdmin && (
                        <button
                          type="button"
                          onClick={() => onOpenNotifyModal(c)}
                          className="p-1 text-sky-700 dark:text-sky-300"
                          aria-label={b.notifyBtn}
                        >
                          <Bell className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                    <div className="rounded-xl bg-[#16804A]/[0.08] px-3 py-2 flex items-center justify-between">
                      {isAdmin ? (
                        <label className="inline-flex items-center gap-1.5 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={isBillDone}
                            onChange={(e) => onToggleBillStatus(c, e.target.checked)}
                            className="h-4 w-4 accent-[#16804A]"
                          />
                          <span className="font-semibold text-[#103D2B] dark:text-emerald-200 text-[11px]">
                            {isBillDone ? b.billDone : b.billPending}
                          </span>
                        </label>
                      ) : (
                        <span className="font-semibold text-[#103D2B] dark:text-emerald-200 text-[11px]">
                          {isBillDone ? `✓ ${b.billDone}` : `□ ${b.billPending}`}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2 pt-2 border-t border-[#172B24]/8 dark:border-[#23372F] text-xs">
                    <div>
                      <div className="text-[11px] text-[#6B7F77] dark:text-[#8DA39A]">{t.campaigns.spend}</div>
                      <div className={`tabular-nums ${isDollar ? 'font-bold text-[#103D2B] dark:text-emerald-300' : 'text-[#5B6F67] dark:text-[#9EB3AA]'}`}>
                        {formatUsd(c.spendUsd, language, false, true)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-[#6B7F77] dark:text-[#8DA39A]">{b.billBdt}</div>
                      <div className={`tabular-nums ${!isDollar ? 'font-bold text-[#103D2B] dark:text-emerald-300' : 'text-[#5B6F67] dark:text-[#9EB3AA]'}`}>
                        {formatBdt(derived.billBdt, language, false, true)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-[#6B7F77] dark:text-[#8DA39A]">{b.smsLeads}</div>
                      <div className="font-semibold tabular-nums">
                        {c.resultsRaw && c.resultsRaw !== String(c.smsLeads || c.leads || 0)
                          ? c.resultsRaw
                          : formatNumber(c.smsLeads || c.leads, language)}
                      </div>
                    </div>
                  </div>

                  <div className="text-[11px] text-[#5B6F67] dark:text-[#9EB3AA] tabular-nums">
                    {c.adType || 'SMS / Messages'} · {formatDateShort(c.startDate, language)} →{' '}
                    {c.hasNoEndDate ? b.noEndDate : formatDateShort(c.endDate, language)}
                    {c.adCreativeId ? ` · ID: ${c.adCreativeId}` : ''}
                  </div>

                  {hasProblem && (
                    <div className="rounded-xl bg-[#D92332]/[0.08] dark:bg-rose-500/15 px-3 py-2 text-xs text-[#9E1723] dark:text-rose-200">
                      <span className="font-semibold">{b.problem}: </span>
                      {c.problem}
                    </div>
                  )}

                  {c.solution && c.solution.trim() && (
                    <div className="rounded-xl bg-[#16804A]/[0.08] dark:bg-[#16804A]/15 px-3 py-2 text-xs text-[#103D2B] dark:text-emerald-200">
                      <span className="font-semibold">{b.solution}: </span>
                      {c.solution}
                    </div>
                  )}

                  {(c.facebookPageLink || c.boostPostLink || isAdmin) && (
                    <div className="flex items-center justify-between gap-2 pt-1 flex-wrap">
                      <div className="flex items-center gap-2 flex-wrap">
                        {c.facebookPageLink && (
                          <SafeExternalActionLink url={c.facebookPageLink} label={b.fbPage} facebook compact />
                        )}
                        {c.boostPostLink && (
                          <SafeExternalActionLink url={c.boostPostLink} label={b.boostPostLink} compact />
                        )}
                      </div>
                      {isAdmin && (
                        <button
                          type="button"
                          onClick={() => onEditCampaign(c)}
                          className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl bg-[#103D2B] text-white dark:bg-[#16804A] text-xs font-semibold cursor-pointer"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                          {pl.editLog}
                        </button>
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
