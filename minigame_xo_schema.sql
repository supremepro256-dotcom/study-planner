-- ============================================================================
-- Study Planner — Mini Game XO (Real-time Multiplayer) & Credits Schema
-- 100% Idempotent: สามารถก๊อปปี้ไปกด Run ใน Supabase SQL Editor ได้ทันทีโดยไม่ติด Error ซ้ำ
-- ครอบคลุม:
--   1. เพิ่มคอลัมน์ credits (integer, default 20) ใน public.profiles + อัปเดตบัญชีเดิมทุกบัญชี
--   2. สร้างตาราง public.xo_games สำหรับจับคู่และเล่นเกม XO แบบ Real-time
--   3. ตั้งค่า RLS Policies และ Atomic RPC Functions (หักเครดิต/จ่ายรางวัล/คืนเงินเสมอ/หมดเวลา)
--   4. เปิด Supabase Realtime สำหรับตาราง xo_games และ profiles
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ----------------------------------------------------------------------------
-- 1. ระบบหน่วยเงิน "เครดิต" (Credits) ในตาราง public.profiles (ค่าเริ่มต้น 20 เครดิต)
-- ----------------------------------------------------------------------------
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS credits integer NOT NULL DEFAULT 20;

-- เพิ่ม constraint ป้องกันเครดิตติดลบ (ปลอดภัยเมื่อรันซ้ำ)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'profiles_credits_non_negative'
      AND conrelid = 'public.profiles'::regclass
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_credits_non_negative CHECK (credits >= 0);
  END IF;
END $$;

-- ให้แน่ใจว่าทุกบัญชีเดิมที่ยังไม่มีค่า (NULL) ได้รับ 20 เครดิต
UPDATE public.profiles
SET credits = 20
WHERE credits IS NULL;

-- ----------------------------------------------------------------------------
-- 2. สร้างตาราง public.xo_games สำหรับเกม XO แบบจับคู่ Real-time + ตัวคูณ 5 ระดับ
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.xo_games (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  player_x_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  player_o_id uuid REFERENCES auth.users (id) ON DELETE CASCADE,
  multiplier integer NOT NULL DEFAULT 1 CHECK (multiplier IN (1, 2, 3, 5, 10)),
  stake integer NOT NULL DEFAULT 5 CHECK (stake > 0),
  payout integer NOT NULL DEFAULT 10 CHECK (payout > 0),
  board text[] NOT NULL DEFAULT ARRAY['','','','','','','','','']::text[],
  current_turn text NOT NULL DEFAULT 'X' CHECK (current_turn IN ('X', 'O')),
  status text NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting', 'playing', 'finished', 'cancelled')),
  winner_id uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  winner_symbol text CHECK (winner_symbol IN ('X', 'O', 'DRAW')),
  end_reason text CHECK (end_reason IN ('win', 'draw', 'timeout', 'forfeit', 'cancelled')),
  turn_timeout_seconds integer NOT NULL DEFAULT 10 CHECK (turn_timeout_seconds > 0),
  turn_started_at timestamptz,
  move_count integer NOT NULL DEFAULT 0,
  credits_deducted boolean NOT NULL DEFAULT false,
  settled boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz
);

CREATE INDEX IF NOT EXISTS idx_xo_games_waiting_multiplier
  ON public.xo_games (status, multiplier, created_at)
  WHERE status = 'waiting';

CREATE INDEX IF NOT EXISTS idx_xo_games_player_x
  ON public.xo_games (player_x_id, status, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_xo_games_player_o
  ON public.xo_games (player_o_id, status, updated_at DESC);

-- Trigger อัปเดต updated_at อัตโนมัติ
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_xo_games_updated_at ON public.xo_games;
CREATE TRIGGER trg_xo_games_updated_at
  BEFORE UPDATE ON public.xo_games
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 3. ตั้งค่า Row Level Security (RLS) สำหรับตาราง public.xo_games
-- ----------------------------------------------------------------------------
ALTER TABLE public.xo_games ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "xo_games_select_policy" ON public.xo_games;
CREATE POLICY "xo_games_select_policy"
  ON public.xo_games
  FOR SELECT
  TO authenticated
  USING (
    status = 'waiting'
    OR auth.uid() = player_x_id
    OR auth.uid() = player_o_id
  );

DROP POLICY IF EXISTS "xo_games_insert_policy" ON public.xo_games;
CREATE POLICY "xo_games_insert_policy"
  ON public.xo_games
  FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = player_x_id);

