# MollyGames Telegram Bot

Минимальный каркас Telegram-бота на **Node.js + Express + Telegraf** для деплоя на Render.

## Что делает бот
- `/start` → отправляет сообщение **«Выбери игру»**.
- Показывает inline-кнопки:
  - `Колесо фортуны` (`callback_data: wheel`)
  - `Карты` (`callback_data: cards`)
- На нажатия отвечает `answerCbQuery` (без игровой логики).
- `GET /health` → `ok`.

## Переменные окружения
- `BOT_TOKEN` (обязательно)
- `PORT` (опционально, по умолчанию `3000`)
- `RENDER_EXTERNAL_URL` (Render задает автоматически; если есть — включается webhook-режим)

## Установка зависимостей
```bash
npm install
```

## Локальный запуск
```bash
BOT_TOKEN=<your_telegram_bot_token> npm start
```

Если `RENDER_EXTERNAL_URL` не задан, бот запускается в **polling** режиме (для локальной разработки).

## Деплой на Render
1. Запушьте проект в GitHub/GitLab.
2. В Render: **New + → Blueprint**.
3. Выберите репозиторий (Render прочитает `render.yaml`).
4. В Environment добавьте `BOT_TOKEN`.
5. Запустите деплой.

На Render бот автоматически перейдет в **webhook** режим и зарегистрирует webhook на:
`$RENDER_EXTERNAL_URL/telegram/webhook`.
