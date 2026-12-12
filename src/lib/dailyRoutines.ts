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

export function getDefaultFreeRoutineInputs(lang: Language): HabitInput[] {
  return DEFAULT_FREE_DAILY_ROUTINES.map((item) => ({
    title: lang === 'en' ? item.titleEn : item.titleTh,
    icon: item.icon,
  }))
}

/**
 * Grandfathering rule:
 * Existing accounts with > 10 habits keep ALL existing habits unlocked automatically.
 * Next slot purchase continues right from their current unlocked count!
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
 * Progressive price for unlocking slot (currentEffectiveSlots + 1):
 * - Slot 11 (when effectiveSlots = 10): 55 credits
 * - Slot 12 (when effectiveSlots = 11): 60 credits
 * - +5 credits per slot, capped at 150 credits/slot (slot 30+)
 */
export function getNextHabitSlotPrice(currentEffectiveSlots: number): number {
  const safeSlots = Math.max(FREE_DAILY_HABIT_SLOTS, Math.floor(currentEffectiveSlots))
  const extraIndex = safeSlots - FREE_DAILY_HABIT_SLOTS
  return Math.min(
    MAX_EXTRA_HABIT_SLOT_PRICE,
    FIRST_EXTRA_HABIT_SLOT_PRICE + extraIndex * EXTRA_HABIT_SLOT_INCREMENT,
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
