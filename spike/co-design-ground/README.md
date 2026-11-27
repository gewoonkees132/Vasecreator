# Co-design ground check (throwaway)

Question: on Cloudflare's free plan, can one "room" (a Durable Object) hold open WebSockets, sleep without dropping them, and run a design check, and what happens when a check is heavy? Nothing here is ever merged; only the numbers go into the spec (section 4).

## Measured on the build machine (Node 24, second run, `node measure-local.mjs`)

| Design | Time | Points |
| --- | --- | --- |
| The eight presets with Knit | 0.8-3.3 ms | 2162-3710 |
| Tall and patterned (600 mm, 280 mm wide, Knit by points 1600, Soften 1) | 33 ms | 190,978 |
| Extreme (1000 mm, bead 0.5, layers 0.2) | 193 ms | 1,640,071 |

The free plan names 10 ms of CPU per request. Run locally with `wrangler dev` (no login, no CPU limit), the probe got: sockets yes, sleep yes, preset 20/20, tall 20/20, extreme 5/5. That proves the code works, not what Cloudflare allows. Only the real deploy answers that.

## Your part (about 10 minutes)

Everything happens in this folder: `spike/co-design-ground/` (run `npm install` once first).

1. `npx wrangler login`. A browser opens on Cloudflare. If you have no account, create a free one there (email and password, no card). It asks you to log in and then "Allow Wrangler to make changes to your account". Press Allow. The terminal says you are logged in.
2. `npx wrangler deploy`. The first time it may ask you to pick a `workers.dev` subdomain name for the account (any name; it becomes part of the address). It then prints an address like `https://vasecreator-ground-check.<name>.workers.dev`. Copy it.

## Measuring

Open two terminals in this folder.

- Terminal 1: `npx wrangler tail --format json`. It prints one JSON line per request; note `cpuTime` and `wallTime` for the `/check` requests (and any `outcome` that is not `ok`, such as an exceeded-CPU one).
- Terminal 2: `node probe.mjs https://vasecreator-ground-check.<name>.workers.dev`. It takes about two minutes (a 90 second silence is part of it). It ends with a summary that maps onto the "Measured" lines of the spec: sockets yes/no, sleep yes/no, and for each case how many checks answered and the status of the ones that did not.

Send me the summary and a few of the tail lines per case.

## Clean up

`npx wrangler delete` (answer yes). That removes the Worker and the room data from your account. Log out with `npx wrangler logout` if you like.

## Notes

- `src/worker.js` imports `../../../v2/core/engine.js` and the two library JSON files straight from the repo. Wrangler's bundler (esbuild) accepts both: JSON imports need no flag and paths outside the folder work. Proven with `npx wrangler deploy --dry-run --outdir dist` (116 KiB, 33 KiB gzip).
- Config is `wrangler.jsonc` with a `new_sqlite_classes` migration, which is what the free plan accepts (the older key-value Durable Objects are paid only). The compatibility date is 2026-04-07.
- Docs used: Cloudflare Durable Objects "WebSockets" best-practices page (https://developers.cloudflare.com/durable-objects/best-practices/websockets, hibernation API and the Wrangler config), and the Workers llms-full documentation index, both read through Context7. The free-plan SQLite point comes from the Durable Objects migrations page named there; I did not open it separately.
