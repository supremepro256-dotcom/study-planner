import type { RealtimeChannel } from '@supabase/supabase-js'
import { SCIENCE_QUESTION_BANK } from '../data/scienceQuestions'
import type {
  RealtimeConnectionState,
  ScienceAnswerEntry,
  ScienceDifficulty,
  ScienceGame,
  ScienceMultiplier,
  ScienceQuestion,
  ScienceSubject,
  XoPlayerBrief,
} from '../types'
import { translateErrorMessage } from './authErrors'
import { fetchUserCredits, updateLocalPreviewUserCredits } from './dataService'
import { isSupabaseConfigured, supabase } from './supabase'

export const SCIENCE_TOTAL_QUESTIONS = 10

export interface ScienceMultiplierOption {
  value: ScienceMultiplier
  labelTh: string
  labelEn: string
  badgeTh: string
  badgeEn: string
}

export const SCIENCE_MULTIPLIER_OPTIONS: ScienceMultiplierOption[] = [
  {
    value: 1,
    labelTh: '1x',
    labelEn: '1x',
    badgeTh: 'ปกติ',
    badgeEn: 'Normal',
  },
  {
    value: 2,
    labelTh: '2x',
    labelEn: '2x',
    badgeTh: 'คูณสอง',
    badgeEn: 'Double',
  },
  {
    value: 3,
    labelTh: '3x',
    labelEn: '3x',
    badgeTh: 'คูณสาม',
    badgeEn: 'Triple',
  },
]

export function normalizeScienceMultiplier(raw: unknown): ScienceMultiplier {
  const n = Number(raw)
  if (n === 2 || n === 3) return n
  return 1
}

export function getSciencePlayerEconomy(
  game: ScienceGame,
  userId: string,
): {
  myMultiplier: ScienceMultiplier
  oppMultiplier: ScienceMultiplier
  myStake: number
  myPayout: number
  oppStake: number
  oppPayout: number
} {
  const isPlayerA = game.player_a_id === userId
  const myMultiplier: ScienceMultiplier = isPlayerA
    ? game.player1_multiplier
    : game.player2_multiplier
  const oppMultiplier: ScienceMultiplier = isPlayerA
    ? game.player2_multiplier
    : game.player1_multiplier
  return {
    myMultiplier,
    oppMultiplier,
    myStake: game.stake * myMultiplier,
    myPayout: game.payout * myMultiplier,
    oppStake: game.stake * oppMultiplier,
    oppPayout: game.payout * oppMultiplier,
  }
}

export interface ScienceSubjectOption {
  id: ScienceSubject
  emoji: string
  labelTh: string
  labelEn: string
  descTh: string
  descEn: string
}

export const SCIENCE_SUBJECT_OPTIONS: ScienceSubjectOption[] = [
  {
    id: 'physics',
    emoji: '⚡',
    labelTh: 'ฟิสิกส์',
    labelEn: 'Physics',
    descTh: 'กลศาสตร์ คลื่น ไฟฟ้า และฟิสิกส์ยุคใหม่',
    descEn: 'Mechanics, Waves, Electricity & Modern Physics',
  },
  {
    id: 'chemistry',
    emoji: '🧪',
    labelTh: 'เคมี',
    labelEn: 'Chemistry',
    descTh: 'ตารางธาตุ ปริมาณสาร กรด-เบส และสมดุลเคมี',
    descEn: 'Atoms, Stoichiometry, Acids-Bases & Equilibrium',
  },
  {
    id: 'biology',
    emoji: '🧬',
    labelTh: 'ชีววิทยา',
    labelEn: 'Biology',
    descTh: 'เซลล์ พันธุศาสตร์ ร่างกายมนุษย์ และพืช',
    descEn: 'Cells, Genetics, Human Physiology & Plants',
  },
]

export interface ScienceDifficultyOption {
  id: ScienceDifficulty
  emoji: string
  labelTh: string
  labelEn: string
  badgeTh: string
  badgeEn: string
  stake: number
  payout: number
  timeoutSeconds: number
  optionCount: 3 | 4 | 5 | null
}

export const SCIENCE_DIFFICULTY_OPTIONS: ScienceDifficultyOption[] = [
  {
    id: 'easy',
    emoji: '🟢',
    labelTh: 'ง่าย',
    labelEn: 'Easy',
    badgeTh: 'พื้นฐาน',
    badgeEn: 'Fundamentals',
    stake: 5,
    payout: 10,
    timeoutSeconds: 10,
    optionCount: 3,
  },
  {
    id: 'medium',
    emoji: '🟡',
    labelTh: 'ปานกลาง',
    labelEn: 'Medium',
    badgeTh: 'คำนวณ/วิเคราะห์',
    badgeEn: 'Analytical',
    stake: 10,
    payout: 15,
    timeoutSeconds: 20,
    optionCount: 4,
  },
  {
    id: 'hard',
    emoji: '🔴',
    labelTh: 'ยาก',
    labelEn: 'Hard',
    badgeTh: 'ระดับสอบเข้า',
    badgeEn: 'Exam Challenge',
    stake: 15,
    payout: 30,
    timeoutSeconds: 30,
    optionCount: 5,
  },
  {
    id: 'special',
    emoji: '⭐',
    labelTh: 'โจทย์พิเศษ',
    labelEn: 'Special',
    badgeTh: 'โหมดพิเศษ',
    badgeEn: 'Special Mode',
    stake: 10,
    payout: 20,
    timeoutSeconds: 20,
    optionCount: null,
  },
]

