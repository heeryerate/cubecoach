import type { KPattern, KPuzzle, KPuzzleDefinition } from 'cubing/kpuzzle';
import type { Motion } from './blocks';
import { arrange, COLORS_BY_WAY, emptyGeometry, look, RADIUS } from './box';
import type { Facet, Grip, Solid, Vec } from './drag';
import { placeKind, type Kind } from './marks';

// Crazy cubes: a 3x3 and a 4x4 with a circle cut on every face. As jaapsch.net/puzzles/crazy444.htm puts it, each piece inside a circle behaves as if
// it lay one layer deeper. So a turn of a side leaves its own circle in place, the circle parts at its edges follow the centres (3x3) or are carried by an
// inner slice (4x4), and those at its corners follow the edges behind them. Every place is a part of a face's cell, inside or outside the circle, and turns
// move it like the block it stands for.
//
// Both turn freely, as plain cubes do: sides, and middle slices (M, E, S on the 3x3; first a bundled corner limited the 3x3, which the user had dropped).

/** The circles' radii in blocks, read from the user's photos: on the 3x3 the centre lies inside and the circle cuts edges and corners; on the 4x4 the four centres
 *  lie inside and it cuts edges and corners. */
export const CIRCLE: Record<3 | 4, number> = { 3: 1.3, 4: 1.65 };
const STEPS = 96; // the circle as a polygon
const GAP = .055; // between the colour and the edge of a part, in blocks
const LIFT = 1.002;

const FACES = [
  { name: 'U', axis: 1, sign: 1 }, { name: 'D', axis: 1, sign: -1 }, { name: 'L', axis: 0, sign: -1 },
  { name: 'R', axis: 0, sign: 1 }, { name: 'F', axis: 2, sign: 1 }, { name: 'B', axis: 2, sign: -1 },
] as const;
type Face = (typeof FACES)[number];
type P2 = readonly [number, number];

/** A part of a cell on a face. `cell` is the block it stands for, in doubled coordinates (centres at odd or even numbers, as box.ts counts them). */
export interface Place { face: Face; home: number; inside: boolean; at: P2; cell: Vec; orbit?: string; ord: number }
export interface Crazy {
  n: 3 | 4;
  places: Place[];
  definition: KPuzzleDefinition;
  orbits: Map<string, number[]>;
  /** For each turn by name: its motion, and whether it moves a place. */
  turns: Map<string, { motion: Motion; moves: (p: Place) => boolean }>;
}

const unit3 = (a: number, s: number): Vec => [0, 1, 2].map((i) => (i === a ? s : 0)) as unknown as Vec;
/** The two ways across a face, right and up, so that right × up points out. */
function across(face: Face): [number, number] {
  const u = (face.axis + 1) % 3, v = (face.axis + 2) % 3;
  return face.sign > 0 ? [u, v] : [v, u];
}
/** A quarter turn clockwise seen from the side `face` (sign along axis). */
function quarter(p: Vec, axis: number, sign: number): Vec {
  const u = (axis + 1) % 3, v = (axis + 2) % 3, out = [...p];
  // Anticlockwise about +axis takes u to v; clockwise seen from +axis is the reverse.
  if (sign > 0) { out[u] = p[v]!; out[v] = -p[u]!; } else { out[u] = -p[v]!; out[v] = p[u]!; }
  return out as unknown as Vec;
}
const key = (cell: Vec, face: string) => `${cell.join()} ${face}`;
const faceOf = (normal: Vec) => FACES.find((f) => normal[f.axis] === f.sign)!;

