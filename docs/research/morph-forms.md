# Morph forms for 3D-printed clay pots

- **Date:** 2026-12-21
- **Status:** Research for issue #22. Input for the owner, not decisions. The owner's answers are in [the Morph generator](../design/v2-morph-generator.md): the ten starting points (D147), the fixes to the starts (D152) and the check for a Morph too fine for the layers (D153). §5.3's seam quirk is #59, and the levels editor is #60.
- **Builds on:** [the Morph generator](../design/v2-morph-generator.md) (D141–D153, not built) and a map of your own (D116 in [`v2-design-brainstorm.md`](../design/v2-design-brainstorm.md) §3).
- **Method:** every number below comes from the app's own preview and print checks. They ran on a copy of `core/` outside the repository, with a stand-in for Waves and Bumps that follows the generator doc's §4.5 (§2.1). The scripts are not in the repository.

---

## 1. Summary

- **25 forms** from pottery, glass, metalwork and 3D-printed clay. Waves makes 13, Bumps makes 6, and 6 need a map of your own. Each prints with no warning on its home pot at the Strength given (§2).
- **Waves covers most of history's vessel forms:** melon lobes, fluting, gadroons, twisted ribs, petal and foliate rims, the handkerchief vase, bamboo nodes, turned bands, panels and a quilted grid.
- **Bumps covers** hobnail, pineapple knobs, honeycomb hollows, dents and pebbles. **A bump must be big to print on an 8 mm bead.** It stands at most about (its width)² / 128 proud, so a bump 4 mm high needs to be about 23 mm across.
- **The narrowest part of the pot sets the finest Morph.** On the Classic vase (neck 30 mm from the axis), 7 waves round print at 4 mm with In and out, and 12 with Out. The tight place is the bottom of a groove, not the crest (§2.2).
- **Six forms need a map of your own:** a free-form plan, a hand-made wobble, wavy ribs, lotus petals, a coil and a face. Their maps are in §3, checked with the app's own map code.
- **Starting points (§5.1):** Melon, Fluting, Gadroons, Bands, Quilted, Handkerchief, Panels, Hobnail, Pebbles and Dents. Each covers the whole pot and prints on the Classic vase at its own Strength. Five print on all eight presets.
- **For the AI guide (§5.2):** five grooves round the belly (Waves with Up and a range), five dents (Bumps), and wavy ribs (a map of its own). The generator doc's spiral pumpkin example prints too.
- **The smallest additions that unlock the most (§4, suggestions):** Width (the share of a wave that is crest), Swirl past one turn, Wiggle, and bump shapes.
- **For the builder (§5.3):**
  - The decided Bumps start (12 × 6, Size 60 %, about 5 mm) warns on all eight presets.
  - Today's 8 points a wave hide sharp creases from the curvature check.
  - A seam quirk flags points by the seam once many waves raise the point count.

## 2. Candidates

### 2.1 How the numbers were found

- **The app's own checks.** `computePreview`, `buildToolpath` and `designChecks` ran from a copy of `core/`, with one built-in map patched to call the stand-in. A form prints when none of the three print warnings shows:
  - **lean:** the wall moves more than 6 mm in a 5 mm layer, "Leans past 50°" (D101);
  - **narrow:** the wall comes within 16 mm of the axis;
  - **curvature:** a turn tighter than 4 mm radius within a layer. Today it reads "Pattern finer than the bead can print"; D153 names the cause.
- **The stand-in** follows the generator doc's §4.5:
  - the range;
  - Fade, only at an end inside the pot;
  - Grow;
  - Waves as P(F(Round × u + Round × Swirl / 360 × t) × F(Up × t));
  - Bumps as round domes, (1 − (d/r)²)² with r = ½ × Size × the shorter space × its scale, and Irregularity from a hash, as `hash01`.

  It gives today's Lobes ×4, Lean ×6, Waist and Swirl ×5 point for point, within 1e-13 mm, on the Classic and Drape vases at 6 and 10 mm. So §5's conversions hold, Swirl's sign included.
- **Where §4.5 leaves the choice to the builder, the stand-in takes these:**
  - **Edges 4 mm** (half the bead). A sharp crease is rounded so that the push alone turns at about 4 mm. The pot's own curve is not counted (§5.3).
  - **Flat** is a smooth clamp of 2 cos 2πx. **Pleated** is a rounded triangle, asin(a cos 2πx) / asin a.
  - **Points:** 8 a wave or a bump round (`pointsNeeded` with featuresAround = Round).
- **The pots** are the presets without their Morph (none has a Pattern), on an 8 mm bead with 5 mm layers:

| Pot | Height | Wall from the axis | Profile's own lean, the most in a layer |
|---|---|---|---|
| Classic vase | 170 mm | 30.4–62.1 mm | 2.8 mm |
| Bud vase | 210 mm | 21.9–44.0 mm (the neck at 152 mm) | 2.4 mm |
| Petal bowl | 90 mm | 52.0–86.0 mm | 2.7 mm |
| Drape vase | 175 mm | 32.0–58.2 mm | 2.3 mm |

- **"Prints to"** is the largest Strength with no warning, in 0.5 mm steps up to 20 mm. Four numbers read Classic / Bud / Petal bowl / Drape. A range given in mm on the home pot is scaled by height on the others.
- **A star (\*)** means a curvature flag showed only by the seam, within 12 mm of a layer's start or end, at that Strength or below. It comes from the seam's climb, not the Morph, but today's app shows it as a warning (§5.3). A map of your own (§3) was counted strictly: no warning at all, by the seam either.

### 2.2 What prints: rules of thumb

**Waves round.** The tight place is the bottom of a groove, not the crest. Three numbers set it:
- n, the waves round;
- a, the wave's half-height: Strength with In and out, Strength / 2 with Out or In;
- r, the groove's distance from the axis.

The groove turns at a radius of about r² / (a n² − r). Keeping that at 4 mm or more gives **n ≤ √((r²/4 + r) / a)**. This matches the app within about one wave.

The crest rule of thumb, λ² / (4π²A), misses this. An example: today's Lobes ×4 at 10 mm on the Classic vase warns at 130–140 mm. There the crest rule gives 8.4 mm, but the groove, 20.4 mm from the axis, turns at about 3 mm.

The most waves round that print (Round form, the whole pot, no Up). Each cell reads In and out / Out / In:

