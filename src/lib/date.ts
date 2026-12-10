import type { Language } from '../types'

const THAI_WEEKDAYS = [
  'อาทิตย์',
  'จันทร์',
  'อังคาร',
  'พุธ',
  'พฤหัสบดี',
  'ศุกร์',
  'เสาร์',
]

const THAI_SHORT_WEEKDAYS = ['อา.', 'จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.']

const THAI_MONTHS = [
  'มกราคม',
  'กุมภาพันธ์',
  'มีนาคม',
  'เมษายน',
  'พฤษภาคม',
  'มิถุนายน',
  'กรกฎาคม',
  'สิงหาคม',
  'กันยายน',
  'ตุลาคม',
  'พฤศจิกายน',
  'ธันวาคม',
]

const THAI_SHORT_MONTHS = [
  'ม.ค.',
  'ก.พ.',
  'มี.ค.',
  'เม.ย.',
  'พ.ค.',
  'มิ.ย.',
  'ก.ค.',
  'ส.ค.',
  'ก.ย.',
  'ต.ค.',
  'พ.ย.',
  'ธ.ค.',
]

const EN_WEEKDAYS = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
]

const EN_SHORT_WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

const EN_MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
]

const EN_SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
]

/**
 * Returns local calendar date formatted as YYYY-MM-DD.
 * Using local timezone avoids midnight drift in UTC+7 Thailand.
 */
export function getLocalDateString(date: Date = new Date()): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function getOffsetDateString(daysOffset: number, base: Date = new Date()): string {
  const target = new Date(base)
  target.setDate(target.getDate() + daysOffset)
  return getLocalDateString(target)
}

export function getYesterdayDateString(date: Date = new Date()): string {
  return getOffsetDateString(-1, date)
}

export function getTomorrowDateString(date: Date = new Date()): string {
  return getOffsetDateString(1, date)
}

export function getDayOfYear(date: Date = new Date()): number {
  const start = new Date(date.getFullYear(), 0, 0)
  const diff = date.getTime() - start.getTime()
  return Math.floor(diff / (1000 * 60 * 60 * 24))
}

export function formatThaiFullDate(date: Date = new Date()): string {
  const weekday = THAI_WEEKDAYS[date.getDay()]
  const day = date.getDate()
  const month = THAI_MONTHS[date.getMonth()]
  const buddhistYear = date.getFullYear() + 543
  return `วัน${weekday}ที่ ${day} ${month} ${buddhistYear}`
}

export function formatFullDate(lang: Language, date: Date = new Date()): string {
  if (lang === 'en') {
    const weekday = EN_WEEKDAYS[date.getDay()]
    const month = EN_MONTHS[date.getMonth()]
    return `${weekday}, ${month} ${date.getDate()}, ${date.getFullYear()}`
  }
  return formatThaiFullDate(date)
}

export function formatShortDate(isoDate: string, lang: Language): string {
  const parts = isoDate.split('-').map(Number)
  if (parts.length !== 3 || parts.some(Number.isNaN)) return isoDate
  const [, month, day] = parts
  if (lang === 'en') {
    return `${EN_SHORT_MONTHS[month - 1] ?? ''} ${day}`
  }
  return `${day} ${THAI_SHORT_MONTHS[month - 1] ?? ''}`
}

export function formatDueDate(
  isoDate: string,
  lang: Language,
): {
  label: string
  tone: 'overdue' | 'today' | 'upcoming'
} {
  const today = getLocalDateString()
  const tomorrow = getTomorrowDateString()

  if (isoDate === today) {
    return { label: lang === 'en' ? 'Today' : 'วันนี้', tone: 'today' }
  }
  if (isoDate === tomorrow) {
    return { label: lang === 'en' ? 'Tomorrow' : 'พรุ่งนี้', tone: 'upcoming' }
  }

  const parts = isoDate.split('-').map(Number)
  if (parts.length !== 3 || parts.some(Number.isNaN)) {
    return { label: isoDate, tone: 'upcoming' }
  }

  const [year, month, day] = parts
  const currentYear = new Date().getFullYear()
  let formatted = ''
  if (lang === 'en') {
    const shortMonth = EN_SHORT_MONTHS[month - 1] ?? ''
    const yearSuffix = year !== currentYear ? `, ${year}` : ''
    formatted = `${shortMonth} ${day}${yearSuffix}`
  } else {
    const shortMonth = THAI_SHORT_MONTHS[month - 1] ?? ''
    const yearSuffix = year !== currentYear ? ` ${year + 543}` : ''
    formatted = `${day} ${shortMonth}${yearSuffix}`
  }

  if (isoDate < today) {
    return {
      label: lang === 'en' ? `Overdue (${formatted})` : `เลยกำหนด (${formatted})`,
      tone: 'overdue',
    }
  }

  return { label: formatted, tone: 'upcoming' }
}

export function formatThaiDueDate(isoDate: string) {
  return formatDueDate(isoDate, 'th')
}

export function getGreeting(lang: Language, date: Date = new Date()): string {
  const hour = date.getHours()
  if (lang === 'en') {
    if (hour >= 5 && hour < 12) return 'Good morning'
    if (hour >= 12 && hour < 17) return 'Good afternoon'
    if (hour >= 17 && hour < 21) return 'Good evening'
    return 'Good night'
  }
  if (hour >= 5 && hour < 12) return 'อรุณสวัสดิ์'
  if (hour >= 12 && hour < 17) return 'สวัสดีตอนบ่าย'
  if (hour >= 17 && hour < 21) return 'สวัสดีตอนเย็น'
  return 'สวัสดียามค่ำ'
}

export function getThaiGreeting(date: Date = new Date()): string {
  return getGreeting('th', date)
}

export interface RecentDayInfo {
  dateStr: string
  dayNum: number
  weekdayShort: string
  chartLabel: string
  isToday: boolean
}

export function getLastNDays(
  count: number,
  lang: Language,
  base: Date = new Date(),
): RecentDayInfo[] {
  const days: RecentDayInfo[] = []
  for (let offset = -(count - 1); offset <= 0; offset += 1) {
    const d = new Date(base)
    d.setDate(d.getDate() + offset)
    const dateStr = getLocalDateString(d)
    const isToday = offset === 0
    const weekdayShort =
      lang === 'en'
        ? EN_SHORT_WEEKDAYS[d.getDay()]
        : THAI_SHORT_WEEKDAYS[d.getDay()]
    const chartLabel = isToday
      ? lang === 'en'
        ? 'Today'
        : 'วันนี้'
      : formatShortDate(dateStr, lang)
    days.push({
      dateStr,
      dayNum: d.getDate(),
      weekdayShort,
      chartLabel,
      isToday,
    })
  }
  return days
}

export function formatChatTime(isoString: string): string {
  const d = new Date(isoString)
  if (Number.isNaN(d.getTime())) return ''
  const hours = String(d.getHours()).padStart(2, '0')
  const minutes = String(d.getMinutes()).padStart(2, '0')
  return `${hours}:${minutes}`
}

export function formatChatDayDivider(isoString: string, lang: Language): string {
  const d = new Date(isoString)
  if (Number.isNaN(d.getTime())) return ''
  const dateStr = getLocalDateString(d)
  const today = getLocalDateString()
  const yesterday = getYesterdayDateString()

  if (dateStr === today) return lang === 'en' ? 'Today' : 'วันนี้'
  if (dateStr === yesterday) return lang === 'en' ? 'Yesterday' : 'เมื่อวาน'
  return formatShortDate(dateStr, lang)
}
