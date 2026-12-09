# Study Planner — แผนการอ่านหนังสือสไตล์มินิมอล (PWA)

เว็บแอปพลิเคชันวางแผนการอ่านหนังสือสไตล์มินิมอลคล้าย Notion ที่ใช้งานได้ทั้งบนคอมพิวเตอร์และติดตั้งเป็นแอปบนมือถือ Android (PWA) แบบเต็มจอ พร้อมระบบสมาชิก ระบบนับวันเข้าใช้งานต่อเนื่อง (Login Streak) พื้นหลังธรรมชาติเปลี่ยนใหม่ทุกวัน และกราฟติดตามความก้าวหน้าแบบเรียลไทม์

## เทคโนโลยีที่ใช้
- **Frontend:** React + TypeScript + Vite + Tailwind CSS v4
- **Icons & Charts:** Lucide React + Recharts
- **Backend & Auth:** Supabase (Auth + PostgreSQL + Row Level Security)
- **PWA:** `vite-plugin-pwa` (Web App Manifest + Service Worker + Maskable Icons)

## การตั้งค่าและเริ่มต้นใช้งาน

### 1. ติดตั้งแพ็กเกจ
```bash
npm install
```

### 2. ตั้งค่าไฟล์ `.env`
คัดลอกไฟล์ `.env.example` เป็น `.env` (ไฟล์ `.env` ถูกตั้งค่าใน `.gitignore` เพื่อไม่ให้ Push ขึ้น GitHub):
```env
VITE_SUPABASE_URL=[วาง Project URL ของคุณที่นี่]
VITE_SUPABASE_ANON_KEY=[วาง Publishable หรือ anon key ของคุณที่นี่]
```

### 3. สร้างฐานข้อมูลใน Supabase
เปิด **SQL Editor** ใน Supabase Dashboard แล้วรันคำสั่งทั้งหมดจากไฟล์ [`schema.sql`](./schema.sql) เพื่อสร้างตาราง `profiles` และ `tasks` พร้อม Trigger และนโยบาย Row Level Security (RLS)

### 4. รันบนเครื่อง (Development)
```bash
npm run dev
```

### 5. สร้างไฟล์สำหรับใช้งานจริง (Production Build & PWA)
```bash
npm run build
npm run preview
```

## การติดตั้งเป็นแอปบนมือถือ Android (PWA)
1. เปิดเว็บแอปผ่าน Google Chrome บนมือถือ Android (ผ่าน HTTPS หรือ localhost)
2. กดปุ่ม **ติดตั้งแอป** บนหน้าเว็บ หรือแตะเมนู `⋮` ของ Chrome แล้วเลือก **เพิ่มลงในหน้าจอหลัก (Add to Home screen) / ติดตั้งแอป**
3. เปิดใช้งานจากไอคอนบนหน้าจอหลักได้แบบเต็มจอ (Standalone)
