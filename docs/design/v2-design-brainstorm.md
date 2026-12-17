# Vasecreator v2: the design experience

- **Date:** 2026-11-23
- **Status:** Approved by the owner on 2026-11-23. This is the input for implementation planning.
- **Builds on:** [`docs/research/toolpath-foundation.md`](../research/toolpath-foundation.md), the "research" below. Section numbers such as §5.2 refer to it. This document doesn't repeat the research; it says what to build on top of it and where it departs from it.
- **Decisions:** D0–D5 are in research §11.1. New decisions start at D6 (§3). D101–D112 come from the owner's review of 2026-11-30, and D113–D127 from the owner's answers of 2026-12-03 to the questions that review left (§3). What is still open is listed there. Calls I made without an explicit owner decision are listed separately (§17), so they can be checked.

**How to read this document**

- §1–§7 say what v2 is, who it's for and why, and what is fixed.
- §8–§12 describe the interface and how each part behaves. They are what a builder plans from.
- §13–§14 cover the data model and architecture changes against the research.
- §15 is the release order, §16 answers the research's open questions, §17 lists my calls, and §18 lists what is left to the builder.
- Sketches are in text. The clickable mockups made during the brainstorm are throwaway and not in the repository.

---

## 1. Summary

Vasecreator v2 is a free, browser-based design tool for 3D-printed clay vessels. It keeps what makes today's app pleasant: you shape the pot directly in a 3D view and fine-tune it in a sidebar. Underneath, it computes the real nozzle path, and the pot on screen is drawn from exactly that path, bead by bead, in a clean white. What you see is what prints.

The design is everything. While designing, nobody has to think about clay, layer counts, material or printers. You start from a tile (your last design, a preset or a saved design), shape the profile, click a seamless pattern swatch, blend it into a second pattern, and watch every change live. A history column lets you go back to any earlier step. Advanced options, such as exact profile points and the profile curve type, sit behind one button, so the main menu stays easy to follow.

Only at the end, in *Prepare print*, do printing matters appear: one or two walls, a generic gantry printer, a final check and the G-code download.

v2 is built next to today's app in its own folder, previewed at `vasecreator.com/v2`, and replaces today's app when the first release is complete.

---

## 2. Intent and the why

- **The product is the design step.** D4 put the weight on "a really good interface" before G-code. In the brainstorm the owner sharpened it: "in the end it's all about design".
- **Clay first, at high quality.** The first users have high-quality clay printers and expect the best possible result. Professionals using robot arms may follow later.
- **Free and open stays the strategy (D0).** The research found the free, browser-local, open-source slot empty (research §1, finding 2). Potterware gates export behind a subscription, and WASP App builds G-code on its server.
- **Toolpath-first is the foundation.** The research established why (research §1, §3.7): the printer runs a path, and texturing a mesh and slicing it fails for clay. This document is about the experience on top of that foundation.

---

## 3. Decisions

D0–D5 stand as recorded in research §11.1. These were added in the brainstorm. "Owner" means the owner said it. "Accepted" means I proposed it and the owner approved it, either outright or after seeing it in a mockup.

