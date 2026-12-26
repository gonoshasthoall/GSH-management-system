import React, { useState } from 'react';
import {
  ShieldCheck,
  LogIn,
  LogOut,
  Building2,
  Sun,
  Moon,
  Globe,
  KeyRound,
  ChevronRight,
  Eye,
  EyeOff,
  Camera,
  Image as ImageIcon,
  Trash2,
  UserCog,
} from 'lucide-react';
import type {
  AdminTab,
  CurrencyView,
  FinancialSettings,
  Language,
  ManagedUser,
  ThemeMode,
} from '../types/gsh';
import { getCopy } from '../lib/i18n';
import { toLocaleDigits } from '../lib/format';
import { apiRequest } from '../lib/api';
import { compressImageFile, safeInternalUploadUrl } from '../lib/imageUpload';
import { GshLogo } from './GshLogo';
import { PWAInstallButton } from './PWAInstallButton';

interface ProfileViewProps {
  currentUser: ManagedUser | null;
  needsAdminSetup: boolean;
  settings: FinancialSettings;
  language: Language;
  onChangeLanguage: (lang: Language) => void;
  theme: ThemeMode;
  onChangeTheme: (theme: ThemeMode) => void;
  currencyView: CurrencyView;
  onChangeCurrencyView: (mode: CurrencyView) => void;
  onOpenAuth: () => void;
  onSignOut: () => void;
  onOpenAdminTab: (tab: AdminTab) => void;
  onUserUpdated: (user: ManagedUser) => void;
  onNotify: (text: string, tone?: 'success' | 'error' | 'info') => void;
}