export function getScienceDifficultyConfig(
  difficulty: ScienceDifficulty,
): ScienceDifficultyOption {
  return (
    SCIENCE_DIFFICULTY_OPTIONS.find((item) => item.id === difficulty) ??
    SCIENCE_DIFFICULTY_OPTIONS[0]
  )
}

function parseJsonArray(raw: unknown): unknown[] {
  if (Array.isArray(raw)) return raw
  if (typeof raw === 'string') {
    const trimmed = raw.trim()
    if (!trimmed || trimmed === '[]' || trimmed === '{}') return []
    if (trimmed.startsWith('[')) {
      try {
        const parsed: unknown = JSON.parse(trimmed)
        if (Array.isArray(parsed)) return parsed
      } catch {
        // fall through
      }
    }
    if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
      return trimmed
        .slice(1, -1)
        .split(',')
        .map((item) => item.trim().replace(/^["']|["']$/g, ''))
        .filter((item) => item.length > 0 && item.toLowerCase() !== 'null')
    }
  }
  return []
}

export function parseQuestionIds(raw: unknown): string[] {
  return parseJsonArray(raw)
    .map((item) => String(item ?? '').trim().replace(/^["']|["']$/g, ''))
    .filter((id) => id.length > 0 && id.toLowerCase() !== 'null')
}

function parseAnswerArray(raw: unknown): ScienceAnswerEntry[] {
  const arr = parseJsonArray(raw)
  return arr
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((item) => ({
      q_index: Number(item.q_index ?? 0),
      choice_index: Number(item.choice_index ?? -1),
      is_correct: Boolean(item.is_correct),
      elapsed_ms: Number(item.elapsed_ms ?? 0),
    }))
}

export function normalizeScienceGameRow(raw: Record<string, unknown>): ScienceGame {
  const subject: ScienceSubject =
    raw.subject === 'chemistry' || raw.subject === 'biology'
      ? raw.subject
      : 'physics'
  const difficulty: ScienceDifficulty =
    raw.difficulty === 'medium' ||
    raw.difficulty === 'hard' ||
    raw.difficulty === 'special'
      ? raw.difficulty
      : 'easy'
  const diffCfg = getScienceDifficultyConfig(difficulty)
  const rawStatus = String(raw.status ?? 'waiting')
  const status: ScienceGame['status'] =
    rawStatus === 'playing' || rawStatus === 'active'
      ? 'playing'
      : rawStatus === 'finished' || rawStatus === 'cancelled'
        ? rawStatus
        : 'waiting'
  const endReason: ScienceGame['end_reason'] =
    raw.end_reason === 'win' ||
    raw.end_reason === 'draw' ||
    raw.end_reason === 'forfeit' ||
    raw.end_reason === 'cancelled'
      ? raw.end_reason
      : null

  return {
    id: String(raw.id),
    subject,
    difficulty,
    player_a_id: String(raw.player_a_id),
    player_b_id: raw.player_b_id ? String(raw.player_b_id) : null,
    stake: Number(raw.stake ?? diffCfg.stake),
    payout: Number(raw.payout ?? diffCfg.payout),
    player1_multiplier: normalizeScienceMultiplier(raw.player1_multiplier),
    player2_multiplier: normalizeScienceMultiplier(raw.player2_multiplier),
    question_ids: parseQuestionIds(raw.question_ids),
    current_question_index: Number(raw.current_question_index ?? 0),
    question_timeout_seconds: Number(
      raw.question_timeout_seconds ?? diffCfg.timeoutSeconds,
    ),
    question_started_at: raw.question_started_at
      ? String(raw.question_started_at)
      : null,
    round_completed_at: raw.round_completed_at
      ? String(raw.round_completed_at)
      : null,
    player_a_score: Number(raw.player_a_score ?? 0),
    player_b_score: Number(raw.player_b_score ?? 0),
    player_a_total_ms: Number(raw.player_a_total_ms ?? 0),
    player_b_total_ms: Number(raw.player_b_total_ms ?? 0),
    player_a_answers: parseAnswerArray(raw.player_a_answers),
    player_b_answers: parseAnswerArray(raw.player_b_answers),
    status,
    winner_id: raw.winner_id ? String(raw.winner_id) : null,
    end_reason: endReason,
    credits_deducted: Boolean(raw.credits_deducted),
    settled: Boolean(raw.settled),
    created_at: String(raw.created_at ?? new Date().toISOString()),
    updated_at: String(raw.updated_at ?? new Date().toISOString()),
    finished_at: raw.finished_at ? String(raw.finished_at) : null,
  }
}

const SCIENCE_STATUS_RANK: Record<ScienceGame['status'], number> = {
  waiting: 0,
  playing: 1,
  finished: 2,
  cancelled: 2,
}

export function isScienceGameStateNewerOrEqual(
  prev: ScienceGame | null,
  incoming: ScienceGame,
): boolean {
  if (!prev || prev.id !== incoming.id) return true
  const prevRank = SCIENCE_STATUS_RANK[prev.status]
  const nextRank = SCIENCE_STATUS_RANK[incoming.status]
  if (nextRank !== prevRank) return nextRank > prevRank
  if (incoming.current_question_index !== prev.current_question_index) {
    return incoming.current_question_index > prev.current_question_index
  }
  const prevAns = prev.player_a_answers.length + prev.player_b_answers.length
  const nextAns =
    incoming.player_a_answers.length + incoming.player_b_answers.length
  if (nextAns !== prevAns) return nextAns > prevAns
  if (!prev.round_completed_at && incoming.round_completed_at) return true
  if (prev.round_completed_at && !incoming.round_completed_at) return false
  if (prev.question_ids.length === 0 && incoming.question_ids.length > 0) {
    return true
  }
  const prevTs = Date.parse(prev.updated_at || '') || 0
  const nextTs = Date.parse(incoming.updated_at || '') || 0
  return nextTs >= prevTs
}

function mapScienceRpcError(message: string): Error {
  if (/INSUFFICIENT_CREDITS/i.test(message)) {
    return new Error('INSUFFICIENT_CREDITS')
  }
  if (/SCIENCE_QUESTIONS_NOT_READY/i.test(message)) {
    return new Error('SCIENCE_QUESTIONS_NOT_READY')
  }
  if (/Could not find the function|science_games|science_questions/i.test(message)) {
    return new Error('SCIENCE_SCHEMA_NOT_READY')
  }
  return new Error(translateErrorMessage(message))
}

// ---------------------------------------------------------------------------
// Local Preview Mode Simulated Multiplayer Engine (when .env is unconfigured)
// ---------------------------------------------------------------------------
export const LOCAL_SCIENCE_BOT_OPPONENT: XoPlayerBrief = {
  id: 'science-preview-bot',
  display_name: 'น้องมิ้นท์ (สายวิทย์)',
  avatar_url: null,
  friend_code: 'STU-7721',
}

let localScienceGame: ScienceGame | null = null
let localScienceMatchTimer: number | null = null
let localScienceBotAnswerTimer: number | null = null
const localScienceListeners = new Set<(game: ScienceGame) => void>()

function emitLocalScienceGame(game: ScienceGame): void {
  localScienceGame = game
  for (const listener of localScienceListeners) {
    listener(game)
  }
}

function clearLocalScienceTimers(): void {
  if (localScienceMatchTimer !== null) {
    window.clearTimeout(localScienceMatchTimer)
    localScienceMatchTimer = null
  }
  if (localScienceBotAnswerTimer !== null) {
    window.clearTimeout(localScienceBotAnswerTimer)
    localScienceBotAnswerTimer = null
  }
}

export function fisherYatesShuffle<T>(items: T[]): T[] {
  const copy = [...items]
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[copy[i], copy[j]] = [copy[j], copy[i]]
  }
  return copy
}

function scheduleLocalBotAnswer(game: ScienceGame): void {
  if (localScienceBotAnswerTimer !== null) {
    window.clearTimeout(localScienceBotAnswerTimer)
    localScienceBotAnswerTimer = null
  }
  if (game.status !== 'playing') return
  const qIndex = game.current_question_index
  const botAlreadyAnswered = game.player_b_answers.some((a) => a.q_index === qIndex)
  if (botAlreadyAnswered) return

  const minDelay =
    game.difficulty === 'easy'
      ? 1800
      : game.difficulty === 'medium' || game.difficulty === 'special'
        ? 2400
        : 2800
  const jitter =
    game.difficulty === 'easy'
      ? 2600
      : game.difficulty === 'medium' || game.difficulty === 'special'
        ? 4200
        : 5000
  const delayMs = minDelay + Math.floor(Math.random() * jitter)

  localScienceBotAnswerTimer = window.setTimeout(() => {
    localScienceBotAnswerTimer = null
    if (
      !localScienceGame ||
      localScienceGame.id !== game.id ||
      localScienceGame.status !== 'playing' ||
      localScienceGame.current_question_index !== qIndex
    ) {
      return
    }
    if (localScienceGame.player_b_answers.some((a) => a.q_index === qIndex)) {
      return
    }

    const qId = localScienceGame.question_ids[qIndex]
    const question = SCIENCE_QUESTION_BANK.find((q) => q.id === qId)
    const optionCount = question?.options.length ?? 4
    const accuracy =
      localScienceGame.difficulty === 'easy'
        ? 0.72
        : localScienceGame.difficulty === 'medium' ||
            localScienceGame.difficulty === 'special'
          ? 0.62
          : 0.52
    const willBeCorrect = Math.random() < accuracy
    let chosen = question?.correct_index ?? 0
    if (!willBeCorrect) {
      const wrongChoices = Array.from({ length: optionCount }, (_, i) => i).filter(
        (c) => c !== chosen,
      )
      chosen = wrongChoices[Math.floor(Math.random() * wrongChoices.length)] ?? 0
    }

    const startedMs =
      Date.parse(localScienceGame.question_started_at ?? '') || Date.now()
    const elapsedMs = Math.min(
      localScienceGame.question_timeout_seconds * 1000,
      Math.max(400, Date.now() - startedMs),
    )
    const isCorrect = question ? chosen === question.correct_index : false
    const entry: ScienceAnswerEntry = {
      q_index: qIndex,
      choice_index: chosen,
      is_correct: isCorrect,
      elapsed_ms: elapsedMs,
    }
    const humanAnswered = localScienceGame.player_a_answers.some(
      (a) => a.q_index === qIndex,
    )
    const nowIso = new Date().toISOString()

    emitLocalScienceGame({
      ...localScienceGame,
      player_b_answers: [...localScienceGame.player_b_answers, entry],
      player_b_score: localScienceGame.player_b_score + (isCorrect ? 1 : 0),
      player_b_total_ms: localScienceGame.player_b_total_ms + elapsedMs,
      round_completed_at: humanAnswered
        ? localScienceGame.round_completed_at ?? nowIso
        : localScienceGame.round_completed_at,
      updated_at: nowIso,
    })
  }, delayMs)
}

// ---------------------------------------------------------------------------
// Public API (Supabase Real-time + Local Preview Fallback)
// ---------------------------------------------------------------------------
export async function fetchActiveScienceGame(
  userId: string,
): Promise<ScienceGame | null> {
  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase
      .from('science_games')
      .select('*')
      .in('status', ['waiting', 'playing'])
      .or(`player_a_id.eq.${userId},player_b_id.eq.${userId}`)
      .order('updated_at', { ascending: false })
      .limit(1)
      .maybeSingle()

    if (error || !data) return null
    return normalizeScienceGameRow(data as Record<string, unknown>)
  }

  if (
    localScienceGame &&
    (localScienceGame.status === 'waiting' ||
      localScienceGame.status === 'playing') &&
    (localScienceGame.player_a_id === userId ||
      localScienceGame.player_b_id === userId)
  ) {
    return localScienceGame
  }
  return null
}

export async function fetchScienceGameById(
  gameId: string,
): Promise<ScienceGame | null> {
  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase
      .from('science_games')
      .select('*')
      .eq('id', gameId)
      .maybeSingle()

    if (error || !data) return null
    return normalizeScienceGameRow(data as Record<string, unknown>)
  }

  if (localScienceGame && localScienceGame.id === gameId) {
    return localScienceGame
  }
  return null
}

export async function fetchScienceQuestionsByIds(
  ids: string[],
): Promise<ScienceQuestion[]> {
  const cleanIds = parseQuestionIds(ids)
  if (cleanIds.length === 0) return []

  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase
      .from('science_questions')
      .select('id, subject, difficulty, question, options, correct_index, explanation')
      .in('id', cleanIds)

    if (error || !data) return []

    const byId = new Map<string, ScienceQuestion>()
    for (const row of data) {
      const rawOpts = parseJsonArray(row.options)
      // Preserve dynamic 3, 4, or 5 answer choices directly from JSONB array or JSON string
      const options = rawOpts
        .map((opt) => String(opt ?? '').trim())
        .filter((opt) => opt.length > 0)
      const normalizedId = String(row.id).trim().toLowerCase()
      byId.set(normalizedId, {
        id: String(row.id).trim(),
        subject:
          row.subject === 'chemistry' || row.subject === 'biology'
            ? row.subject
            : 'physics',
        difficulty:
          row.difficulty === 'medium' ||
          row.difficulty === 'hard' ||
          row.difficulty === 'special'
            ? row.difficulty
            : 'easy',
        question: String(row.question ?? ''),
        options,
        correct_index: Number(row.correct_index ?? 0),
        explanation: String(row.explanation ?? ''),
      })
    }

    return cleanIds
      .map((id) => byId.get(id.toLowerCase()))
      .filter((q): q is ScienceQuestion => Boolean(q))
  }

  // Local Preview Mode lookup in exact order
  const byId = new Map(
    SCIENCE_QUESTION_BANK.map((q) => [q.id.trim().toLowerCase(), q]),
  )
  return cleanIds
    .map((id) => byId.get(id.toLowerCase()))
    .filter((q): q is ScienceQuestion => Boolean(q))
}

export async function findOrCreateScienceMatch(
  userId: string,
  subject: ScienceSubject,
  difficulty: ScienceDifficulty,
  multiplier: ScienceMultiplier = 1,
): Promise<ScienceGame> {
  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase.rpc('science_find_or_create_match', {
      p_subject: subject,
      p_difficulty: difficulty,
      p_multiplier: multiplier,
    })
    if (error || !data) {
      throw mapScienceRpcError(error?.message ?? 'ไม่สามารถเริ่มค้นหาคู่แข่งได้')
    }
    return normalizeScienceGameRow(data as Record<string, unknown>)
  }

  // Local Preview Mode matchmaking: matches by subject + difficulty regardless of multiplier
  const diffCfg = getScienceDifficultyConfig(difficulty)
  const myStake = diffCfg.stake * multiplier
  const credits = await fetchUserCredits(userId)
  if (credits < myStake) {
    throw new Error('INSUFFICIENT_CREDITS')
  }

  const allPoolIds = (
    difficulty === 'special'
      ? SCIENCE_QUESTION_BANK.filter(
          (q) =>
            q.subject === subject &&
            (q.difficulty === 'special' ||
              q.difficulty === 'medium' ||
              q.difficulty === 'hard'),
        )
      : SCIENCE_QUESTION_BANK.filter(
          (q) => q.subject === subject && q.difficulty === difficulty,
        )
  ).map((q) => q.id)
  const pickedIds = fisherYatesShuffle(allPoolIds).slice(
    0,
    SCIENCE_TOTAL_QUESTIONS,
  )

  clearLocalScienceTimers()
  const nowIso = new Date().toISOString()
  const waitingGame: ScienceGame = {
    id: `local-sci-${Date.now()}`,
    subject,
    difficulty,
    player_a_id: userId,
    player_b_id: null,
    stake: diffCfg.stake,
    payout: diffCfg.payout,
    player1_multiplier: multiplier,
    player2_multiplier: 1,
    question_ids: [],
    current_question_index: 0,
    question_timeout_seconds: diffCfg.timeoutSeconds,
    question_started_at: null,
    round_completed_at: null,
    player_a_score: 0,
    player_b_score: 0,
    player_a_total_ms: 0,
    player_b_total_ms: 0,
    player_a_answers: [],
    player_b_answers: [],
    status: 'waiting',
    winner_id: null,
    end_reason: null,
    credits_deducted: false,
    settled: false,
    created_at: nowIso,
    updated_at: nowIso,
    finished_at: null,
  }
  localScienceGame = waitingGame

  // Simulate cross-multiplier matching (e.g., 1x matched with 3x)
  const otherMultipliers = ([1, 2, 3] as ScienceMultiplier[]).filter(
    (m) => m !== multiplier,
  )
  const botMultiplier: ScienceMultiplier =
    otherMultipliers[Math.floor(Math.random() * otherMultipliers.length)] ?? 1

  localScienceMatchTimer = window.setTimeout(() => {
    localScienceMatchTimer = null
    if (
      !localScienceGame ||
      localScienceGame.id !== waitingGame.id ||
      localScienceGame.status !== 'waiting'
    ) {
      return
    }
    updateLocalPreviewUserCredits(userId, -myStake)
    const startIso = new Date().toISOString()
    const matched: ScienceGame = {
      ...localScienceGame,
      player_b_id: LOCAL_SCIENCE_BOT_OPPONENT.id,
      player2_multiplier: botMultiplier,
      question_ids: pickedIds,
      current_question_index: 0,
      question_started_at: startIso,
      round_completed_at: null,
      status: 'playing',
      credits_deducted: true,
      settled: false,
      updated_at: startIso,
    }
    emitLocalScienceGame(matched)
    scheduleLocalBotAnswer(matched)
  }, 1500)

  return waitingGame
}

