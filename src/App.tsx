import { Download, Loader2 } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { AuthScreen } from './components/AuthScreen'
import { DailyHabitsCard } from './components/DailyHabitsCard'
import { EditProfileModal } from './components/EditProfileModal'
import { EditTaskModal } from './components/EditTaskModal'
import { Header } from './components/Header'
import {
  NATURE_BACKGROUNDS,
  NatureBackground,
  NatureSceneFooter,
} from './components/NatureBackground'
import { ProgressOverview } from './components/ProgressOverview'
import { TaskList } from './components/TaskList'
import { ToastContainer } from './components/Toast'
import { usePreferences } from './context/preferencesStore'
import { usePwaInstall } from './hooks/usePwaInstall'
import {
  createUserDailyHabit,
  createUserTask,
  deleteUserDailyHabit,
  deleteUserTask,
  fetchUserDailyHabits,
  fetchUserTasks,
  getInitialSessionProfile,
  seedStarterDailyHabits,
  seedStarterTasksForUser,
  signOutAccount,
  syncSupabaseProfile,
  toggleUserDailyHabitDate,
  toggleUserTask,
  updateProfileDisplayName,
  updateUserTask,
} from './lib/dataService'
import { formatFullDate, getGreeting } from './lib/date'
import { getSubjectDisplayName } from './lib/i18n'
import { getDailyBackgroundIndex } from './lib/natureBackgrounds'
import { isSupabaseConfigured, supabase } from './lib/supabase'
import type {
  DailyHabit,
  HabitInput,
  StudyTask,
  SurfaceMode,
  TaskInput,
  ToastMessage,
  UserProfile,
} from './types'

const SURFACE_MODE_KEY = 'study_planner_surface_mode_v1'

