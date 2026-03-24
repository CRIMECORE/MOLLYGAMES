const express = require('express');
const https = require('https');
const { Telegraf, Markup } = require('telegraf');
const { query, initDb, closeDb } = require('./db');

const PORT = Number(process.env.PORT) || 3000;
const BOT_TOKEN = process.env.BOT_TOKEN;
const RENDER_EXTERNAL_URL = process.env.RENDER_EXTERNAL_URL;
const ENABLE_GAME_LOGS = String(process.env.ENABLE_GAME_LOGS || '').toLowerCase() === 'true';
const WEBHOOK_PATH = '/telegram/webhook';

const ADMIN_USERNAMES = ['gabbyfordog', 'Ann_morning', 'lil_molly', 'crazygamegirl', 'augpoppy'];
const VIP_STATE_MARKER = 99;
const MYSTERY_WHEEL_TICKETS_GAME = 'mystery_wheel_tickets';

if (!BOT_TOKEN) {
  throw new Error('BOT_TOKEN is required');
}

const app = express();
const bot = new Telegraf(BOT_TOKEN);

const LEVEL_WIN_TEXTS = {
  1: 'Congratulations, you removed Molly’s Shoes👟! Choose the next card.',
  2: 'Congratulations, you removed Molly’s socks🧦! Choose the next card.',
  3: 'Congratulations, you removed Molly’s T-shirt 👕! Choose the next card.',
  4: 'Congratulations, you removed Molly’s Skirt 👗! Choose the next card.',
  5: 'Congratulations, you removed Molly’s Bra 👙! Choose the next card.'
};

const VIP_LEVEL_WIN_TEXTS = {
  1: 'Congratulations, Molly removed her clothes 👗! Choose the next card.',
  2: 'Congratulations, Molly started a teasing foot play. Choose the next card.',
  3: 'Congratulations, Molly started an oral moment. Choose the next card.',
  4: 'Congratulations, Molly moved to a riding position. Choose the next card.',
  5: 'Congratulations, Molly intensified the experience. Choose the next card.',
  6: 'Congratulations, Molly reached the final exclusive moment 🥳!\nAll videos you win will be sent to you in direct messages.'
};

const GAME_LABELS = {
  wheel: 'Wheel of Fortune',
  femdom_wheel: 'Femdom Wheel 👠',
  cards: 'Cards',
  vip_wheel: 'VIP Wheel of Fortune',
  vip_cards: 'VIP Cards',
  mystery_wheel: '??? Wheel of Fortune 🟡'
};

const RULES_MESSAGE = `To play any game, you must first complete payment on one of the supported platforms.
After payment, an administrator will grant you access to the selected game.

Game descriptions:

Wheel of Fortune 🎰
Spin the wheel to win exclusive photos and short clips. Most rewards are common, but rare prizes can drop if luck is on your side.

Femdom Wheel 👠 — $10
A dominance-style wheel where players receive femdom-themed tasks and rewards.
Some tasks are simple, others more challenging. Luck determines the outcome.

VIP Wheel of Fortune 🎰
A high-stakes version of the wheel with premium rewards. Better prizes, higher risk, and ultra-rare exclusive content.

Cards ♣️♥️♠️♦️
Progress through levels by choosing the correct cards. Each successful step unlocks a new exclusive photo. One wrong choice ends the game.

VIP Cards ♣️♥️♠️♦️
An advanced version of the card game with premium video rewards. Each level reveals a more exclusive experience, but the risk increases.

Pricing:

Wheel of Fortune 🎰 – $5
Femdom Wheel 👠 – $10
Cards ♣️♥️♠️♦️ – $5
VIP Wheel of Fortune 🎰 – $50
VIP Cards ♣️♥️♠️♦️ – $50`;

const MEDIA = {
  MAIN_MENU_PHOTO: 'https://i.postimg.cc/zGq93zGy/IMG-2294-(2).jpg',
  GAME_MENU_PHOTO: 'https://i.postimg.cc/5tRGP8q6/IMG-2301.jpg',
  WHEEL_MENU_PHOTO: 'https://i.postimg.cc/wMKrzHr9/IMG-2291.jpg',
  CARDS_MENU_PHOTO: 'https://i.postimg.cc/BZDygL86/IMG-2292.jpg',
  WIN_PHOTO: 'https://i.postimg.cc/cH1qjdPj/IMG-2304.jpg',
  LOSS_PHOTO: 'https://i.postimg.cc/X7fRVG3f/IMG-2305.jpg'
};

async function replyWithMenuPhoto(ctx, photoUrl, caption, keyboard) {
  await ctx.replyWithPhoto(photoUrl, {
    caption,
    ...keyboard
  });
}

function getStartKeyboard() {
  return Markup.inlineKeyboard([
    [Markup.button.callback('Play 🔥', 'menu_games')],
    [Markup.button.callback('Rules 📋', 'menu_rules')],
    [Markup.button.callback('Pay 💰', 'menu_pay')]
  ]);
}

function getGameMenuKeyboard() {
  return Markup.inlineKeyboard([
    [Markup.button.callback('Wheel of Fortune 🎰', 'game_wheel')],
    [Markup.button.callback('Femdom Wheel 👠', 'game_femdom_wheel')],
    [Markup.button.callback('Cards ♣️♥️♠️♦️', 'game_cards')],
    [Markup.button.callback('VIP Wheel of Fortune 🎰', 'game_vip_wheel')],
    [Markup.button.callback('VIP Cards ♣️♥️♠️♦️', 'game_vip_cards')],
    [Markup.button.callback('??? Wheel of Fortune 🟡', 'game_mystery_wheel')],
    [Markup.button.callback('Back 🔙', 'back_start')]
  ]);
}

function getWheelMenuKeyboard(mode = 'wheel') {
  const playAction = mode === 'vip_wheel' ? 'vip_wheel_play' : mode === 'femdom_wheel' ? 'femdom_wheel_play' : mode === 'mystery_wheel' ? 'mystery_wheel_play' : 'wheel_play';
  const prizesAction = mode === 'vip_wheel' ? 'vip_wheel_prizes' : mode === 'femdom_wheel' ? 'femdom_wheel_prizes' : mode === 'mystery_wheel' ? 'mystery_wheel_prizes' : 'wheel_prizes';

  return Markup.inlineKeyboard([
    [Markup.button.callback('Play 🔥', playAction)],
    [Markup.button.callback('Prizes 🎁', prizesAction)],
    [Markup.button.callback('Back 🔙', 'menu_games')]
  ]);
}

