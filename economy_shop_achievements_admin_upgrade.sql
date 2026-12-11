-- ============================================================================
-- Study Planner — Economy (Gems, Shop, XO Quotas), 11 Achievements,
--                 Redeem Codes & Admin Panel SQL Migration
-- 100% Idempotent & Non-Destructive:
--   * ไม่ลบ (NO DELETE / NO TRUNCATE) และไม่แตะต้องตาราง public.science_questions เด็ดขาด
--   * เปิด RLS และตั้งค่า GRANT ครบทุกตารางและทุกฟังก์ชันเพื่อให้ใช้งานได้จริงบน Production
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ----------------------------------------------------------------------------
-- 1. อัปเกรดคอลัมน์ในตาราง public.profiles (ปลอดภัยด้วย ADD COLUMN IF NOT EXISTS)
-- ----------------------------------------------------------------------------
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS email text,
  ADD COLUMN IF NOT EXISTS gems integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS gem_exchange_date date,
  ADD COLUMN IF NOT EXISTS gem_exchange_count integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS xo_quota_date date,
  ADD COLUMN IF NOT EXISTS xo_5x_free_used integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS xo_10x_free_used integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS xo_5x_bonus_quota integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS xo_10x_bonus_quota integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS login_streak integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS last_login_date date,
  ADD COLUMN IF NOT EXISTS unlocked_achievements text[] NOT NULL DEFAULT ARRAY[]::text[],
  ADD COLUMN IF NOT EXISTS is_admin boolean NOT NULL DEFAULT false;

-- บังคับไม่ให้ค่า gems หรือโควต้าติดลบ
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'profiles_gems_non_negative'
      AND conrelid = 'public.profiles'::regclass
  ) THEN
    ALTER TABLE public.profiles ADD CONSTRAINT profiles_gems_non_negative CHECK (gems >= 0);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'profiles_xo_bonus_non_negative'
      AND conrelid = 'public.profiles'::regclass
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_xo_bonus_non_negative
      CHECK (xo_5x_bonus_quota >= 0 AND xo_10x_bonus_quota >= 0);
  END IF;
END $$;

-- ซิงค์ email จาก auth.users และซิงค์ login_streak จาก streak_count เดิมให้ผู้ใช้ทุกคน
UPDATE public.profiles p
SET email = COALESCE(NULLIF(btrim(p.email), ''), u.email),
    login_streak = GREATEST(COALESCE(p.login_streak, 1), COALESCE(p.streak_count, 1))
FROM auth.users u
WHERE u.id = p.id;

-- ----------------------------------------------------------------------------
-- 2. ฟังก์ชันช่วยคำนวณ Achievement ถาวรครบทั้ง 11 ระดับ (8 ระดับเครดิต + 3 ระดับ Streak)
--    รวมแบบ Union จึงปลดล็อกแล้วอยู่ถาวร ไม่ล็อกกลับแม้เครดิตหรือ Streak ลดลงภายหลัง
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.compute_unlocked_achievements(
  p_existing text[],
  p_credits integer,
  p_streak integer
)
RETURNS text[]
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT ARRAY(
    SELECT DISTINCT elem
    FROM unnest(
      COALESCE(p_existing, ARRAY[]::text[])
      -- หมวดยอดเครดิตปัจจุบัน (8 ระดับ)
      || CASE WHEN COALESCE(p_credits, 0) >= 100   THEN ARRAY['rookie_collector']   ELSE ARRAY[]::text[] END
      || CASE WHEN COALESCE(p_credits, 0) >= 300   THEN ARRAY['minigame_pro']       ELSE ARRAY[]::text[] END
      || CASE WHEN COALESCE(p_credits, 0) >= 500   THEN ARRAY['credit_tycoon']      ELSE ARRAY[]::text[] END
      || CASE WHEN COALESCE(p_credits, 0) >= 1000  THEN ARRAY['grandmaster_legend'] ELSE ARRAY[]::text[] END
      || CASE WHEN COALESCE(p_credits, 0) >= 2000  THEN ARRAY['point_emperor']      ELSE ARRAY[]::text[] END
      || CASE WHEN COALESCE(p_credits, 0) >= 3000  THEN ARRAY['invincible_monarch'] ELSE ARRAY[]::text[] END
      || CASE WHEN COALESCE(p_credits, 0) >= 5000  THEN ARRAY['minigame_deity']     ELSE ARRAY[]::text[] END
      || CASE WHEN COALESCE(p_credits, 0) >= 10000 THEN ARRAY['mythic_overlord']    ELSE ARRAY[]::text[] END
      -- หมวดล็อกอินต่อเนื่อง (3 ระดับ)
      || CASE WHEN COALESCE(p_streak, 0)  >= 5     THEN ARRAY['diligent_student']   ELSE ARRAY[]::text[] END
      || CASE WHEN COALESCE(p_streak, 0)  >= 10    THEN ARRAY['dedicated_learner']  ELSE ARRAY[]::text[] END
      || CASE WHEN COALESCE(p_streak, 0)  >= 30    THEN ARRAY['unstoppable_sage']   ELSE ARRAY[]::text[] END
    ) AS elem
  );
$$;

