import React, { useEffect, useState } from 'react';
import { X, AlertTriangle, Eye, EyeOff, Camera, Image as ImageIcon, Trash2 } from 'lucide-react';
import type {
  Appointment,
  AppointmentStatus,
  AppointmentType,
  BillStatus,
  BoostUpdateStatus,
  Campaign,
  CampaignChannel,
  CampaignStatus,
  CampaignType,
  Language,
  Payment,
  PaymentMethod,
  PaymentStatus,
  TeamLeader,
  UserRole,
} from '../types/gsh';
import {
  getCopy,
  localizeAptType,
  localizeChannel,
  localizeMethod,
} from '../lib/i18n';
import { formatBdt } from '../lib/format';
import { compressImageFile, safeInternalUploadUrl } from '../lib/imageUpload';

const inputCls =
  'w-full h-11 px-3.5 rounded-xl bg-[#F5F7F6] dark:bg-[#1B2B24] text-sm outline-none border border-transparent focus:border-[#16804A] transition-colors';

function ModalFrame({
  title,
  closeLabel,
  onClose,
  children,
}: {
  title: string;
  closeLabel: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
      <div className="fixed inset-0 bg-black/50 backdrop-blur-[2px]" onClick={onClose} />
      <div className="gsh-modal-enter relative w-full max-w-xl max-h-[90vh] flex flex-col rounded-3xl bg-white dark:bg-[#121E19] border border-[#172B24]/10 dark:border-[#23372F] shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#172B24]/8 dark:border-[#23372F]">
          <h3 className="text-base font-semibold">{title}</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label={closeLabel}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl hover:bg-[#103D2B]/6 dark:hover:bg-white/8 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto gsh-scroll p-6">{children}</div>
      </div>
    </div>
  );
}

export function CampaignFormModal({
  open,
  initial,
  teamLeaders = [],
  defaultBudgetCapUsd = 21,
  language,
  onClose,
  onSave,
}: {
  open: boolean;
  initial: Campaign | null;
  teamLeaders?: TeamLeader[];
  defaultBudgetCapUsd?: number;
  language: Language;
  onClose: () => void;
  onSave: (data: Partial<Campaign> & { autoLinkPayment?: boolean }, id?: string) => Promise<void>;
}) {
  const t = getCopy(language);
  const [form, setForm] = useState<Partial<Campaign>>({});
  const [autoLinkPayment, setAutoLinkPayment] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setAutoLinkPayment(true);
    setForm(
      initial || {
        code: '',
        name: '',
        nameBn: '',
        mobileNo: '',
        email: '',
        teamLeader: '',
        boostNo: '1st Boost',
        boostFrom: 'Gonoshastho Homeo',
        boostRequestDate: new Date().toISOString().slice(0, 10),
        campaignType: 'new',
        adType: 'SMS / Messages',
        resultsRaw: '0',
        billStatus: 'pending',
        boostDone: false,
        websiteDone: false,
        googleFormDone: false,
        boostStatus: 'active',
        channel: 'Meta Ads',
        status: 'active',
        region: 'Dhaka Division',
        owner: '',
        startDate: new Date().toISOString().slice(0, 10),
        endDate: new Date(Date.now() + 1000 * 60 * 60 * 24 * 7).toISOString().slice(0, 10),
        hasNoEndDate: false,
        boostDateExtendedDays: 0,
        dollarExtendedUsd: 0,
        budgetCapUsd: defaultBudgetCapUsd,
        budgetUsd: defaultBudgetCapUsd,
        spendUsd: 0,
        reach: 0,
        impressions: 0,
        leads: 0,
        smsLeads: 0,
        conversions: 0,
        problem: '',
        solution: '',
        facebookPageLink: '',
        boostPostLink: '',
        adCreativeId: '',
        notes: '',
      }
    );
  }, [open, initial, defaultBudgetCapUsd]);

  if (!open) return null;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const cap = Number(form.budgetCapUsd ?? defaultBudgetCapUsd);
      const sms = Number(form.smsLeads ?? form.leads ?? 0);
      await onSave(
        {
          ...form,
          owner: form.teamLeader || form.owner || '',
          budgetCapUsd: cap,
          budgetUsd: Number(form.budgetUsd || cap),
          smsLeads: sms,
          leads: sms,
          ...(initial ? {} : { autoLinkPayment }),
        },
        initial?.id
      );
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalFrame
      title={initial ? t.modals.campaignEditTitle : t.modals.campaignCreateTitle}
      closeLabel={t.common.close}
      onClose={onClose}
    >
      <form onSubmit={submit} className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <label className="space-y-1 text-xs font-medium sm:col-span-2">
            <span className="text-[#5B6F67] dark:text-[#9EB3AA]">{t.modals.campaignNameEn}</span>
            <input
              required
              value={form.name || ''}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className={inputCls}
            />
          </label>
          <label className="space-y-1 text-xs font-medium sm:col-span-2">
            <span className="text-[#5B6F67] dark:text-[#9EB3AA]">{t.modals.campaignNameBn}</span>
            <input
              value={form.nameBn || ''}
              onChange={(e) => setForm({ ...form, nameBn: e.target.value })}
              className={inputCls}
            />
          </label>
          <label className="space-y-1 text-xs font-medium">
            <span className="text-[#5B6F67] dark:text-[#9EB3AA]">{t.boost.mobileNo}</span>
            <input
              value={form.mobileNo || ''}
              onChange={(e) => setForm({ ...form, mobileNo: e.target.value })}
              placeholder="01XXXXXXXXX"
              className={`${inputCls} tabular-nums`}
            />
          </label>
          <label className="space-y-1 text-xs font-medium">
            <span className="text-[#5B6F67] dark:text-[#9EB3AA]">{t.boost.emailCol}</span>
            <input
              type="email"
              value={form.email || ''}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              placeholder="client@gmail.com"
              className={inputCls}
            />
          </label>
          <label className="space-y-1 text-xs font-medium">
            <span className="text-[#5B6F67] dark:text-[#9EB3AA]">{t.boost.teamLeader}</span>
            <input
              list="gsh-team-leader-options"
              value={form.teamLeader ?? form.owner ?? ''}
              onChange={(e) => setForm({ ...form, teamLeader: e.target.value, owner: e.target.value })}
              placeholder={t.teamLeaders.selectLeaderHint}
              className={inputCls}
            />
            <datalist id="gsh-team-leader-options">
              {teamLeaders.map((tl) => (
                <option key={tl.id} value={tl.name}>
                  {tl.designation ? `${tl.name} (${tl.designation})` : tl.name}
                </option>
              ))}
            </datalist>
          </label>
          <label className="space-y-1 text-xs font-medium">
            <span className="text-[#5B6F67] dark:text-[#9EB3AA]">{t.boost.boostFrom}</span>
            <select
              value={form.boostFrom || 'Gonoshastho Homeo'}
              onChange={(e) => setForm({ ...form, boostFrom: e.target.value })}
              className={inputCls}
            >
              <option value="Gonoshastho Homeo">Gonoshastho Homeo</option>
              <option value="MD SIR Boost">MD SIR Boost</option>
              <option value="Personal Boost">Personal Boost</option>
            </select>
          </label>
          <label className="space-y-1 text-xs font-medium">
            <span className="text-[#5B6F67] dark:text-[#9EB3AA]">{t.boost.boostNo}</span>
            <select
              value={form.boostNo || '1st Boost'}
              onChange={(e) => setForm({ ...form, boostNo: e.target.value })}
              className={inputCls}
            >
              <option value="1st Boost">1st Boost</option>
              <option value="2nd Boost">2nd Boost</option>
              <option value="3rd Boost">3rd Boost</option>
              <option value="4th Boost">4th Boost</option>
              <option value="5th Boost">5th Boost</option>
              <option value="3rd+4th Boost">3rd+4th Boost</option>
            </select>
          </label>
          <label className="space-y-1 text-xs font-medium">
            <span className="text-[#5B6F67] dark:text-[#9EB3AA]">{t.boost.type}</span>
            <select
              value={form.campaignType || 'new'}
              onChange={(e) => setForm({ ...form, campaignType: e.target.value as CampaignType })}
              className={inputCls}
            >
              <option value="new">{t.boost.newType}</option>
              <option value="old">{t.boost.oldType}</option>
              <option value="other">{t.boost.otherType}</option>
            </select>
          </label>
          <label className="space-y-1 text-xs font-medium">
            <span className="text-[#5B6F67] dark:text-[#9EB3AA]">{t.boost.adType}</span>
            <select
              value={form.adType || 'SMS / Messages'}
              onChange={(e) => setForm({ ...form, adType: e.target.value })}
              className={inputCls}
            >
              <option value="SMS / Messages">SMS / Messages</option>
              <option value="Leads Objective">Leads Objective</option>
              <option value="Link Clicks">Link Clicks</option>
              <option value="No Ads">No Ads</option>
            </select>
          </label>
          <label className="space-y-1 text-xs font-medium">
            <span className="text-[#5B6F67] dark:text-[#9EB3AA]">{t.boost.boostRequestDate}</span>
            <input
              type="date"
              value={form.boostRequestDate || form.startDate || ''}
              onChange={(e) => setForm({ ...form, boostRequestDate: e.target.value })}
              className={inputCls}
            />
          </label>
          <label className="space-y-1 text-xs font-medium">
            <span className="text-[#5B6F67] dark:text-[#9EB3AA]">{t.boost.billStatus}</span>
            <select
              value={form.billStatus || 'pending'}
              onChange={(e) => setForm({ ...form, billStatus: e.target.value as BillStatus })}
              className={inputCls}
            >
              <option value="pending">{t.boost.billPending}</option>
              <option value="done">{t.boost.billDone}</option>
            </select>
          </label>
          <label className="space-y-1 text-xs font-medium">
            <span className="text-[#5B6F67] dark:text-[#9EB3AA]">{t.boost.boostStatus}</span>
            <select
              value={form.boostStatus || 'active'}
              onChange={(e) => setForm({ ...form, boostStatus: e.target.value as BoostUpdateStatus })}
              className={inputCls}
            >
              <option value="active">{t.boost.statusActive}</option>
              <option value="recently_completed">{t.boost.statusRecentlyCompleted}</option>
              <option value="completed">{t.boost.statusCompleted}</option>
              <option value="inactive">{t.boost.statusInactive}</option>
              <option value="error">{t.boost.statusError}</option>
            </select>
          </label>
          <div className="sm:col-span-2 flex flex-wrap items-center gap-5 rounded-xl bg-[#F5F7F6] dark:bg-[#1B2B24] px-3.5 py-2.5 text-xs font-semibold">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(form.boostDone)}
                onChange={(e) => setForm({ ...form, boostDone: e.target.checked })}
                className="h-4 w-4 accent-sky-600 rounded"
              />
              <span className="text-sky-800 dark:text-sky-200">{t.boost.boostDone}</span>
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(form.websiteDone)}
                onChange={(e) => setForm({ ...form, websiteDone: e.target.checked })}
                className="h-4 w-4 accent-[#103D2B] rounded"
              />
              <span>{t.boost.websiteDone}</span>
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(form.googleFormDone)}
                onChange={(e) => setForm({ ...form, googleFormDone: e.target.checked })}
                className="h-4 w-4 accent-[#103D2B] rounded"
              />
              <span>{t.boost.googleFormDone}</span>
            </label>
          </div>
          <label className="space-y-1 text-xs font-medium">
            <span className="text-[#5B6F67] dark:text-[#9EB3AA]">{t.campaigns.code}</span>
            <input
              placeholder={t.modals.codePlaceholder}
              value={form.code || ''}
              onChange={(e) => setForm({ ...form, code: e.target.value })}
              className={inputCls}
            />
          </label>
          <label className="space-y-1 text-xs font-medium">
            <span className="text-[#5B6F67] dark:text-[#9EB3AA]">{t.campaigns.channel}</span>
            <select
              value={form.channel || 'Meta Ads'}
              onChange={(e) => setForm({ ...form, channel: e.target.value as CampaignChannel })}
              className={inputCls}
            >
              {(['Meta Ads', 'Google Ads', 'Community Outreach', 'Print & Media', 'Health Camp', 'YouTube & Video'] as const).map((ch) => (
                <option key={ch} value={ch}>
                  {localizeChannel(ch, language)}
                </option>
              ))}
            </select>
          </label>
          <label className="space-y-1 text-xs font-medium">
            <span className="text-[#5B6F67] dark:text-[#9EB3AA]">{t.campaigns.status}</span>
            <select
              value={form.status || 'active'}
              onChange={(e) => setForm({ ...form, status: e.target.value as CampaignStatus })}
              className={inputCls}
            >
              <option value="active">{t.campaigns.statusActive}</option>
              <option value="paused">{t.campaigns.statusPaused}</option>
              <option value="completed">{t.campaigns.statusCompleted}</option>
              <option value="draft">{t.campaigns.statusDraft}</option>
            </select>
          </label>
          <label className="space-y-1 text-xs font-medium">
            <span className="text-[#5B6F67] dark:text-[#9EB3AA]">{t.campaigns.region}</span>
            <input
              value={form.region || ''}
              onChange={(e) => setForm({ ...form, region: e.target.value })}
              className={inputCls}
            />
          </label>
          <label className="space-y-1 text-xs font-medium">
            <span className="text-[#5B6F67] dark:text-[#9EB3AA]">{t.modals.budgetUsd}</span>
            <input
              type="number"
              min="0"
              step="0.01"
              value={form.budgetCapUsd ?? defaultBudgetCapUsd}
              onChange={(e) => {
                const v = Number(e.target.value);
                setForm({ ...form, budgetCapUsd: v, budgetUsd: v });
              }}
              className={`${inputCls} tabular-nums`}
            />
          </label>
          <label className="space-y-1 text-xs font-medium">
            <span className="text-[#5B6F67] dark:text-[#9EB3AA]">{t.modals.spendUsd}</span>
            <input
              type="number"
              min="0"
              step="0.01"
              value={form.spendUsd ?? 0}
              onChange={(e) => setForm({ ...form, spendUsd: Number(e.target.value) })}
              className={`${inputCls} tabular-nums`}
            />
          </label>
          <label className="space-y-1 text-xs font-medium">
            <span className="text-[#5B6F67] dark:text-[#9EB3AA]">{t.boost.dollarExt}</span>
            <input
              type="number"
              min="0"
              step="0.01"
              value={form.dollarExtendedUsd ?? 0}
              onChange={(e) => setForm({ ...form, dollarExtendedUsd: Number(e.target.value) })}
              className={`${inputCls} tabular-nums`}
            />
          </label>
          <label className="space-y-1 text-xs font-medium">
            <span className="text-[#5B6F67] dark:text-[#9EB3AA]">{t.boost.extDays}</span>
            <input
              type="number"
              min="0"
              step="1"
              value={form.boostDateExtendedDays ?? 0}
              onChange={(e) => setForm({ ...form, boostDateExtendedDays: Number(e.target.value) })}
              className={`${inputCls} tabular-nums`}
            />
          </label>
          <label className="space-y-1 text-xs font-medium">
            <span className="text-[#5B6F67] dark:text-[#9EB3AA]">{t.boost.resultsRaw}</span>
            <input
              value={form.resultsRaw ?? ''}
              onChange={(e) => setForm({ ...form, resultsRaw: e.target.value })}
              placeholder="e.g. 30 Leads / 1,444 Link clicks"
              className={inputCls}
            />
          </label>
          <label className="space-y-1 text-xs font-medium">
            <span className="text-[#5B6F67] dark:text-[#9EB3AA]">{t.boost.smsLeads}</span>
            <input
              type="number"
              min="0"
              value={form.smsLeads ?? form.leads ?? 0}
              onChange={(e) => {
                const v = Number(e.target.value);
                setForm({ ...form, smsLeads: v, leads: v });
              }}
              className={`${inputCls} tabular-nums`}
            />
          </label>
          <label className="space-y-1 text-xs font-medium">
            <span className="text-[#5B6F67] dark:text-[#9EB3AA]">{t.campaigns.reach}</span>
            <input
              type="number"
              min="0"
              value={form.reach ?? 0}
              onChange={(e) => setForm({ ...form, reach: Number(e.target.value) })}
              className={`${inputCls} tabular-nums`}
            />
          </label>
          <label className="space-y-1 text-xs font-medium">
            <span className="text-[#5B6F67] dark:text-[#9EB3AA]">{t.boost.impressions}</span>
            <input
              type="number"
              min="0"
              value={form.impressions ?? 0}
              onChange={(e) => setForm({ ...form, impressions: Number(e.target.value) })}
              className={`${inputCls} tabular-nums`}
            />
          </label>
          <label className="space-y-1 text-xs font-medium">
            <span className="text-[#5B6F67] dark:text-[#9EB3AA]">{t.campaigns.conversions}</span>
            <input
              type="number"
              min="0"
              value={form.conversions ?? 0}
              onChange={(e) => setForm({ ...form, conversions: Number(e.target.value) })}
              className={`${inputCls} tabular-nums`}
            />
          </label>
          <label className="space-y-1 text-xs font-medium">
            <span className="text-[#5B6F67] dark:text-[#9EB3AA]">{t.modals.startDate}</span>
            <input
              type="date"
              value={form.startDate || ''}
              onChange={(e) => setForm({ ...form, startDate: e.target.value })}
              className={inputCls}
            />
          </label>
          <label className="space-y-1 text-xs font-medium">
            <span className="text-[#5B6F67] dark:text-[#9EB3AA]">{t.modals.endDate}</span>
            <input
              type="date"
              disabled={Boolean(form.hasNoEndDate)}
              value={form.endDate || ''}
              onChange={(e) => setForm({ ...form, endDate: e.target.value })}
              className={`${inputCls} disabled:opacity-50`}
            />
          </label>
          <label className="flex items-center gap-2.5 text-xs font-medium sm:col-span-2 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={Boolean(form.hasNoEndDate)}
              onChange={(e) => setForm({ ...form, hasNoEndDate: e.target.checked })}
              className="h-4 w-4 accent-[#16804A] rounded"
            />
            <span className="text-[#395047] dark:text-[#C5D5CE]">{t.modals.hasNoEndDate}</span>
          </label>
          <label className="space-y-1 text-xs font-medium sm:col-span-2">
            <span className="text-[#5B6F67] dark:text-[#9EB3AA]">{t.boost.problem}</span>
            <input
              value={form.problem || ''}
              onChange={(e) => setForm({ ...form, problem: e.target.value })}
              className={inputCls}
            />
          </label>
          <label className="space-y-1 text-xs font-medium sm:col-span-2">
            <span className="text-[#5B6F67] dark:text-[#9EB3AA]">{t.boost.solution}</span>
            <input
              value={form.solution || ''}
              onChange={(e) => setForm({ ...form, solution: e.target.value })}
              className={inputCls}
            />
          </label>
          <label className="space-y-1 text-xs font-medium">
            <span className="text-[#5B6F67] dark:text-[#9EB3AA]">{t.boost.fbPage}</span>
            <input
              type="url"
              placeholder="https://facebook.com/..."
              value={form.facebookPageLink || ''}
              onChange={(e) => setForm({ ...form, facebookPageLink: e.target.value })}
              className={inputCls}
            />
          </label>
          <label className="space-y-1 text-xs font-medium">
            <span className="text-[#5B6F67] dark:text-[#9EB3AA]">{t.boost.boostPostLink}</span>
            <input
              type="url"
              placeholder="https://facebook.com/.../posts/..."
              value={form.boostPostLink || ''}
              onChange={(e) => setForm({ ...form, boostPostLink: e.target.value })}
              className={inputCls}
            />
          </label>
          <label className="space-y-1 text-xs font-medium sm:col-span-2">
            <span className="text-[#5B6F67] dark:text-[#9EB3AA]">{t.boost.creativeId}</span>
            <input
              value={form.adCreativeId || ''}
              onChange={(e) => setForm({ ...form, adCreativeId: e.target.value })}
              className={`${inputCls} font-mono`}
            />
          </label>
          <label className="space-y-1 text-xs font-medium sm:col-span-2">
            <span className="text-[#5B6F67] dark:text-[#9EB3AA]">{t.campaigns.notes}</span>
            <textarea
              rows={2}
              value={form.notes || ''}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              className="w-full p-3.5 rounded-xl bg-[#F5F7F6] dark:bg-[#1B2B24] text-sm outline-none border border-transparent focus:border-[#16804A]"
            />
          </label>
          {!initial && (
            <label className="flex items-center gap-2.5 text-xs font-medium sm:col-span-2 cursor-pointer select-none pt-1">
              <input
                type="checkbox"
                checked={autoLinkPayment}
                onChange={(e) => setAutoLinkPayment(e.target.checked)}
                className="h-4 w-4 accent-[#16804A] rounded"
              />
              <span className="text-[#103D2B] dark:text-emerald-300">{t.modals.autoLinkPayment}</span>
            </label>
          )}
        </div>
        <div className="pt-2 flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            className="h-11 px-5 rounded-xl bg-[#F5F7F6] dark:bg-[#1B2B24] text-sm font-semibold cursor-pointer"
          >
            {t.common.cancel}
          </button>
          <button
            type="submit"
            disabled={saving}
            className="h-11 px-6 rounded-xl bg-[#103D2B] text-white dark:bg-[#16804A] text-sm font-semibold cursor-pointer disabled:opacity-60"
          >
            {saving ? t.common.saving : t.modals.saveCampaign}
          </button>
        </div>
      </form>
    </ModalFrame>
  );
}

