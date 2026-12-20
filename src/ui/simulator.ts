import type { KPattern } from 'cubing/kpuzzle';
import { t } from '../text';
import type { PuzzleType, Turns } from '../puzzles';
import { loopoverArrows, LOOPOVER, solidOf, type Arrow, type Solid } from '../sim/drag';
import { boxModel, boxSolid, canTurn } from '../sim/box';
import { geometryFor, kpuzzleFor } from '../sim/kpuzzle';
import { gearSolid } from '../sim/gear';
import { mirrorSolid } from '../sim/mirror';
import { rediSolid } from '../sim/redi';
import { applied, fresh, goTo, invert, steps, turn, withSolution, type Session } from '../sim/session';
import { solve, type Solver } from '../sim/solve';
import { canTurnSlab, slabSolid } from '../sim/slabs';
import { canSlice, square1Solid } from '../sim/square1';
import { solveVoid, voidSolid } from '../sim/void';
import { halfTurns, turnsOf } from '../sim/turns';
import { scrambler } from '../timer/scramble';
import { loadSearch } from '../timer/search';
import { boxDrawing, drawOwn, gearDrawing, mirrorDrawing, rediDrawing, slabDrawing, square1Drawing, voidDrawing, type Drawing } from './box-view';
import { gridHold, holderOf, solidHold, turnByDragging, viewsOf } from './dragging';
import { h } from './dom';
import { fullScreenButton, stackViews } from './fullscreen';

/** Puzzles of one kind that are drawn here, not by the library. */
const OWN: Record<string, { drawing: Drawing; solid(pattern: KPattern): Solid }> = {
  square1: { drawing: square1Drawing, solid: square1Solid }, 'redi-cube': { drawing: rediDrawing, solid: rediSolid },
  'void-cube': { drawing: voidDrawing, solid: voidSolid }, 'gear-cube': { drawing: gearDrawing, solid: gearSolid },
  'mirror-cube': { drawing: mirrorDrawing(.018), solid: mirrorSolid }, 'mirror-4x4': { drawing: mirrorDrawing(.014), solid: mirrorSolid },
  'cubic-3x3x9': { drawing: slabDrawing, solid: slabSolid },
};

