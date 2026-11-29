# Co-design slice 4: discovery, held back. Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task, in one session (the owner's choice). Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Everything an AI or a person needs to find Vasecreator's co-design is built, tested and off; one switch and one checklist turn it on at the swap.

**Architecture:** Every discovery file is made from code by pure builders in `v2/core/`, so it cannot go stale and no file exists on the site before the swap (the site serves the whole repository). One constant, `DISCOVERY_ON`, is the switch: while it is `false` a test fails if any discovery file or link exists; once it is `true` the same test fails unless all of them exist and are fresh. The Worker serves the server card from the same builders, only when the switch is on.

**Tech Stack:** Plain JavaScript ES modules, `node --test`, Cloudflare Workers (Wrangler), no new dependency.

**Spec:** `docs/design/v2-co-design.md` (§7.11, §10 slice 4, D93, D100, C54). Standards read on 2026-11-29: the MCP Registry docs, SEP-2127 (server cards), llmstxt.org v2.1, the Claude and ChatGPT directory docs.

**Branch:** `t3/discovery`, cut from `main` 7d27c6d, worktree `C:\Users\kees_\Vasecreator-discovery`. Nothing is pushed or deployed without the owner's yes.

## What the standards say today (2026-11-29), and what follows

- **The registry entry** is a `server.json` published with the `mcp-publisher` tool; a remote server needs `name`, `description` (at most 100 characters), `version` and `remotes: [{ type: 'streamable-http', url }]`. The name `com.vasecreator/…` is proved by a file at `/.well-known/mcp-registry-auth` (or a DNS record) holding a public key. A listing can later be marked deprecated or deleted, never erased.
- **The card file moved.** The spec said "a card under `/.well-known/`". The standard (SEP-2127, still beta) now puts the card at `<the AI address>/server-card` and has the site point at it from `/.well-known/ai-catalog.json`. Both are built; the checklist has the owner's builder re-read the standard at the swap, because its schema address answered 404 today.
- **`llms.txt`** is one markdown file: an H1, a blockquote, then H2 sections of links. No chat app is known to read it by itself; coding agents do.
- **Nothing standard tells an AI that a page has an AI address.** The only route that works is saying so in the page's own text, and in `llms.txt`.
- **The chat apps' directories** both take a server without a login. Both want a privacy page; ChatGPT also wants a terms page and proof of the domain by a file. Every tool must carry a title and a read-only or destructive hint: the seven tools already do.

## Settled with the owner (2026-11-29)

- **The AI address at the swap is `https://vasecreator.com/mcp`** (C101), and `/v2/mcp` keeps answering.
- **Both the privacy page and the terms page are drafted** (C105), held back with the rest, for the owner's read.
- **How it is built:** one session builds every task itself, on a model other than Fable, and uses agents only where they truly help. One fresh review of the whole branch at the end.

## Builder's calls in this plan (for the owner to check; numbered on from C98)

| # | Call | Why |
| --- | --- | --- |
| C99 | **The discovery files are built from code and written out only at the swap.** Until then the repository holds no `llms.txt`, no `/.well-known/`, no page for people. | The site serves every file in the repository, so a file "kept aside" in a folder would be public. |
| C100 | **One switch, `DISCOVERY_ON` in `core/discovery.js`.** Off: a test fails if anything is listed or linked. On: the same test fails unless everything is in place and fresh. | "Switched on in one step" (D93), and the step cannot be done by halves. |
| C101 | **At the swap the AI address becomes `https://vasecreator.com/mcp`,** and `/v2/mcp` and `/v2/room/*` keep answering. The listings name only the new one. | The app already looks for its address beside its own page, so at the root it asks for `/mcp`. An address in a registry stays for good and should not carry "v2". Chats and links from before the swap keep working. |
| C102 | **The card is served by the Worker at `/mcp/server-card`; the site gets `/.well-known/ai-catalog.json` pointing at it.** | Where the standard now puts them. |
| C103 | **The registry name is `com.vasecreator/vasecreator`,** proved by the file at `/.well-known/mcp-registry-auth`. The listing's version is `1.0.0`, raised by hand when the listing changes. | The domain is the owner's; a file needs no DNS change. The private key never enters the repository. |
| C104 | **The page for people is `/with-an-ai/`,** and the card's *Set up* gains a link *More help* to it, shown only when the switch is on. | Spec §7.11. The set-up steps in the card stay as they are. |
| C105 | **A privacy page and a terms page are drafted, `/privacy/` and `/terms/`.** They say what the README already says: nothing about a person is kept, a pot is kept 30 days, free, as it is, GPL-3.0. | Both directories ask for them. The wording is the owner's to read before anything is listed. |
| C106 | **The link hint is a `<noscript>` sentence and two `<link>` tags in the app's page,** put in by the switch. | An AI that fetches a co-design link gets the page without running it, so it reads the `<noscript>`. A person never sees it (anti-goal: nothing about AI in a person's way). |
| C107 | **A room started over a socket comes under the 20-a-minute start limit** (final review M4): the browser asks with `?start=1`, the Worker counts it, the room refuses to start without the Worker's mark. | To settle before discovery, when strangers arrive. |
| C108 | **`/docs/*` gets `noindex`** in the root `_headers`. | The design documents are served by the site and describe co-design; D93 says nothing is indexed before the swap. The checklist takes it off again if the owner wants the docs found. |