DROP POLICY IF EXISTS "xo_games_update_policy" ON public.xo_games;
CREATE POLICY "xo_games_update_policy"
  ON public.xo_games
  FOR UPDATE
  TO authenticated
  USING (
    status = 'waiting'
    OR auth.uid() = player_x_id
    OR auth.uid() = player_o_id
  )
  WITH CHECK (
    auth.uid() = player_x_id
    OR auth.uid() = player_o_id
  );

DROP POLICY IF EXISTS "xo_games_delete_policy" ON public.xo_games;
CREATE POLICY "xo_games_delete_policy"
  ON public.xo_games
  FOR DELETE
  TO authenticated
  USING (auth.uid() = player_x_id AND status = 'waiting');

-- ----------------------------------------------------------------------------
-- 4. Atomic RPC Functions (จับคู่, ยกเลิกค้นหา, เดินหมาก, หมดเวลา 20 วิ, ยอมแพ้)
--    ใช้ SECURITY DEFINER + Row Locking เพื่อให้หักเครดิต/จ่ายรางวัล/คืนเครดิตแม่นยำ 100%
-- ----------------------------------------------------------------------------

-- 4.1 ค้นหาคู่แข่งในระดับตัวคูณเดียวกัน หรือสร้างห้องรอ (หักเครดิตทั้ง 2 ฝั่งเมื่อจับคู่สำเร็จ)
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

  -- หากกำลังอยู่ในแมตช์ที่เล่นอยู่แล้ว ให้คืนห้องนั้นทันที
  SELECT * INTO v_existing_active
  FROM public.xo_games
  WHERE status = 'playing'
    AND (player_x_id = v_uid OR player_o_id = v_uid)
  ORDER BY updated_at DESC
  LIMIT 1;

  IF FOUND THEN
    RETURN v_existing_active;
  END IF;

  -- ยกเลิกห้องรอเก่าของตัวเอง (ถ้ามี) เพื่อไม่ให้สร้างห้องซ้อน
  UPDATE public.xo_games
  SET status = 'cancelled',
      end_reason = 'cancelled',
      finished_at = now()
  WHERE player_x_id = v_uid
    AND status = 'waiting';

  -- ตรวจเครดิตของตัวเองก่อน
  SELECT credits INTO v_my_credits
  FROM public.profiles
  WHERE id = v_uid;

  IF v_my_credits IS NULL OR v_my_credits < v_stake THEN
    RAISE EXCEPTION 'INSUFFICIENT_CREDITS';
  END IF;

  -- วนหาห้องรอที่เลือกตัวคูณเดียวกัน (และอัปเดตภายใน 10 นาทีล่าสุด)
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

    -- ล็อกโปรไฟล์ทั้งสองฝั่งตามลำดับ id เพื่อป้องกัน deadlock
    PERFORM id FROM public.profiles
    WHERE id IN (v_waiting.player_x_id, v_uid)
    ORDER BY id
    FOR UPDATE;

    SELECT credits INTO v_opp_credits FROM public.profiles WHERE id = v_waiting.player_x_id;
    SELECT credits INTO v_my_credits FROM public.profiles WHERE id = v_uid;

    IF v_my_credits IS NULL OR v_my_credits < v_stake THEN
      RAISE EXCEPTION 'INSUFFICIENT_CREDITS';
    END IF;

    -- หากเจ้าของห้องรอเครดิตไม่พอแล้ว ให้ยกเลิกห้องนั้นแล้วหาห้องถัดไป
    IF v_opp_credits IS NULL OR v_opp_credits < v_stake THEN
      UPDATE public.xo_games
      SET status = 'cancelled',
          end_reason = 'cancelled',
          finished_at = now()
      WHERE id = v_waiting.id;
      CONTINUE;
    END IF;

    -- หักเครดิตทั้งสองฝั่งพร้อมกันทันทีที่จับคู่สำเร็จ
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

  -- ยังไม่มีคู่แข่งที่เลือกตัวคูณเดียวกัน -> สร้างห้องรอใหม่ (ยังไม่หักเครดิตจนกว่าจะจับคู่สำเร็จ)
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

