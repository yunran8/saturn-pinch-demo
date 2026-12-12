/**
 * 本轮验收（一次跑完，产出截图 + 机器可读报告）：
 *   1. selftest.html 全量断言
 *   2. 土星近景命中：中心/内圈命中，外圈/环上不命中
 *   3. 天王星/海王星近景截图
 *   4. 火卫一地表：4 条知识标注、卫星资料卡、轨道浮层
 *   5. 浮层/卫星卡只认五指聚拢关闭
 *
 * 用法（本地服务 8123 已起）：
 *   node tools/verify-round.mjs
 * 沙箱里 Chrome 起不来时需要放宽沙箱；报告写到 07-产出与交付物/2026-12-12-冰巨星与火卫知识卡/。
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const CHROME =
  process.env.CHROME_PATH ||
  'C:\\Users\\Lenovo\\AppData\\Local\\Google\\Chrome\\Application\\chrome.exe';
const BASE = process.env.DEMO_BASE || 'http://127.0.0.1:8123';
const OUT =
  process.env.OUT_DIR ||
  'D:\\DeepSeekHarness\\Workspace\\07-产出与交付物\\2026-12-12-冰巨星与火卫知识卡';
const W = 1600;
const H = 900;
const PORT = 9800 + Math.floor(Math.random() * 120);
const profile = path.join(os.tmpdir(), `dsh-round-${Date.now()}`);
fs.mkdirSync(OUT, { recursive: true });

const child = spawn(
  CHROME,
  [
    '--headless=new',
    '--disable-gpu',
    '--enable-unsafe-swiftshader',
    '--no-sandbox',
    '--no-first-run',
    '--no-default-browser-check',
    '--hide-scrollbars',
    `--remote-debugging-port=${PORT}`,
    `--user-data-dir=${profile}`,
    `--window-size=${W},${H}`,
    'about:blank',
  ],
  { stdio: 'ignore' }
);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const report = { when: new Date().toISOString(), checks: {}, screenshots: [] };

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

function connect(wsUrl) {
  const ws = new WebSocket(wsUrl);
  const pend = new Map();
  let id = 0;
  const ready = new Promise((res, rej) => {
    ws.onopen = res;
    ws.onerror = rej;
  });
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id && pend.has(m.id)) {
      const { resolve, reject } = pend.get(m.id);
      pend.delete(m.id);
      if (m.error) reject(new Error(JSON.stringify(m.error)));
      else resolve(m.result);
    }
  };
  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const mid = ++id;
      pend.set(mid, { resolve, reject });
      ws.send(JSON.stringify({ id: mid, method, params }));
    });
  return { ready, send, close: () => ws.close() };
}

async function main() {
  const targets = await devtools('/json');
  const page = targets.find((x) => x.type === 'page');
  const cdp = connect(page.webSocketDebuggerUrl);
  await cdp.ready;

  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width: W,
    height: H,
    deviceScaleFactor: 1,
    mobile: false,
  });

  const ev = async (expression) => {
    const r = await cdp.send('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise: true,
    });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.text || 'eval error');
    return r.result?.value;
  };

  const waitFor = async (expr, timeout = 25000) => {
    const t0 = Date.now();
    while (Date.now() - t0 < timeout) {
      if (await ev(expr)) return true;
      await sleep(250);
    }
    return false;
  };

  const navigate = async (url, waitMs = 2600) => {
    await cdp.send('Page.navigate', { url });
    await waitFor('document.documentElement.dataset.ready === "1"', 25000);
    await sleep(waitMs);
  };

  const shot = async (name) => {
    const r = await cdp.send('Page.captureScreenshot', {
      format: 'png',
      captureBeyondViewport: false,
    });
    const p = path.join(OUT, name);
    fs.writeFileSync(p, Buffer.from(r.data, 'base64'));
    report.screenshots.push(p);
    return p;
  };

  try {
    // 1. selftest
    await cdp.send('Page.navigate', { url: `${BASE}/selftest.html` });
    await waitFor('document.documentElement.dataset.done === "1"', 25000);
    const out = await ev('document.getElementById("out").textContent');
    const lines = String(out).split('\n');
    const pass = lines.filter((l) => l.includes(': PASS')).length;
    const fail = lines.filter((l) => l.includes(': FAIL')).length;
    report.checks.selftest = { pass, fail, failLines: lines.filter((l) => l.includes(': FAIL')) };
    console.log(`selftest: ${pass} PASS / ${fail} FAIL`);
    if (fail) console.log(report.checks.selftest.failLines.join('\n'));

    // 2. 土星命中
    await navigate(`${BASE}/?auto=mouse&planet=saturn&level=1&static=1`, 3200);
    const saturnHit = await ev(`(() => {
      const s = __demo.surface;
      const sh = s.debugHitShape();
      const probe = (dx, dy) => s.hitTest(sh.cx + dx * sh.rx, sh.cy + dy * sh.ry).hit;
      return {
        shape: { cx: +sh.cx.toFixed(1), cy: +sh.cy.toFixed(1), rx: +sh.rx.toFixed(1), ry: +sh.ry.toFixed(1) },
        center: probe(0, 0),
        innerRx: probe(0.72, 0),
        innerRy: probe(0, -0.72),
        outerRx: probe(1.25, 0),
        outerRy: probe(0, -1.25),
        ring: probe(1.12, 0.04),
      };
    })()`);
    report.checks.saturnHit = saturnHit;
    console.log('saturnHit:', JSON.stringify(saturnHit));
    await shot('saturn-hit.png');

    // 3. 天王星 / 海王星近景
    for (const id of ['uranus', 'neptune']) {
      await navigate(`${BASE}/?auto=mouse&planet=${id}&level=1&static=1`, 3600);
      const info = await ev(`(() => ({
        view: __demo.closeup?.currentId ?? null,
        shape: __demo.closeup?.debugHitShape?.() ?? null,
        tex: __demo.closeup?._cache?.get(${JSON.stringify(id)})?.stage ?? null,
      }))()`);
      report.checks[id] = info;
      console.log(id, JSON.stringify(info));
      await shot(`${id}-closeup.png`);
    }

    // 4. 火卫一地表 + 知识标注 + 资料卡 + 轨道浮层
    await navigate(`${BASE}/?auto=mouse&ground=phobos&static=1`, 3800);
    const phobos = await ev(`(() => {
      const marks = [...document.querySelectorAll('#marks .mark')].map((el) => ({
        label: el.querySelector('.m-k')?.textContent ?? '',
        value: el.querySelector('.m-v')?.textContent ?? '',
        hidden: el.classList.contains('hide'),
      }));
      return {
        view: document.body.className,
        marks,
        cardBtnVisible: !document.getElementById('moonCardBtn').hidden,
        cardBtnText: document.getElementById('moonCardBtn').textContent,
        terrainBadge: !document.getElementById('terrainBadge').hidden,
      };
    })()`);
    report.checks.phobos = phobos;
    console.log('phobos:', JSON.stringify(phobos));
    await shot('phobos-surface.png');

    await ev(`__demo.openModal('orbit')`);
    await sleep(800);
    const orbit = await ev(`(() => ({
      open: __demo.getActiveModal(),
      rows: [...document.querySelectorAll('#orbit .orbit-row')].map((r) => r.textContent.trim()),
      note: document.getElementById('orbitNote').textContent,
    }))()`);
    report.checks.orbit = orbit;
    console.log('orbit:', JSON.stringify(orbit));
    await shot('phobos-orbit.png');
    await ev(`__demo.closeModal()`);

    const dossier = await ev(`(() => {
      __demo.openDossier({ en: 'PHOBOS', name: '火卫一', one: '测试', facts: [['平均半径', '11 km']] });
      const open = __demo.isDossierOpen();
      __demo.closeDossier();
      return { open };
    })()`);
    report.checks.dossier = dossier;

    // 4b. 地球地表：真实 360° 全景 + 来源牌
    await navigate(`${BASE}/?auto=mouse&ground=earth&static=1`, 3800);
    const earth = await ev(`(() => ({
      marks: [...document.querySelectorAll('#marks .mark')].map((el) => el.querySelector('.m-k')?.textContent ?? ''),
      badgeVisible: !document.getElementById('terrainBadge').hidden,
      badgeTitle: document.getElementById('terrainBadgeTitle').textContent,
    }))()`);
    report.checks.earthPano = earth;
    console.log('earthPano:', JSON.stringify(earth));
    await shot('earth-surface.png');

    // 4b2. 地球云顶：真实云图 + 三层视差
    await navigate(`${BASE}/?auto=mouse&planet=earth&level=2&static=1`, 4200);
    const earthCloud = await ev(`(() => {
      const d = __demo.cloudDecks.get('earth');
      return {
        level: __demo.scene.settledLevel,
        layers: d?.cloudLayers?.length ?? 0,
        texture: !!d?.cloudLayers?.[0]?.material.uniforms.uMap.value,
        badge: !document.getElementById('terrainBadge').hidden,
        badgeTitle: document.getElementById('terrainBadgeTitle').textContent,
      };
    })()`);
    report.checks.earthCloud = earthCloud;
    console.log('earthCloud:', JSON.stringify(earthCloud));
    await shot('earth-clouds.png');

    // 4b2. 火卫一：最早的实测地形，这一轮也接进了电影近景管线
    await navigate(`${BASE}/?auto=mouse&ground=phobos&static=1`, 3800);
    for (let k = 0; k < 15; k++) {
      if (await ev(`!!(__demo.grounds.get('phobos')?.detailRocks)`)) break;
      await sleep(400);
    }
    const phobosDem = await ev(`(() => ({
      body: document.body.className,
      badgeTitle: document.getElementById('terrainBadgeTitle').textContent,
      badgeNote: document.getElementById('terrainBadgeNote').textContent,
      rockGroups: (__demo.grounds.get('phobos')?.detailRocks?.children.length ?? 0),
    }))()`);
    report.checks.phobos_dem = phobosDem;
    console.log('phobosDem:', JSON.stringify(phobosDem));
    await shot('phobos-surface.png');

    // 4b3. 四颗真实 DEM 地表：来源牌、可见标注、截图
    const demResults = {};
    for (const [id, query] of [
      ['io', '?auto=mouse&ground=io&static=1'],
      ['europa', '?auto=mouse&ground=europa&static=1'],
      ['enceladus', '?auto=mouse&ground=enceladus&static=1'],
      ['titan', '?auto=mouse&nocalib=1&moon=titan&static=1'],
    ]) {
      await navigate(`${BASE}/${query}`, 3800);
      // 真实地形要等 DEM/正射/细节贴图都 load 完才铺碎石（土卫六的正射最大）
      for (let k = 0; k < 15; k++) {
        if (await ev(`!!(__demo.grounds.get('${id}')?.detailRocks)`)) break;
        await sleep(400);
      }
      const info = await ev(`(() => ({
        body: document.body.className,
        badgeHidden: document.getElementById('terrainBadge').hidden,
        badgeTitle: document.getElementById('terrainBadgeTitle').textContent,
        badgeNote: document.getElementById('terrainBadgeNote').textContent,
        marks: [...document.querySelectorAll('#marks .mark')].length,
        rockGroups: (__demo.grounds.get('${id}')?.detailRocks?.children.length ?? 0),
      }))()`);
      demResults[id] = info;
      report.checks[`dem_${id}`] = info;
      console.log(`${id}Dem:`, JSON.stringify(info));
      await shot(`${id}-dem.png`);
    }

    // 4b4. 通用知识详情：云顶的标注以前只是文字，点了没反应；现在每条都能点开正文
    await navigate(`${BASE}/?auto=mouse&planet=jupiter&level=2&static=1`, 3600);
    const noteBase = await ev(`(() => {
      const marks = [...document.querySelectorAll('#marks .mark')];
      return {
        allButtons: marks.length > 0 && marks.every((m) => m.tagName === 'BUTTON'),
        tags: marks.map((m) => m.querySelector('.m-tag')?.textContent ?? ''),
        labels: marks.map((m) => m.querySelector('.m-k')?.textContent ?? ''),
      };
    })()`);
    await ev(`(() => {
      const m = [...document.querySelectorAll('#marks .mark')]
        .find((x) => x.querySelector('.m-k')?.textContent === '大红斑');
      m?.click();
    })()`);
    await sleep(500);
    const noteOpen = await ev(`(() => ({
      open: !document.getElementById('note').hidden,
      title: document.getElementById('noteTitle').textContent,
      eyebrow: document.getElementById('noteEyebrow').textContent,
      value: document.querySelector('#noteBody .note-value')?.textContent ?? '',
      lines: document.querySelectorAll('#noteBody .note-line').length,
      source: document.getElementById('noteSource').textContent,
    }))()`);
    await shot('note-modal.png');
    const noteClosed = await ev(`(() => {
      document.getElementById('noteClose')?.click();
      return document.getElementById('note').hidden;
    })()`);
    const noteCheck = { ...noteBase, ...noteOpen, closed: noteClosed };
    report.checks.note_modal = noteCheck;
    console.log('noteModal:', JSON.stringify(noteCheck));

    // 4c. 月球知识卡：落地自动亮小卡；地表最后一处「看资料」打开完整卡
    await navigate(`${BASE}/?auto=mouse&ground=moon&static=1`, 3800);
    const moonCard = await ev(`(() => {
      const dossier = document.getElementById('dossier');
      const marks = [...document.querySelectorAll('#marks .mark')];
      const out = {
        dossierOpen: !dossier.hidden,
        dossierName: document.getElementById('dossierName').textContent,
        source: document.getElementById('dossierSrc').textContent,
        button: document.getElementById('moonCardBtn').textContent,
        marks: marks.map((e) => ({
          tag: e.querySelector('.m-tag')?.textContent ?? '',
          type: e.tagName,
        })),
        earthBadge: !document.getElementById('terrainBadge').hidden,
      };
      marks[0]?.click();
      const fill = document.querySelector('#moonCard .moon-size-fill');
      out.modal = __demo.getActiveModal();
      out.target = __demo.getMoonModalTarget();
      out.title = document.getElementById('moonCardTitle').textContent;
      out.focus = document.getElementById('moonFocus').textContent.replace(/\\s+/g, ' ').trim();
      out.focusHidden = document.getElementById('moonFocus').hidden;
      out.facts = document.querySelectorAll('#moonCard .mf-row').length;
      out.sizeRows = [...document.querySelectorAll('#moonCard .moon-size-row')]
        .map((e) => e.textContent.replace(/\\s+/g, ' ').trim());
      out.fillWidth = fill?.getBoundingClientRect().width ?? 0;
      out.dossierClosed = dossier.hidden;
      return out;
    })()`);
    report.checks.moonCard = moonCard;
    console.log('moonCard:', JSON.stringify(moonCard));
    await shot('moon-card.png');

    const moonGesture = await ev(`(() => {
      const r = { open: __demo.getActiveModal() };
      __demo.gestureAction('pinch');
      r.pinch = __demo.getActiveModal();
      __demo.gestureAction('open');
      r.openHand = __demo.getActiveModal();
      __demo.gestureAction('fist');
      r.fist = __demo.getActiveModal();
      return r;
    })()`);
    report.checks.moonGesture = moonGesture;
    console.log('moonGesture:', JSON.stringify(moonGesture));

    // 5. 手势：浮层/卫星卡都只认五指聚拢
    await ev(`__demo.closeModal(); __demo.closeDossier();`);
    const gesture = await ev(`(() => {
      const r = {};
      __demo.openModal('size');
      r.modalOpens = __demo.getActiveModal() === 'size';
      __demo.gestureAction('pinch');
      r.modalKeepsOnPinch = __demo.getActiveModal() === 'size';
      __demo.gestureAction('open');
      r.modalKeepsOnOpen = __demo.getActiveModal() === 'size';
      __demo.gestureAction('fist');
      r.modalClosesOnFist = __demo.getActiveModal() === null;
      __demo.openDossier({ en: 'PHOBOS', name: '火卫一', one: '测试', facts: [['平均半径', '11 km']] });
      r.dossierOpens = __demo.isDossierOpen();
      __demo.gestureAction('pinch');
      r.dossierKeepsOnPinch = __demo.isDossierOpen();
      __demo.gestureAction('open');
      r.dossierKeepsOnOpen = __demo.isDossierOpen();
      __demo.gestureAction('fist');
      r.dossierClosesOnFist = !__demo.isDossierOpen();
      __demo.closeDossier();
      return r;
    })()`);
    report.checks.gesture = gesture;
    console.log('gesture:', JSON.stringify(gesture));

    const checks = [
      ['selftest', report.checks.selftest.fail === 0],
      ['saturn center', saturnHit?.center === true],
      ['saturn inner rx', saturnHit?.innerRx === true],
      ['saturn inner ry', saturnHit?.innerRy === true],
      ['saturn outer rx', saturnHit?.outerRx === false],
      ['saturn outer ry', saturnHit?.outerRy === false],
      ['saturn ring', saturnHit?.ring === false],
      ['phobos 4 marks', (phobos?.marks?.length ?? 0) === 4],
      ['phobos marks visible', (phobos?.marks ?? []).every((m) => !m.hidden)],
      ['phobos card button', phobos?.cardBtnVisible === true],
      ['phobos terrain source badge', phobos?.terrainBadge === true],
      ['orbit modal', orbit?.open === 'orbit'],
      ['orbit 4 rows', (orbit?.rows?.length ?? 0) === 4],
      ['dossier opens', dossier?.open === true],
      ['earth 4 marks', (earth?.marks?.length ?? 0) === 4],
      ['earth panorama badge', earth?.badgeVisible === true],
      ['earth panorama source', String(earth?.badgeTitle ?? '').includes('Blender')],
      ['earth cloud 3 layers', earthCloud?.layers === 3],
      ['earth cloud texture', earthCloud?.texture === true],
      ['earth cloud badge', earthCloud?.badge === true && String(earthCloud?.badgeTitle ?? '').includes('Blue Marble')],
      ['io real DEM', demResults.io?.body?.includes('ground') && demResults.io?.badgeTitle?.includes('Galileo')],
      ['europa real DEM', demResults.europa?.body?.includes('ground') && demResults.europa?.badgeTitle?.includes('Galileo')],
      ['enceladus real DEM', demResults.enceladus?.body?.includes('ground') && demResults.enceladus?.badgeTitle?.includes('Cassini')],
      ['titan real DEM', demResults.titan?.body?.includes('ground') && demResults.titan?.badgeTitle?.includes('RADAR')],
      ['titan 4 marks', demResults.titan?.marks === 4],
      [
        'all marks clickable with details',
        noteCheck?.allButtons === true && (noteCheck?.tags ?? []).every((t) => t === '看详情'),
      ],
      [
        'note modal opens with body',
        noteCheck?.open === true &&
          noteCheck?.title === '大红斑' &&
          (noteCheck?.lines ?? 0) >= 1 &&
          String(noteCheck?.source ?? '').includes('NSSDCA') &&
          noteCheck?.closed === true,
      ],
      ['phobos near-field rocks', (phobosDem?.rockGroups ?? 0) >= 3],
      ['io near-field rocks', (demResults.io?.rockGroups ?? 0) >= 3],
      ['europa near-field rocks', (demResults.europa?.rockGroups ?? 0) >= 3],
      ['enceladus near-field rocks', (demResults.enceladus?.rockGroups ?? 0) >= 3],
      ['titan near-field rocks', (demResults.titan?.rockGroups ?? 0) >= 3],
      [
        'dem badge admits procedural fill',
        ['io', 'europa', 'enceladus', 'titan'].every((id) =>
          String(demResults[id]?.badgeNote ?? '').includes('程序化补足')
        ),
      ],
      ['moon no auto dossier', moonCard?.dossierOpen === false],
      ['moon 4 marks all clickable', (moonCard?.marks?.length ?? 0) === 4 && (moonCard?.marks ?? []).every((m) => m.type === 'BUTTON' && m.tag === '看资料')],
      ['moon source not Cassini', String(moonCard?.source ?? '').includes('NASA') && !String(moonCard?.source ?? '').includes('Cassini')],
      ['moon card button', String(moonCard?.button ?? '').includes('月球')],
      ['moon mark focus', moonCard?.focusHidden === false && String(moonCard?.focus ?? '').includes('地球')],
      ['moon card modal', moonCard?.modal === 'moon' && moonCard?.target === 'moon'],
      ['moon card title', moonCard?.title === '月球'],
      ['moon card 10 facts', moonCard?.facts === 10],
      ['moon card size bars', (moonCard?.sizeRows?.length ?? 0) === 2 && (moonCard?.fillWidth ?? 0) > 1],
      ['moon no earth pano badge', moonCard?.earthBadge === false],
      ['moon card closes on fist', moonGesture?.fist === null],
      ['moon card keeps on pinch', moonGesture?.pinch === 'moon' && moonGesture?.openHand === 'moon'],
      ['gesture modal pinch', gesture?.modalKeepsOnPinch === true],
      ['gesture modal open', gesture?.modalKeepsOnOpen === true],
      ['gesture modal fist', gesture?.modalClosesOnFist === true],
      ['gesture dossier pinch', gesture?.dossierKeepsOnPinch === true],
      ['gesture dossier open', gesture?.dossierKeepsOnOpen === true],
      ['gesture dossier fist', gesture?.dossierClosesOnFist === true],
    ];
    report.summary = Object.fromEntries(checks);
    const failed = checks.filter(([, ok]) => !ok).map(([k]) => k);
    report.failed = failed;
    fs.writeFileSync(path.join(OUT, 'verify-report.json'), JSON.stringify(report, null, 2));
    console.log(failed.length ? `FAILED: ${failed.join(', ')}` : 'ALL CHECKS PASS');
    console.log('report:', path.join(OUT, 'verify-report.json'));
    process.exitCode = failed.length ? 1 : 0;
  } finally {
    cdp.close();
    child.kill();
  }
}

main().catch((e) => {
  console.error('verify-round failed:', e && e.stack ? e.stack : e);
  process.exit(1);
});
