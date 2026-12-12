import {
  ArrowRightLeft,
  Gamepad2,
  Gem,
  Loader2,
  Minus,
  Plus,
  ShoppingBag,
  Sparkles,
  Ticket,
} from 'lucide-react'
import { useState } from 'react'
import { usePreferences } from '../context/preferencesStore'
import {
  CREDITS_PER_GEM,
  EMERALD_CREDIT_COST,
  EMERALD_GEM_COST,
  XO_10X_PACK_GEM_COST,
  XO_10X_PACK_PLAYS,
  XO_5X_PACK_GEM_COST,
  XO_5X_PACK_PLAYS,
  buyXoQuotaPack,
  exchangeCreditsForGems,
  exchangeForEmeralds,
  getDailyEmeraldExchangeStatus,
  getDailyGemExchangeStatus,
  getXoQuotaStatus,
  redeemPromoCode,
} from '../lib/economyService'
import type {
  ProfileEconomySnapshot,
  SurfaceMode,
  ToastMessage,
  UserProfile,
} from '../types'

interface ShopViewProps {
  profile: UserProfile
  surfaceMode: SurfaceMode
  onEconomyUpdated: (snapshot: Partial<ProfileEconomySnapshot>) => void
  onNotify: (message: string, type?: ToastMessage['type']) => void
}

