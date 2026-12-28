import type { KPattern, KPuzzle, KTransformationData } from 'cubing/kpuzzle';
import type { PuzzleLoader } from 'cubing/puzzles';
import type { Motion } from './blocks';
import { emptyGeometry, RADIUS } from './box';
import type { Facet, Grip, Solid, Vec } from './drag';
import { side, type Side } from './square1';

// Egg Skewb (Meffert's Challenge): a Skewb inside an egg, all one colour. Pieces, turns and positions are the library's Skewb's; only the form is made
// here. Every piece carries its own part of the egg's shell, cut by the Skewb's four planes through the middle. A turn about a corner is not a turn of
// the egg, so after one the shell no longer fits together as an egg: the puzzle is solved by its shape.
//
// The whole surface is the shell of each piece seen from the middle: in a direction u inside a slot's region, the piece there reaches as far as the egg
// does in the direction it had at home.

/** The egg: upright, small end up, broad end down (the user's wish, 2026-12-24: an ellipsoid looked too even). With the height y from -1 to 1, the girth's
 *  radius is width · sqrt(1 - y²) · (1 - taper · y). Chosen by eye, close to a hen's egg: no measurements of the puzzle were found. */
export const EGG = { width: .75, taper: .22 };
const girth = (y: number) => (Math.abs(y) >= 1 ? 0 : EGG.width * Math.sqrt(1 - y * y) * (1 - EGG.taper * y));
/** How far the egg of height 2 reaches along the unit vector u: it is convex, so the inside along u is one stretch from the middle. */
function along(u: Vec): number {
  const across = Math.hypot(u[0], u[2]);
  let lo = 0, hi = 1.5;
  for (let i = 0; i < 44; i++) {
    const t = (lo + hi) / 2;
    if (t * across <= girth(t * u[1])) lo = t; else hi = t;
  }
  return lo;
}
/** Scaled so that its farthest point, which can come to any place, is as far out as a corner of the library's cubes. */
const SCALE = RADIUS / Math.max(...Array.from({ length: 721 }, (_, i) => { const a = Math.PI * i / 720; return along([Math.sin(a), Math.cos(a), 0]); }));
/** How far the egg reaches in the direction u, a unit vector. */
export const eggRadius = (u: Vec): number => SCALE * along(u);

const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const plus = (a: Vec, b: Vec): Vec => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const minus = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const scale = (a: Vec, s: number): Vec => [a[0] * s, a[1] * s, a[2] * s];
const unit = (a: Vec): Vec => scale(a, 1 / Math.hypot(...a));
const lerp = (a: Vec, b: Vec, t: number): Vec => plus(a, scale(minus(b, a), t));

/** A rotation, by rows. */
export type Turn = readonly [Vec, Vec, Vec];
const ID: Turn = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
export const apply = (m: Turn, p: Vec): Vec => [dot(m[0], p), dot(m[1], p), dot(m[2], p)];
const times = (a: Turn, b: Turn): Turn => a.map((row) => [0, 1, 2].map((j) => row[0] * b[0][j]! + row[1] * b[1][j]! + row[2] * b[2][j]!)) as unknown as Turn;
/** Anticlockwise seen from the end of the unit axis k. */
export function rotation(k: Vec, angle: number): Turn {
  const c = Math.cos(angle), s = Math.sin(angle);
  return [0, 1, 2].map((i) => [0, 1, 2].map((j) => (i === j ? c : 0) + (1 - c) * k[i]! * k[j]! + s * [[0, -k[2], k[1]], [k[2], 0, -k[0]], [-k[1], k[0], 0]][i]![j]!)) as unknown as Turn;
}

/** The four cuts, by the ways they face: one for each pair of opposite corners. */
const CUTS: Vec[] = ([[1, 1, 1], [-1, 1, 1], [1, -1, 1], [1, 1, -1]] as Vec[]).map(unit);
/** On which side of each cut a direction lies. */
const signs = (u: Vec) => CUTS.map((c) => Math.sign(dot(c, u)));

/** The turns that can be dragged, as the library names them. */
export const TURNS = ['U', 'L', 'R', 'B', 'F', 'D', 'UL', 'UR'];
const FINE = 7; // the triangles of the shell along each edge of a region
const GAP = .014; // half the width of the groove between pieces, as the sine of its angle seen from the middle
const LIFT = 1.003; // the shell over the black beneath it

