import type { TwistyPlayer } from 'cubing/twisty';
import { t } from '../text';
import type { PuzzleType } from '../puzzles';
import { steps } from '../sim/session';
import { h } from './dom';
import type { Store } from '../store';
import { backViews } from './backview';
import { viewsOf } from './dragging';
import { freeView } from './orbit';
import { makePlayer } from './simulator';

export interface ScrambledView {
  el: HTMLElement;
  /** The scramble to show, or none while the next one is made. */
  show(scramble: string | undefined): void;
}

/**
 * A puzzle as the scramble leaves it, to compare a real one with: front and back, turned around by dragging,
 * but locked: nothing here turns a layer. `signal` ends it.
 */
export function scrambledView(puzzle: PuzzleType, signal: AbortSignal, store?: Store): ScrambledView {
  const el = h('div', { class: 'view scrambled-view' + (puzzle.flat ? ' flat' : ''), 'aria-label': t('scrambledPuzzle') });
  const waiting = h('p', { class: 'waiting' }, t('scrambling'));
  let player: TwistyPlayer | undefined, wanted: string | undefined;

  function draw(): void {
    waiting.hidden = wanted !== undefined;
    el.toggleAttribute('data-shown', wanted !== undefined && !!player);
    if (!player || wanted === undefined) return;
    player.experimentalSetupAlg = steps(wanted).join(' ');
    player.alg = '';
    player.timestamp = 'start';
  }

  el.replaceChildren(h('p', {}, t('simLoading')));
  makePlayer(puzzle, el, signal).then((made) => {
    if (!made) return;
    [player] = made;
    el.append(waiting);
    draw();
    // Turned around freely, as in the simulator. If the library has changed, its own dragging stays.
    if (!puzzle.flat) viewsOf(made[0], signal).then((views) => { backViews(el, el, views, store, signal); return freeView(made[0], el, views, signal); }).catch((e) => { if (!signal.aborted) console.error(e); });
  }, (e) => {
    console.error(e);
    if (!signal.aborted) el.replaceChildren(h('p', {}, t('simFailed')));
  });
  signal.addEventListener('abort', () => { player?.pause(); player?.remove(); });

  return { el, show(scramble) { wanted = scramble; draw(); } };
}
