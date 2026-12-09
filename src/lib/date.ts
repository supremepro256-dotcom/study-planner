const THAI_WEEKDAYS = [
  'อาทิตย์',
  'จันทร์',
  'อังคาร',
  'พุธ',
  'พฤหัสบดี',
  'ศุกร์',
  'เสาร์',
]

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

export function getYesterdayDateString(date: Date = new Date()): string {
  const prev = new Date(date)
  prev.setDate(prev.getDate() - 1)
  return getLocalDateString(prev)
}

export function getTomorrowDateString(date: Date = new Date()): string {
  const next = new Date(date)
  next.setDate(next.getDate() + 1)
  return getLocalDateString(next)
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

export function formatThaiDueDate(isoDate: string): {
  label: string
  tone: 'overdue' | 'today' | 'upcoming'
} {
  const today = getLocalDateString()
  const tomorrow = getTomorrowDateString()

  if (isoDate === today) {
    return { label: 'วันนี้', tone: 'today' }
  }
  if (isoDate === tomorrow) {
    return { label: 'พรุ่งนี้', tone: 'upcoming' }
  }

  const parts = isoDate.split('-').map(Number)
  if (parts.length !== 3 || parts.some(Number.isNaN)) {
    return { label: isoDate, tone: 'upcoming' }
  }

  const [year, month, day] = parts
  const shortMonth = THAI_SHORT_MONTHS[month - 1] ?? ''
  const currentYear = new Date().getFullYear()
  const yearSuffix = year !== currentYear ? ` ${year + 543}` : ''
  const formatted = `${day} ${shortMonth}${yearSuffix}`

  if (isoDate < today) {
    return { label: `เลยกำหนด (${formatted})`, tone: 'overdue' }
  }

  return { label: formatted, tone: 'upcoming' }
}

export function getThaiGreeting(date: Date = new Date()): string {
  const hour = date.getHours()
  if (hour >= 5 && hour < 12) return 'อรุณสวัสดิ์'
  if (hour >= 12 && hour < 17) return 'สวัสดีตอนบ่าย'
  if (hour >= 17 && hour < 21) return 'สวัสดีตอนเย็น'
  return 'สวัสดียามค่ำ'
}
