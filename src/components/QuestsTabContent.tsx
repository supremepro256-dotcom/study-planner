import {
  CalendarCheck2,
  CheckCircle2,
  Gift,
  Loader2,
  Sparkles,
  Target,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { usePreferences } from '../context/preferencesStore'
import { getLocalDateString } from '../lib/date'
import {
  DAILY_QUEST_TARGETS,
  WEEKLY_QUEST_TARGETS,
  claimQuestReward,
  fetchQuestSnapshot,
  isDailyQuestComplete,
  isWeeklyQuestComplete,
} from '../lib/questsService'
import type {
  DailyHabit,
  QuestPeriodType,
  QuestSnapshot,
  UserProfile,
} from '../types'

interface QuestsTabContentProps {
  profile: UserProfile
  habits: DailyHabit[]
  questSnapshot: QuestSnapshot | null
  onQuestSnapshotChange: (next: QuestSnapshot) => void
  onEmeraldsUpdated: (emeralds: number) => void
  onNotify: (message: string, tone?: 'success' | 'error' | 'info') => void
}

interface QuestItemView {
  id: string
  label: string
  current: number
  target: number
  unit: string
  extraHint?: string
}

export function QuestsTabContent({
  profile,
  habits,
  questSnapshot,
  onQuestSnapshotChange,
  onEmeraldsUpdated,
  onNotify,
}: QuestsTabContentProps) {
  const { t } = usePreferences()
  const [loading, setLoading] = useState(questSnapshot === null)
  const [claimingPeriod, setClaimingPeriod] = useState<QuestPeriodType | null>(
    null,
  )

  useEffect(() => {
    let active = true
    void fetchQuestSnapshot(profile.id, habits)
      .then((snap) => {
        if (active) onQuestSnapshotChange(snap)
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [profile.id, habits, onQuestSnapshotChange])

  const today = getLocalDateString()
  const todayHabitPct =
    habits.length > 0
      ? Math.round(
          (habits.filter((h) => h.completed_dates.includes(today)).length /
            habits.length) *
            100,
        )
      : 0

  const handleClaim = async (periodType: QuestPeriodType) => {
    if (claimingPeriod || !questSnapshot) return
    setClaimingPeriod(periodType)
    try {
      const res = await claimQuestReward(profile.id, periodType, habits)
      onEmeraldsUpdated(res.emeralds)
      onQuestSnapshotChange({
        ...questSnapshot,
        [periodType]: res.quest,
      })
      onNotify(t.questClaimSuccessToast(res.rewardEmeralds), 'success')
    } catch (err) {
      const msg = err instanceof Error ? err.message : ''
      if (msg === 'QUEST_NOT_COMPLETED') {
        onNotify(t.questNotReadyToast, 'error')
      } else if (msg === 'QUEST_ALREADY_CLAIMED') {
        onNotify(t.questAlreadyClaimedToast, 'info')
      } else if (msg === 'ECONOMY_SCHEMA_NOT_READY') {
        onNotify(t.economyErrSchemaNotReady, 'error')
      } else {
        onNotify(msg || 'Failed to claim reward', 'error')
      }
    } finally {
      setClaimingPeriod(null)
    }
  }

  if (loading && !questSnapshot) {
    return (
      <div className="py-10 flex items-center justify-center gap-2 text-xs text-neutral-500 dark:text-neutral-400">
        <Loader2 className="h-4 w-4 animate-spin" />
        <span>{t.submitting}</span>
      </div>
    )
  }

  const daily = questSnapshot?.daily
  const weekly = questSnapshot?.weekly

  const dailyItems: QuestItemView[] = [
    {
      id: 'daily-xo',
      label: t.questDailyXoLabel,
      current: daily?.xo_plays ?? 0,
      target: DAILY_QUEST_TARGETS.xoPlays,
      unit: t.questProgressUnitTimes,
    },
    {
      id: 'daily-sci',
      label: t.questDailySciLabel,
      current: daily?.science_plays ?? 0,
      target: DAILY_QUEST_TARGETS.sciencePlays,
      unit: t.questProgressUnitTimes,
    },
    {
      id: 'daily-habit',
      label: t.questDailyHabitLabel,
      current: daily?.habit_gt60_days.length ?? 0,
      target: DAILY_QUEST_TARGETS.habitDaysGt60,
      unit: t.questProgressUnitDays,
      extraHint: `${todayHabitPct}%`,
    },
    {
      id: 'daily-chat',
      label: t.questDailyChatLabel,
      current: daily?.chat_messages ?? 0,
      target: DAILY_QUEST_TARGETS.chatMessages,
      unit: t.questProgressUnitMsgs,
    },
  ]

  const weeklyItems: QuestItemView[] = [
    {
      id: 'weekly-xo',
      label: t.questWeeklyXoLabel,
      current: weekly?.xo_plays ?? 0,
      target: WEEKLY_QUEST_TARGETS.xoPlays,
      unit: t.questProgressUnitTimes,
    },
    {
      id: 'weekly-sci-win',
      label: t.questWeeklySciWinLabel,
      current: weekly?.science_qualified_wins ?? 0,
      target: WEEKLY_QUEST_TARGETS.scienceQualifiedWins,
      unit: t.questProgressUnitTimes,
    },
    {
      id: 'weekly-habit',
      label: t.questWeeklyHabitLabel,
      current: weekly?.habit_gt60_days.length ?? 0,
      target: WEEKLY_QUEST_TARGETS.habitDaysGt60,
      unit: t.questProgressUnitDays,
    },
    {
      id: 'weekly-chat',
      label: t.questWeeklyChatLabel,
      current: weekly?.chat_messages ?? 0,
      target: WEEKLY_QUEST_TARGETS.chatMessages,
      unit: t.questProgressUnitMsgs,
    },
  ]

  const dailyComplete = daily ? isDailyQuestComplete(daily) : false
  const weeklyComplete = weekly ? isWeeklyQuestComplete(weekly) : false

  const renderSection = (opts: {
    id: string
    periodType: QuestPeriodType
    title: string
    subtitle: string
    rewardBadge: string
    rewardEmeralds: number
    items: QuestItemView[]
    isComplete: boolean
    isClaimed: boolean
    accent: 'emerald' | 'violet'
  }) => {
    const isClaiming = claimingPeriod === opts.periodType
    const barClass =
      opts.accent === 'emerald'
        ? 'bg-gradient-to-r from-emerald-500 to-teal-500'
        : 'bg-gradient-to-r from-violet-500 to-fuchsia-500'
    const badgeClass =
      opts.accent === 'emerald'
        ? 'bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-200 dark:border-emerald-800/70'
        : 'bg-violet-100 text-violet-800 border-violet-200 dark:bg-violet-950/60 dark:text-violet-200 dark:border-violet-800/70'

    return (
      <div
        id={opts.id}
        className="rounded-2xl border border-neutral-200/80 dark:border-neutral-700/80 bg-white/80 dark:bg-neutral-900/70 p-4 space-y-3.5"
      >
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex min-w-0 flex-1 items-start gap-2.5">
            <span
              className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${
                opts.accent === 'emerald'
                  ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300'
                  : 'bg-violet-100 text-violet-700 dark:bg-violet-950/70 dark:text-violet-300'
              }`}
            >
              {opts.periodType === 'daily' ? (
                <Target className="h-4 w-4" />
              ) : (
                <CalendarCheck2 className="h-4 w-4" />
              )}
            </span>
            <div className="min-w-0 flex-1">
              <h4 className="whitespace-normal break-words text-sm font-bold leading-snug text-neutral-900 dark:text-neutral-100">
                {opts.title}
              </h4>
              <p className="mt-0.5 whitespace-normal break-words text-[11px] leading-relaxed text-neutral-500 dark:text-neutral-400">
                {opts.subtitle}
              </p>
            </div>
          </div>

          <span
            className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-bold ${badgeClass}`}
          >
            <Sparkles className="h-3 w-3 shrink-0" />
            <span>{opts.rewardBadge}</span>
          </span>
        </div>

        <div className="space-y-2.5">
          {opts.items.map((item) => {
            const clamped = Math.min(item.current, item.target)
            const pct = Math.min(100, Math.round((clamped / item.target) * 100))
            const done = item.current >= item.target

            return (
              <div
                key={item.id}
                id={`quest-item-${item.id}`}
                className="rounded-xl bg-neutral-50/90 dark:bg-neutral-800/70 px-3 py-2.5 space-y-2"
              >
                <div className="flex items-start justify-between gap-2.5 text-xs">
                  <div className="flex min-w-0 flex-1 items-start gap-2">
                    <CheckCircle2
                      className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${
                        done
                          ? 'text-emerald-500'
                          : 'text-neutral-300 dark:text-neutral-600'
                      }`}
                    />
                    <span
                      className={`min-w-0 flex-1 whitespace-normal break-words leading-snug font-medium ${
                        done
                          ? 'text-emerald-700 dark:text-emerald-300'
                          : 'text-neutral-800 dark:text-neutral-200'
                      }`}
                    >
                      {item.label}
                    </span>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5 pt-0.5 tabular-nums font-semibold">
                    {item.extraHint && (
                      <span className="rounded-md bg-neutral-200/70 dark:bg-neutral-700/70 px-1.5 py-0.5 text-[10px] text-neutral-600 dark:text-neutral-300">
                        {item.extraHint}
                      </span>
                    )}
                    <span
                      className={
                        done
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-neutral-600 dark:text-neutral-300'
                      }
                    >
                      {clamped}/{item.target} {item.unit}
                    </span>
                  </div>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-neutral-200/90 dark:bg-neutral-700/80">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${barClass}`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            )
          })}
        </div>

        <button
          id={`quests-claim-${opts.periodType}-btn`}
          type="button"
          disabled={opts.isClaimed || !opts.isComplete || isClaiming}
          onClick={() => void handleClaim(opts.periodType)}
          className={`w-full inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-center text-xs sm:text-sm font-semibold whitespace-normal break-words transition-all ${
            opts.isClaimed
              ? 'bg-emerald-100/90 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300 cursor-default'
              : opts.isComplete
                ? `${barClass} text-white shadow-sm hover:opacity-95 active:scale-[0.99]`
                : 'bg-neutral-200/80 text-neutral-500 dark:bg-neutral-800 dark:text-neutral-400 cursor-not-allowed'
          }`}
        >
          {isClaiming ? (
            <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
          ) : opts.isClaimed ? (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          ) : (
            <Gift className="h-4 w-4 shrink-0" />
          )}
          <span className="whitespace-normal break-words">
            {isClaiming
              ? t.questClaiming
              : opts.isClaimed
                ? t.questClaimedBadge
                : opts.isComplete
                  ? t.questClaimBtn(opts.rewardEmeralds)
                  : t.questLockedBtn}
          </span>
        </button>
      </div>
    )
  }

  return (
    <div id="quests-tab-content" className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-2 rounded-2xl bg-emerald-50/85 dark:bg-emerald-950/40 border border-emerald-200/70 dark:border-emerald-800/60 px-3.5 py-3 sm:px-4">
        <div className="min-w-0 flex-1">
          <p className="whitespace-normal break-words text-xs font-bold leading-snug text-emerald-900 dark:text-emerald-200">
            {t.questTitle}
          </p>
          <p className="mt-0.5 whitespace-normal break-words text-[11px] leading-relaxed text-emerald-700/90 dark:text-emerald-300/90">
            {t.questSubtitle}
          </p>
        </div>
        <span className="inline-flex items-center gap-1 rounded-full bg-white/90 dark:bg-neutral-900/90 border border-emerald-200 dark:border-emerald-800 px-3 py-1 text-xs font-bold text-emerald-700 dark:text-emerald-300 shrink-0">
          <span aria-hidden="true">❇️</span>
          <span className="tabular-nums">
            {(profile.emeralds ?? 0).toLocaleString()}
          </span>
        </span>
      </div>

      {renderSection({
        id: 'quests-daily-card',
        periodType: 'daily',
        title: t.questDailyTitle,
        subtitle: t.questDailySubtitle,
        rewardBadge: t.questDailyRewardBadge,
        rewardEmeralds: DAILY_QUEST_TARGETS.rewardEmeralds,
        items: dailyItems,
        isComplete: dailyComplete,
        isClaimed: Boolean(daily?.reward_claimed),
        accent: 'emerald',
      })}

      {renderSection({
        id: 'quests-weekly-card',
        periodType: 'weekly',
        title: t.questWeeklyTitle,
        subtitle: t.questWeeklySubtitle,
        rewardBadge: t.questWeeklyRewardBadge,
        rewardEmeralds: WEEKLY_QUEST_TARGETS.rewardEmeralds,
        items: weeklyItems,
        isComplete: weeklyComplete,
        isClaimed: Boolean(weekly?.reward_claimed),
        accent: 'violet',
      })}
    </div>
  )
}
