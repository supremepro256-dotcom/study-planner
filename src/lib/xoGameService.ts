import type { RealtimeChannel } from '@supabase/supabase-js'
import type {
  MembershipTier,
  RealtimeConnectionState,
  UserProfile,
  XoCell,
  XoGame,
  XoMultiplier,
  XoPlayerBrief,
  XoSymbol,
} from '../types'
import { translateErrorMessage } from './authErrors'
import { resolveHabitSlots } from './dailyRoutines'
import { adjustBotMatchCredits, fetchUserCredits } from './dataService'
import { getLocalDateString } from './date'
import {
  consumeXoBotEntry,
  fetchProfileEconomy,
  getXoQuotaStatus,
} from './economyService'
import { normalizeUnlockedGrammarModes } from './grammarService'
import {
  getBotAccuracyMultiplier,
  getEffectiveGameTimeoutSeconds,
  normalizeBillingCycle,
  normalizeMembershipTier,
} from './membership'
import { isSupabaseConfigured, supabase } from './supabase'

export interface XoMultiplierTier {
  multiplier: XoMultiplier
  stake: number
  payout: number
  labelTh: string
  labelEn: string
  badgeTh: string
  badgeEn: string
}

export const XO_MULTIPLIER_TIERS: XoMultiplierTier[] = [
  {
    multiplier: 1,
    stake: 5,
    payout: 10,
    labelTh: '1x (ปกติ)',
    labelEn: '1x (Normal)',
    badgeTh: 'เริ่มต้น',
    badgeEn: 'Classic',
  },
  {
    multiplier: 2,
    stake: 10,
    payout: 20,
    labelTh: '2x',
    labelEn: '2x',
    badgeTh: 'ยอดนิยม',
    badgeEn: 'Popular',
  },
  {
    multiplier: 3,
    stake: 15,
    payout: 30,
    labelTh: '3x',
    labelEn: '3x',
    badgeTh: 'ท้าทาย',
    badgeEn: 'Bold',
  },
  {
    multiplier: 5,
    stake: 25,
    payout: 50,
    labelTh: '5x',
    labelEn: '5x',
    badgeTh: 'เดิมพันสูง',
    badgeEn: 'High Stakes',
  },
  {
    multiplier: 10,
    stake: 50,
    payout: 100,
    labelTh: '10x',
    labelEn: '10x',
    badgeTh: 'แจ็คพอต',
    badgeEn: 'Jackpot',
  },
]

export const XO_TURN_TIMEOUT_SECONDS = 10

export const XO_WIN_LINES: ReadonlyArray<[number, number, number]> = [
  [0, 1, 2],
  [3, 4, 5],
  [6, 7, 8],
  [0, 3, 6],
  [1, 4, 7],
  [2, 5, 8],
  [0, 4, 8],
  [2, 4, 6],
]

export function getXoWinningLine(
  board: XoCell[],
): { symbol: XoSymbol; line: [number, number, number] } | null {
  for (const line of XO_WIN_LINES) {
    const [a, b, c] = line
    const cell = board[a]
    if ((cell === 'X' || cell === 'O') && cell === board[b] && cell === board[c]) {
      return { symbol: cell, line }
    }
  }
  return null
}

