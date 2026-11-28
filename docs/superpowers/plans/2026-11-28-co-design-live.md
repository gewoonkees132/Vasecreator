# Co-design: live in the app (slice 3) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A person and an AI shape one pot together, live: the app joins the pot's room, shows the AI's changes as they arrive, offers an undo for them, marks them in the history, and gives the AI the real 3D picture (spec §10, slice 3). The slice ends with the release to `main` at `/v2/`, unlisted.

**Architecture:** The browser holds one WebSocket to the pot's room (the Durable Object of slice 2, with hibernating sockets). Changes travel as lists of `{ path, value }`. The room applies them in the order they arrive, with `core/`, and tells every socket what changed. Everything that decides something stays pure and runs under `node --test`:
- the wire format: `core/wire.js`;
- the room's rules, now with a person's `set`, an undo by step and a `tick` that closes quiet bursts: `server/room.js`;
- the socket messages: `server/sockets.js`;
- the browser's side of the conversation: `store/room-sync.js`, tested against the real room rules in memory.

`server/room-object.js`, `server/worker.js` and `store/room-client.js` are thin shells around them. At release the site stays on Cloudflare Pages exactly as it is; the Worker answers only `/v2/mcp` and `/v2/room/*` on vasecreator.com.

**Tech Stack:** Plain JavaScript ES modules, `node --test`. Cloudflare Workers, SQLite-backed Durable Objects with the WebSocket Hibernation API and alarms, Wrangler 4, Workers Builds. No new dependency.

**Spec:** [`docs/design/v2-co-design.md`](../../design/v2-co-design.md) ("spec §…"). Read it, `v2/ARCHITECTURE.md` ("Store", "UI contracts", "Co-design: the foundation", "Co-design: the AI's address"), `v2/server/README.md` and the slice 2 plan [`2026-11-27-co-design-ai-address.md`](2026-11-27-co-design-ai-address.md) first. The spike on branch `t3/co-design-spike` shows hibernating sockets working on the owner's free plan.

**Scope:** Spec §10 slice 3, plus the release step of D100. Not in it: discovery (slice 4: the registry entry, `/.well-known/`, `llms.txt`, the page for people), the swap, MCP Apps.

## Settled with the owner (2026-11-28)

- **Labels.** The catalogue takes the screen's word for three fields: `pattern.density.by` **Density as**, `form.morph.facets.stagger` **Stagger rows**, `form.morph.facets.rimMm` **Round rim**. It keeps the longer word for three: **Fade amount**, **Pattern sits**, **Slant per facet**. The screen does not change.
- **Wording of slice 2:** fine as it is. No changes.
- **The old vasecreator.com stays online.** Nothing in this plan changes a v1 file, the Pages project or its domain.
- **The owner's try of the README scripts** has not happened yet. It is part of Task 13, before the release.

## Builder's calls in this plan (for the owner to check; numbered on from C83)