-- Backfill Achievement ถาวรให้ผู้ใช้เดิมที่ถึงเกณฑ์อยู่แล้ว
UPDATE public.profiles
SET unlocked_achievements = public.compute_unlocked_achievements(
  unlocked_achievements,
  COALESCE(credits, 0),
  GREATEST(COALESCE(login_streak, 0), COALESCE(streak_count, 0), COALESCE(longest_streak, 0))
)
WHERE COALESCE(credits, 0) >= 100
   OR GREATEST(COALESCE(login_streak, 0), COALESCE(streak_count, 0), COALESCE(longest_streak, 0)) >= 5;

-- ----------------------------------------------------------------------------
-- 3. ตารางระบบ Redeem Code: public.redeem_codes และ public.redeem_history
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.redeem_codes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  reward_credits integer NOT NULL DEFAULT 0 CHECK (reward_credits >= 0),
  reward_gems integer NOT NULL DEFAULT 0 CHECK (reward_gems >= 0),
  max_uses integer NOT NULL DEFAULT 1 CHECK (max_uses > 0),
  used_count integer NOT NULL DEFAULT 0 CHECK (used_count >= 0),
  expires_at timestamptz,
  created_by uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_redeem_codes_upper_code
  ON public.redeem_codes (upper(code));

CREATE TABLE IF NOT EXISTS public.redeem_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code_id uuid NOT NULL REFERENCES public.redeem_codes (id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  code text NOT NULL,
  reward_credits integer NOT NULL DEFAULT 0,
  reward_gems integer NOT NULL DEFAULT 0,
  redeemed_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT redeem_history_unique_user_code UNIQUE (code_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_redeem_history_user_id
  ON public.redeem_history (user_id, redeemed_at DESC);

-- เปิด RLS และตั้ง Policy สำหรับ public.redeem_codes (เฉพาะ Admin อ่าน/แก้ไขตารางตรงได้ ส่วนผู้เล่นใช้ผ่าน RPC)
ALTER TABLE public.redeem_codes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "redeem_codes_admin_select" ON public.redeem_codes;
CREATE POLICY "redeem_codes_admin_select"
  ON public.redeem_codes
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.is_admin = true
    )
  );

DROP POLICY IF EXISTS "redeem_codes_admin_insert" ON public.redeem_codes;
CREATE POLICY "redeem_codes_admin_insert"
  ON public.redeem_codes
  FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.is_admin = true
    )
  );

DROP POLICY IF EXISTS "redeem_codes_admin_update" ON public.redeem_codes;
CREATE POLICY "redeem_codes_admin_update"
  ON public.redeem_codes
  FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.is_admin = true
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.is_admin = true
    )
  );

DROP POLICY IF EXISTS "redeem_codes_admin_delete" ON public.redeem_codes;
CREATE POLICY "redeem_codes_admin_delete"
  ON public.redeem_codes
  FOR DELETE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.is_admin = true
    )
  );

-- เปิด RLS และตั้ง Policy สำหรับ public.redeem_history (ผู้เล่นดูประวัติของตัวเองได้ / Admin ดูได้ทั้งหมด)
ALTER TABLE public.redeem_history ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "redeem_history_select_own_or_admin" ON public.redeem_history;
CREATE POLICY "redeem_history_select_own_or_admin"
  ON public.redeem_history
  FOR SELECT
  TO authenticated
  USING (
    auth.uid() = user_id
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.is_admin = true
    )
  );

DROP POLICY IF EXISTS "redeem_history_insert_own" ON public.redeem_history;
CREATE POLICY "redeem_history_insert_own"
  ON public.redeem_history
  FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

-- สิทธิ์ GRANT ระดับตาราง
GRANT SELECT, INSERT, UPDATE, DELETE ON public.redeem_codes TO authenticated;
GRANT SELECT, INSERT ON public.redeem_history TO authenticated;

-- ----------------------------------------------------------------------------
-- 4. อัปเดต RPC Achievement & Bot Credits ให้รองรับครบ 11 ระดับ
-- ----------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.bot_adjust_credits(integer);
CREATE OR REPLACE FUNCTION public.bot_adjust_credits(p_delta integer)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_current_credits integer;
  v_next_credits integer;
  v_streak integer;
  v_existing_ach text[];
  v_next_ach text[];
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'NOT_AUTHENTICATED';
  END IF;

  IF p_delta < -150 OR p_delta > 300 THEN
    RAISE EXCEPTION 'INVALID_CREDIT_DELTA';
  END IF;

  SELECT
    COALESCE(credits, 20),
    GREATEST(COALESCE(login_streak, 1), COALESCE(streak_count, 1)),
    COALESCE(unlocked_achievements, ARRAY[]::text[])
  INTO v_current_credits, v_streak, v_existing_ach
  FROM public.profiles
  WHERE id = v_uid
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'PROFILE_NOT_FOUND';
  END IF;

  IF p_delta < 0 AND v_current_credits + p_delta < 0 THEN
    RAISE EXCEPTION 'INSUFFICIENT_CREDITS';
  END IF;

  v_next_credits := GREATEST(0, v_current_credits + p_delta);
  v_next_ach := public.compute_unlocked_achievements(v_existing_ach, v_next_credits, v_streak);

  UPDATE public.profiles
  SET credits = v_next_credits,
      unlocked_achievements = v_next_ach
  WHERE id = v_uid;

  RETURN jsonb_build_object(
    'credits', v_next_credits,
    'unlocked_achievements', v_next_ach
  );
END;
$$;

