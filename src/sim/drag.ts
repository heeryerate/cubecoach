import type { KPuzzle } from 'cubing/kpuzzle';
import type { PuzzleGeometry } from 'cubing/puzzle-geometry';
import type { Turns } from '../puzzles';
import { invert } from './session';

// Turning by dragging: which sticker is under the pointer, and which turns move it, in which directions on the screen.

export type Vec = readonly [number, number, number];
export type Point = readonly [number, number];
/** Where a point of the puzzle is drawn. */
export type Project = (p: Vec) => Point;

export interface Facet { orbit: string; ord: number; ori: number; outline: Vec[]; centre: Vec; normal: Vec; /** Of a box: the block it belongs to. */ cell?: Vec; /** Where pieces are followed by places (boxes, Crazy cubes, 3x3x9): the place it is. */ place?: number }
export interface Grip {
  step: string;
  back: string;
  /** Points out of the turned side. */
  axis: Vec;
  /** The angle of one step about `axis`, anticlockwise seen from outside. */
  angle: number;
  /** How many places it changes: the fewer, the thinner the layer. */
  size: number;
  moves(facet: Facet): boolean;
  /** `back` as it should be animated, where the two ways are written alike. */
  drawnBack?: string;
  /** Offered on its own side too, beside the other turns: the pieces there travel a long way round. */
  ownSide?: boolean;
}
export interface Solid { facets: Facet[]; grips: Grip[] }
/** A turn offered to the user. `x` and `y` are a unit vector on the screen. `drawn` is the same turn as it should be animated. */
export interface Arrow { step: string; drawn: string; x: number; y: number }

const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const scale = (a: Vec, s: number): Vec => [a[0] * s, a[1] * s, a[2] * s];
const plus = (a: Vec, b: Vec): Vec => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const unit = (a: Vec): Vec => scale(a, 1 / (Math.hypot(...a) || 1));

const DRAWN_SCALE = 0.5; // the player draws the geometry at half its size
const APART = 20; // degrees between arrows
const REACH = 35; // how far from an arrow a drag may point and still mean it
const DOUBT = 4; // a drag this evenly between two arrows means neither

export async function solidOf(geometry: PuzzleGeometry, kpuzzle: KPuzzle, turns: Turns, half: ReadonlySet<string>): Promise<Solid> {
  const { Move } = await import('cubing/alg'); // not at the top: the scramble worker would then need the page's own code
  const data = geometry.get3d();
  const facets = data.stickers.filter((s) => !s.isDup).map((s): Facet => {
    const outline: Vec[] = [];
    for (let i = 0; i < s.coords.length; i += 3) outline.push(scale([s.coords[i]!, s.coords[i + 1]!, s.coords[i + 2]!], DRAWN_SCALE));
    const centre = scale(outline.reduce(plus), 1 / outline.length);
    const around = unit(outline.reduce<Vec>((n, p, i) => plus(n, cross(p, outline[(i + 1) % outline.length]!)), [0, 0, 0]));
    return { orbit: s.orbit, ord: s.ord, ori: s.ori, outline, centre, normal: dot(around, centre) < 0 ? scale(around, -1) : around };
  });
  const grips = [...turns.main, ...(turns.inner ?? [])].flatMap((step): Grip[] => {
    const inner = data.unswizzle(new Move(step));
    const axis = inner && data.axis.find((a) => a.quantumMove.family === inner.family);
    if (!axis) return [];
    const change = kpuzzle.moveToTransformation(step).transformationData;
    const moved = (orbit: string, i: number) => change[orbit]!.permutation[i] !== i || change[orbit]!.orientationDelta[i] !== 0;
    return [{ step, back: invert(step, half), axis: unit(axis.coordinates as unknown as Vec), angle: -inner.amount * 2 * Math.PI / axis.order,
      size: Object.entries(change).reduce((n, [orbit, d]) => n + d.permutation.filter((_, i) => moved(orbit, i)).length, 0),
      moves: (f) => moved(f.orbit, f.ord) }];
  });
  return { facets, grips };
}

