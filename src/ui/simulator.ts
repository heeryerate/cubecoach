import type { KPattern, KPuzzle, KTransformation } from 'cubing/kpuzzle';
import type { TwistyPlayer } from 'cubing/twisty';
import { t } from '../text';
import type { PuzzleType, Turns } from '../puzzles';
import { loopoverArrows, LOOPOVER, solidOf, type Arrow, type Point, type Solid } from '../sim/drag';
import { boxKind, boxModel, boxSolid, canTurn } from '../sim/box';
import { geometryFor, kpuzzleFor } from '../sim/kpuzzle';
import { gearKind, gearSolid } from '../sim/gear';
import { crazyKind, crazySolid } from '../sim/crazy';
import { eggSlot, eggSolid, solveEgg } from '../sim/egg';
import { morphixSlot, morphixSolid } from '../sim/morphix';
import { libraryKind, pieceKind, type Kind } from '../sim/marks';
import { mirrorSlot, mirrorSolid } from '../sim/mirror';
import { arrowSlot, arrowSolid, solveArrows } from '../sim/arrows';
import { rediSolid } from '../sim/redi';
import { applied, backToMark, fresh, goTo, invert, markOf, sameMark, steps, turn, withSolution, type Mark, type Session } from '../sim/session';
import { decodeSteps, dropReverses, encodeSteps, pathBetween, stepList } from '../sim/code';
import { isSolved, solve, type Solver } from '../sim/solve';
import { canTurnSlab, slabKind, slabSolid } from '../sim/slabs';
import { canSlice, isFlip, square1Kind, square1Solid, stepLabel } from '../sim/square1';
import { solveVoid, voidSolid } from '../sim/void';
import { halfTurns, turnsOf } from '../sim/turns';
import { CHALLENGE_TURNS, DONE_AFTER, SPEEDS, type Progress, type Speed, type Store } from '../store';
import { challengeScramble, fits, scrambler } from '../timer/scramble';
import { loadSearch } from '../timer/search';
import { arrowDrawing, boxDrawing, crazyDrawing, morphixDrawing, drawOwn, eggDrawing, gearDrawing, mirrorDrawing, rediDrawing, slabDrawing, square1Drawing, voidDrawing, type Drawing } from './box-view';
import { backViews } from './backview';
import { facetUnder, gridHold, solidHold, turnByDragging, viewsOf } from './dragging';
import { markers, squareAt, type Markers } from './markers';
import { h } from './dom';
import { fullScreenButton } from './fullscreen';
import { freeView } from './orbit';

/** A solved challenge stays in sight this long, ms, before the next scramble comes. */
const NEXT_AFTER = 1500;

/** Small line drawings, 16 by 16, for the buttons that full screen and phones show as icons only. */
const ICONS = {
  play: 'M5 2.8v10.4L13 8z',
  playBack: 'M11 2.8v10.4L3 8z',
  pause: 'M5.5 3v10M10.5 3v10',
  link: 'M6.8 9.2a3 3 0 0 0 4.2 0l2.1-2.1a3 3 0 0 0-4.2-4.2l-.9.9M9.2 6.8a3 3 0 0 0-4.2 0L2.9 8.9a3 3 0 0 0 4.2 4.2l.9-.9',
  bookmark: 'M4 2h8v12l-4-3.2L4 14z',
  shuffle: 'M1.5 4.5h2.2c3 0 4.6 7 7.6 7h2.7M1.5 11.5h2.2c1.2 0 2.1-1 2.8-2.3M9.5 6.8c.7-1.3 1.6-2.3 2.8-2.3h1.7M12.2 2.5l2 2-2 2M12.2 9.5l2 2-2 2',
  prev: 'M5 3 2 6l3 3M2 6h7.5a3.5 3.5 0 0 1 0 7H6',
  next: 'M11 3l3 3-3 3M14 6H6.5a3.5 3.5 0 0 0 0 7H10',
  reset: 'M13.5 8A5.5 5.5 0 1 1 11.9 4.1M12.5 1v3.5H9',
  view: 'M8 1.5v3M8 11.5v3M1.5 8h3M11.5 8h3M8 5.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5',
  solve: 'M2.5 8.5l3.5 3.5 7.5-8',
} as const;
/** Gives a button an icon, which full screen and phones show in place of its words. Its name stays for hover and screen readers. */
function withIcon<B extends HTMLElement>(button: B, icon: keyof typeof ICONS, kind = 'with-icon'): B {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  svg.setAttribute('viewBox', '0 0 16 16');
  svg.setAttribute('aria-hidden', 'true');
  svg.classList.add('icon');
  path.setAttribute('d', ICONS[icon]);
  svg.append(path);
  const name = button.textContent ?? '';
  button.replaceChildren(svg, h('span', { class: 'label' }, name));
  button.classList.add(kind);
  return label(button, name);
}
/** Names a button that has an icon, and changes the icon too if one is given. */
function label<B extends HTMLElement>(button: B, name: string, icon?: keyof typeof ICONS): B {
  const span = button.querySelector('.label');
  if (span) span.textContent = name; else button.textContent = name;
  if (icon) button.querySelector('.icon path')?.setAttribute('d', ICONS[icon]);
  button.setAttribute('aria-label', name);
  button.title = name;
  return button;
}

/** Buttons of one kind, under a small name. */
function group(name: string, ...items: (HTMLElement | false | undefined)[]): HTMLElement {
  return h('div', { class: 'group', role: 'group', 'aria-label': name },
    h('span', { class: 'group-name', 'aria-hidden': 'true' }, name), h('div', { class: 'group-buttons' }, ...items));
}

