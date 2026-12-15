import type {
  DailyHabit,
  HabitInput,
  HabitRoutineType,
  Language,
} from '../types'

export const FREE_DAILY_HABIT_SLOTS = 10
export const MAX_PERSONAL_HABIT_SLOTS = 20
export const FIRST_EXTRA_HABIT_SLOT_PRICE = 55
export const EXTRA_HABIT_SLOT_INCREMENT = 5
export const MAX_EXTRA_HABIT_SLOT_PRICE = 150

export interface DefaultRoutineTemplate {
  titleTh: string
  titleEn: string
  icon: string
}

/**
 * 10 Free System Basic Daily Routines (Tab 1)
 */
export const DEFAULT_FREE_DAILY_ROUTINES: DefaultRoutineTemplate[] = [
  {
    titleTh: 'โฟกัสคณิตศาสตร์ 1 ชั่วโมง',
    titleEn: 'Focus on Math for 1 hour',
    icon: 'book',
  },
  {
    titleTh: 'โฟกัสวิทยาศาสตร์ 1 ชั่วโมง',
    titleEn: 'Focus on Science for 1 hour',
    icon: 'sparkles',
  },
  {
    titleTh: 'โฟกัสภาษาอังกฤษ 1 ชั่วโมง',
    titleEn: 'Focus on English for 1 hour',
    icon: 'book',
  },
  {
    titleTh: 'ทำการบ้านและทบทวนบทเรียน',
    titleEn: 'Do homework & review lessons',
    icon: 'book',
  },
  {
    titleTh: 'ตื่นเช้าเริ่มต้นวันใหม่',
    titleEn: 'Wake up early & start fresh',
    icon: 'sun',
  },
  {
    titleTh: 'ทานมื้อเช้าเติมพลัง',
    titleEn: 'Eat a nutritious breakfast',
    icon: 'sun',
  },
  {
    titleTh: 'ทานอาหารให้ครบ 3 มื้อ',
    titleEn: 'Eat all 3 balanced meals',
    icon: 'sparkles',
  },
  {
    titleTh: 'ดื่มน้ำให้ครบ 8–10 แก้ว',
    titleEn: 'Drink 8–10 glasses of water',
    icon: 'droplets',
  },
  {
    titleTh: 'เข้านอนก่อน 21:00 น.',
    titleEn: 'Go to sleep before 9:00 PM',
    icon: 'moon',
  },
  {
    titleTh: 'ทบทวนสรุปก่อนนอน 15 นาที',
    titleEn: '15-min review before bed',
    icon: 'book',
  },
]

const DEFAULT_STARTER_TITLE_SET = new Set<string>(
  DEFAULT_FREE_DAILY_ROUTINES.flatMap((item) => {
    const th = item.titleTh.trim().toLowerCase()
    const en = item.titleEn.trim().toLowerCase()
    return [th, th.replace(/–/g, '-'), en, en.replace(/–/g, '-')]
  }),
)

export function isDefaultFreeRoutineTitle(title: string): boolean {
  const clean = title.trim().toLowerCase()
  return (
    DEFAULT_STARTER_TITLE_SET.has(clean) ||
    DEFAULT_STARTER_TITLE_SET.has(clean.replace(/–/g, '-'))
  )
}

/**
 * Resolves whether a habit belongs to Tab 1 ('basic') or Tab 2 ('personal').
 * Uses explicit `routine_type` when persisted; falls back to auto-classification by title
 * for legacy or unmigrated rows.
 */
export function resolveHabitRoutineType(
  habit: Pick<DailyHabit, 'title' | 'routine_type'>,
): HabitRoutineType {
  if (habit.routine_type === 'basic' || habit.routine_type === 'personal') {
    return habit.routine_type
  }
  return isDefaultFreeRoutineTitle(habit.title) ? 'basic' : 'personal'
}

/**
 * Splits active habits into Tab 1 (basic) and Tab 2 (personal) lists without deleting any habit.
 */
export function splitHabitsByRoutineType(habits: DailyHabit[]): {
  basicHabits: DailyHabit[]
  personalHabits: DailyHabit[]
} {
  const basicHabits: DailyHabit[] = []
  const personalHabits: DailyHabit[] = []
  for (const habit of habits) {
    if (resolveHabitRoutineType(habit) === 'basic') {
      basicHabits.push(habit)
    } else {
      personalHabits.push(habit)
    }
  }
  return { basicHabits, personalHabits }
}

export function getDefaultFreeRoutineInputs(lang: Language): HabitInput[] {
  return DEFAULT_FREE_DAILY_ROUTINES.map((item) => ({
    title: lang === 'en' ? item.titleEn : item.titleTh,
    icon: item.icon,
    routine_type: 'basic',
  }))
}

/**
 * Returns whichever of the 10 free basic daily routines are not yet present in Tab 1 (`basicHabits`),
 * matching both TH and EN variants so language switches never duplicate.
 */
export function getAvailableStarterRoutineInputs(
  habits: DailyHabit[],
  lang: Language,
): HabitInput[] {
  const { basicHabits } = splitHabitsByRoutineType(habits)
  const existingSet = new Set(
    basicHabits.flatMap((h) => {
      const clean = h.title.trim().toLowerCase()
      return [clean, clean.replace(/–/g, '-')]
    }),
  )
  return DEFAULT_FREE_DAILY_ROUTINES.filter((item) => {
    const th = item.titleTh.trim().toLowerCase()
    const en = item.titleEn.trim().toLowerCase()
    return (
      !existingSet.has(th) &&
      !existingSet.has(th.replace(/–/g, '-')) &&
      !existingSet.has(en) &&
      !existingSet.has(en.replace(/–/g, '-'))
    )
  }).map((item) => ({
    title: lang === 'en' ? item.titleEn : item.titleTh,
    icon: item.icon,
    routine_type: 'basic',
  }))
}

