-- ============================================================================
-- Study Planner — Mega Upgrade SQL Migration:
--   1. Daily Routine Slots (10 free default + progressive credit slot unlocks)
--   2. Emerald Currency (emeralds) + Shop Exchange (120 Credits + 2 Gems = 1 Emerald, max 5/day)
--   3. Admin & Redeem Codes Emerald Support
--   4. Membership Tiers (Study Plus & Study Pro, One-Time & Auto-Renew, Daily Credits 5/10/20,
--      +15%/+30% exact decimal game turn/question time on own side)
--   5. Daily & Weekly Quests (user_quest_progress + server-verified Emerald claims)
--   6. Grammar Game 5-Mode Permanent Unlocks (unlocked_grammar_modes)
--
-- 100% IDEMPOTENT & NON-DESTRUCTIVE:
--   * ไม่ลบ (NO DELETE / NO TRUNCATE) และไม่แตะต้องตาราง public.science_questions เด็ดขาด
--   * เปิด RLS, Policies และ GRANT ครบทุกตารางและทุก RPC สำหรับใช้งานบน Production
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ----------------------------------------------------------------------------
-- 1. อัปเกรดคอลัมน์ในตาราง public.profiles
-- ----------------------------------------------------------------------------
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS emeralds integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS emerald_exchange_date date,
  ADD COLUMN IF NOT EXISTS emerald_exchange_count integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS daily_habit_slots integer NOT NULL DEFAULT 10,
  ADD COLUMN IF NOT EXISTS legacy_purchased_habit_slots integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS legacy_habit_quota_migrated boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS membership_tier text NOT NULL DEFAULT 'free',
  ADD COLUMN IF NOT EXISTS membership_billing_cycle text,
  ADD COLUMN IF NOT EXISTS membership_expires_at timestamptz,
  ADD COLUMN IF NOT EXISTS membership_auto_renew boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS unlocked_grammar_modes text[] NOT NULL DEFAULT ARRAY['conversation']::text[];

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'profiles_emeralds_non_negative'
      AND conrelid = 'public.profiles'::regclass
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_emeralds_non_negative CHECK (emeralds >= 0);
  END IF;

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
    WHERE conname = 'profiles_legacy_purchased_habit_slots_non_negative'
      AND conrelid = 'public.profiles'::regclass
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_legacy_purchased_habit_slots_non_negative
      CHECK (legacy_purchased_habit_slots >= 0);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'profiles_membership_tier_check'
      AND conrelid = 'public.profiles'::regclass
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_membership_tier_check
      CHECK (membership_tier IN ('free', 'plus', 'pro'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'profiles_membership_billing_cycle_check'
      AND conrelid = 'public.profiles'::regclass
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_membership_billing_cycle_check
      CHECK (membership_billing_cycle IS NULL OR membership_billing_cycle IN ('daily', 'weekly'));
  END IF;
END $$;

-- สิทธิ์โควต้ากิจวัตรประจำวันสำหรับบัญชีเดิม (Legacy Separation & Grandfathering):
-- กิจวัตรเริ่มต้นฟรี 10 อย่าง แยกต่างหากจากกิจวัตรเดิมที่ผู้ใช้เคยสร้างไว้ก่อนอัปเดต
-- สำหรับบัญชีเดิมที่มีกิจวัตรอยู่แล้ว K รายการ (ไม่ใช่บัญชีใหม่ที่มีเฉพาะกิจวัตรเริ่มต้นฟรี 10 อย่างล้วน):
--   1) คงกิจวัตรเดิมทั้งหมดไว้โดยถือว่าเป็นช่องที่ซื้อปลดล็อกแล้ว (K ช่อง)
--   2) เพิ่มโควต้ากิจวัตรเริ่มต้นฟรีอีก 10 ช่องเข้าไปให้ด้วย -> โควต้ารวม = 10 + K (เช่น เคยมี 10 อัน -> ได้ 20 ช่องทันที)
--   3) ราคาซื้อช่องถัดไปคำนวณต่อจากจำนวนช่องที่ถือว่าซื้อไปแล้ว: 55 + ((total_slots - 10) * 5) สูงสุด 150 เครดิต
--      (เช่น มีช่องเดิม 10 ช่อง -> ซื้อช่องถัดไปเริ่มที่ 55 + (10 * 5) = 105 เครดิต)
-- ทำงานครั้งเดียวต่อบัญชีอย่างปลอดภัย (Idempotent ผ่าน legacy_habit_quota_migrated)
WITH habit_stats AS (
  SELECT
    h.user_id,
    count(*)::int AS total_habits,
    count(*) FILTER (
      WHERE lower(btrim(h.title)) NOT IN (
        'โฟกัสคณิตศาสตร์ 1 ชั่วโมง',
        'โฟกัสวิทยาศาสตร์ 1 ชั่วโมง',
        'โฟกัสภาษาอังกฤษ 1 ชั่วโมง',
        'ทำการบ้านและทบทวนบทเรียน',
        'ตื่นเช้าเริ่มต้นวันใหม่',
        'ทานมื้อเช้าเติมพลัง',
        'ทานอาหารให้ครบ 3 มื้อ',
        'ดื่มน้ำให้ครบ 8–10 แก้ว',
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
        'drink 8–10 glasses of water',
        'drink 8-10 glasses of water',
        'go to sleep before 9:00 pm',
        '15-min review before bed'
      )
    )::int AS non_starter_habits
  FROM public.daily_habits h
  GROUP BY h.user_id
),
computed AS (
  SELECT
    p.id,
    CASE
      WHEN COALESCE(hs.total_habits, 0) > 0
           AND NOT (
             COALESCE(hs.total_habits, 0) = 10
             AND COALESCE(hs.non_starter_habits, 0) = 0
             AND COALESCE(p.daily_habit_slots, 10) = 10
           )
        THEN COALESCE(hs.total_habits, 0)
             + GREATEST(0, COALESCE(p.daily_habit_slots, 10) - GREATEST(10, COALESCE(hs.total_habits, 0)))
      ELSE GREATEST(0, COALESCE(p.daily_habit_slots, 10) - 10)
    END AS next_purchased_slots
  FROM public.profiles p
  LEFT JOIN habit_stats hs ON hs.user_id = p.id
  WHERE COALESCE(p.legacy_habit_quota_migrated, false) = false
)
UPDATE public.profiles p
SET legacy_purchased_habit_slots = GREATEST(
      COALESCE(p.legacy_purchased_habit_slots, 0),
      c.next_purchased_slots
    ),
    daily_habit_slots = GREATEST(
      10,
      COALESCE(p.daily_habit_slots, 10),
      10 + c.next_purchased_slots
    ),
    legacy_habit_quota_migrated = true
