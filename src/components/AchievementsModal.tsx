import { CheckCircle2, Flame, Lock, Sparkles, Trophy, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { usePreferences } from '../context/preferencesStore'
import {
  ACHIEVEMENT_TIERS,
  type AchievementCategory,
  type AchievementId,
} from '../lib/achievements'

interface AchievementsModalProps {
  isOpen: boolean
  currentCredits: number
  loginStreak: number
  unlockedIds: AchievementId[]
  onClose: () => void
}

export function AchievementsModal({
  isOpen,
  currentCredits,
  loginStreak,
  unlockedIds,
  onClose,
}: AchievementsModalProps) {
  const { lang, t } = usePreferences()
  const [activeCategory, setActiveCategory] =
    useState<AchievementCategory>('credits')

  useEffect(() => {
    if (!isOpen) return
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [isOpen, onClose])

  if (!isOpen || typeof document === 'undefined') return null

  const unlockedSet = new Set<AchievementId>(unlockedIds)
  const unlockedCount = unlockedIds.length
  const totalCount = ACHIEVEMENT_TIERS.length
  const safeCurrentCredits = Math.max(0, currentCredits)
  const safeStreak = Math.max(0, loginStreak)

  const creditTiers = ACHIEVEMENT_TIERS.filter((item) => item.category === 'credits')
  const streakTiers = ACHIEVEMENT_TIERS.filter((item) => item.category === 'streak')
  const creditUnlockedCount = creditTiers.filter((item) =>
    unlockedSet.has(item.id),
  ).length
  const streakUnlockedCount = streakTiers.filter((item) =>
    unlockedSet.has(item.id),
  ).length

  const visibleTiers =
    activeCategory === 'streak' ? streakTiers : creditTiers

  return createPortal(
    <div
      id="achievements-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="achievements-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
      className="fixed inset-0 z-[90] flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs animate-fade-in"
    >
      <div
        id="achievements-modal"
        className="flex max-h-[88vh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-[#2f3437]/12 bg-white/95 shadow-2xl backdrop-blur-xl dark:border-white/14 dark:bg-neutral-900/95"
      >
        {/* Modal Header */}
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-[#2f3437]/10 bg-gradient-to-r from-amber-500/12 via-yellow-400/10 to-transparent px-5 py-4 dark:border-white/10">
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-amber-400 to-orange-500 text-white shadow-md">
              <Trophy className="h-5.5 w-5.5" />
            </span>
            <div>
              <h2
                id="achievements-modal-title"
                className="text-base font-bold text-[#1e2326] dark:text-neutral-100 sm:text-lg"
              >
                {t.achModalTitle}
              </h2>
              <p className="mt-0.5 text-xs text-[#4b5258] dark:text-neutral-300">
                {t.achModalSubtitle(unlockedCount, totalCount)}
              </p>
            </div>
          </div>

          <button
            id="achievements-close-btn"
            type="button"
            onClick={onClose}
            aria-label={t.close}
            className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-[#2f3437]/10 bg-white/70 text-[#4b5258] transition hover:bg-white hover:text-[#1e2326] dark:border-white/10 dark:bg-white/10 dark:text-neutral-300 dark:hover:bg-white/15 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Summary Strip (Current Credits + Login Streak + Permanent Unlock Note) */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[#2f3437]/8 bg-[#2f3437]/[0.025] px-5 py-2.5 text-xs dark:border-white/8 dark:bg-white/[0.03]">
          <div className="flex flex-wrap items-center gap-3 tabular-nums">
            <span className="inline-flex items-center gap-1 font-semibold text-amber-800 dark:text-amber-300">
              <span>🪙</span>
              <span>
                {t.achCurrentCreditsLabel(safeCurrentCredits.toLocaleString())}
              </span>
            </span>
            <span className="inline-flex items-center gap-1 font-semibold text-orange-700 dark:text-orange-300">
              <Flame className="h-3.5 w-3.5" />
              <span>{t.achCurrentStreakLabel(safeStreak)}</span>
            </span>
          </div>
          <span className="inline-flex items-center gap-1 text-[11px] text-[#52565c] dark:text-neutral-400">
            <Sparkles className="h-3.5 w-3.5 text-amber-500" />
            <span>{t.achPermanentNote}</span>
          </span>
        </div>

        {/* Category Filter Tabs: Credits (8) vs Login Streak (3) */}
        <div className="grid shrink-0 grid-cols-2 gap-2 border-b border-[#2f3437]/8 px-5 py-2.5 dark:border-white/8">
          <button
            id="achievements-tab-credits"
            type="button"
            onClick={() => setActiveCategory('credits')}
            className={`inline-flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold transition cursor-pointer ${
              activeCategory === 'credits'
                ? 'bg-[#2e483b] text-white shadow-xs dark:bg-[#3f765b]'
                : 'bg-[#2f3437]/6 text-[#4b5258] hover:bg-[#2f3437]/10 dark:bg-white/[0.06] dark:text-neutral-300 dark:hover:bg-white/10'
            }`}
          >
            <span>🪙</span>
            <span>{t.achTabCredits}</span>
            <span className="rounded-full bg-black/15 px-1.5 py-0.5 text-[10px] tabular-nums dark:bg-white/15">
              {creditUnlockedCount}/{creditTiers.length}
            </span>
          </button>

          <button
            id="achievements-tab-streak"
            type="button"
            onClick={() => setActiveCategory('streak')}
            className={`inline-flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold transition cursor-pointer ${
              activeCategory === 'streak'
                ? 'bg-[#2e483b] text-white shadow-xs dark:bg-[#3f765b]'
                : 'bg-[#2f3437]/6 text-[#4b5258] hover:bg-[#2f3437]/10 dark:bg-white/[0.06] dark:text-neutral-300 dark:hover:bg-white/10'
            }`}
          >
            <span>🔥</span>
            <span>{t.achTabStreak}</span>
            <span className="rounded-full bg-black/15 px-1.5 py-0.5 text-[10px] tabular-nums dark:bg-white/15">
              {streakUnlockedCount}/{streakTiers.length}
            </span>
          </button>
        </div>

        {/* Achievement Tier Cards */}
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-5">
          {visibleTiers.map((tier) => {
            const isUnlocked = unlockedSet.has(tier.id)
            const currentMetric =
              tier.category === 'streak' ? safeStreak : safeCurrentCredits
            const displayedValue = isUnlocked
              ? tier.targetValue
              : Math.min(tier.targetValue, currentMetric)
            const pct = isUnlocked
              ? 100
              : Math.min(
                  100,
                  Math.round((displayedValue / tier.targetValue) * 100),
                )
            const unitLabel =
              tier.category === 'streak' ? `🔥 ${t.achDaysUnit}` : '🪙'

            return (
              <div
                key={tier.id}
                id={`achievement-card-${tier.id}`}
                className={`relative overflow-hidden rounded-2xl border p-4 transition ${
                  isUnlocked
                    ? `bg-gradient-to-r ${tier.accentBg} ${tier.accentBorder} shadow-xs`
                    : 'border-[#2f3437]/10 bg-white/60 dark:border-white/10 dark:bg-white/[0.03]'
                }`}
              >
                <div className="flex items-start gap-3.5">
                  <span
                    aria-hidden="true"
                    className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl text-2xl shadow-xs transition ${
                      isUnlocked
                        ? 'bg-white/85 ring-2 ring-amber-400/50 dark:bg-neutral-800/90 dark:ring-amber-300/40'
                        : 'bg-[#2f3437]/8 opacity-65 grayscale dark:bg-white/10'
                    }`}
                  >
                    {tier.icon}
                  </span>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-sm font-bold text-[#1e2326] dark:text-neutral-100">
                        {lang === 'en' ? tier.titleEn : tier.titleTh}
                      </p>
                      {isUnlocked ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/18 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800 dark:bg-emerald-400/20 dark:text-emerald-200">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          <span>{t.achStatusUnlocked}</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full bg-[#2f3437]/8 px-2.5 py-0.5 text-[11px] font-semibold text-[#52565c] dark:bg-white/10 dark:text-neutral-400">
                          <Lock className="h-3 w-3" />
                          <span>{t.achStatusLocked}</span>
                        </span>
                      )}
                    </div>

                    <p className="mt-0.5 text-xs text-[#4b5258] dark:text-neutral-300">
                      {lang === 'en' ? tier.descEn : tier.descTh}
                    </p>

                    {/* Progress Bar */}
                    <div className="mt-3 space-y-1">
                      <div className="flex items-center justify-between text-[11px] font-semibold tabular-nums">
                        <span className="text-[#4b5258] dark:text-neutral-300">
                          {displayedValue.toLocaleString()} /{' '}
                          {tier.targetValue.toLocaleString()} {unitLabel}
                        </span>
                        <span
                          className={
                            isUnlocked
                              ? 'text-emerald-700 dark:text-emerald-300'
                              : 'text-[#52565c] dark:text-neutral-400'
                          }
                        >
                          {pct}%
                        </span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-[#2f3437]/10 dark:bg-white/12">
                        <div
                          className={`h-full rounded-full transition-all duration-500 ${
                            isUnlocked
                              ? 'bg-gradient-to-r from-emerald-500 to-amber-400'
                              : tier.category === 'streak'
                                ? 'bg-orange-500/80 dark:bg-orange-400/80'
                                : 'bg-amber-500/75 dark:bg-amber-400/75'
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )
          })}
        </div>

        {/* Footer Close Button */}
        <div className="flex shrink-0 justify-end border-t border-[#2f3437]/10 px-5 py-3 dark:border-white/10">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-[#2e483b] px-5 py-2 text-xs font-semibold text-white transition hover:bg-[#23382e] dark:bg-[#3f765b] dark:hover:bg-[#35664e] cursor-pointer"
          >
            {t.close}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  )
}
