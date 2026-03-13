const express = require('express');
const https = require('https');
const { Telegraf, Markup } = require('telegraf');
const { query, initDb, closeDb } = require('./db');

const PORT = Number(process.env.PORT) || 3000;
const BOT_TOKEN = process.env.BOT_TOKEN;
const RENDER_EXTERNAL_URL = process.env.RENDER_EXTERNAL_URL;
const WEBHOOK_PATH = '/telegram/webhook';

const ADMIN_USERNAMES = ['gabbyfordog'];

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

function getMainMenuKeyboard() {
  return Markup.inlineKeyboard([
    [Markup.button.callback('Wheel of Fortune 🎰', 'wheel')],
    [Markup.button.callback('Cards ♣️♥️♠️♦️', 'cards')]
  ]);
}

function getWheelMenuKeyboard() {
  return Markup.inlineKeyboard([
    [Markup.button.callback('Play 🔥', 'wheel_play')],
    [Markup.button.callback('Prizes 🎁', 'wheel_prizes')],
    [Markup.button.callback('Back 🔙', 'back_main')]
  ]);
}

function getBackKeyboard() {
  return Markup.inlineKeyboard([[Markup.button.callback('Back 🔙', 'back_main')]]);
}

function getCardsMenuKeyboard() {
  return Markup.inlineKeyboard([
    [Markup.button.callback('Play 🔥', 'cards_start')],
    [Markup.button.callback('Back 🔙', 'back_main')]
  ]);
}

function getCardPickKeyboard() {
  return Markup.inlineKeyboard([
    [Markup.button.callback('1', 'card_1')],
    [Markup.button.callback('2', 'card_2')],
    [Markup.button.callback('3', 'card_3')]
  ]);
}

function pickRandom(items) {
  return items[Math.floor(Math.random() * items.length)];
}

function getWeightedWheelPrize() {
  const roll = Math.random();

  if (roll < 0.5) {
    return pickRandom(['Stockings', 'Bare feet', 'Armpits']);
  }

  if (roll < 0.95) {
    return pickRandom(['Butt in panties', 'Pussy in panties']);
  }

  if (roll < 0.999) {
    return pickRandom(['Boobs', 'BJ']);
  }

  return 'Bare butt';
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

async function createCardsState(telegramId, level, correctCards, bombCards, isForcedLoss = false) {
  const result = await query(
    `
      INSERT INTO cards_state (telegram_id, level, is_forced_loss, correct_cards, bomb_cards, updated_at)
      VALUES ($1, $2, $3, $4, $5, NOW())
      ON CONFLICT (telegram_id) DO NOTHING
      RETURNING telegram_id
    `,
    [telegramId, level, isForcedLoss, JSON.stringify(correctCards), JSON.stringify(bombCards)]
  );

  return result.rowCount === 1;
}

async function saveCardsState(telegramId, level, correctCards, bombCards, isForcedLoss = false) {
  await query(
    `
      INSERT INTO cards_state (telegram_id, level, is_forced_loss, correct_cards, bomb_cards, updated_at)
      VALUES ($1, $2, $3, $4, $5, NOW())
      ON CONFLICT (telegram_id)
      DO UPDATE SET
        level = EXCLUDED.level,
        is_forced_loss = EXCLUDED.is_forced_loss,
        correct_cards = EXCLUDED.correct_cards,
        bomb_cards = EXCLUDED.bomb_cards,
        updated_at = NOW()
    `,
    [telegramId, level, isForcedLoss, JSON.stringify(correctCards), JSON.stringify(bombCards)]
  );
}

async function getCardsState(telegramId) {
  const result = await query('SELECT level, is_forced_loss, correct_cards, bomb_cards FROM cards_state WHERE telegram_id = $1', [telegramId]);
  if (!result.rows[0]) {
    return null;
  }

  return {
    level: Number(result.rows[0].level),
    isForcedLoss: Boolean(result.rows[0].is_forced_loss),
    correctCards: JSON.parse(result.rows[0].correct_cards),
    bombCards: JSON.parse(result.rows[0].bomb_cards)
  };
}

async function resetCardsState(telegramId) {
  await query('DELETE FROM cards_state WHERE telegram_id = $1', [telegramId]);
}

async function insertGameLog(telegramId, username, game, eventType, details) {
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
    await upsertUser(ctx.from);
  } catch (err) {
    console.error('Failed to upsert user:', err?.message || err);
  }

  return next();
});

bot.command(['grant', 'revoke', 'check'], async (ctx) => {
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

  if (command === '/grant') {
    if (!['wheel', 'cards'].includes(gameRaw)) {
      return;
    }

    const amount = Number(amountRaw);
    if (!Number.isInteger(amount) || amount < 0) {
      return;
    }

    await setAccess(targetTelegramId, gameRaw, amount);
    await insertGameLog(ctx.from?.id, ctx.from?.username || null, 'admin', 'grant', `target=@${targetUsername} game=${gameRaw} tries=${amount}`);
    await ctx.reply(`Granted ${gameRaw} ${amount} to @${targetUsername}`);
    return;
  }

  if (command === '/revoke') {
    if (!['wheel', 'cards'].includes(gameRaw)) {
      return;
    }

    await setAccess(targetTelegramId, gameRaw, 0);
    await insertGameLog(ctx.from?.id, ctx.from?.username || null, 'admin', 'revoke', `target=@${targetUsername} game=${gameRaw}`);
    await ctx.reply(`Revoked ${gameRaw} for @${targetUsername}`);
    return;
  }

  if (command === '/check') {
    const wheel = await getAccess(targetTelegramId, 'wheel');
    const cards = await getAccess(targetTelegramId, 'cards');
    await ctx.reply(`@${targetUsername}\nwheel: ${wheel}\ncards: ${cards}`);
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
  }

  await ctx.reply('Choose a game', getMainMenuKeyboard());
});

