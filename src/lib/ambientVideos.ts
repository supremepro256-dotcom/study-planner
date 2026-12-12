import {
  STARTUP_VIDEOS,
  type StartupVideoEntry,
  pickRandomStartupVideoId,
} from '../config/startupVideos'
import type { VideoQuality } from '../types'

export type AmbientNatureVideo = StartupVideoEntry

/**
 * Re-exported directly from `src/config/startupVideos.ts` so editing any of the
 * 10 video URLs in `startupVideos.ts` automatically updates both the random
 * startup background video and Display Settings!
 */
export const AMBIENT_NATURE_VIDEOS: AmbientNatureVideo[] = STARTUP_VIDEOS

export const DEFAULT_AMBIENT_VIDEO_ID = AMBIENT_NATURE_VIDEOS[0].id

export { pickRandomStartupVideoId }

export function getAmbientVideoById(id: string): AmbientNatureVideo {
  return (
    AMBIENT_NATURE_VIDEOS.find((item) => item.id === id) ??
    AMBIENT_NATURE_VIDEOS[0]
  )
}

export function getAmbientVideoUrl(
  video: AmbientNatureVideo,
  quality: VideoQuality,
): string {
  return quality === '4k' ? video.videoUrl4k : video.videoUrl1080p
}

export function getRandomAmbientVideoId(excludeId?: string): string {
  const candidates = AMBIENT_NATURE_VIDEOS.filter((v) => v.id !== excludeId)
  const pool = candidates.length > 0 ? candidates : AMBIENT_NATURE_VIDEOS
  return pool[Math.floor(Math.random() * pool.length)]?.id ?? DEFAULT_AMBIENT_VIDEO_ID
}
