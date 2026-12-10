-- ============================================================================
-- Study Planner — Profile Avatars (Supabase Storage) & Rich Chat Media Schema
-- รันไฟล์นี้ใน Supabase Dashboard → SQL Editor (Idempotent / รันซ้ำได้อย่างปลอดภัย)
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. เพิ่มคอลัมน์ avatar_url ในตาราง public.profiles
-- ----------------------------------------------------------------------------
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS avatar_url text;

-- อัปเดต handle_new_user ให้เก็บ avatar_url จาก Google OAuth (ถ้ามี) อัตโนมัติ
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (
    id,
    display_name,
    avatar_url,
    friend_code,
    streak_count,
    longest_streak,
    study_progress,
    last_login_date
  )
  VALUES (
    NEW.id,
    COALESCE(
      NULLIF(trim(NEW.raw_user_meta_data ->> 'display_name'), ''),
      NULLIF(trim(NEW.raw_user_meta_data ->> 'full_name'), ''),
      NULLIF(trim(NEW.raw_user_meta_data ->> 'name'), ''),
      split_part(NEW.email, '@', 1)
    ),
    COALESCE(
      NULLIF(trim(NEW.raw_user_meta_data ->> 'avatar_url'), ''),
      NULLIF(trim(NEW.raw_user_meta_data ->> 'picture'), '')
    ),
    public.generate_friend_code(),
    1,
    1,
    0,
    CURRENT_DATE
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

-- อัปเดตฟังก์ชันค้นหาเพื่อนให้คืนค่า avatar_url ไปด้วย (ต้อง DROP ก่อนเพราะเปลี่ยนคอลัมน์คืนค่า)
DROP FUNCTION IF EXISTS public.find_user_by_friend_query(text);
CREATE OR REPLACE FUNCTION public.find_user_by_friend_query(search_query text)
RETURNS TABLE (
  id uuid,
  display_name text,
  avatar_url text,
  friend_code text,
  streak_count integer,
  study_progress integer
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  clean_query text := trim(COALESCE(search_query, ''));
BEGIN
  IF auth.uid() IS NULL OR clean_query = '' THEN
    RETURN;
  END IF;

  RETURN QUERY
  SELECT
    p.id,
    p.display_name,
    p.avatar_url,
    p.friend_code,
    p.streak_count,
    p.study_progress
  FROM public.profiles p
  JOIN auth.users u ON u.id = p.id
  WHERE p.id <> auth.uid()
    AND (
      upper(COALESCE(p.friend_code, '')) = upper(clean_query)
      OR lower(COALESCE(u.email, '')) = lower(clean_query)
    )
  LIMIT 1;
END;
$$;

GRANT EXECUTE ON FUNCTION public.find_user_by_friend_query(text) TO authenticated;

-- ----------------------------------------------------------------------------
-- 2. เพิ่มคอลัมน์ media_url, media_type และ file_name ในตาราง public.messages
--    (รองรับ image, video, audio, document จาก Cloudinary ควบคู่กับ image_url เดิม)
-- ----------------------------------------------------------------------------
ALTER TABLE public.messages
  ADD COLUMN IF NOT EXISTS image_url text;

ALTER TABLE public.messages
  ADD COLUMN IF NOT EXISTS media_url text;

ALTER TABLE public.messages
  ADD COLUMN IF NOT EXISTS media_type text;

ALTER TABLE public.messages
  ADD COLUMN IF NOT EXISTS file_name text;

ALTER TABLE public.messages
  ALTER COLUMN content SET DEFAULT '';

ALTER TABLE public.messages
  DROP CONSTRAINT IF EXISTS messages_media_type_check;

ALTER TABLE public.messages
  ADD CONSTRAINT messages_media_type_check
  CHECK (
    media_type IS NULL
    OR media_type IN ('image', 'video', 'audio', 'document')
  );

ALTER TABLE public.messages
  DROP CONSTRAINT IF EXISTS messages_content_check;

ALTER TABLE public.messages
  DROP CONSTRAINT IF EXISTS messages_content_or_image_check;

ALTER TABLE public.messages
  DROP CONSTRAINT IF EXISTS messages_content_or_media_check;

ALTER TABLE public.messages
  ADD CONSTRAINT messages_content_or_media_check
  CHECK (
    char_length(trim(COALESCE(content, ''))) > 0
    OR char_length(trim(COALESCE(image_url, ''))) > 0
    OR char_length(trim(COALESCE(media_url, ''))) > 0
  );

-- ----------------------------------------------------------------------------
-- 3. สร้าง Storage Bucket ชื่อ "avatars" (Public) พร้อม RLS Policies สำหรับรูปโปรไฟล์
-- ----------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public, file_size_limit)
VALUES ('avatars', 'avatars', true, 5242880)
ON CONFLICT (id) DO UPDATE
SET public = true,
    file_size_limit = EXCLUDED.file_size_limit;

DROP POLICY IF EXISTS "Avatars are publicly viewable" ON storage.objects;
CREATE POLICY "Avatars are publicly viewable"
  ON storage.objects
  FOR SELECT
  USING (bucket_id = 'avatars');

DROP POLICY IF EXISTS "Authenticated users can upload their own avatar" ON storage.objects;
CREATE POLICY "Authenticated users can upload their own avatar"
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'avatars'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS "Authenticated users can update their own avatar" ON storage.objects;
CREATE POLICY "Authenticated users can update their own avatar"
  ON storage.objects
  FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'avatars'
    AND (storage.foldername(name))[1] = auth.uid()::text
  )
  WITH CHECK (
    bucket_id = 'avatars'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS "Authenticated users can delete their own avatar" ON storage.objects;
CREATE POLICY "Authenticated users can delete their own avatar"
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'avatars'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );
