-- ============================================================================
-- Study Planner — Mini Game Rules, Special Mode, Dynamic Options, XO 10s & Full-Pool Fisher-Yates SQL
-- 100% Idempotent & Non-Destructive:
--   * ไม่ลบ (NO DELETE / NO TRUNCATE) และไม่เพิ่มข้อสอบตัวอย่างซ้ำลงใน public.science_questions
--   * รักษาคลังข้อสอบทั้งหมดที่คุณเพิ่มไว้ใน Supabase ครบ 100%
-- ครอบคลุม:
--   1. อัปเดตเวลาเดินเกม XO เป็น 10 วินาทีต่อตา (default + xo_find_or_create_match)
--   2. อัปเกรด CHECK Constraints ของ science_questions และ science_games ให้รองรับ:
--      - difficulty IN ('easy', 'medium', 'hard', 'special')
--      - options แบบ Dynamic (jsonb array 2–5+ ตัวเลือก เช่น ง่าย=3, ปานกลาง=4, ยาก=5, พิเศษ=ตามโจทย์)
--   3. อัปเกรด Science Battle RPCs:
--      - ง่าย (easy): ลง 5 / ชนะ 10 / เสมอคืน 5 / 10 วิ/ข้อ / 3 ตัวเลือก
--      - ปานกลาง (medium): ลง 10 / ชนะ 15 / เสมอคืน 10 / 20 วิ/ข้อ / 4 ตัวเลือก
--      - ยาก (hard): ลง 15 / ชนะ 30 / เสมอคืน 15 / 30 วิ/ข้อ / 5 ตัวเลือก
--      - โจทย์พิเศษ (special): ลง 10 / ชนะ 20 / เสมอคืน 10 / 20 วิ/ข้อ / ตัวเลือกตามโจทย์
--      - สุ่มข้อสอบด้วย Fisher-Yates Shuffle จาก ID ทั้งหมดในวิชา+ระดับ (ไม่ใส่ LIMIT 10 ก่อนสุ่ม รองรับคลัง 200+ ข้อ)
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. อัปเดตเวลาเดินหมากของเกม XO เป็น 10 วินาทีต่อตา
-- ----------------------------------------------------------------------------
ALTER TABLE public.xo_games
  ALTER COLUMN turn_timeout_seconds SET DEFAULT 10;

DROP FUNCTION IF EXISTS public.xo_find_or_create_match(integer);
CREATE OR REPLACE FUNCTION public.xo_find_or_create_match(p_multiplier integer)
RETURNS public.xo_games
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_stake integer;
  v_payout integer;
  v_my_credits integer;
  v_opp_credits integer;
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

  SELECT credits INTO v_my_credits
  FROM public.profiles
  WHERE id = v_uid;

  IF v_my_credits IS NULL OR v_my_credits < v_stake THEN
    RAISE EXCEPTION 'INSUFFICIENT_CREDITS';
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

    SELECT credits INTO v_opp_credits FROM public.profiles WHERE id = v_waiting.player_x_id;
    SELECT credits INTO v_my_credits FROM public.profiles WHERE id = v_uid;

    IF v_my_credits IS NULL OR v_my_credits < v_stake THEN
      RAISE EXCEPTION 'INSUFFICIENT_CREDITS';
    END IF;

    IF v_opp_credits IS NULL OR v_opp_credits < v_stake THEN
      UPDATE public.xo_games
      SET status = 'cancelled',
          end_reason = 'cancelled',
          finished_at = now()
      WHERE id = v_waiting.id;
      CONTINUE;
    END IF;

    UPDATE public.profiles
    SET credits = credits - v_stake
    WHERE id IN (v_waiting.player_x_id, v_uid);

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

GRANT EXECUTE ON FUNCTION public.xo_find_or_create_match(integer) TO authenticated;

-- ----------------------------------------------------------------------------
-- 2. อัปเกรด CHECK Constraints ของ science_questions และ science_games
--    (รองรับ difficulty 'special' และจำนวนตัวเลือก Dynamic โดยไม่แตะต้องข้อมูลข้อสอบเดิม)
-- ----------------------------------------------------------------------------
DO $$
DECLARE
  v_con record;
