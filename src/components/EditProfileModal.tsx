import { Award, Camera, Crown, Loader2, Target, User, X } from 'lucide-react'
import { type ChangeEvent, type FormEvent, useEffect, useRef, useState } from 'react'
import { usePreferences } from '../context/preferencesStore'
import { hasClaimableQuestReward } from '../lib/questsService'
import type {
  DailyHabit,
  ProfileModalTab,
  QuestSnapshot,
  ToastMessage,
  UserProfile,
} from '../types'
import { MembershipTabContent } from './MembershipTabContent'
import { QuestsTabContent } from './QuestsTabContent'
import { UserAvatar } from './UserAvatar'

const MAX_AVATAR_BYTES = 5 * 1024 * 1024

interface EditProfileModalProps {
  profile: UserProfile
  initialTab?: ProfileModalTab
  habits: DailyHabit[]
  questSnapshot: QuestSnapshot | null
  onQuestSnapshotChange: (next: QuestSnapshot) => void
  onEconomyUpdated: (patch: Partial<UserProfile>) => void
  onNotify: (message: string, type?: ToastMessage['type']) => void
  onSaveDisplayName: (nextName: string) => Promise<void>
  onUploadAvatar: (file: File) => Promise<void>
  onClose: () => void
}

export function EditProfileModal({
  profile,
  initialTab = 'profile',
  habits,
  questSnapshot,
  onQuestSnapshotChange,
  onEconomyUpdated,
  onNotify,
  onSaveDisplayName,
  onUploadAvatar,
  onClose,
}: EditProfileModalProps) {
  const { lang, t } = usePreferences()
  const [activeTab, setActiveTab] = useState<ProfileModalTab>(initialTab)
  const [displayName, setDisplayName] = useState(profile.display_name)
  const [isSaving, setIsSaving] = useState(false)
  const [isUploadingAvatar, setIsUploadingAvatar] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const avatarInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [onClose])

  const handleAvatarFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    setError(null)
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return

    if (!file.type.startsWith('image/')) {
      setError(t.avatarInvalidType)
      return
    }
    if (file.size > MAX_AVATAR_BYTES) {
      setError(t.avatarTooLarge)
      return
    }

    setIsUploadingAvatar(true)
    try {
      await onUploadAvatar(file)
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : lang === 'en'
            ? 'Unable to upload profile photo'
            : 'ไม่สามารถอัปโหลดรูปโปรไฟล์ได้',
      )
    } finally {
      setIsUploadingAvatar(false)
    }
  }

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

  const questReadyDot = hasClaimableQuestReward(questSnapshot)
  const modalWidthClass = activeTab === 'profile' ? 'max-w-md' : 'max-w-2xl'

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="edit-profile-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-3 sm:p-4 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div
        className={`animate-modal-in w-full ${modalWidthClass} max-h-[90vh] flex flex-col rounded-2xl border border-[#2f3437]/10 bg-white shadow-2xl dark:border-white/12 dark:bg-[#1a1f1e] transition-all`}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-2 px-4 sm:px-5 pt-4 sm:pt-5 pb-3 border-b border-[#2f3437]/8 dark:border-white/10">
          <h3
            id="edit-profile-modal-title"
            className="min-w-0 flex-1 whitespace-normal break-words text-base font-semibold text-[#2f3437] dark:text-[#eceeed]"
          >
            {activeTab === 'quests'
              ? t.questTitle
              : activeTab === 'membership'
                ? t.memberTitle
                : t.profileModalTitle}
          </h3>
          <button
            id="profile-modal-close-btn"
            type="button"
            onClick={onClose}
            aria-label={t.close}
            className="shrink-0 rounded-lg p-1.5 text-[#8b8e93] transition hover:bg-black/5 hover:text-[#2f3437] dark:hover:bg-white/10 dark:hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* 3-Tab Switcher */}
        <div className="px-4 sm:px-5 pt-3">
          <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-[#f3f2ee] p-1 dark:bg-white/[0.06]">
            <button
              id="profile-tab-profile"
              type="button"
              onClick={() => setActiveTab('profile')}
              className={`inline-flex items-center justify-center gap-1 rounded-lg px-2 py-2 text-center text-[11px] sm:text-xs font-semibold transition cursor-pointer ${
                activeTab === 'profile'
                  ? 'bg-white text-[#1e2326] shadow-xs dark:bg-[#2a322f] dark:text-white'
                  : 'text-[#6b6f76] hover:text-[#1e2326] dark:text-neutral-400 dark:hover:text-white'
              }`}
            >
              <User className="h-3.5 w-3.5 shrink-0" />
              <span className="whitespace-normal break-words">{t.profileTabProfile}</span>
            </button>

            <button
              id="profile-tab-quests"
              type="button"
              onClick={() => setActiveTab('quests')}
              className={`relative inline-flex items-center justify-center gap-1 rounded-lg px-2 py-2 text-center text-[11px] sm:text-xs font-semibold transition cursor-pointer ${
                activeTab === 'quests'
                  ? 'bg-white text-emerald-700 shadow-xs dark:bg-[#2a322f] dark:text-emerald-300'
                  : 'text-[#6b6f76] hover:text-[#1e2326] dark:text-neutral-400 dark:hover:text-white'
              }`}
            >
              <Target className="h-3.5 w-3.5 shrink-0" />
              <span className="whitespace-normal break-words">{t.profileTabQuests}</span>
              {questReadyDot && (
                <span className="h-2 w-2 shrink-0 rounded-full bg-emerald-500 animate-pulse" />
              )}
            </button>

            <button
              id="profile-tab-membership"
              type="button"
              onClick={() => setActiveTab('membership')}
              className={`inline-flex items-center justify-center gap-1 rounded-lg px-2 py-2 text-center text-[11px] sm:text-xs font-semibold transition cursor-pointer ${
                activeTab === 'membership'
                  ? 'bg-white text-amber-700 shadow-xs dark:bg-[#2a322f] dark:text-amber-300'
                  : 'text-[#6b6f76] hover:text-[#1e2326] dark:text-neutral-400 dark:hover:text-white'
              }`}
            >
              <Crown className="h-3.5 w-3.5 shrink-0" />
              <span className="whitespace-normal break-words">{t.profileTabMembership}</span>
            </button>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="overflow-y-auto p-4 sm:p-5">
          {activeTab === 'quests' ? (
            <QuestsTabContent
              profile={profile}
              habits={habits}
              questSnapshot={questSnapshot}
              onQuestSnapshotChange={onQuestSnapshotChange}
              onEmeraldsUpdated={(emeralds) => onEconomyUpdated({ emeralds })}
              onNotify={(msg, tone) => onNotify(msg, tone)}
            />
          ) : activeTab === 'membership' ? (
            <MembershipTabContent
              profile={profile}
              onEconomyUpdated={onEconomyUpdated}
              onNotify={(msg, tone) => onNotify(msg, tone)}
            />
          ) : (
            <>
              {/* Profile Avatar Picker (Supabase Storage: avatars bucket) */}
              <div className="mb-5 flex flex-col items-center text-center">
                <div className="relative">
                  <UserAvatar
                    name={profile.display_name || profile.email}
                    avatarUrl={profile.avatar_url}
                    sizeClass="h-20 w-20 ring-4 ring-[#2e483b]/12 dark:ring-[#4d9a76]/20"
                    textClass="text-2xl"
                  />
                  <button
                    id="profile-avatar-upload-btn"
                    type="button"
                    disabled={isUploadingAvatar}
                    onClick={() => avatarInputRef.current?.click()}
                    title={t.profileChangeAvatarBtn}
                    aria-label={t.profileChangeAvatarBtn}
                    className="absolute -bottom-1 -right-1 flex h-8 w-8 items-center justify-center rounded-full border-2 border-white bg-[#2e483b] text-white shadow-sm transition hover:bg-[#243a2f] disabled:opacity-60 dark:border-[#1a1f1e] dark:bg-[#3f765b] dark:hover:bg-[#34644d] cursor-pointer"
                  >
                    {isUploadingAvatar ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Camera className="h-3.5 w-3.5" />
                    )}
                  </button>
                </div>

                <input
                  ref={avatarInputRef}
                  id="profile-avatar-input"
                  type="file"
                  accept="image/*"
                  onChange={(e) => void handleAvatarFileChange(e)}
                  className="hidden"
                />

                <button
                  type="button"
                  disabled={isUploadingAvatar}
                  onClick={() => avatarInputRef.current?.click()}
                  className="mt-2.5 text-xs font-medium text-[#2e483b] transition hover:underline disabled:opacity-60 dark:text-[#7ccba4] cursor-pointer"
                >
                  {isUploadingAvatar
                    ? t.profileUploadingAvatar
                    : t.profileChangeAvatarBtn}
                </button>
                <p className="mt-0.5 text-[11px] text-[#8b8e93] dark:text-[#868c89]">
                  {t.profileAvatarHint}
                </p>
              </div>

              {/* Streak Stats Highlight */}
              <div className="mb-4 grid grid-cols-2 gap-2.5">
                <div className="rounded-xl border border-amber-200/70 bg-amber-50/70 p-3 text-center dark:border-amber-500/25 dark:bg-amber-500/12">
                  <div className="text-lg font-semibold text-amber-800 dark:text-amber-300 tabular-nums">
                    🔥 {profile.streak_count} {t.daysUnit}
                  </div>
                  <p className="mt-0.5 text-[11px] font-medium text-amber-900/70 dark:text-amber-200/80">
                    {t.currentStreakLabel}
                  </p>
                </div>
                <div className="rounded-xl border border-[#2f3437]/8 bg-[#f7f6f3] p-3 text-center dark:border-white/10 dark:bg-white/[0.05]">
                  <div className="flex items-center justify-center gap-1 text-lg font-semibold text-[#2f3437] dark:text-[#eceeed] tabular-nums">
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
                <p
                  role="alert"
                  className="mb-3 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700 dark:bg-red-500/15 dark:text-red-300"
                >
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
                    className="w-full rounded-xl border border-neutral-300 bg-white px-3.5 py-2.5 text-sm text-neutral-900 placeholder-neutral-400 outline-none transition focus:border-[#2e483b] focus:bg-white focus:ring-2 focus:ring-[#2e483b]/15 dark:border-neutral-700 dark:bg-neutral-800 dark:text-white dark:placeholder-neutral-400 dark:focus:border-[#4d9a76] dark:focus:bg-neutral-800"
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
                    disabled={isSaving || isUploadingAvatar}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#2e483b] px-4 py-2 text-sm font-medium text-white transition hover:bg-[#243a2f] disabled:opacity-60 dark:bg-[#3f765b] dark:hover:bg-[#34644d] cursor-pointer"
                  >
                    {isSaving && <Loader2 className="h-4 w-4 animate-spin" />}
                    <span>{t.saveName}</span>
                  </button>
                </div>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
