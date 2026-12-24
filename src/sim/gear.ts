import type { KPattern, KPuzzle, KPuzzleDefinition, KTransformationData } from 'cubing/kpuzzle';
import { about, cross, HALF, SLOTS, sum, WAYS, type Motion } from './blocks';
import { COLORS_BY_WAY, emptyGeometry, PLASTIC, plainMask } from './box';
import type { Facet, Grip, Solid, Vec } from './drag';
import { pieceKind } from './marks';
import { side, type Side } from './square1';

// Gear Cube. cubing.js has none, so its pieces and turns are made here too.
//
// A side turns by halves only. Meanwhile the opposite side stays, the middle layer between them follows by a quarter turn, and the edges of that layer are
// gears that roll between the two sides (jaapsch.net/puzzles/gearcube.htm). They end a sixth of a turn further: of all sixths only that gives the
// 41472 positions and the 12 turns that are known. How many teeth there are around a side was not to be found. With 20 to the 6 of an edge
// the gears roll by 300 degrees, which ends in the right place and fits the width of an edge.

const TEETH = 6, AROUND = 20;
const SPIN = Math.PI / 2 * AROUND / TEETH;
const PITCH = TEETH / AROUND; // how far from its axis a gear touches the sides, at distance 1 from the middle of the cube
const FACES = 'UDLRFB';
export const PLACES: Record<string, string[]> = { ...SLOTS, CENTERS: [...FACES] };
const KINDS: Record<string, number> = { CORNERS: 3, EDGES: TEETH, CENTERS: 1 }; // orientations. Of an edge: sixths of a turn, clockwise seen from outside

// ---- turning

const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
/** Turned clockwise, seen from where the axis points. */
export function turned(p: Vec, { axis, angle }: Motion): Vec {
  const c = Math.cos(angle), s = Math.sin(-angle), d = dot(p, axis) * (1 - c), x = cross(axis, p);
  return [0, 1, 2].map((i) => p[i]! * c + x[i]! * s + axis[i]! * d) as unknown as Vec;
}
const faceOf = (way: Vec): string => Object.keys(WAYS).find((f) => dot(WAYS[f]!, way) > .9)!;
const WHOLE: Record<string, string> = { x: 'R', y: 'U', z: 'F' };
const opposite = (face: string) => FACES[FACES.indexOf(face) ^ 1]!;

/** How the block at a place goes along with a turn, apart from the spin of a gear. */
function carried(turn: string, slot: string): Motion | undefined {
  if (WHOLE[turn]) return about(WHOLE[turn], Math.PI / 2);
  if (slot.includes(turn)) return about(turn, Math.PI);
  return slot.includes(opposite(turn)) ? undefined : about(turn, Math.PI / 2);
}
const rolls = (turn: string, slot: string) => !WHOLE[turn] && slot.length === 2 && !slot.includes(turn) && !slot.includes(opposite(turn));

function change(turn: string): KTransformationData {
  return Object.fromEntries(Object.entries(PLACES).map(([orbit, slots]) => {
    const permutation = slots.map((_, i) => i), orientationDelta = slots.map(() => 0);
    slots.forEach((slot, from) => {
      const motion = carried(turn, slot);
      if (!motion) return;
      const now = [...slot].map((f) => faceOf(turned(WAYS[f]!, motion))), to = slots.findIndex((s) => now.every((f) => s.includes(f)));
      const first = slots[to]!.indexOf(now[0]!); // where its first side has gone
      permutation[to] = from;
      orientationDelta[to] = orbit === 'EDGES' ? (first * TEETH / 2 + (rolls(turn, slot) ? 1 : 0)) % TEETH : first;
    });
    return [orbit, { permutation, orientationDelta }];
  }));
}
const TURNS = [...FACES];
const definition = (): KPuzzleDefinition => ({
  name: 'gear_cube',
  orbits: Object.entries(PLACES).map(([orbitName, slots]) => ({ orbitName, numPieces: slots.length, numOrientations: KINDS[orbitName]! })),
  defaultPattern: Object.fromEntries(Object.entries(PLACES).map(([orbit, slots]) => [orbit, { pieces: slots.map((_, i) => i), orientation: slots.map(() => 0) }])),
  moves: Object.fromEntries([...TURNS, ...Object.keys(WHOLE)].map((turn) => [turn, change(turn)])),
});

// ---- the form: each block is a cone from the middle of the cube to its outline on the surface