function parsePgBoardArray(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return raw.map((item) => String(item ?? '').trim())
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim()
    if (trimmed.startsWith('[')) {
      try {
        const parsed: unknown = JSON.parse(trimmed)
        if (Array.isArray(parsed)) {
          return parsed.map((item) => String(item ?? '').trim())
        }
      } catch {
        // fall through
      }
    }
    if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
      return trimmed
        .slice(1, -1)
        .split(',')
        .map((item) => item.trim().replace(/^["']|["']$/g, ''))
    }
  }
  return []
}

export function normalizeXoGameRow(raw: Record<string, unknown>): XoGame {
  const rawBoard = parsePgBoardArray(raw.board)
  const board: XoCell[] = Array.from({ length: 9 }, (_, i) => {
    const val = rawBoard[i]
    return val === 'X' || val === 'O' ? val : ''
  })
  const multNum = Number(raw.multiplier)
  const multiplier: XoMultiplier =
    multNum === 2 || multNum === 3 || multNum === 5 || multNum === 10
      ? multNum
      : 1

  const rawStatus = String(raw.status ?? 'waiting')
  const status: XoGame['status'] =
    rawStatus === 'playing' || rawStatus === 'active'
      ? 'playing'
      : rawStatus === 'finished' || rawStatus === 'cancelled'
        ? rawStatus
        : 'waiting'

  return {
    id: String(raw.id),
    player_x_id: String(raw.player_x_id),
    player_o_id: raw.player_o_id ? String(raw.player_o_id) : null,
    multiplier,
    stake: Number(raw.stake ?? multiplier * 5),
    payout: Number(raw.payout ?? multiplier * 10),
    board,
    current_turn: raw.current_turn === 'O' ? 'O' : 'X',
    status,
    winner_id: raw.winner_id ? String(raw.winner_id) : null,
    winner_symbol:
      raw.winner_symbol === 'X' ||
      raw.winner_symbol === 'O' ||
      raw.winner_symbol === 'DRAW'
        ? raw.winner_symbol
        : null,
    end_reason:
      raw.end_reason === 'win' ||
      raw.end_reason === 'draw' ||
      raw.end_reason === 'timeout' ||
      raw.end_reason === 'forfeit' ||
      raw.end_reason === 'cancelled'
        ? raw.end_reason
        : null,
    turn_timeout_seconds: Number(
      raw.turn_timeout_seconds ?? XO_TURN_TIMEOUT_SECONDS,
    ),
    turn_started_at: raw.turn_started_at ? String(raw.turn_started_at) : null,
    move_count: Number(raw.move_count ?? 0),
    credits_deducted: Boolean(raw.credits_deducted),
    settled: Boolean(raw.settled),
    created_at: String(raw.created_at ?? new Date().toISOString()),
    updated_at: String(raw.updated_at ?? new Date().toISOString()),
    finished_at: raw.finished_at ? String(raw.finished_at) : null,
  }
}

function mapXoRpcError(message: string): Error {
  if (/INSUFFICIENT_CREDITS/i.test(message)) {
    return new Error('INSUFFICIENT_CREDITS')
  }
  if (/XO_QUOTA_EXHAUSTED/i.test(message)) {
    return new Error('XO_QUOTA_EXHAUSTED')
  }
  if (/NOT_YOUR_TURN/i.test(message)) {
    return new Error('NOT_YOUR_TURN')
  }
  if (/CELL_OCCUPIED/i.test(message)) {
    return new Error('CELL_OCCUPIED')
  }
  if (/Could not find the function|xo_games/i.test(message)) {
    return new Error('XO_SCHEMA_NOT_READY')
  }
  return new Error(translateErrorMessage(message))
}

// ---------------------------------------------------------------------------
// AI StudyBot Engine (works in BOTH Supabase 15s auto-fallback & Local Preview)
// ---------------------------------------------------------------------------
export const STUDY_BOT_ID = 'study-bot-ai'
export const XO_BOT_FALLBACK_SECONDS = 15

export const STUDY_BOT_PROFILE: XoPlayerBrief = {
  id: STUDY_BOT_ID,
  display_name: '🤖 StudyBot',
  avatar_url: null,
  friend_code: 'BOT-AI',
}

export function isXoBotGameId(gameId: string | null | undefined): boolean {
  return Boolean(gameId && gameId.startsWith('bot-xo-'))
}

let activeBotOrLocalXoGame: XoGame | null = null
let activeXoBotHumanTier: MembershipTier = 'free'
let botXoMoveTimer: number | null = null
const localGameListeners = new Set<(game: XoGame) => void>()

function emitLocalGame(game: XoGame): void {
  activeBotOrLocalXoGame = game
  for (const listener of localGameListeners) {
    listener(game)
  }
}

/**
 * Balanced XO AI: blocks obvious threats (~82%) and takes winning moves (~85%),
 * scaled relatively by player's active membership tier (Study Plus: *0.90, Study Pro: *0.80).
 */
function pickBalancedXoBotCell(
  board: XoCell[],
  botSymbol: XoSymbol,
  playerTier: MembershipTier = 'free',
): number {
  const humanSymbol: XoSymbol = botSymbol === 'O' ? 'X' : 'O'
  const empty = board
    .map((c, idx) => (c === '' ? idx : -1))
    .filter((idx) => idx !== -1)
  if (empty.length === 0) return -1

  const accuracyMult = getBotAccuracyMultiplier(playerTier)

  // 1. Take immediate winning square most of the time (85% * mult)
  if (Math.random() < 0.85 * accuracyMult) {
    for (const idx of empty) {
      const copy = [...board]
      copy[idx] = botSymbol
      if (getXoWinningLine(copy)) return idx
    }
  }

  // 2. Block human's immediate winning threat (82% * mult)
  if (Math.random() < 0.82 * accuracyMult) {
    for (const idx of empty) {
      const copy = [...board]
      copy[idx] = humanSymbol
      if (getXoWinningLine(copy)) return idx
    }
  }

  // 3. Balanced strategic preference (center / corners 55% * mult)
  if (Math.random() < 0.55 * accuracyMult) {
    if (board[4] === '') return 4
    const openCorners = [0, 2, 6, 8].filter((c) => board[c] === '')
    if (openCorners.length > 0) {
      return openCorners[Math.floor(Math.random() * openCorners.length)]
    }
  }

  return empty[Math.floor(Math.random() * empty.length)]
}

function clearLocalTimers(): void {
  if (botXoMoveTimer !== null) {
    window.clearTimeout(botXoMoveTimer)
    botXoMoveTimer = null
  }
}

function scheduleBotXoTurn(game: XoGame, humanUserId: string): void {
  if (botXoMoveTimer !== null) {
    window.clearTimeout(botXoMoveTimer)
    botXoMoveTimer = null
  }
  if (game.status !== 'playing' || game.current_turn !== 'O') return

  // StudyBot thinks 1–3 seconds per turn
  const thinkDelayMs = 1000 + Math.floor(Math.random() * 2000)

  botXoMoveTimer = window.setTimeout(() => {
    botXoMoveTimer = null
    if (
      !activeBotOrLocalXoGame ||
      activeBotOrLocalXoGame.id !== game.id ||
      activeBotOrLocalXoGame.status !== 'playing' ||
      activeBotOrLocalXoGame.current_turn !== 'O'
    ) {
      return
    }
    const cell = pickBalancedXoBotCell(
      activeBotOrLocalXoGame.board,
      'O',
      activeXoBotHumanTier,
    )
    if (cell === -1) return

    const nextBoard: XoCell[] = [...activeBotOrLocalXoGame.board]
    nextBoard[cell] = 'O'
    const nowIso = new Date().toISOString()
    const win = getXoWinningLine(nextBoard)
    const isDraw = !win && nextBoard.every((c) => c !== '')

    if (win) {
      emitLocalGame({
        ...activeBotOrLocalXoGame,
        board: nextBoard,
        status: 'finished',
        winner_id: STUDY_BOT_ID,
        winner_symbol: 'O',
        end_reason: 'win',
        move_count: activeBotOrLocalXoGame.move_count + 1,
        settled: true,
        updated_at: nowIso,
        finished_at: nowIso,
      })
    } else if (isDraw) {
      const drawStake = activeBotOrLocalXoGame.stake
      const drawGame: XoGame = {
        ...activeBotOrLocalXoGame,
        board: nextBoard,
        status: 'finished',
        winner_id: null,
        winner_symbol: 'DRAW',
        end_reason: 'draw',
        move_count: activeBotOrLocalXoGame.move_count + 1,
        settled: true,
        updated_at: nowIso,
        finished_at: nowIso,
      }
      // Refund full entry stake back to player's real balance on draw
      void adjustBotMatchCredits(humanUserId, drawStake)
        .catch(() => {})
        .finally(() => {
          emitLocalGame(drawGame)
        })
    } else {
      emitLocalGame({
        ...activeBotOrLocalXoGame,
        board: nextBoard,
        current_turn: 'X',
        turn_started_at: nowIso,
        move_count: activeBotOrLocalXoGame.move_count + 1,
        updated_at: nowIso,
      })
    }
  }, thinkDelayMs)
}

/**
 * Starts an AI StudyBot XO match (triggered automatically if no human matches within 15s).
 * Deducts entry stake AND 1 daily/bonus quota (for 5x/10x) atomically, identically to PvP.
 */
export async function startXoBotMatch(
  userId: string,
  multiplier: XoMultiplier,
  playerTier: MembershipTier = 'free',
): Promise<XoGame> {
  const stake = multiplier * 5
  const payout = multiplier * 10

  // Atomically verify & deduct stake + 5x/10x quota before starting
  await consumeXoBotEntry(userId, multiplier)

  clearLocalTimers()
  activeXoBotHumanTier = playerTier
  const nowIso = new Date().toISOString()
  const botGame: XoGame = {
    id: `bot-xo-${Date.now()}`,
    player_x_id: userId,
    player_o_id: STUDY_BOT_ID,
    multiplier,
    stake,
    payout,
    board: ['', '', '', '', '', '', '', '', ''],
    current_turn: 'X',
    status: 'playing',
    winner_id: null,
    winner_symbol: null,
    end_reason: null,
    turn_timeout_seconds: XO_TURN_TIMEOUT_SECONDS,
    turn_started_at: nowIso,
    move_count: 0,
    credits_deducted: true,
    settled: false,
    created_at: nowIso,
    updated_at: nowIso,
    finished_at: null,
  }
  activeBotOrLocalXoGame = botGame
  return botGame
}

// ---------------------------------------------------------------------------
// Public API (Supabase Real-time + Unified AI Bot & Local Preview)
// ---------------------------------------------------------------------------
export async function fetchActiveXoGame(userId: string): Promise<XoGame | null> {
  if (
    activeBotOrLocalXoGame &&
    isXoBotGameId(activeBotOrLocalXoGame.id) &&
    activeBotOrLocalXoGame.status === 'playing' &&
    activeBotOrLocalXoGame.player_x_id === userId
  ) {
    return activeBotOrLocalXoGame
  }

  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase
      .from('xo_games')
      .select('*')
      .in('status', ['waiting', 'playing'])
      .or(`player_x_id.eq.${userId},player_o_id.eq.${userId}`)
      .order('updated_at', { ascending: false })
      .limit(1)
      .maybeSingle()

    if (error || !data) return null
    return normalizeXoGameRow(data as Record<string, unknown>)
  }

  if (
    activeBotOrLocalXoGame &&
    (activeBotOrLocalXoGame.status === 'waiting' ||
      activeBotOrLocalXoGame.status === 'playing') &&
    (activeBotOrLocalXoGame.player_x_id === userId ||
      activeBotOrLocalXoGame.player_o_id === userId)
  ) {
    return activeBotOrLocalXoGame
  }
  return null
}

