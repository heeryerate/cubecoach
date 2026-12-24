import { invert } from './session';

/**
 * Short links: a list of steps as a few URL-safe characters (the user's wish, 2026-12-22).
 * A step is its place in the puzzle's list of steps (`stepList`), in base 64: one character for the first 47 places, where the
 * simulator's own turns are, two or three for the others. A step not in the list is spelled out. The first character is the format.
 * Old links depend on the order of the list: change it only with a new format character.
 */
const DIGITS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const FORMAT = 'A';
/** One character for the first 47 places of a list, two for the next 768, three after that. */
const ONE = 48, TWO = 60;
const ENDINGS = ['', "'", '2', "2'", '++', '--'];
/** Ends a step spelled out. Not a digit, and kept as it is in an address. */
const END = '.', ESCAPE = '*';

/**
 * Every step a puzzle may have, in a fixed order. `first`: the simulator's main turns, which come first and so take one
 * character; `names`: the library's move names. Then steps the scrambles write in other ways (wide turns `3Rw`, Pyraminx `U`,
 * Clock `UR3+`, Square-1 pairs, rotations).
 */
export function stepList(first: readonly string[], allNames: readonly string[], puzzleId: string): string[] {
  // Square-1's left flip came after links were shared: it comes last, so the places before it stay as they were.
  const names = allNames.filter((n) => n !== '_LSLASH_');
  const own = new Set<string>();
  for (const name of first) for (const end of ENDINGS) own.add(name + end);
  const more = new Set<string>();
  for (const name of names) for (const end of ENDINGS) more.add(name + end);
  const families = new Set(['x', 'y', 'z']);
  for (const name of names) {
    const bare = name.replace(/^\d+/, '').replace(/w$/, '');
    if (!/^[A-Za-z]+$/.test(bare)) continue;
    for (const f of [bare, bare.toUpperCase(), bare.toLowerCase()]) {
      families.add(f); families.add(f + 'w');
      for (let k = 2; k <= 7; k++) { families.add(`${k}${f}`); families.add(`${k}${f}w`); }
    }
  }
  if (puzzleId === 'clock') for (const f of ['U', 'R', 'D', 'L', 'ALL', 'UR', 'DR', 'DL', 'UL']) families.add(f);
  for (const f of families) for (const end of ENDINGS) more.add(f + end);
  if (puzzleId === 'clock') for (const f of families) for (let k = 0; k <= 6; k++) { more.add(`${f}${k}+`); more.add(`${f}${k}-`); }
  if (puzzleId === 'square1') {
    more.add('/');
    for (let a = -11; a <= 11; a++) for (let b = -11; b <= 11; b++) more.add(`(${a}, ${b})`);
    for (let k = 3; k <= 11; k++) { more.add(`E${k}`); more.add(`E${k}'`); } // the middle layer, as a drag writes it
  }
  const list = [...[...own].sort(), ...[...more].filter((s) => !own.has(s)).sort()];
  return allNames.includes('_LSLASH_') ? [...list, '_LSLASH_'] : list;
}

/** The same step written alike: a Square-1 pair with one space. */
const plain = (step: string) => step.replace(/^\(\s*(-?\d+)\s*,\s*(-?\d+)\s*\)$/, '($1, $2)');

/** A place in the list, 0 for "spelled out", in one to three characters. */
function number(n: number): string {
  if (n < ONE) return DIGITS[n]!;
  n -= ONE;
  if (n < (TWO - ONE) * 64) return DIGITS[ONE + Math.floor(n / 64)]! + DIGITS[n % 64]!;
  n -= (TWO - ONE) * 64;
  return DIGITS[TWO + Math.floor(n / 4096)]! + DIGITS[Math.floor(n / 64) % 64]! + DIGITS[n % 64]!;
}

export function encodeSteps(list: readonly string[], steps: readonly string[]): string {
  const at = new Map(list.map((s, i) => [s, i + 1]));
  let code = FORMAT;
  for (const step of steps) {
    const i = at.get(plain(step));
    if (i !== undefined) { code += number(i); continue; }
    code += number(0) + [...step].map((c) => /[A-Za-z0-9]/.test(c) ? c : ESCAPE + c.charCodeAt(0).toString(16).padStart(2, '0')).join('') + END;
  }
  return code;
}

/** The steps of a code, or undefined if it is not one of this list. */
export function decodeSteps(list: readonly string[], code: string): string[] | undefined {
  if (code[0] !== FORMAT) return undefined;
  const out: string[] = [];
  const digit = (i: number) => DIGITS.indexOf(code[i] ?? '');
  for (let i = 1; i < code.length;) {
    const d = digit(i++);
    let n: number;
    if (d < 0) return undefined;
    if (d < ONE) n = d;
    else if (d < TWO) { const e = digit(i++); if (e < 0) return undefined; n = ONE + (d - ONE) * 64 + e; }
    else {
      const e = digit(i++), f = digit(i++);
      if (e < 0 || f < 0) return undefined;
      n = ONE + (TWO - ONE) * 64 + ((d - TWO) * 64 + e) * 64 + f;
    }
    if (n > 0) { const step = list[n - 1]; if (step === undefined) return undefined; out.push(step); continue; }
    const end = code.indexOf(END, i);
    if (end < 0) return undefined;
    const raw = code.slice(i, end);
    if (!/^(?:[A-Za-z0-9]|\*[0-9a-f]{2})+$/.test(raw)) return undefined;
    out.push(raw.replace(/\*([0-9a-f]{2})/g, (_, h: string) => String.fromCharCode(parseInt(h, 16))));
    i = end + 1;
  }
  return out;
}

/** The steps without any step that its next one undoes, again and again: the same position, fewer steps. */
export function dropReverses(steps: readonly string[], half?: ReadonlySet<string>): string[] {
  const out: string[] = [];
  for (const step of steps) {
    if (out.length && out[out.length - 1] === invert(step, half)) out.pop();
    else out.push(step);
  }
  return out;
}

/** The steps from one state to another, both given as steps from the solved puzzle: undo where they part, then on to the second. */
export function pathBetween(a: readonly string[], b: readonly string[], half?: ReadonlySet<string>): string[] {
  let k = 0;
  while (k < a.length && k < b.length && a[k] === b[k]) k++;
  return dropReverses([...a.slice(k).reverse().map((m) => invert(m, half)), ...b.slice(k)], half);
}
