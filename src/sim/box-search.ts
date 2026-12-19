import { boxModel, groupsNow, type Box, type Group, type Size } from './box';

// A search for boxes that can lose their shape. Which turns are possible there depends on the position, which the library's search
// does not know. This one goes out from both ends, step by step, until they meet. It runs in a worker that is stopped at the time limit.

type Seen = Map<string, { from: string; step: string } | undefined>;

const write = (shown: ArrayLike<number>) => String.fromCharCode(...Array.from(shown, (n) => n + 65));
const read = (text: string) => Uint8Array.from(text, (c) => c.charCodeAt(0)).reduce<number[]>((out, n) => { out.push(n - 65); return out; }, []);

/** All positions one turn away. */
function around(model: Box, text: string, visit: (next: string, step: string) => void): void {
  const turn = (t: string, { from }: Group) => { let out = ''; for (const f of from) out += t[f]; return out; };
  for (const g of groupsNow(model, read(text))) {
    const once = turn(text, g);
    visit(once, g.step);
    if (g.half) continue;
    const twice = turn(once, g);
    visit(twice, `${g.name}2`);
    visit(turn(twice, g), `${g.name}'`);
  }
}
const undo = (step: string) => (step.endsWith('2') ? step : step.endsWith("'") ? step.slice(0, -1) : `${step}'`);

/** The steps from what the places show to the solved box, however it is held. */
export function searchBox(size: Size, shown: number[]): string[] {
  const model = boxModel(size), start = write(shown);
  const ends = [write(model.places.map((p) => p.home))]; // and every way of holding it
  for (const text of ends) {
    for (const from of model.wholes) {
      const held = from.map((f) => text[f]).join('');
      if (!ends.includes(held)) ends.push(held);
    }
  }
  if (ends.includes(start)) return [];
  const sides: { seen: Seen; edge: string[] }[] = [{ seen: new Map([[start, undefined]]), edge: [start] }, { seen: new Map(ends.map((e) => [e, undefined])), edge: ends }];
  while (sides.every((s) => s.edge.length)) {
    const [near, far] = sides[0]!.edge.length <= sides[1]!.edge.length ? [sides[0]!, sides[1]!] : [sides[1]!, sides[0]!];
    const next: string[] = [];
    for (const text of near.edge) {
      let met: string | undefined;
      around(model, text, (to, step) => {
        if (met !== undefined || near.seen.has(to)) return;
        near.seen.set(to, { from: text, step });
        next.push(to);
        if (far.seen.has(to)) met = to;
      });
      if (met === undefined) continue;
      const walk = (seen: Seen) => { const out: string[] = []; for (let at = seen.get(met!); at; at = seen.get(at.from)) out.push(at.step); return out; };
      return [...walk(sides[0]!.seen).reverse(), ...walk(sides[1]!.seen).map(undo)];
    }
    near.edge = next;
  }
  throw new Error('no way back');
}