export async function fetchXoPlayerProfile(
  playerId: string,
): Promise<XoPlayerBrief | null> {
  if (!playerId) return null
  if (playerId === STUDY_BOT_ID) {
    return STUDY_BOT_PROFILE
  }
  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase
      .from('profiles')
      .select('id, display_name, avatar_url, friend_code')
      .eq('id', playerId)
      .maybeSingle()
    if (error || !data) return null
    return {
      id: String(data.id),
      display_name: String(data.display_name || 'ผู้เล่น'),
      avatar_url: (data.avatar_url as string | null) ?? null,
      friend_code: (data.friend_code as string | null) ?? null,
    }
  }

  return null
}

export async function findOrCreateXoMatch(
  userId: string,
  multiplier: XoMultiplier,
): Promise<XoGame> {
  const today = getLocalDateString()

  if (isSupabaseConfigured && supabase) {
    let { data, error } = await supabase.rpc('xo_find_or_create_match', {
      p_multiplier: multiplier,
      p_local_date: today,
    })

    // Fallback to legacy 1-arg RPC signature if migration hasn't been executed yet
    if (
      error &&
      /Could not find the function.*xo_find_or_create_match/i.test(error.message)
    ) {
      const legacy = await supabase.rpc('xo_find_or_create_match', {
        p_multiplier: multiplier,
      })
      data = legacy.data
      error = legacy.error
    }

    if (error || !data) {
      throw mapXoRpcError(error?.message ?? 'ไม่สามารถเริ่มค้นหาคู่แข่งได้')
    }
    return normalizeXoGameRow(data as Record<string, unknown>)
  }

  // Local Preview Mode: check credits & 5x/10x daily quota before entering 'waiting'
  const stake = multiplier * 5
  const payout = multiplier * 10
  const currentCredits = await fetchUserCredits(userId)
  if (currentCredits < stake) {
    throw new Error('INSUFFICIENT_CREDITS')
  }
  if (multiplier === 5 || multiplier === 10) {
    const econ = await fetchProfileEconomy(userId)
    const quota = getXoQuotaStatus(econ, multiplier, today)
    if (quota.totalRemaining <= 0) {
      throw new Error('XO_QUOTA_EXHAUSTED')
    }
  }

  clearLocalTimers()
  const nowIso = new Date().toISOString()
  const waitingGame: XoGame = {
    id: `local-xo-${Date.now()}`,
    player_x_id: userId,
    player_o_id: null,
    multiplier,
    stake,
    payout,
    board: ['', '', '', '', '', '', '', '', ''],
    current_turn: 'X',
    status: 'waiting',
    winner_id: null,
    winner_symbol: null,
    end_reason: null,
    turn_timeout_seconds: XO_TURN_TIMEOUT_SECONDS,
    turn_started_at: null,
    move_count: 0,
    credits_deducted: false,
    settled: false,
    created_at: nowIso,
    updated_at: nowIso,
    finished_at: null,
  }
  activeBotOrLocalXoGame = waitingGame
  return waitingGame
}

