import type { KPattern } from 'cubing/kpuzzle';
import type { Move } from 'cubing/alg';
import type { TwistyPlayer } from 'cubing/twisty';
import { boxModel, COLORS, corners, look, NOTHING, PLASTIC, type Size } from '../sim/box';
import type { Vec } from '../sim/drag';
import type { Motion } from '../sim/blocks';
import { crazySides, cutsFor, motionOf as crazyMotion } from '../sim/crazy';
import { eggSides, motionOf as eggMotion } from '../sim/egg';
import { morphixSides, motionOf as morphixMotion } from '../sim/morphix';
import { gearParts } from '../sim/gear';
import { mirrorSides, motionOf as mirrorMotion } from '../sim/mirror';
import { motionOf as rediMotion, rediSides } from '../sim/redi';
import { motionOf as slabMotion, slabSides } from '../sim/slabs';
import { motionOf, square1Sides } from '../sim/square1';
import { motionOf as voidMotion, voidSides } from '../sim/void';
import { arrowSides, motionOf as arrowMotion } from '../sim/arrows';

/** What the player says on every frame: the position before the turns under way, and how far those are. */
interface Position { pattern: KPattern; movesInProgress: { move: Move; direction: number; fraction: number }[] }

const STICKER = .843; // of the width of a block, as the library draws its cubes
const BARE = '#2c302f'; // plastic that comes into sight, a little lighter than the edges, so that single blocks can be told apart
const EDGE = .027, LIFT = .0015; // Square-1, Redi Cube and Void Cube: how far stickers stay from the edges of a block, and above it

/** One side to draw: its outline in black, and on it a sticker or bare plastic. Both anticlockwise seen from outside. */
interface Side { outline: readonly Vec[]; sticker: readonly Vec[]; color: string; /** A point that sees all of the outline, where its first does not. */ middle?: Vec;
  /** Its sticker shines: this is the way it faces, on which its colour depends. */ shine?: Vec;
  /** The metal that shines, silver if none: the share of red, green and blue it gives back. */ tint?: readonly number[];
  /** Drawn in black on the sticker, each anticlockwise seen from outside and convex. */ marks?: readonly Vec[][] }
/** A puzzle that the library cannot draw. Turns go by the library's name, without the amount; '' is none. */
export interface Drawing {
  /** The sides in sight, in groups that move alike during a turn. Of a group's motions the last is made first. Those that stay have none. */
  parts(pattern: KPattern, turn: string): { sides: Side[]; motions: Motion[] }[];
}
/** What stays, and what makes the one motion. */
const twoParts = (rest: Side[], turning: Side[], motion: Motion | undefined) => [{ sides: rest, motions: [] }, ...(motion ? [{ sides: turning, motions: [motion] }] : [])];

export function boxDrawing(size: Size, keep: boolean): Drawing {
  const model = boxModel(size, keep);
  return {
    parts(pattern, turn) {
      const shown = look(model, pattern), motion = model.motions.get(turn);
      const of = (moving: boolean): Side[] => {
        const chosen = (cell: Vec) => !!motion?.moves(cell) === moving;
        return model.places.flatMap((p, i) => {
          const now = shown[i]!;
          if (now === NOTHING || !chosen(p.cell)) return [];
          if (p.beyond !== undefined && shown[p.beyond] !== NOTHING && chosen(model.places[p.beyond]!.cell)) return []; // against another block
          return [{ outline: corners(model, p), sticker: corners(model, p, STICKER, .012), color: now === PLASTIC ? BARE : COLORS[now]! }];
        });
      };
      const face = motion?.face;
      return twoParts(of(false), of(true), face && { axis: [0, 1, 2].map((i) => (i === face.axis ? face.sign : 0)) as unknown as Vec, angle: Math.PI / 2 });
    },
  };
}

