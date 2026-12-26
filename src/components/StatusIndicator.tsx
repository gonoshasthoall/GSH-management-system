import { CheckCircle2, Clock, PauseCircle, FileEdit, AlertCircle, XCircle } from 'lucide-react';
import type { AppointmentStatus, CampaignStatus, PaymentStatus, Language } from '../types/gsh';
import { getCopy } from '../lib/i18n';

export function CampaignStatusText({ status, lang }: { status: CampaignStatus; lang: Language }) {
  const t = getCopy(lang).campaigns;
  const map: Record<CampaignStatus, { label: string; color: string; Icon: typeof CheckCircle2 }> = {
    active: { label: t.statusActive, color: 'text-[#16804A] dark:text-emerald-400', Icon: CheckCircle2 },
    paused: { label: t.statusPaused, color: 'text-[#B57B0E] dark:text-amber-400', Icon: PauseCircle },
    completed: { label: t.statusCompleted, color: 'text-[#103D2B] dark:text-teal-300', Icon: CheckCircle2 },
    draft: { label: t.statusDraft, color: 'text-[#52655E] dark:text-[#9EB3AA]', Icon: FileEdit },
  };
  const cfg = map[status];
  const Icon = cfg.Icon;
  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap ${cfg.color}`}>
      <Icon className="h-3.5 w-3.5 shrink-0" strokeWidth={1.85} />
      {cfg.label}
    </span>
  );
}

export function PaymentStatusText({ status, lang }: { status: PaymentStatus; lang: Language }) {
  const t = getCopy(lang).payments;
  const map: Record<PaymentStatus, { label: string; cls: string; Icon: typeof CheckCircle2 }> = {
    paid: {
      label: t.paid,
      cls: 'text-[#16804A] bg-[#16804A]/8 dark:text-emerald-300 dark:bg-emerald-500/15',
      Icon: CheckCircle2,
    },
    partial: {
      label: t.partial,
      cls: 'text-[#A6710E] bg-[#D99A22]/12 dark:text-amber-300 dark:bg-amber-500/15',
      Icon: Clock,
    },
    pending: {
      label: t.pending,
      cls: 'text-[#D92332] bg-[#D92332]/8 dark:text-rose-300 dark:bg-rose-500/15',
      Icon: AlertCircle,
    },
  };
  const cfg = map[status];
  const Icon = cfg.Icon;
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium whitespace-nowrap ${cfg.cls}`}>
      <Icon className="h-3.5 w-3.5 shrink-0" strokeWidth={1.85} />
      {cfg.label}
    </span>
  );
}

export function AppointmentStatusText({ status, lang }: { status: AppointmentStatus; lang: Language }) {
  const t = getCopy(lang).appointments;
  const map: Record<AppointmentStatus, { label: string; cls: string; Icon: typeof Clock }> = {
    upcoming: {
      label: t.upcoming,
      cls: 'text-[#103D2B] bg-[#103D2B]/8 dark:text-emerald-300 dark:bg-emerald-500/15',
      Icon: Clock,
    },
    completed: {
      label: t.completed,
      cls: 'text-[#16804A] bg-[#16804A]/8 dark:text-emerald-300 dark:bg-emerald-500/15',
      Icon: CheckCircle2,
    },
    cancelled: {
      label: t.cancelled,
      cls: 'text-[#D92332] bg-[#D92332]/8 dark:text-rose-300 dark:bg-rose-500/15',
      Icon: XCircle,
    },
  };
  const cfg = map[status];
  const Icon = cfg.Icon;
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium whitespace-nowrap ${cfg.cls}`}>
      <Icon className="h-3.5 w-3.5 shrink-0" strokeWidth={1.85} />
      {cfg.label}
    </span>
  );
}
