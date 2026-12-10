import { CheckCircle2, Circle, Layers } from 'lucide-react'
import { useMemo } from 'react'
import {
  Area,
  Bar,
  CartesianGrid,
  Cell,
  ComposedChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { usePreferences } from '../context/preferencesStore'
import { getLastNDays, getLocalDateString } from '../lib/date'
import { getSubjectDisplayName } from '../lib/i18n'
import { getSubjectStyle } from '../lib/subjects'
import type { DailyHabit, StudyTask, SurfaceMode } from '../types'

interface ProgressOverviewProps {
  tasks: StudyTask[]
  habits: DailyHabit[]
  surfaceMode: SurfaceMode
  selectedSubject: string
  onSelectSubject: (subject: string) => void
}

interface ChartSlice {
  name: string
  value: number
  color: string
}

export function ProgressOverview({
  tasks,
  habits,
  surfaceMode,
  selectedSubject,
  onSelectSubject,
}: ProgressOverviewProps) {
  const { isDark, lang, t } = usePreferences()
  const todayStr = getLocalDateString()

  const totalTasks = tasks.length
  const completedTasks = useMemo(
    () => tasks.filter((task) => task.is_completed).length,
    [tasks],
  )
  const remainingTasks = totalTasks - completedTasks
  const studyPercent =
    totalTasks === 0 ? 0 : Math.round((completedTasks / totalTasks) * 100)

  const totalHabits = habits.length
  const completedHabitsToday = useMemo(
    () => habits.filter((h) => h.completed_dates.includes(todayStr)).length,
    [habits, todayStr],
  )
  const habitsPercentToday =
    totalHabits === 0 ? 0 : Math.round((completedHabitsToday / totalHabits) * 100)

  const combinedOverallPercent = useMemo(() => {
    if (totalTasks > 0 && totalHabits > 0) {
      return Math.round((studyPercent + habitsPercentToday) / 2)
    }
    if (totalTasks > 0) return studyPercent
    if (totalHabits > 0) return habitsPercentToday
    return 0
  }, [totalTasks, totalHabits, studyPercent, habitsPercentToday])

  // Existing Donut Chart data (Study Planner)
  const donutData: ChartSlice[] = useMemo(() => {
    const emptyColor = isDark ? '#303634' : '#E6E4DF'
    const doneColor = isDark ? '#4D9A76' : '#2E6F53'
    if (totalTasks === 0) {
      return [{ name: t.noTasksChartLabel, value: 1, color: emptyColor }]
    }
    return [
      { name: t.completedChartLabel, value: completedTasks, color: doneColor },
      { name: t.pendingChartLabel, value: remainingTasks, color: emptyColor },
    ]
  }, [totalTasks, completedTasks, remainingTasks, isDark, t])

  // Overlaid 7-day comparison data (Study % vs Daily Habits %)
  const comparisonData = useMemo(() => {
    const days = getLastNDays(7, lang)

    return days.map((day) => {
      const dayHabitsPct =
        totalHabits === 0
          ? 0
          : Math.round(
              (habits.filter((h) => h.completed_dates.includes(day.dateStr))
                .length /
                totalHabits) *
                100,
            )

      let dayStudyPct = 0
      if (day.isToday) {
        dayStudyPct = studyPercent
      } else {
        const existedByDay = tasks.filter(
          (task) => task.created_at.slice(0, 10) <= day.dateStr,
        )
        if (existedByDay.length > 0) {
          const doneByDay = existedByDay.filter((task) => {
            if (!task.is_completed) return false
            const doneDate = (task.completed_at ?? task.updated_at).slice(0, 10)
            return doneDate <= day.dateStr
          }).length
          dayStudyPct = Math.round((doneByDay / existedByDay.length) * 100)
        }
      }

      return {
        label: day.chartLabel,
        study: dayStudyPct,
        habits: dayHabitsPct,
      }
    })
  }, [tasks, habits, totalHabits, studyPercent, lang])

  const subjectSummary = useMemo(() => {
    const map = new Map<string, { total: number; completed: number }>()
    for (const task of tasks) {
      const subj = task.subject.trim() || 'ทั่วไป'
      const prev = map.get(subj) ?? { total: 0, completed: 0 }
      prev.total += 1
      if (task.is_completed) prev.completed += 1
      map.set(subj, prev)
    }

    return Array.from(map.entries())
      .map(([name, counts]) => ({
        name,
        total: counts.total,
        completed: counts.completed,
        percent: Math.round((counts.completed / counts.total) * 100),
        style: getSubjectStyle(name),
      }))
      .sort((a, b) => b.total - a.total)
  }, [tasks])

  const encouragementText = useMemo(() => {
    if (totalTasks === 0) return t.encouragementEmpty
    if (studyPercent === 100) return t.encouragement100
    if (studyPercent >= 70) return t.encouragementHigh
    if (studyPercent >= 30) return t.encouragementMid
    return t.encouragementStart
  }, [totalTasks, studyPercent, t])

  const panelClass = surfaceMode === 'solid' ? 'glass-panel-solid' : 'glass-panel'

  // Recharts theme-aware colors
  const studyColor = isDark ? '#4D9A76' : '#2E6F53'
  const habitsColor = isDark ? '#E5A04E' : '#C97E2C'
  const gridStroke = isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(47, 52, 55, 0.08)'
  const axisColor = isDark ? '#989f9c' : '#7a7e85'
  const tooltipStyle = {
    backgroundColor: isDark ? 'rgba(24, 29, 27, 0.96)' : 'rgba(255, 255, 255, 0.96)',
    border: isDark
      ? '1px solid rgba(255, 255, 255, 0.12)'
      : '1px solid rgba(47, 52, 55, 0.1)',
    borderRadius: '12px',
    fontSize: '12px',
    color: isDark ? '#eceeed' : '#2f3437',
    boxShadow: '0 8px 24px -6px rgba(0, 0, 0, 0.2)',
    padding: '8px 12px',
  }

  return (
    <section
      aria-label={t.progressAriaLabel}
      className={`${panelClass} rounded-2xl p-5 sm:p-6 space-y-6`}
    >
      {/* Part 1: Existing Study Donut Chart + Progress Bar + Subject Breakdown */}
      <div className="flex flex-col items-center gap-6 sm:flex-row sm:items-center sm:gap-8">
        {/* Real-time Recharts Donut Chart */}
        <div className="relative flex h-[156px] w-[156px] shrink-0 items-center justify-center">
          <PieChart width={156} height={156}>
            <Pie
              data={donutData}
              dataKey="value"
              nameKey="name"
              cx="50%"
              cy="50%"
              innerRadius={53}
              outerRadius={71}
              startAngle={90}
              endAngle={-270}
              stroke="none"
              cornerRadius={totalTasks === 0 ? 0 : 6}
              paddingAngle={completedTasks > 0 && remainingTasks > 0 ? 3 : 0}
              isAnimationActive={true}
              animationDuration={450}
            >
              {donutData.map((entry) => (
                <Cell key={entry.name} fill={entry.color} />
              ))}
            </Pie>
            {totalTasks > 0 && (
              <Tooltip
                formatter={(value, name) => [
                  `${value} ${t.itemsUnit}`,
                  String(name),
                ]}
                contentStyle={tooltipStyle}
                itemStyle={{ color: isDark ? '#eceeed' : '#2f3437' }}
              />
            )}
          </PieChart>

          {/* Center Percentage Readout */}
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
            <span
              id="progress-donut-percent"
              className="text-3xl font-semibold tracking-tight text-[#2f3437] dark:text-[#eceeed] tabular-nums"
            >
              {studyPercent}%
            </span>
            <span className="mt-0.5 text-[11px] font-medium text-[#6b6f76] dark:text-[#a4aaa7]">
              {t.successLabel}
            </span>
          </div>
        </div>

        {/* Right: Progress Bar + Clean Stats + Per-subject breakdown */}
        <div className="w-full min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-[#2f3437] dark:text-[#eceeed]">
                {t.progressHeading}
              </h2>
              <p className="mt-0.5 text-xs text-[#6b6f76] dark:text-[#a4aaa7]">
                {encouragementText}
              </p>
            </div>
            <span
              id="progress-bar-label"
              className="text-sm font-semibold text-[#2e483b] dark:text-[#68b58f] tabular-nums"
            >
              {completedTasks} / {totalTasks} {t.itemsUnit}
            </span>
          </div>

          {/* Animated Linear Progress Bar */}
          <div className="mt-3.5">
            <div
              role="progressbar"
              aria-label={t.progressHeading}
              aria-valuenow={studyPercent}
              aria-valuemin={0}
              aria-valuemax={100}
              className="h-2.5 w-full overflow-hidden rounded-full bg-[#2f3437]/[0.08] dark:bg-white/[0.08]"
            >
              <div
                className="h-full rounded-full bg-[#2E6F53] transition-all duration-500 ease-out dark:bg-[#4D9A76]"
                style={{ width: `${studyPercent}%` }}
              />
            </div>
          </div>

          {/* Clean Inline Summary Metrics */}
          <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-[#52565c] dark:text-[#a4aaa7]">
            <div className="flex items-center gap-1.5">
              <CheckCircle2 className="h-3.5 w-3.5 text-[#2E6F53] dark:text-[#57A77F]" />
              <span>
                {t.completedStat}{' '}
                <strong className="font-semibold text-[#2f3437] dark:text-[#eceeed] tabular-nums">
                  {completedTasks}
                </strong>{' '}
                {t.itemsUnit}
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <Circle className="h-3.5 w-3.5 text-[#9b9a97] dark:text-[#787e7b]" />
              <span>
                {t.remainingStat}{' '}
                <strong className="font-semibold text-[#2f3437] dark:text-[#eceeed] tabular-nums">
                  {remainingTasks}
                </strong>{' '}
                {t.itemsUnit}
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <Layers className="h-3.5 w-3.5 text-[#6b6f76] dark:text-[#989f9c]" />
              <span>
                {t.subjectsStat}{' '}
                <strong className="font-semibold text-[#2f3437] dark:text-[#eceeed] tabular-nums">
                  {subjectSummary.length}
                </strong>
                {t.subjectsUnit ? ` ${t.subjectsUnit}` : ''}
              </span>
            </div>
          </div>

          {/* Subject Breakdown Chips (click to filter) */}
          {subjectSummary.length > 0 && (
            <div className="mt-4 border-t border-[#2f3437]/8 pt-3.5 dark:border-white/8">
              <div className="flex flex-wrap gap-2">
                {subjectSummary.slice(0, 6).map((item) => {
                  const isActive = selectedSubject === item.name
                  return (
                    <button
                      key={item.name}
                      type="button"
                      onClick={() =>
                        onSelectSubject(isActive ? 'ทั้งหมด' : item.name)
                      }
                      className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs transition cursor-pointer ${
                        isActive
                          ? 'bg-[#2e483b] text-white dark:bg-[#4c8c6d]'
                          : 'bg-[#2f3437]/[0.04] text-[#3d4246] hover:bg-[#2f3437]/[0.08] dark:bg-white/[0.06] dark:text-[#cdd2d0] dark:hover:bg-white/[0.11]'
                      }`}
                    >
                      <span
                        className={`h-2 w-2 rounded-full ${
                          isActive ? 'bg-white' : item.style.dot
                        }`}
                      />
                      <span className="max-w-[110px] truncate font-medium">
                        {getSubjectDisplayName(item.name, lang)}
                      </span>
                      <span
                        className={`tabular-nums ${
                          isActive
                            ? 'text-white/80'
                            : 'text-[#6b6f76] dark:text-[#989f9c]'
                        }`}
                      >
                        {item.completed}/{item.total}
                      </span>
                    </button>
                  )
                })}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Part 2: Overlaid ComposedChart Comparing Study % vs Daily Habits % + Combined % */}
      <div className="border-t border-[#2f3437]/8 pt-5 dark:border-white/10">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
          <div>
            <h3
              id="overlaid-chart-title"
              className="text-sm font-semibold text-[#2f3437] dark:text-[#eceeed]"
            >
              {t.comparisonTitle}
            </h3>
            <p className="mt-0.5 text-xs text-[#6b6f76] dark:text-[#a4aaa7]">
              {t.comparisonSubtitle}
            </p>
          </div>

          {/* Summary Percentage Strip (Combined + Study + Daily Habits) */}
          <div className="flex flex-wrap items-center gap-2 text-xs tabular-nums">
            <div
              id="combined-overall-percent"
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#2f3437]/10 bg-[#f7f6f3] px-2.5 py-1 font-semibold text-[#2f3437] dark:border-white/12 dark:bg-white/[0.07] dark:text-[#eceeed]"
            >
              <span className="text-[#6b6f76] dark:text-[#a4aaa7] font-medium">
                {t.combinedOverallLabel}:
              </span>
              <span>{combinedOverallPercent}%</span>
            </div>

            <div className="inline-flex items-center gap-1.5 rounded-lg bg-[#2E6F53]/10 px-2.5 py-1 font-medium text-[#245942] dark:bg-[#4D9A76]/18 dark:text-[#78C7A0]">
              <span className="h-2 w-2 rounded-xs bg-[#2E6F53] dark:bg-[#4D9A76]" />
              <span>{t.studySeriesLabel}</span>
              <strong className="font-semibold">{studyPercent}%</strong>
            </div>

            <div className="inline-flex items-center gap-1.5 rounded-lg bg-[#C97E2C]/12 px-2.5 py-1 font-medium text-[#945619] dark:bg-[#E5A04E]/18 dark:text-[#EDB677]">
              <span className="h-2 w-2 rounded-full bg-[#C97E2C] dark:bg-[#E5A04E]" />
              <span>{t.habitsSeriesLabel}</span>
              <strong className="font-semibold">{habitsPercentToday}%</strong>
            </div>
          </div>
        </div>

        {/* Overlaid Recharts ComposedChart (Bar + Translucent Area) */}
        <div
          id="overlaid-comparison-chart"
          className="mt-4 h-[205px] w-full min-w-0"
        >
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart
              data={comparisonData}
              margin={{ top: 8, right: 10, left: -12, bottom: 0 }}
            >
              <defs>
                <linearGradient
                  id="habitsOverlayGradient"
                  x1="0"
                  y1="0"
                  x2="0"
                  y2="1"
                >
                  <stop
                    offset="5%"
                    stopColor={habitsColor}
                    stopOpacity={isDark ? 0.36 : 0.3}
                  />
                  <stop offset="95%" stopColor={habitsColor} stopOpacity={0.03} />
                </linearGradient>
              </defs>
              <CartesianGrid
                strokeDasharray="3 3"
                vertical={false}
                stroke={gridStroke}
              />
              <XAxis
                dataKey="label"
                axisLine={false}
                tickLine={false}
                tick={{ fill: axisColor, fontSize: 11 }}
                dy={6}
              />
              <YAxis
                domain={[0, 100]}
                ticks={[0, 25, 50, 75, 100]}
                axisLine={false}
                tickLine={false}
                tick={{ fill: axisColor, fontSize: 11 }}
                tickFormatter={(value: number) => `${value}%`}
              />
              <Tooltip
                cursor={{
                  fill: isDark
                    ? 'rgba(255, 255, 255, 0.04)'
                    : 'rgba(47, 52, 55, 0.04)',
                }}
                formatter={(value, name) => [`${value}%`, String(name)]}
                contentStyle={tooltipStyle}
                labelStyle={{
                  fontWeight: 600,
                  marginBottom: '4px',
                  color: isDark ? '#eceeed' : '#2f3437',
                }}
              />
              <Bar
                dataKey="study"
                name={t.studySeriesLabel}
                fill={studyColor}
                fillOpacity={isDark ? 0.72 : 0.76}
                radius={[6, 6, 0, 0]}
                maxBarSize={28}
                animationDuration={450}
              />
              <Area
                type="monotone"
                dataKey="habits"
                name={t.habitsSeriesLabel}
                stroke={habitsColor}
                strokeWidth={2.4}
                fill="url(#habitsOverlayGradient)"
                dot={{
                  r: 3.5,
                  fill: habitsColor,
                  strokeWidth: 2,
                  stroke: isDark ? '#181d1b' : '#ffffff',
                }}
                activeDot={{ r: 5 }}
                animationDuration={450}
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </div>
    </section>
  )
}
