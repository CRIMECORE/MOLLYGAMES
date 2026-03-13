const express = require('express');
const { Telegraf, Markup } = require('telegraf');

const PORT = Number(process.env.PORT) || 3000;
const BOT_TOKEN = process.env.BOT_TOKEN;
const RENDER_EXTERNAL_URL = process.env.RENDER_EXTERNAL_URL;
const WEBHOOK_PATH = '/telegram/webhook';

if (!BOT_TOKEN) {
  throw new Error('BOT_TOKEN is required');
}

const app = express();
const bot = new Telegraf(BOT_TOKEN);

const gameKeyboard = Markup.inlineKeyboard([
  [Markup.button.callback('Колесо фортуны', 'wheel')],
  [Markup.button.callback('Карты', 'cards')]
]);

bot.start(async (ctx) => {
  await ctx.reply('Выбери игру', gameKeyboard);
});

bot.action(['wheel', 'cards'], async (ctx) => {
  await ctx.answerCbQuery();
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

// Telegram webhook endpoint.
app.use(WEBHOOK_PATH, bot.webhookCallback(WEBHOOK_PATH));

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
      console.log(`Webhook mode enabled: ${webhookUrl}`);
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
