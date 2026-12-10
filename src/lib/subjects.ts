export interface SubjectStyle {
  name: string
  bg: string
  text: string
  dot: string
  chartColor: string
}

/**
 * Curated Notion-style muted subject color tokens — calm and readable in both Light & Dark modes.
 */
const NOTION_PALETTE: Omit<SubjectStyle, 'name'>[] = [
  {
    bg: 'bg-[#E8F1F5] dark:bg-[#4A7C9B]/20',
    text: 'text-[#2D556B] dark:text-[#9BC7E0]',
    dot: 'bg-[#4A7C9B] dark:bg-[#73A7C7]',
    chartColor: '#4A7C9B',
  },
  {
    bg: 'bg-[#E9F3EC] dark:bg-[#3E7C59]/22',
    text: 'text-[#29553E] dark:text-[#8CD1A9]',
    dot: 'bg-[#3E7C59] dark:bg-[#60B083]',
    chartColor: '#3E7C59',
  },
  {
    bg: 'bg-[#F8EFE2] dark:bg-[#C0843D]/22',
    text: 'text-[#7A5121] dark:text-[#E5B87B]',
    dot: 'bg-[#C0843D] dark:bg-[#DDA056]',
    chartColor: '#C0843D',
  },
  {
    bg: 'bg-[#F6EBF0] dark:bg-[#B56576]/22',
    text: 'text-[#793C4C] dark:text-[#E5A3B2]',
    dot: 'bg-[#B56576] dark:bg-[#D48294]',
    chartColor: '#B56576',
  },
  {
    bg: 'bg-[#F5ECE7] dark:bg-[#B86B4B]/22',
    text: 'text-[#7A442C] dark:text-[#E3A68B]',
    dot: 'bg-[#B86B4B] dark:bg-[#D48A6B]',
    chartColor: '#B86B4B',
  },
  {
    bg: 'bg-[#ECEEF6] dark:bg-[#5B6B9B]/24',
    text: 'text-[#3C4A72] dark:text-[#AEBBE0]',
    dot: 'bg-[#5B6B9B] dark:bg-[#8293C4]',
    chartColor: '#5B6B9B',
  },
  {
    bg: 'bg-[#EDF3F2] dark:bg-[#4B8580]/22',
    text: 'text-[#2F5B58] dark:text-[#8FCBC5]',
    dot: 'bg-[#4B8580] dark:bg-[#6BAEA8]',
    chartColor: '#4B8580',
  },
  {
    bg: 'bg-[#F1F0EC] dark:bg-white/10',
    text: 'text-[#52504A] dark:text-[#C5C8C6]',
    dot: 'bg-[#7A776F] dark:bg-[#9CA19F]',
    chartColor: '#7A776F',
  },
]

export const DEFAULT_SUBJECTS = [
  'คณิตศาสตร์',
  'วิทยาศาสตร์',
  'ภาษาอังกฤษ',
  'ภาษาไทย',
  'สังคมศึกษา',
  'คอมพิวเตอร์',
  'ทั่วไป',
] as const

const FIXED_SUBJECT_INDEX: Record<string, number> = {
  คณิตศาสตร์: 0,
  วิทยาศาสตร์: 1,
  ภาษาอังกฤษ: 2,
  ภาษาไทย: 3,
  สังคมศึกษา: 4,
  คอมพิวเตอร์: 5,
  ฟิสิกส์: 0,
  เคมี: 6,
  ชีววิทยา: 1,
  ทั่วไป: 7,
}

export function getSubjectStyle(subject: string): SubjectStyle {
  const normalized = subject.trim() || 'ทั่วไป'
  if (normalized in FIXED_SUBJECT_INDEX) {
    return {
      name: normalized,
      ...NOTION_PALETTE[FIXED_SUBJECT_INDEX[normalized]],
    }
  }

  let hash = 0
  for (let i = 0; i < normalized.length; i += 1) {
    hash = (hash * 31 + normalized.charCodeAt(i)) % 997
  }
  const palette = NOTION_PALETTE[hash % NOTION_PALETTE.length]
  return {
    name: normalized,
    ...palette,
  }
}