export async function cancelScienceMatchmaking(gameId: string): Promise<boolean> {
  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase.rpc('science_cancel_matchmaking', {
      p_game_id: gameId,
    })
    if (error) {
      throw mapScienceRpcError(error.message)
    }
    return Boolean(data)
  }

  clearLocalScienceTimers()
  if (
    localScienceGame &&
    localScienceGame.id === gameId &&
    localScienceGame.status === 'waiting'
  ) {
    const nowIso = new Date().toISOString()
    localScienceGame = {
      ...localScienceGame,
      status: 'cancelled',
      end_reason: 'cancelled',
      updated_at: nowIso,
      finished_at: nowIso,
    }
    return true
  }
  return false
}

export async function submitScienceAnswer(
  gameId: string,
  qIndex: number,
  choiceIndex: number,
): Promise<ScienceGame> {
  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase.rpc('science_submit_answer', {
      p_game_id: gameId,
      p_q_index: qIndex,
      p_choice_index: choiceIndex,
    })
    if (error || !data) {
      throw mapScienceRpcError(error?.message ?? 'ไม่สามารถส่งคำตอบได้')
    }
    return normalizeScienceGameRow(data as Record<string, unknown>)
  }

  // Local Preview Mode answer submission
  if (!localScienceGame || localScienceGame.id !== gameId) {
    throw new Error('GAME_NOT_FOUND')
  }
  if (
    localScienceGame.status !== 'playing' ||
    localScienceGame.current_question_index !== qIndex
  ) {
    return localScienceGame
  }
  if (localScienceGame.player_a_answers.some((a) => a.q_index === qIndex)) {
    return localScienceGame
  }

  const qId = localScienceGame.question_ids[qIndex]
  const question = SCIENCE_QUESTION_BANK.find((q) => q.id === qId)
  const isCorrect = question ? choiceIndex === question.correct_index : false
  const startedMs =
    Date.parse(localScienceGame.question_started_at ?? '') || Date.now()
  const elapsedMs = Math.min(
    localScienceGame.question_timeout_seconds * 1000,
    Math.max(150, Date.now() - startedMs),
  )

  const entry: ScienceAnswerEntry = {
    q_index: qIndex,
    choice_index: choiceIndex,
    is_correct: isCorrect,
    elapsed_ms: elapsedMs,
  }
  const botAnswered = localScienceGame.player_b_answers.some(
    (a) => a.q_index === qIndex,
  )
  const nowIso = new Date().toISOString()
  const nextGame: ScienceGame = {
    ...localScienceGame,
    player_a_answers: [...localScienceGame.player_a_answers, entry],
    player_a_score: localScienceGame.player_a_score + (isCorrect ? 1 : 0),
    player_a_total_ms: localScienceGame.player_a_total_ms + elapsedMs,
    round_completed_at: botAnswered
      ? localScienceGame.round_completed_at ?? nowIso
      : localScienceGame.round_completed_at,
    updated_at: nowIso,
  }
  emitLocalScienceGame(nextGame)
  return nextGame
}

