export interface UserProfile {
  id: string
  email: string
  display_name: string
  avatar_url?: string | null
  friend_code: string
  streak_count: number
  longest_streak: number
  study_progress: number
  credits: number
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

export type FriendshipStatus = 'pending' | 'accepted' | 'rejected'

export interface FriendProfile {
  id: string
  display_name: string
  avatar_url?: string | null
  friend_code: string
  streak_count: number
  study_progress: number
}

export interface FriendRelation {
  friendship_id: string
  status: FriendshipStatus
  direction: 'incoming' | 'outgoing'
  created_at: string
  friend: FriendProfile
  unread_count: number
  last_message?: string | null
  last_message_at?: string | null
}

export type ChatMediaType = 'image' | 'video' | 'audio' | 'document'

export interface ChatMessage {
  id: string
  sender_id: string
  receiver_id: string
  content: string
  image_url?: string | null
  media_url?: string | null
  media_type?: ChatMediaType | null
  file_name?: string | null
  file_size?: number | null
  is_read: boolean
  is_edited?: boolean
  created_at: string
}

export type AppSection = 'planner' | 'minigame'

export type XoMultiplier = 1 | 2 | 3 | 5 | 10

export type XoSymbol = 'X' | 'O'

export type XoCell = '' | XoSymbol

export type XoGameStatus = 'waiting' | 'playing' | 'finished' | 'cancelled'

export type XoEndReason = 'win' | 'draw' | 'timeout' | 'forfeit' | 'cancelled'

export interface XoPlayerBrief {
  id: string
  display_name: string
  avatar_url?: string | null
  friend_code?: string | null
}

export interface XoGame {
  id: string
  player_x_id: string
  player_o_id: string | null
  multiplier: XoMultiplier
  stake: number
  payout: number
  board: XoCell[]
  current_turn: XoSymbol
  status: XoGameStatus
  winner_id: string | null
  winner_symbol: XoSymbol | 'DRAW' | null
  end_reason: XoEndReason | null
  turn_timeout_seconds: number
  turn_started_at: string | null
  move_count: number
  credits_deducted: boolean
  settled: boolean
  created_at: string
  updated_at: string
  finished_at: string | null
}

export type TaskFilterStatus = 'all' | 'pending' | 'completed'

export type TaskViewMode = 'grouped' | 'list'

export type SurfaceMode = 'glass' | 'solid'

export type BackgroundMode = 'photo' | 'video' | 'static'

export type VideoQuality = '1080p' | '4k'

export type PomodoroSoundId =
  | 'soft-chime'
  | 'digital-bell'
  | 'calm-piano'
  | 'bright-alert'
  | 'classic-alarm'

export type ThemeMode = 'light' | 'dark'

export type Language = 'th' | 'en'

export interface ToastMessage {
  id: string
  type: 'success' | 'error' | 'info'
  message: string
}
