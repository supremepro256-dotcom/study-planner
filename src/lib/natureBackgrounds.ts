import { getDayOfYear } from './date'

export interface NatureBackground {
  id: string
  titleTh: string
  titleEn: string
  moodTh: string
  url: string
  fallbackGradient: string
}

/**
 * 31 verified high-resolution nature photographs from Unsplash CDN.
 * Rotates automatically every day based on the current local date — no API key required.
 */
export const NATURE_BACKGROUNDS: NatureBackground[] = [
  {
    id: 'photo-1470071459604-3b5ec3a7fe05',
    titleTh: 'หุบเขาในม่านหมอกยามเช้า',
    titleEn: 'Misty Morning Valley',
    moodTh: 'สงบและมีสมาธิ',
    url: 'https://images.unsplash.com/photo-1470071459604-3b5ec3a7fe05?auto=format&fit=crop&w=1920&q=85',
    fallbackGradient: 'linear-gradient(145deg, #243b35 0%, #3d5a52 50%, #7d968d 100%)',
  },
  {
    id: 'photo-1441974231531-c6227db76b6e',
    titleTh: 'แสงแดดอ่อนลอดผ่านป่าสีเขียว',
    titleEn: 'Sunbeams Through Emerald Woods',
    moodTh: 'สดชื่นและผ่อนคลาย',
    url: 'https://images.unsplash.com/photo-1441974231531-c6227db76b6e?auto=format&fit=crop&w=1920&q=85',
    fallbackGradient: 'linear-gradient(145deg, #1d3628 0%, #3a5f44 55%, #7ea074 100%)',
  },
  {
    id: 'photo-1501854140801-50d01698950b',
    titleTh: 'ทิวเขาเขียวขจีสุดสายตา',
    titleEn: 'Rolling Green Highlands',
    moodTh: 'โปร่งโล่งสบายตา',
    url: 'https://images.unsplash.com/photo-1501854140801-50d01698950b?auto=format&fit=crop&w=1920&q=85',
    fallbackGradient: 'linear-gradient(145deg, #274437 0%, #4b745d 55%, #8dab96 100%)',
  },
  {
    id: 'photo-1469474968028-56623f02e42e',
    titleTh: 'แสงแรกเหนือยอดเขาสูง',
    titleEn: 'First Light Over Mountain Ridges',
    moodTh: 'อบอุ่นและมีพลัง',
    url: 'https://images.unsplash.com/photo-1469474968028-56623f02e42e?auto=format&fit=crop&w=1920&q=85',
    fallbackGradient: 'linear-gradient(145deg, #2d3e3f 0%, #5e6d68 50%, #c6a98a 100%)',
  },
  {
    id: 'photo-1472214103451-9374bd1c798e',
    titleTh: 'ทุ่งหญ้าสีเขียวใต้ฟ้ากว้าง',
    titleEn: 'Quiet Green Meadow',
    moodTh: 'เงียบสงบและเรียบง่าย',
    url: 'https://images.unsplash.com/photo-1472214103451-9374bd1c798e?auto=format&fit=crop&w=1920&q=85',
    fallbackGradient: 'linear-gradient(145deg, #2e483c 0%, #587860 55%, #9eb398 100%)',
  },
  {
    id: 'photo-1426604966848-d7adac402bff',
    titleTh: 'สายน้ำและแนวป่าอันร่มรื่น',
    titleEn: 'Serene River & Forest',
    moodTh: 'เย็นตาและจดจ่อ',
    url: 'https://images.unsplash.com/photo-1426604966848-d7adac402bff?auto=format&fit=crop&w=1920&q=85',
    fallbackGradient: 'linear-gradient(145deg, #1f393c 0%, #3e6468 55%, #7c9fa1 100%)',
  },
  {
    id: 'photo-1506744038136-46273834b3fb',
    titleTh: 'ทะเลสาบสะท้อนแนวขุนเขา',
    titleEn: 'Still Mountain Lake',
    moodTh: 'นิ่งสงบดั่งผิวน้ำ',
    url: 'https://images.unsplash.com/photo-1506744038136-46273834b3fb?auto=format&fit=crop&w=1920&q=85',
    fallbackGradient: 'linear-gradient(145deg, #213745 0%, #446577 55%, #89a5b3 100%)',
  },
  {
    id: 'photo-1433086966358-54859d0ed716',
    titleTh: 'น้ำตกกลางป่าใหญ่',
    titleEn: 'Forest Waterfall Retreat',
    moodTh: 'ชุ่มฉ่ำและมีชีวิตชีวา',
    url: 'https://images.unsplash.com/photo-1433086966358-54859d0ed716?auto=format&fit=crop&w=1920&q=85',
    fallbackGradient: 'linear-gradient(145deg, #1b362f 0%, #375e53 55%, #73998c 100%)',
  },
  {
    id: 'photo-1511497584788-876760111969',
    titleTh: 'ป่าสนเงียบสงบในสายหมอก',
    titleEn: 'Tranquil Misty Pines',
    moodTh: 'นุ่มนวลและมีระเบียบ',
    url: 'https://images.unsplash.com/photo-1511497584788-876760111969?auto=format&fit=crop&w=1920&q=85',
    fallbackGradient: 'linear-gradient(145deg, #1f332c 0%, #3c574d 55%, #7b9389 100%)',
  },
  {
    id: 'photo-1448375240586-882707db888b',
    titleTh: 'เส้นทางเดินกลางป่าสนสูง',
    titleEn: 'Tall Pine Trail',
    moodTh: 'ก้าวไปทีละขั้นอย่างมั่นคง',
    url: 'https://images.unsplash.com/photo-1448375240586-882707db888b?auto=format&fit=crop&w=1920&q=85',
    fallbackGradient: 'linear-gradient(145deg, #1e3124 0%, #3b5842 55%, #789378 100%)',
  },
  {
    id: 'photo-1507525428034-b723cf961d3e',
    titleTh: 'คลื่นทะเลแผ่วเบาในยามเช้า',
    titleEn: 'Calm Morning Shore',
    moodTh: 'เบาสบายและปลอดโปร่ง',
    url: 'https://images.unsplash.com/photo-1507525428034-b723cf961d3e?auto=format&fit=crop&w=1920&q=85',
    fallbackGradient: 'linear-gradient(145deg, #274a59 0%, #4e7f91 55%, #a7c5cd 100%)',
  },
  {
    id: 'photo-1464822759023-fed622ff2c3b',
    titleTh: 'ยอดเขาหินปูนท่ามกลางเมฆขาว',
    titleEn: 'Alpine Peaks Above Clouds',
    moodTh: 'มุ่งมั่นสู่เป้าหมาย',
    url: 'https://images.unsplash.com/photo-1464822759023-fed622ff2c3b?auto=format&fit=crop&w=1920&q=85',
    fallbackGradient: 'linear-gradient(145deg, #243440 0%, #4b6170 55%, #93a7b5 100%)',
  },
  {
    id: 'photo-1505765050516-f72dcac9c60e',
    titleTh: 'แนวป่าและยอดเขาในวันฟ้าใส',
    titleEn: 'Clear Sky Mountain Forest',
    moodTh: 'แจ่มใสและพร้อมเรียนรู้',
    url: 'https://images.unsplash.com/photo-1505765050516-f72dcac9c60e?auto=format&fit=crop&w=1920&q=85',
    fallbackGradient: 'linear-gradient(145deg, #263f38 0%, #496e63 55%, #8ca89f 100%)',
  },
  {
    id: 'photo-1518495973542-4542c06a5843',
    titleTh: 'แสงอุ่นส่องผ่านยอดไม้',
    titleEn: 'Golden Canopy Sunlight',
    moodTh: 'อบอุ่นและอ่อนโยน',
    url: 'https://images.unsplash.com/photo-1518495973542-4542c06a5843?auto=format&fit=crop&w=1920&q=85',
    fallbackGradient: 'linear-gradient(145deg, #2e3d28 0%, #5b6d46 55%, #aba879 100%)',
  },
  {
    id: 'photo-1475924156734-496f6cac6ec1',
    titleTh: 'ชายฝั่งสงบใต้แสงอาทิตย์อ่อน',
    titleEn: 'Gentle Sunrise Coastline',
    moodTh: 'ผ่อนคลายสายตา',
    url: 'https://images.unsplash.com/photo-1475924156734-496f6cac6ec1?auto=format&fit=crop&w=1920&q=85',
    fallbackGradient: 'linear-gradient(145deg, #2d3e4f 0%, #5d6f7e 55%, #b8a396 100%)',
  },
  {
    id: 'photo-1502082553048-f009c37129b9',
    titleTh: 'ร่มไม้ใหญ่กลางสวนธรรมชาติ',
    titleEn: 'Sheltered Ancient Oak',
    moodTh: 'ร่มรื่นและมั่นคง',
    url: 'https://images.unsplash.com/photo-1502082553048-f009c37129b9?auto=format&fit=crop&w=1920&q=85',
    fallbackGradient: 'linear-gradient(145deg, #233c2a 0%, #466c4c 55%, #89a886 100%)',
  },
  {
    id: 'photo-1439853949127-fa647821eba0',
    titleTh: 'ผืนน้ำสีครามกลางหุบเขา',
    titleEn: 'Deep Blue Mountain Waters',
    moodTh: 'ลึกซึ้งและเยือกเย็น',
    url: 'https://images.unsplash.com/photo-1439853949127-fa647821eba0?auto=format&fit=crop&w=1920&q=85',
    fallbackGradient: 'linear-gradient(145deg, #1d3544 0%, #3a5d72 55%, #7c9fb2 100%)',
  },
  {
    id: 'photo-1506905925346-21bda4d32df4',
    titleTh: 'ยอดเขาแอลป์ท่ามกลางสายหมอกยามเช้า',
    titleEn: 'Alpine Peaks in Morning Mist',
    moodTh: 'สงบนิ่งและปลอดโปร่ง',
    url: 'https://images.unsplash.com/photo-1506905925346-21bda4d32df4?auto=format&fit=crop&w=1920&q=85',
    fallbackGradient: 'linear-gradient(145deg, #243642 0%, #4b6778 55%, #9cb3bf 100%)',
  },
  {
    id: 'photo-1465146344425-f00d5f5c8f07',
    titleTh: 'ดอกไม้ป่าและทุ่งหญ้าธรรมชาติ',
    titleEn: 'Wildflowers & Natural Meadow',
    moodTh: 'อ่อนหวานและสดใส',
    url: 'https://images.unsplash.com/photo-1465146344425-f00d5f5c8f07?auto=format&fit=crop&w=1920&q=85',
    fallbackGradient: 'linear-gradient(145deg, #2d3d2f 0%, #5b6d55 55%, #b19c7e 100%)',
  },
  {
    id: 'photo-1500534314209-a25ddb2bd429',
    titleTh: 'ยอดเขาสูงเหนือทะเลหมอก',
    titleEn: 'Summits Above a Sea of Fog',
    moodTh: 'ปลอดโปร่งและมองไกล',
    url: 'https://images.unsplash.com/photo-1500534314209-a25ddb2bd429?auto=format&fit=crop&w=1920&q=85',
    fallbackGradient: 'linear-gradient(145deg, #273842 0%, #4e6573 55%, #99aeb8 100%)',
  },
  {
    id: 'photo-1447752875215-b2761acb3c5d',
    titleTh: 'สะพานไม้กลางป่าใบไม้เปลี่ยนสี',
    titleEn: 'Autumn Woodland Footbridge',
    moodTh: 'อบอุ่นและมีเสน่ห์',
    url: 'https://images.unsplash.com/photo-1447752875215-b2761acb3c5d?auto=format&fit=crop&w=1920&q=85',
    fallbackGradient: 'linear-gradient(145deg, #363829 0%, #685c42 55%, #b19471 100%)',
  },
  {
    id: 'photo-1510784722466-f2aa9c52fff6',
    titleTh: 'ทิวเขาเรียงรายในแสงสีทอง',
    titleEn: 'Golden Hour Mountain Layers',
    moodTh: 'สง่างามและสงบใจ',
    url: 'https://images.unsplash.com/photo-1510784722466-f2aa9c52fff6?auto=format&fit=crop&w=1920&q=85',
    fallbackGradient: 'linear-gradient(145deg, #2b3a3e 0%, #586a6b 55%, #b59d82 100%)',
  },
  {
    id: 'photo-1470252649378-9c29740c9fa8',
    titleTh: 'รุ่งอรุณเหนือทุ่งกว้าง',
    titleEn: 'Dawn Over Open Fields',
    moodTh: 'เริ่มต้นวันใหม่อย่างสดใส',
    url: 'https://images.unsplash.com/photo-1470252649378-9c29740c9fa8?auto=format&fit=crop&w=1920&q=85',
    fallbackGradient: 'linear-gradient(145deg, #353f3c 0%, #6f7565 55%, #cbb28b 100%)',
  },
  {
    id: 'photo-1513836279014-a89f7a76ae86',
    titleTh: 'เรือนยอดไม้สูงตระหง่าน',
    titleEn: 'Towering Forest Canopy',
    moodTh: 'เติบโตและมั่นคง',
    url: 'https://images.unsplash.com/photo-1513836279014-a89f7a76ae86?auto=format&fit=crop&w=1920&q=85',
    fallbackGradient: 'linear-gradient(145deg, #1d3228 0%, #375748 55%, #739382 100%)',
  },
  {
    id: 'photo-1434725039720-aaad6dd32dfe',
    titleTh: 'เนินเขาเขียวและแสงแดดอ่อน',
    titleEn: 'Sunlit Green Hills',
    moodTh: 'เรียบง่ายและเบาสบาย',
    url: 'https://images.unsplash.com/photo-1434725039720-aaad6dd32dfe?auto=format&fit=crop&w=1920&q=85',
    fallbackGradient: 'linear-gradient(145deg, #2c4536 0%, #54795d 55%, #9cb599 100%)',
  },
  {
    id: 'photo-1418065460487-3e41a6c84dc5',
    titleTh: 'ป่าหมอกอันเงียบสงัด',
    titleEn: 'Still Mist in the Pines',
    moodTh: 'ลึกซึ้งและมีสมาธิ',
    url: 'https://images.unsplash.com/photo-1418065460487-3e41a6c84dc5?auto=format&fit=crop&w=1920&q=85',
    fallbackGradient: 'linear-gradient(145deg, #213430 0%, #435e57 55%, #849c95 100%)',
  },
  {
    id: 'photo-1476514525535-07fb3b4ae5f1',
    titleTh: 'ทะเลสาบสีมรกตกลางขุนเขา',
    titleEn: 'Emerald Alpine Lake',
    moodTh: 'สงบงามและเย็นตา',
    url: 'https://images.unsplash.com/photo-1476514525535-07fb3b4ae5f1?auto=format&fit=crop&w=1920&q=85',
    fallbackGradient: 'linear-gradient(145deg, #1e3b40 0%, #3d6b70 55%, #84acb0 100%)',
  },
  {
    id: 'photo-1508739773434-c26b3d09e071',
    titleTh: 'ขอบฟ้าสีพาสเทลเหนือแนวเขา',
    titleEn: 'Pastel Horizon Over Ridges',
    moodTh: 'นุ่มนวลและผ่อนคลาย',
    url: 'https://images.unsplash.com/photo-1508739773434-c26b3d09e071?auto=format&fit=crop&w=1920&q=85',
    fallbackGradient: 'linear-gradient(145deg, #323c4a 0%, #666c7c 55%, #b8a6ad 100%)',
  },
  {
    id: 'photo-1494500764479-0c8f2919a3d8',
    titleTh: 'เงาสะท้อนภูเขาบนผืนน้ำใส',
    titleEn: 'Mirror Lake Reflections',
    moodTh: 'สมดุลและกระจ่างชัด',
    url: 'https://images.unsplash.com/photo-1494500764479-0c8f2919a3d8?auto=format&fit=crop&w=1920&q=85',
    fallbackGradient: 'linear-gradient(145deg, #203744 0%, #416274 55%, #8ba6b5 100%)',
  },
  {
    id: 'photo-1509316975850-ff9c5deb0cd9',
    titleTh: 'แสงยามเย็นเหนือภูมิประเทศธรรมชาติ',
    titleEn: 'Warm Evening Landscape',
    moodTh: 'อบอุ่นและมีมิติ',
    url: 'https://images.unsplash.com/photo-1509316975850-ff9c5deb0cd9?auto=format&fit=crop&w=1920&q=85',
    fallbackGradient: 'linear-gradient(145deg, #42362c 0%, #7d634e 55%, #c2a68d 100%)',
  },
  {
    id: 'photo-1519681393784-d120267933ba',
    titleTh: 'ขุนเขาใต้หมู่ดาวยามค่ำคืน',
    titleEn: 'Starlit Mountain Peaks',
    moodTh: 'เงียบสงบเหมาะกับการทบทวน',
    url: 'https://images.unsplash.com/photo-1519681393784-d120267933ba?auto=format&fit=crop&w=1920&q=85',
    fallbackGradient: 'linear-gradient(145deg, #1b2738 0%, #344a63 55%, #6a829c 100%)',
  },
]

export function getDailyBackgroundIndex(date: Date = new Date()): number {
  const dayOfYear = getDayOfYear(date)
  const yearSeed = date.getFullYear() * 7
  return (dayOfYear + yearSeed) % NATURE_BACKGROUNDS.length
}

export function getDailyNatureBackground(date: Date = new Date()): NatureBackground {
  return NATURE_BACKGROUNDS[getDailyBackgroundIndex(date)]
}
