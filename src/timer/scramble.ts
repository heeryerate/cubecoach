import type { PuzzleType } from '../puzzles';
import { kpuzzleFor } from '../sim/kpuzzle';
import { halfTurns, randomTurns, turnsOf } from '../sim/turns';
import { loadSearch } from './search';

type Generate = (puzzle: PuzzleType) => Promise<string>;

const generate: Generate = async (puzzle) => {
  if (puzzle.event) {
    // Loaded on first use: the scramble code is large.
    await loadSearch();
    return (await (await import('cubing/scramble')).randomScrambleForEvent(puzzle.event)).toString();
  }
  const kpuzzle = await kpuzzleFor(puzzle), turns = turnsOf(puzzle, kpuzzle);
  return randomTurns(turns, halfTurns(turns, kpuzzle));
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
