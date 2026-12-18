export type Penalty = 'none' | '+2' | 'dnf';
export interface Timed { ms: number; penalty: Penalty }

/** The time that counts. A DNF is Infinity, so it sorts as the worst. */
export const result = (s: Timed): number => (s.penalty === 'dnf' ? Infinity : s.ms + (s.penalty === '+2' ? 2000 : 0));

/** Average of the solves without the best and the worst. Two or more DNFs make it a DNF (Infinity). */
export function trimmedAverage(solves: readonly Timed[]): number {
  const kept = solves.map(result).sort((a, b) => (a === b ? 0 : a - b)).slice(1, -1);
  const mean = kept.reduce((a, b) => a + b, 0) / kept.length;
  return mean === Infinity ? mean : Math.round(mean / 10) * 10;
}

export interface Summary {
  count: number;
  best?: number;
  ao5?: number;
  ao12?: number;
  bestAo5?: number;
  bestAo12?: number;
}

/** `solves` are oldest first. A figure is missing until there are enough solves. */
export function summarize(solves: readonly Timed[]): Summary {
  const averages = (n: number): number[] => {
    const out: number[] = [];
    for (let i = n; i <= solves.length; i++) out.push(trimmedAverage(solves.slice(i - n, i)));
    return out;
  };
  const min = (xs: number[]) => (xs.length ? xs.reduce((a, b) => Math.min(a, b)) : undefined);
  const five = averages(5), twelve = averages(12);
  return { count: solves.length, best: min(solves.map(result)), ao5: five.at(-1), ao12: twelve.at(-1),
    bestAo5: min(five), bestAo12: min(twelve) };
}

export function formatTime(ms: number | undefined): string {
  if (ms === undefined) return '–';
  if (ms === Infinity) return 'DNF';
  const cs = Math.floor(ms / 10);
  const rest = `${String(Math.floor(cs / 100) % 60)}.${String(cs % 100).padStart(2, '0')}`;
  const minutes = Math.floor(cs / 6000), hours = Math.floor(minutes / 60);
  if (!minutes) return rest;
  const tail = rest.padStart(5, '0');
  return hours ? `${hours}:${String(minutes % 60).padStart(2, '0')}:${tail}` : `${minutes}:${tail}`;
}

/** A solve as the history shows it: "14.02+" includes the two seconds. */
export const formatSolve = (s: Timed): string => formatTime(result(s)) + (s.penalty === '+2' ? '+' : '');
