import { useState } from 'react';
import { Download, Smartphone, X, Copy, Check } from 'lucide-react';
import type { Language } from '../types/gsh';
import { getCopy } from '../lib/i18n';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  language: Language;
  variant?: 'header' | 'card' | 'drawer';
  onCopied?: (msg: string) => void;
}

export function PWAInstallButton({
  language,
  variant = 'header',
  onCopied,
}: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, install } = usePWAInstall();
  const [guideOpen, setGuideOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const t = getCopy(language).app;

  if (isInstalled && variant === 'header') {
    return null;
  }

  const handleAction = async () => {
    if (isInstallable) {
      await install();
      return;
    }
    setGuideOpen(true);
  };

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(window.location.origin);
      setCopied(true);
      onCopied?.(t.urlCopied);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback ignored
    }
  };

  return (
    <>
      {variant === 'header' && (
        <button
          type="button"
          onClick={handleAction}
          className="hidden sm:inline-flex items-center gap-1.5 min-h-[40px] px-3 rounded-xl border border-[#103D2B]/20 dark:border-emerald-500/30 text-xs font-semibold text-[#103D2B] dark:text-emerald-300 hover:bg-[#103D2B]/6 dark:hover:bg-emerald-500/10 transition-colors cursor-pointer whitespace-nowrap"
        >
          <Download className="h-3.5 w-3.5" strokeWidth={2} />
          {isInstallable ? t.installApp : t.getAndroidApp}
        </button>
      )}

      {variant === 'drawer' && (
        <button
          type="button"
          onClick={handleAction}
          className="w-full flex items-center justify-between h-11 px-3 rounded-xl bg-[#103D2B]/8 dark:bg-[#16804A]/20 text-[#103D2B] dark:text-emerald-300 text-sm font-semibold cursor-pointer"
        >
          <span className="flex items-center gap-2.5">
            <Smartphone className="h-4 w-4" />
            {isInstallable ? t.installApp : t.getAndroidApp}
          </span>
          <Download className="h-4 w-4" />
        </button>
      )}

      {variant === 'card' && (
        <div className="rounded-3xl bg-white dark:bg-[#121E19] border border-[#172B24]/8 dark:border-[#23372F] p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5 min-w-0">
            <div className="h-11 w-11 rounded-2xl bg-[#103D2B]/10 dark:bg-[#16804A]/20 text-[#103D2B] dark:text-emerald-300 flex items-center justify-center shrink-0">
              <Smartphone className="h-5 w-5" strokeWidth={1.85} />
            </div>
            <div className="min-w-0">
              <h3 className="text-base font-semibold">{t.installTitle}</h3>
              <p className="mt-1 text-xs text-[#5B6F67] dark:text-[#9EB3AA] leading-relaxed">
                {t.installDesc}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleAction}
            className="inline-flex items-center justify-center gap-2 h-11 px-5 rounded-xl bg-[#103D2B] text-white hover:bg-[#0B2A1E] dark:bg-[#16804A] text-sm font-semibold shrink-0 cursor-pointer whitespace-nowrap"
          >
            <Download className="h-4 w-4" />
            {isInstalled ? t.installedBadge : isInstallable ? t.installApp : t.getAndroidApp}
          </button>
        </div>
      )}

      {guideOpen && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-black/50 backdrop-blur-[2px]"
            onClick={() => setGuideOpen(false)}
          />
          <div className="gsh-modal-enter relative w-full max-w-md rounded-3xl bg-white dark:bg-[#121E19] border border-[#172B24]/10 dark:border-[#23372F] shadow-2xl p-6 space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-lg font-semibold">{t.installTitle}</h3>
                <p className="mt-1 text-xs text-[#5B6F67] dark:text-[#9EB3AA] leading-relaxed">
                  {t.installDesc}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setGuideOpen(false)}
                aria-label="Close"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl hover:bg-[#103D2B]/6 dark:hover:bg-white/8 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div className="rounded-2xl bg-[#F5F7F6] dark:bg-[#1B2B24] p-4 space-y-1.5">
                <div className="font-semibold text-sm text-[#103D2B] dark:text-emerald-300">
                  {t.androidStepsTitle}
                </div>
                <p className="text-[#4A5E56] dark:text-[#B6C7BF]">1. {t.androidStep1}</p>
                <p className="text-[#4A5E56] dark:text-[#B6C7BF]">2. {t.androidStep2}</p>
                <p className="text-[#4A5E56] dark:text-[#B6C7BF]">3. {t.androidStep3}</p>
              </div>

              <div className="rounded-2xl bg-[#F5F7F6] dark:bg-[#1B2B24] p-4 space-y-1.5">
                <div className="font-semibold text-sm text-[#103D2B] dark:text-emerald-300">
                  {t.iosStepsTitle}
                </div>
                <p className="text-[#4A5E56] dark:text-[#B6C7BF]">1. {t.iosStep1}</p>
                <p className="text-[#4A5E56] dark:text-[#B6C7BF]">2. {t.iosStep2}</p>
              </div>

              <div className="rounded-2xl border border-[#D99A22]/30 bg-[#D99A22]/8 p-4 space-y-2">
                <div className="font-semibold text-sm text-[#9A6808] dark:text-amber-300">
                  {t.apkNoteTitle}
                </div>
                <p className="text-[#4A5E56] dark:text-[#CFDDD6] leading-relaxed">
                  {t.apkNoteDesc}
                </p>
                <button
                  type="button"
                  onClick={handleCopyUrl}
                  className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg bg-[#103D2B] text-white dark:bg-[#16804A] text-xs font-semibold cursor-pointer"
                >
                  {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  {copied ? t.urlCopied : t.copyUrl}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
