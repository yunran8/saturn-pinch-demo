/**
 * 打开某一层，打印知识标注的位置/文字，并可选截图。
 * 用法：node tools/verify-marks.mjs <planet> <level> [out.png]
 *   planet: mercury venus earth mars jupiter saturn uranus neptune
 *   level : 1 近景 / 2 云顶 / 3 云下（或地表）/ 4 深处
 * 前提：本地已启动服务（node serve.mjs 8123）。
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const CHROME =
  process.env.CHROME_PATH ||
  'C:\\Users\\Lenovo\\AppData\\Local\\Google\\Chrome\\Application\\chrome.exe';
const BASE = process.env.DEMO_BASE || 'http://127.0.0.1:8123';

const planet = process.argv[2] || 'jupiter';
const level = process.argv[3] || '2';
const shot = process.argv[4] || '';
const PORT = 9600 + Math.floor(Math.random() * 200);
const profile = path.join(os.tmpdir(), `dsh-marks-${planet}-${Date.now()}`);

const child = spawn(
  CHROME,
  [
    '--headless=new',
    '--disable-gpu',
    '--enable-unsafe-swiftshader',
    '--no-sandbox',
    '--no-first-run',
    '--no-default-browser-check',
    `--remote-debugging-port=${PORT}`,
    `--user-data-dir=${profile}`,
    '--window-size=1706,981',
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
    return r.result?.exceptionDetails ? 'ERR:' + r.result.exceptionDetails.text : r.result?.result?.value;
  };

  await send('Page.enable');
  await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', {
    width: 1706,
    height: 981,
    deviceScaleFactor: 1.5,
    mobile: false,
  });
  await send('Page.navigate', { url: `${BASE}/?auto=mouse&planet=${planet}&level=${level}` });
  await sleep(7000);

  console.log('视图:', await ev(`document.getElementById('viewName').textContent`));
  console.log(
    '标注:',
    await ev(`JSON.stringify([...document.querySelectorAll('#marks .mark')].map((el) => ({
      a: el.dataset.anchor,
      hidden: el.classList.contains('hide'),
      pos: el.style.transform,
      text: (el.querySelector('.m-k')?.textContent || '') + ' = ' + (el.querySelector('.m-v')?.textContent || '')
    })))`)
  );

  if (shot) {
    const s = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(shot, Buffer.from(s.result.data, 'base64'));
    console.log('saved', shot);
  }
  ws.close();
} finally {
  child.kill();
}
