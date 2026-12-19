import { GROUPS, type Group } from '../puzzles';
import { t } from '../text';
import { h } from './dom';

/** Where the groups are a column at the side. The same width as in style.css. */
const PHONE = '(max-width: 40rem)';
/** Whether the column lies open over a cube's page. */
export const menuOpen = (): boolean => !!document.querySelector('.groups.open');

/** The groups, always in sight; on a phone in a column, which a button opens on a cube's page. `current` is the group of the page; the main page marks the group being looked at. */
export function tabs(main: HTMLElement, current: Group | undefined, signal: AbortSignal): HTMLElement[] {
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
    if (!a) return; // the row can be wider than the screen, the column higher
    row.scrollLeft = a.offsetLeft - (row.clientWidth - a.offsetWidth) / 2;
    row.scrollTop = a.offsetTop - (row.clientHeight - a.offsetHeight) / 2;
  };
  const nav = h('nav', { class: 'groups', id: 'groups', 'aria-label': t('groups') }, row);
  const look = () => {
    if (!section(GROUPS[0])) { mark(current ? GROUPS.indexOf(current) : -1); return; }
    const edge = nav.closest('header')!.getBoundingClientRect().bottom + 60;
    mark(Math.max(1, GROUPS.filter((g) => section(g)!.getBoundingClientRect().top <= edge).length) - 1);
  };
  for (const event of ['scroll', 'resize']) addEventListener(event, look, { signal, passive: true });
  queueMicrotask(look); // once it is on the page

  const button = h('button', { type: 'button', class: 'menu', 'aria-controls': 'groups', 'aria-expanded': 'false', 'aria-label': t('menu'), onclick: () => open(!menuOpen()) }, '☰');
  const shade = h('div', { class: 'shade', hidden: true, onclick: () => open(false) });
  function open(now: boolean): void {
    nav.classList.toggle('open', now);
    shade.hidden = !now;
    button.setAttribute('aria-expanded', String(now));
  }
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && menuOpen()) { open(false); button.focus(); } }, { signal });
  matchMedia(PHONE).addEventListener('change', () => open(false), { signal });
  return [button, shade, nav];
}
