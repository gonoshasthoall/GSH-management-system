import { useMemo, useState } from 'react';
import {
  Plus,
  Search,
  Phone,
  Mail,
  MapPin,
  Briefcase,
  Edit3,
  Trash2,
  UserCheck,
  Building2,
} from 'lucide-react';
import type {
  Campaign,
  CurrencyView,
  FinancialSettings,
  Language,
  TeamLeader,
} from '../types/gsh';
import { getCopy } from '../lib/i18n';
import { formatBdt, formatUsd, toLocaleDigits } from '../lib/format';
import { safeInternalUploadUrl } from '../lib/imageUpload';
import { EmailQuickLink, PhoneQuickActions, SafeExternalActionLink } from './ContactActions';

interface TeamLeadersViewProps {
  teamLeaders: TeamLeader[];
  campaigns: Campaign[];
  settings: FinancialSettings;
  language: Language;
  currencyView: CurrencyView;
  isAdmin: boolean;
  onAdd: () => void;
  onEdit: (leader: TeamLeader) => void;
  onDelete: (leader: TeamLeader) => void;
}

export function TeamLeadersView({
  teamLeaders,
  campaigns,
  settings,
  language,
  currencyView,
  isAdmin,
  onAdd,
  onEdit,
  onDelete,
}: TeamLeadersViewProps) {
  const t = getCopy(language);
  const tl = t.teamLeaders;
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');

  const rate = settings.usdToBdtRate || 145;

  const leaderStats = useMemo(() => {
    const map = new Map<
      string,
      { campaignsCount: number; billDoneCount: number; spendUsd: number; leads: number }
    >();
    for (const c of campaigns) {
      const key = (c.teamLeader || c.owner || '').trim().toLowerCase();
      if (!key) continue;
      const cur = map.get(key) || { campaignsCount: 0, billDoneCount: 0, spendUsd: 0, leads: 0 };
      cur.campaignsCount += 1;
      if (c.billStatus === 'done') cur.billDoneCount += 1;
      cur.spendUsd += c.spendUsd || 0;
      cur.leads += c.smsLeads || c.leads || 0;
      map.set(key, cur);
    }
    return map;
  }, [campaigns]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return teamLeaders.filter((item) => {
      if (statusFilter !== 'all' && item.status !== statusFilter) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.nameBn.toLowerCase().includes(q) ||
        item.phone.toLowerCase().includes(q) ||
        item.email.toLowerCase().includes(q) ||
        item.region.toLowerCase().includes(q) ||
        item.designation.toLowerCase().includes(q) ||
        item.department.toLowerCase().includes(q)
      );
    });
  }, [teamLeaders, search, statusFilter]);

  const formatMoney = (usd: number) =>
    currencyView === 'usd'
      ? formatUsd(usd, language, false, true)
      : formatBdt(usd * rate, language, false, true);

  return (
    <div className="gsh-page-enter space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight">{tl.title}</h2>
          <p className="mt-1 text-sm text-[#5B6F67] dark:text-[#9EB3AA]">{tl.subtitle}</p>
        </div>
        {isAdmin && (
          <button
            type="button"
            onClick={onAdd}
            className="inline-flex items-center justify-center gap-2 h-11 px-5 rounded-xl bg-[#103D2B] text-white hover:bg-[#0B2A1E] dark:bg-[#16804A] dark:hover:bg-[#1F9A5B] text-sm font-semibold transition-colors cursor-pointer self-start sm:self-auto"
          >
            <Plus className="h-4 w-4" />
            {tl.addLeader}
          </button>
        )}
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="h-4 w-4 text-[#6B7F77] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={tl.searchPlaceholder}
            className="w-full h-11 pl-10 pr-4 rounded-xl bg-white dark:bg-[#121E19] border border-[#172B24]/10 dark:border-[#23372F] text-sm outline-none focus:border-[#16804A]"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as 'all' | 'active' | 'inactive')}
          aria-label={tl.status}
          className="h-11 px-4 rounded-xl bg-white dark:bg-[#121E19] border border-[#172B24]/10 dark:border-[#23372F] text-sm font-medium outline-none focus:border-[#16804A] sm:w-44"
        >
          <option value="all">{t.campaigns.allStatuses}</option>
          <option value="active">{tl.active}</option>
          <option value="inactive">{tl.inactive}</option>
        </select>
      </div>

      {/* Cards Grid */}
      {filtered.length === 0 ? (
        <div className="rounded-3xl bg-white dark:bg-[#121E19] border border-[#172B24]/8 dark:border-[#23372F] p-12 text-center">
          <div className="mx-auto h-12 w-12 rounded-2xl bg-[#103D2B]/8 dark:bg-[#16804A]/20 text-[#103D2B] dark:text-emerald-300 flex items-center justify-center">
            <UserCheck className="h-6 w-6" />
          </div>
          <p className="mt-4 text-sm font-medium text-[#5B6F67] dark:text-[#9EB3AA]">
            {tl.noResults}
          </p>
          {isAdmin && teamLeaders.length === 0 && (
            <button
              type="button"
              onClick={onAdd}
              className="mt-4 inline-flex items-center gap-2 h-10 px-4 rounded-xl bg-[#103D2B] text-white dark:bg-[#16804A] text-xs font-semibold cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              {tl.addLeader}
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {filtered.map((leader) => {
            const avatar = safeInternalUploadUrl(leader.avatarUrl);
            const displayName = language === 'bn' && leader.nameBn ? leader.nameBn : leader.name;
            const secondaryName =
              language === 'bn' && leader.nameBn && leader.nameBn !== leader.name
                ? leader.name
                : leader.nameBn && leader.nameBn !== leader.name
                ? leader.nameBn
                : '';
            const statsByEn = leaderStats.get(leader.name.trim().toLowerCase());
            const statsByBn = leader.nameBn
              ? leaderStats.get(leader.nameBn.trim().toLowerCase())
              : undefined;
            const stats = {
              campaignsCount: (statsByEn?.campaignsCount || 0) + (statsByBn && statsByBn !== statsByEn ? statsByBn.campaignsCount : 0),
              billDoneCount: (statsByEn?.billDoneCount || 0) + (statsByBn && statsByBn !== statsByEn ? statsByBn.billDoneCount : 0),
              spendUsd: (statsByEn?.spendUsd || 0) + (statsByBn && statsByBn !== statsByEn ? statsByBn.spendUsd : 0),
              leads: (statsByEn?.leads || 0) + (statsByBn && statsByBn !== statsByEn ? statsByBn.leads : 0),
            };
            const initials = (leader.name || 'TL')
              .split(/\s+/)
              .filter(Boolean)
              .slice(0, 2)
              .map((p) => p[0])
              .join('')
              .toUpperCase();

            return (
              <article
                key={leader.id}
                className="rounded-3xl bg-white dark:bg-[#121E19] border border-[#172B24]/8 dark:border-[#23372F] p-5 flex flex-col justify-between gap-4 hover:border-[#16804A]/35 transition-colors"
              >
                <div className="space-y-4">
                  {/* Top identity row */}
                  <div className="flex items-start gap-3.5">
                    {avatar ? (
                      <img
                        src={avatar}
                        alt={displayName}
                        className="h-14 w-14 rounded-2xl object-cover border border-[#16804A]/20 shrink-0 bg-[#F5F7F6]"
                      />
                    ) : (
                      <div className="h-14 w-14 rounded-2xl bg-[#103D2B] text-white dark:bg-[#16804A] flex items-center justify-center text-base font-bold shrink-0">
                        {initials || 'TL'}
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h3 className="text-base font-semibold truncate">{displayName}</h3>
                          {secondaryName && (
                            <p className="text-xs text-[#6B7F77] dark:text-[#8DA39A] truncate">
                              {secondaryName}
                            </p>
                          )}
                        </div>
                        <span
                          className={`shrink-0 inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                            leader.status === 'active'
                              ? 'bg-[#16804A]/12 text-[#16804A] dark:text-emerald-300'
                              : 'bg-[#6B7F77]/15 text-[#5B6F67] dark:text-[#9EB3AA]'
                          }`}
                        >
                          {leader.status === 'active' ? tl.active : tl.inactive}
                        </span>
                      </div>
                      {leader.designation && (
                        <div className="mt-1.5 flex items-center gap-1.5 text-xs font-medium text-[#395047] dark:text-[#C5D5CE]">
                          <Briefcase className="h-3.5 w-3.5 text-[#16804A] shrink-0" />
                          <span className="truncate">{leader.designation}</span>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Contact & Org metadata */}
                  <div className="space-y-2 text-xs text-[#395047] dark:text-[#C5D5CE]">
                    {leader.phone && (
                      <PhoneQuickActions phone={leader.phone} language={language} />
                    )}
                    {leader.email && (
                      <div className="min-w-0">
                        <EmailQuickLink email={leader.email} language={language} />
                      </div>
                    )}
                    {leader.facebookId && (
                      <div className="pt-0.5">
                        <SafeExternalActionLink url={leader.facebookId} label={leader.facebookId} facebook compact />
                      </div>
                    )}
                    {(leader.department || leader.region) && (
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
                        {leader.department && (
                          <span className="inline-flex items-center gap-1.5">
                            <Building2 className="h-3.5 w-3.5 text-[#6B7F77] shrink-0" />
                            <span>{leader.department}</span>
                          </span>
                        )}
                        {leader.region && (
                          <span className="inline-flex items-center gap-1.5">
                            <MapPin className="h-3.5 w-3.5 text-[#6B7F77] shrink-0" />
                            <span>{leader.region}</span>
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Live Campaign Performance Grid */}
                  <div className="grid grid-cols-2 gap-2.5 pt-2 border-t border-[#172B24]/7 dark:border-[#23372F]">
                    <div className="rounded-2xl bg-[#F5F7F6] dark:bg-[#1B2B24] px-3 py-2.5">
                      <div className="text-[11px] text-[#6B7F77] dark:text-[#8DA39A]">
                        {tl.campaignsCount}
                      </div>
                      <div className="mt-0.5 text-base font-bold tabular-nums">
                        {toLocaleDigits(stats.campaignsCount, language)}
                      </div>
                    </div>
                    <div className="rounded-2xl bg-[#16804A]/10 dark:bg-emerald-500/15 px-3 py-2.5">
                      <div className="text-[11px] text-[#103D2B] dark:text-emerald-200">
                        {tl.billDoneCount}
                      </div>
                      <div className="mt-0.5 text-base font-bold tabular-nums text-[#16804A] dark:text-emerald-300">
                        {toLocaleDigits(stats.billDoneCount, language)}
                      </div>
                    </div>
                    <div className="rounded-2xl bg-[#F5F7F6] dark:bg-[#1B2B24] px-3 py-2.5">
                      <div className="text-[11px] text-[#6B7F77] dark:text-[#8DA39A]">
                        {tl.totalSpend}
                      </div>
                      <div className="mt-0.5 text-sm font-bold tabular-nums truncate">
                        {formatMoney(stats.spendUsd)}
                      </div>
                    </div>
                    <div className="rounded-2xl bg-[#F5F7F6] dark:bg-[#1B2B24] px-3 py-2.5">
                      <div className="text-[11px] text-[#6B7F77] dark:text-[#8DA39A]">
                        {tl.totalLeads}
                      </div>
                      <div className="mt-0.5 text-sm font-bold tabular-nums">
                        {toLocaleDigits(stats.leads, language)}
                      </div>
                    </div>
                  </div>

                  {leader.notes && (
                    <p className="text-xs text-[#5B6F67] dark:text-[#9EB3AA] leading-relaxed line-clamp-2">
                      {leader.notes}
                    </p>
                  )}
                </div>

                {isAdmin && (
                  <div className="flex items-center justify-end gap-2 pt-3 border-t border-[#172B24]/7 dark:border-[#23372F]">
                    <button
                      type="button"
                      onClick={() => onEdit(leader)}
                      className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl bg-[#F5F7F6] dark:bg-[#1B2B24] hover:bg-[#103D2B]/10 text-xs font-semibold cursor-pointer transition-colors"
                    >
                      <Edit3 className="h-3.5 w-3.5 text-[#16804A]" />
                      {t.common.edit}
                    </button>
                    <button
                      type="button"
                      onClick={() => onDelete(leader)}
                      className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl bg-[#D92332]/10 hover:bg-[#D92332]/20 text-[#D92332] dark:text-rose-300 text-xs font-semibold cursor-pointer transition-colors"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      {t.common.delete}
                    </button>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