| Strength | Classic vase | Bud vase | Petal bowl | Drape vase |
|---|---|---|---|---|
| 2 mm | 11 / 15 / 14 | 8 / 11 / 10 | 19 / 27 / 26 | 11 / 16 / 15 |
| 3 mm | 9 / 13 / 12 | 6 / 9 / 8 | 16 / 22 / 21 | 9 / 14 / 12 |
| 4 mm | 7 / 12 / 10 | 5 / 8 / 7 | 14 / 20 / 18 | 8 / 12 / 11 |
| 6 mm | 5 / 10 / 8 | – / 7 / – | 11 / 17 / 15 | 6 / 10 / 8 |
| 8 mm | 4 / 9 / 6 | – / 6 / – | 9 / 15 / 13 | 5 / 9 / 7 |
| 10 mm | 3 / 8 / 5 | – / 5 / – | 7 / 13 / 11 | 4 / 8 / 6 |
| 12 mm | 3 / 7 / 4 | – / 5 / – | 6 / 13 / 9 | 3 / 8 / 4 |
| 16 mm | – / 6 / – | – / 4 / – | 5 / 11 / 7 | 2 / 6 / 3 |

A dash means the wall comes within 16 mm of the axis at any count. On the Bud vase, In and In and out stop at about 5.9 mm, because its neck is 21.9 mm from the axis.

**Waves up.** With m waves up over a range of L mm, the push changes by up to 2π · a · m · 5 / L mm in a layer. That, plus the profile's own lean, must stay under 6 mm. The app allows a little more where the two don't meet. Swirl counts as waves up here: m = Round × Swirl / 360.

The most waves up that print (Round form, the whole pot). Each cell reads In and out / Out / In; 12 is the top of the range:

| Strength | Classic vase | Bud vase | Petal bowl | Drape vase |
|---|---|---|---|---|
| 2 mm | 10 / 12 / 12 | 12 / 12 / 12 | 5.5 / 12 / 12 | 12 / 12 / 12 |
| 3 mm | 6 / 12 / 12 | 8.5 / 12 / 12 | 3.5 / 12 / 12 | 7 / 12 / 12 |
| 4 mm | 4.5 / 10 / 10 | 6.5 / 12 / 11 | 2 / 5.5 / 5.5 | 5 / 12 / 12 |
| 6 mm | 3 / 6 / 6 | 1.5 / 8.5 / 1.5 | 1.5 / 3.5 / 3.5 | 3.5 / 7 / 7 |
| 8 mm | 2 / 4.5 / 4.5 | – / 6.5 / – | 1 / 2 / 2 | 3 / 5 / 5 |
| 10 mm | 1.5 / 3.5 / 3.5 | – / 5.5 / – | 1 / 1.5 / 1.5 | 2 / 4 / 4 |
| 12 mm | 1.5 / 3 / 3 | – / 5 / – | 1 / 1.5 / 1.5 | 2 / 3.5 / 3.5 |

On the Bud vase at 6 mm, Up 1.5 prints with In and out or In only because its neck then falls on a crest.

These tables are the checks' limits, not good looks. The brainstorm's §9.2 asks for at least two layers a bump (V5). A wave up is a bump and a groove, so it needs at least four layers, 20 mm. So **Up should be at most the range / 20 mm**: about 8.5 on the Classic vase, 10.5 on the Bud vase, 4.5 on the Petal bowl and 8.75 on the Drape vase. Up 12 suits only a range of 240 mm or more. The checks don't catch a finer wave.

**Fade.** A range that cuts waves at a crest steps by the full Strength. Up to about 4 mm that prints with no Fade. Past that, Fade needs to be about 1.5 to 2.5 × Strength. Here is the least Fade that prints, for Round 3 with Out, over a range from a quarter to three quarters of the height:

| Pot | 4 mm | 6 mm | 8 mm | 12 mm | 16 mm |
|---|---|---|---|---|---|
| Classic vase | 0 | 10 mm | 12.5 mm | 25 mm | 40 mm |
| Drape vase | 0 | 10 mm | 12.5 mm | 20 mm | 30 mm |
| Petal bowl | 7.5 mm | 15 mm | 20 mm | 30 mm | 40 mm |

The decided start, Fade 20 mm, covers a cut up to about 8 mm of Strength on the Classic vase and the Petal bowl, and 12 on the Drape vase. Push In with whole waves up needs no Fade: the range then starts and ends on the outline (§5.2).

**Bumps.** A dome (1 − (d/r)²)² of radius r and height A turns at r² / (4A) at its top and at r² / (8A) at its foot. Keeping the foot at 4 mm gives **A ≤ r² / 32, about (its width)² / 128**: 16 mm across prints about 2 mm, 23 mm about 4, 32 mm about 8. With Push Out the pot's own curve helps a little at the foot. With In it adds to it. The lean limit stops a wide dome before this does: the five dents (about 50 mm across) on the Classic vase stop at 11.5 mm.

### 2.3 The candidates

