# Vasecreator v2: switching discovery on at the swap

- **Date:** 2026-11-29
- **For:** the owner. One line a step: who does it, and what must be seen before the next step.
- **What it switches on:** everything that lets an AI or a person find co-design (D93, [`v2-co-design.md`](v2-co-design.md) §7.11). It is all built, tested and off. Nothing below happens without the owner's yes at that moment.
- **Who:** *Owner* is a step only the owner can do (their accounts, their say). *Builder* is a step the builder does, only with the owner's yes.

## 1. Before the swap

| # | Step | Who | Seen before going on |
| --- | --- | --- | --- |
| 1.1 | Try v2 on the Android phone. | Owner | The app works there as on the desktop. |
| 1.2 | Read every sentence a person will read: `PAGE_WORDS` in `v2/core/discovery-pages.js` (the three pages), `LISTING` in `v2/core/discovery.js`, the set-up lines in `v2/core/discovery-words.js`, and the text of `llms.txt` (`npm run discovery -- --out <a scratch folder>` writes it). | Owner | Every change asked for is made, or the words are fine as they are. |
| 1.3 | Read the privacy page with care. It says the app loads its 3D code from jsDelivr and its letters from Google Fonts, which see a visitor's internet address. Keep that, or have both served from vasecreator.com instead (then the page changes too). | Owner | A decision, written here: ________ |
| 1.4 | Read the standards again, and write the date here: ________. The card's schema address (`https://static.modelcontextprotocol.io/schemas/v1/server-card.schema.json`) answers; the registry's schema date (`2025-12-11` in `registryEntry()`) is still the current one; the catalog's `specVersion` is still `1.0`; each chat app's directory rules (a privacy page, a terms page, a domain file, a title and a read-only or destructive hint on every tool). | Builder | Each still holds, or the code is changed to match, with its test. |
| 1.5 | Look at the limits (C94) and the stored rows (C86) against a week of real use: the daily numbers on Cloudflare's dashboard, and a few hours of `npx wrangler tail -c wrangler.production.jsonc`. | Owner, with the builder | Requests and rows written stay well inside 100,000 a day. If not, the limits change first. |

## 2. What the swap branch carries

| # | Step | Who | Seen before going on |
| --- | --- | --- | --- |
| 2.1 | v2's files at the root of the repository; v1's at `/v1/`. | Builder | `node v2/tools/serve.mjs` (from its new place) shows v2 at `/` and v1 at `/v1/`. |
| 2.2 | `/v2/index.html` becomes a page that forwards: its script is `location.replace('/' + location.search + location.hash)`, with a plain link to `/` beside it for a browser without scripts. | Builder | An old link, `/v2/#with=…` and `/v2/#design=…`, opens the same pot at `/`. |
| 2.3 | The root `_headers` loses the `/v2/*` block, and the `/docs/*` block if the owner wants the design documents found. | Owner decides, builder does | The owner's choice, written here: ________ |
| 2.4 | `noindex` comes off the app's page (`<meta name="robots">`). | Builder | The guard test (`test/discovery-held.test.js`) still passes: it asks for no `noindex` only once discovery is on. |
| 2.5 | The Worker (`v2/server/wrangler.production.jsonc`): `BASE_PATH` becomes `,/v2` (the root and `/v2`), `APP_URL` becomes `https://vasecreator.com/`, and the routes `vasecreator.com/mcp`, `vasecreator.com/mcp/*` and `vasecreator.com/room/*`, and the same three on `www.vasecreator.com`, are added beside the four there are. | Builder | Locally: `npx wrangler dev -c wrangler.production.jsonc --port 8788 --env-file <a file with BASE_PATH=",/v2" and APP_URL="http://localhost:8788/">`, then `node check.mjs http://localhost:8788 --address-only --bases ,/v2` passes all sixteen checks. |

## 3. Switching on, in one commit

