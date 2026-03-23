const { Pool } = require('pg');

const DATABASE_URL = process.env.DATABASE_URL;
const ENABLE_GAME_LOGS = String(process.env.ENABLE_GAME_LOGS || '').toLowerCase() === 'true';

if (!DATABASE_URL) {
  throw new Error('DATABASE_URL is required');
}

const isLocal = DATABASE_URL.includes('localhost') || DATABASE_URL.includes('127.0.0.1');

const pool = new Pool({
  connectionString: DATABASE_URL,
  ssl: isLocal ? false : { rejectUnauthorized: false }
});

pool.on('error', (err) => {
  console.error('Unexpected PostgreSQL pool error:', err?.message || err);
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
      is_trial_mode BOOLEAN NOT NULL DEFAULT FALSE,
      correct_cards TEXT NOT NULL,
      bomb_cards TEXT NOT NULL,
      updated_at TIMESTAMP DEFAULT NOW()
    )
  `);

  if (ENABLE_GAME_LOGS) {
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
  }

  await query(`
    CREATE TABLE IF NOT EXISTS trial_overrides (
      telegram_id BIGINT PRIMARY KEY,
      wheel_trials_left INTEGER NOT NULL DEFAULT 0,
      cards_trials_left INTEGER NOT NULL DEFAULT 0,
      updated_at TIMESTAMP DEFAULT NOW()
    )
  `);

  await query(`
    CREATE INDEX IF NOT EXISTS idx_users_username_lower
    ON users (LOWER(username))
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
