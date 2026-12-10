/* 无头验证小工具（Chrome DevTools Protocol）
   为什么不用 `chrome --screenshot`：
     · 它的 --window-size 在 headless=new 下经常被忽略（会固定出 758×482 这种尺寸）
     · 拿不到精确视口、也没法"点一下再看结果"
   这个脚本用 CDP 精确设视口、截图、执行 JS、派发鼠标/键盘事件，可串成步骤跑完整流程。

   用法（node 用 D 盘运行时里的那个）：
     node tools/cdp.mjs shot <out.png> <url> [w] [h] [waitMs]
     node tools/cdp.mjs eval <url> <js表达式> [w] [h] [waitMs]
     node tools/cdp.mjs click <url> <x> <y> <out.png> [w] [h] [waitMs]
     node tools/cdp.mjs seq <url> <out.png> '<stepsJson>' [w] [h] [waitMs]

   seq 的步骤（数组，按顺序执行）：
     {"clickPlanet":"mercury","click":true,"wait":5000,"shot":"x.png","evalExpr":"...","key":"Escape"}
     · clickPlanet 先在页面里取那颗行星的当前屏幕坐标，再点它（行星一直在动，坐标不能写死）
     · move / click / key / shot / evalExpr / wait 可以任意组合

   前提：本地服务已经起来（node serve.mjs 8123）。
   临时文件（Chrome profile）落在仓库 .tmp/ 下（已在 .gitignore 里）。
*/
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const CHROME = 'C:\\Users\\Lenovo\\AppData\\Local\\Google\\Chrome\\Application\\chrome.exe';
const PROFILE = path.resolve('.tmp/cdp-profile');
fs.mkdirSync(path.dirname(PROFILE), { recursive: true });
const PORT = 9333;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function launch() {
  fs.rmSync(PROFILE, { recursive: true, force: true });
  const child = spawn(
    CHROME,
    [
      '--headless=new',
      '--disable-gpu',
      '--enable-unsafe-swiftshader',
      '--hide-scrollbars',
      '--force-device-scale-factor=1',
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-extensions',
      '--mute-audio',
      `--remote-debugging-port=${PORT}`,
      '--remote-allow-origins=*',
      `--user-data-dir=${PROFILE}`,
      'about:blank',
    ],
    { stdio: 'ignore' }
  );

  for (let i = 0; i < 60; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${PORT}/json/list`);
      const list = await r.json();
      const page = list.find((t) => t.type === 'page');
      if (page) return { child, wsUrl: page.webSocketDebuggerUrl };
    } catch {
      /* 还没起来 */
    }
    await sleep(250);
  }
  throw new Error('Chrome 没起来');
}

function connect(wsUrl) {
  const ws = new WebSocket(wsUrl);
  const pending = new Map();
  let id = 0;
  const ready = new Promise((res, rej) => {
    ws.addEventListener('open', () => res());
    ws.addEventListener('error', (e) => rej(e));
  });
  ws.addEventListener('message', (ev) => {
    let msg;
    try {
      msg = JSON.parse(ev.data);
    } catch {
      return;
    }
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) reject(new Error(JSON.stringify(msg.error)));
      else resolve(msg.result);
    }
  });
  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const mid = ++id;
      pending.set(mid, { resolve, reject });
      ws.send(JSON.stringify({ id: mid, method, params }));
    });
  return { ready, send, close: () => ws.close() };
}

async function openPage(cdp, url, width, height, waitMs) {
  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width,
    height,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await cdp.send('Page.navigate', { url });
  await sleep(waitMs);
}

async function waitReady(cdp, timeoutMs = 20000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    const r = await cdp.send('Runtime.evaluate', {
      expression: 'document.documentElement.dataset.ready === "1"',
      returnByValue: true,
    });
    if (r.result?.value === true) return true;
    await sleep(250);
  }
  return false;
}

async function shot(cdp, out) {
  const r = await cdp.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  fs.writeFileSync(out, Buffer.from(r.data, 'base64'));
  return out;
}

async function main() {
  const [cmd, ...rest] = process.argv.slice(2);
  const { child, wsUrl } = await launch();
  const cdp = connect(wsUrl);
  await cdp.ready;
  try {
    if (cmd === 'shot' || cmd === 'click' || cmd === 'eval') {
      if (cmd === 'shot') {
        const [out, url, w = '1600', h = '900', wait = '9000'] = rest;
        await openPage(cdp, url, Number(w), Number(h), Number(wait));
        await waitReady(cdp);
        console.log(await shot(cdp, out));
      } else if (cmd === 'eval') {
        const [url, expr, w = '1600', h = '900', wait = '6000'] = rest;
        await openPage(cdp, url, Number(w), Number(h), Number(wait));
        await waitReady(cdp);
        const r = await cdp.send('Runtime.evaluate', {
          expression: expr,
          returnByValue: true,
          awaitPromise: true,
        });
        console.log(JSON.stringify(r.result?.value ?? r.result ?? r, null, 2));
      } else if (cmd === 'click') {
        const [url, x, y, out, w = '1600', h = '900', wait = '8000'] = rest;
        await openPage(cdp, url, Number(w), Number(h), Number(wait));
        await waitReady(cdp);
        // 先把指针移到目标位置：准星跟着 mousemove 走，点击时用的才是这个位置
        await cdp.send('Input.dispatchMouseEvent', {
          type: 'mouseMoved',
          x: Number(x),
          y: Number(y),
          button: 'none',
        });
        await sleep(400);
        for (const type of ['mousePressed', 'mouseReleased']) {
          await cdp.send('Input.dispatchMouseEvent', {
            type,
            x: Number(x),
            y: Number(y),
            button: 'left',
            clickCount: 1,
          });
        }
        await sleep(2500);
        console.log(await shot(cdp, out));
      }
    } else if (cmd === 'seq') {
      // node cdp.mjs seq <url> <out.png> <stepsJson> [w] [h] [waitMs]
      const [url, out, stepsJson, w = '1600', h = '900', wait = '9000'] = rest;
      await openPage(cdp, url, Number(w), Number(h), Number(wait));
      await waitReady(cdp);
      const steps = JSON.parse(stepsJson);
      for (const st of steps) {
        if (st.clickPlanet) {
          // 在页面里取这颗行星当前的屏幕位置，再点它（行星一直在动，不能写死坐标）
          const r = await cdp.send('Runtime.evaluate', {
            expression: `(()=>{const p=window.__demo.scene.projectBody(${JSON.stringify(st.clickPlanet)});return [p.x,p.y];})()`,
            returnByValue: true,
          });
          st.move = r.result.value;
        }
        if (st.move) {
          await cdp.send('Input.dispatchMouseEvent', {
            type: 'mouseMoved',
            x: st.move[0],
            y: st.move[1],
            button: 'none',
          });
        }
        if (st.move && st.click) await sleep(500);
        if (st.click) {
          // 点行星时最多重试几次：行星一直在动（水星约 0.05 rad/s），
          // 软件渲染下 fps 又低，坐标读出来到点下去之间它会挪十几像素。
          const tries = st.clickPlanet ? 4 : 1;
          for (let t = 0; t < tries; t++) {
            const [cx, cy] = st.move ?? [0, 0];
            for (const type of ['mousePressed', 'mouseReleased']) {
              await cdp.send('Input.dispatchMouseEvent', {
                type,
                x: cx,
                y: cy,
                button: 'left',
                clickCount: 1,
              });
            }
            if (!st.clickPlanet) break;
            await sleep(600);
            const r = await cdp.send('Runtime.evaluate', {
              expression: 'window.__demo.scene.targetP',
              returnByValue: true,
            });
            if (r.result.value !== 0) break;
            // 没选中：重新取坐标再来一次
            const p = await cdp.send('Runtime.evaluate', {
              expression: `(()=>{const q=window.__demo.scene.projectBody(${JSON.stringify(st.clickPlanet)});return [q.x,q.y];})()`,
              returnByValue: true,
            });
            st.move = p.result.value;
            await sleep(400);
          }
        }
        if (st.key) {
          await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: st.key, code: st.key });
          await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: st.key, code: st.key });
        }
        if (st.evalExpr) {
          const r = await cdp.send('Runtime.evaluate', {
            expression: st.evalExpr,
            returnByValue: true,
          });
          console.log('EVAL', JSON.stringify(r.result.value));
        }
        if (st.shot) await shot(cdp, st.shot);
        if (st.wait) await sleep(st.wait);
      }
      console.log(await shot(cdp, out));
    } else {
      console.log('unknown cmd', cmd);
    }
  } finally {
    cdp.close();
    child.kill();
    await sleep(300);
  }
}

main().catch((e) => {
  console.error('CDP failed:', e.message);
  process.exit(1);
});
