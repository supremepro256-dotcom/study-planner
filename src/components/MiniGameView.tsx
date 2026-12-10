import {
  AlertTriangle,
  ArrowLeft,
  Atom,
  CheckCircle2,
  Circle,
  Clock,
  Coins,
  Flag,
  Gamepad2,
  Gift,
  Loader2,
  RotateCcw,
  ShieldCheck,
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
  claimDailyFreeCredits,
  fetchUserCreditStatus,
} from '../lib/dataService'
import { getLocalDateString } from '../lib/date'
import {
  cancelScienceMatchmaking,
  fetchActiveScienceGame,
} from '../lib/scienceGameService'
import { isSupabaseConfigured } from '../lib/supabase'
import {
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
import { ScienceBattleArena } from './ScienceBattleArena'
import { UserAvatar } from './UserAvatar'

interface MiniGameViewProps {
  profile: UserProfile
  surfaceMode: SurfaceMode
  onBackToPlanner: () => void
  onCreditsUpdated: (
    nextCredits: number,
    lastDailyCreditDate?: string | null,
  ) => void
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
  onCreditsUpdated,
  onNotify,
}: MiniGameViewProps) {
  const { lang, t } = usePreferences()
  const surfaceClass = surfaceMode === 'glass' ? 'glass-panel' : 'solid-panel'

  const [activeTab, setActiveTab] = useState<MiniGameTab>('xo')
  const [isClaimingDaily, setIsClaimingDaily] = useState(false)
  const [dailyNowMs, setDailyNowMs] = useState<number>(() => Date.now())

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

  // Refs to prevent stale closures across Realtime listeners & timers
  const gameRef = useRef<XoGame | null>(null)
  const xoConnRef = useRef<XoRoomConnection | null>(null)
  const scienceWaitingIdRef = useRef<string | null>(null)
  const prevStatusRef = useRef<string | null>(null)
  const lastTimeoutClaimAtRef = useRef<number>(0)
  const tRef = useRef(t)
  const onNotifyRef = useRef(onNotify)
  const onCreditsUpdatedRef = useRef(onCreditsUpdated)

  useEffect(() => {
    gameRef.current = game
  }, [game])

  useEffect(() => {
    tRef.current = t
  }, [t])

  useEffect(() => {
    onNotifyRef.current = onNotify
  }, [onNotify])

  useEffect(() => {
    onCreditsUpdatedRef.current = onCreditsUpdated
  }, [onCreditsUpdated])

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
      const status = await fetchUserCreditStatus(profile.id)
      onCreditsUpdatedRef.current(status.credits, status.lastDailyCreditDate)
    } catch {
      // ignore transient credit refresh errors
    }
  }, [profile.id])

  const handleClaimDailyCredits = async () => {
    if (claimedToday || isClaimingDaily) return
    setIsClaimingDaily(true)
    try {
      const result = await claimDailyFreeCredits(profile.id)
      onCreditsUpdated(result.credits, result.lastDailyCreditDate)
      setDailyNowMs(Date.now())
      if (result.claimed) {
        onNotify(t.dailyCreditClaimedToast, 'success')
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
    if (code === 'NOT_YOUR_TURN') return tRef.current.xoErrorNotYourTurn
    if (code === 'CELL_OCCUPIED') return tRef.current.xoErrorCellOccupied
    if (code === 'XO_SCHEMA_NOT_READY') return tRef.current.xoErrorSchemaNotReady
    return code || tRef.current.xoErrorSchemaNotReady
  }, [])

  const applyIncomingXoState = useCallback(
    (incoming: XoGame) => {
      const current = gameRef.current
      if (!isXoGameStateNewerOrEqual(current, incoming)) return

      gameRef.current = incoming
      setGame(incoming)
      setClockNowMs(Date.now())

      const prevStatus = prevStatusRef.current
      if (prevStatus !== incoming.status) {
        prevStatusRef.current = incoming.status
        if (incoming.status === 'playing') {
          onNotifyRef.current(tRef.current.xoToastMatched(incoming.stake), 'success')
          void syncCreditsFromStore()
        } else if (incoming.status === 'finished') {
          setConfirmForfeit(false)
          void syncCreditsFromStore()
        }
      }
    },
    [syncCreditsFromStore],
  )

  // Resume active XO or Science Battle match & refresh live credit status on mount
  useEffect(() => {
    let mounted = true
    async function init() {
      setIsLoadingActive(true)
      try {
        const [activeXo, activeScience, creditStatus] = await Promise.all([
          fetchActiveXoGame(profile.id).catch(() => null),
          fetchActiveScienceGame(profile.id).catch(() => null),
          fetchUserCreditStatus(profile.id).catch(() => null),
        ])
        if (!mounted) return
        if (creditStatus) {
          onCreditsUpdatedRef.current(
            creditStatus.credits,
            creditStatus.lastDailyCreditDate,
          )
        }
        if (activeXo) {
          gameRef.current = activeXo
          setGame(activeXo)
          setSelectedMultiplier(activeXo.multiplier)
          prevStatusRef.current = activeXo.status
        } else if (activeScience && activeScience.status === 'playing') {
          setActiveTab('science')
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
    if (activeTab !== 'xo' || !gameId || !isXoRoomActive) {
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
  }, [activeTab, gameId, isXoRoomActive, applyIncomingXoState])

  // 10-second XO turn countdown + server-verified timeout claim
  const turnStartedAt = game?.turn_started_at ?? null
  const turnTimeoutSeconds = game?.turn_timeout_seconds ?? XO_TURN_TIMEOUT_SECONDS
  const currentTurn = game?.current_turn ?? 'X'

  useEffect(() => {
    if (activeTab !== 'xo' || !gameId || gameStatus !== 'playing' || !turnStartedAt) {
      return
    }

    const startMs = Date.parse(turnStartedAt)
    if (Number.isNaN(startMs)) return

    const intervalId = window.setInterval(() => {
      const now = Date.now()
      setClockNowMs(now)
      const elapsedSec = (now - startMs) / 1000

      if (elapsedSec >= turnTimeoutSeconds + 0.35) {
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
    }, 250)
    return () => window.clearInterval(intervalId)
  }, [
    activeTab,
    gameId,
    gameStatus,
    turnStartedAt,
    turnTimeoutSeconds,
    currentTurn,
    profile.id,
    applyIncomingXoState,
  ])

  const remainingSeconds = useMemo(() => {
    if (!gameId || gameStatus !== 'playing' || !turnStartedAt) {
      return turnTimeoutSeconds
    }
    const startMs = Date.parse(turnStartedAt)
    if (Number.isNaN(startMs)) return turnTimeoutSeconds
    const elapsedSec = (clockNowMs - startMs) / 1000
    return Math.max(
      0,
      Math.min(turnTimeoutSeconds, Math.ceil(turnTimeoutSeconds - elapsedSec)),
    )
  }, [gameId, gameStatus, turnStartedAt, turnTimeoutSeconds, clockNowMs])

  const selectedTier = useMemo(
    () =>
      XO_MULTIPLIER_TIERS.find((tier) => tier.multiplier === selectedMultiplier) ??
      XO_MULTIPLIER_TIERS[0],
    [selectedMultiplier],
  )

  const canAffordSelected = profile.credits >= selectedTier.stake

  const handleFindMatch = async () => {
    if (!canAffordSelected || isMatchingAction) return
    setIsMatchingAction(true)
    try {
      const matchedOrWaiting = await findOrCreateXoMatch(
        profile.id,
        selectedMultiplier,
      )
      if (matchedOrWaiting.status === 'playing') {
        // Queue instant Realtime Broadcast so Player 1 jumps out of the waiting screen immediately
        pendingMatchStartBroadcastRef.current = matchedOrWaiting
      }
      gameRef.current = matchedOrWaiting
      setGame(matchedOrWaiting)
      setClockNowMs(Date.now())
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

  const handleSafeSwitchTab = async (nextTab: MiniGameTab) => {
    if (nextTab === activeTab) return
    await cancelAnyWaitingQueues()
    setActiveTab(nextTab)
  }

  const handleSafeBackToPlanner = async () => {
    await cancelAnyWaitingQueues()
    onBackToPlanner()
  }

  const handleCellClick = async (cellIndex: number) => {
    const active = gameRef.current
    if (!active || active.status !== 'playing' || isSubmittingMove) return
    const mySymbol = active.player_x_id === profile.id ? 'X' : 'O'
    if (active.current_turn !== mySymbol) return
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
        symbol: mySymbol,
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

  // Derived XO gameplay info
  const isPlayerX = game ? game.player_x_id === profile.id : true
  const mySymbol = isPlayerX ? 'X' : 'O'
  const isMyTurn =
    Boolean(game) &&
    game?.status === 'playing' &&
    game.current_turn === mySymbol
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
    Math.min(100, (remainingSeconds / turnTimeoutSeconds) * 100),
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
      {/* Top Bar: Back Button, Mini Game Hub Title, Live Credits & Daily Free +5 Claim */}
      <div
        className={`${surfaceClass} flex flex-col gap-4 rounded-2xl px-5 py-4 lg:flex-row lg:items-center lg:justify-between`}
      >
        <div className="flex items-start gap-3">
          <button
            id="minigame-back-btn"
            type="button"
            onClick={() => void handleSafeBackToPlanner()}
            title={t.xoBackToPlanner}
            aria-label={t.xoBackToPlanner}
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

        {/* Credits Balance + Daily Free Credits (+5/day) */}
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
                  : t.dailyCreditClaimBtn}
              </span>
            </button>
          )}
        </div>
      </div>

      {/* Game Selector Tabs: XO vs Science Battle */}
      <div
        role="tablist"
        aria-label={t.miniGameHubTitle}
        className="grid grid-cols-1 gap-2.5 sm:grid-cols-2"
      >
        <button
          id="minigame-tab-xo"
          type="button"
          role="tab"
          aria-selected={activeTab === 'xo'}
          onClick={() => void handleSafeSwitchTab('xo')}
          className={`${surfaceClass} flex items-center gap-3.5 rounded-2xl border-2 px-4 py-3.5 text-left transition cursor-pointer ${
            activeTab === 'xo'
              ? 'border-[#2e483b] ring-2 ring-[#2e483b]/20 dark:border-[#68b58f] dark:ring-[#68b58f]/25'
              : 'border-transparent opacity-80 hover:opacity-100'
          }`}
        >
          <span
            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl transition ${
              activeTab === 'xo'
                ? 'bg-[#2e483b] text-white dark:bg-[#3f765b]'
                : 'bg-[#2f3437]/10 text-[#2f3437] dark:bg-white/10 dark:text-neutral-200'
            }`}
          >
            <Gamepad2 className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <p className="text-sm font-bold text-[#1e2326] dark:text-neutral-100">
              {t.miniGameTabXoTitle}
            </p>
            <p className="mt-0.5 truncate text-xs text-[#52565c] dark:text-neutral-300">
              {t.miniGameTabXoDesc}
            </p>
          </div>
        </button>

        <button
          id="minigame-tab-science"
          type="button"
          role="tab"
          aria-selected={activeTab === 'science'}
          onClick={() => void handleSafeSwitchTab('science')}
          className={`${surfaceClass} flex items-center gap-3.5 rounded-2xl border-2 px-4 py-3.5 text-left transition cursor-pointer ${
            activeTab === 'science'
              ? 'border-[#2e483b] ring-2 ring-[#2e483b]/20 dark:border-[#68b58f] dark:ring-[#68b58f]/25'
              : 'border-transparent opacity-80 hover:opacity-100'
          }`}
        >
          <span
            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl transition ${
              activeTab === 'science'
                ? 'bg-[#2e483b] text-white dark:bg-[#3f765b]'
                : 'bg-[#2f3437]/10 text-[#2f3437] dark:bg-white/10 dark:text-neutral-200'
            }`}
          >
            <Atom className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <p className="text-sm font-bold text-[#1e2326] dark:text-neutral-100">
              {t.miniGameTabScienceTitle}
            </p>
            <p className="mt-0.5 truncate text-xs text-[#52565c] dark:text-neutral-300">
              {t.miniGameTabScienceDesc}
            </p>
          </div>
        </button>
      </div>

      {/* Render Active Game Tab */}
      {activeTab === 'science' ? (
        <ScienceBattleArena
          profile={profile}
          surfaceMode={surfaceMode}
          onBackToPlanner={() => void handleSafeBackToPlanner()}
          onSyncCredits={syncCreditsFromStore}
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

            {/* 5 Multiplier Tier Cards */}
            <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
              {XO_MULTIPLIER_TIERS.map((tier) => {
                const isSelected = selectedMultiplier === tier.multiplier
                const affordable = profile.credits >= tier.stake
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
                    } ${!affordable ? 'opacity-70' : ''}`}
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
              </div>

              <button
                id="xo-find-match-btn"
                type="button"
                disabled={!canAffordSelected || isMatchingAction}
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

          {!isSupabaseConfigured && (
            <p className="mt-3 text-[11px] font-medium text-amber-700 dark:text-amber-300">
              {t.xoPreviewBotHint}
            </p>
          )}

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
              <UserAvatar
                name={playerXInfo.display_name}
                avatarUrl={playerXInfo.avatar_url}
                sizeClass="h-10 w-10 sm:h-11 sm:w-11"
                textClass="text-sm"
              />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <p className="truncate text-xs font-semibold text-[#1e2326] dark:text-neutral-100 sm:text-sm">
                    {playerXInfo.display_name}
                  </p>
                  {isPlayerX && (
                    <span className="shrink-0 rounded-full bg-[#2e483b]/15 px-1.5 py-0.5 text-[10px] font-semibold text-[#2e483b] dark:bg-[#68b58f]/25 dark:text-[#98e2bc]">
                      {t.xoYouTag}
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
              <UserAvatar
                name={playerOInfo.display_name}
                avatarUrl={playerOInfo.avatar_url}
                sizeClass="h-10 w-10 sm:h-11 sm:w-11"
                textClass="text-sm"
                fallbackClass="bg-amber-500/18 text-amber-800 dark:bg-amber-400/25 dark:text-amber-200"
              />
              <div className="min-w-0 flex-1">
                <div className="flex flex-row-reverse items-center gap-1.5">
                  <p className="truncate text-xs font-semibold text-[#1e2326] dark:text-neutral-100 sm:text-sm">
                    {playerOInfo.display_name}
                  </p>
                  {!isPlayerX && (
                    <span className="shrink-0 rounded-full bg-amber-500/18 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800 dark:bg-amber-400/25 dark:text-amber-200">
                      {t.xoYouTag}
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
                  <span>{t.xoTurnTimerLabel(remainingSeconds)}</span>
                </span>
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
    </section>
  )
}
