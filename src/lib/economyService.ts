import type {
  AdminUserSummary,
  ProfileEconomySnapshot,
  RedeemCodeRecord,
  UserProfile,
  XoMultiplier,
} from '../types'
import {
  type AchievementId,
  mergePermanentAchievements,
  normalizeAchievementIds,
} from './achievements'
import { translateErrorMessage } from './authErrors'
import { adjustBotMatchCredits, DEFAULT_USER_CREDITS } from './dataService'
import { getLocalDateString } from './date'
import { isSupabaseConfigured, supabase } from './supabase'

export const CREDITS_PER_GEM = 100
export const MAX_DAILY_GEM_EXCHANGE = 10
export const XO_5X_DAILY_FREE_LIMIT = 10
export const XO_10X_DAILY_FREE_LIMIT = 5
export const XO_5X_PACK_GEM_COST = 1
export const XO_5X_PACK_PLAYS = 1
export const XO_10X_PACK_GEM_COST = 2
export const XO_10X_PACK_PLAYS = 2

const LOCAL_USERS_KEY = 'study_planner_preview_users_v1'
const LOCAL_REDEEM_CODES_KEY = 'study_planner_preview_redeem_codes_v1'
const LOCAL_REDEEM_HISTORY_KEY = 'study_planner_preview_redeem_history_v1'

interface LocalPreviewUser {
  id: string
  email: string
  password: string
  display_name: string
  avatar_url?: string | null
  friend_code?: string
  streak_count: number
  login_streak?: number
  longest_streak: number
  study_progress?: number
  credits?: number
  gems?: number
  gem_exchange_date?: string | null
  gem_exchange_count?: number
  xo_quota_date?: string | null
  xo_5x_free_used?: number
  xo_10x_free_used?: number
  xo_5x_bonus_quota?: number
  xo_10x_bonus_quota?: number
  last_daily_credit_date?: string | null
  unlocked_achievements?: string[]
  is_admin?: boolean
  last_login_date: string | null
  created_at: string
}

interface LocalRedeemHistoryEntry {
  id: string
  code_id: string
  user_id: string
  code: string
  reward_credits: number
  reward_gems: number
  redeemed_at: string
}

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as T) : fallback
  } catch {
    return fallback
  }
}

function writeJson<T>(key: string, value: T): void {
  window.localStorage.setItem(key, JSON.stringify(value))
}

