// Draws src/assets/puzzles/<id>.webp with the simulator's own drawing code: npm run pictures. Build again afterwards.
// `npm run pictures -- <id> <id>` draws only those. The pictures have no background, so they suit light and dark.
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { openBrowser, serve } from './browser.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..'), out = join(root, 'src/assets/puzzles');
const site = await serve(join(root, 'dist'));
mkdirSync(out, { recursive: true });
let ids = process.argv.slice(2).length ? process.argv.slice(2) : undefined;

async function draw(b, id) {
  await b.evaluate(`location.hash = '#/collection/${id}'`);
  await b.until(`document.querySelector('main').dataset.page === 'collection/${id}' && document.querySelector('.simulator[data-ready] twisty-player')`);
  await b.evaluate(`(() => {
    const p = document.querySelector('twisty-player');
    p.backView = 'none';
    document.querySelector('#app').style.visibility = 'hidden';
    document.documentElement.style.cssText = 'background:none;overflow:hidden;scrollbar-gutter:auto'; // no scrollbar, nor room for one
    p.style.cssText = 'visibility:visible;position:fixed;inset:0;width:800px;height:800px;z-index:9';
    document.querySelector('.view').style.overflow = 'visible';
  })()`);
  // Drawn when two looks in a row are the same and not empty.
  let last, image;
  for (let i = 0; i < 100; i++) {
    const { data } = await b.send('Page.captureScreenshot', { format: 'png' });
    const { channels } = await sharp(Buffer.from(data, 'base64')).stats();
    if (data === last && channels[3]?.max > 0) { image = Buffer.from(data, 'base64'); break; }
    last = data;
    await new Promise((r) => setTimeout(r, 150));
  }
  if (!image) throw new Error(`${id} was not drawn`);
  await sharp(image).trim().resize(440, 440, { fit: 'contain', background: '#0000' }).extend({ top: 20, bottom: 20, left: 20, right: 20, background: '#0000' })
    .webp({ quality: 88 }).toFile(join(out, id + '.webp'));
  await b.evaluate(`document.querySelector('#app').style.visibility = ''; document.documentElement.style.cssText = ''`);
}

let todo, total;
async function work() {
  const b = await openBrowser();
  try {
    await b.send('Emulation.setDeviceMetricsOverride', { width: 800, height: 800, deviceScaleFactor: 1, mobile: false });
    await b.send('Page.navigate', { url: site.url });
    const all = await b.until(`(() => { const a = [...document.querySelectorAll('.types a')].map((x) => x.dataset.id); return a.length && a; })()`);
    if (!todo) { todo = ids ?? all; total = todo.length; todo = [...todo]; }
    await b.send('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } });
    for (let id; (id = todo.shift());) await draw(b, id);
  } finally { await b.close(); }
}
try { await Promise.all([work(), work(), work(), work()]); console.log(`${total} pictures`); } finally { site.close(); }
