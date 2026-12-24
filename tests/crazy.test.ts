// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { KPattern } from 'cubing/kpuzzle';
import { puzzleById } from '../src/puzzles';
import { crazyOf, crazySides, crazySolid, motionOf } from '../src/sim/crazy';
import type { Vec } from '../src/sim/drag';
import { kpuzzleFor } from '../src/sim/kpuzzle';
import { isSolved } from '../src/sim/solve';

function rotate(p: Vec, k: Vec, angle: number): Vec {
  const c = Math.cos(angle), s = Math.sin(angle), d = (p[0] * k[0] + p[1] * k[1] + p[2] * k[2]) * (1 - c);
  const x: Vec = [k[1] * p[2] - k[2] * p[1], k[2] * p[0] - k[0] * p[2], k[0] * p[1] - k[1] * p[0]];
  return [0, 1, 2].map((i) => p[i]! * c + x[i]! * s + k[i]! * d) as unknown as Vec;
}
const key = (points: Vec[]) => points.map((p) => p.map((n) => (Math.abs(n) < 5e-6 ? 0 : n).toFixed(4)).join()).sort().join(";");
/** What is drawn where: each piece of each part with its colour. */
const drawn = (sides: { pieces: { outline: Vec[] }[]; shows: number }[], move?: (p: Vec) => Vec, moving?: (i: number) => boolean) =>
  new Set(sides.flatMap((s, i) => s.pieces.map((q) => `${s.shows} ${key(q.outline.map((p) => (move && moving?.(i) ? move(p) : p)))}`)));
const solved = async (n: 3 | 4) => (await kpuzzleFor(puzzleById(`crazy-${n}x${n}`)!)).defaultPattern();
const layerTurns = (n: 3 | 4) => [...crazyOf(n).turns.keys()].filter((t) => !['x', 'y', 'z'].includes(t));
let seed = 5;
const random = (m: number) => { seed = (seed * 48271) % 2147483647; return seed % m; };
async function positions(n: 3 | 4, count: number): Promise<KPattern[]> {
  const out = [await solved(n)];
  while (out.length < count) { const now = layerTurns(n); out.push(out.at(-1)!.applyMove(now[random(now.length)]! + ["", "'", '2'][random(3)])); }
  return out;
}

describe.each([3, 4] as const)('Crazy %ix%i', (n) => {
  it('is one colour on every face when solved, and solved only then', async () => {
    const home = await solved(n);
    crazySides(home).forEach((s, i) => expect(s.shows).toBe(crazyOf(n).places[i]!.home)); // the colour of the face it is on
    expect(isSolved(home)).toBe(true);
    expect(isSolved(home.applyMove('R'))).toBe(false);
  });

  it("a turn of a side leaves its own circle, and moves the other circles' parts in its layer", async () => {
    const home = await solved(n), sides = crazySides(home, 'F'), places = crazyOf(n).places;
    places.forEach((p, i) => {
      if (p.face.name === 'F' && p.inside) expect(sides[i]!.turning).toBe(false);
      if (p.face.name === 'F' && !p.inside) expect(sides[i]!.turning).toBe(true);
    });
    expect(places.some((p, i) => p.face.name === 'U' && p.inside && sides[i]!.turning)).toBe(true);
    if (n === 4) places.forEach((p, i) => { if (p.face.name === 'F' && p.inside) expect(crazySides(home, '2F')[i]!.turning).toBe(true); });
  });

  it('every turn carries what is drawn to where the next position draws it', async () => {
    for (const p of await positions(n, 10)) {
      for (const turn of [...layerTurns(n), 'x', 'y']) {
        const sides = crazySides(p, turn), { axis, angle } = motionOf(turn, p)!;
        expect(drawn(sides, (q) => rotate(q, axis, -angle), (i) => sides[i]!.turning), turn).toEqual(drawn(crazySides(p.applyMove(turn))));
      }
    }
  }, 30000);

  it('can be taken hold of by every part in sight', async () => {
    const { facets, grips } = crazySolid(await solved(n));
    expect(grips.length).toBe(n === 3 ? 9 : 12);
    for (const f of facets) expect(f.outline.length).toBeGreaterThan(2);
  });
});

describe('the Crazy 3x3 without a bundled corner (the user had it dropped)', () => {
  it('turns its middle slices as cubers do: M is x\' R L\', E is y\' U D\', S is z F\' B', async () => {
    const k = (await solved(3)).kpuzzle, same = (a: string, b: string) => k.algToTransformation(a).isIdentical(k.algToTransformation(b));
    expect(same('M', "x' R L'")).toBe(true);
    expect(same('E', "y' U D'")).toBe(true);
    expect(same('S', "z F' B")).toBe(true);
  });

  it('offers every turn in every position', async () => {
    for (const p of await positions(3, 30)) expect(crazySolid(p).grips.map((g) => g.step).sort()).toEqual(['B', 'D', 'E', 'F', 'L', 'M', 'R', 'S', 'U']);
  });
});
