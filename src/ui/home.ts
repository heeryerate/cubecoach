import { content, notesFor } from '../content';
import { t } from '../text';
import { GROUPS, PUZZLES, type PuzzleType } from '../puzzles';
import type { Solve, Store } from '../store';
import { formatTime, summarize } from '../timer/stats';
import { badge, link } from './content';
import { h } from './dom';
import { puzzleLink } from './pictures';

/** The collection: every puzzle, by group. */
export function homePage(store: Store, signal: AbortSignal): HTMLElement {
  const lines: ((solves: Solve[]) => void)[] = [];
  /** "Best 12.34 · 2 notes", or nothing. */
  const line = (p: PuzzleType): HTMLElement => {
    const el = h('span', { class: 'line' }), notes = notesFor(content.notes, p.id).length;
    lines.push((solves) => {
      const { count, best } = summarize(solves.filter((s) => s.puzzle === p.id));
      el.textContent = [count > 0 && `${t('best')} ${formatTime(best)}`,
        notes > 0 && (notes === 1 ? t('oneNote') : t('noteCount', { n: notes }))].filter(Boolean).join(' · ');
    });
    return el;
  };
  const groups = GROUPS.map((g) => h('section', { 'data-group': g }, h('h2', {}, t(`group_${g}`)),
    h('ul', { class: 'types' }, ...PUZZLES.filter((p) => p.group === g).map((p) => h('li', {}, puzzleLink(p, line(p)))))));
  const loose = notesFor(content.notes, undefined);

  function refresh(): void {
    let solves: Solve[] = [];
    try { solves = store.solves(); } catch { /* shown as none; the timer reports storage trouble */ }
    lines.forEach((f) => f(solves));
  }
  addEventListener('storage', refresh, { signal }); // another tab changed the history
  refresh();
  return h('main', { class: 'home' }, h('h1', { class: 'hidden' }, t('collection')),
    ...groups,
    loose.length > 0 && h('section', {}, h('h2', {}, t('otherNotes')), h('ul', {}, ...loose.map((n) => h('li', {}, link(n), ' ', badge(n))))));
}
