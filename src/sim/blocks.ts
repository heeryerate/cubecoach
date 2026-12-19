import type { KPattern, KPuzzle } from 'cubing/kpuzzle';
import { COLORS_BY_WAY, PLASTIC, RADIUS } from './box';
import type { Facet, Grip, Solid, Vec } from './drag';
import { side, type Side } from './square1';

// Cubes of eight corners and twelve edges that cubing.js does not draw as wanted: Redi Cube and Void Cube. Their pieces and turns are the library's,
// and only their form is made here. It never changes, only the colours do.

export const HALF = RADIUS / Math.sqrt(3); // of a side, as drawn
export const WAYS: Record<string, Vec> = { U: [0, 1, 0], D: [0, -1, 0], L: [-1, 0, 0], R: [1, 0, 0], F: [0, 0, 1], B: [0, 0, -1] };
/** The places of the library's pieces, by the sides they are on, in its order of orientations. */
export const SLOTS: Record<string, string[]> = {
  CORNERS: ['URF', 'UBR', 'ULB', 'UFL', 'DFR', 'DLF', 'DBL', 'DRB'],
  EDGES: ['UF', 'UR', 'UB', 'UL', 'DF', 'DR', 'DB', 'DL', 'FR', 'FL', 'BR', 'BL'],
};

/** The axis points out of the turned side, and the angle is clockwise seen from there. */
export interface Motion { axis: Vec; angle: number }
/** About the sides named: one, or the three of a corner. */
export function about(sides: string, angle: number): Motion {
  const axis = sum(...[...sides].map((f): [Vec, number] => [WAYS[f]!, 1])), length = Math.hypot(...axis);
  return { axis: axis.map((n) => n / length) as unknown as Vec, angle };
}
/** So much of each of these ways, in halves of a side. */
export const sum = (...parts: [Vec, number][]): Vec => [0, 1, 2].map((i) => HALF * parts.reduce((n, [v, by]) => n + v[i]! * by, 0)) as unknown as Vec;
export const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

interface Form {
  /** The outline of a block on one of its sides. This and the next are anticlockwise seen from outside. */
  outline(face: string, slot: string): Vec[];
  /** The other sides of the block, in bare plastic. */
  walls(outlines: Vec[][], slot: string): Vec[][];
  /** The turns that can be dragged, as the library names them. Which blocks they move is read from the library. */
  turns: Record<string, Motion>;
}
/** A side of a block. Walls are no stickers. */
interface Place extends Side { sticker: boolean }
const WHOLE: Record<string, Motion> = { x: about('R', Math.PI / 2), y: about('U', Math.PI / 2), z: about('F', Math.PI / 2) };

export function blocks({ outline, walls, turns }: Form) {
  const known = new WeakMap<KPuzzle, Place[]>();
  function placesOf(kpuzzle: KPuzzle): Place[] {
    let out = known.get(kpuzzle);
    if (!out) {
      const changes = Object.keys(turns).map((turn) => [turn, kpuzzle.moveToTransformation(turn).transformationData] as const);
      out = Object.entries(SLOTS).flatMap(([orbit, slots]) => slots.flatMap((slot, ord) => {
        const moved = changes.filter(([, c]) => c[orbit]!.permutation[ord] !== ord || c[orbit]!.orientationDelta[ord] !== 0).map(([turn]) => turn);
        const outlines = [...slot].map((face) => outline(face, slot));
        const make = (sticker: boolean) => (o: Vec[], ori: number): Place => ({ ...side(o, slot, ord, PLASTIC, [...Object.keys(WHOLE), ...moved]), orbit, ori, sticker });
        return [...outlines.map(make(true)), ...walls(outlines, slot).map(make(false))];
      }));
      known.set(kpuzzle, out);
    }
    return out;
  }
  const motionOf = (turn: string): Motion | undefined => turns[turn] ?? WHOLE[turn];
  return {
    motionOf,
    /** Every side of every block in a position, the walls too. */
    sides: (pattern: KPattern): Side[] => placesOf(pattern.kpuzzle).map((p) => {
      if (!p.sticker) return p;
      const { pieces, orientation } = pattern.patternData[p.orbit]!, home = SLOTS[p.orbit]![pieces[p.ord]!]!;
      return { ...p, shows: COLORS_BY_WAY[home[(p.ori + home.length - orientation[p.ord]!) % home.length]!]! };
    }),
    /** The puzzle as something to take hold of. */
    solid: ({ kpuzzle }: KPattern): Solid => ({
      facets: placesOf(kpuzzle).filter((p) => p.sticker),
      grips: Object.entries(turns).map(([turn, { axis, angle }]): Grip =>
        ({ step: turn, back: `${turn}'`, axis, angle: -angle, size: 1, moves: (f: Facet) => (f as Side).turns.includes(turn) })),
    }),
  };
}