/** A slot: where it points, the region of the shell over it, and the turns that move it. */
interface Slot { orbit: string; ord: number; way: Vec; sides: number[]; corners: Vec[]; turns: string[] }
interface Form {
  slots: Slot[];
  /** For each piece, its rotation from home in each slot and orientation. */
  turned: Map<string, Map<string, Turn>>;
  motions: Map<string, Motion & { turn: Turn }>;
}
const forms = new WeakMap<KPuzzle, Form>();

/** The corners of the region on the sphere around `way`, in order around it. */
function regionOf(way: Vec): { sides: number[]; corners: Vec[] } {
  const sides = signs(way), corners: Vec[] = [];
  for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) for (const s of [1, -1]) {
    const v = scale(unit(cross(CUTS[i]!, CUTS[j]!)), s);
    if (CUTS.every((c, k) => sides[k]! * dot(c, v) > -1e-9) && !corners.some((o) => Math.hypot(...minus(o, v)) < 1e-9)) corners.push(v);
  }
  const x = unit(minus(corners[0]!, scale(way, dot(corners[0]!, way)))), y = cross(way, x);
  return { sides, corners: corners.sort((a, b) => Math.atan2(dot(a, y), dot(a, x)) - Math.atan2(dot(b, y), dot(b, x))) };
}

export function formOf(kpuzzle: KPuzzle, stickers: readonly { orbit: string; ord: number; coords: number[]; isDup?: boolean }[]): Form {
  const sum = new Map<string, Vec>();
  for (const { orbit, ord, coords } of stickers) {
    const key = `${orbit} ${ord}`;
    for (let i = 0; i < coords.length; i += 3) sum.set(key, plus(sum.get(key) ?? [0, 0, 0], [coords[i]!, coords[i + 1]!, coords[i + 2]!]));
  }
  const changes = TURNS.map((turn) => [turn, kpuzzle.moveToTransformation(turn).transformationData] as const);
  const moved = (orbit: string, j: number, c: (typeof changes)[number][1]) => c[orbit]!.permutation.some((from, i) => from === j && (i !== j || c[orbit]!.orientationDelta[i] !== 0));
  const slots = kpuzzle.definition.orbits.flatMap(({ orbitName: orbit, numPieces }) => Array.from({ length: numPieces }, (_, ord): Slot => {
    const way = unit(sum.get(`${orbit} ${ord}`)!);
    return { orbit, ord, way, ...regionOf(way), turns: changes.filter(([, c]) => moved(orbit, ord, c)).map(([t]) => t) };
  }));
  const wayOf = (orbit: string, ord: number) => slots.find((s) => s.orbit === orbit && s.ord === ord)!.way;

  // Each turn: about the corner that stays in its place but twists, a third of a turn whichever way brings every corner to where the library says.
  const motions = new Map<string, Motion & { turn: Turn }>();
  for (const [name, c] of changes) {
    const { permutation, orientationDelta } = c['CORNERS']!;
    const axis = wayOf('CORNERS', permutation.findIndex((from, i) => from === i && orientationDelta[i] !== 0));
    const angle = [2, -2].map((n) => n * Math.PI / 3).find((a) => permutation.every((from, i) => from === i ||
      Math.hypot(...minus(apply(rotation(axis, a), wayOf('CORNERS', from)), wayOf('CORNERS', i))) < 1e-6));
    if (angle === undefined) throw new Error(`${name} is no third of a turn about a corner`);
    motions.set(name, { axis, angle: -angle, turn: rotation(axis, angle) });
  }

  const turned = pieceTurns(kpuzzle, changes, (name) => motions.get(name)!.turn);
  return { slots, turned, motions };
}

/** How each piece is turned in each slot and orientation it can reach: followed from home through every turn, by `turnOf` each turn's rotation.
 *  Also for the Mastermorphix (sim/morphix.ts). */
