import type { KPuzzle } from 'cubing/kpuzzle';
import type { PuzzleGeometry } from 'cubing/puzzle-geometry';
import type { PuzzleType } from '../puzzles';
import { arrowCube } from './arrows';
import { box } from './box';
import { crazyCube } from './crazy';
import { eggSkewb } from './egg';
import { mastermorphix } from './morphix';
import { gearCube } from './gear';
import { mirrorCube } from './mirror';
import { redi } from './redi';
import { slabCube } from './slabs';
import { square1 } from './square1';
import { voidCube } from './void';

const built = new Map<string, Promise<KPuzzle>>();

/** The puzzle's pieces and moves. Shapes are built as the library's player builds them, so both agree on every name. */
export function kpuzzleFor(type: PuzzleType): Promise<KPuzzle> {
  let k = built.get(type.id);
  if (!k) {
    k = type.model ? fromLibrary(type) : fromShape(type.id, type.shape!);
    k.catch(() => built.delete(type.id)); // let a failed download be retried
    built.set(type.id, k);
  }
  return k;
}

/** Boxes, and the forms of Square-1, Redi Cube, Void Cube, the Mirror Cubes, the Arrow Cubes and the Egg Skewb, and the whole Gear Cube and 3x3x9 Cube, are made here. They join the library's own table, where its player looks them up. */
async function loaderOf(type: PuzzleType) {
  const { puzzles } = await import('cubing/puzzles');
  if (type.box) puzzles[type.model!] ??= box(type.box, type.keepsShape);
  if (type.id === 'square1') puzzles[type.model!] ??= square1(puzzles['square1']!);
  if (type.id === 'redi-cube') puzzles[type.model!] ??= redi(puzzles['redi_cube']!);
  if (type.id === 'void-cube') puzzles[type.model!] ??= voidCube(puzzles['3x3x3']!);
  if (type.id === 'mirror-cube') puzzles[type.model!] ??= mirrorCube(puzzles['3x3x3']!, 3);
  if (type.id === 'mirror-4x4') puzzles[type.model!] ??= mirrorCube(puzzles['4x4x4']!, 4);
  if (type.id === 'arrow-cube') puzzles[type.model!] ??= arrowCube(puzzles['3x3x3']!, 3);
  if (type.id === 'arrow-4x4') puzzles[type.model!] ??= arrowCube(puzzles['4x4x4']!, 4);
  if (type.id === 'crazy-3x3') puzzles[type.model!] ??= crazyCube(3);
  if (type.id === 'crazy-4x4') puzzles[type.model!] ??= crazyCube(4);
  if (type.id === 'egg-skewb') puzzles[type.model!] ??= eggSkewb(puzzles['skewb']!);
  if (type.id === 'mastermorphix-3x3') puzzles[type.model!] ??= mastermorphix(puzzles['arrow_cube_3'] ??= arrowCube(puzzles['3x3x3']!, 3), puzzles['3x3x3']!);
  if (type.id === 'gear-cube') puzzles[type.model!] ??= gearCube();
  if (type.id === 'cubic-3x3x9') puzzles[type.model!] ??= slabCube();
  return puzzles[type.model!]!;
}

async function fromLibrary(type: PuzzleType): Promise<KPuzzle> {
  return (await loaderOf(type)).kpuzzle();
}

/** The puzzle's form in space, as the player draws it. */
export async function geometryFor(type: PuzzleType): Promise<PuzzleGeometry> {
  if (!type.model) return cut(await import('cubing/puzzle-geometry'), type.shape!);
  const loader = await loaderOf(type);
  if (!loader.pg) throw new Error(`no geometry for ${type.id}`);
  return loader.pg();
}

const cut = (geometry: typeof import('cubing/puzzle-geometry'), shape: string): PuzzleGeometry =>
  geometry.getPuzzleGeometryByDesc(shape, { allMoves: true, orientCenters: true, addRotations: true });

async function fromShape(name: string, shape: string): Promise<KPuzzle> {
  const [geometry, { KPuzzle }] = await Promise.all([import('cubing/puzzle-geometry'), import('cubing/kpuzzle')]);
  const pg = cut(geometry, shape);
  const definition = pg.getKPuzzleDefinition(true);
  definition.name = name;
  const notation = new geometry.ExperimentalPGNotation(pg, pg.getOrbitsDef(true));
  return new KPuzzle(notation.remapKPuzzleDefinition(definition), { experimentalPGNotation: notation });
}