export function PaymentFormModal({
  open,
  initial,
  campaigns,
  defaultRate,
  language,
  onClose,
  onSave,
}: {
  open: boolean;
  initial: Payment | null;
  campaigns: Campaign[];
  defaultRate: number;
  language: Language;
  onClose: () => void;
  onSave: (data: Partial<Payment> & { receiptDataUrl?: string }, id?: string) => Promise<void>;
  onViewReceipt?: (url: string, title: string) => void;
}) {
  const t = getCopy(language);
  const [form, setForm] = useState<Partial<Payment>>({});
  const [receiptDraft, setReceiptDraft] = useState<string | null>(null);
  const [removeReceipt, setRemoveReceipt] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setReceiptDraft(null);
    setRemoveReceipt(false);
    setUploadError(null);
    setForm(
      initial || {
        invoiceNo: '',
        campaignId: campaigns[0]?.id || '',
        campaignName: campaigns[0]?.name || '',
        mobileNo: campaigns[0]?.mobileNo || '',
        boostNo: campaigns[0]?.boostNo || '1st Boost',
        description: campaigns[0] ? `${campaigns[0].name} — ${campaigns[0].boostNo || '1st Boost'}` : '',
        amountUsd: campaigns[0]?.spendUsd || 20,
        paidUsd: 0,
        exchangeRate: defaultRate,
        status: 'pending',
        method: 'bKash',
        dueDate: new Date().toISOString().slice(0, 10),
        paidDate: '',
        reference: '',
        notes: '',
        receiptUrl: '',
      }
    );
  }, [open, initial, campaigns, defaultRate]);

  if (!open) return null;

  const liveTotalBdt = Number(form.amountUsd || 0) * Number(form.exchangeRate || defaultRate);
  const livePaidBdt = Number(form.paidUsd || 0) * Number(form.exchangeRate || defaultRate);
  const activeReceiptPreview = removeReceipt
    ? null
    : receiptDraft || safeInternalUploadUrl(form.receiptUrl);

  const handleReceiptPick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadError(null);
    try {
      const compressed = await compressImageFile(file, 1280, 0.8);
      setReceiptDraft(compressed);
      setRemoveReceipt(false);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Invalid image');
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload: Partial<Payment> & { receiptDataUrl?: string } = { ...form };
      if (receiptDraft) {
        payload.receiptDataUrl = receiptDraft;
      } else if (removeReceipt) {
        payload.receiptUrl = '';
      }
      await onSave(payload, initial?.id);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalFrame
      title={initial ? t.modals.paymentEditTitle : t.modals.paymentCreateTitle}
      closeLabel={t.common.close}
      onClose={onClose}
    >
      <form onSubmit={submit} className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <label className="space-y-1 text-xs font-medium sm:col-span-2">
            <span className="text-[#5B6F67] dark:text-[#9EB3AA]">{t.modals.linkedCampaign}</span>
            <select
              value={form.campaignId || ''}
              onChange={(e) => {
                const selected = campaigns.find((c) => c.id === e.target.value);
                setForm({
                  ...form,
                  campaignId: e.target.value,
                  campaignName: selected?.name || form.campaignName || '',
                  mobileNo: selected?.mobileNo || form.mobileNo || '',
                  boostNo: selected?.boostNo || form.boostNo || '1st Boost',
                  description:
                    !initial && selected
                      ? `${selected.name} — ${selected.boostNo || '1st Boost'}`
                      : form.description || '',
                });
              }}
              className={inputCls}
            >
              {campaigns.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.code} — {language === 'bn' ? c.nameBn : c.name}
                </option>
              ))}
            </select>
          </label>
          <label className="space-y-1 text-xs font-medium sm:col-span-2">
            <span className="text-[#5B6F67] dark:text-[#9EB3AA]">{t.payments.description}</span>
            <input
              required
              value={form.description || ''}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              className={inputCls}
            />
          </label>
          <label className="space-y-1 text-xs font-medium">
            <span className="text-[#5B6F67] dark:text-[#9EB3AA]">{t.boost.mobileNo}</span>
            <input
              value={form.mobileNo || ''}
              onChange={(e) => setForm({ ...form, mobileNo: e.target.value })}
              className={`${inputCls} tabular-nums`}
            />
          </label>
          <label className="space-y-1 text-xs font-medium">
            <span className="text-[#5B6F67] dark:text-[#9EB3AA]">{t.boost.boostNo}</span>
            <select
              value={form.boostNo || '1st Boost'}
              onChange={(e) => setForm({ ...form, boostNo: e.target.value })}
              className={inputCls}
            >
              <option value="1st Boost">1st Boost</option>
              <option value="2nd Boost">2nd Boost</option>
              <option value="3rd Boost">3rd Boost</option>
              <option value="4th Boost">4th Boost</option>
              <option value="5th Boost">5th Boost</option>
            </select>
          </label>
          <label className="space-y-1 text-xs font-medium">
            <span className="text-[#5B6F67] dark:text-[#9EB3AA]">{t.modals.amountUsd}</span>
            <input
              type="number"
              required
              min="0.01"
              step="0.01"
              value={form.amountUsd ?? 0}
              onChange={(e) => setForm({ ...form, amountUsd: Number(e.target.value) })}
              className={`${inputCls} tabular-nums`}
            />
          </label>
          <label className="space-y-1 text-xs font-medium">
            <span className="text-[#5B6F67] dark:text-[#9EB3AA]">{t.modals.paidUsd}</span>
            <input
              type="number"
              min="0"
              step="0.01"
              value={form.paidUsd ?? 0}
              onChange={(e) => setForm({ ...form, paidUsd: Number(e.target.value) })}
              className={`${inputCls} tabular-nums`}
            />
          </label>
          <div className="sm:col-span-2 rounded-xl bg-[#16804A]/[0.07] dark:bg-[#16804A]/15 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-[#395047] dark:text-[#C5D5CE]">
              {t.payments.amount}: <strong className="tabular-nums">{formatBdt(liveTotalBdt, language, true)}</strong>
            </span>
            <span className="text-[#103D2B] dark:text-emerald-300">
              {t.modals.paidBdtHelper}: <strong className="tabular-nums">{formatBdt(livePaidBdt, language, true)}</strong>
            </span>
          </div>
          <label className="space-y-1 text-xs font-medium">
            <span className="text-[#5B6F67] dark:text-[#9EB3AA]">{t.payments.status}</span>
            <select
              value={form.status || 'pending'}
              onChange={(e) => setForm({ ...form, status: e.target.value as PaymentStatus })}
              className={inputCls}
            >
              <option value="paid">{t.payments.paid}</option>
              <option value="partial">{t.payments.partial}</option>
              <option value="pending">{t.payments.pending}</option>
            </select>
          </label>
          <label className="space-y-1 text-xs font-medium">
            <span className="text-[#5B6F67] dark:text-[#9EB3AA]">{t.payments.method}</span>
            <select
              value={form.method || 'bKash'}
              onChange={(e) => setForm({ ...form, method: e.target.value as PaymentMethod })}
              className={inputCls}
            >
              {(['Bank Transfer', 'Wire Transfer', 'bKash', 'Nagad', 'Card', 'Cash'] as const).map((m) => (
                <option key={m} value={m}>
                  {localizeMethod(m, language)}
                </option>
              ))}
            </select>
          </label>
          <label className="space-y-1 text-xs font-medium">
            <span className="text-[#5B6F67] dark:text-[#9EB3AA]">{t.modals.fxRate}</span>
            <input
              type="number"
              min="1"
              step="0.01"
              value={form.exchangeRate ?? defaultRate}
              onChange={(e) => setForm({ ...form, exchangeRate: Number(e.target.value) })}
              className={`${inputCls} tabular-nums`}
            />
          </label>
          <label className="space-y-1 text-xs font-medium">
            <span className="text-[#5B6F67] dark:text-[#9EB3AA]">{t.payments.dueDate}</span>
            <input
              type="date"
              value={form.dueDate || ''}
              onChange={(e) => setForm({ ...form, dueDate: e.target.value })}
              className={inputCls}
            />
          </label>
          <label className="space-y-1 text-xs font-medium sm:col-span-2">
            <span className="text-[#5B6F67] dark:text-[#9EB3AA]">{t.modals.reference}</span>
            <input
              value={form.reference || ''}
              onChange={(e) => setForm({ ...form, reference: e.target.value })}
              className={inputCls}
            />
          </label>
          <label className="space-y-1 text-xs font-medium sm:col-span-2">
            <span className="text-[#5B6F67] dark:text-[#9EB3AA]">{t.campaigns.notes}</span>
            <textarea
              rows={2}
              value={form.notes || ''}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              className="w-full p-3.5 rounded-xl bg-[#F5F7F6] dark:bg-[#1B2B24] text-sm outline-none border border-transparent focus:border-[#16804A]"
            />
          </label>

          {/* Bill Submit Receipt Photo (Camera or Gallery) */}
          <div className="sm:col-span-2 rounded-2xl bg-[#F5F7F6] dark:bg-[#1B2B24] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-xs font-semibold">{t.payments.attachReceipt}</div>
                <div className="text-[11px] text-[#6B7F77] dark:text-[#8DA39A] mt-0.5">
                  {t.payments.receiptHint}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <label className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl bg-[#103D2B] text-white dark:bg-[#16804A] text-xs font-semibold cursor-pointer">
                  <Camera className="h-3.5 w-3.5" />
                  {t.payments.takePhoto}
                  <input
                    type="file"
                    accept="image/*"
                    capture="environment"
                    onChange={handleReceiptPick}
                    className="sr-only"
                  />
                </label>
                <label className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl bg-white dark:bg-[#121E19] border border-[#172B24]/12 dark:border-[#2B4339] text-xs font-semibold cursor-pointer">
                  <ImageIcon className="h-3.5 w-3.5 text-[#16804A]" />
                  {t.payments.chooseGallery}
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleReceiptPick}
                    className="sr-only"
                  />
                </label>
              </div>
            </div>

            {uploadError && (
              <div className="text-xs text-[#D92332] dark:text-rose-300 font-medium">{uploadError}</div>
            )}

            {activeReceiptPreview && (
              <div className="flex items-center gap-3 pt-1">
                <img
                  src={activeReceiptPreview}
                  alt={t.payments.receiptLabel}
                  className="h-20 w-20 rounded-xl object-cover border border-[#172B24]/12 bg-white"
                />
                <div className="flex flex-col gap-1.5">
                  <span className="text-xs font-semibold text-[#16804A] dark:text-emerald-300">
                    ✓ {t.payments.receiptAttached}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setReceiptDraft(null);
                      setRemoveReceipt(true);
                    }}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#D92332] hover:underline cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    {t.payments.removeReceipt}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
        <div className="pt-2 flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            className="h-11 px-5 rounded-xl bg-[#F5F7F6] dark:bg-[#1B2B24] text-sm font-semibold cursor-pointer"
          >
            {t.common.cancel}
          </button>
          <button
            type="submit"
            disabled={saving}
            className="h-11 px-6 rounded-xl bg-[#103D2B] text-white dark:bg-[#16804A] text-sm font-semibold cursor-pointer disabled:opacity-60"
          >
            {saving ? t.common.saving : t.modals.savePayment}
          </button>
        </div>
      </form>
    </ModalFrame>
  );
}

