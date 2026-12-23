# Vasecreator v2: a Morph generator (Waves and Bumps)

- **Date:** 2026-12-21
- **Status:** Decided with the owner in a brainstorm on 2026-12-21, on GitHub issue #22: D141–D153 in [`v2-design-brainstorm.md`](v2-design-brainstorm.md) §3. Not built. This is the input for a build.
- **Builds on:** the Morph (D23, [`v2-design-brainstorm.md`](v2-design-brainstorm.md) §9.6), Facets (D69, [`v2-recreate-vases.md`](v2-recreate-vases.md) §3), a map of your own (D116), the phone dock ([`v2-mobile-stage.md`](v2-mobile-stage.md), M3–M6), co-design (D88–D100, C79) and the AI's limits (D110).
- **Research:** [Morph forms for 3D-printed clay pots](../research/morph-forms.md). It covers the starting points, what prints on an 8 mm bead, and the forms that need a map of your own. Its numbers come from the app's own checks run on a stand-in for §4.5.
- **Issues:** #59 was a bug: the end of the seam's ramp warned when a layer has more points. It was fixed before this build, on 2026-12-23 (§9). #60 is the levels editor (D151).
- **My calls:** MG1–MG5 (§13), for the owner to check.
- **Code:** paths are relative to the repository root.

---

## 1. The goal, in the owner's words

> More morph settings should be included.
> More general morph options and a morph generator. Especially an AI could be good at this.

The owner's notes on #22, 2026-11-30.

## 2. The Morph today

A Morph pushes the whole wall in and out, in mm, before the Pattern goes on: big forms such as lobes, a lean or a waist (D23). It is a part of Shape. You pick one map from a list: one of six built-in maps, an uploaded image, or a map of your own that an AI wrote (D116). It has four numbers: Strength (the largest push), Softness (a blur in mm), Repeats round, and Blend.

Each built-in map is one fixed formula (`core/morph.js`, `SHAPES`). In it, x runs round the pot in whole repeats, and v runs from 0 at the foot to 1 at the rim.

| Map | Formula | What it makes |
|---|---|---|
| Lobes | cos 2πx | waves round |
| Lean | cos 2πx · v | waves that grow from nothing at the foot; one repeat leans the pot |
| Waist | −sin² πv | the wall pulled in at mid-height |
| Swirl | cos 2π(x + v/2) | waves that turn half a wave from the foot to the rim |
| Blobs | five soft bumps a repeat, at fixed places, in and out | blobs |
| Facets | flat faces worked out from the profile (`createFacets`) | facets, with settings of their own |

Two presets use a Morph: the Petal bowl (Lean ×6, 8 mm) and the Drape vase (Swirl ×5, 6 mm). On a phone, Shape's Morph chip shows On or Off; tapping it gives a hint and a button that opens the full sheet.

What the brainstorm found wrong:
- **No map has settings, apart from Facets.** You can't make Lobes sharper, give the waves rings, or keep the rim round.
- **Softness does nothing on the five smooth maps.** It acts only on an image or a map of your own. Facets use it as Edges.
- **Blend only multiplies Strength,** except on Facets. A new Morph starts at Strength 6 × Blend 0.8, so it pushes 4.8 mm.
- **The curvature check blames the Pattern.** It says "Pattern finer than the bead can print" on a pot without a Pattern, when a Morph or a sharp corner causes it.

## 3. What was decided