| # | Candidate | Looks like | How | Home pot, Strength | Prints to (Classic / Bud / Petal bowl / Drape) |
|---|---|---|---|---|---|
| W1 | Melon | round lobes, deep creases | Waves Round 8, Lobed, Out; To 110 mm, Fade 30 | Classic vase, 8 mm | 13 / 7.5\* / 20 / 16 |
| W2 | Fluting | flutes cut in, sharp edges between | Waves Round 12, Ridged, In; From 5, To 85 mm, Fade 10 | Petal bowl, 4 mm | 2.5 / 0.5 / 8.5 / 5\* |
| W3 | Gadroons | a ring of round lobes on the lower body | Waves Round 12, Lobed, Out; To 75 mm, Fade 15 | Classic vase, 4 mm | 8.5 / 4.5\* / 14 / 6.5 |
| W4 | Twisted ribs | many ribs that turn as they rise | Waves Round 16, Round, Swirl 60°, Out; To 85 mm, Fade 15 | Classic vase, 3 mm (\*) | 5\* / 2\* / 4\* / 3\* |
| W5 | Chrysanthemum | many small petals round a dish | Waves Round 20, Lobed, Out | Petal bowl, 2 mm | 1\* / 0.5\* / 4 / 1\* |
| W6 | Foliate rim | a round foot opening to a notched, lobed rim | Waves Round 6, Lobed, In, Grow 100 % | Petal bowl, 8 mm | 8 / 4.5 / 17.5 / 7 |
| W7 | Handkerchief | folds that open to a pleated rim | Waves Round 8, Pleated, Out, Grow 100 % | Petal bowl, 10 mm | 13.5 / 6.5 / 20 / 12 |
| W8 | Bamboo | sharp nodes ringing a stem | Waves Up 3, Ridged, Out | Bud vase, 4 mm | 15.5 / 19 / 7 / 17.5 |
| W9 | Bands | raised rings round the belly | Waves Up 5, Round, Out; From 40, To 145 mm, Fade 10 | Classic vase, 3 mm | 4.5 / 7.5 / 3 / 7 |
| W10 | Quilted | a grid of cushions | Waves Round 8, Up 4, Round, In | Drape vase, 5 mm | 6.5\* / 3 / 5 / 7\* |
| W11 | Dune ridge | two sharp ridges sweeping round | Waves Round 2, Ridged, Swirl 120°, Out | Drape vase, 8 mm | 20 / 20 / 20 / 20 |
| W12 | Panels | raised panels with flat tops | Waves Round 8, Flat, Out; To 155 mm, Fade 10 | Classic vase, 4 mm | 12.5 / 6.5 / 11 / 6.5 |
| W13 | Squeeze and Bend | an oval rim on a round foot; a lean to one side | Waves Round 2 (Bend: Round 1), Round, In and out, Grow 100 % | Classic vase, 12 mm (Bend 10) | 18 / 7.5 / 20 / 16 (both) |
| B1 | Hobnail | rows of round knobs | Bumps 10 round × 6 up, Size 80 %, Stagger, Out | Drape vase, 4 mm | 5.5\* / 2.5\* / 4.5 / 6 |
| B2 | Pineapple | close-packed knobs | Bumps 14 × 8, Size 100 %, Stagger, Out | Classic vase, 3 mm | 3.5\* / 1\* / 2.5\* / 3 |
| B3 | Honeycomb | close-packed hollows | Bumps 10 × 6, Size 100 %, Stagger, In | Classic vase, 3.5 mm | 4 / 3\* / 4 / 5.5 |
| B4 | Hammered | uneven, shallow hollows | Bumps 16 × 4, Size 100 %, Stagger, Irregularity 60 %, In | Petal bowl, 3 mm | 1 / 0.5\* / 4 / 2 |
| B5 | Dents | five deep presses round the belly | Bumps 5 × 1, Size 70 %, In | Classic vase, 8 mm | 11.5 / 6.5 / 17 / 18 |
| B6 | Pebbles | a few large, uneven swellings | Bumps 6 × 3, Size 90 %, Stagger, Irregularity 70 %, Out | Classic vase, 5 mm | 8.5 / 5\* / 6.5 / 11 |
| M1 | Free-form plan | an irregular wavy plan, the same at every height | a map of your own (§3.1), Softness 10 | Drape vase, 7 mm | 7 / 5 / 13 / 8 |
| M2 | Hand-made wobble | a slightly uneven round | a map of your own (§3.2), Softness 50 | Classic vase, 6 mm | 20 / 17.5 / 20 / 20 |
| M3 | Wavy ribs | ribs that sway as they rise | a map of your own (§3.3), Softness 10 | Drape vase, 5 mm | 6 / 4 / 7.5 / 6 |
| M4 | Lotus petals | a ring of pointed petals round the foot | a map of your own (§3.4), Softness 6 | Classic vase, 8 mm | 15 / 10 / 20 / 20 |
| M5 | Coil | one ridge winding three times up the pot | a map of your own (§3.5), Softness 8 | Drape vase, 6 mm | 7.5 / 9 / – / 9 |
| M6 | Face | a face on the front of the belly | a map of your own (§3.6), Softness 6 | Drape vase, 8 mm | 7 / 2.5 / – / 11 |

A dash for M5 and M6 means not for the Petal bowl: their rows would be under a layer high (§3).

### 2.4 Notes on each candidate

**W1 Melon.**
- *Precedent:* a melon-shaped ewer, Goryeo, first half of the 12th century (Met 42268). A maebyeong whose "body is divided by vertical grooves into eight lobes" (V&A O16588). A six-lobed melon-shaped Yixing teapot (Met 666643).
- *How:* Lobed with Out gives round lobes with sharp creases, and the creases lie on the outline. To 110 mm and Fade 30 keep the Classic vase's narrow neck plain.
- *Print:* over the whole pot it prints to 11 / 5 / 20 / 12. On the Bud vase, stay under 5 mm or end the range below the neck.

**W2 Fluting.**
- *Precedent:* a Roman fluted bowl in green glass (Met 577668). An Achaemenid fluted bowl in gold (Met 324289). A Sèvres vase with "the shoulder and upper part fluted, the lower part smooth" (V&A O341831).
- *How:* Ridged with In puts sharp edges on the outline and cuts round flutes in.
- *Print:* flutes are fine work for an 8 mm bead, so Round 12 needs a wide pot. Over the whole pot Round 12 prints to 2.5 / 0.5 / 9 / 2.5. Round 8 prints to 6.5 / 2 / 16 / 7\*. With Out instead, the same numbers make ribs that stand out, like a Roman ribbed bowl "stamped with a circular mold to form the ribs" (Met 460567).

**W3 Gadroons.**
- *Precedent:* a bowl by Anthony Nelme, 1691–92, "gadrooned, spreading foot, the lower part of the body decorated with pierced, swirling cut-card fluting" (V&A O158021). A gadrooned Arita dish (Met 49328). A pressed-glass bowl in the "Gadroons pattern", 1887 (V&A O5483).
- *How:* Round 12, Lobed, Out on the lower body.
- *Print:* over the whole pot only 4\* / 1.5\* / 14 / 4.5\*, because the necks are too narrow for 12 lobes. Round 10 with **Grow −100 %** does the same over the whole pot: strongest at the foot and gone at the rim, as on the historical pieces. It prints to 14.5 / 7 / 20 / 11, and at 6 mm on all eight presets.

**W4 Twisted ribs (wrythen).**
- *Precedent:* an ale glass, 1760–80, "Mould-blown and wrythen" (V&A O6091). A glass flask with spiral fluting, 19th century (V&A O6522). Nelme's "swirling" fluting (V&A O158021).
- *How:* Round 16, Swirl 60°, Out, on the lower half.
- *Print:* many twisted ribs need a wide wall. Over the whole pot Round 16 prints to only 1.5\* / 0.5\* / 7\* / 2\*. Swirl also counts as waves up for the lean check, so a short pot takes less of it: with Round 10 the Petal bowl prints to 11.5 mm at Swirl 60° but 7.5 at 90°. Round 10 with Swirl 60° over the whole pot prints to 6.5\* / 2.5\* / 11.5 / 8. Today's Swirl (Round 4, Swirl 45°) stays the bold version.

**W5 Chrysanthemum.**
- *Precedent:* a dish with a chrysanthemum-petal rim, Shiwan, 18th century (Met 47400).
- *How:* Round 20, Lobed, Out.
- *Print:* the finest form here. Only a wide, low pot takes it, and even on the Petal bowl a petal is about 16 mm wide, two beads. Round 20 is near the limit of an 8 mm bead.

**W6 Foliate rim.**
- *Precedent:* a Goryeo bowl with a foliate rim (Met 42296). A Jun foliate-rim plate (Met 461209).
- *How:* Round 6, Lobed, In, Grow 100 %. Round lobes stay on the outline, notches are cut between them, and the foot stays round. A round foot helps the first layers.
- *Print:* easy on the bowl (17.5 mm).

**W7 Handkerchief.**
- *Precedent:* the Fazzoletto ("handkerchief") vase by Bianconi and Venini, 1949 (V&A O6525; Met 484662).
- *How:* Round 8, Pleated, Out, Grow 100 %. Folds grow from a round foot to a pleated rim.
- *Print:* 20 mm on the Petal bowl. The real vase's rim also rises and falls. A Morph can't do that: it moves the wall only sideways (§4).