-- 4.2 ยกเลิกการค้นหาคู่แข่ง (เฉพาะห้องที่ยังรออยู่)
DROP FUNCTION IF EXISTS public.xo_cancel_matchmaking(uuid);
CREATE OR REPLACE FUNCTION public.xo_cancel_matchmaking(p_game_id uuid)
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

  UPDATE public.xo_games
  SET status = 'cancelled',
      end_reason = 'cancelled',
      finished_at = now()
  WHERE id = p_game_id
    AND player_x_id = v_uid
    AND status = 'waiting';

  GET DIAGNOSTICS v_updated = ROW_COUNT;
  RETURN v_updated > 0;
END;
$$;

-- 4.3 เดินหมาก XO + ตรวจชนะ/เสมอ + จ่ายรางวัลหรือคืนเครดิตแบบ Atomic
DROP FUNCTION IF EXISTS public.xo_make_move(uuid, integer);
CREATE OR REPLACE FUNCTION public.xo_make_move(p_game_id uuid, p_cell integer)
RETURNS public.xo_games
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_game public.xo_games;
  v_board text[];
  v_symbol text;
  v_next_turn text;
  v_is_win boolean := false;
  v_is_draw boolean := false;
  v_updated public.xo_games;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'NOT_AUTHENTICATED';
  END IF;

  IF p_cell < 0 OR p_cell > 8 THEN
    RAISE EXCEPTION 'INVALID_CELL';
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

  -- ตรวจสิทธิ์ว่าเป็นตาเดินของผู้เล่นคนนี้จริงหรือไม่
  IF v_game.current_turn = 'X' AND v_game.player_x_id = v_uid THEN
    v_symbol := 'X';
    v_next_turn := 'O';
  ELSIF v_game.current_turn = 'O' AND v_game.player_o_id = v_uid THEN
    v_symbol := 'O';
    v_next_turn := 'X';
  ELSE
    RAISE EXCEPTION 'NOT_YOUR_TURN';
  END IF;

  v_board := v_game.board;

  -- PostgreSQL array เป็น 1-indexed (p_cell 0..8 -> index 1..9)
  IF v_board[p_cell + 1] <> '' THEN
    RAISE EXCEPTION 'CELL_OCCUPIED';
  END IF;

  v_board[p_cell + 1] := v_symbol;

  -- ตรวจสอบเงื่อนไขชนะทั้ง 8 แนว
  v_is_win := (
    (v_board[1] = v_symbol AND v_board[2] = v_symbol AND v_board[3] = v_symbol) OR
    (v_board[4] = v_symbol AND v_board[5] = v_symbol AND v_board[6] = v_symbol) OR
    (v_board[7] = v_symbol AND v_board[8] = v_symbol AND v_board[9] = v_symbol) OR
    (v_board[1] = v_symbol AND v_board[4] = v_symbol AND v_board[7] = v_symbol) OR
    (v_board[2] = v_symbol AND v_board[5] = v_symbol AND v_board[8] = v_symbol) OR
    (v_board[3] = v_symbol AND v_board[6] = v_symbol AND v_board[9] = v_symbol) OR
    (v_board[1] = v_symbol AND v_board[5] = v_symbol AND v_board[9] = v_symbol) OR
    (v_board[3] = v_symbol AND v_board[5] = v_symbol AND v_board[7] = v_symbol)
  );

  IF NOT v_is_win THEN
    v_is_draw := NOT ('' = ANY(v_board));
  END IF;

  IF v_is_win THEN
    -- ฝ่ายชนะได้รับรางวัลเต็มจำนวน (2 เท่าของที่ลง)
    IF NOT v_game.settled AND v_game.credits_deducted THEN
      UPDATE public.profiles
      SET credits = credits + v_game.payout
      WHERE id = v_uid;
    END IF;

    UPDATE public.xo_games
    SET board = v_board,
        status = 'finished',
        winner_id = v_uid,
        winner_symbol = v_symbol,
        end_reason = 'win',
        move_count = v_game.move_count + 1,
        settled = true,
        finished_at = now()
    WHERE id = p_game_id
    RETURNING * INTO v_updated;

    RETURN v_updated;
  ELSIF v_is_draw THEN
    -- กรณีเสมอ: คืนเครดิตที่ลงเล่นให้ทั้งสองฝ่ายเต็มจำนวน
    IF NOT v_game.settled AND v_game.credits_deducted THEN
      PERFORM id FROM public.profiles
      WHERE id IN (v_game.player_x_id, v_game.player_o_id)
      ORDER BY id
      FOR UPDATE;

      UPDATE public.profiles
      SET credits = credits + v_game.stake
      WHERE id IN (v_game.player_x_id, v_game.player_o_id);
    END IF;

    UPDATE public.xo_games
    SET board = v_board,
        status = 'finished',
        winner_id = NULL,
        winner_symbol = 'DRAW',
        end_reason = 'draw',
        move_count = v_game.move_count + 1,
        settled = true,
        finished_at = now()
    WHERE id = p_game_id
    RETURNING * INTO v_updated;

    RETURN v_updated;
  ELSE
    -- สลับตาเดินและรีเซ็ตตัวจับเวลา 20 วินาที
    UPDATE public.xo_games
    SET board = v_board,
        current_turn = v_next_turn,
        turn_started_at = now(),
        move_count = v_game.move_count + 1
    WHERE id = p_game_id
    RETURNING * INTO v_updated;

    RETURN v_updated;
  END IF;
