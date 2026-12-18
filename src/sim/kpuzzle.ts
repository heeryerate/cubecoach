import type { KPuzzle } from 'cubing/kpuzzle';
import type { PuzzleType } from '../puzzles';

const built = new Map<string, Promise<KPuzzle>>();

/** The puzzle's pieces and moves. Shapes are built as the library's player builds them, so both agree on every name. */
export function kpuzzleFor(type: PuzzleType): Promise<KPuzzle> {
  let k = built.get(type.id);
  if (!k) {
    k = type.model ? fromLibrary(type.model) : fromShape(type.id, type.shape!);
    k.catch(() => built.delete(type.id)); // let a failed download be retried
    built.set(type.id, k);
  }
  return k;
}

async function fromLibrary(model: string): Promise<KPuzzle> {
  return (await import('cubing/puzzles')).puzzles[model]!.kpuzzle();
}

async function fromShape(name: string, shape: string): Promise<KPuzzle> {
  const [geometry, { KPuzzle }] = await Promise.all([import('cubing/puzzle-geometry'), import('cubing/kpuzzle')]);
  const pg = geometry.getPuzzleGeometryByDesc(shape, { allMoves: true, orientCenters: true, addRotations: true });
  const definition = pg.getKPuzzleDefinition(true);
  definition.name = name;
  const notation = new geometry.ExperimentalPGNotation(pg, pg.getOrbitsDef(true));
  return new KPuzzle(notation.remapKPuzzleDefinition(definition), { experimentalPGNotation: notation });
}
