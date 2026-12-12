import {
  BookOpen,
  Check,
  Droplets,
  Dumbbell,
  Loader2,
  Lock,
  Moon,
  Plus,
  Sparkles,
  Sun,
  Trash2,
  Unlock,
} from 'lucide-react'
import { type FormEvent, useMemo, useState } from 'react'
import { usePreferences } from '../context/preferencesStore'
import {
  FREE_DAILY_HABIT_SLOTS,
  getAvailableStarterRoutineInputs,
  getEffectiveHabitSlots,
  getNextHabitSlotPrice,
  getPurchasedHabitSlots,
} from '../lib/dailyRoutines'
import { getLastNDays, getLocalDateString } from '../lib/date'
import type { DailyHabit, HabitInput, SurfaceMode, UserProfile } from '../types'

interface DailyHabitsCardProps {
  profile: UserProfile
  habits: DailyHabit[]
  isLoading: boolean
  surfaceMode: SurfaceMode
  onAddHabit: (input: HabitInput) => Promise<void>
  onToggleHabitDate: (habit: DailyHabit, dateStr: string) => void
  onDeleteHabit: (habit: DailyHabit) => void
  onSeedStarterHabits: () => Promise<void>
  onBuyHabitSlot: () => Promise<void>
}

const HABIT_ICONS = [
  { id: 'droplets', Icon: Droplets, labelTh: 'ดื่มน้ำ', labelEn: 'Water' },
  { id: 'dumbbell', Icon: Dumbbell, labelTh: 'ออกกำลังกาย', labelEn: 'Exercise' },
  { id: 'moon', Icon: Moon, labelTh: 'การนอน', labelEn: 'Sleep' },
  { id: 'book', Icon: BookOpen, labelTh: 'อ่านหนังสือ', labelEn: 'Read' },
  { id: 'sun', Icon: Sun, labelTh: 'รับแสงเช้า', labelEn: 'Morning' },
  { id: 'sparkles', Icon: Sparkles, labelTh: 'ทั่วไป', labelEn: 'General' },
] as const

function renderHabitIcon(iconId: string, className: string) {
  const found = HABIT_ICONS.find((item) => item.id === iconId)
  const IconComp = found ? found.Icon : Sparkles
  return <IconComp className={className} />
}

