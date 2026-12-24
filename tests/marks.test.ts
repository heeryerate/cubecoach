// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { KPattern } from 'cubing/kpuzzle';
import { puzzleById } from '../src/puzzles';
import { boxKind, boxModel, boxSolid } from '../src/sim/box';
import { crazyKind, crazySolid } from '../src/sim/crazy';
import { solidOf, type Solid, type Vec } from '../src/sim/drag';
import { eggSlot, eggSolid } from '../src/sim/egg';
import { gearKind, gearSolid } from '../src/sim/gear';
import { geometryFor, kpuzzleFor } from '../src/sim/kpuzzle';
import { follow, keyOf, libraryKind, pieceKind, type Kind } from '../src/sim/marks';
import { mirrorSlot, mirrorSolid } from '../src/sim/mirror';
import { rediSolid } from '../src/sim/redi';
import { slabKind, slabSolid } from '../src/sim/slabs';
import { canSlice, isFlip, square1Kind, square1Solid } from '../src/sim/square1';
import { halfTurns, turnsOf } from '../src/sim/turns';
import { morphixSlot, morphixSolid } from '../src/sim/morphix';

function rotate(p: Vec, k: Vec, angle: number): Vec {
  const c = Math.cos(angle), s = Math.sin(angle), d = (p[0] * k[0] + p[1] * k[1] + p[2] * k[2]) * (1 - c);
  const x: Vec = [k[1] * p[2] - k[2] * p[1], k[2] * p[0] - k[0] * p[2], k[0] * p[1] - k[1] * p[0]];
  return [0, 1, 2].map((i) => p[i]! * c + x[i]! * s + k[i]! * d) as unknown as Vec;
}
const point = (p: Vec) => p.map((n) => (Math.abs(n) < 5e-6 ? 0 : n).toFixed(4)).join();

/** Each puzzle: how to get its solid, how its facets name places, and whether its blocks turn rigidly with a grip (the Gear Cube's edges roll). */
const CASES: Record<string, { solid?: (p: KPattern) => Solid; kind: Kind; rigid: boolean }> = {
  333: { kind: libraryKind, rigid: true }, 444: { kind: libraryKind, rigid: true }, megaminx: { kind: libraryKind, rigid: true },
  'redi-cube': { solid: rediSolid, kind: libraryKind, rigid: true }, 'mirror-cube': { solid: mirrorSolid, kind: pieceKind(mirrorSlot), rigid: true },
  'egg-skewb': { solid: eggSolid, kind: pieceKind(eggSlot), rigid: true }, square1: { solid: square1Solid, kind: square1Kind, rigid: true },
  'gear-cube': { solid: gearSolid, kind: gearKind, rigid: false }, 'mastermorphix-3x3': { solid: morphixSolid, kind: pieceKind(morphixSlot), rigid: true },
  '3x4x5': { solid: (p) => boxSolid(boxModel([3, 4, 5]), p), kind: boxKind(boxModel([3, 4, 5])), rigid: true },
  'crazy-3x3': { solid: crazySolid, kind: crazyKind(3), rigid: true }, 'crazy-4x4': { solid: crazySolid, kind: crazyKind(4), rigid: true },
  'cubic-3x3x9': { solid: slabSolid, kind: slabKind, rigid: true },
};
let seed = 11;
const random = (m: number) => { seed = (seed * 48271) % 2147483647; return seed % m; };

describe.each(Object.keys(CASES))('marking a piece of %s', (id) => {
  it('the mark stays on its block: after every turn, every facet it shows is of that block, and a rigid block\'s facets turned with the grip', async () => {
    const type = puzzleById(id)!, k = await kpuzzleFor(type), { kind, rigid } = CASES[id]!;
    const fixed = CASES[id]!.solid ? undefined : await solidOf(await geometryFor(type), k, turnsOf(type, k), halfTurns(turnsOf(type, k), k));
    const solidAt = CASES[id]!.solid ?? (() => fixed!);
    let alg: string[] = [];
    for (let round = 0; round < 4; round++) {
      // A position, and a mark on a random outer facet there.
      let p = k.defaultPattern().applyAlg(alg.join(' '));
      const outer = solidAt(p).facets.filter((f) => kind.outer(f, p)), first = outer[random(outer.length)]!;
      const homes = kind.block(first, p).map(follow(k.algToTransformation(alg.join(' '))).home);
      expect(homes.length).toBeGreaterThan(0);
      for (let i = 0; i < 12; i++) {
        const shownBy = (q: KPattern, steps: string[]) => {
          const keys = new Set(homes.map((h) => keyOf(follow(k.algToTransformation(steps.join(' '))).now(h))));
          return solidAt(q).facets.filter((f) => { const s = kind.slot(f, q); return s && keys.has(keyOf(s)); });
        };
        const before = shownBy(p, alg);
        // Every facet shown belongs to the marked block: its block is the marked places now.
        const now = new Set(homes.map((h) => keyOf(follow(k.algToTransformation(alg.join(' '))).now(h))));
        for (const f of before) expect(kind.block(f, p).every((s) => now.has(keyOf(s))), id).toBe(true);
        const grips = solidAt(p).grips.filter((g) => !isFlip(g.step) || canSlice(p)), g = grips[random(grips.length)]!;
        const next = [...alg, g.step], q = p.applyAlg(g.step), after = shownBy(q, next);
        if (id === '3x4x5' && before.length && after.length) { // a box shows other sides as its shape changes: its block's cell turns with the grip
          const cellOf = (fs: typeof before) => new Set(fs.map((f) => point(f.cell!)));
          expect(cellOf(before).size).toBe(1);
          const moved = before.some((f) => g.moves(f)), [cell] = [...before].map((f) => f.cell!);
          expect([...cellOf(after)], `${id} after ${g.step}`).toEqual([point(moved ? rotate(cell!, g.axis, g.angle) : cell!)]);
        } else if (rigid && before.length === after.length) {
          const moved = before.some((f) => g.moves(f));
          const want = new Set(before.map((f) => point(moved ? rotate(f.centre, g.axis, g.angle) : f.centre)));
          // A box shows other sides as its shape changes: compare where both show the same number.
          for (const f of after) expect(want.has(point(f.centre)), `${id} after ${g.step}`).toBe(true);
        }
        alg = next; p = q;
      }
    }
  }, 120000);
});

it('a box\'s inner sides cannot be tapped to mark, its coloured ones can', () => {
  const model = boxModel([3, 4, 5]), kind = boxKind(model);
  import('../src/sim/kpuzzle').then(() => undefined);
  return kpuzzleFor(puzzleById('3x4x5')!).then((k) => {
    const p = k.defaultPattern().applyAlg('R'), facets = boxSolid(model, p).facets; // a quarter turn of 4x5 leaves blocks sticking out
    expect(facets.some((f) => !kind.outer(f, p))).toBe(true);
    expect(facets.some((f) => kind.outer(f, p))).toBe(true);
  });
});