BEGIN
  FOR v_con IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.science_questions'::regclass
      AND contype = 'c'
      AND (
        pg_get_constraintdef(oid) ILIKE '%difficulty%'
        OR pg_get_constraintdef(oid) ILIKE '%options%'
        OR pg_get_constraintdef(oid) ILIKE '%correct_index%'
      )
  LOOP
    EXECUTE format('ALTER TABLE public.science_questions DROP CONSTRAINT IF EXISTS %I', v_con.conname);
  END LOOP;

  FOR v_con IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.science_games'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%difficulty%'
  LOOP
    EXECUTE format('ALTER TABLE public.science_games DROP CONSTRAINT IF EXISTS %I', v_con.conname);
  END LOOP;
END $$;

ALTER TABLE public.science_questions
  ADD CONSTRAINT science_questions_difficulty_check
  CHECK (difficulty IN ('easy', 'medium', 'hard', 'special'));

ALTER TABLE public.science_questions
  ADD CONSTRAINT science_questions_options_len_check
  CHECK (jsonb_typeof(options) = 'array' AND jsonb_array_length(options) >= 2);

ALTER TABLE public.science_questions
  ADD CONSTRAINT science_questions_correct_index_check
  CHECK (correct_index >= 0 AND correct_index < jsonb_array_length(options));

ALTER TABLE public.science_games
  ADD CONSTRAINT science_games_difficulty_check
  CHECK (difficulty IN ('easy', 'medium', 'hard', 'special'));

