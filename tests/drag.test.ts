// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { PUZZLES, puzzleById } from '../src/puzzles';
import { arrowsFor, facetAt, loopoverArrows, pick, solidOf, type Facet, type Vec } from '../src/sim/drag';
import { boxModel, boxSolid } from '../src/sim/box';
import { rediSolid } from '../src/sim/redi';
import { voidSolid } from '../src/sim/void';
import { geometryFor, kpuzzleFor } from '../src/sim/kpuzzle';
import { halfTurns, turnsOf } from '../src/sim/turns';

const solid = async (id: string) => {
  const type = puzzleById(id)!, k = await kpuzzleFor(type), turns = turnsOf(type, k);
  if (type.box) return { k, turns, solid: boxSolid(boxModel(type.box), k.defaultPattern()) };
  if (id === 'redi-cube') return { k, turns, solid: rediSolid(k.defaultPattern()) };
  if (id === 'void-cube') return { k, turns, solid: voidSolid(k.defaultPattern()) };
  return { k, turns, solid: await solidOf(await geometryFor(type), k, turns, halfTurns(turns, k)) };
};
const distance = (a: Vec, b: Vec) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
/** Turns a point about a unit axis (Rodrigues). */
function rotate(p: Vec, k: Vec, angle: number): Vec {
  const c = Math.cos(angle), s = Math.sin(angle), d = (p[0] * k[0] + p[1] * k[1] + p[2] * k[2]) * (1 - c);
  const x: Vec = [k[1] * p[2] - k[2] * p[1], k[2] * p[0] - k[0] * p[2], k[0] * p[1] - k[1] * p[0]];
  return [0, 1, 2].map((i) => p[i]! * c + x[i]! * s + k[i]! * d) as unknown as Vec;
}
/** Looks at the middle of the puzzle, like the player's camera. */
function camera(latitude: number, longitude: number, distanceAway = 6) {
  const a = latitude * Math.PI / 180, o = longitude * Math.PI / 180;
  const out: Vec = [Math.cos(a) * Math.sin(o), Math.sin(a), Math.cos(a) * Math.cos(o)];
  const right: Vec = [Math.cos(o), 0, -Math.sin(o)], up: Vec = [-Math.sin(a) * Math.sin(o), Math.cos(a), -Math.sin(a) * Math.cos(o)];
  const along = (p: Vec, v: Vec) => p[0] * v[0] + p[1] * v[1] + p[2] * v[2];
  return { eye: out.map((v) => v * distanceAway) as unknown as Vec, project: (p: Vec) => {
    const s = 900 / (distanceAway - along(p, out));
    return [along(p, right) * s, -along(p, up) * s] as const;
  } };
}