export async function advanceScienceQuestion(
  gameId: string,
  qIndex: number,
  userId: string,
): Promise<ScienceGame> {
  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase.rpc('science_advance_question', {
      p_game_id: gameId,
      p_q_index: qIndex,
    })
    if (error || !data) {
      throw mapScienceRpcError(error?.message ?? 'ไม่สามารถเลื่อนไปยังข้อถัดไปได้')
    }
    return normalizeScienceGameRow(data as Record<string, unknown>)
  }

  if (!localScienceGame || localScienceGame.id !== gameId) {
    throw new Error('GAME_NOT_FOUND')
  }
  if (
    localScienceGame.status !== 'playing' ||
    localScienceGame.current_question_index !== qIndex
  ) {
    return localScienceGame
  }

  clearLocalScienceTimers()
  const timeoutMs = localScienceGame.question_timeout_seconds * 1000
  let aAnswers = [...localScienceGame.player_a_answers]
  let bAnswers = [...localScienceGame.player_b_answers]
  let aTotalMs = localScienceGame.player_a_total_ms
  let bTotalMs = localScienceGame.player_b_total_ms

  if (!aAnswers.some((a) => a.q_index === qIndex)) {
    aAnswers = [
      ...aAnswers,
      { q_index: qIndex, choice_index: -1, is_correct: false, elapsed_ms: timeoutMs },
    ]
    aTotalMs += timeoutMs
  }
  if (!bAnswers.some((a) => a.q_index === qIndex)) {
    bAnswers = [
      ...bAnswers,
      { q_index: qIndex, choice_index: -1, is_correct: false, elapsed_ms: timeoutMs },
    ]
    bTotalMs += timeoutMs
  }

  const nowIso = new Date().toISOString()
  const totalQ = localScienceGame.question_ids.length || SCIENCE_TOTAL_QUESTIONS

  if (qIndex + 1 < totalQ) {
    const nextRound: ScienceGame = {
      ...localScienceGame,
      player_a_answers: aAnswers,
      player_b_answers: bAnswers,
      player_a_total_ms: aTotalMs,
      player_b_total_ms: bTotalMs,
      current_question_index: qIndex + 1,
      question_started_at: nowIso,
      round_completed_at: null,
      updated_at: nowIso,
    }
    emitLocalScienceGame(nextRound)
    scheduleLocalBotAnswer(nextRound)
    return nextRound
  }

  // Final scoring & credit settlement
  let winnerId: string | null = null
  let endReason: 'win' | 'draw' = 'draw'
  if (localScienceGame.player_a_score > localScienceGame.player_b_score) {
    winnerId = userId
    endReason = 'win'
  } else if (localScienceGame.player_b_score > localScienceGame.player_a_score) {
    winnerId = LOCAL_SCIENCE_BOT_OPPONENT.id
    endReason = 'win'
  } else if (aTotalMs < bTotalMs) {
    winnerId = userId
    endReason = 'win'
  } else if (bTotalMs < aTotalMs) {
    winnerId = LOCAL_SCIENCE_BOT_OPPONENT.id
    endReason = 'win'
  }

  if (endReason === 'win' && winnerId === userId) {
    updateLocalPreviewUserCredits(
      userId,
      localScienceGame.payout * localScienceGame.player1_multiplier,
    )
  } else if (endReason === 'draw') {
    updateLocalPreviewUserCredits(
      userId,
      localScienceGame.stake * localScienceGame.player1_multiplier,
    )
  }

  const finished: ScienceGame = {
    ...localScienceGame,
    player_a_answers: aAnswers,
    player_b_answers: bAnswers,
    player_a_total_ms: aTotalMs,
    player_b_total_ms: bTotalMs,
    status: 'finished',
    winner_id: winnerId,
    end_reason: endReason,
    settled: true,
    updated_at: nowIso,
    finished_at: nowIso,
  }
  emitLocalScienceGame(finished)
  return finished
}

