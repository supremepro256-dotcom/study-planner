import {
  AlertTriangle,
  Atom,
  Bot,
  CheckCircle2,
  Clock,
  Coins,
  Flag,
  Home,
  Loader2,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Swords,
  Trophy,
  Wifi,
  WifiOff,
  X as XIcon,
  XCircle,
  Zap,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { usePreferences } from '../context/preferencesStore'
import {
  MEMBERSHIP_PLANS,
  computeRemainingTimerSeconds,
  formatTimerSecondsText,
  getEffectiveGameTimeoutSeconds,
  getEffectiveMembershipTier,
} from '../lib/membership'
import type { QuestEventType } from '../lib/questsService'
import {
  SCIENCE_BOT_FALLBACK_SECONDS,
  SCIENCE_DIFFICULTY_OPTIONS,
  SCIENCE_MULTIPLIER_OPTIONS,
  SCIENCE_SUBJECT_OPTIONS,
  SCIENCE_TOTAL_QUESTIONS,
  STUDY_BOT_SCIENCE_ID,
  STUDY_BOT_SCIENCE_OPPONENT,
  type SciencePeerAnswerPayload,
  type ScienceRoomConnection,
  advanceScienceQuestion,
  cancelScienceMatchmaking,
  connectScienceGameRoom,
  fetchActiveScienceGame,
  fetchScienceGameById,
  fetchScienceQuestionsByIds,
  findOrCreateScienceMatch,
  forfeitScienceGame,
  getScienceDifficultyConfig,
  getSciencePlayerEconomy,
  isScienceBotGameId,
  isScienceGameStateNewerOrEqual,
  resetLocalScienceBotSession,
  startScienceBotMatch,
  submitScienceAnswer,
} from '../lib/scienceGameService'
import { fetchXoPlayerProfile } from '../lib/xoGameService'
import type {
  RealtimeConnectionState,
  ScienceDifficulty,
  ScienceGame,
  ScienceMultiplier,
  ScienceQuestion,
  ScienceSubject,
  SurfaceMode,
  ToastMessage,
  UserProfile,
  XoPlayerBrief,
} from '../types'
import { UserAvatar } from './UserAvatar'

interface ScienceBattleArenaProps {
  profile: UserProfile
  surfaceMode: SurfaceMode
  onBackToPlanner: () => void
  onSyncCredits: () => Promise<void>
  onQuestEventRecorded?: (eventType: QuestEventType) => void
  onNotify: (message: string, type?: ToastMessage['type']) => void
  onWaitingGameChange?: (waitingGameId: string | null) => void
}

const OPTION_LABELS_TH = ['ก', 'ข', 'ค', 'ง', 'จ'] as const
const OPTION_LABELS_EN = ['A', 'B', 'C', 'D', 'E'] as const

function formatSeconds(ms: number): string {
  return (Math.max(0, ms) / 1000).toFixed(1)
}

export function ScienceBattleArena({
  profile,
  surfaceMode,
  onBackToPlanner,
  onSyncCredits,
  onQuestEventRecorded,
  onNotify,
  onWaitingGameChange,
}: ScienceBattleArenaProps) {
  const { lang, t } = usePreferences()
  const surfaceClass = surfaceMode === 'glass' ? 'glass-panel' : 'solid-panel'
  const myMembershipTier = getEffectiveMembershipTier(profile)

  const [selectedSubject, setSelectedSubject] = useState<ScienceSubject>('physics')
  const [selectedDifficulty, setSelectedDifficulty] =
    useState<ScienceDifficulty>('easy')
  const [selectedMultiplier, setSelectedMultiplier] =
    useState<ScienceMultiplier>(1)
  const [game, setGame] = useState<ScienceGame | null>(null)
  const [loadedQuestions, setLoadedQuestions] = useState<{
    gameId: string
    items: ScienceQuestion[]
    settled: boolean
  }>({ gameId: '', items: [], settled: false })
  const [questionReloadNonce, setQuestionReloadNonce] = useState(0)
  const [opponent, setOpponent] = useState<XoPlayerBrief | null>(null)
  const [isLoadingActive, setIsLoadingActive] = useState(true)
  const [isMatchingAction, setIsMatchingAction] = useState(false)
  const [isCancelling, setIsCancelling] = useState(false)
  const [isSpawningBot, setIsSpawningBot] = useState(false)
  const [isSubmittingAnswer, setIsSubmittingAnswer] = useState(false)
  const [confirmForfeit, setConfirmForfeit] = useState(false)
  const [isForfeiting, setIsForfeiting] = useState(false)
  const [connectionState, setConnectionState] =
    useState<RealtimeConnectionState>('connected')
  const [peerBroadcastAnswer, setPeerBroadcastAnswer] = useState<
    (SciencePeerAnswerPayload & { gameId: string }) | null
  >(null)
  const [optimisticChoice, setOptimisticChoice] = useState<{
    gameId: string
    qIndex: number
    choiceIndex: number
    isCorrect: boolean
  } | null>(null)
  const [clockNowMs, setClockNowMs] = useState<number>(() => Date.now())
  const [searchStartedAtMs, setSearchStartedAtMs] = useState<number | null>(null)
  const [serverClockOffsetMs, setServerClockOffsetMs] = useState<number>(0)
  const [lobbyError, setLobbyError] = useState<string | null>(null)
  const [questionLoadError, setQuestionLoadError] = useState<string | null>(null)

  // Refs to prevent stale closures & Realtime race conditions across waiting -> Bot handoff
  const isMountedRef = useRef(true)
  const searchGenerationRef = useRef(0)
  const botTransitioningRoomIdRef = useRef<string | null>(null)
  const loadedQuestionsRef = useRef(loadedQuestions)
  const gameRef = useRef<ScienceGame | null>(null)
  const roomConnRef = useRef<ScienceRoomConnection | null>(null)
  const pendingMatchStartBroadcastRef = useRef<ScienceGame | null>(null)
  const botSpawnTriggeredForIdRef = useRef<string | null>(null)
  const recordedScienceFinishedIdsRef = useRef<Set<string>>(new Set())
  const myMembershipTierRef = useRef(myMembershipTier)
  const prevStatusRef = useRef<string | null>(null)
  const lastAdvanceAttemptRef = useRef<number>(0)
  const tRef = useRef(t)
  const onNotifyRef = useRef(onNotify)
  const onSyncCreditsRef = useRef(onSyncCredits)
  const onQuestEventRecordedRef = useRef(onQuestEventRecorded)

  useEffect(() => {
    isMountedRef.current = true
    return () => {
      isMountedRef.current = false
      searchGenerationRef.current += 1
    }
  }, [])

  useEffect(() => {
    gameRef.current = game
  }, [game])

  useEffect(() => {
    loadedQuestionsRef.current = loadedQuestions
  }, [loadedQuestions])

  useEffect(() => {
    tRef.current = t
  }, [t])

  useEffect(() => {
    onNotifyRef.current = onNotify
  }, [onNotify])

  useEffect(() => {
    onSyncCreditsRef.current = onSyncCredits
  }, [onSyncCredits])

  useEffect(() => {
    onQuestEventRecordedRef.current = onQuestEventRecorded
  }, [onQuestEventRecorded])

  useEffect(() => {
    myMembershipTierRef.current = myMembershipTier
  }, [myMembershipTier])

  const recordFinishedScienceMatchOnce = useCallback(
    (finishedGame: ScienceGame) => {
      if (
        !finishedGame.id ||
        recordedScienceFinishedIdsRef.current.has(finishedGame.id)
      ) {
        return
      }
      recordedScienceFinishedIdsRef.current.add(finishedGame.id)
      onQuestEventRecordedRef.current?.('science_play')
      const isQualifiedDifficulty =
        finishedGame.difficulty === 'medium' ||
        finishedGame.difficulty === 'hard' ||
        finishedGame.difficulty === 'special'
      if (finishedGame.winner_id === profile.id && isQualifiedDifficulty) {
        onQuestEventRecordedRef.current?.('science_qualified_win')
      }
    },
    [profile.id],
  )

  // Report waiting room ID to parent hub so Back/Tab-switch cancels cleanly
  useEffect(() => {
    onWaitingGameChange?.(game?.status === 'waiting' ? game.id : null)
  }, [game?.id, game?.status, onWaitingGameChange])

  const mapLocalizedError = useCallback((err: unknown): string => {
    const raw = err instanceof Error ? err.message : String(err ?? '')
    if (raw === 'INSUFFICIENT_CREDITS') return tRef.current.xoErrorInsufficient
    if (raw === 'SCIENCE_QUESTIONS_NOT_READY') {
      return tRef.current.sciErrorQuestionsNotReady
    }
    if (raw.startsWith('SCIENCE_QUESTIONS_NOT_READY|')) {
      const detail = raw.slice('SCIENCE_QUESTIONS_NOT_READY|'.length).trim()
      return detail
        ? `${tRef.current.sciErrorQuestionsNotReady} — ${detail}`
        : tRef.current.sciErrorQuestionsNotReady
    }
    if (raw === 'SCIENCE_SCHEMA_NOT_READY') {
      return tRef.current.sciErrorSchemaNotReady
    }
    if (raw.startsWith('SCIENCE_SCHEMA_NOT_READY|')) {
      const detail = raw.slice('SCIENCE_SCHEMA_NOT_READY|'.length).trim()
      return detail
        ? `${tRef.current.sciErrorSchemaNotReady} — ${detail}`
        : tRef.current.sciErrorSchemaNotReady
    }
    return raw || tRef.current.sciErrorSchemaNotReady
  }, [])

  const syncServerClockOffset = useCallback((serverIso?: string | null) => {
    if (!serverIso) return
    const parsed = Date.parse(serverIso)
    if (!Number.isNaN(parsed)) {
      const offset = Date.now() - parsed
      // Only correct meaningful clock skew (> 1.5s) to keep local ticks smooth
      if (Math.abs(offset) > 1500) {
        setServerClockOffsetMs(offset)
      }
    }
  }, [])

  const applyIncomingGameState = useCallback(
    (incoming: ScienceGame) => {
      // CRITICAL RACE GUARD #1: Ignore 'cancelled' echo from the waiting room we just cancelled to launch StudyBot
      if (
        botTransitioningRoomIdRef.current &&
        incoming.id === botTransitioningRoomIdRef.current &&
        incoming.status === 'cancelled'
      ) {
        return
      }

      const current = gameRef.current
      // CRITICAL RACE GUARD #2: Never let a stale waiting-room event overwrite an active StudyBot match
      if (
        current &&
        isScienceBotGameId(current.id) &&
        incoming.id !== current.id
      ) {
        return
      }

      if (!isScienceGameStateNewerOrEqual(current, incoming)) return

      // Never wipe valid question_ids if a partial realtime payload arrives without them
      const merged: ScienceGame =
        incoming.question_ids.length === 0 &&
        current &&
        current.id === incoming.id &&
        current.question_ids.length > 0
          ? { ...incoming, question_ids: current.question_ids }
          : incoming

      gameRef.current = merged
      setGame(merged)
      setClockNowMs(Date.now())

      const prevStatus = prevStatusRef.current
      if (prevStatus !== merged.status) {
        prevStatusRef.current = merged.status
        if (merged.status === 'playing') {
          if (isScienceBotGameId(merged.id)) {
            setServerClockOffsetMs(0)
          }
          const { myStake } = getSciencePlayerEconomy(merged, profile.id)
          onNotifyRef.current(tRef.current.sciToastMatched(myStake), 'success')
          void onSyncCreditsRef.current()
        } else if (merged.status === 'finished') {
          setConfirmForfeit(false)
          recordFinishedScienceMatchOnce(merged)
          void onSyncCreditsRef.current()
        }
      }
    },
    [profile.id, recordFinishedScienceMatchOnce],
  )

  // Resume any active Science Battle room on mount & preload all 10 questions immediately
  useEffect(() => {
    let mounted = true
    async function init() {
      setIsLoadingActive(true)
      try {
        const activeGame = await fetchActiveScienceGame(profile.id)
        if (!mounted) return
        if (activeGame) {
          if (activeGame.status === 'playing' && activeGame.question_ids.length > 0) {
            const preloaded = await fetchScienceQuestionsByIds(activeGame.question_ids)
            if (!mounted) return
            if (preloaded.length > 0) {
              setLoadedQuestions({
                gameId: activeGame.id,
                items: preloaded,
                settled: preloaded.length >= activeGame.question_ids.length,
              })
            }
          }
          if (activeGame.status === 'waiting') {
            setSearchStartedAtMs(Date.now())
          }
          gameRef.current = activeGame
          setGame(activeGame)
          setSelectedSubject(activeGame.subject)
          setSelectedDifficulty(activeGame.difficulty)
          setSelectedMultiplier(
            getSciencePlayerEconomy(activeGame, profile.id).myMultiplier,
          )
          prevStatusRef.current = activeGame.status
        }
      } catch {
        // Lobby still loads cleanly even before SQL migration is run
      } finally {
        if (mounted) setIsLoadingActive(false)
      }
    }
    void init()
    return () => {
      mounted = false
    }
  }, [profile.id])

  // Real-time room identifiers
  const gameId = game?.id ?? null
  const gameStatus = game?.status ?? null
  const isScienceRoomActive = gameStatus === 'waiting' || gameStatus === 'playing'
  const questionIdsKey = game?.question_ids.join(',') ?? ''

  // Self-heal: if match entered 'playing' without question_ids (e.g. partial realtime row), re-fetch immediately
  useEffect(() => {
    if (!gameId || gameStatus !== 'playing' || questionIdsKey) return
    let active = true
    const fetchMissingIds = () => {
      void fetchScienceGameById(gameId).then((fresh) => {
        if (active && fresh && fresh.question_ids.length > 0) {
          applyIncomingGameState(fresh)
        }
      })
    }
    fetchMissingIds()
    const timer = window.setInterval(fetchMissingIds, 800)
    return () => {
      active = false
      window.clearInterval(timer)
    }
  }, [gameId, gameStatus, questionIdsKey, applyIncomingGameState])

  // Preload ALL 10 questions into state with automatic retry until complete
  useEffect(() => {
    if (!gameId || !questionIdsKey) return
    const ids = questionIdsKey.split(',').filter(Boolean)
    if (ids.length === 0) return

    // Skip redundant Supabase fetch if all 10 questions are ALREADY preloaded in state (e.g. StudyBot match)
    if (
      loadedQuestionsRef.current.gameId === gameId &&
      loadedQuestionsRef.current.items.length >= ids.length &&
      loadedQuestionsRef.current.settled
    ) {
      return
    }

    let active = true
    let retryTimer: number | null = null
    let attempts = 0

    const loadAllQuestions = () => {
      void fetchScienceQuestionsByIds(ids, { throwOnError: true })
        .then((loaded) => {
          if (!active) return
          setQuestionLoadError(null)
          const isComplete = loaded.length >= ids.length
          if (loaded.length > 0) {
            const nextLoaded = {
              gameId,
              items: loaded,
              settled: isComplete || attempts >= 2,
            }
            loadedQuestionsRef.current = nextLoaded
            setLoadedQuestions(nextLoaded)
          }
          // Retry automatically if network returned partial/empty results
          if (!isComplete && attempts < 8) {
            attempts += 1
            retryTimer = window.setTimeout(loadAllQuestions, 900)
          }
        })
        .catch((err) => {
          if (!active) return
          setQuestionLoadError(
            err instanceof Error ? err.message : String(err ?? 'Failed to load questions'),
          )
          if (attempts >= 8) return
          attempts += 1
          retryTimer = window.setTimeout(loadAllQuestions, 900)
        })
    }

    loadAllQuestions()
    return () => {
      active = false
      if (retryTimer !== null) {
        window.clearTimeout(retryTimer)
      }
    }
  }, [gameId, questionIdsKey, questionReloadNonce])

  // 15-Second Auto-Bot Fallback:
  //   1. Unsubscribe waiting room channel BEFORE cancelling so 'cancelled' Realtime echo CANNOT kick user to Lobby.
  //   2. Cancel waiting room cleanly (or enter live PvP match if a real human joined at the last millisecond).
  //   3. Load & strictly validate all 10 questions BEFORE deducting any credits.
  //   4. Reset clock offset & advance timers cleanly and enter Q1 immediately with fresh question_started_at = now().
  useEffect(() => {
    if (!gameId || gameStatus !== 'waiting' || !searchStartedAtMs) return
    let timerStopped = false

    const intervalId = window.setInterval(() => {
      if (timerStopped || !isMountedRef.current) return
      const now = Date.now()
      setClockNowMs(now)

      const elapsedSec = (now - searchStartedAtMs) / 1000
      if (elapsedSec < SCIENCE_BOT_FALLBACK_SECONDS) return
      if (botSpawnTriggeredForIdRef.current === gameId) return

      const latest = gameRef.current
      if (!latest || latest.id !== gameId || latest.status !== 'waiting') return

      botSpawnTriggeredForIdRef.current = gameId
      botTransitioningRoomIdRef.current = gameId
      const transitionGen = searchGenerationRef.current
      setIsSpawningBot(true)

      // Stop waiting-room Realtime & 1s polling immediately BEFORE cancelling so the DB 'cancelled'
      // echo cannot race into applyIncomingGameState and bounce the user back to the Lobby!
      if (roomConnRef.current) {
        roomConnRef.current.unsubscribe()
        roomConnRef.current = null
      }

      const isAborted = () =>
        !isMountedRef.current || searchGenerationRef.current !== transitionGen

      void (async () => {
        try {
          // Step 1: Cancel the old waiting room cleanly in Supabase first
          const cancelled = await cancelScienceMatchmaking(gameId).catch(
            () => false,
          )
          if (isAborted()) {
            botTransitioningRoomIdRef.current = null
            if (isMountedRef.current) setIsSpawningBot(false)
            return
          }

          // Race guard: if a real human player joined at the exact last millisecond, enter that live match instead!
          if (!cancelled) {
            const fresh = await fetchScienceGameById(gameId).catch(() => null)
            if (isAborted()) {
              botTransitioningRoomIdRef.current = null
              if (isMountedRef.current) setIsSpawningBot(false)
              return
            }
            if (fresh && fresh.status === 'playing') {
              botTransitioningRoomIdRef.current = null
              setIsSpawningBot(false)
              if (fresh.question_ids.length > 0) {
                const preloadedPvp = await fetchScienceQuestionsByIds(
                  fresh.question_ids,
                ).catch(() => [])
                if (preloadedPvp.length > 0 && isMountedRef.current) {
                  const nextLoaded = {
                    gameId: fresh.id,
                    items: preloadedPvp,
                    settled: preloadedPvp.length >= fresh.question_ids.length,
                  }
                  loadedQuestionsRef.current = nextLoaded
                  setLoadedQuestions(nextLoaded)
                }
              }
              syncServerClockOffset(fresh.updated_at)
              lastAdvanceAttemptRef.current = 0
              setSearchStartedAtMs(null)
              applyIncomingGameState(fresh)
              return
            }
          }

          // Step 2 & 3: Draw & strictly validate all 10 questions FIRST, then deduct stake ONLY if 100% ready
          const { game: botGame, preloadedQuestions } =
            await startScienceBotMatch(
              profile.id,
              latest.subject,
              latest.difficulty,
              latest.player1_multiplier,
              {
                shouldAbortBeforeCharge: isAborted,
                playerTier: myMembershipTierRef.current,
              },
            )
          if (isAborted()) {
            botTransitioningRoomIdRef.current = null
            if (isMountedRef.current) setIsSpawningBot(false)
            return
          }

          // Step 4: Atomically commit all 10 questions, reset all timers/clock offset, and enter Q1 immediately!
          botTransitioningRoomIdRef.current = null
          setIsSpawningBot(false)
          setServerClockOffsetMs(0)
          lastAdvanceAttemptRef.current = 0
          const nextLoaded = {
            gameId: botGame.id,
            items: preloadedQuestions,
            settled: true,
          }
          loadedQuestionsRef.current = nextLoaded
          setLoadedQuestions(nextLoaded)
          setQuestionLoadError(null)
          setLobbyError(null)
          gameRef.current = botGame
          setGame(botGame)
          setOpponent(STUDY_BOT_SCIENCE_OPPONENT)
          setOptimisticChoice(null)
          setPeerBroadcastAnswer(null)
          setConfirmForfeit(false)
          setSearchStartedAtMs(null)
          setClockNowMs(Date.now())
          prevStatusRef.current = 'playing'
          const { myStake } = getSciencePlayerEconomy(botGame, profile.id)
          onNotifyRef.current(tRef.current.botMatchedToast(myStake), 'success')
          await onSyncCreditsRef.current()
        } catch (err) {
          botTransitioningRoomIdRef.current = null
          if (!isMountedRef.current) return
          setIsSpawningBot(false)
          const rawMsg = err instanceof Error ? err.message : String(err ?? '')
          if (rawMsg === 'BOT_MATCH_ABORTED') {
            return
          }
          const msg = mapLocalizedError(err)
          gameRef.current = null
          setGame(null)
          setSearchStartedAtMs(null)
          prevStatusRef.current = null
          setLobbyError(msg)
          onNotifyRef.current(msg, 'error')
          await onSyncCreditsRef.current()
        }
      })()
    }, 250)

    return () => {
      timerStopped = true
      window.clearInterval(intervalId)
    }
  }, [
    gameId,
    gameStatus,
    searchStartedAtMs,
    profile.id,
    applyIncomingGameState,
    mapLocalizedError,
    syncServerClockOffset,
  ])

  const botCountdownSec = useMemo(() => {
    if (!gameId || gameStatus !== 'waiting' || !searchStartedAtMs) {
      return SCIENCE_BOT_FALLBACK_SECONDS
    }
    const elapsedSec = (clockNowMs - searchStartedAtMs) / 1000
    return Math.max(
      0,
      Math.min(
        SCIENCE_BOT_FALLBACK_SECONDS,
        Math.ceil(SCIENCE_BOT_FALLBACK_SECONDS - elapsedSec),
      ),
    )
  }, [gameId, gameStatus, searchStartedAtMs, clockNowMs])

  // Load opponent profile
  const opponentId = useMemo(() => {
    if (!game) return null
    if (game.player_a_id === profile.id) return game.player_b_id
    if (game.player_b_id === profile.id) return game.player_a_id
    return null
  }, [game, profile.id])

  useEffect(() => {
    if (!opponentId) return
    let active = true
    if (opponentId === STUDY_BOT_SCIENCE_ID) {
      Promise.resolve(STUDY_BOT_SCIENCE_OPPONENT).then((bot) => {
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

  // Real-time room connection: Broadcast + Postgres Changes + Auto-Reconnect + 1s Fallback Polling
  // Keep channel open continuously across waiting -> playing transition (no WebSocket teardown on match start!)
  useEffect(() => {
    if (!gameId || !isScienceRoomActive) {
      roomConnRef.current = null
      return
    }

    const conn = connectScienceGameRoom(gameId, {
      onGameUpdate: (updated) => {
        applyIncomingGameState(updated)
      },
      onPeerAnswered: (payload) => {
        if (payload.playerId !== profile.id) {
          setPeerBroadcastAnswer({ ...payload, gameId })
        }
      },
      onConnectionChange: (nextState) => {
        setConnectionState(nextState)
      },
    })
    roomConnRef.current = conn

    // If Player 2 just matched an existing waiting room, broadcast the 'playing' state immediately to Player 1
    if (
      pendingMatchStartBroadcastRef.current &&
      pendingMatchStartBroadcastRef.current.id === gameId
    ) {
      conn.broadcastGameState(pendingMatchStartBroadcastRef.current)
      pendingMatchStartBroadcastRef.current = null
    }

    return () => {
      roomConnRef.current = null
      conn.unsubscribe()
    }
  }, [gameId, isScienceRoomActive, profile.id, applyIncomingGameState])

  // Questions readiness check: ALL 10 questions MUST be loaded before countdown begins!
  const questions = useMemo(
    () => (game && loadedQuestions.gameId === game.id ? loadedQuestions.items : []),
    [game, loadedQuestions],
  )
  const currentQuestion =
    game && game.status === 'playing'
      ? questions[game.current_question_index] ?? null
      : null
  const expectedQuestionCount = game?.question_ids.length ?? 0
  const areQuestionsReady =
    game !== null &&
    game.status === 'playing' &&
    expectedQuestionCount > 0 &&
    loadedQuestions.gameId === game.id &&
    Boolean(currentQuestion) &&
    (questions.length >= expectedQuestionCount || loadedQuestions.settled)

  // Per-difficulty question timer (Easy 10s / Medium 20s / Hard 30s / Special 20s)
  // scaled on player's OWN side by active membership tier (Plus 1.15x -> 11.5s/23s/34.5s, Pro 1.30x -> 13s/26s/39s)
  const selectedDifficultyCfg = useMemo(
    () => getScienceDifficultyConfig(selectedDifficulty),
    [selectedDifficulty],
  )
  const currentQIndex = game?.current_question_index ?? 0
  const questionStartedAt = game?.question_started_at ?? null
  const roundCompletedAt = game?.round_completed_at ?? null
  const baseQuestionTimeoutSeconds =
    game?.question_timeout_seconds ?? selectedDifficultyCfg.timeoutSeconds
  const myEffectiveTimeoutSeconds = getEffectiveGameTimeoutSeconds(
    baseQuestionTimeoutSeconds,
    myMembershipTier,
  )
  const isBotMatch = isScienceBotGameId(gameId)
  // Client-side StudyBot games always stamp question_started_at with local Date.now(),
  // so never apply Supabase server clock offset to Bot countdowns!
  const effectiveClockOffsetMs = isBotMatch ? 0 : serverClockOffsetMs

  useEffect(() => {
    // STRICT GUARD: Do NOT tick down or auto-advance if the questions are not loaded yet!
    if (
      !gameId ||
      gameStatus !== 'playing' ||
      !questionStartedAt ||
      !areQuestionsReady
    ) {
      return
    }

    const startMs = Date.parse(questionStartedAt)
    if (Number.isNaN(startMs)) return

    const intervalId = window.setInterval(() => {
      const now = Date.now()
      const syncedNow = now - effectiveClockOffsetMs
      setClockNowMs(now)

      const latest = gameRef.current
      if (
        !latest ||
        latest.id !== gameId ||
        latest.status !== 'playing' ||
        latest.current_question_index !== currentQIndex
      ) {
        return
      }

      const elapsedSec = (syncedNow - startMs) / 1000
      const completedMs = latest.round_completed_at
        ? Date.parse(latest.round_completed_at)
        : NaN
      const bothAnsweredReady =
        !Number.isNaN(completedMs) && syncedNow - completedMs >= 1800
      const timedOutReady = elapsedSec >= myEffectiveTimeoutSeconds + 0.35

      if (bothAnsweredReady || timedOutReady) {
        if (now - lastAdvanceAttemptRef.current >= 1200) {
          lastAdvanceAttemptRef.current = now
          void advanceScienceQuestion(gameId, currentQIndex, profile.id)
            .then((advanced) => {
              if (!isScienceBotGameId(advanced.id)) {
                syncServerClockOffset(advanced.updated_at)
              }
              applyIncomingGameState(advanced)
              roomConnRef.current?.broadcastGameState(advanced)
            })
            .catch(() => {
              // ignore benign race if opponent advanced first
            })
        }
      }
    }, 100)

    return () => window.clearInterval(intervalId)
  }, [
    gameId,
    gameStatus,
    currentQIndex,
    questionStartedAt,
    roundCompletedAt,
    myEffectiveTimeoutSeconds,
    areQuestionsReady,
    effectiveClockOffsetMs,
    profile.id,
    applyIncomingGameState,
    syncServerClockOffset,
  ])

  const remainingSeconds = useMemo(() => {
    // Freeze displayed timer at full duration while questions are still preloading
    if (
      !gameId ||
      gameStatus !== 'playing' ||
      !questionStartedAt ||
      !areQuestionsReady
    ) {
      return myEffectiveTimeoutSeconds
    }
    const startMs = Date.parse(questionStartedAt)
    if (Number.isNaN(startMs)) return myEffectiveTimeoutSeconds
    const syncedNow = clockNowMs - effectiveClockOffsetMs
    const elapsedSec = (syncedNow - startMs) / 1000
    return computeRemainingTimerSeconds(elapsedSec, myEffectiveTimeoutSeconds)
  }, [
    gameId,
    gameStatus,
    questionStartedAt,
    myEffectiveTimeoutSeconds,
    areQuestionsReady,
    clockNowMs,
    effectiveClockOffsetMs,
  ])

  const remainingTimerText = formatTimerSecondsText(
    remainingSeconds,
    myEffectiveTimeoutSeconds,
  )

  const mySelectedStake = selectedDifficultyCfg.stake * selectedMultiplier
  const mySelectedPayout = selectedDifficultyCfg.payout * selectedMultiplier
  const canAfford = profile.credits >= mySelectedStake

  const handleFindMatch = async () => {
    if (!canAfford || isMatchingAction) return
    searchGenerationRef.current += 1
    botTransitioningRoomIdRef.current = null
    setIsSpawningBot(false)
    setIsMatchingAction(true)
    setLobbyError(null)
    setQuestionLoadError(null)
    try {
      const matchedOrWaiting = await findOrCreateScienceMatch(
        profile.id,
        selectedSubject,
        selectedDifficulty,
        selectedMultiplier,
      )
      if (!isScienceBotGameId(matchedOrWaiting.id)) {
        syncServerClockOffset(matchedOrWaiting.updated_at)
      }

      if (matchedOrWaiting.status === 'playing') {
        // Queue instant Realtime Broadcast so Player 1 jumps into the arena immediately
        pendingMatchStartBroadcastRef.current = matchedOrWaiting
        // Preload all 10 questions before rendering Q1 countdown
        if (matchedOrWaiting.question_ids.length > 0) {
          const preloaded = await fetchScienceQuestionsByIds(
            matchedOrWaiting.question_ids,
            { throwOnError: true },
          ).catch((loadErr) => {
            setQuestionLoadError(
              loadErr instanceof Error
                ? loadErr.message
                : String(loadErr ?? 'Failed to load questions'),
            )
            return []
          })
          if (preloaded.length > 0) {
            const nextLoaded = {
              gameId: matchedOrWaiting.id,
              items: preloaded,
              settled: preloaded.length >= matchedOrWaiting.question_ids.length,
            }
            loadedQuestionsRef.current = nextLoaded
            setLoadedQuestions(nextLoaded)
          }
        }
      }

      gameRef.current = matchedOrWaiting
      setGame(matchedOrWaiting)
      setConfirmForfeit(false)
      setOptimisticChoice(null)
      setPeerBroadcastAnswer(null)
      lastAdvanceAttemptRef.current = 0
      const now = Date.now()
      setClockNowMs(now)
      setSearchStartedAtMs(matchedOrWaiting.status === 'waiting' ? now : null)
      botSpawnTriggeredForIdRef.current = null
      prevStatusRef.current = matchedOrWaiting.status
      if (matchedOrWaiting.status === 'playing') {
        const { myStake } = getSciencePlayerEconomy(
          matchedOrWaiting,
          profile.id,
        )
        onNotify(t.sciToastMatched(myStake), 'success')
        await onSyncCredits()
      }
    } catch (err) {
      const msg = mapLocalizedError(err)
      setLobbyError(msg)
      onNotify(msg, 'error')
      await onSyncCredits()
    } finally {
      setIsMatchingAction(false)
    }
  }

  const handleCancelSearch = async () => {
    if (!game || game.status !== 'waiting' || isCancelling || isSpawningBot) {
      return
    }
    searchGenerationRef.current += 1
    botTransitioningRoomIdRef.current = null
    setIsCancelling(true)
    try {
      await cancelScienceMatchmaking(game.id)
      gameRef.current = null
      setGame(null)
      setSearchStartedAtMs(null)
      botSpawnTriggeredForIdRef.current = null
      prevStatusRef.current = null
      onNotify(t.sciToastSearchCancelled, 'info')
    } catch (err) {
      onNotify(mapLocalizedError(err), 'error')
    } finally {
      setIsCancelling(false)
    }
  }

  const handleSelectOption = async (choiceIndex: number) => {
    const active = gameRef.current
    if (
      !active ||
      active.status !== 'playing' ||
      !currentQuestion ||
      !areQuestionsReady ||
      isSubmittingAnswer
    ) {
      return
    }
    const qIndex = active.current_question_index
    const isPlayerA = active.player_a_id === profile.id
    const myAnswers = isPlayerA ? active.player_a_answers : active.player_b_answers
    if (myAnswers.some((a) => a.q_index === qIndex)) return

    const isCorrect = choiceIndex === currentQuestion.correct_index
    const startedMs = Date.parse(active.question_started_at ?? '') || Date.now()
    const syncedNow = Date.now() - (isScienceBotGameId(active.id) ? 0 : serverClockOffsetMs)
    const elapsedMs = Math.min(
      Math.round(myEffectiveTimeoutSeconds * 1000),
      Math.max(150, Math.round(syncedNow - startedMs)),
    )
    const baseMyScore = isPlayerA ? active.player_a_score : active.player_b_score
    const baseMyTotalMs = isPlayerA
      ? active.player_a_total_ms
      : active.player_b_total_ms
    const nextScore = baseMyScore + (isCorrect ? 1 : 0)
    const nextTotalMs = baseMyTotalMs + elapsedMs

    // 1. Optimistic local feedback + instant sub-second Realtime Broadcast of score & answer status
    setOptimisticChoice({ gameId: active.id, qIndex, choiceIndex, isCorrect })
    roomConnRef.current?.broadcastAnswered({
      playerId: profile.id,
      qIndex,
      isCorrect,
      nextScore,
      nextTotalMs,
    })

    // 2. Authoritative persistence via Supabase RPC + Broadcast full updated state
    setIsSubmittingAnswer(true)
    try {
      const updated = await submitScienceAnswer(active.id, qIndex, choiceIndex)
      if (!isScienceBotGameId(updated.id)) {
        syncServerClockOffset(updated.updated_at)
      }
      applyIncomingGameState(updated)
      roomConnRef.current?.broadcastGameState(updated)
    } catch (err) {
      setOptimisticChoice(null)
      onNotify(mapLocalizedError(err), 'error')
    } finally {
      setIsSubmittingAnswer(false)
    }
  }

  const handleConfirmForfeit = async () => {
    if (!game || game.status !== 'playing' || isForfeiting) return
    setIsForfeiting(true)
    try {
      const updated = await forfeitScienceGame(game.id)
      applyIncomingGameState(updated)
      roomConnRef.current?.broadcastGameState(updated)
    } catch (err) {
      onNotify(mapLocalizedError(err), 'error')
    } finally {
      setIsForfeiting(false)
    }
  }

  const handlePlayAgain = () => {
    searchGenerationRef.current += 1
    botTransitioningRoomIdRef.current = null
    botSpawnTriggeredForIdRef.current = null
    lastAdvanceAttemptRef.current = 0
    setIsSpawningBot(false)
    setServerClockOffsetMs(0)
    resetLocalScienceBotSession()
    gameRef.current = null
    setGame(null)
    const emptyLoaded = { gameId: '', items: [], settled: false }
    loadedQuestionsRef.current = emptyLoaded
    setLoadedQuestions(emptyLoaded)
    setOpponent(null)
    setOptimisticChoice(null)
    setPeerBroadcastAnswer(null)
    setConfirmForfeit(false)
    prevStatusRef.current = null
    void onSyncCredits()
  }

  // Derived match state (combining authoritative DB state + instant Broadcast optimistic score/status)
  const isPlayerA = game ? game.player_a_id === profile.id : true
  const myAnswers = useMemo(
    () => (game ? (isPlayerA ? game.player_a_answers : game.player_b_answers) : []),
    [game, isPlayerA],
  )
  const oppAnswers = useMemo(
    () => (game ? (isPlayerA ? game.player_b_answers : game.player_a_answers) : []),
    [game, isPlayerA],
  )
  const mySavedCurrentAnswer = useMemo(() => {
    if (!game) return null
    return myAnswers.find((a) => a.q_index === game.current_question_index) ?? null
  }, [game, myAnswers])

  const myCurrentAnswer = useMemo(() => {
    if (!game) return null
    if (mySavedCurrentAnswer) return mySavedCurrentAnswer
    if (
      optimisticChoice &&
      optimisticChoice.gameId === game.id &&
      optimisticChoice.qIndex === game.current_question_index
    ) {
      return {
        q_index: game.current_question_index,
        choice_index: optimisticChoice.choiceIndex,
        is_correct: optimisticChoice.isCorrect,
        elapsed_ms: 0,
      }
    }
    return null
  }, [game, mySavedCurrentAnswer, optimisticChoice])

  const oppCurrentAnswer = useMemo(() => {
    if (!game) return null
    return oppAnswers.find((a) => a.q_index === game.current_question_index) ?? null
  }, [game, oppAnswers])

  const activePeerBroadcast =
    game &&
    peerBroadcastAnswer &&
    peerBroadcastAnswer.gameId === game.id &&
    peerBroadcastAnswer.qIndex === game.current_question_index
      ? peerBroadcastAnswer
      : null

  const baseMyScore = game ? (isPlayerA ? game.player_a_score : game.player_b_score) : 0
  const baseOppScore = game ? (isPlayerA ? game.player_b_score : game.player_a_score) : 0
  const myScore =
    !mySavedCurrentAnswer &&
    optimisticChoice &&
    game &&
    optimisticChoice.gameId === game.id &&
    optimisticChoice.qIndex === game.current_question_index &&
    optimisticChoice.isCorrect
      ? baseMyScore + 1
      : baseMyScore
  const oppScore =
    !oppCurrentAnswer && activePeerBroadcast
      ? Math.max(baseOppScore, activePeerBroadcast.nextScore)
      : baseOppScore

  const myTotalMs = game
    ? isPlayerA
      ? game.player_a_total_ms
      : game.player_b_total_ms
    : 0
  const baseOppTotalMs = game
    ? isPlayerA
      ? game.player_b_total_ms
      : game.player_a_total_ms
    : 0
  const oppTotalMs =
    !oppCurrentAnswer && activePeerBroadcast
      ? Math.max(baseOppTotalMs, activePeerBroadcast.nextTotalMs)
      : baseOppTotalMs

  const oppAnsweredCurrent = Boolean(oppCurrentAnswer || activePeerBroadcast)

  const bothAnsweredCurrent = Boolean(
    game?.round_completed_at || (myCurrentAnswer && oppAnsweredCurrent),
  )

  const activeSubjectMeta =
    SCIENCE_SUBJECT_OPTIONS.find(
      (s) => s.id === (game?.subject ?? selectedSubject),
    ) ?? SCIENCE_SUBJECT_OPTIONS[0]
  const activeDifficultyMeta =
    SCIENCE_DIFFICULTY_OPTIONS.find(
      (d) => d.id === (game?.difficulty ?? selectedDifficulty),
    ) ?? SCIENCE_DIFFICULTY_OPTIONS[0]

  const activeOpponent =
    opponentId && opponent && opponent.id === opponentId ? opponent : null
  const opponentBrief: XoPlayerBrief = activeOpponent ?? {
    id: opponentId ?? 'opponent',
    display_name: t.xoOpponentFallback,
    avatar_url: null,
    friend_code: null,
  }

  const timerPct = Math.max(
    0,
    Math.min(100, (remainingSeconds / myEffectiveTimeoutSeconds) * 100),
  )

  const matchEconomy = useMemo(
    () => (game ? getSciencePlayerEconomy(game, profile.id) : null),
    [game, profile.id],
  )

  const finishedSummary = useMemo(() => {
    if (!game || game.status !== 'finished' || !matchEconomy) return null
    if (game.end_reason === 'draw' || !game.winner_id) {
      return {
        tone: 'draw' as const,
        title: t.sciResultDrawTitle(matchEconomy.myStake),
        creditText: t.xoCreditRefundTag(matchEconomy.myStake),
      }
    }
    const iWon = game.winner_id === profile.id
    const tiedScore = game.player_a_score === game.player_b_score
    if (iWon) {
      const title =
        game.end_reason === 'forfeit'
          ? t.sciResultWinForfeitTitle
          : tiedScore
            ? t.sciResultWinSpeedTitle
            : t.sciResultWinScoreTitle
      return {
        tone: 'win' as const,
        title,
        creditText: t.xoCreditRewardTag(matchEconomy.myPayout),
      }
    }
    const title =
      game.end_reason === 'forfeit'
        ? t.sciResultLoseForfeitTitle
        : tiedScore
          ? t.sciResultLoseSpeedTitle
          : t.sciResultLoseScoreTitle
    return {
      tone: 'lose' as const,
      title,
      creditText: t.xoCreditLostTag(matchEconomy.myStake),
    }
  }, [game, matchEconomy, profile.id, t])

  if (isLoadingActive) {
    return (
      <div
        className={`${surfaceClass} flex items-center justify-center gap-2.5 rounded-2xl px-6 py-14 text-sm text-[#4b5258] dark:text-neutral-300`}
      >
        <Loader2 className="h-4 w-4 animate-spin text-[#2e483b] dark:text-[#7ccba4]" />
        <span>{t.xoStartingSearch}</span>
      </div>
    )
  }

  // ========================== LOBBY VIEW ==========================
  if (!game || game.status === 'cancelled') {
    return (
      <div id="science-battle-lobby" className="space-y-5">
        <div className={`${surfaceClass} rounded-2xl p-5 sm:p-6`}>
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="flex items-center gap-2 text-base font-semibold text-[#1e2326] dark:text-neutral-100">
                <Atom className="h-4.5 w-4.5 text-indigo-600 dark:text-indigo-400" />
                <span>{t.sciLobbyTitle}</span>
              </h2>
              <p className="mt-1 text-xs text-[#4b5258] dark:text-neutral-300">
                {t.sciLobbySubtitle}
              </p>
            </div>
            <span
              id="science-selected-tier-summary"
              className="inline-flex items-center gap-1.5 rounded-full border border-amber-300/75 bg-amber-50/90 px-3 py-1 text-[11px] font-semibold text-amber-900 dark:border-amber-400/30 dark:bg-amber-500/15 dark:text-amber-200 tabular-nums"
            >
              <Coins className="h-3.5 w-3.5 shrink-0" />
              <span>
                {t.sciEntrySummary(
                  selectedMultiplier,
                  mySelectedStake,
                  mySelectedPayout,
                  selectedDifficultyCfg.timeoutSeconds,
                  selectedDifficultyCfg.optionCount,
                )}
              </span>
            </span>
          </div>

          {/* 1. Subject Picker (Physics / Chemistry / Biology) */}
          <div className="mt-5">
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-[#4b5258] dark:text-neutral-300">
              {t.sciChooseSubjectLabel}
            </p>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              {SCIENCE_SUBJECT_OPTIONS.map((subj) => {
                const isSelected = selectedSubject === subj.id
                return (
                  <button
                    key={subj.id}
                    id={`science-subject-${subj.id}`}
                    type="button"
                    onClick={() => setSelectedSubject(subj.id)}
                    className={`flex items-start gap-3 rounded-2xl border p-3.5 text-left transition cursor-pointer ${
                      isSelected
                        ? 'border-[#2e483b] bg-[#2e483b]/12 ring-2 ring-[#2e483b]/25 dark:border-[#68b58f] dark:bg-[#4d9a76]/20 dark:ring-[#68b58f]/30'
                        : 'border-[#2f3437]/12 bg-white/65 hover:border-[#2e483b]/40 hover:bg-white/85 dark:border-white/12 dark:bg-white/[0.04] dark:hover:border-white/25 dark:hover:bg-white/[0.08]'
                    }`}
                  >
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/80 text-xl shadow-2xs dark:bg-white/10">
                      {subj.emoji}
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-[#1e2326] dark:text-neutral-100">
                        {lang === 'en' ? subj.labelEn : subj.labelTh}
                      </p>
                      <p className="mt-0.5 text-[11px] leading-snug text-[#52565c] dark:text-neutral-400">
                        {lang === 'en' ? subj.descEn : subj.descTh}
                      </p>
                    </div>
                  </button>
                )
              })}
            </div>
          </div>

          {/* 2. Difficulty Picker (Easy 5->10 10s 3-opt | Medium 10->15 20s 4-opt | Hard 15->30 30s 5-opt | Special 10->20 20s) */}
          <div className="mt-5">
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-[#4b5258] dark:text-neutral-300">
              {t.sciChooseDifficultyLabel}
            </p>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
              {SCIENCE_DIFFICULTY_OPTIONS.map((diff) => {
                const isSelected = selectedDifficulty === diff.id
                const isSpecial = diff.id === 'special'
                const effectiveStake = diff.stake * selectedMultiplier
                const effectivePayout = diff.payout * selectedMultiplier
                const affordable = profile.credits >= effectiveStake
                return (
                  <button
                    key={diff.id}
                    id={`science-difficulty-${diff.id}`}
                    type="button"
                    onClick={() => setSelectedDifficulty(diff.id)}
                    className={`flex flex-col items-start rounded-2xl border p-3.5 text-left transition cursor-pointer ${
                      isSelected
                        ? isSpecial
                          ? 'border-amber-500 bg-amber-500/14 ring-2 ring-amber-500/30 dark:border-amber-400 dark:bg-amber-400/18 dark:ring-amber-400/30'
                          : 'border-[#2e483b] bg-[#2e483b]/12 ring-2 ring-[#2e483b]/25 dark:border-[#68b58f] dark:bg-[#4d9a76]/20 dark:ring-[#68b58f]/30'
                        : isSpecial
                          ? 'border-amber-400/45 bg-amber-50/60 hover:border-amber-500/70 hover:bg-amber-50/85 dark:border-amber-400/25 dark:bg-amber-500/[0.06] dark:hover:border-amber-400/45 dark:hover:bg-amber-500/[0.12]'
                          : 'border-[#2f3437]/12 bg-white/65 hover:border-[#2e483b]/40 hover:bg-white/85 dark:border-white/12 dark:bg-white/[0.04] dark:hover:border-white/25 dark:hover:bg-white/[0.08]'
                    } ${!affordable ? 'opacity-70' : ''}`}
                  >
                    <div className="flex w-full items-center justify-between gap-1.5">
                      <span className="inline-flex items-center gap-1.5 text-sm font-bold text-[#1e2326] dark:text-neutral-100">
                        <span aria-hidden="true">{diff.emoji}</span>
                        <span>{lang === 'en' ? diff.labelEn : diff.labelTh}</span>
                      </span>
                      {!affordable ? (
                        <span className="rounded-full bg-red-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-red-700 dark:bg-red-500/20 dark:text-red-300">
                          {t.xoInsufficientBadge}
                        </span>
                      ) : (
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                            isSpecial
                              ? 'bg-amber-500/20 text-amber-900 dark:bg-amber-400/20 dark:text-amber-200'
                              : 'bg-[#2f3437]/8 text-[#4b5258] dark:bg-white/10 dark:text-neutral-300'
                          }`}
                        >
                          {lang === 'en' ? diff.badgeEn : diff.badgeTh}
                        </span>
                      )}
                    </div>

                    <div className="mt-2.5 w-full space-y-1 border-t border-[#2f3437]/8 pt-2 text-xs dark:border-white/10 tabular-nums">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[#4b5258] dark:text-neutral-300">
                          🪙 {t.xoEntryCostLabel(effectiveStake)}
                        </span>
                        <span className="font-semibold text-emerald-700 dark:text-emerald-300">
                          🏆 {t.xoWinRewardLabel(effectivePayout)}
                        </span>
                      </div>
                      <p className="text-[11px] font-medium text-[#52565c] dark:text-neutral-400">
                        {t.sciDifficultyMetaLine(diff.timeoutSeconds, diff.optionCount)}
                      </p>
                    </div>
                  </button>
                )
              })}
            </div>
          </div>

          {/* 3. Independent Credit Multiplier Picker (1x / 2x / 3x — Does NOT restrict matchmaking!) */}
          <div className="mt-5">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-1.5">
              <p className="text-xs font-semibold uppercase tracking-wide text-[#4b5258] dark:text-neutral-300">
                {t.sciChooseMultiplierLabel}
              </p>
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/12 px-2.5 py-0.5 text-[10px] font-semibold text-emerald-800 dark:bg-emerald-400/18 dark:text-emerald-200">
                <Sparkles className="h-3 w-3 shrink-0" />
                <span>1x ↔ 2x ↔ 3x</span>
              </span>
            </div>
            <p className="mb-2.5 text-[11px] leading-relaxed text-[#52565c] dark:text-neutral-400">
              {t.sciMultiplierCrossMatchHint}
            </p>
            <div className="grid grid-cols-3 gap-2.5">
              {SCIENCE_MULTIPLIER_OPTIONS.map((mult) => {
                const isSelected = selectedMultiplier === mult.value
                const multStake = selectedDifficultyCfg.stake * mult.value
                const multPayout = selectedDifficultyCfg.payout * mult.value
                const affordable = profile.credits >= multStake
                return (
                  <button
                    key={mult.value}
                    id={`science-multiplier-${mult.value}x`}
                    type="button"
                    onClick={() => setSelectedMultiplier(mult.value)}
                    className={`flex flex-col items-start rounded-2xl border p-3 text-left transition cursor-pointer ${
                      isSelected
                        ? 'border-indigo-600 bg-indigo-500/12 ring-2 ring-indigo-500/25 dark:border-indigo-400 dark:bg-indigo-400/18 dark:ring-indigo-400/30'
                        : 'border-[#2f3437]/12 bg-white/65 hover:border-indigo-500/45 hover:bg-white/85 dark:border-white/12 dark:bg-white/[0.04] dark:hover:border-white/25 dark:hover:bg-white/[0.08]'
                    } ${!affordable ? 'opacity-70' : ''}`}
                  >
                    <div className="flex w-full items-center justify-between gap-1">
                      <span className="text-base font-extrabold text-[#1e2326] dark:text-neutral-100 tabular-nums">
                        {lang === 'en' ? mult.labelEn : mult.labelTh}
                      </span>
                      {!affordable ? (
                        <span className="rounded-full bg-red-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-red-700 dark:bg-red-500/20 dark:text-red-300">
                          {t.xoInsufficientBadge}
                        </span>
                      ) : (
                        <span className="rounded-full bg-[#2f3437]/8 px-2 py-0.5 text-[10px] font-semibold text-[#4b5258] dark:bg-white/10 dark:text-neutral-300">
                          {lang === 'en' ? mult.badgeEn : mult.badgeTh}
                        </span>
                      )}
                    </div>
                    <div className="mt-2 w-full space-y-0.5 text-[11px] tabular-nums">
                      <p className="text-[#4b5258] dark:text-neutral-300">
                        🪙 {t.xoEntryCostLabel(multStake)}
                      </p>
                      <p className="font-semibold text-emerald-700 dark:text-emerald-300">
                        🏆 {t.xoWinRewardLabel(multPayout)}
                      </p>
                    </div>
                  </button>
                )
              })}
            </div>
          </div>

          {/* Insufficient Credits Warning */}
          {!canAfford && (
            <div
              id="science-insufficient-warning"
              role="alert"
              className="mt-4 flex items-center gap-2.5 rounded-xl border border-red-300/80 bg-red-50/90 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:border-red-500/35 dark:bg-red-500/15 dark:text-red-200"
            >
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>
                {t.xoInsufficientWarning(mySelectedStake, profile.credits)}
              </span>
            </div>
          )}

          {/* Real Supabase / Matchmaking Error Diagnostic Banner */}
          {lobbyError && (
            <div
              id="science-error-banner"
              role="alert"
              className="mt-4 flex items-start justify-between gap-2.5 rounded-xl border border-red-300/80 bg-red-50/90 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:border-red-500/35 dark:bg-red-500/15 dark:text-red-200"
            >
              <div className="flex items-start gap-2 break-words">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <span className="leading-relaxed">{lobbyError}</span>
              </div>
              <button
                type="button"
                aria-label={t.close}
                onClick={() => setLobbyError(null)}
                className="shrink-0 rounded-lg p-1 text-red-700/80 transition hover:bg-red-200/50 dark:text-red-200/80 dark:hover:bg-red-500/25 cursor-pointer"
              >
                <XIcon className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {/* Find Science Match CTA */}
          <div className="mt-5 flex flex-col items-stretch justify-between gap-3 border-t border-[#2f3437]/8 pt-4 dark:border-white/10 sm:flex-row sm:items-center">
            <div className="text-xs text-[#4b5258] dark:text-neutral-300 tabular-nums">
              <span className="font-semibold text-[#1e2326] dark:text-neutral-100">
                {activeSubjectMeta.emoji}{' '}
                {lang === 'en'
                  ? activeSubjectMeta.labelEn
                  : activeSubjectMeta.labelTh}{' '}
                •{' '}
                {lang === 'en'
                  ? activeDifficultyMeta.labelEn
                  : activeDifficultyMeta.labelTh}{' '}
                • {selectedMultiplier}x
              </span>{' '}
              — {t.xoEntryCostLabel(mySelectedStake)} →{' '}
              <span className="font-semibold text-emerald-700 dark:text-emerald-300">
                {t.xoWinRewardLabel(mySelectedPayout)}
              </span>{' '}
              ({t.sciDifficultyMetaLine(
                selectedDifficultyCfg.timeoutSeconds,
                selectedDifficultyCfg.optionCount,
              )})
            </div>

            <button
              id="science-find-match-btn"
              type="button"
              disabled={!canAfford || isMatchingAction}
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
                  <span>{t.sciFindMatchBtn}</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Science Battle Rules Card */}
        <div className={`${surfaceClass} rounded-2xl p-4 sm:p-5`}>
          <h3 className="flex items-center gap-2 text-sm font-semibold text-[#1e2326] dark:text-neutral-100">
            <ShieldCheck className="h-4 w-4 text-[#2e483b] dark:text-[#7ccba4]" />
            <span>{t.sciRulesTitle}</span>
          </h3>
          <ul className="mt-2.5 grid gap-2 text-xs text-[#4b5258] dark:text-neutral-300 sm:grid-cols-2">
            {t.sciRulesList.map((rule) => (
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
    )
  }

  // ========================== SEARCHING VIEW ==========================
  const activeEconomy = matchEconomy ?? {
    myMultiplier: game.player1_multiplier,
    oppMultiplier: game.player2_multiplier,
    myStake: game.stake * game.player1_multiplier,
    myPayout: game.payout * game.player1_multiplier,
    oppStake: game.stake * game.player2_multiplier,
    oppPayout: game.payout * game.player2_multiplier,
  }

  if (game.status === 'waiting') {
    const subjName =
      lang === 'en' ? activeSubjectMeta.labelEn : activeSubjectMeta.labelTh
    const diffName =
      lang === 'en'
        ? activeDifficultyMeta.labelEn
        : activeDifficultyMeta.labelTh

    return (
      <div
        id="science-searching-card"
        className={`${surfaceClass} flex flex-col items-center rounded-2xl px-6 py-10 text-center sm:py-12`}
      >
        <div className="relative flex h-20 w-20 items-center justify-center">
          <span className="absolute inset-0 animate-ping rounded-full bg-indigo-500/20 dark:bg-emerald-400/25" />
          <span className="relative flex h-16 w-16 items-center justify-center rounded-2xl bg-[#2e483b] text-2xl text-white shadow-lg dark:bg-[#3f765b]">
            {activeSubjectMeta.emoji}
          </span>
        </div>

        <h2 className="mt-5 text-lg font-semibold text-[#1e2326] dark:text-neutral-100">
          {t.sciSearchingTitle}
        </h2>
        <p className="mt-1.5 max-w-md text-xs leading-relaxed text-[#4b5258] dark:text-neutral-300 sm:text-sm">
          {t.sciSearchingSub(
            subjName,
            diffName,
            activeEconomy.myMultiplier,
            activeEconomy.myStake,
          )}
        </p>

        <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
          <span className="rounded-full border border-[#2f3437]/12 bg-white/70 px-3 py-1 text-xs font-semibold text-[#1e2326] dark:border-white/15 dark:bg-white/[0.08] dark:text-neutral-100">
            {activeSubjectMeta.emoji} {subjName} • {activeDifficultyMeta.emoji}{' '}
            {diffName}
          </span>
          <span className="rounded-full border border-amber-300/70 bg-amber-50/90 px-3 py-1 text-xs font-semibold text-amber-900 dark:border-amber-400/30 dark:bg-amber-500/15 dark:text-amber-200 tabular-nums">
            {t.sciArenaMyPoolBadge(
              activeEconomy.myMultiplier,
              activeEconomy.myStake,
              activeEconomy.myPayout,
            )}{' '}
            •{' '}
            {t.sciDifficultyMetaLine(
              game.question_timeout_seconds,
              activeDifficultyMeta.optionCount,
            )}
          </span>
        </div>

        {/* 15-Second Auto-Bot Fallback Countdown */}
        <div
          id="science-bot-countdown"
          className="mt-4 w-full max-w-sm rounded-2xl border border-indigo-300/60 bg-indigo-50/80 px-4 py-3 text-left dark:border-indigo-400/30 dark:bg-indigo-500/12"
        >
          <div className="flex items-center justify-between gap-2 text-xs font-semibold text-indigo-900 dark:text-indigo-200">
            <span className="inline-flex items-center gap-1.5">
              {isSpawningBot ? (
                <Loader2 className="h-4 w-4 shrink-0 animate-spin text-indigo-600 dark:text-indigo-300" />
              ) : (
                <Bot className="h-4 w-4 shrink-0 text-indigo-600 dark:text-indigo-300" />
              )}
              <span>
                {isSpawningBot
                  ? t.botPreparingMatchLabel
                  : t.botMatchCountdownLabel(botCountdownSec)}
              </span>
            </span>
            {!isSpawningBot && (
              <span className="rounded-full bg-indigo-500/15 px-2 py-0.5 text-[11px] font-bold tabular-nums">
                {botCountdownSec}s
              </span>
            )}
          </div>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-indigo-900/10 dark:bg-white/12">
            <div
              className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-emerald-500 transition-all duration-300"
              style={{
                width: `${isSpawningBot ? 100 : Math.max(0, Math.min(100, (botCountdownSec / SCIENCE_BOT_FALLBACK_SECONDS) * 100))}%`,
              }}
            />
          </div>
          <p className="mt-1.5 text-[11px] text-indigo-800/80 dark:text-indigo-200/75">
            {t.botMatchCountdownSub}
          </p>
        </div>

        <button
          id="science-cancel-search-btn"
          type="button"
          disabled={isCancelling || isSpawningBot}
          onClick={() => void handleCancelSearch()}
          className="mt-6 inline-flex items-center gap-2 rounded-xl border border-red-300/80 bg-red-50/90 px-5 py-2.5 text-sm font-semibold text-red-700 transition hover:bg-red-100 disabled:cursor-not-allowed disabled:opacity-50 dark:border-red-500/35 dark:bg-red-500/15 dark:text-red-300 dark:hover:bg-red-500/25 cursor-pointer"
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
    )
  }

  // ===================== PLAYING / FINISHED VIEW =====================
  const totalQ = game.question_ids.length || SCIENCE_TOTAL_QUESTIONS

  return (
    <div
      id="science-arena-card"
      className={`${surfaceClass} space-y-5 rounded-2xl p-4 sm:p-6`}
    >
      {/* Top Arena Meta Row */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#2f3437]/8 pb-3.5 dark:border-white/10">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#2e483b]/20 bg-[#2e483b]/10 px-3 py-1 text-xs font-semibold text-[#1e2326] dark:border-[#68b58f]/30 dark:bg-[#4d9a76]/20 dark:text-neutral-100">
            <span>{activeSubjectMeta.emoji}</span>
            <span>
              {lang === 'en'
                ? activeSubjectMeta.labelEn
                : activeSubjectMeta.labelTh}
            </span>
            <span className="opacity-50">•</span>
            <span>
              {lang === 'en'
                ? activeDifficultyMeta.labelEn
                : activeDifficultyMeta.labelTh}
            </span>
          </span>

          <span
            id="science-arena-my-pool"
            className="inline-flex items-center gap-1 rounded-full border border-amber-300/75 bg-amber-50/90 px-2.5 py-1 text-[11px] font-semibold text-amber-900 dark:border-amber-400/30 dark:bg-amber-500/15 dark:text-amber-200 tabular-nums"
          >
            <span>
              {t.sciArenaMyPoolBadge(
                activeEconomy.myMultiplier,
                activeEconomy.myStake,
                activeEconomy.myPayout,
              )}
            </span>
          </span>

          {game.status === 'playing' && (
            <span
              id="science-rt-status"
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold ${
                connectionState === 'connected'
                  ? 'bg-emerald-500/15 text-emerald-700 dark:bg-emerald-400/20 dark:text-emerald-300'
                  : 'bg-amber-500/18 text-amber-800 dark:bg-amber-400/20 dark:text-amber-200'
              }`}
            >
              {connectionState === 'connected' ? (
                <Wifi className="h-3 w-3" />
              ) : (
                <WifiOff className="h-3 w-3 animate-pulse" />
              )}
              <span>
                {connectionState === 'connected'
                  ? t.rtStatusConnected
                  : connectionState === 'reconnecting'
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
                  id="science-confirm-forfeit-btn"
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
                id="science-forfeit-btn"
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

      {/* Live VS Scoreboard */}
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 sm:gap-4">
        {/* You */}
        <div className="flex items-center gap-2.5 rounded-2xl border border-[#2e483b]/25 bg-[#2e483b]/10 p-2.5 dark:border-[#68b58f]/30 dark:bg-[#4d9a76]/15 sm:p-3.5">
          <UserAvatar
            name={profile.display_name || profile.email}
            avatarUrl={profile.avatar_url}
            sizeClass="h-10 w-10 sm:h-11 sm:w-11"
            textClass="text-sm"
          />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <p className="truncate text-xs font-semibold text-[#1e2326] dark:text-neutral-100 sm:text-sm">
                {profile.display_name}
              </p>
              <span className="shrink-0 rounded-full bg-[#2e483b]/15 px-1.5 py-0.5 text-[10px] font-semibold text-[#2e483b] dark:bg-[#68b58f]/25 dark:text-[#98e2bc]">
                {t.xoYouTag}
              </span>
              <span
                id="science-my-multiplier-badge"
                className="shrink-0 rounded-full bg-indigo-500/15 px-1.5 py-0.5 text-[10px] font-bold text-indigo-800 dark:bg-indigo-400/20 dark:text-indigo-200 tabular-nums"
              >
                {activeEconomy.myMultiplier}x
              </span>
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs tabular-nums">
              <span
                id="science-my-score"
                className="font-bold text-[#2e483b] dark:text-[#86d1ab]"
              >
                {myScore}/{totalQ} {t.sciScoreUnit}
              </span>
              <span className="text-[11px] text-[#52565c] dark:text-neutral-400">
                ⏱ {t.sciTotalTimeLabel(formatSeconds(myTotalMs))}
              </span>
            </div>
            {game.status === 'playing' && (
              <span
                className={`mt-1 inline-block rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                  myCurrentAnswer
                    ? 'bg-emerald-500/18 text-emerald-700 dark:bg-emerald-400/20 dark:text-emerald-300'
                    : 'bg-black/[0.06] text-[#52565c] dark:bg-white/10 dark:text-neutral-300'
                }`}
              >
                {myCurrentAnswer ? t.sciAnsweredStatus : t.sciThinkingStatus}
              </span>
            )}
          </div>
        </div>

        {/* Center VS / Question Counter */}
        <div className="flex flex-col items-center gap-1 px-1">
          <span className="rounded-full bg-[#2f3437]/10 px-2.5 py-1 text-[11px] font-bold tracking-wider text-[#2f3437] dark:bg-white/12 dark:text-neutral-200">
            VS
          </span>
          {game.status === 'playing' && (
            <span
              id="science-q-counter"
              className="whitespace-nowrap text-[11px] font-semibold text-[#4b5258] dark:text-neutral-300 tabular-nums"
            >
              {t.sciQuestionProgress(game.current_question_index + 1, totalQ)}
            </span>
          )}
        </div>

        {/* Opponent */}
        <div className="flex flex-row-reverse items-center gap-2.5 rounded-2xl border border-amber-400/30 bg-amber-500/10 p-2.5 text-right dark:border-amber-400/25 dark:bg-amber-500/12 sm:p-3.5">
          {opponentId === STUDY_BOT_SCIENCE_ID ? (
            <span
              aria-hidden="true"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-indigo-400/40 bg-gradient-to-br from-indigo-500/25 to-emerald-500/20 text-lg shadow-xs sm:h-11 sm:w-11"
            >
              🤖
            </span>
          ) : (
            <UserAvatar
              name={opponentBrief.display_name}
              avatarUrl={opponentBrief.avatar_url}
              sizeClass="h-10 w-10 sm:h-11 sm:w-11"
              textClass="text-sm"
              fallbackClass="bg-amber-500/18 text-amber-800 dark:bg-amber-400/25 dark:text-amber-200"
            />
          )}
          <div className="min-w-0 flex-1">
            <div className="flex flex-row-reverse flex-wrap items-center gap-1.5">
              <p className="truncate text-xs font-semibold text-[#1e2326] dark:text-neutral-100 sm:text-sm">
                {opponentBrief.display_name}
              </p>
              {opponentId === STUDY_BOT_SCIENCE_ID && (
                <span
                  id="science-bot-badge"
                  className="shrink-0 rounded-full bg-indigo-500/18 px-1.5 py-0.5 text-[10px] font-bold text-indigo-800 dark:bg-indigo-400/25 dark:text-indigo-200"
                >
                  {t.botOpponentBadge}
                </span>
              )}
              <span
                id="science-opp-multiplier-badge"
                className="shrink-0 rounded-full bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-900 dark:bg-amber-400/25 dark:text-amber-200 tabular-nums"
              >
                {activeEconomy.oppMultiplier}x
              </span>
            </div>
            <div className="mt-1 flex flex-row-reverse flex-wrap items-center gap-2 text-xs tabular-nums">
              <span
                id="science-opp-score"
                className="font-bold text-amber-800 dark:text-amber-300"
              >
                {oppScore}/{totalQ} {t.sciScoreUnit}
              </span>
              <span className="text-[11px] text-[#52565c] dark:text-neutral-400">
                ⏱ {t.sciTotalTimeLabel(formatSeconds(oppTotalMs))}
              </span>
            </div>
            {game.status === 'playing' && (
              <span
                id="science-opp-round-status"
                className={`mt-1 inline-block rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                  oppAnsweredCurrent
                    ? 'bg-emerald-500/18 text-emerald-700 dark:bg-emerald-400/20 dark:text-emerald-300'
                    : 'bg-black/[0.06] text-[#52565c] dark:bg-white/10 dark:text-neutral-300'
                }`}
              >
                {oppAnsweredCurrent ? t.sciAnsweredStatus : t.sciThinkingStatus}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* 10-Question Progress Dots */}
      <div className="flex items-center justify-center gap-1.5">
        {Array.from({ length: totalQ }, (_, i) => {
          const ans = myAnswers.find((a) => a.q_index === i)
          const isCurrent =
            game.status === 'playing' && game.current_question_index === i
          return (
            <span
              key={i}
              className={`h-2 rounded-full transition-all ${
                isCurrent
                  ? 'w-6 bg-[#2e483b] dark:bg-[#7ccba4]'
                  : ans
                    ? ans.is_correct
                      ? 'w-2.5 bg-emerald-500'
                      : 'w-2.5 bg-rose-400'
                    : 'w-2 bg-[#2f3437]/15 dark:bg-white/15'
              }`}
            />
          )
        })}
      </div>

      {/* Finished Result Banner */}
      {game.status === 'finished' && finishedSummary ? (
        <div
          id="science-result-banner"
          className={`mx-auto flex max-w-lg flex-col items-center gap-3 rounded-2xl border p-5 text-center ${
            finishedSummary.tone === 'win'
              ? 'border-emerald-400/60 bg-emerald-50/90 text-emerald-950 dark:border-emerald-400/35 dark:bg-emerald-500/15 dark:text-emerald-100'
              : finishedSummary.tone === 'draw'
                ? 'border-sky-400/60 bg-sky-50/90 text-sky-950 dark:border-sky-400/35 dark:bg-sky-500/15 dark:text-sky-100'
                : 'border-rose-300/70 bg-rose-50/90 text-rose-950 dark:border-rose-400/35 dark:bg-rose-500/15 dark:text-rose-100'
          }`}
        >
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/75 text-2xl shadow-xs dark:bg-white/10">
            {finishedSummary.tone === 'win' ? (
              <Trophy className="h-6 w-6 text-amber-500" />
            ) : finishedSummary.tone === 'draw' ? (
              <Sparkles className="h-6 w-6 text-sky-500" />
            ) : (
              <Zap className="h-6 w-6 text-rose-500" />
            )}
          </span>

          <p className="text-base font-bold sm:text-lg">{finishedSummary.title}</p>

          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1 text-xs font-bold tabular-nums ${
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

          <p className="text-[11px] opacity-80">{t.sciTiebreakerNote}</p>

          <div className="mt-2 flex flex-wrap items-center justify-center gap-2.5">
            <button
              id="science-play-again-btn"
              type="button"
              onClick={handlePlayAgain}
              className="inline-flex items-center gap-2 rounded-xl bg-[#2e483b] px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#23382e] dark:bg-[#3f765b] dark:hover:bg-[#35664e] cursor-pointer"
            >
              <RotateCcw className="h-4 w-4" />
              <span>{t.xoPlayAgainBtn}</span>
            </button>
            <button
              type="button"
              onClick={onBackToPlanner}
              className="inline-flex items-center gap-2 rounded-xl border border-[#2f3437]/15 bg-white/80 px-4 py-2.5 text-sm font-medium text-[#1e2326] transition hover:bg-white dark:border-white/15 dark:bg-white/10 dark:text-neutral-100 dark:hover:bg-white/15 cursor-pointer"
            >
              <Home className="h-4 w-4" />
              <span>{t.xoBackToPlanner}</span>
            </button>
          </div>
        </div>
      ) : (
        /* Active Question Arena */
        <div className="space-y-4">
          {/* Per-Difficulty Countdown Bar (Easy 10s / Medium 20s / Hard 30s + Plus/Pro Bonus) */}
          {(() => {
            const urgentThreshold = Math.min(
              5,
              Math.max(3, Math.ceil(myEffectiveTimeoutSeconds * 0.28)),
            )
            const warnThreshold = Math.ceil(myEffectiveTimeoutSeconds * 0.5)
            const isUrgent = remainingSeconds <= urgentThreshold
            const isWarn = !isUrgent && remainingSeconds <= warnThreshold

            return (
              <div className="space-y-1.5 rounded-2xl border border-[#2f3437]/10 bg-white/60 p-3 dark:border-white/10 dark:bg-white/[0.05]">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-[#1e2326] dark:text-neutral-100">
                    {t.sciQuestionProgress(game.current_question_index + 1, totalQ)}
                  </span>
                  <div className="flex shrink-0 items-center gap-1.5">
                    {myMembershipTier !== 'free' && (
                      <span
                        id="science-membership-time-badge"
                        className="inline-flex items-center rounded-full bg-amber-500/18 px-2 py-0.5 text-[10px] font-bold text-amber-800 dark:bg-amber-400/20 dark:text-amber-200"
                      >
                        👑 {t.memberTimeBonusTag(MEMBERSHIP_PLANS[myMembershipTier].timeBonusPercent)}
                      </span>
                    )}
                    <span
                      id="science-question-timer"
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-bold tabular-nums ${
                        isUrgent
                          ? 'animate-pulse bg-red-500/18 text-red-700 dark:bg-red-500/25 dark:text-red-300'
                          : isWarn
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
                      isUrgent
                        ? 'bg-red-500'
                        : isWarn
                          ? 'bg-amber-500'
                          : 'bg-[#2e483b] dark:bg-[#4d9a76]'
                    }`}
                    style={{ width: `${timerPct}%` }}
                  />
                </div>
              </div>
            )
          })()}

          {/* Question Stem & Dynamic 3 / 4 / 5 Options — ONLY renders once all 10 questions are loaded */}
          {!areQuestionsReady || !currentQuestion ? (
            <div
              id="science-questions-loading"
              className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-[#2f3437]/10 bg-white/65 px-5 py-10 text-center text-sm text-[#4b5258] dark:border-white/10 dark:bg-white/[0.04] dark:text-neutral-300"
            >
              <div className="flex items-center gap-2 font-medium">
                <Loader2 className="h-4 w-4 animate-spin text-[#2e483b] dark:text-[#7ccba4]" />
                <span>{t.sciLoadingQuestions}</span>
              </div>
              {questionLoadError && (
                <p
                  id="science-question-load-error"
                  className="max-w-md rounded-xl border border-red-300/75 bg-red-50/90 px-3 py-2 text-xs font-medium text-red-700 break-words dark:border-red-500/35 dark:bg-red-500/15 dark:text-red-200"
                >
                  {questionLoadError}
                </p>
              )}
              <button
                id="science-retry-questions-btn"
                type="button"
                onClick={() => {
                  setQuestionLoadError(null)
                  setQuestionReloadNonce((n) => n + 1)
                  if (game?.id) {
                    void fetchScienceGameById(game.id).then((fresh) => {
                      if (fresh) applyIncomingGameState(fresh)
                    })
                  }
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#2f3437]/15 bg-white/80 px-3.5 py-1.5 text-xs font-semibold text-[#1e2326] transition hover:bg-white dark:border-white/15 dark:bg-white/10 dark:text-neutral-100 dark:hover:bg-white/15 cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>{t.sciRetryLoadQuestions}</span>
              </button>
            </div>
          ) : (
            <div className="space-y-3.5">
              <div className="rounded-2xl border border-[#2f3437]/10 bg-white/80 p-4 shadow-2xs dark:border-white/12 dark:bg-neutral-900/70 sm:p-5">
                <p
                  id="science-question-stem"
                  className="text-base font-semibold leading-relaxed text-[#1e2326] dark:text-neutral-100 sm:text-lg"
                >
                  {currentQuestion.question}
                </p>
              </div>

              <div
                id="science-options-grid"
                className={`grid grid-cols-1 gap-2.5 ${
                  currentQuestion.options.length <= 3
                    ? 'sm:grid-cols-1'
                    : 'sm:grid-cols-2'
                }`}
              >
                {currentQuestion.options.map((optText, idx) => {
                  const answered = Boolean(myCurrentAnswer)
                  const isMyChoice = myCurrentAnswer?.choice_index === idx
                  const isCorrectOption = currentQuestion.correct_index === idx
                  const revealCorrect = answered || remainingSeconds === 0
                  const optionLabel =
                    lang === 'en'
                      ? OPTION_LABELS_EN[idx] ?? String(idx + 1)
                      : OPTION_LABELS_TH[idx] ?? String(idx + 1)
                  const isOddLastItem =
                    currentQuestion.options.length > 3 &&
                    currentQuestion.options.length % 2 === 1 &&
                    idx === currentQuestion.options.length - 1

                  let optionStyle =
                    'border-[#2f3437]/15 bg-white/80 text-[#1e2326] hover:border-[#2e483b] hover:bg-white dark:border-white/14 dark:bg-neutral-800/80 dark:text-neutral-100 dark:hover:border-[#68b58f] dark:hover:bg-neutral-800 cursor-pointer'

                  if (revealCorrect) {
                    if (isCorrectOption) {
                      optionStyle =
                        'border-emerald-500 bg-emerald-50/95 text-emerald-950 ring-2 ring-emerald-500/25 dark:border-emerald-400 dark:bg-emerald-500/20 dark:text-emerald-100'
                    } else if (isMyChoice) {
                      optionStyle =
                        'border-rose-500 bg-rose-50/95 text-rose-950 ring-2 ring-rose-500/25 dark:border-rose-400 dark:bg-rose-500/20 dark:text-rose-100'
                    } else {
                      optionStyle =
                        'border-[#2f3437]/10 bg-white/45 text-[#52565c] opacity-65 dark:border-white/10 dark:bg-neutral-900/45 dark:text-neutral-400'
                    }
                  }

                  return (
                    <button
                      key={idx}
                      id={`science-option-${idx}`}
                      type="button"
                      disabled={answered || isSubmittingAnswer || remainingSeconds === 0}
                      onClick={() => void handleSelectOption(idx)}
                      className={`flex items-center gap-3 rounded-2xl border-2 px-4 py-3.5 text-left text-sm font-medium transition ${optionStyle} ${
                        isOddLastItem ? 'sm:col-span-2' : ''
                      }`}
                    >
                      <span
                        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-xs font-bold ${
                          revealCorrect && isCorrectOption
                            ? 'bg-emerald-600 text-white'
                            : revealCorrect && isMyChoice
                              ? 'bg-rose-600 text-white'
                              : 'bg-[#2f3437]/10 text-[#1e2326] dark:bg-white/12 dark:text-neutral-100'
                        }`}
                      >
                        {optionLabel}
                      </span>
                      <span className="flex-1 leading-snug">{optText}</span>
                      {revealCorrect && isCorrectOption && (
                        <CheckCircle2 className="h-4.5 w-4.5 shrink-0 text-emerald-600 dark:text-emerald-300" />
                      )}
                      {revealCorrect && isMyChoice && !isCorrectOption && (
                        <XCircle className="h-4.5 w-4.5 shrink-0 text-rose-600 dark:text-rose-300" />
                      )}
                    </button>
                  )
                })}
              </div>

              {/* Instant Feedback & Explanation Card after Answering */}
              {(myCurrentAnswer || remainingSeconds === 0) && (
                <div
                  id="science-explanation-box"
                  className={`rounded-2xl border p-3.5 text-xs sm:p-4 sm:text-sm ${
                    myCurrentAnswer?.is_correct
                      ? 'border-emerald-400/50 bg-emerald-50/90 text-emerald-950 dark:border-emerald-400/30 dark:bg-emerald-500/15 dark:text-emerald-100'
                      : 'border-amber-300/70 bg-amber-50/90 text-amber-950 dark:border-amber-400/30 dark:bg-amber-500/15 dark:text-amber-100'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold">
                      {myCurrentAnswer
                        ? myCurrentAnswer.is_correct
                          ? t.sciYourAnswerCorrect
                          : t.sciYourAnswerWrong
                        : t.sciTimedOutStatus}
                    </span>
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold opacity-85">
                      <Loader2 className="h-3 w-3 animate-spin" />
                      <span>
                        {bothAnsweredCurrent || remainingSeconds === 0
                          ? game.current_question_index + 1 >= totalQ
                            ? t.sciFinishingMatch
                            : t.sciNextQuestionCountdown
                          : t.sciWaitingOpponentAnswer}
                      </span>
                    </span>
                  </div>
                  <p className="mt-1.5 leading-relaxed opacity-90">
                    <strong className="mr-1.5">{t.sciExplanationTitle}:</strong>
                    {currentQuestion.explanation}
                  </p>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
