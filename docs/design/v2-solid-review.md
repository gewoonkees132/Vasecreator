# Vasecreator v2: the solid (STL) reviewed, and whether STEP is wanted

- **Date:** 2026-12-02
- **Status:** The review GitHub issue #24 asks for. Three small fixes are made with it (§8, fixes 1–3). Fixes 4–8 are proposals for the owner, each written as an issue. Nothing was printed (D4).
- **Builds on:** issue #7 (`core/cad.js`), `ARCHITECTURE.md` "CAD export", and the standard of 2026-12-01 (#13): presets and new designs have no base, so the solid is a sleeve.
- **Code:** paths are relative to the repository root.

## 1. How it was measured

- **The solids.** All eight presets, each in eleven ways: as it is (a sleeve); with a base of 2 layers (`BASE_START_LAYERS`); the base with a 20 mm hole; the starter Patterns Rib 1×1 and Knit, put on with `newPattern`; a Lobes Morph (`newMorph`); a 90° twist; two smooth walls; two walls with Rib, smooth and following; and all at once (Knit, Lobes, twist, two walls, a base with a hole). That is 88 solids. After the fixes, also every starter on every preset (64), and those again with two following walls and a base with a hole (64).
- **Solid against toolpath.** At the top of every layer, the solid's section is compared with the beads the toolpath lays there: its centreline in plan, widened by half a bead each side with round ends. *Missed* is the deepest clay the solid leaves out; *extra* is the furthest the solid reaches past the clay; *area* is the solid's section over the beads'. The seam ramp's few points are left out: they climb from the layer below, so at the layer top they sit where that layer was.
- **The mesh.** Opened in trimesh 5.2, manifold3d 3.5, MeshLab (pymeshlab 2025.7), ADMesh 0.98, PrusaSlicer 2.7.2 (all files read, six sliced) and OpenSCAD 2021.01 (two rendered with CGAL). Crossing faces were counted by MeshLab and, separately, by testing every pair of nearby triangles that share no corner with libigl 2.6.
- The scripts were throwaway, outside the repository. The tests in `test/cad.test.js` keep what matters (§9).

## 2. Does the solid match the pot? (review item 1)

Worst over the eight presets, at any layer, before and after fix 1:

| Variant | Outer size, difference | Missed | Extra | Area |
|---|---|---|---|---|
| As it is, base, base with hole, twist, two walls | 0.13 → 0.21 mm | 0.21 → 0.24 mm | 0.21 → 0.27 mm | 1.00 |
| Morph | 0.04 → 0.03 mm | 0.18 → 0.21 mm | 0.18 → 0.23 mm | 1.00 |
| Rib 1×1 | **6.0** → 0.4 mm | **4.5** → 1.4 mm | 1.1 → 1.9 mm | **0.50** → 0.98–1.02 |
| Knit | **3.2** → 0.7 mm | **4.1** → 1.1 mm | 1.1 → 1.8 mm | **0.70** → 0.99–1.03 |
| Two walls with Rib, following | **6.0** → 0.4 mm | **4.9** → 1.4 mm | 1.1 → 1.9 mm | **0.55** → 0.97–1.02 |
| Two walls with Rib, smooth | **6.0** → 0.4 mm | 10.9 → 10.7 mm | 4.9 → 4.9 mm | 0.77 → 0.96–1.23 |