export function AppointmentFormModal({
  open,
  initial,
  language,
  onClose,
  onSave,
}: {
  open: boolean;
  initial: Appointment | null;
  language: Language;
  onClose: () => void;
  onSave: (data: Partial<Appointment>, id?: string) => Promise<void>;
}) {
  const t = getCopy(language);
  const [form, setForm] = useState<Partial<Appointment>>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setForm(
      initial || {
        title: '',
        titleBn: '',
        type: 'Consultation',
        participant: '',
        branch: 'Dhanmondi Head Office',
        date: new Date().toISOString().slice(0, 10),
        time: '10:30',
        durationMins: 45,
        status: 'upcoming',
        notes: '',
      }
    );
  }, [open, initial]);

  if (!open) return null;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSave(form, initial?.id);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalFrame
      title={initial ? t.modals.appointmentEditTitle : t.modals.appointmentCreateTitle}
      closeLabel={t.common.close}
      onClose={onClose}
    >
      <form onSubmit={submit} className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <label className="space-y-1 text-xs font-medium sm:col-span-2">
            <span className="text-[#5B6F67] dark:text-[#9EB3AA]">{t.modals.titleEn}</span>
            <input
              required
              value={form.title || ''}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              className={inputCls}
            />
          </label>
          <label className="space-y-1 text-xs font-medium sm:col-span-2">
            <span className="text-[#5B6F67] dark:text-[#9EB3AA]">{t.modals.titleBn}</span>
            <input
              value={form.titleBn || ''}
              onChange={(e) => setForm({ ...form, titleBn: e.target.value })}
              className={inputCls}
            />
          </label>
          <label className="space-y-1 text-xs font-medium">
            <span className="text-[#5B6F67] dark:text-[#9EB3AA]">{t.modals.type}</span>
            <select
              value={form.type || 'Consultation'}
              onChange={(e) => setForm({ ...form, type: e.target.value as AppointmentType })}
              className={inputCls}
            >
              {(['Consultation', 'Strategy Review', 'Clinic Outreach', 'Financial Audit'] as const).map((ty) => (
                <option key={ty} value={ty}>
                  {localizeAptType(ty, language)}
                </option>
              ))}
            </select>
          </label>
          <label className="space-y-1 text-xs font-medium">
            <span className="text-[#5B6F67] dark:text-[#9EB3AA]">{t.campaigns.status}</span>
            <select
              value={form.status || 'upcoming'}
              onChange={(e) => setForm({ ...form, status: e.target.value as AppointmentStatus })}
              className={inputCls}
            >
              <option value="upcoming">{t.appointments.upcoming}</option>
              <option value="completed">{t.appointments.completed}</option>
              <option value="cancelled">{t.appointments.cancelled}</option>
            </select>
          </label>
          <label className="space-y-1 text-xs font-medium">
            <span className="text-[#5B6F67] dark:text-[#9EB3AA]">{t.modals.participant}</span>
            <input
              value={form.participant || ''}
              onChange={(e) => setForm({ ...form, participant: e.target.value })}
              className={inputCls}
            />
          </label>
          <label className="space-y-1 text-xs font-medium">
            <span className="text-[#5B6F67] dark:text-[#9EB3AA]">{t.modals.branch}</span>
            <input
              value={form.branch || ''}
              onChange={(e) => setForm({ ...form, branch: e.target.value })}
              className={inputCls}
            />
          </label>
          <label className="space-y-1 text-xs font-medium">
            <span className="text-[#5B6F67] dark:text-[#9EB3AA]">{t.modals.date}</span>
            <input
              type="date"
              value={form.date || ''}
              onChange={(e) => setForm({ ...form, date: e.target.value })}
              className={inputCls}
            />
          </label>
          <label className="space-y-1 text-xs font-medium">
            <span className="text-[#5B6F67] dark:text-[#9EB3AA]">{t.modals.time}</span>
            <input
              type="time"
              value={form.time || ''}
              onChange={(e) => setForm({ ...form, time: e.target.value })}
              className={inputCls}
            />
          </label>
          <label className="space-y-1 text-xs font-medium sm:col-span-2">
            <span className="text-[#5B6F67] dark:text-[#9EB3AA]">{t.campaigns.notes}</span>
            <textarea
              rows={3}
              value={form.notes || ''}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              className="w-full p-3.5 rounded-xl bg-[#F5F7F6] dark:bg-[#1B2B24] text-sm outline-none border border-transparent focus:border-[#16804A]"
            />
          </label>
        </div>
        <div className="pt-2 flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            className="h-11 px-5 rounded-xl bg-[#F5F7F6] dark:bg-[#1B2B24] text-sm font-semibold cursor-pointer"
          >
            {t.common.cancel}
          </button>
          <button
            type="submit"
            disabled={saving}
            className="h-11 px-6 rounded-xl bg-[#103D2B] text-white dark:bg-[#16804A] text-sm font-semibold cursor-pointer disabled:opacity-60"
          >
            {saving ? t.common.saving : t.modals.saveAppointment}
          </button>
        </div>
      </form>
    </ModalFrame>
  );
}