| # | Step | Who | Seen before going on |
| --- | --- | --- | --- |
| 3.1 | Set `DISCOVERY_ON` to `true` in `v2/core/discovery.js` (in its new place). | Builder | `npm test` now fails: the guard asks for the files. That is expected. |
| 3.2 | Make the registry's key pair, in a folder outside the repository (OpenSSL 3 or newer): `openssl genpkey -algorithm Ed25519 -out key.pem`. The public half, in base64, is `openssl pkey -in key.pem -pubout -outform DER | tail -c 32 | base64`: that is what the next step takes. The private half never enters the repository. | Owner | The key file is outside the repository, and `git status` shows nothing new. |
| 3.3 | `npm run discovery -- --out <the site's root> --registry-key <the public half> --registry-json <a folder outside the repository>/server.json` | Builder | It writes `llms.txt`, `.well-known/ai-catalog.json`, `.well-known/mcp-registry-auth`, the three pages, the hint into `index.html` and the blocks into `_headers`. Run it twice: the second run says every file was already as built. |
| 3.4 | `npm test` | Builder | Every test passes, the guard among them. |
| 3.5 | Push, with the owner's yes. Cloudflare deploys the site and the Worker from `main`. | Owner says yes | Both deploys are done on the dashboard. |
| 3.6 | `npm run discovery -- --check https://vasecreator.com --registry-key <the public half>` | Builder | Every file answers with the built bytes and its type, and the home page has the hint. A missing file fails even though the site answers 200 with its home page. |
| 3.7 | `node server/check.mjs https://vasecreator.com --address-only --bases ,/v2` | Builder | All sixteen checks pass, the card among them. `https://vasecreator.com/v1/` answers as v1 did. |

## 4. The listings, the owner's own steps

Each is the owner's choice and can be left out. A listing can later be hidden, never erased.

| # | Step | Who | Seen before going on |
| --- | --- | --- | --- |
| 4.1 | **The MCP registry.** Install `mcp-publisher`. Log in with the key from 3.2, which it takes as hex in a variable, never on the command line: `MCP_PRIVATE_KEY="$(openssl pkey -in key.pem -noout -text | sed -n '/priv:/,/pub:/p' | sed '1d;$d' | tr -d ' :
')" mcp-publisher login http --domain vasecreator.com`. The registry then fetches `https://vasecreator.com/.well-known/mcp-registry-auth` itself: it must answer 200 with the one line, no redirect. Then `mcp-publisher publish`, in the folder that holds the `server.json` from 3.3. (Registry docs, `docs/modelcontextprotocol-io/authentication.mdx`, read 2026-11-29; the registry is in preview, so read it again on the day.) | Owner | The registry lists `com.vasecreator/vasecreator`, version `1.0.0`, with the address `https://vasecreator.com/mcp`. |
| 4.2 | **Claude's directory.** In Anthropic's connector portal: *Submit new*, then *MCP connector*. The name and the words come from `LISTING`; the address is `https://vasecreator.com/mcp`; the privacy page is `https://vasecreator.com/privacy/`. Submitting needs a paid Claude plan on the owner's account; using the connector does not. | Owner | The submission is sent; Anthropic's review follows. |
| 4.3 | **ChatGPT's directory.** In OpenAI's plugin portal, with a verified organisation: the domain file at `/.well-known/openai-apps-challenge` (the builder puts the text the portal gives into the site, with the owner's yes), the address, the privacy page, the terms page (`https://vasecreator.com/terms/`) and the help page, and five test prompts taken from the three scripts in `v2/server/README.md` (a pot from words, a pot from a photo, one pot together, a change asked in the chat, "what did I change?"). | Owner | The submission is sent; OpenAI's review follows. |

## 5. Taking it back

| # | Step | Who | Seen before going on |
| --- | --- | --- | --- |
| 5.1 | Mark the listing deleted (or deprecated, to keep it listed but marked): `mcp-publisher status --status deleted com.vasecreator/vasecreator`. This command was not confirmed in the registry's docs on 2026-11-29 (the page did not load): look it up on the day. | Owner | The registry no longer offers it. It stays in the registry's history. |
| 5.2 | Withdraw the listing in each chat app's portal. | Owner | Each portal says it is withdrawn. |
| 5.3 | Set `DISCOVERY_ON` back to `false`, delete the files 3.3 wrote and take the hint out of `index.html` (the build marks it with `<!-- discovery -->`), take the blocks out of `_headers`, `npm test`, push with the owner's yes. | Builder | The guard passes with discovery off, and `--check` now fails on every file. |
