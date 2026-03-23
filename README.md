# MollyGames Telegram Bot

Телеграм-бот на **Node.js + Express + Telegraf** для деплоя на Render.

## Что делает бот
- `/start` → открывает главное меню.
- Есть игровые режимы: Wheel, Femdom Wheel, Cards, VIP Wheel, VIP Cards.
- Доступ к играм и состояния карточной игры хранятся в PostgreSQL.
- `GET /health` → `ok`.

## Переменные окружения
- `BOT_TOKEN` (обязательно)
- `DATABASE_URL` (обязательно)
- `PORT` (опционально, по умолчанию `3000`)
- `RENDER_EXTERNAL_URL` (Render задает автоматически; если есть — включается webhook-режим)
- `DB_CONNECT_RETRY_MS` (опционально, задержка между ретраями подключения к БД, по умолчанию `5000`)
- `ENABLE_GAME_LOGS` (опционально, по умолчанию `false`; если `true`, бот создаёт таблицу `game_logs` и пишет в неё события)

### Важно для Supabase
Для Render → Supabase используйте **Session Pooler** connection string (порт **5432**), а не direct connection.

Пример формата:

```text
postgresql://<user>:<password>@<project-ref>.pooler.supabase.com:5432/postgres
```

## SQL-схема для новой пустой БД
Файл с полной схемой для этого бота:

- `sql/supabase_init_mollygames.sql`

Его можно выполнить целиком в Supabase SQL Editor.

## Установка зависимостей
```bash
npm install
```

## Локальный запуск
```bash
BOT_TOKEN=<your_telegram_bot_token> DATABASE_URL=<postgres_url> npm start
```

Если `RENDER_EXTERNAL_URL` не задан, бот запускается в **polling** режиме (для локальной разработки).

## Деплой на Render
1. Запушьте проект в GitHub/GitLab.
2. В Render: **New + → Blueprint**.
3. Выберите репозиторий (Render прочитает `render.yaml`).
4. В Environment добавьте `BOT_TOKEN` и `DATABASE_URL`.
5. Запустите деплой.

На Render бот автоматически перейдет в **webhook** режим и зарегистрирует webhook на:
`$RENDER_EXTERNAL_URL/telegram/webhook`.
