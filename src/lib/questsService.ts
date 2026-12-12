import type {
  DailyHabit,
  QuestPeriodType,
  QuestProgressRecord,
  QuestSnapshot,
} from '../types'
import { translateErrorMessage } from './authErrors'
import { isHabitDayAbove60Percent } from './dailyRoutines'
import { getLocalDateString } from './date'
import { isSupabaseConfigured, supabase } from './supabase'

export const DAILY_QUEST_TARGETS = {
  xoPlays: 10,
  sciencePlays: 5,
  habitDaysGt60: 1,
  chatMessages: 5,
  rewardEmeralds: 1,
} as const

export const WEEKLY_QUEST_TARGETS = {
  xoPlays: 50,
  scienceQualifiedWins: 20,
  habitDaysGt60: 7,
  chatMessages: 20,
  rewardEmeralds: 10,
} as const

export type QuestEventType =
  | 'xo_play'
  | 'science_play'
  | 'science_qualified_win'
  | 'chat_message'

const LOCAL_QUESTS_KEY = 'study_planner_preview_quests_v1'
const LOCAL_USERS_KEY = 'study_planner_preview_users_v1'

/**
 * Returns the Monday date (`YYYY-MM-DD`) of the local ISO week containing `baseDate`.
 */
export function getLocalWeekStartKey(baseDate: Date = new Date()): string {
  const d = new Date(
    baseDate.getFullYear(),
    baseDate.getMonth(),
    baseDate.getDate(),
  )
  const day = d.getDay() // 0 = Sun, 1 = Mon, ..., 6 = Sat
  const diffToMonday = day === 0 ? -6 : 1 - day
  d.setDate(d.getDate() + diffToMonday)
  return getLocalDateString(d)
}

/**
 * Returns all 7 local dates (`YYYY-MM-DD`, Mon -> Sun) in the week starting at `weekStartKey`.
 */
export function getLocalWeekDates(weekStartKey: string): string[] {
  const parts = weekStartKey.split('-').map((n) => Number.parseInt(n, 10))
  const start =
    parts.length === 3 && !parts.some((n) => Number.isNaN(n))
      ? new Date(parts[0], parts[1] - 1, parts[2])
      : new Date()
  const dates: string[] = []
  for (let i = 0; i < 7; i += 1) {
    const next = new Date(
      start.getFullYear(),
      start.getMonth(),
      start.getDate() + i,
    )
    dates.push(getLocalDateString(next))
  }
  return dates
}

export function getHabitGt60DatesInWeek(
  habits: DailyHabit[],
  weekStartKey: string = getLocalWeekStartKey(),
): string[] {
  return getLocalWeekDates(weekStartKey).filter((dateStr) =>
    isHabitDayAbove60Percent(habits, dateStr),
  )
}

export function createEmptyQuestRecord(
  periodType: QuestPeriodType,
  periodKey: string,
): QuestProgressRecord {
  return {
    period_type: periodType,
    period_key: periodKey,
    xo_plays: 0,
    science_plays: 0,
    science_qualified_wins: 0,
    chat_messages: 0,
    habit_gt60_days: [],
    reward_claimed: false,
    claimed_at: null,
  }
}

function normalizeQuestRow(
  raw: Partial<QuestProgressRecord> | Record<string, unknown> | null | undefined,
  periodType: QuestPeriodType,
  periodKey: string,
): QuestProgressRecord {
  if (!raw) return createEmptyQuestRecord(periodType, periodKey)
  return {
    period_type: periodType,
    period_key:
      typeof raw.period_key === 'string' && raw.period_key
        ? raw.period_key
        : periodKey,
    xo_plays: Math.max(0, Number(raw.xo_plays ?? 0)),
    science_plays: Math.max(0, Number(raw.science_plays ?? 0)),
    science_qualified_wins: Math.max(0, Number(raw.science_qualified_wins ?? 0)),
    chat_messages: Math.max(0, Number(raw.chat_messages ?? 0)),
    habit_gt60_days: Array.isArray(raw.habit_gt60_days)
      ? raw.habit_gt60_days.map((d) => String(d).trim()).filter(Boolean)
      : [],
    reward_claimed: Boolean(raw.reward_claimed),
    claimed_at: typeof raw.claimed_at === 'string' ? raw.claimed_at : null,
  }
}

export function isDailyQuestComplete(record: QuestProgressRecord): boolean {
  return (
    record.xo_plays >= DAILY_QUEST_TARGETS.xoPlays &&
    record.science_plays >= DAILY_QUEST_TARGETS.sciencePlays &&
    record.habit_gt60_days.length >= DAILY_QUEST_TARGETS.habitDaysGt60 &&
    record.chat_messages >= DAILY_QUEST_TARGETS.chatMessages
  )
}

export function isWeeklyQuestComplete(record: QuestProgressRecord): boolean {
  return (
    record.xo_plays >= WEEKLY_QUEST_TARGETS.xoPlays &&
    record.science_qualified_wins >= WEEKLY_QUEST_TARGETS.scienceQualifiedWins &&
    record.habit_gt60_days.length >= WEEKLY_QUEST_TARGETS.habitDaysGt60 &&
    record.chat_messages >= WEEKLY_QUEST_TARGETS.chatMessages
  )
}