export function ProfileView({
  currentUser,
  needsAdminSetup,
  settings,
  language,
  onChangeLanguage,
  theme,
  onChangeTheme,
  currencyView,
  onChangeCurrencyView,
  onOpenAuth,
  onSignOut,
  onOpenAdminTab,
  onUserUpdated,
  onNotify,
}: ProfileViewProps) {
  const t = getCopy(language);
  const isAdmin = currentUser?.role === 'admin';
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [showCurrentPw, setShowCurrentPw] = useState(false);
  const [showNewPw, setShowNewPw] = useState(false);
  const [updatingPw, setUpdatingPw] = useState(false);

  const [displayName, setDisplayName] = useState(currentUser?.name || '');
  const [phone, setPhone] = useState(currentUser?.phone || '');
  const [facebookId, setFacebookId] = useState(currentUser?.facebookId || '');
  const [avatarDraft, setAvatarDraft] = useState<string | null>(null);
  const [removeAvatar, setRemoveAvatar] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);

  React.useEffect(() => {
    setDisplayName(currentUser?.name || '');
    setPhone(currentUser?.phone || '');
    setFacebookId(currentUser?.facebookId || '');
    setAvatarDraft(null);
    setRemoveAvatar(false);
  }, [currentUser?.id, currentUser?.name, currentUser?.phone, currentUser?.facebookId, currentUser?.avatarUrl]);

  const currentAvatarSrc = removeAvatar
    ? null
    : avatarDraft || safeInternalUploadUrl(currentUser?.avatarUrl);

  const handleAvatarSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const compressed = await compressImageFile(file, 400, 0.82);
      setAvatarDraft(compressed);
      setRemoveAvatar(false);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : t.app.unableToLoad, 'error');
    }
  };

  const handleProfileSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser || !displayName.trim()) return;
    setSavingProfile(true);
    try {
      const payload: {
        name: string;
        phone?: string;
        facebookId?: string;
        avatarDataUrl?: string;
        avatarUrl?: string;
      } = {
        name: displayName.trim(),
        phone: phone.trim(),
        facebookId: facebookId.trim(),
      };
      if (avatarDraft) payload.avatarDataUrl = avatarDraft;
      else if (removeAvatar) payload.avatarUrl = '';
      const res = await apiRequest<{ user: ManagedUser }>('/api/auth/profile', {
        method: 'PUT',
        body: JSON.stringify(payload),
      });
      onUserUpdated(res.user);
      setAvatarDraft(null);
      setRemoveAvatar(false);
      onNotify(t.profile.profileUpdated, 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : t.app.unableToLoad, 'error');
    } finally {
      setSavingProfile(false);
    }
  };

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setUpdatingPw(true);
    try {
      await apiRequest('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      setCurrentPassword('');
      setNewPassword('');
      onNotify(t.toasts.passwordUpdated, 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : t.app.unableToLoad, 'error');
    } finally {
      setUpdatingPw(false);
    }
  };

  return (
    <div className="gsh-page-enter space-y-6 max-w-4xl">
      <div>
        <h2 className="text-2xl font-semibold tracking-tight">{t.profile.title}</h2>
        <p className="mt-1 text-sm text-[#5B6F67] dark:text-[#9EB3AA]">{t.profile.subtitle}</p>
      </div>

      {/* Android / PWA App Install Card */}
      <PWAInstallButton
        language={language}
        variant="card"
        onCopied={(msg) => onNotify(msg, 'success')}
      />

      {/* Account Card */}
      <section className="rounded-3xl bg-white dark:bg-[#121E19] border border-[#172B24]/8 dark:border-[#23372F] p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0">
            {currentAvatarSrc ? (
              <img
                src={currentAvatarSrc}
                alt={currentUser?.name || 'Profile'}
                className="h-14 w-14 rounded-2xl object-cover border border-[#172B24]/12 shrink-0"
              />
            ) : (
              <GshLogo size="lg" />
            )}
            <div className="min-w-0">
              <h3 className="text-lg font-semibold truncate">
                {currentUser ? currentUser.name : t.profile.viewerCardTitle}
              </h3>
              <p className="text-sm text-[#5B6F67] dark:text-[#9EB3AA] mt-0.5 leading-relaxed">
                {currentUser
                  ? `${currentUser.email} · ${isAdmin ? t.role.admin : t.role.viewer}`
                  : t.profile.viewerCardDesc}
              </p>
            </div>
          </div>

          {currentUser ? (
            <button
              type="button"
              onClick={onSignOut}
              className="inline-flex items-center justify-center gap-2 h-11 px-5 rounded-xl border border-[#D92332]/25 text-[#D92332] dark:text-rose-300 text-sm font-semibold shrink-0 cursor-pointer"
            >
              <LogOut className="h-4 w-4" />
              {t.role.signOut}
            </button>
          ) : (
            <button
              type="button"
              onClick={onOpenAuth}
              className="inline-flex items-center justify-center gap-2 h-11 px-5 rounded-xl bg-[#103D2B] text-white hover:bg-[#0B2A1E] dark:bg-[#16804A] text-sm font-semibold shrink-0 cursor-pointer"
            >
              <LogIn className="h-4 w-4" />
              {needsAdminSetup ? t.role.setupAdmin : t.role.signIn}
            </button>
          )}
        </div>

        {isAdmin && (
          <div className="mt-5 pt-5 border-t border-[#172B24]/7 dark:border-[#23372F] flex flex-wrap gap-2.5">
            {(
              [
                ['overview', t.nav.admin],
                ['users', t.nav.users],
                ['settings', t.nav.settings],
                ['audit', t.nav.audit],
                ['reports', t.nav.exportReports],
              ] as const
            ).map(([tab, label]) => (
              <button
                key={tab}
                type="button"
                onClick={() => onOpenAdminTab(tab)}
                className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl bg-[#F5F7F6] dark:bg-[#1B2B24] text-xs font-semibold hover:bg-[#103D2B]/8 transition-colors cursor-pointer"
              >
                <ShieldCheck className="h-3.5 w-3.5 text-[#16804A]" />
                {label}
                <ChevronRight className="h-3.5 w-3.5 text-[#8A9E96]" />
              </button>
            ))}
          </div>
        )}
      </section>

      {/* Edit Profile (Name & Photo) */}
      {currentUser && (
        <form
          onSubmit={handleProfileSave}
          className="rounded-3xl bg-white dark:bg-[#121E19] border border-[#172B24]/8 dark:border-[#23372F] p-6 space-y-5"
        >
          <div className="flex items-center gap-2.5">
            <UserCog className="h-5 w-5 text-[#16804A]" strokeWidth={1.8} />
            <h3 className="text-base font-semibold">{t.profile.editProfileTitle}</h3>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center gap-5">
            <div className="flex items-center gap-4 shrink-0">
              {currentAvatarSrc ? (
                <img
                  src={currentAvatarSrc}
                  alt={displayName || currentUser.name}
                  className="h-20 w-20 rounded-2xl object-cover border-2 border-[#16804A]/30"
                />
              ) : (
                <div className="h-20 w-20 rounded-2xl bg-[#103D2B] text-white dark:bg-[#16804A] flex items-center justify-center text-xl font-bold">
                  {(displayName || currentUser.name || 'GS').slice(0, 2).toUpperCase()}
                </div>
              )}
              <div className="flex flex-col gap-2">
                <span className="text-xs font-medium text-[#5B6F67] dark:text-[#9EB3AA]">
                  {t.profile.profilePhoto}
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  <label className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl bg-[#103D2B] text-white dark:bg-[#16804A] text-xs font-semibold cursor-pointer">
                    <Camera className="h-3.5 w-3.5" />
                    {t.payments.takePhoto}
                    <input
                      type="file"
                      accept="image/*"
                      capture="user"
                      onChange={handleAvatarSelect}
                      className="sr-only"
                    />
                  </label>
                  <label className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl bg-[#F5F7F6] dark:bg-[#1B2B24] text-xs font-semibold cursor-pointer hover:bg-[#103D2B]/10">
                    <ImageIcon className="h-3.5 w-3.5 text-[#16804A]" />
                    {t.payments.chooseGallery}
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleAvatarSelect}
                      className="sr-only"
                    />
                  </label>
                  {currentAvatarSrc && (
                    <button
                      type="button"
                      onClick={() => {
                        setAvatarDraft(null);
                        setRemoveAvatar(true);
                      }}
                      className="inline-flex items-center gap-1 h-9 px-2.5 rounded-xl text-[#D92332] hover:bg-[#D92332]/10 text-xs font-semibold cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      {t.payments.removeReceipt}
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
            <label className="space-y-1.5 text-xs font-medium sm:col-span-2">
              <span className="text-[#5B6F67] dark:text-[#9EB3AA]">{t.profile.displayName}</span>
              <input
                required
                maxLength={80}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full h-11 px-3.5 rounded-xl bg-[#F5F7F6] dark:bg-[#1B2B24] text-sm outline-none border border-transparent focus:border-[#16804A]"
              />
            </label>
            <label className="space-y-1.5 text-xs font-medium">
              <span className="text-[#5B6F67] dark:text-[#9EB3AA]">{t.teamLeaders.phone}</span>
              <input
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="01XXXXXXXXX"
                className="w-full h-11 px-3.5 rounded-xl bg-[#F5F7F6] dark:bg-[#1B2B24] text-sm tabular-nums outline-none border border-transparent focus:border-[#16804A]"
              />
            </label>
            <label className="space-y-1.5 text-xs font-medium">
              <span className="text-[#5B6F67] dark:text-[#9EB3AA]">{t.teamLeaders.facebookId}</span>
              <input
                value={facebookId}
                onChange={(e) => setFacebookId(e.target.value)}
                placeholder="fb.username"
                className="w-full h-11 px-3.5 rounded-xl bg-[#F5F7F6] dark:bg-[#1B2B24] text-sm outline-none border border-transparent focus:border-[#16804A]"
              />
            </label>
            <div className="flex items-center gap-3 sm:col-span-2">
              <button
                type="submit"
                disabled={savingProfile}
                className="h-11 px-6 rounded-xl bg-[#103D2B] text-white dark:bg-[#16804A] text-xs font-semibold cursor-pointer disabled:opacity-60"
              >
                {savingProfile ? t.common.saving : t.profile.saveProfile}
              </button>
              {currentUser.id === 'env-admin' && (
                <span className="text-[11px] text-[#6B7F77]">{t.profile.envAdminNameHint}</span>
              )}
            </div>
          </div>
        </form>
      )}

      {/* Preferences */}
      <section className="rounded-3xl bg-white dark:bg-[#121E19] border border-[#172B24]/8 dark:border-[#23372F] p-6 space-y-5">
        <h3 className="text-base font-semibold">{t.profile.preferencesSection}</h3>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-1">
          <div className="flex items-center gap-3">
            <Globe className="h-5 w-5 text-[#16804A]" strokeWidth={1.8} />
            <div>
              <div className="text-sm font-medium">{t.profile.language}</div>
              <div className="text-xs text-[#6B7F77] dark:text-[#8DA39A]">{t.profile.languageSub}</div>
            </div>
          </div>
          <div className="inline-flex p-1 rounded-xl bg-[#F5F7F6] dark:bg-[#1B2B24]">
            <button
              type="button"
              onClick={() => onChangeLanguage('en')}
              className={`px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer ${
                language === 'en' ? 'bg-[#103D2B] text-white dark:bg-[#16804A]' : 'text-[#5B6F67] dark:text-[#9EB3AA]'
              }`}
            >
              English
            </button>
            <button
              type="button"
              onClick={() => onChangeLanguage('bn')}
              className={`px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer ${
                language === 'bn' ? 'bg-[#103D2B] text-white dark:bg-[#16804A]' : 'text-[#5B6F67] dark:text-[#9EB3AA]'
              }`}
            >
              বাংলা
            </button>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-4 border-t border-[#172B24]/7 dark:border-[#23372F]">
          <div className="flex items-center gap-3">
            {theme === 'light' ? (
              <Sun className="h-5 w-5 text-[#D99A22]" strokeWidth={1.8} />
            ) : (
              <Moon className="h-5 w-5 text-emerald-300" strokeWidth={1.8} />
            )}
            <div className="text-sm font-medium">{t.profile.theme}</div>
          </div>
          <div className="inline-flex p-1 rounded-xl bg-[#F5F7F6] dark:bg-[#1B2B24]">
            <button
              type="button"
              onClick={() => onChangeTheme('light')}
              className={`px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer ${
                theme === 'light' ? 'bg-[#103D2B] text-white' : 'text-[#5B6F67] dark:text-[#9EB3AA]'
              }`}
            >
              {t.profile.light}
            </button>
            <button
              type="button"
              onClick={() => onChangeTheme('dark')}
              className={`px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer ${
                theme === 'dark' ? 'bg-[#16804A] text-white' : 'text-[#5B6F67] dark:text-[#9EB3AA]'
              }`}
            >
              {t.profile.dark}
            </button>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-4 border-t border-[#172B24]/7 dark:border-[#23372F]">
          <div className="text-sm font-medium">{t.profile.currencyView}</div>
          <div className="inline-flex flex-wrap p-1 rounded-xl bg-[#F5F7F6] dark:bg-[#1B2B24]">
            {(
              [
                ['dual', t.profile.dual],
                ['bdt', t.profile.bdtPrimary],
                ['usd', t.profile.usdPrimary],
              ] as const
            ).map(([mode, label]) => (
              <button
                key={mode}
                type="button"
                onClick={() => onChangeCurrencyView(mode)}
                className={`px-3 py-2 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap ${
                  currencyView === mode
                    ? 'bg-[#103D2B] text-white dark:bg-[#16804A]'
                    : 'text-[#5B6F67] dark:text-[#9EB3AA]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Organization Info */}
      <section className="rounded-3xl bg-white dark:bg-[#121E19] border border-[#172B24]/8 dark:border-[#23372F] p-6">
        <div className="flex items-center gap-2.5 mb-4">
          <Building2 className="h-5 w-5 text-[#103D2B] dark:text-emerald-400" strokeWidth={1.8} />
          <h3 className="text-base font-semibold">{t.profile.organizationSection}</h3>
        </div>
        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
          <div>
            <dt className="text-xs text-[#6B7F77] dark:text-[#8DA39A]">{t.brandShort}</dt>
            <dd className="font-medium mt-0.5">
              {language === 'bn' ? settings.organizationNameBn : settings.organizationName}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-[#6B7F77] dark:text-[#8DA39A]">{t.profile.fiscalYear}</dt>
            <dd className="font-medium mt-0.5 tabular-nums">{toLocaleDigits(settings.fiscalYear, language)}</dd>
          </div>
          <div>
            <dt className="text-xs text-[#6B7F77] dark:text-[#8DA39A]">{t.profile.exchangeRate}</dt>
            <dd className="font-medium mt-0.5 tabular-nums">
              {toLocaleDigits(`1 USD = ৳${settings.usdToBdtRate.toFixed(2)}`, language)}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-[#6B7F77] dark:text-[#8DA39A]">{t.profile.taxId}</dt>
            <dd className="font-mono text-xs mt-1">{settings.taxId}</dd>
          </div>
          <div className="sm:col-span-2">
            <dt className="text-xs text-[#6B7F77] dark:text-[#8DA39A]">{t.profile.headOffice}</dt>
            <dd className="font-medium mt-0.5">{settings.headOffice}</dd>
          </div>
        </dl>
      </section>

      {currentUser && currentUser.id !== 'env-admin' && (
        <form
          onSubmit={handlePasswordChange}
          className="rounded-3xl bg-white dark:bg-[#121E19] border border-[#172B24]/8 dark:border-[#23372F] p-6 space-y-4"
        >
          <div className="flex items-center gap-2.5">
            <KeyRound className="h-5 w-5 text-[#103D2B] dark:text-emerald-400" strokeWidth={1.8} />
            <h3 className="text-base font-semibold">{t.profile.changePassword}</h3>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="relative">
              <input
                type={showCurrentPw ? 'text' : 'password'}
                required
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder={t.profile.currentPassword}
                className="w-full h-11 pl-3.5 pr-11 rounded-xl bg-[#F5F7F6] dark:bg-[#1B2B24] text-sm outline-none border border-transparent focus:border-[#16804A]"
              />
              <button
                type="button"
                onClick={() => setShowCurrentPw((v) => !v)}
                aria-label={showCurrentPw ? t.loginGate.hidePassword : t.loginGate.showPassword}
                className="absolute right-1.5 top-1/2 -translate-y-1/2 h-8 w-8 rounded-lg flex items-center justify-center text-[#5B6F67] dark:text-[#9EB3AA] hover:bg-[#103D2B]/8 cursor-pointer"
              >
                {showCurrentPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            <div className="relative">
              <input
                type={showNewPw ? 'text' : 'password'}
                required
                minLength={8}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder={t.profile.newPassword}
                className="w-full h-11 pl-3.5 pr-11 rounded-xl bg-[#F5F7F6] dark:bg-[#1B2B24] text-sm outline-none border border-transparent focus:border-[#16804A]"
              />
              <button
                type="button"
                onClick={() => setShowNewPw((v) => !v)}
                aria-label={showNewPw ? t.loginGate.hidePassword : t.loginGate.showPassword}
                className="absolute right-1.5 top-1/2 -translate-y-1/2 h-8 w-8 rounded-lg flex items-center justify-center text-[#5B6F67] dark:text-[#9EB3AA] hover:bg-[#103D2B]/8 cursor-pointer"
              >
                {showNewPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>
          <button
            type="submit"
            disabled={updatingPw}
            className="h-10 px-5 rounded-xl bg-[#103D2B] text-white dark:bg-[#16804A] text-xs font-semibold cursor-pointer disabled:opacity-60"
          >
            {updatingPw ? t.common.loading : t.profile.updatePassword}
          </button>
        </form>
      )}
    </div>
  );
}
