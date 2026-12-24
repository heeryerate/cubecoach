import type { KPattern, KPuzzle } from 'cubing/kpuzzle';
import { HALF, WAYS, type Motion } from './blocks';
import { along, arrange, COLORS_BY_WAY, emptyGeometry, look, NOTHING, PLASTIC, rotate, type Axis } from './box';
import type { Facet, Grip, Solid, Vec } from './drag';
import { placeKind, type Kind } from './marks';

// The 3x3x9 in the shape of a cube: nine thin layers, together as high as it is wide.
//
// Each of the 27 places of a 3x3x3 holds three thin slabs, stacked one way. A whole third of the cube always turns, and its slabs then lie another
// way. A single thin layer turns only while all nine stacks of its third stand along its axis: otherwise a slab lies across it. No source was
// found for this: it is read from photos of the real one.
//
// As in box.ts, a turn moves what the sides of all possible slabs show. Lengths are in slabs, from the middle: the cube reaches from -4.5 to 4.5.

const FACES = Object.keys(COLORS_BY_WAY), EDGE = 4.5;
const THREE = [-1, 0, 1], AXES = [0, 1, 2] as const;
const axisOf = (face: string) => WAYS[face]!.findIndex((n) => n !== 0) as Axis, signOf = (face: string) => Math.sign(WAYS[face]![axisOf(face)]!);

/** A side of a slab that may be there. `stack` is the axis its stack stands along. */
export interface Place { centre: Vec; stack: Axis; face: string; home: number; orbit?: string; ord: number }
/** A turn: the slabs between `lo` and `hi` along the axis of a face, clockwise. A `thin` one needs all stacks of its third along that axis. */
export interface Slice { name: string; face: string; axis: Axis; lo: number; hi: number; thin: boolean }

const THIRDS: [name: string, face: string, third: number][] = [['U', 'U', 1], ['D', 'D', -1], ['L', 'L', -1], ['R', 'R', 1], ['F', 'F', 1], ['B', 'B', -1],
  ['M', 'L', 0], ['E', 'D', 0], ['S', 'F', 0]];
const slices: Slice[] = [
  ...THIRDS.map(([name, face, third]): Slice => ({ name, face, axis: axisOf(face), lo: 3 * third - 1.5, hi: 3 * third + 1.5, thin: false })),
  // Thin layers are counted from their side, the fifth from the side whose way the middle third turns.
  ...FACES.flatMap((face) => [1, 2, 3, 4, ...('LDF'.includes(face) ? [5] : [])].map((depth): Slice => {
    const at = (5 - depth) * signOf(face);
    return { name: (depth > 1 ? depth : '') + face.toLowerCase(), face, axis: axisOf(face), lo: at - .5, hi: at + .5, thin: true };
  })),
];
const wholes = [['x', 'R'], ['y', 'U'], ['z', 'F']].map(([name, face]): Slice => ({ name: name!, face: face!, axis: axisOf(face!), lo: -EDGE, hi: EDGE, thin: false }));
const byName = new Map([...slices, ...wholes].map((s) => [s.name, s]));

/** How far a slab reaches from its centre along an axis. */
const reach = (stack: Axis, axis: Axis) => (stack === axis ? .5 : 1.5);
/** Where a side lies along its own axis. */
const plane = ({ centre, stack, face }: Place) => centre[axisOf(face)]! + signOf(face) * reach(stack, axisOf(face));
const moves = (s: Slice, centre: Vec) => centre[s.axis]! > s.lo && centre[s.axis]! < s.hi;

export const places: Place[] = THREE.flatMap((x) => THREE.flatMap((y) => THREE.flatMap((z) => AXES.flatMap((stack) => THREE.flatMap((k) => FACES.map((face, color): Place => {
  const centre = [x, y, z].map((n, i) => 3 * n + (i === stack ? k : 0)) as unknown as Vec, place: Place = { centre, stack, face, home: NOTHING, ord: -1 };
  if (stack === 1) place.home = Math.abs(plane(place)) === EDGE ? color : PLASTIC; // solved, all stacks stand upright
  return place;
}))))));
/** Where the sides of the stack at a place of the 3x3x3 begin in the list. */
const stackAt = ([x, y, z]: Vec, stack: Axis) => (((x + 1) * 9 + (y + 1) * 3 + z + 1) * 3 + stack) * 18;

const key = (centre: Vec, stack: Axis, way: Vec) => [...centre, stack, ...way].map((n) => n + 0).join();
const index = new Map(places.map((p, i) => [key(p.centre, p.stack, WAYS[p.face]!), i]));
/** For each place, the one whose content comes there. */
const sources = (s: Slice): number[] => places.map((p, i) => {
  if (!moves(s, p.centre) || (s.thin && p.stack !== s.axis)) return i;
  const back = (v: Vec) => rotate(v, s.axis, -signOf(s.face));
  return index.get(key(back(p.centre), back(along(p.stack, 1)).findIndex((n) => n !== 0) as Axis, back(WAYS[p.face]!)))!;
});
const { definition, orbits } = arrange('cubic-3x3x9', places, [...slices, ...wholes].map((s) => ({ name: s.name, from: sources(s) })));
const shownIn = (pattern: KPattern) => look({ places, orbits }, pattern);

