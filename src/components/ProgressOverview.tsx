import { CheckCircle2, Circle, Layers } from 'lucide-react'
import { useMemo } from 'react'
import { Cell, Pie, PieChart, Tooltip } from 'recharts'
import { getSubjectStyle } from '../lib/subjects'
import type { StudyTask, SurfaceMode } from '../types'

interface ProgressOverviewProps {
  tasks: StudyTask[]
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
  surfaceMode,
  selectedSubject,
  onSelectSubject,
}: ProgressOverviewProps) {
  const total = tasks.length
  const completed = useMemo(
    () => tasks.filter((task) => task.is_completed).length,
    [tasks],
  )
  const remaining = total - completed
  const percentage = total === 0 ? 0 : Math.round((completed / total) * 100)

  const chartData: ChartSlice[] = useMemo(() => {
    if (total === 0) {
      return [{ name: 'ยังไม่มีรายการ', value: 1, color: '#E8E6E1' }]
    }
    return [
      { name: 'อ่านเสร็จแล้ว', value: completed, color: '#2E6F53' },
      { name: 'ยังไม่เสร็จ', value: remaining, color: '#E6E4DF' },
    ]
  }, [total, completed, remaining])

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
    if (total === 0) return 'เริ่มต้นเพิ่มรายการอ่านหนังสือรายการแรกของคุณได้เลย'
    if (percentage === 100) return 'ยอดเยี่ยมมาก! อ่านครบทุกรายการที่วางแผนไว้แล้ว'
    if (percentage >= 70) return 'ใกล้ถึงเป้าหมายแล้ว อีกนิดเดียวก็จะครบทั้งหมด'
    if (percentage >= 30) return 'กำลังไปได้สวย ค่อยๆ เก็บทีละหัวข้ออย่างสม่ำเสมอ'
    return 'เริ่มต้นทีละรายการเล็กๆ ความสม่ำเสมอคือกุญแจสำคัญ'
  }, [total, percentage])

  const panelClass = surfaceMode === 'solid' ? 'glass-panel-solid' : 'glass-panel'

  return (
    <section
      aria-label="ภาพรวมความก้าวหน้าการอ่านหนังสือ"
      className={`${panelClass} rounded-2xl p-5 sm:p-6`}
    >
      <div className="flex flex-col items-center gap-6 sm:flex-row sm:items-center sm:gap-8">
        {/* Real-time Recharts Donut Chart */}
        <div className="relative flex h-[156px] w-[156px] shrink-0 items-center justify-center">
          <PieChart width={156} height={156}>
            <Pie
              data={chartData}
              dataKey="value"
              nameKey="name"
              cx="50%"
              cy="50%"
              innerRadius={53}
              outerRadius={71}
              startAngle={90}
              endAngle={-270}
              stroke="none"
              cornerRadius={total === 0 ? 0 : 6}
              paddingAngle={completed > 0 && remaining > 0 ? 3 : 0}
              isAnimationActive={true}
              animationDuration={450}
            >
              {chartData.map((entry) => (
                <Cell key={entry.name} fill={entry.color} />
              ))}
            </Pie>
            {total > 0 && (
              <Tooltip
                formatter={(value, name) => [`${value} รายการ`, String(name)]}
                contentStyle={{
                  backgroundColor: 'rgba(255, 255, 255, 0.96)',
                  border: '1px solid rgba(47, 52, 55, 0.1)',
                  borderRadius: '12px',
                  fontSize: '12px',
                  color: '#2f3437',
                  boxShadow: '0 8px 20px -6px rgba(0, 0, 0, 0.12)',
                  padding: '6px 10px',
                }}
              />
            )}
          </PieChart>

          {/* Center Percentage Readout */}
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
            <span
              id="progress-donut-percent"
              className="text-3xl font-semibold tracking-tight text-[#2f3437] tabular-nums"
            >
              {percentage}%
            </span>
            <span className="mt-0.5 text-[11px] font-medium text-[#6b6f76]">
              ความสำเร็จ
            </span>
          </div>
        </div>

        {/* Right: Progress Bar + Clean Stats + Per-subject breakdown */}
        <div className="w-full min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-[#2f3437]">
                ความคืบหน้าการอ่านหนังสือ
              </h2>
              <p className="mt-0.5 text-xs text-[#6b6f76]">{encouragementText}</p>
            </div>
            <span
              id="progress-bar-label"
              className="text-sm font-semibold text-[#2e483b] tabular-nums"
            >
              {completed} / {total} รายการ
            </span>
          </div>

          {/* Animated Linear Progress Bar */}
          <div className="mt-3.5">
            <div
              role="progressbar"
              aria-label="เปอร์เซ็นต์ความสำเร็จการอ่านหนังสือ"
              aria-valuenow={percentage}
              aria-valuemin={0}
              aria-valuemax={100}
              className="h-2.5 w-full overflow-hidden rounded-full bg-[#2f3437]/[0.08]"
            >
              <div
                className="h-full rounded-full bg-[#2E6F53] transition-all duration-500 ease-out"
                style={{ width: `${percentage}%` }}
              />
            </div>
          </div>

          {/* Clean Inline Summary Metrics */}
          <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-[#52565c]">
            <div className="flex items-center gap-1.5">
              <CheckCircle2 className="h-3.5 w-3.5 text-[#2E6F53]" />
              <span>
                เสร็จแล้ว <strong className="font-semibold text-[#2f3437] tabular-nums">{completed}</strong> รายการ
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <Circle className="h-3.5 w-3.5 text-[#9b9a97]" />
              <span>
                คงเหลือ <strong className="font-semibold text-[#2f3437] tabular-nums">{remaining}</strong> รายการ
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <Layers className="h-3.5 w-3.5 text-[#6b6f76]" />
              <span>
                หมวดวิชา <strong className="font-semibold text-[#2f3437] tabular-nums">{subjectSummary.length}</strong> วิชา
              </span>
            </div>
          </div>

          {/* Subject Breakdown Chips (click to filter) */}
          {subjectSummary.length > 0 && (
            <div className="mt-4 border-t border-[#2f3437]/8 pt-3.5">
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
                          ? 'bg-[#2e483b] text-white'
                          : 'bg-[#2f3437]/[0.04] text-[#3d4246] hover:bg-[#2f3437]/[0.08]'
                      }`}
                    >
                      <span
                        className={`h-2 w-2 rounded-full ${
                          isActive ? 'bg-white' : item.style.dot
                        }`}
                      />
                      <span className="max-w-[110px] truncate font-medium">
                        {item.name}
                      </span>
                      <span
                        className={`tabular-nums ${
                          isActive ? 'text-white/80' : 'text-[#6b6f76]'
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
    </section>
  )
}
