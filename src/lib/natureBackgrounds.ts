import { NATURE_WALLPAPERS, type NatureBackground } from '../data/wallpapers'
import { getDayOfYear } from './date'

export type { NatureBackground }

/** Auto-rotation interval for 4K still nature wallpapers: 5 minutes (300,000 ms). */
export const WALLPAPER_AUTO_ROTATE_MS = 5 * 60 * 1000

/**
 * 111 verified 4K landscape nature wallpapers (31 original Unsplash + 80 expanded 4K scenes).
 * Re-exported from `src/data/wallpapers.ts` to keep all existing imports compatible.
 */
export const NATURE_BACKGROUNDS: NatureBackground[] = NATURE_WALLPAPERS

export function getDailyBackgroundIndex(date: Date = new Date()): number {
  const dayOfYear = getDayOfYear(date)
  const yearSeed = date.getFullYear() * 7
  return (dayOfYear + yearSeed) % NATURE_BACKGROUNDS.length
}

export function getDailyNatureBackground(
  date: Date = new Date(),
): NatureBackground {
  return NATURE_BACKGROUNDS[getDailyBackgroundIndex(date)]
}

/**
 * Picks a random wallpaper index that is guaranteed not to repeat `excludeIndex` back-to-back.
 */
export function getRandomBackgroundIndex(excludeIndex: number): number {
  const total = NATURE_BACKGROUNDS.length
  if (total <= 1) return 0
  let next = Math.floor(Math.random() * (total - 1))
  if (next >= excludeIndex) {
    next += 1
  }
  return next
}
