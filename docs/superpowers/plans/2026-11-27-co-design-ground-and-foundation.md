# Co-design: ground check and foundation (slices 0 and 1) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Find out whether Cloudflare's free plan can carry co-design (slice 0), and build the parts of co-design that live in the app alone: a field catalogue and published schema, a correction report, who and which part on every history step, and links that open a design (slice 1).

**Architecture:** One catalogue of the design's fields (`core/fields.js`) is the single source for the schema, the corrections, the parts and the words of a change. All of it is pure code in `core/`, so the server of slice 2 imports it unchanged. The store records the new facts on every step; nothing new shows on screen except *Copy link*.

**Tech Stack:** Plain JavaScript ES modules, `node --test`, no build step. `CompressionStream` (browsers, Node 18+, Workers) for links. Wrangler only inside the throwaway spike.

**Spec:** [`docs/design/v2-co-design.md`](../../design/v2-co-design.md) ("spec §…"). Read it and `v2/ARCHITECTURE.md` first.

**Scope:** Spec §10 slices 0 and 1. Slices 2 (the AI's address), 3 (live co-design) and 4 (discovery) get their own plans once Task 0 has answered, because the server's design depends on that answer.

## Global Constraints

- Plain JavaScript ES modules, no build step, no framework, no new dependency in the app. Two-space indent, single quotes, semicolons, `const` by default. Comments explain why, not what.
- `core/` is pure: no DOM, no three.js, no fetch, and none of `Math.sin`, `cos`, `tan`, `asin`, `acos`, `atan`, `atan2`, `exp`, `log*`, `pow`, `cbrt`, `hypot`, `random` or `**` (`test/math.test.js` enforces it for every file in `core/`).
- v2 never changes a v1 file. Everything lives in `v2/`; paths in tasks are relative to it unless they start with `docs/` or `spike/`.
- The design version stays 6. No field is added to a design.
- "No visible change otherwise" (spec §10): slice 1 adds *Copy link* and link opening, nothing else on screen.
- Wording in the app: "link", "design". Never "MCP", "server", "JSON", "room" or "session" in the design view.
- A contract change updates `ARCHITECTURE.md` in the same commit.
- Work on branch `t3/co-design`. Nothing is pushed, merged into `main`, published or listed (D93, D100).
- Commit messages are plain sentences. No `Co-Authored-By` line and no AI attribution of any kind.
- Tests: `cd v2 && npm test` runs everything; every task ends with it green.

## Review Focus

1. **A link an AI wrote by hand or a chat app mangled:** raw or percent-encoded JSON, with a trailing `.`, `)` or `,`, or surrounding whitespace. It should open, or say plainly that it could not be read. Test in Task 6.
2. **A huge or hostile link:** megabytes of fragment, or a small packed link that inflates to megabytes. It must be refused quickly, never freeze the app. Test in Task 6.
3. **A link that is not a design, or comes from a newer version:** `{"hello":1}`, `version: 99`. The last design stays open and the person is told. Test in Task 7.
4. **A link opened over work in progress, then a reload:** the work must be one undo away, and the reload must not open the link again over later work. Tests in Task 7.
5. **History stored before this build, or by a tab still running it:** steps without `by`, or with a `by` this build does not know. They read as made by a person and nothing throws. Test in Task 5.

---

### Task 0: Ground check (throwaway, needs the owner)

Answers spec §10 slice 0. Nothing from this task is merged; only the numbers go into the spec.

**What is already measured** (Node 24, the owner's machine, `computePreview`, second run):

| Design | Time | Points |
| --- | --- | --- |
| The eight presets with the Knit starter | 1–5 ms | 3 000–5 000 |
| Tall and patterned: 600 mm, 280 mm wide, Knit by points at 1600, Soften 1, 0–600 mm | 81 ms | 190 978 |
| Extreme: 1 000 mm, bead 0.5, layers 0.2 | 398 ms | 1 893 053 |

The free plan names 10 ms of CPU per Worker request. So the question is no longer "does it fit" but **"what is the allowance inside a room object on the free plan, and what happens above it"**.

**Files:**
- Create on branch `t3/co-design-spike` (cut from `t3/co-design`, never merged): `spike/co-design-ground/` with `package.json` (wrangler as a dev dependency), the wrangler config, `src/worker.js`, `measure-local.mjs`, `probe.mjs`, `README.md`.
- Modify on `t3/co-design`: `docs/design/v2-co-design.md` §4 (the measured lines).

**Interfaces:**
- Produces: a filled-in results table and a yes or no in spec §4. Later plans read it.

- [ ] **Step 1: `measure-local.mjs`** prints the table above from the repo's own `v2/core/engine.js` (the three cases exactly as described; the tall case's knots are `(0, 90) (300, 140) (600, 80)`). Run: `node spike/co-design-ground/measure-local.mjs`. Expected: three rows within a factor of two of the table.

- [ ] **Step 2: The Worker.** One Durable Object class `Room`, SQLite-backed so the free plan accepts it, using the WebSocket hibernation API. Check Cloudflare's current docs for the config format before writing it. Routes:
  - `GET /room/<id>/ws`: joins the room; every text message is stored as `last`, counted in storage, and sent to every socket in the room as `{ count, text }`.
  - `GET /room/<id>/check?case=preset|tall|extreme`: runs `computePreview` on that case inside the room object and answers `{ case, pointCount }`. It imports `../../../v2/core/engine.js` and the two library JSON files directly.

- [ ] **Step 3: Owner logs in and deploys.** The owner runs `npx wrangler login` in `spike/co-design-ground/` (a browser opens; this is their account), then `npx wrangler deploy`. Write these two commands and what each screen asks into `README.md` first. Expected: a `…workers.dev` address.

- [ ] **Step 4: `probe.mjs <address>`** (Node's global `WebSocket` and `fetch`):
  - two sockets in one room; each sends once; both must receive both messages;
  - stay silent 90 s, send again: the message arrives and `count` continued (the room slept and kept its sockets and storage);
  - `check?case=preset` × 20, `tall` × 20, `extreme` × 5: record how many answered and the status of the ones that did not.
  Run `npx wrangler tail --format json` alongside and record the CPU time it reports per request.

- [ ] **Step 5: Record and remove.** Write the results under spec §4 "Measured" on `t3/co-design`: sockets yes or no, sleep yes or no, and per case the success count and CPU time. Then `npx wrangler delete`. Commit the spec change: `Co-design ground check: results`.

- [ ] **Step 6: Decide or stop.** Pass means: sockets and sleep work, and `preset` answers 20 of 20. If `tall` or `extreme` fail, do not pick a way round it: bring the owner the numbers and these options: the server skips the check on heavy pots and says so; the server checks a coarser copy; a paid plan. A fail on sockets or `preset` stops the server work entirely until the owner decides. Slice 1 (Tasks 1–7) does not wait for any of this.

---

### Task 1: The field catalogue

**Files:**
- Create: `core/fields.js`, `test/fields.test.js`
- Modify: `ARCHITECTURE.md` (folder layout; a new section "Co-design: the foundation")

**Interfaces:**
- Consumes: `LIMITS`, `INTERPS`, `FOOTPRINTS`, `SEAM_POSITIONS`, `INNER_WALLS` (`core/design.js`); `FADE_SHAPES`, `DENSITY_FACES`, `PATTERN_SITS` (`core/layer-pattern.js`); `BASE_PATTERNS` (`core/base-infill.js`).
- Produces:

```js
/** @typedef {'shape' | 'pattern' | 'layers' | 'base' | 'print'} Part */
/** @typedef {{ path: string, label: string, about: string, part: Part | null,
 *   type: 'number' | 'integer' | 'option' | 'boolean' | 'text' | 'points' | 'assets',
 *   unit?: 'mm' | '°' | '', options?: readonly string[], optionLabels?: Record<string, string>,
 *   limit?: string, nullable?: string, ask?: string }} Field */
export const PARTS;          // ['shape', 'pattern', 'layers', 'base', 'print']
export const PART_NAMES;     // { shape: 'Shape', pattern: 'Pattern', layers: 'Layers & seam', base: 'Base', print: 'Print' }
export const PART_LETTERS;   // { shape: 'S', pattern: 'P', layers: 'L', base: 'B', print: 'Pr' }
export const FIELDS;         // readonly Field[], in the journey's order
export function fieldAt(path): Field | null   // exact path, else the 'points' or 'assets' field it lies in
export function partOf(path): Part | null
export function leafPaths(value, prefix = ''): string[]
```

The catalogue. `label` is the app's own word for the control (they match the history labels the controls already write). `nullable` names the parent that may be `null` (`form.morph`, `pattern`). `about` is one plain sentence per field, written from ARCHITECTURE.md "The design document" and the control's own info text.

| Path | Label | Type, unit | Part | `limit` | `ask` |
| --- | --- | --- | --- | --- | --- |
| `schema`, `version`, `units` | (none) | text | null | | |
| `meta.name`, `meta.description` | Name, Description | text | null | | |
| `form.height` | Height | number mm | shape | `height` | `size` |
| `form.profile.interp` | Curve | option `INTERPS` | shape | | `outline` |
| `form.profile.tension` | Tension | number | shape | `tension` | |
| `form.profile.cornerMm` | Corner radius | number mm | shape | `cornerMm` | |
| `form.profile.knots` | Points | points | shape | | `outline` |
| `form.plan.footprint` | Footprint | option `FOOTPRINTS` | shape | | `footprint` |
| `form.plan.depthRatio` | Depth | number | shape | `depthRatio` | `size` |
| `form.plan.cornerRounding` | Corner rounding | number | shape | `cornerRounding` | `footprint` |
| `form.twist.degrees` | Twist | number ° | shape | `twist` | `twist` |
| `form.morph.map` | Morph | text | shape | | |
| `form.morph.softnessMm`, `.strengthMm` | Softness, Strength | number mm | shape | `morphSoftnessMm`, `morphStrengthMm` | |
| `form.morph.repeats` | Repeats | integer | shape | `morphRepeats` | |
| `form.morph.blend` | Blend | number | shape | `morphBlend` | |
| `form.morph.facets.rows`, `.seed` | Rows, Shuffle | integer | shape | `facetRows`, `facetSeed` | |
| `form.morph.facets.stagger` | Stagger | boolean | shape | | |
| `form.morph.facets.irregularity` | Irregularity | number | shape | `facetIrregularity` | |
| `form.morph.facets.rimMm` | Rim | number mm | shape | `facetRimMm` | |
| `pattern.drawing` | Pattern | text | pattern | | `pattern` |
| `pattern.depthMm` | Depth | number mm | pattern | `patternDepthMm` | `pattern` |
| `pattern.density.by` | Density by | option `DENSITY_FACES` | pattern | | |
| `pattern.density.spacingMm` | Density | number mm | pattern | `spacingMm` | |
| `pattern.density.points` | Density | integer | pattern | `points` | |
| `pattern.fromMm`, `pattern.toMm` | From, To | number mm | pattern | `fromMm`, `toMm` | `patternRange` |
| `pattern.fade.shape` | Fade | option `FADE_SHAPES` | pattern | | |
| `pattern.fade.amount` | Fade amount | number | pattern | `amount` | |
| `pattern.softenCells` | Soften | number | pattern | `softenCells` | |
| `pattern.slant.cells`, `.toCells` | Slant, Slant to | number | pattern | `slantCells` | |
| `pattern.slant.perFacet` | Slant per facet | boolean | pattern | | |
| `pattern.sits` | Pattern sits | option `PATTERN_SITS` | pattern | | |
| `layers.beadWidthMm` | Bead width | number mm | layers | `beadWidthMm` | |
| `layers.layerHeightMm` | Layer height | number mm | layers | `layerHeightMm` | |
| `layers.seam.rampPoints` | Seam ramp | integer | layers | `rampPoints` | |
| `layers.seam.position` | Seam position | option `SEAM_POSITIONS` | layers | | `seam` |
| `layers.seam.angleDeg` | Seam angle | number ° | layers | `angleDeg` | `seam` |
| `rules.overhangLimitDeg` | Overhang limit | number ° | shape | `overhangLimitDeg` | |
| `rules.supportRatio` | Bead support | number | pattern | `supportRatio` | |
| `rules.curveRatio` | Tightest curve | number | pattern | `curveRatio` | |
| `base.layers` | Base layers | integer | base | `baseLayers` | `base` |
| `base.pattern` | Infill | option `BASE_PATTERNS` | base | | |
| `base.spacingRatio` | Infill spacing | number | base | `spacingRatio` | |
| `base.outline` | Outline | boolean | base | | |
| `base.hole.diameter` | Hole | number mm | base | `holeDiameter` | `base` |
| `finish.walls` | Walls | integer | print | | |
| `finish.wallSpacingMm` | Wall spacing | number mm | print | `wallSpacingMm` | |
| `finish.innerWall` | Inner wall | option `INNER_WALLS` | print | | |
| `assets` | Drawings and images | assets | null | | |

`optionLabels` hold the words the app's own controls show (`form.profile.interp`: `{ catmullRomCentripetal: 'Smooth', monotone: 'Gentle', linear: 'Angular' }`; take the others from the `segmented` and `select` options in `ui/sections/*.js`).

`leafPaths` walks objects by key and stops at arrays and at each entry of `assets` (`form.profile.knots` is one leaf; `assets.user:abc` is one leaf). `partOf`: the field's part; `assets.user:…` is `pattern`, `assets.img:…` is `shape`; a path the catalogue does not know falls back on its first key (`form` shape, `pattern` pattern, `layers` layers, `base` base, `finish` print, anything else `null`).

- [ ] **Step 1: Write the failing tests** in `test/fields.test.js`:

```js
const full = () => {
  const d = normaliseDesign(presets[0]);
  d.pattern = newPattern(d, 'lib:knit@1');
  d.form.morph = { map: FACETS_MAP };
  return normaliseDesign(d);
};

test('every leaf of a full design is in the catalogue, and nothing else is', () => {
  const paths = new Set(leafPaths(full()).filter((p) => !p.startsWith('meta.')));
  for (const p of paths) assert.equal(fieldAt(p)?.path, p, p);
  for (const f of FIELDS) if (f.part) assert.ok(paths.has(f.path), f.path);
});
test('limits and option lists are the core\'s own', () => {
  for (const f of FIELDS) if (f.limit) assert.ok(LIMITS[f.limit], f.path);
  assert.equal(fieldAt('form.profile.interp').options, INTERPS);
  assert.equal(fieldAt('layers.seam.position').options, SEAM_POSITIONS);
  for (const f of FIELDS) if (f.type === 'option') assert.deepEqual(Object.keys(f.optionLabels), [...f.options], f.path);
});
test('parts', () => {
  assert.equal(partOf('form.profile.knots'), 'shape');
  assert.equal(partOf('rules.supportRatio'), 'pattern');
  assert.equal(partOf('finish.walls'), 'print');
  assert.equal(partOf('assets.user:abc'), 'pattern');
  assert.equal(partOf('assets.img:0123456789abcdef'), 'shape');
  assert.equal(partOf('meta.name'), null);
  assert.equal(partOf('form.colour'), 'shape');
  assert.equal(partOf('nonsense'), null);
});
test('leafPaths stops at points and at each asset', () => {
  assert.deepEqual(leafPaths({ form: { height: 1, profile: { knots: [{ z: 0, r: 1 }] } }, assets: { 'user:a': { kind: 'recipe' } } }),
    ['form.height', 'form.profile.knots', 'assets.user:a']);
});
```

- [ ] **Step 2: Run** `cd v2 && node --test test/fields.test.js`. Expected: FAIL, `core/fields.js` not found.
- [ ] **Step 3: Implement `core/fields.js`** from the table and the Interfaces block.
- [ ] **Step 4: Run** `cd v2 && npm test`. Expected: all pass.
- [ ] **Step 5: ARCHITECTURE.md:** add `fields.js` to the folder layout and open the section "Co-design: the foundation" with this module's exports. Commit: `Field catalogue: every field of a design with its name, part and unit`.

---

### Task 2: The published schema and the questions

**Files:**
- Create: `core/questions.js`, `core/schema.js`, `tools/build-schema.mjs`, `library/design.schema.json` (generated), `test/schema.test.js`
- Modify: `package.json` (script `"schema": "node tools/build-schema.mjs"`), `ARCHITECTURE.md`

**Interfaces:**
- Consumes: `FIELDS`, `PARTS`, `PART_NAMES`, `leafPaths` (Task 1); `DESIGN_SCHEMA`, `DESIGN_VERSION`.
- Produces:

```js
// core/questions.js
export const QUESTIONS;    // readonly { id: string, part: Part, text: string }[]
export const HOW_TO_ASK;   // readonly string[]
// core/schema.js
export function buildDesignSchema(): object   // JSON Schema 2020-12
export function schemaText(): string          // JSON.stringify(buildDesignSchema(), null, 2) + '\n'
```

`QUESTIONS` and `HOW_TO_ASK`, exactly (a draft: the owner reads the wording before slice 2 is done, spec §9):

```js
export const QUESTIONS = Object.freeze([
  { id: 'size', part: 'shape', text: 'How tall and how wide should it be?' },
  { id: 'outline', part: 'shape', text: 'What outline: straight, a belly, a neck, a bowl? A picture works too.' },
  { id: 'footprint', part: 'shape', text: 'Round or square from above?' },
  { id: 'twist', part: 'shape', text: 'Straight up, or twisted?' },
  { id: 'pattern', part: 'pattern', text: 'A smooth wall, or a pattern? Which one, and how strong?' },
  { id: 'patternRange', part: 'pattern', text: 'The pattern all the way up, or only on part of the height?' },
  { id: 'seam', part: 'layers', text: 'Where may the seam show: hidden as well as it goes, or at one side?' },
  { id: 'base', part: 'base', text: 'A closed base, or a hole in it?' },
]);
export const HOW_TO_ASK = Object.freeze([
  'Ask in the order of the parts: Shape, Pattern, Layers & seam, Base.',
  'Ask two or three questions at a time.',
  'Skip what the person or their picture already answered.',
  'Fill everything else with the standards (the Classic vase preset) and say that you did.',
]);
```

The schema: `$schema` 2020-12, `$id: 'urn:vasecreator:design:6'` (it must not move at the swap), `title`, `type: 'object'`, `required: ['schema']`. Each field becomes a property at its path with `title` (label), `description` (about), `type`, `enum` (options), and `x-unit`, `x-part`, `x-ask`, `x-option-labels` where set. `form.morph` and `pattern` are `type: ['object', 'null']`. `form.profile.knots` is an array of `{ z, r, corner?, sharp? }`. `assets` and `meta` stay open; every other object has `additionalProperties: false`. The top level carries `x-parts` (ids with names), `x-questions` and `x-how-to-ask`. **No `minimum`, `maximum`, `exclusiveMinimum`, `exclusiveMaximum`, `minItems`, `maxItems` or `multipleOf` anywhere** (D90).

`tools/build-schema.mjs` writes `library/design.schema.json`; with `--check` it writes nothing and exits 1 when the file is stale.

- [ ] **Step 1: Write the failing tests** in `test/schema.test.js`:

```js
test('the published file is what the code generates', () => {
  assert.equal(readFileSync(new URL('../library/design.schema.json', import.meta.url), 'utf8').replace(/\r\n/g, '\n'), schemaText());
});
test('the schema names no limits (D90)', () => {
  const banned = /"(minimum|maximum|exclusiveMinimum|exclusiveMaximum|minItems|maxItems|multipleOf)"/;
  assert.equal(banned.test(schemaText()), false);
});
test('every leaf of every preset has a property', () => {
  const at = (schema, path) => path.split('.').reduce((s, k) => s?.properties?.[k], schema);
  const schema = buildDesignSchema();
  for (const p of presets) for (const path of leafPaths(normaliseDesign(p))) {
    if (!path.startsWith('meta.') && !path.startsWith('assets.')) assert.ok(at(schema, path), path);
  }
});
test('questions and fields point at each other', () => {
  const ids = new Set(QUESTIONS.map((q) => q.id));
  for (const f of FIELDS) if (f.ask) assert.ok(ids.has(f.ask), f.path);
  for (const q of QUESTIONS) assert.ok(FIELDS.some((f) => f.ask === q.id), q.id);
  assert.equal(buildDesignSchema().properties.form.properties.height['x-ask'], 'size');
  assert.deepEqual(buildDesignSchema().properties.form.properties.profile.properties.interp.enum, INTERPS);
});
```

- [ ] **Step 2: Run** `cd v2 && node --test test/schema.test.js`. Expected: FAIL, modules not found.
- [ ] **Step 3: Implement** `core/questions.js`, `core/schema.js`, `tools/build-schema.mjs`; run `npm run schema`.
- [ ] **Step 4: Run** `cd v2 && npm test` and `node tools/build-schema.mjs --check`. Expected: all pass; exit 0.
- [ ] **Step 5: ARCHITECTURE.md** (the two modules, the generated file, "run `npm run schema` after changing a field"). Commit: `Published design schema, generated from the field catalogue, with the questions an AI asks`.

---

### Task 3: The correction report

**Files:**
- Create: `core/corrections.js`, `test/corrections.test.js`
- Modify: `ARCHITECTURE.md`

**Interfaces:**
- Consumes: `normaliseDesign`, `LIMITS`, `MAX_KNOTS` (`core/design.js`); `fieldAt`, `leafPaths` (Task 1); `FACETS_MIN_AROUND`, `FACETS_MAP` (`core/morph.js`).
- Produces:

```js
/** @typedef {{ path: string, asked: unknown, made: unknown, reason: string }} Correction */
export function normaliseDesignReport(json): { design: object, corrections: Correction[] }
  // design is exactly normaliseDesign(json); throws what it throws
export function correctionText(c: Correction): string
  // 'Asked Height 2000 mm, made 1000 mm: at most 1000 mm'
```

`core/design.js` is not changed: the report is made by comparing what was asked with what `normaliseDesign` made. For every leaf path in `json` (`leafPaths`), except `schema`, `version`, `units` and `meta.*`:

- equal to what was made (numbers within 1e-9): no correction;
- the catalogue does not know the path: `made: undefined`, reason `not part of a design`;
- points (`form.profile.knots`) are compared point by point when as many were made as asked, giving paths like `form.profile.knots.1.r`; otherwise one correction for the whole field;
- `pattern` or `form.morph` asked as an object and made `null`: one correction at `pattern` or `form.morph`.

The reasons (`{min}`, `{max}` from `LIMITS[field.limit]`, `{unit}` from the field, `{w}` the made bead width):

| Case | Reason |
| --- | --- |
| a number field given something that is not a finite number | `not a number` |
| raised to the limit's min / lowered to its max | `at least {min} {unit}` / `at most {max} {unit}` |
| an integer field rounded | `a whole number` |
| an option not in the list | `one of: {options joined with ', '}` |
| a point's `r` raised to 2 × bead width | `too thin for the bead: at least {2w} mm (two bead widths)` |
| a point's `z` changed while `form.height` was asked | `the points are spread over the height` |
| fewer points made than asked | `points closer than a layer apart are dropped`, or `at most 12 points` above `MAX_KNOTS` |
| `pattern.depthMm` lowered | `at most two thirds of the bead width ({max} mm)` |
| `pattern.density.spacingMm` moved | `between a quarter and three bead widths` |
| `pattern.fromMm`, `pattern.toMm` moved | `inside the height, at least a layer apart` |
| `pattern.slant.*` rounded | `whole quarter cells` |
| `base.layers` changed inside its range | `base layers come in pairs` |
| `layers.seam.angleDeg` wrapped | `angles wrap at 360°` |
| `finish.walls` | `1 or 2 walls` |
| `form.morph.repeats` raised for facets | `facets need at least {FACETS_MIN_AROUND} around` |
| `pattern` made `null` / `form.morph` made `null` | `a pattern needs a drawing` / `not a morph Vasecreator knows` |
| an asset dropped | `not a drawing or image Vasecreator can read` |
| anything else | `not allowed here` |

- [ ] **Step 1: Write the failing tests** in `test/corrections.test.js`:

```js
const one = (json, path) => normaliseDesignReport(json).corrections.find((c) => c.path === path);

test('the report\'s design is normaliseDesign\'s, and presets need no correction', () => {
  for (const p of presets) {
    const r = normaliseDesignReport(p);
    assert.deepEqual(r.design, normaliseDesign(p));
    assert.deepEqual(r.corrections, [], p.meta.name);
  }
  assert.deepEqual(normaliseDesignReport({}).corrections, []);
  assert.throws(() => normaliseDesignReport(null), TypeError);
});
test('limits', () => {
  assert.deepEqual(one({ form: { height: 2000 } }, 'form.height'), { path: 'form.height', asked: 2000, made: 1000, reason: 'at most 1000 mm' });
  assert.equal(one({ form: { height: 5 } }, 'form.height').reason, 'at least 20 mm');
  assert.deepEqual(one({ form: { height: 'tall' } }, 'form.height'), { path: 'form.height', asked: 'tall', made: 170, reason: 'not a number' });
});
test('a neck too thin for the bead', () => {
  const json = { form: { height: 170, profile: { knots: [{ z: 0, r: 42 }, { z: 128, r: 12 }, { z: 170, r: 39 }] } } };
  assert.deepEqual(normaliseDesignReport(json).corrections,
    [{ path: 'form.profile.knots.1.r', asked: 12, made: 16, reason: 'too thin for the bead: at least 16 mm (two bead widths)' }]);
});
test('the height wins over the points', () => {
  const json = { form: { height: 200, profile: { knots: [{ z: 0, r: 42 }, { z: 85, r: 60 }, { z: 170, r: 39 }] } } };
  assert.deepEqual(normaliseDesignReport(json).corrections.map((c) => [c.path, c.made, c.reason]), [
    ['form.profile.knots.1.z', 100, 'the points are spread over the height'],
    ['form.profile.knots.2.z', 200, 'the points are spread over the height'],
  ]);
});
test('the special cases', () => {
  assert.deepEqual(one({ base: { layers: 3 } }, 'base.layers'), { path: 'base.layers', asked: 3, made: 4, reason: 'base layers come in pairs' });
  assert.deepEqual(one({ layers: { seam: { angleDeg: 370 } } }, 'layers.seam.angleDeg'), { path: 'layers.seam.angleDeg', asked: 370, made: 10, reason: 'angles wrap at 360°' });
  assert.equal(one({ form: { profile: { interp: 'bezier' } } }, 'form.profile.interp').reason, 'one of: catmullRomCentripetal, monotone, linear');
  assert.equal(one({ finish: { walls: 3 } }, 'finish.walls').reason, '1 or 2 walls');
  assert.deepEqual(one({ form: { colour: 'red' } }, 'form.colour'), { path: 'form.colour', asked: 'red', made: undefined, reason: 'not part of a design' });
  assert.equal(one({ pattern: { depthMm: 3 } }, 'pattern').reason, 'a pattern needs a drawing');
});
test('every field with a limit explains itself', () => {
  for (const f of FIELDS.filter((x) => x.limit && !x.nullable)) {
    const json = {};
    f.path.split('.').reduce((o, k, i, all) => (o[k] = i === all.length - 1 ? LIMITS[f.limit].max * 10 + 1 : {}), json);
    const c = one(json, f.path);
    assert.ok(c, f.path);
    assert.notEqual(c.reason, 'not allowed here', f.path);
  }
});
test('the words', () => {
  assert.equal(correctionText({ path: 'form.height', asked: 2000, made: 1000, reason: 'at most 1000 mm' }), 'Asked Height 2000 mm, made 1000 mm: at most 1000 mm');
  assert.equal(correctionText({ path: 'form.profile.knots.1.r', asked: 12, made: 16, reason: 'too thin for the bead: at least 16 mm (two bead widths)' }),
    'Asked Points 12, made 16: too thin for the bead: at least 16 mm (two bead widths)');
});
```

- [ ] **Step 2: Run** `cd v2 && node --test test/corrections.test.js`. Expected: FAIL, module not found.
- [ ] **Step 3: Implement `core/corrections.js`** per the rules and the reasons table.
- [ ] **Step 4: Run** `cd v2 && npm test`. Expected: all pass.
- [ ] **Step 5: ARCHITECTURE.md.** Commit: `Correction report: what was asked, what was made and why`.

---

### Task 4: The parts and the words of a change

**Files:**
- Create: `core/changes.js`, `test/changes.test.js`
- Modify: `ARCHITECTURE.md`

**Interfaces:**
- Consumes: `fieldAt`, `partOf`, `leafPaths`, `PARTS` (Task 1).
- Produces:

```js
export const MAX_LINES = 3;
export function changedParts(before, after): Part[]   // in PARTS order; [] when only meta differs
export function describeChange(before, after, { drawingName } = {}): { part: Part, lines: string[] }[]
  // drawingName?: (id: string) => string | null, for library drawings
```

Both compare leaf by leaf (`leafPaths` of both, numbers within 1e-9), so they also work on a design that was never normalised. Lines, in catalogue order within a part:

- a number: `{label} {before} → {after} {unit}`; `°` joins without a space; no unit, no trailing space. Numbers show at most two decimals, trailing zeros dropped.
- an option: `{label} {before's option label} → {after's}`; a boolean: `{label} on` or `{label} off`.
- points: one more point `Point added`, one fewer `Point removed`, one point differs `Point moved`, otherwise `Points changed`. **No points line** when `form.height` changed, every `r` is equal and every `z` is the old `z` times the height ratio (within 1e-6): the height line says it.
- `pattern` from nothing: the single line `Pattern: {name}`, the name from `after.assets[id].name`, else `drawingName(id)`, else `Pattern added`; to nothing: `Pattern removed`. `form.morph` the same way with `Morph: {map}` and `Morph removed`.
- `pattern.drawing` changed: `Pattern: {name}`.
- a drawing's cells changed under the same id, or a `user:` asset added or changed: `Pattern drawing edited` (once).
- more than `MAX_LINES` lines in a part: the first three, then `and {n} more`.

- [ ] **Step 1: Write the failing tests** in `test/changes.test.js`:

```js
const base = () => defaultDesign();
const edit = (fn) => { const a = base(); const b = base(); fn(b); return [a, b]; };

test('height alone is one shape line', () => {
  const [a, b] = edit((d) => setHeight(d, 200));
  assert.deepEqual(changedParts(a, b), ['shape']);
  assert.deepEqual(describeChange(a, b), [{ part: 'shape', lines: ['Height 170 → 200 mm'] }]);
});
test('a pattern arriving, changing and going', () => {
  const [a, b] = edit((d) => { d.pattern = newPattern(d, 'lib:knit@1'); });
  assert.deepEqual(describeChange(a, b, { drawingName: () => 'Knit' }), [{ part: 'pattern', lines: ['Pattern: Knit'] }]);
  assert.deepEqual(describeChange(a, b), [{ part: 'pattern', lines: ['Pattern added'] }]);
  assert.deepEqual(describeChange(b, a), [{ part: 'pattern', lines: ['Pattern removed'] }]);
  const c = structuredClone(b); c.pattern.depthMm = 4;
  assert.deepEqual(describeChange(b, c), [{ part: 'pattern', lines: ['Depth 5.33 → 4 mm'] }]);
});
test('options, angles, points', () => {
  assert.deepEqual(describeChange(...edit((d) => { d.form.profile.interp = 'linear'; }))[0].lines, ['Curve Smooth → Angular']);
  assert.deepEqual(describeChange(...edit((d) => { d.form.twist.degrees = 90; }))[0].lines, ['Twist 0 → 90°']);
  assert.deepEqual(describeChange(...edit((d) => { moveKnot(d, 1, { r: 70 }); }))[0].lines, ['Point moved']);
  assert.deepEqual(describeChange(...edit((d) => { insertKnot(d, { z: 90 }); }))[0].lines, ['Point added']);
  assert.deepEqual(describeChange(...edit((d) => { deleteKnot(d, 1); }))[0].lines, ['Point removed']);
});
test('rules go with their part, meta with none', () => {
  assert.deepEqual(describeChange(...edit((d) => { d.rules.overhangLimitDeg = 50; })), [{ part: 'shape', lines: ['Overhang limit 45 → 50°'] }]);
  assert.deepEqual(changedParts(...edit((d) => { d.meta.name = 'Other'; })), []);
});
test('two parts, in the journey\'s order, and long lists are cut', () => {
  const [a, b] = edit((d) => { d.base.hole.diameter = 20; d.form.twist.degrees = 30; });
  assert.deepEqual(describeChange(a, b).map((x) => x.part), ['shape', 'base']);
  const [c, e] = edit((d) => { Object.assign(d.layers, { beadWidthMm: 6, layerHeightMm: 3 }); Object.assign(d.layers.seam, { rampPoints: 6, position: 'fixed', angleDeg: 90 }); });
  assert.deepEqual(describeChange(c, e)[0].lines, ['Bead width 8 → 6 mm', 'Layer height 5 → 3 mm', 'Seam ramp 4 → 6', 'and 2 more']);
});
test('designs that were never normalised', () => {
  assert.deepEqual(changedParts({ form: { height: 100 } }, { form: { height: 120 } }), ['shape']);
  assert.deepEqual(changedParts({ form: { height: 100 } }, { form: { height: 100 } }), []);
});
```

- [ ] **Step 2: Run** `cd v2 && node --test test/changes.test.js`. Expected: FAIL, module not found.
- [ ] **Step 3: Implement `core/changes.js`.**
- [ ] **Step 4: Run** `cd v2 && npm test`. Expected: all pass.
- [ ] **Step 5: ARCHITECTURE.md.** Commit: `Parts and words of a change, worked out from the two designs`.

---

### Task 5: Who, which part and the corrections on every history step

**Files:**
- Modify: `store/store.js`, `main.js` (pass `drawingName`), `test/store.test.js`, `ARCHITECTURE.md` (Store)

**Interfaces:**
- Consumes: `changedParts`, `describeChange` (Task 4); `Correction` (Task 3).
- Produces:

```js
export const PERSON;   // Object.freeze({ kind: 'person' })
/** Step gains:
 *   by: { kind: 'person' | 'ai' | 'guest', name?: string }   // name at most 40 characters
 *   parts: Part[]                                            // against the step the change was made from
 *   lines: { part: Part, lines: string[] }[]
 *   corrections: Correction[] */
createStore({ …, drawingName?: (id: string) => string | null })
store.open(design, label, { savedId?, corrections?, by? })
```

`pushStep` gains a fourth argument `{ by = PERSON, corrections = [] }` and fills `parts` and `lines` by comparing with the design of the step at the pointer **before** it pushes. The first step of a fresh history has `by: PERSON`, `parts: []`, `lines: []`, `corrections: []`. `readStep` keeps the four fields and repairs them: a missing or unknown `by.kind` reads as `PERSON`; `parts`, `lines` and `corrections` that are not arrays read as `[]`. `store/db.js` needs no change: it stores the step object whole. `ui/history.js` is not touched in this slice.

`main.js` passes `drawingName: (id) => library.layerPatterns.find((p) => p.id === id)?.name ?? null`.

- [ ] **Step 1: Write the failing tests** in `test/store.test.js`:

```js
test('a step says who made it and which part it changed', async () => {
  const store = createStore({ design: base, label: 'Start' });
  assert.deepEqual(store.currentStep().by, { kind: 'person' });
  assert.deepEqual(store.currentStep().parts, []);
  setHeight(store, 120);
  const step = store.currentStep();
  assert.deepEqual(step.by, { kind: 'person' });
  assert.deepEqual(step.parts, ['shape']);
  assert.deepEqual(step.lines, [{ part: 'shape', lines: ['Height 100 → 120 mm'] }]);
  assert.deepEqual(step.corrections, []);
});
test('opening keeps the corrections and who opened', () => {
  const store = createStore({ design: base, label: 'Start' });
  const corrections = [{ path: 'form.height', asked: 2000, made: 1000, reason: 'at most 1000 mm' }];
  store.open({ form: { height: 1000 }, meta: { name: 'Tall' } }, 'Opened: Tall', { corrections, by: { kind: 'ai', name: 'Claude' } });
  assert.deepEqual(store.currentStep().corrections, corrections);
  assert.deepEqual(store.currentStep().by, { kind: 'ai', name: 'Claude' });
  assert.deepEqual(store.currentStep().parts, ['shape']);
});
test('the new fields survive storage, and older or odd records read as a person\'s', async () => {
  const db = await openDb();
  const a = await openTab(db);
  await edit(a, 130);
  await a.flush();
  const stored = (await db.all('history')).find((r) => r?.design?.form?.height === 130);
  assert.deepEqual(stored.parts, ['shape']);
  await db.put('history', 'old', { id: 'old', label: 'Old', time: 1, design: base });
  await db.put('history', 'odd', { id: 'odd', label: 'Odd', time: 2, design: base, by: { kind: 'robot' }, parts: 'shape', lines: null, corrections: 7 });
  const b = await openTab(db);
  for (const id of ['old', 'odd']) {
    const s = b.history().find((x) => x.id === id);
    assert.deepEqual([s.by, s.parts, s.lines, s.corrections], [{ kind: 'person' }, [], [], []], id);
  }
});
```

(If `db.loadHistory()` leaves out records that `meta.order` does not list, write the two odd records through a first tab's `saveHistory` instead; the assertion stays the same.)

- [ ] **Step 2: Run** `cd v2 && node --test test/store.test.js`. Expected: the three new tests FAIL (`by` undefined).
- [ ] **Step 3: Implement** in `store/store.js` and `main.js`.
- [ ] **Step 4: Run** `cd v2 && npm test`. Expected: all pass, the existing store tests included.
- [ ] **Step 5: ARCHITECTURE.md** (the `Step` shape, `open`'s options, `drawingName`). Commit: `History steps record who made them, the parts they changed and the corrections`.

---

### Task 6: Design links

**Files:**
- Create: `core/link.js`, `store/link.js`, `test/link.test.js`
- Modify: `ARCHITECTURE.md`

**Interfaces:**
- Consumes: `compactDesign` (`core/design.js`).
- Produces:

```js
// core/link.js (pure)
export const MAX_LINK_JSON = 64 * 1024;   // characters of design text a link may hold
export const MAX_LINK_LENGTH = 8000;      // characters of a link the app will hand out
export function readLinkHash(hash: string): { kind: 'design', value: string } | { kind: 'with', room: string } | null
export function linkJson(design): string          // JSON.stringify of compactDesign(design), meta cut to { name, description }
export function parsePlainLink(value: string): object   // raw or percent-encoded design text; TypeError otherwise
// store/link.js (CompressionStream: browsers, Node 18+, Workers)
export async function packDesign(design): Promise<string>           // 'z.' + base64url(deflate-raw(linkJson(design)))
export async function unpackDesign(value: string): Promise<object>  // a 'z.…' value or a plain one; TypeError when unreadable or too big
export async function designLink(design, base: string): Promise<string | null>   // base + '#design=' + packed; null above MAX_LINK_LENGTH
```

The two link forms (spec §7.2): `#design=<value>` and `#with=<room id>`. `readLinkHash` takes the hash with or without `#`, trims whitespace, and returns `null` for anything else. A room id is `/^[A-Za-z0-9_-]{16,64}$/`. Chat apps add punctuation: for a `z.` value and a room id, trailing characters outside the base64url set are dropped; for a plain value, everything after the last `}` (or `%7D`) is dropped. `unpackDesign` reads the inflated stream chunk by chunk and throws `TypeError('too big')` as soon as it passes `MAX_LINK_JSON`; a value longer than `4 * MAX_LINK_JSON` characters is refused before any decoding. Without `CompressionStream`, `packDesign` returns the plain percent-encoded form.

- [ ] **Step 1: Write the failing tests** in `test/link.test.js`:

```js
const knit = (p) => { const d = normaliseDesign(p); d.pattern = newPattern(d, 'lib:knit@1'); return normaliseDesign(d); };

test('every preset survives a link', async () => {
  for (const p of presets) {
    const d = knit(p);
    const link = await designLink(d, 'https://vasecreator.com/v2/');
    assert.ok(link.length < 1500, `${p.meta.name}: ${link.length}`);
    const read = readLinkHash(new URL(link).hash);
    assert.equal(read.kind, 'design');
    assert.ok(designsEqual(normaliseDesign(await unpackDesign(read.value)), d), p.meta.name);
  }
});
test('links written by hand', async () => {
  const text = '{"form":{"height":120}}';
  for (const hash of [`#design=${text}`, `design=${encodeURIComponent(text)}`, `  #design=${encodeURIComponent(text)}.  `, `#design=${text}),`]) {
    const read = readLinkHash(hash);
    assert.deepEqual(await unpackDesign(read.value), { form: { height: 120 } }, hash);
  }
});
test('co-design links and everything else', () => {
  assert.deepEqual(readLinkHash('#with=k7m2fq9xd0a1b2c3'), { kind: 'with', room: 'k7m2fq9xd0a1b2c3' });
  assert.deepEqual(readLinkHash('#with=k7m2fq9xd0a1b2c3.'), { kind: 'with', room: 'k7m2fq9xd0a1b2c3' });
  for (const hash of ['', '#', '#with=short', '#with=has space in it 123', '#other=1', '#design=']) assert.equal(readLinkHash(hash), null, hash);
});
test('unreadable and oversized links are refused', async () => {
  await assert.rejects(unpackDesign('z.!!!!'), TypeError);
  await assert.rejects(unpackDesign('z.AAAA'), TypeError);
  await assert.rejects(unpackDesign('not a design'), TypeError);
  await assert.rejects(unpackDesign('[1,2]'), TypeError);
  const bomb = await packDesign({ meta: { name: 'x', description: 'a'.repeat(4 * 1024 * 1024) } });
  assert.ok(bomb.length < 20000);
  const t = performance.now();
  await assert.rejects(unpackDesign(bomb), /too big/);
  assert.ok(performance.now() - t < 500);
  await assert.rejects(unpackDesign('{' + ' '.repeat(5 * MAX_LINK_JSON) + '}'), /too big/);
  assert.equal(await designLink({ meta: { name: 'x', description: Array.from({ length: 800 }, () => crypto.randomUUID()).join('') } }, 'https://x/'), null);
});
```

- [ ] **Step 2: Run** `cd v2 && node --test test/link.test.js`. Expected: FAIL, modules not found.
- [ ] **Step 3: Implement** `core/link.js` and `store/link.js`.
- [ ] **Step 4: Run** `cd v2 && npm test`. Expected: all pass.
- [ ] **Step 5: ARCHITECTURE.md.** Commit: `Design links: a whole design in the part of a link after the #`.

---

### Task 7: Opening a link and *Copy link* in the app

**Files:**
- Create: `ui/link-open.js`, `test/link-open.test.js`
- Modify: `ui/designs.js`, `main.js`, `styles/app.css` (only if the note needs a rule), `ARCHITECTURE.md`, `docs/design/v2-design-brainstorm.md` (§3: D88–D100; §17: C45–C73, both pointing at the spec), `docs/design/v2-co-design.md` (status line)

**Interfaces:**
- Consumes: `readLinkHash` (Task 6), `unpackDesign`, `designLink` (Task 6), `normaliseDesignReport` (Task 3), `looksLikeDesign`, `store.open(…, { corrections })` (Task 5).
- Produces:

```js
// ui/link-open.js (no DOM)
export const LINK_FAILED = 'That link could not be read. Your last design is still open.';
export async function openFromHash(hash, { unpack, open, say, clear }): Promise<'opened' | 'failed' | 'none'>
  // open(design, name, corrections); say(text); clear() takes the link out of the address bar
// ui/designs.js: mountDesigns(...) also returns
openDesign(design, name, savedId, { keepStep = false, corrections = [] } = {})
```

`openFromHash`: no link, or a `with` link (slice 3), returns `'none'` and calls nothing. A design link is unpacked, checked with `looksLikeDesign`, run through `normaliseDesignReport`, and opened under `design.meta.name` (or `Design from a link` when the text had none) with the corrections; then `clear()`. Anything that throws: `say(LINK_FAILED)`, `clear()`, `'failed'`. `clear()` runs on both outcomes, so a reload never opens the link again.

`main.js`, after the UI is mounted and again on `hashchange`: `openFromHash(location.hash, { unpack: unpackDesign, open: (d, name, corrections) => ctx.designs.openDesign(d, name, null, { corrections }), say, clear: () => history.replaceState(null, '', location.pathname + location.search) })`. `say` shows one line with a × in the tip slot `mountSteps` returns (`tipHost`), styled as the first-visit tip (`ui/designs-tip.js`); it never covers the pot. Opening through `openDesign` lands on Shape and adds the step "Opened: <name>", exactly like a design file.

`ui/designs.js`: the ⋯ menu gains **Copy link** between *Duplicate* and *Download design file*. It calls `designLink(rec.design, location.origin + location.pathname)` and writes it to the clipboard. The status line then reads:

- `Link copied.`
- `Link copied. The image in its Morph does not travel in a link; the design file carries it.` when `form.morph.map` starts with `img:`
- `This design is too big for a link. Download the design file instead.` when `designLink` gives `null`
- when the clipboard refuses: the existing asker opens with the title `Copy this link` and the link in its field, selected.

- [ ] **Step 1: Write the failing tests** in `test/link-open.test.js`:

```js
const run = async (hash) => {
  const calls = [];
  const result = await openFromHash(hash, {
    unpack: unpackDesign,
    open: (design, name, corrections) => calls.push(['open', design.form.height, name, corrections.length]),
    say: (text) => calls.push(['say', text]),
    clear: () => calls.push(['clear']),
  });
  return [result, calls];
};
const hashOf = (json) => `#design=${encodeURIComponent(JSON.stringify(json))}`;

test('a design link opens, corrected, and leaves the address bar', async () => {
  assert.deepEqual(await run(hashOf({ schema: 'vasecreator/design', meta: { name: 'Tall' }, form: { height: 2000 } })),
    ['opened', [['open', 1000, 'Tall', 1], ['clear']]]);
  assert.deepEqual(await run(hashOf({ form: { height: 120 } })), ['opened', [['open', 120, 'Design from a link', 0], ['clear']]]);
});
test('what is not a design, or newer than this app, leaves the last design open', async () => {
  for (const json of [{ hello: 1 }, { schema: 'vasecreator/design', version: 99, form: {} }, { schema: 'other', form: {} }]) {
    assert.deepEqual(await run(hashOf(json)), ['failed', [['say', LINK_FAILED], ['clear']]], JSON.stringify(json));
  }
  assert.deepEqual(await run('#design=z.!!!!'), ['failed', [['say', LINK_FAILED], ['clear']]]);
});
test('no link and co-design links do nothing here', async () => {
  for (const hash of ['', '#', '#with=k7m2fq9xd0a1b2c3', '#other']) assert.deepEqual(await run(hash), ['none', []], hash);
});
```

and in `test/store.test.js`:

```js
test('work in progress is one undo away from a design that was opened over it', () => {
  const store = createStore({ design: base, label: 'Start' });
  store.change('Height', (d) => { d.form.height = 140; });
  store.commit();
  store.open({ form: { height: 300 }, meta: { name: 'Linked' } }, 'Opened: Linked');
  assert.equal(store.state.design.form.height, 300);
  store.undo();
  assert.equal(store.state.design.form.height, 140);
});
```

- [ ] **Step 2: Run** `cd v2 && node --test test/link-open.test.js test/store.test.js`. Expected: `link-open` FAILS (module not found); the store test may already pass, which is the point of pinning it.
- [ ] **Step 3: Implement** `ui/link-open.js`, then the changes in `ui/designs.js` and `main.js`.
- [ ] **Step 4: Run** `cd v2 && npm test`. Expected: all pass (`test/icons.test.js` included: *Copy link* keeps its words, it is a menu item).
- [ ] **Step 5: Try it in the real app.** `node v2/tools/serve.mjs`, then in Chrome, desktop and a phone-sized window:
  - Designs → a saved tile's ⋯ → *Copy link*; paste it in a new tab. Expected: that pot opens on Shape, the history's top step reads "Opened: <name>" on hover, the address bar has no `#design=` left, and a reload keeps the pot.
  - Open `http://localhost:8020/v2/#design={"form":{"height":2000}}`. Expected: a 1000 mm pot named "Design from a link".
  - Open `http://localhost:8020/v2/#design=nonsense`. Expected: the last design, and the line "That link could not be read. Your last design is still open." above the controls, closable.
  - With the app open, change the height, then paste a design link into the same tab's address bar. Expected: the linked pot opens; one undo brings the changed height back.
- [ ] **Step 6: Docs.** ARCHITECTURE.md (the link forms, `openFromHash`, `openDesign`, *Copy link*; Status: "Co-design, slice 1 built on `t3/co-design`"). The design's §3 and §17 get one row each for D88–D100 and C45–C73, pointing at the spec. The spec's status line says slice 1 is built. Commit: `Open a design from a link, and copy a saved design's link`.

---

## After this plan

The owner sees: *Copy link* in the Designs screen, links that open a pot, and `library/design.schema.json`. Slice 1 is then ready for the owner's check on desktop and phone. The next plan (slice 2, the AI's address) starts from Task 0's results.