## Global Constraints

- Plain JavaScript ES modules, no build step for the app. Two-space indent, single quotes, semicolons, `const` by default. Comments explain why, not what.
- `core/` is pure: no DOM, no fetch, no file access, and none of the `Math` functions `test/math.test.js` bans.
- `server/` imports `../core/` directly, never a copy (C64). Only `server/worker.js` and `server/room-object.js` may import `cloudflare:workers`.
- No new dependency anywhere.
- The design version stays 6, `PROTOCOL_VERSION` stays 1, `ROOM_LAYOUT` stays 1.
- **Nothing public (D93).** `DISCOVERY_ON` stays `false` on this branch and on `main`. No discovery file, link or listing is committed, deployed or published. The Worker keeps `X-Robots-Tag: noindex` on every answer while the switch is off.
- **The app works exactly as today without the server,** and nothing about AI shows to a person who does not co-design beyond the Co-design button.
- Text a person sees says "Co-design", "AI", "link" and, on the set-up page only, "address" and "connector". Never room, tool, MCP, JSON or session. Text for an AI may use those words.
- No address of a person is stored or logged. No key, token or account name enters the repository.
- Commits are plain messages with no attribution lines. `cd v2 && npm test` is green at every commit (662 tests at the start).

## Review Focus

1. **A missing file on the site answers 200 with the home page.** A check that only reads the status would call a missing `llms.txt` present. `--check` (Task 3) compares bytes and content types.
2. **The switch run twice.** Writing the files again, or the hint into a page that already has it, must change nothing (Task 3).
3. **A tool is added or renamed later.** `llms.txt` lists the tools from `TOOLS` itself, and the freshness test fails on a stale file (Tasks 1 and 3).
4. **A listing text that outgrows its limit.** The registry refuses a description over 100 characters; a test holds every limit (Task 1).
5. **The card asked for in the ways a browser asks:** `OPTIONS`, `HEAD`, `If-None-Match`, and from `www`, where the card must still name the one address (Task 4).

---

### Task 1: The switch, the site's addresses and the files for AIs

**Files:**
- Create: `v2/core/discovery.js`
- Test: `v2/test/discovery.test.js`

**Interfaces:**
- Produces:
  - `DISCOVERY_ON: boolean` (`false`).
  - `LISTING_VERSION = '1.0.0'`.
  - `SITE`, frozen: `{ origin: 'https://vasecreator.com', app: '/', mcp: '/mcp', card: '/mcp/server-card', catalog: '/.well-known/ai-catalog.json', llms: '/llms.txt', help: '/with-an-ai/', privacy: '/privacy/', terms: '/terms/', schema: '/library/design.schema.json', registryName: 'com.vasecreator/vasecreator', repository: 'https://github.com/gewoonkees132/Vasecreator' }`.
  - `siteUrl(path: string): string`, the full address on `SITE.origin`.
  - `LISTING`, frozen: `{ title: 'Vasecreator', description: string }`, the description at most 100 characters.
  - `registryEntry(): object`, the registry's `server.json`.
  - `serverCard(protocolVersions: string[]): object`.
  - `aiCatalog(): object`.
  - `llmsTxt(tools: { name: string, title: string }[]): string`.

