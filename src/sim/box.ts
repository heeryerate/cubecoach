import type { KPattern, KPuzzleDefinition, KTransformationData } from 'cubing/kpuzzle';
import type { PuzzleGeometry, StickerDat } from 'cubing/puzzle-geometry';
import type { Turns } from '../puzzles';
import type { Facet, Grip, Solid, Vec } from './drag';
import { placeKind, type Kind } from './marks';

// Every box of a x b x c blocks, up to 7 each way. cubing.js can only cut regular solids, so these are made here.
//
// A box need not stay a box: in a 3x4x5, a 3x5 layer can stop after a quarter turn, and then sticks out. So the model is a
// larger space of cells, some of them empty, and a turn moves the cells of some neighbouring layers. Each cell has six sides, and
// what a side shows (a colour, bare plastic or nothing) is what the turns move about.
//
// Which layers can turn depends on the position, as on the real puzzle (see jaapsch.net/puzzles/cube345.htm). Inside, a 3x4x5 is a
// 3x3x4, the core. The layers beyond it are caps, fixed to the block behind them. A cap layer can turn on its own only when it
// is full. Otherwise it goes along with the layer it is fixed to.
//
// The user can also choose that a box keeps its shape (`keep`): then layers that are not square turn by halves only.

export const MAX_SIDE = 7;
/** Ends the id of a box that keeps its shape. */
export const KEEPING = '-box';
export type Size = readonly [number, number, number];
export type Axis = 0 | 1 | 2; // x to the right, y up, z to the viewer

const FACES = [
  { name: 'U', axis: 1, sign: 1, color: '#ffffff' }, { name: 'D', axis: 1, sign: -1, color: '#f4f400' },
  { name: 'L', axis: 0, sign: -1, color: '#ff8000' }, { name: 'R', axis: 0, sign: 1, color: '#ff0000' },
  { name: 'F', axis: 2, sign: 1, color: '#44ee00' }, { name: 'B', axis: 2, sign: -1, color: '#2266ff' },
] as const;
type Face = (typeof FACES)[number];
const MIDDLE: Record<string, string> = { L: 'M', D: 'E', F: 'S' }; // the middle of three turns as these faces do
export const RADIUS = 1.77 / 2; // from the middle to a corner, as drawn: about as large as the library's cubes

/** What a side of a cell shows: the number of a face's colour, or one of these. */
export const PLASTIC = -1, NOTHING = -2;
export const COLORS: readonly string[] = FACES.map((f) => f.color);
export const COLORS_BY_WAY: Record<string, number> = Object.fromEntries(FACES.map((f, i) => [f.name, i]));

/** Width, height and depth. The side unlike the other two stands upright, otherwise the longest. */
function standing([a, b, c]: Size): [number, number, number] {
  if (![a, b, c].every((n) => Number.isInteger(n) && n >= 1 && n <= MAX_SIDE)) throw new Error(`a box has sides of 1 to ${MAX_SIDE}, not ${a}x${b}x${c}`);
  const [s, m, l] = [a, b, c].sort((p, q) => p - q) as [number, number, number];
  return m === l ? [m, s, m] : [m, l, s];
}

/** After a quarter turn the blocks line up with the others only if both sides of the layer are odd, or both even. */
function halfOnly(sides: Size, axis: Axis, keep: boolean): boolean {
  const differ = sides[(axis + 1) % 3]! - sides[(axis + 2) % 3]!;
  return keep ? differ !== 0 : differ % 2 !== 0;
}

interface Layer { step: string; inner: boolean; face: Face; /** It turns by halves only. */ half: boolean }

/** The layers of the solved box. Each of them can turn. */
function layersOf(sides: Size, keep: boolean): Layer[] {
  return FACES.flatMap((face) => {
    const n = sides[face.axis];
    if (n === 1) return []; // the whole box, not a layer
    const half = halfOnly(sides, face.axis, keep);
    const depths = Array.from({ length: Math.floor(n / 2) }, (_, i) => i + 1);
    if (n % 2 && MIDDLE[face.name]) depths.push((n + 1) / 2);
    return depths.map((depth) => {
      const name = depth === 1 ? face.name : n === 3 ? MIDDLE[face.name]! : depth + face.name;
      return { step: name + (half ? '2' : ''), inner: depth > 1, face, half };
    });
  }).sort((a, b) => Number(a.inner) - Number(b.inner)); // as in boxTurns
}