export function pieceTurns(kpuzzle: KPuzzle, changes: readonly (readonly [string, KTransformationData])[], turnOf: (name: string) => Turn): Map<string, Map<string, Turn>> {
  const turned = new Map<string, Map<string, Turn>>();
  for (const { orbitName: orbit, numOrientations } of kpuzzle.definition.orbits) {
    for (let piece = 0; piece < kpuzzle.definition.defaultPattern[orbit]!.pieces.length; piece++) {
      const seen = new Map<string, Turn>([[`${piece} 0`, ID]]), todo: [number, number, Turn][] = [[piece, 0, ID]];
      while (todo.length) {
        const [at, ori, m] = todo.pop()!;
        for (const [name, c] of changes) {
          if (!c[orbit]) continue;
          const { permutation, orientationDelta } = c[orbit]!, to = permutation.indexOf(at);
          if (to === at && orientationDelta[to] === 0) continue;
          const key = `${to} ${(ori + orientationDelta[to]!) % numOrientations}`, next = times(turnOf(name), m), known = seen.get(key);
          if (known) {
            if (known.some((row, i) => Math.hypot(...minus(row, next[i]!)) > 1e-6)) throw new Error(`the orientations of ${orbit} are not where expected`);
          } else {
            seen.set(key, next);
            todo.push([to, Number(key.split(' ')[1]), next]);
          }
        }
      }
      turned.set(`${orbit} ${piece}`, seen);
    }
  }
  return turned;
}

/** The shell of a region, in small triangles of directions, anticlockwise seen from outside. */
function triangles({ way, corners }: { way: Vec; corners: Vec[] }): Vec[][] {
  const out: Vec[][] = [];
  corners.forEach((a, i) => {
    const b = corners[(i + 1) % corners.length]!, at = (p: number, q: number) => unit(plus(way, plus(scale(minus(a, way), p / FINE), scale(minus(b, a), q / FINE))));
    for (let p = 1; p <= FINE; p++) for (let q = 0; q < p; q++) {
      out.push([at(p - 1, q), at(p, q), at(p, q + 1)]);
      if (q < p - 1) out.push([at(p - 1, q), at(p, q + 1), at(p - 1, q + 1)]);
    }
  });
  return out.map((t) => (dot(cross(minus(t[1]!, t[0]!), minus(t[2]!, t[0]!)), t[0]!) > 0 ? t : t.reverse()));
}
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
const onEgg = (u: Vec, by = 1): Vec => scale(unit(u), eggRadius(unit(u)) * by);

/** A side of a piece: the shell (`sticker` true), or a flat wall to the middle, along a cut. */
export interface EggSide extends Side { sticker: boolean; /** The shell over the black, inside the grooves. */ silver: Vec[] }

/** Every side of every piece in a position, those inside too. */
export function eggSides(pattern: KPattern): EggSide[] {
  const { slots, turned } = forms.get(pattern.kpuzzle)!;
  return slots.flatMap((slot) => {
    const { pieces, orientation } = pattern.patternData[slot.orbit]!, piece = pieces[slot.ord]!;
    const home = slots.find((s) => s.orbit === slot.orbit && s.ord === piece)!;
    const m = turned.get(`${slot.orbit} ${piece}`)!.get(`${slot.ord} ${orientation[slot.ord]}`)!;
    const name = `${slot.orbit} ${slot.ord}`, make = (outline: Vec[], ord: number, sticker: boolean, silver: Vec[] = []): EggSide =>
      ({ ...side(outline.map((p) => apply(m, p)), name, ord, 0, slot.turns), sticker, silver: silver.map((p) => apply(m, p)) });
    const shell = triangles(home).map((t, i) => {
      const inside = home.sides.reduce((poly, s, k) => clip(poly, scale(CUTS[k]!, s), GAP), t);
      return make(t.map((u) => onEgg(u)), i, true, inside.length > 2 ? inside.map((u) => onEgg(u, LIFT)) : []);
    });
    const walls = home.corners.map((a, i) => {
      const b = home.corners[(i + 1) % home.corners.length]!, arc = Array.from({ length: 2 * FINE + 1 }, (_, k) => onEgg(lerp(a, b, k / (2 * FINE))));
      const k = CUTS.findIndex((c) => Math.abs(dot(c, a)) < 1e-9 && Math.abs(dot(c, b)) < 1e-9), outward = scale(CUTS[k]!, -home.sides[k]!);
      const wall: Vec[] = [[0, 0, 0], ...arc];
      return make(dot(cross(arc[0]!, arc[1]!), outward) > 0 ? wall : [wall[0]!, ...arc.reverse()], shell.length + i, false);
    });
    return [...shell, ...walls];
  });
}

export const motionOf = (turn: string, pattern: KPattern): Motion | undefined => {
  const found = forms.get(pattern.kpuzzle)?.motions.get(turn);
  return found && { axis: found.axis, angle: found.angle };
};

