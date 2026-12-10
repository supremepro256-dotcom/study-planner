import { Calendar, Check, Pencil, Trash2 } from 'lucide-react'
import { usePreferences } from '../context/preferencesStore'
import { formatDueDate } from '../lib/date'
import { getSubjectDisplayName } from '../lib/i18n'
import { getSubjectStyle } from '../lib/subjects'
import type { StudyTask } from '../types'

interface TaskItemProps {
  task: StudyTask
  showSubjectBadge?: boolean
  onToggle: (task: StudyTask) => void
  onEdit: (task: StudyTask) => void
  onDelete: (task: StudyTask) => void
}

export function TaskItem({
  task,
  showSubjectBadge = false,
  onToggle,
  onEdit,
  onDelete,
}: TaskItemProps) {
  const { lang, t } = usePreferences()
  const subjectStyle = getSubjectStyle(task.subject)
  const dueInfo = task.due_date ? formatDueDate(task.due_date, lang) : null

  return (
    <div className="group flex items-start gap-3 rounded-xl px-2.5 py-2.5 transition hover:bg-[#2f3437]/[0.035] dark:hover:bg-white/[0.04]">
      {/* Minimalist Tactile Checkbox */}
      <button
        type="button"
        role="checkbox"
        aria-checked={task.is_completed}
        aria-label={task.title}
        onClick={() => onToggle(task)}
        className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition-all duration-150 cursor-pointer ${
          task.is_completed
            ? 'border-[#2E6F53] bg-[#2E6F53] text-white dark:border-[#4D9A76] dark:bg-[#4D9A76]'
            : 'border-[#2f3437]/25 bg-white hover:border-[#2E6F53] dark:border-white/25 dark:bg-white/[0.06] dark:hover:border-[#4D9A76]'
        }`}
      >
        {task.is_completed && <Check className="h-3.5 w-3.5 stroke-[2.7]" />}
      </button>

      {/* Main Content */}
      <div className="min-w-0 flex-1">
        <button
          type="button"
          onClick={() => onToggle(task)}
          className="block w-full text-left cursor-pointer"
        >
          <p
            className={`text-sm leading-relaxed transition-colors ${
              task.is_completed
                ? 'text-[#6c7379] line-through decoration-[#6c7379]/80 dark:text-neutral-400'
                : 'font-medium text-[#1e2326] dark:text-neutral-100'
            }`}
          >
            {task.title}
          </p>
        </button>

        {/* Optional Notes & Metadata */}
        {(task.notes || dueInfo || showSubjectBadge) && (
          <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs">
            {showSubjectBadge && (
              <span
                className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium ${subjectStyle.bg} ${subjectStyle.text}`}
              >
                <span className={`h-1.5 w-1.5 rounded-full ${subjectStyle.dot}`} />
                {getSubjectDisplayName(subjectStyle.name, lang)}
              </span>
            )}

            {dueInfo && (
              <span
                className={`inline-flex items-center gap-1 text-[11px] ${
                  task.is_completed
                    ? 'text-[#747b81] dark:text-neutral-400'
                    : dueInfo.tone === 'overdue'
                      ? 'font-medium text-[#b5472f] dark:text-[#f09681]'
                      : dueInfo.tone === 'today'
                        ? 'font-medium text-[#1f6246] dark:text-[#75c79e]'
                        : 'text-[#4b5258] dark:text-neutral-300'
                }`}
              >
                <Calendar className="h-3 w-3" />
                <span>{dueInfo.label}</span>
              </span>
            )}

            {task.notes && (
              <span
                className={`max-w-full truncate text-xs ${
                  task.is_completed
                    ? 'text-[#747b81] line-through dark:text-neutral-400'
                    : 'text-[#4b5258] dark:text-neutral-300'
                }`}
              >
                {task.notes}
              </span>
            )}
          </div>
        )}
      </div>

      {/* Row Actions */}
      <div className="flex shrink-0 items-center gap-1 opacity-85 transition-opacity sm:opacity-0 sm:group-hover:opacity-100 sm:focus-within:opacity-100">
        <button
          type="button"
          onClick={() => onEdit(task)}
          aria-label={`${t.editTaskTitleTooltip} ${task.title}`}
          title={t.editTaskTitleTooltip}
          className="rounded-lg p-1.5 text-[#6b6f76] transition hover:bg-[#2f3437]/[0.07] hover:text-[#2f3437] dark:text-[#909794] dark:hover:bg-white/[0.1] dark:hover:text-white cursor-pointer"
        >
          <Pencil className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={() => onDelete(task)}
          aria-label={`${t.deleteTaskTitleTooltip} ${task.title}`}
          title={t.deleteTaskTitleTooltip}
          className="rounded-lg p-1.5 text-[#6b6f76] transition hover:bg-red-50 hover:text-red-600 dark:text-[#909794] dark:hover:bg-red-500/15 dark:hover:text-red-400 cursor-pointer"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  )
}