/** The outline moved inwards by the same distance everywhere, and raised a little. */
function inset(outline: readonly Vec[], normal: Vec, by = EDGE): Vec[] {
  const inwards = (a: Vec, b: Vec): Vec => { // across the line from a to b
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]] as const, l = Math.hypot(...d);
    return [(normal[1] * d[2] - normal[2] * d[1]) / l, (normal[2] * d[0] - normal[0] * d[2]) / l, (normal[0] * d[1] - normal[1] * d[0]) / l];
  };
  return outline.map((p, i) => {
    const one = inwards(outline.at(i - 1)!, p), two = inwards(p, outline[(i + 1) % outline.length]!), both = 1 + one.reduce((n, o, k) => n + o * two[k]!, 0);
    return p.map((n, k) => n + (one[k]! + two[k]!) * by / both + normal[k]! * LIFT) as unknown as Vec;
  });
}
const colorOf = (shows: number) => (shows === PLASTIC ? BARE : COLORS[shows]!);

/** For puzzles whose blocks are made as a list of sides. */
const blocks = (sidesOf: typeof square1Sides, motion: (turn: string, pattern: KPattern) => Motion | undefined): Drawing => ({
  parts(pattern, turn) {
    const rest: Side[] = [], turning: Side[] = [];
    for (const { outline, normal, shows, turns } of sidesOf(pattern)) {
      (turns.includes(turn) ? turning : rest).push({ outline, sticker: inset(outline, normal), color: colorOf(shows) });
    }
    return twoParts(rest, turning, motion(turn, pattern));
  },
});
export const square1Drawing = blocks(square1Sides, motionOf), rediDrawing = blocks(rediSides, rediMotion), voidDrawing = blocks(voidSides, voidMotion);
export const slabDrawing: Drawing = {
  parts(pattern, turn) {
    const sides = slabSides(pattern, turn), of = (moving: boolean) => sides.filter((s) => s.turning === moving).map(({ outline, sticker, shows }): Side => ({ outline, sticker, color: colorOf(shows) }));
    return twoParts(of(false), of(true), slabMotion(turn));
  },
};
/** `edge` is how far the silver stays from the edges of a block. */
export const mirrorDrawing = (edge: number): Drawing => ({
  parts(pattern, turn) {
    const all = mirrorSides(pattern), of = (moving: boolean) => all.filter((s) => s.turns.includes(turn) === moving).map(({ outline, normal, shows }): Side =>
      ({ outline, sticker: inset(outline, normal, edge), color: BARE, shine: shows === PLASTIC ? undefined : normal }));
    return twoParts(of(false), of(true), mirrorMotion(turn));
  },
});
/** A circle on every face: each part in black wedges, the colour on them inset; and black across the cut while a layer turns. */
export const crazyDrawing: Drawing = {
  parts(pattern, turn) {
    const all = crazySides(pattern, turn), cuts = cutsFor(pattern, turn), black = (outline: Vec[]): Side => ({ outline, sticker: [], color: BARE });
    const of = (moving: boolean) => [...all.filter((s) => s.turning === moving).flatMap(({ pieces, shows }) =>
      pieces.map(({ outline, sticker }): Side => ({ outline, sticker, color: colorOf(shows) }))), ...(moving ? cuts.moving : cuts.staying).map(black)];
    return twoParts(of(false), of(true), crazyMotion(turn, pattern));
  },
};
/** One colour, gold, over black that shows in the grooves and inside. */
export const eggDrawing: Drawing = {
  parts(pattern, turn) {
    const all = eggSides(pattern), of = (moving: boolean) => all.filter((s) => s.turns.includes(turn) === moving).map(({ outline, normal, sticker, silver }): Side =>
      ({ outline, sticker: silver, color: BARE, shine: sticker ? normal : undefined, tint: GOLD }));
    return twoParts(of(false), of(true), eggMotion(turn, pattern));
  },
};
/** A colour as a cut through the piece shows it, darker than its outside. */
const darker = (hex: string) => `#${[1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * .72).toString(16).padStart(2, '0')).join('')}`;
/** The Mastermorphix: its shell in its four colours over black, its cuts in darker ones. */
export const morphixDrawing: Drawing = {
  parts(pattern, turn) {
    const all = morphixSides(pattern), of = (moving: boolean) => all.filter((s) => s.turns.includes(turn) === moving).map(({ outline, sticker, colour, shell }): Side =>
      ({ outline, sticker, color: shell ? COLORS[colour]! : darker(COLORS[colour]!) }));
    return twoParts(of(false), of(true), morphixMotion(turn, pattern));
  },
};
/** The arrow on a sticker: a shaft and a head, `size` times half the block's width long either way from its middle. */
function arrowMarks(outline: readonly Vec[], normal: Vec, way: Vec, size: number): Vec[][] {
  const middle = [0, 1, 2].map((i) => outline.reduce((n, p) => n + p[i]!, 0) / outline.length);
  const half = Math.hypot(...[0, 1, 2].map((i) => outline[0]![i]! - outline[1]![i]!)) / 2 * size;
  const across: Vec = [normal[1] * way[2] - normal[2] * way[1], normal[2] * way[0] - normal[0] * way[2], normal[0] * way[1] - normal[1] * way[0]]; // a quarter anticlockwise from `way`
  const at = (along: number, side: number): Vec => [0, 1, 2].map((i) => middle[i]! + half * (along * way[i]! + side * across[i]!) + normal[i]! * 2 * LIFT) as unknown as Vec;
  return [[at(-.95, -.22), at(.1, -.22), at(.1, .22), at(-.95, .22)], [at(.1, -.6), at(.95, 0), at(.1, .6)]];
}
/** `edge` is how far the sticker stays from the edges of a block. */
export const arrowDrawing = (edge: number): Drawing => ({
  parts(pattern, turn) {
    const all = arrowSides(pattern), of = (moving: boolean) => all.filter((s) => s.turns.includes(turn) === moving).map(({ outline, normal, shows, arrow }): Side =>
      ({ outline, sticker: inset(outline, normal, edge), color: colorOf(shows), marks: arrow && arrowMarks(outline, normal, arrow, .6) }));
    return twoParts(of(false), of(true), arrowMotion(turn));
  },
});
/** Silver, lit from above and a little from the front left. No two of the six ways look alike. */
const silver = ({ x, y, z }: { x: number; y: number; z: number }, tint: readonly number[] = [.97, .98, 1]) => tint.map((share) => Math.min(1, share * (.76 + .2 * y + .07 * z - .1 * x)));
/** The Egg Skewb's gold (the user's wish, 2026-12-24). */
const GOLD = [1.08, .78, .26];
const FINE = .011; // the teeth of the Gear Cube are narrow
export const gearDrawing: Drawing = {
  parts: (pattern, turn) => gearParts(pattern, turn).map(({ sides, motions }) => ({ motions, sides: sides.map(({ outline, centre, normal, shows, middle, sticker }) =>
    // The walls inside are so narrow that an even margin would go beyond their ends.
    ({ outline, sticker: sticker ? inset(outline, normal, FINE) : outline.map((p) => p.map((n, k) => n + (centre[k]! - n) * .12 + normal[k]! * LIFT) as unknown as Vec), color: colorOf(shows), middle })) })),
};

