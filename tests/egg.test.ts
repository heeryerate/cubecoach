// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { KPattern } from 'cubing/kpuzzle';
import { puzzleById } from '../src/puzzles';
import { RADIUS } from '../src/sim/box';
import { arrowsFor, facetAt, pick, type Vec } from '../src/sim/drag';
import { eggRadius, eggSides, eggSolid, motionOf, TURNS } from '../src/sim/egg';
import { turned } from '../src/sim/gear';
import { kpuzzleFor } from '../src/sim/kpuzzle';
import { isSolved } from '../src/sim/solve';

const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const minus = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: Vec): Vec => { const l = Math.hypot(...a); return [a[0] / l, a[1] / l, a[2] / l]; };
function rotate(p: Vec, k: Vec, angle: number): Vec {
  const c = Math.cos(angle), s = Math.sin(angle), d = (p[0] * k[0] + p[1] * k[1] + p[2] * k[2]) * (1 - c);
  const x: Vec = [k[1] * p[2] - k[2] * p[1], k[2] * p[0] - k[0] * p[2], k[0] * p[1] - k[1] * p[0]];
  return [0, 1, 2].map((i) => p[i]! * c + x[i]! * s + k[i]! * d) as unknown as Vec;
}
const key = (points: Vec[]) => points.map((p) => p.map((n) => (Math.abs(n) < 5e-6 ? 0 : n).toFixed(5)).join()).sort().join(';');
/** The shell as a set of triangles, wherever they are. */
const shellOf = (sides: { outline: Vec[] }[]) => new Set(sides.map((s) => key(s.outline)));
const solved = async () => (await kpuzzleFor(puzzleById('egg-skewb')!)).defaultPattern();
let seed = 11;
const random = (m: number) => { seed = (seed * 48271) % 2147483647; return seed % m; };
async function positions(count: number): Promise<KPattern[]> {
  const out = [await solved()];
  while (out.length < count) out.push(out.at(-1)!.applyAlg(TURNS[random(TURNS.length)]! + (random(2) ? "'" : '')));
  return out;
}

describe('Egg Skewb', () => {
  it('is one egg when solved: every point of the shell on it, the walls inside', async () => {
    const all = eggSides(await solved()), shell = all.filter((s) => s.sticker);
    expect(new Set(shell.map((s) => s.piece)).size).toBe(14); // 8 corners and 6 centres
    for (const s of shell) for (const p of s.outline) expect(Math.hypot(...p)).toBeCloseTo(eggRadius(unit(p)), 9);
    for (const s of shell) expect(s.normal[0] * s.centre[0] + s.normal[1] * s.centre[1] + s.normal[2] * s.centre[2]).toBeGreaterThan(0); // outwards
    for (const s of all.filter((w) => !w.sticker)) for (const p of s.outline.slice(1)) expect(Math.hypot(...p)).toBeLessThanOrEqual(eggRadius(unit(p)) + 1e-9); // from the middle
    const tall = Math.max(...shell.flatMap((s) => s.outline.map((p) => p[1]))) - Math.min(...shell.flatMap((s) => s.outline.map((p) => p[1])));
    const wide = Math.max(...shell.flatMap((s) => s.outline.map((p) => p[0]))) * 2;
    expect(wide / tall).toBeGreaterThan(.65);
    expect(wide / tall).toBeLessThan(.8);
  });

  it('turns as the library says: a turn of the solid gives the shell of the next position', async () => {
    for (const p of await positions(12)) {
      const { grips } = eggSolid(p), sides = eggSides(p).filter((s) => s.sticker);
      for (const g of grips) {
        const moved = sides.map((s) => (g.moves(s) ? { outline: s.outline.map((q) => rotate(q, g.axis, g.angle)) } : s));
        expect(shellOf(moved), g.step).toEqual(shellOf(eggSides(p.applyMove(g.step)).filter((s) => s.sticker)));
      }
    }
  });

  it('changes its shape with a turn, and stays within reach', async () => {
    const home = await solved(), egg = shellOf(eggSides(home).filter((s) => s.sticker));
    for (const turn of TURNS) {
      const once = home.applyMove(turn);
      expect(shellOf(eggSides(once).filter((s) => s.sticker)), turn).not.toEqual(egg);
      expect(shellOf(eggSides(once.applyMove(`${turn}'`)).filter((s) => s.sticker))).toEqual(egg);
    }
    for (const p of await positions(30)) for (const s of eggSides(p)) for (const q of s.outline) expect(Math.hypot(...q)).toBeLessThanOrEqual(RADIUS + 1e-9);
  });

  it('is solved only as an egg', async () => {
    const home = await solved();
    expect(isSolved(home)).toBe(true);
    expect(isSolved(home.applyMove('R'))).toBe(false);
  });

  it('every piece in sight has arrows that point the way it goes', async () => {
    const eye: Vec = [2.5, 3, 4.5], far = Math.hypot(...eye), out = eye.map((n) => n / far) as unknown as Vec, flat = Math.hypot(out[0], out[2]);
    const right: Vec = [out[2] / flat, 0, -out[0] / flat], up = cross(out, right);
    const project = (p: Vec) => { const s = 900 / (far - dot(p, out)); return [dot(p, right) * s, -dot(p, up) * s] as const; };
    for (const at of await positions(8)) {
      const solid = eggSolid(at);
      let seen = 0;
      for (const f of solid.facets) {
        if (facetAt(solid, project, eye, project(f.centre), minus(f.centre, eye)) !== f) continue;
        seen++;
        const arrows = arrowsFor(solid, f, project);
        expect(arrows.length).toBeGreaterThanOrEqual(2);
        for (const a of arrows) {
          expect(pick(arrows, a.x * 30, a.y * 30)).toBe(a);
          const way = minus(turned(f.centre, { ...motionOf(a.step.replace("'", ''), at)!, angle: a.step.endsWith("'") ? -.001 : .001 }), f.centre), along = dot(way, f.normal);
          const from = project(f.centre), to = project(f.centre.map((n, i) => n + way[i]! - along * f.normal[i]!) as unknown as Vec);
          expect((to[0] - from[0]) * a.x + (to[1] - from[1]) * a.y).toBeGreaterThan(0);
        }
      }
      expect(seen).toBeGreaterThan(100);
    }
  }, 30000);
});

