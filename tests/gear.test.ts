// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { KPattern } from 'cubing/kpuzzle';
import { puzzleById } from '../src/puzzles';
import { HALF, SLOTS, WAYS, type Motion } from '../src/sim/blocks';
import { PLASTIC } from '../src/sim/box';
import { arrowsFor, facetAt, pick, type Vec } from '../src/sim/drag';
import { explore, gearParts, gearSides, gearSolid, searchGear, turned, type GearSide } from '../src/sim/gear';
import { kpuzzleFor } from '../src/sim/kpuzzle';
import { isSolved } from '../src/sim/solve';
import { gearDrawing } from '../src/ui/box-view';

const TURNS = ['U', 'D', 'L', 'R', 'F', 'B'];
const solved = async () => (await kpuzzleFor(puzzleById('gear-cube')!)).defaultPattern();
let seed = 7;
const random = (n: number) => { seed = (seed * 48271) % 2147483647; return seed % n; };
async function positions(count: number): Promise<KPattern[]> {
  const out = [await solved()];
  while (out.length < count) out.push(out.at(-1)!.applyAlg(TURNS[random(6)]! + (random(2) ? "'" : '')));
  return out;
}
const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const minus = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const carry = (p: Vec, motions: Motion[], far: number) => [...motions].reverse().reduce((q, { axis, angle }) => turned(q, { axis, angle: angle * far }), p);
const flat = (p: KPattern) => gearSides(p).every((s) => s.outline.every((q) => q.every((n) => Math.abs(n) < HALF + 1e-9)));

