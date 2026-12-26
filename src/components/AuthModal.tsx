import React, { useState } from 'react';
import { X, ShieldCheck, AlertCircle } from 'lucide-react';
import type { Language, ManagedUser } from '../types/gsh';
import { getCopy } from '../lib/i18n';
import { apiRequest } from '../lib/api';
import { GshLogo } from './GshLogo';

interface AuthModalProps {
  open: boolean;
  needsAdminSetup: boolean;
  envPasscodeConfigured: boolean;
  language: Language;
  onClose: () => void;
  onAuthenticated: (payload: {
    user: ManagedUser;
    token: string;
    needsAdminSetup: boolean;
    envPasscodeConfigured: boolean;
  }) => void;
}

export function AuthModal({
  open,
  needsAdminSetup,
  envPasscodeConfigured,
  language,
  onClose,
  onAuthenticated,
}: AuthModalProps) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (!open) return null;

  const t = getCopy(language);
  const isSetup = needsAdminSetup && !envPasscodeConfigured;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const endpoint = isSetup ? '/api/auth/setup-admin' : '/api/auth/login';
      const body = isSetup ? { name, email, password } : { email, password };
      const res = await apiRequest<{
        user: ManagedUser;
        token: string;
        needsAdminSetup: boolean;
        envPasscodeConfigured: boolean;
      }>(endpoint, {
        method: 'POST',
        body: JSON.stringify(body),
      });
      onAuthenticated(res);
      setPassword('');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : t.app.unableToLoad);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
      <div className="fixed inset-0 bg-black/50 backdrop-blur-[2px]" onClick={onClose} />
      <div className="gsh-modal-enter relative w-full max-w-md rounded-3xl bg-white dark:bg-[#121E19] border border-[#172B24]/10 dark:border-[#23372F] shadow-2xl p-6">
        <button
          type="button"
          onClick={onClose}
          aria-label={t.common.close}
          className="absolute right-4 top-4 min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl hover:bg-[#103D2B]/6 dark:hover:bg-white/8 cursor-pointer"
        >
          <X className="h-5 w-5" />
        </button>

        <div className="flex flex-col items-center text-center">
          <GshLogo size="lg" />
          <h2 className="mt-4 text-xl font-semibold tracking-tight">
            {isSetup ? t.modals.authSetupTitle : t.modals.authSignInTitle}
          </h2>
          <p className="mt-1.5 text-xs text-[#5B6F67] dark:text-[#9EB3AA] max-w-xs leading-relaxed">
            {isSetup ? t.modals.authSetupDesc : t.modals.authSignInDesc}
          </p>
        </div>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          {error && (
            <div className="flex items-start gap-2 rounded-xl bg-[#D92332]/10 text-[#D92332] dark:text-rose-300 px-3.5 py-2.5 text-xs font-medium">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {isSetup && (
            <label className="block space-y-1.5 text-xs font-medium">
              <span className="text-[#4A5E56] dark:text-[#A5B8B0]">{t.modals.fullName}</span>
              <input
                type="text"
                required
                minLength={2}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={language === 'bn' ? 'ডা. নুসরাত জাহান' : 'Dr. Nusrat Jahan'}
                className="w-full h-11 px-3.5 rounded-xl bg-[#F5F7F6] dark:bg-[#1B2B24] text-sm outline-none border border-transparent focus:border-[#16804A]"
              />
            </label>
          )}

          <label className="block space-y-1.5 text-xs font-medium">
            <span className="text-[#4A5E56] dark:text-[#A5B8B0]">{t.modals.email}</span>
            <input
              type="email"
              required={!envPasscodeConfigured}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="admin@gshomeo.org"
              className="w-full h-11 px-3.5 rounded-xl bg-[#F5F7F6] dark:bg-[#1B2B24] text-sm outline-none border border-transparent focus:border-[#16804A]"
            />
          </label>

          <label className="block space-y-1.5 text-xs font-medium">
            <span className="text-[#4A5E56] dark:text-[#A5B8B0]">
              {envPasscodeConfigured && !isSetup ? t.modals.passcodeLabel : t.modals.password}
            </span>
            <input
              type="password"
              required
              minLength={isSetup ? 8 : 1}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={isSetup ? t.modals.passwordMinPlaceholder : '••••••••'}
              className="w-full h-11 px-3.5 rounded-xl bg-[#F5F7F6] dark:bg-[#1B2B24] text-sm outline-none border border-transparent focus:border-[#16804A]"
            />
          </label>

          <button
            type="submit"
            disabled={submitting}
            className="w-full h-11 rounded-xl bg-[#103D2B] text-white hover:bg-[#0B2A1E] dark:bg-[#16804A] dark:hover:bg-[#1F9A5B] text-sm font-semibold flex items-center justify-center gap-2 transition-colors disabled:opacity-60 cursor-pointer"
          >
            <ShieldCheck className="h-4 w-4" />
            {submitting
              ? t.modals.verifying
              : isSetup
              ? t.modals.claimAdminBtn
              : t.modals.signInBtn}
          </button>
        </form>
      </div>
    </div>
  );
}
