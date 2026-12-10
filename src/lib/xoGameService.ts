import type { RealtimeChannel } from '@supabase/supabase-js'
import type {
  RealtimeConnectionState,
  XoCell,
  XoGame,
  XoMultiplier,
  XoPlayerBrief,
  XoSymbol,
} from '../types'
import { translateErrorMessage } from './authErrors'
import { fetchUserCredits, updateLocalPreviewUserCredits } from './dataService'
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
// Local Preview Mode Simulated Multiplayer Engine (when .env is not configured)
// ---------------------------------------------------------------------------
const LOCAL_BOT_OPPONENT: XoPlayerBrief = {
  id: 'xo-preview-bot',
  display_name: 'น้องบีม (คู่แข่งออนไลน์)',
  avatar_url: null,
  friend_code: 'STU-8842',
}

let localPreviewGame: XoGame | null = null
let localMatchTimer: number | null = null
let localBotMoveTimer: number | null = null
const localGameListeners = new Set<(game: XoGame) => void>()

function emitLocalGame(game: XoGame): void {
  localPreviewGame = game
  for (const listener of localGameListeners) {
    listener(game)
  }
}

function pickSmartBotCell(board: XoCell[], botSymbol: XoSymbol): number {
  const humanSymbol: XoSymbol = botSymbol === 'O' ? 'X' : 'O'
  const empty = board
    .map((c, idx) => (c === '' ? idx : -1))
    .filter((idx) => idx !== -1)
  if (empty.length === 0) return -1

  // 1. Win if possible
  for (const idx of empty) {
    const copy = [...board]
    copy[idx] = botSymbol
    if (getXoWinningLine(copy)) return idx
  }
  // 2. Block human win
  for (const idx of empty) {
    const copy = [...board]
    copy[idx] = humanSymbol
    if (getXoWinningLine(copy)) return idx
  }
  // 3. Center or corner preference with light randomness so human can win fairly
  if (board[4] === '' && Math.random() < 0.7) return 4
  return empty[Math.floor(Math.random() * empty.length)]
}

function clearLocalTimers(): void {
  if (localMatchTimer !== null) {
    window.clearTimeout(localMatchTimer)
    localMatchTimer = null
  }
  if (localBotMoveTimer !== null) {
    window.clearTimeout(localBotMoveTimer)
    localBotMoveTimer = null
  }
}

function scheduleLocalBotTurn(game: XoGame, humanUserId: string): void {
  if (localBotMoveTimer !== null) {
    window.clearTimeout(localBotMoveTimer)
    localBotMoveTimer = null
  }
  if (game.status !== 'playing' || game.current_turn !== 'O') return

  localBotMoveTimer = window.setTimeout(() => {
    localBotMoveTimer = null
    if (
      !localPreviewGame ||
      localPreviewGame.id !== game.id ||
      localPreviewGame.status !== 'playing' ||
      localPreviewGame.current_turn !== 'O'
    ) {
      return
    }
    const cell = pickSmartBotCell(localPreviewGame.board, 'O')
    if (cell === -1) return

    const nextBoard: XoCell[] = [...localPreviewGame.board]
    nextBoard[cell] = 'O'
    const nowIso = new Date().toISOString()
    const win = getXoWinningLine(nextBoard)
    const isDraw = !win && nextBoard.every((c) => c !== '')

    if (win) {
      emitLocalGame({
        ...localPreviewGame,
        board: nextBoard,
        status: 'finished',
        winner_id: LOCAL_BOT_OPPONENT.id,
        winner_symbol: 'O',
        end_reason: 'win',
        move_count: localPreviewGame.move_count + 1,
        settled: true,
        updated_at: nowIso,
        finished_at: nowIso,
      })
    } else if (isDraw) {
      updateLocalPreviewUserCredits(humanUserId, localPreviewGame.stake)
      emitLocalGame({
        ...localPreviewGame,
        board: nextBoard,
        status: 'finished',
        winner_id: null,
        winner_symbol: 'DRAW',
        end_reason: 'draw',
        move_count: localPreviewGame.move_count + 1,
        settled: true,
        updated_at: nowIso,
        finished_at: nowIso,
      })
    } else {
      emitLocalGame({
        ...localPreviewGame,
        board: nextBoard,
        current_turn: 'X',
        turn_started_at: nowIso,
        move_count: localPreviewGame.move_count + 1,
        updated_at: nowIso,
      })
    }
  }, 850 + Math.floor(Math.random() * 650))
}

