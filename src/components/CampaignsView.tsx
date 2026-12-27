import { useMemo, useState } from 'react';
import {
  Search,
  Plus,
  Edit3,
  Trash2,
  X,
  ArrowUpRight,
  Phone,
  User,
  Calendar,
  AlertTriangle,
  CheckCircle2,
  CalendarDays,
  ArrowUpDown,
  Bell,
  Mail,
  Layers,
  Receipt,
} from 'lucide-react';
import type {
  BoostUpdateStatus,
  Campaign,
  CampaignChannel,
  CampaignType,
  CurrencyView,
  FinancialSettings,
  Language,
  NavSection,
  Payment,
} from '../types/gsh';
import {
  getCopy,
  localizeBoostStatus,
  localizeCampaignType,
  localizeChannel,
} from '../lib/i18n';
import {
  formatBdt,
  formatDateShort,
  formatMoney,
  formatNumber,
  formatUsd,
  toLocaleDigits,
} from '../lib/format';
import { computeCampaignDerived } from '../lib/calculations';
import { PaymentStatusText } from './StatusIndicator';
import { EmailQuickLink, PhoneQuickActions, SafeExternalActionLink } from './ContactActions';

interface CampaignsViewProps {
  campaigns: Campaign[];
  payments: Payment[];
  settings: FinancialSettings;
  language: Language;
  currencyView: CurrencyView;
  isAdmin: boolean;
  onAdd: () => void;
  onEdit: (campaign: Campaign) => void;
  onDelete: (campaign: Campaign) => void;
  onToggleBillStatus: (campaign: Campaign, nextDone: boolean) => void;
  onToggleBoostDone: (campaign: Campaign, nextDone: boolean) => void;
  onToggleChecklist: (
    campaign: Campaign,
    field: 'websiteDone' | 'googleFormDone',
    nextVal: boolean
  ) => void;
  onOpenNotifyModal: (campaign: Campaign) => void;
  onOpenReceipt?: (campaign: Campaign) => void;
  onNavigate?: (nav: NavSection) => void;
}

const CHANNELS: CampaignChannel[] = [
  'Meta Ads',
  'Google Ads',
  'Community Outreach',
  'Print & Media',
  'Health Camp',
  'YouTube & Video',
];

type BoostSegmentFilter = 'all' | 'done' | 'pending' | BoostUpdateStatus;