export function boxTurns(size: Size, keep = false): Turns {
  const all = layersOf(standing(size), keep), named = (inner: boolean) => all.filter((l) => l.inner === inner).map((l) => l.step);
  return { main: named(false), inner: named(true) };
}

/** Whether a turn can leave it other than a box: a layer whose sides differ, yet which stops after a quarter turn. */
export function changesShape(size: Size): boolean {
  const sides = standing(size);
  return layersOf(sides, false).some(({ half, face }) => !half && sides[(face.axis + 1) % 3] !== sides[(face.axis + 2) % 3]);
}

/** Quarter turns clockwise, seen from the positive end of the axis. */
export function rotate(at: Vec, axis: Axis, quarters: number): Vec {
  const u = (axis + 1) % 3, v = (axis + 2) % 3, out = [...at];
  for (let i = 0; i < (quarters + 4) % 4; i++) [out[u], out[v]] = [out[v]!, -out[u]!];
  return out as unknown as Vec;
}
const key = (at: Vec) => at.map((n) => n + 0).join();
export const along = (axis: Axis, n: number): Vec => [0, 1, 2].map((i) => (i === axis ? n : 0)) as unknown as Vec;
const plus = (a: Vec, b: Vec): Vec => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];

/** One side of a cell. Cells are measured in half blocks from the middle of the box, so neighbours are 2 apart. */
interface Place extends Shower { cell: Vec; face: Face; /** The place facing it in the next cell. */ beyond?: number }
/** How a kind of turn moves: about which face, clockwise, and which cells. */
interface Motion { face: Face; moves(cell: Vec): boolean }
/** Neighbouring layers that turn as one in some position. */
export interface Group extends Motion {
  /** As the library writes it. `name` is without the amount. */
  step: string;
  name: string;
  /** It turns by halves only. */
  half: boolean;
  /** Not at the surface of the solved box. */
  inner: boolean;
  /** Its place among the others of its face. */
  depth: number;
  /** For each place, the one whose content comes there. */
  from: number[];
}
export interface Box {
  sides: Size;
  /** Half a block, as drawn. */
  unit: number;
  core: Size;
  /** The space its cells take up. */
  space: Size;
  /** Six for each cell, one after the other. */
  places: Place[];
  orbits: Map<string, number[]>;
  /** By axis and the ends of the group along it. */
  groups: Map<string, Group>;
  /** Turns of the whole puzzle: for each place, the one whose content comes there. */
  wholes: number[][];
  /** By name, without the amount. */
  motions: Map<string, Motion>;
  definition: KPuzzleDefinition;
}

const models = new Map<string, Box>();
const idOf = (size: Size, keep: boolean) => size.join('x') + (keep ? KEEPING : '');
export function boxModel(size: Size, keep = false): Box {
  const id = idOf(size, keep);
  let model = models.get(id);
  if (!model) models.set(id, model = make(size, keep));
  return model;
}

