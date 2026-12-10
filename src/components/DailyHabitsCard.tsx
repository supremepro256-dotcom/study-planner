import {
  BookOpen,
  Check,
  Droplets,
  Dumbbell,
  Loader2,
  Moon,
  Plus,
  Sparkles,
  Sun,
  Trash2,
} from 'lucide-react'
import { type FormEvent, useMemo, useState } from 'react'
import { usePreferences } from '../context/preferencesStore'
import { getLastNDays, getLocalDateString } from '../lib/date'
import type { DailyHabit, HabitInput, SurfaceMode } from '../types'

interface DailyHabitsCardProps {
  habits: DailyHabit[]
  isLoading: boolean
  surfaceMode: SurfaceMode
  onAddHabit: (input: HabitInput) => Promise<void>
  onToggleHabitDate: (habit: DailyHabit, dateStr: string) => void
  onDeleteHabit: (habit: DailyHabit) => void
  onSeedStarterHabits: () => Promise<void>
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
  habits,
  isLoading,
  surfaceMode,
  onAddHabit,
  onToggleHabitDate,
  onDeleteHabit,
  onSeedStarterHabits,
}: DailyHabitsCardProps) {
  const { lang, t } = usePreferences()
  const todayStr = getLocalDateString()
  const [selectedDate, setSelectedDate] = useState<string>(todayStr)
  const [title, setTitle] = useState('')
  const [icon, setIcon] = useState('droplets')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isSeeding, setIsSeeding] = useState(false)

  const recentDays = useMemo(() => getLastNDays(7, lang), [lang])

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
    if (!clean || isSubmitting) return

    setIsSubmitting(true)
    try {
      await onAddHabit({ title: clean, icon })
      setTitle('')
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleQuickPreset = async (preset: { title: string; icon: string }) => {
    if (isSubmitting) return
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

  const panelClass = surfaceMode === 'solid' ? 'glass-panel-solid' : 'glass-panel'

  return (
    <section
      aria-label={t.habitsAriaLabel}
      className={`${panelClass} rounded-2xl p-5 sm:p-6`}
    >
      {/* Header Row */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-[#C77D32]/15 text-[#B46B22] dark:bg-[#E09A4F]/20 dark:text-[#E7A965]">
              <Sparkles className="h-3.5 w-3.5" />
            </span>
            <h2 className="text-base font-semibold text-[#1e2326] dark:text-neutral-100">
              {t.habitsTitle}
            </h2>
          </div>
          <p className="mt-0.5 text-xs text-[#4b5258] dark:text-neutral-300">
            {t.habitsSubtitle}
          </p>
        </div>

        {/* Daily Habits Completion Pill */}
        <div className="flex items-center gap-2">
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

      {/* Add Daily Habit Inline Form */}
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
              <span>{isSeeding ? t.seedingTasks : t.habitsSeedButton}</span>
            </button>

            {/* Quick Individual Presets */}
            <div className="mt-4 flex flex-wrap items-center justify-center gap-1.5">
              <span className="text-[11px] text-[#8b8e93] dark:text-[#868c89]">
                {t.habitsQuickPresets}
              </span>
              {t.habitsPresetsList.map((preset) => (
                <button
                  key={preset.title}
                  type="button"
                  onClick={() => handleQuickPreset(preset)}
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