describe('Gear Cube', () => {
  it('has the 41472 positions that are known, and a side is back after 12 turns', async () => {
    const home = await solved();
    let at = home;
    for (let i = 1; i <= 12; i++) {
      at = at.applyAlg('R');
      expect(isSolved(at), `R ${i} times`).toBe(i === 12);
      expect(flat(at), `flat after ${i}`).toBe(i % 3 === 0);
    }
    const before = performance.now(), all = explore(home, () => false);
    console.log(`all positions in ${Math.round(performance.now() - before)} ms, the farthest ${all.steps.length} turns away`);
    expect(all.seen).toBe(41472);
  });

  it('every turn carries the blocks and their colours to where the next position draws them', async () => {
    const key = (points: Vec[], shows: number) => `${shows} ${points.map((p) => p.map((n) => Math.round(n * 1e5) + 0).join()).sort().join(' ')}`;
    for (const at of await positions(8)) for (const turn of [...TURNS, 'x', 'y', 'z']) {
      const parts = gearParts(at, turn);
      expect(parts).toHaveLength(TURNS.includes(turn) ? 7 : 1); // what stays, the side, the centres between, and four gears
      for (const way of [1, -1]) {
        const now = parts.flatMap(({ sides, motions }) => sides.map((s) => key(s.outline.map((p) => carry(p, motions, way)), s.shows)));
        const next = gearSides(at.applyAlg(way > 0 ? turn : `${turn}'`)).map((s) => key(s.outline, s.shows));
        expect(now.sort(), `${turn} ${way}`).toEqual(next.sort());
      }
    }
  });

  it('the gears roll on the sides without slipping', async () => {
    const home = await solved();
    for (const turn of TURNS) {
      const axis = WAYS[turn]!, parts = gearParts(home, turn);
      const side = parts.find((p) => p.motions.length === 1 && Math.abs(p.motions[0]!.angle - Math.PI) < 1e-9)!.motions, gears = parts.filter((p) => p.motions.length === 2);
      expect(gears).toHaveLength(4);
      for (const { motions } of gears) for (let far = 0; far < 1; far += .1) for (const way of [1, -1]) {
        // The point where the gear touches the turning side (1) or the one that stays (-1): how fast does the plastic of both go there?
        const out = carry(motions[1]!.axis, motions, far), touch = out.map((n, i) => n + axis[i]! * .3 * way) as unknown as Vec, e = 1e-5;
        const speed = (moving: Motion[]) => minus(carry(undo(touch, moving, far), moving, far + e), touch).map((n) => n / e) as unknown as Vec;
        expect(Math.hypot(...minus(speed(motions), way > 0 ? speed(side) : [0, 0, 0]))).toBeLessThan(1e-3);
      }
    }
    function undo(p: Vec, motions: Motion[], far: number): Vec { return motions.reduce((q, { axis, angle }) => turned(q, { axis, angle: -angle * far }), p); }
  });

  it('is made of outlines that face outwards and do not overlap', async () => {
    const sides = gearSides(await solved());
    for (const s of sides) { // seen from its first or middle point, the outline goes round one way
      const from = s.middle ?? s.outline[0]!;
      s.outline.forEach((p, i) => expect(dot(cross(minus(p, from), minus(s.outline[(i + 1) % s.outline.length]!, from)), s.normal), `${s.piece} ${s.ord} ${i}`).toBeGreaterThan(-1e-9));
      if (s.sticker) expect(dot(s.normal, s.centre)).toBeGreaterThan(0);
    }
    expect(new Set(sides.map((s) => s.piece)).size).toBe(26);
    const top = sides.filter((s) => s.sticker && s.normal[1] > .99), inside = (s: GearSide, x: number, z: number) => {
      let is = false;
      s.outline.forEach((p, i) => { // as seen from the middle of the cube, so that lower sides count where they would come out
        const q = s.outline[(i + 1) % s.outline.length]!, a = [p[0] / p[1], p[2] / p[1]] as const, b = [q[0] / q[1], q[2] / q[1]] as const;
        if (a[1] > z !== b[1] > z && x < a[0] + (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1])) is = !is;
      });
      return is;
    };
    let full = 0, all = 0;
    for (let x = -.9951; x < 1; x += .02) for (let z = -.9953; z < 1; z += .02) {
      const here = new Set(top.filter((s) => inside(s, x, z)).map((s) => s.piece));
      expect(here.size, `${x} ${z}: ${[...here].join()}`).toBeLessThan(2);
      full += here.size; all++;
    }
    expect(full / all).toBeGreaterThan(.75);
    for (const s of top) if (s.shows !== PLASTIC) expect(s.shows).toBe(0);
  });

  it('is drawn within its blocks', async () => {
    for (const at of await positions(6)) for (const turn of ['', 'R']) for (const { sides } of gearDrawing.parts(at, turn)) for (const { outline, sticker } of sides) {
      expect(sticker).toHaveLength(outline.length);
      sticker.forEach((p, i) => expect(Math.hypot(...minus(p, outline[i]!))).toBeLessThan(.13));
    }
  });

  it('is solved by the search from anywhere', async () => {
    for (const at of await positions(50)) {
      const steps = searchGear(at);
      expect(steps.length).toBeLessThanOrEqual(12);
      expect(isSolved(at.applyAlg(steps.join(' ')))).toBe(true);
    }
    expect(searchGear(await solved())).toEqual([]);
    expect(searchGear((await solved()).applyAlg('x y R')).length).toBe(1);
    expect(SLOTS['EDGES']).toHaveLength(12);
  }, 60000);

  it('every block in sight has arrows that point the way it goes', async () => {
    const eye: Vec = [2.5, 3, 4.5], far = Math.hypot(...eye), out = eye.map((n) => n / far) as unknown as Vec, right0: Vec = [out[2], 0, -out[0]];
    const right = right0.map((n) => n / Math.hypot(...right0)) as unknown as Vec, up = cross(out, right);
    const project = (p: Vec) => { const s = 900 / (far - dot(p, out)); return [dot(p, right) * s, -dot(p, up) * s] as const; };
    for (const at of await positions(12)) {
      const solid = gearSolid(at);
      let seen = 0;
      for (const f of solid.facets) {
        if (facetAt(solid, project, eye, project(f.centre), minus(f.centre, eye)) !== f) continue;
        seen++;
        const arrows = arrowsFor(solid, f, project);
        expect(arrows.length).toBeGreaterThanOrEqual(2);
        for (const a of arrows) expect(pick(arrows, a.x * 30, a.y * 30)).toBe(a);
      }
      expect(seen).toBeGreaterThan(10);
    }
  });
});
