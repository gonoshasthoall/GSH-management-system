import { useCallback, useEffect, useState } from 'react';
import type {
  AdminTab,
  Appointment,
  AppointmentStatus,
  BootstrapPayload,
  CalculatorLogItem,
  Campaign,
  CurrencyView,
  FinancialSettings,
  Language,
  ManagedUser,
  NavSection,
  OAuthProvidersStatus,
  Payment,
  TeamLeader,
  ThemeMode,
  UserRole,
} from './types/gsh';
import { ApiError, apiRequest, setMemoryAuthToken } from './lib/api';
import { getCopy } from './lib/i18n';
import { AppShell } from './components/AppShell';
import { DashboardView } from './components/DashboardView';
import { CampaignsView } from './components/CampaignsView';
import { PaymentsView } from './components/PaymentsView';
import { AppointmentsView } from './components/AppointmentsView';
import { BoostProblemLogView } from './components/BoostProblemLogView';
import { TeamLeadersView } from './components/TeamLeadersView';
import { SmartImportView } from './components/SmartImportView';
import { DollarCalculatorView } from './components/DollarCalculatorView';
import { ReportsView } from './components/ReportsView';
import { AdminConsoleView } from './components/AdminConsoleView';
import { ProfileView } from './components/ProfileView';
import { LoginGate } from './components/LoginGate';
import { ReceiptLightbox } from './components/ReceiptLightbox';
import {
  AppointmentFormModal,
  CampaignFormModal,
  ConfirmDeleteModal,
  PaymentFormModal,
  TeamLeaderFormModal,
  UserFormModal,
} from './components/RecordModals';
import { OfflineBanner } from './components/OfflineBanner';
import { ToastStack, type ToastMessage } from './components/Toast';
import { BoostDoneNotifyModal, type NotifyChannel } from './components/BoostDoneNotifyModal';

type DeleteTarget =
  | { kind: 'campaign'; item: Campaign }
  | { kind: 'payment'; item: Payment }
  | { kind: 'appointment'; item: Appointment }
  | { kind: 'team_leader'; item: TeamLeader };

const DEFAULT_SETTINGS: FinancialSettings = {
  organizationName: 'Gonoshastho Homeo',
  organizationNameBn: 'গণস্বাস্থ্য হোমিও',
  mainDollarRate: 124.89,
  vatRatePercent: 15,
  taxRatePercent: 1.1,
  useCalculatedRate: true,
  usdToBdtRate: 145,
  defaultBudgetCapUsd: 21,
  baseTakaInput: 3000,
  fiscalYear: 'FY 2026–27',
  defaultPaymentDueDays: 7,
  monthlyTargetUsd: 18500,
  taxId: 'BIN-004829103-0102',
  headOffice: 'Road 06, Dhanmondi R/A, Dhaka-1205, Bangladesh',
  updatedAt: '',
};

interface AuthMeta {
  needsAdminSetup: boolean;
  envPasscodeConfigured: boolean;
  oauthProviders?: OAuthProvidersStatus;
}

