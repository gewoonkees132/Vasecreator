# Vasecreator v2: co-design with an AI

- **Date:** 2026-11-27
- **Status:** Written up after the brainstorm of 2026-11-27 and a builder's read. Slice 0 (the ground check) passed on the free plan; the numbers are in §4. Slice 1 (the ground and foundation: schema, corrections, history who/parts, design links, *Copy link*), slice 2 (the AI's address: server, rooms, the seven tools, the guide, the side view) and slice 3 (live co-design: the browser in the room, the Co-design button and card, the working note, the undo notice, the history marks, the real picture) are built and, since 2026-11-28, live on `main` at `vasecreator.com/v2/`, unlisted: the app with its Co-design button on Cloudflare Pages, and the Worker `vasecreator-ai` on `/v2/mcp` and `/v2/room/*`. Slice 3 passed the builder's check (the tests, nine scripted journeys on desktop and phone, the MCP inspector's client and Claude Code) and a final review; the owner's try and the owner's read of its wording follow the release, at the owner's choice. One departure from §6.3 stands until the owner rules on it: a burst that ends while the notice is open joins it instead of replacing what it shows. Slice 4 (discovery, held back) is built and switched off (`DISCOVERY_ON` is `false` in `v2/core/discovery.js`): every discovery file is made from code and none of them exists in the repository, nothing is listed anywhere, and [`v2-discovery-checklist.md`](v2-discovery-checklist.md) switches it on at the swap. **Since the review of 2026-11-30** (§7.13): the guide is version 4, an answer carries `notes` beside `warnings` and the pot's `numbers`, the AI is told the limits up front (D110, which revises D90 in part), and the design is version 7 (D111).
- **Builds on:** [`v2-design-brainstorm.md`](v2-design-brainstorm.md) (the "design" below), [`v2-guided-journey.md`](v2-guided-journey.md) (the five steps) and [`../../v2/ARCHITECTURE.md`](../../v2/ARCHITECTURE.md) (the contracts named here). The owner's decisions from this brainstorm are D88–D100, my calls C45–C73.
- **Code:** everything lives in `v2/`. Paths below are relative to it unless they start with `/`.

---

## 1. Intent and the why

The owner believes people and AI designing together is where design tools are going, and wants Vasecreator ready for it: built properly, not bolted on.

Three things should become possible:

1. **An AI designs a pot by itself.** Someone drops a photo in a chat and says "design a pot that fits this image". The AI makes it with Vasecreator and hands back a link that opens the pot.
2. **A person and an AI design one pot together, live.** The person sees the pot change while the AI works, keeps editing, and can take back what the AI did.
3. **An AI can find Vasecreator and knows how to use it** without anyone explaining the tool to it.

Every change is tracked: who made it (a person or an AI) and which part of the pot it touched (the shape, the pattern, …).

## 2. What the owner decided

| # | Decision |
| --- | --- |
| D88 | **Build it as a shared room on a small server** (§5, approach A): an address on the site that AIs talk to, which runs Vasecreator's own rule code. |
| D89 | **Live co-design is the goal:** a person and an AI on one pot at the same time. **Free, no accounts.** |
| D90 | **A published schema of the design file,** so an AI knows every field. The min and max numbers stay out of it for now. **The AI asks the person targeted questions that follow the schema** instead of guessing. **Revised in part by D110** (issue #9, 2026-11-30): the AI is told the limits up front, in `get_guide`, and each pot's own numbers in every answer. The schema still names none, and a value outside a limit is still corrected, never refused. |
| D91 | **Corrections are told to the AI and shown to the person in the app.** When the app changes what was asked ("asked 400, made 300"), both hear it. What the app shows about AI stays out of sight for people who don't use one. |
| D92 | **Track changes:** every step records who made it (a person or an AI) and which part it changed, **shape and pattern apart.** |
| D93 | **Discovery is built now and switched on at the swap.** Until then nothing is listed anywhere and v2 stays "do not index". The owner: "this is very important to build perfectly and then release." |
| D94 | **A link that opens a design.** |
| D95 | **The AI's changes apply at once.** No approval step: this is co-design. |
| D96 | **"Design a pot that fits this image" must work,** with no browser open. |
| D97 | **The history keeps its narrow column and gets small marks** (mockup A): an "AI" badge, the part, a dot for a correction. The words stay on hover. |
| D98 | **The AI's work comes with an undo, not a question.** "The request should be an undo option that automatically applies": the change is in, and a notice offers Undo. |
| D99 | **A Co-design button in the top bar.** Most people will come in through an AI, so starting from the AI's side matters just as much. |
| D100 | **Release in three stages:** on its branch it runs on a private preview address; when the owner says so it goes to `main` and is live at `/v2/`, unlisted like the rest of v2; the listings and "find me" files switch on at the swap. |

## 3. Goals, non-goals, anti-goals

**Goals**

- An AI can make, read and change a design through a small set of tools, and gets back the same corrections and warnings a person gets.
- An AI can look at the pot: the real 3D picture when a browser is in the room, a side view otherwise.
- A person can start co-design from the app, or open a link an AI gave them. Both land in the same room.
- The history shows who did what, and the AI's work can be undone as a whole, or per part.
- An AI that meets Vasecreator (through a registry, the site, or a pasted link) can learn how to use it from what the site publishes.
- The same design file works at every level: an AI with no tools at all can still write one and hand over a link.

**Non-goals (not in this build)**

- The pot inside the chat window (MCP Apps). A good later layer on top of this; nothing here blocks it.
- The browser-native route (WebMCP): still behind a flag in Chrome only.
- An AI built into Vasecreator. The person brings their own AI; Vasecreator holds no AI keys and pays for no AI.
- A chat inside Vasecreator. The talking happens in the person's AI chat.
- G-code through the AI. The AI designs; printing stays with the person in the app's Print step (C56).
- Min and max numbers in the schema (D90: "for now"). Still out of the schema; since D110 the guide lists them (§7.13).
- Uploaded Morph images travelling through a room (C57).
- v1. It is not touched.

**Anti-goals (these would make it a failure even if it works)**

- The app needing the server. The static app must work exactly as today when the server is down, slow or out of free quota.
- Anything about AI in the way of someone who doesn't use one, beyond the Co-design button.
- A paid plan, an account, a login, a key the person has to manage.
- An AI able to make a pot the app itself would not allow.
- Two sets of rules: the server must run the same `core/` files as the app, never a copy.
- Any listing, announcement or indexing before the swap (D93).
- Keeping anything about a person. A room holds a pot and its change log, nothing else.

## 4. Constraints

- **Hosting.** The site is static, served by Cloudflare, and deploys by itself from `main`. The server piece is a Cloudflare Worker with one Durable Object per room, on the free plan. It is the project's first server code.
- **`core/` stays pure and deterministic** (ARCHITECTURE "Rules for every module"). Everything the server needs from the rules comes from `core/`, imported as it is.
- **The app has no build step and one dependency (three.js).** That stays. The server is deployed with Cloudflare's tool; it may use the official MCP library if the builder finds hand-writing the protocol risky (§9).
- **The design file's version stays 6.** Who and which part live on history steps, not in the design. The protocol gets its own version, starting at 1. (Version 7 since D111, 2026-12-02: the Pattern's range in layers. A browser and a Worker of different design versions do not share a room, so the app and the Worker go out together.)
- **Wording.** In the app: "Co-design", "AI", "link". Never "MCP", "server", "JSON", "room" or "session" in the design view (D7, D15 still hold).
- **Measured (slice 0, 2026-11-27).** A throwaway Worker on the owner's free-plan account ran one SQLite-backed Durable Object as a room. Its WebSockets used the hibernation API. The probe and CPU times are from `wrangler tail`; the tail drops some events, so the CPU ranges are from the events it logged. The spike lives on branch `t3/co-design-spike` and is not merged. The Worker was deleted afterwards.
  - Sockets: yes. Two sockets in one room each got both messages.
  - Sleep: yes. After 90 s of silence the next message arrived, the stored count went on from 2 to 3, and both sockets were still open.
  - Preset with Knit, about 2 500 points: 20 of 20 answered. CPU was 3–32 ms in the room; the highest was the first, cold request, and the rest were mostly 3–12 ms.
  - Tall and patterned (600 mm, Knit by points at 1600, Soften 1), 190 978 points: 20 of 20 answered. CPU was 107–219 ms.
  - Extreme (1 000 mm, bead 0.5, layers 0.2), 1 640 071 points: 5 of 5 answered. CPU was 697–1 118 ms.
  - Nothing was cut off. The free plan's 10 ms of CPU per request did not stop a request inside the room. The daily free allowance for Durable Objects was not measured, and slice 2 must stay inside it.
  - Locally in Node, the same cases took 0.8–3.3 ms, 33 ms and 193 ms.
  - Answer: **pass.** The room can check every design in full, the heaviest included, so slice 2 needs no way round heavy pots.

