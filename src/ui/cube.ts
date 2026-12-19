import { t, type Key } from '../text';
import { keepingShape, PUZZLES, puzzleById, type PuzzleType } from '../puzzles';
import type { Store } from '../store';
import { h } from './dom';
import { puzzleLink } from './pictures';
import { simulator } from './simulator';
import { timerPanel } from './timer';

/** The way to the other puzzles: those of the same group, and the previous and next of all. */
function nearby(type: PuzzleType): HTMLElement {
  const at = PUZZLES.indexOf(type), to = (step: number) => PUZZLES[(at + step + PUZZLES.length) % PUZZLES.length]!;
  const ofGroup = PUZZLES.filter((p) => p.group === type.group);
  // A box that is not listed stands between the listed ones, which are in order of size.
  const larger = ofGroup.find((p) => p.id > type.id), beyond = PUZZLES.indexOf(ofGroup.at(-1)!) + 1;
  const next = at >= 0 ? to(1) : larger ?? PUZZLES[beyond]!, previous = at >= 0 ? to(-1) : PUZZLES[PUZZLES.indexOf(next) - 1]!;
  const step = (id: string, p: PuzzleType, label: string) => h('a', { class: 'button', id, href: `#/collection/${p.id}` }, label);
  const list = h('ul', { class: 'strip' }, ...ofGroup.map((p) => {
    const a = puzzleLink(p);
    if (p === type) a.setAttribute('aria-current', 'page');
    return h('li', {}, a);
  }));
  // Once it is on the page, bring the current puzzle to the middle.
  queueMicrotask(() => {
    const now = list.querySelector('[aria-current]')?.parentElement;
    if (now) list.scrollLeft = now.offsetLeft - (list.clientWidth - now.offsetWidth) / 2;
  });
  return h('nav', { class: 'nearby', 'aria-label': t('nearby') },
    h('div', { class: 'bar' }, h('h2', {}, t(`group_${type.group}`)),
      step('previous-puzzle', previous, `← ${previous.name}`), step('next-puzzle', next, `${next.name} →`)),
    list);
}

/** Simulator on the left, timer on the right; one below the other on a narrow screen. */
export function cubePage(id: string, store: Store, signal: AbortSignal): HTMLElement | undefined {
  const type = puzzleById(id);
  if (!type || type.keepsShape) return undefined; // the twin has no address: the choice below leads to it
  const cube = h('div', { class: 'cube' });
  let parts: { sim: HTMLElement; timer: HTMLElement }, leave = new AbortController();
  signal.addEventListener('abort', () => leave.abort());

  // Whether the turns may break the shape of a box. One that may not is a puzzle of its own, so both parts start again.
  let back = false; // the keyboard was on the choice
  const may = h('input', { type: 'checkbox', id: 'break-shape', checked: store.settings().breakShape, onchange: () => {
    back = document.activeElement === may;
    store.saveSettings({ breakShape: may.checked });
    leave.abort();
    leave = new AbortController();
    start();
  } });
  const choice = h('label', { class: 'check' }, may, t('boxChanges'));
  const offer = () => { if (back) queueMicrotask(() => may.focus()); return choice; };

  function start(): void {
    const now = may.checked ? type! : keepingShape(type!), sim = simulator(now, leave.signal, type!.changesShape ? offer : undefined);
    const timer = timerPanel(store, { type: now, signal: leave.signal, onStart: sim.pause, onShow: (scramble) => {
      sim.show(scramble);
      sim.el.scrollIntoView({ block: 'nearest' }); // on a phone it may be out of sight
    } });
    parts = { sim: sim.el, timer };
    cube.replaceChildren(sim.el, h('div', { class: 'side' }, timer));
  }
  start();
  const jump = (label: Key, to: () => HTMLElement) => h('button', { type: 'button', onclick: () => to().scrollIntoView() }, t(label));
  return h('main', {}, h('div', { class: 'head' }, h('a', { class: 'back', href: '#/' }, `← ${t('allPuzzles')}`), h('h1', {}, type.name)),
    h('div', { class: 'jump' }, jump('simulator', () => parts.sim), jump('timer', () => parts.timer)),
    cube,
    nearby(type));
}
