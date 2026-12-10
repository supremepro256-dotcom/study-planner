-- ============================================================================
-- Study Planner — LINE-Style Chat Upgrade (Read Receipt, Edit & Unsend)
-- ตารางจริงในโปรเจกต์: public.messages
-- คอลัมน์จริง: id, sender_id, receiver_id, content, image_url, media_url,
--             media_type, file_name, is_read, is_edited, created_at
-- รันไฟล์นี้ใน Supabase Dashboard → SQL Editor ได้ทันที (ปลอดภัยเมื่อรันซ้ำ)
-- ============================================================================

-- 1. เพิ่มคอลัมน์ is_read และ is_edited อย่างปลอดภัย (ถ้ายังไม่มี)
ALTER TABLE public.messages
  ADD COLUMN IF NOT EXISTS is_read boolean NOT NULL DEFAULT false;

ALTER TABLE public.messages
  ADD COLUMN IF NOT EXISTS is_edited boolean NOT NULL DEFAULT false;

-- สร้าง Index ช่วยให้การอัปเดตและเช็กสถานะยังไม่อ่านเร็วขึ้น
CREATE INDEX IF NOT EXISTS idx_messages_receiver_unread
  ON public.messages (receiver_id, is_read)
  WHERE is_read = false;

-- 2. เปิด Row Level Security (RLS) และตั้งค่าสิทธิ์ให้ครบ (SELECT / UPDATE / DELETE)
ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;

-- ผู้ส่งและผู้รับอ่านข้อความในห้องแชทของตัวเองได้
DROP POLICY IF EXISTS "Users can view their own messages" ON public.messages;
CREATE POLICY "Users can view their own messages"
  ON public.messages
  FOR SELECT
  TO authenticated
  USING (auth.uid() = sender_id OR auth.uid() = receiver_id);

-- ผู้รับอัปเดตสถานะอ่านแล้ว (is_read = true) ได้
DROP POLICY IF EXISTS "Receivers can mark messages as read" ON public.messages;
CREATE POLICY "Receivers can mark messages as read"
  ON public.messages
  FOR UPDATE
  TO authenticated
  USING (auth.uid() = receiver_id)
  WITH CHECK (auth.uid() = receiver_id);

-- ผู้ส่งแก้ไขข้อความของตัวเอง (content, is_edited = true) ได้
DROP POLICY IF EXISTS "Senders can edit their own messages" ON public.messages;
CREATE POLICY "Senders can edit their own messages"
  ON public.messages
  FOR UPDATE
  TO authenticated
  USING (auth.uid() = sender_id)
  WITH CHECK (auth.uid() = sender_id);

-- ผู้ส่งยกเลิก/ลบข้อความของตัวเอง (Unsend) ได้ทั้งข้อความ รูปภาพ วิดีโอ เสียง และไฟล์เอกสาร
DROP POLICY IF EXISTS "Senders can unsend their own messages" ON public.messages;
CREATE POLICY "Senders can unsend their own messages"
  ON public.messages
  FOR DELETE
  TO authenticated
  USING (auth.uid() = sender_id);

-- 3. เปิด REPLICA IDENTITY FULL และ Supabase Realtime สำหรับตาราง public.messages
--    เพื่อให้ event INSERT, UPDATE (อ่านแล้ว/แก้ไขแล้ว) และ DELETE (ยกเลิกข้อความ) ซิงค์ทันทีทั้ง 2 ฝั่ง
ALTER TABLE public.messages REPLICA IDENTITY FULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'messages'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.messages;
  END IF;
END;
$$;