| # | Call | Why |
| --- | --- | --- |
| C84 | **The site stays on Cloudflare Pages; the Worker gets two routes only:** `vasecreator.com/v2/mcp` and `vasecreator.com/v2/room/*`. It has its own config file without assets and deploys from `main` with Workers Builds. | vasecreator.com is a Pages project that deploys from `main`. Moving the site into the Worker would touch v1's hosting. Taking the routes away again puts everything back as it was. |
| C85 | **The browser talks to the room over one WebSocket** at `room/<room id>` beside the app, in JSON. A change is a list of `{ path, value }`; the room is the order. | Spec §7.8. Slice 0 showed sockets work on the free plan. |
| C86 | **A person's drag is sent at most every 250 ms and stored as it arrives,** through the same burst rule as the AI's changes. | One code path, and nothing is lost when a sleeping room wakes. It costs about four stored rows a second while dragging, well inside 100 000 a day while v2 is unlisted. Revisit at the swap. |
| C87 | **A browser's hand is a random id per tab** (`b:` + 22 characters, kept in `sessionStorage`). The room knows every browser only as "a person"; each browser shows the other browsers' steps as Guest. | Nothing about a person is stored (anti-goal), and a reload stays the same hand. |
| C88 | **A tab remembers its room over a reload** (`sessionStorage`), and the link leaves the address bar once opened. A new visit is not live until the link is opened again. | A reload must not drop co-design; a pot must not go back to the server on its own next week. |
| C89 | **The pot goes to the server when the person presses *Start co-design* in the card,** not when the card opens. The card's first state holds the explanation and that button. | The card says the pot is kept on the server; the person should read that before it happens. One press more than the spec's mockup. |
| C90 | **The tools' `link` is now the co-design link** (`#with=`). The design link is handed over only when the rooms cannot be reached. | Spec §7.3 and §6.5: the link from an AI opens the pot live. |
| C91 | **The undo notice stays 20 seconds,** not counting while the pointer or the focus is in it. The quiet time that ends a burst stays 10 seconds. | Spec §9 leaves both to the builder. |
| C92 | **Undo on a part is an op by step id.** The step it adds reads `Undo: Shape`; a burst counts as undone once every part of it is. | Spec §7.7, C45, C69. |
| C93 | **After a dropped connection, a missed step arrives as a step of its own while it is among the room's newest 20;** older ones arrive together as one step. | Spec §7.7 ("while the room's log still holds them"). A room keeps designs for 20 steps (C82). |
| C94 | **Limits.** Per sender: 600 requests a minute (a flood net), and 20 new pots a minute. Per room: 60 tool calls a minute and 30 AI changes a minute. Per socket: 240 messages a minute. Per room: 8 sockets. | The slice 2 limit of 60 a minute per sender is shared by everyone in one chat app (C82's open point). The room is the better key. Revisit at the swap. |
| C95 | **The `pot` picture is 384 px, white beads on a plain grey ground;** the room waits 3 seconds for a browser, then answers with the side view. | Spec §7.10 says a few hundred px and a few seconds. White beads need a ground that is not white. |
| C96 | **The AI's colour is one new token, `--ai`** (a violet), used for the badge, the note's dot and the notice's title. | Spec §9: the violet was a placeholder. The owner sees it in Task 13 and can change one line. |
| C97 | **Before `main`, `v2/server/README.md` loses the preview's address, and the preview Worker is deleted at release.** | The repository is public, and the address holds the owner's account name. |
| C98 | **Opening a co-design link shows no undo notice.** The pot is drawn whole until the person's first change. | There is nothing of the person's to take back yet. Spec §6.5 with C73. |

## Global Constraints

- Plain JavaScript ES modules, no build step for the app. Two-space indent, single quotes, semicolons, `const` by default. Comments explain why, not what.
- `core/` is pure: no DOM, no three.js, no fetch, no `CompressionStream`, no `WebSocket`, and none of the `Math` functions `test/math.test.js` bans.
- `server/` imports `../core/` (and `../store/link.js`) directly, never a copy (C64). Only `server/worker.js` and `server/room-object.js` may import `cloudflare:workers`.
- The app gains no dependency. `v2/server/package.json` keeps Wrangler as its only dev dependency.
- The design version stays 6. `PROTOCOL_VERSION` stays 1 and `ROOM_LAYOUT` stays 1: everything added to a room is optional.
- **The app must work exactly as today without the server** (anti-goal): opened from `tools/serve.mjs`, with the Worker down, slow or out of allowance. Only the Co-design card may say so.
- **Nothing about AI shows to a person who does not co-design,** beyond the Co-design button (spec §6): no marks, no note, no notice, no new step labels.
- Text a person sees says "Co-design", "AI" and "link". It never says room, tool, MCP, server-side names, JSON or session. The one exception is the card's sentence that the pot "is kept on Vasecreator's server" (spec §6.1). Text for the AI may use those words.
- A room holds a pot and its steps, nothing about a person. Never log or store an address. A socket's attachment holds its hand and nothing else.
- Text from an AI (name, summary) is set with `textContent`, never `innerHTML`.
- Nothing public: no listing, no link to the address, `X-Robots-Tag: noindex` on every answer of the Worker (D93).
- Work on branch `t3/co-design`. **Do not push, merge, publish or deploy without the owner's yes at that moment.** Tasks 13 and 14 name each such moment.
- Commit messages are plain sentences. No `Co-Authored-By` line and no AI attribution of any kind.
- A contract change updates `v2/ARCHITECTURE.md` in the same commit.
- Tests: `cd v2 && npm test` runs everything; every task ends with it green. Server tests are `test/server-*.test.js`.
- Cloudflare's API moves. Before writing against the WebSocket Hibernation API, alarms, the rate-limit binding, routes or Workers Builds, read the current Cloudflare docs for it and note the date in a comment, as `wrangler.jsonc` does.

## Review Focus

1. **The server is not there** (the static dev server, the Worker deleted, the allowance used up, a phone that loses its signal mid-drag). The app keeps designing; the card says co-design is not available or lost its connection; when it comes back, the person's changes go up and the missed ones come down, with no step lost or doubled. Tests in Task 8.
2. **A person and an AI change the pot at the same moment.** Different fields: both stay. The same field: the last one wins, in every browser alike. A person's step in the middle of an AI's burst splits it, and no step credits the wrong hand. Tests in Tasks 3 and 8.
3. **Undo on a part after the person has gone on.** A field the person changed since stays; undoing only the shape re-fits the Pattern's range; a burst whose designs the room let go answers in plain words instead of doing nothing. Tests in Task 3.
4. **A hostile or broken socket:** text that is not JSON, 10 MB of it, a hand that claims to be the AI's, 1 000 messages a second, a path outside the catalogue, `__proto__`, a ninth socket. The room stays as it was and says nothing of its insides. Tests in Tasks 2 and 4.
5. **An old tab against a new server, or the other way round.** The versions differ: the app asks for a reload and sends nothing. Test in Task 4 and Task 8.

## File Structure

| File | Responsibility |
| --- | --- |
| `core/wire.js` (new) | The wire format: fields between two designs, applying fields, refusing bad ones. Pure. |
| `core/fields.js` | Three labels change. |
| `server/room.js` | Ops `set` and `undoStep`, `tick`, `nextAlarm`, events, presence, undo's reason. |
| `server/sockets.js` (new) | Socket messages in and out, the welcome, the per-socket limit. Pure. |
| `server/room-object.js` | Sockets, broadcast, the alarm, the `pot` picture's round trip. |
| `server/worker.js` | The `room/<id>` upgrade, a base path, the limits of C94. |
| `server/tools.js` | The co-design link, the `pot` picture, `openInBrowser`, rounded numbers, undo's reason. |
| `server/wrangler.production.jsonc` (new) | The release Worker: routes, no assets. |
| `store/store.js` | Another hand's work as steps (`outside`, `outsideStep`), the undo floor. |
| `store/room-sync.js` (new) | The browser's side of the conversation, without a socket. |
| `store/room-client.js` (new) | The WebSocket shell: connect, reconnect, status. |
| `ui/codesign-words.js` (new) | Every sentence a person reads about co-design, and the words of a step. No DOM. |
| `ui/codesign.js` (new) | The Co-design button, the card and the how-to. |
| `ui/codesign-notice.js` (new) | The working note and the undo notice. |
| `ui/history.js`, `ui/topbar.js`, `ui/link-open.js`, `main.js` | Marks; the button's place; `#with=`; wiring. |
| `styles/codesign.css` (new) | The card, the note, the notice, the marks, `--ai`. |

---

### Task 1: The labels, and slice 2's small gaps in the answers

**Files:**
- Modify: `v2/core/fields.js`, `v2/server/room.js` (`undo`), `v2/server/tools.js`, `v2/library/design.schema.json` (generated), `v2/ARCHITECTURE.md`
- Test: `v2/test/fields.test.js`, `v2/test/server-room.test.js`, `v2/test/server-tools.test.js`

**Interfaces:**
- Produces: the `undo` op answers `{ …pot, nothing: true, why: 'none' | 'too-old' }`; every `size` and `controls` number in a tool's answer has at most two decimals.

- [ ] **Step 1: Write the failing tests.**
  - `fields.test.js`: `fieldAt('pattern.density.by').label === 'Density as'`, `fieldAt('form.morph.facets.stagger').label === 'Stagger rows'`, `fieldAt('form.morph.facets.rimMm').label === 'Round rim'`; `Fade amount`, `Pattern sits` and `Slant per facet` unchanged.
  - `server-room.test.js`: `undo` by a hand with no burst answers `why: 'none'`; `undo` of a burst whose `before` was let go (make 21 bursts, undo the newest 20, then once more) answers `nothing: true, why: 'too-old'`.
  - `server-tools.test.js`: after `change_design` with `size: { width_mm: 100.123456 }`, every value of `structuredContent.size` and `.controls` equals itself rounded to two decimals; `undo_my_work` with `why: 'too-old'` carries `note: 'That work is too far back to undo. Change it back with change_design instead.'`, and with `why: 'none'` `note: 'There is nothing of yours to undo.'`
- [ ] **Step 2: Run** `cd v2 && npm test`. Expected: the new tests fail.
- [ ] **Step 3: Implement.** The three labels in `core/fields.js`; `npm run schema`. In `room.js` `undo`: `why` is `'too-old'` when the hand has a burst that is not undone but holds no `before`, else `'none'`. In `tools.js` `potAnswer`: round `size` and `controls` with `Math.round(n * 100) / 100`, and map `why` to `note`.
- [ ] **Step 4: Run** `npm test`. Expected: green (the schema test passes with the regenerated file; update any test that pinned the old three labels).
- [ ] **Step 5: Commit:** `The catalogue says Density as, Stagger rows and Round rim; answers carry round numbers and an undo that cannot be done says why`.

---

### Task 2: The wire format

**Files:**
- Create: `v2/core/wire.js`
- Test: `v2/test/wire.test.js`
- Modify: `v2/ARCHITECTURE.md` (folder layout; a "Co-design: live" section starts here)

**Interfaces:**
- Consumes: `leafDiff`, `setAt`, `valueAt` (`core/patch.js`), `fieldAt` (`core/fields.js`), `normaliseDesign`, `cloneDesign` (`core/design.js`).
- Produces:
  - `MAX_FIELDS = 400`
  - `Field = { path: string, value?: unknown }` (no `value` key: the leaf is removed)
  - `fieldsBetween(before, after): Field[]`: `leafDiff` as fields, in its order, without any path that starts with `assets.img:` and without `meta.*` other than `meta.name` and `meta.description`.
  - `cleanFields(fields): Field[] | null`: `null` unless `fields` is an array of at most `MAX_FIELDS` plain objects whose `path` is a string of at most 120 characters that is `pattern`, `form.morph`, `meta.name`, `meta.description`, an `assets.<id>` path not starting `assets.img:`, or a path `fieldAt` knows with a non-null `part`. A path with `__proto__`, `constructor` or `prototype` as a key makes the whole list `null`. The result holds only `path` and `value`.
  - `applyFields(design, fields): object`: a clone with each field set by `setAt` (a field without `value` deletes), then `normaliseDesign`. Never changes `design`. Throws what `normaliseDesign` throws.

- [ ] **Step 1: Write the failing tests** in `wire.test.js` (use the presets from `test/support/fixtures.js`):
  - `applyFields(a, fieldsBetween(a, b))` deep-equals `b` (without `meta` dates) for: a height change through `setHeight`, a Pattern added with `newPattern`, a Pattern removed, a Morph switched to Facets, a point added, a drawing of your own edited.
  - `fieldsBetween(a, a)` is `[]`; a design that differs only by an `assets.img:x` entry gives `[]`.
  - `cleanFields` gives `null` for: a string, 401 fields, `{ path: 'form.__proto__.x', value: 1 }`, `{ path: 'schema', value: 'x' }`, `{ path: 'assets.img:abc', value: {} }`, a path of 121 characters; it keeps `{ path: 'form.height', value: 200 }` and drops extra keys from it.
  - `applyFields` does not change its argument, and `Object.prototype` has no new key afterwards.
- [ ] **Step 2: Run** `node --test test/wire.test.js`. Expected: FAIL, module not found.
- [ ] **Step 3: Implement `core/wire.js`** with the three functions above.
- [ ] **Step 4: Run** `npm test`. Expected: green, `test/math.test.js` included.
- [ ] **Step 5: Commit:** `The wire format: a change as the fields it touched`.

---

### Task 3: The room's rules for a second hand

**Files:**
- Modify: `v2/server/room.js`, `v2/test/support/memory-rooms.js`, `v2/ARCHITECTURE.md`
- Test: `v2/test/server-room.test.js`

**Interfaces:**
- Consumes: `fieldsBetween`, `cleanFields`, `applyFields` (Task 2); `setHeight` (`core/design.js`); `partOf` (`core/fields.js`).
- Produces:
  - `runOp(state, op, args, env)` returns `{ state, answer, events }`. `events` is `RoomEvent[]`, `[]` when nothing happened. `env` gains `browsers: number` (default 0).
  - `RoomEvent`:
    - `{ t: 'change', seq, hand, step: { id, by, kind, summary, open }, fields: Field[], corrections: string[] }` for every change to the pot (`fields` is `fieldsBetween` of this one change);
    - `{ t: 'closed', step: Closed }` each time a step goes from open to closed, and right after the `change` of a step that is born closed;
    - `{ t: 'ai' }` the first time a hand of kind `ai` is registered in the room.
  - `Closed = { id, hand, by, kind, summary, parts, lines, corrections: { path, text }[], after?: design }`.
  - New op **`set`**, args `{ hand, by, fields, label, done }`: a person's change. `cleanFields` (a `null` answers `{ error: 'bad-fields' }`), then `applyFields`; adds to the hand's open burst or opens one, by the same rule as `change` (`QUIET_MS`, `closeOpen` for other hands, C70). `label` (`cleanText(…, 80)`) is the summary. It does not count towards `MAX_CHANGES_PER_MINUTE`. Answer `{ seq, same: boolean }`; `same` is true when nothing changed (no step, no `seq`; `done: true` still closes the hand's burst).
  - New op **`undoStep`**, args `{ hand, by, step: number, parts?: Part[] }`: takes back the named burst's fields in those parts (all its parts when left out). As `undo` (C69: a field changed since stays, listed in `kept`), with these differences: any hand may ask; only paths whose `partOf` is in `parts`; when `form.height` goes back and `pattern` is not among `parts`, the height goes back through `setHeight`, so the Pattern's range follows (C45). The step gains `undoneParts` (the union); `undone` is true once it covers the step's `parts`. The step it adds has `kind: 'undo'` and summary `Undo: <part names, comma-separated>` (`PART_NAMES`). Answers: `{ seq, undone, kept }`, `{ error: 'no-step' }` for an unknown id or a step that is no burst, `{ nothing: true, why: 'too-old' }` when the step holds no `before`, `{ nothing: true, why: 'done' }` when those parts are already undone.
  - `tick(state, now): { state, events }`: closes every open step with `now - lastAt > QUIET_MS`; the same state object and `[]` when none.
  - `nextAlarm(state): number`: `lastAt + QUIET_MS + 1` of the oldest open step, else `touched + ROOM_LIFETIME_MS`.
  - `join` and `get` answers gain `ai: boolean` (a hand of kind `ai` is known), `last: By` (who made the room's newest step) and `working: { id, by, summary } | null` (the open step of an `ai` hand). `get` answers `openInBrowser: env.browsers > 0`. `join` takes `args.seen?: number` and answers `missed: Closed[]`: the closed steps of other hands with `lastSeq > seen`, oldest first, each with `after` when the room still holds it; `[]` without `seen`.
  - Which steps keep designs: every burst keeps `after` under the existing `KEEP_DESIGNS` rule; only a burst by an `ai` hand keeps `before` once it is closed.
  - `memoryRooms({ library, now })` also returns `events` (every event in order, with its room id) and takes `browsers`.

- [ ] **Step 1: Write the failing tests** in `server-room.test.js`:
  - `set` with `[{ path: 'form.twistDeg', value: 30 }]`, `done: true`: `seq` rises by one, the newest step is closed, `by.kind === 'person'`, summary is the label, it holds `after` and no `before`; `events` is one `change` (its `fields` deep-equal what was sent, `step.open === false`) followed by one `closed`.
  - Three `set`s with `done: false` then one with `done: true`: one step; four `change` events and one `closed`.
  - `set` with `fields: 'x'`, and with a `__proto__` path: `{ error: 'bad-fields' }`, the state object returned is the one given.
  - 40 `set`s in a minute are all applied (no `too-fast`).
  - C70: an AI `change` (open), a person's `set` with `done: true`, another AI `change`: three steps, in that order, the first closed by the second; the events hold a `closed` for the AI's first step before the person's `change`.
  - `tick` 10 001 ms after an open AI change closes it and returns one `closed` event; at 9 000 ms it returns the same state object and `[]`. `nextAlarm` is `lastAt + 10 001` while a step is open and `touched + ROOM_LIFETIME_MS` after.
  - `undoStep` of an AI burst that set `form.height` 170 → 200 and added a Pattern, `parts: ['shape']`: the height is 170, the Pattern is still there and its range lies inside 170 mm, `undoneParts` is `['shape']`, `undone` is false, the new step's summary is `Undo: Shape`. Then `parts: ['pattern']`: the Pattern is gone and `undone` is true. Once more: `{ nothing: true, why: 'done' }`.
  - `undoStep` after the person set `form.twistDeg` that the AI had also set: the twist stays as the person left it and `kept` is `['Twist']`.
  - `undoStep` with an unknown id: `{ error: 'no-step' }`; of a burst without `before`: `why: 'too-old'`.
  - `get` with `env.browsers: 1` answers `openInBrowser: true`; `join` after an AI's first op answers `ai: true`; the AI's first op emits one `ai` event and its second none.
  - `join` with `seen` two steps back answers two `missed` entries, oldest first, each with `after`; a hand never gets its own steps.
- [ ] **Step 2: Run** `node --test test/server-room.test.js`. Expected: the new tests fail.
- [ ] **Step 3: Implement** in `room.js`. Every existing op returns `events` too (`change` and `undo` emit `change` and, when a step closes, `closed`). `OPS` gains `set` and `undoStep`. Update `memory-rooms.js`.
- [ ] **Step 4: Run** `npm test`. Expected: green; `server-tools.test.js` still passes unchanged.
- [ ] **Step 5: Commit:** `A room takes a person's changes, undoes a step part by part, closes a quiet burst and says what happened`.

---

### Task 4: The socket messages

**Files:**
- Create: `v2/server/sockets.js`
- Test: `v2/test/server-sockets.test.js`
- Modify: `v2/ARCHITECTURE.md`

**Interfaces:**
- Consumes: `PROTOCOL_VERSION` (`room.js`), `DESIGN_VERSION` (`core/design.js`; use the constant the design file's `version` comes from), `cleanFields`.
- Produces:
  - `MAX_MESSAGE_CHARS = 256 * 1024`, `MAX_SOCKETS = 8`, `SOCKET_MESSAGES_PER_MINUTE = 240`, `PICTURE_WAIT_MS = 3000`, `MAX_PICTURE_CHARS = 400 * 1024`, `HAND_RE = /^b:[A-Za-z0-9_-]{22}$/`.
  - `readMessage(text): Message | null`. `null` for anything that is not a JSON object of a known `t` with well-formed members, or is longer than `MAX_MESSAGE_CHARS` (`MAX_PICTURE_CHARS + 200` for a `picture`). A `Message` from the browser is one of:
    - `{ t: 'hello', protocol, version, hand, design?, seen? }` (`hand` must match `HAND_RE`)
    - `{ t: 'set', fields, label, done }` (`fields` through `cleanFields`)
    - `{ t: 'undo', step, parts? }`
    - `{ t: 'picture', id, png }` (`png` is base64 whose first bytes decode to the PNG signature)
    - `{ t: 'sync' }`
  - Messages to the browser (plain objects; `JSON.stringify` at the socket):
    - `welcome(answer)` → `{ t: 'welcome', protocol, version, seq, design, ai, working, last, missed }` from a `join` answer;
    - `forSocket(event, hand)` → the event with `mine: event.hand === hand` on a `change` (and on a `closed`, from `step.hand`); the `hand` itself is never sent on;
    - `{ t: 'same', seq }`, `{ t: 'undone', step, kept, nothing?, why? }`, `{ t: 'picture?', id }`, `{ t: 'reload' }`, `{ t: 'gone' }`, `{ t: 'full' }`, `{ t: 'slow' }`, `{ t: 'resting' }`.
  - `versionsMatch(hello): boolean`.
  - `createBucket(limit, perMs)` → `{ take(now): boolean }`.

- [ ] **Step 1: Write the failing tests** in `server-sockets.test.js`:
  - `readMessage` is `null` for `'x'`, `'[]'`, `'{"t":"nope"}'`, a `hello` whose hand is `ai:Claude`, a `set` with a `__proto__` path, a text of `MAX_MESSAGE_CHARS + 1` characters, a `picture` whose `png` is base64 of `'hello'`.
  - It reads a well-formed message of each of the five kinds, and drops unknown keys.
  - `versionsMatch` is false for `protocol: 2` and for `version: 7`.
  - `forSocket` of a `change` by `b:A…` is `mine: true` for that hand and `mine: false` for another, and neither result has a `hand` key.
  - `createBucket(3, 1000)`: three `take`s at the same moment are true, the fourth false, and true again 1 000 ms later.
- [ ] **Step 2: Run** `node --test test/server-sockets.test.js`. Expected: FAIL, module not found.
- [ ] **Step 3: Implement `server/sockets.js`.**
- [ ] **Step 4: Run** `npm test`. Expected: green.
- [ ] **Step 5: Commit:** `The socket messages between a browser and its room`.

---

### Task 5: Sockets in the room object and the Worker

**Files:**
- Modify: `v2/server/room-object.js`, `v2/server/worker.js`, `v2/server/wrangler.jsonc`, `v2/server/check.mjs`, `v2/server/README.md`, `v2/ARCHITECTURE.md`

**Interfaces:**
- Consumes: Tasks 3 and 4.
- Produces:
  - The Worker upgrades `GET <base>/room/<room id>` (`Upgrade: websocket`, a room id as `readLinkHash` accepts one) and passes it to the room object's `fetch`. `<base>` is `env.BASE_PATH ?? ''`; `/mcp` and `/robots.txt` are matched after the same prefix. An `Origin` that is neither the request's own nor in `env.APP_ORIGINS` (comma-separated) is 403. The per-sender limit applies to the upgrade.
  - `Room.fetch(request)`: accepts the socket with the hibernation API; a ninth socket gets `{ t: 'full' }` and is closed.
  - `Room.webSocketMessage(ws, text)`:
    - `readMessage` gives `null`: ignored. Over the per-socket bucket: `{ t: 'slow' }`.
    - `hello`: versions differ → `{ t: 'reload' }` and close. No room and no `design` → `{ t: 'gone' }` and close. No room and a `design` → `run('start', { hand, by: { kind: 'person' }, json: design, label: 'Started in the app' })`. Then `run('join', { hand, by: { kind: 'person' }, seen })` and `welcome(answer)`. The hand goes in the socket's attachment.
    - `set`, `undo` (`undoStep`), `sync` (a `join` answered as `welcome`): one `run` each, the reply to the sender (`same` or `undone`), the events to every socket through `forSocket`.
    - `picture`: resolves the waiting `pot` call with that id.
    - A `run` that throws (the allowance used up, storage out of reach): `{ t: 'resting' }` to the sender, and the room stays as it was. A socket that cannot open at all reads as "not available" in the app.
  - `Room.run(op, args)` (the AI's path) now passes `browsers` (the number of sockets), broadcasts its `events`, and sets the alarm to `nextAlarm(state)`.
  - `Room.alarm()`: `tick`, store and broadcast when something closed; delete everything when `expired`; else set the alarm to `nextAlarm`.
  - `Room.pot(): Promise<{ png: string } | null>`: asks the newest socket with `{ t: 'picture?', id }` and resolves with its answer, or `null` after `PICTURE_WAIT_MS` or without a socket.
  - `Room.webSocketClose` / `webSocketError`: a `set` with no fields and `done: true` for that hand, so its open burst closes.

- [ ] **Step 1: Read Cloudflare's current docs** for the WebSocket Hibernation API (`acceptWebSocket`, `getWebSockets`, `serializeAttachment`, `webSocketMessage`, `webSocketClose`, auto-response), and for alarms. Compare with the spike on `t3/co-design-spike`. Note the date in a comment.
- [ ] **Step 2: Extend `check.mjs`** with four checks (Node 24's global `WebSocket`), each on its own line, and make it take `--address-only` (skips the checks that ask for the app's files, for the release address):
  1. a socket's `hello` with a preset as `design` gets a `welcome` with `seq: 1`;
  2. a second socket on the same room gets a `change` with `mine: false` when the first sends a `set`, and the first gets `mine: true`;
  3. `change_design` over `/mcp` on that room reaches both sockets as a `change`, and about 10 seconds later a `closed` (the alarm);
  4. a `hello` with `protocol: 99` gets `{ t: 'reload' }`.
- [ ] **Step 3: Run** `npx wrangler dev` in `v2/server` and `node v2/server/check.mjs http://localhost:8787`. Expected: the four new checks fail.
- [ ] **Step 4: Implement** `room-object.js` and `worker.js` as above. The log line for an upgrade is `Vasecreator room: upgrade <status>`; a socket message is never logged.
- [ ] **Step 5: Run** the check again. Expected: 16 of 16. Run `npm test`. Expected: green.
- [ ] **Step 6: README:** the socket path, what the four checks do, and what a socket costs of the daily allowance (read Cloudflare's current numbers for WebSocket messages on Durable Objects).
- [ ] **Step 7: Commit:** `A browser joins its pot's room over a socket; a quiet burst closes by alarm`.

---

### Task 6: The tools, now that a browser can be there

**Files:**
- Modify: `v2/server/tools.js`, `v2/server/worker.js`, `v2/server/wrangler.jsonc`, `v2/core/guide.js`, `v2/server/README.md`, `v2/ARCHITECTURE.md`
- Test: `v2/test/server-tools.test.js`, `v2/test/guide.test.js`

**Interfaces:**
- Consumes: `Room.pot()` (Task 5), `get`'s `openInBrowser` (Task 3).
- Produces:
  - `ctx.rooms` gains `pot(roomId): Promise<{ png: string } | null>`; `ctx.limits` is `{ room(roomId): Promise<boolean>, start(): Promise<boolean> }` (both resolve true without a binding). `memoryRooms` gets a `pot` that a test can set.
  - **The link (C90).** An answer with a pot carries `link: appUrl + '#with=' + room` and `linkNote: 'This link opens the pot live: the person sees every change you make from now on. It works until 30 days after the last change.'` When the rooms cannot be reached, the answers that came with a pot still hand over the design link with slice 2's note.
  - **`get_picture` with `kind: 'pot'`:** `rooms.pot(room)` first. With a PNG: `{ room, kind: 'pot' }` and that image. Without: the side view with `note`, which is `No browser has this pot open, so this is the side view.` when `openInBrowser` is false, else `The 3D picture could not be made just now, so this is the side view.`
  - **Limits (C94).** `PER_SENDER` becomes 600 a minute. Two more bindings: `PER_ROOM` (60 a minute, keyed by the room id, asked by every tool that names a room, before the room is reached) and `PER_START` (20 a minute, keyed by the sender's address, asked by `start_design` and by `join_design` with a design link). Over either: `Too many requests for this pot. Wait a minute, then go on.` / `Too many new pots at once. Wait a minute.`
  - `core/guide.js`: `howToWork` and `SERVER_INSTRUCTIONS` say that the link is live, that the person may be changing the pot at the same time (`get_design` before a change after a pause), and that `get_picture` with `pot` is the real 3D view when the person has the pot open. `SERVER_INSTRUCTIONS` stays within 600 characters. `GUIDE_VERSION` becomes 2.

- [ ] **Step 1: Write the failing tests:**
  - every pot answer's `link` ends with `#with=` + its `room`, and `join_design` with that link joins the same room;
  - `get_picture` `pot` with a `pot` stub returning a PNG answers `kind: 'pot'` and an `image/png` block with those bytes; with the stub returning `null` it answers `kind: 'side'` and one of the two notes;
  - a `limits.room` that resolves false makes `change_design` answer `isError` with the sentence above, and the room is not reached (`states` unchanged);
  - a `limits.start` that resolves false does the same for `start_design`;
  - when `rooms.run` throws on `start_design`, the answer still carries a `#design=` link;
  - `guide.test.js`: `SERVER_INSTRUCTIONS.length <= 600`, `GUIDE_VERSION === 2`.
- [ ] **Step 2: Run** `npm test`. Expected: the new tests fail.
- [ ] **Step 3: Implement.** In `worker.js`, `rooms.pot` is the room object's `pot()` and `limits` wraps the two bindings. Read Cloudflare's current docs for the rate-limit binding's keys before changing `wrangler.jsonc`.
- [ ] **Step 4: Run** `npm test` and, with `wrangler dev` up, `node v2/server/check.mjs http://localhost:8787` (update its link expectation to `#with=`). Expected: green, 16 of 16.
- [ ] **Step 5: Bring the owner the changed sentences** (the two guide texts, the link note, the two picture notes, the two limit sentences) as one short list. The owner called slice 2's wording fine; these are the only new ones for an AI.
- [ ] **Step 6: Commit:** `The AI hands over a live link and gets the 3D picture when the pot is open; limits are per pot`.

---

### Task 7: The store takes another hand's work

**Files:**
- Modify: `v2/store/store.js`, `v2/ARCHITECTURE.md` (Store)
- Test: `v2/test/store.test.js`

**Interfaces:**
- Consumes: `applyFields` (Task 2).
- Produces, on the `Store`:
  - `outside(fields, { by })`: another hand's change. Applies the fields to the design and to a **settled** design (the step at the pointer plus all outside work, without the person's own open gesture), remembers `by`, and notifies `'design'` and `'outside'`. No step. Fields that change nothing do nothing. An open gesture stays open, and its edits stay on top.
  - `outsideStep({ label, by, corrections?, room? }): Step | null`: the outside work so far becomes one step on top (the settled design; `by` cleaned as today; `room` kept on the step as given, for the notice), and the pointer moves to it. `null` when the settled design equals the step at the pointer. An open gesture goes on above it.
  - `commit()` and `open()` first call `outsideStep` with the last `by` given to `outside` and the label `Changed` when outside work is waiting, so a step of the person's never holds another hand's change (C70).
  - `absorb(fields)`: the room's correction of this browser's own work: applied to the design and to the step at the pointer, no step, notifies `'design'` only when something changed. Skipped while a gesture is open.
  - `setFloor(stepId | null)`: `undo` and `canUndo` never go below this step (spec §7.7). `null` clears it.
  - `subscribe`'s `what` may hold `'outside'`. A subscriber that sends changes to a room ignores notifications that hold it.
  - `Step` gains optional `room: { step: number, mine: boolean } | undefined` (kept by `readStep` when it is an object with a finite `step`).

- [ ] **Step 1: Write the failing tests** in `store.test.js`:
  - `outside([{ path: 'form.twistDeg', value: 30 }], { by: AI })` changes `state.design` and adds no step; `outsideStep({ label: 'Twisted', by: AI })` adds one with `by.kind === 'ai'`, `parts` `['shape']` and a `Twist` line; a second `outsideStep` is `null`.
  - During a gesture (`change` on the height), `outside` on the twist: the draft holds both; `outsideStep` adds a step holding the twist and not the height; `commit` then adds the person's step with the height, by a person, whose `parts` and `lines` name only the height.
  - `commit` while outside work is waiting adds two steps, the outside one first, labelled `Changed`.
  - `setFloor(id)`: `undo` stops there and `canUndo()` is false; `setFloor(null)` lets it go on.
  - `absorb` changes the design and the pointer step's design and adds no step.
  - A store without any `outside` call behaves as before: the existing tests pass unchanged.
- [ ] **Step 2: Run** `node --test test/store.test.js`. Expected: the new tests fail.
- [ ] **Step 3: Implement.** The settled design is a second object only while a gesture is open and outside work arrives; otherwise it is `state.design`.
- [ ] **Step 4: Run** `npm test`. Expected: green.
- [ ] **Step 5: Commit:** `The store takes another hand's work as steps of its own and stops undo at a floor`.

---

### Task 8: The browser's side of the conversation

**Files:**
- Create: `v2/store/room-sync.js`, `v2/store/room-client.js`
- Test: `v2/test/room-sync.test.js`
- Modify: `v2/ARCHITECTURE.md`

**Interfaces:**
- Consumes: the store of Task 7; `fieldsBetween`, `applyFields` (Task 2); the messages of Task 4.
- Produces:
  - `createRoomSync({ store, send(message), now(), setTimer?, first?(design, { by }), picture?(): Promise<string | null> })` → `RoomSync`:
    - `hello({ hand, design?, seen? })`: the `hello` message to send first (`protocol`, `version` filled in).
    - `receive(message)`: one message from the room.
    - `stop()`: unsubscribes from the store and clears the floor.
    - `status`: `'joining' | 'live' | 'reload' | 'gone' | 'full' | 'resting'`; `ai: boolean`; `working: { by, summary } | null`; `seq: number`.
    - `on(fn)`: `fn(event)` for `{ t: 'status' }`, `{ t: 'working' }`, `{ t: 'closed', step: Closed, mine }`, `{ t: 'undone', step, kept, why? }`.
    - `undo(stepId, parts?)`: sends the `undo` message.
  - **The rules of `room-sync`** (it keeps a **shadow**: the design as the room has it):
    - The first `welcome`: the shadow is `welcome.design`, and `first(design, { by: welcome.last })` is called before anything is sent, so the caller can open the pot (a joined link) or leave it (a pot it started itself). The store's design must equal the shadow when `first` returns.
    - A later `welcome` (a reconnect, a `sync`): for each `missed` step with `after`, `store.outside(fieldsBetween(shadow, after), { by })`, shadow becomes `after`, `store.outsideStep({ label: summary, by, corrections, room })`; missed steps without `after` are skipped and land in the next one. Then the same for `welcome.design` (label `Co-design: caught up`, by the newest missed step's hand, else a guest) when it still differs.    - A `change` with `mine: false`: fields onto the shadow and `store.outside(fields, { by })`, where a `person` reads as `{ kind: 'guest' }`. `step.open === false`: `store.outsideStep` at once with the step's summary. Otherwise `working` is set and the step waits for its `closed`.
    - A `change` with `mine: true`: fields onto the shadow only.
    - A `closed` with `mine: false`: `store.outsideStep({ label: summary || 'Changed', by, corrections, room: { step: id, mine: false } })`, `working` cleared, and the `closed` event.
    - A `seq` that is not the last one plus one: send `{ t: 'sync' }` and wait for the `welcome`.
    - **Sending.** On a store notification without `'outside'`: when the design differs from the shadow, send `set` with `fieldsBetween(shadow, design)`, the current step's label and `done` (false while a gesture is open, true once the step is committed). At most one `set` every 250 ms while a gesture is open (C86); a committed step is sent at once. One `set` is in flight at a time; the next waits for its `change` or `same`.
    - **After the answer,** when nothing newer is waiting and the design still differs from the shadow, the room's values win: `store.absorb(fieldsBetween(design, shadow))`.
    - `picture?`: `picture()` and send `{ t: 'picture', id, png }`; nothing when it resolves `null`.
    - `reload`, `gone`, `full`, `resting`: the status, and nothing is sent after it.
  - `connectRoom({ url, sync, WebSocketImpl = WebSocket, setTimer })` → `{ close(), state: 'connecting' | 'open' | 'offline', on(fn) }`: opens the socket, sends `sync.hello(…)` with `seen: sync.seq` on every reconnect, passes messages to `sync.receive`, and reconnects after 1, 2, 5, 10 and then every 30 seconds. It stops for good on `reload`, `gone` and `full`. `roomUrl(base, room)` gives `ws(s)://…/room/<room>` beside the app's own address (`new URL('room/' + room, base)`).

- [ ] **Step 1: Write the failing tests** in `room-sync.test.js`. The harness: one `memoryRooms` room, `runOp` through it, and for each browser a store (in-memory db) with a `createRoomSync` whose `send` runs the op the room object would run and feeds the events back through `forSocket`, exactly as Task 5 wires it. Put that harness in `test/support/memory-sockets.js`.
  - A person's `store.apply` on the twist reaches the room: the room's design has it, the room's newest step is by a person, and the store has exactly one new step.
  - An AI `change` (not done) reaches the browser: the design changes, no step yet, `working` is set. `tick` 10 001 ms later: one step by the AI with the AI's summary, `working` is null, one `closed` event.
  - Two browsers: one drags the height (three `change`s, then `commit`); the other ends with one step marked `guest` and the same design.
  - The person commits a step in the middle of an AI burst: the person's store holds AI step, own step, AI step, in that order, and the own step's `lines` name only the person's field. The room's steps are in the same order.
  - Both set the same field in the same instant: after all messages are delivered, the room, the shadow and both stores hold the same value.
  - Offline: the harness drops messages; the person makes two steps, the AI makes one burst and closes it; on reconnect (`hello` with `seen`) the store gains exactly one AI step, the room gains the person's work, and no step is doubled.
  - A missed `seq` makes the sync send `{ t: 'sync' }`, and the `welcome` puts it right.
  - `{ t: 'reload' }`: status `reload`, and a later store change sends nothing.
  - `store.undo()` after an AI step sends the fields back as a `set` labelled `Undo`; `undo` cannot go below the floor the caller set.
  - `picture?` with a `picture` hook resolving `'iVBORw0KGgo…'` sends a `picture` message with the same id.
- [ ] **Step 2: Run** `node --test test/room-sync.test.js`. Expected: FAIL, module not found.
- [ ] **Step 3: Implement `store/room-sync.js`,** then `store/room-client.js` (the shell; its reconnect timing is tested with a fake `WebSocketImpl` and `setTimer` in the same file: delays of 1 000, 2 000, 5 000, 10 000, 30 000, 30 000 ms, and none after `gone`).
- [ ] **Step 4: Run** `npm test`. Expected: green.
- [ ] **Step 5: Commit:** `The app's side of a room: changes go up as they are made and come down as marked steps`.

---

### Task 9: The words, the link and the wiring

**Files:**
- Create: `v2/ui/codesign-words.js`
- Modify: `v2/ui/link-open.js`, `v2/main.js`, `v2/ui/designs.js`, `v2/ARCHITECTURE.md`
- Test: `v2/test/codesign-words.test.js`, `v2/test/link-open.test.js`

**Interfaces:**
- Consumes: Task 8; `readLinkHash` (`core/link.js`); `PART_NAMES`, `PART_LETTERS`, `partOf` (`core/fields.js`); `relativeTime`.
- Produces:
  - `ui/codesign-words.js` (no DOM): `WORDS`, a frozen object holding every sentence below, and
    - `whoOf(by)`: `AI` (never the AI's own name here), `Guest`, or `''` for a person;
    - `stepWords(step, now)`: `AI · Shape, Pattern · <label> · 2 min ago` (a person's step: `<label> · 2 min ago`, as today), plus `corrections` as lines;
    - `partLetters(step)`: `S·P`;
    - `hasAi(steps)`: whether any step is by an AI (C46);
    - `noticeRows(closedSteps)`: one row per part in the journey's order, `{ part, name, lines, corrections, steps: number[] }`, merged over the burst's steps (C70: the notice covers the whole burst); a correction goes to the part of its `path`.
  - **`WORDS`** (drafts for the owner's read in Task 13):
    - `button: 'Co-design'`, `cardTitle: 'Design this pot with an AI'`
    - `before: 'Get a link to paste in your AI chat. The AI joins this pot, and you both see every change.'`, `start: 'Start co-design'`
    - `paste: 'Paste this in your AI chat. It joins this pot, and you both see every change.'`, `copy: 'Copy'`, `copied: 'Link copied.'`
    - `kept: 'While you co-design, this pot is kept on Vasecreator\'s server. Anyone with the link can change it. It is deleted 30 days after the last change.'`
    - `connecting: 'Connecting…'`, `waiting: 'Waiting for an AI…'`, `joined: 'An AI joined'`, `lost: 'Connection lost. Your pot is safe here. Trying again…'`
    - `unavailable: 'Co-design is not available right now. Everything else works as always.'`
    - `resting: 'Co-design is resting for today. Designing goes on.'`
    - `reload: 'Vasecreator has been updated. Reload to go on co-designing.'`, `reloadButton: 'Reload'`
    - `gone: 'This co-design link has ended. Links stop 30 days after the last change.'`
    - `full: 'Too many people have this pot open. Try again later.'`
    - `image: 'This pot\'s Morph uses an image. Images do not travel, so the AI sees the pot without it.'`
    - `stop: 'Stop co-design'`, `stopped: 'Co-design stopped. The pot and its history stay here.'`, `left: 'Co-design stopped: you opened another design.'`
    - `setup: 'First time? Set up'`, `setupTitle: 'Set up your AI once'`, `setupAddress: 'Add this address to your AI chat app as a connector. You do this once.'`, `setupPaid: 'Your chat app may ask for a paid plan for this. That is the app\'s rule. Vasecreator is free.'`, `setupNoConnector: 'No connector? Copy this pot as a link and paste that instead.'`, `copyPot: 'Copy pot link'`
    - `setupApps`: two lines, one for the Claude app and one for ChatGPT, saying where a connector is added. **Read each app's current help page first** and write the path as it is today.
    - `working: 'AI is working…'`
    - `noticeTitle: 'AI changed your pot'`, `undo: 'Undo'`, `undone: 'Undone'`, `keptYours: 'Kept your own changes: '`, `tooOld: 'This is too far back to undo here. The top bar\'s undo still works.'`
  - `openFromHash(hash, hooks)` takes one more hook, `join(room): Promise<'joined' | 'gone' | 'unavailable'>`. A `with` link calls it and `clear()`, and resolves `'joined'` or `'failed'`; `'gone'` says `WORDS.gone`, `'unavailable'` says `WORDS.unavailable`. Without the hook a `with` link is `'none'`, as today.
  - `main.js` builds **`ctx.codesign`**:
    - `state`: `{ room: string | null, link: string | null, status: 'off' | 'connecting' | 'waiting' | 'joined' | 'lost' | 'unavailable' | 'resting' | 'reload' | 'gone' | 'full', working: boolean, whole: boolean, usesImage: boolean }`;
    - `start()`: a new room id (`newRoomId`'s rule: 16 random bytes as base64url), a socket whose `hello` carries the current design; resolves once welcomed or failed;
    - `join(room)`: a socket whose `hello` carries no design; in the sync's `first` hook, `ctx.designs.openDesign(design, name, null, { by })` (`openDesign` passes `by` on to `store.open`; `by` is who made the room's newest step: an AI link opens with the AI's step, marked, spec §7.7), then `store.setFloor` on that step;
    - `stop(why?)`: closes the socket, clears the floor and the remembered room;
    - `undo(stepId, parts)`, `subscribe(fn)`, `showWhole(on)`.
  - **Wiring in `main.js`:**
    - the room and the hand are kept in `sessionStorage` (`vc2.room`, `vc2.hand`, C87, C88); on load with a remembered room and no link in the address, `join` it without a new "Opened" step when the pot at the pointer already equals the room's;
    - `start()` sets the floor on the current step;
    - `ctx.designs.openDesign` by any other route while in a room calls `stop('left')` first and says `WORDS.left` in the link note's place (spec §7.9);
    - `wantsPlain()` becomes `step === 'shape' && !ctx.codesign.state.whole` (C73); `whole` is true while the working note or the notice is up, and from a joined link until the person's first change (C98);
    - the `picture` hook is `thumbnailFor(store.state.design)` drawn at 384 px onto a plain `#7d8590` ground and read as base64 PNG (C95); `null` when the tab is hidden;
    - `window.addEventListener('pagehide')` closes the socket.

- [ ] **Step 1: Write the failing tests.**
  - `codesign-words.test.js`: no value in `WORDS` matches `/\b(room|tool|MCP|JSON|session)\b/i`; `stepWords` of an AI step with two parts and a correction; of a guest's step; of a person's step equals today's `title` text; `hasAi([])` is false; `noticeRows` of two closed steps of one burst (shape in both, pattern in the second) gives two rows, Shape first, the shape row naming both step ids; a correction at `form.height` lands in the Shape row.
  - `link-open.test.js`: a `#with=` link with a `join` hook resolving `'joined'` gives `'joined'` and clears; `'gone'` says `WORDS.gone` and gives `'failed'`; without the hook it is `'none'`.
- [ ] **Step 2: Run** `npm test`. Expected: the new tests fail.
- [ ] **Step 3: Implement** `ui/codesign-words.js`, the `join` hook, and `ctx.codesign` in `main.js`. Everything in `main.js` that touches the socket sits in one `try`/`catch`'d block, so a failure there leaves the app as it is today.
- [ ] **Step 4: Run** `npm test`. Then, by hand with `npx wrangler dev`: `await vc2.codesign.start()` in the console gives a link; opening that link in a second window shows the same pot; a change in one shows in the other. With `node v2/tools/serve.mjs` instead (no Worker): `start()` ends in `unavailable` and the app works as always.
- [ ] **Step 5: Commit:** `A co-design link opens the pot live, and the app can start one`.

---

### Task 10: The Co-design button and its card

**Files:**
- Create: `v2/ui/codesign.js`, `v2/styles/codesign.css`
- Modify: `v2/ui/topbar.js`, `v2/index.html` (the stylesheet link), `v2/main.js` (mount), `v2/test/icons.test.js` if it lists the top bar's buttons, `v2/ARCHITECTURE.md`

**Interfaces:**
- Consumes: `ctx.codesign` and `WORDS` (Task 9); `designLink` (`store/link.js`); `labelIcon`; the warnings card's frame (`.warn-card`, `ui/chips.js`).
- Produces: `mountCodesign(host, ctx)` → `{ open(), close(), isOpen, destroy() }`, set as `ctx.codesignCard`. `mountTopbar` adds the button *Co-design* right of *Designs* (`data-desk-only`) and the menu item *Co-design* in the logo's menu after *Save design* (C65); both call `ctx.codesignCard.open()`.

- [ ] **Step 1: Build the card** (`#codesign-card`, the warnings card's frame: below the top bar on desktop, over the dock on a phone, `--bottom-chrome`; × and Esc close it; one of the three cards at a time):
  - **Off:** `WORDS.before`, `WORDS.kept`, `WORDS.image` when `usesImage`, the button `WORDS.start`.
  - **On:** `WORDS.paste`; the link in a read-only field with *Copy* (the clipboard, then `WORDS.copied`; when the clipboard refuses, the field is selected); the status line with its dot (grey waiting, green joined, amber lost); `WORDS.setup`; `WORDS.kept`; `WORDS.stop`.
  - **Set up** (in place, with a back arrow): `WORDS.setupTitle`, `setupAddress`, the address `new URL('mcp', location.origin + location.pathname).href` with *Copy*, `setupApps`, `setupPaid`, `setupNoConnector` with `copyPot` (`designLink` of the current design).
  - **Unavailable, resting, reload, gone, full:** the one sentence; `reload` has `WORDS.reloadButton` (`location.reload()`).
  - The button and the menu item carry a small dot (`.is-live`) while `state.room` is set, and their `aria-label` then reads `Co-design, on`.
  - In Print the card opens and *Start co-design* is disabled (C31: the design does not change under a computed print).
- [ ] **Step 2: Style** in `styles/codesign.css` with the app's tokens; `--ai: #7c5cff` is declared there, beside the others' use (C96). Light and dark both, as `app.css` does it.
- [ ] **Step 3: Check by hand** with `npx wrangler dev`, desktop width and a 390 px touch viewport: the card opens from the button and from the logo's menu; *Start co-design* shows a link within a second; *Copy* copies it; an MCP `join_design` with that link (the README's `claude -p` line) turns the status to *An AI joined*; *Stop co-design* returns the card to its first state and the pot stays; with `tools/serve.mjs` the card says `WORDS.unavailable` after *Start co-design*. Keyboard: the button, every control in the card and × are reachable, and Esc returns the focus to the button.
- [ ] **Step 4: Run** `npm test`. Expected: green.
- [ ] **Step 5: Commit:** `The Co-design button and its card`.

---

### Task 11: The working note and the undo notice

**Files:**
- Create: `v2/ui/codesign-notice.js`
- Modify: `v2/styles/codesign.css`, `v2/main.js` (mount), `v2/index.html` (two hosts in `main.workspace`), `v2/ARCHITECTURE.md`
- Test: `v2/test/codesign-notice.test.js`

**Interfaces:**
- Consumes: `ctx.codesign.subscribe` (its `working`, `closed` and `undone` events), `ctx.codesign.undo`, `ctx.codesign.showWhole`, `noticeRows`, `WORDS`.
- Produces: `mountCodesignNotice({ note, notice }, ctx)` → `{ destroy() }`, and the pure `noticeState(state, event, now)` → the next `{ steps: Closed[], rows, undoneParts: Part[], keptLines: string[], until: number | null }` it renders from, exported for the test. `NOTICE_MS = 20000`.

- [ ] **Step 1: Write the failing tests** for `noticeState`:
  - a `closed` of an AI step opens it with `until = now + 20000`;
  - a second `closed` while it is open, or within `QUIET_MS` of the first, adds to the same notice (C70); one that comes later replaces it;
  - a `closed` with `mine: true`, or by a guest, changes nothing;
  - `undone` for part `shape` marks that row undone and adds `WORDS.keptYours + 'Twist'` when `kept` is `['Twist']`; `why: 'too-old'` adds `WORDS.tooOld`;
  - `{ t: 'own-change' }` and `{ t: 'close' }` clear it; `{ t: 'tick' }` clears it once `now >= until`.
- [ ] **Step 2: Run** `node --test test/codesign-notice.test.js`. Expected: FAIL.
- [ ] **Step 3: Implement.**
  - **The note** (`#codesign-note`, `role="status"`): `● ` + `WORDS.working` at the foot of the stage, inside `renderer.region`, never over the pot (D22), shown while `state.working`.
  - **The notice** (`#codesign-notice`, the warnings card's place and frame; `role="region"`, `aria-label` `WORDS.noticeTitle`): the title, ×, and one row per `noticeRows` entry: the part's name, its lines, its corrections in amber, and *Undo* (`labelIcon`), which calls `ctx.codesign.undo(stepId, [part])` for each of the row's steps, newest first, and then reads `WORDS.undone`, disabled. No *Keep* (D95).
  - It closes after `NOTICE_MS` (the clock stands still while the pointer is over it or the focus is in it), on the person's own committed change (a store `'history'` notification without `'outside'`), or with ×. It never takes the focus when it opens; a polite live region says `WORDS.noticeTitle` once.
  - `ctx.codesign.showWhole(true)` while the note or the notice shows, `false` after (C73).
- [ ] **Step 4: Run** `npm test`. By hand with `wrangler dev` and the README's `claude -p` line on a started co-design: the note shows while the AI works and the pot changes under it, in Shape with its Pattern; the notice opens about 10 seconds after the AI's last change, or at once when the AI says it is done; *Undo* on Shape takes the shape back and leaves the Pattern; after 20 seconds the notice goes and Shape shows the plain pot again.
- [ ] **Step 5: Commit:** `While the AI works a note says so, and its work comes with an undo`.

---

### Task 12: The marks in the history

**Files:**
- Modify: `v2/ui/history.js`, `v2/styles/codesign.css`, `v2/ARCHITECTURE.md`

**Interfaces:**
- Consumes: `hasAi`, `whoOf`, `partLetters`, `stepWords` (Task 9).
- Produces: nothing new for other modules.

- [ ] **Step 1: Implement** in `renderInto`: when `hasAi(steps)` (C46), each item gets, inside the button and `aria-hidden`: `AI` top left on a step by an AI (`.history-by`, `--ai`), an amber dot top right when `step.corrections.length > 0`, and the part letters bottom right (`.history-parts`, `S·P`), on every step that has parts. The `title` and the `aria-label` are `stepWords(step, now)` with the corrections after it; the long-press label on a phone shows the same (`attachPressLabel`). The column stays 132 px. When `hasAi` is false the markup is exactly today's.
- [ ] **Step 2: Add a test** to `codesign-words.test.js` if Step 1 needed a new pure helper; otherwise none.
- [ ] **Step 3: Check by hand:** a history without an AI step looks exactly as on `main` (compare screenshots at desktop width and 390 px); after an AI burst with a correction, its step shows `AI`, the dot and `S·P`; hovering shows the words; the phone's full list shows the marks too.
- [ ] **Step 4: Run** `npm test`. Expected: green.
- [ ] **Step 5: Commit:** `The history marks who made a step and which parts it changed, once an AI has made one`.

---

### Task 13: The journeys, the preview and the owner's try

**Files:**
- Modify: `v2/server/README.md` (the scripts), `docs/design/v2-co-design.md` (status; §9; §11 gains C84–C98), `docs/design/v2-design-brainstorm.md` (§17: one row pointing at C84–C98), `v2/ARCHITECTURE.md` (Status; "Testing and running")

**Interfaces:**
- Consumes: everything above.
- Produces: the builder's check, the updated preview, the owner's scripts and the wording to read.

- [ ] **Step 1: Scripted journeys in headless Chrome** against `npx wrangler dev`, at 1280 × 800 and at a 390 × 844 touch viewport, driven as the earlier slices drove theirs (the scripts stay out of the repository). Each must pass on both:
  1. Start co-design from the card; an AI (scripted calls to `/mcp`) joins, changes the shape and adds a Pattern; the note, the notice with two rows, and the marked step all show.
  2. *Undo* on Shape in the notice: the shape goes back, the Pattern stays, the history gains `Undo: Shape`.
  3. The person drags a point while the AI changes the twist: both end up in the pot; the history reads AI, person, AI.
  4. Open a `#with=` link from `start_design` in a fresh profile: the pot opens on Shape, drawn whole, with the AI's step marked and the button's dot on.
  5. Go offline (CDP), make two changes, let the AI make one, go online: one AI step arrives, the room has the person's changes, the card said `WORDS.lost` meanwhile.
  6. Open a preset from Designs while co-designing: `WORDS.left` shows and the dot goes.
  7. Reload the tab while co-designing: it is live again without a new "Opened" step.
  8. `get_picture` with `kind: 'pot'` while the tab is open returns a PNG of 384 px that is not the side view; with the tab closed it returns the side view and the note.
  9. A profile that never co-designs: no mark, note or notice anywhere; the only difference from `main` is the Co-design button.
- [ ] **Step 2: The MCP inspector** (`npx @modelcontextprotocol/inspector`, Streamable HTTP, `http://localhost:8787/mcp`): list the tools and call each of the seven once. Slice 2 never ran its screen. Then Claude Code with the README's `claude -p` line against a started co-design link.
- [ ] **Step 3: Ask the owner before deploying.** On the yes: `cd v2/server && npx wrangler deploy`, then `node check.mjs <the preview address>`. Expected: 16 of 16. The preview is still the top-level config, with the app beside it.
- [ ] **Step 4: The owner's scripts** in `server/README.md`, replacing slice 2's three (C72):
  1. **A pot from words.** As before; the link now opens the pot live.
  2. **A pot from a photo.** As before.
  3. **One pot, together.** In the app on the preview address: *Co-design*, *Start co-design*, copy the link, paste it in the chat with: "Join this pot in Vasecreator. Make the neck narrower and add a knit pattern on the top half." Expected: the status turns to *An AI joined*, the pot changes while you watch, a notice offers *Undo* for Shape and for Pattern, and the history marks the step `AI`. Then drag a point yourself and ask the AI "what did I change?". Then do the same on a phone.
- [ ] **Step 5: Bring the owner the wording to read:** `WORDS` whole, as one list, and the look of the marks, the note and the notice (C96) on the preview. Apply the changes; `npm test` stays green.
- [ ] **Step 6: Docs,** then commit: `Co-design slice 3: one pot, live, on the private preview`.

---

### Task 14: The release to main at /v2/, unlisted

Every step here that reaches outside this machine waits for the owner's yes at that moment. Do them in this order; stop at the first that fails. **Nothing in this task changes v1, the Pages project or its domain** (C84).

**Files:**
- Create: `v2/server/wrangler.production.jsonc`
- Modify: `v2/server/README.md`, `v2/ARCHITECTURE.md`, `docs/design/v2-co-design.md` (status)

**Interfaces:**
- Consumes: everything above; the owner's Cloudflare account, where vasecreator.com is a Pages project deploying from `main`.
- Produces: the Worker `vasecreator-ai` on `vasecreator.com/v2/mcp` and `vasecreator.com/v2/room/*`, deploying from `main`.

- [ ] **Step 1: Read Cloudflare's current docs** on Workers routes in front of a Pages custom domain, and on Workers Builds (root directory, deploy command, build watch paths). Confirm that a route on those two patterns leaves every other path to Pages. If the docs say otherwise, stop and bring the owner the choice (a subdomain for the address) before going on.
- [ ] **Step 2: Write `wrangler.production.jsonc`:** name `vasecreator-ai`; `main: 'worker.js'`; the same compatibility date, Durable Object binding, migration, rate limits and `observability` as `wrangler.jsonc`; **no `assets`**; `routes` for the two patterns on the zone `vasecreator.com`; `vars`: `BASE_PATH: '/v2'`, `APP_URL: 'https://vasecreator.com/v2/'`, `APP_ORIGINS: 'https://vasecreator.com,https://www.vasecreator.com'`. In `worker.js`, a path that is neither the address nor a room answers a plain 404 with `noindex` when there is no `ASSETS` binding. `npx wrangler deploy -c wrangler.production.jsonc --dry-run --outdir dist` must bundle.
- [ ] **Step 3: The README before it is public (C97).** Take the preview's address and the "The preview" section out of `server/README.md`; the scripts name "the address" instead. Check the whole diff of `main..t3/co-design` for the address: `git grep -n "workers.dev" $(git rev-parse HEAD)` must print only placeholders. Commit: `The release Worker's configuration; the README names no address`.
- [ ] **Step 4: Ask the owner, then deploy the release Worker** from this commit: `npx wrangler deploy -c wrangler.production.jsonc`. Then check, in this order:
  - `https://vasecreator.com/` and `https://vasecreator.com/v2/` answer as before (status 200, the same first bytes as a moment earlier);
  - `node v2/server/check.mjs https://vasecreator.com/v2 --address-only` passes;
  - on any failure of the first check: `npx wrangler delete -c wrangler.production.jsonc` at once, which removes the routes, and tell the owner.
- [ ] **Step 5: Ask the owner, then merge and push.** `main` has moved since the branch began; merge `main` into `t3/co-design` first, run `npm test` and the Task 13 journeys 1, 4 and 9 again, then merge to `main` and push. Pages publishes the app with the Co-design button at `/v2/`. Check journey 1 on `https://vasecreator.com/v2/` and that `https://vasecreator.com/` (v1) is unchanged.
- [ ] **Step 6: Walk the owner through Workers Builds** in the dashboard (their step): connect the repository to the Worker `vasecreator-ai`, branch `main`, root directory `v2/server`, deploy command `npx wrangler deploy -c wrangler.production.jsonc`, builds only when `v2/**` changes. Then push an empty-change commit only if the owner wants to see a build run. From here a push to `main` deploys the site and the address from the same commit (C71); the version check on joining covers the minute between the two.
- [ ] **Step 7: Ask the owner, then delete the preview:** `npx wrangler delete` in `v2/server` (the top-level config). The owner removes the preview connector from their chat apps and adds `https://vasecreator.com/v2/mcp`.
- [ ] **Step 8: Still unlisted.** Confirm: `v2/index.html` still has its `noindex`, every answer of the address carries `X-Robots-Tag: noindex`, no page links to the address, nothing is in a registry. Docs: the spec's status line and ARCHITECTURE's Status say slice 3 is live at `/v2/`, unlisted. Commit: `Co-design is live at /v2/, unlisted`.

---

## After this plan

A person and an AI shape one pot together at `vasecreator.com/v2/`, with nothing listed anywhere. Slice 4's plan starts from here: the registry entry, the `/.well-known/` card, `llms.txt`, the page for people that the card's *Set up* will link to, and the checklist that switches them on at the swap. Also for then: the limits of C94 and the stored rows of C86 measured against real use, and the swap's forwarding of `/v2/#with=…` links (spec §7.11).
