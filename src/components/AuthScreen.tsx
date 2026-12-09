import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  Eye,
  EyeOff,
  Flame,
  Info,
  Loader2,
  Lock,
  Mail,
  Sparkles,
  User,
} from 'lucide-react'
import { type FormEvent, useState } from 'react'
import {
  enterPreviewDemoAccount,
  signInWithEmail,
  signUpWithEmail,
} from '../lib/dataService'
import { formatThaiFullDate } from '../lib/date'
import { isSupabaseConfigured } from '../lib/supabase'
import type { UserProfile } from '../types'

interface AuthScreenProps {
  onAuthenticated: (profile: UserProfile, streakNotice?: string | null) => void
}

export function AuthScreen({ onAuthenticated }: AuthScreenProps) {
  const [mode, setMode] = useState<'login' | 'signup'>('login')
  const [displayName, setDisplayName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [infoMessage, setInfoMessage] = useState<string | null>(null)

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    setErrorMessage(null)
    setInfoMessage(null)

    const trimmedEmail = email.trim()
    if (!trimmedEmail) {
      setErrorMessage('กรุณากรอกอีเมลของคุณ')
      return
    }
    if (password.length < 6) {
      setErrorMessage('รหัสผ่านต้องมีความยาวอย่างน้อย 6 ตัวอักษร')
      return
    }
    if (mode === 'signup' && !displayName.trim()) {
      setErrorMessage('กรุณากรอกชื่อแสดงผลของคุณ')
      return
    }

    setIsSubmitting(true)
    try {
      if (mode === 'signup') {
        const result = await signUpWithEmail(trimmedEmail, password, displayName)
        if (result.needsEmailConfirmation) {
          setInfoMessage(
            'สมัครสมาชิกสำเร็จ! กรุณาตรวจสอบอีเมลเพื่อยืนยันบัญชี แล้วกลับมาเข้าสู่ระบบ',
          )
          setMode('login')
          setPassword('')
        } else if (result.profile) {
          onAuthenticated(result.profile, 'ยินดีต้อนรับสู่ Study Planner! เริ่มต้นวันแรกกันเลย')
        }
      } else {
        const result = await signInWithEmail(trimmedEmail, password)
        if (result.profile) {
          onAuthenticated(result.profile, result.streakNotice)
        }
      }
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'เกิดข้อผิดพลาด กรุณาลองใหม่')
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleDemoPreview = async () => {
    setErrorMessage(null)
    setIsSubmitting(true)
    try {
      const result = await enterPreviewDemoAccount()
      if (result.profile) {
        onAuthenticated(result.profile, 'เข้าสู่โหมดทดลองใช้งานบนเครื่องเรียบร้อยแล้ว')
      }
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'ไม่สามารถเปิดโหมดทดลองได้')
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <main className="relative flex min-h-dvh flex-col items-center justify-center px-4 py-10 safe-top safe-bottom">
      <div className="w-full max-w-[430px] animate-fade-up">
        <div className="glass-panel rounded-2xl p-6 sm:p-8">
          {/* Minimalist Brand Header */}
          <div className="mb-6 text-center">
            <div className="mx-auto mb-3.5 flex h-12 w-12 items-center justify-center rounded-xl bg-[#2e483b] text-[#faf8f5] shadow-sm">
              <BookOpen className="h-6 w-6 stroke-[1.9]" />
            </div>
            <h1 className="text-2xl font-semibold tracking-tight text-[#2f3437]">
              Study Planner
            </h1>
            <p className="mt-1 text-sm text-[#6b6f76]">
              พื้นที่วางแผนการอ่านหนังสือสไตล์มินิมอล
            </p>
            <p className="mt-2 text-xs text-[#8b8e93]">{formatThaiFullDate()}</p>
          </div>

          {/* Mode Tabs */}
          <div
            role="tablist"
            aria-label="เลือกการเข้าสู่ระบบหรือสมัครสมาชิก"
            className="mb-5 grid grid-cols-2 rounded-xl bg-[#2f3437]/[0.05] p-1"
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
                  ? 'bg-white text-[#2f3437] shadow-xs'
                  : 'text-[#6b6f76] hover:text-[#2f3437]'
              }`}
            >
              เข้าสู่ระบบ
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
                  ? 'bg-white text-[#2f3437] shadow-xs'
                  : 'text-[#6b6f76] hover:text-[#2f3437]'
              }`}
            >
              สมัครสมาชิก
            </button>
          </div>

          {/* Alerts */}
          {errorMessage && (
            <div
              role="alert"
              className="mb-4 flex items-start gap-2.5 rounded-xl border border-red-200/80 bg-red-50/90 px-3.5 py-2.5 text-sm text-red-700"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}

          {infoMessage && (
            <div
              role="status"
              className="mb-4 flex items-start gap-2.5 rounded-xl border border-emerald-200/80 bg-emerald-50/90 px-3.5 py-2.5 text-sm text-emerald-800"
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
                  className="mb-1.5 block text-xs font-medium text-[#52565c]"
                >
                  ชื่อแสดงผล (Display Name)
                </label>
                <div className="relative">
                  <User className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8b8e93]" />
                  <input
                    id="auth-display-name"
                    type="text"
                    autoComplete="name"
                    placeholder="เช่น น้องมายด์, ต้นกล้า"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    className="w-full rounded-xl border border-[#2f3437]/12 bg-white/90 py-2.5 pl-10 pr-3.5 text-sm text-[#2f3437] placeholder-[#9b9a97] outline-none transition focus:border-[#2e483b] focus:ring-2 focus:ring-[#2e483b]/15"
                  />
                </div>
              </div>
            )}

            <div>
              <label
                htmlFor="auth-email"
                className="mb-1.5 block text-xs font-medium text-[#52565c]"
              >
                อีเมล
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8b8e93]" />
                <input
                  id="auth-email"
                  type="email"
                  autoComplete="email"
                  placeholder="name@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full rounded-xl border border-[#2f3437]/12 bg-white/90 py-2.5 pl-10 pr-3.5 text-sm text-[#2f3437] placeholder-[#9b9a97] outline-none transition focus:border-[#2e483b] focus:ring-2 focus:ring-[#2e483b]/15"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="auth-password"
                className="mb-1.5 block text-xs font-medium text-[#52565c]"
              >
                รหัสผ่าน
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8b8e93]" />
                <input
                  id="auth-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                  placeholder="อย่างน้อย 6 ตัวอักษร"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded-xl border border-[#2f3437]/12 bg-white/90 py-2.5 pl-10 pr-10 text-sm text-[#2f3437] placeholder-[#9b9a97] outline-none transition focus:border-[#2e483b] focus:ring-2 focus:ring-[#2e483b]/15"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'ซ่อนรหัสผ่าน' : 'แสดงรหัสผ่าน'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-[#8b8e93] transition hover:text-[#2f3437] cursor-pointer"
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
              disabled={isSubmitting}
              className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl bg-[#2e483b] py-2.5 text-sm font-medium text-white shadow-xs transition hover:bg-[#243a2f] disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>กำลังดำเนินการ...</span>
                </>
              ) : mode === 'signup' ? (
                <span>สร้างบัญชีและเริ่มวางแผน</span>
              ) : (
                <span>เข้าสู่ระบบ</span>
              )}
            </button>
          </form>

          {/* Subtle Login Streak Feature Note */}
          <div className="mt-5 flex items-center justify-center gap-1.5 text-xs text-[#6b6f76]">
            <Flame className="h-3.5 w-3.5 text-amber-600" />
            <span>สะสมวันเข้าใช้งานต่อเนื่องอัตโนมัติทุกวันที่กลับมาอ่าน</span>
          </div>

          {/* Local Preview Mode Notice (only shown if .env still contains placeholders) */}
          {!isSupabaseConfigured && (
            <div className="mt-5 rounded-xl border border-[#2f3437]/10 bg-[#f7f6f3]/90 p-3.5">
              <div className="flex items-start gap-2 text-xs text-[#52565c]">
                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#2e483b]" />
                <p className="leading-relaxed">
                  ยังไม่ได้ใส่ค่าจริงในไฟล์ <code className="rounded bg-black/5 px-1 py-0.5">.env</code>{' '}
                  ระบบจะทำงานในโหมดทดลองบนเครื่องก่อน เมื่อใส่ Supabase URL และ Anon Key
                  จะเชื่อมต่อฐานข้อมูลให้อัตโนมัติ
                </p>
              </div>
              <button
                id="auth-demo-btn"
                type="button"
                disabled={isSubmitting}
                onClick={handleDemoPreview}
                className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-lg border border-[#2e483b]/20 bg-white py-2 text-xs font-medium text-[#2e483b] transition hover:bg-[#eef3f0] cursor-pointer"
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>ทดลองใช้งานทันที (บัญชีตัวอย่าง)</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </main>
  )
}
