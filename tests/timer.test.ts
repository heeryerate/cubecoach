import { describe, expect, it } from 'vitest';
import { IDLE, step, type Input, type State } from '../src/timer/machine';
import { formatSolve, formatTime, summarize, trimmedAverage, type Penalty } from '../src/timer/stats';
import { Scrambler } from '../src/timer/scramble';
import { puzzleById } from '../src/puzzles';

const play = (inspection: boolean, ...inputs: [Input['type'], number][]): State =>
  inputs.reduce<State>((s, [type, t]) => step(s, { type, t }, inspection), IDLE);

describe('timer', () => {
  it('starts on release after a long enough hold, and stops on press', () => {
    expect(play(false, ['press', 0], ['tick', 299]).phase).toBe('holding');
    expect(play(false, ['press', 0], ['tick', 300]).phase).toBe('ready');
    expect(play(false, ['press', 0], ['tick', 300], ['release', 400])).toEqual({ phase: 'running', start: 400 });
    expect(play(false, ['press', 0], ['release', 400], ['press', 1639.9])).toEqual({ phase: 'stopped', ms: 1230 });
  });
  it('does not start on a short tap', () => expect(play(false, ['press', 0], ['release', 100])).toEqual(IDLE));
  it('needs the stopping key released before a new solve', () => {
    const stopped: [Input['type'], number][] = [['press', 0], ['release', 400], ['press', 1400]];
    expect(play(false, ...stopped, ['press', 1500], ['tick', 2500]).phase).toBe('stopped');
    expect(play(false, ...stopped, ['release', 1500], ['press', 1600]).phase).toBe('holding');
  });
  it('inspects first, and a short tap returns to the same inspection', () => {
    expect(play(true, ['press', 5], ['release', 50])).toEqual({ phase: 'inspecting', inspectStart: 5 });
    expect(play(true, ['press', 5], ['release', 50], ['press', 900], ['release', 950])).toEqual({ phase: 'inspecting', inspectStart: 5 });
    expect(play(true, ['press', 5], ['release', 50], ['press', 900], ['release', 1300]).phase).toBe('running');
  });
  it('cancels a hold or inspection but never a running solve', () => {
    expect(play(true, ['press', 0], ['cancel', 10])).toEqual(IDLE);
    expect(play(false, ['press', 0], ['release', 400], ['cancel', 500]).phase).toBe('running');
  });
});

const solves = (...xs: (number | [number, Penalty])[]) =>
  xs.map((x) => (typeof x === 'number' ? { ms: x * 1000, penalty: 'none' as const } : { ms: x[0] * 1000, penalty: x[1] }));

describe('averages', () => {
  it('drop the best and the worst', () => expect(trimmedAverage(solves(10, 11, 12, 13, 50))).toBe(12000));
  it('count +2', () => expect(trimmedAverage(solves(10, 11, [12, '+2'], 13, 50))).toBe(12670));
  it('take one DNF as the worst, and two as a DNF', () => {
    expect(trimmedAverage(solves(10, 11, 12, 13, [1, 'dnf']))).toBe(12000);
    expect(trimmedAverage(solves(10, 11, 12, [1, 'dnf'], [1, 'dnf']))).toBe(Infinity);
    expect(trimmedAverage(solves(10, [1, 'dnf'], [1, 'dnf'], [1, 'dnf'], [1, 'dnf']))).toBe(Infinity);
  });
  it('use the latest solves and wait until there are enough', () => {
    expect(summarize(solves(1, 2, 3, 4))).toMatchObject({ count: 4, best: 1000, ao5: undefined });
    expect(summarize(solves(1, 2, 3, 4, 5, 60))).toMatchObject({ ao5: 4000, bestAo5: 3000, ao12: undefined });
    expect(summarize(solves(1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12)).ao12).toBe(6500);
    expect(summarize([])).toMatchObject({ count: 0, best: undefined });
  });
  it('format', () => {
    expect([0, 9990, 61050, 3723040, Infinity, undefined].map(formatTime)).toEqual(['0.00', '9.99', '1:01.05', '1:02:03.04', 'DNF', '–']);
    expect(formatSolve({ ms: 12020, penalty: '+2' })).toBe('14.02+');
  });
});

describe('scrambles', () => {
  const cube = puzzleById('333')!;
  it('never repeats one, and keeps one ready', async () => {
    let n = 0;
    const s = new Scrambler(async () => String(++n));
    expect([await s.next(cube), await s.next(cube), await s.next(cube)]).toEqual(['1', '2', '3']);
  });
  it('recovers after a failure', async () => {
    let fail = true;
    const s = new Scrambler(async () => { if (fail) throw new Error('offline'); return 'ok'; });
    await expect(s.next(cube)).rejects.toThrow('offline');
    fail = false;
    expect(await s.next(cube)).toBe('ok');
  });
});
