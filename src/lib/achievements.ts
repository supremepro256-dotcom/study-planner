export type AchievementCategory = 'credits' | 'streak'

export type AchievementId =
  | 'rookie_collector'
  | 'minigame_pro'
  | 'credit_tycoon'
  | 'grandmaster_legend'
  | 'point_emperor'
  | 'invincible_monarch'
  | 'minigame_deity'
  | 'mythic_overlord'
  | 'diligent_student'
  | 'dedicated_learner'
  | 'unstoppable_sage'

export interface AchievementDefinition {
  id: AchievementId
  category: AchievementCategory
  icon: string
  targetValue: number
  titleTh: string
  titleEn: string
  descTh: string
  descEn: string
  accentBg: string
  accentBorder: string
}

export const ACHIEVEMENT_TIERS: AchievementDefinition[] = [
  // Current Credits Category (8 tiers)
  {
    id: 'rookie_collector',
    category: 'credits',
    icon: '🥉',
    targetValue: 100,
    titleTh: 'นักสะสมมือใหม่',
    titleEn: 'Rookie Collector',
    descTh: 'มีเครดิตปัจจุบันครบ 100 เครดิต',
    descEn: 'Reach 100 current credits',
    accentBg: 'from-amber-700/20 to-orange-500/15',
    accentBorder: 'border-amber-600/40 dark:border-amber-500/35',
  },
  {
    id: 'minigame_pro',
    category: 'credits',
    icon: '🥈',
    targetValue: 300,
    titleTh: 'เซียนมินิเกม',
    titleEn: 'Mini-Game Pro',
    descTh: 'มีเครดิตปัจจุบันครบ 300 เครดิต',
    descEn: 'Reach 300 current credits',
    accentBg: 'from-slate-400/25 to-zinc-300/15',
    accentBorder: 'border-slate-400/50 dark:border-slate-300/35',
  },
  {
    id: 'credit_tycoon',
    category: 'credits',
    icon: '🥇',
    targetValue: 500,
    titleTh: 'มหาเศรษฐีเครดิต',
    titleEn: 'Credit Tycoon',
    descTh: 'มีเครดิตปัจจุบันครบ 500 เครดิต',
    descEn: 'Reach 500 current credits',
    accentBg: 'from-amber-400/25 to-yellow-300/20',
    accentBorder: 'border-amber-400/60 dark:border-amber-300/40',
  },
  {
    id: 'grandmaster_legend',
    category: 'credits',
    icon: '👑',
    targetValue: 1000,
    titleTh: 'ตำนานไร้พ่าย',
    titleEn: 'Grandmaster Legend',
    descTh: 'มีเครดิตปัจจุบันครบ 1,000 เครดิต',
    descEn: 'Reach 1,000 current credits',
    accentBg: 'from-violet-500/20 via-fuchsia-500/15 to-amber-400/20',
    accentBorder: 'border-violet-400/60 dark:border-violet-300/45',
  },
  {
    id: 'point_emperor',
    category: 'credits',
    icon: '🏛️',
    targetValue: 2000,
    titleTh: 'จักรพรรดิแห่งแต้ม',
    titleEn: 'Point Emperor',
    descTh: 'มีเครดิตปัจจุบันครบ 2,000 เครดิต',
    descEn: 'Reach 2,000 current credits',
    accentBg: 'from-sky-500/20 via-indigo-500/15 to-cyan-400/20',
    accentBorder: 'border-sky-400/60 dark:border-sky-300/45',
  },
  {
    id: 'invincible_monarch',
    category: 'credits',
    icon: '⚔️',
    targetValue: 3000,
    titleTh: 'ราชันย์ไร้เทียมทาน',
    titleEn: 'Invincible Monarch',
    descTh: 'มีเครดิตปัจจุบันครบ 3,000 เครดิต',
    descEn: 'Reach 3,000 current credits',
    accentBg: 'from-rose-500/20 via-orange-500/15 to-amber-400/20',
    accentBorder: 'border-rose-400/60 dark:border-rose-300/45',
  },
  {
    id: 'minigame_deity',
    category: 'credits',
    icon: '✨',
    targetValue: 5000,
    titleTh: 'มหาเทพมินิเกม',
    titleEn: 'Mini-Game Deity',
    descTh: 'มีเครดิตปัจจุบันครบ 5,000 เครดิต',
    descEn: 'Reach 5,000 current credits',
    accentBg: 'from-emerald-500/20 via-teal-400/18 to-amber-300/20',
    accentBorder: 'border-emerald-400/60 dark:border-emerald-300/45',
  },
  {
    id: 'mythic_overlord',
    category: 'credits',
    icon: '🌌',
    targetValue: 10000,
    titleTh: 'ตำนานเหนือตำนาน',
    titleEn: 'Mythic Overlord',
    descTh: 'มีเครดิตปัจจุบันครบ 10,000 เครดิต',
    descEn: 'Reach 10,000 current credits',
    accentBg: 'from-fuchsia-600/25 via-purple-500/20 to-cyan-400/20',
    accentBorder: 'border-fuchsia-400/65 dark:border-fuchsia-300/50',
  },
  // Login Streak Category (3 tiers)
  {
    id: 'diligent_student',
    category: 'streak',
    icon: '📚',
    targetValue: 5,
    titleTh: 'นักเรียนขยันเรียน',
    titleEn: 'Diligent Student',
    descTh: 'เข้าสู่ระบบต่อเนื่องครบ 5 วัน',
    descEn: 'Log in for 5 consecutive days',
    accentBg: 'from-emerald-500/20 to-lime-400/15',
    accentBorder: 'border-emerald-500/45 dark:border-emerald-400/40',
  },
  {
    id: 'dedicated_learner',
    category: 'streak',
    icon: '🔥',
    targetValue: 10,
    titleTh: 'ผู้รักการเรียนรู้',
    titleEn: 'Dedicated Learner',
    descTh: 'เข้าสู่ระบบต่อเนื่องครบ 10 วัน',
    descEn: 'Log in for 10 consecutive days',
    accentBg: 'from-orange-500/20 to-amber-400/20',
    accentBorder: 'border-orange-500/50 dark:border-orange-400/45',
  },
  {
    id: 'unstoppable_sage',
    category: 'streak',
    icon: '🧙',
    targetValue: 30,
    titleTh: 'ปราชญ์ผู้ไม่เคยหยุดพัก',
    titleEn: 'Unstoppable Sage',
    descTh: 'เข้าสู่ระบบต่อเนื่องครบ 30 วัน',
    descEn: 'Log in for 30 consecutive days',
    accentBg: 'from-indigo-500/25 via-violet-500/20 to-amber-400/20',
    accentBorder: 'border-indigo-400/60 dark:border-indigo-300/50',
  },
]