export function crazyModel(n: 3 | 4): Crazy {
  const r = CIRCLE[n], places: Place[] = [];
  for (const face of FACES) {
    const [right, up] = across(face);
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const at: P2 = [i - (n - 1) / 2, j - (n - 1) / 2];
      for (const inside of [false, true]) {
        if (inside ? !insideRegion(at, r).length : !outsideRegion(at, r, 0).length) continue;
        const cell = [0, 0, 0];
        cell[face.axis] = face.sign * (inside ? n - 3 : n - 1);
        cell[right] = 2 * at[0];
        cell[up] = 2 * at[1];
        places.push({ face, home: COLORS_BY_WAY[face.name]!, inside, at, cell: cell as unknown as Vec, ord: 0 });
      }
    }
  }
  const index = new Map(places.map((p, i) => [key(p.cell, p.face.name), i]));
  const turns = new Map<string, { motion: Motion; moves: (p: Place) => boolean }>(), list: { name: string; from: number[] }[] = [];
  const add = (name: string, face: Face, moves: (p: Place) => boolean) => {
    const from = places.map((_, i) => i);
    places.forEach((p, i) => {
      if (!moves(p)) return;
      const to = index.get(key(quarter(p.cell, face.axis, face.sign), faceOf(quarter(unit3(p.face.axis, p.face.sign), face.axis, face.sign)).name));
      if (to === undefined) throw new Error(`${name} takes a part where there is none`);
      from[to] = i;
    });
    turns.set(name, { motion: { axis: unit3(face.axis, face.sign), angle: Math.PI / 2 }, moves });
    list.push({ name, from });
  };
  const inLayer = (face: Face, depth: number) => (p: Place) => p.cell[face.axis] === face.sign * (n + 1 - 2 * depth);
  for (const face of FACES) {
    add(face.name, face, inLayer(face, 1));
    if (n === 4) add(`2${face.name}`, face, inLayer(face, 2));
  }
  // The 3x3's middle slices, the way cubers turn them: M as L, E as D, S as F.
  if (n === 3) for (const [name, f] of [['M', 'L'], ['E', 'D'], ['S', 'F']] as const) { const face = FACES.find((g) => g.name === f)!; add(name, face, inLayer(face, 2)); }
  for (const [name, f] of [['x', 'R'], ['y', 'U'], ['z', 'F']] as const) add(name, FACES.find((g) => g.name === f)!, () => true);
  const { definition, orbits } = arrange(`crazy_${n}`, places, list);
  const model: Crazy = { n, places, definition, orbits, turns };
  return model;
}

const models = new Map<number, Crazy>();
export const crazyOf = (n: 3 | 4): Crazy => { let m = models.get(n); if (!m) models.set(n, m = crazyModel(n)); return m; };
const modelOf = (pattern: KPattern): Crazy => crazyOf(pattern.kpuzzle.definition.name === 'crazy_3' ? 3 : 4);

/** The turns of layers, by name, without amounts. */
const layerTurns = (model: Crazy): string[] => [...model.turns.keys()].filter((t) => !['x', 'y', 'z'].includes(t));

// ---- the form

const cross2 = (a: P2, b: P2) => a[0] * b[1] - a[1] * b[0];
/** The part of a convex polygon where `a·p >= at`. */
function clip(poly: P2[], a: P2, at: number): P2[] {
  const out: P2[] = [];
  poly.forEach((p, i) => {
    const q = poly[(i + 1) % poly.length]!, dp = a[0] * p[0] + a[1] * p[1] - at, dq = a[0] * q[0] + a[1] * q[1] - at;
    if (dp >= 0) out.push(p);
    if (dp * dq < 0) { const t = dp / (dp - dq); out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]); }
  });
  return out;
}
const area = (poly: P2[]) => poly.reduce((s, p, i) => s + cross2(p, poly[(i + 1) % poly.length]!), 0) / 2;
const square = ([x, y]: P2, inset: number): P2[] => { const h = .5 - inset; return [[x - h, y - h], [x + h, y - h], [x + h, y + h], [x - h, y + h]]; };
const way = (k: number): P2 => [Math.cos(2 * Math.PI * k / STEPS), Math.sin(2 * Math.PI * k / STEPS)];
const CHORD = Math.cos(Math.PI / STEPS); // from the middle to a side of the polygon, for a radius of 1

