import { Lock, ShieldCheck } from 'lucide-react'
import { usePreferences } from '../context/preferencesStore'

interface SecurityPrivacyBadgeProps {
  variant?: 'auth' | 'footer'
}

export function SecurityPrivacyBadge({
  variant = 'footer',
}: SecurityPrivacyBadgeProps) {
  const { t } = usePreferences()

  if (variant === 'auth') {
    return (
      <div
        id="auth-security-badge"
        role="note"
        className="mt-4 rounded-xl border border-emerald-700/18 bg-emerald-50/80 px-3.5 py-2.5 text-left dark:border-emerald-400/25 dark:bg-emerald-500/10"
      >
        <div className="flex items-start gap-2.5">
          <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-emerald-600/12 text-emerald-700 dark:bg-emerald-400/20 dark:text-emerald-300">
            <ShieldCheck className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] font-semibold text-emerald-800 dark:text-emerald-300">
                {t.securityBadgeTitle}
              </span>
              <Lock className="h-3 w-3 text-emerald-700/75 dark:text-emerald-300/80" />
            </div>
            <p className="mt-0.5 text-[11px] leading-relaxed text-[#3d4d44] dark:text-neutral-300">
              {t.securityBadgeMessage}
            </p>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div
      id="footer-security-badge"
      role="note"
      className="flex items-start gap-2.5 rounded-2xl border border-white/25 bg-black/28 px-3.5 py-2.5 text-xs text-white/95 backdrop-blur-md dark:border-white/15 dark:bg-black/38 sm:items-center"
    >
      <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-emerald-400/20 text-emerald-300 sm:mt-0">
        <ShieldCheck className="h-3.5 w-3.5" />
      </span>
      <p className="text-[11px] leading-relaxed text-white/95 drop-shadow-xs sm:text-xs">
        <span className="mr-1.5 font-semibold text-emerald-200">
          {t.securityBadgeTitle}:
        </span>
        {t.securityBadgeMessage}
      </p>
    </div>
  )
}
