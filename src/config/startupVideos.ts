/**
 * ============================================================================
 * Startup Background Video Config (10 Random Clips)
 * ============================================================================
 * Every time the web/app opens, 1 clip is randomly chosen from this list and
 * played automatically (autoPlay, muted, loop, playsInline).
 *
 * วิธีเปลี่ยนลิงก์วิดีโอเองในภายหลัง:
 *   เพียงแก้ค่า `videoUrl1080p` (และ `videoUrl4k` / `posterUrl` ถ้ามี)
 *   ของแต่ละรายการด้านล่างนี้ให้เป็น URL ไฟล์ .mp4 ที่ต้องการได้เลยทันที
 * ============================================================================
 */

export interface StartupVideoEntry {
  id: string
  emoji: string
  shortTh: string
  shortEn: string
  titleTh: string
  titleEn: string
  moodTh: string
  moodEn: string
  sourceCredit: string
  /** Primary HD video URL (played by default on startup — edit freely) */
  videoUrl1080p: string
  /** Optional 4K Ultra HD video URL (falls back to videoUrl1080p if identical) */
  videoUrl4k: string
  /** Still poster shown instantaneously before the first video frame decodes */
  posterUrl: string
  fallbackPhotoUrl: string
  fallbackGradient: string
}

export const STARTUP_VIDEOS: StartupVideoEntry[] = [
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
  {
    id: 'snowy-peaks',
    emoji: '❄️',
    shortTh: 'ภูเขาหิมะ',
    shortEn: 'Snow Peaks',
    titleTh: 'ภูเขาหิมะและทะเลสาบน้ำแข็ง',
    titleEn: 'Snowy Mountain Peaks',
    moodTh: 'เย็นสบายตา สงบนิ่งกลางฤดูหนาว',
    moodEn: 'Crisp snow-covered alpine peaks and glacial stillness',
    sourceCredit: 'Pexels',
    videoUrl1080p:
      'https://videos.pexels.com/video-files/16272616/16272616-hd_1920_1080_30fps.mp4',
    videoUrl4k:
      'https://videos.pexels.com/video-files/16272616/16272616-uhd_3840_2160_30fps.mp4',
    posterUrl:
      'https://images.pexels.com/photos/10825993/pexels-photo-10825993.jpeg?auto=compress&cs=tinysrgb&w=1920',
    fallbackPhotoUrl:
      'https://images.unsplash.com/photo-1506905925346-21bda4d32df4?auto=format&fit=crop&w=2560&q=85',
    fallbackGradient:
      'linear-gradient(145deg, #213746 0%, #4b6e82 55%, #a1becb 100%)',
  },
  {
    id: 'clouds-sky',
    emoji: '☁️',
    shortTh: 'ท้องฟ้าและเมฆ',
    shortEn: 'Clouds & Sky',
    titleTh: 'ท้องฟ้าและหมู่เมฆเคลื่อนไหว',
    titleEn: 'Drifting Clouds & Sky',
    moodTh: 'ปลอดโปร่งเบาสบายดั่งปุยเมฆลอยผ่าน',
    moodEn: 'Soft golden clouds drifting slowly across a wide sky',
    sourceCredit: 'Pexels',
    videoUrl1080p:
      'https://videos.pexels.com/video-files/14189135/14189135-hd_1920_1080_25fps.mp4',
    videoUrl4k:
      'https://videos.pexels.com/video-files/14189135/14189135-uhd_3840_2160_25fps.mp4',
    posterUrl:
      'https://images.pexels.com/photos/29034977/pexels-photo-29034977.jpeg?auto=compress&cs=tinysrgb&w=1920',
    fallbackPhotoUrl:
      'https://images.pexels.com/photos/36459402/pexels-photo-36459402.jpeg?auto=compress&cs=tinysrgb&w=1920',
    fallbackGradient:
      'linear-gradient(145deg, #273746 0%, #5a6f7f 55%, #c8ad94 100%)',
  },
  {
    id: 'flower-meadow',
    emoji: '🌸',
    shortTh: 'ทุ่งดอกไม้',
    shortEn: 'Flower Meadow',
    titleTh: 'ทุ่งดอกไม้และสายลม',
    titleEn: 'Blooming Flower Meadow',
    moodTh: 'สดใสอ่อนโยนท่ามกลางดอกไม้ไหวตามลม',
    moodEn: 'Sunlit meadow wildflowers swaying gently in the breeze',
    sourceCredit: 'Pexels',
    videoUrl1080p:
      'https://videos.pexels.com/video-files/13577883/13577883-hd_1920_1080_30fps.mp4',
    videoUrl4k:
      'https://videos.pexels.com/video-files/13577883/13577883-uhd_3840_2160_30fps.mp4',
    posterUrl:
      'https://images.pexels.com/videos/13577883/pexels-photo-13577883.jpeg?auto=compress&cs=tinysrgb&w=1920',
    fallbackPhotoUrl:
      'https://images.unsplash.com/photo-1465146344425-f00d5f5c8f07?auto=format&fit=crop&w=2560&q=85',
    fallbackGradient:
      'linear-gradient(145deg, #2d3d2f 0%, #5b6d55 55%, #b19c7e 100%)',
  },
  {
    id: 'starry-night',
    emoji: '✨',
    shortTh: 'ฟ้าดาวราตรี',
    shortEn: 'Starry Night',
    titleTh: 'ท้องฟ้ายามค่ำคืนและทางช้างเผือก',
    titleEn: 'Starry Night & Milky Way',
    moodTh: 'เงียบสงัดใต้ท้องฟ้าดาว เหมาะกับการอ่านดึก',
    moodEn: 'Peaceful starry night sky with the glowing Milky Way',
    sourceCredit: 'Pexels',
    videoUrl1080p:
      'https://videos.pexels.com/video-files/9557758/9557758-hd_1920_1080_24fps.mp4',
    videoUrl4k:
      'https://videos.pexels.com/video-files/9557758/9557758-uhd_3840_2160_24fps.mp4',
    posterUrl:
      'https://images.unsplash.com/photo-1519681393784-d120267933ba?auto=format&fit=crop&w=2560&q=85',
    fallbackPhotoUrl:
      'https://images.pexels.com/photos/28920480/pexels-photo-28920480.jpeg?auto=compress&cs=tinysrgb&w=1920',
    fallbackGradient:
      'linear-gradient(145deg, #131d2e 0%, #2a3e5e 55%, #657b9e 100%)',
  },
  {
    id: 'lakeside-sunset',
    emoji: '🌇',
    shortTh: 'ริมทะเลสาบ',
    shortEn: 'Lake Sunset',
    titleTh: 'พระอาทิตย์ตกริมทะเลสาบ',
    titleEn: 'Lakeside Sunset',
    moodTh: 'อบอุ่นผ่อนคลายกับแสงสีทองสะท้อนผิวน้ำ',
    moodEn: 'Golden hour sunset shimmering across a tranquil lake',
    sourceCredit: 'Pexels',
    videoUrl1080p:
      'https://videos.pexels.com/video-files/19506580/19506580-hd_1920_1080_30fps.mp4',
    videoUrl4k:
      'https://videos.pexels.com/video-files/19506580/19506580-uhd_3840_2160_30fps.mp4',
    posterUrl:
      'https://images.pexels.com/photos/1703836/pexels-photo-1703836.jpeg?auto=compress&cs=tinysrgb&w=1920',
    fallbackPhotoUrl:
      'https://images.unsplash.com/photo-1506744038136-46273834b3fb?auto=format&fit=crop&w=2560&q=85',
    fallbackGradient:
      'linear-gradient(145deg, #363434 0%, #755f4d 55%, #cda279 100%)',
  },
]

const LAST_STARTUP_VIDEO_KEY = 'study_planner_last_startup_video_id_v1'

/**
 * Picks 1 random clip from the 10 startup videos on every visit/page open,
 * avoiding repeating the immediate previous visit's clip when possible.
 */
export function pickRandomStartupVideoId(): string {
  let prevId: string | null = null
  try {
    prevId = window.localStorage.getItem(LAST_STARTUP_VIDEO_KEY)
  } catch {
    // ignore storage access issues
  }
  const pool =
    prevId && STARTUP_VIDEOS.length > 1
      ? STARTUP_VIDEOS.filter((v) => v.id !== prevId)
      : STARTUP_VIDEOS
  const picked =
    pool[Math.floor(Math.random() * pool.length)] ?? STARTUP_VIDEOS[0]
  try {
    window.localStorage.setItem(LAST_STARTUP_VIDEO_KEY, picked.id)
  } catch {
    // ignore storage access issues
  }
  return picked.id
}