FROM computed c
WHERE p.id = c.id;

-- บัญชีใหม่ที่สมัครหลังจากรัน Migration นี้ให้ถือว่าผ่านเกณฑ์แล้ว (เริ่มที่ 10 ช่องฟรี ช่องที่ 11 = 55 เครดิต)
ALTER TABLE public.profiles
  ALTER COLUMN legacy_habit_quota_migrated SET DEFAULT true;

-- ยืนยันว่าทุกบัญชีปลดล็อกโหมดฟรี 'conversation' ในเกม English เสมอ
UPDATE public.profiles p
SET unlocked_grammar_modes = CASE
      WHEN p.unlocked_grammar_modes IS NULL OR array_length(p.unlocked_grammar_modes, 1) IS NULL
        THEN ARRAY['conversation']::text[]
      WHEN NOT ('conversation' = ANY(p.unlocked_grammar_modes))
        THEN array_prepend('conversation', p.unlocked_grammar_modes)
      ELSE p.unlocked_grammar_modes
    END;

-- ----------------------------------------------------------------------------
-- 2. เพิ่มคอลัมน์ reward_emeralds ในตาราง Redeem Codes & History
-- ----------------------------------------------------------------------------
ALTER TABLE public.redeem_codes
  ADD COLUMN IF NOT EXISTS reward_emeralds integer NOT NULL DEFAULT 0;

ALTER TABLE public.redeem_history
  ADD COLUMN IF NOT EXISTS reward_emeralds integer NOT NULL DEFAULT 0;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'redeem_codes_reward_emeralds_non_negative'
      AND conrelid = 'public.redeem_codes'::regclass
  ) THEN
    ALTER TABLE public.redeem_codes
      ADD CONSTRAINT redeem_codes_reward_emeralds_non_negative CHECK (reward_emeralds >= 0);
  END IF;
END $$;

-- ----------------------------------------------------------------------------
-- 3. ฟังก์ชันช่วยตรวจระดับสมาชิกที่ยังมีผลใช้งานจริง (+ ต่ออายุอัตโนมัติถ้าเปิดไว้)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.resolve_active_membership_tier(
  p_tier text,
  p_expires_at timestamptz
)
RETURNS text
LANGUAGE sql
STABLE
AS $$
  SELECT CASE
    WHEN p_tier IN ('plus', 'pro') AND p_expires_at IS NOT NULL AND p_expires_at > now()
      THEN p_tier
    ELSE 'free'
  END;
$$;

CREATE OR REPLACE FUNCTION public.get_membership_time_multiplier(p_tier text)
RETURNS numeric
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT CASE
    WHEN p_tier = 'pro' THEN 1.30::numeric
    WHEN p_tier = 'plus' THEN 1.15::numeric
    ELSE 1.00::numeric
  END;
$$;

-- ตรวจสอบและดำเนินการต่ออายุสมาชิกอัตโนมัติ (ถ้าครบกำหนดและเปิด Auto-Renew ไว้)
DROP FUNCTION IF EXISTS public.process_membership_renewal();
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

  -- หากสมาชิกหมดอายุแล้ว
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
        v_expires := now() + v_duration;
        v_renewed := true;
        UPDATE public.profiles
        SET gems = v_gems,
            membership_expires_at = v_expires
        WHERE id = v_uid;
      ELSE
        -- เพชรไม่พอต่ออายุ -> ปิด auto-renew และกลับเป็น Free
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

-- สมัครหรือต่อเวลาสมาชิก Study Plus / Study Pro (ซื้อครั้งเดียว หรือ ต่ออายุอัตโนมัติ)
DROP FUNCTION IF EXISTS public.subscribe_membership(text, text, boolean);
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
  v_cur_expires timestamptz;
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
    membership_expires_at
  INTO v_gems, v_cur_tier, v_cur_expires
  FROM public.profiles
  WHERE id = v_uid
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'PROFILE_NOT_FOUND';
  END IF;

  IF v_gems < v_cost THEN
    RAISE EXCEPTION 'INSUFFICIENT_GEMS';
  END IF;

  v_gems := v_gems - v_cost;

  -- หากต่ออายุระดับเดิมที่ยังไม่หมดอายุ ให้บวกเวลาเพิ่มจากวันหมดอายุเดิม; หากเปลี่ยนระดับให้เริ่มนับจากตอนนี้
  IF v_cur_tier = v_clean_tier AND v_cur_expires IS NOT NULL AND v_cur_expires > now() THEN
    v_next_expires := v_cur_expires + v_duration;
  ELSE
    v_next_expires := now() + v_duration;
  END IF;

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

-- ยกเลิกการต่ออายุอัตโนมัติ (สิทธิ์สมาชิกยังคงอยู่จนกว่าจะหมดอายุรอบปัจจุบัน)
DROP FUNCTION IF EXISTS public.cancel_membership_auto_renew();
CREATE OR REPLACE FUNCTION public.cancel_membership_auto_renew()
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
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'NOT_AUTHENTICATED';
  END IF;

  UPDATE public.profiles
  SET membership_auto_renew = false
  WHERE id = v_uid
  RETURNING membership_tier, membership_billing_cycle, membership_expires_at
  INTO v_tier, v_cycle, v_expires;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'PROFILE_NOT_FOUND';
  END IF;

  RETURN jsonb_build_object(
    'membership_tier', COALESCE(v_tier, 'free'),
    'membership_billing_cycle', v_cycle,
    'membership_expires_at', v_expires,
    'membership_auto_renew', false
  );
END;
$$;