// ---------------------------------------------------------------------------
// Public API (Supabase Real-time + Local Preview Fallback)
// ---------------------------------------------------------------------------
export async function fetchActiveXoGame(userId: string): Promise<XoGame | null> {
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
    localPreviewGame &&
    (localPreviewGame.status === 'waiting' ||
      localPreviewGame.status === 'playing') &&
    (localPreviewGame.player_x_id === userId ||
      localPreviewGame.player_o_id === userId)
  ) {
    return localPreviewGame
  }
  return null
}

export async function fetchXoPlayerProfile(
  playerId: string,
): Promise<XoPlayerBrief | null> {
  if (!playerId) return null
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

  if (playerId === LOCAL_BOT_OPPONENT.id) {
    return LOCAL_BOT_OPPONENT
  }
  return null
}

export async function findOrCreateXoMatch(
  userId: string,
  multiplier: XoMultiplier,
): Promise<XoGame> {
  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase.rpc('xo_find_or_create_match', {
      p_multiplier: multiplier,
    })

    if (error || !data) {
      throw mapXoRpcError(error?.message ?? 'ไม่สามารถเริ่มค้นหาคู่แข่งได้')
    }
    return normalizeXoGameRow(data as Record<string, unknown>)
  }

  // Local Preview Mode matchmaking simulation
  const stake = multiplier * 5
  const payout = multiplier * 10
  const currentCredits = await fetchUserCredits(userId)
  if (currentCredits < stake) {
    throw new Error('INSUFFICIENT_CREDITS')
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
  localPreviewGame = waitingGame

  // Simulate another online player matching on the same multiplier after ~1.6s
  localMatchTimer = window.setTimeout(() => {
    localMatchTimer = null
    if (
      !localPreviewGame ||
      localPreviewGame.id !== waitingGame.id ||
      localPreviewGame.status !== 'waiting'
    ) {
      return
    }
    updateLocalPreviewUserCredits(userId, -stake)
    const startIso = new Date().toISOString()
    const matchedGame: XoGame = {
      ...localPreviewGame,
      player_o_id: LOCAL_BOT_OPPONENT.id,
      status: 'playing',
      current_turn: 'X',
      turn_started_at: startIso,
      credits_deducted: true,
      settled: false,
      updated_at: startIso,
    }
    emitLocalGame(matchedGame)
  }, 1600)

  return waitingGame
}

export async function cancelXoMatchmaking(gameId: string): Promise<boolean> {
  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase.rpc('xo_cancel_matchmaking', {
      p_game_id: gameId,
    })
    if (error) {
      throw mapXoRpcError(error.message)
    }
    return Boolean(data)
  }

  clearLocalTimers()
  if (localPreviewGame && localPreviewGame.id === gameId && localPreviewGame.status === 'waiting') {
    const nowIso = new Date().toISOString()
    localPreviewGame = {
      ...localPreviewGame,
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
  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase.rpc('xo_make_move', {
      p_game_id: gameId,
      p_cell: cellIndex,
    })
    if (error || !data) {
      throw mapXoRpcError(error?.message ?? 'ไม่สามารถเดินหมากได้')
    }
    return normalizeXoGameRow(data as Record<string, unknown>)
  }

  // Local Preview Mode move
  if (!localPreviewGame || localPreviewGame.id !== gameId) {
    throw new Error('GAME_NOT_FOUND')
  }
  if (localPreviewGame.status !== 'playing') return localPreviewGame
  if (localPreviewGame.current_turn !== 'X' || localPreviewGame.player_x_id !== userId) {
    throw new Error('NOT_YOUR_TURN')
  }
  if (localPreviewGame.board[cellIndex] !== '') {
    throw new Error('CELL_OCCUPIED')
  }

  const nextBoard: XoCell[] = [...localPreviewGame.board]
  nextBoard[cellIndex] = 'X'
  const nowIso = new Date().toISOString()
  const win = getXoWinningLine(nextBoard)
  const isDraw = !win && nextBoard.every((c) => c !== '')

  if (win) {
    updateLocalPreviewUserCredits(userId, localPreviewGame.payout)
    const finished: XoGame = {
      ...localPreviewGame,
      board: nextBoard,
      status: 'finished',
      winner_id: userId,
      winner_symbol: 'X',
      end_reason: 'win',
      move_count: localPreviewGame.move_count + 1,
      settled: true,
      updated_at: nowIso,
      finished_at: nowIso,
    }
    emitLocalGame(finished)
    return finished
  }

  if (isDraw) {
    updateLocalPreviewUserCredits(userId, localPreviewGame.stake)
    const finished: XoGame = {
      ...localPreviewGame,
      board: nextBoard,
      status: 'finished',
      winner_id: null,
      winner_symbol: 'DRAW',
      end_reason: 'draw',
      move_count: localPreviewGame.move_count + 1,
      settled: true,
      updated_at: nowIso,
      finished_at: nowIso,
    }
    emitLocalGame(finished)
    return finished
  }

  const nextGame: XoGame = {
    ...localPreviewGame,
    board: nextBoard,
    current_turn: 'O',
    turn_started_at: nowIso,
    move_count: localPreviewGame.move_count + 1,
    updated_at: nowIso,
  }
  emitLocalGame(nextGame)
  scheduleLocalBotTurn(nextGame, userId)
  return nextGame
}

