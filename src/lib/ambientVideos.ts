import type { VideoQuality } from '../types'

export interface AmbientNatureVideo {
  id: string
  emoji: string
  shortTh: string
  shortEn: string
  titleTh: string
  titleEn: string
  moodTh: string
  moodEn: string
  sourceCredit: string
  videoUrl1080p: string
  videoUrl4k: string
  posterUrl: string
  fallbackPhotoUrl: string
  fallbackGradient: string
}

/**
 * Curated watermark-free Full HD (1920x1080) and 4K Ultra HD (3840x2160)
 * silent looping ambient nature videos from Pexels CDN, paired with matching
 * high-resolution still posters so there is never a black frame while buffering.
 */
export const AMBIENT_NATURE_VIDEOS: AmbientNatureVideo[] = [
  {
    id: 'mountains-mist',
    emoji: '🏔️',
    shortTh: 'ภูเขา',
    shortEn: 'Mountains',
    titleTh: 'ภูเขาและหมอกยามเช้า',
    titleEn: 'Mountains & Mist',
    moodTh: 'สงบเยือกเย็น เติมสมาธิยามเช้า',
    moodEn: 'Calm morning mist drifting over pine hills',
    sourceCredit: 'Pexels',
    videoUrl1080p:
      'https://videos.pexels.com/video-files/5155375/5155375-hd_1920_1080_25fps.mp4',
    videoUrl4k:
      'https://videos.pexels.com/video-files/5155375/5155375-uhd_3840_2160_25fps.mp4',
    posterUrl:
      'https://images.pexels.com/videos/5155375/pexels-photo-5155375.jpeg?auto=compress&cs=tinysrgb&w=1920',
    fallbackPhotoUrl:
      'https://images.unsplash.com/photo-1470071459604-3b5ec3a7fe05?auto=format&fit=crop&w=2560&q=85',
    fallbackGradient:
      'linear-gradient(145deg, #243b35 0%, #3d5a52 50%, #7d968d 100%)',
  },
  {
    id: 'river-waterfall',
    emoji: '🌊',
    shortTh: 'แม่น้ำ',
    shortEn: 'Waterfall',
    titleTh: 'แม่น้ำและน้ำตกไหล',
    titleEn: 'River & Waterfall',
    moodTh: 'สายน้ำไหลริน สดชื่นและผ่อนคลาย',
    moodEn: 'Flowing forest stream and gentle waterfall',
    sourceCredit: 'Pexels',
    videoUrl1080p:
      'https://videos.pexels.com/video-files/2253469/2253469-hd_1920_1080_24fps.mp4',
    videoUrl4k:
      'https://videos.pexels.com/video-files/2253469/2253469-uhd_3840_2160_24fps.mp4',
    posterUrl:
      'https://images.pexels.com/videos/2253469/free-video-2253469.jpg?auto=compress&cs=tinysrgb&w=1920',
    fallbackPhotoUrl:
      'https://images.unsplash.com/photo-1433086966358-54859d0ed716?auto=format&fit=crop&w=2560&q=85',
    fallbackGradient:
      'linear-gradient(145deg, #1b362f 0%, #375e53 55%, #73998c 100%)',
  },
  {
    id: 'ocean-cliff',
    emoji: '🌅',
    shortTh: 'หน้าผา',
    shortEn: 'Ocean Cliff',
    titleTh: 'หน้าผาและคลื่นทะเล',
    titleEn: 'Ocean Cliff & Waves',
    moodTh: 'ปลอดโปร่งรับลมทะเลและเกลียวคลื่น',
    moodEn: 'Coastal cliffs with steady rhythmic waves',
    sourceCredit: 'Pexels',
    videoUrl1080p:
      'https://videos.pexels.com/video-files/13905452/13905452-hd_1920_1080_60fps.mp4',
    videoUrl4k:
      'https://videos.pexels.com/video-files/13905452/13905452-uhd_3840_2160_60fps.mp4',
    posterUrl:
      'https://images.unsplash.com/photo-1505118380757-91f5f5632de0?auto=format&fit=crop&w=2560&q=85',
    fallbackPhotoUrl:
      'https://images.unsplash.com/photo-1507525428034-b723cf961d3e?auto=format&fit=crop&w=2560&q=85',
    fallbackGradient:
      'linear-gradient(145deg, #1f3c4d 0%, #3f6f82 55%, #8bb4c0 100%)',
  },
  {
    id: 'aurora-borealis',
    emoji: '🌌',
    shortTh: 'แสงออโรล่า',
    shortEn: 'Aurora',
    titleTh: 'แสงออโรล่า',
    titleEn: 'Aurora Borealis',
    moodTh: 'เงียบสงบใต้ท้องฟ้ายามค่ำคืน',
    moodEn: 'Northern lights dancing over a winter mountain lake',
    sourceCredit: 'Pexels',
    videoUrl1080p:
      'https://videos.pexels.com/video-files/11860943/11860943-hd_1920_1080_25fps.mp4',
    videoUrl4k:
      'https://videos.pexels.com/video-files/11860943/11860943-uhd_3840_2160_25fps.mp4',
    posterUrl:
      'https://images.unsplash.com/photo-1531366936337-7c912a4589a7?auto=format&fit=crop&w=2560&q=85',
    fallbackPhotoUrl:
      'https://images.unsplash.com/photo-1483347756197-71ef80e95f73?auto=format&fit=crop&w=2560&q=85',
    fallbackGradient:
      'linear-gradient(145deg, #0d1f2d 0%, #1b434c 55%, #3f7d6e 100%)',
  },
  {
    id: 'rainforest',
    emoji: '🌧️',
    shortTh: 'ป่าฝน',
    shortEn: 'Rainforest',
    titleTh: 'ป่าฝนและหยดน้ำ',
    titleEn: 'Rainforest',
    moodTh: 'ฝนโปรยปรายกลางป่าใหญ่ เพิ่มความจดจ่อ',
    moodEn: 'Gentle rainfall across fresh green rainforest leaves',
    sourceCredit: 'Pexels',
    videoUrl1080p:
      'https://videos.pexels.com/video-files/9080285/9080285-hd_1920_1080_24fps.mp4',
    videoUrl4k:
      'https://videos.pexels.com/video-files/9080285/9080285-uhd_3840_2160_24fps.mp4',
    posterUrl:
      'https://images.unsplash.com/photo-1441974231531-c6227db76b6e?auto=format&fit=crop&w=2560&q=85',
    fallbackPhotoUrl:
      'https://images.unsplash.com/photo-1511497584788-876760111969?auto=format&fit=crop&w=2560&q=85',
    fallbackGradient:
      'linear-gradient(145deg, #1d3628 0%, #3a5f44 55%, #7ea074 100%)',
  },
]

export const DEFAULT_AMBIENT_VIDEO_ID = AMBIENT_NATURE_VIDEOS[0].id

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
  return pool[Math.floor(Math.random() * pool.length)].id
}
