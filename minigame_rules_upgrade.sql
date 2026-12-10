-- ============================================================================
-- Study Planner — Science Battle Cross-Multiplier Matchmaking & Full Rules SQL
-- 100% Idempotent & Non-Destructive:
--   * ไม่ลบ (NO DELETE / NO TRUNCATE) และไม่เพิ่มข้อสอบตัวอย่างซ้ำลงใน public.science_questions
--   * รักษาคลังข้อสอบเดิมทั้งหมดของคุณใน Supabase ครบ 100%
-- ครอบคลุม:
--   1. เพิ่มคอลัมน์ player1_multiplier และ player2_multiplier ใน public.science_games (ADD COLUMN IF NOT EXISTS)
--   2. จับคู่จาก subject + difficulty เท่านั้น (ไม่บังคับตัวคูณตรงกัน เช่น 1x เจอ 3x ได้ทันที)
--   3. หักเครดิตตอนเริ่มเกม จ่ายรางวัลผู้ชนะ และคืนเครดิตเมื่อเสมอ แยกตามตัวคูณ (1x / 2x / 3x) ของแต่ละฝั่ง
--   4. รองรับครบทั้ง 4 โหมด (easy / medium / hard / special) + ตัวเลือก Dynamic + Full-Pool Fisher-Yates (200+ ข้อ)
--   5. คงเวลาเดินหมากเกม XO ที่ 10 วินาทีต่อตา
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. คงเวลาเดินหมากของเกม XO ที่ 10 วินาทีต่อตา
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
-- 2. เพิ่มคอลัมน์ตัวคูณแยก 2 ฝั่ง (player1_multiplier, player2_multiplier)
--    และอัปเกรด CHECK Constraints โดยไม่แตะต้องข้อมูลข้อสอบเดิมใน science_questions
-- ----------------------------------------------------------------------------
ALTER TABLE public.science_games
  ADD COLUMN IF NOT EXISTS player1_multiplier integer NOT NULL DEFAULT 1;

ALTER TABLE public.science_games
  ADD COLUMN IF NOT EXISTS player2_multiplier integer NOT NULL DEFAULT 1;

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
      AND (
        pg_get_constraintdef(oid) ILIKE '%difficulty%'
        OR pg_get_constraintdef(oid) ILIKE '%player1_multiplier%'
        OR pg_get_constraintdef(oid) ILIKE '%player2_multiplier%'
      )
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

ALTER TABLE public.science_games
  ADD CONSTRAINT science_games_player1_multiplier_check
  CHECK (player1_multiplier IN (1, 2, 3));

ALTER TABLE public.science_games
  ADD CONSTRAINT science_games_player2_multiplier_check
  CHECK (player2_multiplier IN (1, 2, 3));