/** Puzzles of one kind that are drawn here, not by the library. */
const OWN: Record<string, { drawing: Drawing; solid(pattern: KPattern): Solid }> = {
  square1: { drawing: square1Drawing, solid: square1Solid }, 'redi-cube': { drawing: rediDrawing, solid: rediSolid },
  'void-cube': { drawing: voidDrawing, solid: voidSolid }, 'gear-cube': { drawing: gearDrawing, solid: gearSolid },
  'mirror-cube': { drawing: mirrorDrawing(.018), solid: mirrorSolid }, 'mirror-4x4': { drawing: mirrorDrawing(.014), solid: mirrorSolid },
  'cubic-3x3x9': { drawing: slabDrawing, solid: slabSolid }, 'egg-skewb': { drawing: eggDrawing, solid: eggSolid },
  'mastermorphix-3x3': { drawing: morphixDrawing, solid: morphixSolid },
  'crazy-3x3': { drawing: crazyDrawing, solid: crazySolid }, 'crazy-4x4': { drawing: crazyDrawing, solid: crazySolid },
  'arrow-cube': { drawing: arrowDrawing(.018), solid: arrowSolid }, 'arrow-4x4': { drawing: arrowDrawing(.014), solid: arrowSolid },
};

/** Every piece with a side outside can be marked (the user's wish), on every puzzle but Clock, whose pins and dials are not pieces. */
export const markable = (puzzle: PuzzleType): boolean => puzzle.id !== 'clock';
/** How the facets of a puzzle name its pieces' places, where that is not the library's way. */
function kindOf(puzzle: PuzzleType): Kind {
  if (puzzle.box) return boxKind(boxModel(puzzle.box, puzzle.keepsShape));
  const own: Record<string, () => Kind> = {
    'mirror-cube': () => pieceKind(mirrorSlot), 'mirror-4x4': () => pieceKind(mirrorSlot), 'arrow-cube': () => pieceKind(arrowSlot),
    'arrow-4x4': () => pieceKind(arrowSlot), 'egg-skewb': () => pieceKind(eggSlot), 'mastermorphix-3x3': () => pieceKind(morphixSlot), square1: () => square1Kind, 'gear-cube': () => gearKind,
    'crazy-3x3': () => crazyKind(3), 'crazy-4x4': () => crazyKind(4), 'cubic-3x3x9': () => slabKind,
  };
  return own[puzzle.id]?.() ?? libraryKind;
}

async function solverFor(puzzle: PuzzleType, session: Session): Promise<Solver | undefined> {
  if (puzzle.solver === 'general') {
    const { box, keepsShape } = puzzle;
    return { find: (_, stop) => search(puzzle.id, applied(session).join(' '), stop), possible: box && ((pattern, step) => canTurn(boxModel(box, keepsShape), pattern, step)) };
  }
  if (!puzzle.solver) return undefined;
  const s = await loadSearch();
  const find = { 333: s.experimentalSolve3x3x3IgnoringCenters, 'mirror-cube': s.experimentalSolve3x3x3IgnoringCenters, 222: s.experimentalSolve2x2x2, pyraminx: s.solvePyraminx,
    skewb: s.solveSkewb, 'egg-skewb': (p: KPattern) => solveEgg(p, s.solveSkewb), megaminx: s.solveMegaminx,
    'void-cube': (p: KPattern) => solveVoid(p, s.experimentalSolve3x3x3IgnoringCenters),
    'arrow-cube': (p: KPattern) => solveArrows(p, s.experimentalSolve3x3x3IgnoringCenters),
    'mastermorphix-3x3': (p: KPattern) => solveArrows(p, s.experimentalSolve3x3x3IgnoringCenters) }[puzzle.id];
  return find && { find, centresHome: true };
}

/** The general search, in a worker that ends with it. */
function search(id: string, alg: string, stop: AbortSignal): Promise<string> {
  return new Promise<string>((ok, fail) => {
    const worker = new Worker(new URL('../sim/solver.worker.ts', import.meta.url), { type: 'module', name: 'solver' });
    const end = (f: () => void) => { worker.terminate(); f(); };
    worker.onmessage = ({ data }) => end(() => (data.found === undefined ? fail(new Error(data.error)) : ok(data.found)));
    worker.onerror = () => end(() => fail(new Error('the solver did not start')));
    stop.addEventListener('abort', () => end(() => fail(new Error('stopped'))));
    worker.postMessage({ id, alg });
  });
}

/**
 * The library's player for this puzzle, put in `view`, with the puzzles drawn here drawn, and its two views named; and the puzzle's
 * pieces and moves. Undefined if the page was left meanwhile.
 */
export async function makePlayer(puzzle: PuzzleType, view: HTMLElement, signal: AbortSignal): Promise<[TwistyPlayer, KPuzzle] | undefined> {
  // Large, and only needed here. The puzzles made here must be in the library's table before the player asks for them.
  const [{ TwistyPlayer }, kpuzzle] = await Promise.all([import('cubing/twisty'), kpuzzleFor(puzzle)]);
  if (signal.aborted) return undefined;
  const player = new TwistyPlayer({
    ...(puzzle.model ? { puzzle: puzzle.model as any } : { experimentalPuzzleDescription: puzzle.shape as any }), controlPanel: 'none', tempoScale: 4, background: 'none', hintFacelets: 'none', viewerLink: 'none',
    backView: puzzle.flat ? 'none' : 'side-by-side', visualization: puzzle.flat ? '2D' : 'PG3D',
    ...(puzzle.longitude === undefined ? {} : { cameraLongitude: puzzle.longitude }),
    cameraLatitudeLimit: 90, // the library stops at 35, which hides the top and bottom
  });
  view.replaceChildren(player);
  if (!puzzle.flat) view.append(h('span', { class: 'side-name' }, t('simFront')), h('span', { class: 'side-name back' }, t('simBack')));
  const drawing = puzzle.box ? boxDrawing(puzzle.box, !!puzzle.keepsShape) : OWN[puzzle.id]?.drawing;
  if (drawing) {
    drawOwn(player, drawing, signal).catch((e) => {
      console.error(e);
      if (!signal.aborted) view.replaceChildren(h('p', {}, t('simFailed')));
    });
  }
  return [player, kpuzzle];
}

