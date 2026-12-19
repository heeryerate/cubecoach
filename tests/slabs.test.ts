// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { KPattern } from 'cubing/kpuzzle';
import { puzzleById } from '../src/puzzles';
import { HALF, type Motion } from '../src/sim/blocks';
import { PLASTIC } from '../src/sim/box';
import { arrowsFor, facetAt, pick, type Vec } from '../src/sim/drag';
import { turned } from '../src/sim/gear';
import { kpuzzleFor } from '../src/sim/kpuzzle';
import { fresh, retrace, steps } from '../src/sim/session';
import { isSolved } from '../src/sim/solve';
import { canTurnSlab, motionOf, slabScramble, slabSides, slabsNow, slabSolid, type SlabSide } from '../src/sim/slabs';

const solved = async () => (await kpuzzleFor(puzzleById('cubic-3x3x9')!)).defaultPattern();
const dice = (seed: number) => () => { seed = (seed * 48271) % 2147483647; return seed / 2147483647; };
async function positions(count: number, seed = 5): Promise<KPattern[]> {
  const out = [await solved()], random = dice(seed);
  for (let i = 1; i < count; i++) {
    const all = slabsNow(out.at(-1)!), thin = all.filter((s) => s.thin), from = thin.length && random() < .6 ? thin : all;
    out.push(out.at(-1)!.applyAlg(from[Math.floor(random() * from.length)]!.name + (random() < .5 ? "'" : '')));
  }
  return out;
}
const key = (points: readonly Vec[], shows: number) => `${shows} ${points.map((p) => p.map((n) => Math.round(n * 1e5) + 0).join()).sort().join(' ')}`;
const thinNow = (p: KPattern) => slabsNow(p).filter((s) => s.thin).map((s) => s.name);
const area = ({ outline: [a, b, c] }: SlabSide) => Math.hypot(...a!.map((n, i) => n - b![i]!)) * Math.hypot(...c!.map((n, i) => n - b![i]!));
const minus = (a: Vec, b: Vec) => a.map((n, i) => n - b[i]!) as unknown as Vec;
const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** Every side of the cube is covered exactly, by colours only. */
function whole(sides: SlabSide[]): void {
  for (let axis = 0; axis < 3; axis++) for (const sign of [1, -1]) {
    const here = sides.filter((s) => s.normal[axis] === sign), u = (axis + 1) % 3, v = (axis + 2) % 3;
    for (let x = -4; x <= 4; x++) for (let y = -4; y <= 4; y++) {
      const on = here.filter((s) => [[u, x], [v, y]].every(([a, n]) => {
        const all = s.outline.map((p) => p[a!]! / HALF * 4.5);
        return Math.min(...all) < n! && Math.max(...all) > n!;
      }));
      expect(on).toHaveLength(1);
      expect(on[0]!.shows).not.toBe(PLASTIC);
      expect(on[0]!.outline.every((p) => Math.abs(p[axis]! - sign * HALF) < 1e-9)).toBe(true);
    }
  }
}

