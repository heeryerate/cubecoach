import { t } from '../text';
import { h } from './dom';

/** Set on a simulator that fills the screen. */
const FULL = 'full';
export const someFull = (): boolean => !!document.querySelector(`.simulator.${FULL}`);

/**
 * The button that makes a simulator fill the screen, and back. Where the browser has no full screen for web pages it fills the window. A `full` event tells
 * the rest of the page, which cannot be used meanwhile.
 */
export function fullScreenButton(root: HTMLElement, signal: AbortSignal): HTMLElement {
  const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), line = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  icon.setAttribute('viewBox', '0 0 16 16');
  icon.setAttribute('aria-hidden', 'true');
  icon.append(line);
  const name = h('span', {}), button = h('button', { type: 'button', class: 'full-screen', onclick: () => (isFull() ? leave() : enter()) });
  button.append(icon, name);
  const isFull = () => root.classList.contains(FULL);
  let others: Element[] = [], scrolled = 0;

  function draw(): void {
    root.classList.toggle(FULL, !isFull());
    label();
  }
  function label(): void {
    name.textContent = t(isFull() ? 'fullScreenExit' : 'fullScreen');
    button.setAttribute('aria-label', name.textContent);
    button.title = name.textContent;
    line.setAttribute('d', isFull() ? 'M6 2v4H2M10 2v4h4M6 14v-4H2M10 14v-4h4' : 'M2 6V2h4M14 6V2h-4M2 10v4h4M14 10v4h-4');
  }
  function enter(): void {
    scrolled = scrollY;
    draw();
    for (let el: Element = root; el !== document.body && el.parentElement; el = el.parentElement) {
      others.push(...[...el.parentElement.children].filter((c) => c !== el && !c.hasAttribute('inert')));
    }
    for (const o of others) o.setAttribute('inert', '');
    root.dispatchEvent(new CustomEvent('full', { bubbles: true }));
    root.requestFullscreen?.().then(() => { if (!isFull()) release(); }, () => { /* it fills the window */ });
  }
  function release(): void { if (document.fullscreenElement === root) document.exitFullscreen().catch(() => {}); }
  function leave(): void {
    if (!isFull()) return;
    draw();
    for (const o of others) o.removeAttribute('inert');
    others = [];
    release();
    scrollTo(0, scrolled);
  }
  document.addEventListener('fullscreenchange', () => { if (document.fullscreenElement !== root) leave(); }, { signal });
  // The browser's own full screen takes Esc for itself. A drag under way is called off first.
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && !root.querySelector('.arrows')) leave(); }, { signal });
  signal.addEventListener('abort', leave);
  label();
  return button;
}

/** While it is full and taller than wide, the views stand one above the other. `holder` is the library's element around them. */
export function stackViews(root: HTMLElement, view: HTMLElement, holder: HTMLElement, signal: AbortSignal): void {
  const watch = new ResizeObserver(() => {
    const stacked = root.classList.contains(FULL) && view.clientHeight > view.clientWidth;
    view.classList.toggle('stacked', stacked);
    holder.style.gridTemplate = stacked ? 'repeat(2, minmax(0, 1fr)) / minmax(0, 1fr)' : '';
  });
  watch.observe(view);
  signal.addEventListener('abort', () => watch.disconnect());
}
