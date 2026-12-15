import {
  AlertCircle,
  Award,
  Camera,
  Coins,
  Crown,
  Loader2,
  Target,
  User,
  X,
} from 'lucide-react'
import { type ChangeEvent, type FormEvent, useEffect, useRef, useState } from 'react'
import { usePreferences } from '../context/preferencesStore'
import {
  AVATAR_CHANGE_COST,
  DISPLAY_NAME_CHANGE_COST,
} from '../lib/dataService'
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

type PendingProfileFeeAction =
  | { type: 'name'; nextName: string }
  | { type: 'avatar'; file: File; previewUrl: string }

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
  const [pendingAction, setPendingAction] =
    useState<PendingProfileFeeAction | null>(null)
  const [error, setError] = useState<string | null>(null)
  const avatarInputRef = useRef<HTMLInputElement>(null)

  const clearPendingAction = () => {
    setPendingAction((prev) => {
      if (prev?.type === 'avatar') {
        URL.revokeObjectURL(prev.previewUrl)
      }
      return null
    })
  }

  useEffect(() => {
    return () => {
      if (pendingAction?.type === 'avatar') {
        URL.revokeObjectURL(pendingAction.previewUrl)
      }
    }
  }, [pendingAction])

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      if (pendingAction) {
        if (!isSaving && !isUploadingAvatar) {
          setPendingAction((prev) => {
            if (prev?.type === 'avatar') {
              URL.revokeObjectURL(prev.previewUrl)
            }
            return null
          })
        }
        return
      }
      onClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [onClose, pendingAction, isSaving, isUploadingAvatar])

  const formatProfileFeeError = (err: unknown, cost: number): string => {
    const code = err instanceof Error ? err.message : ''
    if (code === 'INSUFFICIENT_CREDITS') {
      return t.profileInsufficientCreditsErr(cost, profile.credits)
    }
    if (code === 'DISPLAY_NAME_UNCHANGED') {
      return t.profileNameUnchangedErr
    }
    if (code === 'DISPLAY_NAME_REQUIRED') {
      return t.errDisplayNameRequired
    }
    if (code === 'DISPLAY_NAME_TOO_LONG') {
      return t.profileNameTooLongErr
    }
    if (code === 'PROFILE_FEE_SCHEMA_NOT_READY') {
      return t.profileFeeSchemaNotReadyErr
    }
    return (
      code ||
      (lang === 'en'
        ? 'Unable to save profile changes'
        : 'ไม่สามารถบันทึกการเปลี่ยนแปลงโปรไฟล์ได้')
    )
  }

  const handleAvatarFileChange = (event: ChangeEvent<HTMLInputElement>) => {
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

    const previewUrl = URL.createObjectURL(file)
    setPendingAction({ type: 'avatar', file, previewUrl })
  }

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault()
    setError(null)
    const trimmed = displayName.trim()
    if (!trimmed) {
      setError(t.errDisplayNameRequired)
      return
    }
    if (trimmed.length > 60) {
      setError(t.profileNameTooLongErr)
      return
    }
    if (trimmed === profile.display_name.trim()) {
      setError(t.profileNameUnchangedErr)
      return
    }
    setPendingAction({ type: 'name', nextName: trimmed })
  }

  const handleConfirmPaidAction = async () => {
    if (!pendingAction || isSaving || isUploadingAvatar) return
    const cost =
      pendingAction.type === 'name'
        ? DISPLAY_NAME_CHANGE_COST
        : AVATAR_CHANGE_COST

    if (profile.credits < cost) {
      const msg = t.profileInsufficientCreditsErr(cost, profile.credits)
      setError(msg)
      onNotify(msg, 'error')
      return
    }

    setError(null)
    if (pendingAction.type === 'name') {
      setIsSaving(true)
      try {
        await onSaveDisplayName(pendingAction.nextName)
        clearPendingAction()
      } catch (err) {
        const msg = formatProfileFeeError(err, DISPLAY_NAME_CHANGE_COST)
        setError(msg)
        onNotify(msg, 'error')
        clearPendingAction()
      } finally {
        setIsSaving(false)
      }
      return
    }

    setIsUploadingAvatar(true)
    try {
      await onUploadAvatar(pendingAction.file)
      clearPendingAction()
    } catch (err) {
      const msg = formatProfileFeeError(err, AVATAR_CHANGE_COST)
      setError(msg)
      onNotify(msg, 'error')
      clearPendingAction()
    } finally {
      setIsUploadingAvatar(false)
    }
  }

  const questReadyDot = hasClaimableQuestReward(questSnapshot)
  const modalWidthClass = activeTab === 'profile' ? 'max-w-md' : 'max-w-2xl'
  const pendingCost =
    pendingAction?.type === 'avatar'
      ? AVATAR_CHANGE_COST
      : DISPLAY_NAME_CHANGE_COST
  const pendingCanAfford = profile.credits >= pendingCost
  const pendingBusy = isSaving || isUploadingAvatar

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="edit-profile-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-3 sm:p-4 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget && !pendingAction) onClose()
      }}
    >
      <div
        className={`relative animate-modal-in w-full ${modalWidthClass} max-h-[90vh] flex flex-col rounded-2xl border border-[#2f3437]/10 bg-white shadow-2xl dark:border-white/12 dark:bg-[#1a1f1e] transition-all`}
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
              <span className="whitespace-normal break-words">
                {t.profileTabProfile}
              </span>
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
              <span className="whitespace-normal break-words">
                {t.profileTabQuests}
              </span>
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
              <span className="whitespace-normal break-words">
                {t.profileTabMembership}
              </span>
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
              {/* Current Credits Balance Pill */}
              <div className="mb-4 flex items-center justify-between rounded-xl border border-amber-200/80 bg-amber-50/75 px-3.5 py-2 dark:border-amber-500/25 dark:bg-amber-500/10">
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-900 dark:text-amber-200">
                  <Coins className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
                  <span>{t.profileConfirmCurrentBalance}</span>
                </span>
                <span
                  id="profile-modal-credits-balance"
                  className="text-sm font-bold text-amber-900 dark:text-amber-100 tabular-nums"
                >
                  🪙 {profile.credits.toLocaleString()}
                </span>
              </div>

              {/* Profile Avatar Picker (1,500 credits per change) */}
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
                  onChange={handleAvatarFileChange}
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
                <span
                  id="profile-avatar-fee-badge"
                  className="mt-1 inline-flex items-center gap-1 rounded-full bg-amber-100/90 px-2.5 py-0.5 text-[11px] font-semibold text-amber-900 dark:bg-amber-500/20 dark:text-amber-200 tabular-nums"
                >
                  <span aria-hidden="true">🪙</span>
                  <span>{t.profileAvatarFeeBadge}</span>
                </span>
                <p className="mt-1 text-[11px] text-[#8b8e93] dark:text-[#868c89]">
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
                  id="profile-modal-error"
                  role="alert"
                  className="mb-3 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700 dark:bg-red-500/15 dark:text-red-300"
                >
                  {error}
                </p>
              )}

              <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <div className="mb-1.5 flex flex-wrap items-center justify-between gap-1.5">
                    <label
                      htmlFor="profile-display-name-input"
                      className="flex items-center gap-1.5 text-xs font-medium text-[#52565c] dark:text-[#b6bcba]"
                    >
                      <User className="h-3.5 w-3.5 text-[#8b8e93]" />
                      <span>{t.displayNameLabel}</span>
                    </label>
                    <span
                      id="profile-name-fee-badge"
                      className="inline-flex items-center gap-1 rounded-full bg-amber-100/90 px-2 py-0.5 text-[10px] font-semibold text-amber-900 dark:bg-amber-500/20 dark:text-amber-200 tabular-nums"
                    >
                      <span aria-hidden="true">🪙</span>
                      <span>{t.profileNameFeeBadge}</span>
                    </span>
                  </div>
                  <input
                    id="profile-display-name-input"
                    type="text"
                    maxLength={60}
                    value={displayName}
                    onChange={(e) => {
                      setDisplayName(e.target.value)
                      setError(null)
                    }}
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
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#2e483b] px-4 py-2 text-sm font-medium text-white transition hover:bg-[#243a2f] disabled:opacity-60 dark:bg-[#3f765b] dark:hover:bg-[#34644d] cursor-pointer tabular-nums"
                  >
                    {isSaving && <Loader2 className="h-4 w-4 animate-spin" />}
                    <span>
                      {t.saveName} ({DISPLAY_NAME_CHANGE_COST.toLocaleString()} 🪙)
                    </span>
                  </button>
                </div>
              </form>
            </>
          )}
        </div>

        {/* Paid Profile Change Confirmation Dialog (Display Name 1,000 🪙 / Avatar 1,500 🪙) */}
        {pendingAction && (
          <div
            id="profile-fee-confirm-dialog"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="profile-fee-confirm-title"
            className="absolute inset-0 z-20 flex items-center justify-center rounded-2xl bg-black/55 p-4 backdrop-blur-xs"
            onClick={(e) => {
              if (e.target === e.currentTarget && !pendingBusy) {
                clearPendingAction()
              }
            }}
          >
            <div className="w-full max-w-sm rounded-2xl border border-neutral-200 bg-white p-5 shadow-2xl dark:border-neutral-700 dark:bg-[#1e2422] space-y-4">
              <div className="flex items-start justify-between gap-2">
                <h4
                  id="profile-fee-confirm-title"
                  className="text-base font-bold text-neutral-900 dark:text-neutral-100"
                >
                  {pendingAction.type === 'name'
                    ? t.profileConfirmNameTitle
                    : t.profileConfirmAvatarTitle}
                </h4>
                <button
                  type="button"
                  disabled={pendingBusy}
                  onClick={clearPendingAction}
                  aria-label={t.close}
                  className="rounded-lg p-1 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700 dark:hover:bg-white/10 dark:hover:text-white cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {pendingAction.type === 'name' ? (
                <div className="rounded-xl bg-neutral-50 p-3 dark:bg-neutral-800/70 space-y-1.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-neutral-500 dark:text-neutral-400">
                      {t.profileConfirmOldNameLabel}
                    </span>
                    <span className="font-medium text-neutral-700 dark:text-neutral-200 break-words text-right">
                      {profile.display_name}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 border-t border-neutral-200/70 pt-1.5 dark:border-neutral-700">
                    <span className="text-neutral-500 dark:text-neutral-400">
                      {t.profileConfirmNewNameLabel}
                    </span>
                    <span className="font-bold text-emerald-700 dark:text-emerald-300 break-words text-right">
                      {pendingAction.nextName}
                    </span>
                  </div>
                </div>
              ) : (
                <div className="flex flex-col items-center gap-2 rounded-xl bg-neutral-50 p-3 dark:bg-neutral-800/70">
                  <img
                    src={pendingAction.previewUrl}
                    alt="Avatar preview"
                    className="h-20 w-20 rounded-full object-cover ring-4 ring-emerald-500/25"
                  />
                  <p className="text-[11px] text-neutral-500 dark:text-neutral-400 truncate max-w-full">
                    {pendingAction.file.name}
                  </p>
                </div>
              )}

              {/* Price & Balance Summary */}
              <div className="rounded-xl border border-amber-200/80 bg-amber-50/75 p-3 dark:border-amber-700/60 dark:bg-amber-950/35 space-y-1.5 text-xs tabular-nums">
                <div className="flex items-center justify-between">
                  <span className="text-amber-900/80 dark:text-amber-200/80">
                    {t.profileConfirmFeeLabel}
                  </span>
                  <span className="font-bold text-amber-900 dark:text-amber-100">
                    🪙 {pendingCost.toLocaleString()} {t.creditsUnit}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-amber-900/80 dark:text-amber-200/80">
                    {t.profileConfirmCurrentBalance}
                  </span>
                  <span className="font-semibold text-neutral-800 dark:text-neutral-200">
                    {profile.credits.toLocaleString()} {t.creditsUnit}
                  </span>
                </div>
                <div className="flex items-center justify-between border-t border-amber-200/80 pt-1.5 dark:border-amber-800/70">
                  <span className="font-medium text-amber-900 dark:text-amber-200">
                    {t.profileConfirmRemainingBalance}
                  </span>
                  <span
                    className={`font-bold ${
                      pendingCanAfford
                        ? 'text-emerald-700 dark:text-emerald-300'
                        : 'text-rose-600 dark:text-rose-400'
                    }`}
                  >
                    {pendingCanAfford
                      ? `${(profile.credits - pendingCost).toLocaleString()} ${t.creditsUnit}`
                      : `0 ${t.creditsUnit}`}
                  </span>
                </div>
              </div>

              {!pendingCanAfford && (
                <div
                  id="profile-fee-insufficient-alert"
                  role="alert"
                  className="flex items-start gap-2 rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 dark:bg-rose-950/50 dark:text-rose-300"
                >
                  <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
                  <span>
                    {t.profileInsufficientCreditsErr(pendingCost, profile.credits)}
                  </span>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  id="profile-fee-cancel-btn"
                  type="button"
                  disabled={pendingBusy}
                  onClick={clearPendingAction}
                  className="rounded-xl border border-neutral-300 px-3.5 py-2 text-xs font-semibold text-neutral-700 hover:bg-neutral-100 disabled:opacity-50 dark:border-neutral-700 dark:text-neutral-200 dark:hover:bg-white/10 cursor-pointer"
                >
                  {t.cancel}
                </button>
                <button
                  id="profile-fee-confirm-btn"
                  type="button"
                  disabled={pendingBusy || !pendingCanAfford}
                  onClick={() => void handleConfirmPaidAction()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 px-4 py-2 text-xs font-bold text-white shadow-sm hover:from-amber-600 hover:to-orange-600 disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer tabular-nums"
                >
                  {pendingBusy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  <span>{t.profileConfirmPayBtn(pendingCost)}</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