-- ----------------------------------------------------------------------------
-- 3. อัปเกรด Science Battle RPCs:
--    - จับคู่จาก subject + difficulty เท่านั้น (ข้ามตัวคูณ 1x / 2x / 3x ได้ทันที)
--    - หักเครดิต / จ่ายรางวัลผู้ชนะ / คืนเครดิตเมื่อเสมอ แยกตามตัวคูณของแต่ละฝั่ง
--    - สุ่มข้อสอบด้วย Full-Pool Fisher-Yates Shuffle (ไม่ใส่ LIMIT 10 ก่อนสุ่ม)
-- ----------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.science_find_or_create_match(text, text);
DROP FUNCTION IF EXISTS public.science_find_or_create_match(text, text, integer);
CREATE OR REPLACE FUNCTION public.science_find_or_create_match(
  p_subject text,
  p_difficulty text,
  p_multiplier integer DEFAULT 1
)
RETURNS public.science_games
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_base_stake integer;
  v_base_payout integer;
  v_timeout_sec integer;
  v_my_stake integer;
  v_opp_mult integer;
  v_opp_stake integer;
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

  IF p_multiplier NOT IN (1, 2, 3) THEN
    RAISE EXCEPTION 'INVALID_MULTIPLIER';
  END IF;

  -- กำหนดเรตพื้นฐาน (1x) และเวลาต่อข้อ แยกตามโหมด
  IF p_difficulty = 'easy' THEN
    v_base_stake := 5;
    v_base_payout := 10;
    v_timeout_sec := 10;
  ELSIF p_difficulty = 'medium' THEN
    v_base_stake := 10;
    v_base_payout := 15;
    v_timeout_sec := 20;
  ELSIF p_difficulty = 'hard' THEN
    v_base_stake := 15;
    v_base_payout := 30;
    v_timeout_sec := 30;
  ELSIF p_difficulty = 'special' THEN
    v_base_stake := 10;
    v_base_payout := 20;
    v_timeout_sec := 20;
  ELSE
    RAISE EXCEPTION 'INVALID_DIFFICULTY';
  END IF;

  v_my_stake := v_base_stake * p_multiplier;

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

  -- ตรวจเครดิตตัวเองตามตัวคูณที่เลือกก่อน
  SELECT credits INTO v_my_credits
  FROM public.profiles
  WHERE id = v_uid;

  IF v_my_credits IS NULL OR v_my_credits < v_my_stake THEN
    RAISE EXCEPTION 'INSUFFICIENT_CREDITS';
  END IF;

  -- ดึงรายการ ID ข้อสอบ "ทั้งหมด" ที่ตรงกับวิชา+ระดับ (ไม่ใส่ LIMIT 10 ก่อนสุ่ม รองรับคลัง 200+ ข้อ)
  SELECT array_agg(id) INTO v_all_ids
  FROM public.science_questions
  WHERE lower(btrim(subject)) = lower(btrim(p_subject))
    AND lower(btrim(difficulty)) = lower(btrim(p_difficulty));

  v_n := COALESCE(array_length(v_all_ids, 1), 0);

  IF lower(btrim(p_difficulty)) = 'special' AND v_n < 10 THEN
    SELECT array_agg(id) INTO v_all_ids
    FROM public.science_questions
    WHERE lower(btrim(difficulty)) = 'special';
    v_n := COALESCE(array_length(v_all_ids, 1), 0);
  END IF;

  IF v_n < 10 THEN
    RAISE EXCEPTION 'SCIENCE_QUESTIONS_NOT_READY (subject=%, difficulty=%, found=%)',
      lower(btrim(p_subject)), lower(btrim(p_difficulty)), v_n;
  END IF;

  -- สับเปลี่ยน ID ทั้งหมดด้วย Fisher-Yates Shuffle แล้วค่อยตัดมา 10 ข้อไม่ซ้ำกัน
  FOR v_i IN REVERSE v_n .. 2 LOOP
    v_j := 1 + floor(random() * v_i)::int;
    v_tmp := v_all_ids[v_i];
    v_all_ids[v_i] := v_all_ids[v_j];
    v_all_ids[v_j] := v_tmp;
  END LOOP;

  v_q_ids := v_all_ids[1:10];

  -- ค้นหาห้องรอจาก subject + difficulty เท่านั้น (ไม่กรองตัวคูณ เพื่อให้จับคู่ข้าม 1x/2x/3x ได้ทันที)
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

    v_opp_mult := COALESCE(v_waiting.player1_multiplier, 1);
    IF v_opp_mult NOT IN (1, 2, 3) THEN
      v_opp_mult := 1;
    END IF;
    v_opp_stake := v_base_stake * v_opp_mult;

    PERFORM id FROM public.profiles
    WHERE id IN (v_waiting.player_a_id, v_uid)
    ORDER BY id
    FOR UPDATE;

    SELECT credits INTO v_opp_credits FROM public.profiles WHERE id = v_waiting.player_a_id;
    SELECT credits INTO v_my_credits FROM public.profiles WHERE id = v_uid;

    IF v_my_credits IS NULL OR v_my_credits < v_my_stake THEN
      RAISE EXCEPTION 'INSUFFICIENT_CREDITS';
    END IF;

    IF v_opp_credits IS NULL OR v_opp_credits < v_opp_stake THEN
      UPDATE public.science_games
      SET status = 'cancelled',
          end_reason = 'cancelled',
          finished_at = now()
      WHERE id = v_waiting.id;
      CONTINUE;
    END IF;

    -- หักเครดิตแยกตามตัวคูณที่แต่ละฝั่งเลือกไว้
    UPDATE public.profiles
    SET credits = credits - v_opp_stake
    WHERE id = v_waiting.player_a_id;

    UPDATE public.profiles
    SET credits = credits - v_my_stake
    WHERE id = v_uid;

    UPDATE public.science_games
    SET player_b_id = v_uid,
        stake = v_base_stake,
        payout = v_base_payout,
        player1_multiplier = v_opp_mult,
        player2_multiplier = p_multiplier,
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

  -- ยังไม่พบคู่แข่ง -> สร้างห้องรอใหม่ เก็บ player1_multiplier ของผู้สร้างห้อง (ยังไม่หักเครดิตจนกว่าจะจับคู่สำเร็จ)
  INSERT INTO public.science_games (
    subject,
    difficulty,
    player_a_id,
    stake,
    payout,
    player1_multiplier,
    player2_multiplier,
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
    v_base_stake,
    v_base_payout,
    p_multiplier,
    1,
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

-- ส่งคำตอบแบบ Dynamic Choices (3–5+ ตัวเลือก)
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

-- เลื่อนข้อและสรุปผลจบเกม: จ่ายรางวัลผู้ชนะตามตัวคูณของฝั่งที่ชนะ / เสมอคืนเครดิตตามยอดที่แต่ละฝั่งลงไป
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
  v_timed_out boolean;
  v_timeout_ms integer;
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

  v_timed_out := (
    v_game.question_started_at IS NOT NULL
    AND now() >= v_game.question_started_at + make_interval(secs => v_game.question_timeout_seconds)
  );

  IF NOT (v_a_answered AND v_b_answered) AND NOT v_timed_out THEN
    RETURN v_game;
  END IF;

  v_timeout_ms := v_game.question_timeout_seconds * 1000;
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
        'elapsed_ms', v_timeout_ms
      )
    );
    v_a_total_ms := v_a_total_ms + v_timeout_ms;
  END IF;

  IF NOT v_b_answered THEN
    v_b_answers := v_b_answers || jsonb_build_array(
      jsonb_build_object(
        'q_index', p_q_index,
        'choice_index', -1,
        'is_correct', false,
        'elapsed_ms', v_timeout_ms
      )
    );
    v_b_total_ms := v_b_total_ms + v_timeout_ms;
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

  -- จบครบ 10 ข้อ: ตัดสินผู้ชนะและจ่าย/คืนเครดิตตามตัวคูณของแต่ละฝั่ง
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

