import { Award, Loader2, User, X } from 'lucide-react'
import { type FormEvent, useEffect, useState } from 'react'
import { usePreferences } from '../context/preferencesStore'
import type { UserProfile } from '../types'

interface EditProfileModalProps {
  profile: UserProfile
  onSaveDisplayName: (nextName: string) => Promise<void>
  onClose: () => void
}

export function EditProfileModal({
  profile,
  onSaveDisplayName,
  onClose,
}: EditProfileModalProps) {
  const { lang, t } = usePreferences()
  const [displayName, setDisplayName] = useState(profile.display_name)
  const [isSaving, setIsSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [onClose])

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    if (!displayName.trim()) {
      setError(t.errDisplayNameRequired)
      return
    }
    setIsSaving(true)
    setError(null)
    try {
      await onSaveDisplayName(displayName.trim())
      onClose()
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : lang === 'en'
            ? 'Unable to save display name'
            : 'ไม่สามารถบันทึกชื่อแสดงผลได้',
      )
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="edit-profile-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div className="animate-modal-in w-full max-w-sm rounded-2xl border border-[#2f3437]/10 bg-white p-6 shadow-2xl dark:border-white/12 dark:bg-[#1a1f1e]">
        <div className="mb-4 flex items-center justify-between">
          <h3
            id="edit-profile-modal-title"
            className="text-base font-semibold text-[#2f3437] dark:text-[#eceeed]"
          >
            {t.profileModalTitle}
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

        {/* Streak Stats Highlight */}
        <div className="mb-5 grid grid-cols-2 gap-2.5">
          <div className="rounded-xl border border-amber-200/70 bg-amber-50/70 p-3.5 text-center dark:border-amber-500/25 dark:bg-amber-500/12">
            <div className="text-xl font-semibold text-amber-800 dark:text-amber-300 tabular-nums">
              🔥 {profile.streak_count} {t.daysUnit}
            </div>
            <p className="mt-0.5 text-[11px] font-medium text-amber-900/70 dark:text-amber-200/80">
              {t.currentStreakLabel}
            </p>
          </div>
          <div className="rounded-xl border border-[#2f3437]/8 bg-[#f7f6f3] p-3.5 text-center dark:border-white/10 dark:bg-white/[0.05]">
            <div className="flex items-center justify-center gap-1 text-xl font-semibold text-[#2f3437] dark:text-[#eceeed] tabular-nums">
              <Award className="h-4 w-4 text-[#2e483b] dark:text-[#68b58f]" />
              <span>
                {profile.longest_streak} {t.daysUnit}
              </span>
            </div>
            <p className="mt-0.5 text-[11px] font-medium text-[#6b6f76] dark:text-[#a4aaa7]">
              {t.longestStreakLabel}
            </p>
          </div>
        </div>

        <p className="mb-4 text-xs leading-relaxed text-[#6b6f76] dark:text-[#a4aaa7]">
          {t.streakRuleHelp}
        </p>

        {error && (
          <p className="mb-3 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700 dark:bg-red-500/15 dark:text-red-300">
            {error}
          </p>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="profile-display-name-input"
              className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-[#52565c] dark:text-[#b6bcba]"
            >
              <User className="h-3.5 w-3.5 text-[#8b8e93]" />
              <span>{t.displayNameLabel}</span>
            </label>
            <input
              id="profile-display-name-input"
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full rounded-xl border border-[#2f3437]/15 bg-[#faf9f7] px-3.5 py-2.5 text-sm text-[#2f3437] outline-none transition focus:border-[#2e483b] focus:bg-white focus:ring-2 focus:ring-[#2e483b]/15 dark:border-white/12 dark:bg-white/[0.05] dark:text-[#eceeed] dark:focus:border-[#4d9a76]"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-[#2f3437]/12 px-4 py-2 text-sm font-medium text-[#52565c] transition hover:bg-[#f7f6f3] dark:border-white/12 dark:text-[#a4aaa7] dark:hover:bg-white/10 cursor-pointer"
            >
              {t.close}
            </button>
            <button
              id="profile-save-btn"
              type="submit"
              disabled={isSaving}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#2e483b] px-4 py-2 text-sm font-medium text-white transition hover:bg-[#243a2f] disabled:opacity-60 dark:bg-[#3f765b] dark:hover:bg-[#34644d] cursor-pointer"
            >
              {isSaving && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>{t.saveName}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
