import React, { useEffect, useState } from 'react';
import {
  ShieldCheck,
  Users,
  SlidersHorizontal,
  ClipboardList,
  FileDown,
  Plus,
  Printer,
  Trash2,
  Lock,
  Search,
  FolderArchive,
  Camera,
  Image as ImageIcon,
  X,
} from 'lucide-react';
import type {
  AdminTab,
  AuditLog,
  FinancialSettings,
  Language,
  ManagedUser,
  UserRole,
  UserStatus,
} from '../types/gsh';
import { getCopy, localizeAction, localizeModule } from '../lib/i18n';
import { formatBdt, formatDateTime, formatNumber } from '../lib/format';
import { calculateDollarRateBreakdown } from '../lib/calculations';
import { apiRequest, downloadProtectedCsv, downloadSourceProjectZip } from '../lib/api';
import { compressImageFile, safeInternalUploadUrl } from '../lib/imageUpload';

interface AdminConsoleViewProps {
  activeTab: AdminTab;
  onSelectTab: (tab: AdminTab) => void;
  isAdmin: boolean;
  needsAdminSetup: boolean;
  currentUserId: string | null;
  settings: FinancialSettings;
  campaignsCount: number;
  paymentsCount: number;
  appointmentsCount: number;
  language: Language;
  onOpenAuth: () => void;
  onAddCampaign: () => void;
  onAddPayment: () => void;
  onAddAppointment: () => void;
  onAddUser: () => void;
  onSettingsUpdated: (settings: FinancialSettings) => void;
  onRefreshTrigger: number;
  onNotify: (text: string, tone?: 'success' | 'error' | 'info') => void;
}