| # | Decision |
|---|---|
| D141 | **Kinds:** the generator comes in two kinds, **Waves** and **Bumps**. Each shows only its own numbers, and a pot has one kind at a time. Facets, a map of your own and an image stay beside them, and so does Blobs on a pot that has it (D146). |
| D142 | **Waves** has five numbers: **Round**, **Up**, **Swirl**, **Form** (Round, Ridged, Lobed, Pleated, Flat) and **Push** (In and out, Out, In). Round and Up multiply. |
| D143 | **Bumps** has six numbers: **Round**, **Up**, **Size**, **Stagger**, **Irregularity** with **Shuffle**, and **Push**. The bumps are smooth domes and stay round on the wall. |
| D144 | **Shared by every kind but Facets:** **From** and **To** in mm, one **Fade** (only where the range ends inside the pot), and **Grow** (stronger or weaker going up). |
| D145 | **Today's four numbers:** Strength stays. Softness becomes **Edges** on Waves, is hidden on Bumps, and stays a blur on a map or an image. **Blend folds into Strength**, except on Facets. Repeats becomes **Round**. |
| D146 | **Today's maps:** Lobes, Lean, Waist and Swirl become exact Waves settings, so a saved pot prints byte for byte as before. **Blobs stays** a fixed map for the pots that have it. |
| D147 | **Starting points:** fourteen tiles. Today's **Lobes**, **Lean**, **Waist** and **Swirl** come first, then **Melon**, **Fluting**, **Gadroons**, **Bands**, **Quilted**, **Handkerchief**, **Panels**, **Hobnail**, **Pebbles** and **Dents** (§6). A tap gives the tile's numbers **and its own Strength**, and keeps From, To and Fade. |
| D148 | **Facets stays apart,** unchanged. |
| D149 | **The phone dock:** Morph gets **a row of its own**, with a carousel of starting points and a chip for each number. From and To get a **bracket on the pot**, on desktop too. |
| D150 | **An AI** sets the numbers as plain fields, may name a starting point, and writes a map of its own for anything else. The guide gets a Morphs section, and every answer gets `numbers.morph`. |
| D151 | **Keeping a Morph as a map of levels waits for a levels editor,** an issue of its own (#60). Now, a map of your own, an image and Blobs get **Push**. |
| D152 | **The ranges and the numbers a Morph starts at,** as in §4, with the research's three fixes:<br>• Bumps start at Hobnail's numbers.<br>• **Edges** is the tightest radius on the wall itself, and starts at half a bead + 1 mm.<br>• The guide gives Fade's rule of 2.5 × Strength for a strong cut.<br>**Swirl** is typed as Twist is (±180°), and the design holds up to ±1800°, past one turn. |
| D153 | **The curvature warning names its cause:** the Pattern, the Morph, or other curves. The Morph's also covers a Morph too fine for the layers: a wave up shorter than four layers, or a bump less than two layers tall. |

Each is the owner's, on 2026-12-21, given as an answer to a question with a recommendation; the rows in the brainstorm's §3 say which.

## 4. The numbers

The words in quotes are the panel's notes, the builder's to polish. Field names are suggestions; the builder may rename them.

### 4.1 Every kind but Facets (D144, D145, D151)

| Number | Note | Range | A new Morph starts at | Field |
|---|---|---|---|---|
| **Strength** | "The largest push, in or out" | 0–60 mm on the slider, typed up to 180 mm (as now) | the starting point's own, 4–8 mm (§6) | `strengthMm` |
| **Push** | "Where the Morph lies against the outline you drew" | In and out · Out · In | In and out; Out for Bumps | `push`: `both`, `out`, `in` |
| **From** | "Where the Morph starts" | the foot to 10 mm under To | 0 mm, the foot | `fromMm` |
| **To** | "Where it stops" | 10 mm over From to the rim | the rim | `toMm` |
| **Fade** | "How far it takes to fade in above From and out below To" | 0–100 mm | 20 mm | `fadeMm` |
| **Grow** | "Stronger or weaker going up" | −100 % to 100 % | 0 % | `grow`, −1 to 1 |

- **Push.**
  - *In and out:* the outline you drew is the middle, as every map is today.
  - *Out:* the outline is the narrowest; the Morph only stands out.
  - *In:* the outline is the widest, so the width you set stays the outside.

  Strength is the largest push from the outline: with In and out it pushes that far each way, with Out or In that far one way.
- **From and To** are in mm, not layers: the Morph is the form, and the design view speaks in mm (D7, D15). The Pattern's layers are D111's exception, since there a row is a layer. A new height scales them, as it scales the profile points. They get a bracket beside the pot (§7).
- **Fade** acts only where the range starts above the foot or stops below the rim. A Morph from the foot runs full from the foot, and one to the rim runs full to the rim. For a round rim, set To below the rim: the Morph fades out over Fade under To, and the wall above To is plain. Where the range is shorter than two fades, each fade takes half of it. Every starting point covers the whole pot, so the 20 mm does nothing until the range is narrowed, and then the Morph starts with a soft edge, not a step.

  20 mm softens a cut of up to about 8 mm of Strength. A stronger cut needs a Fade of about 2.5 × Strength, or the lean check warns (D152, the research's §2.2). The guide and Fade's note say so. Fade doesn't follow Strength by itself.
- **Grow** is linear from the bottom of the range to the top: 100 % grows from nothing at From to full at To (today's Lean); −100 % the reverse; 50 % from half to full.

### 4.2 Waves (D142)

| Number | Note | Range | Starts at | Field |
|---|---|---|---|---|
| **Round** | "Waves round the pot, whole so they meet" | 0–48 | 4 | `waves.round` |
| **Up** | "Waves from From to To" | 0–12, in halves | 0 | `waves.up` |
| **Swirl** | "How far the waves turn from From to To" | −180° to 180°, on the slider in steps of 5° and typed, as Twist (D107, D119). The design holds up to ±1800° (D152) | 0° | `waves.swirlDeg` |
| **Form** | the shape of one wave | Round · Ridged · Lobed · Pleated · Flat | Round | `waves.form` |
| **Edges** | "Rounds the sharp creases, in mm" | 0–50 mm; shown for Ridged, Lobed, Pleated and Flat | half the bead width + 1 mm (5 mm on the 8 mm bead) | `softnessMm`, as on Facets |

Waves starts as Lobes (§6): these starts, Push In and out, and 5 mm.

- **Round and Up multiply,** so both together make a quilted grid. Round 0 gives rings only; Up 0 gives waves round only. Round 0 with Up 0 is a plain push over the range: with In and out or Out, one raised band, a girdle. With In it pushes nothing, since every crest lies on the outline; Up 1 with In over a short range pulls a band in, as Waist does over the whole pot. It stays allowed.
- **Up in halves:** a whole number of waves puts a crest at both ends of the range; a half puts a crest at one end and a trough at the other.
- **Up's fineness.** A wave up is a bump and a groove, so it needs at least four layers (V5's two layers a bump). That is 20 mm on 5 mm layers, so Up should be at most the range / 20 mm there: 8.5 over the whole Classic vase, 4.5 over the Petal bowl. A finer wave warns as the Morph (§9, D153).
- **Swirl** turns only the Morph. Twist turns the whole pot, the Morph with it.
- **Swirl past one turn** (D152). An AI, a link or a saved pot may hold up to ±1800°, five turns. A few waves round with several turns make a thread, a rope or a coil. Past 180° Swirl shows as it is and can't be typed. The first change lands inside the range, as D119 has it for Twist.
- **The forms,** one wave each:
  - *Round:* soft waves, as today.
  - *Ridged:* sharp crests, round grooves.
  - *Lobed:* round crests, sharp grooves.
  - *Pleated:* sharp crests and grooves, straight sides.
  - *Flat:* flat tops and bottoms, sloped sides.

  Lobed with Push Out is a pumpkin; Ridged with Push In is flutes cut in.
- **Edges** is the tightest radius of a crease on the wall itself, with the pot's own curve counted (D152). An outward crease adds the pot's curve to its own. So a crease rounded to exactly half a bead in the wave alone still turns tighter on the wall: 30 mm from the axis, a crease rounded to 4 mm turns at about 3.5 mm (the research's §5.3).
  - Measured on the wall, Edges of half a bead or more raises no curvature warning from a crease. It starts 1 mm above that.
  - Less is allowed, and warns (§9).

### 4.3 Bumps (D143)

| Number | Note | Range | Starts at | Field |
|---|---|---|---|---|
| **Round** | "Bumps in a ring, whole so they meet" | 1–48 | 10 | `bumps.round` |
| **Up** | "Rings of bumps from From to To" | 1–24 | 6 | `bumps.up` |
| **Size** | "How wide a bump is, as a share of the space to the next one: 100 % and they touch" | 10–100 % | 80 % | `bumps.size`, 0.1 to 1 |
| **Stagger** | "Every other ring shifted half a bump" | on · off | on | `bumps.stagger` |
| **Irregularity** | "How far each bump moves from the grid, and how much its size varies" | 0–100 %, and Shuffle (0–999) | 0 %, Shuffle 1 | `bumps.irregularity`, `bumps.seed` |

Bumps starts as Hobnail (§6): these starts, Push Out, and 4 mm (D152). The start first agreed, 12 × 6 at Size 60 %, makes domes about 16 mm across that print only to about 2 mm, so at 5 mm it warned on all eight presets (the research's §5.3).

- **Bumps are smooth domes, round on the wall.** A bump's width is Size × the shorter of the space round (at its height) and the space up, so bumps get smaller where the pot narrows, as waves do. One ring of 16 makes 16 round bumps, not 16 tall bars.
- **A bump must be big to stand proud.** On an 8 mm bead a bump stands at most about (its width)² / 128 proud, so one 4 mm high is about 23 mm across. Up the pot, a bump must span at least two layers (V5). A smaller one warns as the Morph (§9, D153).
- **Push:** Out gives bumps, In gives dimples, In and out puts every other bump in.
- **Stagger, Irregularity and Shuffle** are Facets' own words (D69).

### 4.4 The other kinds

- **Facets** is unchanged (D69, D148): Facets around (3–24), Rows, Stagger, Irregularity with Shuffle, Round rim, Edges and Blend. It has no Strength and none of the shared numbers.
- **A map of your own** has Strength, Softness (a blur, 0–300 mm, as now), Push, From, To, Fade and Grow. It goes once round (D116), stretched from From to To, its top row at To. Push (D151):
  - *In and out* keeps its average on the outline, as D116 has it.
  - *Out* puts its lowest level on the outline.
  - *In* puts its highest level on the outline.

  Each is read after Softness.
- **An image** has Strength, Softness, Repeats (1–24), Push, From, To, Fade and Grow. Push: In and out keeps mid-grey on the outline, as now; Out puts black on it, so the picture stands out; In puts white on it, so the picture is cut in.
- **Blobs** shows only on a pot that has it (D146). It has Strength, Repeats and the shared numbers, and prints as today at their starting values.

### 4.5 How the push is worked out

For the builder. The words above are the decision; this is one way to meet them.

- **Where.** u is the share of the outline round the pot from angle 0, as today. It follows Twist, and the seam never moves it. Inside the range, t = (z − From) / (To − From): 0 at From, 1 at To. Outside the range the push is 0.
- **The push** in mm at (z, u) is Strength × e(z) × m(u, t). m is the kind's value, −1 to 1. e is the envelope:
  - *Fade in:* a smoothstep from From to From + Fade, where From lies above the foot; else 1.
  - *Fade out:* a smoothstep from To to To − Fade, where To lies below the rim; else 1.
  - *Grow:* with G = Grow / 100, it is 1 − |G| + |G| × t for G ≥ 0, and 1 − |G| + |G| × (1 − t) for G < 0.
  - e is the three multiplied.
- **Waves.** m = P(F(Round × u + Round × Swirl / 360 × t) × F(Up × t)).
  - F is the form: period 1, crest at 0, −1 to 1. Round is cos 2πx. Ridged is 1 − 2|sin πx|. Lobed is 2|cos πx| − 1. Pleated is 1 − 4|x − round(x)|. Flat is clamp(2 cos 2πx, −1, 1). The sharp points are rounded so that the wall's own radius there, the pot's curve included, is at least Edges (D152).
  - P is the Push: In and out leaves w; Out gives (w + 1) / 2; In gives (w − 1) / 2.
  - The exact rounding and Flat's curve are the builder's, within these rules: crest at 0, whole periods, −1 to 1, sharp where named, rounded to Edges.
- **Bumps.**
  - *Grid:* ring j (0 to Up − 1) lies at t = (j + ½) / Up. Bump i (0 to Round − 1) lies at u = i / Round, plus half a space in odd rings with Stagger.
  - *Irregularity:* moves a bump up to half a space round and half a ring up, and scales its size by 0.7 to 1.3. The amounts come from a hash of Shuffle, i and j, as Facets' layout does (`hash01`).
  - *Radius:* r = ½ × Size × min(space round at its height, space up) × its scale.
  - *Shape:* at a distance d on the wall from its centre, a bump is (1 − (d / r)²)² inside r, and 0 outside.
  - *Sign:* +1 for Out, −1 for In, and alternating for In and out.
  - m is the sum of the bumps, held to −1 to 1.
- **A map of your own and an image** are read as now (D116, the image sampler), with v becoming t over the range, and Push as in §4.4.
- **The rules stand:**
  - `core/` uses `core/math.js` only (ARCHITECTURE.md);
  - the Morph comes before the Pattern, and the overhang check reads it (D101);
  - a layer gets at least 8 points a wave or a bump round (`pointsNeeded`), and the sharp forms enough that their rounded creases hold their shape, within the 1600-point cap.

## 5. Today's maps on the generator (D146)

| Today | On the generator | The same pot |
|---|---|---|
| Lobes ×N | Waves: Round N, Up 0, Swirl 0°, Form Round, Push In and out, the whole pot, Grow 0 % | yes |
| Lean ×N | Lobes ×N with Grow 100 % | yes |
| Waist | Waves: Round 0, Up 1, Form Round, Push In | yes: (cos 2πt − 1) / 2 is −sin² πt |
| Swirl ×N | Lobes ×N with Swirl 180° / N, half a wave | yes |
| Blobs ×N | stays Blobs; its tile shows only while a pot uses it | yes |
| Facets | stays Facets (D148) | yes |

- **When.** A saved pot converts when it opens (`normaliseDesign`). The design goes to version 9. Workers Builds deploys the Worker with each merge to `main` (C109), so the app and the Worker don't stay apart.
- **Strength.** Strength becomes Strength × Blend, and Blend becomes 1. That is the same product, so the push is the same to the last digit.
- **Softness.** On Waves it takes Edges' own start, half the bead width + 1 mm. On these maps it did nothing, and Edges acts only on the sharp forms.
- **Old ids.** The same conversion applies to an AI, a link or a file that names an old id (§8).
- **The proof.** The G-code must be byte for byte as on `main` before the build (`73a3328` at this writing):
  - every preset's golden G-code, with both seam styles;
  - each of the four maps at Repeats 1–24, on each of the eight presets, with a sweep of Strength and Blend.

  If the new formula's floating point differs from the old one's in its last bits, the builder arranges the arithmetic so it doesn't. If that can't be done, the builder brings the difference to the owner with its size.
- **New pots** get Pebbles (§6), Bumps with Irregularity, in place of Blobs. Blobs isn't one setting of the round Bumps: its bumps are tall, five a repeat, spread over 70 % of the height, with sizes that vary.

## 6. Starting points (D147)

The list shows fourteen starting points, in this order. Each covers the whole pot, and the numbers it doesn't name take its kind's starts (§4.2, §4.3). The ten new ones come from the research ([Morph forms](../research/morph-forms.md) §5.1). Each follows a museum piece or a maker's work.

| Tile | Kind and numbers | Strength | After | Prints to on the Classic vase | Warns at its Strength on |
|---|---|---|---|---|---|
| Lobes | Waves: Round 4, Round, In and out | 5 mm | today's Lobes | 9 mm | none |
| Lean | Waves: Round 4, Round, In and out, Grow 100 % | 5 mm | today's Lean | 11.5 mm | none |
| Waist | Waves: Up 1, Round, In | 5 mm | today's Waist | 20 mm or more | none |
| Swirl | Waves: Round 4, Swirl 45°, Round, In and out | 5 mm | today's Swirl | 8.5 mm | none |
| Melon | Waves: Round 8, Lobed, Out | 7 mm | a Goryeo maebyeong, 1150–1200, "divided by vertical grooves into eight lobes" | 11 mm | the Bud vase |
| Fluting | Waves: Round 8, Ridged, In | 4 mm | Roman and Achaemenid fluted bowls | 6.5 mm | the Bud vase, the Oval flask |
| Gadroons | Waves: Round 10, Lobed, Out, Grow −100 % | 6 mm | a gadrooned bowl by Anthony Nelme, 1691–92 | 14.5 mm | none |
| Bands | Waves: Up 4, Round, Out | 4 mm | a Keith Murray vase, about 1933, with "five bands around body" | 8.5 mm | none |
| Quilted | Waves: Round 6, Up 3, Round, In | 5 mm | a moulded vase, 10th–11th century | 9 mm | none |
| Handkerchief | Waves: Round 8, Pleated, Out, Grow 100 % | 8 mm | the Fazzoletto vase, Bianconi and Venini, 1949 | 13.5 mm | the Bud vase |
| Panels | Waves: Round 8, Flat, Out | 6 mm | a paneled pitcher, 1829–33 | 13.5 mm | none |
| Hobnail | Bumps: 10 × 6, Size 80 %, Stagger, Out | 4 mm | a Hobnail pressed-glass creamer, after 1886 | 5.5 mm\* | the Bud vase; the Oval flask by the seam (#59) |
| Pebbles | Bumps: 6 × 3, Size 90 %, Stagger, Irregularity 70 %, Out | 5 mm | Jonathan Keep's printed pots | 8.5 mm | the Bud vase, by the seam (#59) |
| Dents | Bumps: 5 × 1, Size 70 %, In | 5.5 mm | Roman indented beakers, 2nd–3rd century | 11.5 mm | none |

- **Where the numbers come from.** Today's four were measured with the app as it is (`main` at `73a3328`, Repeats 4, Blend 1). The ten new ones are the research's, measured with its stand-in for §4.5, at today's 8 points a wave and Edges 4 mm. The build measures them again (§11).
- **The star** marks a limit set by #59's flag by the seam, not by the bumps themselves.
- **The Bud vase is the hard pot.** Its neck is 22 mm from the axis, and most starting points need about half their Strength there.
- **After the list** come Facets, the maps of your own, Blobs (only while a pot uses it) and Image (§7).

**What a tap does** (D147):
- It sets the tile's kind and numbers, with its Push, its Grow and **its own Strength**.
- From, To and Fade carry over from the Morph in use, so a range you narrowed stays. From None or from Facets, the range is the whole pot with Fade 20 mm.
- So what you tap is what the tile shows and what the guide lists, and an AI that names a starting point gets the same (§8).
- A Pattern starter works the same way: a tap resets its depth and keeps its range.

**Pressed** (MG1). A tile stays pressed while the numbers that make its look are its own. Strength, Round and the range don't count, as today's Lobes stays Lobes at any Repeats. Swirl counts in waves (Round × Swirl / 360), so:
- the Drape vase's Swirl ×5 (Round 5, Swirl 36°) is still Swirl;
- the Petal bowl's Lean ×6 is still Lean.

**Not in the list.** These are reachable through the numbers or an AI, and the guide may give them as examples:
- the research's runners-up: Twisted ribs (Round 10, Swirl 60°, Out), Bamboo (Up 3, Ridged, Out) and Honeycomb (Bumps 10 × 6, Size 100 %, Stagger, In);
- the forms that need a map of your own (the research's §3): a free-form plan, a hand-made wobble, wavy ribs, lotus petals, a coil and a face.

**Worked examples for the guide (D150).** Each prints with no warning on its pot (the research's §5.2):
- spiral pumpkin lobes that stop short of a round rim (§8), on the Classic vase;
- five grooves turned round the belly. This is Waves with Up 5, Push In, From 40 To 145 mm, Fade 10 and 3 mm, on the Classic vase. It teaches Up over a range, and that Push In with whole waves starts and ends on the outline;
- five dents round the belly. This is Bumps 5 × 1, Size 70 %, Push In and 8 mm, on the Classic vase. It teaches one ring at mid-range, and a bump's width against its height;
- wavy ribs, a map of its own (the research's §3.3), on the Drape vase. It teaches why a map at all: Waves can't sway.

## 7. The panel and the phone dock (D149)

**Desktop (and the sheet).** Shape › Morph shows, from the top:
1. the list: None, the starting points, Facets, the maps of your own, Blobs while a pot uses it, and Image;
2. Strength, then the kind's own numbers, then Push, From, To, Fade and Grow.

A tile is pressed while the numbers that make its look are its own (§6, MG1). The part's summary reads "Swirl · 6 mm", or the kind's name once a number has moved off every starting point ("Waves · 6 mm").

**Picking a starting point** sets its kind's numbers, with Push, Grow and its own Strength (§6, D147). From, To and Fade carry over from the Morph in use; from None or Facets the range is the whole pot. Picking Facets starts Facets' own layout, as now.

**The phone dock.** Morph in Shape's row becomes a group tool (the dock's `group` kind, which the Detailed morph used until D63). Tapping it opens a row of its own, with the back button at the left. Its first chip, **Map**, shows a carousel of the list's tiles in the adjuster, as the Pattern's starters do. Then comes one chip per number of the kind in use: a dial for a number, an option row for a choice. For Waves:
- Strength, Round, Up, Swirl;
- Form, then Edges (for a sharp form only), then Push;
- From, To, Fade, Grow.

Shuffle is a button beside Irregularity. Shape's own chip reads the starting point's name ("Swirl"), the kind's name, or Off. The full sheet stays one swipe up.

```
+----------------------------------+
|         ( the pot )      [ To    |
|                          [       |
|                          [ From  |
+----------------------------------+
| ===     (swipe up: all settings) |
| Swirl 45°: turns from From to To |
|   |....|....|....|....|          |  <- the adjuster: a dial
| [<][Map Swirl][Strength 6][Round |
|  4][Up 0][Swirl 45°][Form Round] |
|  [Push][From 0][To 170][Fade 20] |
|  [Grow 0 %]       (row scrolls)  |
+----------------------------------+
| Shape  Pattern  Layers  Base  Print |
+----------------------------------+
```

**The bracket.** From and To get a bracket beside the pot in Shape, as the Pattern's From and To have (M7), on a phone and on desktop. It sits on the side away from the profile handles, and shows the fades.

## 8. What an AI sets (D150)

- **Plain fields of `form.morph`:** the kind (`map`), Strength, Push, From, To, Fade, Grow, and the kind's own numbers. They are listed in the schema and in `get_guide`'s limits. A value out of range is corrected and said, never refused (D110). A number that doesn't apply to the kind (Round on Facets, Blend on Waves) is told so in a correction. Swirl may go up to ±1800°, past the ±180° people type (D152).
- **Numbers left out** take the kind's starts: Lobes' for Waves, Hobnail's for Bumps (§4.2, §4.3, MG4).
- **A starting point by name.** An AI may send a starting point's id: today's `lib:lobes@1`, `lib:lean@1`, `lib:waist@1` and `lib:swirl@1`, or one of §6's new ones, such as `lib:melon@1` (MG5). It gets exactly what a tap on its tile gives, its Strength included (D147), as a new Morph from an AI starts as the app starts one (C79). Any numbers it sends with it override the starting point's. The old ids keep working, from AIs, links and files, converted as in §5. Blend sent for a kind other than Facets folds into Strength, and the correction says so.
- **A map of its own** (D116) for a form no kind makes, or for two kinds at once.
- **The guide** gets a Morphs section, replacing today's list of map ids. It covers:
  - the kinds and their numbers;
  - each starting point's numbers;
  - what prints:
    - Edges of at least half a bead;
    - a Fade of about 2.5 × Strength for a cut stronger than 8 mm;
    - Up of at most the range / 20 mm on 5 mm layers;
    - a bump of at most about (its width)² / 128 proud;
    - a push that changes by no more than the lean limit per layer;
    - the curvature warning's texts;
  - the worked examples of §6.

  The design goes to version 9, and the guide to version 11.
- **`numbers.morph`** in every answer gives the Morph in mm:
  - the kind and the range;
  - the space between waves or bumps round, on the narrowest and the widest layer of the range, and up;
  - for Bumps, a bump's width;
  - a line of text, as `numbers.morphMap` has.

  `numbers.morphMap` stays for a map of your own, measured over the range.

An example change, spiral pumpkin lobes that stop short of a round rim:

```json
{ "form": { "morph": {
  "map": "lib:waves@1",
  "strengthMm": 8, "push": "out",
  "waves": { "round": 8, "up": 0, "swirlDeg": 30, "form": "lobed" },
  "softnessMm": 5,
  "fromMm": 0, "toMm": 150, "fadeMm": 20, "grow": 0
} } }
```

## 9. Checks and words (D152, D153)

- **The curvature warning names its cause** (D153). Today it is "Pattern finer than the bead can print at …" whatever the cause:
  - "**Pattern** too fine for the bead at …" where the Pattern makes the wall too fine.
  - "**Morph** too fine for the bead at …" where the Morph does: the wall without the Morph is fine there.
  - "**Curves too tight** for the bead at …" for anything else, such as a sharp corner (a rectangle with Corner rounding 0) or the profile.

  The exact words follow the owner's marks on W15 and W16 of the words review (pull request #55). These three are its proposals, with the Morph's added.
- **Too fine for the layers** (D153). A Morph also warns as the Morph where a wave up is shorter than four layers, or a bump spans less than two layers up the pot. This is V5's two layers a bump, which went with the Detailed morph (D63). The warning shows at the first layer where it happens. Before this, no check caught it: Up 12 over the Petal bowl makes a wave every 7.5 mm, a layer and a half.
- **The lean check** already reads the wall with the Morph, before the Pattern (D101), so a Morph that changes too fast from one layer to the next warns "Leans past 50°". The generator changes nothing there.
- **A tap on a starting point** raises no warning on the Classic vase at its own Strength (§6). The builder measures it on the eight presets, lists those that warn, and compares the list with §6's table.
- **The seam (#59).** The end of the seam's ramp warned once a layer had more points: a small corner, read on points closer together, makes a circle under half a bead. The generator raises the points far more often (Round up to 48). Fixed on 2026-12-23, before this build: a layer is read at the points its own wall needs, and without the seam's climb (`readCurves` in `core/toolpath.js`). A Morph whose bumps differ from height to height says how many there are at each (`bumpsAt` in `core/morph.js`).

## 10. Left out, and later

- **Two kinds at once,** waves with bumps on them, or two Morphs stacked. An AI can write a map of its own for it (D116).
- **Keeping a Morph as a map of levels,** and a levels editor for people. This is an issue of its own (#60, D151): the editor can start from a generated Morph and keep its Push, and levels 0–9 need a blur of about a cell to hide their steps (a 16 mm Morph steps 3.6 mm a level).
- **The research's additions** (its §4), for after the first build is in use:
  - **Width:** how much of a wave is crest. It gives narrow ribs, flutes with flat lands between, bamboo nodes and one narrow coil. It unlocks the most.
  - **Wiggle:** Swirl that sways back and forth, for wavy ribs.
  - **Irregularity and Shuffle on Waves,** for uneven lobes and a hand-made wobble.
  - **Flip,** which swaps crests and troughs, for raised bands with a trough at each end.
  - **A crossing swirl,** for a diamond grid.
  - **A sawtooth form,** for scales and steps.
  - **A hold-back where the Morph is too fine,** as D114 holds a Pattern back on a slim neck.

  Swirl past one turn is in now (D152). Until then, a map of your own makes these forms (the research's §3).
- **Bumps other than round domes:** pointed or flat-topped bumps, or tall or wide ones, for lotus petals, scales and tall dents.
- **Out of reach for any Morph:** a rim that rises and falls, handles, spouts and a second neck. A Morph moves the wall only sideways.
- **Blobs for a new pot:** its tile shows only on a pot that has it (D146).
- **Facets with the shared numbers:** Facets stays as built (D148).
- **A Morph that keeps its size in mm** when the pot is resized. Counts and shares scale with the pot, as today's maps do.

## 11. Acceptance criteria for a build

1. **The list.** Shape › Morph shows None, the fourteen starting points in §6's order, Facets, the maps of your own, Blobs only while the pot uses it, and Image. A tap on a starting point sets its numbers and its own Strength, and keeps From, To and Fade (§6). The pot changes live (D20).
2. **Waves** has Round, Up, Swirl, Form, Edges (sharp forms only) and Push, with §4.2's ranges and starts. Round and Up multiply. Swirl turns only the Morph; it is typed from −180° to 180°, and an AI or a saved pot may hold up to ±1800°. Edges is measured on the wall. A sharp form with Edges of half a bead or more raises no curvature warning from its creases, including Ridged with In on the Bud vase's neck.
3. **Bumps** has Round, Up, Size, Stagger, Irregularity with Shuffle, and Push, with §4.3's ranges and starts (Hobnail's). A bump is round on the wall.
4. **Every kind but Facets** has Push, From, To, Fade and Grow (§4.1). Fade acts only at an end inside the pot. A new height scales From and To.
5. **Blend** shows only on Facets. Elsewhere it is folded into Strength when a design opens and when an AI sends it.
6. **Softness** shows as Edges on Waves' sharp forms, not on Bumps, and as Softness on a map of your own and an image. Facets keeps Edges.
7. **No saved pot changes.** Every preset's golden G-code is unchanged, with both seam styles. A pot with Lobes, Lean, Waist or Swirl at Repeats 1–24, on each of the eight presets, with a sweep of Strength and Blend, gives the same G-code byte for byte as `main` before the build. So does a pot with Blobs, Facets, an image or a map of your own.
8. **Old links and design files open,** with the Morph converted (§5). The design is version 9.
9. **The phone dock:** Morph opens a row of its own with the carousel and a chip per number of the kind (§7), at 390 px wide as on a Pixel 6. From and To have a bracket beside the pot, on a phone and on desktop.
10. **An AI** reads every new field in the schema and the limits, and its corrections. It can name a starting point and the old ids. It reads the guide's Morphs section (guide version 11) and `numbers.morph`. A fresh AI with only the guide makes the §6 examples through the tools on `wrangler dev`, with no correction it didn't expect.
11. **The curvature warning** names the Pattern, the Morph, or other curves by cause (§9), with the words the owner marked on W15 and W16. The Morph's also shows where a wave up is shorter than four layers or a bump spans less than two, such as Up 12 on the Petal bowl.
12. **A starting point on the Classic vase,** tapped from None, raises no warning. The build lists what each starting point raises on the eight presets, and compares it with §6's table. A difference goes to the owner.
13. **Push on a map of your own:** In and out keeps its average on the outline (D116, byte for byte as now); Out puts its lowest level on it; In its highest. On an image: mid-grey, black and white.
14. **Speed.** A drag of any number on the Classic vase previews as fast as a drag of Strength does today, and Round 48 or Bumps 48 × 24 stays within the point budget.
15. **The rules hold:** `npm test` passes, `test/architecture.test.js` and `test/math.test.js` included. Nothing is added to the app's dependencies. `npm run schema` writes the schema.
16. **#59 is fixed** before this build or with it. The same wall gets the same curvature answer at any number of points a layer, so Round 48 or Bumps 48 × 24 doesn't make the seam warn.

## 12. Where it touches the code

- `core/morph.js`: `SHAPES`, `createMorph`, `newMorph`, `MORPH_MAPS`, `MORPH_DEFAULTS`, the kinds and the starting points.
- `core/design.js`: `normaliseMorph`, `LIMITS`, `DESIGN_VERSION`, and the conversion of the old ids.
- `core/fields.js`, `library/design.schema.json` (by `npm run schema`).
- `core/patch.js`, `core/corrections.js`, `core/changes.js`: the AI's fields and the history's words.
- `core/numbers.js`: `numbers.morph`, and `numbers.morphMap` over the range.
- `core/guide.js`: the Morphs section, the starts, `GUIDE_VERSION`.
- `core/checks.js`: the curvature warning's three causes, and a Morph too fine for the layers.
- `core/toolpath.js`: `pointsNeeded`.
- `ui/sections/morph.js`: the list and the kinds' numbers.
- `ui/dock-tools.js`, `ui/dock.js`: the Morph row.
- `render/gizmos.js`: the bracket.
- `test/`: the conversion sweep against the old formulas, and each kind's tests.

## 13. My calls (please check)

These were not decided by the owner. A builder should treat them as the plan unless the owner changes them.

| # | Call | Why |
|---|---|---|
| MG1 | **A tile stays pressed while the numbers that make its look are its own.** Strength, Round and the range don't count. Swirl counts in waves (Round × Swirl / 360) | Today's Lobes stays Lobes at any Repeats. The Petal bowl's Lean ×6 and the Drape vase's Swirl ×5 keep their names |
| MG2 | **The list's order:** today's four, then the Waves starting points, then the Bumps ones (§6) | The tiles people know come first, and each kind's tiles stay together |
| MG3 | **Today's four start at 5 mm.** Today a new Morph pushes 4.8 mm (6 × Blend 0.8) | A round number. It prints on all eight presets, as measured on `main`. A saved pot keeps its own Strength exactly (§5) |
| MG4 | **Numbers left out take the kind's starts,** Lobes' for Waves and Hobnail's for Bumps. From None or Facets, a tap gives the whole pot with Fade 20 mm | Waves' starts in §4.2 are Lobes', and Bumps' are Hobnail's (D152), so a kind named alone looks like its first tile |
| MG5 | **The ids:** `lib:waves@1` and `lib:bumps@1` for the kinds, and `lib:<name>@1` for the new starting points (`lib:melon@1` …). Today's four keep their ids | The library's `lib:…@1` pattern, so links and an AI read them as today's maps |
