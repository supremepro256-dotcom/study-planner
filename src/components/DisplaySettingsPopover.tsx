import {
  BatteryCharging,
  Check,
  Film,
  Image as ImageIcon,
  Layers,
  Monitor,
  RotateCcw,
  Shuffle,
  SlidersHorizontal,
  Sparkles,
  SunMedium,
  X,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import {
  DEFAULT_BG_BRIGHTNESS,
  DEFAULT_CARD_OPACITY,
  usePreferences,
} from '../context/preferencesStore'
import { AMBIENT_NATURE_VIDEOS } from '../lib/ambientVideos'
import type { BackgroundMode, VideoQuality } from '../types'

interface DisplaySettingsPopoverProps {
  variant?: 'header' | 'floating'
  buttonId?: string
}

export function DisplaySettingsPopover({
  variant = 'header',
  buttonId = 'header-display-settings-btn',
}: DisplaySettingsPopoverProps) {
  const {
    lang,
    t,
    backgroundMode,
    setBackgroundMode,
    showReduceMotionInMainSettings,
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
  } = usePreferences()

  const [open, setOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const handleOutsideClick = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false)
      }
    }
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', handleOutsideClick)
    document.addEventListener('keydown', handleEscape)
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick)
      document.removeEventListener('keydown', handleEscape)
    }
  }, [open])

  const allModes: Array<{
    id: BackgroundMode
    title: string
    desc: string
    Icon: typeof ImageIcon
  }> = [
    {
      id: 'photo',
      title: t.bgModePhotoTitle,
      desc: t.bgModePhotoDesc,
      Icon: ImageIcon,
    },
    {
      id: 'video',
      title: t.bgModeVideoTitle,
      desc: t.bgModeVideoDesc,
      Icon: Film,
    },
    {
      id: 'static',
      title: t.bgModeStaticTitle,
      desc: t.bgModeStaticDesc,
      Icon: BatteryCharging,
    },
  ]

  const visibleModes = showReduceMotionInMainSettings
    ? allModes
    : allModes.filter((mode) => mode.id !== 'static')

  const qualityOptions: Array<{
    id: VideoQuality
    title: string
    desc: string
    badge: string
    Icon: typeof Monitor
  }> = [
    {
      id: '1080p',
      title: t.videoQuality1080Title,
      desc: t.videoQuality1080Desc,
      badge: t.videoQuality1080Badge,
      Icon: Monitor,
    },
    {
      id: '4k',
      title: t.videoQuality4kTitle,
      desc: t.videoQuality4kDesc,
      badge: t.videoQuality4kBadge,
      Icon: Sparkles,
    },
  ]

  const activeModeMeta =
    allModes.find((mode) => mode.id === backgroundMode) ?? allModes[0]

  const isSlidersModified =
    backgroundBrightness !== DEFAULT_BG_BRIGHTNESS ||
    cardOpacity !== DEFAULT_CARD_OPACITY

  const triggerClass =
    variant === 'floating'
      ? 'relative inline-flex h-9 w-9 items-center justify-center rounded-full border border-white/25 bg-black/35 text-white backdrop-blur-md transition hover:bg-black/50 cursor-pointer'
      : 'relative inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[#2f3437]/12 bg-white/85 text-[#2f3437] transition hover:bg-white dark:border-white/12 dark:bg-white/[0.07] dark:text-[#eceeed] dark:hover:bg-white/[0.13] cursor-pointer'

  return (
    <div className="relative" ref={containerRef}>
      <button
        id={buttonId}
        type="button"
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label={t.displaySettingsBtn}
        title={t.displaySettingsBtn}
        onClick={() => setOpen((prev) => !prev)}
        className={`${triggerClass} ${
          open ? 'ring-2 ring-[#2e483b]/35 dark:ring-[#5cb58a]/40' : ''
        }`}
      >
        <SlidersHorizontal className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
        {backgroundMode === 'video' && (
          <span
            aria-hidden="true"
            className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full border-2 border-white bg-emerald-500 dark:border-[#171b1a]"
          />
        )}
      </button>

      {open && (
        <div
          id="display-settings-popover"
          role="dialog"
          aria-label={t.displaySettingsTitle}
          className="animate-modal-in fixed inset-x-3 top-16 z-50 mx-auto max-h-[calc(100dvh-5rem)] max-w-[360px] overflow-y-auto rounded-2xl border border-[#2f3437]/12 bg-white/95 p-3.5 text-left shadow-2xl backdrop-blur-xl dark:border-white/14 dark:bg-[#1a1f1e]/96 sm:absolute sm:inset-x-auto sm:right-0 sm:top-auto sm:mx-0 sm:mt-2 sm:w-[356px] sm:max-w-none sm:origin-top-right sm:p-4"
        >
          {/* Header */}
          <div className="mb-3 flex items-center justify-between gap-2 border-b border-[#2f3437]/8 pb-2.5 dark:border-white/10">
            <div className="flex items-center gap-2">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#2e483b]/10 text-[#2e483b] dark:bg-[#4d9a76]/20 dark:text-[#86d1ab]">
                <SlidersHorizontal className="h-3.5 w-3.5" />
              </span>
              <h2 className="text-sm font-semibold text-[#1e2326] dark:text-neutral-100">
                {t.displaySettingsTitle}
              </h2>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label={t.close}
              className="rounded-lg p-1 text-[#6b6f76] transition hover:bg-[#2f3437]/[0.06] hover:text-[#1e2326] dark:text-neutral-400 dark:hover:bg-white/[0.08] dark:hover:text-white cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* 1. Background Mode Selector (2-Column by default; 3-Column when Reduce Motion shortcut is enabled) */}
          <div>
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-[#6b6f76] dark:text-neutral-400">
                {t.displayBgModeLabel}
              </p>
              {backgroundMode === 'video' && (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700 dark:bg-emerald-400/20 dark:text-emerald-300">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                  {t.videoLiveBadge} •{' '}
                  {videoQuality === '4k'
                    ? t.videoQuality4kBadge
                    : t.videoQuality1080Badge}
                </span>
              )}
            </div>

            <div
              className={`grid gap-1.5 ${
                visibleModes.length === 3 ? 'grid-cols-3' : 'grid-cols-2'
              }`}
              role="radiogroup"
              aria-label={t.displayBgModeLabel}
            >
              {visibleModes.map(({ id, title, Icon }) => {
                const isSelected = backgroundMode === id
                return (
                  <button
                    key={id}
                    id={`bg-mode-${id}`}
                    type="button"
                    role="radio"
                    aria-checked={isSelected}
                    onClick={() => setBackgroundMode(id)}
                    className={`relative flex flex-col items-center justify-center gap-1.5 rounded-xl border px-2 py-2.5 text-center transition cursor-pointer ${
                      isSelected
                        ? 'border-[#2e483b]/55 bg-[#eef3f0]/95 text-[#1e2326] shadow-2xs dark:border-[#5cb58a]/55 dark:bg-[#4d9a76]/20 dark:text-neutral-100'
                        : 'border-[#2f3437]/10 bg-white/75 text-[#4b5258] hover:bg-[#f7f6f3] dark:border-white/10 dark:bg-white/[0.04] dark:text-neutral-300 dark:hover:bg-white/[0.08]'
                    }`}
                  >
                    <span
                      className={`flex h-7 w-7 items-center justify-center rounded-lg ${
                        isSelected
                          ? 'bg-[#2e483b] text-white dark:bg-[#5cb58a] dark:text-[#0f1713]'
                          : 'bg-[#2f3437]/[0.06] text-[#52565c] dark:bg-white/[0.08] dark:text-neutral-300'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                    </span>
                    <span className="text-[11px] font-semibold leading-tight">
                      {title}
                    </span>
                  </button>
                )
              })}
            </div>

            {backgroundMode === 'static' && !showReduceMotionInMainSettings ? (
              <p className="mt-2 flex items-center gap-1.5 rounded-lg border border-amber-500/25 bg-amber-50/85 px-2.5 py-1.5 text-[11px] text-amber-900 dark:border-amber-400/25 dark:bg-amber-500/12 dark:text-amber-200">
                <BatteryCharging className="h-3.5 w-3.5 shrink-0" />
                <span>{t.displayReduceMotionActiveNotice}</span>
              </p>
            ) : (
              <p className="mt-1.5 text-[11px] text-[#6b6f76] dark:text-neutral-400">
                {activeModeMeta.desc}
              </p>
            )}
          </div>

          {/* 2. Ambient Video Scene Picker (10 Scenes) & Resolution Switcher */}
          {backgroundMode === 'video' && (
            <div className="mt-3 space-y-3 border-t border-[#2f3437]/8 pt-3 dark:border-white/10">
              <div>
                <div className="mb-2 flex items-center justify-between gap-2">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-[#6b6f76] dark:text-neutral-400">
                    {t.videoScenesLabel}
                  </p>
                  <button
                    id="video-scene-random-btn"
                    type="button"
                    onClick={selectRandomVideo}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#2e483b]/20 bg-[#eef3f0] px-2 py-1 text-[11px] font-medium text-[#2e483b] transition hover:bg-[#e1ebe5] dark:border-[#5cb58a]/30 dark:bg-[#4d9a76]/15 dark:text-[#86d1ab] dark:hover:bg-[#4d9a76]/25 cursor-pointer"
                  >
                    <Shuffle className="h-3 w-3" />
                    <span>{t.videoRandomBtn}</span>
                  </button>
                </div>

                <div className="grid max-h-56 grid-cols-2 gap-1.5 overflow-y-auto pr-0.5">
                  {AMBIENT_NATURE_VIDEOS.map((scene, index) => {
                    const active = selectedVideoId === scene.id
                    const title = lang === 'en' ? scene.titleEn : scene.titleTh
                    const isLastOdd =
                      index === AMBIENT_NATURE_VIDEOS.length - 1 &&
                      AMBIENT_NATURE_VIDEOS.length % 2 === 1
                    return (
                      <button
                        key={scene.id}
                        id={`video-scene-${scene.id}`}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setSelectedVideoId(scene.id)}
                        className={`group relative overflow-hidden rounded-xl border text-left transition cursor-pointer ${
                          isLastOdd ? 'col-span-2 h-12' : 'h-14'
                        } ${
                          active
                            ? 'border-[#2e483b] ring-2 ring-[#2e483b]/35 dark:border-[#5cb58a] dark:ring-[#5cb58a]/40'
                            : 'border-[#2f3437]/15 hover:border-[#2e483b]/45 dark:border-white/15 dark:hover:border-white/35'
                        }`}
                        style={{ background: scene.fallbackGradient }}
                      >
                        <img
                          src={scene.posterUrl}
                          alt={title}
                          loading="lazy"
                          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/25 to-black/10" />
                        <div className="absolute inset-x-2 bottom-1.5 flex items-center justify-between gap-1">
                          <span className="truncate text-[11px] font-semibold text-white drop-shadow-xs">
                            <span aria-hidden="true" className="mr-1">
                              {scene.emoji}
                            </span>
                            {title}
                          </span>
                          {active && (
                            <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-emerald-500 text-white shadow-xs">
                              <Check className="h-2.5 w-2.5 stroke-[3]" />
                            </span>
                          )}
                        </div>
                      </button>
                    )
                  })}
                </div>
              </div>

              {/* Video Resolution Selector: Full HD (1080p) vs 4K Ultra HD (2160p) */}
              <div className="border-t border-[#2f3437]/8 pt-2.5 dark:border-white/10">
                <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-[#6b6f76] dark:text-neutral-400">
                  {t.videoQualityLabel}
                </p>
                <div
                  className="grid grid-cols-1 gap-1.5"
                  role="radiogroup"
                  aria-label={t.videoQualityLabel}
                >
                  {qualityOptions.map(({ id, title, desc, badge, Icon }) => {
                    const isSelected = videoQuality === id
                    return (
                      <button
                        key={id}
                        id={`video-quality-${id}`}
                        type="button"
                        role="radio"
                        aria-checked={isSelected}
                        onClick={() => setVideoQuality(id)}
                        className={`flex items-start gap-2.5 rounded-xl border px-2.5 py-2 text-left transition cursor-pointer ${
                          isSelected
                            ? 'border-[#2e483b]/55 bg-[#eef3f0]/95 text-[#1e2326] shadow-2xs dark:border-[#5cb58a]/55 dark:bg-[#4d9a76]/20 dark:text-neutral-100'
                            : 'border-[#2f3437]/10 bg-white/75 text-[#4b5258] hover:bg-[#f7f6f3] dark:border-white/10 dark:bg-white/[0.04] dark:text-neutral-300 dark:hover:bg-white/[0.08]'
                        }`}
                      >
                        <span
                          className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-lg ${
                            isSelected
                              ? 'bg-[#2e483b] text-white dark:bg-[#5cb58a] dark:text-[#0f1713]'
                              : 'bg-[#2f3437]/[0.06] text-[#52565c] dark:bg-white/[0.08] dark:text-neutral-300'
                          }`}
                        >
                          <Icon className="h-3.5 w-3.5" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-1.5">
                            <span className="text-xs font-semibold leading-tight">
                              {title}
                            </span>
                            <span
                              className={`shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-bold leading-none ${
                                id === '4k'
                                  ? 'bg-amber-500/15 text-amber-700 dark:bg-amber-400/20 dark:text-amber-300'
                                  : 'bg-emerald-500/15 text-emerald-700 dark:bg-emerald-400/20 dark:text-emerald-300'
                              }`}
                            >
                              {badge}
                            </span>
                          </div>
                          <p className="mt-0.5 text-[10.5px] leading-snug text-[#6b6f76] dark:text-neutral-400">
                            {desc}
                          </p>
                        </div>
                      </button>
                    )
                  })}
                </div>
              </div>
            </div>
          )}

          {/* 3. Brightness & Card Opacity Sliders (works with both Still Photos and Ambient Videos) */}
          <div className="mt-3 space-y-2.5 border-t border-[#2f3437]/8 pt-3 dark:border-white/10">
            {/* Background Brightness Slider */}
            <div>
              <div className="mb-1 flex items-center justify-between text-xs">
                <label
                  htmlFor="slider-bg-brightness"
                  className="flex items-center gap-1.5 font-medium text-[#2f3437] dark:text-neutral-200"
                >
                  <SunMedium className="h-3.5 w-3.5 text-amber-600 dark:text-amber-300" />
                  <span>{t.bgBrightnessLabel}</span>
                </label>
                <span
                  id="value-bg-brightness"
                  className="rounded-md bg-[#2f3437]/[0.06] px-1.5 py-0.5 text-[11px] font-semibold text-[#2f3437] dark:bg-white/[0.08] dark:text-neutral-200 tabular-nums"
                >
                  {backgroundBrightness}%
                </span>
              </div>
              <input
                id="slider-bg-brightness"
                type="range"
                min={50}
                max={150}
                step={5}
                value={backgroundBrightness}
                onChange={(e) => setBackgroundBrightness(Number(e.target.value))}
                className="display-range-slider w-full"
              />
            </div>

            {/* Card Opacity Slider */}
            <div>
              <div className="mb-1 flex items-center justify-between text-xs">
                <label
                  htmlFor="slider-card-opacity"
                  className="flex items-center gap-1.5 font-medium text-[#2f3437] dark:text-neutral-200"
                >
                  <Layers className="h-3.5 w-3.5 text-[#2e483b] dark:text-[#7ccba4]" />
                  <span>{t.cardOpacityLabel}</span>
                </label>
                <span
                  id="value-card-opacity"
                  className="rounded-md bg-[#2f3437]/[0.06] px-1.5 py-0.5 text-[11px] font-semibold text-[#2f3437] dark:bg-white/[0.08] dark:text-neutral-200 tabular-nums"
                >
                  {cardOpacity}%
                </span>
              </div>
              <input
                id="slider-card-opacity"
                type="range"
                min={35}
                max={95}
                step={5}
                value={cardOpacity}
                onChange={(e) => setCardOpacity(Number(e.target.value))}
                className="display-range-slider w-full"
              />
            </div>

            {isSlidersModified && (
              <button
                id="display-settings-reset-btn"
                type="button"
                onClick={resetDisplaySettings}
                className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-[#2f3437]/12 bg-[#f7f6f3] py-1.5 text-xs font-medium text-[#4b5258] transition hover:bg-[#eceae4] dark:border-white/12 dark:bg-white/[0.06] dark:text-neutral-300 dark:hover:bg-white/[0.1] cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>{t.displayResetBtn}</span>
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
