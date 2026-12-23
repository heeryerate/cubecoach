import type { KPattern, KPuzzle } from 'cubing/kpuzzle';
import { applied, retrace, steps, type Session } from './session';

export interface Solver {
  /** `stop` fires at the time limit. */
  find(pattern: KPattern, stop: AbortSignal): Promise<{ toString(): string }>;
  /** It needs the centres at home first. */
  centresHome?: boolean;
  /** Where not every turn is possible in every position. */
  possible?(pattern: KPattern, step: string): boolean;
}

/** Turns of the whole puzzle that reach every way of holding it, as step lists. */
function holds(kpuzzle: KPuzzle): string[][] {
  const known = (m: string) => { try { kpuzzle.moveToTransformation(m); return true; } catch { return false; } };
  // Some boxes can only be turned over by half turns.
  const turns = [['x', 'x2'], ['y', 'y2'], ['z', 'z2'], ['Uv'], ['Rv'], ['Lv'], ['Bv']].flatMap((ms) => ms.find(known) ?? []);
  const found = [{ pattern: kpuzzle.defaultPattern(), path: [] as string[] }];
  for (const at of found) { // grows while it is walked
    for (const m of turns) {
      const pattern = at.pattern.applyMove(m);
      if (!found.some((f) => looksLike(f.pattern, pattern))) found.push({ pattern, path: [...at.path, m] });
    }
  }
  return found.map((f) => f.path);
}

/** Same look. The twist of a one-colour centre cannot be seen, so it does not count, except on the Arrow Cubes (sim/arrows.ts). */
function looksLike(a: KPattern, b: KPattern): boolean {
  const twistSeen = a.kpuzzle.definition.name.startsWith('arrow_cube');
  return a.kpuzzle.definition.orbits.every(({ orbitName }) => {
    const x = a.patternData[orbitName]!, y = b.patternData[orbitName]!;
    return x.pieces.every((p, i) => p === y.pieces[i] && ((!twistSeen && orbitName.startsWith('CENTERS')) || x.orientation[i] === y.orientation[i]));
  });
}

/** Solved, however the puzzle is held. */
export function isSolved(pattern: KPattern): boolean {
  const solved = pattern.kpuzzle.defaultPattern();
  return looksLike(pattern, solved) || holds(pattern.kpuzzle).some((h) => looksLike(h.reduce((p, m) => p.applyMove(m), pattern), solved));
}

const centresHome = (p: KPattern): boolean => {
  const solved = p.kpuzzle.defaultPattern();
  return Object.keys(p.patternData).filter((o) => o.startsWith('CENTERS'))
    .every((o) => p.patternData[o]!.pieces.every((x, i) => x === solved.patternData[o]!.pieces[i]));
};

export interface Solution { steps: string[]; kind: 'computer' | 'retrace' }

/**
 * A computer solution if there is a solver and its answer, once applied, really solves the puzzle.
 * Otherwise the way back. Never rejects because of the solver.
 */
export async function solve(kpuzzle: KPuzzle, session: Session, solver?: Solver, limitMs = 8000): Promise<Solution> {
  const pattern = kpuzzle.defaultPattern().applyAlg(applied(session).join(' '));
  if (isSolved(pattern)) return { steps: [], kind: 'computer' };
  if (solver) {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const stop = new AbortController();
    try {
      // Slices and whole turns move the centres.
      const hold = !solver.centresHome || centresHome(pattern) ? [] : holds(kpuzzle).find((h) => centresHome(h.reduce((p, m) => p.applyMove(m), pattern))) ?? [];
      const held = hold.reduce((p, m) => p.applyMove(m), pattern);
      const late = new Promise<never>((_, fail) => { timer = setTimeout(() => { fail(new Error('timeout')); stop.abort(); }, limitMs); });
      const found = [...hold, ...steps((await Promise.race([solver.find(held, stop.signal), late])).toString())];
      let at = pattern;
      for (const step of found) {
        if (solver.possible && !solver.possible(at, step)) throw new Error(`impossible turn: ${step}`);
        at = at.applyAlg(step);
      }
      if (isSolved(at)) return { steps: found, kind: 'computer' };
    } catch { /* retrace instead */ } finally { clearTimeout(timer); }
  }
  return { steps: retrace(session), kind: 'retrace' };
}