## 5. Approaches considered

| | Approach | Trade-off |
| --- | --- | --- |
| **A** | **A shared room on a small server that runs `core/`.** A room holds the pot and its change log. Browsers in the room see changes live; the AI works in the same room. | Works with or without a browser, so it covers both the live case and "a pot from this image". Costs the first server piece to look after. **Chosen (D88).** |
| B | The browser does the work; the server only passes messages between the AI and the open tab. | The smallest server, and designs never rest on it. But nothing works without an open tab, and a phone that sleeps leaves the AI hanging. Fails D96. |
| C | The pot inside the chat window (MCP Apps). | Zero set-up where it works, but only in chat apps that support it, and a second screen to design and maintain. Better as a later layer on A. |

Dropped early: a ready-made merge library for live editing (a pot is a few dozen fields; one ordered queue per room is enough), and drawing the 3D pot on the server (costs money, and has to be kept equal to the app's renderer).

## 6. How it looks

Nothing in this section shows until the person presses Co-design or opens a co-design link, except the button itself.

### 6.1 The Co-design button and its card (D99)

Desktop: a button *Co-design* in the top bar, right of *Designs*. Phone: an entry in the logo's menu, with Designs and Save design. It opens a card (the warnings card's frame: below the top bar on desktop, over the dock on a phone):

```
┌ Design this pot with an AI ──────────────── × ┐
│ Paste this in your AI chat. It joins this pot, │
│ and you both see every change.                 │
│ ┌──────────────────────────────────┐ ┌──────┐ │
│ │ vasecreator.com/v2/#with=k7m2fq… │ │ Copy │ │
│ └──────────────────────────────────┘ └──────┘ │
│ ○ Waiting for an AI…        First time? Set up │
│ While you co-design, this pot is kept on       │
│ Vasecreator's server. Anyone with the link can │
│ change it. It is deleted 30 days after the     │
│ last change.                                   │
└────────────────────────────────────────────────┘
```

- The line under the link reads *Waiting for an AI…*, then *An AI joined* (green dot) after the AI's first call.
- *First time? Set up* opens a short how-to: the address to add to an AI once, with a Copy button, and where that goes in the common chat apps.
- While the pot is in co-design the button carries a small dot, and the card gains *Stop co-design*. Stopping leaves the room; the pot and its history stay in the browser.
- If the server can't be reached, the card says co-design is not available right now. The rest of the app is untouched.

### 6.2 While the AI works

A small note at the foot of the stage, never over the pot: `● AI is working…`. The pot changes on screen as the AI's changes arrive. The person can keep designing meanwhile.

**The whole pot shows while the AI is at work (C73).** The Shape step normally draws the pot without its Pattern (D29, D36). While the working note or the undo notice (§6.3) is up, the pot is drawn with its Pattern on every step, so a pattern the AI adds is seen arriving. When the notice closes, Shape goes back to the plain pot. The person is never moved to another step, and the size chip and the warnings describe what is drawn, as they do today.