const VALID_IDS = new Set<string>(ACHIEVEMENT_TIERS.map((a) => a.id))

function unlockedKey(userId: string): string {
  return `study_planner_achievements_unlocked_${userId}`
}

function seenKey(userId: string): string {
  return `study_planner_achievements_seen_${userId}`
}

export function normalizeAchievementIds(raw: unknown): AchievementId[] {
  let items: unknown[] = []
  if (Array.isArray(raw)) {
    items = raw
  } else if (typeof raw === 'string') {
    const trimmed = raw.trim()
    if (trimmed.startsWith('[')) {
      try {
        const parsed: unknown = JSON.parse(trimmed)
        if (Array.isArray(parsed)) items = parsed
      } catch {
        items = []
      }
    } else if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
      items = trimmed
        .slice(1, -1)
        .split(',')
        .map((s) => s.trim().replace(/^["']|["']$/g, ''))
    }
  }

  const out: AchievementId[] = []
  for (const item of items) {
    const str = String(item ?? '').trim()
    if (VALID_IDS.has(str) && !out.includes(str as AchievementId)) {
      out.push(str as AchievementId)
    }
  }
  return out
}

export function getEarnedAchievementIds(
  credits: number,
  loginStreak = 0,
): AchievementId[] {
  return ACHIEVEMENT_TIERS.filter((tier) =>
    tier.category === 'streak'
      ? loginStreak >= tier.targetValue
      : credits >= tier.targetValue,
  ).map((tier) => tier.id)
}

export function readLocalUnlockedAchievements(userId: string): AchievementId[] {
  try {
    const raw = window.localStorage.getItem(unlockedKey(userId))
    if (!raw) return []
    return normalizeAchievementIds(JSON.parse(raw))
  } catch {
    return []
  }
}

export function writeLocalUnlockedAchievements(
  userId: string,
  ids: AchievementId[],
): void {
  try {
    window.localStorage.setItem(unlockedKey(userId), JSON.stringify(ids))
  } catch {
    // ignore storage errors
  }
}

export function readLocalSeenAchievements(userId: string): AchievementId[] {
  try {
    const raw = window.localStorage.getItem(seenKey(userId))
    if (!raw) return []
    return normalizeAchievementIds(JSON.parse(raw))
  } catch {
    return []
  }
}

export function markAchievementsSeen(
  userId: string,
  ids: AchievementId[],
): AchievementId[] {
  const existing = readLocalSeenAchievements(userId)
  const merged = Array.from(new Set([...existing, ...ids]))
  try {
    window.localStorage.setItem(seenKey(userId), JSON.stringify(merged))
  } catch {
    // ignore storage errors
  }
  return merged
}

/**
 * Permanently merges unlocked achievements from Supabase profile, localStorage,
 * current credits, and current login streak so unlocked milestones are NEVER lost.
 */
export function mergePermanentAchievements(
  userId: string,
  currentCredits: number,
  profileUnlocked?: string[] | null,
  loginStreak = 0,
): AchievementId[] {
  const localIds = readLocalUnlockedAchievements(userId)
  const dbIds = normalizeAchievementIds(profileUnlocked ?? [])
  const earnedNow = getEarnedAchievementIds(currentCredits, loginStreak)

  const mergedSet = new Set<AchievementId>([...localIds, ...dbIds, ...earnedNow])
  const ordered = ACHIEVEMENT_TIERS.map((t) => t.id).filter((id) =>
    mergedSet.has(id),
  )

  if (ordered.length !== localIds.length) {
    writeLocalUnlockedAchievements(userId, ordered)
  }
  return ordered
}
