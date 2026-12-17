# The AI's address (co-design slices 2 and 3)

A Cloudflare Worker that lets an AI design a pot with a person. It speaks MCP over HTTP at `/mcp`: seven tools, both the 2026-07-28 revision and the 2025 ones. Each pot lives in a room, one SQLite-backed Durable Object per pot. A browser that has the pot open holds one WebSocket to that room, at `/room/<room id>`, and hears every change as it is made. On the preview the Worker serves the app itself, the files of the repository root, beside the address. That way a link the tools hand over opens on the same address. The rules are in `room.js`, `sockets.js`, `mcp.js`, `tools.js` and `paths.js`, which are plain modules tested with `npm test` in the repository root; what the room object does is in `room-host.js`, tested there with a fake Durable Object. `worker.js` and `room-object.js` only wire them to Cloudflare. See `docs/architecture.md`, "Co-design: the AI's address".

Nothing about a person is kept. A room holds a pot and its steps. The sender's address is used only as the key of the per-sender limit and is never stored or logged. The log has one line per request: the HTTP method, the MCP method, the protocol version and the status. A socket being opened is one line with its status; what is said over a socket is never logged. A socket remembers its hand (a random id the browser made up for the tab) and nothing else. Cloudflare's stored logs and traces are turned off in `wrangler.jsonc` (`observability`), so no line is kept there; `npx wrangler tail` still shows them live. Every answer the Worker makes carries `X-Robots-Tag: noindex`. Until the swap the app's files got it from `v2/_headers`; since the swap `_headers` is the site's own and leaves the app findable, so on the preview it is `/robots.txt` that keeps search engines out (`.assetsignore` leaves the site's `robots.txt` out, so the Worker's answers). `/robots.txt` disallows everything. The address is a preview: it is not linked or listed anywhere.

**The server card (slice 4, off).** `/mcp/server-card` is where the standard for server cards (SEP-2127) puts a card that names the address. While `DISCOVERY_ON` is `false` (`core/discovery.js`) it is a plain 404 with `noindex`, like any path that is not there. Once on, it is the card, `application/mcp-server-card+json`, with CORS, an `ETag` and an hour's caching, naming `https://vasecreator.com/mcp` whichever host asks; it is the one answer without `noindex`. It is switched on at the swap only, by `docs/design/v2-discovery-checklist.md`.

## Running it locally

```
cd server
npm install            # Wrangler, the only dependency
npx wrangler dev       # http://localhost:8787, no Cloudflare account needed
```

In a second terminal: `node server/check.mjs http://localhost:8787`. It runs twenty checks, each on its own line, and exits 1 on the first failure (it needs Node 22 or newer, for its WebSocket):

1. a 2025 `initialize` and `tools/list`;
2. a 2026 `server/discover`;
3. `start_design`, `change_design`, `get_picture`, `undo_my_work` and `join_design`;
4. `GET /mcp` (405);
5. six checks over a socket:
   - a socket that asked to start (`?start=1`) says `hello` with a pot and gets a `welcome` with `seq: 1`: the browser started a room;
   - a socket that did not ask says `hello` with a pot for a room that is not there, and gets no `welcome`: only a socket the Worker counted under the limit on new pots starts one (C107);
   - a second socket joins the same room, the first sends a change, and both hear it, the sender as `mine: true` and the other as `mine: false`;
   - `change_design` over `/mcp` on that room reaches both sockets as a `change`, and about ten seconds later as a `closed`: the room's alarm ended the AI's quiet burst;
   - the bare text `ping` is answered `pong`: how a browser tells a dead line from a quiet one;
   - a `hello` with another protocol version gets `{ "t": "reload" }`;
