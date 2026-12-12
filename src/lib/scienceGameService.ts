import type { RealtimeChannel } from '@supabase/supabase-js'
import { SCIENCE_QUESTION_BANK } from '../data/scienceQuestions'
import type {
  MembershipTier,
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
import { adjustBotMatchCredits, fetchUserCredits } from './dataService'
import {
  getBotAccuracyMultiplier,
  getEffectiveGameTimeoutSeconds,
} from './membership'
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
      try {
        const parsedObj: unknown = JSON.parse(trimmed)
        if (parsedObj && typeof parsedObj === 'object' && !Array.isArray(parsedObj)) {
          return Object.values(parsedObj as Record<string, unknown>)
        }
      } catch {
        // Postgres text[] / uuid[] literal format: {a,b,c}
      }
      return trimmed
        .slice(1, -1)
        .split(',')
        .map((item) => item.trim().replace(/^["']|["']$/g, ''))
        .filter((item) => item.length > 0 && item.toLowerCase() !== 'null')
    }
  }
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    return Object.values(raw as Record<string, unknown>)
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

export function normalizeScienceSubject(raw: unknown): ScienceSubject {
  const clean = String(raw ?? '')
    .trim()
    .toLowerCase()
  if (clean === 'chemistry' || clean === 'biology') return clean
  return 'physics'
}

export function normalizeScienceDifficulty(raw: unknown): ScienceDifficulty {
  const clean = String(raw ?? '')
    .trim()
    .toLowerCase()
  if (clean === 'medium' || clean === 'hard' || clean === 'special') {
    return clean
  }
  return 'easy'
}

export interface SupabaseErrorLike {
  message?: string | null
  code?: string | null
  details?: string | null
  hint?: string | null
}

export function formatSupabaseError(err: SupabaseErrorLike | string | null | undefined): string {
  if (!err) return 'Unknown Supabase error'
  if (typeof err === 'string') return err
  const parts: string[] = []
  if (err.message) parts.push(err.message)
  if (err.code) parts.push(`[${err.code}]`)
  if (err.details) parts.push(`details: ${err.details}`)
  if (err.hint) parts.push(`hint: ${err.hint}`)
  return parts.join(' ').trim() || 'Unknown Supabase error'
}

export function normalizeScienceGameRow(raw: Record<string, unknown>): ScienceGame {
  const subject = normalizeScienceSubject(raw.subject)
  const difficulty = normalizeScienceDifficulty(raw.difficulty)
  const diffCfg = getScienceDifficultyConfig(difficulty)
  const rawStatus = String(raw.status ?? 'waiting').trim().toLowerCase()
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

function mapScienceRpcError(err: SupabaseErrorLike | string): Error {
  const fullMessage = formatSupabaseError(err)
  if (/INSUFFICIENT_CREDITS/i.test(fullMessage)) {
    return new Error('INSUFFICIENT_CREDITS')
  }
  if (/SCIENCE_QUESTIONS_NOT_READY/i.test(fullMessage)) {
    return new Error(`SCIENCE_QUESTIONS_NOT_READY|${fullMessage}`)
  }
  if (
    /Could not find the function|relation ".*science_(games|questions)" does not exist/i.test(
      fullMessage,
    )
  ) {
    return new Error(`SCIENCE_SCHEMA_NOT_READY|${fullMessage}`)
  }
  const translated = translateErrorMessage(fullMessage)
  return new Error(translated === fullMessage ? fullMessage : `${translated} (${fullMessage})`)
}

// ---------------------------------------------------------------------------
// AI StudyBot Engine (works in BOTH Supabase 15s auto-fallback & Local Preview)
// ---------------------------------------------------------------------------
export const SCIENCE_BOT_FALLBACK_SECONDS = 15
export const STUDY_BOT_SCIENCE_ID = 'study-bot-ai'

/**
 * Exact columns present in `public.science_questions` in Supabase.
 * Never select non-existent columns (e.g. grade, is_active) that would trigger PostgREST errors.
 */
const SCIENCE_QUESTION_COLUMNS =
  'id, subject, difficulty, question, options, correct_index, explanation'

export const STUDY_BOT_SCIENCE_OPPONENT: XoPlayerBrief = {
  id: STUDY_BOT_SCIENCE_ID,
  display_name: '🤖 StudyBot',
  avatar_url: null,
  friend_code: 'BOT-AI',
}

export function isScienceBotGameId(gameId: string | null | undefined): boolean {
  return Boolean(gameId && gameId.startsWith('bot-sci-'))
}

function isClientOnlyScienceGameId(gameId: string | null | undefined): boolean {
  return Boolean(
    gameId &&
      (gameId.startsWith('bot-sci-') ||
        gameId.startsWith('local-sci-') ||
        gameId.startsWith('bot-queue-sci-')),
  )
}

let activeBotOrLocalScienceGame: ScienceGame | null = null
let activeBotQuestionsById = new Map<string, ScienceQuestion>()
let activeBotPlayerTier: MembershipTier = 'free'
let botScienceAnswerTimer: number | null = null
const localScienceListeners = new Set<(game: ScienceGame) => void>()

function emitLocalScienceGame(game: ScienceGame): void {
  activeBotOrLocalScienceGame = game
  for (const listener of localScienceListeners) {
    listener(game)
  }
}

function clearLocalScienceTimers(): void {
  if (botScienceAnswerTimer !== null) {
    window.clearTimeout(botScienceAnswerTimer)
    botScienceAnswerTimer = null
  }
}

export function resetLocalScienceBotSession(): void {
  clearLocalScienceTimers()
  activeBotOrLocalScienceGame = null
  activeBotQuestionsById = new Map()
  activeBotPlayerTier = 'free'
}

export function isValidScienceQuestion(q: ScienceQuestion | null | undefined): q is ScienceQuestion {
  if (!q) return false
  if (!q.id || !q.id.trim()) return false
  if (!q.question || !q.question.trim()) return false
  if (!Array.isArray(q.options) || q.options.length < 2) return false
  if (
    !Number.isInteger(q.correct_index) ||
    q.correct_index < 0 ||
    q.correct_index >= q.options.length
  ) {
    return false
  }
  return true
}

export function fisherYatesShuffle<T>(items: T[]): T[] {
  const copy = [...items]
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[copy[i], copy[j]] = [copy[j], copy[i]]
  }
  return copy
}

/**
 * Tier-calibrated StudyBot response latency & relative accuracy scaling:
 * - Free (1.00x): Easy 50–60% | Medium & Special 70–75% | Hard 80–85%
 * - Study Plus (*0.90): Easy 45–54% | Medium & Special 63–67.5% | Hard 72–76.5%
 * - Study Pro (*0.80): Easy 40–48% | Medium & Special 56–60% | Hard 64–68%
 */
function getStudyBotScienceBehavior(
  difficulty: ScienceDifficulty,
  timeoutSeconds: number,
  playerTier: MembershipTier = 'free',
): { delayMs: number; accuracy: number } {
  let minMs = 5000
  let maxMs = 8000
  let minAcc = 0.5
  let maxAcc = 0.6

  if (difficulty === 'medium' || difficulty === 'special') {
    minMs = 6000
    maxMs = 12000
    minAcc = 0.7
    maxAcc = 0.75
  } else if (difficulty === 'hard') {
    minMs = 8000
    maxMs = 15000
    minAcc = 0.8
    maxAcc = 0.85
  }

  const accMult = getBotAccuracyMultiplier(playerTier)
  minAcc *= accMult
  maxAcc *= accMult

  // Clamp slightly under question timeout so StudyBot submits before timer hits 0
  const safeMaxMs = Math.min(maxMs, Math.max(minMs, timeoutSeconds * 1000 - 700))
  const delayMs = minMs + Math.floor(Math.random() * Math.max(250, safeMaxMs - minMs))
  const accuracy = minAcc + Math.random() * (maxAcc - minAcc)
  return { delayMs, accuracy }
}

function lookupBotQuestion(qId: string): ScienceQuestion | undefined {
  return (
    activeBotQuestionsById.get(qId.toLowerCase()) ??
    SCIENCE_QUESTION_BANK.find((q) => q.id.toLowerCase() === qId.toLowerCase())
  )
}

function scheduleBotScienceAnswer(game: ScienceGame): void {
  if (botScienceAnswerTimer !== null) {
    window.clearTimeout(botScienceAnswerTimer)
    botScienceAnswerTimer = null
  }
  if (game.status !== 'playing') return
  const qIndex = game.current_question_index
  const botAlreadyAnswered = game.player_b_answers.some((a) => a.q_index === qIndex)
  if (botAlreadyAnswered) return

  const { delayMs, accuracy } = getStudyBotScienceBehavior(
    game.difficulty,
    game.question_timeout_seconds,
    activeBotPlayerTier,
  )

  botScienceAnswerTimer = window.setTimeout(() => {
    botScienceAnswerTimer = null
    if (
      !activeBotOrLocalScienceGame ||
      activeBotOrLocalScienceGame.id !== game.id ||
      activeBotOrLocalScienceGame.status !== 'playing' ||
      activeBotOrLocalScienceGame.current_question_index !== qIndex
    ) {
      return
    }
    if (activeBotOrLocalScienceGame.player_b_answers.some((a) => a.q_index === qIndex)) {
      return
    }

    const qId = activeBotOrLocalScienceGame.question_ids[qIndex] ?? ''
    const question = lookupBotQuestion(qId)
    const optionCount = question?.options.length ?? 4
    const willBeCorrect = Math.random() < accuracy
    let chosen = question?.correct_index ?? 0
    if (!willBeCorrect) {
      const wrongChoices = Array.from({ length: optionCount }, (_, i) => i).filter(
        (c) => c !== chosen,
      )
      chosen = wrongChoices[Math.floor(Math.random() * wrongChoices.length)] ?? 0
    }

    const startedMs =
      Date.parse(activeBotOrLocalScienceGame.question_started_at ?? '') || Date.now()
    const elapsedMs = Math.min(
      activeBotOrLocalScienceGame.question_timeout_seconds * 1000,
      Math.max(400, Date.now() - startedMs),
    )
    const isCorrect = question ? chosen === question.correct_index : false
    const entry: ScienceAnswerEntry = {
      q_index: qIndex,
      choice_index: chosen,
      is_correct: isCorrect,
      elapsed_ms: elapsedMs,
    }
    const humanAnswered = activeBotOrLocalScienceGame.player_a_answers.some(
      (a) => a.q_index === qIndex,
    )
    const nowIso = new Date().toISOString()

    emitLocalScienceGame({
      ...activeBotOrLocalScienceGame,
      player_b_answers: [...activeBotOrLocalScienceGame.player_b_answers, entry],
      player_b_score: activeBotOrLocalScienceGame.player_b_score + (isCorrect ? 1 : 0),
      player_b_total_ms: activeBotOrLocalScienceGame.player_b_total_ms + elapsedMs,
      round_completed_at: humanAnswered
        ? activeBotOrLocalScienceGame.round_completed_at ?? nowIso
        : activeBotOrLocalScienceGame.round_completed_at,
      updated_at: nowIso,
    })
  }, delayMs)
}

/**
 * Fetches ALL matching question IDs from `public.science_questions` using ONLY
 * real schema columns (`id`, `subject`, `difficulty`) with strict lowercase filters.
 * Never swallows Supabase errors — throws the exact `error.message` immediately.
 */
async function fetchAllMatchingQuestionIds(
  normSubject: ScienceSubject,
  normDifficulty: ScienceDifficulty,
): Promise<string[]> {
  if (!supabase) return []

  const fetchPagedIds = async (
    buildQuery: (from: number, to: number) => PromiseLike<{
      data: Array<{ id: unknown }> | null
      error: SupabaseErrorLike | null
    }>,
    label: string,
  ): Promise<string[]> => {
    const PAGE_SIZE = 1000
    const collected: string[] = []
    for (let page = 0; page < 10; page += 1) {
      const from = page * PAGE_SIZE
      const to = from + PAGE_SIZE - 1
      const { data, error } = await buildQuery(from, to)
      if (error) {
        console.error(`[ScienceBattle] science_questions (${label}) error:`, error)
        throw new Error(
          `Supabase science_questions error (${label}): ${formatSupabaseError(error)}`,
        )
      }
      const rows = data ?? []
      for (const r of rows) {
        const cleanId = String(r.id ?? '').trim()
        if (cleanId) collected.push(cleanId)
      }
      if (rows.length < PAGE_SIZE) break
    }
    return collected
  }

  const client = supabase

  // 1. Exact lowercase query: subject = 'physics'|'chemistry'|'biology' & difficulty = 'easy'|'medium'|'hard'|'special'
  let allIds = await fetchPagedIds(
    (from, to) =>
      client
        .from('science_questions')
        .select('id')
        .eq('subject', normSubject)
        .eq('difficulty', normDifficulty)
        .order('id', { ascending: true })
        .range(from, to),
    `${normSubject}/${normDifficulty}`,
  )

  // 2. Case-insensitive & stray-whitespace fallback if any rows in DB differ in casing/spacing
  if (allIds.length < SCIENCE_TOTAL_QUESTIONS) {
    const fallbackIds = await fetchPagedIds(
      (from, to) =>
        client
          .from('science_questions')
          .select('id')
          .ilike('subject', `%${normSubject}%`)
          .ilike('difficulty', `%${normDifficulty}%`)
          .order('id', { ascending: true })
          .range(from, to),
      `${normSubject}/${normDifficulty} ilike`,
    )
    if (fallbackIds.length > allIds.length) {
      allIds = fallbackIds
    }
  }

  // 3. Cross-subject fallback for 'special' mode (works whether subject is NULL, 'all', 'special', or mixed across subjects)
  if (normDifficulty === 'special' && allIds.length < SCIENCE_TOTAL_QUESTIONS) {
    const specialIds = await fetchPagedIds(
      (from, to) =>
        client
          .from('science_questions')
          .select('id')
          .eq('difficulty', 'special')
          .order('id', { ascending: true })
          .range(from, to),
      'special all subjects',
    )
    if (specialIds.length > allIds.length) {
      allIds = specialIds
    }

    // Case-insensitive / whitespace-tolerant fallback for 'special'
    if (allIds.length < SCIENCE_TOTAL_QUESTIONS) {
      const specialIlikeIds = await fetchPagedIds(
        (from, to) =>
          client
            .from('science_questions')
            .select('id')
            .ilike('difficulty', '%special%')
            .order('id', { ascending: true })
            .range(from, to),
        'special all subjects ilike',
      )
      if (specialIlikeIds.length > allIds.length) {
        allIds = specialIlikeIds
      }
    }
  }

  return Array.from(new Set(allIds))
}

/**
 * Builds a concise human-readable diagnostic snippet from `science_questions`
 * whenever fewer than 10 rows are returned, without ever swallowing Supabase errors.
 */
async function diagnoseScienceQuestionsPool(
  normSubject: ScienceSubject,
  normDifficulty: ScienceDifficulty,
  matchedCount: number,
  rpcMessage?: string,
): Promise<string> {
  if (!supabase) {
    return `พบ ${matchedCount} ข้อ (subject='${normSubject}', difficulty='${normDifficulty}')`
  }

  const sampleProbe = await supabase
    .from('science_questions')
    .select('subject, difficulty', { count: 'exact' })
    .limit(5)

  if (sampleProbe.error) {
    const parts = [
      `พบ ${matchedCount} ข้อ (subject='${normSubject}', difficulty='${normDifficulty}')`,
      rpcMessage ? `RPC: ${rpcMessage}` : null,
      `Supabase error: ${formatSupabaseError(sampleProbe.error)}`,
    ].filter(Boolean)
    return parts.join(' | ')
  }

  const totalVisible =
    typeof sampleProbe.count === 'number'
      ? sampleProbe.count
      : (sampleProbe.data?.length ?? 0)

  const samplePairs = Array.from(
    new Set(
      (sampleProbe.data ?? []).map(
        (r) => `${String(r.subject ?? 'null')}/${String(r.difficulty ?? 'null')}`,
      ),
    ),
  )

  const details: string[] = [
    `พบ ${matchedCount} ข้อ (subject='${normSubject}', difficulty='${normDifficulty}')`,
  ]
  if (rpcMessage) {
    details.push(`RPC: ${rpcMessage}`)
  }
  if (totalVisible === 0) {
    details.push(
      'ตารางมองเห็น 0 แถว (ตรวจสอบ RLS SELECT policy บนตาราง science_questions)',
    )
  } else {
    details.push(
      `ทั้งหมดในตารางที่อ่านได้ ${totalVisible} ข้อ${samplePairs.length > 0 ? ` (ตัวอย่าง: ${samplePairs.join(', ')})` : ''}`,
    )
  }
  return details.join(' | ')
}

/**
 * Fetches ALL matching question IDs (NO LIMIT 10!) from Supabase `science_questions`
 * or local bank, runs full-pool Fisher-Yates shuffle, and STRICTLY loads & validates
 * 10 complete playable questions BEFORE any credits are charged.
 */
async function drawShuffledBotQuestions(
  subject: ScienceSubject,
  difficulty: ScienceDifficulty,
): Promise<ScienceQuestion[]> {
  const normSubject = normalizeScienceSubject(subject)
  const normDifficulty = normalizeScienceDifficulty(difficulty)

  if (isSupabaseConfigured && supabase) {
    const allIds = await fetchAllMatchingQuestionIds(normSubject, normDifficulty)

    if (allIds.length < SCIENCE_TOTAL_QUESTIONS) {
      const diag = await diagnoseScienceQuestionsPool(
        normSubject,
        normDifficulty,
        allIds.length,
      )
      throw new Error(`SCIENCE_QUESTIONS_NOT_READY|${diag}`)
    }

    const shuffledIds = fisherYatesShuffle(allIds)
    const validated: ScienceQuestion[] = []
    const seenIds = new Set<string>()
    let cursor = 0
    const MAX_ATTEMPTS = 3

    // Fetch a small buffer (15 first, then top-up if any row has malformed options)
    // so we guarantee 10 complete, valid questions before charging any credits.
    for (
      let attempt = 0;
      attempt < MAX_ATTEMPTS &&
      validated.length < SCIENCE_TOTAL_QUESTIONS &&
      cursor < shuffledIds.length;
      attempt += 1
    ) {
      const remainingNeeded = SCIENCE_TOTAL_QUESTIONS - validated.length
      const batchSize = attempt === 0 ? Math.max(remainingNeeded + 5, 15) : remainingNeeded + 5
      const batchIds = shuffledIds.slice(cursor, cursor + batchSize)
      cursor += batchIds.length
      if (batchIds.length === 0) break

      const fetched = await fetchScienceQuestionsByIds(batchIds, {
        throwOnError: true,
        skipLocalCache: true,
      })
      for (const q of fetched) {
        const key = q.id.trim().toLowerCase()
        if (!seenIds.has(key) && isValidScienceQuestion(q)) {
          seenIds.add(key)
          validated.push(q)
          if (validated.length >= SCIENCE_TOTAL_QUESTIONS) break
        }
      }
    }

    if (validated.length < SCIENCE_TOTAL_QUESTIONS) {
      throw new Error(
        `SCIENCE_QUESTIONS_NOT_READY|โหลดข้อสอบที่สมบูรณ์ไม่ครบ ${SCIENCE_TOTAL_QUESTIONS} ข้อ (ได้ ${validated.length} ข้อ สำหรับ ${normSubject}/${normDifficulty}) — ไม่มีการหักเครดิต`,
      )
    }

    return validated.slice(0, SCIENCE_TOTAL_QUESTIONS)
  }

  // Local Preview Mode pool (full-pool Fisher-Yates)
  const pool =
    normDifficulty === 'special'
      ? SCIENCE_QUESTION_BANK.filter(
          (q) =>
            isValidScienceQuestion(q) &&
            q.subject === normSubject &&
            (q.difficulty === 'special' ||
              q.difficulty === 'medium' ||
              q.difficulty === 'hard'),
        )
      : SCIENCE_QUESTION_BANK.filter(
          (q) =>
            isValidScienceQuestion(q) &&
            q.subject === normSubject &&
            q.difficulty === normDifficulty,
        )

  const picked = fisherYatesShuffle(pool).slice(0, SCIENCE_TOTAL_QUESTIONS)
  if (picked.length < SCIENCE_TOTAL_QUESTIONS) {
    throw new Error(
      `SCIENCE_QUESTIONS_NOT_READY|พบข้อสอบในคลังตัวอย่างไม่ครบ ${SCIENCE_TOTAL_QUESTIONS} ข้อ (พบ ${picked.length} ข้อ สำหรับ ${normSubject}/${normDifficulty}) — ไม่มีการหักเครดิต`,
    )
  }
  return picked
}

/**
 * Starts an AI StudyBot Science Battle match (triggered automatically after 15s wait).
 * STRICT ORDER:
 *   1. Draw, fetch, and validate all 10 complete questions FIRST (0 credits charged on failure).
 *   2. Verify the caller hasn't cancelled/unmounted before charging.
 *   3. Atomically deduct exact stake ONLY after all 10 questions are 100% ready in memory.
 *   4. Stamp a brand-new `question_started_at = now()` right after charge so Q1 gets 100% timer.
 */
export async function startScienceBotMatch(
  userId: string,
  subject: ScienceSubject,
  difficulty: ScienceDifficulty,
  multiplier: ScienceMultiplier = 1,
  options?: {
    shouldAbortBeforeCharge?: () => boolean
    playerTier?: MembershipTier
  },
): Promise<{ game: ScienceGame; preloadedQuestions: ScienceQuestion[] }> {
  const normSubject = normalizeScienceSubject(subject)
  const normDifficulty = normalizeScienceDifficulty(difficulty)
  const diffCfg = getScienceDifficultyConfig(normDifficulty)
  const myStake = diffCfg.stake * multiplier

  // Step 1: Draw, fetch, and strictly validate all 10 complete questions FIRST (ZERO credits deducted yet!)
  const preloadedQuestions = await drawShuffledBotQuestions(
    normSubject,
    normDifficulty,
  )
  if (preloadedQuestions.length < SCIENCE_TOTAL_QUESTIONS) {
    throw new Error(
      `SCIENCE_QUESTIONS_NOT_READY|ได้ข้อสอบไม่ครบ ${SCIENCE_TOTAL_QUESTIONS} ข้อ (พบ ${preloadedQuestions.length} ข้อ) — ไม่มีการหักเครดิต`,
    )
  }

  // Step 2: Never deduct credits if user cancelled search or left screen while questions were loading
  if (options?.shouldAbortBeforeCharge?.()) {
    throw new Error('BOT_MATCH_ABORTED')
  }

  const pickedIds = preloadedQuestions.map((q) => q.id)

  // Step 3: Atomically verify & deduct stake ONLY NOW that all 10 questions are 100% ready
  await adjustBotMatchCredits(userId, -myStake)

  // Step 4: Defense-in-depth — if user unmounted/cancelled while credit RPC was in flight, refund immediately
  if (options?.shouldAbortBeforeCharge?.()) {
    await adjustBotMatchCredits(userId, myStake).catch(() => {})
    throw new Error('BOT_MATCH_ABORTED')
  }

  clearLocalScienceTimers()
  activeBotPlayerTier = options?.playerTier ?? 'free'
  activeBotQuestionsById = new Map(
    preloadedQuestions.map((q) => [q.id.trim().toLowerCase(), q]),
  )

  const botMultipliers: ScienceMultiplier[] = [1, 2, 3]
  const botMultiplier: ScienceMultiplier =
    botMultipliers[Math.floor(Math.random() * botMultipliers.length)] ?? 1

  // Step 5: Stamp a brand-new fresh Q1 start timestamp AFTER all async calls finish
  const nowIso = new Date().toISOString()
  const botGame: ScienceGame = {
    id: `bot-sci-${Date.now()}`,
    subject: normSubject,
    difficulty: normDifficulty,
    player_a_id: userId,
    player_b_id: STUDY_BOT_SCIENCE_ID,
    stake: diffCfg.stake,
    payout: diffCfg.payout,
    player1_multiplier: multiplier,
    player2_multiplier: botMultiplier,
    question_ids: pickedIds,
    current_question_index: 0,
    question_timeout_seconds: diffCfg.timeoutSeconds,
    question_started_at: nowIso,
    round_completed_at: null,
    player_a_score: 0,
    player_b_score: 0,
    player_a_total_ms: 0,
    player_b_total_ms: 0,
    player_a_answers: [],
    player_b_answers: [],
    status: 'playing',
    winner_id: null,
    end_reason: null,
    credits_deducted: true,
    settled: false,
    created_at: nowIso,
    updated_at: nowIso,
    finished_at: null,
  }
  activeBotOrLocalScienceGame = botGame
  scheduleBotScienceAnswer(botGame)
  return { game: botGame, preloadedQuestions }
}

// ---------------------------------------------------------------------------
// Public API (Supabase Real-time + Unified AI StudyBot & Local Preview)
// ---------------------------------------------------------------------------
export async function fetchActiveScienceGame(
  userId: string,
): Promise<ScienceGame | null> {
  if (
    activeBotOrLocalScienceGame &&
    isScienceBotGameId(activeBotOrLocalScienceGame.id) &&
    activeBotOrLocalScienceGame.status === 'playing' &&
    activeBotOrLocalScienceGame.player_a_id === userId
  ) {
    return activeBotOrLocalScienceGame
  }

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
    activeBotOrLocalScienceGame &&
    (activeBotOrLocalScienceGame.status === 'waiting' ||
      activeBotOrLocalScienceGame.status === 'playing') &&
    (activeBotOrLocalScienceGame.player_a_id === userId ||
      activeBotOrLocalScienceGame.player_b_id === userId)
  ) {
    return activeBotOrLocalScienceGame
  }
  return null
}

export async function fetchScienceGameById(
  gameId: string,
): Promise<ScienceGame | null> {
  if (isClientOnlyScienceGameId(gameId)) {
    if (activeBotOrLocalScienceGame && activeBotOrLocalScienceGame.id === gameId) {
      return activeBotOrLocalScienceGame
    }
    return null
  }

  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase
      .from('science_games')
      .select('*')
      .eq('id', gameId)
      .maybeSingle()

    if (error || !data) return null
    return normalizeScienceGameRow(data as Record<string, unknown>)
  }

  if (activeBotOrLocalScienceGame && activeBotOrLocalScienceGame.id === gameId) {
    return activeBotOrLocalScienceGame
  }
  return null
}

