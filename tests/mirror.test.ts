// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { KPattern } from 'cubing/kpuzzle';
import { puzzleById } from '../src/puzzles';
import { PLASTIC, RADIUS } from '../src/sim/box';
import { arrowsFor, facetAt, pick, type Vec } from '../src/sim/drag';
import { turned } from '../src/sim/gear';
import { kpuzzleFor } from '../src/sim/kpuzzle';
import { mirrorSides, mirrorSolid, motionOf, widthOf } from '../src/sim/mirror';
import { isSolved } from '../src/sim/solve';

const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const minus = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const range = (points: Vec[], axis: number) => [Math.min(...points.map((p) => p[axis]!)), Math.max(...points.map((p) => p[axis]!))] as const;
const blocksOf = (p: KPattern) => [...Map.prototype.values.call(mirrorSides(p).reduce((all, s) => all.set(s.piece, [...(all.get(s.piece) ?? []), ...s.outline]), new Map<string, Vec[]>()))] as Vec[][];
const sizes = (points: Vec[]) => [0, 1, 2].map((a) => { const [lo, hi] = range(points, a); return hi - lo; });

describe.each([3, 4])('Mirror Cube of %i layers', (n) => {
  const solved = async () => (await kpuzzleFor(puzzleById(n === 3 ? 'mirror-cube' : 'mirror-4x4')!)).defaultPattern();
  const FACES = ['U', 'D', 'L', 'R', 'F', 'B'], TURNS = [...FACES, ...(n === 3 ? ['M', 'E', 'S'] : FACES.map((f) => `2${f}`))], WIDE = FACES.map((f) => `${f}w`), WIDTH = widthOf(n);
  const isCube = (p: KPattern) => sizes(blocksOf(p).flat()).every((x) => Math.abs(x - WIDTH) < 1e-9);
  let seed = 7;
  const random = (m: number) => { seed = (seed * 48271) % 2147483647; return seed % m; };
  async function positions(count: number): Promise<KPattern[]> {
    const out = [await solved()];
    while (out.length < count) out.push(out.at(-1)!.applyAlg(TURNS[random(TURNS.length)]! + (random(2) ? "'" : '')));
    return out;
  }

  it('is a full cube with silver sides outside only, and only blocks that are alike on a plain cube have the same size', async () => {
    const home = await solved(), all = mirrorSides(home), blocks = blocksOf(home), silver = all.filter((s) => s.shows !== PLASTIC);
    expect(isCube(home)).toBe(true);
    expect([blocks.length, silver.length]).toEqual([n ** 3 - (n - 2) ** 3, 6 * n * n]);
    const whole = blocks.flat();
    for (const s of all) {
      const axis = s.normal.findIndex((n) => Math.abs(n) > .5), edge = range(whole, axis)[s.normal[axis]! > 0 ? 1 : 0];
      expect(Math.abs(s.centre[axis]! - edge) < 1e-9, `${s.piece} ${s.ord}`).toBe(s.shows !== PLASTIC);
      const own = all.filter((o) => o.piece === s.piece).flatMap((o) => o.outline);
      expect(dot(s.normal, s.centre)).toBeGreaterThan(dot(s.normal, own.reduce<Vec>((m, p) => [m[0] + p[0] / 24, m[1] + p[1] / 24, m[2] + p[2] / 24], [0, 0, 0]))); // outwards
    }
    const volume = blocks.reduce((n, b) => n + sizes(b).reduce((x, y) => x * y), 0);
    expect(volume).toBeCloseTo(WIDTH ** 3 * (1 - ((n - 2) / n) ** 3)); // all but the middle
    expect(new Set(blocks.map((b) => sizes(b).map((n) => n.toFixed(6)).sort().join())).size).toBe(26); // 8 corners, 12 edges, 6 sides
  });

  it('every turn carries the blocks to where the next position draws them, and cuts none', async () => {
    const key = (points: Vec[], shows: number) => `${shows} ${points.map((p) => p.map((n) => Math.round(n * 1e6) + 0).join()).sort().join(' ')}`;
    for (const at of await positions(30)) for (const turn of [...TURNS, ...WIDE, 'x', 'y', 'z']) {
      const motion = motionOf(turn)!, sides = mirrorSides(at), axis = motion.axis.findIndex((n) => Math.abs(n) > .5);
      const layers = 'xyz'.includes(turn) ? blocksOf(at).length : (/^[MES2]/.test(turn) ? 0 : n * n) + (/^[MES2]|w/.test(turn) ? 4 * (n - 1) : 0);
      expect(new Set(sides.filter((s) => s.turns.includes(turn)).map((s) => s.piece)).size, turn).toBe(layers);
      for (const way of [1, -1]) {
        const now = sides.map((s) => key(s.outline.map((p) => (s.turns.includes(turn) ? turned(p, { ...motion, angle: motion.angle * way }) : p)), s.shows));
        expect(now.sort(), `${turn} ${way}`).toEqual(mirrorSides(at.applyAlg(way > 0 ? turn : `${turn}'`)).map((s) => key(s.outline, s.shows)).sort());
      }
      for (const b of blocksOf(at)) for (const cut of Array.from({ length: n - 1 }, (_, i) => (i + 1 - n / 2) * WIDTH / n)) { // the planes between layers
        const [lo, hi] = range(b, axis);
        expect(lo > cut - 1e-9 || hi < cut + 1e-9).toBe(true);
      }
    }
  }, 30000);

  it('is a cube just when it is solved, and never leaves the picture', async () => {
    const home = await solved();
    for (const a of ['', 'x', 'y', 'z']) for (const b of ['', 'x2', 'y', "y'", 'z', "z'"]) {
      const at = home.applyAlg(`${a} ${b}`);
      expect([isCube(at), isSolved(at)]).toEqual([true, true]);
    }
    for (const alg of n === 4 ? ['R', '2R', 'Uw2', '2F2', "R 2R 2L' L'", "Rw Lw'", 'R L2'] : ['R', 'M', 'E2', 'U2', "R M' L'", "R L' F2 B2 R L' U R L' F2 B2 R L' D'"]) expect(isCube(home.applyAlg(alg)), alg).toBe(isSolved(home.applyAlg(alg)));
    for (const at of await positions(200)) {
      expect(isCube(at)).toBe(isSolved(at));
      for (const p of blocksOf(at).flat()) expect(Math.hypot(...p)).toBeLessThan(RADIUS + 1e-9);
    }
  }, 30000);

  it('every block in sight has arrows that point the way it goes', async () => {
    const eye: Vec = [2.5, 3, 4.5], far = Math.hypot(...eye), out = eye.map((n) => n / far) as unknown as Vec, flat = Math.hypot(out[0], out[2]);
    const right: Vec = [out[2] / flat, 0, -out[0] / flat], up = cross(out, right);
    const project = (p: Vec) => { const s = 900 / (far - dot(p, out)); return [dot(p, right) * s, -dot(p, up) * s] as const; };
    for (const at of await positions(30)) {
      const solid = mirrorSolid(at);
      let seen = 0;
      for (const f of solid.facets) {
        if (facetAt(solid, project, eye, project(f.centre), minus(f.centre, eye)) !== f) continue;
        seen++;
        const arrows = arrowsFor(solid, f, project);
        expect(arrows.length).toBeGreaterThanOrEqual(2);
        for (const a of arrows) {
          expect(pick(arrows, a.x * 30, a.y * 30)).toBe(a);
          const way = minus(turned(f.centre, { ...motionOf(a.step.replace("'", ''))!, angle: a.step.endsWith("'") ? -.001 : .001 }), f.centre), along = dot(way, f.normal);
          const from = project(f.centre), to = project(f.centre.map((n, i) => n + way[i]! - along * f.normal[i]!) as unknown as Vec);
          expect((to[0] - from[0]) * a.x + (to[1] - from[1]) * a.y).toBeGreaterThan(0);
        }
      }
      expect(seen).toBeGreaterThan(15);
    }
  });
});