function getBackToStartKeyboard() {
  return Markup.inlineKeyboard([[Markup.button.callback('Back 🔙', 'back_start')]]);
}

function getCardsMenuKeyboard(isVip = false) {
  return Markup.inlineKeyboard([
    [Markup.button.callback('Play 🔥', isVip ? 'vip_cards_start' : 'cards_start')],
    [Markup.button.callback('Back 🔙', 'menu_games')]
  ]);
}

function getCardPickKeyboard() {
  return Markup.inlineKeyboard([
    [Markup.button.callback('1', 'card_1')],
    [Markup.button.callback('2', 'card_2')],
    [Markup.button.callback('3', 'card_3')]
  ]);
}

function getPayKeyboard() {
  return Markup.inlineKeyboard([
    [Markup.button.url('OnlyFans', 'https://onlyfans.com/playboymolly?utm_source=hoobe&utm_medium=social')],
    [Markup.button.url('Fansly', 'https://fansly.com/lilmollypill/posts')],
    [Markup.button.callback('Back 🔙', 'back_start')]
  ]);
}

function pickRandom(items) {
  return items[Math.floor(Math.random() * items.length)];
}

function getWeightedWheelPrize() {
  const roll = Math.random();

  if (roll < 0.5) {
    return { prize: pickRandom(['Stockings', 'Bare feet', 'Armpits']), isGoldenTicket: false };
  }

  if (roll < 0.9) {
    return { prize: pickRandom(['Butt in panties', 'Pussy in panties']), isGoldenTicket: false };
  }

  if (roll < 0.985) {
    return { prize: pickRandom(['Boobs', 'BJ']), isGoldenTicket: false };
  }

  if (roll < 0.9999) {
    return { prize: 'Full nude', isGoldenTicket: false };
  }

  return { prize: '???', isGoldenTicket: true };
}

function getWeightedVipWheelPrize() {
  const roll = Math.random();

  if (roll < 0.5) {
    return { prize: pickRandom(['Tits pic', 'Nude Foot job video', 'Nude butt pic']), isGoldenTicket: false };
  }

  if (roll < 0.9) {
    return { prize: pickRandom(['Full nude pic', 'Bj video']), isGoldenTicket: false };
  }

  if (roll < 0.985) {
    return { prize: pickRandom(['Pussy pic', 'Dildo ride video']), isGoldenTicket: false };
  }

  if (roll < 0.9999) {
    return { prize: 'Custom video', isGoldenTicket: false };
  }

  return { prize: '???', isGoldenTicket: true };
}

function getWeightedFemdomWheelPrize() {
  const roll = Math.random();

  if (roll < 0.5) {
    return { prize: pickRandom(['Stocking pic', 'feet pic', '5$ tip to queen', '1 task']), isGoldenTicket: false };
  }

  if (roll < 0.85) {
    return { prize: pickRandom(['Start to jerk off', 'Stop to jerk off', 'Stand on ur knees pic']), isGoldenTicket: false };
  }

  if (roll < 0.96) {
    return { prize: pickRandom(['1 hard task', '3 hard tasks', 'Ass pic']), isGoldenTicket: false };
  }

  if (roll < 0.9999) {
    return { prize: pickRandom(['Extreme task', 'cum']), isGoldenTicket: false };
  }

  return { prize: '???', isGoldenTicket: true };
}

function getMysteryWheelPrize() {
  return pickRandom(['Nude videocall', 'Long sexting', 'GF experience', 'Long videocall']);
}

function generateCardsLayout(level) {
  const positions = [1, 2, 3];

  if (level >= 1 && level <= 3) {
    const bombCard = pickRandom(positions);
    return {
      correctCards: positions.filter((pos) => pos !== bombCard),
      bombCards: [bombCard]
    };
  }

  const correctCard = pickRandom(positions);
  return {
    correctCards: [correctCard],
    bombCards: positions.filter((pos) => pos !== correctCard)
  };
}

function normalizeUsername(username) {
  return String(username || '').replace(/^@/, '').toLowerCase();
}

function isAdminUsername(username) {
  const normalized = normalizeUsername(username);
  return ADMIN_USERNAMES.map(normalizeUsername).includes(normalized);
}

function encodeCardsArray(cards, game) {
  if (game === 'vip_cards') {
    return [...cards, VIP_STATE_MARKER];
  }

  return cards;
}

function decodeCardsState(correctCardsRaw, bombCardsRaw) {
  const correctParsed = JSON.parse(correctCardsRaw || '[]');
  const bombParsed = JSON.parse(bombCardsRaw || '[]');

  const isVip = correctParsed.includes(VIP_STATE_MARKER) || bombParsed.includes(VIP_STATE_MARKER);

  return {
    game: isVip ? 'vip_cards' : 'cards',
    correctCards: correctParsed.filter((value) => [1, 2, 3].includes(value)),
    bombCards: bombParsed.filter((value) => [1, 2, 3].includes(value))
  };
}

async function upsertUser(from) {
  const userId = from?.id;
  if (!userId) {
    return;
  }

  const username = from?.username || null;
  await query(
    `
      INSERT INTO users (telegram_id, username, updated_at)
      VALUES ($1, $2, NOW())
      ON CONFLICT (telegram_id)
      DO UPDATE SET username = EXCLUDED.username, updated_at = NOW()
    `,
    [userId, username]
  );
}

async function getTelegramIdByUsername(usernameRaw) {
  const username = normalizeUsername(usernameRaw);
  if (!username) {
    return null;
  }

  const result = await query('SELECT telegram_id FROM users WHERE LOWER(username) = $1 LIMIT 1', [username]);
  return result.rows[0]?.telegram_id || null;
}

async function setAccess(telegramId, game, triesLeft) {
  await query(
    `
      INSERT INTO user_access (telegram_id, game, tries_left, updated_at)
      VALUES ($1, $2, $3, NOW())
      ON CONFLICT (telegram_id, game)
      DO UPDATE SET tries_left = EXCLUDED.tries_left, updated_at = NOW()
    `,
    [telegramId, game, triesLeft]
  );
}