/** The turns that are possible, given what each place shows. */
function possible(shown: ArrayLike<number>): Slice[] {
  const free = (s: Slice) => {
    const third = Math.round((s.lo + s.hi) / 6), u = (s.axis + 1) % 3, v = (s.axis + 2) % 3;
    return THREE.every((a) => THREE.every((b) => {
      const cell = [0, 0, 0];
      cell[s.axis] = third; cell[u] = a; cell[v] = b;
      return shown[stackAt(cell as unknown as Vec, s.axis)] !== NOTHING;
    }));
  };
  return slices.filter((s) => !s.thin || free(s));
}
export const slabsNow = (pattern: KPattern): Slice[] => possible(shownIn(pattern));
export const canTurnSlab = (pattern: KPattern, step: string): boolean => slabsNow(pattern).some((s) => s.name === step.replace(/2?'?$/, ''));

export function motionOf(turn: string): Motion | undefined {
  const s = byName.get(turn);
  return s && { axis: WAYS[s.face]!, angle: Math.PI / 2 };
}

const UNIT = HALF / EDGE;
/** The corners of a side, anticlockwise seen from outside. `across` is how far they stay from its edges along a stack, `beside` the other ways. */
function corners({ centre, stack, face }: Place, at: number, across = 0, beside = 0, lift = 0): Vec[] {
  const axis = axisOf(face), u = (axis + 1) % 3 as Axis, v = (axis + 2) % 3 as Axis, [right, up] = signOf(face) > 0 ? [u, v] : [v, u];
  const far = (a: Axis) => reach(stack, a) - (a === stack ? across : beside);
  return [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([r, t]) => {
    const p: number[] = [...centre];
    p[axis] = at + signOf(face) * lift;
    p[right]! += r! * far(right);
    p[up]! += t! * far(up);
    return p.map((n) => n * UNIT) as unknown as Vec;
  });
}

export interface SlabSide extends Facet { shows: number; stack: Axis; /** What is drawn on it. */ sticker: Vec[]; /** It goes along with the turn. */ turning: boolean }
/** The sides in sight: those on the surface, and those that a turn lays open. */
export function slabSides(pattern: KPattern, turn = ''): SlabSide[] {
  const shown = shownIn(pattern), slice = byName.get(turn);
  return places.flatMap((p, i): SlabSide[] => {
    if (shown[i] === NOTHING) return [];
    const at = plane(p), open = slice && axisOf(p.face) === slice.axis && (at === slice.lo || at === slice.hi);
    if (Math.abs(at) !== EDGE && !open) return [];
    const middle = [...p.centre];
    middle[axisOf(p.face)] = at;
    return [{ orbit: p.orbit ?? '', ord: p.ord, ori: 0, outline: corners(p, at), sticker: corners(p, at, .09, .16, .015), centre: middle.map((n) => n * UNIT) as unknown as Vec,
      normal: WAYS[p.face]!, cell: p.centre, place: i, stack: p.stack, shows: shown[i]!, turning: !!slice && moves(slice, p.centre) }];
  });
}

/** The puzzle in a position, as something to take hold of. */
export function slabSolid(pattern: KPattern): Solid {
  return { facets: slabSides(pattern), grips: slabsNow(pattern).map((s): Grip => ({ step: s.name, back: `${s.name}'`, axis: WAYS[s.face]!, angle: -Math.PI / 2,
    size: s.thin ? 1 : 3, moves: (f) => moves(s, f.cell!) })) };
}

/**
 * Random turns in two stages. Any quarter turn of an upright third locks thin layers, so at first the thin layers are turned, with half turns of the
 * sides in between, which leave them free. Then whole thirds are mixed.
 */
export function slabScramble(random: () => number = Math.random): string {
  const out: string[] = [], one = <T>(from: T[]): T => from[Math.floor(random() * from.length)]!;
  const names = (which: (s: Slice) => boolean) => slices.filter(which).map((s) => s.name), either = (name: string) => name + one(['', "'"]);
  const thin = names((s) => s.thin && s.axis === 1), upright = names((s) => !s.thin && s.axis !== 1), thirds = names((s) => !s.thin);
  let last = '';
  const other = (from: string[]) => (last = one(from.filter((n) => n !== last)));
  for (let i = 0; i < 10; i++) {
    const left = [...thin];
    for (let n = 0; n < 3; n++) out.push(either(left.splice(Math.floor(random() * left.length), 1)[0]!));
    out.push(`${other(upright)}2`);
  }
  for (let i = 0; i < 20; i++) out.push(either(other(thirds)));
  return out.join(' ');
}

/** The entry for the library's table, with a form drawn by ui/box-view.ts. */
export function slabCube() {
  let made: Promise<KPuzzle> | undefined;
  return {
    id: definition.name,
    fullName: '3x3x9 Cube',
    kpuzzle: () => made ??= import('cubing/kpuzzle').then(({ KPuzzle }) => new KPuzzle(definition)),
    pg: () => emptyGeometry(definition),
    svg: async (): Promise<string> => { throw new Error('a 3x3x9 cube has no flat drawing'); },
  };
}

/** For marking pieces (sim/marks.ts): a slab is the sides with its middle and its stack's way. */
export const slabKind: Kind = placeKind(places, (i) => `${places[i]!.centre.join()} ${places[i]!.stack}`);
