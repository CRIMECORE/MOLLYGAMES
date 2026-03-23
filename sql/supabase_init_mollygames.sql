-- MollyGames bot schema for Supabase PostgreSQL.
-- Run this once in Supabase SQL Editor for a clean (empty) database.

BEGIN;

CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  telegram_id BIGINT UNIQUE NOT NULL,
  username TEXT,
  created_at TIMESTAMP WITHOUT TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITHOUT TIME ZONE DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS user_access (
  id SERIAL PRIMARY KEY,
  telegram_id BIGINT NOT NULL,
  game TEXT NOT NULL,
  tries_left INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMP WITHOUT TIME ZONE DEFAULT NOW(),
  CONSTRAINT user_access_telegram_game_key UNIQUE (telegram_id, game)
);

CREATE TABLE IF NOT EXISTS cards_state (
  id SERIAL PRIMARY KEY,
  telegram_id BIGINT UNIQUE NOT NULL,
  level INTEGER NOT NULL,
  is_forced_loss BOOLEAN NOT NULL DEFAULT FALSE,
  is_trial_mode BOOLEAN NOT NULL DEFAULT FALSE,
  correct_cards TEXT NOT NULL,
  bomb_cards TEXT NOT NULL,
  updated_at TIMESTAMP WITHOUT TIME ZONE DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS game_logs (
  id SERIAL PRIMARY KEY,
  telegram_id BIGINT,
  username TEXT,
  game TEXT NOT NULL,
  event_type TEXT NOT NULL,
  details TEXT,
  created_at TIMESTAMP WITHOUT TIME ZONE DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS trial_overrides (
  telegram_id BIGINT PRIMARY KEY,
  wheel_trials_left INTEGER NOT NULL DEFAULT 0,
  cards_trials_left INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMP WITHOUT TIME ZONE DEFAULT NOW()
);

-- Used by SELECT ... WHERE LOWER(username) = $1
CREATE INDEX IF NOT EXISTS idx_users_username_lower ON users (LOWER(username));

COMMIT;
