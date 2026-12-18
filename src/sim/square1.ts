import type { KPattern, KPuzzle } from 'cubing/kpuzzle';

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
export function canSlice(pattern: KPattern): boolean {
  let glued = corners.get(pattern.kpuzzle);
  if (!glued) {
    const solved = pattern.kpuzzle.defaultPattern();
    glued = new Set([0, 3, 6, 9].flatMap((k) =>
      [...acrossCut(solved.applyAlg(`(${2 + k}, 0)`)).slice(0, 2), ...acrossCut(solved.applyAlg(`(0, ${1 + k})`)).slice(2)]));
    corners.set(pattern.kpuzzle, glued);
  }
  return !acrossCut(pattern).some((pair) => glued.has(pair));
}