/**
 * Draws a puzzle inside the library's player, which itself can only recolour a fixed shape. The player keeps its two views, its
 * camera and its clock: only the 3D object in its scene is replaced.
 */
export async function drawOwn(player: TwistyPlayer, drawing: Drawing, signal: AbortSignal): Promise<void> {
  const [{ Mesh }, { BufferGeometry }, { BufferAttribute }, { MeshBasicMaterial }, { Vector3 }, { Quaternion }] = await Promise.all([
    import('three/src/objects/Mesh.js'), import('three/src/core/BufferGeometry.js'), import('three/src/core/BufferAttribute.js'),
    import('three/src/materials/MeshBasicMaterial.js'), import('three/src/math/Vector3.js'), import('three/src/math/Quaternion.js')]);
  const scene = await player.experimentalCurrentThreeJSPuzzleObject() as any;
  if (signal.aborted) return;
  const material = new MeshBasicMaterial({ vertexColors: true });
  const meshes: InstanceType<typeof Mesh>[] = [];
  /** The stickers that shine: where their corners are in the list of colours. */
  const shining = new Map<InstanceType<typeof Mesh>, { from: number; to: number; way: Vec; tint?: readonly number[] }[]>();
  for (const old of scene.children) old.visible = false;
  signal.addEventListener('abort', () => { for (const m of meshes) m.geometry.dispose(); material.dispose(); });

  function fill(mesh: InstanceType<typeof Mesh>, sides: Side[]): void {
    const points: number[] = [], colors: number[] = [], shines: { from: number; to: number; way: Vec; tint?: readonly number[] }[] = [];
    const paint = (at: readonly Vec[], color: string, middle?: Vec) => {
      const rgb = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16) / 255);
      const around = middle ? [middle, ...at, at[0]!] : at;
      for (let i = 2; i < around.length; i++) for (const p of [around[0]!, around[i - 1]!, around[i]!]) { points.push(...p); colors.push(...rgb); }
    };
    for (const { outline, sticker, color, middle, shine, tint, marks } of sides) {
      paint(outline, '#000000', middle);
      const from = points.length / 3;
      paint(sticker, color, middle && middle.map((n) => n * (1 + LIFT / Math.hypot(...middle))) as unknown as Vec);
      if (shine) shines.push({ from, to: points.length / 3, way: shine, tint });
      for (const mark of marks ?? []) paint(mark, '#151515');
    }
    shining.set(mesh, shines);
    mesh.geometry.dispose();
    mesh.geometry = new BufferGeometry();
    mesh.geometry.setAttribute('position', new BufferAttribute(new Float32Array(points), 3));
    mesh.geometry.setAttribute('color', new BufferAttribute(new Float32Array(colors), 3));
    mesh.visible = points.length > 0;
  }

  /** Gives what shines the colour for the way it faces now. */
  function light(mesh: InstanceType<typeof Mesh>): void {
    const all = shining.get(mesh)!, colors = mesh.geometry.getAttribute('color');
    for (const { from, to, way, tint } of all) {
      const [r, g, b] = silver(new Vector3(...way).applyQuaternion(mesh.quaternion), tint) as [number, number, number];
      for (let i = from; i < to; i++) colors.setXYZ(i, r, g, b);
    }
    if (all.length) colors.needsUpdate = true;
  }

  let drawn: { pattern: KPattern; turn: string; motions: Motion[][] } | undefined;
  const show = ({ pattern, movesInProgress: [now] }: Position) => {
    const turn = now ? now.move.modified({ amount: 1 }).toString() : '';
    if (!drawn || drawn.turn !== turn || !drawn.pattern.isIdentical(pattern)) {
      const parts = drawing.parts(pattern, turn);
      while (meshes.length < parts.length) {
        const mesh = new Mesh(new BufferGeometry(), material);
        meshes.push(mesh);
        scene.add(mesh);
      }
      meshes.forEach((mesh, i) => fill(mesh, parts[i]?.sides ?? []));
      drawn = { pattern, turn, motions: parts.map((p) => p.motions) };
    }
    const far = now ? scene.ease(now.fraction) * now.direction * now.move.amount : 0;
    drawn.motions.forEach((motions, i) => {
      const { quaternion } = meshes[i]!;
      quaternion.identity();
      for (const { axis, angle } of motions) quaternion.multiply(new Quaternion().setFromAxisAngle(new Vector3(...axis), -far * angle));
      light(meshes[i]!);
    });
  };
  scene.onPositionChange = (p: Position) => { show(p); scene.scheduleRenderCallback(); };
  scene.onPositionChange(await player.experimentalModel.legacyPosition.get());
}