describe('3x3x9 Cube', () => {
  it('is solved with squares on top and below, and nine strips high on the other sides', async () => {
    const sides = slabSides(await solved()), square = (2 * HALF / 3) ** 2;
    whole(sides);
    for (let color = 0; color < 6; color++) {
      const own = sides.filter((s) => s.shows === color);
      expect(new Set(own.map((s) => s.normal.join())).size).toBe(1);
      expect(own).toHaveLength(color < 2 ? 9 : 27);
      for (const s of own) expect(area(s)).toBeCloseTo(color < 2 ? square : square / 3);
    }
  });

  it('stays a full cube, and each possible turn carries its slabs to the next position without cutting one', async () => {
    const all = await positions(400);
    all.forEach((at, i) => {
      if (i % 4 === 0) whole(slabSides(at));
      if (i % 20) return;
      const before = new Set(slabSides(at).map((s) => key(s.outline, s.shows)));
      for (const { name, axis, lo, hi } of [...slabsNow(at), ...['x', 'y', 'z'].map((n, a) => ({ name: n, axis: a, lo: -4.5, hi: 4.5 }))]) {
        const sides = slabSides(at, name), motion = motionOf(name)!;
        for (const s of sides) {
          const reach = s.stack === axis ? .5 : 1.5, c = s.cell![axis]!;
          for (const cut of [lo, hi]) expect(Math.abs(c - cut), name).toBeGreaterThanOrEqual(reach);
        }
        expect(sides.filter((s) => before.has(key(s.outline, s.shows)))).toHaveLength(before.size);
        for (const way of [1, -1]) {
          const by: Motion = { ...motion, angle: motion.angle * way };
          const now = sides.map((s) => key(s.turning ? s.outline.map((p) => turned(p, by)) : s.outline, s.shows));
          const next = slabSides(at.applyAlg(way > 0 ? name : `${name}'`), name).map((s) => key(s.outline, s.shows));
          expect(now.sort(), `${name} ${way}`).toEqual(next.sort());
        }
      }
    });
  }, 30000);

  it('turns thin layers only while all stacks of their third stand along the axis', async () => {
    const home = await solved(), after = (alg: string) => thinNow(home.applyAlg(alg)).sort(), upright = ['u', '2u', '3u', '4u', '5d', '4d', '3d', '2d', 'd'].sort();
    expect(after('')).toEqual(upright);
    expect(after("u 3d' E")).toEqual(upright);
    expect(after('R')).toEqual([]);
    expect(after('R R')).toEqual(upright);
    expect(after('R2 u F2 4d')).toEqual(upright);
    expect(after("R M' L'")).toEqual(['f', '2f', '3f', '4f', '5f', 'b', '2b', '3b', '4b'].sort()); // the whole cube, turned
    expect(isSolved(home.applyAlg("R M' L'"))).toBe(true);
    expect(isSolved(home.applyAlg('u 2u 3u 4u'))).toBe(false);
    expect(isSolved(home.applyAlg("u 2u 3u U'"))).toBe(true);
    expect([canTurnSlab(home, "2u'"), canTurnSlab(home, 'r'), canTurnSlab(home.applyAlg('F'), 'u'), canTurnSlab(home.applyAlg('F'), 'E2')]).toEqual([true, false, false, true]);
  });

  it('is scrambled by possible turns that mix strips and directions, and retraces', async () => {
    const home = await solved(), random = dice(11);
    let allWays = 0;
    for (let i = 0; i < 100; i++) {
      const list = steps(slabScramble(random));
      expect(list).toHaveLength(60);
      let at = home;
      for (const step of list) {
        expect(canTurnSlab(at, step), `${step} in ${list.join(' ')}`).toBe(true);
        at = at.applyAlg(step);
      }
      expect(isSolved(at)).toBe(false);
      const sides = slabSides(at);
      const ways = [0, 1, 2].filter((stack) => sides.filter((s) => s.stack === stack).length > 5).length;
      expect(ways).toBeGreaterThan(1);
      if (ways === 3) allWays++;
      // Stacks whose strips are no longer of one colour.
      const stacks = new Map<string, Set<number>>();
      for (const s of sides) if (s.normal[s.stack] === 0) {
        const id = `${s.normal} ${s.cell!.map((n) => Math.round(n / 3) + 0)}`;
        stacks.set(id, (stacks.get(id) ?? new Set()).add(s.shows));
      }
      expect([...stacks.values()].filter((c) => c.size > 1).length / stacks.size).toBeGreaterThan(.6);
      for (const step of retrace(fresh(list))) {
        expect(canTurnSlab(at, step), step).toBe(true);
        at = at.applyAlg(step);
      }
      expect(at.isIdentical(home)).toBe(true);
    }
    console.log(`stacks lie all three ways in ${allWays} of 100 scrambles`);
    expect(allWays).toBeGreaterThan(90); // by chance one way can be missing
  });

  it('every block in sight has arrows that point the way it goes, for a thin layer where it is free', async () => {
    const eye: Vec = [2.5, 3, 4.5], far = Math.hypot(...eye), out = eye.map((n) => n / far) as unknown as Vec, flat = Math.hypot(out[0], out[2]);
    const right: Vec = [out[2] / flat, 0, -out[0] / flat], up = cross(out, right);
    const project = (p: Vec) => { const s = 900 / (far - dot(p, out)); return [dot(p, right) * s, -dot(p, up) * s] as const; };
    for (const at of await positions(40, 3)) {
      const solid = slabSolid(at);
      let seen = 0;
      for (const f of solid.facets) {
        if (facetAt(solid, project, eye, project(f.centre), minus(f.centre, eye)) !== f) continue;
        seen++;
        const arrows = arrowsFor(solid, f, project), from = project(f.centre);
        expect(arrows).toHaveLength(4);
        for (const a of arrows) {
          expect(pick(arrows, a.x * 30, a.y * 30)).toBe(a);
          const motion = motionOf(a.step.replace("'", ''))!, way = minus(turned(f.centre, { ...motion, angle: a.step.endsWith("'") ? -.01 : .01 }), f.centre);
          const to = project(f.centre.map((n, i) => n + way[i]! - dot(way, f.normal) * f.normal[i]!) as unknown as Vec); // the part along the block's own side
          expect((to[0] - from[0]) * a.x + (to[1] - from[1]) * a.y).toBeGreaterThan(0);
          // A whole third is offered only where the thin layer is locked.
          if (!/[a-z]/.test(a.step)) expect(solid.grips.filter((g) => g.size === 1 && Math.abs(dot(g.axis, motion.axis)) === 1 && g.moves(f))).toEqual([]);
        }
      }
      expect(seen).toBeGreaterThanOrEqual(27);
    }
  });
});
