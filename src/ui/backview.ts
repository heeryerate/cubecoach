import { t } from '../text';
import { BACK_VIEWS, type BackView, type Store } from '../store';
import { holderOf, type View } from './dragging';
import { h } from './dom';

/** The small picture of the back: this part of the view's shorter side, but at least this many pixels, this far from the corner. */
const THUMB = .28, THUMB_LEAST = 80, THUMB_GAP = 8;

const ICON: Record<BackView, string> = {
  off: 'M2.5 3.5h11v9h-11z',
  thumb: 'M2.5 3.5h11v9h-11zM2.5 7.5h4v-4',
  side: 'M1.5 3.5h5.5v9h-5.5zM9 3.5h5.5v9h-5.5z',
};
const NAME = { off: 'backOff', thumb: 'backThumb', side: 'backSide' } as const;

/**
 * Shows the view from behind as the user chose: not at all, small in the top left corner, or beside the front, as large (one above the other in
 * full screen when that is taller than wide). The library always keeps both views: changing its `backView` on a running player can stop it
 * showing new positions. So only the layout of its two views changes. `root` is the element that may fill the screen. A small switch on
 * the picture changes it; `store` keeps the choice.
 */
export function backViews(root: HTMLElement, view: HTMLElement, views: View[], store: Store | undefined, signal: AbortSignal): void {
  const found = holderOf(views);
  const [first, second] = views.map((v) => { const r = v.canvas.getRootNode(); return r instanceof ShadowRoot ? r.host as HTMLElement : undefined; });
  if (!found || !first || !second) return; // the library has changed: both stay as it shows them
  const holder = found, front = first, back = second;
  let mode: BackView = store?.settings().backView ?? 'thumb';

  const buttons = BACK_VIEWS.map((m) => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    svg.setAttribute('viewBox', '0 0 16 16');
    svg.setAttribute('aria-hidden', 'true');
    path.setAttribute('d', ICON[m]);
    svg.append(path);
    return h('button', { type: 'button', 'data-back': m, title: t(NAME[m]), 'aria-label': t(NAME[m]), onclick: () => {
      mode = m;
      store?.saveSettings({ backView: m });
      layout();
    } }, svg);
  });
  view.append(h('div', { class: 'back-switch', role: 'group', 'aria-label': t('backView') }, ...buttons));

  function layout(): void {
    const w = view.clientWidth, ht = view.clientHeight;
    const stacked = mode === 'side' && root.classList.contains('full') && ht > w;
    const size = Math.max(THUMB_LEAST, Math.round(Math.min(w, ht) * THUMB));
    view.classList.toggle('stacked', stacked);
    view.dataset.back = mode;
    view.style.setProperty('--thumb', `${size}px`);
    holder.style.position = 'relative';
    holder.style.gridTemplate = mode === 'side' ? (stacked ? 'repeat(2, minmax(0, 1fr)) / minmax(0, 1fr)' : '') : 'minmax(0, 1fr) / minmax(0, 1fr)';
    front.style.gridArea = mode === 'side' ? '' : '1 / 1';
    Object.assign(back.style, mode === 'thumb'
      ? { display: '', position: 'absolute', left: `${THUMB_GAP}px`, top: `${THUMB_GAP}px`, width: `${size}px`, height: `${size}px`, zIndex: '1',
          boxSizing: 'border-box', background: 'var(--card)', border: '1px solid var(--line)', borderRadius: '10px', boxShadow: 'var(--lift)' }
      : { display: mode === 'off' ? 'none' : '', position: '', left: '', top: '', width: '', height: '', zIndex: '', boxSizing: '', background: '', border: '',
          borderRadius: '', boxShadow: '' });
    for (const b of buttons) b.setAttribute('aria-pressed', String(b.dataset.back === mode));
  }
  const watch = new ResizeObserver(layout);
  watch.observe(view);
  signal.addEventListener('abort', () => watch.disconnect());
  layout();
}
