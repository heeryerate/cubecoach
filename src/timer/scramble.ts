import type { PuzzleType } from '../puzzles';
import { kpuzzleFor } from '../sim/kpuzzle';
import { slabScramble } from '../sim/slabs';
import { isSolved } from '../sim/solve';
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
