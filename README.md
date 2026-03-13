# Минимальный Telegram-бот (Node.js + Express + Telegraf) для Render

## Архитектура проекта

Проект специально сделан максимально простым и без лишних зависимостей:

- `server.js` — единая точка входа:
  - поднимает HTTP сервер на `process.env.PORT`;
  - отдает `GET /health` → `ok`;
  - настраивает Telegram-бота на Telegraf;
  - обрабатывает `/start` и inline-кнопки;
  - при наличии `process.env.RENDER_EXTERNAL_URL` работает через **webhook**;
  - если `RENDER_EXTERNAL_URL` нет, автоматически включает **polling** (локальный режим).
- `package.json` — зависимости и команда запуска `npm start`.
- `render.yaml` — безопасный для коммита blueprint Render без секретов.
- `.gitignore` — исключает `node_modules`, `.env` и служебные файлы.

## Функционал

### `/start`
Бот отправляет сообщение:

`Выбери игру`

С inline-кнопками:
1. `Колесо фортуны` (`callback_data: wheel`)
2. `Карты` (`callback_data: cards`)

### Нажатие кнопок
- Только `answerCbQuery`.
- Без бизнес-логики, игр, оплаты и т.д.

## Полные файлы проекта

### 1) `package.json`

```json
{
  "name": "mollygames-telegram-bot",
  "version": "1.0.0",
  "description": "Минимальный Telegram-бот на Node.js/Express/Telegraf для Render",
  "main": "server.js",
  "scripts": {
    "start": "node server.js"
  },
  "engines": {
    "node": ">=18"
  },
  "dependencies": {
    "express": "^4.19.2",
    "telegraf": "^4.16.3"
  }
}
```

### 2) `server.js`

```js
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
```

### 3) `render.yaml`

```yaml
services:
  - type: web
    name: mollygames-telegram-bot
    runtime: node
    plan: free
    buildCommand: npm install
    startCommand: npm start
    envVars:
      - key: NODE_ENV
        value: production
      - key: BOT_TOKEN
        sync: false
```

### 4) `README.md`

Этот файл (текущий).

### 5) `.gitignore`

```gitignore
node_modules
.env
npm-debug.log*
yarn-debug.log*
yarn-error.log*
.DS_Store
```

---

## Пошаговый деплой на Render

> Ниже — полный безопасный сценарий без хранения секретов в `render.yaml`.

1. **Создайте репозиторий** (GitHub/GitLab) и загрузите эти файлы.
2. Откройте [Render Dashboard](https://dashboard.render.com).
3. Нажмите **New +** → **Blueprint**.
4. Выберите репозиторий с этим проектом.
5. Render прочитает `render.yaml` и создаст web service.
6. В настройках сервиса откройте **Environment**.
7. Добавьте секретную переменную:
   - `BOT_TOKEN` = ваш токен Telegram-бота
8. Убедитесь, что сервис запускается командой:
   - `npm start`
9. Запустите деплой (**Manual Deploy** или автодеплой при push).
10. После успешного старта:
    - Render выставит `RENDER_EXTERNAL_URL` автоматически;
    - приложение на старте вызовет `setWebhook` на:
      - `https://<your-service>.onrender.com/telegram/webhook`
11. Проверьте health endpoint:
    - `GET https://<your-service>.onrender.com/health`
    - ответ должен быть `ok`.
12. Откройте Telegram, найдите бота, отправьте `/start`.
13. Проверьте, что приходят кнопки:
    - `Колесо фортуны`
    - `Карты`
14. Проверьте нажатия на кнопки:
    - нажатие не должно падать;
    - callback должен подтверждаться (`answerCbQuery`).

## Локальный запуск

1. Установите зависимости:
   ```bash
   npm install
   ```
2. (Опционально) задайте `BOT_TOKEN` через env, чтобы не использовать хардкод:
   ```bash
   export BOT_TOKEN="<your_token>"
   ```
3. Запустите:
   ```bash
   npm start
   ```
4. Так как `RENDER_EXTERNAL_URL` локально обычно отсутствует, включится polling.
5. Health-проверка локально:
   - `http://localhost:3000/health` → `ok`

