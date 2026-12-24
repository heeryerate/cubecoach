import type { KPattern, KPuzzle } from 'cubing/kpuzzle';
import type { PuzzleType } from '../puzzles';
import { boxModel, canTurn } from '../sim/box';
import { kpuzzleFor } from '../sim/kpuzzle';
import { invert, steps } from '../sim/session';
import { canTurnSlab, slabScramble } from '../sim/slabs';
import { isSolved } from '../sim/solve';
import { canSlice, isFlip, square1Solid } from '../sim/square1';
import { halfTurns, randomBoxTurns, randomTurns, turnsOf } from '../sim/turns';
import { loadSearch } from './search';

type Generate = (puzzle: PuzzleType) => Promise<string>;

const generate: Generate = async (puzzle) => {
  if (puzzle.event) {
    // Loaded on first use: the scramble code is large.
    await loadSearch();
    return (await (await import('cubing/scramble')).randomScrambleForEvent(puzzle.event)).toString();
  }
  const kpuzzle = await kpuzzleFor(puzzle), turns = turnsOf(puzzle, kpuzzle);
  const half = halfTurns(turns, kpuzzle);
  for (;;) { // a small puzzle can end up solved
    const scramble = puzzle.id === 'cubic-3x3x9' ? slabScramble() : puzzle.box ? randomBoxTurns(puzzle, kpuzzle, Math.random, puzzle.scrambleLength) : randomTurns(turns, half, Math.random, puzzle.scrambleLength);
    if (!isSolved(kpuzzle.defaultPattern().applyAlg(scramble))) return scramble;
  }
};

/** Keeps one scramble ready per puzzle, so the next one appears at once. */
export class Scrambler {
  private ready = new Map<string, Promise<string>>();
  constructor(private gen: Generate = generate) {}

  next(puzzle: PuzzleType): Promise<string> {
    const current = this.ready.get(puzzle.id) ?? this.gen(puzzle);
    this.ready.delete(puzzle.id);
    return current.then((s) => {
      if (!this.ready.has(puzzle.id)) {
        const ahead = this.gen(puzzle);
        ahead.catch(() => { if (this.ready.get(puzzle.id) === ahead) this.ready.delete(puzzle.id); });
        this.ready.set(puzzle.id, ahead);
      }
      return s;
    });
  }
}

export const scrambler = new Scrambler();

/** The layer a step turns, so that a scramble does not turn one twice in a row. */
const layerOf = (step: string): string => (step.startsWith('(') ? (/^\(0,/.test(step) ? 'bottom' : 'top') : /^E\d*'?$/.test(step) ? 'E' : step.replace(/[2']+$/, ''));

/** Random turns, where the turns possible depend on the position: Square-1 turns as far as a drag does, the 3x3x9 Cube only turns free thin layers. */
function randomLegal(kpuzzle: KPuzzle, n: number, offered: (p: KPattern) => string[]): string {
  let pattern = kpuzzle.defaultPattern(), last = '';
  const out: string[] = [];
  while (out.length < n) {
    const all = offered(pattern), others = all.filter((m) => layerOf(m) !== last), from = others.length ? others : all;
    const step = from[Math.floor(Math.random() * from.length)]!;
    out.push(step);
    pattern = pattern.applyAlg(step);
    last = layerOf(step);
  }
  return out.join(' ');
}

/** Exactly `n` random turns, each one a turn that the simulator can make, that do not leave the puzzle solved. For challenge mode. */
export async function challengeScramble(puzzle: PuzzleType, n: number): Promise<string> {
  const kpuzzle = await kpuzzleFor(puzzle), turns = turnsOf(puzzle, kpuzzle), half = halfTurns(turns, kpuzzle);
  const make = puzzle.box ? () => randomBoxTurns(puzzle, kpuzzle, Math.random, n)
    : puzzle.id === 'square1' ? () => randomLegal(kpuzzle, n, (p) =>
      square1Solid(p).grips.flatMap((g) => [g.step, g.back]).filter((m, i, all) => all.indexOf(m) === i && (!isFlip(m) || canSlice(p))))
    : puzzle.id === 'cubic-3x3x9' ? () => randomLegal(kpuzzle, n, (p) =>
      [...turns.main, ...turns.inner!].flatMap((m) => [m, invert(m, half)]).filter((m) => canTurnSlab(p, m)))
    : () => randomTurns(turns, half, Math.random, n);
  for (let i = 0; ; i++) { // two turns can undo each other on a small puzzle
    const scramble = make();
    if (!isSolved(kpuzzle.defaultPattern().applyAlg(scramble)) || i >= 50) return scramble;
  }
}

/** Whether a scramble, such as one from a shared link, can be made on this puzzle, one step after another. */
export async function fits(puzzle: PuzzleType, scramble: string): Promise<boolean> {
  const kpuzzle = await kpuzzleFor(puzzle), model = puzzle.box && boxModel(puzzle.box, puzzle.keepsShape);
  let pattern = kpuzzle.defaultPattern();
  const list = steps(scramble);
  if (list.length === 0 || list.length > 1000) return false;
  try {
    for (const step of list) {
      if (model && !canTurn(model, pattern, step)) return false;
      if (puzzle.id === 'square1' && isFlip(step) && !canSlice(pattern)) return false;
      if (puzzle.id === 'cubic-3x3x9' && !canTurnSlab(pattern, step)) return false;
      pattern = pattern.applyAlg(step);
    }
  } catch { return false; } // a turn this puzzle does not have
  return true;
}
