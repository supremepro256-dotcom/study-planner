import { Crown, Download, Loader2, Target } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AdminPanelView } from './components/AdminPanelView'
import { AdvancedSettingsModal } from './components/AdvancedSettingsModal'
import { AuthScreen } from './components/AuthScreen'
import {
  ChatNotificationToast,
  type ChatToastItem,
} from './components/ChatNotificationToast'
import { ClockTimerCard } from './components/ClockTimerCard'
import { DailyHabitsCard } from './components/DailyHabitsCard'
import { EditProfileModal } from './components/EditProfileModal'
import { EditTaskModal } from './components/EditTaskModal'
import { FriendsChatDrawer } from './components/FriendsChatDrawer'
import { Header } from './components/Header'
import { MiniGameView } from './components/MiniGameView'
import {
  NATURE_BACKGROUNDS,
  NatureBackground,
  NatureSceneFooter,
} from './components/NatureBackground'
import { OnboardingTourModal } from './components/OnboardingTourModal'
import { ProgressOverview } from './components/ProgressOverview'
import { TaskList } from './components/TaskList'
import { ToastContainer } from './components/Toast'
import { usePreferences } from './context/preferencesStore'
import { usePwaInstall } from './hooks/usePwaInstall'
import { unlockAmbientVideoAudio } from './lib/ambientAudioEngine'
import { splitHabitsByRoutineType } from './lib/dailyRoutines'
import {
  AVATAR_CHANGE_COST,
  DISPLAY_NAME_CHANGE_COST,
  createUserDailyHabit,
  createUserTask,
  deleteUserDailyHabit,
  deleteUserTask,
  fetchUserDailyHabits,
  fetchUserTasks,
  getInitialSessionProfile,
  seedStarterDailyHabits,
  seedStarterTasksForUser,
  signOutAccount,
  syncSupabaseProfile,
  toggleUserDailyHabitDate,
  toggleUserTask,
  updateProfileDisplayName,
  updateUserTask,
  uploadUserAvatar,
} from './lib/dataService'
import { formatFullDate, getGreeting } from './lib/date'
import {
  buyDailyHabitSlot,
  processMembershipRenewal,
} from './lib/economyService'
import { getSubjectDisplayName } from './lib/i18n'
import { getEffectiveMembershipTier } from './lib/membership'
import {
  WALLPAPER_AUTO_ROTATE_MS,
  getDailyBackgroundIndex,
  getRandomBackgroundIndex,
} from './lib/natureBackgrounds'
import {
  getBrowserNotificationPermission,
  playChatNotificationSound,
  showBrowserChatNotification,
  unlockNotificationAudio,
} from './lib/notifications'
import { unlockPomodoroAudio } from './lib/pomodoroSounds'
import {
  type WebPushStatus,
  getWebPushStatus,
  subscribeDeviceToWebPush,
  unsubscribeDeviceFromWebPush,
} from './lib/pushService'
import {
  type QuestEventType,
  hasClaimableQuestReward,
  recordQuestEvent,
  syncQuestHabitStatus,
} from './lib/questsService'
import {
  type ChatAttachmentInput,
  editChatMessage,
  fetchConversationMessages,
  fetchFriendRelations,
  markConversationAsRead,
  removeFriendship,
  respondToFriendRequest,
  searchFriendByQuery,
  sendChatMessage,
  sendFriendRequest,
  subscribeToSocialRealtime,
  unsendChatMessage,
} from './lib/socialService'
import { isSupabaseConfigured, supabase } from './lib/supabase'
import { subscribeToProfileCredits } from './lib/xoGameService'
import type {
  AppSection,
  ChatMessage,
  DailyHabit,
  FriendProfile,
  FriendRelation,
  HabitInput,
  ProfileModalTab,
  QuestSnapshot,
  StudyTask,
  SurfaceMode,
  TaskInput,
  ToastMessage,
  UserProfile,
} from './types'

const SURFACE_MODE_KEY = 'study_planner_surface_mode_v1'
const SOUND_ENABLED_KEY = 'study_planner_chat_sound_v1'
const ONBOARDING_DONE_KEY = 'study_planner_onboarding_done_v1'

function formatChatMessagePreview(
  msg: Pick<
    ChatMessage,
    'content' | 'media_type' | 'media_url' | 'image_url' | 'file_name'
  >,
  dict: {
    chatVideoSentPreview: string
    chatAudioSentPreview: string
    chatDocSentPreview: (name?: string | null) => string
    chatImageSentPreview: string
  },
): string {
  const trimmed = msg.content.trim()
  if (trimmed) return trimmed
  if (msg.media_type === 'video') return dict.chatVideoSentPreview
  if (msg.media_type === 'audio') return dict.chatAudioSentPreview
  if (msg.media_type === 'document') return dict.chatDocSentPreview(msg.file_name)
  if (msg.media_type === 'image' || msg.image_url || msg.media_url) {
    return dict.chatImageSentPreview
  }
  return ''
}

function hasSeenOnboardingTour(): boolean {
  try {
    return window.localStorage.getItem(ONBOARDING_DONE_KEY) === 'true'
  } catch {
    return false
  }
}

function markOnboardingTourSeen(): void {
  try {
    window.localStorage.setItem(ONBOARDING_DONE_KEY, 'true')
  } catch {
    // ignore storage errors
  }
}

