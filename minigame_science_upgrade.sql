-- ============================================================================
-- Study Planner — Real-time Stability, Daily Free Credits (+5/day) & Science Battle SQL
-- 100% Idempotent: ก๊อปปี้ไปกด Run ใน Supabase SQL Editor ได้ทันทีโดยไม่ติด Error ซ้ำ
-- ครอบคลุม:
--   1. อัปเกรด Realtime ของ xo_games และ profiles (REPLICA IDENTITY FULL + Publication)
--   2. เพิ่มคอลัมน์ last_daily_credit_date และฟังก์ชันรับเครดิตฟรีรายวัน (+5 เครดิต/วัน)
--   3. สร้างตาราง science_questions และ science_games + RLS + Realtime + Atomic RPCs
--   4. เพิ่มคลังข้อสอบวิทยาศาสตร์ตั้งต้น 90 ข้อ (ฟิสิกส์/เคมี/ชีววิทยา × ง่าย/ปานกลาง/ยาก ระดับละ 10 ข้อ)
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ----------------------------------------------------------------------------
-- 1. เสริมความเสถียร Supabase Realtime ให้ตาราง xo_games และ profiles
-- ----------------------------------------------------------------------------
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS credits integer NOT NULL DEFAULT 20;

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS last_daily_credit_date date;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'xo_games'
  ) THEN
    EXECUTE 'ALTER TABLE public.xo_games REPLICA IDENTITY FULL';
  END IF;
END $$;

ALTER TABLE public.profiles REPLICA IDENTITY FULL;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.xo_games;
EXCEPTION
  WHEN duplicate_object THEN NULL;
  WHEN undefined_table THEN NULL;
END $$;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.profiles;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- ----------------------------------------------------------------------------
-- 2. ระบบรับเครดิตฟรีรายวัน (+5 เครดิต / วัน) แบบ Atomic ป้องกันกดซ้ำ
-- ----------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.claim_daily_free_credits(date);
CREATE OR REPLACE FUNCTION public.claim_daily_free_credits(p_local_date date DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_server_bkk_date date := (now() AT TIME ZONE 'Asia/Bangkok')::date;
  v_server_utc_date date := (now() AT TIME ZONE 'UTC')::date;
  v_claim_date date;
  v_credits integer;
  v_last_date date;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'NOT_AUTHENTICATED';
  END IF;

  -- ยอมรับวันที่ตามเขตเวลาผู้ใช้เฉพาะที่อยู่ในช่วง +-1 วันจาก UTC เพื่อกันการปรับนาฬิกาโกง
  IF p_local_date IS NOT NULL AND abs(p_local_date - v_server_utc_date) <= 1 THEN
    v_claim_date := p_local_date;
  ELSE
    v_claim_date := v_server_bkk_date;
  END IF;

  SELECT credits, last_daily_credit_date
  INTO v_credits, v_last_date
  FROM public.profiles
  WHERE id = v_uid
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'PROFILE_NOT_FOUND';
  END IF;

  IF v_last_date IS NOT NULL AND v_last_date >= v_claim_date THEN
    RETURN jsonb_build_object(
      'claimed', false,
      'credits', COALESCE(v_credits, 20),
      'last_daily_credit_date', v_last_date
    );
  END IF;

  UPDATE public.profiles
  SET credits = COALESCE(credits, 20) + 5,
      last_daily_credit_date = v_claim_date
  WHERE id = v_uid
  RETURNING credits, last_daily_credit_date
  INTO v_credits, v_last_date;

  RETURN jsonb_build_object(
    'claimed', true,
    'credits', v_credits,
    'last_daily_credit_date', v_last_date
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.claim_daily_free_credits(date) TO authenticated;

-- ----------------------------------------------------------------------------
-- 3. สร้างตารางคลังข้อสอบวิทยาศาสตร์ public.science_questions
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.science_questions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  subject text NOT NULL CHECK (subject IN ('physics', 'chemistry', 'biology')),
  difficulty text NOT NULL CHECK (difficulty IN ('easy', 'medium', 'hard')),
  question text NOT NULL,
  options jsonb NOT NULL CHECK (jsonb_typeof(options) = 'array' AND jsonb_array_length(options) = 4),
  correct_index integer NOT NULL CHECK (correct_index BETWEEN 0 AND 3),
  explanation text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'science_questions_unique_stem'
      AND conrelid = 'public.science_questions'::regclass
  ) THEN
    ALTER TABLE public.science_questions
      ADD CONSTRAINT science_questions_unique_stem UNIQUE (subject, difficulty, question);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_science_questions_subject_difficulty
  ON public.science_questions (subject, difficulty);

ALTER TABLE public.science_questions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "science_questions_select_policy" ON public.science_questions;
CREATE POLICY "science_questions_select_policy"
  ON public.science_questions
  FOR SELECT
  TO authenticated
  USING (true);

-- ----------------------------------------------------------------------------
-- 4. สร้างตารางห้องแข่งวิทยาศาสตร์ Real-time public.science_games
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.science_games (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  subject text NOT NULL CHECK (subject IN ('physics', 'chemistry', 'biology')),
  difficulty text NOT NULL CHECK (difficulty IN ('easy', 'medium', 'hard')),
  player_a_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  player_b_id uuid REFERENCES auth.users (id) ON DELETE CASCADE,
  stake integer NOT NULL DEFAULT 10 CHECK (stake > 0),
  payout integer NOT NULL DEFAULT 20 CHECK (payout > 0),
  question_ids uuid[] NOT NULL DEFAULT ARRAY[]::uuid[],
  current_question_index integer NOT NULL DEFAULT 0 CHECK (current_question_index >= 0),
  question_timeout_seconds integer NOT NULL DEFAULT 15 CHECK (question_timeout_seconds > 0),
  question_started_at timestamptz,
  round_completed_at timestamptz,
  player_a_score integer NOT NULL DEFAULT 0,
  player_b_score integer NOT NULL DEFAULT 0,
  player_a_total_ms integer NOT NULL DEFAULT 0,
  player_b_total_ms integer NOT NULL DEFAULT 0,
  player_a_answers jsonb NOT NULL DEFAULT '[]'::jsonb,
  player_b_answers jsonb NOT NULL DEFAULT '[]'::jsonb,
  status text NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting', 'playing', 'finished', 'cancelled')),
  winner_id uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  end_reason text CHECK (end_reason IN ('win', 'draw', 'forfeit', 'cancelled')),
  credits_deducted boolean NOT NULL DEFAULT false,
  settled boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz
);

CREATE INDEX IF NOT EXISTS idx_science_games_waiting_match
  ON public.science_games (status, subject, difficulty, created_at)
  WHERE status = 'waiting';

CREATE INDEX IF NOT EXISTS idx_science_games_player_a
  ON public.science_games (player_a_id, status, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_science_games_player_b
  ON public.science_games (player_b_id, status, updated_at DESC);

CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_science_games_updated_at ON public.science_games;
CREATE TRIGGER trg_science_games_updated_at
  BEFORE UPDATE ON public.science_games
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.science_games ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "science_games_select_policy" ON public.science_games;
CREATE POLICY "science_games_select_policy"
  ON public.science_games
  FOR SELECT
  TO authenticated
  USING (
    status = 'waiting'
    OR auth.uid() = player_a_id
    OR auth.uid() = player_b_id
  );

DROP POLICY IF EXISTS "science_games_insert_policy" ON public.science_games;
CREATE POLICY "science_games_insert_policy"
  ON public.science_games
  FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = player_a_id);

DROP POLICY IF EXISTS "science_games_update_policy" ON public.science_games;
CREATE POLICY "science_games_update_policy"
  ON public.science_games
  FOR UPDATE
  TO authenticated
  USING (
    status = 'waiting'
    OR auth.uid() = player_a_id
    OR auth.uid() = player_b_id
  )
  WITH CHECK (
    auth.uid() = player_a_id
    OR auth.uid() = player_b_id
  );

DROP POLICY IF EXISTS "science_games_delete_policy" ON public.science_games;
CREATE POLICY "science_games_delete_policy"
  ON public.science_games
  FOR DELETE
  TO authenticated
  USING (auth.uid() = player_a_id AND status = 'waiting');

ALTER TABLE public.science_games REPLICA IDENTITY FULL;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.science_games;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- ----------------------------------------------------------------------------
-- 5. Atomic RPC Functions สำหรับ Science Battle (จับคู่ 10 ข้อ / ตอบคำถาม / ข้ามข้อ / ยอมแพ้)
-- ----------------------------------------------------------------------------

-- 5.1 จับคู่เฉพาะวิชาเดียวกัน + ความยากเดียวกัน (ค่าเข้า 10 ชนะ 20 เสมอคืน 10)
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
  v_stake integer := 10;
  v_payout integer := 20;
  v_my_credits integer;
  v_opp_credits integer;
  v_waiting public.science_games;
  v_existing_active public.science_games;
  v_new_game public.science_games;
  v_q_ids uuid[];
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'NOT_AUTHENTICATED';
  END IF;

  IF p_subject NOT IN ('physics', 'chemistry', 'biology') THEN
    RAISE EXCEPTION 'INVALID_SUBJECT';
  END IF;

  IF p_difficulty NOT IN ('easy', 'medium', 'hard') THEN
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

  -- ตรวจว่ามีข้อสอบในคลังอย่างน้อย 10 ข้อสำหรับวิชา+ระดับนี้
  SELECT array_agg(q.id) INTO v_q_ids
  FROM (
    SELECT id
    FROM public.science_questions
    WHERE subject = p_subject
      AND difficulty = p_difficulty
    ORDER BY random()
    LIMIT 10
  ) AS q;

  IF v_q_ids IS NULL OR array_length(v_q_ids, 1) < 10 THEN
    RAISE EXCEPTION 'SCIENCE_QUESTIONS_NOT_READY';
  END IF;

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

    -- ล็อกโปรไฟล์ตามลำดับ id ป้องกัน deadlock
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

    -- หัก 10 เครดิตจากทั้งสองฝั่งทันทีที่จับคู่สำเร็จ
    UPDATE public.profiles
    SET credits = credits - v_stake
    WHERE id IN (v_waiting.player_a_id, v_uid);

    UPDATE public.science_games
    SET player_b_id = v_uid,
        question_ids = v_q_ids,
        current_question_index = 0,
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
    15,
    'waiting',
    false,
    false
  )
  RETURNING * INTO v_new_game;

  RETURN v_new_game;
