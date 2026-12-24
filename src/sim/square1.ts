import type { KPattern, KPuzzle, KPuzzleDefinition } from 'cubing/kpuzzle';
import type { PuzzleLoader } from 'cubing/puzzles';
import { emptyGeometry, PLASTIC, plainMask, RADIUS } from './box';
import type { Facet, Grip, Solid, Vec } from './drag';
import { pieceKind } from './marks';

// Square-1. The pieces and turns are cubing.js's, which only draws it flat: its form in space is made here.
//
// The cut is an upright plane, 15 degrees off the middle: left of it in front, right of it at the back. Slots are 30 degrees wide. 0-11 are
// the top, clockwise seen from above, and 6 starts at the back end of the cut. 12-23 are the bottom, clockwise seen from below,
// and 12 starts at the front end. "/" gives the right half (6-11 and 12-17) a half turn about the axis across the cut.
//
// All of that is as seen from the cut, which the middle layer carries along when it turns. HOLD says which way the cut points, in steps of 30
// degrees clockwise from above. "E" turns the middle only, the way the bottom turns: to the cut, that is "(1, -1)".
//
// The left half flips too (the user's wish): `LEFT_FLIP`, written `\`, is "(6, 6) / (-6, -6)": the left half taken round to the right, flipped, and
// taken back, but with the left middle half flipped, not the right one.

/** The pieces on both sides of the slice line: slots 0-11 are the top layer, 12-23 the bottom one. */
const acrossCut = (p: KPattern): string[] => {
  const at = p.patternData['WEDGES']!.pieces;
  return [[5, 6], [11, 0], [17, 18], [23, 12]].map(([a, b]) => [at[a!], at[b!]].sort((x, y) => x! - y!).join());
};
const corners = new WeakMap<KPuzzle, Set<string>>();

/**
 * Can the right half flip? A corner spans two slots, and a real Square-1 is blocked when one lies across the line.
 * The library does not check this. From solved, (2, 0) and (0, 1) are blocked, and the layers repeat every 3 slots.
 */
export const canSlice = (pattern: KPattern): boolean => clearLayers(pattern).every(Boolean);

/** Whether the top and the bottom have no corner across the line. */
function clearLayers(pattern: KPattern): [boolean, boolean] {
  let glued = corners.get(pattern.kpuzzle);
  if (!glued) {
    const solved = pattern.kpuzzle.defaultPattern();
    glued = new Set([0, 3, 6, 9].flatMap((k) =>
      [...acrossCut(solved.applyAlg(`(${2 + k}, 0)`)).slice(0, 2), ...acrossCut(solved.applyAlg(`(0, ${1 + k})`)).slice(2)]));
    corners.set(pattern.kpuzzle, glued);
  }
  const free = acrossCut(pattern).map((pair) => !glued.has(pair));
  return [free[0]! && free[1]!, free[2]! && free[3]!];
}

const HALF = RADIUS / Math.sqrt(3); // of a side, as drawn
const SEAM = HALF / 3; // the height at which the layers meet
const RAD = Math.PI / 180;
const CUT = 15;
const SLICE_AXIS: Vec = [Math.cos(CUT * RAD), 0, Math.sin(CUT * RAD)];
const NEAR = 1 / Math.cos(CUT * RAD), FAR = Math.SQRT2; // from the middle to a seam on a side, and to a corner of the cube

/** Degrees clockwise seen from above, from the back. */
const at = (degrees: number, far: number, y: number): Vec => [Math.sin(degrees * RAD) * far * HALF, y, -Math.cos(degrees * RAD) * far * HALF];
/** The half turn of "/". */
function flip(p: Vec): Vec {
  const d = 2 * (p[0] * SLICE_AXIS[0] + p[2] * SLICE_AXIS[2]);
  return [d * SLICE_AXIS[0] - p[0], -p[1], d * SLICE_AXIS[2] - p[2]];
}
const STEP = Math.PI / 6;
/** Turned about the upright axis to where the cut points. */
function held(p: Vec, pattern: KPattern): Vec {
  const turn = pattern.patternData['HOLD']!.orientation[0]! * STEP, c = Math.cos(turn), s = Math.sin(turn);
  return [p[0] * c - p[2] * s, p[1], p[2] * c + p[0] * s];
}
/** The sides of an upright block: its top, its bottom, then those around it. Each is anticlockwise seen from outside. */
function block(around: readonly (readonly [number, number])[], low: number, high: number): Vec[][] {
  const top = around.map(([a, far]) => at(a, far, high)), bottom = around.map(([a, far]) => at(a, far, low));
  return [[...top].reverse(), bottom, ...top.map((p, i) => { const n = (i + 1) % top.length; return [bottom[i]!, p, top[n]!, bottom[n]!]; })];
}
/** A corner or edge that starts at a slot. */
function wedge(slot: number, corner: boolean): Vec[][] {
  const start = CUT + 30 * ((slot % 12) - (slot < 12 ? 6 : 0));
  const rim = corner ? [[start, NEAR], [start + 30, FAR], [start + 60, NEAR]] as const : [[start, NEAR], [start + 30, NEAR]] as const;
  const sides = block([[0, 0], ...rim], SEAM, HALF);
  return slot < 12 ? sides : sides.map((s) => s.map(flip));
}
const middle = (turned: number): Vec[][] => block([[CUT, NEAR], [45, FAR], [135, FAR], [CUT + 180, NEAR]].map(([a, far]) => [a! + turned, far!] as const), -SEAM, SEAM);

