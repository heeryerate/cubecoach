import { describe, expect, it } from 'vitest';
import { decodeSteps, dropReverses, encodeSteps, pathBetween, stepList } from '../src/sim/code';

const cube = stepList(['U', 'D', 'L', 'R', 'F', 'B'], ['U', 'D', 'L', 'R', 'F', 'B', 'M', 'E', 'S', 'x', 'y', 'z', 'Uw', 'Rw', '2U', '2R'], '333');

describe('short links', () => {
  it('a step of a short list is one character', () => {
    const steps = "R U' F2 D B2' L++ R--".split(' ');
    const code = encodeSteps(cube, steps);
    expect(code).toHaveLength(1 + steps.length);
    expect(code).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(decodeSteps(cube, code)).toEqual(steps);
  });
  it('a long list takes one to three characters a step', () => {
    const long = stepList([], Array.from({ length: 200 }, (_, i) => `M${i}`), 'x');
    expect(long.length).toBeGreaterThan(48 + 12 * 64);
    expect(decodeSteps(long, encodeSteps(long, long))).toEqual(long); // every place, each width
    expect(encodeSteps(long, [long[0]!])).toHaveLength(2);
    expect(encodeSteps(long, [long[100]!])).toHaveLength(3);
    expect(encodeSteps(long, [long.at(-1)!])).toHaveLength(4);
  });
  it('wide turns, Pyraminx capitals and rotations are in the list', () => {
    const big = stepList([], ['U', 'R', '2U', '3R'], '777'), pyra = stepList([], ['u', 'r', 'l', 'b'], 'pyraminx');
    for (const [list, steps] of [[big, ["3Uw'", 'Rw2', 'y', "x2'"]], [pyra, ["U'", 'B', 'u']]] as const) {
      const code = encodeSteps(list, steps);
      expect(code).not.toContain('.');
      expect(decodeSteps(list, code)).toEqual(steps);
    }
  });
  it('spells out a step not in the list, and keeps the address plain', () => {
    const steps = ['R', '3Rw2\'', 'x.y', 'U'];
    const code = encodeSteps(cube, steps);
    expect(code).toMatch(/^[A-Za-z0-9_*.-]+$/);
    expect(new URLSearchParams({ m: code }).toString()).toBe(`m=${code}`);
    expect(decodeSteps(cube, code)).toEqual(steps);
  });
  it('Square-1 pairs and Clock turns are in their lists', () => {
    const sq = stepList(['/'], ['/', 'U', 'D'], 'square1');
    expect(decodeSteps(sq, encodeSteps(sq, ['(1,0)', '/', '(-3, 3)', '(11, 0)', "E5'"]))).toEqual(['(1, 0)', '/', '(-3, 3)', '(11, 0)', "E5'"]);
    expect(encodeSteps(sq, ['(-11, 11)', "E11'"])).not.toContain('.');
    expect(encodeSteps(sq, ['(1, 0)', '/'])).toHaveLength(1 + 2 + 1); // a pair takes two characters, the library's own '/' one
    const clock = stepList([], ['UR', 'ALL'], 'clock');
    expect(decodeSteps(clock, encodeSteps(clock, ['UR3+', 'ALL6-']))).toEqual(['UR3+', 'ALL6-']);
  });
  it("the simulator's turns come first, one character each, however many moves the library has", () => {
    expect(encodeSteps(cube, "R U' F2 D B2' L".split(' '))).toHaveLength(7);
    expect(cube.indexOf('M')).toBeGreaterThan(47);
  });
  it('the list is in a fixed order', () => {
    expect(stepList([], ['R', 'U'], 'x')).toEqual(stepList([], ['U', 'R'], 'x'));
  });
  it('refuses what is no code', () => {
    for (const bad of ['', 'B', 'A!', 'A' + '_', 'AA', 'AAR', 'AA.', 'AAR*zz.']) expect(decodeSteps(cube, bad)).toBeUndefined();
    expect(decodeSteps(cube, 'A')).toEqual([]);
  });
  it('drops a step that the next one undoes, again and again', () => {
    expect(dropReverses("R U U' R' F".split(' '))).toEqual(['F']);
    expect(dropReverses("R2 R2 U R++ R--".split(' '), new Set(['R2']))).toEqual(['U']);
    expect(dropReverses(['/', '/', '(1, 0)', '(-1, 0)'])).toEqual([]);
    expect(dropReverses(['R', 'R'])).toEqual(['R', 'R']);
  });
  it('finds the steps from one state to another', () => {
    const s = (x: string) => x.split(' ').filter(Boolean);
    expect(pathBetween(s('R U'), s('R U F D'))).toEqual(s('F D')); // on from it
    expect(pathBetween(s('R U F'), s('R D'))).toEqual(s("F' U' D")); // back past where they part
    expect(pathBetween(s('R U'), s('R U'))).toEqual([]);
    expect(pathBetween([], s('R U'))).toEqual(s('R U')); // from the solved puzzle
    expect(pathBetween(s('R2 U'), s('L'), new Set(['R2']))).toEqual(s("U' R2 L"));
  });
});
