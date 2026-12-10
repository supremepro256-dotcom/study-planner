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
import { getAmbientVideoById } from '../lib/ambientVideos'
import {
  NATURE_BACKGROUNDS,
  type NatureBackground as NatureBgData,
} from '../lib/natureBackgrounds'
import type { SurfaceMode } from '../types'
import { SecurityPrivacyBadge } from './SecurityPrivacyBadge'

interface NatureBackgroundProps {
  background: NatureBgData
}

export function NatureBackground({ background }: NatureBackgroundProps) {
  const {
    isDark,
    lang,
    backgroundMode,
    selectedVideoId,
    backgroundBrightness,
  } = usePreferences()

  const activeVideo = getAmbientVideoById(selectedVideoId)
  const [loadedUrl, setLoadedUrl] = useState<string>('')
  const [failedUrl, setFailedUrl] = useState<string>('')
  const [readyVideoUrl, setReadyVideoUrl] = useState<string>('')
  const [failedVideoUrl, setFailedVideoUrl] = useState<string>('')
  const [failedPosterUrl, setFailedPosterUrl] = useState<string>('')
  const videoRef = useRef<HTMLVideoElement>(null)

  const isPhotoLoaded =
    loadedUrl === background.url && failedUrl !== background.url
  const isVideoReady =
    readyVideoUrl === activeVideo.videoUrl &&
    failedVideoUrl !== activeVideo.videoUrl
  const isVideoFailed = failedVideoUrl === activeVideo.videoUrl
  const resolvedPoster =
    failedPosterUrl === activeVideo.posterUrl
      ? activeVideo.fallbackPhotoUrl
      : activeVideo.posterUrl

  useEffect(() => {
    if (backgroundMode === 'video') return
    const img = new window.Image()
    img.src = background.url
    img.onload = () => setLoadedUrl(background.url)
    img.onerror = () => setFailedUrl(background.url)
  }, [background.url, backgroundMode])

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
          // Autoplay may wait for gesture on strict devices; poster stays visible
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
  }, [backgroundMode, activeVideo.videoUrl])

  const effectiveBrightness = (
    (isDark ? 0.96 : 1.04) *
    (backgroundBrightness / 100)
  ).toFixed(2)
  const effectiveSaturate = isDark ? 1.06 : 1.08
  const mediaFilterStyle = {
    filter: `brightness(${effectiveBrightness}) saturate(${effectiveSaturate})`,
  }

  return (
    <div
      id="nature-background-root"
      data-bg-mode={backgroundMode}
      data-video-id={backgroundMode === 'video' ? activeVideo.id : ''}
      aria-hidden="true"
      className="fixed inset-0 -z-20 overflow-hidden"
      style={{
        background:
          backgroundMode === 'video'
            ? activeVideo.fallbackGradient
            : background.fallbackGradient,
      }}
    >
      {backgroundMode === 'video' ? (
        <>
          {/* Instant HD still poster underneath while video buffers or if stream fails */}
          <img
            src={resolvedPoster}
            alt={lang === 'en' ? activeVideo.titleEn : activeVideo.titleTh}
            loading="eager"
            decoding="async"
            onError={() => setFailedPosterUrl(activeVideo.posterUrl)}
            style={mediaFilterStyle}
            className="h-full w-full object-cover object-center transition-[filter] duration-200"
          />

          {/* Silent looping HD ambient nature video */}
          {!isVideoFailed && (
            <video
              key={activeVideo.id}
              ref={videoRef}
              id="ambient-background-video"
              src={activeVideo.videoUrl}
              poster={resolvedPoster}
              autoPlay
              loop
              muted
              playsInline
              preload="auto"
              disablePictureInPicture
              onLoadedData={() => setReadyVideoUrl(activeVideo.videoUrl)}
              onCanPlay={() => setReadyVideoUrl(activeVideo.videoUrl)}
              onError={() => setFailedVideoUrl(activeVideo.videoUrl)}
              style={mediaFilterStyle}
              className={`absolute inset-0 h-full w-full object-cover object-center transition-opacity duration-700 ease-out ${
                isVideoReady ? 'opacity-100' : 'opacity-0'
              }`}
            />
          )}
        </>
      ) : (
        <img
          src={background.url}
          alt={lang === 'en' ? background.titleEn : background.titleTh}
          loading="eager"
          decoding="async"
          onLoad={() => setLoadedUrl(background.url)}
          onError={() => setFailedUrl(background.url)}
          style={mediaFilterStyle}
          className={
            backgroundMode === 'static'
              ? `h-full w-full object-cover object-center ${
                  isPhotoLoaded ? 'opacity-100' : 'opacity-0'
                }`
              : `h-full w-full object-cover object-center transition-all duration-700 ease-out ${
                  isPhotoLoaded ? 'opacity-100 scale-100' : 'opacity-0 scale-[1.01]'
                }`
          }
        />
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