export function DailyHabitsCard({
  profile,
  habits,
  isLoading,
  surfaceMode,
  onAddHabit,
  onToggleHabitDate,
  onDeleteHabit,
  onSeedStarterHabits,
  onBuyHabitSlot,
}: DailyHabitsCardProps) {
  const { lang, t } = usePreferences()
  const todayStr = getLocalDateString()
  const [selectedDate, setSelectedDate] = useState<string>(todayStr)
  const [title, setTitle] = useState('')
  const [icon, setIcon] = useState('droplets')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isSeeding, setIsSeeding] = useState(false)
  const [isBuyingSlot, setIsBuyingSlot] = useState(false)

  const recentDays = useMemo(() => getLastNDays(7, lang), [lang])

  // Legacy accounts keep all K pre-existing habits as purchased slots + 10 free starter slots
  const effectiveSlots = getEffectiveHabitSlots(
    profile.daily_habit_slots,
    habits.length,
  )
  const purchasedSlots = getPurchasedHabitSlots(effectiveSlots)
  const remainingSlots = Math.max(0, effectiveSlots - habits.length)
  const isAtSlotLimit = habits.length >= effectiveSlots
  const nextSlotNumber = effectiveSlots + 1
  const nextSlotPrice = getNextHabitSlotPrice(effectiveSlots)
  const canAffordNextSlot = profile.credits >= nextSlotPrice

  const availableStarterRoutines = useMemo(
    () => getAvailableStarterRoutineInputs(habits, lang),
    [habits, lang],
  )

  const availableClassicPresets = useMemo(() => {
    const existingSet = new Set(habits.map((h) => h.title.trim().toLowerCase()))
    const starterSet = new Set(
      availableStarterRoutines.map((s) => s.title.trim().toLowerCase()),
    )
    return t.habitsPresetsList.filter((preset) => {
      const key = preset.title.trim().toLowerCase()
      return !existingSet.has(key) && !starterSet.has(key)
    })
  }, [habits, availableStarterRoutines, t.habitsPresetsList])

  const completedCount = useMemo(
    () =>
      habits.filter((h) => h.completed_dates.includes(selectedDate)).length,
    [habits, selectedDate],
  )
  const habitPercent =
    habits.length === 0 ? 0 : Math.round((completedCount / habits.length) * 100)

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    const clean = title.trim()
    if (!clean || isSubmitting || isAtSlotLimit) return

    setIsSubmitting(true)
    try {
      await onAddHabit({ title: clean, icon })
      setTitle('')
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleQuickPreset = async (preset: HabitInput) => {
    if (isSubmitting || isAtSlotLimit) return
    setIsSubmitting(true)
    try {
      await onAddHabit(preset)
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleSeed = async () => {
    setIsSeeding(true)
    try {
      await onSeedStarterHabits()
    } finally {
      setIsSeeding(false)
    }
  }

  const handleBuySlot = async () => {
    if (isBuyingSlot || !canAffordNextSlot) return
    setIsBuyingSlot(true)
    try {
      await onBuyHabitSlot()
    } finally {
      setIsBuyingSlot(false)
    }
  }

  const panelClass = surfaceMode === 'solid' ? 'glass-panel-solid' : 'glass-panel'

  return (
    <section
      aria-label={t.habitsAriaLabel}
      className={`${panelClass} rounded-2xl p-5 sm:p-6`}
    >
      {/* Header Row */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-[#C77D32]/15 text-[#B46B22] dark:bg-[#E09A4F]/20 dark:text-[#E7A965]">
              <Sparkles className="h-3.5 w-3.5" />
            </span>
            <h2 className="text-base font-semibold text-[#1e2326] dark:text-neutral-100">
              {t.habitsTitle}
            </h2>
            <span
              id="habits-slots-badge"
              className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold tabular-nums ${
                isAtSlotLimit
                  ? 'border-amber-400/60 bg-amber-100/80 text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/20 dark:text-amber-200'
                  : 'border-[#1e2326]/12 bg-white/70 text-[#4b5258] dark:border-white/15 dark:bg-white/[0.08] dark:text-neutral-200'
              }`}
            >
              {t.habitSlotsBadge(habits.length, effectiveSlots)}
            </span>
            {purchasedSlots > 0 && (
              <span
                id="habits-slots-breakdown"
                className="rounded-full border border-emerald-400/40 bg-emerald-50/85 px-2 py-0.5 text-[10px] font-semibold text-emerald-800 dark:border-emerald-400/30 dark:bg-emerald-500/15 dark:text-emerald-200 tabular-nums"
              >
                {t.habitSlotsBreakdown(FREE_DAILY_HABIT_SLOTS, purchasedSlots)}
              </span>
            )}
          </div>
          <p className="mt-0.5 text-xs text-[#4b5258] dark:text-neutral-300">
            {t.habitsSubtitle}
          </p>
        </div>

        {/* Daily Habits Completion Pill & Quick Unlock Slot */}
        <div className="flex flex-wrap items-center gap-2">
          {!isAtSlotLimit && (
            <button
              id="habits-header-buy-slot-btn"
              type="button"
              disabled={isBuyingSlot || !canAffordNextSlot}
              onClick={() => void handleBuySlot()}
              title={t.habitSlotLockedDesc(nextSlotNumber, nextSlotPrice)}
              className="inline-flex items-center gap-1 rounded-full border border-amber-400/50 bg-amber-50/85 px-2.5 py-1 text-[11px] font-semibold text-amber-900 transition hover:bg-amber-100 disabled:opacity-45 dark:border-amber-400/35 dark:bg-amber-500/15 dark:text-amber-200 dark:hover:bg-amber-500/25 cursor-pointer tabular-nums"
            >
              {isBuyingSlot ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : (
                <Unlock className="h-3 w-3" />
              )}
              <span>{t.habitBuyExtraSlotShort(nextSlotNumber, nextSlotPrice)}</span>
            </button>
          )}
          {selectedDate !== todayStr && (
            <button
              type="button"
              onClick={() => setSelectedDate(todayStr)}
              className="rounded-lg border border-[#1e2326]/15 bg-white/60 px-2.5 py-1 text-xs font-medium text-[#3b4248] transition hover:bg-white/85 dark:border-white/15 dark:bg-white/[0.08] dark:text-neutral-200 dark:hover:bg-white/[0.14] cursor-pointer"
            >
              {t.habitsBackToToday}
            </button>
          )}
          <div
            id="habits-summary-pill"
            className="inline-flex items-center gap-2 rounded-full border border-[#C77D32]/30 bg-[#FBF4EC]/85 px-3 py-1 text-xs font-semibold text-[#854A12] dark:border-[#E09A4F]/30 dark:bg-[#E09A4F]/18 dark:text-[#f2c184] tabular-nums"
          >
            <span>{t.habitsDoneCount(completedCount, habits.length)}</span>
            <span className="opacity-40">•</span>
            <span>{habitPercent}%</span>
          </div>
        </div>
      </div>

      {/* 7-Day Selector Strip */}
      <div className="mt-4 grid grid-cols-7 gap-1.5">
        {recentDays.map((day) => {
          const isSelected = day.dateStr === selectedDate
          const doneOnDay = habits.filter((h) =>
            h.completed_dates.includes(day.dateStr),
          ).length
          const allDoneOnDay = habits.length > 0 && doneOnDay === habits.length
          const someDoneOnDay = doneOnDay > 0 && doneOnDay < habits.length

          return (
            <button
              key={day.dateStr}
              type="button"
              onClick={() => setSelectedDate(day.dateStr)}
              aria-pressed={isSelected}
              className={`flex flex-col items-center rounded-xl border py-2 text-center transition cursor-pointer ${
                isSelected
                  ? 'border-[#C77D32] bg-[#C77D32] text-white shadow-xs dark:border-[#D98E3E] dark:bg-[#C77D32]'
                  : 'border-[#1e2326]/10 bg-white/50 text-[#2f3437] hover:bg-white/80 dark:border-white/10 dark:bg-white/[0.06] dark:text-neutral-200 dark:hover:bg-white/[0.12]'
              }`}
            >
              <span
                className={`text-[10px] font-medium ${
                  isSelected
                    ? 'text-white/90'
                    : 'text-[#555c63] dark:text-neutral-400'
                }`}
              >
                {day.isToday ? t.todayShort : day.weekdayShort}
              </span>
              <span className="mt-0.5 text-xs font-semibold tabular-nums">
                {day.dayNum}
              </span>
              <span
                className={`mt-1 h-1.5 w-1.5 rounded-full ${
                  allDoneOnDay
                    ? isSelected
                      ? 'bg-white'
                      : 'bg-[#26684C] dark:bg-[#57A77F]'
                    : someDoneOnDay
                      ? isSelected
                        ? 'bg-white/70'
                        : 'bg-[#D68D3E]'
                      : isSelected
                        ? 'bg-white/25'
                        : 'bg-[#1e2326]/15 dark:bg-white/15'
                }`}
              />
            </button>
          )
        })}
      </div>

      {/* Mini Progress Bar for Selected Day */}
      <div className="mt-3.5">
        <div
          role="progressbar"
          aria-label={t.habitsTitle}
          aria-valuenow={habitPercent}
          aria-valuemin={0}
          aria-valuemax={100}
          className="h-2 w-full overflow-hidden rounded-full bg-[#1e2326]/[0.11] dark:bg-white/[0.12]"
        >
          <div
            className="h-full rounded-full bg-[#D08738] transition-all duration-500 ease-out dark:bg-[#E8A554]"
            style={{ width: `${habitPercent}%` }}
          />
        </div>
      </div>

      {/* Add Daily Habit Form OR Slot-Limit Unlock Banner */}
      {isAtSlotLimit ? (
        <div
          id="habits-slot-locked-card"
          className="mt-4 flex flex-col gap-3 rounded-xl border border-amber-400/55 bg-amber-50/85 p-3.5 sm:flex-row sm:items-center sm:justify-between dark:border-amber-500/35 dark:bg-amber-950/35"
        >
          <div className="flex items-start gap-2.5">
            <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-amber-500/20 text-amber-800 dark:text-amber-300">
              <Lock className="h-4 w-4" />
            </span>
            <div>
              <p className="text-xs font-bold text-amber-950 dark:text-amber-100">
                {t.habitSlotLockedTitle} ({habits.length}/{effectiveSlots})
              </p>
              <p className="mt-0.5 text-[11px] text-amber-900/85 dark:text-amber-200/85">
                {t.habitSlotLockedDesc(nextSlotNumber, nextSlotPrice)}
              </p>
              {!canAffordNextSlot && (
                <p className="mt-1 text-[11px] font-semibold text-rose-700 dark:text-rose-300">
                  {t.xoInsufficientWarning(nextSlotPrice, profile.credits)}
                </p>
              )}
            </div>
          </div>

          <button
            id="habit-buy-slot-btn"
            type="button"
            disabled={isBuyingSlot || !canAffordNextSlot}
            onClick={() => void handleBuySlot()}
            className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:from-amber-600 hover:to-orange-600 disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer tabular-nums"
          >
            {isBuyingSlot ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Unlock className="h-3.5 w-3.5" />
            )}
            <span>
              {isBuyingSlot
                ? t.habitBuyingSlot
                : t.habitBuySlotBtn(nextSlotNumber, nextSlotPrice)}
            </span>
          </button>
        </div>
      ) : (
        <form
          onSubmit={handleSubmit}
          className="mt-4 rounded-xl border border-[#1e2326]/12 bg-white/55 p-2.5 transition focus-within:border-[#C77D32]/55 focus-within:bg-white/85 dark:border-white/12 dark:bg-white/[0.06] dark:focus-within:border-[#E09A4F]/55 dark:focus-within:bg-white/[0.1]"
        >
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="flex min-w-0 flex-1 items-center gap-2">
              {/* Compact Icon Picker */}
              <div className="flex shrink-0 items-center gap-0.5 rounded-lg bg-[#2f3437]/[0.04] p-0.5 dark:bg-white/[0.06]">
                {HABIT_ICONS.slice(0, 4).map((item) => {
                  const IconComp = item.Icon
                  const active = icon === item.id
                  return (
                    <button
                      key={item.id}
                      type="button"
                      title={lang === 'en' ? item.labelEn : item.labelTh}
                      onClick={() => setIcon(item.id)}
                      className={`rounded-md p-1.5 transition cursor-pointer ${
                        active
                          ? 'bg-white text-[#B46B22] shadow-2xs dark:bg-[#2a312e] dark:text-[#E7A965]'
                          : 'text-[#8b8e93] hover:text-[#2f3437] dark:text-[#888f8c] dark:hover:text-white'
                      }`}
                    >
                      <IconComp className="h-3.5 w-3.5" />
                    </button>
                  )
                })}
              </div>

              <input
                id="habit-add-input"
                type="text"
                placeholder={t.habitsAddPlaceholder}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full min-w-0 bg-transparent text-sm text-[#2f3437] placeholder-[#9b9a97] outline-none dark:text-[#eceeed] dark:placeholder-[#787e7b]"
              />
            </div>

            <button
              id="habit-add-submit"
              type="submit"
              disabled={!title.trim() || isSubmitting}
              className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg bg-[#B87028] px-3.5 py-1.5 text-xs font-medium text-white transition hover:bg-[#9F5F20] disabled:cursor-not-allowed disabled:opacity-45 dark:bg-[#C77D32] dark:hover:bg-[#B26D27] cursor-pointer"
            >
              {isSubmitting ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Plus className="h-3.5 w-3.5" />
              )}
              <span>{t.habitsAddButton}</span>
            </button>
          </div>
        </form>
      )}

      {/* 10 Free Starter Routines Quick-Add Strip (separate from legacy routines) */}
      {!isAtSlotLimit && habits.length > 0 && availableStarterRoutines.length > 0 && (
        <div
          id="habits-starter-routines-strip"
          className="mt-3 rounded-xl border border-emerald-400/35 bg-emerald-50/70 p-3 dark:border-emerald-500/25 dark:bg-emerald-950/25"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-emerald-900 dark:text-emerald-200">
              {t.habitStarterPresetsTitle}
            </span>
            <button
              id="habits-add-missing-starters-btn"
              type="button"
              disabled={isSeeding || isSubmitting}
              onClick={() => void handleSeed()}
              className="inline-flex items-center gap-1 rounded-full bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white shadow-xs transition hover:bg-emerald-700 disabled:opacity-50 dark:bg-emerald-500 dark:hover:bg-emerald-400 cursor-pointer tabular-nums"
            >
              {isSeeding ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : (
                <Sparkles className="h-3 w-3" />
              )}
              <span>
                {isSeeding
                  ? t.seedingTasks
                  : t.habitAddMissingStartersBtn(
                      Math.min(availableStarterRoutines.length, remainingSlots),
                    )}
              </span>
            </button>
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            {availableStarterRoutines.map((starter) => (
              <button
                key={starter.title}
                type="button"
                disabled={isSubmitting || isSeeding}
                onClick={() => void handleQuickPreset(starter)}
                className="rounded-full border border-emerald-500/25 bg-white/85 px-2.5 py-0.5 text-[11px] font-medium text-emerald-900 transition hover:border-emerald-500/60 hover:bg-white disabled:opacity-50 dark:border-emerald-400/25 dark:bg-white/[0.08] dark:text-emerald-100 dark:hover:border-emerald-400/55 dark:hover:bg-white/[0.14] cursor-pointer"
              >
                + {starter.title}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Preserved Classic Quick-Add Presets (usable whenever slots are available!) */}
      {!isAtSlotLimit && habits.length > 0 && availableClassicPresets.length > 0 && (
        <div
          id="habits-classic-presets-strip"
          className="mt-2.5 flex flex-wrap items-center gap-1.5"
        >
          <span className="text-[11px] font-medium text-[#6b6f76] dark:text-neutral-400">
            {t.habitClassicPresetsTitle}
          </span>
          {availableClassicPresets.map((preset) => (
            <button
              key={preset.title}
              type="button"
              disabled={isSubmitting}
              onClick={() => void handleQuickPreset(preset)}
              className="rounded-full border border-[#2f3437]/12 bg-white/75 px-2.5 py-0.5 text-[11px] font-medium text-[#3b4248] transition hover:border-[#C77D32]/50 hover:text-[#945619] disabled:opacity-50 dark:border-white/12 dark:bg-white/[0.06] dark:text-neutral-200 dark:hover:border-[#E09A4F]/50 dark:hover:text-[#EDB677] cursor-pointer"
            >
              + {preset.title}
            </button>
          ))}
        </div>
      )}

      {/* Habits Checklist */}
      <div className="mt-4">
        {isLoading ? (
          <div className="space-y-2 py-4">
            {[1, 2].map((i) => (
              <div
                key={i}
                className="h-11 animate-pulse rounded-xl bg-[#2f3437]/[0.06] dark:bg-white/[0.06]"
              />
            ))}
          </div>
        ) : habits.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-[#2f3437]/15 bg-white/40 px-5 py-8 text-center dark:border-white/12 dark:bg-white/[0.02]">
            <p className="text-sm font-semibold text-[#2f3437] dark:text-[#eceeed]">
              {t.habitsEmptyTitle}
            </p>
            <p className="mt-1 max-w-sm text-xs text-[#6b6f76] dark:text-[#a4aaa7]">
              {t.habitsEmptySub}
            </p>
            <button
              id="seed-starter-habits-btn"
              type="button"
              disabled={isSeeding}
              onClick={handleSeed}
              className="mt-3.5 inline-flex items-center gap-1.5 rounded-lg border border-[#C77D32]/30 bg-white px-3.5 py-2 text-xs font-medium text-[#945619] transition hover:bg-[#FBF4EC] disabled:opacity-50 dark:border-[#E09A4F]/30 dark:bg-white/[0.06] dark:text-[#EDB677] dark:hover:bg-white/[0.1] cursor-pointer"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>{isSeeding ? t.seedingTasks : t.habitSeed10Btn}</span>
            </button>

            {/* Quick Individual Classic Presets */}
            <div className="mt-4 flex flex-wrap items-center justify-center gap-1.5">
              <span className="text-[11px] text-[#8b8e93] dark:text-[#868c89]">
                {t.habitsQuickPresets}
              </span>
              {t.habitsPresetsList.map((preset) => (
                <button
                  key={preset.title}
                  type="button"
                  onClick={() => void handleQuickPreset(preset)}
                  className="rounded-full border border-[#2f3437]/10 bg-white/80 px-2.5 py-1 text-[11px] text-[#52565c] transition hover:border-[#C77D32]/40 hover:text-[#945619] dark:border-white/10 dark:bg-white/[0.05] dark:text-[#c9cecc] dark:hover:border-[#E09A4F]/40 dark:hover:text-[#EDB677] cursor-pointer"
                >
                  + {preset.title}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="divide-y divide-[#2f3437]/[0.06] dark:divide-white/[0.07]">
            {habits.map((habit) => {
              const isDoneSelected = habit.completed_dates.includes(selectedDate)
              const weeklyDoneCount = recentDays.filter((d) =>
                habit.completed_dates.includes(d.dateStr),
              ).length

              return (
                <div
                  key={habit.id}
                  className="group flex items-center gap-3 rounded-xl px-2.5 py-2.5 transition hover:bg-[#2f3437]/[0.035] dark:hover:bg-white/[0.04]"
                >
                  {/* Checkbox */}
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={isDoneSelected}
                    aria-label={habit.title}
                    onClick={() => onToggleHabitDate(habit, selectedDate)}
                    className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition-all duration-150 cursor-pointer ${
                      isDoneSelected
                        ? 'border-[#C77D32] bg-[#C77D32] text-white dark:border-[#D98E3E] dark:bg-[#D08738]'
                        : 'border-[#2f3437]/25 bg-white hover:border-[#C77D32] dark:border-white/25 dark:bg-white/[0.06] dark:hover:border-[#E09A4F]'
                    }`}
                  >
                    {isDoneSelected && <Check className="h-3.5 w-3.5 stroke-[2.7]" />}
                  </button>

                  {/* Icon + Habit Title */}
                  <button
                    type="button"
                    onClick={() => onToggleHabitDate(habit, selectedDate)}
                    className="flex min-w-0 flex-1 items-center gap-2.5 text-left cursor-pointer"
                  >
                    <span
                      className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg transition ${
                        isDoneSelected
                          ? 'bg-[#C77D32]/12 text-[#B46B22] dark:bg-[#E09A4F]/20 dark:text-[#EDB677]'
                          : 'bg-[#2f3437]/[0.05] text-[#6b6f76] dark:bg-white/[0.06] dark:text-[#a4aaa7]'
                      }`}
                    >
                      {renderHabitIcon(habit.icon, 'h-3.5 w-3.5')}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p
                        className={`truncate text-sm transition-colors ${
                          isDoneSelected
                            ? 'text-[#9b9a97] line-through decoration-[#9b9a97]/80 dark:text-[#787e7b]'
                            : 'font-medium text-[#2f3437] dark:text-[#eceeed]'
                        }`}
                      >
                        {habit.title}
                      </p>
                      <p className="text-[11px] text-[#8b8e93] dark:text-[#7e8582] tabular-nums">
                        {t.habitsStreakDays(weeklyDoneCount)}
                      </p>
                    </div>
                  </button>

                  {/* 7-day mini completion dots on desktop */}
                  <div
                    aria-hidden="true"
                    className="hidden items-center gap-1 sm:flex"
                  >
                    {recentDays.map((d) => {
                      const done = habit.completed_dates.includes(d.dateStr)
                      return (
                        <span
                          key={d.dateStr}
                          title={d.chartLabel}
                          className={`h-2 w-2 rounded-full transition ${
                            done
                              ? 'bg-[#D08738] dark:bg-[#E09A4F]'
                              : 'bg-[#2f3437]/10 dark:bg-white/12'
                          }`}
                        />
                      )
                    })}
                  </div>

                  {/* Delete Button */}
                  <button
                    type="button"
                    onClick={() => onDeleteHabit(habit)}
                    aria-label={t.habitsDeleteAria(habit.title)}
                    title={t.deleteTaskTitleTooltip}
                    className="rounded-lg p-1.5 text-[#6b6f76] opacity-85 transition hover:bg-red-50 hover:text-red-600 sm:opacity-0 sm:group-hover:opacity-100 sm:focus-within:opacity-100 dark:text-[#909794] dark:hover:bg-red-500/15 dark:hover:text-red-400 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              )
            })}
          </div>
        )}
      </div>
    </section>
  )
}
