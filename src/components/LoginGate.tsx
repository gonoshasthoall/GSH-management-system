import React, { useEffect, useRef, useState } from 'react';
import {
  ShieldCheck,
  AlertCircle,
  Sun,
  Moon,
  Eye,
  EyeOff,
  Lock,
  Loader2,
  UserPlus,
  Users,
  Camera,
  Image as ImageIcon,
  Trash2,
} from 'lucide-react';
import type { Language, ManagedUser, OAuthProvidersStatus, ThemeMode, UserRole } from '../types/gsh';
import { getCopy } from '../lib/i18n';
import { apiRequest } from '../lib/api';
import { compressImageFile } from '../lib/imageUpload';
import { GshLogo } from './GshLogo';

export interface AuthSuccessPayload {
  user: ManagedUser;
  token: string;
  needsAdminSetup: boolean;
  envPasscodeConfigured: boolean;
  autoAssignedRole?: UserRole;
  matchedRecordType?: 'first_admin' | 'admin_allowlist' | 'team_leader' | 'campaign_member' | 'member';
}

interface LoginGateProps {
  needsAdminSetup: boolean;
  envPasscodeConfigured: boolean;
  oauthProviders?: OAuthProvidersStatus;
  language: Language;
  onToggleLanguage: () => void;
  theme: ThemeMode;
  onToggleTheme: () => void;
  onAuthenticated: (payload: AuthSuccessPayload) => void;
  onOAuthCompleted: () => void;
}

