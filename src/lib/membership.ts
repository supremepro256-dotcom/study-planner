import type {
  MembershipBillingCycle,
  MembershipTier,
  UserProfile,
} from '../types'

export interface MembershipPlanSpec {
  tier: 'plus' | 'pro'
  name: string
  dailyPriceGems: number
  weeklyPriceGems: number
  dailyFreeCredits: number
  timeBonusPercent: number
  timeMultiplier: number
  botNerfPercent: number
  botAccuracyMultiplier: number
}

export const MEMBERSHIP_PLANS: Record<'plus' | 'pro', MembershipPlanSpec> = {
  plus: {
    tier: 'plus',
    name: 'Study Plus',
    dailyPriceGems: 5,
    weeklyPriceGems: 15,
    dailyFreeCredits: 10,
    timeBonusPercent: 15,
    timeMultiplier: 1.15,
    botNerfPercent: 10,
    botAccuracyMultiplier: 0.9,
  },
  pro: {
    tier: 'pro',
    name: 'Study Pro',
    dailyPriceGems: 15,
    weeklyPriceGems: 45,
    dailyFreeCredits: 20,
    timeBonusPercent: 30,
    timeMultiplier: 1.3,
    botNerfPercent: 20,
    botAccuracyMultiplier: 0.8,
  },
}

export function normalizeMembershipTier(raw: unknown): MembershipTier {
  const clean = String(raw ?? '')
    .trim()
    .toLowerCase()
  if (clean === 'plus' || clean === 'pro') return clean
  return 'free'
}

export function normalizeBillingCycle(
  raw: unknown,
): MembershipBillingCycle | null {
  const clean = String(raw ?? '')
    .trim()
    .toLowerCase()
  if (clean === 'daily' || clean === 'weekly') return clean
  return null
}

/**
 * Resolves the user's currently active membership tier (`free` | `plus` | `pro`),
 * returning `'free'` if expired.
 */
export function getEffectiveMembershipTier(
  profile:
    | Pick<UserProfile, 'membership_tier' | 'membership_expires_at'>
    | null
    | undefined,
  nowMs: number = Date.now(),
): MembershipTier {
  if (!profile) return 'free'
  const tier = normalizeMembershipTier(profile.membership_tier)
  if (tier === 'free') return 'free'
  if (!profile.membership_expires_at) return 'free'
  const expMs = Date.parse(profile.membership_expires_at)
  if (Number.isNaN(expMs) || expMs <= nowMs) return 'free'
  return tier
}

export function getMembershipPriceGems(
  tier: 'plus' | 'pro',
  cycle: MembershipBillingCycle,
): number {
  const plan = MEMBERSHIP_PLANS[tier]
  return cycle === 'weekly' ? plan.weeklyPriceGems : plan.dailyPriceGems
}

export function getDailyFreeCreditsAmount(tier: MembershipTier): number {
  if (tier === 'pro') return MEMBERSHIP_PLANS.pro.dailyFreeCredits
  if (tier === 'plus') return MEMBERSHIP_PLANS.plus.dailyFreeCredits
  return 5
}

/**
 * Exact game turn/question time multiplier for the player's OWN side:
 * - Free: 1.00 (10s / 20s / 30s)
 * - Study Plus: 1.15 (11.5s / 23s / 34.5s) — preserves exact decimal without truncation!
 * - Study Pro: 1.30 (13s / 26s / 39s)
 */
export function getMembershipTimeMultiplier(tier: MembershipTier): number {
  if (tier === 'pro') return MEMBERSHIP_PLANS.pro.timeMultiplier
  if (tier === 'plus') return MEMBERSHIP_PLANS.plus.timeMultiplier
  return 1
}

export function getEffectiveGameTimeoutSeconds(
  baseSeconds: number,
  tier: MembershipTier,
): number {
  const exact = baseSeconds * getMembershipTimeMultiplier(tier)
  // Clean IEEE-754 floating-point noise (e.g. 10 * 1.15 -> 11.5, 30 * 1.15 -> 34.5)
  return Math.round(exact * 100) / 100
}

/**
 * Relative percentage Bot accuracy multiplier:
 * - Free: 1.00 (Easy 50-60%, Med/Special 70-75%, Hard 80-85%)
 * - Study Plus: 0.90 (Easy 45-54%, Med/Special 63-67.5%, Hard 72-76.5%)
 * - Study Pro: 0.80 (Easy 40-48%, Med/Special 56-60%, Hard 64-68%)
 */
export function getBotAccuracyMultiplier(tier: MembershipTier): number {
  if (tier === 'pro') return MEMBERSHIP_PLANS.pro.botAccuracyMultiplier
  if (tier === 'plus') return MEMBERSHIP_PLANS.plus.botAccuracyMultiplier
  return 1
}

/**
 * Formats countdown seconds WITHOUT rounding away fractional bonus time
 * (e.g., 11.5s displays as "11.5", 34.5s displays as "34.5", while integer timers
 * like 10s / 13s / 20s / 23s / 26s display cleanly as whole seconds).
 */
export function computeRemainingTimerSeconds(
  elapsedSec: number,
  effectiveLimitSeconds: number,
): number {
  const hasFractionalLimit = Math.abs(effectiveLimitSeconds % 1) > 0.001
  const raw = Math.max(0, Math.min(effectiveLimitSeconds, effectiveLimitSeconds - elapsedSec))
  if (hasFractionalLimit) {
    return Math.round(raw * 10) / 10
  }
  return Math.ceil(raw)
}

export function formatTimerSecondsText(
  seconds: number,
  effectiveLimitSeconds: number,
): string {
  const hasFractionalLimit = Math.abs(effectiveLimitSeconds % 1) > 0.001
  if (hasFractionalLimit || Math.abs(seconds % 1) > 0.001) {
    return seconds.toFixed(1)
  }
  return String(Math.round(seconds))
}
