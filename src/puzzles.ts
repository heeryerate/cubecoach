import { boxTurns, changesShape, KEEPING, MAX_SIDE, type Size } from './sim/box';

/** Turns, in groups. Every entry is one step in the library's notation. */
export interface Turns { main: string[]; wide?: string[]; inner?: string[]; whole?: string[] }

export const GROUPS = ['cubes', 'other', 'shifters', 'boxes', 'pyramids', 'dodecahedra', 'octahedra', 'icosahedra', 'others'] as const;
export type Group = (typeof GROUPS)[number];

/** The one puzzle list, in the order shown. The solve history refers to these ids: never rename one. */
export interface PuzzleType {
  id: string;
  group: Group;
  name: string;
  /** cubing.js puzzle id, or else the cuts that make the shape (cubing.js's puzzle description). */
  model?: string;
  shape?: string;
  /** A box made here, not by cubing.js: see sim/box.ts. Its `model` is its id. */
  box?: Size;
  /** A box that turns can bring out of its shape. It has a twin that `keepsShape`, with an id, and so times, of its own. */
  changesShape?: boolean;
  keepsShape?: boolean;
  /** cubing.js event id for real scrambles. Without one, a scramble is a row of random turns. */
  event?: string;
  /** How many random turns scramble it, where the usual number is too many. */
  scrambleLength?: number;
  /** Left out where the turns can be read from the puzzle: see sim/turns.ts. */
  turns?: Turns;
  /** `own`: cubing.js has a fast solver for it. `general`: its search finds short solutions. The others have no Solve. */
  solver?: 'own' | 'general';
  /** The library draws it flat, with all sides already in view. */
  flat?: boolean;
  /** Where the camera starts, in degrees, when the default shows too little. */
  longitude?: number;
  /** The id of the puzzle this is a variation of: its tile and page say so. */
  variantOf?: string;
}

const FACES = ['U', 'D', 'L', 'R', 'F', 'B'];
const layers = (...patterns: string[]): string[] => patterns.flatMap((p) => FACES.map((f) => p.replace('_', f)));
const LONGITUDE: Partial<Record<Group, number>> = { other: 30, pyramids: 35, octahedra: 30, icosahedra: 30 };
const cube = (n: number, wide: string[], inner: string[], solver?: 'own'): PuzzleType => ({
  id: String(n).repeat(3), group: 'cubes', name: `${n}x${n}`,
  model: `${n}x${n}x${n}`, event: String(n).repeat(3),
  turns: { main: FACES, wide, inner, whole: ['x', 'y', 'z'] }, solver,
});
const shape = (id: string, group: Group, name: string, cuts: string, solver?: 'general'): PuzzleType =>
  ({ id, group, name, shape: cuts, solver, longitude: LONGITUDE[group] });

/** The boxes for which the search found all of 200 random positions in time: `box-search.ts` for those that can lose their shape, the
 *  library's for the others. Every other size tried missed some. */
const SEARCHABLE = /^(1x[12]x\d|1x3x[34]|1x4x[46]|2x2x3)$/;
/** The same for the boxes that keep their shape. */
const SEARCHABLE_KEEPING = /^(1x2x[357]|1x3x\d|1x4x5|1x5x5)$/;
const boxes = new Map<string, PuzzleType>();
/** The box with these sides, smallest first. */
const boxType = (...size: [number, number, number]): PuzzleType => makeBox(size, false);
function makeBox(size: Size, keep: boolean): PuzzleType {
  const name = size.join('x'), id = name + (keep ? KEEPING : '');
  let type = boxes.get(id);
  if (!type) {
    const turns = boxTurns(size, keep), names = turns.main.length + turns.inner!.length;
    type = { id, group: 'boxes', name, model: id, box: size, changesShape: changesShape(size), keepsShape: keep, turns,
      solver: (keep ? SEARCHABLE_KEEPING : SEARCHABLE).test(name) ? 'general' : undefined, longitude: 30,
      ...(size[0] === 1 && size[1] <= 2 ? { scrambleLength: names + 1 } : {}) };
    boxes.set(id, type);
  }
  return type;
}

/** The same box, but one that always stays a box. */
export const keepingShape = (type: PuzzleType): PuzzleType => (type.changesShape ? makeBox(type.box!, true) : type);

