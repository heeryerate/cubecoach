import type { KPuzzle } from 'cubing/kpuzzle';
import type { PuzzleType, Turns } from '../puzzles';
import { boxModel, groupsNow, look } from './box';
import { invert } from './session';

/** The turn buttons. A name starting with a number is an inner layer, one ending in "v" turns the whole puzzle. */
export function turnsOf(type: PuzzleType, kpuzzle: KPuzzle): Turns {
  if (type.turns) return type.turns;
  const names = Object.keys(kpuzzle.definition.moves).filter((m) => !m.endsWith('v'));
  return { main: names.filter((m) => !/^\d/.test(m)), inner: names.filter((m) => /^\d/.test(m)) };
}

/** The turns that undo themselves. Some have no reverse in the library's notation. */
export function halfTurns(turns: Turns, kpuzzle: KPuzzle): Set<string> {
  const solved = kpuzzle.defaultPattern();
  const half = Object.values(turns).flat().filter((m) => solved.applyAlg(m).applyAlg(m).isIdentical(solved));
  // A box has more of them once it has lost its shape.
  const later = Object.keys(kpuzzle.definition.moves).filter((m) => m.endsWith('2') && kpuzzle.definition.moves[`${m}'`]);
  return new Set([...half, ...later]);
}

/** A scramble for puzzles that have no official kind: random turns, never the same layer twice in a row. */
export function randomTurns(turns: Turns, half: ReadonlySet<string>, random: () => number = Math.random, length?: number): string {
  const names = [...turns.main, ...(turns.inner ?? [])];
  const out: string[] = [];
  let last = '';
  for (let left = length ?? Math.min(60, Math.max(15, names.length * 2)); left > 0;) {
    const m = names[Math.floor(random() * names.length)]!;
    if (m === last && names.length > 1) continue;
    last = m;
    out.push(random() < 0.5 ? m : invert(m, half));
    left--;
  }
  return out.join(' ');
}

/** The same for a rectangular cube, where the turns that are possible depend on the position. */
export function randomBoxTurns(type: PuzzleType, kpuzzle: KPuzzle, random: () => number = Math.random, length?: number): string {
  const model = boxModel(type.box!, type.keepsShape), out: string[] = [];
  const usual = Math.min(60, Math.max(15, (type.turns!.main.length + type.turns!.inner!.length) * 2));
  let pattern = kpuzzle.defaultPattern(), last = '';
  while (out.length < (length ?? usual)) {
    const all = groupsNow(model, look(model, pattern)), others = all.filter((g) => g.name !== last), from = others.length ? others : all;
    const { step, half, name } = from[Math.floor(random() * from.length)]!;
    out.push(half || random() < 0.5 ? step : `${step}'`);
    pattern = pattern.applyAlg(out.at(-1)!);
    last = name;
  }
  return out.join(' ');
}
