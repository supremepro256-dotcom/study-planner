import {
  BookOpen,
  ChevronDown,
  ChevronRight,
  FolderKanban,
  List,
  Search,
  Sparkles,
  X,
} from 'lucide-react'
import { useMemo, useState } from 'react'
import { getSubjectStyle } from '../lib/subjects'
import type {
  StudyTask,
  SurfaceMode,
  TaskFilterStatus,
  TaskInput,
  TaskViewMode,
} from '../types'
import { QuickAddTask } from './QuickAddTask'
import { TaskItem } from './TaskItem'

interface TaskListProps {
  tasks: StudyTask[]
  isLoading: boolean
  surfaceMode: SurfaceMode
  selectedSubject: string
  onSelectSubject: (subject: string) => void
  onAddTask: (input: TaskInput) => Promise<void>
  onToggleTask: (task: StudyTask) => void
  onEditTask: (task: StudyTask) => void
  onDeleteTask: (task: StudyTask) => void
  onSeedStarterTasks: () => Promise<void>
}

export function TaskList({
  tasks,
  isLoading,
  surfaceMode,
  selectedSubject,
  onSelectSubject,
  onAddTask,
  onToggleTask,
  onEditTask,
  onDeleteTask,
  onSeedStarterTasks,
}: TaskListProps) {
  const [searchQuery, setSearchQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState<TaskFilterStatus>('all')
  const [viewMode, setViewMode] = useState<TaskViewMode>('grouped')
  const [collapsedSubjects, setCollapsedSubjects] = useState<Record<string, boolean>>({})
  const [isSeeding, setIsSeeding] = useState(false)

  // Distinct subjects present in user's tasks
  const subjectsWithCounts = useMemo(() => {
    const counts = new Map<string, number>()
    for (const task of tasks) {
      const subj = task.subject.trim() || 'ทั่วไป'
      counts.set(subj, (counts.get(subj) ?? 0) + 1)
    }
    return Array.from(counts.entries())
      .map(([name, count]) => ({
        name,
        count,
        style: getSubjectStyle(name),
      }))
      .sort((a, b) => a.name.localeCompare(b.name, 'th'))
  }, [tasks])

  const existingSubjectNames = useMemo(
    () => subjectsWithCounts.map((item) => item.name),
    [subjectsWithCounts],
  )

  const filteredTasks = useMemo(() => {
    const query = searchQuery.trim().toLowerCase()
    return tasks
      .filter((task) => {
        if (selectedSubject !== 'ทั้งหมด' && task.subject !== selectedSubject) {
          return false
        }
        if (statusFilter === 'pending' && task.is_completed) return false
        if (statusFilter === 'completed' && !task.is_completed) return false
        if (query) {
          const hay = `${task.title} ${task.subject} ${task.notes}`.toLowerCase()
          return hay.includes(query)
        }
        return true
      })
      .sort((a, b) => {
        // Pending tasks first, then newest created
        if (a.is_completed !== b.is_completed) {
          return a.is_completed ? 1 : -1
        }
        return b.created_at.localeCompare(a.created_at)
      })
  }, [tasks, selectedSubject, statusFilter, searchQuery])

  const groupedTasks = useMemo(() => {
    const map = new Map<string, StudyTask[]>()
    for (const task of filteredTasks) {
      const subj = task.subject.trim() || 'ทั่วไป'
      const list = map.get(subj) ?? []
      list.push(task)
      map.set(subj, list)
    }

    return Array.from(map.entries())
      .map(([subject, items]) => {
        const doneCount = items.filter((t) => t.is_completed).length
        return {
          subject,
          items,
          doneCount,
          percent: Math.round((doneCount / items.length) * 100),
          style: getSubjectStyle(subject),
        }
      })
      .sort((a, b) => a.subject.localeCompare(b.subject, 'th'))
  }, [filteredTasks])

  const toggleCollapseSubject = (subject: string) => {
    setCollapsedSubjects((prev) => ({
      ...prev,
      [subject]: !prev[subject],
    }))
  }

  const handleSeed = async () => {
    setIsSeeding(true)
    try {
      await onSeedStarterTasks()
    } finally {
      setIsSeeding(false)
    }
  }

  const hasActiveFilters =
    selectedSubject !== 'ทั้งหมด' || statusFilter !== 'all' || searchQuery.trim() !== ''

  const panelClass = surfaceMode === 'solid' ? 'glass-panel-solid' : 'glass-panel'

  return (
    <section
      aria-label="รายการอ่านหนังสือแยกตามหมวดหมู่วิชา"
      className={`${panelClass} rounded-2xl p-5 sm:p-6`}
    >
      {/* Workspace Header */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-[#2f3437]">
            แผนการอ่านหนังสือของคุณ
          </h2>
          <p className="mt-0.5 text-xs text-[#6b6f76]">
            ติ๊กถูกเมื่ออ่านจบเพื่ออัปเดตกราฟความก้าวหน้าแบบเรียลไทม์
          </p>
        </div>

        {/* View Toggle (Grouped by Subject vs Flat List) */}
        <div className="inline-flex rounded-lg bg-[#2f3437]/[0.05] p-0.5 text-xs">
          <button
            id="view-mode-grouped"
            type="button"
            onClick={() => setViewMode('grouped')}
            className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 font-medium transition cursor-pointer ${
              viewMode === 'grouped'
                ? 'bg-white text-[#2f3437] shadow-2xs'
                : 'text-[#6b6f76] hover:text-[#2f3437]'
            }`}
          >
            <FolderKanban className="h-3.5 w-3.5" />
            <span>แยกตามวิชา</span>
          </button>
          <button
            id="view-mode-list"
            type="button"
            onClick={() => setViewMode('list')}
            className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 font-medium transition cursor-pointer ${
              viewMode === 'list'
                ? 'bg-white text-[#2f3437] shadow-2xs'
                : 'text-[#6b6f76] hover:text-[#2f3437]'
            }`}
          >
            <List className="h-3.5 w-3.5" />
            <span>รายการทั้งหมด</span>
          </button>
        </div>
      </div>

      {/* Inline Quick-Add Composer */}
      <QuickAddTask
        existingSubjects={existingSubjectNames}
        defaultSubject={selectedSubject}
        onAddTask={onAddTask}
      />

      {/* Search & Status Toolbar */}
      {tasks.length > 0 && (
        <div className="mt-4 space-y-3">
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
            {/* Search Input */}
            <div className="relative flex-1 sm:max-w-xs">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#9b9a97]" />
              <input
                id="task-search-input"
                type="text"
                placeholder="ค้นหารายการอ่านหนังสือ..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full rounded-lg border border-[#2f3437]/10 bg-white/75 py-1.5 pl-8 pr-8 text-xs text-[#2f3437] placeholder-[#9b9a97] outline-none transition focus:border-[#2e483b] focus:bg-white"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="ล้างคำค้นหา"
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-[#8b8e93] hover:text-[#2f3437] cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            {/* Status Segmented Filter */}
            <div className="inline-flex self-start rounded-lg bg-[#2f3437]/[0.05] p-0.5 text-xs sm:self-auto">
              {(
                [
                  { id: 'all', label: 'ทั้งหมด' },
                  { id: 'pending', label: 'ยังไม่เสร็จ' },
                  { id: 'completed', label: 'เสร็จแล้ว' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  id={`filter-status-${tab.id}`}
                  type="button"
                  onClick={() => setStatusFilter(tab.id)}
                  className={`rounded-md px-3 py-1 font-medium transition cursor-pointer ${
                    statusFilter === tab.id
                      ? 'bg-white text-[#2f3437] shadow-2xs'
                      : 'text-[#6b6f76] hover:text-[#2f3437]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {/* Subject Filter Pills */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => onSelectSubject('ทั้งหมด')}
              className={`shrink-0 rounded-full px-3 py-1 text-xs font-medium transition cursor-pointer ${
                selectedSubject === 'ทั้งหมด'
                  ? 'bg-[#2e483b] text-white'
                  : 'bg-[#2f3437]/[0.05] text-[#52565c] hover:bg-[#2f3437]/[0.1]'
              }`}
            >
              ทั้งหมด ({tasks.length})
            </button>
            {subjectsWithCounts.map((item) => {
              const isSelected = selectedSubject === item.name
              return (
                <button
                  key={item.name}
                  type="button"
                  onClick={() =>
                    onSelectSubject(isSelected ? 'ทั้งหมด' : item.name)
                  }
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium transition cursor-pointer ${
                    isSelected
                      ? 'bg-[#2e483b] text-white'
                      : 'bg-[#2f3437]/[0.05] text-[#52565c] hover:bg-[#2f3437]/[0.1]'
                  }`}
                >
                  <span
                    className={`h-2 w-2 rounded-full ${
                      isSelected ? 'bg-white' : item.style.dot
                    }`}
                  />
                  <span>{item.name}</span>
                  <span className="opacity-70 tabular-nums">({item.count})</span>
                </button>
              )
            })}
          </div>
        </div>
      )}

      {/* Task Content Area */}
      <div className="mt-5">
        {isLoading ? (
          <div className="space-y-2.5 py-6">
            {[1, 2, 3].map((idx) => (
              <div
                key={idx}
                className="h-12 animate-pulse rounded-xl bg-[#2f3437]/[0.06]"
              />
            ))}
          </div>
        ) : tasks.length === 0 ? (
          /* First-time Empty State */
          <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-[#2f3437]/15 bg-white/40 px-6 py-12 text-center">
            <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-[#2e483b]/10 text-[#2e483b]">
              <BookOpen className="h-5 w-5" />
            </div>
            <h3 className="text-sm font-semibold text-[#2f3437]">
              ยังไม่มีรายการอ่านหนังสือ
            </h3>
            <p className="mt-1 max-w-xs text-xs leading-relaxed text-[#6b6f76]">
              พิมพ์หัวข้อที่อยากอ่านในช่องด้านบนแล้วเลือกหมวดวิชา หรือลองเพิ่มชุดตัวอย่างเพื่อเริ่มต้นได้ทันที
            </p>
            <button
              id="seed-starter-tasks-btn"
              type="button"
              disabled={isSeeding}
              onClick={handleSeed}
              className="mt-4 inline-flex items-center gap-1.5 rounded-lg border border-[#2e483b]/20 bg-white px-3.5 py-2 text-xs font-medium text-[#2e483b] transition hover:bg-[#eef3f0] disabled:opacity-50 cursor-pointer"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>
                {isSeeding ? 'กำลังเพิ่มตัวอย่าง...' : 'เพิ่มตัวอย่างแผนการอ่าน 3 รายการ'}
              </span>
            </button>
          </div>
        ) : filteredTasks.length === 0 ? (
          /* Filtered Empty State */
          <div className="flex flex-col items-center justify-center rounded-xl bg-[#2f3437]/[0.03] px-6 py-10 text-center">
            <p className="text-sm font-medium text-[#2f3437]">
              ไม่พบรายการที่ตรงกับตัวกรอง
            </p>
            <p className="mt-1 text-xs text-[#6b6f76]">
              ลองเปลี่ยนคำค้นหาหรือเลือกดูทุกรายการ
            </p>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('')
                  setStatusFilter('all')
                  onSelectSubject('ทั้งหมด')
                }}
                className="mt-3 rounded-lg border border-[#2f3437]/12 bg-white px-3 py-1.5 text-xs font-medium text-[#2f3437] transition hover:bg-[#f7f6f3] cursor-pointer"
              >
                ล้างตัวกรองทั้งหมด
              </button>
            )}
          </div>
        ) : viewMode === 'grouped' ? (
          /* Grouped by Subject View (Notion-style collapsible sections) */
          <div className="space-y-5">
            {groupedTasks.map((group) => {
              const isCollapsed = Boolean(collapsedSubjects[group.subject])
              return (
                <div key={group.subject}>
                  <button
                    type="button"
                    onClick={() => toggleCollapseSubject(group.subject)}
                    className="mb-1.5 flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left transition hover:bg-[#2f3437]/[0.04] cursor-pointer"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      {isCollapsed ? (
                        <ChevronRight className="h-4 w-4 text-[#8b8e93] shrink-0" />
                      ) : (
                        <ChevronDown className="h-4 w-4 text-[#8b8e93] shrink-0" />
                      )}
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-xs font-semibold ${group.style.bg} ${group.style.text}`}
                      >
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${group.style.dot}`}
                        />
                        {group.subject}
                      </span>
                      <span className="text-xs text-[#8b8e93] tabular-nums">
                        {group.doneCount}/{group.items.length} เสร็จแล้ว
                      </span>
                    </div>

                    {/* Subtle per-subject mini progress indicator */}
                    <div className="hidden items-center gap-2 sm:flex">
                      <div className="h-1.5 w-20 overflow-hidden rounded-full bg-[#2f3437]/[0.08]">
                        <div
                          className="h-full rounded-full transition-all duration-300"
                          style={{
                            width: `${group.percent}%`,
                            backgroundColor: group.style.chartColor,
                          }}
                        />
                      </div>
                      <span className="w-8 text-right text-[11px] font-medium text-[#6b6f76] tabular-nums">
                        {group.percent}%
                      </span>
                    </div>
                  </button>

                  {!isCollapsed && (
                    <div className="divide-y divide-[#2f3437]/[0.06] border-l-2 border-[#2f3437]/[0.07] pl-2 sm:ml-2 sm:pl-3">
                      {group.items.map((task) => (
                        <TaskItem
                          key={task.id}
                          task={task}
                          showSubjectBadge={false}
                          onToggle={onToggleTask}
                          onEdit={onEditTask}
                          onDelete={onDeleteTask}
                        />
                      ))}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        ) : (
          /* Flat List View */
          <div className="divide-y divide-[#2f3437]/[0.06]">
            {filteredTasks.map((task) => (
              <TaskItem
                key={task.id}
                task={task}
                showSubjectBadge={true}
                onToggle={onToggleTask}
                onEdit={onEditTask}
                onDelete={onDeleteTask}
              />
            ))}
          </div>
        )}
      </div>
    </section>
  )
}
