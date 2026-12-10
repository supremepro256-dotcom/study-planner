import { Eye, Image as ImageIcon, RotateCcw, Sparkles } from 'lucide-react'
import { useEffect, useState } from 'react'
import { usePreferences } from '../context/preferencesStore'
import {
  NATURE_BACKGROUNDS,
  type NatureBackground as NatureBgData,
} from '../lib/natureBackgrounds'
import type { SurfaceMode } from '../types'

interface NatureBackgroundProps {
  background: NatureBgData
}

export function NatureBackground({ background }: NatureBackgroundProps) {
  const { isDark, lang } = usePreferences()
  const [loadedUrl, setLoadedUrl] = useState<string>('')
  const [failedUrl, setFailedUrl] = useState<string>('')

  const isLoaded = loadedUrl === background.url && failedUrl !== background.url

  useEffect(() => {
    const img = new window.Image()
    img.src = background.url
    img.onload = () => setLoadedUrl(background.url)
    img.onerror = () => setFailedUrl(background.url)
  }, [background.url])

  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 -z-20 overflow-hidden"
      style={{ background: background.fallbackGradient }}
    >
      <img
        src={background.url}
        alt={lang === 'en' ? background.titleEn : background.titleTh}
        loading="eager"
        decoding="async"
        onLoad={() => setLoadedUrl(background.url)}
        onError={() => setFailedUrl(background.url)}
        className={`h-full w-full object-cover object-center transition-all duration-700 ease-out ${
          isLoaded ? 'opacity-100 scale-100' : 'opacity-0 scale-[1.01]'
        } ${
          isDark
            ? 'brightness-[0.9] saturate-[1.04]'
            : 'brightness-[1.05] saturate-[1.06]'
        }`}
      />
      {/* Light, airy overlay so nature photography stays vivid and bright */}
      <div
        className="absolute inset-0 transition-colors duration-300"
        style={{
          background: isDark
            ? 'linear-gradient(180deg, rgba(14, 16, 16, 0.24) 0%, rgba(14, 16, 16, 0.14) 50%, rgba(14, 16, 16, 0.28) 100%)'
            : 'linear-gradient(180deg, rgba(15, 23, 20, 0.1) 0%, rgba(255, 255, 255, 0.03) 48%, rgba(15, 23, 20, 0.09) 100%)',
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
  const { lang, t } = usePreferences()
  const title = lang === 'en' ? background.titleEn : background.titleTh

  return (
    <footer className="flex flex-wrap items-center justify-between gap-2 pt-2 text-xs text-white">
      <div className="inline-flex items-center gap-1.5 rounded-full border border-white/25 bg-black/25 px-3 py-1.5 backdrop-blur-md">
        <ImageIcon className="h-3.5 w-3.5 shrink-0 text-white/85" />
        <span className="truncate drop-shadow-xs">
          {isDaily ? t.dailyNaturePrefix : t.naturePrefix}
          {title}
        </span>
      </div>

      <div className="inline-flex items-center gap-1 rounded-full border border-white/25 bg-black/25 p-1 backdrop-blur-md">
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
          onClick={onToggleSurfaceMode}
          className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] text-white/95 transition hover:bg-white/20 cursor-pointer"
        >
          <Eye className="h-3 w-3" />
          <span>{surfaceMode === 'glass' ? t.solidSurface : t.glassSurface}</span>
        </button>
      </div>
    </footer>
  )
}

export { NATURE_BACKGROUNDS }
