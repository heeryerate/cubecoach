import type { Penalty } from './timer/stats';

/** `puzzle` is a puzzle id. Older histories can also hold `c:<name>`, from pages that no longer exist: they are kept, not shown. */
export interface Solve { id: string; puzzle: string; ms: number; at: number; penalty: Penalty; scramble?: string }

// Every app on hobbyplate.com shares one localStorage, so all keys carry this prefix.
const SOLVES = 'cubecoach:solves';
const UNREADABLE = 'cubecoach:unreadable:';
const SETTINGS = 'cubecoach:settings';
const CHALLENGE = 'cubecoach:challenge';
/** Not under UNREADABLE: the warning there is about times. */
const UNREADABLE_CHALLENGE = 'cubecoach:unreadable-challenge:';
const VERSION = 1;

/** Challenge progress of one puzzle: how often a scramble of each number of turns was solved. */
export type Progress = Record<number, number>;
/** Solves of one number of turns that mark it as done. */
export const DONE_AFTER = 3;
/** The numbers of turns a challenge offers (the user's choice): every one up to 10, then by twos up to 20, then by fives up to 50. */
export const CHALLENGE_TURNS: readonly number[] = [2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 14, 16, 18, 20, 25, 30, 35, 40, 45, 50];

const isProgress = (x: any): x is Progress => !!x && typeof x === 'object' && !Array.isArray(x) &&
  Object.entries(x).every(([n, k]) => /^\d+$/.test(n) && Number.isInteger(k) && (k as number) >= 0);

const isSolve = (x: any): x is Solve =>
  !!x && typeof x === 'object' && typeof x.id === 'string' && x.id !== '' && typeof x.puzzle === 'string' && x.puzzle !== '' &&
  Number.isFinite(x.ms) && x.ms >= 0 && Number.isFinite(x.at) && Math.abs(x.at) <= 8.64e15 &&
  ['none', '+2', 'dnf'].includes(x.penalty) && (x.scramble === undefined || typeof x.scramble === 'string');

/** Throws if the text is not a CubeCoach history at all. */
function parse(text: string): { solves: Solve[]; invalid: number } {
  const data = JSON.parse(text);
  if (!data || data.version !== VERSION || !Array.isArray(data.solves)) throw new Error('not a CubeCoach history');
  const solves = data.solves.filter(isSolve);
  return { solves, invalid: data.solves.length - solves.length };
}

export const newId = (): string => Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);

export class Store {
  constructor(private s: Storage) {}

  /** Oldest first. Unreadable data is set aside under its own key, never dropped. */
  solves(): Solve[] {
    const text = this.s.getItem(SOLVES);
    if (text === null) return [];
    let solves: Solve[] = [], bad = true;
    try { const r = parse(text); solves = r.solves; bad = r.invalid > 0; } catch { /* kept below */ }
    if (bad) {
      this.s.setItem(UNREADABLE + newId(), text); // if this throws, the original stays untouched
      this.write(solves);
    }
    return solves;
  }

  private write(solves: Solve[]): void {
    this.s.setItem(SOLVES, JSON.stringify({ version: VERSION, solves }));
  }

  /** Re-reads before each change, so two open tabs do not erase each other's solves. */
  private change(f: (solves: Solve[]) => Solve[]): void { this.write(f(this.solves())); }

  add(solve: Solve): void { this.change((all) => [...all, solve].sort((a, b) => a.at - b.at)); }
  setPenalty(id: string, penalty: Penalty): void { this.change((all) => all.map((s) => (s.id === id ? { ...s, penalty } : s))); }
  remove(id: string): void { this.change((all) => all.filter((s) => s.id !== id)); }

  private unreadableKeys(): string[] {
    return Array.from({ length: this.s.length }, (_, i) => this.s.key(i)!).filter((k) => k.startsWith(UNREADABLE));
  }
  unreadable(): string[] { return this.unreadableKeys().map((k) => this.s.getItem(k)!); }
  discardUnreadable(): void { this.unreadableKeys().forEach((k) => this.s.removeItem(k)); }

  /** Unreadable progress is set aside under its own key, never dropped. */
  private allProgress(): Record<string, Progress> {
    const text = this.s.getItem(CHALLENGE);
    if (text === null) return {};
    try {
      const data = JSON.parse(text);
      if (data?.version === VERSION && data.progress && typeof data.progress === 'object' && Object.values(data.progress).every(isProgress)) return data.progress;
    } catch { /* set aside below */ }
    this.s.setItem(UNREADABLE_CHALLENGE + newId(), text);
    this.s.removeItem(CHALLENGE);
    return {};
  }
  progress(puzzle: string): Progress { return this.allProgress()[puzzle] ?? {}; }
  /** Counts one solve of a scramble of `turns` turns, and gives the new count. Re-reads first, as `change` does. */
  addChallengeSolve(puzzle: string, turns: number): number {
    const all = this.allProgress(), mine = { ...all[puzzle] }, count = (mine[turns] ?? 0) + 1;
    mine[turns] = count;
    this.s.setItem(CHALLENGE, JSON.stringify({ version: VERSION, progress: { ...all, [puzzle]: mine } }));
    return count;
  }

  settings(): Settings {
    let saved: any = {};
    try { saved = JSON.parse(this.s.getItem(SETTINGS) ?? '{}') ?? {}; } catch { /* defaults */ }
    return {
      inspection: saved.inspection === true,
      breakShape: saved.breakShape !== false,
      ...(typeof saved.timerPuzzle === 'string' ? { timerPuzzle: saved.timerPuzzle } : {}),
      ...(typeof saved.showScrambled === 'boolean' ? { showScrambled: saved.showScrambled } : {}),
      ...(BACK_VIEWS.includes(saved.backView) ? { backView: saved.backView } : {}),
      ...(SPEEDS.includes(saved.speed) ? { speed: saved.speed } : {}),
    };
  }
  saveSettings(change: Partial<Settings>): void {
    try { this.s.setItem(SETTINGS, JSON.stringify({ ...this.settings(), ...change })); } catch { /* only a preference */ }
  }
}

/** How the view from behind is shown: not at all, small in the top left corner (the default), or as large as the front, beside it. */
export const BACK_VIEWS = ['off', 'thumb', 'side'] as const;
export type BackView = typeof BACK_VIEWS[number];
/** How fast turns are shown, as a multiple of the library's pace (the user's wish, 2026-12-26). Unset means 4, as before. */
export const SPEEDS = [.5, 1, 2, 4, 8] as const;
export type Speed = typeof SPEEDS[number];

/**
 * `breakShape`: turns may bring a rectangular cube out of its shape. `timerPuzzle`: the puzzle last chosen on the timer page.
 * `backView`: unset means `thumb`.
 */
export interface Settings { inspection: boolean; breakShape: boolean; timerPuzzle?: string; showScrambled?: boolean; backView?: BackView; speed?: Speed }