- **Without a Pattern the solid is the pot,** within about a quarter of a millimetre: the difference is the toolpath's own polygon, which has fewer points on a layer than the solid's rings.
- **With a Pattern it was not** (§3). Fix 1 brings it within 1.4 mm missed and 1.9 mm extra. The extra is at a groove whose corner does not point straight at the axis: the ring point lands on the bead's edge, but the straight edge to the next point cuts across the groove's tip.
- **The height** matches on all 88: the top of the last layer.
- **The base** matches: solid from 0 to 10 mm, the two 5 mm base layers.
- **The hole** is a 20.0 mm cylinder in the solid. On a plain floor the toolpath leaves 19.7 mm open (its last lap is a polygon). With a Morph the base infill runs into the hole: 12.4 mm open on the Drape vase, 12.7 mm on the Bud vase with Lobes, 14.6 mm on the Classic vase with Lobes, 19.0 mm on the Petal bowl. That is a toolpath fault, not the solid's (fix 5).
- **Two walls.** The solid is solid from the outer skin to the inner skin. Without a Pattern that is what prints: the beads are 8 mm wide and 7.2 mm apart, so they overlap. Behind an inset Pattern a smooth inner wall stands up to 9.9 mm clear of the ribs, and the solid fills that space: up to 25 % more section than the beads (fix 7).
- **Two smooth walls where a Pattern ends.** The toolpath's inner wall steps 11.8 mm out between the last two layers of the Classic vase with Rib. On the first layer above the Pattern (165 mm) the solid's inner skin is 10.7 mm out from the toolpath's inner bead. The toolpath takes the deepest groove of the row below (its seam ramp blends into it); the solid takes the layer's own row. Fix 6 is about the step itself.
- **The seam** is not modelled. Over the ramp's few points the beads sit up to 3.1 mm from the solid's level layer, where the wall leans most.
- **The 3D view** draws each bead along a smooth curve through the toolpath's points (`render/beads.js`), so it rounds a crisp zigzag a little. The solid keeps the corners, as the straight beads between nodes have them.

## 3. The Pattern in the solid (review item 2)

**Before: folded, and sampled off the drawing's points.** Neither as drawn nor smoothed.

- The rings had a point count of their own: on the Classic vase with Rib, 73 points for 36 nodes. Most nodes fell between two ring points, so the zigzag's tips were cut, by a different amount round the pot.
- Each skin point moved half a bead along its normal. Where a corner is tighter than half a bead (Rib is 10.7 mm deep from point to point, with nodes about 8 mm apart), neighbouring points cross, and the skin folds. With Rib 73 % of all skin rings folded, with Knit 44 %.
- So the Classic vase with Rib came out 3.3 mm narrower than the toolpath (128.8 against 132.1 mm), missed up to 4.2 mm of clay, and had 24 % of its faces crossing others.

**After fix 1: as drawn.**

- The rings take a whole multiple of the Pattern's points per layer: 108 for 36 nodes. Every node is a ring point.
- Each skin point moves along its own ray from the axis to where that ray leaves the bead. So every skin point is exactly half a bead from the centreline (checked to 10⁻¹⁴ mm over 72 designs), and the points keep their angles round the axis, so a skin can't fold.
- The Classic vase with Rib: 132.1 mm wide, as the toolpath; at most 0.7 mm missed; the section 98.5–100 % of the beads'; no crossing faces.
- It costs triangles: 15,120 instead of 10,220 for that pot (0.76 MB). Building the solid of a 600,000-triangle pot takes 0.34 s instead of 0.13 s.

## 4. Is the mesh sound? (review item 3)

| Check | Before (88) | After (88 + 128 starters) |
|---|---|---|
| Closed, one piece, every face outward (trimesh, manifold3d, MeshLab, ADMesh) | all | all |
| Read by PrusaSlicer: "manifold = yes", one part | all | all |
| Faces crossing others | 40 of 88, every solid with a Pattern: 430–4,384 faces each by MeshLab, 370–4,288 by libigl (which skips faces that share a corner) | none, by libigl and by MeshLab |

- **ADMesh** fixed nothing on any file: no open edges, no faces turned, no normals wrong. So the normals the STL writes are right.
- **PrusaSlicer** sliced a sleeve, a base with a hole, Rib, two walls with Rib, all at once and the Petal bowl without complaint. Where the old solid folded, it quietly drops the fold: on the Classic vase with Rib at 100 mm its outline was 3.4 mm off the solid's ring and left out 361 mm² of the beads, up to 3.5 mm deep. After fix 1: 0.11 mm off the solid, and 38 mm² left out, at the seam.
- **OpenSCAD** (CGAL) renders the Classic vase and its Rib version as one simple solid each. It does not look for crossing faces, so it accepted the folded one too.
- **MeshLab** once reported 2 crossing faces on the Square planter with Brick bond, in a long run of many files. The same file checked alone gives 0, and libigl finds none.
- Not tried: a CAD program with a B-rep kernel (Fusion, SolidWorks, FreeCAD), Rhino, or a clay slicer. None runs in this container.

## 5. What the solid is for (review item 4)

The solid is the shape of the finished pot: to design around it in CAD (a lid, a stand, a mould), to render it, and to check its size. It is not the print. The G-code is: this app's own path, seam, ramp and start. A slicer makes a path of its own in the solid: PrusaSlicer filled the Classic vase's 8 mm wall with plastic-sized perimeters and infill. A clay slicer would lay its own seam and start.

