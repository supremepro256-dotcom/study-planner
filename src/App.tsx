import { Download, Loader2 } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { AuthScreen } from './components/AuthScreen'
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
import { usePwaInstall } from './hooks/usePwaInstall'
import {
  createUserTask,
  deleteUserTask,
  fetchUserTasks,
  getInitialSessionProfile,
  seedStarterTasksForUser,
  signOutAccount,
  toggleUserTask,
  updateProfileDisplayName,
  updateUserTask,
} from './lib/dataService'
import { formatThaiFullDate, getThaiGreeting } from './lib/date'
import { getDailyBackgroundIndex } from './lib/natureBackgrounds'
import { isSupabaseConfigured, supabase } from './lib/supabase'
import type {
  StudyTask,
  SurfaceMode,
  TaskInput,
  ToastMessage,
  UserProfile,
} from './types'

const SURFACE_MODE_KEY = 'study_planner_surface_mode_v1'

export function App() {
  const dailyBgIndex = getDailyBackgroundIndex()
  const [activeBgIndex, setActiveBgIndex] = useState<number>(dailyBgIndex)
  const [profile, setProfile] = useState<UserProfile | null>(null)
  const [tasks, setTasks] = useState<StudyTask[]>([])
  const [isAuthChecking, setIsAuthChecking] = useState(true)
  const [isLoadingTasks, setIsLoadingTasks] = useState(false)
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

  const loadTasksForUser = useCallback(
    async (userId: string) => {
      setIsLoadingTasks(true)
      try {
        const list = await fetchUserTasks(userId)
        setTasks(list)
      } catch (err) {
        addToast(
          err instanceof Error ? err.message : 'ไม่สามารถโหลดรายการอ่านหนังสือได้',
          'error',
        )
      } finally {
        setIsLoadingTasks(false)
      }
    },
    [addToast],
  )

  // Initial session + streak check
  useEffect(() => {
    let active = true

    async function bootstrap() {
      try {
        const { profile: initialProfile, streakNotice } =
          await getInitialSessionProfile()
        if (!active) return
        setProfile(initialProfile)
        if (initialProfile) {
          if (streakNotice) {
            addToast(streakNotice, 'info')
          }
          await loadTasksForUser(initialProfile.id)
        }
      } catch (err) {
        if (active) {
          addToast(
            err instanceof Error ? err.message : 'ไม่สามารถตรวจสอบสถานะผู้ใช้ได้',
            'error',
          )
        }
      } finally {
        if (active) setIsAuthChecking(false)
      }
    }

    bootstrap()

    // Listen to Supabase auth sign-out events across tabs
    if (isSupabaseConfigured && supabase) {
      const {
        data: { subscription },
      } = supabase.auth.onAuthStateChange((event) => {
        if (event === 'SIGNED_OUT') {
          setProfile(null)
          setTasks([])
          setSelectedSubject('ทั้งหมด')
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
  }, [addToast, loadTasksForUser])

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
    if (streakNotice) {
      addToast(streakNotice, 'info')
    }
    await loadTasksForUser(authedProfile.id)
  }

  const handleSignOut = async () => {
    try {
      await signOutAccount()
      setProfile(null)
      setTasks([])
      setSelectedSubject('ทั้งหมด')
      addToast('ออกจากระบบเรียบร้อยแล้ว', 'info')
    } catch (err) {
      addToast(
        err instanceof Error ? err.message : 'ไม่สามารถออกจากระบบได้',
        'error',
      )
    }
  }

  const handleAddTask = async (input: TaskInput) => {
    if (!profile) return
    try {
      const created = await createUserTask(profile.id, input)
      setTasks((prev) => [created, ...prev])
      addToast(`เพิ่มรายการในวิชา "${created.subject}" แล้ว`)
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
    // Optimistic update for snappy Notion-like feel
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
      // Revert on failure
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
    addToast('บันทึกการแก้ไขรายการเรียบร้อยแล้ว')
  }

  const handleDeleteTask = async (task: StudyTask) => {
    if (!profile) return
    const previous = tasks
    setTasks((prev) => prev.filter((item) => item.id !== task.id))
    try {
      await deleteUserTask(profile.id, task.id)
      addToast('ลบรายการเรียบร้อยแล้ว', 'info')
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
      addToast('เพิ่มตัวอย่างแผนการอ่านเรียบร้อยแล้ว')
    } catch (err) {
      addToast(
        err instanceof Error ? err.message : 'ไม่สามารถเพิ่มตัวอย่างได้',
        'error',
      )
    }
  }

  const handleSaveDisplayName = async (nextName: string) => {
    if (!profile) return
    const saved = await updateProfileDisplayName(profile.id, nextName)
    setProfile((prev) => (prev ? { ...prev, display_name: saved } : prev))
    addToast('อัปเดตชื่อแสดงผลเรียบร้อยแล้ว')
  }

  const handleInstallPwa = async () => {
    const accepted = await promptInstall()
    if (accepted) {
      addToast('ติดตั้ง Study Planner ลงหน้าจอหลักเรียบร้อยแล้ว')
    }
  }

  const existingSubjects = useMemo(
    () => Array.from(new Set(tasks.map((t) => t.subject).filter(Boolean))),
    [tasks],
  )

  return (
    <div className="relative min-h-dvh">
      <NatureBackground background={currentBackground} />

      {isAuthChecking ? (
        <div className="flex min-h-dvh items-center justify-center px-4">
          <div className="glass-panel flex items-center gap-3 rounded-2xl px-5 py-3.5 text-sm font-medium text-[#2f3437]">
            <Loader2 className="h-4 w-4 animate-spin text-[#2e483b]" />
            <span>กำลังเตรียมพื้นที่อ่านหนังสือ...</span>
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
                <p className="text-xs font-medium text-white/85 drop-shadow-xs md:hidden">
                  {formatThaiFullDate()}
                </p>
                <h1 className="text-2xl font-semibold tracking-tight text-white drop-shadow-sm sm:text-3xl">
                  {getThaiGreeting()}, {profile.display_name}
                </h1>
                <p className="mt-1 text-sm text-white/90 drop-shadow-xs">
                  ค่อยๆ โฟกัสกับเป้าหมายการอ่านหนังสือวันนี้ทีละขั้น
                </p>
              </div>

              {!isSupabaseConfigured && (
                <span className="self-start rounded-full border border-white/25 bg-black/30 px-3 py-1 text-[11px] font-medium text-white/90 backdrop-blur-md sm:self-auto">
                  โหมดทดลองบนเครื่อง (รอตั้งค่า .env)
                </span>
              )}
            </div>

            {/* Mobile PWA Install Banner (shown only on Android/Chrome when installable) */}
            {canInstall && (
              <div className="glass-panel flex items-center justify-between gap-3 rounded-2xl px-4 py-3 sm:hidden">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[#2f3437]">
                    ติดตั้ง Study Planner เป็นแอปบนมือถือ
                  </p>
                  <p className="text-[11px] text-[#6b6f76]">
                    เปิดใช้งานเต็มจอได้รวดเร็วเหมือนแอปจริง
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleInstallPwa}
                  className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-[#2e483b] px-3 py-1.5 text-xs font-medium text-white cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>ติดตั้ง</span>
                </button>
              </div>
            )}

            {/* Real-time Donut Chart + Progress Bar */}
            <div className="animate-fade-up">
              <ProgressOverview
                tasks={tasks}
                surfaceMode={surfaceMode}
                selectedSubject={selectedSubject}
                onSelectSubject={setSelectedSubject}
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
            {/* Daily Nature Scene Footer (non-overlapping on both desktop & mobile) */}
            <NatureSceneFooter
              background={currentBackground}
              isDaily={activeBgIndex === dailyBgIndex}
              surfaceMode={surfaceMode}
              onNextScene={() =>
                setActiveBgIndex((prev) => (prev + 1) % NATURE_BACKGROUNDS.length)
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
