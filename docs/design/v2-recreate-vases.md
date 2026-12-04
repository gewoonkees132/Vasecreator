# Vasecreator v2: recreating two vases (Facets and Slant)

- **Date:** 2026-11-26
- **Status:** Owner decisions D69–D72 (2026-11-26, after the first round of renders). Built on `t3/recreate-vases` (§6). The preview's light and bead shape were built by a separate agent at the owner's request and merged in (§5.4, §6.3). Not pushed. **Slant is in degrees since D112** (the review of 2026-11-30, issue #19, built 2026-12-02): it revises D70, and D72 for an even slant (§6.4). Where the text below speaks of cells a layer, read it as history.
- **Builds on:** [`v2-pattern-studio.md`](v2-pattern-studio.md) (the Pattern, D35–D68) and [`v2-design-brainstorm.md`](v2-design-brainstorm.md) (the Morph, §9.6, D23).
- **Code:** everything lives in `v2/`, and paths below are relative to it.

---

## 1. The goal, in the owner's words

> The goal is to adjust the shape design, so with morph, and other features, with the right bitmap, and vase settings the images should be makeable. It should be a session where AI uses the tool to recreate the vases.

The two references:

1. **Faceted planter.** A cement planter, 32 × 32 × 49 cm. Large, irregular flat facets in staggered rows, like a low-poly rock, slightly wider at the shoulder. Each facet carries fine parallel hatch lines whose direction changes from facet to facet. The rim is round.
2. **Ribbed bottle.** A 3D-printed bottle: straight body, rounded shoulder, a short wide neck with a plain band at the lip. 60–80 vertical ribs run from the foot over the shoulder to the neck band.

## 2. Round 1: what today's tool makes (before D69)

The vases were built in the running app through the same store edits the controls make (profile points, Morph, Pattern, density, range, bead). Renders were made in headless Chrome at a fixed side view.

### 2.1 Ribbed bottle: makeable

- **Shape.** 360 mm tall, 170 mm body, 9 profile points: straight to 240 mm, a shoulder held at the 45° overhang limit, an 84 mm neck.
- **Pattern.** The *Rib 1×1* starter with density set to 128 points, so 64 ribs, from 0 to 345 mm. The top 15 mm stays plain for the lip band.
- **Result.** No warnings. The ribs follow the shoulder by themselves, because a Pattern column stays at the same place around the pot (D58), so they converge on the neck just as in the photo.
- **Tool limits found (small).**
  - Soften wipes out a 2-column rib: a blur of ±1 cells over 2 columns averages to nearly 0.
  - Rounder flutes need a 4-column drawing (`+0-0`), which doubles the points and is finer than the bead on the neck.
- **Clay limits.**
  - A rib needs about one bead of width to read. So 64 ribs need a body of ~165 mm or more with the 8 mm bead, or ~80 mm with a 4 mm bead.
  - With 5 mm layers every rib is a stack of bumps, not a smooth flute (§5.4).

### 2.2 Faceted planter: only with a workaround

- **Shape.** 490 mm tall, egg-shaped, 7 profile points.
- **Facets.** These were only possible as an *uploaded Morph image*. The image was computed outside the tool: the radial push of a set of flat planes, tangent to the profile, in staggered rows, minus the profile. A user can't draw that image by hand. It also stops being flat as soon as the profile or the height changes, because it stores a push relative to one profile.
- **Hatching that turns per facet.**
  - The Pattern is one tile that repeats everywhere, so it gives one direction for the whole pot (a diagonal drawn in the 2D editor reads well, but it is the same everywhere).
  - Baking the hatching into the Morph image works, but that image holds at most 512 px and 256 grey levels: about 2 mm a pixel around a 1 m perimeter, and 0.2 mm steps once it shares the range with 26 mm facets.
- **The 2D editor's 24 × 24 cap doesn't matter here.** A single facet is about 30 layers × 60 cells, so a bigger cap would not make it drawable.
- **Clay limits.**
  - A slanted line needs at least two layers a repeat, so with 5 mm layers the hatching has to be 12–16 mm apart.
  - Grooves deep enough to read (6 mm) make each layer step out past 45° here and there ("leans past 45°").
  - The photo's ~5 mm hatching needs ~2 mm layers (a ~3 mm bead).
- **Printer.** 320 mm is wider than the generic gantry's 300 mm bed: a printer setting, not a tool limit.

## 3. What the owner chose (D69–D72)

**D69: Facets, a built-in Morph map made of flat faces calculated from the shape** (`lib:facets@1`).
- **The faces.** Each face is a plane tangent to the pot at a point, in rows round the pot. The radius at a height and an angle is the nearest plane along that ray, so the faces stay flat when the profile changes (on a round footprint, without twist).
- **Where the faces sit.** The planes are moved in by cos(π / facets around), so the edges between faces lie about on the profile line and the faces sink in. The Width you set stays the pot's width.
- **Settings:**
  - *Facets around*: the Morph's Repeats, 3–24.
  - *Rows*: 1–8.
  - *Stagger*: odd rows shifted half a face.
  - *Irregularity*: 0–1, how far each face's centre is moved from the grid.
  - *Shuffle*: a seed, 0–999, for another irregular layout.
  - *Round rim*: 0–100 mm, a band at the top that fades to round.
  - *Edges*: the Morph's Softness, a rounding of the edges in mm.
  - *Blend*: 1 is flat faces, less is between round and faceted.
- **Strength.** It has no meaning here, because the faces' depth follows from their number (fewer faces cut deeper), so it is hidden for Facets.
- **Neighbours only.** A face only reaches the rows next to its own, so a neck or a waist isn't cut away by a plane from far below.
- **Trade-offs.**
  - It is the first map that depends on the profile.
  - It is exactly flat only on the round footprint without twist; on the rectangle and with twist it is close to flat.

**D70: Slant, a Pattern setting that moves the drawing a whole number of cells each layer.**
- **How it moves.** Layer k from From is shifted round(slant × k) cells, so Rib 1×1 becomes diagonal lines, and a fractional slant steps every few layers.
- **Range.** −8 to 8 cells a layer, in quarter cells. The readout gives the lines' angle from the bead size and the spacing.
- **What stays.** One row is still one layer and one cell is still one node (D35, D58), so the 2D editor, Soften, Fade and the hidden seam keep their meaning.
- **Trade-off.** The angles come in steps. With 2 mm nodes and 5 mm layers they are 68°, 51°, 40° and 32° at 1, 2, 3 and 4 cells.
- **Revised by D112** (issue #19). The owner, 2026-11-30: "the slant feature only seems to work on 0, 1 or −1". On a drawing 2 or 4 cells wide a move of 2 or 4 cells lands the drawing on itself, and fractions move in uneven stairs. Slant is now a turn round the pot in degrees a layer, from −8° to 8°, smooth, so the points lean (§6.4).

**D71: Slant per facet.**
- **How it works.** With the Facets map on, the Pattern can take a different slant on each face. *Different on each facet* picks, per face, a slant between Slant and *To*, fixed by the Facets layout (its Shuffle).
- **What you see.** Within a face the lines are continuous. At a face's edge they change direction, as in the photo.
- **When it applies.** Without Facets the toggle doesn't show and the even Slant applies.
- **Since D112** Slant and *To* are set in degrees; each face still moves its drawing in whole cells (§6.4).

**D72: The seam with Slant.**
- **Even slant.** The seam column moves with the slant, so every layer still starts on the same column of the drawing (D65, D66) and the seam is a slanted line.
- **Slant per facet.** The seam stays at one place round the pot, on a node, as a straight line. The drawing slides under it by a different amount in each face, so the hidden seam's quiet column holds only on the range's first layer.
- **Ramp.** The ramp is unchanged: a layer starts on the row below at the same place (D60), and that row already carries its own shift.
- **Even slant revised by D112** (issue #19). The owner: "the seam should be corrected for it". The seam turns with the drawing, so it is one slanted line along one column with no sideways step, and a slanted Pattern's ramp is at least four times its turn a layer (§6.4). Per facet stands.

## 4. Data model (design version 5, no migration)

```jsonc
"form": { "morph": {
  "map": "lib:facets@1", "softnessMm": 4, "strengthMm": 16, "repeats": 6, "blend": 1,
  "facets": { "rows": 4, "stagger": true, "irregularity": 0.5, "seed": 1, "rimMm": 20 }   // only with lib:facets@1
} },
"pattern": { …, "slant": { "cells": 0, "perFacet": false, "toCells": 0 } }   // absent or { cells: 0 } is no slant
```

- `normaliseDesign` fills `facets` for the Facets map and drops it for every other map. `slant` is always filled.
- Older files have no `slant` and get `{ cells: 0, perFacet: false, toCells: 0 }`.
- Saved Pattern setups (My patterns, D48) carry the slant with their other settings.
- **Since D112** (design version 7) the slant is `{ "degrees": 0, "perFacet": false, "toDegrees": 0 }`, each from −8 to 8. A slant saved in cells gets the degrees that lean as far (§6.4).

## 5. Left open, and later

1. **Rounder flutes** (§2.1). Soften on a 2-column drawing erases it. The owner didn't ask for a change here.
2. **A larger Morph image** (1024 px, 16-bit). This is not needed once Facets and Slant exist.
3. **Hatching finer than 12 mm at 8 × 5.** That is clay physics. A finer bead is a Layers setting.
4. **The preview's light and bead shape.** The light followed the camera, so relief looked flat from the front, and the beads looked like stacked bumps. Fixed by a studio light and round, flowing beads (§6.3). Still open: lights fixed to the room instead of turning with the view, real cast shadows on desktop, and a check on a real Android phone.

## 6. Build notes

### 6.1 Facets, Slant and Slant per facet (commit `9097f3e`)

- **Engine.** `core/morph.js` `createFacets`, `core/layer-pattern.js` (Slant, `seamShift`) and `core/toolpath.js` (passes `facetAt` and moves the seam column). Contracts are in `v2/ARCHITECTURE.md` "Facets and Slant". Tests are in `test/facets-slant.test.js` (366 pass, golden G-code unchanged).
- **Rows need a lean (found while building).** On a straight or hollow wall, planes tangent to the wall all stand upright, so the rows of faces run into each other and merge into one ring of faces. So each row leans at least a little less than the row below, like a low barrel: the row edges sit a quarter of the faces' depth in. On a shape that already bulges enough (the planter's egg) nothing changes.
- **Lone cells at facet edges (found while building).** Where two faces with different slants meet, the two moved drawings can leave a single cell standing out of, or sunk into, both neighbours: a spike one cell wide that the drawing never had, which showed as lumps. It takes its neighbours' mean, only where faces meet.
- **Picking Facets** starts from its own layout (6 around, 4 rows, staggered, half irregular, 2 mm edges, a 20 mm round rim, Blend 1), not from the last map's numbers. Leaving Facets drops its layout.

### 6.2 Round 2: the vases with Facets and Slant (8 × 5 mm bead)

- **Faceted planter, made from the controls alone.**
  - **Shape.** Profile 490 mm, widest 320 mm.
  - **Morph.** Facets: 5 around, 4 rows, staggered, irregularity 60 %, Shuffle 5, Round rim 0, edges 2 mm.
  - **Pattern.** A drawing of your own, `+++++---` (8 × 1, one wide ridge and a 3-cell groove), 2 mm apart, from 0 to 470 mm. Slant −2.5, *Different on each facet*, to 2.5.
  - **Round rim.** The 20 mm Round rim stood proud like a collar, because the faces sink in and the rim goes back to the profile. 0 matches the photo better.
- **Bold or clean.** At 4 mm deep the hatching reads clearly, but "Bead not supported" speaks up. At a facet edge the lines of two faces meet, so a layer can step a full 2 × depth plus the facet's lean from the layer below.
  - At 1.6 mm deep and 2.7 mm apart it is within every Pattern rule but one ("finer than the bead" on the narrow foot), and the hatching only reads in a raking light.
  - That is clay physics at 8 × 5, not a tool limit: a finer bead allows deeper and closer hatching.
- **Ribbed bottle.** Unchanged from round 1 (§2.1): it needed nothing new.
- **Printer.** Both pots are taller or wider than the generic gantry (300 × 300 × 400): set your printer in Print.

### 6.3 The new preview (merged 2026-11-26)

- **What it is.** Branch `t3/preview-studio-light-round-beads` (`81d31d8`), merged into `t3/recreate-vases`. It changes only `v2/render/beads.js` and the Renderer paragraph in ARCHITECTURE.md.
- **The light.** A key light from the upper left, about 60° to the side and 35° up, plus a weak fill and a rim light. The lights turn with the camera.
- **The beads.** Each bead follows a smooth curve through the toolpath points, with a rounder cross-section. Sharp zigzags join into round bumps, and the grooves are shaded in the shader.
- **What it showed.** With it, the bottle's ribs and the planter's facets and per-facet hatching read at the normal 3/4 view. So does the 1.6 mm hatching, which stays within the rules.
- **Speed.** Frames take up to about 2.8× more GPU time on desktop, still under 2 ms. It hasn't been checked on a phone yet.

### 6.4 Slant in degrees (D112, issue #19, built 2026-12-02, `8dac91f`)

- **What changed.** `pattern.slant` is `{ degrees, perFacet, toDegrees }`, from −8° to 8° a layer. The panel's Slant and *To* sliders and the dock's dials are in degrees, and the readout says, for example, "Lines lean right at 51° · 2° a layer".
- **How it turns.** Wall layer k from From is turned round by k × the slant. Its points, the toolpath's grid and the Pattern's value turn with it, so the points lean instead of standing one above the other, and stripes are straight sloping lines, not stairs. Every value from −8° to 8° leans differently, on a 2-cell rib too.
- **The seam** turns along. It stays on one column of the drawing, one slanted line with no sideways step; Hidden keeps the quietest column (D66). Above and below the Pattern it walks back to its own place as before, a bead width a layer at most.
- **The ramp.** A slanted Pattern's ramp is at least four times its turn a layer, so the gap to the bead below stays between 0.75 and 1.25 of a layer on the wall's body. On the first and last four wall layers, where the climb also grew and shrank with a step at the seam (D68), a strong slant took a few points at the seam a little past that: 0.60–1.44 of a layer on the presets at ±8° with a shallow Pattern (recorded as 0.62–1.39). Since D113 every lap climbs from where the one below ended, and the first and last wall layers keep to the band: 0.75–1.24 on the presets at ±8° (0.75–1.28 with the seam fixed), 0.75–1.23 on the gap test's slanted cylinder. The gap test measures against the bead below at its nearest place, since a slanted layer's points lie between the points of the one below.
- **Per facet (D71).** The points stay put, and each face reads the column its own turn brings over it, in whole cells. The seam holds (D72).
- **Saved slants.** A slant saved in cells gets the degrees that lean as far on the Pattern's average layer, held to ±8°, without a correction. A setup in My patterns keeps its cells until it is applied to a pot.
- **The 2D editor and the swatches** show the drawing unslanted; the pot shows the lean.
- **From #19's "To work out" list,** the build answered the ramp and the gap (above) and left the editor unslanted. The change of rows over the ramp (D60) between two turned rows, and the bridging note, which compares a point with the layer below at the same place round the pot, have no change of their own; they are for the owner's check.
- **Tests.** `test/facets-slant.test.js` and `test/toolpath.test.js`; 751 pass. The golden G-code did not change.
