import {
  Calendar,
  ChevronDown,
  ChevronUp,
  FileText,
  Loader2,
  Plus,
} from 'lucide-react'
import { type FormEvent, useState } from 'react'
import { usePreferences } from '../context/preferencesStore'
import { getSubjectDisplayName } from '../lib/i18n'
import { DEFAULT_SUBJECTS } from '../lib/subjects'
import type { TaskInput } from '../types'

interface QuickAddTaskProps {
  existingSubjects: string[]
  defaultSubject?: string
  onAddTask: (input: TaskInput) => Promise<void>
}

export function QuickAddTask({
  existingSubjects,
  defaultSubject,
  onAddTask,
}: QuickAddTaskProps) {
  const { lang, t } = usePreferences()
  const [title, setTitle] = useState('')
  const [subject, setSubject] = useState(
    defaultSubject && defaultSubject !== 'ทั้งหมด' ? defaultSubject : 'คณิตศาสตร์',
  )
  const [customSubject, setCustomSubject] = useState('')
  const [isCustomSubject, setIsCustomSubject] = useState(false)
  const [showDetails, setShowDetails] = useState(false)
  const [notes, setNotes] = useState('')
  const [dueDate, setDueDate] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)

  const subjectOptions = Array.from(
    new Set([...DEFAULT_SUBJECTS, ...existingSubjects]),
  )

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    const cleanTitle = title.trim()
    if (!cleanTitle || isSubmitting) return

    const chosenSubject = isCustomSubject
      ? customSubject.trim() || 'ทั่วไป'
      : subject.trim() || 'ทั่วไป'

    setIsSubmitting(true)
    try {
      await onAddTask({
        title: cleanTitle,
        subject: chosenSubject,
        notes: notes.trim(),
        due_date: dueDate || null,
      })
      setTitle('')
      setNotes('')
      setDueDate('')
      if (isCustomSubject && customSubject.trim()) {
        setSubject(customSubject.trim())
        setCustomSubject('')
        setIsCustomSubject(false)
      }
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="rounded-xl border border-[#1e2326]/12 bg-white/55 p-3 transition focus-within:border-[#2e483b]/45 focus-within:bg-white/85 focus-within:shadow-xs dark:border-white/12 dark:bg-white/[0.06] dark:focus-within:border-[#4d9a76]/55 dark:focus-within:bg-white/[0.1]"
    >
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
        {/* Title Input */}
        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#2e483b]/12 text-[#2e483b] dark:bg-[#4d9a76]/22 dark:text-[#86d8b0]">
            <Plus className="h-4 w-4" />
          </div>
          <input
            id="quick-add-title"
            type="text"
            placeholder={t.quickAddPlaceholder}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="w-full min-w-0 bg-transparent text-sm text-[#1e2326] placeholder-[#687076] outline-none dark:text-neutral-100 dark:placeholder-neutral-400"
          />
        </div>

        {/* Subject Picker + Submit */}
        <div className="flex flex-wrap items-center gap-2 sm:flex-nowrap">
          {isCustomSubject ? (
            <div className="flex w-full items-center gap-1.5 sm:w-auto">
              <input
                id="quick-add-custom-subject"
                type="text"
                autoFocus
                placeholder={t.customSubjectPlaceholder}
                value={customSubject}
                onChange={(e) => setCustomSubject(e.target.value)}
                className="flex-1 rounded-lg border border-[#2e483b]/30 bg-white px-2.5 py-1.5 text-xs text-[#2f3437] outline-none dark:border-[#4d9a76]/40 dark:bg-[#232927] dark:text-[#eceeed] sm:w-36"
              />
              <button
                type="button"
                onClick={() => {
                  setIsCustomSubject(false)
                  setCustomSubject('')
                }}
                className="rounded-lg px-2 py-1.5 text-xs text-[#6b6f76] hover:bg-black/5 dark:text-[#a4aaa7] dark:hover:bg-white/10 cursor-pointer"
              >
                {t.cancel}
              </button>
            </div>
          ) : (
            <select
              id="quick-add-subject"
              aria-label={t.subjectCategoryLabel}
              value={subject}
              onChange={(e) => {
                if (e.target.value === '__custom__') {
                  setIsCustomSubject(true)
                } else {
                  setSubject(e.target.value)
                }
              }}
              className="w-full rounded-lg border border-[#2f3437]/12 bg-[#f7f6f3] px-2.5 py-1.5 text-xs font-medium text-[#2f3437] outline-none transition hover:bg-[#efeee9] focus:border-[#2e483b] dark:border-white/12 dark:bg-[#242a28] dark:text-[#eceeed] dark:hover:bg-[#2b3230] sm:w-auto cursor-pointer"
            >
              {subjectOptions.map((item) => (
                <option key={item} value={item}>
                  {getSubjectDisplayName(item, lang)}
                </option>
              ))}
              <option value="__custom__">{t.addNewSubjectOption}</option>
            </select>
          )}

          <div className="flex w-full items-center gap-2 sm:w-auto">
            <button
              type="button"
              onClick={() => setShowDetails((prev) => !prev)}
              className="inline-flex items-center justify-center gap-1 rounded-lg border border-[#2f3437]/10 bg-white px-2.5 py-1.5 text-xs text-[#6b6f76] transition hover:bg-[#f7f6f3] hover:text-[#2f3437] dark:border-white/12 dark:bg-white/[0.05] dark:text-[#a4aaa7] dark:hover:bg-white/[0.1] dark:hover:text-white cursor-pointer"
            >
              <span>{t.moreDetails}</span>
              {showDetails ? (
                <ChevronUp className="h-3.5 w-3.5" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" />
              )}
            </button>

            <button
              id="quick-add-submit"
              type="submit"
              disabled={!title.trim() || isSubmitting}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#2e483b] px-3.5 py-1.5 text-xs font-medium text-white transition hover:bg-[#243a2f] disabled:cursor-not-allowed disabled:opacity-45 dark:bg-[#3f765b] dark:hover:bg-[#34644d] sm:flex-none cursor-pointer"
            >
              {isSubmitting ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Plus className="h-3.5 w-3.5" />
              )}
              <span>{t.addTaskButton}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Optional Expandable Details Row */}
      {showDetails && (
        <div className="mt-3 grid grid-cols-1 gap-2.5 border-t border-[#2f3437]/8 pt-3 dark:border-white/10 sm:grid-cols-2">
          <div className="relative">
            <FileText className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#9b9a97]" />
            <input
              id="quick-add-notes"
              type="text"
              placeholder={t.notesPlaceholder}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full rounded-lg border border-[#2f3437]/10 bg-[#faf9f7] py-1.5 pl-8 pr-3 text-xs text-[#2f3437] placeholder-[#9b9a97] outline-none focus:border-[#2e483b] dark:border-white/10 dark:bg-white/[0.05] dark:text-[#eceeed] dark:placeholder-[#787e7b]"
            />
          </div>
          <div className="relative">
            <Calendar className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#9b9a97]" />
            <input
              id="quick-add-due-date"
              type="date"
              aria-label={t.dueDateAria}
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              className="w-full rounded-lg border border-[#2f3437]/10 bg-[#faf9f7] py-1.5 pl-8 pr-3 text-xs text-[#2f3437] outline-none focus:border-[#2e483b] dark:border-white/10 dark:bg-white/[0.05] dark:text-[#eceeed] dark:[color-scheme:dark]"
            />
          </div>
        </div>
      )}
    </form>
  )
}
