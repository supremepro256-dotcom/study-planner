import {
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import {
  AMBIENT_NATURE_VIDEOS,
  DEFAULT_AMBIENT_VIDEO_ID,
  getRandomAmbientVideoId,
} from '../lib/ambientVideos'
import { translations } from '../lib/i18n'
import type { BackgroundMode, Language, ThemeMode, VideoQuality } from '../types'
import {
  DEFAULT_BG_BRIGHTNESS,
  DEFAULT_CARD_OPACITY,
  DEFAULT_VIDEO_QUALITY,
  DEFAULT_VIDEO_SOUND_VOLUME,
  MAX_BG_BRIGHTNESS,
  MIN_BG_BRIGHTNESS,
  PreferencesContext,
  type PreferencesContextValue,
} from './preferencesStore'

const THEME_STORAGE_KEY = 'study_planner_theme_v1'
const LANG_STORAGE_KEY = 'study_planner_lang_v1'
const BG_MODE_STORAGE_KEY = 'study_planner_bg_mode_v1'
const LAST_ACTIVE_BG_MODE_KEY = 'study_planner_last_active_bg_mode_v1'
const SHOW_REDUCE_MOTION_BTN_KEY = 'study_planner_show_reduce_motion_btn_v1'
const VIDEO_SOUND_ENABLED_KEY = 'study_planner_video_sound_enabled_v1'
const VIDEO_SOUND_VOLUME_KEY = 'study_planner_video_sound_volume_v1'
const VIDEO_ID_STORAGE_KEY = 'study_planner_ambient_video_id_v1'
const VIDEO_QUALITY_STORAGE_KEY = 'study_planner_ambient_video_quality_v1'
const BG_BRIGHTNESS_STORAGE_KEY = 'study_planner_bg_brightness_v2'
const CARD_OPACITY_STORAGE_KEY = 'study_planner_card_opacity_v1'

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Math.round(value)))
}

function getInitialTheme(): ThemeMode {
  try {
    const saved = window.localStorage.getItem(THEME_STORAGE_KEY)
    if (saved === 'dark' || saved === 'light') return saved
  } catch {
    // ignore storage access issues
  }
  return 'light'
}

function getInitialLanguage(): Language {
  try {
    const saved = window.localStorage.getItem(LANG_STORAGE_KEY)
    if (saved === 'en' || saved === 'th') return saved
  } catch {
    // ignore storage access issues
  }
  return 'th'
}

function getInitialBackgroundMode(): BackgroundMode {
  try {
    const saved = window.localStorage.getItem(BG_MODE_STORAGE_KEY)
    if (saved === 'photo' || saved === 'video' || saved === 'static') {
      return saved
    }
  } catch {
    // ignore storage access issues
  }
  return 'photo'
}

function getInitialLastActiveBgMode(): 'photo' | 'video' {
  try {
    const saved = window.localStorage.getItem(LAST_ACTIVE_BG_MODE_KEY)
    if (saved === 'photo' || saved === 'video') return saved
  } catch {
    // ignore storage access issues
  }
  return 'photo'
}

function getInitialShowReduceMotionInMainSettings(): boolean {
  try {
    return window.localStorage.getItem(SHOW_REDUCE_MOTION_BTN_KEY) === 'true'
  } catch {
    // ignore storage access issues
  }
  return false
}

function getInitialVideoSoundEnabled(): boolean {
  try {
    return window.localStorage.getItem(VIDEO_SOUND_ENABLED_KEY) === 'true'
  } catch {
    // ignore storage access issues
  }
  // Default OFF so opening the app never startles the user with sudden sound
  return false
}

function getInitialVideoSoundVolume(): number {
  try {
    const raw = window.localStorage.getItem(VIDEO_SOUND_VOLUME_KEY)
    if (raw !== null) {
      const parsed = Number(raw)
      if (!Number.isNaN(parsed)) return clamp(parsed, 0, 100)
    }
  } catch {
    // ignore storage access issues
  }
  return DEFAULT_VIDEO_SOUND_VOLUME
}

function getInitialVideoId(): string {
  try {
    const saved = window.localStorage.getItem(VIDEO_ID_STORAGE_KEY)
    if (saved && AMBIENT_NATURE_VIDEOS.some((v) => v.id === saved)) {
      return saved
    }
  } catch {
    // ignore storage access issues
  }
  return DEFAULT_AMBIENT_VIDEO_ID
}

function getInitialVideoQuality(): VideoQuality {
  try {
    const saved = window.localStorage.getItem(VIDEO_QUALITY_STORAGE_KEY)
    if (saved === '1080p' || saved === '4k') {
      return saved
    }
  } catch {
    // ignore storage access issues
  }
  return DEFAULT_VIDEO_QUALITY
}

function getInitialBrightness(): number {
  try {
    const raw = window.localStorage.getItem(BG_BRIGHTNESS_STORAGE_KEY)
    if (raw !== null) {
      const parsed = Number(raw)
      if (!Number.isNaN(parsed)) {
        return clamp(parsed, MIN_BG_BRIGHTNESS, MAX_BG_BRIGHTNESS)
      }
    }
  } catch {
    // ignore storage access issues
  }
  return DEFAULT_BG_BRIGHTNESS
}