describe('turning by dragging', () => {
  it.each([...PUZZLES.filter((p) => !p.flat && p.id !== 'square1' && p.id !== 'gear-cube' && p.id !== 'cubic-3x3x9' && p.id !== 'egg-skewb' && p.id !== 'mastermorphix-3x3' && !p.id.startsWith('crazy-') && !p.id.startsWith('mirror-') && !p.id.startsWith('arrow-')).map((p) => p.id), '1x1x7', '2x2x7', '3x7x7', '4x5x7', '5x6x7'])('%s: every sticker moves the way its arrows point', async (id) => {
    const { k, turns, solid: { facets, grips } } = await solid(id);
    expect(grips.map((g) => g.step)).toEqual([...turns.main, ...(turns.inner ?? [])]);
    const at = new Map(facets.map((f) => [`${f.orbit} ${f.ori} ${f.ord}`, f]));
    for (const g of grips) {
      const change = k.moveToTransformation(g.step).transformationData;
      expect(() => k.moveToTransformation(g.back)).not.toThrow();
      for (const to of facets) { // the sticker that ends here must have been turned here
        if (!to.orbit) continue; // an end of a 1x1 tower, which always looks the same
        const { permutation, orientationDelta } = change[to.orbit]!;
        const n = k.definition.orbits.find((o) => o.orbitName === to.orbit)!.numOrientations;
        const from = at.get(`${to.orbit} ${(to.ori + n - orientationDelta[to.ord]!) % n} ${permutation[to.ord]}`);
        if (from && g.moves(to)) expect(distance(rotate(from.centre, g.axis, g.angle), to.centre)).toBeLessThan(1e-3);
      }
    }
    for (const view of [camera(32, 30), camera(-32, 210), camera(75, 100)]) {
      let seen = 0;
      for (const f of facets) {
        const middle = view.project(f.centre), ray = f.centre.map((n, i) => n - view.eye[i]!) as unknown as Vec;
        if (facetAt({ facets: [f], grips }, view.project, view.eye, middle, ray) !== f) continue;
        seen++;
        expect(facetAt({ facets, grips }, view.project, view.eye, middle, ray)).toBe(f);
        const arrows = arrowsFor({ facets, grips }, f, view.project);
        // A Megaminx centre only spins in place, and so does an end of a 1x1 tower.
        if ((id === 'megaminx' && f.orbit.startsWith('CENTER')) || (id.startsWith('1x1x') && f.normal[1] !== 0)) expect(arrows).toEqual([]);
        else expect(arrows.length).toBeGreaterThanOrEqual(2);
        arrows.forEach((a, i) => {
          expect(Math.hypot(a.x, a.y)).toBeCloseTo(1);
          expect(pick(arrows, a.x * 30, a.y * 30)).toBe(a);
          for (const b of arrows.slice(0, i)) expect(a.x * b.x + a.y * b.y).toBeLessThan(Math.cos(19.9 * Math.PI / 180));
        });
      }
      expect(seen).toBeGreaterThan(0);
    }
  });

  it('a Skewb centre: pressed towards each of its corners, every turn that moves it can be dragged', async () => {
    const { solid: skewb } = await solid('skewb');
    const view = camera(32, 30);
    for (const f of skewb.facets.filter((x) => x.orbit.startsWith('CENTER'))) {
      const moving = skewb.grips.filter((g) => g.moves(f)).flatMap((g) => [g.step, g.back]), reached = new Set<string>();
      for (const corner of f.outline) { // a point between the middle and one corner of the sticker
        const at = f.centre.map((n, i) => n + (corner[i]! - n) * .6) as unknown as Vec;
        for (const a of arrowsFor(skewb, f, view.project, at)) reached.add(a.step);
      }
      expect([...reached].sort(), `${f.orbit} ${f.ord}`).toEqual([...new Set(moving)].sort());
    }
  });

  it('a cube: the corner above the right hand turns with R and with the top', async () => {
    const { solid: cube } = await solid('333');
    const view = camera(32, 30);
    const front = (x: number, y: number) => cube.facets.find((f) => f.normal[2] > .9 && Math.sign(Math.round(f.centre[0] * 9)) === x && Math.sign(Math.round(f.centre[1] * 9)) === y)!;
    const names = (f: Facet) => {
      const arrows = arrowsFor(cube, f, view.project);
      return [[0, -1], [0, 1], [-1, 0], [1, 0]].map(([x, y]) => pick(arrows, x!, y!)?.step);
    };
    expect(names(front(1, 1))).toEqual(['R', "R'", 'U', "U'"]); // up, down, left, right
    expect(names(front(-1, -1))).toEqual(["L'", 'L', "D'", 'D']);
    expect(names(front(0, 0))).toEqual(["M'", 'M', "E'", 'E']);
    expect(facetAt(cube, view.project, view.eye, [9999, 0], [0, 0, -1])).toBeUndefined();
  });

  it('a drag between two arrows, or far from any, means none', () => {
    const arrow = (step: string, degrees: number) => ({ step, drawn: step, x: Math.cos(degrees * Math.PI / 180), y: Math.sin(degrees * Math.PI / 180) });
    const arrows = [arrow('A', 0), arrow('B', 30)];
    expect(pick(arrows, 10, 0)?.step).toBe('A');
    expect(pick(arrows, Math.cos(15 * Math.PI / 180), Math.sin(15 * Math.PI / 180))).toBeUndefined();
    expect(pick(arrows, 0, -10)).toBeUndefined();
    expect(pick(arrows, 0, 0)).toBeUndefined();
  });

  it('half turns can be drawn both ways', async () => {
    const { k, solid: copter } = await solid('helicopter-cube');
    for (const g of copter.grips) {
      expect(g.back).toBe(g.step);
      expect(k.moveToTransformation(g.step + "'").isIdentical(k.moveToTransformation(g.step))).toBe(true);
    }
  });

  it('Loopover: every square slides four ways', async () => {
    const type = puzzleById('loopover')!, k = await kpuzzleFor(type);
    for (let square = 0; square < 25; square++) {
      const arrows = loopoverArrows(k, square, turnsOf(type, k));
      expect(arrows.map((a) => `${a.x} ${a.y}`.replace('-0', '0')).sort()).toEqual(['-1 0', '0 -1', '0 1', '1 0']);
    }
    const top = loopoverArrows(k, 4, turnsOf(type, k));
    expect(top.map((a) => a.step).sort()).toEqual(['R', "R'", 'U', "U'"]);
  });
});
