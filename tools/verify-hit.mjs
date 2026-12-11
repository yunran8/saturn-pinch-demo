/**
 * 检查命中区与画面轮廓是否一致：中心/边缘内/边缘外各点，打印 hit 结果。
 * 用法：node tools/verify-hit.mjs <planet> [level]
 */
import { spawn } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';

const CHROME =
  process.env.CHROME_PATH ||
  'C:\\Users\\Lenovo\\AppData\\Local\\Google\\Chrome\\Application\\chrome.exe';
const BASE = process.env.DEMO_BASE || 'http://127.0.0.1:8123';
const planet = process.argv[2] || 'mars';
const level = process.argv[3] || '1';
const PORT = 9700 + Math.floor(Math.random() * 200);
const profile = path.join(os.tmpdir(), `dsh-hit-${planet}-${Date.now()}`);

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

  console.log(
    await ev(`(() => {
      const s = __demo.closeup && __demo.closeup.hitRx ? __demo.closeup : __demo.surface;
      const c = s.hitCenter, rx = s.hitRx, ry = s.hitRy;
      if (!c) return 'no calibration';
      const probe = (label, dx, dy) => {
        const r = s.hitTest(c.x + dx * rx, c.y + dy * ry);
        return label + ': hit=' + r.hit + ' d=' + (r.dist / Math.min(rx, ry)).toFixed(3);
      };
      return JSON.stringify({
        center: { x: +c.x.toFixed(1), y: +c.y.toFixed(1) },
        rx: +rx.toFixed(1), ry: +ry.toFixed(1),
        probes: [
          probe('中心', 0, 0),
          probe('内 0.9rx', 0.9, 0),
          probe('上 0.9ry', 0, 0.9),
          probe('外 1.05rx', 1.05, 0),
          probe('外 1.05ry', 0, 1.05),
          probe('对角 0.9', 0.9, 0.9)
        ]
      });
    })()`)
  );
  ws.close();
} finally {
  child.kill();
}