/** Colours, as numbers in COLORS, of up, down, left, right, front and back. Held as cubing.js does: yellow up, red in front. */
const HELD = [1, 0, 5, 4, 3, 2];
/** What each side shows: the colour of the side of the solved cube it lies in, or bare plastic. */
const paint = (home: Vec[][]): number[] => home.map((side) => {
  const sides = [[1, 1], [1, -1], [0, -1], [0, 1], [2, 1], [2, -1]] as const; // up, down, left, right, front, back
  const on = sides.findIndex(([axis, sign]) => side.every((p) => Math.abs(p[axis] - sign * HALF) < 1e-9));
  return on < 0 ? PLASTIC : HELD[on]!;
});

/** A side of a block, where it is now. */
export interface Side extends Facet { /** A number in COLORS, or PLASTIC. */ shows: number; /** The block. */ piece: string; /** The turns that move it, as the library names them. */ turns: readonly string[] }
const TOP = 'U_SQ_', BOTTOM = 'D_SQ_', MIDDLE = 'E', SLICE = '/';
/** The left half's flip, by a name the library can read. Shown as a backslash. */
export const LEFT_FLIP = '_LSLASH_';
/** How a step is shown: the left flip as a backslash, as "/" is the right one. */
export const stepLabel = (step: string): string => (step.startsWith(LEFT_FLIP) ? '\\' : step);
/** Whether a step flips a half: it needs both layers clear of the cut. */
export const isFlip = (step: string): boolean => step === SLICE || step.startsWith(LEFT_FLIP);

const minus = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export function side(outline: Vec[], piece: string, ord: number, shows: number, turns: readonly string[]): Side {
  const centre = [0, 1, 2].map((i) => outline.reduce((n, p) => n + p[i]!, 0) / outline.length) as unknown as Vec;
  const n: Vec = outline.reduce<Vec>((all, p, i) => { // all around, as the outline may have inward corners
    const a = minus(p, centre), b = minus(outline[(i + 1) % outline.length]!, centre);
    return [all[0] + a[1] * b[2] - a[2] * b[1], all[1] + a[2] * b[0] - a[0] * b[2], all[2] + a[0] * b[1] - a[1] * b[0]];
  }, [0, 0, 0]), length = Math.hypot(...n);
  return { orbit: piece, ord, ori: 0, outline, centre, normal: n.map((v) => v / length) as unknown as Vec, shows, piece, turns };
}

/** Every side of every block in a position, those hidden between blocks too. */
export function square1Sides(pattern: KPattern): Side[] {
  const { WEDGES, EQUATOR } = pattern.patternData, out: Side[] = [];
  const add = (piece: string, now: Vec[][], home: Vec[][], turns: string[]) => {
    const shown = paint(home);
    now.forEach((outline, i) => out.push(side(outline.map((p) => held(p, pattern)), piece, i, shown[i]!, turns)));
  };
  const right = (slot: number) => slot >= 6 && slot < 18;
  WEDGES!.pieces.forEach((piece, slot) => {
    const kind = (piece + (piece < 12 ? 0 : 2)) % 3; // the first and second half of a corner, or an edge
    if (kind === 1) return;
    const corner = kind === 0, layer = slot < 12 ? 0 : 12, last = corner ? layer + (slot - layer + 1) % 12 : slot;
    add(`WEDGE${piece}`, wedge(slot, corner), wedge(piece, corner),
      [layer ? BOTTOM : TOP, ...(right(slot) || right(last) ? [SLICE] : []), ...(!right(slot) || !right(last) ? [LEFT_FLIP] : [])]);
  });
  const half = middle(0), other = middle(180);
  add('LEFT', EQUATOR!.orientation[0] === 3 ? other.map((s) => s.map(flip)) : other, other, [MIDDLE, LEFT_FLIP]);
  add('RIGHT', EQUATOR!.orientation[1] === 3 ? half.map((s) => s.map(flip)) : half, half, [MIDDLE, SLICE]);
  return out;
}

