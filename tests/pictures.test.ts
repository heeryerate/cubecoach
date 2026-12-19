// @vitest-environment node
import { readdirSync } from 'node:fs';
import { extname, join } from 'node:path';
import sharp from 'sharp';
import { expect, it } from 'vitest';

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
