# MollyGames · Midnight Case
Standalone free demo with fictional, non-redeemable collectibles. No dependencies, payments, real inventory, production bot, or database. The UI is made for a mobile viewport. It is not registered in Telegram yet.

## Try it
From the repository root, with Node.js 18+:

```sh
node miniapp-demo/server.cjs
```

Open http://127.0.0.1:4173 in Chrome, or use Chrome's mobile device preview. Click **Open free case**. The server picks a result from the request ID before the reel animates. Reloading during a spin keeps its ID in the current tab; tapping again resumes it. Reduced-motion mode skips the animation and still shows the same result.

The result is keyed to the server process by default. To keep the same result for a given ID across demo server restarts, configure the same `DEMO_SEED` on each run. There is no real player balance or stake. This local prototype does not use Telegram identity or implement production authentication.

To put it inside Telegram next: move over the static UI, replace the local fetch with a Telegram Serverless endpoint, and test from an HTTPS Mini App on a separate test bot. Do not alter production bot settings for this trial.
