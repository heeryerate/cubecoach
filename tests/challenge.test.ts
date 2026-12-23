import { describe, expect, it } from 'vitest';
import { keepingShape, PUZZLES, puzzleById } from '../src/puzzles';
import { kpuzzleFor } from '../src/sim/kpuzzle';
import { steps } from '../src/sim/session';
import { isSolved } from '../src/sim/solve';
import { challengeScramble, fits } from '../src/timer/scramble';
import { shareLink, sharedIn } from '../src/ui/cube';

const all = PUZZLES.flatMap((p) => (p.changesShape ? [p, keepingShape(p)] : [p]));

describe('challenge scrambles', () => {
  it.each(all.map((p) => [p.id, p] as const))('%s: exactly so many turns, possible on it, not solved', async (_, type) => {
    const k = await kpuzzleFor(type);
    for (const n of [2, 3, 7, 30, 50]) {
      const scramble = await challengeScramble(type, n);
      expect(steps(scramble), scramble).toHaveLength(n);
      expect(isSolved(k.defaultPattern().applyAlg(scramble)), scramble).toBe(false);
      expect(await fits(type, scramble), scramble).toBe(true);
    }
  });
  it('turns Square-1 as a drag does, and the 3x3x9 Cube only where it can', async () => {
    for (const id of ['square1', 'cubic-3x3x9']) {
      const type = puzzleById(id)!;
      for (let i = 0; i < 30; i++) expect(await fits(type, await challengeScramble(type, 12))).toBe(true);
    }
  });
});

describe('shared scrambles', () => {
  it('refuse what this puzzle cannot do', async () => {
    expect(await fits(puzzleById('333')!, "R U Q'")).toBe(false);
    expect(await fits(puzzleById('333')!, '')).toBe(false);
    expect(await fits(puzzleById('222')!, 'M')).toBe(false);
    expect(await fits(puzzleById('square1')!, '(2, 0) /')).toBe(false); // a corner in the way
    expect(await fits(puzzleById('cubic-3x3x9')!, 'R u')).toBe(false); // the thin layer is locked
    expect(await fits(puzzleById('3x4x5-box')!, 'R')).toBe(false); // keeps its shape: half turns only
    expect(await fits(puzzleById('3x4x5')!, 'R')).toBe(true);
  });
  it('travel in a link, with the number of turns and the mode of a box', () => {
    const code = 'AbC-_';
    const query = (url: string) => new URLSearchParams(url.split('?')[1]);
    const plain = shareLink(puzzleById('square1')!, code);
    expect(plain).toMatch(/#\/c\/square1\?m=AbC-_$/);
    expect(sharedIn(query(plain))).toEqual({ code, turns: undefined });
    expect(sharedIn(query(shareLink(puzzleById('333')!, 'AB', 2)))).toEqual({ code: 'AB', turns: 2 });
    expect(sharedIn(query(shareLink(puzzleById('333')!, 'AB', undefined, 'ACD')))).toEqual({ code: 'AB', path: 'ACD' }); // two states
    expect(shareLink(puzzleById('333')!, 'A', undefined, 'AB')).toMatch(/#\/c\/333\?m=A&p=AB$/);
    const kept = shareLink(puzzleById('3x4x5-box')!, 'AB');
    expect(kept).toMatch(/#\/c\/3x4x5\?/);
    expect(query(kept).get('shape')).toBe('keep');
    expect(sharedIn(new URLSearchParams('n=5'))).toBeUndefined();
    expect(sharedIn(new URLSearchParams('s=R&n=99'))).toEqual({ scramble: 'R', turns: undefined });
    expect(sharedIn(new URLSearchParams('s=R&n=11'))).toEqual({ scramble: 'R', turns: undefined }); // not offered
    expect(sharedIn(new URLSearchParams('s=R&n=50'))).toEqual({ scramble: 'R', turns: 50 });
  });
});
