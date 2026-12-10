-- ============================================================================
-- Study Planner — Supabase Database Schema (Idempotent & Safe to Re-run)
-- ตาราง: public.profiles (ข้อมูลผู้ใช้ & Login Streak) และ public.tasks (รายการอ่านหนังสือ)
-- ============================================================================

-- เปิดใช้งาน extension สำหรับสร้าง UUID (มีอยู่แล้วใน Supabase รุ่นใหม่)
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ----------------------------------------------------------------------------
-- 1. ตาราง profiles (ข้อมูลผู้ใช้และระบบนับวันเข้าใช้งานต่อเนื่อง)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users (id) ON DELETE CASCADE,
  display_name text NOT NULL DEFAULT '',
  streak_count integer NOT NULL DEFAULT 1 CHECK (streak_count >= 0),
  longest_streak integer NOT NULL DEFAULT 1 CHECK (longest_streak >= 0),
  last_login_date date,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

-- เผื่อกรณีมีตาราง profiles อยู่แล้ว ให้อัปเดตคอลัมน์ที่อาจขาดหายอย่างปลอดภัย
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS display_name text NOT NULL DEFAULT '';
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS streak_count integer NOT NULL DEFAULT 1;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS longest_streak integer NOT NULL DEFAULT 1;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS last_login_date date;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT timezone('utc', now());
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT timezone('utc', now());

-- ----------------------------------------------------------------------------
-- 2. ตาราง tasks (รายการอ่านหนังสือ แยกตามผู้ใช้และหมวดหมู่วิชา)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  title text NOT NULL,
  subject text NOT NULL DEFAULT 'ทั่วไป',
  notes text NOT NULL DEFAULT '',
  due_date date,
  is_completed boolean NOT NULL DEFAULT false,
  completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

-- เผื่อกรณีมีตาราง tasks อยู่แล้ว ให้อัปเดตคอลัมน์ที่อาจขาดหายอย่างปลอดภัย
ALTER TABLE public.tasks ADD COLUMN IF NOT EXISTS subject text NOT NULL DEFAULT 'ทั่วไป';
ALTER TABLE public.tasks ADD COLUMN IF NOT EXISTS notes text NOT NULL DEFAULT '';
ALTER TABLE public.tasks ADD COLUMN IF NOT EXISTS due_date date;
ALTER TABLE public.tasks ADD COLUMN IF NOT EXISTS is_completed boolean NOT NULL DEFAULT false;
ALTER TABLE public.tasks ADD COLUMN IF NOT EXISTS completed_at timestamptz;
ALTER TABLE public.tasks ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT timezone('utc', now());
ALTER TABLE public.tasks ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT timezone('utc', now());

-- Index สำหรับดึงข้อมูลรายการอ่านหนังสือของผู้ใช้แต่ละคนอย่างรวดเร็ว
CREATE INDEX IF NOT EXISTS idx_tasks_user_id ON public.tasks (user_id);
CREATE INDEX IF NOT EXISTS idx_tasks_user_subject ON public.tasks (user_id, subject);
CREATE INDEX IF NOT EXISTS idx_tasks_user_created ON public.tasks (user_id, created_at DESC);

