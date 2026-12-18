import { t } from '../text';
import type { Store } from '../store';
import { h } from './dom';

function download(name: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  h('a', { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

/** Shown while times that could not be read are set aside. */
export function unreadableWarning(store: Store, changed: () => void): HTMLElement | false {
  const bad = store.unreadable();
  return bad.length > 0 && h('div', { class: 'warning' }, h('p', {}, t('unreadable')),
    h('button', { type: 'button', onclick: () => download('cubecoach-unreadable.txt', bad.join('\n')) }, t('download')), ' ',
    h('button', { type: 'button', onclick: () => { store.discardUnreadable(); changed(); } }, t('discard')));
}
