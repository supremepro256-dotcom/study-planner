import { createContext, useContext } from 'react'
import type { TranslationDict } from '../lib/i18n'
import type { BackgroundMode, Language, ThemeMode, VideoQuality } from '../types'

export const DEFAULT_BG_BRIGHTNESS = 115
export const MIN_BG_BRIGHTNESS = 50
export const MAX_BG_BRIGHTNESS = 150
export const DEFAULT_CARD_OPACITY = 70
export const DEFAULT_VIDEO_QUALITY: VideoQuality = '1080p'
export const DEFAULT_VIDEO_SOUND_VOLUME = 45

export interface PreferencesContextValue {
  theme: ThemeMode
  isDark: boolean
  toggleTheme: () => void
  setTheme: (next: ThemeMode) => void
  lang: Language
  toggleLang: () => void
  setLang: (next: Language) => void
  t: TranslationDict
  // Display Settings & Ambient Nature Videos
  backgroundMode: BackgroundMode
  setBackgroundMode: (next: BackgroundMode) => void
  isReduceMotion: boolean
  setReduceMotion: (enabled: boolean) => void
  showReduceMotionInMainSettings: boolean
  setShowReduceMotionInMainSettings: (show: boolean) => void
  videoSoundEnabled: boolean
  setVideoSoundEnabled: (enabled: boolean) => void
  videoSoundVolume: number
  setVideoSoundVolume: (value: number) => void
  selectedVideoId: string
  setSelectedVideoId: (id: string) => void
  selectRandomVideo: () => void
  videoQuality: VideoQuality
  setVideoQuality: (next: VideoQuality) => void
  backgroundBrightness: number
  setBackgroundBrightness: (value: number) => void
  cardOpacity: number
  setCardOpacity: (value: number) => void
  resetDisplaySettings: () => void
}

export const PreferencesContext =
  createContext<PreferencesContextValue | null>(null)

export function usePreferences(): PreferencesContextValue {
  const ctx = useContext(PreferencesContext)
  if (!ctx) {
    throw new Error('usePreferences must be used within PreferencesProvider')
  }
  return ctx
}
