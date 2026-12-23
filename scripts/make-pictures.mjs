// Draws src/assets/puzzles/<id>.webp, and src/assets/scrambled/<id>.webp after a new scramble, with the simulator's own drawing code: npm run pictures. Build again afterwards.
// `npm run pictures -- <id> <id>` draws only those. The pictures have no background, so they suit light and dark.
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { openBrowser, serve } from './browser.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..'), out = join(root, 'src/assets/puzzles'), mixed = join(root, 'src/assets/scrambled');
const site = await serve(join(root, 'dist'));
for (const folder of [out, mixed]) mkdirSync(folder, { recursive: true });
// These get a longer scramble than the Scramble button's: a challenge of so many turns. Square-1's usual one leaves it almost a cube,
// and Gear Cube's 15 half turns barely mix it; challenge turns change Square-1's shape at every possible `/`.
const LONG = { 'square1': 50, 'gear-cube': 50 };
let ids = process.argv.slice(2).length ? process.argv.slice(2) : undefined;

/** What is on the screen, once two looks in a row are the same, not empty and not `before`. */
async function still(b, id, before) {
  let last;
  for (let i = 0; i < 100; i++) {
    const { data } = await b.send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: 800, height: 800, scale: 1 } });
    const { channels } = await sharp(Buffer.from(data, 'base64')).stats();
    if (data === last && data !== before && channels[3]?.max > 0) return data;
    last = data;
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error(`${id} was not drawn`);
}

async function draw(b, id) {
  await b.evaluate(`location.hash = '#/collection/${id}'`);
  await b.until(`document.querySelector('main').dataset.page === 'collection/${id}' && document.querySelector('.simulator[data-ready] twisty-player')`);
  // Both views stay, and only the front one is taken: without the back view the player sometimes stops showing new positions.
  await b.evaluate(`(() => {
    const p = document.querySelector('twisty-player');
    document.querySelector('#app').style.visibility = 'hidden';
    document.documentElement.style.cssText = 'background:none;overflow:hidden;scrollbar-gutter:auto'; // no scrollbar, nor room for one
    p.style.cssText = 'visibility:visible;position:fixed;inset:0;height:800px;z-index:9;width:' + (document.querySelector('.view.flat') ? 800 : 1600) + 'px';
    document.querySelector('.view').style.overflow = 'visible';
  })()`);
  const solved = await still(b, id);
  const { info } = await sharp(Buffer.from(solved, 'base64')).trim().toBuffer({ resolveWithObject: true });
  await sharp(Buffer.from(solved, 'base64')).trim().resize(440, 440, { fit: 'contain', background: '#0000' }).extend({ top: 20, bottom: 20, left: 20, right: 20, background: '#0000' })
    .webp({ quality: 88 }).toFile(join(out, id + '.webp'));
  // Scrambled: with the same middle and scale, or smaller if a block would be cut off.
  if (LONG[id]) {
    await b.evaluate(`document.querySelector('#challenge').click()`);
    await b.until(`!document.querySelector('.challenge').hidden && !document.querySelector('.setup').hidden`, 60000);
    const before = await b.evaluate(`document.querySelector('.setup').textContent`);
    await b.evaluate(`document.querySelector('[data-turns="${LONG[id]}"]').click()`);
    await b.until(`!document.querySelector('.setup').hidden && document.querySelector('.setup').textContent !== ${JSON.stringify(before)}`, 60000);
  } else {
    await b.evaluate(`document.querySelector('#scramble-sim').click()`);
    await b.until(`document.querySelector('.setup') && !document.querySelector('.setup').hidden`);
  }
  const after = await sharp(Buffer.from(await still(b, id, solved), 'base64')).trim().toBuffer({ resolveWithObject: true });
  const middle = { x: info.width / 2 - info.trimOffsetLeft, y: info.height / 2 - info.trimOffsetTop };
  const left = -after.info.trimOffsetLeft - middle.x, top = -after.info.trimOffsetTop - middle.y, { width, height } = after.info;
  const scale = Math.min(440 / Math.max(info.width, info.height), 234 / Math.max(-left, -top, left + width, top + height));
  const input = await sharp(after.data).resize(Math.round(width * scale), Math.round(height * scale), { fit: 'fill' }).png().toBuffer();
  await sharp({ create: { width: 480, height: 480, channels: 4, background: '#0000' } })
    .composite([{ input, left: Math.round(240 + left * scale), top: Math.round(240 + top * scale) }]).webp({ quality: 88 }).toFile(join(mixed, id + '.webp'));
  await b.evaluate(`document.querySelector('#app').style.visibility = ''; document.documentElement.style.cssText = ''`);
}

let todo, total;
async function work() {
  const b = await openBrowser();
  try {
    await b.send('Emulation.setDeviceMetricsOverride', { width: 1600, height: 800, deviceScaleFactor: 1, mobile: false });
    await b.send('Page.navigate', { url: site.url });
    const all = await b.until(`(() => { const a = [...document.querySelectorAll('.types a')].map((x) => x.dataset.id); return a.length && a; })()`);
    // The views side by side, the front one on the left: the thumbnail, the default, would cover part of the front.
    await b.evaluate(`localStorage.setItem('cubecoach:settings', JSON.stringify({ ...JSON.parse(localStorage.getItem('cubecoach:settings') ?? '{}'), backView: 'side' }))`);
    if (!todo) { todo = ids ?? all; total = todo.length; todo = [...todo]; }
    await b.send('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } });
    for (let id; (id = todo.shift());) await draw(b, id);
  } finally { await b.close(); }
}
try { await Promise.all([work(), work(), work(), work()]); console.log(`${total} pictures`); } finally { site.close(); }
