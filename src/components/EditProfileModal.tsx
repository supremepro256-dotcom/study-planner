import { Award, Loader2, User, X } from 'lucide-react'
import { type FormEvent, useEffect, useState } from 'react'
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
      setError('กรุณากรอกชื่อแสดงผล')
      return
    }
    setIsSaving(true)
    setError(null)
    try {
      await onSaveDisplayName(displayName.trim())
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ไม่สามารถบันทึกชื่อแสดงผลได้')
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="edit-profile-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div className="animate-modal-in w-full max-w-sm rounded-2xl border border-[#2f3437]/10 bg-white p-6 shadow-2xl">
        <div className="mb-4 flex items-center justify-between">
          <h3
            id="edit-profile-modal-title"
            className="text-base font-semibold text-[#2f3437]"
          >
            ข้อมูลผู้ใช้และสถิติการเข้าใช้งาน
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดหน้าต่าง"
            className="rounded-lg p-1.5 text-[#8b8e93] transition hover:bg-black/5 hover:text-[#2f3437] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Streak Stats Highlight */}
        <div className="mb-5 grid grid-cols-2 gap-2.5">
          <div className="rounded-xl border border-amber-200/70 bg-amber-50/70 p-3.5 text-center">
            <div className="text-xl font-semibold text-amber-800 tabular-nums">
              🔥 {profile.streak_count} วัน
            </div>
            <p className="mt-0.5 text-[11px] font-medium text-amber-900/70">
              เข้าใช้งานติดกันตอนนี้
            </p>
          </div>
          <div className="rounded-xl border border-[#2f3437]/8 bg-[#f7f6f3] p-3.5 text-center">
            <div className="flex items-center justify-center gap-1 text-xl font-semibold text-[#2f3437] tabular-nums">
              <Award className="h-4 w-4 text-[#2e483b]" />
              <span>{profile.longest_streak} วัน</span>
            </div>
            <p className="mt-0.5 text-[11px] font-medium text-[#6b6f76]">
              สถิติต่อเนื่องสูงสุด
            </p>
          </div>
        </div>

        <p className="mb-4 text-xs leading-relaxed text-[#6b6f76]">
          เข้าสู่ระบบทุกวันเพื่อรักษาไฟต่อเนื่อง หากข้ามวันไป ระบบจะเริ่มนับใหม่ที่ 1 วันติดโดยอัตโนมัติ
        </p>

        {error && (
          <p className="mb-3 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">
            {error}
          </p>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="profile-display-name-input"
              className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-[#52565c]"
            >
              <User className="h-3.5 w-3.5 text-[#8b8e93]" />
              <span>ชื่อแสดงผล (Display Name)</span>
            </label>
            <input
              id="profile-display-name-input"
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full rounded-xl border border-[#2f3437]/15 bg-[#faf9f7] px-3.5 py-2.5 text-sm text-[#2f3437] outline-none transition focus:border-[#2e483b] focus:bg-white focus:ring-2 focus:ring-[#2e483b]/15"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-[#2f3437]/12 px-4 py-2 text-sm font-medium text-[#52565c] transition hover:bg-[#f7f6f3] cursor-pointer"
            >
              ปิด
            </button>
            <button
              id="profile-save-btn"
              type="submit"
              disabled={isSaving}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#2e483b] px-4 py-2 text-sm font-medium text-white transition hover:bg-[#243a2f] disabled:opacity-60 cursor-pointer"
            >
              {isSaving && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>บันทึกชื่อ</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