async function getAccess(telegramId, game) {
  const result = await query('SELECT tries_left FROM user_access WHERE telegram_id = $1 AND game = $2', [telegramId, game]);
  if (!result.rows[0]) {
    return 0;
  }

  return Number(result.rows[0].tries_left) || 0;
}

async function consumeGameAccess(telegramId, game) {
  const result = await query(
    `
      UPDATE user_access
      SET tries_left = GREATEST(tries_left - 1, 0), updated_at = NOW()
      WHERE telegram_id = $1 AND game = $2 AND tries_left > 0
      RETURNING tries_left
    `,
    [telegramId, game]
  );

  return result.rowCount === 1;
}

async function restoreGameAccess(telegramId, game) {
  await query(
    `
      UPDATE user_access
      SET tries_left = tries_left + 1, updated_at = NOW()
      WHERE telegram_id = $1 AND game = $2
    `,
    [telegramId, game]
  );
}

async function setTrialOverride(telegramId, game, triesLeft) {
  const wheelTrials = game === 'wheel' ? triesLeft : 0;
  const cardsTrials = game === 'cards' ? triesLeft : 0;

  await query(
    `
      INSERT INTO trial_overrides (telegram_id, wheel_trials_left, cards_trials_left, updated_at)
      VALUES ($1, $2, $3, NOW())
      ON CONFLICT (telegram_id)
      DO UPDATE SET
        wheel_trials_left = CASE WHEN $4 = 'wheel' THEN EXCLUDED.wheel_trials_left ELSE trial_overrides.wheel_trials_left END,
        cards_trials_left = CASE WHEN $4 = 'cards' THEN EXCLUDED.cards_trials_left ELSE trial_overrides.cards_trials_left END,
        updated_at = NOW()
    `,
    [telegramId, wheelTrials, cardsTrials, game]
  );
}

async function grantStartTrialsIfEligible(telegramId, usernameRaw, isNewUser) {
  if (!telegramId || !isNewUser) {
    return false;
  }

  const username = normalizeUsername(usernameRaw);
  if (!username) {
    return false;
  }

  await query(
    `
      INSERT INTO trial_overrides (telegram_id, wheel_trials_left, cards_trials_left, updated_at)
      VALUES ($1, 1, 1, NOW())
      ON CONFLICT (telegram_id) DO NOTHING
    `,
    [telegramId]
  );

  return true;
}

async function hasTrialOverride(telegramId, game) {
  const column = game === 'wheel' ? 'wheel_trials_left' : game === 'cards' ? 'cards_trials_left' : null;
  if (!column) {
    return false;
  }

  const result = await query(`SELECT ${column} AS tries_left FROM trial_overrides WHERE telegram_id = $1`, [telegramId]);
  return Number(result.rows[0]?.tries_left || 0) > 0;
}

async function consumeTrialOverride(telegramId, game) {
  const column = game === 'wheel' ? 'wheel_trials_left' : game === 'cards' ? 'cards_trials_left' : null;
  if (!column) {
    return false;
  }

  const result = await query(
    `
      UPDATE trial_overrides
      SET ${column} = GREATEST(${column} - 1, 0), updated_at = NOW()
      WHERE telegram_id = $1 AND ${column} > 0
      RETURNING ${column}
    `,
    [telegramId]
  );

  return result.rowCount === 1;
}

async function addMysteryWheelTicket(telegramId, amount = 1) {
  await query(
    `
      INSERT INTO user_access (telegram_id, game, tries_left, updated_at)
      VALUES ($1, $2, $3, NOW())
      ON CONFLICT (telegram_id, game)
      DO UPDATE SET tries_left = user_access.tries_left + EXCLUDED.tries_left, updated_at = NOW()
    `,
    [telegramId, MYSTERY_WHEEL_TICKETS_GAME, amount]
  );
}

async function getMysteryWheelTickets(telegramId) {
  return getAccess(telegramId, MYSTERY_WHEEL_TICKETS_GAME);
}

async function consumeMysteryWheelTickets(telegramId, amount = 3) {
  const result = await query(
    `
      UPDATE user_access
      SET tries_left = tries_left - $2, updated_at = NOW()
      WHERE telegram_id = $1 AND game = $3 AND tries_left >= $2
      RETURNING tries_left
    `,
    [telegramId, amount, MYSTERY_WHEEL_TICKETS_GAME]
  );

  return result.rowCount === 1;
}

async function createCardsState(telegramId, game, level, correctCards, bombCards, isForcedLoss = false, isTrialMode = false) {
  const result = await query(
    `
      INSERT INTO cards_state (telegram_id, level, is_forced_loss, is_trial_mode, correct_cards, bomb_cards, updated_at)
      VALUES ($1, $2, $3, $4, $5, $6, NOW())
      ON CONFLICT (telegram_id) DO NOTHING
      RETURNING telegram_id
    `,
    [telegramId, level, isForcedLoss, isTrialMode, JSON.stringify(encodeCardsArray(correctCards, game)), JSON.stringify(encodeCardsArray(bombCards, game))]
  );

  return result.rowCount === 1;
}

async function saveCardsState(telegramId, game, level, correctCards, bombCards, isForcedLoss = false, isTrialMode = false) {
  await query(
    `
      INSERT INTO cards_state (telegram_id, level, is_forced_loss, is_trial_mode, correct_cards, bomb_cards, updated_at)
      VALUES ($1, $2, $3, $4, $5, $6, NOW())
      ON CONFLICT (telegram_id)
      DO UPDATE SET
        level = EXCLUDED.level,
        is_forced_loss = EXCLUDED.is_forced_loss,
        is_trial_mode = EXCLUDED.is_trial_mode,
        correct_cards = EXCLUDED.correct_cards,
        bomb_cards = EXCLUDED.bomb_cards,
        updated_at = NOW()
    `,
    [telegramId, level, isForcedLoss, isTrialMode, JSON.stringify(encodeCardsArray(correctCards, game)), JSON.stringify(encodeCardsArray(bombCards, game))]
  );
}

