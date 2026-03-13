const express = require("express");
const { Telegraf, Markup } = require("telegraf");

const BOT_TOKEN = "8721496444:AAH1c4XTcDegDMX_h5NWWaMCVnhYb01Hp8U";

const token = process.env.BOT_TOKEN || BOT_TOKEN;
const PORT = Number(process.env.PORT) || 3000;
const RENDER_EXTERNAL_URL = process.env.RENDER_EXTERNAL_URL;
const WEBHOOK_PATH = "/telegram/webhook";

if (!token) {
  throw new Error("BOT_TOKEN не задан");
}

const app = express();
const bot = new Telegraf(token);

bot.start(async (ctx) => {
  await ctx.reply(
    "Выбери игру",
    Markup.inlineKeyboard([
      [Markup.button.callback("Колесо фортуны", "wheel")],
      [Markup.button.callback("Карты", "cards")]
    ])
  );
});

bot.action("wheel", async (ctx) => {
  await ctx.answerCbQuery();
});

bot.action("cards", async (ctx) => {
  await ctx.answerCbQuery();
});

app.get("/health", (_req, res) => {
  res.status(200).send("ok");
});

app.use(express.json());
app.use(WEBHOOK_PATH, bot.webhookCallback(WEBHOOK_PATH));

app.use((err, _req, res, _next) => {
  console.error("HTTP error:", err);
  res.status(500).send("internal_error");
});

bot.catch((err) => {
  console.error("Bot error:", err);
});

async function start() {
  if (RENDER_EXTERNAL_URL) {
    const baseUrl = RENDER_EXTERNAL_URL.replace(/\/$/, "");
    const webhookUrl = `${baseUrl}${WEBHOOK_PATH}`;

    await bot.telegram.setWebhook(webhookUrl);
    console.log(`Webhook set: ${webhookUrl}`);
  } else {
    await bot.telegram.deleteWebhook({ drop_pending_updates: false });
    await bot.launch();
    console.log("RENDER_EXTERNAL_URL не найден, запущен polling для локальной разработки");

    const stop = (signal) => {
      bot.stop(signal);
      process.exit(0);
    };

    process.once("SIGINT", () => stop("SIGINT"));
    process.once("SIGTERM", () => stop("SIGTERM"));
  }

  app.listen(PORT, () => {
    console.log(`HTTP server listening on ${PORT}`);
  });
}

start().catch((err) => {
  console.error("Startup error:", err);
  process.exit(1);
});
