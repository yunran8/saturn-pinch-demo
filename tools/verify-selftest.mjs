/**
 * 无头跑一遍 selftest.html，把 PASS / FAIL 打印出来。
 * 用法：node tools/verify-selftest.mjs
 * 前提：本地已启动服务（node serve.mjs 8123）。
 */
import { spawn } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';

const CHROME =
  process.env.CHROME_PATH ||
  'C:\\Users\\Lenovo\\AppData\\Local\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 9500 + Math.floor(Math.random() * 200);
const BASE = process.env.DEMO_BASE || 'http://127.0.0.1:8123';
const profile = path.join(os.tmpdir(), `dsh-selftest-${Date.now()}`);

const child = spawn(
  CHROME,
  [
    '--headless=new',
    '--disable-gpu',
    '--no-sandbox',
    '--no-first-run',
    '--no-default-browser-check',
    `--remote-debugging-port=${PORT}`,
    `--user-data-dir=${profile}`,
    'about:blank',
  ],
  { stdio: 'ignore' }
);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function devtools(p) {
  for (let i = 0; i < 80; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${PORT}${p}`);
      if (r.ok) return await r.json();
    } catch {
      /* 还没起来 */
    }
    await sleep(250);
  }
  throw new Error('devtools 没起来');
}

try {
  const targets = await devtools('/json');
  const page = targets.find((x) => x.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => {
    ws.onopen = res;
    ws.onerror = rej;
  });

  let id = 0;
  const pend = new Map();
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id && pend.has(m.id)) {
      pend.get(m.id)(m);
      pend.delete(m.id);
    }
  };
  const send = (method, params = {}) => {
    const i = ++id;
    ws.send(JSON.stringify({ id: i, method, params }));
    return new Promise((r) => pend.set(i, r));
  };
  const ev = async (expr) => {
    const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    return r.result?.result?.value;
  };

  await send('Page.enable');
  await send('Runtime.enable');
  await send('Page.navigate', { url: `${BASE}/selftest.html` });
  await sleep(4500);

  const out = String(await ev(`document.getElementById('out').textContent`));
  const lines = out.split('\n').filter((l) => l.trim());
  const fails = lines.filter((l) => l.includes('FAIL') || l.startsWith('PAGE ERROR'));
  console.log(`共 ${lines.length} 行，PASS ${lines.filter((l) => l.includes('PASS')).length}，FAIL ${fails.length}`);
  fails.forEach((l) => console.log('  ' + l));
  ws.close();
  process.exitCode = fails.length ? 1 : 0;
} finally {
  child.kill();
}
