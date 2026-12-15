import type { User } from '@supabase/supabase-js'
import type {
  DailyHabit,
  GrammarModeId,
  HabitInput,
  Language,
  MembershipBillingCycle,
  MembershipTier,
  StudyTask,
  TaskInput,
  UserProfile,
} from '../types'
import {
  type AchievementId,
  mergePermanentAchievements,
  normalizeAchievementIds,
} from './achievements'
import { translateErrorMessage } from './authErrors'
import {
  DEFAULT_FREE_DAILY_ROUTINES,
  FREE_DAILY_HABIT_SLOTS,
  computeLegacyHabitSlotMigration,
  resolveHabitRoutineType,
  resolveHabitSlots,
  splitHabitsByRoutineType,
} from './dailyRoutines'
import {
  getLocalDateString,
  getOffsetDateString,
  getTomorrowDateString,
} from './date'
import { normalizeUnlockedGrammarModes } from './grammarService'
import {
  getDailyFreeCreditsAmount,
  getEffectiveMembershipTier,
  normalizeBillingCycle,
  normalizeMembershipTier,
} from './membership'
import { calculateNextStreak } from './streak'
import { generateLocalFriendCode } from './socialService'
import { isSupabaseConfigured, supabase } from './supabase'

export interface AuthResult {
  profile: UserProfile | null
  needsEmailConfirmation?: boolean
  streakNotice?: string | null
}

// ---------------------------------------------------------------------------
// Local Preview Storage (used ONLY when .env still contains placeholder keys)
// ---------------------------------------------------------------------------
const LOCAL_USERS_KEY = 'study_planner_preview_users_v1'
const LOCAL_SESSION_KEY = 'study_planner_preview_session_v1'
const LOCAL_TASKS_KEY = 'study_planner_preview_tasks_v1'
const LOCAL_HABITS_KEY = 'study_planner_preview_habits_v1'

export const DEFAULT_USER_CREDITS = 20
export const DAILY_FREE_CREDITS = 5
export const DISPLAY_NAME_CHANGE_COST = 1000
export const AVATAR_CHANGE_COST = 1500

