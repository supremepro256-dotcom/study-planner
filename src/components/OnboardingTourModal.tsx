import {
  CheckCircle2,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  MessageCircle,
  SlidersHorizontal,
  Sparkles,
  X,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { usePreferences } from '../context/preferencesStore'

interface OnboardingTourModalProps {
  isOpen: boolean
  onClose: () => void
  onComplete: () => void
}

const STEP_VISUALS = [
  {
    Icon: CheckSquare,
    accentLight: 'bg-[#eef3f0] text-[#2e483b] border-[#2e483b]/15',
    accentDark: 'dark:bg-[#4d9a76]/18 dark:text-[#86d1ab] dark:border-[#5cb58a]/30',
  },
  {
    Icon: Sparkles,
    accentLight: 'bg-amber-50 text-amber-700 border-amber-200/80',
    accentDark: 'dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30',
  },
  {
    Icon: SlidersHorizontal,
    accentLight: 'bg-sky-50 text-sky-700 border-sky-200/80',
    accentDark: 'dark:bg-sky-500/15 dark:text-sky-300 dark:border-sky-500/30',
  },
  {
    Icon: MessageCircle,
    accentLight: 'bg-emerald-50 text-emerald-700 border-emerald-200/80',
    accentDark:
      'dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30',
  },
] as const

export function OnboardingTourModal({
  isOpen,
  onClose,
  onComplete,
}: OnboardingTourModalProps) {
  const { t } = usePreferences()
  const [stepIndex, setStepIndex] = useState(0)

  const totalSteps = t.tourSteps.length
  const safeIndex = Math.min(stepIndex, totalSteps - 1)
  const currentStep = t.tourSteps[safeIndex]
  const visual = STEP_VISUALS[safeIndex] ?? STEP_VISUALS[0]
  const StepIcon = visual.Icon
  const isFirst = safeIndex === 0
  const isLast = safeIndex === totalSteps - 1

  useEffect(() => {
    if (!isOpen) return
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose()
      } else if (event.key === 'ArrowRight' && safeIndex < totalSteps - 1) {
        setStepIndex((prev) => Math.min(totalSteps - 1, prev + 1))
      } else if (event.key === 'ArrowLeft' && safeIndex > 0) {
        setStepIndex((prev) => Math.max(0, prev - 1))
      }
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [isOpen, safeIndex, totalSteps, onClose])

  if (!isOpen) return null

  const handleNext = () => {
    if (isLast) {
      setStepIndex(0)
      onComplete()
    } else {
      setStepIndex((prev) => Math.min(totalSteps - 1, prev + 1))
    }
  }

  const handleSkipOrClose = () => {
    setStepIndex(0)
    onClose()
  }

  return (
    <div
      id="onboarding-tour-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="onboarding-tour-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget) handleSkipOrClose()
      }}
    >
      <div
        id="onboarding-tour-modal"
        className="animate-modal-in w-full max-w-md overflow-hidden rounded-2xl border border-[#2f3437]/12 bg-white/96 shadow-2xl backdrop-blur-xl dark:border-white/14 dark:bg-[#1a1f1e]/98"
      >
        {/* Top Bar */}
        <div className="flex items-center justify-between border-b border-[#2f3437]/8 px-5 py-3.5 dark:border-white/10">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center rounded-full bg-[#2e483b]/10 px-2.5 py-0.5 text-[11px] font-semibold text-[#2e483b] dark:bg-[#4d9a76]/20 dark:text-[#86d1ab]">
              {t.tourHeaderBadge}
            </span>
            <span
              id="onboarding-step-counter"
              className="text-xs font-medium text-[#6b6f76] dark:text-neutral-400 tabular-nums"
            >
              {t.tourStepCounter(safeIndex + 1, totalSteps)}
            </span>
          </div>
          <button
            id="onboarding-close-btn"
            type="button"
            onClick={handleSkipOrClose}
            aria-label={t.close}
            className="rounded-lg p-1 text-[#6b6f76] transition hover:bg-[#2f3437]/[0.06] hover:text-[#1e2326] dark:text-neutral-400 dark:hover:bg-white/[0.08] dark:hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Step Content */}
        <div className="px-5 pb-4 pt-5">
          <div
            className={`mb-4 flex h-12 w-12 items-center justify-center rounded-2xl border ${visual.accentLight} ${visual.accentDark}`}
          >
            <StepIcon className="h-6 w-6" />
          </div>

          <h2
            id="onboarding-tour-title"
            className="text-lg font-semibold tracking-tight text-[#1e2326] dark:text-neutral-100"
          >
            {currentStep.title}
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-[#4b5258] dark:text-neutral-300">
            {currentStep.description}
          </p>

          {/* Practical Tips */}
          <ul className="mt-4 space-y-2 rounded-xl border border-[#2f3437]/8 bg-[#f7f6f3]/85 p-3.5 dark:border-white/10 dark:bg-white/[0.04]">
            {currentStep.tips.map((tip) => (
              <li
                key={tip}
                className="flex items-start gap-2 text-xs leading-relaxed text-[#3b4248] dark:text-neutral-300"
              >
                <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#2e483b] dark:text-[#6bc499]" />
                <span>{tip}</span>
              </li>
            ))}
          </ul>

          {/* Step Dots */}
          <div
            className="mt-5 flex items-center justify-center gap-1.5"
            aria-label={t.tourStepCounter(safeIndex + 1, totalSteps)}
          >
            {t.tourSteps.map((step, idx) => (
              <button
                key={step.title}
                type="button"
                aria-label={t.tourStepCounter(idx + 1, totalSteps)}
                onClick={() => setStepIndex(idx)}
                className={`h-2 rounded-full transition-all cursor-pointer ${
                  idx === safeIndex
                    ? 'w-6 bg-[#2e483b] dark:bg-[#5cb58a]'
                    : 'w-2 bg-[#2f3437]/20 hover:bg-[#2f3437]/40 dark:bg-white/20 dark:hover:bg-white/40'
                }`}
              />
            ))}
          </div>
        </div>

        {/* Footer Actions */}
        <div className="flex items-center justify-between gap-2 border-t border-[#2f3437]/8 bg-[#faf9f7]/80 px-5 py-3.5 dark:border-white/10 dark:bg-white/[0.02]">
          <button
            id="onboarding-skip-btn"
            type="button"
            onClick={handleSkipOrClose}
            className="rounded-xl px-3 py-2 text-xs font-medium text-[#6b6f76] transition hover:bg-[#2f3437]/[0.06] hover:text-[#1e2326] dark:text-neutral-400 dark:hover:bg-white/[0.08] dark:hover:text-white cursor-pointer"
          >
            {t.tourSkip}
          </button>

          <div className="flex items-center gap-2">
            {!isFirst && (
              <button
                id="onboarding-back-btn"
                type="button"
                onClick={() => setStepIndex((prev) => Math.max(0, prev - 1))}
                className="inline-flex items-center gap-1 rounded-xl border border-[#2f3437]/12 bg-white px-3 py-2 text-xs font-medium text-[#2f3437] transition hover:bg-[#f7f6f3] dark:border-white/12 dark:bg-white/[0.06] dark:text-neutral-200 dark:hover:bg-white/[0.12] cursor-pointer"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                <span>{t.tourBack}</span>
              </button>
            )}

            <button
              id="onboarding-next-btn"
              type="button"
              onClick={handleNext}
              className="inline-flex items-center gap-1 rounded-xl bg-[#2e483b] px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-[#243a2f] dark:bg-[#3f765b] dark:hover:bg-[#34644d] cursor-pointer"
            >
              <span>{isLast ? t.tourFinish : t.tourNext}</span>
              {!isLast && <ChevronRight className="h-3.5 w-3.5" />}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