- [ ] **Step 1: Write the failing tests** in `v2/test/discovery.test.js`:
  - `'discovery is off'`: `DISCOVERY_ON === false`.
  - `'the registry entry is a remote server within the registry's limits'`: `$schema` is `https://static.modelcontextprotocol.io/schemas/2025-12-11/server.schema.json`; `name` matches `/^[a-zA-Z0-9.-]+\/[a-zA-Z0-9._-]+$/` and is `com.vasecreator/vasecreator`; `description.length` is 1 to 100; `title.length` at most 100; `version === LISTING_VERSION`; `remotes` deep-equals `[{ type: 'streamable-http', url: 'https://vasecreator.com/mcp' }]`; no `packages` key; `websiteUrl` is `https://vasecreator.com/`.
  - `'the card names the one address and the versions it is given'`: `serverCard(['2026-07-28', '2025-06-18'])` has `$schema` `https://static.modelcontextprotocol.io/schemas/v1/server-card.schema.json`, the entry's `name`, `version` and `description`, and `remotes[0]` with `type`, `url` and `supportedProtocolVersions` equal to the argument.
  - `'the catalog points at the card'`: `{ specVersion: '1.0', entries: [{ identifier: 'urn:air:vasecreator.com:mcp:vasecreator', type: 'application/mcp-server-card+json', url: 'https://vasecreator.com/mcp/server-card' }] }`.
  - `'llms.txt is an H1, a summary and sections of links'`: with two made-up tools, the first line is `# Vasecreator`; the first non-empty line after it starts with `> `; every other heading is `## ` or deeper and none is a second H1; the text holds `https://vasecreator.com/mcp`, the schema's address, the help page's address, each tool's name and title; and the sentence for an AI without tools (how to hand over a design link: `https://vasecreator.com/#design=`).
  - `'nothing names the address from before the swap'`: none of the four outputs contains `/v2/`.
  - `'no text for people says tool, MCP or JSON'` is Task 2's; here only: `LISTING.description` holds none of `MCP`, `JSON`.
- [ ] **Step 2:** Run `cd v2 && node --test test/discovery.test.js`. Expected: FAIL, the module is not there.
- [ ] **Step 3: Implement `core/discovery.js`.** `llmsTxt` sections, in order: `## For AIs with tools` (the address, a line that it speaks MCP over HTTP without a login, "call get_guide first", the tool list as `- name: title`), `## For AIs without tools` (write a design after the schema and hand the person a design link; how the person adds the address, pointing at the help page), `## Files` (the schema, the help page, the privacy page, the source). The description, as a draft for the owner: `Design clay pots for 3D printing with a person, live. Free, no account.`
- [ ] **Step 4:** Run the test. Expected: PASS. Run `npm test`. Expected: all green.
- [ ] **Step 5: Commit** `Discovery: the switch, the site's addresses and the files for AIs`.

### Task 2: The pages for people

**Files:**
- Create: `v2/core/discovery-pages.js`
- Test: `v2/test/discovery-pages.test.js`

**Interfaces:**
- Consumes: `SITE`, `siteUrl` from Task 1.
- Produces:
  - `PAGE_WORDS`, frozen: every sentence of the three pages, keyed, so the owner reads one object.
  - `helpPage(): string`, `privacyPage(): string`, `termsPage(): string`: each a whole HTML document.
  - `PAGES`: `[{ path: 'with-an-ai/index.html', build: helpPage }, { path: 'privacy/index.html', build: privacyPage }, { path: 'terms/index.html', build: termsPage }]`.

