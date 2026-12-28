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
  for (const a of seen) for (const r of ['y', 'x', 'z', 'Uv', 'Rv', 'Lv', 'Bv', 'x2', 'y2', 'z2']) { let n; try { n = a.applyMove(r); } catch { continue; } if (seen.length < 130 && !seen.some((s) => s.isIdentical(n))) seen.push(n); }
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
  // A move names the held button too: without it Chrome does not let the drag go on outside the element.
  const press = (type, [x, y]) => b.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1 });
  /** A place in the picture of the puzzle, in parts of its width and height. */
  const spot = (x, y) => b.evaluate(`(() => { const v = ${$('.view')}; v.scrollIntoView({ block: 'nearest' }); const r = v.getBoundingClientRect(); return [r.x + r.width * ${x}, r.y + r.height * ${y}]; })()`);
  const arrows = () => b.evaluate(`[...document.querySelectorAll('.arrows g')].map((g) => ({ step: g.dataset.step, x: +g.dataset.x, y: +g.dataset.y }))`);
  /** Presses a block near a place, and gives the place and the arrows shown. */
  const grab = async (x, y) => {
    for (const [dx, dy] of [[0, 0], [.02, .04], [-.03, .05], [.04, -.05], [-.05, -.06], [.06, .09]]) {
      const at = await spot(x + dx, y + dy);
      await press('mousePressed', at);
      const list = await arrows();
      if (list.length) return { at, list };
      await press('mouseReleased', at);
    }
    throw new Error('no arrows on any block');
  };
  /** Drags a bookmark by (dx, dy) px and lets go: far off its row it is removed, near it goes back. */
  const dragMark = async (n, dx, dy) => {
    const at = await b.evaluate(`(() => { const e = ${$(`[data-bookmark="${n}"]`)}; e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`);
    await press('mousePressed', at);
    for (const part of [.1, .5, 1]) await press('mouseMoved', [at[0] + dx * part, at[1] + dy * part]);
    await press('mouseReleased', [at[0] + dx, at[1] + dy]);
  };
  const pull = async (at, a, far = 32) => {
    for (const part of [.3, .6, 1]) await press('mouseMoved', [at[0] + a.x * far * part, at[1] + a.y * far * part]);
  };
  /** Makes this turn on the 3x3 by dragging. */
  const make = async (step) => {
    for (const [x, y] of [[.265, .535], [.11, .42]]) { // the green corners under the white side
      const { at, list } = await grab(x, y), a = list.find((o) => o.step === step);
      if (a) await pull(at, a);
      await press('mouseReleased', at);
      if (a) return;
    }
    throw new Error(`no arrow for ${step}`);
  };
  const solves = () => b.evaluate(`JSON.parse(localStorage.getItem('cubecoach:solves') ?? '{"solves":[]}').solves`);
  const noSideScroll = async (where) => assert.ok(await b.evaluate('document.documentElement.scrollWidth <= document.documentElement.clientWidth'), `${where} scrolls sideways`);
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
    // Most checks below aim at the two views side by side; the thumbnail, the default, has checks of its own.
    await b.evaluate(`localStorage.setItem('cubecoach:settings', JSON.stringify({ ...JSON.parse(localStorage.getItem('cubecoach:settings') ?? '{}'), backView: 'side' }))`);
  };
  return { b, text, click, phase, key, touch, size, go, mouse, solves, noSideScroll, shot, look, differ, still, settled, returnsTo, open, press, spot, arrows, grab, pull, make, dragMark };
}
const main = driver(b);
const { text, click, phase, key, touch, size, go, mouse, solves, noSideScroll, shot, settled, still, press, spot, arrows, grab, pull, make, returnsTo, dragMark } = main;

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
  assert.equal(new Set(ids).size, 82);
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
  for (const [n, g, name] of [[9, 'others', 'Others'], [7, 'octahedra', 'Octahedra'], [1, 'cubes', 'Standard cubes'], [4, 'boxes', 'Rectangular cubes'], [2, 'other', 'Square cubes'], [3, 'shifters', 'Shape shifters'], [6, 'dodecahedra', 'Dodecahedra']]) {
    await click(`.groups a:nth-child(${n})`);
    await b.until(`${tab} === '${name}' && ${tabsInSight} && ${groupAtTop(g)}`, 5000);
  }
  // All groups fit, at every width of a computer's window.
  for (const width of [1440, 1313, 1300, 1281, 1280, 1185, 1120, 980, 900, 800, 700, 641]) {
    await size(width, 800);
    if (width > 1280) { // beside the title, with room to spare, so that a wider font does not wrap them
      const spare = await b.evaluate(`(() => { const top = document.querySelector('.top'), as = [...document.querySelectorAll('.groups a')], cs = getComputedStyle(top);
        const inner = top.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight), gap = parseFloat(cs.columnGap);
        return inner - document.querySelector('header .title').getBoundingClientRect().width - gap - as.reduce((s, a) => s + a.getBoundingClientRect().width, 0) - 2 * (as.length - 1); })()`);
      assert.ok(spare >= 40, `groups beside the title at ${width}: only ${Math.round(spare)}px to spare`);
    }
    assert.deepEqual(await b.evaluate(`[...document.querySelectorAll('.groups a')].filter((a) => { const r = a.getBoundingClientRect(); return r.left < 0 || r.right > document.documentElement.clientWidth || a.scrollWidth > a.clientWidth; }).map((a) => a.textContent)`), [], `groups at ${width}`);
    await noSideScroll(`main page at ${width}`);
    const rows = await b.evaluate(`new Set([...document.querySelectorAll('.groups a')].map((a) => a.offsetTop)).size`);
    assert.equal(rows, width < 976 ? 2 : 1, `rows of groups at ${width}`);
    for (const [n, g] of [[6, 'dodecahedra'], [3, 'shifters']]) {
      await click(`.groups a:nth-child(${n})`);
      await b.until(groupAtTop(g), 5000);
    }
  }
  await size(1200, 850);
  // Under the pointer a puzzle is scrambled.
  const point = async (s) => {
    const [x, y] = await b.evaluate(`(() => { const e = document.querySelector('${s}'); e.scrollIntoView({ block: 'center', behavior: 'instant' }); const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
    await b.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
  };
  const opacities = (s) => `[...document.querySelectorAll('${s} img')].map((i) => getComputedStyle(i).opacity).join()`;
  for (const [page, list, id] of [['', '.types', 'mirror-cube'], ['collection/333', '.strip', '444']]) {
    // On a cube page the simulator's buttons arrive last and move the strip down: point at it after that.
    await go(page, `!!document.querySelector('${list} a[data-id="${id}"]')${page ? ` && ${$('.view.turnable')}` : ''}`);
    const link = `${list} a[data-id="${id}"]`;
    await b.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 2, y: 2 });
    await point(link);
    await b.until(`${opacities(link)} === '0,1'`, 5000);
    if (!page) await shot('hover');
    await b.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 2, y: 2 });
    await b.until(`${opacities(link)} === '1,0'`, 5000);
  }
  await go('');
  assert.equal(await b.evaluate(`(() => { const [a, c] = ['.size', '.sizes button'].map((s) => document.querySelector(s).getBoundingClientRect()); return a.height === c.height && a.top === c.top; })()`), true, 'the size and its button are equally high');
  done('all groups in sight at nine widths, and a puzzle is scrambled under the pointer');
  await go('collection/fto');
  await b.until(`${tab} === 'Octahedra'`);
  await b.until(`(scrollTo(0, 99999), scrollY > 0) && ${tabsInSight}`); // the page grows when the simulator arrives
  await click('.groups a:nth-child(5)');
  await b.until(`(${on('group/pyramids')}) && ${tab} === 'Pyramids' && ${groupAtTop('pyramids')}`, 5000);
  await b.send('Page.reload');
  await b.until(`(${on('group/pyramids')}) && ${tab} === 'Pyramids' && ${groupAtTop('pyramids')}`, 5000);
  await shot('home-pyramids');
  assert.equal(await b.evaluate(`!!${$('#lang')} || /[\\u4e00-\\u9fff]/.test(document.body.innerText)`), false, 'English only');
  await go('');
  done('the main page: 82 puzzles with pictures, in groups');

  // A scramble of the right kind for each puzzle: the notation and length must fit that puzzle only.
  const N = (moves) => new RegExp(`^(${moves})(2|')?( (${moves})(2|')?)*$`);
  const kinds = {
    333: [N('[URFDLB]'), 15, 25], 'void-cube': [N('[URFDLB]'), 15, 25], 'mirror-cube': [N('[URFDLB]'), 15, 25], 'arrow-cube': [N('[URFDLB]'), 15, 25], 'mastermorphix-3x3': [N('[URFDLB]'), 15, 25], 222: [N('[URFDLB]'), 8, 14], 444: [N('[URFDLB]|[URF]w'), 35, 60], 'mirror-4x4': [N('[URFDLB]|[URF]w'), 35, 60], 'arrow-4x4': [N('[URFDLB]|[URF]w'), 35, 60], 555: [N('[URFDLB]w?'), 60, 60],
    666: [N('[URFDLB]w?|3[URFDLB]w'), 80, 80], 777: [N('[URFDLB]w?|3[URFDLB]w'), 100, 100],
    pyraminx: [/^[URLB]'?( [URLB]'?)*( [urlb]'?)*$/, 8, 16], megaminx: [/^((R|D)(\+\+|--)\s)+[^]*U'?$/, 77, 77],
    skewb: [/^[URLB]'?( [URLB]'?)*$/, 8, 13], 'egg-skewb': [/^[URLB]'?( [URLB]'?)*$/, 8, 13], square1: [/^\(-?\d, ?-?\d\)[^]*\//, 10, 60],
    '1x1x3': [N('[UDE]'), 4, 4], 'cubic-3x3x9': [N('[2-5]?[ud]|[URFDLBMES]'), 60, 60],
  };
  const computer = ['333', 'mirror-cube', 'arrow-cube', 'mastermorphix-3x3', 'gear-cube', 'void-cube', '222', 'pyraminx', 'megaminx', 'skewb', 'egg-skewb', 'tetraminx', 'pyramorphix', 'master-pyramorphix', 'mastermorphix',
    'jings-pyraminx', 'dino-cube', 'skewb-diamond', 'baby-fto', '1x1x3', '1x2x2', '1x2x3', '1x3x3', '2x2x3', '1x4x6'];
  const official = [...Object.keys(kinds).filter((id) => id !== '1x1x3' && id !== 'cubic-3x3x9'), 'clock', 'fto', 'baby-fto', 'kilominx', 'master-tetraminx', 'redi-cube'];
  const flat = ['clock', 'loopover'];
  // Every cube page: a fitting scramble, and a simulator that draws, turns, scrambles and really solves.
  async function cubePage({ b, text, click, size, go, noSideScroll, shot, still, settled, returnsTo, press, spot, arrows, grab, pull }, id) {
    await go(`collection/${id}`, player);
    assert.equal(await b.evaluate(`!!${$('#pad')} || !!${$('.timer')}`), false, `${id}: the timer has a page of its own`);
    for (const width of flat.includes(id) ? [390, 800, 1200] : [800, 1200]) { await size(width, 850); await noSideScroll(`${id} at ${width}`); }
    const solid = !flat.includes(id), turnable = solid || id === 'loopover';
    if (turnable) await b.until($('.view.turnable'));
    assert.deepEqual(await b.evaluate(`[...document.querySelectorAll('.side-name')].map((x) => x.textContent)`), solid ? ['Front', 'Back'] : [], id);
    const start = await settled(undefined, 8); // the two views can appear one after the other
    assert.equal(await b.evaluate(`!!${$('#notes')} || /Notes|Turn it|More turns/.test(${$('main')}.innerText)`), false, id);
    assert.deepEqual(await b.evaluate(`${player}.experimentalModel.tempoScale.get().then((speed) => [speed, ${$('#speed')}?.value])`), [4, '4'], `${id}: four times the library's pace at first, with a choice`);
    assert.equal(await b.evaluate(`!!${$('.turns')}`), !turnable, `${id}: buttons only where dragging is not possible`);
    if (id === '1x1x3') { // its top only spins in place: neither a press nor the player's own handling may turn it
      const at = await spot(.254, .2);
      await press('mousePressed', at);
      assert.equal((await arrows()).length, 0, 'no arrows on the top');
      await press('mouseReleased', at); await still();
      await returnsTo(start, 'pressing the top must change nothing');
    }
    if (turnable) { // a drag on a block makes the turn named on the arrow
      const { at, list } = await grab(solid ? .25 : .5, .6), a = list[id.length % list.length];
      await pull(at, a);
      assert.equal(await b.evaluate(`document.querySelector('.arrows g.meant')?.dataset.step`), a.step, `${id}: the arrow is highlighted`);
      assert.equal(await text('#count'), 'No moves yet', `${id}: no turn before the release`);
      await press('mouseReleased', at); await still();
      assert.equal((await arrows()).length, 0, `${id}: the arrows go when the turn is made`);
      assert.equal(await text('#count'), 'Step 1 of 1', id);
      assert.equal(await text('#moves button'), a.step, id);
      await settled(start);
      await click('#prev'); await still();
      await returnsTo(start, `${id}: a step back must undo the dragged turn`);
    } else { // buttons, which go both ways
      const at = await spot(.3, .5);
      await press('mousePressed', at); await pull(at, { x: 1, y: 0 }); await press('mouseReleased', at);
      assert.equal(await text('#count'), 'No moves yet', `${id} cannot be dragged`);
      await click('.turns button'); await still();
      await settled(start); // the turn shows
      assert.equal(await text('#count'), 'Step 1 of 1');
      await click('#prev'); await still();
      await returnsTo(start, `${id}: a step back must restore the picture`);
      await click('#next'); await still();
      await click('#reverse'); await click('.turns button'); await still();
      assert.equal(await text('#count'), 'Step 2 of 2');
      await returnsTo(start, `${id}: Reverse must undo the turn`);
      await click('#reverse');
    }
    if (solid) { // a drag beside it turns the view
      const at = await spot(.01, .97);
      await press('mousePressed', at); await pull(at, { x: .8, y: -.6 }, 60);
      assert.equal((await arrows()).length, 0, id);
      await press('mouseReleased', at);
      await settled(start, 4);
      assert.equal(await text('#count'), 'Step 0 of 1', `${id}: turning the view is not a step`);
      assert.equal(await b.evaluate(`${$('.reset-view')}.hidden`), false, id);
      await click('.reset-view');
      await returnsTo(start, `${id}: Reset view`);
      if (id === '333') { // the Back view turns too, over the top, to any view; the Front still looks from the opposite side
        const facing = () => b.evaluate(`${$('.simulator .view')}.dataset.facing.split(' ').map(Number)`);
        const cameras = `${player}.experimentalCurrentVantages().then((vs) => Promise.all([...vs].map((v) => v.camera())))`;
        const home = await facing();
        const size = await b.evaluate(`${player}.experimentalCurrentVantages().then((vs) => [...vs][1].canvasInfo()).then(({ canvas }) => Math.min(canvas.clientWidth, canvas.clientHeight))`);
        const at = await spot(.55, .05);
        await press('mousePressed', at); await pull(at, { x: 0, y: 1 }, size * 150 / 180);
        await new Promise((r) => setTimeout(r, 150)); // no flick
        await press('mouseReleased', [at[0], at[1] + size * 150 / 180]);
        const now = await facing();
        assert.ok(now[4] < 0, `the views can turn over the top: up is now ${now.slice(3)}`);
        assert.ok(Math.hypot(now[0] - home[0], now[1] - home[1], now[2] - home[2]) > 1, 'the Front turned with the Back');
        assert.ok(await b.evaluate(`${cameras}.then(([f, k]) => f.position.distanceTo(k.position.clone().negate()) < 1e-6 && f.up.distanceTo(k.up) < 1e-6)`), 'Front and Back opposite');
        assert.equal(await b.evaluate(`${$('.reset-view')}.hidden`), false);
        await click('.reset-view');
        assert.deepEqual(await facing(), home, 'Reset view');
        await returnsTo(start, 'Reset view after turning over the top');
      }
    }
    // A challenge of two turns, and a link to it.
    await click('#challenge');
    await b.until(`!${$('#solve')}.disabled && !${$('.challenge')}.hidden && !${$('.setup')}.hidden`, 60000);
    const two = (await text('.setup')).replace(/^Random turns: /, '');
    assert.equal(two.match(/\([^)]*\)|\/|[^\s()/]+/g).length, 2, `${id}: ${two}`);
    assert.equal(await b.evaluate(`${$('[data-turns="2"]')}.getAttribute('aria-pressed')`), 'true', `${id} (line 296)`);
    await b.evaluate(`navigator.clipboard.writeText = async (x) => { window.copied = x; }`);
    await click('#share');
    await b.until(`${$('.simulator .message')}.textContent.startsWith('Link copied')`);
    const shared = new URL(await b.evaluate('window.copied'));
    const query = new URLSearchParams(shared.hash.split('?')[1]);
    assert.ok(shared.hash.startsWith(`#/c/${id}?`), shared.hash);
    assert.equal(query.get('n'), '2', `${id} (line 303)`);
    assert.match(query.get('m'), /^A[A-Za-z0-9_-]+$/, `${id}: every step by number, none spelled out`);
    // The link opens the same challenge.
    await b.evaluate(`location.hash = ${JSON.stringify(shared.hash)}`);
    await b.until(`!${$('#solve')}.disabled && ${$('.setup')}.textContent.replace(/\\s+/g, ' ') === ${JSON.stringify(`Random turns: ${two}`.replace(/\s+/g, ' '))} && ${$('[data-turns="2"]')}.getAttribute('aria-pressed') === 'true'`, 60000);
    await click('#challenge');
    assert.equal(await b.evaluate(`${$('.challenge')}.hidden`), true, `${id} (line 309)`);
    // A scramble of the right kind: the notation and length must fit this puzzle only.
    const challenged = await text('.setup');
    await click('#scramble-sim');
    await b.until(`!${$('#solve')}.disabled && !${$('.setup')}.hidden && ${$('.setup')}.textContent !== ${JSON.stringify(challenged)}`, 60000);
    assert.equal((await text('.setup')).startsWith('Random turns:'), !official.includes(id), `${id} (line 314)`);
    const timed = (await text('.setup')).replace(/^[^:]*: /, '').trim();
    const [pattern, min, max] = kinds[id] ?? [/./, 2, 400], length = timed.split(/\s+/).length;
    assert.match(timed, pattern, `${id} (line 317)`);
    assert.ok(length >= min && length <= max, `${id}: ${length} moves`);
    await settled(start);
    assert.equal(await b.evaluate(solvedNow), false, `${id} (line 320)`);
    const own = async () => {
      if (!turnable) { await b.evaluate(`document.querySelectorAll('.turns button')[1].click()`); return; }
      const { at, list } = await grab(solid ? .25 : .5, .6);
      await pull(at, list[0]); await press('mouseReleased', at);
    };
    if (id !== 'square1') await own(); // and a turn of one's own
    if (await b.evaluate(solvedNow)) await own(); // which solves Pyramorphix one time in twelve
    if (!computer.includes(id)) { // no Solve (no retracing, the user's wish): play backward to the scramble, forward to the end
      assert.equal(await b.evaluate(`${$('#solve')}.hidden`), true, `${id}: no Solve without a computer solver`);
      const m = await b.evaluate(`document.querySelectorAll('#moves button').length`);
      if (m === 0) { assert.equal(await b.evaluate(`${$('#play-back')}.disabled && ${$('#play')}.disabled`), true, `${id}: nothing to play`); return; }
      await click('#play-back');
      await b.until(`${$('#count')}.textContent === 'Step 0 of ${m}' && ${$('#play-back')}.getAttribute('aria-label') === 'Play backward'`, 30000); await still();
      await click('#play');
      await b.until(`${$('#count')}.textContent === 'Step ${m} of ${m}' && ${$('#play')}.getAttribute('aria-label') === 'Play forward'`, 30000); await still();
      if (['square1', 'redi-cube', 'mirror-4x4', 'arrow-4x4', 'cubic-3x3x9', 'clock', 'starminx-combo', '2x3x3', '3x4x5', '4x5x7'].includes(id)) await shot('sim-' + id);
      return;
    }
    await click('#solve');
    await b.until($('#solution-kind'), 30000);
    await b.evaluate(`(() => { const s = document.querySelector('#solve'); if (s.getAttribute('aria-label') === 'Pause') s.click(); })()`); // Solve plays it: stop
    if (['333', 'square1', 'redi-cube', 'void-cube', 'mirror-cube', 'mirror-4x4', 'arrow-cube', 'arrow-4x4', 'gear-cube', 'cubic-3x3x9', 'megaminx', 'clock', 'starminx-combo', '1x1x3', '2x3x3', '3x4x5', '4x5x7'].includes(id)) { await settled(await b.evaluate(solvedNow) ? undefined : start); await shot('sim-' + id); } // a short solution may have played to the end
    const n = await b.evaluate(`document.querySelectorAll('#moves button').length`);
    if (n > 1) await b.evaluate(`[...document.querySelectorAll('#moves button')].at(-2).click()`); // jump near the end
    await click('#next'); await still();
    assert.equal(await text('#count'), `Step ${n} of ${n}`);
    assert.equal(await b.evaluate(solvedNow), true, `${id} is not solved at the end`);
    if (id === 'egg-skewb' || id === 'mastermorphix-3x3') { // its shape back too: every centre's twist home (the user's bug report)
      assert.equal(await b.evaluate(`(async () => {
        const m = ${player}.experimentalModel, [k, setup, alg] = await Promise.all([m.kpuzzle.get(), m.setupAlg.get(), m.alg.get()]);
        return k.defaultPattern().applyAlg(setup.alg).applyAlg(alg.alg).isIdentical(k.defaultPattern());
      })()`), true, 'the egg is not an egg again after Solve');
    }
  }
  const todo = [...ids, '1x1x3', '1x2x3', '1x4x6', '2x5x5', '4x5x7'], failed = []; // the last five are not listed, but have a page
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
  done('82 cube pages: scramble, turn, step back, a challenge of two turns and its link, solve');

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
  // A box that is not listed: the picker leads to it, and it stands between its listed neighbours.
  const pick = async (...sides) => {
    await go('group/boxes');
    await b.evaluate(`document.querySelectorAll('.sizes select').forEach((s, i) => { s.value = ${JSON.stringify(sides)}[i]; s.dispatchEvent(new Event('change')); })`);
  };
  await go('group/boxes');
  assert.deepEqual(await b.evaluate(`[...document.querySelectorAll('.sizes select')].map((s) => s.value)`), ['3', '4', '5']);
  await pick('1', '1', '1');
  assert.equal(await b.evaluate(`${$('.sizes button')}.disabled`), true, 'a single block cannot be opened');
  await shot('boxes');
  for (const [sides, id, before, after] of [[['4', '3', '3'], '3x3x4', '2x4x6', '3x3x7'], [['3', '3', '3'], '333', '222', '444'],
    [['5', '2', '5'], '2x5x5', '2x4x6', '3x3x4'], [['7', '7', '6'], '6x7x7', '4x4x5', 'pyraminx'], [['2', '1', '1'], '1x1x2', 'mastermorphix-3x3', '1x3x3']]) {
    await pick(...sides);
    await click('.sizes button');
    await b.until(on(`collection/${id}`));
    assert.deepEqual(await b.evaluate(`['#previous-puzzle', '#next-puzzle'].map((s) => document.querySelector(s).hash.split('/').at(-1))`), [before, after], id);
  }
  // A box changes its shape: the two turns in the photos of the real 3x4x5, made by dragging.
  await go('collection/3x4x5', player);
  await b.until($('.view.turnable'));
  const box = await settled(undefined, 8), shapes = [box];
  for (const [x, y, step] of [[.287, .5, 'R'], [.124, .34, 'Uw2']]) {
    const { at, list } = await grab(x, y), a = list.find((o) => o.step === step);
    assert.ok(a, `${step} is not among ${list.map((o) => o.step)}`);
    if (step === 'Uw2') assert.ok(!list.some((o) => /^2?U2/.test(o.step)), 'a top layer that is not full does not turn on its own');
    await pull(at, a); await press('mouseReleased', at); await still();
    shapes.push(await settled(shapes.at(-1)));
  }
  assert.deepEqual(await b.evaluate(`[...document.querySelectorAll('#moves button')].map((m) => m.textContent)`), ['R', 'Uw2']);
  await shot('photo-shape');
  { // the bare top of a block that sticks out can be held, and what is offered are turns that take it along
    const at = await spot(.272, .622);
    await press('mousePressed', at);
    const offered = (await arrows()).map((a) => a.step.replace("'", ''));
    assert.ok(offered.includes('R') && offered.includes('F2'), `a block out in front goes with the right and the front layer, not ${offered}`);
    await press('mouseReleased', at);
  }
  for (let i = 0; i < 2; i++) { await click('#prev'); await still(); }
  await returnsTo(box, 'two steps back must give the box again');
  // Or it keeps its shape, if the user wants that.
  const choice = $('#break-shape'), ready = $('.view.turnable'), rowCount = () => b.evaluate(`document.querySelectorAll('.history li').length`);
  const scrambleNow = async () => {
    await click('#scramble-sim');
    await b.until(`!${$('#solve')}.disabled && !${$('.setup')}.hidden`, 60000);
    return (await text('.setup')).replace(/^[^:]*: /, '').trim().split(/\s+/);
  };
  const sideTurns = async () => { // what the right layer offers, held at the front
    const { at, list } = await grab(.287, .5);
    await press('mouseReleased', at);
    return list.map((a) => a.step.replace("'", '')).filter((m) => m.startsWith('R'));
  };
  await b.until(ready);
  assert.equal(await b.evaluate(`${choice}.checked`), true, 'on by default');
  assert.ok((await sideTurns()).every((m) => m === 'R'));
  await shot('shape-on');
  await b.evaluate(`${choice}.focus()`);
  await key('keyDown'); await key('keyUp'); // by keyboard, which keeps its place
  await b.until(`${choice} && !${choice}.checked && ${ready} && document.activeElement === ${choice}`);
  await settled(undefined, 4);
  assert.ok((await scrambleNow()).every((m) => /^\d?[A-Z]2'?$/.test(m)), 'half turns only');
  assert.ok((await sideTurns()).every((m) => m === 'R2'));
  await click('#scramble-sim');
  await b.until(`!${$('#solve')}.disabled && !${$('.setup')}.hidden`);
  await settled(box);
  assert.equal(await b.evaluate(`${$('#solve')}.hidden`), true, 'no computer solver for a 3x4x5 keeping its shape: no Solve');
  await shot('shape-off');
  await size(390, 850, true);
  await noSideScroll('a box with its choice, on a phone');
  await shot('shape-phone');
  await size(1200, 850);
  await b.send('Page.reload');
  await b.until(`${choice} && !${choice}.checked && ${ready}`, 60000);
  // A small one, which the computer solves in this mode too.
  await go('collection/1x3x3', `${choice} && !${choice}.checked && ${ready}`);
  await click('#scramble-sim');
  await b.until(`!${$('#solve')}.disabled && !${$('.setup')}.hidden`);
  await click('#solve');
  await b.until($('#solution-kind'), 30000);
  for (const id of ['3x3x4', '333']) { await go(`collection/${id}`, ready); assert.equal(await b.evaluate(`!!${choice}`), false, `${id} has nothing to choose`); }
  await go('collection/3x4x5', `${choice} && ${ready}`);
  await click('#break-shape');
  await b.until(`${choice}?.checked && ${ready}`);
  assert.ok((await sideTurns()).every((m) => m === 'R'));
  // On the timer, the two modes are two puzzles, each with its own times.
  const timerReady = `${$('#pad')} && !${$('#scramble')}.classList.contains('message')`;
  await go('timer/3x4x5', timerReady);
  await spaceSolve(150);
  assert.equal(await rowCount(), 1);
  await go('timer/3x4x5-box', timerReady);
  assert.equal(await rowCount(), 0, 'its times are its own');
  assert.ok((await text('#scramble')).trim().split(/\s+/).every((m) => /^\d?[A-Z]2'?$/.test(m)), 'half turns only');
  assert.equal(await b.evaluate(`${$('#timer-puzzle')}.selectedOptions[0].textContent`), '3x4x5, keeping its shape');
  await go('timer/3x4x5', timerReady);
  assert.equal(await rowCount(), 1, 'and the first time is there again');
  await click('.history .remove');
  assert.equal(await rowCount(), 0);
  for (const id of ['3x4x9', '1x1x1', '4x3x3', '3x4x5-box']) {
    await go(`collection/${id}`);
    assert.ok((await text('main')).includes('There is no page here'), id);
  }
  done('the size picker, a box that changes its shape or keeps it, boxes that are not listed, and no box beyond 7');

  await go('collection/dino-cube');
  const group = await strip();
  assert.ok(group.includes('skewb') && !group.includes('333'));
  await click('#previous-puzzle');
  await b.until(on(`collection/${ids[ids.indexOf('dino-cube') - 1]}`));
  await click('.strip a[data-id="skewb"]');
  await b.until(`(${on('collection/skewb')}) && scrollY === 0`);
  done('the strip of nearby puzzles, and Next through all 82');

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
  await go('collection/fto', player);
  await go('collection/dino-cube', player);
  await click('#scramble-sim');
  await b.until(`!${$('#solve')}.disabled && !${$('.setup')}.hidden`);
  await click('#solve');
  await b.until(`${$('.simulator .message')}.textContent === 'No solution found.'`, 15000); // no retracing in its place
  assert.equal(await b.evaluate(`document.querySelector('#solution-kind')`), null);
  assert.equal(await b.evaluate('window.stopped'), 2);
  await b.send('Page.reload');
  await b.until(player);
  done('a search without end is stopped, and scrambles go on');

  // The timer, on a page of its own: from the header, with the puzzle last chosen.
  await go('collection/333', player);
  await click('.timer-link');
  await b.until(`(${on('timer')}) && ${scrambleReady} && ${$('#timer-puzzle')}.value === '3x4x5'`); // the last one timed
  assert.equal(await b.evaluate(`${$('.timer-link')}.getAttribute('aria-current')`), 'page');
  const [options, keeping] = await b.evaluate(`(() => { const o = [...document.querySelectorAll('#timer-puzzle option')]; return [o.length, o.filter((x) => x.value.endsWith('-box')).length]; })()`);
  assert.ok(keeping > 0 && options === 82 + keeping, `every puzzle, and the boxes that can change shape also keeping it: ${options}, ${keeping}`);
  await b.evaluate(`{ const s = ${$('#timer-puzzle')}; s.value = '333'; s.dispatchEvent(new Event('change')); }`);
  await b.until(`(${on('timer/333')}) && ${scrambleReady}`);
  assert.equal(await b.evaluate(`${$('.sim-link')}.hash`), '#/collection/333');
  await go('timer/2x5x5', scrambleReady); // not listed, but opened by its address
  assert.equal(await b.evaluate(`${$('#timer-puzzle')}.selectedOptions[0].textContent`), '2x5x5');
  await go('timer/nowhere', `!${$('h1')}`);
  await go('timer', `${scrambleReady} && ${$('#timer-puzzle')}.value === '2x5x5'`);
  await go('timer/333', scrambleReady);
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
  assert.equal(await b.evaluate('location.hash'), '#/timer/333');
  await noSideScroll('timer on a phone');
  await shot('phone-timer');
  done('a solve by touch');
  await go('');
  await b.evaluate(`document.querySelector('.types a').focus()`);
  assert.deepEqual(await b.evaluate(`[matchMedia('(hover: hover)').matches, document.querySelectorAll('.scrambled').length]`), [false, 0], 'without a pointer no second picture is loaded');
  await b.send('Emulation.setTouchEmulationEnabled', { enabled: false });
  await size(1200, 850);
  await go('timer/333', scrambleReady);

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
  await b.until(`document.querySelectorAll('.history li').length === 5 && ${scrambleReady}`);
  assert.deepEqual(await solves(), before);
  await shot('timer-333');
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

  // Any key stops the clock, an arrow too; afterwards the history opens in full.
  await key('keyDown'); await phase('ready'); await key('keyUp'); await phase('running');
  await key('keyDown', 'ArrowLeft', 'ArrowLeft'); await phase('stopped');
  await b.send('Input.dispatchKeyEvent', { type: 'keyDown', code: 'ArrowLeft', key: 'ArrowLeft', autoRepeat: true });
  await key('keyUp', 'ArrowLeft', 'ArrowLeft'); await phase('idle');
  await spaceSolve(100);
  assert.equal((await solves()).length, 8);
  assert.equal(await b.evaluate(`document.querySelectorAll('.history li').length`), 5);
  await click('.history > button');
  assert.equal(await b.evaluate(`document.querySelectorAll('.history li').length`), 8);
  await size(390, 800, true); await noSideScroll('timer page on a phone'); await shot('timer-phone'); await size(1200, 850);

  // The scrambled puzzle on the timer page: off at first, then as the scramble leaves it; turned around by dragging, never turned itself.
  const ref = $('.scrambled-view[data-shown] twisty-player');
  const refSetup = () => b.evaluate(`${ref}.experimentalModel.setupAlg.get().then((a) => a.alg.toString())`);
  const refAngle = () => b.evaluate(`${$('.scrambled-view')}.dataset.facing`);
  const quiet = (where) => assert.deepEqual(b.problems, [], where);
  assert.deepEqual(await b.evaluate(`[${$('#show-scrambled')}.checked, document.querySelectorAll('twisty-player').length]`), [false, 0], 'off at first');
  await click('#show-scrambled');
  await b.until(`!!${ref} && ${scrambleReady}`, 60000);
  await b.until(`${ref}.experimentalModel.setupAlg.get().then((a) => a.alg.toString() === ${$('#scramble')}.textContent.trim().split(/\\s+/).join(' '))`, 10000);
  assert.ok((await refSetup()).split(' ').length >= 15, 'the whole scramble');
  assert.equal(await b.evaluate(`!!${$('.scrambled-view.turnable')} || !!${$('.arrows')} || !!${$('#moves')}`), false, 'nothing to turn with');
  await b.until(`!!${$('.scrambled-view')}.dataset.facing`, 10000);
  const firstAngle = await refAngle(), firstSetup = await refSetup();
  const refAt = await spot(.25, .5);
  await press("mousePressed", refAt); await pull(refAt, { x: 1, y: .4 }, 120); await press("mouseReleased", refAt);
  await b.until(`${$('.scrambled-view')}.dataset.facing !== ${JSON.stringify(firstAngle)}`, 5000);
  assert.equal(await refSetup(), firstSetup, 'a drag turns the view, not the puzzle');
  assert.equal(await b.evaluate(`${ref}.experimentalModel.alg.get().then((a) => a.alg.toString())`), '', 'and makes no move');
  assert.equal(await b.evaluate(`${$('#pad')}.dataset.phase`), 'idle', 'nor starts the clock');
  await settled(); await shot('timer-scrambled');
  quiet('shown and turned around');
  await click('#new-scramble'); // as after a solve
  await b.until(`${scrambleReady} && ${$('#scramble')}.textContent.trim().split(/\\s+/).join(' ') !== ${JSON.stringify(firstSetup)}`, 30000);
  await b.until(`!!${ref} && ${ref}.experimentalModel.setupAlg.get().then((a) => a.alg.toString() === ${$('#scramble')}.textContent.trim().split(/\\s+/).join(' '))`, 10000);
  quiet('the next scramble');
  await b.send('Page.reload');
  await b.until(`${$('#show-scrambled')}?.checked && !!${ref} && ${scrambleReady}`, 60000);
  await size(390, 800, true); await noSideScroll('timer page with the scrambled puzzle on a phone'); await settled(); await shot('timer-scrambled-phone'); await size(1200, 850);
  await b.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'dark' }] });
  await shot('timer-scrambled-dark');
  await b.send('Emulation.setEmulatedMedia', { features: [] });
  for (const id of ['3x4x5-box', 'square1', 'clock']) {
    await go('timer/' + id, `!!${ref} && ${scrambleReady}`);
    await b.until(`${ref}.experimentalModel.setupAlg.get().then((a) => a.alg.toString().length > 0)`, 10000);
    await settled(); await shot('timer-scrambled-' + id);
    quiet(id);
  }
  await go('timer/333', `!!${ref}`);
  await click('#show-scrambled');
  assert.equal(await b.evaluate(`document.querySelectorAll('twisty-player').length`), 0, 'off again: gone');
  quiet('turned off');
  assert.equal(await b.evaluate(`JSON.parse(localStorage.getItem('cubecoach:settings')).showScrambled`), false);
  done('the scrambled puzzle on the timer page, locked');
  // On a cube page arrows step, also right after a click in the simulator, and space does nothing.
  await go('collection/333', $('.view.turnable'));
  await settled(undefined, 8);
  const steps = () => text('#count');
  for (const step of ['U', 'L', 'R']) await make(step);
  await mouse('#prev'); await mouse('#next');
  assert.equal(await steps(), 'Step 3 of 3');
  await key('keyDown', 'ArrowLeft', 'ArrowLeft'); await key('keyUp', 'ArrowLeft', 'ArrowLeft');
  assert.equal(await steps(), 'Step 2 of 3');
  await b.evaluate('document.activeElement.blur()'); // a focused button takes space, as everywhere
  await key('keyDown'); await key('keyUp');
  assert.equal(await steps(), 'Step 2 of 3');
  assert.equal((await solves()).length, 8);
  done('the history opens in full; arrows step the simulator, and space there times nothing');

  // Challenge mode. A shared challenge of two turns, solved by hand, counts once; after Solve it does not count.
  const progress = () => b.evaluate(`JSON.parse(localStorage.getItem('cubecoach:challenge') ?? '{"progress":{}}').progress`);
  const message = () => text('.simulator .message');
  const openLink = async (page, query, ready) => {
    await go('');
    await b.evaluate(`location.hash = ${JSON.stringify(`#/${page}?${query}`)}`);
    await b.until(`(${on(page)}) && ${$('.view.turnable')} && (${ready})`, 60000);
  };
  const sharedReady = `!${$('.setup')}.hidden && !${$('#solve')}.disabled`;
  await openLink('collection/333', 's=R%20U&n=2', sharedReady);
  assert.equal(await b.evaluate(`${$('#challenge')}.checked && ${$('[data-turns="2"]')}.getAttribute('aria-pressed')`), 'true');
  assert.equal(await text('.setup'), 'Random turns: R U');
  assert.equal(await text('#challenge-now'), '2 turns: solved 0 of 3');
  await make("U'"); await make("R'");
  assert.equal(await message(), 'Solved! 2 turns: 1/3. Next one…');
  assert.equal(await b.evaluate(`${$('.simulator .message')}.classList.contains('win')`), true, 'highlighted');
  assert.deepEqual(await progress(), { 333: { 2: 1 } });
  assert.equal(await text('#challenge-now'), '2 turns: solved 1 of 3');
  await click('#reset'); // back to the scramble
  assert.equal(await text('.setup'), 'Random turns: R U');
  assert.equal(await steps(), 'No moves yet');
  await make("U'"); await make("R'");
  assert.equal(await message(), '', 'a scramble counts once');
  await new Promise((ok) => setTimeout(ok, 2000));
  assert.equal(await text('.setup'), 'Random turns: R U', 'Reset stops the next scramble');
  await click('#prev'); await click('#next'); // undo and redo
  assert.deepEqual(await progress(), { 333: { 2: 1 } });
  // Share link shares the state now, the moves folded in, and after a move no longer as a challenge.
  await click('#prev');
  await b.evaluate(`navigator.clipboard.writeText = async (x) => { window.copied = x; }`);
  await click('#share');
  await b.until(`${$('.simulator .message')}.textContent.startsWith('Link copied')`);
  const partwayLink = new URL(await b.evaluate('window.copied'));
  const partway = new URLSearchParams(partwayLink.hash.split('?')[1]);
  assert.equal(partway.get('n'), null, 'the state now, not a challenge');
  assert.ok(partwayLink.hash.length < 24, partwayLink.hash);
  assert.ok(partway.get('p'), 'two states: the one opened and this one');
  await click('#next');
  await click('#scramble-sim');
  await b.until(`${sharedReady} && ${$('.setup')}.textContent !== 'Random turns: R U'`);
  assert.equal((await text('.setup')).split(' ').length, 4, 'two turns again');
  await click('#solve'); // finds the solution and plays it
  await b.until($('#solution-kind'), 30000);
  await b.until(`${$('.simulator .message')}.textContent === 'Solved with Solve: not counted.'`, 10000);
  assert.deepEqual(await progress(), { 333: { 2: 1 } });
  await b.evaluate(`localStorage.setItem('cubecoach:challenge', JSON.stringify({ version: 1, progress: { 333: { 2: 2 } } }))`);
  await openLink('collection/333', 's=R%20U&n=2', sharedReady);
  await make("U'"); await make("R'");
  assert.equal(await message(), '2 turns done! Next: 3.');
  assert.equal(await b.evaluate(`${$('[data-turns="2"]')}.classList.contains('done')`), true);
  await shot('challenge-done');
  // On by itself, to the next level, in full screen too.
  await b.until(`${sharedReady} && ${$('[data-turns="3"]')}.getAttribute('aria-pressed') === 'true' && !${$('.simulator .message')}.classList.contains('win')`, 15000);
  assert.equal((await text('.setup')).split(' ').length, 5, 'three turns');
  await b.evaluate(`localStorage.setItem('cubecoach:challenge', JSON.stringify({ version: 1, progress: { 333: { 2: 3 } } }))`);
  await openLink('collection/333', 's=R%20U&n=2', sharedReady);
  await mouse('.full-screen'); await b.until($('.simulator.full'));
  await make("U'"); await make("R'");
  assert.ok(await b.evaluate(`(() => { const m = ${$('.simulator .message')}, r = m.getBoundingClientRect(); return m.classList.contains('win') && m.textContent === '2 turns done! Next: 3.' && r.height > 0 && r.bottom <= innerHeight; })()`), 'highlighted in full screen');
  await b.until(`${sharedReady} && ${$('[data-turns="3"]')}.getAttribute('aria-pressed') === 'true' && ${$('.setup')}.textContent !== 'Random turns: R U'`, 15000);
  await mouse('.full-screen'); await b.until(`!${$('.simulator.full')}`);
  // A link to a state partway: a plain shared scramble, not a challenge.
  const counted = await progress();
  // A two-state link opens from O, its states as bookmarks, so undo and redo pass through them all.
  const linkReady = `${$('[data-bookmark][aria-current]')} && !${$('#solve')}.disabled`;
  await openLink(partwayLink.hash.slice(2).split('?')[0], partwayLink.hash.split('?')[1], linkReady);
  assert.equal(await b.evaluate(`${$('#challenge')}.checked`), false);
  // It holds two states: S1, the link opened before (R U), and S2, where it was shared (R U U', so R), with the step between.
  const marked = () => b.evaluate(`[...document.querySelectorAll('.mark:not([hidden]) [data-bookmark]')].map((x) => x.dataset.bookmark + '=' + x.title.split(': ')[1].replace(/\. Drag away to remove$/, '')).join(' ')`);
  const current = () => b.evaluate(`${$('[data-bookmark][aria-current]')}?.dataset.bookmark ?? ''`);
  const grouped = () => b.evaluate(`[...document.querySelectorAll('#moves button')].map((x) => (x.parentElement.classList.contains('group-start') ? '|' : '') + (x.dataset.group ?? '-')).join(' ')`);
  assert.deepEqual([await marked(), await current(), await b.evaluate(`!!${$('.pair')}`), await b.evaluate(`${$('.setup')}.hidden`)], ['1=O 2=S1 3=S2', '3', false, true], 'its states as bookmarks: O, S1, S2');
  assert.deepEqual([await steps(), await text('#moves'), await grouped()], ['Step 3 of 3', "RUU'", '|a a |b'], 'from O, grouped O to S1 and S1 to S2');
  for (let i = 0; i < 3; i++) { await click('#prev'); await still(); }
  assert.deepEqual([await steps(), await current()], ['Step 0 of 3', '1'], 'undo goes back to O');
  await click('#next'); await click('#next'); await still();
  assert.equal(await current(), '2', 'and on through S1');
  await click('#next'); await still();
  await make('U'); await make("U'"); await make("R'");
  assert.deepEqual(await progress(), counted, 'solving it counts for nothing');
  assert.equal(await grouped(), '|a a |b - - -', 'steps after the last bookmark in no group');
  await click('[data-bookmark="2"]'); await still();
  assert.deepEqual([await steps(), await current()], ['Step 2 of 6', '2'], 'back to S1, the moves since kept to redo');
  await click('#reset');
  await click('[data-bookmark="3"]'); await still();
  assert.deepEqual([await steps(), await current()], ['Step 3 of 3', '3'], 'back to S2, even after Reset');
  // Shared again from S2: the same pair. From a state after it: S2 and that state.
  await b.evaluate(`navigator.clipboard.writeText = async (x) => { window.copied = x; }`);
  await click('#share');
  await b.until(`window.copied`);
  assert.equal(new URL(await b.evaluate('window.copied')).hash, partwayLink.hash, 'the same pair');
  await make('U');
  await b.evaluate('window.copied = undefined');
  await click('#share');
  await b.until(`window.copied`);
  const onward = new URL(await b.evaluate('window.copied')).hash;
  await openLink(onward.slice(2).split('?')[0], onward.split('?')[1], linkReady);
  assert.deepEqual([await steps(), await text('#moves')], ['Step 2 of 2', 'RU']);
  assert.equal(await marked(), '1=O 2=S1 3=S2');
  // An older link, with the scramble written out, still opens.
  await openLink('collection/333', `s=${encodeURIComponent("R U U'")}`, sharedReady);
  assert.equal(await text('.setup'), "Shared scramble: R U U'");
  assert.equal(await marked(), '1=O 2=S1', 'one state: O and it');
  await make('U'); await make("R'");
  assert.deepEqual(await progress(), counted, 'solving it counts for nothing');
  // Links that do not fit, a box that keeps its shape, and no clipboard.
  await openLink('collection/333', 's=R%20Q', `${$('.simulator .message')}.textContent !== ''`);
  assert.equal(await message(), "Link's scramble doesn't fit this puzzle.");
  assert.equal(await b.evaluate(`${$('.setup')}.hidden && ${$('#share')}.disabled`), true);
  await openLink('collection/3x4x5', 's=R2%202U2&shape=keep', sharedReady);
  assert.equal(await b.evaluate(`${$('#break-shape')}.checked || ${$('#challenge')}.checked`), false);
  assert.equal(await text('.setup'), 'Shared scramble: R2 2U2');
  assert.notEqual(await b.evaluate(`JSON.parse(localStorage.getItem('cubecoach:settings')).breakShape`), false, 'only for this visit');
  // No clipboard API (an http page): the old copy command, no field to copy from.
  await b.evaluate(`Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true }); window.copied = undefined;
    document.addEventListener('copy', () => { window.copied = document.querySelector('body > textarea')?.value; }, { once: true })`);
  await click('#share');
  await b.until(`${$('.simulator .message')}.textContent !== ''`);
  assert.equal(await message(), 'Link copied.');
  assert.equal(await b.evaluate(`!!document.querySelector('.share-field, .simulator textarea, .simulator input[type=text]')`), false, 'no field');
  assert.match(await b.evaluate('window.copied'), /#\/c\/3x4x5\?m=A&p=A[A-Za-z0-9_-]+&shape=keep$/);
  // A phone opens its share sheet with the link; closing it says nothing.
  await b.evaluate(`window.matchMedia = (q) => ({ matches: q === '(pointer: coarse)' }); window.sheet = [];
    navigator.share = async ({ url }) => { window.sheet.push(url); if (window.sheet.length > 1) throw new DOMException('closed', 'AbortError'); }`);
  await click('#share');
  await b.until('window.sheet.length === 1');
  assert.match(await b.evaluate('window.sheet[0]'), /#\/c\/3x4x5\?m=A&p=A[A-Za-z0-9_-]+&shape=keep$/);
  await click('#share');
  await b.until('window.sheet.length === 2');
  assert.equal(await message(), '', 'closed: no message');
  await b.send('Page.reload');
  await b.until(`(${on('collection/3x4x5')}) && ${sharedReady} && ${$('#break-shape')}.checked === false`, 60000);
  await go('collection/333', $('.view.turnable'));
  await settled(undefined, 8);
  done('challenge mode: counted once by hand, not after Solve, done at three, then on by itself; shared links, good and bad');

  // Play backward and forward from any step, at a speed chosen on the picture and kept (the user's wish, 2026-12-26).
  const speed = async (n) => { await b.evaluate(`(() => { const s = ${$('#speed')}; s.value = '${n}'; s.dispatchEvent(new Event('change')); })()`); };
  const named = (s) => b.evaluate(`${$(s)}.getAttribute('aria-label')`);
  assert.equal(await b.evaluate(`${$('#speed')}.value`), '4', 'four times the library\'s pace at first');
  await speed(.5);
  assert.equal(await b.evaluate(`${player}.experimentalModel.tempoScale.get()`), .5);
  await click('#reset');
  for (const step of ['U', 'L', 'R']) await make(step);
  await click('#moves li:first-child button');
  assert.deepEqual([await named('#play-back'), await named('#play')], ['Play backward', 'Play forward']);
  await click('#play');
  assert.deepEqual([await named('#play'), await named('#play-back')], ['Pause', 'Play backward']);
  await click('#play');
  assert.equal(await named('#play'), 'Play forward', 'paused');
  await speed(8);
  await click('#moves li:nth-child(2) button');
  await click('#play-back');
  assert.equal(await named('#play-back'), 'Pause');
  await b.until(`${$('#count')}.textContent === 'Step 0 of 3' && ${$('#play-back')}.disabled`, 10000);
  await click('#play');
  await b.until(`${$('#count')}.textContent === 'Step 3 of 3' && ${$('#play')}.disabled && ${$('#solve')}.textContent === 'Solve'`, 10000); // at the end, not solved
  await b.send('Page.reload');
  await b.until(`${$('.view.turnable')} && ${$('#speed')}?.value === '8'`, 60000);
  assert.equal(await b.evaluate(`${player}.experimentalModel.tempoScale.get()`), 8, 'the speed is kept');
  await speed(4);
  for (const step of ['U', 'L', 'R']) await make(step);
  await click('#moves li:nth-child(2) button');
  await make("U'");
  assert.equal(await b.evaluate(`[...document.querySelectorAll('#moves button')].map((x) => x.textContent).join(' ')`), "U L U'");
  done('play backward and forward, pause, the speed kept, and a new turn from the middle');

  // Bookmarks: up to three; back along the moves keeps the later ones to redo; after another way the bookmark's moves come back;
  // a new scramble clears them, a challenge's Reset does not; small in full screen.
  {
    const moves = () => b.evaluate(`[...document.querySelectorAll('#moves button')].map((x) => x.textContent).join(' ')`);
    const marked = () => b.evaluate(`[...document.querySelectorAll('.mark:not([hidden]) [data-bookmark]')].map((x) => x.dataset.bookmark).join(' ')`);
    const current = () => b.evaluate(`${$('[data-bookmark][aria-current]')}?.dataset.bookmark ?? ''`);
    const can = () => b.evaluate(`!${$('#bookmark')}.disabled`);
    const ready = `!${$('#scramble-sim')}.disabled && !${$('.setup')}.hidden`;
    await click('#reset'); await still();
    assert.equal(await marked(), '');
    for (const step of ['U', 'L', 'R']) await make(step);
    await click('#bookmark');
    assert.deepEqual([await marked(), await current(), await can()], ['1', '1', false], 'set, and shown as where the puzzle is');
    await make('U'); await make('L');
    await click('#bookmark');
    assert.equal(await marked(), '1 2');
    assert.equal(await b.evaluate(`[...document.querySelectorAll('#moves button')].map((x) => (x.parentElement.classList.contains('group-start') ? '|' : '') + (x.dataset.group ?? '-')).join(' ')`), '|a a a |b b', 'the steps grouped by the bookmarks');
    await click('[data-bookmark="1"]'); await still();
    assert.deepEqual([await steps(), await moves(), await current()], ['Step 3 of 5', 'U L R U L', '1'], 'back along the moves');
    await click('#next'); await still(); assert.equal(await steps(), 'Step 4 of 5', 'the later ones can be redone');
    await click('[data-bookmark="1"]'); await still();
    await make("U'");
    assert.equal(await moves(), "U L R U'");
    await click('[data-bookmark="2"]'); await still();
    assert.deepEqual([await moves(), await steps(), await current()], ['U L R U L', 'Step 5 of 5', '2'], "after another way, the bookmark's moves");
    await click('#prev'); await still();
    await click('#bookmark');
    assert.equal(await marked(), '1 2 3');
    await click('#prev'); await still();
    assert.equal(await can(), false, 'not a fourth');
    assert.match(await b.evaluate(`${$('#bookmark')}.title`), /Three bookmarks/);
    assert.equal(await b.evaluate(`${$('[data-bookmark="2"]')}.title`), 'Bookmark 2: step 5. Drag away to remove');
    assert.equal(await b.evaluate(`document.querySelector('.unmark')`), null, 'no ×');
    await dragMark(2, 15, 6); // not far enough: it goes back, and nothing else happens
    assert.deepEqual([await marked(), await steps()], ['1 2 3', 'Step 3 of 5'], 'a short drag changes nothing');
    await dragMark(2, 10, 90); // off the row: removed (the user's wish: no ×)
    assert.deepEqual([await marked(), await current(), await can()], ['1 3', '1', false], 'removed, and the numbers stay; here is already 1');
    // A slip can be undone from the message, until the next action.
    const title2 = await b.evaluate(`${$('[data-bookmark="2"]')}.title`);
    assert.equal(await message(), 'Bookmark 2 removed. Undo');
    await click('.undo-remove');
    assert.deepEqual([await marked(), await message(), await b.evaluate(`${$('[data-bookmark="2"]')}.title`)], ['1 2 3', '', title2], 'Undo brings it back, at its number');
    await b.evaluate(`${$('[data-bookmark="2"]')}.focus()`);
    await key('keyDown', 'Delete', 'Delete'); await key('keyUp', 'Delete', 'Delete'); // and by keyboard
    assert.equal(await marked(), '1 3', 'Delete removes the bookmark in focus');
    await click('#prev'); await still(); await click('#next'); await still();
    assert.equal(await b.evaluate(`!!${$('.undo-remove')}?.isConnected && ${$('.simulator .message')}.contains(${$('.undo-remove')})`), false, 'gone after the next action');
    await click('#prev'); await still();
    assert.equal(await can(), true);
    await click('#bookmark');
    assert.equal(await marked(), '1 2 3', 'the free number is taken');
    // Full screen: small, and they work.
    await mouse('.full-screen'); await b.until($('.simulator.full'));
    assert.ok(await b.evaluate(`(() => { const r = ${$('[data-bookmark="1"]')}.getBoundingClientRect(); return r.height > 0 && r.height <= 40 && r.bottom <= innerHeight && ${$('#bookmark')}.offsetParent !== null; })()`), 'bookmarks in full screen');
    await shot('bookmarks-full');
    await click('[data-bookmark="1"]'); await still();
    assert.equal(await steps(), 'Step 3 of 5');
    await mouse('.full-screen'); await b.until(`!${$('.simulator.full')}`);
    await shot('bookmarks');
    // A challenge: a new scramble clears them, its Reset keeps them, Rescramble clears them.
    await click('#challenge'); await b.until(ready, 30000);
    assert.equal(await marked(), '', 'a new scramble clears them');
    await click('#bookmark'); assert.equal(await marked(), '1');
    await click('#reset'); await still();
    assert.equal(await marked(), '1', "a challenge's Reset keeps them");
    const was = await text('.setup');
    await click('#scramble-sim'); await b.until(`${ready} && ${$('.setup')}.textContent !== ${JSON.stringify(was)}`, 30000);
    assert.equal(await marked(), '', 'Rescramble clears them');
    await click('#challenge');
    await click('#bookmark'); assert.equal(await marked(), '1');
    await click('#reset'); await still();
    assert.equal(await marked(), '', 'Reset to an empty puzzle clears them');
    await click('#bookmark');
    await b.send('Page.reload'); await b.until($('.view.turnable'), 60000);
    assert.equal(await marked(), '', 'not kept on a reload');
  }
  assert.ok(await b.evaluate(`(() => { const r = ${$('.simulator')}.getBoundingClientRect(); return innerWidth < 1000 || Math.abs(r.left + r.width / 2 - document.documentElement.clientWidth / 2) < 3; })()`), 'the simulator in the middle of the page');
  done('bookmarks: three at most, back along the moves or by their own, cleared by a new scramble');

  // Dragging in detail, on the 3x3: in both views, also after looking around.
  const list = () => b.evaluate(`[...document.querySelectorAll('#moves button')].map((x) => x.textContent).join(' ')`);
  await click('#reset'); await b.until($('.view.turnable'));
  await spot(0, 0); // all of it in sight
  const home = await settled();
  const fourWays = async (x, y, names) => {
    await click('#reset');
    for (let i = 0; i < 4; i++) {
      const g = await grab(x, y);
      assert.deepEqual(g.list.map((a) => a.step).sort(), [...names].sort());
      await pull(g.at, g.list[i]); await press('mouseReleased', g.at);
      assert.equal((await list()).split(' ').at(-1), g.list[i].step);
    }
    assert.equal(await steps(), 'Step 4 of 4');
  };
  await fourWays(.265, .535, ['U', "U'", 'R', "R'"]); // the green corner next to white and red
  await fourWays(.62, .27, ['U', "U'", 'R', "R'"]); // blue seen from behind: red is on its left
  await click('#reset');
  let place = await spot(.01, .97);
  await press('mousePressed', place); await pull(place, { x: 0, y: 1 }, 90); await press('mouseReleased', place);
  await settled(home, 4);
  assert.equal(await b.evaluate(`${$('.reset-view')}.hidden`), false, 'a drag that ends outside the view must turn it');
  const g = await grab(.25, .5);
  await shot('looked-around');
  await pull(g.at, g.list[0]); await press('mouseReleased', g.at);
  assert.equal(await list(), g.list[0].step);
  await click('.reset-view'); await click('#reset');
  await returnsTo(home, 'the first view');
  // Too short, between two arrows, called off with Escape, dragged along an arrow and back: no turn.
  for (const how of ['short', 'between', 'escape', 'back']) {
    const { at, list: [a, , c] } = await grab(.265, .535);
    if (how === 'escape') { await key('keyDown', 'Escape', 'Escape'); await key('keyUp', 'Escape', 'Escape'); assert.equal((await arrows()).length, 0); }
    await pull(at, how === 'between' ? { x: (a.x + c.x) / Math.hypot(a.x + c.x, a.y + c.y), y: (a.y + c.y) / Math.hypot(a.x + c.x, a.y + c.y) } : a, how === 'short' ? 15 : 40);
    if (how === 'back') {
      assert.equal(await b.evaluate(`document.querySelectorAll('.arrows g.meant').length`), 1, 'highlighted while dragged along it');
      await press('mouseMoved', at);
      assert.equal(await b.evaluate(`document.querySelectorAll('.arrows g.meant').length`), 0, 'no longer highlighted when back');
    }
    await press('mouseReleased', at);
    assert.equal(await steps(), 'No moves yet', how);
    assert.equal((await arrows()).length, 0, how);
  }
  // While playing, taking hold of a block pauses.
  await b.evaluate(`void (${player}.tempoScale = 0.5)`);
  for (const step of ['U', 'L', 'R']) await make(step);
  await click('#moves li:first-child button'); await click('#play');
  const held = await grab(.265, .535);
  assert.equal(await b.evaluate(`${$('#play')}.getAttribute('aria-label')`), 'Play forward');
  const kept = Number((await steps()).split(' ')[1]);
  await pull(held.at, held.list[0]); await press('mouseReleased', held.at);
  assert.equal(await steps(), `Step ${kept + 1} of ${kept + 1}`);
  await b.evaluate(`void (${player}.tempoScale = 4)`);
  // With a finger, on a phone.
  await size(390, 800, true);
  await b.send('Emulation.setTouchEmulationEnabled', { enabled: true });
  await click('#reset');
  await wait(300); // the drawing takes its new size
  place = await spot(.265, .55);
  const from = await b.evaluate('scrollY');
  await touch('touchStart', ...place);
  const up = (await arrows()).find((a) => a.step === 'R');
  assert.ok(up, 'arrows under a finger');
  await touch('touchMove', place[0] + up.x * 15, place[1] + up.y * 15);
  await shot('phone-drag');
  await touch('touchMove', place[0] + up.x * 40, place[1] + up.y * 40);
  await touch('touchEnd');
  assert.equal(await list(), 'R');
  assert.equal(await b.evaluate('scrollY'), from, 'the page must not scroll along');
  await b.send('Emulation.setTouchEmulationEnabled', { enabled: false });
  await size(1200, 850);
  // Loopover slides the way it is dragged.
  await go('collection/loopover', $('.view.turnable'));
  for (let i = 0; i < 4; i++) {
    const g = await grab(.5, .5);
    assert.equal(g.list.length, 4);
    await pull(g.at, g.list[i]); await press('mouseReleased', g.at);
  }
  assert.equal(await list(), "3U 3U' 3R 3R'");
  done('turning by dragging: both views, looking around, calling off, playback, a finger, Loopover');

  // Marking pieces (the Marker): a switch on the picture; while on, a tap marks or unmarks a piece, its outline follows it; off hides, not drops.
  {
    await go('collection/333', $('.view.turnable'));
    await b.until(`${$('.view .view-tools #marker')}`, 60000);
    const marked = () => b.evaluate(`[document.querySelectorAll('.markers .mark-line').length, document.querySelectorAll('.markers polygon').length]`);
    const tap = async (x, y) => { const at = await spot(x, y); await press('mousePressed', at); await press('mouseReleased', at); await wait(300); };
    assert.equal(await b.evaluate(`document.querySelector('#clear-marks')`), null, 'no Clear marks');
    await tap(.265, .535);
    assert.deepEqual(await marked(), [0, 0], 'no marks with the Marker off');
    await click('#marker');
    await tap(.265, .535);
    assert.deepEqual(await marked(), [1, 0], 'a corner marked: an outline, no arrows');
    assert.equal(await steps(), 'No moves yet', 'a tap turns nothing');
    await tap(.265, .535);
    assert.deepEqual(await marked(), [0, 0], 'a second tap unmarks');
    await tap(.265, .535);
    const before = await b.evaluate(`document.querySelector('.markers .mark-line').getAttribute('d')`);
    await click('#marker'); await wait(300);
    assert.deepEqual(await marked(), [0, 0], 'off: hidden');
    await click('#scramble-sim'); await b.until(`!${$('.setup')}.hidden`, 60000); await still(); await wait(400);
    assert.deepEqual(await marked(), [0, 0], 'off: still hidden after a scramble');
    await click('#marker'); await wait(400);
    assert.ok((await marked())[0] >= 1, 'on again: the mark is back (in one view or both)');
    assert.notEqual(await b.evaluate(`document.querySelector('.markers .mark-line').getAttribute('d')`), before, 'moved with its piece');
    await click('#marker');
    // Every puzzle but Clock: a box block, a Crazy part and a Loopover tile, by a tap; not a box's inner side.
    for (const [id, x, y] of [['3x4x5', .265, .535], ['crazy-3x3', .265, .535], ['loopover', .5, .5]]) {
      await go(`collection/${id}`, `${$('#marker')}`);
      await wait(800);
      await click('#marker'); await tap(x, y);
      const lines = await b.evaluate(`document.querySelectorAll('.markers .mark-line').length`);
      assert.ok(lines >= 1, `a piece of ${id} marked`);
      await click('#marker');
    }
    await go('collection/clock', `${$('.simulator')}?.dataset.ready !== undefined`);
    await wait(500);
    assert.equal(await b.evaluate(`document.querySelector('#marker')`), null, 'no Marker on Clock');
  }
  done('marking pieces: a switch on the picture, a tap marks and unmarks, the mark follows its piece, off hides it, and where there is no Marker');

  await go('collection/square1', $('.view.turnable'));
  const turnLike = async (like) => { // turns it by the first block that has such an arrow, and gives the turn
    for (const y of [.3, .4, .5, .6, .7]) for (const x of [.15, .2, .25, .3, .35]) {
      const at = await spot(x, y);
      await press('mousePressed', at);
      const a = (await arrows()).find((o) => like.test(o.step));
      if (a) await pull(at, a);
      await press('mouseReleased', at);
      if (a) { await still(); return a.step; }
    }
    throw new Error(`no arrow like ${like}`);
  };
  const square = await settled(undefined, 8), made = [];
  for (const like of [/^\//, /^\(-?[1-9]/, /^\//, /^E/, /^\//, /^\(0/, /^\//]) { // a slice is possible after every turn
    made.push(await turnLike(like));
    assert.equal(await text('.simulator .message'), '', made.join(' '));
    if (made.length === 5) await shot('square1-middle');
  }
  assert.equal(await list(), made.join(' '));
  for (const _ of made) { await click('#prev'); await still(); }
  await returnsTo(square, 'stepping back must undo every turn');
  for (let i = 0; i < 5; i++) { // scrambles end where a slice is possible
    const before = await text('.setup');
    await click('#scramble-sim');
    await b.until(`!${$('#solve')}.disabled && ${$('.setup')}.textContent !== ${JSON.stringify(before)}`, 60000);
    await turnLike(/^\//);
    assert.equal(await steps(), 'Step 1 of 1', await text('.setup'));
  }
  // The left half flips too, shown as a backslash.
  await click('#reset'); await still();
  assert.equal(await turnLike(/^_LSLASH_/), '_LSLASH_');
  assert.equal(await text('.simulator .message'), '');
  assert.equal(await list(), '\\');
  done('Square-1: the middle turns, a slice after every drag, and the left half flips too');

  // Full screen: the browser's own, and filling the window where there is none.
  const isFull = $('.simulator.full'), sizeOf = (sel) => b.evaluate(`(() => { const r = ${$(sel)}.getBoundingClientRect(); return [r.width, r.height]; })()`);
  const angle = () => b.evaluate(`${$('.simulator .view')}.dataset.facing`); // where the views look from
  await go('collection/333', $('.view.turnable'));
  { const at = await spot(.01, .97); await press('mousePressed', at); await pull(at, { x: .8, y: -.6 }, 60); await press('mouseReleased', at); }
  await still();
  for (let last; last !== (last = await angle());) await wait(100); // the view swings on a little
  const small = await sizeOf('.view'), turnedTo = await angle();
  const KEPT = ['#play-back', '#prev', '#next', '#play', '#reset', '#scramble-sim', '#solve', '#bookmark', '.full-screen'], WAITING = ['#count', '#moves', '.setup', '#share', '#challenge', '.group-name'];
  /** In full screen: the views take nearly all of it, and only small undo, redo, Reset, Scramble, Solve and Exit are in sight. */
  const fullLooks = async (name, side = false) => {
    const [vw, vh] = await sizeOf('.view'), [w, h] = await b.evaluate('[innerWidth, innerHeight]');
    assert.ok(side ? vw >= w * .7 && vh >= h * .9 : vh >= h * .8 && vw >= w * .95, `${name}: the puzzle takes the screen, ${vw}x${vh} of ${w}x${h}`);
    assert.ok(await b.evaluate(`${JSON.stringify(KEPT)}.every((s) => { const r = document.querySelector(s).getBoundingClientRect(); return r.height > 0 && r.height <= 40 && r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth; })`), `${name}: small buttons in sight`);
    assert.ok(await b.evaluate(`${JSON.stringify(WAITING)}.every((s) => document.querySelector(s).offsetParent === null)`), `${name}: the rest waits`);
    assert.ok(await b.evaluate(`['#prev', '#next', '#reset'].every((s) => { const e = document.querySelector(s); return e.querySelector('.icon').getBoundingClientRect().width > 0 && e.querySelector('.label').offsetParent === null && e.getAttribute('aria-label') === e.title && e.title; })`), `${name}: icons, named`);
  };
  /** A drag in the empty space near the edge of a view turns the view, not the puzzle. */
  const marginTurns = async (x, y) => {
    const before = await angle(), made = await list();
    const at = await spot(x, y); await press('mousePressed', at); await pull(at, { x: 1, y: 0 }, 80); await press('mouseReleased', at); await still();
    assert.notDeepEqual(await angle(), before, 'the view turned');
    assert.equal(await list(), made, 'and the puzzle did not');
  };
  const dragBoth = async (stacked) => { // a drag in each view makes the turn on its arrow
    for (const [x, y] of stacked ? [[.5, .28], [.5, .78]] : [[.25, .6], [.75, .5]]) {
      const before = (await list()).split(' ').filter(Boolean), { at, list: found } = await grab(x, y), a = found[0];
      await pull(at, a); await press('mouseReleased', at); await still();
      assert.equal(await list(), [...before, a.step].join(' '));
    }
  };
  for (const native of [true, false]) {
    if (!native) await b.evaluate('Element.prototype.requestFullscreen = undefined');
    await mouse('.full-screen');
    await b.until(native ? `document.fullscreenElement === ${isFull}` : isFull, 5000);
    await b.until(`${$('.view')}.clientWidth > ${small[0]} && ${$('.view')}.clientHeight > ${small[1] * 1.5}`, 5000);
    assert.equal(await text('.full-screen'), 'Exit full screen');
    await settled(undefined, 8);
    await fullLooks(native ? 'wide' : 'window');
    await dragBoth(false);
    const made = await list(), at = await steps();
    await key('keyDown', 'ArrowLeft', 'ArrowLeft'); await key('keyUp', 'ArrowLeft', 'ArrowLeft'); await still();
    assert.notEqual(await steps(), at, 'the arrow keys still step');
    await key('keyDown', 'ArrowRight', 'ArrowRight'); await key('keyUp', 'ArrowRight', 'ArrowRight'); await still();
    await shot(native ? 'full-wide' : 'full-window');
    if (native) await mouse('.full-screen'); else { await key('keyDown', 'Escape', 'Escape'); await key('keyUp', 'Escape', 'Escape'); }
    await b.until(`!${isFull} && !document.fullscreenElement && !${$('[inert]')} && ${$('.view')}.clientHeight < ${small[1] + 1}`, 5000);
    assert.deepEqual(await sizeOf('.view'), small);
    assert.deepEqual([await list(), await steps(), await angle()], [made, at, turnedTo], 'the position and the angle stay');
    await dragBoth(false);
  }
  for (const [name, w, h, stacked] of [['phone', 390, 780, true], ['phone-side', 780, 390, false]]) {
    await size(w, h, true);
    await mouse('.full-screen');
    await b.until(`${isFull} && ${$('.view')}.classList.contains('stacked') === ${stacked}`, 5000);
    await settled(undefined, 8);
    await dragBoth(stacked);
    await fullLooks(name, !stacked);
    await shot('full-' + name);
    if (name === 'phone-side') await b.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'light' }] });
    if (name === 'phone-side') { await settled(undefined, 8); await shot('full-light'); await b.send('Emulation.setEmulatedMedia', { features: [] }); }
    if (stacked) { await mouse('.full-screen'); await b.until(`!${isFull} && !${$('.stacked')}`, 5000); await settled(undefined, 8); await dragBoth(false); }
  }
  await mouse('.full-screen'); await b.until(`!${isFull}`); // the phone on its side was still full
  await size(1200, 850);
  // The small buttons work in full screen, a drag beside the puzzle turns the view, and on leaving everything is back.
  await mouse('.full-screen'); await b.until(isFull); await settled(undefined, 8);
  await marginTurns(.02, .5); await marginTurns(.6, .04);
  assert.ok(await b.evaluate(`${$('.reset-view')}.offsetParent !== null && ${$('.reset-view .label')}.offsetParent === null`), 'Reset view, as an icon');
  await click('.reset-view'); await settled(undefined, 8);
  await click('#reset'); await still(); assert.equal(await list(), '');
  await dragBoth(false);
  await click('#prev'); await still(); assert.equal(await steps(), 'Step 1 of 2');
  await click('#next'); await still(); assert.equal(await steps(), 'Step 2 of 2');
  await click('#reset'); await still(); assert.equal(await list(), '');
  const setupBefore = await text('.setup');
  await click('#scramble-sim'); await b.until(`${$('.setup')}.textContent !== ${JSON.stringify(setupBefore)} && !${$('#solve')}.disabled`, 30000);
  // A message, as a solved challenge gives, shows in the row.
  assert.ok(await b.evaluate(`(() => { const m = ${$('.message')}; m.textContent = 'Solved! 2 turns: 1/3.'; const r = m.getBoundingClientRect(), ok = m.offsetParent !== null && r.height > 0 && r.bottom <= innerHeight && r.right <= innerWidth; m.textContent = ''; return ok; })()`), 'the message is in sight');
  await fullLooks('after Scramble');
  assert.ok(await b.evaluate(`${$('#scramble-sim .label')}.offsetParent !== null`), 'Scramble keeps its word on a wide screen');
  await shot('full-solved');
  await mouse('.full-screen'); await b.until(`!${isFull}`);
  assert.ok(await b.evaluate(`${JSON.stringify(WAITING)}.every((s) => document.querySelector(s).offsetParent !== null) && ${$('#prev .label')}.offsetParent !== null && ${$('#prev .icon')}.getBoundingClientRect().width === 0`), 'all back, with words');
  await go('collection/clock', `!!${$('.turns')}`);
  await mouse('.full-screen'); await b.until(isFull);
  assert.ok(await b.evaluate(`${$('.turns')}.offsetParent !== null`), 'Clock keeps its turn buttons');
  await settled(undefined, 8); await shot('full-clock');
  await go('collection/loopover', $('.view.turnable')); // leaving the page ends it
  assert.equal(await b.evaluate(`!!${isFull} || !!${$('[inert]')}`), false);
  await mouse('.full-screen'); await b.until(isFull);
  { const { at, list: found } = await grab(.5, .5); await pull(at, found[0]); await press('mouseReleased', at); await still(); assert.equal(await list(), found[0].step); }
  await shot('full-loopover');
  await go('collection/3x4x5', `${$('.view.turnable')} && ${$('#break-shape')}`);
  await mouse('.full-screen'); await b.until(isFull);
  assert.equal(await b.evaluate(`${$('#break-shape')}.offsetParent === null`), true, 'the choice of another puzzle is hidden');
  await go('');
  await b.send('Page.reload'); // brings the browser's full screen back
  await b.until(on(''));
  done('full screen: wide, on a phone, flat, with and without the browser, and back');

  // The thin layers of the 3x3x9 Cube are free until a side makes a quarter turn.
  await go('collection/cubic-3x3x9', $('.view.turnable'));
  const slabs = await settled(undefined, 8), thin = /^\d?[udlrfb]/, front = async () => {
    const { at, list } = await grab(.2, .6);
    await press('mouseReleased', at);
    return list.map((a) => a.step);
  };
  assert.ok((await front()).some((m) => thin.test(m)), 'a thin layer is free');
  await turnLike(thin);
  await turnLike(/^R/);
  const locked = await front();
  assert.ok(locked.some((m) => /^[UDE]/.test(m)) && !locked.some((m) => thin.test(m)), `only whole thirds, not ${locked}`);
  await shot('cubic-locked');
  for (let i = 0; i < 2; i++) { await click('#prev'); await still(); }
  await returnsTo(slabs, 'two steps back must give the cube again');
  done('the 3x3x9 Cube: thin layers turn until a side is turned');

  // A middle turn of the Void Cube leaves a position that a 3x3 solver cannot solve. On the Arrow Cube it twists centres, which the solution must undo too.
  for (const id of ['void-cube', 'mirror-cube', 'arrow-cube']) {
    await go(`collection/${id}`, $('.view.turnable'));
    for (const like of [/^[MES]/, /^[URFDLB]/, /^[MES]/, /^[MES]/]) {
      await turnLike(like);
      const before = (await list()).split(' ').length;
      await click('#solve');
      await b.until($('#solution-kind'), 30000);
      await b.evaluate(`[...document.querySelectorAll('#moves button')].at(-1).click()`);
      assert.ok((await list()).split(' ').length > before);
      assert.equal(await b.evaluate(solvedNow), true, await list());
    }
  }
  done('the Void Cube, the Mirror Cube and the Arrow Cube are solved by the computer, after turns of their middle layers too');

  const saved = (await solves()).length;
  await go('');
  await key('keyDown'); await key('keyUp');
  assert.equal(await b.evaluate(`document.body.classList.contains('solving')`), false);
  assert.equal((await solves()).length, saved);
  assert.match(await b.evaluate(line('333')), /^Best \d+\.\d\d/);
  assert.equal(await b.evaluate(line('222')), '');
  // Times of pages that no longer exist stay stored, and do no harm.
  await b.evaluate(`{ const d = JSON.parse(localStorage.getItem('cubecoach:solves')); d.solves.push({ id: 'old', puzzle: 'c:gone', ms: 5000, at: 1, penalty: 'none' }); localStorage.setItem('cubecoach:solves', JSON.stringify(d)); }`);
  await go('timer/222', scrambleReady);
  await spaceSolve(100);
  assert.equal((await solves()).length, saved + 2);
  assert.ok((await solves()).some((x) => x.id === 'old'));
  // Unreadable times are set aside, and can be discarded.
  const good = await b.evaluate(`localStorage.getItem('cubecoach:solves')`);
  await b.evaluate(`localStorage.setItem('cubecoach:solves', '{broken')`);
  await go('timer/333', $('.warning'));
  await click('.warning button:nth-of-type(2)');
  assert.equal(await b.evaluate(`!!${$('.warning')} || Object.keys(localStorage).some((k) => k.includes('unreadable'))`), false);
  await b.evaluate(`localStorage.setItem('cubecoach:solves', ${JSON.stringify(good)})`);
  for (const old of ['notes', 'collection']) await go(old, $('main.home'));
  await go('nowhere', `!${$('h1')}`);
  for (const gone of ['collection/nowhere', 'collection/triquad', 'collection/melindas-2x2x2x2', 'times/c:gone', 'group/nowhere', 'notes/any']) await go(gone, `!${$('h1')}`);
  done('best times, old and unreadable times, old addresses and unknown pages');

  await go('');
  for (const width of [1200, 800, 390]) { await size(width, 850, width < 500); await noSideScroll('main page at ' + width); await shot(`home-${width}`); }
  assert.equal(await b.evaluate(`/note/i.test(document.body.innerText)`), false);
  for (const dark of [false, true]) {
    await b.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: dark ? 'dark' : 'light' }] });
    for (const [name, width] of [['phone', 390], ['wide', 1200]]) {
      await size(width, 850, width < 500);
      await go('');
      await shot(`home-${name}${dark ? '-dark' : ''}`);
      await go('group/boxes');
      await b.until(`[...document.querySelectorAll('[data-group=boxes] img')].slice(0, 6).every((i) => i.complete && i.naturalWidth > 0)`);
      await noSideScroll(`boxes ${name}`);
      await shot(`boxes-${name}${dark ? '-dark' : ''}`);
      await go('collection/megaminx', player);
      await noSideScroll(`megaminx ${name}`);
      await settled();
      await shot(`megaminx-${name}${dark ? '-dark' : ''}`);
      await b.evaluate(`${$('.nearby')}.scrollIntoView({ block: 'end' })`);
      await b.until(`[...document.querySelectorAll('.strip img')].some((i) => i.complete && i.naturalWidth > 0)`);
      await shot(`nearby-${name}${dark ? '-dark' : ''}`);
      await go('collection/clock', $('.turns'));
      await b.evaluate(`${$('.turns')}.scrollIntoView({ block: 'center' })`);
      await noSideScroll(`clock ${name}`);
      await shot(`clock-${name}${dark ? '-dark' : ''}`);
      await go('timer/megaminx', scrambleReady);
      await noSideScroll(`timer ${name}`);
      await shot(`timer-${name}${dark ? '-dark' : ''}`);
    }
  }
  await b.send('Emulation.setEmulatedMedia', { features: [] });
  done('light and dark, at three widths');

  // A phone: the groups in a column at the side, and names that keep to their own place.
  const aside = () => b.evaluate(`(() => { const r = ${$('.groups')}.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom].map(Math.round); })()`);
  const shown = (sel) => b.evaluate(`(${$(sel)}?.getClientRects().length ?? 0) > 0`);
  const names = await b.evaluate(`[...document.querySelectorAll('.groups a')].map((a) => a.textContent)`);
  await go('');
  for (const theme of ['light', 'dark']) for (const width of [320, 360, 390]) {
    await b.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: theme }] });
    await size(width, 780, true);
    await noSideScroll(`main page, ${width} wide`);
    assert.deepEqual(await b.evaluate(`(() => {
      const range = document.createRange(), side = ${$('.groups')}.getBoundingClientRect().right, bad = [];
      for (const b of document.querySelectorAll('.types b')) {
        const own = b.closest('li').getBoundingClientRect();
        if (own.left < side) bad.push(b.textContent + ' is under the column');
        // Each word by itself: on one line, and inside the place of its puzzle.
        for (const m of b.textContent.matchAll(/\\S+/g)) {
          range.setStart(b.firstChild, m.index); range.setEnd(b.firstChild, m.index + m[0].length);
          const at = [...range.getClientRects()];
          if (at.length !== 1 || at[0].left < own.left || at[0].right > own.right) bad.push(m[0] + ' does not fit');
        }
      }
      return bad;
    })()`), [], `${width} wide`);
    assert.equal(await b.evaluate(`getComputedStyle(${$('.types')}).gridTemplateColumns.split(' ').length`), width < 340 ? 2 : 3);
    assert.equal(await shown('.menu'), false);
    const place = await aside();
    for (const [i, name] of names.entries()) {
      await mouse(`.groups a:nth-child(${i + 1})`);
      await b.until(`${tab} === ${JSON.stringify(name)} && (() => { const gap = document.querySelectorAll('[data-group]')[${i}].getBoundingClientRect().top - ${$('header')}.getBoundingClientRect().bottom; return gap >= 0 && gap < 40; })()`, 5000);
      if (name === 'Icosahedra') await shot(`side-${width}-${theme}`);
    }
    await b.evaluate('scrollTo(0, 0)'); await b.until(`${tab} === 'Standard cubes'`, 5000);
    await b.evaluate(`scrollTo(0, document.querySelector('[data-group=pyramids]').offsetTop)`); await b.until(`${tab} === 'Pyramids'`, 5000);
    assert.deepEqual(await aside(), place, 'the column stays');
  }
  await size(390, 400, true); // too low for all of them: the marked one comes into sight
  await mouse('.groups a:nth-child(9)');
  await b.until(`(() => { const r = ${$('.groups [aria-current]')}.getBoundingClientRect(); return ${tab} === 'Others' && r.top >= 50 && r.bottom <= innerHeight + 1; })()`, 5000);
  await size(390, 780, true);
  await go('collection/333', player);
  assert.deepEqual([await shown('.groups'), await shown('.menu')], [false, true], 'closed at first');
  await mouse('.menu');
  assert.equal(await shown('.groups'), true);
  await shot('side-menu');
  await key('keyDown', 'Escape', 'Escape'); await key('keyUp', 'Escape', 'Escape');
  assert.equal(await shown('.groups'), false, 'Escape closes it');
  await mouse('.menu');
  for (const type of ['mousePressed', 'mouseReleased']) await press(type, [300, 500]);
  assert.deepEqual([await shown('.groups'), await shown('.shade')], [false, false], 'a tap beside it closes it');
  assert.equal(await text('#moves'), '', 'and does nothing else');
  await mouse('.menu');
  await mouse('.groups a:nth-child(5)');
  await b.until(`(${on('group/pyramids')}) && ${tab} === 'Pyramids'`, 5000);
  await go('timer/333', scrambleReady);
  await mouse('.menu');
  await key('keyDown'); await key('keyUp');
  assert.equal(await b.evaluate(`${$('#pad')}.dataset.phase`), 'idle', 'space must not start a timer behind the menu');
  for (const width of [800, 1200]) { // the row of old
    await size(width, 850);
    await b.until(`!${$('.groups.open')} && !(${$('.menu')}.getClientRects().length)`, 5000);
    const [left, top, right, bottom] = await aside();
    assert.ok(right - left > 400 && bottom - top < 80, 'a row');
  }
  // A cube page on a phone: two rows of buttons, also in a challenge with three bookmarks; icons named; the step as 9/9; no hint.
  // Full screen there: the bookmarks on a row of their own, every button on the screen.
  for (const width of [390, 375]) {
    await size(width, 844, true);
    await go('');
    await b.evaluate(`location.hash = '#/collection/void-cube?s=R%20U%20F&n=3'`);
    await b.until(`(${on('collection/void-cube')}) && ${$('.view.turnable')} && !${$('#solve')}.disabled && !${$('.setup')}.hidden`, 60000);
    await click('#solve'); // which plays the solution: then back to its start
    await b.until(`${$('#solution-kind')} && ${$('#count')}.textContent === 'Step 3 of 3' && ${$('#solve')}.disabled`, 60000); await still();
    for (let i = 0; i < 3; i++) { await click('#prev'); await still(); }
    for (let i = 0; i < 3; i++) { await click('#bookmark'); await click('#next'); await still(); }
    assert.equal(await b.evaluate(`document.querySelectorAll('.mark:not([hidden])').length`), 3);
    const bars = await b.evaluate(`[...document.querySelectorAll('.simulator .bar')].map((bar) => { const tallest = Math.max(...[...bar.children].map((e) => e.getBoundingClientRect().height)); return bar.getBoundingClientRect().height <= tallest + 2; })`);
    assert.deepEqual(bars, [true, true], `${width}: each row of buttons in one line`);
    await noSideScroll(`a cube page at ${width}`);
    // Three rows of steps at most, then the list scrolls.
    await b.evaluate(`(() => { for (let i = 0; i < 30; i++) ${$('#moves')}.append(${$('#moves li')}.cloneNode(true)); })()`);
    assert.ok(await b.evaluate(`(() => { const l = ${$('#moves')}; return l.clientHeight <= 6.6 * 16 && l.scrollHeight > l.clientHeight; })()`), `${width}: three rows of steps, then a scroll`);
    await b.evaluate(`[...document.querySelectorAll('#moves li')].slice(-30).forEach((x) => x.remove())`);
    assert.ok(await b.evaluate(`['#prev', '#next', '#reset', '#share', '#bookmark'].every((s) => { const e = document.querySelector(s); return e.querySelector('.icon').getBoundingClientRect().width > 0 && e.querySelector('.label').offsetParent === null && e.getAttribute('aria-label') && e.title; })`), 'icons, named');
    assert.deepEqual(await b.evaluate(`[${$('#count')}.textContent, ${$('.count-short')}.textContent, ${$('#count')}.offsetParent === null, ${$('.count-short')}.offsetParent !== null]`), ['Step 3 of 3', '3/3', true, true]);
    assert.equal(await b.evaluate(`!!${$('.drag-hint')}`), false, 'no hint');
    assert.deepEqual(await b.evaluate(`[...document.querySelectorAll('.simulator .group')].map((g) => [g.getAttribute('role'), g.getAttribute('aria-label'), g.querySelector('.group-name').offsetParent !== null])`),
      [['group', 'Puzzle', true], ['group', 'Steps', true], ['group', 'Bookmarks', true]], 'labelled groups');
    {
      if (width === 390) await shot('phone-buttons');
      await mouse('.full-screen'); await b.until($('.simulator.full'));
      // One line of play, undo, redo, play, then Solve, Scramble and Reset as icons; Bookmark and 1 2 3 on a line below.
      const row = await b.evaluate(`(() => { const items = [...document.querySelectorAll('.simulator.full button')].filter((e) => e.offsetParent && !e.closest('.view') && !e.closest('.marks') && !e.classList.contains('full-screen')); const mids = items.map((e) => { const r = e.getBoundingClientRect(); return r.top + r.height / 2; }); return [Math.max(...mids) - Math.min(...mids) < 6, items.length]; })()`);
      assert.deepEqual(row, [true, 7], `${width}: full screen's buttons in one line`);
      // Play, undo and redo at the left edge, Solve, Scramble and Reset at the right (no slip from one to the other); the bookmarks below.
      assert.ok(await b.evaluate(`(() => { const r = (s) => document.querySelector(s).getBoundingClientRect(), [pb, p, n, pl, so, sc, re, m] = ['#play-back', '#prev', '#next', '#play', '#solve', '#scramble-sim', '#reset', '.marks'].map(r);
        return pb.left < 20 && pb.right <= p.left && p.right <= n.left && n.right <= pl.left && pl.right + 20 <= so.left && so.right <= sc.left && sc.right <= re.left && re.right > innerWidth - 20 && m.top >= re.bottom; })()`), `${width}: undo and redo far from Reset and Scramble`);
      assert.deepEqual(await b.evaluate(`['#scramble-sim', '#solve'].map((s) => [${$('#scramble-sim')} && document.querySelector(s + ' .icon').getBoundingClientRect().width > 0, document.querySelector(s + ' .label').offsetParent, document.querySelector(s).getAttribute('aria-label')])`),
        [[true, null, 'Rescramble'], [true, null, 'Solve']], 'Scramble and Solve as named icons');
      assert.ok(await b.evaluate(`[...document.querySelectorAll('.simulator.full button')].filter((e) => e.offsetParent).every((e) => { const r = e.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight; })`), 'every button of full screen on the screen');
      assert.equal(await b.evaluate(`[...document.querySelectorAll('[data-bookmark]')].filter((e) => e.offsetParent).length`), 3);
      if (width === 390) await shot('phone-full-bookmarks');
      await dragMark(2, 0, -90);
      assert.equal(await b.evaluate(`[...document.querySelectorAll('.mark:not([hidden]) [data-bookmark]')].map((x) => x.dataset.bookmark).join(' ')`), '1 3', 'a bookmark removed in full screen');
      assert.ok(await b.evaluate(`(() => { const r = ${$('.undo-remove')}.getBoundingClientRect(); return r.width > 0 && r.right <= innerWidth && r.bottom <= innerHeight; })()`), 'Undo on the screen in full screen');
      await click('.undo-remove');
      assert.equal(await b.evaluate(`[...document.querySelectorAll('.mark:not([hidden]) [data-bookmark]')].map((x) => x.dataset.bookmark).join(' ')`), '1 2 3', 'and back');
      await dragMark(2, 0, -90);
      await mouse('.full-screen'); await b.until(`!${$('.simulator.full')}`);
    }
  }
  await click('#play-back'); assert.deepEqual(await b.evaluate(`[${$('#play-back')}.getAttribute('aria-label'), ${$('#play-back path')}.getAttribute('d')]`), ['Pause', 'M5.5 3v10M10.5 3v10'], 'playing backward: Pause, icon and name');
  await click('#play-back'); assert.equal(await b.evaluate(`${$('#play-back')}.getAttribute('aria-label')`), 'Play backward');
  // A phone on its side: undo and redo at the top of the column, Solve, Scramble and Reset at the bottom.
  await size(844, 390, true);
  await mouse('.full-screen'); await b.until($('.simulator.full'));
  assert.ok(await b.evaluate(`(() => { const r = (s) => document.querySelector(s).getBoundingClientRect(), [pb, p, n, pl, so, sc, re] = ['#play-back', '#prev', '#next', '#play', '#solve', '#scramble-sim', '#reset'].map(r);
    return p.top < 20 && Math.abs(n.top - p.top) < 2 && n.left >= p.right && pb.top >= p.bottom && Math.abs(pl.top - pb.top) < 2 && pl.left >= pb.right && pb.bottom + 60 < so.top && so.bottom <= sc.top && sc.bottom <= re.top && re.bottom <= innerHeight && re.bottom > innerHeight - 20; })()`), 'on its side: undo and redo far from Reset and Scramble');
  await shot('phone-side-full');
  await mouse('.full-screen'); await b.until(`!${$('.simulator.full')}`);
  await size(1200, 850);
  await b.send('Emulation.setEmulatedMedia', { features: [] });
  done('a phone: the column of groups, names in their place, and the menu on a cube page; two rows of buttons, and full screen with bookmarks');

  // The view from behind: small in the top left corner at first, the front as large as the view; off; beside the front; kept on the device.
  {
    const setBack = (v) => b.evaluate(`{ const s = JSON.parse(localStorage.getItem('cubecoach:settings') ?? '{}'); if (${JSON.stringify(v)} === null) delete s.backView; else s.backView = ${JSON.stringify(v)}; localStorage.setItem('cubecoach:settings', JSON.stringify(s)); }`);
    const boxes = () => b.evaluate(`${player}.experimentalCurrentVantages().then((vs) => { const o = ${$('.simulator .view')}.getBoundingClientRect(); return [o, ...[...vs].map((v) => v.getBoundingClientRect())].map((r) => [r.left - o.left, r.top - o.top, r.width, r.height].map(Math.round)); })`);
    const pressed = (where = '.simulator') => b.evaluate(`${$(where + ' .back-switch [aria-pressed=true]')}?.dataset.back`);
    const ready = `${$('.view.turnable')} && ${$('.simulator .back-switch')}`;
    await setBack(null);
    await go('collection/333', ready);
    assert.equal(await pressed(), 'thumb', 'a thumbnail at first');
    let [[, , vw, vh], front, back] = await boxes();
    assert.ok(front[2] >= vw - 4 && front[3] >= vh - 4, `the front fills the view: ${front} in ${vw}x${vh}`);
    assert.ok(back[0] < 20 && back[1] < 20 && back[2] < vw * .35 && Math.abs(back[2] - back[3]) <= 1, `the back is small, top left: ${back}`);
    assert.equal(await b.evaluate(`[...document.querySelectorAll('.side-name')].every((n) => n.getBoundingClientRect().width > 0)`), true, 'both named');
    await settled(undefined, 8); await shot('back-thumb');
    // The thumbnail can be turned by dragging too.
    let held;
    for (const fy of [.4, .5, .6, .3, .7]) for (const fx of [.4, .5, .6, .3, .7]) {
      if (held) break;
      const at = await spot((back[0] + back[2] * fx) / vw, (back[1] + back[3] * fy) / vh);
      await press('mousePressed', at);
      const list = await arrows();
      if (list.length) held = { at, list }; else await press('mouseReleased', at);
    }
    assert.ok(held, 'a block in the thumbnail to take hold of');
    await pull(held.at, held.list[0]); await press('mouseReleased', held.at); await still();
    assert.equal(await text('#count'), 'Step 1 of 1', 'a turn made in the thumbnail');
    await mouse('.full-screen'); await b.until($('.simulator.full'));
    assert.deepEqual(await b.evaluate(`[${$('#solve .label')}.offsetParent !== null, ${$('#solve .icon')}.getBoundingClientRect().width, ${$('#solve')}.getAttribute('aria-label')]`), [true, 0, 'Solve'], 'Solve in full screen, as a word');
    [[, , vw, vh], front, back] = await boxes();
    assert.ok(front[2] >= vw - 4 && back[2] < vw * .35, 'a thumbnail in full screen too');
    await settled(undefined, 8); await shot('back-thumb-full');
    await click('[data-back="off"]');
    [[, , vw], front, back] = await boxes();
    assert.ok(front[2] >= vw - 4 && back[2] === 0, `off: only the front, ${front} ${back}`);
    assert.equal(await b.evaluate(`${$('.side-name.back')}.getBoundingClientRect().width`), 0, 'no Back name');
    await mouse('.full-screen'); await b.until(`!${$('.simulator.full')}`);
    await click('[data-back="side"]');
    [[, , vw], front, back] = await boxes();
    assert.ok(Math.abs(front[2] - vw / 2) < 4 && Math.abs(back[2] - vw / 2) < 4 && back[0] >= vw / 2 - 4, `side by side: ${front} ${back}`);
    await click('[data-back="thumb"]');
    await b.send('Page.reload');
    await b.until(ready, 60000);
    assert.equal(await pressed(), 'thumb', 'kept');
    assert.equal(await b.evaluate(`JSON.parse(localStorage.getItem('cubecoach:settings')).backView`), 'thumb');
    await size(390, 844, true); await settled(undefined, 8); await shot('back-thumb-phone');
    await mouse('.full-screen'); await b.until($('.simulator.full')); await settled(undefined, 8); await shot('back-thumb-phone-full');
    await mouse('.full-screen'); await b.until(`!${$('.simulator.full')}`);
    await size(1200, 850);
    // The timer's scrambled puzzle follows the same choice, and has the switch too.
    const shownBefore = await b.evaluate(`JSON.parse(localStorage.getItem('cubecoach:settings')).showScrambled`);
    await b.evaluate(`localStorage.setItem('cubecoach:settings', JSON.stringify({ ...JSON.parse(localStorage.getItem('cubecoach:settings')), showScrambled: true, backView: 'off' }))`);
    await go('timer/333', `${$('.scrambled-view .back-switch')}`);
    assert.equal(await pressed('.scrambled-view'), 'off');
    await click('.scrambled-view [data-back="thumb"]');
    assert.equal(await b.evaluate(`JSON.parse(localStorage.getItem('cubecoach:settings')).backView`), 'thumb');
    await b.evaluate(`localStorage.setItem('cubecoach:settings', JSON.stringify({ ...JSON.parse(localStorage.getItem('cubecoach:settings')), showScrambled: ${JSON.stringify(shownBefore ?? false)}, backView: 'side' }))`);
  }
  done('the back view: a thumbnail at first, off, side by side, kept; also on the timer; Solve in full screen');

  assert.deepEqual(b.problems, []);
  done('no console errors');

  // If the library no longer gives its cameras, buttons take the place of dragging.
  await b.evaluate(`customElements.get('twisty-player').prototype.experimentalCurrentVantages = async () => { throw new Error('gone'); }`);
  await go('collection/222', `${player} && ${$('.turns')}`);
  assert.equal(await b.evaluate(`!!${$('.drag-hint')}`), false);
  await click('.turns button');
  assert.equal(await steps(), 'Step 1 of 1');
  assert.equal(b.problems.length, 1);
  // These turn Square-1 by 30 degrees, so a corner can get in the way of the slice.
  await go('collection/square1', `${player} && ${$('.turns')}`);
  await click('.turns [data-turn="(0, 1)"]');
  await click('.turns [data-turn="/"]');
  assert.match(await text('.simulator .message'), /^Blocked/);
  assert.equal(await steps(), 'Step 1 of 1');
  done('buttons when dragging cannot start, and a blocked Square-1 slice');
  ok = true;
} catch (e) {
  console.error('FAILED', e);
  console.error(b.problems);
  await shot('failure').catch(() => {});
} finally {
  await b.close(); site.close();
}
process.exit(ok ? 0 : 1);
