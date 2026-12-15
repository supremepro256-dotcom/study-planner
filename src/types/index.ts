export type MembershipTier = 'free' | 'plus' | 'pro'

export type MembershipBillingCycle = 'daily' | 'weekly'

export type GrammarModeId =
  | 'conversation'
  | 'grammar'
  | 'vocabulary'
  | 'spot_error'
  | 'reading_passage'

export type ProfileModalTab = 'profile' | 'quests' | 'membership'

export interface UserProfile {
  id: string
  email: string
  display_name: string
  avatar_url?: string | null
  friend_code: string
  streak_count: number
  login_streak: number
  longest_streak: number
  study_progress: number
  credits: number
  gems: number
  emeralds: number
  gem_exchange_date?: string | null
  gem_exchange_count?: number
  emerald_exchange_date?: string | null
  emerald_exchange_count?: number
  daily_habit_slots: number
  membership_tier: MembershipTier
  membership_billing_cycle?: MembershipBillingCycle | null
  membership_expires_at?: string | null
  membership_auto_renew: boolean
  unlocked_grammar_modes: GrammarModeId[]
  xo_quota_date?: string | null
  xo_5x_free_used?: number
  xo_10x_free_used?: number
  xo_5x_bonus_quota?: number
  xo_10x_bonus_quota?: number
  last_daily_credit_date?: string | null
  unlocked_achievements?: string[]
  is_admin: boolean
  last_login_date: string | null
  created_at?: string
  updated_at?: string
}

export interface ProfileEconomySnapshot {
  credits: number
  gems: number
  emeralds: number
  gem_exchange_date: string | null
  gem_exchange_count: number
  emerald_exchange_date: string | null
  emerald_exchange_count: number
  daily_habit_slots: number
  membership_tier: MembershipTier
  membership_billing_cycle: MembershipBillingCycle | null
  membership_expires_at: string | null
  membership_auto_renew: boolean
  unlocked_grammar_modes: GrammarModeId[]
  xo_quota_date: string | null
  xo_5x_free_used: number
  xo_10x_free_used: number
  xo_5x_bonus_quota: number
  xo_10x_bonus_quota: number
  last_daily_credit_date: string | null
  unlocked_achievements: string[]
  login_streak?: number
  is_admin?: boolean
}

export interface RedeemCodeRecord {
  id: string
  code: string
  reward_credits: number
  reward_gems: number
  reward_emeralds: number
  max_uses: number
  used_count: number
  expires_at: string | null
  created_by?: string | null
  created_at: string
}

export interface AdminUserSummary {
  id: string
  email: string
  display_name: string
  avatar_url: string | null
  friend_code: string
  credits: number
  gems: number
  emeralds: number
  membership_tier: MembershipTier
  login_streak: number
  is_admin: boolean
  created_at: string | null
}

export type QuestPeriodType = 'daily' | 'weekly'

export interface QuestProgressRecord {
  period_type: QuestPeriodType
  period_key: string
  xo_plays: number
  science_plays: number
  science_qualified_wins: number
  chat_messages: number
  habit_gt60_days: string[]
  reward_claimed: boolean
  claimed_at?: string | null
}

export interface QuestSnapshot {
  daily: QuestProgressRecord
  weekly: QuestProgressRecord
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

export type HabitRoutineType = 'basic' | 'personal'

export interface DailyHabit {
  id: string
  user_id: string
  title: string
  icon: string
  routine_type?: HabitRoutineType
  completed_dates: string[]
  created_at: string
  updated_at: string
}

export interface HabitInput {
  title: string
  icon?: string
  routine_type?: HabitRoutineType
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

export type AppSection = 'planner' | 'minigame' | 'admin'

export type MiniGameTab = 'xo' | 'science' | 'grammar' | 'shop'

export type RealtimeConnectionState = 'connecting' | 'connected' | 'reconnecting'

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

export type ScienceSubject = 'physics' | 'chemistry' | 'biology'

export type ScienceDifficulty = 'easy' | 'medium' | 'hard' | 'special'

export type ScienceMultiplier = 1 | 2 | 3

export interface ScienceQuestion {
  id: string
  subject: ScienceSubject
  difficulty: ScienceDifficulty
  question: string
  options: string[]
  correct_index: number
  explanation: string
}

export interface ScienceAnswerEntry {
  q_index: number
  choice_index: number
  is_correct: boolean
  elapsed_ms: number
}

export type ScienceGameStatus = 'waiting' | 'playing' | 'finished' | 'cancelled'

export type ScienceEndReason = 'win' | 'draw' | 'forfeit' | 'cancelled'

export interface ScienceGame {
  id: string
  subject: ScienceSubject
  difficulty: ScienceDifficulty
  player_a_id: string
  player_b_id: string | null
  stake: number
  payout: number
  player1_multiplier: ScienceMultiplier
  player2_multiplier: ScienceMultiplier
  question_ids: string[]
  current_question_index: number
  question_timeout_seconds: number
  question_started_at: string | null
  round_completed_at: string | null
  player_a_score: number
  player_b_score: number
  player_a_total_ms: number
  player_b_total_ms: number
  player_a_answers: ScienceAnswerEntry[]
  player_b_answers: ScienceAnswerEntry[]
  status: ScienceGameStatus
  winner_id: string | null
  end_reason: ScienceEndReason | null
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
