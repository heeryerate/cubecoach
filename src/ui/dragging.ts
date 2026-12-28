import type { TwistyPlayer } from 'cubing/twisty';
import { stepLabel } from '../sim/square1';
import { arrowsFor, facetAt, pick, type Arrow, type Facet, type Point, type Project, type Solid, type Vec } from '../sim/drag';

/** The block under a point: its outline, where its arrows start, and the arrows. All in pixels inside the view. */
export interface Held { outline: Point[]; from: Point; arrows: Arrow[] }
export type Hold = (at: Point) => Held | undefined;

const FAR_ENOUGH = 24, ARROW = 46; // pixels

/** One of the player's two views: its camera, what it draws on, and how to have it drawn again. */
export type View = { camera: Camera; canvas: HTMLCanvasElement; render(): void };
type Vantage = Awaited<ReturnType<TwistyPlayer['experimentalCurrentVantages']>> extends Iterable<infer V> ? V : never;
type Camera = Awaited<ReturnType<Vantage['camera']>>;

/** The player's front and back view. It makes them some time after it is put on the page. */
export async function viewsOf(player: TwistyPlayer, signal: AbortSignal): Promise<View[]> {
  for (let i = 0; i < 400 && !signal.aborted; i++) {
    const found = [...await player.experimentalCurrentVantages()];
    if (found.length === 2) return Promise.all(found.map(async (v) => ({ camera: await v.camera(), canvas: (await v.canvasInfo()).canvas, render: () => v.scheduleRender() })));
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error('the player shows no front and back view');
}

/** The library's element around the two views, if it is still made that way. */
export function holderOf(views: View[]): HTMLElement | undefined {
  const root = views[0]?.canvas.getRootNode();
  return (root instanceof ShadowRoot && root.host.parentElement) || undefined;
}

/** How a view draws: where a point of the puzzle lands, in pixels inside `base`, where the camera is, and the view's box there. */
export interface Projection { project: Project; eye: Vec; box: { left: number; top: number; width: number; height: number }; camera: Camera }
/** The two views as they draw now, the later (on top, where they overlap) last. A view of no size, hidden, is left out. */
export function projections(views: View[], base: Element): Projection[] {
  const b = base.getBoundingClientRect();
  return views.flatMap(({ camera, canvas }) => {
    const r = canvas.getBoundingClientRect(), left = r.left - b.left, top = r.top - b.top;
    if (r.width === 0 || r.height === 0) return [];
    camera.updateMatrixWorld();
    const look = camera.matrixWorldInverse.elements, lens = camera.projectionMatrix.elements;
    const project: Project = (p) => {
      const [a, c, , w] = times(lens, times(look, [...p, 1]));
      return [left + (a! / w! + 1) / 2 * r.width, top + (1 - c! / w!) / 2 * r.height];
    };
    return [{ project, eye: [camera.position.x, camera.position.y, camera.position.z] as Vec, box: { left, top, width: r.width, height: r.height }, camera }];
  });
}

/** The facet drawn at a point, in whichever view is there (the one on top where they overlap), and how that view draws. */
export function facetUnder(views: View[], base: Element, solid: Solid, [x, y]: Point): { facet: Facet; view: Projection; at: Vec } | undefined {
  for (const view of projections(views, base).reverse()) {
    const { box: { left, top, width, height }, camera, eye, project } = view;
    if (x < left || y < top || x >= left + width || y >= top + height) continue;
    const [p, q, r3, w] = times(camera.matrixWorld.elements, times(camera.projectionMatrixInverse.elements,
      [(x - left) / width * 2 - 1, 1 - (y - top) / height * 2, 1, 1])); // a far point under the pointer
    const ray: Vec = [p! / w! - eye[0], q! / w! - eye[1], r3! / w! - eye[2]];
    const facet = facetAt(solid, project, eye, [x, y], ray);
    if (!facet) return undefined;
    const far = (facet.normal[0] * (facet.centre[0] - eye[0]) + facet.normal[1] * (facet.centre[1] - eye[1]) + facet.normal[2] * (facet.centre[2] - eye[2])) /
      (facet.normal[0] * ray[0] + facet.normal[1] * ray[1] + facet.normal[2] * ray[2]);
    return { facet, view, at: [0, 1, 2].map((i) => eye[i]! + ray[i]! * far) as unknown as Vec }; // where the ray meets the sticker
  }
  return undefined;
}

/** Finds the block at a point in either of the two views. Where they overlap (the back as a thumbnail on the front) the later one, on top, counts. */
export function solidHold(player: TwistyPlayer, views: View[], solidNow: () => Solid): Hold {
  return (at) => {
    const solid = solidNow(), found = facetUnder(views, player, solid, at);
    if (!found) return undefined;
    const { facet, view: { project }, at: pressed } = found, arrows = arrowsFor(solid, facet, project, pressed);
    return arrows.length ? { outline: facet.outline.map(project), from: project(facet.centre), arrows } : undefined;
  };
}
/** A 4x4 matrix, stored by columns, times a vector. */
const times = (m: ArrayLike<number>, v: number[]): number[] =>
  [0, 1, 2, 3].map((r) => m[r]! * v[0]! + m[r + 4]! * v[1]! + m[r + 8]! * v[2]! + m[r + 12]! * v[3]!);

/** Finds the square at a point of a flat grid, which is drawn as large as fits in the middle of the view. */
/** A square of a flat grid (Loopover) in the view: its left, its top, and its size, in pixels. */
export function gridSquare(view: HTMLElement, grid: { side: number; margin: number }, square: number): [number, number, number] {
  const { clientWidth: w, clientHeight: h } = view, size = Math.min(w, h) / (grid.side + 2 * grid.margin);
  const left = w / 2 - size * grid.side / 2, top = h / 2 - size * grid.side / 2;
  return [left + (square % grid.side) * size, top + Math.floor(square / grid.side) * size, size];
}

export function gridHold(view: HTMLElement, grid: { side: number; margin: number }, arrows: (square: number) => Arrow[]): Hold {
  return ([x, y]) => {
    const { clientWidth: w, clientHeight: h } = view, size = Math.min(w, h) / (grid.side + 2 * grid.margin);
    const left = w / 2 - size * grid.side / 2, top = h / 2 - size * grid.side / 2;
    const column = Math.floor((x - left) / size), row = Math.floor((y - top) / size);
    if (Math.min(column, row) < 0 || Math.max(column, row) >= grid.side) return undefined;
    const corner = (dx: number, dy: number): Point => [left + (column + dx) * size, top + (row + dy) * size];
    return { outline: [corner(0, 0), corner(1, 0), corner(1, 1), corner(0, 1)], from: corner(.5, .5), arrows: arrows(row * grid.side + column) };
  };
}

interface Actions {
  /** Whether the puzzle may be turned now. */
  free(): boolean;
  /** A block is taken hold of. */
  hold(): void;
  turn(arrow: Arrow): void;
  /** Marking: whether a press here, let go without dragging, means a piece (a tap), and the tap itself. */
  tappable?(at: Point): boolean;
  tap?(at: Point): void;
}
const TAP = 6; // pixels a tap may move

/** Press a block, drag along one of its arrows and let go, and the turn is made. Anything else is left to the player, which turns the view.
 *  `canvases` are what it draws on: they set their own mouse pointer. */
export function turnByDragging(view: HTMLElement, hold: Hold, act: Actions, signal: AbortSignal, canvases: HTMLElement[] = []): void {
  view.classList.add('turnable');
  let now: { id: number; start: Point; held?: Held; shown?: SVGSVGElement; marks: Map<Arrow, SVGGElement>; /** The arrow highlighted: the turn made on release. */ meant?: Arrow; /** Called off: no turn, no tap. */ off?: boolean } | undefined;
  const place = (e: PointerEvent): Point => {
    const r = view.getBoundingClientRect();
    return [e.clientX - r.left - view.clientLeft, e.clientY - r.top - view.clientTop];
  };
  const letGo = () => { now?.shown?.remove(); if (now) { now.shown = undefined; now.held = undefined; now.meant = undefined; } };
  const ours = (e: Event) => { e.preventDefault(); e.stopPropagation(); }; // kept from the player below

  view.addEventListener('pointerdown', (e) => {
    if (now) { if (e.pointerId !== now.id) { letGo(); now.off = true; ours(e); } return; } // a second finger calls it off
    if (e.button !== 0 || (e.target instanceof Element && e.target.closest('button'))) return;
    const start = place(e), held = hold(start);
    if (!held && !act.tappable?.(start)) return;
    ours(e);
    (document.activeElement as HTMLElement | null)?.blur(); // as a click elsewhere would, so that space is the timer's
    now = { id: e.pointerId, start, marks: new Map() };
    view.setPointerCapture(e.pointerId);
    if (!act.free() || !held) return;
    act.hold();
    now.held = held;
    now.shown = draw(held, view.clientWidth, view.clientHeight, now.marks);
    view.append(now.shown);
  }, { signal, capture: true });

  view.addEventListener('pointermove', (e) => {
    if (!now) { // show what a press would do here
      if (e.pointerType !== 'mouse' || e.buttons !== 0) return;
      const block = !!hold(place(e));
      view.style.cursor = block ? 'grab' : '';
      for (const c of canvases) c.style.cursor = block ? 'grab' : 'move';
      return;
    }
    if (e.pointerId !== now.id) return;
    ours(e);
    if (!now.held) return;
    const [x, y] = place(e), dx = x - now.start[0], dy = y - now.start[1];
    // Only highlighted: the turn is made when the button or finger is lifted (the user's wish), so a drag can still change its mind.
    now.meant = Math.hypot(dx, dy) >= FAR_ENOUGH ? pick(now.held.arrows, dx, dy) : undefined;
    for (const [a, g] of now.marks) g.classList.toggle('meant', a === now.meant);
  }, { signal, capture: true });

  const end = (made: boolean) => (e: PointerEvent) => {
    if (e.pointerId !== now?.id) return;
    const meant = made ? now.meant : undefined, [x, y] = place(e), tapped = made && !meant && !now.off && Math.hypot(x - now.start[0], y - now.start[1]) < TAP;
    const start = now.start;
    letGo();
    now = undefined;
    if (meant && act.free()) act.turn(meant);
    else if (tapped && act.tappable?.(start)) act.tap?.(start);
  };
  view.addEventListener('pointerup', end(true), { signal, capture: true });
  view.addEventListener('pointercancel', end(false), { signal, capture: true });
  addEventListener('keydown', (e) => { if (e.key === 'Escape') { letGo(); if (now) now.off = true; } }, { signal });
  signal.addEventListener('abort', letGo);
}

const svg = <K extends keyof SVGElementTagNameMap>(tag: K, props: Record<string, string | number>, ...children: (Node | string)[]): SVGElementTagNameMap[K] => {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(props)) el.setAttribute(k, String(v));
  el.append(...children);
  return el;
};