-- ----------------------------------------------------------------------------
-- 3. ฟังก์ชันและ Trigger อัปเดต updated_at อัตโนมัติ
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = timezone('utc', now());
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_profiles_updated_at ON public.profiles;
CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_tasks_updated_at ON public.tasks;
CREATE TRIGGER trg_tasks_updated_at
  BEFORE UPDATE ON public.tasks
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 4. ฟังก์ชันสร้าง Profile อัตโนมัติเมื่อผู้ใช้สมัครสมาชิกใหม่
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, display_name, streak_count, longest_streak, last_login_date)
  VALUES (
    NEW.id,
    COALESCE(NULLIF(trim(NEW.raw_user_meta_data ->> 'display_name'), ''), split_part(NEW.email, '@', 1)),
    1,
    1,
    CURRENT_DATE
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_user();

-- ----------------------------------------------------------------------------
-- 5. Row Level Security (RLS) — ป้องกันข้อมูลแยกตาม user_id อย่างเข้มงวด
-- ----------------------------------------------------------------------------
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tasks ENABLE ROW LEVEL SECURITY;

-- Policies สำหรับ profiles
DROP POLICY IF EXISTS "Users can view their own profile" ON public.profiles;
CREATE POLICY "Users can view their own profile"
  ON public.profiles
  FOR SELECT
  USING (auth.uid() = id);

DROP POLICY IF EXISTS "Users can insert their own profile" ON public.profiles;
CREATE POLICY "Users can insert their own profile"
  ON public.profiles
  FOR INSERT
  WITH CHECK (auth.uid() = id);

DROP POLICY IF EXISTS "Users can update their own profile" ON public.profiles;
CREATE POLICY "Users can update their own profile"
  ON public.profiles
  FOR UPDATE
  USING (auth.uid() = id)
  WITH CHECK (auth.uid() = id);

-- Policies สำหรับ tasks
DROP POLICY IF EXISTS "Users can view their own tasks" ON public.tasks;
CREATE POLICY "Users can view their own tasks"
  ON public.tasks
  FOR SELECT
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert their own tasks" ON public.tasks;
CREATE POLICY "Users can insert their own tasks"
  ON public.tasks
  FOR INSERT
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update their own tasks" ON public.tasks;
CREATE POLICY "Users can update their own tasks"
  ON public.tasks
  FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete their own tasks" ON public.tasks;
CREATE POLICY "Users can delete their own tasks"
  ON public.tasks
  FOR DELETE
  USING (auth.uid() = user_id);

-- ----------------------------------------------------------------------------
-- 6. ตาราง daily_habits (ความสำเร็จประจำวัน / กิจวัตรประจำวัน แยกตาม user_id)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.daily_habits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  title text NOT NULL,
  icon text NOT NULL DEFAULT 'sparkles',
  completed_dates text[] NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

-- เผื่อกรณีมีตาราง daily_habits อยู่แล้ว ให้อัปเดตคอลัมน์อย่างปลอดภัย
ALTER TABLE public.daily_habits ADD COLUMN IF NOT EXISTS icon text NOT NULL DEFAULT 'sparkles';
ALTER TABLE public.daily_habits ADD COLUMN IF NOT EXISTS completed_dates text[] NOT NULL DEFAULT '{}';
ALTER TABLE public.daily_habits ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT timezone('utc', now());
ALTER TABLE public.daily_habits ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT timezone('utc', now());

CREATE INDEX IF NOT EXISTS idx_daily_habits_user_id ON public.daily_habits (user_id);
CREATE INDEX IF NOT EXISTS idx_daily_habits_user_created ON public.daily_habits (user_id, created_at ASC);

DROP TRIGGER IF EXISTS trg_daily_habits_updated_at ON public.daily_habits;
CREATE TRIGGER trg_daily_habits_updated_at
  BEFORE UPDATE ON public.daily_habits
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.daily_habits ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view their own daily habits" ON public.daily_habits;
CREATE POLICY "Users can view their own daily habits"
  ON public.daily_habits
  FOR SELECT
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert their own daily habits" ON public.daily_habits;
CREATE POLICY "Users can insert their own daily habits"
  ON public.daily_habits
  FOR INSERT
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update their own daily habits" ON public.daily_habits;
CREATE POLICY "Users can update their own daily habits"
  ON public.daily_habits
  FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete their own daily habits" ON public.daily_habits;
CREATE POLICY "Users can delete their own daily habits"
  ON public.daily_habits
  FOR DELETE
  USING (auth.uid() = user_id);

-- ----------------------------------------------------------------------------
-- 7. ระบบเพื่อน (Friends) และแชทเรียลไทม์สไตล์ LINE (Real-time Chat)
--    - เพิ่มคอลัมน์ friend_code และ study_progress ในตาราง profiles
--    - ตาราง friendships และ messages พร้อม RLS และเปิด Supabase Realtime
-- ----------------------------------------------------------------------------

-- ฟังก์ชันสุ่ม Friend ID สั้นๆ ไม่ซ้ำกัน รูปแบบ STU-XXXX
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

-- เพิ่มคอลัมน์ friend_code, study_progress ในตาราง profiles อย่างปลอดภัย
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS friend_code text;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS study_progress integer NOT NULL DEFAULT 0;

-- กำหนด Friend ID อัตโนมัติให้กับผู้ใช้เดิมที่ยังไม่มี friend_code
UPDATE public.profiles
SET friend_code = public.generate_friend_code()
WHERE friend_code IS NULL OR trim(friend_code) = '';

CREATE UNIQUE INDEX IF NOT EXISTS idx_profiles_friend_code_unique
  ON public.profiles (upper(friend_code));

-- อัปเดตฟังก์ชัน handle_new_user ให้สร้าง friend_code อัตโนมัติเมื่อสมัครใหม่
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

-- ฟังก์ชันและ Trigger ซิงก์ % ความสำเร็จการอ่านหนังสือลง profiles.study_progress อัตโนมัติ
-- เพื่อให้เพื่อนเห็นเฉพาะ % ความคืบหน้าโดยไม่ต้องเปิดสิทธิ์อ่านรายการ tasks ส่วนตัว
CREATE OR REPLACE FUNCTION public.sync_profile_study_progress()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  target_user_id uuid;
  total_count integer;
  done_count integer;
  pct integer;
BEGIN
  target_user_id := COALESCE(NEW.user_id, OLD.user_id);

  SELECT
    count(*),
    count(*) FILTER (WHERE is_completed = true)
  INTO total_count, done_count
  FROM public.tasks
  WHERE user_id = target_user_id;

  IF total_count > 0 THEN
    pct := round((done_count::numeric / total_count::numeric) * 100)::integer;
  ELSE
    pct := 0;
  END IF;

  UPDATE public.profiles
  SET study_progress = pct
  WHERE id = target_user_id;

  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS trg_tasks_sync_study_progress ON public.tasks;
CREATE TRIGGER trg_tasks_sync_study_progress
  AFTER INSERT OR UPDATE OR DELETE ON public.tasks
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_profile_study_progress();

-- คำนวณ study_progress ย้อนหลังให้กับผู้ใช้ที่มีงานอยู่แล้ว
UPDATE public.profiles p
SET study_progress = COALESCE((
  SELECT CASE
    WHEN count(*) > 0 THEN round((count(*) FILTER (WHERE t.is_completed)::numeric / count(*)::numeric) * 100)::integer
    ELSE 0
  END
  FROM public.tasks t
  WHERE t.user_id = p.id
), 0);

-- ตาราง friendships (คำขอเป็นเพื่อนและสถานะเพื่อน)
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

DROP TRIGGER IF EXISTS trg_friendships_updated_at ON public.friendships;
CREATE TRIGGER trg_friendships_updated_at
  BEFORE UPDATE ON public.friendships
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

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

-- อัปเดต RLS ของ profiles ให้ผู้ใช้ที่ล็อกอินค้นหาเพื่อนด้วย Friend Code และดูชื่อ/รูปโปรไฟล์ของเพื่อนหรือผู้ส่งคำขอได้
DROP POLICY IF EXISTS "Users can view their own profile" ON public.profiles;
DROP POLICY IF EXISTS "Authenticated users can view profiles for friend discovery" ON public.profiles;
CREATE POLICY "Authenticated users can view profiles for friend discovery"
  ON public.profiles
  FOR SELECT
  TO authenticated
  USING (true);

-- ฟังก์ชันค้นหาเพื่อนด้วย Friend ID (เช่น STU-1234) หรืออีเมล อย่างปลอดภัย (Exact match)
CREATE OR REPLACE FUNCTION public.find_user_by_friend_query(search_query text)
RETURNS TABLE (
  id uuid,
  display_name text,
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

-- ตาราง messages (ข้อความแชท 1-ต่อ-1 ระหว่างเพื่อน รองรับทั้งข้อความและรูปภาพต้นฉบับ)
CREATE TABLE IF NOT EXISTS public.messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sender_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  receiver_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  content text NOT NULL DEFAULT '',
  image_url text,
  is_read boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT messages_content_or_image_check CHECK (
    char_length(trim(COALESCE(content, ''))) > 0
    OR char_length(trim(COALESCE(image_url, ''))) > 0
  )
);

-- เผื่อกรณีมีตาราง messages อยู่แล้ว ให้อัปเดตคอลัมน์ image_url และ constraint อย่างปลอดภัย
ALTER TABLE public.messages ADD COLUMN IF NOT EXISTS image_url text;
ALTER TABLE public.messages ALTER COLUMN content SET DEFAULT '';
ALTER TABLE public.messages DROP CONSTRAINT IF EXISTS messages_content_check;
ALTER TABLE public.messages DROP CONSTRAINT IF EXISTS messages_content_or_image_check;
ALTER TABLE public.messages
  ADD CONSTRAINT messages_content_or_image_check
  CHECK (
    char_length(trim(COALESCE(content, ''))) > 0
    OR char_length(trim(COALESCE(image_url, ''))) > 0
  );

CREATE INDEX IF NOT EXISTS idx_messages_pair_created
  ON public.messages (LEAST(sender_id, receiver_id), GREATEST(sender_id, receiver_id), created_at ASC);
CREATE INDEX IF NOT EXISTS idx_messages_receiver_unread
  ON public.messages (receiver_id, is_read) WHERE is_read = false;

ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view their own messages" ON public.messages;
CREATE POLICY "Users can view their own messages"
  ON public.messages
  FOR SELECT
  USING (auth.uid() = sender_id OR auth.uid() = receiver_id);

DROP POLICY IF EXISTS "Accepted friends can send messages" ON public.messages;
CREATE POLICY "Accepted friends can send messages"
  ON public.messages
  FOR INSERT
  WITH CHECK (
    auth.uid() = sender_id
    AND EXISTS (
      SELECT 1
      FROM public.friendships f
      WHERE f.status = 'accepted'
        AND (
          (f.requester_id = auth.uid() AND f.addressee_id = receiver_id)
          OR (f.addressee_id = auth.uid() AND f.requester_id = receiver_id)
        )
    )
  );

ALTER TABLE public.messages ADD COLUMN IF NOT EXISTS is_read boolean NOT NULL DEFAULT false;
ALTER TABLE public.messages ADD COLUMN IF NOT EXISTS is_edited boolean NOT NULL DEFAULT false;

DROP POLICY IF EXISTS "Receivers can mark messages as read" ON public.messages;
CREATE POLICY "Receivers can mark messages as read"
  ON public.messages
  FOR UPDATE
  TO authenticated
  USING (auth.uid() = receiver_id)
  WITH CHECK (auth.uid() = receiver_id);

DROP POLICY IF EXISTS "Senders can edit their own messages" ON public.messages;
CREATE POLICY "Senders can edit their own messages"
  ON public.messages
  FOR UPDATE
  TO authenticated
  USING (auth.uid() = sender_id)
  WITH CHECK (auth.uid() = sender_id);

DROP POLICY IF EXISTS "Senders can unsend their own messages" ON public.messages;
CREATE POLICY "Senders can unsend their own messages"
  ON public.messages
  FOR DELETE
  TO authenticated
  USING (auth.uid() = sender_id);

-- เปิดใช้งาน Supabase Realtime และ REPLICA IDENTITY FULL สำหรับตาราง messages และ friendships (ปลอดภัยเมื่อรันซ้ำ)
ALTER TABLE public.friendships REPLICA IDENTITY FULL;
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

  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'friendships'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.friendships;
  END IF;
END;
$$;

-- ----------------------------------------------------------------------------
-- 8. Supabase Storage Bucket สำหรับส่งรูปภาพแชทคุณภาพต้นฉบับ (chat-images)
-- ----------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public, file_size_limit)
VALUES ('chat-images', 'chat-images', true, 52428800)
ON CONFLICT (id) DO UPDATE
SET public = true,
    file_size_limit = EXCLUDED.file_size_limit;

