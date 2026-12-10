-- ============================================================================
-- Study Planner — Fix Friends RLS Policies & Realtime Sync (Idempotent)
-- แก้ปัญหา: กดเพิ่มเพื่อนแล้วอีกบัญชีไม่เห็นคำขอเพื่อน / ค้นหาเพื่อนไม่ได้
-- รันไฟล์นี้ใน Supabase Dashboard → SQL Editor ได้ทันที (ปลอดภัยเมื่อรันซ้ำ)
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. ตรวจสอบคอลัมน์จริงใน public.profiles และเติมข้อมูลที่อาจขาดหาย
--    คอลัมน์จริง: id, display_name, avatar_url, friend_code, streak_count,
--                longest_streak, study_progress, last_login_date
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.generate_friend_code()
RETURNS text
LANGUAGE plpgsql
AS $$
DECLARE
  candidate text;
BEGIN
  LOOP
    candidate := 'STU-' || lpad(floor(random() * 10000)::int::text, 4, '0');
    EXIT WHEN NOT EXISTS (
      SELECT 1 FROM public.profiles WHERE friend_code = candidate
    );
  END LOOP;
  RETURN candidate;
END;
$$;

ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS display_name text NOT NULL DEFAULT '';
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS avatar_url text;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS friend_code text;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS streak_count integer NOT NULL DEFAULT 1;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS longest_streak integer NOT NULL DEFAULT 1;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS study_progress integer NOT NULL DEFAULT 0;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS last_login_date date;

-- สร้างแถว profiles ให้ผู้ใช้เก่าใน auth.users ที่อาจยังไม่มีแถวใน public.profiles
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
SELECT
  u.id,
  COALESCE(
    NULLIF(trim(u.raw_user_meta_data ->> 'display_name'), ''),
    NULLIF(trim(u.raw_user_meta_data ->> 'full_name'), ''),
    NULLIF(trim(u.raw_user_meta_data ->> 'name'), ''),
    split_part(COALESCE(u.email, ''), '@', 1),
    'ผู้เรียน'
  ),
  COALESCE(
    NULLIF(trim(u.raw_user_meta_data ->> 'avatar_url'), ''),
    NULLIF(trim(u.raw_user_meta_data ->> 'picture'), '')
  ),
  public.generate_friend_code(),
  1,
  1,
  0,
  CURRENT_DATE
FROM auth.users u
WHERE NOT EXISTS (
  SELECT 1 FROM public.profiles p WHERE p.id = u.id
);

-- เติม friend_code ให้บัญชีที่ยังเป็น NULL หรือค่าว่าง
UPDATE public.profiles
SET friend_code = public.generate_friend_code()
WHERE friend_code IS NULL OR trim(friend_code) = '';

CREATE UNIQUE INDEX IF NOT EXISTS idx_profiles_friend_code_unique
  ON public.profiles (upper(friend_code));

-- ----------------------------------------------------------------------------
-- 2. ปลดล็อกสิทธิ์ RLS สำหรับตาราง public.profiles
--    ให้ผู้ใช้ที่ล็อกอินค้นหาเพื่อนด้วย Friend Code และดูชื่อ/รูปโปรไฟล์ของคนส่งคำขอได้
--    (แก้ไข/เพิ่มข้อมูลได้เฉพาะแถวของตัวเองเท่านั้น)
-- ----------------------------------------------------------------------------
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view their own profile" ON public.profiles;
DROP POLICY IF EXISTS "Authenticated users can view profiles for friend discovery" ON public.profiles;
CREATE POLICY "Authenticated users can view profiles for friend discovery"
  ON public.profiles
  FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS "Users can insert their own profile" ON public.profiles;
CREATE POLICY "Users can insert their own profile"
  ON public.profiles
  FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = id);

DROP POLICY IF EXISTS "Users can update their own profile" ON public.profiles;
CREATE POLICY "Users can update their own profile"
  ON public.profiles
  FOR UPDATE
  TO authenticated
  USING (auth.uid() = id)
  WITH CHECK (auth.uid() = id);

-- ----------------------------------------------------------------------------
-- 3. ฟังก์ชันค้นหาเพื่อนด้วย Friend Code (STU-XXXX) หรือ Email (Exact Match)
-- ----------------------------------------------------------------------------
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
-- 4. ปลดล็อกสิทธิ์ RLS สำหรับตาราง public.friendships
--    คอลัมน์จริง: id, requester_id (คนส่ง), addressee_id (คนรับ), status
--    ให้ทั้งคนส่งและคนรับสามารถอ่าน แก้ไข และลบคำขอเพื่อนของตัวเองได้ครบถ้วน
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.friendships (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  requester_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  addressee_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'rejected')),
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT friendships_no_self CHECK (requester_id <> addressee_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_friendships_unique_pair
  ON public.friendships (LEAST(requester_id, addressee_id), GREATEST(requester_id, addressee_id));
CREATE INDEX IF NOT EXISTS idx_friendships_requester ON public.friendships (requester_id);
CREATE INDEX IF NOT EXISTS idx_friendships_addressee ON public.friendships (addressee_id);

ALTER TABLE public.friendships ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view their own friendships" ON public.friendships;
CREATE POLICY "Users can view their own friendships"
  ON public.friendships
  FOR SELECT
  TO authenticated
  USING (auth.uid() = requester_id OR auth.uid() = addressee_id);

DROP POLICY IF EXISTS "Users can send friend requests" ON public.friendships;
CREATE POLICY "Users can send friend requests"
  ON public.friendships
  FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = requester_id AND requester_id <> addressee_id);

DROP POLICY IF EXISTS "Users can update their friendships" ON public.friendships;
CREATE POLICY "Users can update their friendships"
  ON public.friendships
  FOR UPDATE
  TO authenticated
  USING (auth.uid() = requester_id OR auth.uid() = addressee_id)
  WITH CHECK (auth.uid() = requester_id OR auth.uid() = addressee_id);

DROP POLICY IF EXISTS "Users can delete their friendships" ON public.friendships;
CREATE POLICY "Users can delete their friendships"
  ON public.friendships
  FOR DELETE
  TO authenticated
  USING (auth.uid() = requester_id OR auth.uid() = addressee_id);

-- ----------------------------------------------------------------------------
-- 5. เปิด Supabase Realtime และ REPLICA IDENTITY FULL สำหรับ friendships & messages
--    เพื่อให้อีกฝั่งเห็นคำขอเพื่อน/การตอบรับ/การยกเลิกเด้งทันทีโดยไม่ต้องรีเฟรช
-- ----------------------------------------------------------------------------
ALTER TABLE public.friendships REPLICA IDENTITY FULL;
ALTER TABLE public.messages REPLICA IDENTITY FULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'friendships'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.friendships;
  END IF;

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
