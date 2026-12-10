import { BatteryCharging, Settings2, SlidersHorizontal, X } from 'lucide-react'
import { useEffect } from 'react'
import { usePreferences } from '../context/preferencesStore'

interface AdvancedSettingsModalProps {
  onClose: () => void
}

export function AdvancedSettingsModal({ onClose }: AdvancedSettingsModalProps) {
  const {
    t,
    isReduceMotion,
    setReduceMotion,
    showReduceMotionInMainSettings,
    setShowReduceMotionInMainSettings,
  } = usePreferences()

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [onClose])

  return (
    <div
      id="advanced-settings-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="advanced-settings-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div className="animate-modal-in w-full max-w-md rounded-2xl border border-[#2f3437]/12 bg-white p-5 shadow-2xl dark:border-white/12 dark:bg-[#1a1f1e] sm:p-6">
        {/* Header */}
        <div className="mb-4 flex items-start justify-between gap-3 border-b border-[#2f3437]/8 pb-3.5 dark:border-white/10">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#2e483b]/12 text-[#2e483b] dark:bg-[#4d9a76]/20 dark:text-[#86d1ab]">
              <Settings2 className="h-4.5 w-4.5" />
            </span>
            <div>
              <h3
                id="advanced-settings-modal-title"
                className="text-base font-semibold text-[#1e2326] dark:text-[#eceeed]"
              >
                {t.advancedSettingsTitle}
              </h3>
              <p className="mt-0.5 text-xs text-[#6b6f76] dark:text-[#989f9c]">
                {t.advancedSettingsSubtitle}
              </p>
            </div>
          </div>
          <button
            id="advanced-settings-close-icon"
            type="button"
            onClick={onClose}
            aria-label={t.close}
            className="rounded-lg p-1.5 text-[#8b8e93] transition hover:bg-black/5 hover:text-[#2f3437] dark:hover:bg-white/10 dark:hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Settings Switches */}
        <div className="space-y-3">
          {/* Switch 1: Show/Hide Reduce Motion button in Main Display Settings (Default: OFF) */}
          <div className="flex items-start justify-between gap-3.5 rounded-xl border border-[#2f3437]/10 bg-[#f7f6f3]/80 p-3.5 dark:border-white/10 dark:bg-white/[0.04]">
            <div className="flex min-w-0 items-start gap-2.5">
              <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#2e483b]/10 text-[#2e483b] dark:bg-[#4d9a76]/20 dark:text-[#86d1ab]">
                <SlidersHorizontal className="h-3.5 w-3.5" />
              </span>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <p className="text-xs font-semibold text-[#1e2326] dark:text-neutral-100">
                    {t.advancedShowReduceMotionBtnTitle}
                  </p>
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
                      showReduceMotionInMainSettings
                        ? 'bg-emerald-500/15 text-emerald-700 dark:bg-emerald-400/20 dark:text-emerald-300'
                        : 'bg-[#2f3437]/10 text-[#52565c] dark:bg-white/10 dark:text-neutral-400'
                    }`}
                  >
                    {showReduceMotionInMainSettings
                      ? t.advancedStateOn
                      : t.advancedStateOff}
                  </span>
                </div>
                <p className="mt-1 text-[11px] leading-relaxed text-[#52565c] dark:text-neutral-400">
                  {t.advancedShowReduceMotionBtnDesc}
                </p>
              </div>
            </div>

            <button
              id="advanced-toggle-show-reduce-motion-btn"
              type="button"
              role="switch"
              aria-checked={showReduceMotionInMainSettings}
              aria-label={t.advancedShowReduceMotionBtnTitle}
              onClick={() =>
                setShowReduceMotionInMainSettings(
                  !showReduceMotionInMainSettings,
                )
              }
              className={`relative mt-0.5 inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                showReduceMotionInMainSettings
                  ? 'bg-[#2e483b] dark:bg-[#4d9a76]'
                  : 'bg-[#1e2326]/20 dark:bg-white/20'
              }`}
            >
              <span
                className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform ${
                  showReduceMotionInMainSettings
                    ? 'translate-x-6'
                    : 'translate-x-1'
                }`}
              />
            </button>
          </div>

          {/* Switch 2: Direct Reduce Motion Mode Toggle (always accessible here even when hidden from main bar) */}
          <div className="flex items-start justify-between gap-3.5 rounded-xl border border-[#2f3437]/10 bg-[#f7f6f3]/80 p-3.5 dark:border-white/10 dark:bg-white/[0.04]">
            <div className="flex min-w-0 items-start gap-2.5">
              <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-amber-500/15 text-amber-700 dark:bg-amber-400/20 dark:text-amber-300">
                <BatteryCharging className="h-3.5 w-3.5" />
              </span>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <p className="text-xs font-semibold text-[#1e2326] dark:text-neutral-100">
                    {t.advancedReduceMotionTitle}
                  </p>
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
                      isReduceMotion
                        ? 'bg-amber-500/18 text-amber-800 dark:bg-amber-400/22 dark:text-amber-300'
                        : 'bg-[#2f3437]/10 text-[#52565c] dark:bg-white/10 dark:text-neutral-400'
                    }`}
                  >
                    {isReduceMotion ? t.advancedStateOn : t.advancedStateOff}
                  </span>
                </div>
                <p className="mt-1 text-[11px] leading-relaxed text-[#52565c] dark:text-neutral-400">
                  {t.advancedReduceMotionDesc}
                </p>
              </div>
            </div>

            <button
              id="advanced-toggle-reduce-motion-mode"
              type="button"
              role="switch"
              aria-checked={isReduceMotion}
              aria-label={t.advancedReduceMotionTitle}
              onClick={() => setReduceMotion(!isReduceMotion)}
              className={`relative mt-0.5 inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                isReduceMotion
                  ? 'bg-[#2e483b] dark:bg-[#4d9a76]'
                  : 'bg-[#1e2326]/20 dark:bg-white/20'
              }`}
            >
              <span
                className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform ${
                  isReduceMotion ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </button>
          </div>
        </div>

        {/* Footer */}
        <div className="mt-5 flex justify-end">
          <button
            id="advanced-settings-done-btn"
            type="button"
            onClick={onClose}
            className="rounded-xl bg-[#2e483b] px-4 py-2 text-sm font-medium text-white transition hover:bg-[#243a2f] dark:bg-[#3f765b] dark:hover:bg-[#34644d] cursor-pointer"
          >
            {t.close}
          </button>
        </div>
      </div>
    </div>
  )
}
