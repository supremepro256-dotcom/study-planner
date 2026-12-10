export interface UserProfile {
  id: string
  email: string
  display_name: string
  streak_count: number
  longest_streak: number
  last_login_date: string | null
  created_at?: string
  updated_at?: string
}

export interface StudyTask {
  id: string
  user_id: string
  title: string
  subject: string
  notes: string
  due_date: string | null
  is_completed: boolean
  completed_at: string | null
  created_at: string
  updated_at: string
}

export interface TaskInput {
  title: string
  subject: string
  notes?: string
  due_date?: string | null
}

export interface DailyHabit {
  id: string
  user_id: string
  title: string
  icon: string
  completed_dates: string[]
  created_at: string
  updated_at: string
}

export interface HabitInput {
  title: string
  icon?: string
}

export type TaskFilterStatus = 'all' | 'pending' | 'completed'

export type TaskViewMode = 'grouped' | 'list'

export type SurfaceMode = 'glass' | 'solid'

export type ThemeMode = 'light' | 'dark'

export type Language = 'th' | 'en'

export interface ToastMessage {
  id: string
  type: 'success' | 'error' | 'info'
  message: string
}