export function hasClaimableQuestReward(
  snapshot: QuestSnapshot | null | undefined,
): boolean {
  if (!snapshot) return false
  const dailyReady =
    !snapshot.daily.reward_claimed && isDailyQuestComplete(snapshot.daily)
  const weeklyReady =
    !snapshot.weekly.reward_claimed && isWeeklyQuestComplete(snapshot.weekly)
  return dailyReady || weeklyReady
}

type LocalQuestStore = Record<string, QuestProgressRecord>

function readLocalQuestStore(): LocalQuestStore {
  try {
    const raw = window.localStorage.getItem(LOCAL_QUESTS_KEY)
    return raw ? (JSON.parse(raw) as LocalQuestStore) : {}
  } catch {
    return {}
  }
}

function writeLocalQuestStore(store: LocalQuestStore): void {
  window.localStorage.setItem(LOCAL_QUESTS_KEY, JSON.stringify(store))
}

function localKey(
  userId: string,
  periodType: QuestPeriodType,
  periodKey: string,
): string {
  return `${userId}::${periodType}::${periodKey}`
}

export async function fetchQuestSnapshot(
  userId: string,
  habits?: DailyHabit[],
): Promise<QuestSnapshot> {
  const dailyKey = getLocalDateString()
  const weeklyKey = getLocalWeekStartKey()
  const computedWeekGt60 = habits
    ? getHabitGt60DatesInWeek(habits, weeklyKey)
    : null

  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase
      .from('user_quest_progress')
      .select(
        'period_type, period_key, xo_plays, science_plays, science_qualified_wins, chat_messages, habit_gt60_days, reward_claimed, claimed_at',
      )
      .eq('user_id', userId)
      .or(
        `and(period_type.eq.daily,period_key.eq.${dailyKey}),and(period_type.eq.weekly,period_key.eq.${weeklyKey})`,
      )

    if (!error && Array.isArray(data)) {
      const dailyRow = data.find(
        (r) => r.period_type === 'daily' && r.period_key === dailyKey,
      ) as Record<string, unknown> | undefined
      const weeklyRow = data.find(
        (r) => r.period_type === 'weekly' && r.period_key === weeklyKey,
      ) as Record<string, unknown> | undefined

      const daily = normalizeQuestRow(dailyRow, 'daily', dailyKey)
      const weekly = normalizeQuestRow(weeklyRow, 'weekly', weeklyKey)

      if (computedWeekGt60) {
        daily.habit_gt60_days = computedWeekGt60.includes(dailyKey)
          ? [dailyKey]
          : []
        weekly.habit_gt60_days = computedWeekGt60
      }

      return { daily, weekly }
    }
  }

  // Local Preview Mode (or graceful fallback before SQL migration is run)
  const store = readLocalQuestStore()
  const daily = normalizeQuestRow(
    store[localKey(userId, 'daily', dailyKey)],
    'daily',
    dailyKey,
  )
  const weekly = normalizeQuestRow(
    store[localKey(userId, 'weekly', weeklyKey)],
    'weekly',
    weeklyKey,
  )

  if (computedWeekGt60) {
    daily.habit_gt60_days = computedWeekGt60.includes(dailyKey)
      ? [dailyKey]
      : []
    weekly.habit_gt60_days = computedWeekGt60
  }

  return { daily, weekly }
}

export async function syncQuestHabitStatus(
  userId: string,
  habits: DailyHabit[],
): Promise<QuestSnapshot> {
  const dailyKey = getLocalDateString()
  const weeklyKey = getLocalWeekStartKey()
  const weekGt60Dates = getHabitGt60DatesInWeek(habits, weeklyKey)

  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase.rpc('sync_quest_habit_status', {
      p_daily_key: dailyKey,
      p_weekly_key: weeklyKey,
      p_week_gt60_dates: weekGt60Dates,
    })

    if (!error && data) {
      const payload = data as {
        daily?: Record<string, unknown>
        weekly?: Record<string, unknown>
      }
      return {
        daily: normalizeQuestRow(payload.daily, 'daily', dailyKey),
        weekly: normalizeQuestRow(payload.weekly, 'weekly', weeklyKey),
      }
    }
  }

  // Local Preview Mode
  const store = readLocalQuestStore()
  const dKey = localKey(userId, 'daily', dailyKey)
  const wKey = localKey(userId, 'weekly', weeklyKey)
  const daily = normalizeQuestRow(
    store[dKey],
    'daily',
    dailyKey,
  )
  const weekly = normalizeQuestRow(
    store[wKey],
    'weekly',
    weeklyKey,
  )
  daily.habit_gt60_days = weekGt60Dates.includes(dailyKey) ? [dailyKey] : []
  weekly.habit_gt60_days = weekGt60Dates
  store[dKey] = daily
  store[wKey] = weekly
  writeLocalQuestStore(store)
  return { daily, weekly }
}

