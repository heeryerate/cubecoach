import type { KPattern, KPuzzle, KPuzzleDefinition, KTransformationData } from 'cubing/kpuzzle';
import type { Move } from 'cubing/alg';
import type { PuzzleLoader } from 'cubing/puzzles';
import { HALF, WAYS, type Motion } from './blocks';
import { COLORS_BY_WAY, emptyGeometry, PLASTIC } from './box';
import type { Facet, Grip, Solid, Vec } from './drag';
import { dragged, formOf, motionOf, nameOf, type Form, type Sticker } from './mirror';
import { side, type Side } from './square1';

// Arrow Cubes: a 3x3x3 and a 4x4x4 with an arrow on every sticker, so the twist of each centre can be seen, and counts (a "supercube").
// Pieces and turns are the library's, with the centres given four twists each, worked out here from where the library's stickers are.
// The form is a plain cube, drawn by ui/box-view.ts. On the solved cube the arrows point up on the four sides, to the back on top and to the
// front on the bottom, as on the user's photo.

const FACES = Object.keys(WAYS);
/** The orbit of the centres. Their twist counts here, unlike on other puzzles (see `looksLike` in solve.ts). */
export const CENTERS = 'CENTERS';
/** Where the arrows point on the solved cube, by side. */
export const HOME_ARROW: Record<string, Vec> = { U: WAYS['B']!, D: WAYS['F']!, L: WAYS['U']!, R: WAYS['U']!, F: WAYS['U']!, B: WAYS['U']! };

const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const same = (a: Vec, b: Vec) => [0, 1, 2].every((i) => Math.abs(a[i]! - b[i]!) < 1e-6);
/** A quarter turn clockwise, seen from the end of the axis. */
const clockwise = (axis: Vec, v: Vec): Vec => { const c = cross(v, axis), d = dot(v, axis); return [0, 1, 2].map((i) => c[i]! + d * axis[i]!) as unknown as Vec; };
const quarters = (axis: Vec, v: Vec, times: number): Vec => { let out = v; for (let i = 0; i < ((times % 4) + 4) % 4; i++) out = clockwise(axis, out); return out; };
/** The 24 ways to hold a cube, as the way each of x, y, z goes. */
const HOLDS: Vec[][] = (() => {
  const out: Vec[][] = [], ways = Object.values(WAYS);
  for (const a of ways) for (const b of ways) if (dot(a, b) === 0) out.push([a, b, cross(a, b)]);
  return out;
})();
const apply = (hold: Vec[], v: Vec): Vec => [0, 1, 2].map((i) => v[0] * hold[0]![i]! + v[1] * hold[1]![i]! + v[2] * hold[2]![i]!) as unknown as Vec;

/**
 * How a turn of the library turns what it moves: about which axis, and to where. A turn about one side is read from its name, clockwise seen from
 * there. The library's 4x4 also turns the whole cube about corners and edges (`DRFv`): that is found from where the centres go.
 */
function turnOf(name: string, centres: readonly Spot[], permutation: readonly number[]): { axis: Vec; of(v: Vec): Vec } {
  const face = /^(?:\d*[UDLRFB]w?|[UDLRFB]v|[udlrfb])$/.test(name) ? name.replace(/\d/g, '')[0]!.toUpperCase() : { x: 'R', y: 'U', z: 'F', M: 'L', E: 'D', S: 'F' }[name];
  if (face) { const axis = WAYS[face]!; return { axis, of: (v) => clockwise(axis, v) }; }
  const hold = HOLDS.find((h) => centres.every((to, j) => same(apply(h, centres[permutation[j]!]!.at), to.at)));
  if (!hold) throw new Error(`no way to turn for ${name}`);
  return { axis: [0, 0, 0], of: (v) => apply(hold, v) };
}

interface Spot extends Sticker { face: string; at: Vec }
interface Made { form: Form; spots: Spot[] }
const made = new WeakMap<KPuzzle, Made>();