-- ----------------------------------------------------------------------------
-- 3. อัปเกรด Science Battle RPCs (กติกาครบทั้ง 4 โหมด + Full-Pool Fisher-Yates Shuffle)
-- ----------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.science_find_or_create_match(text, text);
CREATE OR REPLACE FUNCTION public.science_find_or_create_match(
  p_subject text,
  p_difficulty text
)
RETURNS public.science_games
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_stake integer;
  v_payout integer;
  v_timeout_sec integer;
  v_my_credits integer;
  v_opp_credits integer;
  v_waiting public.science_games;
  v_existing_active public.science_games;
  v_new_game public.science_games;
  v_all_ids uuid[];
  v_q_ids uuid[];
  v_n integer;
  v_i integer;
  v_j integer;
  v_tmp uuid;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'NOT_AUTHENTICATED';
  END IF;

  IF p_subject NOT IN ('physics', 'chemistry', 'biology') THEN
    RAISE EXCEPTION 'INVALID_SUBJECT';
  END IF;

  -- กำหนดค่าเข้าเล่น / รางวัลชนะ / เวลาต่อข้อ แยกตามโหมด
  IF p_difficulty = 'easy' THEN
    v_stake := 5;
    v_payout := 10;
    v_timeout_sec := 10;
  ELSIF p_difficulty = 'medium' THEN
    v_stake := 10;
    v_payout := 15;
    v_timeout_sec := 20;
  ELSIF p_difficulty = 'hard' THEN
    v_stake := 15;
    v_payout := 30;
    v_timeout_sec := 30;
  ELSIF p_difficulty = 'special' THEN
    v_stake := 10;
    v_payout := 20;
    v_timeout_sec := 20;
  ELSE
    RAISE EXCEPTION 'INVALID_DIFFICULTY';
  END IF;

  -- หากกำลังอยู่ในห้องที่กำลังแข่งอยู่ ให้คืนห้องนั้นทันที
  SELECT * INTO v_existing_active
  FROM public.science_games
  WHERE status = 'playing'
    AND (player_a_id = v_uid OR player_b_id = v_uid)
  ORDER BY updated_at DESC
  LIMIT 1;

  IF FOUND THEN
    RETURN v_existing_active;
  END IF;

  -- ยกเลิกห้องรอเก่าของตัวเอง (ถ้ามี)
  UPDATE public.science_games
  SET status = 'cancelled',
      end_reason = 'cancelled',
      finished_at = now()
  WHERE player_a_id = v_uid
    AND status = 'waiting';

  -- ตรวจเครดิตตัวเองก่อน
  SELECT credits INTO v_my_credits
  FROM public.profiles
  WHERE id = v_uid;

  IF v_my_credits IS NULL OR v_my_credits < v_stake THEN
    RAISE EXCEPTION 'INSUFFICIENT_CREDITS';
  END IF;

  -- ดึงรายการ ID ข้อสอบ "ทั้งหมด" ที่ตรงกับวิชา+ระดับ (ไม่ใส่ LIMIT 10 ก่อนสุ่ม รองรับคลัง 200+ ข้อ)
  SELECT array_agg(id) INTO v_all_ids
  FROM public.science_questions
  WHERE subject = p_subject
    AND difficulty = p_difficulty;

  v_n := COALESCE(array_length(v_all_ids, 1), 0);

  -- หากเลือกโหมดโจทย์พิเศษ (special) และในวิชานั้นมีไม่ถึง 10 ข้อ ให้รวมข้อสอบโหมด special ทั้งหมดทุกวิชา
  IF p_difficulty = 'special' AND v_n < 10 THEN
    SELECT array_agg(id) INTO v_all_ids
    FROM public.science_questions
    WHERE difficulty = 'special';
    v_n := COALESCE(array_length(v_all_ids, 1), 0);
  END IF;

  IF v_n < 10 THEN
    RAISE EXCEPTION 'SCIENCE_QUESTIONS_NOT_READY';
  END IF;

  -- สับเปลี่ยน ID ทั้งหมดด้วย Fisher-Yates Shuffle แล้วค่อยตัดมา 10 ข้อไม่ซ้ำกัน
  FOR v_i IN REVERSE v_n .. 2 LOOP
    v_j := 1 + floor(random() * v_i)::int;
    v_tmp := v_all_ids[v_i];
    v_all_ids[v_i] := v_all_ids[v_j];
    v_all_ids[v_j] := v_tmp;
  END LOOP;

  v_q_ids := v_all_ids[1:10];

  -- ค้นหาห้องรอที่เลือกวิชาและระดับความยากเดียวกัน
  LOOP
    SELECT * INTO v_waiting
    FROM public.science_games
    WHERE status = 'waiting'
      AND subject = p_subject
      AND difficulty = p_difficulty
      AND player_a_id <> v_uid
      AND updated_at > now() - interval '10 minutes'
    ORDER BY created_at ASC
    LIMIT 1
    FOR UPDATE SKIP LOCKED;

    EXIT WHEN NOT FOUND;

    PERFORM id FROM public.profiles
    WHERE id IN (v_waiting.player_a_id, v_uid)
    ORDER BY id
    FOR UPDATE;

    SELECT credits INTO v_opp_credits FROM public.profiles WHERE id = v_waiting.player_a_id;
    SELECT credits INTO v_my_credits FROM public.profiles WHERE id = v_uid;

    IF v_my_credits IS NULL OR v_my_credits < v_stake THEN
      RAISE EXCEPTION 'INSUFFICIENT_CREDITS';
    END IF;

    IF v_opp_credits IS NULL OR v_opp_credits < v_stake THEN
      UPDATE public.science_games
      SET status = 'cancelled',
          end_reason = 'cancelled',
          finished_at = now()
      WHERE id = v_waiting.id;
      CONTINUE;
    END IF;

    -- หักเครดิตตามโหมดจากทั้งสองฝั่งทันทีที่จับคู่สำเร็จ
    UPDATE public.profiles
    SET credits = credits - v_stake
    WHERE id IN (v_waiting.player_a_id, v_uid);

    UPDATE public.science_games
    SET player_b_id = v_uid,
        stake = v_stake,
        payout = v_payout,
        question_ids = v_q_ids,
        current_question_index = 0,
        question_timeout_seconds = v_timeout_sec,
        question_started_at = now(),
        round_completed_at = NULL,
        status = 'playing',
        credits_deducted = true,
        settled = false
    WHERE id = v_waiting.id
    RETURNING * INTO v_new_game;

    RETURN v_new_game;
  END LOOP;

  -- ยังไม่พบคู่แข่ง -> สร้างห้องรอใหม่ (ยังไม่หักเครดิตจนกว่าจะจับคู่สำเร็จ)
  INSERT INTO public.science_games (
    subject,
    difficulty,
    player_a_id,
    stake,
    payout,
    question_ids,
    current_question_index,
    question_timeout_seconds,
    status,
    credits_deducted,
    settled
  )
  VALUES (
    p_subject,
    p_difficulty,
    v_uid,
    v_stake,
    v_payout,
    ARRAY[]::uuid[],
    0,
    v_timeout_sec,
    'waiting',
    false,
    false
  )
  RETURNING * INTO v_new_game;

  RETURN v_new_game;
END;
$$;

