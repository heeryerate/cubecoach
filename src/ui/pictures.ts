import { puzzleById, type PuzzleType } from '../puzzles';
import { t } from '../text';
import { h } from './dom';

const files = import.meta.glob<string>('../assets/puzzles/*.webp', { eager: true, import: 'default' });
const scrambled = import.meta.glob<string>('../assets/scrambled/*.webp', { eager: true, import: 'default' });
const picture = (src: string | undefined, more: object) => h('img', { src, alt: '', width: '480', height: '480', ...more });

/** Lays the scrambled picture over the other one, where style.css shows it under the pointer, once it has loaded. */
function addScrambled(link: HTMLAnchorElement): void {
  const src = scrambled[`../assets/scrambled/${link.dataset.id}.webp`], place = link.querySelector('.picture')!;
  if (!src || place.childElementCount > 1) return;
  const img = picture(src, { class: 'scrambled' });
  place.append(img);
  img.decode().then(() => link.classList.add('ready'), () => img.remove()); // not loaded: the next time it is tried again
}

/** A link to a puzzle's page: its picture and name. Pictures load when they come near the screen, the scrambled ones when the pointer comes to their list. */
/** "Skewb variation", small, on the tile of a puzzle that is one; a link to that puzzle where it is not already inside one. */
export function variantTag(of: string, link = false): HTMLElement {
  const text = t('variantOf', { name: puzzleById(of)?.name ?? of });
  return link ? h('a', { class: 'tag', href: `#/collection/${of}` }, text) : h('span', { class: 'tag' }, text);
}

export function puzzleLink(p: PuzzleType, ...more: HTMLElement[]): HTMLAnchorElement {
  const near = () => {
    if (!matchMedia('(hover: hover)').matches) return;
    addScrambled(link); // first of all
    link.closest('ul')?.querySelectorAll<HTMLAnchorElement>('a[data-id]').forEach(addScrambled);
  };
  const link = h('a', { href: `#/collection/${p.id}`, 'data-id': p.id, onpointerenter: near, onfocus: near },
    h('span', { class: 'picture' }, picture(files[`../assets/puzzles/${p.id}.webp`], { loading: 'lazy' })),
    h('b', {}, p.name), ...(p.variantOf ? [variantTag(p.variantOf)] : []), ...more);
  return link;
}