async function solverFor(puzzle: PuzzleType, session: Session): Promise<Solver | undefined> {
  if (puzzle.solver === 'general') {
    const { box, keepsShape } = puzzle;
    return { find: (_, stop) => search(puzzle.id, applied(session).join(' '), stop), possible: box && ((pattern, step) => canTurn(boxModel(box, keepsShape), pattern, step)) };
  }
  if (!puzzle.solver) return undefined;
  const s = await loadSearch();
  const find = { 333: s.experimentalSolve3x3x3IgnoringCenters, 'mirror-cube': s.experimentalSolve3x3x3IgnoringCenters, 222: s.experimentalSolve2x2x2, pyraminx: s.solvePyraminx,
    skewb: s.solveSkewb, megaminx: s.solveMegaminx,
    'void-cube': (p: KPattern) => solveVoid(p, s.experimentalSolve3x3x3IgnoringCenters) }[puzzle.id];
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

export interface Simulator {
  el: HTMLElement;
  /** Starts from this scramble. */
  show(scramble: string): void;
  pause(): void;
}

/** A puzzle to turn, step through and solve. `signal` ends it when the user leaves the page. `extra` is asked for one more control when the others appear. */
export function simulator(puzzle: PuzzleType, signal: AbortSignal, extra?: () => HTMLElement): Simulator {
  let wanted: string | undefined; // asked for before the simulator was loaded
  const sim = { show: (scramble: string) => { wanted = scramble; }, pause: () => {} };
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
  return { el: root, show: (scramble) => sim.show(scramble), pause: () => sim.pause() };

  async function start(): Promise<void> {
    // Large, and only needed here.
    const [{ TwistyPlayer }, kpuzzle] = await Promise.all([import('cubing/twisty'), kpuzzleFor(puzzle)]);
    if (signal.aborted) return;
    const player = new TwistyPlayer({
      ...(puzzle.model ? { puzzle: puzzle.model as any } : { experimentalPuzzleDescription: puzzle.shape as any }), controlPanel: 'none', tempoScale: 4, background: 'none', hintFacelets: 'none', viewerLink: 'none',
      backView: puzzle.flat ? 'none' : 'side-by-side', visualization: puzzle.flat ? '2D' : 'PG3D',
      ...(puzzle.longitude === undefined ? {} : { cameraLongitude: puzzle.longitude }),
      cameraLatitudeLimit: 90, // the library stops at 35, which hides the top and bottom
    });
    view.replaceChildren(player);
    const drawing = puzzle.box ? boxDrawing(puzzle.box, !!puzzle.keepsShape) : OWN[puzzle.id]?.drawing;
    if (drawing) {
      drawOwn(player, drawing, signal).catch((e) => {
        console.error(e);
        if (!signal.aborted) view.replaceChildren(h('p', {}, t('simFailed')));
      });
    }

    const turns: Turns = turnsOf(puzzle, kpuzzle), half = halfTurns(turns, kpuzzle);
    let s: Session = fresh([], half);
    let busy = false, playing = false, reverse = false;
    let job = 0; // a newer action makes an older answer or animation end irrelevant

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

    function stop(): void { playing = false; job++; }
    function forward(then?: () => void): void {
      if (s.pos >= s.moves.length) return;
      const before = applied(s), step = s.moves[s.pos]!;
      s = goTo(s, s.pos + 1);
      picture(before, step, then);
    }
    function back(): void {
      if (s.pos === 0) return;
      const before = applied(s), step = s.moves[s.pos - 1]!;
      s = goTo(s, s.pos - 1);
      picture(before, invert(step, half));
    }
    function jump(pos: number): void { s = goTo(s, pos); picture(applied(s)); }
    function playOn(): void {
      const mine = job;
      const next = () => {
        if (mine !== job || signal.aborted) return;
        if (s.pos >= s.moves.length) { playing = false; draw(); return; }
        forward(next);
        draw();
      };
      next();
    }

    const act = (f: () => void) => () => { stop(); busy = false; say(''); f(); draw(); };
    /** `drawn`: the same turn in the direction it should be seen to go, for half turns. */
    function doTurn(step: string, drawn = step): void {
      if (step === '/' && !canSlice(kpuzzle.defaultPattern().applyAlg(applied(s).join(' ')))) { say(t('simBlocked')); return; }
      if (puzzle.id === 'cubic-3x3x9' && !canTurnSlab(kpuzzle.defaultPattern().applyAlg(applied(s).join(' ')), step)) { say(t('simLocked')); return; } // only by a button
      const before = applied(s);
      s = turn(s, step);
      picture(before, drawn);
    }
    async function doScramble(): Promise<void> {
      const mine = job;
      busy = true; say(t('scrambling')); draw();
      try {
        const text = await scrambler.next(puzzle);
        if (mine !== job || signal.aborted) return;
        s = fresh(steps(text), half); say(''); picture(applied(s));
      } catch {
        if (mine !== job) return;
        say(t('simNoScramble'));
      }
      busy = false; draw();
    }
    async function doSolve(): Promise<void> {
      const mine = job, asked = s;
      busy = true; say(t('simSolving')); draw();
      const solver = await solverFor(puzzle, asked).catch(() => undefined);
      const found = await solve(kpuzzle, asked, solver);
      if (mine !== job || signal.aborted) return;
      busy = false;
      if (found.steps.length === 0) say(t('simSolved'));
      else { s = withSolution(asked, found.steps, found.kind); say(''); }
      draw();
    }

    // ---- controls
    const button = (label: string, f: () => void, props: Record<string, string> = {}) =>
      h('button', { type: 'button', onclick: act(f), ...props }, label);
    const message = h('p', { class: 'message', role: 'status' });
    const say = (text: string) => { message.textContent = text; };
    const shown = (step: string) => (reverse ? invert(step, half) : step);

    const turnButtons: [HTMLButtonElement, string][] = [];
    /** Buttons for every turn, where the puzzle cannot be dragged. */
    function addButtons(): void {
      const box = h('input', { type: 'checkbox', id: 'reverse', onchange: () => { reverse = box.checked; draw(); } });
      for (const step of Object.values(turns).flat()) turnButtons.push([button(step, () => doTurn(shown(step)), { 'data-turn': step }), step]);
      root.append(h('div', { class: 'turns' }, ...turnButtons.map(([b]) => b), h('label', { class: 'check' }, box, t('reverse'))));
    }

    const prev = button(t('simPrev'), back, { id: 'prev' }), next = button(t('simNext'), () => forward(), { id: 'next' });
    const play = h('button', { type: 'button', id: 'play', onclick: () => {
      const was = playing;
      stop(); busy = false; say('');
      if (!was) { playing = true; if (s.pos >= s.moves.length) jump(0); playOn(); }
      draw();
    } });
    const count = h('span', { class: 'count', id: 'count' });
    const solveButton = button(t('simSolve'), () => { void doSolve(); }, { id: 'solve' });
    const scrambleButton = button(t('simScramble'), () => { void doScramble(); }, { id: 'scramble-sim' });
    const list = h('ol', { class: 'moves', id: 'moves' });
    const setup = h('p', { class: 'setup' });

    let listed: Session['moves'] | undefined;
    let items: HTMLButtonElement[] = [];
    function draw(): void {
      for (const [b, step] of turnButtons) b.textContent = shown(step);
      prev.disabled = busy || s.pos === 0;
      next.disabled = busy || s.pos >= s.moves.length;
      play.disabled = busy || s.moves.length === 0;
      play.textContent = t(playing ? 'simPause' : 'simPlay');
      solveButton.disabled = scrambleButton.disabled = busy;
      count.textContent = s.moves.length ? t('simCount', { at: s.pos, of: s.moves.length }) : t('simNoMoves');
      setup.hidden = s.scramble.length === 0;
      setup.textContent = `${t(puzzle.event ? 'simScrambled' : 'simRandom')} ${s.scramble.join(' ')}`;
      if (listed !== s.moves) {
        listed = s.moves;
        items = s.moves.map((m, i) => button(m, () => jump(i + 1)));
        const split = s.solution?.from ?? s.moves.length;
        const li = (b: HTMLElement) => h('li', {}, b);
        list.replaceChildren(...items.slice(0, split).map(li),
          ...(s.solution ? [h('li', { class: 'divider', id: 'solution-kind', 'data-kind': s.solution.kind },
            t(s.solution.kind === 'computer' ? 'simComputer' : 'simRetrace'))] : []),
          ...items.slice(split).map(li));
      }
      items.forEach((b, i) => {
        b.classList.toggle('later', i >= s.pos);
        if (i === s.pos - 1) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current');
      });
      // Keep the current step in sight inside the list, without scrolling the page.
      const now = items[s.pos - 1] ?? items[0];
      if (now) list.scrollTop = now.offsetTop - list.offsetTop - list.clientHeight / 2;
    }

    root.append(
      h('div', { class: 'bar' }, scrambleButton, solveButton, button(t('simReset'), () => { s = fresh([], half); picture([]); }, { id: 'reset' }), extra?.()),
      h('div', { class: 'bar' }, prev, play, next, count),
      message, setup, list);
    // The timer, listening first, claims every key while it runs.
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
    sim.show = (scramble) => act(() => { s = fresh(steps(scramble), half); picture(applied(s)); })();
    sim.pause = () => { if (playing) { stop(); player.pause(); draw(); } };
    draw();
    if (wanted !== undefined) sim.show(wanted);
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
        turnByDragging(view, gridHold(view, LOOPOVER, (square) => loopoverArrows(kpuzzle, square, turns)), actions, signal);
        view.after(h('p', { class: 'drag-hint' }, t('simDragFlat')));
      }
      if (puzzle.flat) { if (puzzle.id !== 'loopover') addButtons(); return; }
      view.append(h('span', { class: 'side-name' }, t('simFront')), h('span', { class: 'side-name back' }, t('simBack')));
      const hint = h('p', { class: 'drag-hint' }, t('simDrag'));
      view.after(hint);
      const { orbitCoordinates, orbitCoordinatesRequest } = player.experimentalModel.twistySceneModel;
      const home = await orbitCoordinates.get();
      const reset = h('button', { type: 'button', class: 'reset-view', hidden: true,
        onclick: () => orbitCoordinatesRequest.set({ latitude: home.latitude, longitude: home.longitude }) }, t('simResetView'));
      view.append(reset);
      const looked = (now: typeof home) => { reset.hidden = Math.hypot(now.latitude - home.latitude, now.longitude - home.longitude) < .5; };
      orbitCoordinates.addFreshListener(looked);
      signal.addEventListener('abort', () => orbitCoordinates.removeFreshListener(looked));
      try {
        const [views, solid] = await Promise.all([viewsOf(player, signal), solidNow()]);
        if (signal.aborted) return;
        const holder = holderOf(views);
        if (holder) stackViews(root, view, holder, signal);
        turnByDragging(view, solidHold(player, views, solid), actions, signal, views.map((v) => v.canvas));
      } catch (e) { // the library may change: the puzzle can still be turned
        if (!signal.aborted) { hint.remove(); addButtons(); }
        throw e;
      }
    }
  }
}