function make(size: Size, keep: boolean): Box {
  const sides = standing(size);
  // A side can come to stand where another one was if the two differ by an even number.
  const like = (n: number) => sides.filter((m) => (m - n) % 2 === 0);
  const space = (keep ? sides : sides.map((n) => Math.max(...like(n)))) as unknown as Size, core = (keep ? sides : sides.map((n) => Math.min(...like(n)))) as unknown as Size;
  const range = (n: number) => Array.from({ length: n }, (_, i) => 2 * i + 1 - n);
  const places: Place[] = range(space[0]!).flatMap((x) => range(space[1]!).flatMap((y) => range(space[2]!).flatMap((z) => FACES.map((face, color): Place => {
    const cell: Vec = [x, y, z], full = cell.every((n, i) => Math.abs(n) < sides[i]!);
    const outside = cell[face.axis] * face.sign + 1 === sides[face.axis];
    return { cell, face, home: !full ? NOTHING : outside ? color : PLASTIC, ord: -1 };
  }))));
  /** A point of its own for each side of each cell. */
  const spot = (cell: Vec, axis: Axis, sign: number) => plus([cell[0] * 2, cell[1] * 2, cell[2] * 2], along(axis, sign));
  const index = new Map(places.map((p, i) => [key(spot(p.cell, p.face.axis, p.face.sign)), i]));
  for (const p of places) p.beyond = index.get(key(spot(plus(p.cell, along(p.face.axis, 2 * p.face.sign)), p.face.axis, -p.face.sign)));

  const motions = new Map<string, Motion>(), turns: { name: string; from: number[] }[] = [], groups: Box['groups'] = new Map(), wholes: number[][] = [];
  const add = (name: string, half: boolean, { face, moves }: Motion): number[] => {
    motions.set(name, { face, moves });
    const from = places.map((p, i) => (moves(p.cell) ? index.get(key(rotate(spot(p.cell, p.face.axis, p.face.sign), face.axis, half ? 2 : -face.sign)))! : i));
    // The library can reverse a turn, but not one that is only known as a half turn.
    for (const n of half ? [`${name}2`, `${name}2'`] : [name]) turns.push({ name: n, from });
    return from;
  };
  for (const axis of [0, 1, 2] as const) {
    const last = space[axis] - 1, inCore = (at: number) => Math.abs(at) < core[axis], half = halfOnly(sides, axis, keep);
    for (let lo = -last; lo <= last; lo += 2) for (let hi = lo; hi <= last; hi += 2) {
      // Caps are fixed to one layer of the core, or to each other.
      if (hi - lo === 2 * last || (hi > lo && inCore(lo) && inCore(hi)) || (hi > lo && (inCore(lo) ? lo : inCore(hi) ? hi : undefined) !== undefined
        && !(inCore(lo) ? lo === core[axis] - 1 : hi === 1 - core[axis]))) continue;
      const moves = (cell: Vec) => cell[axis] >= lo && cell[axis] <= hi, { face, name, depth, inner } = nameOf(axis, lo, hi, sides[axis], space[axis]);
      const from = add(name, half, { face, moves });
      groups.set([axis, lo, hi].join(), { name, step: name + (half ? '2' : ''), half, face, moves, depth, inner, from });
    }
  }
  // Turns of the whole puzzle, to recognise it as solved however it is held.
  for (const [name, f] of [['x', 'R'], ['y', 'U'], ['z', 'F']] as const) {
    const face = FACES.find((g) => g.name === f)!;
    if (sides[face.axis] > 1) wholes.push(add(name, halfOnly(sides, face.axis, keep), { face, moves: () => true }));
  }

  const { definition, orbits } = arrange(idOf(size, keep), places, turns);
  return { sides, core, space, unit: RADIUS / Math.hypot(...sides), places, orbits, groups, wholes, motions, definition };
}

/** Something that shows a colour, or what stands for none, and passes it on when turned. */
export interface Shower { home: number; orbit?: string; ord: number; /** Turns take it elsewhere, though it may have no orbit, as all its group look alike. */ moves?: boolean }
/** The library's definition for places and turns. Each turn gives for each place the one whose content comes there. Also says on each place where it went. */
export function arrange(name: string, places: Shower[], turns: { name: string; from: number[] }[]): { definition: KPuzzleDefinition; orbits: Map<string, number[]> } {
  // Places that can exchange their contents belong together.
  const group = places.map((_, i) => i);
  const root = (i: number): number => { while (group[i] !== i) i = group[i] = group[group[i]!]!; return i; };
  for (const { from } of turns) from.forEach((f, i) => { group[root(i)] = root(f); });
  const together = new Map<number, number[]>();
  places.forEach((_, i) => { const r = root(i), own = together.get(r); if (own) own.push(i); else together.set(r, [i]); });

  const definition: KPuzzleDefinition = { name, orbits: [], defaultPattern: {}, moves: {} }, orbits = new Map<string, number[]>();
  const moves: Record<string, KTransformationData> = Object.fromEntries(turns.map((t) => [t.name, {}]));
  for (const own of together.values()) {
    if (own.length > 1) for (const i of own) places[i]!.moves = true;
    if (new Set(own.map((i) => places[i]!.home)).size === 1) continue; // always the same
    const orbit = `PLACES${orbits.size + 1}`, still = own.map(() => 0);
    own.forEach((i, n) => { places[i]!.orbit = orbit; places[i]!.ord = n; });
    orbits.set(orbit, own);
    definition.orbits.push({ orbitName: orbit, numPieces: own.length, numOrientations: 1 });
    const first = new Map<number, number>();
    own.forEach((i, n) => { if (!first.has(places[i]!.home)) first.set(places[i]!.home, n); });
    definition.defaultPattern[orbit] = { pieces: own.map((i) => first.get(places[i]!.home)!), orientation: still }; // what looks the same is the same
    for (const t of turns) moves[t.name]![orbit] = { permutation: own.map((i) => places[t.from[i]!]!.ord), orientationDelta: still };
  }
  definition.moves = moves;
  return { definition, orbits };
}

