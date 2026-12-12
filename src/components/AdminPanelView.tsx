import {
  ArrowLeft,
  Coins,
  Copy,
  Dices,
  Gem,
  Loader2,
  Plus,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Ticket,
  Trash2,
  UserCog,
} from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { usePreferences } from '../context/preferencesStore'
import {
  adminAdjustUserCurrency,
  adminCreateRedeemCode,
  adminDeleteRedeemCode,
  adminListRedeemCodes,
  adminSearchUsers,
} from '../lib/economyService'
import type {
  AdminUserSummary,
  RedeemCodeRecord,
  SurfaceMode,
  ToastMessage,
  UserProfile,
} from '../types'
import { UserAvatar } from './UserAvatar'

interface AdminPanelViewProps {
  profile: UserProfile
  surfaceMode: SurfaceMode
  onBackToPlanner: () => void
  onSelfEconomyChanged: (
    credits: number,
    gems: number,
    emeralds: number,
    unlocked: string[],
  ) => void
  onNotify: (message: string, type?: ToastMessage['type']) => void
}

function generateRandomPromoCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  let suffix = ''
  for (let i = 0; i < 6; i += 1) {
    suffix += chars[Math.floor(Math.random() * chars.length)]
  }
  return `STUDY-${suffix}`
}

export function AdminPanelView({
  profile,
  surfaceMode,
  onBackToPlanner,
  onSelfEconomyChanged,
  onNotify,
}: AdminPanelViewProps) {
  const { lang, t } = usePreferences()
  const surfaceClass = surfaceMode === 'glass' ? 'glass-panel' : 'solid-panel'

  // Users search & currency adjustment state
  const [searchQuery, setSearchQuery] = useState('')
  const [users, setUsers] = useState<AdminUserSummary[]>([])
  const [isSearchingUsers, setIsSearchingUsers] = useState(
    () => profile.is_admin,
  )
  const [selectedUser, setSelectedUser] = useState<AdminUserSummary | null>(null)
  const [creditsDeltaStr, setCreditsDeltaStr] = useState('100')
  const [gemsDeltaStr, setGemsDeltaStr] = useState('0')
  const [emeraldsDeltaStr, setEmeraldsDeltaStr] = useState('0')
  const [isApplyingCurrency, setIsApplyingCurrency] = useState(false)

  // Redeem codes management state
  const [codes, setCodes] = useState<RedeemCodeRecord[]>([])
  const [isLoadingCodes, setIsLoadingCodes] = useState(() => profile.is_admin)
  const [renderNowMs, setRenderNowMs] = useState<number>(() => Date.now())
  const [newCode, setNewCode] = useState('')
  const [rewardCreditsStr, setRewardCreditsStr] = useState('100')
  const [rewardGemsStr, setRewardGemsStr] = useState('1')
  const [rewardEmeraldsStr, setRewardEmeraldsStr] = useState('0')
  const [maxUsesStr, setMaxUsesStr] = useState('50')
  const [expiresAtInput, setExpiresAtInput] = useState('')
  const [isCreatingCode, setIsCreatingCode] = useState(false)
  const [deletingCodeId, setDeletingCodeId] = useState<string | null>(null)

  const mapAdminError = useCallback(
    (err: unknown): string => {
      const code = err instanceof Error ? err.message : ''
      if (code === 'FORBIDDEN_ADMIN_ONLY') return t.adminAccessDeniedDesc
      if (code === 'REDEEM_CODE_EMPTY') return t.redeemErrEmpty
      if (code === 'REDEEM_CODE_DUPLICATE') return t.redeemErrDuplicate
      if (code === 'ECONOMY_SCHEMA_NOT_READY') return t.economyErrSchemaNotReady
      return code || t.economyErrSchemaNotReady
    },
    [t],
  )

  const loadUsers = useCallback(
    async (query: string) => {
      if (!profile.is_admin) return
      setIsSearchingUsers(true)
      try {
        const list = await adminSearchUsers(query)
        setUsers(list)
        setSelectedUser((prev) => {
          if (prev) {
            const refreshed = list.find((item) => item.id === prev.id)
            if (refreshed) return refreshed
          }
          return list[0] ?? null
        })
      } catch (err) {
        onNotify(mapAdminError(err), 'error')
      } finally {
        setIsSearchingUsers(false)
      }
    },
    [profile.is_admin, onNotify, mapAdminError],
  )

  useEffect(() => {
    if (!profile.is_admin) return
    let active = true
    Promise.all([adminSearchUsers(''), adminListRedeemCodes()])
      .then(([userList, codeList]) => {
        if (!active) return
        setUsers(userList)
        setSelectedUser((prev) => {
          if (prev) {
            const refreshed = userList.find((item) => item.id === prev.id)
            if (refreshed) return refreshed
          }
          return userList[0] ?? null
        })
        setCodes(codeList)
        setRenderNowMs(Date.now())
      })
      .catch((err) => {
        if (active) onNotify(mapAdminError(err), 'error')
      })
      .finally(() => {
        if (active) {
          setIsSearchingUsers(false)
          setIsLoadingCodes(false)
        }
      })
    return () => {
      active = false
    }
  }, [profile.is_admin, onNotify, mapAdminError])

  if (!profile.is_admin) {
    return (
      <section
        id="admin-access-denied"
        className={`${surfaceClass} mx-auto flex max-w-lg flex-col items-center rounded-2xl px-6 py-12 text-center animate-fade-up`}
      >
        <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-red-500/15 text-red-600 dark:bg-red-500/20 dark:text-red-300">
          <ShieldAlert className="h-7 w-7" />
        </span>
        <h1 className="mt-4 text-lg font-bold text-[#1e2326] dark:text-neutral-100">
          {t.adminAccessDeniedTitle}
        </h1>
        <p className="mt-1.5 text-sm text-[#4b5258] dark:text-neutral-300">
          {t.adminAccessDeniedDesc}
        </p>
        <button
          type="button"
          onClick={onBackToPlanner}
          className="mt-6 inline-flex items-center gap-2 rounded-xl bg-[#2e483b] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#23382e] dark:bg-[#3f765b] cursor-pointer"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>{t.adminBackToApp}</span>
        </button>
      </section>
    )
  }

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    void loadUsers(searchQuery)
  }

  const handleApplyCurrency = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!selectedUser || isApplyingCurrency) return
    const cDelta = Number.parseInt(creditsDeltaStr || '0', 10) || 0
    const gDelta = Number.parseInt(gemsDeltaStr || '0', 10) || 0
    const eDelta = Number.parseInt(emeraldsDeltaStr || '0', 10) || 0
    if (cDelta === 0 && gDelta === 0 && eDelta === 0) return

    setIsApplyingCurrency(true)
    try {
      const updated = await adminAdjustUserCurrency(
        selectedUser.id,
        cDelta,
        gDelta,
        eDelta,
      )
      setUsers((prev) =>
        prev.map((u) =>
          u.id === updated.id
            ? {
                ...u,
                credits: updated.credits,
                gems: updated.gems,
                emeralds: updated.emeralds,
              }
            : u,
        ),
      )
      setSelectedUser((prev) =>
        prev && prev.id === updated.id
          ? {
              ...prev,
              credits: updated.credits,
              gems: updated.gems,
              emeralds: updated.emeralds,
            }
          : prev,
      )
      if (updated.id === profile.id) {
        onSelfEconomyChanged(
          updated.credits,
          updated.gems,
          updated.emeralds,
          updated.unlockedAchievements,
        )
      }
      onNotify(
        t.adminCurrencyUpdatedToast(
          selectedUser.display_name || selectedUser.email,
          updated.credits,
          updated.gems,
          updated.emeralds,
        ),
        'success',
      )
    } catch (err) {
      onNotify(mapAdminError(err), 'error')
    } finally {
      setIsApplyingCurrency(false)
    }
  }

  const handleCreateCode = async (e: React.FormEvent) => {
    e.preventDefault()
    if (isCreatingCode) return
    const clean = newCode.trim().toUpperCase()
    if (!clean) {
      onNotify(t.redeemErrEmpty, 'error')
      return
    }
    const rCredits = Math.max(0, Number.parseInt(rewardCreditsStr || '0', 10) || 0)
    const rGems = Math.max(0, Number.parseInt(rewardGemsStr || '0', 10) || 0)
    const rEmeralds = Math.max(
      0,
      Number.parseInt(rewardEmeraldsStr || '0', 10) || 0,
    )
    const mUses = Math.max(1, Number.parseInt(maxUsesStr || '1', 10) || 1)
    const isoExpiry = expiresAtInput ? new Date(expiresAtInput).toISOString() : null

    setIsCreatingCode(true)
    try {
      const created = await adminCreateRedeemCode({
        code: clean,
        rewardCredits: rCredits,
        rewardGems: rGems,
        rewardEmeralds: rEmeralds,
        maxUses: mUses,
        expiresAt: isoExpiry,
      })
      setCodes((prev) => [created, ...prev])
      setNewCode('')
      setExpiresAtInput('')
      onNotify(t.adminCodeCreatedToast(created.code), 'success')
    } catch (err) {
      onNotify(mapAdminError(err), 'error')
    } finally {
      setIsCreatingCode(false)
    }
  }

  const handleDeleteCode = async (codeRow: RedeemCodeRecord) => {
    if (deletingCodeId) return
    setDeletingCodeId(codeRow.id)
    try {
      await adminDeleteRedeemCode(codeRow.id)
      setCodes((prev) => prev.filter((c) => c.id !== codeRow.id))
      onNotify(t.adminCodeDeletedToast(codeRow.code), 'info')
    } catch (err) {
      onNotify(mapAdminError(err), 'error')
    } finally {
      setDeletingCodeId(null)
    }
  }

  const handleCopyCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code)
      onNotify(t.adminCodeCopiedToast(code), 'success')
    } catch {
      // ignore clipboard errors
    }
  }

  return (
    <section
      id="admin-panel-section"
      aria-label={t.adminTitle}
      className="animate-fade-up space-y-5"
    >
      {/* Top Bar */}
      <div
        className={`${surfaceClass} flex flex-wrap items-center justify-between gap-3 rounded-2xl px-5 py-4`}
      >
        <div className="flex items-start gap-3">
          <button
            id="admin-back-btn"
            type="button"
            onClick={onBackToPlanner}
            title={t.adminBackToApp}
            aria-label={t.adminBackToApp}
            className="mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#2f3437]/12 bg-white/75 text-[#2f3437] transition hover:bg-white dark:border-white/12 dark:bg-white/[0.08] dark:text-neutral-100 dark:hover:bg-white/[0.14] cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <div>
            <div className="flex items-center gap-2">
              <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-gradient-to-br from-violet-600 to-indigo-600 text-white">
                <ShieldCheck className="h-4 w-4" />
              </span>
              <h1 className="text-lg font-bold text-[#1e2326] dark:text-neutral-100 sm:text-xl">
                {t.adminTitle}
              </h1>
            </div>
            <p className="mt-0.5 text-xs text-[#4b5258] dark:text-neutral-300 sm:text-sm">
              {t.adminSubtitle}
            </p>
          </div>
        </div>

        <span className="rounded-full border border-violet-400/50 bg-violet-50/90 px-3 py-1 text-xs font-bold text-violet-800 dark:border-violet-400/35 dark:bg-violet-500/15 dark:text-violet-200">
          /admin • {profile.display_name}
        </span>
      </div>

      {/* Section 1: Search Users & Adjust Credits / Gems */}
      <div
        id="admin-users-card"
        className={`${surfaceClass} rounded-2xl p-5 sm:p-6`}
      >
        <h2 className="flex items-center gap-2 text-base font-bold text-[#1e2326] dark:text-neutral-100">
          <UserCog className="h-4.5 w-4.5 text-indigo-600 dark:text-indigo-400" />
          <span>{t.adminUsersSectionTitle}</span>
        </h2>

        <form
          onSubmit={handleSearchSubmit}
          className="mt-4 flex flex-col gap-2 sm:flex-row"
        >
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-neutral-400" />
            <input
              id="admin-user-search-input"
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t.adminSearchPlaceholder}
              className="w-full rounded-xl border border-[#2f3437]/15 bg-white py-2.5 pr-4 pl-10 text-sm text-neutral-900 placeholder-neutral-400 outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 dark:border-white/15 dark:bg-neutral-800 dark:text-white dark:placeholder-neutral-400"
            />
          </div>
          <button
            id="admin-user-search-btn"
            type="submit"
            disabled={isSearchingUsers}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#2e483b] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#23382e] disabled:opacity-50 dark:bg-[#3f765b] dark:hover:bg-[#35664e] cursor-pointer"
          >
            {isSearchingUsers ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Search className="h-4 w-4" />
            )}
            <span>{t.adminSearchBtn}</span>
          </button>
        </form>

        <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
          {/* Users List */}
          <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
            {users.length === 0 ? (
              <p className="rounded-xl border border-dashed border-[#2f3437]/15 px-4 py-8 text-center text-xs text-[#52565c] dark:border-white/15 dark:text-neutral-400">
                {t.adminNoUsersFound}
              </p>
            ) : (
              users.map((u) => {
                const isSelected = selectedUser?.id === u.id
                return (
                  <button
                    key={u.id}
                    type="button"
                    onClick={() => setSelectedUser(u)}
                    className={`flex w-full items-center gap-3 rounded-2xl border p-3 text-left transition cursor-pointer ${
                      isSelected
                        ? 'border-indigo-500 bg-indigo-50/85 ring-2 ring-indigo-500/20 dark:border-indigo-400 dark:bg-indigo-500/15'
                        : 'border-[#2f3437]/10 bg-white/65 hover:bg-white/90 dark:border-white/10 dark:bg-white/[0.04] dark:hover:bg-white/[0.08]'
                    }`}
                  >
                    <UserAvatar
                      name={u.display_name || u.email}
                      avatarUrl={u.avatar_url}
                      sizeClass="h-10 w-10"
                      textClass="text-sm"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <p className="truncate text-sm font-bold text-[#1e2326] dark:text-neutral-100">
                          {u.display_name || '—'}
                        </p>
                        {u.is_admin && (
                          <span className="rounded-full bg-violet-500/18 px-1.5 py-0.5 text-[10px] font-bold text-violet-800 dark:text-violet-200">
                            Admin
                          </span>
                        )}
                        {u.membership_tier && u.membership_tier !== 'free' && (
                          <span className="rounded-full bg-amber-500/18 px-1.5 py-0.5 text-[10px] font-bold text-amber-800 dark:text-amber-200">
                            {u.membership_tier === 'pro' ? '👑 Pro' : '👑 Plus'}
                          </span>
                        )}
                      </div>
                      <p className="truncate text-xs text-[#52565c] dark:text-neutral-400">
                        {u.email || u.friend_code}
                      </p>
                    </div>
                    <div className="shrink-0 text-right text-xs font-bold tabular-nums">
                      <p className="text-amber-800 dark:text-amber-300">
                        🪙 {u.credits.toLocaleString()}
                      </p>
                      <p className="text-cyan-700 dark:text-cyan-300">
                        💎 {u.gems.toLocaleString()}
                      </p>
                      <p className="text-emerald-700 dark:text-emerald-300">
                        ❇️ {(u.emeralds ?? 0).toLocaleString()}
                      </p>
                    </div>
                  </button>
                )
              })
            )}
          </div>

          {/* Adjust Currency Form */}
          <form
            onSubmit={(e) => void handleApplyCurrency(e)}
            className="flex flex-col justify-between gap-4 rounded-2xl border border-[#2f3437]/12 bg-white/70 p-4 dark:border-white/12 dark:bg-white/[0.04]"
          >
            {selectedUser ? (
              <>
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2 border-b border-[#2f3437]/10 pb-2.5 dark:border-white/10">
                    <div className="min-w-0">
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-[#52565c] dark:text-neutral-400">
                        {t.adminSelectedUserLabel}
                      </p>
                      <p className="truncate text-sm font-bold text-[#1e2326] dark:text-neutral-100">
                        {selectedUser.display_name} ({selectedUser.email})
                      </p>
                    </div>
                    <div className="shrink-0 text-right text-xs font-bold tabular-nums">
                      <p className="text-amber-800 dark:text-amber-300">
                        🪙 {selectedUser.credits.toLocaleString()}
                      </p>
                      <p className="text-cyan-700 dark:text-cyan-300">
                        💎 {selectedUser.gems.toLocaleString()}
                      </p>
                      <p className="text-emerald-700 dark:text-emerald-300">
                        ❇️ {(selectedUser.emeralds ?? 0).toLocaleString()}
                      </p>
                    </div>
                  </div>

                  {/* Credits Delta Input */}
                  <div>
                    <label
                      htmlFor="admin-credits-delta"
                      className="flex items-center gap-1.5 text-xs font-semibold text-[#1e2326] dark:text-neutral-200"
                    >
                      <Coins className="h-3.5 w-3.5 text-amber-500" />
                      <span>{t.adminCreditsDeltaLabel}</span>
                    </label>
                    <input
                      id="admin-credits-delta"
                      type="number"
                      value={creditsDeltaStr}
                      onChange={(e) => setCreditsDeltaStr(e.target.value)}
                      className="mt-1.5 w-full rounded-xl border border-[#2f3437]/15 bg-white px-3.5 py-2 text-sm font-bold text-neutral-900 outline-none focus:border-amber-500 dark:border-white/15 dark:bg-neutral-800 dark:text-white tabular-nums"
                    />
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {[100, 500, 1000, 5000, -100].map((v) => (
                        <button
                          key={v}
                          type="button"
                          onClick={() => setCreditsDeltaStr(String(v))}
                          className="rounded-lg border border-[#2f3437]/12 bg-white/80 px-2 py-0.5 text-[11px] font-semibold text-[#2f3437] transition hover:bg-amber-50 dark:border-white/12 dark:bg-white/8 dark:text-neutral-200 dark:hover:bg-white/15 cursor-pointer tabular-nums"
                        >
                          {v > 0 ? `+${v.toLocaleString()}` : v.toLocaleString()}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Gems Delta Input */}
                  <div>
                    <label
                      htmlFor="admin-gems-delta"
                      className="flex items-center gap-1.5 text-xs font-semibold text-[#1e2326] dark:text-neutral-200"
                    >
                      <Gem className="h-3.5 w-3.5 text-cyan-500" />
                      <span>{t.adminGemsDeltaLabel}</span>
                    </label>
                    <input
                      id="admin-gems-delta"
                      type="number"
                      value={gemsDeltaStr}
                      onChange={(e) => setGemsDeltaStr(e.target.value)}
                      className="mt-1.5 w-full rounded-xl border border-[#2f3437]/15 bg-white px-3.5 py-2 text-sm font-bold text-neutral-900 outline-none focus:border-cyan-500 dark:border-white/15 dark:bg-neutral-800 dark:text-white tabular-nums"
                    />
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {[0, 1, 5, 10, 50, -1].map((v) => (
                        <button
                          key={v}
                          type="button"
                          onClick={() => setGemsDeltaStr(String(v))}
                          className="rounded-lg border border-[#2f3437]/12 bg-white/80 px-2 py-0.5 text-[11px] font-semibold text-[#2f3437] transition hover:bg-cyan-50 dark:border-white/12 dark:bg-white/8 dark:text-neutral-200 dark:hover:bg-white/15 cursor-pointer tabular-nums"
                        >
                          {v > 0 ? `+${v}` : v} 💎
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Emeralds Delta Input */}
                  <div>
                    <label
                      htmlFor="admin-emeralds-delta"
                      className="flex items-center gap-1.5 text-xs font-semibold text-[#1e2326] dark:text-neutral-200"
                    >
                      <Sparkles className="h-3.5 w-3.5 text-emerald-500" />
                      <span>{t.adminEmeraldsDeltaLabel}</span>
                    </label>
                    <input
                      id="admin-emeralds-delta"
                      type="number"
                      value={emeraldsDeltaStr}
                      onChange={(e) => setEmeraldsDeltaStr(e.target.value)}
                      className="mt-1.5 w-full rounded-xl border border-[#2f3437]/15 bg-white px-3.5 py-2 text-sm font-bold text-neutral-900 outline-none focus:border-emerald-500 dark:border-white/15 dark:bg-neutral-800 dark:text-white tabular-nums"
                    />
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {[0, 1, 5, 10, 25, -1].map((v) => (
                        <button
                          key={v}
                          type="button"
                          onClick={() => setEmeraldsDeltaStr(String(v))}
                          className="rounded-lg border border-[#2f3437]/12 bg-white/80 px-2 py-0.5 text-[11px] font-semibold text-[#2f3437] transition hover:bg-emerald-50 dark:border-white/12 dark:bg-white/8 dark:text-neutral-200 dark:hover:bg-white/15 cursor-pointer tabular-nums"
                        >
                          {v > 0 ? `+${v}` : v} ❇️
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <button
                  id="admin-apply-currency-btn"
                  type="submit"
                  disabled={isApplyingCurrency}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-5 py-2.5 text-sm font-bold text-white shadow-md transition hover:from-indigo-700 hover:to-violet-700 disabled:opacity-50 cursor-pointer"
                >
                  {isApplyingCurrency ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>{t.adminApplyingCurrency}</span>
                    </>
                  ) : (
                    <span>{t.adminApplyCurrencyBtn}</span>
                  )}
                </button>
              </>
            ) : (
              <p className="py-10 text-center text-xs text-[#52565c] dark:text-neutral-400">
                {t.adminNoUsersFound}
              </p>
            )}
          </form>
        </div>
      </div>

      {/* Section 2: Redeem Code Management */}
      <div
        id="admin-codes-card"
        className={`${surfaceClass} rounded-2xl p-5 sm:p-6`}
      >
        <h2 className="flex items-center gap-2 text-base font-bold text-[#1e2326] dark:text-neutral-100">
          <Ticket className="h-4.5 w-4.5 text-violet-600 dark:text-violet-400" />
          <span>{t.adminCodesSectionTitle}</span>
        </h2>

        {/* Create New Code Form */}
        <form
          onSubmit={(e) => void handleCreateCode(e)}
          className="mt-4 grid grid-cols-1 gap-3 rounded-2xl border border-[#2f3437]/10 bg-white/65 p-4 dark:border-white/10 dark:bg-white/[0.04] sm:grid-cols-2 lg:grid-cols-6"
        >
          <div className="sm:col-span-2">
            <label
              htmlFor="admin-new-code-input"
              className="text-xs font-semibold text-[#1e2326] dark:text-neutral-200"
            >
              {t.adminCodeInputLabel}
            </label>
            <div className="mt-1 flex gap-1.5">
              <input
                id="admin-new-code-input"
                type="text"
                value={newCode}
                onChange={(e) => setNewCode(e.target.value.toUpperCase())}
                placeholder="STUDY-VIP2026"
                className="min-w-0 flex-1 rounded-xl border border-[#2f3437]/15 bg-white px-3 py-2 font-mono text-sm font-bold uppercase text-neutral-900 placeholder-neutral-400 outline-none focus:border-violet-500 dark:border-white/15 dark:bg-neutral-800 dark:text-white dark:placeholder-neutral-400"
              />
              <button
                id="admin-random-code-btn"
                type="button"
                onClick={() => setNewCode(generateRandomPromoCode())}
                title={t.adminRandomCodeBtn}
                className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-[#2f3437]/15 bg-white px-2.5 py-2 text-xs font-semibold text-[#2f3437] transition hover:bg-violet-50 dark:border-white/15 dark:bg-neutral-800 dark:text-neutral-200 dark:hover:bg-white/10 cursor-pointer"
              >
                <Dices className="h-4 w-4" />
                <span>{t.adminRandomCodeBtn}</span>
              </button>
            </div>
          </div>

          <div>
            <label
              htmlFor="admin-reward-credits"
              className="text-xs font-semibold text-[#1e2326] dark:text-neutral-200"
            >
              {t.adminRewardCreditsLabel}
            </label>
            <input
              id="admin-reward-credits"
              type="number"
              min={0}
              value={rewardCreditsStr}
              onChange={(e) => setRewardCreditsStr(e.target.value)}
              className="mt-1 w-full rounded-xl border border-[#2f3437]/15 bg-white px-3 py-2 text-sm font-bold text-neutral-900 outline-none focus:border-amber-500 dark:border-white/15 dark:bg-neutral-800 dark:text-white tabular-nums"
            />
          </div>

          <div>
            <label
              htmlFor="admin-reward-gems"
              className="text-xs font-semibold text-[#1e2326] dark:text-neutral-200"
            >
              {t.adminRewardGemsLabel}
            </label>
            <input
              id="admin-reward-gems"
              type="number"
              min={0}
              value={rewardGemsStr}
              onChange={(e) => setRewardGemsStr(e.target.value)}
              className="mt-1 w-full rounded-xl border border-[#2f3437]/15 bg-white px-3 py-2 text-sm font-bold text-neutral-900 outline-none focus:border-cyan-500 dark:border-white/15 dark:bg-neutral-800 dark:text-white tabular-nums"
            />
          </div>

          <div>
            <label
              htmlFor="admin-reward-emeralds"
              className="text-xs font-semibold text-[#1e2326] dark:text-neutral-200"
            >
              {t.adminRewardEmeraldsLabel}
            </label>
            <input
              id="admin-reward-emeralds"
              type="number"
              min={0}
              value={rewardEmeraldsStr}
              onChange={(e) => setRewardEmeraldsStr(e.target.value)}
              className="mt-1 w-full rounded-xl border border-[#2f3437]/15 bg-white px-3 py-2 text-sm font-bold text-neutral-900 outline-none focus:border-emerald-500 dark:border-white/15 dark:bg-neutral-800 dark:text-white tabular-nums"
            />
          </div>

          <div>
            <label
              htmlFor="admin-max-uses"
              className="text-xs font-semibold text-[#1e2326] dark:text-neutral-200"
            >
              {t.adminMaxUsesLabel}
            </label>
            <input
              id="admin-max-uses"
              type="number"
              min={1}
              value={maxUsesStr}
              onChange={(e) => setMaxUsesStr(e.target.value)}
              className="mt-1 w-full rounded-xl border border-[#2f3437]/15 bg-white px-3 py-2 text-sm font-bold text-neutral-900 outline-none focus:border-violet-500 dark:border-white/15 dark:bg-neutral-800 dark:text-white tabular-nums"
            />
          </div>

          <div className="sm:col-span-2 lg:col-span-4">
            <label
              htmlFor="admin-expires-at"
              className="text-xs font-semibold text-[#1e2326] dark:text-neutral-200"
            >
              {t.adminExpiresAtLabel}
            </label>
            <input
              id="admin-expires-at"
              type="datetime-local"
              value={expiresAtInput}
              onChange={(e) => setExpiresAtInput(e.target.value)}
              className="mt-1 w-full rounded-xl border border-[#2f3437]/15 bg-white px-3 py-2 text-sm text-neutral-900 outline-none focus:border-violet-500 dark:border-white/15 dark:bg-neutral-800 dark:text-white"
            />
          </div>

          <div className="flex items-end sm:col-span-2">
            <button
              id="admin-create-code-btn"
              type="submit"
              disabled={isCreatingCode || !newCode.trim()}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 to-fuchsia-600 px-4 py-2.5 text-sm font-bold text-white shadow-md transition hover:from-violet-700 hover:to-fuchsia-700 disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer"
            >
              {isCreatingCode ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>{t.adminCreatingCode}</span>
                </>
              ) : (
                <>
                  <Plus className="h-4 w-4" />
                  <span>{t.adminCreateCodeBtn}</span>
                </>
              )}
            </button>
          </div>
        </form>

        {/* All Redeem Codes List */}
        <div className="mt-5">
          <h3 className="text-xs font-bold uppercase tracking-wide text-[#52565c] dark:text-neutral-400">
            {t.adminCodesListTitle} ({codes.length})
          </h3>

          {isLoadingCodes ? (
            <div className="flex items-center justify-center gap-2 py-8 text-xs text-[#52565c] dark:text-neutral-400">
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>{t.loadingWorkspace}</span>
            </div>
          ) : codes.length === 0 ? (
            <p className="mt-3 rounded-xl border border-dashed border-[#2f3437]/15 px-4 py-8 text-center text-xs text-[#52565c] dark:border-white/15 dark:text-neutral-400">
              {t.adminNoCodesYet}
            </p>
          ) : (
            <div id="admin-codes-list" className="mt-3 space-y-2.5">
              {codes.map((item) => {
                const isExpired = Boolean(
                  item.expires_at && Date.parse(item.expires_at) <= renderNowMs,
                )
                const isFull = item.used_count >= item.max_uses
                const statusLabel = isExpired
                  ? t.adminCodeStatusExpired
                  : isFull
                    ? t.adminCodeStatusFull
                    : t.adminCodeStatusActive
                const statusClass = isExpired
                  ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                  : isFull
                    ? 'bg-amber-500/15 text-amber-800 dark:text-amber-300'
                    : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'

                return (
                  <div
                    key={item.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#2f3437]/10 bg-white/70 px-4 py-3 dark:border-white/10 dark:bg-white/[0.04]"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-sm font-bold tracking-wider text-[#1e2326] dark:text-neutral-100">
                          {item.code}
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${statusClass}`}
                        >
                          {statusLabel}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-3 text-xs text-[#4b5258] dark:text-neutral-300 tabular-nums">
                        {item.reward_credits > 0 && (
                          <span className="font-semibold text-amber-800 dark:text-amber-300">
                            🪙 +{item.reward_credits.toLocaleString()}
                          </span>
                        )}
                        {item.reward_gems > 0 && (
                          <span className="font-semibold text-cyan-700 dark:text-cyan-300">
                            💎 +{item.reward_gems.toLocaleString()}
                          </span>
                        )}
                        {(item.reward_emeralds ?? 0) > 0 && (
                          <span className="font-semibold text-emerald-700 dark:text-emerald-300">
                            ❇️ +{(item.reward_emeralds ?? 0).toLocaleString()}
                          </span>
                        )}
                        <span>
                          {item.used_count} / {item.max_uses}
                        </span>
                        <span className="text-[11px] opacity-80">
                          {item.expires_at
                            ? new Date(item.expires_at).toLocaleString(
                                lang === 'en' ? 'en-US' : 'th-TH',
                              )
                            : t.adminNoExpiry}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => void handleCopyCode(item.code)}
                        aria-label={`Copy ${item.code}`}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-[#2f3437]/12 bg-white/80 text-[#2f3437] transition hover:bg-white dark:border-white/12 dark:bg-white/10 dark:text-neutral-200 dark:hover:bg-white/15 cursor-pointer"
                      >
                        <Copy className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={deletingCodeId === item.id}
                        onClick={() => void handleDeleteCode(item)}
                        aria-label={`Delete ${item.code}`}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-rose-300/70 bg-rose-50/80 text-rose-700 transition hover:bg-rose-100 disabled:opacity-45 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300 cursor-pointer"
                      >
                        {deletingCodeId === item.id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Trash2 className="h-3.5 w-3.5" />
                        )}
                      </button>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </div>
    </section>
  )
}
