# Words review, for the owner to mark

**What this is.** Every text a person or an AI reads in Vasecreator whose words you haven't chosen yet, read from the code on `main` at `f437ce4` (2026-12-21). It replaces the review of 2026-12-03 (58 texts), which was never saved. Each proposal was checked against that code and is true of what the app does today. Nothing in the app has changed: applying your marks is a later task. The line numbers are those of `f437ce4`.

**How to mark.** Each text ends in a line `Mark: [ ] proposed  [ ] current  [ ] other: …`. Put an x in one box: *proposed* takes the proposed words, *current* keeps today's, *other* takes your own, written after it. Where the proposal is "keep", either of the first two keeps today's words. Some texts go with another one; the *Why* says which.

**How many.** 70 texts: new words proposed for 39, keep 31.

| Group | Texts | New words | Keep |
|---|---|---|---|
| [The panel](#the-panel) | 9 | 4 | 5 |
| [The phone dock](#the-phone-dock) | 4 | 3 | 1 |
| [Warnings](#warnings) | 11 | 9 | 2 |
| [History](#history) | 7 | 3 | 4 |
| [The AI's guide and answers](#the-ais-guide-and-answers) | 25 | 14 | 11 |
| [Pictures](#pictures) | 11 | 5 | 6 |
| [Downloads](#downloads) | 3 | 1 | 2 |
| **Total** | **70** | **39** | **31** |

The proposals keep the house rules: plain words, sentence case, sizes in mm; the design view never talks about clay, layer counts or material (D7, D15), except the Pattern's From and To layers (D111); the AI's guide and pictures may be more technical, but exact. What this review leaves out is listed [at the end](#not-in-this-review).

---

## The panel

The desk's side panel, and the same parts in the phone's sheet, in the order of the steps.

### W1 · Twist past half a turn

- **Where:** Shape › Twist, under the slider · `ui/sections/shape.js:182–194`
- **Means:** a saved pot or an AI's may twist up to 720° either way, but a person sets −180° to 180° (D119).
- **Now:** no words. The field shows the twist as it is (say 400°), and the slider rests at its end.
- **Proposed:** a note under the slider, shown only then: "Twists more than half a turn, as it was saved or as an AI set it. You can set up to 180° either way."
- **Why:** without it the slider looks stuck while the field says 400°. W10 is the same on the phone.

Mark: [ ] proposed  [ ] current  [ ] other: …

### W2 · "My map"

- **Where:** Shape › Morph, the tile of a map an AI wrote, and the history · `core/design.js:271`, `ui/sections/morph.js:118`, `ui/sections/morph.js:174`
- **Means:** the name of a Morph map of your own that was sent without a name (D116).
- **Now:** "My map"
- **Proposed:** keep
- **Why:** plain, and like "My patterns".

Mark: [ ] proposed  [ ] current  [ ] other: …

### W3 · Depth's line

- **Where:** Pattern › Depth, under the slider · `ui/sections/pattern.js:357`, built with `depthReach` (`ui/dock-tools.js:66–71`)
- **Means:** how far the Pattern goes in or out of the plain wall at this Depth, and the most Depth can be.
- **Now:** Inset "In up to −10.66 mm from the plain wall · up to ⅔ of a bead (5.33 mm)"; Centred "Out +5.33 mm, in −5.33 mm · up to ⅔ of a bead (5.33 mm)"; Offset "Out up to +10.66 mm from the plain wall · up to ⅔ of a bead (5.33 mm)"; at 0 "Flat: the drawing doesn’t print"
- **Proposed:** Inset "In up to 10.66 mm from the plain wall · Depth goes up to 5.33 mm, ⅔ of a bead"; Centred "Out up to 5.33 mm, in up to 5.33 mm · Depth goes up to 5.33 mm, ⅔ of a bead"; Offset "Out up to 10.66 mm from the plain wall · Depth goes up to 5.33 mm, ⅔ of a bead"; at 0 keep
- **Why:** "In" with a minus says *in* twice, and "up to ⅔ of a bead" reads as this Pattern's depth when it is the slider's most.

Mark: [ ] proposed  [ ] current  [ ] other: …

### W4 · "Less deep at …"

- **Where:** Pattern, under Depth's line, when the Pattern holds back · `ui/sections/pattern.js:170–182`, words from `core/checks.js:91`
- **Means:** where the wall is too slim for the Depth set, the Pattern goes less deep by itself, there only (D114).
- **Now:** "Less deep at 110–200 mm" (the Bud vase with Knit, one tap)
- **Proposed:** "Less deep at 110–200 mm, where the wall is too slim for this depth"
- **Why:** says why it holds back, so it doesn't look like a fault. The AI reads the same words in `numbers.pattern.lessDeep`, and the guide quotes them (W36).

Mark: [ ] proposed  [ ] current  [ ] other: …

### W5 · A Pattern whose drawing is gone, in the panel

- **Where:** Pattern, the line under the drawings · `ui/sections/pattern.js:350`
- **Means:** the design names a drawing that can't be found, so the wall prints plain.
- **Now:** "This drawing isn’t available, so the wall prints plain."
- **Proposed:** keep
- **Why:** plain and true. #52 (open) would remove the Pattern when an AI's drawing is refused; this line stays for any other drawing that can't be found.

Mark: [ ] proposed  [ ] current  [ ] other: …

### W6 · Seam style's names

- **Where:** Layers & seam › Seam style, and the dock's Style · `ui/dock-tools.js:59`, used at `ui/sections/layers.js:66` and `ui/dock-tools.js:376`
- **Means:** the two ways the layers climb at the seam (D129, #43).
- **Now:** "Planar" · "Spiral ends"
- **Proposed:** keep
- **Why:** "planar" is your own word on #43, and "Spiral ends" says it is the ends that change.

Mark: [ ] proposed  [ ] current  [ ] other: …

### W7 · Planar's note

- **Where:** under Seam style, and the dock's Style · `ui/dock-tools.js:61`
- **Means:** with Planar every layer is level at its top and climbs over a short ramp at the seam (D129).
- **Now:** "Every layer level, with a ramp at the seam"
- **Proposed:** keep
- **Why:** true, and short enough for the dock's one line (42 characters).

Mark: [ ] proposed  [ ] current  [ ] other: …

### W8 · Spiral ends' note

- **Where:** under Seam style, and the dock's Style · `ui/dock-tools.js:62`
- **Means:** with Spiral ends the first layer grows over a whole lap, and the top layer stays level at the rim and thins out (D113).
- **Now:** "The first and last layers climb the whole lap, as a slicer’s vase mode does"
- **Proposed:** "The first layer grows and the top one thins" (43 characters)
- **Why:** the top layer doesn't climb: it stays level and thins out. And at 75 characters today's note is cut short in the dock's one line.

Mark: [ ] proposed  [ ] current  [ ] other: …

### W9 · No base, in the panel

- **Where:** Base, while Base is off · `ui/sections/base.js:41`
- **Means:** a new pot has no floor until Base is turned on (#13).
- **Now:** "No base: the pot is open at the bottom. Turn it on for a floor, with or without a hole."
- **Proposed:** keep
- **Why:** plain, and it says what to do.

Mark: [ ] proposed  [ ] current  [ ] other: …

---

## The phone dock

The tools under the pot on a phone, in the order of the steps. A dock note is one line, and a 53-character note is cut short on a phone 390 px wide (#54), so the proposals here stay under 50.

### W10 · Twist past half a turn, on the dial

- **Where:** the dock's Twist dial · `ui/dock-tools.js:319–327`
- **Means:** as W1.
- **Now:** no words. The dial shows 400° with its ruler resting at the end.
- **Proposed:** the dial's note, shown only then: "More than half a turn: you can set up to 180°" (45 characters)
- **Why:** as W1, short enough for the dial.

Mark: [ ] proposed  [ ] current  [ ] other: …

### W11 · Depth's note, on the dial

- **Where:** the dock's Depth dial · `ui/dock-tools.js:126`
- **Means:** as W3. The dial doesn't say where the Pattern holds back; the sheet does (W4).
- **Now:** "In up to −10.66 mm from the plain wall · up to ⅔ of a bead" (58 characters, cut short), and the same shape for Centred and Offset
- **Proposed:** Inset "In up to 10.66 mm from the plain wall" (37); Centred "Out up to 5.33 mm, in up to 5.33 mm" (35); Offset "Out up to 10.66 mm from the plain wall" (38). Where the Pattern holds back: "In up to 10.66 mm · less deep at 110–200 mm" (43), and "Out up to …" the same way.
- **Why:** fits the phone; the dial's ruler already ends at the most; and the phone hears of the hold-back where the depth is set.

Mark: [ ] proposed  [ ] current  [ ] other: …

### W12 · From's and To's notes, on the dials

- **Where:** the dock's From and To dials · `ui/dock-tools.js:181`, `ui/dock-tools.js:192`, with `layerText` (`ui/pattern-actions.js:213–216`)
- **Means:** the layer the Pattern starts or stops on, with its height, and that the bracket on the pot sets it too.
- **Now:** "layer 9 (22.5 mm). Or drag the bracket beside the pot" (53 characters, cut short)
- **Proposed:** "Layer 9 (22.5 mm) · or drag the bracket" (39 characters)
- **Why:** starts with a capital and fits, keeping D111's "layer 3 (15 mm)". #54 (open) asks for this.

Mark: [ ] proposed  [ ] current  [ ] other: …

### W13 · No base, on the dock

- **Where:** the dock's Base tool · `ui/dock-tools.js:407`
- **Means:** as W9.
- **Now:** off "No base: the pot is open at the bottom"; on "The pot has a floor"
- **Proposed:** keep
- **Why:** plain, and both fit (38 and 19 characters).

Mark: [ ] proposed  [ ] current  [ ] other: …

---

## Warnings

The warnings chip's list and the rules card under it (`ui/chips.js`); Print shows the same lines. A first visitor meets the bridge most: four of the eight starters warn with it on the Classic vase, put on with one tap (D115).

### W14 · The bridge warning

- **Where:** the warnings list · `core/checks.js:273`
- **Means:** a run of the Pattern's beads hangs free of the beads below for more than three bead widths along the path (D115).
- **Now:** "Pattern bridges at 35 and 75–80 mm" (Herringbone on the Classic vase, one tap)
- **Proposed:** "Pattern bridges too far at 35 and 75–80 mm"
- **Why:** since D115 a short bridge is fine and only a long one warns. W21, W35 and W61 go with it.

Mark: [ ] proposed  [ ] current  [ ] other: …

### W15 · Too fine, with a Pattern

- **Where:** the warnings list · `core/checks.js:281`
- **Means:** the wall curves tighter than the bead can follow (Tightest curve, 50 % of a bead width), here in the Pattern.
- **Now:** "Pattern finer than the bead can print at 105 mm" (Rib 1×1 on the Square planter)
- **Proposed:** "Pattern too fine for the bead at 105 mm"
- **Why:** shorter, and said the way your "Too narrow for the bead at 142 mm" is.

Mark: [ ] proposed  [ ] current  [ ] other: …

### W16 · Too fine, with no Pattern there

- **Where:** the warnings list · `core/checks.js:281`
- **Means:** the same check on a pot without a Pattern, or outside the Pattern's layers: a Morph or a sharp corner curves tighter than the bead can follow.
- **Now:** "Pattern finer than the bead can print at 110–165 mm" (the Classic vase with Lobes at Strength 16 and no Pattern; a Rectangle with Corner rounding 0 says "at 5–170 mm")
- **Proposed:** "Curves too tight for the bead at 110–165 mm"
- **Why:** there is no Pattern to blame. It needs the check to tell the two cases apart; one text for both would be "Too fine for the bead at …".

Mark: [ ] proposed  [ ] current  [ ] other: …

### W17 · The seam warning

- **Where:** the warnings list · `core/checks.js:294–298`
- **Means:** the seam steps up more than half a layer, or moves sideways more than a bead width (D121).
- **Now:** "Seam steps up at 20 mm and shifts sideways between 15 and 150 mm", or either part alone
- **Proposed:** keep
- **Why:** plain, says where, and reads well with one part or both.

Mark: [ ] proposed  [ ] current  [ ] other: …

### W18 · A Pattern whose drawing is gone

- **Where:** the warnings list · `core/checks.js:313`
- **Means:** as W5.
- **Now:** "A pattern in this design isn't available, so it prints plain"
- **Proposed:** "The Pattern's drawing is missing, so the wall prints plain"
- **Why:** "it" could be the pot; this says what is missing, matches W5, and has the capital P of the other warnings.

Mark: [ ] proposed  [ ] current  [ ] other: …

### W19 · A Morph whose picture is gone

- **Where:** the warnings list, and in Print an error that stops the export · `core/checks.js:316`, `core/checks.js:396`
- **Means:** the Morph is made from a picture this device doesn't have, so the wall shows plain and nothing can be exported.
- **Now:** "An image pattern is missing on this device"
- **Proposed:** "The Morph's picture isn't on this device"
- **Why:** a picture is only ever a Morph's now; there is no image pattern.

Mark: [ ] proposed  [ ] current  [ ] other: …

### W20 · "Bead resting"

- **Where:** the rules card, under Overhang · `ui/rules.js:24–25`, the label also `core/fields.js:94`
- **Means:** the share of a bead's width that must rest on the bead below; it sets how far the pot may lean.
- **Now:** label "Bead resting", 25 %; line "How much of a bead must lie on the one below · leans up to 50°"
- **Proposed:** keep
- **Why:** with its line it says what it is and what it does to the lean.

Mark: [ ] proposed  [ ] current  [ ] other: …

### W21 · Bead support's passing line

- **Where:** the rules card, when nothing bridges too far · `ui/rules.js:30`
- **Means:** no run of the Pattern hangs free for more than three bead widths.
- **Now:** "The Pattern bridges nowhere"
- **Proposed:** "No bridge longer than three bead widths"
- **Why:** short bridges are allowed since D115, so "nowhere" isn't true of every pot that passes. Goes with W14.

Mark: [ ] proposed  [ ] current  [ ] other: …

### W22 · "Bridge from"

- **Where:** the rules card, under Bead support · `ui/rules.js:31`, the label also `core/fields.js:95`
- **Means:** how far off the bead below, as a share of a bead width, a bead of the Pattern counts as hanging free (70 %).
- **Now:** label "Bridge from", 70 %; line "How far a bead of the Pattern may sit off the one below, of a bead width, before it hangs free; past three bead widths along the path it bridges"
- **Proposed:** label "Hangs free from"; line "A bead of the Pattern this far off the one below, of a bead width, hangs free; hanging free for more than three bead widths along the path warns"
- **Why:** "Bridge from" reads as where a bridge starts, while the setting says when a bead hangs free.

Mark: [ ] proposed  [ ] current  [ ] other: …

### W23 · Fineness' passing line

- **Where:** the rules card, when nothing is too fine · `ui/rules.js:35`
- **Means:** no place on the wall curves tighter than Tightest curve.
- **Now:** "Nothing finer than the bead can print"
- **Proposed:** "No curve too tight for the bead"
- **Why:** the check reads the whole wall, not only the Pattern (W16).

Mark: [ ] proposed  [ ] current  [ ] other: …

### W24 · Tightest curve's line

- **Where:** the rules card, under Fineness · `ui/rules.js:36`, the label also `core/fields.js:96`
- **Means:** the smallest radius a curve of the wall may have, as a share of a bead width (50 %).
- **Now:** label "Tightest curve", 50 %; line "Its radius, of a bead width"
- **Proposed:** label keep; line "The radius of the tightest curve the wall may have, of a bead width"
- **Why:** "Its" points at nothing before it.

Mark: [ ] proposed  [ ] current  [ ] other: …

---

## History

The history card on a desk and the full list on a phone, with the lines under each step.

### W25 · Clear

- **Where:** the history card's head, and on a phone the full list's head · `ui/history.js:62`
- **Means:** clears the history (D128).
- **Now:** "Clear" (on hover and for a screen reader "Clear history")
- **Proposed:** keep
- **Why:** short on the card's head, and the hover says the rest.

Mark: [ ] proposed  [ ] current  [ ] other: …

### W26 · Clearing: the question

- **Where:** the dialog Clear opens · `ui/history.js:207–209`, Cancel `ui/ask.js:54`
- **Means:** asks before every step goes but the pot you have now, in the other open tabs too, for good.
- **Now:** title "Clear the history?"; text "Every step goes except the pot you have now. Your saved designs stay."; buttons "Clear history" and "Cancel"
- **Proposed:** text "Every step goes except the pot you have now, in your other open tabs too, and can't be brought back. Your saved designs stay."; title and buttons keep
- **Why:** says the two things the dialog can't show: the other tabs lose their steps too, and there is no undo (D128).

Mark: [ ] proposed  [ ] current  [ ] other: …

### W27 · The lines for a share

- **Where:** the history's lines, and the AI's `applied` · `core/changes.js:85–94`, labels from `core/fields.js`
- **Means:** a setting the panel shows in % changed.
- **Now:** "Bead resting 0.25 → 0.3" · "Bridge from 0.7 → 0.8" · "Tightest curve 0.5 → 0.6" · "Corner rounding 0 → 0.3" · "Fade amount 1 → 0.5" · "Irregularity 0.5 → 0.6"
- **Proposed:** "Bead resting 25 → 30 %" · "Bridge from 70 → 80 %" · "Tightest curve 50 → 60 %" · "Corner rounding 0 → 30 %" · "Fade amount 100 → 50 %" · "Irregularity 50 → 60 %"
- **Why:** the panel shows these in %; an AI reads % as well as the design's 0.3. The labels follow W22.

Mark: [ ] proposed  [ ] current  [ ] other: …

### W28 · The line for Depth, in Shape

- **Where:** the history's lines, and the AI's `applied` · `core/changes.js:85–94`, label `core/fields.js:46`
- **Means:** the pot's depth, front to back, changed; the design keeps it as a share of the width.
- **Now:** "Depth 1 → 0.8"
- **Proposed:** "Depth 124 → 99.2 mm", as Shape's Depth field shows it
- **Why:** Shape's Depth is in mm, and "1 → 0.8" means nothing to a person; an AI sets this Depth in mm too (`size.depth_mm`).

Mark: [ ] proposed  [ ] current  [ ] other: …

### W29 · "Pattern drawing edited"

- **Where:** the history's lines, and the AI's `applied` · `core/changes.js:134`
- **Means:** the Pattern's own drawing changed, in the editor or sent again by an AI.
- **Now:** "Pattern drawing edited"
- **Proposed:** keep
- **Why:** plain. #52 (open) would make a refused one read "Pattern removed".

Mark: [ ] proposed  [ ] current  [ ] other: …

### W30 · "Morph map added", "Morph map edited"

- **Where:** the history's lines, and the AI's `applied` · `core/changes.js:146`
- **Means:** an AI sent a map of its own, new or again (D116).
- **Now:** "Morph map added" · "Morph map edited"
- **Proposed:** keep
- **Why:** plain, and they read like W29.

Mark: [ ] proposed  [ ] current  [ ] other: …

### W31 · "Morph map removed"

- **Where:** the history's lines, and the AI's `applied` · `core/changes.js:151`
- **Means:** a map of your own went from the design: it was sent again and refused (D116).
- **Now:** "Morph map removed", beside "Morph removed" when the Morph used it
- **Proposed:** keep
- **Why:** plain, and the line beside it says the Morph went too.

Mark: [ ] proposed  [ ] current  [ ] other: …

---

## The AI's guide and answers

What an AI reads, in that order: the tool descriptions, `get_guide`, then the answers. It may be technical, but it must be exact.

### W32 · `done`

- **Where:** change_design, the description of `done` · `server/tools.js:160`
- **Means:** ends the AI's round of changes, which is one step in the person's history.
- **Now:** "true when this round of changes is finished. Default: false."
- **Proposed:** "true with the last change of a round: it closes your step in the person's history. If that change has gone out already, send changes {} with done: true. Default: false."
- **Why:** a fresh AI didn't know what an empty change with done: true does: it changes nothing (`applied: []`) and closes the step (`server/room.js:385–393`).

Mark: [ ] proposed  [ ] current  [ ] other: …

### W33 · `summary`

- **Where:** change_design, the description of `summary` · `server/tools.js:159`
- **Means:** the line the person sees for the AI's step.
- **Now:** "One line in your words: what this change does."
- **Proposed:** "One line in your words: what this change does. Your step in the person's history shows the latest one."
- **Why:** a round's step takes its latest summary (`store/room-sync.js:169`), so the last one should say what the whole round did.

Mark: [ ] proposed  [ ] current  [ ] other: …

### W34 · How to work, 2: rounds

- **Where:** get_guide, howToWork · `core/guide.js:36`
- **Means:** start from a preset, change only what is needed, close a round.
- **Now:**
  > start_design from the preset closest to what they want, then change_design with only the fields you want to change. Send done: true when a round of changes is finished.
- **Proposed:**
  > start_design from the preset closest to what they want, then change_design with only the fields you want to change. Changes you send within ten seconds of each other, with no one else's in between, are one step in the person's history, under your latest summary; send done: true with the last one. If it has gone out already, send changes {} with done: true and a summary for the round: that changes nothing (applied is []) and closes the step.
- **Why:** says what a round is (`QUIET_MS`, `core/wire.js:20`), and answers the fresh AI's question about an empty change with done: true. Goes with W32.

Mark: [ ] proposed  [ ] current  [ ] other: …

### W35 · How to work, 3: the bridge

- **Where:** get_guide, howToWork, the line's last sentence · `core/guide.js:37`
- **Means:** what the bridge warning means, and how to fix it.
- **Now:**
  > A Pattern bridges where its beads hang free of the beads below for more than three bead widths along the path: make it shallower, or let its rows step less from one to the next.
- **Proposed:**
  > The warning "Pattern bridges too far" means the Pattern's beads hang free of the beads below for more than three bead widths along the path: make it shallower, or let its rows step less from one to the next.
- **Why:** goes with W14: a Pattern may bridge a little, and only a long bridge warns.

Mark: [ ] proposed  [ ] current  [ ] other: …

### W36 · How to work, 6: numbers

- **Where:** get_guide, howToWork · `core/guide.js:40`
- **Means:** what `numbers` holds, and which grid to draw to.
- **Now:**
  > Every answer with a pot has numbers: what the limits come to for this pot's bead and layers (how far it may lean, the deepest Pattern, the spacing range), its layers, and its grid (points round × layers, and the size of one cell in mm). With a Pattern, numbers.pattern is the Pattern's own grid. Draw to those sizes. Where the wall is too slim for the depth you set, the Pattern holds back by itself there, so no bead comes under two bead widths from the middle: numbers.pattern.lessDeep says where ("Less deep at 120–160 mm"), and is empty where it keeps its depth.
- **Proposed:**
  > Every answer with a pot has numbers: what the limits come to for this pot's bead and layers (how far it may lean, the deepest Pattern, the spacing range), its layers, and numbers.grid, the whole wall at one point round per bead width, the spacing a new Pattern starts at. With a Pattern, numbers.pattern is the grid it prints on, and the one to draw to: its tile goes round a whole number of times (tilesRound), so its points round are tilesRound × tileColumns, not numbers.grid's, and its cell is pattern.density.spacingMm fitted to that. Where the wall is too slim for the depth you set, the Pattern holds back by itself there, so no bead comes under two bead widths from the middle: numbers.pattern.lessDeep says where ("Less deep at 120–160 mm"), and is empty where it keeps its depth.
- **Why:** a fresh AI couldn't tell why the two grids' points round differ: 36 against 35 with a tile 5 cells wide on the Classic vase. The quote follows W4.

Mark: [ ] proposed  [ ] current  [ ] other: …

### W37 · How to work, 10: the pictures

- **Where:** get_guide, howToWork, the line's last sentence · `core/guide.js:44`
- **Means:** how warnings show in the pictures.
- **Now:**
  > Places that warn are in a strong colour and notes in a pale one, with a key; a pot with no warning and no note has no colour.
- **Proposed:**
  > Places that warn are coloured, red for an error and orange for a warning, with a key that names them; a pot with no warning has no colour.
- **Why:** since D115 no check of the pot is a note, so the pale colour never shows.

Mark: [ ] proposed  [ ] current  [ ] other: …

### W38 · The example "all the way up"

- **Where:** get_guide, examples · `core/guide.js:69–77`
- **Means:** a drawing of the AI's own, on the Classic vase.
- **Now:** ask "Diagonal steps I drew myself, all the way up"; changes `pattern: { drawing: 'user:steps', depthMm: 3, density: { spacingMm: 8 } }`. The Pattern gets the starting range: wall layers 3 to 32 of 34, 10–160 mm of the 170 mm pot.
- **Proposed:** the same, with `fromLayer: 1, toLayer: 34` in `pattern`, and the comment "All the way up: wall layer 1 to numbers.wallLayers (34 on the Classic vase)."
- **Why:** the example says all the way up and stops 10 mm short at both ends. Checked: no correction and no warning, and the tile goes 8.5 times up.

Mark: [ ] proposed  [ ] current  [ ] other: …

### W39 · Drawings, 1: the tile

- **Where:** get_guide, drawings.how · `core/guide.js:103`
- **Means:** how a drawing becomes the Pattern.
- **Now:**
  > A Pattern repeats a drawing: a small tile of cells. One row of the tile prints as one layer, one cell as one point round the pot. The tile repeats round the pot and up its height.
- **Proposed:**
  > A Pattern repeats a drawing: a small tile of cells. One row of the tile prints as one layer, one cell as one point round the pot. Round the pot the tile goes a whole number of times: Vasecreator fits the spacing so that it does, so a tile of any width fits. Up the pot its bottom row lies on pattern.fromLayer and it repeats to pattern.toLayer, where the last repeat is cut short if the rows don't fit a whole number of times.
- **Why:** answers the fresh AI's "a tile that doesn't divide": round the pot it always does, and up the pot it is cut at To. The tile repeats from From to To, not up the height.

Mark: [ ] proposed  [ ] current  [ ] other: …

### W40 · Drawings, 6: a cell's size

- **Where:** get_guide, drawings.how · `core/guide.js:108`
- **Means:** how big a cell prints.
- **Now:**
  > A cell is as wide as pattern.density.spacingMm and as high as layers.layerHeightMm, so it is seldom square: 8 mm wide and 5 mm high on the standards. numbers.grid and numbers.pattern in every answer give the pot's own sizes. Draw with that in mind, or a circle prints as an oval.
- **Proposed:**
  > A cell is about pattern.density.spacingMm wide, fitted so the tile goes round a whole number of times, and layers.layerHeightMm high, so it is seldom square: about 8 mm wide and 5 mm high on the standards. numbers.pattern.cellMm gives this pot's own, on the average layer and on the narrowest and widest; before there is a Pattern, numbers.grid is close. Draw with that in mind, or a circle prints as an oval.
- **Why:** the width is fitted (8.13 mm for 8 on the Classic vase) and changes with the layer (5.31 to 10.83 mm there), and numbers.pattern is only there with a Pattern.

Mark: [ ] proposed  [ ] current  [ ] other: …

### W41 · Drawings: the other lines and the example

- **Where:** get_guide, drawings · `core/guide.js:104–107`, `core/guide.js:109–111`, `core/guide.js:113–118`
- **Means:** where a drawing goes ("user:"), its rows top row first, at most 64 cells a side and what happens to one that is refused, the tile meeting itself, keeping it printable, Sits, the pictures afterwards, and the example with the form it is kept in.
- **Now:** seven lines and the example, as at those lines.
- **Proposed:** keep
- **Why:** each checked against the code; the refusal example matches the reason an AI gets ("row 3 has 5 cells, the others have 6").

Mark: [ ] proposed  [ ] current  [ ] other: …

### W42 · Maps: all 13 lines and the example

- **Where:** get_guide, maps · `core/guide.js:124–136`, `core/guide.js:138–142`
- **Means:** how an AI writes a Morph map of its own (D116).
- **Now:** as at those lines.
- **Proposed:** keep
- **Why:** checked: the starting Strength, Softness and Blend (6, 24, 0.8), angle 0 at "right", the 2.66 mm rows on the Classic vase, the refusal example and the 32 entries all match the code.

Mark: [ ] proposed  [ ] current  [ ] other: …

### W43 · Limit notes: the two seam styles

- **Where:** get_guide, limitNotes · `core/guide.js:165–166`
- **Means:** where each wall layer ends with Planar and with Spiral ends, which From and To depend on (D129).
- **Now:** "With layers.seam.style planar, the standard, every wall layer climbs one layer height over the seam ramp and is level at its own top, … the top layer climbs to the rim and stops 2 bead widths before the seam (with two walls, its inner loop)." and "With spiralEnds the wall climbs to the rim as a slicer's vase mode does: … the top layer, level at the rim, thins to nothing." (in full at those lines)
- **Proposed:** keep
- **Why:** true of the toolpath (`TOP_STOP_BEADS` is 2, `core/toolpath.js:107`).

Mark: [ ] proposed  [ ] current  [ ] other: …

### W44 · Tightest curve, in the schema

- **Where:** get_guide's schema, `rules.curveRatio` · `core/fields.js:96`
- **Means:** what the fineness rule measures.
- **Now:** "The tightest curve the Pattern may have, as a share of a bead width."
- **Proposed:** "The tightest curve the wall may have, its radius as a share of a bead width; a Pattern, a Morph or a sharp corner can go past it."
- **Why:** the check reads the whole wall, with a Pattern or without (W16).

Mark: [ ] proposed  [ ] current  [ ] other: …

### W45 · `numbers.grid.text`

- **Where:** every answer with a pot · `core/numbers.js:51`, `core/numbers.js:71`
- **Means:** the whole wall at one point round per bead width.
- **Now:** "36 points round × 34 layers; one cell is 8.03 mm round × 5 mm high" (the Classic vase)
- **Proposed:** "The whole wall at one point per bead width: 36 points round × 34 wall layers; one cell is 8.03 mm round × 5 mm high"
- **Why:** says what this grid is, and that its layers are the wall's (`numbers.wallLayers`), not `numbers.layers`.

Mark: [ ] proposed  [ ] current  [ ] other: …

### W46 · `numbers.pattern.text`

- **Where:** every answer with a Pattern · `core/numbers.js:91`
- **Means:** the grid the Pattern prints on.
- **Now:** "36 points round × 30 layers; one cell is 8.13 mm round × 5 mm high; the tile (4 × 4 cells) goes 9 times round and 7.5 times up" (the example of W38, as it is)
- **Proposed:** "Wall layers 3 to 32: 36 points round × 30 layers; one cell is 8.13 mm round on the average layer (5.31 to 10.83 mm) × 5 mm high; the tile (4 × 4 cells) goes 9 times round and 7.5 times up, from its bottom row on layer 3, the last time cut short at layer 32", the last part only when the times up aren't whole
- **Why:** names the layers, says that a cell's width changes with the layer, as `numbers.morphMap.text` does, and what "7.5 times up" means.

Mark: [ ] proposed  [ ] current  [ ] other: …

### W47 · `numbers.morphMap.text`, before a map of your own

- **Where:** every answer with a pot · `core/numbers.js:127`
- **Means:** what a map of your own would be stretched over.
- **Now:** "A map of your own goes once round, 289.15 mm on the average layer (191.23 to 389.81 mm), and 170 mm up from the foot to the rim; at most 64 levels a side"
- **Proposed:** keep
- **Why:** exact, in mm, as the maps lines read.

Mark: [ ] proposed  [ ] current  [ ] other: …

### W48 · `numbers.morphMap.text`, with a map of your own

- **Where:** every answer with a map of your own · `core/numbers.js:138`
- **Means:** the map's size, and one level's.
- **Now:** "8 × 4 levels, once round and from the foot to the rim; one level is 36.14 mm round on the average layer (23.9 to 48.73 mm) × 42.5 mm high" (the guide's four lobes)
- **Proposed:** keep
- **Why:** exact, and in the order of W47.

Mark: [ ] proposed  [ ] current  [ ] other: …

### W49 · Why a drawing is refused

- **Where:** the corrections, after "made nothing:" · `core/patterns.js:85–146`, `core/design.js:243`
- **Means:** what is wrong with a drawing an AI sent; it is dropped.
- **Now**, for example:
  > row 3 has 5 cells, the others have 6 · row 1 has 3 cells, row 2 has 4: every row needs the same number · only + 0 - are cells: row 2 has "x" · columns is 5, but the rows have 4 cells: leave columns out · a drawing of your own goes under an id that starts with "user:"

  and the others at those lines.
- **Proposed:** keep
- **Why:** each names the row or the field and says what to do, in the guide's words.

Mark: [ ] proposed  [ ] current  [ ] other: …

### W50 · Why a map is refused

- **Where:** the corrections, after "made nothing:" · `core/morph.js:110–134`, `core/design.js:238`, `core/design.js:247`, `core/design.js:255`
- **Means:** what is wrong with a map an AI sent; it is dropped, and the Morph that names it with it.
- **Now**, for example:
  > row 3 has 3 levels, the others have 4 · only digits 0 to 9 are levels: row 2 has "a" · a map of your own goes under an id that starts with "map:" · a map of your own is { "kind": "levels", "name": …, "rows": [...] }

  and the others at those lines.
- **Proposed:** keep
- **Why:** as W49, the same shape for maps.

Mark: [ ] proposed  [ ] current  [ ] other: …

### W51 · An entry of an unknown kind

- **Where:** the corrections · `core/design.js:256`
- **Means:** an entry of assets, under an id that isn't "map:", whose kind is neither a drawing's nor an image's.
- **Now:**
  > kind must be "recipe" (a drawing of your own)
- **Proposed:**
  > kind is "recipe" for a drawing of your own, under "user:", or "levels" for a map of your own, under "map:"
- **Why:** an AI that meant a map but got its id or its kind wrong hears only of drawings.

Mark: [ ] proposed  [ ] current  [ ] other: …

### W52 · A Morph whose map was refused

- **Where:** the corrections, the Morph's · `core/corrections.js:131`
- **Means:** the map the Morph names was sent and refused, so the Morph went too (D116).
- **Now:** "its map was refused; the correction at assets.map:four-lobes says why"
- **Proposed:** "its map was refused, so the Morph went with it; the correction for Drawings, maps and images says why"
- **Why:** the AI never sees "assets.map:…": each correction reaches it as a line, and the map's starts "Asked Drawings, maps and images {…}", without its id (`core/corrections.js:208–212`). Putting the id in that line is a code fix, for later.

Mark: [ ] proposed  [ ] current  [ ] other: …

### W53 · A Morph naming a map never sent

- **Where:** the corrections · `core/corrections.js:132`
- **Means:** the Morph names a map of your own that isn't in assets.
- **Now:** "a map of your own needs its levels in assets under the same id"
- **Proposed:** keep
- **Why:** says what to send, and where.

Mark: [ ] proposed  [ ] current  [ ] other: …

### W54 · A full design

- **Where:** the corrections · `core/corrections.js:169`
- **Means:** the design already holds as many drawings, maps and images as it can.
- **Now:** "at most 32 drawings, maps and images"
- **Proposed:** keep
- **Why:** exact, and the maps lines say they stay in the design.

Mark: [ ] proposed  [ ] current  [ ] other: …

### W55 · A map of your own, repeated

- **Where:** the corrections · `core/corrections.js:80`
- **Means:** form.morph.repeats was set for a map of your own, which goes round once.
- **Now:** "a map of your own goes once round the pot"
- **Proposed:** keep
- **Why:** plain and exact.

Mark: [ ] proposed  [ ] current  [ ] other: …

### W56 · "Drawings, maps and images"

- **Where:** the corrections ("Asked Drawings, maps and images {…}") and the schema · `core/fields.js:112`
- **Means:** the design's assets, by the name people and AIs read.
- **Now:** "Drawings, maps and images"
- **Proposed:** keep
- **Why:** names the three things it holds; an image comes from the app, for a Morph.

Mark: [ ] proposed  [ ] current  [ ] other: …

---

## Pictures

What get_picture draws, and the words said with each picture. Front is the picture an AI gets when it names none.

### W57 · The pot views' titles

- **Where:** the top line of each pot picture · `core/picture.js:42–45`
- **Means:** which view this is.
- **Now:** "Front" · "Side, a quarter turn: the front on the left" · "From above: the front at the bottom" · "Three-quarter: from the front right, above"
- **Proposed:** keep
- **Why:** each checked against the view drawn.

Mark: [ ] proposed  [ ] current  [ ] other: …

### W58 · The rulers line on a picture

- **Where:** the second line of each pot picture · `core/picture.js:312`
- **Means:** what the rulers measure.
- **Now:** "Rulers: mm to the outside of the clay"
- **Proposed:** keep
- **Why:** true; the AI's pictures may name the clay, as they aren't the design view.

Mark: [ ] proposed  [ ] current  [ ] other: …

### W59 · The pot views' captions

- **Where:** said with each pot picture · `server/tools.js:37–40`
- **Means:** where the view is taken from.
- **Now:** "The pot from the front, shaded." · "The pot from its right side, a quarter turn from the front: the front is on the left." · "The pot from above: the front is at the bottom." · "The pot from the front right, a little above."
- **Proposed:** keep
- **Why:** they match the views and their titles.

Mark: [ ] proposed  [ ] current  [ ] other: …

### W60 · The rulers sentence

- **Where:** said once with any picture that has rulers · `server/tools.js:46`
- **Means:** what the rulers measure, against the design's numbers.
- **Now:** "The rulers are in mm and measure the outside of the clay, as size in the answers does: the height from the bed, across from the pot's axis. The nozzle path (the r of form.profile.knots) is half a bead width inside it. In the three-quarter view the height ruler holds only at the axis."
- **Proposed:** keep
- **Why:** exact.

Mark: [ ] proposed  [ ] current  [ ] other: …

### W61 · The key's words

- **Where:** the key under a picture's title, one line per colour · `core/picture.js:60–74`, `core/picture.js:212`
- **Means:** which warnings the coloured places are.
- **Now:** "Error: off the printer"; "Warning: leans too far, too narrow, too fine to print, the Pattern bridges, seam steps or shifts", each named only when it shows. ("Note", pale blue, is used by no check now.)
- **Proposed:** "the Pattern bridges" becomes "the Pattern bridges too far"; the rest keep
- **Why:** goes with W14; "too fine to print" fits both W15 and W16.

Mark: [ ] proposed  [ ] current  [ ] other: …

### W62 · The wall's caption

- **Where:** said with the wall picture · `server/tools.js:41`
- **Means:** how to read the wall rolled out.
- **Now:**
  > The wall rolled out flat: round the pot from left to right as seen from outside (the back at both ends, the front in the middle), the height from bottom to top. Dark is in, light is out of the same pot without its Pattern and Morph, so the whole Pattern and Morph show at once. The dashed line is the seam.
- **Proposed:** the same, followed by:
  > In a strip just right of the seam, layers.seam.rampPoints cells of a Pattern wide, each layer climbs to its own height and a Pattern's row blends in from the row below, so the Pattern leans and its greys mix there: that is how it prints. With layers.seam.style planar, the gap at the rim just left of the seam is where the top layer stops, two bead widths short of it.
- **Why:** the fresh AI asked about the paler strip beside the seam: it is the seam's ramp (D60, D67). The gap at the rim is Planar's (D129).

Mark: [ ] proposed  [ ] current  [ ] other: …

### W63 · The wall's title

- **Where:** the top line of the wall picture · `core/picture.js:446`
- **Means:** what the picture is.
- **Now:** "The wall rolled out, as seen from outside. Rulers in mm"
- **Proposed:** keep
- **Why:** short, and the caption (W62) says the rest.

Mark: [ ] proposed  [ ] current  [ ] other: …

### W64 · The wall's key

- **Where:** the second line of the wall picture, around a bar from dark to light · `core/picture.js:451–456`
- **Means:** the greys' scale: the bar's dark end is the furthest in, its light end the furthest out, and its middle, at a tick, the plain wall.
- **Now:** "In [bar] out, 3.5 mm at the ends; the plain wall in the middle" (the example of W38)
- **Proposed:** "In [bar] Out, 3.5 mm each way; mid grey, at the tick, is the plain wall"
- **Why:** "at the ends" and "in the middle" read as the wall's, not the bar's. The 3.5 is a slip: the example goes 3 mm in, and a float hair over 3 rounds up to the next half mm (`core/picture.js:661–665`); a code fix, for later.

Mark: [ ] proposed  [ ] current  [ ] other: …

### W65 · A plain wall

- **Where:** the second line of the wall picture, in place of the key · `core/picture.js:458`
- **Means:** there is nothing to show in greys.
- **Now:** "No Pattern or Morph: the wall is plain"
- **Proposed:** "Plain: nothing goes in or out by half a mm or more"
- **Why:** it also shows for a Pattern or a Morph under half a mm (checked with a 0.2 mm Pattern), where "No Pattern or Morph" isn't true.

Mark: [ ] proposed  [ ] current  [ ] other: …

### W66 · The wall's places

- **Where:** under the wall picture · `core/picture.js:439`
- **Means:** which side of the pot each part of the strip is.
- **Now:** "back" · "left" · "front" · "right" · "back"
- **Proposed:** keep
- **Why:** they match the guide's angle 0 at "right", three quarters across.

Mark: [ ] proposed  [ ] current  [ ] other: …

### W67 · The pattern picture's caption

- **Where:** said with the pattern picture · `server/tools.js:42`
- **Means:** how to read the drawing's greys.
- **Now:**
  > The Pattern's drawing as Vasecreator reads it, top row at the top, the tile twice across and twice up: lightest is "+" (out), mid grey is "0" (flat), darkest is "-" (in), as in the app and the wall picture. Dark grey lines, darker than "-", part the cells.
- **Proposed:**
  > The Pattern's drawing as Vasecreator reads it, top row at the top, the tile twice across and twice up: near white is "+" (out), light grey is "0" (flat) and mid grey is "-" (in), as in the app's drawing editor; darker grey lines part the cells. The wall picture has its own scale, with the plain wall mid grey, so a cell's grey there depends on pattern.sits.
- **Why:** "0" is light grey and "-" mid grey (212 and 158 of 255, `core/picture.js:499`), and the wall picture doesn't use these greys.

Mark: [ ] proposed  [ ] current  [ ] other: …

---

## Downloads

Print › Export, and the files it makes.

### W68 · For CAD's hint

- **Where:** Print › Export, under "For CAD" · `ui/print.js:24–26`
- **Means:** what the Toolpath and the Solid are, and that the Solid isn't the print (D123).
- **Now:**
  > Toolpath: the whole nozzle path as one continuous line in mm, in print order. Opens in Rhino, Grasshopper and most CAD programs. Solid: a closed mesh of the finished pot, for CAD and renders; with two walls it is solid between them. It is not the print: a slicer would make its own path from it, and the G-code is the print.
- **Proposed:**
  > Toolpath: the whole nozzle path as one continuous line in mm, in print order. Opens in Rhino, Grasshopper and most CAD programs. Solid: a closed mesh of the finished pot, for CAD and renders; with two walls it is solid between them. The solid is not the print: a slicer would make its own path from it. The G-code is the print.
- **Why:** "It is not the print" can be read as both files, while the toolpath is the print's own path.

Mark: [ ] proposed  [ ] current  [ ] other: …

### W69 · The STL's header

- **Where:** the first 80 bytes of the Solid's STL file · `core/cad.js:408`, `core/cad.js:424`
- **Means:** what the file is, for whoever opens it.
- **Now:** "Vasecreator solid in mm, for CAD and renders, not a print path: Classic vase", cut at 80 characters
- **Proposed:** keep
- **Why:** says what W68 says, in the room there is.

Mark: [ ] proposed  [ ] current  [ ] other: …

### W70 · The DXF's comment

- **Where:** the Toolpath DXF's first line, a comment · `core/cad.js:54`
- **Means:** what the file is, and its units.
- **Now:** "Classic vase, toolpath from Vasecreator, millimetres"
- **Proposed:** keep
- **Why:** plain, and it names the units.

Mark: [ ] proposed  [ ] current  [ ] other: …

---

## Not in this review

- **Words you chose:** the warnings in the brainstorm's §11 ("Leans past 50° between 96 and 110 mm", "Too narrow for the bead at 142 mm", "Doesn't fit the printer bed", "Layer height is unusual for this bead"), the Pattern's range line and its layers (D111, D125), Slant's words (D126) and the AI's question about the base (D104).
- **Other drafts,** each a page or a card best read whole, and none of them in #31's list: co-design's card, notices and step words (`ui/codesign-words.js`); the questions an AI asks and how it asks them (`core/questions.js`); the listings, the pages, privacy and terms (`core/discovery.js`, `core/discovery-words.js`, `core/discovery-pages.js`); the server's instructions and the other tool descriptions and refusals (`core/guide.js:32`, `server/tools.js`); the printer's settings, a draft not tested on a printer (D4). Each can have a review of its own.
- **Code, not words:** two slips found on the way, for the later task: the wall key's 3.5 for a 3 mm Pattern (W64), and the asset's correction line without its id (W52). Three open fixes touch texts here: #52 (W5, W18, W29), #53 (an AI's change of the name alone answers `applied: []`) and #54 (W12).
- **Places that repeat a reviewed text** and still had the old words follow it since 2026-12-23 (D154, guide version 13, so D150's build takes 14): the schema's words for `layers.seam.style` (W7, W8) and `rules.supportRatio` (W22) in `core/fields.js`, get_picture's description in `server/tools.js` (W37), and the correction of a Pattern whose drawing was refused in `core/corrections.js` (W52).
