import { GROUPS, type Group } from '../puzzles';
import { t } from '../text';
import { h } from './dom';

/** The groups, always in sight. `current` is the group of the page; the main page marks the group being looked at. */
export function tabs(main: HTMLElement, current: Group | undefined, signal: AbortSignal): HTMLElement {
  const section = (g: Group) => main.querySelector<HTMLElement>(`[data-group=${g}]`);
  const links = GROUPS.map((g) => h('a', { class: 'button', href: `#/group/${g}`, onclick: (e: MouseEvent) => {
    const here = section(g);
    if (!here || e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault(); // already on the main page
    here.scrollIntoView();
  } }, t(`group_${g}`)));
  const row = h('div', {}, ...links);
  let marked: number | undefined;
  const mark = (i: number) => {
    if (i === marked) return;
    marked = i;
    links.forEach((a, n) => { if (n === i) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current'); });
    const a = links[i];
    if (a) row.scrollLeft = a.offsetLeft - (row.clientWidth - a.offsetWidth) / 2; // on a phone the row is wider than the screen
  };
  const nav = h('nav', { class: 'groups', 'aria-label': t('groups') }, row);
  const look = () => {
    if (!section(GROUPS[0])) { mark(current ? GROUPS.indexOf(current) : -1); return; }
    const edge = nav.getBoundingClientRect().bottom + 60;
    mark(Math.max(1, GROUPS.filter((g) => section(g)!.getBoundingClientRect().top <= edge).length) - 1);
  };
  for (const event of ['scroll', 'resize']) addEventListener(event, look, { signal, passive: true });
  queueMicrotask(look); // once it is on the page
  return nav;
}
