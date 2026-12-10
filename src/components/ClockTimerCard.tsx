import {
  ChevronDown,
  Clock,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Settings2,
  Timer,
  Volume2,
  Watch,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { usePreferences } from '../context/preferencesStore'
import { formatFullDate, getLocalDateString } from '../lib/date'
import { unlockNotificationAudio } from '../lib/notifications'
import {
  DEFAULT_POMODORO_SOUND,
  POMODORO_SOUND_OPTIONS,
  isValidPomodoroSoundId,
  playPomodoroAlertSound,
  stopActivePomodoroSound,
  unlockPomodoroAudio,
} from '../lib/pomodoroSounds'
import type { PomodoroSoundId, SurfaceMode } from '../types'

type ClockTab = 'clock' | 'pomodoro' | 'stopwatch'
type PomodoroPresetId = 'focus25' | 'deep50' | 'break5' | 'break15'

interface ClockPrefs {
  showSeconds: boolean
  backgroundSync: boolean
  activeTab: ClockTab
  pomodoroSound: PomodoroSoundId
}

interface PomodoroState {
  presetId: PomodoroPresetId
  durationMs: number
  remainingMs: number
  targetEndMs: number | null
  isRunning: boolean
  completedSessions: number
  completedDate: string
}

interface StopwatchState {
  accumulatedMs: number
  startedAtMs: number | null
  isRunning: boolean
}

interface PersistedTimerBundle {
  pomodoro: PomodoroState
  stopwatch: StopwatchState
}

const CLOCK_PREFS_KEY = 'study_planner_clock_prefs_v1'
const POMODORO_SOUND_KEY = 'study_planner_pomodoro_sound_v1'
const TIMER_STATE_KEY = 'study_planner_timer_state_v1'

const POMODORO_PRESETS: Array<{
  id: PomodoroPresetId
  minutes: number
  isFocus: boolean
}> = [
  { id: 'focus25', minutes: 25, isFocus: true },
  { id: 'deep50', minutes: 50, isFocus: true },
  { id: 'break5', minutes: 5, isFocus: false },
  { id: 'break15', minutes: 15, isFocus: false },
]

function pad2(n: number): string {
  return String(Math.max(0, Math.floor(n))).padStart(2, '0')
}

function formatCurrentClock(nowMs: number, showSeconds: boolean): string {
  const date = new Date(nowMs)
  const hh = pad2(date.getHours())
  const mm = pad2(date.getMinutes())
  if (!showSeconds) return `${hh}:${mm}`
  const ss = pad2(date.getSeconds())
  return `${hh}:${mm}:${ss}`
}

function formatCountdown(ms: number): string {
  const totalSec = Math.ceil(Math.max(0, ms) / 1000)
  const hours = Math.floor(totalSec / 3600)
  const minutes = Math.floor((totalSec % 3600) / 60)
  const seconds = totalSec % 60
  if (hours > 0) return `${pad2(hours)}:${pad2(minutes)}:${pad2(seconds)}`
  return `${pad2(minutes)}:${pad2(seconds)}`
}

function formatStopwatch(ms: number): string {
  const totalSec = Math.floor(Math.max(0, ms) / 1000)
  const hours = Math.floor(totalSec / 3600)
  const minutes = Math.floor((totalSec % 3600) / 60)
  const seconds = totalSec % 60
  if (hours > 0) return `${pad2(hours)}:${pad2(minutes)}:${pad2(seconds)}`
  return `${pad2(minutes)}:${pad2(seconds)}`
}

function loadInitialClockPrefs(): ClockPrefs {
  let savedSound: PomodoroSoundId = DEFAULT_POMODORO_SOUND
  try {
    const dedicated = window.localStorage.getItem(POMODORO_SOUND_KEY)
    if (isValidPomodoroSoundId(dedicated)) {
      savedSound = dedicated
    }
  } catch {
    // ignore storage errors
  }

  try {
    const raw = window.localStorage.getItem(CLOCK_PREFS_KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<ClockPrefs>
      const activeTab: ClockTab =
        parsed.activeTab === 'pomodoro' || parsed.activeTab === 'stopwatch'
          ? parsed.activeTab
          : 'clock'
      const pomodoroSound = isValidPomodoroSoundId(parsed.pomodoroSound)
        ? parsed.pomodoroSound
        : savedSound
      return {
        showSeconds: parsed.showSeconds === true,
        backgroundSync: parsed.backgroundSync !== false,
        activeTab,
        pomodoroSound,
      }
    }
  } catch {
    // ignore storage errors
  }
  return {
    showSeconds: false,
    backgroundSync: true,
    activeTab: 'clock',
    pomodoroSound: savedSound,
  }
}

function createDefaultTimerBundle(): PersistedTimerBundle {
  return {
    pomodoro: {
      presetId: 'focus25',
      durationMs: 25 * 60 * 1000,
      remainingMs: 25 * 60 * 1000,
      targetEndMs: null,
      isRunning: false,
      completedSessions: 0,
      completedDate: getLocalDateString(),
    },
    stopwatch: {
      accumulatedMs: 0,
      startedAtMs: null,
      isRunning: false,
    },
  }
}

function loadInitialTimerBundle(backgroundSync: boolean): PersistedTimerBundle {
  const fallback = createDefaultTimerBundle()
  if (!backgroundSync) return fallback

  try {
    const raw = window.localStorage.getItem(TIMER_STATE_KEY)
    if (!raw) return fallback
    const parsed = JSON.parse(raw) as Partial<PersistedTimerBundle>
    const today = getLocalDateString()
    const now = Date.now()

    let pomodoro = fallback.pomodoro
    if (parsed.pomodoro && typeof parsed.pomodoro === 'object') {
      const p = parsed.pomodoro
      const preset =
        POMODORO_PRESETS.find((item) => item.id === p.presetId) ??
        POMODORO_PRESETS[0]
      const durationMs =
        typeof p.durationMs === 'number' && p.durationMs > 0
          ? p.durationMs
          : preset.minutes * 60 * 1000
      const sameDay = p.completedDate === today
      let completedSessions =
        sameDay && typeof p.completedSessions === 'number'
          ? p.completedSessions
          : 0
      let isRunning = Boolean(p.isRunning)
      let targetEndMs =
        typeof p.targetEndMs === 'number' ? p.targetEndMs : null
      let remainingMs =
        typeof p.remainingMs === 'number'
          ? Math.max(0, Math.min(durationMs, p.remainingMs))
          : durationMs

      // Reconcile wall-clock Date.now() if Pomodoro finished while app was closed
      if (isRunning && targetEndMs !== null) {
        const diff = targetEndMs - now
        if (diff <= 0) {
          isRunning = false
          targetEndMs = null
          remainingMs = 0
          if (preset.isFocus) completedSessions += 1
        } else {
          remainingMs = diff
        }
      }

      pomodoro = {
        presetId: preset.id,
        durationMs,
        remainingMs,
        targetEndMs,
        isRunning,
        completedSessions,
        completedDate: today,
      }
    }

    let stopwatch = fallback.stopwatch
    if (parsed.stopwatch && typeof parsed.stopwatch === 'object') {
      const s = parsed.stopwatch
      stopwatch = {
        accumulatedMs:
          typeof s.accumulatedMs === 'number' && s.accumulatedMs >= 0
            ? s.accumulatedMs
            : 0,
        startedAtMs:
          s.isRunning && typeof s.startedAtMs === 'number'
            ? s.startedAtMs
            : null,
        isRunning: Boolean(s.isRunning && typeof s.startedAtMs === 'number'),
      }
    }

    return { pomodoro, stopwatch }
  } catch {
    return fallback
  }
}

interface ClockTimerCardProps {
  surfaceMode: SurfaceMode
  onPomodoroComplete?: () => void
}

export function ClockTimerCard({
  surfaceMode,
  onPomodoroComplete,
}: ClockTimerCardProps) {
  const { lang, t } = usePreferences()
  const [prefs, setPrefs] = useState<ClockPrefs>(loadInitialClockPrefs)
  const [timers, setTimers] = useState<PersistedTimerBundle>(() =>
    loadInitialTimerBundle(loadInitialClockPrefs().backgroundSync),
  )
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [nowMs, setNowMs] = useState<number>(() => Date.now())
  const [isTestingSound, setIsTestingSound] = useState(false)
  const pomodoroSoundRef = useRef<PomodoroSoundId>(prefs.pomodoroSound)
  const testSoundTimerRef = useRef<number | null>(null)

  useEffect(() => {
    pomodoroSoundRef.current = prefs.pomodoroSound
  }, [prefs.pomodoroSound])

  useEffect(() => {
    return () => {
      if (testSoundTimerRef.current !== null) {
        window.clearTimeout(testSoundTimerRef.current)
      }
      stopActivePomodoroSound()
    }
  }, [])

  // Persist clock display preferences & selected Pomodoro alert sound
  useEffect(() => {
    try {
      window.localStorage.setItem(CLOCK_PREFS_KEY, JSON.stringify(prefs))
      window.localStorage.setItem(POMODORO_SOUND_KEY, prefs.pomodoroSound)
    } catch {
      // ignore storage errors
    }
  }, [prefs])

  // Persist live timer timestamps ONLY when Background Sync is ON
  useEffect(() => {
    try {
      if (prefs.backgroundSync) {
        window.localStorage.setItem(TIMER_STATE_KEY, JSON.stringify(timers))
      } else {
        window.localStorage.removeItem(TIMER_STATE_KEY)
      }
    } catch {
      // ignore storage errors
    }
  }, [prefs.backgroundSync, timers])

  // Wall-clock tick loop + visibility/focus resync
  useEffect(() => {
    const syncNow = () => {
      const current = Date.now()
      setNowMs(current)

      setTimers((prev) => {
        if (
          prev.pomodoro.isRunning &&
          prev.pomodoro.targetEndMs !== null &&
          prev.pomodoro.targetEndMs <= current
        ) {
          const preset = POMODORO_PRESETS.find(
            (item) => item.id === prev.pomodoro.presetId,
          )
          const today = getLocalDateString()
          const baseCount =
            prev.pomodoro.completedDate === today
              ? prev.pomodoro.completedSessions
              : 0
          playPomodoroAlertSound(pomodoroSoundRef.current)
          onPomodoroComplete?.()
          return {
            ...prev,
            pomodoro: {
              ...prev.pomodoro,
              isRunning: false,
              remainingMs: 0,
              targetEndMs: null,
              completedSessions: preset?.isFocus ? baseCount + 1 : baseCount,
              completedDate: today,
            },
          }
        }
        return prev
      })
    }

    const intervalId = window.setInterval(syncNow, 250)

    const handleVisibility = () => {
      if (document.hidden) {
        // When Background Sync is OFF, pause running timers while user leaves app/tab
        if (!prefs.backgroundSync) {
          const pauseAt = Date.now()
          setTimers((prev) => {
            if (!prev.pomodoro.isRunning && !prev.stopwatch.isRunning) {
              return prev
            }
            return {
              pomodoro:
                prev.pomodoro.isRunning && prev.pomodoro.targetEndMs !== null
                  ? {
                      ...prev.pomodoro,
                      isRunning: false,
                      remainingMs: Math.max(
                        0,
                        prev.pomodoro.targetEndMs - pauseAt,
                      ),
                      targetEndMs: null,
                    }
                  : prev.pomodoro,
              stopwatch:
                prev.stopwatch.isRunning && prev.stopwatch.startedAtMs !== null
                  ? {
                      ...prev.stopwatch,
                      isRunning: false,
                      accumulatedMs:
                        prev.stopwatch.accumulatedMs +
                        Math.max(0, pauseAt - prev.stopwatch.startedAtMs),
                      startedAtMs: null,
                    }
                  : prev.stopwatch,
            }
          })
        }
      } else {
        // Immediately reconcile with real wall-clock Date.now() when returning
        syncNow()
      }
    }

    document.addEventListener('visibilitychange', handleVisibility)
    window.addEventListener('focus', syncNow)

    return () => {
      window.clearInterval(intervalId)
      document.removeEventListener('visibilitychange', handleVisibility)
      window.removeEventListener('focus', syncNow)
    }
  }, [prefs.backgroundSync, onPomodoroComplete])

  // Real wall-clock derived values (zero drift!)
  const livePomodoroRemainingMs =
    timers.pomodoro.isRunning && timers.pomodoro.targetEndMs !== null
      ? Math.max(0, timers.pomodoro.targetEndMs - nowMs)
      : timers.pomodoro.remainingMs

  const pomodoroProgressPct =
    timers.pomodoro.durationMs > 0
      ? Math.min(
          100,
          Math.max(
            0,
            Math.round(
              ((timers.pomodoro.durationMs - livePomodoroRemainingMs) /
                timers.pomodoro.durationMs) *
                100,
            ),
          ),
        )
      : 0

  const liveStopwatchElapsedMs =
    timers.stopwatch.isRunning && timers.stopwatch.startedAtMs !== null
      ? timers.stopwatch.accumulatedMs +
        Math.max(0, nowMs - timers.stopwatch.startedAtMs)
      : timers.stopwatch.accumulatedMs

  // Pomodoro handlers
  const handleSelectPreset = (presetId: PomodoroPresetId) => {
    const preset =
      POMODORO_PRESETS.find((item) => item.id === presetId) ??
      POMODORO_PRESETS[0]
    const durationMs = preset.minutes * 60 * 1000
    setTimers((prev) => ({
      ...prev,
      pomodoro: {
        ...prev.pomodoro,
        presetId: preset.id,
        durationMs,
        remainingMs: durationMs,
        targetEndMs: null,
        isRunning: false,
      },
    }))
  }

  const handleSelectPomodoroSound = (nextSound: PomodoroSoundId) => {
    setPrefs((prev) => ({ ...prev, pomodoroSound: nextSound }))
  }

  const handleTestPomodoroSound = (soundOverride?: PomodoroSoundId) => {
    const targetSound = soundOverride ?? prefs.pomodoroSound
    unlockPomodoroAudio()
    playPomodoroAlertSound(targetSound)
    setIsTestingSound(true)
    if (testSoundTimerRef.current !== null) {
      window.clearTimeout(testSoundTimerRef.current)
    }
    testSoundTimerRef.current = window.setTimeout(() => {
      setIsTestingSound(false)
      testSoundTimerRef.current = null
    }, 1800)
  }

  const handleTogglePomodoro = () => {
    unlockNotificationAudio()
    unlockPomodoroAudio()
    const now = Date.now()
    setNowMs(now)
    setTimers((prev) => {
      if (prev.pomodoro.isRunning) {
        const remaining =
          prev.pomodoro.targetEndMs !== null
            ? Math.max(0, prev.pomodoro.targetEndMs - now)
            : prev.pomodoro.remainingMs
        return {
          ...prev,
          pomodoro: {
            ...prev.pomodoro,
            isRunning: false,
            remainingMs: remaining,
            targetEndMs: null,
          },
        }
      }
      const nextRemaining =
        prev.pomodoro.remainingMs <= 0
          ? prev.pomodoro.durationMs
          : prev.pomodoro.remainingMs
      return {
        ...prev,
        pomodoro: {
          ...prev.pomodoro,
          isRunning: true,
          remainingMs: nextRemaining,
          targetEndMs: now + nextRemaining,
        },
      }
    })
  }

  const handleResetPomodoro = () => {
    setTimers((prev) => ({
      ...prev,
      pomodoro: {
        ...prev.pomodoro,
        isRunning: false,
        remainingMs: prev.pomodoro.durationMs,
        targetEndMs: null,
      },
    }))
  }

  // Stopwatch handlers
  const handleToggleStopwatch = () => {
    const now = Date.now()
    setNowMs(now)
    setTimers((prev) => {
      if (prev.stopwatch.isRunning) {
        const total =
          prev.stopwatch.accumulatedMs +
          (prev.stopwatch.startedAtMs !== null
            ? Math.max(0, now - prev.stopwatch.startedAtMs)
            : 0)
        return {
          ...prev,
          stopwatch: {
            accumulatedMs: total,
            startedAtMs: null,
            isRunning: false,
          },
        }
      }
      return {
        ...prev,
        stopwatch: {
          ...prev.stopwatch,
          startedAtMs: now,
          isRunning: true,
        },
      }
    })
  }

  const handleResetStopwatch = () => {
    setTimers((prev) => ({
      ...prev,
      stopwatch: {
        accumulatedMs: 0,
        startedAtMs: null,
        isRunning: false,
      },
    }))
  }

  const getPresetLabel = (id: PomodoroPresetId) => {
    switch (id) {
      case 'focus25':
        return t.clockPresetFocus25
      case 'deep50':
        return t.clockPresetDeep50
      case 'break5':
        return t.clockPresetBreak5
      case 'break15':
        return t.clockPresetBreak15
    }
  }

  const todaySessions =
    timers.pomodoro.completedDate === getLocalDateString()
      ? timers.pomodoro.completedSessions
      : 0

  const panelClass =
    surfaceMode === 'solid' ? 'glass-panel-solid' : 'glass-panel'

  const anyTimerRunning = timers.pomodoro.isRunning || timers.stopwatch.isRunning

  return (
    <section
      id="clock-timer-card"
      aria-label={t.clockWidgetAria}
      className={`${panelClass} rounded-2xl p-4 sm:p-5`}
    >
      {/* Top Bar: Mode Switcher + More Settings Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div
          role="tablist"
          aria-label={t.clockWidgetAria}
          className="inline-flex items-center rounded-xl bg-[#1e2326]/[0.06] p-1 dark:bg-white/[0.07]"
        >
          <button
            id="clock-tab-clock"
            type="button"
            role="tab"
            aria-selected={prefs.activeTab === 'clock'}
            onClick={() => setPrefs((p) => ({ ...p, activeTab: 'clock' }))}
            className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition cursor-pointer sm:px-3 ${
              prefs.activeTab === 'clock'
                ? 'bg-white text-[#1e2326] shadow-2xs dark:bg-white/[0.14] dark:text-white'
                : 'text-[#52565c] hover:text-[#1e2326] dark:text-neutral-300 dark:hover:text-white'
            }`}
          >
            <Clock className="h-3.5 w-3.5" />
            <span>{t.clockTabCurrent}</span>
          </button>

          <button
            id="clock-tab-pomodoro"
            type="button"
            role="tab"
            aria-selected={prefs.activeTab === 'pomodoro'}
            onClick={() => setPrefs((p) => ({ ...p, activeTab: 'pomodoro' }))}
            className={`relative inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition cursor-pointer sm:px-3 ${
              prefs.activeTab === 'pomodoro'
                ? 'bg-white text-[#1e2326] shadow-2xs dark:bg-white/[0.14] dark:text-white'
                : 'text-[#52565c] hover:text-[#1e2326] dark:text-neutral-300 dark:hover:text-white'
            }`}
          >
            <Timer className="h-3.5 w-3.5" />
            <span>{t.clockTabPomodoro}</span>
            {timers.pomodoro.isRunning && (
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
            )}
          </button>

          <button
            id="clock-tab-stopwatch"
            type="button"
            role="tab"
            aria-selected={prefs.activeTab === 'stopwatch'}
            onClick={() => setPrefs((p) => ({ ...p, activeTab: 'stopwatch' }))}
            className={`relative inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition cursor-pointer sm:px-3 ${
              prefs.activeTab === 'stopwatch'
                ? 'bg-white text-[#1e2326] shadow-2xs dark:bg-white/[0.14] dark:text-white'
                : 'text-[#52565c] hover:text-[#1e2326] dark:text-neutral-300 dark:hover:text-white'
            }`}
          >
            <Watch className="h-3.5 w-3.5" />
            <span>{t.clockTabStopwatch}</span>
            {timers.stopwatch.isRunning && (
              <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
            )}
          </button>
        </div>

        <div className="flex items-center gap-2">
          {prefs.backgroundSync && anyTimerRunning && (
            <span
              id="clock-bg-sync-status"
              className="hidden items-center gap-1 rounded-full bg-emerald-600/12 px-2.5 py-1 text-[11px] font-medium text-emerald-800 dark:bg-emerald-400/18 dark:text-emerald-300 sm:inline-flex"
            >
              <RefreshCw className="h-3 w-3" />
              <span>{t.clockBgSyncActivePill}</span>
            </span>
          )}

          <button
            id="clock-settings-toggle-btn"
            type="button"
            aria-expanded={settingsOpen}
            aria-controls="clock-more-settings-panel"
            onClick={() => setSettingsOpen((prev) => !prev)}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-medium transition cursor-pointer ${
              settingsOpen
                ? 'border-[#2e483b]/35 bg-[#eef3f0]/90 text-[#2e483b] dark:border-[#5cb58a]/40 dark:bg-[#4d9a76]/20 dark:text-[#86d1ab]'
                : 'border-[#1e2326]/12 bg-white/75 text-[#3b4248] hover:bg-white dark:border-white/12 dark:bg-white/[0.06] dark:text-neutral-200 dark:hover:bg-white/[0.12]'
            }`}
          >
            <Settings2 className="h-3.5 w-3.5" />
            <span>{t.clockMoreSettings}</span>
            <ChevronDown
              className={`h-3.5 w-3.5 transition-transform ${
                settingsOpen ? 'rotate-180' : ''
              }`}
            />
          </button>
        </div>
      </div>

      {/* Main Digital Display Area */}
      <div className="mt-4">
        {prefs.activeTab === 'clock' && (
          <div className="flex flex-col items-start justify-between gap-3 sm:flex-row sm:items-end">
            <div>
              <div
                id="digital-clock-display"
                className="text-4xl font-semibold tracking-tight text-[#1e2326] dark:text-neutral-100 sm:text-5xl tabular-nums"
              >
                {formatCurrentClock(nowMs, prefs.showSeconds)}
              </div>
              <p className="mt-1 text-xs font-medium text-[#4b5258] dark:text-neutral-300">
                {formatFullDate(lang)}
              </p>
            </div>

            {/* Subtle background running timer pills when user is viewing Clock */}
            <div className="flex flex-wrap items-center gap-2">
              {timers.pomodoro.isRunning && (
                <button
                  type="button"
                  onClick={() =>
                    setPrefs((p) => ({ ...p, activeTab: 'pomodoro' }))
                  }
                  className="inline-flex items-center gap-1.5 rounded-full border border-emerald-700/20 bg-emerald-50/90 px-3 py-1 text-xs font-medium text-emerald-800 transition hover:bg-emerald-100/90 dark:border-emerald-400/30 dark:bg-emerald-500/15 dark:text-emerald-300 cursor-pointer tabular-nums"
                >
                  <Timer className="h-3.5 w-3.5" />
                  <span>
                    {t.clockActiveTimerBanner(
                      t.clockTabPomodoro,
                      formatCountdown(livePomodoroRemainingMs),
                    )}
                  </span>
                </button>
              )}
              {timers.stopwatch.isRunning && (
                <button
                  type="button"
                  onClick={() =>
                    setPrefs((p) => ({ ...p, activeTab: 'stopwatch' }))
                  }
                  className="inline-flex items-center gap-1.5 rounded-full border border-amber-700/20 bg-amber-50/90 px-3 py-1 text-xs font-medium text-amber-800 transition hover:bg-amber-100/90 dark:border-amber-400/30 dark:bg-amber-500/15 dark:text-amber-300 cursor-pointer tabular-nums"
                >
                  <Watch className="h-3.5 w-3.5" />
                  <span>
                    {t.clockActiveTimerBanner(
                      t.clockTabStopwatch,
                      formatStopwatch(liveStopwatchElapsedMs),
                    )}
                  </span>
                </button>
              )}
              {todaySessions > 0 && !anyTimerRunning && (
                <span className="inline-flex items-center gap-1 rounded-full border border-[#1e2326]/10 bg-white/70 px-3 py-1 text-xs font-medium text-[#3b4248] dark:border-white/12 dark:bg-white/[0.07] dark:text-neutral-200 tabular-nums">
                  <Timer className="h-3.5 w-3.5 text-[#2e483b] dark:text-[#6bc499]" />
                  <span>{t.clockPomodoroCompleted(todaySessions)}</span>
                </span>
              )}
            </div>
          </div>
        )}

        {prefs.activeTab === 'pomodoro' && (
          <div className="space-y-3">
            {/* Presets */}
            <div className="flex flex-wrap items-center gap-1.5">
              {POMODORO_PRESETS.map((preset) => {
                const active = timers.pomodoro.presetId === preset.id
                return (
                  <button
                    key={preset.id}
                    id={`pomodoro-preset-${preset.id}`}
                    type="button"
                    onClick={() => handleSelectPreset(preset.id)}
                    className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition cursor-pointer ${
                      active
                        ? 'border-[#2e483b] bg-[#2e483b] text-white dark:border-[#4d9a76] dark:bg-[#3f765b]'
                        : 'border-[#1e2326]/12 bg-white/75 text-[#3b4248] hover:bg-white dark:border-white/12 dark:bg-white/[0.06] dark:text-neutral-200 dark:hover:bg-white/[0.12]'
                    }`}
                  >
                    {getPresetLabel(preset.id)}
                  </button>
                )
              })}
            </div>

            <div className="flex flex-col items-start justify-between gap-3 sm:flex-row sm:items-center">
              <div>
                <div
                  id="pomodoro-display"
                  className="text-4xl font-semibold tracking-tight text-[#1e2326] dark:text-neutral-100 sm:text-5xl tabular-nums"
                >
                  {formatCountdown(livePomodoroRemainingMs)}
                </div>
                <p className="mt-1 text-xs text-[#4b5258] dark:text-neutral-300 tabular-nums">
                  {timers.pomodoro.isRunning
                    ? t.clockRunningNow
                    : livePomodoroRemainingMs < timers.pomodoro.durationMs &&
                        livePomodoroRemainingMs > 0
                      ? t.clockPausedNow
                      : t.clockReadyNow}
                  {todaySessions > 0 &&
                    ` • ${t.clockPomodoroCompleted(todaySessions)}`}
                </p>
              </div>

              <div className="flex items-center gap-2">
                <button
                  id="pomodoro-toggle-btn"
                  type="button"
                  onClick={handleTogglePomodoro}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#2e483b] px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-[#243a2f] dark:bg-[#3f765b] dark:hover:bg-[#34644d] cursor-pointer"
                >
                  {timers.pomodoro.isRunning ? (
                    <>
                      <Pause className="h-3.5 w-3.5" />
                      <span>{t.clockPause}</span>
                    </>
                  ) : (
                    <>
                      <Play className="h-3.5 w-3.5" />
                      <span>
                        {livePomodoroRemainingMs < timers.pomodoro.durationMs &&
                        livePomodoroRemainingMs > 0
                          ? t.clockResume
                          : t.clockStart}
                      </span>
                    </>
                  )}
                </button>

                <button
                  id="pomodoro-reset-btn"
                  type="button"
                  onClick={handleResetPomodoro}
                  aria-label={t.clockReset}
                  title={t.clockReset}
                  className="inline-flex items-center gap-1 rounded-xl border border-[#1e2326]/12 bg-white/80 px-3 py-2 text-xs font-medium text-[#3b4248] transition hover:bg-white dark:border-white/12 dark:bg-white/[0.07] dark:text-neutral-200 dark:hover:bg-white/[0.13] cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>{t.clockReset}</span>
                </button>
              </div>
            </div>

            {/* Progress Bar */}
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#1e2326]/10 dark:bg-white/10">
              <div
                className="h-full rounded-full bg-[#2e483b] transition-all duration-300 dark:bg-[#5cb58a]"
                style={{ width: `${pomodoroProgressPct}%` }}
              />
            </div>

            {/* Pomodoro Completion Sound Picker + Test Sound Button */}
            <div className="flex flex-col gap-2 rounded-xl border border-[#1e2326]/8 bg-white/55 px-3 py-2.5 dark:border-white/10 dark:bg-white/[0.04] sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-2 text-xs font-medium text-[#2f3437] dark:text-neutral-200">
                <Volume2 className="h-3.5 w-3.5 shrink-0 text-[#2e483b] dark:text-[#6bc499]" />
                <label htmlFor="pomodoro-sound-select" className="shrink-0">
                  {t.pomodoroSoundTitle}
                </label>
              </div>
              <div className="flex flex-1 items-center gap-2 sm:max-w-xs sm:justify-end">
                <select
                  id="pomodoro-sound-select"
                  value={prefs.pomodoroSound}
                  onChange={(e) => {
                    const next = e.target.value
                    if (isValidPomodoroSoundId(next)) {
                      handleSelectPomodoroSound(next)
                    }
                  }}
                  className="min-w-0 flex-1 rounded-lg border border-neutral-300 bg-white px-2.5 py-1.5 text-xs font-medium text-neutral-900 outline-none transition focus:border-[#2e483b] focus:bg-white focus:ring-2 focus:ring-[#2e483b]/15 dark:border-neutral-700 dark:bg-neutral-800 dark:text-white dark:focus:border-[#5cb58a] dark:focus:bg-neutral-800 cursor-pointer"
                >
                  {POMODORO_SOUND_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.emoji} {lang === 'en' ? opt.labelEn : opt.labelTh}
                    </option>
                  ))}
                </select>
                <button
                  id="pomodoro-sound-test-btn"
                  type="button"
                  onClick={() => handleTestPomodoroSound()}
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition cursor-pointer ${
                    isTestingSound
                      ? 'border-[#2e483b] bg-[#2e483b] text-white dark:border-[#4d9a76] dark:bg-[#3f765b]'
                      : 'border-[#2e483b]/20 bg-[#eef3f0] text-[#2e483b] hover:bg-[#e1ebe5] dark:border-[#5cb58a]/30 dark:bg-[#4d9a76]/15 dark:text-[#86d1ab] dark:hover:bg-[#4d9a76]/25'
                  }`}
                >
                  <Volume2
                    className={`h-3.5 w-3.5 ${isTestingSound ? 'animate-pulse' : ''}`}
                  />
                  <span>
                    {isTestingSound
                      ? t.pomodoroSoundPlaying
                      : t.pomodoroSoundTestBtn}
                  </span>
                </button>
              </div>
            </div>
          </div>
        )}

        {prefs.activeTab === 'stopwatch' && (
          <div className="flex flex-col items-start justify-between gap-3 sm:flex-row sm:items-center">
            <div>
              <div
                id="stopwatch-display"
                className="text-4xl font-semibold tracking-tight text-[#1e2326] dark:text-neutral-100 sm:text-5xl tabular-nums"
              >
                {formatStopwatch(liveStopwatchElapsedMs)}
              </div>
              <p className="mt-1 text-xs text-[#4b5258] dark:text-neutral-300">
                {timers.stopwatch.isRunning
                  ? t.clockRunningNow
                  : liveStopwatchElapsedMs > 0
                    ? t.clockPausedNow
                    : t.clockReadyNow}
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                id="stopwatch-toggle-btn"
                type="button"
                onClick={handleToggleStopwatch}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#2e483b] px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-[#243a2f] dark:bg-[#3f765b] dark:hover:bg-[#34644d] cursor-pointer"
              >
                {timers.stopwatch.isRunning ? (
                  <>
                    <Pause className="h-3.5 w-3.5" />
                    <span>{t.clockPause}</span>
                  </>
                ) : (
                  <>
                    <Play className="h-3.5 w-3.5" />
                    <span>
                      {liveStopwatchElapsedMs > 0
                        ? t.clockResume
                        : t.clockStart}
                    </span>
                  </>
                )}
              </button>

              <button
                id="stopwatch-reset-btn"
                type="button"
                onClick={handleResetStopwatch}
                aria-label={t.clockReset}
                title={t.clockReset}
                className="inline-flex items-center gap-1 rounded-xl border border-[#1e2326]/12 bg-white/80 px-3 py-2 text-xs font-medium text-[#3b4248] transition hover:bg-white dark:border-white/12 dark:bg-white/[0.07] dark:text-neutral-200 dark:hover:bg-white/[0.13] cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>{t.clockReset}</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Expandable More Settings Panel (Show Seconds, Background Sync & Pomodoro Alert Sound) */}
      {settingsOpen && (
        <div
          id="clock-more-settings-panel"
          className="animate-fade-up mt-4 space-y-2.5 border-t border-[#1e2326]/10 pt-3.5 dark:border-white/10"
        >
          {/* Switch 1: Show Seconds */}
          <div className="flex items-center justify-between gap-3 rounded-xl border border-[#1e2326]/8 bg-white/55 px-3.5 py-2.5 dark:border-white/10 dark:bg-white/[0.04]">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-[#1e2326] dark:text-neutral-100">
                {t.clockShowSecondsTitle}
              </p>
              <p className="mt-0.5 text-[11px] text-[#52565c] dark:text-neutral-400">
                {t.clockShowSecondsDesc}
              </p>
            </div>
            <button
              id="clock-toggle-seconds"
              type="button"
              role="switch"
              aria-checked={prefs.showSeconds}
              aria-label={t.clockShowSecondsTitle}
              onClick={() =>
                setPrefs((prev) => ({
                  ...prev,
                  showSeconds: !prev.showSeconds,
                }))
              }
              className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                prefs.showSeconds
                  ? 'bg-[#2e483b] dark:bg-[#4d9a76]'
                  : 'bg-[#1e2326]/20 dark:bg-white/20'
              }`}
            >
              <span
                className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform ${
                  prefs.showSeconds ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </button>
          </div>

          {/* Switch 2: Background Sync (Date.now() wall-clock persistence) */}
          <div className="flex items-center justify-between gap-3 rounded-xl border border-[#1e2326]/8 bg-white/55 px-3.5 py-2.5 dark:border-white/10 dark:bg-white/[0.04]">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <p className="text-xs font-semibold text-[#1e2326] dark:text-neutral-100">
                  {t.clockBgSyncTitle}
                </p>
                {!prefs.backgroundSync && (
                  <span className="rounded-full bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-medium text-amber-800 dark:text-amber-300">
                    {t.clockBgSyncOffNote}
                  </span>
                )}
              </div>
              <p className="mt-0.5 text-[11px] leading-relaxed text-[#52565c] dark:text-neutral-400">
                {t.clockBgSyncDesc}
              </p>
            </div>
            <button
              id="clock-toggle-bg-sync"
              type="button"
              role="switch"
              aria-checked={prefs.backgroundSync}
              aria-label={t.clockBgSyncTitle}
              onClick={() =>
                setPrefs((prev) => ({
                  ...prev,
                  backgroundSync: !prev.backgroundSync,
                }))
              }
              className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                prefs.backgroundSync
                  ? 'bg-[#2e483b] dark:bg-[#4d9a76]'
                  : 'bg-[#1e2326]/20 dark:bg-white/20'
              }`}
            >
              <span
                className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform ${
                  prefs.backgroundSync ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </button>
          </div>

          {/* Setting 3: Pomodoro Completion Sound (5 Web Audio API tones + Test Sound) */}
          <div className="rounded-xl border border-[#1e2326]/8 bg-white/55 px-3.5 py-2.5 dark:border-white/10 dark:bg-white/[0.04]">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <p className="flex items-center gap-1.5 text-xs font-semibold text-[#1e2326] dark:text-neutral-100">
                  <Volume2 className="h-3.5 w-3.5 text-[#2e483b] dark:text-[#6bc499]" />
                  <span>{t.pomodoroSoundTitle}</span>
                </p>
                <p className="mt-0.5 text-[11px] leading-relaxed text-[#52565c] dark:text-neutral-400">
                  {t.pomodoroSoundDesc}
                </p>
              </div>
              <button
                id="clock-settings-test-sound-btn"
                type="button"
                onClick={() => handleTestPomodoroSound()}
                className={`inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition cursor-pointer ${
                  isTestingSound
                    ? 'border-[#2e483b] bg-[#2e483b] text-white dark:border-[#4d9a76] dark:bg-[#3f765b]'
                    : 'border-[#2e483b]/20 bg-[#eef3f0] text-[#2e483b] hover:bg-[#e1ebe5] dark:border-[#5cb58a]/30 dark:bg-[#4d9a76]/15 dark:text-[#86d1ab] dark:hover:bg-[#4d9a76]/25'
                }`}
              >
                <Volume2
                  className={`h-3.5 w-3.5 ${isTestingSound ? 'animate-pulse' : ''}`}
                />
                <span>
                  {isTestingSound
                    ? t.pomodoroSoundPlaying
                    : t.pomodoroSoundTestBtn}
                </span>
              </button>
            </div>

            <div
              role="radiogroup"
              aria-label={t.pomodoroSoundTitle}
              className="mt-2.5 grid grid-cols-1 gap-1.5 sm:grid-cols-2 lg:grid-cols-3"
            >
              {POMODORO_SOUND_OPTIONS.map((opt) => {
                const selected = prefs.pomodoroSound === opt.id
                return (
                  <button
                    key={opt.id}
                    id={`pomodoro-sound-option-${opt.id}`}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => {
                      handleSelectPomodoroSound(opt.id)
                      handleTestPomodoroSound(opt.id)
                    }}
                    className={`flex items-center gap-2 rounded-lg border px-2.5 py-2 text-left transition cursor-pointer ${
                      selected
                        ? 'border-[#2e483b]/60 bg-[#eef3f0]/95 text-[#1e2326] shadow-2xs dark:border-[#5cb58a]/60 dark:bg-[#4d9a76]/22 dark:text-white'
                        : 'border-[#1e2326]/10 bg-white/75 text-[#3b4248] hover:bg-white dark:border-white/10 dark:bg-white/[0.04] dark:text-neutral-200 dark:hover:bg-white/[0.1]'
                    }`}
                  >
                    <span aria-hidden="true" className="text-sm leading-none">
                      {opt.emoji}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-xs font-semibold">
                        {lang === 'en' ? opt.labelEn : opt.labelTh}
                      </span>
                      <span className="block truncate text-[10px] text-[#52565c] dark:text-neutral-400">
                        {lang === 'en' ? opt.descEn : opt.descTh}
                      </span>
                    </span>
                  </button>
                )
              })}
            </div>
          </div>
        </div>
      )}
    </section>
  )
}
