// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { KPattern } from 'cubing/kpuzzle';
import { PUZZLES, type PuzzleType } from '../src/puzzles';
import { solidOf, type Solid, type Vec } from '../src/sim/drag';
import { arrowSolid } from '../src/sim/arrows';
import { crazySolid } from '../src/sim/crazy';
import { eggSolid } from '../src/sim/egg';
import { gearSolid } from '../src/sim/gear';
import { geometryFor, kpuzzleFor } from '../src/sim/kpuzzle';
import { mirrorSolid } from '../src/sim/mirror';
import { rediSolid } from '../src/sim/redi';
import { slabSolid } from '../src/sim/slabs';
import { square1Solid } from '../src/sim/square1';
import { halfTurns, turnsOf } from '../src/sim/turns';
import { voidSolid } from '../src/sim/void';
import { morphixSolid } from '../src/sim/morphix';

const OWN: Record<string, (p: KPattern) => Solid> = { 'redi-cube': rediSolid, 'void-cube': voidSolid, 'cubic-3x3x9': slabSolid,
  square1: square1Solid, 'mirror-cube': mirrorSolid, 'mirror-4x4': mirrorSolid, 'arrow-cube': arrowSolid, 'arrow-4x4': arrowSolid, 'gear-cube': gearSolid, 'egg-skewb': eggSolid, 'mastermorphix-3x3': morphixSolid,
  'crazy-3x3': crazySolid, 'crazy-4x4': crazySolid };
async function solidFor(type: PuzzleType): Promise<Solid> {
  const k = await kpuzzleFor(type), turns = turnsOf(type, k);
  return OWN[type.id]?.(k.defaultPattern()) ?? solidOf(await geometryFor(type), k, turns, halfTurns(turns, k));
}
function rotate(p: Vec, k: Vec, angle: number): Vec {
  const c = Math.cos(angle), s = Math.sin(angle), d = (p[0] * k[0] + p[1] * k[1] + p[2] * k[2]) * (1 - c);
  const x: Vec = [k[1] * p[2] - k[2] * p[1], k[2] * p[0] - k[0] * p[2], k[0] * p[1] - k[1] * p[0]];
  return [0, 1, 2].map((i) => p[i]! * c + x[i]! * s + k[i]! * d) as unknown as Vec;
}
const ends = (points: Vec[]) => [0, 1, 2].flatMap((a) => [Math.min(...points.map((p) => p[a]!)), Math.max(...points.map((p) => p[a]!))]);
/** How far the solved puzzle reaches each way, and how far after any one turn. */
async function reach(type: PuzzleType) {
  const { facets, grips } = await solidFor(type);
  const home = ends(facets.flatMap((f) => f.outline));
  const after = grips.map((g) => ends(facets.flatMap((f) => (g.moves(f) ? f.outline.map((p) => rotate(p, g.axis, g.angle)) : f.outline))));
  return { home, grows: after.map((a) => Math.max(...a.map((n, i) => Math.abs(n) - Math.abs(home[i]!)))) };
}

describe('groups by shape', () => {
  // A turn that leaves the outline as it was leaves it so in every position.
  it.each(PUZZLES.filter((p) => p.group === 'other').map((p) => [p.name, p] as const))('%s stays a cube', async (_, type) => {
    const { home, grows } = await reach(type);
    for (const n of home) expect(Math.abs(n)).toBeCloseTo(home[1]!, 4);
    expect(grows.length).toBeGreaterThan(0);
    for (const n of grows) expect(n).toBeLessThan(1e-4);
  });
  it.each(PUZZLES.filter((p) => p.group === 'shifters').map((p) => [p.name, p] as const))('%s is a cube (or an egg), but not after every turn', async (_, type) => {
    const { home } = await reach(type), wide = [0, 2, 4].map((i) => home[i + 1]! - home[i]!);
    for (const n of type.id === 'egg-skewb' ? [wide[2]!] : wide) expect(n).toBeCloseTo(wide[0]!, 4); // an egg is round only across
    const solved = (await kpuzzleFor(type)).defaultPattern(), solid = OWN[type.id]!; // the position itself, as gears also roll
    // How far it reaches along the axes and the diagonals: a Mastermorphix, a tetrahedron, stays inside its cube whatever it does.
    const ways: Vec[] = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1], ...[[1, 1, 1], [1, -1, -1], [-1, 1, -1], [-1, -1, 1]].flatMap((w) => [w, w.map((n) => -n)]) as unknown as Vec[]];
    const far = (p: KPattern) => { const points = solid(p).facets.flatMap((f) => f.outline); return ways.map((w) => Math.max(...points.map((q) => (q[0] * w[0] + q[1] * w[1] + q[2] * w[2]) / Math.hypot(...w)))); };
    const before = far(solved), grows = solid(solved).grips.map((g) => Math.max(...far(solved.applyAlg(g.step)).map((n, i) => n - before[i]!)));
    expect(Math.max(...grows)).toBeGreaterThan(.02);
  });
});
