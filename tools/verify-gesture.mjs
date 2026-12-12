/**
 * 验收「退出手势只认五指聚拢」：
 *   · 知识点浮层打开时：捏合/张开都不关，五指聚拢才关；
 *   · 卫星资料卡打开时：捏合/张开都不关，五指聚拢才关。
 * 用法：node tools/verify-gesture.mjs
 * 前提：本地服务在 8123；无头 Chrome 可用（沙箱里起不来时见 README 说明）。
 */
import { spawn } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';

const CHROME =
  process.env.CHROME_PATH ||
  'C:\\Users\\Lenovo\\AppData\\Local\\Google\\Chrome\\Application\\chrome.exe';
const BASE = process.env.DEMO_BASE || 'http://127.0.0.1:8123';
const PORT = 9700 + Math.floor(Math.random() * 200);
const profile = path.join(os.tmpdir(), `dsh-gesture-${Date.now()}`);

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
    '--window-size=1280,800',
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
      pend.get(m.id)(m.result);
      pend.delete(m.id);
    }
  };
  const send = (method, params = {}) => {
    const i = ++id;
    ws.send(JSON.stringify({ id: i, method, params }));
    return new Promise((r) => pend.set(i, r));
  };

  await send('Page.enable');
  await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', {
    width: 1280,
    height: 800,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await send('Page.navigate', { url: `${BASE}/?auto=mouse` });
  await sleep(7000);

  const r = await send('Runtime.evaluate', {
    expression: `(() => {
      const out = {};
      __demo.openModal('size');
      out.modalOpens = __demo.getActiveModal() === 'size';
      __demo.gestureAction('pinch');
      out.modalKeepsOnPinch = __demo.getActiveModal() === 'size';
      __demo.gestureAction('open');
      out.modalKeepsOnOpen = __demo.getActiveModal() === 'size';
      __demo.gestureAction('fist');
      out.modalClosesOnFist = __demo.getActiveModal() === null;

      __demo.openDossier({
        en: 'PHOBOS', name: '火卫一', one: '测试用',
        facts: [['平均半径', '11 km']],
      });
      out.dossierOpens = __demo.isDossierOpen();
      __demo.gestureAction('pinch');
      out.dossierKeepsOnPinch = __demo.isDossierOpen();
      __demo.gestureAction('open');
      out.dossierKeepsOnOpen = __demo.isDossierOpen();
      __demo.gestureAction('fist');
      out.dossierClosesOnFist = !__demo.isDossierOpen();
      __demo.closeDossier();
      return out;
    })()`,
    returnByValue: true,
    awaitPromise: true,
  });
  const out = r.result?.value ?? {};
  const keys = [
    'modalOpens', 'modalKeepsOnPinch', 'modalKeepsOnOpen', 'modalClosesOnFist',
    'dossierOpens', 'dossierKeepsOnPinch', 'dossierKeepsOnOpen', 'dossierClosesOnFist',
  ];
  const failed = keys.filter((k) => out[k] !== true);
  console.log(JSON.stringify(out, null, 2));
  console.log(failed.length ? `FAIL: ${failed.join(', ')}` : 'PASS: 浮层/卫星卡都只认五指聚拢');
  process.exitCode = failed.length ? 1 : 0;
  ws.close();
} finally {
  child.kill();
}
