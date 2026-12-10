export interface AmbientNatureVideo {
  id: string
  emoji: string
  shortTh: string
  shortEn: string
  titleTh: string
  titleEn: string
  moodTh: string
  moodEn: string
  videoUrl: string
  posterUrl: string
  fallbackPhotoUrl: string
  fallbackGradient: string
}

/**
 * Curated free HD (1280x720) silent looping ambient nature videos from Mixkit CDN
 * with matching HD still posters shown instantly while the video buffers.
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
    videoUrl: 'https://assets.mixkit.co/videos/50869/50869-720.mp4',
    posterUrl: 'https://assets.mixkit.co/videos/50869/50869-thumb-720-0.jpg',
    fallbackPhotoUrl:
      'https://images.unsplash.com/photo-1470071459604-3b5ec3a7fe05?auto=format&fit=crop&w=1920&q=85',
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
    videoUrl: 'https://assets.mixkit.co/videos/2213/2213-720.mp4',
    posterUrl: 'https://assets.mixkit.co/videos/2213/2213-thumb-720-0.jpg',
    fallbackPhotoUrl:
      'https://images.unsplash.com/photo-1433086966358-54859d0ed716?auto=format&fit=crop&w=1920&q=85',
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
    videoUrl: 'https://assets.mixkit.co/videos/21201/21201-720.mp4',
    posterUrl: 'https://assets.mixkit.co/videos/21201/21201-thumb-720-0.jpg',
    fallbackPhotoUrl:
      'https://images.unsplash.com/photo-1507525428034-b723cf961d3e?auto=format&fit=crop&w=1920&q=85',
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
    moodEn: 'Northern lights dancing over a winter forest',
    videoUrl: 'https://assets.mixkit.co/videos/14214/14214-720.mp4',
    posterUrl: 'https://assets.mixkit.co/videos/14214/14214-thumb-720-0.jpg',
    fallbackPhotoUrl:
      'https://images.unsplash.com/photo-1531366936337-7c912a4589a7?auto=format&fit=crop&w=1920&q=85',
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
    moodEn: 'Gentle rainfall across a misty green rainforest',
    videoUrl: 'https://assets.mixkit.co/videos/22728/22728-720.mp4',
    posterUrl: 'https://assets.mixkit.co/videos/22728/22728-thumb-720-0.jpg',
    fallbackPhotoUrl:
      'https://images.unsplash.com/photo-1441974231531-c6227db76b6e?auto=format&fit=crop&w=1920&q=85',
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

export function getRandomAmbientVideoId(excludeId?: string): string {
  const candidates = AMBIENT_NATURE_VIDEOS.filter((v) => v.id !== excludeId)
  const pool = candidates.length > 0 ? candidates : AMBIENT_NATURE_VIDEOS
  return pool[Math.floor(Math.random() * pool.length)].id
}
