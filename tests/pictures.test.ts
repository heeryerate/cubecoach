// @vitest-environment node
import { readdirSync } from 'node:fs';
import { extname, join } from 'node:path';
import sharp from 'sharp';
import { expect, it } from 'vitest';
import { PUZZLES } from '../src/puzzles';

// Published pictures are public. Metadata can hold the place, the date and the owner's name.
it('no published picture has metadata', async () => {
  const files = readdirSync('src/assets', { recursive: true, withFileTypes: true }).filter((f) => f.isFile() && f.name !== '.DS_Store');
  expect(files.length).toBeGreaterThan(0);
  for (const f of files) {
    const path = join(f.parentPath ?? f.path, f.name), ext = extname(f.name);
    if (ext === '.svg') continue;
    expect(['.webp', '.jpg', '.png'], `${path}: convert it to webp, jpg or png`).toContain(ext);
    const { exif, xmp, iptc } = await sharp(path).metadata();
    expect(exif ?? xmp ?? iptc, `${path} has metadata: remove it first`).toBeUndefined();
  }
});

it('every puzzle has a solved and a scrambled picture, and nothing is cut off', async () => {
  for (const { id } of PUZZLES) {
    const [solved, scrambled] = await Promise.all(['puzzles', 'scrambled'].map((f) => sharp(`src/assets/${f}/${id}.webp`).ensureAlpha().raw().toBuffer({ resolveWithObject: true })));
    expect([scrambled!.info.width, scrambled!.info.height], id).toEqual([480, 480]);
    const a = solved!.data, b = scrambled!.data;
    let other = 0, edge = 0;
    for (let i = 0; i < 480 * 480; i++) {
      if ([0, 1, 2, 3].some((c) => Math.abs(a[i * 4 + c]! - b[i * 4 + c]!) > 60)) other++;
      if ((i % 480 < 2 || i % 480 > 477 || i < 960 || i >= 478 * 480) && b[i * 4 + 3]! > 20) edge++;
    }
    expect(other, `${id}: looks solved`).toBeGreaterThan(8000);
    expect(edge, `${id}: cut off`).toBe(0);
  }
}, 60000);
