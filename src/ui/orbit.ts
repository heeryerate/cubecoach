import type { TwistyPlayer } from 'cubing/twisty';
import type { View } from './dragging';

type V3 = [number, number, number];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const scale = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: V3): V3 => scale(a, 1 / Math.hypot(...a));
/** `v` turned about the unit axis `k` by `angle` radians. */
const turned = (v: V3, k: V3, angle: number): V3 => {
  const c = Math.cos(angle), s = Math.sin(angle);
  return add(add(scale(v, c), scale(cross(k, v), s)), scale(k, dot(k, v) * (1 - c)));
};

/** The way the two views look at the puzzle. */
export interface FreeView {
  /** Back to where they started. */
  reset(): void;
  atHome(): boolean;
  /** Called whenever the views turn. */
  onChange(f: () => void): void;
}

/** A drag across a whole view turns the puzzle this far, in radians. */
const PER_VIEW = Math.PI;
/** A flick slows down by e in this time, ms; from at most this speed, pixels a ms, until it is this slow. So it ends within about half a second. */
const GLIDE = 120, FASTEST = 1.5, SLOWEST = .02;

/**
 * Turns the views by dragging beside the puzzle in either of them, freely: over the top too, to any view. The puzzle turns under the
 * pointer like a ball. The two views stay linked: the second always looks from the opposite side, as the library's back view does.
 * The library's own dragging, which stops at the top and bottom, is turned off; its cameras are set here.
 */
export async function freeView(player: TwistyPlayer, view: HTMLElement, views: View[], signal: AbortSignal): Promise<FreeView> {
  const { orbitCoordinates } = player.experimentalModel.twistySceneModel;
  const { latitude, longitude, distance } = await orbitCoordinates.get();
  const lat = latitude * Math.PI / 180, long = longitude * Math.PI / 180;
  // Where the front camera is, seen from the middle, and which way is up for it. As the library places it.
  const homeAt: V3 = [Math.cos(lat) * Math.sin(long), Math.sin(lat), Math.cos(lat) * Math.cos(long)];
  const homeUp = unit(add([0, 1, 0], scale(homeAt, -homeAt[1])));
  let at = homeAt, up = homeUp;
  const listeners: (() => void)[] = [];

  function apply(): void {
    views.forEach(({ camera, render }, i) => {
      const p = scale(at, i === 0 ? distance : -distance);
      camera.position.set(...p);
      camera.up.set(...up);
      camera.lookAt(0, 0, 0);
      camera.updateMatrixWorld();
      render();
    });
    view.dataset.facing = [...at, ...up].map((n) => n.toFixed(3)).join(' ');
    for (const f of listeners) f();
  }
  /** A drag of (dx, dy) pixels in view `i`. */
  function drag(i: number, dx: number, dy: number): void {
    const canvas = views[i]!.canvas, size = Math.min(canvas.clientWidth, canvas.clientHeight) || 1;
    const angle = Math.hypot(dx, dy) / size * PER_VIEW;
    if (!angle) return;
    const toward = i === 0 ? at : scale(at, -1), right = unit(cross(up, toward));
    const axis = unit(add(scale(up, dx), scale(right, dy))); // the puzzle turns about it; the cameras the other way
    at = unit(turned(at, axis, -angle));
    up = turned(up, axis, -angle);
    up = unit(add(up, scale(at, -dot(up, at))));
    apply();
  }

  player.experimentalDragInput = 'none';
  // The library sets its cameras again whenever its own coordinates change, at least once at the start: then they are set back.
  const again = () => setTimeout(apply, 0);
  orbitCoordinates.addFreshListener(again);
  signal.addEventListener('abort', () => orbitCoordinates.removeFreshListener(again));
  for (const { canvas } of views) canvas.style.touchAction = 'none';

  let now: { id: number; i: number; x: number; y: number; t: number; vx: number; vy: number } | undefined, glide = 0;
  /** The view under the pointer; where they overlap, the later one, on top. */
  const which = (e: PointerEvent) => {
    for (let i = views.length - 1; i >= 0; i--) {
      const r = views[i]!.canvas.getBoundingClientRect();
      if (e.clientX >= r.left && e.clientX < r.right && e.clientY >= r.top && e.clientY < r.bottom) return i;
    }
    return -1;
  };
  view.addEventListener('pointerdown', (e) => {
    if (now || e.button !== 0 || e.defaultPrevented || (e.target instanceof Element && e.target.closest('button'))) return;
    const i = which(e);
    if (i < 0) return;
    cancelAnimationFrame(glide);
    now = { id: e.pointerId, i, x: e.clientX, y: e.clientY, t: e.timeStamp, vx: 0, vy: 0 };
    view.setPointerCapture(e.pointerId);
    e.preventDefault();
  }, { signal });
  view.addEventListener('pointermove', (e) => {
    if (e.pointerId !== now?.id) return;
    const dx = e.clientX - now.x, dy = e.clientY - now.y, dt = Math.max(1, e.timeStamp - now.t);
    now = { ...now, x: e.clientX, y: e.clientY, t: e.timeStamp, vx: dx / dt, vy: dy / dt };
    drag(now.i, dx, dy);
  }, { signal });
  const end = (e: PointerEvent) => {
    if (e.pointerId !== now?.id) return;
    const { i, vx, vy, t } = now;
    now = undefined;
    if (e.type !== 'pointerup' || e.timeStamp - t > 60 || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const fast = Math.hypot(vx, vy), cap = fast > FASTEST ? FASTEST / fast : 1;
    let speed: [number, number] = [vx * cap, vy * cap], last = performance.now();
    const step = (time: number) => {
      const dt = time - last; last = time;
      drag(i, speed[0] * dt, speed[1] * dt);
      speed = [speed[0] * Math.exp(-dt / GLIDE), speed[1] * Math.exp(-dt / GLIDE)];
      if (Math.hypot(...speed) > SLOWEST && !signal.aborted) glide = requestAnimationFrame(step);
    };
    glide = requestAnimationFrame(step);
  };
  view.addEventListener('pointerup', end, { signal });
  view.addEventListener('pointercancel', end, { signal });
  signal.addEventListener('abort', () => cancelAnimationFrame(glide));

  apply();
  return {
    reset() { cancelAnimationFrame(glide); at = homeAt; up = homeUp; apply(); },
    atHome: () => dot(at, homeAt) > Math.cos(.5 * Math.PI / 180) && dot(up, homeUp) > Math.cos(.5 * Math.PI / 180),
    onChange(f) { listeners.push(f); },
  };
}