END;
$$;

-- 5.2 ยกเลิกการค้นหาคู่แข่ง Science Battle
DROP FUNCTION IF EXISTS public.science_cancel_matchmaking(uuid);
CREATE OR REPLACE FUNCTION public.science_cancel_matchmaking(p_game_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_updated integer;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'NOT_AUTHENTICATED';
  END IF;

  UPDATE public.science_games
  SET status = 'cancelled',
      end_reason = 'cancelled',
      finished_at = now()
  WHERE id = p_game_id
    AND player_a_id = v_uid
    AND status = 'waiting';

  GET DIAGNOSTICS v_updated = ROW_COUNT;
  RETURN v_updated > 0;
END;
$$;

-- 5.3 ส่งคำตอบข้อปัจจุบัน (ตรวจคำตอบและจับเวลาบน Server ป้องกันการโกง)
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

  IF p_choice_index < 0 OR p_choice_index > 3 THEN
    RAISE EXCEPTION 'INVALID_CHOICE';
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
  SELECT correct_index INTO v_correct_index
  FROM public.science_questions
  WHERE id = v_question_id;

  IF v_correct_index IS NULL THEN
    RAISE EXCEPTION 'QUESTION_NOT_FOUND';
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

-- 5.4 เลื่อนไปข้อถัดไปเมื่อตอบครบทั้ง 2 ฝั่งหรือครบ 15 วินาที (และสรุปผล+โอนเครดิตเมื่อจบข้อที่ 10)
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

  -- บันทึกเวลาเต็ม 15 วิ สำหรับฝั่งที่หมดเวลาไม่ได้ตอบ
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

  -- จบครบ 10 ข้อ: ตัดสินจากจำนวนข้อที่ตอบถูกก่อน หากเท่ากันตัดสินจากเวลารวมที่ใช้น้อยกว่า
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

  IF NOT v_game.settled AND v_game.credits_deducted THEN
    IF v_end_reason = 'win' AND v_winner_id IS NOT NULL THEN
      UPDATE public.profiles
      SET credits = credits + v_game.payout
      WHERE id = v_winner_id;
    ELSIF v_end_reason = 'draw' THEN
      PERFORM id FROM public.profiles
      WHERE id IN (v_game.player_a_id, v_game.player_b_id)
      ORDER BY id
      FOR UPDATE;

      UPDATE public.profiles
      SET credits = credits + v_game.stake
      WHERE id IN (v_game.player_a_id, v_game.player_b_id);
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

-- 5.5 ยอมแพ้ระหว่างแข่ง Science Battle (โอน 20 เครดิตให้คู่แข่งทันที)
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
  ELSIF v_uid = v_game.player_b_id THEN
    v_winner_id := v_game.player_a_id;
  ELSE
    RAISE EXCEPTION 'NOT_A_PLAYER';
  END IF;

  IF NOT v_game.settled AND v_game.credits_deducted AND v_winner_id IS NOT NULL THEN
    UPDATE public.profiles
    SET credits = credits + v_game.payout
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

GRANT EXECUTE ON FUNCTION public.science_find_or_create_match(text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.science_cancel_matchmaking(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.science_submit_answer(uuid, integer, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.science_advance_question(uuid, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.science_forfeit_game(uuid) TO authenticated;

-- ----------------------------------------------------------------------------
-- 6. คลังข้อสอบวิทยาศาสตร์ตั้งต้น 90 ข้อ (ฟิสิกส์ / เคมี / ชีววิทยา x ง่าย / ปานกลาง / ยาก)
-- ----------------------------------------------------------------------------
INSERT INTO public.science_questions (subject, difficulty, question, options, correct_index, explanation)
VALUES
  ('physics', 'easy', 'หน่วยมาตรฐานในระบบ SI ของ "แรง" (Force) คือข้อใด', '["จูล (J)","นิวตัน (N)","วัตต์ (W)","ปาสคาล (Pa)"]'::jsonb, 1, 'แรงมีหน่วย SI คือ นิวตัน (N) โดย 1 N = 1 kg·m/s²'),
  ('physics', 'easy', 'ปริมาณใดต่อไปนี้เป็น "ปริมาณเวกเตอร์" (มีทั้งขนาดและทิศทาง)', '["มวล","อุณหภูมิ","ความเร็ว","ระยะทาง"]'::jsonb, 2, 'ความเร็ว (Velocity) มีทั้งขนาดและทิศทาง ส่วนมวล อุณหภูมิ และระยะทางเป็นปริมาณสเกลาร์'),
  ('physics', 'easy', 'วัตถุมวล 4 kg ถูกแรงลัพธ์กระทำจนเคลื่อนที่ด้วยความเร่ง 3 m/s² แรงลัพธ์ที่กระทำมีขนาดกี่นิวตัน', '["7 N","12 N","1.33 N","24 N"]'::jsonb, 1, 'จากกฎข้อที่ 2 ของนิวตัน F = ma = 4 × 3 = 12 N'),
  ('physics', 'easy', 'อัตราเร็วของแสงในสุญญากาศมีค่าประมาณเท่าใด', '["3 × 10⁵ m/s","3 × 10⁶ m/s","3 × 10⁸ m/s","3 × 10¹⁰ m/s"]'::jsonb, 2, 'แสงเดินทางในสุญญากาศด้วยอัตราเร็วคงที่ประมาณ 3 × 10⁸ เมตรต่อวินาที'),
  ('physics', 'easy', 'ตัวต้านทานขนาด 6 Ω มีกระแสไฟฟ้าไหลผ่าน 2 A ความต่างศักย์คร่อมตัวต้านทานนี้มีค่ากี่โวลต์', '["3 V","8 V","12 V","4 V"]'::jsonb, 2, 'จากกฎของโอห์ม V = IR = 2 × 6 = 12 โวลต์'),
  ('physics', 'easy', 'คลื่นเสียงไม่สามารถเคลื่อนที่ผ่านตัวกลางใดได้', '["ของแข็ง","ของเหลว","แก๊ส","สุญญากาศ"]'::jsonb, 3, 'เสียงเป็นคลื่นกล ต้องอาศัยอนุภาคตัวกลางในการสั่นส่งผ่านพลังงาน จึงเดินทางในสุญญากาศไม่ได้'),
  ('physics', 'easy', 'วัตถุมวล 5 kg บนผิวโลก (กำหนด g = 10 m/s²) จะมีน้ำหนักกี่นิวตัน', '["5 N","15 N","50 N","500 N"]'::jsonb, 2, 'น้ำหนักคำนวณจาก W = mg = 5 × 10 = 50 N'),
  ('physics', 'easy', 'หน่วยมาตรฐานในระบบ SI ของ "กำลังไฟฟ้า" (Power) คือข้อใด', '["โวลต์ (V)","แอมแปร์ (A)","วัตต์ (W)","โอห์ม (Ω)"]'::jsonb, 2, 'กำลัง (Power) มีหน่วย SI คือ วัตต์ (W) ซึ่งเท่ากับ 1 จูลต่อวินาที'),
  ('physics', 'easy', 'สูตรการคำนวณ "พลังงานจลน์" (Kinetic Energy) ของวัตถุที่กำลังเคลื่อนที่คือข้อใด', '["Ek = mgh","Ek = ½mv²","Ek = mv","Ek = Fs"]'::jsonb, 1, 'พลังงานจลน์ขึ้นอยู่กับมวลและกำลังสองของอัตราเร็ว คือ Ek = ½mv²'),
  ('physics', 'easy', 'กฎข้อที่ 1 ของนิวตัน (กฎของความเฉื่อย) กล่าวถึงกรณีที่แรงลัพธ์กระทำต่อวัตถุเป็นศูนย์ วัตถุจะมีสภาพอย่างไร', '["เคลื่อนที่ด้วยความเร่งคงที่เสมอ","หยุดนิ่ง หรือเคลื่อนที่ด้วยความเร็วคงที่ในแนวเส้นตรง","ค่อยๆ ช้าลงจนหยุดนิ่งเสมอ","เคลื่อนที่เป็นวงกลมด้วยอัตราเร็วคงที่"]'::jsonb, 1, 'เมื่อ ΣF = 0 วัตถุจะรักษาสภาพเดิม คืออยู่นิ่ง หรือเคลื่อนที่ด้วยความเร็วคงที่ในแนวตรง'),
  ('physics', 'medium', 'รถเริ่มเคลื่อนที่จากหยุดนิ่งด้วยความเร่งคงที่ 4 m/s² เป็นเวลา 5 วินาที จะได้ระยะทางกี่เมตร', '["20 m","40 m","50 m","100 m"]'::jsonb, 2, 'จาก s = ut + ½at² โดย u = 0 จะได้ s = 0 + ½(4)(5²) = 50 เมตร'),
  ('physics', 'medium', 'นำตัวต้านทาน 6 Ω และ 3 Ω มาต่อขนานกัน ความต้านทานรวมมีค่ากี่โอห์ม', '["9 Ω","4.5 Ω","2 Ω","1.5 Ω"]'::jsonb, 2, '1/Rรวม = 1/6 + 1/3 = 3/6 = 1/2 ดังนั้น Rรวม = 2 Ω'),
  ('physics', 'medium', 'คลื่นขบวนหนึ่งมีความถี่ 50 Hz และมีความยาวคลื่น 4 m อัตราเร็วของคลื่นนี้เป็นกี่ m/s', '["12.5 m/s","54 m/s","100 m/s","200 m/s"]'::jsonb, 3, 'จากสมการคลื่น v = fλ = 50 × 4 = 200 m/s'),
  ('physics', 'medium', 'วัตถุมวล 3 kg เคลื่อนที่ด้วยความเร็ว 8 m/s จะมีโมเมนตัมขนาดเท่าใด', '["11 kg·m/s","24 kg·m/s","96 kg·m/s","2.67 kg·m/s"]'::jsonb, 1, 'โมเมนตัม p = mv = 3 × 8 = 24 kg·m/s'),
  ('physics', 'medium', 'ออกแรง 20 N ดึงวัตถุในแนวระดับเป็นระยะทาง 5 m งานที่เกิดจากแรงนี้มีค่ากี่จูล', '["4 J","25 J","100 J","200 J"]'::jsonb, 2, 'เมื่อแรงมีทิศเดียวกับการกระจัด งาน W = Fs = 20 × 5 = 100 จูล'),
  ('physics', 'medium', 'สปริงมีค่านิจ k = 200 N/m ถูกดึงยืดออกจากแนวสมดุล 0.1 m แรงดึงสปริงมีขนาดกี่นิวตัน', '["2 N","20 N","200 N","2,000 N"]'::jsonb, 1, 'จากกฎของฮุก F = kx = 200 × 0.1 = 20 N'),
  ('physics', 'medium', 'ยกกล่องมวล 2 kg ขึ้นไปวางบนชั้นสูง 3 m (g = 10 m/s²) พลังงานศักย์โน้มถ่วงเพิ่มขึ้นกี่จูล', '["6 J","30 J","60 J","120 J"]'::jsonb, 2, 'พลังงานศักย์โน้มถ่วง Ep = mgh = 2 × 10 × 3 = 60 จูล'),
  ('physics', 'medium', 'แรงขนาด 100 N กดตั้งฉากลงบนพื้นที่หน้าตัด 0.5 m² ความดันที่เกิดขึ้นมีค่ากี่ปาสคาล', '["50 Pa","100 Pa","200 Pa","500 Pa"]'::jsonb, 2, 'ความดัน P = F/A = 100 / 0.5 = 200 Pa'),
  ('physics', 'medium', 'ตามหลักของอาร์คิมีดิส แรงพยุง (Buoyant Force) ที่ของเหลวกระทำต่อวัตถุมีขนาดเท่ากับข้อใด', '["น้ำหนักของวัตถุทั้งหมดเสมอ","น้ำหนักของของเหลวที่มีปริมาตรเท่ากับส่วนของวัตถุที่จม","มวลของวัตถุคูณความหนาแน่นของวัตถุ","ความดันบรรยากาศคูณพื้นที่ผิววัตถุ"]'::jsonb, 1, 'แรงพยุง Fb = ρเหลว · Vจม · g ซึ่งเท่ากับน้ำหนักของของเหลวที่ถูกวัตถุแทนที่'),
  ('physics', 'medium', 'วัตถุเคลื่อนที่ในแนวเส้นตรงด้วยความเร็วต้น 10 m/s และความเร่ง 2 m/s² เมื่อเวลาผ่านไป 6 วินาที จะมีความเร็วปลายกี่ m/s', '["12 m/s","18 m/s","22 m/s","32 m/s"]'::jsonb, 2, 'จาก v = u + at = 10 + (2)(6) = 22 m/s'),
  ('physics', 'hard', 'ยิงวัตถุแบบโพรเจกไทล์ด้วยอัตราเร็วต้น 20 m/s ทำมุม 30° กับแนวระดับ (g = 10 m/s²) จุดสูงสุดอยู่สูงจากพื้นกี่เมตร', '["5 m","10 m","15 m","20 m"]'::jsonb, 0, 'H = u²sin²θ / (2g) = (400 × 0.25) / 20 = 100 / 20 = 5 เมตร'),
  ('physics', 'hard', 'ถ้าเพิ่มความยาวเชือกของลูกตุ้มนาฬิกาอย่างง่ายเป็น 4 เท่าของเดิม คาบการแกว่ง (T) จะเปลี่ยนเป็นกี่เท่า', '["เท่าเดิม","2 เท่า","4 เท่า","½ เท่า"]'::jsonb, 1, 'จาก T = 2π√(L/g) คาบแปรผันตรงกับ √L เมื่อ L เพิ่มเป็น 4 เท่า T จึงเพิ่มเป็น √4 = 2 เท่า'),
  ('physics', 'hard', 'วางวัตถุห่างจากเลนส์นูนความยาวโฟกัส 10 cm เป็นระยะ 15 cm ภาพจริงที่เกิดขึ้นจะอยู่ห่างจากเลนส์กี่เซนติเมตร', '["6 cm","20 cm","30 cm","45 cm"]'::jsonb, 2, 'จาก 1/f = 1/s + 1/s'' จะได้ 1/s'' = 1/10 - 1/15 = 1/30 ดังนั้น s'' = 30 cm'),
  ('physics', 'hard', 'รถวิ่งโค้งแนวราบด้วยอัตราเร็วคงที่ 10 m/s บนทางโค้งรัศมี 25 m ความเร่งสู่ศูนย์กลางมีขนาดกี่ m/s²', '["0.4 m/s²","2.5 m/s²","4 m/s²","250 m/s²"]'::jsonb, 2, 'ความเร่งสู่ศูนย์กลาง ac = v²/R = 10² / 25 = 100 / 25 = 4 m/s²'),
  ('physics', 'hard', 'ธาตุกัมมันตรังสีมีครึ่งชีวิต 5 วัน ถ้าเริ่มต้นมีมวล 80 g เมื่อเวลาผ่านไป 15 วัน จะเหลือธาตุนี้กี่กรัม', '["40 g","20 g","10 g","5 g"]'::jsonb, 2, 'เวลา 15 วัน เท่ากับ 3 ครึ่งชีวิต มวลที่เหลือ = 80 / 2³ = 80 / 8 = 10 กรัม'),
  ('physics', 'hard', 'ในปรากฏการณ์โฟโตอิเล็กทริก พลังงานจลน์สูงสุดของโฟโตอิเล็กตรอนที่หลุดออกจากผิวโลหะขึ้นอยู่กับปริมาณใดของแสงตกกระทบโดยตรง', '["ความเข้มแสง","ความถี่ของแสง","เวลาที่ฉายแสง","พื้นที่ผิวโลหะ"]'::jsonb, 1, 'จากสมการไอน์สไตน์ Ek(max) = hf − W₀ พลังงานจลน์สูงสุดขึ้นอยู่กับความถี่ของแสง (f) ไม่ขึ้นกับความเข้มแสง'),
  ('physics', 'hard', 'เมื่อแหล่งกำเนิดเสียงเคลื่อนที่เข้าหาผู้ฟังที่อยู่นิ่ง เสียงที่ผู้ฟังได้ยินจะมีลักษณะอย่างไรตามปรากฏการณ์ดอปเพลอร์', '["ความถี่สูงขึ้น และความยาวคลื่นสั้นลง","ความถี่ต่ำลง และความยาวคลื่นยาวขึ้น","ความถี่เท่าเดิม แต่อัตราเร็วเสียงเพิ่มขึ้น","ความยาวคลื่นเท่าเดิม แต่ความถี่ลดลง"]'::jsonb, 0, 'หน้าคลื่นด้านหน้าแหล่งกำเนิดถูกบีบอัด ทำให้ความยาวคลื่นสั้นลงและผู้ฟังได้ยินเสียงมีความถี่สูงขึ้น'),
  ('physics', 'hard', 'แก๊สอุดมคติจำนวนหนึ่งถูกอัดแบบอุณหภูมิคงที่ (Isothermal) จนปริมาตรลดลงเหลือครึ่งหนึ่ง ความดันของแก๊สจะเป็นอย่างไร', '["ลดลงครึ่งหนึ่ง","คงที่เท่าเดิม","เพิ่มขึ้นเป็น 2 เท่า","เพิ่มขึ้นเป็น 4 เท่า"]'::jsonb, 2, 'ตามกฎของบอยล์ (PV = ค่าคงที่ เมื่อ T คงที่) ปริมาตรลดลงครึ่งหนึ่ง ความดันจะเพิ่มเป็น 2 เท่า'),
  ('physics', 'hard', 'อนุภาคมีประจุ q เคลื่อนที่ด้วยความเร็ว v ขนานกับทิศของสนามแม่เหล็กสม่ำเสมอ B แรงแม่เหล็กที่กระทำต่ออนุภาคมีค่าเท่าใด', '["qvB","0","qvB/2","qB/v"]'::jsonb, 1, 'แรงแม่เหล็ก F = qvB sinθ เมื่อ v ขนานกับ B จะได้ θ = 0° หรือ 180° ซึ่ง sinθ = 0 ดังนั้น F = 0'),
  ('physics', 'hard', 'หลอดไฟระบุ 220 V, 110 W เมื่อนำไปต่อกับแหล่งจ่ายไฟ 220 V ความต้านทานของไส้หลอดขณะใช้งานมีค่ากี่โอห์ม', '["2 Ω","220 Ω","440 Ω","880 Ω"]'::jsonb, 2, 'จาก P = V²/R จะได้ R = V²/P = 220² / 110 = 48,400 / 110 = 440 Ω'),
  ('chemistry', 'easy', 'สัญลักษณ์ธาตุของ "โซเดียม" (Sodium) คือข้อใด', '["So","S","Na","K"]'::jsonb, 2, 'โซเดียมใช้สัญลักษณ์ Na มาจากชื่อภาษาละตินว่า Natrium'),
  ('chemistry', 'easy', 'สารละลายที่มีค่า pH เท่ากับ 3 ที่อุณหภูมิ 25°C มีสมบัติเป็นอย่างไร', '["กรด","กลาง","เบส","เกลือเป็นกลาง"]'::jsonb, 0, 'ที่ 25°C ค่า pH < 7 เป็นกรด, pH = 7 เป็นกลาง และ pH > 7 เป็นเบส'),
  ('chemistry', 'easy', 'อนุภาคมูลฐานใดในอะตอมที่มีประจุไฟฟ้าเป็นบวก (+)', '["อิเล็กตรอน","นิวตรอน","โปรตอน","โฟตอน"]'::jsonb, 2, 'โปรตอนมีประจุบวก (+) อิเล็กตรอนมีประจุลบ (−) และนิวตรอนเป็นกลางทางไฟฟ้า'),
  ('chemistry', 'easy', 'แก๊สที่มีปริมาณมากที่สุดในอากาศรอบตัวเรา (ประมาณ 78%) คือแก๊สใด', '["ออกซิเจน (O₂)","ไนโตรเจน (N₂)","คาร์บอนไดออกไซด์ (CO₂)","อาร์กอน (Ar)"]'::jsonb, 1, 'อากาศแห้งประกอบด้วยไนโตรเจนประมาณ 78% และออกซิเจนประมาณ 21%'),
  ('chemistry', 'easy', 'การเปลี่ยนสถานะจาก "ของแข็งกลายเป็นแก๊ส" โดยไม่ผ่านสถานะของเหลว เรียกว่าอะไร', '["การหลอมเหลว","การควบแน่น","การระเหิด","การแข็งตัว"]'::jsonb, 2, 'การระเหิด (Sublimation) คือการเปลี่ยนจากของแข็งเป็นไอโดยตรง เช่น การบูรและน้ำแข็งแห้ง'),
  ('chemistry', 'easy', 'ธาตุใดต่อไปนี้อยู่ในหมู่แก๊สเฉื่อย (หมู่ 18 หรือ VIIIA)', '["คลอรีน (Cl)","นีออน (Ne)","ออกซิเจน (O)","แคลเซียม (Ca)"]'::jsonb, 1, 'นีออน (Ne) เป็นแก๊สมีสกุลในหมู่ 18 มีเวเลนซ์อิเล็กตรอนครบ 8 จึงเสถียรมาก'),
  ('chemistry', 'easy', 'เลขอะตอม (Atomic Number) ของธาตุบอกจำนวนอนุภาคใดในนิวเคลียส', '["จำนวนนิวตรอน","จำนวนโปรตอน","ผลรวมโปรตอนกับนิวตรอน","จำนวนชั้นพลังงาน"]'::jsonb, 1, 'เลขอะตอม (Z) คือจำนวนโปรตอนในนิวเคลียส ซึ่งเป็นเอกลักษณ์เฉพาะของแต่ละธาตุ'),
  ('chemistry', 'easy', 'สูตรเคมีของ "เกลือแกง" ที่ใช้ปรุงอาหารคือข้อใด', '["KCl","NaOH","NaCl","Na₂CO₃"]'::jsonb, 2, 'เกลือแกงคือ โซเดียมคลอไรด์ มีสูตรเคมีว่า NaCl'),
  ('chemistry', 'easy', 'สัญลักษณ์ธาตุ "Au" หมายถึงธาตุใด', '["เงิน (Silver)","ทองคำ (Gold)","อะลูมิเนียม (Aluminium)","ทองแดง (Copper)"]'::jsonb, 1, 'Au มาจากภาษาละติน Aurum ซึ่งหมายถึง ทองคำ ส่วนเงินคือ Ag'),
  ('chemistry', 'easy', 'โมเลกุลของน้ำ (H₂O) 1 โมเลกุล ประกอบด้วยอะตอมทั้งหมดกี่อะตอม', '["2 อะตอม","3 อะตอม","4 อะตอม","1 อะตอม"]'::jsonb, 1, 'H₂O ประกอบด้วยไฮโดรเจน 2 อะตอม และออกซิเจน 1 อะตอม รวมเป็น 3 อะตอม'),
  ('chemistry', 'medium', 'มวลโมลาร์ของกรดซัลฟิวริก (H₂SO₄) มีค่ากี่ g/mol (กำหนด H=1, S=32, O=16)', '["82 g/mol","96 g/mol","98 g/mol","100 g/mol"]'::jsonb, 2, 'H₂SO₄ = (2×1) + 32 + (4×16) = 2 + 32 + 64 = 98 g/mol'),
  ('chemistry', 'medium', 'เลขออกซิเดชันของแมงกานีส (Mn) ในด่างทับทิม (KMnO₄) มีค่าเท่าใด', '["+4","+5","+6","+7"]'::jsonb, 3, 'K = +1, O = −2 ดังนั้น (+1) + Mn + 4(−2) = 0 จะได้ Mn = +7'),
  ('chemistry', 'medium', 'สารละลายกรดแก่ HCl เข้มข้น 0.001 mol/L (10⁻³ M) มีค่า pH เท่าใด', '["1","2","3","11"]'::jsonb, 2, 'HCl แตกตัว 100% ได้ [H⁺] = 10⁻³ M ดังนั้น pH = −log(10⁻³) = 3'),
  ('chemistry', 'medium', 'ละลายตัวถูกละลาย 0.5 mol ในสารละลายปริมาตร 250 mL ความเข้มข้นเป็นกี่โมลาร์ (M)', '["0.5 M","1.0 M","2.0 M","4.0 M"]'::jsonb, 2, 'M = n / V(ลิตร) = 0.5 / 0.25 = 2.0 M'),
  ('chemistry', 'medium', 'อะตอมที่เป็น "ไอโซโทป" (Isotopes) กัน จะมีลักษณะตามข้อใด', '["โปรตอนเท่ากัน แต่นิวตรอนต่างกัน","นิวตรอนเท่ากัน แต่โปรตอนต่างกัน","เลขมวลเท่ากัน แต่เลขอะตอมต่างกัน","อิเล็กตรอนต่างกัน แต่เลขมวลเท่ากัน"]'::jsonb, 0, 'ไอโซโทปคืออะตอมของธาตุเดียวกัน มีจำนวนโปรตอนเท่ากัน แต่มีจำนวนนิวตรอนต่างกัน เช่น ¹²C และ ¹⁴C'),
  ('chemistry', 'medium', 'สารประกอบใดต่อไปนี้เกิดจาก "พันธะไอออนิก" (Ionic Bond)', '["CO₂","CH₄","MgO","NH₃"]'::jsonb, 2, 'MgO เกิดจากโลหะ (Mg) ให้อิเล็กตรอนแก่อโลหะ (O) จึงเป็นพันธะไอออนิก ส่วนตัวเลือกอื่นเป็นโคเวเลนต์'),
  ('chemistry', 'medium', 'สารประกอบไฮโดรคาร์บอนประเภท "แอลเคน" (Alkane) แบบโซ่เปิดมีสูตรทั่วไปคือข้อใด', '["CₙH₂ₙ","CₙH₂ₙ₊₂","CₙH₂ₙ₋₂","CₙHₙ"]'::jsonb, 1, 'แอลเคนเป็นไฮโดรคาร์บอนอิ่มตัวที่มีแต่พันธะเดี่ยว สูตรทั่วไปคือ CₙH₂ₙ₊₂ เช่น CH₄, C₂H₆'),
  ('chemistry', 'medium', 'ที่ภาวะ STP (0°C, 1 atm) แก๊สอุดมคติ 1 โมล จะมีปริมาตรเท่ากับข้อใด', '["11.2 L","22.4 L","24.5 L","44.8 L"]'::jsonb, 1, 'ปริมาตรต่อโมลของแก๊สที่ภาวะ STP (0°C, 1 atm) คือ 22.4 ลิตร'),
  ('chemistry', 'medium', 'ค่าคงที่อาโวกาโดร (Avogadro''s Number) แสดงจำนวนอนุภาคในสาร 1 โมล มีค่าเท่าใด', '["6.02 × 10²⁰","6.02 × 10²³","3.01 × 10²³","1.60 × 10⁻¹⁹"]'::jsonb, 1, 'สาร 1 โมลมีจำนวนอนุภาคเท่ากับ 6.02 × 10²³ อนุภาคเสมอ'),
  ('chemistry', 'medium', 'ปฏิกิริยาเคมีแบบ "คายความร้อน" (Exothermic) มีเครื่องหมายของ ΔH เป็นอย่างไร', '["ΔH > 0 (บวก)","ΔH < 0 (ลบ)","ΔH = 0","ไม่สามารถระบุได้"]'::jsonb, 1, 'ปฏิกิริยาคายความร้อนปล่อยพลังงานสู่สิ่งแวดล้อม ทำให้พลังงานของผลิตภัณฑ์ต่ำกว่าสารตั้งต้น จึงมี ΔH < 0'),
  ('chemistry', 'hard', 'รูปร่างโมเลกุลของแอมโมเนีย (NH₃) ตามทฤษฎี VSEPR เป็นแบบใด', '["สามเหลี่ยมแบนราบ","ทรงสี่หน้า","พีระมิดฐานสามเหลี่ยม","มุมงอ"]'::jsonb, 2, 'ไนโตรเจนใน NH₃ มีพันธะ 3 คู่ และอิเล็กตรอนคู่โดดเดี่ยว 1 คู่ (AX₃E) จึงมีรูปร่างพีระมิดฐานสามเหลี่ยม'),
  ('chemistry', 'hard', 'อะตอมกลางคาร์บอน (C) ในโมเลกุล CO₂ เกิดไฮบริไดเซชัน (Hybridization) ชนิดใด', '["sp","sp²","sp³","sp³d"]'::jsonb, 0, 'คาร์บอนใน O=C=O มีพันธะซิกมา 2 พันธะและไม่มีคู่โดดเดี่ยว จึงเป็นไฮบริไดเซชันแบบ sp (เส้นตรง)'),
  ('chemistry', 'hard', 'สำหรับปฏิกิริยาสมดุล N₂(g) + 3H₂(g) ⇌ 2NH₃(g) ถ้าเพิ่มความดันที่อุณหภูมิคงที่ สมดุลจะปรับตัวไปทางใด', '["ไปข้างหน้า (เกิด NH₃ มากขึ้น)","ย้อนกลับ (เกิด N₂ และ H₂ มากขึ้น)","ไม่เปลี่ยนแปลงสมดุล","ปฏิกิริยาหยุดลงทันที"]'::jsonb, 0, 'ตามหลักเลอชาเตอลิเอ การเพิ่มความดันทำให้สมดุลเลื่อนไปด้านที่มีจำนวนโมลแก๊สน้อยกว่า (4 โมล → 2 โมล)'),
  ('chemistry', 'hard', 'การจัดเรียงอิเล็กตรอนในสถานะพื้นของโครเมียม (Cr, Z = 24) ข้อใดถูกต้อง', '["[Ar] 3d⁴ 4s²","[Ar] 3d⁵ 4s¹","[Ar] 3d⁶ 4s⁰","[Ar] 3d³ 4s² 4p¹"]'::jsonb, 1, 'โครเมียมจัดเรียงเป็น [Ar] 3d⁵ 4s¹ เพื่อให้ระดับย่อย 3d บรรจุครึ่ง (Half-filled) ซึ่งมีความเสถียรมากกว่า'),
  ('chemistry', 'hard', 'ในเซลล์ไฟฟ้าเคมี (ทั้งกัลวานิกและอิเล็กโทรไลต์) ปฏิกิริยา "ออกซิเดชัน" (จ่ายอิเล็กตรอน) เกิดขึ้นที่ขั้วใดเสมอ', '["ขั้วแคโทด (Cathode)","ขั้วแอโนด (Anode)","สะพานเกลือ","ขั้วบวกเสมอ"]'::jsonb, 1, 'ออกซิเดชันเกิดที่ขั้วแอโนด (Anode) เสมอ ส่วนรีดักชันเกิดที่ขั้วแคโทด (Cathode) เสมอ'),
  ('chemistry', 'hard', 'ถ้าปฏิกิริยาหนึ่งเมื่อเพิ่มความเข้มข้น [A] เป็น 2 เท่า ทำให้อัตราการเกิดปฏิกิริยาเพิ่มขึ้นเป็น 4 เท่า อันดับของปฏิกิริยาเทียบกับ A คือข้อใด', '["อันดับ 0","อันดับ 1","อันดับ 2","อันดับ 4"]'::jsonb, 2, 'Rate ∝ [A]ˣ เมื่อ 2ˣ = 4 จะได้ x = 2 จึงเป็นปฏิกิริยาอันดับ 2 เทียบกับสาร A'),
  ('chemistry', 'hard', 'สารละลายบัฟเฟอร์กรดอ่อนที่ความเข้มข้น [HA] เท่ากับ [A⁻] พอดี จะมีค่า pH เท่ากับข้อใด', '["pH = 7","pH = pKa","pH = 14 − pKa","pH = 2 × pKa"]'::jsonb, 1, 'จากสมการ Henderson–Hasselbalch: pH = pKa + log([A⁻]/[HA]) เมื่อ [A⁻]=[HA] จะได้ log(1) = 0 ดังนั้น pH = pKa'),
  ('chemistry', 'hard', 'ปฏิกิริยาเคมีจะเกิดขึ้นได้เอง (Spontaneous) ที่อุณหภูมิและความดันคงที่เมื่อค่าพลังงานอิสระกิบส์ (ΔG) เป็นอย่างไร', '["ΔG > 0","ΔG = 0","ΔG < 0","ΔG = ΔH"]'::jsonb, 2, 'จาก ΔG = ΔH − TΔS ปฏิกิริยาเกิดได้เองเมื่อ ΔG < 0 และอยู่ที่สมดุลเมื่อ ΔG = 0'),
  ('chemistry', 'hard', 'ระดับพลังงานหลักที่ n = 3 สามารถบรรจุอิเล็กตรอนได้สูงสุดกี่ตัว', '["8 ตัว","10 ตัว","18 ตัว","32 ตัว"]'::jsonb, 2, 'จำนวนอิเล็กตรอนสูงสุดในระดับพลังงานหลัก n คือ 2n² สำหรับ n = 3 จะได้ 2(3²) = 18 ตัว (3s, 3p, 3d)'),
  ('chemistry', 'hard', 'เมื่อเติมตัวถูกละลายที่ไม่ระเหยลงในน้ำบริสุทธิ์ สมบัติคอลลิเกทีฟของสารละลายจะเปลี่ยนไปอย่างไร', '["จุดเดือดสูงขึ้น และจุดเยือกแข็งต่ำลง","จุดเดือดต่ำลง และจุดเยือกแข็งสูงขึ้น","จุดเดือดและจุดเยือกแข็งสูงขึ้นทั้งคู่","จุดเดือดและจุดเยือกแข็งไม่เปลี่ยนแปลง"]'::jsonb, 0, 'ตัวถูกละลายที่ไม่ระเหยทำให้ความดันไอลดลง ส่งผลให้จุดเดือดสูงขึ้น (Boiling point elevation) และจุดเยือกแข็งต่ำลง'),
  ('biology', 'easy', 'ออร์แกเนลล์ใดทำหน้าที่สร้างพลังงาน (ATP) หลักให้กับเซลล์ จนได้รับฉายาว่า "โรงไฟฟ้าของเซลล์"', '["ไรโบโซม","ไมโทคอนเดรีย","กอลจิบอดี","ไลโซโซม"]'::jsonb, 1, 'ไมโทคอนเดรีย (Mitochondria) เป็นแหล่งหายใจระดับเซลล์แบบใช้ออกซิเจนเพื่อสร้างพลังงาน ATP'),
  ('biology', 'easy', 'กระบวนการสังเคราะห์ด้วยแสงของพืชเกิดขึ้นที่ออร์แกเนลล์ใด', '["คลอโรพลาสต์","แวคิวโอล","นิวเคลียส","เซนทริโอล"]'::jsonb, 0, 'คลอโรพลาสต์มีรงควัตถุคลอโรฟิลล์สำหรับดูดกลืนพลังงานแสงมาสร้างอาหาร'),
  ('biology', 'easy', 'เซลล์ร่างกายปกติของมนุษย์มีจำนวนโครโมโซมทั้งหมดกี่แท่ง', '["23 แท่ง","44 แท่ง","46 แท่ง","48 แท่ง"]'::jsonb, 2, 'เซลล์ร่างกายมนุษย์มีโครโมโซม 46 แท่ง (23 คู่) ส่วนเซลล์สืบพันธุ์มี 23 แท่ง'),
  ('biology', 'easy', 'เนื้อเยื่อลำเลียงใดในพืชทำหน้าที่ลำเลียง "น้ำและแร่ธาตุ" จากรากขึ้นสู่ลำต้นและใบ', '["โฟลเอ็ม (Phloem)","ไซเล็ม (Xylem)","แคมเบียม (Cambium)","เอพิเดอร์มิส"]'::jsonb, 1, 'ไซเล็ม (Xylem) ลำเลียงน้ำและแร่ธาตุ ส่วนโฟลเอ็ม (Phloem) ลำเลียงอาหาร (น้ำตาลซูโครส)'),
  ('biology', 'easy', 'โปรตีนสีแดงในเม็ดเลือดแดงที่ทำหน้าที่จับและลำเลียงแก๊สออกซิเจนคือสารใด', '["อินซูลิน","ฮีโมโกลบิน","คอลลาเจน","เคราติน"]'::jsonb, 1, 'ฮีโมโกลบิน (Hemoglobin) มีธาตุเหล็ก (Fe) เป็นองค์ประกอบ ช่วยจับออกซิเจนจากปอดส่งไปทั่วร่างกาย'),
  ('biology', 'easy', 'หัวใจของมนุษย์แบ่งออกเป็นทั้งหมดกี่ห้อง', '["2 ห้อง","3 ห้อง","4 ห้อง","5 ห้อง"]'::jsonb, 2, 'หัวใจมนุษย์มี 4 ห้อง ได้แก่ ห้องบนซ้าย บนขวา ล่างซ้าย และล่างขวา แยกเลือดดำกับเลือดแดงชัดเจน'),
  ('biology', 'easy', 'เอนไซม์ "อะไมเลส" (Amylase) ในน้ำลายทำหน้าที่ย่อยสารอาหารประเภทใดเป็นหลัก', '["โปรตีน","ไขมัน","แป้ง (คาร์โบไฮเดรต)","วิตามิน"]'::jsonb, 2, 'อะไมเลสในน้ำลายย่อยแป้งให้มีโมเลกุลเล็กลงเป็นน้ำตาลมอลโทสและเดกซ์ทริน'),
  ('biology', 'easy', 'โครงสร้างใดพบได้ใน "เซลล์พืช" แต่ไม่พบใน "เซลล์สัตว์"', '["เยื่อหุ้มเซลล์","ผนังเซลล์ (Cell Wall)","ไรโบโซม","ไซโทพลาซึม"]'::jsonb, 1, 'เซลล์พืชมีผนังเซลล์ที่ทำจากเซลลูโลสช่วยคงรูปร่างและให้ความแข็งแรง ส่วนเซลล์สัตว์ไม่มีผนังเซลล์'),
  ('biology', 'easy', 'ออร์แกเนลล์ใดทำหน้าที่สังเคราะห์โปรตีนภายในเซลล์', '["ไรโบโซม (Ribosome)","ไลโซโซม","แวคิวโอล","เพอรอกซิโซม"]'::jsonb, 0, 'ไรโบโซมทำหน้าที่แปลรหัสจาก mRNA เพื่อนำกรดอะมิโนมาต่อกันเป็นสายโปรตีน'),
  ('biology', 'easy', 'โมเลกุลสารพันธุกรรมหลักที่มีโครงสร้างเป็นเกลียวคู่ (Double Helix) คือข้อใด', '["ATP","DNA","tRNA","กลูโคส"]'::jsonb, 1, 'DNA (Deoxyribonucleic acid) มีโครงสร้างเป็นพอลินิวคลีโอไทด์ 2 สายพันกันเป็นเกลียวคู่'),
  ('biology', 'medium', 'การแบ่งเซลล์แบบ "ไมโอซิส" (Meiosis) จากเซลล์ตั้งต้น 1 เซลล์ (2n) จะได้เซลล์ลูกกี่เซลล์และมีโครโมโซมกี่ชุด', '["2 เซลล์, โครโมโซม 2n","2 เซลล์, โครโมโซม n","4 เซลล์, โครโมโซม n","4 เซลล์, โครโมโซม 2n"]'::jsonb, 2, 'ไมโอซิสแบ่งนิวเคลียส 2 ครั้ง ได้เซลล์สืบพันธุ์ 4 เซลล์ แต่ละเซลล์มีโครโมโซมลดลงครึ่งหนึ่ง (n)'),
  ('biology', 'medium', 'ฮอร์โมน "อินซูลิน" (Insulin) ที่ช่วยลดระดับน้ำตาลในเลือดถูกสร้างจากอวัยวะใด', '["ตับ","ตับอ่อน (เบตาเซลล์)","ต่อมไทรอยด์","ต่อมหมวกไต"]'::jsonb, 1, 'เบตาเซลล์ในไอส์เลตส์ออฟแลงเกอร์ฮานส์ของตับอ่อนสร้างอินซูลินเพื่อกระตุ้นการเก็บกลูโคสเข้าเซลล์และตับ'),
  ('biology', 'medium', 'หน่วยย่อยที่ทำหน้าที่กรองของเสียและสร้างปัสสาวะภายในไตเรียกว่าอะไร', '["แอลวีโอลัส (Alveolus)","เนฟรอน (Nephron)","นิวรอน (Neuron)","วิลลัส (Villus)"]'::jsonb, 1, 'เนฟรอน (หน่วยไต) ทำหน้าที่กรองเลือด ดูดกลับสารที่มีประโยชน์ และขับของเสียออกเป็นน้ำปัสสาวะ'),
  ('biology', 'medium', 'ในระบบหมู่เลือด ABO บุคคลที่มีเลือดหมู่ใดเป็นผู้รับเลือดสากล (รับเม็ดเลือดแดงได้จากทุกหมู่ ABO)', '["หมู่ O","หมู่ A","หมู่ B","หมู่ AB"]'::jsonb, 3, 'หมู่เลือด AB ไม่มีแอนติบอดี anti-A และ anti-B ในพลาสมา จึงรับเม็ดเลือดแดงจากหมู่ A, B, AB และ O ได้'),
  ('biology', 'medium', 'ผสมพันธุ์ถั่วลันเตาที่มีจีโนไทป์พันธุ์ทางทั้งคู่ (Aa × Aa) โดย A เด่นสมบูรณ์ต่อ a อัตราส่วนฟีโนไทป์ของลูก (เด่น : ด้อย) เป็นเท่าใด', '["1 : 1","2 : 1","3 : 1","1 : 2 : 1"]'::jsonb, 2, 'Aa × Aa ได้จีโนไทป์ AA : Aa : aa = 1 : 2 : 1 จึงแสดงฟีโนไทป์ลักษณะเด่นต่อด้อยเท่ากับ 3 : 1'),
  ('biology', 'medium', 'ปฏิกิริยาแสง (Light Reaction) ของการสังเคราะห์ด้วยแสงเกิดขึ้นที่บริเวณใดของคลอโรพลาสต์', '["สโตรมา (Stroma)","เยื่อหุ้มไทลาคอยด์ (Thylakoid)","เยื่อหุ้มชั้นนอก","ไซโทซอล"]'::jsonb, 1, 'ปฏิกิริยาแสงเกิดที่เยื่อไทลาคอยด์ (สร้าง ATP, NADPH, O₂) ส่วนวัฏจักรคัลวินเกิดที่สโตรมา'),
  ('biology', 'medium', 'ระบบประสาทอัตโนวัติส่วนใดที่ทำงานเด่นเมื่อร่างกายตื่นเต้น ตกใจ หรือต้องสู้/หนี (Fight-or-Flight)', '["ซิมพาเทติก (Sympathetic)","พาราซิมพาเทติก","ระบบประสาทโซมาติก","สมองน้อย (Cerebellum)"]'::jsonb, 0, 'ซิมพาเทติกกระตุ้นให้หัวใจเต้นเร็ว ม่านตาขยาย และหลอดลมขยาย ส่วนพาราซิมพาเทติกทำงานขณะพักผ่อน'),
  ('biology', 'medium', 'หากนำเซลล์เม็ดเลือดแดงไปแช่ในสารละลายที่เข้มข้นกว่าภายในเซลล์มาก (Hypertonic Solution) เซลล์จะเป็นอย่างไร', '["เซลล์เต่งและแตก","เซลล์เหี่ยวลง","เซลล์ไม่เปลี่ยนแปลง","เซลล์แบ่งตัวเร็วขึ้น"]'::jsonb, 1, 'น้ำจะออสโมซิสออกจากเซลล์ไปยังสารละลายที่มีความเข้มข้นสูงกว่า ทำให้เซลล์เม็ดเลือดแดงเหี่ยว'),
  ('biology', 'medium', 'กรดนิวคลีอิกชนิดใดที่นำรหัสพันธุกรรมจาก DNA ในนิวเคลียสออกไปยังไรโบโซมเพื่อสร้างโปรตีน', '["mRNA","tRNA","rRNA","cDNA"]'::jsonb, 0, 'mRNA (Messenger RNA) ทำหน้าที่คัดลอกและนำลำดับรหัสเบส (Codon) ไปยังไรโบโซมเพื่อแปลรหัส'),
  ('biology', 'medium', 'เบสไนโตรเจนชนิดใดที่พบใน RNA แต่ไม่พบใน DNA', '["อะดีนีน (A)","กัวนีน (G)","ไซโทซีน (C)","ยูราซิล (U)"]'::jsonb, 3, 'RNA ใช้เบสยูราซิล (U) แทนไทมีน (T) ที่พบใน DNA'),
  ('biology', 'hard', 'ถ้าสายแม่แบบ DNA (Template Strand) มีลำดับเบส 3′-TAC-5′ ลำดับเบสของ mRNA ที่ถอดรหัสได้คือข้อใด', '["5′-ATG-3′","5′-AUG-3′","3′-AUG-5′","5′-UAC-3′"]'::jsonb, 1, 'mRNA สังเคราะห์ในทิศ 5′→3′ คู่สมกับแม่แบบ 3′→5′ โดย T↔A, A↔U, C↔G ได้ 5′-AUG-3′ (Start Codon)'),
  ('biology', 'hard', 'วัฏจักรเครบส์ (Krebs Cycle) ในการหายใจระดับเซลล์ของยูแคริโอตเกิดขึ้นที่บริเวณใด', '["ไซโทซอล","เมทริกซ์ของไมโทคอนเดรีย","ช่องว่างระหว่างเยื่อหุ้มไมโทคอนเดรีย","นิวคลีโอลัส"]'::jsonb, 1, 'ไกลโคไลซิสเกิดในไซโทซอล ส่วนวัฏจักรเครบส์เกิดในเมทริกซ์ (Matrix) ของไมโทคอนเดรีย'),
  ('biology', 'hard', 'เอนไซม์หลักที่ทำหน้าที่ตรึงแก๊ส CO₂ เข้ากับสาร RuBP ในวัฏจักรคัลวิน (Calvin Cycle) คือเอนไซม์ใด', '["DNA Polymerase","RuBisCO","Catalase","Ligase"]'::jsonb, 1, 'RuBisCO (Ribulose-1,5-bisphosphate carboxylase/oxygenase) เป็นเอนไซม์ตรึง CO₂ ในวัฏจักรคัลวิน'),
  ('biology', 'hard', 'ในช่วง Depolarization ของการเกิดกระแสประสาท (Action Potential) เกิดเหตุการณ์ใดที่เยื่อหุ้มแอกซอน', '["ช่อง Na⁺ เปิดออก ทำให้ Na⁺ ไหลเข้าสู่เซลล์อย่างรวดเร็ว","ช่อง K⁺ เปิดออก ทำให้ K⁺ ไหลเข้าสู่เซลล์","ช่อง Cl⁻ เปิดออก ทำให้ศักย์ไฟฟ้าเป็นลบมากขึ้น","ปั๊ม Na⁺/K⁺ หยุดทำงานถาวร"]'::jsonb, 0, 'เมื่อถูกกระตุ้นถึงระดับ Threshold ช่อง Na⁺ แบบเปิดตามศักย์ไฟฟ้าจะเปิด ทำให้ Na⁺ พุ่งเข้าเซลล์ ศักย์ไฟฟ้ายกระดับเป็นบวก'),
  ('biology', 'hard', 'ในประชากรที่อยู่ในสมดุลฮาร์ดี-ไวน์เบิร์ก พบผู้มีลักษณะด้อย (aa) ร้อยละ 4 (q² = 0.04) ความถี่ของพาหะ (2pq) มีค่าเท่าใด', '["0.16","0.20","0.32","0.64"]'::jsonb, 2, 'จาก q² = 0.04 ได้ q = 0.2 ดังนั้น p = 1 − 0.2 = 0.8 ความถี่พาหะ 2pq = 2(0.8)(0.2) = 0.32'),
  ('biology', 'hard', 'ปรากฏการณ์ Crossing Over (การแลกเปลี่ยนชิ้นส่วนโครมาทิด) เพื่อเพิ่มความหลากหลายทางพันธุกรรมเกิดในระยะใดของการแบ่งเซลล์', '["Prophase ของไมโทซิส","Prophase I ของไมโอซิส","Metaphase II ของไมโอซิส","Anaphase I ของไมโอซิส"]'::jsonb, 1, 'Crossing Over เกิดระหว่างโฮโมโลกัสโครโมโซมที่มาเข้าคู่กันในระยะ Prophase I ของการแบ่งแบบไมโอซิส'),
  ('biology', 'hard', 'ชิ้นส่วนสาย DNA สั้นๆ ที่ถูกสังเคราะห์ไม่ต่อเนื่องบนสายตาม (Lagging Strand) ระหว่างการจำลอง DNA เรียกว่าอะไร', '["Intron","Okazaki Fragments","Telomere","Promoter"]'::jsonb, 1, 'เนื่องจาก DNA polymerase สังเคราะห์ได้เฉพาะทิศ 5′→3′ สาย Lagging จึงเกิดเป็นท่อนสั้นๆ เรียกว่า Okazaki fragments แล้วเชื่อมด้วย DNA ligase'),
  ('biology', 'hard', 'พลาสมาเซลล์ (Plasma Cell) ที่ทำหน้าที่หลั่งแอนติบอดีเพื่อกำจัดเชื้อโรค พัฒนามาจากเซลล์เม็ดเลือดขาวชนิดใด', '["นิวโทรฟิล (Neutrophil)","บี-ลิมโฟไซต์ (B-Lymphocyte)","ที-เซลล์ผู้ทำลาย (Cytotoxic T-cell)","เบโซฟิล (Basophil)"]'::jsonb, 1, 'เมื่อ B-cell ถูกกระตุ้นด้วยแอนติเจน จะแบ่งตัวและพัฒนาเป็น Plasma cell เพื่อสร้างแอนติบอดีจำเพาะ'),
  ('biology', 'hard', 'พืช C₄ (เช่น ข้าวโพด อ้อย) ลดการเกิดโฟโตเรสไพเรชันได้ดีกว่าพืช C₃ เพราะใช้เอนไซม์ใดช่วยตรึง CO₂ ครั้งแรกในเซลล์มีโซฟิลล์', '["PEP Carboxylase","Hexokinase","ATP Synthase","Reverse Transcriptase"]'::jsonb, 0, 'PEP Carboxylase จับ CO₂ ได้ดีมากและไม่จับ O₂ จึงตรึง CO₂ เป็นสาร 4 คาร์บอนแล้วส่งเข้าเซลล์บันเดิลชีทได้อย่างมีประสิทธิภาพ'),
  ('biology', 'hard', 'ในระบบควบคุมยีน Lac Operon ของแบคทีเรีย E. coli เมื่อมีน้ำตาลแล็กโทสอยู่ในสิ่งแวดล้อม จะเกิดผลอย่างไร', '["โปรตีน Repressor จับ Operator แน่นขึ้นและปิดการถอดรหัส","Allolactose จับกับ Repressor ทำให้หลุดจาก Operator และเกิดการถอดรหัสยีนย่อยแล็กโทส","RNA Polymerase ถูกทำลายทันที","แบคทีเรียหยุดสร้างเอนไซม์ทุกชนิด"]'::jsonb, 1, 'อนุพันธ์ของแล็กโทส (Allolactose) จะจับกับ Repressor ทำให้เปลี่ยนรูปร่างและหลุดออกจาก Operator เปิดทางให้ RNA Polymerase ถอดรหัสได้')
ON CONFLICT (subject, difficulty, question) DO NOTHING;