export async function cancelXoMatchmaking(gameId: string): Promise<boolean> {
  if (!gameId.startsWith('local-xo-') && !isXoBotGameId(gameId) && isSupabaseConfigured && supabase) {
    const { data, error } = await supabase.rpc('xo_cancel_matchmaking', {
      p_game_id: gameId,
    })
    if (error) {
      throw mapXoRpcError(error.message)
    }
    return Boolean(data)
  }

  clearLocalTimers()
  if (
    activeBotOrLocalXoGame &&
    activeBotOrLocalXoGame.id === gameId &&
    activeBotOrLocalXoGame.status === 'waiting'
  ) {
    const nowIso = new Date().toISOString()
    activeBotOrLocalXoGame = {
      ...activeBotOrLocalXoGame,
      status: 'cancelled',
      end_reason: 'cancelled',
      updated_at: nowIso,
      finished_at: nowIso,
    }
    return true
  }
  return false
}

export async function makeXoMove(
  gameId: string,
  cellIndex: number,
  userId: string,
): Promise<XoGame> {
  if (!isXoBotGameId(gameId) && !gameId.startsWith('local-xo-') && isSupabaseConfigured && supabase) {
    const { data, error } = await supabase.rpc('xo_make_move', {
      p_game_id: gameId,
      p_cell: cellIndex,
    })
    if (error || !data) {
      throw mapXoRpcError(error?.message ?? 'ไม่สามารถเดินหมากได้')
    }
    return normalizeXoGameRow(data as Record<string, unknown>)
  }

  // Bot / Local match move
  if (!activeBotOrLocalXoGame || activeBotOrLocalXoGame.id !== gameId) {
    throw new Error('GAME_NOT_FOUND')
  }
  if (activeBotOrLocalXoGame.status !== 'playing') return activeBotOrLocalXoGame
  if (activeBotOrLocalXoGame.current_turn !== 'X' || activeBotOrLocalXoGame.player_x_id !== userId) {
    throw new Error('NOT_YOUR_TURN')
  }
  if (activeBotOrLocalXoGame.board[cellIndex] !== '') {
    throw new Error('CELL_OCCUPIED')
  }

  const nextBoard: XoCell[] = [...activeBotOrLocalXoGame.board]
  nextBoard[cellIndex] = 'X'
  const nowIso = new Date().toISOString()
  const win = getXoWinningLine(nextBoard)
  const isDraw = !win && nextBoard.every((c) => c !== '')

  if (win) {
    await adjustBotMatchCredits(userId, activeBotOrLocalXoGame.payout).catch(() => {})
    const finished: XoGame = {
      ...activeBotOrLocalXoGame,
      board: nextBoard,
      status: 'finished',
      winner_id: userId,
      winner_symbol: 'X',
      end_reason: 'win',
      move_count: activeBotOrLocalXoGame.move_count + 1,
      settled: true,
      updated_at: nowIso,
      finished_at: nowIso,
    }
    emitLocalGame(finished)
    return finished
  }

  if (isDraw) {
    await adjustBotMatchCredits(userId, activeBotOrLocalXoGame.stake).catch(() => {})
    const finished: XoGame = {
      ...activeBotOrLocalXoGame,
      board: nextBoard,
      status: 'finished',
      winner_id: null,
      winner_symbol: 'DRAW',
      end_reason: 'draw',
      move_count: activeBotOrLocalXoGame.move_count + 1,
      settled: true,
      updated_at: nowIso,
      finished_at: nowIso,
    }
    emitLocalGame(finished)
    return finished
  }

  const nextGame: XoGame = {
    ...activeBotOrLocalXoGame,
    board: nextBoard,
    current_turn: 'O',
    turn_started_at: nowIso,
    move_count: activeBotOrLocalXoGame.move_count + 1,
    updated_at: nowIso,
  }
  emitLocalGame(nextGame)
  scheduleBotXoTurn(nextGame, userId)
  return nextGame
}