export function App() {
  const { lang, t, backgroundMode } = usePreferences()
  const dailyBgIndex = getDailyBackgroundIndex()
  const [activeBgIndex, setActiveBgIndex] = useState<number>(dailyBgIndex)
  const [nextBgIndex, setNextBgIndex] = useState<number>(() =>
    getRandomBackgroundIndex(dailyBgIndex),
  )
  const nextBgIndexRef = useRef<number>(nextBgIndex)
  const [profile, setProfile] = useState<UserProfile | null>(null)
  const [tasks, setTasks] = useState<StudyTask[]>([])
  const [habits, setHabits] = useState<DailyHabit[]>([])
  const [questSnapshot, setQuestSnapshot] = useState<QuestSnapshot | null>(null)
  const [isAuthChecking, setIsAuthChecking] = useState(true)
  const [isLoadingTasks, setIsLoadingTasks] = useState(false)
  const [isLoadingHabits, setIsLoadingHabits] = useState(false)
  const [selectedSubject, setSelectedSubject] = useState('ทั้งหมด')
  const [editingTask, setEditingTask] = useState<StudyTask | null>(null)
  const [profileModalOpen, setProfileModalOpen] = useState(false)
  const [profileModalTab, setProfileModalTab] =
    useState<ProfileModalTab>('profile')
  const [advancedSettingsOpen, setAdvancedSettingsOpen] = useState(false)
  const [activeSection, setActiveSection] = useState<AppSection>(() => {
    if (
      typeof window !== 'undefined' &&
      window.location.pathname.replace(/\/+$/, '') === '/admin'
    ) {
      return 'admin'
    }
    return 'planner'
  })
  const [onboardingOpen, setOnboardingOpen] = useState(false)
  const [toasts, setToasts] = useState<ToastMessage[]>([])

  const handleOpenProfileModal = useCallback(
    (tab: ProfileModalTab = 'profile') => {
      setProfileModalTab(tab)
      setProfileModalOpen(true)
    },
    [],
  )

  const handleSelectSection = useCallback((section: AppSection) => {
    setActiveSection(section)
    if (typeof window === 'undefined') return
    const currentPath = window.location.pathname.replace(/\/+$/, '') || '/'
    const targetPath = section === 'admin' ? '/admin' : '/'
    if (currentPath !== targetPath) {
      window.history.pushState({ section }, '', targetPath)
    }
  }, [])

  useEffect(() => {
    const onPopState = () => {
      const path = window.location.pathname.replace(/\/+$/, '') || '/'
      setActiveSection(path === '/admin' ? 'admin' : 'planner')
    }
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [])

  // Friends, LINE-style Chat & Web Push Notifications state
  const [friendsDrawerOpen, setFriendsDrawerOpen] = useState(false)
  const [relations, setRelations] = useState<FriendRelation[]>([])
  const [isLoadingRelations, setIsLoadingRelations] = useState(false)
  const [activeChatFriend, setActiveChatFriend] =
    useState<FriendProfile | null>(null)
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([])
  const [isLoadingMessages, setIsLoadingMessages] = useState(false)
  const [chatToasts, setChatToasts] = useState<ChatToastItem[]>([])
  const [webPushStatus, setWebPushStatus] =
    useState<WebPushStatus>('unsubscribed')
  const [isSubscribingPush, setIsSubscribingPush] = useState(false)
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => {
    try {
      const saved = window.localStorage.getItem(SOUND_ENABLED_KEY)
      return saved !== 'false'
    } catch {
      return true
    }
  })

  // Refs for fresh state inside Realtime listeners without resubscribing
  const friendsDrawerOpenRef = useRef(friendsDrawerOpen)
  const activeChatFriendRef = useRef<FriendProfile | null>(activeChatFriend)
  const relationsRef = useRef<FriendRelation[]>(relations)
  const soundEnabledRef = useRef(soundEnabled)
  const tRef = useRef(t)

  useEffect(() => {
    nextBgIndexRef.current = nextBgIndex
  }, [nextBgIndex])

  useEffect(() => {
    friendsDrawerOpenRef.current = friendsDrawerOpen
  }, [friendsDrawerOpen])

  useEffect(() => {
    activeChatFriendRef.current = activeChatFriend
  }, [activeChatFriend])

  useEffect(() => {
    relationsRef.current = relations
  }, [relations])

  useEffect(() => {
    soundEnabledRef.current = soundEnabled
  }, [soundEnabled])

  useEffect(() => {
    tRef.current = t
  }, [t])

  // Unlock Web Audio contexts (chat + Pomodoro + ambient video sound) on first user gesture
  useEffect(() => {
    const unlock = () => {
      unlockNotificationAudio()
      unlockPomodoroAudio()
      unlockAmbientVideoAudio()
    }
    window.addEventListener('pointerdown', unlock, { once: true })
    window.addEventListener('keydown', unlock, { once: true })
    return () => {
      window.removeEventListener('pointerdown', unlock)
      window.removeEventListener('keydown', unlock)
    }
  }, [])

  // Advance to preloaded random 4K wallpaper (never repeating back-to-back) and queue next preload
  const handleNextRandomWallpaper = useCallback(() => {
    const promoted = nextBgIndexRef.current
    const upcoming = getRandomBackgroundIndex(promoted)
    nextBgIndexRef.current = upcoming
    setActiveBgIndex(promoted)
    setNextBgIndex(upcoming)
  }, [])

  // Auto-rotate 4K still nature wallpapers every 5 minutes (300,000 ms) when in photo mode
  useEffect(() => {
    if (backgroundMode !== 'photo') return
    const timerId = window.setInterval(() => {
      handleNextRandomWallpaper()
    }, WALLPAPER_AUTO_ROTATE_MS)
    return () => window.clearInterval(timerId)
  }, [backgroundMode, handleNextRandomWallpaper])

  const [surfaceMode, setSurfaceMode] = useState<SurfaceMode>(() => {
    try {
      const saved = window.localStorage.getItem(SURFACE_MODE_KEY)
      return saved === 'solid' ? 'solid' : 'glass'
    } catch {
      return 'glass'
    }
  })

  const currentBackground =
    NATURE_BACKGROUNDS[activeBgIndex] ?? NATURE_BACKGROUNDS[0]
  const nextBackground =
    NATURE_BACKGROUNDS[nextBgIndex] ?? NATURE_BACKGROUNDS[0]

  const { canInstall, promptInstall } = usePwaInstall()

  const addToast = useCallback(
    (message: string, type: ToastMessage['type'] = 'success') => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
      setToasts((prev) => [...prev.slice(-2), { id, type, message }])
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((item) => item.id !== id))
      }, 3600)
    },
    [],
  )

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id))
  }, [])

  const pushChatToast = useCallback((item: ChatToastItem) => {
    setChatToasts((prev) => [...prev.slice(-2), item])
    window.setTimeout(() => {
      setChatToasts((prev) => prev.filter((toast) => toast.id !== item.id))
    }, 5200)
  }, [])

  const dismissChatToast = useCallback((id: string) => {
    setChatToasts((prev) => prev.filter((item) => item.id !== id))
  }, [])

  const formatStreakNotice = useCallback(
    (notice: string | null | undefined) => {
      if (!notice) return null
      if (notice.startsWith('🔥 ')) {
        const count = notice.replace('🔥 ', '')
        return lang === 'en'
          ? `Awesome! You are on a 🔥 ${count}-day streak!`
          : `ยอดเยี่ยม! เข้าใช้งานต่อเนื่อง 🔥 ${count} วันติดแล้ว`
      }
      if (notice === 'RESET_1') {
        return lang === 'en'
          ? 'Fresh start — today is Day 1 of your new streak!'
          : 'เริ่มต้นนับสถิติใหม่อีกครั้ง — วันนี้วันที่ 1 ติดต่อกัน'
      }
      return notice
    },
    [lang],
  )

  const refreshFriendRelations = useCallback(
    async (userId: string, silent = false) => {
      if (!silent) setIsLoadingRelations(true)
      try {
        const list = await fetchFriendRelations(userId)
        setRelations(list)
      } catch (err) {
        if (!silent) {
          addToast(
            err instanceof Error ? err.message : tRef.current.toastFriendLoadError,
            'error',
          )
        }
      } finally {
        if (!silent) setIsLoadingRelations(false)
      }
    },
    [addToast],
  )

  const loadWorkspaceDataForUser = useCallback(
    async (userId: string) => {
      setIsLoadingTasks(true)
      setIsLoadingHabits(true)
      setIsLoadingRelations(true)
      try {
        const [taskList, habitList, renewalPatch] = await Promise.all([
          fetchUserTasks(userId),
          fetchUserDailyHabits(userId),
          processMembershipRenewal(userId).catch(() => null),
        ])
        setTasks(taskList)
        setHabits(habitList)
        if (renewalPatch) {
          setProfile((prev) => (prev ? { ...prev, ...renewalPatch } : prev))
        }
        void syncQuestHabitStatus(userId, habitList)
          .then((snap) => setQuestSnapshot(snap))
          .catch(() => {})
        await refreshFriendRelations(userId, true)
      } catch (err) {
        addToast(
          err instanceof Error
            ? err.message
            : lang === 'en'
              ? 'Unable to load workspace data'
              : 'ไม่สามารถโหลดข้อมูลได้',
          'error',
        )
      } finally {
        setIsLoadingTasks(false)
        setIsLoadingHabits(false)
        setIsLoadingRelations(false)
      }
    },
    [addToast, lang, refreshFriendRelations],
  )

  // Initial session + streak check & OAuth callback sync
  useEffect(() => {
    let active = true

    async function bootstrap() {
      try {
        const { profile: initialProfile, streakNotice } =
          await getInitialSessionProfile()
        if (!active) return
        setProfile(initialProfile)
        if (initialProfile) {
          const formatted = formatStreakNotice(streakNotice)
          if (formatted) addToast(formatted, 'info')
          if (!hasSeenOnboardingTour()) {
            setOnboardingOpen(true)
          }
          await loadWorkspaceDataForUser(initialProfile.id)
        }
      } catch (err) {
        if (active) {
          addToast(
            err instanceof Error
              ? err.message
              : 'ไม่สามารถตรวจสอบสถานะผู้ใช้ได้',
            'error',
          )
        }
      } finally {
        if (active) setIsAuthChecking(false)
      }
    }

    bootstrap()

    if (isSupabaseConfigured && supabase) {
      const {
        data: { subscription },
      } = supabase.auth.onAuthStateChange((event, session) => {
        if (event === 'SIGNED_OUT') {
          setProfile(null)
          setTasks([])
          setHabits([])
          setQuestSnapshot(null)
          setRelations([])
          setActiveChatFriend(null)
          setChatMessages([])
          setChatToasts([])
          setFriendsDrawerOpen(false)
          setOnboardingOpen(false)
          setActiveSection('planner')
          setSelectedSubject('ทั้งหมด')
        } else if (event === 'SIGNED_IN' && session?.user) {
          void syncSupabaseProfile(session.user)
            .then(({ profile: synced }) => {
              if (!active) return
              if (!hasSeenOnboardingTour()) {
                setOnboardingOpen(true)
              }
              setProfile((prev) => {
                if (prev?.id === synced.id) return synced
                void loadWorkspaceDataForUser(synced.id)
                return synced
              })
            })
            .catch(() => {
              // handled by bootstrap if initial load
            })
        }
      })
      return () => {
        active = false
        subscription.unsubscribe()
      }
    }

    return () => {
      active = false
    }
  }, [addToast, formatStreakNotice, loadWorkspaceDataForUser])

  const handleOpenChatWithFriend = useCallback(
    async (friend: FriendProfile) => {
      if (!profile) return
      setFriendsDrawerOpen(true)
      setActiveChatFriend(friend)
      setChatToasts((prev) => prev.filter((item) => item.friendId !== friend.id))
      setIsLoadingMessages(true)
      try {
        const msgs = await fetchConversationMessages(profile.id, friend.id)
        const hasUnreadFromFriend = msgs.some(
          (m) => m.sender_id === friend.id && !m.is_read,
        )
        setChatMessages(
          hasUnreadFromFriend
            ? msgs.map((m) =>
                m.sender_id === friend.id ? { ...m, is_read: true } : m,
              )
            : msgs,
        )
        await markConversationAsRead(profile.id, friend.id)
        setRelations((prev) =>
          prev.map((r) =>
            r.friend.id === friend.id ? { ...r, unread_count: 0 } : r,
          ),
        )
      } catch (err) {
        addToast(
          err instanceof Error ? err.message : 'ไม่สามารถโหลดข้อความแชทได้',
          'error',
        )
      } finally {
        setIsLoadingMessages(false)
      }
    },
    [profile, addToast],
  )

  const handleOpenChatByFriendId = useCallback(
    (friendId: string) => {
      const found = relationsRef.current.find((r) => r.friend.id === friendId)
      if (found) {
        void handleOpenChatWithFriend(found.friend)
      } else {
        setFriendsDrawerOpen(true)
      }
    },
    [handleOpenChatWithFriend],
  )

  const handleOpenChatByFriendIdRef = useRef(handleOpenChatByFriendId)
  useEffect(() => {
    handleOpenChatByFriendIdRef.current = handleOpenChatByFriendId
  }, [handleOpenChatByFriendId])

  const activeUserId = profile?.id ?? null

  // Real-time Supabase Subscription for Chat Messages (INSERT/UPDATE/DELETE), Read Receipts, Friend Requests, Toast & Sound
  useEffect(() => {
    if (!activeUserId) return

    const userId = activeUserId
    const unsubscribe = subscribeToSocialRealtime(userId, {
      onMessageInsert: (incoming) => {
        const currentFriend = activeChatFriendRef.current
        const isDrawerOpen = friendsDrawerOpenRef.current
        const belongsToActiveChat =
          Boolean(currentFriend) &&
          ((incoming.sender_id === userId &&
            incoming.receiver_id === currentFriend?.id) ||
            (incoming.sender_id === currentFriend?.id &&
              incoming.receiver_id === userId))

        // Incoming message from a friend (not our own echo)
        if (incoming.sender_id !== userId) {
          const isViewingThisChat =
            isDrawerOpen && currentFriend?.id === incoming.sender_id
          const isTabBackgrounded =
            document.hidden || !document.hasFocus()

          if (belongsToActiveChat) {
            const displayMsg =
              isViewingThisChat && !isTabBackgrounded
                ? { ...incoming, is_read: true }
                : incoming
            setChatMessages((prev) =>
              prev.some((m) => m.id === incoming.id)
                ? prev
                : [...prev, displayMsg],
            )
          }

          const senderRelation = relationsRef.current.find(
            (r) => r.friend.id === incoming.sender_id,
          )
          const senderName =
            senderRelation?.friend.display_name ||
            (document.documentElement.lang === 'en' ? 'Friend' : 'เพื่อน')
          const previewText = formatChatMessagePreview(incoming, tRef.current)

          if (isViewingThisChat && !isTabBackgrounded) {
            void markConversationAsRead(userId, incoming.sender_id)
            setRelations((prev) =>
              prev.map((r) =>
                r.friend.id === incoming.sender_id
                  ? {
                      ...r,
                      unread_count: 0,
                      last_message: previewText,
                      last_message_at: incoming.created_at,
                    }
                  : r,
              ),
            )
          } else {
            // Update unread badge & preview immediately
            setRelations((prev) =>
              prev.map((r) =>
                r.friend.id === incoming.sender_id
                  ? {
                      ...r,
                      unread_count: r.unread_count + 1,
                      last_message: previewText,
                      last_message_at: incoming.created_at,
                    }
                  : r,
              ),
            )

            // Play soft Web Audio notification chime
            if (soundEnabledRef.current) {
              playChatNotificationSound()
            }

            // Show top-right in-app chat toast when user is on another screen
            if (!isViewingThisChat) {
              pushChatToast({
                id: `${incoming.id}-${Date.now()}`,
                friendId: incoming.sender_id,
                friendName: senderName,
                content: previewText,
                createdAt: incoming.created_at,
              })
            }

            // Show Web Notification (Desktop / Android PWA) when user switched tabs
            if (
              isTabBackgrounded &&
              getBrowserNotificationPermission() === 'granted'
            ) {
              void showBrowserChatNotification({
                title: tRef.current.browserNotificationTitle(senderName),
                body: previewText,
                tag: `chat-${incoming.sender_id}`,
                onClick: () =>
                  handleOpenChatByFriendIdRef.current(incoming.sender_id),
              })
            }
          }
        } else if (belongsToActiveChat) {
          setChatMessages((prev) =>
            prev.some((m) => m.id === incoming.id) ? prev : [...prev, incoming],
          )
        }

        void refreshFriendRelations(userId, true)
      },
      onMessageUpdate: (updated) => {
        setChatMessages((prev) =>
          prev.map((m) => (m.id === updated.id ? { ...m, ...updated } : m)),
        )
        void refreshFriendRelations(userId, true)
      },
      onMessageDelete: (deletedId) => {
        setChatMessages((prev) => prev.filter((m) => m.id !== deletedId))
        void refreshFriendRelations(userId, true)
      },
      onFriendshipChange: (change) => {
        void refreshFriendRelations(userId, true)

        if (
          change?.eventType === 'INSERT' &&
          change.addresseeId === userId &&
          change.status === 'pending'
        ) {
          if (soundEnabledRef.current) {
            playChatNotificationSound()
          }
          addToast(tRef.current.toastIncomingFriendRequest, 'info')
        } else if (
          change?.eventType === 'UPDATE' &&
          change.requesterId === userId &&
          change.status === 'accepted'
        ) {
          if (soundEnabledRef.current) {
            playChatNotificationSound()
          }
          addToast(tRef.current.toastFriendRequestAcceptedByPeer, 'success')
        }
      },
    })

    // Sync friend requests & mark active chat as read automatically when returning to the tab
    const handleVisibilityOrFocus = () => {
      if (document.hidden) return
      void refreshFriendRelations(userId, true)
      const currentFriend = activeChatFriendRef.current
      if (friendsDrawerOpenRef.current && currentFriend) {
        void markConversationAsRead(userId, currentFriend.id)
        setChatMessages((prev) =>
          prev.map((m) =>
            m.sender_id === currentFriend.id && !m.is_read
              ? { ...m, is_read: true }
              : m,
          ),
        )
        setRelations((prev) =>
          prev.map((r) =>
            r.friend.id === currentFriend.id ? { ...r, unread_count: 0 } : r,
          ),
        )
      }
    }
    window.addEventListener('focus', handleVisibilityOrFocus)
    document.addEventListener('visibilitychange', handleVisibilityOrFocus)

    return () => {
      unsubscribe()
      window.removeEventListener('focus', handleVisibilityOrFocus)
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus)
    }
  }, [activeUserId, refreshFriendRelations, pushChatToast, addToast])

  // Real-time Profile Economy sync (credits, gems, quotas, achievements, admin status)
  useEffect(() => {
    if (!activeUserId) return
    return subscribeToProfileCredits(activeUserId, (patch) => {
      setProfile((prev) => {
        if (!prev) return prev
        let changed = false
        for (const [key, value] of Object.entries(patch)) {
          if (value !== undefined && prev[key as keyof UserProfile] !== value) {
            changed = true
            break
          }
        }
        return changed ? { ...prev, ...patch } : prev
      })
    })
  }, [activeUserId])

  const handleProfileEconomyUpdated = useCallback(
    (patch: Partial<UserProfile>) => {
      setProfile((prev) => {
        if (!prev) return prev
        let changed = false
        for (const [key, value] of Object.entries(patch)) {
          if (value !== undefined && prev[key as keyof UserProfile] !== value) {
            changed = true
            break
          }
        }
        return changed ? { ...prev, ...patch } : prev
      })
    },
    [],
  )

  const handleToggleSurfaceMode = () => {
    setSurfaceMode((prev) => {
      const next: SurfaceMode = prev === 'glass' ? 'solid' : 'glass'
      try {
        window.localStorage.setItem(SURFACE_MODE_KEY, next)
      } catch {
        // ignore storage errors
      }
      return next
    })
  }

  const handleToggleSound = () => {
    setSoundEnabled((prev) => {
      const next = !prev
      try {
        window.localStorage.setItem(SOUND_ENABLED_KEY, String(next))
      } catch {
        // ignore storage errors
      }
      if (next) {
        unlockNotificationAudio()
        playChatNotificationSound()
      }
      return next
    })
  }

  // Probe current Web Push subscription status & listen for SW notificationclick messages
  useEffect(() => {
    void getWebPushStatus().then((status) => setWebPushStatus(status))

    if (!('serviceWorker' in navigator)) return
    const onSwMessage = (event: MessageEvent) => {
      const payload = event.data as { type?: string; friendId?: string } | undefined
      if (payload?.type === 'OPEN_FRIEND_CHAT' && payload.friendId) {
        handleOpenChatByFriendId(payload.friendId)
      }
    }
    navigator.serviceWorker.addEventListener('message', onSwMessage)
    return () => {
      navigator.serviceWorker.removeEventListener('message', onSwMessage)
    }
  }, [handleOpenChatByFriendId])

  // Open chat automatically if launched from an Android Push Notification (/?chat=<friendId>)
  useEffect(() => {
    if (!profile || relations.length === 0) return
    const params = new URLSearchParams(window.location.search)
    const targetFriendId = params.get('chat')
    if (!targetFriendId) return

    const matched = relations.find((r) => r.friend.id === targetFriendId)
    if (!matched) return

    params.delete('chat')
    const cleanUrl = `${window.location.pathname}${
      params.toString() ? `?${params.toString()}` : ''
    }`
    window.history.replaceState({}, '', cleanUrl)
    const timer = window.setTimeout(() => {
      void handleOpenChatWithFriend(matched.friend)
    }, 0)
    return () => window.clearTimeout(timer)
  }, [profile, relations, handleOpenChatWithFriend])

  const handleEnableWebPush = async () => {
    if (!profile || isSubscribingPush) return
    unlockNotificationAudio()
    setIsSubscribingPush(true)
    try {
      const result = await subscribeDeviceToWebPush(profile.id)
      setWebPushStatus(result.status)
      if (result.status === 'subscribed') {
        if (soundEnabled) playChatNotificationSound()
        addToast(t.toastPushSubscribed, 'success')
      } else if (result.status === 'denied') {
        addToast(t.toastNotificationsDenied, 'info')
      } else if (result.status === 'unsupported') {
        addToast(t.toastNotificationsUnsupported, 'info')
      } else if (result.status === 'missing_vapid') {
        addToast(t.toastPushMissingVapid, 'error')
      }
    } catch (err) {
      addToast(
        err instanceof Error
          ? err.message
          : 'ไม่สามารถเปิดแจ้งเตือนมือถือ (Push) ได้',
        'error',
      )
    } finally {
      setIsSubscribingPush(false)
    }
  }

  const handleDisableWebPush = async () => {
    if (!profile || isSubscribingPush) return
    setIsSubscribingPush(true)
    try {
      const nextStatus = await unsubscribeDeviceFromWebPush(profile.id)
      setWebPushStatus(nextStatus)
      addToast(t.toastPushUnsubscribed, 'info')
    } catch (err) {
      addToast(
        err instanceof Error ? err.message : 'ไม่สามารถปิดการแจ้งเตือนได้',
        'error',
      )
    } finally {
      setIsSubscribingPush(false)
    }
  }

  const handleAuthenticated = async (
    authedProfile: UserProfile,
    streakNotice?: string | null,
  ) => {
    setProfile(authedProfile)
    const isAdminRoute =
      typeof window !== 'undefined' &&
      window.location.pathname.replace(/\/+$/, '') === '/admin'
    handleSelectSection(isAdminRoute ? 'admin' : 'planner')
    setSelectedSubject('ทั้งหมด')
    if (!hasSeenOnboardingTour()) {
      setOnboardingOpen(true)
    }
    const formatted = formatStreakNotice(streakNotice)
    if (formatted) addToast(formatted, 'info')
    await loadWorkspaceDataForUser(authedProfile.id)
  }

  const handleCloseOnboardingTour = useCallback(() => {
    markOnboardingTourSeen()
    setOnboardingOpen(false)
  }, [])

  const handlePomodoroComplete = useCallback(() => {
    addToast(tRef.current.clockPomodoroDoneToast, 'success')
  }, [addToast])

  const handleSignOut = async () => {
    try {
      await signOutAccount()
      setProfile(null)
      setTasks([])
      setHabits([])
      setRelations([])
      setActiveChatFriend(null)
      setChatMessages([])
      setChatToasts([])
      setFriendsDrawerOpen(false)
      setOnboardingOpen(false)
      handleSelectSection('planner')
      setSelectedSubject('ทั้งหมด')
      addToast(t.toastSignedOut, 'info')
    } catch (err) {
      addToast(
        err instanceof Error ? err.message : 'ไม่สามารถออกจากระบบได้',
        'error',
      )
    }
  }

  // Study Tasks Handlers
  const handleAddTask = async (input: TaskInput) => {
    if (!profile) return
    try {
      const created = await createUserTask(profile.id, input)
      setTasks((prev) => [created, ...prev])
      addToast(t.toastTaskAdded(getSubjectDisplayName(created.subject, lang)))
    } catch (err) {
      addToast(
        err instanceof Error ? err.message : 'ไม่สามารถเพิ่มรายการได้',
        'error',
      )
      throw err
    }
  }

  const handleToggleTask = async (task: StudyTask) => {
    if (!profile) return
    const nextCompleted = !task.is_completed
    setTasks((prev) =>
      prev.map((item) =>
        item.id === task.id
          ? {
              ...item,
              is_completed: nextCompleted,
              completed_at: nextCompleted ? new Date().toISOString() : null,
            }
          : item,
      ),
    )

    try {
      const updated = await toggleUserTask(profile.id, task.id, nextCompleted)
      setTasks((prev) =>
        prev.map((item) => (item.id === updated.id ? updated : item)),
      )
    } catch (err) {
      setTasks((prev) =>
        prev.map((item) => (item.id === task.id ? task : item)),
      )
      addToast(
        err instanceof Error ? err.message : 'ไม่สามารถอัปเดตสถานะได้',
        'error',
      )
    }
  }

  const handleSaveEditedTask = async (taskId: string, input: TaskInput) => {
    if (!profile) return
    const updated = await updateUserTask(profile.id, taskId, input)
    setTasks((prev) =>
      prev.map((item) => (item.id === updated.id ? updated : item)),
    )
    addToast(t.toastTaskUpdated)
  }

  const handleDeleteTask = async (task: StudyTask) => {
    if (!profile) return
    const previous = tasks
    setTasks((prev) => prev.filter((item) => item.id !== task.id))
    try {
      await deleteUserTask(profile.id, task.id)
      addToast(t.toastTaskDeleted, 'info')
    } catch (err) {
      setTasks(previous)
      addToast(
        err instanceof Error ? err.message : 'ไม่สามารถลบรายการได้',
        'error',
      )
    }
  }

  const handleSeedStarterTasks = async () => {
    if (!profile) return
    try {
      const created = await seedStarterTasksForUser(profile.id)
      setTasks((prev) => [...created, ...prev])
      addToast(t.toastStarterTasksAdded)
    } catch (err) {
      addToast(
        err instanceof Error ? err.message : 'ไม่สามารถเพิ่มตัวอย่างได้',
        'error',
      )
    }
  }

  const handleQuestEventRecorded = useCallback(
    (eventType: QuestEventType) => {
      if (!activeUserId) return
      void recordQuestEvent(activeUserId, eventType)
        .then((next) => {
          if (next) setQuestSnapshot(next)
        })
        .catch(() => {})
    },
    [activeUserId],
  )

  // Daily Habits Handlers
  const syncHabitsToQuests = useCallback(
    (userId: string, nextHabits: DailyHabit[]) => {
      void syncQuestHabitStatus(userId, nextHabits)
        .then((snap) => setQuestSnapshot(snap))
        .catch(() => {})
    },
    [],
  )

  const handleAddHabit = async (input: HabitInput) => {
    if (!profile) return
    try {
      const created = await createUserDailyHabit(profile.id, input)
      setHabits((prev) => {
        const next = [...prev, created]
        syncHabitsToQuests(profile.id, next)
        return next
      })
      addToast(t.toastHabitAdded(created.title))
    } catch (err) {
      addToast(
        err instanceof Error ? err.message : 'ไม่สามารถเพิ่มกิจวัตรได้',
        'error',
      )
      throw err
    }
  }

  const handleToggleHabitDate = async (habit: DailyHabit, dateStr: string) => {
    if (!profile) return
    const exists = habit.completed_dates.includes(dateStr)
    const nextDates = exists
      ? habit.completed_dates.filter((d) => d !== dateStr)
      : [...habit.completed_dates, dateStr]

    setHabits((prev) => {
      const next = prev.map((item) =>
        item.id === habit.id
          ? { ...item, completed_dates: nextDates }
          : item,
      )
      syncHabitsToQuests(profile.id, next)
      return next
    })

    try {
      const updated = await toggleUserDailyHabitDate(
        profile.id,
        habit.id,
        nextDates,
      )
      setHabits((prev) =>
        prev.map((item) => (item.id === updated.id ? updated : item)),
      )
    } catch (err) {
      setHabits((prev) => {
        const rolled = prev.map((item) => (item.id === habit.id ? habit : item))
        syncHabitsToQuests(profile.id, rolled)
        return rolled
      })
      addToast(
        err instanceof Error ? err.message : 'ไม่สามารถอัปเดตกิจวัตรได้',
        'error',
      )
    }
  }

  const handleDeleteHabit = async (habit: DailyHabit) => {
    if (!profile) return
    const previous = habits
    const nextList = habits.filter((item) => item.id !== habit.id)
    setHabits(nextList)
    syncHabitsToQuests(profile.id, nextList)
    try {
      await deleteUserDailyHabit(profile.id, habit.id)
      addToast(t.toastHabitDeleted, 'info')
    } catch (err) {
      setHabits(previous)
      syncHabitsToQuests(profile.id, previous)
      addToast(
        err instanceof Error ? err.message : 'ไม่สามารถลบกิจวัตรได้',
        'error',
      )
    }
  }

  const handleSeedStarterHabits = async () => {
    if (!profile) return
    try {
      const created = await seedStarterDailyHabits(profile.id, lang, habits)
      setHabits((prev) => {
        const next = [...prev, ...created]
        syncHabitsToQuests(profile.id, next)
        return next
      })
      addToast(t.toastStarterHabitsAdded)
    } catch (err) {
      addToast(
        err instanceof Error ? err.message : 'ไม่สามารถเพิ่มตัวอย่างกิจวัตรได้',
        'error',
      )
    }
  }

  const handleBuyHabitSlot = async () => {
    if (!profile) return
    try {
      const { personalHabits } = splitHabitsByRoutineType(habits)
      const res = await buyDailyHabitSlot(profile.id, personalHabits.length)
      handleProfileEconomyUpdated({
        credits: res.credits,
        daily_habit_slots: res.daily_habit_slots,
      })
      addToast(
        t.habitSlotBoughtToast(res.purchasedSlots, res.pricePaid),
        'success',
      )
    } catch (err) {
      const code = err instanceof Error ? err.message : ''
      if (code === 'INSUFFICIENT_CREDITS') {
        addToast(t.xoErrorInsufficient, 'error')
      } else if (code === 'MAX_PERSONAL_HABIT_SLOTS_REACHED') {
        addToast(t.habitSlotMaxReachedErr, 'info')
      } else if (code === 'ECONOMY_SCHEMA_NOT_READY') {
        addToast(t.economyErrSchemaNotReady, 'error')
      } else {
        addToast(code || 'ไม่สามารถปลดล็อกช่องกิจวัตรได้', 'error')
      }
    }
  }

  // Friends & LINE-style Chat Handlers
  const handleOpenFriendsDrawer = () => {
    setFriendsDrawerOpen(true)
    if (profile) {
      void refreshFriendRelations(profile.id, false)
    }
  }

  const handleSearchFriend = async (query: string) => {
    if (!profile) return null
    try {
      return await searchFriendByQuery(profile.id, query)
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : t.toastFriendSearchError
      addToast(msg, 'error')
      throw err
    }
  }

  const handleSendFriendRequest = async (friend: FriendProfile) => {
    if (!profile) return
    try {
      const outcome = await sendFriendRequest(profile.id, friend.id)
      if (outcome === 'sent') {
        addToast(t.toastFriendRequestSent(friend.display_name), 'success')
      } else if (outcome === 'already_friends') {
        addToast(t.toastFriendAlreadyFriends(friend.display_name), 'info')
      } else if (outcome === 'already_pending_outgoing') {
        addToast(
          t.toastFriendAlreadyPendingOutgoing(friend.display_name),
          'info',
        )
      } else if (outcome === 'already_pending_incoming') {
        addToast(
          t.toastFriendAlreadyPendingIncoming(friend.display_name),
          'info',
        )
      }
      await refreshFriendRelations(profile.id, true)
    } catch (err) {
      addToast(
        err instanceof Error ? err.message : 'ไม่สามารถส่งคำขอเป็นเพื่อนได้',
        'error',
      )
      throw err
    }
  }

  const handleRespondFriendRequest = async (
    relation: FriendRelation,
    decision: 'accepted' | 'rejected',
  ) => {
    if (!profile) return
    try {
      await respondToFriendRequest(relation.friendship_id, decision)
      if (decision === 'accepted') {
        addToast(t.toastFriendAccepted(relation.friend.display_name))
      } else {
        addToast(t.toastFriendRejected, 'info')
      }
      await refreshFriendRelations(profile.id, true)
    } catch (err) {
      addToast(
        err instanceof Error ? err.message : 'ไม่สามารถดำเนินการคำขอได้',
        'error',
      )
    }
  }

  const handleCancelFriendRequest = async (relation: FriendRelation) => {
    if (!profile) return
    try {
      await removeFriendship(relation.friendship_id)
      addToast(t.toastFriendRequestCanceled, 'info')
      await refreshFriendRelations(profile.id, true)
    } catch (err) {
      addToast(
        err instanceof Error ? err.message : 'ไม่สามารถยกเลิกคำขอได้',
        'error',
      )
    }
  }

  const handleSendChatMessage = async (
    content: string,
    attachment?: ChatAttachmentInput | null,
    onProgress?: (percent: number) => void,
  ) => {
    if (!profile || !activeChatFriend) return
    try {
      const sent = await sendChatMessage(
        profile.id,
        activeChatFriend.id,
        content,
        attachment,
        onProgress,
      )
      setChatMessages((prev) =>
        prev.some((m) => m.id === sent.id) ? prev : [...prev, sent],
      )
      const preview = formatChatMessagePreview(sent, t)
      setRelations((prev) =>
        prev.map((r) =>
          r.friend.id === activeChatFriend.id
            ? {
                ...r,
                last_message: preview,
                last_message_at: sent.created_at,
              }
            : r,
        ),
      )
      handleQuestEventRecorded('chat_message')
    } catch (err) {
      addToast(
        err instanceof Error ? err.message : 'ไม่สามารถส่งข้อความได้',
        'error',
      )
      throw err
    }
  }

  const handleEditChatMessage = async (
    messageId: string,
    nextContent: string,
  ) => {
    if (!profile) return
    try {
      const updated = await editChatMessage(profile.id, messageId, nextContent)
      setChatMessages((prev) =>
        prev.map((m) => (m.id === updated.id ? { ...m, ...updated } : m)),
      )
      addToast(t.toastMessageEdited, 'success')
      void refreshFriendRelations(profile.id, true)
    } catch (err) {
      addToast(
        err instanceof Error ? err.message : 'ไม่สามารถแก้ไขข้อความได้',
        'error',
      )
      throw err
    }
  }

  const handleUnsendChatMessage = async (messageId: string) => {
    if (!profile) return
    try {
      await unsendChatMessage(profile.id, messageId)
      setChatMessages((prev) => prev.filter((m) => m.id !== messageId))
      addToast(t.toastMessageUnsent, 'info')
      void refreshFriendRelations(profile.id, true)
    } catch (err) {
      addToast(
        err instanceof Error ? err.message : 'ไม่สามารถยกเลิกข้อความได้',
        'error',
      )
      throw err
    }
  }

  const handleCopyChatMessage = () => {
    addToast(t.toastMessageCopied, 'success')
  }

  const handleSaveDisplayName = async (nextName: string) => {
    if (!profile) return
    const res = await updateProfileDisplayName(profile.id, nextName)
    setProfile((prev) =>
      prev
        ? { ...prev, display_name: res.displayName, credits: res.credits }
        : prev,
    )
    addToast(t.toastNameUpdatedWithCost(DISPLAY_NAME_CHANGE_COST), 'success')
  }

  const handleUploadAvatar = async (file: File) => {
    if (!profile) return
    const res = await uploadUserAvatar(profile.id, file)
    setProfile((prev) =>
      prev
        ? { ...prev, avatar_url: res.avatarUrl, credits: res.credits }
        : prev,
    )
    addToast(t.toastAvatarUpdatedWithCost(AVATAR_CHANGE_COST), 'success')
  }

  const handleInstallPwa = async () => {
    const accepted = await promptInstall()
    if (accepted) {
      addToast(t.toastPwaInstalled)
    }
  }

  const existingSubjects = useMemo(
    () => Array.from(new Set(tasks.map((task) => task.subject).filter(Boolean))),
    [tasks],
  )

  const socialBadgeCount = useMemo(() => {
    let count = 0
    for (const rel of relations) {
      if (rel.status === 'pending' && rel.direction === 'incoming') {
        count += 1
      }
      if (rel.status === 'accepted') {
        count += rel.unread_count
      }
    }
    return count
  }, [relations])

  const hasClaimableQuest = useMemo(
    () => hasClaimableQuestReward(questSnapshot),
    [questSnapshot],
  )
  const activeMembershipTier = getEffectiveMembershipTier(profile)

  return (
    <div className="relative min-h-dvh">
      <NatureBackground
        background={currentBackground}
        nextBackground={nextBackground}
      />

      {isAuthChecking ? (
        <div className="flex min-h-dvh items-center justify-center px-4">
          <div className="glass-panel flex items-center gap-3 rounded-2xl px-5 py-3.5 text-sm font-medium text-[#2f3437] dark:text-[#eceeed]">
            <Loader2 className="h-4 w-4 animate-spin text-[#2e483b] dark:text-[#68b58f]" />
            <span>{t.loadingWorkspace}</span>
          </div>
        </div>
      ) : !profile ? (
        <AuthScreen onAuthenticated={handleAuthenticated} />
      ) : (
        <div className="flex min-h-dvh flex-col">
          <Header
            profile={profile}
            activeSection={activeSection}
            surfaceMode={surfaceMode}
            canInstallPwa={canInstall}
            socialBadgeCount={socialBadgeCount}
            hasClaimableQuest={hasClaimableQuest}
            webPushStatus={webPushStatus}
            onSelectSection={handleSelectSection}
            onEnableWebPush={handleEnableWebPush}
            onOpenFriendsDrawer={handleOpenFriendsDrawer}
            onOpenOnboardingTour={() => setOnboardingOpen(true)}
            onInstallPwa={handleInstallPwa}
            onToggleSurfaceMode={handleToggleSurfaceMode}
            onOpenProfileModal={handleOpenProfileModal}
            onOpenAdvancedSettings={() => setAdvancedSettingsOpen(true)}
            onSignOut={handleSignOut}
          />

          <main className="mx-auto w-full max-w-5xl flex-1 space-y-5 px-4 py-6 sm:px-6 sm:py-8 safe-bottom">
            {activeSection === 'admin' ? (
              <AdminPanelView
                profile={profile}
                surfaceMode={surfaceMode}
                onBackToPlanner={() => handleSelectSection('planner')}
                onSelfEconomyChanged={(credits, gems, emeralds, unlocked) =>
                  handleProfileEconomyUpdated({
                    credits,
                    gems,
                    emeralds,
                    unlocked_achievements: unlocked,
                  })
                }
                onNotify={addToast}
              />
            ) : activeSection === 'minigame' ? (
              <MiniGameView
                profile={profile}
                surfaceMode={surfaceMode}
                onBackToPlanner={() => handleSelectSection('planner')}
                onProfileEconomyUpdated={handleProfileEconomyUpdated}
                onQuestEventRecorded={handleQuestEventRecorded}
                onNotify={addToast}
              />
            ) : (
              <>
                {/* Notion-style Minimalist Page Title Strip + Quests & Study Plus/Pro shortcuts right beside Display Name */}
                <div className="animate-fade-up glass-panel flex flex-col justify-between gap-3 rounded-2xl px-5 py-4 sm:flex-row sm:items-center">
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-[#4b5258] dark:text-neutral-300">
                      {formatFullDate(lang)}
                    </p>
                    <div className="mt-0.5 flex flex-wrap items-center gap-2">
                      <h1 className="text-xl font-semibold tracking-tight text-[#1e2326] dark:text-neutral-100 sm:text-2xl">
                        {getGreeting(lang)}, {profile.display_name}
                      </h1>
                      {activeMembershipTier !== 'free' && (
                        <span
                          id="greeting-membership-badge"
                          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold shadow-xs ${
                            activeMembershipTier === 'pro'
                              ? 'bg-gradient-to-r from-amber-500 to-rose-500 text-white'
                              : 'bg-gradient-to-r from-sky-500 to-indigo-600 text-white'
                          }`}
                        >
                          <Crown className="h-3 w-3" />
                          <span>
                            {activeMembershipTier === 'pro'
                              ? 'Study Pro'
                              : 'Study Plus'}
                          </span>
                        </span>
                      )}
                      <button
                        id="greeting-quests-btn"
                        type="button"
                        onClick={() => handleOpenProfileModal('quests')}
                        className="relative inline-flex items-center gap-1.5 rounded-full border border-emerald-400/50 bg-emerald-50/90 px-3 py-1 text-xs font-semibold text-emerald-800 shadow-2xs transition hover:bg-emerald-100 dark:border-emerald-500/40 dark:bg-emerald-500/18 dark:text-emerald-200 dark:hover:bg-emerald-500/28 cursor-pointer"
                      >
                        <Target className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-300" />
                        <span>{t.profileTabQuests}</span>
                        {hasClaimableQuest && (
                          <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
                        )}
                      </button>
                      <button
                        id="greeting-membership-btn"
                        type="button"
                        onClick={() => handleOpenProfileModal('membership')}
                        className="inline-flex items-center gap-1 rounded-full border border-amber-400/50 bg-amber-50/90 px-3 py-1 text-xs font-semibold text-amber-900 shadow-2xs transition hover:bg-amber-100 dark:border-amber-500/40 dark:bg-amber-500/18 dark:text-amber-200 dark:hover:bg-amber-500/28 cursor-pointer"
                      >
                        <Crown className="h-3.5 w-3.5 text-amber-500" />
                        <span>{t.profileTabMembership}</span>
                      </button>
                    </div>
                    <p className="mt-1 text-xs text-[#4b5258] dark:text-neutral-300 sm:text-sm">
                      {t.subtitleFocus}
                    </p>
                  </div>

                  {!isSupabaseConfigured && (
                    <span className="self-start rounded-full border border-[#1e2326]/12 bg-white/60 px-3 py-1 text-[11px] font-medium text-[#3b4248] backdrop-blur-md dark:border-white/15 dark:bg-white/[0.08] dark:text-neutral-200 sm:self-auto">
                      {t.previewModeBadge}
                    </span>
                  )}
                </div>

                {/* Digital Clock & Background Study Timer Widget */}
                <div className="animate-fade-up">
                  <ClockTimerCard
                    surfaceMode={surfaceMode}
                    onPomodoroComplete={handlePomodoroComplete}
                  />
                </div>

                {/* Mobile PWA Install Banner */}
                {canInstall && (
                  <div className="glass-panel flex items-center justify-between gap-3 rounded-2xl px-4 py-3 sm:hidden">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[#2f3437] dark:text-[#eceeed]">
                        {t.installBannerTitle}
                      </p>
                      <p className="text-[11px] text-[#6b6f76] dark:text-[#a4aaa7]">
                        {t.installBannerSub}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleInstallPwa}
                      className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-[#2e483b] px-3 py-1.5 text-xs font-medium text-white dark:bg-[#3f765b] cursor-pointer"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>{t.installShort}</span>
                    </button>
                  </div>
                )}

                {/* Dashboard: Donut Chart + Progress Bar + Overlaid Comparison Chart */}
                <div className="animate-fade-up">
                  <ProgressOverview
                    tasks={tasks}
                    habits={habits}
                    surfaceMode={surfaceMode}
                    selectedSubject={selectedSubject}
                    onSelectSubject={setSelectedSubject}
                  />
                </div>

                {/* Daily Habits Section */}
                <div className="animate-fade-up">
                  <DailyHabitsCard
                    profile={profile}
                    habits={habits}
                    isLoading={isLoadingHabits}
                    surfaceMode={surfaceMode}
                    onAddHabit={handleAddHabit}
                    onToggleHabitDate={handleToggleHabitDate}
                    onDeleteHabit={handleDeleteHabit}
                    onSeedStarterHabits={handleSeedStarterHabits}
                    onBuyHabitSlot={handleBuyHabitSlot}
                  />
                </div>

                {/* Study Planner Tasks Workspace */}
                <div className="animate-fade-up">
                  <TaskList
                    tasks={tasks}
                    isLoading={isLoadingTasks}
                    surfaceMode={surfaceMode}
                    selectedSubject={selectedSubject}
                    onSelectSubject={setSelectedSubject}
                    onAddTask={handleAddTask}
                    onToggleTask={handleToggleTask}
                    onEditTask={setEditingTask}
                    onDeleteTask={handleDeleteTask}
                    onSeedStarterTasks={handleSeedStarterTasks}
                  />
                </div>
              </>
            )}

            {/* Daily Nature Scene Footer */}
            <NatureSceneFooter
              background={currentBackground}
              isDaily={activeBgIndex === dailyBgIndex}
              surfaceMode={surfaceMode}
              onNextScene={handleNextRandomWallpaper}
              onResetDaily={() => {
                setActiveBgIndex(dailyBgIndex)
                const upcoming = getRandomBackgroundIndex(dailyBgIndex)
                nextBgIndexRef.current = upcoming
                setNextBgIndex(upcoming)
              }}
              onToggleSurfaceMode={handleToggleSurfaceMode}
            />
          </main>
        </div>
      )}

      {/* Friends & Real-time LINE-style Chat Drawer */}
      {profile && (
        <FriendsChatDrawer
          isOpen={friendsDrawerOpen}
          profile={profile}
          relations={relations}
          isLoadingRelations={isLoadingRelations}
          activeChatFriend={activeChatFriend}
          chatMessages={chatMessages}
          isLoadingMessages={isLoadingMessages}
          webPushStatus={webPushStatus}
          isSubscribingPush={isSubscribingPush}
          soundEnabled={soundEnabled}
          onEnableWebPush={handleEnableWebPush}
          onDisableWebPush={handleDisableWebPush}
          onToggleSound={handleToggleSound}
          onClose={() => {
            setFriendsDrawerOpen(false)
            setActiveChatFriend(null)
          }}
          onCopyFriendCode={(code) => addToast(t.toastFriendIdCopied(code))}
          onSearchFriend={handleSearchFriend}
          onSendFriendRequest={handleSendFriendRequest}
          onRespondRequest={handleRespondFriendRequest}
          onCancelRequest={handleCancelFriendRequest}
          onOpenChat={handleOpenChatWithFriend}
          onBackToFriends={() => setActiveChatFriend(null)}
          onSendMessage={handleSendChatMessage}
          onEditMessage={handleEditChatMessage}
          onUnsendMessage={handleUnsendChatMessage}
          onCopyMessage={handleCopyChatMessage}
        />
      )}

      {/* Top-Right Chat Notification Toasts */}
      <ChatNotificationToast
        items={chatToasts}
        onOpenChat={handleOpenChatByFriendId}
        onDismiss={dismissChatToast}
      />

      {/* Modals */}
      {editingTask && (
        <EditTaskModal
          task={editingTask}
          existingSubjects={existingSubjects}
          onSave={handleSaveEditedTask}
          onClose={() => setEditingTask(null)}
        />
      )}

      {profile && profileModalOpen && (
        <EditProfileModal
          key={profileModalTab}
          profile={profile}
          initialTab={profileModalTab}
          habits={habits}
          questSnapshot={questSnapshot}
          onQuestSnapshotChange={setQuestSnapshot}
          onEconomyUpdated={handleProfileEconomyUpdated}
          onNotify={addToast}
          onSaveDisplayName={handleSaveDisplayName}
          onUploadAvatar={handleUploadAvatar}
          onClose={() => setProfileModalOpen(false)}
        />
      )}

      {profile && advancedSettingsOpen && (
        <AdvancedSettingsModal
          onClose={() => setAdvancedSettingsOpen(false)}
        />
      )}

      <OnboardingTourModal
        isOpen={Boolean(profile) && onboardingOpen}
        onClose={handleCloseOnboardingTour}
        onComplete={handleCloseOnboardingTour}
      />

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </div>
  )
}

export default App
