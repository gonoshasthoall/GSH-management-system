import React, { useState } from 'react';
import {
  Home,
  Megaphone,
  Wallet,
  CalendarDays,
  UserCircle2,
  Menu,
  X,
  Bell,
  Sun,
  Moon,
  ShieldCheck,
  Users,
  SlidersHorizontal,
  ClipboardList,
  FileDown,
  LogIn,
  LogOut,
  AlertTriangle,
  Info,
  CheckCircle2,
  ChevronRight,
  Calculator,
  ClipboardCheck,
  UserCheck,
  BarChart3,
  UploadCloud,
  Zap,
  Receipt,
  PieChart,
  Layers,
  UserPlus,
  MessageSquare,
  PhoneCall,
} from 'lucide-react';
import type {
  AdminTab,
  CurrencyView,
  Language,
  ManagedUser,
  NavSection,
  NotificationItem,
  ThemeMode,
} from '../types/gsh';
import { getCopy } from '../lib/i18n';
import { formatDateTime, toLocaleDigits } from '../lib/format';
import { safeInternalUploadUrl } from '../lib/imageUpload';
import { GshLogo } from './GshLogo';
import { PWAInstallButton } from './PWAInstallButton';

interface AppShellProps {
  activeNav: NavSection;
  onSelectNav: (nav: NavSection) => void;
  onOpenAdminTab: (tab: AdminTab) => void;
  language: Language;
  onToggleLanguage: () => void;
  currencyView: CurrencyView;
  onChangeCurrencyView: (mode: CurrencyView) => void;
  theme: ThemeMode;
  onToggleTheme: () => void;
  currentUser: ManagedUser | null;
  needsAdminSetup: boolean;
  onOpenAuth: () => void;
  onSignOut: () => void;
  notifications: NotificationItem[];
  onMarkNotificationsRead: () => void;
  onNotify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
  children: React.ReactNode;
}

