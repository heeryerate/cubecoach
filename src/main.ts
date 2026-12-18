import './style.css';
import { t } from './text';
import { GROUPS, puzzleById } from './puzzles';
import { Store } from './store';
import { notePage } from './ui/content';
import { cubePage } from './ui/cube';
import { h } from './ui/dom';
import { homePage } from './ui/home';
import { tabs } from './ui/tabs';

const store = new Store(localStorage);
const app = document.getElementById('app')!;
let leave = new AbortController();

function page(section: string, slug: string | undefined): HTMLElement | undefined {
  // #/timer and #/notes were pages of their own once.
  if (!slug) return ['', 'collection', 'timer', 'notes'].includes(section) ? homePage(store, leave.signal) : undefined;
  if (section === 'group') return (GROUPS as readonly string[]).includes(slug) ? homePage(store, leave.signal) : undefined;
  if (section === 'collection') return cubePage(slug, store, leave.signal);
  if (section === 'notes') return notePage(slug);
  return undefined;
}

function route(): [string, string | undefined] {
  const [section = '', slug] = location.hash.replace(/^#?\/?/, '').split('/').filter(Boolean);
  try { return [section, slug && decodeURIComponent(slug)]; } catch { return ['?', undefined]; }
}

function render(): void {
  leave.abort();
  leave = new AbortController();
  const [section, slug] = route();
  const main = page(section, slug) ?? h('main', {}, h('p', {}, t('notFound')), h('p', {}, h('a', { href: '#/' }, t('allPuzzles'))));
  main.dataset.page = slug ? `${section}/${slug}` : section;
  app.replaceChildren(
    h('header', {}, h('div', { class: 'top' }, h('a', { class: 'name', href: '#/' }, 'Cube', h('span', {}, 'Coach')),
      tabs(main, section === 'collection' && slug ? puzzleById(slug)?.group : undefined, leave.signal))),
    main);
  const heading = slug && section !== 'group' && main.querySelector('h1')?.textContent;
  document.title = heading ? `${heading} · CubeCoach` : 'CubeCoach';
}

/** To the top of the new page, or to the group in the address. */
function place(): void {
  const [section, slug] = route(), group = section === 'group' && document.querySelector(`[data-group="${CSS.escape(slug ?? '')}"]`);
  if (group) group.scrollIntoView(); else scrollTo(0, 0);
}

addEventListener('hashchange', () => { render(); place(); });
render();
if (route()[0] === 'group') place();
