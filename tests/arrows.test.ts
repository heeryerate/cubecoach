// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { KPattern } from 'cubing/kpuzzle';
import { puzzleById } from '../src/puzzles';
import { arrowSides, arrowSolid, centreFix, HOME_ARROW, motionOf, solveArrows } from '../src/sim/arrows';
import { arrowsFor, facetAt, pick, type Vec } from '../src/sim/drag';
import { turned } from '../src/sim/gear';
import { COLORS_BY_WAY, PLASTIC } from '../src/sim/box';
import { WAYS } from '../src/sim/blocks';
import { kpuzzleFor } from '../src/sim/kpuzzle';
import { isSolved } from '../src/sim/solve';

const solved = async (n: 3 | 4) => (await kpuzzleFor(puzzleById(n === 3 ? 'arrow-cube' : 'arrow-4x4')!)).defaultPattern();
const twists = (p: KPattern) => p.patternData['CENTERS']!.orientation.join('');
let seed = 11;
const random = (m: number) => { seed = (seed * 48271) % 2147483647; return seed % m; };

describe.each([3, 4] as const)('Arrow Cube of %i layers', (n) => {
  it('shows the colours of the plain cube, and arrows as on the photo: up on the sides, to the back on top, to the front below', async () => {
    const all = arrowSides(await solved(n)), stickers = all.filter((s) => s.shows !== PLASTIC);
    expect(stickers.length).toBe(6 * n * n);
    for (const s of stickers) {
      const face = Object.keys(WAYS).find((f) => WAYS[f]!.every((v, i) => Math.abs(v - s.normal[i]!) < 1e-9))!;
      expect(s.shows).toBe(COLORS_BY_WAY[face]);
      expect(s.arrow).toEqual(HOME_ARROW[face]);
    }
    expect(HOME_ARROW['U']).toEqual(WAYS['B']);
    expect(HOME_ARROW['D']).toEqual(WAYS['F']);
  });

  it('counts the twist of the centres: four quarter turns of a side, and turning it over, are solved; a side turned back by other turns is not', async () => {
    const home = await solved(n);
    for (const alg of ['U4', "(R U R' U')6", 'x y z', 'x2 y']) expect(isSolved(home.applyAlg(alg)), alg).toBe(true);
    expect(isSolved(home.applyAlg('U'))).toBe(false);
    if (n === 3) {
      const twisted = home.applyAlg("U R L U2 R' L' U R L U2 R' L'");
      expect(twists(twisted)).toBe('200000'); // every piece home, the top centre upside down
      expect(isSolved(twisted)).toBe(false);
    } else {
      expect(isSolved(home.applyAlg('Uw4 Rw4 2F4'))).toBe(true);
    }
  });

  it('turns each arrow with its block', async () => {
    const turned = arrowSides((await solved(n)).applyAlg('U')).filter((s) => s.shows !== PLASTIC);
    // After U, the top's arrows point right, after a clockwise quarter seen from above. The front's top row shows what was on the right, arrow still up.
    for (const s of turned) {
      const way = s.normal[1] > .5 ? WAYS['R'] : s.normal[1] < -.5 ? WAYS['F'] : WAYS['U'];
      expect(s.arrow!.map((v) => v + 0)).toEqual(way);
    }
  });
});

const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const minus = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

describe.each([3, 4] as const)('dragging the Arrow Cube of %i layers', (n) => {
  it('every block in sight has arrows that point the way it goes', async () => {
    const eye: Vec = [2.5, 3, 4.5], far = Math.hypot(...eye), out = eye.map((v) => v / far) as unknown as Vec, flat = Math.hypot(out[0], out[2]);
    const right: Vec = [out[2] / flat, 0, -out[0] / flat], up = cross(out, right);
    const project = (p: Vec) => { const s = 900 / (far - dot(p, out)); return [dot(p, right) * s, -dot(p, up) * s] as const; };
    const turns = n === 3 ? ['U', 'R', 'F', 'M', 'E'] : ['U', 'R', 'F', '2R', '2U'];
    let at = await solved(n);
    for (let k = 0; k < 12; k++, at = at.applyAlg(turns[random(turns.length)]!)) {
      const solid = arrowSolid(at);
      let seen = 0;
      for (const f of solid.facets) {
        if (facetAt(solid, project, eye, project(f.centre), minus(f.centre, eye)) !== f) continue;
        seen++;
        const arrows = arrowsFor(solid, f, project);
        expect(arrows.length).toBeGreaterThanOrEqual(2);
        for (const a of arrows) {
          expect(pick(arrows, a.x * 30, a.y * 30)).toBe(a);
          const way = minus(turned(f.centre, { ...motionOf(a.step.replace("'", ''))!, angle: a.step.endsWith("'") ? -.001 : .001 }), f.centre), along = dot(way, f.normal);
          const from = project(f.centre), to = project(f.centre.map((v, i) => v + way[i]! - along * f.normal[i]!) as unknown as Vec);
          expect((to[0] - from[0]) * a.x + (to[1] - from[1]) * a.y).toBeGreaterThan(0);
        }
      }
      expect(seen).toBeGreaterThan(15);
    }
  });
});

describe('solving the 3x3 Arrow Cube', () => {
  it('knows a way to undo every twist of the centres there can be, and each does only that', async () => {
    const home = await solved(3), { KPattern } = await import('cubing/kpuzzle');
    let count = 0, longest = 0;
    for (let i = 0; i < 4 ** 6; i++) {
      const orientation = [0, 1, 2, 3, 4, 5].map((j) => Math.floor(i / 4 ** j) % 4);
      if (orientation.reduce((a, b) => a + b, 0) % 2) continue; // never possible with every piece home
      const fix = centreFix(new KPattern(home.kpuzzle, { ...home.patternData, CENTERS: { pieces: [0, 1, 2, 3, 4, 5], orientation } }))!;
      const after = new KPattern(home.kpuzzle, { ...home.patternData, CENTERS: { pieces: [0, 1, 2, 3, 4, 5], orientation } }).applyAlg(fix.join(' '));
      expect(isSolved(after), orientation.join('')).toBe(true);
      count++;
      longest = Math.max(longest, fix.length);
    }
    expect(count).toBe(2048);
    expect(longest).toBeLessThanOrEqual(40);
  });

  it('puts the pieces right with the solver, then the centres', async () => {
    const home = await solved(3), turns = ['U', 'D', 'L', 'R', 'F', 'B'];
    for (let k = 0; k < 20; k++) {
      const alg = Array.from({ length: 12 }, () => turns[random(6)]! + ['', "'", '2'][random(3)]).join(' ');
      const back = alg.split(' ').reverse().map((m) => (m.endsWith("'") ? m[0] : m.endsWith('2') ? m : `${m}'`)).join(' ');
      // A twisted centre, then a scramble. The library's solver needs a browser: this stand-in puts the pieces back by retracing the scramble.
      const scrambled = home.applyAlg(`${['', 'M E M\' E\' M\' S M S\'', "U S' D' S U' D M D M' D'"][k % 3]} ${alg}`);
      const found = await solveArrows(scrambled, async () => ({ toString: () => back }));
      expect(isSolved(scrambled.applyAlg(found)), alg).toBe(true);
    }
  });
});