export async function claimXoTimeout(
  gameId: string,
  userId: string,
): Promise<XoGame> {
  if (!isXoBotGameId(gameId) && !gameId.startsWith('local-xo-') && isSupabaseConfigured && supabase) {
    const { data, error } = await supabase.rpc('xo_claim_timeout', {
      p_game_id: gameId,
    })
    if (error || !data) {
      throw mapXoRpcError(error?.message ?? 'ไม่สามารถตรวจสอบเวลาหมดได้')
    }
    return normalizeXoGameRow(data as Record<string, unknown>)
  }

  if (!activeBotOrLocalXoGame || activeBotOrLocalXoGame.id !== gameId) {
    throw new Error('GAME_NOT_FOUND')
  }
  if (activeBotOrLocalXoGame.status !== 'playing') return activeBotOrLocalXoGame

  // Respect exact membership turn time bonus (11.5s for Study Plus, 13s for Study Pro) on player's own turn
  const baseLimit =
    activeBotOrLocalXoGame.turn_timeout_seconds || XO_TURN_TIMEOUT_SECONDS
  const effectiveLimit =
    activeBotOrLocalXoGame.current_turn === 'X'
      ? getEffectiveGameTimeoutSeconds(baseLimit, activeXoBotHumanTier)
      : baseLimit
  const turnStartMs = Date.parse(activeBotOrLocalXoGame.turn_started_at ?? '')
  if (!Number.isNaN(turnStartMs) && Date.now() - turnStartMs < effectiveLimit * 1000 - 150) {
    return activeBotOrLocalXoGame
  }

  clearLocalTimers()
  const nowIso = new Date().toISOString()
  const winnerIsX = activeBotOrLocalXoGame.current_turn === 'O'
  const winnerId = winnerIsX ? userId : STUDY_BOT_ID
  if (winnerIsX) {
    await adjustBotMatchCredits(userId, activeBotOrLocalXoGame.payout).catch(() => {})
  }
  const finished: XoGame = {
    ...activeBotOrLocalXoGame,
    status: 'finished',
    winner_id: winnerId,
    winner_symbol: winnerIsX ? 'X' : 'O',
    end_reason: 'timeout',
    settled: true,
    updated_at: nowIso,
    finished_at: nowIso,
  }
  emitLocalGame(finished)
  return finished
}

