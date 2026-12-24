/** What happened to a simulated puzzle, as a list of steps that can be walked in both directions. */
export interface Session {
  scramble: string[];
  /** Turns that undo themselves. */
  half: ReadonlySet<string>;
  moves: string[];
  /** How many of `moves` are applied. */
  pos: number;
  /** Set while the list ends in a solution: where it starts, and how it was found. */
  solution?: { from: number; kind: 'computer' | 'retrace' };
}

export const fresh = (scramble: string[] = [], half: ReadonlySet<string> = new Set()): Session => ({ scramble, half, moves: [], pos: 0 });

/** Splits notation into steps. A Square-1 pair such as "(1, -2)" is one step. */
export const steps = (alg: string): string[] => alg.match(/\([^)]*\)|\/|[^\s()/]+/g) ?? [];

/** The step that undoes this one. */
export function invert(step: string, half?: ReadonlySet<string>): string {
  if (step === '/' || step === '_LSLASH_' || half?.has(step)) return step; // Square-1's flips, of either half
  if (step.startsWith('(')) return step.replace(/-?\d+/g, (n) => String(-Number(n) || 0));
  if (step.endsWith('++')) return step.slice(0, -2) + '--';
  if (step.endsWith('--')) return step.slice(0, -2) + '++';
  if (/\d[+-]$/.test(step)) return step.slice(0, -1) + (step.endsWith('+') ? '-' : '+'); // Clock
  return step.endsWith("'") ? step.slice(0, -1) : step + "'";
}

/** A new turn. Steps after the current position are dropped, as undo does in an editor. */
export const turn = (s: Session, step: string): Session =>
  ({ scramble: s.scramble, half: s.half, moves: [...s.moves.slice(0, s.pos), step], pos: s.pos + 1 });

export const goTo = (s: Session, pos: number): Session => ({ ...s, pos: Math.max(0, Math.min(s.moves.length, pos)) });

/** Everything that leads to the current position. */
export const applied = (s: Session): string[] => [...s.scramble, ...s.moves.slice(0, s.pos)];

/** Undoes everything applied. Steps that cancel each other are left out. */
export function retrace(s: Session): string[] {
  const kept: string[] = [];
  for (const step of applied(s)) {
    if (kept.at(-1) === invert(step, s.half)) kept.pop(); else kept.push(step);
  }
  return kept.reverse().map((step) => invert(step, s.half));
}

export const withSolution = (s: Session, solution: string[], kind: 'computer' | 'retrace'): Session =>
  ({ scramble: s.scramble, half: s.half, moves: [...s.moves.slice(0, s.pos), ...solution], pos: s.pos, solution: { from: s.pos, kind } });

/** A bookmark: the moves applied now. */
export const mark = (s: Session): string[] => s.moves.slice(0, s.pos);

/**
 * Back to a bookmark. If it lies on the current moves, the later ones stay to be redone, a solution too; otherwise its own moves
 * become the list.
 */
export function backTo(s: Session, marked: readonly string[]): Session {
  if (marked.length <= s.moves.length && marked.every((m, i) => s.moves[i] === m)) return goTo(s, marked.length);
  return { scramble: s.scramble, half: s.half, moves: [...marked], pos: marked.length };
}

/** A bookmark that can lie on another scramble too, such as the solved puzzle: a scramble and the moves after it. */
export interface Mark { scramble: string[]; moves: string[] }
export const markOf = (s: Session): Mark => ({ scramble: s.scramble, moves: mark(s) });
const same = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((m, i) => m === b[i]);
export const sameMark = (a: Mark, b: Mark): boolean => same(a.scramble, b.scramble) && same(a.moves, b.moves);

/** Back to a bookmark: along this scramble's moves as `backTo` does, or on its own scramble. */
export function backToMark(s: Session, m: Mark): Session {
  if (same(s.scramble, m.scramble)) return backTo(s, m.moves);
  return { scramble: m.scramble, half: s.half, moves: [...m.moves], pos: m.moves.length };
}
