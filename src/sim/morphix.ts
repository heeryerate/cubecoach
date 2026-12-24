import type { KPattern, KPuzzle, KTransformationData } from 'cubing/kpuzzle';
import type { PuzzleLoader } from 'cubing/puzzles';
import type { Motion } from './blocks';
import { COLORS_BY_WAY, emptyGeometry, RADIUS } from './box';
import type { Facet, Grip, Solid, Vec } from './drag';
import { apply, pieceTurns, rotation, type Turn } from './egg';
import { side, type Side } from './square1';

// Mastermorphix (the user's wish, with photos): a 3x3 cut into a tetrahedron with bulging faces. Its pieces and turns are the Arrow Cube's, whose
// centres' twists count (sim/arrows.ts): a centre here is no square, so its twist shows in the shape. Only the form is made here.
//
// The tetrahedron has its corners at four corners of the cube, so the 3x3's centres lie at the middles of its edges, four of its corners at its corners
// and four at the middles of its faces. Each face is part of a sphere through the face's three corners: the solid is where four balls overlap, and two
// faces meet along a circle in the plane through the middle and their common edge, so seen from the middle the edges are straight. The 3x3's planes
// cut it into its pieces, each with its own part of the shell, so after a turn it is no longer a tetrahedron.

/** How far each face bulges: the middle of a face, from the middle of the puzzle, as a part of the distance to a corner (a flat face is a third). */
const BULGE = .5;
const FINE = 16; // the triangles along each edge of a face
const GAP = .012; // half the width of the grooves between pieces
const LIFT = 1.003; // the colour over the black beneath it
const WALL = 96; // points around a cut through the solid

const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const plus = (a: Vec, b: Vec): Vec => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const minus = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const scale = (a: Vec, s: number): Vec => [a[0] * s, a[1] * s, a[2] * s];
const unit = (a: Vec): Vec => scale(a, 1 / Math.hypot(...a));
const lerp = (a: Vec, b: Vec, t: number): Vec => plus(a, scale(minus(b, a), t));
const axisVec = (axis: number, sign: number): Vec => [0, 1, 2].map((i) => (i === axis ? sign : 0)) as unknown as Vec;

/** The corners, as far out as a corner of the library's cubes; the colour of the face opposite each, as on the photos. */
const CORNERS: Vec[] = ([[1, 1, 1], [1, -1, -1], [-1, 1, -1], [-1, -1, 1]] as Vec[]).map((c) => scale(unit(c), RADIUS));
const COLOURS = [COLORS_BY_WAY['D']!, COLORS_BY_WAY['F']!, COLORS_BY_WAY['R']!, COLORS_BY_WAY['B']!]; // yellow, green, red, blue
/** The 3x3's cuts, as far from the middle as on a cube with these corners. */
export const CUT = RADIUS / (3 * Math.sqrt(3));

/** Each face's ball: its middle, opposite the face, and its radius. */
const BALLS = CORNERS.map((v) => {
  const n = scale(unit(v), -1), flat = RADIUS / 3, b = BULGE * RADIUS; // the face's plane, and its middle, from the puzzle's middle
  const t = (RADIUS * RADIUS - b * b) / (2 * (b - flat)); // the ball's middle is t behind the puzzle's middle: it passes through the face's corners
  return { centre: scale(n, -t), radius: b + t };
});
/** How far from the middle the surface is in the direction u, and which face is there. */
function reach(u: Vec, from: Vec = [0, 0, 0]): { far: number; face: number } {
  let best = { far: Infinity, face: 0 };
  BALLS.forEach(({ centre, radius }, face) => {
    const d = minus(from, centre), b = dot(d, u), far = -b + Math.sqrt(b * b - (dot(d, d) - radius * radius)); // where the ray leaves the ball
    if (far < best.far) best = { far, face };
  });
  return best;
}
export const onShell = (u: Vec): Vec => scale(unit(u), reach(unit(u)).far);

/** The part of a polygon where `way · p >= at`. */
function clip(polygon: Vec[], way: Vec, at: number): Vec[] {
  const out: Vec[] = [];
  polygon.forEach((p, i) => {
    const q = polygon[(i + 1) % polygon.length]!, dp = dot(way, p) - at, dq = dot(way, q) - at;
    if (dp >= 0) out.push(p);
    if (dp * dq < 0) out.push(lerp(p, q, dp / (dp - dq)));
  });
  return out;
}
/** A cell's room along each axis, `grow` further in or out. */
function within(polygon: Vec[], cell: readonly number[], grow = 0): Vec[] {
  let out = polygon;
  cell.forEach((c, axis) => {
    if (c >= 0) out = clip(out, axisVec(axis, 1), c === 1 ? CUT + grow : -CUT + grow); // above its lower plane
    if (c <= 0) out = clip(out, axisVec(axis, -1), c === -1 ? CUT + grow : -CUT + grow); // below its upper plane
  });
  return out.length > 2 ? out : [];
}

