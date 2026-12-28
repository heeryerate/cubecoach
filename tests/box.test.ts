// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { idOfSize, keepingShape, puzzleById } from '../src/puzzles';
import { box, boxModel, boxSolid, boxTurns, canTurn, changesShape, COLORS, groupsNow, look, MAX_SIDE, NOTHING, PLASTIC, type Size } from '../src/sim/box';
import { arrowsFor, facetAt, type Vec } from '../src/sim/drag';
import { kpuzzleFor } from '../src/sim/kpuzzle';
import { searchBox } from '../src/sim/box-search';
import { fresh, invert, retrace } from '../src/sim/session';
import { isSolved, solve } from '../src/sim/solve';
import { halfTurns, randomBoxTurns } from '../src/sim/turns';

const sizes: Size[] = [];
for (let a = 1; a <= MAX_SIDE; a++) for (let b = a; b <= MAX_SIDE; b++) for (let c = b; c <= MAX_SIDE; c++) if (a < c) sizes.push([a, b, c]);

/** Small repeatable random numbers, so that a failure can be repeated. */
const dice = (seed: number) => () => { seed = (seed * 48271) % 2147483647; return seed / 2147483647; };

// A second, simple model to check against: a list of blocks, each with its place and its stickers.
const UP: Record<string, [number, number]> = { U: [1, 1], D: [1, -1], L: [0, -1], R: [0, 1], F: [2, 1], B: [2, -1], M: [0, -1], E: [1, -1], S: [2, 1] };
interface Block { at: number[]; stickers: { to: number[]; color: string }[] }
const NAMES = ['U', 'D', 'L', 'R', 'F', 'B'];
function blocksOf(sides: Size): Block[] {
  const out: Block[] = [];
  for (let x = 0; x < sides[0]; x++) for (let y = 0; y < sides[1]; y++) for (let z = 0; z < sides[2]; z++) {
    const at = [x, y, z].map((n, i) => 2 * n + 1 - sides[i]!);
    out.push({ at, stickers: NAMES.filter((n) => at[UP[n]![0]]! * UP[n]![1] === sides[UP[n]![0]]! - 1)
      .map((n) => ({ to: [0, 1, 2].map((i) => (i === UP[n]![0] ? UP[n]![1] : 0)), color: n })) });
  }
  return out;
}
/** Turns the blocks of some layers, clockwise seen from a face. */
function turnBlocks(blocks: Block[], face: string, layers: Set<number>, quarters: number): void {
  const [axis, sign] = UP[face]!, angle = -sign * quarters * Math.PI / 2, u = (axis + 1) % 3, v = (axis + 2) % 3;
  const spin = (p: number[]) => {
    const q = [...p];
    q[u] = Math.round(p[u]! * Math.cos(angle) - p[v]! * Math.sin(angle)) + 0;
    q[v] = Math.round(p[u]! * Math.sin(angle) + p[v]! * Math.cos(angle)) + 0;
    return q;
  };
  for (const b of blocks) if (layers.has(b.at[axis]!)) { b.at = spin(b.at); for (const s of b.stickers) s.to = spin(s.to); }
}
/** The layers that go along with one of them: each block beyond the core is tied to the one behind it, unless its layer is full. */
function tied(blocks: Block[], core: Size, axis: number, layer: number): Set<number> {
  const [u, v] = [0, 1, 2].filter((i) => i !== axis) as [number, number], go = new Set([layer]);
  const full = (at: number) => {
    const here = new Set(blocks.filter((b) => b.at[axis] === at).map((b) => `${b.at[u]},${b.at[v]}`));
    const reach = (i: number) => Math.max(...blocks.filter((b) => b.at[axis] === at).map((b) => Math.abs(b.at[i]!)));
    const [ru, rv] = [reach(u), reach(v)];
    if (ru < core[u]! - 1 || rv < core[v]! - 1) return false;
    for (let p = -ru; p <= ru; p += 2) for (let q = -rv; q <= rv; q += 2) if (!here.has(`${p},${q}`)) return false;
    return true;
  };
  const ties = [...new Set(blocks.map((b) => b.at[axis]!))].filter((at) => Math.abs(at) > core[axis]! - 1 && !full(at)).map((at) => [at, at - 2 * Math.sign(at)] as const);
  for (let before = 0; before !== go.size;) {
    before = go.size;
    for (const [a, b] of ties) if (go.has(a) || go.has(b)) { go.add(a); go.add(b); }
  }
  return go;
}
const seenInBlocks = (blocks: Block[]) => blocks.flatMap((b) => NAMES.map((n) => {
  const to = [0, 1, 2].map((i) => (i === UP[n]![0] ? UP[n]![1] : 0));
  return `${b.at} ${n} ${b.stickers.find((s) => String(s.to) === String(to))?.color ?? 'bare'}`;
})).sort();

