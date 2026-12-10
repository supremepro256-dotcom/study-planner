import {
  BellOff,
  BellRing,
  Check,
  Copy,
  Loader2,
  MessageCircle,
  Search,
  UserCheck,
  UserPlus,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react'
import { type FormEvent, useEffect, useMemo, useState } from 'react'
import { usePreferences } from '../context/preferencesStore'
import { formatChatTime } from '../lib/date'
import type { WebPushStatus } from '../lib/pushService'
import type { ChatAttachmentInput } from '../lib/socialService'
import { isSupabaseConfigured } from '../lib/supabase'
import type {
  ChatMessage,
  FriendProfile,
  FriendRelation,
  UserProfile,
} from '../types'
import { LineChatView } from './LineChatView'
import { UserAvatar } from './UserAvatar'

interface FriendsChatDrawerProps {
  isOpen: boolean
  profile: UserProfile
  relations: FriendRelation[]
  isLoadingRelations: boolean
  activeChatFriend: FriendProfile | null
  chatMessages: ChatMessage[]
  isLoadingMessages: boolean
  webPushStatus: WebPushStatus
  isSubscribingPush: boolean
  soundEnabled: boolean
  onEnableWebPush: () => void
  onDisableWebPush: () => void
  onToggleSound: () => void
  onClose: () => void
  onCopyFriendCode: (code: string) => void
  onSearchFriend: (query: string) => Promise<FriendProfile | null>
  onSendFriendRequest: (friend: FriendProfile) => Promise<void>
  onRespondRequest: (
    relation: FriendRelation,
    decision: 'accepted' | 'rejected',
  ) => Promise<void>
  onCancelRequest: (relation: FriendRelation) => Promise<void>
  onOpenChat: (friend: FriendProfile) => void
  onBackToFriends: () => void
  onSendMessage: (
    content: string,
    attachment?: ChatAttachmentInput | null,
    onProgress?: (percent: number) => void,
  ) => Promise<void>
  onEditMessage: (messageId: string, nextContent: string) => Promise<void>
  onUnsendMessage: (messageId: string) => Promise<void>
  onCopyMessage: (content: string) => void
}

export function FriendsChatDrawer({
  isOpen,
  profile,
  relations,
  isLoadingRelations,
  activeChatFriend,
  chatMessages,
  isLoadingMessages,
  webPushStatus,
  isSubscribingPush,
  soundEnabled,
  onEnableWebPush,
  onDisableWebPush,
  onToggleSound,
  onClose,
  onCopyFriendCode,
  onSearchFriend,
  onSendFriendRequest,
  onRespondRequest,
  onCancelRequest,
  onOpenChat,
  onBackToFriends,
  onSendMessage,
  onEditMessage,
  onUnsendMessage,
  onCopyMessage,
}: FriendsChatDrawerProps) {
  const { t } = usePreferences()
  const [copied, setCopied] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [isSearching, setIsSearching] = useState(false)
  const [searchResult, setSearchResult] = useState<FriendProfile | null>(null)
  const [searchFeedback, setSearchFeedback] = useState<string | null>(null)
  const [searchFeedbackIsError, setSearchFeedbackIsError] = useState(false)
  const [busyActionId, setBusyActionId] = useState<string | null>(null)

  useEffect(() => {
    if (!isOpen) return
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (activeChatFriend) {
          onBackToFriends()
        } else {
          onClose()
        }
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [isOpen, activeChatFriend, onBackToFriends, onClose])

  const incomingRequests = useMemo(
    () =>
      relations.filter(
        (r) => r.status === 'pending' && r.direction === 'incoming',
      ),
    [relations],
  )

  const outgoingRequests = useMemo(
    () =>
      relations.filter(
        (r) => r.status === 'pending' && r.direction === 'outgoing',
      ),
    [relations],
  )

  const acceptedFriends = useMemo(
    () =>
      relations
        .filter((r) => r.status === 'accepted')
        .sort((a, b) => {
          const aTime = a.last_message_at ?? a.created_at
          const bTime = b.last_message_at ?? b.created_at
          return bTime.localeCompare(aTime)
        }),
    [relations],
  )

  if (!isOpen) return null

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(profile.friend_code)
    } catch {
      // Fallback copy for non-secure contexts
      const input = document.createElement('input')
      input.value = profile.friend_code
      document.body.appendChild(input)
      input.select()
      document.execCommand('copy')
      document.body.removeChild(input)
    }
    setCopied(true)
    onCopyFriendCode(profile.friend_code)
    window.setTimeout(() => setCopied(false), 2000)
  }

  const handleSearch = async (event: FormEvent) => {
    event.preventDefault()
    const clean = searchQuery.trim()
    if (!clean) return

    setSearchResult(null)
    setSearchFeedback(null)
    setSearchFeedbackIsError(false)

    if (
      clean.toUpperCase() === profile.friend_code.toUpperCase() ||
      clean.toLowerCase() === profile.email.toLowerCase()
    ) {
      setSearchFeedbackIsError(true)
      setSearchFeedback(t.friendCannotAddSelf)
      return
    }

    setIsSearching(true)
    try {
      const found = await onSearchFriend(clean)
      if (!found) {
        setSearchFeedbackIsError(false)
        setSearchFeedback(t.friendNotFound)
      } else {
        setSearchResult(found)
      }
    } catch (err) {
      setSearchFeedbackIsError(true)
      setSearchFeedback(
        err instanceof Error ? err.message : t.toastFriendSearchError,
      )
    } finally {
      setIsSearching(false)
    }
  }

  const getRelationForUser = (userId: string) =>
    relations.find((r) => r.friend.id === userId)

  const handleAddFoundFriend = async (friend: FriendProfile) => {
    setBusyActionId(friend.id)
    setSearchFeedback(null)
    setSearchFeedbackIsError(false)
    try {
      await onSendFriendRequest(friend)
    } catch (err) {
      setSearchFeedbackIsError(true)
      setSearchFeedback(
        err instanceof Error ? err.message : 'ไม่สามารถส่งคำขอเป็นเพื่อนได้',
      )
    } finally {
      setBusyActionId(null)
    }
  }

  const handleRespond = async (
    relation: FriendRelation,
    decision: 'accepted' | 'rejected',
  ) => {
    setBusyActionId(relation.friendship_id)
    try {
      await onRespondRequest(relation, decision)
    } finally {
      setBusyActionId(null)
    }
  }

  const handleCancel = async (relation: FriendRelation) => {
    setBusyActionId(relation.friendship_id)
    try {
      await onCancelRequest(relation)
    } finally {
      setBusyActionId(null)
    }
  }

  const searchedRelation = searchResult
    ? getRelationForUser(searchResult.id)
    : undefined

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t.friendsDrawerTitle}
      className="fixed inset-0 z-50 flex justify-end bg-black/25 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div className="animate-modal-in flex h-full w-full flex-col border-l border-white/50 bg-white/75 shadow-2xl backdrop-blur-md dark:border-white/15 dark:bg-neutral-900/72 sm:max-w-[430px]">
        {activeChatFriend ? (
          <LineChatView
            currentUserId={profile.id}
            friend={activeChatFriend}
            messages={chatMessages}
            isLoading={isLoadingMessages}
            onBack={onBackToFriends}
            onSendMessage={onSendMessage}
            onEditMessage={onEditMessage}
            onUnsendMessage={onUnsendMessage}
            onCopyMessage={onCopyMessage}
          />
        ) : (
          <>
            {/* Drawer Header */}
            <div className="flex items-center justify-between gap-2 border-b border-[#1e2326]/10 bg-white/65 px-4 py-3.5 backdrop-blur-md dark:border-white/12 dark:bg-neutral-900/65 safe-top">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#2e483b]/12 text-[#2e483b] dark:bg-[#4d9a76]/20 dark:text-[#7ccba4]">
                  <Users className="h-4 w-4" />
                </div>
                <div>
                  <h2 className="text-sm font-semibold text-[#2f3437] dark:text-[#eceeed]">
                    {t.friendsDrawerTitle}
                  </h2>
                  <p className="text-[11px] text-[#6b6f76] dark:text-[#989f9c]">
                    {t.friendsDrawerSub}
                  </p>
                </div>
              </div>

              <button
                id="friends-drawer-close-btn"
                type="button"
                onClick={onClose}
                aria-label={t.close}
                className="rounded-lg p-1.5 text-[#8b8e93] transition hover:bg-black/5 hover:text-[#2f3437] dark:hover:bg-white/10 dark:hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Scrollable Body */}
            <div className="flex-1 space-y-4 overflow-y-auto p-4 safe-bottom">
              {/* Mobile Push Notification & Sound Control Strip */}
              <div className="flex items-center justify-between gap-2 rounded-2xl border border-[#2f3437]/8 bg-white px-3.5 py-2.5 shadow-2xs dark:border-white/10 dark:bg-[#1f2623]">
                <div className="min-w-0 flex-1">
                  {webPushStatus === 'subscribed' ? (
                    <div className="flex items-center gap-2">
                      <span
                        id="push-active-badge"
                        className="inline-flex min-w-0 items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-300"
                      >
                        <BellRing className="h-3.5 w-3.5 shrink-0" />
                        <span className="truncate">{t.pushActiveLabel}</span>
                      </span>
                      <button
                        id="disable-push-btn"
                        type="button"
                        disabled={isSubscribingPush}
                        onClick={onDisableWebPush}
                        className="shrink-0 rounded-lg border border-[#2f3437]/12 px-2 py-0.5 text-[11px] text-[#6b6f76] transition hover:bg-black/5 hover:text-[#2f3437] dark:border-white/12 dark:text-[#a4aaa7] dark:hover:bg-white/10 cursor-pointer"
                      >
                        {t.pushDisableBtn}
                      </button>
                    </div>
                  ) : webPushStatus === 'denied' ? (
                    <div className="flex items-center gap-1.5 text-xs text-[#6b6f76] dark:text-[#989f9c]">
                      <BellOff className="h-3.5 w-3.5 shrink-0 text-red-500/80" />
                      <span className="truncate">{t.notificationsBlockedLabel}</span>
                    </div>
                  ) : webPushStatus === 'unsupported' ? (
                    <div className="flex items-center gap-1.5 text-xs text-[#6b6f76] dark:text-[#989f9c]">
                      <BellOff className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">
                        {t.notificationsUnsupportedLabel}
                      </span>
                    </div>
                  ) : webPushStatus === 'missing_vapid' ? (
                    <div className="flex items-center gap-1.5 text-xs text-amber-700 dark:text-amber-300">
                      <BellOff className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">{t.pushMissingVapidLabel}</span>
                    </div>
                  ) : (
                    <button
                      id="enable-push-btn"
                      type="button"
                      disabled={isSubscribingPush}
                      onClick={onEnableWebPush}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#2e483b] px-3 py-1.5 text-xs font-medium text-white transition hover:bg-[#243a2f] disabled:opacity-60 dark:bg-[#3f765b] dark:hover:bg-[#34644d] cursor-pointer"
                    >
                      {isSubscribingPush ? (
                        <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" />
                      ) : (
                        <BellRing className="h-3.5 w-3.5 shrink-0" />
                      )}
                      <span>
                        {isSubscribingPush ? t.pushSubscribing : t.enablePushBtn}
                      </span>
                    </button>
                  )}
                </div>

                <button
                  id="toggle-sound-btn"
                  type="button"
                  onClick={onToggleSound}
                  title={soundEnabled ? t.soundToggleOn : t.soundToggleOff}
                  aria-label={soundEnabled ? t.soundToggleOn : t.soundToggleOff}
                  className={`inline-flex shrink-0 items-center gap-1 rounded-xl border px-2.5 py-1.5 text-[11px] font-medium transition cursor-pointer ${
                    soundEnabled
                      ? 'border-[#2f3437]/10 bg-[#f7f6f3] text-[#2f3437] hover:bg-[#efeee9] dark:border-white/10 dark:bg-white/[0.06] dark:text-[#eceeed] dark:hover:bg-white/[0.11]'
                      : 'border-[#2f3437]/10 bg-transparent text-[#8b8e93] hover:bg-black/5 dark:border-white/10 dark:text-[#787e7b] dark:hover:bg-white/[0.06]'
                  }`}
                >
                  {soundEnabled ? (
                    <Volume2 className="h-3.5 w-3.5 text-[#2E6F53] dark:text-[#68b58f]" />
                  ) : (
                    <VolumeX className="h-3.5 w-3.5" />
                  )}
                  <span className="hidden sm:inline">
                    {soundEnabled ? t.soundToggleOn : t.soundToggleOff}
                  </span>
                </button>
              </div>

              {/* 1. My Friend ID Card + Own Avatar + Copy Button */}
              <div className="rounded-2xl border border-[#2e483b]/15 bg-white p-4 shadow-2xs dark:border-white/10 dark:bg-[#1f2623]">
                <div className="flex items-center justify-between gap-2.5">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <UserAvatar
                      name={profile.display_name || profile.email}
                      avatarUrl={profile.avatar_url}
                      sizeClass="h-10 w-10"
                      textClass="text-sm"
                    />
                    <div className="min-w-0">
                      <p className="text-[11px] font-medium text-[#6b6f76] dark:text-[#989f9c]">
                        {t.myFriendIdLabel}
                      </p>
                      <span
                        id="my-friend-code"
                        className="font-mono text-base font-bold tracking-wider text-[#2e483b] dark:text-[#7ccba4] tabular-nums"
                      >
                        {profile.friend_code}
                      </span>
                    </div>
                  </div>
                  <button
                    id="copy-friend-code-btn"
                    type="button"
                    onClick={handleCopy}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-[#2e483b]/20 bg-[#eef3f0] px-3 py-1.5 text-xs font-medium text-[#2e483b] transition hover:bg-[#e1ebe5] dark:border-[#4d9a76]/30 dark:bg-[#4d9a76]/15 dark:text-[#86d1ab] dark:hover:bg-[#4d9a76]/25 cursor-pointer"
                  >
                    {copied ? (
                      <>
                        <Check className="h-3.5 w-3.5" />
                        <span>{t.copiedId}</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        <span>{t.copyId}</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              {/* 2. Search & Add Friend */}
              <div className="rounded-2xl border border-[#2f3437]/8 bg-white p-4 shadow-2xs dark:border-white/10 dark:bg-[#1f2623]">
                <h3 className="text-xs font-semibold text-[#2f3437] dark:text-[#eceeed]">
                  {t.addFriendTitle}
                </h3>
                <form onSubmit={handleSearch} className="mt-2.5 flex gap-2">
                  <div className="relative flex-1">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#9b9a97]" />
                    <input
                      id="friend-search-input"
                      type="text"
                      placeholder={t.addFriendPlaceholder}
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      className="w-full rounded-xl border border-neutral-300 bg-white py-2 pl-8 pr-3 text-xs text-neutral-900 placeholder-neutral-400 caret-neutral-900 outline-none transition focus:border-[#2e483b] focus:bg-white dark:border-neutral-700 dark:bg-neutral-800 dark:text-white dark:placeholder-neutral-400 dark:caret-white dark:focus:border-[#4d9a76] dark:focus:bg-neutral-800"
                    />
                  </div>
                  <button
                    id="friend-search-btn"
                    type="submit"
                    disabled={!searchQuery.trim() || isSearching}
                    className="inline-flex shrink-0 items-center justify-center gap-1 rounded-xl bg-[#2e483b] px-3.5 py-2 text-xs font-medium text-white transition hover:bg-[#243a2f] disabled:opacity-45 dark:bg-[#3f765b] dark:hover:bg-[#34644d] cursor-pointer"
                  >
                    {isSearching ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <span>{t.searchFriendBtn}</span>
                    )}
                  </button>
                </form>

                {!isSupabaseConfigured && (
                  <p className="mt-2 text-[11px] text-[#8b8e93] dark:text-[#868c89]">
                    {t.friendDemoSearchHint}
                  </p>
                )}

                {searchFeedback && (
                  <p
                    id="friend-search-feedback"
                    role={searchFeedbackIsError ? 'alert' : 'status'}
                    className={`mt-2.5 rounded-xl px-3 py-2 text-xs ${
                      searchFeedbackIsError
                        ? 'border border-red-200 bg-red-50 font-medium text-red-700 dark:border-red-500/30 dark:bg-red-500/15 dark:text-red-300'
                        : 'bg-[#f7f6f3] text-[#6b6f76] dark:bg-white/[0.05] dark:text-[#a4aaa7]'
                    }`}
                  >
                    {searchFeedback}
                  </p>
                )}

                {searchResult && (
                  <div
                    id="friend-search-result"
                    className="mt-3 flex items-center justify-between gap-3 rounded-xl border border-[#2e483b]/15 bg-[#f7f9f8] p-3 dark:border-[#4d9a76]/25 dark:bg-[#4d9a76]/10"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <UserAvatar
                        name={searchResult.display_name}
                        avatarUrl={searchResult.avatar_url}
                        sizeClass="h-9 w-9"
                        textClass="text-sm"
                      />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-[#2f3437] dark:text-[#eceeed]">
                          {searchResult.display_name}
                        </p>
                        <p className="text-[11px] text-[#6b6f76] dark:text-[#a4aaa7] tabular-nums">
                          {searchResult.friend_code} •{' '}
                          {searchResult.study_progress}% • 🔥{' '}
                          {searchResult.streak_count}
                        </p>
                      </div>
                    </div>

                    {searchedRelation?.status === 'accepted' ? (
                      <span className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-emerald-500/12 px-2.5 py-1 text-xs font-medium text-emerald-700 dark:text-emerald-300">
                        <UserCheck className="h-3.5 w-3.5" />
                        <span>{t.friendAlreadyFriends}</span>
                      </span>
                    ) : searchedRelation?.status === 'pending' &&
                      searchedRelation.direction === 'outgoing' ? (
                      <span className="shrink-0 rounded-lg bg-[#2f3437]/[0.07] px-2.5 py-1 text-xs font-medium text-[#6b6f76] dark:bg-white/10 dark:text-[#a4aaa7]">
                        {t.friendRequestSentLabel}
                      </span>
                    ) : searchedRelation?.status === 'pending' &&
                      searchedRelation.direction === 'incoming' ? (
                      <button
                        type="button"
                        disabled={busyActionId === searchedRelation.friendship_id}
                        onClick={() =>
                          handleRespond(searchedRelation, 'accepted')
                        }
                        className="shrink-0 rounded-lg bg-[#2E6F53] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#245942] cursor-pointer"
                      >
                        {t.friendAcceptBtn}
                      </button>
                    ) : (
                      <button
                        id="friend-send-request-btn"
                        type="button"
                        disabled={busyActionId === searchResult.id}
                        onClick={() => handleAddFoundFriend(searchResult)}
                        className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-[#2e483b] px-3 py-1.5 text-xs font-medium text-white transition hover:bg-[#243a2f] disabled:opacity-50 dark:bg-[#3f765b] dark:hover:bg-[#34644d] cursor-pointer"
                      >
                        {busyActionId === searchResult.id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <UserPlus className="h-3.5 w-3.5" />
                        )}
                        <span>{t.friendSendRequestBtn}</span>
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* 3. Incoming Friend Requests */}
              {incomingRequests.length > 0 && (
                <div>
                  <div className="mb-2 flex items-center justify-between px-1">
                    <h3 className="text-xs font-semibold text-[#2f3437] dark:text-[#eceeed]">
                      {t.friendIncomingRequestsTitle}
                    </h3>
                    <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-semibold text-amber-800 dark:text-amber-300 tabular-nums">
                      {incomingRequests.length}
                    </span>
                  </div>
                  <div className="space-y-2">
                    {incomingRequests.map((rel) => {
                      const isBusy = busyActionId === rel.friendship_id
                      return (
                        <div
                          key={rel.friendship_id}
                          data-testid="incoming-friend-request"
                          className="flex items-center justify-between gap-2.5 rounded-2xl border border-amber-200/80 bg-white p-3 shadow-2xs dark:border-amber-500/25 dark:bg-[#1f2623]"
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            <UserAvatar
                              name={rel.friend.display_name}
                              avatarUrl={rel.friend.avatar_url}
                              sizeClass="h-9 w-9"
                              textClass="text-sm"
                              fallbackClass="bg-amber-500/15 text-amber-800 dark:text-amber-300"
                            />
                            <div className="min-w-0">
                              <p className="truncate text-sm font-semibold text-[#2f3437] dark:text-[#eceeed]">
                                {rel.friend.display_name}
                              </p>
                              <p className="text-[11px] text-[#6b6f76] dark:text-[#989f9c] tabular-nums">
                                {rel.friend.friend_code} •{' '}
                                {t.friendStudyProgressLabel}{' '}
                                {rel.friend.study_progress}%
                              </p>
                            </div>
                          </div>

                          <div className="flex shrink-0 items-center gap-1.5">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleRespond(rel, 'accepted')}
                              className="rounded-lg bg-[#2E6F53] px-2.5 py-1.5 text-xs font-medium text-white transition hover:bg-[#245942] disabled:opacity-50 dark:bg-[#3f765b] dark:hover:bg-[#34644d] cursor-pointer"
                            >
                              {t.friendAcceptBtn}
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleRespond(rel, 'rejected')}
                              className="rounded-lg border border-[#2f3437]/12 px-2.5 py-1.5 text-xs font-medium text-[#6b6f76] transition hover:bg-red-50 hover:text-red-600 disabled:opacity-50 dark:border-white/12 dark:text-[#a4aaa7] dark:hover:bg-red-500/15 dark:hover:text-red-400 cursor-pointer"
                            >
                              {t.friendRejectBtn}
                            </button>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                </div>
              )}

              {/* 4. Outgoing Pending Requests */}
              {outgoingRequests.length > 0 && (
                <div>
                  <h3 className="mb-2 px-1 text-xs font-semibold text-[#6b6f76] dark:text-[#a4aaa7]">
                    {t.friendOutgoingRequestsTitle} ({outgoingRequests.length})
                  </h3>
                  <div className="space-y-2">
                    {outgoingRequests.map((rel) => (
                      <div
                        key={rel.friendship_id}
                        className="flex items-center justify-between gap-2.5 rounded-xl border border-[#2f3437]/8 bg-white/80 p-3 dark:border-white/8 dark:bg-[#1f2623]/80"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-[#2f3437] dark:text-[#eceeed]">
                            {rel.friend.display_name}
                          </p>
                          <p className="text-[11px] text-[#8b8e93] dark:text-[#868c89]">
                            {rel.friend.friend_code} • {t.friendRequestSentLabel}
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={busyActionId === rel.friendship_id}
                          onClick={() => handleCancel(rel)}
                          className="shrink-0 rounded-lg border border-[#2f3437]/12 px-2.5 py-1 text-xs text-[#6b6f76] transition hover:bg-black/5 dark:border-white/12 dark:text-[#a4aaa7] dark:hover:bg-white/10 cursor-pointer"
                        >
                          {t.friendCancelRequestBtn}
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* 5. Accepted Friends List with Study Progress % & Chat trigger */}
              <div>
                <div className="mb-2 flex items-center justify-between px-1">
                  <h3 className="text-xs font-semibold text-[#2f3437] dark:text-[#eceeed]">
                    {t.friendListTitle}
                  </h3>
                  <span className="text-xs text-[#8b8e93] dark:text-[#868c89] tabular-nums">
                    {acceptedFriends.length}
                  </span>
                </div>

                {isLoadingRelations ? (
                  <div className="space-y-2">
                    {[1, 2].map((n) => (
                      <div
                        key={n}
                        className="h-20 animate-pulse rounded-2xl bg-[#2f3437]/[0.06] dark:bg-white/[0.06]"
                      />
                    ))}
                  </div>
                ) : acceptedFriends.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-[#2f3437]/15 bg-white/50 px-5 py-8 text-center dark:border-white/12 dark:bg-white/[0.02]">
                    <p className="text-sm font-semibold text-[#2f3437] dark:text-[#eceeed]">
                      {t.friendEmptyListTitle}
                    </p>
                    <p className="mt-1 text-xs text-[#6b6f76] dark:text-[#a4aaa7]">
                      {t.friendEmptyListSub}
                    </p>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {acceptedFriends.map((rel) => {
                      const progress = Math.max(
                        0,
                        Math.min(100, rel.friend.study_progress),
                      )
                      return (
                        <button
                          key={rel.friendship_id}
                          type="button"
                          data-testid="friend-list-item"
                          onClick={() => onOpenChat(rel.friend)}
                          className="group w-full rounded-2xl border border-[#2f3437]/8 bg-white p-3.5 text-left shadow-2xs transition hover:border-[#2e483b]/30 hover:shadow-sm dark:border-white/10 dark:bg-[#1f2623] dark:hover:border-[#4d9a76]/40 cursor-pointer"
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div className="flex min-w-0 items-center gap-2.5">
                              <div className="relative shrink-0">
                                <UserAvatar
                                  name={rel.friend.display_name}
                                  avatarUrl={rel.friend.avatar_url}
                                  sizeClass="h-10 w-10"
                                  textClass="text-sm"
                                />
                                {rel.unread_count > 0 && (
                                  <span
                                    aria-hidden="true"
                                    className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full border-2 border-white bg-red-500 dark:border-[#1f2623]"
                                  />
                                )}
                              </div>

                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5">
                                  <span className="truncate text-sm font-semibold text-[#2f3437] dark:text-[#eceeed]">
                                    {rel.friend.display_name}
                                  </span>
                                  {rel.unread_count > 0 && (
                                    <span
                                      data-testid="friend-unread-badge"
                                      className="inline-flex h-4 min-w-4 shrink-0 items-center justify-center rounded-full bg-red-500 px-1.5 text-[10px] font-bold text-white shadow-2xs tabular-nums"
                                    >
                                      {rel.unread_count > 99 ? '99+' : rel.unread_count}
                                    </span>
                                  )}
                                  <span className="shrink-0 text-[11px] font-medium text-amber-700 dark:text-amber-300 tabular-nums">
                                    🔥 {rel.friend.streak_count}
                                  </span>
                                </div>
                                <p className="mt-0.5 truncate text-xs text-[#6b6f76] dark:text-[#989f9c]">
                                  {rel.last_message
                                    ? rel.last_message
                                    : `${rel.friend.friend_code} • ${t.friendOpenChatHint}`}
                                </p>
                              </div>
                            </div>

                            <div className="flex shrink-0 flex-col items-end gap-1">
                              {rel.last_message_at && (
                                <span className="text-[10px] text-[#8b8e93] dark:text-[#7e8582] tabular-nums">
                                  {formatChatTime(rel.last_message_at)}
                                </span>
                              )}
                              <span className="inline-flex items-center gap-1 rounded-lg bg-[#2e483b]/8 px-2 py-1 text-[11px] font-medium text-[#2e483b] transition group-hover:bg-[#2e483b] group-hover:text-white dark:bg-[#4d9a76]/15 dark:text-[#86d1ab] dark:group-hover:bg-[#3f765b] dark:group-hover:text-white">
                                <MessageCircle className="h-3 w-3" />
                                <span className="tabular-nums">{progress}%</span>
                              </span>
                            </div>
                          </div>

                          {/* Friend Study Progress Bar */}
                          <div className="mt-3">
                            <div className="mb-1 flex items-center justify-between text-[11px]">
                              <span className="text-[#6b6f76] dark:text-[#989f9c]">
                                {t.friendStudyProgressLabel}
                              </span>
                              <span className="font-semibold text-[#2E6F53] dark:text-[#68b58f] tabular-nums">
                                {progress}%
                              </span>
                            </div>
                            <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#2f3437]/[0.07] dark:bg-white/[0.08]">
                              <div
                                className="h-full rounded-full bg-[#2E6F53] transition-all duration-300 dark:bg-[#4D9A76]"
                                style={{ width: `${progress}%` }}
                              />
                            </div>
                          </div>
                        </button>
                      )
                    })}
                  </div>
                )}
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