interface LocalStoredUser {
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
  emeralds?: number
  gem_exchange_date?: string | null
  gem_exchange_count?: number
  emerald_exchange_date?: string | null
  emerald_exchange_count?: number
  daily_habit_slots?: number
  legacy_habit_quota_migrated?: boolean
  membership_tier?: MembershipTier
  membership_billing_cycle?: MembershipBillingCycle | null
  membership_expires_at?: string | null
  membership_auto_renew?: boolean
  unlocked_grammar_modes?: GrammarModeId[]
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

function createUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return `id-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
}

function createSampleTasks(userId: string): StudyTask[] {
  const now = new Date()
  const nowIso = now.toISOString()
  const today = getLocalDateString(now)
  const tomorrow = getTomorrowDateString(now)
  const twoDaysAgoIso = new Date(now.getTime() - 2 * 86400000).toISOString()
  const oneDayAgoIso = new Date(now.getTime() - 1 * 86400000).toISOString()

  return [
    {
      id: createUuid(),
      user_id: userId,
      title: 'ทบทวนสูตรอนุพันธ์และทำแบบฝึกหัดบทที่ 3',
      subject: 'คณิตศาสตร์',
      notes: 'เน้นข้อสอบท้ายบท 10 ข้อ',
      due_date: today,
      is_completed: true,
      completed_at: oneDayAgoIso,
      created_at: twoDaysAgoIso,
      updated_at: oneDayAgoIso,
    },
    {
      id: createUuid(),
      user_id: userId,
      title: 'สรุปคำศัพท์ Reading ชุดที่ 4 และฝึกอ่านจับใจความ',
      subject: 'ภาษาอังกฤษ',
      notes: 'จดศัพท์ใหม่ลงสมุด 25 คำ',
      due_date: today,
      is_completed: false,
      completed_at: null,
      created_at: twoDaysAgoIso,
      updated_at: nowIso,
    },
    {
      id: createUuid(),
      user_id: userId,
      title: 'อ่านสรุปพันธุศาสตร์และวาดแผนภาพการแบ่งเซลล์',
      subject: 'วิทยาศาสตร์',
      notes: 'บทที่ 5 หน้า 82–96',
      due_date: tomorrow,
      is_completed: false,
      completed_at: null,
      created_at: oneDayAgoIso,
      updated_at: nowIso,
    },
    {
      id: createUuid(),
      user_id: userId,
      title: 'ฝึกเขียนโจทย์ Array และ Recursion ภาษา Python',
      subject: 'คอมพิวเตอร์',
      notes: 'ทำโจทย์ 3 ข้อบนสมุดบันทึก',
      due_date: tomorrow,
      is_completed: true,
      completed_at: nowIso,
      created_at: twoDaysAgoIso,
      updated_at: nowIso,
    },
  ]
}

function createSampleHabits(userId: string): DailyHabit[] {
  const nowMs = Date.now()
  const d0 = getLocalDateString()
  const d1 = getOffsetDateString(-1)
  const d2 = getOffsetDateString(-2)
  const d3 = getOffsetDateString(-3)
  const d4 = getOffsetDateString(-4)

  const basicSeeds: DailyHabit[] = DEFAULT_FREE_DAILY_ROUTINES.slice(0, 8).map(
    (item, idx) => {
      const ts = new Date(nowMs + idx * 1000).toISOString()
      let completedDates: string[] = []
      if (idx < 3) {
        completedDates = [d4, d3, d2, d1, d0]
      } else if (idx < 5) {
        completedDates = [d3, d1, d0]
      } else if (idx < 7) {
        completedDates = [d4, d2, d1]
      }
      return {
        id: createUuid(),
        user_id: userId,
        title: item.titleTh,
        icon: item.icon,
        routine_type: 'basic',
        completed_dates: completedDates,
        created_at: ts,
        updated_at: ts,
      }
    },
  )

  const personalSeeds: DailyHabit[] = [
    {
      id: createUuid(),
      user_id: userId,
      title: 'ดื่มน้ำครบ 8 ขวด',
      icon: 'droplets',
      routine_type: 'personal',
      completed_dates: [d2, d1, d0],
      created_at: new Date(nowMs + 10000).toISOString(),
      updated_at: new Date(nowMs + 10000).toISOString(),
    },
    {
      id: createUuid(),
      user_id: userId,
      title: 'ออกกำลังกาย 30 นาที',
      icon: 'dumbbell',
      routine_type: 'personal',
      completed_dates: [d3, d1],
      created_at: new Date(nowMs + 11000).toISOString(),
      updated_at: new Date(nowMs + 11000).toISOString(),
    },
  ]

  return [...basicSeeds, ...personalSeeds]
}

function toUserProfile(u: LocalStoredUser): UserProfile {
  const credits =
    typeof u.credits === 'number' ? u.credits : DEFAULT_USER_CREDITS
  const gems = typeof u.gems === 'number' ? u.gems : 0
  const emeralds = typeof u.emeralds === 'number' ? u.emeralds : 0
  const loginStreak = Math.max(u.login_streak ?? u.streak_count ?? 1, 1)
  const bestStreak = Math.max(loginStreak, u.longest_streak ?? 1)
  const rawTier = normalizeMembershipTier(u.membership_tier)
  const rawExpires = u.membership_expires_at ?? null
  const activeTier = getEffectiveMembershipTier({
    membership_tier: rawTier,
    membership_expires_at: rawExpires,
  })
  return {
    id: u.id,
    email: u.email,
    display_name: u.display_name,
    avatar_url: u.avatar_url ?? null,
    friend_code: u.friend_code || generateLocalFriendCode(u.id),
    streak_count: u.streak_count,
    login_streak: loginStreak,
    longest_streak: bestStreak,
    study_progress: u.study_progress ?? 0,
    credits,
    gems,
    emeralds,
    gem_exchange_date: u.gem_exchange_date ?? null,
    gem_exchange_count: u.gem_exchange_count ?? 0,
    emerald_exchange_date: u.emerald_exchange_date ?? null,
    emerald_exchange_count: u.emerald_exchange_count ?? 0,
    daily_habit_slots: Math.max(
      FREE_DAILY_HABIT_SLOTS,
      u.daily_habit_slots ?? FREE_DAILY_HABIT_SLOTS,
    ),
    membership_tier: activeTier,
    membership_billing_cycle:
      activeTier === 'free'
        ? null
        : normalizeBillingCycle(u.membership_billing_cycle),
    membership_expires_at: activeTier === 'free' ? null : rawExpires,
    membership_auto_renew:
      activeTier === 'free' ? false : Boolean(u.membership_auto_renew),
    unlocked_grammar_modes: normalizeUnlockedGrammarModes(
      u.unlocked_grammar_modes,
    ),
    xo_quota_date: u.xo_quota_date ?? null,
    xo_5x_free_used: u.xo_5x_free_used ?? 0,
    xo_10x_free_used: u.xo_10x_free_used ?? 0,
    xo_5x_bonus_quota: u.xo_5x_bonus_quota ?? 0,
    xo_10x_bonus_quota: u.xo_10x_bonus_quota ?? 0,
    last_daily_credit_date: u.last_daily_credit_date ?? null,
    unlocked_achievements: mergePermanentAchievements(
      u.id,
      credits,
      u.unlocked_achievements,
      bestStreak,
    ),
    is_admin: Boolean(u.is_admin),
    last_login_date: u.last_login_date,
    created_at: u.created_at,
  }
}

// ---------------------------------------------------------------------------
// Supabase Profile & Streak Synchronization (supports Email & Google OAuth)
// ---------------------------------------------------------------------------
export async function syncSupabaseProfile(user: User): Promise<{
  profile: UserProfile
  streakNotice: string | null
}> {
  if (!supabase) {
    throw new Error('Supabase ยังไม่ได้ตั้งค่า')
  }

  const meta = user.user_metadata ?? {}
  const metaName =
    (typeof meta.display_name === 'string' && meta.display_name.trim()) ||
    (typeof meta.full_name === 'string' && meta.full_name.trim()) ||
    (typeof meta.name === 'string' && meta.name.trim()) ||
    ''
  const metaAvatar =
    (typeof meta.avatar_url === 'string' && meta.avatar_url.trim()) ||
    (typeof meta.picture === 'string' && meta.picture.trim()) ||
    null

  const fallbackName =
    metaName || (user.email ? user.email.split('@')[0] : 'ผู้เรียน')
  const fallbackFriendCode = generateLocalFriendCode(user.id)

  const { data: existing, error: fetchError } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', user.id)
    .maybeSingle()

  if (fetchError) {
    throw new Error(translateErrorMessage(fetchError.message))
  }

  const today = getLocalDateString()

  if (!existing) {
    const newRow: Record<string, unknown> = {
      id: user.id,
      email: user.email ?? '',
      display_name: fallbackName,
      friend_code: fallbackFriendCode,
      streak_count: 1,
      login_streak: 1,
      longest_streak: 1,
      credits: DEFAULT_USER_CREDITS,
      gems: 0,
      last_login_date: today,
    }
    if (metaAvatar) {
      newRow.avatar_url = metaAvatar
    }
    let { data: inserted, error: insertError } = await supabase
      .from('profiles')
      .upsert(newRow, { onConflict: 'id' })
      .select('*')
      .single()

    if (
      insertError &&
      /avatar_url|friend_code|credits|gems|login_streak|email/i.test(
        insertError.message,
      )
    ) {
      const retry = await supabase
        .from('profiles')
        .upsert(
          {
            id: user.id,
            display_name: fallbackName,
            streak_count: 1,
            longest_streak: 1,
            last_login_date: today,
          },
          { onConflict: 'id' },
        )
        .select('*')
        .single()
      inserted = retry.data
      insertError = retry.error
    }

    if (insertError || !inserted) {
      throw new Error(
        translateErrorMessage(insertError?.message ?? 'ไม่สามารถสร้างโปรไฟล์ได้'),
      )
    }

    const insertedCredits =
      typeof inserted.credits === 'number'
        ? inserted.credits
        : DEFAULT_USER_CREDITS
    const insertedStreak = Math.max(
      typeof inserted.login_streak === 'number' ? inserted.login_streak : 1,
      typeof inserted.streak_count === 'number' ? inserted.streak_count : 1,
    )
    const insertedRawTier = normalizeMembershipTier(inserted.membership_tier)
    const insertedRawExp =
      typeof inserted.membership_expires_at === 'string'
        ? inserted.membership_expires_at
        : null
    const insertedActiveTier = getEffectiveMembershipTier({
      membership_tier: insertedRawTier,
      membership_expires_at: insertedRawExp,
    })

    return {
      profile: {
        id: inserted.id,
        email: user.email ?? inserted.email ?? '',
        display_name: inserted.display_name || fallbackName,
        avatar_url: inserted.avatar_url ?? metaAvatar,
        friend_code: inserted.friend_code || fallbackFriendCode,
        streak_count: inserted.streak_count ?? 1,
        login_streak: insertedStreak,
        longest_streak: inserted.longest_streak ?? insertedStreak,
        study_progress: inserted.study_progress ?? 0,
        credits: insertedCredits,
        gems: typeof inserted.gems === 'number' ? inserted.gems : 0,
        emeralds: typeof inserted.emeralds === 'number' ? inserted.emeralds : 0,
        gem_exchange_date: inserted.gem_exchange_date ?? null,
        gem_exchange_count:
          typeof inserted.gem_exchange_count === 'number'
            ? inserted.gem_exchange_count
            : 0,
        emerald_exchange_date: inserted.emerald_exchange_date ?? null,
        emerald_exchange_count:
          typeof inserted.emerald_exchange_count === 'number'
            ? inserted.emerald_exchange_count
            : 0,
        daily_habit_slots: resolveHabitSlots(
          inserted.daily_habit_slots,
          inserted.purchased_habit_slots,
        ),
        membership_tier: insertedActiveTier,
        membership_billing_cycle:
          insertedActiveTier === 'free'
            ? null
            : normalizeBillingCycle(inserted.membership_billing_cycle),
        membership_expires_at:
          insertedActiveTier === 'free' ? null : insertedRawExp,
        membership_auto_renew:
          insertedActiveTier === 'free'
            ? false
            : Boolean(inserted.membership_auto_renew),
        unlocked_grammar_modes: normalizeUnlockedGrammarModes(
          inserted.unlocked_grammar_modes,
        ),
        xo_quota_date: inserted.xo_quota_date ?? null,
        xo_5x_free_used:
          typeof inserted.xo_5x_free_used === 'number'
            ? inserted.xo_5x_free_used
            : 0,
        xo_10x_free_used:
          typeof inserted.xo_10x_free_used === 'number'
            ? inserted.xo_10x_free_used
            : 0,
        xo_5x_bonus_quota:
          typeof inserted.xo_5x_bonus_quota === 'number'
            ? inserted.xo_5x_bonus_quota
            : 0,
        xo_10x_bonus_quota:
          typeof inserted.xo_10x_bonus_quota === 'number'
            ? inserted.xo_10x_bonus_quota
            : 0,
        last_daily_credit_date: inserted.last_daily_credit_date ?? null,
        unlocked_achievements: mergePermanentAchievements(
          inserted.id,
          insertedCredits,
          normalizeAchievementIds(inserted.unlocked_achievements),
          insertedStreak,
        ),
        is_admin: Boolean(inserted.is_admin),
        last_login_date: inserted.last_login_date,
        created_at: inserted.created_at,
        updated_at: inserted.updated_at,
      },
      streakNotice: null,
    }
  }

  const baseStreak = Math.max(
    typeof existing.login_streak === 'number' ? existing.login_streak : 0,
    typeof existing.streak_count === 'number' ? existing.streak_count : 0,
  )
  const calc = calculateNextStreak(
    baseStreak,
    existing.longest_streak,
    existing.last_login_date,
  )

  const missingFriendCode =
    !existing.friend_code || !String(existing.friend_code).trim()
  const missingEmail =
    Boolean(user.email) && (!existing.email || !String(existing.email).trim())
  const needsLoginStreakSync =
    typeof existing.login_streak === 'number' &&
    existing.login_streak !== calc.streak_count
  const needsUpdate =
    calc.status !== 'same_day' ||
    !existing.display_name ||
    existing.streak_count !== calc.streak_count ||
    needsLoginStreakSync ||
    missingFriendCode ||
    missingEmail

  let finalRow = existing

  if (needsUpdate) {
    const updatePayload: Record<string, unknown> = {
      display_name: existing.display_name?.trim() || fallbackName,
      streak_count: calc.streak_count,
      login_streak: calc.streak_count,
      longest_streak: calc.longest_streak,
      last_login_date: calc.last_login_date,
    }
    if (missingFriendCode) {
      updatePayload.friend_code = fallbackFriendCode
    }
    if (missingEmail && user.email) {
      updatePayload.email = user.email
    }

    let { data: updated, error: updateError } = await supabase
      .from('profiles')
      .update(updatePayload)
      .eq('id', user.id)
      .select('*')
      .single()

    if (
      updateError &&
      /friend_code|login_streak|email/i.test(updateError.message)
    ) {
      delete updatePayload.friend_code
      delete updatePayload.login_streak
      delete updatePayload.email
      const retry = await supabase
        .from('profiles')
        .update(updatePayload)
        .eq('id', user.id)
        .select('*')
        .single()
      updated = retry.data
      updateError = retry.error
    }

    if (updateError) {
      throw new Error(translateErrorMessage(updateError.message))
    }
    if (updated) {
      finalRow = updated
    }
  }

  const streakNotice =
    calc.status === 'incremented'
      ? `🔥 ${calc.streak_count}`
      : calc.status === 'reset'
        ? 'RESET_1'
        : null

  const finalCredits =
    typeof finalRow.credits === 'number'
      ? finalRow.credits
      : DEFAULT_USER_CREDITS
  const finalLoginStreak = Math.max(
    typeof finalRow.login_streak === 'number' ? finalRow.login_streak : 1,
    typeof finalRow.streak_count === 'number' ? finalRow.streak_count : 1,
  )
  const finalLongestStreak = Math.max(
    finalLoginStreak,
    typeof finalRow.longest_streak === 'number' ? finalRow.longest_streak : 1,
  )
  const finalRawTier = normalizeMembershipTier(finalRow.membership_tier)
  const finalRawExp =
    typeof finalRow.membership_expires_at === 'string'
      ? finalRow.membership_expires_at
      : null
  const finalActiveTier = getEffectiveMembershipTier({
    membership_tier: finalRawTier,
    membership_expires_at: finalRawExp,
  })

  return {
    profile: {
      id: finalRow.id,
      email: user.email ?? finalRow.email ?? '',
      display_name: finalRow.display_name || fallbackName,
      avatar_url: finalRow.avatar_url ?? metaAvatar,
      friend_code: finalRow.friend_code || fallbackFriendCode,
      streak_count: finalLoginStreak,
      login_streak: finalLoginStreak,
      longest_streak: finalLongestStreak,
      study_progress: finalRow.study_progress ?? 0,
      credits: finalCredits,
      gems: typeof finalRow.gems === 'number' ? finalRow.gems : 0,
      emeralds: typeof finalRow.emeralds === 'number' ? finalRow.emeralds : 0,
      gem_exchange_date: finalRow.gem_exchange_date ?? null,
      gem_exchange_count:
        typeof finalRow.gem_exchange_count === 'number'
          ? finalRow.gem_exchange_count
          : 0,
      emerald_exchange_date: finalRow.emerald_exchange_date ?? null,
      emerald_exchange_count:
        typeof finalRow.emerald_exchange_count === 'number'
          ? finalRow.emerald_exchange_count
          : 0,
      daily_habit_slots: resolveHabitSlots(
        finalRow.daily_habit_slots,
        finalRow.purchased_habit_slots,
      ),
      membership_tier: finalActiveTier,
      membership_billing_cycle:
        finalActiveTier === 'free'
          ? null
          : normalizeBillingCycle(finalRow.membership_billing_cycle),
      membership_expires_at: finalActiveTier === 'free' ? null : finalRawExp,
      membership_auto_renew:
        finalActiveTier === 'free'
          ? false
          : Boolean(finalRow.membership_auto_renew),
      unlocked_grammar_modes: normalizeUnlockedGrammarModes(
        finalRow.unlocked_grammar_modes,
      ),
      xo_quota_date: finalRow.xo_quota_date ?? null,
      xo_5x_free_used:
        typeof finalRow.xo_5x_free_used === 'number'
          ? finalRow.xo_5x_free_used
          : 0,
      xo_10x_free_used:
        typeof finalRow.xo_10x_free_used === 'number'
          ? finalRow.xo_10x_free_used
          : 0,
      xo_5x_bonus_quota:
        typeof finalRow.xo_5x_bonus_quota === 'number'
          ? finalRow.xo_5x_bonus_quota
          : 0,
      xo_10x_bonus_quota:
        typeof finalRow.xo_10x_bonus_quota === 'number'
          ? finalRow.xo_10x_bonus_quota
          : 0,
      last_daily_credit_date: finalRow.last_daily_credit_date ?? null,
      unlocked_achievements: mergePermanentAchievements(
        finalRow.id,
        finalCredits,
        normalizeAchievementIds(finalRow.unlocked_achievements),
        finalLongestStreak,
      ),
      is_admin: Boolean(finalRow.is_admin),
      last_login_date: finalRow.last_login_date,
      created_at: finalRow.created_at,
      updated_at: finalRow.updated_at,
    },
    streakNotice,
  }
}

function applyLocalLegacyHabitQuota(user: LocalStoredUser): {
  user: LocalStoredUser
  changed: boolean
} {
  const allHabits = readJson<DailyHabit[]>(LOCAL_HABITS_KEY, [])
  let habitsUpdated = false
  const nextAllHabits = allHabits.map((h) => {
    if (h.user_id !== user.id) return h
    if (h.routine_type === 'basic' || h.routine_type === 'personal') return h
    habitsUpdated = true
    return { ...h, routine_type: resolveHabitRoutineType(h) }
  })
  if (habitsUpdated) {
    writeJson(LOCAL_HABITS_KEY, nextAllHabits)
  }

  const userHabits = nextAllHabits.filter((h) => h.user_id === user.id)
  const migrated = computeLegacyHabitSlotMigration(
    user.daily_habit_slots,
    userHabits,
    Boolean(user.legacy_habit_quota_migrated),
  )

  const changed =
    !user.legacy_habit_quota_migrated ||
    migrated.daily_habit_slots !==
      (user.daily_habit_slots ?? FREE_DAILY_HABIT_SLOTS)

  if (!changed) {
    return { user, changed: false }
  }

  return {
    user: {
      ...user,
      daily_habit_slots: migrated.daily_habit_slots,
      legacy_habit_quota_migrated: true,
    },
    changed: true,
  }
}

// ---------------------------------------------------------------------------
// Auth API
// ---------------------------------------------------------------------------
export async function getInitialSessionProfile(): Promise<AuthResult> {
  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase.auth.getSession()
    if (error || !data.session?.user) {
      return { profile: null }
    }
    const { profile, streakNotice } = await syncSupabaseProfile(data.session.user)
    return { profile, streakNotice }
  }

  // Local Preview Mode
  const sessionUserId = window.localStorage.getItem(LOCAL_SESSION_KEY)
  if (!sessionUserId) return { profile: null }

  const users = readJson<LocalStoredUser[]>(LOCAL_USERS_KEY, [])
  const idx = users.findIndex((u) => u.id === sessionUserId)
  if (idx === -1) return { profile: null }

  const legacyCheck = applyLocalLegacyHabitQuota(users[idx])
  const current = legacyCheck.user
  const calc = calculateNextStreak(
    current.streak_count,
    current.longest_streak,
    current.last_login_date,
  )

  if (calc.status !== 'same_day' || legacyCheck.changed) {
    users[idx] = {
      ...current,
      streak_count: calc.streak_count,
      longest_streak: calc.longest_streak,
      last_login_date: calc.last_login_date,
    }
    writeJson(LOCAL_USERS_KEY, users)
  }

  return {
    profile: toUserProfile(users[idx]),
    streakNotice: calc.status === 'incremented' ? `🔥 ${calc.streak_count}` : null,
  }
}

export async function signUpWithEmail(
  email: string,
  password: string,
  displayName: string,
): Promise<AuthResult> {
  const cleanEmail = email.trim().toLowerCase()
  const cleanName = displayName.trim() || cleanEmail.split('@')[0]

  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase.auth.signUp({
      email: cleanEmail,
      password,
      options: {
        data: {
          display_name: cleanName,
        },
      },
    })

    if (error) {
      throw new Error(translateErrorMessage(error.message))
    }

    if (!data.session?.user) {
      return { profile: null, needsEmailConfirmation: true }
    }

    const { profile } = await syncSupabaseProfile(data.session.user)
    return { profile, needsEmailConfirmation: false }
  }

  const users = readJson<LocalStoredUser[]>(LOCAL_USERS_KEY, [])
  if (users.some((u) => u.email === cleanEmail)) {
    throw new Error('อีเมลนี้ถูกสมัครใช้งานแล้ว กรุณาเข้าสู่ระบบแทน')
  }

  const today = getLocalDateString()
  const newUserId = createUuid()
  const newUser: LocalStoredUser = {
    id: newUserId,
    email: cleanEmail,
    password,
    display_name: cleanName,
    friend_code: generateLocalFriendCode(newUserId),
    streak_count: 1,
    login_streak: 1,
    longest_streak: 1,
    study_progress: 0,
    credits: DEFAULT_USER_CREDITS,
    gems: 0,
    emeralds: 0,
    daily_habit_slots: FREE_DAILY_HABIT_SLOTS,
    legacy_habit_quota_migrated: true,
    membership_tier: 'free',
    membership_billing_cycle: null,
    membership_expires_at: null,
    membership_auto_renew: false,
    unlocked_grammar_modes: ['conversation'],
    is_admin: users.length === 0,
    last_login_date: today,
    created_at: new Date().toISOString(),
  }

  users.push(newUser)
  writeJson(LOCAL_USERS_KEY, users)
  window.localStorage.setItem(LOCAL_SESSION_KEY, newUser.id)

  return { profile: toUserProfile(newUser), needsEmailConfirmation: false }
}

export async function signInWithEmail(
  email: string,
  password: string,
): Promise<AuthResult> {
  const cleanEmail = email.trim().toLowerCase()

  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase.auth.signInWithPassword({
      email: cleanEmail,
      password,
    })

    if (error) {
      throw new Error(translateErrorMessage(error.message))
    }

    if (!data.user) {
      throw new Error('ไม่สามารถเข้าสู่ระบบได้ กรุณาลองใหม่อีกครั้ง')
    }

    const { profile, streakNotice } = await syncSupabaseProfile(data.user)
    return { profile, streakNotice }
  }

  const users = readJson<LocalStoredUser[]>(LOCAL_USERS_KEY, [])
  const idx = users.findIndex((u) => u.email === cleanEmail && u.password === password)
  if (idx === -1) {
    throw new Error('อีเมลหรือรหัสผ่านไม่ถูกต้อง กรุณาตรวจสอบอีกครั้ง')
  }

  const legacyMigratedUser = applyLocalLegacyHabitQuota(users[idx]).user
  const calc = calculateNextStreak(
    Math.max(legacyMigratedUser.login_streak ?? 0, legacyMigratedUser.streak_count),
    legacyMigratedUser.longest_streak,
    legacyMigratedUser.last_login_date,
  )

  users[idx] = {
    ...legacyMigratedUser,
    friend_code:
      legacyMigratedUser.friend_code || generateLocalFriendCode(legacyMigratedUser.id),
    streak_count: calc.streak_count,
    login_streak: calc.streak_count,
    longest_streak: calc.longest_streak,
    credits:
      typeof legacyMigratedUser.credits === 'number'
        ? legacyMigratedUser.credits
        : DEFAULT_USER_CREDITS,
    gems: typeof legacyMigratedUser.gems === 'number' ? legacyMigratedUser.gems : 0,
    emeralds:
      typeof legacyMigratedUser.emeralds === 'number' ? legacyMigratedUser.emeralds : 0,
    daily_habit_slots: Math.max(
      FREE_DAILY_HABIT_SLOTS,
      legacyMigratedUser.daily_habit_slots ?? FREE_DAILY_HABIT_SLOTS,
    ),
    legacy_habit_quota_migrated: true,
    unlocked_grammar_modes: normalizeUnlockedGrammarModes(
      legacyMigratedUser.unlocked_grammar_modes,
    ),
    last_login_date: calc.last_login_date,
  }
  writeJson(LOCAL_USERS_KEY, users)
  window.localStorage.setItem(LOCAL_SESSION_KEY, users[idx].id)

  return {
    profile: toUserProfile(users[idx]),
    streakNotice: calc.status === 'incremented' ? `🔥 ${calc.streak_count}` : null,
  }
}

export async function signInWithGoogle(): Promise<void> {
  if (!isSupabaseConfigured || !supabase) {
    throw new Error('GOOGLE_OAUTH_REQUIRES_SUPABASE')
  }

  const { error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo: window.location.origin,
    },
  })

  if (error) {
    throw new Error(translateErrorMessage(error.message))
  }
}

export async function enterPreviewDemoAccount(): Promise<AuthResult> {
  const demoEmail = 'demo@studyplanner.local'
  const users = readJson<LocalStoredUser[]>(LOCAL_USERS_KEY, [])
  let demoUser = users.find((u) => u.email === demoEmail)
  const today = getLocalDateString()

  if (!demoUser) {
    demoUser = {
      id: 'demo-user-local',
      email: demoEmail,
      password: 'demopassword',
      display_name: 'นักอ่านตัวอย่าง',
      friend_code: 'STU-1024',
      streak_count: 5,
      login_streak: 5,
      longest_streak: 5,
      study_progress: 50,
      credits: 3000,
      gems: 50,
      emeralds: 6,
      daily_habit_slots: FREE_DAILY_HABIT_SLOTS + 2,
      legacy_habit_quota_migrated: true,
      membership_tier: 'free',
      membership_billing_cycle: null,
      membership_expires_at: null,
      membership_auto_renew: false,
      unlocked_grammar_modes: ['conversation'],
      is_admin: true,
      last_login_date: today,
      created_at: new Date().toISOString(),
    }
    users.push(demoUser)
    writeJson(LOCAL_USERS_KEY, users)
  } else {
    let changed = false
    if (!demoUser.friend_code) {
      demoUser.friend_code = 'STU-1024'
      changed = true
    }
    if (typeof demoUser.credits !== 'number') {
      demoUser.credits = 500
      changed = true
    }
    if (typeof demoUser.gems !== 'number') {
      demoUser.gems = 25
      changed = true
    }
    if (typeof demoUser.emeralds !== 'number') {
      demoUser.emeralds = 6
      changed = true
    }
    if (typeof demoUser.daily_habit_slots !== 'number') {
      demoUser.daily_habit_slots = FREE_DAILY_HABIT_SLOTS
      changed = true
    }
    if (!Array.isArray(demoUser.unlocked_grammar_modes)) {
      demoUser.unlocked_grammar_modes = ['conversation']
      changed = true
    }
    const legacyCheck = applyLocalLegacyHabitQuota(demoUser)
    if (legacyCheck.changed) {
      demoUser.daily_habit_slots = legacyCheck.user.daily_habit_slots
      demoUser.legacy_habit_quota_migrated = true
      changed = true
    }
    if (changed) writeJson(LOCAL_USERS_KEY, users)
  }

  const allTasks = readJson<StudyTask[]>(LOCAL_TASKS_KEY, [])
  if (!allTasks.some((t) => t.user_id === demoUser.id)) {
    writeJson(LOCAL_TASKS_KEY, [...createSampleTasks(demoUser.id), ...allTasks])
  }

  const allHabits = readJson<DailyHabit[]>(LOCAL_HABITS_KEY, [])
  if (!allHabits.some((h) => h.user_id === demoUser.id)) {
    writeJson(LOCAL_HABITS_KEY, [...createSampleHabits(demoUser.id), ...allHabits])
  }

  window.localStorage.setItem(LOCAL_SESSION_KEY, demoUser.id)
  return { profile: toUserProfile(demoUser) }
}

export async function fetchUserCredits(userId: string): Promise<number> {
  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase
      .from('profiles')
      .select('credits')
      .eq('id', userId)
      .maybeSingle()

    if (!error && data && typeof data.credits === 'number') {
      return data.credits
    }
    return DEFAULT_USER_CREDITS
  }

  const users = readJson<LocalStoredUser[]>(LOCAL_USERS_KEY, [])
  const found = users.find((u) => u.id === userId)
  return found && typeof found.credits === 'number'
    ? found.credits
    : DEFAULT_USER_CREDITS
}

export function updateLocalPreviewUserCredits(
  userId: string,
  delta: number,
): number {
  const users = readJson<LocalStoredUser[]>(LOCAL_USERS_KEY, [])
  const idx = users.findIndex((u) => u.id === userId)
  if (idx === -1) return Math.max(0, DEFAULT_USER_CREDITS + delta)
  const current =
    typeof users[idx].credits === 'number'
      ? users[idx].credits!
      : DEFAULT_USER_CREDITS
  const next = Math.max(0, current + delta)
  users[idx] = { ...users[idx], credits: next }
  writeJson(LOCAL_USERS_KEY, users)
  return next
}

export interface DailyCreditClaimResult {
  claimed: boolean
  credits: number
  lastDailyCreditDate: string | null
  rewardAmount: number
}

export async function fetchUserCreditStatus(userId: string): Promise<{
  credits: number
  lastDailyCreditDate: string | null
  unlockedAchievements: AchievementId[]
}> {
  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase
      .from('profiles')
      .select('credits, last_daily_credit_date, unlocked_achievements')
      .eq('id', userId)
      .maybeSingle()

    if (!error && data) {
      const credits =
        typeof data.credits === 'number' ? data.credits : DEFAULT_USER_CREDITS
      const unlocked = mergePermanentAchievements(
        userId,
        credits,
        normalizeAchievementIds(data.unlocked_achievements),
      )
      return {
        credits,
        lastDailyCreditDate:
          typeof data.last_daily_credit_date === 'string'
            ? data.last_daily_credit_date
            : null,
        unlockedAchievements: unlocked,
      }
    }

    // Fallback when unlocked_achievements column hasn't been added yet
    const fallbackRes = await supabase
      .from('profiles')
      .select('credits, last_daily_credit_date')
      .eq('id', userId)
      .maybeSingle()

    if (!fallbackRes.error && fallbackRes.data) {
      const credits =
        typeof fallbackRes.data.credits === 'number'
          ? fallbackRes.data.credits
          : DEFAULT_USER_CREDITS
      return {
        credits,
        lastDailyCreditDate:
          typeof fallbackRes.data.last_daily_credit_date === 'string'
            ? fallbackRes.data.last_daily_credit_date
            : null,
        unlockedAchievements: mergePermanentAchievements(userId, credits),
      }
    }

    const credits = await fetchUserCredits(userId)
    return {
      credits,
      lastDailyCreditDate: null,
      unlockedAchievements: mergePermanentAchievements(userId, credits),
    }
  }

  const users = readJson<LocalStoredUser[]>(LOCAL_USERS_KEY, [])
  const found = users.find((u) => u.id === userId)
  const credits =
    found && typeof found.credits === 'number'
      ? found.credits
      : DEFAULT_USER_CREDITS
  return {
    credits,
    lastDailyCreditDate: found?.last_daily_credit_date ?? null,
    unlockedAchievements: mergePermanentAchievements(userId, credits),
  }
}

export async function adjustBotMatchCredits(
  userId: string,
  delta: number,
): Promise<{ credits: number; unlockedAchievements: AchievementId[] }> {
  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase.rpc('bot_adjust_credits', {
      p_delta: delta,
    })

    if (!error && data) {
      const row = data as {
        credits?: unknown
        unlocked_achievements?: unknown
      }
      const nextCredits =
        typeof row.credits === 'number' ? row.credits : DEFAULT_USER_CREDITS
      const unlocked = mergePermanentAchievements(
        userId,
        nextCredits,
        normalizeAchievementIds(row.unlocked_achievements),
      )
      return { credits: nextCredits, unlockedAchievements: unlocked }
    }

    if (error && /INSUFFICIENT_CREDITS/i.test(error.message)) {
      throw new Error('INSUFFICIENT_CREDITS')
    }

    // Graceful fallback if bot_adjust_credits RPC has not been run yet in Supabase
    if (error && /Could not find the function|bot_adjust_credits/i.test(error.message)) {
      const current = await fetchUserCredits(userId)
      if (delta < 0 && current + delta < 0) {
        throw new Error('INSUFFICIENT_CREDITS')
      }
      const nextCredits = Math.max(0, current + delta)
      const { error: updateErr } = await supabase
        .from('profiles')
        .update({ credits: nextCredits })
        .eq('id', userId)
      if (updateErr) {
        throw new Error(translateErrorMessage(updateErr.message))
      }
      const unlocked = mergePermanentAchievements(userId, nextCredits)
      return { credits: nextCredits, unlockedAchievements: unlocked }
    }

    if (error) {
      throw new Error(translateErrorMessage(error.message))
    }
  }

  // Local Preview Mode
  const current = await fetchUserCredits(userId)
  if (delta < 0 && current + delta < 0) {
    throw new Error('INSUFFICIENT_CREDITS')
  }
  const nextCredits = updateLocalPreviewUserCredits(userId, delta)
  const unlocked = mergePermanentAchievements(userId, nextCredits)
  return { credits: nextCredits, unlockedAchievements: unlocked }
}

export async function syncPermanentAchievements(
  userId: string,
  currentCredits: number,
  profileUnlocked?: string[] | null,
  loginStreak = 0,
): Promise<AchievementId[]> {
  const merged = mergePermanentAchievements(
    userId,
    currentCredits,
    profileUnlocked,
    loginStreak,
  )

  if (isSupabaseConfigured && supabase && merged.length > 0) {
    try {
      const { data, error } = await supabase.rpc('sync_user_achievements')
      if (!error && data) {
        return mergePermanentAchievements(
          userId,
          currentCredits,
          normalizeAchievementIds(data),
          loginStreak,
        )
      }
      // Best-effort direct update if RPC isn't installed yet
      await supabase
        .from('profiles')
        .update({ unlocked_achievements: merged })
        .eq('id', userId)
    } catch {
      // localStorage already persists unlocked achievements permanently
    }
  }

  return merged
}

export async function claimDailyFreeCredits(
  userId: string,
): Promise<DailyCreditClaimResult> {
  const today = getLocalDateString()

  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase.rpc('claim_daily_free_credits', {
      p_local_date: today,
    })

    if (error) {
      if (/Could not find the function|last_daily_credit_date/i.test(error.message)) {
        throw new Error('DAILY_CREDIT_SCHEMA_NOT_READY')
      }
      throw new Error(translateErrorMessage(error.message))
    }

    const row = (data ?? {}) as {
      claimed?: unknown
      credits?: unknown
      reward_amount?: unknown
      last_daily_credit_date?: unknown
    }

    return {
      claimed: Boolean(row.claimed),
      credits:
        typeof row.credits === 'number' ? row.credits : DEFAULT_USER_CREDITS,
      lastDailyCreditDate:
        typeof row.last_daily_credit_date === 'string'
          ? row.last_daily_credit_date
          : today,
      rewardAmount:
        typeof row.reward_amount === 'number' && row.reward_amount > 0
          ? row.reward_amount
          : DAILY_FREE_CREDITS,
    }
  }

  // Local Preview Mode daily claim (respects active Study Plus / Study Pro membership!)
  const users = readJson<LocalStoredUser[]>(LOCAL_USERS_KEY, [])
  const idx = users.findIndex((u) => u.id === userId)
  if (idx === -1) {
    return {
      claimed: true,
      credits: DEFAULT_USER_CREDITS + DAILY_FREE_CREDITS,
      lastDailyCreditDate: today,
      rewardAmount: DAILY_FREE_CREDITS,
    }
  }

  const activeTier = getEffectiveMembershipTier({
    membership_tier: normalizeMembershipTier(users[idx].membership_tier),
    membership_expires_at: users[idx].membership_expires_at ?? null,
  })
  const rewardAmount = getDailyFreeCreditsAmount(activeTier)

  const currentCredits =
    typeof users[idx].credits === 'number'
      ? users[idx].credits!
      : DEFAULT_USER_CREDITS
  if (users[idx].last_daily_credit_date === today) {
    return {
      claimed: false,
      credits: currentCredits,
      lastDailyCreditDate: today,
      rewardAmount,
    }
  }

  const nextCredits = currentCredits + rewardAmount
  users[idx] = {
    ...users[idx],
    credits: nextCredits,
    last_daily_credit_date: today,
  }
  writeJson(LOCAL_USERS_KEY, users)
  return {
    claimed: true,
    credits: nextCredits,
    lastDailyCreditDate: today,
    rewardAmount,
  }
}

export async function signOutAccount(): Promise<void> {
  if (isSupabaseConfigured && supabase) {
    const { error } = await supabase.auth.signOut()
    if (error) {
      throw new Error(translateErrorMessage(error.message))
    }
    return
  }
  window.localStorage.removeItem(LOCAL_SESSION_KEY)
}

function mapProfileFeeError(message: string): Error {
  if (/INSUFFICIENT_CREDITS/i.test(message)) {
    return new Error('INSUFFICIENT_CREDITS')
  }
  if (/DISPLAY_NAME_UNCHANGED/i.test(message)) {
    return new Error('DISPLAY_NAME_UNCHANGED')
  }
  if (/DISPLAY_NAME_REQUIRED/i.test(message)) {
    return new Error('DISPLAY_NAME_REQUIRED')
  }
  if (/DISPLAY_NAME_TOO_LONG/i.test(message)) {
    return new Error('DISPLAY_NAME_TOO_LONG')
  }
  if (
    /Could not find the function|update_display_name_with_credits|update_avatar_with_credits/i.test(
      message,
    )
  ) {
    return new Error('PROFILE_FEE_SCHEMA_NOT_READY')
  }
  return new Error(translateErrorMessage(message))
}

export async function updateProfileDisplayName(
  userId: string,
  displayName: string,
): Promise<{ displayName: string; credits: number }> {
  const trimmed = displayName.trim()
  if (!trimmed) {
    throw new Error('DISPLAY_NAME_REQUIRED')
  }
  if (trimmed.length > 60) {
    throw new Error('DISPLAY_NAME_TOO_LONG')
  }

  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase.rpc(
      'update_display_name_with_credits',
      {
        p_display_name: trimmed,
      },
    )

    if (error || !data) {
      throw mapProfileFeeError(
        error?.message ?? 'ไม่สามารถบันทึกชื่อแสดงผลได้',
      )
    }

    const row = data as Record<string, unknown>
    const savedName =
      typeof row.display_name === 'string' && row.display_name.trim()
        ? row.display_name.trim()
        : trimmed
    const nextCredits =
      typeof row.credits === 'number'
        ? row.credits
        : Number(row.credits ?? 0)

    // Best-effort sync to auth metadata after atomic DB charge succeeds
    await supabase.auth
      .updateUser({ data: { display_name: savedName } })
      .catch(() => {})

    return { displayName: savedName, credits: nextCredits }
  }

  // Local Preview Mode atomic check & deduction
  const users = readJson<LocalStoredUser[]>(LOCAL_USERS_KEY, [])
  const idx = users.findIndex((u) => u.id === userId)
  if (idx === -1) {
    throw new Error('PROFILE_NOT_FOUND')
  }
  if (users[idx].display_name.trim() === trimmed) {
    throw new Error('DISPLAY_NAME_UNCHANGED')
  }
  const currentCredits =
    typeof users[idx].credits === 'number'
      ? users[idx].credits!
      : DEFAULT_USER_CREDITS
  if (currentCredits < DISPLAY_NAME_CHANGE_COST) {
    throw new Error('INSUFFICIENT_CREDITS')
  }

  const nextCredits = currentCredits - DISPLAY_NAME_CHANGE_COST
  users[idx] = {
    ...users[idx],
    display_name: trimmed,
    credits: nextCredits,
  }
  writeJson(LOCAL_USERS_KEY, users)
  return { displayName: trimmed, credits: nextCredits }
}

const AVATARS_BUCKET = 'avatars'
const MAX_AVATAR_BYTES = 5 * 1024 * 1024 // 5 MB

function readAvatarAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result)
      } else {
        reject(new Error('ไม่สามารถอ่านไฟล์รูปโปรไฟล์ได้'))
      }
    }
    reader.onerror = () => reject(new Error('ไม่สามารถอ่านไฟล์รูปโปรไฟล์ได้'))
    reader.readAsDataURL(file)
  })
}

export async function uploadUserAvatar(
  userId: string,
  file: File,
): Promise<{ avatarUrl: string; credits: number }> {
  if (!file.type.startsWith('image/')) {
    throw new Error('กรุณาเลือกไฟล์รูปภาพสำหรับรูปโปรไฟล์เท่านั้น')
  }
  if (file.size > MAX_AVATAR_BYTES) {
    throw new Error('รูปโปรไฟล์ต้องมีขนาดไม่เกิน 5 MB')
  }

  if (isSupabaseConfigured && supabase) {
    // Pre-check credits before uploading to Storage to avoid orphaned uploads
    const currentCredits = await fetchUserCredits(userId)
    if (currentCredits < AVATAR_CHANGE_COST) {
      throw new Error('INSUFFICIENT_CREDITS')
    }

    const rawExt = file.name.split('.').pop()?.toLowerCase().replace(/[^a-z0-9]/g, '')
    const ext = rawExt && rawExt.length <= 6 ? rawExt : 'png'
    const filePath = `${userId}/avatar-${Date.now()}.${ext}`

    const { error: uploadError } = await supabase.storage
      .from(AVATARS_BUCKET)
      .upload(filePath, file, {
        contentType: file.type || undefined,
        cacheControl: '3600',
        upsert: true,
      })

    if (uploadError) {
      throw new Error(translateErrorMessage(uploadError.message))
    }

    const { data } = supabase.storage
      .from(AVATARS_BUCKET)
      .getPublicUrl(filePath)

    if (!data?.publicUrl) {
      await supabase.storage.from(AVATARS_BUCKET).remove([filePath]).catch(() => {})
      throw new Error('ไม่สามารถสร้างลิงก์รูปโปรไฟล์ได้')
    }

    const avatarUrl = data.publicUrl
    const { data: rpcData, error: rpcError } = await supabase.rpc(
      'update_avatar_with_credits',
      {
        p_avatar_url: avatarUrl,
      },
    )

    if (rpcError || !rpcData) {
      // Clean up newly uploaded file if atomic credit deduction fails
      await supabase.storage.from(AVATARS_BUCKET).remove([filePath]).catch(() => {})
      throw mapProfileFeeError(
        rpcError?.message ?? 'ไม่สามารถบันทึกรูปโปรไฟล์ได้',
      )
    }

    const row = rpcData as Record<string, unknown>
    const savedUrl =
      typeof row.avatar_url === 'string' && row.avatar_url.trim()
        ? row.avatar_url.trim()
        : avatarUrl
    const nextCredits =
      typeof row.credits === 'number'
        ? row.credits
        : Number(row.credits ?? Math.max(0, currentCredits - AVATAR_CHANGE_COST))

    await supabase.auth
      .updateUser({ data: { avatar_url: savedUrl } })
      .catch(() => {})

    return { avatarUrl: savedUrl, credits: nextCredits }
  }

  // Local Preview Mode atomic check & deduction
  const users = readJson<LocalStoredUser[]>(LOCAL_USERS_KEY, [])
  const idx = users.findIndex((u) => u.id === userId)
  if (idx === -1) {
    throw new Error('PROFILE_NOT_FOUND')
  }
  const currentCredits =
    typeof users[idx].credits === 'number'
      ? users[idx].credits!
      : DEFAULT_USER_CREDITS
  if (currentCredits < AVATAR_CHANGE_COST) {
    throw new Error('INSUFFICIENT_CREDITS')
  }

  const dataUrl = await readAvatarAsDataUrl(file)
  const nextCredits = currentCredits - AVATAR_CHANGE_COST
  users[idx] = {
    ...users[idx],
    avatar_url: dataUrl,
    credits: nextCredits,
  }
  try {
    writeJson(LOCAL_USERS_KEY, users)
    return { avatarUrl: dataUrl, credits: nextCredits }
  } catch {
    // If dataUrl exceeds localStorage quota, still persist credit deduction and use object URL
    const objectUrl = URL.createObjectURL(file)
    users[idx] = { ...users[idx], avatar_url: undefined, credits: nextCredits }
    writeJson(LOCAL_USERS_KEY, users)
    return { avatarUrl: objectUrl, credits: nextCredits }
  }
}

// ---------------------------------------------------------------------------
// Study Tasks CRUD (public.tasks)
// ---------------------------------------------------------------------------
export async function fetchUserTasks(userId: string): Promise<StudyTask[]> {
  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase
      .from('tasks')
      .select(
        'id, user_id, title, subject, notes, due_date, is_completed, completed_at, created_at, updated_at',
      )
      .eq('user_id', userId)
      .order('created_at', { ascending: false })

    if (error) {
      throw new Error(translateErrorMessage(error.message))
    }

    return (data ?? []).map((row) => ({
      id: row.id,
      user_id: row.user_id,
      title: row.title,
      subject: row.subject || 'ทั่วไป',
      notes: row.notes ?? '',
      due_date: row.due_date ?? null,
      is_completed: Boolean(row.is_completed),
      completed_at: row.completed_at ?? null,
      created_at: row.created_at,
      updated_at: row.updated_at ?? row.created_at,
    }))
  }

  const allTasks = readJson<StudyTask[]>(LOCAL_TASKS_KEY, [])
  return allTasks
    .filter((t) => t.user_id === userId)
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
}

export async function createUserTask(
  userId: string,
  input: TaskInput,
): Promise<StudyTask> {
  const title = input.title.trim()
  const subject = input.subject.trim() || 'ทั่วไป'
  const notes = (input.notes ?? '').trim()
  const dueDate = input.due_date?.trim() ? input.due_date.trim() : null

  if (!title) {
    throw new Error('กรุณากรอกชื่อรายการอ่านหนังสือ')
  }

  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase
      .from('tasks')
      .insert({
        user_id: userId,
        title,
        subject,
        notes,
        due_date: dueDate,
        is_completed: false,
      })
      .select(
        'id, user_id, title, subject, notes, due_date, is_completed, completed_at, created_at, updated_at',
      )
      .single()

    if (error) {
      throw new Error(translateErrorMessage(error.message))
    }

    return {
      id: data.id,
      user_id: data.user_id,
      title: data.title,
      subject: data.subject || 'ทั่วไป',
      notes: data.notes ?? '',
      due_date: data.due_date ?? null,
      is_completed: Boolean(data.is_completed),
      completed_at: data.completed_at ?? null,
      created_at: data.created_at,
      updated_at: data.updated_at ?? data.created_at,
    }
  }

  const now = new Date().toISOString()
  const newTask: StudyTask = {
    id: createUuid(),
    user_id: userId,
    title,
    subject,
    notes,
    due_date: dueDate,
    is_completed: false,
    completed_at: null,
    created_at: now,
    updated_at: now,
  }
  const allTasks = readJson<StudyTask[]>(LOCAL_TASKS_KEY, [])
  writeJson(LOCAL_TASKS_KEY, [newTask, ...allTasks])
  return newTask
}

export async function updateUserTask(
  userId: string,
  taskId: string,
  input: TaskInput,
): Promise<StudyTask> {
  const title = input.title.trim()
  const subject = input.subject.trim() || 'ทั่วไป'
  const notes = (input.notes ?? '').trim()
  const dueDate = input.due_date?.trim() ? input.due_date.trim() : null

  if (!title) {
    throw new Error('กรุณากรอกชื่อรายการอ่านหนังสือ')
  }

  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase
      .from('tasks')
      .update({
        title,
        subject,
        notes,
        due_date: dueDate,
      })
      .eq('id', taskId)
      .eq('user_id', userId)
      .select(
        'id, user_id, title, subject, notes, due_date, is_completed, completed_at, created_at, updated_at',
      )
      .single()

    if (error) {
      throw new Error(translateErrorMessage(error.message))
    }

    return {
      id: data.id,
      user_id: data.user_id,
      title: data.title,
      subject: data.subject || 'ทั่วไป',
      notes: data.notes ?? '',
      due_date: data.due_date ?? null,
      is_completed: Boolean(data.is_completed),
      completed_at: data.completed_at ?? null,
      created_at: data.created_at,
      updated_at: data.updated_at ?? data.created_at,
    }
  }

  const allTasks = readJson<StudyTask[]>(LOCAL_TASKS_KEY, [])
  const idx = allTasks.findIndex((t) => t.id === taskId && t.user_id === userId)
  if (idx === -1) {
    throw new Error('ไม่พบรายการที่ต้องการแก้ไข')
  }

  const updated: StudyTask = {
    ...allTasks[idx],
    title,
    subject,
    notes,
    due_date: dueDate,
    updated_at: new Date().toISOString(),
  }
  allTasks[idx] = updated
  writeJson(LOCAL_TASKS_KEY, allTasks)
  return updated
}

export async function toggleUserTask(
  userId: string,
  taskId: string,
  nextCompleted: boolean,
): Promise<StudyTask> {
  const completedAt = nextCompleted ? new Date().toISOString() : null

  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase
      .from('tasks')
      .update({
        is_completed: nextCompleted,
        completed_at: completedAt,
      })
      .eq('id', taskId)
      .eq('user_id', userId)
      .select(
        'id, user_id, title, subject, notes, due_date, is_completed, completed_at, created_at, updated_at',
      )
      .single()

    if (error) {
      throw new Error(translateErrorMessage(error.message))
    }

    return {
      id: data.id,
      user_id: data.user_id,
      title: data.title,
      subject: data.subject || 'ทั่วไป',
      notes: data.notes ?? '',
      due_date: data.due_date ?? null,
      is_completed: Boolean(data.is_completed),
      completed_at: data.completed_at ?? null,
      created_at: data.created_at,
      updated_at: data.updated_at ?? data.created_at,
    }
  }

  const allTasks = readJson<StudyTask[]>(LOCAL_TASKS_KEY, [])
  const idx = allTasks.findIndex((t) => t.id === taskId && t.user_id === userId)
  if (idx === -1) {
    throw new Error('ไม่พบรายการที่ต้องการอัปเดต')
  }

  const updated: StudyTask = {
    ...allTasks[idx],
    is_completed: nextCompleted,
    completed_at: completedAt,
    updated_at: new Date().toISOString(),
  }
  allTasks[idx] = updated
  writeJson(LOCAL_TASKS_KEY, allTasks)
  return updated
}

export async function deleteUserTask(userId: string, taskId: string): Promise<void> {
  if (isSupabaseConfigured && supabase) {
    const { error } = await supabase
      .from('tasks')
      .delete()
      .eq('id', taskId)
      .eq('user_id', userId)

    if (error) {
      throw new Error(translateErrorMessage(error.message))
    }
    return
  }

  const allTasks = readJson<StudyTask[]>(LOCAL_TASKS_KEY, [])
  writeJson(
    LOCAL_TASKS_KEY,
    allTasks.filter((t) => !(t.id === taskId && t.user_id === userId)),
  )
}

export async function seedStarterTasksForUser(userId: string): Promise<StudyTask[]> {
  const templates: TaskInput[] = [
    {
      title: 'ทบทวนบทเรียนหลักและสรุปประเด็นสำคัญ 1 หน้า',
      subject: 'คณิตศาสตร์',
      notes: 'เน้นสูตรสำคัญและตัวอย่างโจทย์',
      due_date: getLocalDateString(),
    },
    {
      title: 'ท่องคำศัพท์และฝึกอ่านบทความภาษาอังกฤษ 20 นาที',
      subject: 'ภาษาอังกฤษ',
      notes: 'จดศัพท์ที่ไม่คุ้นเคยลงสมุด',
      due_date: getLocalDateString(),
    },
    {
      title: 'สรุปแผนผังความคิด (Mind Map) บทที่กำลังเรียน',
      subject: 'วิทยาศาสตร์',
      notes: 'ทบทวนความเชื่อมโยงของหัวข้อย่อย',
      due_date: getTomorrowDateString(),
    },
  ]

  const created: StudyTask[] = []
  for (const item of templates) {
    const task = await createUserTask(userId, item)
    created.push(task)
  }
  return created
}

// ---------------------------------------------------------------------------
// Daily Habits CRUD (public.daily_habits)
// ---------------------------------------------------------------------------
function mapDailyHabitRow(row: {
  id: string
  user_id: string
  title: string
  icon?: string | null
  routine_type?: string | null
  completed_dates?: unknown
  created_at: string
  updated_at?: string | null
}): DailyHabit {
  const explicitType =
    row.routine_type === 'basic' || row.routine_type === 'personal'
      ? row.routine_type
      : undefined
  return {
    id: row.id,
    user_id: row.user_id,
    title: row.title,
    icon: row.icon || 'sparkles',
    routine_type: resolveHabitRoutineType({
      title: row.title,
      routine_type: explicitType,
    }),
    completed_dates: Array.isArray(row.completed_dates)
      ? (row.completed_dates as string[])
      : [],
    created_at: row.created_at,
    updated_at: row.updated_at ?? row.created_at,
  }
}

export async function fetchUserDailyHabits(userId: string): Promise<DailyHabit[]> {
  if (isSupabaseConfigured && supabase) {
    const withType = await supabase
      .from('daily_habits')
      .select(
        'id, user_id, title, icon, routine_type, completed_dates, created_at, updated_at',
      )
      .eq('user_id', userId)
      .order('created_at', { ascending: true })

    if (!withType.error) {
      return (withType.data ?? []).map((row) => mapDailyHabitRow(row))
    }

    if (/routine_type/i.test(withType.error.message)) {
      const legacy = await supabase
        .from('daily_habits')
        .select('id, user_id, title, icon, completed_dates, created_at, updated_at')
        .eq('user_id', userId)
        .order('created_at', { ascending: true })

      if (legacy.error) {
        throw new Error(translateErrorMessage(legacy.error.message))
      }

      return (legacy.data ?? []).map((row) => mapDailyHabitRow(row))
    }

    throw new Error(translateErrorMessage(withType.error.message))
  }

  const allHabits = readJson<DailyHabit[]>(LOCAL_HABITS_KEY, [])
  return allHabits
    .filter((h) => h.user_id === userId)
    .map((h) => ({
      ...h,
      routine_type: resolveHabitRoutineType(h),
    }))
    .sort((a, b) => a.created_at.localeCompare(b.created_at))
}

export async function createUserDailyHabit(
  userId: string,
  input: HabitInput,
): Promise<DailyHabit> {
  const title = input.title.trim()
  const icon = input.icon?.trim() || 'sparkles'
  const routineType =
    input.routine_type === 'basic' || input.routine_type === 'personal'
      ? input.routine_type
      : resolveHabitRoutineType({ title })

  if (!title) {
    throw new Error('กรุณากรอกชื่อกิจวัตรประจำวัน')
  }

  if (isSupabaseConfigured && supabase) {
    const withType = await supabase
      .from('daily_habits')
      .insert({
        user_id: userId,
        title,
        icon,
        routine_type: routineType,
        completed_dates: [],
      })
      .select(
        'id, user_id, title, icon, routine_type, completed_dates, created_at, updated_at',
      )
      .single()

    if (!withType.error && withType.data) {
      return mapDailyHabitRow(withType.data)
    }

    if (withType.error && /routine_type/i.test(withType.error.message)) {
      const legacy = await supabase
        .from('daily_habits')
        .insert({
          user_id: userId,
          title,
          icon,
          completed_dates: [],
        })
        .select('id, user_id, title, icon, completed_dates, created_at, updated_at')
        .single()

      if (legacy.error || !legacy.data) {
        throw new Error(
          translateErrorMessage(
            legacy.error?.message ?? 'ไม่สามารถเพิ่มกิจวัตรได้',
          ),
        )
      }

      return {
        ...mapDailyHabitRow(legacy.data),
        routine_type: routineType,
      }
    }

    throw new Error(
      translateErrorMessage(
        withType.error?.message ?? 'ไม่สามารถเพิ่มกิจวัตรได้',
      ),
    )
  }

  const now = new Date().toISOString()
  const newHabit: DailyHabit = {
    id: createUuid(),
    user_id: userId,
    title,
    icon,
    routine_type: routineType,
    completed_dates: [],
    created_at: now,
    updated_at: now,
  }
  const allHabits = readJson<DailyHabit[]>(LOCAL_HABITS_KEY, [])
  writeJson(LOCAL_HABITS_KEY, [...allHabits, newHabit])
  return newHabit
}

export async function toggleUserDailyHabitDate(
  userId: string,
  habitId: string,
  nextCompletedDates: string[],
): Promise<DailyHabit> {
  const uniqueDates = Array.from(new Set(nextCompletedDates)).sort()

  if (isSupabaseConfigured && supabase) {
    const withType = await supabase
      .from('daily_habits')
      .update({
        completed_dates: uniqueDates,
      })
      .eq('id', habitId)
      .eq('user_id', userId)
      .select(
        'id, user_id, title, icon, routine_type, completed_dates, created_at, updated_at',
      )
      .single()

    if (!withType.error && withType.data) {
      return mapDailyHabitRow(withType.data)
    }

    if (withType.error && /routine_type/i.test(withType.error.message)) {
      const legacy = await supabase
        .from('daily_habits')
        .update({
          completed_dates: uniqueDates,
        })
        .eq('id', habitId)
        .eq('user_id', userId)
        .select('id, user_id, title, icon, completed_dates, created_at, updated_at')
        .single()

      if (legacy.error || !legacy.data) {
        throw new Error(
          translateErrorMessage(
            legacy.error?.message ?? 'ไม่สามารถอัปเดตกิจวัตรได้',
          ),
        )
      }
      return mapDailyHabitRow(legacy.data)
    }

    throw new Error(
      translateErrorMessage(
        withType.error?.message ?? 'ไม่สามารถอัปเดตกิจวัตรได้',
      ),
    )
  }

  const allHabits = readJson<DailyHabit[]>(LOCAL_HABITS_KEY, [])
  const idx = allHabits.findIndex((h) => h.id === habitId && h.user_id === userId)
  if (idx === -1) {
    throw new Error('ไม่พบกิจวัตรที่ต้องการอัปเดต')
  }

  const updated: DailyHabit = {
    ...allHabits[idx],
    routine_type: resolveHabitRoutineType(allHabits[idx]),
    completed_dates: uniqueDates,
    updated_at: new Date().toISOString(),
  }
  allHabits[idx] = updated
  writeJson(LOCAL_HABITS_KEY, allHabits)
  return updated
}

export async function deleteUserDailyHabit(
  userId: string,
  habitId: string,
): Promise<void> {
  if (isSupabaseConfigured && supabase) {
    const { error } = await supabase
      .from('daily_habits')
      .delete()
      .eq('id', habitId)
      .eq('user_id', userId)

    if (error) {
      throw new Error(translateErrorMessage(error.message))
    }
    return
  }

  const allHabits = readJson<DailyHabit[]>(LOCAL_HABITS_KEY, [])
  writeJson(
    LOCAL_HABITS_KEY,
    allHabits.filter((h) => !(h.id === habitId && h.user_id === userId)),
  )
}

export async function seedStarterDailyHabits(
  userId: string,
  lang: Language,
  existingHabits: DailyHabit[] = [],
): Promise<DailyHabit[]> {
  const { basicHabits } = splitHabitsByRoutineType(existingHabits)
  const existingSet = new Set(
    basicHabits.flatMap((h) => {
      const clean = h.title.trim().toLowerCase()
      return [clean, clean.replace(/–/g, '-')]
    }),
  )
  const remainingBasicSlots = Math.max(
    0,
    FREE_DAILY_HABIT_SLOTS - basicHabits.length,
  )
  const toCreate: HabitInput[] = DEFAULT_FREE_DAILY_ROUTINES.filter((item) => {
    const th = item.titleTh.trim().toLowerCase()
    const en = item.titleEn.trim().toLowerCase()
    return (
      !existingSet.has(th) &&
      !existingSet.has(th.replace(/–/g, '-')) &&
      !existingSet.has(en) &&
      !existingSet.has(en.replace(/–/g, '-'))
    )
  })
    .slice(0, remainingBasicSlots)
    .map((item) => ({
      title: lang === 'en' ? item.titleEn : item.titleTh,
      icon: item.icon,
      routine_type: 'basic',
    }))

  const created: DailyHabit[] = []
  for (const item of toCreate) {
    const habit = await createUserDailyHabit(userId, item)
    created.push(habit)
  }
  return created
}