async function getCardsState(telegramId) {
  const result = await query('SELECT level, is_forced_loss, is_trial_mode, correct_cards, bomb_cards FROM cards_state WHERE telegram_id = $1', [telegramId]);
  if (!result.rows[0]) {
    return null;
  }

  const decoded = decodeCardsState(result.rows[0].correct_cards, result.rows[0].bomb_cards);

  return {
    level: Number(result.rows[0].level),
    isForcedLoss: Boolean(result.rows[0].is_forced_loss),
    isTrialMode: Boolean(result.rows[0].is_trial_mode),
    game: decoded.game,
    correctCards: decoded.correctCards,
    bombCards: decoded.bombCards
  };
}

async function resetCardsState(telegramId) {
  await query('DELETE FROM cards_state WHERE telegram_id = $1', [telegramId]);
}

async function insertGameLog(telegramId, username, game, eventType, details) {
  if (!ENABLE_GAME_LOGS) {
    return;
  }

  await query(
    'INSERT INTO game_logs (telegram_id, username, game, event_type, details) VALUES ($1, $2, $3, $4, $5)',
    [telegramId || null, username || null, game, eventType, details || null]
  );
}

async function getAdminTelegramIds() {
  const normalizedAdmins = [...new Set(ADMIN_USERNAMES.map(normalizeUsername).filter(Boolean))];
  const ids = [];

  for (const adminUsername of normalizedAdmins) {
    const adminId = await getTelegramIdByUsername(adminUsername);
    if (!adminId) {
      console.warn(`Admin @${adminUsername} has not started the bot yet. Skipping log delivery.`);
      continue;
    }

    ids.push(adminId);
  }

  return ids;
}

async function getNormalizedUsernameOrReply(ctx) {
  const normalized = normalizeUsername(ctx.from?.username);
  if (!normalized) {
    await ctx.reply('You need a Telegram username to play. Please set a username in Telegram settings first.');
    return null;
  }

  return normalized;
}

async function sendAdminLog(message) {
  const adminIds = await getAdminTelegramIds();

  for (const adminId of adminIds) {
    try {
      await bot.telegram.sendMessage(adminId, message);
    } catch (err) {
      console.error('Admin log delivery failed:', {
        adminId,
        message: err?.message || err
      });
    }
  }
}

let selfPingStarted = false;

function startRenderSelfPing() {
  if (!RENDER_EXTERNAL_URL || selfPingStarted) {
    return;
  }

  selfPingStarted = true;
  const url = `${String(RENDER_EXTERNAL_URL).replace(/\/+$/, '')}/health`;

  setInterval(() => {
    https
      .get(url, (res) => {
        res.resume();
      })
      .on('error', (err) => {
        console.error('Self ping failed:', err?.message || err);
      });
  }, 5 * 60 * 1000);
}

bot.use(async (ctx, next) => {
  try {
    const userId = ctx.from?.id;
    if (userId) {
      const beforeResult = await query('SELECT 1 FROM users WHERE telegram_id = $1 LIMIT 1', [userId]);
      ctx.state.isNewUser = beforeResult.rowCount === 0;
    } else {
      ctx.state.isNewUser = false;
    }

    await upsertUser(ctx.from);
  } catch (err) {
    console.error('Failed to upsert user:', err?.message || err);
    ctx.state.isNewUser = false;
  }

  return next();
});

bot.command(['grant', 'revoke', 'check', 'trialwheel', 'trialcards'], async (ctx) => {
  const fromUsername = ctx.from?.username;
  if (!isAdminUsername(fromUsername)) {
    return;
  }

  const text = ctx.message?.text || '';
  const [command, targetRaw, gameRaw, amountRaw] = text.trim().split(/\s+/);

  if (!targetRaw || !targetRaw.startsWith('@')) {
    return;
  }

  const targetUsername = normalizeUsername(targetRaw);
  if (!targetUsername) {
    return;
  }

  const targetTelegramId = await getTelegramIdByUsername(targetUsername);
  if (!targetTelegramId) {
    await ctx.reply('User not found. The user must start the bot first.');
    return;
  }

  if (command === '/trialwheel') {
    await setTrialOverride(targetTelegramId, 'wheel', 1);
    await insertGameLog(ctx.from?.id, ctx.from?.username || null, 'admin', 'trialwheel_grant', `target=@${targetUsername} game=wheel tries=1`);
    await ctx.reply(`Granted trial wheel attempt to @${targetUsername}`);

    try {
      await bot.telegram.sendMessage(
        targetTelegramId,
        'You have been granted 1 free trial attempt for Wheel of Fortune.\nPress Play to start.'
      );
    } catch (err) {
      console.error('Trial wheel notification delivery failed:', err?.message || err);
    }

    return;
  }

  if (command === '/trialcards') {
    await setTrialOverride(targetTelegramId, 'cards', 1);
    await insertGameLog(ctx.from?.id, ctx.from?.username || null, 'admin', 'trialcards_grant', `target=@${targetUsername} game=cards tries=1`);
    await ctx.reply(`Granted trial cards attempt to @${targetUsername}`);

    try {
      await bot.telegram.sendMessage(targetTelegramId, 'You have been granted 1 free trial attempt for Cards.');
    } catch (err) {
      console.error('Trial cards notification delivery failed:', err?.message || err);
    }

    return;
  }

  if (command === '/grant') {
    if (!['wheel', 'femdom_wheel', 'cards', 'vip_wheel', 'vip_cards'].includes(gameRaw)) {
      return;
    }

    const amount = Number(amountRaw);
    if (!Number.isInteger(amount) || amount < 0) {
      return;
    }

    await setAccess(targetTelegramId, gameRaw, amount);
    await insertGameLog(ctx.from?.id, ctx.from?.username || null, 'admin', 'grant', `target=@${targetUsername} game=${gameRaw} tries=${amount}`);
    await ctx.reply(`Granted ${gameRaw} ${amount} to @${targetUsername}`);

    try {
      if (gameRaw === 'femdom_wheel') {
        await bot.telegram.sendMessage(targetTelegramId, `You have been granted ${amount} attempts for Femdom Wheel.\nPress Play to start.`);
        return;
      }

      await bot.telegram.sendMessage(
        targetTelegramId,
        `You have been granted ${amount} attempts for ${gameRaw.startsWith('vip_') ? `VIP ${String(GAME_LABELS[gameRaw] || gameRaw).replace(/^VIP\s+/i, '')}` : GAME_LABELS[gameRaw] || gameRaw}.`
      );
    } catch (err) {
      console.error('Grant notification delivery failed:', err?.message || err);
    }

    return;
  }

  if (command === '/revoke') {
    if (!['wheel', 'femdom_wheel', 'cards', 'vip_wheel', 'vip_cards'].includes(gameRaw)) {
      return;
    }

    await setAccess(targetTelegramId, gameRaw, 0);
    await insertGameLog(ctx.from?.id, ctx.from?.username || null, 'admin', 'revoke', `target=@${targetUsername} game=${gameRaw}`);
    await ctx.reply(`Revoked ${gameRaw} for @${targetUsername}`);
    return;
  }

  if (command === '/check') {
    const wheel = await getAccess(targetTelegramId, 'wheel');
    const femdomWheel = await getAccess(targetTelegramId, 'femdom_wheel');
    const cards = await getAccess(targetTelegramId, 'cards');
    const vipWheel = await getAccess(targetTelegramId, 'vip_wheel');
    const vipCards = await getAccess(targetTelegramId, 'vip_cards');
    await ctx.reply(`@${targetUsername}\nWheel: ${wheel}\nFemdom Wheel: ${femdomWheel}\nCards: ${cards}\nVIP Wheel: ${vipWheel}\nVIP Cards: ${vipCards}`);
  }
});

