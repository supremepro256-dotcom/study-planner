import type { DailyHabit, HabitInput, Language } from '../types'

export const FREE_DAILY_HABIT_SLOTS = 10
export const FIRST_EXTRA_HABIT_SLOT_PRICE = 55
export const EXTRA_HABIT_SLOT_INCREMENT = 5
export const MAX_EXTRA_HABIT_SLOT_PRICE = 150

export interface DefaultRoutineTemplate {
  titleTh: string
  titleEn: string
  icon: string
}

/**
 * 10 Default Free Daily Routines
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
    return [
      th,
      th.replace(/–/g, '-'),
      en,
      en.replace(/–/g, '-'),
    ]
  }),
)

export function isDefaultFreeRoutineTitle(title: string): boolean {
  const clean = title.trim().toLowerCase()
  return (
    DEFAULT_STARTER_TITLE_SET.has(clean) ||
    DEFAULT_STARTER_TITLE_SET.has(clean.replace(/–/g, '-'))
  )
}

export function getDefaultFreeRoutineInputs(lang: Language): HabitInput[] {
  return DEFAULT_FREE_DAILY_ROUTINES.map((item) => ({
    title: lang === 'en' ? item.titleEn : item.titleTh,
    icon: item.icon,
  }))
}

/**
 * Returns whichever of the 10 default free daily routines are not yet present in `habits`
 * (matching both TH and EN variants so bilingual switches never duplicate).
 */
export function getAvailableStarterRoutineInputs(
  habits: DailyHabit[],
  lang: Language,
): HabitInput[] {
  const existingSet = new Set(
    habits.flatMap((h) => {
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
  }))
}

/**
 * Computes effective total daily habit slots:
 * - Free starter quota: 10 slots
 * - Legacy accounts with K pre-existing habits keep all K habits counted as purchased slots
 *   PLUS 10 free starter slots (e.g. 10 existing -> 20 total slots).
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

/**
 * Number of unlocked slots beyond the 10 free starter slots
 * (includes both legacy grandfathered slots and credit-purchased slots).
 */
export function getPurchasedHabitSlots(currentEffectiveSlots: number): number {
  const safeSlots = Math.max(
    FREE_DAILY_HABIT_SLOTS,
    Math.floor(currentEffectiveSlots),
  )
  return Math.max(0, safeSlots - FREE_DAILY_HABIT_SLOTS)
}

/**
 * One-time idempotent legacy quota migration (mirrors SQL migration for Local Preview Mode):
 * If a pre-existing account already had K habits before the upgrade (not solely the 10 new
 * starter routines), all K existing habits are preserved as purchased slots + 10 free slots.
 */
export function computeLegacyHabitSlotMigration(
  savedSlots: number | null | undefined,
  habits: DailyHabit[],
  alreadyMigrated: boolean,
): { daily_habit_slots: number; migrated: boolean } {
  const baseSlots = Math.max(
    FREE_DAILY_HABIT_SLOTS,
    typeof savedSlots === 'number' && !Number.isNaN(savedSlots)
      ? Math.floor(savedSlots)
      : FREE_DAILY_HABIT_SLOTS,
  )
  if (alreadyMigrated) {
    return {
      daily_habit_slots: Math.max(baseSlots, habits.length),
      migrated: true,
    }
  }

  const totalHabits = habits.length
  const nonStarterCount = habits.filter(
    (h) => !isDefaultFreeRoutineTitle(h.title),
  ).length
  const isPureFreshStarterOnly =
    totalHabits === FREE_DAILY_HABIT_SLOTS &&
    nonStarterCount === 0 &&
    baseSlots === FREE_DAILY_HABIT_SLOTS

  if (totalHabits > 0 && !isPureFreshStarterOnly) {
    const purchasedSlots =
      totalHabits + Math.max(0, baseSlots - Math.max(FREE_DAILY_HABIT_SLOTS, totalHabits))
    return {
      daily_habit_slots: Math.max(baseSlots, FREE_DAILY_HABIT_SLOTS + purchasedSlots),
      migrated: true,
    }
  }

  return {
    daily_habit_slots: baseSlots,
    migrated: true,
  }
}

/**
 * Progressive price for unlocking the next slot (currentEffectiveSlots + 1):
 * - 0 purchased slots (effectiveSlots = 10 -> slot #11): 55 + (0 * 5) = 55 credits
 * - 1 purchased slot  (effectiveSlots = 11 -> slot #12): 55 + (1 * 5) = 60 credits
 * - 10 legacy/purchased slots (effectiveSlots = 20 -> slot #21): 55 + (10 * 5) = 105 credits
 * - +5 credits per slot, capped at 150 credits/slot.
 */
export function getNextHabitSlotPrice(currentEffectiveSlots: number): number {
  const purchasedCount = getPurchasedHabitSlots(currentEffectiveSlots)
  return Math.min(
    MAX_EXTRA_HABIT_SLOT_PRICE,
    FIRST_EXTRA_HABIT_SLOT_PRICE + purchasedCount * EXTRA_HABIT_SLOT_INCREMENT,
  )
}

/**
 * Checks whether daily routine completion on `dateStr` is STRICTLY greater than 60% (> 60%).
 */
export function isHabitDayAbove60Percent(
  habits: DailyHabit[],
  dateStr: string,
): boolean {
  if (habits.length === 0) return false
  const done = habits.filter((h) => h.completed_dates.includes(dateStr)).length
  return done * 100 > habits.length * 60
}