-- อัปเดต science_submit_answer ให้รองรับจำนวนตัวเลือกแบบ Dynamic (3, 4, 5+ ตัวเลือก)
DROP FUNCTION IF EXISTS public.science_submit_answer(uuid, integer, integer);
CREATE OR REPLACE FUNCTION public.science_submit_answer(
  p_game_id uuid,
  p_q_index integer,
  p_choice_index integer
)
RETURNS public.science_games
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_game public.science_games;
  v_is_a boolean;
  v_my_answers jsonb;
  v_other_answers jsonb;
  v_already_answered boolean;
  v_other_answered boolean;
  v_question_id uuid;
  v_correct_index integer;
  v_option_count integer;
  v_is_correct boolean;
  v_timeout_ms integer;
  v_elapsed_ms integer;
  v_entry jsonb;
  v_round_completed_at timestamptz;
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

  IF v_game.status <> 'playing' OR v_game.current_question_index <> p_q_index THEN
    RETURN v_game;
  END IF;

  IF v_uid = v_game.player_a_id THEN
    v_is_a := true;
    v_my_answers := v_game.player_a_answers;
    v_other_answers := v_game.player_b_answers;
  ELSIF v_uid = v_game.player_b_id THEN
    v_is_a := false;
    v_my_answers := v_game.player_b_answers;
    v_other_answers := v_game.player_a_answers;
  ELSE
    RAISE EXCEPTION 'NOT_A_PLAYER';
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM jsonb_array_elements(v_my_answers) AS elem
    WHERE (elem->>'q_index')::int = p_q_index
  ) INTO v_already_answered;

  IF v_already_answered THEN
    RETURN v_game;
  END IF;

  v_question_id := v_game.question_ids[p_q_index + 1];
  SELECT correct_index, jsonb_array_length(options)
  INTO v_correct_index, v_option_count
  FROM public.science_questions
  WHERE id = v_question_id;

  IF v_correct_index IS NULL OR v_option_count IS NULL THEN
    RAISE EXCEPTION 'QUESTION_NOT_FOUND';
  END IF;

  IF p_choice_index < 0 OR p_choice_index >= v_option_count THEN
    RAISE EXCEPTION 'INVALID_CHOICE';
  END IF;

  v_timeout_ms := v_game.question_timeout_seconds * 1000;
  v_elapsed_ms := LEAST(
    v_timeout_ms,
    GREATEST(
      0,
      floor(EXTRACT(EPOCH FROM (now() - COALESCE(v_game.question_started_at, now()))) * 1000)::int
    )
  );

  v_is_correct := (p_choice_index = v_correct_index);
  v_entry := jsonb_build_object(
    'q_index', p_q_index,
    'choice_index', p_choice_index,
    'is_correct', v_is_correct,
    'elapsed_ms', v_elapsed_ms
  );

  SELECT EXISTS (
    SELECT 1
    FROM jsonb_array_elements(v_other_answers) AS elem
    WHERE (elem->>'q_index')::int = p_q_index
  ) INTO v_other_answered;

  v_round_completed_at := CASE
    WHEN v_other_answered THEN COALESCE(v_game.round_completed_at, now())
    ELSE v_game.round_completed_at
  END;

  IF v_is_a THEN
    UPDATE public.science_games
    SET player_a_answers = v_my_answers || jsonb_build_array(v_entry),
        player_a_score = v_game.player_a_score + CASE WHEN v_is_correct THEN 1 ELSE 0 END,
        player_a_total_ms = v_game.player_a_total_ms + v_elapsed_ms,
        round_completed_at = v_round_completed_at
    WHERE id = p_game_id
    RETURNING * INTO v_updated;
  ELSE
    UPDATE public.science_games
    SET player_b_answers = v_my_answers || jsonb_build_array(v_entry),
        player_b_score = v_game.player_b_score + CASE WHEN v_is_correct THEN 1 ELSE 0 END,
        player_b_total_ms = v_game.player_b_total_ms + v_elapsed_ms,
        round_completed_at = v_round_completed_at
    WHERE id = p_game_id
    RETURNING * INTO v_updated;
  END IF;

  RETURN v_updated;
END;
$$;

GRANT EXECUTE ON FUNCTION public.science_find_or_create_match(text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.science_submit_answer(uuid, integer, integer) TO authenticated;
