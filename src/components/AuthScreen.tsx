import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  Eye,
  EyeOff,
  Flame,
  Info,
  Languages,
  Loader2,
  Lock,
  Mail,
  Moon,
  Sparkles,
  Sun,
  User,
} from 'lucide-react'
import { type FormEvent, useState } from 'react'
import { usePreferences } from '../context/preferencesStore'
import {
  enterPreviewDemoAccount,
  signInWithEmail,
  signInWithGoogle,
  signUpWithEmail,
} from '../lib/dataService'
import { formatFullDate } from '../lib/date'
import { isSupabaseConfigured } from '../lib/supabase'
import type { UserProfile } from '../types'
import { DisplaySettingsPopover } from './DisplaySettingsPopover'
import { SecurityPrivacyBadge } from './SecurityPrivacyBadge'

interface AuthScreenProps {
  onAuthenticated: (profile: UserProfile, streakNotice?: string | null) => void
}

function GoogleLogoIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="h-4 w-4 shrink-0"
    >
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
      />
      <path
        fill="#FBBC05"
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
      />
    </svg>
  )
}

export function AuthScreen({ onAuthenticated }: AuthScreenProps) {
  const { isDark, toggleTheme, lang, toggleLang, t } = usePreferences()
  const [mode, setMode] = useState<'login' | 'signup'>('login')
  const [displayName, setDisplayName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isGoogleLoading, setIsGoogleLoading] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [infoMessage, setInfoMessage] = useState<string | null>(null)

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    setErrorMessage(null)
    setInfoMessage(null)

    const trimmedEmail = email.trim()
    if (!trimmedEmail) {
      setErrorMessage(t.errEmailRequired)
      return
    }
    if (password.length < 6) {
      setErrorMessage(t.errPasswordShort)
      return
    }
    if (mode === 'signup' && !displayName.trim()) {
      setErrorMessage(t.errDisplayNameRequired)
      return
    }

    setIsSubmitting(true)
    try {
      if (mode === 'signup') {
        const result = await signUpWithEmail(trimmedEmail, password, displayName)
        if (result.needsEmailConfirmation) {
          setInfoMessage(t.infoEmailConfirm)
          setMode('login')
          setPassword('')
        } else if (result.profile) {
          onAuthenticated(result.profile, t.welcomeNewUser)
        }
      } else {
        const result = await signInWithEmail(trimmedEmail, password)
        if (result.profile) {
          onAuthenticated(result.profile, result.streakNotice)
        }
      }
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : lang === 'en'
            ? 'Something went wrong. Please try again.'
            : 'เกิดข้อผิดพลาด กรุณาลองใหม่',
      )
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleGoogleSignIn = async () => {
    setErrorMessage(null)
    setInfoMessage(null)
    setIsGoogleLoading(true)
    try {
      await signInWithGoogle()
    } catch (err) {
      if (
        err instanceof Error &&
        err.message === 'GOOGLE_OAUTH_REQUIRES_SUPABASE'
      ) {
        setInfoMessage(t.googlePreviewNotConfigured)
      } else {
        setErrorMessage(
          err instanceof Error
            ? err.message
            : lang === 'en'
              ? 'Unable to start Google Sign-In'
              : 'ไม่สามารถเข้าสู่ระบบด้วย Google ได้',
        )
      }
    } finally {
      setIsGoogleLoading(false)
    }
  }

  const handleDemoPreview = async () => {
    setErrorMessage(null)
    setIsSubmitting(true)
    try {
      const result = await enterPreviewDemoAccount()
      if (result.profile) {
        onAuthenticated(result.profile, t.enteredDemoNotice)
      }
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'ไม่สามารถเปิดโหมดทดลองได้',
      )
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <main className="relative flex min-h-dvh flex-col items-center justify-center px-4 py-14 safe-top safe-bottom">
      {/* Top-right Display Settings, Language & Dark Mode Controls */}
      <div className="fixed right-4 top-4 z-30 flex items-center gap-2 safe-top">
        <DisplaySettingsPopover
          variant="floating"
          buttonId="auth-display-settings-btn"
        />

        <button
          id="auth-lang-toggle"
          type="button"
          onClick={toggleLang}
          title={t.switchLanguage}
          aria-label={t.switchLanguage}
          className="inline-flex h-9 items-center gap-1.5 rounded-full border border-white/25 bg-black/35 px-3 text-xs font-semibold text-white backdrop-blur-md transition hover:bg-black/50 cursor-pointer"
        >
          <Languages className="h-3.5 w-3.5" />
          <span>{lang === 'th' ? 'TH' : 'EN'}</span>
        </button>

        <button
          id="auth-theme-toggle"
          type="button"
          onClick={toggleTheme}
          title={isDark ? t.switchToLight : t.switchToDark}
          aria-label={isDark ? t.switchToLight : t.switchToDark}
          className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-white/25 bg-black/35 text-white backdrop-blur-md transition hover:bg-black/50 cursor-pointer"
        >
          {isDark ? (
            <Sun className="h-4 w-4 text-amber-300" />
          ) : (
            <Moon className="h-4 w-4" />
          )}
        </button>
      </div>

      <div className="w-full max-w-[430px] animate-fade-up">
        <div className="glass-panel rounded-2xl p-6 sm:p-8">
          {/* Minimalist Brand Header */}
          <div className="mb-6 text-center">
            <div className="mx-auto mb-3.5 flex h-12 w-12 items-center justify-center rounded-xl bg-[#2e483b] text-[#faf8f5] shadow-sm dark:bg-[#3f6f58]">
              <BookOpen className="h-6 w-6 stroke-[1.9]" />
            </div>
            <h1 className="text-2xl font-semibold tracking-tight text-[#2f3437] dark:text-[#eceeed]">
              {t.appName}
            </h1>
            <p className="mt-1 text-sm text-[#6b6f76] dark:text-[#a4aaa7]">
              {t.authTagline}
            </p>
            <p className="mt-2 text-xs text-[#8b8e93] dark:text-[#868c89]">
              {formatFullDate(lang)}
            </p>
          </div>

          {/* Mode Tabs */}
          <div
            role="tablist"
            aria-label={t.tabLogin}
            className="mb-5 grid grid-cols-2 rounded-xl bg-[#2f3437]/[0.05] p-1 dark:bg-white/[0.06]"
          >
            <button
              id="auth-tab-login"
              type="button"
              role="tab"
              aria-selected={mode === 'login'}
              onClick={() => {
                setMode('login')
                setErrorMessage(null)
                setInfoMessage(null)
              }}
              className={`rounded-lg py-2 text-sm font-medium transition cursor-pointer ${
                mode === 'login'
                  ? 'bg-white text-[#2f3437] shadow-xs dark:bg-[#2a312e] dark:text-[#eceeed]'
                  : 'text-[#6b6f76] hover:text-[#2f3437] dark:text-[#a4aaa7] dark:hover:text-white'
              }`}
            >
              {t.tabLogin}
            </button>
            <button
              id="auth-tab-signup"
              type="button"
              role="tab"
              aria-selected={mode === 'signup'}
              onClick={() => {
                setMode('signup')
                setErrorMessage(null)
                setInfoMessage(null)
              }}
              className={`rounded-lg py-2 text-sm font-medium transition cursor-pointer ${
                mode === 'signup'
                  ? 'bg-white text-[#2f3437] shadow-xs dark:bg-[#2a312e] dark:text-[#eceeed]'
                  : 'text-[#6b6f76] hover:text-[#2f3437] dark:text-[#a4aaa7] dark:hover:text-white'
              }`}
            >
              {t.tabSignup}
            </button>
          </div>

          {/* Alerts */}
          {errorMessage && (
            <div
              role="alert"
              className="mb-4 flex items-start gap-2.5 rounded-xl border border-red-200/80 bg-red-50/90 px-3.5 py-2.5 text-sm text-red-700 dark:border-red-500/30 dark:bg-red-500/15 dark:text-red-300"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}

          {infoMessage && (
            <div
              role="status"
              className="mb-4 flex items-start gap-2.5 rounded-xl border border-emerald-200/80 bg-emerald-50/90 px-3.5 py-2.5 text-sm text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-200"
            >
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{infoMessage}</span>
            </div>
          )}

          {/* Auth Form */}
          <form onSubmit={handleSubmit} className="space-y-3.5" noValidate>
            {mode === 'signup' && (
              <div>
                <label
                  htmlFor="auth-display-name"
                  className="mb-1.5 block text-xs font-medium text-[#52565c] dark:text-[#b6bcba]"
                >
                  {t.displayNameLabel}
                </label>
                <div className="relative">
                  <User className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8b8e93]" />
                  <input
                    id="auth-display-name"
                    type="text"
                    autoComplete="name"
                    placeholder={t.displayNamePlaceholder}
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    className="w-full rounded-xl border border-[#2f3437]/12 bg-white/90 py-2.5 pl-10 pr-3.5 text-sm text-[#2f3437] placeholder-[#9b9a97] outline-none transition focus:border-[#2e483b] focus:ring-2 focus:ring-[#2e483b]/15 dark:border-white/12 dark:bg-white/[0.06] dark:text-[#eceeed] dark:placeholder-[#787e7b] dark:focus:border-[#4d9a76]"
                  />
                </div>
              </div>
            )}

            <div>
              <label
                htmlFor="auth-email"
                className="mb-1.5 block text-xs font-medium text-[#52565c] dark:text-[#b6bcba]"
              >
                {t.emailLabel}
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8b8e93]" />
                <input
                  id="auth-email"
                  type="email"
                  autoComplete="email"
                  placeholder={t.emailPlaceholder}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full rounded-xl border border-[#2f3437]/12 bg-white/90 py-2.5 pl-10 pr-3.5 text-sm text-[#2f3437] placeholder-[#9b9a97] outline-none transition focus:border-[#2e483b] focus:ring-2 focus:ring-[#2e483b]/15 dark:border-white/12 dark:bg-white/[0.06] dark:text-[#eceeed] dark:placeholder-[#787e7b] dark:focus:border-[#4d9a76]"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="auth-password"
                className="mb-1.5 block text-xs font-medium text-[#52565c] dark:text-[#b6bcba]"
              >
                {t.passwordLabel}
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8b8e93]" />
                <input
                  id="auth-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete={
                    mode === 'signup' ? 'new-password' : 'current-password'
                  }
                  placeholder={t.passwordPlaceholder}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded-xl border border-[#2f3437]/12 bg-white/90 py-2.5 pl-10 pr-10 text-sm text-[#2f3437] placeholder-[#9b9a97] outline-none transition focus:border-[#2e483b] focus:ring-2 focus:ring-[#2e483b]/15 dark:border-white/12 dark:bg-white/[0.06] dark:text-[#eceeed] dark:placeholder-[#787e7b] dark:focus:border-[#4d9a76]"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? t.hidePassword : t.showPassword}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-[#8b8e93] transition hover:text-[#2f3437] dark:hover:text-white cursor-pointer"
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>

            <button
              id="auth-submit-btn"
              type="submit"
              disabled={isSubmitting || isGoogleLoading}
              className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl bg-[#2e483b] py-2.5 text-sm font-medium text-white shadow-xs transition hover:bg-[#243a2f] disabled:cursor-not-allowed disabled:opacity-60 dark:bg-[#3f765b] dark:hover:bg-[#34644d] cursor-pointer"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>{t.submitting}</span>
                </>
              ) : mode === 'signup' ? (
                <span>{t.signupSubmit}</span>
              ) : (
                <span>{t.loginSubmit}</span>
              )}
            </button>
          </form>

          {/* Divider */}
          <div className="my-4 flex items-center gap-3">
            <div className="h-px flex-1 bg-[#2f3437]/10 dark:bg-white/10" />
            <span className="text-xs text-[#8b8e93] dark:text-[#868c89]">
              {t.orDivider}
            </span>
            <div className="h-px flex-1 bg-[#2f3437]/10 dark:bg-white/10" />
          </div>

          {/* Google OAuth Button (available on BOTH Login & Signup tabs) */}
          <button
            id="auth-google-btn"
            type="button"
            disabled={isSubmitting || isGoogleLoading}
            onClick={handleGoogleSignIn}
            className="flex w-full items-center justify-center gap-2.5 rounded-xl border border-[#2f3437]/15 bg-white py-2.5 text-sm font-medium text-[#2f3437] shadow-2xs transition hover:bg-[#f7f6f3] disabled:cursor-not-allowed disabled:opacity-60 dark:border-white/15 dark:bg-white/[0.07] dark:text-[#eceeed] dark:hover:bg-white/[0.12] cursor-pointer"
          >
            {isGoogleLoading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <GoogleLogoIcon />
            )}
            <span>{t.continueWithGoogle}</span>
          </button>

          {/* Subtle Login Streak Feature Note */}
          <div className="mt-5 flex items-center justify-center gap-1.5 text-xs text-[#6b6f76] dark:text-[#a4aaa7]">
            <Flame className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
            <span>{t.streakFooterNote}</span>
          </div>

          {/* Security & Privacy Guarantee Badge */}
          <SecurityPrivacyBadge variant="auth" />

          {/* Local Preview Mode Notice (only shown if .env still contains placeholders) */}
          {!isSupabaseConfigured && (
            <div className="mt-5 rounded-xl border border-[#2f3437]/10 bg-[#f7f6f3]/90 p-3.5 dark:border-white/10 dark:bg-white/[0.04]">
              <div className="flex items-start gap-2 text-xs text-[#52565c] dark:text-[#a4aaa7]">
                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#2e483b] dark:text-[#68b58f]" />
                <p className="leading-relaxed">
                  {t.previewNoticePrefix}{' '}
                  <code className="rounded bg-black/5 px-1 py-0.5 dark:bg-white/10">
                    .env
                  </code>{' '}
                  {t.previewNoticeSuffix}
                </p>
              </div>
              <button
                id="auth-demo-btn"
                type="button"
                disabled={isSubmitting || isGoogleLoading}
                onClick={handleDemoPreview}
                className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-lg border border-[#2e483b]/20 bg-white py-2 text-xs font-medium text-[#2e483b] transition hover:bg-[#eef3f0] dark:border-[#4d9a76]/30 dark:bg-white/[0.07] dark:text-[#86d1ab] dark:hover:bg-white/[0.12] cursor-pointer"
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>{t.tryDemoButton}</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </main>
  )
}
