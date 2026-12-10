import { Calendar, FileText, Loader2, Tag, X } from 'lucide-react'
import { type FormEvent, useEffect, useState } from 'react'
import { usePreferences } from '../context/preferencesStore'
import { getSubjectDisplayName } from '../lib/i18n'
import { DEFAULT_SUBJECTS } from '../lib/subjects'
import type { StudyTask, TaskInput } from '../types'

interface EditTaskModalProps {
  task: StudyTask
  existingSubjects: string[]
  onSave: (taskId: string, input: TaskInput) => Promise<void>
  onClose: () => void
}

export function EditTaskModal({
  task,
  existingSubjects,
  onSave,
  onClose,
}: EditTaskModalProps) {
  const { lang, t } = usePreferences()
  const [title, setTitle] = useState(task.title)
  const [subject, setSubject] = useState(task.subject || 'ทั่วไป')
  const [isCustomSubject, setIsCustomSubject] = useState(false)
  const [customSubject, setCustomSubject] = useState('')
  const [notes, setNotes] = useState(task.notes ?? '')
  const [dueDate, setDueDate] = useState(task.due_date ?? '')
  const [isSaving, setIsSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const subjectOptions = Array.from(
    new Set([...DEFAULT_SUBJECTS, ...existingSubjects, task.subject]),
  ).filter(Boolean)

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [onClose])

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    if (!title.trim()) {
      setError(
        lang === 'en'
          ? 'Please enter a study task title'
          : 'กรุณากรอกชื่อรายการอ่านหนังสือ',
      )
      return
    }

    const chosenSubject = isCustomSubject
      ? customSubject.trim() || 'ทั่วไป'
      : subject.trim() || 'ทั่วไป'

    setIsSaving(true)
    setError(null)
    try {
      await onSave(task.id, {
        title: title.trim(),
        subject: chosenSubject,
        notes: notes.trim(),
        due_date: dueDate || null,
      })
      onClose()
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : lang === 'en'
            ? 'Unable to save changes'
            : 'ไม่สามารถบันทึกการแก้ไขได้',
      )
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="edit-task-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div className="animate-modal-in w-full max-w-md rounded-2xl border border-[#2f3437]/10 bg-white p-6 shadow-2xl dark:border-white/12 dark:bg-[#1a1f1e]">
        <div className="mb-4 flex items-center justify-between">
          <h3
            id="edit-task-modal-title"
            className="text-base font-semibold text-[#2f3437] dark:text-[#eceeed]"
          >
            {t.editTaskModalTitle}
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.close}
            className="rounded-lg p-1.5 text-[#8b8e93] transition hover:bg-black/5 hover:text-[#2f3437] dark:hover:bg-white/10 dark:hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {error && (
          <p className="mb-3 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700 dark:bg-red-500/15 dark:text-red-300">
            {error}
          </p>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="edit-task-title"
              className="mb-1.5 block text-xs font-medium text-[#52565c] dark:text-[#b6bcba]"
            >
              {t.taskTitleLabel}
            </label>
            <input
              id="edit-task-title"
              type="text"
              autoFocus
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full rounded-xl border border-neutral-300 bg-white px-3.5 py-2.5 text-sm text-neutral-900 placeholder-neutral-400 outline-none transition focus:border-[#2e483b] focus:bg-white focus:ring-2 focus:ring-[#2e483b]/15 dark:border-neutral-700 dark:bg-neutral-800 dark:text-white dark:placeholder-neutral-400 dark:focus:border-[#4d9a76] dark:focus:bg-neutral-800"
            />
          </div>

          <div>
            <label
              htmlFor="edit-task-subject"
              className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-[#52565c] dark:text-[#b6bcba]"
            >
              <Tag className="h-3.5 w-3.5 text-[#8b8e93]" />
              <span>{t.subjectCategoryLabel}</span>
            </label>
            {isCustomSubject ? (
              <div className="flex gap-2">
                <input
                  id="edit-task-custom-subject"
                  type="text"
                  placeholder={t.customSubjectPlaceholder}
                  value={customSubject}
                  onChange={(e) => setCustomSubject(e.target.value)}
                  className="flex-1 rounded-xl border border-[#2e483b]/40 bg-white px-3.5 py-2 text-sm text-neutral-900 placeholder-neutral-400 outline-none dark:border-[#4d9a76]/40 dark:bg-neutral-800 dark:text-white dark:placeholder-neutral-400"
                />
                <button
                  type="button"
                  onClick={() => {
                    setIsCustomSubject(false)
                    setCustomSubject('')
                  }}
                  className="rounded-xl border border-[#2f3437]/12 px-3 py-2 text-xs text-[#6b6f76] hover:bg-[#f7f6f3] dark:border-white/12 dark:text-[#a4aaa7] dark:hover:bg-white/10 cursor-pointer"
                >
                  {t.back}
                </button>
              </div>
            ) : (
              <select
                id="edit-task-subject"
                value={subject}
                onChange={(e) => {
                  if (e.target.value === '__custom__') {
                    setIsCustomSubject(true)
                  } else {
                    setSubject(e.target.value)
                  }
                }}
                className="w-full rounded-xl border border-neutral-300 bg-white px-3.5 py-2.5 text-sm text-neutral-900 outline-none transition focus:border-[#2e483b] focus:bg-white dark:border-neutral-700 dark:bg-neutral-800 dark:text-white dark:focus:border-[#4d9a76] dark:focus:bg-neutral-800 cursor-pointer"
              >
                {subjectOptions.map((item) => (
                  <option key={item} value={item}>
                    {getSubjectDisplayName(item, lang)}
                  </option>
                ))}
                <option value="__custom__">{t.addNewSubjectOption}</option>
              </select>
            )}
          </div>

          <div>
            <label
              htmlFor="edit-task-notes"
              className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-[#52565c] dark:text-[#b6bcba]"
            >
              <FileText className="h-3.5 w-3.5 text-[#8b8e93]" />
              <span>{t.notesLabel}</span>
            </label>
            <textarea
              id="edit-task-notes"
              rows={2}
              placeholder={t.notesModalPlaceholder}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full resize-none rounded-xl border border-neutral-300 bg-white px-3.5 py-2 text-sm text-neutral-900 placeholder-neutral-400 outline-none transition focus:border-[#2e483b] focus:bg-white dark:border-neutral-700 dark:bg-neutral-800 dark:text-white dark:placeholder-neutral-400 dark:focus:border-[#4d9a76] dark:focus:bg-neutral-800"
            />
          </div>

          <div>
            <label
              htmlFor="edit-task-due-date"
              className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-[#52565c] dark:text-[#b6bcba]"
            >
              <Calendar className="h-3.5 w-3.5 text-[#8b8e93]" />
              <span>{t.dueDateLabel}</span>
            </label>
            <div className="flex items-center gap-2">
              <input
                id="edit-task-due-date"
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="flex-1 rounded-xl border border-neutral-300 bg-white px-3.5 py-2 text-sm text-neutral-900 outline-none transition focus:border-[#2e483b] focus:bg-white dark:border-neutral-700 dark:bg-neutral-800 dark:text-white dark:focus:border-[#4d9a76] dark:focus:bg-neutral-800 dark:[color-scheme:dark]"
              />
              {dueDate && (
                <button
                  type="button"
                  onClick={() => setDueDate('')}
                  className="rounded-xl border border-[#2f3437]/12 px-3 py-2 text-xs text-[#6b6f76] hover:bg-[#f7f6f3] dark:border-white/12 dark:text-[#a4aaa7] dark:hover:bg-white/10 cursor-pointer"
                >
                  {t.clearDate}
                </button>
              )}
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-[#2f3437]/12 px-4 py-2 text-sm font-medium text-[#52565c] transition hover:bg-[#f7f6f3] dark:border-white/12 dark:text-[#a4aaa7] dark:hover:bg-white/10 cursor-pointer"
            >
              {t.cancel}
            </button>
            <button
              id="edit-task-save-btn"
              type="submit"
              disabled={isSaving}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#2e483b] px-4 py-2 text-sm font-medium text-white transition hover:bg-[#243a2f] disabled:opacity-60 dark:bg-[#3f765b] dark:hover:bg-[#34644d] cursor-pointer"
            >
              {isSaving && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>{t.saveChanges}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