/** The cell inside the circle: one convex polygon, or none. */
function insideRegion(at: P2, r: number, gap = 0): P2[][] {
  let poly = square(at, gap);
  for (let k = 0; k < STEPS && poly.length; k++) {
    const m = way(k + .5);
    poly = clip(poly, [-m[0], -m[1]], -(r - gap) * CHORD);
  }
  return poly.length > 2 && area(poly) > 1e-6 ? [poly] : [];
}
/** The cell outside the circle, in thin convex wedges from the middle of the face. */
function outsideRegion(at: P2, r: number, gap = 0): P2[][] {
  return outsideWedges(at, r, gap).filter((w) => w.length);
}
/** The same, one entry per ray, empty where the cell has nothing between it and the next. */
function outsideWedges(at: P2, r: number, gap = 0): P2[][] {
  const out: P2[][] = [];
  for (let k = 0; k < STEPS; k++) {
    const a = way(k), b = way(k + 1), m = way(k + .5);
    let poly = square(at, gap);
    poly = clip(poly, [-a[1], a[0]], 0); // anticlockwise of the ray at k
    poly = clip(poly, [b[1], -b[0]], 0); // clockwise of the ray at k + 1
    poly = clip(poly, m, (r + gap) * CHORD);
    out.push(poly.length > 2 && area(poly) > 1e-6 ? poly : []);
  }
  return out;
}
/** The outline of a part, for finding it under the pointer: the wedges joined along the cell's edges and the circle. */
function outlineOf(at: P2, r: number, inside: boolean): P2[] {
  if (inside) return insideRegion(at, r)[0]!;
  const [x, y] = at, h = .5, corners: P2[] = [[x - h, y - h], [x + h, y - h], [x + h, y + h], [x - h, y + h]], out: P2[] = [];
  const outside = (p: P2) => Math.hypot(...p) >= r;
  const start = corners.findIndex(outside), angle = (p: P2) => Math.atan2(p[1], p[0]);
  let entered: P2 | undefined;
  for (let s = 0; s < 4; s++) {
    const p = corners[(start + s) % 4]!, q = corners[(start + s + 1) % 4]!, d: P2 = [q[0] - p[0], q[1] - p[1]];
    if (outside(p) && !entered) out.push(p);
    // Where the edge meets the circle: |p + t d| = r.
    const A = d[0] ** 2 + d[1] ** 2, B = 2 * (p[0] * d[0] + p[1] * d[1]), C = p[0] ** 2 + p[1] ** 2 - r * r, D = B * B - 4 * A * C;
    if (D <= 0) continue;
    for (const t of [(-B - Math.sqrt(D)) / (2 * A), (-B + Math.sqrt(D)) / (2 * A)]) {
      if (t <= 0 || t >= 1) continue;
      const hit: P2 = [p[0] + d[0] * t, p[1] + d[1] * t];
      if (!entered) { out.push(hit); entered = hit; continue; }
      // Back out: along the circle, clockwise round the middle, as the part lies outside it.
      let from = angle(entered), to = angle(hit);
      while (to > from) to -= 2 * Math.PI;
      for (let k = 1; k < 24; k++) { const a = from + (to - from) * k / 24; out.push([r * Math.cos(a), r * Math.sin(a)]); }
      out.push(hit);
      entered = undefined;
    }
  }
  return out;
}

/** A part as drawn: black pieces, with the colour on them inset; its outline; and whether a turn moves it. */
export interface CrazySide extends Facet { pieces: { outline: Vec[]; sticker: Vec[] }[]; shows: number; turning: boolean; turns: string[] }

function toSpace(n: number, face: Face, lift = 1) {
  const w = 2 * RADIUS / (n * Math.sqrt(3)), [right, up] = across(face);
  return (p: P2): Vec => {
    const out = [0, 0, 0];
    out[face.axis] = face.sign * n / 2 * w * lift;
    out[right] = p[0] * w;
    out[up] = p[1] * w;
    return out as unknown as Vec;
  };
}
const forms = new Map<string, { pieces: { outline: Vec[]; sticker: Vec[] }[]; outline: Vec[]; centre: Vec }>();
function formOf(n: 3 | 4, p: Place) {
  const k = `${n} ${p.face.name} ${p.at.join()} ${p.inside}`;
  let f = forms.get(k);
  if (!f) {
    const r = CIRCLE[n], flat = toSpace(n, p.face), lifted = toSpace(n, p.face, LIFT);
    // Both lists of wedges come from the same rays: pair them by the ray they start from (by their middles, a wedge cut by the cell's edge found
    // no colour, and showed as a black sliver where the edge meets the circle).
    const black = p.inside ? insideRegion(p.at, r) : outsideWedges(p.at, r), colour = p.inside ? insideRegion(p.at, r, GAP) : outsideWedges(p.at, r, GAP);
    const pieces = black.flatMap((b, k) => (b.length ? [{ outline: b.map(flat), sticker: (p.inside ? colour[0] ?? [] : colour[k]!).map(lifted) }] : []));
    const outline = outlineOf(p.at, r, p.inside).map(flat);
    const centre = outline.reduce<Vec>((s, q) => [s[0] + q[0] / outline.length, s[1] + q[1] / outline.length, s[2] + q[2] / outline.length], [0, 0, 0]);
    forms.set(k, f = { pieces, outline, centre });
  }
  return f;
}
/** Every part in a position, and which of them a turn under way moves. */
export function crazySides(pattern: KPattern, turn = ''): CrazySide[] {
  const model = modelOf(pattern), shown = look(model, pattern), moving = model.turns.get(turn)?.moves;
  const names = layerTurns(model);
  return model.places.map((p, i) => {
    const { pieces, outline, centre } = formOf(model.n, p);
    return { orbit: p.orbit ?? '', ord: p.ord, ori: 0, place: i, outline, centre, normal: unit3(p.face.axis, p.face.sign), pieces, shows: shown[i]!,
      turning: !!moving?.(p), turns: names.filter((t) => model.turns.get(t)!.moves(p)) };
  });
}

