import {
  ArrowLeft,
  BookOpenCheck,
  CheckCircle2,
  Loader2,
  Lock,
  Sparkles,
  Unlock,
} from 'lucide-react'
import { useState } from 'react'
import { usePreferences } from '../context/preferencesStore'
import {
  GRAMMAR_MODES,
  getGrammarModeSpec,
  normalizeUnlockedGrammarModes,
  unlockGrammarMode,
} from '../lib/grammarService'
import type { GrammarModeId, UserProfile } from '../types'

interface GrammarGameViewProps {
  profile: UserProfile
  onEconomyUpdated: (patch: Partial<UserProfile>) => void
  onNotify: (message: string, tone?: 'success' | 'error' | 'info') => void
}

export function GrammarGameView({
  profile,
  onEconomyUpdated,
  onNotify,
}: GrammarGameViewProps) {
  const { lang, t } = usePreferences()
  const [activeMode, setActiveMode] = useState<GrammarModeId | null>(null)
  const [unlockingMode, setUnlockingMode] = useState<GrammarModeId | null>(null)

  const unlockedModes = normalizeUnlockedGrammarModes(
    profile.unlocked_grammar_modes,
  )
  const unlockedSet = new Set<GrammarModeId>(unlockedModes)
  const currentGems = profile.gems ?? 0
  const currentEmeralds = profile.emeralds ?? 0

  const handleUnlockMode = async (modeId: GrammarModeId) => {
    if (unlockingMode) return
    const spec = getGrammarModeSpec(modeId)
    if (unlockedSet.has(modeId)) {
      setActiveMode(modeId)
      return
    }
    if (currentGems < spec.gemCost) {
      onNotify(t.economyErrInsufficientGems, 'error')
      return
    }
    if (currentEmeralds < spec.emeraldCost) {
      onNotify(t.economyErrInsufficientEmeralds, 'error')
      return
    }

    setUnlockingMode(modeId)
    try {
      const res = await unlockGrammarMode(profile.id, modeId)
      onEconomyUpdated({
        gems: res.gems,
        emeralds: res.emeralds,
        unlocked_grammar_modes: res.unlocked_grammar_modes,
      })
      const modeName = lang === 'en' ? spec.titleEn : spec.titleTh
      onNotify(t.grammarUnlockSuccessToast(modeName), 'success')
      setActiveMode(modeId)
    } catch (err) {
      const msg = err instanceof Error ? err.message : ''
      if (msg === 'INSUFFICIENT_GEMS') {
        onNotify(t.economyErrInsufficientGems, 'error')
      } else if (msg === 'INSUFFICIENT_EMERALDS') {
        onNotify(t.economyErrInsufficientEmeralds, 'error')
      } else if (msg === 'ECONOMY_SCHEMA_NOT_READY') {
        onNotify(t.economyErrSchemaNotReady, 'error')
      } else {
        onNotify(msg || 'Error unlocking mode', 'error')
      }
    } finally {
      setUnlockingMode(null)
    }
  }

  // Coming soon placeholder screen when entering an unlocked Grammar mode
  if (activeMode) {
    const spec = getGrammarModeSpec(activeMode)
    const modeName = lang === 'en' ? spec.titleEn : spec.titleTh
    const modeDesc = lang === 'en' ? spec.descEn : spec.descTh

    return (
      <div
        id="grammar-coming-soon-screen"
        className="glass-panel rounded-3xl p-6 sm:p-8 text-center space-y-5"
      >
        <div className="flex items-center justify-between gap-3">
          <button
            id="grammar-back-to-modes-btn"
            type="button"
            onClick={() => setActiveMode(null)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-neutral-200 bg-white/85 px-3 py-1.5 text-xs font-medium text-neutral-700 hover:bg-white dark:border-neutral-700 dark:bg-neutral-800/85 dark:text-neutral-200 dark:hover:bg-neutral-800 transition-colors"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>{t.grammarBackToModes}</span>
          </button>

          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100/90 dark:bg-emerald-950/60 border border-emerald-200/80 dark:border-emerald-800/70 px-3 py-1 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
            <CheckCircle2 className="h-3.5 w-3.5" />
            <span>{spec.isFree ? t.grammarFreeBadge : t.grammarUnlockedBadge}</span>
          </span>
        </div>

        <div className="mx-auto max-w-md py-6 space-y-4">
          <div
            className={`mx-auto flex h-20 w-20 items-center justify-center rounded-3xl bg-gradient-to-br ${spec.accentClass} text-4xl shadow-lg`}
          >
            <span aria-hidden="true">{spec.emoji}</span>
          </div>

          <div className="space-y-1.5">
            <p className="text-xs font-semibold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
              {modeName}
            </p>
            <h3 className="text-xl sm:text-2xl font-bold text-neutral-900 dark:text-neutral-100">
              {t.grammarComingSoonTitle}
            </h3>
            <p className="text-sm text-neutral-600 dark:text-neutral-300 leading-relaxed">
              {t.grammarComingSoonDesc(modeName)}
            </p>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 pt-1">
              {modeDesc}
            </p>
          </div>

          <div className="pt-2">
            <button
              type="button"
              onClick={() => setActiveMode(null)}
              className="inline-flex items-center gap-2 rounded-xl bg-neutral-900 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-neutral-800 dark:bg-white dark:text-neutral-900 dark:hover:bg-neutral-100 transition-colors"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>{t.grammarBackToModes}</span>
            </button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <section
      id="grammar-modes-section"
      aria-label={t.grammarTitle}
      className="space-y-4"
    >
      {/* Header banner */}
      <div className="glass-panel rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white shadow-sm">
            <BookOpenCheck className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-neutral-900 dark:text-neutral-100">
              {t.grammarTitle}
            </h2>
            <p className="text-xs text-neutral-600 dark:text-neutral-300 mt-0.5">
              {t.grammarSubtitle}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1 rounded-full bg-cyan-50/90 dark:bg-cyan-950/50 border border-cyan-200/80 dark:border-cyan-800/70 px-3 py-1 text-xs font-semibold text-cyan-800 dark:text-cyan-200">
            <span aria-hidden="true">💎</span>
            <span className="tabular-nums">{currentGems.toLocaleString()}</span>
          </span>
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50/90 dark:bg-emerald-950/50 border border-emerald-200/80 dark:border-emerald-800/70 px-3 py-1 text-xs font-semibold text-emerald-800 dark:text-emerald-200">
            <span aria-hidden="true">❇️</span>
            <span className="tabular-nums">{currentEmeralds.toLocaleString()}</span>
          </span>
          <span className="inline-flex items-center gap-1 rounded-full bg-neutral-100/90 dark:bg-neutral-800/90 px-2.5 py-1 text-[11px] font-medium text-neutral-600 dark:text-neutral-300">
            <Sparkles className="h-3 w-3 text-emerald-500" />
            <span>{t.grammarPermanentNote}</span>
          </span>
        </div>
      </div>

      {/* 5 Grammar Mode Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {GRAMMAR_MODES.map((mode) => {
          const isUnlocked = mode.isFree || unlockedSet.has(mode.id)
          const isUnlocking = unlockingMode === mode.id
          const canAfford =
            currentGems >= mode.gemCost && currentEmeralds >= mode.emeraldCost
          const title = lang === 'en' ? mode.titleEn : mode.titleTh
          const desc = lang === 'en' ? mode.descEn : mode.descTh

          return (
            <div
              key={mode.id}
              id={`grammar-mode-card-${mode.id}`}
              className={`glass-panel rounded-2xl p-4 sm:p-5 flex flex-col justify-between gap-4 border transition-all ${
                isUnlocked
                  ? 'border-emerald-200/80 dark:border-emerald-800/60 hover:-translate-y-0.5 hover:shadow-md'
                  : 'border-neutral-200/80 dark:border-neutral-700/70'
              }`}
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div
                    className={`flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br ${mode.accentClass} text-2xl shadow-sm`}
                  >
                    <span aria-hidden="true">{mode.emoji}</span>
                  </div>

                  {mode.isFree ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100/90 dark:bg-emerald-950/60 border border-emerald-200/80 dark:border-emerald-800/70 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                      <CheckCircle2 className="h-3 w-3" />
                      <span>{t.grammarFreeBadge}</span>
                    </span>
                  ) : isUnlocked ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-sky-100/90 dark:bg-sky-950/60 border border-sky-200/80 dark:border-sky-800/70 px-2.5 py-0.5 text-[11px] font-semibold text-sky-700 dark:text-sky-300">
                      <Unlock className="h-3 w-3" />
                      <span>{t.grammarUnlockedBadge}</span>
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded-full bg-neutral-100/90 dark:bg-neutral-800/90 border border-neutral-200/80 dark:border-neutral-700 px-2.5 py-0.5 text-[11px] font-semibold text-neutral-600 dark:text-neutral-300">
                      <Lock className="h-3 w-3" />
                      <span>{t.grammarLockedBadge}</span>
                    </span>
                  )}
                </div>

                <div>
                  <h3 className="text-base font-bold text-neutral-900 dark:text-neutral-100">
                    {title}
                  </h3>
                  <p className="mt-1 text-xs text-neutral-600 dark:text-neutral-300 leading-relaxed">
                    {desc}
                  </p>
                </div>

                {!isUnlocked && (
                  <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                    <span
                      className={`inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-xs font-semibold tabular-nums ${
                        currentGems >= mode.gemCost
                          ? 'bg-cyan-50/90 text-cyan-800 dark:bg-cyan-950/50 dark:text-cyan-200'
                          : 'bg-rose-50/90 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300'
                      }`}
                    >
                      <span aria-hidden="true">💎</span>
                      <span>{mode.gemCost}</span>
                    </span>
                    <span className="text-xs text-neutral-400">+</span>
                    <span
                      className={`inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-xs font-semibold tabular-nums ${
                        currentEmeralds >= mode.emeraldCost
                          ? 'bg-emerald-50/90 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200'
                          : 'bg-rose-50/90 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300'
                      }`}
                    >
                      <span aria-hidden="true">❇️</span>
                      <span>{mode.emeraldCost}</span>
                    </span>
                  </div>
                )}
              </div>

              <div className="space-y-1.5">
                {isUnlocked ? (
                  <button
                    id={`grammar-play-${mode.id}`}
                    type="button"
                    onClick={() => setActiveMode(mode.id)}
                    className={`w-full inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r ${mode.accentClass} px-4 py-2.5 text-xs sm:text-sm font-semibold text-white shadow-sm hover:opacity-95 active:scale-[0.99] transition-all`}
                  >
                    <BookOpenCheck className="h-4 w-4" />
                    <span>{t.grammarPlayBtn}</span>
                  </button>
                ) : (
                  <>
                    <button
                      id={`grammar-unlock-${mode.id}`}
                      type="button"
                      disabled={isUnlocking || !canAfford}
                      onClick={() => void handleUnlockMode(mode.id)}
                      className={`w-full inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs sm:text-sm font-semibold transition-all ${
                        canAfford
                          ? 'bg-neutral-900 text-white hover:bg-neutral-800 dark:bg-white dark:text-neutral-900 dark:hover:bg-neutral-100 shadow-sm active:scale-[0.99]'
                          : 'bg-neutral-200/80 text-neutral-500 dark:bg-neutral-800/80 dark:text-neutral-400 cursor-not-allowed'
                      }`}
                    >
                      {isUnlocking ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Unlock className="h-4 w-4" />
                      )}
                      <span>
                        {isUnlocking
                          ? t.grammarUnlocking
                          : t.grammarUnlockBtn(mode.gemCost, mode.emeraldCost)}
                      </span>
                    </button>
                    {!canAfford && (
                      <p className="text-[11px] text-center text-rose-600 dark:text-rose-400">
                        {t.grammarNeedCurrencyHint(mode.gemCost, mode.emeraldCost)}
                      </p>
                    )}
                  </>
                )}
              </div>
            </div>
          )
        })}
      </div>
    </section>
  )
}