DROP FUNCTION IF EXISTS public.sync_user_achievements();
CREATE OR REPLACE FUNCTION public.sync_user_achievements()
RETURNS text[]
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_credits integer;
  v_streak integer;
  v_existing_ach text[];
  v_next_ach text[];
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'NOT_AUTHENTICATED';
  END IF;

  SELECT
    COALESCE(credits, 20),
    GREATEST(COALESCE(login_streak, 1), COALESCE(streak_count, 1), COALESCE(longest_streak, 1)),
    COALESCE(unlocked_achievements, ARRAY[]::text[])
  INTO v_credits, v_streak, v_existing_ach
  FROM public.profiles
  WHERE id = v_uid
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'PROFILE_NOT_FOUND';
  END IF;

  v_next_ach := public.compute_unlocked_achievements(v_existing_ach, v_credits, v_streak);

  IF v_next_ach IS DISTINCT FROM v_existing_ach THEN
    UPDATE public.profiles
    SET unlocked_achievements = v_next_ach
    WHERE id = v_uid;
  END IF;

  RETURN v_next_ach;
END;
$$;

-- ----------------------------------------------------------------------------
-- 5. RPC ร้านค้า (Shop): แลกเพชร (100 เครดิต = 1 เพชร, สูงสุด 10 เพชร/วัน)
--    และซื้อโควต้า XO (5x: 1 เพชร/+1 ครั้ง, 10x: 2 เพชร/+2 ครั้ง)
-- ----------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.shop_exchange_credits_for_gems(integer, date);
CREATE OR REPLACE FUNCTION public.shop_exchange_credits_for_gems(
  p_gem_count integer,
  p_local_date date DEFAULT current_date
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_credits integer;
  v_gems integer;
  v_ex_date date;
  v_ex_count integer;
  v_cost integer;
  v_today date := COALESCE(p_local_date, current_date);
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'NOT_AUTHENTICATED';
  END IF;

  IF p_gem_count IS NULL OR p_gem_count < 1 OR p_gem_count > 10 THEN
    RAISE EXCEPTION 'INVALID_GEM_COUNT';
  END IF;

  SELECT
    COALESCE(credits, 0),
    COALESCE(gems, 0),
    gem_exchange_date,
    COALESCE(gem_exchange_count, 0)
  INTO v_credits, v_gems, v_ex_date, v_ex_count
  FROM public.profiles
  WHERE id = v_uid
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'PROFILE_NOT_FOUND';
  END IF;

  -- รีเซ็ตสิทธิ์แลกเพชรรายวันเมื่อขึ้นวันใหม่
  IF v_ex_date IS NULL OR v_ex_date <> v_today THEN
    v_ex_count := 0;
  END IF;

  IF v_ex_count + p_gem_count > 10 THEN
    RAISE EXCEPTION 'DAILY_GEM_LIMIT_REACHED';
  END IF;

  v_cost := p_gem_count * 100;
  IF v_credits < v_cost THEN
    RAISE EXCEPTION 'INSUFFICIENT_CREDITS';
  END IF;

  v_credits := v_credits - v_cost;
  v_gems := v_gems + p_gem_count;
  v_ex_count := v_ex_count + p_gem_count;

  UPDATE public.profiles
  SET credits = v_credits,
      gems = v_gems,
      gem_exchange_date = v_today,
      gem_exchange_count = v_ex_count
  WHERE id = v_uid;

  RETURN jsonb_build_object(
    'credits', v_credits,
    'gems', v_gems,
    'gem_exchange_date', v_today,
    'gem_exchange_count', v_ex_count
  );
END;
$$;

DROP FUNCTION IF EXISTS public.shop_buy_xo_quota(integer, date);
CREATE OR REPLACE FUNCTION public.shop_buy_xo_quota(
  p_mode integer,
  p_local_date date DEFAULT current_date
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_gems integer;
  v_gem_cost integer;
  v_add_plays integer;
  v_5x_bonus integer;
  v_10x_bonus integer;
  v_5x_free_used integer;
  v_10x_free_used integer;
  v_q_date date;
  v_today date := COALESCE(p_local_date, current_date);
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'NOT_AUTHENTICATED';
  END IF;

  IF p_mode = 5 THEN
    v_gem_cost := 1;
    v_add_plays := 1;
  ELSIF p_mode = 10 THEN
    v_gem_cost := 2;
    v_add_plays := 2;
  ELSE
    RAISE EXCEPTION 'INVALID_XO_QUOTA_MODE';
  END IF;

  SELECT
    COALESCE(gems, 0),
    xo_quota_date,
    COALESCE(xo_5x_free_used, 0),
    COALESCE(xo_10x_free_used, 0),
    COALESCE(xo_5x_bonus_quota, 0),
    COALESCE(xo_10x_bonus_quota, 0)
  INTO v_gems, v_q_date, v_5x_free_used, v_10x_free_used, v_5x_bonus, v_10x_bonus
  FROM public.profiles
  WHERE id = v_uid
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'PROFILE_NOT_FOUND';
  END IF;

  IF v_q_date IS NULL OR v_q_date <> v_today THEN
    v_5x_free_used := 0;
    v_10x_free_used := 0;
  END IF;

  IF v_gems < v_gem_cost THEN
    RAISE EXCEPTION 'INSUFFICIENT_GEMS';
  END IF;

  v_gems := v_gems - v_gem_cost;
  IF p_mode = 5 THEN
    v_5x_bonus := v_5x_bonus + v_add_plays;
  ELSE
    v_10x_bonus := v_10x_bonus + v_add_plays;
  END IF;

  UPDATE public.profiles
  SET gems = v_gems,
      xo_quota_date = v_today,
      xo_5x_free_used = v_5x_free_used,
      xo_10x_free_used = v_10x_free_used,
      xo_5x_bonus_quota = v_5x_bonus,
      xo_10x_bonus_quota = v_10x_bonus
  WHERE id = v_uid;

  RETURN jsonb_build_object(
    'gems', v_gems,
    'xo_quota_date', v_today,
    'xo_5x_free_used', v_5x_free_used,
    'xo_10x_free_used', v_10x_free_used,
    'xo_5x_bonus_quota', v_5x_bonus,
    'xo_10x_bonus_quota', v_10x_bonus
  );
END;
$$;

-- ----------------------------------------------------------------------------
-- 6. อัปเกรดระบบโควต้าเกม XO (5x: ฟรี 10/วัน + โควต้าซื้อเพิ่ม, 10x: ฟรี 5/วัน + โควต้าซื้อเพิ่ม)
-- ----------------------------------------------------------------------------
-- 6.1 Atomic RPC หักค่าแรกเข้า + หักโควต้า 1 ครั้งเมื่อเริ่มแข่ง XO กับ 🤖 StudyBot
DROP FUNCTION IF EXISTS public.xo_consume_bot_entry(integer, date);
CREATE OR REPLACE FUNCTION public.xo_consume_bot_entry(
  p_multiplier integer,
  p_local_date date DEFAULT current_date
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_stake integer;
  v_credits integer;
  v_q_date date;
  v_5x_free_used integer;
  v_10x_free_used integer;
  v_5x_bonus integer;
  v_10x_bonus integer;
  v_today date := COALESCE(p_local_date, current_date);
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'NOT_AUTHENTICATED';
  END IF;

  IF p_multiplier NOT IN (1, 2, 3, 5, 10) THEN
    RAISE EXCEPTION 'INVALID_MULTIPLIER';
  END IF;

  v_stake := p_multiplier * 5;

  SELECT
    COALESCE(credits, 0),
    xo_quota_date,
    COALESCE(xo_5x_free_used, 0),
    COALESCE(xo_10x_free_used, 0),
    COALESCE(xo_5x_bonus_quota, 0),
    COALESCE(xo_10x_bonus_quota, 0)
  INTO v_credits, v_q_date, v_5x_free_used, v_10x_free_used, v_5x_bonus, v_10x_bonus
  FROM public.profiles
  WHERE id = v_uid
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'PROFILE_NOT_FOUND';
  END IF;

  IF v_q_date IS NULL OR v_q_date <> v_today THEN
    v_5x_free_used := 0;
    v_10x_free_used := 0;
  END IF;

  IF v_credits < v_stake THEN
    RAISE EXCEPTION 'INSUFFICIENT_CREDITS';
  END IF;

  IF p_multiplier = 5 THEN
    IF v_5x_free_used < 10 THEN
      v_5x_free_used := v_5x_free_used + 1;
    ELSIF v_5x_bonus > 0 THEN
      v_5x_bonus := v_5x_bonus - 1;
    ELSE
      RAISE EXCEPTION 'XO_QUOTA_EXHAUSTED';
    END IF;
  ELSIF p_multiplier = 10 THEN
    IF v_10x_free_used < 5 THEN
      v_10x_free_used := v_10x_free_used + 1;
    ELSIF v_10x_bonus > 0 THEN
      v_10x_bonus := v_10x_bonus - 1;
    ELSE
      RAISE EXCEPTION 'XO_QUOTA_EXHAUSTED';
    END IF;
  END IF;

  v_credits := v_credits - v_stake;

  UPDATE public.profiles
  SET credits = v_credits,
      xo_quota_date = v_today,
      xo_5x_free_used = v_5x_free_used,
      xo_10x_free_used = v_10x_free_used,
      xo_5x_bonus_quota = v_5x_bonus,
      xo_10x_bonus_quota = v_10x_bonus
  WHERE id = v_uid;

  RETURN jsonb_build_object(
    'credits', v_credits,
    'xo_quota_date', v_today,
    'xo_5x_free_used', v_5x_free_used,
    'xo_10x_free_used', v_10x_free_used,
    'xo_5x_bonus_quota', v_5x_bonus,
    'xo_10x_bonus_quota', v_10x_bonus
  );
END;
$$;

-- 6.2 อัปเกรด xo_find_or_create_match ให้ตรวจและหักโควต้า 5x/10x แบบ Atomic พร้อมเครดิต
DROP FUNCTION IF EXISTS public.xo_find_or_create_match(integer);
DROP FUNCTION IF EXISTS public.xo_find_or_create_match(integer, date);
CREATE OR REPLACE FUNCTION public.xo_find_or_create_match(
  p_multiplier integer,
  p_local_date date DEFAULT current_date
)
RETURNS public.xo_games
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_stake integer;
  v_payout integer;
  v_today date := COALESCE(p_local_date, current_date);
  v_my_credits integer;
  v_opp_credits integer;
  v_my_q_date date;
  v_my_5x_used integer;
  v_my_10x_used integer;
  v_my_5x_bonus integer;
  v_my_10x_bonus integer;
  v_opp_q_date date;
  v_opp_5x_used integer;
  v_opp_10x_used integer;
  v_opp_5x_bonus integer;
  v_opp_10x_bonus integer;
  v_waiting public.xo_games;
  v_existing_active public.xo_games;
  v_new_game public.xo_games;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'NOT_AUTHENTICATED';
  END IF;

  IF p_multiplier NOT IN (1, 2, 3, 5, 10) THEN
    RAISE EXCEPTION 'INVALID_MULTIPLIER';
  END IF;

  v_stake := p_multiplier * 5;
  v_payout := p_multiplier * 10;

  SELECT * INTO v_existing_active
  FROM public.xo_games
  WHERE status = 'playing'
    AND (player_x_id = v_uid OR player_o_id = v_uid)
  ORDER BY updated_at DESC
  LIMIT 1;

  IF FOUND THEN
    RETURN v_existing_active;
  END IF;

  UPDATE public.xo_games
  SET status = 'cancelled',
      end_reason = 'cancelled',
      finished_at = now()
  WHERE player_x_id = v_uid
    AND status = 'waiting';

  SELECT
    COALESCE(credits, 0),
    xo_quota_date,
    COALESCE(xo_5x_free_used, 0),
    COALESCE(xo_10x_free_used, 0),
    COALESCE(xo_5x_bonus_quota, 0),
    COALESCE(xo_10x_bonus_quota, 0)
  INTO v_my_credits, v_my_q_date, v_my_5x_used, v_my_10x_used, v_my_5x_bonus, v_my_10x_bonus
  FROM public.profiles
  WHERE id = v_uid;

  IF v_my_q_date IS NULL OR v_my_q_date <> v_today THEN
    v_my_5x_used := 0;
    v_my_10x_used := 0;
  END IF;

  IF v_my_credits < v_stake THEN
    RAISE EXCEPTION 'INSUFFICIENT_CREDITS';
  END IF;

  IF p_multiplier = 5 AND v_my_5x_used >= 10 AND v_my_5x_bonus <= 0 THEN
    RAISE EXCEPTION 'XO_QUOTA_EXHAUSTED';
  END IF;

  IF p_multiplier = 10 AND v_my_10x_used >= 5 AND v_my_10x_bonus <= 0 THEN
    RAISE EXCEPTION 'XO_QUOTA_EXHAUSTED';
  END IF;

  LOOP
    SELECT * INTO v_waiting
    FROM public.xo_games
    WHERE status = 'waiting'
      AND multiplier = p_multiplier
      AND player_x_id <> v_uid
      AND updated_at > now() - interval '10 minutes'
    ORDER BY created_at ASC
    LIMIT 1
    FOR UPDATE SKIP LOCKED;

    EXIT WHEN NOT FOUND;

    PERFORM id FROM public.profiles
    WHERE id IN (v_waiting.player_x_id, v_uid)
    ORDER BY id
    FOR UPDATE;

    SELECT
      COALESCE(credits, 0),
      xo_quota_date,
      COALESCE(xo_5x_free_used, 0),
      COALESCE(xo_10x_free_used, 0),
      COALESCE(xo_5x_bonus_quota, 0),
      COALESCE(xo_10x_bonus_quota, 0)
    INTO v_opp_credits, v_opp_q_date, v_opp_5x_used, v_opp_10x_used, v_opp_5x_bonus, v_opp_10x_bonus
    FROM public.profiles
    WHERE id = v_waiting.player_x_id;

    SELECT
      COALESCE(credits, 0),
      xo_quota_date,
      COALESCE(xo_5x_free_used, 0),
      COALESCE(xo_10x_free_used, 0),
      COALESCE(xo_5x_bonus_quota, 0),
      COALESCE(xo_10x_bonus_quota, 0)
    INTO v_my_credits, v_my_q_date, v_my_5x_used, v_my_10x_used, v_my_5x_bonus, v_my_10x_bonus
    FROM public.profiles
    WHERE id = v_uid;

    IF v_opp_q_date IS NULL OR v_opp_q_date <> v_today THEN
      v_opp_5x_used := 0;
      v_opp_10x_used := 0;
    END IF;
    IF v_my_q_date IS NULL OR v_my_q_date <> v_today THEN
      v_my_5x_used := 0;
      v_my_10x_used := 0;
    END IF;

    IF v_my_credits < v_stake THEN
      RAISE EXCEPTION 'INSUFFICIENT_CREDITS';
    END IF;
    IF p_multiplier = 5 AND v_my_5x_used >= 10 AND v_my_5x_bonus <= 0 THEN
      RAISE EXCEPTION 'XO_QUOTA_EXHAUSTED';
    END IF;
    IF p_multiplier = 10 AND v_my_10x_used >= 5 AND v_my_10x_bonus <= 0 THEN
      RAISE EXCEPTION 'XO_QUOTA_EXHAUSTED';
    END IF;

    IF v_opp_credits < v_stake
       OR (p_multiplier = 5 AND v_opp_5x_used >= 10 AND v_opp_5x_bonus <= 0)
       OR (p_multiplier = 10 AND v_opp_10x_used >= 5 AND v_opp_10x_bonus <= 0)
    THEN
      UPDATE public.xo_games
      SET status = 'cancelled',
          end_reason = 'cancelled',
          finished_at = now()
      WHERE id = v_waiting.id;
      CONTINUE;
    END IF;

    -- หักโควต้า (ใช้สิทธิ์ฟรีก่อน แล้วจึงใช้โควต้าที่ซื้อด้วยเพชร) + หักเครดิตทั้งสองฝั่ง
    IF p_multiplier = 5 THEN
      IF v_my_5x_used < 10 THEN v_my_5x_used := v_my_5x_used + 1; ELSE v_my_5x_bonus := v_my_5x_bonus - 1; END IF;
      IF v_opp_5x_used < 10 THEN v_opp_5x_used := v_opp_5x_used + 1; ELSE v_opp_5x_bonus := v_opp_5x_bonus - 1; END IF;
    ELSIF p_multiplier = 10 THEN
      IF v_my_10x_used < 5 THEN v_my_10x_used := v_my_10x_used + 1; ELSE v_my_10x_bonus := v_my_10x_bonus - 1; END IF;
      IF v_opp_10x_used < 5 THEN v_opp_10x_used := v_opp_10x_used + 1; ELSE v_opp_10x_bonus := v_opp_10x_bonus - 1; END IF;
    END IF;

    UPDATE public.profiles
    SET credits = credits - v_stake,
        xo_quota_date = v_today,
        xo_5x_free_used = v_my_5x_used,
        xo_10x_free_used = v_my_10x_used,
        xo_5x_bonus_quota = v_my_5x_bonus,
        xo_10x_bonus_quota = v_my_10x_bonus
    WHERE id = v_uid;

    UPDATE public.profiles
    SET credits = credits - v_stake,
        xo_quota_date = v_today,
        xo_5x_free_used = v_opp_5x_used,
        xo_10x_free_used = v_opp_10x_used,
        xo_5x_bonus_quota = v_opp_5x_bonus,
        xo_10x_bonus_quota = v_opp_10x_bonus
    WHERE id = v_waiting.player_x_id;

    UPDATE public.xo_games
    SET player_o_id = v_uid,
        status = 'playing',
        current_turn = 'X',
        turn_timeout_seconds = 10,
        turn_started_at = now(),
        credits_deducted = true,
        settled = false
    WHERE id = v_waiting.id
    RETURNING * INTO v_new_game;

    RETURN v_new_game;
  END LOOP;

  INSERT INTO public.xo_games (
    player_x_id,
    multiplier,
    stake,
    payout,
    board,
    current_turn,
    status,
    turn_timeout_seconds,
    credits_deducted,
    settled
  )
  VALUES (
    v_uid,
    p_multiplier,
    v_stake,
    v_payout,
    ARRAY['','','','','','','','','']::text[],
    'X',
    'waiting',
    10,
    false,
    false
  )
  RETURNING * INTO v_new_game;

  RETURN v_new_game;
END;
$$;

-- ----------------------------------------------------------------------------
-- 7. RPC ระบบ Redeem Code สำหรับผู้เล่น (กันใช้ซ้ำด้วย redeem_history)
-- ----------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.redeem_promo_code(text);
CREATE OR REPLACE FUNCTION public.redeem_promo_code(p_code text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_clean_code text := upper(btrim(COALESCE(p_code, '')));
  v_code_row public.redeem_codes;
  v_credits integer;
  v_gems integer;
  v_streak integer;
  v_existing_ach text[];
  v_next_ach text[];
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'NOT_AUTHENTICATED';
  END IF;

  IF v_clean_code = '' THEN
    RAISE EXCEPTION 'REDEEM_CODE_EMPTY';
  END IF;

  SELECT * INTO v_code_row
  FROM public.redeem_codes
  WHERE upper(btrim(code)) = v_clean_code
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'REDEEM_CODE_NOT_FOUND';
  END IF;

  IF v_code_row.expires_at IS NOT NULL AND v_code_row.expires_at <= now() THEN
    RAISE EXCEPTION 'REDEEM_CODE_EXPIRED';
  END IF;

  IF v_code_row.used_count >= v_code_row.max_uses THEN
    RAISE EXCEPTION 'REDEEM_CODE_MAX_USES';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.redeem_history
    WHERE code_id = v_code_row.id AND user_id = v_uid
  ) THEN
    RAISE EXCEPTION 'REDEEM_CODE_ALREADY_USED';
  END IF;

  SELECT
    COALESCE(credits, 0),
    COALESCE(gems, 0),
    GREATEST(COALESCE(login_streak, 1), COALESCE(streak_count, 1)),
    COALESCE(unlocked_achievements, ARRAY[]::text[])
  INTO v_credits, v_gems, v_streak, v_existing_ach
  FROM public.profiles
  WHERE id = v_uid
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'PROFILE_NOT_FOUND';
  END IF;

  v_credits := v_credits + COALESCE(v_code_row.reward_credits, 0);
  v_gems := v_gems + COALESCE(v_code_row.reward_gems, 0);
  v_next_ach := public.compute_unlocked_achievements(v_existing_ach, v_credits, v_streak);

  INSERT INTO public.redeem_history (
    code_id,
    user_id,
    code,
    reward_credits,
    reward_gems
  )
  VALUES (
    v_code_row.id,
    v_uid,
    v_code_row.code,
    COALESCE(v_code_row.reward_credits, 0),
    COALESCE(v_code_row.reward_gems, 0)
  );

  UPDATE public.redeem_codes
  SET used_count = used_count + 1
  WHERE id = v_code_row.id;

  UPDATE public.profiles
  SET credits = v_credits,
      gems = v_gems,
      unlocked_achievements = v_next_ach
  WHERE id = v_uid;

  RETURN jsonb_build_object(
    'code', v_code_row.code,
    'reward_credits', COALESCE(v_code_row.reward_credits, 0),
    'reward_gems', COALESCE(v_code_row.reward_gems, 0),
    'credits', v_credits,
    'gems', v_gems,
    'unlocked_achievements', v_next_ach
  );
END;
$$;

-- ----------------------------------------------------------------------------
-- 8. RPC ระบบหลังบ้าน (Admin Panel — ตรวจสิทธิ์ is_admin = true ทุกฟังก์ชัน)
-- ----------------------------------------------------------------------------
-- 8.1 ค้นหาผู้ใช้จากชื่อหรือ Email
DROP FUNCTION IF EXISTS public.admin_search_users(text);
CREATE OR REPLACE FUNCTION public.admin_search_users(p_query text DEFAULT '')
RETURNS TABLE (
  id uuid,
  email text,
  display_name text,
  avatar_url text,
  friend_code text,
  credits integer,
  gems integer,
  login_streak integer,
  is_admin boolean,
  created_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_is_admin boolean := false;
  v_q text := lower(btrim(COALESCE(p_query, '')));
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'NOT_AUTHENTICATED';
  END IF;

  SELECT COALESCE(p.is_admin, false) INTO v_is_admin
  FROM public.profiles p
  WHERE p.id = v_uid;

  IF NOT v_is_admin THEN
    RAISE EXCEPTION 'FORBIDDEN_ADMIN_ONLY';
  END IF;

  RETURN QUERY
  SELECT
    p.id,
    COALESCE(NULLIF(btrim(p.email), ''), u.email, '')::text AS email,
    COALESCE(p.display_name, '')::text AS display_name,
    p.avatar_url,
    COALESCE(p.friend_code, '')::text AS friend_code,
    COALESCE(p.credits, 0) AS credits,
    COALESCE(p.gems, 0) AS gems,
    GREATEST(COALESCE(p.login_streak, 1), COALESCE(p.streak_count, 1)) AS login_streak,
    COALESCE(p.is_admin, false) AS is_admin,
    p.created_at
  FROM public.profiles p
  LEFT JOIN auth.users u ON u.id = p.id
  WHERE v_q = ''
     OR lower(COALESCE(p.display_name, '')) LIKE '%' || v_q || '%'
     OR lower(COALESCE(NULLIF(btrim(p.email), ''), u.email, '')) LIKE '%' || v_q || '%'
     OR lower(COALESCE(p.friend_code, '')) LIKE '%' || v_q || '%'
  ORDER BY p.created_at DESC NULLS LAST
  LIMIT 40;
END;
$$;

-- 8.2 เพิ่ม/ลด เครดิตและเพชรให้ผู้ใช้เป้าหมายทันที
DROP FUNCTION IF EXISTS public.admin_adjust_user_currency(uuid, integer, integer);
CREATE OR REPLACE FUNCTION public.admin_adjust_user_currency(
  p_target_user_id uuid,
  p_credits_delta integer DEFAULT 0,
  p_gems_delta integer DEFAULT 0
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_is_admin boolean := false;
  v_credits integer;
  v_gems integer;
  v_streak integer;
  v_existing_ach text[];
  v_next_ach text[];
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'NOT_AUTHENTICATED';
  END IF;

  SELECT COALESCE(is_admin, false) INTO v_is_admin
  FROM public.profiles
  WHERE id = v_uid;

  IF NOT v_is_admin THEN
    RAISE EXCEPTION 'FORBIDDEN_ADMIN_ONLY';
  END IF;

  SELECT
    COALESCE(credits, 0),
    COALESCE(gems, 0),
    GREATEST(COALESCE(login_streak, 1), COALESCE(streak_count, 1)),
    COALESCE(unlocked_achievements, ARRAY[]::text[])
  INTO v_credits, v_gems, v_streak, v_existing_ach
  FROM public.profiles
  WHERE id = p_target_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'PROFILE_NOT_FOUND';
  END IF;

  v_credits := GREATEST(0, v_credits + COALESCE(p_credits_delta, 0));
  v_gems := GREATEST(0, v_gems + COALESCE(p_gems_delta, 0));
  v_next_ach := public.compute_unlocked_achievements(v_existing_ach, v_credits, v_streak);

  UPDATE public.profiles
  SET credits = v_credits,
      gems = v_gems,
      unlocked_achievements = v_next_ach
  WHERE id = p_target_user_id;

  RETURN jsonb_build_object(
    'id', p_target_user_id,
    'credits', v_credits,
    'gems', v_gems,
    'unlocked_achievements', v_next_ach
  );
END;
$$;

-- 8.3 ดูรายการ Redeem Code ทั้งหมด
DROP FUNCTION IF EXISTS public.admin_list_redeem_codes();
CREATE OR REPLACE FUNCTION public.admin_list_redeem_codes()
RETURNS SETOF public.redeem_codes
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_is_admin boolean := false;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'NOT_AUTHENTICATED';
  END IF;

  SELECT COALESCE(is_admin, false) INTO v_is_admin
  FROM public.profiles
  WHERE id = v_uid;

  IF NOT v_is_admin THEN
    RAISE EXCEPTION 'FORBIDDEN_ADMIN_ONLY';
  END IF;

  RETURN QUERY
  SELECT *
  FROM public.redeem_codes
  ORDER BY created_at DESC;
END;
$$;

-- 8.4 สร้าง Redeem Code ใหม่
DROP FUNCTION IF EXISTS public.admin_create_redeem_code(text, integer, integer, integer, timestamptz);
CREATE OR REPLACE FUNCTION public.admin_create_redeem_code(
  p_code text,
  p_reward_credits integer DEFAULT 0,
  p_reward_gems integer DEFAULT 0,
  p_max_uses integer DEFAULT 1,
  p_expires_at timestamptz DEFAULT NULL
)
RETURNS public.redeem_codes
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_is_admin boolean := false;
  v_clean_code text := upper(btrim(COALESCE(p_code, '')));
  v_created public.redeem_codes;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'NOT_AUTHENTICATED';
  END IF;

  SELECT COALESCE(is_admin, false) INTO v_is_admin
  FROM public.profiles
  WHERE id = v_uid;

  IF NOT v_is_admin THEN
    RAISE EXCEPTION 'FORBIDDEN_ADMIN_ONLY';
  END IF;

  IF v_clean_code = '' THEN
    RAISE EXCEPTION 'REDEEM_CODE_EMPTY';
  END IF;

  IF COALESCE(p_reward_credits, 0) < 0 OR COALESCE(p_reward_gems, 0) < 0 THEN
    RAISE EXCEPTION 'INVALID_REWARD_AMOUNT';
  END IF;

  IF COALESCE(p_reward_credits, 0) = 0 AND COALESCE(p_reward_gems, 0) = 0 THEN
    RAISE EXCEPTION 'REWARD_MUST_BE_POSITIVE';
  END IF;

  IF COALESCE(p_max_uses, 0) < 1 THEN
    RAISE EXCEPTION 'INVALID_MAX_USES';
  END IF;

  INSERT INTO public.redeem_codes (
    code,
    reward_credits,
    reward_gems,
    max_uses,
    used_count,
    expires_at,
    created_by
  )
  VALUES (
    v_clean_code,
    COALESCE(p_reward_credits, 0),
    COALESCE(p_reward_gems, 0),
    p_max_uses,
    0,
    p_expires_at,
    v_uid
  )
  RETURNING * INTO v_created;

  RETURN v_created;
END;
$$;

-- 8.5 ลบ Redeem Code
DROP FUNCTION IF EXISTS public.admin_delete_redeem_code(uuid);
CREATE OR REPLACE FUNCTION public.admin_delete_redeem_code(p_code_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_is_admin boolean := false;
  v_deleted integer := 0;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'NOT_AUTHENTICATED';
  END IF;

  SELECT COALESCE(is_admin, false) INTO v_is_admin
  FROM public.profiles
  WHERE id = v_uid;

  IF NOT v_is_admin THEN
    RAISE EXCEPTION 'FORBIDDEN_ADMIN_ONLY';
  END IF;

  DELETE FROM public.redeem_codes WHERE id = p_code_id;
  GET DIAGNOSTICS v_deleted = ROW_COUNT;
  RETURN v_deleted > 0;
END;
$$;

-- ----------------------------------------------------------------------------
-- 9. สิทธิ์ GRANT EXECUTE ครบทุกฟังก์ชันให้ role authenticated
-- ----------------------------------------------------------------------------
GRANT SELECT, INSERT, UPDATE ON public.profiles TO authenticated;
GRANT EXECUTE ON FUNCTION public.compute_unlocked_achievements(text[], integer, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.bot_adjust_credits(integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.sync_user_achievements() TO authenticated;
GRANT EXECUTE ON FUNCTION public.shop_exchange_credits_for_gems(integer, date) TO authenticated;
GRANT EXECUTE ON FUNCTION public.shop_buy_xo_quota(integer, date) TO authenticated;
GRANT EXECUTE ON FUNCTION public.xo_consume_bot_entry(integer, date) TO authenticated;
GRANT EXECUTE ON FUNCTION public.xo_find_or_create_match(integer, date) TO authenticated;
GRANT EXECUTE ON FUNCTION public.redeem_promo_code(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_search_users(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_adjust_user_currency(uuid, integer, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_list_redeem_codes() TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_create_redeem_code(text, integer, integer, integer, timestamptz) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_delete_redeem_code(uuid) TO authenticated;

-- ป้องกันผู้ใช้ทั่วไปแก้คอลัมน์ is_admin ของตัวเองจากฝั่งเบราว์เซอร์ (แก้ได้เฉพาะจาก SQL Editor / Service Role)
CREATE OR REPLACE FUNCTION public.guard_profile_is_admin()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF current_user = 'authenticated' AND NEW.is_admin IS DISTINCT FROM OLD.is_admin THEN
    RAISE EXCEPTION 'FORBIDDEN_ADMIN_ONLY';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_profile_is_admin ON public.profiles;
CREATE TRIGGER trg_guard_profile_is_admin
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_profile_is_admin();

-- รีโหลด Schema Cache ของ PostgREST ทันทีหลังรัน SQL
NOTIFY pgrst, 'reload schema';

-- ----------------------------------------------------------------------------
-- 10. วิธีตั้งบัญชีของคุณเองเป็น Admin (คัดลอกไปรันโดยเปลี่ยนเป็นอีเมลของคุณ)
-- ----------------------------------------------------------------------------
-- UPDATE public.profiles p
-- SET is_admin = true
-- FROM auth.users u
-- WHERE u.id = p.id AND lower(u.email) = lower('your-email@example.com');