bot.action('wheel', async (ctx) => {
  await ctx.answerCbQuery();
  await ctx.reply('Press Play and spin the Wheel of Fortune to win photos of Molly!', getWheelMenuKeyboard());
});

bot.action('wheel_prizes', async (ctx) => {
  await ctx.answerCbQuery();
  await ctx.reply(
    'Prizes:\n\n⚪️ Stockings\n⚪️ Bare feet\n⚪️ Armpits\n🔵 Butt in panties\n🔵 Pussy in panties\n🟣 Boobs\n🟣 BJ\n🔴 Bare butt\n🟡 Pussy',
    getBackKeyboard()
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
    await ctx.reply('Choose a game', getMainMenuKeyboard());
    return;
  }

  if (!(await consumeGameAccess(userId, 'wheel'))) {
    await ctx.reply('You need to pay first to play.');
    return;
  }

  const prize = getWeightedWheelPrize();
  const username = ctx.from?.username ? `@${ctx.from.username}` : 'unknown';

  await ctx.reply(`Congratulations! You won ${prize}! I will send it in ur Dm!`, getBackKeyboard());
  await insertGameLog(userId, ctx.from?.username || null, 'wheel', 'win', `prize=${prize}`);
  sendAdminLog(`🎰 Wheel win\n\nUser: ${username}\nPrize: ${prize}`).catch((err) => {
    console.error('Admin log delivery failed:', err?.message || err);
  });
});

bot.action('cards', async (ctx) => {
  await ctx.answerCbQuery();
  await ctx.reply(
    'You need to undress Molly. Choose one of the cards, but be aware that one of them hides a bomb that resets your progress. With each correct card, you receive a reward in direct messages (a photo of Molly without a piece of clothing; the higher the level you reach, the less clothing she has on)',
    getCardsMenuKeyboard()
  );
});

bot.action('cards_start', async (ctx) => {
  await ctx.answerCbQuery();
  const normalizedUsername = await getNormalizedUsernameOrReply(ctx);
  if (!normalizedUsername) {
    return;
  }

  const userId = ctx.from?.id;
  if (!userId) {
    await ctx.reply('Choose a game', getMainMenuKeyboard());
    return;
  }

  const existingState = await getCardsState(userId);
  if (existingState) {
    await ctx.reply('You already have an active game. Choose a card or press Back.');
    return;
  }

  if (!(await consumeGameAccess(userId, 'cards'))) {
    await ctx.reply('You need to pay first to play.');
    return;
  }

  const layout = generateCardsLayout(1);
  const created = await createCardsState(userId, 1, layout.correctCards, layout.bombCards, false);

  if (!created) {
    await restoreGameAccess(userId, 'cards');
    await ctx.reply('You already have an active game. Choose a card or press Back.');
    return;
  }

  await ctx.reply('Choose one of the cards', getCardPickKeyboard());
});

bot.action(['card_1', 'card_2', 'card_3'], async (ctx) => {
  await ctx.answerCbQuery();

  const userId = ctx.from?.id;
  if (!userId) {
    await ctx.reply('Choose a game', getMainMenuKeyboard());
    return;
  }

  const state = await getCardsState(userId);
  if (!state) {
    await ctx.reply('Game session expired. Returning to main menu.', getMainMenuKeyboard());
    return;
  }

  const selectedCard = Number(ctx.callbackQuery?.data?.split('_')[1]);
  const username = ctx.from?.username ? `@${ctx.from.username}` : 'unknown';

  if (state.isForcedLoss || state.bombCards.includes(selectedCard)) {
    const lostLevel = state.level;
    await resetCardsState(userId);
    await ctx.reply(
      'Booom💥It looks like you chose the wrong card and lost. All the photos you win will be sent to you in direct messages!',
      getBackKeyboard()
    );
    await insertGameLog(userId, ctx.from?.username || null, 'cards', 'bomb_loss', `level=${lostLevel} card=${selectedCard}`);
    sendAdminLog(`💣 Cards bomb loss\n\nUser: ${username}\nLevel: ${lostLevel}\nCard: ${selectedCard}`).catch((err) => {
      console.error('Admin log delivery failed:', err?.message || err);
    });
    return;
  }

  const currentLevel = state.level;

  if (currentLevel >= 5) {
    await saveCardsState(userId, currentLevel, [], [1, 2, 3], true);
  } else {
    const nextLevel = currentLevel + 1;
    const nextLayout = generateCardsLayout(nextLevel);
    await saveCardsState(userId, nextLevel, nextLayout.correctCards, nextLayout.bombCards, false);
  }

  await ctx.reply(LEVEL_WIN_TEXTS[currentLevel]);
  await insertGameLog(userId, ctx.from?.username || null, 'cards', 'level_success', `level=${currentLevel}`);
  sendAdminLog(`🃏 Card level win\n\nUser: ${username}\nLevel: ${currentLevel}`).catch((err) => {
    console.error('Admin log delivery failed:', err?.message || err);
  });
  await ctx.reply('Choose one of the cards', getCardPickKeyboard());
});

bot.action('back_main', async (ctx) => {
  await ctx.answerCbQuery();

  const userId = ctx.from?.id;
  if (userId) {
    await resetCardsState(userId);
  }

  await ctx.reply('Choose a game', getMainMenuKeyboard());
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

async function startServer() {
  try {
    await query('SELECT 1');
    await initDb();
  } catch (err) {
    console.error('Database startup failed:', err?.message || err);
    process.exit(1);
  }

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