export async function recordQuestEvent(
  userId: string,
  eventType: QuestEventType,
  amount = 1,
): Promise<QuestSnapshot | null> {
  const dailyKey = getLocalDateString()
  const weeklyKey = getLocalWeekStartKey()
  const safeAmt = Math.max(1, Math.min(5, Math.floor(amount)))

  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase.rpc('record_quest_event', {
      p_event_type: eventType,
      p_daily_key: dailyKey,
      p_weekly_key: weeklyKey,
      p_amount: safeAmt,
    })

    if (!error && data) {
      const payload = data as {
        daily?: Record<string, unknown>
        weekly?: Record<string, unknown>
      }
      return {
        daily: normalizeQuestRow(payload.daily, 'daily', dailyKey),
        weekly: normalizeQuestRow(payload.weekly, 'weekly', weeklyKey),
      }
    }
    return null
  }

  // Local Preview Mode
  const store = readLocalQuestStore()
  const dKey = localKey(userId, 'daily', dailyKey)
  const wKey = localKey(userId, 'weekly', weeklyKey)
  const daily = normalizeQuestRow(
    store[dKey],
    'daily',
    dailyKey,
  )
  const weekly = normalizeQuestRow(
    store[wKey],
    'weekly',
    weeklyKey,
  )

  const applyIncrement = (rec: QuestProgressRecord) => {
    if (eventType === 'xo_play') rec.xo_plays += safeAmt
    else if (eventType === 'science_play') rec.science_plays += safeAmt
    else if (eventType === 'science_qualified_win') {
      rec.science_qualified_wins += safeAmt
    } else if (eventType === 'chat_message') rec.chat_messages += safeAmt
  }

  applyIncrement(daily)
  applyIncrement(weekly)
  store[dKey] = daily
  store[wKey] = weekly
  writeLocalQuestStore(store)
  return { daily, weekly }
}

export async function claimQuestReward(
  userId: string,
  periodType: QuestPeriodType,
  habits: DailyHabit[],
): Promise<{
  rewardEmeralds: number
  emeralds: number
  quest: QuestProgressRecord
}> {
  const dailyKey = getLocalDateString()
  const weeklyKey = getLocalWeekStartKey()
  const periodKey = periodType === 'daily' ? dailyKey : weeklyKey

  // Always sync latest >60% habit dates before server claim check
  await syncQuestHabitStatus(userId, habits).catch(() => null)

  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase.rpc('claim_quest_reward', {
      p_period_type: periodType,
      p_period_key: periodKey,
    })

    if (error || !data) {
      const msg = error?.message ?? ''
      if (/QUEST_NOT_COMPLETED/i.test(msg)) {
        throw new Error('QUEST_NOT_COMPLETED')
      }
      if (/QUEST_ALREADY_CLAIMED/i.test(msg)) {
        throw new Error('QUEST_ALREADY_CLAIMED')
      }
      if (/Could not find the function|user_quest_progress/i.test(msg)) {
        throw new Error('ECONOMY_SCHEMA_NOT_READY')
      }
      throw new Error(translateErrorMessage(msg || 'Unable to claim quest reward'))
    }

    const row = data as {
      reward_emeralds?: unknown
      emeralds?: unknown
      quest?: Record<string, unknown>
    }
    return {
      rewardEmeralds: Number(
        row.reward_emeralds ??
          (periodType === 'daily'
            ? DAILY_QUEST_TARGETS.rewardEmeralds
            : WEEKLY_QUEST_TARGETS.rewardEmeralds),
      ),
      emeralds: Number(row.emeralds ?? 0),
      quest: normalizeQuestRow(row.quest, periodType, periodKey),
    }
  }

  // Local Preview Mode
  const store = readLocalQuestStore()
  const key = localKey(userId, periodType, periodKey)
  const record = normalizeQuestRow(
    store[key],
    periodType,
    periodKey,
  )

  if (record.reward_claimed) {
    throw new Error('QUEST_ALREADY_CLAIMED')
  }

  const completed =
    periodType === 'daily'
      ? isDailyQuestComplete(record)
      : isWeeklyQuestComplete(record)
  if (!completed) {
    throw new Error('QUEST_NOT_COMPLETED')
  }

  const rewardEmeralds =
    periodType === 'daily'
      ? DAILY_QUEST_TARGETS.rewardEmeralds
      : WEEKLY_QUEST_TARGETS.rewardEmeralds

  record.reward_claimed = true
  record.claimed_at = new Date().toISOString()
  store[key] = record
  writeLocalQuestStore(store)

  // Update local preview user emeralds
  let nextEmeralds = rewardEmeralds
  try {
    const raw = window.localStorage.getItem(LOCAL_USERS_KEY)
    const users = raw
      ? (JSON.parse(raw) as Array<{ id: string; emeralds?: number }>)
      : []
    const idx = users.findIndex((u) => u.id === userId)
    if (idx !== -1) {
      nextEmeralds = (users[idx].emeralds ?? 0) + rewardEmeralds
      users[idx] = { ...users[idx], emeralds: nextEmeralds }
      window.localStorage.setItem(LOCAL_USERS_KEY, JSON.stringify(users))
    }
  } catch {
    // ignore storage errors
  }

  return { rewardEmeralds, emeralds: nextEmeralds, quest: record }
}