export function AdminConsoleView({
  activeTab,
  onSelectTab,
  isAdmin,
  needsAdminSetup,
  currentUserId,
  settings,
  campaignsCount,
  paymentsCount,
  appointmentsCount,
  language,
  onOpenAuth,
  onAddCampaign,
  onAddPayment,
  onAddAppointment,
  onAddUser,
  onSettingsUpdated,
  onRefreshTrigger,
  onNotify,
}: AdminConsoleViewProps) {
  const t = getCopy(language);
  const [users, setUsers] = useState<ManagedUser[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [auditQuery, setAuditQuery] = useState('');
  const [auditModule, setAuditModule] = useState('all');
  const [loadingAdmin, setLoadingAdmin] = useState(false);

  const [formSettings, setFormSettings] = useState<FinancialSettings>(settings);
  const [applyRateToPending, setApplyRateToPending] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);
  const [exportingType, setExportingType] = useState<string | null>(null);

  useEffect(() => {
    setFormSettings(settings);
  }, [settings]);

  useEffect(() => {
    if (!isAdmin) return;
    let active = true;
    const loadAdminData = async () => {
      setLoadingAdmin(true);
      try {
        const [uRes, aRes] = await Promise.all([
          apiRequest<{ users: ManagedUser[] }>('/api/admin/users'),
          apiRequest<{ auditLogs: AuditLog[] }>('/api/admin/audit-logs'),
        ]);
        if (!active) return;
        setUsers(uRes.users);
        setAuditLogs(aRes.auditLogs);
      } catch (err) {
        if (active) onNotify(err instanceof Error ? err.message : t.app.unableToLoad, 'error');
      } finally {
        if (active) setLoadingAdmin(false);
      }
    };
    loadAdminData();
    return () => {
      active = false;
    };
  }, [isAdmin, onRefreshTrigger, onNotify, t.app.unableToLoad]);

  if (!isAdmin) {
    return (
      <div className="gsh-page-enter rounded-3xl bg-white dark:bg-[#121E19] border border-[#172B24]/8 dark:border-[#23372F] px-6 py-16 text-center max-w-xl mx-auto mt-6">
        <div className="mx-auto h-14 w-14 rounded-2xl bg-[#103D2B]/10 dark:bg-[#16804A]/20 flex items-center justify-center text-[#103D2B] dark:text-emerald-300">
          <Lock className="h-6 w-6" strokeWidth={1.85} />
        </div>
        <h2 className="mt-4 text-xl font-semibold tracking-tight">{t.admin.lockedTitle}</h2>
        <p className="mt-2 text-sm text-[#5B6F67] dark:text-[#9EB3AA] leading-relaxed">
          {t.admin.lockedDesc}
        </p>
        <button
          type="button"
          onClick={onOpenAuth}
          className="mt-6 h-11 px-6 rounded-xl bg-[#103D2B] text-white hover:bg-[#0B2A1E] dark:bg-[#16804A] text-sm font-semibold cursor-pointer"
        >
          {needsAdminSetup ? t.role.setupAdmin : t.role.signIn}
        </button>
      </div>
    );
  }

  const tabs: Array<{ id: AdminTab; label: string; Icon: typeof ShieldCheck }> = [
    { id: 'overview', label: t.admin.tabs.overview, Icon: ShieldCheck },
    { id: 'users', label: t.admin.tabs.users, Icon: Users },
    { id: 'settings', label: t.admin.tabs.settings, Icon: SlidersHorizontal },
    { id: 'audit', label: t.admin.tabs.audit, Icon: ClipboardList },
    { id: 'reports', label: t.admin.tabs.reports, Icon: FileDown },
  ];

  const rateBreakdown = calculateDollarRateBreakdown(
    formSettings.mainDollarRate,
    formSettings.vatRatePercent,
    formSettings.taxRatePercent
  );
  const effectivePreviewRate = formSettings.useCalculatedRate
    ? rateBreakdown.totalRate
    : formSettings.usdToBdtRate;

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    try {
      const res = await apiRequest<{ settings: FinancialSettings }>('/api/admin/settings', {
        method: 'PUT',
        body: JSON.stringify({
          ...formSettings,
          usdToBdtRate: effectivePreviewRate,
          applyRateToPendingPayments: applyRateToPending,
        }),
      });
      onSettingsUpdated(res.settings);
      setApplyRateToPending(false);
      onNotify(t.toasts.settingsSaved, 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : t.app.unableToLoad, 'error');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleUpdateUser = async (
    user: ManagedUser,
    patch: { role?: UserRole; status?: UserStatus; avatarDataUrl?: string; avatarUrl?: string }
  ) => {
    try {
      const res = await apiRequest<{ user: ManagedUser }>(`/api/admin/users/${user.id}`, {
        method: 'PUT',
        body: JSON.stringify(patch),
      });
      setUsers((prev) => prev.map((u) => (u.id === res.user.id ? res.user : u)));
      onNotify(t.toasts.userUpdated, 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : t.app.unableToLoad, 'error');
    }
  };

  const handleUserAvatarUpload = async (user: ManagedUser, file: File) => {
    try {
      const compressed = await compressImageFile(file, 480, 0.8);
      await handleUpdateUser(user, { avatarDataUrl: compressed });
    } catch (err) {
      onNotify(err instanceof Error ? err.message : t.app.unableToLoad, 'error');
    }
  };

  const handleDeleteUser = async (user: ManagedUser) => {
    try {
      await apiRequest(`/api/admin/users/${user.id}`, { method: 'DELETE' });
      setUsers((prev) => prev.filter((u) => u.id !== user.id));
      onNotify(`${t.toasts.userDeleted} (${user.email})`, 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : t.app.unableToLoad, 'error');
    }
  };

  const handleExport = async (type: 'campaigns' | 'payments' | 'appointments' | 'audit') => {
    setExportingType(type);
    try {
      await downloadProtectedCsv(type);
      onNotify(t.toasts.exportDone, 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : t.app.unableToLoad, 'error');
    } finally {
      setExportingType(null);
    }
  };

  const handleDownloadSourceZip = async () => {
    setExportingType('source_zip');
    try {
      await downloadSourceProjectZip();
      onNotify(
        language === 'bn'
          ? 'VS Code প্রজেক্ট ZIP ডাউনলোড হয়েছে!'
          : 'VS Code project ZIP downloaded!',
        'success'
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : t.app.unableToLoad, 'error');
    } finally {
      setExportingType(null);
    }
  };

  const filteredLogs = auditLogs.filter((l) => {
    if (auditModule !== 'all' && l.module !== auditModule) return false;
    const q = auditQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      l.summary.toLowerCase().includes(q) ||
      l.actorName.toLowerCase().includes(q) ||
      l.actorEmail.toLowerCase().includes(q)
    );
  });

  return (
    <div className="gsh-page-enter space-y-6">
      <div>
        <h2 className="text-2xl font-semibold tracking-tight">{t.admin.title}</h2>
        <p className="mt-1 text-sm text-[#5B6F67] dark:text-[#9EB3AA]">{t.admin.subtitle}</p>
      </div>

      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        {tabs.map(({ id, label, Icon }) => {
          const active = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onSelectTab(id)}
              className={`inline-flex items-center gap-2 px-4 h-10 rounded-xl text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                active
                  ? 'bg-[#103D2B] text-white dark:bg-[#16804A]'
                  : 'bg-white dark:bg-[#121E19] border border-[#172B24]/8 dark:border-[#23372F] text-[#395047] dark:text-[#B6C7BF]'
              }`}
            >
              <Icon className="h-4 w-4" strokeWidth={1.85} />
              {label}
            </button>
          );
        })}
      </div>

      {activeTab === 'overview' && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-2xl bg-white dark:bg-[#121E19] border border-[#172B24]/8 dark:border-[#23372F] p-5">
              <div className="text-xs text-[#5B6F67] dark:text-[#9EB3AA]">{t.nav.campaigns}</div>
              <div className="mt-2 text-2xl font-semibold tabular-nums">
                {formatNumber(campaignsCount, language)}
              </div>
            </div>
            <div className="rounded-2xl bg-white dark:bg-[#121E19] border border-[#172B24]/8 dark:border-[#23372F] p-5">
              <div className="text-xs text-[#5B6F67] dark:text-[#9EB3AA]">{t.nav.payments}</div>
              <div className="mt-2 text-2xl font-semibold tabular-nums">
                {formatNumber(paymentsCount, language)}
              </div>
            </div>
            <div className="rounded-2xl bg-white dark:bg-[#121E19] border border-[#172B24]/8 dark:border-[#23372F] p-5">
              <div className="text-xs text-[#5B6F67] dark:text-[#9EB3AA]">{t.admin.totalUsers}</div>
              <div className="mt-2 text-2xl font-semibold tabular-nums">
                {formatNumber(users.length, language)}
              </div>
            </div>
            <div className="rounded-2xl bg-white dark:bg-[#121E19] border border-[#172B24]/8 dark:border-[#23372F] p-5">
              <div className="text-xs text-[#5B6F67] dark:text-[#9EB3AA]">{t.admin.totalLogs}</div>
              <div className="mt-2 text-2xl font-semibold tabular-nums">
                {formatNumber(auditLogs.length, language)}
              </div>
            </div>
          </div>

          <div className="rounded-3xl bg-white dark:bg-[#121E19] border border-[#172B24]/8 dark:border-[#23372F] p-6">
            <h3 className="text-base font-semibold mb-4">{t.dashboard.quickAccess}</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <button
                type="button"
                onClick={onAddCampaign}
                className="flex items-center gap-3 p-4 rounded-2xl bg-[#103D2B] text-white hover:bg-[#0B2A1E] dark:bg-[#16804A] text-sm font-semibold cursor-pointer"
              >
                <Plus className="h-4 w-4 shrink-0" />
                {t.campaigns.addCampaign}
              </button>
              <button
                type="button"
                onClick={onAddPayment}
                className="flex items-center gap-3 p-4 rounded-2xl bg-[#F5F7F6] dark:bg-[#1B2B24] hover:bg-[#103D2B]/8 text-sm font-semibold cursor-pointer"
              >
                <Plus className="h-4 w-4 shrink-0 text-[#16804A]" />
                {t.payments.addPayment}
              </button>
              <button
                type="button"
                onClick={onAddAppointment}
                className="flex items-center gap-3 p-4 rounded-2xl bg-[#F5F7F6] dark:bg-[#1B2B24] hover:bg-[#103D2B]/8 text-sm font-semibold cursor-pointer"
              >
                <Plus className="h-4 w-4 shrink-0 text-[#D99A22]" />
                {t.appointments.addAppointment}
              </button>
              <button
                type="button"
                onClick={onAddUser}
                className="flex items-center gap-3 p-4 rounded-2xl bg-[#F5F7F6] dark:bg-[#1B2B24] hover:bg-[#103D2B]/8 text-sm font-semibold cursor-pointer"
              >
                <Plus className="h-4 w-4 shrink-0 text-[#103D2B] dark:text-emerald-300" />
                {t.admin.addUser}
              </button>
            </div>
            <p className="mt-4 text-xs text-[#6B7F77] dark:text-[#8DA39A] tabular-nums">
              {formatNumber(appointmentsCount, language)} {t.admin.serverLogNote}
            </p>
          </div>
        </div>
      )}

      {activeTab === 'users' && (
        <div className="rounded-3xl bg-white dark:bg-[#121E19] border border-[#172B24]/8 dark:border-[#23372F] overflow-hidden">
          <div className="px-6 py-4 border-b border-[#172B24]/8 dark:border-[#23372F] flex items-center justify-between gap-3">
            <h3 className="text-base font-semibold">{t.nav.users}</h3>
            <button
              type="button"
              onClick={onAddUser}
              className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl bg-[#103D2B] text-white dark:bg-[#16804A] text-xs font-semibold cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              {t.admin.addUser}
            </button>
          </div>

          {loadingAdmin ? (
            <div className="p-8 text-sm text-[#5B6F67]">{t.common.loading}</div>
          ) : users.length === 0 ? (
            <div className="p-8 text-sm text-[#5B6F67] dark:text-[#9EB3AA]">{t.admin.noUsers}</div>
          ) : (
            <div className="divide-y divide-[#172B24]/7 dark:divide-[#23372F]">
              {users.map((u) => {
                const avatarSrc = safeInternalUploadUrl(u.avatarUrl);
                const initials = u.name
                  .split(/\s+/)
                  .slice(0, 2)
                  .map((w) => w[0] || '')
                  .join('')
                  .toUpperCase();
                return (
                  <div
                    key={u.id}
                    className="px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <div className="relative h-12 w-12 rounded-2xl overflow-hidden bg-[#103D2B]/10 dark:bg-[#16804A]/20 flex items-center justify-center shrink-0 text-xs font-bold text-[#103D2B] dark:text-emerald-300">
                        {avatarSrc ? (
                          <img src={avatarSrc} alt={u.name} className="h-full w-full object-cover" />
                        ) : (
                          <span>{initials || 'M'}</span>
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-semibold flex items-center gap-2">
                          <span className="truncate">{u.name}</span>
                          {u.id === currentUserId && (
                            <span className="text-[11px] font-medium text-[#16804A] dark:text-emerald-400">
                              {t.role.you}
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-[#6B7F77] dark:text-[#8DA39A] mt-0.5 truncate">
                          {u.email} · {u.department}
                        </div>
                        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                          <label className="inline-flex items-center gap-1 h-7 px-2 rounded-lg bg-[#F5F7F6] dark:bg-[#1B2B24] hover:bg-[#103D2B]/10 text-[10px] font-semibold cursor-pointer">
                            <Camera className="h-3 w-3 text-[#16804A]" />
                            {language === 'bn' ? 'ক্যামেরা' : 'Camera'}
                            <input
                              type="file"
                              accept="image/*"
                              capture="user"
                              className="sr-only"
                              onChange={(e) => {
                                const f = e.target.files?.[0];
                                e.target.value = '';
                                if (f) handleUserAvatarUpload(u, f);
                              }}
                            />
                          </label>
                          <label className="inline-flex items-center gap-1 h-7 px-2 rounded-lg bg-[#F5F7F6] dark:bg-[#1B2B24] hover:bg-[#103D2B]/10 text-[10px] font-semibold cursor-pointer">
                            <ImageIcon className="h-3 w-3 text-[#16804A]" />
                            {language === 'bn' ? 'গ্যালারি' : 'Gallery'}
                            <input
                              type="file"
                              accept="image/*"
                              className="sr-only"
                              onChange={(e) => {
                                const f = e.target.files?.[0];
                                e.target.value = '';
                                if (f) handleUserAvatarUpload(u, f);
                              }}
                            />
                          </label>
                          {avatarSrc && (
                            <button
                              type="button"
                              onClick={() => handleUpdateUser(u, { avatarUrl: '' })}
                              className="inline-flex items-center gap-0.5 h-7 px-2 rounded-lg text-[#D92332] hover:bg-[#D92332]/10 text-[10px] font-semibold cursor-pointer"
                            >
                              <X className="h-3 w-3" />
                              {language === 'bn' ? 'ছবি মুছুন' : 'Remove'}
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        value={u.role}
                        onChange={(e) => handleUpdateUser(u, { role: e.target.value as UserRole })}
                        aria-label={t.modals.role}
                        className="h-9 px-3 rounded-lg bg-[#F5F7F6] dark:bg-[#1B2B24] text-xs font-semibold outline-none cursor-pointer"
                      >
                        <option value="admin">{t.role.adminShort}</option>
                        <option value="viewer">{language === 'bn' ? 'মেম্বার' : 'Member'}</option>
                      </select>
                      <select
                        value={u.status}
                        onChange={(e) => handleUpdateUser(u, { status: e.target.value as UserStatus })}
                        aria-label={t.campaigns.status}
                        className="h-9 px-3 rounded-lg bg-[#F5F7F6] dark:bg-[#1B2B24] text-xs font-semibold outline-none cursor-pointer"
                      >
                        <option value="active">{t.role.active}</option>
                        <option value="suspended">{t.role.suspended}</option>
                      </select>
                      {u.id !== currentUserId && (
                        <button
                          type="button"
                          onClick={() => handleDeleteUser(u)}
                          aria-label={t.common.delete}
                          className="p-2 rounded-lg text-[#D92332] hover:bg-[#D92332]/10 cursor-pointer"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {activeTab === 'settings' && (
        <form
          onSubmit={handleSaveSettings}
          className="rounded-3xl bg-white dark:bg-[#121E19] border border-[#172B24]/8 dark:border-[#23372F] p-6 space-y-5 max-w-3xl"
        >
          <h3 className="text-base font-semibold">{t.nav.settings}</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="space-y-1.5 text-xs font-medium">
              <span className="text-[#5B6F67] dark:text-[#9EB3AA]">{t.admin.orgNameEn}</span>
              <input
                type="text"
                value={formSettings.organizationName}
                onChange={(e) => setFormSettings({ ...formSettings, organizationName: e.target.value })}
                className="w-full h-11 px-3.5 rounded-xl bg-[#F5F7F6] dark:bg-[#1B2B24] text-sm outline-none border border-transparent focus:border-[#16804A]"
              />
            </label>
            <label className="space-y-1.5 text-xs font-medium">
              <span className="text-[#5B6F67] dark:text-[#9EB3AA]">{t.admin.orgNameBn}</span>
              <input
                type="text"
                value={formSettings.organizationNameBn}
                onChange={(e) => setFormSettings({ ...formSettings, organizationNameBn: e.target.value })}
                className="w-full h-11 px-3.5 rounded-xl bg-[#F5F7F6] dark:bg-[#1B2B24] text-sm outline-none border border-transparent focus:border-[#16804A]"
              />
            </label>
            <div className="sm:col-span-2 rounded-2xl bg-[#F5F7F6] dark:bg-[#1B2B24] p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="flex items-center gap-2.5 text-xs font-semibold cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={formSettings.useCalculatedRate}
                    onChange={(e) =>
                      setFormSettings({ ...formSettings, useCalculatedRate: e.target.checked })
                    }
                    className="h-4 w-4 accent-[#16804A] rounded"
                  />
                  <span>{t.admin.useCalcRateLabel}</span>
                </label>
                <span className="text-sm font-semibold text-[#103D2B] dark:text-emerald-300 tabular-nums">
                  {t.calculator.totalRateLabel}: {formatBdt(effectivePreviewRate, language, true)}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label className="space-y-1 text-xs font-medium">
                  <span className="text-[#5B6F67] dark:text-[#9EB3AA]">{t.admin.mainDollarRateLabel}</span>
                  <input
                    type="number"
                    step="0.01"
                    min="1"
                    disabled={!formSettings.useCalculatedRate}
                    value={formSettings.mainDollarRate}
                    onChange={(e) =>
                      setFormSettings({ ...formSettings, mainDollarRate: Number(e.target.value) })
                    }
                    className="w-full h-10 px-3 rounded-xl bg-white dark:bg-[#121E19] text-sm tabular-nums outline-none border border-transparent focus:border-[#16804A] disabled:opacity-50"
                  />
                </label>
                <label className="space-y-1 text-xs font-medium">
                  <span className="text-[#5B6F67] dark:text-[#9EB3AA]">{t.admin.vatPercentLabel}</span>
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    disabled={!formSettings.useCalculatedRate}
                    value={formSettings.vatRatePercent}
                    onChange={(e) =>
                      setFormSettings({ ...formSettings, vatRatePercent: Number(e.target.value) })
                    }
                    className="w-full h-10 px-3 rounded-xl bg-white dark:bg-[#121E19] text-sm tabular-nums outline-none border border-transparent focus:border-[#16804A] disabled:opacity-50"
                  />
                </label>
                <label className="space-y-1 text-xs font-medium">
                  <span className="text-[#5B6F67] dark:text-[#9EB3AA]">{t.admin.taxPercentLabel}</span>
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    disabled={!formSettings.useCalculatedRate}
                    value={formSettings.taxRatePercent}
                    onChange={(e) =>
                      setFormSettings({ ...formSettings, taxRatePercent: Number(e.target.value) })
                    }
                    className="w-full h-10 px-3 rounded-xl bg-white dark:bg-[#121E19] text-sm tabular-nums outline-none border border-transparent focus:border-[#16804A] disabled:opacity-50"
                  />
                </label>
              </div>

              {formSettings.useCalculatedRate ? (
                <div className="text-xs text-[#52655E] dark:text-[#9EB3AA] tabular-nums">
                  {t.calculator.vatTaxAmountLabel}:{' '}
                  <strong className="text-[#172B24] dark:text-white">
                    {formatBdt(rateBreakdown.vatTaxAmount, language, true)}
                  </strong>
                </div>
              ) : (
                <label className="block space-y-1 text-xs font-medium max-w-xs">
                  <span className="text-[#5B6F67] dark:text-[#9EB3AA]">{t.admin.exchangeRateLabel}</span>
                  <input
                    type="number"
                    step="0.01"
                    min="1"
                    max="500"
                    value={formSettings.usdToBdtRate}
                    onChange={(e) =>
                      setFormSettings({ ...formSettings, usdToBdtRate: Number(e.target.value) })
                    }
                    className="w-full h-10 px-3 rounded-xl bg-white dark:bg-[#121E19] text-sm tabular-nums outline-none border border-transparent focus:border-[#16804A]"
                  />
                </label>
              )}

              <label className="flex items-center gap-2.5 text-xs font-medium cursor-pointer select-none pt-1">
                <input
                  type="checkbox"
                  checked={applyRateToPending}
                  onChange={(e) => setApplyRateToPending(e.target.checked)}
                  className="h-4 w-4 accent-[#16804A] rounded"
                />
                <span className="text-[#103D2B] dark:text-emerald-300">{t.admin.applyPendingLabel}</span>
              </label>
            </div>
            <label className="space-y-1.5 text-xs font-medium">
              <span className="text-[#5B6F67] dark:text-[#9EB3AA]">{t.admin.budgetCapLabel}</span>
              <input
                type="number"
                step="0.01"
                min="1"
                value={formSettings.defaultBudgetCapUsd}
                onChange={(e) =>
                  setFormSettings({ ...formSettings, defaultBudgetCapUsd: Number(e.target.value) })
                }
                className="w-full h-11 px-3.5 rounded-xl bg-[#F5F7F6] dark:bg-[#1B2B24] text-sm tabular-nums outline-none border border-transparent focus:border-[#16804A]"
              />
            </label>
            <label className="space-y-1.5 text-xs font-medium">
              <span className="text-[#5B6F67] dark:text-[#9EB3AA]">{t.admin.baseTakaLabel}</span>
              <input
                type="number"
                step="10"
                min="1"
                value={formSettings.baseTakaInput}
                onChange={(e) =>
                  setFormSettings({ ...formSettings, baseTakaInput: Number(e.target.value) })
                }
                className="w-full h-11 px-3.5 rounded-xl bg-[#F5F7F6] dark:bg-[#1B2B24] text-sm tabular-nums outline-none border border-transparent focus:border-[#16804A]"
              />
            </label>
            <label className="space-y-1.5 text-xs font-medium">
              <span className="text-[#5B6F67] dark:text-[#9EB3AA]">{t.admin.fiscalYearLabel}</span>
              <input
                type="text"
                value={formSettings.fiscalYear}
                onChange={(e) => setFormSettings({ ...formSettings, fiscalYear: e.target.value })}
                className="w-full h-11 px-3.5 rounded-xl bg-[#F5F7F6] dark:bg-[#1B2B24] text-sm outline-none border border-transparent focus:border-[#16804A]"
              />
            </label>
            <label className="space-y-1.5 text-xs font-medium">
              <span className="text-[#5B6F67] dark:text-[#9EB3AA]">{t.admin.monthlyTargetLabel}</span>
              <input
                type="number"
                min="0"
                value={formSettings.monthlyTargetUsd}
                onChange={(e) => setFormSettings({ ...formSettings, monthlyTargetUsd: Number(e.target.value) })}
                className="w-full h-11 px-3.5 rounded-xl bg-[#F5F7F6] dark:bg-[#1B2B24] text-sm tabular-nums outline-none border border-transparent focus:border-[#16804A]"
              />
            </label>
            <label className="space-y-1.5 text-xs font-medium">
              <span className="text-[#5B6F67] dark:text-[#9EB3AA]">{t.admin.dueDaysLabel}</span>
              <input
                type="number"
                min="1"
                max="180"
                value={formSettings.defaultPaymentDueDays}
                onChange={(e) => setFormSettings({ ...formSettings, defaultPaymentDueDays: Number(e.target.value) })}
                className="w-full h-11 px-3.5 rounded-xl bg-[#F5F7F6] dark:bg-[#1B2B24] text-sm tabular-nums outline-none border border-transparent focus:border-[#16804A]"
              />
            </label>
            <label className="space-y-1.5 text-xs font-medium">
              <span className="text-[#5B6F67] dark:text-[#9EB3AA]">{t.admin.taxIdLabel}</span>
              <input
                type="text"
                value={formSettings.taxId}
                onChange={(e) => setFormSettings({ ...formSettings, taxId: e.target.value })}
                className="w-full h-11 px-3.5 rounded-xl bg-[#F5F7F6] dark:bg-[#1B2B24] text-sm font-mono outline-none border border-transparent focus:border-[#16804A]"
              />
            </label>
            <label className="space-y-1.5 text-xs font-medium sm:col-span-2">
              <span className="text-[#5B6F67] dark:text-[#9EB3AA]">{t.admin.headOfficeLabel}</span>
              <input
                type="text"
                value={formSettings.headOffice}
                onChange={(e) => setFormSettings({ ...formSettings, headOffice: e.target.value })}
                className="w-full h-11 px-3.5 rounded-xl bg-[#F5F7F6] dark:bg-[#1B2B24] text-sm outline-none border border-transparent focus:border-[#16804A]"
              />
            </label>
          </div>
          <div className="pt-2">
            <button
              type="submit"
              disabled={savingSettings}
              className="h-11 px-6 rounded-xl bg-[#103D2B] text-white hover:bg-[#0B2A1E] dark:bg-[#16804A] text-sm font-semibold disabled:opacity-60 cursor-pointer"
            >
              {savingSettings ? t.common.saving : t.admin.saveSettings}
            </button>
          </div>
        </form>
      )}

      {activeTab === 'audit' && (
        <div className="rounded-3xl bg-white dark:bg-[#121E19] border border-[#172B24]/8 dark:border-[#23372F] overflow-hidden">
          <div className="p-4 border-b border-[#172B24]/8 dark:border-[#23372F] flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="h-4 w-4 text-[#788C84] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={auditQuery}
                onChange={(e) => setAuditQuery(e.target.value)}
                placeholder={t.admin.searchAudit}
                className="w-full h-10 pl-10 pr-4 rounded-xl bg-[#F5F7F6] dark:bg-[#1B2B24] text-sm outline-none"
              />
            </div>
            <select
              value={auditModule}
              onChange={(e) => setAuditModule(e.target.value)}
              className="h-10 px-3.5 rounded-xl bg-[#F5F7F6] dark:bg-[#1B2B24] text-sm outline-none cursor-pointer"
            >
              <option value="all">{t.admin.allModules}</option>
              {(['campaigns', 'payments', 'appointments', 'calculator', 'users', 'settings', 'auth', 'reports'] as const).map((m) => (
                <option key={m} value={m}>
                  {localizeModule(m, language)}
                </option>
              ))}
            </select>
          </div>
          {filteredLogs.length === 0 ? (
            <div className="p-8 text-sm text-[#5B6F67] dark:text-[#9EB3AA]">{t.admin.noLogs}</div>
          ) : (
            <div className="divide-y divide-[#172B24]/6 dark:divide-[#23372F]">
              {filteredLogs.map((log) => (
                <div key={log.id} className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm">
                  <div className="min-w-0">
                    <p className="font-medium leading-snug">{log.summary}</p>
                    <div className="mt-0.5 text-xs text-[#6B7F77] dark:text-[#8DA39A]">
                      {log.actorName} ({log.actorEmail}) · {localizeModule(log.module, language)} ·{' '}
                      {localizeAction(log.action, language)}
                    </div>
                  </div>
                  <span className="text-xs text-[#6B7F77] dark:text-[#8DA39A] tabular-nums whitespace-nowrap">
                    {formatDateTime(log.timestamp, language)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {activeTab === 'reports' && (
        <div className="space-y-4">
          <p className="text-sm text-[#5B6F67] dark:text-[#9EB3AA]">{t.admin.reportsDesc}</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {(
              [
                ['campaigns', t.nav.campaigns, `${formatNumber(campaignsCount, language)} ${t.admin.recordsLabel}`],
                ['payments', t.nav.payments, `${formatNumber(paymentsCount, language)} ${t.admin.invoicesLabel}`],
                ['appointments', t.nav.appointments, `${formatNumber(appointmentsCount, language)} ${t.admin.schedulesLabel}`],
                ['audit', t.nav.audit, `${formatNumber(auditLogs.length, language)} ${t.admin.eventsLabel}`],
              ] as const
            ).map(([key, title, countLabel]) => (
              <div
                key={key}
                className="rounded-2xl bg-white dark:bg-[#121E19] border border-[#172B24]/8 dark:border-[#23372F] p-5 flex flex-col justify-between gap-4"
              >
                <div>
                  <h4 className="text-base font-semibold">{title}</h4>
                  <div className="mt-1 text-xs text-[#6B7F77] dark:text-[#8DA39A] tabular-nums">
                    {countLabel}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={exportingType === key}
                  onClick={() => handleExport(key)}
                  className="inline-flex items-center justify-center gap-2 h-10 rounded-xl bg-[#103D2B] text-white dark:bg-[#16804A] text-xs font-semibold cursor-pointer disabled:opacity-60"
                >
                  <FileDown className="h-4 w-4" />
                  {exportingType === key ? t.common.loading : t.admin.exportCsv}
                </button>
              </div>
            ))}
          </div>

          <div className="rounded-2xl bg-[#103D2B] text-white p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <h4 className="text-base font-semibold flex items-center gap-2">
                <FolderArchive className="h-5 w-5 text-emerald-300" />
                {language === 'bn'
                  ? 'সম্পূর্ণ কোড (VS Code + Android .APK) .ZIP ডাউনলোড'
                  : 'Download Full Code (VS Code + Android .APK) .ZIP'}
              </h4>
              <p className="text-xs text-emerald-100/85 leading-relaxed">
                {language === 'bn'
                  ? 'একটি ZIP ফাইলে সব সোর্স কোড, capacitor.config.json, README-VSCODE.md এবং README-ANDROID-APK.md পাবেন (সিকিউরিটির জন্য লাইভ পাসওয়ার্ড/সেশন বাদে)।'
                  : 'Includes all source files, capacitor.config.json, README-VSCODE.md, and README-ANDROID-APK.md in one ZIP (live passwords & sessions excluded).'}
              </p>
            </div>
            <button
              type="button"
              disabled={exportingType === 'source_zip'}
              onClick={handleDownloadSourceZip}
              className="inline-flex items-center justify-center gap-2 h-11 px-5 rounded-xl bg-white text-[#103D2B] hover:bg-emerald-50 text-xs font-bold whitespace-nowrap cursor-pointer disabled:opacity-60"
            >
              <FileDown className="h-4 w-4" />
              {exportingType === 'source_zip'
                ? t.common.loading
                : language === 'bn'
                ? 'প্রজেক্ট ZIP ডাউনলোড'
                : 'Download .ZIP'}
            </button>
          </div>

          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 h-11 px-5 rounded-xl bg-white dark:bg-[#121E19] border border-[#172B24]/15 dark:border-[#2B4339] text-sm font-semibold cursor-pointer"
          >
            <Printer className="h-4 w-4" />
            {t.admin.printSummary}
          </button>
        </div>
      )}
    </div>
  );
}
