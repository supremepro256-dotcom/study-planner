import { Eye, Image as ImageIcon, RotateCcw, Sparkles } from 'lucide-react'
import { useEffect, useState } from 'react'
import {
  NATURE_BACKGROUNDS,
  type NatureBackground as NatureBgData,
} from '../lib/natureBackgrounds'
import type { SurfaceMode } from '../types'

interface NatureBackgroundProps {
  background: NatureBgData
}

export function NatureBackground({ background }: NatureBackgroundProps) {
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
        alt={background.titleTh}
        loading="eager"
        decoding="async"
        onLoad={() => setLoadedUrl(background.url)}
        onError={() => setFailedUrl(background.url)}
        className={`h-full w-full object-cover object-center transition-opacity duration-700 ease-out ${
          isLoaded ? 'opacity-100 scale-100' : 'opacity-0 scale-[1.01]'
        }`}
      />
      {/* Soft readability veil so Notion cards remain calm & legible on any photo */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'linear-gradient(180deg, rgba(16, 24, 20, 0.24) 0%, rgba(16, 24, 20, 0.14) 45%, rgba(16, 24, 20, 0.34) 100%)',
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
  return (
    <footer className="flex flex-wrap items-center justify-between gap-2 pt-2 text-xs text-white/85">
      <div className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-black/30 px-3 py-1.5 backdrop-blur-md">
        <ImageIcon className="h-3.5 w-3.5 shrink-0 text-white/75" />
        <span className="truncate">
          {isDaily ? 'ภาพธรรมชาติประจำวันนี้ • ' : 'ภาพธรรมชาติ • '}
          {background.titleTh}
        </span>
      </div>

      <div className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-black/30 p-1 backdrop-blur-md">
        <button
          type="button"
          onClick={onNextScene}
          title="เปลี่ยนดูภาพธรรมชาติอื่น"
          className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] text-white/90 transition hover:bg-white/15 cursor-pointer"
        >
          <Sparkles className="h-3 w-3" />
          <span>เปลี่ยนภาพ</span>
        </button>
        {!isDaily && (
          <button
            type="button"
            onClick={onResetDaily}
            title="กลับไปภาพประจำวันนี้"
            className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] text-white/90 transition hover:bg-white/15 cursor-pointer"
          >
            <RotateCcw className="h-3 w-3" />
            <span>ภาพวันนี้</span>
          </button>
        )}
        <button
          type="button"
          onClick={onToggleSurfaceMode}
          title="สลับความโปร่งแสงของกล่องเนื้อหา"
          className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] text-white/90 transition hover:bg-white/15 cursor-pointer"
        >
          <Eye className="h-3 w-3" />
          <span>{surfaceMode === 'glass' ? 'สีขาวทึบ' : 'โปร่งแสง'}</span>
        </button>
      </div>
    </footer>
  )
}

export { NATURE_BACKGROUNDS }
