// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { GROUPS, PUZZLES, puzzleById } from '../src/puzzles';
import { applied, backTo, backToMark, fresh, goTo, invert, mark, markOf, retrace, sameMark, steps, turn, withSolution } from '../src/sim/session';
import { kpuzzleFor } from '../src/sim/kpuzzle';
import { isSolved, solve, type Solver } from '../src/sim/solve';
import { halfTurns, randomTurns, turnsOf } from '../src/sim/turns';
import { canSlice } from '../src/sim/square1';
import { Scrambler } from '../src/timer/scramble';

const kpuzzle = (id: string) => kpuzzleFor(puzzleById(id)!);
const finds = (find: Solver['find']): Solver => ({ find, centresHome: true });
const SCRAMBLES: Record<string, string> = {
  333: "U D' L' B2 R' B D' L' F U F' U2 B U2 B R2 B D2 B L2 F'",
  444: "U B2 D' Uw2 L F2 U' Rw2 Fw2 U' Fw' Rw",
  pyraminx: "L' U R B' L U' B' b' r l u",
  megaminx: "R++ D++ R-- D-- R-- D++ R++ D-- U\nR++ D-- U'",
  square1: '(-5, 0) / (3, 3) / (3, 0) / (-1, -4) / (-3, 3) / (-3, 0) / (0, -5) / (-3, 0) / (4, -1) / (-4, 0) / (2, 0) / (-2, 0) /',
};

describe('session', () => {
  it('steps, drops later moves on a new turn, and marks a solution', () => {
    let s = turn(turn(turn(fresh(['F']), 'R'), 'U'), 'L');
    s = goTo(s, 1);
    expect(applied(s)).toEqual(['F', 'R']);
    expect(turn(s, 'B').moves).toEqual(['R', 'B']);
    const solved = withSolution(s, ["R'", "F'"], 'retrace');
    expect(solved).toMatchObject({ moves: ['R', "R'", "F'"], pos: 1, solution: { from: 1, kind: 'retrace' } });
    expect(turn(solved, 'B').solution).toBeUndefined();
    expect([goTo(s, -1).pos, goTo(s, 99).pos]).toEqual([0, 3]);
  });
  it('reads and reverses every notation', () => {
    expect(steps("(1, 0) / (-3,3)/")).toEqual(['(1, 0)', '/', '(-3,3)', '/']);
    expect(['R', "R'", 'R2', 'R++', 'D--', '/', '(1, -2)', '(0, 3)'].map((step) => invert(step))).toEqual(["R'", 'R', "R2'", 'R--', 'D++', '/', '(-1, 2)', '(0, -3)']);
  });
  it("reverses Square-1's middle", () => expect(['E', "E'", 'E3', "E3'"].map((step) => invert(step))).toEqual(["E'", 'E', "E3'", 'E3']));
  it('leaves out steps that cancel when retracing', () => expect(retrace(turn(turn(turn(fresh(['F']), 'R'), "R'"), 'U'))).toEqual(["U'", "F'"]));
});

describe('bookmarks', () => {
  const made = (...moves: string[]) => moves.reduce(turn, fresh(['R', 'U']));
  it('goes back along the current moves, keeping the later ones to redo', () => {
    const s = made('F', 'L', 'D', 'B'), at = mark(goTo(s, 2));
    expect(at).toEqual(['F', 'L']);
    const back = backTo(s, at);
    expect([back.pos, back.moves]).toEqual([2, ['F', 'L', 'D', 'B']]);
    expect(applied(backTo(back, mark(s)))).toEqual(['R', 'U', 'F', 'L', 'D', 'B']); // and forward again
  });
  it('takes its own moves after another way was taken', () => {
    const at = mark(made('F', 'L', 'D'));
    const other = turn(goTo(made('F', 'L', 'D'), 1), 'B'); // F B
    const back = backTo(other, at);
    expect([back.pos, back.moves, back.scramble]).toEqual([3, ['F', 'L', 'D'], ['R', 'U']]);
  });
  it('keeps a solution that lies after it', () => {
    const s = withSolution(made('F', 'L'), ["L'", "F'", "U'", "R'"], 'retrace'), at = mark(s);
    const end = goTo(s, s.moves.length), back = backTo(end, at);
    expect(back.solution).toEqual({ from: 2, kind: 'retrace' });
    expect(back.pos).toBe(2);
  });
  it('can mark the scramble itself', () => {
    const s = made('F'), back = backTo(s, mark(goTo(s, 0)));
    expect([back.pos, back.moves]).toEqual([0, ['F']]);
    expect(applied(backTo(fresh(['R']), []))).toEqual(['R']);
  });
  it('can lie on another scramble, such as the solved puzzle', () => {
    const s = made('F', 'L'), o = { scramble: [], moves: [] }, back = backToMark(s, o);
    expect([applied(back), back.moves]).toEqual([[], []]);
    const again = backToMark(back, markOf(s));
    expect([applied(again), again.pos, sameMark(markOf(again), markOf(s))]).toEqual([applied(s), 2, true]);
    expect(backToMark(s, { scramble: [...s.scramble], moves: ['F'] }).moves).toEqual(['F', 'L']); // the same scramble, by its steps: along the moves
  });
});