**W8 Bamboo.**
- *Precedent:* a bronze bamboo vase by Takahashi Ryōun (V&A O1769821). A Takatori bamboo-stem flower holder, about 1820 (Met 47823). A Minton triple bamboo vase (Met 770970).
- *How:* Up 3, Ridged, Out gives three sharp node rings, round between.
- *Print:* waves up are held by the lean limit, not the curvature, so the vases take 15–19 mm. Nodes would look truer narrower than half a wave (Width, §4).

**W9 Bands.**
- *Precedent:* a Keith Murray vase, about 1933, with "five bands around body" and "a short neck with three raised bands", "thrown on the wheel and turned on the lathe" (V&A O1819020).
- *How:* Up 5, Round, Out over the belly.
- *Print:* each band must be at least four layers tall (§2.2). Coils, Up 8 over the whole Drape vase at 3 mm (4.5 / 6.5 / 3 / 5.5), is the most bands a 170 mm pot takes.
- *Ends:* Up 5 puts a crest at both ends of the range, and the Fade shrinks them, so the eye counts four bands and two part ones. Push In makes five clean grooves with the outline at both ends (§5.2). Five raised bands with a trough at each end need Flip (§4).
- *Whole pot:* Up 4 at 4 mm prints on all eight presets.

**W10 Quilted.**
- *Precedent:* a vase with a moulded diamond pattern, 10th–11th century (Met 453244).
- *How:* Round 8 × Up 4 with In. Round and Up multiply into a grid of cushions, every other one sunk.
- *Print:* Round 6 × Up 3 at 5 mm prints on all eight presets. A true diamond grid needs crossing swirls (§4).

**W11 Dune ridge.**
- *Precedent:* Olivier van Herpt's printed Dune Vase, with "the sinuous ridge of its sharp edges", and his Dunes series of "non-round forms".
- *How:* Round 2, Ridged, Swirl 120°, Out: two sharp ridges that sweep a third of a turn.
- *Print:* few, long waves are easy: 20 mm or more on every pot.