/** For a turn of the library's, by name and without an amount, its change with the centres' twists worked out from the stickers. */
export function twister(spots: readonly Spot[], count: number): (name: string, change: KTransformationData) => KTransformationData {
  const centres = spots.filter((s) => s.orbit === CENTERS && s.ori === 0).sort((a, b) => a.ord - b.ord);
  if (centres.length !== count) throw new Error(`an arrow cube needs a sticker for each of its ${count} centres`);
  return (name, change) => {
    const { permutation } = change[CENTERS]!, turn = turnOf(name, centres, permutation);
    // The layers the turn moves, by how far along its axis their stickers are.
    const level = (v: Vec) => Math.round(dot(v, turn.axis) * 1e4);
    const moved = new Set(spots.filter((s) => change[s.orbit]!.permutation[s.ord] !== s.ord || change[s.orbit]!.orientationDelta[s.ord] !== 0).map((s) => level(s.at)));
    const orientationDelta = centres.map((to, j) => {
      const from = centres[permutation[j]!]!;
      if (from === to && !moved.has(level(to.at))) return 0;
      const arrow = turn.of(HOME_ARROW[from.face]!), normal = WAYS[to.face]!;
      if (!same(turn.of(WAYS[from.face]!), normal)) throw new Error(`${name} does not take centre ${from.ord} to the side of ${to.ord}`);
      const q = [0, 1, 2, 3].find((n) => same(quarters(normal, HOME_ARROW[to.face]!, n), arrow));
      if (q === undefined) throw new Error(`${name}: no twist for centre ${j}`);
      return q;
    });
    return { ...change, [CENTERS]: { permutation, orientationDelta } };
  };
}

/** The library's definition, with four twists for each centre. */
export function arrowDefinition(definition: KPuzzleDefinition, twist: ReturnType<typeof twister>): KPuzzleDefinition {
  const moves = Object.fromEntries(Object.entries(definition.moves).map(([name, change]) => [name, twist(name, change)]));
  const { orientationMod: _, ...centresHome } = definition.defaultPattern[CENTERS]! as { pieces: number[]; orientation: number[]; orientationMod?: number[] };
  return {
    ...definition,
    name: `arrow_cube_${definition.name}`,
    orbits: definition.orbits.map((o) => (o.orbitName === CENTERS ? { ...o, numOrientations: 4 } : o)),
    defaultPattern: { ...definition.defaultPattern, [CENTERS]: centresHome },
    moves,
  };
}

/** Where a sticker's content comes from on the solved cube: its side there. */
function homeFace(pattern: KPattern, faces: Form['faces'], { orbit, ord, ori }: Sticker): string {
  const { pieces, orientation } = pattern.patternData[orbit]!, { defaultPattern, orbits } = pattern.kpuzzle.definition;
  const home = defaultPattern[orbit]!.pieces.indexOf(pieces[ord]!), count = orbits.find((o) => o.orbitName === orbit)!.numOrientations;
  return faces.get(nameOf({ orbit, ord: home, ori: orbit === CENTERS ? 0 : (ori + count - orientation[ord]!) % count }))!;
}

/** A side of a block, with the way its arrow points. Bare plastic has none. */
export interface ArrowSide extends Side { arrow?: Vec }

/** The arrow of each sticker of a block: its home arrow, turned as the block is turned. */
function arrowsOf(pattern: KPattern, faces: Form['faces'], stickers: Map<string, Sticker>): Map<string, { home: string; arrow: Vec }> {
  const out = new Map<string, { home: string; arrow: Vec }>(), pairs = [...stickers].map(([face, s]) => ({ face, s, home: homeFace(pattern, faces, s) }));
  if (pairs.length === 1) { // a centre: its home arrow, twisted
    const [{ face, s, home }] = pairs as [typeof pairs[0]];
    out.set(face, { home, arrow: quarters(WAYS[face]!, HOME_ARROW[face]!, pattern.patternData[s.orbit]!.orientation[s.ord]!) });
    return out;
  }
  // Two of its sides, and the third way across them, before and now: that is the block's turn.
  const [a, b] = pairs as [typeof pairs[0], typeof pairs[0]];
  const was = [WAYS[a.home]!, WAYS[b.home]!, cross(WAYS[a.home]!, WAYS[b.home]!)], now = [WAYS[a.face]!, WAYS[b.face]!, cross(WAYS[a.face]!, WAYS[b.face]!)];
  const turn = (v: Vec): Vec => [0, 1, 2].map((i) => was.reduce((n, w, k) => n + dot(v, w) * now[k]![i]!, 0)) as unknown as Vec;
  for (const { face, home } of pairs) out.set(face, { home, arrow: turn(HOME_ARROW[home]!) });
  return out;
}