export function LoginGate({
  needsAdminSetup,
  envPasscodeConfigured,
  language,
  onToggleLanguage,
  theme,
  onToggleTheme,
  onAuthenticated,
  onOAuthCompleted,
}: LoginGateProps) {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [avatarDataUrl, setAvatarDataUrl] = useState('');
  const [identifier, setIdentifier] = useState(() => {
    try {
      return localStorage.getItem('gsh_remembered_email') || '';
    } catch {
      return '';
    }
  });
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(() => {
    try {
      return localStorage.getItem('gsh_remember_me') === 'true';
    } catch {
      return false;
    }
  });
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [oauthBusy, setOauthBusy] = useState<'google' | 'facebook' | null>(null);
  const [authMode, setAuthMode] = useState<'signin' | 'signup'>('signin');
  const [loginAs, setLoginAs] = useState<'admin' | 'member'>('admin');
  const [compressingPhoto, setCompressingPhoto] = useState(false);

  const popupRef = useRef<Window | null>(null);
  const pollRef = useRef<number | null>(null);

  const t = getCopy(language);
  const bn = language === 'bn';
  const isSetup = needsAdminSetup && !envPasscodeConfigured;
  const isSignUp = !isSetup && authMode === 'signup';
  const isNameRequired = isSetup || isSignUp;

  const stopPolling = () => {
    if (pollRef.current !== null) {
      window.clearInterval(pollRef.current);
      pollRef.current = null;
    }
  };

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (popupRef.current && event.source !== popupRef.current) return;
      if (event.data?.type === 'OAUTH_AUTH_SUCCESS') {
        stopPolling();
        popupRef.current = null;
        setOauthBusy(null);
        setError(null);
        onOAuthCompleted();
      } else if (event.data?.type === 'OAUTH_AUTH_ERROR') {
        stopPolling();
        popupRef.current = null;
        setOauthBusy(null);
        setError(event.data?.error || t.app.unableToLoad);
      }
    };
    window.addEventListener('message', handleMessage);
    return () => {
      window.removeEventListener('message', handleMessage);
      stopPolling();
    };
  }, [onOAuthCompleted, t.app.unableToLoad]);

  const handlePhotoSelect = async (file: File) => {
    setError(null);
    setCompressingPhoto(true);
    try {
      const compressed = await compressImageFile(file, 480, 0.8);
      setAvatarDataUrl(compressed);
    } catch (err) {
      setError(err instanceof Error ? err.message : bn ? 'ছবি লোড করা যায়নি।' : 'Could not load photo.');
    } finally {
      setCompressingPhoto(false);
    }
  };

  const handleOAuthClick = async (provider: 'google' | 'facebook') => {
    setError(null);
    setOauthBusy(provider);
    try {
      const res = await apiRequest<{ url: string }>(`/api/auth/oauth/${provider}/url`);
      const popup = window.open(
        res.url,
        `gsh_${provider}_oauth`,
        'width=540,height=680,menubar=no,toolbar=no'
      );
      if (!popup) {
        setOauthBusy(null);
        setError(t.loginGate.popupBlocked);
        return;
      }
      popupRef.current = popup;
      stopPolling();
      pollRef.current = window.setInterval(async () => {
        if (!popup.closed) return;
        stopPolling();
        popupRef.current = null;
        setOauthBusy(null);
        try {
          const check = await apiRequest<{ user: ManagedUser | null }>('/api/auth/me');
          if (check.user) onOAuthCompleted();
        } catch {
          // ignore
        }
      }, 600);
    } catch (err) {
      setOauthBusy(null);
      setError(err instanceof Error ? err.message : t.app.unableToLoad);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const endpoint = isSetup
        ? '/api/auth/setup-admin'
        : isSignUp
        ? '/api/auth/signup'
        : '/api/auth/login';
      const body = isSetup
        ? { name, email: identifier, password, rememberMe }
        : isSignUp
        ? {
            name: name.trim(),
            email: identifier.trim(),
            phone: phone.trim(),
            password,
            rememberMe,
            ...(avatarDataUrl ? { avatarDataUrl } : {}),
          }
        : { identifier, email: identifier, password, rememberMe, loginAs };
      const res = await apiRequest<AuthSuccessPayload>(endpoint, {
        method: 'POST',
        body: JSON.stringify(body),
      });
      try {
        if (rememberMe && identifier.trim()) {
          localStorage.setItem('gsh_remembered_email', identifier.trim());
          localStorage.setItem('gsh_remember_me', 'true');
        } else {
          localStorage.removeItem('gsh_remembered_email');
          localStorage.removeItem('gsh_remember_me');
        }
      } catch {
        // ignore storage errors
      }
      setPassword('');
      onAuthenticated(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : t.app.unableToLoad);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F5F7F6] dark:bg-[#0B1411] text-[#172B24] dark:text-[#EDF3F0] transition-colors">
      {/* Subtle Top Utility Strip */}
      <header className="w-full px-4 sm:px-8 h-16 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <GshLogo size="sm" />
          <span className="text-sm font-semibold text-[#103D2B] dark:text-white">
            {t.brandName}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onToggleLanguage}
            className="min-h-[40px] px-3 rounded-xl bg-white dark:bg-[#121E19] border border-[#172B24]/10 dark:border-[#23372F] text-xs font-semibold cursor-pointer"
          >
            {language === 'en' ? 'বাংলা' : 'EN'}
          </button>
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={t.profile.theme}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl bg-white dark:bg-[#121E19] border border-[#172B24]/10 dark:border-[#23372F] cursor-pointer"
          >
            {theme === 'light' ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
          </button>
        </div>
      </header>

      {/* Main Split Container */}
      <main className="flex-1 flex items-center justify-center px-4 py-8">
        <div className="w-full max-w-4xl grid grid-cols-1 lg:grid-cols-12 rounded-3xl overflow-hidden bg-white dark:bg-[#121E19] border border-[#172B24]/8 dark:border-[#23372F] shadow-xl">
          {/* Left Executive Brand Panel */}
          <div className="lg:col-span-5 bg-[#103D2B] text-white p-7 sm:p-9 flex flex-col justify-between relative overflow-hidden">
            <div
              aria-hidden="true"
              className="absolute -right-14 -bottom-14 h-52 w-52 rounded-full bg-[#16804A]/30 blur-2xl pointer-events-none"
            />
            <div className="relative">
              <GshLogo size="lg" />
              <h1 className="mt-6 text-2xl sm:text-[26px] font-semibold tracking-tight leading-snug text-white">
                {t.brandName}
              </h1>
              <p className="mt-2 text-sm text-emerald-100/80 leading-relaxed">
                {t.tagline}
              </p>
            </div>

            <div className="relative mt-8 space-y-3 text-xs text-emerald-50/90">
              <div className="flex items-start gap-2.5">
                <Lock className="h-4 w-4 shrink-0 mt-0.5 text-emerald-300" />
                <span className="leading-relaxed">{t.loginGate.adminNote}</span>
              </div>
              <div className="flex items-start gap-2.5">
                <Users className="h-4 w-4 shrink-0 mt-0.5 text-emerald-300" />
                <span className="leading-relaxed">
                  {bn
                    ? 'সাইন আপ করার পর আপনার ডাটার ভিত্তিতে অ্যাপ স্বয়ংক্রিয়ভাবে Admin বা Member হিসেবে সাইন ইন করবে।'
                    : 'After Sign Up, the app automatically assigns Admin or Member access from verified server data and signs you in.'}
                </span>
              </div>
            </div>
          </div>

          {/* Right Form Panel */}
          <div className="lg:col-span-7 p-7 sm:p-10 flex flex-col justify-center">
            <div>
              <h2 className="text-xl sm:text-2xl font-semibold tracking-tight">
                {isSetup
                  ? t.loginGate.setupTitle
                  : isSignUp
                  ? bn
                    ? 'নতুন অ্যাকাউন্ট তৈরি করুন (Sign Up)'
                    : 'Create Account (Sign Up)'
                  : t.loginGate.title}
              </h2>
              <p className="mt-2 text-sm text-[#5B6F67] dark:text-[#9EB3AA] leading-relaxed">
                {isSetup
                  ? t.loginGate.setupSubtitle
                  : isSignUp
                  ? bn
                    ? 'তথ্য দিন — ডাটা যাচাই করে স্বয়ংক্রিয়ভাবে Admin বা Member হিসেবে লগ ইন হয়ে যাবে।'
                    : 'Register once — your role (Admin or Member) is auto-detected from app data and signed in immediately.'
                  : t.loginGate.subtitle}
              </p>
            </div>

            {/* Sign In / Sign Up Mode Switcher */}
            {!isSetup && (
              <div className="mt-5 inline-flex p-1 rounded-2xl bg-[#F5F7F6] dark:bg-[#1B2B24] border border-[#172B24]/8 dark:border-[#23372F] w-full sm:w-auto">
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode('signin');
                    setError(null);
                  }}
                  className={`flex-1 sm:flex-none h-9 px-5 rounded-xl text-xs font-semibold cursor-pointer transition-colors ${
                    authMode === 'signin'
                      ? 'bg-[#103D2B] text-white dark:bg-[#16804A]'
                      : 'text-[#4A5E56] dark:text-[#B6C7BF]'
                  }`}
                >
                  {bn ? 'সাইন ইন (Sign In)' : 'Sign In'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode('signup');
                    setError(null);
                  }}
                  className={`flex-1 sm:flex-none h-9 px-5 rounded-xl text-xs font-semibold cursor-pointer transition-colors ${
                    authMode === 'signup'
                      ? 'bg-[#103D2B] text-white dark:bg-[#16804A]'
                      : 'text-[#4A5E56] dark:text-[#B6C7BF]'
                  }`}
                >
                  {bn ? 'সাইন আপ (Sign Up)' : 'Sign Up'}
                </button>
              </div>
            )}

            {/* Separate Admin / Member Login Tabs (Sign In mode only) */}
            {!isSetup && !isSignUp && (
              <div className="mt-4 grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setLoginAs('admin');
                    setError(null);
                  }}
                  className={`h-12 px-3 rounded-2xl border-2 text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                    loginAs === 'admin'
                      ? 'border-[#103D2B] bg-[#103D2B] text-white dark:border-[#16804A] dark:bg-[#16804A]'
                      : 'border-[#172B24]/10 dark:border-[#23372F] bg-[#F5F7F6] dark:bg-[#1B2B24] text-[#395047] dark:text-[#C5D5CE]'
                  }`}
                >
                  <ShieldCheck className="h-4 w-4 shrink-0" />
                  <span>{bn ? 'অ্যাডমিন লগ ইন' : 'Login as Admin'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setLoginAs('member');
                    setError(null);
                  }}
                  className={`h-12 px-3 rounded-2xl border-2 text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                    loginAs === 'member'
                      ? 'border-[#103D2B] bg-[#103D2B] text-white dark:border-[#16804A] dark:bg-[#16804A]'
                      : 'border-[#172B24]/10 dark:border-[#23372F] bg-[#F5F7F6] dark:bg-[#1B2B24] text-[#395047] dark:text-[#C5D5CE]'
                  }`}
                >
                  <Users className="h-4 w-4 shrink-0" />
                  <span>{bn ? 'মেম্বার লগ ইন' : 'Login as Member'}</span>
                </button>
              </div>
            )}

            <form onSubmit={handleSubmit} className="mt-5 space-y-4">
              {error && (
                <div className="flex items-start gap-2 rounded-xl bg-[#D92332]/10 text-[#D92332] dark:text-rose-300 px-4 py-3 text-xs font-medium">
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              {isNameRequired && (
                <label className="block space-y-1.5 text-xs font-medium">
                  <span className="text-[#4A5E56] dark:text-[#A5B8B0]">{t.modals.fullName}</span>
                  <input
                    type="text"
                    required
                    minLength={2}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder={bn ? 'ডা. নুসরাত জাহান' : 'Dr. Nusrat Jahan'}
                    className="w-full h-11 px-3.5 rounded-xl bg-[#F5F7F6] dark:bg-[#1B2B24] text-sm outline-none border border-transparent focus:border-[#16804A]"
                  />
                </label>
              )}

              <label className="block space-y-1.5 text-xs font-medium">
                <span className="text-[#4A5E56] dark:text-[#A5B8B0]">
                  {isSetup || isSignUp ? t.modals.email : t.loginGate.identifierLabel}
                </span>
                <input
                  type={isSetup || isSignUp ? 'email' : 'text'}
                  required={isSetup || isSignUp || !envPasscodeConfigured}
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder={isSetup || isSignUp ? 'name@gshomeo.org' : t.loginGate.identifierPlaceholder}
                  autoComplete="username"
                  className="w-full h-11 px-3.5 rounded-xl bg-[#F5F7F6] dark:bg-[#1B2B24] text-sm outline-none border border-transparent focus:border-[#16804A]"
                />
              </label>

              {isSignUp && (
                <>
                  <label className="block space-y-1.5 text-xs font-medium">
                    <span className="text-[#4A5E56] dark:text-[#A5B8B0]">
                      {bn ? 'মোবাইল নম্বর (ঐচ্ছিক — ডাটা ম্যাচিংয়ের জন্য)' : 'Phone Number (optional — matches existing team/member data)'}
                    </span>
                    <input
                      type="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="017XXXXXXXX"
                      className="w-full h-11 px-3.5 rounded-xl bg-[#F5F7F6] dark:bg-[#1B2B24] text-sm outline-none border border-transparent focus:border-[#16804A]"
                    />
                  </label>

                  {/* Optional Profile Photo (Camera / Gallery) */}
                  <div className="space-y-1.5 text-xs font-medium">
                    <span className="text-[#4A5E56] dark:text-[#A5B8B0]">
                      {bn ? 'প্রোফাইল ছবি (ঐচ্ছিক — ক্যামেরা বা গ্যালারি)' : 'Profile Photo (optional — Camera or Gallery)'}
                    </span>
                    <div className="flex flex-wrap items-center gap-3 p-3 rounded-xl bg-[#F5F7F6] dark:bg-[#1B2B24]">
                      <div className="h-12 w-12 rounded-xl overflow-hidden bg-[#103D2B]/10 dark:bg-white/10 flex items-center justify-center shrink-0">
                        {avatarDataUrl ? (
                          <img src={avatarDataUrl} alt="Preview" className="h-full w-full object-cover" />
                        ) : (
                          <Users className="h-5 w-5 text-[#103D2B] dark:text-emerald-300" />
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <label className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-white dark:bg-[#121E19] border border-[#172B24]/15 dark:border-[#2B4339] text-[11px] font-semibold cursor-pointer">
                          <Camera className="h-3.5 w-3.5 text-[#16804A]" />
                          {bn ? 'ক্যামেরা' : 'Camera'}
                          <input
                            type="file"
                            accept="image/*"
                            capture="user"
                            className="sr-only"
                            onChange={(e) => {
                              const f = e.target.files?.[0];
                              e.target.value = '';
                              if (f) handlePhotoSelect(f);
                            }}
                          />
                        </label>
                        <label className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-white dark:bg-[#121E19] border border-[#172B24]/15 dark:border-[#2B4339] text-[11px] font-semibold cursor-pointer">
                          <ImageIcon className="h-3.5 w-3.5 text-[#16804A]" />
                          {bn ? 'গ্যালারি' : 'Gallery'}
                          <input
                            type="file"
                            accept="image/*"
                            className="sr-only"
                            onChange={(e) => {
                              const f = e.target.files?.[0];
                              e.target.value = '';
                              if (f) handlePhotoSelect(f);
                            }}
                          />
                        </label>
                        {avatarDataUrl && (
                          <button
                            type="button"
                            onClick={() => setAvatarDataUrl('')}
                            className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg text-[#D92332] hover:bg-[#D92332]/10 text-[11px] font-semibold cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            {bn ? 'বাদ দিন' : 'Remove'}
                          </button>
                        )}
                      </div>
                      {compressingPhoto && <Loader2 className="h-4 w-4 animate-spin text-[#16804A]" />}
                    </div>
                  </div>
                </>
              )}

              <div className="space-y-1.5 text-xs font-medium">
                <label htmlFor="gsh-login-password" className="block text-[#4A5E56] dark:text-[#A5B8B0]">
                  {envPasscodeConfigured && !isSetup && !isSignUp ? t.modals.passcodeLabel : t.modals.password}
                </label>
                <div className="relative">
                  <input
                    id="gsh-login-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={isSetup || isSignUp ? 8 : 1}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={isSetup || isSignUp ? t.modals.passwordMinPlaceholder : '••••••••'}
                    autoComplete={isSetup || isSignUp ? 'new-password' : 'current-password'}
                    className="w-full h-11 pl-3.5 pr-11 rounded-xl bg-[#F5F7F6] dark:bg-[#1B2B24] text-sm outline-none border border-transparent focus:border-[#16804A]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? t.loginGate.hidePassword : t.loginGate.showPassword}
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 h-8 w-8 rounded-lg flex items-center justify-center text-[#5B6F67] dark:text-[#9EB3AA] hover:bg-[#103D2B]/8 dark:hover:bg-white/10 cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              {isSignUp && (
                <div className="rounded-xl bg-[#16804A]/8 border border-[#16804A]/20 px-3.5 py-2.5 text-[11px] text-[#103D2B] dark:text-emerald-200 leading-relaxed">
                  {bn
                    ? 'ডাটার ভিত্তিতে ভূমিকা স্বয়ংক্রিয়ভাবে নির্ধারিত হবে এবং অ্যাকাউন্ট তৈরির সাথে সাথেই অটো সাইন ইন হবে।'
                    : 'Your role (Admin or Member) is automatically assigned from server records and signed in immediately.'}
                </div>
              )}

              <label className="flex items-center gap-2.5 text-xs font-medium text-[#395047] dark:text-[#C5D5CE] cursor-pointer select-none pt-0.5">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  className="h-4 w-4 accent-[#16804A] rounded cursor-pointer"
                />
                <span>{t.loginGate.rememberMe}</span>
              </label>

              <button
                type="submit"
                disabled={submitting || compressingPhoto || oauthBusy !== null}
                className="mt-2 w-full h-12 rounded-xl bg-[#103D2B] text-white hover:bg-[#0B2A1E] dark:bg-[#16804A] dark:hover:bg-[#1F9A5B] text-sm font-semibold flex items-center justify-center gap-2 transition-colors disabled:opacity-60 cursor-pointer"
              >
                {isSignUp ? <UserPlus className="h-4 w-4" /> : <ShieldCheck className="h-4 w-4" />}
                {submitting
                  ? t.modals.verifying
                  : isSetup
                  ? t.modals.claimAdminBtn
                  : isSignUp
                  ? bn
                    ? 'সাইন আপ ও অটো সাইন ইন'
                    : 'Sign Up & Auto Sign In'
                  : loginAs === 'admin'
                  ? bn
                    ? 'অ্যাডমিন হিসেবে প্রবেশ করুন'
                    : 'Login as Admin'
                  : bn
                  ? 'মেম্বার হিসেবে প্রবেশ করুন'
                  : 'Login as Member'}
              </button>
            </form>

            {!isSetup && !isSignUp && (
              <div className="mt-6 space-y-3">
                <div className="flex items-center gap-3">
                  <div className="h-px flex-1 bg-[#172B24]/10 dark:bg-[#23372F]" />
                  <span className="text-[11px] font-medium text-[#6B7F77] dark:text-[#8DA39A]">
                    {t.loginGate.orContinueWith}
                  </span>
                  <div className="h-px flex-1 bg-[#172B24]/10 dark:bg-[#23372F]" />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    disabled={oauthBusy !== null}
                    onClick={() => handleOAuthClick('google')}
                    className="h-11 px-4 rounded-xl bg-[#F5F7F6] dark:bg-[#1B2B24] border border-[#172B24]/10 dark:border-[#2B4339] hover:border-[#16804A]/40 text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer transition-colors disabled:opacity-60"
                  >
                    {oauthBusy === 'google' ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                        <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                        <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                        <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
                        <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
                      </svg>
                    )}
                    <span className="truncate">
                      {oauthBusy === 'google' ? t.loginGate.oauthConnecting : t.loginGate.continueGoogle}
                    </span>
                  </button>

                  <button
                    type="button"
                    disabled={oauthBusy !== null}
                    onClick={() => handleOAuthClick('facebook')}
                    className="h-11 px-4 rounded-xl bg-[#1877F2]/10 dark:bg-[#1877F2]/20 border border-[#1877F2]/25 hover:bg-[#1877F2] hover:text-white text-[#1877F2] dark:text-blue-300 text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer transition-colors disabled:opacity-60"
                  >
                    {oauthBusy === 'facebook' ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                        <path d="M22 12c0-5.52-4.48-10-10-10S2 6.48 2 12c0 4.99 3.66 9.13 8.44 9.88v-6.99H7.9V12h2.54V9.8c0-2.5 1.49-3.89 3.77-3.89 1.09 0 2.24.2 2.24.2v2.46H15.2c-1.24 0-1.63.77-1.63 1.56V12h2.78l-.44 2.89h-2.34v6.99C18.34 21.13 22 16.99 22 12z" />
                      </svg>
                    )}
                    <span className="truncate">
                      {oauthBusy === 'facebook' ? t.loginGate.oauthConnecting : t.loginGate.continueFacebook}
                    </span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}

