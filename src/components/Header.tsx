import {
  BellRing,
  BookOpen,
  ChevronDown,
  Crown,
  Download,
  Eye,
  Gamepad2,
  HelpCircle,
  Languages,
  LogOut,
  MessageCircle,
  Moon,
  Pencil,
  Settings2,
  ShieldCheck,
  Sun,
  Target,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { usePreferences } from '../context/preferencesStore'
import { getEffectiveMembershipTier } from '../lib/membership'
import type { WebPushStatus } from '../lib/pushService'
import { isSupabaseConfigured } from '../lib/supabase'
import type {
  AppSection,
  ProfileModalTab,
  SurfaceMode,
  UserProfile,
} from '../types'
import { DisplaySettingsPopover } from './DisplaySettingsPopover'
import { UserAvatar } from './UserAvatar'

interface HeaderProps {
  profile: UserProfile
  activeSection: AppSection
  surfaceMode: SurfaceMode
  canInstallPwa: boolean
  socialBadgeCount: number
  hasClaimableQuest: boolean
  webPushStatus: WebPushStatus
  onSelectSection: (section: AppSection) => void
  onEnableWebPush: () => void
  onOpenFriendsDrawer: () => void
  onOpenOnboardingTour: () => void
  onInstallPwa: () => void
  onToggleSurfaceMode: () => void
  onOpenProfileModal: (tab?: ProfileModalTab) => void
  onOpenAdvancedSettings: () => void
  onSignOut: () => void
}

export function Header({
  profile,
  activeSection,
  surfaceMode,
  canInstallPwa,
  socialBadgeCount,
  hasClaimableQuest,
  webPushStatus,
  onSelectSection,
  onEnableWebPush,
  onOpenFriendsDrawer,
  onOpenOnboardingTour,
  onInstallPwa,
  onToggleSurfaceMode,
  onOpenProfileModal,
  onOpenAdvancedSettings,
  onSignOut,
}: HeaderProps) {
  const { isDark, toggleTheme, lang, toggleLang, t } = usePreferences()
  const [menuOpen, setMenuOpen] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)
  const activeTier = getEffectiveMembershipTier(profile)

  useEffect(() => {
    const handleOutsideClick = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setMenuOpen(false)
      }
    }
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuOpen(false)
    }
    document.addEventListener('mousedown', handleOutsideClick)
    document.addEventListener('keydown', handleEscape)
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick)
      document.removeEventListener('keydown', handleEscape)
    }
  }, [])

  return (
    <header className="glass-header sticky top-0 z-30 safe-top">
      <div className="mx-auto flex h-14 max-w-5xl items-center justify-between gap-1.5 px-2.5 sm:gap-2 sm:px-6">
        {/* Left: Minimalist Notion-style Workspace Brand (click to return to Study Planner) */}
        <button
          id="header-brand-planner-btn"
          type="button"
          onClick={() => onSelectSection('planner')}
          title={t.studyPlannerNavLabel}
          className="flex min-w-0 shrink-0 items-center gap-1.5 rounded-xl py-1 pr-1 text-left transition hover:opacity-85 sm:gap-2 cursor-pointer"
        >
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#2e483b] text-[#faf8f5] dark:bg-[#3f6f58] sm:h-8 sm:w-8">
            <BookOpen className="h-4 w-4 stroke-[2]" />
          </div>
          <span className="hidden whitespace-nowrap text-[13px] font-semibold tracking-tight text-[#2f3437] dark:text-[#eceeed] min-[520px]:inline sm:text-base">
            {t.appName}
          </span>
        </button>

        {/* Right: Mini Game, Friends & Chat, Streak Pill, Display Settings, Help Tour (?), Language, Dark Mode, PWA Install, Profile Menu */}
        <div className="flex shrink-0 items-center gap-1 sm:gap-2">
          {/* Mini Game Navigation Tab */}
          <button
            id="header-minigame-btn"
            type="button"
            aria-pressed={activeSection === 'minigame'}
            onClick={() =>
              onSelectSection(activeSection === 'minigame' ? 'planner' : 'minigame')
            }
            title={t.miniGameNavLabel}
            aria-label={t.miniGameNavLabel}
            className={`inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-2 text-xs font-semibold transition sm:px-3 cursor-pointer ${
              activeSection === 'minigame'
                ? 'border-[#2e483b] bg-[#2e483b] text-white shadow-xs dark:border-[#4d9a76] dark:bg-[#3f765b] dark:text-white'
                : 'border-amber-300/80 bg-amber-50/90 text-amber-900 hover:bg-amber-100/95 dark:border-amber-400/30 dark:bg-amber-500/15 dark:text-amber-200 dark:hover:bg-amber-500/25'
            }`}
          >
            <Gamepad2 className="h-3.5 w-3.5 shrink-0" />
            <span className="hidden sm:inline">{t.miniGameNavLabel}</span>
          </button>

          {/* Admin Panel Button (strictly visible only for is_admin = true) */}
          {profile.is_admin && (
            <button
              id="header-admin-btn"
              type="button"
              aria-pressed={activeSection === 'admin'}
              onClick={() =>
                onSelectSection(activeSection === 'admin' ? 'planner' : 'admin')
              }
              title={t.adminTitle}
              aria-label={t.adminTitle}
              className={`inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-2 text-xs font-semibold transition sm:px-3 cursor-pointer ${
                activeSection === 'admin'
                  ? 'border-indigo-600 bg-indigo-600 text-white shadow-xs dark:border-indigo-400 dark:bg-indigo-500 dark:text-white'
                  : 'border-indigo-300/80 bg-indigo-50/90 text-indigo-800 hover:bg-indigo-100/95 dark:border-indigo-400/35 dark:bg-indigo-500/15 dark:text-indigo-200 dark:hover:bg-indigo-500/25'
              }`}
            >
              <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
              <span className="hidden sm:inline">{t.adminNavLabel}</span>
            </button>
          )}

          {/* Friends & LINE-style Chat Button with Red Unread Badge */}
          <button
            id="header-friends-btn"
            type="button"
            onClick={onOpenFriendsDrawer}
            title={t.friendsNavLabel}
            aria-label={t.friendsNavLabel}
            className="relative inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-[#2e483b]/18 bg-[#eef3f0]/95 px-2 text-xs font-medium text-[#2e483b] transition hover:bg-[#e1ebe5] dark:border-[#4d9a76]/30 dark:bg-[#4d9a76]/15 dark:text-[#86d1ab] dark:hover:bg-[#4d9a76]/25 sm:px-3 cursor-pointer"
          >
            <MessageCircle className="h-3.5 w-3.5 shrink-0" />
            <span className="hidden sm:inline">{t.friendsNavLabel}</span>
            {socialBadgeCount > 0 && (
              <span
                id="header-friends-badge"
                className="flex h-4 min-w-4 items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-bold text-white shadow-xs tabular-nums"
              >
                {socialBadgeCount > 99 ? '99+' : socialBadgeCount}
              </span>
            )}
          </button>

          {/* Login Streak Badge (opens Profile/Quests/Membership modal) */}
          <button
            id="header-streak-badge"
            type="button"
            onClick={() => onOpenProfileModal('profile')}
            title={t.streakTitle(profile.streak_count, profile.longest_streak)}
            className="flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-amber-200/90 bg-amber-50/90 px-1.5 py-1 text-[11px] font-semibold text-amber-800 shadow-2xs transition hover:bg-amber-100/90 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300 dark:hover:bg-amber-500/25 sm:px-3 sm:text-sm cursor-pointer tabular-nums"
          >
            <span aria-hidden="true">🔥</span>
            <span>
              {profile.streak_count} {t.streakDaysSuffix}
            </span>
          </button>

          {/* Display Settings Popover (Background Modes, Ambient Videos, Brightness & Opacity Sliders) */}
          <DisplaySettingsPopover
            variant="header"
            buttonId="header-display-settings-btn"
          />

          {/* Quick-Start Onboarding Tour (?) Reopen Button */}
          <button
            id="header-help-tour-btn"
            type="button"
            onClick={onOpenOnboardingTour}
            title={t.helpTourBtnTitle}
            aria-label={t.helpTourBtnTitle}
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[#2f3437]/12 bg-white/85 text-[#2f3437] transition hover:bg-white dark:border-white/12 dark:bg-white/[0.07] dark:text-[#eceeed] dark:hover:bg-white/[0.13] cursor-pointer"
          >
            <HelpCircle className="h-4 w-4 text-[#52565c] dark:text-[#b4bab7]" />
          </button>

          {/* Language Toggle (TH / EN) */}
          <button
            id="header-lang-toggle"
            type="button"
            onClick={toggleLang}
            title={t.switchLanguage}
            aria-label={t.switchLanguage}
            className="inline-flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-[#2f3437]/12 bg-white/85 px-2 text-xs font-semibold text-[#2f3437] transition hover:bg-white dark:border-white/12 dark:bg-white/[0.07] dark:text-[#eceeed] dark:hover:bg-white/[0.13] sm:px-2.5 cursor-pointer"
          >
            <Languages className="h-3.5 w-3.5 text-[#6b6f76] dark:text-[#a4aaa7] hidden md:block" />
            <span>{lang === 'th' ? 'TH' : 'EN'}</span>
          </button>

          {/* Dark Mode / Light Mode Toggle */}
          <button
            id="header-theme-toggle"
            type="button"
            onClick={toggleTheme}
            title={isDark ? t.switchToLight : t.switchToDark}
            aria-label={isDark ? t.switchToLight : t.switchToDark}
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[#2f3437]/12 bg-white/85 text-[#2f3437] transition hover:bg-white dark:border-white/12 dark:bg-white/[0.07] dark:text-amber-300 dark:hover:bg-white/[0.13] cursor-pointer"
          >
            {isDark ? (
              <Sun className="h-4 w-4" />
            ) : (
              <Moon className="h-4 w-4 text-[#52565c]" />
            )}
          </button>

          {/* Android / Chrome PWA Install Button (shown when installable) */}
          {canInstallPwa && (
            <button
              id="header-install-pwa-btn"
              type="button"
              onClick={onInstallPwa}
              className="hidden items-center gap-1.5 rounded-full border border-[#2e483b]/20 bg-[#eef3f0] px-3 py-1 text-xs font-medium text-[#2e483b] transition hover:bg-[#e1ebe5] dark:border-[#4d9a76]/30 dark:bg-[#4d9a76]/15 dark:text-[#86d1ab] sm:flex cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              <span>{t.installApp}</span>
            </button>
          )}

          {/* Profile Menu */}
          <div className="relative" ref={menuRef}>
            <button
              id="header-user-menu-btn"
              type="button"
              aria-expanded={menuOpen}
              aria-haspopup="menu"
              onClick={() => setMenuOpen((prev) => !prev)}
              className="relative flex items-center gap-1.5 rounded-full border border-[#2f3437]/12 bg-white/85 py-1 pl-1 pr-2 text-sm text-[#2f3437] transition hover:bg-white dark:border-white/12 dark:bg-white/[0.07] dark:text-[#eceeed] dark:hover:bg-white/[0.13] cursor-pointer"
            >
              <UserAvatar
                name={profile.display_name || profile.email}
                avatarUrl={profile.avatar_url}
                sizeClass="h-6 w-6"
                textClass="text-xs"
              />
              {activeTier !== 'free' && (
                <span
                  id="header-membership-pill"
                  className={`inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                    activeTier === 'pro'
                      ? 'bg-gradient-to-r from-amber-500 to-rose-500 text-white'
                      : 'bg-gradient-to-r from-sky-500 to-indigo-600 text-white'
                  }`}
                >
                  <Crown className="h-2.5 w-2.5" />
                  <span>{activeTier === 'pro' ? 'Pro' : 'Plus'}</span>
                </span>
              )}
              <span className="hidden max-w-[110px] truncate text-xs font-medium md:inline">
                {profile.display_name}
              </span>
              {hasClaimableQuest && (
                <span
                  title={t.menuQuestsBtn}
                  className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse"
                />
              )}
              <ChevronDown
                className={`h-3.5 w-3.5 text-[#6b6f76] dark:text-[#a4aaa7] transition-transform ${
                  menuOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            {menuOpen && (
              <div
                role="menu"
                className="animate-modal-in absolute right-0 mt-2 w-68 origin-top-right rounded-2xl border border-[#2f3437]/10 bg-white/96 p-2 shadow-xl backdrop-blur-xl dark:border-white/12 dark:bg-[#1a1f1e]/98"
              >
                {/* User Summary */}
                <div className="rounded-xl bg-[#f7f6f3] px-3 py-2.5 dark:bg-white/[0.05]">
                  <div className="flex items-center gap-2.5">
                    <UserAvatar
                      name={profile.display_name || profile.email}
                      avatarUrl={profile.avatar_url}
                      sizeClass="h-9 w-9"
                      textClass="text-sm"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <p className="truncate text-sm font-semibold text-[#2f3437] dark:text-[#eceeed]">
                          {profile.display_name}
                        </p>
                        {activeTier !== 'free' && (
                          <span
                            className={`shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                              activeTier === 'pro'
                                ? 'bg-amber-500/20 text-amber-800 dark:text-amber-300'
                                : 'bg-sky-500/20 text-sky-800 dark:text-sky-300'
                            }`}
                          >
                            {activeTier === 'pro' ? '👑 Pro' : '👑 Plus'}
                          </span>
                        )}
                      </div>
                      <p className="truncate text-xs text-[#6b6f76] dark:text-[#989f9c]">
                        {profile.email}
                      </p>
                    </div>
                  </div>
                  <div className="mt-2 flex items-center justify-between border-t border-[#2f3437]/8 pt-2 text-xs dark:border-white/10">
                    <span className="text-[#6b6f76] dark:text-[#a4aaa7]">
                      Friend ID
                    </span>
                    <span className="font-mono font-semibold text-[#2e483b] dark:text-[#7ccba4]">
                      {profile.friend_code}
                    </span>
                  </div>
                  <div className="mt-1.5 flex items-center justify-between text-xs">
                    <span className="text-[#6b6f76] dark:text-[#a4aaa7]">
                      {t.menuStreakLabel}
                    </span>
                    <span className="font-semibold text-amber-800 dark:text-amber-300 tabular-nums">
                      🔥 {profile.streak_count} ({t.menuLongestPrefix}{' '}
                      {profile.longest_streak})
                    </span>
                  </div>
                  <div className="mt-1.5 flex items-center justify-between text-xs">
                    <span className="text-[#6b6f76] dark:text-[#a4aaa7]">
                      {t.menuCreditsLabel}
                    </span>
                    <span className="font-semibold text-amber-800 dark:text-amber-300 tabular-nums">
                      🪙 {profile.credits.toLocaleString()} {t.creditsUnit}
                    </span>
                  </div>
                  <div className="mt-1.5 flex items-center justify-between text-xs">
                    <span className="text-[#6b6f76] dark:text-[#a4aaa7]">
                      {t.menuGemsLabel}
                    </span>
                    <span
                      id="menu-gems-value"
                      className="font-semibold text-cyan-800 dark:text-cyan-300 tabular-nums"
                    >
                      💎 {(profile.gems ?? 0).toLocaleString()} {t.gemsUnit}
                    </span>
                  </div>
                  <div className="mt-1.5 flex items-center justify-between text-xs">
                    <span className="text-[#6b6f76] dark:text-[#a4aaa7]">
                      {t.menuEmeraldsLabel}
                    </span>
                    <span
                      id="menu-emeralds-value"
                      className="font-semibold text-emerald-800 dark:text-emerald-300 tabular-nums"
                    >
                      ❇️ {(profile.emeralds ?? 0).toLocaleString()} {t.emeraldsUnit}
                    </span>
                  </div>
                </div>

                {/* Actions */}
                <div className="mt-1.5 space-y-0.5">
                  <button
                    id="menu-membership-btn"
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false)
                      onOpenProfileModal('membership')
                    }}
                    className="flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-sm font-semibold text-amber-800 transition hover:bg-amber-50 dark:text-amber-300 dark:hover:bg-amber-500/15 cursor-pointer"
                  >
                    <span className="flex items-center gap-2.5">
                      <Crown className="h-4 w-4 text-amber-500" />
                      <span>{t.menuMembershipBtn}</span>
                    </span>
                    {activeTier !== 'free' && (
                      <span className="rounded-full bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-bold">
                        {activeTier === 'pro' ? 'Pro' : 'Plus'}
                      </span>
                    )}
                  </button>

                  <button
                    id="menu-quests-btn"
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false)
                      onOpenProfileModal('quests')
                    }}
                    className="flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-sm font-semibold text-emerald-800 transition hover:bg-emerald-50 dark:text-emerald-300 dark:hover:bg-emerald-500/15 cursor-pointer"
                  >
                    <span className="flex items-center gap-2.5">
                      <Target className="h-4 w-4 text-emerald-500" />
                      <span>{t.menuQuestsBtn}</span>
                    </span>
                    {hasClaimableQuest && (
                      <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
                    )}
                  </button>

                  {profile.is_admin && (
                    <button
                      id="menu-admin-btn"
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false)
                        onSelectSection('admin')
                      }}
                      className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm font-semibold text-indigo-700 transition hover:bg-indigo-50 dark:text-indigo-300 dark:hover:bg-indigo-500/15 cursor-pointer"
                    >
                      <ShieldCheck className="h-4 w-4 text-indigo-600 dark:text-indigo-300" />
                      <span>{t.adminTitle}</span>
                    </button>
                  )}

                  <button
                    id="menu-edit-profile-btn"
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false)
                      onOpenProfileModal('profile')
                    }}
                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm text-[#2f3437] transition hover:bg-[#2f3437]/[0.05] dark:text-[#eceeed] dark:hover:bg-white/[0.07] cursor-pointer"
                  >
                    <Pencil className="h-4 w-4 text-[#6b6f76] dark:text-[#a4aaa7]" />
                    <span>{t.menuEditProfile}</span>
                  </button>

                  <button
                    id="menu-advanced-settings-btn"
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false)
                      onOpenAdvancedSettings()
                    }}
                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm text-[#2f3437] transition hover:bg-[#2f3437]/[0.05] dark:text-[#eceeed] dark:hover:bg-white/[0.07] cursor-pointer"
                  >
                    <Settings2 className="h-4 w-4 text-[#6b6f76] dark:text-[#a4aaa7]" />
                    <span>{t.menuAdvancedSettings}</span>
                  </button>

                  <button
                    id="menu-toggle-surface-btn"
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      onToggleSurfaceMode()
                      setMenuOpen(false)
                    }}
                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm text-[#2f3437] transition hover:bg-[#2f3437]/[0.05] dark:text-[#eceeed] dark:hover:bg-white/[0.07] cursor-pointer"
                  >
                    <Eye className="h-4 w-4 text-[#6b6f76] dark:text-[#a4aaa7]" />
                    <span>
                      {surfaceMode === 'glass'
                        ? t.menuSwitchSolid
                        : t.menuSwitchGlass}
                    </span>
                  </button>

                  <button
                    id="menu-enable-push-btn"
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false)
                      onEnableWebPush()
                    }}
                    className="flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-sm text-[#2f3437] transition hover:bg-[#2f3437]/[0.05] dark:text-[#eceeed] dark:hover:bg-white/[0.07] cursor-pointer"
                  >
                    <span className="flex items-center gap-2.5">
                      <BellRing className="h-4 w-4 text-[#6b6f76] dark:text-[#a4aaa7]" />
                      <span>
                        {webPushStatus === 'subscribed'
                          ? t.pushActiveLabel
                          : t.enablePushBtn}
                      </span>
                    </span>
                    {webPushStatus === 'subscribed' && (
                      <span className="h-2 w-2 rounded-full bg-emerald-500" />
                    )}
                  </button>

                  {canInstallPwa && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false)
                        onInstallPwa()
                      }}
                      className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm text-[#2e483b] transition hover:bg-[#eef3f0] dark:text-[#86d1ab] dark:hover:bg-[#4d9a76]/15 sm:hidden cursor-pointer"
                    >
                      <Download className="h-4 w-4" />
                      <span>{t.installAppFull}</span>
                    </button>
                  )}

                  <div className="my-1 border-t border-[#2f3437]/8 dark:border-white/10" />

                  <div className="px-3 py-1 text-[11px] text-[#8b8e93] dark:text-[#888f8c]">
                    {t.menuDbStatus}{' '}
                    <span
                      className={
                        isSupabaseConfigured
                          ? 'font-medium text-emerald-700 dark:text-emerald-400'
                          : 'font-medium text-amber-700 dark:text-amber-300'
                      }
                    >
                      {isSupabaseConfigured ? t.menuDbConnected : t.menuDbPreview}
                    </span>
                  </div>

                  <button
                    id="menu-signout-btn"
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false)
                      onSignOut()
                    }}
                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm text-red-600 transition hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-500/12 cursor-pointer"
                  >
                    <LogOut className="h-4 w-4" />
                    <span>{t.menuSignOut}</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </header>
  )
}