### 6.3 The undo notice (D98)

When the AI is done, its whole burst is one step in the history and a notice opens beside the pot (the warnings card's place on desktop, over the dock on a phone):

```
┌ AI  changed your pot ───────────────────── × ┐
│ Shape                              [↶ Undo]  │
│ Neck narrower, height 170 → 200              │
│ Asked a 12 mm neck, made 16 mm: too thin     │
│ for the bead                                 │
│ ───────────────────────────────────────────  │
│ Pattern                            [↶ Undo]  │
│ Knit, 4 mm deep, from 20 to 150 mm           │
└──────────────────────────────────────────────┘
```

- There is no *Keep*. The change is already in (D95).
- One row per part that changed, each with its own *Undo* (C45). The amber line is a correction (D91).
- It closes by itself after a short while, when the person makes a change of their own, or with ×. A new burst from the AI replaces what it shows.
- The top bar's undo takes back the AI's whole step, like any other step.

### 6.4 Marks in the history (D97)

The column stays 132 px wide with pictures and times. A step gains:

```
 AI┌────┐●      AI  = made by an AI (top left)
   │ 🏺 │ now   ●   = the app corrected something (top right, amber)
   └──S·P┘      S·P = the parts it changed (bottom right)
```

- The marks show only in a history that holds at least one AI step (C46). A person who never co-designs sees today's history.
- Hover (a long press on a phone) shows the words: "AI · Shape, Pattern · Neck narrower… · 2 min ago", with the corrections under it. The same words are the step's `aria-label`.
- Part letters: S Shape, P Pattern, L Layers & seam, B Base, Pr Print.

### 6.5 Opening a link from an AI (D96, D99)

The AI's reply holds a link. Opening it loads the app with that pot, on Shape, drawn whole with its Pattern until the first notice closes (C73). If the link is a co-design link the pot is live at once, the Co-design button carries its dot, and the history starts with the AI's step, marked.

## 7. How it behaves

### 7.1 Three levels, one design file

| Level | What the AI needs | What it can do |
| --- | --- | --- |
| 0 | Nothing but the published schema | Write a design file and hand over a **design link** (D94). The person opens it; the app corrects it on opening. |
| 1 | The Vasecreator tools (§7.3) | Make and change a pot in a room, read corrections and warnings, look at the side view, hand over a co-design link. No browser needed (D96). |
| 2 | The tools, and a person with the pot open | Live co-design: both see every change, the AI gets the real 3D picture (D89). |

### 7.2 Links (D94)

- **Design link:** `…/v2/#design=<the design>`. The whole pot is in the link; nothing is stored anywhere. The app's *Copy link* (in the Designs screen's ⋯ menu and in the Co-design card's how-to) makes a compressed one. The app also reads a plain, percent-encoded design, so an AI with no tools can write one by hand (C47).
- **Co-design link:** `…/v2/#with=<room id>`. The id is long and random; it is the only key (C48).
- Both sit after the `#`, so they never reach a server log. Opening either adds a step ("Opened: <name>") like opening a file does; a broken link opens the last design and says the link could not be read.

### 7.3 The AI's tools

A small set, at the level of intent, not one per slider. Names may change in the build; the count should not grow much.

| Tool | Does |
| --- | --- |
| `get_guide` | How to design with Vasecreator: the question script (§7.5), the schema, the presets and starter Patterns, a few worked examples. |
| `start_design` | A new room from nothing, a preset or a whole design. Returns the co-design link and the state. |
| `join_design` | Joins the room of a link the person pasted. Returns the state. |
| `get_design` | The design, its outer size, the warnings, **what changed since this AI last looked** (who, part, words), and whether a person has the pot open. |
| `change_design` | A partial design in the schema's own shape, a one-line summary in the AI's words, and `done`. Returns what was applied, every correction, the warnings and the size. |
| `get_picture` | A picture: `pot` (the 3D view from a browser in the room; falls back to `side`), `side` (the outline with the pattern's rows, from the rule code) or `pattern` (the drawing). |
| `undo_my_work` | Takes back this AI's last burst. |

- **Every answer carries the warnings and the corrections,** so the AI can fix its own work without asking.
- **Notes apart from warnings** (D102, since 2026-12-01). A note comes under `notes`, beside `warnings`: something to know, not to fix. Until D115 (2026-12-04) a Pattern that bridges was one; now it is a warning where its beads hang free for more than three bead widths along the path, and no check gives a note.
- **The pot's own numbers** (D110, since 2026-12-02). Every answer with a pot carries `numbers` (§7.13).
- **A burst is one step (C49).** Changes the AI makes count as one burst until it sends `done`, or until it has been quiet for about ten seconds. The step's label is the AI's summary; the lines under it are written by the app from what actually changed.
- **The state the tools return is the design file itself.** What an AI learns at level 0 carries over unchanged.

### 7.4 Corrections (D91)

Today `normaliseDesign` fixes a value silently. It gains a report: for every value it changed, the field, what was asked, what was made, and a reason in plain words ("too thin for the bead", "the top point sets the height"). The reason names the limit it hit, so the AI learns a bound when it matters even though the schema doesn't list them (D90). Since D110 the guide lists every limit as well, and a value outside one is still corrected and said, never refused.

The report goes back to the AI in the tool's answer, and onto the history step, where the undo notice and the hover show it.

### 7.5 The schema and the question script (D90)

- **The schema** lists every field of a design: its name, what it means in the app's words, its unit, and its options where it has a fixed set (curve types, footprints, seam positions, fade shapes…). No min and max. (The guide has them since D110: §7.13.)
- **It is generated from the code and checked by a test,** so it can't drift: a field the code knows and the schema doesn't, or an option list that differs, fails the tests.
- **The question script** tells an AI what to ask and in what order: the journey's order, Shape, Pattern, Layers & seam, Base. For each part it gives the few questions that matter most ("How tall and how wide?", "Round or square?", "Smooth, or a pattern? Which?", "A closed base or a hole?"; since D104 "No base (open at the bottom), a closed base, or a base with a hole?") and the rule: ask a few at a time, skip what the person or their picture already answered, fill the rest with the standards and say so. The fields carry a hint saying which question sets them.
- The schema is a file on the site (`library/design.schema.json`), and `get_guide` returns it together with the script.

### 7.6 Who and which part (D92)

- **Who.** A history step gains `by`: a person or an AI. An AI may give its name ("Claude"); it is shown as given and never trusted. Steps from before this build read as made by a person.
- **Which part** is worked out from the design file, not from the step's label: the step's design is compared with the one before it, and each top-level part that differs is listed (`form` → Shape, `pattern` and its drawing → Pattern, `layers` → Layers & seam, `base` → Base, `finish` → Print; `rules` goes with the part its warning belongs to; `meta` is no part). So a step can't be mislabelled.
- **The words** under a part ("Height 170 → 200", "Knit, 4 mm deep") come from the same comparison, in the app's vocabulary.
- These are recorded on every step from now on, co-design or not (C46). They cost almost nothing and make a later history view possible.

### 7.7 History and undo in a room

- **Each browser keeps its own history, as today.** The room's log is the order changes travel in, plus what the marks need (who, the parts, the words, the corrections). It is not a second history.
- **Joining** adds one step for the room's pot ("Opened: <name>"), marked with whoever made the room's last change. So a link from an AI opens with the AI's step, marked.
- **A change from anyone else** arrives as a step on top, marked, and the pointer moves to it, exactly as when the person makes a new change of their own. Redo is gone at that point, as it is today after a new change.
- **The top bar's undo and redo** move the pointer through this browser's steps as today, whoever made them (C50). The pot that results is sent to the room as a change by this person. Others see it as a step of its own ("Guest · Undo").
- **Undo stops at the step that joined the room.** It never walks back into an earlier pot and pushes that into the room.
- **After a dropped connection,** the changes that were missed arrive as steps in order while the room's log still holds them, otherwise as one step.
- **Undo on one part** (the notice, §6.3) takes back the fields the AI set in that part, to what they were before it set them. **A field the person has changed since stays as the person left it** (C69): Undo takes back the AI's work, never the person's. Parts lean on each other in two places: the height and, since #44, the layer height move the Pattern's range. Undoing only the shape or only the layers re-fits the range with the rule `setHeight` or `setLayerHeight` already uses, then normalises (C45).
- `undo_my_work` does for the AI what *Undo* on every part does for the person.

### 7.8 Two hands on one pot

- A change is sent as the fields it touched, not as the whole pot. The room applies changes in the order they arrive. Two hands on different fields both win; on the same field the last one wins (C51).
- The profile's points count as one field, and so does a drawing. Two edits to the points at the same moment: the last one wins.
- A person's drag is sent while it moves, and becomes one step when the gesture ends, as today.
- **A person's step in the middle of an AI's burst splits the burst** (C70): what the AI did so far becomes a step first, then the person's step, and the AI's later changes start a new one. Every step then differs from the one before by one hand's work, so the marks stay true. The notice still covers the whole burst.
- The room normalises every change with `core/` before passing it on, and the browser normalises again on arrival. Neither trusts the other.

### 7.9 Rooms

- One pot per room. Several browsers may join the same link; other people's steps are marked "Guest" (C52).
- A room lives until 30 days after its last change, then it is deleted (C53). The person's browser keeps its own copy in its history regardless.
- Opening another design in the app leaves the room, after saying so.
- If the connection drops, the app keeps working on the pot. When it comes back, it sends what changed and takes what it missed.

### 7.10 The picture

- **`pot`:** the room asks a browser that has the pot open for a picture; the app answers with the renderer's own thumbnail (white beads, 3/4 view, on a plain ground), a few hundred px. No browser in the room, or no answer in a few seconds: the side view comes back instead, and the answer says which it is.
- **`side`:** drawn by new pure code in `core/` from the profile, the footprint's width and depth, and the Pattern's rows. It is what an AI needs to compare an outline with a photo.
- The person's photo never reaches Vasecreator. It stays in their AI chat.

### 7.11 Discovery (D93)

Built in this work, switched on in one step at the swap (slice 4, C99–C108):

- a listing in the official MCP registry (and the chat apps' own directories where they have one): `registryEntry()` is its `server.json`, name `com.vasecreator/vasecreator`, proved by a file at `/.well-known/mcp-registry-auth` (C103);
- a small card that names the AI address. The spec first put it under `/.well-known/`; the standard (SEP-2127, the server card, read 2026-11-29) now puts the card beside the address, at `/mcp/server-card`, served by the Worker, and has the site point at it from `/.well-known/ai-catalog.json` (C102). Both are built;
- `/llms.txt`: a plain-text guide for AIs that read the site, pointing at the schema, the guide and the address. It lists the tools from the server's own list;
- a short page for people, "Vasecreator with an AI" at `/with-an-ai/`, which the Co-design card's *Set up* links to as *More help* once discovery is on (C104), and a privacy page and a terms page, which both chat apps' directories ask for (C105);
- the link hint: an AI that is handed a co-design link and fetches the page without running it reads a `<noscript>` sentence and two `<link>` tags naming `/llms.txt` and the catalog (C106). No standard tells an AI that a page has an AI address; saying so in the page is the route that works.

The site serves every file in the repository, so none of these files is kept in it, not even aside: they are built from code (`v2/core/discovery.js`, `v2/core/discovery-pages.js`) and written out by `npm run discovery` only once the switch `DISCOVERY_ON` is on (C99, C100). A test fails if any of them exists while the switch is off, and fails unless all of them exist, fresh, once it is on. Until the swap: none of these files is published and v2 keeps `noindex`. While the work is on its branch, the AI address runs on a preview address only. Once the owner releases the branch to `main`, the Co-design button and the real address are live at `/v2/`, unlisted like the rest of v2 (C54).

**The swap moves `v2/` to the root.** Links handed out before it (`/v2/#design=…`, `/v2/#with=…`) must keep working after it: `/v2/` then forwards to the root and the part after the `#` comes along. The swap branch has to carry this, and the server's import of `core/` and the schema's address have to move with it. The AI's address becomes `https://vasecreator.com/mcp`, and the Worker answers under the root and `/v2` at once (`BASE_PATH` `,/v2`), so chats and links from before the swap keep working (C101). The steps are in [`v2-discovery-checklist.md`](v2-discovery-checklist.md).

### 7.12 Limits and safety

- No login. A room's link is its key. Requests are limited per sender and per room; a room holds one design, its drawings and at most 200 log entries.
- Text an AI sends (its name, its summary) is shown as plain text, cut to a line. Names and descriptions a person typed go to the AI marked as the person's text, not as instructions.
- If the free plan's daily allowance runs out, co-design pauses until the next day. The app says so; designing goes on.
- **The server and the site come from the same commit** (C71). The server deploys from the same branch as the site, by Cloudflare's own Git deploy. The room and the browser also tell each other their protocol and design versions; when they differ, the app asks for a reload instead of guessing.

### 7.13 Since the review of 2026-11-30 (D102, D104, D109–D111)

Decided with the owner on 2026-11-30 (GitHub issues #8, #9, #11, #13, #20); the decisions are in the design's §3.

- **The guide's version.** 2 until the review; 3 on 2026-12-01; **4** on 2026-12-02. Version 3 added `drawings` (how an AI writes a drawing of its own, with a worked example, D109), `limits` (the least and the most of every field that has one, read from the code, D110) and `limitNotes`, and said that a new pot has no base (D104). Version 4 goes with four changes: a drawing may be written as `rows`, a list of strings, top row first (D109); a drawing that is dropped says why in its correction ("only + 0 - are cells", "at most 64 cells a side"); every answer with a pot carries `numbers` (D110); and the Pattern's range is in wall layers, `pattern.fromLayer` and `pattern.toLayer` (D111).
- **`notes` in an answer** (D102). The Pattern's bead support was a note, not a warning: "Pattern bridges at …", under `notes`, beside `warnings`. A note is to know, not to fix. Since D115 (2026-12-04, guide version 7) bead support is a warning, and only where a run of beads hangs free for more than three bead widths along the path.
- **`numbers` in an answer** (D110). Every answer with a pot carries what its limits come to for its bead and layer height (how far it may lean in mm and degrees, the deepest Pattern, the spacing range, the smallest radius), its layers (base and wall), and its grid: points round × layers at one bead apart, with the size of one cell in mm. With a Pattern, `numbers.pattern` gives the Pattern's own grid, its range in layers and in mm, the tile's size, and how many times it goes round and up.
- **D90 is revised in part.** The AI no longer learns a limit only by breaking it. The published schema still names no limits, and the app still corrects a value outside one and says so; it never refuses it.
- **Not checked yet** (GitHub issue #27): the Worker's answers against `wrangler dev` or the live Worker (they are tested in code, `test/server-*.test.js`), and an AI drawing a Pattern from the guide alone.

## 8. Where it touches the code

- **`core/`**
  - `design.js`: the correction report from `normaliseDesign`; a function that names the parts two designs differ in.
  - New: the schema's source and its generator; the words for a change ("Height 170 → 200"); the side view; applying a partial design.
- **`store/`**
  - `store.js`: `by`, parts and corrections on a step; one burst from outside as one step; a mode in which changes go to and come from a room.
  - New: the room's client (one WebSocket).
- **`ui/`**
  - `topbar.js`: the Co-design button. New: the Co-design card, the working note, the undo notice.
  - `history.js`: the marks and the hover words.
  - `designs.js`: *Copy link*.
- **`main.js`:** reading `#design=` and `#with=` on load; answering a picture request with `renderer.thumbnail`; sending the whole pot to the preview in Shape while the AI is at work (C73).
- **New `server/`:** the Worker (the AI address), the room object, the tools, the PNG writer. It imports `../core/`.
- **Site root:** `llms.txt`, `/.well-known/ai-catalog.json`, the "with an AI" page, privacy and terms, held back until the swap: built from `core/discovery.js` and `core/discovery-pages.js` by `tools/build-discovery.mjs`.
- **`library/design.schema.json`**, generated.
- **Docs:** ARCHITECTURE.md (a new "Co-design" section; Store; the folder layout), the design's §3 (D88–D100) and §17 (C45–C73).
- **Tests:** the correction report; the parts and the words of a change; the schema against the code; links round-tripping; the room's ordering and merging as pure functions under `node --test`; scripted journeys in headless Chrome for the card, the notice and the marks, desktop and phone.

## 9. Left to the builder

- The exact names and argument shapes of the tools, and whether the protocol is hand-written or uses the official MCP library on the server. Check the current MCP specification first; it has changed during 2026. Whatever is chosen must be tried against at least Claude and ChatGPT, and the MCP inspector.
- How a design is packed into a design link.
- The room's storage layout, the log's shape, reconnecting, the per-sender limits.
- How the side view is drawn and turned into a PNG without a canvas.
- The wording of every correction reason and of the question script: draft them, and bring them to the owner to read before slice 2 is called done.
- The look of the marks, the note and the notice within the app's tokens. The colour for "AI" in the mockups (a violet) is a placeholder.
- How long the notice stays, and the quiet time that ends a burst.
- How an AI is recognised from one call to the next, and which link slice 2 hands back before slice 3 exists (the design link).

**Answered by slice 2's plan (C74–C83):**

- The protocol is hand-written and speaks both the 2026-07-28 and the 2025 revisions (C74).
- The link the AI hands back is the design link (§7.2), since the browser's room client comes in slice 3.
- An AI is known by its chat app's name, one hand per name per room (C77).

**Answered by slice 3's plan (C84–C98):**

- The look of the marks, the note and the notice is in `styles/codesign.css`; the colour for "AI" is one token, `--ai` (C96), for the owner to judge on the preview.
- The notice stays 20 seconds, not counting while the pointer or the focus is in it; the quiet time that ends a burst stays 10 seconds (C91).
- The link the AI hands back is now the co-design link; the design link is handed over only when the rooms cannot be reached (C90).
- Reconnecting, the limits and the picture: C93, C94, C95.
- The wording of the card, the note and the notice (`ui/codesign-words.js`) is a draft, waiting for the owner's read.

## 10. Build order

Each slice ends with the app working and the tests green. Work happens on a branch; nothing reaches `main` until the owner says so.

| Slice | What | The owner can see |
| --- | --- | --- |
| 0 | **Check the ground.** A throwaway Worker with a room on the owner's Cloudflare free plan: does it hold a WebSocket, and does the heaviest design fit the CPU allowance? | A yes or a no. On a no, stop and come back to the owner; never move to a paid plan silently. |
| 1 | **The foundation, in the app alone.** The correction report, who and which part on every step, the words for a change, the schema and its test, design links. | *Copy link* works; a link opens a pot; the schema file exists. No AI yet, and no visible change otherwise. |
| 2 | **The AI's address.** The server, rooms, the tools, the guide and question script, the side view. | An AI on the preview address makes a pot from words and from a photo, and hands back a link that opens it. |
| 3 | **Live co-design.** The browser joins a room; the Co-design button and card, the working note, the undo notice, the history marks, the real picture. | The owner and an AI shape one pot together, desktop and phone. |
| 4 | **Discovery, held back.** The registry entry, the card file, `llms.txt`, the page for people, and a release checklist that switches them on at the swap. Built: also the privacy and terms pages, the link hint, the Worker under two bases, a pot started from the app under the limit on new pots (C107), and slice 3's deferred findings. | The checklist, the three pages as pictures, and the text of `llms.txt`. Nothing public. |

**How a slice with an AI in it is called done (C72).** The builder tries it with the MCP inspector and with Claude Code, which can both reach the preview address. The owner then tries it in the chat apps they use (the Claude app, ChatGPT), with three scripts written for them: a pot from words, a pot from a photo, and one pot shaped together live. Adding an address to a chat app happens in the owner's own account and may need a paid tier of that app; that is the app's rule, not Vasecreator's.

Steps only the owner can do: the Cloudflare set-up for the Worker (slice 0, walked through step by step), trying it in their own chat apps, and at release the registry and directory listings under their own name.

## 11. My calls (please check)

| # | Call | Why |
| --- | --- | --- |
| C45 | **The undo notice has one *Undo* per part** (shape and pattern apart), and undoing the shape alone re-fits the Pattern's range. | The owner asked for shape and pattern apart; I showed this twice and it was not objected to, but it was not explicitly approved either. |
| C46 | **Who and which part are recorded on every step, shown only in a history with an AI step in it.** | Recording is nearly free; showing it only then keeps the app unchanged for people without AI (D91). |
| C47 | **A design link also reads a plain, percent-encoded design.** | An AI with no tools can't compress; this keeps level 0 open to every AI. |
| C48 | **The room id is the only key: long, random, no short codes.** | No accounts (D89); a short code could be guessed. |
| C49 | **An AI's burst is one history step,** ended by `done` or about ten seconds of quiet. | Matching a photo takes many tries; thirty steps would bury the person's own. |
| C50 | **In a room, the top bar's undo steps through everyone's steps,** moves the pointer as today, and stops at the step that joined the room. The room's log is only the order changes travel in. | One pot, so one line of steps. Today's rule (undo skips other tabs' steps) is for tabs that each hold their own pot. Keeping the browser's history as it is means the least change to the store. |
| C51 | **Changes merge per field; the last one wins on the same field; points and a drawing are one field each.** | Enough for a few dozen fields and two or three hands; no merge library. |
| C52 | **Several people may open one link; others show as "Guest".** | It comes free with a room, and "people can co-design through their browser" asked for it. No names, since there are no accounts. |
| C53 | **A room is deleted 30 days after its last change.** | Long enough to click a link from last week's chat; short enough that nothing piles up. |
| C54 | **A preview address while on the branch; the real address, unlisted, once the owner releases the branch to `main`; discovery at the swap.** | It has to be tried with real AIs before release, without being public (D93). v2 itself already lives at `/v2/` unlisted in the same way. The owner confirmed the three stages (D100). |
| C55 | **The picture: the browser's own when one is in the room, else a side view from the rule code.** No server 3D, no reliance on the AI taking screenshots. | The owner asked which; most AIs have no browser, and server 3D costs money. The owner did not object. |
| C56 | **No G-code through the AI.** The AI sees the design warnings, not the Print step. | The printer profile is a draft that hasn't been on a printer, and the printer's settings live in the person's browser, not in the design. |
| C57 | **Uploaded Morph images don't travel through a room in this build.** The Co-design card says so when the pot uses one; the AI's side shows that Morph plain, with the existing "missing" warning. | Pixels are large next to a design, and the case is rare. Worth doing later. |
| C58 | **The protocol is MCP only,** with no second web API beside it. | The design link covers AIs without tools; a third way in is one more thing to keep equal. |
| C59 | **The schema is generated from the code, and a test fails when it is stale.** | The only way it stays true. |
| C60 | **The schema leaves out limits; a correction names the limit it hit.** **Revisited by D110:** the guide lists the limits and every answer the pot's numbers; the schema still leaves them out. | D90 as I read it: the numbers stay out of the published file, but the AI still learns a bound when it runs into one. |
| C61 | **The AI's summary is the step's label; the lines under it are the app's.** | The AI says why, the app says what actually changed. The app's lines can't be wrong. |
| C62 | **`get_design` tells the AI what the person changed since it last looked.** | Otherwise the AI works on a pot it no longer knows, and overwrites the person. |
| C63 | **Part letters S, P, L, B, Pr, after the five steps.** | The journey's own names. |
| C64 | **The server lives in `v2/server/` and imports `../core/` directly.** | One set of rules (anti-goal). |
| C65 | **On a phone, Co-design sits in the logo's menu.** | Where Designs and Save design already went. |
| C66 | **Stopping co-design, or opening another design, leaves the room; the pot stays in the browser.** | Nothing is lost by leaving. |
| C67 | **The design version stays 6; the protocol starts at version 1.** The design is version 7 since D111 (2026-12-02). | Nothing in the design file changes. |
| C68 | **This doc lives in `docs/design/` with the others,** not in `docs/superpowers/specs/`. | The project's own convention. |
| C69 | **Undo of the AI's work takes back the fields the AI set; a field the person changed since stays.** | "Put back what was before the burst" would also wipe what the person did meanwhile. |
| C70 | **A person's step in the middle of an AI's burst splits the burst into two steps.** | Steps are whole-pot snapshots compared with the one before; without the split the marks would credit the wrong hand. |
| C71 | **The server deploys from the same commit as the site, and versions are checked on joining.** | One set of rules also means one version of them. |
| C72 | **Done means: the builder's check with the inspector and Claude Code, then the owner's own try in their chat apps.** | Only the owner's accounts can add an address to those apps. |
| C73 | **While the AI is at work, the pot is drawn whole on every step;** Shape goes back to plain when the notice closes. Not "follow the AI to its step", and not "stay plain and point". | Live co-design means seeing the change happen, without the controls moving under the person's hands. I put this to the owner as my pick of three; the answer was "i confirm", which I take as agreement. |
| C74 | **MCP is hand-written and speaks both eras:** `2026-07-28` (stateless, no `initialize`) and `2025-11-25` / `2025-06-18` / `2025-03-26` (with `initialize`). | The 2026-07-28 revision removed the handshake and sessions, which makes a stateless server small: about six methods. Chat apps in use today still send `initialize`. No new dependency. |
| C75 | **The preview Worker also serves the app** from `v2/`, at the root of its own workers.dev address. | A design link must open an app that has slice 1 in it, and slice 1 is not on `main` and not pushed. One address, one commit (C71). The app already runs at a root (the swap branch proves it). |
| C76 | **The preview is deployed with `wrangler deploy` from this machine, not Git deploy.** Git deploy (Workers Builds) comes with the release to `main`, in slice 3's plan. | The branch is not pushed, so there is nothing for a Git deploy to build. C71 still holds: one commit is both the app and the server. |
| C77 | **An AI is known by its chat app's name** (MCP `clientInfo.name`), one "hand" per name per room. It may give itself a display name (`your_name`). For 2025 clients the name rides in the session id the server hands out. | Stateless MCP has no session to remember a caller by. Two chats from the same app in one room count as one hand. That is rare, and it costs only the "since you last looked" list. |
| C78 | **`change_design` also takes a `size` (height, width, depth in mm)** and applies it with the app's own Height, Width and Depth rules. | "How tall and how wide?" is the first question. A smooth curve bulges past its points, so an AI cannot hit a width by setting radii. Built: the answer also carries `controls` (the controls' numbers) beside the outer `size`, and the size keys are snake_case only. |
| C79 | **A new Pattern or Morph from an AI starts exactly as the app starts one** (`newPattern`, and a new core `newMorph`). A height on its own scales the points and the Pattern's range as the Height control does. | An AI should never make a pot the app would not (anti-goal). The same partial design gives the same pot as the person's own controls. |
| C80 | **Corrections are reported only for what the AI asked.** | Otherwise a height change reports every point it moved, which the AI never asked for. |
| C81 | **The start of a room cannot be undone by `undo_my_work`.** Repeated calls walk back through the AI's earlier bursts, one at a time. | Spec §7.7: undo stops at the step that joined the room. |
| C82 | **Limits:** 256 KiB per request; 30 changes a minute per room; 60 requests a minute per sender (Cloudflare's rate-limit binding, keyed by the connection's address, never stored or logged); 200 steps per room, the last 20 with what undo needs. | Spec §7.12, with numbers. All of it stays inside the free daily allowance: 100 000 requests and 100 000 rows written. Built: the free plan accepted the per-sender rate limit (60 per 60 s). The app's static files get `noindex` from `v2/_headers`, not through the Worker. |
| C83 | **The side view is the real toolpath seen from the front:** the front half's beads as dots on the silhouette, plus a small top view of the widest layer. The `pattern` picture is the drawing's cells. | It is the rule code's own output (C55), so a Pattern, a Morph and a twist all show, and it is honest about what prints. |
| C84 | **The site stays on Cloudflare Pages; the Worker gets two routes only:** `vasecreator.com/v2/mcp` and `vasecreator.com/v2/room/*` (and the same two on `www.vasecreator.com`, which serves the same site: found at release, the owner chose to add them). It has its own config file without assets and deploys from `main` with Workers Builds. | vasecreator.com is a Pages project that deploys from `main`. Moving the site into the Worker would touch v1's hosting. Taking the routes away again puts everything back as it was. |
| C85 | **The browser talks to the room over one WebSocket** at `room/<room id>` beside the app, in JSON. A change is a list of `{ path, value }`; the room is the order. | §7.8. Slice 0 showed sockets work on the free plan. |
| C86 | **A person's drag is sent at most every 250 ms and stored as it arrives,** through the same burst rule as the AI's changes. | One code path, and nothing is lost when a sleeping room wakes. It costs about four stored rows a second while dragging, well inside 100 000 a day while v2 is unlisted. Revisit at the swap. Built: the alarm is written once per burst, not once per message. |
| C87 | **A browser's hand is a random id per tab** (`b:` + 22 characters, kept in `sessionStorage`). The room knows every browser only as "a person"; each browser shows the other browsers' steps as Guest. | Nothing about a person is stored (anti-goal), and a reload stays the same hand. |
| C88 | **A tab remembers its room over a reload** (`sessionStorage`), and the link leaves the address bar once opened. A new visit is not live until the link is opened again. | A reload must not drop co-design; a pot must not go back to the server on its own next week. |
| C89 | **The pot goes to the server when the person presses *Start co-design* in the card,** not when the card opens. The card's first state holds the explanation and that button. | The card says the pot is kept on the server; the person should read that before it happens. One press more than the mockup in §6.1. |
| C90 | **The tools' `link` is now the co-design link** (`#with=`). The design link is handed over only when the rooms cannot be reached. | §7.3 and §6.5: the link from an AI opens the pot live. |
| C91 | **The undo notice stays 20 seconds,** not counting while the pointer or the focus is in it. The quiet time that ends a burst stays 10 seconds. | §9 left both to the builder. |
| C92 | **Undo on a part is an op by step id.** The step it adds reads `Undo: Shape`; a burst counts as undone once every part of it is. | §7.7, C45, C69. Built: when the shape alone goes back, the step also lists Pattern, because the Pattern's range was re-fitted. |
| C93 | **After a dropped connection, a missed step arrives as a step of its own while it is among the room's newest 20;** older ones arrive together as one step. | §7.7 ("while the room's log still holds them"). A room keeps designs for 20 steps (C82). Built: a field both sides changed while the line was down ends as the room has it; different fields both stay. |
| C94 | **Limits.** Per sender: 600 requests a minute (a flood net), and 20 new pots a minute. Per room: 60 tool calls a minute and 30 AI changes a minute. Per socket: 240 messages a minute. Per room: 8 sockets. | The slice 2 limit of 60 a minute per sender is shared by everyone in one chat app (C82's open point). The room is the better key. Revisit at the swap. |
| C95 | **The `pot` picture is 384 px, white beads on a plain grey ground;** the room waits 3 seconds for a browser, then answers with the side view. | §7.10 says a few hundred px and a few seconds. White beads need a ground that is not white. Built: every browser with the pot open is asked and the first answer is taken; a hidden tab does not answer. |
| C96 | **The AI's colour is one new token, `--ai`** (a violet), used for the badge, the note's dot and the notice's title. | §9: the violet was a placeholder. The owner sees it on the preview and can change one line. |
| C97 | **Before `main`, `v2/server/README.md` loses the preview's address, and the preview Worker is deleted at release.** | The repository is public, and the address holds the owner's account name. |
| C98 | **Opening a co-design link shows no undo notice.** The pot is drawn whole until the person's first change. | There is nothing of the person's to take back yet. §6.5 with C73. |
| C99 | **The discovery files are built from code and written out only at the swap.** Until then the repository holds no `llms.txt`, no `/.well-known/`, no page for people. | The site serves every file in the repository, so a file "kept aside" in a folder would be public. |
| C100 | **One switch, `DISCOVERY_ON` in `core/discovery.js`.** Off: a test fails if anything is listed or linked. On: the same test fails unless everything is in place and fresh. | "Switched on in one step" (D93), and the step cannot be done by halves. |
| C101 | **At the swap the AI address becomes `https://vasecreator.com/mcp`,** and `/v2/mcp` and `/v2/room/*` keep answering. The listings name only the new one. | The app looks for its address beside its own page, so at the root it asks for `/mcp`. An address in a registry stays for good and should not carry "v2". The owner confirmed it on 2026-11-29. |
| C102 | **The card is served by the Worker at `/mcp/server-card`; the site gets `/.well-known/ai-catalog.json` pointing at it.** | Where the standard now puts them (SEP-2127, read 2026-11-29). |
| C103 | **The registry name is `com.vasecreator/vasecreator`,** proved by the file at `/.well-known/mcp-registry-auth`. The listing's version is `1.0.0`, raised by hand when the listing changes. | The domain is the owner's; a file needs no DNS change. The private key never enters the repository. |
| C104 | **The page for people is `/with-an-ai/`,** and the card's *Set up* gains a link *More help* to it, shown only when the switch is on. | Spec §7.11. The set-up steps in the card stay as they are; the card and the page share their set-up lines (`core/discovery-words.js`). |
| C105 | **A privacy page and a terms page are drafted, `/privacy/` and `/terms/`.** | Both directories ask for them. The owner asked for both on 2026-11-29; the wording is the owner's to read before anything is listed. |
| C106 | **The link hint is a `<noscript>` sentence and two `<link>` tags in the app's page,** put in by the switch. | An AI that fetches a co-design link gets the page without running it. A person never sees it: the app needs scripts, and with them on a `<noscript>` is not shown. |
| C107 | **A room started over a socket comes under the 20-a-minute start limit:** the browser asks with `?start=1`, the Worker counts it, the room refuses to start without the Worker's mark. | Slice 3's final review (M4), settled before strangers arrive. |
| C108 | **`/docs/*` gets `noindex`** in the root `_headers`. | The design documents are served by the site and describe co-design; D93 says nothing is indexed before the swap. The checklist takes it off again if the owner wants the docs found. |
| C109 | **Workers Builds deploys the Worker from `main`, since 2026-12-17.** The owner connected the Worker `vasecreator-ai` to the repository in Cloudflare's dashboard: production branch `main`, root directory `server`, no build command, deploy command `npx wrangler deploy -c wrangler.production.jsonc`, watch paths `*`, no builds for other branches. A merge to `main` that changes what the Worker bundles deploys it; a deploy by hand is a fallback, with the owner's yes (`server/README.md`). The preview stays as C76 has it. | What C76 and C84 said would come with the release; until now every deploy went out by hand. C71 holds without a step to forget: the site and the server come from the same commit. |