export async function forfeitXoGame(gameId: string): Promise<XoGame> {
  if (!isXoBotGameId(gameId) && !gameId.startsWith('local-xo-') && isSupabaseConfigured && supabase) {
    const { data, error } = await supabase.rpc('xo_forfeit_game', {
      p_game_id: gameId,
    })
    if (error || !data) {
      throw mapXoRpcError(error?.message ?? 'ไม่สามารถยอมแพ้ได้')
    }
    return normalizeXoGameRow(data as Record<string, unknown>)
  }

  clearLocalTimers()
  if (!activeBotOrLocalXoGame || activeBotOrLocalXoGame.id !== gameId) {
    throw new Error('GAME_NOT_FOUND')
  }
  const nowIso = new Date().toISOString()
  const finished: XoGame = {
    ...activeBotOrLocalXoGame,
    status: 'finished',
    winner_id: STUDY_BOT_ID,
    winner_symbol: 'O',
    end_reason: 'forfeit',
    settled: true,
    updated_at: nowIso,
    finished_at: nowIso,
  }
  emitLocalGame(finished)
  return finished
}

const XO_STATUS_RANK: Record<XoGame['status'], number> = {
  waiting: 0,
  playing: 1,
  finished: 2,
  cancelled: 2,
}

export function isXoGameStateNewerOrEqual(
  prev: XoGame | null,
  incoming: XoGame,
): boolean {
  if (!prev || prev.id !== incoming.id) return true
  const prevRank = XO_STATUS_RANK[prev.status]
  const nextRank = XO_STATUS_RANK[incoming.status]
  if (nextRank !== prevRank) return nextRank > prevRank
  if (incoming.move_count !== prev.move_count) {
    return incoming.move_count > prev.move_count
  }
  const prevTs = Date.parse(prev.updated_at || '') || 0
  const nextTs = Date.parse(incoming.updated_at || '') || 0
  return nextTs >= prevTs
}

