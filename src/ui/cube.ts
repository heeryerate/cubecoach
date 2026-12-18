import { content, notesFor } from '../content';
import { t, type Key } from '../text';
import { PUZZLES, puzzleById, type PuzzleType } from '../puzzles';
import type { Store } from '../store';
import { notesSection, pageHead } from './content';
import { h } from './dom';
import { puzzleLink } from './pictures';
import { simulator } from './simulator';
import { timerPanel } from './timer';

/** The way to the other puzzles: those of the same group, and the previous and next of all. */
function nearby(type: PuzzleType): HTMLElement {
  const at = PUZZLES.indexOf(type), to = (step: number) => PUZZLES[(at + step + PUZZLES.length) % PUZZLES.length]!;
  const step = (id: string, p: PuzzleType, label: string) => h('a', { class: 'button', id, href: `#/collection/${p.id}` }, label);
  const list = h('ul', { class: 'strip' }, ...PUZZLES.filter((p) => p.group === type.group).map((p) => {
    const a = puzzleLink(p);
    if (p === type) a.setAttribute('aria-current', 'page');
    return h('li', {}, a);
  }));
  // Once it is on the page, bring the current puzzle to the middle.
  queueMicrotask(() => {
    const now = list.querySelector('[aria-current]')!.parentElement!;
    list.scrollLeft = now.offsetLeft - (list.clientWidth - now.offsetWidth) / 2;
  });
  const before = to(-1), after = to(1);
  return h('nav', { class: 'nearby', 'aria-label': t('nearby') },
    h('div', { class: 'bar' }, h('h2', {}, t(`group_${type.group}`)),
      step('previous-puzzle', before, `← ${before.name}`), step('next-puzzle', after, `${after.name} →`)),
    list);
}

/** Simulator on the left, timer and notes on the right; one below the other on a narrow screen. */
export function cubePage(id: string, store: Store, signal: AbortSignal): HTMLElement | undefined {
  const type = puzzleById(id);
  if (!type) return undefined;
  const sim = simulator(type, signal);
  const timer = timerPanel(store, { type, signal, onStart: sim.pause, onShow: (scramble) => {
    sim.show(scramble);
    sim.el.scrollIntoView({ block: 'nearest' }); // on a phone it may be out of sight
  } });
  const notes = notesSection(notesFor(content.notes, type.id));
  const jump = (label: Key, to: HTMLElement) => h('button', { type: 'button', onclick: () => to.scrollIntoView() }, t(label));
  return h('main', {}, pageHead(type.name),
    h('div', { class: 'jump' }, jump('simulator', sim.el), jump('timer', timer), jump('notes', notes)),
    h('div', { class: 'cube' }, sim.el, h('div', { class: 'side' }, timer, h('div', {}, notes))),
    nearby(type));
}
