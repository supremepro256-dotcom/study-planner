import {
  Bot,
  CheckCircle2,
  Clock,
  Coins,
  Crown,
  Loader2,
  RefreshCw,
  ShieldOff,
  Sparkles,
} from 'lucide-react'
import { useState } from 'react'
import { usePreferences } from '../context/preferencesStore'
import {
  cancelMembershipAutoRenew,
  subscribeMembership,
} from '../lib/economyService'
import {
  MEMBERSHIP_PLANS,
  getEffectiveMembershipTier,
  getMembershipPriceGems,
} from '../lib/membership'
import type { MembershipBillingCycle, UserProfile } from '../types'

interface MembershipTabContentProps {
  profile: UserProfile
  onEconomyUpdated: (patch: Partial<UserProfile>) => void
  onNotify: (message: string, tone?: 'success' | 'error' | 'info') => void
}

export function MembershipTabContent({
  profile,
  onEconomyUpdated,
  onNotify,
}: MembershipTabContentProps) {
  const { lang, t } = usePreferences()
  const [autoRenew, setAutoRenew] = useState(false)
  const [billingCycle, setBillingCycle] =
    useState<MembershipBillingCycle>('daily')
  const [subscribingTier, setSubscribingTier] = useState<'plus' | 'pro' | null>(
    null,
  )
  const [cancellingAutoRenew, setCancellingAutoRenew] = useState(false)

  const activeTier = getEffectiveMembershipTier(profile)
  const currentGems = profile.gems ?? 0

  const formatExpiry = (iso: string | null | undefined): string => {
    if (!iso) return ''
    const d = new Date(iso)
    if (Number.isNaN(d.getTime())) return ''
    return new Intl.DateTimeFormat(lang === 'en' ? 'en-US' : 'th-TH', {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(d)
  }

  const handleSubscribe = async (tier: 'plus' | 'pro') => {
    if (subscribingTier || cancellingAutoRenew) return
    const cost = getMembershipPriceGems(tier, billingCycle)
    if (currentGems < cost) {
      onNotify(t.economyErrInsufficientGems, 'error')
      return
    }

    setSubscribingTier(tier)
    try {
      const snap = await subscribeMembership(
        profile.id,
        tier,
        billingCycle,
        autoRenew,
      )
      onEconomyUpdated({
        credits: snap.credits,
        gems: snap.gems,
        emeralds: snap.emeralds,
        membership_tier: snap.membership_tier,
        membership_billing_cycle: snap.membership_billing_cycle,
        membership_expires_at: snap.membership_expires_at,
        membership_auto_renew: snap.membership_auto_renew,
      })
      onNotify(t.memberSubscribedToast(MEMBERSHIP_PLANS[tier].name), 'success')
    } catch (err) {
      const msg = err instanceof Error ? err.message : ''
      if (msg === 'INSUFFICIENT_GEMS') {
        onNotify(t.economyErrInsufficientGems, 'error')
      } else if (msg === 'ECONOMY_SCHEMA_NOT_READY') {
        onNotify(t.economyErrSchemaNotReady, 'error')
      } else {
        onNotify(msg || 'Subscription failed', 'error')
      }
    } finally {
      setSubscribingTier(null)
    }
  }

  const handleCancelAutoRenew = async () => {
    if (cancellingAutoRenew || subscribingTier) return
    setCancellingAutoRenew(true)
    try {
      const snap = await cancelMembershipAutoRenew(profile.id)
      onEconomyUpdated({
        membership_tier: snap.membership_tier,
        membership_billing_cycle: snap.membership_billing_cycle,
        membership_expires_at: snap.membership_expires_at,
        membership_auto_renew: snap.membership_auto_renew,
      })
      onNotify(t.memberAutoRenewCancelledToast, 'info')
    } catch (err) {
      const msg = err instanceof Error ? err.message : ''
      if (msg === 'ECONOMY_SCHEMA_NOT_READY') {
        onNotify(t.economyErrSchemaNotReady, 'error')
      } else {
        onNotify(msg || 'Failed to cancel auto-renew', 'error')
      }
    } finally {
      setCancellingAutoRenew(false)
    }
  }

  const planCards: Array<{
    tier: 'plus' | 'pro'
    gradient: string
    border: string
    badgeBg: string
    timeExamples: string
  }> = [
    {
      tier: 'plus',
      gradient: 'from-sky-500 to-indigo-600',
      border: 'border-sky-200/80 dark:border-sky-800/60',
      badgeBg: 'bg-sky-100 text-sky-800 dark:bg-sky-950/70 dark:text-sky-200',
      timeExamples: '10→11.5s / 20→23s / 30→34.5s',
    },
    {
      tier: 'pro',
      gradient: 'from-amber-500 via-orange-500 to-rose-600',
      border: 'border-amber-200/80 dark:border-amber-800/60',
      badgeBg:
        'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-200',
      timeExamples: '10→13s / 20→26s / 30→39s',
    },
  ]

  return (
    <div id="membership-tab-content" className="space-y-4">
      {/* Header & Current Membership Status */}
      <div
        id="membership-status-card"
        className={`rounded-2xl border p-4 space-y-3 ${
          activeTier === 'pro'
            ? 'border-amber-300/80 bg-gradient-to-br from-amber-50/90 to-orange-50/75 dark:border-amber-700/70 dark:from-amber-950/40 dark:to-orange-950/30'
            : activeTier === 'plus'
              ? 'border-sky-300/80 bg-gradient-to-br from-sky-50/90 to-indigo-50/75 dark:border-sky-700/70 dark:from-sky-950/40 dark:to-indigo-950/30'
              : 'border-neutral-200/80 bg-neutral-50/85 dark:border-neutral-700/80 dark:bg-neutral-800/60'
        }`}
      >
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-neutral-500 dark:text-neutral-400">
              {t.memberCurrentPlanLabel}
            </p>
            <div className="mt-0.5 flex items-center gap-2">
              <Crown
                className={`h-4 w-4 ${
                  activeTier === 'pro'
                    ? 'text-amber-500'
                    : activeTier === 'plus'
                      ? 'text-sky-500'
                      : 'text-neutral-400'
                }`}
              />
              <span
                id="membership-current-tier-label"
                className="text-base font-bold text-neutral-900 dark:text-neutral-100"
              >
                {activeTier === 'pro'
                  ? 'Study Pro'
                  : activeTier === 'plus'
                    ? 'Study Plus'
                    : t.memberFreeLabel}
              </span>
            </div>
          </div>

          <span className="inline-flex items-center gap-1 rounded-full bg-cyan-50/95 dark:bg-cyan-950/60 border border-cyan-200/80 dark:border-cyan-800/70 px-3 py-1 text-xs font-bold text-cyan-800 dark:text-cyan-200">
            <span aria-hidden="true">💎</span>
            <span className="tabular-nums">{currentGems.toLocaleString()}</span>
            <span>{t.gemsUnit}</span>
          </span>
        </div>

        {activeTier !== 'free' && (
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pt-1 border-t border-black/5 dark:border-white/10">
            <div className="space-y-0.5 text-xs text-neutral-700 dark:text-neutral-200">
              {profile.membership_expires_at && (
                <p>{t.memberActiveUntil(formatExpiry(profile.membership_expires_at))}</p>
              )}
              <p className="inline-flex items-center gap-1.5 text-[11px] font-medium text-neutral-600 dark:text-neutral-300">
                <RefreshCw className="h-3 w-3" />
                <span id="membership-autorenew-status">
                  {profile.membership_auto_renew
                    ? t.memberAutoRenewOn
                    : t.memberAutoRenewOff}
                </span>
              </p>
            </div>

            {profile.membership_auto_renew && (
              <button
                id="membership-cancel-autorenew-btn"
                type="button"
                disabled={cancellingAutoRenew}
                onClick={() => void handleCancelAutoRenew()}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-rose-300 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100 dark:border-rose-800/80 dark:bg-rose-950/50 dark:text-rose-300 dark:hover:bg-rose-950/80 transition-colors disabled:opacity-60"
              >
                {cancellingAutoRenew ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <ShieldOff className="h-3.5 w-3.5" />
                )}
                <span>
                  {cancellingAutoRenew
                    ? t.memberCancellingAutoRenew
                    : t.memberCancelAutoRenewBtn}
                </span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* Purchase Mode & Billing Cycle Toggles */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <p className="text-[11px] font-semibold text-neutral-600 dark:text-neutral-300">
            {t.memberPaymentTypeLabel}
          </p>
          <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-neutral-100/90 dark:bg-neutral-800/80 p-1">
            <button
              id="membership-type-onetime"
              type="button"
              onClick={() => setAutoRenew(false)}
              className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-all ${
                !autoRenew
                  ? 'bg-white text-neutral-900 shadow-sm dark:bg-neutral-700 dark:text-white'
                  : 'text-neutral-600 dark:text-neutral-300 hover:text-neutral-900 dark:hover:text-white'
              }`}
            >
              {t.memberBuyOneTime}
            </button>
            <button
              id="membership-type-autorenew"
              type="button"
              onClick={() => setAutoRenew(true)}
              className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-all ${
                autoRenew
                  ? 'bg-white text-neutral-900 shadow-sm dark:bg-neutral-700 dark:text-white'
                  : 'text-neutral-600 dark:text-neutral-300 hover:text-neutral-900 dark:hover:text-white'
              }`}
            >
              {t.memberBuyAutoRenew}
            </button>
          </div>
        </div>

        <div className="space-y-1.5">
          <p className="text-[11px] font-semibold text-neutral-600 dark:text-neutral-300">
            {t.memberCycleLabel}
          </p>
          <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-neutral-100/90 dark:bg-neutral-800/80 p-1">
            <button
              id="membership-cycle-daily"
              type="button"
              onClick={() => setBillingCycle('daily')}
              className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-all ${
                billingCycle === 'daily'
                  ? 'bg-white text-neutral-900 shadow-sm dark:bg-neutral-700 dark:text-white'
                  : 'text-neutral-600 dark:text-neutral-300 hover:text-neutral-900 dark:hover:text-white'
              }`}
            >
              {t.memberCycleDaily}
            </button>
            <button
              id="membership-cycle-weekly"
              type="button"
              onClick={() => setBillingCycle('weekly')}
              className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-all ${
                billingCycle === 'weekly'
                  ? 'bg-white text-neutral-900 shadow-sm dark:bg-neutral-700 dark:text-white'
                  : 'text-neutral-600 dark:text-neutral-300 hover:text-neutral-900 dark:hover:text-white'
              }`}
            >
              {t.memberCycleWeekly}
            </button>
          </div>
        </div>
      </div>

      {/* Plan Cards: Study Plus & Study Pro */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
        {planCards.map(({ tier, gradient, border, badgeBg, timeExamples }) => {
          const plan = MEMBERSHIP_PLANS[tier]
          const priceGems = getMembershipPriceGems(tier, billingCycle)
          const isCurrent = activeTier === tier
          const canAfford = currentGems >= priceGems
          const isBusy = subscribingTier === tier

          return (
            <div
              key={tier}
              id={`membership-card-${tier}`}
              className={`rounded-2xl border ${border} bg-white/85 dark:bg-neutral-900/75 p-4 flex flex-col justify-between gap-4 shadow-sm`}
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`inline-flex h-7 w-7 items-center justify-center rounded-xl bg-gradient-to-br ${gradient} text-white shadow-sm`}
                      >
                        <Crown className="h-4 w-4" />
                      </span>
                      <h4 className="text-base font-bold text-neutral-900 dark:text-neutral-100">
                        {plan.name}
                      </h4>
                    </div>
                  </div>
                  {isCurrent && (
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${badgeBg}`}
                    >
                      <CheckCircle2 className="h-3 w-3" />
                      <span>{t.memberActiveBadge}</span>
                    </span>
                  )}
                </div>

                {/* Price readout */}
                <div className="rounded-xl bg-neutral-50/90 dark:bg-neutral-800/80 px-3 py-2.5 flex items-baseline justify-between gap-2">
                  <div className="flex items-baseline gap-1">
                    <span className="text-2xl font-extrabold tabular-nums text-neutral-900 dark:text-white">
                      {priceGems}
                    </span>
                    <span className="text-xs font-semibold text-neutral-600 dark:text-neutral-300">
                      {billingCycle === 'weekly'
                        ? t.memberPerWeekSuffix
                        : t.memberPerDaySuffix}
                    </span>
                  </div>
                  <span className="text-[11px] text-neutral-500 dark:text-neutral-400">
                    {plan.dailyPriceGems}💎/d • {plan.weeklyPriceGems}💎/wk
                  </span>
                </div>

                {/* Benefits list */}
                <ul className="space-y-2 text-xs text-neutral-700 dark:text-neutral-200">
                  <li className="flex items-start gap-2">
                    <Coins className="h-3.5 w-3.5 mt-0.5 shrink-0 text-amber-500" />
                    <span>{t.memberPerkDailyCredits(plan.dailyFreeCredits)}</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Clock className="h-3.5 w-3.5 mt-0.5 shrink-0 text-sky-500" />
                    <span>
                      {t.memberPerkTimeBonus(plan.timeBonusPercent, timeExamples)}
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Bot className="h-3.5 w-3.5 mt-0.5 shrink-0 text-emerald-500" />
                    <span>{t.memberPerkBotNerf(plan.botNerfPercent)}</span>
                  </li>
                </ul>
              </div>

              <div className="space-y-1.5">
                <button
                  id={`membership-subscribe-${tier}-btn`}
                  type="button"
                  disabled={isBusy || subscribingTier !== null || !canAfford}
                  onClick={() => void handleSubscribe(tier)}
                  className={`w-full inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs sm:text-sm font-semibold transition-all ${
                    canAfford
                      ? `bg-gradient-to-r ${gradient} text-white shadow-sm hover:opacity-95 active:scale-[0.99]`
                      : 'bg-neutral-200/80 text-neutral-500 dark:bg-neutral-800 dark:text-neutral-400 cursor-not-allowed'
                  }`}
                >
                  {isBusy ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Sparkles className="h-4 w-4" />
                  )}
                  <span>
                    {isBusy
                      ? t.memberSubscribing
                      : t.memberSubscribeBtn(plan.name, priceGems)}
                  </span>
                </button>
                {!canAfford && (
                  <p className="text-[11px] text-center text-rose-600 dark:text-rose-400">
                    {t.memberNeedMoreGems(priceGems, currentGems)}
                  </p>
                )}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
