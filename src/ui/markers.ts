import type { KPattern, KTransformation } from 'cubing/kpuzzle';
import type { TwistyPlayer } from 'cubing/twisty';
import type { Facet, Point, Solid, Vec } from '../sim/drag';
import { follow, keyOf, type Kind, type Slot } from '../sim/marks';
import { gridSquare, projections, type View } from './dragging';

// Marked pieces, drawn over the player's views (the user's wish): a gold outline round each sticker of a marked block. While the Marker is off they
// are hidden, not dropped. One drawing for every puzzle, whether the library or ui/box-view.ts draws it; Loopover's flat grid has its own. Hidden while
// a turn is shown, drawn again when it ends.

const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const minus = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const NS = 'http://www.w3.org/2000/svg';
const svg = (tag: string, props: Record<string, string | number>) => {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(props)) el.setAttribute(k, String(v));
  return el;
};

export interface Markers {
  /** Marks the block at a facet (or a square of Loopover's grid), or unmarks it. */
  toggle(facet: Facet): 'marked' | 'unmarked' | undefined;
  /** Shows the marks, or hides them and keeps them. */
  shown(on: boolean): void;
  /** Draws again, for a new position. */
  redraw(): void;
  /** Draws again, for a new view of the same position. */
  refresh(): void;
}

interface Common {
  view: HTMLElement; player: TwistyPlayer; signal: AbortSignal;
  /** The position now, and the turns that led to it from the solved puzzle: both the same objects while it lasts. */
  pattern: () => KPattern; turned: () => KTransformation;
}
type Options = Common & ({ views: View[]; solidNow: () => Solid; kind: Kind } | { grid: { side: number; margin: number } });

export function markers(options: Options): Markers {
  const { view, player, signal, pattern, turned } = options;
  /** Each mark: the places of its block in the solved puzzle. */
  let marks: Slot[][] = [];
  const layer = svg('svg', { class: 'markers', 'aria-hidden': 'true' }) as SVGSVGElement;
  view.append(layer);

  /** The places of marked blocks now. */
  let made: { turned: KTransformation; count: number; keys: Set<string> } | undefined;
  function placesNow(): Set<string> {
    const t = turned();
    if (made && made.turned === t && made.count === marks.length) return made.keys;
    const { now } = follow(t);
    return (made = { turned: t, count: marks.length, keys: new Set(marks.flat().map((s) => keyOf(now(s)))) }).keys;
  }

  let hidden = false, off = true, queued = false;
  function draw(): void {
    queued = false;
    layer.replaceChildren();
    if (hidden || off || !marks.length || signal.aborted) return;
    const keys = placesNow();
    if ('grid' in options) { // Loopover: a square round each marked tile
      for (const k of keys) {
        const [x, y, size] = gridSquare(view, options.grid, Number(k.split(' ')[1]));
        const d = `M${x.toFixed(1)} ${y.toFixed(1)}h${size.toFixed(1)}v${size.toFixed(1)}h${(-size).toFixed(1)}z`;
        layer.append(svg('path', { class: 'mark-edge', d }), svg('path', { class: 'mark-line', d }));
      }
      return;
    }
    const { views, solidNow, kind } = options, now = pattern(), solid = solidNow();
    // Each marked sticker's facets (a curved one has many).
    const groups = new Map<string, Facet[]>();
    for (const f of solid.facets) {
      const s = kind.slot(f, now);
      if (!s || !keys.has(keyOf(s))) continue;
      const k = `${keyOf(s)} ${s.ori}`;
      groups.set(k, [...(groups.get(k) ?? []), f]);
    }
    for (const { project, eye, box } of projections(views, view)) {
      const frame = svg('svg', { x: box.left, y: box.top, width: box.width, height: box.height, viewBox: `${box.left} ${box.top} ${box.width} ${box.height}` });
      const facing = (centre: Vec, normal: Vec) => dot(normal, minus(eye, centre)) > 1e-9;
      // The outline of each sticker: the edges of its facets in sight that no other of them shares.
      let d = '';
      for (const facets of groups.values()) {
        const edges = new Map<string, [Vec, Vec] | undefined>(), key = (p: Vec) => p.map((n) => n.toFixed(4)).join();
        for (const f of facets) {
          if (!facing(f.centre, f.normal)) continue;
          f.outline.forEach((p, i) => {
            const q = f.outline[(i + 1) % f.outline.length]!, k = [key(p), key(q)].sort().join('|');
            edges.set(k, edges.has(k) ? undefined : [p, q]);
          });
        }
        for (const e of edges.values()) if (e) { const [a, b] = e.map(project); d += `M${a![0].toFixed(1)} ${a![1].toFixed(1)}L${b![0].toFixed(1)} ${b![1].toFixed(1)}`; }
      }
      if (d) frame.append(svg('path', { class: 'mark-edge', d }), svg('path', { class: 'mark-line', d }));
      layer.append(frame);
    }
  }
  const later = () => { if (!queued) { queued = true; requestAnimationFrame(draw); } };

  // Hidden while a turn is shown: the drawing would lag behind it.
  const heard = ({ movesInProgress }: { movesInProgress: unknown[] }) => {
    const busy = movesInProgress.length > 0;
    if (busy !== hidden) { hidden = busy; later(); }
  };
  player.experimentalModel.legacyPosition.addFreshListener(heard as never);
  const resized = new ResizeObserver(later);
  resized.observe(view);
  if ('views' in options) for (const v of options.views) resized.observe(v.canvas);
  signal.addEventListener('abort', () => { resized.disconnect(); player.experimentalModel.legacyPosition.removeFreshListener(heard as never); layer.remove(); });

  return {
    toggle(facet) {
      const now = pattern(), { home } = follow(turned());
      const block = 'grid' in options ? [{ orbit: 'SQUARES', ord: facet.ord }]
        : options.kind.outer(facet, now) ? options.kind.block(facet, now) : [];
      if (!block.length) return undefined;
      const homes = new Set(block.map((s) => keyOf(home(s)))), had = marks.find((m) => m.some((s) => homes.has(keyOf(s))));
      marks = had ? marks.filter((m) => m !== had) : [...marks, block.map(home)];
      made = undefined; later();
      return had ? 'unmarked' : 'marked';
    },
    shown(on) { off = !on; later(); },
    redraw() { made = undefined; later(); },
    refresh: () => later(),
  };
}

/** The square of Loopover's grid under a point, as a facet to toggle. */
export function squareAt(view: HTMLElement, grid: { side: number; margin: number }, [x, y]: Point): Facet | undefined {
  const [left, top, size] = gridSquare(view, grid, 0), column = Math.floor((x - left) / size), row = Math.floor((y - top) / size);
  if (Math.min(column, row) < 0 || Math.max(column, row) >= grid.side) return undefined;
  return { orbit: 'SQUARES', ord: row * grid.side + column, ori: 0, outline: [], centre: [0, 0, 0], normal: [0, 0, 1] };
}
