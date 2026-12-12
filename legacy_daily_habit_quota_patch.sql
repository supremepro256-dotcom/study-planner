-- ============================================================================
-- Study Planner — Patch SQL: Legacy Daily Routine Quota Separation
--   * แยกโควต้ากิจวัตรเริ่มต้นฟรี 10 ช่อง ออกจากกิจวัตรเดิมของบัญชีเก่า
--   * บัญชีเดิมที่มีกิจวัตรอยู่แล้ว K รายการ -> ถือว่า K ช่องนั้นเป็นช่องที่ซื้อปลดล็อกแล้ว
--     และบวกโควต้ากิจวัตรเริ่มต้นฟรีให้อีก 10 ช่อง (เช่น เคยมี 10 อัน -> รวม 20 ช่องทันที)
--   * การคิดราคาซื้อช่องถัดไป: 55 + (จำนวนช่องที่ถือว่าซื้อไปแล้ว * 5) สูงสุด 150 เครดิต
--     (เช่น มีช่องเดิมที่ถือว่าซื้อแล้ว 10 ช่อง -> ช่องถัดไปเริ่มที่ 55 + (10 * 5) = 105 เครดิต)
--
-- 100% IDEMPOTENT & NON-DESTRUCTIVE:
--   * ไม่ลบ (NO DELETE / NO TRUNCATE) และไม่แตะต้องตาราง public.science_questions เด็ดขาด
--   * รันซ้ำได้อย่างปลอดภัย (ไม่บวก +10 ซ้ำเมื่อรันรอบที่ 2)
-- ============================================================================

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS daily_habit_slots integer NOT NULL DEFAULT 10,
  ADD COLUMN IF NOT EXISTS legacy_purchased_habit_slots integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS legacy_habit_quota_migrated boolean NOT NULL DEFAULT false;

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
    WHERE conname = 'profiles_legacy_purchased_habit_slots_non_negative'
      AND conrelid = 'public.profiles'::regclass
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_legacy_purchased_habit_slots_non_negative
      CHECK (legacy_purchased_habit_slots >= 0);
  END IF;
END $$;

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

-- บัญชีใหม่ที่สมัครหลังจากรัน Patch นี้จะเริ่มที่ 10 ช่องฟรี (ช่องที่ 11 = 55 เครดิต)
ALTER TABLE public.profiles
  ALTER COLUMN legacy_habit_quota_migrated SET DEFAULT true;

-- อัปเดต RPC ซื้อช่องกิจวัตรประจำวันเพิ่มให้คำนวณราคาต่อจากจำนวนช่องที่ถือว่าซื้อไปแล้ว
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

GRANT EXECUTE ON FUNCTION public.shop_buy_daily_habit_slot() TO authenticated;

NOTIFY pgrst, 'reload schema';
