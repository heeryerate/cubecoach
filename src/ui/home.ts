import { t } from '../text';
import { GROUPS, idOfSize, PUZZLES, type PuzzleType } from '../puzzles';
import { MAX_SIDE } from '../sim/box';
import type { Solve, Store } from '../store';
import { formatTime, summarize } from '../timer/stats';
import { h } from './dom';
import { puzzleLink } from './pictures';

/** Opens a box of any size. */
function sizePicker(): HTMLElement {
  const sides = [3, 4, 5].map((start, i) => h('select', { 'aria-label': t('boxSide', { n: i + 1 }), onchange: () => check() },
    ...Array.from({ length: MAX_SIDE }, (_, n) => h('option', { value: String(n + 1), selected: n + 1 === start }, String(n + 1)))));
  const id = () => idOfSize(...(sides.map((s) => Number(s.value)) as [number, number, number]));
  const open = h('button', { type: 'submit' }, t('boxOpen')), note = h('span', { class: 'note', role: 'status' });
  const check = () => { open.disabled = !id(); note.textContent = id() ? '' : t('boxSingle'); };
  return h('form', { class: 'sizes', onsubmit: (e: Event) => { e.preventDefault(); const to = id(); if (to) location.hash = `#/collection/${to}`; } },
    h('span', {}, t('boxSize')), h('span', { class: 'size' }, sides[0]!, '×', sides[1]!, '×', sides[2]!), open, note);
}

/** The collection: every puzzle, by group. */
export function homePage(store: Store, signal: AbortSignal): HTMLElement {
  const lines: ((solves: Solve[]) => void)[] = [];
  /** "Best 12.34", or nothing. */
  const line = (p: PuzzleType): HTMLElement => {
    const el = h('span', { class: 'line' });
    lines.push((solves) => {
      const { count, best } = summarize(solves.filter((s) => s.puzzle === p.id));
      el.textContent = count > 0 ? `${t('best')} ${formatTime(best)}` : '';
    });
    return el;
  };
  const groups = GROUPS.map((g) => h('section', { 'data-group': g }, h('h2', {}, t(`group_${g}`)),
    h('ul', { class: 'types' }, ...PUZZLES.filter((p) => p.group === g).map((p) => h('li', {}, puzzleLink(p, line(p))))),
    ...(g === 'boxes' ? [sizePicker()] : [])));

  function refresh(): void {
    let solves: Solve[] = [];
    try { solves = store.solves(); } catch { /* shown as none; the timer reports storage trouble */ }
    lines.forEach((f) => f(solves));
  }
  addEventListener('storage', refresh, { signal }); // another tab changed the history
  refresh();
  return h('main', { class: 'home' }, h('h1', { class: 'hidden' }, t('collection')),
    ...groups);
}