describe('solving', () => {
  it('retraces a Square-1 whose middle was turned', async () => {
    const k = await kpuzzle('square1'), s = fresh(steps(`${SCRAMBLES['square1']} E3 / (3, 0) E' (0, 2)`)), found = await solve(k, s);
    expect(k.defaultPattern().applyAlg([...applied(s), ...found.steps].join(' ')).isIdentical(k.defaultPattern())).toBe(true);
  });
  it.each(Object.entries(SCRAMBLES))('retraces %s', async (id, scramble) => {
    const k = await kpuzzle(id), s = fresh(steps(scramble));
    expect(isSolved(k.defaultPattern().applyAlg(scramble))).toBe(false);
    const found = await solve(k, s);
    expect(found.kind).toBe('retrace');
    expect(isSolved(k.defaultPattern().applyAlg([...applied(s), ...found.steps].join(' ')))).toBe(true);
  });
  it('accepts a right answer, and refuses a wrong, failing or late one', async () => {
    const k = await kpuzzle('333'), s = fresh(['R', 'U']);
    let stopped = false;
    expect(await solve(k, s, finds(async () => "U' R'"))).toEqual({ steps: ["U'", "R'"], kind: 'computer' });
    expect(await solve(k, s, finds(async () => "R' U'"))).toEqual({ steps: ["U'", "R'"], kind: 'retrace' });
    expect((await solve(k, s, finds(async () => { throw new Error('x'); }))).kind).toBe('retrace');
    expect((await solve(k, s, finds((_, stop) => { stop.addEventListener('abort', () => { stopped = true; }); return new Promise(() => {}); }), 20)).kind).toBe('retrace');
    expect(stopped).toBe(true);
  });
  it('brings the centres home before asking the solver', async () => {
    const k = await kpuzzle('333');
    const found = await solve(k, fresh(['x', 'R']), finds(async (p) => {
      expect(p.patternData['CENTERS']!.pieces).toEqual([0, 1, 2, 3, 4, 5]);
      return "R'";
    }));
    expect(found.kind).toBe('computer');
  });
  it('knows a solved puzzle however it is held, and whatever the twist of its centres', async () => {
    const cube = (await kpuzzle('333')).defaultPattern();
    expect(isSolved(cube.applyAlg('x y2'))).toBe(true);
    expect(isSolved(cube.applyAlg("R L' F2 B2 R L' U R L' F2 B2 R L' D'"))).toBe(true); // twists centres only
    expect(isSolved(cube.applyAlg('M'))).toBe(false);
    expect(await solve(await kpuzzle('333'), fresh(['y']))).toMatchObject({ steps: [] });
  });
});

describe('all 82 puzzles', () => {
  it('have ids of their own, and the first ones keep theirs, which saved times use', () => {
    const ids = PUZZLES.map((p) => p.id);
    expect(ids).toHaveLength(82);
    expect(new Set(ids).size).toBe(82);
    expect(ids).toEqual(expect.arrayContaining(['333', '222', '444', '555', '666', '777', 'pyraminx', 'megaminx', 'skewb', 'square1']));
    for (const id of ids) expect(id).toMatch(/^[a-z0-9-]+$/);
  });
  it('are listed in the order of their groups, square cubes before rectangular ones', () => {
    expect(GROUPS.slice(0, 4)).toEqual(['cubes', 'other', 'shifters', 'boxes']);
    expect(PUZZLES.filter((p) => p.group === 'shifters').map((p) => p.id)).toEqual(['square1', 'mirror-cube', 'mirror-4x4', 'gear-cube', 'egg-skewb', 'mastermorphix-3x3']);
    expect(PUZZLES.map((p) => p.group).filter((g, i, all) => g !== all[i - 1])).toEqual([...GROUPS]);
    expect(PUZZLES.filter((p) => p.group === 'others').map((p) => p.id)).toEqual(['clock', 'loopover']);
  });
  it.each(PUZZLES.map((p) => [p.id, p] as const))('%s: every button turns it and back, and random turns retrace', async (_, type) => {
    const k = await kpuzzleFor(type), solved = k.defaultPattern(), turns = turnsOf(type, k), half = halfTurns(turns, k);
    expect(turns.main.length).toBeGreaterThan(0);
    for (const step of Object.values(turns).flat()) {
      expect(solved.applyAlg(step).isIdentical(solved), step).toBe(false);
      expect(solved.applyAlg(step).applyAlg(invert(step, half)).isIdentical(solved), `${step} reversed`).toBe(true);
    }
    const s = fresh(steps(randomTurns(turns, half)), half), found = await solve(k, s);
    expect(found.kind).toBe('retrace');
    expect(solved.applyAlg([...applied(s), ...found.steps].join(' ')).isIdentical(solved)).toBe(true);
  });
});

it('blocks a Square-1 slice through a corner, and allows every slice of a real scramble', async () => {
  const solved = (await kpuzzle('square1')).defaultPattern();
  const after = (alg: string) => canSlice(solved.applyAlg(alg));
  expect(['', '(1, 0)', '(3, 0)', '(-2, 0)', '(0, -1)', '(0, 2)', '(1, 0) / (3, 0)'].map(after)).not.toContain(false);
  expect(['(2, 0)', '(-1, 0)', '(0, 1)', '(0, -2)', '(1, 1)'].map(after)).not.toContain(true);
  const all = steps(SCRAMBLES['square1']!);
  all.forEach((step, i) => { if (step === '/') expect(after(all.slice(0, i).join(' ')), `slice ${i}`).toBe(true); });
});

it('1x1x3: solved however it is held, and a scramble never leaves it solved', async () => {
  const solved = (await kpuzzle('1x1x3')).defaultPattern();
  expect(["U D' E'", 'y', 'U2 E2 D2'].map((a) => isSolved(solved.applyAlg(a)))).not.toContain(false);
  expect(['U', 'D2', 'E', "U D'"].map((a) => isSolved(solved.applyAlg(a)))).not.toContain(true);
  const scrambler = new Scrambler();
  for (let i = 0; i < 100; i++) {
    const scramble = await scrambler.next(puzzleById('1x1x3')!);
    expect(scramble).toMatch(/^[UDE]'?( [UDE]'?){3}$/);
    expect(isSolved(solved.applyAlg(scramble)), scramble).toBe(false);
  }
});
