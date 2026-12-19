// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { puzzleById } from '../src/puzzles';
import { PLASTIC } from '../src/sim/box';
import type { Vec } from '../src/sim/drag';
import { kpuzzleFor } from '../src/sim/kpuzzle';
import { motionOf, rediSides } from '../src/sim/redi';

const solved = async () => (await kpuzzleFor(puzzleById('redi-cube')!)).defaultPattern();
const TURNS = ['F', 'R', 'B', 'L', 'U', 'UR', 'UL', 'D'];
const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
/** Turns a point about a unit axis (Rodrigues). */
function rotate(p: Vec, k: Vec, angle: number): Vec {
  const c = Math.cos(angle), s = Math.sin(angle), d = dot(p, k) * (1 - c), x = cross(k, p);
  return [0, 1, 2].map((i) => p[i]! * c + x[i]! * s + k[i]! * d) as unknown as Vec;
}

describe('Redi Cube in space', () => {
  it('is a cube when solved, with one colour on each side, held as cubing.js does', async () => {
    const stickers = rediSides(await solved()).filter((s) => s.shows !== PLASTIC), half = Math.max(...stickers.flatMap((s) => s.outline.flat()));
    expect(stickers).toHaveLength(8 * 3 + 12 * 2);
    const held = new Map([['0,1,0', 0], ['0,-1,0', 1], ['-1,0,0', 2], ['1,0,0', 3], ['0,0,1', 4], ['0,0,-1', 5]]), area = new Map<string, number>();
    for (const s of stickers) {
      const key = s.normal.map((n) => Math.round(n) + 0).join();
      expect(s.shows, key).toBe(held.get(key));
      for (const p of s.outline) expect(dot(p, s.normal)).toBeCloseTo(half);
      const twice = s.outline.reduce((n, p, i) => n + dot(cross(p, s.outline[(i + 1) % s.outline.length]!), s.normal), 0);
      expect(twice).toBeGreaterThan(0);
      area.set(key, (area.get(key) ?? 0) + twice / 2);
    }
    expect(area.size).toBe(6);
    for (const a of area.values()) expect(a).toBeCloseTo(4 * half * half);
  });

  it('every turn carries the blocks and their colours to where the next position draws them', async () => {
    const home = await solved();
    const key = (points: Vec[], shows: number) => `${shows} ${points.map((p) => p.map((n) => (Math.round(n * 1e6) + 0)).join()).sort().join(' ')}`;
    let seed = 7, at = home;
    for (let i = 0; i < 40; i++) {
      for (const turn of [...TURNS, 'x', 'y', 'z']) for (const way of [1, -1]) {
        const { axis, angle } = motionOf(turn)!, moved = rediSides(at).filter((s) => s.turns.includes(turn)).length;
        expect(moved).toBe(turn.length === 1 && 'xyz'.includes(turn) ? rediSides(at).length : (3 + 6) + 3 * (2 + 8));
        const turned = rediSides(at).map((s) => key(s.outline.map((p) => (s.turns.includes(turn) ? rotate(p, axis, -angle * way) : p)), s.shows));
        const after = rediSides(at.applyAlg(way > 0 ? turn : `${turn}'`)).map((s) => key(s.outline, s.shows));
        expect(turned.sort(), `${turn} ${way}`).toEqual(after.sort());
      }
      seed = (seed * 48271) % 2147483647;
      at = at.applyAlg(TURNS[seed % 8]!);
    }
  });
});
