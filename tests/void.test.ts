// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { KPattern } from 'cubing/kpuzzle';
import { puzzleById } from '../src/puzzles';
import { PLASTIC } from '../src/sim/box';
import type { Vec } from '../src/sim/drag';
import { kpuzzleFor } from '../src/sim/kpuzzle';
import { fresh } from '../src/sim/session';
import { isSolved, solve } from '../src/sim/solve';
import { motionOf, solveVoid, voidSides } from '../src/sim/void';

const solved = async () => (await kpuzzleFor(puzzleById('void-cube')!)).defaultPattern();
const TURNS = ['U', 'D', 'L', 'R', 'F', 'B', 'M', 'E', 'S'];
const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
/** Turns a point about a unit axis (Rodrigues). */
function rotate(p: Vec, k: Vec, angle: number): Vec {
  const c = Math.cos(angle), s = Math.sin(angle), d = dot(p, k) * (1 - c);
  const x: Vec = [k[1] * p[2] - k[2] * p[1], k[2] * p[0] - k[0] * p[2], k[0] * p[1] - k[1] * p[0]];
  return [0, 1, 2].map((i) => p[i]! * c + x[i]! * s + k[i]! * d) as unknown as Vec;
}
let seed = 7;
const random = (n: number) => { seed = (seed * 48271) % 2147483647; return seed % n; };
/** Whether a permutation is odd, by its cycles. */
const odd = (pieces: readonly number[]) => {
  const seen = new Set<number>();
  let cycles = 0;
  pieces.forEach((_, i) => { if (!seen.has(i)) cycles++; for (let j = i; !seen.has(j); j = pieces[j]!) seen.add(j); });
  return (pieces.length - cycles) % 2 === 1;
};

describe('Void Cube', () => {
  it('is a cube of 20 blocks with one colour on each side, and a hole through each', async () => {
    const all = voidSides(await solved()), stickers = all.filter((s) => s.shows !== PLASTIC), half = Math.max(...all.flatMap((s) => s.outline.flat()));
    const held = new Map([['0,1,0', 0], ['0,-1,0', 1], ['-1,0,0', 2], ['1,0,0', 3], ['0,0,1', 4], ['0,0,-1', 5]]), count = new Map<string, number>();
    for (const s of stickers) {
      const key = s.normal.map((n) => Math.round(n) + 0).join();
      expect(s.shows, key).toBe(held.get(key));
      for (const p of s.outline) expect(dot(p, s.normal)).toBeCloseTo(half);
      count.set(key, (count.get(key) ?? 0) + 1);
    }
    expect([...count.values()]).toEqual([8, 8, 8, 8, 8, 8]);
    const names = [...new Set(all.map((s) => s.piece))];
    expect(names).toHaveLength(20);
    for (const name of names) {
      const own = all.filter((s) => s.piece === name), points = own.flatMap((s) => s.outline);
      expect(own).toHaveLength(6);
      const middle = [0, 1, 2].map((i) => points.reduce((n, p) => n + p[i]!, 0) / points.length) as unknown as Vec;
      for (const s of own) expect(dot(s.normal, s.centre) - dot(s.normal, middle)).toBeCloseTo(half / 3); // they face outwards
      for (const axis of [0, 1, 2]) { // nothing in the way of a look through the middle
        expect([0, 1, 2].some((i) => i !== axis && points.every((p) => Math.abs(p[i]!) > half / 3 - 1e-9))).toBe(true);
      }
    }
  });

  it('every turn carries the blocks and their colours to where the next position draws them', async () => {
    const key = (points: Vec[], shows: number) => `${shows} ${points.map((p) => p.map((n) => Math.round(n * 1e6) + 0).join()).sort().join(' ')}`;
    let at = await solved();
    for (let i = 0; i < 30; i++) {
      for (const turn of [...TURNS, 'x', 'y', 'z']) for (const way of [1, -1]) {
        const { axis, angle } = motionOf(turn)!;
        const turned = voidSides(at).map((s) => key(s.outline.map((p) => (s.turns.includes(turn) ? rotate(p, axis, -angle * way) : p)), s.shows));
        expect(turned.sort(), `${turn} ${way}`).toEqual(voidSides(at.applyAlg(way > 0 ? turn : `${turn}'`)).map((s) => key(s.outline, s.shows)).sort());
      }
      at = at.applyAlg(TURNS[random(9)]!);
    }
  });

  it('is solved when it looks solved', async () => {
    const home = await solved();
    for (const a of ['', 'x', 'y', 'z']) for (const b of ['', 'x2', 'y', "y'", 'z', "z'"]) expect(isSolved(home.applyAlg(`${a} ${b}`))).toBe(true);
    expect(isSolved(home.applyAlg("M' E M E'"))).toBe(true); // moves nothing but the centres it does not have
    for (const a of ['M', 'E2', "S'", 'R', 'M E']) expect(isSolved(home.applyAlg(a)), a).toBe(false);
  });

  it('asks the 3x3 solver only what it can solve, and gives its answer', async () => {
    const home = await solved();
    let middle = 0;
    for (let i = 0; i < 60; i++) {
      const turns = Array.from({ length: 1 + random(12) }, () => TURNS[random(9)]!);
      let asked: KPattern | undefined;
      const answer = await solveVoid(home.applyAlg(turns.join(' ')), async (p) => { asked = p; return "R U'"; });
      expect(asked!.patternData['CENTERS']!.pieces).toEqual([0, 1, 2, 3, 4, 5]);
      expect(odd(asked!.patternData['EDGES']!.pieces)).toBe(odd(asked!.patternData['CORNERS']!.pieces));
      const parity = turns.filter((t) => 'MES'.includes(t)).length % 2 === 1;
      expect(answer).toBe(parity ? "M R U'" : "R U'");
      if (parity) middle++;
    }
    expect(middle).toBeGreaterThan(10);
    const find = (p: KPattern) => solveVoid(p, async () => "M2 U'"); // what would be left after the first M
    expect(await solve(home.kpuzzle, fresh(['U', 'M']), { find, centresHome: true })).toEqual({ steps: ['M', 'M2', "U'"], kind: 'computer' });
  });
});
