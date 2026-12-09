export interface SubjectStyle {
  name: string
  bg: string
  text: string
  dot: string
  chartColor: string
}

/**
 * Curated Notion-style muted subject color tokens — calm and readable.
 */
const NOTION_PALETTE: Omit<SubjectStyle, 'name'>[] = [
  {
    bg: 'bg-[#E8F1F5]',
    text: 'text-[#2D556B]',
    dot: 'bg-[#4A7C9B]',
    chartColor: '#4A7C9B',
  },
  {
    bg: 'bg-[#E9F3EC]',
    text: 'text-[#29553E]',
    dot: 'bg-[#3E7C59]',
    chartColor: '#3E7C59',
  },
  {
    bg: 'bg-[#F8EFE2]',
    text: 'text-[#7A5121]',
    dot: 'bg-[#C0843D]',
    chartColor: '#C0843D',
  },
  {
    bg: 'bg-[#F6EBF0]',
    text: 'text-[#793C4C]',
    dot: 'bg-[#B56576]',
    chartColor: '#B56576',
  },
  {
    bg: 'bg-[#F5ECE7]',
    text: 'text-[#7A442C]',
    dot: 'bg-[#B86B4B]',
    chartColor: '#B86B4B',
  },
  {
    bg: 'bg-[#ECEEF6]',
    text: 'text-[#3C4A72]',
    dot: 'bg-[#5B6B9B]',
    chartColor: '#5B6B9B',
  },
  {
    bg: 'bg-[#EDF3F2]',
    text: 'text-[#2F5B58]',
    dot: 'bg-[#4B8580]',
    chartColor: '#4B8580',
  },
  {
    bg: 'bg-[#F1F0EC]',
    text: 'text-[#52504A]',
    dot: 'bg-[#7A776F]',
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
