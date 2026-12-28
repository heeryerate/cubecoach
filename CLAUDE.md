# CLAUDE.md — cubecoach

CubeCoach: a site for Rubik's cubes and other twisty puzzles. It is a tool on hobbyplate.com at `/cubecoach/`.

**Status (2026-12-24): 82 puzzles, each with a simulator, challenge mode and bookmarks; one timer page for all of them; scrambles shared by link. All of it is live at hobbyplate.com/cubecoach/.**

## First version
1. **Timer**: time solves and keep a history, per puzzle type. Since 2026-12-21 on a page of its own (`#/timer/<id>`), not on each cube's page.
2. **Collection**: a page for each puzzle (first planned for the user's own puzzles with photos; dropped, see below).
3. **Solving notes**: built, then removed at the user's request (see below).

## Decisions made by the user (2026-12-21, from the todo list passed on by the HobbyPlate session)
- The timer is a page of its own, `#/timer/<id>`, reached by the Timer link beside the title on every page. A puzzle picker chooses
  the puzzle (the last one is remembered, `settings().timerPuzzle`); times stay per puzzle, all earlier times kept, and the main page still shows
  the best time per puzzle. A box that can change shape is offered twice in the picker, the second time "keeping its shape" (`3x4x5-box`).
  Cube pages have no timer, so space does nothing there.
- Challenge mode, on every simulator (all 82): a scramble of exactly N random turns, N one of 2-10, 12-20 by twos, 25-50 by fives (the user's list, `CHALLENGE_TURNS`; was 2-30), each a turn the simulator can make
  (`challengeScramble`). Solving one by one's own turns counts once per scramble; after Solve it does not count. **3** solves of N mark N as done
  (the user's choice: "at least 3"). Progress is kept on the device, `cubecoach:challenge`. In a challenge Reset goes back to the scramble and
  Scramble becomes Rescramble (same N); Previous and Next are undo and redo.
- Sharing a scramble: "Share link" (was "Copy link") gives `#/collection/<id>?s=<scramble>`, with `&n=<N>` for a challenge and `&shape=keep` for a box keeping
  its shape (for that visit only, not saved). Opening it is the import; nothing is stored on a server. A scramble that does not fit the puzzle is
  refused (`fits`). This is not the export/import of times the user rejected below: that stays out.
  Since 2026-12-22 (the user's wish) the link shares the state now: the scramble and the moves up to the current step, folded into one scramble
  (the user's choice; the receiver cannot undo them one by one). A challenge is shared with `&n=` only before its first move; after that,
  in challenge mode too, it opens as a plain shared scramble that counts for nothing (the user's choice).
  Short links (the user's wish, same day): `#/c/<id>?m=<code>`, the steps as numbers in URL-safe base 64, encoded and decoded in the app
  (`src/sim/code.ts`): one character a step for the library's own moves, two or three for others (wide turns, Square-1 pairs), anything else
  spelled out; a step that the next undoes is dropped first. `#/c/` is short for `#/collection/`. Older links with `?s=` still open.
- Share link (the user's wish, 2026-12-22): a phone or tablet (touch first, with `navigator.share`) opens its share sheet; otherwise the link goes
  straight to the clipboard, "Link copied." On an http page (the test server on the network) the clipboard API is refused, so a hidden
  textarea and the old copy command take over. No field to copy from: the user had it removed.
- A link holds the last two states (the user's wish, 2026-12-22): `m` is the earlier one from the solved puzzle O, `p` the steps on to the one
  shared, so the receiver sees what the sender did. The earlier state is whichever came last, the state a link was opened at or the
  one last shared (the user's choice); O on a fresh scramble; sharing twice from the same position gives the same pair. Opening one shows the
  shared state with the steps between in the list. Since 2026-12-23 (the user's wish) O, S1 and S2 become bookmarks 1 2 3, those that differ
  (O and S1 when the earlier one is O; O and the scramble for an older link or an untouched challenge), named on hover ("Bookmark 2: S1");
  the row "Link's states: S1 S2" was removed. Reset keeps them. A two-state link opens from O, its steps all in the list (the user's wish), so
  undo and redo pass through O, S1 and S2; no "Shared scramble" line then. Older `?s=` links and challenges keep their scramble. An untouched challenge still shares just its scramble with `n`.
- The timer page can show the puzzle as the scramble leaves it (a later todo item, same day): front and back side by side, as in the simulator,
  turned around by dragging but locked, so no layer turns (`src/ui/scrambled.ts`). Behind the checkbox "Show scrambled puzzle", **off at first**
  (the user's choice), remembered in `settings().showScrambled`. It follows each new scramble; while the clock runs the pad covers it.
- Full screen (a later todo item, same day): the puzzle as large as fits, Front and Back both, side by side or one above the other (the user's
  choice). Only undo (Previous), redo (Next), Reset and Scramble stay, small (Solve was taken out later the same day; bookmarks were added), in one row along the bottom (a column at the right on a phone
  on its side); undo, redo and Reset as icons, named on hover and for screen readers. Solve (with its Play), the step count, Share link, Challenge, the scramble
  and the move list wait until full screen ends. The message still shows in the row. Clock keeps its turn buttons, as it cannot be dragged.
  The library's own framing leaves the room around the puzzle for dragging the view.
- The design (a later todo item, same day), the user's choice: CubeCoach's own look, polished, not a sibling app's; the system font, tuned.
  Buttons are filled (`--fill`, hover `--fill-2`), rounded, no outline; the main action of a page (Scramble, New scramble) is `--accent`;
  cards (view, pad, challenge, figures, history, tiles on hover) have 14px corners, a hairline and `--lift`. Use these tokens for new controls.
  The group tabs keep normal weight, or they no longer fit in one row at 1440px. Shown first as a sample on the 3x3's page, then approved.
- Bookmarks (a later todo item, same day), on every simulator: "Bookmark" keeps the state now; up to three, numbered 1-3 (a number stays
  when another is removed). A fourth is not allowed (the user's choice): the button is greyed out at three. Going back to one on the
  current moves keeps the later ones as redo; otherwise its own moves become the list (`mark`, `backTo` in `session.ts`). A bookmark holds its scramble too (`Mark` in `session.ts`), so it can be O.
  A new scramble, Rescramble or Reset to an empty puzzle clears them, a shared link replaces them with its states; a challenge's Reset, and
  Reset after a link was opened, keep them. The step list is grouped by the bookmarks that lie on it (the user's wish, 2026-12-23):
  from the start to the first, from it to the next, in two tints by turns with a gap between (`data-group`, `.group-start`); steps after the last in no group.
  A bookmark removed by slip can come back (the user's wish, 2026-12-23): the message says "Bookmark 2 removed." with an Undo button, until the next action. Not kept on a reload. In full screen they
  stay, small. No × (the user's wish, 2026-12-26): a bookmark is removed by dragging it off its row (40px, `AWAY`) and letting go; nearer it goes
  back, a tap still goes to it, and Delete or Backspace removes the one in focus.
- Marker (the user's wish, 2026-12-24): a pen switch on the picture, beside the back view's switch (`.view-tools`, bottom left; in full screen too),
  not among the controls. While it is on, a tap or click on a piece, without dragging, marks or unmarks it (`tappable`/`tap` in `dragging.ts`). A marked
  piece gets a gold outline round each of its stickers, drawn over both views by `src/ui/markers.ts` and hidden while a turn is shown; the mark follows
  the library's piece (`src/sim/marks.ts`), so it moves with every turn. Switched off, the marks are hidden, not dropped. No arrows and no "Clear marks":
  the user had both removed. Every piece with a side outside can be marked, on every puzzle but Clock (the user's wish, later the same day), Loopover's
  tiles too; a tap on a box's inner side marks nothing. A mark keeps its block's places in the solved puzzle and finds them through the turns made
  (`follow` in `marks.ts`), so it works where the library tells pieces only by colour (boxes, Crazy cubes, 3x3x9, a 4x4's centres). Each kind of puzzle
  names its facets' places its own way (`Kind`: `libraryKind`, `pieceKind`, `placeKind`, `boxKind`, `crazyKind`, `slabKind`, `square1Kind`, `gearKind`).
  Places of a group that all look alike (a box's inner sides) have no orbit and cannot be followed: they are not outlined. Marks are not kept on a reload.
- On a phone the step list shows three rows at most, then scrolls (the user's wish, 2026-12-23).
- On a phone (later the same day) a cube page has two rows of buttons, the user's choice: Scramble, Solve, Reset, Share link, Challenge; then
  undo, redo, the step as "9/9" (`.count-short`; `#count` keeps "Step 9 of 9" for screen readers), Bookmark and 1 2 3. Reset, Share link,
  Previous, Next and Bookmark show as icons there (`withIcon`, named on hover and for screen readers). In full screen on a phone undo and
  redo sit at one end, Solve, Scramble and Reset at the other (the user's wish, 2026-12-23: no slip from one to the other); upright at the left and right edges, on its side at the top and bottom of the column. No hint under the puzzle ("Drag a block along an arrow…", also Loopover's): the user had it removed.
- The controls under a puzzle (later the same day, the user's choice of three mock-ups): labelled groups, small capitals above each
  (`group()` in `simulator.ts`): PUZZLE (Scramble, Solve, Reset, Share link; Challenge at the right end of that row), STEPS (undo, redo,
  the count), BOOKMARKS (Bookmark, 1 2 3). Full screen: one line of undo, redo, Reset, Scramble, Solve (back
  since a later todo item; first the user had it taken out),
  Bookmark and 1 2 3, each bookmark with its ×, so it can be removed there too. On an upright phone Scramble is a shuffle icon there
  and Solve a check mark, play or pause icon (`word-icon`); everywhere else they keep their words.
- A solved challenge goes on by itself (the user's wish, 2026-12-21), on the page and in full screen: the message is highlighted (`.message.win`,
  in full screen's bottom line), and after 1.5 s (`NEXT_AFTER`) a new scramble comes: the same N until N is done (3 solves), then the next N
  of `CHALLENGE_TURNS` (at 50, 50 again). Any action before then (Reset, a turn, a step, Rescramble) stops it. Not after Solve.
- Three more todo items (later the same day), with the user's choices:
  - The views turn freely (`src/ui/orbit.ts`): a drag beside the puzzle in **either** view rolls it like a ball, over the top too, to any view.
    The two stay linked: the second always looks from the opposite side, so the labels Front and Back stay. The library's own dragging (which stops at
    the top and bottom) is off; the cameras are set here. Also on the timer's scrambled puzzle. Reset view goes back to the start.
  - Shorter messages in the line under the puzzle (and full screen's bottom line): "Scrambling…", "Solving…", "Solved! 5 turns: 2/3. Next one…",
    "5 turns done! Next: 6.", "Link copied." and so on (`text.ts`; the timer page keeps its own wording).
  - Solve finds the computer's solution and plays it at once; while it plays it reads Pause; nothing to solve, greyed out. Since 2026-12-26 (the user's
    wish) **Solve only where the computer can solve** (`puzzle.solver`): no retracing, the button is hidden elsewhere, and "No solution found." when the
    solver gives up. Instead ◀ and ▶ in STEPS (`#play-back`, `#play`, icons everywhere) play from any step to the start or the end, each Pause while it
    plays, and a speed (0.5× to 8×, 4× at first, `settings().speed`) on the picture beside the Marker switch (`.view-tools`; on a phone that keeps the
    two rows of buttons). In full screen ◀ ▶ join the row; on an upright phone the bookmarks then get a row below; on its side the pairs sit side by side.
- The back view (a later todo item, the user's choices): Off, Thumbnail or Side by side, by a small switch at the bottom left of the picture (made smaller 2026-12-23, so it covers less of the puzzle; the chosen one a chip inside its frame)
  (`src/ui/backview.ts`), also in full screen and on the timer's scrambled puzzle. **Thumbnail is the default**: the front fills the view, the back
  is a small square in the top left corner (28% of the shorter side), named Back under it. Kept on the device (`settings().backView`) for every puzzle.
  The library keeps both views (changing its `backView` on a running player is a trap): only their layout changes. Where they overlap, the
  thumbnail, on top, takes the pointer (`solidHold`, `freeView`). The e2e test sets Side by side for its older checks.
- No double-tap zoom on iPhone (the user's wish, 2026-12-21): `touch-action: manipulation` on `html`. Pinch zoom stays; do not set
  `user-scalable=no` or `maximum-scale` in the viewport.
- The group tabs sit beside the title from 80rem (was 74rem): with the Timer link they no longer fit in one row below that. Tighter spacing there (later the same day, the user saw "Others" wrap at 1313px): the e2e test asks for 40px to spare.

## Decisions made by the user (2026-12-18)
- The name is CubeCoach. It covers all twisty puzzles, not only cubes.
- Simulator for every puzzle, with a second view from behind. Solve gives a computer solution where the library
  finds one (since 2026-12-26 no retracing: no Solve elsewhere, see above). The two views are labelled Front and Back.
- Turning by dragging: pressing a block shows named arrows, and a drag along one makes that turn. Since 2026-12-24 (the user's wish: mid-drag turns
  made wrong moves) a drag of 24px along an arrow only highlights it, and the turn is made on release; dragging back, or between arrows, makes none. A drag beside the puzzle turns
  the view. Where turns point almost the same way there is one arrow, for the turn closest to the block; where turns are equally close (the four corners around a Skewb centre, 2026-12-26: the user found too few arrows) the one closest to the point pressed, so pressing towards a corner chooses its turns (`arrowsFor`'s `at`). Of the flat puzzles
  only Loopover can be dragged.
- No "Turn it" section: the user finds the letters unnecessary. Only Clock, which cannot be dragged, keeps plain turn
  buttons with Reverse and no explanation. The arrows keep their names. So the others have no wide or whole-puzzle turns.
- Square-1 is a cube in space, made here from the user's photos, not the library's flat drawing. A drag always goes on to the next
  place where `/` is possible (the user's wish; first it was one step of 30 degrees). The middle layer can be dragged too: `E`, 30 degrees each, the way
  the bottom turns. The cut goes along with it. Either half flips (the user's wish, 2026-12-24):
  `/` the right half, `_LSLASH_` (shown as a backslash) the left, which is "(6, 6) / (-6, -6)" with the left middle half flipped; each is dragged on its
  own half. `stepList` puts `_LSLASH_` last, so old links keep their order.
- Redi Cube is a cube in space too, made here from the user's photos: square corners, and edges that meet in the middle of each side.
- Void Cube: a 3x3 without centres, asked for by the user. A turn of a middle layer can leave a position that no 3x3 solver can solve, so the solution then starts with `M`.
- The group Shape shifters (`shifters`), the user's wish: cubes when solved, but not after every turn: Square-1, both Mirror Cubes, Gear Cube, the Egg Skewb (an egg when solved) and the Mastermorphix (a tetrahedron). All in Square cubes keep their shape. Rectangular cubes that
  change theirs stay with the rectangular ones.
- Mirror Cubes, 3x3 (asked for with photos) and 4x4 (`mirror-4x4`; same outer layers, an assumption): plain cubes inside, all silver, its pieces of unlike sizes. The thicknesses (`THICK` in `src/sim/mirror.ts`) are read from the photo:
  no measurements were found. The grey of a side depends on the way it faces, also in mid-turn, or the shape could not be seen.
- Arrow Cubes (the user's wish with a photo, 2026-12-23), in Square cubes: **Arrow Cube** and **4x4 Arrow Cube** (`arrow-cube`, `arrow-4x4`; the user's names),
  a plain cube with an arrow on every sticker, so the twist of every centre can be seen and counts (`looksLike` in `solve.ts` keeps it for these only).
  On the solved cube the arrows point up on the four sides, to the back on top, to the front on the bottom, as on the photo (the user's choice).
  The library's pieces and turns, with the centres given four twists each, worked out from its stickers (`src/sim/arrows.ts`); real scrambles.
  Solve (the user's choice): on the 3x3 the library's solver for the pieces, then steps that undo the centres' twist: four stored algorithms
  (`FIXES`, found by a search over commutators here), held each of the 24 ways; every one of the 2048 twists is undone in 40 steps or fewer
  (about 27). The 4x4 has no Solve.
- Crazy 3x3 and Crazy 4x4 (`crazy-3x3`, `crazy-4x4`; the user's names, with photos, 2026-12-24), in Square cubes: a circle on every face (radius 1.3
  and 1.65 blocks, read from the photos). As on jaapsch.net/puzzles/crazy444.htm, a part inside a circle moves as if one layer deeper: a turn of a side
  leaves its own circle (the user's choice for the 4x4), its edge parts follow the hidden centres (3x3) or an inner slice (4x4), its corner parts the edges
  behind them (`src/sim/crazy.ts`; places and turns through `arrange` in `box.ts`). Random turns, no Solve.
  Both turn freely: the 3x3 has its sides and the middle slices M, E and S (M is x' R L', as on a 3x3), the 4x4 its sides and inner slices. A bundled
  white-red-blue corner on the 3x3, which limited its turns, was dropped at the user's wish (2026-12-24): do not add it back unasked.
- Egg Skewb (`egg-skewb`, the user's wish with photos of Meffert's Challenge eggs, 2026-12-24), in Shape shifters (the user's choice: it changes
  shape when scrambled): the library's Skewb pieces, turns, real scrambles and fast solver; only the form is made here (`src/sim/egg.ts`). An egg,
  upright, one colour (gold, the user's wish 2026-12-24; shining as the Mirror Cubes do, `GOLD` in `box-view.ts`), cut by the Skewb's four planes through the middle; each piece carries its own part of
  the shell, so a corner turn leaves it no longer an egg. The shape (`EGG`) is a real egg's, small end up and broad end down (the user's wish, 2026-12-24: an ellipsoid
  looked too even): width 0.75 of the height, tapering upwards; chosen by eye, as no measurements were found. Each piece's rotation is followed from home through the library's turns, so the twist of the centres shows.
  So it has a definition of its own, `egg_skewb`, by which `looksLike` counts the centres' twist, and it is solved only upright (turned about its
  upright axis). Solve (a bug the user found): the library's Skewb solver for the pieces, which leaves centres turned by half turns, then a stored fix
  (`centreFixes`: 32 ways, from five centre-only algorithms in `CENTRE_TURNS`).
  It carries a "Skewb variation" tag (`variantOf` in `puzzles.ts`, the user's choice): a chip under its name on its tile and in the strip, and beside the title on its page, a link there to the Skewb.
- Mastermorphix (`mastermorphix-3x3`, the user's wish with photos, 2026-12-24), in Shape shifters, tagged "Arrow Cube variation" (the user's choice): a 3x3
  cut as a tetrahedron with bulging faces, its corners at four corners of the cube. The Arrow Cube's pieces, turns, real scrambles and Solve (the
  library's 3x3 solver, then the centres' fix), as a centre's twist shows in its shape; only the form is made here (`src/sim/morphix.ts`). Each face is
  part of a ball through its three corners (`BULGE`: its middle half as far out as a corner, read from the photo; no measurements were found). A cut through
  a piece shows the colour of the face above it, darker. The library's flat-faced one, in Pyramids, keeps its id `mastermorphix` (its times) and is named
  **Flatmorphix** (the user asked for both, each a single word).
- Gear Cube, asked for by the user, with its real mechanism: a side makes half turns only, the opposite side stays, the middle layer follows by a quarter, and its four edges
  roll as gears and end 60 degrees further (jaapsch.net/puzzles/gearcube.htm; the 60 from a search result, checked by its 41472 positions). 20 teeth around a side to 6 on an edge is an
  assumption: no source was found. Solve looks through all positions, so it finds the shortest way.
- 3x3x9 Cube (`cubic-3x3x9`), asked for by the user with photos: nine thin layers, as high as wide, so always a cube. Not a box of `box.ts`, where blocks are cubes. Each place of a 3x3x3
  holds three slabs. A whole third always makes quarter turns (capitals); one thin layer (small letters) only while all nine stacks of its third stand along its axis.
  That is read from the user's photo of a scrambled one: no source was found. A scramble first mixes the thin layers, with half turns of the sides, then the thirds: plain random turns
  lock the thin layers almost at once. No Solve.
- No notes: the user had them removed, as nothing could be saved in them. Do not add them back unasked.
- Offered but not chosen: teaching a human method in stages, highlighting moved pieces, piece types, exploded view.
- Rectangular cubes: one program makes every a x b x c box, at most 7 each way (the user's limit: no 3x4x9). 11 are listed, and a size picker, which starts at 3x4x5,
  opens any of the 77. The user had 1x1x3, 1x2x2, 1x2x3, 3x3x5 and 5x5x6 taken off the list: do not add them back. A box
  does not keep its shape, which the user calls the important and fun part: a layer stops after a quarter turn if its sides are both odd or both
  even (3x5 in a 3x4x5), otherwise only after a half turn. The user checked this on a real 3x4x5.
- Which layers can turn depends on the position (`groupsNow`). Inside, a 3x4x5 is a 3x3x4, the core; the layers beyond it are caps, fixed to the block
  behind them (jaapsch.net/puzzles/cube345.htm). A cap layer turns on its own only when it is full, otherwise together with the next layer: `Uw2`, not
  `U2`. Blocks that stick out in front go along with the front layer. The user confirmed this on the 3x4x5: 9, 6 or 3 blocks on top
  do not turn alone. For the other sizes it is an extension of the same construction; real ones may differ.
- "Can change shape" is a checkbox under the simulator, on by default, shown only for the 47 sizes it matters to (`changesShape`). Off, layers that
  are not square make half turns only. That mode is a puzzle type of its own (`3x4x5-box`), so its times are kept apart; the main page shows the
  default mode's. A gold highlight of these cubes was removed: the user found it too outstanding.
- The group `other` is called Square cubes and comes before the rectangular ones. Its id stays, as addresses use it. TriQuad and Melinda's 2x2x2x2 were removed at the user's wish: do not add them back unasked.
- Every simulator can fill the screen (`src/ui/fullscreen.ts`), with a few small buttons (see 2026-12-21); where the browser has no full screen for pages, it fills the window.
- Phones (up to 40rem wide), the user's wish: small names and tight pictures, and the groups as a column on the left, always there on the main page, behind a menu button on a cube's page.
- Under the pointer a puzzle's picture is a scrambled one, also in the strip below a cube (`src/ui/pictures.ts`), the user's wish. Loaded when the pointer comes to its list; not on devices without hover. Square-1 and Gear Cube get a longer one there (the user's wish, 2026-12-23): a challenge of 50 turns (`LONG` in `make-pictures.mjs`), as their usual scramble left them almost unmixed.
- The group tabs are small plain text, all in sight: beside the title from 80rem, below it on narrower windows, in two rows up to 61rem. The user found boxes that ran off the edge too crowded.
- Turns are shown at 4x the library's speed at first. A speed choice was removed once, then asked for again (2026-12-26): see Solve above.
- 82 puzzles in 9 groups. Real scrambles where cubing.js makes them, otherwise random turns, labelled so. It can draw 18
  more, which the user had removed: 8x8 and larger cubes, Royal and Emperor Pyraminx and Tetraminx, Teraminx to Yottaminx.
  Do not add them back.
- No pages for the user's own puzzles and no export or import of times: the user found them not useful. So clearing the browser's
  data erases the times and the challenge progress. Times saved for such pages (`c:<name>`) stay stored, unseen. (Sharing one scramble by link, 2026-12-21, is the only export.)
- The simulator is centred on a wide page (`.cube`, the user's wish, 2026-12-23).
- Each cube page ends with small pictures of its group, and Previous and Next through all 82.
- Casual timer: +2 and DNF by hand; the 15-second inspection is a setting, off at first.
- English only (Chinese was built, then removed at the user's request).
- "Coach" in the title is gold, as in ShotCoach. The title and the group tabs stay in sight on every page.
- The collection is the main page. Each cube's page holds its simulator; the timer was beside it until 2026-12-21 and now has its own page.
  The main page shows the best time per cube.

## Constraints
- Never invent the user's cubes, facts about them, or the user's opinions. Mark sample entries clearly as samples.
- Published content is public: strip location data from photos, and ask before including prices or personal details.
- hobbyplate is for the user's own use for now: do not promote it. Deploy or change the hub only when the user asks.
- hobbyplate proxies `/<app>/*` to the app's own Vercel project. With Vite, use `base: './'`, and the hub needs a
  redirect from `/cubecoach` to `/cubecoach/`. See `../hobbyplate/CLAUDE.md`.
- Node is 20.11 on this Mac, so the sibling apps pin Vite 6 and Vitest 3. Check `node -v` first.

## Commands
- Deploy: `vercel --prod --scope mo-hi-puppyhood` from this folder. The hub proxies to `cubecoach-ten.vercel.app`.
  Vercel runs the tests too. `engines` in `package.json` keeps it below Node 25, where jsdom's `localStorage` breaks.
- `npm run dev`; `npm test`; `npm run build` (type check, tests, then Vite, so a photo with metadata stops the build).
- `npm run e2e`: build, then drive it in headless Chrome under `/cubecoach/`, four browsers at once for the 82 pages (each also makes a
  challenge of two turns and copies its link).
  `SHOTS=<folder>` saves screenshots.
- `npm run pictures`: redraws the puzzle pictures from the simulator, solved and newly scrambled (`src/assets/scrambled/`, shown under the pointer) (`-- <id> <id>` for some). Run `npm run build` afterwards.

## Structure
Vite + TypeScript, no framework, hash routes. Shares no code with sibling apps.
- `src/puzzles.ts`: the one puzzle list, in page order. The solve history refers to its ids, so never rename one.
- `src/timer/`: `machine.ts` (pure state machine), `stats.ts`, `scramble.ts` (cubing.js; also `challengeScramble` and `fits`, which checks a shared scramble).
  `src/store.ts`: history, settings and challenge progress.
- `src/sim/`: `kpuzzle.ts` (pieces and moves), `box.ts` (the rectangular cubes: cells, some empty, and what their sides show), `turns.ts` (turns read from the puzzle, random turns), `session.ts`
  (steps and position), `solve.ts` (applies each solver answer and checks it before showing it), `solver.worker.ts` (the
  general search, in a worker that is stopped at the time limit), `drag.ts` (which turns move a sticker, and in which direction
  on the screen; worked out from the puzzle's geometry, not per puzzle), `square1.ts` (the form of Square-1 in space, and blocked slices, which cubing.js does not check),
  `redi.ts` and `void.ts` (the forms of Redi Cube and Void Cube, on what they share, `blocks.ts`), `mirror.ts` (the form of the Mirror Cubes, which changes), `arrows.ts` (the Arrow Cubes: centre twists, arrows, form, and the 3x3's centre fix), `gear.ts` (the whole Gear Cube: pieces, turns, form and search), `egg.ts` (the form of the Egg Skewb, and its centres' fix after the Skewb solver), `morphix.ts` (the form of the Mastermorphix), `crazy.ts` (the Crazy cubes: places, turns and form), `marks.ts` (following marked pieces), `slabs.ts` (the 3x3x9 Cube: the same, and its scramble).
- `src/ui/home.ts`: the main page. `src/ui/timer-page.ts`: the timer (`#/timer/<id>`), around `timer.ts`, which can show `scrambled.ts`
  (the locked scrambled puzzle; it makes its player with the simulator's `makePlayer`, so both draw every puzzle alike). `src/ui/cube.ts`: a cube's page
  (`#/collection/<id>?s=…`, and `shareLink`): `simulator.ts` (also challenge mode and Share link),
  `dragging.ts` (pointer events and arrows), `box-view.ts` (draws the rectangular cubes, Square-1, Redi Cube, Void Cube, Mirror Cube, Gear Cube, Egg Skewb, Mastermorphix and 3x3x9 Cube with three.js),
  and the strip of nearby puzzles. `src/ui/markers.ts`: the marked pieces drawn over the views. `src/ui/backup.ts`: only the warning about unreadable times.
- Keys: on the timer page space is the timer's, and it claims every key while it runs. The scrambled puzzle there takes no keys; dragging it only turns the view. On a cube page left and right arrows step the simulator.
- `src/text.ts` holds the interface text; `src/ui/` the pages.

## Adding a puzzle
- An entry in `src/puzzles.ts`, then `npm run pictures -- <id>`.
- Another rectangular size on the main page: add it to the `boxType(...)` entries, in order of size. `puzzleById` makes the others on request.
- Another kind that cubing.js cannot make (it only cuts regular solids): make a library entry as `src/sim/box.ts` does. `loaderOf` in
  `kpuzzle.ts` puts it in the library's `puzzles` table, where the player finds it. Corners run anticlockwise seen from outside.

## Traps
- A turn known only as a half turn (`R2` without `R`) needs `R2'` defined too: the library cannot reverse it.
- Boxes in `SEARCHABLE` (`puzzles.ts`) get a computer solution: each gave 200 of 200 random positions. The other sizes tried missed
  some (1x3x5 only the 59th, 2x3x3 the 118th), so they have no Solve. The library's search does not know that turns depend on the position, so
  boxes that can lose their shape have their own, `src/sim/box-search.ts`. Boxes that keep their shape have a list of
  their own (`SEARCHABLE_KEEPING`), measured the same way. 20 positions are too few to tell: measure 200, with nothing else running.
- The library's player can only recolour a fixed shape. For a box it gets nothing to show, and `box-view.ts` replaces `onPositionChange` of the 3D
  object in its scene. That may change with `cubing`.
- **Scrambles break easily in the build only.** cubing.js's worker must not load the page's entry chunk; see
  `vite.config.ts`. So load `cubing/*` with `await import()`, never at the top of a file the page starts with. After touching it, Vite or `cubing`, run `npm run e2e`, which checks all 82 puzzles.
- cubing.js has fast solvers for 3x3, 2x2, Pyraminx, Skewb and Megaminx (about 160 steps) only. Its general search
  (`solver: 'general'`) passed 20 of 20 random positions on 8 small puzzles. It failed on Redi Cube, and timed out on the
  others, so those have no Solve. It can run without end: always stop its worker.
- cubing.js lists scrambles for Loopover but refuses to make them, and then never answers. So it gets random turns.
- Dragging reads the player's two cameras through `experimentalCurrentVantages`, which may change with `cubing`. `orbit.ts` also sets them there,
  after the library's own coordinates change (it sets its cameras again then); `data-facing` on the view tells the tests where they look from. If that fails, the
  page shows turn buttons instead. A Megaminx centre only spins in place, so it has no arrows.
- Square-1 has the model id `square1-solid`: the library always draws `square1` flat. Its wedges have nine orientations, for which the
  library's sticker masks fail, so `square1.ts` brings its own. It also adds to the
  library's pieces and turns: `HOLD` (which way the cut points), `E`, and `y`, by which `isSolved` knows it however the cut points.
- Redi Cube has the model id `redi_cube-solid` for the same reason. Its shape is fixed, so only its colours follow the position.
- Clock and Loopover are drawn flat.
- On Radio Chop the library miscounts the unseen twist of the centres when the whole puzzle turns. Compare by look
  (`looksLike`), or the search for ways to hold it never ends.
- `cubing` asks for Node 22, but only runs in the browser here. Its install warning on Node 20 is expected.
- Do not change `backView` of a player that is running: it sometimes shows no new position afterwards. So `make-pictures.mjs` keeps both views, side by side (it sets that, as the thumbnail is the default), and takes the front half.
- Shared links name steps by their place in `stepList` (`code.ts`), built from the library's move names. Never reorder it, and a `cubing`
  upgrade that renames moves breaks old links: change the format character then, and keep decoding the old one.
- All hobbyplate apps share one `localStorage`: keep the `cubecoach:` prefix on every key.