/** The puzzle in a position, as something to take hold of, by its shell. */
export const eggSolid = (pattern: KPattern): Solid => ({
  facets: eggSides(pattern).filter((s) => s.sticker),
  grips: TURNS.map((turn): Grip => {
    const { axis, angle } = forms.get(pattern.kpuzzle)!.motions.get(turn)!;
    return { step: turn, back: `${turn}'`, axis, angle: -angle, size: 1, moves: (f: Facet) => (f as Side).turns.includes(turn) };
  }),
});

/** The library's entry: the Skewb's pieces and turns, with a form drawn by ui/box-view.ts. */
export function eggSkewb(skewb: PuzzleLoader) {
  let made: Promise<KPuzzle> | undefined;
  // The Skewb's pieces and turns under a name of its own, by which sim/solve.ts counts the twist of the centres: each carries part of the shell.
  const kpuzzle = () => made ??= Promise.all([skewb.kpuzzle(), skewb.pg!(), import('cubing/kpuzzle')]).then(([k, pg, { KPuzzle }]) => {
    const egg = new KPuzzle({ ...k.definition, name: 'egg_skewb' });
    forms.set(egg, formOf(egg, pg.get3d().stickers));
    plain.set(egg, k);
    return egg;
  });
  return {
    id: 'egg_skewb',
    fullName: 'Egg Skewb',
    kpuzzle,
    pg: async () => emptyGeometry((await kpuzzle()).definition),
    svg: async (): Promise<string> => { throw new Error('an Egg Skewb has no flat drawing'); },
  };
}

const plain = new WeakMap<KPuzzle, KPuzzle>();

/**
 * Turns of the centres alone, by half turns of four of them: found by a search over the Skewb's turns (all of length 12). Together they reach all 32
 * ways the centres can be turned while everything else is home, each an even number of them by half a turn. The library's Skewb solver leaves them
 * turned, as on a Skewb it cannot be seen; on the egg it changes the shape (the user's bug report, 2026-12-24).
 */
const CENTRE_TURNS = [
  "U L U R' U B L R' L U L B'", "U L U R' L' U L B U' B' L' R'", "U L U B' U' L' B' U R L R' B'", "U L U' L' U R' U' B' R B U' R", "U L U' R' L U L R' U' B' L' B",
];
const fixes = new WeakMap<KPuzzle, Map<string, string>>();
/** For each way the centres can be turned with the rest home, the steps that turn them back. */
export function centreFixes(kpuzzle: KPuzzle): Map<string, string> {
  let table = fixes.get(kpuzzle);
  if (!table) {
    const twist = (alg: string) => kpuzzle.defaultPattern().applyAlg(alg).patternData['CENTERS']!.orientation.join();
    // Breadth first from home: what reaches a twist, done the other way, undoes it.
    const reach = new Map([[twist(''), '']]);
    for (const [, alg] of reach) for (const g of CENTRE_TURNS) { const next = `${alg} ${g}`.trim(), t = twist(next); if (!reach.has(t)) reach.set(t, next); }
    table = new Map([...reach].map(([t, alg]) => [t, invertAlg(alg)]));
    fixes.set(kpuzzle, table);
  }
  return table;
}
const invertAlg = (alg: string): string => alg.split(' ').filter(Boolean).reverse().map((m) => (m.endsWith("'") ? m.slice(0, -1) : `${m}'`)).join(' ');

/** Solves the egg: the library's Skewb solver for the pieces, then the centres turned back. */
export async function solveEgg(pattern: KPattern, solveSkewb: (p: KPattern) => Promise<{ toString(): string }>): Promise<string> {
  const { KPattern } = await import('cubing/kpuzzle');
  const skewb = plain.get(pattern.kpuzzle) ?? pattern.kpuzzle;
  const pieces = (await solveSkewb(new KPattern(skewb, pattern.patternData))).toString();
  const twist = pattern.applyAlg(pieces).patternData['CENTERS']!.orientation.join(), fix = centreFixes(pattern.kpuzzle).get(twist);
  if (fix === undefined) throw new Error(`no fix for the centres' twist ${twist}`);
  return `${pieces} ${fix}`.trim();
}

/** The library's piece of a facet of the shell, for marking pieces (sim/marks.ts): one place per piece, as the egg has one colour. */
export function eggSlot(facet: Facet): { orbit: string; ord: number; ori: number } | undefined {
  const [orbit, ord] = facet.orbit.split(' ');
  return orbit && ord !== undefined ? { orbit, ord: Number(ord), ori: 0 } : undefined;
}
