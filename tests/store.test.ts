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