/** A name for the layers between two ends, from the nearer face: as cubers write it, and counted in the solved box, where that is possible. */
function nameOf(axis: Axis, lo: number, hi: number, side: number, space: number): { face: Face; name: string; depth: number; inner: boolean } {
  const middle = lo + hi === 0, face = FACES.find((f) => f.axis === axis && (middle ? !!MIDDLE[f.name] : f.sign === Math.sign(lo + hi)))!;
  const [outer, within] = face.sign > 0 ? [hi, lo] : [-lo, -hi];
  const depth = (at: number, n: number) => (n + 1 - at) / 2;
  const to = depth(within, side), out = { face, depth: to, inner: outer < side - 1 };
  if (outer === space - 1 && within < side) return { ...out, name: to === 1 ? face.name : `${to > 2 ? to : ''}${face.name}w` }; // with all that sticks out
  if (out.inner) {
    const from = depth(outer, side);
    return { ...out, name: from < to ? `${from}-${to}${face.name}w` : middle && side === 3 ? MIDDLE[face.name]! : to + face.name };
  }
  // "o" for out: counted from the farthest place a block can come to.
  const first = depth(outer, space), final = depth(within, space);
  return { ...out, name: `${first < final ? `${first}-${final}` : first > 1 ? first : ''}${face.name}o` };
}

/** The turns that are possible in a position, given what each place shows. */
export function groupsNow({ core, space, places, groups }: Box, shown: ArrayLike<number>): Group[] {
  const out: Group[] = [];
  for (const axis of [0, 1, 2] as const) {
    const u = (axis + 1) % 3, v = (axis + 2) % 3, last = space[axis] - 1;
    const layers = Array.from({ length: space[axis] }, () => ({ count: 0, u: 0, v: 0 })), layer = (at: number) => layers[(at + last) / 2]!;
    for (let i = 0; i < places.length; i += 6) {
      if (shown[i] === NOTHING) continue;
      const { cell } = places[i]!, l = layer(cell[axis]);
      l.count++;
      l.u = Math.max(l.u, Math.abs(cell[u]!) + 1);
      l.v = Math.max(l.v, Math.abs(cell[v]!) + 1);
    }
    /** One solid rectangle in the middle, at least as large as the core. */
    const full = (at: number) => { const l = layer(at); return l.count === l.u * l.v && l.u >= core[u]! && l.v >= core[v]!; };
    /** Whether the layers on both sides of this place can slide over each other. */
    const loose = (at: number) => {
      if (Math.abs(at) < core[axis]) return true;
      const beyond = at + Math.sign(at);
      return layer(beyond).count > 0 && full(beyond);
    };
    let lo = -last;
    for (let at = -last + 1; at <= last + 1; at += 2) { // between two layers
      if (at <= last && !loose(at)) continue;
      const group = groups.get([axis, lo, at - 1].join());
      if (group) out.push(group); // none if it is the whole puzzle
      lo = at + 1;
    }
  }
  const order = (g: Group) => (g.inner ? 100 : 0) + FACES.indexOf(g.face) * 10 + g.depth;
  return out.sort((a, b) => order(a) - order(b)); // as in boxTurns
}

