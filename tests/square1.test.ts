// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { KPattern } from 'cubing/kpuzzle';
import { puzzleById } from '../src/puzzles';
import { COLORS, PLASTIC } from '../src/sim/box';
import { arrowsFor, facetAt, pick, type Grip, type Vec } from '../src/sim/drag';
import { kpuzzleFor } from '../src/sim/kpuzzle';
import { isSolved } from '../src/sim/solve';
import { canSlice, isFlip, LEFT_FLIP, square1Sides, square1Solid, type Side } from '../src/sim/square1';

const solved = async () => (await kpuzzleFor(puzzleById('square1')!)).defaultPattern();
/** The same positions every time: random turns, the middle too, slicing where that is possible. */
async function positions(count = 150): Promise<KPattern[]> {
  let seed = 7, at = await solved();
  const random = (n: number) => { seed = (seed * 48271) % 2147483647; return seed % n; }, out = [at];
  while (out.length < count) {
    at = at.applyAlg(`(${random(12) - 5}, ${random(12) - 5}) E${random(12)}`);
    out.push(at);
    if (canSlice(at)) out.push(at = at.applyAlg(random(2) ? '/' : LEFT_FLIP));
  }
  return out;
}
const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const minus = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
/** Turns a point about a unit axis (Rodrigues). */
function rotate(p: Vec, k: Vec, angle: number): Vec {
  const c = Math.cos(angle), s = Math.sin(angle), d = dot(p, k) * (1 - c);
  const x: Vec = [k[1] * p[2] - k[2] * p[1], k[2] * p[0] - k[0] * p[2], k[0] * p[1] - k[1] * p[0]];
  return [0, 1, 2].map((i) => p[i]! * c + x[i]! * s + k[i]! * d) as unknown as Vec;
}
const distance = (a: Vec, b: Vec) => Math.hypot(...minus(a, b));

