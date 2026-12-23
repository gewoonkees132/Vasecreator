# Vasecreator v2: separate history tracks

- **Date:** 2026-12-21
- **Status:** Designed with the owner on 2026-12-21, in a session on issue #25, one question at a time. Not built. This is the input for the build.
- **Builds on:** [`v2-design-brainstorm.md`](v2-design-brainstorm.md) (the "design" below: §8.4 the history, D117, D128, C3, C31, C32), [`v2-co-design.md`](v2-co-design.md) (the "co-design": §6.3 the undo notice, §6.4 the marks, §7.7 history and undo in a room, C45, C46, C50, C69) and issue #25.
- **Decisions:** the three tracks and D117 stood before this session. D130–D140 are the owner's answers of 2026-12-21 (§2), and D155 is the owner's answer of 2026-12-22 on old steps. My calls are H1–H12 (§12), all confirmed by the owner on 2026-12-21.
- **Code:** paths are relative to the repository root.

---

## 1. What changes, and why

**Today** the history is one list of steps, and every step holds the whole pot. Undo and redo move one pointer through the list, one step at a time, past other tabs' steps. A change made after an undo goes on top, and the undone steps stay (C3). A click on a step restores its whole pot as a new step ("Restored: 4 min"). The list keeps the newest 50 steps and can be cleared (D128). A reload lands on the newest step.

So taking back a change to the shape also takes back every Pattern change made after it.

**With #25** the pot has three tracks: **Shape**, **Pattern** and **Layers & base**. Undo works on the track of the step you're in. In Shape it takes back the newest shape change and leaves the Pattern and the layers as they are.

**How:** the history stays one list, and every step still holds its whole pot. Each track stands on a step of its own, and the pot you see is the three tracks put together. Nothing stored has to be converted, and the room needs no change (D130).

**The running example.** Newest last:

| Step | Made | Track |
| --- | --- | --- |
| Opened: Classic vase | 12 min ago | all three (the first step) |
| Height 170 → 200 | 9 min ago | Shape |
| Knit | 7 min ago | Pattern |
| Neck narrower | 5 min ago | Shape |
| Knit deeper | 3 min ago | Pattern |
| Base on | 1 min ago | Layers & base |

In Shape you press undo. The neck goes back. Shape now stands on "Height 170 → 200", Pattern on "Knit deeper" and Layers & base on "Base on". No step holds that pot, and nothing of the Pattern or the base is lost. Redo in Shape brings the narrower neck back. Today the same undo would take back "Base on" first.

## 2. The owner's decisions