/** How a turn goes: the axis points out of the turned side, and the angle is clockwise seen from there. */
export function motionOf(turn: string, pattern: KPattern): { axis: Vec; angle: number } | undefined {
  if (turn === TOP) return { axis: [0, 1, 0], angle: STEP };
  if (turn === BOTTOM || turn === MIDDLE) return { axis: [0, -1, 0], angle: STEP };
  return isFlip(turn) ? { axis: held(SLICE_AXIS, pattern), angle: Math.PI } : undefined;
}

/** A turn of a layer by some steps of 30 degrees, as it is written. */
const written = (layer: string, n: number): string =>
  layer === TOP ? `(${n}, 0)` : layer === BOTTOM ? `(0, ${n})` : `E${Math.abs(n) > 1 ? Math.abs(n) : ''}${n < 0 ? "'" : ''}`;

/** How far a layer turns in one go: to the first place where no corner of it is across the cut. The middle takes the cut along, so there both
 *  the top and the bottom count. If they are never clear together, the first place where one of them is. */
function nextStop(pattern: KPattern, layer: string, way: 1 | -1): number {
  const stops = Array.from({ length: 11 }, (_, i) => {
    const n = way * (i + 1), [top, bottom] = clearLayers(pattern.applyAlg(written(layer, n)));
    return { n, clear: layer === TOP ? +top : layer === BOTTOM ? +bottom : +top + +bottom };
  });
  return stops.reduce((best, s) => (s.clear > best.clear ? s : best)).n;
}

/** The puzzle in a position, as something to take hold of. The slice is there even when a corner blocks it: the page then says so. */
export function square1Solid(pattern: KPattern): Solid {
  const base = (turn: string) => ({ axis: motionOf(turn, pattern)!.axis, size: 1, moves: (f: Facet) => (f as Side).turns.includes(turn) });
  const grips = [TOP, BOTTOM, MIDDLE].map((layer): Grip => {
    const n = nextStop(pattern, layer, 1);
    return { ...base(layer), step: written(layer, n), back: written(layer, nextStop(pattern, layer, -1)), angle: -n * STEP, ownSide: true };
  });
  return { facets: square1Sides(pattern), grips: [...grips, { ...base(SLICE), step: '/', back: '/', angle: -Math.PI, drawnBack: "_SLASH_'" }, // "/'" cannot be written
    { ...base(LEFT_FLIP), step: LEFT_FLIP, back: LEFT_FLIP, angle: -Math.PI, drawnBack: `${LEFT_FLIP}'` }] };
}

/** The library's pieces and turns, with HOLD, "E", and "y" for the whole puzzle, by which it is known as solved wherever the cut points. */
function withMiddle(flat: KPuzzle): KPuzzleDefinition {
  const { definition } = flat, hold = (by: number) => ({ HOLD: { permutation: [0], orientationDelta: [by] } });
  return {
    name: 'square1-solid',
    orbits: [...definition.orbits, { orbitName: 'HOLD', numPieces: 1, numOrientations: 12 }],
    defaultPattern: { ...definition.defaultPattern, HOLD: { pieces: [0], orientation: [0] } },
    moves: {
      ...Object.fromEntries(Object.entries(definition.moves).map(([name, change]) => [name, { ...change, ...hold(0) }])),
      E: { ...flat.algToTransformation('(1, -1)').transformationData, ...hold(11) },
      y: { ...flat.identityTransformation().transformationData, ...hold(1) },
      [LEFT_FLIP]: { ...flat.algToTransformation('(6, 6) / (-6, -6)').transformationData, EQUATOR: { permutation: [0, 1], orientationDelta: [3, 0] }, ...hold(0) },
    },
  };
}

/** The library's entry for it, with a form drawn by ui/box-view.ts. */
export function square1(flat: PuzzleLoader) {
  let made: Promise<KPuzzle> | undefined;
  const kpuzzle = () => made ??= Promise.all([flat.kpuzzle(), import('cubing/kpuzzle')]).then(([k, { KPuzzle }]) => new KPuzzle(withMiddle(k)));
  return {
    id: 'square1-solid',
    fullName: flat.fullName,
    kpuzzle,
    pg: async () => emptyGeometry((await kpuzzle()).definition),
    svg: () => flat.svg(),
    stickeringMask: async () => plainMask((await kpuzzle()).definition),
  };
}

/** For marking pieces (sim/marks.ts): a block's sides name the piece (a corner by its first half); the middle halves are EQUATOR's. */
export const square1Kind = pieceKind((f, pattern) => {
  const piece = (f as Side).piece;
  if (piece === 'LEFT' || piece === 'RIGHT') return { orbit: 'EQUATOR', ord: piece === 'LEFT' ? 0 : 1, ori: f.ord };
  const slot = pattern.patternData['WEDGES']!.pieces.indexOf(Number(piece.replace('WEDGE', '')));
  return slot < 0 ? undefined : { orbit: 'WEDGES', ord: slot, ori: f.ord };
});
