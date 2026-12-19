import type { Penalty } from './timer/stats';

/** `puzzle` is a puzzle id. Older histories can also hold `c:<name>`, from pages that no longer exist: they are kept, not shown. */
export interface Solve { id: string; puzzle: string; ms: number; at: number; penalty: Penalty; scramble?: string }

// Every app on hobbyplate.com shares one localStorage, so all keys carry this prefix.
const SOLVES = 'cubecoach:solves';
const UNREADABLE = 'cubecoach:unreadable:';
const SETTINGS = 'cubecoach:settings';
const VERSION = 1;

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

  settings(): Settings {
    let saved: any = {};
    try { saved = JSON.parse(this.s.getItem(SETTINGS) ?? '{}') ?? {}; } catch { /* defaults */ }
    return {
      inspection: saved.inspection === true,
      breakShape: saved.breakShape !== false,
    };
  }
  saveSettings(change: Partial<Settings>): void {
    try { this.s.setItem(SETTINGS, JSON.stringify({ ...this.settings(), ...change })); } catch { /* only a preference */ }
  }
}

/** `breakShape`: turns may bring a rectangular cube out of its shape. */
export interface Settings { inspection: boolean; breakShape: boolean }
