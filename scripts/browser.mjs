// Test helpers: serve dist/ under /cubecoach/ as the hub does, and drive headless Chrome over its debug protocol.
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { extname, join, normalize } from 'node:path';
import WebSocket from 'ws';

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm',
  '.svg': 'image/svg+xml', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png' };

export async function serve(root) {
  const server = createServer(async (req, res) => {
    const path = new URL(req.url, 'http://x').pathname;
    if (!path.startsWith('/cubecoach/')) { res.writeHead(404).end(); return; }
    const file = normalize(decodeURIComponent(path.slice('/cubecoach'.length)));
    try {
      const body = await readFile(join(root, file === '/' ? 'index.html' : file));
      res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'text/html' }).end(body);
    } catch { res.writeHead(404).end(); }
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  return { url: `http://127.0.0.1:${server.address().port}/cubecoach/`, close: () => server.close() };
}

export async function openBrowser() {
  const profile = mkdtempSync(join(tmpdir(), 'cubecoach-chrome-'));
  const chrome = spawn(process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', 'about:blank']);
  const wsUrl = await new Promise((ok, fail) => {
    let log = '';
    chrome.stderr.on('data', (d) => { log += d; const m = /ws:\/\/\S+/.exec(log); if (m) ok(m[0]); });
    chrome.on('error', fail);
    chrome.on('exit', () => fail(new Error('Chrome did not start: ' + log)));
  });
  const ws = new WebSocket(wsUrl);
  await new Promise((ok, fail) => { ws.on('open', ok); ws.on('error', fail); });
  let id = 0;
  const waiting = new Map();
  const problems = [];
  ws.on('message', (raw) => {
    const m = JSON.parse(raw);
    if (m.id) {
      const w = waiting.get(m.id); waiting.delete(m.id);
      if (m.error) w.fail(new Error(m.error.message)); else w.ok(m.result);
    } else if (m.method === 'Runtime.exceptionThrown') {
      problems.push('exception: ' + (m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text));
    } else if (m.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(m.params.type)) {
      problems.push('console: ' + m.params.args.map((a) => a.value ?? a.description).join(' '));
    } else if (m.method === 'Log.entryAdded' && ['error', 'warning'].includes(m.params.entry.level)) {
      problems.push('log: ' + m.params.entry.text + ' ' + (m.params.entry.url ?? ''));
    }
  });
  const raw = (method, params = {}, sessionId) => new Promise((ok, fail) => {
    waiting.set(++id, { ok, fail });
    ws.send(JSON.stringify({ id, method, params, sessionId }));
  });
  const { targetId } = await raw('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await raw('Target.attachToTarget', { targetId, flatten: true });
  const send = (method, params) => raw(method, params, sessionId);
  for (const d of ['Page', 'Runtime', 'Log']) await send(`${d}.enable`);
  const evaluate = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
    return r.result.value;
  };
  const until = async (expression, ms = 30000) => {
    const end = Date.now() + ms;
    for (;;) {
      // An element counts as true: a large one cannot be sent back.
      const v = await evaluate(`Promise.resolve(${expression}).then((v) => (v instanceof Node ? true : v))`).catch(() => false); // the page may be navigating
      if (v) return v;
      if (Date.now() > end) throw new Error(`Timed out waiting for: ${expression}`);
      await new Promise((r) => setTimeout(r, 50));
    }
  };
  const close = async () => {
    const gone = new Promise((r) => { chrome.removeAllListeners('exit'); chrome.once('exit', r); });
    ws.close(); chrome.kill(); await gone;
    rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  };
  return { send, evaluate, until, problems, close };
}
