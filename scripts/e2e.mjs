// Drives the production build in headless Chrome, served under /cubecoach/ as on hobbyplate.com. SHOTS=<folder> saves pictures.
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { openBrowser, serve } from './browser.mjs';

const site = await serve(join(dirname(fileURLToPath(import.meta.url)), '..', 'dist'));
const b = await openBrowser();
const done = (what) => console.log('ok  ' + what);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
// Expressions for the page.
const $ = (sel) => `document.querySelector(${JSON.stringify(sel)})`;
const on = (page) => `${$('main')}?.dataset.page === ${JSON.stringify(page)}`;
const scrambleReady = `!${$('#scramble')}.classList.contains('message')`;
const player = $('.simulator[data-ready] twisty-player');
const solvedNow = `(async () => {
  const m = ${player}.experimentalModel, [k, setup, alg, info] = await Promise.all([m.kpuzzle.get(), m.setupAlg.get(), m.alg.get(), m.playingInfo.get()]);
  const end = k.defaultPattern().applyAlg(setup.alg).applyAlg(alg.alg), home = k.defaultPattern();
  const same = (a) => k.definition.orbits.every(({ orbitName: o }) => a.patternData[o].pieces.every((p, i) =>
    p === home.patternData[o].pieces[i] && (o.startsWith('CENTERS') || a.patternData[o].orientation[i] === home.patternData[o].orientation[i])));
  const seen = [end];
  for (const a of seen) for (const r of ['y', 'x', 'Uv', 'Rv']) { let n; try { n = a.applyMove(r); } catch { continue; } if (seen.length < 130 && !seen.some((s) => s.isIdentical(n))) seen.push(n); }
  return seen.some(same);
})()`;

/** What a test does in one browser. */
function driver(b) {
  const text = (sel) => b.evaluate(`${$(sel)}?.textContent ?? ''`);
  const click = (sel) => b.evaluate(`${$(sel)}.click()`);
  const phase = (p) => b.until(`${$('#pad')}.dataset.phase === '${p}'`, 5000);
  const key = (type, code = 'Space', k = ' ') => b.send('Input.dispatchKeyEvent', { type, code, key: k, windowsVirtualKeyCode: k === ' ' ? 32 : 65 });
  const touch = (type, x, y) => b.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  const size = (width, height, mobile = false) => b.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile });
  /** Opens a page, such as "collection/333", and waits until it is there and `ready` holds. */
  const go = async (page, ready = 'true') => {
    await b.evaluate(`location.hash = ${JSON.stringify('#/' + page)}`);
    await b.until(`(${on(page)}) && (${ready})`, 60000);
  };
  /** A real mouse click, which also moves the focus. */
  const mouse = async (sel) => {
    const [x, y] = await b.evaluate(`(() => { const e = ${$(sel)}; e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`);
    for (const type of ['mousePressed', 'mouseReleased']) await b.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 });
  };
  const solves = () => b.evaluate(`JSON.parse(localStorage.getItem('cubecoach:solves') ?? '{"solves":[]}').solves`);
  const noSideScroll = async (where) => assert.ok(await b.evaluate('document.documentElement.scrollWidth <= innerWidth'), `${where} scrolls sideways`);
  const shot = async (name) => {
    if (!process.env.SHOTS) return;
    const { data } = await b.send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(join(process.env.SHOTS, name + '.png'), Buffer.from(data, 'base64'));
  };
  const still = () => b.until(`(async () => !(await ${player}.experimentalModel.playingInfo.get()).playing)()`);
  const look = async () => { // a picture of the puzzle only
    const clip = await b.evaluate(`(() => { const r = ${$('.view')}.getBoundingClientRect(); return { x: r.x + scrollX, y: r.y + scrollY, width: r.width, height: r.height, scale: 1 }; })()`);
    return (await b.send('Page.captureScreenshot', { format: 'png', clip })).data;
  };
  // 3D drawing rounds colours a little differently each time, so only clear differences count.
  const pixels = (png) => sharp(Buffer.from(png, 'base64')).removeAlpha().raw().toBuffer();
  const differ = async (one, two) => {
    const [x, y] = await Promise.all([pixels(one), pixels(two)]);
    return x.length !== y.length || x.reduce((n, v, i) => n + (Math.abs(v - y[i]) > 16 ? 1 : 0), 0) > 50;
  };
  // Waits for a picture that stays the same for `looks` looks, and that differs from `not`.
  const settled = async (not, looks = 2) => {
    let last, same = 1;
    for (let i = 0; i < 200; i++) {
      const now = await look();
      same = last && (now === last || !await differ(now, last)) ? same + 1 : 1;
      if (same >= looks && (!not || await differ(now, not))) return now;
      last = now;
      await wait(50);
    }
    throw new Error('the picture did not settle');
  };
  const returnsTo = async (picture, what) => {
    for (const end = Date.now() + 10000; ;) {
      const now = await look();
      if (!await differ(now, picture)) return;
      if (Date.now() < end) continue;
      if (process.env.SHOTS) for (const [name, png] of [['expected', picture], ['actual', now]]) writeFileSync(join(process.env.SHOTS, name + '.png'), Buffer.from(png, 'base64'));
      assert.fail(what);
    }
  };
  const open = async () => {
    await b.send('Emulation.setLocaleOverride', { locale: 'en-US' });
    await size(1200, 850);
    await b.send('Page.navigate', { url: site.url });
    await b.until($('.home'));
  };
  return { b, text, click, phase, key, touch, size, go, mouse, solves, noSideScroll, shot, look, differ, still, settled, returnsTo, open };
}
const main = driver(b);
const { text, click, phase, key, touch, size, go, mouse, solves, noSideScroll, shot, settled } = main;