So the file should say so:

- **Made (fix 2):** the STL's header reads `Vasecreator solid in mm, for CAD and renders, not a print path: ` and then the design's name, as far as 80 bytes go. Few programs show it, but it travels with the file.
- **Proposed (fix 4):** the download says it too, where people read it: the hint under *For CAD* in `ui/print.js`.

## 6. STEP (review item 5)

**Who needs it.** People who design around the pot in a parametric CAD program, such as SolidWorks, Fusion, Onshape or FreeCAD: a lid, a saucer, a stand, a plaster mould for slip casting, a milled mould. Those programs work on smooth solids, and STEP is how they take one in. They can open an STL only as a mesh, or as a solid of flat facets, which is heavy to work with. Rhino and Grasshopper users have the DXF path and use meshes. Renderers and slicers want the mesh. No issue so far names someone who needs STEP.

| Option | What CAD gets | Cost (estimate) |
|---|---|---|
| **A. No STEP** | The STL as a mesh; the DXF path for Rhino | Nothing |
| **B. STEP of the same triangles** | A solid of 10,000–30,000 flat faces. About 1 kB of text a triangle, some 20 times the STL: 10–17 MB for a preset, and the 600,000-triangle cap would need lowering | 300–400 lines and a few days, plus a STEP reader (OpenCascade) to test with outside `npm test` |
| **C. Smooth STEP** | Each skin one B-spline surface through the rings, the rim, bottom and floor flat faces, the hole a cylinder: a handful of faces, smooth, and a CAD program can shell it, cut it or add a lip. A crisp Pattern stays crisp with a knot at every node | 1,000–1,500 lines and one to two weeks, most of it in getting the faces' edges to meet within tolerance, plus the same outside reader |
| **D. 3MF instead** | The same mesh, with millimetres and a title and description inside the file that slicers show. No help to parametric CAD | About 150 lines: a zip without compression, and a CRC-32 |

**Recommendation:** A, until someone asks for STEP with a use in mind. If it is wanted, build C, not B: B is as heavy to work with as an STL turned into a solid, in a file 20 times larger. The byte counts for B are counted from the entities a flat face needs in STEP, not measured.

## 7. Without a base (review item 6)

- **The sleeve is a closed solid.** Its bottom is a flat ring the wall's width, as the rim is at the top. It is a tube: one hole through it (Euler characteristic 0), closed and outward in every tool on all eight presets. `ARCHITECTURE.md` said "an open bottom ring", which read as if the mesh were open; it now says what it is.
- **A slicer prints it as the pot would print:** a wall with no floor. PrusaSlicer's first layer of the Classic vase sleeve is a ring from 38.4 to 46.0 mm out (the 8 mm wall round its 42 mm radius). With the base turned on it fills the floor from the hole to the wall, up to 10 mm; its innermost line runs 10.2 mm from the axis.
- No fix to the mesh is needed. Fix 3 makes the doc say so and adds a test.

## 8. Fixes

Made on this branch, each with a test in `test/cad.test.js`:

1. **The solid's skins fold over themselves on a Pattern.** Rings take a whole multiple of the Pattern's points per layer, so every node is a ring point. Each skin point moves along its ray from the axis to the bead's edge (`skinRing`), so a skin can't fold. Tests: every starter on every preset gives skin rings that only turn one way; on the Classic vase with Rib every skin point is half a bead from the centreline and every node is a ring point.
2. **The STL says what it is.** `STL_HEADER` in the header, then the name. Test: the header.
3. **A sleeve is a closed tube.** The doc said otherwise. Test: Euler characteristic 0 for a sleeve, 2 with a floor, 0 with a hole; the sleeve's bottom is one flat ring between the skins.

Proposed, each ready to post as an issue:

---

**4. The solid's download says it is not the print**

`ui/print.js` calls the STL *Solid (.stl)*, and the hint says "a closed mesh of the finished pot". Nothing says it is not what the app prints. A slicer would make another print from it (`docs/design/v2-solid-review.md` §5).
- Change the hint to: "Solid: the finished pot as a closed shape in mm, for CAD and renders. A slicer would make its own path in it; the G-code is the print."
- Optionally name the file `<name> solid.stl`.
- Where: `ui/print.js`.