/** Puts text on the clipboard. The clipboard API needs a secure page; elsewhere (the http test server) the old copy command still works. */
async function copyText(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* missing or refused */ }
  const area = h('textarea', { readonly: true, style: 'position: fixed; top: 0; left: 0; opacity: 0; pointer-events: none' }) as HTMLTextAreaElement;
  area.value = text;
  document.body.append(area);
  area.select();
  area.setSelectionRange(0, text.length); // iOS
  let done = false;
  try { done = document.execCommand('copy'); } catch { done = false; }
  area.remove();
  return done;
}

export interface Simulator { el: HTMLElement }
/**
 * A scramble from a shared link, as a code (`code.ts`) or, in older links, as text. `turns`: a challenge of that many turns.
 * `path`: the code of the steps from that state on to the one shared, so the link holds two states.
 */
export interface Shared { code?: string; scramble?: string; turns?: number; path?: string }

export interface SimulatorOptions {
  /** Asked for one more control when the others appear. */
  extra?: () => HTMLElement;
  /** Keeps the challenge progress. Without it there is no challenge mode. */
  store?: Store;
  /** Where to start. */
  shared?: Shared;
  /** The address that opens this puzzle with a scramble, given as a code. Without it there is nothing to share. */
  link?: (code: string, turns?: number, path?: string) => string;
}

