import type { KPattern, KPuzzle } from 'cubing/kpuzzle';
import type { PuzzleLoader } from 'cubing/puzzles';
import { about, cross, HALF, sum, WAYS, type Motion } from './blocks';
import { emptyGeometry, PLASTIC } from './box';
import type { Facet, Grip, Solid, Vec } from './drag';
import { side, type Side } from './square1';

// Mirror Cubes: a 3x3x3 and a 4x4x4 whose pieces differ in size, not in colour. Pieces, turns and positions are the library's, and only the form is made
// here. Where the plain cube would show a colour, the block is as thick as the layer of that colour. The inner layers are all equally thick and turn about
// their middle, so nothing is ever in the way.

/** How thick the outer layers are, where the inner ones are 1. Read from a photo of a 3x3 one, as no measurements were found. All differ. */
export const THICK: Record<string, number> = { U: .7, D: 1.3, L: .5, R: 1.5, F: 1.1, B: .9 };
const FACES = Object.keys(WAYS);
/** One block's width, in the units of `sum`. The corner farthest from the middle must stay within a sphere, as it can come to any place. */
const unitOf = (n: number) => Math.sqrt(3) / Math.hypot(...['R', 'F', 'D'].map((f) => (n - 2) / 2 + THICK[f]!));
/** How wide the solved cube of n layers is, as drawn. */
export const widthOf = (n: number): number => n * unitOf(n) * HALF;

const MIDDLE: Record<string, string> = { M: 'L', E: 'D', S: 'F' }, WHOLE: Record<string, string> = { x: 'R', y: 'U', z: 'F' };
/** A turn by its name: about which side, and from which layer to which, counted from there. */
function read(turn: string, n: number): { face: string; from: number; to: number } | undefined {
  if (WHOLE[turn]) return { face: WHOLE[turn], from: 1, to: n };
  if (MIDDLE[turn]) return n === 3 ? { face: MIDDLE[turn], from: 2, to: 2 } : undefined;
  const [, depth, face, wide] = /^(\d?)([UDLRFB])(w?)$/.exec(turn) ?? [];
  return face ? { face, from: wide ? 1 : Number(depth || 1), to: Number(depth || (wide ? 2 : 1)) } : undefined;
}
export const motionOf = (turn: string): Motion | undefined => {
  const face = WHOLE[turn] ?? MIDDLE[turn] ?? /[UDLRFB]/.exec(turn)?.[0];
  return face ? about(face, Math.PI / 2) : undefined;
};
/** The turns that can be dragged. */
export const dragged = (n: number) => [...FACES, ...(n === 3 ? Object.keys(MIDDLE) : FACES.map((f) => `2${f}`))];

/** A sticker of the plain cube: the library's name for it. */
export interface Sticker { orbit: string; ord: number; ori: number }
/** A place for a block: its layer along each axis, the stickers it has there, and the turns that move it. */
export interface Place { cell: Vec; stickers: Map<string, Sticker>; turns: string[] }
export interface Form { n: number; places: Place[]; /** The side of the solved cube a sticker is on. */ faces: Map<string, string> }
const forms = new WeakMap<KPuzzle, Form>();
export const nameOf = ({ orbit, ord, ori }: Sticker) => `${orbit} ${ord} ${ori}`;

export function formOf(n: number, stickers: readonly (Sticker & { coords: number[]; isDup?: boolean })[]): Form {
  const half = Math.max(...stickers.flatMap((s) => s.coords)), places = new Map<string, Place>(), faces = new Map<string, string>();
  const names = [...dragged(n), ...FACES.map((f) => `${f}w`), ...Object.keys(WHOLE)];
  for (const { coords, orbit, ord, ori, isDup } of stickers) {
    if (isDup) continue;
    const middle = [0, 1, 2].map((a) => coords.filter((_, i) => i % 3 === a).reduce((x, y) => x + y, 0) / (coords.length / 3) / half) as unknown as Vec;
    const face = FACES.find((f) => middle[0] * WAYS[f]![0] + middle[1] * WAYS[f]![1] + middle[2] * WAYS[f]![2] > .99)!;
    const cell = middle.map((m) => Math.min(n - 1, Math.floor((m + 1) / 2 * n))) as unknown as Vec, key = cell.join();
    let place = places.get(key);
    if (!place) {
      const turns = names.filter((name) => {
        const { face: about, from, to } = read(name, n)!, axis = WAYS[about]!.findIndex((v) => v !== 0);
        const depth = WAYS[about]![axis]! > 0 ? n - cell[axis]! : cell[axis]! + 1;
        return depth >= from && depth <= to;
      });
      places.set(key, place = { cell, stickers: new Map(), turns });
    }
    place.stickers.set(face, { orbit, ord, ori });
    faces.set(nameOf({ orbit, ord, ori }), face);
  }
  return { n, places: [...places.values()], faces };
}