export function buildOptimisticXoMove(
  game: XoGame,
  cellIndex: number,
  userId: string,
): XoGame | null {
  if (game.status !== 'playing') return null
  if (cellIndex < 0 || cellIndex > 8 || game.board[cellIndex] !== '') return null
  const mySymbol: XoSymbol | null =
    game.player_x_id === userId
      ? 'X'
      : game.player_o_id === userId
        ? 'O'
        : null
  if (!mySymbol || game.current_turn !== mySymbol) return null

  const nextBoard: XoCell[] = [...game.board]
  nextBoard[cellIndex] = mySymbol
  const nowIso = new Date().toISOString()
  const win = getXoWinningLine(nextBoard)
  const isDraw = !win && nextBoard.every((c) => c !== '')

  if (win) {
    return {
      ...game,
      board: nextBoard,
      status: 'finished',
      winner_id: userId,
      winner_symbol: mySymbol,
      end_reason: 'win',
      move_count: game.move_count + 1,
      updated_at: nowIso,
      finished_at: nowIso,
    }
  }
  if (isDraw) {
    return {
      ...game,
      board: nextBoard,
      status: 'finished',
      winner_id: null,
      winner_symbol: 'DRAW',
      end_reason: 'draw',
      move_count: game.move_count + 1,
      updated_at: nowIso,
      finished_at: nowIso,
    }
  }
  return {
    ...game,
    board: nextBoard,
    current_turn: mySymbol === 'X' ? 'O' : 'X',
    turn_started_at: nowIso,
    move_count: game.move_count + 1,
    updated_at: nowIso,
  }
}

export async function fetchXoGameById(gameId: string): Promise<XoGame | null> {
  if (isXoBotGameId(gameId) || gameId.startsWith('local-xo-')) {
    if (activeBotOrLocalXoGame && activeBotOrLocalXoGame.id === gameId) {
      return activeBotOrLocalXoGame
    }
    return null
  }

  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase
      .from('xo_games')
      .select('*')
      .eq('id', gameId)
      .maybeSingle()

    if (error || !data) return null
    return normalizeXoGameRow(data as Record<string, unknown>)
  }

  if (activeBotOrLocalXoGame && activeBotOrLocalXoGame.id === gameId) {
    return activeBotOrLocalXoGame
  }
  return null
}

export interface XoOptimisticMovePayload {
  gameId: string
  cellIndex: number
  symbol: XoSymbol
  playerId: string
  game: XoGame
}

export interface XoRoomConnection {
  broadcastMove: (payload: XoOptimisticMovePayload) => void
  broadcastGameState: (game: XoGame) => void
  unsubscribe: () => void
}