DROP POLICY IF EXISTS "Chat images are viewable by authenticated users and public URLs" ON storage.objects;
CREATE POLICY "Chat images are viewable by authenticated users and public URLs"
  ON storage.objects
  FOR SELECT
  USING (bucket_id = 'chat-images');

DROP POLICY IF EXISTS "Authenticated users can upload chat images" ON storage.objects;
CREATE POLICY "Authenticated users can upload chat images"
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'chat-images'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS "Users can delete their own chat images" ON storage.objects;
CREATE POLICY "Users can delete their own chat images"
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'chat-images'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

-- ----------------------------------------------------------------------------
-- 9. รูปโปรไฟล์ (avatars bucket) และสื่อ/เอกสารในแชท (Cloudinary media columns)
-- ----------------------------------------------------------------------------
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS avatar_url text;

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

ALTER TABLE public.messages ADD COLUMN IF NOT EXISTS media_url text;
ALTER TABLE public.messages ADD COLUMN IF NOT EXISTS media_type text;
ALTER TABLE public.messages ADD COLUMN IF NOT EXISTS file_name text;

ALTER TABLE public.messages DROP CONSTRAINT IF EXISTS messages_media_type_check;
ALTER TABLE public.messages
  ADD CONSTRAINT messages_media_type_check
  CHECK (
    media_type IS NULL
    OR media_type IN ('image', 'video', 'audio', 'document')
  );

ALTER TABLE public.messages DROP CONSTRAINT IF EXISTS messages_content_or_image_check;
ALTER TABLE public.messages DROP CONSTRAINT IF EXISTS messages_content_or_media_check;
ALTER TABLE public.messages
  ADD CONSTRAINT messages_content_or_media_check
  CHECK (
    char_length(trim(COALESCE(content, ''))) > 0
    OR char_length(trim(COALESCE(image_url, ''))) > 0
    OR char_length(trim(COALESCE(media_url, ''))) > 0
  );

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
