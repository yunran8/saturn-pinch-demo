/* 验证「浮层能不能关」这类手势断言，不用摄像头、不用真手。
   原理：main.js 把 gestureAction 挂在 window.__demo 上，而浮层门禁是它的第一个分支——
   所以直接调它，就等于"用假手按了一遍"，能确定性地看出对/错。

   用法（先起服务 node serve.mjs 8123）：
     node tools/verify-modal.mjs
     node tools/verify-modal.mjs "http://127.0.0.1:8123/?planet=saturn&level=2&auto=mouse&static=1&quality=low"

   输出 PASS/FAIL 清单，退出码 = 失败条数。 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const CHROME = 'C:\\Users\\Lenovo\\AppData\\Local\\Google\\Chrome\\Application\\chrome.exe';
const PROFILE = path.resolve('.tmp/cdp-verify-profile');
fs.rmSync(PROFILE, { recursive: true, force: true });
const PORT = 9345;
const URL =
  process.argv[2] ||
  'http://127.0.0.1:8123/?planet=saturn&level=2&auto=mouse&static=1&quality=low';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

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

let ws;
let id = 0;
const pending = new Map();
const send = (method, params = {}) =>
  new Promise((resolve, reject) => {
    const mid = ++id;
    pending.set(mid, { resolve, reject });
    ws.send(JSON.stringify({ id: mid, method, params }));
  });

async function ev(expression) {
  const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) return { __err: r.exceptionDetails.text };
  return r.result?.value;
}

const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok: Boolean(ok), detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`);
}

const openAir = () =>
  ev(`(() => {
    const b = [...document.querySelectorAll('.mark-action')].find(e => e.textContent.includes('大气'));
    if (!b) return 'not-found';
    b.click();
    return 'clicked';
  })()`);

async function main() {
  let wsUrl;
  for (let i = 0; i < 80; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
      const page = list.find((t) => t.type === 'page');
      if (page) {
        wsUrl = page.webSocketDebuggerUrl;
        break;
      }
    } catch {}
    await sleep(250);
  }
  if (!wsUrl) throw new Error('Chrome 没起来');

  ws = new WebSocket(wsUrl);
  await new Promise((res, rej) => {
    ws.addEventListener('open', res);
    ws.addEventListener('error', rej);
  });
  ws.addEventListener('message', (e) => {
    const m = JSON.parse(e.data);
    if (m.id && pending.has(m.id)) {
      const p = pending.get(m.id);
      pending.delete(m.id);
      m.error ? p.reject(new Error(JSON.stringify(m.error))) : p.resolve(m.result);
    }
  });

  await send('Page.enable');
  await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', {
    width: 1440,
    height: 900,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await send('Page.navigate', { url: URL });

  let ready = false;
  for (let i = 0; i < 120; i++) {
    if (await ev('document.documentElement.dataset.ready === "1"')) {
      ready = true;
      break;
    }
    await sleep(250);
  }
  check('页面加载完成', ready);
  await sleep(2500);

  check('gestureAction 已暴露（可无手测试）', (await ev('typeof window.__demo?.gestureAction')) === 'function');

  // 1. 能打开
  await openAir();
  await sleep(400);
  check('点「大气」打开浮层', (await ev('document.getElementById("air").hidden === false')));

  // 2. 关闭提示存在
  const hint = await ev('document.querySelector("#air .cmp-hint")?.textContent || ""');
  check('浮层里有「五指聚拢保持 1 秒」提示', hint.includes('五指聚拢保持 1 秒'), hint);

  // 3/4. 捏合、张开都不该关
  await sleep(600);
  await ev('window.__demo.gestureAction("pinch")');
  await sleep(150);
  check('开着时 捏合 不关闭', await ev('document.getElementById("air").hidden === false'));

  await sleep(600);
  await ev('window.__demo.gestureAction("open")');
  await sleep(150);
  check('开着时 张开 不关闭', await ev('document.getElementById("air").hidden === false'));

  // 5. 五指聚拢要关
  await sleep(600);
  await ev('window.__demo.gestureAction("fist")');
  await sleep(200);
  check('开着时 五指聚拢 关闭', await ev('document.getElementById("air").hidden === true'));

  // 6. Esc
  await openAir();
  await sleep(400);
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await sleep(300);
  check('Esc 能关闭', await ev('document.getElementById("air").hidden === true'));

  // 7. × 按钮
  await openAir();
  await sleep(400);
  await ev('document.getElementById("airClose").click()');
  await sleep(250);
  check('点 × 能关闭', await ev('document.getElementById("air").hidden === true'));

  // 8. 卫星资料卡
  await ev('document.getElementById("dossier").hidden = false');
  await sleep(600);
  await ev('window.__demo.gestureAction("fist")');
  await sleep(200);
  check('卫星资料卡 五指聚拢 能关', await ev('document.getElementById("dossier").hidden === true'));

  // 9. 900ms 去抖（纯函数，不经 UI）
  const dwell = await ev(`(async () => {
    const m = await import('./js/hand.js');
    const run = (ms) => {
      const d = new m.PoseDebouncer();
      let out = 'none';
      for (let t = 0; t <= ms; t += 30) out = d.push('fist', t);
      return out;
    };
    return { short: run(300), long: run(1000) };
  })()`);
  check('聚拢 300ms 不确认（不误触）', dwell?.short === 'none', JSON.stringify(dwell));
  check('聚拢 1000ms 才确认', dwell?.long === 'fist', JSON.stringify(dwell));

  const failed = results.filter((r) => !r.ok).length;
  console.log(`\n${results.length - failed}/${results.length} 通过`);
  fs.mkdirSync('.tmp', { recursive: true });
  fs.writeFileSync('.tmp/verify-modal-result.json', JSON.stringify(results, null, 2));
  process.exitCode = failed;
}

main()
  .catch((e) => {
    console.error('VERIFY FAILED:', e.message);
    process.exitCode = 2;
  })
  .finally(async () => {
    try {
      ws && ws.close();
    } catch {}
    child.kill();
    await sleep(300);
  });