/** A piece's part of the solid at home: its shell, each part with its face's colour, and its walls along the cuts. */
interface Part { outline: Vec[]; sticker: Vec[]; face: number; shell: boolean }
const parts = new Map<string, Part[]>();
/** The shell, in small triangles anticlockwise seen from outside, each with its face. */
let shellTriangles: { points: Vec[]; face: number }[] | undefined;
function shell(): { points: Vec[]; face: number }[] {
  if (shellTriangles) return shellTriangles;
  const out: { points: Vec[]; face: number }[] = [];
  CORNERS.forEach((_, face) => {
    const [a, b, c] = CORNERS.filter((__, k) => k !== face) as [Vec, Vec, Vec];
    const at = (i: number, j: number): Vec => { // on the flat face, then out to the ball, seen from the middle
      const flat = plus(a, plus(scale(minus(b, a), i / FINE), scale(minus(c, a), j / FINE)));
      const u = unit(flat), d = scale(BALLS[face]!.centre, -1), bb = dot(d, u);
      return scale(u, -bb + Math.sqrt(bb * bb - (dot(d, d) - BALLS[face]!.radius ** 2)));
    };
    for (let i = 0; i < FINE; i++) for (let j = 0; i + j < FINE; j++) {
      out.push({ points: [at(i, j), at(i + 1, j), at(i, j + 1)], face });
      if (i + j < FINE - 1) out.push({ points: [at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)], face });
    }
  });
  return shellTriangles = out.map(({ points, face }) => ({ face, points: dot(cross(minus(points[1]!, points[0]!), minus(points[2]!, points[0]!)), points[0]!) > 0 ? points : points.reverse() }));
}
/** The cut through the solid along a plane, around the point where the axis meets it. */
function section(axis: number, at: number): Vec[] {
  const o = axisVec(axis, at), u = axisVec((axis + 1) % 3, 1), v = axisVec((axis + 2) % 3, 1);
  return Array.from({ length: WALL }, (_, k) => {
    const w = plus(scale(u, Math.cos(2 * Math.PI * k / WALL)), scale(v, Math.sin(2 * Math.PI * k / WALL)));
    return plus(o, scale(w, reach(w, o).far));
  });
}
function partsOf(cell: readonly number[]): Part[] {
  const key = cell.join();
  let found = parts.get(key);
  if (found) return found;
  found = shell().flatMap(({ points, face }) => {
    const outline = within(points, cell);
    if (!outline.length) return [];
    const sticker = within(points, cell, GAP);
    return [{ outline, sticker: sticker.map((p) => scale(p, LIFT)), face, shell: true }];
  });
  // Walls on the planes on its inner sides, facing out of it.
  cell.forEach((c, axis) => {
    for (const sign of c === 0 ? [1, -1] : [-c]) {
      const plane = c === 0 ? sign * CUT : c * CUT, wall = within(section(axis, plane), cell.map((x, i) => (i === axis ? 0 : x)));
      if (!wall.length) continue;
      const out = axisVec(axis, c === 0 ? sign : -c), turned = dot(cross(minus(wall[1]!, wall[0]!), minus(wall[2]!, wall[0]!)), out) > 0 ? wall : [...wall].reverse();
      // In the colour of the face it lies under, seen from the middle, as on the photos: a piece is made in its faces' colours.
      CORNERS.forEach((v, face) => {
        const part = CORNERS.reduce((poly, w, g) => (g === face || poly.length < 3 ? poly : clip(poly, minus(w, v), 0)), turned);
        if (part.length > 2) found!.push({ outline: part, sticker: part, face, shell: false });
      });
    }
  });
  parts.set(key, found);
  return found;
}

/** A slot of the library's 3x3: its cell, and the turns that move it. */
interface Slot { orbit: string; ord: number; cell: number[]; turns: string[] }
interface Form { slots: Slot[]; turned: Map<string, Map<string, Turn>>; motions: Map<string, Motion & { turn: Turn }> }
const forms = new WeakMap<KPuzzle, Form>();
/** The turns that can be dragged, as the library names them. */
export const TURNS = ['U', 'D', 'L', 'R', 'F', 'B', 'M', 'E', 'S'];
const AXES: Record<string, Vec> = { U: [0, 1, 0], D: [0, -1, 0], L: [-1, 0, 0], R: [1, 0, 0], F: [0, 0, 1], B: [0, 0, -1], M: [-1, 0, 0], E: [0, -1, 0], S: [0, 0, 1] };