/** The side of the solved cube that a sticker's content comes from. */
function colourAt(pattern: KPattern, faces: Form['faces'], { orbit, ord, ori }: Sticker): string {
  const { pieces, orientation } = pattern.patternData[orbit]!, { defaultPattern, orbits } = pattern.kpuzzle.definition;
  const home = defaultPattern[orbit]!.pieces.indexOf(pieces[ord]!), count = orbits.find((o) => o.orbitName === orbit)!.numOrientations;
  return faces.get(nameOf({ orbit, ord: home, ori: orbit === 'CENTERS' ? 0 : (ori + count - orientation[ord]!) % count }))!; // the twist of a centre cannot be seen
}

/** Every side of every block in a position. Silver ones show 0. */
export function mirrorSides(pattern: KPattern): Side[] {
  const { n, places, faces } = forms.get(pattern.kpuzzle)!, unit = unitOf(n), inner = (n - 2) / 2;
  return places.flatMap(({ cell, stickers, turns }) => {
    /** How far the block reaches towards a side, from the middle of the cube. */
    const far = (face: string) => {
      const sticker = stickers.get(face), axis = WAYS[face]!.findIndex((v) => v !== 0), up = WAYS[face]![axis]! > 0;
      if (sticker) return unit * (inner + THICK[colourAt(pattern, faces, sticker)]!);
      return unit * (up ? cell[axis]! - inner : inner + 1 - cell[axis]!);
    };
    const opposite = (face: string) => FACES[FACES.indexOf(face) ^ 1]!;
    return FACES.map((face, ord) => {
      const v = WAYS[face]!, way = (w: Vec) => FACES.find((f) => WAYS[f]!.every((x, i) => x === w[i]))!, right = way([v[1], v[2], v[0]]), up = way(cross(v, WAYS[right]!).map((x) => x + 0) as unknown as Vec);
      const outline = [[right, up], [opposite(right), up], [opposite(right), opposite(up)], [right, opposite(up)]].map((around) =>
        sum(...[face, ...around].map((f): [Vec, number] => [WAYS[f]!, far(f)])));
      return side(outline, cell.join(), ord, stickers.has(face) ? 0 : PLASTIC, turns);
    });
  });
}

/** The puzzle in a position, as something to take hold of, by the plastic too. */
export const mirrorSolid = (pattern: KPattern): Solid => ({
  facets: mirrorSides(pattern),
  grips: dragged(forms.get(pattern.kpuzzle)!.n).map((turn): Grip => {
    const { axis, angle } = motionOf(turn)!;
    return { step: turn, back: `${turn}'`, axis, angle: -angle, size: 1, moves: (f: Facet) => (f as Side).turns.includes(turn) };
  }),
});

/** The library's entry for one of n layers, made from the plain cube's, with a form drawn by ui/box-view.ts. */
export function mirrorCube(cube: PuzzleLoader, n: 3 | 4) {
  let made: Promise<KPuzzle> | undefined;
  const kpuzzle = () => made ??= Promise.all([cube.kpuzzle(), cube.pg!()]).then(([k, pg]) => {
    forms.set(k, formOf(n, pg.get3d().stickers));
    return k;
  });
  return {
    id: `mirror_cube_${n}`,
    fullName: `${n}x${n} Mirror Cube`,
    kpuzzle,
    pg: async () => emptyGeometry((await kpuzzle()).definition),
    svg: async (): Promise<string> => { throw new Error('a Mirror Cube has no flat drawing'); },
  };
}

/** The library's sticker place of a facet of the solid, for following marked pieces (sim/marks.ts): bare plastic has none. */
export function mirrorSlot(facet: Facet, pattern: KPattern): Sticker | undefined {
  return forms.get(pattern.kpuzzle)?.places.find((p) => p.cell.join() === facet.orbit)?.stickers.get(FACES[facet.ord]!);
}
