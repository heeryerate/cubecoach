import { content, type Note } from '../content';
import { puzzleById } from '../puzzles';
import { t } from '../text';
import { h } from './dom';

export const badge = (note: Note): HTMLElement | false => note.sample && h('span', { class: 'badge sample' }, t('sample'));

export const link = (note: Note): HTMLElement => h('a', { href: `#/notes/${note.slug}` }, note.title);

export function prose(note: Note): HTMLElement {
  const body = h('div', { class: 'prose' });
  body.innerHTML = note.html; // the site's own Markdown files, not outside input
  return body;
}

export const pageHead = (title: string, ...extra: (Node | false)[]): HTMLElement =>
  h('div', { class: 'head' }, h('a', { class: 'back', href: '#/' }, `← ${t('allPuzzles')}`), h('h1', {}, title), ...extra);

/** A puzzle's notes in full. A single one is open, several are opened by their titles. */
export const notesSection = (notes: Note[]): HTMLElement =>
  h('section', { class: 'notes', id: 'notes' }, h('h2', {}, t('notes')),
    ...(notes.length === 0 ? [h('p', { class: 'soft' }, t('noNotes'))] : notes.map((n) =>
      h('details', { open: notes.length === 1 }, h('summary', {}, h('b', {}, n.title), badge(n)), prose(n)))));

/** A note on a page of its own. */
export function notePage(slug: string): HTMLElement | undefined {
  const note = content.notes.find((n) => n.slug === slug);
  if (!note) return undefined;
  const type = note.puzzle ? puzzleById(note.puzzle) : undefined;
  return h('main', { class: 'note' }, pageHead(note.title, badge(note)), prose(note),
    !!type && h('p', {}, `${t('about')} `, h('a', { href: `#/collection/${type.id}` }, type.name)));
}