---

**5. A Morph makes the base infill run into the drainage hole**

With a Morph, the base infill's laps keep some of the Morph's dents all the way in, and cross the hole's lap. A 20 mm hole is left 12.4 mm open on the Drape vase, 12.7 mm on the Bud vase with Lobes, 14.6 mm on the Classic vase with Lobes and 19.0 mm on the Petal bowl (2 base layers, spiral). On a floor without a Morph it is 19.7 mm.
- The laps should lose the Morph by the hole's lap, not by the middle.
- Where: `infillOf` in `core/toolpath.js`, `core/base-infill.js`.
- Test: on every preset with a Morph, a base and a 20 mm hole, no base bead is nearer the axis than 10 mm plus half a bead.
- **Fixed 2026-12-03 in `800f55e` (D123).** Each point round the floor loses the Morph by the curve that meets the hole there, and the laps stay in order. The hole is 20.0 mm open in the G-code on all four (it was 12.4, 12.7, 14.6 and 19.1 mm). Test: every preset with every Morph at 6 and 16 mm, both infills, 1 and 2 walls (`test/base-infill.test.js`).

---

**6. Two smooth walls: the inner wall steps by the Pattern's depth where the Pattern starts and ends**

A smooth inner wall sits behind the deepest groove of its layer (D27). With an inset Pattern it moves in by the Pattern's full depth on the first layer of the range, and out again after the last. On the Classic vase with Rib: 8.2 mm in on the first layer of the range, more than a bead, so that bead has nothing under it; 11.8 mm out at the top (1.5 beads), where it rests on a quarter of the outer bead. The Square planter steps 11.1 mm, the Bud vase 12.0 mm. No check speaks of it.
- Options: let the inner wall move in and out over a few layers before and after the range, or warn.
- Then make `buildSolid` take the same deepest groove as the toolpath (with the seam ramp's blend of the row below), so the solid follows it: today they differ by 10.7 mm on that layer.
- Where: `innerLoop` and the layer loop in `core/toolpath.js`, `core/checks.js`, `core/cad.js`.
- **Fixed 2026-12-03 in `c89049d` (D123).** The inner wall moves in over the layers below the range and back out over the layers above, by at most `leanLimitMm` a layer (6 mm on the standards; on the Classic vase with Rib it moved by the Pattern's 10.66 mm in one layer). `innerWallDepths` gives one offset per layer, and `buildToolpath` and `buildSolid` both use it, so the solid follows the toolpath (it was 10.66 mm off). No check was needed. With a "-" cell the inner wall stays 4.66 mm in at the rim with the presets' 4-point seam ramp; since D113 (its second review, 2026-12-04) it goes further in, up to 9.54 mm with a 40-point ramp, only where a longer ramp's points from the range's last row rise beside the highest inner loop (D123's row). Tests: every preset with every starter (`test/toolpath.test.js`), and the Classic vase with Rib's inner skin (`test/cad.test.js`).

---

**7. The solid fills the space between two walls**

The solid is solid from the outer skin to the inner skin. Without a Pattern that is right: the two beads overlap. Behind an inset Pattern a smooth inner wall stands up to 9.9 mm clear of the ribs, and the solid fills it: up to 25 % more section than the beads, so the solid's volume says more clay than the pot has.
- Recommendation: keep it filled. It is a picture of the pot, and the outside and inside are right. Say so in the hint of fix 4, or model the gap: two skins per wall where the walls part, which makes the rings change shape from layer to layer.
- Where: `core/cad.js`, `ui/print.js`.

---

**8. STEP: decide on need**

Who would use a STEP file and what for, and the four options with their cost, are in `docs/design/v2-solid-review.md` §6. Recommendation: no STEP until someone asks with a use; then a smooth STEP (B-spline skins), not one that wraps the STL's triangles.

---

## 9. Where it is in the code

- `core/cad.js`: `buildSolid` (ring count on the Pattern's points), `skinRing` and `beadSpan` (each skin point along its ray to the bead's edge), `STL_HEADER` and `writeStl`.
- `test/cad.test.js`: the starters on every preset (no fold), the crisp Rib (half a bead, nodes kept), the sleeve (a closed tube), the header. 740 tests pass.
- `ARCHITECTURE.md` "CAD export": what the solid is, how its skins are made, the sleeve, the header.