/** The held block and its named arrows, over a view of this size. */
function draw(held: Held, width: number, height: number, marks: Map<Arrow, SVGGElement>): SVGSVGElement {
  const [cx, cy] = held.from, names: { x: number; y: number; w: number }[] = [], tall = 20;
  const within = (v: number, half: number, size: number) => Math.max(half + 2, Math.min(size - half - 2, v));
  const groups = held.arrows.map((a) => {
    const w = a.step.length * 8 + 10;
    // The name sits beyond the tip. Where arrows are close together, some are longer so that their names stay apart.
    const at = (length: number) => {
      const out = length + 5 + Math.abs(a.x) * w / 2 + Math.abs(a.y) * tall / 2;
      return { length, w, x: within(cx + a.x * out, w / 2, width), y: within(cy + a.y * out, tall / 2, height) };
    };
    const tries = [0, 1, 2, 3, 4, 5].map((i) => at(ARROW + i * tall));
    const name = tries.find((n) => names.every((o) => Math.abs(o.x - n.x) > (o.w + n.w) / 2 + 2 || Math.abs(o.y - n.y) > tall + 2)) ?? tries[0]!;
    names.push(name);
    const tip: Point = [cx + a.x * name.length, cy + a.y * name.length];
    const barb = (side: number) => `${tip[0] - a.x * 9 + a.y * 7 * side} ${tip[1] - a.y * 9 - a.x * 7 * side}`;
    const d = `M${cx + a.x * 8} ${cy + a.y * 8}L${tip.join(' ')}M${barb(1)}L${tip.join(' ')}L${barb(-1)}`;
    const g = svg('g', { 'data-step': a.step, 'data-x': a.x, 'data-y': a.y }, svg('path', { d }), svg('path', { d }),
      svg('rect', { x: name.x - w / 2, y: name.y - tall / 2, width: w, height: tall, rx: 4 }), svg('text', { x: name.x, y: name.y }, stepLabel(a.step)));
    marks.set(a, g);
    return g;
  });
  return svg('svg', { class: 'arrows', 'aria-hidden': 'true' },
    svg('polygon', { class: 'held', points: held.outline.map((p) => p.join()).join(' ') }), ...groups);
}