6. `GET /mcp/server-card`: no card while discovery is off (`core/discovery.js`, `DISCOVERY_ON`); once it is on, the card, naming `https://vasecreator.com/mcp`;
7. the address answers under each base: with `--bases <list>` (the Worker's `BASE_PATH`, `,/v2` from the swap on) under each one, else under the base given;
8. `GET /` (the app) and `GET /server/worker.js` (404);
9. `GET /main.js` (a static file), and 404 for the files left out: `/test/…`, `/package.json`, `/ARCHITECTURE.md`, `/server/node_modules/…`, `/_headers` and `/.assetsignore`.

Every HTTP check of an answer the Worker makes also asks for `X-Robots-Tag: noindex`: the address, the rooms, the card and the 404s. `GET /` and `GET /main.js` do not, as a header or in the HTML: they are the site's own files, which `_headers` leaves to be found since the swap, and on the preview `/robots.txt` keeps them out of search. With `--address-only` after the address, the run stops after the card and the bases: use it where the Worker serves the address and not the app's files.

`http://localhost:8787/` is the app. A `link` from a tool opens there, live: the page joins the pot's room.

To try it with Claude Code without changing its settings, write a file such as `mcp.json`:

```json
{ "mcpServers": { "vasecreator-local": { "type": "http", "url": "http://localhost:8787/mcp" } } }
```

Then run `claude -p "Design a tall bottle with a narrow neck in Vasecreator and give me the link." --mcp-config mcp.json --strict-mcp-config --allowedTools mcp__vasecreator-local`. The MCP inspector (`npx @modelcontextprotocol/inspector`, Streamable HTTP, `http://localhost:8787/mcp`) is allowed as an origin too, where the Worker sees itself on `localhost` (`npx wrangler dev` with `wrangler.jsonc`, as here); the live address does not allow it, nor does `wrangler.production.jsonc` under `wrangler dev`, which gives requests its routes' host.

`npx wrangler deploy --dry-run --outdir dist` bundles without deploying. It shows what goes up: `../core/`, `../store/link.js` and the two library files are inside the bundle.

## Deploying (the owner's step, Task 9)

Deploy only with the owner's yes, on the owner's Cloudflare account:

```
cd server
npx wrangler login     # once; a browser asks to allow Wrangler
npx wrangler deploy    # prints https://vasecreator-ai-preview.<subdomain>.workers.dev
```

The AI's address is then `https://vasecreator-ai-preview.<subdomain>.workers.dev/mcp`. Run `node check.mjs https://vasecreator-ai-preview.<subdomain>.workers.dev` against it. `npx wrangler tail` shows the log lines live. Set `APP_URL` (a Worker variable) only if links should open the app somewhere else. Without it, links open the app on the Worker's own address.

There are three limits (`ratelimits` in `wrangler.jsonc`): `PER_SENDER`, 600 requests a minute from one sender, a net against a flood; `PER_ROOM`, 60 tool calls a minute on one pot; `PER_START`, 20 new pots a minute from one sender, whether the AI starts the pot or a page does: a page that will send its pot opens its socket with `?start=1`, the Worker counts it, and only then marks the request it passes to the room (`X-Vasecreator-Start: 1`, which it deletes from whatever a sender sent). The room starts a pot only for a marked socket; over the limit the socket still opens and can join a pot that is there. The free plan accepted a rate limit on the first deploy. The room's own limit of 30 AI changes a minute holds beside them, and a browser may send 240 messages a minute over its socket.

## The release configuration (live since 2026-11-28)

`wrangler.production.jsonc` is the Worker for vasecreator.com, called `vasecreator-ai`. It serves no files: the site stays on Cloudflare Pages exactly as it is, and the Worker gets its routes on `vasecreator.com` and the same on `www.vasecreator.com`, which serves the same site: `/mcp`, `/mcp/*` and `/room/*` at the root since the swap, and `/v2/mcp` and `/v2/room/*` for links and chats from before it. Every other path never reaches it. Taking the routes away (`npx wrangler delete -c wrangler.production.jsonc`) puts everything back as it was.

To try it on this machine:

```
npx wrangler dev -c wrangler.production.jsonc --port 8788 --var APP_URL:http://localhost:8788/v2/
node check.mjs http://localhost:8788/v2 --address-only    # sixteen checks: the address, the sockets, the card and the base
npx wrangler deploy -c wrangler.production.jsonc --dry-run --outdir dist
```

The swap mounts it at the root and at `/v2` at once (`BASE_PATH` `,/v2`, `server/paths.js`), so links from before the swap keep working. `--var` cannot carry the comma, so try it with a file `bases.env` outside the repository that holds `BASE_PATH=",/v2"` and `APP_URL="http://localhost:8788/"`:

```
npx wrangler dev -c wrangler.production.jsonc --port 8788 --env-file <path to bases.env>
node check.mjs http://localhost:8788 --address-only --bases ,/v2    # in Git Bash, MSYS_NO_PATHCONV=1 first
```

**A merge to `main` deploys it (since 2026-12-17).** Cloudflare's Workers Builds is connected to the repository (C109), so every push to `main` deploys the Worker. Changing anything the Worker bundles (`server/`, `core/`, `store/link.js`, the two library files) and merging it to `main` now means deploying it. The settings, in Cloudflare's dashboard under the Worker `vasecreator-ai`, *Settings*, *Builds*:

- Repository: `github.com/gewoonkees132/Vasecreator`. Production branch: `main`. Builds for preview branches: off.
- Root directory: `server`. Build command: empty. Deploy command: `npx wrangler deploy -c wrangler.production.jsonc`.
- Build watch paths: include `*`, exclude empty, since the Worker bundles `core/`, `store/` and `library/` from outside `server/`.
- API token: "Vasecreator-ai build token", made by Cloudflare. Its value is written nowhere.
- No build variables, no deploy hooks, and the build cache is off.

Each push to `main` gets a check run on its commit from Cloudflare's app (`cloudflare-workers-and-pages`), beside the one named "Cloudflare Pages" for the site. Wait for it to succeed. After each deploy, `node check.mjs https://vasecreator.com/v2 --address-only` must still pass, and `https://vasecreator.com/` and `/v2/` must answer as before.

A deploy by hand (`npx wrangler deploy -c wrangler.production.jsonc`) is now only a fallback, for when a build fails or Workers Builds is off, and only with the owner's yes.

**Do not merge a pull request from Cloudflare that renames `wrangler.jsonc`.** The dashboard's banner suggests `"name": "vasecreator-ai"` in `server/wrangler.jsonc` and says it will open a pull request for it after a build. That is wrong here: `wrangler.jsonc` is the preview (`vasecreator-ai-preview`). The builds use `wrangler.production.jsonc`, whose name already matches.

## The free plan's daily allowance

The free plan has a daily allowance (Cloudflare's docs, read 2026-11-27):

- **Requests:** 100,000 Worker requests a day, and 100,000 Durable Object requests a day. Only calls to `/mcp` (and `/robots.txt` and files that are not there) count. The app's own files are static assets, which Cloudflare serves without running the Worker, free and unlimited, so opening the app costs nothing from the allowance.
- **Durable Objects:** 13,000 GB-s of duration a day, 5 million SQLite rows read and 100,000 rows written a day, and 5 GB stored in all.
- **Sockets** (read 2026-11-28): opening a socket is one request. After that, 20 messages from a browser count as one Durable Object request, and messages to a browser are free. The sockets hibernate, so a room with quiet browsers bills no duration. What costs is storing: every change a browser sends is one row written, and a drag sends at most four a second (C86), so a minute of steady dragging is about 240 of the 100,000 rows a day. The alarm that closes a quiet burst is one more row and one request per burst. A browser may send 240 messages a minute, and a room holds 8 browsers.
- **Reset:** every limit resets at 00:00 UTC.

When the allowance is used up, requests that need the Worker fail until the reset (Cloudflare's error 1027), and Durable Object calls fail. Static files are not counted, so the app itself should still open. A tool whose room cannot be reached answers that co-design is resting until 00:00 UTC. Where the call came with a pot, the answer still carries the pot's link. Nothing is billed: the free plan has no card.

## Deleting it

`npx wrangler delete` (answer yes) removes the Worker and every room with it. `npx wrangler logout` logs Wrangler out. Rooms also delete themselves 30 days after their last change.

## What was checked before the release (2026-11-28)

On a private preview of the Worker, which also served the app's files:

- `node server/check.mjs <the preview's address>` passed every check, the socket checks among them: the alarm closed the AI's quiet burst after about ten seconds.
- Nine journeys in headless Chrome, at 1280 × 800 and at a 390 × 844 touch viewport, with a scripted AI calling `/mcp`: starting from the card, the working note, the notice with a row per part and the marked step; *Undo* on Shape; a point dragged while the AI changes the twist; a `#with=` link from `start_design` in a fresh profile; a lost connection with changes on both sides; another design opened from Designs; a reload; the 3D picture with the pot open (a 384 px PNG in about a second) and the side view without; and a profile that never co-designs, where the Co-design button is the only thing that is new.
- Locally, against `wrangler dev`: the MCP inspector's own client (`npx @modelcontextprotocol/inspector --cli`) listed the tools and called each of the seven once (its screen was not opened), and Claude Code, through the `claude -p` line above, joined a pot a page had started, narrowed its neck and knitted its top half in 25 seconds, while the page showed *An AI joined*, the notice and the marked step.
- The free plan accepted the three rate limits.

## Three scripts for the owner

Add the address as a connector in the Claude app and in ChatGPT. The Co-design card's *First time? Set up* shows the address with a Copy button and says where each app keeps this. Each app's own rules may need a paid tier for that. That is the app's rule, not Vasecreator's.

1. **A pot from words.** Say: "Design me a vase in Vasecreator for a single tulip, about 20 cm, with a twist." Expected: it asks a question or two, then hands a link. The link opens a twisted pot of about 200 mm, live: the *Co-design* button carries its dot, and the history starts with the AI's step, marked `AI`. Ask for one more change in the chat and watch it arrive.
2. **A pot from a photo.** Drop a photo of a jug or a vase and say: "Design a pot that fits this image in Vasecreator." Expected: it asks at most a few questions, uses the side view to compare, and hands a link whose pot has the photo's proportions. Open the link and ask it to look at the pot: with the pot open it gets the real 3D picture.
3. **One pot, together.** In the app: *Co-design*, *Start co-design*, copy the link, paste it in the chat with: "Join this pot in Vasecreator. Make the neck narrower and add a knit pattern on the top half." Expected: the status turns to *An AI joined*, the pot changes while you watch, a notice offers *Undo* for Shape and for Pattern, and the history marks the step `AI`. Then drag a point yourself and ask the AI "what did I change?". Then do the same on a phone: *Co-design* is in the logo's menu there.

What to look at while you do: the wording of the card, the note and the notice; the violet of `AI` (one line in `styles/codesign.css`, `--ai`); and whether the notice's 20 seconds is long enough.