function formOf(kpuzzle: KPuzzle, stickers: readonly { orbit: string; ord: number; coords: number[] }[]): Form {
  const sum = new Map<string, Vec>();
  for (const { orbit, ord, coords } of stickers) {
    const key = `${orbit} ${ord}`;
    for (let i = 0; i < coords.length; i += 3) sum.set(key, plus(sum.get(key) ?? [0, 0, 0], [coords[i]!, coords[i + 1]!, coords[i + 2]!]));
  }
  const wayOf = (orbit: string, ord: number) => unit(sum.get(`${orbit} ${ord}`)!);
  const changes = TURNS.map((turn) => [turn, kpuzzle.moveToTransformation(turn).transformationData] as const);
  const moved = (orbit: string, j: number, c: KTransformationData) => c[orbit]!.permutation.some((from, i) => from === j && (i !== j || c[orbit]!.orientationDelta[i] !== 0));
  const slots = kpuzzle.definition.orbits.flatMap(({ orbitName: orbit, numPieces }) => Array.from({ length: numPieces }, (_, ord): Slot => {
    const w = wayOf(orbit, ord), most = Math.max(...w.map(Math.abs));
    return { orbit, ord, cell: w.map((x) => (Math.abs(x) > most * .5 ? Math.sign(x) : 0)), turns: changes.filter(([, c]) => moved(orbit, ord, c)).map(([t]) => t) };
  }));
  // Each turn: a quarter turn about the axis out of its side (the middle slices as L, D and F), whichever way brings every piece where the library says.
  const motions = new Map<string, Motion & { turn: Turn }>();
  for (const [name, c] of changes) {
    const axis = AXES[name]!, angle = [Math.PI / 2, -Math.PI / 2].find((a) => (['CORNERS', 'EDGES', 'CENTERS'] as const).every((orbit) =>
      c[orbit]!.permutation.every((from, i) => from === i || Math.hypot(...minus(apply(rotation(axis, a), wayOf(orbit, from)), wayOf(orbit, i))) < 1e-6)));
    if (angle === undefined) throw new Error(`${name} is no quarter turn about its axis`);
    motions.set(name, { axis, angle: -angle, turn: rotation(axis, angle) });
  }
  return { slots, turned: pieceTurns(kpuzzle, changes, (name) => motions.get(name)!.turn), motions };
}

/** A side of a piece: shell (`sticker` set) or a wall along a cut. */
/** `colour` is the library's colour number. */
export interface MorphixSide extends Side { colour: number; sticker: Vec[]; shell: boolean }

/** Every side of every piece in a position, those inside too. */
export function morphixSides(pattern: KPattern): MorphixSide[] {
  const { slots, turned } = forms.get(pattern.kpuzzle)!;
  return slots.flatMap((slot) => {
    const { pieces, orientation } = pattern.patternData[slot.orbit]!, piece = pieces[slot.ord]!;
    const home = slots.find((s) => s.orbit === slot.orbit && s.ord === piece)!, m = turned.get(`${slot.orbit} ${piece}`)!.get(`${slot.ord} ${orientation[slot.ord]}`)!;
    const name = `${slot.orbit} ${slot.ord}`;
    return partsOf(home.cell).map((p, i): MorphixSide => ({
      ...side(p.outline.map((q) => apply(m, q)), name, i, COLOURS[p.face]!, slot.turns),
      colour: COLOURS[p.face]!, sticker: p.sticker.map((q) => apply(m, q)), shell: p.shell,
    }));
  });
}

export const motionOf = (turn: string, pattern: KPattern): Motion | undefined => {
  const found = forms.get(pattern.kpuzzle)?.motions.get(turn);
  return found && { axis: found.axis, angle: found.angle };
};

/** The puzzle in a position, as something to take hold of, by its shell. */
export const morphixSolid = (pattern: KPattern): Solid => ({
  facets: morphixSides(pattern).filter((s) => s.shell),
  grips: TURNS.map((turn): Grip => {
    const { axis, angle } = forms.get(pattern.kpuzzle)!.motions.get(turn)!;
    return { step: turn, back: `${turn}'`, axis, angle: -angle, size: ['M', 'E', 'S'].includes(turn) ? 2 : 1, moves: (f: Facet) => (f as Side).turns.includes(turn) };
  }),
});

/** The library's entry: the Arrow Cube's pieces and turns, with a form drawn by ui/box-view.ts. */
export function mastermorphix(arrowCube: PuzzleLoader, cube: PuzzleLoader) {
  let made: Promise<KPuzzle> | undefined;
  const kpuzzle = () => made ??= Promise.all([arrowCube.kpuzzle(), cube.pg!()]).then(([k, pg]) => {
    forms.set(k, formOf(k, pg.get3d().stickers.filter((s) => !s.isDup)));
    return k;
  });
  return {
    id: 'mastermorphix_3',
    fullName: 'Mastermorphix',
    kpuzzle,
    pg: async () => emptyGeometry((await kpuzzle()).definition),
    svg: async (): Promise<string> => { throw new Error('a Mastermorphix has no flat drawing'); },
  };
}

/** The library's piece of a facet of the shell, for marking pieces (sim/marks.ts). */
export function morphixSlot(facet: Facet): { orbit: string; ord: number; ori: number } | undefined {
  const [orbit, ord] = facet.orbit.split(' ');
  return orbit && ord !== undefined ? { orbit, ord: Number(ord), ori: 0 } : undefined;
}
