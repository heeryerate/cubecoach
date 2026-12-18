/** Turn buttons, in groups. Every entry is one step in the library's notation. */
export interface Turns { main: string[]; wide?: string[]; inner?: string[]; whole?: string[] }

export const GROUPS = ['cubes', 'other', 'pyramids', 'dodecahedra', 'octahedra', 'icosahedra', 'others'] as const;
export type Group = (typeof GROUPS)[number];

/** The one puzzle list, in the order shown. Solve history and notes refer to these ids: never rename one. */
export interface PuzzleType {
  id: string;
  group: Group;
  name: string;
  /** cubing.js puzzle id, or else the cuts that make the shape (cubing.js's puzzle description). */
  model?: string;
  shape?: string;
  /** cubing.js event id for real scrambles. Without one, a scramble is a row of random turns. */
  event?: string;
  /** Which explanation of the notation fits. */
  notation: 'cube' | 'corners' | 'megaminx' | 'square1' | 'shape' | 'clock' | 'loopover' | 'plain';
  /** Left out where the buttons can be read from the puzzle: see sim/turns.ts. */
  turns?: Turns;
  /** `own`: cubing.js has a fast solver for it. `general`: its search finds short solutions. The others retrace. */
  solver?: 'own' | 'general';
  /** The library draws it flat, with all sides already in view. */
  flat?: boolean;
  /** Where the camera starts, in degrees, when the default shows too little. */
  longitude?: number;
}

const FACES = ['U', 'D', 'L', 'R', 'F', 'B'];
const layers = (...patterns: string[]): string[] => patterns.flatMap((p) => FACES.map((f) => p.replace('_', f)));
const LONGITUDE: Partial<Record<Group, number>> = { other: 30, pyramids: 35, octahedra: 30, icosahedra: 30 };
const cube = (n: number, wide: string[], inner: string[], solver?: 'own'): PuzzleType => ({
  id: String(n).repeat(3), group: 'cubes', name: `${n}x${n}`, notation: 'cube',
  model: `${n}x${n}x${n}`, event: String(n).repeat(3),
  turns: { main: FACES, wide, inner, whole: ['x', 'y', 'z'] }, solver,
});
const shape = (id: string, group: Group, name: string, cuts: string, solver?: 'general'): PuzzleType =>
  ({ id, group, name, shape: cuts, notation: 'shape', solver, longitude: LONGITUDE[group] });

export const PUZZLES: readonly PuzzleType[] = [
  cube(2, [], [], 'own'),
  cube(3, layers('_w'), ['M', 'E', 'S'], 'own'),
  cube(4, layers('_w'), layers('2_')),
  cube(5, layers('_w'), [...layers('2_'), '3L', '3D', '3F']),

  { id: 'skewb', group: 'other', name: 'Skewb', event: 'skewb', model: 'skewb', notation: 'corners',
    turns: { main: ['U', 'L', 'R', 'B', 'F', 'D', 'UL', 'UR'] }, solver: 'own' },
  { id: 'square1', group: 'other', name: 'Square-1', event: 'sq1', model: 'square1', notation: 'square1',
    turns: { main: ['(1, 0)', '(0, 1)', '/'] }, flat: true },
  { id: 'redi-cube', group: 'other', name: 'Redi Cube', event: 'redi_cube', model: 'redi_cube', notation: 'corners',
    turns: { main: ['F', 'R', 'B', 'L', 'U', 'UR', 'UL', 'D'], whole: ['x', 'y'] }, flat: true },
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

  { id: 'pyraminx', group: 'pyramids', name: 'Pyraminx', event: 'pyram', model: 'pyraminx', notation: 'corners',
    turns: { main: ['U', 'L', 'R', 'B'], inner: ['u', 'l', 'r', 'b'] }, solver: 'own', longitude: 35 },
  { id: 'master-tetraminx', group: 'pyramids', name: 'Master Tetraminx', event: 'master_tetraminx',
    model: 'master_tetraminx', notation: 'shape', longitude: 35 },
  shape('tetraminx', 'pyramids', "Tetraminx", 't v 0.333333333333333', 'general'),
  shape('pyramorphix', 'pyramids', "Pyramorphix", 't e 0', 'general'),
  shape('master-pyramorphix', 'pyramids', "Master Pyramorphix", 't e 0.866025403784437', 'general'),
  shape('mastermorphix', 'pyramids', "Mastermorphix", 't e 0.346184634065199', 'general'),
  shape('jings-pyraminx', 'pyramids', "Jing's Pyraminx", 't f 0', 'general'),
  shape('master-pyraminx', 'pyramids', "Master Pyraminx", 't v 0 v 1 v 2'),
  shape('professor-pyraminx', 'pyramids', "Professor Pyraminx", 't v -0.2 v 0.6 v 1.4 v 2.2'),
  shape('professor-tetraminx', 'pyramids', "Professor Tetraminx", 't v -0.2 v 0.6 v 1.4'),

  { id: 'megaminx', group: 'dodecahedra', name: 'Megaminx', event: 'minx', model: 'megaminx', notation: 'megaminx',
    turns: { main: ['U', 'F', 'L', 'R', 'BL', 'BR', 'FL', 'FR', 'DL', 'DR', 'B', 'D'], wide: ['R++', 'D++'] }, solver: 'own' },
  { id: 'kilominx', group: 'dodecahedra', name: 'Kilominx', event: 'kilominx', model: 'kilominx', notation: 'shape' },
  { id: 'gigaminx', group: 'dodecahedra', name: 'Gigaminx', model: 'gigaminx', notation: 'shape' },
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

  { id: 'fto', group: 'octahedra', name: 'FTO', event: 'fto', model: 'fto', notation: 'shape', longitude: 30 },
  { id: 'baby-fto', group: 'octahedra', name: 'Baby FTO', event: 'baby_fto', model: 'baby_fto', notation: 'shape',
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

  { id: 'clock', group: 'others', name: 'Clock', event: 'clock', model: 'clock', notation: 'clock',
    turns: { main: ['UR1+', 'DR1+', 'DL1+', 'UL1+', 'U1+', 'R1+', 'D1+', 'L1+', 'ALL1+'], whole: ['y2'] }, flat: true },
  { id: 'loopover', group: 'others', name: 'Loopover', model: 'loopover', notation: 'loopover',
    turns: { main: ['U', '2U', '3U', '4U', '5U', 'R', '2R', '3R', '4R', '5R'] }, flat: true },
  { id: 'triquad', group: 'others', name: 'TriQuad', model: 'tri_quad', notation: 'plain', turns: { main: ['U', 'R'] }, flat: true },
  { id: 'melindas-2x2x2x2', group: 'others', name: "Melinda's 2x2x2x2", model: 'melindas2x2x2x2',
    notation: 'plain', flat: true },
];

export const puzzleById = (id: string): PuzzleType | undefined => PUZZLES.find((p) => p.id === id);