bot.start(async (ctx) => {
  console.log('Received /start', {
    chatId: ctx.chat?.id,
    fromId: ctx.from?.id
  });

  const userId = ctx.from?.id;
  if (userId) {
    await resetCardsState(userId);
    await grantStartTrialsIfEligible(userId, ctx.from?.username, Boolean(ctx.state?.isNewUser));
  }

  await replyWithMenuPhoto(ctx, MEDIA.MAIN_MENU_PHOTO, 'Welcome to Molly Games!', getStartKeyboard());
});

bot.action('menu_games', async (ctx) => {
  await ctx.answerCbQuery();
  await replyWithMenuPhoto(ctx, MEDIA.GAME_MENU_PHOTO, 'Choose a game', getGameMenuKeyboard());
});

bot.action('menu_rules', async (ctx) => {
  await ctx.answerCbQuery();
  await ctx.reply(RULES_MESSAGE, getBackToStartKeyboard());
});

bot.action('menu_pay', async (ctx) => {
  await ctx.answerCbQuery();
  await ctx.reply(
    'Write the name of the game you want to play and the number of attempts\nin a private message on one of these sites and send the corresponding amount.\nWheel of Fortune and Cards cost $5. Femdom Wheel costs $10. VIP games cost $50.',
    getPayKeyboard()
  );
});

bot.action('game_wheel', async (ctx) => {
  await ctx.answerCbQuery();
  await replyWithMenuPhoto(ctx, MEDIA.WHEEL_MENU_PHOTO, 'Press Play and spin the Wheel of Fortune to win photos of Molly!', getWheelMenuKeyboard('wheel'));
});

bot.action('game_femdom_wheel', async (ctx) => {
  await ctx.answerCbQuery();
  await replyWithMenuPhoto(ctx, MEDIA.WHEEL_MENU_PHOTO, 'Press Play and spin the Femdom Wheel to win femdom rewards!', getWheelMenuKeyboard('femdom_wheel'));
});

bot.action('game_vip_wheel', async (ctx) => {
  await ctx.answerCbQuery();
  await replyWithMenuPhoto(ctx, MEDIA.WHEEL_MENU_PHOTO, 'Press Play and spin the VIP Wheel of Fortune to win exclusive content of Molly!', getWheelMenuKeyboard('vip_wheel'));
});

bot.action('game_mystery_wheel', async (ctx) => {
  await ctx.answerCbQuery();
  const userId = ctx.from?.id;
  const tickets = userId ? await getMysteryWheelTickets(userId) : 0;
  if (tickets < 3) {
    await ctx.reply(`To play this game, you need 3 tickets.\nYour tickets: ${tickets}.`, getBackToStartKeyboard());
    return;
  }

  await replyWithMenuPhoto(
    ctx,
    MEDIA.WHEEL_MENU_PHOTO,
    `Press Play to spin ??? Wheel of Fortune 🟡.\nYour tickets: ${tickets}.`,
    getWheelMenuKeyboard('mystery_wheel')
  );
});

bot.action('wheel_prizes', async (ctx) => {
  await ctx.answerCbQuery();
  await ctx.reply(
    'Prizes:\n\n⚪️ Stockings\n⚪️ Bare feet\n⚪️ Armpits\n🔵 Butt in panties\n🔵 Pussy in panties\n🟣 Boobs\n🟣 BJ\n🔴 Full nude\n🟡 ???',
    getBackToStartKeyboard()
  );
});

bot.action('vip_wheel_prizes', async (ctx) => {
  await ctx.answerCbQuery();
  await ctx.reply(
    'Prizes:\n\n⚪️ Tits pic\n⚪️ Nude Foot job video\n⚪️ Nude butt pic\n🔵 Full nude pic\n🔵 Bj video\n🟣 Pussy pic\n🟣 Dildo ride video\n🔴 Custom video\n🟡 ???',
    getBackToStartKeyboard()
  );
});

bot.action('femdom_wheel_prizes', async (ctx) => {
  await ctx.answerCbQuery();
  await ctx.reply(
    'Prizes:\n\n⚪️ Stocking pic\n⚪️ feet pic\n⚪️ 5$ tip to queen\n⚪️ 1 task\n🔵 Start to jerk off\n🔵 Stop to jerk off\n🔵 Stand on ur knees pic\n🟣 1 hard task\n🟣 3 hard tasks\n🟣 Ass pic\n🔴 Extreme task\n🔴 cum\n🟡 ???',
    getBackToStartKeyboard()
  );
});

bot.action('mystery_wheel_prizes', async (ctx) => {
  await ctx.answerCbQuery();
  const userId = ctx.from?.id;
  const tickets = userId ? await getMysteryWheelTickets(userId) : 0;
  if (tickets < 3) {
    await ctx.reply(`To play this game, you need 3 tickets.\nYour tickets: ${tickets}.`, getBackToStartKeyboard());
    return;
  }

  await ctx.reply(
    'Prizes:\n\n🟡 Nude videocall\n🟡 Long sexting\n🟡 GF experience\n🟡 Long videocall',
    getBackToStartKeyboard()
  );
});