export function UserFormModal({
  open,
  language,
  onClose,
  onCreate,
}: {
  open: boolean;
  language: Language;
  onClose: () => void;
  onCreate: (data: {
    name: string;
    email: string;
    phone?: string;
    facebookId?: string;
    department: string;
    role: UserRole;
    password: string;
    avatarDataUrl?: string;
  }) => Promise<void>;
}) {
  const t = getCopy(language);
  const bn = language === 'bn';
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [facebookId, setFacebookId] = useState('');
  const [department, setDepartment] = useState(bn ? 'অপারেশনস' : 'Operations');
  const [role, setRole] = useState<UserRole>('viewer');
  const [password, setPassword] = useState('');
  const [avatarDraft, setAvatarDraft] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [saving, setSaving] = useState(false);

  if (!open) return null;

  const handlePhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadError(null);
    try {
      const compressed = await compressImageFile(file, 400, 0.82);
      setAvatarDraft(compressed);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Invalid photo');
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onCreate({
        name,
        email,
        phone,
        facebookId,
        department,
        role,
        password,
        ...(avatarDraft ? { avatarDataUrl: avatarDraft } : {}),
      });
      setName('');
      setEmail('');
      setPhone('');
      setFacebookId('');
      setPassword('');
      setAvatarDraft(null);
      setUploadError(null);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalFrame title={t.modals.userCreateTitle} closeLabel={t.common.close} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <div className="flex items-center gap-4">
          {avatarDraft ? (
            <img
              src={avatarDraft}
              alt={name || (bn ? 'সদস্যের ছবি' : 'Member photo')}
              className="h-16 w-16 rounded-2xl object-cover border border-[#16804A]/25 shrink-0"
            />
          ) : (
            <div className="h-16 w-16 rounded-2xl bg-[#103D2B] text-white dark:bg-[#16804A] flex items-center justify-center text-lg font-bold shrink-0">
              {(name || 'MB').slice(0, 2).toUpperCase()}
            </div>
          )}
          <div className="space-y-1.5">
            <div className="text-xs font-medium text-[#5B6F67] dark:text-[#9EB3AA]">
              {bn ? 'সদস্যের ছবি (ক্যামেরা / গ্যালারি)' : 'Member Photo (Camera / Gallery)'}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <label className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl bg-[#103D2B] text-white dark:bg-[#16804A] text-xs font-semibold cursor-pointer">
                <Camera className="h-3.5 w-3.5" />
                {t.payments.takePhoto}
                <input type="file" accept="image/*" capture="user" onChange={handlePhoto} className="sr-only" />
              </label>
              <label className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl bg-[#F5F7F6] dark:bg-[#1B2B24] text-xs font-semibold cursor-pointer">
                <ImageIcon className="h-3.5 w-3.5 text-[#16804A]" />
                {t.payments.chooseGallery}
                <input type="file" accept="image/*" onChange={handlePhoto} className="sr-only" />
              </label>
              {avatarDraft && (
                <button
                  type="button"
                  onClick={() => setAvatarDraft(null)}
                  className="text-xs font-semibold text-[#D92332] hover:underline cursor-pointer"
                >
                  {t.payments.removeReceipt}
                </button>
              )}
            </div>
            {uploadError && <div className="text-xs text-[#D92332]">{uploadError}</div>}
          </div>
        </div>

        <label className="block space-y-1 text-xs font-medium">
          <span className="text-[#5B6F67] dark:text-[#9EB3AA]">{t.modals.fullName}</span>
          <input required value={name} onChange={(e) => setName(e.target.value)} className={inputCls} />
        </label>
        <label className="block space-y-1 text-xs font-medium">
          <span className="text-[#5B6F67] dark:text-[#9EB3AA]">{t.modals.email}</span>
          <input required type="email" value={email} onChange={(e) => setEmail(e.target.value)} className={inputCls} />
        </label>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <label className="block space-y-1 text-xs font-medium">
            <span className="text-[#5B6F67] dark:text-[#9EB3AA]">{t.teamLeaders.phone}</span>
            <input
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="01XXXXXXXXX"
              className={`${inputCls} tabular-nums`}
            />
          </label>
          <label className="block space-y-1 text-xs font-medium">
            <span className="text-[#5B6F67] dark:text-[#9EB3AA]">{t.teamLeaders.facebookId}</span>
            <input
              value={facebookId}
              onChange={(e) => setFacebookId(e.target.value)}
              placeholder="fb.username"
              className={inputCls}
            />
          </label>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <label className="block space-y-1 text-xs font-medium">
            <span className="text-[#5B6F67] dark:text-[#9EB3AA]">{t.modals.department}</span>
            <input value={department} onChange={(e) => setDepartment(e.target.value)} className={inputCls} />
          </label>
          <label className="block space-y-1 text-xs font-medium">
            <span className="text-[#5B6F67] dark:text-[#9EB3AA]">{t.modals.role}</span>
            <select value={role} onChange={(e) => setRole(e.target.value as UserRole)} className={inputCls}>
              <option value="viewer">{bn ? 'মেম্বার (Member)' : 'Member (Viewer)'}</option>
              <option value="admin">{t.modals.roleAdmin}</option>
            </select>
          </label>
        </div>
        <div className="block space-y-1 text-xs font-medium">
          <label htmlFor="gsh-new-user-pw" className="block text-[#5B6F67] dark:text-[#9EB3AA]">
            {t.modals.initialPassword}
          </label>
          <div className="relative">
            <input
              id="gsh-new-user-pw"
              required
              minLength={8}
              type={showPassword ? 'text' : 'password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className={`${inputCls} pr-11`}
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              aria-label={showPassword ? t.loginGate.hidePassword : t.loginGate.showPassword}
              className="absolute right-1.5 top-1/2 -translate-y-1/2 h-8 w-8 rounded-lg flex items-center justify-center text-[#5B6F67] dark:text-[#9EB3AA] hover:bg-[#103D2B]/8 cursor-pointer"
            >
              {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        </div>
        <div className="pt-2 flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            className="h-11 px-5 rounded-xl bg-[#F5F7F6] dark:bg-[#1B2B24] text-sm font-semibold cursor-pointer"
          >
            {t.common.cancel}
          </button>
          <button
            type="submit"
            disabled={saving}
            className="h-11 px-6 rounded-xl bg-[#103D2B] text-white dark:bg-[#16804A] text-sm font-semibold cursor-pointer disabled:opacity-60"
          >
            {saving ? t.common.creating : t.modals.createUser}
          </button>
        </div>
      </form>
    </ModalFrame>
  );
}

export function ConfirmDeleteModal({
  open,
  title,
  message,
  label,
  language,
  onClose,
  onConfirm,
}: {
  open: boolean;
  title: string;
  message: string;
  label: string;
  language: Language;
  onClose: () => void;
  onConfirm: () => Promise<void>;
}) {
  const t = getCopy(language);
  const [deleting, setDeleting] = useState(false);
  if (!open) return null;

  const confirm = async () => {
    setDeleting(true);
    try {
      await onConfirm();
      onClose();
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[65] flex items-center justify-center p-4">
      <div className="fixed inset-0 bg-black/50 backdrop-blur-[2px]" onClick={onClose} />
      <div className="gsh-modal-enter relative w-full max-w-sm rounded-3xl bg-white dark:bg-[#121E19] border border-[#172B24]/10 dark:border-[#23372F] shadow-2xl p-6 text-center">
        <div className="mx-auto h-12 w-12 rounded-2xl bg-[#D92332]/10 text-[#D92332] flex items-center justify-center">
          <AlertTriangle className="h-6 w-6" />
        </div>
        <h3 className="mt-4 text-lg font-semibold">{title}</h3>
        <p className="mt-1.5 text-sm font-medium text-[#172B24] dark:text-[#EDF3F0]">{label}</p>
        <p className="mt-1.5 text-xs text-[#5B6F67] dark:text-[#9EB3AA] leading-relaxed">{message}</p>
        <div className="mt-6 flex items-center gap-3">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 h-11 rounded-xl bg-[#F5F7F6] dark:bg-[#1B2B24] text-sm font-semibold cursor-pointer"
          >
            {t.common.cancel}
          </button>
          <button
            type="button"
            disabled={deleting}
            onClick={confirm}
            className="flex-1 h-11 rounded-xl bg-[#D92332] hover:bg-[#B81B28] text-white text-sm font-semibold cursor-pointer disabled:opacity-60"
          >
            {deleting ? t.common.deleting : t.common.delete}
          </button>
        </div>
      </div>
    </div>
  );
}

export function TeamLeaderFormModal({
  open,
  initial,
  language,
  onClose,
  onSave,
}: {
  open: boolean;
  initial: TeamLeader | null;
  language: Language;
  onClose: () => void;
  onSave: (data: Partial<TeamLeader> & { avatarDataUrl?: string }, id?: string) => Promise<void>;
}) {
  const t = getCopy(language);
  const tl = t.teamLeaders;
  const [form, setForm] = useState<Partial<TeamLeader>>({});
  const [avatarDraft, setAvatarDraft] = useState<string | null>(null);
  const [removeAvatar, setRemoveAvatar] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setAvatarDraft(null);
    setRemoveAvatar(false);
    setUploadError(null);
    setForm(
      initial || {
        name: '',
        nameBn: '',
        phone: '',
        email: '',
        facebookId: '',
        designation: '',
        department: '',
        region: '',
        notes: '',
        status: 'active',
        avatarUrl: '',
      }
    );
  }, [open, initial]);

  if (!open) return null;

  const previewUrl = removeAvatar
    ? null
    : avatarDraft || safeInternalUploadUrl(form.avatarUrl);

  const handlePhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadError(null);
    try {
      const compressed = await compressImageFile(file, 400, 0.82);
      setAvatarDraft(compressed);
      setRemoveAvatar(false);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Invalid photo');
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload: Partial<TeamLeader> & { avatarDataUrl?: string } = { ...form };
      if (avatarDraft) payload.avatarDataUrl = avatarDraft;
      else if (removeAvatar) payload.avatarUrl = '';
      await onSave(payload, initial?.id);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalFrame
      title={initial ? tl.editLeader : tl.addLeader}
      closeLabel={t.common.close}
      onClose={onClose}
    >
      <form onSubmit={submit} className="space-y-4">
        <div className="flex items-center gap-4">
          {previewUrl ? (
            <img
              src={previewUrl}
              alt={form.name || tl.photo}
              className="h-16 w-16 rounded-2xl object-cover border border-[#16804A]/25 shrink-0"
            />
          ) : (
            <div className="h-16 w-16 rounded-2xl bg-[#103D2B] text-white dark:bg-[#16804A] flex items-center justify-center text-lg font-bold shrink-0">
              {(form.name || 'TL').slice(0, 2).toUpperCase()}
            </div>
          )}
          <div className="space-y-1.5">
            <div className="text-xs font-medium text-[#5B6F67] dark:text-[#9EB3AA]">{tl.photo}</div>
            <div className="flex flex-wrap items-center gap-2">
              <label className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl bg-[#103D2B] text-white dark:bg-[#16804A] text-xs font-semibold cursor-pointer">
                <Camera className="h-3.5 w-3.5" />
                {t.payments.takePhoto}
                <input type="file" accept="image/*" capture="user" onChange={handlePhoto} className="sr-only" />
              </label>
              <label className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl bg-[#F5F7F6] dark:bg-[#1B2B24] text-xs font-semibold cursor-pointer">
                <ImageIcon className="h-3.5 w-3.5 text-[#16804A]" />
                {t.payments.chooseGallery}
                <input type="file" accept="image/*" onChange={handlePhoto} className="sr-only" />
              </label>
              {previewUrl && (
                <button
                  type="button"
                  onClick={() => {
                    setAvatarDraft(null);
                    setRemoveAvatar(true);
                  }}
                  className="text-xs font-semibold text-[#D92332] hover:underline cursor-pointer"
                >
                  {t.payments.removeReceipt}
                </button>
              )}
            </div>
            {uploadError && <div className="text-xs text-[#D92332]">{uploadError}</div>}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <label className="space-y-1 text-xs font-medium">
            <span className="text-[#5B6F67] dark:text-[#9EB3AA]">{tl.nameEn}</span>
            <input
              required
              value={form.name || ''}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className={inputCls}
            />
          </label>
          <label className="space-y-1 text-xs font-medium">
            <span className="text-[#5B6F67] dark:text-[#9EB3AA]">{tl.nameBn}</span>
            <input
              value={form.nameBn || ''}
              onChange={(e) => setForm({ ...form, nameBn: e.target.value })}
              className={inputCls}
            />
          </label>
          <label className="space-y-1 text-xs font-medium">
            <span className="text-[#5B6F67] dark:text-[#9EB3AA]">{tl.phone}</span>
            <input
              value={form.phone || ''}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              placeholder="01XXXXXXXXX"
              className={`${inputCls} tabular-nums`}
            />
          </label>
          <label className="space-y-1 text-xs font-medium">
            <span className="text-[#5B6F67] dark:text-[#9EB3AA]">{tl.email}</span>
            <input
              type="email"
              value={form.email || ''}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              className={inputCls}
            />
          </label>
          <label className="space-y-1 text-xs font-medium sm:col-span-2">
            <span className="text-[#5B6F67] dark:text-[#9EB3AA]">{tl.facebookId}</span>
            <input
              value={form.facebookId || ''}
              onChange={(e) => setForm({ ...form, facebookId: e.target.value })}
              placeholder="https://facebook.com/username or fb.username"
              className={inputCls}
            />
          </label>
          <label className="space-y-1 text-xs font-medium">
            <span className="text-[#5B6F67] dark:text-[#9EB3AA]">{tl.designation}</span>
            <input
              value={form.designation || ''}
              onChange={(e) => setForm({ ...form, designation: e.target.value })}
              className={inputCls}
            />
          </label>
          <label className="space-y-1 text-xs font-medium">
            <span className="text-[#5B6F67] dark:text-[#9EB3AA]">{tl.department}</span>
            <input
              value={form.department || ''}
              onChange={(e) => setForm({ ...form, department: e.target.value })}
              className={inputCls}
            />
          </label>
          <label className="space-y-1 text-xs font-medium">
            <span className="text-[#5B6F67] dark:text-[#9EB3AA]">{tl.region}</span>
            <input
              value={form.region || ''}
              onChange={(e) => setForm({ ...form, region: e.target.value })}
              className={inputCls}
            />
          </label>
          <label className="space-y-1 text-xs font-medium">
            <span className="text-[#5B6F67] dark:text-[#9EB3AA]">{tl.status}</span>
            <select
              value={form.status || 'active'}
              onChange={(e) => setForm({ ...form, status: e.target.value as 'active' | 'inactive' })}
              className={inputCls}
            >
              <option value="active">{tl.active}</option>
              <option value="inactive">{tl.inactive}</option>
            </select>
          </label>
          <label className="space-y-1 text-xs font-medium sm:col-span-2">
            <span className="text-[#5B6F67] dark:text-[#9EB3AA]">{tl.notes}</span>
            <textarea
              rows={2}
              value={form.notes || ''}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              className="w-full p-3.5 rounded-xl bg-[#F5F7F6] dark:bg-[#1B2B24] text-sm outline-none border border-transparent focus:border-[#16804A]"
            />
          </label>
        </div>

        <div className="pt-2 flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            className="h-11 px-5 rounded-xl bg-[#F5F7F6] dark:bg-[#1B2B24] text-sm font-semibold cursor-pointer"
          >
            {t.common.cancel}
          </button>
          <button
            type="submit"
            disabled={saving}
            className="h-11 px-6 rounded-xl bg-[#103D2B] text-white dark:bg-[#16804A] text-sm font-semibold cursor-pointer disabled:opacity-60"
          >
            {saving ? t.common.saving : tl.saveBtn}
          </button>
        </div>
      </form>
    </ModalFrame>
  );
}
