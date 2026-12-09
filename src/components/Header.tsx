import {
  BookOpen,
  ChevronDown,
  Download,
  Eye,
  LogOut,
  Pencil,
  User as UserIcon,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { formatThaiFullDate } from '../lib/date'
import { isSupabaseConfigured } from '../lib/supabase'
import type { SurfaceMode, UserProfile } from '../types'

interface HeaderProps {
  profile: UserProfile
  surfaceMode: SurfaceMode
  canInstallPwa: boolean
  onInstallPwa: () => void
  onToggleSurfaceMode: () => void
  onOpenProfileModal: () => void
  onSignOut: () => void
}

export function Header({
  profile,
  surfaceMode,
  canInstallPwa,
  onInstallPwa,
  onToggleSurfaceMode,
  onOpenProfileModal,
  onSignOut,
}: HeaderProps) {
  const [menuOpen, setMenuOpen] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)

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

  const initial = (profile.display_name || profile.email || 'ผ').trim().charAt(0).toUpperCase()

  return (
    <header className="glass-header sticky top-0 z-30 safe-top">
      <div className="mx-auto flex h-14 max-w-5xl items-center justify-between gap-3 px-4 sm:px-6">
        {/* Left: Minimalist Notion-style Workspace Brand */}
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#2e483b] text-[#faf8f5]">
            <BookOpen className="h-4 w-4 stroke-[2]" />
          </div>
          <div className="flex min-w-0 items-baseline gap-2.5">
            <span className="truncate text-sm font-semibold tracking-tight text-[#2f3437] sm:text-base">
              Study Planner
            </span>
            <span className="hidden text-xs text-[#6b6f76] md:inline">
              {formatThaiFullDate()}
            </span>
          </div>
        </div>

        {/* Right: Streak Pill, Optional PWA Install, Account Menu */}
        <div className="flex items-center gap-2">
          {/* Login Streak Badge */}
          <button
            id="header-streak-badge"
            type="button"
            onClick={onOpenProfileModal}
            title={`เข้าใช้งานต่อเนื่อง ${profile.streak_count} วันติด • สถิติสูงสุด ${profile.longest_streak} วัน`}
            className="flex items-center gap-1 rounded-full border border-amber-200/90 bg-amber-50/90 px-3 py-1 text-xs font-semibold text-amber-800 shadow-2xs transition hover:bg-amber-100/90 sm:text-sm cursor-pointer tabular-nums"
          >
            <span aria-hidden="true">🔥</span>
            <span>{profile.streak_count} วันติด</span>
          </button>

          {/* Android / Chrome PWA Install Button (shown when installable) */}
          {canInstallPwa && (
            <button
              id="header-install-pwa-btn"
              type="button"
              onClick={onInstallPwa}
              className="hidden items-center gap-1.5 rounded-full border border-[#2e483b]/20 bg-[#eef3f0] px-3 py-1 text-xs font-medium text-[#2e483b] transition hover:bg-[#e1ebe5] sm:flex cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              <span>ติดตั้งแอป</span>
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
              className="flex items-center gap-2 rounded-full border border-[#2f3437]/10 bg-white/80 py-1 pl-1.5 pr-2.5 text-sm text-[#2f3437] transition hover:bg-white cursor-pointer"
            >
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#2e483b]/12 text-xs font-semibold text-[#2e483b]">
                {initial}
              </span>
              <span className="hidden max-w-[120px] truncate text-xs font-medium sm:inline">
                {profile.display_name}
              </span>
              <ChevronDown
                className={`h-3.5 w-3.5 text-[#6b6f76] transition-transform ${
                  menuOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            {menuOpen && (
              <div
                role="menu"
                className="animate-modal-in absolute right-0 mt-2 w-64 origin-top-right rounded-2xl border border-[#2f3437]/10 bg-white/96 p-2 shadow-xl backdrop-blur-xl"
              >
                {/* User Summary */}
                <div className="rounded-xl bg-[#f7f6f3] px-3 py-2.5">
                  <div className="flex items-center gap-2">
                    <UserIcon className="h-4 w-4 text-[#6b6f76] shrink-0" />
                    <p className="truncate text-sm font-semibold text-[#2f3437]">
                      {profile.display_name}
                    </p>
                  </div>
                  <p className="mt-0.5 truncate pl-6 text-xs text-[#6b6f76]">
                    {profile.email}
                  </p>
                  <div className="mt-2 flex items-center justify-between border-t border-[#2f3437]/8 pt-2 text-xs">
                    <span className="text-[#6b6f76]">สถิติต่อเนื่อง</span>
                    <span className="font-semibold text-amber-800 tabular-nums">
                      🔥 {profile.streak_count} วันติด (สูงสุด {profile.longest_streak})
                    </span>
                  </div>
                </div>

                {/* Actions */}
                <div className="mt-1.5 space-y-0.5">
                  <button
                    id="menu-edit-profile-btn"
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false)
                      onOpenProfileModal()
                    }}
                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm text-[#2f3437] transition hover:bg-[#2f3437]/[0.05] cursor-pointer"
                  >
                    <Pencil className="h-4 w-4 text-[#6b6f76]" />
                    <span>แก้ไขชื่อแสดงผล</span>
                  </button>

                  <button
                    id="menu-toggle-surface-btn"
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      onToggleSurfaceMode()
                      setMenuOpen(false)
                    }}
                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm text-[#2f3437] transition hover:bg-[#2f3437]/[0.05] cursor-pointer"
                  >
                    <Eye className="h-4 w-4 text-[#6b6f76]" />
                    <span>
                      {surfaceMode === 'glass'
                        ? 'พื้นผิวสีขาวสะอาด (Notion)'
                        : 'พื้นผิวโปร่งแสง (Glass)'}
                    </span>
                  </button>

                  {canInstallPwa && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false)
                        onInstallPwa()
                      }}
                      className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm text-[#2e483b] transition hover:bg-[#eef3f0] sm:hidden cursor-pointer"
                    >
                      <Download className="h-4 w-4" />
                      <span>ติดตั้งแอปลงหน้าจอหลัก</span>
                    </button>
                  )}

                  <div className="my-1 border-t border-[#2f3437]/8" />

                  <div className="px-3 py-1 text-[11px] text-[#8b8e93]">
                    สถานะฐานข้อมูล:{' '}
                    <span
                      className={
                        isSupabaseConfigured
                          ? 'font-medium text-emerald-700'
                          : 'font-medium text-amber-700'
                      }
                    >
                      {isSupabaseConfigured ? 'เชื่อมต่อ Supabase แล้ว' : 'โหมดทดลองบนเครื่อง'}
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
                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm text-red-600 transition hover:bg-red-50 cursor-pointer"
                  >
                    <LogOut className="h-4 w-4" />
                    <span>ออกจากระบบ</span>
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
