import type { Campaign, FinancialSettings } from '../types/gsh.ts';
import { getLocalTodayIso } from './format.ts';

export function round2(val: number): number {
  if (!Number.isFinite(val)) return 0;
  return Math.round(val * 100) / 100;
}

export function calculateDollarRateBreakdown(
  mainDollarRate: number,
  vatRatePercent: number,
  taxRatePercent: number
): { vatTaxAmount: number; totalRate: number } {
  const main = Number.isFinite(mainDollarRate) && mainDollarRate > 0 ? mainDollarRate : 0;
  const vat = Number.isFinite(vatRatePercent) && vatRatePercent > 0 ? vatRatePercent : 0;
  const tax = Number.isFinite(taxRatePercent) && taxRatePercent > 0 ? taxRatePercent : 0;
  const rawVatTax = main * ((vat + tax) / 100);
  const vatTaxAmount = round2(rawVatTax);
  const totalRate = round2(main + rawVatTax);
  return { vatTaxAmount, totalRate };
}

export function parseIsoDate(dateStr: string | null | undefined): Date | null {
  if (!dateStr) return null;
  const clean = dateStr.includes('T') ? dateStr.slice(0, 10) : dateStr.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(clean)) return null;
  const [y, m, d] = clean.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return Number.isNaN(dt.getTime()) ? null : dt;
}

export function toIsoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function addDaysIso(dateStr: string | null | undefined, days: number): string {
  const base = parseIsoDate(dateStr) || parseIsoDate(getLocalTodayIso())!;
  const copy = new Date(base.getTime());
  copy.setUTCDate(copy.getUTCDate() + Math.round(days));
  return toIsoDate(copy);
}

export function diffDaysIso(fromDateStr: string | null | undefined, toDateStr: string | null | undefined): number {
  const a = parseIsoDate(fromDateStr);
  const b = parseIsoDate(toDateStr);
  if (!a || !b) return 0;
  return Math.round((b.getTime() - a.getTime()) / (1000 * 60 * 60 * 24));
}

export interface CampaignDerived {
  capUsd: number;
  totalAllowedUsd: number;
  remainingUsd: number;
  remainingBdt: number;
  billBdt: number;
  effectiveEndDate: string;
  runningDays: number;
  daysLeft: number;
  alertState: 'active' | 'today' | 'expired';
}

export function computeCampaignDerived(
  campaign: Campaign,
  settings: FinancialSettings,
  refDateIso?: string
): CampaignDerived {
  const todayIso = refDateIso || getLocalTodayIso();
  const fx = settings.usdToBdtRate > 0 ? settings.usdToBdtRate : 145;
  const capUsd =
    campaign.budgetCapUsd > 0 ? campaign.budgetCapUsd : settings.defaultBudgetCapUsd || 21;
  const extUsd = Number.isFinite(campaign.dollarExtendedUsd) ? campaign.dollarExtendedUsd : 0;
  const totalAllowedUsd = round2(capUsd + extUsd);
  const spend = Number.isFinite(campaign.spendUsd) ? campaign.spendUsd : 0;
  const remainingUsd = round2(Math.max(0, totalAllowedUsd - spend));
  const remainingBdt = round2(remainingUsd * fx);
  const billBdt = round2(spend * fx);

  const baseEnd =
    campaign.hasNoEndDate || !campaign.endDate
      ? addDaysIso(campaign.startDate, 7)
      : campaign.endDate;
  const extDays = Number.isFinite(campaign.boostDateExtendedDays)
    ? campaign.boostDateExtendedDays
    : 0;
  const effectiveEndDate = addDaysIso(baseEnd, extDays);

  const runningDays = Math.max(0, diffDaysIso(campaign.startDate, effectiveEndDate));
  const daysLeft = diffDaysIso(todayIso, effectiveEndDate);
  const alertState: 'active' | 'today' | 'expired' =
    daysLeft > 0 ? 'active' : daysLeft === 0 ? 'today' : 'expired';

  return {
    capUsd,
    totalAllowedUsd,
    remainingUsd,
    remainingBdt,
    billBdt,
    effectiveEndDate,
    runningDays,
    daysLeft,
    alertState,
  };
}

export function safeExternalUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}