/** The sticker drawn at a point. `ray` points from the eye through it: the nearest sticker there hides the others. */
export function facetAt(solid: Solid, project: Project, eye: Vec, [x, y]: Point, ray: Vec): Facet | undefined {
  const far = (f: Facet) => dot(f.normal, plus(f.centre, scale(eye, -1))) / dot(f.normal, ray);
  return solid.facets.filter((f) => {
    if (dot(f.normal, plus(eye, scale(f.centre, -1))) <= 0) return false;
    let inside = false;
    const at = f.outline.map(project);
    at.forEach(([ax, ay], i) => {
      const [bx, by] = at[(i + 1) % at.length]!;
      if (ay > y !== by > y && x < ax + (bx - ax) * (y - ay) / (by - ay)) inside = !inside;
    });
    return inside;
  }).sort((a, b) => far(a) - far(b))[0];
}

/** The turns that move a sticker: one for each clearly different direction, the one turning closest to it first. Where turns are equally close (the
 *  four corners around a Skewb centre), the one closest to the point pressed, `at`, comes first: so pressing towards a corner chooses its turns. */
export function arrowsFor(solid: Solid, facet: Facet, project: Project, at?: Vec): Arrow[] {
  const out = unit(facet.centre), [cx, cy] = project(facet.centre);
  const all = solid.grips.filter((g) => g.moves(facet)).flatMap((g) => {
    const way = cross(scale(g.axis, Math.sign(g.angle)), facet.centre);
    const along = plus(way, scale(facet.normal, -dot(way, facet.normal))); // the part that stays on the sticker's own side
    if (Math.hypot(...along) < 1e-6) return [];
    const [x, y] = project(plus(facet.centre, scale(unit(along), 1e-3)));
    const length = Math.hypot(x - cx, y - cy);
    if (length < 1e-9) return [];
    return [{ g, x: (x - cx) / length, y: (y - cy) / length, spins: !g.ownSide && Math.abs(dot(g.axis, facet.normal)) > .999, near: dot(g.axis, out),
      pressed: at ? dot(g.axis, unit(at)) : 0 }];
  });
  const others = all.filter((a) => !a.spins); // a turn of its own side only spins the sticker in place
  const kept: typeof all = [];
  for (const a of (others.length ? others : all).sort((a, b) => (Math.abs(b.near - a.near) > 1e-6 ? b.near - a.near : a.g.size !== b.g.size ? a.g.size - b.g.size : b.pressed - a.pressed))) {
    if (kept.every((k) => Math.abs(k.x * a.x + k.y * a.y) < Math.cos(APART * Math.PI / 180))) kept.push(a);
  }
  return kept.flatMap(({ g, x, y }) => [
    { step: g.step, drawn: g.step, x, y },
    // A half turn is the same both ways, but should be seen to follow the finger.
    { step: g.back, drawn: g.drawnBack ?? (g.back === g.step ? invert(g.step) : g.back), x: -x, y: -y },
  ]);
}

/** The arrow a drag means, if it is clear. */
export function pick(arrows: Arrow[], dx: number, dy: number): Arrow | undefined {
  const length = Math.hypot(dx, dy);
  if (length === 0) return undefined;
  const off = (a: Arrow) => Math.acos(Math.max(-1, Math.min(1, (a.x * dx + a.y * dy) / length))) * 180 / Math.PI;
  const [first, second] = arrows.map((a) => ({ a, off: off(a) })).sort((a, b) => a.off - b.off);
  if (!first || first.off > REACH || (second && second.off - first.off < DOUBT)) return undefined;
  return first.a;
}

/** Loopover, drawn flat: a square grid whose rows and columns slide. */
export const LOOPOVER = { side: 5, margin: .5 }; // squares, with half a square around them
export function loopoverArrows(kpuzzle: KPuzzle, square: number, turns: Turns): Arrow[] {
  const n = LOOPOVER.side;
  const wrap = (d: number) => (Math.abs(d) > 1 ? -Math.sign(d) : d); // over the edge and back in
  return [...turns.main, ...(turns.inner ?? [])].flatMap((name) => [name, invert(name)]).flatMap((step) => {
    const to = kpuzzle.moveToTransformation(step).transformationData['SQUARES']!.permutation.indexOf(square);
    if (to === square) return [];
    return [{ step, drawn: step, x: wrap(to % n - square % n), y: wrap(Math.floor(to / n) - Math.floor(square / n)) }];
  });
}
