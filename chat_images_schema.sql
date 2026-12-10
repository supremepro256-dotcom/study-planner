-- ============================================================================
-- Study Planner — Original-Quality Chat Images (Database + Supabase Storage)
-- รันไฟล์นี้ใน Supabase Dashboard → SQL Editor (Idempotent / รันซ้ำได้อย่างปลอดภัย)
-- ============================================================================

-- 1. เพิ่มคอลัมน์ image_url (text) ในตาราง public.messages
ALTER TABLE public.messages
  ADD COLUMN IF NOT EXISTS image_url text;

-- อนุญาตให้ส่งข้อความแบบมีเฉพาะรูปภาพ (image_url) โดยไม่บังคับต้องพิมพ์ข้อความ
ALTER TABLE public.messages
  ALTER COLUMN content SET DEFAULT '';

ALTER TABLE public.messages
  DROP CONSTRAINT IF EXISTS messages_content_check;

ALTER TABLE public.messages
  DROP CONSTRAINT IF EXISTS messages_content_or_image_check;

ALTER TABLE public.messages
  ADD CONSTRAINT messages_content_or_image_check
  CHECK (
    char_length(trim(COALESCE(content, ''))) > 0
    OR char_length(trim(COALESCE(image_url, ''))) > 0
  );

-- 2. สร้าง Storage Bucket ชื่อ "chat-images" แบบ Public (รองรับไฟล์ต้นฉบับขนาดใหญ่สูงสุด 50 MB)
INSERT INTO storage.buckets (id, name, public, file_size_limit)
VALUES ('chat-images', 'chat-images', true, 52428800)
ON CONFLICT (id) DO UPDATE
SET public = true,
    file_size_limit = EXCLUDED.file_size_limit;

-- 3. ตั้งค่า Storage RLS Policies สำหรับ Bucket "chat-images"
--    - อนุญาตให้ผู้ใช้ที่ล็อกอิน (และ Public URL จากหน้าแชท) เปิดดูและดาวน์โหลดรูปต้นฉบับได้
DROP POLICY IF EXISTS "Chat images are viewable by authenticated users and public URLs" ON storage.objects;
CREATE POLICY "Chat images are viewable by authenticated users and public URLs"
  ON storage.objects
  FOR SELECT
  USING (bucket_id = 'chat-images');

--    - อนุญาตให้ผู้ใช้ที่ล็อกอินอัปโหลดรูปภาพเข้าโฟลเดอร์ของตัวเอง (<user_id>/<filename>)
DROP POLICY IF EXISTS "Authenticated users can upload chat images" ON storage.objects;
CREATE POLICY "Authenticated users can upload chat images"
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'chat-images'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

--    - อนุญาตให้เจ้าของไฟล์ลบหรือจัดการรูปภาพที่ตัวเองอัปโหลดได้
DROP POLICY IF EXISTS "Users can delete their own chat images" ON storage.objects;
CREATE POLICY "Users can delete their own chat images"
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'chat-images'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );
