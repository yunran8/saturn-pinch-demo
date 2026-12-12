/**
 * 检查命中区与画面轮廓是否一致：中心/边缘内/边缘外各点，打印 hit 结果。
 * 用法：node tools/verify-hit.mjs <planet> [level]
 *
 * 命中现在是"相机射线 vs 星体椭球"（js/hit-test.js），不再依赖红色掩码标定。
 * 这里用屏幕上的中心/赤道/极半径打 6 个探针：
 *   · 中心、0.72rx、0.72ry 必须命中；
 *   · 1.25rx、1.25ry 必须不命中；
 *   · 土星在 1.25rx 处正好是环，必须不命中（这是用户报过的 bug）。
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
      const id = ${JSON.stringify(planet)};
      const s = (__demo.closeup && __demo.closeup.currentId === id && __demo.closeup.setup)
        ? __demo.closeup : __demo.surface;
      if (!s || typeof s.hitTest !== 'function' || typeof s.debugHitShape !== 'function') {
        return '当前视图没有命中判定（planet=' + id + ', viewMode 可能没切过去）';
      }
      const sh = s.debugHitShape();
      const probe = (label, x, y) => {
        const r = s.hitTest(x, y);
        return label + ': hit=' + r.hit;
      };
      const rx = sh.rx, ry = sh.ry;
      return JSON.stringify({
        shape: { cx: +sh.cx.toFixed(1), cy: +sh.cy.toFixed(1), rx: +rx.toFixed(1), ry: +ry.toFixed(1) },
        probes: [
          probe('中心', sh.cx, sh.cy),
          probe('内 0.72rx', sh.cx + 0.72 * rx, sh.cy),
          probe('上 0.72ry', sh.cx, sh.cy - 0.72 * ry),
          probe('外 1.25rx', sh.cx + 1.25 * rx, sh.cy),
          probe('外 1.25ry', sh.cx, sh.cy - 1.25 * ry),
          probe('环附近 1.12rx', sh.cx + 1.12 * rx, sh.cy + 0.04 * ry)
        ]
      });
    })()`)
  );
  ws.close();
} finally {
  child.kill();
}