/** A puzzle to turn, step through and solve, and a challenge. `signal` ends it when the user leaves the page. */
export function simulator(puzzle: PuzzleType, signal: AbortSignal, { extra, store, shared, link }: SimulatorOptions = {}): Simulator {
  const view = h('div', { class: 'view' + (puzzle.flat ? ' flat' : '') });
  const root = h('section', { class: 'simulator', 'aria-label': t('simulator') }, view);
  root.append(fullScreenButton(root, signal));
  const load = () => {
    view.replaceChildren(h('p', {}, t('simLoading')));
    start().catch((e) => {
      console.error(e);
      if (!signal.aborted) view.replaceChildren(h('div', {}, h('p', {}, t('simFailed')), h('button', { type: 'button', onclick: load }, t('retry'))));
    });
  };
  load();
  return { el: root };

  async function start(): Promise<void> {
    const made = await makePlayer(puzzle, view, signal);
    if (!made || signal.aborted) return;
    const [player, kpuzzle] = made;

    const turns: Turns = turnsOf(puzzle, kpuzzle), half = halfTurns(turns, kpuzzle);
    /** The steps a shared link names by number (`code.ts`). */
    const stepsHere = (() => {
      let list: string[] | undefined;
      const { moves, derivedMoves } = kpuzzle.definition;
      return () => list ??= stepList(turns.main, [...Object.values(turns).flat(), ...Object.keys(moves), ...Object.keys(derivedMoves ?? {})], puzzle.id);
    })();
    let s: Session = fresh([], half);
    let busy = false, playing = false, reverse = false;
    /** Which way it plays, and whether what plays is the computer's solution (then Solve reads Pause). */
    let playWay: 1 | -1 = 1, solving = false;
    let job = 0; // a newer action makes an older answer or animation end irrelevant
    /** Where the scramble came from, for its label. */
    let origin: 'official' | 'random' | 'shared' = 'random';
    /** A challenge: the number of turns, its scramble once made, and whether that was counted, or solved with Solve and so does not count. */
    let challenge: { turns: number; of?: string[]; counted: boolean; helped: boolean } | undefined;
    let progress: Progress = {};

    // ---- the picture: the state before the step, plus that one step to animate
    let onEnd: (() => void) | undefined, moving = false;
    const heard = ({ playing: now }: { playing: boolean }) => {
      if (now) { moving = true; return; }
      if (!moving) return;
      moving = false;
      const f = onEnd; onEnd = undefined; f?.();
    };
    player.experimentalModel.playingInfo.addFreshListener(heard);
    function picture(before: string[], step?: string, then?: () => void): void {
      onEnd = undefined;
      player.pause();
      player.experimentalSetupAlg = before.join(' ');
      player.alg = step ?? '';
      player.timestamp = 'start';
      if (!step) return;
      onEnd = then;
      player.play();
    }

    function stop(): void { playing = false; solving = false; job++; }
    function forward(then?: () => void): void {
      if (s.pos >= s.moves.length) return;
      const before = applied(s), step = s.moves[s.pos]!;
      s = goTo(s, s.pos + 1);
      picture(before, step, then);
    }
    function back(then?: () => void): void {
      if (s.pos === 0) return;
      const before = applied(s), step = s.moves[s.pos - 1]!;
      s = goTo(s, s.pos - 1);
      picture(before, invert(step, half), then);
    }
    function jump(pos: number): void { s = goTo(s, pos); picture(applied(s)); }
    /** Plays from here to the end (`way` 1) or the start (-1), a step at a time, until something else is done. */
    function playOn(way: 1 | -1 = 1): void {
      const mine = job;
      playing = true; playWay = way;
      const next = () => {
        if (mine !== job || signal.aborted) return;
        if (way > 0 ? s.pos >= s.moves.length : s.pos === 0) { playing = false; solving = false; draw(); return; }
        if (way > 0) forward(next); else back(next);
        draw();
      };
      next();
    }

    const act = (f: () => void) => () => { stop(); busy = false; say(''); f(); draw(); };
    /** `drawn`: the same turn in the direction it should be seen to go, for half turns. */
    function doTurn(step: string, drawn = step): void {
      if (puzzle.id === 'square1' && isFlip(step) && !canSlice(kpuzzle.defaultPattern().applyAlg(applied(s).join(' ')))) { say(t('simBlocked')); return; }
      if (puzzle.id === 'cubic-3x3x9' && !canTurnSlab(kpuzzle.defaultPattern().applyAlg(applied(s).join(' ')), step)) { say(t('simLocked')); return; } // only by a button
      const before = applied(s);
      s = turn(s, step);
      picture(before, drawn);
    }
    async function doScramble(): Promise<void> {
      const mine = job;
      busy = true; say(t('simScrambling')); draw();
      try {
        const text = await scrambler.next(puzzle);
        if (mine !== job || signal.aborted) return;
        s = fresh(steps(text), half); say(''); picture(applied(s));
        origin = puzzle.event ? 'official' : 'random';
        forgetStates(); clearMarks();
      } catch (e) {
        console.error('No scramble:', e); // so the cause can be seen
        if (mine !== job) return;
        say(t('simNoScramble'));
      }
      busy = false; draw();
    }
    /** Solve, then play the solution at once. */
    async function doSolve(): Promise<void> {
      const mine = job, asked = s;
      busy = true; say(t('simSolving')); draw();
      const solver = await solverFor(puzzle, asked).catch(() => undefined);
      const found = await solve(kpuzzle, asked, solver);
      if (mine !== job || signal.aborted) return;
      busy = false;
      if (!found) say(t('simNoSolution'));
      else if (found.steps.length === 0) say(t('simSolved'));
      else {
        s = withSolution(asked, found.steps); say('');
        if (challenge) challenge.helped = true;
        playOn(); solving = true;
      }
      draw();
    }

    // ---- challenge: exactly so many random turns, solved by hand
    function readProgress(): void {
      try { progress = store?.progress(puzzle.id) ?? {}; } catch { progress = {}; }
    }
    /** The fewest turns not yet done. */
    const nextTurns = (): number => {
      readProgress();
      return CHALLENGE_TURNS.find((n) => (progress[n] ?? 0) < DONE_AFTER) ?? CHALLENGE_TURNS.at(-1)!;
    };
    async function doChallenge(turns: number): Promise<void> {
      const mine = job;
      challenge = { turns, counted: false, helped: false };
      busy = true; say(t('simScrambling')); draw();
      try {
        const text = await challengeScramble(puzzle, turns);
        if (mine !== job || signal.aborted) return;
        s = fresh(steps(text), half); say(''); picture(applied(s));
        origin = 'random';
        challenge.of = s.scramble;
        forgetStates(); clearMarks();
      } catch (e) {
        console.error('No scramble:', e); // so the cause can be seen
        if (mine !== job) return;
        say(t('simNoScramble'));
      }
      busy = false; draw();
    }
    /** Counts a challenge once, when the user's own turns solve it. */
    function checkSolved(): void {
      if (!challenge || challenge.counted || challenge.of !== s.scramble || s.pos === 0) return; // Reset and steps keep the scramble's list
      if (!isSolved(kpuzzle.defaultPattern().applyAlg(applied(s).join(' ')))) return;
      challenge.counted = true;
      if (challenge.helped) { say(t('challengeHelped')); return; }
      let count: number;
      try { count = store!.addChallengeSolve(puzzle.id, challenge.turns); } catch { say(t('simSaveFailed')); return; }
      readProgress();
      // Then on by itself: the same number of turns until it is done, then the next level.
      const at = CHALLENGE_TURNS.indexOf(challenge.turns), done = count >= DONE_AFTER;
      const next = done ? CHALLENGE_TURNS[Math.min(at + 1, CHALLENGE_TURNS.length - 1)] : challenge.turns;
      say(`${t(done ? 'challengeFinished' : 'challengeSolved', { n: challenge.turns, k: count, of: DONE_AFTER })} ${t(next === challenge.turns ? 'challengeAgain' : 'challengeNext', { n: next })}`);
      message.classList.add('win');
      const mine = job, ours = challenge;
      setTimeout(() => { if (mine === job && challenge === ours && !signal.aborted) { stop(); void doChallenge(next); } }, NEXT_AFTER);
    }

    // ---- controls
    const button = (label: string, f: () => void, props: Record<string, string> = {}) =>
      h('button', { type: 'button', onclick: act(f), ...props }, label);
    const message = h('p', { class: 'message', role: 'status' });
    /** The bookmark last removed, while the message offers to bring it back. */
    let removed: { i: number; m: Mark & { name?: string } } | undefined;
    const say = (text: string) => { removed = undefined; message.textContent = text; message.classList.remove('win'); };
    const shown = (step: string) => (reverse ? invert(step, half) : step);

    const turnButtons: [HTMLButtonElement, string][] = [];
    /** Buttons for every turn, where the puzzle cannot be dragged. */
    function addButtons(): void {
      const box = h('input', { type: 'checkbox', id: 'reverse', onchange: () => { reverse = box.checked; draw(); } });
      for (const step of Object.values(turns).flat()) turnButtons.push([button(step, () => doTurn(shown(step)), { 'data-turn': step }), step]);
      root.append(h('div', { class: 'turns' }, ...turnButtons.map(([b]) => b), h('label', { class: 'check' }, box, t('reverse'))));
    }

    const prev = withIcon(button(t('simPrev'), () => back(), { id: 'prev' }), 'prev'), next = withIcon(button(t('simNext'), () => forward(), { id: 'next' }), 'next');
    // Play backward and forward from any step (the user's wish, 2026-12-26: in place of retracing). Each is Pause while it plays its way.
    const playButton = (way: 1 | -1) => withIcon(h('button', { type: 'button', id: way > 0 ? 'play' : 'play-back', onclick: () => {
      const was = playing && playWay === way && !solving;
      stop(); busy = false; say('');
      if (!was) playOn(way);
      draw();
    } }, t(way > 0 ? 'simPlayForward' : 'simPlayBack')), way > 0 ? 'play' : 'playBack');
    const playBack = playButton(-1), playForward = playButton(1);
    for (const b of [playBack, playForward]) b.classList.add('icon-only'); // ◀ ▶ everywhere, named on hover
    // How fast turns are shown, kept on the device: small, with the switches on the picture, so a phone keeps its two rows of buttons.
    const speedBox = h('select', { id: 'speed', 'aria-label': t('speed'), title: t('speed'), onchange: () => {
      const speed = Number(speedBox.value) as Speed;
      player.tempoScale = speed;
      store?.saveSettings({ speed });
    } }, ...SPEEDS.map((n) => h('option', { value: String(n) }, `${n}×`))) as HTMLSelectElement;
    speedBox.value = String(store?.settings().speed ?? 4);
    player.tempoScale = Number(speedBox.value);
    const count = h('span', { class: 'count', id: 'count' }), countShort = h('span', { class: 'count-short', 'aria-hidden': 'true' });
    let solvedOf: Session | undefined, solvedThen = true;
    const solvedNow = () => {
      if (solvedOf !== s) { solvedOf = s; solvedThen = isSolved(kpuzzle.defaultPattern().applyAlg(applied(s).join(' '))); }
      return solvedThen;
    };
    /** Solve, only where the computer can solve it: Pause while its solution plays, greyed out when there is nothing to solve. */
    const solveMode = (): 'pause' | 'solve' | 'none' => (playing && solving ? 'pause' : solvedNow() ? 'none' : 'solve');
    const solveButton = withIcon(h('button', { type: 'button', id: 'solve', hidden: !puzzle.solver, onclick: () => {
      const mode = solveMode();
      stop(); busy = false; say('');
      if (mode === 'solve') void doSolve();
      draw();
    } }, t('simSolve')), 'solve', 'word-icon');
    // A word, except in full screen on a phone.
    const scrambleButton = withIcon(button(t('simScramble'), () => { void (challenge ? doChallenge(challenge.turns) : doScramble()); }, { id: 'scramble-sim' }), 'shuffle', 'word-icon');
    // In a challenge, Reset goes back to the scramble.
    // Reset keeps the bookmarks in a challenge, and after a link was opened, as O is one of them.
    const resetButton = withIcon(button(t('simReset'), () => {
      if (!challenge && !linked) clearMarks();
      s = fresh(challenge ? s.scramble : [], half); picture(applied(s));
    }, { id: 'reset' }), 'reset');

    // ---- marked pieces: a tap marks or unmarks one while the Marker is on (made once the views are there)
    // A small switch on the picture, beside the back view's (the user's wish: not among the controls). Off, the marks are hidden, not dropped.
    let marker: Markers | undefined, marking = false;
    const markerSwitch = h('button', { type: 'button', id: 'marker', title: t('marker'), 'aria-label': t('marker'), 'aria-pressed': 'false', onclick: () => {
      marking = !marking;
      markerSwitch.setAttribute('aria-pressed', String(marking));
      marker?.shown(marking);
      if (!marking) say('');
    } });
    markerSwitch.innerHTML = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M10.5 2.5l3 3-6.5 6.5h-3v-3zM8.5 4.5l3 3M2.5 14h11"/></svg>';
    let patternOf: string | undefined, patternThen: KPattern | undefined, turnedThen: KTransformation | undefined;
    /** The position now, and the turns from the solved puzzle that made it: the same objects while it lasts. */
    const patternNow = (): KPattern => {
      const now = applied(s).join(' ');
      if (now !== patternOf || !patternThen) { patternOf = now; patternThen = kpuzzle.defaultPattern().applyAlg(now); turnedThen = kpuzzle.algToTransformation(now); }
      return patternThen;
    };
    const turnedNow = (): KTransformation => { patternNow(); return turnedThen!; };
    /** The Marker's switch and the speed, in a row with the back view's at the bottom left of the picture. */
    const placeSwitch = (withMarker = true) => {
      const backSwitch = view.querySelector('.back-switch');
      view.append(h('div', { class: 'view-tools' }, ...(backSwitch ? [backSwitch] : []), withMarker && h('div', { class: 'marker-switch' }, markerSwitch), speedBox));
    };

    const challengeBox = h('input', { type: 'checkbox', id: 'challenge', onchange: act(() => {
      if (challengeBox.checked) void doChallenge(nextTurns());
      else challenge = undefined;
    }) });
    const turnChoices = CHALLENGE_TURNS.map((n) => button(String(n), () => { void doChallenge(n); }, { 'data-turns': String(n) }));
    const challengeNow = h('p', { class: 'challenge-now', id: 'challenge-now' });
    const challengeRow = h('div', { class: 'challenge', hidden: true }, h('p', { class: 'soft' }, t('challengeTurns')), h('div', { class: 'turn-counts' }, ...turnChoices), challengeNow);
    function drawChallenge(): void {
      challengeRow.hidden = !challenge;
      challengeBox.checked = !!challenge;
      label(scrambleButton, t(challenge ? 'challengeRescramble' : 'simScramble'));
      if (!challenge) return;
      for (const b of turnChoices) {
        const n = Number(b.dataset.turns), k = progress[n] ?? 0;
        b.setAttribute('aria-pressed', String(n === challenge.turns));
        b.classList.toggle('done', k >= DONE_AFTER);
        b.classList.toggle('begun', k > 0 && k < DONE_AFTER);
        b.title = t(k >= DONE_AFTER ? 'challengeDone' : 'challengeCount', { n, k, of: DONE_AFTER });
      }
      const k = progress[challenge.turns] ?? 0;
      challengeNow.textContent = t(k >= DONE_AFTER ? 'challengeDone' : 'challengeCount', { n: challenge.turns, k, of: DONE_AFTER });
    }
    if (store) addEventListener('storage', () => { readProgress(); drawChallenge(); }, { signal }); // another tab

    // ---- the last two states marked, as steps from the solved puzzle: the state a link was opened at, or last shared at
    let earlier: string[] = [], latest: string[] = [];
    /** The link this session came from, if it holds two states: the first, and the steps on to the second. */
    let pair: { from: string[]; path: string[] } | undefined;
    /** Set while the bookmarks hold a link's states. */
    let linked = false;
    function forgetStates(): void { earlier = []; latest = []; pair = undefined; linked = false; }
    const samePosition = (a: readonly string[], b: readonly string[]) =>
      kpuzzle.defaultPattern().applyAlg(a.join(' ')).isIdentical(kpuzzle.defaultPattern().applyAlg(b.join(' ')));
    // ---- sharing: a link that opens this puzzle as it is now, the moves so far folded into its scramble (the user's choice).
    // A challenge not yet begun is shared as that challenge; after a move it is a plain scrambled state.
    const shareButton = withIcon(button(t('share'), () => {
      const untouched = challenge && challenge.of === s.scramble && s.pos === 0;
      const code = (list: readonly string[]) => encodeSteps(stepsHere(), list);
      let url: string;
      if (untouched) url = link!(code(s.scramble), challenge!.turns);
      else {
        // The last two states (the user's wish): the one marked last, by a link opened or shared, and this one.
        const now = dropReverses(applied(s), half);
        if (!samePosition(now, latest)) { earlier = latest; latest = now; }
        url = link!(code(earlier), undefined, code(pathBetween(earlier, latest, half)));
      }
      void sendLink(url);
    }, { id: 'share' }), 'link');
    /** A phone or tablet opens its share sheet (the user's choice); elsewhere, or if that fails, the link goes to the clipboard. */
    async function sendLink(url: string): Promise<void> {
      if (navigator.share && matchMedia('(pointer: coarse)').matches) {
        try { await navigator.share({ url }); return; } catch (e) { if ((e as Error)?.name === 'AbortError') return; } // closed by the user
      }
      say(await copyText(url) ? t('shareCopied') : t('shareNoCopy'));
    }
    // ---- bookmarks: up to three states to come back to. Their numbers stay; a new scramble clears them. A link opened marks
    // its states, O, S1 and S2, those that differ (the user's wish); they may lie on another scramble, so a bookmark holds its own.
    const MARKS = 3;
    let marks: ((Mark & { name?: string }) | undefined)[] = Array(MARKS).fill(undefined);
    const clearMarks = () => { marks = Array(MARKS).fill(undefined); };
    const bookmarkButton = withIcon(button(t('bookmark'), () => { const free = marks.indexOf(undefined); if (free >= 0) marks[free] = markOf(s); }, { id: 'bookmark' }), 'bookmark');
    const undoRemove = h('button', { type: 'button', class: 'undo-remove', onclick: () => {
      const r = removed;
      act(() => {
        if (!r) return;
        const at = marks[r.i] ? marks.indexOf(undefined) : r.i;
        if (at < 0) { say(t('bookmarkFull')); return; }
        marks[at] = r.m;
      })();
    } }, t('undoRemove'));
    const removeMark = act(() => {}); // stops playing and clears the message, as every action does
    function unmark(i: number): void {
      const m = marks[i];
      if (!m) return;
      removeMark();
      marks[i] = undefined;
      say(t('bookmarkRemoved', { n: i + 1 })); // a slip can be undone (the user's wish)
      message.append(' ', undoRemove);
      removed = { i, m };
      draw();
    }
    /** How far a bookmark must be dragged out of its row to go, px (the user's wish, 2026-12-26: no ×). */
    const AWAY = 40, TAP = 6;
    const markButtons = marks.map((_, i) => {
      let dragged = false;
      const goTo = act(() => { const m = marks[i]; if (m) { s = backToMark(s, m); picture(applied(s)); } });
      const go = h('button', { type: 'button', 'data-bookmark': String(i + 1), onclick: () => {
        if (dragged) { dragged = false; return; } // the click that ends a drag: nothing more, so the message about a removal stays
        goTo();
      } }, String(i + 1));
      const el = h('span', { class: 'mark', hidden: true }, go);
      // Dragged off its row and let go there, a bookmark is removed; let go nearer, it goes back.
      let from: { x: number; y: number; id: number } | undefined;
      const away = () => {
        const row = el.parentElement!.getBoundingClientRect(), box = el.getBoundingClientRect();
        const x = (box.left + box.right) / 2, y = (box.top + box.bottom) / 2;
        return Math.max(row.left - x, x - row.right, row.top - y, y - row.bottom);
      };
      const end = (remove: boolean) => {
        from = undefined;
        el.style.transform = '';
        el.classList.remove('dragged', 'leaving');
        if (remove) unmark(i);
      };
      go.addEventListener('pointerdown', (e) => {
        if (go.disabled || e.button > 0) return;
        from = { x: e.clientX, y: e.clientY, id: e.pointerId };
        dragged = false;
        go.setPointerCapture(e.pointerId);
      });
      go.addEventListener('pointermove', (e) => {
        if (!from || e.pointerId !== from.id) return;
        const dx = e.clientX - from.x, dy = e.clientY - from.y;
        if (!dragged && Math.hypot(dx, dy) < TAP) return;
        dragged = true;
        el.classList.add('dragged');
        el.style.transform = `translate(${dx}px, ${dy}px)`;
        el.classList.toggle('leaving', away() > AWAY);
      });
      go.addEventListener('pointerup', (e) => { if (from && e.pointerId === from.id) end(dragged && el.classList.contains('leaving')); });
      go.addEventListener('pointercancel', () => { if (from) end(false); dragged = false; });
      go.addEventListener('keydown', (e) => { if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); unmark(i); } });
      return { go, el };
    });
    function drawMarks(): void {
      const now = markOf(s), full = marks.every(Boolean);
      bookmarkButton.disabled = busy || full || marks.some((m) => m && sameMark(m, now));
      bookmarkButton.title = full ? t('bookmarkFull') : t('bookmark');
      markButtons.forEach(({ go, el }, i) => {
        const m = marks[i];
        el.hidden = !m;
        if (!m) return;
        go.disabled = busy;
        go.title = m.name ? t('bookmarkState', { n: i + 1, name: m.name }) : t('bookmarkName', { n: i + 1, k: m.moves.length });
        go.setAttribute('aria-label', go.title);
        if (sameMark(m, now)) go.setAttribute('aria-current', 'true'); else go.removeAttribute('aria-current');
      });
    }
    const list = h('ol', { class: 'moves', id: 'moves' });
    const setup = h('p', { class: 'setup' });

    let listed: Session['moves'] | undefined;
    let items: HTMLButtonElement[] = [];
    function draw(): void {
      for (const [b, step] of turnButtons) b.textContent = shown(step);
      prev.disabled = busy || s.pos === 0;
      next.disabled = busy || s.pos >= s.moves.length;
      const mode = solveMode();
      label(solveButton, t(mode === 'pause' ? 'simPause' : 'simSolve'), mode === 'pause' ? 'pause' : 'solve');
      solveButton.disabled = busy || mode === 'none';
      for (const [b, way] of [[playBack, -1], [playForward, 1]] as const) {
        const now = playing && !solving && playWay === way;
        label(b, t(now ? 'simPause' : way > 0 ? 'simPlayForward' : 'simPlayBack'), now ? 'pause' : way > 0 ? 'play' : 'playBack');
        b.disabled = busy || (!now && (way > 0 ? s.pos >= s.moves.length : s.pos === 0));
      }
      scrambleButton.disabled = busy;
      shareButton.disabled = busy || applied(s).length === 0;
      checkSolved();
      drawChallenge();
      drawMarks();
      marker?.redraw();
      count.textContent = s.moves.length ? t('simCount', { at: s.pos, of: s.moves.length }) : t('simNoMoves');
      countShort.textContent = `${s.pos}/${s.moves.length}`;
      setup.hidden = s.scramble.length === 0;
      setup.textContent = `${t(({ official: 'simScrambled', random: 'simRandom', shared: 'simShared' } as const)[origin])} ${s.scramble.map(stepLabel).join(' ')}`;
      if (listed !== s.moves) {
        listed = s.moves;
        items = s.moves.map((m, i) => button(stepLabel(m), () => jump(i + 1)));
        const split = s.solution?.from ?? s.moves.length;
        const li = (b: HTMLElement) => h('li', {}, b);
        list.replaceChildren(...items.slice(0, split).map(li),
          ...(s.solution ? [h('li', { class: 'divider', id: 'solution-kind' }, t('simComputer'))] : []),
          ...items.slice(split).map(li));
      }
      // Grouped by the bookmarks that lie on these moves: from the start to the first, from it to the next, and so on.
      const bounds = [...new Set(marks.filter((m): m is Mark => !!m && sameMark({ scramble: m.scramble, moves: [] }, { scramble: s.scramble, moves: [] })
        && m.moves.length <= s.moves.length && m.moves.every((x, i) => s.moves[i] === x)).map((m) => m.moves.length).filter((n) => n > 0))].sort((a, b) => a - b);
      items.forEach((b, i) => {
        const k = bounds.findIndex((n) => i < n);
        if (k < 0) delete b.dataset.group; else b.dataset.group = k % 2 ? 'b' : 'a';
        b.parentElement!.classList.toggle('group-start', k >= 0 && i === (bounds[k - 1] ?? 0));
        b.classList.toggle('later', i >= s.pos);
        if (i === s.pos - 1) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current');
      });
      // Keep the current step in sight inside the list, without scrolling the page.
      const now = items[s.pos - 1] ?? items[0];
      if (now) list.scrollTop = now.offsetTop - list.offsetTop - list.clientHeight / 2;
    }

    root.append(
      h('div', { class: 'bar' }, group(t('groupPuzzle'), scrambleButton, solveButton, resetButton, link && shareButton),
        store && h('label', { class: 'check' }, challengeBox, t('challenge')), extra?.()),
      challengeRow,
      h('div', { class: 'bar' }, group(t('groupSteps'), playBack, prev, next, playForward, count, countShort),
        group(t('groupBookmarks'), h('span', { class: 'marks' }, bookmarkButton, ...markButtons.map((b) => b.el)))),
      message, setup, list);
    addEventListener('keydown', (e) => {
      if (busy || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
      if (e.target instanceof Element && e.target.closest('select, textarea, input:not([type=checkbox])')) return;
      if (e.key === 'ArrowLeft') act(back)(); else if (e.key === 'ArrowRight') act(() => forward())(); else return;
      e.preventDefault();
    }, { signal });
    signal.addEventListener('abort', () => {
      stop();
      player.pause();
      player.experimentalModel.playingInfo.removeFreshListener(heard);
      player.remove();
    });
    draw();
    if (shared) void openShared(shared);
    async function openShared({ code, scramble: text, turns, path }: Shared): Promise<void> {
      const mine = job;
      const from = code !== undefined ? decodeSteps(stepsHere(), code) : steps(text ?? '');
      const between = path !== undefined ? decodeSteps(stepsHere(), path) : [];
      const all = [...from ?? [], ...between ?? []];
      const ok = !!from && !!between && (path !== undefined && all.length === 0 || await fits(puzzle, all.join(' ')).catch(() => false));
      if (mine !== job || signal.aborted) return; // the user was quicker
      if (!ok) { say(t('shareBad')); return; }
      if (turns !== undefined && path === undefined && store) { readProgress(); challenge = { turns, counted: false, helped: false }; }
      if (path !== undefined) {
        pair = { from: from!, path: between! };
        // From O, so undo and redo pass through all its states (the user's wish); the bookmarks below mark them.
        s = { ...fresh([], half), moves: [...pair.from, ...pair.path], pos: pair.from.length + pair.path.length };
        earlier = dropReverses(pair.from, half);
      } else {
        pair = undefined;
        s = fresh(from!, half);
        earlier = [];
      }
      latest = dropReverses(applied(s), half);
      // The link's states as bookmarks, those that differ: O, the first and the one shared (O and S1 when the first is O).
      const states: (Mark & { name: string })[] = [{ scramble: [], moves: [], name: 'O' }];
      if (pair) states.push({ scramble: s.scramble, moves: pair.from, name: '' }, { scramble: s.scramble, moves: s.moves, name: '' });
      else states.push({ scramble: s.scramble, moves: [], name: '' });
      clearMarks();
      let n = 0;
      for (const m of states) {
        if (marks.slice(0, n).some((k) => k && samePosition([...k.scramble, ...k.moves], [...m.scramble, ...m.moves]))) continue;
        marks[n] = { ...m, name: m.name || `S${n}` };
        n++;
      }
      linked = true;
      picture(applied(s));
      origin = turns !== undefined ? 'random' : 'shared';
      if (challenge) challenge.of = s.scramble;
      draw();
    }
    root.dataset.ready = '';
    startDragging().catch((e) => { if (!signal.aborted) console.error(e); });

    /** What there is to take hold of at any time. Only the puzzles drawn here change with the position. */
    async function solidNow(): Promise<() => Solid> {
      const { box, keepsShape } = puzzle;
      if (!box && !OWN[puzzle.id]) {
        const solid = await solidOf(await geometryFor(puzzle), kpuzzle, turns, half);
        return () => solid;
      }
      const make = box ? (p: KPattern) => boxSolid(boxModel(box, keepsShape), p) : OWN[puzzle.id]!.solid;
      let of: string | undefined, solid: Solid;
      return () => {
        const now = applied(s).join(' ');
        if (now !== of) { of = now; solid = make(kpuzzle.defaultPattern().applyAlg(now)); }
        return solid;
      };
    }
    async function startDragging(): Promise<void> {
      const actions = { free: () => !busy, hold: () => { stop(); draw(); }, turn: (a: Arrow) => act(() => doTurn(a.step, a.drawn))() };
      if (puzzle.id === 'loopover') {
        marker = markers({ view, player, signal, pattern: patternNow, turned: turnedNow, grid: LOOPOVER });
        placeSwitch();
        const under = (at: Point) => (marking ? squareAt(view, LOOPOVER, at) : undefined);
        Object.assign(actions, { tappable: (at: Point) => !!under(at), tap: (at: Point) => { const f = under(at); if (f) marker!.toggle(f); } });
        turnByDragging(view, gridHold(view, LOOPOVER, (square) => loopoverArrows(kpuzzle, square, turns)), actions, signal);
      }
      if (puzzle.flat) { if (puzzle.id !== 'loopover') { addButtons(); placeSwitch(false); } return; }
      try {
        const [views, solid] = await Promise.all([viewsOf(player, signal), solidNow()]);
        if (signal.aborted) return;
        // Either view turns to any view; the other looks from the opposite side.
        const free = await freeView(player, view, views, signal);
        const reset = withIcon(h('button', { type: 'button', class: 'reset-view', hidden: true, onclick: () => free.reset() }, t('simResetView')), 'view');
        view.append(reset);
        free.onChange(() => { reset.hidden = free.atHome(); });
        backViews(root, view, views, store, signal);
        if (markable(puzzle)) {
          const kind = kindOf(puzzle);
          marker = markers({ view, player, views, solidNow: solid, pattern: patternNow, turned: turnedNow, kind, signal });
          free.onChange(() => marker?.refresh());
          placeSwitch();
          const under = (at: Point) => (marking ? facetUnder(views, player, solid(), at) : undefined);
          Object.assign(actions, {
            tappable: (at: Point) => { const f = under(at); return !!f && kind.outer(f.facet, patternNow()); },
            tap: (at: Point) => { const f = under(at); if (f) marker!.toggle(f.facet); },
          });
        }
        turnByDragging(view, solidHold(player, views, solid), actions, signal, views.map((v) => v.canvas));
      } catch (e) { // the library may change: the puzzle can still be turned
        if (!signal.aborted) addButtons();
        throw e;
      }
    }
  }
}