| # | Decision | Source |
|---|---|---|
| D6 | **Clay only for now.** FDM output is out of this round. This narrows D1, and the FDM half of D2, until a later release. | Owner |
| D7 | **Design in bead terms, never in "clay" terms.** Bead width and layer height are plain design settings (under *Layers & seam*). They drive the bead preview and the checks. The design view never mentions clay. | Owner (the setting itself: accepted) |
| D8 | **Overhang limit: 45° from vertical by default.** Going past it shows a warning and colours the affected beads. It never blocks designing, and the limit can be changed. **The limit in degrees is revised by D101** (issue #10): the setting is now the share of a bead that rests on the bead below, and the angle is a readout. The rest stands. | Owner (45°); accepted (how it shows) |
| D9 | **One generic gantry printer.** Output targets a Cartesian gantry printer with editable bed, origin and extrusion settings. Named printer profiles, robots and other output compatibility come later. | Owner |
| D10 | **Planar layers with a seam, plus a bottom infill.** The nozzle steps up at a seam ramp. There is no continuous-spiral mode. Non-planarity is out for now. | Owner |
| D11 | **Footprints: circle and rectangle.** Polygons and custom 2D outlines come later, under Advanced. | Owner |
| D12 | **Design in the 3D view, as today.** Profile points are dragged on the pot. The left sidebar is where everything is fine-tuned, and every number can be dragged or typed. | Owner |
| D13 | **A Designs screen of rectangular tiles:** your last design first, then three presets, then your saved designs. *Save design* adds a tile. | Owner |
| D14 | **History:** every change is kept and shown as a vertical column of thumbnails on the right, newest on top. Click one to go back. Undo and redo also work. | Owner |
| D15 | **Beads only.** No lines view, no layer-by-layer playback, and no layer count or material amount in the design view. **One exception, D111** (issue #20): the Pattern's From and To are wall layers, shown with their height in mm. | Owner |
| D16 | **Patterns start as small seamless swatches you click.** They come from a bitmap pattern generator (motifs such as out-in-out, arranged as stripes, brick and so on), and they always wrap round the pot a whole number of times. | Owner |
| D17 | **Two patterns, A and B, that blend.** *Even*, *Fades up* or *Middle* sets where B takes over, and an amount works as the multiplier. Transitions are always gradual. This replaces the research's curves over height and rules list. B can be *Plain*, which gives a fade to a smooth surface. | Owner |
| D18 | **No height rail.** Where the pattern starts and stops is two numbers. | Owner |
| D19 | **Advanced is a button under the history,** with the same width and colour as the history card. Switching it on adds the advanced sections to the sidebar: profile curve, exact profile points and footprint. **Reversed by D33** (issue #1). | Owner |
| D20 | **Everything updates live.** Every control, Advanced ones included, updates the pot while you drag. Editing never moves the camera. | Owner |
| D21 | **Visual style.** Pots and pattern swatches are a clean, professional white. The chips at the top right (warnings, size) use the same small corner radius as the buttons, and the size chip sits to the right of the warnings chip. | Owner |
| D22 | **Phone layout.** The pot gets the top 40 % of the screen and the controls a fixed 60 % below it. Nothing covers the pot. **The 40/60 split is revised by D31** (issue #1); the principle stays. | Owner (principle); accepted (40/60) |
| D23 | **Geometry morph** is an advanced feature in a later release: a bitmap, softened with a Gaussian blur, reshapes the whole form, with blend numbers. | Owner |
| D24 | **The pattern editor** (making your own patterns) comes right after the first release. | Owner |
| D25 | **Build v2 next to v1** in its own folder, served at `vasecreator.com/v2` as an open preview, and swap when the first release is complete (§7). | Owner |
| D26 | **After launch, every later item is written up as a GitHub issue,** clearly documented. §15.4 lists them ready to copy. | Owner |
| D27 | **With 2 walls, the inner wall is smooth by default,** set behind the outer wall's deepest groove so the walls never cross. A toggle makes it follow the pattern instead (fused, even thickness). | Owner |
| D28 | **Issue #1: five steps in a fixed order: 1 Shape, 2 Pattern, 3 Layers & seam, 4 Base, 5 Print.** Shape holds everything about the form (size, footprint, twist, profile curve, profile points, geometry morph). Print is Prepare print. Any step can be opened at any time; nothing is locked. The current step is dark, the others light grey. Each step ends with *Next*. See [the journey design](v2-guided-journey.md) | Owner (order, free movement, two shades); accepted (Print as step 5) |
| D29 | **Issue #1: in Shape the pot is shown plain;** the pattern comes back from step 2 on | Owner |
| D30 | **Issue #1: presets are shapes; patterns are picked in the Pattern step.** On the Designs screen the presets show as plain pots and open on Shape with no pattern. Your own saved designs open whole | Owner (separation); accepted (saved designs open whole) |
| D31 | **Issue #1: on a phone the steps are a bottom bar with an emblem per step.** The pot gets most of the screen; the controls sit in a compact area between the pot and the bar, one part of a step at a time, picked from a row of buttons. Revises D22's 40/60 split; nothing covers the pot | Owner |
| D32 | **Issue #1: on desktop the same five emblems sit at the top of the left panel,** and a step shows all its parts under small headings | Owner |
| D33 | **Issue #1: the Advanced button goes** (reverses D19). Profile curve, profile points and geometry morph become parts of Shape; Footprint appears once, in Shape | Accepted |
| D34 | **Issue #1: the Twisted column preset gets rounded square corners,** so its twist shows on the bare shape (revises C4) | Owner |
| D35 | **Pattern studio (issue #3): two kinds of surface detail.** *Detailed morph* is today's mm-scale relief (A/B, blend). *Pattern* is a new bead-scale bitmap matched to the layers. Morph stays as it is. See [the pattern studio design](v2-pattern-studio.md) | Owner |
| D36 | **Detailed morph moves to Shape, beside Morph; the Pattern step holds only the bitmap Pattern.** Phones get one dock tool with a *Large · Detailed* toggle. Shape shows Morph and Detailed morph (revises D29) | Accepted |
| D37 | **One bitmap row is one layer, always; one cell is one node (a single toolpath point),** with straight lines between nodes | Owner |
| D38 | **Cells are in, flat or out;** one Depth in mm, from 0 to ½ bead width | Accepted |
| D39 | **Pattern columns are aligned:** the same nodes on every layer in range, whole repeats, no seam | Accepted |
| D40 | **Density is one slider for the node spacing around** (½ to 3 bead widths, snapped to whole repeats), shown as mm spacing or points per layer; the face set last stays fixed. Rows never scale. **Where it is measured is revised by D105** (issue #14): on the average layer, not the narrowest | Owner (slider, point count); accepted (details) |
| D41 | **The Pattern has its own From / To** (a second bracket); one Pattern, no A/B; it starts and stops sharply. **In layers since D111** (issue #20) | Accepted |
| D42 | **Pattern filters that never change the drawing:** Fade (Even, Fades up, Fades down, Middle, Diagonal, plus an amount) and Soften (blur, 0–2 cells, default 0). Detailed morph's blend gains *Fades down* (extends D17). **Soften is at most 1 cell since D106** (issue #15) | Owner (idea); accepted (set) |
| D43 | **Bead-support rule:** warn where a node sits more than ½ bead width off the node below. The Pattern's own steps are exempt from the 45° and fineness rules. Warns, never blocks. **Revised by D102** (issue #11): it is a note, not a warning, since clay bridges; the 45° rule is D101's rest share now. **Revised again by D115** (issue #26): a warning where beads hang free for more than three bead widths along the path | Accepted |
| D44 | **The warnings card is the one place to set each rule** (overhang limit moved there, bead support, fineness). The overhang limit is *Bead resting* since D101 | Owner (idea); accepted (placement) |
| D45 | **One 2D editor for Pattern and Detailed morph:** node scale and crisp, or a coarse grid drawn soft. Motif layouts become quick fills, and the `motif` recipe kind goes (replaces D24) | Accepted |
| D46 | **The editor edits one tile** with cell, row, column and diagonal operations (Set, Invert). It never covers the pot: the lower half on phones, a wide panel on desktop, with repeats shown dimmed | Owner (operations); accepted (layout) |
| D47 | **A starter library of about 8 Patterns** (Knit, Rib 1×1, Rib 2×2, Brick bond, Seed, Herringbone, Basket, Diamond). **Revised by D115** (issue #26, 2026-12-04): their defaults no longer pass bead support on the default pot. On the Classic vase, put on with one tap, Brick bond, Herringbone, Diamond and Basket warn that the Pattern bridges (longest free runs 48.2, 34.0, 28.8 and 27.0 mm against 24 mm, read on `buildToolpath`'s path) | Accepted |
| D48 | **Patterns are saved apart from designs** (the whole setup except From / To) and apply to any design; the design keeps its own copy. Stored as a compact `bitmap` recipe of up to 64 × 64 | Owner (separate); accepted (details) |
| D49 | **App-wide: the *Next* buttons go** (reverses that part of D28); single-task buttons are icons with text as tooltip, long-press label and accessible name | Owner |
| D50 | **No backwards compatibility** for the pattern studio: old files, saved designs and the golden G-code may change | Owner |
| D51 | **Issue #3 folds into the pattern studio,** built on `t3/pattern-studio` from `t3/guided-journey` in six slices | Accepted |
| D52 | **Presets open with their Detailed morph** (narrows D30); only the Pattern is left off | Owner |
| D53 | **Detailed morph grids keep *Sharp, Soft, Round*** | Owner |
| D54 | **The Detailed morph's A/B blend gains *Diagonal*,** the Pattern Fade's winding band | Owner |
| D55–D68 | **The pattern studio after its slices:** the editor (D55–D57), a layer of cell points and Soften's points (D58, D59), the seam (D60, D65–D68), the standard depth, layer and spacing (D61, D62, D64), and the Detailed morph removed (D63) (details: [the pattern studio](v2-pattern-studio.md) §2). **Revised by the review of 2026-11-30:** D64 by D105, D66's left edge and D67's single point by D108, D65's range in mm by D111. D61's starting depth stands, with every Pattern holding back on slim parts (D114); D68's straight step at the seam goes (D113) | Owner; D66 and D68 are the builder's, agreed by the owner |
| D69–D72 | **Facets and Slant,** from recreating two vases (details: [recreating vases](v2-recreate-vases.md) §3). **D70 and D72 are revised by D112:** Slant is a turn in degrees | Owner |
| D73–D77 | **The base infill:** Spiral and Lines, the sealing rules, base flow, base layers in pairs (details: [the base infill](v2-base-infill.md) §5) | Owner |
| D78 | **Sits:** the Pattern centred on, cut into or standing out of the plain wall (details: [the pattern studio](v2-pattern-studio.md) §2). **Inset is the default since D106** | Owner |
| D79–D87 | **The paint brush,** removed the same day at the owner's request (details: [the paint brush](v2-paint-brush.md)) | Owner (D79–D82); the builder's (D83–D87) |
| D88–D100 | **Co-design with an AI** (details: [the co-design design](v2-co-design.md)). **D90 is revised in part by D110:** the AI is told the limits up front | Owner |
| D101 | **The overhang rule is the share of a bead that rests on the bead below** (issue #10). At least a quarter of a bead's width must lie on the bead below, so a layer may move sideways up to three quarters of a bead: 6 mm on an 8 mm bead. The share is the setting (*Bead resting*, in the warnings card); the angle is a readout from the bead width and the layer height, about 50° at 8 × 5 mm, and the warning names it: "Leans past 50°". The check stays before the Pattern: the profile, the footprint and the Morph. Revises D8 | Owner, 2026-11-30: "a quarter of the next layer supported by the previous layer". Built 2026-12-01 (`952d524`). A saved angle is dropped, not converted, and the design stayed version 6: the builder's |
| D102 | **The Pattern's bead support is a note, not a warning** (issue #11). Clay bridges. The note reads "Pattern bridges at …". It is listed in the warnings card and can be picked to colour its beads in a quiet colour, but the chip does not count it, Print never blocks on it, and an AI gets it under `notes`, as something to know, not to fix. Its setting stays in the warnings card. Revises D43 | Owner, 2026-11-30: "an overhang caused by a Pattern should not directly result in a warning, as bridging could work". Built 2026-12-01. Measuring the bridge itself was left for later: D115 measures it, and since it was built (2026-12-04) bead support is a warning past three bead widths |
| D103 | **Higher size caps** (issue #12). Height, width and depth up to 3000 mm (a point's radius and a hole up to 1500 mm), bead width up to 40 mm, layer height up to 25 mm, and what scales with them. A slider keeps a range that suits the pot; typing goes to the cap. "Layer height is unusual for this bead" stays, and so does the toolpath's point budget | Owner, 2026-11-30: "a robotic printer could print 2 m high". Built 2026-12-01. A 3 m pot on a phone is not checked yet (#27) |
| D104 | **No base to start; a Base switch turns one on** (issue #13). A new design, every preset and a pot an AI starts are open at the bottom. The Base step shows one switch, *Base*, off. On, it starts two layers of spiral and shows the layers, the infill and the hole; off, it hides them. The AI asks "No base, a closed base, or a base with a hole?". A saved design keeps the base it has; a file without a `base` gets none. Revises §9.4 and the base in C2 | Owner, 2026-11-30: "a base is an option; then you should be able to select one". Built 2026-12-01, on desktop and in the phone dock |
| D105 | **The Pattern's spacing is measured on the average layer, half a bead at least, one bead to start** (issue #14). Measured on the average length round the pot over the Pattern's layers. Half a bead width to three. A new Pattern starts one bead width apart, so its points follow the pot: about 43 a layer on a pot 110 mm across with an 8 mm bead. The readout still shows the narrowest and the widest layer. A saved Pattern with a finer spacing gets half a bead. Revises D40 and D64 | Owner, 2026-11-30: "based on the average curve length around the pot". Built 2026-12-01. Some starters still warn on some presets (#26) |
| D106 | **A new Pattern starts Inset; Soften is at most one cell** (issue #15). Inset for a person and for an AI that names no `sits`. A saved Pattern keeps its `sits`; one with more Soften gets 1. Revises D42 and D78 | Owner, 2026-11-30: "the default pattern should be inset", "maximum soften should be one cell". Built 2026-12-01. A setup in My patterns saved without a `sits` stays Centred: the builder's |
| D107 | **Twist is a slider that snaps** (issue #16): −180° to 180° in steps of 5°. Typing takes any whole degree up to 720° either way, as before. The phone dock's dial steps by 5° | Owner, 2026-11-30: "twist should snap and should be a slider". Built 2026-12-01 |
| D108 | **The seam ramp is 2 points at least, and inside a Pattern the seam steps point by point** (issue #17). A saved design with 1 point gets 2. Inside a Pattern a fixed or following seam takes the point nearest its angle, on any column of the drawing, not the drawing's left edge. Every layer in the range keeps that column, so a lap is still whole tiles (D65 stands); Hidden keeps the quietest column (D66). The Seam angle control steps by one point's angle there, so every step moves the seam. Revises D67 and the left edge in D66 | Owner, 2026-11-30: "the minimum ramp should be 2 points, with the angle snapping to the individual points". The ramp built 2026-12-01, the seam 2026-12-02 (`119395d`) |
| D109 | **An AI can draw a Pattern of its own** (issue #8). The guide explains the drawing (one row a layer, one cell a printed point, `+ 0 -`, at most 64 a side) with a worked example, and says what prints: a tile meets itself on every side, no cell goes straight from out to in between two rows, start coarse. A drawing may be written as rows, top row first, one string a row; the app keeps it in its one format. A drawing that is refused says why ("only + 0 - are cells", "at most 64 cells a side") | Owner, 2026-11-30: "pattern generation by an AI often goes wrong". The guide built 2026-12-01; rows and the reasons 2026-12-02 (`958dbe8`, guide version 4) |
| D110 | **The AI is told the limits up front, and each pot's own numbers** (issue #9). `get_guide` lists the least and the most of every setting, read from the code. Every answer with a pot carries `numbers`: how far it may lean, the deepest Pattern, the spacing range and the smallest radius for its bead and layer height, its layers, its grid (points round × layers, and a cell's size in mm) and, with a Pattern, the Pattern's own grid and its tiles round and up. A value outside a limit is still corrected and said, never refused. Revises D90 in part: the published schema still names no limits | Owner, 2026-11-30: "max limits should be taken into account, and should not be restrictive". The limits built 2026-12-01, the numbers 2026-12-02 (`958dbe8`) |
| D111 | **The Pattern's From and To are wall layers, with mm beside** (issue #20). The design keeps the first and the last layer the Pattern prints on, counted from 1 at the first wall layer, above a base if there is one. The controls and the blue bracket step one layer and show both: "layer 3 (15 mm)". The layer height and the base keep the same layers, so the drawing's rows stay where they were. The height keeps the first layer, and a Pattern that ran to the top still does. The AI sets the range in layers. A saved Pattern gets the layers its heights printed on (design version 7). An exception to the rule that the design view speaks in mm, not in layers (D7, D15): in the Pattern a row is a layer. **The layer height is revised by #44:** it keeps the Pattern where it is on the pot, on the layers nearest its heights; the base still keeps the layers. The rest stands | Owner, 2026-11-30: "from pattern to no pattern should be layer based, not height based". Built 2026-12-02 (`b62a20d`). A To in the wall's upper half keeping its distance under the rim, in place of a "to the top" value of its own, is the builder's, as is the base keeping its layers under #44: it is set in whole pairs (D76), and its 20 layers at most can't hold a 10 mm base at 0.2 mm layers |
| D112 | **Slant is a turn round the pot in degrees a layer, from −8° to 8°, and the seam turns along** (issue #19). Each layer's points turn that much further than the layer below, so they lean: stripes are straight lines, not stairs, and every value shows, on a 2-cell rib too. The seam stays on one column of the drawing, one slanted line; above and below the Pattern it walks back to its own place, a bead width a layer at most. Per facet (D71) each face takes its own slant between Slant and To, in degrees, moved in whole cells, and the seam holds (D72). A slant saved in cells gets the degrees that lean as far on the Pattern's average layer. Revises D70, and D72 for an even slant | Owner, 2026-11-30: "slant should be a rotation in degrees, with a maximum of 8 degrees per layer. The seam should be corrected for it". Built 2026-12-02 (`8dac91f`). A slanted ramp of at least four times the turn a layer is the builder's |
| D113 | **The first and last wall layers climb with a growing bead** (issue #18). On the first wall layer above a flat one the bead climbs the whole lap, from flat to a full layer, with less clay where it is lower; on the top layer it stays level while the bead thins out, as a slicer's vase mode does. The flow follows the bead's height in the G-code, and the preview shows it. No step straight up at the seam. Replaces the step in D68. **Revised by D129** (issue #43, 2026-12-11): this is the seam style Spiral ends, and Planar is the standard | Owner, 2026-12-03 (the first of #18's candidates). Built 2026-12-03 (`19e52d0`, branch `claude/issue-18-growing-bead`), after the review of 2026-12-04 (`079d065`, `ac46ef2`, `42e6b53`, `f709101`), and after the second review the same day (`c5915ad`, short pots; `4a2d087`, the AI's pictures count each point's layer from the layer table, not from its height, which under the rim runs past the layer's top). A ramp as long as the lap with the same flow, and fewer, larger steps, are dropped. The builder's: the climb changes between the whole lap and the seam ramp over six layers (`CLIMB_LAYERS`), so from one layer to the next at the same place of the lap the wall climbs between one and 1.17 layer heights. Read on the printed path by angle round the axis, the gap under a full bead on every preset with every starter (inset or centred, no base or two base layers) is 0.89–1.21 layer heights: up to 1.21 where a Rib 2×2 starts on a lap that catches up and its first row walks back a bead width to its column (D65), so the next lap's ramp lies a little ahead of the one under it. With five layers (1.2) that came to 1.26 at the foot of the Petal bowl, the Oval flask and the Drape vase, past the 1.25 the gap test allows (four would give exactly 1.25 everywhere). The layers under the rim climb up to 1.17 layers a lap and end above their own top, by up to a layer, the one under the top at the rim. Layer 0 on the bed stays flat, so without a base the bead grows on wall layer 1, for the owner to check: the issue's table counts the Classic vase's layer 1 as the first wall layer above a flat one, the old layer 0 was flat already, and a bead growing from nothing on the bed would leave the pot no first layer to stick with. Off the wall's body every bead is as high as the gap under it, outer and inner wall, read on the layer below's path at the same place (with a twist, at the same angle round the axis), and the flow follows that height linearly, the mean along each move: the clay the growing and thinning beads leave out goes into the laps that catch up and those under the rim, so each preset's G-code uses within 0.2 % of the clay it did before D113 (the Twisted column 0.19 % less, the Petal bowl 0.10 % more, the others within 0.04 %). On the body every bead is a full layer, written as before. Warnings, the refill list, the G-code's `;Z:` and `{layer_z}` give each layer's top, (i + 1)·h, where the path near the rim runs above it. A pot too short for both ends (the top fewer than seven layers above the growing bead's) caps the climb with a line rising 1.17 layers a lap from where the growing bead's layer ends, so the growing bead still climbs from flat to a full layer and no more, and keeps a no-clay step at the top layer's seam of 1 − (top − F − 1)/6 layers (F the growing bead's layer). With 5 mm layers, on the bed: 0.83 of a layer at 20 mm high, 0.67 at 25 mm, 0.5 at 30 mm, 0.33 at 35 mm, 0.17 at 40 mm, none from 45 mm; on a base of two: 1 at 20 mm, 0.83 at 25 mm, 0.67 at 30 mm, 0.5 at 35 mm, 0.33 at 40 mm, 0.17 at 45 mm, none at 50 mm. That is past a quarter of a layer, done-item 1's limit, from 20 to 35 mm on the bed and from 20 to 40 mm on a base of two (35 and 40 mm are new: before the second review the growing bead climbed 1.17 layers on every pot too short for the climb, 20–45 mm on the bed and 20–50 mm on a base of two, with 0.16 of a layer of air under its end, and the top seam stepped a sixth of a layer less below 45 mm, 50 mm on a base of two), and past half a layer, where D121 warns, at 20 and 25 mm on the bed and 20 to 30 mm on a base of two. The top bead follows the gap under the level rim there too, from up to 1.91 layers at 20 mm (1.99 on a base of two), so no bead on a short pot has air under it (before, up to 0.79 of a layer under the top bead, 4.77 mm on a base of two). With two walls the inner loop runs level where the outer wall ended, as high as it climbed, the top layer has none of its own when the layer under it ends at the rim, and near the foot and the rim the inner wall stands behind the row of the layer above too (D123's row). A fixed seam on a twist takes its angle where the layer ends. The AI's pictures draw full layers; the solid's inner skin follows the inner loop's height |
| D114 | **A starter stays two thirds of a bead deep, and holds back on slim parts** (issue #26). D61's starting depth stands. Where a starter would leave the wall too narrow for the bead (the slim necks of the Bud vase and the Oval flask), it is less deep there by itself, and only there, so a starter put on with one tap raises no "Too narrow for the bead". Every Pattern holds back so, not only a starter, with no switch; the panel says where in a short note, such as "Less deep at 120–160 mm" | Owner, 2026-12-03: "2/3 supported by the previous bead is good, the warnings should be adjusted accordingly", yes to a starter that holds back on narrow layers, and yes to every Pattern doing so. Built 2026-12-04 (`efed252`, the guide `f5c9aea`, the panel's note `440b9d6`; after review round 1 `93b5352`, and the words on its one exception, #382, `8c593f5`; branch `claude/issue-26-hold-back`). The builder's: a layer keeps one share of its depth, 0 to 1, worked out with the wall model and not stored, so the design does not change; the share is read on every outer wall point as the toolpath lays it out (seams, the ramp's blend with the row below, the height under the rim), from the top layer down, and each row is held for its own depth at each place (as first built, for the deepest any row reaches there, the Oval flask with Herringbone held four layers that kept 2.2–4.4 mm clear); with two walls the rows beside an inner loop fit at each of the loop's own points too, and the rows that set a smooth loop are held for it first, so the second wall keeps D123's 7.2 mm and 6 mm a layer, and the preview reads `finish.walls`, so it holds as the print does; the deepest bead keeps 0.01 mm off two bead widths (with none it came 4e-15 mm under, and the inner loop flagged that on three pots); a wall at two bead widths, or within that 0.01 mm of it, keeps none of the depth (as first built it was left out: a straight pot 16 mm in radius with Knit said "Too narrow for the bead between 15 and 95 mm", now "Less deep at 15–90 mm"); where the shape itself is narrow nothing is held. Measured on the 64 pots (one script on both branches, `computePreview` of `setLayerPattern` on `shapeOnly(normaliseDesign(preset))`): "Too narrow" on 10 of 64 Inset before (the Bud vase and the Oval flask, five starters each), none after; held on those 10 alone (`buildToolpath` with `finish.walls`): the Bud vase at 105–200 mm (Knit and Diamond 110–200), least share 0.550–0.552, the Oval flask at 15–20 and 140–170 mm (Diamond 15 and 145–170, Herringbone 155–170 alone), least share 0.596–0.648; never Centred, on the Classic vase or a cylinder. Every held layer's deepest bead lies 16.010 mm from the axis. Measured with review round 1's scripts, on 372dd10 and on `93b5352`: 3840 designs (the 64 pots, each under 10 changes of shape, walls or layers by 6 of the Pattern, none among them) where the print's inner loop is clamped and the preview says nothing, 63 → 0; held layers more than 1 mm clear of the limit (the 64 pots at slant 0, ±4° and ±8°) 10 → 0 at slant 0, the most 3.88 → 0.01 mm at any slant; on 600 random designs at each of three seeds, pots made narrow 3, 9, 7 → 0, 0, 1 (seed 23's is the first point of an inner loop on a layer that is not held, a float hair at the loop floor's plain `<`, there before too) and the most held over need 5.37, 5.93, 3.04 → 0.010, 0.038, 0.010 mm. The note reads "Less deep at 110–200 mm" under the Depth, and an answer's `numbers.pattern.lessDeep` says the same; the phone dock's Depth dial does not: on a held pot, as on any, it reads "In up to −10.66 mm from the plain wall · up to ⅔ of a bead", one line, cut off at 390 px already. "Pattern finer than the bead can print", measured again: 11 of 64 Inset (12 before: the Oval flask with Herringbone loses it, its neck held) and 9 Centred (9); the check is as it was, the numbers for the owner. Held less, a deeper Pattern on a slim neck can be finer than the bead: a 3 m Bud vase with Knit softened half a cell says "Pattern finer than the bead can print in 19 places, from 1793 to 2706 mm". #26's acceptance, "Every starter on every preset, as it is put on with one tap: no warning", is revised by D115 (2026-12-04): no one-tap pot says "Too narrow" now, but 35 of the 64 warn, 18 before (D115) |
| D115 | **A bridge is measured as a length** (issue #26). A bead that sits more than *Bridge from* (70 % of a bead width, kept) off the bead below hangs free. It may hang free for a set distance along the path: the bridge length. The bridge length is three bead widths (24 mm on an 8 mm bead), so it follows the bead. Only where a bead hangs free for longer than that does the Pattern raise a warning; a shorter bridge is not flagged. Completes D102, which left measuring the bridge for later | Owner, 2026-12-03: "a bead should be allowed to go unsupported from a set distance. That distance defines the bridge length", and "3 bead lengths"; the 70 % stays until it is measured again. A warning past it, not a note: the owner's, on #31. Built 2026-12-04 (`cca1646`, the guide `f5c9aea`; after review round 1 `6ae6f80` and `17403fe`; after review round 2 `c487070` and `31e5270`, the words `8c593f5`; after review round 3 `7df2ab2` and `04a49dc`, the words `222e88b`; branch `claude/issue-26-hold-back`). The lead's call (review round 1 of #26): a run that crosses the seam is one run; the lap's end joins the next layer's start, the move onto the seam counts, and what is below is read along the path as laid, with no made-up move closing a layer. The lead's calls (review round 2): with two walls a run goes on through the connector in, the inner loop and the connector out, each point read against the clay below, as with one wall; a point that lays no clay ends a run; the words say "along the path", within guide version 7. The lead's calls (review round 3, the last): the seam's effect on the warning is physical (below); the preview's stand-in for the connector out onto the first wall layer lays no clay, as the print's step does; where a flagged run goes over the print's inner loop and connectors, which the preview does not lay, the preview names their heights as the print does. The builder's: the beads of the Pattern's layers and the layer on top of them are read once every layer is laid, in plan, against the nearest place on the clay of the two layers below, where it lies at the height the bead sits on (its foot, within half a layer), so a leaning point (#19) is read between the points below it and a point beside a zigzag's slope below as near as it is (read straight in, Seed on the Square planter was free at 440 points, against 9); a layer's clay is its outer path from its first bead, with one wall to the next layer's first point, with two (`finish.walls`, so the preview reads as the print does) its inner loop instead, and the move onto a layer counts under that layer's own beads from half a lap on, where the lap's end comes round over it; on a base's top the floor, at its own height, from its ring in to the innermost clay laid (each bead marks every one of 720 bins it passes; with two walls the base's inner loop too, in the preview as well), so not over a drainage hole; a run starts on the outer wall and goes on along the path as laid, through whatever the path lays, until a bead meets support or a point lays no clay; it counts the free share of the moves in and out and flags its free beads and the one that ends it; the clay below is read on every lap within half a turn, so a layer that twists more than a turn is read on its nearer lap; the length is a constant, `BRIDGE_BEADS`, not a rule in the warnings card. Measured on the 64 pots (as D114's): a note on 64 of 64 before, Inset and Centred; a warning on 26 of 64 Inset and 24 Centred after (Brick bond on every preset), 24 Inset with two walls, smooth or following. On all 128 one-tap pots the toolpath flags the same beads as the tests' long reading (every bead laid on an earlier layer, each run followed along the path). After review round 2, with the review's scripts on `6cf0129` and on `31e5270`: on 1500 random designs (`fuzz-support.mjs`, seeds 5, 13, 29, 41 and 53, 300 each) the print's flags differed from the long reading on 23 → 1 and the preview's warning from the print's flags on 1 → 0; the one left, seed 13 #235 (on `6cf0129` too), is the floor's model at the threshold: a run of 24.005 mm by the long reading, which measures its end bead 0.328 mm from the nearest bead of the base's fill, and 23.81 mm by the toolpath, for which the floor is solid clay from its ring in; the limit is 24 mm. The seam-scan cylinder with two walls, following and smooth: at every one of 120 seam angles the print flags the beads the long reading finds and the preview warns where it does; no warning at 12 angles (0–15° and 342–357°, where the seam's ramp lays the row below on the stretch and the longest run is 21.6 mm at most), the same 12 as with one wall, against 16 before (18–27° too, a 30.67 mm run cut at the end of the outer loop at 22.19 mm). The warning moves with the seam, with one wall or two (at 21° it reads "between 25 and 35 mm" with two walls and "between 25 and 40 mm" with one), and that is the print, not the readings (the lead's call, review round 3): the seam's ramp (D60) holds a bead, so the longest free run is the recess columns before the seam's column, 12.5, 21.6 or 30.7 mm as the seam's angle puts the next layer's first new bead 12°, 24° or 36° round (the review's `seam-starts.mjs` on that cylinder: 12° at seams of 0–3° and 354–357°, 24° at 6–15°, 0° at 342–351° with 21.6 mm, 36° at 18–27° with 30.7 mm); a third, independent reading, bead by bead at 9° and 21° with one wall and two (`seam-beads.mjs`), finds every bead that holds a run real clay of layers 2 and 3. The readings are steady; the print really differs with the seam. After review round 3, with the reviewer's scripts on `b172178` and on `04a49dc`: on its fuzz forced onto the bed with two walls (`FORCE=base0w2`, seeds 5, 13 and 29, 900 designs) the preview's and the print's warnings differed in words on 1, 1 and 2 designs (the stand-in step on 3, a run's tail on the inner loop on 1) → 0, 0 and 0, and the preview warned where the print does not on 1 → 0; fuzz-support's 1500 read as before, and no warn/no-warn verdict changed with the named heights (2400 designs, one by one). The 128 one-tap pots, the 64 with two walls either way, the 224 of `floorscan.mjs` and `table64.mjs` read as before. With review round 1's scripts, on 372dd10 and on `17403fe`: a cylinder with a 30.7 mm run, its seam at each of 120 angles, disagreed with the physical run at 4 (18–27°) → 0; over a base with a 64 mm drainage hole the first wall layer's cut beads, free for 38.4 mm, were flagged on 0 → 24; with two walls, following and smooth, 2 and 2 → 0 and 0 of the 64 pots disagreed with the review's reading. Herringbone on the Classic vase now says "Pattern bridges at 35 and 75–80 mm" (it said "at 35 and 75 mm": the run at 75 mm reaches its lap's end at 17.7 mm and goes on, 26.4 mm). On the Classic vase, one tap, Inset, the longest free runs are Seed 6.9, Rib 1×1 12.7, Knit 13.1, Rib 2×2 18.3 mm (no warning) and Basket 27.0, Diamond 28.8, Herringbone 34.0, Brick bond 48.2 mm (a warning). Of the 64 pots Inset 26 bridge past three bead widths, 12 past four, 5 past five, 3 past six and none past 6.5 (Centred 24, 13, 9, 5, 4); the Classic vase clears past 6.02 bead widths (Centred 6.54). With any warning: 35 of the 64 Inset (18 before #26, "Too narrow" and "finer") and 32 Centred (9). Revises D47, the pattern studio's §3.8 ("pass bead support on the default pot"), §11.2 ("free of warnings on the default pot") and "the bead-support finding is a note" (§11.11), the presets' starters (v2-presets.md), and #26's acceptance ("Every starter on every preset, as it is put on with one tap: no warning"): on the default pot four of the eight warn, for the owner (§3, "Still open") |
| D116 | **A Morph of your own, worked out** (issue #21). Levels push both ways: the bitmap's own average lies on the outline, lower levels push in and higher ones out, so a bitmap of one level leaves the pot as it was (as the built-in maps do, −1 to 1). At most 64 × 64 cells, as a drawing; a coarser bitmap is stretched over the pot's grid, and the Morph's Softness is its blur. Its first column lies at angle 0, not at the seam, so the form does not move when the seam does. In the first version only an AI writes one; a person picks it in the Morph list as they pick a built-in map, and does not edit it | Owner, 2026-12-03. Built 2026-12-04 (`be06151`, the guide and `numbers.morphMap` `b2db907`, the Morph list `38f4a43`; after review round 1 Softness `5d3e7c0`, the refused map `a845e06`, the guide `28722e5`; branch `claude/issue-21-own-morph`, after `claude/issue-26-hold-back`). The builder's: the map is an `assets` entry under `map:…`, `{ kind: 'levels', name, rows }`, rows of digits top row first, kept exactly as written (`name` defaults to "My map"), named in `form.morph.map`; a level's push is (level − average) / the largest distance from the average, so the level furthest from the average pushes Strength × Blend (Strength stays "the largest push, in or out") and the values stay −1 to 1; a map of one level is kept and prints as no Morph; it goes once round and from the foot to the rim, `repeats` held at 1 (a correction says "a map of your own goes once round the pot"), Repeats hidden in the panel, and a built-in map picked after it starts at its own repeats; a level lies at its cell's middle and the wall runs straight between middles, wrapping round and held at the top and bottom rows' middles; Softness is a Gaussian blur of that in mm, σ Softness / 2, read round the pot against the profile's widest round at fixed heights so the form is the same at any layer height (after review round 1 it is worked in closed form on a table of about 256 points a side, a cell's middle always a point, so it acts from the first half millimetre: it had been an image map's blur of the map's own cells, σ held to quarter cells, and the guide's 8 × 4 example did not change below 30 mm and then jumped); "angle 0" is the pot's right side in the front picture, "right" under the wall picture, and the columns run on counter-clockwise seen from above, the way the wall picture reads (it starts at "back"); a Morph naming a map the design does not hold readable is dropped ("a map of your own needs its levels in assets under the same id", or, when the map was sent and refused, "its map was refused; the correction at assets.map:… says why", review round 1), so a refused map drops the Morph, even sent again under the id of the map in use, which goes too (a refused drawing leaves its Pattern naming a drawing that is gone: it prints plain, with a warning); the AI is told at `form.morph` though its change did not name it (review round 1); maps count towards the 32 assets with the drawings and images ("at most 32 drawings, maps and images" since review round 1); a change of a map's levels reads "Morph map edited" while the map is still there, and a map that goes "Morph map removed" (review round 2; till then a refused one's Morph read "Morph removed" alone, and a refused map kept beside the Morph went with no line), and the assets field is "Drawings, maps and images"; the swatch shows the levels as the pot takes them, round their average; `numbers.morphMap` is in every answer, with or without a map; the design version stays 7, as when Facets were added (a bump would part a browser from the Worker until the Worker is deployed again). Measured: every outer wall point within 9e-8 mm of D116's reading, worked out apart from the code, on 13 cases (seams fixed at 0° and 137°, hidden, following a 90° twist, a −120° twist, two walls, bases with and without a hole, 20 mm and 3 m pots, a 0.5 mm bead, 2.5 and 5 mm layers); where the map meets itself round the pot the largest step between two points is the same as where its 9s meet its 0s inside it (0.497 mm at Softness 0, 0.402 mm at 24; a jump would be 12 mm); the 16 × 8 band's push 5.640 mm at both layer heights, by hand (6.437 mm before review round 1, when σ was held to half a row of cells); preview positions within 8e-6 mm of the toolpath, every toolpath point in the G-code to 0.001 mm, the solid's middle within 0.094 mm of the toolpath at the layer tops (0.033 mm with no Morph), with the 8 × 8 map, a smooth one: a detailed map is further off (see "Still open"). The size of a link and a room (the Classic vase, by a script not in the repository; a room after `start_design` and 25 changes, each a step that keeps its designs): with no map of its own (Lobes) a link of 665 characters, a room of 42,331 characters, a `get_design` answer of 4,188 bytes; the 16 × 8 band 734, 50,408 and 4,868; a 64 × 64 gradient 1,096, 219,984 and 13,240; a 64 × 64 map of random levels 3,608, 219,984 and 13,240; two random 64 × 64 maps a link of 6,406, three none (9,217 past `MAX_LINK_LENGTH`, 8,000: the app says the design is too big for a link, and its file carries it); 32 random 64 × 64 maps (`MAX_ASSETS`) a design of 139,740 bytes, a room of 1,824,557 characters within `STATE_BUDGET_CHARS` (2 MiB) by keeping the designs of 6 steps instead of 20, a socket message of 139,822 characters and an MCP request of 139,147 bytes (both limits 262,144), and a `get_design` answer of 286,688 bytes. No limit was changed. Review round 1 (2026-12-04): Softness changes the guide's 8 × 4 example from the first millimetres, in step (the wall's largest change from Softness 0 is 0.39 mm at 5, 0.78 at 10, 1.51 at 20 and 2.18 at 30; it was 0, 0, 0 and 0.005), and on a 40 mm cylinder it is a Gaussian blur worked apart from the code, within 0.01 mm; a new softness on a 64 × 64 map costs about 3 ms at 4 mm and 5 ms at 24 on the Classic vase (its table is built once and kept), the same softness again nothing, and on a 3 m pot 1 ms in a preview of 430 to 650 ms either way; the lead kept the defaults a Morph starts at (Softness 24, Blend 0.8) and had the guide say them, with a small Softness (0 to 6) and Blend 1 for a detailed map, that a row finer than a layer does not print (untrue, reworded in review round 2), where a level lies and which way round, that on a map mostly of one level that level moves a little too, and how to change a map (the builder's words, 13 lines); the example map is "Four lobes", with Softness 12 and Blend 1; the fresh AI's 64 × 64 spiral ridge, sent with the guide's values (Strength 6, Softness 4, Blend 1) through the tools on `wrangler dev`, stands 5.85 to 5.87 mm proud of the wall beside it from 30 to 170 mm (5.49 mm out, the wall beside it 0.38 mm in), with no correction or warning. Review round 2 (2026-12-04): Softness mirrors the map at the rim and the foot instead of holding it, so its average stays on the outline at any softness (rows 0, 5, …, 5, 0 on the Classic vase: the mean push was −1.41 mm at Softness 100 and −4.66 at 300, now 0.00; Softness 0 and the wrap round the pot as they were; `cc2d8e6`); the table's step is σ / 4 or finer, within 1024 points a side, so any map's blur is within about 0.18 mm of 10 of a Gaussian, 1.8 % of strength × blend (measured in review round 3 by the reviewer's `accuracy.mjs`, 2,003 × 41 points a case against a closed-form Gaussian of the mirrored map: 0.180 mm at most; a random 64 × 64 map 0.126 mm on a 40 mm cylinder, 0.168 on a pot as wide as the Classic vase, 0.153 on a 3 m pot of radius 150 and 0.175 on one 3 m wide), worst where the 1024 points hold the step at about a cell / 15, at Softness 0.5 to 2 on the Classic vase and up to about 10 on a pot 3 m wide (0.03 to 0.1 mm there up to Softness 100); with 3 points a cell it read up to 0.83 mm off; a new softness on a 64 × 64 map costs about 10 ms in the wall model, 20 ms at most seen (1 to 9 ms before), on the Classic vase and on a 3 m pot; Softness 0 is byte for byte as before (`8efc488`). The guide, still version 8, says a row finer than a layer prints unevenly (row 24 of 64 on the Classic vase lies on the 105 mm layer and pushes it 7.76 mm at Softness 0; row 23, between two layers, moves them 0.59 mm at most but a point of the seam's climb 7.76 mm), to keep a row a layer high (`numbers.morphMap.cellMm.high` against `numbers.layerHeightMm`) or soften the map by about a layer, that a map in place of Facets starts again at the defaults (`newMorph` does not keep Facets' numbers), and that the ridge pushes out strengthMm × blend (`f2e7967`). A map that goes reads "Morph map removed" (`c978351`), and something not an object under a `map:` id is told a map's shape, `{ "kind": "levels", "name": …, "rows": [...] }`, not a drawing's (`985e5b9`). The lead kept a refused map removing its Morph and saying so. A refused drawing does not do the same: it leaves its Pattern naming a drawing that is gone (older, in "Still open"); round 1's note and two test comments said it removed its Pattern, which was wrong (the comments are corrected, `21d31f6`). The fresh AI's spiral ridge, sent again through the tools on `wrangler dev` with the guide's values, stands 5.87 to 5.90 mm proud of the wall beside it from 30 to 170 mm (5.49 to 5.52 mm out, the wall beside it 0.38 mm in), with no correction or warning. Review round 3 (2026-12-04), the last (the owner's limit is three): it confirmed round 2's nine findings and the seven commits at `bade50c`, and found two records wrong, fixed in words only: the blur's accuracy, measured at 63 points in round 2, is about 0.18 mm of 10 at the most at 2,003 × 41 points (above), and a new softness took 20 ms at the most; a map also goes with an undo, a restore or another design opened, and "Morph map removed" is right then too. The lead checks these two without a fourth review |
| D117 | **A step that changes more than one part goes on each track it changes** (issue #25), as one linked step: undo on any of those tracks takes back the whole step, so no part is left changed halfway | Owner, 2026-12-03. The rest of #25 waits for its own design (below) |
| D118 | **The builder's calls on #19, #20 and #23 stand.** #20: a new height keeps the first layer, and a To in the wall's upper half keeps its distance under the rim, with no "to the top" value of its own; the mm beside a layer is the height of its top. #19: a turn is a share of the outline (degrees / 360 of a lap), exact on a round pot and along the outline on a rectangle; a slant saved in cells is capped at 8°. #23: the rulers measure the outside of the clay; `side` is the shaded side view and `front` the default; `pot` stays, and without a browser it gives the three-quarter view | Owner, 2026-12-03 (confirmed) |
| D119 | **Twist is typed from −180° to 180°, on the phone and in the panel.** The design still holds up to 720° either way, so a saved pot or an AI's pot keeps its twist: it shows, but cannot be typed. Revises D107's typing range | Owner, 2026-12-03. Built 2026-12-03 (`ccde460`; after review `5be2f49`). The builder's: a twist past 180° (a saved pot's or an AI's) shows as it is, in the panel's field and on the dock's chip and dial, with the slider's thumb and the dial's ruler resting at the end; the first change lands inside the range: typed 400 keeps 180, a drag or a step towards the range starts from the end (− from 400 gives 180, then 175), and a step, a drag or a scrub further out does nothing. The review found the dial changing a pot nobody changed; now a tap on its value and away sends nothing (only what was typed is sent, as in the panel), and a drag of its ruler sends nothing until it is a quarter step into the range. The dial shows any value from the store as it is when it lies past its range, so the Hole dial shows a hole wider than its 200 mm as it is too; a screen reader hears the value as it is, with `aria-valuenow` held to the range |
| D120 | **Base off keeps the hole.** Turning the base off keeps the hole's diameter; turning it on again brings the same hole back | Owner, 2026-12-03 (confirmed; built so on 2026-12-01) |
| D121 | **A step or a large shift at the seam is a warning** (issues #18, #19), with limits loose enough that it shows only where a person would call the seam faulty: a step straight up of more than half a layer, or a shift sideways of more than a bead width. #19's gap at strong slants on the first and last four wall layers (0.62–1.39 layer heights at ±8°, against 0.75–1.25 elsewhere) waits for D113 and is measured again then | Owner, 2026-12-03: "warning should be loosened so it makes sense", and yes to these limits. Built 2026-12-03 (`4289322`, branch `claude/issue-18-growing-bead`), with D113, since before it nearly every pot stepped up to a layer at the seam: the builder's. The shift read again after the review of 2026-12-04 (`5f0abef`). The builder's: the id `seam`, a warning with its own bit (32) that colours the beads within two bead widths of the seam; the words "Seam steps up at 20 mm", "Seam shifts sideways between 15 and 150 mm", joined by "and". The shift is the seam's move along the wall from the layer below's, read where the layer below's beads lie under the layer's own: along the outline, which turns with a twist, and in a slanted Pattern's range along its columns, as a share of the lap times the plain outline round the wider of the two layers, as the seam's walk measures it (D65). So moving out or in, or a Pattern's relief, does not count, a seam that follows the twist or a slanted column does not move, and a Hidden or angled seam, which walks a bead width a layer at most, never warns. The warning is for a seam fixed at one angle on a strongly twisted pot, which the wall turns under: the Twisted column with its seam fixed and 240° of twist ("Seam shifts sideways at 25–40, 80–95 and 130–145 mm"), or 360° ("between 10 and 145 mm"), and a wide 30 mm cylinder with half a turn (12.6 mm a layer, four bead widths). It shows on none of the eight presets, as shipped, as shapes, or with any starter, inset or centred, nor on 1800 pots of the presets with no base or a base of 2 or 4, the three seams, each starter and Slant ±8° (the closest, walks of exactly a bead width); it shows on the Classic vase made 20 mm high (a step of five sixths of a layer since D113's second review, two thirds before). The guide lists no warnings, so it stays at version 6. #19's gap at ±8°, measured again with one script (the test's way, a 0.5 mm Knit over the whole pot): on the first and last wall layers of the presets 0.60–1.44 layer heights before, 0.75–1.24 after (0.75–1.28 with the seam fixed, as their body at ±8°, 0.60–1.28); on the test's 3 mm bead 0.66–1.88 before, 0.75–1.23 after, so its 0.5–2 ends are tightened to the body's 0.75–1.25. The recorded 0.62–1.39 was not met to the digit: with the seam fixed the script gives 0.60–1.39 |
| D122 | **The printer's limits stay at 3000 mm.** A pot so tall that the end lift no longer fits cannot get G-code, and Print says so ("Too tall for the printer: …") | Owner, 2026-12-03 (no change) |
| D123 | **After the solid review** (issue #24, [the solid review](v2-solid-review.md) §8). Its two print bugs are fixed first once the Worker is deployed: the base infill running into the drainage hole with a Morph, and the inner wall stepping by the Pattern's depth with two smooth walls (the solid then follows it). The solid keeps filling the space between two walls; the STL's hint says so, and that the STL is not the print. No STEP for now | Owner, 2026-12-03. The two print bugs built 2026-12-03: the hole (`800f55e`), the inner wall (`c89049d`). The builder's: the inner wall moves by `leanLimitMm` a layer (D101), and where a Pattern is deeper than that (the starters with a "-": Knit, Rib 1×1, Rib 2×2, Herringbone, Diamond) it stays in up to the rim, 4.66 mm on every preset (since D113 with the presets' seam ramp, below); the floor's test allows a lap 5 % past one spacing, as the plain Square planter's floor already is. The STL's hint built 2026-12-03 (`604b54f`): "Solid: a closed mesh of the finished pot, for CAD and renders; with two walls it is solid between them. It is not the print: a slicer would make its own path from it, and the G-code is the print." The words are the builder's. Since D113 the top layer has no inner loop of its own, and the highest inner loop, the layer under the top's, starts its seam ramp on the range's last row (D60). After the first review (2026-12-04) it stood behind that whole row, 10.66 mm in at the rim on every preset, for a reason that did not reproduce (a loop at 4.66 mm was said to come 3.9–6.5 mm inside the outer wall). After the second (`d3c7868`): that layer climbs its whole lap under the rim, so the first points of its ramp, still on the last row, lie beside the inner loop below (with the presets' 4-point ramp they rise at most 0.05 of a layer into the highest loop's height, at pushes down to 8 mm on a Rib 2×2). Off the wall's body the row below now counts only at the ramp's points that rise more than 0.05 of a layer beside the inner loop, so the highest loop stands a lean out from the last row again: 4.66 mm in on every preset with each deep starter, on the plain wall with a shallower one, and further in only where a longer ramp needs it, 0–7.11 mm with 12 points and 2.67–9.54 mm with 40, at least 7.14 mm from the outer wall; held at 4.66 mm always, it came 5.09–6.86 mm from it with those ramps. On the body the whole row below still counts: the ramp of the layer above comes down beside the loop there, and reading only the layer's own put the inner wall 3.1–3.2 mm inside the outer wall on the Diamond's shallow row. Without a base, layer 0's inner loop, which stood on the plain wall, stands 4.66 mm in, since layer 1 climbs its whole lap, layer 2's bead comes down beside its inner loop over most of the lap and it stands behind row 2 (10.66 mm in), and the inner wall moves at most 6 mm a layer: on the plain wall it would step 10.66 mm to layer 1 |
| D124 | **Two clean-ups.** A link from before #10 no longer carries the correction for `rules.overhangLimitDeg`: it is dropped without a word, as `fromMm` and slant cells are. `server/check.mjs` no longer asks for `noindex` on the preview's files (its checks 17 and 19); the preview's `robots.txt` already keeps it out of search | Owner, 2026-12-03. Built 2026-12-03 (`6444108`, `95143aa`; narrowed after review in `bc90f0c`). The builder's, as the review asked: a design is from before #10 when it names version 6 or older, as a link or file saved then always does; one naming 7 or no version (an AI's), and a change that sends `overhangLimitDeg`, is still told "not part of a design". `fromMm` keeps its own rule (`rangeInMm`). Check 17 now asks `GET /` for the app (200, `main.js` in it) and check 19 `GET /main.js` for a static file; every answer the Worker makes is still asked for `noindex`. Against the preview Worker checks 17 and 19 failed before and all 20 pass after; the 16 of `--address-only` pass on the production configuration |
| D125 | **From shows where its layer starts, To where its layer ends** (issue #20, from the words review). The range line reads "Wall layers 3 to 32 of 34, at 10–160 mm", and the phone dock's From and To give the same heights, so the words agree with the blue bracket. Revises the mm beside a layer in D118, which gave the top of both | Owner, 2026-12-03. Built 2026-12-03 (`261b698`, guide version 6; the dock's chips after review, `bd9f162`, `73624d8`). The words are the review's (below). The builder's: From's height is where its layer starts everywhere it shows (the range line, the dock's chip and dial note "layer 3 (10 mm)", the bracket's handle "From · layer 3 (10 mm)"), To's where its layer ends; the dock's chips write the heights as the line does ("9 · 22.5 mm" at 2.5 mm layers), and From and To are wide enough for them ("113 · 169.5 mm" at 1.5 mm layers); the panel's From and To fields stay layer numbers; one layer reads "Wall layer 5 of 34, at 20–25 mm". `numbers.pattern.fromMm` follows (10 mm, not 15, on the Classic vase), so an AI reads the range the person sees; the guide says so in one limit note and goes to version 6 |
| D126 | **Slant's angle is measured from upright,** as every other lean in the app is ("Leans past 50°"): "The Pattern leans 39° right of upright · turns 2° per layer", and in the phone dock "Leans 39° right · turns 2° per layer" | Owner, 2026-12-03. Built 2026-12-03 (`db71106`). Before, it was measured from the horizontal, so at 8° a layer it read 30°–50° where the lines lean 40–60° from upright. The builder's: per facet, "Each facet takes its own slant, turning -2° to 3° per layer" (dock: "Each facet turns -2° to 3° per layer"); "Straight up" as before. At 8° a layer, over the presets with any starter: Classic vase 40–60°, Twisted column 54–56°, Square planter 61–64°, Bud vase 31–51°, Petal bowl 57–67°, Double gourd 37–58°, Oval flask 40–53°, Drape vase 44–58° |
| D127 | **The AI's Pattern picture and the guide's "0" are put right first,** with the two print bugs (D123). The `pattern` picture shows the drawing the right way up, top row at the top, in the app's tones (out light, in dark); it showed the bottom row at the top, "+" darkest. The guide says which cell lies on the plain wall for each Sits: with Inset, the standard, it is the outermost, not "0" | Owner, 2026-12-03. Built 2026-12-03 (`b636655`, `caf7c3b`, guide version 5). The builder's: the lines between the cells are 128, the swatches' tone between layers. Found by the words review (§3, below): `core/picture.js` `drawingView`, `core/guide.js` |
| D128 | **The history can be cleared, and it keeps the newest 50 steps** (was about 200). *Clear* sits on the History card's head, and on a phone on the full list's head. It asks first ("Clear the history? Every step goes except the pot you have now. Your saved designs stay."); then only the step at the pointer stays, as the first step, in storage too. Revises C3 and §8.4: a step is lost only when the person clears, or once there are more than 50 | Owner, 2026-12-11: the list grows long when people design a lot. Built 2026-12-11. The builder's: Clear is greyed out with one step left. The pot does not move, and an open drag or another hand's waiting work becomes a step first and goes with the rest. Other open tabs lose the cleared steps too and each keeps the pot it shows, which comes back into the list as their step. A clear that fails to save is written by the next save; a save already under way when the clear came brings nothing back. A room's own list on the server (C82) keeps its 200; only this browser's history is cleared. Saved designs, "My patterns" and the printer settings are not part of the history. The confirmation is the Designs screen's (`ui/ask.js`), one for the whole app |
| D129 | **Planar is the standard seam style, and D113's climbing ends are the other** (issue #43: the foot of the pot over-extrudes). *Seam style* (`layers.seam.style`) sits in the Seam part of Layers & seam, beside Seam position, Seam angle and Seam ramp: *Planar* (`planar`, the standard), "Every layer level, with a ramp at the seam", or *Spiral ends* (`spiralEnds`), "The first and last layers climb the whole lap, as a slicer's vase mode does", which is D113 as built. With Planar every wall layer, the first and the last included, starts at its seam where the layer below ended, climbs one layer height over the seam ramp and runs level at its top, (i + 1)·h, as the wall's body already did, with a full bead (flow 1). Over the first wall layer's ramp, which lies on a flat layer, the bead is as high as the gap under it, from nothing to a full layer, and the flow follows it. The top layer climbs over its ramp to the rim, runs level and stops before it gets back to its seam, so the rim is level except at the seam. No step straight up at the seam, so D121 stays as it is. Saved designs switch to Planar. D113 becomes an option instead of the standard, and with it the top layer that stays level at the rim (D68) | Owner, 2026-12-11: the start and bottom of the pot often over-extrude, likely (to confirm on a printer) because a clay extruder reacts slowly to a change in flow, so the growing bead's low flow comes out nearer a full bead, and D113 gives the laps that catch up more than a layer on purpose. Built 2026-12-16 (#43, branch `claude/issue-43-planar-seam`; design version 8 and guide version 10, so the Worker goes out with the app). The builder's: the top layer stops on its last point at least `TOP_STOP_BEADS` (2, the issue's suggestion, to tune on the printer) bead widths along the path before its seam, a point of its own, so a crisp Pattern's top layer keeps only nodes (D58), and the end wipe runs first along the path the stop leaves out, at the rim's height, then along the start of the last layer as before, `end.wipeMm` in all, for the owner to confirm on the printer. With two walls the path's last loop is the inner one, so that one stops, and the outer loop runs round to the seam and in: stopping the outer loop made the connector in a diagonal longer than two bead widths. The preview, which lays one wall, keeps a two-wall pot's top outer loop whole and reads the print's inner loop as stopped (`markBridges`). Over the first wall layer's ramp the bead is the ramp's share of a layer, the gap over the flat layer, as the issue suggested: on every preset, with one wall or two, those four moves (0.13–0.88 h with the 4-point ramp) are the only wall moves that are not a full layer, against 618–1206 moves on 15 layers with Spiral ends and one wall. Each preset's G-code uses 0.003–0.36 % less clay than with Spiral ends. A design before version 8 names no style and gets `planar` from `normaliseDesign`, which is no correction; any other value is corrected to Planar. With Planar every layer is on the wall's body, so a Pattern's range starts on the body, at 8 mm with a starter: with two smooth walls the ramp of the layer above comes down beside the inner loop there, and the inner wall now stands behind it too (`rampBeside`); without that it stood 3.7 mm inside the outer wall at the foot of the Classic vase (7.2 mm spacing). Found by this build, older than it, for the owner: Spiral ends, which keeps today's bytes, still does that where a range starts higher on the body (3.17 mm with a Knit on wall layers 12 to 25 of the Classic vase, on `main` too); and where a hidden seam walks to and from the Pattern's column (D65, D66) at the range's ends, full beads lie in gaps of 0.25–1.53 h within a few bead widths of the seam (the Bud vase with Brick bond on wall layers 12 to 26). With Planar a starter's range ends on the body too, near the foot and the rim, at 0.25–1.63 h on the presets with each starter, where with Spiral ends the beads follow the gap; the presets as shipped keep to 0.89–1.05 h. Spiral ends gives today's path, G-code and preview byte for byte, compared on 235 pots (one wall and two, the preview, the print and the G-code), and its golden G-code is kept in `test/golden/spiral-ends/`, today's but for the design's line |

**The review of 2026-11-30.** Decided with the owner in a review session on 2026-11-30 and written into GitHub issues #8 to #26. D101–D112 are the ones built: #10 to #16 and part of #8, #9 and #17 on 2026-12-01 (`952d524`, merged into `main` the same day, pull request #29), and the rest of #8, #9 and #17, with #19 and #20, on 2026-12-02 (`958dbe8`, `119395d`, `b62a20d`, `8dac91f`, not merged yet). The contracts are in `ARCHITECTURE.md`.

**The answers of 2026-12-03.** The rest of #8, #9 and #17, with #19, #20, #23 and #24, was merged into `main` with pull request #30. The questions left open (GitHub issue #31) were put to the owner one by one on 2026-12-03, each with a recommendation; D113–D127 are the answers. D123's two print bugs and D127 were built the same day, and D119, D123's hint, D124, D125 and D126 on branch `claude/small-decisions`, then D113 and D121 on branch `claude/issue-18-growing-bead`, D114 and D115 on branch `claude/issue-26-hold-back` and D116 on branch `claude/issue-21-own-morph` (2026-12-04), all four merged into `main` on 2026-12-04 (pull requests #34 to #37) with the audit's fixes (#38); the rest is not built yet. A separate review of the draft words (#31) found the three problems behind D125–D127.

**Still open after 2026-12-04.**
- **The Worker is deployed (2026-12-04).** It went out by hand from `main` with `npx wrangler deploy -c wrangler.production.jsonc`: on 2026-12-03 at 84c44fd, at 0a62588 after PR #32 and after PR #33; on 2026-12-04 at 9a93d28, after pull requests #34 to #38, as version `5f7f8398` (before it `1a335d2c`, of 2026-12-03; `npx wrangler rollback -c wrangler.production.jsonc` goes back). Before the deploy `npm test` passed (878) and the release configuration under `wrangler dev` passed the 16 address checks; after it `node check.mjs https://vasecreator.com --address-only --bases ,/v2` passes its 16 checks, `get_guide` answers guide version 9 with design version 7, as the app does, and `/` and `/v2/` answer 200. Still to do, by the owner in Cloudflare's dashboard: connect Workers Builds, so each push to `main` deploys the Worker: root directory `server`, watch paths `*`, deploy command `npx wrangler deploy -c wrangler.production.jsonc`. Until then, a merge that changes `core/`, `store/link.js`, `library/` or `server/` needs the deploy by hand. Nothing runs `npm test` on a pull request (the only check is Cloudflare Pages' build); a GitHub Action for it is the audit's advice.
- **Workers Builds deploys the Worker (2026-12-17).** The owner connected it in Cloudflare's dashboard, which closes the line above's "Still to do": the Worker `vasecreator-ai`, *Settings*, *Builds*, to `github.com/gewoonkees132/Vasecreator`, production branch `main`, root directory `server`, no build command, deploy command `npx wrangler deploy -c wrangler.production.jsonc`, watch paths `*`, no builds for preview branches, no build variables, no deploy hooks, build cache off, and an API token Cloudflare made ("Vasecreator-ai build token"). From now on a merge to `main` that changes `core/`, `store/link.js`, `library/` or `server/` deploys the Worker by itself, and a deploy by hand is only a fallback, with the owner's yes (C109, `server/README.md`). The first build runs on the merge of the pull request that records this. The dashboard's banner suggests `"name": "vasecreator-ai"` in `server/wrangler.jsonc`, with a pull request for it after a build: that is wrong, since `wrangler.jsonc` is the preview and the builds use `wrangler.production.jsonc`, whose name already matches. Such a pull request is not merged. Pull request #49 (which took #47 and #48 back out of `main`) lists a deploy by hand as step 3 of merging them later: that step is now automatic. After the merge, wait for the Workers Builds check on the merge commit to succeed, then run `node check.mjs https://vasecreator.com/v2 --address-only` in `server/`; #48's printer check follows as #49 says. Since 2026-12-11 `npm test` runs on every pull request (the `tests` check, `.github/workflows/ci.yml`).
- **The order of the work:** the two print bugs (D123), the AI's Pattern picture and the guide's "0" (D127), the clean-ups (D119, D124), the STL's hint (D123), the range's heights (D125), Slant's angle (D126), #18 with the seam warning (D113, D121), #26 (D114, D115) and #21 (D116) are built, merged into `main` and live on the Worker (2026-12-04, pull requests #32 to #37, and #38 for the audit's fixes). #18 changes every pot's G-code on the growing bead's layer and the five above it and on the last eight (and the flow of the layer above those six), with the same clay within 0.2 %; #26 changes the G-code only of a pot whose Pattern holds back (no golden pot does). Next: #22's brainstorm and #25's design.
- **#22, a Morph generator:** a brainstorm in a session of its own; #21 is built (D116), so it can start. Its result is kept as a #21 bitmap, a `map:` entry of levels 0 to 9, at most 64 a side.
- **#25, separate history tracks:** a design of its own, after #18, #26 and #21. Decided: three tracks, and D117. To work out: the history column, storage and co-design.
- **To work out in the issues:** #19's own item, the rows changing over the ramp between two rows turned against each other (D60); its other, bead support reading a leaning point, is built with D115.
- **For the owner: the default pot warns (D115, built 2026-12-04; the warning is the owner's, on #31).** A starter put on the Classic vase with one tap warns "Pattern bridges" with four of the eight: Brick bond (its longest free run 48.2 mm), Herringbone 34.0, Diamond 28.8 and Basket 27.0, against 24 mm, three bead widths (`buildToolpath`'s path, Inset, as one tap puts it). So D115 revises #26's acceptance ("Every starter on every preset, as it is put on with one tap: no warning"), D47 and the pattern studio's aims (§3.8, §11.2): of the 64 one-tap pots 35 have a warning, against 18 before #26 (then "Too narrow" and "finer"; now 26 bridge and 11 are finer, 2 both). At four bead widths 12 of the 64 would bridge (22 with any warning), at five 5 (16), at six 3 (14); about six and a half clears the Classic vase (past 6.02 Inset, 6.54 Centred) and every one-tap pot Inset. Whether 24 mm of free bead sags is to see in clay.
- **For the owner (D114, D115, built 2026-12-04).** The numbers of "Pattern finer than the bead can print" with the hold-back: 11 of the 64 pots Inset (the Square planter with Rib 1×1, the Bud vase with Rib 2×2, the Double gourd with Knit, Rib 1×1, Seed, Herringbone and Diamond, the Oval flask with Knit, Rib 1×1 and Seed, the Drape vase with Rib 1×1) and 9 Centred, against 12 and 9 before; the check is as it was. #19's gap at the first and last wall layers is measured again with D113 (D121's row): it keeps to the body's band; the presets' body itself spreads 0.60–1.28 layer heights at ±8° with a shallow Knit (lowest on the Bud vase at +8°, highest on the Drape vase and the Oval flask at −8°), the same before and after D113, wider than the 0.75–1.25 the slanted cylinder holds.
- **Bead support at its threshold (D115, review round 2 of #26).** On 1 of the review's 1500 random designs (`fuzz-support.mjs` seed 13, #235: one wall on two base layers) the toolpath does not flag a run the tests' long reading flags: 23.81 mm against 24.005 mm, the limit 24 mm. Its end bead lies over the base's top: the toolpath reads the floor as solid clay from its ring in (0 mm off), the long reading as the fill's beads (0.328 mm to the nearest), and the share of the move into it differs. It was so on `6cf0129` too; left as it is.
- **An inner loop's first point a float hair under its floor (D114, review round 1 of #26).** On 1 of review round 1's 1800 random designs (`fuzz.mjs` seed 23, #382: two smooth walls, the Pattern outside the wall and the Morph's shape at two bead widths) the first point of an inner loop, on a layer that is not held, lies a float hair under the inner loop's floor, and `innerPoint`'s plain `<` flags it narrow, in the print and not in the preview. It was so on `372dd10` too, before the hold-back; left as it is. ARCHITECTURE.md's hold-back and `holdBack`'s header name it.
- **Two walls' connectors at the seam** (found by D113's reviews on 2026-12-04, older than D113). Every connector is written as a full bead whatever the gap under it, and on the wall layers each connector out runs back along the connector in before it, at the same height, so the pair lays two beads on one line. Measured with two walls on 20–60 mm and 170 mm cylinders, with no base and a base of two, and on the presets: every connector's flow is a full bead (1.000); the gap under a connector in, read on the layers below, is a layer on the body and 1.17 layers under the rim, and on a pot too short for the climb the top layer's connector in lies over the top seam's step, 0.17–0.83 of a layer on the bed (40 down to 20 mm) and 0.17–1 on a base of two (45 down to 20 mm). On a 20 mm cylinder on the bed the four connectors in lie over 1, 1, 1.17 and 0.83 of a layer, and both connectors out back along a connector in. What the pair should lay is for the owner: each its own gap, or one bead between them. No golden G-code has two walls.
- **Checks.** On a phone (D3): on 2026-12-03 the owner checked on a Pixel 6 the warnings card, the history thumbnails, the From and To dials, the Slant dial and the seam dial, and the app works. Still open: a pot of 2–3 m on a phone, with its preview, G-code and solid. For D123: the Drape vase with Base 2 layers and a 20 mm hole, seen from above (the hole round and open); the Classic vase with Rib 1×1 and two smooth walls, the inner wall where the Pattern starts and ends, in the preview and the STL. For D127, checked after the deploy: get_guide answers guide version 5, and an AI read its own drawing in the pattern picture with the top row at the top. The small gaps in a picture at the seam's no-clay step are likely gone with the step (D113): only a pot too short for the climb keeps one, at its top seam, and warns where that step is over half a layer: with 5 mm layers 30, 35 and 40 mm high on the bed and 35, 40 and 45 mm on a base of two keep a step (0.5, 0.33 and 0.17 of a layer) without a warning; not looked at in an AI's picture yet. For D119, D125 and D126, read in headless Chromium at 1280 × 800 and 390 × 844 only: Twist with a saved 400° (a tap on the dial's value and away, a press on its ruler), the range's heights in the dock and Slant's words on a phone. Seen there, as on `main`: at 390 px a From or To dial note with a decimal height ("layer 9 (22.5 mm). Or drag the bracket beside the pot") is cut short. Also on `main`, found by the second review of D119: a number typed on a dock dial and then a tap straight on another chip could be applied to the newly picked tool if the tap's click arrived before the typing box lost focus (`ui/dock.js` sets the tool before the dial finishes typing); headless Chromium blurs first, so it was not seen there and is unproven on a phone.
- **D114 and D115, read in headless Chromium only (2026-12-04, again after review round 1),** at 1280 × 800 and 390 × 844: the Bud vase with Knit and the Oval flask with Herringbone, one tap (the warnings card says "No warnings", the panel's note "Less deep at 110–200 mm" and "Less deep at 155–170 mm", on a phone in the sheet's Depth part, and gone at 2 mm deep; the phone dock's Depth dial reads "In up to −10.66 mm from the plain wall · up to ⅔ of a bead"; the Bud vase's neck is shallower than on `claude/issue-18-growing-bead`, where it said "Too narrow"); the Classic vase with Brick bond ("1 warning", "Pattern bridges in 5 places, from 20 to 160 mm", its beads amber). On the local Worker, `start_design` from the Bud vase and from the Classic vase and `change_design` with each starter on each: no "Too narrow", and a bridge warning only where the longest free run is over 24 mm (on the Classic vase Brick bond, Herringbone "at 35 and 75–80 mm", Basket and Diamond). Still to see in clay: a held neck, and a bridge of three bead widths.
- **On the real Worker (2026-12-03).** One picture of a standard pot takes 0.25–0.57 s from call to answer, four views in one call 0.84 s; of a 3 m pot 0.5–1.1 s, four views 1.7 s and five 1.9 s. A call without a picture takes 0.07–0.09 s. The PNGs are 7–320 KB. Four and five views in one call come back whole, so the RPC limit is not reached.
- **An AI, for real (2026-12-03, on the new Worker).** A fresh Claude with only the seven tools drew a chevron of its own, 8 × 5 cells, on a 250 mm vase. The drawing was accepted the first time, with no correction, warning or note. It read the rulers, the wall rolled out, the seam and the pattern picture, and used them to see that its Pattern stopped at 160 mm. That was a fault: a change with `form.height`, points of its own and a new Pattern gave the Pattern the starting range of the pot before the change (layers 3 to 32 of 50). `applyPatch` (`core/patch.js`) now leaves the ends the change does not name to `normaliseDesign`, so a new Pattern starts over the pot the change makes. The schema's `version` said "6 for this app"; it now follows `DESIGN_VERSION` (`core/fields.js`). What it found unclear, for the owner's words: the guide's example "all the way up" names no range, so its Pattern runs from layer 3 to two layers under the rim; the pattern picture's caption calls "-" darkest, while in the picture it is a mid grey, lighter than "in" on the wall picture; the wall picture's key said "3.5 mm at the ends" for a Pattern 3 mm deep; `numbers.grid` said 36 points round and `numbers.pattern` 40, and the guide does not say which one a tile is drawn to; whether an empty `changes` may close a round with `done: true`; what happens to a tile that does not divide into the points round; and the paler, skewed strip beside the seam on the wall picture, which nothing names. A refused drawing and the warning colours were not seen: nothing was refused and nothing warned.
- **Words.** The drafts #31 lists (the guide's new lines, `numbers`, the Pattern's range and slant, the pictures, the STL, and the words #27 left) were reviewed on 2026-12-03 by a separate agent: 58 texts, 34 to change and 24 to keep, each with where it shows, what it means and the proposed words. The owner has not marked them yet; the range line and Slant's readout now have the owner's words from D125 and D126, and the STL's hint the builder's (D123). The review is not in the repository.
- **GitHub.** The built issues were closed: #1 to #17, #19, #20, #23, #24, #27 and #28 on 2026-12-03 with the owner's yes, and #18, #21 and #26 on 2026-12-04, after their pull requests were merged and deployed on the owner's word to merge, deploy and clean up. Open: #22, #25 and #31. On 2026-12-04 every branch but `main` was deleted, each one merged into `main` (`t3/co-design` as its squash, 48f119d); two that never were are kept as tags: `archive/t3-v2-swap` (an early swap, done again in f5dd49b) and `archive/t3-co-design-spike` (the ground check's measuring code; its results landed with 48f119d).
- **The audit of 2026-12-04** (the MCP server read whole, and pull requests #34 to #37 each reviewed afresh, every finding reproduced). Fixed before the deploy, in #38: a Softness so small its σ in cells came to 0 (`1e-323` from an AI) made the toolpath of a Morph map of your own hold points that were not numbers, accepted with no warning and refused at Print as "Doesn't fit the printer bed" (`SHARP_BELOW_MM`, `core/morph.js`); the guide said every wall layer reaches (baseLayers + n) × h, while since D113 up to seven under the top climb past it by up to a layer (guide version 9, read off the toolpath by `test/guide.test.js`); a socket at `/room/<id>.` opened a room named `<id>.`, now a 404; the MCP inspector's origin was allowed on the live address, now only on `localhost`. The five it left were put right the same day, on branch `claude/audit-followups`, each with a test that failed first (885 tests; no golden G-code changed):
  - **The STL's inner wall at the rim (D113).** With two walls following the Pattern the solid's top ring now stands at the highest inner loop, the layer under the top's, behind both rows (`topHasInnerLoop`, `core/cad.js`): on the Classic vase with Knit on layers 20–34 it was 3.00 mm off the ring under it, now 0. Through the Pattern a crisp following wall still reads 0.5–1.4 mm off half a bead in the solid, as before.
  - **Two walls far apart (D114).** An inner loop is held for its own floor, max(rMin − spacing, w / 2) (`innerLess`, `holdBack`): with walls 20 mm apart on a cylinder of radius 30 Knit's 112 narrow inner points in the print are gone and the preview says where it is less deep.
  - **A 3 m pot's preview (D114).** The outer wall's hold reads the points the preview and the print each lay (`layerCapOf`): the false "Too narrow" (42,069 points) is gone; such a preview takes about 10 % longer (3 m, Rib 2 × 2, 0.5 mm layers: 749 → 821 ms one wall, 2078 → 2281 ms two smooth walls).
  - **Speed (D114, D115).** `potNumbers` takes `lessDeep` from the room's preview, so an answer builds the wall model once: an AI's `get_design` on that 3 m pot 936 → 806 ms (one wall), 2503 → 2071 ms (two smooth walls); the Classic vase is 4–5 ms either way. Most of a huge pot's time is the preview itself, so a tool call there stays near a second or two.
  - **D116's tests.** A test holds the points a layer gets for a map of your own (eight a bump, `featuresAround`) and one the blur up the pot after a pot as wide but another height (the cache key's `sigmaUp`); each fails with its part broken. A map new to the design beside the Morph's own reads "Morph map added" (it read edited).
- **A Morph of your own (D116, built 2026-12-04), still open.** Its words are the builder's, for the owner: the guide's 13 `maps` lines and its example, `numbers.morphMap`'s text, "Drawings, maps and images", "Morph map edited", "Morph map removed", "My map" and the reasons a map is refused ("its map was refused; the correction at assets.map:… says why" and "at most 32 drawings, maps and images" since review round 1). A refused map drops the Morph, so a pot whose Morph was a map of its own loses it until the AI sends the map again; the AI is told. A map cannot be removed (no removal by null in this version), so a design full of maps refuses the 33rd. With many large maps a room keeps fewer steps it can undo whole (32 maps of 64 × 64: 6 of 20) and a link holds two random 64 × 64 maps at most. Not yet seen: a fresh AI writing a map of its own from the guide alone on the real Worker (a fresh AI did so on `wrangler dev` in review round 1, before the guide said the defaults), a map of your own on a phone, and one in clay.
- **Found in D116's review round 1, older than it (as on `3aa905a`), left as they are.** A drawing sent again under the id of the Pattern's own drawing and refused leaves the Pattern naming a drawing that is gone: it prints plain with the warning "missingPattern", the AI hears of the refusal at `assets.user:…` and gets the warning but no correction at `pattern`, and the history says "Pattern drawing edited" (a refused map now says its Morph went, D116). "Pattern finer than the bead can print" warns on a pot with no Pattern when its Morph is fine, with a built-in map too (Lobes at Strength 16 on the Classic vase at 110–160 mm, Blobs at 6 on the Bud vase at 95–175 mm): the words are the owner's to choose. A change of `meta.name` alone answers `applied: []`: the name changes, and the answer lists nothing.
- **Found in D116's review round 2, older than it: the solid does not follow a detailed Morph.** On the Classic vase a 64 × 64 map of random levels at Softness 0 puts the middle of the solid's skins 6.89 mm off the toolpath at the layer tops (9.65 mm with the seam's climb; 5.40 mm at Softness 2, 0.28 mm at 12). Built-in Lobes and Blobs at Strength 16 put it 1.45 and 3.38 mm off, so the gap is older than D116; the solid's rings had 111 to 118 points there. D116's 0.094 mm is a smooth map's (8 × 8, Softness 12). The preview and the G-code follow the toolpath as before (within 8e-6 mm, and to 0.001 mm). Left as it is.
- **D113 and D121, read in headless Chromium only (2026-12-03, again on 2026-12-04 after the review),** at 1280 × 800 and 390 × 844: the Classic vase and the Square planter with Base 2 (no preset has a base), close on the seam at the foot and at the rim; the Twisted column at 360° with its seam fixed in the warnings card ("Seam shifts sideways between 10 and 145 mm"; following the twist, as the preset has it, its seam does not move and it does not warn); the Classic vase's G-code downloaded from Print, the same bytes as the golden file. Still to see on a phone and in a print: the growing bead on the bed and the thinning one at the rim, in clay.

---

## 4. Who it's for

| Who | Priority | What "a really nice interface" means for them |
|---|---|---|
| **Demanding clay makers** with high-quality printers | Primary. They set the interface | **Exact:** every value in mm, typed or dragged, with the exact point table under Advanced. **Truthful:** the beads on screen are the path the printer runs, so nothing changes at export. **In control of quality:** seam ramp and position, base infill, one or two walls. **Fast:** every change shows while you drag. **Presentable:** a clean white render you can show a client. |
| **Beginners and students** | Served by defaults, not by a separate mode | **A quick start:** start from a tile and click a swatch, and you have a good pot. **Hard to break:** warnings in plain words ("Leans past 45° between 96 and 110 mm") instead of jargon. **Safe to experiment:** history and undo mean nothing is lost. |
| **Educators** | Served by what's already there | **Free, with no sign-up (D0).** It runs on students' Android phones. Designs save as files that can be handed in. The same design always gives the same G-code (research §8.3). |
| **Professionals with robot arms** | Later | Exact numeric control (Advanced) and deterministic output. Robot output itself is later (D9). |
| **FDM vase makers** | Later (D6) | The design is kept in mm and is independent of the process, so FDM output can be added without changing the design side. |

---

## 5. Goals, non-goals, anti-goals

**Goals**
- **The design experience is the product.** It must be pleasant, fast and precise on a desktop *and* on an Android phone (D3).
- **What you see is what prints.** The preview is drawn from the same toolpath buffer that the G-code is written from (research §5.4, §8).
- **Seamless, bead-true patterns** that look good from the first click.
- **A first release that replaces today's app** end to end: design, check and download G-code.

**Non-goals (for now)**
- FDM output (D6). Non-planar layers (D10). Named printers, robots and output compatibility (D9).
- Mesh import, multi-copy layout and shrinkage compensation (§16).
- Accounts, servers or cloud storage (D0). Share links come later and need no server (research §8.4).
- A lines view, layer playback, and material, time or layer-count statistics (D15).
- Curve editors over height, a rules list, and a height rail (D17, D18).

**Anti-goals: failures even if it technically works**
- **A crowded main menu.** Advanced exists to keep the four main sections simple (D19).
- **Making the user think about the process while designing:** clay, layers, material, printer (D7, D15).
- **A preview that differs from the print,** or estimates that change at export (research §3.7, mistake 3).
- **On a phone, controls that cover the pot,** or a pot so small the controls feel cramped (D22).
- **A visible seam in a pattern,** or a sudden, hard switch where patterns blend (D16, D17).
- **Anything gated, paid or account-bound (D0).**

---

## 6. Constraints

- **Free, GPL-3.0, static hosting (D0).** Dependencies must be GPL-compatible (research §8.6), and there is no paid backend.
- **three.js on WebGL 2, working on Android phones with touch (D3).** The budgets in research §10.3 apply, measured on a mid-range Android phone in Chrome.
- **Web only (D5).** No build step is required to run the app: ES modules and an import map, as today (research §8.8).
- **Walls and thickness only at the end (D2).** The live loop computes only the single centreline wall.
- **No printer verification (D4).** The generic printer profile ships labelled as a draft that hasn't been tested on a printer. The software checks remain as warnings in the interface. This confirms the "interpretation to confirm" in research §11.1, D4.
- **Determinism:** the rules in research §8.3. Same design, same G-code, in every browser.

---

## 7. Approaches considered

The tools were already settled: three.js on WebGL 2 (D3), plain JavaScript with no build step, and the research's engine (the toolpath is computed once in a worker, then drawn as beads and written as G-code from the same buffer; research §8.8, option A). The open question was how v2 gets from here to the live site.

| | **1. Build v2 next to v1, swap at release** (chosen, D25) | **2. Rebuild inside the live app, phase by phase** |
|---|---|---|
| **How** | v2 lives in its own folder in this repository and runs at `vasecreator.com/v2` as an open preview. v1 stays at the root, untouched. When phase 1 is complete, v2 moves to the root and v1 moves to `/v1`. | Split `script.js` into modules and replace parts in place. Each phase goes live, as research §9.4 originally planned. |
| **For** | Today's users never see half-finished screens. Every step can be tried on a real Android phone at a real address from day one. It starts clean: v1's 2,700-line `script.js` mixes design data with 3D objects (research §2.2), and almost every screen changes anyway. | One app, and visible progress. |
| **Against** | Two apps in the repository until the swap. Regular visitors see nothing new until phase 1 ships. | The public sees in-between states, such as the mesh view with a G-code button. Untangling v1 costs time that a clean start skips, and little of v1 survives the new interface. |

**Dropped:** a framework rewrite with a build tool, such as React with Vite. It works against keeping the app plain JavaScript that's easy to contribute to, and nothing in the design needs it.

**Why option 1:** it protects today's users, gives a real phone-testable address from the first commit, and avoids paying to untangle code the new interface replaces anyway.

---

## 8. Interface concept

### 8.1 Desktop layout

> **Revised by issue #1** (D28–D34): the sidebar, the phone tabs, the Advanced button and the Prepare print mode become five steps. See [the journey design](v2-guided-journey.md). The text below describes the first release.

```
┌───────────────────────────────────────────────────────────────────────────────────┐
│ ▣ Vase Creator    Created with ♥ by …          ↶  ↷   [Designs] [Save design] [Prepare print →] │
├──────────────────────┬─────────────────────────────────────────────┬──────────────┤
│ Shape            ▸   │                      [⚠ 1 warning] [160 × 124 × 124 mm]    │
│ Surface          ▾   │                                             │ History      │
│  ┌A▣ Diamonds┐┌B▣ Flutes┐                                          │ ┌──────────┐ │
│  [▦][▦][▦][▦][▦]     │                                             │ │ ▢  now   │ │
│  [▦][▦][▦][▦][+img]  │           ( white bead pot,                 │ │ ▢  1 min │ │
│  Depth    ──●── [2.5 mm]           drawn from the real path )       │ │ ▢  3 min │ │
│  Repeats       [12 ×]│                                             │ │ ▢  4 min │ │
│  From / to [8][150 mm]                                             │ └──────────┘ │
│  Blend [Even|Fades up|Middle]                                      │ [Advanced •] │
│  Amount   ──●── [1.0×]                                             │              │
│ Layers & seam    ▸   │                 ░░ bed outline ░░           │              │
│ Base             ▸   │                                             │              │
│ ── ADVANCED ──       │  (only when Advanced is on)                 │              │
│ Profile curve    ▸   │                                             │              │
│ Profile points   ▸   │                                             │              │
│ Footprint        ▸   │                                             │              │
└──────────────────────┴─────────────────────────────────────────────┴──────────────┘
```

- **Top bar.** v1's logo, title and credit stay. On the right: undo, redo, *Designs*, *Save design*, and *Prepare print →* as the primary button. *Prepare print* replaces today's *Download OBJ*.
- **Left sidebar.** It has four main sections, in the order you make a pot: **Shape, Surface, Layers & seam, Base.** Sections open and close; a closed section shows a one-line summary, such as "160 mm · circle · twist 0°". With Advanced on, an "Advanced" divider and the advanced sections follow below (§8.6).
- **3D view.** It fills the window behind the panels, like v1. Drag to orbit, scroll or pinch to zoom, right-drag or two-finger drag to pan, and double-click to reset the view. Profile points are handles on the pot's silhouette (§9.1).
- **Top right.** The warnings chip, with the size chip to its right (D21).
- **Right column.** The history card, with the Advanced button below it at the same width and in the same colour (D19).
- **Background.** v1's teal gradient as plain CSS, not a second WebGL context (research §9.2).

### 8.2 Phone layout

> **Revised by issue #1** (D28–D34): the sidebar, the phone tabs, the Advanced button and the Prepare print mode become five steps. See [the journey design](v2-guided-journey.md). The text below describes the first release.

```
┌──────────────────────────────┐
│ ▣              ↶  ↷ [Print →]│
│ ⚠ 1                   ┌────┐ │
│                       │ ▢  │ │  history: 3 newest,
│        ( white        │ ▢  │ │  tap to open the full list
│          bead pot )   │ ▢  │ │
│                       │Adv•│ │
│     ░░ bed ░░         └────┘ │  ← top 40 %
├──────────────────────────────┤  fixed split, nothing overlaps
│ [Shape][Surface][Layers][Base][Adv] │
│ ┌A▣ Diamonds┐ ┌B▣ Flutes┐    │
│ [▦][▦][▦][▦]                 │
│ [▦][▦][▦][▦]                 │  ← bottom 60 %, scrolls inside
│ [ Even | Fades up | Middle ] │
│ Amount   [−]  1.0 ×  [+]     │
└──────────────────────────────┘
```

- **Fixed split (D22).** The pot is drawn in the top 40 %, and the camera fits the pot into that area. The controls get the bottom 60 % and scroll within it. Nothing overlays the pot, unlike today's phone sidebar, which covers the whole view.
- **Tabs** replace the sidebar sections: Shape, Surface, Layers, Base, plus one *Advanced* tab when Advanced is on. That tab holds the advanced sections stacked. My call (§17).
- **Number fields** get − and + steppers, at least 44 px tall, and tapping a value opens the numeric keyboard.
- **History** is a narrow column beside the pot, showing the three newest steps. Tap it to open the full list in the controls area. The Advanced toggle sits under it.
- **The top bar** keeps undo, redo and *Print →*. *Designs* and *Save design* move into a menu behind the logo. My call.

### 8.3 Designs screen: opening, presets, saving

> **Revised by issue #1** (D30): presets show and open as plain shapes on the Shape step; patterns are picked in the Pattern step. See [the journey design](v2-guided-journey.md).

```
┌ Designs ─────────────────────────── Click one to start from it ──── × ┐
│ CONTINUE · PRESETS                                                    │
│ ┌──────────┐ ┌──────────┐ ┌──────────┐ ┌──────────┐                   │
│ │  (pot)   │ │  (pot)   │ │  (pot)   │ │  (pot)   │                   │
│ │Last design│ │Classic   │ │Fluted    │ │Square    │                   │
│ │where you │ │vase      │ │cylinder  │ │planter   │                   │
│ │left off  │ │          │ │          │ │          │                   │
│ └──────────┘ └──────────┘ └──────────┘ └──────────┘                   │
│ SAVED                                                                 │
│ ┌──────────┐ ┌──────────┐ ┌ ─ ─ ─ ─ ┐                                 │
│ │Jar study │ │Ribbed    │ │ + Save   │                                │
│ │04        │ │bowl      │ │ adds one │                                │
│ └──────────┘ └──────────┘ └ ─ ─ ─ ─ ┘                                 │
└───────────────────────────────────────────────────────────────────────┘
```

- **When it opens:** from the *Designs* button (on a phone, from the logo menu). It no longer opens by itself (issue #2, C20): the app opens straight into the designer, on the first preset for a first visit and on the last design after that. A one-time tip at the top of the controls points at *Designs*, and the button gets a ring (on a phone, the logo). The tip goes for good once Designs has been opened or the tip is closed. On the very first visit, *Last design* is missing and the presets lead.
- **Tiles are rectangular,** with a white bead thumbnail of the pot and its name (D13). One click loads the design and closes the screen.
- **Eight built-in presets,** in `v2/library/presets.json` (§16). The first three were suggested on 2026-11-23 and confirmed by the owner on 2026-11-24: **Classic vase** (flutes fading into a smooth neck), **Twisted column** (pleats with a 60° twist; a rounded square since issue #1, D34) and **Square planter** (basket weave on a square footprint, with a drainage hole). Five more were added on 2026-11-25 and kept by the owner the same day ([`v2-presets.md`](v2-presets.md)): **Bud vase** (a small bulb under a long neck with a band of rings), **Petal bowl** (a wide fluted bowl whose rim opens into six petals, a Morph), **Double gourd** (two bulbs at a crisp waist, a smooth band winding through flutes), **Faceted flask** (a flat oval in ten facets with a sharp shoulder) and **Drape vase** (soft folds that drift round as it rises, a Morph). Every preset warns about nothing on the generic gantry, and every starter Pattern passes on it.
- **Save design** asks for a name (default "Design 1", "Design 2"…) and adds a tile under *Saved*. Saving an already-saved design updates its tile. A *Save as new* option keeps both.
- **Tile menu (⋯)** on saved tiles: rename, duplicate, delete (with confirmation), and *Download design file*. The Designs screen also has *Open design file*, which adds a tile from a `.json` file. Design files are how designs move between devices and how students hand work in.
- **Storage.** Saved designs and their thumbnails live in the browser (IndexedDB, with `navigator.storage.persist()`). Because browsers may clear storage, the Designs screen reminds users once to download important designs (research §8.4).

### 8.4 History and undo

- **Every committed change is a step.** One drag is one step, not one step per mouse move. Typing a value commits on Enter or when the field loses focus.
- **The history column** shows a thumbnail per step with a relative time ("now", "1 min", "3 min"…), newest on top. It scrolls for older steps. It keeps the newest 50 steps, and *Clear* on its head clears it after a confirmation, keeping only the pot you have now (D128).
- **Clicking a step restores it as a new step** ("Restored: 4 min"), so nothing is ever lost. Undo and redo (Ctrl+Z, Ctrl+Shift+Z or Ctrl+Y, and the ↶ ↷ buttons) walk the list one step at a time. My call (§17).
- **Opening a design from the Designs screen adds a step** ("Opened: Classic vase"), so the work you left is one click back.
- **History survives a reload.** Steps are small design snapshots (research §8.4: under about 20 KB each, images excluded), stored in the browser. *Last design* is simply the newest step.
- **Not in history:** the camera, the open or closed state of sections, the Advanced toggle, and the printer settings.
- **Thumbnails** are small renders of the bead preview, taken after the preview settles. They are made lazily, so they never slow down a drag.

### 8.5 The chips at the top right

- **Warnings chip.** It shows "⚠ n warnings", or a muted "No warnings" so the layout doesn't jump. Clicking it opens a small card that lists each warning in plain words. Clicking a warning colours the affected beads on the pot (§11).
- **Size chip.** Overall height × width × depth in mm, measured on the final outer surface, patterns included. It sits to the right of the warnings chip (D21). Clicking it opens a small *Outer size* card with the three numbers as fields (issue #5, C21). A typed or dragged number is the finished outer size: the form scales until the measured size matches. Height is exact to within half a layer, and depth stays read-only while it follows width.
- **Style.** The same small corner radius as the buttons (8 px), not pill-shaped (D21).

### 8.6 The Advanced button

> **Revised by issue #1** (D28–D34): the sidebar, the phone tabs, the Advanced button and the Prepare print mode become five steps. See [the journey design](v2-guided-journey.md). The text below describes the first release.

- **Where:** under the history card, with the same width and colour (D19). The on state shows a dark outline and a small green dot.
- **Off** (the default for new users): the sidebar shows only the four main sections.
- **On:** an "ADVANCED" divider and the advanced sections appear below the main ones. In phase 1 they are **Profile curve**, **Profile points** and **Footprint** (§9.5). Geometry morph joins them in phase 2 (§9.6).
- **The choice is remembered** in this browser. Switching it never changes the design or moves the camera (D20).

### 8.7 Visual style

- **v1's look carries over.** The teal gradient background, Inter, white translucent cards with 12 px corners, and buttons and chips with 8 px corners.
- **Pots are drawn in white beads (D21).** Soft studio lighting brings out the layer lines and patterns, with a gentle contact shadow on a faint bed outline. There are no real-time shadow maps; render only on change (research §9.2).
- **Swatches and thumbnails use the same whites and greys,** so a swatch looks like the surface it makes.
- **Colour means something.** Amber marks beads with a warning and red marks beads with an error. The accent green is kept for "on" states. Nothing else in the pot is coloured.

---

## 9. How each part works

### 9.1 Shape

**Main section:** height, width, depth, footprint (circle or rectangle), corner rounding (rectangle only) and twist.

- **Profile points in the view.** As in v1, the profile is drawn as handles on the pot's right-hand silhouette. The handles sit in a vertical plane through the pot's axis that turns to face the camera, so they can be dragged from any viewing angle. My call.
  - **Drag** a handle to change its height and radius. The pot updates live (D20).
  - **Add a point** by clicking or tapping the profile line where you want it.
  - **Remove** the selected point with Delete or Backspace, or with the × in the point table. On a phone, long-press a handle and pick *Remove*.
  - **Rules:**
    - The bottom point stays at height 0.
    - Points can't pass each other in height, and the editor keeps at least one layer height between neighbours. The wall therefore never folds under itself, and the form stays a single radius per height, as research §2.7 requires.
    - A radius can't drop below the minimum radius (§11).
  - **Allowed points:** between 2 and 12. v1 allows up to 10.
- **Height** (mm) scales all point heights in proportion.
- **Width** (mm) is the widest diameter of the profile. Changing it scales all point radii in proportion, so the curve keeps its character. My call.
- **Depth** (mm) defaults to the same value as width, with a lock. Unlocking it makes the footprint an ellipse or a rectangle that is longer in one direction. Internally depth is a ratio applied in plan, as in research §5.1 (A = diag(sx, sy)). The bead width never stretches (research §2.7).
- **Footprint:** *Circle* or *Rectangle*. The rectangle has a **corner rounding** from 0 to 100 %, shown in mm at the widest point. Because it is a fraction, the corners stay valid where the pot narrows. My call.
- **Twist** (degrees): the total rotation from bottom to top, spread evenly up the pot. The footprint, the patterns and the seam all follow the twist (research §6.3: twist only shifts u). Since D107 it is a slider from −180° to 180° that snaps every 5°. Since D119 typing takes the same −180° to 180°, in the panel and on the phone's dial (until then up to 720° either way); the design still holds up to 720°, so a saved pot's or an AI's twist past half a turn shows as it is until the person changes it.
- **Size caps** (D103): height, width and depth up to 3000 mm. A slider keeps a range that suits the pot, and typing goes further.

### 9.2 Detailed morph (was Surface: patterns)

> **Revised by the pattern studio (D35–D57, built 2026-11-25):** this section's slots, settings and blending are now the **Detailed morph**, a part of **Shape** beside Morph (D36), stored as `form.detail`. The Pattern step holds a new bead-scale bitmap **Pattern** instead, one row per layer and one cell per toolpath point; it is described in [`v2-pattern-studio.md`](v2-pattern-studio.md) §3. The motif recipe and the D24 editor are replaced by one 2D editor for both (pattern studio §6). This section describes the Detailed morph only.

**What the user sees:** in Shape, under *More shape options* on desktop and in the Morph tool's *Detailed* side on a phone: two slots, **A** (the main swatch) and **B** (the one that blends in), each showing a small swatch and a name. Below them is a grid of swatches; clicking one applies it to the selected slot. Then come a few settings. A bracket beside the pot sets From and To.

```
┌A ▣ Flutes ───┐ ⇅ ┌B ▣ None ────┐      ← tap a slot to choose what the grid sets; ⇅ swaps them
 main swatch          blends in
[▦ Flutes][▦ Pleats][▦ Ribs][▦ Ripple][▦ Spiral][▦ Chevron] …  [Plain]
My patterns: [▦ Grid ×][▦ My swatch][ Image ][ Make ][ Edit ][ Save ]
Depth           ──●──   [2.0 mm]    ← per slot
Repeats around  seamless [20 ×]     ← per slot, whole numbers only
Tile height     ──●──   [19.5 mm]   ← per slot, snaps to whole layers
From / to       [10.0 mm] [150.0 mm] ← shared by A and B
Blend           [ Even | Fades up | Fades down | Middle | Diagonal ]
Amount          ──●──   [1.0 ×]
```

- **The swatch library (D16).** Twelve small, seamless swatches, each a *recipe* for the generator, not an image file:
  - **Flutes, Pleats, Ribs, Ripple, Spiral, Chevron, Diamonds, Out·In·Out (brick), Scales, Dots, Honeycomb and Basket**, confirmed by the owner on 2026-11-24 (§16). They are in `v2/library/patterns.json`, each with starting values that pass the 45° and bead checks on a 90 mm pot.
  - Because the recipes are made in-house, the library has no third-party image licences to track (research §8.6).
  - Selecting a swatch keeps the slot's depth, repeats and tile height, so switching feels like trying a new texture, not starting over.
- **Presets open with their Detailed morph** (D52): the Classic vase opens with its flutes.
- **Slot B starts as *None*:** blending is off and only A shows. Picking any swatch for B turns blending on, with *Fades up* and amount 1.0 as defaults. *Plain* is a real choice for B, with no texture, so A fades into a smooth surface. *None* is the first option in B's grid (C18).
- **Depth** (mm): how far the swatch pushes the bead out and pulls it in, in real millimetres (research §6.5).
- **Repeats around:** a whole number, always (D16), so the relief meets itself with no seam. The panel shows the cell size at the widest point ("≈ 16 mm per repeat").
- **Tile height** (mm): the height of one repeat, snapped to whole layers so the rows line up with beads.
- **From / to** (mm): where the Detailed morph starts and stops, for A and B together. Each end gets a soft edge of at least two layers, or 3 × the depth in mm if that is longer, so it grows by no more than half a layer height per layer (`v2/core/surface.js`). By default it starts above the base (8 mm) and stops 10 mm below the rim.
- **Blend (D17, D42, D54).** Let *t* run from 0 at *From* to 1 at *To*, *u* around the pot from 0 to 1, and *a* be the amount (0–1), B's peak share. The panel shows the split, for example "A 50 % · B 50 %".
  - **Even:** B's weight w = a everywhere. Switching to *Even* sets the amount to 0.5 if it was 1.0, so the first click shows a real mix.
  - **Fades up:** w = a · smoothstep(0, 1, t): A at the bottom changes into B at the top.
  - **Fades down:** w = a · smoothstep(0, 1, 1 − t).
  - **Middle:** w = a · sin²(π t): B is strongest halfway up.
  - **Diagonal:** w = a · sin²(π (t + u)): a band of B that winds once round the pot over From–To.
  - **The displacement is** d = (1 − w) · d_A + w · d_B, where d_A and d_B are each slot's value times its own depth. The ⇅ button swaps A and B.
- **Live preview.** Clicking a swatch, or dragging any value, updates the pot immediately (D20).
- **The fineness rule** (V5, "at least two layers per bump") and the 45° overhang rule apply to the Detailed morph. Both thresholds are set in the warnings card (D44).

**How the generator works.** A recipe describes one repeat tile as a function f(x, y) across the tile (x around, y up, each from 0 to 1), returning −1 (pull the bead in) to +1 (push it out). There are two kinds:

1. **Shape recipes:** named analytic shapes with a few parameters (flutes, diamonds, scales, dots…). They stay library-only (D45).
2. **Bitmap recipes** (D45, D48): a coarse grid of cells, each *out*, *flat* or *in*, up to 64 × 64 (the editor draws up to 16 × 16 for a Detailed morph, D57). A Detailed morph draws it **soft**: each cell blends into its neighbours across both borders, with **Edges** *Sharp*, *Soft* or *Round* (D53). Out·In·Out is a 6 × 4 bitmap with round edges. The motif recipe is gone.

The core evaluates f exactly at every toolpath point (research §6.3 mapping, with whole repeats around and *u* computed on the unpatterned surface). It never rasterises a recipe, so the relief is exact and seamless at any bead size. A swatch is f drawn as a small greyscale grid at this pot's bead scale. Uploaded images feed the same pipeline as sampled rasters, with the prefiltering in research §6.3.

**Your own swatches.**
- **Make and Edit** open the 2D editor (pattern studio §6, replacing D24's editor) on the selected slot: *Make* on an empty 6 × 4 grid, *Edit* on the slot's bitmap (a library one as a copy, your own in place). A grid's cells keep their size on the wall, so adding columns lowers the repeats (D56). The pot stays live, and a whole session is one history step.
- ***Image*** uploads an image as a swatch (research §6.2–§6.3: decoding in a worker, luminance, tiling, the printable-resolution readout).
- ***Save*** (D48) puts the slot's grid in **My patterns** with its depth, repeats and tile height, under a name you give. My patterns are kept in this browser, apart from any design. One tap on a saved swatch applies all of it to the selected slot, in any design (presets included), as one history step; the range and the blend stay the design's. The design keeps its own copy of the drawing, so it still opens, and a design file still carries it, after the swatch is deleted from My patterns (× on its corner). Saved Patterns (the Pattern step's) never show here, nor these there.

### 9.3 Layers & seam

The standards as they are since the review of 2026-11-30. Phase 1's values are in brackets.

| Setting | Default | Notes |
|---|---|---|
| **Bead width** | 8 mm (3.0 mm) | The width of one bead. It drives the bead preview, the point spacing and the checks (D7). 8 mm since D62. Up to 40 mm (D103). |
| **Layer height** | 5 mm (1.5 mm) | 5 mm since D62. Advice for clay is 0.33–0.55 × the nozzle (research §3.4). Outside 0.3–0.65 × bead width, a warning appears (0.6 until D62). Up to 25 mm (D103). |
| **Bead resting** (was *Overhang limit*) | 25 % of a bead (45°) | Set in the warnings card (D44), not here. At least this share of a bead's width rests on the bead below. The angle that follows is shown beside it: about 50° at 8 × 5 mm (D101, which revises D8). |
| **Seam ramp** | 4 points (15 mm) | 2 to 40 points (D67, D108). The nozzle climbs one layer height over them. In a Pattern a point is a cell. |
| **Seam position** | Hidden (Fixed angle, 0°) | *Fixed angle*, *Follows twist*, or *Hidden*. *Hidden* takes a Pattern's quietest column in the Pattern's range (D66), else the rectangle corner nearest the chosen angle (research §3.6, item 4); on a plain round wall it holds its place. In a Pattern a fixed seam steps from one point to the next (D108). |
| **Seam style** | Planar | *Planar*: every layer level, with a ramp at the seam; *Spiral ends*: the first and last layers climb the whole lap, as a slicer's vase mode does (D113). Planar since D129. |

- **While this section is open,** a faint vertical marker shows where the seam runs on the pot. My call.
- **No continuous spiral (D10).**

### 9.4 Base

The standards since the review of 2026-11-30: no base to start (D104). Phase 1's values (C2) are in brackets.

| Setting | Default | Notes |
|---|---|---|
| **Base** | Off (on) | One switch (D104). Off, the pot is open at the bottom, a sleeve (research §3.6, item 5), and the rows below are hidden. On, it starts with two layers of spiral. |
| **Base layers** | 2 once the base is on (3) | In pairs, 2 to 20 (D76). |
| **Infill** | Spiral | Spiral or Lines, in pairs of layers (D73–D77, [`v2-base-infill.md`](v2-base-infill.md)). Phase 1 had the spiral only. |
| **Hole** | 0 mm (none) | A drainage hole diameter, up to 1500 mm (D103). A warning appears if it is under 2 × bead width (research §7, V13). |

Fixed behaviour, from research §5.4 stage 6: the infill alternates direction per layer, adds an outline ring, and **finishes at the seam**, so the wall starts cleanly. Line spacing is 0.9 × bead width. Patterns never apply to the base (research §11.3, Q5, option a): with a base, the Pattern's layers count from the first wall layer above it (D111).

### 9.5 Advanced sections (phase 1)

- **Profile curve.**
  - **Smooth** is a centripetal Catmull-Rom curve with a **tension** setting. **Gentle** is the monotone curve, which never bulges past the points (issue #6, C22). **Angular** is straight segments with a **corner radius** in mm. Smooth and Angular are v1's spline and polyline, with tension and fillet radius (research §2.7). Switching type keeps the points.
  - **Per point** (in *Profile points*): on Angular, each inner point can have its own corner radius, and the section's *Corner radius* sets every corner at once. On Smooth and Gentle, each inner point can be made **sharp**, a corner in an otherwise smooth curve. A sharp point splits the curve into two curves that meet there, so the rest keeps its shape. Corner points show as diamonds on the pot.
  - The angular corner is a **true tangent arc.** v1's fillet draws a notch and must not be copied (research §2.3).
- **Profile points.** A table of every point's height and radius in mm, editable, with × to remove a point. Selecting a row highlights the handle on the pot, and the other way round.
- **Footprint.** Circle and rectangle in phase 1, the same control as in Shape. Polygon and *Custom* (a 2D outline) appear here later (D11).

### 9.6 Geometry morph (phase 2, D23)

> **Pattern studio (D36, built 2026-11-25):** Morph stays as described here, as the *Morph* part of Shape. Beside it sits the **Detailed morph** (§9.2, the old relief), and the bead-scale **Pattern** comes on top in the Pattern step ([`v2-pattern-studio.md`](v2-pattern-studio.md) §3). On a phone, Morph and the Detailed morph share one dock tool with a *Large · Detailed* toggle. In Shape the pot shows the Morph and the Detailed morph, without the Pattern.

**What it is.** A soft greyscale map reshapes the *whole form* before the Detailed morph and the Pattern are applied. It makes lobes, a lean, a waist, a swirl or blobs, or follows your own image. The Detailed morph and the Pattern then sit on top of the morphed form.

```
Morph map — click to apply
[▒ Lobes][▒ Lean][▒ Waist][▒ Swirl][▒ Blobs][ Image ]
Softness        ──●── [24.0 mm]   Gaussian blur radius
Strength        ──●── [16.0 mm]   largest push, in or out
Repeats around   seamless [4 ×]
Blend           ──●── [0.80]      how much of the morph to apply
```

- **Map coordinates.** u runs around the pot, in whole repeats, and v runs over the **full height** (0 at the base, 1 at the rim), without repeating.
- **Softness** is a Gaussian blur in mm, converted to texels per axis as in research §6.3. Built-in maps are smooth already. Softness matters most for uploaded images, turning sharp pictures into gentle form changes.
- **Radial push:** morph = strength × blend × (map value from −1 to 1). It is added to the profile radius before the Detailed morph and the Pattern, so it changes the surface they are mapped on. The radius at a point is profile + Morph + Detailed morph + Pattern (pattern studio §1).
- **Checks apply to the morphed form.** The overhang check (45° until D101, the rest share since) and the minimum-radius check use it (§11); the overhang rule is set in the warnings card (D44). The size chip includes it.
- **In the data model,** morph is a form-level term in research §5.1. It goes inside B(z, θ), before D(z, θ). Forms stay single-valued per angle and height (research assumption A6).
- **Saving:** a Morph is part of the shape and is not saved to My patterns; the Detailed morph's swatches and the Pattern are (D48, §9.2).

### 9.7 The preview: beads only

- **The pot is always drawn as beads (D15),** with the vertex-pulled bead renderer in research §8.2. There is no lines mode.
- **No scrubber, no layer playback,** and no layer count in the view (D15). The "show a height" ideas from the brainstorm (height rail, height cursor) were dropped (D18).
- **During design,** the preview shows the single centreline wall plus the base (D2). In *Prepare print* it shows the final walls (§10).
- **Live:** every control change sends the design to the worker. The newest request wins, and older results are dropped (research §9.2). Budgets are in research §10.3. For a typical 160 mm pot at 1.5 mm layers and 3 mm beads, that's about 110 layers × 260 points ≈ 30 k points, well inside the 150 k budget.
- **Camera:** editing never moves it (D20). It fits the pot on loading a design, on double-click, and when the phone split changes size.

---

## 10. Prepare print (the finish step)

> **Revised by issue #1:** Prepare print is now step 5, *Print*, and its four steps are that step's parts; the top-bar button and *← Back to design* go. See [the journey design](v2-guided-journey.md).

*Prepare print →* swaps the sidebar for the Prepare print panel. On a phone it swaps the controls area. The pot stays in view, now showing the final walls. *← Back to design* returns to the sidebar. Nothing in Prepare print slows down editing, because it computes only on demand (research §11.3, Q4).

```
← Back to design                     PREPARE PRINT
1  Walls     ( 1 wall | 2 walls )    Wall spacing [2.7 mm]      ← 2 walls only
             Inner wall ( Smooth | Follows pattern )           ← 2 walls only
2  Printer   Generic gantry (draft, not tested on a printer)  ▸ edit
             bed 300 × 300 mm · origin front-left · max height 400 mm
3  Check     ✓ Fits the bed      ⚠ Leans past 45° at 96–110 mm (won't block)
4  Export    [ Download G-code ]   [ Download design file ]
             Size 160 × 124 × 124 mm
```

1. **Walls** (D2, clay).
   - **1 wall:** the centreline wall, one bead wide.
   - **2 walls:** a second wall inside the first. **Wall spacing** defaults to 0.9 × bead width, so the walls fuse where they meet; a larger value leaves a gap. With 2 walls, an **Inner wall** toggle appears (D27):
     - **Smooth** (the default). The inner wall follows the form and the morph, but not the surface pattern. On each layer it sits *wall spacing* behind the outer wall's deepest groove: inner(θ) = base(θ) + min over the layer of d − spacing. The walls therefore never cross. They fuse in the grooves and leave a gap behind raised parts, up to the pattern's full in-to-out depth. The Check step shows the largest gap as information ("walls fuse in the grooves; gaps up to 5.0 mm behind raised parts").
     - **Follows pattern.** The inner wall is the outer wall moved *wall spacing* inward along the radius, so it is fused at an even thickness everywhere. The pattern also shows on the inside.
   - **Later:** a linked double wall, with zigzag or ribs between the walls (§15.4).
   - The walls settings are saved with the design, so changing them is a history step.
2. **Printer (D9).**
   - **One generic gantry profile,** stored in the browser apart from designs (research §5.3). It is labelled "draft, not tested on a printer" (D4). It has a rectangular bed. Round-bed deltas such as the WASP 2040 wait for named printer profiles (§15.4). Users with a delta can set an origin at the centre and a square bed that contains the round one, at their own risk.
   - **It also holds every process setting** (my call, C19). The design stays free of printing concerns (D7, D15), and the research's `process` and `material` blocks move out of the design (§13). Editable fields:
     - **Machine:** bed width and depth, origin (front-left corner or centre), maximum height, and firmware (*Marlin*, *RepRapFirmware* or *Klipper*). The firmware choice sets the pause command and the E-mode command (research §3.5). The default is Marlin.
     - **Extrusion:** E mode (relative by default), feed diameter, and the E scale calibration factor (flow).
     - **Process moves:** prime (a stationary volume at a park point, then lift), skirt (offset and loops, 0 = none), lift and wipe at the end, and travel as `G1 … E0` (research §3.4, §5.3).
     - **Speeds:** wall, base and travel, plus a minimum layer time that slows the layer, then dwells.
     - **Reservoir** (ml, optional; 0 = no refill pauses). When set, a refill pause is inserted wherever the cumulative volume exceeds the usable reservoir (research §3.4, §7 V12).
     - **Templates:** start, end and refill G-code, with `{placeholders}`.
   - **Defaults** follow research §5.3. No heater codes are ever emitted.
   - Changing printer settings is not a design change, and it doesn't go in the history.
3. **Check.**
   - Live checks run again on the final walls and footprint (research §7: V1–V8 again; V9, V12, V13 and V16 at this point).
   - **Refill pauses,** if any, are listed here as information, for example "1 refill pause, at 96 mm". This is the only place a material-related fact appears, because it changes what happens at the printer.
   - Errors block export, in particular *off the bed* and the V16 G-code sanity checks. Overhang and the other warnings never block (research §7).
4. **Export.**
   - **Download G-code:** a parameter header with the design JSON and the profile hash, plus layer comments (research §5.4, stage 11), streamed in a worker with a progress bar.
   - **Download design file:** the design as `.json`.
   - **Size:** the only statistic shown. Material, time and layer counts don't matter to the user (D15), and they stay out unless asked for later.
   - **For CAD** (issue #7, C23): *Toolpath (.dxf)*, the nozzle path of the final walls as one continuous 3D polyline in mm, in print order (owner, 2026-11-24); and *Solid (.stl)*, a closed mesh of the finished pot (wall, rim, base and hole). The print checks don't block them.

**File names:** `<design name>.gcode`, `<design name>.vasecreator.json`, `<design name>.dxf` and `<design name>.stl`. My call.

---

## 11. Printability feedback

The checks run on the centreline during design (research §7 says which). They show up in the warnings chip and by colouring the beads. They never block designing.

| Shown as | Check | Default threshold | Research |
|---|---|---|---|
| "Leans past 50° between 96 and 110 mm" | Overhang per layer, on the wall before the Pattern: the profile, the footprint and the morph | A quarter of the bead rests on the bead below (D101; 45° until then, D8), set in the warnings card (D44). The angle in the words follows from the bead width and the layer height | V2 |
| "Pattern bridges at 40–60 mm" (a warning since D115; a note from D102) | A run of beads of the Pattern, or of the layer on top of it, hangs free of the bead below | more than 70 % of a bead width off (D43, D61), set in the warnings card, for more than three bead widths along the path (D115) | — |
| "Pattern finer than the bead can print" | Sampling and bead-scale curvature | λ < 4 × point spacing; curvature radius < w/2 | V5, V6 |
| "Too narrow for the bead at 142 mm" | Minimum radius | r ≥ 2 × bead width; clamped and reported. Where the Pattern would cause it, it holds back instead (D114) | V7 |
| "Doesn't fit the printer bed" | Bed fit, against the current printer profile | outside the bed | V1 |
| "Layer height is unusual for this bead" | Layer height ÷ bead width | outside 0.3–0.65 (0.6 until D62) | research §3.4 |

- **Clicking a warning** colours the affected beads amber, or red for errors, until the warning is closed or the problem is fixed. A note can colour its beads too, in a quiet colour, and the chip does not count it (D102); bead support was one until D115.
- **Wording is plain** and gives a height in mm, never a layer number (D15).
- **Later:** in-layer slope (V3), turning angle (V4) and slenderness (V14), as issues after launch.

---

## 12. Presets, saving and persistence: a summary

| What | Where it lives | Survives reload | Moves between devices |
|---|---|---|---|
| Current design and its history | Browser (IndexedDB) | Yes | No, unless saved and downloaded |
| Saved designs (tiles) | Browser (IndexedDB) | Yes | Via *Download design file* / *Open design file* |
| Built-in presets | Shipped with the app (JSON) | Always there | Always there |
| Printer profile | Browser, separate from designs | Yes | Later (profile export) |
| Advanced on/off | Browser (localStorage) | Yes | No |

Share links in the URL fragment (research §8.4) are later (§15.4).

---

## 13. Data model: changes against research §5.2

The research's design JSON (§5.2) stays the basis: mm everywhere, a versioned schema, the printer kept apart and referenced, images by hash. Changes:

- **`form.plan`** becomes `{ "footprint": "circle" | "rectangle", "depthRatio": 1.0, "cornerRounding": 0.25 }`. `sides` and polygons come later.
- **`form.twist`** becomes `{ "degrees": 0 }`, spread evenly. The keyed curve in the research isn't exposed. The schema version allows adding it back later.
- **`form.morph`** (phase 2): `{ "map": "lib:lobes@1" | asset, "softnessMm": 24, "strengthMm": 16, "repeats": 4, "blend": 0.8 }`.
- **`surface`** replaces the effect stack, rules and curves (D17, D18):

  ```jsonc
  "surface": {
    "fromMm": 8, "toMm": 150,
    "a": { "pattern": "lib:diamonds@1", "depthMm": 2.5, "repeats": 12, "tileHeightMm": 22 },
    "b": null,                              // null = None, blending off; or a slot like "a" ("plain" allowed)
    "blend": { "shape": "even" | "fadesUp" | "middle", "amount": 1.0 }   // ignored while b is null
  }
  ```

  `pattern` is a library id, a user recipe id (phase 2) or an image asset (phase 2). A **pattern recipe** is a small JSON object (`{ "kind": "motif", "cells": [1,-1,1], "layout": "brick", "edges": "soft" }` or `{ "kind": "shape", "shape": "diamonds", … }`). The recipe schema is now defined by `v2/core/patterns.js` (`kind`: `shape`, `motif` or `plain`).
- **`layers`** replaces `slicing`: `{ "beadWidthMm": 3.0, "layerHeightMm": 1.5, "overhangLimitDeg": 45, "seam": { "rampLengthMm": 15, "position": "fixed" | "followTwist" | "hidden", "angleDeg": 0 } }`. There is no `layerChange` field (D10). `pointsPerLayer: "auto"` stays internal.
- **`base`** as in the research, with `pattern: "spiral"` only in phase 1.
- **`finish`** becomes clay only: `{ "walls": 1 | 2, "wallSpacingMm": 2.7, "innerWall": "smooth" | "followPattern" }` (D6, D27). The FDM block is dropped until FDM returns.
- **`process` and `material` (research §5.2) leave the design** (C19). Prime, skirt, lift, wipe, speeds, minimum layer time and flow live in the printer profile (§10). Density is only needed for weight statistics, which are out (D15). Shrinkage is later (§15.4).
- **Not in the design:** the printer profile (a separate document, one generic gantry profile, including the process settings), the camera, the Advanced toggle and history metadata.

---

## 14. Architecture and repository layout

Research §8.8, option A, stands. This section only adds what the design and D25 change.

- **Folder.** v2 lives in `v2/` at the repository root, served at `vasecreator.com/v2/` (D25). Inside it:
  - `v2/index.html`: the app shell, an import map with three.js r187 (research §8.1), and the CSS tokens carried over from v1.
  - `v2/core/`: pure, DOM-free and three.js-free. It holds design normalisation and migrations, the profile, footprint, morph and pattern evaluation, the layer grid and seam, the base, walls, checks and G-code emission. It uses deterministic arithmetic (research §8.3) and runs in a module worker.
  - `v2/render/`: the bead renderer behind the small interface in research §8.2. Only the `"bead"` mode is needed.
  - `v2/ui/`: sidebar sections, the Designs screen, history, chips, the Advanced toggle, Prepare print, and the phone layout.
  - `v2/store/`: design state, snapshot history and IndexedDB persistence.
  - `v2/library/`: preset designs and pattern recipes as JSON.
  - Tests are in `v2/test/` (or the builder's choice), as in research §8.5.

  The exact layout is the builder's call. The fixed points are: the core is pure and runs in a worker, and the renderer sits behind the research §8.2 interface.
- **The swap at phase 1.** v1 moves to `/v1/`. v2's files move to the root, with the SEO meta, favicon and manifest carried over from v1's `index.html`. Whether `/v1/` stays and for how long is the owner's call at that time. Until the swap, `v2/` must not change any v1 file.
- **The live loop** (research §5.4): stages 1–6 plus the design-level checks, then render. The renderer gets a fresh `Float32Array` per result, transferred and not copied. Prepare print adds walls, process moves, the full checks and emission on demand.
- **Hosting.** Checked on 2026-11-23:
  - GitHub Pages is **not** enabled for this repository (the Pages API returns 404).
  - vasecreator.com answers with Cloudflare Pages' default headers (`Access-Control-Allow-Origin: *`, `Cache-Control: public, max-age=0, must-revalidate`, `Referrer-Policy`, `X-Content-Type-Options`, plus a preconnect `Link` header).
  - An unknown path such as `/v2/` currently falls back to the root page.

  So the site is almost certainly on Cloudflare Pages, and a `v2/` folder will be served at `/v2/`. Everything is static and needs no `SharedArrayBuffer`.

  Under D25, `/v2/` is an open preview, so work-in-progress appearing there is intended. Cloudflare Pages' per-branch preview URLs are available as well, if wanted. **Confirmed by the owner on 2026-11-24:** deploys run automatically from `main` (Cloudflare Pages). Whatever reaches `main` is live, so the swap (phase 1 item 9) ships by merging it into `main`.
- **UI code** is plain JavaScript modules with a small store, from which views render. There's no UI framework (§7). Pointer Events replace v1's touch-*or*-mouse handler (research §9.2).

---

## 15. Release order (revises research §9.4)

Every phase must work on desktop and on a mid-range Android phone in Chrome before it counts as done (D3).

### 15.1 Phase 0: engine (nothing visible changes)

- The `v2/core` toolpath engine in a worker: profile, footprint, twist, the layer grid with a seam ramp, the base spiral, 1 or 2 walls, the generic gantry printer profile and G-code emission.
- Deterministic maths, golden G-code files and property tests (research §8.3, §8.5).
- A bare `v2/` page that loads a fixed design, draws it in beads and downloads its G-code. This proves the pipeline end to end and puts the phone-testable address live (D25).

### 15.2 Phase 1: first release, which replaces today's app

A user can do all of this, end to end, on desktop and phone:

1. Open the app to the **Designs screen** (last design, three presets, saved), and start from any tile (§8.3).
2. Shape the pot: **drag, add and remove profile points** in the view; **height, width, depth, circle or rectangle, corner rounding, twist** (§9.1).
3. Click **pattern swatches** (about 12) into **slots A and B**, set **depth, repeats, tile height and from/to**, and **blend** with *Even*, *Fades up* or *Middle* and an amount (§9.2).
4. Set **bead width, layer height, overhang limit and seam** (§9.3), and the **base** (§9.4).
5. Switch **Advanced** on for the **profile curve** (smooth or angular, tension, true corner radius), the **point table** and the **footprint** (§9.5).
6. See every change **live** on a **white bead** pot, with **warnings** that colour the beads (§9.7, §11).
7. Go back through the **history** column, use **undo and redo**, and **save** designs as tiles or files (§8.4, §8.3).
8. **Prepare print:** 1 or 2 walls (with the inner-wall toggle), the generic gantry printer with its process settings, a final check, and **download G-code** and the design file (§10).
9. Then **swap**: v2 goes to the root and v1 to `/v1/` (§14).

### 15.3 Phase 2: bitmap tools

- **The pattern editor** (D24, §9.2): motif cells, layout, edges, and saving your own swatches.
- **Images as swatches:** upload, tiling, aspect, and the printable-resolution readout (research §6.2–§6.3).
- **Geometry morph** (D23, §9.6), with the built-in maps and images as morph maps.

### 15.4 Later: each becomes a GitHub issue after launch (D26)

Each line is meant to become one issue. Its title is in bold, followed by its scope and the sources to start from.

- **Share links:** the design compressed into the URL fragment, with no server. Library patterns travel by id; uploaded images can't (research §8.4).
- **Polygon footprint:** N sides with corner rounding, under Advanced → Footprint (D11, research §5.1).
- **Custom footprint:** a 2D outline, drawn or imported as SVG, as long as it stays a single radius per angle (D11).
- **More base infills:** rings, lines, crosshatch and sunburst (research §5.4, stage 6).
- **Linked double wall:** zigzag or ribs between the two clay walls (research §11.3, Q3; WeaveSlicer [P33]).
- **Slight non-planarity:** up-and-down patterns and a wavy rim, within 0.5–1.5 × layer height (research §7, V11). Out for now (D10).
- **Named printer profiles:** PotterBot, WASP, LUTUM and Eazao drafts, plus profile import and export (research §3.5, §11.3, Q11).
- **Robot output** (D9).
- **FDM output:** vase mode, then the other thickness methods and the mesh build (research §11.3, Q3–Q4). It returns with D6 lifted.
- **More checks:** in-layer slope, turning angle and slenderness (research §7, V3, V4, V14).
- **Shrinkage compensation:** a per-clay scale, with "as printed" and "as fired" sizes (research §11.3, Q13).
- **WebGPU renderer:** when research §11.3, Q12's trigger is met.
- **Mesh import** and **multi-copy layout** (research §11.3, Q9, Q14).

---

## 16. The research's open questions (§11.3): recommendations

| Q | Question | Recommendation | Owner decision needed? |
|---|---|---|---|
| Q1 | Interface concept | **Resolved** by D12–D22 and §8–§11 of this document. | No, decided |
| Q2 | MVP scope | **Resolved:** phase 1 in §15.2. Images and the pattern editor move to phase 2 (D24). Budgets: research §10.3 stands, measured on a mid-range Android phone; the 1 M-point FDM case drops out with D6. | No, decided |
| Q3 | Thickness methods | **Resolved:** clay gets 1 or 2 walls. With 2, the walls are spaced 0.9 × bead width, and the inner wall is smooth by default (behind the deepest groove) or follows the pattern (D27). No link between the walls in phase 1. FDM methods are deferred with D6. | No, decided (D27) |
| Q4 | Finish step behaviour | **Resolved:** Prepare print shows the final walls in the same bead view, computes only on demand, and never slows editing (§10). The mesh build is deferred with FDM. | No |
| Q5 | Bitmaps on the floor? | **No (option a).** Floors stay functional infills. A "base stamp" can be an issue later. | No |
| Q6 | Non-planar in v2? | **Out for now** (D10). Listed in §15.4. | No, decided |
| Q7 | Default layer change | **Planar with a seam ramp** (D10). No spiral mode. | No, decided |
| Q8 | Any server component? | **None.** Everything is static and local. Share links later via the URL fragment. | No |
| Q9 | Mesh import | **Out.** Listed in §15.4. | No |
| Q10 | Pattern library | **12 in-house generator recipes,** so there are no third-party licences. Set and presets in `v2/library/` (§9.2, §8.3). | No, decided: the owner confirmed the suggested 12 and the first three presets on 2026-11-24. The owner kept five more presets on 2026-11-25 ([`v2-presets.md`](v2-presets.md)). |
| Q11 | First printer profiles | **One generic gantry clay profile** (D9). Named drafts later. | No, decided |
| Q12 | When to adopt WebGPURenderer | **Keep the research's trigger.** WebGL 2 stays the guaranteed path. | No |
| Q13 | Shrinkage compensation | **Later** (§15.4). | No |
| Q14 | Multi-copy layout | **Later** (§15.4). | No |

Every open question is now decided. Q10 was the last; the owner confirmed it on 2026-11-24. The owner kept the five presets added on 2026-11-25.

---

## 17. Calls I made (please check)

These were not explicitly decided by the owner. A builder should treat them as the plan unless the owner changes them.

| # | Call | Why |
|---|---|---|
| C1 | With 2 walls, the default **wall spacing is 0.9 × bead width**, so the walls fuse where they meet. The inner-wall behaviour is the owner's (D27) | A thick wall is the usual reason to choose 2 walls |
| C2 | Defaults: **bead 3.0 mm, layer 1.5 mm, seam ramp 15 mm, base 3 layers**. **Revised:** 8 × 5 mm (D62), a ramp of 4 points (D67), no base to start (D104); see §9.3 and §9.4 | Mid-range values from research §3.4 and §5.2 |
| C3 | **Clicking a history step restores it as a new step;** the newest 50 steps, and *Clear* (D128; about 200 before); history survives reloads; opening a design adds a step | Nothing is ever lost, which matters when going back is the point |
| C4 | Presets **Classic vase, Twisted column, Square planter** (confirmed 2026-11-24, `v2/library/presets.json`; Twisted column became a rounded square in issue #1, D34) | Covers a smooth profile with a blend, a twist, and a rectangle with a drainage hole |
| C5 | **12 in-house pattern recipes** (confirmed 2026-11-24, `v2/library/patterns.json`) | No licence risk; swatches stay exact at any bead size |
| C6 | **Width** = widest diameter and scales the profile; **depth** is a locked ratio; rectangle **corner rounding** is a fraction | Width and depth read as overall sizes. The profile keeps its character, and the corners stay valid where the pot narrows |
| C7 | **Repeats** are the control, and cell size is shown as information; **tile height** snaps to whole layers | Whole repeats keep the pattern seamless (D16); rows line up with beads |
| C8 | **From / to** is shared by A and B, with a soft edge at both ends of at least two layers or 3 × the depth | One range keeps the blend simple; "always gradual" (D17); a two-layer edge on a 2 mm pattern used most of the 45° allowance on its own |
| C9 | The phase 1 warning set is the five in §11; the overhang limit sits under *Layers & seam* | Covers what the owner named (45°), plus the failures the research ranks highest |
| C10 | Prepare print replaces the sidebar with four numbered steps; **size is the only statistic** | Matches "layers and material don't matter" (D15) |
| C11 | On a phone, Advanced adds **one** extra tab holding all the advanced sections; *Designs* and *Save* move behind the logo menu | Keeps the tab row readable at 360 px |
| C12 | At the swap, v1 moves to `/v1/` | Nothing disappears suddenly for existing users |
| C13 | A faint **seam marker** shows while *Layers & seam* is open; *Hidden* = a rectangle corner or the nearest pattern groove | Makes the seam a design decision you can see |
| C14 | Saved designs in IndexedDB, plus **design files** (download and open) from the Designs screen | Works offline with no accounts (D0); files cover moving between devices and handing work in |
| C15 | The header keeps v1's logo and "Created with ♥ by" credit | Continuity with today's app |
| C16 | **A ⇅ B swap** button in Surface | Gives "fades down" without adding a fourth blend option |
| C17 | Profile handles sit in a plane through the axis that faces the camera | Dragging works from any viewing angle, which v1's fixed plane doesn't allow |
| C18 | **Slot B starts as *None*** (blending off). Picking a B swatch turns blending on (*Fades up*, 1.0). The amount is B's peak share, with the split shown, and *Even* starts at 0.5 | A new design shows one pattern, and the first click on each blend option shows something sensible |
| C19 | **Process settings live in the printer profile:** prime, skirt, lift and wipe, speeds, minimum layer time, flow, an optional reservoir for refill pauses, and firmware (Marlin by default) | Keeps the design free of printing concerns (D7, D15). These are machine habits, not design choices |
| C20 | **Issue #2, first visit:** the Designs screen never opens by itself. A first visit opens on Classic vase, and a later one on the last design. The nudge is a one-time tip at the top of the controls with *Show designs* and *Got it*, plus a ring on *Designs* (on a phone, the logo). It never covers the pot (D22) and never comes back once Designs has been opened or the tip closed. The "download your designs" reminder stays on the Designs screen. Presets in the top bar and "Start with Shape" wait for #1 | The owner asked to open straight into the designer and point to the top bar. A tip in the panel is the only place that doesn't cover the pot on a phone |
| C21 | **Issue #5, sidebar usability:** every number can be dragged by its label or its value, in whole steps (12.3 → 13 → 14), Shift ×10, Alt ÷10; a click on the value types. Only sideways drags scrub, so a phone panel still scrolls. Sliders snap to coarse steps with tick marks (5 %, 0.5 mm, 0.05), and Shift drags fine. − / + stay touch-only, because scrubbing and arrow keys cover desktop. Fields are spinbuttons for screen readers. The size chip opens an *Outer size* card rather than editing inline, which gives phones 44 px fields over the controls (D22) and keeps the chip compact. A chip edit sets the finished outer size, and Shape's *Width* stays the profile's widest diameter (C6) | The owner asked for stepped sliders, drag with steps and an editable chip. Two meanings of "width" stay apart by place: the chip is the outside of the finished pot, and Shape is the form you draw |
| C22 | **Issue #6, curve editing (first slice):** *Gentle* (monotone) joins Smooth and Angular; a corner radius per point on Angular; sharp points on Smooth and Gentle. Bézier handles, B-splines, a tension per point and a flat 2D editor are not built: each needs the rules in §9.1 revisited (Bézier handles can break one radius per height) | The core already had monotone curves and per-point corners; sharp points reuse them by splitting the curve. These add control without changing the rules or any existing design |
| C23 | **Issue #7, CAD export, lean:** no library. The toolpath goes out as **DXF** (R12 ASCII, mm) as one continuous 3D polyline through every point in print order, as the owner asked, which Rhino and Grasshopper open; a `.3dm` would need rhino3dm.js (several MB of WebAssembly). The solid is a closed **binary STL** mesh: the wall's centreline (the same function the toolpath uses) offset by half a bead each side in plan, sampled once per layer, with the rim, the base and its hole. Layer lines are not modelled. NURBS, STEP and 3MF are not built. A typical pot gives a 1.5–3 MB DXF and a 4–6 MB STL; the solid is capped at 600 000 triangles. Both sit under *For CAD* in Prepare print's Export step | The owner asked for CAD export without adding a library. DXF and STL are plain formats that every CAD and mesh program opens, and both are written in the worker in well under a second |
| C24 | **Issue #1: a step frame around the existing sections,** which tag their parts; controls stay mounted once (details: [the journey design](v2-guided-journey.md)) | Least churn; leaves Pattern thin for #3 |
| C25 | **Issue #1: `view.step` is the source of truth,** `view.mode` is derived from it, and the step is remembered in this browser (details: [the journey design](v2-guided-journey.md)) | Modules that test `view.mode` keep working; a reload returns to the step |
| C26 | **Issue #1: phone controls area `clamp(200px, 30dvh, 260px)` above a 64 px bottom bar** (details: [the journey design](v2-guided-journey.md)) | The pot gets about half the screen |
| C27 | **Issue #1: on desktop the step row stays at the top and *Next* at the bottom** while the panel scrolls; *More shape options* starts closed (details: [the journey design](v2-guided-journey.md)) | The steps and the way forward stay in sight |
| C28 | **Issue #1: the parts per step** follow the existing control groups (details: [the journey design](v2-guided-journey.md)) | No control moves to another step |
| C29 | **Issue #1: opening a preset sets slot A to Plain and slot B to none;** the first visit opens Classic vase that way; the preset files keep their patterns (details: [the journey design](v2-guided-journey.md)) | Presets become shapes while the golden G-code still tests whole designs |
| C30 | **Issue #1: a note under Twist** in Shape when it can't show (round footprint, no morph) (details: [the journey design](v2-guided-journey.md)) | A control that seems to do nothing feels broken |
| C31 | **Issue #1: undo, redo, Save design and restoring history stay off in Print** (details: [the journey design](v2-guided-journey.md)) | They would change the design under a computed print |
| C32 | **Issue #1: thumbnails of steps made in Shape come from a separate full preview** (details: [the journey design](v2-guided-journey.md)) | History shows the finished pot without slowing a drag |
| C33 | **Issue #1: emblems are inline SVG drawn in-house** (details: [the journey design](v2-guided-journey.md)) | No icon library joins the import map |
| C34 | **Issue #1: Pattern parts appear when they apply,** and on a phone the A/B slot cards show above every per-slot part (details: [the journey design](v2-guided-journey.md)) | An empty part looks broken, a greyed one locked |
| C35 | **Issue #1: on a phone, swatches are one sideways row,** and taller parts scroll inside the controls area (details: [the journey design](v2-guided-journey.md)) | Keeps the pot large, as in the approved mockup |
| C36 | **Issue #1: on a phone, the first-visit tip is one line with a close button** (details: [the journey design](v2-guided-journey.md)) | The old card would fill the controls area |
| C45–C73 | **Co-design with an AI: the calls I made** (details: [the co-design design](v2-co-design.md)) | Listed with their reasons in that design |
| C74–C83 | **Co-design slice 2, the AI's address: the calls I made** (details: [the co-design design](v2-co-design.md), §11) | Listed with their reasons in that design |
| C84–C98 | **Co-design slice 3, live in the app: the calls I made** (details: [the co-design design](v2-co-design.md), §11) | Listed with their reasons in that design |

**The mobile stage (2026-11-24), a design iteration awaiting the owner's check.** The owner asked for the 3D view to become primary on a phone, with the menu optional, and for the pattern design to be elevated. My calls M1–M12 are in [the mobile stage design](v2-mobile-stage.md) §8. In short: the canvas fills the phone screen and the chips move into the top bar (M1, M2); a slim dock (tool chips, one ruler dial or option row or swatch carousel, and *Next*) replaces the controls area, and the full settings become an optional sheet (M3–M6); handles on the pot set the pattern's From / To and turn the seam (M7, M8, desktop too); the swatch carousel leads the Pattern step (M9–M11). They revise C26 and the journey's §6.1 and §7.5 for phones.

---

## 18. Left to the builder

- **Analytic functions for new patterns** added later. The requirements, as met by the first twelve: deterministic, evaluated per point, seamless with whole repeats, and giving values from −1 to 1.
- **The exact folder layout** inside `v2/`, module boundaries apart from the core/worker/renderer split, and the choice of test runner (research §8.5).
- **The store and rendering approach** for the UI: plain modules and a small store, with no framework (§7, §14).
- **Thumbnail capture:** size, timing and caching for history and tiles.
- **Interaction details:** the exact numeric limits per field, slider ranges, keyboard shortcuts beyond undo and redo, and focus handling.
- **Accessibility:** keyboard reachability of all controls, visible focus, sufficient contrast, and labels on icon buttons. Target WCAG 2.1 AA on the panels.
- **Default printer profile values** (bed size, speeds, templates), taken from research §5.3, and labelled as a draft.
- **The progressive preview strategy for large pots**, within research §10.3.
- **Wording of warnings and labels,** keeping it plain and in mm, with no clay or layer jargon in the design view (D7, D15).