export function ShopView({
  profile,
  surfaceMode,
  onEconomyUpdated,
  onNotify,
}: ShopViewProps) {
  const { t } = usePreferences()
  const surfaceClass = surfaceMode === 'glass' ? 'glass-panel' : 'solid-panel'

  const [gemQty, setGemQty] = useState<number>(1)
  const [isExchanging, setIsExchanging] = useState(false)
  const [emeraldQty, setEmeraldQty] = useState<number>(1)
  const [isExchangingEmeralds, setIsExchangingEmeralds] = useState(false)
  const [buyingMode, setBuyingMode] = useState<5 | 10 | null>(null)
  const [redeemInput, setRedeemInput] = useState('')
  const [isRedeeming, setIsRedeeming] = useState(false)

  const gemDaily = getDailyGemExchangeStatus(profile)
  const emeraldDaily = getDailyEmeraldExchangeStatus(profile)
  const quota5x = getXoQuotaStatus(profile, 5)
  const quota10x = getXoQuotaStatus(profile, 10)

  const maxAffordableGems = Math.floor(profile.credits / CREDITS_PER_GEM)
  const effectiveMaxQty = Math.max(1, gemDaily.remaining)
  const safeQty = Math.min(Math.max(1, gemQty), effectiveMaxQty)
  const exchangeCreditCost = safeQty * CREDITS_PER_GEM
  const canExchange =
    gemDaily.remaining > 0 &&
    safeQty >= 1 &&
    safeQty <= gemDaily.remaining &&
    profile.credits >= exchangeCreditCost

  const maxAffordableEmeralds = Math.min(
    Math.floor(profile.credits / EMERALD_CREDIT_COST),
    Math.floor(profile.gems / EMERALD_GEM_COST),
  )
  const effectiveMaxEmeraldQty = Math.max(1, emeraldDaily.remaining)
  const safeEmeraldQty = Math.min(Math.max(1, emeraldQty), effectiveMaxEmeraldQty)
  const emeraldCreditCost = safeEmeraldQty * EMERALD_CREDIT_COST
  const emeraldGemCost = safeEmeraldQty * EMERALD_GEM_COST
  const canExchangeEmeralds =
    emeraldDaily.remaining > 0 &&
    safeEmeraldQty >= 1 &&
    safeEmeraldQty <= emeraldDaily.remaining &&
    profile.credits >= emeraldCreditCost &&
    profile.gems >= emeraldGemCost

  const mapLocalizedEconomyError = (err: unknown): string => {
    const code = err instanceof Error ? err.message : ''
    if (code === 'INSUFFICIENT_CREDITS') return t.xoErrorInsufficient
    if (code === 'INSUFFICIENT_GEMS') return t.economyErrInsufficientGems
    if (code === 'INSUFFICIENT_EMERALDS') return t.economyErrInsufficientEmeralds
    if (code === 'DAILY_GEM_LIMIT_REACHED') return t.shopExchangeLimitReached
    if (code === 'DAILY_EMERALD_LIMIT_REACHED') return t.shopEmeraldLimitReached
    if (code === 'REDEEM_CODE_EMPTY') return t.redeemErrEmpty
    if (code === 'REDEEM_CODE_NOT_FOUND') return t.redeemErrNotFound
    if (code === 'REDEEM_CODE_EXPIRED') return t.redeemErrExpired
    if (code === 'REDEEM_CODE_MAX_USES') return t.redeemErrMaxUses
    if (code === 'REDEEM_CODE_ALREADY_USED') return t.redeemErrAlreadyUsed
    if (code === 'ECONOMY_SCHEMA_NOT_READY') return t.economyErrSchemaNotReady
    return code || t.economyErrSchemaNotReady
  }

  const handleExchangeGems = async () => {
    if (!canExchange || isExchanging) return
    setIsExchanging(true)
    try {
      const next = await exchangeCreditsForGems(profile.id, safeQty)
      onEconomyUpdated(next)
      onNotify(
        t.shopExchangeSuccessToast(safeQty, safeQty * CREDITS_PER_GEM),
        'success',
      )
      setGemQty(1)
    } catch (err) {
      onNotify(mapLocalizedEconomyError(err), 'error')
    } finally {
      setIsExchanging(false)
    }
  }

  const handleExchangeEmeralds = async () => {
    if (!canExchangeEmeralds || isExchangingEmeralds) return
    setIsExchangingEmeralds(true)
    try {
      const next = await exchangeForEmeralds(profile.id, safeEmeraldQty)
      onEconomyUpdated(next)
      onNotify(
        t.shopEmeraldSuccessToast(
          safeEmeraldQty,
          emeraldCreditCost,
          emeraldGemCost,
        ),
        'success',
      )
      setEmeraldQty(1)
    } catch (err) {
      onNotify(mapLocalizedEconomyError(err), 'error')
    } finally {
      setIsExchangingEmeralds(false)
    }
  }

  const handleBuyXoQuota = async (mode: 5 | 10) => {
    if (buyingMode !== null) return
    const cost = mode === 5 ? XO_5X_PACK_GEM_COST : XO_10X_PACK_GEM_COST
    if (profile.gems < cost) {
      onNotify(t.economyErrInsufficientGems, 'error')
      return
    }
    setBuyingMode(mode)
    try {
      const next = await buyXoQuotaPack(profile.id, mode)
      onEconomyUpdated(next)
      const plays = mode === 5 ? XO_5X_PACK_PLAYS : XO_10X_PACK_PLAYS
      onNotify(t.shopBuySuccessToast(mode, plays), 'success')
    } catch (err) {
      onNotify(mapLocalizedEconomyError(err), 'error')
    } finally {
      setBuyingMode(null)
    }
  }

  const handleRedeem = async (e: React.FormEvent) => {
    e.preventDefault()
    if (isRedeeming) return
    if (!redeemInput.trim()) {
      onNotify(t.redeemErrEmpty, 'error')
      return
    }
    setIsRedeeming(true)
    try {
      const res = await redeemPromoCode(profile.id, redeemInput)
      onEconomyUpdated({
        credits: res.credits,
        gems: res.gems,
        emeralds: res.emeralds,
        unlocked_achievements: res.unlockedAchievements,
      })
      setRedeemInput('')
      onNotify(
        t.redeemSuccessToast(
          res.code,
          res.rewardCredits,
          res.rewardGems,
          res.rewardEmeralds,
        ),
        'success',
      )
    } catch (err) {
      onNotify(mapLocalizedEconomyError(err), 'error')
    } finally {
      setIsRedeeming(false)
    }
  }

  return (
    <div id="minigame-shop-view" className="space-y-5 animate-fade-up">
      {/* Shop Header Card */}
      <div className={`${surfaceClass} rounded-2xl p-5 sm:p-6`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-cyan-500 to-indigo-600 text-white shadow-md">
              <ShoppingBag className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-base font-bold text-[#1e2326] dark:text-neutral-100 sm:text-lg">
                {t.shopTitle}
              </h2>
              <p className="mt-0.5 text-xs text-[#4b5258] dark:text-neutral-300">
                {t.shopSubtitle}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 tabular-nums">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-300/75 bg-amber-50/90 px-3 py-1.5 text-xs font-bold text-amber-900 dark:border-amber-400/35 dark:bg-amber-500/15 dark:text-amber-200">
              <span>🪙</span>
              <span>
                {profile.credits.toLocaleString()} {t.creditsUnit}
              </span>
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-cyan-300/75 bg-cyan-50/90 px-3 py-1.5 text-xs font-bold text-cyan-900 dark:border-cyan-400/35 dark:bg-cyan-500/15 dark:text-cyan-200">
              <span>💎</span>
              <span>
                {profile.gems.toLocaleString()} {t.gemsUnit}
              </span>
            </span>
            <span
              id="shop-emeralds-pill"
              className="inline-flex items-center gap-1.5 rounded-full border border-emerald-300/75 bg-emerald-50/90 px-3 py-1.5 text-xs font-bold text-emerald-900 dark:border-emerald-400/35 dark:bg-emerald-500/15 dark:text-emerald-200"
            >
              <span>❇️</span>
              <span>
                {(profile.emeralds ?? 0).toLocaleString()} {t.emeraldsUnit}
              </span>
            </span>
          </div>
        </div>
      </div>

      {/* Section 1: Exchange Credits -> Gems (100 Credits = 1 Gem, max 10/day) */}
      <div
        id="shop-gem-exchange-card"
        className={`${surfaceClass} rounded-2xl p-5 sm:p-6`}
      >
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h3 className="flex items-center gap-2 text-base font-bold text-[#1e2326] dark:text-neutral-100">
              <Gem className="h-4.5 w-4.5 text-cyan-600 dark:text-cyan-400" />
              <span>{t.shopExchangeTitle}</span>
            </h3>
            <p className="mt-1 text-xs text-[#4b5258] dark:text-neutral-300">
              {t.shopExchangeRateDesc}
            </p>
          </div>
          <span
            id="shop-gem-daily-quota"
            className={`rounded-full px-3 py-1 text-xs font-bold tabular-nums ${
              gemDaily.remaining > 0
                ? 'border border-cyan-300/75 bg-cyan-50/90 text-cyan-900 dark:border-cyan-400/35 dark:bg-cyan-500/15 dark:text-cyan-200'
                : 'border border-rose-300/75 bg-rose-50/90 text-rose-800 dark:border-rose-400/35 dark:bg-rose-500/15 dark:text-rose-200'
            }`}
          >
            {t.shopExchangeTodayQuota(gemDaily.used, gemDaily.limit)}
          </span>
        </div>

        {/* Daily Progress Bar */}
        <div className="mt-3.5 h-2 w-full overflow-hidden rounded-full bg-[#2f3437]/10 dark:bg-white/12">
          <div
            className="h-full rounded-full bg-gradient-to-r from-cyan-500 to-indigo-500 transition-all duration-300"
            style={{
              width: `${Math.min(100, Math.round((gemDaily.used / gemDaily.limit) * 100))}%`,
            }}
          />
        </div>

        {gemDaily.remaining <= 0 ? (
          <p className="mt-4 rounded-xl border border-amber-300/75 bg-amber-50/85 px-3.5 py-2.5 text-xs font-semibold text-amber-900 dark:border-amber-400/30 dark:bg-amber-500/15 dark:text-amber-200">
            {t.shopExchangeLimitReached}
          </p>
        ) : (
          <div className="mt-4 flex flex-col gap-4 rounded-2xl border border-[#2f3437]/10 bg-white/60 p-4 dark:border-white/10 dark:bg-white/[0.04] sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-2">
              <p className="text-xs font-semibold text-[#4b5258] dark:text-neutral-300">
                {t.shopExchangeQtyLabel} ({t.shopExchangeRemaining(gemDaily.remaining)})
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex items-center rounded-xl border border-[#2f3437]/15 bg-white/90 dark:border-white/15 dark:bg-neutral-800">
                  <button
                    id="shop-gem-dec-btn"
                    type="button"
                    disabled={safeQty <= 1}
                    onClick={() => setGemQty((q) => Math.max(1, q - 1))}
                    className="flex h-9 w-9 items-center justify-center text-[#2f3437] transition hover:bg-black/5 disabled:opacity-35 dark:text-neutral-100 dark:hover:bg-white/10 cursor-pointer"
                  >
                    <Minus className="h-4 w-4" />
                  </button>
                  <span
                    id="shop-gem-qty-value"
                    className="min-w-10 text-center text-sm font-bold text-[#1e2326] dark:text-neutral-100 tabular-nums"
                  >
                    {safeQty}
                  </span>
                  <button
                    id="shop-gem-inc-btn"
                    type="button"
                    disabled={safeQty >= gemDaily.remaining}
                    onClick={() =>
                      setGemQty((q) => Math.min(gemDaily.remaining, q + 1))
                    }
                    className="flex h-9 w-9 items-center justify-center text-[#2f3437] transition hover:bg-black/5 disabled:opacity-35 dark:text-neutral-100 dark:hover:bg-white/10 cursor-pointer"
                  >
                    <Plus className="h-4 w-4" />
                  </button>
                </div>

                {[1, 5].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    disabled={preset > gemDaily.remaining}
                    onClick={() => setGemQty(preset)}
                    className="rounded-lg border border-[#2f3437]/12 bg-white/80 px-2.5 py-1.5 text-xs font-semibold text-[#2f3437] transition hover:bg-white disabled:opacity-35 dark:border-white/12 dark:bg-white/8 dark:text-neutral-200 dark:hover:bg-white/15 cursor-pointer"
                  >
                    {preset} 💎
                  </button>
                ))}
                <button
                  type="button"
                  disabled={gemDaily.remaining <= 0}
                  onClick={() =>
                    setGemQty(
                      Math.max(
                        1,
                        Math.min(
                          gemDaily.remaining,
                          maxAffordableGems > 0 ? maxAffordableGems : gemDaily.remaining,
                        ),
                      ),
                    )
                  }
                  className="rounded-lg border border-cyan-400/50 bg-cyan-50/90 px-2.5 py-1.5 text-xs font-bold text-cyan-800 transition hover:bg-cyan-100 dark:border-cyan-400/35 dark:bg-cyan-500/15 dark:text-cyan-200 cursor-pointer"
                >
                  Max
                </button>
              </div>
              <p className="text-xs font-semibold text-[#1e2326] dark:text-neutral-200 tabular-nums">
                {t.shopExchangeCostLine(exchangeCreditCost, safeQty)}
              </p>
            </div>

            <button
              id="shop-exchange-gems-btn"
              type="button"
              disabled={!canExchange || isExchanging}
              onClick={() => void handleExchangeGems()}
              className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-cyan-600 to-indigo-600 px-5 py-3 text-sm font-bold text-white shadow-md transition hover:from-cyan-700 hover:to-indigo-700 disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer"
            >
              {isExchanging ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>{t.shopExchanging}</span>
                </>
              ) : (
                <>
                  <ArrowRightLeft className="h-4 w-4" />
                  <span>{t.shopExchangeBtn(safeQty)}</span>
                </>
              )}
            </button>
          </div>
        )}
      </div>

      {/* Section 2: Exchange Credits + Gems -> Emeralds (120 Credits + 2 Gems = 1 Emerald, max 5/day) */}
      <div
        id="shop-emerald-exchange-card"
        className={`${surfaceClass} rounded-2xl p-5 sm:p-6`}
      >
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h3 className="flex items-center gap-2 text-base font-bold text-[#1e2326] dark:text-neutral-100">
              <Sparkles className="h-4.5 w-4.5 text-emerald-600 dark:text-emerald-400" />
              <span>{t.shopEmeraldTitle}</span>
            </h3>
            <p className="mt-1 text-xs text-[#4b5258] dark:text-neutral-300">
              {t.shopEmeraldRateDesc}
            </p>
          </div>
          <span
            id="shop-emerald-daily-quota"
            className={`rounded-full px-3 py-1 text-xs font-bold tabular-nums ${
              emeraldDaily.remaining > 0
                ? 'border border-emerald-300/75 bg-emerald-50/90 text-emerald-900 dark:border-emerald-400/35 dark:bg-emerald-500/15 dark:text-emerald-200'
                : 'border border-rose-300/75 bg-rose-50/90 text-rose-800 dark:border-rose-400/35 dark:bg-rose-500/15 dark:text-rose-200'
            }`}
          >
            {t.shopEmeraldTodayQuota(emeraldDaily.used, emeraldDaily.limit)}
          </span>
        </div>

        {/* Daily Progress Bar */}
        <div className="mt-3.5 h-2 w-full overflow-hidden rounded-full bg-[#2f3437]/10 dark:bg-white/12">
          <div
            className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-500 transition-all duration-300"
            style={{
              width: `${Math.min(100, Math.round((emeraldDaily.used / emeraldDaily.limit) * 100))}%`,
            }}
          />
        </div>

        {emeraldDaily.remaining <= 0 ? (
          <p className="mt-4 rounded-xl border border-amber-300/75 bg-amber-50/85 px-3.5 py-2.5 text-xs font-semibold text-amber-900 dark:border-amber-400/30 dark:bg-amber-500/15 dark:text-amber-200">
            {t.shopEmeraldLimitReached}
          </p>
        ) : (
          <div className="mt-4 flex flex-col gap-4 rounded-2xl border border-[#2f3437]/10 bg-white/60 p-4 dark:border-white/10 dark:bg-white/[0.04] sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-2">
              <p className="text-xs font-semibold text-[#4b5258] dark:text-neutral-300">
                {t.shopEmeraldQtyLabel} ({t.shopEmeraldRemaining(emeraldDaily.remaining)})
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex items-center rounded-xl border border-[#2f3437]/15 bg-white/90 dark:border-white/15 dark:bg-neutral-800">
                  <button
                    id="shop-emerald-dec-btn"
                    type="button"
                    disabled={safeEmeraldQty <= 1}
                    onClick={() => setEmeraldQty((q) => Math.max(1, q - 1))}
                    className="flex h-9 w-9 items-center justify-center text-[#2f3437] transition hover:bg-black/5 disabled:opacity-35 dark:text-neutral-100 dark:hover:bg-white/10 cursor-pointer"
                  >
                    <Minus className="h-4 w-4" />
                  </button>
                  <span
                    id="shop-emerald-qty-value"
                    className="min-w-10 text-center text-sm font-bold text-[#1e2326] dark:text-neutral-100 tabular-nums"
                  >
                    {safeEmeraldQty}
                  </span>
                  <button
                    id="shop-emerald-inc-btn"
                    type="button"
                    disabled={safeEmeraldQty >= emeraldDaily.remaining}
                    onClick={() =>
                      setEmeraldQty((q) => Math.min(emeraldDaily.remaining, q + 1))
                    }
                    className="flex h-9 w-9 items-center justify-center text-[#2f3437] transition hover:bg-black/5 disabled:opacity-35 dark:text-neutral-100 dark:hover:bg-white/10 cursor-pointer"
                  >
                    <Plus className="h-4 w-4" />
                  </button>
                </div>

                {[1, 3].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    disabled={preset > emeraldDaily.remaining}
                    onClick={() => setEmeraldQty(preset)}
                    className="rounded-lg border border-[#2f3437]/12 bg-white/80 px-2.5 py-1.5 text-xs font-semibold text-[#2f3437] transition hover:bg-white disabled:opacity-35 dark:border-white/12 dark:bg-white/8 dark:text-neutral-200 dark:hover:bg-white/15 cursor-pointer"
                  >
                    {preset} ❇️
                  </button>
                ))}
                <button
                  type="button"
                  disabled={emeraldDaily.remaining <= 0}
                  onClick={() =>
                    setEmeraldQty(
                      Math.max(
                        1,
                        Math.min(
                          emeraldDaily.remaining,
                          maxAffordableEmeralds > 0
                            ? maxAffordableEmeralds
                            : emeraldDaily.remaining,
                        ),
                      ),
                    )
                  }
                  className="rounded-lg border border-emerald-400/50 bg-emerald-50/90 px-2.5 py-1.5 text-xs font-bold text-emerald-800 transition hover:bg-emerald-100 dark:border-emerald-400/35 dark:bg-emerald-500/15 dark:text-emerald-200 cursor-pointer"
                >
                  Max
                </button>
              </div>
              <p className="text-xs font-semibold text-[#1e2326] dark:text-neutral-200 tabular-nums">
                {t.shopEmeraldCostLine(
                  emeraldCreditCost,
                  emeraldGemCost,
                  safeEmeraldQty,
                )}
              </p>
            </div>

            <button
              id="shop-exchange-emeralds-btn"
              type="button"
              disabled={!canExchangeEmeralds || isExchangingEmeralds}
              onClick={() => void handleExchangeEmeralds()}
              className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 px-5 py-3 text-sm font-bold text-white shadow-md transition hover:from-emerald-700 hover:to-teal-700 disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer"
            >
              {isExchangingEmeralds ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>{t.shopExchangingEmeralds}</span>
                </>
              ) : (
                <>
                  <ArrowRightLeft className="h-4 w-4" />
                  <span>{t.shopEmeraldBtn(safeEmeraldQty)}</span>
                </>
              )}
            </button>
          </div>
        )}
      </div>

      {/* Section 3: Buy Extra XO 5x & 10x Quotas */}
      <div
        id="shop-xo-quota-card"
        className={`${surfaceClass} rounded-2xl p-5 sm:p-6`}
      >
        <h3 className="flex items-center gap-2 text-base font-bold text-[#1e2326] dark:text-neutral-100">
          <Gamepad2 className="h-4.5 w-4.5 text-[#2e483b] dark:text-[#7ccba4]" />
          <span>{t.shopXoQuotaTitle}</span>
        </h3>
        <p className="mt-1 text-xs text-[#4b5258] dark:text-neutral-300">
          {t.shopXoQuotaDesc}
        </p>

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
          {/* XO 5x Pack: 1 Gem -> +1 Play */}
          <div
            id="shop-pack-xo-5x"
            className="flex flex-col justify-between gap-3 rounded-2xl border border-[#2f3437]/12 bg-white/65 p-4 dark:border-white/12 dark:bg-white/[0.04]"
          >
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800 dark:bg-emerald-400/20 dark:text-emerald-200">
                  XO 5x
                </span>
                <span className="text-xs font-bold text-cyan-700 dark:text-cyan-300 tabular-nums">
                  {XO_5X_PACK_GEM_COST} 💎
                </span>
              </div>
              <p className="mt-2.5 text-sm font-bold text-[#1e2326] dark:text-neutral-100">
                {t.shopXo5xPackTitle}
              </p>
              <p className="mt-0.5 text-xs text-[#4b5258] dark:text-neutral-300">
                {t.shopXo5xPackDesc}
              </p>
              <p
                id="shop-xo-5x-status"
                className="mt-2 rounded-lg bg-[#2f3437]/[0.05] px-2.5 py-1.5 text-[11px] font-semibold text-[#1e2326] dark:bg-white/[0.06] dark:text-neutral-200 tabular-nums"
              >
                {t.shopCurrentQuotaSummary(
                  quota5x.freeRemaining,
                  quota5x.freeLimit,
                  quota5x.bonusRemaining,
                )}
              </p>
            </div>

            <button
              id="shop-buy-xo-5x-btn"
              type="button"
              disabled={profile.gems < XO_5X_PACK_GEM_COST || buyingMode !== null}
              onClick={() => void handleBuyXoQuota(5)}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#2e483b] px-4 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-[#23382e] disabled:cursor-not-allowed disabled:opacity-45 dark:bg-[#3f765b] dark:hover:bg-[#35664e] cursor-pointer sm:text-sm"
            >
              {buyingMode === 5 ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>{t.shopBuying}</span>
                </>
              ) : (
                <span>{t.shopBuyWithGemsBtn(XO_5X_PACK_GEM_COST)}</span>
              )}
            </button>
          </div>

          {/* XO 10x Pack: 2 Gems -> +2 Plays */}
          <div
            id="shop-pack-xo-10x"
            className="flex flex-col justify-between gap-3 rounded-2xl border border-amber-400/40 bg-amber-50/45 p-4 dark:border-amber-400/25 dark:bg-amber-500/[0.07]"
          >
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="rounded-full bg-amber-500/20 px-2.5 py-0.5 text-[11px] font-bold text-amber-900 dark:bg-amber-400/25 dark:text-amber-200">
                  XO 10x
                </span>
                <span className="text-xs font-bold text-cyan-700 dark:text-cyan-300 tabular-nums">
                  {XO_10X_PACK_GEM_COST} 💎
                </span>
              </div>
              <p className="mt-2.5 text-sm font-bold text-[#1e2326] dark:text-neutral-100">
                {t.shopXo10xPackTitle}
              </p>
              <p className="mt-0.5 text-xs text-[#4b5258] dark:text-neutral-300">
                {t.shopXo10xPackDesc}
              </p>
              <p
                id="shop-xo-10x-status"
                className="mt-2 rounded-lg bg-[#2f3437]/[0.05] px-2.5 py-1.5 text-[11px] font-semibold text-[#1e2326] dark:bg-white/[0.06] dark:text-neutral-200 tabular-nums"
              >
                {t.shopCurrentQuotaSummary(
                  quota10x.freeRemaining,
                  quota10x.freeLimit,
                  quota10x.bonusRemaining,
                )}
              </p>
            </div>

            <button
              id="shop-buy-xo-10x-btn"
              type="button"
              disabled={profile.gems < XO_10X_PACK_GEM_COST || buyingMode !== null}
              onClick={() => void handleBuyXoQuota(10)}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 px-4 py-2.5 text-xs font-bold text-white shadow-sm transition hover:from-amber-600 hover:to-orange-600 disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer sm:text-sm"
            >
              {buyingMode === 10 ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>{t.shopBuying}</span>
                </>
              ) : (
                <span>{t.shopBuyWithGemsBtn(XO_10X_PACK_GEM_COST)}</span>
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Section 3: Redeem Code */}
      <div
        id="shop-redeem-card"
        className={`${surfaceClass} rounded-2xl p-5 sm:p-6`}
      >
        <h3 className="flex items-center gap-2 text-base font-bold text-[#1e2326] dark:text-neutral-100">
          <Ticket className="h-4.5 w-4.5 text-violet-600 dark:text-violet-400" />
          <span>{t.redeemTitle}</span>
        </h3>
        <p className="mt-1 text-xs text-[#4b5258] dark:text-neutral-300">
          {t.redeemDesc}
        </p>

        <form
          onSubmit={(e) => void handleRedeem(e)}
          className="mt-4 flex flex-col gap-2.5 sm:flex-row"
        >
          <input
            id="shop-redeem-input"
            type="text"
            value={redeemInput}
            onChange={(e) => setRedeemInput(e.target.value.toUpperCase())}
            placeholder={t.redeemPlaceholder}
            autoComplete="off"
            className="flex-1 rounded-xl border border-[#2f3437]/15 bg-white px-4 py-2.5 font-mono text-sm font-semibold uppercase tracking-wider text-neutral-900 placeholder-neutral-400 outline-none transition focus:border-violet-500 focus:ring-2 focus:ring-violet-500/20 dark:border-white/15 dark:bg-neutral-800 dark:text-white dark:placeholder-neutral-400"
          />
          <button
            id="shop-redeem-submit-btn"
            type="submit"
            disabled={isRedeeming || !redeemInput.trim()}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 to-fuchsia-600 px-5 py-2.5 text-sm font-bold text-white shadow-md transition hover:from-violet-700 hover:to-fuchsia-700 disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer"
          >
            {isRedeeming ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>{t.redeemSubmitting}</span>
              </>
            ) : (
              <>
                <Ticket className="h-4 w-4" />
                <span>{t.redeemSubmitBtn}</span>
              </>
            )}
          </button>
        </form>
      </div>
    </div>
  )
}
