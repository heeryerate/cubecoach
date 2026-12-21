import { t } from '../text';
import { GROUPS, keepingShape, PUZZLES, puzzleById, type PuzzleType } from '../puzzles';
import { KEEPING } from '../sim/box';
import type { Store } from '../store';
import { h } from './dom';
import { timerPanel } from './timer';

const DEFAULT = '333';

/** A box that keeps its shape is named for that, so its times can be told apart. */
const nameOf = (p: PuzzleType): string => (p.keepsShape ? t('timerKeeps', { name: p.name }) : p.name);
/** The page of a puzzle's simulator. A box that keeps its shape has none of its own. */
const simPage = (p: PuzzleType): string => `#/collection/${p.keepsShape ? p.id.slice(0, -KEEPING.length) : p.id}`;

/** The timer on its own page (`#/timer/<id>`): a puzzle to choose, and its times, kept per puzzle. */
export function timerPage(store: Store, signal: AbortSignal, id?: string): HTMLElement | undefined {
  const asked = id ?? store.settings().timerPuzzle ?? DEFAULT;
  const type = puzzleById(asked) ?? (id === undefined ? puzzleById(DEFAULT)! : undefined);
  if (!type) return undefined;
  store.saveSettings({ timerPuzzle: type.id });

  // Every listed puzzle, and the box that keeps its shape after each one that may lose it. An unlisted box, opened by its address, leads its group.
  const listed = PUZZLES.flatMap((p) => (p.changesShape ? [p, keepingShape(p)] : [p]));
  const option = (p: PuzzleType) => h('option', { value: p.id, selected: p.id === type.id }, nameOf(p));
  const select = h('select', { id: 'timer-puzzle', onchange: () => { location.hash = `#/timer/${select.value}`; } },
    ...GROUPS.map((g) => h('optgroup', { label: t(`group_${g}`) },
      ...(type.group === g && !listed.includes(type) ? [option(type)] : []),
      ...listed.filter((p) => p.group === g).map(option))));

  return h('main', { class: 'timer-page' },
    h('div', { class: 'head' }, h('h1', {}, t('timer')),
      h('label', { class: 'pick' }, h('span', {}, t('timerPuzzle')), select),
      h('a', { class: 'sim-link', href: simPage(type) }, `${t('openInSim')} →`)),
    timerPanel(store, { type, signal }));
}
