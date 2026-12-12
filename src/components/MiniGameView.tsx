import {
  AlertTriangle,
  ArrowLeft,
  Atom,
  BookOpenCheck,
  Bot,
  CheckCircle2,
  Circle,
  Clock,
  Coins,
  Flag,
  Gamepad2,
  Gift,
  LayoutGrid,
  Loader2,
  RotateCcw,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Swords,
  Trophy,
  Wifi,
  WifiOff,
  X as XIcon,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { usePreferences } from '../context/preferencesStore'
import {
  ACHIEVEMENT_TIERS,
  type AchievementId,
  markAchievementsSeen,
  mergePermanentAchievements,
  readLocalSeenAchievements,
} from '../lib/achievements'
import {
  claimDailyFreeCredits,
  syncPermanentAchievements,
} from '../lib/dataService'
import { getLocalDateString } from '../lib/date'
import { fetchProfileEconomy, getXoQuotaStatus } from '../lib/economyService'
import {
  MEMBERSHIP_PLANS,
  computeRemainingTimerSeconds,
  formatTimerSecondsText,
  getDailyFreeCreditsAmount,
  getEffectiveGameTimeoutSeconds,
  getEffectiveMembershipTier,
} from '../lib/membership'
import type { QuestEventType } from '../lib/questsService'
import {
  cancelScienceMatchmaking,
  fetchActiveScienceGame,
} from '../lib/scienceGameService'
import { isSupabaseConfigured } from '../lib/supabase'
import {
  STUDY_BOT_ID,
  STUDY_BOT_PROFILE,
  XO_BOT_FALLBACK_SECONDS,
  XO_MULTIPLIER_TIERS,
  XO_TURN_TIMEOUT_SECONDS,
  type XoRoomConnection,
  buildOptimisticXoMove,
  cancelXoMatchmaking,
  claimXoTimeout,
  connectXoGameRoom,
  fetchActiveXoGame,
  fetchXoGameById,
  fetchXoPlayerProfile,
  findOrCreateXoMatch,
  forfeitXoGame,
  getXoWinningLine,
  isXoGameStateNewerOrEqual,
  makeXoMove,
  startXoBotMatch,
} from '../lib/xoGameService'
import type {
  MiniGameTab,
  RealtimeConnectionState,
  SurfaceMode,
  ToastMessage,
  UserProfile,
  XoGame,
  XoMultiplier,
  XoPlayerBrief,
} from '../types'
import { AchievementsModal } from './AchievementsModal'
import { GrammarGameView } from './GrammarGameView'
import { ScienceBattleArena } from './ScienceBattleArena'
import { ShopView } from './ShopView'
import { UserAvatar } from './UserAvatar'

interface MiniGameViewProps {
  profile: UserProfile
  surfaceMode: SurfaceMode
  onBackToPlanner: () => void
  onProfileEconomyUpdated: (patch: Partial<UserProfile>) => void
  onQuestEventRecorded?: (eventType: QuestEventType) => void
  onNotify: (message: string, type?: ToastMessage['type']) => void
}

function getCountdownToLocalMidnight(nowMs: number): string {
  const now = new Date(nowMs)
  const tomorrow = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() + 1,
    0,
    0,
    0,
    0,
  )
  const diffSec = Math.max(0, Math.floor((tomorrow.getTime() - nowMs) / 1000))
  const hours = String(Math.floor(diffSec / 3600)).padStart(2, '0')
  const mins = String(Math.floor((diffSec % 3600) / 60)).padStart(2, '0')
  const secs = String(diffSec % 60).padStart(2, '0')
  return `${hours}:${mins}:${secs}`
}