bot.action('wheel_play', async (ctx) => {
  await ctx.answerCbQuery();
  const normalizedUsername = await getNormalizedUsernameOrReply(ctx);
  if (!normalizedUsername) {
    return;
  }

  const userId = ctx.from?.id;
  if (!userId) {
    await replyWithMenuPhoto(ctx, MEDIA.GAME_MENU_PHOTO, 'Choose a game', getGameMenuKeyboard());
    return;
  }

  let isTrialWheel = await hasTrialOverride(userId, 'wheel');

  if (isTrialWheel) {
    const consumedTrial = await consumeTrialOverride(userId, 'wheel');
    if (!consumedTrial) {
      isTrialWheel = false;
    }
  }

  if (!isTrialWheel && !(await consumeGameAccess(userId, 'wheel'))) {
    await ctx.reply('You need to pay first to play.');
    return;
  }

  const result = isTrialWheel ? { prize: 'Stockings', isGoldenTicket: false } : getWeightedWheelPrize();
  const prize = result.prize;
  const username = ctx.from?.username ? `@${ctx.from.username}` : 'unknown';

  if (result.isGoldenTicket && !isTrialWheel) {
    await addMysteryWheelTicket(userId, 1);
    await replyWithMenuPhoto(ctx, MEDIA.WIN_PHOTO, 'Congratulations! You won 1 ticket for ??? Wheel of Fortune 🟡.', getBackToStartKeyboard());
  } else {
    await replyWithMenuPhoto(ctx, MEDIA.WIN_PHOTO, `Congratulations! You won ${prize}! I will send it in ur Dm!`, getBackToStartKeyboard());
  }

  await insertGameLog(userId, ctx.from?.username || null, 'wheel', isTrialWheel ? 'trial_win' : 'win', `prize=${prize}`);
  sendAdminLog(`🎰 ${isTrialWheel ? 'Trial Wheel win' : 'Wheel win'}\n\nUser: ${username}\nPrize: ${prize}${result.isGoldenTicket ? '\nBonus: +1 ??? ticket' : ''}`).catch((err) => {
    console.error('Admin log delivery failed:', err?.message || err);
  });
});

bot.action('vip_wheel_play', async (ctx) => {
  await ctx.answerCbQuery();
  const normalizedUsername = await getNormalizedUsernameOrReply(ctx);
  if (!normalizedUsername) {
    return;
  }

  const userId = ctx.from?.id;
  if (!userId) {
    await replyWithMenuPhoto(ctx, MEDIA.GAME_MENU_PHOTO, 'Choose a game', getGameMenuKeyboard());
    return;
  }

  if (!(await consumeGameAccess(userId, 'vip_wheel'))) {
    await ctx.reply('You need to pay first to play.');
    return;
  }

  const result = getWeightedVipWheelPrize();
  const prize = result.prize;
  const username = ctx.from?.username ? `@${ctx.from.username}` : 'unknown';

  if (result.isGoldenTicket) {
    await addMysteryWheelTicket(userId, 1);
    await replyWithMenuPhoto(ctx, MEDIA.WIN_PHOTO, 'Congratulations! You won 1 ticket for ??? Wheel of Fortune 🟡.', getBackToStartKeyboard());
  } else {
    await replyWithMenuPhoto(ctx, MEDIA.WIN_PHOTO, `Congratulations! You won ${prize}! I will send it in ur Dm!`, getBackToStartKeyboard());
  }

  await insertGameLog(userId, ctx.from?.username || null, 'vip_wheel', 'win', `prize=${prize}`);
  sendAdminLog(`🎰 VIP Wheel win\n\nUser: ${username}\nPrize: ${prize}${result.isGoldenTicket ? '\nBonus: +1 ??? ticket' : ''}`).catch((err) => {
    console.error('Admin log delivery failed:', err?.message || err);
  });
});

bot.action('femdom_wheel_play', async (ctx) => {
  await ctx.answerCbQuery();
  const normalizedUsername = await getNormalizedUsernameOrReply(ctx);
  if (!normalizedUsername) {
    return;
  }

  const userId = ctx.from?.id;
  if (!userId) {
    await replyWithMenuPhoto(ctx, MEDIA.GAME_MENU_PHOTO, 'Choose a game', getGameMenuKeyboard());
    return;
  }

  if (!(await consumeGameAccess(userId, 'femdom_wheel'))) {
    await ctx.reply('You need to pay first to play.');
    return;
  }

  const result = getWeightedFemdomWheelPrize();
  const prize = result.prize;
  const username = ctx.from?.username ? `@${ctx.from.username}` : 'unknown';

  if (result.isGoldenTicket) {
    await addMysteryWheelTicket(userId, 1);
    await replyWithMenuPhoto(ctx, MEDIA.WIN_PHOTO, 'Congratulations! You won 1 ticket for ??? Wheel of Fortune 🟡.', getBackToStartKeyboard());
  } else {
    await replyWithMenuPhoto(ctx, MEDIA.WIN_PHOTO, `Congratulations! You won ${prize}! I will send it in ur Dm!`, getBackToStartKeyboard());
  }

  await insertGameLog(userId, ctx.from?.username || null, 'femdom_wheel', 'win', `prize=${prize}`);
  sendAdminLog(`🎰 Femdom Wheel win\n\nUser: ${username}\nPrize: ${prize}${result.isGoldenTicket ? '\nBonus: +1 ??? ticket' : ''}`).catch((err) => {
    console.error('Admin log delivery failed:', err?.message || err);
  });
});

