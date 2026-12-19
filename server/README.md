# The town server

One small Cloudflare Worker with one Durable Object, which holds the shared town. It runs on Cloudflare's free plan. How it plays is in `../DESIGN.md` under "Playing together".

## On this Mac

Once: `npm install` in this folder, and make `server/.dev.vars` (not in git) holding `FAMILY_CODE=test-cats`.

```
npm run dev
```

Serve the game from the folder above (`python3 -m http.server 8820`) and open http://localhost:8820/#k=test-cats. Send in pretend players with `node tools/fake_players.mjs`.

To try real phones on the same Wi-Fi, use `npm run lan` instead and open `http://<this Mac's address>:8820/#k=test-cats` on each phone.

## Going live

1. `npx wrangler login` (needs a free Cloudflare account).
2. `npm run deploy`. It prints the address, which is `https://falmouth-cats.falmouth-cats-server.workers.dev` on the family's account.
3. `npx wrangler secret put FAMILY_CODE`, and type a code of letters, numbers and dashes. Keep it out of the repo.
4. Put the address in `LIVE` in `../js/town-link.js`, starting `wss://`.
5. `npm run stamp` in the folder above, commit and push.
6. The family link is `https://lambsubstitute.github.io/falmouth-cats/#k=<code>`.

Deploy the server before pushing the game when both change.

## Starting the totals at zero

Change `TOWN_NAME` in `wrangler.jsonc` and deploy. That starts a brand new town. The old one is kept, and changing the name back returns to it. Do this after testing, before giving out the link.