- [ ] **Step 1: Write the failing tests:**
  - `'each page is a whole document with one h1 and a way back to the app'`: starts with `<!DOCTYPE html>`, `lang="en"`, a viewport meta, exactly one `<h1`, a link to `/`, no `<script`, no `noindex`, and no address outside `vasecreator.com`, `github.com/gewoonkees132/Vasecreator` and `www.gnu.org`.
  - `'the help page gives the address and the three ways in'`: holds `https://vasecreator.com/mcp`; a section each for starting from the app (the Co-design button), starting from the AI chat, and an AI without a connector (the pot link); the sentence that a chat app may ask for a paid plan and that Vasecreator is free.
  - `'the privacy page says what is kept'`: holds "30 days", that anyone with the link can change the pot, that no account, name or address is kept, that a photo stays in the person's AI chat, and that the site is hosted on Cloudflare.
  - `'the terms page says free, as it is, and the licence'`: holds `GPL-3.0`, "free", "as it is".
  - `'no page says room, tool, MCP, JSON or session'`: checked on each page's text with the tags stripped, whole words, any case.
  - `'a word with a < in it is shown as text'`: a page built through the module's own `page({ title, body })` helper with a title of `a<b` holds `a&lt;b`.
- [ ] **Step 2:** Run `node --test test/discovery-pages.test.js`. Expected: FAIL.
- [ ] **Step 3: Implement.** One private `page({ title, description, body })` shell with inline CSS that reuses the app's look (system font stack, the app's ink and paper colours from `styles/app.css` tokens copied as values, one column at most 40 rem, readable at 360 px, `prefers-color-scheme` dark). Set-up steps for Claude and ChatGPT are the lines of `WORDS.setupApps` in `ui/codesign-words.js`: move those two lines and `setupPaid` into `core/discovery-words.js`, import them in both places, so the card and the page cannot differ. Every sentence is a draft for the owner.
- [ ] **Step 4:** Run the test, then `npm test`. Expected: PASS.
- [ ] **Step 5: Commit** `Discovery: the page for people, privacy and terms, as drafts`.

### Task 3: The build, the hint and the guard

**Files:**
- Create: `v2/tools/discovery-files.mjs` (pure: what goes where), `v2/tools/build-discovery.mjs` (the command)
- Modify: `v2/package.json` (script `"discovery": "node tools/build-discovery.mjs"`), `_headers` at the repository root (add `/docs/*` with `X-Robots-Tag: noindex`, C108)
- Test: `v2/test/discovery-files.test.js`, `v2/test/discovery-held.test.js`

**Interfaces:**
- Consumes: Tasks 1 and 2; `TOOLS` from `server/tools.js`; `MODERN`, `LEGACY` from `server/mcp.js`.
- Produces:
  - `discoveryFiles({ registryKey?: string }): { path: string, type: string, text: string }[]`: `llms.txt` (`text/plain; charset=utf-8`), `.well-known/ai-catalog.json` (`application/json`), the three pages (`text/html; charset=utf-8`), and `.well-known/mcp-registry-auth` (`text/plain`, text `v=MCPv1; k=ed25519; p=<registryKey>`) only when a key is given.
  - `registryFile(): string`, `server.json`'s text. It is not a site file.
  - `HINT_HEAD: string`, `HINT_BODY: string`, `applyHint(html: string): string`, `hasHint(html: string): boolean`. The head part is `<link rel="describedby" href="/llms.txt">` and `<link rel="ai-catalog" href="/.well-known/ai-catalog.json">`; the body part is a `<noscript>` paragraph for an AI: what Vasecreator is, the address, and `/llms.txt`. Each part sits between `<!-- discovery -->` and `<!-- /discovery -->`.
  - `headersText(existing: string): string`: adds one block per discovery file whose type the site would not send by itself (`/.well-known/ai-catalog.json` gets `Content-Type: application/ai-catalog+json` and `Access-Control-Allow-Origin: *`; `/.well-known/mcp-registry-auth` gets `Content-Type: text/plain`).
  - The command: `node tools/build-discovery.mjs --out <dir> [--registry-key <base64>]` writes the files and `server.json` into `<dir>`, and, when `<dir>` holds an `index.html`, the hint into it and the blocks into its `_headers`. `node tools/build-discovery.mjs --check <origin>` fetches every file from `<origin>` and exits 1 unless each answers 200 with the built bytes and its content type, and the page at `<origin>/` holds the hint.