export async function forfeitScienceGame(gameId: string): Promise<ScienceGame> {
  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase.rpc('science_forfeit_game', {
      p_game_id: gameId,
    })
    if (error || !data) {
      throw mapScienceRpcError(error?.message ?? 'ไม่สามารถยอมแพ้ได้')
    }
    return normalizeScienceGameRow(data as Record<string, unknown>)
  }

  clearLocalScienceTimers()
  if (!localScienceGame || localScienceGame.id !== gameId) {
    throw new Error('GAME_NOT_FOUND')
  }
  const nowIso = new Date().toISOString()
  const finished: ScienceGame = {
    ...localScienceGame,
    status: 'finished',
    winner_id: LOCAL_SCIENCE_BOT_OPPONENT.id,
    end_reason: 'forfeit',
    settled: true,
    updated_at: nowIso,
    finished_at: nowIso,
  }
  emitLocalScienceGame(finished)
  return finished
}

export interface SciencePeerAnswerPayload {
  playerId: string
  qIndex: number
  isCorrect: boolean
  nextScore: number
  nextTotalMs: number
}

export interface ScienceRoomConnection {
  broadcastAnswered: (payload: SciencePeerAnswerPayload) => void
  broadcastGameState: (game: ScienceGame) => void
  unsubscribe: () => void
}