function createId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return `id-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
}

export function getDailyGemExchangeStatus(
  profile: Pick<UserProfile, 'gem_exchange_date' | 'gem_exchange_count'>,
  todayStr: string = getLocalDateString(),
): { used: number; remaining: number; limit: number } {
  const isToday = profile.gem_exchange_date === todayStr
  const used = isToday ? Math.max(0, profile.gem_exchange_count ?? 0) : 0
  return {
    used,
    remaining: Math.max(0, MAX_DAILY_GEM_EXCHANGE - used),
    limit: MAX_DAILY_GEM_EXCHANGE,
  }
}

export function getXoQuotaStatus(
  profile: Pick<
    UserProfile,
    | 'xo_quota_date'
    | 'xo_5x_free_used'
    | 'xo_10x_free_used'
    | 'xo_5x_bonus_quota'
    | 'xo_10x_bonus_quota'
  >,
  multiplier: XoMultiplier,
  todayStr: string = getLocalDateString(),
): {
  unlimited: boolean
  freeLimit: number
  freeUsed: number
  freeRemaining: number
  bonusRemaining: number
  totalRemaining: number
} {
  if (multiplier !== 5 && multiplier !== 10) {
    return {
      unlimited: true,
      freeLimit: 0,
      freeUsed: 0,
      freeRemaining: Number.POSITIVE_INFINITY,
      bonusRemaining: 0,
      totalRemaining: Number.POSITIVE_INFINITY,
    }
  }

  const isToday = profile.xo_quota_date === todayStr
  const freeLimit =
    multiplier === 5 ? XO_5X_DAILY_FREE_LIMIT : XO_10X_DAILY_FREE_LIMIT
  const freeUsed = isToday
    ? Math.max(
        0,
        multiplier === 5
          ? (profile.xo_5x_free_used ?? 0)
          : (profile.xo_10x_free_used ?? 0),
      )
    : 0
  const freeRemaining = Math.max(0, freeLimit - freeUsed)
  const bonusRemaining = Math.max(
    0,
    multiplier === 5
      ? (profile.xo_5x_bonus_quota ?? 0)
      : (profile.xo_10x_bonus_quota ?? 0),
  )

  return {
    unlimited: false,
    freeLimit,
    freeUsed,
    freeRemaining,
    bonusRemaining,
    totalRemaining: freeRemaining + bonusRemaining,
  }
}

function mapEconomyError(message: string): Error {
  if (/INSUFFICIENT_CREDITS/i.test(message)) return new Error('INSUFFICIENT_CREDITS')
  if (/INSUFFICIENT_GEMS/i.test(message)) return new Error('INSUFFICIENT_GEMS')
  if (/DAILY_GEM_LIMIT_REACHED/i.test(message)) {
    return new Error('DAILY_GEM_LIMIT_REACHED')
  }
  if (/XO_QUOTA_EXHAUSTED/i.test(message)) return new Error('XO_QUOTA_EXHAUSTED')
  if (/REDEEM_CODE_EMPTY/i.test(message)) return new Error('REDEEM_CODE_EMPTY')
  if (/REDEEM_CODE_NOT_FOUND/i.test(message)) {
    return new Error('REDEEM_CODE_NOT_FOUND')
  }
  if (/REDEEM_CODE_EXPIRED/i.test(message)) return new Error('REDEEM_CODE_EXPIRED')
  if (/REDEEM_CODE_MAX_USES/i.test(message)) {
    return new Error('REDEEM_CODE_MAX_USES')
  }
  if (/REDEEM_CODE_ALREADY_USED/i.test(message)) {
    return new Error('REDEEM_CODE_ALREADY_USED')
  }
  if (/FORBIDDEN_ADMIN_ONLY/i.test(message)) {
    return new Error('FORBIDDEN_ADMIN_ONLY')
  }
  if (/duplicate key value.*redeem_codes_code_key/i.test(message)) {
    return new Error('REDEEM_CODE_DUPLICATE')
  }
  if (/Could not find the function|redeem_codes|gem_exchange/i.test(message)) {
    return new Error('ECONOMY_SCHEMA_NOT_READY')
  }
  return new Error(translateErrorMessage(message))
}

function toSnapshotFromLocalUser(
  user: LocalPreviewUser | undefined,
  userId: string,
): ProfileEconomySnapshot {
  const credits =
    user && typeof user.credits === 'number' ? user.credits : DEFAULT_USER_CREDITS
  const gems = user && typeof user.gems === 'number' ? user.gems : 0
  const streak = Math.max(
    user?.login_streak ?? 1,
    user?.streak_count ?? 1,
    user?.longest_streak ?? 1,
  )
  return {
    credits,
    gems,
    gem_exchange_date: user?.gem_exchange_date ?? null,
    gem_exchange_count: user?.gem_exchange_count ?? 0,
    xo_quota_date: user?.xo_quota_date ?? null,
    xo_5x_free_used: user?.xo_5x_free_used ?? 0,
    xo_10x_free_used: user?.xo_10x_free_used ?? 0,
    xo_5x_bonus_quota: user?.xo_5x_bonus_quota ?? 0,
    xo_10x_bonus_quota: user?.xo_10x_bonus_quota ?? 0,
    last_daily_credit_date: user?.last_daily_credit_date ?? null,
    unlocked_achievements: mergePermanentAchievements(
      userId,
      credits,
      user?.unlocked_achievements,
      streak,
    ),
    login_streak: Math.max(user?.login_streak ?? 1, user?.streak_count ?? 1),
    is_admin: Boolean(user?.is_admin),
  }
}

export async function fetchProfileEconomy(
  userId: string,
): Promise<ProfileEconomySnapshot> {
  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase
      .from('profiles')
      .select(
        'credits, gems, gem_exchange_date, gem_exchange_count, xo_quota_date, xo_5x_free_used, xo_10x_free_used, xo_5x_bonus_quota, xo_10x_bonus_quota, last_daily_credit_date, unlocked_achievements, login_streak, streak_count, longest_streak, is_admin',
      )
      .eq('id', userId)
      .maybeSingle()

    if (!error && data) {
      const credits =
        typeof data.credits === 'number' ? data.credits : DEFAULT_USER_CREDITS
      const gems = typeof data.gems === 'number' ? data.gems : 0
      const streak = Math.max(
        typeof data.login_streak === 'number' ? data.login_streak : 1,
        typeof data.streak_count === 'number' ? data.streak_count : 1,
      )
      const bestStreak = Math.max(
        streak,
        typeof data.longest_streak === 'number' ? data.longest_streak : 1,
      )
      const unlocked = mergePermanentAchievements(
        userId,
        credits,
        normalizeAchievementIds(data.unlocked_achievements),
        bestStreak,
      )
      return {
        credits,
        gems,
        gem_exchange_date:
          typeof data.gem_exchange_date === 'string'
            ? data.gem_exchange_date
            : null,
        gem_exchange_count:
          typeof data.gem_exchange_count === 'number'
            ? data.gem_exchange_count
            : 0,
        xo_quota_date:
          typeof data.xo_quota_date === 'string' ? data.xo_quota_date : null,
        xo_5x_free_used:
          typeof data.xo_5x_free_used === 'number' ? data.xo_5x_free_used : 0,
        xo_10x_free_used:
          typeof data.xo_10x_free_used === 'number' ? data.xo_10x_free_used : 0,
        xo_5x_bonus_quota:
          typeof data.xo_5x_bonus_quota === 'number'
            ? data.xo_5x_bonus_quota
            : 0,
        xo_10x_bonus_quota:
          typeof data.xo_10x_bonus_quota === 'number'
            ? data.xo_10x_bonus_quota
            : 0,
        last_daily_credit_date:
          typeof data.last_daily_credit_date === 'string'
            ? data.last_daily_credit_date
            : null,
        unlocked_achievements: unlocked,
        login_streak: streak,
        is_admin: Boolean(data.is_admin),
      }
    }

    // Fallback when new columns haven't been migrated yet
    const basic = await supabase
      .from('profiles')
      .select('credits, last_daily_credit_date, unlocked_achievements, streak_count, longest_streak')
      .eq('id', userId)
      .maybeSingle()

    const credits =
      !basic.error && basic.data && typeof basic.data.credits === 'number'
        ? basic.data.credits
        : DEFAULT_USER_CREDITS
    const streak =
      !basic.error && basic.data && typeof basic.data.streak_count === 'number'
        ? basic.data.streak_count
        : 1
    const bestStreak = Math.max(
      streak,
      !basic.error && basic.data && typeof basic.data.longest_streak === 'number'
        ? basic.data.longest_streak
        : 1,
    )
    return {
      credits,
      gems: 0,
      gem_exchange_date: null,
      gem_exchange_count: 0,
      xo_quota_date: null,
      xo_5x_free_used: 0,
      xo_10x_free_used: 0,
      xo_5x_bonus_quota: 0,
      xo_10x_bonus_quota: 0,
      last_daily_credit_date:
        !basic.error &&
        basic.data &&
        typeof basic.data.last_daily_credit_date === 'string'
          ? basic.data.last_daily_credit_date
          : null,
      unlocked_achievements: mergePermanentAchievements(
        userId,
        credits,
        normalizeAchievementIds(basic.data?.unlocked_achievements),
        bestStreak,
      ),
      login_streak: streak,
      is_admin: false,
    }
  }

  const users = readJson<LocalPreviewUser[]>(LOCAL_USERS_KEY, [])
  return toSnapshotFromLocalUser(
    users.find((u) => u.id === userId),
    userId,
  )
}

export async function exchangeCreditsForGems(
  userId: string,
  gemCount: number,
): Promise<ProfileEconomySnapshot> {
  const safeCount = Math.floor(gemCount)
  if (!Number.isFinite(safeCount) || safeCount < 1 || safeCount > MAX_DAILY_GEM_EXCHANGE) {
    throw new Error('INVALID_GEM_COUNT')
  }
  const today = getLocalDateString()

  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase.rpc('shop_exchange_credits_for_gems', {
      p_gem_count: safeCount,
      p_local_date: today,
    })
    if (error || !data) {
      throw mapEconomyError(error?.message ?? 'ไม่สามารถแลกเพชรได้')
    }
    return fetchProfileEconomy(userId)
  }

  // Local Preview Mode
  const users = readJson<LocalPreviewUser[]>(LOCAL_USERS_KEY, [])
  const idx = users.findIndex((u) => u.id === userId)
  if (idx === -1) throw new Error('PROFILE_NOT_FOUND')

  const user = users[idx]
  const currentCredits =
    typeof user.credits === 'number' ? user.credits : DEFAULT_USER_CREDITS
  const currentGems = typeof user.gems === 'number' ? user.gems : 0
  const usedToday =
    user.gem_exchange_date === today ? (user.gem_exchange_count ?? 0) : 0

  if (usedToday + safeCount > MAX_DAILY_GEM_EXCHANGE) {
    throw new Error('DAILY_GEM_LIMIT_REACHED')
  }
  const cost = safeCount * CREDITS_PER_GEM
  if (currentCredits < cost) {
    throw new Error('INSUFFICIENT_CREDITS')
  }

  users[idx] = {
    ...user,
    credits: currentCredits - cost,
    gems: currentGems + safeCount,
    gem_exchange_date: today,
    gem_exchange_count: usedToday + safeCount,
  }
  writeJson(LOCAL_USERS_KEY, users)
  return toSnapshotFromLocalUser(users[idx], userId)
}

export async function buyXoQuotaPack(
  userId: string,
  mode: 5 | 10,
): Promise<ProfileEconomySnapshot> {
  const today = getLocalDateString()

  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase.rpc('shop_buy_xo_quota', {
      p_mode: mode,
      p_local_date: today,
    })
    if (error || !data) {
      throw mapEconomyError(error?.message ?? 'ไม่สามารถซื้อโควต้า XO ได้')
    }
    return fetchProfileEconomy(userId)
  }

  // Local Preview Mode
  const users = readJson<LocalPreviewUser[]>(LOCAL_USERS_KEY, [])
  const idx = users.findIndex((u) => u.id === userId)
  if (idx === -1) throw new Error('PROFILE_NOT_FOUND')

  const user = users[idx]
  const currentGems = typeof user.gems === 'number' ? user.gems : 0
  const gemCost = mode === 5 ? XO_5X_PACK_GEM_COST : XO_10X_PACK_GEM_COST
  const addPlays = mode === 5 ? XO_5X_PACK_PLAYS : XO_10X_PACK_PLAYS
  if (currentGems < gemCost) {
    throw new Error('INSUFFICIENT_GEMS')
  }

  const sameDay = user.xo_quota_date === today
  users[idx] = {
    ...user,
    gems: currentGems - gemCost,
    xo_quota_date: today,
    xo_5x_free_used: sameDay ? (user.xo_5x_free_used ?? 0) : 0,
    xo_10x_free_used: sameDay ? (user.xo_10x_free_used ?? 0) : 0,
    xo_5x_bonus_quota:
      (user.xo_5x_bonus_quota ?? 0) + (mode === 5 ? addPlays : 0),
    xo_10x_bonus_quota:
      (user.xo_10x_bonus_quota ?? 0) + (mode === 10 ? addPlays : 0),
  }
  writeJson(LOCAL_USERS_KEY, users)
  return toSnapshotFromLocalUser(users[idx], userId)
}

/**
 * Atomically deducts XO stake credits AND consumes 1 daily/bonus quota (for 5x/10x)
 * when starting a match against 🤖 StudyBot.
 */
export async function consumeXoBotEntry(
  userId: string,
  multiplier: XoMultiplier,
): Promise<ProfileEconomySnapshot> {
  const stake = multiplier * 5
  const today = getLocalDateString()

  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase.rpc('xo_consume_bot_entry', {
      p_multiplier: multiplier,
      p_local_date: today,
    })
    if (!error && data) {
      return fetchProfileEconomy(userId)
    }
    if (error && /INSUFFICIENT_CREDITS|XO_QUOTA_EXHAUSTED/i.test(error.message)) {
      throw mapEconomyError(error.message)
    }
    // Graceful fallback if xo_consume_bot_entry SQL has not been applied yet
    if (error && /Could not find the function|xo_consume_bot_entry/i.test(error.message)) {
      await adjustBotMatchCredits(userId, -stake)
      return fetchProfileEconomy(userId)
    }
    if (error) {
      throw mapEconomyError(error.message)
    }
  }

  // Local Preview Mode
  const users = readJson<LocalPreviewUser[]>(LOCAL_USERS_KEY, [])
  const idx = users.findIndex((u) => u.id === userId)
  if (idx === -1) throw new Error('PROFILE_NOT_FOUND')

  const user = users[idx]
  const currentCredits =
    typeof user.credits === 'number' ? user.credits : DEFAULT_USER_CREDITS
  if (currentCredits < stake) {
    throw new Error('INSUFFICIENT_CREDITS')
  }

  const sameDay = user.xo_quota_date === today
  let free5 = sameDay ? (user.xo_5x_free_used ?? 0) : 0
  let free10 = sameDay ? (user.xo_10x_free_used ?? 0) : 0
  let bonus5 = user.xo_5x_bonus_quota ?? 0
  let bonus10 = user.xo_10x_bonus_quota ?? 0

  if (multiplier === 5) {
    if (free5 < XO_5X_DAILY_FREE_LIMIT) {
      free5 += 1
    } else if (bonus5 > 0) {
      bonus5 -= 1
    } else {
      throw new Error('XO_QUOTA_EXHAUSTED')
    }
  } else if (multiplier === 10) {
    if (free10 < XO_10X_DAILY_FREE_LIMIT) {
      free10 += 1
    } else if (bonus10 > 0) {
      bonus10 -= 1
    } else {
      throw new Error('XO_QUOTA_EXHAUSTED')
    }
  }

  users[idx] = {
    ...user,
    credits: currentCredits - stake,
    xo_quota_date: today,
    xo_5x_free_used: free5,
    xo_10x_free_used: free10,
    xo_5x_bonus_quota: bonus5,
    xo_10x_bonus_quota: bonus10,
  }
  writeJson(LOCAL_USERS_KEY, users)
  return toSnapshotFromLocalUser(users[idx], userId)
}

export interface RedeemResult {
  code: string
  rewardCredits: number
  rewardGems: number
  credits: number
  gems: number
  unlockedAchievements: AchievementId[]
}

export async function redeemPromoCode(
  userId: string,
  rawCode: string,
): Promise<RedeemResult> {
  const cleanCode = rawCode.trim().toUpperCase()
  if (!cleanCode) {
    throw new Error('REDEEM_CODE_EMPTY')
  }

  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase.rpc('redeem_promo_code', {
      p_code: cleanCode,
    })
    if (error || !data) {
      throw mapEconomyError(error?.message ?? 'ไม่สามารถใช้โค้ดนี้ได้')
    }
    const row = data as {
      code?: unknown
      reward_credits?: unknown
      reward_gems?: unknown
      credits?: unknown
      gems?: unknown
      unlocked_achievements?: unknown
    }
    const credits =
      typeof row.credits === 'number' ? row.credits : DEFAULT_USER_CREDITS
    const gems = typeof row.gems === 'number' ? row.gems : 0
    const unlocked = mergePermanentAchievements(
      userId,
      credits,
      normalizeAchievementIds(row.unlocked_achievements),
    )
    return {
      code: String(row.code ?? cleanCode),
      rewardCredits: Number(row.reward_credits ?? 0),
      rewardGems: Number(row.reward_gems ?? 0),
      credits,
      gems,
      unlockedAchievements: unlocked,
    }
  }

  // Local Preview Mode
  const codes = readJson<RedeemCodeRecord[]>(LOCAL_REDEEM_CODES_KEY, [])
  const codeIdx = codes.findIndex(
    (c) => c.code.trim().toUpperCase() === cleanCode,
  )
  if (codeIdx === -1) throw new Error('REDEEM_CODE_NOT_FOUND')

  const codeRow = codes[codeIdx]
  if (codeRow.expires_at && Date.parse(codeRow.expires_at) <= Date.now()) {
    throw new Error('REDEEM_CODE_EXPIRED')
  }
  if (codeRow.used_count >= codeRow.max_uses) {
    throw new Error('REDEEM_CODE_MAX_USES')
  }

  const history = readJson<LocalRedeemHistoryEntry[]>(
    LOCAL_REDEEM_HISTORY_KEY,
    [],
  )
  if (history.some((h) => h.code_id === codeRow.id && h.user_id === userId)) {
    throw new Error('REDEEM_CODE_ALREADY_USED')
  }

  const users = readJson<LocalPreviewUser[]>(LOCAL_USERS_KEY, [])
  const uIdx = users.findIndex((u) => u.id === userId)
  if (uIdx === -1) throw new Error('PROFILE_NOT_FOUND')

  const user = users[uIdx]
  const nextCredits =
    (typeof user.credits === 'number' ? user.credits : DEFAULT_USER_CREDITS) +
    codeRow.reward_credits
  const nextGems = (typeof user.gems === 'number' ? user.gems : 0) + codeRow.reward_gems
  const streak = Math.max(user.login_streak ?? 1, user.streak_count ?? 1)
  const unlocked = mergePermanentAchievements(
    userId,
    nextCredits,
    user.unlocked_achievements,
    streak,
  )

  users[uIdx] = {
    ...user,
    credits: nextCredits,
    gems: nextGems,
    unlocked_achievements: unlocked,
  }
  codes[codeIdx] = {
    ...codeRow,
    used_count: codeRow.used_count + 1,
  }
  history.unshift({
    id: createId(),
    code_id: codeRow.id,
    user_id: userId,
    code: codeRow.code,
    reward_credits: codeRow.reward_credits,
    reward_gems: codeRow.reward_gems,
    redeemed_at: new Date().toISOString(),
  })

  writeJson(LOCAL_USERS_KEY, users)
  writeJson(LOCAL_REDEEM_CODES_KEY, codes)
  writeJson(LOCAL_REDEEM_HISTORY_KEY, history)

  return {
    code: codeRow.code,
    rewardCredits: codeRow.reward_credits,
    rewardGems: codeRow.reward_gems,
    credits: nextCredits,
    gems: nextGems,
    unlockedAchievements: unlocked,
  }
}

// ---------------------------------------------------------------------------
// Admin Panel APIs (server-enforced is_admin = true in Supabase; local preview support)
// ---------------------------------------------------------------------------
export async function adminSearchUsers(
  query: string,
): Promise<AdminUserSummary[]> {
  const cleanQuery = query.trim()

  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase.rpc('admin_search_users', {
      p_query: cleanQuery,
    })
    if (error) {
      throw mapEconomyError(error.message)
    }
    return ((data ?? []) as Array<Record<string, unknown>>).map((row) => ({
      id: String(row.id),
      email: String(row.email ?? ''),
      display_name: String(row.display_name ?? ''),
      avatar_url: (row.avatar_url as string | null) ?? null,
      friend_code: String(row.friend_code ?? ''),
      credits: Number(row.credits ?? 0),
      gems: Number(row.gems ?? 0),
      login_streak: Number(row.login_streak ?? 1),
      is_admin: Boolean(row.is_admin),
      created_at: (row.created_at as string | null) ?? null,
    }))
  }

  // Local Preview Mode
  const users = readJson<LocalPreviewUser[]>(LOCAL_USERS_KEY, [])
  const q = cleanQuery.toLowerCase()
  return users
    .filter(
      (u) =>
        !q ||
        u.display_name.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        (u.friend_code ?? '').toLowerCase().includes(q),
    )
    .map((u) => ({
      id: u.id,
      email: u.email,
      display_name: u.display_name,
      avatar_url: u.avatar_url ?? null,
      friend_code: u.friend_code ?? '',
      credits: typeof u.credits === 'number' ? u.credits : DEFAULT_USER_CREDITS,
      gems: typeof u.gems === 'number' ? u.gems : 0,
      login_streak: Math.max(u.login_streak ?? 1, u.streak_count ?? 1),
      is_admin: Boolean(u.is_admin),
      created_at: u.created_at ?? null,
    }))
}

export async function adminAdjustUserCurrency(
  targetUserId: string,
  creditsDelta: number,
  gemsDelta: number,
): Promise<{
  id: string
  credits: number
  gems: number
  unlockedAchievements: AchievementId[]
}> {
  const cDelta = Math.trunc(creditsDelta)
  const gDelta = Math.trunc(gemsDelta)

  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase.rpc('admin_adjust_user_currency', {
      p_target_user_id: targetUserId,
      p_credits_delta: cDelta,
      p_gems_delta: gDelta,
    })
    if (error || !data) {
      throw mapEconomyError(error?.message ?? 'ไม่สามารถปรับเครดิต/เพชรได้')
    }
    const row = data as {
      id?: unknown
      credits?: unknown
      gems?: unknown
      unlocked_achievements?: unknown
    }
    return {
      id: String(row.id ?? targetUserId),
      credits: Number(row.credits ?? 0),
      gems: Number(row.gems ?? 0),
      unlockedAchievements: normalizeAchievementIds(row.unlocked_achievements),
    }
  }

  // Local Preview Mode
  const users = readJson<LocalPreviewUser[]>(LOCAL_USERS_KEY, [])
  const idx = users.findIndex((u) => u.id === targetUserId)
  if (idx === -1) throw new Error('PROFILE_NOT_FOUND')

  const user = users[idx]
  const nextCredits = Math.max(
    0,
    (typeof user.credits === 'number' ? user.credits : DEFAULT_USER_CREDITS) +
      cDelta,
  )
  const nextGems = Math.max(0, (typeof user.gems === 'number' ? user.gems : 0) + gDelta)
  const streak = Math.max(user.login_streak ?? 1, user.streak_count ?? 1)
  const unlocked = mergePermanentAchievements(
    targetUserId,
    nextCredits,
    user.unlocked_achievements,
    streak,
  )

  users[idx] = {
    ...user,
    credits: nextCredits,
    gems: nextGems,
    unlocked_achievements: unlocked,
  }
  writeJson(LOCAL_USERS_KEY, users)

  return {
    id: targetUserId,
    credits: nextCredits,
    gems: nextGems,
    unlockedAchievements: unlocked,
  }
}

export async function adminListRedeemCodes(): Promise<RedeemCodeRecord[]> {
  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase.rpc('admin_list_redeem_codes')
    if (error) {
      throw mapEconomyError(error.message)
    }
    return ((data ?? []) as Array<Record<string, unknown>>).map((row) => ({
      id: String(row.id),
      code: String(row.code ?? ''),
      reward_credits: Number(row.reward_credits ?? 0),
      reward_gems: Number(row.reward_gems ?? 0),
      max_uses: Number(row.max_uses ?? 1),
      used_count: Number(row.used_count ?? 0),
      expires_at: (row.expires_at as string | null) ?? null,
      created_by: (row.created_by as string | null) ?? null,
      created_at: String(row.created_at ?? new Date().toISOString()),
    }))
  }

  return readJson<RedeemCodeRecord[]>(LOCAL_REDEEM_CODES_KEY, [])
}

export async function adminCreateRedeemCode(input: {
  code: string
  rewardCredits: number
  rewardGems: number
  maxUses: number
  expiresAt?: string | null
}): Promise<RedeemCodeRecord> {
  const cleanCode = input.code.trim().toUpperCase()
  const rewardCredits = Math.max(0, Math.trunc(input.rewardCredits))
  const rewardGems = Math.max(0, Math.trunc(input.rewardGems))
  const maxUses = Math.max(1, Math.trunc(input.maxUses))
  const expiresAt = input.expiresAt?.trim() ? input.expiresAt.trim() : null

  if (!cleanCode) throw new Error('REDEEM_CODE_EMPTY')
  if (rewardCredits === 0 && rewardGems === 0) {
    throw new Error('REWARD_MUST_BE_POSITIVE')
  }

  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase.rpc('admin_create_redeem_code', {
      p_code: cleanCode,
      p_reward_credits: rewardCredits,
      p_reward_gems: rewardGems,
      p_max_uses: maxUses,
      p_expires_at: expiresAt,
    })
    if (error || !data) {
      throw mapEconomyError(error?.message ?? 'ไม่สามารถสร้างโค้ดได้')
    }
    const row = data as Record<string, unknown>
    return {
      id: String(row.id),
      code: String(row.code ?? cleanCode),
      reward_credits: Number(row.reward_credits ?? rewardCredits),
      reward_gems: Number(row.reward_gems ?? rewardGems),
      max_uses: Number(row.max_uses ?? maxUses),
      used_count: Number(row.used_count ?? 0),
      expires_at: (row.expires_at as string | null) ?? null,
      created_by: (row.created_by as string | null) ?? null,
      created_at: String(row.created_at ?? new Date().toISOString()),
    }
  }

  // Local Preview Mode
  const codes = readJson<RedeemCodeRecord[]>(LOCAL_REDEEM_CODES_KEY, [])
  if (codes.some((c) => c.code.trim().toUpperCase() === cleanCode)) {
    throw new Error('REDEEM_CODE_DUPLICATE')
  }
  const created: RedeemCodeRecord = {
    id: createId(),
    code: cleanCode,
    reward_credits: rewardCredits,
    reward_gems: rewardGems,
    max_uses: maxUses,
    used_count: 0,
    expires_at: expiresAt,
    created_by: null,
    created_at: new Date().toISOString(),
  }
  writeJson(LOCAL_REDEEM_CODES_KEY, [created, ...codes])
  return created
}

export async function adminDeleteRedeemCode(codeId: string): Promise<boolean> {
  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase.rpc('admin_delete_redeem_code', {
      p_code_id: codeId,
    })
    if (error) {
      throw mapEconomyError(error.message)
    }
    return Boolean(data)
  }

  const codes = readJson<RedeemCodeRecord[]>(LOCAL_REDEEM_CODES_KEY, [])
  const next = codes.filter((c) => c.id !== codeId)
  writeJson(LOCAL_REDEEM_CODES_KEY, next)
  return next.length < codes.length
}
