# MollyGames: закрытый тест в Telegram

Этот запуск не заменяет действующего MollyGames, не подключает платежи и не отправляет призовые файлы. До теста с пользователями нужны отдельная проверка требований Telegram к контенту, правилам выдачи призов и хранению данных. Не пересылайте токен в чат и не используйте токен живого бота.

## 1. Отдельный тестовый бот

В [@BotFather](https://t.me/BotFather) выполните `/newbot`. Сохраните токен у себя. Дальнейшие команды запускаются в PowerShell из папки `miniapp-tickets` (Node.js 24+).

Установите переменные локально. Команда чтения токена не отображает ввод:

```powershell
$env:BOT_TOKEN = Read-Host "Test bot token" -MaskInput
$env:TEST_BOT_USERNAME = "@your_test_bot"
$env:ADMIN_PROBE = "mg_" + (node -p "require('node:crypto').randomBytes(16).toString('hex')")
"/start " + $env:ADMIN_PROBE
```

Скопируйте напечатанную команду **в личку тестовому боту**. Она не нужна никому другому. Затем выполните `node connect-telegram.cjs --find-admin` в PowerShell. Скрипт напечатает ваш числовой Telegram ID для `ADMIN_IDS`; бот должен быть без вебхука на этом шаге.

Создайте пароль вебхука локально и сохраните его, чтобы вставить в Render:

```powershell
$env:WEBHOOK_SECRET = node -p "require('node:crypto').randomBytes(32).toString('hex')"
$env:WEBHOOK_SECRET | Set-Clipboard
```

## 2. Новый сервис Render

Создайте **New → Web Service** для [CRIMECORE/MOLLYGAMES](https://github.com/CRIMECORE/MOLLYGAMES). Не редактируйте существующий сервис бота.

- Branch: `demo/telegram-case-reel`
- Root Directory: `miniapp-tickets`
- Runtime: Node
- Build Command: `node --check server.cjs`
- Start Command: `node server.cjs`
- Health Check Path: `/health`
- Переменные окружения: `NODE_VERSION=24.22.1`, `BOT_TOKEN` нового бота, `WEBHOOK_SECRET` из PowerShell, `ADMIN_IDS` с вашим числовым ID. **Не** устанавливайте `MG_LOCAL`.

Для краткого прогона подойдёт Free. [Бесплатный Render теряет локальную SQLite при рестарте, redeploy и засыпании](https://render.com/docs/free#local-files-lost-on-redeploy). Не храните там настоящие балансы и не выбирайте тариф с оплатой, если его не планировали. Для постоянного запуска нужна отдельная проверка постоянной базы.

## 3. Включите кнопку Play

Когда новый сервис запустится, скопируйте его HTTPS-адрес в ту же сессию PowerShell:

```powershell
$env:APP_URL = "https://your-test-service.onrender.com"
node connect-telegram.cjs
```

Скрипт проверяет имя бота, адрес сервиса и здоровье приложения. Он откажется перезаписывать другой вебхук или другую кнопку Mini App. Если Telegram подтвердит настройки, он выведет ссылку на тестового бота. [Кнопка Mini App](https://core.telegram.org/bots/webapps#launching-mini-apps-from-the-menu-button).

Откройте **Play** в новом боте. Чтобы проверить выдачу, отправьте ему из админского аккаунта `/addspins @your_telegram_username wheel 1` после первого входа в Mini App.

Проверка: число билетов увеличилось → Classic открылся → VIP остался закрыт → один Spin списал один билет. Если смените токен или пароль вебхука, задайте одинаковые параметры в сервисе и подключающем скрипте.
