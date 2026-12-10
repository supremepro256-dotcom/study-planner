import {
  BatteryCharging,
  Eye,
  Film,
  Image as ImageIcon,
  RotateCcw,
  Shuffle,
  Sparkles,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { usePreferences } from '../context/preferencesStore'
import {
  setAmbientVideoVolume,
  startAmbientVideoSound,
  stopAmbientVideoSound,
  unlockAmbientVideoAudio,
} from '../lib/ambientAudioEngine'
import { getAmbientVideoById, getAmbientVideoUrl } from '../lib/ambientVideos'
import {
  NATURE_BACKGROUNDS,
  type NatureBackground as NatureBgData,
} from '../lib/natureBackgrounds'
import type { SurfaceMode } from '../types'
import { SecurityPrivacyBadge } from './SecurityPrivacyBadge'

const CROSSFADE_DURATION_MS = 1000

interface NatureBackgroundProps {
  background: NatureBgData
  nextBackground?: NatureBgData
}

export function NatureBackground({
  background,
  nextBackground,
}: NatureBackgroundProps) {
  const {
    isDark,
    lang,
    backgroundMode,
    selectedVideoId,
    videoQuality,
    videoSoundEnabled,
    videoSoundVolume,
    backgroundBrightness,
  } = usePreferences()

  const activeVideo = getAmbientVideoById(selectedVideoId)
  const primaryVideoUrl = getAmbientVideoUrl(activeVideo, videoQuality)

  // Dual-layer crossfade state for 4K still nature wallpapers
  const [baseBg, setBaseBg] = useState<NatureBgData>(background)
  const [baseLoadedUrl, setBaseLoadedUrl] = useState<string>('')
  const [incomingBg, setIncomingBg] = useState<NatureBgData | null>(null)
  const [isIncomingVisible, setIsIncomingVisible] = useState(false)
  const transitionSeqRef = useRef(0)

  // Ambient video state
  const [readyVideoUrl, setReadyVideoUrl] = useState<string>('')
  const [failedVideoUrls, setFailedVideoUrls] = useState<Record<string, true>>(
    {},
  )
  const [failedPosterUrl, setFailedPosterUrl] = useState<string>('')
  const videoRef = useRef<HTMLVideoElement>(null)
  const videoSoundVolumeRef = useRef(videoSoundVolume)

  useEffect(() => {
    videoSoundVolumeRef.current = videoSoundVolume
  }, [videoSoundVolume])

  const isPrimaryFailed = Boolean(failedVideoUrls[primaryVideoUrl])
  const shouldFallbackTo1080p =
    videoQuality === '4k' &&
    isPrimaryFailed &&
    !failedVideoUrls[activeVideo.videoUrl1080p]
  const resolvedVideoUrl = shouldFallbackTo1080p
    ? activeVideo.videoUrl1080p
    : primaryVideoUrl
  const effectiveQuality = shouldFallbackTo1080p ? '1080p' : videoQuality

  const isVideoFailed = Boolean(failedVideoUrls[resolvedVideoUrl])
  const isVideoReady = readyVideoUrl === resolvedVideoUrl && !isVideoFailed
  const resolvedPoster =
    failedPosterUrl === activeVideo.posterUrl
      ? activeVideo.fallbackPhotoUrl
      : activeVideo.posterUrl

  // Load initial wallpaper OR smoothly crossfade when `background` changes
  useEffect(() => {
    if (backgroundMode === 'video') return

    const seq = ++transitionSeqRef.current
    let raf1: number | null = null
    let raf2: number | null = null
    let commitTimer: number | null = null

    const img = new window.Image()
    img.decoding = 'async'
    img.src = background.url

    const handleReady = () => {
      if (transitionSeqRef.current !== seq) return

      // Same URL as base layer (initial mount)
      if (background.url === baseBg.url) {
        setBaseLoadedUrl(background.url)
        return
      }

      // Reduce Motion / Battery Saver mode: swap immediately without crossfade
      if (backgroundMode === 'static') {
        setBaseBg(background)
        setBaseLoadedUrl(background.url)
        setIncomingBg(null)
        setIsIncomingVisible(false)
        return
      }

      // Smooth dual-layer Crossfade Transition (0 -> 1 over 1000ms)
      setIncomingBg(background)
      setIsIncomingVisible(false)

      raf1 = window.requestAnimationFrame(() => {
        raf2 = window.requestAnimationFrame(() => {
          if (transitionSeqRef.current !== seq) return
          setIsIncomingVisible(true)
        })
      })

      commitTimer = window.setTimeout(() => {
        if (transitionSeqRef.current !== seq) return
        setBaseBg(background)
        setBaseLoadedUrl(background.url)
        setIncomingBg(null)
        setIsIncomingVisible(false)
      }, CROSSFADE_DURATION_MS + 60)
    }

    img.onload = () => {
      if (typeof img.decode === 'function') {
        img
          .decode()
          .then(handleReady)
          .catch(handleReady)
      } else {
        handleReady()
      }
    }

    return () => {
      if (raf1 !== null) window.cancelAnimationFrame(raf1)
      if (raf2 !== null) window.cancelAnimationFrame(raf2)
      if (commitTimer !== null) window.clearTimeout(commitTimer)
    }
  }, [background, backgroundMode, baseBg.url])

  // Proactively preload the upcoming 4K wallpaper in the background for zero-lag crossfades
  useEffect(() => {
    if (backgroundMode !== 'photo') return
    if (!nextBackground || nextBackground.url === background.url) return
    const preloader = new window.Image()
    preloader.decoding = 'async'
    preloader.src = nextBackground.url
  }, [nextBackground, background.url, backgroundMode])

  // Sync procedural theme-matched ambient nature soundscape with active video scene
  useEffect(() => {
    if (backgroundMode !== 'video' || !videoSoundEnabled) {
      stopAmbientVideoSound(false)
      return
    }

    if (!document.hidden) {
      startAmbientVideoSound(activeVideo.id, videoSoundVolumeRef.current)
    }

    const handleVisibility = () => {
      if (document.hidden) {
        stopAmbientVideoSound(true)
      } else {
        startAmbientVideoSound(activeVideo.id, videoSoundVolumeRef.current)
      }
    }

    const handleUnlock = () => unlockAmbientVideoAudio()

    document.addEventListener('visibilitychange', handleVisibility)
    window.addEventListener('pointerdown', handleUnlock, { once: true })
    window.addEventListener('keydown', handleUnlock, { once: true })

    return () => {
      document.removeEventListener('visibilitychange', handleVisibility)
      window.removeEventListener('pointerdown', handleUnlock)
      window.removeEventListener('keydown', handleUnlock)
    }
  }, [backgroundMode, videoSoundEnabled, activeVideo.id])

  // Smooth live volume updates without recreating the soundscape
  useEffect(() => {
    if (backgroundMode === 'video' && videoSoundEnabled) {
      setAmbientVideoVolume(videoSoundVolume)
    }
  }, [backgroundMode, videoSoundEnabled, videoSoundVolume])

  // Stop ambient sound cleanly on unmount
  useEffect(() => {
    return () => {
      stopAmbientVideoSound(true)
    }
  }, [])

  // Ensure smooth muted autoplay & pause when tab is hidden to save battery
  useEffect(() => {
    if (backgroundMode !== 'video') return
    const videoEl = videoRef.current
    if (!videoEl) return

    const tryPlay = () => {
      if (document.hidden) return
      const promise = videoEl.play()
      if (promise && typeof promise.catch === 'function') {
        promise.catch(() => {
          // Autoplay may wait for gesture on strict devices; HD poster stays visible
        })
      }
    }

    tryPlay()

    const handleVisibility = () => {
      if (document.hidden) {
        videoEl.pause()
      } else {
        tryPlay()
      }
    }

    document.addEventListener('visibilitychange', handleVisibility)
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility)
    }
  }, [backgroundMode, resolvedVideoUrl])

  const effectiveBrightness = (
    (isDark ? 0.96 : 1.04) *
    (backgroundBrightness / 100)
  ).toFixed(2)
  const effectiveSaturate = isDark ? 1.06 : 1.08
  const mediaFilterStyle = {
    filter: `brightness(${effectiveBrightness}) saturate(${effectiveSaturate})`,
  }

  const isBasePhotoLoaded = baseLoadedUrl === baseBg.url

  return (
    <div
      id="nature-background-root"
      data-bg-mode={backgroundMode}
      data-wallpaper-id={backgroundMode === 'video' ? '' : background.id}
      data-wallpaper-count={NATURE_BACKGROUNDS.length}
      data-video-id={backgroundMode === 'video' ? activeVideo.id : ''}
      data-video-quality={backgroundMode === 'video' ? effectiveQuality : ''}
      aria-hidden="true"
      className="fixed inset-0 -z-20 overflow-hidden"
      style={{
        background:
          backgroundMode === 'video'
            ? activeVideo.fallbackGradient
            : baseBg.fallbackGradient,
      }}
    >
      {backgroundMode === 'video' ? (
        <>
          {/* Instant high-res matching still poster underneath so 4K/1080p video never shows a black screen */}
          <img
            src={resolvedPoster}
            alt={lang === 'en' ? activeVideo.titleEn : activeVideo.titleTh}
            loading="eager"
            decoding="async"
            onError={() => setFailedPosterUrl(activeVideo.posterUrl)}
            style={mediaFilterStyle}
            className="w-full h-full object-cover object-center transition-[filter] duration-200"
          />

          {/* Silent looping Full HD (1080p) / 4K UHD (2160p) ambient nature video */}
          {!isVideoFailed && (
            <video
              key={`${activeVideo.id}-${resolvedVideoUrl}`}
              ref={videoRef}
              id="ambient-background-video"
              data-quality={effectiveQuality}
              src={resolvedVideoUrl}
              poster={resolvedPoster}
              autoPlay
              loop
              muted
              playsInline
              preload="auto"
              disablePictureInPicture
              onLoadedData={() => setReadyVideoUrl(resolvedVideoUrl)}
              onCanPlay={() => setReadyVideoUrl(resolvedVideoUrl)}
              onError={() =>
                setFailedVideoUrls((prev) => ({
                  ...prev,
                  [resolvedVideoUrl]: true,
                }))
              }
              style={mediaFilterStyle}
              className={`absolute inset-0 w-full h-full object-cover object-center transition-opacity duration-700 ease-out ${
                isVideoReady ? 'opacity-100' : 'opacity-0'
              }`}
            />
          )}
        </>
      ) : (
        <>
          {/* Base 4K Nature Wallpaper Layer */}
          <img
            src={baseBg.url}
            alt={lang === 'en' ? baseBg.titleEn : baseBg.titleTh}
            loading="eager"
            decoding="async"
            onLoad={() => setBaseLoadedUrl(baseBg.url)}
            style={mediaFilterStyle}
            className={
              backgroundMode === 'static'
                ? `absolute inset-0 w-full h-full object-cover object-center ${
                    isBasePhotoLoaded ? 'opacity-100' : 'opacity-0'
                  }`
                : `absolute inset-0 w-full h-full object-cover object-center transition-opacity duration-700 ease-out ${
                    isBasePhotoLoaded ? 'opacity-100' : 'opacity-0'
                  }`
            }
          />

          {/* Smooth Crossfade Incoming 4K Nature Wallpaper Layer */}
          {incomingBg && backgroundMode !== 'static' && (
            <img
              key={incomingBg.id}
              src={incomingBg.url}
              alt={lang === 'en' ? incomingBg.titleEn : incomingBg.titleTh}
              loading="eager"
              decoding="async"
              style={mediaFilterStyle}
              className={`absolute inset-0 w-full h-full object-cover object-center transition-opacity duration-1000 ease-in-out ${
                isIncomingVisible ? 'opacity-100' : 'opacity-0'
              }`}
            />
          )}
        </>
      )}

      {/* Ultra-light atmospheric overlay so nature photos and videos stay bright, vivid, and crystal clear */}
      <div
        className="absolute inset-0 transition-colors duration-300"
        style={{
          background: isDark
            ? 'linear-gradient(180deg, rgba(14, 16, 16, 0.14) 0%, rgba(14, 16, 16, 0.06) 50%, rgba(14, 16, 16, 0.16) 100%)'
            : 'linear-gradient(180deg, rgba(15, 23, 20, 0.04) 0%, rgba(255, 255, 255, 0.01) 50%, rgba(15, 23, 20, 0.05) 100%)',
        }}
      />
    </div>
  )
}