export const canTurn = (model: Box, pattern: KPattern, step: string): boolean =>
  groupsNow(model, look(model, pattern)).some((g) => g.name === step.replace(/2?'?$/, ''));

/** What each place shows in a position. */
export function look({ places, orbits }: { places: Shower[]; orbits: Map<string, number[]> }, pattern: KPattern): number[] {
  return places.map((p) => (p.orbit ? places[orbits.get(p.orbit)![pattern.patternData[p.orbit]!.pieces[p.ord]!]!]!.home : p.home));
}

/** The corners of a side, anticlockwise seen from outside. `part` is how much of its width they span, `lift` how far they are raised. */
export function corners({ unit }: Box, { cell, face }: Place, part = 1, lift = 0): Vec[] {
  const u = (face.axis + 1) % 3, v = (face.axis + 2) % 3, [right, up] = face.sign > 0 ? [u, v] : [v, u];
  return [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([r, t]) => {
    const p: number[] = [...cell];
    p[face.axis]! += face.sign * (1 + lift);
    p[right]! += r! * part;
    p[up]! += t! * part;
    return p.map((n) => n * unit) as unknown as Vec;
  });
}

/** The puzzle in a position, as something to take hold of. Bare plastic can be held too. */
export function boxSolid(model: Box, pattern: KPattern): Solid {
  const shown = look(model, pattern);
  const facets = model.places.flatMap((p, i): Facet[] => {
    if (shown[i] === NOTHING || (p.beyond !== undefined && shown[p.beyond] !== NOTHING)) return [];
    const normal = along(p.face.axis, p.face.sign), centre = plus(p.cell, normal).map((n) => n * model.unit) as unknown as Vec;
    return [{ orbit: p.orbit ?? '', ord: p.ord, ori: 0, outline: corners(model, p), centre, normal, cell: p.cell, place: i }];
  });
  const grips = groupsNow(model, shown).map(({ step, face, half, moves }): Grip => ({
    step, back: half ? step : `${step}'`, axis: along(face.axis, face.sign), angle: -(half ? Math.PI : Math.PI / 2), size: 1, moves: (f) => moves(f.cell!),
  }));
  return { facets, grips };
}

/** What the library's player needs to start. It can only recolour a fixed shape, so it gets nothing to show: ui/box-view.ts draws. */
async function nothingToShow(definition: KPuzzleDefinition): Promise<StickerDat> {
  const { Move } = await import('cubing/alg');
  const coords = [1, 1, 0, -1, 1, 0, -1, -1, 0, 1, -1, 0].map((n) => n * 1e-3);
  return {
    stickers: definition.orbits.flatMap(({ orbitName: orbit, numPieces, numOrientations }, n) => Array.from({ length: numPieces * numOrientations }, (_, i) =>
      ({ coords, color: '#000000', orbit, ord: i % numPieces, ori: Math.floor(i / numPieces), face: 0, isDup: n + i > 0 }))),
    faces: [{ name: 'U', coords }],
    axis: FACES.map((f) => ({ coordinates: [...along(f.axis, f.sign)], quantumMove: new Move(f.name), order: 4 })),
    unswizzle: () => null,
    notationMapper: { notationToInternal: (m) => m, notationToExternal: (m) => (definition.moves[m.toString()] ? m : null) },
    textureMapper: { getuv: () => [0, 0] },
  };
}

/** The library's way to ask for a puzzle's form, for one that is drawn here. */
export async function emptyGeometry(definition: KPuzzleDefinition): Promise<PuzzleGeometry> {
  const ready = await nothingToShow(definition);
  return { get3d: () => ({ ...ready, stickers: [...ready.stickers] }) } as unknown as PuzzleGeometry; // the player empties the list
}

/** Nothing is dimmed. The library's own way of saying so stops at five orientations, and fails on puzzles with more. */
export const plainMask = (definition: KPuzzleDefinition) => ({ orbits: Object.fromEntries(definition.orbits.map((o) =>
  [o.orbitName, { pieces: Array.from({ length: o.numPieces }, () => null) }])) });

/** The library's entry for a box. */
export function box(size: Size, keep = false) {
  const model = boxModel(size, keep), id = idOf(size, keep);
  return {
    id,
    fullName: id,
    kpuzzle: async () => new (await import('cubing/kpuzzle')).KPuzzle(model.definition),
    pg: () => emptyGeometry(model.definition),
    svg: async (): Promise<string> => { throw new Error('a box has no flat drawing'); },
  };
}

/** For marking pieces (sim/marks.ts): a block is the six places of its cell, marked by a tap on a coloured side, not on an inner one. */
export const boxKind = (model: Box): Kind => placeKind(model.places, (i) => String(Math.floor(i / 6)), (i, pattern) => look(model, pattern)[i] !== PLASTIC);