- [ ] **Step 1: Write the failing tests** in `discovery-files.test.js`:
  - `'the files are the five, and the proof only with a key'`: paths without a key are exactly `llms.txt`, `.well-known/ai-catalog.json`, `with-an-ai/index.html`, `privacy/index.html`, `terms/index.html`; with `registryKey: 'abc='` there is a sixth whose text is `v=MCPv1; k=ed25519; p=abc=`.
  - `'llms.txt lists the seven tools the server has'`: every `TOOLS[i].name` is in the text.
  - `'the hint goes in once'`: for a minimal page `<html><head></head><body><p>x</p></body></html>`, `applyHint` puts `HINT_HEAD` before `</head>` and `HINT_BODY` straight after `<body>`; `applyHint(applyHint(page)) === applyHint(page)`; `hasHint` is false before and true after; a page with a `<body class="a">` tag keeps its attributes.
  - `'a page without a head or a body is refused'`: `applyHint('<p>x</p>')` throws.
  - `'the command writes a directory and writes it again the same'`: run `build-discovery.mjs --out <temp>` twice with `child_process.execFileSync(process.execPath, …)`; the file list and every byte are the same after the second run; `server.json` parses and equals `registryEntry()`.
  - `'the command refuses to switch on while discovery is off'`: with a temp directory that holds an `index.html`, the command exits 1, says that `DISCOVERY_ON` is off, and leaves the directory as it was.
- [ ] **Step 2: Write the failing guard** in `discovery-held.test.js`. It reads the repository from the test file's own place (`../..` is the site's root before the swap; when `../index.html` exists beside `core/`, that directory is the root, as after the swap):
  - While `DISCOVERY_ON` is `false`: none of the discovery paths, nor `server.json`, exists at the root or under `v2/`; no `index.html` at the root or in `v2/` has the hint; `v2/server/wrangler.production.jsonc` has no route with `server-card`; `robots.txt` names no `llms.txt`.
  - While it is `true`: every file of `discoveryFiles({})` exists at the root with the built bytes, and the app's `index.html` has the hint and no `noindex`.
- [ ] **Step 3:** Run both test files. Expected: FAIL, the modules are not there.
- [ ] **Step 4: Implement** `discovery-files.mjs` and `build-discovery.mjs`. The command checks `DISCOVERY_ON` before it writes anything into a directory with an `index.html`. `--check` uses `fetch` with `redirect: 'manual'`.
- [ ] **Step 5:** Run the two test files, then `npm test`. Expected: PASS.
- [ ] **Step 6:** Add `/docs/*` to the root `_headers`. Commit `Discovery: the build, the link hint and the guard that keeps it off`.

### Task 4: The Worker: two bases and the card

**Files:**
- Create: `v2/server/paths.js`
- Modify: `v2/server/worker.js`, `v2/server/check.mjs`, `v2/server/wrangler.jsonc`, `v2/server/wrangler.production.jsonc` (comments only: the routes of the swap are listed in the checklist, not added)
- Test: `v2/test/server-paths.test.js`

**Interfaces:**
- Consumes: `DISCOVERY_ON`, `serverCard`, `SITE` (Task 1); `MODERN`, `LEGACY` from `mcp.js`.
- Produces:
  - `pathBelow(pathname: string, basePaths: string | undefined): string | null`. `basePaths` is a comma-separated list; an empty entry is the root. `'/v2'` behaves as today; `'/v2,'` answers for both `/v2/mcp` and `/mcp`; `undefined` or `''` is the root alone.
  - `cardResponse(method: string, headers: { get(name: string): string | null }, on: boolean): { status: number, headers: Record<string, string>, body: string | null }`.

- [ ] **Step 1: Write the failing tests:**
  - `'one base, as today'`: `pathBelow('/v2/mcp', '/v2') === '/mcp'`; `pathBelow('/mcp', '/v2') === null`; `pathBelow('/v2', '/v2') === null`; `pathBelow('/x', undefined) === '/x'`.
  - `'two bases at the swap'`: with `'/v2,'`, `/v2/room/abc` gives `/room/abc` and `/mcp` gives `/mcp`; with `',/v2'` the same; `/v2x/mcp` under `'/v2'` is `null`.
  - `'the card is not there while discovery is off'`: `cardResponse('GET', headers, false)` is 404 with `X-Robots-Tag: noindex`.
  - `'the card, when on'`: 200; `Content-Type: application/mcp-server-card+json`; `Access-Control-Allow-Origin: *`; `Access-Control-Allow-Methods: GET`; `Access-Control-Allow-Headers: Content-Type, If-None-Match`; `Access-Control-Expose-Headers: ETag`; `Cache-Control: public, max-age=3600`; an `ETag`; the body parses to `serverCard([MODERN, ...LEGACY])`; no `X-Robots-Tag`.
  - `'the card for the ways a browser asks'`: `HEAD` is 200 without a body; `OPTIONS` is 204 with the CORS headers; `If-None-Match` equal to the `ETag` is 304 without a body; `POST` is 405 with `Allow: GET, HEAD, OPTIONS`.
