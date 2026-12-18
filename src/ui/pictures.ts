import type { PuzzleType } from '../puzzles';
import { h } from './dom';

const files = import.meta.glob<string>('../assets/puzzles/*.webp', { eager: true, import: 'default' });

/** A link to a puzzle's page: its picture and name. Pictures load when they come near the screen. */
export const puzzleLink = (p: PuzzleType, ...more: HTMLElement[]): HTMLAnchorElement =>
  h('a', { href: `#/collection/${p.id}`, 'data-id': p.id },
    h('img', { src: files[`../assets/puzzles/${p.id}.webp`], alt: '', width: '480', height: '480', loading: 'lazy' }),
    h('b', {}, p.name), ...more);
