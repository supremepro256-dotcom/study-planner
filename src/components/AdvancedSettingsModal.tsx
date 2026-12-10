import {
  Film,
  Settings2,
  SlidersHorizontal,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react'
import { useEffect } from 'react'
import { usePreferences } from '../context/preferencesStore'
import {
  getSceneSoundLabel,
  startAmbientVideoSound,
  stopAmbientVideoSound,
} from '../lib/ambientAudioEngine'
import { getAmbientVideoById } from '../lib/ambientVideos'

interface AdvancedSettingsModalProps {
  onClose: () => void
}

export function AdvancedSettingsModal({ onClose }: AdvancedSettingsModalProps) {
  const {
    lang,
    t,
    backgroundMode,
    selectedVideoId,
    showReduceMotionInMainSettings,
    setShowReduceMotionInMainSettings,
    videoSoundEnabled,
    setVideoSoundEnabled,
    videoSoundVolume,
    setVideoSoundVolume,
  } = usePreferences()

  const activeVideo = getAmbientVideoById(selectedVideoId)
  const activeVideoTitle =
    lang === 'en' ? activeVideo.titleEn : activeVideo.titleTh
  const activeSoundLabel = getSceneSoundLabel(activeVideo.id, lang)

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [onClose])

  const handleToggleVideoSound = () => {
    const next = !videoSoundEnabled
    setVideoSoundEnabled(next)
    // Trigger immediately inside user click gesture so iOS Safari / Chrome unlocks AudioContext cleanly
    if (next && backgroundMode === 'video') {
      startAmbientVideoSound(selectedVideoId, videoSoundVolume)
    } else if (!next) {
      stopAmbientVideoSound(false)
    }
  }

  return (
    <div
      id="advanced-settings-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="advanced-settings-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div className="animate-modal-in w-full max-w-md rounded-2xl border border-[#2f3437]/12 bg-white p-5 shadow-2xl dark:border-white/12 dark:bg-[#1a1f1e] sm:p-6">
        {/* Header */}
        <div className="mb-4 flex items-start justify-between gap-3 border-b border-[#2f3437]/8 pb-3.5 dark:border-white/10">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#2e483b]/12 text-[#2e483b] dark:bg-[#4d9a76]/20 dark:text-[#86d1ab]">
              <Settings2 className="h-4.5 w-4.5" />
            </span>
            <div>
              <h3
                id="advanced-settings-modal-title"
                className="text-base font-semibold text-[#1e2326] dark:text-[#eceeed]"
              >
                {t.advancedSettingsTitle}
              </h3>
              <p className="mt-0.5 text-xs text-[#6b6f76] dark:text-[#989f9c]">
                {t.advancedSettingsSubtitle}
              </p>
            </div>
          </div>
          <button
            id="advanced-settings-close-icon"
            type="button"
            onClick={onClose}
            aria-label={t.close}
            className="rounded-lg p-1.5 text-[#8b8e93] transition hover:bg-black/5 hover:text-[#2f3437] dark:hover:bg-white/10 dark:hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Settings Cards */}
        <div className="space-y-3">
          {/* Card 1: Show/Hide Reduce Motion button in Main Display Settings (Default: OFF) */}
          <div className="flex items-start justify-between gap-3.5 rounded-xl border border-[#2f3437]/10 bg-[#f7f6f3]/80 p-3.5 dark:border-white/10 dark:bg-white/[0.04]">
            <div className="flex min-w-0 items-start gap-2.5">
              <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#2e483b]/10 text-[#2e483b] dark:bg-[#4d9a76]/20 dark:text-[#86d1ab]">
                <SlidersHorizontal className="h-3.5 w-3.5" />
              </span>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <p className="text-xs font-semibold text-[#1e2326] dark:text-neutral-100">
                    {t.advancedShowReduceMotionBtnTitle}
                  </p>
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
                      showReduceMotionInMainSettings
                        ? 'bg-emerald-500/15 text-emerald-700 dark:bg-emerald-400/20 dark:text-emerald-300'
                        : 'bg-[#2f3437]/10 text-[#52565c] dark:bg-white/10 dark:text-neutral-400'
                    }`}
                  >
                    {showReduceMotionInMainSettings
                      ? t.advancedStateOn
                      : t.advancedStateOff}
                  </span>
                </div>
                <p className="mt-1 text-[11px] leading-relaxed text-[#52565c] dark:text-neutral-400">
                  {t.advancedShowReduceMotionBtnDesc}
                </p>
              </div>
            </div>

            <button
              id="advanced-toggle-show-reduce-motion-btn"
              type="button"
              role="switch"
              aria-checked={showReduceMotionInMainSettings}
              aria-label={t.advancedShowReduceMotionBtnTitle}
              onClick={() =>
                setShowReduceMotionInMainSettings(
                  !showReduceMotionInMainSettings,
                )
              }
              className={`relative mt-0.5 inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                showReduceMotionInMainSettings
                  ? 'bg-[#2e483b] dark:bg-[#4d9a76]'
                  : 'bg-[#1e2326]/20 dark:bg-white/20'
              }`}
            >
              <span
                className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform ${
                  showReduceMotionInMainSettings
                    ? 'translate-x-6'
                    : 'translate-x-1'
                }`}
              />
            </button>
          </div>

          {/* Card 2: Background Video Ambient Sound (Switch + Live Volume Slider) */}
          <div className="rounded-xl border border-[#2f3437]/10 bg-[#f7f6f3]/80 p-3.5 dark:border-white/10 dark:bg-white/[0.04]">
            <div className="flex items-start justify-between gap-3.5">
              <div className="flex min-w-0 items-start gap-2.5">
                <span
                  className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${
                    videoSoundEnabled
                      ? 'bg-emerald-500/18 text-emerald-700 dark:bg-emerald-400/20 dark:text-emerald-300'
                      : 'bg-[#2f3437]/10 text-[#52565c] dark:bg-white/10 dark:text-neutral-400'
                  }`}
                >
                  {videoSoundEnabled ? (
                    <Volume2 className="h-3.5 w-3.5" />
                  ) : (
                    <VolumeX className="h-3.5 w-3.5" />
                  )}
                </span>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <p className="text-xs font-semibold text-[#1e2326] dark:text-neutral-100">
                      {t.advancedVideoSoundTitle}
                    </p>
                    <span
                      className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
                        videoSoundEnabled
                          ? 'bg-emerald-500/15 text-emerald-700 dark:bg-emerald-400/20 dark:text-emerald-300'
                          : 'bg-[#2f3437]/10 text-[#52565c] dark:bg-white/10 dark:text-neutral-400'
                      }`}
                    >
                      {videoSoundEnabled
                        ? t.advancedStateOn
                        : t.advancedStateOff}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] leading-relaxed text-[#52565c] dark:text-neutral-400">
                    {t.advancedVideoSoundDesc}
                  </p>
                </div>
              </div>

              <button
                id="advanced-toggle-video-sound"
                type="button"
                role="switch"
                aria-checked={videoSoundEnabled}
                aria-label={t.advancedVideoSoundTitle}
                onClick={handleToggleVideoSound}
                className={`relative mt-0.5 inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                  videoSoundEnabled
                    ? 'bg-[#2e483b] dark:bg-[#4d9a76]'
                    : 'bg-[#1e2326]/20 dark:bg-white/20'
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform ${
                    videoSoundEnabled ? 'translate-x-6' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>

            {/* Volume Slider */}
            <div className="mt-3 border-t border-[#2f3437]/8 pt-3 dark:border-white/10">
              <div className="mb-1.5 flex items-center justify-between text-xs">
                <label
                  htmlFor="slider-video-sound-volume"
                  className="flex items-center gap-1.5 font-medium text-[#2f3437] dark:text-neutral-200"
                >
                  <Volume2 className="h-3.5 w-3.5 text-[#2e483b] dark:text-[#7ccba4]" />
                  <span>{t.advancedVideoSoundVolumeLabel}</span>
                </label>
                <span
                  id="value-video-sound-volume"
                  className="rounded-md bg-[#2f3437]/[0.06] px-1.5 py-0.5 text-[11px] font-semibold text-[#2f3437] dark:bg-white/[0.08] dark:text-neutral-200 tabular-nums"
                >
                  {videoSoundVolume}%
                </span>
              </div>
              <input
                id="slider-video-sound-volume"
                type="range"
                min={0}
                max={100}
                step={5}
                value={videoSoundVolume}
                disabled={!videoSoundEnabled}
                onChange={(e) => setVideoSoundVolume(Number(e.target.value))}
                className="display-range-slider w-full disabled:cursor-not-allowed disabled:opacity-45"
              />

              {/* Active ambient soundscape pill or gentle photo-mode hint */}
              <div className="mt-2.5 flex items-center gap-1.5 rounded-lg bg-black/[0.04] px-2.5 py-1.5 text-[11px] text-[#4b5258] dark:bg-white/[0.05] dark:text-neutral-300">
                <Film className="h-3.5 w-3.5 shrink-0 text-[#2e483b] dark:text-[#7ccba4]" />
                {backgroundMode === 'video' ? (
                  <span className="truncate">
                    {activeVideo.emoji} {activeVideoTitle} —{' '}
                    <span className="font-medium text-[#2e483b] dark:text-[#86d1ab]">
                      {activeSoundLabel}
                    </span>
                  </span>
                ) : (
                  <span>{t.advancedVideoSoundPhotoHint}</span>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="mt-5 flex justify-end">
          <button
            id="advanced-settings-done-btn"
            type="button"
            onClick={onClose}
            className="rounded-xl bg-[#2e483b] px-4 py-2 text-sm font-medium text-white transition hover:bg-[#243a2f] dark:bg-[#3f765b] dark:hover:bg-[#34644d] cursor-pointer"
          >
            {t.close}
          </button>
        </div>
      </div>
    </div>
  )
}