END;
$$;

-- 4.4 ตัดสินแพ้บายเมื่อครบ 20 วินาทีแล้วยังไม่เดิน (ป้องกันการทิ้งเกม)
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
  v_winner_id uuid;
  v_winner_symbol text;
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

  IF v_uid <> v_game.player_x_id AND v_uid <> v_game.player_o_id THEN
    RAISE EXCEPTION 'NOT_A_PLAYER';
  END IF;

  IF v_game.status <> 'playing' THEN
    RETURN v_game;
  END IF;

  -- ยืนยันเวลาจาก Server จริงก่อนตัดสินแพ้บาย
  IF v_game.turn_started_at IS NULL OR
     now() < v_game.turn_started_at + make_interval(secs => v_game.turn_timeout_seconds) THEN
    RETURN v_game;
  END IF;

  -- คนที่ถึงตาเดินแต่หมดเวลาเป็นฝ่ายแพ้บาย -> อีกฝั่งชนะทันที
  IF v_game.current_turn = 'X' THEN
    v_winner_id := v_game.player_o_id;
    v_winner_symbol := 'O';
  ELSE
    v_winner_id := v_game.player_x_id;
    v_winner_symbol := 'X';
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

-- 4.5 ยอมแพ้ระหว่างเกม (โอนรางวัลให้คู่แข่งทันที)
DROP FUNCTION IF EXISTS public.xo_forfeit_game(uuid);
CREATE OR REPLACE FUNCTION public.xo_forfeit_game(p_game_id uuid)
RETURNS public.xo_games
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_game public.xo_games;
  v_winner_id uuid;
  v_winner_symbol text;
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

  IF v_uid = v_game.player_x_id THEN
    v_winner_id := v_game.player_o_id;
    v_winner_symbol := 'O';
  ELSIF v_uid = v_game.player_o_id THEN
    v_winner_id := v_game.player_x_id;
    v_winner_symbol := 'X';
  ELSE
    RAISE EXCEPTION 'NOT_A_PLAYER';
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
      end_reason = 'forfeit',
      settled = true,
      finished_at = now()
  WHERE id = p_game_id
  RETURNING * INTO v_updated;

  RETURN v_updated;
END;
$$;

GRANT EXECUTE ON FUNCTION public.xo_find_or_create_match(integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.xo_cancel_matchmaking(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.xo_make_move(uuid, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.xo_claim_timeout(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.xo_forfeit_game(uuid) TO authenticated;

-- ----------------------------------------------------------------------------
-- 5. เปิด Supabase Realtime สำหรับ public.xo_games (และ public.profiles สำหรับยอดเครดิตสด)
-- ----------------------------------------------------------------------------
ALTER TABLE public.xo_games REPLICA IDENTITY FULL;
ALTER TABLE public.profiles REPLICA IDENTITY FULL;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.xo_games;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.profiles;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;
