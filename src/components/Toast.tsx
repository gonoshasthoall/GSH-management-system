import { CheckCircle2, AlertCircle, X } from 'lucide-react';

export interface ToastMessage {
  id: string;
  text: string;
  tone: 'success' | 'error' | 'info';
}

export function ToastStack({
  toasts,
  onDismiss,
}: {
  toasts: ToastMessage[];
  onDismiss: (id: string) => void;
}) {
  if (toasts.length === 0) return null;
  return (
    <div
      className="fixed bottom-20 lg:bottom-6 right-4 left-4 sm:left-auto z-[70] flex flex-col gap-2 max-w-sm ml-auto pointer-events-none"
      role="status"
      aria-live="polite"
    >
      {toasts.map((toast) => {
        const isErr = toast.tone === 'error';
        return (
          <div
            key={toast.id}
            className={`gsh-modal-enter pointer-events-auto flex items-center gap-3 rounded-2xl px-4 py-3 text-sm font-medium shadow-lg ${
              isErr
                ? 'bg-[#D92332] text-white'
                : toast.tone === 'success'
                ? 'bg-[#103D2B] text-white dark:bg-[#16804A]'
                : 'bg-[#172B24] text-white dark:bg-[#1F342B]'
            }`}
          >
            {isErr ? (
              <AlertCircle className="h-4 w-4 shrink-0" strokeWidth={2} />
            ) : (
              <CheckCircle2 className="h-4 w-4 shrink-0" strokeWidth={2} />
            )}
            <span className="flex-1 leading-snug">{toast.text}</span>
            <button
              type="button"
              onClick={() => onDismiss(toast.id)}
              aria-label="Dismiss notification"
              className="shrink-0 rounded-lg p-1 hover:bg-white/15 transition-colors cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
