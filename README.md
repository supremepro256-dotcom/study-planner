# Study Planner — แผนการอ่านหนังสือและความสำเร็จประจำวัน (PWA)

เว็บแอปพลิเคชันวางแผนการอ่านหนังสือและติดตามความสำเร็จประจำวัน (Daily Habits) สไตล์มินิมอลคล้าย Notion ใช้งานได้ทั้งบนคอมพิวเตอร์และติดตั้งเป็นแอปบนมือถือ Android (PWA) แบบเต็มจอ

## ฟีเจอร์หลัก
- **ระบบสมาชิก & Google OAuth:** สมัครสมาชิก / ล็อกอินด้วยอีเมลและรหัสผ่าน หรือ **เข้าสู่ระบบด้วย Google** (`supabase.auth.signInWithOAuth`)
- **Login Streak (🔥):** นับจำนวนวันที่เข้าใช้งานติดกันอัตโนมัติใน Supabase (ข้ามวันรีเซ็ตเป็น 1)
- **Dark Mode / Light Mode & สลับภาษา TH / EN:** สลับโหมดมืด-สว่าง (บันทึกลง LocalStorage) และสลับภาษาไทย/อังกฤษได้ทันทีทุกหน้า
- **Study Planner:** เพิ่ม / แก้ไข / ลบ รายการอ่านหนังสือ แยกตามหมวดหมู่วิชา และติ๊กถูกขีดฆ่าเมื่อทำเสร็จ
- **ความสำเร็จประจำวัน (Daily Habits):** เพิ่ม / ลบ และติ๊กถูกกิจวัตรแต่ละวัน (เช่น ดื่มน้ำ 8 ขวด, ออกกำลังกาย, นอนก่อน 4 ทุ่ม) พร้อมแถบเลือกดูย้อนหลัง 7 วัน บันทึกลงตาราง `daily_habits`
- **Dashboard & กราฟซ้อนกัน:** กราฟ Donut Chart + แถบ Progress Bar และกราฟ `ComposedChart` ซ้อนเปรียบเทียบ % ความสำเร็จของ **การอ่านหนังสือ** กับ **ความสำเร็จประจำวัน** พร้อมตัวเลข % สรุปรวมแบบเรียลไทม์
- **เพื่อน & แชทสไตล์ LINE (Real-time) พร้อมส่งรูปภาพต้นฉบับและการแจ้งเตือน:** มี Friend ID ประจำตัว (`STU-XXXX`), ค้นหาและเพิ่มเพื่อนด้วย ID/อีเมล, ดู `% ความสำเร็จการอ่านหนังสือ` ของเพื่อน, แชทเรียลไทม์สไตล์ LINE รองรับการ **ส่งรูปภาพคุณภาพต้นฉบับไม่ลดคุณภาพ (Original Quality)** ผ่าน Supabase Storage Bucket `chat-images` พร้อม Full-screen Lightbox และดาวน์โหลดไฟล์ต้นฉบับ รวมถึงจุดแดงแจ้งเตือน, ป๊อปอัป Toast + เสียงแจ้งเตือน Web Audio API และ Web Push Notification
- **พื้นหลังธรรมชาติเปลี่ยนทุกวัน & วิดีโอธรรมชาติ (Ambient Videos):** เลือกโหมดพื้นหลังได้ 3 แบบในกล่องตั้งค่าหน้าจอมุมบนขวา — ภาพนิ่งเปลี่ยนทุกวันจาก Unsplash, วิดีโอธรรมชาติ HD เคลื่อนไหววนลูปไม่มีเสียง 5 บรรยากาศ (ภูเขาและหมอก, แม่น้ำและน้ำตก, หน้าผาและคลื่นทะเล, แสงออโรล่า, ป่าฝน) พร้อมปุ่มสุ่มฉาก และโหมดปิดการเคลื่อนไหวประหยัดแบตเตอรี่ รวมถึงแถบปรับความสว่างพื้นหลังและความโปร่งแสงของการ์ด
- **นาฬิกาและตัวจับเวลาอ่านหนังสือ (Clock & Background Timer):** การ์ดนาฬิกาดิจิทัลมินิมอล (`ชั่วโมง:นาที` พร้อมสวิตช์เปิด-ปิดหน่วยวินาที) และโหมด Pomodoro / จับเวลาเดินหน้า พร้อมระบบ **Background Sync** ที่คำนวณจาก `Date.now()` ใน `localStorage` ให้เวลาเดินตรงเป๊ะแม้พับจอหรือปิดแอป
- **คู่มือสอนใช้งานครั้งแรก (Onboarding Tour) & ป้ายความปลอดภัย:** แนะนำวิธีใช้งานทีละขั้นตอนเมื่อเข้าสู่ระบบครั้งแรก พร้อมปุ่ม `?` มุมบนขวาสำหรับเปิดดูซ้ำ และป้ายยืนยันการเข้ารหัส/ความเป็นส่วนตัวทั้งในหน้าล็อกอินและแถบด้านล่าง
- **รองรับแอปมือถือ Android (PWA):** ติดตั้งลงหน้าจอมือถือ Android แบบเต็มจอ พร้อม Custom Service Worker (`injectManifest`) สำหรับ Web Push Notification

## การตั้งค่าและเริ่มต้นใช้งาน

### 1. ติดตั้งแพ็กเกจ
```bash
npm install
```

### 2. ตั้งค่าไฟล์ `.env`
คัดลอกไฟล์ `.env.example` เป็น `.env` (ไฟล์ `.env` ถูกกันไว้ใน `.gitignore` เพื่อไม่ให้ Push ขึ้น GitHub):
```env
VITE_SUPABASE_URL=[วาง Project URL ของคุณที่นี่]
VITE_SUPABASE_ANON_KEY=[วาง Publishable หรือ anon key ของคุณที่นี่]
VITE_VAPID_PUBLIC_KEY=[วาง VAPID Public Key ของคุณที่นี่]
```

### 3. สร้าง/อัปเดตฐานข้อมูล, Storage และ Web Push ใน Supabase
1. เปิด **SQL Editor** ใน Supabase Dashboard แล้วรัน [`schema.sql`](./schema.sql), [`push_schema.sql`](./push_schema.sql) และ [`chat_images_schema.sql`](./chat_images_schema.sql) เพื่อสร้างตาราง, คอลัมน์ `messages.image_url`, Storage Bucket `chat-images` และ RLS Policies ทั้งหมด
2. สร้าง Supabase Edge Function ชื่อ `send-push` จาก [`supabase/functions/send-push/index.ts`](./supabase/functions/send-push/index.ts) ตั้งค่า Secrets (`VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`) และผูก Database Webhook บนตาราง `public.messages` (เหตุการณ์ `INSERT`)

*(สำหรับปุ่มเข้าสู่ระบบด้วย Google ให้เปิดใช้ Google Provider ที่ Supabase Dashboard → Authentication → Providers → Google และตั้งค่า Redirect URL เป็นโดเมนของเว็บ)*

### 4. รันบนเครื่อง & Build
```bash
npm run dev
npm run build
```
