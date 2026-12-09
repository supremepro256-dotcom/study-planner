import { Calendar, Check, Pencil, Trash2 } from 'lucide-react'
import { formatThaiDueDate } from '../lib/date'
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
  const subjectStyle = getSubjectStyle(task.subject)
  const dueInfo = task.due_date ? formatThaiDueDate(task.due_date) : null

  return (
    <div className="group flex items-start gap-3 rounded-xl px-2.5 py-2.5 transition hover:bg-[#2f3437]/[0.035]">
      {/* Minimalist Tactile Checkbox */}
      <button
        type="button"
        role="checkbox"
        aria-checked={task.is_completed}
        aria-label={
          task.is_completed
            ? `ยกเลิกเครื่องหมายเสร็จแล้วสำหรับ ${task.title}`
            : `ทำเครื่องหมายเสร็จแล้วสำหรับ ${task.title}`
        }
        onClick={() => onToggle(task)}
        className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition-all duration-150 cursor-pointer ${
          task.is_completed
            ? 'border-[#2E6F53] bg-[#2E6F53] text-white'
            : 'border-[#2f3437]/25 bg-white hover:border-[#2E6F53]'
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
                ? 'text-[#9b9a97] line-through decoration-[#9b9a97]/80'
                : 'font-medium text-[#2f3437]'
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
                {subjectStyle.name}
              </span>
            )}

            {dueInfo && (
              <span
                className={`inline-flex items-center gap-1 text-[11px] ${
                  task.is_completed
                    ? 'text-[#a3a29e]'
                    : dueInfo.tone === 'overdue'
                      ? 'font-medium text-[#b5523b]'
                      : dueInfo.tone === 'today'
                        ? 'font-medium text-[#2E6F53]'
                        : 'text-[#6b6f76]'
                }`}
              >
                <Calendar className="h-3 w-3" />
                <span>{dueInfo.label}</span>
              </span>
            )}

            {task.notes && (
              <span
                className={`max-w-full truncate text-xs ${
                  task.is_completed ? 'text-[#a8a7a3] line-through' : 'text-[#6b6f76]'
                }`}
              >
                {task.notes}
              </span>
            )}
          </div>
        )}
      </div>

      {/* Row Actions (touch-friendly on mobile, subtle hover reveal on desktop) */}
      <div className="flex shrink-0 items-center gap-1 opacity-85 transition-opacity sm:opacity-0 sm:group-hover:opacity-100 sm:focus-within:opacity-100">
        <button
          type="button"
          onClick={() => onEdit(task)}
          aria-label={`แก้ไขรายการ ${task.title}`}
          title="แก้ไขรายการ"
          className="rounded-lg p-1.5 text-[#6b6f76] transition hover:bg-[#2f3437]/[0.07] hover:text-[#2f3437] cursor-pointer"
        >
          <Pencil className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={() => onDelete(task)}
          aria-label={`ลบรายการ ${task.title}`}
          title="ลบรายการ"
          className="rounded-lg p-1.5 text-[#6b6f76] transition hover:bg-red-50 hover:text-red-600 cursor-pointer"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  )
}