describe('solving the egg: its shape back, the twist of the centres too', () => {
  it('a twisted centre is not solved, and every twist the centres can have is undone by its fix', async () => {
    const home = await solved(), { centreFixes } = await import('../src/sim/egg'), table = centreFixes(home.kpuzzle);
    expect(table.size).toBe(32);
    const twisted = home.applyAlg("U L U R' U B L R' L U L B'");
    expect(twisted.patternData['CORNERS']).toEqual(home.patternData['CORNERS']);
    expect(isSolved(twisted)).toBe(false);
    for (const [twist, fix] of table) {
      const at = twist.split(',').map(Number), p = home.applyAlg(fix.split(' ').filter(Boolean).reverse().map((m) => (m.endsWith("'") ? m.slice(0, -1) : `${m}'`)).join(' '));
      expect(p.patternData['CENTERS']!.orientation).toEqual(at);
      expect(isSolved(p.applyAlg(fix)) && p.applyAlg(fix).patternData['CENTERS']!.orientation.every((o) => o === 0)).toBe(true);
    }
  });

  it('solves after the library: pieces home, then the centres turned back', async () => {
    const home = await solved(), { solveEgg } = await import('../src/sim/egg');
    // Stands in for the library's solver, which needs a worker: it undoes the pieces' moves but leaves the centres twisted as given.
    const scramble = "R U L' B R' U' L B'", twist = "U L U' L' U R' U' B' R B U' R";
    const start = home.applyAlg(`${scramble}`).applyAlg(twist);
    const back = `${twist.split(' ').reverse().map((m) => (m.endsWith("'") ? m.slice(0, -1) : `${m}'`)).join(' ')}`; // as if from the library: some way home
    const fake = async () => ({ toString: () => `${back} ${scramble.split(' ').reverse().map((m) => (m.endsWith("'") ? m.slice(0, -1) : `${m}'`)).join(' ')} ${twist}` });
    const found = await solveEgg(start, fake);
    const end = start.applyAlg(found);
    expect(end.patternData).toEqual(home.patternData);
  });

  it('turned about its upright axis it still counts as solved, turned over not', async () => {
    const home = await solved();
    expect(isSolved(home)).toBe(true);
    expect(isSolved(home.applyMove('Rv'))).toBe(false);
  });
});
