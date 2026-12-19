import type { KPattern, KPuzzle, KPuzzleDefinition } from 'cubing/kpuzzle';
import type { PuzzleLoader } from 'cubing/puzzles';
import { about, blocks, cross, sum, WAYS } from './blocks';
import { emptyGeometry } from './box';
import type { Vec } from './drag';

// Void Cube: a 3x3x3 without centres, so that one can look through it from every side.

/** A side of the block at a place. Blocks are a third of the cube wide. */
function square(face: string, slot: string): Vec[] {
  const n = WAYS[face]!, u: Vec = [n[1], n[2], n[0]], t = cross(n, u), third = 1 / 3;
  const middle = [...slot].map((f): [Vec, number] => [WAYS[f]!, 2 / 3]);
  return [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([a, b]) => sum(...middle, [n, third], [u, a! * third], [t, b! * third]));
}
const quarter = (sides: Record<string, string>) => Object.fromEntries(Object.entries(sides).map(([turn, side]) => [turn, about(side, Math.PI / 2)]));

export const { sides: voidSides, solid: voidSolid, motionOf } = blocks({
  outline: square,
  walls: (_, slot) => Object.keys(WAYS).filter((face) => !slot.includes(face)).map((face) => square(face, slot)),
  turns: quarter({ U: 'U', D: 'D', L: 'L', R: 'R', F: 'F', B: 'B', M: 'L', E: 'D', S: 'F' }),
});

const CENTERS = 'CENTERS';
/** Without the centres, whatever looks solved is solved. */
function withoutCenters({ definition }: KPuzzle): KPuzzleDefinition {
  const less = <T>(of: Record<string, T>): Record<string, T> => Object.fromEntries(Object.entries(of).filter(([orbit]) => orbit !== CENTERS));
  return {
    ...definition,
    name: 'void_cube',
    orbits: definition.orbits.filter((o) => o.orbitName !== CENTERS),
    defaultPattern: less(definition.defaultPattern),
    moves: Object.fromEntries(Object.entries(definition.moves).map(([name, change]) => [name, less(change)])),
  };
}

/** Whether it takes an odd number of swaps to bring these home. */
function odd(pieces: readonly number[]): boolean {
  let swaps = 0;
  pieces.forEach((p, i) => { for (let j = 0; j < i; j++) if (pieces[j]! > p) swaps++; });
  return swaps % 2 === 1;
}

/**
 * Solves it as a 3x3x3 with its centres at home. A turn of a middle layer swaps edges but no corners, which no turn of a side can undo, so a 3x3x3
 * solver would find no way. One more such turn puts that right.
 */
export async function solveVoid(pattern: KPattern, solve333: (pattern: KPattern) => Promise<{ toString(): string }>): Promise<string> {
  const parity = odd(pattern.patternData['EDGES']!.pieces) !== odd(pattern.patternData['CORNERS']!.pieces);
  const { patternData } = parity ? pattern.applyMove('M') : pattern;
  const [{ puzzles }, { KPattern }] = await Promise.all([import('cubing/puzzles'), import('cubing/kpuzzle')]);
  const cube = await puzzles['3x3x3']!.kpuzzle();
  const found = await solve333(new KPattern(cube, { ...patternData, [CENTERS]: cube.defaultPattern().patternData[CENTERS]! }));
  return `${parity ? 'M ' : ''}${found}`;
}

/** The library's entry for it, with a form drawn by ui/box-view.ts. */
export function voidCube(cube: PuzzleLoader) {
  let made: Promise<KPuzzle> | undefined;
  const kpuzzle = () => made ??= Promise.all([cube.kpuzzle(), import('cubing/kpuzzle')]).then(([k, { KPuzzle }]) => new KPuzzle(withoutCenters(k)));
  return {
    id: 'void_cube',
    fullName: 'Void Cube',
    kpuzzle,
    pg: async () => emptyGeometry((await kpuzzle()).definition),
    svg: async (): Promise<string> => { throw new Error('a Void Cube has no flat drawing'); },
  };
}