-- ยอมแพ้ระหว่างแข่ง: จ่ายรางวัลให้ผู้ชนะตามตัวคูณของฝั่งผู้ชนะเอง
DROP FUNCTION IF EXISTS public.science_forfeit_game(uuid);
CREATE OR REPLACE FUNCTION public.science_forfeit_game(p_game_id uuid)
RETURNS public.science_games
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_game public.science_games;
  v_winner_id uuid;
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

  IF v_game.status <> 'playing' THEN
    RETURN v_game;
  END IF;

  IF v_uid = v_game.player_a_id THEN
    v_winner_id := v_game.player_b_id;
    v_winner_mult := COALESCE(v_game.player2_multiplier, 1);
  ELSIF v_uid = v_game.player_b_id THEN
    v_winner_id := v_game.player_a_id;
    v_winner_mult := COALESCE(v_game.player1_multiplier, 1);
  ELSE
    RAISE EXCEPTION 'NOT_A_PLAYER';
  END IF;

  IF NOT v_game.settled AND v_game.credits_deducted AND v_winner_id IS NOT NULL THEN
    UPDATE public.profiles
    SET credits = credits + (v_game.payout * v_winner_mult)
    WHERE id = v_winner_id;
  END IF;

  UPDATE public.science_games
  SET status = 'finished',
      winner_id = v_winner_id,
      end_reason = 'forfeit',
      settled = true,
      finished_at = now()
  WHERE id = p_game_id
  RETURNING * INTO v_updated;

  RETURN v_updated;
END;
$$;

GRANT EXECUTE ON FUNCTION public.science_find_or_create_match(text, text, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.science_submit_answer(uuid, integer, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.science_advance_question(uuid, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.science_forfeit_game(uuid) TO authenticated;