const RAD = Math.PI / 180;
/** Points around a gear: how far from its axis, and the angle from where it points to the middle of its first side. */
type Polar = readonly [number, number];
/** A point on side `n` of the cube beside the edge towards `g`: `h` is the way along that edge. */
function beside(n: Vec, g: Vec, h: Vec, [far, degrees]: Polar): Vec {
  const c = far * Math.cos(degrees * RAD), s = far * Math.sin(degrees * RAD);
  return sum([n, 1], [g, (1 - c) / (1 + c)], [h, Math.SQRT2 * s / (1 + c)]);
}
const ROOT = PITCH - .085, TIP = PITCH + .075, GAP = .03;
/** Half of a gear's outline on one side, from the edge of the cube to the middle of the side. */
const TOOTHED: Polar[] = [[ROOT * Math.cos(8 * RAD), 90], [ROOT, 82], [TIP, 69], [TIP, 51], [ROOT, 38], [ROOT, 22], [TIP, 9]];

function gearOn(n: Vec, g: Vec): Vec[] {
  const h = cross(g, n), half = TOOTHED.map((p) => beside(n, g, h, p)), other = TOOTHED.map((p) => beside(n, g, sum([h, -1 / HALF]), p));
  return facing([sum([n, 1], [g, 1]), ...half, ...other.reverse()], n);
}
/** A corner reaches between the teeth of the gears beside it. */
const REACH: Polar[] = [[(ROOT + GAP) * Math.cos(5 * RAD), 90], [ROOT + GAP, 85], [TIP + GAP, 72], [TIP + GAP, 48]];
function cornerOn(n: Vec, g: Vec, h: Vec): Vec[] {
  const along = (a: Vec, b: Vec) => [...REACH.map((p) => beside(n, a, b, p)), sum([n, 1], [a, .47], [b, .285])];
  return facing([sum([n, 1], [g, 1], [h, 1]), ...along(g, h), sum([n, 1], [g, .4], [h, .4]), ...along(h, g).reverse()], n);
}
/** The black teeth around a centre, a little below the surface. */
function hubOn(n: Vec, u: Vec, v: Vec): Vec[] {
  const eighth = [[0, .42], [.07, .46], [.1, .6], [.15, .6], [.22, .42]] as const;
  const quarter = [...eighth, [.32, .32] as const, ...eighth.slice(1).reverse().map(([a, b]) => [b, a] as const)];
  const ways = [[u, v], [v, sum([u, -1 / HALF])], [sum([u, -1 / HALF]), sum([v, -1 / HALF])], [sum([v, -1 / HALF]), u]] as const;
  return facing(ways.flatMap(([a, b]) => quarter.map(([x, y]) => sum([n, .93], [b, x * .93], [a, y * .93]))), n);
}
const squareOn = (n: Vec, u: Vec, v: Vec): Vec[] => facing([[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([a, b]) => sum([n, 1], [u, a! * .17], [v, b! * .17])), n);

/** Anticlockwise seen from outside, from the same first point. */
function facing(points: Vec[], n: Vec): Vec[] {
  const twice = points.reduce((all, p, i) => all + dot(cross(p, points[(i + 1) % points.length]!), n), 0);
  return twice > 0 ? points : [points[0]!, ...points.slice(1).reverse()];
}
const same = (a: Vec, b: Vec) => a.every((n, i) => Math.abs(n - b[i]!) < 1e-9);
function walls(outlines: Vec[][]): Vec[][] {
  const edges = outlines.flatMap((o) => o.map((p, i) => [p, o[(i + 1) % o.length]!] as const));
  return edges.filter(([p, q]) => !edges.some(([r, s]) => same(p, s) && same(q, r))).map(([p, q]) => [q, p, [0, 0, 0]]);
}

/** A side of a block at home. `sticker`: it can be taken hold of. */
interface Shape { outline: Vec[]; shows: number; sticker: boolean; middle?: Vec }
function shapeOf(slot: string): Shape[] {
  const ways = [...slot].map((f) => WAYS[f]!), bare = (outlines: Vec[][]) => walls(outlines).map((outline): Shape => ({ outline, shows: PLASTIC, sticker: false }));
  if (ways.length === 1) {
    const n = ways[0]!, u: Vec = [n[1], n[2], n[0]], v = cross(n, u), hub = hubOn(n, u, v), square = squareOn(n, u, v);
    return [{ outline: hub, shows: PLASTIC, sticker: true, middle: sum([n, .93]) }, { outline: square, shows: COLORS_BY_WAY[slot]!, sticker: true }, ...bare([hub]), ...bare([square])];
  }
  const outlines = ways.map((n, i) => (ways.length === 2 ? gearOn(n, ways[1 - i]!) : cornerOn(n, ways[(i + 1) % 3]!, ways[(i + 2) % 3]!)));
  return [...outlines.map((outline, i): Shape => ({ outline, shows: COLORS_BY_WAY[slot[i]!]!, sticker: true })), ...bare(outlines)];
}
let shapes: Record<string, Shape[]> | undefined;

/** Three directions that go along with a block: those of its place. */
function frame(slot: string, first = 0): [Vec, Vec, Vec] {
  const a = WAYS[slot[first]!]!, b = slot.length > 1 ? WAYS[slot[(first + 1) % slot.length]!]! : [a[1], a[2], a[0]] as Vec;
  return [a, b, cross(a, b)];
}

export interface GearSide extends Side { sticker: boolean; /** A point that sees the whole outline, where the first does not. */ middle?: Vec }
/** Every side of every block in a position, the walls inside too. */
export function gearSides(pattern: KPattern): GearSide[] {
  shapes ??= Object.fromEntries(Object.values(PLACES).flat().map((slot) => [slot, shapeOf(slot)]));
  return Object.entries(PLACES).flatMap(([orbit, slots]) => slots.flatMap((slot, i) => {
    const { pieces, orientation } = pattern.patternData[orbit]!, home = slots[pieces[i]!]!, o = orientation[i]!;
    const gear = orbit === 'EDGES', from = frame(home), to = frame(slot, gear ? 0 : o);
    const spin = about(slot, o * 2 * Math.PI / TEETH);
    const here = (p: Vec): Vec => {
      const q = [0, 1, 2].map((k) => from.reduce((n, f, j) => n + dot(p, f) * to[j]![k]!, 0)) as unknown as Vec;
      return gear ? turned(q, spin) : q;
    };
    const turns = TURNS.filter((turn) => carried(turn, slot));
    return shapes![home]!.map(({ outline, shows, sticker, middle }, k): GearSide =>
      ({ ...side(outline.map(here), home, k, shows, [...turns, ...Object.keys(WHOLE)]), sticker, middle: middle && here(middle) }));
  }));
}
/** Where a block is, by its name. */
function placesNow(pattern: KPattern): Map<string, string> {
  return new Map(Object.entries(PLACES).flatMap(([orbit, slots]) => slots.map((slot, i) => [slots[pattern.patternData[orbit]!.pieces[i]!]!, slot] as const)));
}

/** The blocks by how they go along with a turn: each group with its motions, of which the last comes first. */
export function gearParts(pattern: KPattern, turn: string): { sides: GearSide[]; motions: Motion[] }[] {
  const at = placesNow(pattern), parts = new Map<string, { sides: GearSide[]; motions: Motion[] }>();
  const known = TURNS.includes(turn) || !!WHOLE[turn];
  for (const s of gearSides(pattern)) {
    const slot = at.get(s.piece)!, motion = known ? carried(turn, slot) : undefined, gear = known && rolls(turn, slot);
    const key = !motion ? '' : gear ? slot : String(motion.angle);
    let part = parts.get(key);
    if (!part) parts.set(key, part = { sides: [], motions: [...(motion ? [motion] : []), ...(gear ? [about(slot, -SPIN)] : [])] });
    part.sides.push(s);
  }
  return [...parts.values()];
}

/** The puzzle in a position, as something to take hold of. */
export function gearSolid(pattern: KPattern): Solid {
  const grips = TURNS.map((turn): Grip =>
    ({ step: turn, back: `${turn}'`, axis: WAYS[turn]!, angle: -Math.PI, size: 1, moves: (f: Facet) => (f as Side).turns.includes(turn) }));
  return { facets: gearSides(pattern).filter((s) => s.sticker), grips };
}

// ---- solving: there are so few positions that all can be looked at

/** For each place of all kinds in one row: where its content comes from, what that adds to the orientation, and how many orientations there are. */
interface Row { from: number[]; add: number[]; of: number[] }
function rowsOf({ definition: d }: KPuzzle): (turn: string) => Row {
  return (turn) => {
    const row: Row = { from: [], add: [], of: [] };
    for (const { orbitName, numOrientations } of d.orbits) {
      const start = row.from.length, { permutation, orientationDelta } = d.moves[turn]![orbitName]!;
      permutation.forEach((p, i) => { row.from.push(start + p); row.add.push(orientationDelta[i]!); row.of.push(numOrientations); });
    }
    return row;
  };
}
/** What is at each place: the piece, times 6, plus its orientation. */
const read = (pattern: KPattern): number[] => pattern.kpuzzle.definition.orbits.flatMap(({ orbitName }) => {
  const { pieces, orientation } = pattern.patternData[orbitName]!;
  return pieces.map((p, i) => p * 6 + orientation[i]!);
});
const apply = (at: number[], { from, add, of }: Row): number[] => from.map((f, i) => { const was = at[f]!, o = was % 6; return was - o + (o + add[i]!) % of[i]!; });
function reversed({ from, add, of }: Row): Row {
  const out: Row = { from: [], add: [], of };
  from.forEach((f, i) => { out.from[f] = i; out.add[f] = (of[i]! - add[i]!) % of[i]!; });
  return out;
}

/** Goes through the positions from this one, nearest first, until `done`. Ways of holding the cube count as one. Gives the steps to the last, and how many were seen. */
export function explore(pattern: KPattern, done: (key: string) => boolean): { steps: string[]; seen: number; found: boolean } {
  const row = rowsOf(pattern.kpuzzle), rowX = row('x'), rowY = row('y');
  const moves = TURNS.flatMap((turn) => [[turn, row(turn)] as const, [`${turn}'`, reversed(row(turn))] as const]);
  const keyOf = holdKey(read(pattern.kpuzzle.defaultPattern()), rowX, rowY);
  const start = read(pattern), list = [{ at: start, back: -1, step: '' }], known = new Set([keyOf(start)]);
  const way = (i: number) => { const out: string[] = []; for (let n = list[i]!; n.back >= 0; n = list[n.back]!) out.push(n.step); return out.reverse(); };
  if (done(keyOf(start))) return { steps: [], seen: 1, found: true };
  for (let i = 0; i < list.length; i++) {
    for (const [step, change] of moves) {
      const at = apply(list[i]!.at, change), key = keyOf(at);
      if (known.has(key)) continue;
      known.add(key);
      list.push({ at, back: i, step });
      if (done(key)) return { steps: way(list.length - 1), seen: list.length, found: true };
    }
  }
  return { steps: way(list.length - 1), seen: list.length, found: false };
}
/** Names a position, held so that the first corner is at home. */
function holdKey(solved: number[], x: Row, y: Row): (at: number[]) => string {
  const ways: number[][] = [solved], rows: Row[] = [{ from: solved.map((_, i) => i), add: solved.map(() => 0), of: x.of }];
  const after = (a: Row, b: Row): Row => ({ from: b.from.map((f) => a.from[f]!), add: b.from.map((f, i) => (a.add[f]! + b.add[i]!) % a.of[i]!), of: a.of });
  for (let i = 0; i < ways.length; i++) for (const r of [x, y]) {
    const way = apply(ways[i]!, r);
    if (!ways.some((w) => w.every((n, k) => n === way[k]))) { ways.push(way); rows.push(after(rows[i]!, r)); }
  }
  // The way to hold it that brings the first corner home, by its place and orientation.
  const home = new Map(rows.map((r) => [`${r.from[0]} ${(3 - r.add[0]!) % 3}`, r]));
  return (at) => {
    const place = at.findIndex((n) => n < 6);
    return String.fromCharCode(...apply(at, home.get(`${place} ${at[place]!}`)!));
  };
}
export function searchGear(pattern: KPattern): string[] {
  const solved = pattern.kpuzzle.defaultPattern();
  const { definition: d } = pattern.kpuzzle, goal = String.fromCharCode(...d.orbits.flatMap(({ orbitName }) => solved.patternData[orbitName]!.pieces.map((p) => p * 6)));
  const { steps, found } = explore(pattern, (key) => key === goal);
  if (!found) throw new Error('no way back');
  return steps;
}

/** The entry for the library's table, with a form drawn by ui/box-view.ts. */
export function gearCube() {
  let made: Promise<KPuzzle> | undefined;
  const kpuzzle = () => made ??= import('cubing/kpuzzle').then(({ KPuzzle }) => new KPuzzle(definition()));
  return {
    id: 'gear_cube',
    fullName: 'Gear Cube',
    kpuzzle,
    pg: async () => emptyGeometry((await kpuzzle()).definition),
    svg: async (): Promise<string> => { throw new Error('a Gear Cube has no flat drawing'); },
    stickeringMask: async () => plainMask((await kpuzzle()).definition),
  };
}

/** For marking pieces (sim/marks.ts): a side is named by its piece's home slot, so its piece is found where it is now. */
export const gearKind = pieceKind((f, pattern) => {
  const orbit = Object.keys(PLACES).find((o) => PLACES[o]!.includes(f.orbit));
  if (!orbit) return undefined;
  const ord = pattern.patternData[orbit]!.pieces.indexOf(PLACES[orbit]!.indexOf(f.orbit));
  return ord < 0 ? undefined : { orbit, ord, ori: f.ord };
});