bot.action('mystery_wheel_play', async (ctx) => {
  await ctx.answerCbQuery();
  const normalizedUsername = await getNormalizedUsernameOrReply(ctx);
  if (!normalizedUsername) {
    return;
  }

  const userId = ctx.from?.id;
  if (!userId) {
    await replyWithMenuPhoto(ctx, MEDIA.GAME_MENU_PHOTO, 'Choose a game', getGameMenuKeyboard());
    return;
  }

  const hasEnoughTickets = await consumeMysteryWheelTickets(userId, 3);
  if (!hasEnoughTickets) {
    await ctx.reply('Not enough tickets. Open ??? Wheel of Fortune 🟡 to check your balance.');
    return;
  }

  const prize = getMysteryWheelPrize();
  const username = ctx.from?.username ? `@${ctx.from.username}` : 'unknown';

  await replyWithMenuPhoto(ctx, MEDIA.WIN_PHOTO, `Congratulations! You won ${prize}! I will send it in ur Dm!`, getBackToStartKeyboard());
  await insertGameLog(userId, ctx.from?.username || null, 'mystery_wheel', 'win', `prize=${prize} spent_tickets=3`);
  sendAdminLog(`🟡 ??? Wheel win\n\nUser: ${username}\nPrize: ${prize}\nSpent tickets: 3`).catch((err) => {
    console.error('Admin log delivery failed:', err?.message || err);
  });
});

bot.action('game_cards', async (ctx) => {
  await ctx.answerCbQuery();
  await replyWithMenuPhoto(
    ctx,
    MEDIA.CARDS_MENU_PHOTO,
    'You need to undress Molly. Choose one of the cards, but be aware that one of them hides a bomb that resets your progress. With each correct card, you receive a reward in direct messages (a photo of Molly without a piece of clothing; the higher the level you reach, the less clothing she has on)',
    getCardsMenuKeyboard(false)
  );
});

bot.action('game_vip_cards', async (ctx) => {
  await ctx.answerCbQuery();
  await replyWithMenuPhoto(
    ctx,
    MEDIA.CARDS_MENU_PHOTO,
    "You're starting an intimate experience with Molly.\nChoose the correct card to unlock the next exclusive video moment.\nBut be aware: one card contains a bomb that ends the game.",
    getCardsMenuKeyboard(true)
  );
});

async function startCardsGame(ctx, game) {
  const normalizedUsername = await getNormalizedUsernameOrReply(ctx);
  if (!normalizedUsername) {
    return;
  }

  const userId = ctx.from?.id;
  if (!userId) {
    await replyWithMenuPhoto(ctx, MEDIA.GAME_MENU_PHOTO, 'Choose a game', getGameMenuKeyboard());
    return;
  }

  const existingState = await getCardsState(userId);
  if (existingState) {
    await ctx.reply('You already have an active game. Choose a card or press Back.');
    return;
  }

  let isTrialCards = false;
  if (game === 'cards') {
    isTrialCards = await hasTrialOverride(userId, 'cards');
    if (isTrialCards) {
      const consumedTrial = await consumeTrialOverride(userId, 'cards');
      if (!consumedTrial) {
        isTrialCards = false;
      }
    }
  }

  if (!isTrialCards && !(await consumeGameAccess(userId, game))) {
    await ctx.reply('You need to pay first to play.');
    return;
  }

  const layout = generateCardsLayout(1);
  const created = await createCardsState(userId, game, 1, layout.correctCards, layout.bombCards, false, isTrialCards);

  if (!created) {
    if (!isTrialCards) {
      await restoreGameAccess(userId, game);
    } else {
      await setTrialOverride(userId, 'cards', 1);
    }
    await ctx.reply('You already have an active game. Choose a card or press Back.');
    return;
  }

  if (isTrialCards) {
    await ctx.reply('Tutorial/Demo mode: win level 1, then level 2 will always be a bomb.', getCardPickKeyboard());
    return;
  }

  await ctx.reply('Choose one of the cards', getCardPickKeyboard());
}

bot.action('cards_start', async (ctx) => {
  await ctx.answerCbQuery();
  await startCardsGame(ctx, 'cards');
});

bot.action('vip_cards_start', async (ctx) => {
  await ctx.answerCbQuery();
  await startCardsGame(ctx, 'vip_cards');
});

