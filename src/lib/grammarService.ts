import type { GrammarModeId } from '../types'
import { translateErrorMessage } from './authErrors'
import { isSupabaseConfigured, supabase } from './supabase'

export interface GrammarModeSpec {
  id: GrammarModeId
  emoji: string
  titleTh: string
  titleEn: string
  descTh: string
  descEn: string
  gemCost: number
  emeraldCost: number
  isFree: boolean
  accentClass: string
}

export const GRAMMAR_MODES: GrammarModeSpec[] = [
  {
    id: 'conversation',
    emoji: '💬',
    titleTh: 'Conversation',
    titleEn: 'Conversation',
    descTh: 'ฝึกบทสนทนาภาษาอังกฤษในชีวิตประจำวันและสถานการณ์สอบ',
    descEn: 'Everyday & exam-style English conversation dialogues',
    gemCost: 0,
    emeraldCost: 0,
    isFree: true,
    accentClass: 'from-emerald-500 to-teal-600',
  },
  {
    id: 'grammar',
    emoji: '📘',
    titleTh: 'Grammar',
    titleEn: 'Grammar',
    descTh: 'เจาะลึกโครงสร้างไวยากรณ์ Tense, Clause และ Part of Speech',
    descEn: 'Core grammar structures, tenses, clauses & usage',
    gemCost: 5,
    emeraldCost: 3,
    isFree: false,
    accentClass: 'from-sky-500 to-indigo-600',
  },
  {
    id: 'vocabulary',
    emoji: '🔤',
    titleTh: 'Vocabulary',
    titleEn: 'Vocabulary',
    descTh: 'คลังคำศัพท์วิชาการ คำพ้องความหมาย และคำเชื่อมระดับข้อสอบ',
    descEn: 'Academic vocabulary, synonyms & contextual word choice',
    gemCost: 8,
    emeraldCost: 4,
    isFree: false,
    accentClass: 'from-violet-500 to-purple-600',
  },
  {
    id: 'spot_error',
    emoji: '🔎',
    titleTh: 'Spot the Error',
    titleEn: 'Spot the Error',
    descTh: 'ฝึกจับผิดจุดผิดพลาดไวยากรณ์ในประโยคอย่างแม่นยำ',
    descEn: 'Identify subtle grammatical errors in complex sentences',
    gemCost: 10,
    emeraldCost: 5,
    isFree: false,
    accentClass: 'from-amber-500 to-orange-600',
  },
  {
    id: 'reading_passage',
    emoji: '📖',
    titleTh: 'Reading Passage',
    titleEn: 'Reading Passage',
    descTh: 'วิเคราะห์บทความยาว จับใจความสำคัญ และตีความระดับสูง',
    descEn: 'Long-form reading comprehension & critical inference',
    gemCost: 15,
    emeraldCost: 8,
    isFree: false,
    accentClass: 'from-rose-500 to-pink-600',
  },
]

const VALID_MODE_SET = new Set<GrammarModeId>(GRAMMAR_MODES.map((m) => m.id))
const LOCAL_USERS_KEY = 'study_planner_preview_users_v1'

export function normalizeUnlockedGrammarModes(raw: unknown): GrammarModeId[] {
  const result = new Set<GrammarModeId>(['conversation'])
  if (Array.isArray(raw)) {
    for (const item of raw) {
      const clean = String(item ?? '')
        .trim()
        .toLowerCase() as GrammarModeId
      if (VALID_MODE_SET.has(clean)) {
        result.add(clean)
      }
    }
  }
  return Array.from(result)
}

export function getGrammarModeSpec(id: GrammarModeId): GrammarModeSpec {
  return GRAMMAR_MODES.find((m) => m.id === id) ?? GRAMMAR_MODES[0]
}

interface LocalUserRow {
  id: string
  gems?: number
  emeralds?: number
  unlocked_grammar_modes?: string[]
  [key: string]: unknown
}

export async function unlockGrammarMode(
  userId: string,
  mode: GrammarModeId,
): Promise<{
  alreadyUnlocked: boolean
  gems: number
  emeralds: number
  unlocked_grammar_modes: GrammarModeId[]
}> {
  const spec = getGrammarModeSpec(mode)

  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase.rpc('unlock_grammar_mode', {
      p_mode: spec.id,
    })

    if (error || !data) {
      const msg = error?.message ?? ''
      if (/INSUFFICIENT_GEMS/i.test(msg)) throw new Error('INSUFFICIENT_GEMS')
      if (/INSUFFICIENT_EMERALDS/i.test(msg)) {
        throw new Error('INSUFFICIENT_EMERALDS')
      }
      if (/Could not find the function|unlocked_grammar_modes/i.test(msg)) {
        throw new Error('ECONOMY_SCHEMA_NOT_READY')
      }
      throw new Error(translateErrorMessage(msg || 'Unable to unlock mode'))
    }

    const row = data as Record<string, unknown>
    return {
      alreadyUnlocked: Boolean(row.already_unlocked),
      gems: Number(row.gems ?? 0),
      emeralds: Number(row.emeralds ?? 0),
      unlocked_grammar_modes: normalizeUnlockedGrammarModes(
        row.unlocked_grammar_modes,
      ),
    }
  }

  // Local Preview Mode
  let users: LocalUserRow[] = []
  try {
    const raw = window.localStorage.getItem(LOCAL_USERS_KEY)
    users = raw ? (JSON.parse(raw) as LocalUserRow[]) : []
  } catch {
    users = []
  }
  const idx = users.findIndex((u) => u.id === userId)
  if (idx === -1) throw new Error('PROFILE_NOT_FOUND')

  const current = users[idx]
  const currentGems = typeof current.gems === 'number' ? current.gems : 0
  const currentEmeralds =
    typeof current.emeralds === 'number' ? current.emeralds : 0
  const currentModes = normalizeUnlockedGrammarModes(
    current.unlocked_grammar_modes,
  )

  if (currentModes.includes(spec.id)) {
    return {
      alreadyUnlocked: true,
      gems: currentGems,
      emeralds: currentEmeralds,
      unlocked_grammar_modes: currentModes,
    }
  }

  if (currentGems < spec.gemCost) throw new Error('INSUFFICIENT_GEMS')
  if (currentEmeralds < spec.emeraldCost) {
    throw new Error('INSUFFICIENT_EMERALDS')
  }

  const nextGems = currentGems - spec.gemCost
  const nextEmeralds = currentEmeralds - spec.emeraldCost
  const nextModes = normalizeUnlockedGrammarModes([...currentModes, spec.id])

  users[idx] = {
    ...current,
    gems: nextGems,
    emeralds: nextEmeralds,
    unlocked_grammar_modes: nextModes,
  }
  window.localStorage.setItem(LOCAL_USERS_KEY, JSON.stringify(users))

  return {
    alreadyUnlocked: false,
    gems: nextGems,
    emeralds: nextEmeralds,
    unlocked_grammar_modes: nextModes,
  }
}
