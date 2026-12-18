import { t, type Key } from '../text';
import type { PuzzleType, Turns } from '../puzzles';
import { kpuzzleFor } from '../sim/kpuzzle';
import { applied, fresh, goTo, invert, steps, turn, withSolution, type Session } from '../sim/session';
import { solve, type Solver } from '../sim/solve';
import { canSlice } from '../sim/square1';
import { halfTurns, turnsOf } from '../sim/turns';
import { scrambler } from '../timer/scramble';
import { loadSearch } from '../timer/search';
import { h } from './dom';

async function solverFor(puzzle: PuzzleType, session: Session): Promise<Solver | undefined> {
  if (puzzle.solver === 'general') return { find: (_, stop) => search(puzzle.id, applied(session).join(' '), stop) };
  if (!puzzle.solver) return undefined;
  const s = await loadSearch();
  const find = { 333: s.experimentalSolve3x3x3IgnoringCenters, 222: s.experimentalSolve2x2x2, pyraminx: s.solvePyraminx,
    skewb: s.solveSkewb, megaminx: s.solveMegaminx }[puzzle.id];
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

/** A puzzle to turn, step through and solve. `signal` ends it when the user leaves the page. */
export function simulator(puzzle: PuzzleType, signal: AbortSignal): Simulator {
  let wanted: string | undefined; // asked for before the simulator was loaded
  const sim = { show: (scramble: string) => { wanted = scramble; }, pause: () => {} };
  const view = h('div', { class: 'view' + (puzzle.flat ? ' flat' : '') });
  const root = h('section', { class: 'simulator', 'aria-label': t('simulator') }, view);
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
      ...(puzzle.model ? { puzzle: puzzle.model as any } : { experimentalPuzzleDescription: puzzle.shape as any }), controlPanel: 'none', background: 'none', hintFacelets: 'none', viewerLink: 'none',
      backView: puzzle.flat ? 'none' : 'side-by-side', visualization: puzzle.flat ? '2D' : 'PG3D',
      ...(puzzle.longitude === undefined ? {} : { cameraLongitude: puzzle.longitude }),
    });
    view.replaceChildren(player);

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
    function doTurn(step: string): void {
      if (step === '/' && !canSlice(kpuzzle.defaultPattern().applyAlg(applied(s).join(' ')))) { say(t('simBlocked')); return; }
      const before = applied(s);
      s = turn(s, step);
      picture(before, step);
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
    const row = (list: string[]) => h('div', { class: 'turns' }, ...list.map((step) => {
      const b = button(step, () => doTurn(shown(step)), { 'data-turn': step });
      turnButtons.push([b, step]);
      return b;
    }));
    const extra = (['wide', 'inner', 'whole'] as const).filter((g) => turns[g]?.length);
    const label: Record<Exclude<keyof Turns, 'main'>, Key> = {
      wide: puzzle.notation === 'megaminx' ? 'turnsScramble' : 'turnsWide',
      inner: puzzle.id === 'pyraminx' ? 'turnsTips' : 'turnsInner', whole: 'turnsWhole' };
    const reverseBox = h('input', { type: 'checkbox', id: 'reverse', onchange: () => { reverse = reverseBox.checked; draw(); } });

    const prev = button(t('simPrev'), back, { id: 'prev' }), next = button(t('simNext'), () => forward(), { id: 'next' });
    const play = h('button', { type: 'button', id: 'play', onclick: () => {
      const was = playing;
      stop(); busy = false; say('');
      if (!was) { playing = true; if (s.pos >= s.moves.length) jump(0); playOn(); }
      draw();
    } });
    const speed = h('select', { id: 'speed', onchange: () => { player.tempoScale = Number(speed.value); } },
      ...['0.5', '1', '2', '4'].map((v) => h('option', { value: v, selected: v === '1' }, `${v}×`)));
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
      h('div', { class: 'bar' }, scrambleButton, solveButton, button(t('simReset'), () => { s = fresh([], half); picture([]); }, { id: 'reset' })),
      h('div', { class: 'bar' }, prev, play, next, count, h('label', { class: 'speed' }, t('simSpeed'), ' ', speed)),
      message, setup, list,
      h('div', { class: 'pads' }, h('div', { class: 'bar' }, h('h2', {}, t('turns')), h('label', { class: 'check' }, reverseBox, t('reverse'))),
        h('p', { class: 'notation' }, t(`notation_${puzzle.notation}`)),
        row(turns.main),
        extra.length > 0 && h('details', {}, h('summary', {}, t('moreTurns')),
          ...extra.flatMap((g) => [h('h3', {}, t(label[g])), row(turns[g]!)]))));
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
  }
}
