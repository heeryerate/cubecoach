# CLAUDE.md — cubecoach

CubeCoach: a site for Rubik's cubes and other twisty puzzles. It is a tool on hobbyplate.com at `/cubecoach/`.

**Status (2026-12-18): 60 puzzles, each with simulator, timer and notes; no notes written yet. Live at hobbyplate.com/cubecoach/.**

## First version
1. **Timer**: time solves and keep a history, per puzzle type.
2. **Collection**: a page for each puzzle (first planned for the user's own puzzles with photos; dropped, see below).
3. **Solving notes**: the user's thoughts on how to solve puzzles.

## Decisions made by the user (2026-12-18)
- The name is CubeCoach. It covers all twisty puzzles, not only cubes.
- Simulator for every puzzle, with a second view from behind. Solve gives a computer solution where the library
  finds one, otherwise it retraces the scramble and the user's moves, and says which. Offered but not chosen: teaching a
  human method in stages, highlighting moved pieces, piece types, exploded view.
- 60 puzzles in 7 groups. Real scrambles where cubing.js makes them, otherwise random turns, labelled so. It can draw 20
  more, which the user had removed: 6x6 and larger cubes, Royal and Emperor Pyraminx and Tetraminx, Teraminx to Yottaminx.
  Do not add them back. Times saved for 6x6 and 7x7 stay stored, unseen.
- No pages for the user's own puzzles and no export or import: the user found them not useful. So clearing the browser's
  data erases the times. Times saved for such pages (`c:<name>`) stay stored, unseen.
- Each cube page ends with small pictures of its group, and Previous and Next through all 60.
- Casual timer: +2 and DNF by hand; the 15-second inspection is a setting, off at first.
- English only (Chinese was built, then removed at the user's request).
- "Coach" in the title is gold, as in ShotCoach. The title and the group tabs stay in sight on every page.
- The collection is the main page. Each cube's page holds its simulator (left), timer and notes (right, or below on a
  phone). No separate timer or notes pages. The main page shows the best time and number of notes per cube.
- **Notes are files in the project** (Markdown), published with the site. No in-browser editor.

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
- `npm run e2e`: build, then drive it in headless Chrome under `/cubecoach/`, four browsers at once for the 60 pages.
  `SHOTS=<folder>` saves screenshots.
- `npm run pictures`: redraws the puzzle pictures from the simulator (`-- <id> <id>` for some). Run `npm run build` afterwards.

## Structure
Vite + TypeScript, no framework, hash routes. Shares no code with sibling apps.
- `src/puzzles.ts`: the one puzzle list, in page order. Solve history and notes refer to its ids, so never rename one.
- `src/timer/`: `machine.ts` (pure state machine), `stats.ts`, `scramble.ts` (cubing.js). `src/store.ts`: history.
- `src/sim/`: `kpuzzle.ts` (pieces and moves), `turns.ts` (turn buttons read from the puzzle, random turns), `session.ts`
  (steps and position), `solve.ts` (applies each solver answer and checks it before showing it), `solver.worker.ts` (the
  general search, in a worker that is stopped at the time limit), `square1.ts` (blocked slices, which cubing.js does not check).
- `src/ui/home.ts`: the main page. `src/ui/cube.ts`: a cube's page (`#/collection/<id>`): `simulator.ts`, `timer.ts`, notes
  and the strip of nearby puzzles. `src/ui/backup.ts`: only the warning about unreadable times.
- Keys on a cube page: space is the timer's, left and right arrows the simulator's. The timer listens first and claims
  every key while it runs.
- `src/content.ts` reads `content/`; `src/text.ts` holds the interface text; `src/ui/` the pages.

## Adding content
- Note: `content/notes/<name>/` with `entry.json` (`puzzle`: a puzzle id, `sample`; both optional) and `note.md`,
  beginning with `# Title`. Pictures: `![...](photos/01.webp)`, without metadata (a test checks).
- A note without `puzzle` is listed on the main page.
- Puzzle: an entry in `src/puzzles.ts`, then `npm run pictures -- <id>`.

## Traps
- **Scrambles break easily in the build only.** cubing.js's worker must not load the page's entry chunk; see
  `vite.config.ts`. After touching it, Vite or `cubing`, run `npm run e2e`, which checks all 60 puzzles.
- cubing.js has fast solvers for 3x3, 2x2, Pyraminx, Skewb and Megaminx (about 160 steps) only. Its general search
  (`solver: 'general'`) passed 20 of 20 random positions on 8 small puzzles. It failed on Redi Cube, and timed out on the
  others, so those retrace. It can run without end: always stop its worker.
- cubing.js lists scrambles for Loopover but refuses to make them, and then never answers. So it gets random turns.
- Square-1, Redi Cube, Clock, Loopover, TriQuad and Melinda's are drawn flat.
- On Radio Chop the library miscounts the unseen twist of the centres when the whole puzzle turns. Compare by look
  (`looksLike`), or the search for ways to hold it never ends.
- `cubing` asks for Node 22, but only runs in the browser here. Its install warning on Node 20 is expected.
- All hobbyplate apps share one `localStorage`: keep the `cubecoach:` prefix on every key.
