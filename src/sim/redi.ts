import type { PuzzleLoader } from 'cubing/puzzles';
import { about, blocks, cross, SLOTS, sum, WAYS } from './blocks';
import { emptyGeometry } from './box';
import type { Vec } from './drag';

// Redi Cube, which cubing.js only draws flat. Every turn is a third of a turn about a corner, and takes the three edges beside it along.

/** The turns, as the library names them, and the corner each is about. */
const TURNS: Record<string, number> = { F: 0, R: 7, B: 6, L: 5, U: 2, UR: 1, UL: 3, D: 4 };

function outline(face: string, slot: string): Vec[] {
  const n = WAYS[face]!, [u, v] = [...slot].filter((f) => f !== face).map((f) => WAYS[f]!) as [Vec, Vec?];
  const t = v ?? cross(n, u), at = (a: number, b: number) => sum([n, 1], [u, a], [t, b]), third = 1 / 3;
  const points = v ? [at(1, third), at(1, 1), at(third, 1), at(third, third)]
    : [at(1, -third), at(1, third), at(third, third), at(0, 0), at(third, -third)]; // its tip is in the middle of the side
  const turned = cross(u, t), outside = turned[0] * n[0] + turned[1] * n[1] + turned[2] * n[2] > 0;
  return outside ? points : points.reverse();
}
const same = (a: Vec, b: Vec) => a.every((n, i) => Math.abs(n - b[i]!) < 1e-9);
/** Flat walls from the outline of a block to the middle of the cube. They only show during a turn. */
function walls(outlines: Vec[][]): Vec[][] {
  const edges = outlines.flatMap((o) => o.map((p, i) => [p, o[(i + 1) % o.length]!] as const));
  return edges.filter(([p, q]) => !edges.some(([r, s]) => same(p, s) && same(q, r))).map(([p, q]) => [q, p, [0, 0, 0]]);
}

export const { sides: rediSides, solid: rediSolid, motionOf } = blocks({ outline, walls,
  turns: Object.fromEntries(Object.entries(TURNS).map(([turn, corner]) => [turn, about(SLOTS['CORNERS']![corner]!, 2 * Math.PI / 3)])) });

/** The library's entry for it: its own pieces and turns, with a form drawn by ui/box-view.ts. */
export function redi(flat: PuzzleLoader) {
  return {
    id: 'redi_cube-solid',
    fullName: flat.fullName,
    kpuzzle: () => flat.kpuzzle(),
    pg: async () => emptyGeometry((await flat.kpuzzle()).definition),
    svg: () => flat.svg(),
  };
}
