# MollyGames Arcade · V13 staging
This is an isolated Node.js + SQLite test build. It does not use the live bot, Supabase, payments, or prize delivery. The old standalone V12 remains unchanged in `miniapp-arcade/`.

## Windows, local test (Node.js 24+)
Extract the ZIP. Open PowerShell in the extracted folder.

```powershell
$env:MG_LOCAL="1"
node server.cjs
```

Leave it running. Open **http://127.0.0.1:4180** once to register the local test player `@demo`.
In a **second** PowerShell in that same folder:

```powershell
$env:MG_LOCAL="1"
node server.cjs grant @demo wheel 3
node server.cjs grant @demo vip_cards 1
```

The page reads balances every 2.5 s while idle and after game actions. Home shows the total with a separate number on each game; inside a game the blue counter shows only its balance. Each game has a cap of 100 on its own balance. Blue tickets are separate from golden tickets. A wheel charges once on Spin; cards charge once per new round, not per level and not on resume. The local server listens on loopback only. Do not deploy with `MG_LOCAL=1`.

## Separate Telegram test bot (not deployed)
Run with Node.js 24+, a persistent writable SQLite path (`DB_FILE`) and `BOT_TOKEN`, `WEBHOOK_SECRET` (16+ safe characters), and comma-separated numeric `ADMIN_IDS`. Serve it behind HTTPS on a **separate test bot**. Configure that bot’s Mini App URL and its webhook at `/telegram/webhook` with the same secret using Telegram's official tooling. No credentials belong in the repository or the chat. Player must open the test Mini App or send the test bot /start once before receiving tickets. For the same account, a username is a lookup shortcut; balances are keyed by Telegram ID. Example in the test bot's private chat:

```text
/addspins @username wheel 3
/addspins @username vip_wheel 1
/addspins @username femdom_wheel 1
/addspins @username cards 1
/addspins @username vip_cards 1
```

The game server verifies Telegram init data. The webhook requires its secret and grants are restricted by numeric admin ID. Re-delivered grant updates and repeated spin operation IDs do not debit or grant twice. Keep this server separate from the production bot and data until the actual Telegram integration, deployment controls, and prize delivery are reviewed and tested. There is no award fulfillment or payment flow in this build.

## Tests

```sh
node test.cjs
node ui-test.cjs
```

The first test uses signed synthetic Telegram updates on loopback; it never contacts Telegram. The second exercises page event handlers against a real local HTTP server with a simulated DOM.
