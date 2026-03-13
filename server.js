const express = require('express');
const https = require('https');
const { Telegraf, Markup } = require('telegraf');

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

const cardsStateByUser = {};
const userAccess = {};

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

  if (level >= 6) {
    return {
      correctCards: [],
      bombCards: positions
    };
  }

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

function resetCardsState(userId) {
  delete cardsStateByUser[userId];
}

function ensureCardsState(userId) {
  const state = cardsStateByUser[userId];
  if (!state) {
    return null;
  }

  return state;
}

function normalizeUsername(username) {
  return String(username || '').replace(/^@/, '').toLowerCase();
}

function isAdminUsername(username) {
  const normalized = normalizeUsername(username);
  return ADMIN_USERNAMES.map(normalizeUsername).includes(normalized);
}

function ensureAccessUser(username) {
  const normalized = normalizeUsername(username);
  if (!normalized) {
    return null;
  }

  if (!userAccess[normalized]) {
    userAccess[normalized] = { wheel: 0, cards: 0 };
  }

  return userAccess[normalized];
}

async function getNormalizedUsernameOrReply(ctx) {
  const normalized = normalizeUsername(ctx.from?.username);
  if (!normalized) {
    await ctx.reply('You need a Telegram username to play. Please set a username in Telegram settings first.');
    return null;
  }

  return normalized;
}

function consumeGameAccess(username, game) {
  const access = ensureAccessUser(username);
  if (!access || !Number.isInteger(access[game]) || access[game] <= 0) {
    return false;
  }

  access[game] -= 1;
  return true;
}

async function sendAdminLog(message) {
  const admins = [...new Set(ADMIN_USERNAMES.map(normalizeUsername).filter(Boolean))];

  for (const admin of admins) {
    try {
      await bot.telegram.sendMessage(`@${admin}`, message);
    } catch (err) {
      console.error('Admin log delivery failed:', {
        admin,
        message: err?.message || err
      });
    }
  }
}

function startRenderSelfPing() {
  if (!RENDER_EXTERNAL_URL) {
    return;
  }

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

  if (command === '/grant') {
    if (!['wheel', 'cards'].includes(gameRaw)) {
      return;
    }

    const amount = Number(amountRaw);
    if (!Number.isInteger(amount) || amount < 0) {
      return;
    }

    const access = ensureAccessUser(targetUsername);
    access[gameRaw] = amount;
    await ctx.reply(`Granted ${gameRaw} ${amount} to @${targetUsername}`);
    return;
  }

  if (command === '/revoke') {
    if (!['wheel', 'cards'].includes(gameRaw)) {
      return;
    }

    const access = ensureAccessUser(targetUsername);
    access[gameRaw] = 0;
    await ctx.reply(`Revoked ${gameRaw} for @${targetUsername}`);
    return;
  }

  if (command === '/check') {
    const access = ensureAccessUser(targetUsername);
    await ctx.reply(`@${targetUsername}\nwheel: ${access.wheel}\ncards: ${access.cards}`);
  }
});

bot.start(async (ctx) => {
  console.log('Received /start', {
    chatId: ctx.chat?.id,
    fromId: ctx.from?.id
  });

  const userId = ctx.from?.id;
  if (userId) {
    resetCardsState(userId);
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

  if (!consumeGameAccess(normalizedUsername, 'wheel')) {
    await ctx.reply('You need to pay first to play.');
    return;
  }

  const prize = getWeightedWheelPrize();
  const username = ctx.from?.username ? `@${ctx.from.username}` : 'unknown';

  await ctx.reply(`Congratulations! You won ${prize}! I will send it in ur Dm!`, getBackKeyboard());
  await sendAdminLog(`🎰 Wheel win\n\nUser: ${username}\nPrize: ${prize}`);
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

  if (!consumeGameAccess(normalizedUsername, 'cards')) {
    await ctx.reply('You need to pay first to play.');
    return;
  }

  const userId = ctx.from?.id;
  if (!userId) {
    await ctx.reply('Choose a game', getMainMenuKeyboard());
    return;
  }

  cardsStateByUser[userId] = {
    level: 1,
    ...generateCardsLayout(1)
  };

  await ctx.reply('Choose one of the cards', getCardPickKeyboard());
});

bot.action(['card_1', 'card_2', 'card_3'], async (ctx) => {
  await ctx.answerCbQuery();

  const userId = ctx.from?.id;
  if (!userId) {
    await ctx.reply('Choose a game', getMainMenuKeyboard());
    return;
  }

  const state = ensureCardsState(userId);
  if (!state) {
    await ctx.reply('Game session expired. Returning to main menu.', getMainMenuKeyboard());
    return;
  }

  const selectedCard = Number(ctx.callbackQuery?.data?.split('_')[1]);
  const username = ctx.from?.username ? `@${ctx.from.username}` : 'unknown';

  if (state.bombCards.includes(selectedCard)) {
    const lostLevel = state.level;
    resetCardsState(userId);
    await ctx.reply(
      'Booom💥It looks like you chose the wrong card and lost. All the photos you win will be sent to you in direct messages!',
      getBackKeyboard()
    );
    await sendAdminLog(`💣 Cards bomb loss\n\nUser: ${username}\nLevel: ${lostLevel}\nCard: ${selectedCard}`);
    return;
  }

  const currentLevel = state.level;

  if (currentLevel >= 6) {
    resetCardsState(userId);
    await ctx.reply(
      'Booom💥It looks like you chose the wrong card and lost. All the photos you win will be sent to you in direct messages!',
      getBackKeyboard()
    );
    await sendAdminLog(`💣 Cards bomb loss\n\nUser: ${username}\nLevel: ${currentLevel}\nCard: ${selectedCard}`);
    return;
  }

  const nextLevel = currentLevel + 1;
  cardsStateByUser[userId] = {
    level: nextLevel,
    ...generateCardsLayout(nextLevel)
  };

  await ctx.reply(LEVEL_WIN_TEXTS[currentLevel]);
  await sendAdminLog(`🃏 Card level win\n\nUser: ${username}\nLevel: ${currentLevel}`);
  await ctx.reply('Choose one of the cards', getCardPickKeyboard());
});

bot.action('back_main', async (ctx) => {
  await ctx.answerCbQuery();

  const userId = ctx.from?.id;
  if (userId) {
    resetCardsState(userId);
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

// Health endpoint for Render checks.
app.get('/health', (_req, res) => {
  res.status(200).send('ok');
});

// Allow only POST requests for Telegram webhook updates.
app.use((req, res, next) => {
  if (req.path === WEBHOOK_PATH && req.method !== 'POST') {
    return res.status(405).send('method_not_allowed');
  }

  return next();
});

// Diagnostic log for incoming webhook updates.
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

// Telegram webhook endpoint.
app.use(bot.webhookCallback(WEBHOOK_PATH));

app.use((err, _req, res, _next) => {
  console.error('HTTP error:', err?.message || err);
  res.status(500).send('internal_error');
});

async function startServer() {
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

    server.close(() => process.exit(0));
  };

  process.once('SIGINT', () => gracefulShutdown('SIGINT'));
  process.once('SIGTERM', () => gracefulShutdown('SIGTERM'));
}

startServer();