export function App() {
  const { lang, t } = usePreferences()
  const dailyBgIndex = getDailyBackgroundIndex()
  const [activeBgIndex, setActiveBgIndex] = useState<number>(dailyBgIndex)
  const [profile, setProfile] = useState<UserProfile | null>(null)
  const [tasks, setTasks] = useState<StudyTask[]>([])
  const [habits, setHabits] = useState<DailyHabit[]>([])
  const [isAuthChecking, setIsAuthChecking] = useState(true)
  const [isLoadingTasks, setIsLoadingTasks] = useState(false)
  const [isLoadingHabits, setIsLoadingHabits] = useState(false)
  const [selectedSubject, setSelectedSubject] = useState('ทั้งหมด')
  const [editingTask, setEditingTask] = useState<StudyTask | null>(null)
  const [profileModalOpen, setProfileModalOpen] = useState(false)
  const [toasts, setToasts] = useState<ToastMessage[]>([])
  const [surfaceMode, setSurfaceMode] = useState<SurfaceMode>(() => {
    try {
      const saved = window.localStorage.getItem(SURFACE_MODE_KEY)
      return saved === 'solid' ? 'solid' : 'glass'
    } catch {
      return 'glass'
    }
  })

  const currentBackground =
    NATURE_BACKGROUNDS[activeBgIndex] ?? NATURE_BACKGROUNDS[0]

  const { canInstall, promptInstall } = usePwaInstall()

  const addToast = useCallback(
    (message: string, type: ToastMessage['type'] = 'success') => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
      setToasts((prev) => [...prev.slice(-2), { id, type, message }])
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((item) => item.id !== id))
      }, 3600)
    },
    [],
  )

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id))
  }, [])

  const formatStreakNotice = useCallback(
    (notice: string | null | undefined) => {
      if (!notice) return null
      if (notice.startsWith('🔥 ')) {
        const count = notice.replace('🔥 ', '')
        return lang === 'en'
          ? `Awesome! You are on a 🔥 ${count}-day streak!`
          : `ยอดเยี่ยม! เข้าใช้งานต่อเนื่อง 🔥 ${count} วันติดแล้ว`
      }
      if (notice === 'RESET_1') {
        return lang === 'en'
          ? 'Fresh start — today is Day 1 of your new streak!'
          : 'เริ่มต้นนับสถิติใหม่อีกครั้ง — วันนี้วันที่ 1 ติดต่อกัน'
      }
      return notice
    },
    [lang],
  )

  const loadWorkspaceDataForUser = useCallback(
    async (userId: string) => {
      setIsLoadingTasks(true)
      setIsLoadingHabits(true)
      try {
        const [taskList, habitList] = await Promise.all([
          fetchUserTasks(userId),
          fetchUserDailyHabits(userId),
        ])
        setTasks(taskList)
        setHabits(habitList)
      } catch (err) {
        addToast(
          err instanceof Error
            ? err.message
            : lang === 'en'
              ? 'Unable to load workspace data'
              : 'ไม่สามารถโหลดข้อมูลได้',
          'error',
        )
      } finally {
        setIsLoadingTasks(false)
        setIsLoadingHabits(false)
      }
    },
    [addToast, lang],
  )

  // Initial session + streak check & OAuth callback sync
  useEffect(() => {
    let active = true

    async function bootstrap() {
      try {
        const { profile: initialProfile, streakNotice } =
          await getInitialSessionProfile()
        if (!active) return
        setProfile(initialProfile)
        if (initialProfile) {
          const formatted = formatStreakNotice(streakNotice)
          if (formatted) addToast(formatted, 'info')
          await loadWorkspaceDataForUser(initialProfile.id)
        }
      } catch (err) {
        if (active) {
          addToast(
            err instanceof Error
              ? err.message
              : 'ไม่สามารถตรวจสอบสถานะผู้ใช้ได้',
            'error',
          )
        }
      } finally {
        if (active) setIsAuthChecking(false)
      }
    }

    bootstrap()

    if (isSupabaseConfigured && supabase) {
      const {
        data: { subscription },
      } = supabase.auth.onAuthStateChange((event, session) => {
        if (event === 'SIGNED_OUT') {
          setProfile(null)
          setTasks([])
          setHabits([])
          setSelectedSubject('ทั้งหมด')
        } else if (event === 'SIGNED_IN' && session?.user) {
          // Handles returning from Google OAuth redirect cleanly
          void syncSupabaseProfile(session.user)
            .then(({ profile: synced }) => {
              if (!active) return
              setProfile((prev) => {
                if (prev?.id === synced.id) return synced
                void loadWorkspaceDataForUser(synced.id)
                return synced
              })
            })
            .catch(() => {
              // handled by bootstrap if initial load
            })
        }
      })
      return () => {
        active = false
        subscription.unsubscribe()
      }
    }

    return () => {
      active = false
    }
  }, [addToast, formatStreakNotice, loadWorkspaceDataForUser])

  const handleToggleSurfaceMode = () => {
    setSurfaceMode((prev) => {
      const next: SurfaceMode = prev === 'glass' ? 'solid' : 'glass'
      try {
        window.localStorage.setItem(SURFACE_MODE_KEY, next)
      } catch {
        // ignore storage errors
      }
      return next
    })
  }

  const handleAuthenticated = async (
    authedProfile: UserProfile,
    streakNotice?: string | null,
  ) => {
    setProfile(authedProfile)
    setSelectedSubject('ทั้งหมด')
    const formatted = formatStreakNotice(streakNotice)
    if (formatted) addToast(formatted, 'info')
    await loadWorkspaceDataForUser(authedProfile.id)
  }

  const handleSignOut = async () => {
    try {
      await signOutAccount()
      setProfile(null)
      setTasks([])
      setHabits([])
      setSelectedSubject('ทั้งหมด')
      addToast(t.toastSignedOut, 'info')
    } catch (err) {
      addToast(
        err instanceof Error ? err.message : 'ไม่สามารถออกจากระบบได้',
        'error',
      )
    }
  }

  // Study Tasks Handlers
  const handleAddTask = async (input: TaskInput) => {
    if (!profile) return
    try {
      const created = await createUserTask(profile.id, input)
      setTasks((prev) => [created, ...prev])
      addToast(t.toastTaskAdded(getSubjectDisplayName(created.subject, lang)))
    } catch (err) {
      addToast(
        err instanceof Error ? err.message : 'ไม่สามารถเพิ่มรายการได้',
        'error',
      )
      throw err
    }
  }

  const handleToggleTask = async (task: StudyTask) => {
    if (!profile) return
    const nextCompleted = !task.is_completed
    setTasks((prev) =>
      prev.map((item) =>
        item.id === task.id
          ? {
              ...item,
              is_completed: nextCompleted,
              completed_at: nextCompleted ? new Date().toISOString() : null,
            }
          : item,
      ),
    )

    try {
      const updated = await toggleUserTask(profile.id, task.id, nextCompleted)
      setTasks((prev) =>
        prev.map((item) => (item.id === updated.id ? updated : item)),
      )
    } catch (err) {
      setTasks((prev) =>
        prev.map((item) => (item.id === task.id ? task : item)),
      )
      addToast(
        err instanceof Error ? err.message : 'ไม่สามารถอัปเดตสถานะได้',
        'error',
      )
    }
  }

  const handleSaveEditedTask = async (taskId: string, input: TaskInput) => {
    if (!profile) return
    const updated = await updateUserTask(profile.id, taskId, input)
    setTasks((prev) =>
      prev.map((item) => (item.id === updated.id ? updated : item)),
    )
    addToast(t.toastTaskUpdated)
  }

  const handleDeleteTask = async (task: StudyTask) => {
    if (!profile) return
    const previous = tasks
    setTasks((prev) => prev.filter((item) => item.id !== task.id))
    try {
      await deleteUserTask(profile.id, task.id)
      addToast(t.toastTaskDeleted, 'info')
    } catch (err) {
      setTasks(previous)
      addToast(
        err instanceof Error ? err.message : 'ไม่สามารถลบรายการได้',
        'error',
      )
    }
  }

  const handleSeedStarterTasks = async () => {
    if (!profile) return
    try {
      const created = await seedStarterTasksForUser(profile.id)
      setTasks((prev) => [...created, ...prev])
      addToast(t.toastStarterTasksAdded)
    } catch (err) {
      addToast(
        err instanceof Error ? err.message : 'ไม่สามารถเพิ่มตัวอย่างได้',
        'error',
      )
    }
  }

  // Daily Habits Handlers
  const handleAddHabit = async (input: HabitInput) => {
    if (!profile) return
    try {
      const created = await createUserDailyHabit(profile.id, input)
      setHabits((prev) => [...prev, created])
      addToast(t.toastHabitAdded(created.title))
    } catch (err) {
      addToast(
        err instanceof Error ? err.message : 'ไม่สามารถเพิ่มกิจวัตรได้',
        'error',
      )
      throw err
    }
  }

  const handleToggleHabitDate = async (habit: DailyHabit, dateStr: string) => {
    if (!profile) return
    const exists = habit.completed_dates.includes(dateStr)
    const nextDates = exists
      ? habit.completed_dates.filter((d) => d !== dateStr)
      : [...habit.completed_dates, dateStr]

    // Optimistic update so overlaid chart & progress update instantaneously
    setHabits((prev) =>
      prev.map((item) =>
        item.id === habit.id
          ? { ...item, completed_dates: nextDates }
          : item,
      ),
    )

    try {
      const updated = await toggleUserDailyHabitDate(
        profile.id,
        habit.id,
        nextDates,
      )
      setHabits((prev) =>
        prev.map((item) => (item.id === updated.id ? updated : item)),
      )
    } catch (err) {
      setHabits((prev) =>
        prev.map((item) => (item.id === habit.id ? habit : item)),
      )
      addToast(
        err instanceof Error ? err.message : 'ไม่สามารถอัปเดตกิจวัตรได้',
        'error',
      )
    }
  }

  const handleDeleteHabit = async (habit: DailyHabit) => {
    if (!profile) return
    const previous = habits
    setHabits((prev) => prev.filter((item) => item.id !== habit.id))
    try {
      await deleteUserDailyHabit(profile.id, habit.id)
      addToast(t.toastHabitDeleted, 'info')
    } catch (err) {
      setHabits(previous)
      addToast(
        err instanceof Error ? err.message : 'ไม่สามารถลบกิจวัตรได้',
        'error',
      )
    }
  }

  const handleSeedStarterHabits = async () => {
    if (!profile) return
    try {
      const created = await seedStarterDailyHabits(profile.id, lang)
      setHabits((prev) => [...prev, ...created])
      addToast(t.toastStarterHabitsAdded)
    } catch (err) {
      addToast(
        err instanceof Error ? err.message : 'ไม่สามารถเพิ่มตัวอย่างกิจวัตรได้',
        'error',
      )
    }
  }

  const handleSaveDisplayName = async (nextName: string) => {
    if (!profile) return
    const saved = await updateProfileDisplayName(profile.id, nextName)
    setProfile((prev) => (prev ? { ...prev, display_name: saved } : prev))
    addToast(t.toastNameUpdated)
  }

  const handleInstallPwa = async () => {
    const accepted = await promptInstall()
    if (accepted) {
      addToast(t.toastPwaInstalled)
    }
  }

  const existingSubjects = useMemo(
    () => Array.from(new Set(tasks.map((task) => task.subject).filter(Boolean))),
    [tasks],
  )

  return (
    <div className="relative min-h-dvh">
      <NatureBackground background={currentBackground} />

      {isAuthChecking ? (
        <div className="flex min-h-dvh items-center justify-center px-4">
          <div className="glass-panel flex items-center gap-3 rounded-2xl px-5 py-3.5 text-sm font-medium text-[#2f3437] dark:text-[#eceeed]">
            <Loader2 className="h-4 w-4 animate-spin text-[#2e483b] dark:text-[#68b58f]" />
            <span>{t.loadingWorkspace}</span>
          </div>
        </div>
      ) : !profile ? (
        <AuthScreen onAuthenticated={handleAuthenticated} />
      ) : (
        <div className="flex min-h-dvh flex-col">
          <Header
            profile={profile}
            surfaceMode={surfaceMode}
            canInstallPwa={canInstall}
            onInstallPwa={handleInstallPwa}
            onToggleSurfaceMode={handleToggleSurfaceMode}
            onOpenProfileModal={() => setProfileModalOpen(true)}
            onSignOut={handleSignOut}
          />

          <main className="mx-auto w-full max-w-5xl flex-1 space-y-5 px-4 py-6 sm:px-6 sm:py-8 safe-bottom">
            {/* Notion-style Minimalist Page Title Strip */}
            <div className="animate-fade-up flex flex-col justify-between gap-2 px-1 sm:flex-row sm:items-end">
              <div>
                <p className="text-xs font-medium text-white/85 drop-shadow-xs lg:hidden">
                  {formatFullDate(lang)}
                </p>
                <h1 className="text-2xl font-semibold tracking-tight text-white drop-shadow-sm sm:text-3xl">
                  {getGreeting(lang)}, {profile.display_name}
                </h1>
                <p className="mt-1 text-sm text-white/90 drop-shadow-xs">
                  {t.subtitleFocus}
                </p>
              </div>

              {!isSupabaseConfigured && (
                <span className="self-start rounded-full border border-white/25 bg-black/35 px-3 py-1 text-[11px] font-medium text-white/90 backdrop-blur-md sm:self-auto">
                  {t.previewModeBadge}
                </span>
              )}
            </div>

            {/* Mobile PWA Install Banner */}
            {canInstall && (
              <div className="glass-panel flex items-center justify-between gap-3 rounded-2xl px-4 py-3 sm:hidden">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[#2f3437] dark:text-[#eceeed]">
                    {t.installBannerTitle}
                  </p>
                  <p className="text-[11px] text-[#6b6f76] dark:text-[#a4aaa7]">
                    {t.installBannerSub}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleInstallPwa}
                  className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-[#2e483b] px-3 py-1.5 text-xs font-medium text-white dark:bg-[#3f765b] cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>{t.installShort}</span>
                </button>
              </div>
            )}

            {/* Dashboard: Donut Chart + Progress Bar + Overlaid Comparison Chart */}
            <div className="animate-fade-up">
              <ProgressOverview
                tasks={tasks}
                habits={habits}
                surfaceMode={surfaceMode}
                selectedSubject={selectedSubject}
                onSelectSubject={setSelectedSubject}
              />
            </div>

            {/* Daily Habits Section */}
            <div className="animate-fade-up">
              <DailyHabitsCard
                habits={habits}
                isLoading={isLoadingHabits}
                surfaceMode={surfaceMode}
                onAddHabit={handleAddHabit}
                onToggleHabitDate={handleToggleHabitDate}
                onDeleteHabit={handleDeleteHabit}
                onSeedStarterHabits={handleSeedStarterHabits}
              />
            </div>

            {/* Study Planner Tasks Workspace */}
            <div className="animate-fade-up">
              <TaskList
                tasks={tasks}
                isLoading={isLoadingTasks}
                surfaceMode={surfaceMode}
                selectedSubject={selectedSubject}
                onSelectSubject={setSelectedSubject}
                onAddTask={handleAddTask}
                onToggleTask={handleToggleTask}
                onEditTask={setEditingTask}
                onDeleteTask={handleDeleteTask}
                onSeedStarterTasks={handleSeedStarterTasks}
              />
            </div>

            {/* Daily Nature Scene Footer */}
            <NatureSceneFooter
              background={currentBackground}
              isDaily={activeBgIndex === dailyBgIndex}
              surfaceMode={surfaceMode}
              onNextScene={() =>
                setActiveBgIndex(
                  (prev) => (prev + 1) % NATURE_BACKGROUNDS.length,
                )
              }
              onResetDaily={() => setActiveBgIndex(dailyBgIndex)}
              onToggleSurfaceMode={handleToggleSurfaceMode}
            />
          </main>
        </div>
      )}

      {/* Modals */}
      {editingTask && (
        <EditTaskModal
          task={editingTask}
          existingSubjects={existingSubjects}
          onSave={handleSaveEditedTask}
          onClose={() => setEditingTask(null)}
        />
      )}

      {profile && profileModalOpen && (
        <EditProfileModal
          profile={profile}
          onSaveDisplayName={handleSaveDisplayName}
          onClose={() => setProfileModalOpen(false)}
        />
      )}

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </div>
  )
}

export default App
