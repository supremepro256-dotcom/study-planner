-- ============================================================================
-- Study Planner — Mini Game AI Bot Credits & Permanent Achievements SQL
-- 100% Idempotent & Non-Destructive:
--   * ไม่ลบ (NO DELETE / NO TRUNCATE) และไม่เพิ่มข้อสอบตัวอย่างใน public.science_questions
--   * รักษาคลังข้อสอบเดิมทั้งหมดของคุณใน Supabase ครบ 100%
-- ครอบคลุม:
--   1. เพิ่มคอลัมน์ unlocked_achievements (text[]) ใน public.profiles (ADD COLUMN IF NOT EXISTS)
--   2. อัปเดตบันทึกความสำเร็จตั้งต้นให้บัญชีที่มีเครดิตถึงเกณฑ์อยู่แล้ว (100 / 300 / 500 / 1000)
--   3. สร้างฟังก์ชัน Atomic RPC:
--      - public.bot_adjust_credits(p_delta integer) สำหรับหัก/จ่าย/คืนเครดิตตอนแข่งกับ StudyBot
--        พร้อมบันทึก Achievement ใหม่แบบถาวรโดยอัตโนมัติ (ไม่หลุดแม้เครดิตจะลดลงภายหลัง)
--      - public.sync_user_achievements() สำหรับซิงค์สถานะ Achievement แบบถาวรหลังชนะคนจริงหรือรับเครดิตรายวัน
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. เพิ่มคอลัมน์ unlocked_achievements ในตาราง public.profiles
-- ----------------------------------------------------------------------------
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS unlocked_achievements text[] NOT NULL DEFAULT ARRAY[]::text[];

-- Backfill ความสำเร็จถาวรให้บัญชีที่มีเครดิตถึงเกณฑ์อยู่แล้ว (เพิ่มแบบ Union ไม่ลบของเดิม)
UPDATE public.profiles
SET unlocked_achievements = ARRAY(
  SELECT DISTINCT elem
  FROM unnest(
    COALESCE(unlocked_achievements, ARRAY[]::text[])
    || CASE WHEN COALESCE(credits, 0) >= 100  THEN ARRAY['rookie_collector']   ELSE ARRAY[]::text[] END
    || CASE WHEN COALESCE(credits, 0) >= 300  THEN ARRAY['minigame_pro']       ELSE ARRAY[]::text[] END
    || CASE WHEN COALESCE(credits, 0) >= 500  THEN ARRAY['credit_tycoon']      ELSE ARRAY[]::text[] END
    || CASE WHEN COALESCE(credits, 0) >= 1000 THEN ARRAY['grandmaster_legend'] ELSE ARRAY[]::text[] END
  ) AS elem
)
WHERE COALESCE(credits, 0) >= 100;

-- ----------------------------------------------------------------------------
-- 2. Atomic RPC สำหรับปรับเครดิตตอนแข่งกับ 🤖 StudyBot (หักค่าเข้า / จ่ายรางวัล / คืนเมื่อเสมอ)
--    และอัปเดต unlocked_achievements ถาวรทันทีเมื่อเครดิตถึงเกณฑ์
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
  v_existing_ach text[];
  v_next_ach text[];
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'NOT_AUTHENTICATED';
  END IF;

  -- ป้องกันค่าผิดปกติ (รองรับสูงสุด XO 10x: ลง -50 / ชนะ +100 และ Science ยาก 3x: ลง -45 / ชนะ +90)
  IF p_delta < -150 OR p_delta > 300 THEN
    RAISE EXCEPTION 'INVALID_CREDIT_DELTA';
  END IF;

  SELECT COALESCE(credits, 20), COALESCE(unlocked_achievements, ARRAY[]::text[])
  INTO v_current_credits, v_existing_ach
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

  -- รวม Achievement ที่ปลดล็อกแล้วแบบถาวร (ไม่ลบออกแม้เครดิตจะลดลงในภายหลัง)
  v_next_ach := ARRAY(
    SELECT DISTINCT elem
    FROM unnest(
      v_existing_ach
      || CASE WHEN v_next_credits >= 100  THEN ARRAY['rookie_collector']   ELSE ARRAY[]::text[] END
      || CASE WHEN v_next_credits >= 300  THEN ARRAY['minigame_pro']       ELSE ARRAY[]::text[] END
      || CASE WHEN v_next_credits >= 500  THEN ARRAY['credit_tycoon']      ELSE ARRAY[]::text[] END
      || CASE WHEN v_next_credits >= 1000 THEN ARRAY['grandmaster_legend'] ELSE ARRAY[]::text[] END
    ) AS elem
  );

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

-- ----------------------------------------------------------------------------
-- 3. Atomic RPC สำหรับซิงค์และบันทึก Achievement ถาวรเมื่อเครดิตถึงเกณฑ์จากการแข่งกับคนจริง/รับรายวัน
-- ----------------------------------------------------------------------------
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
  v_existing_ach text[];
  v_next_ach text[];
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'NOT_AUTHENTICATED';
  END IF;

  SELECT COALESCE(credits, 20), COALESCE(unlocked_achievements, ARRAY[]::text[])
  INTO v_credits, v_existing_ach
  FROM public.profiles
  WHERE id = v_uid
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'PROFILE_NOT_FOUND';
  END IF;

  v_next_ach := ARRAY(
    SELECT DISTINCT elem
    FROM unnest(
      v_existing_ach
      || CASE WHEN v_credits >= 100  THEN ARRAY['rookie_collector']   ELSE ARRAY[]::text[] END
      || CASE WHEN v_credits >= 300  THEN ARRAY['minigame_pro']       ELSE ARRAY[]::text[] END
      || CASE WHEN v_credits >= 500  THEN ARRAY['credit_tycoon']      ELSE ARRAY[]::text[] END
      || CASE WHEN v_credits >= 1000 THEN ARRAY['grandmaster_legend'] ELSE ARRAY[]::text[] END
    ) AS elem
  );

  IF v_next_ach IS DISTINCT FROM v_existing_ach THEN
    UPDATE public.profiles
    SET unlocked_achievements = v_next_ach
    WHERE id = v_uid;
  END IF;

  RETURN v_next_ach;
END;
$$;

GRANT EXECUTE ON FUNCTION public.bot_adjust_credits(integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.sync_user_achievements() TO authenticated;