/** Every side of every block in a position, with the colours and arrows of the stickers. */
export function arrowSides(pattern: KPattern): ArrowSide[] {
  const { form: { n, places, faces } } = made.get(pattern.kpuzzle)!, block = 2 * HALF / n;
  return places.flatMap(({ cell, stickers, turns }) => {
    const shown = arrowsOf(pattern, faces, stickers);
    /** How far the block reaches towards a side, from the middle of the cube. */
    const far = (face: string) => {
      const axis = WAYS[face]!.findIndex((v) => v !== 0), up = WAYS[face]![axis]! > 0;
      return up ? -HALF + block * (cell[axis]! + 1) : HALF - block * cell[axis]!;
    };
    const opposite = (face: string) => FACES[FACES.indexOf(face) ^ 1]!;
    return FACES.map((face, ord): ArrowSide => {
      const v = WAYS[face]!, way = (w: Vec) => FACES.find((f) => WAYS[f]!.every((x, i) => x === w[i]))!, right = way([v[1], v[2], v[0]]), up = way(cross(v, WAYS[right]!).map((x) => x + 0) as unknown as Vec);
      const outline = [[right, up], [opposite(right), up], [opposite(right), opposite(up)], [right, opposite(up)]].map((around) =>
        [0, 1, 2].map((i) => [face, ...around].reduce((s, f) => s + WAYS[f]![i]! * far(f), 0)) as unknown as Vec);
      const sticker = shown.get(face);
      return { ...side(outline, cell.join(), ord, sticker ? COLORS_BY_WAY[sticker.home]! : PLASTIC, turns), arrow: sticker?.arrow };
    });
  });
}

/** The puzzle in a position, as something to take hold of, by the plastic too. */
export const arrowSolid = (pattern: KPattern): Solid => ({
  facets: arrowSides(pattern),
  grips: dragged(made.get(pattern.kpuzzle)!.form.n).map((turn): Grip => {
    const { axis, angle } = motionOf(turn)!;
    return { step: turn, back: `${turn}'`, axis, angle: -angle, size: 1, moves: (f: Facet) => (f as Side).turns.includes(turn) };
  }),
});
export { motionOf };
export type { Motion };

/** The library's entry for one of n layers, made from the plain cube's. */
export function arrowCube(cube: PuzzleLoader, n: 3 | 4) {
  let built: Promise<KPuzzle> | undefined;
  const kpuzzle = () => built ??= Promise.all([cube.kpuzzle(), cube.pg!(), import('cubing/kpuzzle')]).then(([k, pg, { KPuzzle }]) => {
    const stickers = pg.get3d().stickers.filter((s) => !s.isDup), half = Math.max(...stickers.flatMap((s) => s.coords));
    const form = formOf(n, stickers), spots = stickers.map(({ orbit, ord, ori, coords }): Spot => {
      const at = [0, 1, 2].map((a) => coords.filter((_, i) => i % 3 === a).reduce((x, y) => x + y, 0) / (coords.length / 3) / half) as unknown as Vec;
      return { orbit, ord, ori, at, face: form.faces.get(nameOf({ orbit, ord, ori }))! };
    });
    // The library knows more turns than its definition lists (wide turns of the 4x4, among others): each is its turn, with the centres' twists added.
    const twist = twister(spots, k.definition.orbits.find((o) => o.orbitName === CENTERS)!.numPieces);
    const lookupMove = (move: Move): KTransformationData | undefined => {
      const one = move.modified({ amount: 1 });
      if (move.amount === 1) return twist(one.toString(), k.moveToTransformation(one).transformationData);
      const step = out.moveToTransformation(one);
      let t = step.applyTransformation(step.invert());
      for (let i = 0; i < Math.abs(move.amount); i++) t = t.applyTransformation(step);
      return (move.amount < 0 ? t.invert() : t).transformationData;
    };
    const { experimentalIsPatternSolved: _, ...definition } = arrowDefinition(k.definition, twist);
    const out: KPuzzle = new KPuzzle(definition, { experimentalPGNotation: { lookupMove } as never });
    made.set(out, { form, spots });
    return out;
  });
  return {
    id: `arrow_cube_${n}`,
    fullName: n === 3 ? 'Arrow Cube' : '4x4 Arrow Cube',
    kpuzzle,
    pg: async () => emptyGeometry((await kpuzzle()).definition),
    svg: async (): Promise<string> => { throw new Error('an Arrow Cube has no flat drawing'); },
  };
}