export async function fetchScienceQuestionsByIds(
  ids: string[],
  options?: { throwOnError?: boolean; skipLocalCache?: boolean },
): Promise<ScienceQuestion[]> {
  const cleanIds = parseQuestionIds(ids)
  if (cleanIds.length === 0) return []

  // If all requested IDs are already loaded in our active Bot memory cache, serve immediately without redundant network calls
  if (!options?.skipLocalCache && activeBotQuestionsById.size > 0) {
    const cached = cleanIds
      .map((id) => activeBotQuestionsById.get(id.toLowerCase()))
      .filter((q): q is ScienceQuestion => isValidScienceQuestion(q))
    if (cached.length === cleanIds.length) {
      return cached
    }
  }

  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase
      .from('science_questions')
      .select(SCIENCE_QUESTION_COLUMNS)
      .in('id', cleanIds)

    if (error) {
      console.error('[ScienceBattle] fetchScienceQuestionsByIds Supabase error:', error)
      if (options?.throwOnError) {
        throw new Error(
          `Supabase science_questions select error: ${formatSupabaseError(error)}`,
        )
      }
      return []
    }
    if (!data) return []

    const byId = new Map<string, ScienceQuestion>()
    for (const rawRow of data) {
      const row = rawRow as Record<string, unknown>
      const rawOpts = parseJsonArray(row.options)
      const optionsList = rawOpts
        .map((opt) => String(opt ?? '').trim())
        .filter((opt) => opt.length > 0)
      const normalizedId = String(row.id).trim().toLowerCase()
      const candidate: ScienceQuestion = {
        id: String(row.id).trim(),
        subject: normalizeScienceSubject(row.subject),
        difficulty: normalizeScienceDifficulty(row.difficulty),
        question: String(row.question ?? '').trim(),
        options: optionsList,
        correct_index: Number(row.correct_index ?? 0),
        explanation: String(row.explanation ?? ''),
      }
      if (isValidScienceQuestion(candidate)) {
        byId.set(normalizedId, candidate)
      }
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
    .filter((q): q is ScienceQuestion => isValidScienceQuestion(q))
}

export async function findOrCreateScienceMatch(
  userId: string,
  subject: ScienceSubject,
  difficulty: ScienceDifficulty,
  multiplier: ScienceMultiplier = 1,
): Promise<ScienceGame> {
  const normSubject = normalizeScienceSubject(subject)
  const normDifficulty = normalizeScienceDifficulty(difficulty)
  const diffCfg = getScienceDifficultyConfig(normDifficulty)
  const myStake = diffCfg.stake * multiplier

  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase.rpc('science_find_or_create_match', {
      p_subject: normSubject,
      p_difficulty: normDifficulty,
      p_multiplier: multiplier,
    })

    if (!error && data) {
      return normalizeScienceGameRow(data as Record<string, unknown>)
    }

    const rpcErrText = formatSupabaseError(error ?? 'ไม่สามารถเริ่มค้นหาคู่แข่งได้')
    console.error('[ScienceBattle] science_find_or_create_match error:', {
      p_subject: normSubject,
      p_difficulty: normDifficulty,
      p_multiplier: multiplier,
      error,
    })

    if (/INSUFFICIENT_CREDITS/i.test(rpcErrText)) {
      throw new Error('INSUFFICIENT_CREDITS')
    }

    // Verify directly against public.science_questions using exact columns & lowercase filters.
    // If >= 10 real questions exist (e.g. 210 physics/easy rows) despite an outdated/mismatched RPC,
    // recover cleanly instead of falsely blocking the user!
    const directIds = await fetchAllMatchingQuestionIds(normSubject, normDifficulty)

    if (directIds.length < SCIENCE_TOTAL_QUESTIONS) {
      const diag = await diagnoseScienceQuestionsPool(
        normSubject,
        normDifficulty,
        directIds.length,
        rpcErrText,
      )
      throw new Error(`SCIENCE_QUESTIONS_NOT_READY|${diag}`)
    }

    // Questions ARE confirmed present (>= 10)! Check credits & enter matchmaking directly.
    const credits = await fetchUserCredits(userId)
    if (credits < myStake) {
      throw new Error('INSUFFICIENT_CREDITS')
    }

    // Cancel any stale waiting rooms owned by this user
    await supabase
      .from('science_games')
      .update({
        status: 'cancelled',
        end_reason: 'cancelled',
        finished_at: new Date().toISOString(),
      })
      .eq('player_a_id', userId)
      .eq('status', 'waiting')

    // Try inserting a real waiting room in public.science_games
    const { data: insertedRoom, error: insertErr } = await supabase
      .from('science_games')
      .insert({
        subject: normSubject,
        difficulty: normDifficulty,
        player_a_id: userId,
        stake: diffCfg.stake,
        payout: diffCfg.payout,
        player1_multiplier: multiplier,
        question_timeout_seconds: diffCfg.timeoutSeconds,
        status: 'waiting',
      })
      .select('*')
      .single()

    if (!insertErr && insertedRoom) {
      return normalizeScienceGameRow(insertedRoom as Record<string, unknown>)
    }

    // If science_games has an older CHECK constraint (e.g. before 'special' or player1_multiplier),
    // smoothly enter a client-side waiting queue that auto-matches 🤖 StudyBot in 15s using the REAL
    // shuffled questions from Supabase `science_questions`.
    console.warn(
      '[ScienceBattle] Direct science_games insert fallback triggered:',
      insertErr?.message,
    )
    clearLocalScienceTimers()
    const nowIso = new Date().toISOString()
    const queuedRoom: ScienceGame = {
      id: `bot-queue-sci-${Date.now()}`,
      subject: normSubject,
      difficulty: normDifficulty,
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
    activeBotOrLocalScienceGame = queuedRoom
    return queuedRoom
  }

  // Local Preview Mode: enters 'waiting' queue; 15s countdown auto-spawns StudyBot cleanly
  const credits = await fetchUserCredits(userId)
  if (credits < myStake) {
    throw new Error('INSUFFICIENT_CREDITS')
  }

  clearLocalScienceTimers()
  const nowIso = new Date().toISOString()
  const waitingGame: ScienceGame = {
    id: `local-sci-${Date.now()}`,
    subject: normSubject,
    difficulty: normDifficulty,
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
  activeBotOrLocalScienceGame = waitingGame
  return waitingGame
}

export async function cancelScienceMatchmaking(gameId: string): Promise<boolean> {
  if (
    !isClientOnlyScienceGameId(gameId) &&
    isSupabaseConfigured &&
    supabase
  ) {
    const { data, error } = await supabase.rpc('science_cancel_matchmaking', {
      p_game_id: gameId,
    })
    if (!error) {
      return Boolean(data)
    }

    // Graceful direct update fallback if RPC is unavailable
    const { data: updated, error: updateErr } = await supabase
      .from('science_games')
      .update({
        status: 'cancelled',
        end_reason: 'cancelled',
        finished_at: new Date().toISOString(),
      })
      .eq('id', gameId)
      .eq('status', 'waiting')
      .select('id')

    if (updateErr) {
      throw mapScienceRpcError(updateErr)
    }
    return (updated?.length ?? 0) > 0
  }

  clearLocalScienceTimers()
  if (
    activeBotOrLocalScienceGame &&
    activeBotOrLocalScienceGame.id === gameId &&
    activeBotOrLocalScienceGame.status === 'waiting'
  ) {
    const nowIso = new Date().toISOString()
    activeBotOrLocalScienceGame = {
      ...activeBotOrLocalScienceGame,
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
  if (
    !isClientOnlyScienceGameId(gameId) &&
    isSupabaseConfigured &&
    supabase
  ) {
    const { data, error } = await supabase.rpc('science_submit_answer', {
      p_game_id: gameId,
      p_q_index: qIndex,
      p_choice_index: choiceIndex,
    })
    if (error || !data) {
      throw mapScienceRpcError(error ?? 'ไม่สามารถส่งคำตอบได้')
    }
    return normalizeScienceGameRow(data as Record<string, unknown>)
  }

  // Bot / Local match answer submission
  if (!activeBotOrLocalScienceGame || activeBotOrLocalScienceGame.id !== gameId) {
    throw new Error('GAME_NOT_FOUND')
  }
  if (
    activeBotOrLocalScienceGame.status !== 'playing' ||
    activeBotOrLocalScienceGame.current_question_index !== qIndex
  ) {
    return activeBotOrLocalScienceGame
  }
  if (activeBotOrLocalScienceGame.player_a_answers.some((a) => a.q_index === qIndex)) {
    return activeBotOrLocalScienceGame
  }

  const qId = activeBotOrLocalScienceGame.question_ids[qIndex] ?? ''
  const question = lookupBotQuestion(qId)
  const isCorrect = question ? choiceIndex === question.correct_index : false
  const startedMs =
    Date.parse(activeBotOrLocalScienceGame.question_started_at ?? '') || Date.now()
  const myEffectiveTimeoutMs = Math.round(
    getEffectiveGameTimeoutSeconds(
      activeBotOrLocalScienceGame.question_timeout_seconds,
      activeBotPlayerTier,
    ) * 1000,
  )
  const elapsedMs = Math.min(
    myEffectiveTimeoutMs,
    Math.max(150, Date.now() - startedMs),
  )

  const entry: ScienceAnswerEntry = {
    q_index: qIndex,
    choice_index: choiceIndex,
    is_correct: isCorrect,
    elapsed_ms: elapsedMs,
  }
  const botAnswered = activeBotOrLocalScienceGame.player_b_answers.some(
    (a) => a.q_index === qIndex,
  )
  const nowIso = new Date().toISOString()
  const nextGame: ScienceGame = {
    ...activeBotOrLocalScienceGame,
    player_a_answers: [...activeBotOrLocalScienceGame.player_a_answers, entry],
    player_a_score: activeBotOrLocalScienceGame.player_a_score + (isCorrect ? 1 : 0),
    player_a_total_ms: activeBotOrLocalScienceGame.player_a_total_ms + elapsedMs,
    round_completed_at: botAnswered
      ? activeBotOrLocalScienceGame.round_completed_at ?? nowIso
      : activeBotOrLocalScienceGame.round_completed_at,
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
  if (
    !isClientOnlyScienceGameId(gameId) &&
    isSupabaseConfigured &&
    supabase
  ) {
    const { data, error } = await supabase.rpc('science_advance_question', {
      p_game_id: gameId,
      p_q_index: qIndex,
    })
    if (error || !data) {
      throw mapScienceRpcError(error ?? 'ไม่สามารถเลื่อนไปยังข้อถัดไปได้')
    }
    return normalizeScienceGameRow(data as Record<string, unknown>)
  }

  if (!activeBotOrLocalScienceGame || activeBotOrLocalScienceGame.id !== gameId) {
    throw new Error('GAME_NOT_FOUND')
  }
  if (
    activeBotOrLocalScienceGame.status !== 'playing' ||
    activeBotOrLocalScienceGame.current_question_index !== qIndex
  ) {
    return activeBotOrLocalScienceGame
  }

  clearLocalScienceTimers()
  const baseTimeoutMs = activeBotOrLocalScienceGame.question_timeout_seconds * 1000
  const playerATimeoutMs = Math.round(
    getEffectiveGameTimeoutSeconds(
      activeBotOrLocalScienceGame.question_timeout_seconds,
      activeBotPlayerTier,
    ) * 1000,
  )
  let aAnswers = [...activeBotOrLocalScienceGame.player_a_answers]
  let bAnswers = [...activeBotOrLocalScienceGame.player_b_answers]
  let aTotalMs = activeBotOrLocalScienceGame.player_a_total_ms
  let bTotalMs = activeBotOrLocalScienceGame.player_b_total_ms

  if (!aAnswers.some((a) => a.q_index === qIndex)) {
    aAnswers = [
      ...aAnswers,
      {
        q_index: qIndex,
        choice_index: -1,
        is_correct: false,
        elapsed_ms: playerATimeoutMs,
      },
    ]
    aTotalMs += playerATimeoutMs
  }
  if (!bAnswers.some((a) => a.q_index === qIndex)) {
    bAnswers = [
      ...bAnswers,
      {
        q_index: qIndex,
        choice_index: -1,
        is_correct: false,
        elapsed_ms: baseTimeoutMs,
      },
    ]
    bTotalMs += baseTimeoutMs
  }

  const nowIso = new Date().toISOString()
  const totalQ = activeBotOrLocalScienceGame.question_ids.length || SCIENCE_TOTAL_QUESTIONS

  if (qIndex + 1 < totalQ) {
    const nextRound: ScienceGame = {
      ...activeBotOrLocalScienceGame,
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
    scheduleBotScienceAnswer(nextRound)
    return nextRound
  }

  // Final scoring & real credit settlement (using player's own chosen multiplier!)
  let winnerId: string | null = null
  let endReason: 'win' | 'draw' = 'draw'
  if (activeBotOrLocalScienceGame.player_a_score > activeBotOrLocalScienceGame.player_b_score) {
    winnerId = userId
    endReason = 'win'
  } else if (activeBotOrLocalScienceGame.player_b_score > activeBotOrLocalScienceGame.player_a_score) {
    winnerId = STUDY_BOT_SCIENCE_ID
    endReason = 'win'
  } else if (aTotalMs < bTotalMs) {
    winnerId = userId
    endReason = 'win'
  } else if (bTotalMs < aTotalMs) {
    winnerId = STUDY_BOT_SCIENCE_ID
    endReason = 'win'
  }

  if (endReason === 'win' && winnerId === userId) {
    await adjustBotMatchCredits(
      userId,
      activeBotOrLocalScienceGame.payout * activeBotOrLocalScienceGame.player1_multiplier,
    ).catch(() => {})
  } else if (endReason === 'draw') {
    await adjustBotMatchCredits(
      userId,
      activeBotOrLocalScienceGame.stake * activeBotOrLocalScienceGame.player1_multiplier,
    ).catch(() => {})
  }

  const finished: ScienceGame = {
    ...activeBotOrLocalScienceGame,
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
  if (
    !isClientOnlyScienceGameId(gameId) &&
    isSupabaseConfigured &&
    supabase
  ) {
    const { data, error } = await supabase.rpc('science_forfeit_game', {
      p_game_id: gameId,
    })
    if (error || !data) {
      throw mapScienceRpcError(error ?? 'ไม่สามารถยอมแพ้ได้')
    }
    return normalizeScienceGameRow(data as Record<string, unknown>)
  }

  clearLocalScienceTimers()
  if (!activeBotOrLocalScienceGame || activeBotOrLocalScienceGame.id !== gameId) {
    throw new Error('GAME_NOT_FOUND')
  }
  const nowIso = new Date().toISOString()
  const finished: ScienceGame = {
    ...activeBotOrLocalScienceGame,
    status: 'finished',
    winner_id: STUDY_BOT_SCIENCE_ID,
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
  if (
    !isClientOnlyScienceGameId(gameId) &&
    isSupabaseConfigured &&
    supabase
  ) {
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
