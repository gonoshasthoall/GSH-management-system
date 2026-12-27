import { useMemo, useState } from 'react';
import { Search, Plus, Edit3, Trash2, MapPin, Clock, User, CheckCircle2 } from 'lucide-react';
import type { Appointment, AppointmentStatus, Language } from '../types/gsh';
import { getCopy, localizeAptType } from '../lib/i18n';
import { formatDateShort, toLocaleDigits } from '../lib/format';
import { AppointmentStatusText } from './StatusIndicator';

interface AppointmentsViewProps {
  appointments: Appointment[];
  language: Language;
  isAdmin: boolean;
  onAdd: () => void;
  onEdit: (appointment: Appointment) => void;
  onStatusChange: (appointment: Appointment, status: AppointmentStatus) => void;
  onDelete: (appointment: Appointment) => void;
}

export function AppointmentsView({
  appointments,
  language,
  isAdmin,
  onAdd,
  onEdit,
  onStatusChange,
  onDelete,
}: AppointmentsViewProps) {
  const t = getCopy(language);
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | AppointmentStatus>('all');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return appointments
      .filter((a) => {
        if (statusFilter !== 'all' && a.status !== statusFilter) return false;
        if (!q) return true;
        return (
          a.title.toLowerCase().includes(q) ||
          a.titleBn.toLowerCase().includes(q) ||
          a.participant.toLowerCase().includes(q) ||
          a.branch.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`));
  }, [appointments, query, statusFilter]);

  const parseDateParts = (dateStr: string) => {
    const d = new Date(`${dateStr}T00:00:00`);
    if (Number.isNaN(d.getTime())) return { day: toLocaleDigits(dateStr, language), month: '' };
    return {
      day: toLocaleDigits(String(d.getDate()).padStart(2, '0'), language),
      month: new Intl.DateTimeFormat(language === 'bn' ? 'bn-BD' : 'en-GB', { month: 'short' }).format(d),
    };
  };

  return (
    <div className="gsh-page-enter space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight">{t.appointments.title}</h2>
          <p className="mt-1 text-sm text-[#5B6F67] dark:text-[#9EB3AA]">{t.appointments.subtitle}</p>
        </div>
        {isAdmin && (
          <button
            type="button"
            onClick={onAdd}
            className="inline-flex items-center justify-center gap-2 h-11 px-5 rounded-xl bg-[#103D2B] text-white hover:bg-[#0B2A1E] dark:bg-[#16804A] dark:hover:bg-[#1F9A5B] text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap self-start sm:self-auto"
          >
            <Plus className="h-4 w-4" strokeWidth={2.2} />
            {t.appointments.addAppointment}
          </button>
        )}
      </div>

      <section className="rounded-2xl bg-white dark:bg-[#121E19] border border-[#172B24]/8 dark:border-[#23372F] p-4 flex flex-col md:flex-row gap-3 md:items-center">
        <div className="relative flex-1">
          <Search className="h-4 w-4 text-[#788C84] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t.appointments.searchPlaceholder}
            className="w-full h-11 pl-10 pr-4 rounded-xl bg-[#F5F7F6] dark:bg-[#1B2B24] border border-transparent focus:border-[#16804A] text-sm outline-none"
          />
        </div>
        <div className="flex items-center gap-1.5 overflow-x-auto">
          {(
            [
              ['all', t.appointments.allStatuses],
              ['upcoming', t.appointments.upcoming],
              ['completed', t.appointments.completed],
              ['cancelled', t.appointments.cancelled],
            ] as const
          ).map(([val, label]) => (
            <button
              key={val}
              type="button"
              onClick={() => setStatusFilter(val)}
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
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

      {filtered.length === 0 ? (
        <div className="rounded-3xl bg-white dark:bg-[#121E19] border border-[#172B24]/8 dark:border-[#23372F] px-6 py-12 text-center text-sm text-[#5B6F67] dark:text-[#9EB3AA]">
          {t.appointments.noResults}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {filtered.map((a) => {
            const dp = parseDateParts(a.date);
            return (
              <div
                key={a.id}
                className="rounded-2xl bg-white dark:bg-[#121E19] border border-[#172B24]/8 dark:border-[#23372F] p-5 flex gap-4"
              >
                <div className="shrink-0 w-16 h-16 rounded-2xl bg-[#103D2B]/8 dark:bg-[#16804A]/20 flex flex-col items-center justify-center">
                  <span className="text-[11px] font-semibold text-[#16804A] dark:text-emerald-300">
                    {dp.month}
                  </span>
                  <span className="text-xl font-bold tabular-nums text-[#103D2B] dark:text-white leading-tight">
                    {dp.day}
                  </span>
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-xs text-[#6B7F77] dark:text-[#8DA39A]">
                        {localizeAptType(a.type, language)}
                      </div>
                      <h3 className="text-base font-semibold leading-snug mt-0.5">
                        {language === 'bn' ? a.titleBn : a.title}
                      </h3>
                    </div>
                    <AppointmentStatusText status={a.status} lang={language} />
                  </div>

                  <div className="mt-3 space-y-1.5 text-xs text-[#4A5E56] dark:text-[#A9BCB4]">
                    <div className="flex items-center gap-2">
                      <Clock className="h-3.5 w-3.5 shrink-0 text-[#16804A]" />
                      <span className="tabular-nums">
                        {formatDateShort(a.date, language)} · {toLocaleDigits(a.time, language)} · {toLocaleDigits(a.durationMins, language)}{' '}
                        {t.appointments.minutes}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <User className="h-3.5 w-3.5 shrink-0 text-[#16804A]" />
                      <span className="truncate">{a.participant}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <MapPin className="h-3.5 w-3.5 shrink-0 text-[#16804A]" />
                      <span className="truncate">{a.branch}</span>
                    </div>
                  </div>

                  {a.notes && (
                    <p className="mt-3 text-xs text-[#5B6F67] dark:text-[#9EB3AA] leading-relaxed">
                      {a.notes}
                    </p>
                  )}

                  {isAdmin && (
                    <div className="mt-4 pt-3 border-t border-[#172B24]/7 dark:border-[#23372F] flex flex-wrap items-center gap-2">
                      {a.status === 'upcoming' && (
                        <button
                          type="button"
                          onClick={() => onStatusChange(a, 'completed')}
                          className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-[#16804A] text-white text-xs font-semibold cursor-pointer"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          {t.appointments.markComplete}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onEdit(a)}
                        className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-[#103D2B]/8 dark:bg-[#1B2B24] text-[#103D2B] dark:text-emerald-300 text-xs font-semibold cursor-pointer"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                        {t.common.edit}
                      </button>
                      <button
                        type="button"
                        onClick={() => onDelete(a)}
                        className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-[#D92332]/8 dark:bg-rose-500/15 text-[#D92332] dark:text-rose-300 text-xs font-semibold cursor-pointer ml-auto"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        {t.common.delete}
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