-- ----------------------------------------------------------------------------
-- 4. อัปเกรดรับเครดิตฟรีรายวันตามระดับสมาชิก (Free +5 / Plus +10 / Pro +20)
-- ----------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.claim_daily_free_credits(date);
CREATE OR REPLACE FUNCTION public.claim_daily_free_credits(
  p_local_date date DEFAULT current_date
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_today date := COALESCE(p_local_date, current_date);
  v_credits integer;
  v_last_date date;
  v_tier text;
  v_expires timestamptz;
  v_active_tier text;
  v_reward integer;
  v_streak integer;
  v_existing_ach text[];
  v_next_ach text[];
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'NOT_AUTHENTICATED';
  END IF;

  -- เช็กต่ออายุสมาชิกอัตโนมัติก่อนคำนวณโบนัสเครดิตรายวัน
  PERFORM public.process_membership_renewal();

  SELECT
    COALESCE(credits, 20),
    last_daily_credit_date,
    COALESCE(membership_tier, 'free'),
    membership_expires_at,
    GREATEST(COALESCE(login_streak, 1), COALESCE(streak_count, 1)),
    COALESCE(unlocked_achievements, ARRAY[]::text[])
  INTO v_credits, v_last_date, v_tier, v_expires, v_streak, v_existing_ach
  FROM public.profiles
  WHERE id = v_uid
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'PROFILE_NOT_FOUND';
  END IF;

  v_active_tier := public.resolve_active_membership_tier(v_tier, v_expires);
  v_reward := CASE
    WHEN v_active_tier = 'pro' THEN 20
    WHEN v_active_tier = 'plus' THEN 10
    ELSE 5
  END;

  IF v_last_date IS NOT NULL AND v_last_date >= v_today THEN
    RETURN jsonb_build_object(
      'claimed', false,
      'credits', v_credits,
      'reward_amount', v_reward,
      'last_daily_credit_date', v_last_date,
      'unlocked_achievements', v_existing_ach
    );
  END IF;

  v_credits := v_credits + v_reward;
  v_next_ach := public.compute_unlocked_achievements(v_existing_ach, v_credits, v_streak);

  UPDATE public.profiles
  SET credits = v_credits,
      last_daily_credit_date = v_today,
      unlocked_achievements = v_next_ach
  WHERE id = v_uid;

  RETURN jsonb_build_object(
    'claimed', true,
    'credits', v_credits,
    'reward_amount', v_reward,
    'last_daily_credit_date', v_today,
    'unlocked_achievements', v_next_ach
  );
END;
$$;

-- ----------------------------------------------------------------------------
-- 5. RPC ซื้อช่องกิจวัตรประจำวันเพิ่ม (เริ่มที่ 55 เครดิต +5 ต่อช่องที่ซื้อแล้ว สูงสุด 150)
--    สำหรับบัญชีเดิมที่มีช่องเดิมถือว่าซื้อแล้ว K ช่อง (รวมโควต้า 10+K) จะคำนวณราคาต่อจาก K ทันที
--    (เช่น มีช่องเดิม 10 ช่อง -> โควต้ารวม 20 ช่อง -> ช่องถัดไปราคา 55 + (10 * 5) = 105 เครดิต)
-- ----------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.shop_buy_daily_habit_slot();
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
  v_habit_count integer;
  v_effective_slots integer;
  v_purchased_slots integer;
  v_price integer;
  v_next_slots integer;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'NOT_AUTHENTICATED';
  END IF;

  SELECT COALESCE(credits, 0), COALESCE(daily_habit_slots, 10)
  INTO v_credits, v_saved_slots
  FROM public.profiles
  WHERE id = v_uid
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'PROFILE_NOT_FOUND';
  END IF;

  SELECT count(*)::int INTO v_habit_count
  FROM public.daily_habits
  WHERE user_id = v_uid;

  v_effective_slots := GREATEST(10, v_saved_slots, COALESCE(v_habit_count, 0));
  v_purchased_slots := GREATEST(0, v_effective_slots - 10);
  v_price := LEAST(150, 55 + v_purchased_slots * 5);

  IF v_credits < v_price THEN
    RAISE EXCEPTION 'INSUFFICIENT_CREDITS';
  END IF;

  v_credits := v_credits - v_price;
  v_next_slots := v_effective_slots + 1;

  UPDATE public.profiles
  SET credits = v_credits,
      daily_habit_slots = v_next_slots
  WHERE id = v_uid;

  RETURN jsonb_build_object(
    'credits', v_credits,
    'daily_habit_slots', v_next_slots,
    'purchased_slots', v_purchased_slots + 1,
    'price_paid', v_price
  );
END;
$$;

-- ----------------------------------------------------------------------------
-- 6. RPC แลกอัญมณี (120 เครดิต + 2 เพชร = 1 อัญมณี, สูงสุด 5 ครั้ง/วัน)
-- ----------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.shop_exchange_for_emeralds(integer, date);
CREATE OR REPLACE FUNCTION public.shop_exchange_for_emeralds(
  p_emerald_count integer,
  p_local_date date DEFAULT current_date
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_today date := COALESCE(p_local_date, current_date);
  v_credits integer;
  v_gems integer;
  v_emeralds integer;
  v_ex_date date;
  v_ex_count integer;
  v_credit_cost integer;
  v_gem_cost integer;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'NOT_AUTHENTICATED';
  END IF;

  IF p_emerald_count IS NULL OR p_emerald_count < 1 OR p_emerald_count > 5 THEN
    RAISE EXCEPTION 'INVALID_EMERALD_COUNT';
  END IF;

  SELECT
    COALESCE(credits, 0),
    COALESCE(gems, 0),
    COALESCE(emeralds, 0),
    emerald_exchange_date,
    COALESCE(emerald_exchange_count, 0)
  INTO v_credits, v_gems, v_emeralds, v_ex_date, v_ex_count
  FROM public.profiles
  WHERE id = v_uid
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'PROFILE_NOT_FOUND';
  END IF;

  IF v_ex_date IS NULL OR v_ex_date <> v_today THEN
    v_ex_count := 0;
  END IF;

  IF v_ex_count + p_emerald_count > 5 THEN
    RAISE EXCEPTION 'DAILY_EMERALD_LIMIT_REACHED';
  END IF;

  v_credit_cost := p_emerald_count * 120;
  v_gem_cost := p_emerald_count * 2;

  IF v_credits < v_credit_cost THEN
    RAISE EXCEPTION 'INSUFFICIENT_CREDITS';
  END IF;

  IF v_gems < v_gem_cost THEN
    RAISE EXCEPTION 'INSUFFICIENT_GEMS';
  END IF;

  v_credits := v_credits - v_credit_cost;
  v_gems := v_gems - v_gem_cost;
  v_emeralds := v_emeralds + p_emerald_count;
  v_ex_count := v_ex_count + p_emerald_count;

  UPDATE public.profiles
  SET credits = v_credits,
      gems = v_gems,
      emeralds = v_emeralds,
      emerald_exchange_date = v_today,
      emerald_exchange_count = v_ex_count
  WHERE id = v_uid;

  RETURN jsonb_build_object(
    'credits', v_credits,
    'gems', v_gems,
    'emeralds', v_emeralds,
    'emerald_exchange_date', v_today,
    'emerald_exchange_count', v_ex_count
  );
END;
$$;

-- ----------------------------------------------------------------------------
-- 7. RPC ปลดล็อกโหมดเกม Grammar ถาวร (5 โหมด)
--    conversation: ฟรี | grammar: 5💎+3❇️ | vocabulary: 8💎+4❇️
--    spot_error: 10💎+5❇️ | reading_passage: 15💎+8❇️
-- ----------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.unlock_grammar_mode(text);
CREATE OR REPLACE FUNCTION public.unlock_grammar_mode(p_mode text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_mode text := lower(btrim(COALESCE(p_mode, '')));
  v_gem_cost integer;
  v_emerald_cost integer;
  v_gems integer;
  v_emeralds integer;
  v_unlocked text[];
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'NOT_AUTHENTICATED';
  END IF;

  IF v_mode = 'conversation' THEN
    v_gem_cost := 0;
    v_emerald_cost := 0;
  ELSIF v_mode = 'grammar' THEN
    v_gem_cost := 5;
    v_emerald_cost := 3;
  ELSIF v_mode = 'vocabulary' THEN
    v_gem_cost := 8;
    v_emerald_cost := 4;
  ELSIF v_mode = 'spot_error' THEN
    v_gem_cost := 10;
    v_emerald_cost := 5;
  ELSIF v_mode = 'reading_passage' THEN
    v_gem_cost := 15;
    v_emerald_cost := 8;
  ELSE
    RAISE EXCEPTION 'INVALID_GRAMMAR_MODE';
  END IF;

  SELECT
    COALESCE(gems, 0),
    COALESCE(emeralds, 0),
    COALESCE(unlocked_grammar_modes, ARRAY['conversation']::text[])
  INTO v_gems, v_emeralds, v_unlocked
  FROM public.profiles
  WHERE id = v_uid
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'PROFILE_NOT_FOUND';
  END IF;

  -- หากปลดล็อกแล้ว ไม่หักซ้ำ
  IF v_mode = ANY(v_unlocked) THEN
    RETURN jsonb_build_object(
      'already_unlocked', true,
      'gems', v_gems,
      'emeralds', v_emeralds,
      'unlocked_grammar_modes', v_unlocked
    );
  END IF;

  IF v_gems < v_gem_cost THEN
    RAISE EXCEPTION 'INSUFFICIENT_GEMS';
  END IF;

  IF v_emeralds < v_emerald_cost THEN
    RAISE EXCEPTION 'INSUFFICIENT_EMERALDS';
  END IF;

  v_gems := v_gems - v_gem_cost;
  v_emeralds := v_emeralds - v_emerald_cost;
  v_unlocked := ARRAY(SELECT DISTINCT elem FROM unnest(v_unlocked || ARRAY['conversation', v_mode]) AS elem);

  UPDATE public.profiles
  SET gems = v_gems,
      emeralds = v_emeralds,
      unlocked_grammar_modes = v_unlocked
  WHERE id = v_uid;

  RETURN jsonb_build_object(
    'already_unlocked', false,
    'gems', v_gems,
    'emeralds', v_emeralds,
    'unlocked_grammar_modes', v_unlocked
  );
END;
$$;

-- ----------------------------------------------------------------------------
-- 8. ตารางและ RPC ระบบเควสรายวัน (รับ 1 ❇️) & เควสประจำสัปดาห์ (รับ 10 ❇️)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.user_quest_progress (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  period_type text NOT NULL CHECK (period_type IN ('daily', 'weekly')),
  period_key text NOT NULL,
  xo_plays integer NOT NULL DEFAULT 0 CHECK (xo_plays >= 0),
  science_plays integer NOT NULL DEFAULT 0 CHECK (science_plays >= 0),
  science_qualified_wins integer NOT NULL DEFAULT 0 CHECK (science_qualified_wins >= 0),
  chat_messages integer NOT NULL DEFAULT 0 CHECK (chat_messages >= 0),
  habit_gt60_days text[] NOT NULL DEFAULT ARRAY[]::text[],
  reward_claimed boolean NOT NULL DEFAULT false,
  claimed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT user_quest_progress_unique_period UNIQUE (user_id, period_type, period_key)
);

CREATE INDEX IF NOT EXISTS idx_user_quest_progress_lookup
  ON public.user_quest_progress (user_id, period_type, period_key);

ALTER TABLE public.user_quest_progress ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "quest_progress_select_own" ON public.user_quest_progress;
CREATE POLICY "quest_progress_select_own"
  ON public.user_quest_progress
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "quest_progress_insert_own" ON public.user_quest_progress;
CREATE POLICY "quest_progress_insert_own"
  ON public.user_quest_progress
  FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "quest_progress_update_own" ON public.user_quest_progress;
CREATE POLICY "quest_progress_update_own"
  ON public.user_quest_progress
  FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

GRANT SELECT, INSERT, UPDATE ON public.user_quest_progress TO authenticated;

-- บันทึกความคืบหน้าเควสแบบ Atomic (อัปเดตทั้ง Daily และ Weekly ในครั้งเดียว)
DROP FUNCTION IF EXISTS public.record_quest_event(text, text, text, integer);
CREATE OR REPLACE FUNCTION public.record_quest_event(
  p_event_type text,
  p_daily_key text,
  p_weekly_key text,
  p_amount integer DEFAULT 1
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_amt integer := GREATEST(1, LEAST(5, COALESCE(p_amount, 1)));
  v_daily public.user_quest_progress;
  v_weekly public.user_quest_progress;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'NOT_AUTHENTICATED';
  END IF;

  IF p_event_type NOT IN ('xo_play', 'science_play', 'science_qualified_win', 'chat_message') THEN
    RAISE EXCEPTION 'INVALID_QUEST_EVENT';
  END IF;

  -- Upsert Daily row
  INSERT INTO public.user_quest_progress (
    user_id, period_type, period_key,
    xo_plays, science_plays, science_qualified_wins, chat_messages
  )
  VALUES (
    v_uid, 'daily', p_daily_key,
    CASE WHEN p_event_type = 'xo_play' THEN v_amt ELSE 0 END,
    CASE WHEN p_event_type = 'science_play' THEN v_amt ELSE 0 END,
    CASE WHEN p_event_type = 'science_qualified_win' THEN v_amt ELSE 0 END,
    CASE WHEN p_event_type = 'chat_message' THEN v_amt ELSE 0 END
  )
  ON CONFLICT (user_id, period_type, period_key) DO UPDATE
  SET xo_plays = public.user_quest_progress.xo_plays + CASE WHEN p_event_type = 'xo_play' THEN v_amt ELSE 0 END,
      science_plays = public.user_quest_progress.science_plays + CASE WHEN p_event_type = 'science_play' THEN v_amt ELSE 0 END,
      science_qualified_wins = public.user_quest_progress.science_qualified_wins + CASE WHEN p_event_type = 'science_qualified_win' THEN v_amt ELSE 0 END,
      chat_messages = public.user_quest_progress.chat_messages + CASE WHEN p_event_type = 'chat_message' THEN v_amt ELSE 0 END,
      updated_at = timezone('utc', now())
  RETURNING * INTO v_daily;

  -- Upsert Weekly row
  INSERT INTO public.user_quest_progress (
    user_id, period_type, period_key,
    xo_plays, science_plays, science_qualified_wins, chat_messages
  )
  VALUES (
    v_uid, 'weekly', p_weekly_key,
    CASE WHEN p_event_type = 'xo_play' THEN v_amt ELSE 0 END,
    CASE WHEN p_event_type = 'science_play' THEN v_amt ELSE 0 END,
    CASE WHEN p_event_type = 'science_qualified_win' THEN v_amt ELSE 0 END,
    CASE WHEN p_event_type = 'chat_message' THEN v_amt ELSE 0 END
  )
  ON CONFLICT (user_id, period_type, period_key) DO UPDATE
  SET xo_plays = public.user_quest_progress.xo_plays + CASE WHEN p_event_type = 'xo_play' THEN v_amt ELSE 0 END,
      science_plays = public.user_quest_progress.science_plays + CASE WHEN p_event_type = 'science_play' THEN v_amt ELSE 0 END,
      science_qualified_wins = public.user_quest_progress.science_qualified_wins + CASE WHEN p_event_type = 'science_qualified_win' THEN v_amt ELSE 0 END,
      chat_messages = public.user_quest_progress.chat_messages + CASE WHEN p_event_type = 'chat_message' THEN v_amt ELSE 0 END,
      updated_at = timezone('utc', now())
  RETURNING * INTO v_weekly;

  RETURN jsonb_build_object(
    'daily', to_jsonb(v_daily),
    'weekly', to_jsonb(v_weekly)
  );
END;
$$;

-- ซิงค์วันที่ทำกิจวัตรประจำวันได้ > 60% สำหรับ Daily & Weekly Quests
DROP FUNCTION IF EXISTS public.sync_quest_habit_status(text, text, text[]);
CREATE OR REPLACE FUNCTION public.sync_quest_habit_status(
  p_daily_key text,
  p_weekly_key text,
  p_week_gt60_dates text[]
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_clean_week_dates text[];
  v_daily_dates text[];
  v_daily public.user_quest_progress;
  v_weekly public.user_quest_progress;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'NOT_AUTHENTICATED';
  END IF;

  v_clean_week_dates := ARRAY(
    SELECT DISTINCT d FROM unnest(COALESCE(p_week_gt60_dates, ARRAY[]::text[])) AS d
    WHERE length(btrim(d)) = 10
    ORDER BY d
  );

  v_daily_dates := CASE
    WHEN p_daily_key = ANY(v_clean_week_dates) THEN ARRAY[p_daily_key]::text[]
    ELSE ARRAY[]::text[]
  END;

  INSERT INTO public.user_quest_progress (user_id, period_type, period_key, habit_gt60_days)
  VALUES (v_uid, 'daily', p_daily_key, v_daily_dates)
  ON CONFLICT (user_id, period_type, period_key) DO UPDATE
  SET habit_gt60_days = v_daily_dates,
      updated_at = timezone('utc', now())
  RETURNING * INTO v_daily;

  INSERT INTO public.user_quest_progress (user_id, period_type, period_key, habit_gt60_days)
  VALUES (v_uid, 'weekly', p_weekly_key, v_clean_week_dates)
  ON CONFLICT (user_id, period_type, period_key) DO UPDATE
  SET habit_gt60_days = v_clean_week_dates,
      updated_at = timezone('utc', now())
  RETURNING * INTO v_weekly;

  RETURN jsonb_build_object(
    'daily', to_jsonb(v_daily),
    'weekly', to_jsonb(v_weekly)
  );
END;
$$;

-- กดรับรางวัลเควสรายวัน (+1 ❇️) และเควสประจำสัปดาห์ (+10 ❇️) หลังตรวจครบทั้ง 4 ข้อฝั่งเซิร์ฟเวอร์
DROP FUNCTION IF EXISTS public.claim_quest_reward(text, text);
CREATE OR REPLACE FUNCTION public.claim_quest_reward(
  p_period_type text,
  p_period_key text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_row public.user_quest_progress;
  v_reward integer;
  v_habit_days integer;
  v_emeralds integer;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'NOT_AUTHENTICATED';
  END IF;

  IF p_period_type NOT IN ('daily', 'weekly') THEN
    RAISE EXCEPTION 'INVALID_QUEST_PERIOD';
  END IF;

  SELECT * INTO v_row
  FROM public.user_quest_progress
  WHERE user_id = v_uid
    AND period_type = p_period_type
    AND period_key = p_period_key
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'QUEST_NOT_COMPLETED';
  END IF;

  IF v_row.reward_claimed THEN
    RAISE EXCEPTION 'QUEST_ALREADY_CLAIMED';
  END IF;

  v_habit_days := COALESCE(array_length(v_row.habit_gt60_days, 1), 0);

  IF p_period_type = 'daily' THEN
    IF v_row.xo_plays < 10
       OR v_row.science_plays < 5
       OR v_habit_days < 1
       OR v_row.chat_messages < 5
    THEN
      RAISE EXCEPTION 'QUEST_NOT_COMPLETED';
    END IF;
    v_reward := 1;
  ELSE
    IF v_row.xo_plays < 50
       OR v_row.science_qualified_wins < 20
       OR v_habit_days < 7
       OR v_row.chat_messages < 20
    THEN
      RAISE EXCEPTION 'QUEST_NOT_COMPLETED';
    END IF;
    v_reward := 10;
  END IF;

  UPDATE public.user_quest_progress
  SET reward_claimed = true,
      claimed_at = timezone('utc', now()),
      updated_at = timezone('utc', now())
  WHERE id = v_row.id
  RETURNING * INTO v_row;

  UPDATE public.profiles
  SET emeralds = COALESCE(emeralds, 0) + v_reward
  WHERE id = v_uid
  RETURNING emeralds INTO v_emeralds;

  RETURN jsonb_build_object(
    'reward_emeralds', v_reward,
    'emeralds', v_emeralds,
    'quest', to_jsonb(v_row)
  );
END;
$$;

-- ----------------------------------------------------------------------------
-- 9. อัปเกรด RPC ระบบ Redeem Code & Admin Panel ให้รองรับ "อัญมณี (Emeralds)"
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
  v_emeralds integer;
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
    COALESCE(emeralds, 0),
    GREATEST(COALESCE(login_streak, 1), COALESCE(streak_count, 1)),
    COALESCE(unlocked_achievements, ARRAY[]::text[])
  INTO v_credits, v_gems, v_emeralds, v_streak, v_existing_ach
  FROM public.profiles
  WHERE id = v_uid
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'PROFILE_NOT_FOUND';
  END IF;

  v_credits := v_credits + COALESCE(v_code_row.reward_credits, 0);
  v_gems := v_gems + COALESCE(v_code_row.reward_gems, 0);
  v_emeralds := v_emeralds + COALESCE(v_code_row.reward_emeralds, 0);
  v_next_ach := public.compute_unlocked_achievements(v_existing_ach, v_credits, v_streak);

  INSERT INTO public.redeem_history (
    code_id, user_id, code, reward_credits, reward_gems, reward_emeralds
  )
  VALUES (
    v_code_row.id,
    v_uid,
    v_code_row.code,
    COALESCE(v_code_row.reward_credits, 0),
    COALESCE(v_code_row.reward_gems, 0),
    COALESCE(v_code_row.reward_emeralds, 0)
  );

  UPDATE public.redeem_codes
  SET used_count = used_count + 1
  WHERE id = v_code_row.id;

  UPDATE public.profiles
  SET credits = v_credits,
      gems = v_gems,
      emeralds = v_emeralds,
      unlocked_achievements = v_next_ach
  WHERE id = v_uid;

  RETURN jsonb_build_object(
    'code', v_code_row.code,
    'reward_credits', COALESCE(v_code_row.reward_credits, 0),
    'reward_gems', COALESCE(v_code_row.reward_gems, 0),
    'reward_emeralds', COALESCE(v_code_row.reward_emeralds, 0),
    'credits', v_credits,
    'gems', v_gems,
    'emeralds', v_emeralds,
    'unlocked_achievements', v_next_ach
  );
END;
$$;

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
  emeralds integer,
  membership_tier text,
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
    COALESCE(p.emeralds, 0) AS emeralds,
    public.resolve_active_membership_tier(p.membership_tier, p.membership_expires_at)::text AS membership_tier,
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

DROP FUNCTION IF EXISTS public.admin_adjust_user_currency(uuid, integer, integer);
DROP FUNCTION IF EXISTS public.admin_adjust_user_currency(uuid, integer, integer, integer);
CREATE OR REPLACE FUNCTION public.admin_adjust_user_currency(
  p_target_user_id uuid,
  p_credits_delta integer DEFAULT 0,
  p_gems_delta integer DEFAULT 0,
  p_emeralds_delta integer DEFAULT 0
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
  v_emeralds integer;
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
    COALESCE(emeralds, 0),
    GREATEST(COALESCE(login_streak, 1), COALESCE(streak_count, 1)),
    COALESCE(unlocked_achievements, ARRAY[]::text[])
  INTO v_credits, v_gems, v_emeralds, v_streak, v_existing_ach
  FROM public.profiles
  WHERE id = p_target_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'PROFILE_NOT_FOUND';
  END IF;

  v_credits := GREATEST(0, v_credits + COALESCE(p_credits_delta, 0));
  v_gems := GREATEST(0, v_gems + COALESCE(p_gems_delta, 0));
  v_emeralds := GREATEST(0, v_emeralds + COALESCE(p_emeralds_delta, 0));
  v_next_ach := public.compute_unlocked_achievements(v_existing_ach, v_credits, v_streak);

  UPDATE public.profiles
  SET credits = v_credits,
      gems = v_gems,
      emeralds = v_emeralds,
      unlocked_achievements = v_next_ach
  WHERE id = p_target_user_id;

  RETURN jsonb_build_object(
    'id', p_target_user_id,
    'credits', v_credits,
    'gems', v_gems,
    'emeralds', v_emeralds,
    'unlocked_achievements', v_next_ach
  );
END;
$$;

DROP FUNCTION IF EXISTS public.admin_create_redeem_code(text, integer, integer, integer, timestamptz);
DROP FUNCTION IF EXISTS public.admin_create_redeem_code(text, integer, integer, integer, integer, timestamptz);
CREATE OR REPLACE FUNCTION public.admin_create_redeem_code(
  p_code text,
  p_reward_credits integer DEFAULT 0,
  p_reward_gems integer DEFAULT 0,
  p_reward_emeralds integer DEFAULT 0,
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

  IF COALESCE(p_reward_credits, 0) < 0
     OR COALESCE(p_reward_gems, 0) < 0
     OR COALESCE(p_reward_emeralds, 0) < 0
  THEN
    RAISE EXCEPTION 'INVALID_REWARD_AMOUNT';
  END IF;

  IF COALESCE(p_reward_credits, 0) = 0
     AND COALESCE(p_reward_gems, 0) = 0
     AND COALESCE(p_reward_emeralds, 0) = 0
  THEN
    RAISE EXCEPTION 'REWARD_MUST_BE_POSITIVE';
  END IF;

  IF COALESCE(p_max_uses, 0) < 1 THEN
    RAISE EXCEPTION 'INVALID_MAX_USES';
  END IF;

  INSERT INTO public.redeem_codes (
    code,
    reward_credits,
    reward_gems,
    reward_emeralds,
    max_uses,
    used_count,
    expires_at,
    created_by
  )
  VALUES (
    v_clean_code,
    COALESCE(p_reward_credits, 0),
    COALESCE(p_reward_gems, 0),
    COALESCE(p_reward_emeralds, 0),
    p_max_uses,
    0,
    p_expires_at,
    v_uid
  )
  RETURNING * INTO v_created;

  RETURN v_created;
END;
$$;

-- ----------------------------------------------------------------------------
-- 10. อัปเกรดการตรวจเวลาหมดเวลาฝั่งเซิร์ฟเวอร์ในเกม XO & Science Battle
--     ให้เคารพสิทธิ์ Study Plus (+15% เช่น 11.5 วิ / 23 วิ / 34.5 วิ)
--     และ Study Pro (+30% เช่น 13 วิ / 26 วิ / 39 วิ) เฉพาะฝั่งผู้เล่นที่เป็นสมาชิก!
-- ----------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.xo_claim_timeout(uuid);
CREATE OR REPLACE FUNCTION public.xo_claim_timeout(p_game_id uuid)
RETURNS public.xo_games
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_game public.xo_games;
  v_active_player_id uuid;
  v_winner_id uuid;
  v_winner_symbol text;
  v_tier text;
  v_expires timestamptz;
  v_active_tier text;
  v_effective_timeout_sec numeric;
  v_updated public.xo_games;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'NOT_AUTHENTICATED';
  END IF;

  SELECT * INTO v_game
  FROM public.xo_games
  WHERE id = p_game_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'GAME_NOT_FOUND';
  END IF;

  IF v_game.status <> 'playing' THEN
    RETURN v_game;
  END IF;

  IF v_uid <> v_game.player_x_id AND v_uid <> v_game.player_o_id THEN
    RAISE EXCEPTION 'NOT_A_PLAYER';
  END IF;

  IF v_game.current_turn = 'X' THEN
    v_active_player_id := v_game.player_x_id;
    v_winner_id := v_game.player_o_id;
    v_winner_symbol := 'O';
  ELSE
    v_active_player_id := v_game.player_o_id;
    v_winner_id := v_game.player_x_id;
    v_winner_symbol := 'X';
  END IF;

  SELECT COALESCE(membership_tier, 'free'), membership_expires_at
  INTO v_tier, v_expires
  FROM public.profiles
  WHERE id = v_active_player_id;

  v_active_tier := public.resolve_active_membership_tier(v_tier, v_expires);
  v_effective_timeout_sec :=
    COALESCE(v_game.turn_timeout_seconds, 10)::numeric *
    public.get_membership_time_multiplier(v_active_tier);

  -- ยังไม่หมดเวลาตามสิทธิ์ของผู้เล่นที่กำลังเดินหมากอยู่ (รองรับทศนิยม เช่น 11.5 วินาที)
  IF v_game.turn_started_at IS NULL
     OR EXTRACT(EPOCH FROM (now() - v_game.turn_started_at)) < v_effective_timeout_sec
  THEN
    RETURN v_game;
  END IF;

  IF NOT v_game.settled AND v_game.credits_deducted AND v_winner_id IS NOT NULL THEN
    UPDATE public.profiles
    SET credits = credits + v_game.payout
    WHERE id = v_winner_id;
  END IF;

  UPDATE public.xo_games
  SET status = 'finished',
      winner_id = v_winner_id,
      winner_symbol = v_winner_symbol,
      end_reason = 'timeout',
      settled = true,
      finished_at = now()
  WHERE id = p_game_id
  RETURNING * INTO v_updated;

  RETURN v_updated;
END;
$$;

DROP FUNCTION IF EXISTS public.science_advance_question(uuid, integer);
CREATE OR REPLACE FUNCTION public.science_advance_question(
  p_game_id uuid,
  p_q_index integer
)
RETURNS public.science_games
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_game public.science_games;
  v_a_answered boolean;
  v_b_answered boolean;
  v_a_tier text;
  v_b_tier text;
  v_a_timeout_sec numeric;
  v_b_timeout_sec numeric;
  v_elapsed_sec numeric;
  v_a_done_or_expired boolean;
  v_b_done_or_expired boolean;
  v_a_answers jsonb;
  v_b_answers jsonb;
  v_a_total_ms integer;
  v_b_total_ms integer;
  v_total_q integer;
  v_winner_id uuid;
  v_end_reason text;
  v_p1_mult integer;
  v_p2_mult integer;
  v_winner_mult integer;
  v_updated public.science_games;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'NOT_AUTHENTICATED';
  END IF;

  SELECT * INTO v_game
  FROM public.science_games
  WHERE id = p_game_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'GAME_NOT_FOUND';
  END IF;

  IF v_uid <> v_game.player_a_id AND v_uid <> v_game.player_b_id THEN
    RAISE EXCEPTION 'NOT_A_PLAYER';
  END IF;

  IF v_game.status <> 'playing' OR v_game.current_question_index <> p_q_index THEN
    RETURN v_game;
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM jsonb_array_elements(v_game.player_a_answers) AS e
    WHERE (e->>'q_index')::int = p_q_index
  ) INTO v_a_answered;

  SELECT EXISTS (
    SELECT 1 FROM jsonb_array_elements(v_game.player_b_answers) AS e
    WHERE (e->>'q_index')::int = p_q_index
  ) INTO v_b_answered;

  SELECT public.resolve_active_membership_tier(membership_tier, membership_expires_at)
  INTO v_a_tier
  FROM public.profiles
  WHERE id = v_game.player_a_id;

  SELECT public.resolve_active_membership_tier(membership_tier, membership_expires_at)
  INTO v_b_tier
  FROM public.profiles
  WHERE id = v_game.player_b_id;

  v_a_timeout_sec :=
    COALESCE(v_game.question_timeout_seconds, 10)::numeric *
    public.get_membership_time_multiplier(COALESCE(v_a_tier, 'free'));
  v_b_timeout_sec :=
    COALESCE(v_game.question_timeout_seconds, 10)::numeric *
    public.get_membership_time_multiplier(COALESCE(v_b_tier, 'free'));

  v_elapsed_sec := CASE
    WHEN v_game.question_started_at IS NULL THEN 0
    ELSE EXTRACT(EPOCH FROM (now() - v_game.question_started_at))
  END;

  v_a_done_or_expired := v_a_answered OR (v_elapsed_sec >= v_a_timeout_sec);
  v_b_done_or_expired := v_b_answered OR (v_elapsed_sec >= v_b_timeout_sec);

  IF NOT (v_a_done_or_expired AND v_b_done_or_expired) THEN
    RETURN v_game;
  END IF;

  v_a_answers := v_game.player_a_answers;
  v_b_answers := v_game.player_b_answers;
  v_a_total_ms := v_game.player_a_total_ms;
  v_b_total_ms := v_game.player_b_total_ms;

  IF NOT v_a_answered THEN
    v_a_answers := v_a_answers || jsonb_build_array(
      jsonb_build_object(
        'q_index', p_q_index,
        'choice_index', -1,
        'is_correct', false,
        'elapsed_ms', round(v_a_timeout_sec * 1000)::int
      )
    );
    v_a_total_ms := v_a_total_ms + round(v_a_timeout_sec * 1000)::int;
  END IF;

  IF NOT v_b_answered THEN
    v_b_answers := v_b_answers || jsonb_build_array(
      jsonb_build_object(
        'q_index', p_q_index,
        'choice_index', -1,
        'is_correct', false,
        'elapsed_ms', round(v_b_timeout_sec * 1000)::int
      )
    );
    v_b_total_ms := v_b_total_ms + round(v_b_timeout_sec * 1000)::int;
  END IF;

  v_total_q := COALESCE(array_length(v_game.question_ids, 1), 10);

  IF p_q_index + 1 < v_total_q THEN
    UPDATE public.science_games
    SET player_a_answers = v_a_answers,
        player_b_answers = v_b_answers,
        player_a_total_ms = v_a_total_ms,
        player_b_total_ms = v_b_total_ms,
        current_question_index = p_q_index + 1,
        question_started_at = now(),
        round_completed_at = NULL
    WHERE id = p_game_id
    RETURNING * INTO v_updated;

    RETURN v_updated;
  END IF;

  IF v_game.player_a_score > v_game.player_b_score THEN
    v_winner_id := v_game.player_a_id;
    v_end_reason := 'win';
  ELSIF v_game.player_b_score > v_game.player_a_score THEN
    v_winner_id := v_game.player_b_id;
    v_end_reason := 'win';
  ELSIF v_a_total_ms < v_b_total_ms THEN
    v_winner_id := v_game.player_a_id;
    v_end_reason := 'win';
  ELSIF v_b_total_ms < v_a_total_ms THEN
    v_winner_id := v_game.player_b_id;
    v_end_reason := 'win';
  ELSE
    v_winner_id := NULL;
    v_end_reason := 'draw';
  END IF;

  v_p1_mult := COALESCE(v_game.player1_multiplier, 1);
  v_p2_mult := COALESCE(v_game.player2_multiplier, 1);

  IF NOT v_game.settled AND v_game.credits_deducted THEN
    IF v_end_reason = 'win' AND v_winner_id IS NOT NULL THEN
      v_winner_mult := CASE
        WHEN v_winner_id = v_game.player_a_id THEN v_p1_mult
        ELSE v_p2_mult
      END;
      UPDATE public.profiles
      SET credits = credits + (v_game.payout * v_winner_mult)
      WHERE id = v_winner_id;
    ELSIF v_end_reason = 'draw' THEN
      PERFORM id FROM public.profiles
      WHERE id IN (v_game.player_a_id, v_game.player_b_id)
      ORDER BY id
      FOR UPDATE;

      UPDATE public.profiles
      SET credits = credits + (v_game.stake * v_p1_mult)
      WHERE id = v_game.player_a_id;

      UPDATE public.profiles
      SET credits = credits + (v_game.stake * v_p2_mult)
      WHERE id = v_game.player_b_id;
    END IF;
  END IF;

  UPDATE public.science_games
  SET player_a_answers = v_a_answers,
      player_b_answers = v_b_answers,
      player_a_total_ms = v_a_total_ms,
      player_b_total_ms = v_b_total_ms,
      status = 'finished',
      winner_id = v_winner_id,
      end_reason = v_end_reason,
      settled = true,
      finished_at = now()
  WHERE id = p_game_id
  RETURNING * INTO v_updated;

  RETURN v_updated;
END;
$$;

-- ----------------------------------------------------------------------------
-- 11. สิทธิ์ GRANT EXECUTE ครบทุกฟังก์ชันใหม่และที่อัปเดต
-- ----------------------------------------------------------------------------
GRANT SELECT, INSERT, UPDATE ON public.profiles TO authenticated;
GRANT EXECUTE ON FUNCTION public.resolve_active_membership_tier(text, timestamptz) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_membership_time_multiplier(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.process_membership_renewal() TO authenticated;
GRANT EXECUTE ON FUNCTION public.subscribe_membership(text, text, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.cancel_membership_auto_renew() TO authenticated;
GRANT EXECUTE ON FUNCTION public.claim_daily_free_credits(date) TO authenticated;
GRANT EXECUTE ON FUNCTION public.shop_buy_daily_habit_slot() TO authenticated;
GRANT EXECUTE ON FUNCTION public.shop_exchange_for_emeralds(integer, date) TO authenticated;
GRANT EXECUTE ON FUNCTION public.unlock_grammar_mode(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.record_quest_event(text, text, text, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.sync_quest_habit_status(text, text, text[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.claim_quest_reward(text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.redeem_promo_code(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_search_users(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_adjust_user_currency(uuid, integer, integer, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_create_redeem_code(text, integer, integer, integer, integer, timestamptz) TO authenticated;
GRANT EXECUTE ON FUNCTION public.xo_claim_timeout(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.science_advance_question(uuid, integer) TO authenticated;

-- รีโหลด Schema Cache ของ PostgREST ทันทีหลังรัน SQL
NOTIFY pgrst, 'reload schema';