/**
 * Resolves total habit slots from either `daily_habit_slots` or `10 + purchased_habit_slots`.
 */
export function resolveHabitSlots(
  dailyHabitSlots: unknown,
  purchasedHabitSlots?: unknown,
): number {
  const fromTotal =
    typeof dailyHabitSlots === 'number' && !Number.isNaN(dailyHabitSlots)
      ? Math.floor(dailyHabitSlots)
      : FREE_DAILY_HABIT_SLOTS
  const fromPurchased =
    typeof purchasedHabitSlots === 'number' && !Number.isNaN(purchasedHabitSlots)
      ? FREE_DAILY_HABIT_SLOTS + Math.max(0, Math.floor(purchasedHabitSlots))
      : FREE_DAILY_HABIT_SLOTS
  return Math.max(FREE_DAILY_HABIT_SLOTS, fromTotal, fromPurchased)
}

/**
 * Computes effective unlocked Tab 2 (Personal Routine) slots:
 * - Derived from `daily_habit_slots - 10`
 * - Automatically grandfathers any legacy account with N existing personal habits (`>= N`)
 */
export function getEffectivePersonalHabitSlots(
  profileDailySlots: number | null | undefined,
  personalHabitCount: number,
): number {
  const totalSlots =
    typeof profileDailySlots === 'number' && !Number.isNaN(profileDailySlots)
      ? Math.floor(profileDailySlots)
      : FREE_DAILY_HABIT_SLOTS
  const savedPurchased = Math.max(0, totalSlots - FREE_DAILY_HABIT_SLOTS)
  return Math.max(savedPurchased, Math.max(0, personalHabitCount))
}

export function canUnlockMorePersonalSlots(
  effectivePersonalSlots: number,
): boolean {
  return Math.max(0, Math.floor(effectivePersonalSlots)) < MAX_PERSONAL_HABIT_SLOTS
}

/**
 * Progressive price for unlocking the next Tab 2 (Personal) slot:
 * LEAST(150, 55 + (N * 5)), where N = currently unlocked personal slots.
 */
export function getNextPersonalSlotPrice(
  effectivePersonalSlots: number,
): number {
  const n = Math.max(0, Math.floor(effectivePersonalSlots))
  return Math.min(
    MAX_EXTRA_HABIT_SLOT_PRICE,
    FIRST_EXTRA_HABIT_SLOT_PRICE + n * EXTRA_HABIT_SLOT_INCREMENT,
  )
}

/**
 * Legacy helper kept for backward compatibility (maps total slots -> effective total).
 */
export function getEffectiveHabitSlots(
  profileSlots: number | null | undefined,
  existingHabitCount: number,
): number {
  return Math.max(
    FREE_DAILY_HABIT_SLOTS,
    typeof profileSlots === 'number' && !Number.isNaN(profileSlots)
      ? Math.floor(profileSlots)
      : FREE_DAILY_HABIT_SLOTS,
    Math.max(0, existingHabitCount),
  )
}

export function getPurchasedHabitSlots(currentEffectiveSlots: number): number {
  const safeSlots = Math.max(
    FREE_DAILY_HABIT_SLOTS,
    Math.floor(currentEffectiveSlots),
  )
  return Math.max(0, safeSlots - FREE_DAILY_HABIT_SLOTS)
}

export function getNextHabitSlotPrice(currentEffectiveSlots: number): number {
  return getNextPersonalSlotPrice(getPurchasedHabitSlots(currentEffectiveSlots))
}

/**
 * Auto-classifies habits into 'basic' vs 'personal' and grandfathers legacy Tab 2
 * personal habits as already-unlocked slots (mirrors SQL migration for Local Preview Mode).
 */
export function computeLegacyHabitSlotMigration(
  savedSlots: number | null | undefined,
  habits: DailyHabit[],
  alreadyMigrated: boolean,
): {
  daily_habit_slots: number
  purchased_habit_slots: number
  classifiedHabits: DailyHabit[]
  migrated: boolean
} {
  const baseSlots = Math.max(
    FREE_DAILY_HABIT_SLOTS,
    typeof savedSlots === 'number' && !Number.isNaN(savedSlots)
      ? Math.floor(savedSlots)
      : FREE_DAILY_HABIT_SLOTS,
  )

  const classifiedHabits = habits.map((habit) => ({
    ...habit,
    routine_type: resolveHabitRoutineType(habit),
  }))

  const personalCount = classifiedHabits.filter(
    (h) => h.routine_type === 'personal',
  ).length

  const savedPurchased = Math.max(0, baseSlots - FREE_DAILY_HABIT_SLOTS)
  const nextPurchased = alreadyMigrated
    ? Math.max(savedPurchased, personalCount)
    : Math.max(savedPurchased, personalCount)

  return {
    daily_habit_slots: FREE_DAILY_HABIT_SLOTS + nextPurchased,
    purchased_habit_slots: nextPurchased,
    classifiedHabits,
    migrated: true,
  }
}

/**
 * Checks whether daily routine completion on `dateStr` is STRICTLY greater than 60% (> 60%),
 * counting ALL active habits combined across BOTH Tab 1 (Basic) and Tab 2 (Personal).
 */
export function isHabitDayAbove60Percent(
  habits: DailyHabit[],
  dateStr: string,
): boolean {
  if (habits.length === 0) return false
  const done = habits.filter((h) => h.completed_dates.includes(dateStr)).length
  return done * 100 > habits.length * 60
}
