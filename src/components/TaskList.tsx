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
import { usePreferences } from '../context/preferencesStore'
import { getSubjectDisplayName } from '../lib/i18n'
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
  const { lang, t } = usePreferences()
  const [searchQuery, setSearchQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState<TaskFilterStatus>('all')
  const [viewMode, setViewMode] = useState<TaskViewMode>('grouped')
  const [collapsedSubjects, setCollapsedSubjects] = useState<
    Record<string, boolean>
  >({})
  const [isSeeding, setIsSeeding] = useState(false)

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
          const displaySubj = getSubjectDisplayName(task.subject, lang)
          const hay =
            `${task.title} ${task.subject} ${displaySubj} ${task.notes}`.toLowerCase()
          return hay.includes(query)
        }
        return true
      })
      .sort((a, b) => {
        if (a.is_completed !== b.is_completed) {
          return a.is_completed ? 1 : -1
        }
        return b.created_at.localeCompare(a.created_at)
      })
  }, [tasks, selectedSubject, statusFilter, searchQuery, lang])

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
        const doneCount = items.filter((item) => item.is_completed).length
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
    selectedSubject !== 'ทั้งหมด' ||
    statusFilter !== 'all' ||
    searchQuery.trim() !== ''

  const panelClass = surfaceMode === 'solid' ? 'glass-panel-solid' : 'glass-panel'

  return (
    <section
      aria-label={t.tasksAriaLabel}
      className={`${panelClass} rounded-2xl p-5 sm:p-6`}
    >
      {/* Workspace Header */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-[#1e2326] dark:text-neutral-100">
            {t.tasksHeading}
          </h2>
          <p className="mt-0.5 text-xs text-[#4b5258] dark:text-neutral-300">
            {t.tasksSubtitle}
          </p>
        </div>

        {/* View Toggle (Grouped by Subject vs Flat List) */}
        <div className="inline-flex rounded-lg bg-[#1e2326]/[0.07] p-0.5 text-xs dark:bg-white/[0.08]">
          <button
            id="view-mode-grouped"
            type="button"
            onClick={() => setViewMode('grouped')}
            className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 font-medium transition cursor-pointer ${
              viewMode === 'grouped'
                ? 'bg-white/90 text-[#1e2326] shadow-2xs dark:bg-neutral-800 dark:text-neutral-100'
                : 'text-[#4b5258] hover:text-[#1e2326] dark:text-neutral-300 dark:hover:text-white'
            }`}
          >
            <FolderKanban className="h-3.5 w-3.5" />
            <span>{t.viewGrouped}</span>
          </button>
          <button
            id="view-mode-list"
            type="button"
            onClick={() => setViewMode('list')}
            className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 font-medium transition cursor-pointer ${
              viewMode === 'list'
                ? 'bg-white/90 text-[#1e2326] shadow-2xs dark:bg-neutral-800 dark:text-neutral-100'
                : 'text-[#4b5258] hover:text-[#1e2326] dark:text-neutral-300 dark:hover:text-white'
            }`}
          >
            <List className="h-3.5 w-3.5" />
            <span>{t.viewList}</span>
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
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#5c636a] dark:text-neutral-400" />
              <input
                id="task-search-input"
                type="text"
                placeholder={t.searchPlaceholder}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full rounded-lg border border-[#1e2326]/12 bg-white/75 py-1.5 pl-8 pr-8 text-xs text-neutral-900 placeholder-neutral-400 outline-none transition focus:border-[#2e483b] focus:bg-white dark:border-neutral-700 dark:bg-neutral-800/90 dark:text-white dark:placeholder-neutral-400 dark:focus:border-[#4d9a76] dark:focus:bg-neutral-800"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label={t.clearSearch}
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-[#8b8e93] hover:text-[#2f3437] dark:hover:text-white cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            {/* Status Segmented Filter */}
            <div className="inline-flex self-start rounded-lg bg-[#2f3437]/[0.05] p-0.5 text-xs dark:bg-white/[0.06] sm:self-auto">
              {(
                [
                  { id: 'all', label: t.filterAll },
                  { id: 'pending', label: t.filterPending },
                  { id: 'completed', label: t.filterCompleted },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  id={`filter-status-${tab.id}`}
                  type="button"
                  onClick={() => setStatusFilter(tab.id)}
                  className={`rounded-md px-3 py-1 font-medium transition cursor-pointer ${
                    statusFilter === tab.id
                      ? 'bg-white text-[#2f3437] shadow-2xs dark:bg-[#2a312e] dark:text-[#eceeed]'
                      : 'text-[#6b6f76] hover:text-[#2f3437] dark:text-[#a4aaa7] dark:hover:text-white'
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
                  ? 'bg-[#2e483b] text-white dark:bg-[#3f765b]'
                  : 'bg-[#2f3437]/[0.05] text-[#52565c] hover:bg-[#2f3437]/[0.1] dark:bg-white/[0.06] dark:text-[#c9cecc] dark:hover:bg-white/[0.11]'
              }`}
            >
              {t.filterAll} ({tasks.length})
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
                      ? 'bg-[#2e483b] text-white dark:bg-[#3f765b]'
                      : 'bg-[#2f3437]/[0.05] text-[#52565c] hover:bg-[#2f3437]/[0.1] dark:bg-white/[0.06] dark:text-[#c9cecc] dark:hover:bg-white/[0.11]'
                  }`}
                >
                  <span
                    className={`h-2 w-2 rounded-full ${
                      isSelected ? 'bg-white' : item.style.dot
                    }`}
                  />
                  <span>{getSubjectDisplayName(item.name, lang)}</span>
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
                className="h-12 animate-pulse rounded-xl bg-[#2f3437]/[0.06] dark:bg-white/[0.06]"
              />
            ))}
          </div>
        ) : tasks.length === 0 ? (
          /* First-time Empty State */
          <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-[#2f3437]/15 bg-white/40 px-6 py-12 text-center dark:border-white/12 dark:bg-white/[0.02]">
            <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-[#2e483b]/10 text-[#2e483b] dark:bg-[#4d9a76]/20 dark:text-[#7ccba4]">
              <BookOpen className="h-5 w-5" />
            </div>
            <h3 className="text-sm font-semibold text-[#2f3437] dark:text-[#eceeed]">
              {t.emptyTasksTitle}
            </h3>
            <p className="mt-1 max-w-xs text-xs leading-relaxed text-[#6b6f76] dark:text-[#a4aaa7]">
              {t.emptyTasksSub}
            </p>
            <button
              id="seed-starter-tasks-btn"
              type="button"
              disabled={isSeeding}
              onClick={handleSeed}
              className="mt-4 inline-flex items-center gap-1.5 rounded-lg border border-[#2e483b]/20 bg-white px-3.5 py-2 text-xs font-medium text-[#2e483b] transition hover:bg-[#eef3f0] disabled:opacity-50 dark:border-[#4d9a76]/30 dark:bg-white/[0.06] dark:text-[#86d1ab] dark:hover:bg-white/[0.1] cursor-pointer"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>{isSeeding ? t.seedingTasks : t.seedTasksBtn}</span>
            </button>
          </div>
        ) : filteredTasks.length === 0 ? (
          /* Filtered Empty State */
          <div className="flex flex-col items-center justify-center rounded-xl bg-[#2f3437]/[0.03] px-6 py-10 text-center dark:bg-white/[0.03]">
            <p className="text-sm font-medium text-[#2f3437] dark:text-[#eceeed]">
              {t.noMatchTitle}
            </p>
            <p className="mt-1 text-xs text-[#6b6f76] dark:text-[#a4aaa7]">
              {t.noMatchSub}
            </p>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('')
                  setStatusFilter('all')
                  onSelectSubject('ทั้งหมด')
                }}
                className="mt-3 rounded-lg border border-[#2f3437]/12 bg-white px-3 py-1.5 text-xs font-medium text-[#2f3437] transition hover:bg-[#f7f6f3] dark:border-white/12 dark:bg-white/[0.07] dark:text-[#eceeed] dark:hover:bg-white/[0.12] cursor-pointer"
              >
                {t.clearAllFilters}
              </button>
            )}
          </div>
        ) : viewMode === 'grouped' ? (
          /* Grouped by Subject View */
          <div className="space-y-5">
            {groupedTasks.map((group) => {
              const isCollapsed = Boolean(collapsedSubjects[group.subject])
              return (
                <div key={group.subject}>
                  <button
                    type="button"
                    onClick={() => toggleCollapseSubject(group.subject)}
                    className="mb-1.5 flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left transition hover:bg-[#2f3437]/[0.04] dark:hover:bg-white/[0.05] cursor-pointer"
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
                        {getSubjectDisplayName(group.subject, lang)}
                      </span>
                      <span className="text-xs text-[#8b8e93] dark:text-[#868c89] tabular-nums">
                        {group.doneCount}/{group.items.length} {t.doneSuffix}
                      </span>
                    </div>

                    <div className="hidden items-center gap-2 sm:flex">
                      <div className="h-1.5 w-20 overflow-hidden rounded-full bg-[#2f3437]/[0.08] dark:bg-white/[0.1]">
                        <div
                          className="h-full rounded-full transition-all duration-300"
                          style={{
                            width: `${group.percent}%`,
                            backgroundColor: group.style.chartColor,
                          }}
                        />
                      </div>
                      <span className="w-8 text-right text-[11px] font-medium text-[#6b6f76] dark:text-[#989f9c] tabular-nums">
                        {group.percent}%
                      </span>
                    </div>
                  </button>

                  {!isCollapsed && (
                    <div className="divide-y divide-[#2f3437]/[0.06] border-l-2 border-[#2f3437]/[0.07] pl-2 dark:divide-white/[0.07] dark:border-white/[0.08] sm:ml-2 sm:pl-3">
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
          <div className="divide-y divide-[#2f3437]/[0.06] dark:divide-white/[0.07]">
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