/** The puzzle with these sides, in any order: a box, or a cube if they are equal. */
export function idOfSize(...sides: [number, number, number]): string | undefined {
  const [a, b, c] = [...sides].sort((p, q) => p - q) as typeof sides;
  if (a < 1 || c > MAX_SIDE || c === 1) return undefined; // a single block has no turns
  return a === c ? String(a).repeat(3) : `${a}x${b}x${c}`;
}

export const PUZZLES: readonly PuzzleType[] = [
  cube(2, [], [], 'own'),
  cube(3, layers('_w'), ['M', 'E', 'S'], 'own'),
  cube(4, layers('_w'), layers('2_')),
  cube(5, layers('_w'), [...layers('2_'), '3L', '3D', '3F']),
  cube(6, layers('_w', '3_w'), layers('2_', '3_')),
  cube(7, layers('_w', '3_w'), [...layers('2_', '3_'), '4L', '4D', '4F']),

  { id: 'skewb', group: 'other', name: 'Skewb', event: 'skewb', model: 'skewb',
    turns: { main: ['U', 'L', 'R', 'B', 'F', 'D', 'UL', 'UR'] }, solver: 'own' },
  { id: 'redi-cube', group: 'other', name: 'Redi Cube', event: 'redi_cube', model: 'redi_cube-solid', // its form is made here: see sim/redi.ts
    turns: { main: ['F', 'R', 'B', 'L', 'U', 'UR', 'UL', 'D'], whole: ['x', 'y'] }, longitude: 30 },
  { id: 'void-cube', group: 'other', name: 'Void Cube', event: '333', model: 'void_cube', // a 3x3x3 without centres: see sim/void.ts
    turns: { main: FACES, inner: ['M', 'E', 'S'] }, solver: 'own', longitude: 30 },
  { id: 'arrow-cube', group: 'other', name: 'Arrow Cube', event: '333', model: 'arrow_cube_3', // an arrow on every sticker: see sim/arrows.ts
    turns: { main: FACES, inner: ['M', 'E', 'S'] }, solver: 'own', longitude: 30 },
  { id: 'arrow-4x4', group: 'other', name: '4x4 Arrow Cube', event: '444', model: 'arrow_cube_4', turns: { main: FACES, inner: layers('2_') }, longitude: 30 },
  { id: 'cubic-3x3x9', group: 'other', name: '3x3x9 Cube', model: 'cubic-3x3x9', // nine thin layers, as high as wide: see sim/slabs.ts
    turns: { main: FACES, inner: ['M', 'E', 'S', 'u', '2u', '3u', '4u', '5d', '4d', '3d', '2d', 'd'] }, longitude: 30 },
  // A circle on every face, whose parts move as if a layer deeper: see sim/crazy.ts.
  { id: 'crazy-3x3', group: 'other', name: 'Crazy 3x3', model: 'crazy_3x3', turns: { main: FACES, inner: ['M', 'E', 'S'], whole: ['x', 'y', 'z'] }, longitude: 30 },
  { id: 'crazy-4x4', group: 'other', name: 'Crazy 4x4', model: 'crazy_4x4', turns: { main: FACES, inner: layers('2_'), whole: ['x', 'y', 'z'] }, longitude: 30 },
  shape('master-skewb', 'other', "Master Skewb", 'c v 0.275'),
  shape('professor-skewb', 'other', "Professor Skewb", 'c v 0 v 0.38'),
  shape('dino-cube', 'other', "Dino Cube", 'c v 0.577350269189626', 'general'),
  shape('helicopter-cube', 'other', "Helicopter Cube", 'c e 0.707106781186547'),
  shape('curvy-copter', 'other', "Curvy Copter", 'c e 0.83'),
  shape('compy-cube', 'other', "Compy Cube", 'c v 0.915641442663986'),
  shape('little-chop', 'other', "Little Chop", 'c e 0'),
  shape('2x2-dino', 'other', "2x2 + Dino", 'c f 0 v 0.577350269189626'),
  shape('2x2-little-chop', 'other', "2x2 + Little Chop", 'c f 0 e 0'),
  shape('dino-little-chop', 'other', "Dino + Little Chop", 'c v 0.577350269189626 e 0'),
  shape('2x2-dino-little-chop', 'other', "2x2 + Dino + Little Chop", 'c f 0 v 0.577350269189626 e 0'),

  // Cubes, or an egg, when solved, but not after every turn.
  { id: 'square1', group: 'shifters', name: 'Square-1', event: 'sq1', model: 'square1-solid', // its form is made here: see sim/square1.ts
    turns: { main: ['(1, 0)', '(0, 1)', 'E', '/'] }, longitude: 30 },
  { id: 'mirror-cube', group: 'shifters', name: 'Mirror Cube', event: '333', model: 'mirror_cube_3', // a 3x3x3 of unlike sizes: see sim/mirror.ts
    turns: { main: FACES, inner: ['M', 'E', 'S'] }, solver: 'own', longitude: 30 },
  { id: 'mirror-4x4', group: 'shifters', name: '4x4 Mirror Cube', event: '444', model: 'mirror_cube_4', turns: { main: FACES, inner: layers('2_') }, longitude: 30 },
  { id: 'gear-cube', group: 'shifters', name: 'Gear Cube', model: 'gear_cube', turns: { main: FACES }, solver: 'general', longitude: 30 }, // see sim/gear.ts
  { id: 'egg-skewb', group: 'shifters', name: 'Egg Skewb', event: 'skewb', model: 'egg_skewb', // a Skewb in an egg, all one colour: see sim/egg.ts
    turns: { main: ['U', 'L', 'R', 'B', 'F', 'D', 'UL', 'UR'] }, solver: 'own', variantOf: 'skewb', longitude: 30 },
  { id: 'mastermorphix-3x3', group: 'shifters', name: 'Mastermorphix', event: '333', model: 'mastermorphix_3', // a 3x3 as a bulging tetrahedron: see sim/morphix.ts
    turns: { main: FACES, inner: ['M', 'E', 'S'] }, solver: 'own', variantOf: 'arrow-cube', longitude: 30 },

  // Any other size has a page too: see puzzleById.
  boxType(1, 3, 3), boxType(2, 2, 3), boxType(2, 2, 4), boxType(2, 3, 3), boxType(2, 3, 4),
  boxType(2, 4, 4), boxType(2, 4, 6), boxType(3, 3, 4), boxType(3, 3, 7), boxType(3, 4, 5), boxType(4, 4, 5),

  { id: 'pyraminx', group: 'pyramids', name: 'Pyraminx', event: 'pyram', model: 'pyraminx',
    turns: { main: ['U', 'L', 'R', 'B'], inner: ['u', 'l', 'r', 'b'] }, solver: 'own', longitude: 35 },
  { id: 'master-tetraminx', group: 'pyramids', name: 'Master Tetraminx', event: 'master_tetraminx',
    model: 'master_tetraminx', longitude: 35 },
  shape('tetraminx', 'pyramids', "Tetraminx", 't v 0.333333333333333', 'general'),
  shape('pyramorphix', 'pyramids', "Pyramorphix", 't e 0', 'general'),
  shape('master-pyramorphix', 'pyramids', "Master Pyramorphix", 't e 0.866025403784437', 'general'),
  shape('mastermorphix', 'pyramids', "Flatmorphix", 't e 0.346184634065199', 'general'), // flat faces, as the library cuts it; the id stays, for its times
  shape('jings-pyraminx', 'pyramids', "Jing's Pyraminx", 't f 0', 'general'),
  shape('master-pyraminx', 'pyramids', "Master Pyraminx", 't v 0 v 1 v 2'),
  shape('professor-pyraminx', 'pyramids', "Professor Pyraminx", 't v -0.2 v 0.6 v 1.4 v 2.2'),
  shape('professor-tetraminx', 'pyramids', "Professor Tetraminx", 't v -0.2 v 0.6 v 1.4'),

  { id: 'megaminx', group: 'dodecahedra', name: 'Megaminx', event: 'minx', model: 'megaminx',
    turns: { main: ['U', 'F', 'L', 'R', 'BL', 'BR', 'FL', 'FR', 'DL', 'DR', 'B', 'D'], wide: ['R++', 'D++'] }, solver: 'own' },
  { id: 'kilominx', group: 'dodecahedra', name: 'Kilominx', event: 'kilominx', model: 'kilominx' },
  { id: 'gigaminx', group: 'dodecahedra', name: 'Gigaminx', model: 'gigaminx' },
  shape('pyraminx-crystal', 'dodecahedra', "Pyraminx Crystal", 'd f 0.447213595499989'),
  shape('pentultimate', 'dodecahedra', "Pentultimate", 'd f 0'),
  shape('master-pentultimate', 'dodecahedra', "Master Pentultimate", 'd f 0.1'),
  shape('elite-pentultimate', 'dodecahedra', "Elite Pentultimate", 'd f 0 f 0.145905'),
  shape('starminx', 'dodecahedra', "Starminx", 'd v 0.937962370425399'),
  shape('starminx-2', 'dodecahedra', "Starminx 2", 'd f 0.23606797749979'),
  shape('starminx-combo', 'dodecahedra', "Starminx Combo", 'd f 0.23606797749979 v 0.937962370425399'),
  shape('chopasaurus', 'dodecahedra', "Chopasaurus", 'd v 0'),
  shape('big-chop', 'dodecahedra', "Big Chop", 'd e 0'),
  shape('megaminx-chopasaurus', 'dodecahedra', "Megaminx + Chopasaurus", 'd f 0.61803398875 v 0'),

  { id: 'fto', group: 'octahedra', name: 'FTO', event: 'fto', model: 'fto', longitude: 30 },
  { id: 'baby-fto', group: 'octahedra', name: 'Baby FTO', event: 'baby_fto', model: 'baby_fto',
    solver: 'general', longitude: 30 },
  shape('master-fto', 'octahedra', "Master FTO", 'o f 0.5 f 0'),
  shape('skewb-diamond', 'octahedra', "Skewb Diamond", 'o f 0', 'general'),
  shape('christophers-jewel', 'octahedra', "Christopher's Jewel", 'o v 0.577350269189626'),
  shape('octastar', 'octahedra', "Octastar", 'o e 0'),
  shape('trajbers-octahedron', 'octahedra', "Trajber's Octahedron", 'o v 0.433012701892219'),

  shape('radio-chop', 'icosahedra', "Radio Chop", 'i f 0'),
  shape('icosamate', 'icosahedra', "Icosamate", 'i v 0'),
  shape('icosaminx', 'icosahedra', "Icosaminx", 'i v 0.73'),
  shape('eitans-star', 'icosahedra', "Eitan's Star", 'i f 0.61803398874989'),
  shape('redicosahedron', 'icosahedra', "Redicosahedron", 'i v 0.794654472291766'),
  shape('redicosahedron-with-centers', 'icosahedra', "Redicosahedron with Centers", 'i v 0.84'),
  shape('astrominx', 'icosahedra', "Astrominx", 'i v 0.18759247376021'),
  shape('astrominx-big-chop', 'icosahedra', "Astrominx + Big Chop", 'i v 0.18759247376021 e 0'),

  { id: 'clock', group: 'others', name: 'Clock', event: 'clock', model: 'clock',
    turns: { main: ['UR1+', 'DR1+', 'DL1+', 'UL1+', 'U1+', 'R1+', 'D1+', 'L1+', 'ALL1+'], whole: ['y2'] }, flat: true },
  { id: 'loopover', group: 'others', name: 'Loopover', model: 'loopover',
    turns: { main: ['U', '2U', '3U', '4U', '5U', 'R', '2R', '3R', '4R', '5R'] }, flat: true },
];

/** A listed puzzle, or a box of any size up to 7, or the twin of one that keeps its shape. */
export function puzzleById(id: string): PuzzleType | undefined {
  if (id.endsWith(KEEPING)) {
    const type = puzzleById(id.slice(0, -KEEPING.length));
    return type?.changesShape && !type.keepsShape ? keepingShape(type) : undefined;
  }
  const listed = PUZZLES.find((p) => p.id === id);
  if (listed || !/^\d+x\d+x\d+$/.test(id)) return listed;
  const size = id.split('x').map(Number) as [number, number, number];
  return idOfSize(...size) === id ? boxType(...size) : undefined;
}