interface NatureSceneFooterProps {
  background: NatureBgData
  isDaily: boolean
  surfaceMode: SurfaceMode
  onNextScene: () => void
  onResetDaily: () => void
  onToggleSurfaceMode: () => void
}

export function NatureSceneFooter({
  background,
  isDaily,
  surfaceMode,
  onNextScene,
  onResetDaily,
  onToggleSurfaceMode,
}: NatureSceneFooterProps) {
  const {
    lang,
    t,
    backgroundMode,
    setBackgroundMode,
    selectedVideoId,
    videoQuality,
    selectRandomVideo,
  } = usePreferences()

  const activeVideo = getAmbientVideoById(selectedVideoId)
  const photoTitle = lang === 'en' ? background.titleEn : background.titleTh
  const videoTitle = lang === 'en' ? activeVideo.titleEn : activeVideo.titleTh

  return (
    <footer className="space-y-2.5 pt-2 text-xs text-white">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex items-center gap-1.5 rounded-full border border-white/25 bg-black/25 px-3 py-1.5 backdrop-blur-md">
          {backgroundMode === 'video' ? (
            <>
              <Film className="h-3.5 w-3.5 shrink-0 text-emerald-300" />
              <span className="truncate drop-shadow-xs">
                {t.ambientVideoPrefix}
                {activeVideo.emoji} {videoTitle}
              </span>
              <span
                id="footer-video-quality-badge"
                className={`ml-0.5 rounded-full px-1.5 py-0.5 text-[10px] font-bold leading-none ${
                  videoQuality === '4k'
                    ? 'bg-amber-400/25 text-amber-200 border border-amber-300/35'
                    : 'bg-emerald-400/20 text-emerald-200 border border-emerald-300/30'
                }`}
              >
                {videoQuality === '4k'
                  ? t.videoQuality4kBadge
                  : t.videoQuality1080Badge}
              </span>
            </>
          ) : backgroundMode === 'static' ? (
            <>
              <BatteryCharging className="h-3.5 w-3.5 shrink-0 text-amber-200" />
              <span className="truncate drop-shadow-xs">
                {t.staticModePrefix}
                {photoTitle}
              </span>
            </>
          ) : (
            <>
              <ImageIcon className="h-3.5 w-3.5 shrink-0 text-white/85" />
              <span className="truncate drop-shadow-xs">
                {isDaily ? t.dailyNaturePrefix : t.naturePrefix}
                {photoTitle}
              </span>
            </>
          )}
        </div>

        <div className="inline-flex items-center gap-1 rounded-full border border-white/25 bg-black/25 p-1 backdrop-blur-md">
          {backgroundMode === 'video' ? (
            <>
              <button
                id="footer-random-video-btn"
                type="button"
                onClick={selectRandomVideo}
                className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] text-white/95 transition hover:bg-white/20 cursor-pointer"
              >
                <Shuffle className="h-3 w-3" />
                <span>{t.randomVideoShort}</span>
              </button>
              <button
                type="button"
                onClick={() => setBackgroundMode('photo')}
                className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] text-white/95 transition hover:bg-white/20 cursor-pointer"
              >
                <ImageIcon className="h-3 w-3" />
                <span>{t.switchToPhotoShort}</span>
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={onNextScene}
                className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] text-white/95 transition hover:bg-white/20 cursor-pointer"
              >
                <Sparkles className="h-3 w-3" />
                <span>{t.changeScene}</span>
              </button>
              {!isDaily && (
                <button
                  type="button"
                  onClick={onResetDaily}
                  className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] text-white/95 transition hover:bg-white/20 cursor-pointer"
                >
                  <RotateCcw className="h-3 w-3" />
                  <span>{t.todayScene}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setBackgroundMode('video')}
                className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] text-white/95 transition hover:bg-white/20 cursor-pointer"
              >
                <Film className="h-3 w-3" />
                <span>{t.switchToVideoShort}</span>
              </button>
            </>
          )}
          <button
            type="button"
            onClick={onToggleSurfaceMode}
            className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] text-white/95 transition hover:bg-white/20 cursor-pointer"
          >
            <Eye className="h-3 w-3" />
            <span>
              {surfaceMode === 'glass' ? t.solidSurface : t.glassSurface}
            </span>
          </button>
        </div>
      </div>

      {/* Security & Privacy Badge in Footer */}
      <SecurityPrivacyBadge variant="footer" />
    </footer>
  )
}

export { NATURE_BACKGROUNDS }