/** Black squares across the puzzle where a turning layer leaves the rest, facing both ways, so that the inside does not show. */
export function cutsFor(pattern: KPattern, turn: string): { moving: Vec[][]; staying: Vec[][] } {
  const model = modelOf(pattern), n = model.n, w = 2 * RADIUS / (n * Math.sqrt(3)), base = turn.replace(/['2]+$/, '');
  const SLICES: Record<string, string> = { M: 'L', E: 'D', S: 'F' }, slice = SLICES[base];
  const face = FACES.find((f) => f.name === (slice ?? base.replace(/^2/, '')));
  if (!face || ['x', 'y', 'z'].includes(base)) return { moving: [], staying: [] };
  // Where the turning layers meet the rest: one plane for a side, two for a slice (both sides of the middle, or of the 4x4's inner layer).
  const depth = slice || turn.startsWith('2') ? 2 : 1, planes = [n / 2 - depth, ...(depth === 2 ? [n / 2 - 1] : [])].map((d) => face.sign * d * w);
  const [right, up] = across(face), h = n / 2 * w;
  const squareAt = (at: number, flip: boolean): Vec[] => {
    const corners: [number, number][] = [[-h, -h], [h, -h], [h, h], [-h, h]];
    const out = corners.map(([a, b]) => { const p = [0, 0, 0]; p[face.axis] = at; p[right] = a; p[up] = b; return p as unknown as Vec; });
    return flip ? out.reverse() : out;
  };
  const both = planes.flatMap((at) => [squareAt(at, false), squareAt(at, true)]);
  return { moving: both, staying: both };
}

/** The puzzle in a position, as something to take hold of. */
export function crazySolid(pattern: KPattern): Solid {
  const model = modelOf(pattern), sides = crazySides(pattern);
  return {
    facets: sides,
    grips: layerTurns(model).map((step): Grip => {
      const { motion, moves } = model.turns.get(step)!, size = model.places.filter(moves).length;
      return { step, back: `${step}'`, axis: motion.axis, angle: -motion.angle, size, moves: (f) => (f as CrazySide).turns.includes(step) };
    }),
  };
}

export const motionOf = (turn: string, pattern: KPattern): Motion | undefined => modelOf(pattern).turns.get(turn)?.motion;

/** The library's entry, with a form drawn by ui/box-view.ts. */
export function crazyCube(n: 3 | 4) {
  let made: Promise<KPuzzle> | undefined;
  return {
    id: `crazy_${n}x${n}`,
    fullName: `Crazy ${n}x${n}`,
    kpuzzle: () => made ??= import('cubing/kpuzzle').then(({ KPuzzle }) => new KPuzzle(crazyOf(n).definition)),
    pg: () => emptyGeometry(crazyOf(n).definition),
    svg: async (): Promise<string> => { throw new Error('a Crazy cube has no flat drawing'); },
  };
}

/** For marking pieces (sim/marks.ts): the parts that stand for the same block always move together, so they are one piece. */
export const crazyKind = (n: 3 | 4): Kind => { const { places } = crazyOf(n); return placeKind(places, (i) => places[i]!.cell.join()); };
