import { X, Download } from 'lucide-react';
import { safeInternalUploadUrl } from '../lib/imageUpload';

interface ReceiptLightboxProps {
  url: string | null;
  title?: string;
  closeLabel: string;
  downloadLabel?: string;
  onClose: () => void;
}

export function ReceiptLightbox({
  url,
  title,
  closeLabel,
  downloadLabel,
  onClose,
}: ReceiptLightboxProps) {
  const safeUrl = safeInternalUploadUrl(url);
  if (!safeUrl) return null;

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      <div
        className="relative max-w-3xl w-full bg-white dark:bg-[#121E19] rounded-3xl overflow-hidden shadow-2xl border border-white/10"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 px-5 py-3.5 border-b border-[#172B24]/10 dark:border-[#23372F]">
          <h3 className="text-sm font-semibold truncate">{title || 'Receipt'}</h3>
          <div className="flex items-center gap-2">
            <a
              href={safeUrl}
              download
              className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl bg-[#F5F7F6] dark:bg-[#1B2B24] text-xs font-semibold hover:bg-[#103D2B]/10"
            >
              <Download className="h-3.5 w-3.5" />
              {downloadLabel || 'Download'}
            </a>
            <button
              type="button"
              onClick={onClose}
              aria-label={closeLabel}
              className="h-9 w-9 flex items-center justify-center rounded-xl hover:bg-[#103D2B]/8 cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>
        <div className="bg-[#0B1411]/5 dark:bg-black/40 p-3 flex items-center justify-center max-h-[78vh] overflow-auto">
          <img
            src={safeUrl}
            alt={title || 'Receipt'}
            className="max-h-[72vh] w-auto rounded-xl object-contain"
          />
        </div>
      </div>
    </div>
  );
}