- [ ] **Step 2:** Run `node --test test/server-paths.test.js`. Expected: FAIL.
- [ ] **Step 3: Implement `paths.js`** (the `ETag` is a quoted hash of the body made with `hashText` from `core/raster.js`), and in `worker.js` replace the private `pathBelow` with it and route `path === '/mcp/server-card'` to `cardResponse(request.method, request.headers, DISCOVERY_ON)` before the 404. The `appUrl` fallback uses the first base. The socket's 101 answer gains `X-Robots-Tag: noindex` if the runtime takes headers on it (final review M10); if `wrangler dev` refuses, leave it and say so in the commit message.
- [ ] **Step 4: `check.mjs` gains two checks,** after the socket checks and inside `--address-only`: `GET /mcp/server-card` is 404 with `noindex` while discovery is off; and, given `--bases`, the address answers under each base. Update the counts the README states (19 and 15).
- [ ] **Step 5:** `npm test`; then `cd server && npx wrangler dev` with `node check.mjs http://localhost:8787`, and `npx wrangler dev -c wrangler.production.jsonc --port 8788 --var APP_URL:http://localhost:8788/v2/` with `node check.mjs http://localhost:8788/v2 --address-only`, and once more with `--var BASE_PATH:/v2,` and `--bases /v2,`. Expected: every check passes.
- [ ] **Step 6: Commit** `The AI's address answers under two bases, and holds its card back`.

### Task 5: *More help* in the card

**Files:**
- Modify: `v2/ui/codesign-words.js`, `v2/ui/codesign.js`, `v2/styles/codesign.css`
- Test: `v2/test/codesign-words.test.js`

**Interfaces:**
- Consumes: `DISCOVERY_ON`, `SITE` (Task 1).
- Produces: `WORDS.setupMore = 'More help'`; `setupHelpHref(on: boolean): string | null`, which is `SITE.help` when on and `null` when off.