async function spaceSolve(ms) {
  await key('keyDown'); await phase('ready'); await key('keyUp'); await phase('running');
  await wait(ms);
  await key('keyDown', 'KeyA', 'a'); await phase('stopped'); await key('keyUp', 'KeyA', 'a'); await phase('idle');
}

let ok = false;
try {
  await main.open();
  const line = (id) => `${$(`.types a[data-id="${id}"] .line`)}.textContent`;
  const ids = await b.evaluate(`[...document.querySelectorAll('.types a')].map((a) => a.dataset.id)`);
  assert.equal(new Set(ids).size, 60);
  assert.ok(await b.evaluate(`[...document.querySelectorAll('.types img')].some((i) => !i.complete)`), 'pictures far below should wait');
  await b.evaluate(`document.querySelectorAll('.types img').forEach((i) => { i.loading = 'eager'; })`);
  await b.until(`[...document.querySelectorAll('.types img')].every((i) => i.complete && i.naturalWidth > 0)`);
  for (const id of ids) assert.equal(await b.evaluate(line(id)), '');
  for (const gone of ['.backup', '#export', '#import', '.mine']) assert.equal(await b.evaluate(`!!${$(gone)}`), false, gone);
  await shot('home-empty');
  // The groups stay in sight, mark where you are, and work from every page.
  const tabsInSight = `(() => { const r = ${$('.groups')}.getBoundingClientRect(); const n = ${$('header .name')}.getBoundingClientRect(); return n.top >= 0 && r.top >= 0 && r.bottom < 200; })()`;
  const tab = `${$('.groups [aria-current]')}?.textContent`;
  const groupAtTop = (g) => `(() => { const gap = ${$(`[data-group=${g}]`)}.getBoundingClientRect().top - ${$('.groups')}.getBoundingClientRect().bottom; return gap >= 0 && gap < 40; })()`;
  await b.until(`${tab} === 'Standard cubes'`);
  for (const [n, g, name] of [[7, 'others', 'Others'], [5, 'octahedra', 'Octahedra'], [1, 'cubes', 'Standard cubes'], [4, 'dodecahedra', 'Dodecahedra']]) {
    await click(`.groups a:nth-child(${n})`);
    await b.until(`${tab} === '${name}' && ${tabsInSight} && ${groupAtTop(g)}`, 5000);
  }
  await go('collection/fto');
  await b.until(`${tab} === 'Octahedra'`);
  await b.evaluate('scrollTo(0, 99999)');
  await b.until(`scrollY > 0 && ${tabsInSight}`);
  await click('.groups a:nth-child(3)');
  await b.until(`(${on('group/pyramids')}) && ${tab} === 'Pyramids' && ${groupAtTop('pyramids')}`, 5000);
  await b.send('Page.reload');
  await b.until(`(${on('group/pyramids')}) && ${tab} === 'Pyramids' && ${groupAtTop('pyramids')}`, 5000);
  await shot('home-pyramids');
  assert.equal(await b.evaluate(`!!${$('#lang')} || /[\\u4e00-\\u9fff]/.test(document.body.innerText)`), false, 'English only');
  await go('');
  done('the main page: 60 puzzles with pictures, in groups');

  // A scramble of the right kind for each puzzle: the notation and length must fit that puzzle only.
  const N = (moves) => new RegExp(`^(${moves})(2|')?( (${moves})(2|')?)*$`);
  const kinds = {
    333: [N('[URFDLB]'), 15, 25], 222: [N('[URFDLB]'), 8, 14], 444: [N('[URFDLB]|[URF]w'), 35, 60], 555: [N('[URFDLB]w?'), 60, 60],
    pyraminx: [/^[URLB]'?( [URLB]'?)*( [urlb]'?)*$/, 8, 16], megaminx: [/^((R|D)(\+\+|--)\s)+[^]*U'?$/, 77, 77],
    skewb: [/^[URLB]'?( [URLB]'?)*$/, 8, 13], square1: [/^\(-?\d, ?-?\d\)[^]*\//, 10, 60],
  };
  const computer = ['333', '222', 'pyraminx', 'megaminx', 'skewb', 'tetraminx', 'pyramorphix', 'master-pyramorphix', 'mastermorphix',
    'jings-pyraminx', 'dino-cube', 'skewb-diamond', 'baby-fto'];
  const official = [...Object.keys(kinds), 'clock', 'fto', 'baby-fto', 'kilominx', 'master-tetraminx', 'redi-cube'];
  // Every cube page: a fitting scramble, and a simulator that draws, turns, scrambles and really solves.
  async function cubePage({ b, text, click, size, go, noSideScroll, shot, still, settled, returnsTo }, id) {
    await go(`collection/${id}`, `${scrambleReady} && ${player}`);
    const timed = (await text('#scramble')).trim();
    const [pattern, min, max] = kinds[id] ?? [/./, 2, 400], length = timed.split(/\s+/).length;
    assert.match(timed, pattern, id);
    assert.ok(length >= min && length <= max, `${id}: ${length} moves`);
    assert.equal(await b.evaluate(`document.querySelector('.timer').textContent.includes('Random turns')`), !official.includes(id), id);
    for (const width of [800, 1200]) { await size(width, 850); await noSideScroll(`${id} at ${width}`); }
    const start = await settled(undefined, 8); // the two views can appear one after the other
    await click('.turns button'); await still();
    await settled(start); // the turn shows
    assert.equal(await text('#count'), 'Step 1 of 1');
    await click('#prev'); await still();
    await returnsTo(start, `${id}: a step back must restore the picture`);
    await click('#show-in-sim');
    assert.equal((await text('.setup')).replace(/^[^:]*: /, '').replace(/\s+/g, ' '), timed.replace(/\s+/g, ' '), `${id}: the timer's scramble`);
    await click('#scramble-sim');
    await b.until(`!${$('#solve')}.disabled && !${$('.setup')}.hidden`, 60000);
    assert.equal((await text('.setup')).startsWith('Random turns:'), !official.includes(id), id);
    await settled(start);
    assert.equal(await b.evaluate(solvedNow), false, id);
    const own = () => b.evaluate(`document.querySelectorAll('.turns button')[1].click()`);
    if (id !== 'square1') await own(); // and a turn of one's own
    if (await b.evaluate(solvedNow)) await own(); // which solves Pyramorphix one time in twelve
    await click('#solve');
    await b.until($('#solution-kind'), 30000);
    assert.equal(await b.evaluate(`${$('#solution-kind')}.dataset.kind`), computer.includes(id) ? 'computer' : 'retrace', id);
    if (['333', 'square1', 'megaminx', 'clock', 'starminx-combo'].includes(id)) { await settled(start); await shot('sim-' + id); }
    const n = await b.evaluate(`document.querySelectorAll('#moves button').length`);
    if (n > 1) await b.evaluate(`[...document.querySelectorAll('#moves button')].at(-2).click()`); // jump near the end
    await click('#next'); await still();
    assert.equal(await text('#count'), `Step ${n} of ${n}`);
    assert.equal(await b.evaluate(solvedNow), true, `${id} is not solved at the end`);
    await b.evaluate(`document.querySelectorAll('.simulator details').forEach((d) => { d.open = true; })`);
    await noSideScroll(`${id}, all turns`);
  }
  const todo = [...ids], failed = [];
  await Promise.all(Array.from({ length: 4 }, async (_, i) => {
    const d = i === 0 ? main : driver(await openBrowser());
    try {
      if (i > 0) await d.open();
      for (let id; (id = todo.shift());) {
        try { await cubePage(d, id); } catch (e) { failed.push(`${id}: ${e.message}`); }
      }
      if (i > 0) failed.push(...d.b.problems);
    } finally { if (i > 0) await d.b.close(); }
  }));
  assert.deepEqual(failed, []);
  done('60 cube pages: scramble, turn, step back, show the scramble, solve');

  // The way round without the main page.
  const strip = () => b.evaluate(`[...document.querySelectorAll('.strip a')].map((a) => a.dataset.id)`);
  await go('collection/333');
  const seen = [];
  for (let at = '333'; !seen.includes(at);) {
    seen.push(at);
    assert.equal(await b.evaluate(`${$('.strip [aria-current]')}.dataset.id`), at);
    assert.ok(await b.evaluate(`(() => { const s = ${$('.strip')}.getBoundingClientRect(), a = ${$('.strip [aria-current]')}.getBoundingClientRect(); return a.left >= s.left - 1 && a.right <= s.right + 1; })()`), `${at} is out of sight in the strip`);
    await click('#next-puzzle');
    await b.until(`${$('main')}.dataset.page !== 'collection/${at}'`);
    at = (await b.evaluate(`${$('main')}.dataset.page`)).split('/')[1];
  }
  assert.deepEqual([...seen].sort(), [...ids].sort());
  await go('collection/dino-cube');
  const group = await strip();
  assert.ok(group.includes('skewb') && !group.includes('333'));
  await click('#previous-puzzle');
  await b.until(on(`collection/${ids[ids.indexOf('dino-cube') - 1]}`));
  await click('.strip a[data-id="skewb"]');
  await b.until(`(${on('collection/skewb')}) && scrollY === 0`);
  done('the strip of nearby puzzles, and Next through all 60');

  // A search that never ends must hold up neither the scrambles nor the answer.
  await go('collection/dino-cube', player);
  await b.evaluate(`(() => {
    const Real = window.Worker, url = URL.createObjectURL(new Blob(['onmessage = () => { for (;;); }'], { type: 'text/javascript' }));
    window.stopped = 0;
    window.Worker = class extends Real {
      constructor(u, o) { super(o?.name === 'solver' ? url : u, o); this.stuck = o?.name === 'solver'; }
      terminate() { if (this.stuck) window.stopped++; super.terminate(); }
    };
  })()`);
  await click('#scramble-sim');
  await b.until(`!${$('#solve')}.disabled && !${$('.setup')}.hidden`);
  await click('#solve');
  await go('collection/fto', `${scrambleReady} && ${player}`);
  await go('collection/dino-cube', player);
  await click('#scramble-sim');
  await b.until(`!${$('#solve')}.disabled && !${$('.setup')}.hidden`);
  await click('#solve');
  await b.until($('#solution-kind'), 15000);
  assert.equal(await b.evaluate(`${$('#solution-kind')}.dataset.kind`), 'retrace');
  assert.equal(await b.evaluate('window.stopped'), 2);
  await b.send('Page.reload');
  await b.until(player);
  done('a search without end is stopped, and scrambles go on');

  await go('collection/333', `${scrambleReady} && ${player}`);
  const first = await text('#scramble');
  await key('keyDown'); await key('keyUp'); // too short
  assert.equal((await solves()).length, 0);
  await spaceSolve(400);
  let all = await solves();
  assert.equal(all.length, 1);
  assert.ok(all[0].ms >= 400 && all[0].ms < 1500, `measured ${all[0].ms}`);
  assert.equal(all[0].scramble, first);
  await b.until(`${scrambleReady} && ${$('#scramble')}.textContent !== ${JSON.stringify(first)}`);
  assert.equal(await b.evaluate('scrollY'), 0);
  done('a solve by space bar, with its scramble');

  await size(390, 800, true);
  await b.send('Emulation.setTouchEmulationEnabled', { enabled: true });
  await b.evaluate(`${$('#pad')}.scrollIntoView({ block: 'center' })`);
  const at = await b.evaluate(`(() => { const r = ${$('#pad')}.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`);
  await touch('touchStart', ...at); await phase('ready'); await touch('touchEnd'); await phase('running');
  await shot('phone-running');
  await wait(300);
  await touch('touchStart', 30, 30); await touch('touchEnd'); await phase('idle'); // anywhere stops it
  assert.equal((await solves()).length, 2);
  assert.equal(await b.evaluate('location.hash'), '#/collection/333');
  await noSideScroll('timer on a phone');
  await shot('phone-timer');
  done('a solve by touch');
  await b.send('Emulation.setTouchEmulationEnabled', { enabled: false });
  await size(1200, 850);

  const penalty = (n) => `.history details[open] .actions button:nth-child(${n})`;
  const last = async () => (await solves()).at(-1);
  await click(penalty(1)); assert.equal((await last()).penalty, '+2');
  assert.match(await text('.history details[open] b'), /\+$/);
  await click(penalty(2)); assert.equal((await last()).penalty, 'dnf');
  assert.equal(await text('.history details[open] b'), 'DNF');
  await click(penalty(2)); assert.equal((await last()).penalty, 'none');
  await click(penalty(1));
  await click('.history details[open] .remove'); assert.equal((await solves()).length, 1);
  await click('#undo'); assert.equal((await solves()).length, 2);
  done('+2, DNF, delete and undo');

  for (let i = 0; i < 3; i++) await spaceSolve(100);
  assert.match(await text('dl.figures div:nth-child(2) dd'), /^\d+\.\d\d/);
  const before = await solves();
  await b.send('Page.reload');
  await b.until(`document.querySelectorAll('.history li').length === 5 && ${scrambleReady} && ${player}`);
  assert.deepEqual(await solves(), before);
  await shot('cube-333');
  done('ao5, and history after a reload');

  await click('#inspection');
  await key('keyDown'); await key('keyUp'); await phase('inspecting');
  assert.equal(await text('#digits'), '15');
  await key('keyDown', 'Escape', 'Escape'); await phase('idle');
  await key('keyDown'); await key('keyUp'); await phase('inspecting');
  await spaceSolve(100);
  assert.equal((await solves()).length, 6);
  await click('#inspection');
  done('inspection on and off');

  // Space belongs to the timer and arrows to the simulator, also right after a click in the simulator.
  const steps = () => text('#count');
  for (const i of [1, 3, 4]) await mouse(`.turns button:nth-child(${i})`);
  assert.equal(await steps(), 'Step 3 of 3');
  await key('keyDown', 'ArrowLeft', 'ArrowLeft'); await key('keyUp', 'ArrowLeft', 'ArrowLeft');
  assert.equal(await steps(), 'Step 2 of 3');
  await phase('idle');
  await spaceSolve(100);
  assert.equal(await steps(), 'Step 2 of 3');
  await key('keyDown'); await phase('ready'); await key('keyUp'); await phase('running');
  await key('keyDown', 'ArrowLeft', 'ArrowLeft'); await phase('stopped'); // stops the clock and nothing else
  await b.send('Input.dispatchKeyEvent', { type: 'keyDown', code: 'ArrowLeft', key: 'ArrowLeft', autoRepeat: true });
  await key('keyUp', 'ArrowLeft', 'ArrowLeft'); await phase('idle');
  assert.equal(await steps(), 'Step 2 of 3');
  const cube = await solves();
  assert.equal(cube.length, 8);
  assert.equal(await b.evaluate(`document.querySelectorAll('.history li').length`), 5);
  await click('.history > button');
  assert.equal(await b.evaluate(`document.querySelectorAll('.history li').length`), 8);
  done('space only times, arrows only step, and the history opens in full');

  await b.evaluate(`{ const s = ${$('#speed')}; s.value = '0.5'; s.dispatchEvent(new Event('change', { bubbles: true })); }`);
  await click('#reset');
  for (const i of [0, 2, 3]) await b.evaluate(`document.querySelectorAll('.turns button')[${i}].click()`);
  await click('#moves li:first-child button');
  await click('#play');
  assert.equal(await text('#play'), 'Pause');
  await spaceSolve(100);
  assert.equal(await text('#play'), 'Play', 'starting the timer pauses the simulator');
  await b.evaluate(`{ const s = ${$('#speed')}; s.value = '4'; s.dispatchEvent(new Event('change', { bubbles: true })); }`);
  await click('#moves li:first-child button');
  assert.equal(await steps(), 'Step 1 of 3');
  await click('#play');
  await b.until(`${$('#count')}.textContent === 'Step 3 of 3' && ${$('#play')}.textContent === 'Play'`);
  await click('#prev'); await click('#reverse');
  await click('.turns button');
  assert.equal(await b.evaluate(`[...document.querySelectorAll('#moves button')].map((x) => x.textContent).join(' ')`), "U L U'");
  done('play, pause by the timer, a new turn from the middle, and reverse');

  await go('collection/square1', player);
  await b.evaluate(`document.querySelectorAll('.turns button')[1].click()`);
  await b.evaluate(`document.querySelectorAll('.turns button')[2].click()`);
  assert.match(await text('.simulator .message'), /corner/);
  assert.equal(await steps(), 'Step 1 of 1');
  assert.equal(await b.evaluate(`document.querySelectorAll('.history li').length`), 0, 'times of another cube');
  done('a blocked Square-1 slice, and no times from another cube');

  const saved = (await solves()).length;
  await go('');
  await key('keyDown'); await key('keyUp');
  assert.equal(await b.evaluate(`document.body.classList.contains('solving')`), false);
  assert.equal((await solves()).length, saved);
  assert.match(await b.evaluate(line('333')), /^Best \d+\.\d\d/);
  assert.equal(await b.evaluate(line('222')), '');
  // Times of pages that no longer exist stay stored, and do no harm.
  await b.evaluate(`{ const d = JSON.parse(localStorage.getItem('cubecoach:solves')); d.solves.push({ id: 'old', puzzle: 'c:gone', ms: 5000, at: 1, penalty: 'none' }); localStorage.setItem('cubecoach:solves', JSON.stringify(d)); }`);
  await go('collection/222', `${scrambleReady} && ${player}`);
  await spaceSolve(100);
  assert.equal((await solves()).length, saved + 2);
  assert.ok((await solves()).some((x) => x.id === 'old'));
  // Unreadable times are set aside, and can be discarded.
  const good = await b.evaluate(`localStorage.getItem('cubecoach:solves')`);
  await b.evaluate(`localStorage.setItem('cubecoach:solves', '{broken')`);
  await go('collection/333', $('.warning'));
  await click('.warning button:nth-of-type(2)');
  assert.equal(await b.evaluate(`!!${$('.warning')} || Object.keys(localStorage).some((k) => k.includes('unreadable'))`), false);
  await b.evaluate(`localStorage.setItem('cubecoach:solves', ${JSON.stringify(good)})`);
  for (const old of ['timer', 'notes', 'collection']) await go(old, $('main.home'));
  await go('nowhere', `!${$('h1')}`);
  for (const gone of ['collection/nowhere', 'times/c:gone', 'group/nowhere']) await go(gone, `!${$('h1')}`);
  done('best times, old and unreadable times, old addresses and unknown pages');

  await go('');
  for (const width of [1200, 800, 390]) { await size(width, 850, width < 500); await noSideScroll('main page at ' + width); await shot(`home-${width}`); }
  const pages = await b.evaluate(`[...document.querySelectorAll('.home a[href^="#/notes/"]')].map((a) => a.getAttribute('href').slice(2))`);
  for (const page of pages) {
    await go(page, `${$('.prose')} || !${$('h1')}`);
    await noSideScroll(page);
    await shot(`${page.replace('/', '-')}`);
  }
  for (const dark of [false, true]) {
    await b.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: dark ? 'dark' : 'light' }] });
    for (const [name, width] of [['phone', 390], ['wide', 1200]]) {
      await size(width, 850, width < 500);
      await go('');
      await shot(`home-${name}${dark ? '-dark' : ''}`);
      await go('collection/megaminx', `${scrambleReady} && ${player}`);
      await noSideScroll(`megaminx ${name}`);
      await settled();
      await shot(`megaminx-${name}${dark ? '-dark' : ''}`);
      await b.evaluate(`${$('.nearby')}.scrollIntoView({ block: 'end' })`);
      await b.until(`[...document.querySelectorAll('.strip img')].some((i) => i.complete && i.naturalWidth > 0)`);
      await shot(`nearby-${name}${dark ? '-dark' : ''}`);
      await b.evaluate(`${$('.simulator details')}.open = true`);
      await noSideScroll(`megaminx ${name}, all turns`);
    }
  }
  await b.send('Emulation.setEmulatedMedia', { features: [] });
  done('light and dark, at three widths');

  assert.deepEqual(b.problems, []);
  done('no console errors');
  ok = true;
} catch (e) {
  console.error('FAILED', e);
  console.error(b.problems);
  await shot('failure').catch(() => {});
} finally {
  await b.close(); site.close();
}
process.exit(ok ? 0 : 1);
