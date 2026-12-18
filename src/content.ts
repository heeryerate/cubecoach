import { Marked } from 'marked';
import { puzzleById } from './puzzles';

export interface Note {
  slug: string;
  title: string;
  html: string;
  /** Id of the puzzle it is about. */
  puzzle?: string;
  sample: boolean;
}

/** Turns the files under content/notes/ into notes. `problems` must be empty before publishing: a test checks it. */
export function buildContent(files: { json: Record<string, unknown>; md: Record<string, string>; photos: Record<string, string> }) {
  const problems: string[] = [];
  const notes: Note[] = [];
  const folders = new Set<string>();
  for (const path of [...Object.keys(files.json), ...Object.keys(files.md), ...Object.keys(files.photos)]) {
    const m = /^\/content\/notes\/([^/]+)\//.exec(path);
    if (m) folders.add(m[0]); else problems.push(`${path}: not inside content/notes/<name>/`);
  }
  for (const folder of [...folders].sort()) {
    const slug = folder.split('/')[3]!;
    const bad = (what: string) => { problems.push(`notes/${slug}: ${what}`); };
    if (!/^[a-z0-9-]+$/.test(slug)) bad('the folder name may only use a-z, 0-9 and -');
    const entry = files.json[folder + 'entry.json'] as any;
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) { bad('entry.json is missing'); continue; }
    for (const k of Object.keys(entry)) if (!['puzzle', 'sample'].includes(k)) bad(`unknown field "${k}" in entry.json`);
    if (entry.puzzle !== undefined && !puzzleById(entry.puzzle)) bad(`unknown puzzle "${entry.puzzle}"`);
    if (entry.sample !== undefined && typeof entry.sample !== 'boolean') bad('"sample" must be true or false');

    const marked = new Marked({ walkTokens: (t) => {
      if (t.type !== 'image' || !t.href.startsWith('photos/')) return;
      const url = files.photos[folder + t.href];
      if (!url) bad(`"${t.href}" does not exist`);
      t.href = url ?? '';
    } });
    for (const path of Object.keys(files.md)) if (path.startsWith(folder) && path !== `${folder}note.md`) bad(`${path} is not read, only note.md is`);
    const source = files.md[`${folder}note.md`];
    if (source === undefined) { bad('needs note.md'); continue; }
    const m = /^\s*# +(.+?)\s*(?:\n|$)/.exec(source);
    if (!m) { bad('note.md must begin with "# Title"'); continue; }
    notes.push({ slug, title: m[1]!, html: marked.parse(source.slice(m[0].length), { async: false }), puzzle: entry.puzzle, sample: entry.sample === true });
  }
  return { notes, problems };
}

/** The notes about a puzzle, or with `undefined` those that belong to none. */
export const notesFor = (notes: Note[], puzzle: string | undefined): Note[] => notes.filter((n) => n.puzzle === puzzle);

export const content = buildContent({
  json: import.meta.glob('/content/**/*.json', { eager: true, import: 'default' }),
  md: import.meta.glob<string>('/content/**/*.md', { eager: true, import: 'default', query: '?raw' }),
  photos: import.meta.glob<string>('/content/**/photos/*', { eager: true, import: 'default', query: '?url' }),
});