describe('boxes', () => {
  it('come in 77 sizes', () => expect(sizes).toHaveLength(77));

  const every = sizes.map((s) => [s.join('x'), s, false] as const), keeping = sizes.filter((s) => changesShape(s)).map((s) => [s.join('x') + '-box', s, true] as const);
  it.each([...every, ...keeping])('%s: turns as real blocks do, and comes back', async (id, [a, b, c], keep) => {
    const type = puzzleById(id)!, k = await kpuzzleFor(type), turns = type.turns!, all = [...turns.main, ...turns.inner!], half = halfTurns(turns, k);
    const model = boxModel([a, b, c], keep), solved = k.defaultPattern(), seen = (p: typeof solved) => {
      const shown = look(model, p);
      return model.places.flatMap((q, i) => (shown[i] === NOTHING ? [] : [`${q.cell} ${q.face.name} ${shown[i] === PLASTIC ? 'bare' : NAMES[shown[i]!]}`])).sort();
    };
    expect(boxSolid(model, solved).facets).toHaveLength(2 * (a * b + b * c + c * a));
    expect(look(model, solved).filter((n) => n >= 0)).toHaveLength(2 * (a * b + b * c + c * a));
    // One turn for each layer. It stops after a quarter if the sides of the layer are both odd or both even, or, to keep the shape, equal.
    expect(all).toHaveLength([a, b, c].reduce((n, side) => n + (side > 1 ? side : 0), 0));
    expect(new Set(all).size).toBe(all.length);
    for (const step of all) {
      const [p, q] = model.sides.filter((_, i) => i !== UP[step.replace(/[\d']/g, '')]![0]);
      expect(step.endsWith('2'), step).toBe(keep ? p !== q : (p! - q!) % 2 !== 0);
      expect(half.has(step), step).toBe(step.endsWith('2'));
      expect(isSolved(solved.applyAlg(step)), step).toBe(false);
      for (const back of half.has(step) ? [step, invert(step)] : [invert(step)]) expect(solved.applyAlg(step).applyAlg(back).isIdentical(solved)).toBe(true);
    }
    for (const m of ['x', 'y', 'z', 'x2', 'y2', 'z2'].filter((n) => k.definition.moves[n])) expect(isSolved(solved.applyAlg(m)), m).toBe(true);

    const blocks = blocksOf(model.sides);
    let pattern = solved;
    expect(seen(pattern)).toEqual(seenInBlocks(blocks));
    // Take hold of some block and turn its layer, again and again.
    const random = dice(a * 100 + b * 10 + c), any = <T>(list: readonly T[]) => list[Math.floor(random() * list.length)]!;
    for (let n = 0; n < 14; n++) {
      const now = groupsNow(model, look(model, pattern)), held = any(blocks), axis = any([0, 1, 2]);
      expect(now.length, 'some turn is always possible').toBeGreaterThan(0);
      if (keep || !type.changesShape) expect(now.map((g) => g.step), 'a box that stays one has the same turns everywhere').toEqual(all);
      const along = tied(blocks, model.core, axis, held.at[axis]!), whole = blocks.every((x) => along.has(x.at[axis]!));
      const group = now.filter((g) => g.face.axis === axis && g.moves(held.at as unknown as Vec));
      expect(group.length).toBe(whole ? 0 : 1);
      if (whole) continue;
      const { step, half: halves, name, face, moves } = group[0]!;
      for (const x of blocks) expect(moves(x.at as unknown as Vec), `${step} at ${x.at}`).toBe(along.has(x.at[axis]!));
      const before = pattern;
      pattern = pattern.applyAlg(step);
      turnBlocks(blocks, face.name, along, halves ? 2 : 1);
      expect(canTurn(model, pattern, invert(step, halfTurns(turns, k))), `${step} can be undone`).toBe(true);
      expect(groupsNow(model, look(model, pattern)).some((g) => g.name === name)).toBe(true);
      expect(pattern.applyAlg(invert(step, half)).isIdentical(before)).toBe(true);
    }
    expect(new Set(blocks.map((x) => String(x.at))).size, 'no two blocks in one place').toBe(a * b * c);
    if (keep) expect(blocks.every((x) => x.at.every((n, i) => Math.abs(n) < model.sides[i]!)), 'still a box').toBe(true);
    expect(seen(pattern)).toEqual(seenInBlocks(blocks));

    // Whatever the shape, what is seen from a side can be taken hold of, and nothing behind it.
    const { facets, grips } = boxSolid(model, pattern);
    for (const eye of [[2.5, 3, 4], [-3, -2.5, -4]] as Vec[]) {
      for (const f of facets) {
        const ray = f.centre.map((n, i) => n - eye[i]!) as unknown as Vec;
        // Straight along the ray, two directions across it make a flat picture.
        const over: Vec = [ray[1], -ray[0], 0], up: Vec = [ray[0] * ray[2], ray[1] * ray[2], -(ray[0] ** 2 + ray[1] ** 2)];
        const project = (p: Vec) => {
          const d = p.map((n, i) => n - eye[i]!), dot = (q: Vec) => d[0]! * q[0] + d[1]! * q[1] + d[2]! * q[2];
          return [dot(over) / Math.hypot(...over) / dot(ray), dot(up) / Math.hypot(...up) / dot(ray)] as const;
        };
        const hit = facetAt({ facets, grips }, project, eye, project(f.centre), ray);
        const far = (g: typeof f) => { const n = g.normal; return (n[0] * (g.centre[0] - eye[0]) + n[1] * (g.centre[1] - eye[1]) + n[2] * (g.centre[2] - eye[2])) / (n[0] * ray[0] + n[1] * ray[1] + n[2] * ray[2]); };
        if (f.normal[0] * ray[0] + f.normal[1] * ray[1] + f.normal[2] * ray[2] < -1e-9) { expect(hit).toBeDefined(); expect(far(hit!)).toBeLessThanOrEqual(1 + 1e-9); }
        if (hit !== f) continue;
        for (const arrow of arrowsFor({ facets, grips }, f, project)) {
          const grip = grips.find((g) => g.step === arrow.step || g.back === arrow.step)!;
          expect(grip.moves(f), `${arrow.step} moves the block that is held`).toBe(true);
        }
      }
    }
  });

  it('3x4x5: does what the photos of the real one show', async () => {
    const model = boxModel([3, 4, 5]), k = await kpuzzleFor(puzzleById('3x4x5')!);
    expect(model.sides).toEqual([4, 5, 3]);
    const front = (alg: string) => { // what sticks out before the front, and the colours there
      const shown = look(model, k.defaultPattern().applyAlg(alg));
      return model.places.flatMap((p, i) => (p.cell[2] === 4 && p.face.name === 'F' && shown[i] !== NOTHING ? [`${p.cell[0]},${p.cell[1]} ${COLORS[shown[i]!]}`] : [])).sort();
    };
    expect(front('')).toEqual([]);
    const [top, bottom] = COLORS;
    // A quarter turn of the right layer: three blocks of one end stand out in front.
    expect([front('R'), front("R'")]).toEqual([['3,-2', '3,0', '3,2'].map((p) => `${p} ${bottom}`).sort(), ['3,-2', '3,0', '3,2'].map((p) => `${p} ${top}`).sort()]);
    // Then the top two layers by half: one of the three goes to the back, and one from the back comes to the front left.
    expect(front('R Uw2')).toEqual([`-3,2 ${top}`, `3,-2 ${bottom}`, `3,0 ${bottom}`].sort());
  });

  it('3x4x5: turns only as the real one does', async () => {
    const model = boxModel([3, 4, 5]), k = await kpuzzleFor(puzzleById('3x4x5')!), type = puzzleById('3x4x5')!;
    const at = (alg: string) => k.defaultPattern().applyAlg(alg), now = (alg: string) => groupsNow(model, look(model, at(alg))).map((g) => g.step);
    const blocks = (alg: string, axis: number, layer: number) => { const shown = look(model, at(alg)); return model.places.filter((p, i) => i % 6 === 0 && p.cell[axis] === layer && shown[i] !== NOTHING).length; };
    expect(model.core).toEqual([4, 3, 3]);
    expect(now('')).toEqual([...type.turns!.main, ...type.turns!.inner!]);
    // Photo 7019: 9 of the 12 blocks are left on top, so the top layer is tied to the next. The user checked this, also for 6 blocks.
    for (const [alg, left] of [['R', 9], ['R L', 6]] as const) {
      expect(blocks(alg, 1, 4)).toBe(left);
      expect(now(alg)).toEqual(expect.arrayContaining(['Uw2', 'Dw2', 'L', 'R', 'F2', 'B2']));
      for (const not of ['U2', '2U2', 'D2', '2D2']) { expect(now(alg), alg).not.toContain(not); expect(canTurn(model, at(alg), not)).toBe(false); }
    }
    // What sticks out in front goes along with the front layer.
    const out = (alg: string) => { const shown = look(model, at(alg)); return model.places.filter((p, i) => i % 6 === 0 && p.cell[2] === 4 && shown[i] !== NOTHING).map((p) => String(p.cell)).sort(); };
    expect(out('R')).toEqual(['3,-2,4', '3,0,4', '3,2,4']);
    expect(out('R F2')).toEqual(['-3,-2,4', '-3,0,4', '-3,2,4']);
    // With every 3x5 layer lying down, the 12 blocks in front are a full layer.
    expect(blocks('L R 2L 2R', 2, 4)).toBe(12);
    expect(now('L R 2L 2R')).toEqual(expect.arrayContaining(['Fo2', '2Fo2', 'Bo2', '2Bo2']));
    expect(blocks('L R 2L 2R', 1, 4)).toBe(0);
    // The turn the user found to be impossible: three blocks on top, one on one side and two on the other.
    expect(blocks('L R 2L B2', 1, 4)).toBe(3);
    expect(now('L R 2L B2')).toContain('Uw2');
    expect(now('L R 2L B2')).not.toContain('U2');
    let found = false;
    for (let seed = 1; seed < 400 && !found; seed++) {
      const alg = randomBoxTurns(type, k, dice(seed), 8), shown = look(model, at(alg));
      const top = model.places.filter((p, i) => i % 6 === 0 && p.cell[1] === 4 && shown[i] !== NOTHING);
      if (top.length !== 3) continue;
      found = true;
      expect(now(alg)).not.toContain('U2');
      expect(now(alg)).toContain('Uw2');
    }
    expect(found).toBe(true);
  });

  it('are scrambled and solved by possible turns only', async () => {
    for (const id of ['1x2x3', '1x3x3', '2x2x4', '3x4x5', '3x3x7', '3x4x5-box', '1x3x3-box']) {
      const type = puzzleById(id)!, k = await kpuzzleFor(type), model = boxModel(type.box!, type.keepsShape);
      const follow = (steps: string[], from = k.defaultPattern()) => steps.reduce((p, step) => {
        expect(canTurn(model, p, step), `${id}: ${step}`).toBe(true);
        return p.applyAlg(step);
      }, from);
      for (let seed = 1; seed <= 10; seed++) {
        const steps = randomBoxTurns(type, k, dice(seed)).split(' '), end = follow(steps), back = retrace(fresh(steps, halfTurns(type.turns!, k)));
        expect(isSolved(follow(back, end))).toBe(true);
        if (id === '1x2x3') expect(isSolved(follow(searchBox(type.box!, look(model, end)), end))).toBe(true);
      }
    }
    const k = await kpuzzleFor(puzzleById('3x4x5')!), model = boxModel([3, 4, 5]), possible = (p: Parameters<typeof canTurn>[1], step: string) => canTurn(model, p, step);
    // An answer with an impossible turn is refused, even if it would lead to the solved box.
    expect(await solve(k, fresh(['R']), { find: async () => "U2 U2 R'", possible })).toBeUndefined();
    expect(await solve(k, fresh(['R']), { find: async () => "Uw2 Uw2 R'", possible })).toEqual({ steps: ['Uw2', 'Uw2', "R'"] });
  });

  it('have a solver only where its search was measured to be dependable', () => {
    const solvable = sizes.map((s) => s.join('x')).filter((id) => puzzleById(id)!.solver);
    expect(solvable.filter((id) => !/^1x[12]x/.test(id))).toEqual(['1x3x3', '1x3x4', '1x4x4', '1x4x6', '2x2x3']);
    expect(solvable).toHaveLength(6 + 6 + 5); // every 1x1 and 1x2 size, and those five
    expect(sizes.map((s) => s.join('x')).filter((id) => puzzleById(id + '-box')?.solver))
      .toEqual(['1x2x3', '1x2x5', '1x2x7', '1x3x3', '1x3x4', '1x3x5', '1x3x6', '1x3x7', '1x4x5', '1x5x5']);
  });

  it('can be told to keep their shape if a turn can put a block outside the box', async () => {
    const marked = [];
    for (const size of sizes) {
      const type = puzzleById(size.join('x'))!, k = await kpuzzleFor(type), model = boxModel(size);
      const leaves = [...type.turns!.main, ...type.turns!.inner!].some((step) => {
        const shown = look(model, k.defaultPattern().applyAlg(step));
        return model.places.some((p, i) => shown[i] !== NOTHING && p.home === NOTHING);
      });
      expect(type.changesShape, type.id).toBe(leaves);
      expect(changesShape(size)).toBe(leaves);
      expect(!!puzzleById(type.id + '-box'), type.id).toBe(leaves);
      if (leaves) marked.push(type.id);
    }
    expect(marked).toHaveLength(47);
    expect(marked).toContain('3x4x5');
    expect(marked).not.toContain('3x3x4');
    expect(puzzleById('333-box') ?? puzzleById('3x4x9-box') ?? puzzleById('3x4x5-box-box')).toBeUndefined();
    const twin = keepingShape(puzzleById('3x4x5')!);
    expect(twin).toBe(puzzleById('3x4x5-box'));
    expect(twin).toMatchObject({ id: '3x4x5-box', name: '3x4x5', keepsShape: true });
    expect([...twin.turns!.main, ...twin.turns!.inner!].every((m) => m.endsWith('2'))).toBe(true);
    expect(puzzleById('2x4x4-box')!.turns!.main).toEqual(['U', 'D', 'L2', 'R2', 'F2', 'B2']);
  });

  it('name their turns as cubers do', () => {
    expect(boxTurns([3, 4, 5])).toEqual({ main: ['U2', 'D2', 'L', 'R', 'F2', 'B2'], inner: ['2U2', '2D2', '3D2', '2L', '2R', 'S2'] });
    expect(boxTurns([1, 3, 3])).toEqual({ main: ['L', 'R', 'F', 'B'], inner: ['M', 'S'] });
    expect(boxTurns([3, 3, 4])).toEqual({ main: ['U', 'D', 'L2', 'R2', 'F2', 'B2'], inner: ['2U', '2D', 'M2', 'S2'] });
    expect(boxTurns([1, 1, 3])).toEqual({ main: ['U', 'D'], inner: ['E'] });
  });

  it('have sides of 1 to 7', () => {
    for (const bad of [0, 8, 9, 1.5, NaN]) expect(() => box([3, 4, bad]), String(bad)).toThrow();
    for (const id of ['3x4x9', '0x1x2', '4x3x3', '3x3x3', '1x1x1', '03x4x5', '1x2x10', '3x4']) expect(puzzleById(id), id).toBeUndefined();
    expect(idOfSize(4, 3, 3)).toBe('3x3x4');
    expect(idOfSize(3, 3, 3)).toBe('333');
    expect([idOfSize(1, 1, 1), idOfSize(3, 4, 9), idOfSize(0, 2, 3)]).toEqual([undefined, undefined, undefined]);
    expect(puzzleById('2x5x7')).toBe(puzzleById('2x5x7'));
  });
});
