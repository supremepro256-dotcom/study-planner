import { getLocalDateString, getYesterdayDateString } from './date'

export interface StreakCalculation {
  streak_count: number
  longest_streak: number
  last_login_date: string
  status: 'same_day' | 'incremented' | 'reset' | 'initialized'
}

/**
 * Calculates the next login streak based on local calendar dates.
 * - Same day: keep existing streak (minimum 1)
 * - Consecutive day (last login was yesterday): increment streak + 1
 * - Missed 1+ days or first time: reset streak to 1
 */
export function calculateNextStreak(
  currentStreak: number | null | undefined,
  longestStreak: number | null | undefined,
  lastLoginDate: string | null | undefined,
  now: Date = new Date(),
): StreakCalculation {
  const today = getLocalDateString(now)
  const yesterday = getYesterdayDateString(now)
  const safeCurrent = Math.max(0, currentStreak ?? 0)
  const safeLongest = Math.max(safeCurrent, longestStreak ?? 0)

  if (!lastLoginDate) {
    const next = Math.max(1, safeCurrent || 1)
    return {
      streak_count: next,
      longest_streak: Math.max(safeLongest, next),
      last_login_date: today,
      status: 'initialized',
    }
  }

  // Normalize timestamp/date string to YYYY-MM-DD
  const normalizedLast = lastLoginDate.slice(0, 10)

  if (normalizedLast === today) {
    const next = Math.max(1, safeCurrent)
    return {
      streak_count: next,
      longest_streak: Math.max(safeLongest, next),
      last_login_date: today,
      status: 'same_day',
    }
  }

  if (normalizedLast === yesterday) {
    const next = safeCurrent + 1
    return {
      streak_count: next,
      longest_streak: Math.max(safeLongest, next),
      last_login_date: today,
      status: 'incremented',
    }
  }

  // Skipped one or more days -> reset streak back to 1
  return {
    streak_count: 1,
    longest_streak: Math.max(safeLongest, 1),
    last_login_date: today,
    status: 'reset',
  }
}