export function connectScienceGameRoom(
  gameId: string,
  callbacks: {
    onGameUpdate: (
      game: ScienceGame,
      source: 'broadcast' | 'postgres' | 'poll',
    ) => void
    onPeerAnswered?: (payload: SciencePeerAnswerPayload) => void
    onConnectionChange?: (state: RealtimeConnectionState) => void
  },
): ScienceRoomConnection {
  if (isSupabaseConfigured && supabase) {
    const client = supabase
    let disposed = false
    let channel: RealtimeChannel | null = null
    let reconnectTimer: number | null = null
    let reconnectAttempt = 0
    let isSubscribed = false
    let isPolling = false
    const pendingBroadcasts: Array<{
      event: string
      payload: Record<string, unknown>
    }> = []

    const clearReconnectTimer = () => {
      if (reconnectTimer !== null) {
        window.clearTimeout(reconnectTimer)
        reconnectTimer = null
      }
    }

    const sendOrQueueBroadcast = (
      event: string,
      payload: Record<string, unknown>,
    ) => {
      if (disposed) return
      if (channel && isSubscribed) {
        void channel.send({
          type: 'broadcast',
          event,
          payload,
        })
      } else {
        if (pendingBroadcasts.length >= 6) pendingBroadcasts.shift()
        pendingBroadcasts.push({ event, payload })
      }
    }

    const flushPendingBroadcasts = () => {
      if (disposed || !channel || !isSubscribed) return
      while (pendingBroadcasts.length > 0) {
        const next = pendingBroadcasts.shift()
        if (!next) break
        void channel.send({
          type: 'broadcast',
          event: next.event,
          payload: next.payload,
        })
      }
    }

    const syncFromDb = () => {
      if (disposed || isPolling) return
      isPolling = true
      void fetchScienceGameById(gameId)
        .then((latest) => {
          if (!disposed && latest) {
            callbacks.onGameUpdate(latest, 'poll')
          }
        })
        .finally(() => {
          isPolling = false
        })
    }

    const teardownChannel = () => {
      isSubscribed = false
      if (channel) {
        const old = channel
        channel = null
        void client.removeChannel(old)
      }
    }

    const scheduleReconnect = () => {
      if (disposed || reconnectTimer !== null) return
      callbacks.onConnectionChange?.('reconnecting')
      const delay = Math.min(3000, 600 * Math.pow(1.5, reconnectAttempt))
      reconnectAttempt += 1
      reconnectTimer = window.setTimeout(() => {
        reconnectTimer = null
        if (!disposed) {
          connectChannel()
        }
      }, delay)
    }

    const connectChannel = () => {
      if (disposed) return
      clearReconnectTimer()
      teardownChannel()
      callbacks.onConnectionChange?.(
        reconnectAttempt > 0 ? 'reconnecting' : 'connecting',
      )

      const nextChannel = client
        .channel(`science-room-${gameId}`, {
          config: { broadcast: { self: false, ack: false } },
        })
        .on('broadcast', { event: 'science_answered' }, (msg) => {
          if (disposed) return
          const p = msg.payload as {
            playerId?: unknown
            qIndex?: unknown
            isCorrect?: unknown
            nextScore?: unknown
            nextTotalMs?: unknown
          } | null
          if (typeof p?.playerId === 'string' && typeof p?.qIndex === 'number') {
            callbacks.onPeerAnswered?.({
              playerId: p.playerId,
              qIndex: p.qIndex,
              isCorrect: Boolean(p.isCorrect),
              nextScore: Number(p.nextScore ?? 0),
              nextTotalMs: Number(p.nextTotalMs ?? 0),
            })
          }
        })
        .on('broadcast', { event: 'science_state' }, (msg) => {
          if (disposed) return
          const raw = (msg.payload as { game?: Record<string, unknown> } | null)
            ?.game
          if (raw) {
            callbacks.onGameUpdate(normalizeScienceGameRow(raw), 'broadcast')
          }
        })
        .on(
          'postgres_changes',
          {
            event: 'UPDATE',
            schema: 'public',
            table: 'science_games',
            filter: `id=eq.${gameId}`,
          },
          (payload) => {
            if (disposed || !payload.new) return
            callbacks.onGameUpdate(
              normalizeScienceGameRow(payload.new as Record<string, unknown>),
              'postgres',
            )
          },
        )
        .subscribe((status) => {
          if (disposed) return
          if (status === 'SUBSCRIBED') {
            isSubscribed = true
            reconnectAttempt = 0
            callbacks.onConnectionChange?.('connected')
            flushPendingBroadcasts()
            syncFromDb()
          } else if (
            status === 'CHANNEL_ERROR' ||
            status === 'TIMED_OUT' ||
            status === 'CLOSED'
          ) {
            isSubscribed = false
            scheduleReconnect()
          }
        })

      channel = nextChannel
    }

    connectChannel()

    // Fast 1-second fallback polling during both matchmaking & live gameplay (mobile WebSocket resilient)
    const pollInterval = window.setInterval(syncFromDb, 1000)

    const handleWakeOrOnline = () => {
      if (disposed || document.hidden) return
      syncFromDb()
      if (!isSubscribed) {
        reconnectAttempt = 0
        connectChannel()
      }
    }

    window.addEventListener('online', handleWakeOrOnline)
    document.addEventListener('visibilitychange', handleWakeOrOnline)

    return {
      broadcastAnswered: (payload: SciencePeerAnswerPayload) => {
        sendOrQueueBroadcast('science_answered', {
          playerId: payload.playerId,
          qIndex: payload.qIndex,
          isCorrect: payload.isCorrect,
          nextScore: payload.nextScore,
          nextTotalMs: payload.nextTotalMs,
        })
      },
      broadcastGameState: (game: ScienceGame) => {
        sendOrQueueBroadcast('science_state', { game })
      },
      unsubscribe: () => {
        disposed = true
        pendingBroadcasts.length = 0
        clearReconnectTimer()
        window.clearInterval(pollInterval)
        window.removeEventListener('online', handleWakeOrOnline)
        document.removeEventListener('visibilitychange', handleWakeOrOnline)
        teardownChannel()
      },
    }
  }

  // Local Preview Mode listener
  callbacks.onConnectionChange?.('connected')
  const listener = (updated: ScienceGame) => {
    if (updated.id === gameId) callbacks.onGameUpdate(updated, 'broadcast')
  }
  localScienceListeners.add(listener)
  return {
    broadcastAnswered: () => {},
    broadcastGameState: () => {},
    unsubscribe: () => {
      localScienceListeners.delete(listener)
    },
  }
}
