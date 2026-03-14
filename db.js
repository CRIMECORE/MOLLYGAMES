const { Pool } = require('pg');

const DATABASE_URL = process.env.DATABASE_URL;

if (!DATABASE_URL) {
  throw new Error('DATABASE_URL is required');
}

const pool = new Pool({
  connectionString: DATABASE_URL,
  ssl: DATABASE_URL.includes('localhost') || DATABASE_URL.includes('127.0.0.1') ? false : { rejectUnauthorized: false }
});

async function query(text, params = []) {
  return pool.query(text, params);
}

async function initDb() {
  await query(`
    CREATE TABLE IF NOT EXISTS users (
      id SERIAL PRIMARY KEY,
      telegram_id BIGINT UNIQUE NOT NULL,
      username TEXT,
      created_at TIMESTAMP DEFAULT NOW(),
      updated_at TIMESTAMP DEFAULT NOW()
    )
  `);

  await query(`
    CREATE TABLE IF NOT EXISTS user_access (
      id SERIAL PRIMARY KEY,
      telegram_id BIGINT NOT NULL,
      game TEXT NOT NULL,
      tries_left INTEGER NOT NULL DEFAULT 0,
      updated_at TIMESTAMP DEFAULT NOW(),
      UNIQUE (telegram_id, game)
    )
  `);

  await query(`
    CREATE TABLE IF NOT EXISTS cards_state (
      id SERIAL PRIMARY KEY,
      telegram_id BIGINT UNIQUE NOT NULL,
      level INTEGER NOT NULL,
      is_forced_loss BOOLEAN NOT NULL DEFAULT FALSE,
      correct_cards TEXT NOT NULL,
      bomb_cards TEXT NOT NULL,
      updated_at TIMESTAMP DEFAULT NOW()
    )
  `);

  await query(`
    ALTER TABLE cards_state
    ADD COLUMN IF NOT EXISTS is_forced_loss BOOLEAN NOT NULL DEFAULT FALSE
  `);

  await query(`
    CREATE TABLE IF NOT EXISTS game_logs (
      id SERIAL PRIMARY KEY,
      telegram_id BIGINT,
      username TEXT,
      game TEXT NOT NULL,
      event_type TEXT NOT NULL,
      details TEXT,
      created_at TIMESTAMP DEFAULT NOW()
    )
  `);

  await query(`
    CREATE TABLE IF NOT EXISTS trial_overrides (
      telegram_id BIGINT PRIMARY KEY,
      wheel_trials_left INTEGER NOT NULL DEFAULT 0,
      cards_trials_left INTEGER NOT NULL DEFAULT 0,
      updated_at TIMESTAMP DEFAULT NOW()
    )
  `);

  await query(`
    ALTER TABLE trial_overrides
    ADD COLUMN IF NOT EXISTS wheel_trials_left INTEGER NOT NULL DEFAULT 0
  `);

  await query(`
    ALTER TABLE trial_overrides
    ADD COLUMN IF NOT EXISTS cards_trials_left INTEGER NOT NULL DEFAULT 0
  `);

  await query(`
    ALTER TABLE cards_state
    ADD COLUMN IF NOT EXISTS is_trial_mode BOOLEAN NOT NULL DEFAULT FALSE
  `);
}

async function closeDb() {
  await pool.end();
}

module.exports = {
  query,
  initDb,
  closeDb
};
