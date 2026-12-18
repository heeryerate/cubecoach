// @vitest-environment node
import { existsSync, readdirSync } from 'node:fs';
import { extname, join } from 'node:path';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { buildContent, content, notesFor } from '../src/content';

describe('the published content', () => {
  it('has no problems', () => expect(content.problems).toEqual([]));

  // Published photos are public. Photo metadata can hold the place, the date and the owner's name.
  it('has no photos with metadata', async () => {
    const files = (existsSync('content') ? readdirSync('content', { recursive: true, withFileTypes: true }) : []).filter((f) => f.isFile() && f.name !== '.DS_Store');
    for (const f of files) {
      const path = join(f.parentPath ?? f.path, f.name), ext = extname(f.name);
      if (['.json', '.md', '.svg'].includes(ext)) continue;
      expect(['.webp', '.jpg', '.png'], `${path}: convert it to webp, jpg or png`).toContain(ext);
      const { exif, xmp, iptc } = await sharp(path).metadata();
      expect(exif ?? xmp ?? iptc, `${path} has metadata: remove it first`).toBeUndefined();
    }
  });
});

describe('buildContent', () => {
  it('reads titles, text and pictures', () => {
    const base = '/content/notes/one/';
    const { notes, problems } = buildContent({
      json: { [base + 'entry.json']: { puzzle: '333' }, '/content/notes/two/entry.json': {} },
      md: { [base + 'note.md']: '# Title\n\nText ![x](photos/01.webp)\n', '/content/notes/two/note.md': '# Two' },
      photos: { [base + 'photos/01.webp']: '/u/01.webp' },
    });
    expect(problems).toEqual([]);
    expect(notes[0]!.title).toBe('Title');
    expect(notes[0]!.html).toContain('src="/u/01.webp"');
    expect(notesFor(notes, '333').map((n) => n.slug)).toEqual(['one']);
    expect(notesFor(notes, undefined).map((n) => n.slug)).toEqual(['two']);
  });
  it('reports mistakes', () => {
    const { problems } = buildContent({
      json: { '/content/notes/n/entry.json': { puzle: 'x', puzzle: 'nope' }, '/content/notes/o/entry.json': {}, '/content/notes/p/entry.json': {} },
      md: { '/content/notes/n/note.md': 'no title', '/content/notes/m/note.md': '# M', '/content/notes/o/zh.md': '# O',
        '/content/notes/p/note.md': '# P\n\n![x](photos/gone.webp)', '/content/collection/x/note.md': '# X' }, photos: {},
    });
    expect(problems.join('\n')).toMatch(/collection\/x[^]*notes\/m: entry\.json is missing[^]*puzle[^]*nope[^]*# Title[^]*zh\.md is not read[^]*needs note\.md[^]*gone\.webp/);
  });
});
