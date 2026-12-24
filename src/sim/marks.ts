import type { KPattern, KTransformation } from 'cubing/kpuzzle';
import type { Facet } from './drag';

// Marked pieces (the user's wish): every piece with a side outside can be marked, on every puzzle but Clock. A piece is followed by its places, not by
// what it is: the turns made so far take each place of the solved puzzle somewhere, so a mark keeps the places its block had at home and finds where
// they are now. So it works where the library tells pieces only by colour (the boxes, the Crazy cubes, the 3x3x9, a 4x4's centres) as well.

/** A place of the library's puzzle: a slot of an orbit. Places that never move have no orbit, and `ord` is then their number. */
export interface Slot { orbit: string; ord: number }
/** A sticker on a place, for drawing: which of a piece's stickers. */
export interface Sticker extends Slot { ori: number }
/** How one kind of puzzle names its facets. */
export interface Kind {
  /** The sticker a facet shows, if it is a piece's. */
  slot(facet: Facet, pattern: KPattern): Sticker | undefined;
  /** Every place of the block a facet belongs to. */
  block(facet: Facet, pattern: KPattern): Slot[];
  /** Whether a tap on it marks its block: not on an inner side, as a box shows where blocks stick out. */
  outer(facet: Facet, pattern: KPattern): boolean;
}
export const keyOf = (s: Slot): string => `${s.orbit} ${s.ord}`;

/** One sticker, one piece: the library's own puzzles, and those drawn here that name their facets the same way. */
export const pieceKind = (slot: (f: Facet, p: KPattern) => Sticker | undefined): Kind => ({
  slot, block: (f, p) => { const s = slot(f, p); return s ? [{ orbit: s.orbit, ord: s.ord }] : []; }, outer: (f, p) => !!slot(f, p),
});
export const libraryKind = pieceKind((f) => (f.orbit ? { orbit: f.orbit, ord: f.ord, ori: f.ori } : undefined));

/** Puzzles whose places are stickers, each a facet with its place's number: the boxes, the Crazy cubes, the 3x3x9. `together` names a block. */
export function placeKind(places: readonly { orbit?: string; ord: number; moves?: boolean }[], together: (i: number) => string, outer: (i: number, p: KPattern) => boolean = () => true): Kind {
  // A place in a group that all look alike (a box's inner sides) has no orbit though it moves: it cannot be followed, so it is left out.
  const slotOf = (i: number): Slot | undefined => { const p = places[i]!; return p.orbit ? { orbit: p.orbit, ord: p.ord } : p.moves ? undefined : { orbit: '', ord: i }; };
  const blocks = new Map<string, number[]>();
  places.forEach((_, i) => { const k = together(i); blocks.set(k, [...(blocks.get(k) ?? []), i]); });
  return {
    slot: (f) => { const s = f.place === undefined ? undefined : slotOf(f.place); return s && { ...s, ori: 0 }; },
    block: (f) => (f.place === undefined ? [] : blocks.get(together(f.place))!.flatMap((i) => slotOf(i) ?? [])),
    outer: (f, p) => f.place !== undefined && !!slotOf(f.place) && outer(f.place, p),
  };
}

/** Where the places of the solved puzzle are after some turns, and back. */
export function follow(turned: KTransformation): { home(now: Slot): Slot; now(home: Slot): Slot } {
  const data = turned.transformationData;
  return {
    home: (s) => { const perm = data[s.orbit]?.permutation; return perm ? { orbit: s.orbit, ord: perm[s.ord]! } : s; },
    now: (s) => { const perm = data[s.orbit]?.permutation; return perm ? { orbit: s.orbit, ord: perm.indexOf(s.ord) } : s; },
  };
}