Stood before this session (issue #25, D117):

- **Three tracks:** Shape (height, outline, footprint, twist, Morph), Pattern (the drawing and its settings), and the rest.
- **Undo works on the track of the step you're in,** so a shape change can be taken back without losing later Pattern work.
- **A step that changes more than one part goes on each track it changes, as one linked step** (D117).

The answers of 2026-12-21, each a row in the design's §3:

| D | Decision | Here |
| --- | --- | --- |
| D130 | **One history with three markers.** Each step keeps its whole pot; each track stands on a step; the pot is the three put together | §3.2 |
| D131 | **Undo goes back to the pot a change was made from,** on each track, not to the step below it in the list | §3.4 |
| D132 | **The undo of the step you're in;** the third track is *Layers & base* (letter L) | §3.1, §4.3 |
| D133 | **A step goes on the tracks its hand changed;** what follows from it doesn't count | §3.3 |
| D134 | **Newer work on a linked step's other track stays,** and undo and redo there step over the linked step | §3.4 |
| D135 | **A correction made when the tracks are put together is said** on the line under the top bar, only when needed; each track keeps its own values | §3.5, §4.3 |
| D136 | **One list per track:** three lists, about 186 px wide, on desktop; on a phone the list of the step you're in | §4 |
| D137 | **A click brings back that track's part** of the step, as a new step | §3.6 |
| D138 | **Storage:** a step gains its tracks and where each track stood (how old histories read: D155) | §5 |
| D139 | **Co-design:** the room unchanged; the notice and the top bar's undo per track | §6 |
| D140 | **Another tab's steps are shown, with a mark,** and stay off this tab's undo | §7 |
| D155 | **A step from before the tracks is undone as a whole,** as today (2026-12-22; revises D138) | §5 |

## 3. How it works

### 3.1 The three tracks (D132)

Every field of the design belongs to a part (`partOf` in `core/fields.js`), and every part to one track:

| Track | Letter | Parts | Fields |
| --- | --- | --- | --- |
| **Shape** | S | shape | `form.*`; images and maps of your own (`assets.img:…`, `assets.map:…`); *Bead resting* (`rules.restShare`) |
| **Pattern** | P | pattern | `pattern.*`; drawings (`assets.user:…`); *Bridge from* and *Tightest curve* (`rules.supportRatio`, `rules.curveRatio`) |
| **Layers & base** | L | layers, base, print | `layers.*`, `base.*`, `finish.*` |

The design's name (`meta`) and `version` belong to no track (H1). The printer settings are not in the history, as today.

Which track undo and redo work on follows the step you're in:

| Step | Undo and redo work on |
| --- | --- |
| Shape | Shape |
| Pattern | Pattern |
| Layers & seam, Base | Layers & base |
| Print | nothing: they stay off (C31) |

While the 2D editor is open, the top bar's undo and redo are the editor's own, as today (D46). Its session lands as one Pattern step.

### 3.2 One list, three markers (D130)

- **The list stays one list.** Every step holds the whole pot as it was right after the step, as today.
- **Each track stands on a step:** its marker. When nothing has been undone, each track stands on its own newest step, and the pot is the newest step's pot.
- **The pot you see is the three tracks put together** (§3.5): each track's fields from the step it stands on.
- **Each step records where every track stood when it was made:** its `from`, one step per track. This is a track's line: undo follows it back.
- **A step is on one or more tracks** (§3.3). It shows in the list of each (§4). A step on more than one track is a **linked step** (D117).

### 3.3 A new step and its tracks (D133)

Any change makes a step as today: a control, a drag, an editor session, a preset, an opened design or file, joining a room, an AI's work, a guest's work, a click on a step (§3.6).

**A step goes on the tracks its hand changed.** A track counts as changed only when its part, as it stood (on the step the track stood on), put together with the new pot's other parts, comes out different from the new pot's. So what follows from a change on another track doesn't count:

- A new height moves the Pattern's range (`setHeight`). The old Pattern put together with the new height moves the same way, so the step is on Shape alone.
- A new layer height (`setLayerHeight`), bead width or base is on Layers & base alone, though the Pattern's range or depth follows.
- A new Knit is on Pattern.
- A preset, an opened design or a file is on every track it changed. When it changes the shape and the Pattern, it is one linked step, on Shape and Pattern.
- An AI's or a guest's work is on the tracks it changed, as one step (the burst, C49).
- The warnings card's rules go by their part: *Bead resting* is a Shape step; *Bridge from* and *Tightest curve* are Pattern steps.
- A step that changes no track (a design opened under another name or saved tile, the first step) is on all three (H5).

**What happens:** the tracks a step is on move to it. The others stay where they are. The step's `from` holds where all three stood. Its pot is the pot you see after the change.

**A value held back by a correction** (§3.5) is taken in as you see it when a change by hand lifts its cause. For example, the Pattern's depth was held to 4 mm by an undone bead width, and you type the bead width back to 8 mm. The depth stays 4 mm, and the step is on Pattern too, linked (H6). A change by hand never makes the pot jump.

### 3.4 Undo and redo (D131, D134)

**Undo on a track** (the track of the step you're in):

1. **The track goes back to where it stood before the step it stands on was made:** that step's `from` on the track. That's not always the step below it in the list.
2. **A linked step goes back whole.** Its other tracks that stand on it go back too, each to its own `from` (D117).
3. **Newer work stays** (D134). If another track of a linked step has newer work on top of it, that track keeps the newer work, and with it the linked step's share under it. The linked step is now **split**: some of its tracks have left it, and others still build on it. That is read from where the tracks stand; nothing about it is stored.
4. **Undo never lands on a split step.** On the tracks that kept newer work, it steps over the split step to that step's `from`, so no half of a step ever shows on its own.
5. **Nothing to undo** when there is no step to go back to: on the first step, when that step is gone (cleared, or past the newest 50), or at the room's floor (§6).

**Redo on a track:**

1. **Redo brings back what undo took back on that track, last first** (H4). Each track keeps its own redo list in the tab. After an undo that stepped over a split step, redo goes back over it, to the newer work.
2. **A linked step comes back whole.** Its other tracks that stand where it was made from come along. A track that comes along keeps in its redo list only the steps made on top of the step it lands on, directly or through other steps; the others can still be clicked. A track with newer work on top of it stays where it is.
3. **A new step on a track ends that track's redo,** as a new change does today. A new step on another track doesn't: that is the point of the tracks.
4. **If another track of a linked step has moved on to other work,** there is nothing to redo on this track. The step can still be clicked (§3.6).

**Abandoned steps stay.** When you undo and then make a new change, the undone steps stay in the list, as today. Undo and redo no longer reach them, but a click does.

**Examples.**

- **One track (D131).** Height 100 → 110 → 120, two undos, then 130. Undo now gives 100, the pot 130 was made from. Today it gives 120, then 110, then 100. The 110 and 120 steps stay in the list and can be clicked. Redo then gives 130 again.
- **Two tracks.** The running example: undo in Shape takes back "Neck narrower" only. Undo in Pattern then takes back "Knit deeper" only. Redo in either brings its own step back.
- **A linked step, nothing newer.** "Opened: Bud vase" over the Classic vase is on Shape and Pattern. Undo in Shape brings back the Classic vase's shape and its Pattern. The line says "also in Pattern" (§4.3).
- **A linked step with newer work (D134).** After "Opened: Bud vase" comes "Knit deeper" on the Pattern. Undo in Shape brings back the Classic vase's shape; the Pattern keeps Knit deeper on the Bud vase's Pattern. The Bud vase step is now split. Undo in Pattern takes back Knit deeper and steps over the Bud vase, to the Classic vase's Pattern. Redo in Pattern brings Knit deeper back, again over the Bud vase. Redo in Shape brings the Bud vase's shape back, and the step is whole again.
- **A redo that brings another track along.** "Opened: Bud vase" over the Classic vase, then undo in Shape: both tracks are back on the Classic vase. Knit goes on in Pattern, and undo there takes it back. Redo in Shape now brings back the whole Bud vase, its Pattern too. That Knit was made on the Classic vase, so it leaves Pattern's redo list. Otherwise redo in Pattern would put it on the Bud vase, and the next undo there would go to the Classic vase's Pattern, with half of the Bud vase step showing.

### 3.5 Putting the tracks together (D135)

When a track moves (undo, redo), the pot is put together from the steps the three tracks stand on:

1. **Each track's fields come from the step it stands on.** The name, the version and the saved tile (`savedId`) come from the newest of those steps (H1).
2. **The Pattern's range is refitted.** It moves from the height and layer height of the step the Pattern stands on to the pot's height and layer height, by the rules `setHeight` and `setLayerHeight` use when you change them by hand. The room's take-back does the same (C45). So the Pattern stays where it was on the pot. This is not a correction.
3. **The pot is normalised** (`normaliseDesignReport`). Whatever that changes is a correction. It is said on the line under the top bar (§4.3), with its reason. For example: you undo a bead width of 8 mm back to 6 mm, and the Pattern's depth of 5 mm is held to 4 mm, two thirds of the bead at most.

**Each track keeps its own values.** A correction is not written into any step. The Pattern's own step still says 5 mm. Redo the bead width to 8 mm and the depth is 5 mm again. (A change by hand is different: §3.3.)

**When a step's pot can be used as stored.** Only when the three tracks stand where that step left them: the tracks it is on stand on it, and each other track stands on the step its `from` names. Then the pot is that step's pot, and nothing needs putting together. It is not enough that every track stands on its own newest step:

| | You do | Shape stands on | Pattern stands on | The pot |
| --- | --- | --- | --- | --- |
| 1 | Height 170 → 200 | Height 200 | the first step | 200 mm, plain |
| 2 | Undo in Shape | the first step | the first step | 170 mm, plain |
| 3 | Knit, in Pattern | the first step | Knit | 170 mm with Knit, and Knit's step holds that |
| 4 | Redo in Shape | Height 200 | Knit | **200 mm with Knit** |

After the redo each track stands on its newest step, and Knit is the newest step of all. But Knit was made while Shape stood on the first step (its `from`), so its stored pot is still 170 mm high. Shown as stored, the redo would do nothing. So the pot is put together: the height from Height 200, and Knit with its range moved to that height.

### 3.6 A click on a step (D137)

- **A click brings back that track's part of the step,** as a new step on that track: "Shape from 9 min". The other tracks stay as they are.
- A click on a linked step in the Shape list brings back its shape only.
- When that part is already the pot's, nothing happens.
- A click on another tab's step works the same way (§7).
- Clicks stay off in Print (C31).

This revises C3 and §8.4 of the design. Until now a click restored the whole pot as a new step, "Restored: 9 min".

### 3.7 Opening, saving, the name

- **Opening** a design, a file, a link or a preset is a step on every track it changed (§3.3). The pot you see is the opened design exactly.
- **Save** saves the pot you see. It writes the saved tile and the name on the pot and on the newest of the three steps the tracks stand on (H1), which is where undo and redo read them from.
- **Undo, redo and clicks stay off in Print** (C31).
- **Thumbnails** show the whole pot as made, as today; Shape steps still get theirs from a separate full preview (C32). A pot put together by an undo or a redo has no picture: no step holds it, and it is on the stage. *Last design* on the Designs screen is the newest step, as today.

## 4. The history column (D136)

### 4.1 Desktop

The History card holds three lists side by side, each newest first: **Shape**, **Pattern** and **Layers & base**. The column is about **186 px** wide (was 132), so the pictures keep today's **52 px** and the time goes under each. The stage is about 54 px narrower. *Clear* stays on the card's head (D128).

The running example, after undo in Shape:

```
┌ History ─────────────────────── Clear ┐
│  Shape       Pattern      Layers &    │
│                           base        │
│  ┌──────┐    ┏━━━━━━┓     ┏━━━━━━┓    │
│  │░░░░░░│    ┃  🏺  ┃     ┃  🏺  ┃    │
│  └──────┘    ┗━━━━━━┛     ┗━━━━━━┛    │
│   5 min       3 min        1 min      │
│  ┏━━━━━━┓    ┌──────┐     ┌──────┐    │
│  ┃  🏺  ┃    │  🏺  │     │  🏺  │    │
│  ┗━━━━━━┛    └──────┘     └─S·P·L┘    │
│   9 min       7 min        12 min     │
│  ┌──────┐    ┌──────┐                 │
│  │  🏺  │    │  🏺  │                 │
│  └─S·P·L┘    └─S·P·L┘                 │
│   12 min      12 min                  │
└───────────────────────────────────────┘

┏━┓    where the track stands (one per list)
░░     undone: redo in that track brings it back
S·P·L  a linked step, in each list it is on
```

- **Where each track stands is outlined,** one step per list (`aria-current="step"` in each list).
- **Faded:** the steps redo on that track brings back, one redo after another, and a split step it steps over on the way (H11). Everything else is shown plainly: the track's line, older steps, and steps no undo or redo reaches any more.
- **A linked step shows in each list it is on,** with the letters of its tracks (S·P, S·P·L) at its picture's foot. The letters show for everyone, not only with an AI in the history (H9).
- **The AI badge and the amber dot** show as today, only in a history with an AI step (C46).
- **A step from another tab** has a dashed outline (D140, §7).
- **Words** (hover, and the step's `aria-label`): the track, then the step's words, for example "Shape · Neck narrower · 5 min ago". A faded step adds "Undone", another tab's step "From another tab", and a linked step its other tracks.

### 4.2 Phone

- **The narrow column** (68 px, as today) shows the list of the step you're in. It shows that list's three newest steps and *All ›*. It is headed with the track's name ("Shape", "Pattern", "L & B"). In Layers & seam, Base and Print it shows the Layers & base list (H8).
- **The full list** that *All ›* opens shows the three lists side by side, as on desktop. *Clear* is on its head (D128).

```
 the narrow column, in Shape     the full list (All ›)
 ┌──────┐            ┌ History ───────────── Clear  × ┐
 │Shape │            │  Shape     Pattern    Layers & │
 │┌────┐│            │                       base     │
 ││░░░░││            │  ┌────┐    ┏━━━━┓     ┏━━━━┓   │
 │└────┘│            │  │░░░░│    ┃ 🏺 ┃     ┃ 🏺 ┃   │
 │┏━━━━┓│            │  └────┘    ┗━━━━┛     ┗━━━━┛   │
 │┃ 🏺 ┃│            │  5 min     3 min      1 min    │
 │┗━━━━┛│            │  ┏━━━━┓    ┌────┐     ┌────┐   │
 │┌────┐│            │  ┃ 🏺 ┃    │ 🏺 │     │ 🏺 │   │
 ││ 🏺 ││            │  ┗━━━━┛    └────┘     └S·P·L   │
 │└────┘│            │  9 min     7 min      12 min   │
 │ All ›│            │  …                             │
 └──────┘            └────────────────────────────────┘
```

### 4.3 Undo, redo and the line under the top bar

- **The buttons and their keys** (Ctrl+Z, Ctrl+Shift+Z or Ctrl+Y, ⌘ on a Mac) work on the track of the step you're in (D132).
- **Their tooltips name the track and the step** (H7): "Undo in Shape: Height 170 → 200 (Ctrl+Z)", "Redo in Pattern: Knit deeper (Ctrl+Y)". With nothing to do: "Nothing to undo in Shape". The `aria-label` is "Undo in Shape".
- **The line under the top bar** is the short note Save already uses (`.toast`, `role="status"`). It shows only when needed (D135):
  - a correction made by putting the tracks together: "Undone: Bead width 8 → 6 mm · Pattern depth 5 → 4 mm, two thirds of the bead at most";
  - a linked step that moved another track: "Undone: the AI's step · also in Pattern: Knit removed";
  - a linked step whose other track kept newer work: "Undone: Opened: Bud vase · the Pattern keeps Knit deeper" (H12).

  Redo says the same with "Redone:". A plain undo on one track says nothing: the pot shows it. Moving the Pattern's range with the height is never said.

## 5. Storage and old histories (D138)

**A step record** (`store/db.js`) keeps everything it has today: the whole pot (`design`), `label`, `time`, `savedId`, `thumb`, `by`, `parts`, `lines`, `corrections`, `room` and `mark`. It gains two fields:

- **`tracks`:** the tracks it is on, from `shape`, `pattern` and `layers` (the track `layers` holds the parts layers, base and print). Never empty.
- **`from`:** `{ shape, pattern, layers }`, the ids of the steps the three tracks stood on when it was made. `null` for the first step.

`parts` stays: the marks and the room use it.

**The stored history's meta:** each tab's pointer becomes its three steps, `{ id, at, tracks: { shape, pattern, layers } }`. `id` stays, set to the newest of the three, so an older build still reads it.

**Old histories** need no converting on disk (D155). An old step, one without `tracks` and `from`, always holds a whole pot, but not where the tracks stood when it was made. So it is read as **a linked step on all three tracks**, and its `from` on each track is the step right below it in the list (`null` for the first step). Its `parts` don't decide its tracks.

- **Undo on an old step takes back its whole pot,** on any track, exactly as today: the pot becomes the one of the step below it.
- **New steps get the tracks,** also in a history that has old steps under them. New work on top of an old step stays when that step is undone on another track, as with any linked step (D134).
- **In the column** an old step shows in all three lists, lettered S·P·L. A click on it brings back that track's part (§3.6).

*Why its tracks are not guessed from its `parts`:* the old list keeps undone steps, so the step below may be one that was undone. Take a history saved by today's build: the first step (170 mm, plain), Height 170 → 200, undo, then Knit. Knit's step holds a pot of 170 mm. After the update you twist the pot in Shape and put a base on in Layers & base:

| | Guessed from `parts` | As a linked step (D155) |
| --- | --- | --- |
| After the reload | Pattern stands on Knit, Shape on Height 200, though the pot is 170 mm | all three stand on Knit |
| Twist, then Base on | 170 mm with Knit, twisted, on a base | the same |
| Undo in Shape | Shape goes back to Height 200: **200 mm with Knit, on a base**, a height you had undone | Shape goes back to Knit's step: 170 mm with Knit, on a base |
| Undo in Shape again | Shape goes back to the first step: 170 mm with Knit, on a base | Knit's step goes back as a whole, to Height 200's pot: 200 mm, plain, as undo gives today. The base is newer work and stays |

This passes: the newest 50 steps stay, so old steps go as new ones are made.

**The newest 50** stay (D128); the 50 is for the whole list. Each open tab's three steps are kept from the cap, as its pointer is today, in storage and in memory alike. So is, for each track, the step its next undo goes back to, and when that is a linked step, that step's own `from` on the track too. Without the first, the change you just made could be past undoing: Layers & base stands on an old layer height, you make 50 changes in Shape and Pattern, and then a new layer height. The track leaves the old step, the cap would drop it, and the new layer height would have nothing to go back to. Without the second, Knit, 50 steps in Shape, a preset on both tracks and then Knit deeper would drop Knit. Undo in Shape then splits the preset, so undo in Pattern has to step over it (§3.4), to the Knit that is gone. Further back, a track whose `from` step went with the cap has nothing to undo.

**Clear** (D128) keeps the pot you see as the one step, on all three tracks, with no `from`. When a step holds that pot (nothing is undone), that step stays, as today. After an undo no step may hold it: the pot put together then becomes a new first step, with a new picture.

**A reload** lands on the newest step, as today. The pot is its pot, and *Last design* is unchanged.

- The tracks it is on stand on it; the others stand on the steps its `from` names.
- A track whose step is gone stands on the newest step and has nothing to undo (H10).
- There is nothing to redo, as today (H3).

## 6. Co-design (D139)

- **The room is unchanged.** `server/room.js`, its steps and their parts, the 200 steps it keeps, the AI's tools and `undo_my_work` stay as they are. `undo_my_work` still takes back the AI's last burst, keeping what the person changed since (C69).
- **A step from the room** (another hand's work) lands on the tracks it changed (§3.3), linked when there are more than one. After a dropped connection the missed steps arrive as today, each on its tracks.
- **The undo notice** (co-design §6.3) gets one row per track: Shape, Pattern and Layers & base. Until now it had one row per part. The Layers & base row's *Undo* sends the parts layers, base and print together to the room's existing undo (`undoStep`), which takes back what the AI set in them. The room's undo comes back as a step on the tracks it changed. This revises C45's rows; its refit stands.
- **The top bar's undo in a room works per track,** as anywhere: it follows the track's line, whoever made the steps. This revises C50. The pot that results goes to the room as this person's change, as today, and the others hear "Undo in Shape" or "Redo in Pattern".
- **The floor is per track.** Each track stops at the step it stood on when the room was joined (co-design §7.7: undo never walks back into a pot from before the room). Joining ends redo on all three tracks, as the joining step does today.
- **The room's correction of this browser's own work** (`absorb`) is written into the step that set the corrected value, **and into every step made on top of that step that still holds it.** That first step is found from where the field's track stands, going down by `from` on that track for as long as the steps hold the same value. On top of it are the steps whose `from` on that track leads back to it. Each step holds a whole pot, so a value corrected in one step only would come back with another. A step that set the field to something else keeps its own value.

  For example: you set the height to 200 mm, twist the pot and put Knit on, and then the room corrects the height to 190 mm. Shape stands on the twist, but the height's step set the value, so both get the 190. With only the twist corrected, undo in Shape would bring the 200 back. And Knit's step, made on top of them, still holds a pot of 200 mm. The tracks stand where Knit's step left them, so its pot is used as stored (§3.5), and after a reload the pot would be 200 mm again while the room has 190. So Knit's step gets the 190 too.
- **The marks** stay as in co-design §6.4 (C46), with the letters of a linked step shown for everyone (§4.1).

## 7. Other tabs (D140)

- **Steps another tab makes** come into this tab's lists as today, in the list of each track they are on, with a dashed outline and "From another tab" in their words.
- **They stay off this tab's undo and redo,** as today. A click on one brings back that track's part (§3.6).
- **After a reload** they are ordinary steps.
- **Each tab's three steps** are kept from the cap (§5).

## 8. Left out

- **Clear per track.** *Clear* clears the whole list.
- **50 steps per track.** The 50 is for the whole list (D128). A long Pattern session can push the oldest Shape steps out, as any long session does today.
- **A picture of the pot put together, or a "Now" entry** at the top of the lists. The pot is on the stage.
- **Pictures of the shape alone** in the Shape list. Every picture is the whole pot as made.
- **Keeping a pot put together across a reload.** A reload lands on the newest step, as today.
- **Undo in Print** (C31).
- **A track for `undo_my_work`.** The AI's undo stays its whole last burst.
- **Undo per field** within a track.
- **Hiding other tabs' steps.**
- **Today's walk through the list** (§8.4), and the click that restored the whole pot (C3).
- **Moving a step to another track.**

## 9. Where it touches the code

- **`core/fields.js`:** the tracks (`TRACKS`, their names and letters) and the track of a part: shape → `shape`, pattern → `pattern`, layers, base and print → `layers`.
- **New `core/tracks.js`** (pure, under `node --test`):
  - putting the tracks together: three steps' pots in, a pot and its corrections out (§3.5);
  - a step's tracks: the test of §3.3.

  It reuses `setHeight` and `setLayerHeight` from `core/design.js` and `normaliseDesignReport` from `core/corrections.js`. The refit could be shared with `takeBack`'s in `server/room.js`.
- **`store/store.js`:**
  - three markers in place of the pointer, with `tracks` and `from` on each new step;
  - `undo(track)`, `redo(track)`, `canUndo(track)` and `canRedo(track)` (§3.4), with a redo list per track, held by the tab;
  - `restore(stepId, track)` (§3.6);
  - `state.historyId` and `state.historyIndex` give way to the three steps;
  - a record of the last move (its track, undo or redo, the other tracks it moved, the corrections), for the line and the room;
  - the cap never drops a step a track stands on, nor the ones its next undo can go back to (§5);
  - `clearHistory` after an undo;
  - reading old steps as linked on all three tracks (§5);
  - `absorb` into the step that set the value and the steps on top of it (§6);
  - `setSaved` on the newest of the three;
  - `setFloor` per track.

  `parts` and `lines` are measured against the pot you saw before the change, as today against the step at the pointer.
- **`store/db.js`:** the record's `tracks` and `from`. The meta's pointers become three steps a tab, all kept from the cap with the steps their next undo can go back to (`planHistorySave`'s `keep`). Today's `{ id, at }` and older `{ order, pointer }` still read.
- **`store/room-sync.js`:** "Undo in Shape" and "Redo in Pattern" from the store's last move. Until now it told undo from redo by the pointer's index (`labelNow`). The floor per track.
- **`ui/history.js`:**
  - the three lists, the outline per list, the faded redo line, the letters and the dashed steps;
  - the phone's narrow column for the step you're in, and the full list's three lists;
  - a click calls `restore(stepId, track)`;
  - the words.
- **`ui/topbar.js`:** undo and redo for the track of the step you're in, and their tooltips. **`main.js`:** the keys, the same way. Thumbnails as today (`scheduleStepThumb`).
- **The line under the top bar:** the note in `ui/designs.js` moves to a module of its own, so the history can use it.
- **`ui/codesign-words.js`** (`noticeRows`), **`ui/codesign-notice-state.js`** and **`ui/codesign-notice.js`:** one row per track; a row's undo sends its track's parts.
- **`styles/app.css`:** `--rightcol-w` about 186 px on desktop; the lists, the outline, the fading and the dashed step.
- **`server/room.js`:** no change. `undoStep` already takes a list of parts.
- **Docs, at the build:**
  - `docs/architecture.md`: the Store contract, the marks, the notice;
  - the design's §8.4 and C3;
  - co-design §6.3, §6.4, §7.7, C45, C46 and C50.

  `ARCHITECTURE.md` is the owner's: a contract change there is proposed in the pull request.

**Build order:** `core/tracks.js` with its tests; the store and storage with theirs; the column, the buttons and the line; co-design; the docs. Each part lands with its tests.

## 10. Acceptance criteria

1. **The running example (§1):** in Shape, undo brings back the neck and keeps Knit deeper and the base. Redo in Shape brings the narrower neck back.
2. **Undo works on the track of the step you're in:**
   - in Pattern on Pattern steps;
   - in Layers & seam and Base on Layers & base steps;
   - in Print, undo, redo and clicks are off.
3. **Lineage:** 100 → 110 → 120, two undos, then 130. Undo gives 100, and redo gives 130. The list still holds all four heights.
4. **A step's tracks:**
   - a new height is a Shape step alone, though the Pattern's range moves;
   - a new layer height, bead width or base is a Layers & base step alone;
   - a preset that changes the shape and the Pattern is one step in both lists, marked S·P.
5. **Linked steps:**
   - undo of a linked step on either of its tracks takes back both;
   - a track with newer work on top keeps it (D134);
   - no track ever stands on a split step, so no half of a step shows on its own.
6. **Undo then redo** on a track, with no change between, gives back the same pot. This holds on every track, through linked and split steps.
7. **Corrections:**
   - a correction made by putting the tracks together is said on the line, with its reason;
   - the value comes back when its cause is redone;
   - a plain undo on one track shows no line.
8. **Desktop column:**
   - three lists, about 186 px wide, 52 px pictures with the time under;
   - one outlined step per list;
   - the redo line faded;
   - linked steps lettered.
9. **Phone:**
   - the narrow column shows the list of the step you're in (Layers & base in Print);
   - *All ›* opens the three lists, with *Clear* on its head.
10. **A click** brings back the clicked track's part as a new step, "Shape from 9 min", and leaves the other tracks as they were.
11. **Old histories:** a history saved by today's build loads with every step and loses nothing. Undo on an old step takes back its whole pot, on any track, as before the update. New steps on top of it undo per track.
12. **Reload:** a reload after undos lands on the newest step. Undo from there follows its `from`.
13. **The cap and Clear:**
   - the cap never drops a step any open tab's track stands on, nor the ones its next undo can go back to (§5), so the change just made can be undone, also when the linked step under it is split;
   - *Clear* after an undo on one track keeps the pot you see as the one step.
14. **In a room:**
   - the notice has one row per track;
   - the Layers & base row takes back the AI's layers, base and print settings;
   - the top bar's undo works per track and stops where each track stood on joining;
   - the others hear "Undo in Shape";
   - a value the room corrected does not come back with an undo, a redo or a reload;
   - `undo_my_work` works as before.
15. **Other tabs:** another tab's steps show dashed, stay off undo and redo, and are ordinary after a reload.
16. **Nothing else changes:**
   - the toolpath, the preview, the G-code, saved designs and links are byte for byte as before;
   - the golden G-code is unchanged;
   - `npm test` passes.

## 11. Tests

All under `node --test`, as today. The column and the phone get a scripted look in headless Chromium at 1280 × 800 and 390 × 844, as earlier builds did, and on a phone by the owner.

- **New `test/tracks.test.js`:**
  - every field of `core/fields.js` has a track, and the name has none;
  - putting together one step gives its pot;
  - three steps give each track's fields;
  - the Pattern's range follows the height and the layer height as `setHeight` and `setLayerHeight` move it, and that is not reported as a correction;
  - a depth held by a thinner bead is reported, with its reason;
  - a step's tracks: height → S; layer height, bead width, base → L; Knit → P; a preset → S·P; the name alone → all three.
- **`test/store.test.js`:**
  - the running example;
  - lineage (100, 110, 120, 130: undo gives 100, redo 130, abandoned steps stay);
  - redo brings back what undo took back, last first; a new step on a track ends its redo, and a new step on another track doesn't;
  - a linked step with and without newer work;
  - stepping over a split step, on undo and on redo;
  - undo in Shape, a new Pattern step, redo in Shape: the pot has the redone height and the new Pattern (§3.5), though no step holds it;
  - redo off when another track moved on;
  - redo bringing the other tracks along: Bud vase, undo in Shape, Knit, undo in Pattern, redo in Shape; then there is nothing to redo in Pattern, while a Knit made on the Bud vase can still be redone;
  - a seeded random run of changes, undos, redos and clicks on all three tracks: no track ever stands on a split step, and undo then redo gives back the pot;
  - a click per track ("Shape from …", the others stay, nothing when the same);
  - corrections not written into steps, and back on redo;
  - a change by hand that lifts a correction (H6);
  - the cap keeps every track's step and the steps its next undo can go back to, in memory and in storage: a layer height, 50 steps in Shape and Pattern, a new layer height, and undo gives the first one back; the same with Knit, 50 steps in Shape and then a preset on both tracks, where one undo gives Knit back; and with Knit deeper on top of that preset, undo in Shape and then in Pattern gives Knit back;
  - *Clear* after an undo on one track;
  - a reload: the newest step, with the tracks from its `from`;
  - old records (no `tracks`, no `from`) are linked on all three tracks: first step, Height 200, undo, Knit, saved without the fields and read again; then a twist and a base; undo in Shape gives 170 mm with Knit on the base, and the next undo gives 200 mm, plain, on the base; with no new steps, one undo on any track gives Height 200's whole pot (§5);
  - the floor per track;
  - `absorb` into the step that set the value and the steps on top of it: height 200, a twist, Knit, the room's 190; undo in Shape, undo and redo in Pattern, and a reload, all give 190 mm, and a later step with a height of its own keeps it (§6);
  - `setSaved` on the newest of the three;
  - an editor session is one Pattern step;
  - another hand's step on its tracks;
  - another tab's steps off the line, ordinary after a reload.

  Existing tests that change with the design: "undo then commit appends on top; older steps all stay" (undo now gives 100), "restore appends a "Restored" step…" (now per track), "two tabs: undo skips the other tab's steps…", "undo stops at the floor".
- **`test/store.test.js`, storage:**
  - `planHistorySave` keeps three steps a tab and writes `id` as the newest;
  - `{ id, at }` and `{ order, pointer }` still read;
  - `mergeHistory`'s cap never drops a kept step.
- **`test/room-sync.test.js`:**
  - the room hears "Undo in Shape" and "Redo in Pattern";
  - the floor per track;
  - a step from the room lands on its tracks;
  - a burst on two tracks is one linked step.
- **`test/codesign-words.test.js`, `test/codesign-notice.test.js`:**
  - `noticeRows` per track: layers, base and print in one Layers & base row;
  - that row's undo asks for the three parts and marks the row undone.
- **`test/server-room.test.js`:** `undoStep` with layers, base and print takes back all three and refits as before (the room is unchanged, so this is the one new test there).
- **`test/fields.test.js`, `test/changes.test.js`:** the track of each part; the letters.

## 12. My calls

The owner confirmed all twelve on 2026-12-21, as written.

| # | Call | Why |
| --- | --- | --- |
| H1 | **The name, the version and the saved tile follow the newest of the steps the three tracks stand on.** *Save* writes the saved tile and the name there. | They belong to no track, and the newest step is the work you did last. After an undo, *Save* acts as it does today after an undo. |
| H2 | **Putting the tracks together refits the Pattern's range with `setHeight`'s and `setLayerHeight`'s rules, from the Pattern step's heights to the pot's,** as the room's take-back does (C45). | The Pattern stays where it was on the pot, as when the height changes by hand. One rule for the room and the browser. |
| H3 | **Nothing about undo and redo is stored but `tracks` and `from`.** The redo lists live in the tab, and a split step is read from where the tracks stand. After a reload there is nothing to redo, as today. | Storage gains two fields and the reload stays as it is. |
| H4 | **Redo brings back what undo took back on that track, last first,** from a redo list each track keeps. A new step on a track ends its redo; one on another track doesn't. An older branch, or a linked step whose other track has moved on, is reached by a click. | Redo is the exact reverse of undo on every track, as it is on today's one list. A redo that pulled another track off its work would lose that work from view. |
| H5 | **A step that changes no track (the first step, a design opened under another name or tile) is on all three tracks.** | Every step shows in some list, and undo on any track can go back past it. |
| H6 | **A change by hand that lifts the cause of a correction takes in the value as you see it,** and the step is on that track too, linked. | A change by hand never makes the pot jump. The pot you see is what a step holds. |
| H7 | **The words:** "Undo in Shape: …", "Nothing to undo in Shape", "Shape from 9 min", "Undone: … · also in Pattern: …", "Undone: … · the Pattern keeps Knit deeper", "From another tab", "Undo in Shape" for the room. | Drafts in the app's style. |
| H8 | **The phone's narrow column is headed with the track's name ("Shape", "Pattern", "L & B"), and in Print it shows the Layers & base list.** | Says which list it is. Print's settings are on that track, and clicks stay off there (C31). |
| H9 | **The letters of a linked step show for everyone,** not only in a history with an AI step. The AI badge and the dot keep C46's rule. | With three lists a step in two of them needs to say so. Without letters a person can't tell why an undo moved two tracks. |
| H10 | **After a reload, a track whose step is gone stands on the newest step, with nothing to undo.** | Rare: the step went with the cap or with another tab's *Clear*. The pot is the newest step's in any case. |
| H11 | **Faded means "redo on this track brings it back",** including a split step stepped over on the way. Abandoned steps and steps no undo or redo reaches look like any other step. | One meaning for fading. Abandoned steps are still there to click. |
| H12 | **The line also says when a linked step's other track kept newer work** ("the Pattern keeps Knit deeper"). | D117 promised the whole step goes. D134 keeps newer work, and the line says why the Pattern didn't change. |

## 13. Left to the builder

- **The words H7 doesn't list,** in the same style. H7's are confirmed; bring the new ones to the owner to read.
- **The look** within the app's tokens:
  - the outline, the fading, the dashed step and the letters;
  - how "Layers & base" fits its list's head on desktop (two lines, or "L & B").
- **The store's API names,** and how the redo lists and the last move are held.
- **Where the pure functions live:** `core/tracks.js` and the store, within ARCHITECTURE.md's import rules.
- **The cost.** The test of §3.3 puts tracks together up to three times when a step lands, and an undo once. Measure on a 3 m pot with 32 maps (D116's largest). The test can skip a track whose fields are the same as on the step it stands on.
- **How the three lists scroll:** one scroll for the card, or one per list.