// Solving the 3x3: the library's solver puts every piece right but does not look at the centres' twist. These then put the centres right, leaving
// the rest as it is. Each twists centres only; found by a search over commutators here (2026-12-23). Held other ways, they twist other centres.
const FIXES = ["M E M' E' M' S M S'", "U S' D' S U' D M D M' D'", "U M E2 M' U' E2 M E2 M' E2", "U R L U2 R' L' U R L U2 R' L'"];
const NAMES = ['U', 'D', 'L', 'R', 'F', 'B', 'M', 'E', 'S'].flatMap((m) => [m, `${m}'`, `${m}2`]);
/** For each twist of the six centres, the shortest steps found that undo it. */
const undoing = new WeakMap<KPuzzle, Map<string, string[]>>();
const twistKey = (pattern: KPattern) => pattern.patternData[CENTERS]!.orientation.join('');

function fixesFor(kpuzzle: KPuzzle): Map<string, string[]> {
  let out = undoing.get(kpuzzle);
  if (out) return out;
  const solved = kpuzzle.defaultPattern(), clean = (p: KPattern) => ['EDGES', 'CORNERS'].every((o) => p.patternData[o]!.pieces.every((x, i) => x === i)
    && p.patternData[o]!.orientation.every((x) => x === 0)) && p.patternData[CENTERS]!.pieces.every((x, i) => x === i);
  // The 24 ways to hold it.
  const holds = [kpuzzle.identityTransformation()];
  for (let i = 0; i < holds.length; i++) for (const m of ['x', 'y']) {
    const t = holds[i]!.applyMove(m);
    if (!holds.some((h) => h.isIdentical(t))) holds.push(t);
  }
  const moves = NAMES.map((name) => ({ name, t: kpuzzle.moveToTransformation(name) }));
  const generators = new Map<string, string[]>(); // by the twist they make
  for (const hold of holds) {
    // Each turn as it is named when the cube is held this way.
    const renamed = new Map(moves.map(({ name, t }) => {
      const seen = hold.invert().applyTransformation(t).applyTransformation(hold);
      return [name, moves.find((m) => m.t.isIdentical(seen))?.name] as const;
    }));
    for (const fix of FIXES) {
      const steps = fix.split(' ').map((m) => renamed.get(m));
      if (steps.some((m) => !m)) continue;
      const done = solved.applyAlg(steps.join(' '));
      if (!clean(done)) continue;
      const key = twistKey(done), known = generators.get(key);
      if (key !== '000000' && (!known || known.length > steps.length)) generators.set(key, steps as string[]);
    }
  }
  // The cheapest way to every twist, by the number of steps. Twists add up, in any order.
  const add = (a: string, b: string) => [...a].map((c, i) => (Number(c) + Number(b[i])) % 4).join('');
  const best = new Map<string, string[]>([['000000', []]]), queue = ['000000'];
  for (let i = 0; i < queue.length; i++) {
    const at = queue[i]!, path = best.get(at)!;
    for (const [twist, steps] of generators) {
      const to = add(at, twist), known = best.get(to);
      if (!known || known.length > path.length + steps.length) { best.set(to, [...path, ...steps]); queue.push(to); }
    }
  }
  // To undo a twist, make the one that adds up to none with it.
  out = new Map([...best].map(([twist, steps]) => [[...twist].map((c) => (4 - Number(c)) % 4).join(''), steps]));
  undoing.set(kpuzzle, out);
  return out;
}

/** Steps that undo the centres' twist, where all else is solved and the centres are at home. Undefined if none is known. */
export const centreFix = (pattern: KPattern): string[] | undefined => fixesFor(pattern.kpuzzle).get(twistKey(pattern));

/** The 3x3's solution: the library's solver for the pieces, then the centres' twist undone. The centres must be at home. */
export async function solveArrows(pattern: KPattern, solve333: (pattern: KPattern) => Promise<{ toString(): string }>): Promise<string> {
  const [{ puzzles }, { KPattern }] = await Promise.all([import('cubing/puzzles'), import('cubing/kpuzzle')]);
  const cube = await puzzles['3x3x3']!.kpuzzle(), { EDGES, CORNERS } = pattern.patternData;
  const found = (await solve333(new KPattern(cube, { EDGES: EDGES!, CORNERS: CORNERS!, [CENTERS]: cube.defaultPattern().patternData[CENTERS]! }))).toString();
  const fix = centreFix(pattern.applyAlg(found));
  if (!fix) throw new Error('no way known to undo this twist of the centres');
  return [found, ...fix].join(' ').trim();
}

/** The library's sticker place of a facet of the solid, for marking pieces (sim/marks.ts). */
export function arrowSlot(facet: Facet, pattern: KPattern): Sticker | undefined {
  return made.get(pattern.kpuzzle)?.form.places.find((p) => p.cell.join() === facet.orbit)?.stickers.get(FACES[facet.ord]!);
}