export function CampaignsView({
  campaigns,
  payments,
  settings,
  language,
  currencyView,
  isAdmin,
  onAdd,
  onEdit,
  onDelete,
  onToggleBillStatus,
  onToggleBoostDone,
  onToggleChecklist,
  onOpenNotifyModal,
  onOpenReceipt,
  onNavigate,
}: CampaignsViewProps) {
  const t = getCopy(language);
  const b = t.boost;
  const fx = settings.usdToBdtRate;
  const isDollar = currencyView === 'usd';

  const [query, setQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | CampaignType>('all');
  const [boostSegment, setBoostSegment] = useState<BoostSegmentFilter>('all');
  const [billFilter, setBillFilter] = useState<'all' | 'done' | 'pending'>('all');
  const [adTypeFilter, setAdTypeFilter] = useState<string>('all');
  const [channelFilter, setChannelFilter] = useState<'all' | CampaignChannel>('all');
  const [sortBy, setSortBy] = useState<
    'created_asc' | 'created_desc' | 'start_asc' | 'start_desc' | 'spend_desc' | 'leads_desc'
  >('created_asc');
  const [viewMode, setViewMode] = useState<'sheet' | 'standard'>('sheet');
  const [selected, setSelected] = useState<Campaign | null>(null);

  const adTypeOptions = useMemo(() => {
    const set = new Set<string>();
    campaigns.forEach((c) => {
      if (c.adType && c.adType.trim()) set.add(c.adType.trim());
    });
    return Array.from(set).sort((a, z) => a.localeCompare(z));
  }, [campaigns]);

  const listCounts = useMemo(() => {
    let n = 0;
    let o = 0;
    let oth = 0;
    let boostDoneCount = 0;
    let billDoneCount = 0;
    let runningCount = 0;
    let errorCount = 0;
    let totalSmsLeads = 0;
    campaigns.forEach((c) => {
      if (c.campaignType === 'new') n += 1;
      else if (c.campaignType === 'old') o += 1;
      else oth += 1;
      if (c.boostDone) boostDoneCount += 1;
      if (c.billStatus === 'done') billDoneCount += 1;
      if (c.boostStatus === 'active') runningCount += 1;
      if (c.boostStatus === 'error' || (c.problem && c.problem.trim())) errorCount += 1;
      totalSmsLeads += c.smsLeads || c.leads || 0;
    });
    return {
      all: campaigns.length,
      new: n,
      old: o,
      other: oth,
      boostDone: boostDoneCount,
      boostPending: campaigns.length - boostDoneCount,
      billDone: billDoneCount,
      billPending: campaigns.length - billDoneCount,
      running: runningCount,
      errors: errorCount,
      totalSmsLeads,
    };
  }, [campaigns]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = campaigns.filter((c) => {
      if (typeFilter !== 'all' && c.campaignType !== typeFilter) return false;
      if (billFilter !== 'all' && c.billStatus !== billFilter) return false;
      if (boostSegment === 'done' && !c.boostDone) return false;
      if (boostSegment === 'pending' && c.boostDone) return false;
      if (
        boostSegment !== 'all' &&
        boostSegment !== 'done' &&
        boostSegment !== 'pending' &&
        c.boostStatus !== boostSegment
      ) {
        return false;
      }
      if (adTypeFilter !== 'all' && (c.adType || 'SMS / Messages') !== adTypeFilter) return false;
      if (channelFilter !== 'all' && c.channel !== channelFilter) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.nameBn.toLowerCase().includes(q) ||
        c.code.toLowerCase().includes(q) ||
        c.mobileNo.toLowerCase().includes(q) ||
        (c.email || '').toLowerCase().includes(q) ||
        c.teamLeader.toLowerCase().includes(q) ||
        (c.boostFrom || '').toLowerCase().includes(q) ||
        (c.adType || '').toLowerCase().includes(q) ||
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
      if (sortBy === 'start_desc') return (z.startDate || '').localeCompare(a.startDate || '');
      if (sortBy === 'spend_desc') return (z.spendUsd || 0) - (a.spendUsd || 0);
      return (z.smsLeads || z.leads || 0) - (a.smsLeads || a.leads || 0);
    });
  }, [campaigns, query, typeFilter, boostSegment, billFilter, adTypeFilter, channelFilter, sortBy]);

  const activeDetail = selected
    ? campaigns.find((c) => c.id === selected.id) || null
    : null;
  const linkedPayments = activeDetail
    ? payments.filter((p) => p.campaignId === activeDetail.id)
    : [];

  const resetFilters = () => {
    setQuery('');
    setTypeFilter('all');
    setBoostSegment('all');
    setBillFilter('all');
    setAdTypeFilter('all');
    setChannelFilter('all');
  };

  const renderAlert = (alertState: 'active' | 'today' | 'expired', daysLeft: number) => {
    if (alertState === 'active') {
      return (
        <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#16804A] dark:text-emerald-300 whitespace-nowrap">
          <CheckCircle2 className="h-3.5 w-3.5" />
          {b.alertActive} ({toLocaleDigits(`${daysLeft}d`, language)} {b.daysLeft})
        </span>
      );
    }
    if (alertState === 'today') {
      return (
        <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#B57B0E] dark:text-amber-300 whitespace-nowrap">
          <AlertTriangle className="h-3.5 w-3.5" />
          {b.alertToday}
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#D92332] dark:text-rose-300 whitespace-nowrap">
        <AlertTriangle className="h-3.5 w-3.5" />
        {b.alertExpired} {toLocaleDigits(`${Math.abs(daysLeft)}d`, language)} {b.daysAgo}
      </span>
    );
  };

  const getBoostStatusClass = (status: BoostUpdateStatus) => {
    switch (status) {
      case 'active':
        return 'bg-[#16804A]/12 text-[#103D2B] dark:bg-[#16804A]/25 dark:text-emerald-300';
      case 'recently_completed':
        return 'bg-[#D99A22]/15 text-[#8C610B] dark:bg-[#D99A22]/25 dark:text-amber-200';
      case 'completed':
        return 'bg-[#103D2B]/10 text-[#103D2B] dark:bg-white/10 dark:text-[#EDF3F0]';
      case 'error':
        return 'bg-[#D92332]/12 text-[#B81B28] dark:bg-rose-500/20 dark:text-rose-300';
      default:
        return 'bg-[#172B24]/8 text-[#52655E] dark:bg-white/8 dark:text-[#9EB3AA]';
    }
  };

  const getAdTypeClass = (adType?: string) => {
    const val = (adType || '').toLowerCase();
    if (val.includes('lead')) return 'bg-sky-600/12 text-sky-800 dark:bg-sky-500/20 dark:text-sky-200';
    if (val.includes('click')) return 'bg-violet-600/12 text-violet-800 dark:bg-violet-500/20 dark:text-violet-200';
    if (val.includes('no ad')) return 'bg-[#172B24]/8 text-[#5B6F67] dark:bg-white/10 dark:text-[#9EB3AA]';
    return 'bg-[#16804A]/12 text-[#103D2B] dark:bg-emerald-500/20 dark:text-emerald-200';
  };

  return (
    <div className="gsh-page-enter space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight">{t.campaigns.title}</h2>
          <p className="mt-1 text-sm text-[#5B6F67] dark:text-[#9EB3AA] tabular-nums">
            {t.campaigns.subtitle} · {b.capUsd}: {formatUsd(settings.defaultBudgetCapUsd, language, false, true)} ·{' '}
            {toLocaleDigits(`$1 = ৳${fx.toFixed(2)}`, language)}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          <div className="inline-flex p-1 rounded-xl bg-white dark:bg-[#121E19] border border-[#172B24]/10 dark:border-[#23372F]">
            <button
              type="button"
              onClick={() => setViewMode('sheet')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                viewMode === 'sheet' ? 'bg-[#103D2B] text-white dark:bg-[#16804A]' : 'text-[#5B6F67]'
              }`}
            >
              {b.viewBoostSheet}
            </button>
            <button
              type="button"
              onClick={() => setViewMode('standard')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                viewMode === 'standard' ? 'bg-[#103D2B] text-white dark:bg-[#16804A]' : 'text-[#5B6F67]'
              }`}
            >
              {b.viewStandard}
            </button>
          </div>
          {isAdmin && (
            <button
              type="button"
              onClick={onAdd}
              className="inline-flex items-center justify-center gap-2 h-10 px-4 rounded-xl bg-[#103D2B] text-white hover:bg-[#0B2A1E] dark:bg-[#16804A] dark:hover:bg-[#1F9A5B] text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
            >
              <Plus className="h-4 w-4" strokeWidth={2.2} />
              {t.campaigns.addCampaign}
            </button>
          )}
        </div>
      </div>

      {/* Live Boost Summary Strip */}
      <section className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-8 gap-2.5">
        {[
          { label: t.dashboard.totalBoostsLabel, val: listCounts.all, cls: 'text-[#172B24] dark:text-white' },
          { label: b.boostDone, val: listCounts.boostDone, cls: 'text-sky-700 dark:text-sky-300' },
          { label: b.boostPending, val: listCounts.boostPending, cls: 'text-[#B57B0E] dark:text-amber-300' },
          { label: b.billDone, val: listCounts.billDone, cls: 'text-[#16804A] dark:text-emerald-300' },
          { label: b.billPending, val: listCounts.billPending, cls: 'text-[#D92332] dark:text-rose-300' },
          { label: t.dashboard.runningLabel, val: listCounts.running, cls: 'text-[#16804A] dark:text-emerald-300' },
          { label: t.dashboard.errorLabel, val: listCounts.errors, cls: 'text-[#D92332] dark:text-rose-300' },
          { label: b.smsLeads, val: listCounts.totalSmsLeads, cls: 'text-[#103D2B] dark:text-emerald-300' },
        ].map((item) => (
          <div
            key={item.label}
            className="rounded-2xl bg-white dark:bg-[#121E19] border border-[#172B24]/8 dark:border-[#23372F] px-3.5 py-2.5"
          >
            <div className="text-[11px] text-[#5B6F67] dark:text-[#9EB3AA] truncate">{item.label}</div>
            <div className={`text-lg font-semibold tabular-nums mt-0.5 ${item.cls}`}>
              {formatNumber(item.val, language)}
            </div>
          </div>
        ))}
      </section>

      {/* Dedicated New List / Old List / Other List / Appointment List Tabs */}
      <section className="rounded-2xl bg-white dark:bg-[#121E19] border border-[#172B24]/8 dark:border-[#23372F] p-2 flex items-center gap-1.5 overflow-x-auto">
        {(
          [
            ['all', b.tabAll, listCounts.all],
            ['new', b.tabNew, listCounts.new],
            ['old', b.tabOld, listCounts.old],
            ['other', b.tabOther, listCounts.other],
          ] as const
        ).map(([val, label, count]) => (
          <button
            key={val}
            type="button"
            onClick={() => setTypeFilter(val)}
            className={`px-4 py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer whitespace-nowrap shrink-0 inline-flex items-center gap-2 ${
              typeFilter === val
                ? 'bg-[#103D2B] text-white dark:bg-[#16804A] shadow-xs'
                : 'text-[#395047] dark:text-[#B6C7BF] hover:bg-[#F5F7F6] dark:hover:bg-[#1B2B24]'
            }`}
          >
            <span>{label}</span>
            <span
              className={`px-1.5 py-0.5 rounded-md text-[10px] tabular-nums ${
                typeFilter === val
                  ? 'bg-white/20 text-white'
                  : 'bg-[#172B24]/8 dark:bg-white/10 text-[#5B6F67] dark:text-[#9EB3AA]'
              }`}
            >
              {toLocaleDigits(count, language)}
            </span>
          </button>
        ))}

        {onNavigate && (
          <button
            type="button"
            onClick={() => onNavigate('appointments')}
            className="ml-auto px-4 py-2 rounded-xl text-xs font-semibold text-[#103D2B] dark:text-emerald-300 hover:bg-[#103D2B]/8 dark:hover:bg-[#16804A]/20 transition-colors cursor-pointer whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 border border-[#103D2B]/15 dark:border-emerald-400/20"
          >
            <CalendarDays className="h-3.5 w-3.5" />
            {b.tabAppointments}
          </button>
        )}
      </section>

      {/* SEPARATE Boost Status Segment & Bill Status Segment */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-3">
        <div className="xl:col-span-8 rounded-2xl bg-sky-50/70 dark:bg-sky-950/20 border border-sky-600/15 dark:border-sky-500/20 p-3">
          <div className="text-[11px] font-semibold text-sky-800 dark:text-sky-300 mb-2 flex items-center gap-1.5">
            <Layers className="h-3.5 w-3.5" />
            {b.boostDoneSegment}
          </div>
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
            {(
              [
                ['all', b.filterAll],
                ['done', `✓ ${b.boostDone} (${toLocaleDigits(listCounts.boostDone, language)})`],
                ['pending', `□ ${b.boostPending} (${toLocaleDigits(listCounts.boostPending, language)})`],
                ['active', b.statusActive],
                ['recently_completed', b.statusRecentlyCompleted],
                ['completed', b.statusCompleted],
                ['inactive', b.statusInactive],
                ['error', b.statusError],
              ] as const
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => setBoostSegment(val)}
                className={`px-3 py-1.5 rounded-lg text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  boostSegment === val
                    ? 'bg-sky-700 text-white dark:bg-sky-600'
                    : 'bg-white dark:bg-[#121E19] text-[#395047] dark:text-[#C5D5CE] hover:bg-sky-100 dark:hover:bg-sky-900/30 border border-sky-600/15'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="xl:col-span-4 rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/20 border border-[#16804A]/20 p-3">
          <div className="text-[11px] font-semibold text-[#103D2B] dark:text-emerald-300 mb-2 flex items-center gap-1.5">
            <CheckCircle2 className="h-3.5 w-3.5" />
            {b.billStatusSegment}
          </div>
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
            {(
              [
                ['all', b.filterAll],
                ['done', `✓ ${b.billDone} (${toLocaleDigits(listCounts.billDone, language)})`],
                ['pending', `□ ${b.billPending} (${toLocaleDigits(listCounts.billPending, language)})`],
              ] as const
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => setBillFilter(val)}
                className={`px-3 py-1.5 rounded-lg text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  billFilter === val
                    ? 'bg-[#16804A] text-white'
                    : 'bg-white dark:bg-[#121E19] text-[#395047] dark:text-[#C5D5CE] hover:bg-emerald-100 dark:hover:bg-emerald-900/30 border border-[#16804A]/15'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Search, Ad Type & Date-wise Serial Sort */}
      <section className="rounded-2xl bg-white dark:bg-[#121E19] border border-[#172B24]/8 dark:border-[#23372F] p-4">
        <div className="flex flex-col lg:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="h-4 w-4 text-[#788C84] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t.campaigns.searchPlaceholder}
              className="w-full h-11 pl-10 pr-4 rounded-xl bg-[#F5F7F6] dark:bg-[#1B2B24] border border-transparent focus:border-[#16804A] text-sm outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex items-center gap-2 h-11 px-3 rounded-xl bg-[#F5F7F6] dark:bg-[#1B2B24] text-xs font-semibold">
              <ArrowUpDown className="h-3.5 w-3.5 text-[#16804A] shrink-0" />
              <select
                value={sortBy}
                onChange={(e) =>
                  setSortBy(
                    e.target.value as
                      | 'created_asc'
                      | 'created_desc'
                      | 'start_asc'
                      | 'start_desc'
                      | 'spend_desc'
                      | 'leads_desc'
                  )
                }
                aria-label={b.sortSerialLabel}
                className="bg-transparent outline-none cursor-pointer text-xs font-semibold"
              >
                <option value="created_asc">{b.sortOldestFirst}</option>
                <option value="created_desc">{b.sortNewestFirst}</option>
                <option value="start_asc">{b.sortStartAsc}</option>
                <option value="start_desc">{b.sortStartDesc}</option>
                <option value="spend_desc">{b.sortSpendDesc}</option>
                <option value="leads_desc">{b.sortLeadsDesc}</option>
              </select>
            </label>

            <select
              value={adTypeFilter}
              onChange={(e) => setAdTypeFilter(e.target.value)}
              aria-label={b.adType}
              className="h-11 px-3.5 rounded-xl bg-[#F5F7F6] dark:bg-[#1B2B24] text-xs font-semibold outline-none cursor-pointer"
            >
              <option value="all">{b.allAdTypes}</option>
              {adTypeOptions.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>

            <select
              value={channelFilter}
              onChange={(e) => setChannelFilter(e.target.value as 'all' | CampaignChannel)}
              aria-label={t.campaigns.channel}
              className="h-11 px-3.5 rounded-xl bg-[#F5F7F6] dark:bg-[#1B2B24] text-xs font-semibold outline-none cursor-pointer"
            >
              <option value="all">{t.campaigns.allChannels}</option>
              {CHANNELS.map((ch) => (
                <option key={ch} value={ch}>
                  {localizeChannel(ch, language)}
                </option>
              ))}
            </select>
          </div>
        </div>
      </section>

      {filtered.length === 0 ? (
        <div className="rounded-3xl bg-white dark:bg-[#121E19] border border-[#172B24]/8 dark:border-[#23372F] px-6 py-14 text-center">
          <p className="text-sm text-[#5B6F67] dark:text-[#9EB3AA]">{t.campaigns.noResults}</p>
          <button
            type="button"
            onClick={resetFilters}
            className="mt-4 h-10 px-4 rounded-xl bg-[#103D2B]/8 dark:bg-[#1B2B24] text-[#103D2B] dark:text-emerald-300 text-xs font-semibold cursor-pointer"
          >
            {t.campaigns.resetFilters}
          </button>
        </div>
      ) : (
        <>
          {/* Desktop Table */}
          <div className="hidden md:block rounded-3xl bg-white dark:bg-[#121E19] border border-[#172B24]/8 dark:border-[#23372F] overflow-hidden">
            <div className="overflow-x-auto gsh-scroll">
              {viewMode === 'sheet' ? (
                <table className="w-full text-left border-collapse text-xs min-w-[2350px]">
                  <thead>
                    <tr className="bg-[#103D2B] text-white text-[11px] font-semibold">
                      <th className="py-3 px-3">{b.sl}</th>
                      <th className="py-3 px-3">{t.campaigns.campaign}</th>
                      <th className="py-3 px-3">{b.mobileNo}</th>
                      <th className="py-3 px-3">{b.emailCol}</th>
                      <th className="py-3 px-3">{b.teamLeader}</th>
                      <th className="py-3 px-3">{b.boostFrom}</th>
                      <th className="py-3 px-3">{b.boostNo}</th>
                      <th className="py-3 px-3">{b.type}</th>
                      <th className="py-3 px-3">{b.adType}</th>
                      {/* Separate Boost Status Header Group */}
                      <th className="py-3 px-3 text-center bg-sky-900">{b.boostDone}</th>
                      <th className="py-3 px-3 bg-sky-900">{b.boostStatus}</th>
                      {/* Separate Bill Status Header Group */}
                      <th className="py-3 px-3 text-center bg-[#0B5D35]">{b.billStatus}</th>
                      <th className="py-3 px-3 text-right">{t.campaigns.spend}</th>
                      <th className="py-3 px-3 text-right">{b.remainingUsd}</th>
                      <th className="py-3 px-3 text-right">{b.remainingBdt}</th>
                      <th className="py-3 px-3">{b.resultsRaw}</th>
                      <th className="py-3 px-3 text-right">{b.smsLeads}</th>
                      <th className="py-3 px-3 text-right">{t.campaigns.reach}</th>
                      <th className="py-3 px-3 text-right">{b.impressions}</th>
                      <th className="py-3 px-3">{b.startDate}</th>
                      <th className="py-3 px-3">{b.endDate}</th>
                      <th className="py-3 px-3">{b.alertCol}</th>
                      <th className="py-3 px-3 text-center">{b.websiteDone}</th>
                      <th className="py-3 px-3 text-center">{b.googleFormDone}</th>
                      <th className="py-3 px-3">{b.boostPostLink}</th>
                      <th className="py-3 px-3">{t.campaigns.notes}</th>
                      <th className="py-3 px-3 text-right">{t.campaigns.actions}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#172B24]/6 dark:divide-[#23372F]">
                    {filtered.map((c, idx) => {
                      const d = computeCampaignDerived(c, settings);
                      const isBillDone = c.billStatus === 'done';
                      const isBoostDone = Boolean(c.boostDone);
                      const spendM = formatMoney(c.spendUsd, fx, currencyView, language);
                      return (
                        <tr
                          key={c.id}
                          onClick={() => setSelected(c)}
                          className={`transition-colors cursor-pointer ${
                            isBillDone
                              ? 'bg-[#16804A]/[0.07] dark:bg-emerald-500/[0.10] hover:bg-[#16804A]/[0.12]'
                              : 'hover:bg-[#F5F7F6] dark:hover:bg-[#1B2B24]/70'
                          }`}
                        >
                          <td className="py-3 px-3 tabular-nums text-[#6B7F77]">
                            {toLocaleDigits(idx + 1, language)}
                          </td>
                          <td className="py-3 px-3 whitespace-nowrap font-semibold">
                            {language === 'bn' ? c.nameBn : c.name}
                          </td>
                          <td className="py-3 px-3 whitespace-nowrap">
                            <PhoneQuickActions phone={c.mobileNo} language={language} compact />
                          </td>
                          <td className="py-3 px-3 whitespace-nowrap max-w-[180px]">
                            <EmailQuickLink email={c.email} language={language} />
                          </td>
                          <td className="py-3 px-3 whitespace-nowrap text-[#395047] dark:text-[#C5D5CE]">
                            {c.teamLeader || '—'}
                          </td>
                          <td className="py-3 px-3 whitespace-nowrap text-[11px] text-[#5B6F67] dark:text-[#9EB3AA]">
                            {c.boostFrom || '—'}
                          </td>
                          <td className="py-3 px-3 whitespace-nowrap">{c.boostNo}</td>
                          <td className="py-3 px-3 whitespace-nowrap font-medium">
                            {localizeCampaignType(c.campaignType, language)}
                          </td>
                          <td className="py-3 px-3 whitespace-nowrap">
                            <span
                              className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold ${getAdTypeClass(
                                c.adType
                              )}`}
                            >
                              {c.adType || 'SMS / Messages'}
                            </span>
                          </td>

                          {/* SEPARATE BOOST DONE TICK BOX + NOTIFY BELL */}
                          <td
                            className="py-3 px-3 whitespace-nowrap text-center bg-sky-500/[0.04]"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <div className="inline-flex items-center gap-1.5">
                              {isAdmin ? (
                                <label
                                  title={isBoostDone ? b.toggleBoostPending : b.toggleBoostDone}
                                  className="inline-flex items-center gap-1.5 cursor-pointer select-none"
                                >
                                  <input
                                    type="checkbox"
                                    checked={isBoostDone}
                                    onChange={(e) => onToggleBoostDone(c, e.target.checked)}
                                    aria-label={`${c.name} ${b.boostDone}`}
                                    className="h-4.5 w-4.5 rounded accent-sky-600 cursor-pointer"
                                  />
                                  <span
                                    className={`text-[11px] font-semibold ${
                                      isBoostDone
                                        ? 'text-sky-700 dark:text-sky-300'
                                        : 'text-[#6B7F77] dark:text-[#8DA39A]'
                                    }`}
                                  >
                                    {isBoostDone ? 'Done' : 'Pending'}
                                  </span>
                                </label>
                              ) : (
                                <span
                                  className={`text-[11px] font-semibold ${
                                    isBoostDone ? 'text-sky-700 dark:text-sky-300' : 'text-[#6B7F77]'
                                  }`}
                                >
                                  {isBoostDone ? '✓ Done' : '□ Pending'}
                                </span>
                              )}
                              {isAdmin && (
                                <button
                                  type="button"
                                  onClick={() => onOpenNotifyModal(c)}
                                  title={b.notifyBtn}
                                  aria-label={`${b.notifyBtn} ${c.name}`}
                                  className="p-1 rounded-md text-sky-700 dark:text-sky-300 hover:bg-sky-600/15 cursor-pointer"
                                >
                                  <Bell className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </div>
                          </td>

                          {/* SEPARATE BOOST UPDATE STATUS */}
                          <td className="py-3 px-3 whitespace-nowrap bg-sky-500/[0.04]">
                            <span
                              className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold ${getBoostStatusClass(
                                c.boostStatus
                              )}`}
                            >
                              {localizeBoostStatus(c.boostStatus, language)}
                            </span>
                          </td>

                          {/* SEPARATE BILL DONE TICK BOX */}
                          <td
                            className="py-3 px-3 whitespace-nowrap text-center bg-[#16804A]/[0.05]"
                            onClick={(e) => e.stopPropagation()}
                          >
                            {isAdmin ? (
                              <label
                                title={isBillDone ? b.toggleBillPending : b.toggleBillDone}
                                className="inline-flex items-center gap-1.5 cursor-pointer select-none"
                              >
                                <input
                                  type="checkbox"
                                  checked={isBillDone}
                                  onChange={(e) => onToggleBillStatus(c, e.target.checked)}
                                  aria-label={`${c.name} ${b.billStatus}`}
                                  className="h-4.5 w-4.5 rounded accent-[#16804A] cursor-pointer"
                                />
                                <span
                                  className={`text-[11px] font-semibold ${
                                    isBillDone
                                      ? 'text-[#16804A] dark:text-emerald-300'
                                      : 'text-[#B57B0E] dark:text-amber-300'
                                  }`}
                                >
                                  {isBillDone ? (language === 'bn' ? '✓ বিল ডান (Bill Done)' : '✓ Bill Done') : b.billPending}
                                </span>
                              </label>
                            ) : (
                              <span
                                className={`text-[11px] font-semibold ${
                                  isBillDone
                                    ? 'text-[#16804A] dark:text-emerald-300'
                                    : 'text-[#B57B0E] dark:text-amber-300'
                                }`}
                              >
                                {isBillDone ? (language === 'bn' ? '✓ বিল ডান (Bill Done)' : '✓ Bill Done') : b.billPending}
                              </span>
                            )}
                          </td>

                          <td className="py-3 px-3 text-right tabular-nums whitespace-nowrap">
                            <div className="font-semibold text-[#172B24] dark:text-white">{spendM.primary}</div>
                            <div className="text-[10px] text-[#6B7F77] dark:text-[#8DA39A]">{spendM.secondary}</div>
                          </td>
                          <td
                            className={`py-3 px-3 text-right tabular-nums whitespace-nowrap ${
                              isDollar
                                ? 'font-semibold text-[#103D2B] dark:text-emerald-300 bg-[#16804A]/[0.06] dark:bg-emerald-500/10'
                                : 'text-[#5B6F67] dark:text-[#9EB3AA]'
                            }`}
                          >
                            {formatUsd(d.remainingUsd, language, false, true)}
                          </td>
                          <td
                            className={`py-3 px-3 text-right tabular-nums whitespace-nowrap ${
                              !isDollar
                                ? 'font-semibold text-[#103D2B] dark:text-emerald-300 bg-[#16804A]/[0.06] dark:bg-emerald-500/10'
                                : 'text-[#5B6F67] dark:text-[#9EB3AA]'
                            }`}
                          >
                            {formatBdt(d.remainingBdt, language, false, true)}
                          </td>
                          <td className="py-3 px-3 whitespace-nowrap font-medium text-[#172B24] dark:text-[#EDF3F0]">
                            {c.resultsRaw || toLocaleDigits(c.smsLeads || c.leads || 0, language)}
                          </td>
                          <td className="py-3 px-3 text-right tabular-nums font-bold text-[#103D2B] dark:text-emerald-300">
                            {formatNumber(c.smsLeads || c.leads, language)}
                          </td>
                          <td className="py-3 px-3 text-right tabular-nums text-[#5B6F67] dark:text-[#9EB3AA]">
                            {formatNumber(c.reach || 0, language)}
                          </td>
                          <td className="py-3 px-3 text-right tabular-nums text-[#5B6F67] dark:text-[#9EB3AA]">
                            {formatNumber(c.impressions || 0, language)}
                          </td>
                          <td className="py-3 px-3 whitespace-nowrap tabular-nums">
                            {formatDateShort(c.startDate, language)}
                          </td>
                          <td className="py-3 px-3 whitespace-nowrap tabular-nums">
                            {c.hasNoEndDate ? b.noEndDate : formatDateShort(c.endDate, language)}
                          </td>
                          <td className="py-3 px-3 whitespace-nowrap">
                            {renderAlert(d.alertState, d.daysLeft)}
                          </td>
                          <td
                            className="py-3 px-3 text-center whitespace-nowrap"
                            onClick={(e) => e.stopPropagation()}
                          >
                            {isAdmin ? (
                              <input
                                type="checkbox"
                                checked={Boolean(c.websiteDone)}
                                onChange={(e) => onToggleChecklist(c, 'websiteDone', e.target.checked)}
                                aria-label={`${c.name} ${b.websiteDone}`}
                                className="h-4 w-4 accent-[#103D2B] cursor-pointer"
                              />
                            ) : (
                              <span className={c.websiteDone ? 'text-[#16804A] font-semibold' : 'text-[#8DA39A]'}>
                                {c.websiteDone ? '✓' : '—'}
                              </span>
                            )}
                          </td>
                          <td
                            className="py-3 px-3 text-center whitespace-nowrap"
                            onClick={(e) => e.stopPropagation()}
                          >
                            {isAdmin ? (
                              <input
                                type="checkbox"
                                checked={Boolean(c.googleFormDone)}
                                onChange={(e) => onToggleChecklist(c, 'googleFormDone', e.target.checked)}
                                aria-label={`${c.name} ${b.googleFormDone}`}
                                className="h-4 w-4 accent-[#103D2B] cursor-pointer"
                              />
                            ) : (
                              <span className={c.googleFormDone ? 'text-[#16804A] font-semibold' : 'text-[#8DA39A]'}>
                                {c.googleFormDone ? '✓' : '—'}
                              </span>
                            )}
                          </td>
                          <td
                            className="py-3 px-3 whitespace-nowrap"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <SafeExternalActionLink url={c.boostPostLink} label={b.openLink} compact />
                          </td>
                          <td className="py-3 px-3 max-w-[160px] truncate text-[#5B6F67] dark:text-[#9EB3AA]">
                            {c.notes || '—'}
                          </td>
                          <td
                            className="py-3 px-3 text-right whitespace-nowrap"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <div className="inline-flex items-center gap-0.5">
                              {isBillDone && onOpenReceipt && (
                                <button
                                  type="button"
                                  onClick={() => onOpenReceipt(c)}
                                  title={language === 'bn' ? 'বিল রসিদ ডাউনলোড' : 'Download Receipt'}
                                  aria-label={language === 'bn' ? 'রসিদ ডাউনলোড' : 'Download Receipt'}
                                  className="p-1.5 rounded-lg text-[#16804A] dark:text-emerald-300 hover:bg-[#16804A]/15 cursor-pointer"
                                >
                                  <Receipt className="h-3.5 w-3.5" />
                                </button>
                              )}
                              {isAdmin && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => onEdit(c)}
                                    aria-label={t.common.edit}
                                    className="p-1.5 rounded-lg text-[#103D2B] dark:text-emerald-300 hover:bg-[#103D2B]/10 cursor-pointer"
                                  >
                                    <Edit3 className="h-3.5 w-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => onDelete(c)}
                                    aria-label={t.common.delete}
                                    className="p-1.5 rounded-lg text-[#D92332] dark:text-rose-300 hover:bg-[#D92332]/10 cursor-pointer"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                </>
                              )}
                              <button
                                type="button"
                                onClick={() => setSelected(c)}
                                aria-label={t.campaigns.viewDetails}
                                className="p-1.5 rounded-lg text-[#5B6F67] hover:bg-[#103D2B]/8 cursor-pointer"
                              >
                                <ArrowUpRight className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              ) : (
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-[#172B24]/8 dark:border-[#23372F] text-[12px] font-semibold text-[#5B6F67] dark:text-[#9EB3AA]">
                      <th className="py-3.5 px-5">{t.campaigns.campaign}</th>
                      <th className="py-3.5 px-3">{b.adType}</th>
                      <th className="py-3.5 px-3 text-center bg-sky-500/[0.04]">{b.boostDone}</th>
                      <th className="py-3.5 px-3 bg-sky-500/[0.04]">{b.boostStatus}</th>
                      <th className="py-3.5 px-3 text-center bg-[#16804A]/[0.05]">{b.billStatus}</th>
                      <th className="py-3.5 px-3 text-right">{t.campaigns.spend}</th>
                      <th className="py-3.5 px-3 text-right">{t.campaigns.leads}</th>
                      <th className="py-3.5 px-5 text-right">{t.campaigns.actions}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#172B24]/6 dark:divide-[#23372F]">
                    {filtered.map((c, idx) => {
                      const isBillDone = c.billStatus === 'done';
                      const isBoostDone = Boolean(c.boostDone);
                      const spendM = formatMoney(c.spendUsd, fx, currencyView, language);
                      return (
                        <tr
                          key={c.id}
                          onClick={() => setSelected(c)}
                          className={`cursor-pointer ${
                            isBillDone
                              ? 'bg-[#16804A]/[0.06] dark:bg-emerald-500/[0.09] hover:bg-[#16804A]/[0.11]'
                              : 'hover:bg-[#F5F7F6] dark:hover:bg-[#1B2B24]/70'
                          }`}
                        >
                          <td className="py-3.5 px-5">
                            <div className="font-semibold">
                              <span className="text-xs text-[#6B7F77] mr-2 tabular-nums">
                                #{toLocaleDigits(idx + 1, language)}
                              </span>
                              {language === 'bn' ? c.nameBn : c.name}
                            </div>
                            <div className="text-xs text-[#6B7F77] mt-0.5">
                              {c.boostNo} · {c.teamLeader} · {localizeCampaignType(c.campaignType, language)}
                            </div>
                          </td>
                          <td className="py-3.5 px-3">
                            <span
                              className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold whitespace-nowrap ${getAdTypeClass(
                                c.adType
                              )}`}
                            >
                              {c.adType || 'SMS / Messages'}
                            </span>
                          </td>
                          <td
                            className="py-3.5 px-3 text-center bg-sky-500/[0.04]"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <div className="inline-flex items-center gap-1.5">
                              {isAdmin ? (
                                <input
                                  type="checkbox"
                                  checked={isBoostDone}
                                  onChange={(e) => onToggleBoostDone(c, e.target.checked)}
                                  aria-label={`${c.name} ${b.boostDone}`}
                                  className="h-4.5 w-4.5 rounded accent-sky-600 cursor-pointer"
                                />
                              ) : (
                                <span className={`text-xs font-semibold ${isBoostDone ? 'text-sky-700' : 'text-[#6B7F77]'}`}>
                                  {isBoostDone ? '✓' : '□'}
                                </span>
                              )}
                              {isAdmin && (
                                <button
                                  type="button"
                                  onClick={() => onOpenNotifyModal(c)}
                                  title={b.notifyBtn}
                                  className="p-1 rounded-md text-sky-700 dark:text-sky-300 hover:bg-sky-600/15 cursor-pointer"
                                >
                                  <Bell className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </div>
                          </td>
                          <td className="py-3.5 px-3 bg-sky-500/[0.04]">
                            <span
                              className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold whitespace-nowrap ${getBoostStatusClass(
                                c.boostStatus
                              )}`}
                            >
                              {localizeBoostStatus(c.boostStatus, language)}
                            </span>
                          </td>
                          <td
                            className="py-3.5 px-3 text-center bg-[#16804A]/[0.05]"
                            onClick={(e) => e.stopPropagation()}
                          >
                            {isAdmin ? (
                              <input
                                type="checkbox"
                                checked={isBillDone}
                                onChange={(e) => onToggleBillStatus(c, e.target.checked)}
                                aria-label={`${c.name} ${b.billStatus}`}
                                className="h-4.5 w-4.5 rounded accent-[#16804A] cursor-pointer"
                              />
                            ) : (
                              <span className={`text-xs font-semibold ${isBillDone ? 'text-[#16804A]' : 'text-[#B57B0E]'}`}>
                                {isBillDone ? (language === 'bn' ? '✓ বিল ডান (Bill Done)' : '✓ Bill Done') : b.billPending}
                              </span>
                            )}
                          </td>
                          <td className="py-3.5 px-3 text-right tabular-nums">
                            <div className="font-semibold">{spendM.primary}</div>
                            <div className="text-[11px] text-[#6B7F77] dark:text-[#8DA39A]">{spendM.secondary}</div>
                          </td>
                          <td className="py-3.5 px-3 text-right tabular-nums">
                            <div className="font-semibold">{formatNumber(c.smsLeads || c.leads, language)}</div>
                            {c.resultsRaw && c.resultsRaw !== String(c.smsLeads || c.leads || 0) && (
                              <div className="text-[10px] text-[#6B7F77]">{c.resultsRaw}</div>
                            )}
                          </td>
                          <td
                            className="py-3.5 px-5 text-right"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <div className="inline-flex items-center gap-1">
                              {isBillDone && onOpenReceipt && (
                                <button
                                  type="button"
                                  onClick={() => onOpenReceipt(c)}
                                  title={language === 'bn' ? 'বিল রসিদ ডাউনলোড' : 'Download Receipt'}
                                  aria-label={language === 'bn' ? 'রসিদ ডাউনলোড' : 'Download Receipt'}
                                  className="p-2 rounded-lg text-[#16804A] dark:text-emerald-300 hover:bg-[#16804A]/15 cursor-pointer"
                                >
                                  <Receipt className="h-4 w-4" />
                                </button>
                              )}
                              {isAdmin && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => onEdit(c)}
                                    className="p-2 rounded-lg text-[#103D2B] dark:text-emerald-300 hover:bg-[#103D2B]/10 cursor-pointer"
                                  >
                                    <Edit3 className="h-4 w-4" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => onDelete(c)}
                                    className="p-2 rounded-lg text-[#D92332] hover:bg-[#D92332]/10 cursor-pointer"
                                  >
                                    <Trash2 className="h-4 w-4" />
                                  </button>
                                </>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>
          </div>

          {/* Mobile Cards */}
          <div className="md:hidden space-y-3">
            {filtered.map((c, idx) => {
              const d = computeCampaignDerived(c, settings);
              const isBillDone = c.billStatus === 'done';
              const isBoostDone = Boolean(c.boostDone);
              const spendM = formatMoney(c.spendUsd, fx, currencyView, language);
              const remM = formatMoney(d.remainingUsd, fx, currencyView, language);
              return (
                <div
                  key={c.id}
                  onClick={() => setSelected(c)}
                  className={`rounded-2xl border p-4 cursor-pointer space-y-3 ${
                    isBillDone
                      ? 'bg-[#16804A]/[0.07] dark:bg-emerald-500/[0.11] border-[#16804A]/25'
                      : 'bg-white dark:bg-[#121E19] border-[#172B24]/8 dark:border-[#23372F]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-[11px] text-[#6B7F77] tabular-nums">
                        #{toLocaleDigits(idx + 1, language)} · {c.boostNo} · {localizeCampaignType(c.campaignType, language)}
                      </div>
                      <h3 className="text-[15px] font-semibold mt-0.5 truncate">
                        {language === 'bn' ? c.nameBn : c.name}
                      </h3>
                      <div className="mt-1 flex items-center gap-1.5 flex-wrap">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-semibold ${getAdTypeClass(
                            c.adType
                          )}`}
                        >
                          {c.adType || 'SMS / Messages'}
                        </span>
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-semibold ${getBoostStatusClass(
                            c.boostStatus
                          )}`}
                        >
                          {localizeBoostStatus(c.boostStatus, language)}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Separate Boost Done & Bill Done boxes on Mobile */}
                  <div
                    className="grid grid-cols-2 gap-2 text-xs"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="rounded-xl bg-sky-500/[0.08] border border-sky-600/15 px-3 py-2 flex items-center justify-between gap-1">
                      {isAdmin ? (
                        <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={isBoostDone}
                            onChange={(e) => onToggleBoostDone(c, e.target.checked)}
                            className="h-4 w-4 accent-sky-600"
                          />
                          <span className="font-semibold text-sky-800 dark:text-sky-200 text-[11px]">
                            {b.boostDone}
                          </span>
                        </label>
                      ) : (
                        <span className="font-semibold text-sky-800 dark:text-sky-200 text-[11px]">
                          {isBoostDone ? `✓ ${b.boostDone}` : `□ ${b.boostPending}`}
                        </span>
                      )}
                      {isAdmin && (
                        <button
                          type="button"
                          onClick={() => onOpenNotifyModal(c)}
                          className="p-1 rounded-md text-sky-700 dark:text-sky-300"
                          aria-label={b.notifyBtn}
                        >
                          <Bell className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                    <div className="rounded-xl bg-[#16804A]/[0.08] border border-[#16804A]/20 px-3 py-2 flex items-center justify-between">
                      {isAdmin ? (
                        <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={isBillDone}
                            onChange={(e) => onToggleBillStatus(c, e.target.checked)}
                            className="h-4 w-4 accent-[#16804A]"
                          />
                          <span className="font-semibold text-[#103D2B] dark:text-emerald-200 text-[11px]">
                            {isBillDone ? (language === 'bn' ? '✓ বিল ডান (Bill Done)' : '✓ Bill Done') : b.billPending}
                          </span>
                        </label>
                      ) : (
                        <span className="font-semibold text-[#103D2B] dark:text-emerald-200 text-[11px]">
                          {isBillDone ? (language === 'bn' ? '✓ বিল ডান (Bill Done)' : '✓ Bill Done') : b.billPending}
                        </span>
                      )}
                      {isBillDone && onOpenReceipt && (
                        <button
                          type="button"
                          onClick={() => onOpenReceipt(c)}
                          aria-label={language === 'bn' ? 'রসিদ ডাউনলোড' : 'Download Receipt'}
                          className="p-1 rounded-md text-[#16804A] dark:text-emerald-300 hover:bg-[#16804A]/15"
                        >
                          <Receipt className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2 text-xs">
                    <div>
                      <div className="text-[#6B7F77]">{t.campaigns.spend}</div>
                      <div className="font-semibold tabular-nums">{spendM.primary}</div>
                      <div className="text-[10px] text-[#6B7F77] tabular-nums">{spendM.secondary}</div>
                    </div>
                    <div>
                      <div className="text-[#6B7F77]">{isDollar ? b.remainingUsd : b.remainingBdt}</div>
                      <div className="font-semibold tabular-nums">{remM.primary}</div>
                    </div>
                    <div>
                      <div className="text-[#6B7F77]">{b.smsLeads}</div>
                      <div className="font-semibold tabular-nums">
                        {formatNumber(c.smsLeads || c.leads, language)}
                      </div>
                      {c.resultsRaw && c.resultsRaw !== String(c.smsLeads || c.leads || 0) && (
                        <div className="text-[10px] text-[#6B7F77] truncate">{c.resultsRaw}</div>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 text-xs flex-wrap pt-1 border-t border-[#172B24]/6 dark:border-[#23372F]">
                    <PhoneQuickActions phone={c.mobileNo} language={language} compact />
                    {renderAlert(d.alertState, d.daysLeft)}
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}

      {/* Detail Slide-Over */}
      {activeDetail && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div className="fixed inset-0 bg-black/45 backdrop-blur-[2px]" onClick={() => setSelected(null)} />
          <div className="gsh-drawer-right relative w-full max-w-lg bg-white dark:bg-[#121E19] h-full flex flex-col shadow-2xl">
            <div className="flex items-start justify-between gap-3 px-6 py-5 border-b border-[#172B24]/8 dark:border-[#23372F]">
              <div className="min-w-0">
                <div className="text-xs text-[#6B7F77]">
                  {activeDetail.code} · {activeDetail.boostNo} · {localizeCampaignType(activeDetail.campaignType, language)}
                </div>
                <h3 className="mt-1 text-lg font-semibold leading-snug">
                  {language === 'bn' ? activeDetail.nameBn : activeDetail.name}
                </h3>
                <div className="mt-1.5 flex items-center gap-2 flex-wrap">
                  <span className={`px-2 py-0.5 rounded-md text-[11px] font-semibold ${getAdTypeClass(activeDetail.adType)}`}>
                    {activeDetail.adType || 'SMS / Messages'}
                  </span>
                  <span className={`px-2 py-0.5 rounded-md text-[11px] font-semibold ${getBoostStatusClass(activeDetail.boostStatus)}`}>
                    {localizeBoostStatus(activeDetail.boostStatus, language)}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelected(null)}
                aria-label={t.common.close}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl hover:bg-[#103D2B]/6 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {(() => {
              const d = computeCampaignDerived(activeDetail, settings);
              const spendM = formatMoney(activeDetail.spendUsd, fx, currencyView, language);
              const remM = formatMoney(d.remainingUsd, fx, currencyView, language);
              return (
                <div className="flex-1 overflow-y-auto gsh-scroll p-6 space-y-5">
                  <div className="grid grid-cols-2 gap-3">
                    <div className="rounded-2xl bg-[#F5F7F6] dark:bg-[#1B2B24] p-4">
                      <div className="text-xs text-[#5B6F67]">{t.campaigns.spend}</div>
                      <div className="mt-1 text-xl font-semibold tabular-nums">{spendM.primary}</div>
                      <div className="text-xs text-[#6B7F77] tabular-nums">{spendM.secondary}</div>
                    </div>
                    <div className="rounded-2xl bg-[#F5F7F6] dark:bg-[#1B2B24] p-4">
                      <div className="text-xs text-[#5B6F67]">{isDollar ? b.remainingUsd : b.remainingBdt}</div>
                      <div className="mt-1 text-xl font-semibold tabular-nums text-[#16804A] dark:text-emerald-300">
                        {remM.primary}
                      </div>
                      <div className="text-xs text-[#6B7F77] tabular-nums">{remM.secondary}</div>
                    </div>
                  </div>

                  {/* Separate Boost Done & Bill Done controls */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="rounded-2xl px-4 py-3 border bg-sky-500/[0.08] border-sky-600/20 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-sky-800 dark:text-sky-200">{b.boostDone}</span>
                        {isAdmin ? (
                          <input
                            type="checkbox"
                            checked={Boolean(activeDetail.boostDone)}
                            onChange={(e) => onToggleBoostDone(activeDetail, e.target.checked)}
                            className="h-4.5 w-4.5 accent-sky-600 cursor-pointer"
                          />
                        ) : (
                          <span className="text-xs font-semibold">{activeDetail.boostDone ? '✓ Done' : 'Pending'}</span>
                        )}
                      </div>
                      {isAdmin && (
                        <button
                          type="button"
                          onClick={() => onOpenNotifyModal(activeDetail)}
                          className="w-full h-8 rounded-lg bg-sky-700 text-white text-[11px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <Bell className="h-3.5 w-3.5" />
                          {b.notifyBtn}
                        </button>
                      )}
                    </div>

                    <div
                      className={`rounded-2xl px-4 py-3 border space-y-2 ${
                        activeDetail.billStatus === 'done'
                          ? 'bg-[#16804A]/10 border-[#16804A]/25'
                          : 'bg-[#D99A22]/10 border-[#D99A22]/25'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold">
                          {b.billStatus}: {activeDetail.billStatus === 'done' ? (language === 'bn' ? '✓ বিল ডান (Bill Done)' : '✓ Bill Done') : b.billPending}
                        </span>
                        {isAdmin && (
                          <input
                            type="checkbox"
                            checked={activeDetail.billStatus === 'done'}
                            onChange={(e) => onToggleBillStatus(activeDetail, e.target.checked)}
                            className="h-4.5 w-4.5 rounded accent-[#16804A] cursor-pointer"
                          />
                        )}
                      </div>
                      {activeDetail.billStatus === 'done' && onOpenReceipt && (
                        <button
                          type="button"
                          onClick={() => onOpenReceipt(activeDetail)}
                          className="w-full h-8 rounded-lg bg-[#103D2B] dark:bg-[#16804A] text-white text-[11px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <Receipt className="h-3.5 w-3.5" />
                          {language === 'bn' ? 'রসিদ ডাউনলোড' : 'Download Receipt'}
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Metrics Grid */}
                  <div className="grid grid-cols-3 gap-2 text-center">
                    <div className="rounded-xl bg-[#F5F7F6] dark:bg-[#1B2B24] p-2.5">
                      <div className="text-[10px] text-[#6B7F77]">{b.smsLeads}</div>
                      <div className="text-sm font-semibold tabular-nums">
                        {formatNumber(activeDetail.smsLeads || activeDetail.leads, language)}
                      </div>
                      {activeDetail.resultsRaw && (
                        <div className="text-[10px] text-[#6B7F77] truncate">{activeDetail.resultsRaw}</div>
                      )}
                    </div>
                    <div className="rounded-xl bg-[#F5F7F6] dark:bg-[#1B2B24] p-2.5">
                      <div className="text-[10px] text-[#6B7F77]">{t.campaigns.reach}</div>
                      <div className="text-sm font-semibold tabular-nums">
                        {formatNumber(activeDetail.reach || 0, language)}
                      </div>
                    </div>
                    <div className="rounded-xl bg-[#F5F7F6] dark:bg-[#1B2B24] p-2.5">
                      <div className="text-[10px] text-[#6B7F77]">{b.impressions}</div>
                      <div className="text-sm font-semibold tabular-nums">
                        {formatNumber(activeDetail.impressions || 0, language)}
                      </div>
                    </div>
                  </div>

                  {/* Checklists */}
                  <div className="rounded-2xl bg-[#F5F7F6] dark:bg-[#1B2B24] p-3.5 flex items-center justify-between gap-4 text-xs">
                    <span className="font-semibold text-[#5B6F67] dark:text-[#9EB3AA]">{b.checklistLabel}</span>
                    <div className="flex items-center gap-4">
                      <label className="inline-flex items-center gap-1.5 font-semibold cursor-pointer">
                        <input
                          type="checkbox"
                          disabled={!isAdmin}
                          checked={Boolean(activeDetail.websiteDone)}
                          onChange={(e) => onToggleChecklist(activeDetail, 'websiteDone', e.target.checked)}
                          className="h-4 w-4 accent-[#103D2B]"
                        />
                        {b.websiteDone}
                      </label>
                      <label className="inline-flex items-center gap-1.5 font-semibold cursor-pointer">
                        <input
                          type="checkbox"
                          disabled={!isAdmin}
                          checked={Boolean(activeDetail.googleFormDone)}
                          onChange={(e) => onToggleChecklist(activeDetail, 'googleFormDone', e.target.checked)}
                          className="h-4 w-4 accent-[#103D2B]"
                        />
                        {b.googleFormDone}
                      </label>
                    </div>
                  </div>

                  <div className="space-y-2.5 text-sm">
                    <div className="flex items-center gap-2.5">
                      <Phone className="h-4 w-4 text-[#16804A] shrink-0" />
                      <PhoneQuickActions phone={activeDetail.mobileNo} language={language} />
                    </div>
                    {activeDetail.email && (
                      <div className="flex items-center gap-2.5">
                        <Mail className="h-4 w-4 text-[#16804A] shrink-0" />
                        <EmailQuickLink email={activeDetail.email} language={language} />
                      </div>
                    )}
                    <div className="flex items-center gap-2.5">
                      <User className="h-4 w-4 text-[#16804A]" />
                      <span>
                        {b.teamLeader}: {activeDetail.teamLeader || '—'} ({activeDetail.boostFrom || '—'})
                      </span>
                    </div>
                    <div className="flex items-center gap-2.5 tabular-nums">
                      <Calendar className="h-4 w-4 text-[#16804A]" />
                      <span>
                        {formatDateShort(activeDetail.startDate, language)} —{' '}
                        {activeDetail.hasNoEndDate ? b.noEndDate : formatDateShort(d.effectiveEndDate, language)} (
                        {toLocaleDigits(`${d.runningDays}d`, language)})
                      </span>
                    </div>
                    <div className="pt-1">{renderAlert(d.alertState, d.daysLeft)}</div>
                    {(activeDetail.facebookPageLink || activeDetail.boostPostLink) && (
                      <div className="flex flex-wrap items-center gap-2.5 pt-1">
                        {activeDetail.facebookPageLink && (
                          <SafeExternalActionLink url={activeDetail.facebookPageLink} label={b.fbPage} facebook />
                        )}
                        {activeDetail.boostPostLink && (
                          <SafeExternalActionLink url={activeDetail.boostPostLink} label={b.boostPostLink} />
                        )}
                      </div>
                    )}
                  </div>

                  {(activeDetail.problem || activeDetail.solution) && (
                    <div className="space-y-2 pt-3 border-t border-[#172B24]/8 dark:border-[#23372F]">
                      {activeDetail.problem && (
                        <div className="rounded-xl bg-[#D92332]/8 dark:bg-rose-500/15 p-3 text-xs">
                          <div className="font-semibold text-[#D92332] dark:text-rose-300">{b.problem}</div>
                          <p className="mt-1">{activeDetail.problem}</p>
                        </div>
                      )}
                      {activeDetail.solution && (
                        <div className="rounded-xl bg-[#16804A]/8 dark:bg-emerald-500/15 p-3 text-xs">
                          <div className="font-semibold text-[#16804A] dark:text-emerald-300">{b.solution}</div>
                          <p className="mt-1">{activeDetail.solution}</p>
                        </div>
                      )}
                    </div>
                  )}

                  <div className="pt-3 border-t border-[#172B24]/8 dark:border-[#23372F]">
                    <h4 className="text-xs font-semibold text-[#5B6F67] mb-2">
                      {t.campaigns.linkedPayments} ({formatNumber(linkedPayments.length, language)})
                    </h4>
                    <div className="divide-y divide-[#172B24]/7 dark:divide-[#23372F]">
                      {linkedPayments.map((p) => {
                        const payM = formatMoney(p.amountUsd, p.exchangeRate, currencyView, language);
                        return (
                          <div key={p.id} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                            <div>
                              <div className="font-semibold">{p.invoiceNo}</div>
                              <div className="text-[#6B7F77]">{p.description}</div>
                            </div>
                            <div className="text-right flex flex-col items-end gap-1">
                              <span className="font-semibold tabular-nums">{payM.primary}</span>
                              <span className="text-[10px] text-[#6B7F77] tabular-nums">{payM.secondary}</span>
                              <PaymentStatusText status={p.status} lang={language} />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              );
            })()}

            {isAdmin && (
              <div className="p-5 border-t border-[#172B24]/8 dark:border-[#23372F] flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => {
                    const target = activeDetail;
                    setSelected(null);
                    onEdit(target);
                  }}
                  className="flex-1 h-11 rounded-xl bg-[#103D2B] text-white dark:bg-[#16804A] text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Edit3 className="h-4 w-4" />
                  {t.campaigns.editCampaign}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const target = activeDetail;
                    setSelected(null);
                    onDelete(target);
                  }}
                  className="h-11 px-4 rounded-xl border border-[#D92332]/25 text-[#D92332] text-sm font-semibold cursor-pointer"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