export function connectXoGameRoom(
  gameId: string,
  callbacks: {
    onGameUpdate: (game: XoGame, source: 'broadcast' | 'postgres' | 'poll') => void
    onConnectionChange?: (state: RealtimeConnectionState) => void
  },
): XoRoomConnection {
  if (
    !isXoBotGameId(gameId) &&
    !gameId.startsWith('local-xo-') &&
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
        // Keep queue bounded while waiting for SUBSCRIBED handshake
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
      void fetchXoGameById(gameId)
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
        .channel(`xo-room-${gameId}`, {
          config: { broadcast: { self: false, ack: false } },
        })
        .on('broadcast', { event: 'xo_move' }, (msg) => {
          if (disposed) return
          const raw = (msg.payload as { game?: Record<string, unknown> } | null)
            ?.game
          if (raw) {
            callbacks.onGameUpdate(normalizeXoGameRow(raw), 'broadcast')
          }
        })
        .on('broadcast', { event: 'xo_state' }, (msg) => {
          if (disposed) return
          const raw = (msg.payload as { game?: Record<string, unknown> } | null)
            ?.game
          if (raw) {
            callbacks.onGameUpdate(normalizeXoGameRow(raw), 'broadcast')
          }
        })
        .on(
          'postgres_changes',
          {
            event: 'UPDATE',
            schema: 'public',
            table: 'xo_games',
            filter: `id=eq.${gameId}`,
          },
          (payload) => {
            if (disposed || !payload.new) return
            callbacks.onGameUpdate(
              normalizeXoGameRow(payload.new as Record<string, unknown>),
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
            // Flush queued match-start / move broadcasts immediately upon join
            flushPendingBroadcasts()
            // Catch up from DB in case an update occurred while connecting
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
      broadcastMove: (payload: XoOptimisticMovePayload) => {
        sendOrQueueBroadcast('xo_move', {
          gameId: payload.gameId,
          cellIndex: payload.cellIndex,
          symbol: payload.symbol,
          playerId: payload.playerId,
          game: payload.game,
        })
      },
      broadcastGameState: (game: XoGame) => {
        sendOrQueueBroadcast('xo_state', { game })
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
  const listener = (updated: XoGame) => {
    if (updated.id === gameId) callbacks.onGameUpdate(updated, 'broadcast')
  }
  localGameListeners.add(listener)
  return {
    broadcastMove: () => {},
    broadcastGameState: () => {},
    unsubscribe: () => {
      localGameListeners.delete(listener)
    },
  }
}

export function subscribeToProfileCredits(
  userId: string,
  onUpdate: (patch: Partial<UserProfile>) => void,
): () => void {
  if (!isSupabaseConfigured || !supabase) {
    return () => {}
  }

  const client = supabase
  const channel = client
    .channel(`profile-economy-${userId}-${Date.now()}`)
    .on(
      'postgres_changes',
      {
        event: 'UPDATE',
        schema: 'public',
        table: 'profiles',
        filter: `id=eq.${userId}`,
      },
      (payload) => {
        const row = payload.new as Record<string, unknown> | null
        if (!row) return
        const patch: Partial<UserProfile> = {}
        if (typeof row.credits === 'number') patch.credits = row.credits
        if (typeof row.gems === 'number') patch.gems = row.gems
        if (typeof row.emeralds === 'number') patch.emeralds = row.emeralds
        if (typeof row.gem_exchange_date === 'string' || row.gem_exchange_date === null) {
          patch.gem_exchange_date = row.gem_exchange_date as string | null
        }
        if (typeof row.gem_exchange_count === 'number') {
          patch.gem_exchange_count = row.gem_exchange_count
        }
        if (
          typeof row.emerald_exchange_date === 'string' ||
          row.emerald_exchange_date === null
        ) {
          patch.emerald_exchange_date = row.emerald_exchange_date as string | null
        }
        if (typeof row.emerald_exchange_count === 'number') {
          patch.emerald_exchange_count = row.emerald_exchange_count
        }
        if (
          typeof row.daily_habit_slots === 'number' ||
          typeof row.purchased_habit_slots === 'number'
        ) {
          patch.daily_habit_slots = resolveHabitSlots(
            row.daily_habit_slots,
            row.purchased_habit_slots,
          )
        }
        if (typeof row.membership_tier === 'string') {
          patch.membership_tier = normalizeMembershipTier(row.membership_tier)
        }
        if (
          typeof row.membership_billing_cycle === 'string' ||
          row.membership_billing_cycle === null
        ) {
          patch.membership_billing_cycle = normalizeBillingCycle(
            row.membership_billing_cycle,
          )
        }
        if (
          typeof row.membership_expires_at === 'string' ||
          row.membership_expires_at === null
        ) {
          patch.membership_expires_at = row.membership_expires_at as string | null
        }
        if (typeof row.membership_auto_renew === 'boolean') {
          patch.membership_auto_renew = row.membership_auto_renew
        }
        if (Array.isArray(row.unlocked_grammar_modes)) {
          patch.unlocked_grammar_modes = normalizeUnlockedGrammarModes(
            row.unlocked_grammar_modes,
          )
        }
        if (typeof row.xo_quota_date === 'string' || row.xo_quota_date === null) {
          patch.xo_quota_date = row.xo_quota_date as string | null
        }
        if (typeof row.xo_5x_free_used === 'number') {
          patch.xo_5x_free_used = row.xo_5x_free_used
        }
        if (typeof row.xo_10x_free_used === 'number') {
          patch.xo_10x_free_used = row.xo_10x_free_used
        }
        if (typeof row.xo_5x_bonus_quota === 'number') {
          patch.xo_5x_bonus_quota = row.xo_5x_bonus_quota
        }
        if (typeof row.xo_10x_bonus_quota === 'number') {
          patch.xo_10x_bonus_quota = row.xo_10x_bonus_quota
        }
        if (
          typeof row.last_daily_credit_date === 'string' ||
          row.last_daily_credit_date === null
        ) {
          patch.last_daily_credit_date = row.last_daily_credit_date as
            | string
            | null
        }
        if (Array.isArray(row.unlocked_achievements)) {
          patch.unlocked_achievements = row.unlocked_achievements.map((x) =>
            String(x),
          )
        }
        if (typeof row.login_streak === 'number') {
          patch.login_streak = row.login_streak
          patch.streak_count = row.login_streak
        }
        if (typeof row.is_admin === 'boolean') {
          patch.is_admin = row.is_admin
        }
        if (Object.keys(patch).length > 0) {
          onUpdate(patch)
        }
      },
    )
    .subscribe()

  return () => {
    void client.removeChannel(channel)
  }
}
