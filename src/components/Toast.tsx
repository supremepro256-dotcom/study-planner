import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react'
import { usePreferences } from '../context/preferencesStore'
import type { ToastMessage } from '../types'

interface ToastContainerProps {
  toasts: ToastMessage[]
  onDismiss: (id: string) => void
}

export function ToastContainer({ toasts, onDismiss }: ToastContainerProps) {
  const { lang } = usePreferences()
  if (toasts.length === 0) return null

  return (
    <div
      aria-live="polite"
      data-testid="toast-container"
      className="pointer-events-none fixed bottom-4 left-4 right-4 z-[80] flex flex-col items-center gap-2 sm:left-4 sm:right-auto sm:items-start"
    >
      {toasts.map((toast) => (
        <div
          key={toast.id}
          role={toast.type === 'error' ? 'alert' : 'status'}
          data-toast-type={toast.type}
          className={`pointer-events-auto animate-fade-up flex max-w-sm items-center gap-2.5 rounded-xl border px-3.5 py-2.5 text-sm text-white shadow-xl ${
            toast.type === 'error'
              ? 'border-red-400/45 bg-[#2f1619]'
              : toast.type === 'success'
                ? 'border-emerald-400/35 bg-[#1d2d25]'
                : 'border-white/15 bg-[#252a28] dark:bg-[#1a201e]'
          }`}
        >
          {toast.type === 'success' && (
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
          )}
          {toast.type === 'error' && (
            <AlertCircle className="h-4 w-4 shrink-0 text-red-400" />
          )}
          {toast.type === 'info' && (
            <Info className="h-4 w-4 shrink-0 text-amber-300" />
          )}
          <span className="leading-snug">{toast.message}</span>
          <button
            type="button"
            onClick={() => onDismiss(toast.id)}
            aria-label={lang === 'en' ? 'Dismiss notification' : 'ปิดการแจ้งเตือน'}
            className="ml-1 rounded-md p-0.5 text-white/60 transition hover:bg-white/10 hover:text-white cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ))}
    </div>
  )
}