- [ ] **Step 1: Failing tests:** `'the set-up has no link out while discovery is off'`: `setupHelpHref(false) === null`; `'and one to the page for people when it is on'`: `setupHelpHref(true) === '/with-an-ai/'`.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3: Implement.** In `setupView()`, after the last paragraph, an `<a class="codesign-more">` with `WORDS.setupMore`, `target="_blank"`, `rel="noopener"`, only when `setupHelpHref(DISCOVERY_ON)` is not null.
- [ ] **Step 4:** `npm test`. Then in headless Chrome over CDP (the method of slice 3: Node's own WebSocket, Chrome at `C:/Program Files/Google/Chrome/Application/chrome.exe`, `node v2/tools/serve.mjs` on a free port): open the card, open *Set up*, and check that no link with the class is there at 1280 × 800 and at 390 × 844.
- [ ] **Step 5: Commit** `Co-design card: a link to more help, shown once discovery is on`.

### Task 6: A pot started from the app comes under the start limit (M4, C107)

**Files:**
- Modify: `v2/store/room-client.js`, `v2/server/worker.js`, `v2/server/room-object.js`, `v2/server/sockets.js`, `v2/server/check.mjs`
- Test: `v2/test/room-sync.test.js` (or the file that tests `roomUrl` today), `v2/test/server-sockets.test.js`

**Interfaces:**
- Produces:
  - `roomUrl(base, room, { start?: boolean })`: appends `?start=1` when `start` is true.
  - `sockets.js`: `mayStart(headers: { get(name): string | null }): boolean`, true only when `X-Vasecreator-Start` is `1`.
  - The Worker deletes any incoming `X-Vasecreator-Start`, and sets it to `1` on the request it passes to the room only when the address has `start=1` and `PER_START` lets the sender through. Over the limit it still opens the socket, without the mark.
  - The room keeps `{ mayStart: true }` as the socket's attachment from the accept until the `hello`, which replaces it with `{ hand }`. A `hello` that would start a room without the mark is answered `{ t: 'resting' }` and starts nothing.

- [ ] **Step 1: Failing tests:** `roomUrl` with and without `start`; `mayStart` for `1`, `0`, absent; in `check.mjs`, a new check: a socket opened without `?start=1` that says `hello` with a pot on a room that does not exist gets `gone` or `resting` and no `welcome`.
- [ ] **Step 2:** Run `npm test`. Expected: the new tests FAIL.
- [ ] **Step 3: Implement.** The browser asks with `start: true` exactly when its `hello` will carry a design (`!sync.joined` and a design to send).
- [ ] **Step 4:** `npm test`; `wrangler dev` and `check.mjs` on both configurations; the nine journeys of slice 3 where a script for them is still in the scratchpad, else journeys 1, 4 and 7 by a new script (start from the card; open a `#with=` link in a fresh profile; reload).
- [ ] **Step 5: Commit** `A pot started from the app comes under the limit on new pots`.

### Task 7: The deferred findings of the final review

Each is its own red, green and commit. The finding's letter is from the ledger of slice 3.

**Files:** `v2/server/room.js`, `v2/server/room-object.js`, `v2/server/tools.js`, `v2/store/room-client.js`, `v2/ui/codesign-session.js`, `v2/ui/history.js`, `v2/main.js`, their tests in `v2/test/`.

- [ ] **M1.** Twenty edits by the person no longer push the AI's burst out of reach. Test in `server-room.test.js`: `'a burst stays undoable through twenty steps by another hand'`: an AI burst, then 25 `set` steps by a person, then the op behind `undo_my_work` answers with the burst undone, not `too-old`. Approach: `trim` keeps the `before` design of each hand's newest burst apart from the 20 kept designs, within `STATE_BUDGET_CHARS`; over budget it lets it go, as today.
- [ ] **M3.** *AI is working…* does not stay up over a lost connection. Test in `codesign-session.test.js`: after `working`, the event `lost` clears the note; a later `welcome` with the burst still open shows it again.
- [ ] **M6.** With an AI step in the history, a person's step reads as it always did. Test in `codesign-words.test.js`: `stepWords` of a step without `by` is `'Twist, 2 min ago'`, with or without AI steps around it; only another hand's step uses ` · `.
- [ ] **M7.** A `join()` over a pending start or join settles the earlier promise. Test in the session's test: the first promise resolves `{ superseded: true }` when a second call begins.
- [ ] **M8.** `get_picture` with `pot` does not wait three seconds on a hidden tab. Test in `server-sockets.test.js` for the new message `{ t: 'picture', id, png: null }` (read as "no picture"); in `main.js` a hidden page (`document.hidden`) answers so at once; the room then takes the next browser's answer or the side view.
- [ ] **M9.** `room-object.js` gets a unit test with a fake `ctx` (storage as a `Map`, `getWebSockets`, `acceptWebSocket`, alarms) in `v2/test/room-object.test.js`, importing the class through a small seam: move the class body's logic that needs no `cloudflare:workers` into `v2/server/room-host.js` (`createRoomHost(ctx, env, { now })`), and leave `room-object.js` as the `DurableObject` that hands over to it. Tests: a `hello` with a pot starts and welcomes; a second socket hears a `set`; a too-big state answers `resting` and leaves the room; the alarm closes a quiet burst; after 30 days the alarm deletes all and says `gone`.
- [ ] **Two tabs of one profile in one room** (declined in the review, "to try in slice 4"): a CDP script with two tabs of one profile on one `#with=` link; each makes three changes. Expected: each tab's history lists every step once. If steps double, fix in `store/store.js`'s cross-tab merge with a failing test first; if not, record the result in the ledger.
- [ ] **`MAX_STATE_CHARS` against Cloudflare's limit:** read Cloudflare's current page on SQLite-backed Durable Object storage limits (the size of one stored value). If 3 MiB of JSON can exceed it, lower `MAX_STATE_CHARS` and `STATE_BUDGET_CHARS` with their tests; write the page's date and number in the comment either way.
- [ ] After all: `npm test`, `check.mjs` on both configurations.

### Task 8: The checklist, the docs and the owner's preview

**Files:**
- Create: `docs/design/v2-discovery-checklist.md`
- Modify: `docs/design/v2-co-design.md` (§7.11 as the standards now are; §10 slice 4 as built; §11 calls C99–C108), `v2/ARCHITECTURE.md` (the Co-design section: discovery; the folder layout), `v2/server/README.md` (the card, the two bases, the start mark, the new check counts)

- [ ] **Step 1: Write the checklist.** It is the owner's document: plain words, one line per step, who does it (the owner, or the builder with the owner's yes), and what must be seen before the next step. Its parts:
  1. **Before the swap:** the Android phone check; the owner's read of `PAGE_WORDS`, `LISTING` and `llms.txt`; the standards re-read (the card's schema address answers; the registry's schema date; the catalog's `specVersion`; each chat app's directory rules), with the date written in; the limits of C94 and the stored rows of C86 looked at against a week of real use (`wrangler tail` counts, the dashboard's daily numbers).
  2. **The swap branch carries:** v2 at the root, v1 at `/v1/`; `/v2/index.html` as a forwarding page whose script is `location.replace('/' + location.search + location.hash)` with a plain link beside it; the root `_headers` without the `/v2/*` and `/docs/*` blocks if the owner wants them found; `noindex` taken off the app's page; the Worker's `BASE_PATH` set to `,/v2`, `APP_URL` to `https://vasecreator.com/`, and the routes `vasecreator.com/mcp`, `/mcp/*`, `/room/*` added on both hostnames beside the four there are.
  3. **Switching on, in one commit:** set `DISCOVERY_ON` to `true`; make the registry key pair (`openssl genpkey -algorithm Ed25519`, the private half kept outside the repository); run `npm run discovery -- --out <the site's root> --registry-key <the public half>`; `npm test` (the guard now demands the files); push with the owner's yes; `npm run discovery -- --check https://vasecreator.com`; `node server/check.mjs https://vasecreator.com --address-only --bases ,/v2`.
  4. **The listings, the owner's own steps, each with what to type:** the registry (`mcp-publisher login http --domain vasecreator.com`, `mcp-publisher publish` with the built `server.json`); Claude's directory (the portal, *Submit new*, *MCP connector*, the texts from `LISTING`, the privacy page's address; it needs a paid Claude plan to submit); ChatGPT's (the plugin portal, the domain file at `/.well-known/openai-apps-challenge`, the four addresses, five test prompts taken from the README's three scripts; it needs a verified organisation). Each is the owner's choice and can be left out.
  5. **Taking it back:** `mcp-publisher status --status deleted com.vasecreator/vasecreator`; `DISCOVERY_ON` back to `false`, the files deleted, push. A listing is hidden, never erased.
- [ ] **Step 2: Update the three documents.** §7.11 says where the card now lives and why; nothing in them reads as if discovery were on.
- [ ] **Step 3: The owner's preview, on this machine only.** `npm run discovery -- --out <a scratch directory>`; serve that directory on localhost; open the three pages at 1280 × 800 and 390 × 844 in headless Chrome and save a picture of each, light and dark. The owner gets the pictures, the text of `llms.txt`, and the checklist.
- [ ] **Step 4:** `npm test`; `git grep -n "workers.dev"` prints placeholders only; `git status` is clean. Commit `Discovery is built and held back; the checklist for the swap`.

---

## Self-review

- **Spec §7.11:** the registry listing and directories (Tasks 1, 3, 8), the card file (Tasks 1, 4, as the standard now has it), `llms.txt` (Tasks 1, 3), the page for people and *Set up*'s link (Tasks 2, 5), the link hint (Task 3), "none of these files is published" (the guard, Task 3), the swap's forwarding and the server's move (Task 4's two bases, Task 8's checklist).
- **Slice 3's hand-over to slice 4:** the limits and stored rows against real use (checklist, part 1), M4 (Task 6), the deferred findings and the two open checks (Task 7).
- **Not in this plan:** the swap itself, any listing, MCP Apps, min and max numbers in the schema.
