import { beforeEach, describe, expect, it } from 'vitest';
import { Store, type Solve } from '../src/store';

const solve = (id: string, at = 1, more: Partial<Solve> = {}): Solve => ({ id, puzzle: '333', ms: 12340, at, penalty: 'none', ...more });
let store: Store;
beforeEach(() => { localStorage.clear(); store = new Store(localStorage); });

describe('store', () => {
  it('keeps, changes and removes solves, only under its own prefix', () => {
    store.add(solve('b', 2)); store.add(solve('a', 1)); store.setPenalty('b', '+2');
    expect(new Store(localStorage).solves()).toEqual([solve('a', 1), solve('b', 2, { penalty: '+2' })]);
    store.remove('a');
    expect(store.solves().map((s) => s.id)).toEqual(['b']);
    expect(Object.keys(localStorage).every((k) => k.startsWith('cubecoach:'))).toBe(true);
  });
  it('does not erase solves added in another tab', () => {
    const other = new Store(localStorage);
    store.add(solve('a')); other.add(solve('b')); store.add(solve('c'));
    expect(store.solves().map((s) => s.id).sort()).toEqual(['a', 'b', 'c']);
  });
  it('drops nothing: broken solves are set aside, and times of removed pages stay', () => {
    const text = JSON.stringify({ version: 1, solves: [solve('a'), solve('old', 2, { puzzle: 'c:gone' }), { id: 'c' }, null] });
    localStorage.setItem('cubecoach:solves', text);
    store.add(solve('b', 3));
    expect(store.solves().map((s) => s.id)).toEqual(['a', 'old', 'b']);
    expect(store.unreadable()).toEqual([text]);
  });
  it('sets unreadable data aside instead of overwriting it', () => {
    localStorage.setItem('cubecoach:solves', '{broken');
    expect(store.solves()).toEqual([]);
    store.add(solve('a'));
    expect(store.unreadable()).toEqual(['{broken']);
    expect(store.solves()).toHaveLength(1);
    store.discardUnreadable();
    expect(store.unreadable()).toEqual([]);
  });
  it('falls back to default settings', () => {
    localStorage.setItem('cubecoach:settings', 'x');
    expect(store.settings()).toEqual({ inspection: false, breakShape: true });
    store.saveSettings({ inspection: true });
    expect(store.settings().inspection).toBe(true);
    store.saveSettings({ breakShape: false });
    expect(store.settings()).toEqual({ inspection: true, breakShape: false });
  });
});

describe('challenge progress', () => {
  it('counts solves per puzzle and number of turns, also from another tab', () => {
    expect(store.progress('333')).toEqual({});
    expect(store.addChallengeSolve('333', 2)).toBe(1);
    expect(new Store(localStorage).addChallengeSolve('333', 2)).toBe(2);
    store.addChallengeSolve('333', 5); store.addChallengeSolve('222', 2);
    expect(store.progress('333')).toEqual({ 2: 2, 5: 1 });
    expect(store.progress('222')).toEqual({ 2: 1 });
    expect(Object.keys(localStorage).every((k) => k.startsWith('cubecoach:'))).toBe(true);
  });
  it('sets unreadable progress aside, apart from the times', () => {
    localStorage.setItem('cubecoach:challenge', '{"version":1,"progress":{"333":{"2":"x"}}}');
    expect(store.progress('333')).toEqual({});
    expect(store.addChallengeSolve('333', 2)).toBe(1);
    expect(Object.keys(localStorage).filter((k) => k.startsWith('cubecoach:unreadable-challenge:'))).toHaveLength(1);
    expect(store.unreadable()).toEqual([]);
  });
  it('remembers the puzzle of the timer page', () => {
    store.saveSettings({ timerPuzzle: 'skewb' });
    expect(store.settings()).toEqual({ inspection: false, breakShape: true, timerPuzzle: 'skewb' });
  });
  it('keeps whether the timer shows the scrambled puzzle; off unless saved', () => {
    expect(store.settings().showScrambled).toBeUndefined();
    store.saveSettings({ showScrambled: true });
    expect(store.settings().showScrambled).toBe(true);
    store.saveSettings({ showScrambled: false });
    expect(store.settings()).toEqual({ inspection: false, breakShape: true, showScrambled: false });
  });
  it('keeps how the back view is shown; ignores anything else saved there', () => {
    expect(store.settings().backView).toBeUndefined();
    store.saveSettings({ backView: 'side' });
    expect(store.settings().backView).toBe('side');
    store.saveSettings({ backView: 'large' as any });
    expect(store.settings().backView).toBeUndefined();
  });
});
