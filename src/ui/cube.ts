import { t } from '../text';
import { keepingShape, PUZZLES, puzzleById, type PuzzleType } from '../puzzles';
import { KEEPING } from '../sim/box';
import { CHALLENGE_TURNS, type Store } from '../store';
import { h } from './dom';
import { puzzleLink, variantTag } from './pictures';
import { simulator, type Shared } from './simulator';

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

/** The address that opens this puzzle with this scramble, as a code (`code.ts`). `turns`: it is a challenge of that many turns.
 * `path`: the code of the steps on to a second state, the one shared; the first is then the state before it.
 * `#/c/` is short for `#/collection/`. */
export function shareLink(type: PuzzleType, code: string, turns?: number, path?: string): string {
  const query = new URLSearchParams({ m: code });
  if (path !== undefined) query.set('p', path);
  if (turns !== undefined) query.set('n', String(turns));
  if (type.keepsShape) query.set('shape', 'keep');
  const id = type.keepsShape ? type.id.slice(0, -KEEPING.length) : type.id; // the page of the twin
  return `${location.href.split('#')[0]}#/c/${id}?${query}`;
}

/** A shared scramble in the address, if there is one: a code, or in older links the scramble itself. */
export function sharedIn(query: URLSearchParams): Shared | undefined {
  const code = query.get('m')?.trim(), scramble = query.get('s')?.trim(), path = query.get('p')?.trim(), n = Number(query.get('n'));
  if (!code && !scramble) return undefined;
  if (code && path) return { code, path };
  return { ...(code ? { code } : { scramble }), turns: CHALLENGE_TURNS.includes(n) ? n : undefined };
}

/** The simulator, and below it the way to the other puzzles. The timer has a page of its own. */
export function cubePage(id: string, store: Store, signal: AbortSignal, query = new URLSearchParams()): HTMLElement | undefined {
  const type = puzzleById(id);
  if (!type || type.keepsShape) return undefined; // the twin has no address: the choice below leads to it
  const cube = h('div', { class: 'cube' });
  let leave = new AbortController();
  signal.addEventListener('abort', () => leave.abort());
  let shared = sharedIn(query);

  // Whether the turns may break the shape of a box. One that may not is a puzzle of its own, so the simulator starts again.
  // A shared link says which, for this visit only.
  let back = false; // the keyboard was on the choice
  const may = h('input', { type: 'checkbox', id: 'break-shape', checked: shared ? query.get('shape') !== 'keep' : store.settings().breakShape, onchange: () => {
    back = document.activeElement === may;
    store.saveSettings({ breakShape: may.checked });
    leave.abort();
    leave = new AbortController();
    shared = undefined; // it belongs to the other mode
    start();
  } });
  const choice = h('label', { class: 'check other-puzzle' }, may, t('boxChanges'));
  const offer = () => { if (back) queueMicrotask(() => may.focus()); return choice; };

  function start(): void {
    const now = may.checked || !type!.changesShape ? type! : keepingShape(type!);
    const sim = simulator(now, leave.signal, { extra: type!.changesShape ? offer : undefined, store, shared, link: (code, turns, path) => shareLink(now, code, turns, path) });
    cube.replaceChildren(sim.el);
  }
  start();
  return h('main', {}, h('div', { class: 'head' }, h('a', { class: 'back', href: '#/' }, `← ${t('allPuzzles')}`), h('h1', {}, type.name), ...(type.variantOf ? [variantTag(type.variantOf, true)] : [])),
    cube,
    nearby(type));
}