export default function App() {
  const [activeNav, setActiveNav] = useState<NavSection>('home');
  const [adminTab, setAdminTab] = useState<AdminTab>('overview');

  const [language, setLanguage] = useState<Language>(() => {
    try {
      return localStorage.getItem('gsh_lang') === 'bn' ? 'bn' : 'en';
    } catch {
      return 'en';
    }
  });
  const [theme, setTheme] = useState<ThemeMode>(() => {
    try {
      return localStorage.getItem('gsh_theme') === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });
  const [currencyView, setCurrencyView] = useState<CurrencyView>(() => {
    try {
      return localStorage.getItem('gsh_currency') === 'usd' ? 'usd' : 'bdt';
    } catch {
      return 'bdt';
    }
  });

  const [authMeta, setAuthMeta] = useState<AuthMeta>({
    needsAdminSetup: false,
    envPasscodeConfigured: false,
  });
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [currentUser, setCurrentUser] = useState<ManagedUser | null>(null);

  const [data, setData] = useState<BootstrapPayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [adminRefreshTick, setAdminRefreshTick] = useState(0);

  const [campaignModal, setCampaignModal] = useState<{ open: boolean; item: Campaign | null }>({
    open: false,
    item: null,
  });
  const [paymentModal, setPaymentModal] = useState<{ open: boolean; item: Payment | null }>({
    open: false,
    item: null,
  });
  const [appointmentModal, setAppointmentModal] = useState<{ open: boolean; item: Appointment | null }>({
    open: false,
    item: null,
  });
  const [teamLeaderModal, setTeamLeaderModal] = useState<{ open: boolean; item: TeamLeader | null }>({
    open: false,
    item: null,
  });
  const [receiptPreview, setReceiptPreview] = useState<{ url: string; title: string } | null>(null);
  const [notifyCampaign, setNotifyCampaign] = useState<Campaign | null>(null);
  const [userModalOpen, setUserModalOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget | null>(null);

  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const notify = useCallback((text: string, tone: 'success' | 'error' | 'info' = 'info') => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { id, text, tone }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 3600);
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    try {
      localStorage.setItem('gsh_theme', theme);
    } catch {
      // ignore
    }
  }, [theme]);

  useEffect(() => {
    document.documentElement.lang = language;
    try {
      localStorage.setItem('gsh_lang', language);
    } catch {
      // ignore
    }
  }, [language]);

  useEffect(() => {
    try {
      localStorage.setItem('gsh_currency', currencyView);
    } catch {
      // ignore
    }
  }, [currencyView]);

  const loadBootstrap = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const payload = await apiRequest<BootstrapPayload>('/api/bootstrap');
      setData(payload);
      setAuthMeta({
        needsAdminSetup: payload.needsAdminSetup,
        envPasscodeConfigured: payload.envPasscodeConfigured,
      });
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setMemoryAuthToken(null);
        setCurrentUser(null);
        setData(null);
      } else {
        setLoadError(err instanceof Error ? err.message : null);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  const checkAuthMeta = useCallback(async () => {
    try {
      const res = await apiRequest<{
        user: ManagedUser | null;
        needsAdminSetup: boolean;
        envPasscodeConfigured: boolean;
        oauthProviders?: OAuthProvidersStatus;
      }>('/api/auth/me');
      setAuthMeta({
        needsAdminSetup: Boolean(res.needsAdminSetup),
        envPasscodeConfigured: Boolean(res.envPasscodeConfigured),
        oauthProviders: res.oauthProviders,
      });
      if (res.user) {
        setCurrentUser(res.user);
        await loadBootstrap();
      }
    } catch {
      // remain on login gate
    } finally {
      setCheckingAuth(false);
    }
  }, [loadBootstrap]);

  useEffect(() => {
    checkAuthMeta();
  }, [checkAuthMeta]);

  const isAdmin = currentUser?.role === 'admin';
  const t = getCopy(language);
  const settings = data?.settings || DEFAULT_SETTINGS;

  const openAdminTab = (tab: AdminTab) => {
    setAdminTab(tab);
    setActiveNav('admin');
  };

  const handleAuthenticated = (res: {
    user: ManagedUser;
    token: string;
    needsAdminSetup: boolean;
    envPasscodeConfigured: boolean;
  }) => {
    setMemoryAuthToken(res.token);
    setCurrentUser(res.user);
    setAuthMeta({
      needsAdminSetup: res.needsAdminSetup,
      envPasscodeConfigured: res.envPasscodeConfigured,
    });
    setActiveNav('home');
    setAdminRefreshTick((n) => n + 1);
    notify(
      res.user.role === 'admin'
        ? `${t.toasts.signedInAdmin} (${res.user.name})`
        : `${t.toasts.signedInViewer} ${res.user.name}`,
      'success'
    );
    loadBootstrap();
  };

  const handleSignOut = async () => {
    try {
      await apiRequest('/api/auth/logout', { method: 'POST' });
    } catch {
      // clear local session state even if offline
    }
    setMemoryAuthToken(null);
    setCurrentUser(null);
    setData(null);
    setLoadError(null);
    setActiveNav('home');
    notify(t.toasts.signedOut, 'info');
    checkAuthMeta();
  };

  const handleMarkNotificationsRead = async () => {
    try {
      const res = await apiRequest<Pick<BootstrapPayload, 'notifications'>>(
        '/api/notifications/mark-read',
        { method: 'POST' }
      );
      setData((prev) => (prev ? { ...prev, notifications: res.notifications } : prev));
    } catch {
      // non-fatal
    }
  };

  const saveCampaign = async (
    payload: Partial<Campaign> & { autoLinkPayment?: boolean },
    id?: string
  ) => {
    if (id) {
      await apiRequest(`/api/campaigns/${id}`, { method: 'PUT', body: JSON.stringify(payload) });
      notify(t.toasts.campaignUpdated, 'success');
    } else {
      await apiRequest('/api/campaigns', { method: 'POST', body: JSON.stringify(payload) });
      notify(t.toasts.campaignCreated, 'success');
    }
    setAdminRefreshTick((n) => n + 1);
    await loadBootstrap();
  };

  const toggleCampaignBillStatus = async (campaign: Campaign, nextDone: boolean) => {
    try {
      await apiRequest(`/api/campaigns/${campaign.id}/bill-status`, {
        method: 'PATCH',
        body: JSON.stringify({ billStatus: nextDone ? 'done' : 'pending' }),
      });
      const label = language === 'bn' && campaign.nameBn ? campaign.nameBn : campaign.name;
      notify(
        `${label} ${nextDone ? t.toasts.billDoneToast : t.toasts.billPendingToast}`,
        'success'
      );
      setAdminRefreshTick((n) => n + 1);
      await loadBootstrap();
    } catch (err) {
      notify(err instanceof Error ? err.message : t.app.unableToLoad, 'error');
    }
  };

  const toggleCampaignBoostDone = async (campaign: Campaign, nextDone: boolean) => {
    try {
      const res = await apiRequest<{ campaign: Campaign }>(
        `/api/campaigns/${campaign.id}/boost-status`,
        {
          method: 'PATCH',
          body: JSON.stringify({ boostDone: nextDone }),
        }
      );
      const label = language === 'bn' && campaign.nameBn ? campaign.nameBn : campaign.name;
      notify(
        `${label} ${nextDone ? t.toasts.boostDoneToast : t.toasts.boostPendingToast}`,
        'success'
      );
      setAdminRefreshTick((n) => n + 1);
      await loadBootstrap();
      if (nextDone) {
        setNotifyCampaign(res.campaign);
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : t.app.unableToLoad, 'error');
    }
  };

  const toggleCampaignChecklist = async (
    campaign: Campaign,
    field: 'websiteDone' | 'googleFormDone',
    nextVal: boolean
  ) => {
    try {
      await apiRequest(`/api/campaigns/${campaign.id}/checklists`, {
        method: 'PATCH',
        body: JSON.stringify({ [field]: nextVal }),
      });
      const label = language === 'bn' && campaign.nameBn ? campaign.nameBn : campaign.name;
      notify(`${label} ${t.toasts.checklistUpdatedToast}`, 'success');
      setAdminRefreshTick((n) => n + 1);
      await loadBootstrap();
    } catch (err) {
      notify(err instanceof Error ? err.message : t.app.unableToLoad, 'error');
    }
  };

  const logBoostDoneNotifyChannel = async (
    campaignId: string,
    channel: NotifyChannel,
    message: string
  ) => {
    try {
      await apiRequest(`/api/campaigns/${campaignId}/notify-boost-done`, {
        method: 'POST',
        body: JSON.stringify({ channel, message }),
      });
      notify(`${t.toasts.notifyLoggedToast} ${channel.toUpperCase()}`, 'info');
      setAdminRefreshTick((n) => n + 1);
    } catch {
      // non-fatal audit log warning
    }
  };

  const saveTeamLeader = async (
    payload: Partial<TeamLeader> & { avatarDataUrl?: string },
    id?: string
  ) => {
    if (id) {
      await apiRequest(`/api/team-leaders/${id}`, { method: 'PUT', body: JSON.stringify(payload) });
      notify(t.teamLeaders.updatedToast, 'success');
    } else {
      await apiRequest('/api/team-leaders', { method: 'POST', body: JSON.stringify(payload) });
      notify(t.teamLeaders.createdToast, 'success');
    }
    setAdminRefreshTick((n) => n + 1);
    await loadBootstrap();
  };

  const handleUserUpdated = (user: ManagedUser) => {
    setCurrentUser(user);
    setAdminRefreshTick((n) => n + 1);
  };

  const savePayment = async (payload: Partial<Payment>, id?: string) => {
    if (id) {
      await apiRequest(`/api/payments/${id}`, { method: 'PUT', body: JSON.stringify(payload) });
      notify(t.toasts.paymentUpdated, 'success');
    } else {
      await apiRequest('/api/payments', { method: 'POST', body: JSON.stringify(payload) });
      notify(t.toasts.paymentCreated, 'success');
    }
    setAdminRefreshTick((n) => n + 1);
    await loadBootstrap();
  };

  const markPaymentPaid = async (payment: Payment) => {
    try {
      await apiRequest(`/api/payments/${payment.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          status: 'paid',
          paidUsd: payment.amountUsd,
          paidDate: new Date().toISOString().slice(0, 10),
        }),
      });
      notify(`${payment.invoiceNo} ${t.toasts.paymentMarkedPaid}`, 'success');
      setAdminRefreshTick((n) => n + 1);
      await loadBootstrap();
    } catch (err) {
      notify(err instanceof Error ? err.message : t.app.unableToLoad, 'error');
    }
  };

  const saveAppointment = async (payload: Partial<Appointment>, id?: string) => {
    if (id) {
      await apiRequest(`/api/appointments/${id}`, { method: 'PUT', body: JSON.stringify(payload) });
      notify(t.toasts.appointmentUpdated, 'success');
    } else {
      await apiRequest('/api/appointments', { method: 'POST', body: JSON.stringify(payload) });
      notify(t.toasts.appointmentCreated, 'success');
    }
    setAdminRefreshTick((n) => n + 1);
    await loadBootstrap();
  };

  const updateAppointmentStatus = async (apt: Appointment, status: AppointmentStatus) => {
    try {
      await apiRequest(`/api/appointments/${apt.id}`, {
        method: 'PUT',
        body: JSON.stringify({ status }),
      });
      notify(t.toasts.appointmentStatusUpdated, 'success');
      setAdminRefreshTick((n) => n + 1);
      await loadBootstrap();
    } catch (err) {
      notify(err instanceof Error ? err.message : t.app.unableToLoad, 'error');
    }
  };

  const createUser = async (payload: {
    name: string;
    email: string;
    phone?: string;
    facebookId?: string;
    department: string;
    role: UserRole;
    password: string;
  }) => {
    try {
      await apiRequest('/api/admin/users', { method: 'POST', body: JSON.stringify(payload) });
      notify(`${t.toasts.userCreated} (${payload.email})`, 'success');
      setAdminRefreshTick((n) => n + 1);
    } catch (err) {
      notify(err instanceof Error ? err.message : t.app.unableToLoad, 'error');
      throw err;
    }
  };

  const handleSettingsUpdated = (nextSettings: FinancialSettings) => {
    setData((prev) => (prev ? { ...prev, settings: nextSettings } : prev));
    setAdminRefreshTick((n) => n + 1);
    loadBootstrap();
  };

  const handleLogsChanged = (nextLogs: CalculatorLogItem[]) => {
    setData((prev) => (prev ? { ...prev, calculatorLogs: nextLogs } : prev));
  };

  const executeDelete = async () => {
    if (!deleteTarget) return;
    try {
      if (deleteTarget.kind === 'campaign') {
        await apiRequest(`/api/campaigns/${deleteTarget.item.id}`, { method: 'DELETE' });
        notify(t.toasts.campaignDeleted, 'success');
      } else if (deleteTarget.kind === 'payment') {
        await apiRequest(`/api/payments/${deleteTarget.item.id}`, { method: 'DELETE' });
        notify(t.toasts.paymentDeleted, 'success');
      } else if (deleteTarget.kind === 'team_leader') {
        await apiRequest(`/api/team-leaders/${deleteTarget.item.id}`, { method: 'DELETE' });
        notify(t.teamLeaders.deletedToast, 'success');
      } else {
        await apiRequest(`/api/appointments/${deleteTarget.item.id}`, { method: 'DELETE' });
        notify(t.toasts.appointmentDeleted, 'success');
      }
      setAdminRefreshTick((n) => n + 1);
      await loadBootstrap();
    } catch (err) {
      notify(err instanceof Error ? err.message : t.app.unableToLoad, 'error');
    }
  };

  if (checkingAuth) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F5F7F6] dark:bg-[#0B1411]">
        <div className="h-10 w-10 rounded-full border-3 border-[#103D2B]/20 border-t-[#103D2B] dark:border-emerald-400/20 dark:border-t-emerald-400 animate-spin" />
      </div>
    );
  }

  if (!currentUser) {
    return (
      <>
        <LoginGate
          needsAdminSetup={authMeta.needsAdminSetup}
          envPasscodeConfigured={authMeta.envPasscodeConfigured}
          oauthProviders={authMeta.oauthProviders}
          language={language}
          onToggleLanguage={() => setLanguage((l) => (l === 'en' ? 'bn' : 'en'))}
          theme={theme}
          onToggleTheme={() => setTheme((th) => (th === 'light' ? 'dark' : 'light'))}
          onAuthenticated={handleAuthenticated}
          onOAuthCompleted={() => {
            setAdminRefreshTick((n) => n + 1);
            checkAuthMeta();
          }}
        />
        <OfflineBanner language={language} />
        <ToastStack
          toasts={toasts}
          onDismiss={(id) => setToasts((prev) => prev.filter((item) => item.id !== id))}
        />
      </>
    );
  }

  return (
    <>
      <AppShell
        activeNav={activeNav}
        onSelectNav={setActiveNav}
        onOpenAdminTab={openAdminTab}
        language={language}
        onToggleLanguage={() => setLanguage((l) => (l === 'en' ? 'bn' : 'en'))}
        currencyView={currencyView}
        onChangeCurrencyView={setCurrencyView}
        theme={theme}
        onToggleTheme={() => setTheme((th) => (th === 'light' ? 'dark' : 'light'))}
        currentUser={currentUser}
        needsAdminSetup={authMeta.needsAdminSetup}
        onOpenAuth={handleSignOut}
        onSignOut={handleSignOut}
        notifications={data?.notifications || []}
        onMarkNotificationsRead={handleMarkNotificationsRead}
        onNotify={notify}
      >
        {loading ? (
          <div className="space-y-5 animate-pulse">
            <div className="h-36 rounded-3xl bg-[#103D2B]/15 dark:bg-[#16804A]/15" />
            <div className="grid grid-cols-2 xl:grid-cols-4 gap-4">
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className="h-28 rounded-2xl bg-white dark:bg-[#121E19]" />
              ))}
            </div>
            <div className="h-64 rounded-3xl bg-white dark:bg-[#121E19]" />
          </div>
        ) : loadError !== null || !data ? (
          <div className="rounded-3xl bg-white dark:bg-[#121E19] border border-[#172B24]/8 dark:border-[#23372F] p-10 text-center max-w-md mx-auto mt-10">
            <h2 className="text-lg font-semibold">{t.app.unableToLoad}</h2>
            <p className="mt-2 text-sm text-[#5B6F67] dark:text-[#9EB3AA]">
              {loadError || t.app.tryAgain}
            </p>
            <button
              type="button"
              onClick={loadBootstrap}
              className="mt-5 h-10 px-5 rounded-xl bg-[#103D2B] text-white text-sm font-semibold cursor-pointer"
            >
              {t.common.retry}
            </button>
          </div>
        ) : (
          <>
            {activeNav === 'home' && (
              <DashboardView
                campaigns={data.campaigns}
                payments={data.payments}
                appointments={data.appointments}
                settings={settings}
                monthlyMetrics={data.monthlyMetrics}
                recentActivities={data.recentActivities}
                language={language}
                theme={theme}
                currencyView={currencyView}
                isAdmin={isAdmin}
                userName={currentUser.name}
                onNavigate={setActiveNav}
                onOpenAdminTab={openAdminTab}
                onQuickAddCampaign={() => setCampaignModal({ open: true, item: null })}
                onQuickAddPayment={() => setPaymentModal({ open: true, item: null })}
                onQuickAddAppointment={() => setAppointmentModal({ open: true, item: null })}
              />
            )}

            {activeNav === 'campaigns' && (
              <CampaignsView
                campaigns={data.campaigns}
                payments={data.payments}
                settings={settings}
                language={language}
                currencyView={currencyView}
                isAdmin={isAdmin}
                onAdd={() => setCampaignModal({ open: true, item: null })}
                onEdit={(item) => setCampaignModal({ open: true, item })}
                onDelete={(item) => setDeleteTarget({ kind: 'campaign', item })}
                onToggleBillStatus={toggleCampaignBillStatus}
                onToggleBoostDone={toggleCampaignBoostDone}
                onToggleChecklist={toggleCampaignChecklist}
                onOpenNotifyModal={(item) => setNotifyCampaign(item)}
                onNavigate={setActiveNav}
              />
            )}

            {activeNav === 'payments' && (
              <PaymentsView
                payments={data.payments}
                settings={settings}
                monthlyMetrics={data.monthlyMetrics}
                language={language}
                theme={theme}
                currencyView={currencyView}
                isAdmin={isAdmin}
                onAdd={() => setPaymentModal({ open: true, item: null })}
                onEdit={(item) => setPaymentModal({ open: true, item })}
                onMarkPaid={markPaymentPaid}
                onDelete={(item) => setDeleteTarget({ kind: 'payment', item })}
                onViewReceipt={(url, title) => setReceiptPreview({ url, title })}
              />
            )}

            {activeNav === 'appointments' && (
              <AppointmentsView
                appointments={data.appointments}
                language={language}
                isAdmin={isAdmin}
                onAdd={() => setAppointmentModal({ open: true, item: null })}
                onEdit={(item) => setAppointmentModal({ open: true, item })}
                onStatusChange={updateAppointmentStatus}
                onDelete={(item) => setDeleteTarget({ kind: 'appointment', item })}
              />
            )}

            {activeNav === 'problem_log' && (
              <BoostProblemLogView
                campaigns={data.campaigns}
                settings={settings}
                language={language}
                currencyView={currencyView}
                isAdmin={isAdmin}
                onEditCampaign={(item) => setCampaignModal({ open: true, item })}
                onToggleBillStatus={toggleCampaignBillStatus}
                onToggleBoostDone={toggleCampaignBoostDone}
                onOpenNotifyModal={(item) => setNotifyCampaign(item)}
              />
            )}

            {activeNav === 'team_leaders' && (
              <TeamLeadersView
                teamLeaders={data.teamLeaders || []}
                campaigns={data.campaigns}
                settings={settings}
                language={language}
                currencyView={currencyView}
                isAdmin={isAdmin}
                onAdd={() => setTeamLeaderModal({ open: true, item: null })}
                onEdit={(item) => setTeamLeaderModal({ open: true, item })}
                onDelete={(item) => setDeleteTarget({ kind: 'team_leader', item })}
              />
            )}

            {activeNav === 'smart_import' && (
              <SmartImportView
                language={language}
                isAdmin={isAdmin}
                existingCampaigns={data.campaigns}
                existingPayments={data.payments}
                existingLeaders={data.teamLeaders || []}
                onImported={async (mod, count) => {
                  notify(`${count} ${t.smartImport.successToast}`, 'success');
                  setAdminRefreshTick((n) => n + 1);
                  await loadBootstrap();
                  if (mod === 'campaigns') setActiveNav('campaigns');
                  else if (mod === 'payments') setActiveNav('payments');
                  else if (mod === 'team_leaders') setActiveNav('team_leaders');
                  else if (mod === 'appointments') setActiveNav('appointments');
                }}
                onNotify={notify}
              />
            )}

            {activeNav === 'calculator' && (
              <DollarCalculatorView
                settings={settings}
                calculatorLogs={data.calculatorLogs || []}
                language={language}
                isAdmin={isAdmin}
                onSettingsUpdated={handleSettingsUpdated}
                onLogsChanged={handleLogsChanged}
                onNotify={notify}
              />
            )}

            {activeNav === 'reports' && (
              <ReportsView
                campaigns={data.campaigns}
                payments={data.payments}
                appointments={data.appointments}
                teamLeaders={data.teamLeaders || []}
                settings={settings}
                language={language}
                currencyView={currencyView}
                isAdmin={isAdmin}
                onNotify={notify}
              />
            )}

            {activeNav === 'admin' && (
              <AdminConsoleView
                activeTab={adminTab}
                onSelectTab={setAdminTab}
                isAdmin={isAdmin}
                needsAdminSetup={data.needsAdminSetup}
                currentUserId={currentUser.id}
                settings={settings}
                campaignsCount={data.campaigns.length}
                paymentsCount={data.payments.length}
                appointmentsCount={data.appointments.length}
                language={language}
                onOpenAuth={() => setActiveNav('profile')}
                onAddCampaign={() => setCampaignModal({ open: true, item: null })}
                onAddPayment={() => setPaymentModal({ open: true, item: null })}
                onAddAppointment={() => setAppointmentModal({ open: true, item: null })}
                onAddUser={() => setUserModalOpen(true)}
                onSettingsUpdated={handleSettingsUpdated}
                onRefreshTrigger={adminRefreshTick}
                onNotify={notify}
              />
            )}

            {activeNav === 'profile' && (
              <ProfileView
                currentUser={currentUser}
                needsAdminSetup={data.needsAdminSetup}
                settings={settings}
                language={language}
                onChangeLanguage={setLanguage}
                theme={theme}
                onChangeTheme={setTheme}
                currencyView={currencyView}
                onChangeCurrencyView={setCurrencyView}
                onOpenAuth={handleSignOut}
                onSignOut={handleSignOut}
                onOpenAdminTab={openAdminTab}
                onUserUpdated={handleUserUpdated}
                onNotify={notify}
              />
            )}
          </>
        )}
      </AppShell>

      <CampaignFormModal
        open={campaignModal.open}
        initial={campaignModal.item}
        defaultBudgetCapUsd={settings.defaultBudgetCapUsd}
        teamLeaders={data?.teamLeaders || []}
        language={language}
        onClose={() => setCampaignModal({ open: false, item: null })}
        onSave={saveCampaign}
      />

      <PaymentFormModal
        open={paymentModal.open}
        initial={paymentModal.item}
        campaigns={data?.campaigns || []}
        defaultRate={settings.usdToBdtRate}
        language={language}
        onClose={() => setPaymentModal({ open: false, item: null })}
        onSave={savePayment}
      />

      <AppointmentFormModal
        open={appointmentModal.open}
        initial={appointmentModal.item}
        language={language}
        onClose={() => setAppointmentModal({ open: false, item: null })}
        onSave={saveAppointment}
      />

      <TeamLeaderFormModal
        open={teamLeaderModal.open}
        initial={teamLeaderModal.item}
        language={language}
        onClose={() => setTeamLeaderModal({ open: false, item: null })}
        onSave={saveTeamLeader}
      />

      <UserFormModal
        open={userModalOpen}
        language={language}
        onClose={() => setUserModalOpen(false)}
        onCreate={createUser}
      />

      <ReceiptLightbox
        url={receiptPreview?.url || null}
        title={receiptPreview?.title}
        closeLabel={t.common.close}
        downloadLabel={t.payments.downloadReceipt}
        onClose={() => setReceiptPreview(null)}
      />

      <ConfirmDeleteModal
        open={deleteTarget !== null}
        title={t.common.confirmDeleteTitle}
        message={t.common.confirmDeleteMsg}
        language={language}
        label={
          deleteTarget?.kind === 'campaign'
            ? `${deleteTarget.item.code} — ${language === 'bn' ? deleteTarget.item.nameBn : deleteTarget.item.name}`
            : deleteTarget?.kind === 'payment'
            ? `${deleteTarget.item.invoiceNo} — ${deleteTarget.item.description}`
            : deleteTarget?.kind === 'team_leader'
            ? language === 'bn' && deleteTarget.item.nameBn
              ? deleteTarget.item.nameBn
              : deleteTarget.item.name
            : deleteTarget
            ? language === 'bn'
              ? deleteTarget.item.titleBn
              : deleteTarget.item.title
            : ''
        }
        onClose={() => setDeleteTarget(null)}
        onConfirm={executeDelete}
      />

      <BoostDoneNotifyModal
        campaign={notifyCampaign}
        settings={settings}
        language={language}
        onClose={() => setNotifyCampaign(null)}
        onLogChannel={logBoostDoneNotifyChannel}
        onNotifyToast={notify}
      />

      <OfflineBanner language={language} />

      <ToastStack
        toasts={toasts}
        onDismiss={(id) => setToasts((prev) => prev.filter((item) => item.id !== id))}
      />
    </>
  );
}
