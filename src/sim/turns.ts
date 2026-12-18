import type { KPuzzle } from 'cubing/kpuzzle';
import type { PuzzleType, Turns } from '../puzzles';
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
  return new Set(Object.values(turns).flat().filter((m) => solved.applyAlg(m).applyAlg(m).isIdentical(solved)));
}

/** A scramble for puzzles that have no official kind: random turns, never the same layer twice in a row. */
export function randomTurns(turns: Turns, half: ReadonlySet<string>, random: () => number = Math.random): string {
  const names = [...turns.main, ...(turns.inner ?? [])];
  const out: string[] = [];
  let last = '';
  for (let left = Math.min(60, Math.max(15, names.length * 2)); left > 0;) {
    const m = names[Math.floor(random() * names.length)]!;
    if (m === last && names.length > 1) continue;
    last = m;
    out.push(random() < 0.5 ? m : invert(m, half));
    left--;
  }
  return out.join(' ');
}