bot.action(['card_1', 'card_2', 'card_3'], async (ctx) => {
  await ctx.answerCbQuery();

  const userId = ctx.from?.id;
  if (!userId) {
    await replyWithMenuPhoto(ctx, MEDIA.GAME_MENU_PHOTO, 'Choose a game', getGameMenuKeyboard());
    return;
  }

  const state = await getCardsState(userId);
  if (!state) {
    await ctx.reply('Game session expired. Returning to main menu.', getGameMenuKeyboard());
    return;
  }

  const selectedCard = Number(ctx.callbackQuery?.data?.split('_')[1]);
  const username = ctx.from?.username ? `@${ctx.from.username}` : 'unknown';
  const isVipGame = state.game === 'vip_cards';

  if (state.isForcedLoss || state.bombCards.includes(selectedCard)) {
    const lostLevel = state.level;
    await resetCardsState(userId);
    await replyWithMenuPhoto(
      ctx,
      MEDIA.LOSS_PHOTO,
      isVipGame
        ? 'Booom💥 It looks like you chose the wrong card and lost.\nAll rewards you earned will still be sent to your direct messages.'
        : 'Booom💥It looks like you chose the wrong card and lost. All the photos you win will be sent to you in direct messages!',
      getBackToStartKeyboard()
    );
    await insertGameLog(userId, ctx.from?.username || null, state.game, state.isTrialMode && !isVipGame ? 'trial_bomb_loss' : 'bomb_loss', `level=${lostLevel} card=${selectedCard}`);
    sendAdminLog(`💣 ${state.isTrialMode && !isVipGame ? 'Trial Cards' : (isVipGame ? 'VIP Cards' : 'Cards')} bomb loss\n\nUser: ${username}\nLevel: ${lostLevel}\nCard: ${selectedCard}`).catch((err) => {
      console.error('Admin log delivery failed:', err?.message || err);
    });
    return;
  }

  const currentLevel = state.level;

  if (isVipGame) {
    if (currentLevel >= 6) {
      await resetCardsState(userId);
      await replyWithMenuPhoto(ctx, MEDIA.WIN_PHOTO, VIP_LEVEL_WIN_TEXTS[6], getBackToStartKeyboard());
      await insertGameLog(userId, ctx.from?.username || null, state.game, 'final_win', `level=${currentLevel}`);
      sendAdminLog(`🏆 VIP Cards final win\n\nUser: ${username}\nLevel: ${currentLevel}`).catch((err) => {
        console.error('Admin log delivery failed:', err?.message || err);
      });
      return;
    }

    if (currentLevel === 5) {
      await saveCardsState(userId, state.game, 6, [1, 2, 3], [], false);
      await replyWithMenuPhoto(ctx, MEDIA.WIN_PHOTO, VIP_LEVEL_WIN_TEXTS[5]);
      await insertGameLog(userId, ctx.from?.username || null, state.game, 'level_success', `level=${currentLevel}`);
      sendAdminLog(`🃏 VIP Card level win\n\nUser: ${username}\nLevel: ${currentLevel}`).catch((err) => {
        console.error('Admin log delivery failed:', err?.message || err);
      });
      await ctx.reply('Choose one of the cards', getCardPickKeyboard());
      return;
    }

    const nextLevel = currentLevel + 1;
    const nextLayout = generateCardsLayout(nextLevel);
    await saveCardsState(userId, state.game, nextLevel, nextLayout.correctCards, nextLayout.bombCards, false);
    await replyWithMenuPhoto(ctx, MEDIA.WIN_PHOTO, VIP_LEVEL_WIN_TEXTS[currentLevel]);
    await insertGameLog(userId, ctx.from?.username || null, state.game, 'level_success', `level=${currentLevel}`);
    sendAdminLog(`🃏 VIP Card level win\n\nUser: ${username}\nLevel: ${currentLevel}`).catch((err) => {
      console.error('Admin log delivery failed:', err?.message || err);
    });
    await ctx.reply('Choose one of the cards', getCardPickKeyboard());
    return;
  }

  if (state.isTrialMode) {
    if (currentLevel === 1) {
      await saveCardsState(userId, state.game, 2, [], [1, 2, 3], true, true);
    } else {
      await saveCardsState(userId, state.game, currentLevel, [], [1, 2, 3], true, true);
    }
  } else if (currentLevel >= 5) {
    await saveCardsState(userId, state.game, currentLevel, [], [1, 2, 3], true, false);
  } else {
    const nextLevel = currentLevel + 1;
    const nextLayout = generateCardsLayout(nextLevel);
    await saveCardsState(userId, state.game, nextLevel, nextLayout.correctCards, nextLayout.bombCards, false, false);
  }

  await replyWithMenuPhoto(
    ctx,
    MEDIA.WIN_PHOTO,
    state.isTrialMode && currentLevel === 1
      ? `${LEVEL_WIN_TEXTS[currentLevel]}

Tutorial/Demo mode: level 2 is a guaranteed bomb.`
      : LEVEL_WIN_TEXTS[currentLevel]
  );
  await insertGameLog(userId, ctx.from?.username || null, state.game, state.isTrialMode ? 'trial_level_success' : 'level_success', `level=${currentLevel}`);
  sendAdminLog(`🃏 ${state.isTrialMode ? 'Trial Cards' : 'Card'} level win

User: ${username}
Level: ${currentLevel}`).catch((err) => {
    console.error('Admin log delivery failed:', err?.message || err);
  });
  await ctx.reply('Choose one of the cards', getCardPickKeyboard());
});

bot.action('back_start', async (ctx) => {
  await ctx.answerCbQuery();

  const userId = ctx.from?.id;
  if (userId) {
    await resetCardsState(userId);
  }

  await replyWithMenuPhoto(ctx, MEDIA.MAIN_MENU_PHOTO, 'Welcome to Molly Games!', getStartKeyboard());
});

bot.catch((err, ctx) => {
  console.error('Bot error:', {
    updateType: ctx?.updateType,
    message: err?.message
  });
});

app.use(express.json());

app.get('/health', (_req, res) => {
  res.status(200).send('ok');
});

app.use((req, res, next) => {
  if (req.path === WEBHOOK_PATH && req.method !== 'POST') {
    return res.status(405).send('method_not_allowed');
  }

  return next();
});

app.use((req, _res, next) => {
  if (req.path === WEBHOOK_PATH && req.method === 'POST') {
    console.log('Webhook update received', {
      updateId: req.body?.update_id,
      hasMessage: Boolean(req.body?.message),
      hasCallbackQuery: Boolean(req.body?.callback_query)
    });
  }

  return next();
});

app.use(bot.webhookCallback(WEBHOOK_PATH));

app.use((err, _req, res, _next) => {
  console.error('HTTP error:', err?.message || err);
  res.status(500).send('internal_error');
});

async function waitForDatabaseReady() {
  const retryDelayMs = Number(process.env.DB_CONNECT_RETRY_MS) || 5000;

  while (true) {
    try {
      await query('SELECT 1');
      await initDb();
      console.log('Database connection is ready');
      return;
    } catch (err) {
      console.error(`Database startup failed. Retrying in ${retryDelayMs}ms:`, err?.message || err);
      await new Promise((resolve) => setTimeout(resolve, retryDelayMs));
    }
  }
}

async function startServer() {
  await waitForDatabaseReady();

  const server = app.listen(PORT, () => {
    console.log(`HTTP server listening on ${PORT}`);
  });

  try {
    if (RENDER_EXTERNAL_URL) {
      const baseUrl = RENDER_EXTERNAL_URL.replace(/\/$/, '');
      const webhookUrl = `${baseUrl}${WEBHOOK_PATH}`;

      await bot.telegram.setWebhook(webhookUrl);
      console.log(`Webhook mode enabled at startup: ${webhookUrl}`);
    } else {
      await bot.telegram.deleteWebhook({ drop_pending_updates: false });
      await bot.launch();
      console.log('Polling mode enabled for local development');
    }
  } catch (err) {
    console.error('Startup error:', err?.message || err);
    server.close(() => process.exit(1));
    return;
  }

  startRenderSelfPing();

  const gracefulShutdown = async (signal) => {
    console.log(`Received ${signal}, shutting down...`);

    try {
      await bot.stop(signal);
    } catch (err) {
      console.error('Bot shutdown error:', err?.message || err);
    }

    server.close(async () => {
      try {
        await closeDb();
      } catch (err) {
        console.error('DB shutdown error:', err?.message || err);
      }
      process.exit(0);
    });
  };

  process.once('SIGINT', () => gracefulShutdown('SIGINT'));
  process.once('SIGTERM', () => gracefulShutdown('SIGTERM'));
}

startServer();