**W12 Panels.**
- *Precedent:* a paneled pitcher, 1829–33 (Met 668743).
- *How:* Round 8, Flat, Out gives raised panels with flat tops and sloped sides. To 155 mm with Fade 10 leaves a round lip. A panel's top follows the pot's round. True flat faces are Facets (D69): the faceted pieces (Bodil Manz's "Facet", V&A O168174; a faceted bottle, Met 447745) are Facets' work.
- *Print:* over the whole pot 13.5 / 6.5 / 20 / 15, and at 6 mm on all eight presets. Flat's corners are creases (§5.3).

**W13 Squeeze and Bend.**
- *Precedent:* CoilCAM, a parametric tool for clay printing, can "shift layers through translation to create a tilting form". It also made a flask body "wider than deep" (Bourgault and others, CHI '23).
- *How:* Round 2, In and out, makes an oval. With Grow 100 % a round foot opens to an oval rim. Round 1 with Grow 100 % moves the rim to one side, and the pot leans (today's Lean ×1).
- *Print:* the Bud vase's neck limits both to 7.5 mm.

**B1 Hobnail.**
- *Precedent:* a pressed-glass "Hobnail" creamer, after 1886 (Met 2680).
- *How:* 10 round × 6 up, Size 80 %, Stagger, Out.
- *Print:* Size matters most. The decided Bumps start, 12 × 6 at Size 60 %, prints only 1.5–3.5 mm (§5.3).

**B2 Pineapple.**
- *Precedent:* a Pineapple cup (hanap), 17th century (Met 187161).
- *How:* 14 × 8, Size 100 %, Stagger, Out: close-packed knobs.
- *Print:* a real pineapple's finer packing does not print on an 8 mm bead.

**B3 Honeycomb.**
- *Precedent:* a cup with a moulded honeycomb pattern (Met 451764).
- *How:* 10 × 6, Size 100 %, Stagger, In.
- *Print:* a hollow's rim turns outward and adds to the pot's own curve, so hollows take a little less than knobs. 14 × 8 prints only 2–2.5 mm.

**B4 Hammered.**
- *Precedent:* sauce boats by Ramsden & Carr, 1909–10, given a "facetted appearence with a planishing hammer" (V&A O324071; the spelling is the record's).
- *How:* 16 × 4, Size 100 %, Stagger, Irregularity 60 %, In.
- *Print:* the Petal bowl takes 4 mm, the vases 1–2. Real hammer marks are smaller than the bead, so at their own scale they are a Pattern, not a Morph.

**B5 Dents.**
- *Precedent:* Roman indented beakers in terracotta from Trier, mid-2nd to early 3rd century (Met 250099), and in glass (Met 245783).
- *How:* 5 × 1, Size 70 %, In: one ring of five large dents at mid-height.
- *Print:* the lean check stops it before the curvature does. The real dents are often taller than wide, but a bump is round (§4).

**B6 Pebbles.**
- *Precedent:* Jonathan Keep's printed pots, whose code he writes to "mimic natural patterns, processes and growth structures".
- *How:* 6 × 3, Size 90 %, Stagger, Irregularity 70 %, Out. It is the Bumps setting nearest today's Blobs, which the generator doc gives new pots in Blobs' place (its §5).
- *Print:* at 5 mm it prints on all eight presets, with only a seam flag on the Bud vase.

**Left out.**
- **Corn** (a snuff bottle in the shape of an ear of corn, Met 41637) needs about 20 × 14 kernels, and that prints only 1 mm on the vases.
- **Alternating bumps** (Push In and out) print like Hobnail (4.5 / 2.5\* / 4.5 / 5\* at 10 × 6, Size 80 %) but had no strong precedent.

## 3. Maps of your own

These six forms need a map, because neither kind makes them. The maps were checked with the app's own map code (`levelValues`, the Softness blur, `computePreview`). D116's rules hold:
- **The average lies on the outline.** Push by level = Strength × (level − average) / the largest distance from the average.
- **A row is at least a layer high.** On the Petal bowl (90 mm) a 24-row map has rows of 3.75 mm, so M5 and M6 are not for the bowl.
- **Angle 0 is the right side in the front picture,** and the columns run counter-clockwise seen from above. So the front is at three quarters round: column 24 of 32.

Each map is given as an AI sends it in one change, with `assets`, as the guide's `MAPS.example` does.

### 3.1 M1 Free-form plan

*Precedent:* Alvar Aalto's Savoy vase, 1936, mould-blown glass (V&A O3250). Its lobes differ in size and depth, while Waves makes equal ones.

```json
{"assets":{"map:free-form":{"kind":"levels","name":"Free-form","rows":["15897326741598426304898416852793"]}},"form":{"morph":{"map":"map:free-form","strengthMm":7,"softnessMm":10,"blend":1}}}
```

- 32 × 1, average 5.13. One row is the whole height, so the plan is the same at every height.
- Push at 7 mm: 0 → −7.0 mm, 5 → −0.2, 9 → +5.3.
- Prints to 7 / 5 / 13 / 8 at Softness 10, and 8 on the Classic vase and 9 on the Drape vase at Softness 12. On the Classic vase, 6 leaves a margin.

### 3.2 M2 Hand-made wobble

*Precedent:* moon jars. A Joseon moon jar, second half of the 18th century (Met 45432). Young Sook Park's moon jar, "formed of two thrown parts that are joined at the belly, which recall similar ceramics made in 18th century Korea" (V&A O1140848). Waves has no Irregularity (§4).

```json
{"assets":{"map:wobble":{"kind":"levels","name":"Hand-made wobble","rows":["465354","795132","576243"]}},"form":{"morph":{"map":"map:wobble","strengthMm":6,"softnessMm":50,"blend":1}}}
```

- 6 × 3, average 4.5, a row 56.7 mm on the Classic vase. Softness 50 melts the cells into a slow, uneven swell.
- Push at 6 mm: 1 → −4.7 mm, 9 → +6.0.
- Prints to 20 / 17.5 / 20 / 20 at Softness 50.

### 3.3 M3 Wavy ribs

*Precedent:* a Worcester tea cup "Moulded with an oblique wavy fluting" (V&A O1488660). Swirl turns one way only; a sway needs Wiggle (§4).

```json
{"assets":{"map:wavy-ribs":{"kind":"levels","name":"Wavy ribs","rows":["50595059505950595059505950595059","50595059505950595059505950595059","50595059505950595059505950595059","95059505950595059505950595059505","59505950595059505950595059505950","59505950595059505950595059505950","59505950595059505950595059505950","95059505950595059505950595059505","50595059505950595059505950595059","50595059505950595059505950595059","50595059505950595059505950595059","95059505950595059505950595059505","59505950595059505950595059505950","59505950595059505950595059505950","59505950595059505950595059505950","95059505950595059505950595059505"]}},"form":{"morph":{"map":"map:wavy-ribs","strengthMm":5,"softnessMm":10,"blend":1}}}
```

- 32 × 16: eight ribs of four columns (9 rib, 5 land, 0 groove, 5 land). Each rib sways one column (11°) to each side, twice up the pot.
- Average 4.75, a row 10.9 mm on the Drape vase.
- Push at 5 mm: 0 → −5.0 mm, 5 → +0.3, 9 → +4.5.
- Prints to 6 / 4 / 7.5 / 6 at Softness 10. At Softness 8 it prints to 5 on the Classic and Drape vases. At Softness 12 it prints to 7.5 and 7.

### 3.4 M4 Lotus petals

*Precedent:* a Korean celadon bowl, 1200–1250, where "the outer wall is composed of overlapping rows of lotus petals" (V&A O22240). A lotus bowl, Vietnam, 14th century (Met 37664). The petals are pointed, but a bump is a round dome (§4).

```json
{"assets":{"map:lotus":{"kind":"levels","name":"Lotus petals","rows":["000000000000000000000000000000","000000000000000000000000000000","000000000000000000000000000000","000000000000000000000000000000","000000000000000000000000000000","000000000000000000000000000000","000000000000000000000000000000","007000070000700007000070000700","049400494004940049400494004940","079700797007970079700797007970","289822898228982289822898228982","168611686116861168611686116861"]}},"form":{"morph":{"map":"map:lotus","strengthMm":8,"softnessMm":6,"blend":1}}}
```

- 30 × 12: six petals of five columns in the lowest five rows, tips up. The top seven rows are plain (0).
- A row is 14.2 mm on the Classic vase.
- Average 1.63, so at 8 mm the plain wall above the petals moves in 1.8 mm (0 → −1.8, 9 → +8.0). With D151's Push Out (not built), the 0s would lie on the outline instead.
- Prints to 15 / 10 / 20 / 20 at Softness 6.

### 3.5 M5 Coil

*Precedent:* CoilCAM's Pilar Wiley "rolls a series of thumb-thick coils of clay and, starting at the base, winds them in a spiral into a round vessel". Olivier van Herpt's White Textured Vase, "Spiralling together in the form of a vase". One narrow ridge needs Width, and three turns need Swirl past one turn (§4).

```json
{"assets":{"map:coil":{"kind":"levels","name":"Coil","rows":["4000000000000499","0000000000049940","0000000004994000","0000000499400000","0000049940000000","0004994000000000","0499400000000000","9940000000000004","4000000000000499","0000000000049940","0000000004994000","0000000499400000","0000049940000000","0004994000000000","0499400000000000","9940000000000004","4000000000000499","0000000000049940","0000000004994000","0000000499400000","0000049940000000","0004994000000000","0499400000000000","9940000000000004"]}},"form":{"morph":{"map":"map:coil","strengthMm":6,"softnessMm":8,"blend":1}}}
```

- 16 × 24: one ridge (9 9, with a 4 at each side) moves two columns a row, so it winds three times round in 24 rows.
- A row is 7.3 mm on the Drape vase.
- Average 1.63, so the plain wall moves in 1.3 mm at 6 mm (0 → −1.3, 4 → +1.9, 9 → +6.0). Push Out (D151) would keep the plain wall on the outline.
- Prints to 7.5 on the Classic vase, and 9 on the Bud and Drape vases, at Softness 8.

### 3.6 M6 Face

*Precedent:* a face jug, Edgefield District, South Carolina, about 1867–85 (Met 4565). It is a picture, not a repeat.

```json
{"assets":{"map:face":{"kind":"levels","name":"Face","rows":["44444444444444444444444444444444","44444444444444444444444444444444","44444444444444444444444444444444","44444444444444444444444444444444","44444444444444444444444444444444","44444444444444444444444444444444","44444444444444444444477767774444","44444444444444444444420272024444","44444444444444444444442484244444","44444444444444444444464494464444","44444444444444444444464797464444","44444444444444444444444444444444","44444444444444444444420000024444","44444444444444444444444555444444","44444444444444444444444777444444","44444444444444444444444666444444","44444444444444444444444444444444","44444444444444444444444444444444","44444444444444444444444444444444","44444444444444444444444444444444","44444444444444444444444444444444","44444444444444444444444444444444","44444444444444444444444444444444","44444444444444444444444444444444"]}},"form":{"morph":{"map":"map:face","strengthMm":8,"softnessMm":6,"blend":1}}}
```

- 32 × 24, field 4. The face sits in columns 21–27, centred on column 24 (the front), and rows 6–15:
  - brows (7);
  - eyes (0 inside 2);
  - a nose ridge (9, flanked by 7);
  - cheeks (6);
  - a mouth (0);
  - a chin (5 and 7).
- Average 4.03, so the field lies on the outline.
- A row is 7.3 mm on the Drape vase.
- Push at 8 mm: 0 → −6.5 mm, 4 → 0.0, 9 → +8.0.
- Prints to 11 on the Drape vase at Softness 6, and 7 on the Classic vase: at 8 it leans past 50° at 80 mm. The Bud vase takes only 2.5.

## 4. Gaps and suggested additions

What neither Waves nor Bumps makes, and the smallest additions that would unlock several forms at once. **These are suggestions, not decisions.**

| Suggested addition | What it does | Unlocks | Today |
|---|---|---|---|
| **Width** | the share of a wave that is crest, say 10–90 % (50 % as now). CoilCAM uses a square wave "with a duty cycle of 25%" for protrusions | narrow ribs on a plain wall, flutes with flat lands between (the Sèvres vase, Roman bowls), thin bamboo nodes, narrow turned bands, pilasters, one narrow coil | a map of your own |
| **Swirl past one turn** | a wider typed range (say ±1800°), with no new control | a coil, a thread, a rope, several turns of twisted ribs. With Width: a coil from Waves (Round 1, Width 20 %, Swirl 1080°) | a map of your own (§3.5) |
| **Wiggle** | Swirl that sways back and forth a number of times up the pot | wavy ribs ("oblique wavy fluting"), zig-zag flutes | a map of your own (§3.3) |
| **Irregularity and Shuffle on Waves** | waves that vary in size and place, as Bumps' do | a hand-made wobble, uneven lobes | a map of your own (§3.2) |
| **Bump shapes** | Point and Flat beside Dome; tall or wide bumps | lotus petals, scales, studs, diamond points, tall dents, corn | a map of your own (§3.4). The generator doc's §10 lists it for later |
| **Flip** | swaps crests and troughs, mainly for Up | five raised bands with a trough at each end; a band that starts with a groove | Push In for grooves (§5.2) |
| **Crossing swirl** | two sets of waves turning opposite ways, multiplied | a diamond grid (Met 453244), a lattice | a map of your own |
| **Sawtooth form** | a wave with one steep side. Emerging Objects' POTTERWARE offers Sinewave, Square and Sawtooth | scales, steps, ratchet ribs | a map of your own |
| **A hold-back where too fine** | the Morph fades where it would be too fine, as D114 holds back a Pattern | fine Round counts on necked pots, such as the Bud vase's neck | narrow the range |

Width, Swirl past one turn and Wiggle together cover most of the gaps. Width is also the one form control CoilCAM's authors found apart from the sine: they note that "discrete function operators like square wave and staircase are better aligned with ceramic surface texture generation while continuous function operators like linear and sinusoidal are better aligned with ceramic form creation".

Also worth knowing:
- **A plain push already makes one band.** Round 0 with Up 0 pushes by Strength over the range. That gives one raised band, a girdle. (With In it pushes nothing: every crest lies on the outline. Up 1 with In over a short range pulls a band in, as Waist does over the whole pot.) On the Classic vase, From 70 To 100 mm prints to 3 mm with Fade 5, 4.5 with Fade 10 and 6.5 with Fade 15. The generator doc's §4.2 doesn't say what Round 0 with Up 0 does; keeping it allowed costs nothing.
- **Out of reach for any Morph:** the rim's height (the Fazzoletto's rising and falling rim, a cut foliate rim), handles, spouts, and a second neck. A Morph moves the wall only sideways.
- **Bead-scale textures belong to the Pattern:**
  - van Herpt's Solid Vibrations, from a "speaker rig mounted below the build platform" that makes "moiré patterns";
  - Emerging Objects' GCODE.Clay, "clay being woven, threaded, curled, as it droops away from the surface";
  - real hammer marks.
- **Free-form plans and pictures stay maps of your own:** they don't repeat.

## 5. Recommendations

### 5.1 Starting points

Ten starting points beside Lobes, Lean, Waist and Swirl. Each covers the whole pot, as the generator doc's §4.1 has every starting point do, and prints on the Classic vase at its own Strength. Each has a strong precedent (§2.4).

Together they cover:
- all five forms;
- Up, and Round × Up;
- Grow both ways;
- every Push;
- three kinds of bumps: a grid, an irregular few, and one ring.

| Starting point | Numbers (the whole pot) | Strength | Prints to on Classic, Twisted column, Square planter, Bud, Petal bowl, Double gourd, Oval flask, Drape | Warns at its Strength on |
|---|---|---|---|---|
| Melon | Waves Round 8, Lobed, Out | 7 mm | 11, 17.5, 20, 5, 20, 7.5, 11.5, 12 | Bud vase |
| Fluting | Waves Round 8, Ridged, In | 4 mm | 6.5, 9, 16, 2, 16, 4.5, 3, 7\* | Bud vase, Oval flask |
| Gadroons | Waves Round 10, Lobed, Out, Grow −100 % | 6 mm | 14.5, 12, 18.5, 7, 20, 12\*, 8, 11 | none |
| Bands | Waves Up 4, Round, Out | 4 mm | 8.5, 10, 7.5, 15, 5, 11, 12.5, 10.5 | none |
| Quilted | Waves Round 6, Up 3, Round, In | 5 mm | 9, 12, 11, 5, 6.5, 8, 11, 10 | none |
| Handkerchief | Waves Round 8, Pleated, Out, Grow 100 % | 8 mm | 13.5, 17.5, 20, 6.5, 20, 8, 12, 12 | Bud vase |
| Panels | Waves Round 8, Flat, Out | 6 mm | 13.5, 20, 20, 6.5, 20, 10, 8, 15 | none |
| Hobnail | Bumps 10 × 6, Size 80 %, Stagger, Out | 4 mm | 5.5\*, 6, 4.5\*, 2.5\*, 4.5, 4, 5\*, 6 | Bud vase; Oval flask by the seam only |
| Pebbles | Bumps 6 × 3, Size 90 %, Stagger, Irregularity 70 %, Out | 5 mm | 8.5, 10, 7.5, 5\*, 6.5, 6, 11, 11 | Bud vase by the seam only |
| Dents | Bumps 5 × 1, Size 70 %, In | 5.5 mm | 11.5, 13, 14.5, 6.5, 17, 5.5, 16.5, 18 | none |

- **Runners-up.** Today's Swirl covers twisting; the other two repeat forms above.

  | Runner-up | Numbers | Strength | Prints to (the same eight) | Warns on |
  |---|---|---|---|---|
  | Twisted ribs | Waves Round 10, Round, Swirl 60°, Out | 4 mm | 6.5\*, 10, 15\*, 2.5\*, 11.5, 5\*, 5.5\*, 8 | Bud vase |
  | Bamboo | Waves Up 3, Ridged, Out | 4 mm | 15.5, 13.5, 10, 19, 7, 13, 16.5, 17.5 | none |
  | Honeycomb | Bumps 10 × 6, Size 100 %, Stagger, In | 3.5 mm | 4, 6.5, 5.5, 3\*, 4, 2.5, 2.5, 5.5 | Bud vase, Double gourd, Oval flask |
- **For comparison**, today's Lobes ×4 prints to 9, 16, 20, 5.5, 20, 7.5, 11.5, 10, and the Waves start (Round 4 at 5 mm) prints on all eight presets.
- **The Bud vase is the hard pot:** its neck is 21.9 mm from the axis. Most starting points need about half their Strength there.
- **Strength carried over** (the generator doc's §7). A tap keeps the Strength of the Morph in use, so on the Petal bowl (Lean ×6 at 8 mm) the starting point gets 8 mm. That is too much for Bands, Quilted, Hobnail and Pebbles there. On the Drape vase (Swirl ×5 at 6 mm) all ten print.

### 5.2 Worked examples for the AI guide

The field names follow the generator doc's §4 and §8. The builder may rename them, and `lib:bumps@1` is a guess at the Bumps id. Numbers left out take their starting values. The generator doc's own example, spiral pumpkin lobes that stop short of a round rim (Round 8, Lobed, Swirl 30°, To 150, Fade 20, 8 mm), prints on the Classic vase with no warning, up to 11 mm. It can stay. Three more teach what it doesn't:

**1. Five grooves turned round the belly (Waves with Up and a range).** Classic vase. No warning; prints to 4.5 mm.

```json
{ "form": { "morph": {
  "map": "lib:waves@1",
  "strengthMm": 3, "push": "in",
  "waves": { "round": 0, "up": 5, "swirlDeg": 0, "form": "round" },
  "fromMm": 40, "toMm": 145, "fadeMm": 10
} } }
```

It teaches:
- Up counts waves from From to To.
- Push In with whole waves starts and ends on the outline, so no Fade is needed: Fade 0 prints the same.
- A wave up should be at least 20 mm, and 105 / 5 = 21 mm here.
- Waves up are held by the lean limit, so keep Strength small.

**2. Five dents round the belly (Bumps).** The Trier beaker on the Classic vase. No warning; prints to 11.5 mm.

```json
{ "form": { "morph": {
  "map": "lib:bumps@1",
  "strengthMm": 8, "push": "in",
  "bumps": { "round": 5, "up": 1, "size": 0.7, "stagger": false }
} } }
```

It teaches:
- One ring sits at the middle of the range.
- A bump is Size × the shorter of the two spaces wide, here about 50 mm.
- A bump prints at most about (its width)² / 128 high, so small bumps need a small Strength.

**3. Wavy ribs (a map of its own).** §3.3's change on the Drape vase. No warning; prints to 6 mm.

It teaches:
- the rows run top row first;
- a row should be at least a layer high (10.9 mm here);
- Softness should be about a row;
- the average lies on the outline;
- why a map at all: Waves can't sway.

### 5.3 For the builder

1. **The Bumps start (D152).** The generator doc starts Bumps at 12 × 6, Size 60 %, and a Morph at about 5 mm. At 5 mm that warns on all eight presets. Its domes are about 16 mm across, and it prints to only 2\*, 3.5, 3, 1.5\*, 3.5, 1.5\*, 1.5\*, 2.5. At Size 80 % and 4 mm it still warns on four presets, the Classic vase among them. Suggestion: start Bumps at Hobnail's numbers (10 × 6, Size 80 %, 4 mm).
2. **Edges and points.** Today's 8 points a wave hide sharp creases: Flat with no rounding at all prints to 20 mm on the Classic vase. §4.5 asks for enough points that the rounded creases keep their shape. With 32 points a wave, creases with no rounding fail at 1 mm or less. Edges 4 mm brings most back, but not a sharp crest that stands out.

   Largest Strength on the Classic vase, whole pot, at 8 / 32 points a wave:

   | Form | Edges 0 | Edges 2 | Edges 4 | Edges 8 |
   |---|---|---|---|---|
   | Ridged, In, Round 12 | 1 / 0 | 1 / 0 | 2.5 / 0.5\* | 3\* / 2.5\* |
   | Lobed, Out, Round 12 | 1.5\* / 0 | 2\* / 0.5\* | 4\* / 3.5\* | 4\* / 3.5\* |
   | Pleated, Out, Round 8 | 6.5 / 1\* | 8.5 / 1\* | 11 / 8\* | 11 / 8\* |
   | Flat, Out, Round 8 | 20 / 1\* | 16.5 / 1\* | 13.5 / 12\* | 12 / 10\* |
   | Round, Out, Round 12 (no creases) | 4\* / 3.5\* | the same | the same | the same |

   An outward crease adds the pot's own curve to its own: 30 mm from the axis, a crease rounded to 4 mm turns at about 3.5 mm. Suggestions: make Edges the radius of the wall itself, or start Edges a little above half a bead (5 mm). Then test Ridged with In on a narrow neck.
3. **A seam quirk** (the stars in this document). Filed as #59: the flagged point is the end of the seam's ramp.
   - *The cause:* many waves or bumps round raise the points on every layer, even where the Morph is zero. Near the seam's climb, a jog of under a millimetre, read on points about 1.2 mm apart, is then flagged as finer than the bead.
   - *Today's app shows it too, with a map of your own:*
     - the Bud vase with five rows of 32 zeros over one row of `90` × 16, at Strength 0.5–2 mm and Softness 0–8;
     - it warns "Pattern finer than the bead can print at 200 mm";
     - the pot gets 5,365 points (about 128 a layer), against 2,710 (about 64) with no warning as shipped;
     - the one flagged point is on the 200 mm layer, 8° past the seam's start.
   - *Suggestion:* give the extra points only within the Morph's range, or read the curvature over at least half a bead.
4. **Fade's start.** 20 mm suits a cut of up to about 8 mm of Strength (§2.2). Past that, a cut needs about 2.5 × Strength. Suggestion: start Fade at the larger of 20 mm and 2.5 × Strength, or have the guide say so.
5. **Up's fineness.** The checks don't catch a wave up under four layers (V5). Suggestion: the guide says Up at most the range / 20 mm, or a warning does.
6. **Strength carried over** (§5.1). Suggestion: a tap takes the smaller of the Strength in use and the starting point's own. If not, the build's list of warnings (the generator doc's §9) should include these four.

## 6. Sources

**Museum records.** Each is one object's page.
- V&A pages are `https://collections.vam.ac.uk/item/<id>/`.
- Met pages are `https://www.metmuseum.org/art/collection/search/<id>`. The Met's pages refused automated reads, so the Met's titles and dates come from its open collection API (`collectionapi.metmuseum.org`, version 1.1).

| Id | Object | Used for |
|---|---|---|
| V&A O16588 | maebyeong, Korea, 1150–1200: "The body is divided by vertical grooves into eight lobes." | W1 |
| V&A O341831 | Sèvres vase, 1762: "the shoulder and upper part fluted, the lower part smooth" | W2 |
| V&A O158021 | bowl, Anthony Nelme, 1691–92: "gadrooned, spreading foot, the lower part of the body decorated with pierced, swirling cut-card fluting" | W3, W4 |
| V&A O5483 | pressed-glass bowl, "Gadroons pattern", 1887 | W3 |
| V&A O6091 | ale glass, 1760–80: "Mould-blown and wrythen" | W4 |
| V&A O6522 | glass flask with spiral fluting, 19th century | W4 |
| V&A O6525 | Fazzoletto (handkerchief) vase, Bianconi and Venini, 1949 | W7 |
| V&A O1769821 | bronze bamboo vase, Takahashi Ryōun | W8 |
| V&A O1819020 | vase, Keith Murray, about 1933: "five bands around body", "a short neck with three raised bands", "thrown on the wheel and turned on the lathe" | W9 |
| V&A O168174 | "Facet", Bodil Manz, 1982 | W12 (Facets) |
| V&A O324071 | sauce boats, Ramsden & Carr, 1909–10: "facetted appearence with a planishing hammer" | B4 |
| V&A O3250 | Savoy vase, Alvar Aalto, 1936, mould-blown | M1 |
| V&A O1140848 | moon jar, Young Sook Park: "formed of two thrown parts that are joined at the belly, which recall similar ceramics made in 18th century Korea" | M2 |
| V&A O1488660 | Worcester tea cup: "Moulded with an oblique wavy fluting." | M3, §4 |
| V&A O22240 | celadon bowl, Korea, 1200–1250: "the outer wall is composed of overlapping rows of lotus petals" | M4 |
| Met 42268 | melon-shaped ewer, Goryeo, first half of the 12th century | W1 |
| Met 666643 | six-lobed melon-shaped teapot, Yixing | W1 |
| Met 577668 | fluted bowl, Roman, green glass | W2 |
| Met 324289 | fluted bowl, Achaemenid, gold | W2 |
| Met 460567 | ribbed bowl, Roman, 1st century: "stamped with a circular mold to form the ribs" | W2 |
| Met 49328 | gadrooned dish, Arita | W3 |
| Met 47400 | dish with chrysanthemum-petal rim, Shiwan, 18th century | W5 |
| Met 42296 | bowl with foliate rim, Goryeo | W6 |
| Met 461209 | foliate-rim plate, Jun ware | W6 |
| Met 484662 | Fazzoletto vase, Bianconi, about 1949 | W7 |
| Met 47823 | bamboo-stem flower holder, Takatori, about 1820 | W8 |
| Met 770970 | triple bamboo vase, Minton | W8 |
| Met 453244 | vase with moulded diamond pattern, 10th–11th century | W10, §4 |
| Met 668743 | paneled pitcher, 1829–33 | W12 |
| Met 447745 | faceted bottle | W12 (Facets) |
| Met 2680 | Hobnail creamer, after 1886 | B1 |
| Met 187161 | Pineapple cup (hanap), 17th century | B2 |
| Met 451764 | cup with moulded honeycomb pattern | B3 |
| Met 250099 | indented beaker, terracotta, Trier, mid-2nd to early 3rd century | B5 |
| Met 245783 | indented beaker, glass | B5 |
| Met 41637 | snuff bottle in the shape of an ear of corn | left out |
| Met 45432 | moon jar, Joseon, second half of the 18th century | M2 |
| Met 37664 | lotus bowl, Vietnam, 14th century | M4 |
| Met 4565 | face jug, Edgefield District, South Carolina, about 1867–85 | M6 |

**3D-printed clay and its tools.**
- **CoilCAM.** S. Bourgault, P. Wiley, A. Farber and J. Jacobs, "CoilCAM: Enabling Parametric Design for Clay 3D Printing Through an Action-Oriented Toolpath Programming System", CHI '23, DOI [10.1145/3544548.3580745](https://doi.org/10.1145/3544548.3580745); open copy at <https://par.nsf.gov/servlets/purl/10466841>. Quoted:
  - "five function operators: linear, sinusoidal, square wave, staircase, and exponential";
  - "a square wave function operator with a duty cycle of 25%";
  - the operators "better aligned with ceramic form creation";
  - "neighboring layers overlap each other at least partially to ensure the integrity of the structure";
  - "shift layers through translation to create a tilting form, or iteratively rotate each layer to create a twisted form";
  - a flask "wider than deep";
  - Pilar Wiley's coils wound "in a spiral".
- **Emerging Objects, POTTERWARE:** <https://emergingobjects.com/project/potterware_litev2/>. Its waves are Sinewave, Square and Sawtooth, with Repetitions, Amplitude and Twist; "Adjust wave Frequency for how many curves you want at the top."
- **Emerging Objects, GCODE.Clay (2016):** <https://emergingobjects.com/project/gcode-clay/>. "clay being woven, threaded, curled, as it droops away from the surface".
- **Olivier van Herpt:**
  - Dune Vase, <https://oliviervanherpt.com/dune-vase/>: "the sinuous ridge of its sharp edges";
  - Dunes, <https://oliviervanherpt.com/dunes/>: "non-round forms";
  - White Textured Vase, <https://oliviervanherpt.com/white-textured-vase/>: "Spiralling together in the form of a vase";
  - Solid Vibrations, <https://oliviervanherpt.com/solid-vibrations/>: a "speaker rig mounted below the build platform" makes "moiré patterns".
- **Jonathan Keep:** <https://www.ceramicsnow.org/jonathankeep/>. "the shapes of his forms are drawn in computer code"; they "mimic natural patterns, processes and growth structures". His own site, <https://www.keep-art.co.uk/clay-3d-printing>, is on printing, not forms.
- **Unfold, L'Artisan Électronique:** <https://unfold.be/pages/l-artisan-electronique.html>. A virtual potter's wheel, "akin to coiling". It shapes a profile, which Vasecreator already has, so it adds no Morph form.
- **WASP:** no first-party page with form detail was found, so it is not cited.

**The app.**
- [The Morph generator](../design/v2-morph-generator.md): D141–D153; §4.5 (the formulas), §5 (today's maps), §7 (picking a starting point), §9 (checks) and §10 (left out).
- [`v2-design-brainstorm.md`](../design/v2-design-brainstorm.md): D101 (the lean limit), D114 (the Pattern's hold-back), D116 (a map of your own), §9.2's V5 (two layers a bump).
- Code:
  - `core/checks.js`: `markCurvature`, the 4 mm curvature limit;
  - `core/toolpath.js`: `pointsNeeded`, and the lean check against the layer below;
  - `core/design.js`: `leanLimitMm` (6 mm on an 8 mm bead) and `minRadius` (16 mm);
  - `core/morph.js`: `SHAPES`, `levelValues`, `MORPH_DEFAULTS`;
  - `core/guide.js`: `MAPS`, with its `example`;
  - `library/presets.json`: the eight presets.
