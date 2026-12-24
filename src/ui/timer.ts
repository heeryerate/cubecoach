import { t, type Key } from '../text';
import type { PuzzleType } from '../puzzles';
import { newId, type Solve, type Store } from '../store';
import { IDLE, INSPECTION_MS, step, type Input, type State } from '../timer/machine';
import { scrambler } from '../timer/scramble';
import { formatSolve, formatTime, summarize, type Penalty } from '../timer/stats';
import { unreadableWarning } from './backup';
import { h } from './dom';
import { someFull } from './fullscreen';
import { scrambledView, type ScrambledView } from './scrambled';
import { menuOpen } from './tabs';

const SHOWN = 5;

export interface TimerOptions {
  type: PuzzleType;
  /** Ends the listeners when the user leaves the page. */
  signal: AbortSignal;
}

/** The timer of one puzzle, with its figures and history. */
export function timerPanel(store: Store, { type, signal }: TimerOptions): HTMLElement {
  const puzzle = type.id;
  let { inspection } = store.settings();
  let state: State = IDLE;
  let scramble: string | undefined;
  let showAll = false;

  const inspect = h('input', { type: 'checkbox', id: 'inspection', checked: inspection, onchange: () => {
    inspection = inspect.checked;
    store.saveSettings({ inspection });
    draw();
  } });

  // ---- the scrambled puzzle, locked, shown only when asked for
  const place = h('div', { class: 'scrambled-place' });
  let shown: { view: ScrambledView; end: AbortController } | undefined;
  function showScrambled(on: boolean): void {
    if (on === !!shown) return;
    if (shown) { shown.end.abort(); shown = undefined; place.replaceChildren(); return; }
    const end = new AbortController();
    signal.addEventListener('abort', () => end.abort(), { signal: end.signal });
    shown = { view: scrambledView(type, end.signal, store), end };
    place.replaceChildren(shown.view.el);
    shown.view.show(scramble);
  }
  const showBox = h('input', { type: 'checkbox', id: 'show-scrambled', checked: store.settings().showScrambled === true, onchange: () => {
    store.saveSettings({ showScrambled: showBox.checked });
    showScrambled(showBox.checked);
  } });

  // ---- scramble
  const scrambleText = h('p', { class: 'scramble', id: 'scramble' });
  const scrambleButton = h('button', { type: 'button', id: 'new-scramble', onclick: () => nextScramble() });
  let request = 0;
  function nextScramble(): void {
    const mine = ++request;
    scramble = undefined;
    shown?.view.show(undefined);
    scrambleButton.textContent = t('newScramble');
    scrambleText.className = 'scramble message';
    scrambleText.textContent = t('scrambling');
    scrambler.next(type).then((text) => {
      if (mine !== request) return; // a newer one was asked for
      scramble = text;
      shown?.view.show(text);
      scrambleText.className = 'scramble' + (text.length > 250 ? ' long' : '');
      scrambleText.textContent = text;
    }, (e) => {
      console.error('No scramble:', e); // so the cause can be seen
      if (mine !== request) return;
      scrambleText.textContent = t('scrambleFailed');
      scrambleButton.textContent = t('retry');
    });
  }

  // ---- clock
  const digits = h('div', { class: 'digits', id: 'digits' }, formatTime(0));
  const hint = h('p', { class: 'hint' });
  const pad = h('div', { class: 'pad', id: 'pad' }, digits, hint);
  const status = h('div', { class: 'status', role: 'status' });

  function say(text: string | Node, ...actions: HTMLElement[]): void { status.replaceChildren(text, ...actions); }
  /** Saves, or says that it could not. */
  function save(change: () => void): boolean {
    try { change(); return true; } catch { say(t('saveFailed')); return false; }
  }

  function send(type: Input['type']): void {
    const before = state;
    state = step(state, { type, t: performance.now() }, inspection);
    if (state === before) { if (type === 'tick') draw(); return; }
    if (state.phase === 'stopped') {
      const solve: Solve = { id: newId(), puzzle, ms: state.ms, at: Date.now(), penalty: 'none', scramble };
      status.replaceChildren();
      if (save(() => store.add(solve))) say(h('span', { class: 'hidden' }, formatTime(solve.ms))); // for screen readers: the clock already shows it
      nextScramble();
      refresh();
    }
    draw();
    if (before.phase === 'idle') loop();
  }
  function loop(): void {
    if (state.phase === 'idle' || state.phase === 'stopped' || signal.aborted) return;
    send('tick');
    requestAnimationFrame(loop);
  }
  function draw(): void {
    const s = state, now = performance.now();
    document.body.classList.toggle('solving', s.phase === 'running');
    pad.dataset.phase = s.phase;
    const inspectStart = 'inspectStart' in s ? s.inspectStart : undefined;
    if (s.phase === 'running') digits.textContent = formatTime(now - s.start);
    else if (s.phase === 'stopped') digits.textContent = formatTime(s.ms);
    else if (inspectStart !== undefined) digits.textContent = String(Math.ceil((INSPECTION_MS - (now - inspectStart)) / 1000));
    else if (s.phase === 'holding') digits.textContent = formatTime(0);
    pad.toggleAttribute('data-over', inspectStart !== undefined && now - inspectStart > INSPECTION_MS);
    const hints: Record<State['phase'], Key> = { idle: inspection ? 'hintInspect' : 'hintHold', inspecting: 'hintInspecting',
      holding: 'hintWait', ready: 'hintReady', running: 'hintRunning', stopped: inspection ? 'hintInspect' : 'hintHold' };
    hint.textContent = t(hints[s.phase]);
  }

  const calledOff = () => { if (state.phase !== 'idle') { send('cancel'); digits.textContent = formatTime(0); } };
  addEventListener('full', calledOff, { signal });
  const usesKeys = (e: Event) => e.target instanceof Element && !!e.target.closest('input, select, textarea, button, a, summary');
  addEventListener('keydown', (e) => {
    if (state.phase === 'running') { e.preventDefault(); if (!e.repeat) send('press'); return; }
    if (state.phase === 'stopped') { e.preventDefault(); return; } // the stopping key is still down
    if (e.key === 'Escape') { calledOff(); return; }
    if (someFull() || menuOpen()) return; // something covers the timer
    if (e.code !== 'Space' || (state.phase === 'idle' && usesKeys(e))) return;
    e.preventDefault(); // space would scroll the page
    if (!e.repeat) send('press');
  }, { signal });
  addEventListener('keyup', (e) => {
    if (state.phase === 'stopped') { e.preventDefault(); send('release'); }
    else if (e.code === 'Space' && state.phase !== 'idle') { e.preventDefault(); send('release'); }
  }, { signal });
  addEventListener('blur', () => send('cancel'), { signal });
  // Any touch stops the clock; only the pad starts it.
  let stopping = false;
  addEventListener('pointerdown', (e) => {
    stopping = state.phase === 'running';
    if (state.phase === 'running') { e.preventDefault(); send('press'); return; }
    if (e.button !== 0 || !e.isPrimary || !(e.target instanceof Node) || !pad.contains(e.target)) return;
    e.preventDefault();
    (document.activeElement as HTMLElement | null)?.blur(); // so that space works next time
    send('press');
  }, { signal });
  addEventListener('pointerup', (e) => { if (e.isPrimary) send('release'); }, { signal });
  addEventListener('pointercancel', () => send('cancel'), { signal });
  pad.addEventListener('contextmenu', (e) => e.preventDefault()); // a long press on a phone
  // The touch that stops the clock ends as a click on whatever was under it, such as a link: it must do nothing more.
  addEventListener('click', (e) => {
    if (stopping && e.detail > 0) { e.preventDefault(); e.stopPropagation(); }
    stopping = false;
  }, { signal, capture: true });
  // After a mouse click, give the space bar back to the timer. Keyboard users keep their place.
  addEventListener('click', (e) => {
    if (e.detail > 0 && e.target instanceof Element) e.target.closest<HTMLElement>('button, input, summary')?.blur();
  }, { signal });
  addEventListener('change', (e) => { if (e.target instanceof HTMLSelectElement) e.target.blur(); }, { signal });
  addEventListener('storage', () => { if (state.phase !== 'running') refresh(); }, { signal }); // another tab changed the history
  signal.addEventListener('abort', () => document.body.classList.remove('solving'));

  // ---- figures and history
  const figures = h('dl', { class: 'figures' });
  const history = h('section', { class: 'history' });
  const warning = h('div');

  function penaltyButton(s: Solve, penalty: Penalty, label: string): HTMLElement {
    const on = s.penalty === penalty;
    return h('button', { type: 'button', 'aria-pressed': String(on), onclick: () => {
      save(() => store.setPenalty(s.id, on ? 'none' : penalty));
      refresh(s.id);
    } }, label);
  }
  function row(s: Solve, n: number, open: boolean): HTMLElement {
    const when = new Date(s.at).toLocaleString('en', { dateStyle: 'medium', timeStyle: 'short' });
    return h('li', {}, h('details', { open, 'data-id': s.id },
      h('summary', {}, h('span', { class: 'n' }, String(n)), h('b', {}, formatSolve(s)), h('time', {}, when)),
      s.scramble ? h('p', { class: 'was' }, s.scramble) : undefined,
      h('div', { class: 'actions' }, penaltyButton(s, '+2', '+2'), penaltyButton(s, 'dnf', 'DNF'),
        h('button', { type: 'button', class: 'remove', onclick: () => {
          if (!save(() => store.remove(s.id))) return;
          refresh();
          say(t('removed') + ' ', h('button', { type: 'button', id: 'undo', onclick: () => {
            if (save(() => store.add(s))) { status.replaceChildren(); refresh(); }
          } }, t('undo')));
        } }, t('remove')))));
  }
  function refresh(open?: string | void): void {
    let all: Solve[] = [];
    try { all = store.solves(); } catch { say(t('saveFailed')); }
    const solves = all.filter((s) => s.puzzle === puzzle), sum = summarize(solves);
    const figure = (label: string, value: string, best?: number) => h('div', {}, h('dt', {}, label), h('dd', {}, value,
      best !== undefined && h('small', {}, `${t('bestOf')} ${formatTime(best)}`)));
    figures.replaceChildren(figure(t('best'), formatTime(sum.best)), figure('ao5', formatTime(sum.ao5), sum.bestAo5),
      figure('ao12', formatTime(sum.ao12), sum.bestAo12), figure(t('solves'), String(sum.count)));
    const rows = solves.map((s, i) => [s, i + 1] as const).reverse().slice(0, showAll ? undefined : SHOWN);
    // The newest solve starts open, so +2 and DNF are one tap away.
    const opened = open ?? rows[0]?.[0].id;
    history.replaceChildren(h('h2', {}, t('history')),
      rows.length ? h('ol', {}, ...rows.map(([s, n]) => row(s, n, s.id === opened))) : h('p', {}, t('noSolves')));
    if (rows.length < solves.length) {
      history.append(h('button', { type: 'button', onclick: () => { showAll = true; refresh(); } }, `${t('showAll')} (${solves.length})`));
    }
    warning.replaceChildren(unreadableWarning(store, refresh) || '');
  }

  nextScramble();
  showScrambled(showBox.checked);
  refresh();
  draw();
  return h('section', { class: 'timer', id: 'timer', 'aria-label': t('timer') },
    !type.event && h('p', { class: 'soft' }, t('simRandom')),
    scrambleText,
    h('div', { class: 'controls' }, scrambleButton, h('label', { class: 'check' }, inspect, t('inspection')),
      h('label', { class: 'check' }, showBox, t('showScrambled'))),
    place, pad, status, warning, figures, history);
}