function getInitialCardOpacity(): number {
  try {
    const raw = window.localStorage.getItem(CARD_OPACITY_STORAGE_KEY)
    if (raw !== null) {
      const parsed = Number(raw)
      if (!Number.isNaN(parsed)) return clamp(parsed, 35, 95)
    }
  } catch {
    // ignore storage access issues
  }
  return DEFAULT_CARD_OPACITY
}

export function PreferencesProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<ThemeMode>(getInitialTheme)
  const [lang, setLangState] = useState<Language>(getInitialLanguage)
  const [backgroundMode, setBackgroundModeState] = useState<BackgroundMode>(
    getInitialBackgroundMode,
  )
  const lastActiveBgModeRef = useRef<'photo' | 'video'>(
    getInitialLastActiveBgMode(),
  )
  const [
    showReduceMotionInMainSettings,
    setShowReduceMotionInMainSettingsState,
  ] = useState<boolean>(getInitialShowReduceMotionInMainSettings)
  const [videoSoundEnabled, setVideoSoundEnabledState] = useState<boolean>(
    getInitialVideoSoundEnabled,
  )
  const [videoSoundVolume, setVideoSoundVolumeState] = useState<number>(
    getInitialVideoSoundVolume,
  )
  const [selectedVideoId, setSelectedVideoIdState] =
    useState<string>(getInitialVideoId)
  const [videoQuality, setVideoQualityState] = useState<VideoQuality>(
    getInitialVideoQuality,
  )
  const [backgroundBrightness, setBackgroundBrightnessState] =
    useState<number>(getInitialBrightness)
  const [cardOpacity, setCardOpacityState] = useState<number>(
    getInitialCardOpacity,
  )

  useEffect(() => {
    const root = document.documentElement
    root.classList.toggle('dark', theme === 'dark')
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, theme)
    } catch {
      // ignore storage errors
    }
    const metaTheme = document.querySelector('meta[name="theme-color"]')
    if (metaTheme) {
      metaTheme.setAttribute('content', theme === 'dark' ? '#171b1a' : '#2e483b')
    }
  }, [theme])

  useEffect(() => {
    document.documentElement.lang = lang
    document.title = translations[lang].pageTitle
    try {
      window.localStorage.setItem(LANG_STORAGE_KEY, lang)
    } catch {
      // ignore storage errors
    }
  }, [lang])

  useEffect(() => {
    document.documentElement.classList.toggle(
      'reduce-motion',
      backgroundMode === 'static',
    )
    if (backgroundMode === 'photo' || backgroundMode === 'video') {
      lastActiveBgModeRef.current = backgroundMode
      try {
        window.localStorage.setItem(LAST_ACTIVE_BG_MODE_KEY, backgroundMode)
      } catch {
        // ignore storage errors
      }
    }
    try {
      window.localStorage.setItem(BG_MODE_STORAGE_KEY, backgroundMode)
    } catch {
      // ignore storage errors
    }
  }, [backgroundMode])

  useEffect(() => {
    try {
      window.localStorage.setItem(
        SHOW_REDUCE_MOTION_BTN_KEY,
        String(showReduceMotionInMainSettings),
      )
    } catch {
      // ignore storage errors
    }
  }, [showReduceMotionInMainSettings])

  useEffect(() => {
    try {
      window.localStorage.setItem(
        VIDEO_SOUND_ENABLED_KEY,
        String(videoSoundEnabled),
      )
    } catch {
      // ignore storage errors
    }
  }, [videoSoundEnabled])

  useEffect(() => {
    try {
      window.localStorage.setItem(
        VIDEO_SOUND_VOLUME_KEY,
        String(videoSoundVolume),
      )
    } catch {
      // ignore storage errors
    }
  }, [videoSoundVolume])

  useEffect(() => {
    try {
      window.localStorage.setItem(VIDEO_ID_STORAGE_KEY, selectedVideoId)
    } catch {
      // ignore storage errors
    }
  }, [selectedVideoId])

  useEffect(() => {
    try {
      window.localStorage.setItem(VIDEO_QUALITY_STORAGE_KEY, videoQuality)
    } catch {
      // ignore storage errors
    }
  }, [videoQuality])

  useEffect(() => {
    try {
      window.localStorage.setItem(
        BG_BRIGHTNESS_STORAGE_KEY,
        String(backgroundBrightness),
      )
    } catch {
      // ignore storage errors
    }
  }, [backgroundBrightness])

  useEffect(() => {
    const rootStyle = document.documentElement.style
    const alpha = cardOpacity / 100
    const darkAlpha = cardOpacity === DEFAULT_CARD_OPACITY ? 0.65 : alpha
    const headerAlpha = Math.max(0.32, Math.min(0.95, alpha - 0.02))
    const headerDarkAlpha = Math.max(0.32, Math.min(0.95, darkAlpha))
    const solidAlpha = Math.max(0.5, Math.min(0.96, alpha + 0.18))
    const solidDarkAlpha = Math.max(0.5, Math.min(0.96, darkAlpha + 0.21))

    rootStyle.setProperty('--card-opacity', alpha.toFixed(2))
    rootStyle.setProperty('--card-opacity-dark', darkAlpha.toFixed(2))
    rootStyle.setProperty('--card-opacity-header', headerAlpha.toFixed(2))
    rootStyle.setProperty(
      '--card-opacity-header-dark',
      headerDarkAlpha.toFixed(2),
    )
    rootStyle.setProperty('--card-opacity-solid', solidAlpha.toFixed(2))
    rootStyle.setProperty(
      '--card-opacity-solid-dark',
      solidDarkAlpha.toFixed(2),
    )

    try {
      window.localStorage.setItem(CARD_OPACITY_STORAGE_KEY, String(cardOpacity))
    } catch {
      // ignore storage errors
    }
  }, [cardOpacity])

  const setTheme = useCallback((next: ThemeMode) => setThemeState(next), [])
  const toggleTheme = useCallback(
    () => setThemeState((prev) => (prev === 'dark' ? 'light' : 'dark')),
    [],
  )

  const setLang = useCallback((next: Language) => setLangState(next), [])
  const toggleLang = useCallback(
    () => setLangState((prev) => (prev === 'th' ? 'en' : 'th')),
    [],
  )

  const setBackgroundMode = useCallback((next: BackgroundMode) => {
    setBackgroundModeState(next)
  }, [])

  const setReduceMotion = useCallback((enabled: boolean) => {
    if (enabled) {
      setBackgroundModeState('static')
    } else {
      setBackgroundModeState(lastActiveBgModeRef.current || 'photo')
    }
  }, [])

  const setShowReduceMotionInMainSettings = useCallback((show: boolean) => {
    setShowReduceMotionInMainSettingsState(show)
  }, [])

  const setVideoSoundEnabled = useCallback((enabled: boolean) => {
    setVideoSoundEnabledState(enabled)
  }, [])

  const setVideoSoundVolume = useCallback((value: number) => {
    setVideoSoundVolumeState(clamp(value, 0, 100))
  }, [])

  const setSelectedVideoId = useCallback((id: string) => {
    if (AMBIENT_NATURE_VIDEOS.some((v) => v.id === id)) {
      setSelectedVideoIdState(id)
    }
  }, [])

  const selectRandomVideo = useCallback(() => {
    setSelectedVideoIdState((prev) => getRandomAmbientVideoId(prev))
  }, [])

  const setVideoQuality = useCallback((next: VideoQuality) => {
    setVideoQualityState(next)
  }, [])

  const setBackgroundBrightness = useCallback((value: number) => {
    setBackgroundBrightnessState(
      clamp(value, MIN_BG_BRIGHTNESS, MAX_BG_BRIGHTNESS),
    )
  }, [])

  const setCardOpacity = useCallback((value: number) => {
    setCardOpacityState(clamp(value, 35, 95))
  }, [])

  const resetDisplaySettings = useCallback(() => {
    setBackgroundBrightnessState(DEFAULT_BG_BRIGHTNESS)
    setCardOpacityState(DEFAULT_CARD_OPACITY)
  }, [])

  const value = useMemo<PreferencesContextValue>(
    () => ({
      theme,
      isDark: theme === 'dark',
      toggleTheme,
      setTheme,
      lang,
      toggleLang,
      setLang,
      t: translations[lang],
      backgroundMode,
      setBackgroundMode,
      isReduceMotion: backgroundMode === 'static',
      setReduceMotion,
      showReduceMotionInMainSettings,
      setShowReduceMotionInMainSettings,
      videoSoundEnabled,
      setVideoSoundEnabled,
      videoSoundVolume,
      setVideoSoundVolume,
      selectedVideoId,
      setSelectedVideoId,
      selectRandomVideo,
      videoQuality,
      setVideoQuality,
      backgroundBrightness,
      setBackgroundBrightness,
      cardOpacity,
      setCardOpacity,
      resetDisplaySettings,
    }),
    [
      theme,
      lang,
      toggleTheme,
      setTheme,
      toggleLang,
      setLang,
      backgroundMode,
      setBackgroundMode,
      setReduceMotion,
      showReduceMotionInMainSettings,
      setShowReduceMotionInMainSettings,
      videoSoundEnabled,
      setVideoSoundEnabled,
      videoSoundVolume,
      setVideoSoundVolume,
      selectedVideoId,
      setSelectedVideoId,
      selectRandomVideo,
      videoQuality,
      setVideoQuality,
      backgroundBrightness,
      setBackgroundBrightness,
      cardOpacity,
      setCardOpacity,
      resetDisplaySettings,
    ],
  )

  return (
    <PreferencesContext.Provider value={value}>
      {children}
    </PreferencesContext.Provider>
  )
}