describe('Square-1 in space', () => {
  it('is a cube when solved, with one colour on each side', async () => {
    const sides = square1Sides(await solved()), half = Math.max(...sides.flatMap((s) => s.outline.flat()));
    const names = new Map<string, number>([['0,1,0', 1], ['0,-1,0', 0], ['-1,0,0', 5], ['1,0,0', 4], ['0,0,1', 3], ['0,0,-1', 2]]); // as cubing.js holds it
    const area = new Map<string, number>();
    for (const s of sides) {
      const axis = s.normal.findIndex((n) => Math.abs(n) > .999), outside = axis >= 0 && Math.abs(Math.abs(s.centre[axis]!) - half) < 1e-9;
      if (!outside) { expect(s.shows).toBe(PLASTIC); continue; }
      const key = s.normal.map((n) => Math.round(n) + 0).join();
      expect(COLORS[s.shows], key).toBe(COLORS[names.get(key)!]);
      let twice: Vec = [0, 0, 0];
      s.outline.forEach((p, i) => { const q = s.outline[(i + 1) % s.outline.length]!; twice = [twice[0] + p[1] * q[2] - p[2] * q[1], twice[1] + p[2] * q[0] - p[0] * q[2], twice[2] + p[0] * q[1] - p[1] * q[0]]; });
      area.set(key, (area.get(key) ?? 0) + dot(twice, s.normal) / 2);
    }
    expect(area.size).toBe(6);
    for (const a of area.values()) expect(a).toBeCloseTo(4 * half * half);
  });

  it('every turn carries the blocks to where the next position draws them', async () => {
    for (const pattern of await positions()) {
      const { facets, grips } = square1Solid(pattern);
      for (const g of grips) for (const step of [g.step, g.back]) {
        const steps = isFlip(step) ? 6 : Number(step.match(/[1-9]/)?.[0] ?? 1), angle = (step === g.step ? -1 : 1) * steps * Math.PI / 6;
        if (step === g.step) expect(angle).toBeCloseTo(g.angle);
        if (isFlip(step) && !canSlice(pattern)) continue;
        const after = new Map(square1Sides(pattern.applyAlg(step)).map((s) => [`${s.piece} ${s.ord}`, s]));
        expect(after.size).toBe(facets.length);
        for (const f of facets as Side[]) {
          const to = after.get(`${f.piece} ${f.ord}`)!;
          expect(to.shows).toBe(f.shows);
          f.outline.forEach((p, i) => { if (distance(g.moves(f) ? rotate(p, g.axis, angle) : p, to.outline[i]!) > 1e-9) throw new Error(`${step} misplaces ${f.piece}`); });
        }
      }
      expect(pattern.applyAlg('/').isIdentical(pattern.applyAlg("_SLASH_'"))).toBe(true);
    }
  });

  it('no two blocks are in the same place', async () => {
    for (const pattern of await positions()) {
      const sides = square1Sides(pattern), blocks = [...new Set(sides.map((s) => s.piece))].map((piece) => sides.filter((s) => s.piece === piece));
      expect(blocks).toHaveLength(18);
      blocks.forEach((a, i) => blocks.slice(0, i).forEach((b) => {
        // Upright blocks: if they do not overlap, a side of one of them lies between them.
        const apart = (x: Side[], y: Side[]) => x.some((s) => y.every((t) => t.outline.every((p) => dot(s.normal, minus(p, s.centre)) > -1e-9)));
        if (!apart(a, b) && !apart(b, a)) throw new Error(`${a[0]!.piece} and ${b[0]!.piece} overlap`);
      }));
    }
  });

  it('every block in sight can be dragged, the middle too', async () => {
    const eyes: Vec[] = [[2.5, 3, 4.5], [-2.5, -3, -4.5], [-4, 2, 3]], offered = new Set<string>();
    for (const pattern of (await positions()).slice(0, 40)) for (const eye of eyes) {
      const unit = (a: Vec): Vec => a.map((n) => n / Math.hypot(...a)) as unknown as Vec;
      const out = unit(eye), right = unit([out[2], 0, -out[0]]), up: Vec = [out[1] * right[2] - out[2] * right[1], out[2] * right[0] - out[0] * right[2], out[0] * right[1] - out[1] * right[0]];
      const project = (p: Vec) => { const s = 900 / (Math.hypot(...eye) - dot(p, out)); return [dot(p, right) * s, -dot(p, up) * s] as const; };
      const solid = square1Solid(pattern);
      let seen = 0;
      for (const f of solid.facets as Side[]) {
        if (facetAt(solid, project, eye, project(f.centre), minus(f.centre, eye)) !== f) continue;
        seen++;
        const arrows = arrowsFor(solid, f, project);
        expect(arrows.length).toBeGreaterThanOrEqual(2);
        for (const a of arrows) { expect(pick(arrows, a.x * 30, a.y * 30)).toBe(a); offered.add(a.step.replace(/\d/g, (n) => (n === '0' ? n : 'n'))); expect(a.drawn).toMatch(a.step === '/' ? /^(\/|_SLASH_')$/ : a.step === LEFT_FLIP ? /^_LSLASH_'?$/ : a.step); }
      }
      expect(seen).toBeGreaterThan(5);
    }
    expect([...offered].sort()).toEqual(['(n, 0)', '(-n, 0)', '(0, n)', '(0, -n)', 'E', "E'", 'En', "En'", '/', LEFT_FLIP].sort());
  });

  it('a drag goes on to the next place where the slice is possible', async () => {
    const all = await positions(700);
    let blocked = 0;
    for (const pattern of all) {
      const [top, bottom, middle] = square1Solid(pattern).grips as [Grip, Grip, Grip];
      if (!canSlice(pattern)) { // a turn of each layer clears the way
        blocked++;
        for (const a of [top.step, top.back]) for (const b of [bottom.step, bottom.back]) expect(canSlice(pattern.applyAlg(a).applyAlg(b)), `${a} ${b}`).toBe(true);
        continue;
      }
      for (const g of [top, bottom, middle]) for (const step of [g.step, g.back]) {
        expect(canSlice(pattern.applyAlg(step)), step).toBe(true);
        const n = Number(step.match(/[1-9]/)?.[0] ?? 1);
        expect(n).toBeLessThanOrEqual(6);
        for (let i = 1; i < n; i++) expect(canSlice(pattern.applyAlg(step.replace(String(n), String(i)))), `${step} passes ${i}`).toBe(false);
      }
    }
    expect(blocked).toBeGreaterThan(10);
    expect(all.length - blocked).toBeGreaterThan(150);
  });

  it('E turns the middle only, and solved is known wherever the cut points', async () => {
    const home = await solved();
    const places = (p: KPattern) => new Map(square1Sides(p).map((s) => [`${s.piece} ${s.ord}`, s.centre]));
    for (const pattern of (await positions()).slice(0, 30)) {
      const before = places(pattern), after = places(pattern.applyAlg('E'));
      for (const [key, at] of before) if (key.startsWith('WEDGE')) expect(distance(at, after.get(key)!)).toBeLessThan(1e-9);
      expect(distance(before.get('LEFT 2')!, after.get('LEFT 2')!)).toBeGreaterThan(.1);
    }
    expect(home.applyAlg('E12').isIdentical(home)).toBe(true);
    for (let i = 0; i < 12; i++) expect(isSolved(home.applyAlg(`y${i}`))).toBe(true);
    for (let i = 1; i < 12; i++) expect(isSolved(home.applyAlg(`E${i}`)), `E${i}`).toBe(false);
  });

  it('the left half flips too: "(6, 6) / (-6, -6)" for its blocks, twice is nothing, and either half is grabbed by its own blocks', async () => {
    for (const pattern of (await positions(60)).filter(canSlice)) {
      const left = pattern.applyAlg(LEFT_FLIP), round = pattern.applyAlg('(6, 6) / (-6, -6)');
      expect(left.patternData['WEDGES']).toEqual(round.patternData['WEDGES']);
      expect(left.applyAlg(LEFT_FLIP).isIdentical(pattern)).toBe(true);
      expect(left.patternData['EQUATOR']!.orientation[1]).toBe(pattern.patternData['EQUATOR']!.orientation[1]); // the right middle stays
      for (const f of square1Sides(pattern)) {
        const flips = f.turns.filter(isFlip);
        expect(flips.length, f.piece).toBeGreaterThan(0); // every block can be grabbed for one flip or the other
      }
    }
  });
});