export function AppShell({
  activeNav,
  onSelectNav,
  onOpenAdminTab,
  language,
  onToggleLanguage,
  currencyView,
  onChangeCurrencyView,
  theme,
  onToggleTheme,
  currentUser,
  needsAdminSetup,
  onOpenAuth,
  onSignOut,
  notifications,
  onMarkNotificationsRead,
  onNotify,
  children,
}: AppShellProps) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);

  const t = getCopy(language);
  const isAdmin = currentUser?.role === 'admin';
  const unreadCount = notifications.filter((n) => !n.read).length;

  const bn = language === 'bn';
  const primaryTabs: Array<{ id: NavSection; label: string; shortLabel?: string; Icon: typeof Home }> = [
    { id: 'home', label: t.nav.home, Icon: Home },
    { id: 'campaigns', label: t.nav.campaigns, Icon: Megaphone },
    { id: 'payments', label: t.nav.payments, Icon: Wallet },
    {
      id: 'contact_info',
      label: bn ? 'যোগাযোগ তথ্য' : 'Contact Info',
      shortLabel: bn ? 'যোগাযোগ' : 'Contact',
      Icon: PhoneCall,
    },
    {
      id: 'calculator',
      label: t.nav.calculator,
      shortLabel: bn ? 'ক্যালকুলেটর' : 'Calc',
      Icon: Calculator,
    },
    { id: 'profile', label: t.nav.profile, Icon: UserCircle2 },
  ];

  const toolItems: Array<{ id: NavSection; label: string; Icon: typeof Calculator }> = [
    { id: 'boost_status', label: bn ? 'বুস্ট স্ট্যাটাস' : 'Boost Status', Icon: Zap },
    { id: 'bill_status', label: bn ? 'বিল স্ট্যাটাস' : 'Bill Status', Icon: Receipt },
    { id: 'bill_done_summary', label: bn ? 'বিল ডান সারসংক্ষেপ' : 'Bill Done Summary', Icon: PieChart },
    { id: 'whole_app_sync', label: bn ? 'পুরো অ্যাপ আপডেট (লিংক)' : 'Link Data for Whole App Update', Icon: Layers },
    { id: 'add_member', label: bn ? 'নতুন সদস্য (Add Member)' : 'Add Member', Icon: UserPlus },
    { id: 'appointments', label: t.nav.appointments, Icon: CalendarDays },
    { id: 'sms_leads', label: bn ? 'SMS / লিডস' : 'SMS/Leads', Icon: MessageSquare },
    { id: 'problem_log', label: t.nav.problemLog, Icon: ClipboardCheck },
    { id: 'team_leaders', label: t.nav.teamLeaders, Icon: UserCheck },
    { id: 'reports', label: t.nav.reports, Icon: BarChart3 },
  ];

  const userAvatarSrc = safeInternalUploadUrl(currentUser?.avatarUrl);

  const managementItems: Array<{ tab: AdminTab; label: string; Icon: typeof ShieldCheck }> = [
    { tab: 'overview', label: t.nav.admin, Icon: ShieldCheck },
    { tab: 'users', label: t.nav.users, Icon: Users },
    { tab: 'settings', label: t.nav.settings, Icon: SlidersHorizontal },
    { tab: 'audit', label: t.nav.audit, Icon: ClipboardList },
    { tab: 'reports', label: t.nav.exportReports, Icon: FileDown },
  ];

  const currentLabel =
    activeNav === 'admin'
      ? t.nav.admin
      : toolItems.find((item) => item.id === activeNav)?.label ||
        primaryTabs.find((item) => item.id === activeNav)?.label ||
        t.nav.home;

  const handleNavClick = (nav: NavSection) => {
    onSelectNav(nav);
    setDrawerOpen(false);
  };

  const handleAdminLink = (tab: AdminTab) => {
    onOpenAdminTab(tab);
    setDrawerOpen(false);
  };

  return (
    <div className="min-h-screen flex bg-[#F5F7F6] dark:bg-[#0B1411] text-[#172B24] dark:text-[#EDF3F0] transition-colors duration-200">
      {/* Desktop Structured Sidebar */}
      <aside className="no-print hidden lg:flex lg:w-[264px] lg:flex-col lg:fixed lg:inset-y-0 lg:left-0 bg-white dark:bg-[#121E19] border-r border-[#172B24]/8 dark:border-[#23372F] z-30">
        <div className="flex items-center gap-3 px-5 h-[72px] border-b border-[#172B24]/7 dark:border-[#23372F]">
          <GshLogo size="md" />
          <div className="min-w-0">
            <div className="text-[15px] font-semibold tracking-tight text-[#103D2B] dark:text-white truncate">
              {t.brandName}
            </div>
            <div className="text-[11px] text-[#5B6F67] dark:text-[#9EB3AA] truncate">
              {t.brandShort}
            </div>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto gsh-scroll px-3 py-4 space-y-6">
          <nav className="space-y-1" aria-label={t.nav.home}>
            {primaryTabs.map(({ id, label, Icon }) => {
              const active = activeNav === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => handleNavClick(id)}
                  className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-[#103D2B] text-white dark:bg-[#16804A] dark:text-white shadow-xs'
                      : 'text-[#395047] dark:text-[#B6C7BF] hover:bg-[#103D2B]/6 dark:hover:bg-[#1B2B24]'
                  }`}
                >
                  <Icon className="h-[18px] w-[18px] shrink-0" strokeWidth={active ? 2.1 : 1.75} />
                  <span className="truncate">{label}</span>
                </button>
              );
            })}
          </nav>

          <div>
            <div className="px-3.5 mb-2 text-[11px] font-semibold text-[#647870] dark:text-[#7E968C]">
              {t.nav.management}
            </div>
            <nav className="space-y-1" aria-label={t.nav.management}>
              {toolItems.map(({ id, label, Icon }) => {
                const active = activeNav === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => handleNavClick(id)}
                    className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                      active
                        ? 'bg-[#103D2B] text-white dark:bg-[#16804A] dark:text-white shadow-xs'
                        : 'text-[#395047] dark:text-[#B6C7BF] hover:bg-[#103D2B]/6 dark:hover:bg-[#1B2B24]'
                    }`}
                  >
                    <Icon className="h-[17px] w-[17px] shrink-0" strokeWidth={active ? 2.1 : 1.75} />
                    <span className="truncate">{label}</span>
                  </button>
                );
              })}
            </nav>
          </div>

          <div>
            <div className="px-3.5 mb-2 text-[11px] font-semibold text-[#647870] dark:text-[#7E968C]">
              {t.nav.adminSection}
            </div>
            <nav className="space-y-1" aria-label={t.nav.adminSection}>
              {managementItems.map(({ tab, label, Icon }) => {
                const isSelected = activeNav === 'admin' && tab === 'overview';
                return (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => handleAdminLink(tab)}
                    className={`w-full flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                      isSelected
                        ? 'bg-[#103D2B]/10 text-[#103D2B] dark:bg-[#16804A]/20 dark:text-emerald-300'
                        : 'text-[#395047] dark:text-[#B6C7BF] hover:bg-[#103D2B]/6 dark:hover:bg-[#1B2B24]'
                    }`}
                  >
                    <span className="flex items-center gap-3 min-w-0">
                      <Icon className="h-[17px] w-[17px] shrink-0" strokeWidth={1.75} />
                      <span className="truncate">{label}</span>
                    </span>
                    {!isAdmin && (
                      <span className="text-[11px] text-[#7D8F88] dark:text-[#6E857B]">
                        {t.nav.adminTag}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
          </div>
        </div>

        {/* Sidebar Account Footer */}
        <div className="p-3.5 border-t border-[#172B24]/7 dark:border-[#23372F]">
          <div className="rounded-2xl bg-[#F5F7F6] dark:bg-[#1B2B24] p-3">
            <div className="flex items-center gap-2.5">
              {userAvatarSrc ? (
                <img
                  src={userAvatarSrc}
                  alt={currentUser?.name || 'User'}
                  className="h-9 w-9 rounded-xl object-cover shrink-0 border border-[#16804A]/25"
                />
              ) : (
                <div
                  className={`h-9 w-9 rounded-xl flex items-center justify-center text-xs font-semibold shrink-0 ${
                    isAdmin
                      ? 'bg-[#103D2B] text-white dark:bg-[#16804A]'
                      : 'bg-[#172B24]/10 text-[#172B24] dark:bg-white/10 dark:text-[#EDF3F0]'
                  }`}
                >
                  {currentUser ? currentUser.name.slice(0, 2).toUpperCase() : language === 'bn' ? 'দ' : 'VW'}
                </div>
              )}
              <div className="min-w-0 flex-1">
                <div className="text-xs font-semibold truncate">
                  {currentUser ? currentUser.name : t.role.viewer}
                </div>
                <div className="text-[11px] text-[#5B6F67] dark:text-[#9EB3AA] truncate">
                  {isAdmin ? t.role.admin : currentUser ? currentUser.email : t.role.readOnlySub}
                </div>
              </div>
            </div>
            <div className="mt-2.5">
              {currentUser ? (
                <button
                  type="button"
                  onClick={onSignOut}
                  className="w-full flex items-center justify-center gap-2 h-9 rounded-xl text-xs font-medium text-[#D92332] hover:bg-[#D92332]/8 dark:text-rose-300 dark:hover:bg-rose-500/15 transition-colors cursor-pointer"
                >
                  <LogOut className="h-3.5 w-3.5" strokeWidth={1.85} />
                  {t.role.signOut}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onOpenAuth}
                  className="w-full flex items-center justify-center gap-2 h-9 rounded-xl text-xs font-semibold bg-[#103D2B] text-white hover:bg-[#0B2A1E] dark:bg-[#16804A] dark:hover:bg-[#1F9A5B] transition-colors cursor-pointer"
                >
                  <LogIn className="h-3.5 w-3.5" strokeWidth={1.85} />
                  {needsAdminSetup ? t.role.setupAdmin : t.role.signIn}
                </button>
              )}
            </div>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 lg:pl-[264px]">
        {/* Sticky Top Bar */}
        <header className="no-print sticky top-0 z-20 h-14 lg:h-[72px] bg-white/92 dark:bg-[#121E19]/92 backdrop-blur-md border-b border-[#172B24]/8 dark:border-[#23372F] px-3 sm:px-6 lg:px-8 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label={t.nav.openMenu}
              className="lg:hidden min-h-[44px] min-w-[44px] -ml-1.5 flex items-center justify-center rounded-xl text-[#172B24] dark:text-[#EDF3F0] hover:bg-[#103D2B]/6 dark:hover:bg-white/8 cursor-pointer"
            >
              <Menu className="h-5 w-5" strokeWidth={1.9} />
            </button>

            <div className="lg:hidden flex items-center gap-2 min-w-0">
              <GshLogo size="sm" />
              <span className="text-[15px] font-semibold tracking-tight text-[#103D2B] dark:text-white truncate">
                {currentLabel}
              </span>
            </div>

            <div className="hidden lg:flex items-center gap-2 min-w-0">
              <span className="text-sm text-[#5B6F67] dark:text-[#9EB3AA] whitespace-nowrap">
                {t.brandName}
              </span>
              <span className="text-[#9AB0A7]" aria-hidden="true">/</span>
              <h1 className="text-[15px] font-semibold text-[#172B24] dark:text-white truncate">
                {currentLabel}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <PWAInstallButton
              language={language}
              variant="header"
              onCopied={(msg) => onNotify(msg, 'success')}
            />

            {/* Currency Toggle (Taka Default / Dollar) */}
            <div
              role="group"
              aria-label={t.profile.currencyView}
              className="inline-flex items-center p-0.5 rounded-xl border border-[#172B24]/12 dark:border-[#2B4339] bg-[#F5F7F6] dark:bg-[#1B2B24] h-[40px]"
            >
              <button
                type="button"
                onClick={() => onChangeCurrencyView('bdt')}
                aria-pressed={currencyView !== 'usd'}
                title="৳ BDT"
                className={`h-[32px] min-w-[32px] px-2 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                  currencyView !== 'usd'
                    ? 'bg-[#103D2B] text-white dark:bg-[#16804A] shadow-xs'
                    : 'text-[#5B6F67] dark:text-[#9EB3AA] hover:text-[#172B24] dark:hover:text-white'
                }`}
              >
                ৳
              </button>
              <button
                type="button"
                onClick={() => onChangeCurrencyView('usd')}
                aria-pressed={currencyView === 'usd'}
                title="$ USD"
                className={`h-[32px] min-w-[32px] px-2 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                  currencyView === 'usd'
                    ? 'bg-[#103D2B] text-white dark:bg-[#16804A] shadow-xs'
                    : 'text-[#5B6F67] dark:text-[#9EB3AA] hover:text-[#172B24] dark:hover:text-white'
                }`}
              >
                $
              </button>
            </div>

            {/* Language Switcher */}
            <button
              type="button"
              onClick={onToggleLanguage}
              aria-label={t.profile.language}
              className="min-h-[40px] px-3 rounded-xl border border-[#172B24]/12 dark:border-[#2B4339] text-xs font-semibold text-[#172B24] dark:text-[#EDF3F0] hover:bg-[#103D2B]/5 dark:hover:bg-[#1B2B24] transition-colors cursor-pointer whitespace-nowrap"
            >
              {language === 'en' ? 'বাংলা' : 'EN'}
            </button>

            {/* Theme Toggle */}
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={t.profile.theme}
              className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl border border-[#172B24]/12 dark:border-[#2B4339] text-[#172B24] dark:text-[#EDF3F0] hover:bg-[#103D2B]/5 dark:hover:bg-[#1B2B24] transition-colors cursor-pointer"
            >
              {theme === 'light' ? (
                <Moon className="h-[17px] w-[17px]" strokeWidth={1.85} />
              ) : (
                <Sun className="h-[17px] w-[17px]" strokeWidth={1.85} />
              )}
            </button>

            {/* Notifications */}
            <button
              type="button"
              onClick={() => setNotifOpen(true)}
              aria-label={t.nav.notifications}
              className="relative min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl border border-[#172B24]/12 dark:border-[#2B4339] text-[#172B24] dark:text-[#EDF3F0] hover:bg-[#103D2B]/5 dark:hover:bg-[#1B2B24] transition-colors cursor-pointer"
            >
              <Bell className="h-[17px] w-[17px]" strokeWidth={1.85} />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -right-1 h-4.5 min-w-[18px] px-1 rounded-full bg-[#D92332] text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                  {toLocaleDigits(unreadCount, language)}
                </span>
              )}
            </button>

            {/* Compact Desktop Role Button / Profile Avatar */}
            {currentUser ? (
              <button
                type="button"
                onClick={() => handleNavClick('profile')}
                aria-label={t.nav.profile}
                className="hidden sm:inline-flex items-center gap-2 h-[40px] pl-1 pr-3 rounded-xl border border-[#172B24]/12 dark:border-[#2B4339] hover:bg-[#103D2B]/5 dark:hover:bg-[#1B2B24] transition-colors cursor-pointer"
              >
                {userAvatarSrc ? (
                  <img
                    src={userAvatarSrc}
                    alt={currentUser.name}
                    className="h-7 w-7 rounded-lg object-cover"
                  />
                ) : (
                  <span className="h-7 w-7 rounded-lg bg-[#103D2B] text-white dark:bg-[#16804A] flex items-center justify-center text-[10px] font-bold">
                    {currentUser.name.slice(0, 2).toUpperCase()}
                  </span>
                )}
                <span className="text-xs font-semibold max-w-[110px] truncate">{currentUser.name}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onOpenAuth}
                className="hidden sm:inline-flex items-center gap-1.5 min-h-[40px] px-4 rounded-xl bg-[#103D2B] text-white hover:bg-[#0B2A1E] dark:bg-[#16804A] dark:hover:bg-[#1F9A5B] text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
              >
                <ShieldCheck className="h-3.5 w-3.5" strokeWidth={2} />
                {needsAdminSetup ? t.role.setupAdmin : t.role.signIn}
              </button>
            )}
          </div>
        </header>

        <main className="flex-1 w-full max-w-[1380px] mx-auto px-4 sm:px-6 lg:px-8 pt-5 pb-24 lg:pb-10">
          {children}
        </main>
      </div>

      {/* Android / Mobile Bottom Navigation Bar */}
      <nav
        aria-label={t.nav.home}
        className="no-print lg:hidden fixed bottom-0 left-0 right-0 z-30 bg-white/95 dark:bg-[#121E19]/95 backdrop-blur-md border-t border-[#172B24]/10 dark:border-[#23372F] pb-safe"
      >
        <div className="grid grid-cols-6 h-16 items-center px-0.5">
          {primaryTabs.map(({ id, label, shortLabel, Icon }) => {
            const active = activeNav === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => handleNavClick(id)}
                className={`flex flex-col items-center justify-center gap-0.5 min-h-[48px] rounded-xl transition-colors cursor-pointer ${
                  active
                    ? 'text-[#103D2B] dark:text-emerald-400'
                    : 'text-[#5B6F67] dark:text-[#8DA39A]'
                }`}
              >
                <span
                  className={`flex items-center justify-center h-7 w-10 rounded-full transition-colors ${
                    active ? 'bg-[#103D2B]/12 dark:bg-[#16804A]/25' : ''
                  }`}
                >
                  <Icon className="h-[18px] w-[18px]" strokeWidth={active ? 2.2 : 1.75} />
                </span>
                <span className={`text-[9.5px] leading-none truncate max-w-[58px] ${active ? 'font-semibold' : 'font-medium'}`}>
                  {shortLabel || label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Mobile Structured Navigation Drawer */}
      {drawerOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-black/45 backdrop-blur-[2px]"
            onClick={() => setDrawerOpen(false)}
          />
          <div className="gsh-drawer-left relative w-[300px] max-w-[85vw] bg-white dark:bg-[#121E19] h-full flex flex-col shadow-2xl">
            <div className="flex items-center justify-between px-5 py-4 border-b border-[#172B24]/8 dark:border-[#23372F]">
              <div className="flex items-center gap-3 min-w-0">
                <GshLogo size="md" />
                <div className="min-w-0">
                  <div className="text-[15px] font-semibold text-[#103D2B] dark:text-white truncate">
                    {t.brandName}
                  </div>
                  <div className="text-[11px] text-[#5B6F67] dark:text-[#9EB3AA] truncate">
                    {isAdmin ? t.role.admin : t.role.viewer}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label={t.nav.closeMenu}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl hover:bg-[#103D2B]/6 dark:hover:bg-white/8 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
              <div>
                <div className="px-3 mb-2 text-[11px] font-semibold text-[#647870] dark:text-[#7E968C]">
                  {t.nav.management}
                </div>
                <div className="space-y-1">
                  {toolItems.map(({ id, label, Icon }) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => handleNavClick(id)}
                      className={`w-full flex items-center justify-between gap-3 px-3.5 min-h-[46px] rounded-xl text-sm font-medium transition-colors cursor-pointer ${
                        activeNav === id
                          ? 'bg-[#103D2B]/10 text-[#103D2B] dark:bg-[#16804A]/20 dark:text-emerald-300'
                          : 'text-[#172B24] dark:text-[#EDF3F0] hover:bg-[#103D2B]/6 dark:hover:bg-[#1B2B24]'
                      }`}
                    >
                      <span className="flex items-center gap-3">
                        <Icon className="h-[18px] w-[18px] text-[#103D2B] dark:text-emerald-400" strokeWidth={1.8} />
                        {label}
                      </span>
                      <ChevronRight className="h-4 w-4 text-[#8A9E96]" />
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="px-3 mb-2 text-[11px] font-semibold text-[#647870] dark:text-[#7E968C]">
                  {t.nav.adminSection}
                </div>
                <div className="space-y-1">
                  {managementItems.map(({ tab, label, Icon }) => (
                    <button
                      key={tab}
                      type="button"
                      onClick={() => handleAdminLink(tab)}
                      className="w-full flex items-center justify-between gap-3 px-3.5 min-h-[46px] rounded-xl text-sm font-medium text-[#172B24] dark:text-[#EDF3F0] hover:bg-[#103D2B]/6 dark:hover:bg-[#1B2B24] transition-colors cursor-pointer"
                    >
                      <span className="flex items-center gap-3">
                        <Icon className="h-[18px] w-[18px] text-[#103D2B] dark:text-emerald-400" strokeWidth={1.8} />
                        {label}
                      </span>
                      <ChevronRight className="h-4 w-4 text-[#8A9E96]" />
                    </button>
                  ))}
                </div>
              </div>

              <div className="border-t border-[#172B24]/8 dark:border-[#23372F] pt-4 px-3 space-y-2">
                <div className="text-[11px] font-semibold text-[#647870] dark:text-[#7E968C]">
                  {t.profile.preferencesSection}
                </div>
                <PWAInstallButton
                  language={language}
                  variant="drawer"
                  onCopied={(msg) => onNotify(msg, 'success')}
                />
                <div className="flex items-center justify-between h-11 px-3 rounded-xl bg-[#F5F7F6] dark:bg-[#1B2B24] text-sm font-medium">
                  <span>{t.profile.currencyView}</span>
                  <div className="inline-flex items-center p-0.5 rounded-lg bg-white dark:bg-[#121E19] border border-[#172B24]/10 dark:border-[#2B4339]">
                    <button
                      type="button"
                      onClick={() => onChangeCurrencyView('bdt')}
                      className={`h-7 px-2.5 rounded-md text-xs font-bold cursor-pointer ${
                        currencyView !== 'usd'
                          ? 'bg-[#103D2B] text-white dark:bg-[#16804A]'
                          : 'text-[#5B6F67] dark:text-[#9EB3AA]'
                      }`}
                    >
                      ৳
                    </button>
                    <button
                      type="button"
                      onClick={() => onChangeCurrencyView('usd')}
                      className={`h-7 px-2.5 rounded-md text-xs font-bold cursor-pointer ${
                        currencyView === 'usd'
                          ? 'bg-[#103D2B] text-white dark:bg-[#16804A]'
                          : 'text-[#5B6F67] dark:text-[#9EB3AA]'
                      }`}
                    >
                      $
                    </button>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onToggleLanguage}
                  className="w-full flex items-center justify-between h-11 px-3 rounded-xl bg-[#F5F7F6] dark:bg-[#1B2B24] text-sm font-medium cursor-pointer"
                >
                  <span>{t.profile.language}</span>
                  <span className="text-[#16804A] dark:text-emerald-400 font-semibold">
                    {language === 'en' ? 'English' : 'বাংলা'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={onToggleTheme}
                  className="w-full flex items-center justify-between h-11 px-3 rounded-xl bg-[#F5F7F6] dark:bg-[#1B2B24] text-sm font-medium cursor-pointer"
                >
                  <span>{t.profile.theme}</span>
                  <span className="text-[#16804A] dark:text-emerald-400 font-semibold">
                    {theme === 'light' ? t.profile.light : t.profile.dark}
                  </span>
                </button>
              </div>
            </div>

            <div className="p-4 border-t border-[#172B24]/8 dark:border-[#23372F]">
              {currentUser ? (
                <button
                  type="button"
                  onClick={() => {
                    onSignOut();
                    setDrawerOpen(false);
                  }}
                  className="w-full h-11 rounded-xl border border-[#D92332]/25 text-[#D92332] dark:text-rose-300 text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer"
                >
                  <LogOut className="h-4 w-4" />
                  {t.role.signOut}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setDrawerOpen(false);
                    onOpenAuth();
                  }}
                  className="w-full h-11 rounded-xl bg-[#103D2B] text-white dark:bg-[#16804A] text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer"
                >
                  <LogIn className="h-4 w-4" />
                  {needsAdminSetup ? t.role.setupAdmin : t.role.signIn}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Notifications Slide-Over */}
      {notifOpen && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div
            className="fixed inset-0 bg-black/40 backdrop-blur-[2px]"
            onClick={() => setNotifOpen(false)}
          />
          <div className="gsh-drawer-right relative w-full max-w-md bg-white dark:bg-[#121E19] h-full flex flex-col shadow-2xl">
            <div className="flex items-center justify-between px-5 py-4 border-b border-[#172B24]/8 dark:border-[#23372F]">
              <h2 className="text-base font-semibold">{t.nav.notifications}</h2>
              <div className="flex items-center gap-2">
                {unreadCount > 0 && (
                  <button
                    type="button"
                    onClick={onMarkNotificationsRead}
                    className="text-xs font-medium text-[#16804A] dark:text-emerald-400 hover:underline cursor-pointer"
                  >
                    {t.nav.markAllRead}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setNotifOpen(false)}
                  aria-label={t.nav.closeNotif}
                  className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl hover:bg-[#103D2B]/6 dark:hover:bg-white/8 cursor-pointer"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>
            <div className="flex-1 overflow-y-auto divide-y divide-[#172B24]/7 dark:divide-[#23372F]">
              {notifications.map((n) => {
                const Icon =
                  n.severity === 'warning' || n.severity === 'danger'
                    ? AlertTriangle
                    : n.severity === 'success'
                    ? CheckCircle2
                    : Info;
                const tone =
                  n.severity === 'danger'
                    ? 'text-[#D92332]'
                    : n.severity === 'warning'
                    ? 'text-[#D99A22]'
                    : n.severity === 'success'
                    ? 'text-[#16804A]'
                    : 'text-[#103D2B] dark:text-emerald-300';
                return (
                  <button
                    key={n.id}
                    type="button"
                    onClick={() => {
                      onSelectNav(n.targetTab);
                      setNotifOpen(false);
                    }}
                    className={`w-full text-left px-5 py-4 flex gap-3 hover:bg-[#F5F7F6] dark:hover:bg-[#1B2B24] transition-colors cursor-pointer ${
                      !n.read ? 'bg-[#16804A]/[0.04] dark:bg-[#16804A]/10' : ''
                    }`}
                  >
                    <Icon className={`h-5 w-5 shrink-0 mt-0.5 ${tone}`} strokeWidth={1.85} />
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-semibold">
                        {language === 'bn' ? n.titleBn : n.title}
                      </div>
                      <p className="mt-1 text-xs text-[#52655E] dark:text-[#9EB3AA] leading-relaxed">
                        {language === 'bn' ? n.bodyBn : n.body}
                      </p>
                      <div className="mt-1.5 text-[11px] text-[#788C84] dark:text-[#7E968C] tabular-nums">
                        {formatDateTime(n.timestamp, language)}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