export async function claimXoTimeout(
  gameId: string,
  userId: string,
): Promise<XoGame> {
  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase.rpc('xo_claim_timeout', {
      p_game_id: gameId,
    })
    if (error || !data) {
      throw mapXoRpcError(error?.message ?? 'ไม่สามารถตรวจสอบเวลาหมดได้')
    }
    return normalizeXoGameRow(data as Record<string, unknown>)
  }

  if (!localPreviewGame || localPreviewGame.id !== gameId) {
    throw new Error('GAME_NOT_FOUND')
  }
  if (localPreviewGame.status !== 'playing') return localPreviewGame

  clearLocalTimers()
  const nowIso = new Date().toISOString()
  const winnerIsX = localPreviewGame.current_turn === 'O'
  const winnerId = winnerIsX ? userId : LOCAL_BOT_OPPONENT.id
  if (winnerIsX) {
    updateLocalPreviewUserCredits(userId, localPreviewGame.payout)
  }
  const finished: XoGame = {
    ...localPreviewGame,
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
  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase.rpc('xo_forfeit_game', {
      p_game_id: gameId,
    })
    if (error || !data) {
      throw mapXoRpcError(error?.message ?? 'ไม่สามารถยอมแพ้ได้')
    }
    return normalizeXoGameRow(data as Record<string, unknown>)
  }

  clearLocalTimers()
  if (!localPreviewGame || localPreviewGame.id !== gameId) {
    throw new Error('GAME_NOT_FOUND')
  }
  const nowIso = new Date().toISOString()
  const finished: XoGame = {
    ...localPreviewGame,
    status: 'finished',
    winner_id: LOCAL_BOT_OPPONENT.id,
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
  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase
      .from('xo_games')
      .select('*')
      .eq('id', gameId)
      .maybeSingle()

    if (error || !data) return null
    return normalizeXoGameRow(data as Record<string, unknown>)
  }

  if (localPreviewGame && localPreviewGame.id === gameId) {
    return localPreviewGame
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
  onUpdate: (credits: number, lastDailyCreditDate?: string | null) => void,
): () => void {
  if (!isSupabaseConfigured || !supabase) {
    return () => {}
  }

  const client = supabase
  const channel = client
    .channel(`profile-credits-${userId}-${Date.now()}`)
    .on(
      'postgres_changes',
      {
        event: 'UPDATE',
        schema: 'public',
        table: 'profiles',
        filter: `id=eq.${userId}`,
      },
      (payload) => {
        const row = payload.new as {
          credits?: unknown
          last_daily_credit_date?: unknown
        } | null
        if (typeof row?.credits === 'number') {
          onUpdate(
            row.credits,
            typeof row.last_daily_credit_date === 'string'
              ? row.last_daily_credit_date
              : undefined,
          )
        }
      },
    )
    .subscribe()

  return () => {
    void client.removeChannel(channel)
  }
}
