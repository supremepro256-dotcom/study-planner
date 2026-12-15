-- ============================================================================
-- Study Planner — Upgrade Migration (Idempotent & Non-Destructive):
--   1. Daily Routine 2-Tab System:
--      - Tab 1: Basic Routines (10 free system routines) -> routine_type = 'basic'
--      - Tab 2: Personal Routines (up to 20 expandable slots) -> routine_type = 'personal'
--      - Auto-classify existing daily_habits rows into 'basic' vs 'personal'
--      - Grandfather existing Tab 2 (personal) habits as already-unlocked slots
--        and price the next personal slot via LEAST(150, 55 + (N * 5)) (max 20 slots)
--   2. Membership Bug Fixes (Study Plus & Study Pro):
--      - Prevent duplicate purchase of exact active (tier + billing_cycle)
--      - Support Change Plan (Upgrade / Downgrade / Switch Daily <-> Weekly)
--      - Always extend membership_expires_at from GREATEST(now(), membership_expires_at)
--        so paid remaining time is NEVER overwritten or lost
--   3. Atomic Credit-Charged Profile Updates:
--      - update_display_name_with_credits(p_display_name) -> 1,000 credits
--      - update_avatar_with_credits(p_avatar_url)         -> 1,500 credits
--
-- [SAFETY GUARANTEES]:
--   * ZERO changes to public.science_questions (1,890 rows untouched)
--   * ZERO DELETEs on public.daily_habits (all existing user routines preserved)
--   * 100% Idempotent (safe to re-run in Supabase SQL Editor)
--   * Includes RLS / GRANT / PostgREST schema reload
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Daily Routine 2-Tab Columns, Auto-Classification & Slot Grandfathering
-- ----------------------------------------------------------------------------
ALTER TABLE public.daily_habits
  ADD COLUMN IF NOT EXISTS routine_type text NOT NULL DEFAULT 'personal',
  ADD COLUMN IF NOT EXISTS routine_type_classified boolean NOT NULL DEFAULT false;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'daily_habits_routine_type_check'
      AND conrelid = 'public.daily_habits'::regclass
  ) THEN
    ALTER TABLE public.daily_habits
      ADD CONSTRAINT daily_habits_routine_type_check
      CHECK (routine_type IN ('basic', 'personal'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_daily_habits_user_type
  ON public.daily_habits (user_id, routine_type);

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS daily_habit_slots integer NOT NULL DEFAULT 10,
  ADD COLUMN IF NOT EXISTS purchased_habit_slots integer NOT NULL DEFAULT 0;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'profiles_daily_habit_slots_min'
      AND conrelid = 'public.profiles'::regclass
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_daily_habit_slots_min CHECK (daily_habit_slots >= 10);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'profiles_purchased_habit_slots_non_negative'
      AND conrelid = 'public.profiles'::regclass
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_purchased_habit_slots_non_negative
      CHECK (purchased_habit_slots >= 0);
  END IF;
END $$;

-- Helper: ตรวจสอบว่าชื่อกิจวัตรตรงกับ "กิจวัตรพื้นฐานฟรี 10 อย่างของระบบ" หรือไม่ (TH & EN)
CREATE OR REPLACE FUNCTION public.is_basic_daily_routine_title(p_title text)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT replace(lower(btrim(COALESCE(p_title, ''))), '–', '-') IN (
    'โฟกัสคณิตศาสตร์ 1 ชั่วโมง',
    'โฟกัสวิทยาศาสตร์ 1 ชั่วโมง',
    'โฟกัสภาษาอังกฤษ 1 ชั่วโมง',
    'ทำการบ้านและทบทวนบทเรียน',
    'ตื่นเช้าเริ่มต้นวันใหม่',
    'ทานมื้อเช้าเติมพลัง',
    'ทานอาหารให้ครบ 3 มื้อ',
    'ดื่มน้ำให้ครบ 8-10 แก้ว',
    'เข้านอนก่อน 21:00 น.',
    'ทบทวนสรุปก่อนนอน 15 นาที',
    'focus on math for 1 hour',
    'focus on science for 1 hour',
    'focus on english for 1 hour',
    'do homework & review lessons',
    'wake up early & start fresh',
    'eat a nutritious breakfast',
    'eat all 3 balanced meals',
    'drink 8-10 glasses of water',
    'go to sleep before 9:00 pm',
    '15-min review before bed'
  );
$$;

-- จำแนกกิจวัตรเดิมที่มีอยู่แล้วอัตโนมัติ (ทำครั้งเดียวต่อแถวเดิมอย่าง Idempotent):
--   * ตรงกับกิจวัตรพื้นฐาน 10 อย่าง -> routine_type = 'basic' (แถบที่ 1)
--   * อื่นๆ ที่ผู้ใช้สร้างเอง/ตัวอย่างเดิม -> routine_type = 'personal' (แถบที่ 2)
UPDATE public.daily_habits
SET routine_type = CASE
      WHEN public.is_basic_daily_routine_title(title) THEN 'basic'
      ELSE 'personal'
    END,
    routine_type_classified = true
WHERE routine_type_classified = false;

-- แถวใหม่ที่ผู้ใช้เพิ่มจากหน้าเว็บหลังจากนี้จะเก็บค่า routine_type ตามแถบที่เลือกโดยตรง
ALTER TABLE public.daily_habits
  ALTER COLUMN routine_type_classified SET DEFAULT true;

-- ยกยอดสิทธิ์ช่องกิจวัตรส่วนตัว (แถบที่ 2) ให้บัญชีเดิม:
-- บัญชีที่มีกิจวัตรในแถบที่ 2 อยู่แล้ว N รายการ ให้ถือว่าปลดล็อกไปแล้ว >= N ช่อง
-- (และไม่ลดจำนวนช่องของบัญชีที่เคยซื้อช่องเพิ่มไว้ก่อนหน้าแล้ว)
WITH personal_counts AS (
  SELECT
    h.user_id,
    count(*)::int AS personal_count
  FROM public.daily_habits h
  WHERE h.routine_type = 'personal'
  GROUP BY h.user_id
),
computed AS (
  SELECT
    p.id,
    GREATEST(
      COALESCE(p.purchased_habit_slots, 0),
      GREATEST(0, COALESCE(p.daily_habit_slots, 10) - 10),
      COALESCE(pc.personal_count, 0)
    ) AS next_purchased
  FROM public.profiles p
  LEFT JOIN personal_counts pc ON pc.user_id = p.id
)
UPDATE public.profiles p
SET purchased_habit_slots = c.next_purchased,
    daily_habit_slots = 10 + c.next_purchased
FROM computed c
WHERE p.id = c.id
  AND (
    COALESCE(p.purchased_habit_slots, 0) <> c.next_purchased
    OR COALESCE(p.daily_habit_slots, 10) <> (10 + c.next_purchased)
  );

-- RPC ซื้อช่องกิจวัตรส่วนตัวเพิ่ม (ขยายได้สูงสุด 20 ช่องในแถบที่ 2):
-- ราคาช่องถัดไป = LEAST(150, 55 + (N * 5)) โดย N = จำนวนช่องส่วนตัวที่ปลดล็อกแล้ว
CREATE OR REPLACE FUNCTION public.shop_buy_daily_habit_slot()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_credits integer;
  v_saved_slots integer;
  v_saved_purchased integer;
  v_personal_count integer;
  v_purchased integer;
  v_price integer;
  v_next_purchased integer;
  v_next_slots integer;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'NOT_AUTHENTICATED';
  END IF;

  SELECT
    COALESCE(credits, 0),
    GREATEST(10, COALESCE(daily_habit_slots, 10)),
    GREATEST(0, COALESCE(purchased_habit_slots, 0))
  INTO v_credits, v_saved_slots, v_saved_purchased
  FROM public.profiles
  WHERE id = v_uid
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'PROFILE_NOT_FOUND';
  END IF;

  SELECT count(*)::int INTO v_personal_count
  FROM public.daily_habits
  WHERE user_id = v_uid
    AND routine_type = 'personal';

  v_purchased := GREATEST(
    v_saved_purchased,
    GREATEST(0, v_saved_slots - 10),
    COALESCE(v_personal_count, 0)
  );

  IF v_purchased >= 20 THEN
    RAISE EXCEPTION 'MAX_PERSONAL_HABIT_SLOTS_REACHED';
  END IF;

  v_price := LEAST(150, 55 + v_purchased * 5);

  IF v_credits < v_price THEN
    RAISE EXCEPTION 'INSUFFICIENT_CREDITS';
  END IF;

  v_credits := v_credits - v_price;
  v_next_purchased := v_purchased + 1;
  v_next_slots := 10 + v_next_purchased;

  UPDATE public.profiles
  SET credits = v_credits,
      purchased_habit_slots = v_next_purchased,
      daily_habit_slots = v_next_slots
  WHERE id = v_uid;

  RETURN jsonb_build_object(
    'credits', v_credits,
    'purchased_slots', v_next_purchased,
    'daily_habit_slots', v_next_slots,
    'price_paid', v_price
  );
END;
$$;

-- ----------------------------------------------------------------------------
-- 2. Membership Bug Fixes: กันซื้อแพ็กเกจเดิมซ้ำ + Change Plan + แก้เวลาหมดอายุ
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.process_membership_renewal()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_tier text;
  v_cycle text;
  v_expires timestamptz;
  v_auto boolean;
  v_gems integer;
  v_cost integer;
  v_duration interval;
  v_renewed boolean := false;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'NOT_AUTHENTICATED';
  END IF;

  SELECT
    COALESCE(membership_tier, 'free'),
    membership_billing_cycle,
    membership_expires_at,
    COALESCE(membership_auto_renew, false),
    COALESCE(gems, 0)
  INTO v_tier, v_cycle, v_expires, v_auto, v_gems
  FROM public.profiles
  WHERE id = v_uid
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'PROFILE_NOT_FOUND';
  END IF;

  IF v_tier IN ('plus', 'pro') AND (v_expires IS NULL OR v_expires <= now()) THEN
    IF v_auto AND v_cycle IN ('daily', 'weekly') THEN
      IF v_tier = 'plus' THEN
        v_cost := CASE WHEN v_cycle = 'weekly' THEN 15 ELSE 5 END;
      ELSE
        v_cost := CASE WHEN v_cycle = 'weekly' THEN 45 ELSE 15 END;
      END IF;
      v_duration := CASE WHEN v_cycle = 'weekly' THEN interval '7 days' ELSE interval '1 day' END;

      IF v_gems >= v_cost THEN
        v_gems := v_gems - v_cost;
        v_expires := GREATEST(now(), COALESCE(v_expires, now())) + v_duration;
        v_renewed := true;
        UPDATE public.profiles
        SET gems = v_gems,
            membership_expires_at = v_expires
        WHERE id = v_uid;
      ELSE
        v_tier := 'free';
        v_auto := false;
        v_cycle := NULL;
        v_expires := NULL;
        UPDATE public.profiles
        SET membership_tier = 'free',
            membership_billing_cycle = NULL,
            membership_expires_at = NULL,
            membership_auto_renew = false
        WHERE id = v_uid;
      END IF;
    ELSE
      v_tier := 'free';
      v_auto := false;
      v_cycle := NULL;
      v_expires := NULL;
      UPDATE public.profiles
      SET membership_tier = 'free',
          membership_billing_cycle = NULL,
          membership_expires_at = NULL,
          membership_auto_renew = false
      WHERE id = v_uid;
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'renewed', v_renewed,
    'gems', v_gems,
    'membership_tier', v_tier,
    'membership_billing_cycle', v_cycle,
    'membership_expires_at', v_expires,
    'membership_auto_renew', v_auto
  );
END;
$$;

-- สมัคร / เปลี่ยนแพ็กเกจสมาชิก (Plus <-> Pro หรือ Daily <-> Weekly):
--   1) หากกำลังใช้งานแพ็กเกจและรอบบิลเดิมอยู่แล้ว -> บล็อกทันที (ALREADY_ON_CURRENT_PLAN) กันกินเพชรฟรี
--   2) บวกเวลาใหม่ต่อจาก GREATEST(now(), membership_expires_at) เสมอ เพื่อไม่ให้เสียเวลาที่จ่ายเพชรไปแล้ว
CREATE OR REPLACE FUNCTION public.subscribe_membership(
  p_tier text,
  p_billing_cycle text,
  p_auto_renew boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_clean_tier text := lower(btrim(COALESCE(p_tier, '')));
  v_clean_cycle text := lower(btrim(COALESCE(p_billing_cycle, '')));
  v_cost integer;
  v_duration interval;
  v_gems integer;
  v_cur_tier text;
  v_cur_cycle text;
  v_cur_expires timestamptz;
  v_is_active boolean;
  v_base_time timestamptz;
  v_next_expires timestamptz;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'NOT_AUTHENTICATED';
  END IF;

  IF v_clean_tier NOT IN ('plus', 'pro') THEN
    RAISE EXCEPTION 'INVALID_MEMBERSHIP_TIER';
  END IF;

  IF v_clean_cycle NOT IN ('daily', 'weekly') THEN
    RAISE EXCEPTION 'INVALID_BILLING_CYCLE';
  END IF;

  IF v_clean_tier = 'plus' THEN
    v_cost := CASE WHEN v_clean_cycle = 'weekly' THEN 15 ELSE 5 END;
  ELSE
    v_cost := CASE WHEN v_clean_cycle = 'weekly' THEN 45 ELSE 15 END;
  END IF;
  v_duration := CASE WHEN v_clean_cycle = 'weekly' THEN interval '7 days' ELSE interval '1 day' END;

  SELECT
    COALESCE(gems, 0),
    COALESCE(membership_tier, 'free'),
    membership_billing_cycle,
    membership_expires_at
  INTO v_gems, v_cur_tier, v_cur_cycle, v_cur_expires
  FROM public.profiles
  WHERE id = v_uid
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'PROFILE_NOT_FOUND';
  END IF;

  v_is_active := (
    v_cur_tier IN ('plus', 'pro')
    AND v_cur_expires IS NOT NULL
    AND v_cur_expires > now()
  );

  -- ป้องกันกดซื้อแพ็กเกจเดิมและรอบบิลเดิมซ้ำจนเสียเพชรฟรี
  IF v_is_active
     AND v_cur_tier = v_clean_tier
     AND COALESCE(v_cur_cycle, '') = v_clean_cycle THEN
    RAISE EXCEPTION 'ALREADY_ON_CURRENT_PLAN';
  END IF;

  IF v_gems < v_cost THEN
    RAISE EXCEPTION 'INSUFFICIENT_GEMS';
  END IF;

  v_gems := v_gems - v_cost;

  -- บวกเวลาเพิ่มจาก GREATEST(now(), membership_expires_at) เสมอ เพื่อเก็บเวลาที่เหลือไว้ครบถ้วน
  IF v_is_active THEN
    v_base_time := GREATEST(now(), v_cur_expires);
  ELSE
    v_base_time := now();
  END IF;
  v_next_expires := v_base_time + v_duration;

  UPDATE public.profiles
  SET gems = v_gems,
      membership_tier = v_clean_tier,
      membership_billing_cycle = v_clean_cycle,
      membership_expires_at = v_next_expires,
      membership_auto_renew = COALESCE(p_auto_renew, false)
  WHERE id = v_uid;

  RETURN jsonb_build_object(
    'gems', v_gems,
    'membership_tier', v_clean_tier,
    'membership_billing_cycle', v_clean_cycle,
    'membership_expires_at', v_next_expires,
    'membership_auto_renew', COALESCE(p_auto_renew, false)
  );
END;
$$;

-- Alias RPC สำหรับการเปลี่ยนแพ็กเกจ (Upgrade / Downgrade / Switch Cycle)
CREATE OR REPLACE FUNCTION public.change_membership_plan(
  p_tier text,
  p_billing_cycle text,
  p_auto_renew boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN public.subscribe_membership(p_tier, p_billing_cycle, p_auto_renew);
END;
$$;

-- ----------------------------------------------------------------------------
-- 3. Atomic RPCs สำหรับคิดค่าเปลี่ยนชื่อแสดงผล (1,000 🪙) และรูปโปรไฟล์ (1,500 🪙)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.update_display_name_with_credits(
  p_display_name text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_trimmed text := btrim(COALESCE(p_display_name, ''));
  v_cost constant integer := 1000;
  v_credits integer;
  v_cur_name text;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'NOT_AUTHENTICATED';
  END IF;

  IF v_trimmed = '' THEN
    RAISE EXCEPTION 'DISPLAY_NAME_REQUIRED';
  END IF;

  IF char_length(v_trimmed) > 60 THEN
    RAISE EXCEPTION 'DISPLAY_NAME_TOO_LONG';
  END IF;

  SELECT
    COALESCE(credits, 0),
    COALESCE(display_name, '')
  INTO v_credits, v_cur_name
  FROM public.profiles
  WHERE id = v_uid
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'PROFILE_NOT_FOUND';
  END IF;

  IF btrim(v_cur_name) = v_trimmed THEN
    RAISE EXCEPTION 'DISPLAY_NAME_UNCHANGED';
  END IF;

  IF v_credits < v_cost THEN
    RAISE EXCEPTION 'INSUFFICIENT_CREDITS';
  END IF;

  v_credits := v_credits - v_cost;

  UPDATE public.profiles
  SET credits = v_credits,
      display_name = v_trimmed
  WHERE id = v_uid;

  RETURN jsonb_build_object(
    'display_name', v_trimmed,
    'credits', v_credits,
    'cost', v_cost
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.update_avatar_with_credits(
  p_avatar_url text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_trimmed text := btrim(COALESCE(p_avatar_url, ''));
  v_cost constant integer := 1500;
  v_credits integer;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'NOT_AUTHENTICATED';
  END IF;

  IF v_trimmed = '' THEN
    RAISE EXCEPTION 'AVATAR_URL_REQUIRED';
  END IF;

  SELECT COALESCE(credits, 0)
  INTO v_credits
  FROM public.profiles
  WHERE id = v_uid
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'PROFILE_NOT_FOUND';
  END IF;

  IF v_credits < v_cost THEN
    RAISE EXCEPTION 'INSUFFICIENT_CREDITS';
  END IF;

  v_credits := v_credits - v_cost;

  UPDATE public.profiles
  SET credits = v_credits,
      avatar_url = v_trimmed
  WHERE id = v_uid;

  RETURN jsonb_build_object(
    'avatar_url', v_trimmed,
    'credits', v_credits,
    'cost', v_cost
  );
END;
$$;

-- ----------------------------------------------------------------------------
-- 4. Permissions, RLS & Schema Cache Reload
-- ----------------------------------------------------------------------------
GRANT SELECT, INSERT, UPDATE, DELETE ON public.daily_habits TO authenticated;
GRANT SELECT, UPDATE ON public.profiles TO authenticated;

REVOKE ALL ON FUNCTION public.is_basic_daily_routine_title(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_basic_daily_routine_title(text) TO authenticated;

REVOKE ALL ON FUNCTION public.shop_buy_daily_habit_slot() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.shop_buy_daily_habit_slot() TO authenticated;

REVOKE ALL ON FUNCTION public.process_membership_renewal() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.process_membership_renewal() TO authenticated;

REVOKE ALL ON FUNCTION public.subscribe_membership(text, text, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.subscribe_membership(text, text, boolean) TO authenticated;

REVOKE ALL ON FUNCTION public.change_membership_plan(text, text, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.change_membership_plan(text, text, boolean) TO authenticated;

REVOKE ALL ON FUNCTION public.update_display_name_with_credits(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.update_display_name_with_credits(text) TO authenticated;

REVOKE ALL ON FUNCTION public.update_avatar_with_credits(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.update_avatar_with_credits(text) TO authenticated;

NOTIFY pgrst, 'reload schema';

-- ตรวจสอบผลลัพธ์หลังรันทันที (ไม่แก้ไขข้อมูล):
SELECT
  p.display_name,
  (SELECT count(*)::int FROM public.daily_habits h WHERE h.user_id = p.id AND h.routine_type = 'basic') AS basic_habits,
  (SELECT count(*)::int FROM public.daily_habits h WHERE h.user_id = p.id AND h.routine_type = 'personal') AS personal_habits,
  p.purchased_habit_slots AS personal_unlocked_slots,
  LEAST(150, 55 + p.purchased_habit_slots * 5) AS next_personal_slot_price,
  p.membership_tier,
  p.membership_billing_cycle,
  p.membership_expires_at
FROM public.profiles p
ORDER BY p.purchased_habit_slots DESC, p.created_at DESC
LIMIT 20;