export function MiniGameView({
  profile,
  surfaceMode,
  onBackToPlanner,
  onProfileEconomyUpdated,
  onQuestEventRecorded,
  onNotify,
}: MiniGameViewProps) {
  const { lang, t } = usePreferences()
  const surfaceClass = surfaceMode === 'glass' ? 'glass-panel' : 'solid-panel'

  const myMembershipTier = getEffectiveMembershipTier(profile)
  const dailyFreeCreditsAmount = getDailyFreeCreditsAmount(myMembershipTier)

  // App Grid Home ('hub') vs individual screen ('xo' | 'science' | 'grammar' | 'shop')
  const [selectedGame, setSelectedGame] = useState<'hub' | MiniGameTab>('hub')
  const [isClaimingDaily, setIsClaimingDaily] = useState(false)
  const [dailyNowMs, setDailyNowMs] = useState<number>(() => Date.now())

  // Achievements state (11 permanent tiers: 8 current credits + 3 login streak)
  const [isAchievementsOpen, setIsAchievementsOpen] = useState(false)
  const [seenAchievements, setSeenAchievements] = useState<AchievementId[]>(() =>
    readLocalSeenAchievements(profile.id),
  )

  const currentLoginStreak = Math.max(
    profile.login_streak ?? 1,
    profile.streak_count ?? 1,
  )

  const unlockedAchievements = useMemo(
    () =>
      mergePermanentAchievements(
        profile.id,
        profile.credits,
        profile.unlocked_achievements,
        currentLoginStreak,
      ),
    [
      profile.id,
      profile.credits,
      profile.unlocked_achievements,
      currentLoginStreak,
    ],
  )

  const unseenUnlockedCount = useMemo(
    () =>
      unlockedAchievements.filter((id) => !seenAchievements.includes(id)).length,
    [unlockedAchievements, seenAchievements],
  )

  // XO state
  const [selectedMultiplier, setSelectedMultiplier] = useState<XoMultiplier>(1)
  const [game, setGame] = useState<XoGame | null>(null)
  const [opponent, setOpponent] = useState<XoPlayerBrief | null>(null)
  const [isLoadingActive, setIsLoadingActive] = useState(true)
  const [isMatchingAction, setIsMatchingAction] = useState(false)
  const [isCancelling, setIsCancelling] = useState(false)
  const [isSubmittingMove, setIsSubmittingMove] = useState(false)
  const [confirmForfeit, setConfirmForfeit] = useState(false)
  const [isForfeiting, setIsForfeiting] = useState(false)
  const [xoConnectionState, setXoConnectionState] =
    useState<RealtimeConnectionState>('connected')
  const [clockNowMs, setClockNowMs] = useState<number>(() => Date.now())
  const [xoSearchStartedAtMs, setXoSearchStartedAtMs] = useState<number | null>(
    null,
  )

  // Refs to prevent stale closures & waiting-room cancellation race across Realtime listeners & timers
  const isMountedRef = useRef(true)
  const xoBotTransitioningRoomIdRef = useRef<string | null>(null)
  const gameRef = useRef<XoGame | null>(null)
  const xoConnRef = useRef<XoRoomConnection | null>(null)
  const scienceWaitingIdRef = useRef<string | null>(null)
  const prevStatusRef = useRef<string | null>(null)
  const lastTimeoutClaimAtRef = useRef<number>(0)
  const xoBotSpawnTriggeredForIdRef = useRef<string | null>(null)
  const recordedXoFinishedIdsRef = useRef<Set<string>>(new Set())
  const myMembershipTierRef = useRef(myMembershipTier)
  const prevUnlockedRef = useRef<Set<AchievementId>>(
    new Set(unlockedAchievements),
  )
  const langRef = useRef(lang)
  const tRef = useRef(t)
  const onNotifyRef = useRef(onNotify)
  const onProfileEconomyUpdatedRef = useRef(onProfileEconomyUpdated)
  const onQuestEventRecordedRef = useRef(onQuestEventRecorded)

  useEffect(() => {
    isMountedRef.current = true
    return () => {
      isMountedRef.current = false
    }
  }, [])

  useEffect(() => {
    gameRef.current = game
  }, [game])

  useEffect(() => {
    langRef.current = lang
    tRef.current = t
  }, [lang, t])

  useEffect(() => {
    onNotifyRef.current = onNotify
  }, [onNotify])

  useEffect(() => {
    onProfileEconomyUpdatedRef.current = onProfileEconomyUpdated
  }, [onProfileEconomyUpdated])

  useEffect(() => {
    onQuestEventRecordedRef.current = onQuestEventRecorded
  }, [onQuestEventRecorded])

  useEffect(() => {
    myMembershipTierRef.current = myMembershipTier
  }, [myMembershipTier])

  const recordFinishedXoMatchOnce = useCallback((finishedGameId: string) => {
    if (!finishedGameId || recordedXoFinishedIdsRef.current.has(finishedGameId)) {
      return
    }
    recordedXoFinishedIdsRef.current.add(finishedGameId)
    onQuestEventRecordedRef.current?.('xo_play')
  }, [])

  // Notify & permanently sync to Supabase whenever a new credit or streak milestone is reached
  useEffect(() => {
    const newlyUnlocked = unlockedAchievements.filter(
      (id) => !prevUnlockedRef.current.has(id),
    )
    if (newlyUnlocked.length > 0) {
      for (const id of newlyUnlocked) {
        prevUnlockedRef.current.add(id)
        const tier = ACHIEVEMENT_TIERS.find((item) => item.id === id)
        if (tier) {
          const title = langRef.current === 'en' ? tier.titleEn : tier.titleTh
          onNotifyRef.current(
            tRef.current.achUnlockedToast(tier.icon, title),
            'success',
          )
        }
      }
    }

    const dbCount = profile.unlocked_achievements?.length ?? 0
    if (unlockedAchievements.length > dbCount) {
      let active = true
      void syncPermanentAchievements(
        profile.id,
        profile.credits,
        profile.unlocked_achievements,
        currentLoginStreak,
      ).then((synced) => {
        if (active && synced.length > dbCount) {
          onProfileEconomyUpdatedRef.current({
            unlocked_achievements: synced,
          })
        }
      })
      return () => {
        active = false
      }
    }
  }, [
    profile.id,
    profile.credits,
    profile.unlocked_achievements,
    currentLoginStreak,
    unlockedAchievements,
  ])

  const handleOpenAchievements = () => {
    setIsAchievementsOpen(true)
    if (unlockedAchievements.length > 0) {
      const updatedSeen = markAchievementsSeen(profile.id, unlockedAchievements)
      setSeenAchievements(updatedSeen)
    }
  }

  // Daily free credit status & live midnight countdown tick
  const todayStr = getLocalDateString(new Date(dailyNowMs))
  const claimedToday = Boolean(
    profile.last_daily_credit_date &&
      profile.last_daily_credit_date >= todayStr,
  )

  useEffect(() => {
    if (!claimedToday) return
    const timer = window.setInterval(() => {
      setDailyNowMs(Date.now())
    }, 1000)
    return () => window.clearInterval(timer)
  }, [claimedToday])

  const midnightCountdown = useMemo(
    () => getCountdownToLocalMidnight(dailyNowMs),
    [dailyNowMs],
  )

  const syncCreditsFromStore = useCallback(async () => {
    try {
      const economy = await fetchProfileEconomy(profile.id)
      onProfileEconomyUpdatedRef.current(economy)
    } catch {
      // ignore transient economy refresh errors
    }
  }, [profile.id])

  const handleClaimDailyCredits = async () => {
    if (claimedToday || isClaimingDaily) return
    setIsClaimingDaily(true)
    try {
      const result = await claimDailyFreeCredits(profile.id)
      const mergedUnlocked = mergePermanentAchievements(
        profile.id,
        result.credits,
        profile.unlocked_achievements,
        currentLoginStreak,
      )
      onProfileEconomyUpdated({
        credits: result.credits,
        last_daily_credit_date: result.lastDailyCreditDate,
        unlocked_achievements: mergedUnlocked,
      })
      setDailyNowMs(Date.now())
      if (result.claimed) {
        onNotify(
          t.dailyCreditClaimedToastWithAmount(result.rewardAmount),
          'success',
        )
      } else {
        onNotify(t.dailyCreditAlreadyClaimedToast, 'info')
      }
    } catch (err) {
      const code = err instanceof Error ? err.message : ''
      if (code === 'DAILY_CREDIT_SCHEMA_NOT_READY') {
        onNotify(t.dailyCreditSchemaNotReady, 'error')
      } else {
        onNotify(code || t.dailyCreditSchemaNotReady, 'error')
      }
    } finally {
      setIsClaimingDaily(false)
    }
  }

  const mapLocalizedXoError = useCallback((err: unknown): string => {
    const code = err instanceof Error ? err.message : ''
    if (code === 'INSUFFICIENT_CREDITS') return tRef.current.xoErrorInsufficient
    if (code === 'XO_QUOTA_EXHAUSTED') {
      return tRef.current.xoErrorQuotaExhausted
    }
    if (code === 'NOT_YOUR_TURN') return tRef.current.xoErrorNotYourTurn
    if (code === 'CELL_OCCUPIED') return tRef.current.xoErrorCellOccupied
    if (code === 'XO_SCHEMA_NOT_READY') return tRef.current.xoErrorSchemaNotReady
    return code || tRef.current.xoErrorSchemaNotReady
  }, [])

  const applyIncomingXoState = useCallback(
    (incoming: XoGame) => {
      if (
        xoBotTransitioningRoomIdRef.current &&
        incoming.id === xoBotTransitioningRoomIdRef.current &&
        incoming.status === 'cancelled'
      ) {
        return
      }
      const current = gameRef.current
      if (!isXoGameStateNewerOrEqual(current, incoming)) return

      gameRef.current = incoming
      setGame(incoming)
      setClockNowMs(Date.now())

      const prevStatus = prevStatusRef.current
      if (prevStatus !== incoming.status) {
        prevStatusRef.current = incoming.status
        if (incoming.status === 'playing') {
          setXoSearchStartedAtMs(null)
          onNotifyRef.current(tRef.current.xoToastMatched(incoming.stake), 'success')
          void syncCreditsFromStore()
        } else if (incoming.status === 'finished') {
          setXoSearchStartedAtMs(null)
          setConfirmForfeit(false)
          recordFinishedXoMatchOnce(incoming.id)
          void syncCreditsFromStore()
        }
      }
    },
    [syncCreditsFromStore, recordFinishedXoMatchOnce],
  )

  // Resume active XO or Science Battle match & refresh full live economy status on mount
  useEffect(() => {
    let mounted = true
    async function init() {
      setIsLoadingActive(true)
      try {
        const [activeXo, activeScience, economy] = await Promise.all([
          fetchActiveXoGame(profile.id).catch(() => null),
          fetchActiveScienceGame(profile.id).catch(() => null),
          fetchProfileEconomy(profile.id).catch(() => null),
        ])
        if (!mounted) return
        if (economy) {
          onProfileEconomyUpdatedRef.current(economy)
        }
        if (activeXo) {
          gameRef.current = activeXo
          setGame(activeXo)
          setSelectedMultiplier(activeXo.multiplier)
          prevStatusRef.current = activeXo.status
          if (activeXo.status === 'waiting') {
            const parsedStart = Date.parse(activeXo.created_at)
            setXoSearchStartedAtMs(
              Number.isNaN(parsedStart) ? Date.now() : parsedStart,
            )
          }
          setSelectedGame('xo')
        } else if (activeScience && activeScience.status === 'playing') {
          setSelectedGame('science')
        }
      } finally {
        if (mounted) setIsLoadingActive(false)
      }
    }
    void init()
    return () => {
      mounted = false
    }
  }, [profile.id])

  // Fetch XO opponent profile whenever an opponent joins or resumes
  const opponentId = useMemo(() => {
    if (!game) return null
    if (game.player_x_id === profile.id) return game.player_o_id
    if (game.player_o_id === profile.id) return game.player_x_id
    return null
  }, [game, profile.id])

  useEffect(() => {
    if (!opponentId) return
    let active = true
    if (opponentId === STUDY_BOT_ID) {
      Promise.resolve(STUDY_BOT_PROFILE).then((bot) => {
        if (active) setOpponent(bot)
      })
      return () => {
        active = false
      }
    }
    void fetchXoPlayerProfile(opponentId).then((info) => {
      if (active && info) setOpponent(info)
    })
    return () => {
      active = false
    }
  }, [opponentId])

  // Ultra-fast Real-time XO connection: Broadcast + Postgres Changes + Auto-Reconnect + 1s Fallback Polling
  // Keep channel open continuously across waiting -> playing transition (no WebSocket teardown on match start!)
  const gameId = game?.id ?? null
  const gameStatus = game?.status ?? null
  const isXoRoomActive = gameStatus === 'waiting' || gameStatus === 'playing'
  const pendingMatchStartBroadcastRef = useRef<XoGame | null>(null)

  useEffect(() => {
    if (selectedGame !== 'xo' || !gameId || !isXoRoomActive) {
      xoConnRef.current = null
      return
    }

    const conn = connectXoGameRoom(gameId, {
      onGameUpdate: (updated) => {
        applyIncomingXoState(updated)
      },
      onConnectionChange: (nextState) => {
        setXoConnectionState(nextState)
      },
    })
    xoConnRef.current = conn

    // If Player 2 just matched an existing waiting room, broadcast the 'playing' state immediately to Player 1
    if (
      pendingMatchStartBroadcastRef.current &&
      pendingMatchStartBroadcastRef.current.id === gameId
    ) {
      conn.broadcastGameState(pendingMatchStartBroadcastRef.current)
      pendingMatchStartBroadcastRef.current = null
    }

    return () => {
      xoConnRef.current = null
      conn.unsubscribe()
    }
  }, [selectedGame, gameId, isXoRoomActive, applyIncomingXoState])

  // 15-Second Auto-Bot Fallback for XO: if no human joins within 15s, safely cancel waiting queue & start 🤖 StudyBot
  useEffect(() => {
    if (
      selectedGame !== 'xo' ||
      !gameId ||
      gameStatus !== 'waiting' ||
      !xoSearchStartedAtMs
    ) {
      return
    }
    let timerStopped = false

    const intervalId = window.setInterval(() => {
      if (timerStopped || !isMountedRef.current) return
      const now = Date.now()
      setClockNowMs(now)

      const elapsedSec = (now - xoSearchStartedAtMs) / 1000
      if (elapsedSec < XO_BOT_FALLBACK_SECONDS) return
      if (xoBotSpawnTriggeredForIdRef.current === gameId) return

      const latest = gameRef.current
      if (!latest || latest.id !== gameId || latest.status !== 'waiting') return
      xoBotSpawnTriggeredForIdRef.current = gameId
      xoBotTransitioningRoomIdRef.current = gameId

      if (xoConnRef.current) {
        xoConnRef.current.unsubscribe()
        xoConnRef.current = null
      }

      void (async () => {
        try {
          const cancelled = await cancelXoMatchmaking(gameId).catch(() => false)
          if (!isMountedRef.current) {
            xoBotTransitioningRoomIdRef.current = null
            return
          }

          // Race guard: if a real player joined at 14.9s, enter that real match instead!
          if (!cancelled) {
            const fresh = await fetchXoGameById(gameId).catch(() => null)
            if (!isMountedRef.current) {
              xoBotTransitioningRoomIdRef.current = null
              return
            }
            if (fresh && fresh.status === 'playing') {
              xoBotTransitioningRoomIdRef.current = null
              applyIncomingXoState(fresh)
              return
            }
          }

          const botGame = await startXoBotMatch(
            profile.id,
            latest.multiplier,
            myMembershipTierRef.current,
          )
          xoBotTransitioningRoomIdRef.current = null
          if (!isMountedRef.current) return

          gameRef.current = botGame
          setGame(botGame)
          setOpponent(STUDY_BOT_PROFILE)
          setXoSearchStartedAtMs(null)
          setClockNowMs(Date.now())
          setConfirmForfeit(false)
          prevStatusRef.current = 'playing'
          onNotifyRef.current(
            tRef.current.botMatchedToast(botGame.stake),
            'success',
          )
          await syncCreditsFromStore()
        } catch (err) {
          xoBotTransitioningRoomIdRef.current = null
          if (!isMountedRef.current) return
          gameRef.current = null
          setGame(null)
          setXoSearchStartedAtMs(null)
          prevStatusRef.current = null
          onNotifyRef.current(mapLocalizedXoError(err), 'error')
          await syncCreditsFromStore()
        }
      })()
    }, 250)

    return () => {
      timerStopped = true
      window.clearInterval(intervalId)
    }
  }, [
    selectedGame,
    gameId,
    gameStatus,
    xoSearchStartedAtMs,
    profile.id,
    applyIncomingXoState,
    mapLocalizedXoError,
    syncCreditsFromStore,
  ])

  const xoBotCountdownSec = useMemo(() => {
    if (!gameId || gameStatus !== 'waiting' || !xoSearchStartedAtMs) {
      return XO_BOT_FALLBACK_SECONDS
    }
    const elapsedSec = (clockNowMs - xoSearchStartedAtMs) / 1000
    return Math.max(
      0,
      Math.min(
        XO_BOT_FALLBACK_SECONDS,
        Math.ceil(XO_BOT_FALLBACK_SECONDS - elapsedSec),
      ),
    )
  }, [gameId, gameStatus, xoSearchStartedAtMs, clockNowMs])

  // Derived XO turn info (computed BEFORE timer so Study Plus/Pro time bonus applies ONLY on player's own turn!)
  const isPlayerX = game ? game.player_x_id === profile.id : true
  const mySymbol = isPlayerX ? 'X' : 'O'
  const isMyTurn =
    Boolean(game) &&
    game?.status === 'playing' &&
    game.current_turn === mySymbol

  // XO turn countdown (10s base; Study Plus 11.5s / Study Pro 13s on player's OWN turn — exact decimal preserved!)
  const turnStartedAt = game?.turn_started_at ?? null
  const baseTurnTimeoutSeconds =
    game?.turn_timeout_seconds ?? XO_TURN_TIMEOUT_SECONDS
  const effectiveTurnTimeoutSeconds = isMyTurn
    ? getEffectiveGameTimeoutSeconds(baseTurnTimeoutSeconds, myMembershipTier)
    : baseTurnTimeoutSeconds
  const currentTurn = game?.current_turn ?? 'X'

  useEffect(() => {
    if (
      selectedGame !== 'xo' ||
      !gameId ||
      gameStatus !== 'playing' ||
      !turnStartedAt
    ) {
      return
    }

    const startMs = Date.parse(turnStartedAt)
    if (Number.isNaN(startMs)) return

    const intervalId = window.setInterval(() => {
      const now = Date.now()
      setClockNowMs(now)
      const elapsedSec = (now - startMs) / 1000

      if (elapsedSec >= effectiveTurnTimeoutSeconds + 0.35) {
        if (now - lastTimeoutClaimAtRef.current >= 1500) {
          lastTimeoutClaimAtRef.current = now
          void claimXoTimeout(gameId, profile.id)
            .then((updated) => {
              applyIncomingXoState(updated)
              xoConnRef.current?.broadcastGameState(updated)
            })
            .catch(() => {
              // ignore race if opponent moved just in time
            })
        }
      }
    }, 100)
    return () => window.clearInterval(intervalId)
  }, [
    selectedGame,
    gameId,
    gameStatus,
    turnStartedAt,
    effectiveTurnTimeoutSeconds,
    currentTurn,
    profile.id,
    applyIncomingXoState,
  ])

  const remainingSeconds = useMemo(() => {
    if (!gameId || gameStatus !== 'playing' || !turnStartedAt) {
      return effectiveTurnTimeoutSeconds
    }
    const startMs = Date.parse(turnStartedAt)
    if (Number.isNaN(startMs)) return effectiveTurnTimeoutSeconds
    const elapsedSec = (clockNowMs - startMs) / 1000
    return computeRemainingTimerSeconds(elapsedSec, effectiveTurnTimeoutSeconds)
  }, [
    gameId,
    gameStatus,
    turnStartedAt,
    effectiveTurnTimeoutSeconds,
    clockNowMs,
  ])

  const remainingTimerText = formatTimerSecondsText(
    remainingSeconds,
    effectiveTurnTimeoutSeconds,
  )

  const selectedTier = useMemo(
    () =>
      XO_MULTIPLIER_TIERS.find((tier) => tier.multiplier === selectedMultiplier) ??
      XO_MULTIPLIER_TIERS[0],
    [selectedMultiplier],
  )

  const selectedQuota = useMemo(
    () => getXoQuotaStatus(profile, selectedMultiplier, todayStr),
    [profile, selectedMultiplier, todayStr],
  )

  const canAffordSelected = profile.credits >= selectedTier.stake
  const hasSelectedQuota =
    selectedQuota.unlimited || selectedQuota.totalRemaining > 0

  const handleFindMatch = async () => {
    if (!canAffordSelected || !hasSelectedQuota || isMatchingAction) return
    setIsMatchingAction(true)
    try {
      const matchedOrWaiting = await findOrCreateXoMatch(
        profile.id,
        selectedMultiplier,
      )
      const now = Date.now()
      if (matchedOrWaiting.status === 'playing') {
        // Queue instant Realtime Broadcast so Player 1 jumps out of the waiting screen immediately
        pendingMatchStartBroadcastRef.current = matchedOrWaiting
        setXoSearchStartedAtMs(null)
      } else {
        xoBotSpawnTriggeredForIdRef.current = null
        setXoSearchStartedAtMs(now)
      }
      gameRef.current = matchedOrWaiting
      setGame(matchedOrWaiting)
      setClockNowMs(now)
      setConfirmForfeit(false)
      prevStatusRef.current = matchedOrWaiting.status
      if (matchedOrWaiting.status === 'playing') {
        onNotify(t.xoToastMatched(matchedOrWaiting.stake), 'success')
        await syncCreditsFromStore()
      }
    } catch (err) {
      onNotify(mapLocalizedXoError(err), 'error')
      await syncCreditsFromStore()
    } finally {
      setIsMatchingAction(false)
    }
  }

  const handleCancelSearch = async () => {
    if (!game || game.status !== 'waiting' || isCancelling) return
    setIsCancelling(true)
    try {
      await cancelXoMatchmaking(game.id)
      gameRef.current = null
      setGame(null)
      setXoSearchStartedAtMs(null)
      xoBotSpawnTriggeredForIdRef.current = null
      prevStatusRef.current = null
      onNotify(t.xoToastSearchCancelled, 'info')
    } catch (err) {
      onNotify(mapLocalizedXoError(err), 'error')
    } finally {
      setIsCancelling(false)
    }
  }

  const cancelAnyWaitingQueues = useCallback(async () => {
    const waitingXo = gameRef.current
    if (waitingXo && waitingXo.status === 'waiting') {
      try {
        await cancelXoMatchmaking(waitingXo.id)
      } catch {
        // ignore cancel errors on navigation
      }
      gameRef.current = null
      setGame(null)
      setXoSearchStartedAtMs(null)
      xoBotSpawnTriggeredForIdRef.current = null
      prevStatusRef.current = null
    }
    const waitingSciId = scienceWaitingIdRef.current
    if (waitingSciId) {
      try {
        await cancelScienceMatchmaking(waitingSciId)
      } catch {
        // ignore cancel errors on navigation
      }
      scienceWaitingIdRef.current = null
    }
  }, [])

  const handleOpenGame = async (target: MiniGameTab) => {
    if (target === selectedGame) return
    await cancelAnyWaitingQueues()
    setSelectedGame(target)
  }

  const handleBackToHub = async () => {
    await cancelAnyWaitingQueues()
    setSelectedGame('hub')
  }

  const handleSafeBackToPlanner = async () => {
    await cancelAnyWaitingQueues()
    onBackToPlanner()
  }

  const handleCellClick = async (cellIndex: number) => {
    const active = gameRef.current
    if (!active || active.status !== 'playing' || isSubmittingMove) return
    const activeMySymbol = active.player_x_id === profile.id ? 'X' : 'O'
    if (active.current_turn !== activeMySymbol) return
    if (active.board[cellIndex] !== '') return

    // 1. Optimistic local UI update + instant sub-second Realtime Broadcast to opponent (no DB wait!)
    const optimistic = buildOptimisticXoMove(active, cellIndex, profile.id)
    if (optimistic) {
      gameRef.current = optimistic
      setGame(optimistic)
      setClockNowMs(Date.now())
      xoConnRef.current?.broadcastMove({
        gameId: active.id,
        cellIndex,
        symbol: activeMySymbol,
        playerId: profile.id,
        game: optimistic,
      })
    }

    // 2. Persist authoritatively to Supabase DB + broadcast authoritative state
    setIsSubmittingMove(true)
    try {
      const updated = await makeXoMove(active.id, cellIndex, profile.id)
      gameRef.current = updated
      setGame(updated)
      setClockNowMs(Date.now())
      xoConnRef.current?.broadcastGameState(updated)
      if (updated.status === 'finished') {
        prevStatusRef.current = 'finished'
        setConfirmForfeit(false)
        recordFinishedXoMatchOnce(updated.id)
        await syncCreditsFromStore()
      }
    } catch (err) {
      // Roll back cleanly to DB state if optimistic move was rejected
      const fresh = await fetchXoGameById(active.id).catch(() => null)
      if (fresh) {
        gameRef.current = fresh
        setGame(fresh)
      }
      onNotify(mapLocalizedXoError(err), 'error')
    } finally {
      setIsSubmittingMove(false)
    }
  }

  const handleConfirmForfeit = async () => {
    if (!game || game.status !== 'playing' || isForfeiting) return
    setIsForfeiting(true)
    try {
      const updated = await forfeitXoGame(game.id)
      applyIncomingXoState(updated)
      xoConnRef.current?.broadcastGameState(updated)
    } catch (err) {
      onNotify(mapLocalizedXoError(err), 'error')
    } finally {
      setIsForfeiting(false)
    }
  }

  const handlePlayAgain = () => {
    gameRef.current = null
    setGame(null)
    setOpponent(null)
    setConfirmForfeit(false)
    prevStatusRef.current = null
    void syncCreditsFromStore()
  }

  const handleScienceWaitingChange = useCallback((waitingId: string | null) => {
    scienceWaitingIdRef.current = waitingId
  }, [])

  const winInfo = useMemo(
    () => (game ? getXoWinningLine(game.board) : null),
    [game],
  )

  const selfBrief: XoPlayerBrief = {
    id: profile.id,
    display_name: profile.display_name || profile.email,
    avatar_url: profile.avatar_url,
    friend_code: profile.friend_code,
  }
  const activeOpponent =
    opponentId && opponent && opponent.id === opponentId ? opponent : null
  const opponentBrief: XoPlayerBrief = activeOpponent ?? {
    id: opponentId ?? 'opponent',
    display_name: t.xoOpponentFallback,
    avatar_url: null,
    friend_code: null,
  }

  const playerXInfo = isPlayerX ? selfBrief : opponentBrief
  const playerOInfo = isPlayerX ? opponentBrief : selfBrief

  const timerPct = Math.max(
    0,
    Math.min(100, (remainingSeconds / effectiveTurnTimeoutSeconds) * 100),
  )

  const activeTierForGame = useMemo(() => {
    const mult = game?.multiplier ?? selectedMultiplier
    return (
      XO_MULTIPLIER_TIERS.find((tier) => tier.multiplier === mult) ??
      XO_MULTIPLIER_TIERS[0]
    )
  }, [game?.multiplier, selectedMultiplier])

  const getFinishedSummary = () => {
    if (!game || game.status !== 'finished') return null
    const isDraw = game.winner_symbol === 'DRAW' || game.end_reason === 'draw'
    if (isDraw) {
      return {
        tone: 'draw' as const,
        title: t.xoResultDrawTitle,
        creditText: t.xoCreditRefundTag(game.stake),
      }
    }
    const iWon = game.winner_id === profile.id
    if (iWon) {
      const title =
        game.end_reason === 'timeout'
          ? t.xoResultWinTimeoutTitle
          : game.end_reason === 'forfeit'
            ? t.xoResultWinForfeitTitle
            : t.xoResultWinTitle
      return {
        tone: 'win' as const,
        title,
        creditText: t.xoCreditRewardTag(game.payout),
      }
    }
    const title =
      game.end_reason === 'timeout'
        ? t.xoResultLoseTimeoutTitle
        : game.end_reason === 'forfeit'
          ? t.xoResultLoseForfeitTitle
          : t.xoResultLoseTitle
    return {
      tone: 'lose' as const,
      title,
      creditText: t.xoCreditLostTag(game.stake),
    }
  }

  const finishedSummary = getFinishedSummary()

  return (
    <section
      id="minigame-xo-section"
      aria-label={t.miniGameHubTitle}
      className="animate-fade-up space-y-5"
    >
      {/* Top Bar: Back Button, Mini Game Hub Title, Live Credits, 🏆 Achievements & Daily Free +5 Claim */}
      <div
        className={`${surfaceClass} flex flex-col gap-4 rounded-2xl px-5 py-4 lg:flex-row lg:items-center lg:justify-between`}
      >
        <div className="flex items-start gap-3">
          <button
            id="minigame-back-btn"
            type="button"
            onClick={() =>
              void (selectedGame === 'hub'
                ? handleSafeBackToPlanner()
                : handleBackToHub())
            }
            title={
              selectedGame === 'hub' ? t.xoBackToPlanner : t.miniGameBackToHub
            }
            aria-label={
              selectedGame === 'hub' ? t.xoBackToPlanner : t.miniGameBackToHub
            }
            className="mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#2f3437]/12 bg-white/75 text-[#2f3437] transition hover:bg-white dark:border-white/12 dark:bg-white/[0.08] dark:text-neutral-100 dark:hover:bg-white/[0.14] cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-[#2e483b] text-white dark:bg-[#3f765b]">
                <Gamepad2 className="h-4 w-4" />
              </span>
              <h1 className="text-lg font-semibold tracking-tight text-[#1e2326] dark:text-neutral-100 sm:text-xl">
                {t.miniGameHubTitle}
              </h1>
            </div>
            <p className="mt-0.5 text-xs text-[#4b5258] dark:text-neutral-300 sm:text-sm">
              {t.miniGameHubSubtitle}
            </p>
          </div>
        </div>

        {/* Credits Balance + 💎 Gems Balance + 🛍️ Shop + 🏆 Achievements + Daily Free Credits (+5/day) */}
        <div className="flex flex-wrap items-center gap-2.5">
          <div
            id="minigame-credits-badge"
            className="inline-flex items-center gap-2.5 rounded-2xl border border-amber-300/80 bg-amber-50/90 px-3.5 py-2 shadow-xs backdrop-blur-md dark:border-amber-400/35 dark:bg-amber-500/15"
          >
            <span
              aria-hidden="true"
              className="flex h-8 w-8 items-center justify-center rounded-xl bg-amber-400/25 text-lg dark:bg-amber-400/20"
            >
              🪙
            </span>
            <div className="leading-tight">
              <p className="text-[10px] font-medium uppercase tracking-wide text-amber-800/80 dark:text-amber-300/80">
                {t.xoYourCreditsLabel}
              </p>
              <p className="text-base font-bold text-amber-900 dark:text-amber-200 tabular-nums">
                {profile.credits.toLocaleString()} {t.creditsUnit}
              </p>
            </div>
          </div>

          {/* 💎 Gems Balance right next to Credits */}
          <div
            id="minigame-gems-badge"
            className="inline-flex items-center gap-2.5 rounded-2xl border border-cyan-300/80 bg-cyan-50/90 px-3.5 py-2 shadow-xs backdrop-blur-md dark:border-cyan-400/35 dark:bg-cyan-500/15"
          >
            <span
              aria-hidden="true"
              className="flex h-8 w-8 items-center justify-center rounded-xl bg-cyan-400/25 text-lg dark:bg-cyan-400/20"
            >
              💎
            </span>
            <div className="leading-tight">
              <p className="text-[10px] font-medium uppercase tracking-wide text-cyan-800/80 dark:text-cyan-300/80">
                {t.yourGemsLabel}
              </p>
              <p className="text-base font-bold text-cyan-900 dark:text-cyan-200 tabular-nums">
                {(profile.gems ?? 0).toLocaleString()} {t.gemsUnit}
              </p>
            </div>
          </div>

          {/* ❇️ Emeralds Balance right next to Gems */}
          <div
            id="minigame-emeralds-badge"
            className="inline-flex items-center gap-2.5 rounded-2xl border border-emerald-300/80 bg-emerald-50/90 px-3.5 py-2 shadow-xs backdrop-blur-md dark:border-emerald-400/35 dark:bg-emerald-500/15"
          >
            <span
              aria-hidden="true"
              className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-400/25 text-lg dark:bg-emerald-400/20"
            >
              ❇️
            </span>
            <div className="leading-tight">
              <p className="text-[10px] font-medium uppercase tracking-wide text-emerald-800/80 dark:text-emerald-300/80">
                {t.yourEmeraldsLabel}
              </p>
              <p className="text-base font-bold text-emerald-900 dark:text-emerald-200 tabular-nums">
                {(profile.emeralds ?? 0).toLocaleString()} {t.emeraldsUnit}
              </p>
            </div>
          </div>

          {/* 🛍️ Shop Button */}
          <button
            id="minigame-shop-btn"
            type="button"
            aria-pressed={selectedGame === 'shop'}
            onClick={() => void handleOpenGame('shop')}
            title={t.shopTitle}
            className={`inline-flex items-center gap-2 rounded-2xl border px-3.5 py-2.5 text-left shadow-xs backdrop-blur-md transition active:scale-[0.98] cursor-pointer ${
              selectedGame === 'shop'
                ? 'border-cyan-600 bg-cyan-600 text-white dark:border-cyan-400 dark:bg-cyan-500 dark:text-white'
                : 'border-cyan-300/75 bg-white/85 text-[#1e2326] hover:border-cyan-400 hover:bg-cyan-50/90 dark:border-cyan-400/35 dark:bg-white/[0.08] dark:text-neutral-100 dark:hover:bg-cyan-500/15'
            }`}
          >
            <span
              aria-hidden="true"
              className={`flex h-7 w-7 items-center justify-center rounded-xl ${
                selectedGame === 'shop'
                  ? 'bg-white/20 text-white'
                  : 'bg-gradient-to-br from-cyan-400/25 to-indigo-500/25 text-cyan-700 dark:text-cyan-300'
              }`}
            >
              <ShoppingBag className="h-4 w-4" />
            </span>
            <span className="text-xs font-bold">{t.shopBtnLabel}</span>
          </button>

          {/* 🏆 Achievements Button */}
          <button
            id="minigame-achievements-btn"
            type="button"
            onClick={handleOpenAchievements}
            title={t.achModalTitle}
            className="relative inline-flex items-center gap-2 rounded-2xl border border-amber-300/75 bg-white/85 px-3.5 py-2.5 text-left shadow-xs backdrop-blur-md transition hover:border-amber-400 hover:bg-amber-50/90 active:scale-[0.98] dark:border-amber-400/35 dark:bg-white/[0.08] dark:hover:bg-amber-500/15 cursor-pointer"
          >
            <span
              aria-hidden="true"
              className="flex h-7 w-7 items-center justify-center rounded-xl bg-gradient-to-br from-amber-400/25 to-orange-500/25 text-base"
            >
              🏆
            </span>
            <div className="leading-tight">
              <p className="text-xs font-bold text-[#1e2326] dark:text-neutral-100">
                {t.achBtnLabel}
              </p>
              <p className="text-[10px] font-semibold text-amber-800/85 dark:text-amber-300/85 tabular-nums">
                {unlockedAchievements.length}/{ACHIEVEMENT_TIERS.length}
              </p>
            </div>
            {unseenUnlockedCount > 0 && (
              <span
                id="achievements-unread-dot"
                aria-label={`${unseenUnlockedCount} new achievements`}
                className="absolute -top-1 -right-1 flex h-3.5 w-3.5 items-center justify-center"
              >
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-amber-400 opacity-75" />
                <span className="relative inline-flex h-3 w-3 rounded-full border-2 border-white bg-gradient-to-br from-red-500 to-amber-500 dark:border-neutral-900" />
              </span>
            )}
          </button>

          {claimedToday ? (
            <div
              id="daily-credit-claimed-badge"
              className="flex flex-col justify-center rounded-2xl border border-emerald-400/45 bg-emerald-50/90 px-3.5 py-2 text-left dark:border-emerald-400/30 dark:bg-emerald-500/15"
            >
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-800 dark:text-emerald-200">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                <span>{t.dailyCreditClaimedToday}</span>
              </span>
              <span className="mt-0.5 text-[10px] font-medium text-emerald-700/85 dark:text-emerald-300/85 tabular-nums">
                {t.dailyCreditNextIn(midnightCountdown)}
              </span>
            </div>
          ) : (
            <button
              id="daily-credit-claim-btn"
              type="button"
              disabled={isClaimingDaily}
              onClick={() => void handleClaimDailyCredits()}
              className="inline-flex items-center gap-2 rounded-2xl border border-amber-400/80 bg-gradient-to-r from-amber-500 to-orange-500 px-4 py-2.5 text-xs font-bold text-white shadow-sm transition hover:from-amber-600 hover:to-orange-600 active:scale-[0.98] disabled:opacity-60 sm:text-sm cursor-pointer"
            >
              {isClaimingDaily ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Gift className="h-4 w-4 shrink-0" />
              )}
              <span>
                {isClaimingDaily
                  ? t.dailyCreditClaiming
                  : t.dailyCreditClaimBtnWithAmount(dailyFreeCreditsAmount)}
              </span>
            </button>
          )}
        </div>
      </div>

      {/* Sub-navigation Strip when inside a specific game or Shop */}
      {selectedGame !== 'hub' && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            id="minigame-back-to-hub-btn"
            type="button"
            onClick={() => void handleBackToHub()}
            className={`${surfaceClass} inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold text-[#1e2326] transition hover:bg-white/90 dark:text-neutral-100 dark:hover:bg-neutral-800/80 cursor-pointer sm:text-sm`}
          >
            <LayoutGrid className="h-4 w-4 text-[#2e483b] dark:text-[#7ccba4]" />
            <span>{t.miniGameBackToHub}</span>
          </button>

          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#2f3437]/12 bg-white/75 px-3 py-1 text-xs font-semibold text-[#1e2326] backdrop-blur-md dark:border-white/15 dark:bg-neutral-900/70 dark:text-neutral-100">
            {selectedGame === 'xo' ? (
              <>
                <Gamepad2 className="h-3.5 w-3.5 text-[#2e483b] dark:text-[#7ccba4]" />
                <span>{t.miniGameTabXoTitle}</span>
              </>
            ) : selectedGame === 'grammar' ? (
              <>
                <BookOpenCheck className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-300" />
                <span>{t.miniGameTabGrammarTitle}</span>
              </>
            ) : selectedGame === 'shop' ? (
              <>
                <ShoppingBag className="h-3.5 w-3.5 text-cyan-600 dark:text-cyan-300" />
                <span>{t.shopTitle}</span>
              </>
            ) : (
              <>
                <Atom className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-300" />
                <span>{t.miniGameTabScienceTitle}</span>
              </>
            )}
          </span>
        </div>
      )}

      {/* Main Content: Compact Square App Grid Home vs Shop vs Grammar vs Active Game */}
      {selectedGame === 'hub' ? (
        <div className={`${surfaceClass} rounded-2xl p-5 sm:p-6`}>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-base font-bold text-[#1e2326] dark:text-neutral-100">
              <LayoutGrid className="h-4 w-4 text-[#2e483b] dark:text-[#7ccba4]" />
              <span>{t.miniGameHubGridTitle}</span>
            </h2>
            {!isSupabaseConfigured && (
              <span className="rounded-full border border-[#2f3437]/12 bg-white/60 px-2.5 py-1 text-[11px] font-medium text-[#4b5258] dark:border-white/15 dark:bg-white/[0.08] dark:text-neutral-300">
                {t.previewModeBadge}
              </span>
            )}
          </div>

          <div
            id="minigame-app-grid"
            className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 lg:grid-cols-4"
          >
            {/* Square App Card 1: XO */}
            <button
              id="minigame-card-xo"
              type="button"
              onClick={() => void handleOpenGame('xo')}
              className="group relative flex aspect-square flex-col items-center justify-between rounded-2xl border border-[#2f3437]/12 bg-white/75 p-4 text-center shadow-xs transition duration-200 hover:-translate-y-0.5 hover:border-[#2e483b]/55 hover:bg-white/95 hover:shadow-md active:scale-[0.98] dark:border-white/12 dark:bg-white/[0.06] dark:hover:border-[#68b58f]/60 dark:hover:bg-white/[0.11] cursor-pointer"
            >
              <span className="self-end rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:bg-emerald-400/20 dark:text-emerald-300">
                {t.miniGameBadgeLive}
              </span>

              <div className="flex flex-col items-center">
                <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-[#2e483b] to-emerald-600 text-white shadow-md transition-transform duration-200 group-hover:scale-105 dark:from-[#3f765b] dark:to-emerald-500 sm:h-16 sm:w-16">
                  <Gamepad2 className="h-7 w-7 sm:h-8 sm:w-8" />
                </span>
                <p className="mt-3 text-sm font-bold text-[#1e2326] dark:text-neutral-100 sm:text-base">
                  {t.miniGameTabXoTitle}
                </p>
              </div>

              <p className="line-clamp-2 text-[11px] leading-snug text-[#52565c] dark:text-neutral-300">
                {t.miniGameTabXoDesc}
              </p>
            </button>

            {/* Square App Card 2: Science Battle */}
            <button
              id="minigame-card-science"
              type="button"
              onClick={() => void handleOpenGame('science')}
              className="group relative flex aspect-square flex-col items-center justify-between rounded-2xl border border-[#2f3437]/12 bg-white/75 p-4 text-center shadow-xs transition duration-200 hover:-translate-y-0.5 hover:border-indigo-500/55 hover:bg-white/95 hover:shadow-md active:scale-[0.98] dark:border-white/12 dark:bg-white/[0.06] dark:hover:border-indigo-400/60 dark:hover:bg-white/[0.11] cursor-pointer"
            >
              <span className="self-end rounded-full bg-indigo-500/15 px-2 py-0.5 text-[10px] font-bold text-indigo-700 dark:bg-indigo-400/20 dark:text-indigo-200">
                {t.miniGameBadgeLive}
              </span>

              <div className="flex flex-col items-center">
                <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-600 to-teal-500 text-white shadow-md transition-transform duration-200 group-hover:scale-105 dark:from-indigo-500 dark:to-emerald-500 sm:h-16 sm:w-16">
                  <Atom className="h-7 w-7 sm:h-8 sm:w-8" />
                </span>
                <p className="mt-3 text-sm font-bold text-[#1e2326] dark:text-neutral-100 sm:text-base">
                  {t.miniGameTabScienceTitle}
                </p>
              </div>

              <p className="line-clamp-2 text-[11px] leading-snug text-[#52565c] dark:text-neutral-300">
                {t.miniGameTabScienceDesc}
              </p>
            </button>

            {/* Square App Card 3: Grammar (5 Modes • Permanent Unlocks) */}
            <button
              id="minigame-card-grammar"
              type="button"
              onClick={() => void handleOpenGame('grammar')}
              className="group relative flex aspect-square flex-col items-center justify-between rounded-2xl border border-[#2f3437]/12 bg-white/75 p-4 text-center shadow-xs transition duration-200 hover:-translate-y-0.5 hover:border-emerald-500/55 hover:bg-white/95 hover:shadow-md active:scale-[0.98] dark:border-white/12 dark:bg-white/[0.06] dark:hover:border-emerald-400/60 dark:hover:bg-white/[0.11] cursor-pointer"
            >
              <span className="self-end rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:bg-emerald-400/20 dark:text-emerald-200">
                ❇️ {t.miniGameBadgeLive}
              </span>

              <div className="flex flex-col items-center">
                <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white shadow-md transition-transform duration-200 group-hover:scale-105 sm:h-16 sm:w-16">
                  <BookOpenCheck className="h-7 w-7 sm:h-8 sm:w-8" />
                </span>
                <p className="mt-3 text-sm font-bold text-[#1e2326] dark:text-neutral-100 sm:text-base">
                  {t.miniGameTabGrammarTitle}
                </p>
              </div>

              <p className="line-clamp-2 text-[11px] leading-snug text-[#52565c] dark:text-neutral-300">
                {t.miniGameTabGrammarDesc}
              </p>
            </button>

            {/* Square App Card 4: Shop (Gems, Emeralds, XO Quotas & Redeem Code) */}
            <button
              id="minigame-card-shop"
              type="button"
              onClick={() => void handleOpenGame('shop')}
              className="group relative flex aspect-square flex-col items-center justify-between rounded-2xl border border-[#2f3437]/12 bg-white/75 p-4 text-center shadow-xs transition duration-200 hover:-translate-y-0.5 hover:border-cyan-500/55 hover:bg-white/95 hover:shadow-md active:scale-[0.98] dark:border-white/12 dark:bg-white/[0.06] dark:hover:border-cyan-400/60 dark:hover:bg-white/[0.11] cursor-pointer"
            >
              <span className="self-end rounded-full bg-cyan-500/15 px-2 py-0.5 text-[10px] font-bold text-cyan-800 dark:bg-cyan-400/20 dark:text-cyan-200">
                💎 {t.shopBtnLabel}
              </span>

              <div className="flex flex-col items-center">
                <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-cyan-500 to-indigo-600 text-white shadow-md transition-transform duration-200 group-hover:scale-105 sm:h-16 sm:w-16">
                  <ShoppingBag className="h-7 w-7 sm:h-8 sm:w-8" />
                </span>
                <p className="mt-3 text-sm font-bold text-[#1e2326] dark:text-neutral-100 sm:text-base">
                  {t.shopTitle}
                </p>
              </div>

              <p className="line-clamp-2 text-[11px] leading-snug text-[#52565c] dark:text-neutral-300">
                {t.shopSubtitle}
              </p>
            </button>
          </div>
        </div>
      ) : selectedGame === 'shop' ? (
        <ShopView
          profile={profile}
          surfaceMode={surfaceMode}
          onEconomyUpdated={(patch) => onProfileEconomyUpdated(patch)}
          onNotify={onNotify}
        />
      ) : selectedGame === 'grammar' ? (
        <GrammarGameView
          profile={profile}
          onEconomyUpdated={(patch) => onProfileEconomyUpdated(patch)}
          onNotify={(msg, tone) => onNotify(msg, tone)}
        />
      ) : selectedGame === 'science' ? (
        <ScienceBattleArena
          profile={profile}
          surfaceMode={surfaceMode}
          onBackToPlanner={() => void handleBackToHub()}
          onSyncCredits={syncCreditsFromStore}
          onQuestEventRecorded={onQuestEventRecorded}
          onNotify={onNotify}
          onWaitingGameChange={handleScienceWaitingChange}
        />
      ) : isLoadingActive ? (
        <div
          className={`${surfaceClass} flex items-center justify-center gap-2.5 rounded-2xl px-6 py-14 text-sm text-[#4b5258] dark:text-neutral-300`}
        >
          <Loader2 className="h-4 w-4 animate-spin text-[#2e483b] dark:text-[#7ccba4]" />
          <span>{t.xoStartingSearch}</span>
        </div>
      ) : !game || game.status === 'cancelled' ? (
        /* ========================== XO LOBBY VIEW ========================== */
        <div className="space-y-5">
          <div className={`${surfaceClass} rounded-2xl p-5 sm:p-6`}>
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h2 className="flex items-center gap-2 text-base font-semibold text-[#1e2326] dark:text-neutral-100">
                  <Sparkles className="h-4 w-4 text-amber-500" />
                  <span>{t.xoChooseMultiplierTitle}</span>
                </h2>
                <p className="mt-1 text-xs text-[#4b5258] dark:text-neutral-300">
                  {t.xoChooseMultiplierDesc}
                </p>
              </div>
              {!isSupabaseConfigured && (
                <span className="rounded-full border border-[#2f3437]/12 bg-white/60 px-2.5 py-1 text-[11px] font-medium text-[#4b5258] dark:border-white/15 dark:bg-white/[0.08] dark:text-neutral-300">
                  {t.previewModeBadge}
                </span>
              )}
            </div>

            {/* 5 Multiplier Tier Cards with Live Daily Quota Badges */}
            <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
              {XO_MULTIPLIER_TIERS.map((tier) => {
                const isSelected = selectedMultiplier === tier.multiplier
                const affordable = profile.credits >= tier.stake
                const tierQuota = getXoQuotaStatus(
                  profile,
                  tier.multiplier,
                  todayStr,
                )
                const hasQuota =
                  tierQuota.unlimited || tierQuota.totalRemaining > 0
                const tierLabel = lang === 'en' ? tier.labelEn : tier.labelTh
                const tierBadge = lang === 'en' ? tier.badgeEn : tier.badgeTh

                return (
                  <button
                    key={tier.multiplier}
                    id={`xo-multiplier-${tier.multiplier}x`}
                    type="button"
                    onClick={() => setSelectedMultiplier(tier.multiplier)}
                    className={`relative flex flex-col items-start rounded-2xl border p-3.5 text-left transition cursor-pointer ${
                      isSelected
                        ? 'border-[#2e483b] bg-[#2e483b]/12 ring-2 ring-[#2e483b]/25 dark:border-[#68b58f] dark:bg-[#4d9a76]/20 dark:ring-[#68b58f]/30'
                        : 'border-[#2f3437]/12 bg-white/60 hover:border-[#2e483b]/40 hover:bg-white/80 dark:border-white/12 dark:bg-white/[0.04] dark:hover:border-white/25 dark:hover:bg-white/[0.08]'
                    } ${!affordable || !hasQuota ? 'opacity-75' : ''}`}
                  >
                    <div className="flex w-full items-center justify-between gap-1">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                          isSelected
                            ? 'bg-[#2e483b] text-white dark:bg-[#4d9a76] dark:text-[#0f1714]'
                            : 'bg-[#2f3437]/8 text-[#4b5258] dark:bg-white/10 dark:text-neutral-300'
                        }`}
                      >
                        {tierBadge}
                      </span>
                      {!affordable && (
                        <span className="rounded-full bg-red-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-red-700 dark:bg-red-500/20 dark:text-red-300">
                          {t.xoInsufficientBadge}
                        </span>
                      )}
                    </div>

                    <p className="mt-2.5 text-lg font-bold tracking-tight text-[#1e2326] dark:text-neutral-100">
                      {tierLabel}
                    </p>

                    <div className="mt-2 w-full space-y-1 border-t border-[#2f3437]/8 pt-2 text-xs dark:border-white/10">
                      <p className="flex items-center gap-1 text-[#4b5258] dark:text-neutral-300 tabular-nums">
                        <Coins className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
                        <span>{t.xoEntryCostLabel(tier.stake)}</span>
                      </p>
                      <p className="flex items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-300 tabular-nums">
                        <Trophy className="h-3.5 w-3.5 shrink-0" />
                        <span>{t.xoWinRewardLabel(tier.payout)}</span>
                      </p>
                    </div>

                    {/* Daily Play Quota Strip */}
                    <div className="mt-2 w-full border-t border-[#2f3437]/8 pt-2 dark:border-white/10">
                      {tierQuota.unlimited ? (
                        <span
                          id={`xo-quota-${tier.multiplier}x`}
                          className="inline-flex items-center rounded-full bg-emerald-500/12 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:bg-emerald-400/15 dark:text-emerald-300"
                        >
                          ∞ {t.xoQuotaUnlimitedBadge}
                        </span>
                      ) : (
                        <div
                          id={`xo-quota-${tier.multiplier}x`}
                          className="space-y-0.5"
                        >
                          <span
                            className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-bold tabular-nums ${
                              hasQuota
                                ? 'bg-cyan-500/15 text-cyan-800 dark:bg-cyan-400/20 dark:text-cyan-200'
                                : 'bg-red-500/15 text-red-700 dark:bg-red-500/20 dark:text-red-300'
                            }`}
                          >
                            {t.xoQuotaRemainingBadge(tierQuota.totalRemaining)}
                          </span>
                          <p className="text-[10px] font-medium text-[#52565c] dark:text-neutral-300 tabular-nums">
                            {t.xoQuotaFreeAndBonus(
                              tierQuota.freeRemaining,
                              tierQuota.freeLimit,
                              tierQuota.bonusRemaining,
                            )}
                          </p>
                        </div>
                      )}
                    </div>
                  </button>
                )
              })}
            </div>

            {/* Insufficient Credits Warning */}
            {!canAffordSelected && (
              <div
                id="xo-insufficient-warning"
                role="alert"
                className="mt-4 flex items-center gap-2.5 rounded-xl border border-red-300/80 bg-red-50/90 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:border-red-500/35 dark:bg-red-500/15 dark:text-red-200"
              >
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span>
                  {t.xoInsufficientWarning(selectedTier.stake, profile.credits)}
                </span>
              </div>
            )}

            {/* Exhausted XO 5x / 10x Quota Warning with Direct Shop CTA */}
            {!hasSelectedQuota && (
              <div
                id="xo-quota-exhausted-warning"
                role="alert"
                className="mt-4 flex flex-col justify-between gap-2.5 rounded-xl border border-cyan-300/80 bg-cyan-50/90 px-3.5 py-3 text-xs font-medium text-cyan-900 dark:border-cyan-400/35 dark:bg-cyan-500/15 dark:text-cyan-100 sm:flex-row sm:items-center"
              >
                <div className="flex items-center gap-2.5">
                  <AlertTriangle className="h-4 w-4 shrink-0 text-cyan-700 dark:text-cyan-300" />
                  <span>{t.xoQuotaExhaustedWarning(selectedMultiplier)}</span>
                </div>
                <button
                  id="xo-go-shop-btn"
                  type="button"
                  onClick={() => void handleOpenGame('shop')}
                  className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg bg-cyan-600 px-3.5 py-1.5 text-xs font-bold text-white shadow-xs transition hover:bg-cyan-700 cursor-pointer"
                >
                  <ShoppingBag className="h-3.5 w-3.5" />
                  <span>{t.xoGoToShopBtn}</span>
                </button>
              </div>
            )}

            {/* Find Match CTA */}
            <div className="mt-5 flex flex-col items-stretch justify-between gap-3 border-t border-[#2f3437]/8 pt-4 dark:border-white/10 sm:flex-row sm:items-center">
              <div className="text-xs text-[#4b5258] dark:text-neutral-300">
                <span className="font-semibold text-[#1e2326] dark:text-neutral-100">
                  {lang === 'en' ? selectedTier.labelEn : selectedTier.labelTh}
                </span>{' '}
                • {t.xoEntryCostLabel(selectedTier.stake)} →{' '}
                <span className="font-semibold text-emerald-700 dark:text-emerald-300">
                  {t.xoWinRewardLabel(selectedTier.payout)}
                </span>
                {!selectedQuota.unlimited && (
                  <span className="ml-2 inline-flex items-center rounded-full bg-cyan-500/12 px-2 py-0.5 text-[11px] font-semibold text-cyan-800 dark:bg-cyan-400/18 dark:text-cyan-200 tabular-nums">
                    {t.xoQuotaRemainingBadge(selectedQuota.totalRemaining)}
                  </span>
                )}
              </div>

              <button
                id="xo-find-match-btn"
                type="button"
                disabled={!canAffordSelected || !hasSelectedQuota || isMatchingAction}
                onClick={() => void handleFindMatch()}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#2e483b] px-6 py-3 text-sm font-semibold text-white shadow-md transition hover:bg-[#23382e] disabled:cursor-not-allowed disabled:opacity-45 dark:bg-[#3f765b] dark:hover:bg-[#35664e] cursor-pointer"
              >
                {isMatchingAction ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>{t.xoStartingSearch}</span>
                  </>
                ) : (
                  <>
                    <Swords className="h-4 w-4" />
                    <span>{t.xoFindMatchBtn}</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Rules & Credit Protection Summary Card */}
          <div className={`${surfaceClass} rounded-2xl p-4 sm:p-5`}>
            <h3 className="flex items-center gap-2 text-sm font-semibold text-[#1e2326] dark:text-neutral-100">
              <ShieldCheck className="h-4 w-4 text-[#2e483b] dark:text-[#7ccba4]" />
              <span>{t.xoRulesTitle}</span>
            </h3>
            <ul className="mt-2.5 grid gap-2 text-xs text-[#4b5258] dark:text-neutral-300 sm:grid-cols-2">
              {t.xoRulesList.map((rule) => (
                <li
                  key={rule}
                  className="flex items-start gap-2 rounded-xl bg-white/50 px-3 py-2 dark:bg-white/[0.04]"
                >
                  <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-[#2e483b] dark:bg-[#7ccba4]" />
                  <span className="leading-relaxed">{rule}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      ) : game.status === 'waiting' ? (
        /* ========================== XO SEARCHING VIEW ========================== */
        <div
          id="xo-searching-card"
          className={`${surfaceClass} flex flex-col items-center rounded-2xl px-6 py-10 text-center sm:py-12`}
        >
          <div className="relative flex h-20 w-20 items-center justify-center">
            <span className="absolute inset-0 animate-ping rounded-full bg-[#2e483b]/20 dark:bg-[#68b58f]/25" />
            <span className="relative flex h-16 w-16 items-center justify-center rounded-2xl bg-[#2e483b] text-white shadow-lg dark:bg-[#3f765b]">
              <Swords className="h-7 w-7 animate-pulse" />
            </span>
          </div>

          <h2 className="mt-5 text-lg font-semibold text-[#1e2326] dark:text-neutral-100">
            {t.xoSearchingTitle}
          </h2>
          <p className="mt-1.5 max-w-md text-xs leading-relaxed text-[#4b5258] dark:text-neutral-300 sm:text-sm">
            {t.xoSearchingSub(
              lang === 'en'
                ? activeTierForGame.labelEn
                : activeTierForGame.labelTh,
              game.stake,
            )}
          </p>

          <div className="mt-4 inline-flex items-center gap-2 rounded-full border border-[#2f3437]/12 bg-white/65 px-3.5 py-1.5 text-xs font-medium text-[#2f3437] dark:border-white/15 dark:bg-white/[0.08] dark:text-neutral-200">
            <span>
              {t.xoPoolBadge(game.multiplier, game.stake, game.payout)}
            </span>
          </div>

          {/* 15-Second Auto-Bot Fallback Countdown */}
          <div
            id="xo-bot-countdown"
            className="mt-4 w-full max-w-sm rounded-2xl border border-[#2e483b]/25 bg-[#2e483b]/8 px-4 py-3 text-left dark:border-[#68b58f]/30 dark:bg-[#4d9a76]/12"
          >
            <div className="flex items-center justify-between gap-2 text-xs font-semibold text-[#1e2326] dark:text-emerald-200">
              <span className="inline-flex items-center gap-1.5">
                <Bot className="h-4 w-4 shrink-0 text-[#2e483b] dark:text-[#7ccba4]" />
                <span>{t.botMatchCountdownLabel(xoBotCountdownSec)}</span>
              </span>
              <span className="rounded-full bg-[#2e483b]/15 px-2 py-0.5 text-[11px] font-bold tabular-nums dark:bg-[#68b58f]/25">
                {xoBotCountdownSec}s
              </span>
            </div>
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#2f3437]/10 dark:bg-white/12">
              <div
                className="h-full rounded-full bg-gradient-to-r from-[#2e483b] to-emerald-500 transition-all duration-300 dark:from-[#4d9a76] dark:to-emerald-400"
                style={{
                  width: `${Math.max(0, Math.min(100, (xoBotCountdownSec / XO_BOT_FALLBACK_SECONDS) * 100))}%`,
                }}
              />
            </div>
            <p className="mt-1.5 text-[11px] text-[#4b5258] dark:text-neutral-300">
              {t.botMatchCountdownSub}
            </p>
          </div>

          <button
            id="xo-cancel-search-btn"
            type="button"
            disabled={isCancelling}
            onClick={() => void handleCancelSearch()}
            className="mt-6 inline-flex items-center gap-2 rounded-xl border border-red-300/80 bg-red-50/90 px-5 py-2.5 text-sm font-semibold text-red-700 transition hover:bg-red-100 disabled:opacity-50 dark:border-red-500/35 dark:bg-red-500/15 dark:text-red-300 dark:hover:bg-red-500/25 cursor-pointer"
          >
            {isCancelling ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>{t.xoCancellingSearch}</span>
              </>
            ) : (
              <>
                <XIcon className="h-4 w-4" />
                <span>{t.xoCancelSearchBtn}</span>
              </>
            )}
          </button>
        </div>
      ) : (
        /* ===================== XO PLAYING / FINISHED VIEW ===================== */
        <div
          id="xo-arena-card"
          className={`${surfaceClass} space-y-5 rounded-2xl p-4 sm:p-6`}
        >
          {/* Arena Meta Row: Pool Info + Real-time Live Sync + Forfeit */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#2f3437]/8 pb-3.5 dark:border-white/10">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-300/70 bg-amber-50/85 px-3 py-1 text-xs font-semibold text-amber-900 dark:border-amber-400/30 dark:bg-amber-500/15 dark:text-amber-200">
                {t.xoPoolBadge(game.multiplier, game.stake, game.payout)}
              </span>

              {game.status === 'playing' && (
                <span
                  id="xo-rt-status"
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold ${
                    xoConnectionState === 'connected'
                      ? 'bg-emerald-500/15 text-emerald-700 dark:bg-emerald-400/20 dark:text-emerald-300'
                      : 'bg-amber-500/18 text-amber-800 dark:bg-amber-400/20 dark:text-amber-200'
                  }`}
                >
                  {xoConnectionState === 'connected' ? (
                    <Wifi className="h-3 w-3" />
                  ) : (
                    <WifiOff className="h-3 w-3 animate-pulse" />
                  )}
                  <span>
                    {xoConnectionState === 'connected'
                      ? t.rtStatusConnected
                      : xoConnectionState === 'reconnecting'
                        ? t.rtStatusReconnecting
                        : t.rtStatusConnecting}
                  </span>
                </span>
              )}
            </div>

            {game.status === 'playing' && (
              <div className="flex items-center gap-2">
                {confirmForfeit ? (
                  <>
                    <span className="text-xs font-medium text-red-700 dark:text-red-300">
                      {t.xoForfeitConfirmTitle}
                    </span>
                    <button
                      id="xo-confirm-forfeit-btn"
                      type="button"
                      disabled={isForfeiting}
                      onClick={() => void handleConfirmForfeit()}
                      className="rounded-lg bg-red-600 px-2.5 py-1 text-xs font-semibold text-white transition hover:bg-red-700 disabled:opacity-50 cursor-pointer"
                    >
                      {t.xoForfeitConfirmBtn}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmForfeit(false)}
                      className="rounded-lg border border-[#2f3437]/15 bg-white/70 px-2.5 py-1 text-xs font-medium text-[#2f3437] transition hover:bg-white dark:border-white/15 dark:bg-white/10 dark:text-neutral-200 cursor-pointer"
                    >
                      {t.cancel}
                    </button>
                  </>
                ) : (
                  <button
                    id="xo-forfeit-btn"
                    type="button"
                    onClick={() => setConfirmForfeit(true)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-red-300/70 bg-red-50/75 px-3 py-1 text-xs font-medium text-red-700 transition hover:bg-red-100 dark:border-red-500/30 dark:bg-red-500/12 dark:text-red-300 dark:hover:bg-red-500/20 cursor-pointer"
                  >
                    <Flag className="h-3.5 w-3.5" />
                    <span>{t.xoForfeitBtn}</span>
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Players VS Strip (Avatars, Names, X/O Symbols, Active Turn Ring) */}
          <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 sm:gap-4">
            {/* Player X Card */}
            <div
              className={`flex items-center gap-2.5 rounded-2xl border p-2.5 transition sm:p-3.5 ${
                game.status === 'playing' && game.current_turn === 'X'
                  ? 'border-[#2e483b] bg-[#2e483b]/12 ring-2 ring-[#2e483b]/25 dark:border-[#68b58f] dark:bg-[#4d9a76]/20 dark:ring-[#68b58f]/30'
                  : 'border-[#2f3437]/10 bg-white/55 dark:border-white/10 dark:bg-white/[0.04]'
              }`}
            >
              {playerXInfo.id === STUDY_BOT_ID ? (
                <span
                  aria-hidden="true"
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-indigo-400/40 bg-gradient-to-br from-indigo-500/25 to-emerald-500/20 text-lg shadow-xs sm:h-11 sm:w-11"
                >
                  🤖
                </span>
              ) : (
                <UserAvatar
                  name={playerXInfo.display_name}
                  avatarUrl={playerXInfo.avatar_url}
                  sizeClass="h-10 w-10 sm:h-11 sm:w-11"
                  textClass="text-sm"
                />
              )}
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <p className="truncate text-xs font-semibold text-[#1e2326] dark:text-neutral-100 sm:text-sm">
                    {playerXInfo.display_name}
                  </p>
                  {isPlayerX && (
                    <span className="shrink-0 rounded-full bg-[#2e483b]/15 px-1.5 py-0.5 text-[10px] font-semibold text-[#2e483b] dark:bg-[#68b58f]/25 dark:text-[#98e2bc]">
                      {t.xoYouTag}
                    </span>
                  )}
                  {playerXInfo.id === STUDY_BOT_ID && (
                    <span
                      id="xo-bot-badge"
                      className="shrink-0 rounded-full bg-indigo-500/18 px-1.5 py-0.5 text-[10px] font-bold text-indigo-800 dark:bg-indigo-400/25 dark:text-indigo-200"
                    >
                      {t.botOpponentBadge}
                    </span>
                  )}
                </div>
                <div className="mt-1 flex items-center gap-1.5">
                  <span className="inline-flex h-5 w-5 items-center justify-center rounded-md bg-emerald-600/15 text-emerald-700 dark:bg-emerald-400/20 dark:text-emerald-300">
                    <XIcon className="h-3.5 w-3.5 stroke-[3]" />
                  </span>
                  <span className="text-[11px] font-medium text-[#52565c] dark:text-neutral-400">
                    Player X
                  </span>
                </div>
              </div>
            </div>

            {/* VS Pill */}
            <div className="flex flex-col items-center justify-center px-1">
              <span className="rounded-full bg-[#2f3437]/10 px-2.5 py-1 text-[11px] font-bold tracking-wider text-[#2f3437] dark:bg-white/12 dark:text-neutral-200">
                VS
              </span>
            </div>

            {/* Player O Card */}
            <div
              className={`flex flex-row-reverse items-center gap-2.5 rounded-2xl border p-2.5 text-right transition sm:p-3.5 ${
                game.status === 'playing' && game.current_turn === 'O'
                  ? 'border-amber-500 bg-amber-500/12 ring-2 ring-amber-500/25 dark:border-amber-400 dark:bg-amber-400/15 dark:ring-amber-400/30'
                  : 'border-[#2f3437]/10 bg-white/55 dark:border-white/10 dark:bg-white/[0.04]'
              }`}
            >
              {playerOInfo.id === STUDY_BOT_ID ? (
                <span
                  aria-hidden="true"
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-indigo-400/40 bg-gradient-to-br from-indigo-500/25 to-emerald-500/20 text-lg shadow-xs sm:h-11 sm:w-11"
                >
                  🤖
                </span>
              ) : (
                <UserAvatar
                  name={playerOInfo.display_name}
                  avatarUrl={playerOInfo.avatar_url}
                  sizeClass="h-10 w-10 sm:h-11 sm:w-11"
                  textClass="text-sm"
                  fallbackClass="bg-amber-500/18 text-amber-800 dark:bg-amber-400/25 dark:text-amber-200"
                />
              )}
              <div className="min-w-0 flex-1">
                <div className="flex flex-row-reverse flex-wrap items-center gap-1.5">
                  <p className="truncate text-xs font-semibold text-[#1e2326] dark:text-neutral-100 sm:text-sm">
                    {playerOInfo.display_name}
                  </p>
                  {!isPlayerX && (
                    <span className="shrink-0 rounded-full bg-amber-500/18 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800 dark:bg-amber-400/25 dark:text-amber-200">
                      {t.xoYouTag}
                    </span>
                  )}
                  {playerOInfo.id === STUDY_BOT_ID && (
                    <span
                      id="xo-bot-badge"
                      className="shrink-0 rounded-full bg-indigo-500/18 px-1.5 py-0.5 text-[10px] font-bold text-indigo-800 dark:bg-indigo-400/25 dark:text-indigo-200"
                    >
                      {t.botOpponentBadge}
                    </span>
                  )}
                </div>
                <div className="mt-1 flex flex-row-reverse items-center gap-1.5">
                  <span className="inline-flex h-5 w-5 items-center justify-center rounded-md bg-amber-500/18 text-amber-700 dark:bg-amber-400/20 dark:text-amber-300">
                    <Circle className="h-3 w-3 stroke-[3]" />
                  </span>
                  <span className="text-[11px] font-medium text-[#52565c] dark:text-neutral-400">
                    Player O
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Live Turn Status + 10-Second Countdown Bar */}
          {game.status === 'playing' && (
            <div className="mx-auto max-w-md space-y-2 rounded-2xl border border-[#2f3437]/10 bg-white/60 p-3.5 dark:border-white/10 dark:bg-white/[0.05]">
              <div className="flex items-center justify-between gap-2 text-xs sm:text-sm">
                <span
                  className={`font-semibold ${
                    isMyTurn
                      ? 'text-[#2e483b] dark:text-[#86d1ab]'
                      : 'text-[#4b5258] dark:text-neutral-300'
                  }`}
                >
                  {isMyTurn
                    ? t.xoYourTurnBanner
                    : t.xoOpponentTurnBanner(opponentBrief.display_name)}
                </span>

                <div className="flex shrink-0 items-center gap-1.5">
                  {isMyTurn && myMembershipTier !== 'free' && (
                    <span
                      id="xo-membership-time-badge"
                      className="inline-flex items-center rounded-full bg-amber-500/18 px-2 py-0.5 text-[10px] font-bold text-amber-800 dark:bg-amber-400/20 dark:text-amber-200"
                    >
                      👑 {t.memberTimeBonusTag(MEMBERSHIP_PLANS[myMembershipTier].timeBonusPercent)}
                    </span>
                  )}
                  <span
                    id="xo-turn-timer"
                    className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-bold tabular-nums ${
                      remainingSeconds <= 3
                        ? 'animate-pulse bg-red-500/18 text-red-700 dark:bg-red-500/25 dark:text-red-300'
                        : remainingSeconds <= 5
                          ? 'bg-amber-500/18 text-amber-800 dark:bg-amber-400/20 dark:text-amber-200'
                          : 'bg-[#2e483b]/12 text-[#2e483b] dark:bg-[#4d9a76]/20 dark:text-[#86d1ab]'
                    }`}
                  >
                    <Clock className="h-3.5 w-3.5" />
                    <span>{t.xoTurnTimerLabel(remainingTimerText)}</span>
                  </span>
                </div>
              </div>

              <div className="h-2 w-full overflow-hidden rounded-full bg-[#2f3437]/10 dark:bg-white/12">
                <div
                  className={`h-full rounded-full transition-all duration-200 ${
                    remainingSeconds <= 3
                      ? 'bg-red-500'
                      : remainingSeconds <= 5
                        ? 'bg-amber-500'
                        : 'bg-[#2e483b] dark:bg-[#4d9a76]'
                  }`}
                  style={{ width: `${timerPct}%` }}
                />
              </div>

              {remainingSeconds <= 3 && (
                <p className="text-center text-[11px] font-medium text-red-600 dark:text-red-300">
                  {t.xoTurnTimeoutWarning}
                </p>
              )}
            </div>
          )}

          {/* Finished Outcome Banner */}
          {finishedSummary && (
            <div
              id="xo-result-banner"
              className={`mx-auto flex max-w-md flex-col items-center gap-2 rounded-2xl border p-4 text-center ${
                finishedSummary.tone === 'win'
                  ? 'border-emerald-400/60 bg-emerald-50/90 text-emerald-900 dark:border-emerald-400/35 dark:bg-emerald-500/15 dark:text-emerald-100'
                  : finishedSummary.tone === 'draw'
                    ? 'border-sky-400/60 bg-sky-50/90 text-sky-900 dark:border-sky-400/35 dark:bg-sky-500/15 dark:text-sky-100'
                    : 'border-rose-300/70 bg-rose-50/90 text-rose-900 dark:border-rose-400/35 dark:bg-rose-500/15 dark:text-rose-100'
              }`}
            >
              <p className="text-base font-bold sm:text-lg">
                {finishedSummary.title}
              </p>
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold tabular-nums ${
                  finishedSummary.tone === 'win'
                    ? 'bg-emerald-600 text-white dark:bg-emerald-500'
                    : finishedSummary.tone === 'draw'
                      ? 'bg-sky-600 text-white dark:bg-sky-500'
                      : 'bg-rose-600/15 text-rose-800 dark:bg-rose-400/20 dark:text-rose-200'
                }`}
              >
                <Coins className="h-3.5 w-3.5" />
                <span>{finishedSummary.creditText}</span>
              </span>

              <button
                id="xo-play-again-btn"
                type="button"
                onClick={handlePlayAgain}
                className="mt-2 inline-flex items-center gap-2 rounded-xl bg-[#2e483b] px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#23382e] dark:bg-[#3f765b] dark:hover:bg-[#35664e] cursor-pointer"
              >
                <RotateCcw className="h-4 w-4" />
                <span>{t.xoPlayAgainBtn}</span>
              </button>
            </div>
          )}

          {/* 3x3 Real-time XO Grid */}
          <div
            id="xo-board"
            className="mx-auto grid w-full max-w-[320px] grid-cols-3 gap-2.5 sm:max-w-[356px] sm:gap-3"
          >
            {game.board.map((cell, idx) => {
              const row = Math.floor(idx / 3) + 1
              const col = (idx % 3) + 1
              const isWinCell = Boolean(winInfo?.line.includes(idx))
              const isPlayable =
                game.status === 'playing' &&
                isMyTurn &&
                cell === '' &&
                !isSubmittingMove

              return (
                <button
                  key={idx}
                  id={`xo-cell-${idx}`}
                  type="button"
                  disabled={!isPlayable}
                  aria-label={t.xoCellAria(row, col, cell)}
                  onClick={() => void handleCellClick(idx)}
                  className={`group relative flex aspect-square items-center justify-center rounded-2xl border-2 transition-all ${
                    isWinCell
                      ? cell === 'X'
                        ? 'scale-[1.03] border-emerald-500 bg-emerald-500/20 shadow-md dark:border-emerald-400 dark:bg-emerald-400/25'
                        : 'scale-[1.03] border-amber-500 bg-amber-500/20 shadow-md dark:border-amber-400 dark:bg-amber-400/25'
                      : isPlayable
                        ? 'border-[#2f3437]/15 bg-white/80 hover:border-[#2e483b] hover:bg-white hover:shadow-sm active:scale-95 dark:border-white/15 dark:bg-neutral-800/75 dark:hover:border-[#68b58f] dark:hover:bg-neutral-800 cursor-pointer'
                        : 'border-[#2f3437]/10 bg-white/55 dark:border-white/10 dark:bg-neutral-900/55'
                  } ${
                    game.status === 'finished' && winInfo && !isWinCell
                      ? 'opacity-50'
                      : ''
                  }`}
                >
                  {cell === 'X' ? (
                    <XIcon className="h-12 w-12 stroke-[2.8] text-[#2e483b] dark:text-[#7ccba4] sm:h-14 sm:w-14" />
                  ) : cell === 'O' ? (
                    <Circle className="h-11 w-11 stroke-[2.8] text-amber-600 dark:text-amber-400 sm:h-13 sm:w-13" />
                  ) : isPlayable ? (
                    <span className="opacity-0 transition-opacity group-hover:opacity-25">
                      {mySymbol === 'X' ? (
                        <XIcon className="h-11 w-11 stroke-[2.5] text-[#2e483b] dark:text-[#7ccba4]" />
                      ) : (
                        <Circle className="h-10 w-10 stroke-[2.5] text-amber-600 dark:text-amber-400" />
                      )}
                    </span>
                  ) : null}
                </button>
              )
            })}
          </div>
        </div>
      )}

      <AchievementsModal
        isOpen={isAchievementsOpen}
        currentCredits={profile.credits}
        loginStreak={currentLoginStreak}
        unlockedIds={unlockedAchievements}
        onClose={() => setIsAchievementsOpen(false)}
      />
    </section>
  )
}
