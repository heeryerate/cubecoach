import './style.css';
import { t } from './text';
import { GROUPS, puzzleById } from './puzzles';
import { Store } from './store';
import { cubePage } from './ui/cube';
import { h } from './ui/dom';
import { homePage } from './ui/home';
import { tabs } from './ui/tabs';
import { timerPage } from './ui/timer-page';

const store = new Store(localStorage);
const app = document.getElementById('app')!;
let leave = new AbortController();

function page(section: string, slug: string | undefined, query: URLSearchParams): HTMLElement | undefined {
  if (section === 'timer') return timerPage(store, leave.signal, slug);
  // #/notes was a page of its own once.
  if (!slug) return ['', 'collection', 'notes'].includes(section) ? homePage(store, leave.signal) : undefined;
  if (section === 'group') return (GROUPS as readonly string[]).includes(slug) ? homePage(store, leave.signal) : undefined;
  if (section === 'collection' || section === 'c') return cubePage(slug, store, leave.signal, query); // c: short, in shared links
  return undefined;
}

/** `#/<section>/<slug>?<query>`. The query carries a shared scramble. */
function route(): [string, string | undefined, URLSearchParams] {
  const [path = '', query = ''] = location.hash.replace(/^#?\/?/, '').split('?');
  const [section = '', slug] = path.split('/').filter(Boolean);
  try { return [section, slug && decodeURIComponent(slug), new URLSearchParams(query)]; } catch { return ['?', undefined, new URLSearchParams()]; }
}

function render(): void {
  leave.abort();
  leave = new AbortController();
  const [section, slug, query] = route();
  const main = page(section, slug, query) ?? h('main', {}, h('p', {}, t('notFound')), h('p', {}, h('a', { href: '#/' }, t('allPuzzles'))));
  main.dataset.page = slug ? `${section}/${slug}` : section;
  const timer = h('a', { class: 'button timer-link', href: '#/timer', 'aria-current': section === 'timer' ? 'page' : undefined }, t('timer'));
  app.replaceChildren(
    h('header', { class: main.classList.contains('home') ? 'at-home' : undefined }, h('div', { class: 'top' },
      h('div', { class: 'title' }, h('a', { class: 'name', href: '#/' }, 'Cube', h('span', {}, 'Coach')), timer),
      ...tabs(main, (section === 'collection' || section === 'c') && slug ? puzzleById(slug)?.group : undefined, leave.signal))),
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
