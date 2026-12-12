import { SpaceScene, makeSaturnSurfaceCanvas } from './scene.js';
import { SurfaceScene } from './surface.js';
import { CloudScene } from './clouds.js';
import { BelowScene } from './below.js';
import { TitanScene } from './titan.js';
import { HandTracker, buildCalibration } from './hand.js';
import { getPlanet, PLANET_LIST } from './planets.js';
import { PlanetCloseup, PLANET_SETUP, loadEarthAlbedoCanvas } from './planetview.js';
import { CloudDeck } from './clouddeck.js';
import { UnderCloud } from './undercloud.js';
import { GroundScene } from './ground.js';
import { DeepInterior } from './deep.js';
import { PLANET_LAYERS, CLOUD_CFG, UNDER_CFG, GROUND_CFG, DEEP_CFG } from './layers.js';
import { paintPlanetBall } from './planetball.js';
import { QualityController } from './quality.js';

/* ============================================================
   交互层

   手势判定不再依赖我手写的阈值，而是：
     开机 → 引导用户做三次手型（各 1.5 秒）→ 建标定 → 最近邻分类

   三个手型与动作的对应：
     捏合     = 太阳系里选中 / 层级里解锁
     手掌张开 = 放大（解锁后）
     五指聚拢 = 退回（解锁后）

   每到一个层级都要重新捏合解锁，避免手自然放松时误触。
   ============================================================ */

const $ = (id) => document.getElementById(id);

const els = {
  canvas: $('scene'),
  reticle: $('reticle'),
  retTag: $('reticle').querySelector('.r-tag'),
  titleName: $('viewName'),
  titleEn: $('viewEn'),
  titleblock: $('titleblock'),
  hintbar: $('hintbar'),
  hint: $('hint'),
  specBadge: $('specBadge'),
  terrainBadge: $('terrainBadge'),
  terrainBadgeTitle: $('terrainBadgeTitle'),
  terrainBadgeNote: $('terrainBadgeNote'),
  panel: $('panel'),
  cam: $('cam'),
  skel: $('skel'),
  camOff: $('camOff'),
  camTag: $('camTag'),
  camStatus: $('camStatus'),
  gPose: $('gPose'),
  gMatch: $('gMatch'),
  fps: $('fps'),
  quality: $('quality'),
  qualityRow: $('qualityRow'),
  recalibBtn: $('recalibBtn'),
  modeBtn: $('modeBtn'),
  intro: $('intro'),
  startCam: $('startCam'),
  startMouse: $('startMouse'),
  toast: $('toast'),
  errbox: $('errbox'),
  calib: $('calib'),
  calibStep: $('calibStep'),
  calibTitle: $('calibTitle'),
  calibHint: $('calibHint'),
  calibFill: $('calibFill'),
  calibStatus: $('calibStatus'),
  calibSkip: $('calibSkip'),
  card: $('card'),
  cardNo: $('cardNo'),
  cardName: $('cardName'),
  cardEn: $('cardEn'),
  cardSub: $('cardSub'),
  cardFacts: $('cardFacts'),
  cardSource: $('cardSource'),
  cardDate: $('cardDate'),
  surfaceCanvas: $('surface'),
  marks: $('marks'),
  flash: $('flash'),
  skyMoons: $('sky-moons'),
  dossier: $('dossier'),
  dossierEn: $('dossierEn'),
  dossierName: $('dossierName'),
  dossierOne: $('dossierOne'),
  dossierFacts: $('dossierFacts'),
  dossierSrc: $('dossierSrc'),
  dossierClose: $('dossierClose'),
  backBtn: $('backBtn'),
  moonCardBtn: $('moonCardBtn'),
  moonCard: $('moonCard'),
  moonCardEn: $('moonCardEn'),
  moonCardTitle: $('moonCardTitle'),
  moonCardOne: $('moonCardOne'),
  moonFocus: $('moonFocus'),
  moonSize: $('moonSize'),
  moonFacts: $('moonFacts'),
  moonCardNote: $('moonCardNote'),
  moonCardClose: $('moonCardClose'),
  scaleSwitch: $('scaleSwitch'),
  scaleNote: $('scaleNote'),
  scaleOpts: document.querySelectorAll('.scale-opt'),
  compare: $('compare'),
  compareClose: $('compareClose'),
  cmpStage: $('cmpStage'),
  cmpSaturn: $('cmpSaturn'),
  cmpEarth: $('cmpEarth'),
  cmpTitle: $('cmpTitle'),
  cmpNameA: $('cmpNameA'),
  cmpSizeA: $('cmpSizeA'),
  cmpSizeB: $('cmpSizeB'),
  cmpNote: $('cmpNote'),
  density: $('density'),
  densityClose: $('densityClose'),
  dnsTank: $('dnsTank'),
  dnsBall: $('dnsBall'),
  dnsAbove: $('dnsAbove'),
  dnsBelow: $('dnsBelow'),
  dnsNote: $('dnsNote'),
  dnsTitle: $('dnsTitle'),
  air: $('air'),
  airClose: $('airClose'),
  airBody: $('airBody'),
  airNote: $('airNote'),
  ring: $('ring'),
  ringClose: $('ringClose'),
  ringBody: $('ringBody'),
  ringNote: $('ringNote'),
  orbit: $('orbit'),
  orbitClose: $('orbitClose'),
  orbitBody: $('orbitBody'),
  orbitNote: $('orbitNote'),
  wind: $('wind'),
  windClose: $('windClose'),
  windBody: $('windBody'),
  windNote: $('windNote'),
  inside: $('inside'),
  insideClose: $('insideClose'),
  insideBody: $('insideBody'),
  insideNote: $('insideNote'),
  note: $('note'),
  noteClose: $('noteClose'),
  noteEyebrow: $('noteEyebrow'),
  noteTitle: $('noteTitle'),
  noteBody: $('noteBody'),
  noteSource: $('noteSource'),
};

/* ---------------- 全局错误可见化 ---------------- */

function showError(msg) {
  els.errbox.hidden = false;
  els.errbox.textContent += msg + '\n';
  document.title = 'ERR · ' + String(msg).slice(0, 80);
}
window.addEventListener('error', (e) => showError(`[error] ${e.message}`));
window.addEventListener('unhandledrejection', (e) => showError(`[reject] ${e.reason?.message || e.reason}`));

/* ---------------- 场景 ---------------- */

const scene = new SpaceScene(els.canvas);
// 第 1 层（选中）：太空近景；第 2 层：云顶。
// 两个场景共用同一个 renderer / 画布 / 后期链，切换时只需要换 scene 和 camera
const surface = new SurfaceScene(els.surfaceCanvas);
const clouds = new CloudScene(surface.renderer, els.surfaceCanvas, surface);
const below = new BelowScene(surface.renderer, els.surfaceCanvas);
const titan = new TitanScene(surface.renderer, els.surfaceCanvas);
const tracker = new HandTracker(els.cam, els.skel);

/* ---------------- 摄像头 / 模型 两段状态 ----------------
   以前「摄像头未开启」要等 tracker.start() 全部完成才消失，而 start() 里还要下载
   wasm(约 9 MB) + 手部模型(7.5 MB) 并初始化 GPU —— 线上首次可能十几秒，看起来像卡死。
   现在拆成两段：摄像头一出画就换掉提示，模型加载期间显示秒数，慢了给明确建议。 */

let modelTick = 0;
let modelT0 = 0;

function setCamStage(text, warn = false) {
  if (!els.camStatus) return;
  els.camStatus.hidden = !text;
  els.camStatus.textContent = text || '';
  els.camStatus.classList.toggle('warn', !!warn);
}

function startModelStatus() {
  if (modelTick) return;
  modelT0 = performance.now();
  const upd = () => {
    const s = Math.round((performance.now() - modelT0) / 1000);
    if (s < 3) setCamStage('摄像头已开 · 正在加载识别模型…');
    else if (s < 20) setCamStage(`摄像头已开 · 加载模型 ${s}s（首次约 16 MB）`);
    else setCamStage(`加载较慢 ${s}s · 网络问题？可先切鼠标`, true);
  };
  upd();
  modelTick = setInterval(upd, 500);
}

function stopModelStatus() {
  clearInterval(modelTick);
  modelTick = 0;
  setCamStage('');
}

tracker.onState = (state) => {
  if (state === 'camera') {
    els.camOff.hidden = true;
    els.camTag.textContent = 'CAM';
    els.camTag.classList.add('live');
    document.documentElement.dataset.cam = 'stream';
    startModelStatus();
  } else if (state === 'model') {
    startModelStatus();
  } else if (state === 'ready') {
    stopModelStatus();
    els.camOff.hidden = true;
    els.camTag.textContent = 'LIVE';
    els.camTag.classList.add('live');
    document.documentElement.dataset.cam = 'ready';
  }
};

/* 行星近景：开场就建好（着色器在这里一次性编译、贴图 Worker 提前起好），
   这样点行星时不会因为"首次创建 + 编译着色器 + 合成贴图"卡一下。
   所有行星共用一个实例，切星只改 uniform 和贴图。
   和云顶一样共用 surface 的 renderer / 画布 / 后期链。 */
const closeupScene = new PlanetCloseup(surface.renderer, els.surfaceCanvas, surface);
function getCloseup() {
  return closeupScene;
}

/* ---------------- 画质自适应 ----------------
   两个 renderer 由一份控制器统一调档：
   帧率低于 45 连续两秒 → 降一档；低于 25 立刻降；高于 57 连续八秒才升回去。
   面板上点「画质」那一行可以手动锁档（自动 → 高 → 中 → 低 → 自动）。 */

/* ---------- 深入层：每颗行星往下能钻几层 ----------
   土星走自己的四级（closeup → clouds.js → below.js），其余行星用通用层：
   planet（近景）→ top（云顶）→ under（云下）/ ground（地表）。 */
const cloudDecks = new Map(); // planetId → CloudDeck
const underClouds = new Map(); // planetId → UnderCloud
const grounds = new Map(); // key → GroundScene（行星地表 / 卫星地表共用）
const deepScenes = new Map(); // planetId → DeepInterior（推测剖面）
let groundKey = 'mercury'; // 当前地表是谁：行星 id 或卫星 id
let groundPinned = false; // true = 从卫星支线进来的（层级不随 p 走）
let groundStay = 1; // 卫星支线是从第几层进来的
let groundMoon = null; // 当前地表对应的卫星（点「卫星资料」用）
let moonModalTarget = null; // 知识卡当前展示哪颗卫星（地表标注 / 右上按钮共用）
let moonCardFocus = null; // 从哪条「看资料」标注点进来的（点和用按钮打开不一样）

/** 这颗行星的视图链：第 0 层永远是 space */
function viewChain(id) {
  const rest = PLANET_LAYERS[id] ?? [];
  return ['space', id === 'saturn' ? 'closeup' : 'planet', ...rest];
}

function getCloudDeck(id) {
  if (!cloudDecks.has(id)) {
    cloudDecks.set(id, new CloudDeck(surface.renderer, els.surfaceCanvas, surface, CLOUD_CFG[id]));
  }
  return cloudDecks.get(id);
}

function getUnderCloud(id) {
  if (!underClouds.has(id)) {
    underClouds.set(id, new UnderCloud(surface.renderer, els.surfaceCanvas, UNDER_CFG[id]));
  }
  return underClouds.get(id);
}

function getDeep(id) {
  if (!deepScenes.has(id)) {
    if (!DEEP_CFG[id]) return null;
    // 不挂 film：后期链的胶片颗粒在这么暗的画面里会变成满屏雪花
    deepScenes.set(id, new DeepInterior(surface.renderer, els.surfaceCanvas, DEEP_CFG[id], null));
  }
  return deepScenes.get(id);
}

function getGround(key) {
  if (!grounds.has(key)) {
    grounds.set(key, new GroundScene(surface.renderer, els.surfaceCanvas, GROUND_CFG[key]));
  }
  return grounds.get(key);
}

let started = false; // 开场卡点掉之前不弹画质提示（会糊在开场卡上）

const quality = new QualityController({
  onApply: (q) => {
    scene.setQuality(q);
    surface.setQuality(q);
  },
  onStatus: ({ tier, label, auto, reason }) => {
    if (!els.quality) return;
    if (!started && reason !== 'manual') return;
    els.quality.textContent = `${label} · ${auto ? '自动' : '手动'}`;
    els.quality.classList.toggle('q-mid', tier === 'mid');
    els.quality.classList.toggle('q-low', tier === 'low');
    if (reason === 'drop' || reason === 'drop-fast') {
      toast(`帧率偏低，画质已自动降到「${label}」`, 2600);
    } else if (reason === 'raise') {
      toast(`帧率恢复，画质升回「${label}」`, 1800);
    } else if (reason === 'manual') {
      toast(`画质：${label}（手动锁定，点这一行可切回自动）`, 2600);
    } else if (reason === 'auto') {
      toast('画质：自动跟随帧率', 1800);
    }
  },
});
els.qualityRow?.addEventListener('click', () => quality.cycle());

window.__demo = {
  scene,
  surface,
  clouds,
  below,
  titan,
  tracker,
  quality,
  runCalibration,
  gestureAction,
  // 验收脚本用：浮层/卫星卡的开关与当前状态
  openModal,
  closeModal,
  getActiveModal: () => activeModal,
  openDossier,
  closeDossier,
  isDossierOpen: () => !els.dossier.hidden,
  // 卫星知识卡：验收时直接指定卫星，不用先摆好地表
  openMoonCard: (m) => openMoonCard(m),
  getMoonModalTarget: () => moonModalTarget?.id ?? null,
  getCloseup,
  closeup: closeupScene,
  grounds,
  cloudDecks,
  underClouds,
};
// 云顶的渲染问题（着色器编译失败 / 后期不可用）直接弹到屏幕上，别只躺在 console 里
surface.onError = (msg) => {
  console.error(msg);
  toast(msg.slice(0, 120), 6000);
};

/* ---------------- 状态 ---------------- */

const view = { w: window.innerWidth, h: window.innerHeight };
const target = { x: 0.5, y: 0.5 };
const cur = { x: 0.5, y: 0.5 };

let mode = 'none';
let overPlanet = false;
let overPlanetId = null;
let overPlanetName = null;
let lastHandAt = 0;
let cmdLockUntil = 0;
let firstFrameDone = false;
let calibrating = false;

let armed = false;
let armedAt = 0;
/* 近景层专用：捏合是否真的落在土星本体上（环上 / 空白处捏合不算，不能"解锁"） */
let armedOnBody = false;
const ARM_MS = 6000;

const CALIB_KEY = 'saturn-gesture-calib-v3';

window.addEventListener('resize', () => {
  view.w = window.innerWidth;
  view.h = window.innerHeight;
});

/* ---------------- 提示 ---------------- */

let toastTimer = 0;
function toast(text, ms = 2000) {
  els.toast.textContent = text;
  els.toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => els.toast.classList.remove('show'), ms);
}

function setHint(text) {
  if (els.hint.textContent !== text) els.hint.textContent = text;
}

/* ---------------- 行星大小比例 ----------------
   示意：为了让小行星看得见，大小被夸张过。
   真实：八颗行星按真实半径（以土星为基准）画，水星太小托底放大了约四成；
         太阳比土星大 11.9 倍，真按比例会把内圈轨道吞掉，所以太阳仍是示意大小。
   两种情况轨道都是压缩的示意轨道，不是真实距离。 */

const SCALE_NOTES = {
  schematic: '示意：行星大小做了夸张，轨道也是压缩的',
  true: '真实：以土星为基准，地球只有它的 1/9；太阳和轨道仍为示意，水星太小被放大约四成',
};

function setScaleScheme(scheme) {
  const isTrue = scheme === 'true';
  scene.setTrueScale(isTrue);
  for (const b of els.scaleOpts) b.classList.toggle('on', b.dataset.scheme === scheme);
  els.scaleNote.textContent = SCALE_NOTES[isTrue ? 'true' : 'schematic'];
}

for (const b of els.scaleOpts) {
  b.addEventListener('click', () => setScaleScheme(b.dataset.scheme));
}

function setMode(next) {
  mode = next;
  if (!started) {
    // 开场卡点掉后补一次画质状态，否则面板上「画质」那一行会一直是「—」
    started = true;
    const q = quality.quality;
    if (q && els.quality) els.quality.textContent = `${q.label} · ${quality.isAuto ? '自动' : '手动'}`;
  }
  // 鼠标模式下也留着面板：帧率和画质两行要看得到，还能一键切回手势
  els.panel.classList.toggle('show', next !== 'none');
  els.panel.classList.toggle('mouse', next === 'mouse');
  els.modeBtn.textContent = next === 'hand' ? '切到鼠标模式' : '切到手势模式';
  if (next === 'mouse') {
    target.x = cur.x;
    target.y = cur.y;
  }
}

/* ---------------- 行星知识卡 ---------------- */

// 默认展示土星；在太阳系里点中别的行星时，卡片会换成那一颗
const CARD_PLANET = 'saturn';

let activePlanet = getPlanet(CARD_PLANET);

/* 带 compare 的行会渲染成按钮（点开对应的演示浮层）；
   手势模式下用准星压住它 + 捏合也能打开，所以这里留一份引用做命中测试。 */
let compareRows = [];

function buildCard(planet) {
  els.cardNo.textContent = String(planet.order).padStart(2, '0');
  els.cardName.textContent = planet.name;
  els.cardEn.textContent = planet.en;
  els.cardSub.textContent = `${planet.kind} · 太阳系${planet.ordinal} · ${planet.distance}`;
  els.cardSource.textContent = `数据来源 ${planet.source}`;
  els.cardDate.textContent = planet.sourceDate;

  compareRows = [];

  els.cardFacts.replaceChildren(
    ...planet.facts.map((f, i) => {
      const li = document.createElement('li');
      li.style.setProperty('--i', String(i));

      /* 用 span 而不是 div：带 compare 的条目要把这两块塞进 <button> 里，
         button 里只允许行内内容（div 能显示但不合规范）。 */
      const top = document.createElement('span');
      top.className = 'f-top';

      const label = document.createElement('span');
      label.className = 'f-label';
      label.textContent = f.label;

      const value = document.createElement('span');
      value.className = 'f-value';
      value.textContent = f.value;
      if (f.unit) {
        const unit = document.createElement('i');
        unit.className = 'u';
        unit.textContent = f.unit;
        value.append(unit);
      }

      const note = document.createElement('span');
      note.className = 'f-note';
      note.textContent = f.note;

      /* 带 compare 的条目：整行变成可点的按钮（点开对应的演示浮层）。
         只有 planets.js 里显式写了 compare 的条目才会走到这支分支。 */
      if (f.compare) {
        const kind = f.compare;
        const right = document.createElement('span');
        right.className = 'f-right';

        const badge = document.createElement('span');
        badge.className = 'f-badge';
        badge.textContent = kind === 'density' ? '放进水里' : '对比地球';
        right.append(value, badge);
        top.append(label, right);

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'f-open';
        btn.setAttribute('aria-label', `${f.label}：${badge.textContent}`);
        btn.append(top, note);
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          openModal(kind);
        });

        compareRows.push({ kind, el: btn });
        li.append(btn);
        return li;
      }

      top.append(label, value);
      li.append(top, note);
      return li;
    })
  );
}

/* 卡片只挂在「选中土星」这一级：选中 → 浮出，离开这一层 / 进卫星 → 收起。
   用 settledLevel 而不是 p，动画途中不会闪。 */
let cardLevel = -2;
let cardWasOn = false;
function syncCard(level) {
  // 进了土卫六地表 / 云顶 / 云下 / 水星近景都要把土星资料卡收起来
  const on = level === 1 && (viewMode === 'space' || viewMode === 'closeup' || viewMode === 'planet');
  if (level === cardLevel && on === cardWasOn) return;
  cardLevel = level;
  cardWasOn = on;
  els.card.classList.toggle('on', on);
  els.card.setAttribute('aria-hidden', on ? 'false' : 'true');
  /* 卡片收起时只是 opacity: 0，按钮仍然能被 Tab 到——按回车会打开一个看不见的浮层。
     inert 同时挡掉焦点和指针（Chrome 102+）。 */
  if ('inert' in els.card) els.card.inert = !on;
  // 卡片一露出来就找空闲时间备图（别卡在飞过去的动画上），点开时基本就绪
  if (on) {
    const idle = window.requestIdleCallback || ((fn) => setTimeout(fn, 240));
    idle(() => ensureCompareBalls());
  }
  if (!on) closeModal(); // 卡片收起时，挂在它上面的浮层一起关
}

/* ---------------- 知识点浮层（大小对比 / 密度实验） ----------------
   同一个模态：一次只开一个，Esc / 背板 / × / 再捏一次 都能关。 */
let activeModal = null; // 'size' | 'density'

function layoutModal(kind) {
  if (kind === 'size') layoutCompare();
  else if (kind === 'density') layoutDensity();
}

const MODAL_KINDS = ['size', 'density', 'air', 'ring', 'inside', 'wind', 'orbit', 'moon', 'note'];

function modalEl(kind) {
  if (kind === 'size') return els.compare;
  if (kind === 'density') return els.density;
  if (kind === 'air') return els.air;
  if (kind === 'ring') return els.ring;
  if (kind === 'wind') return els.wind;
  if (kind === 'orbit') return els.orbit;
  if (kind === 'moon') return els.moonCard;
  if (kind === 'note') return els.note;
  return els.inside;
}

/* 通用知识详情：没有专属浮层的标注（云顶 / 云下 / 深处 / 行星地表）都落到这里。
   内容来自 planets.js 每条标注的 detail 数组，所以"每条标注都有详情"是数据保证的，
   不是靠 UI 兜底。 */
let noteMark = null;

function buildNotePanel() {
  const m = noteMark;
  if (!m) return;
  const where = [m.body, m.layer].filter(Boolean).join(' · ');
  els.noteEyebrow.textContent = where ? `NOTE · ${where}` : 'NOTE';
  els.noteTitle.textContent = m.label ?? '知识详情';
  const frag = document.createDocumentFragment();
  if (m.value) {
    const v = document.createElement('p');
    v.className = 'note-value';
    v.textContent = m.value;
    frag.append(v);
  }
  for (const line of m.detail ?? []) {
    if (!line) continue;
    const p = document.createElement('p');
    p.className = 'note-line';
    p.textContent = line;
    frag.append(p);
  }
  els.noteBody.replaceChildren(frag);
  els.noteSource.textContent = m.source ?? '数据：NASA NSSDCA 行星事实表 · 2025-03';
}

function openNote(mark, context = {}) {
  noteMark = { ...context, ...mark };
  openModal('note');
}

function openModal(kind) {
  if (activeModal || !MODAL_KINDS.includes(kind)) return;
  activeModal = kind;

  // 内容全在 planets.js 里，这里按需生成
  if (kind === 'air') buildAirPanel(cardPlanet?.surface?.air);
  else if (kind === 'ring') buildRingPanel(cardPlanet?.surface?.ring);
  else if (kind === 'inside') buildInsidePanel(cardPlanet?.below?.inside);
  else if (kind === 'wind') buildWindPanel(cardPlanet?.surface?.wind);
  else if (kind === 'orbit') buildOrbitPanel(groundMoon?.orbit);
  else if (kind === 'moon') buildMoonPanel(moonModalTarget ?? groundMoon);
  else if (kind === 'note') buildNotePanel();
  else if (kind === 'size' || kind === 'density') prepareCompare(activePlanet || cardPlanet);

  const el = modalEl(kind);
  el.hidden = false;
  el.setAttribute('aria-hidden', 'false');

  // 每个浮层底部补一行关闭提示（不知道能关，就等于关不掉）
  const inner = el.querySelector('.cmp-inner');
  if (inner && !inner.querySelector('.cmp-hint')) {
    const hint = document.createElement('p');
    hint.className = 'cmp-hint';
    hint.textContent = '五指聚拢保持 1 秒 · Esc · 点右上角 × 都能关闭';
    inner.append(hint);
  }

  ensureCompareBalls(); // 首帧可能还没画好，先显示纯色球，好了再换
  // hidden 刚去掉时尺寸还是 0，等两帧再量
  requestAnimationFrame(() => requestAnimationFrame(() => layoutModal(kind)));
}

function closeModal() {
  if (!activeModal) return;
  activeModal = null;
  for (const kind of MODAL_KINDS) {
    const el = modalEl(kind);
    if (!el) continue;
    el.hidden = true;
    el.setAttribute('aria-hidden', 'true');
  }
}

/* 手势模式下没有鼠标指针：把关闭方式写在浮层底部，
   不然用户只能猜（这是"叉不掉"的直接原因）。 */
for (const kind of MODAL_KINDS) {
  const el = modalEl(kind);
  if (!el || el.querySelector('.cmp-hint')) continue;
  const hint = document.createElement('p');
  hint.className = 'cmp-hint';
  hint.textContent = '五指聚拢保持 1 秒 · Esc · 点右上角 × 都能关闭';
  el.querySelector('.cmp-inner')?.append(hint);
}

for (const [section, btn] of [
  [els.compare, els.compareClose],
  [els.density, els.densityClose],
  [els.air, els.airClose],
  [els.ring, els.ringClose],
  [els.wind, els.windClose],
  [els.orbit, els.orbitClose],
  [els.moonCard, els.moonCardClose],
  [els.inside, els.insideClose],
  [els.note, els.noteClose],
]) {
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    closeModal();
  });
  // 点背板关闭；点内容区不关
  section.addEventListener('pointerdown', (e) => {
    if (e.target === section) closeModal();
  });
}
window.addEventListener('resize', () => {
  if (activeModal) layoutModal(activeModal);
});

/* ---------------- 大小对比：当前行星 vs 地球 ----------------
   两个球按真实直径比绘制，"地球只有那么一点点"是量出来的，不是画出来的。
   八颗行星现在都能点（地球自己不弹，因为比的是它）。 */
const EARTH_KM = 12756;

function planetDiameterKm(p) {
  const f =
    p?.facts?.find((x) => x.compare === 'size') ||
    p?.facts?.find((x) => x.label === '赤道直径');
  const v = parseFloat(String(f?.value ?? '').replace(/,/g, ''));
  return Number.isFinite(v) && v > 0 ? v : EARTH_KM;
}

function layoutCompare() {
  const stage = els.cmpStage;
  const w = stage.clientWidth;
  const h = stage.clientHeight;
  if (!w || !h) return;

  const ratio = planetDiameterKm(activePlanet) / EARTH_KM;
  // 横向：行星 + 间距 + 地球(行星/ratio) 要放得进 stage；纵向别顶出卡片
  const gap = Math.min(96, Math.max(28, w * 0.06));
  const size = Math.max(60, Math.min((w - gap) / (1 + 1 / ratio), h * 0.96));

  els.cmpSaturn.style.width = `${size}px`;
  els.cmpSaturn.style.height = `${size}px`;
  const earth = Math.max(5, size / ratio);
  els.cmpEarth.style.width = `${earth}px`;
  els.cmpEarth.style.height = `${earth}px`;
}

/** 打开大小/密度浮层前，把标题、数值、说明、球的贴图都换成"当前行星" */
function prepareCompare(planet) {
  const p = planet || activePlanet;
  if (!p) return;
  const km = planetDiameterKm(p);
  const ratio = km / EARTH_KM;

  if (els.cmpTitle) els.cmpTitle.textContent = `${p.name}有多大`;
  if (els.cmpNameA) els.cmpNameA.textContent = p.name;
  if (els.cmpSizeA) els.cmpSizeA.textContent = `${km.toLocaleString('en-US')} km`;
  if (els.cmpSizeB) els.cmpSizeB.textContent = `${EARTH_KM.toLocaleString('en-US')} km`;
  if (els.cmpNote) {
    const r = ratio >= 1 ? ratio : 1 / ratio;
    const r2 = (r * r).toFixed(0);
    els.cmpNote.innerHTML =
      ratio >= 1
        ? `${p.name}赤道直径是地球的 <b>${r.toFixed(2)} 倍</b>：并排能放下 <b>${r.toFixed(1)} 个</b>地球，表面积能铺下 <b>${r2} 个</b>。两个球按同一比例画，没有夸张。`
        : `地球赤道直径是${p.name}的 <b>${r.toFixed(2)} 倍</b>：一个地球的直径上能排下 <b>${r.toFixed(1)} 个</b>${p.name}，表面积是它的 <b>${r2} 倍</b>。两个球按同一比例画，没有夸张。`;
  }
  if (els.dnsTitle) els.dnsTitle.textContent = `${p.name}${planetDensity(p) < WATER_RHO ? '能浮在水上' : '会沉底'}`;

  if (typeof ensureCompareBalls === 'function') ensureCompareBalls();
  applyPlanetBall(p);
}

const BALL_COLOR = {
  mercury: '#8f8b84',
  venus: '#e6d3ac',
  earth: '#2f6fc4',
  mars: '#c1613a',
  jupiter: '#d9b489',
  saturn: '#e8cf9c',
  uranus: '#a9dede',
  neptune: '#5b7fd6',
};

function makeColorTexture(hex) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext('2d');
  const n = parseInt(hex.slice(1), 16);
  const r0 = (n >> 16) & 255;
  const g0 = (n >> 8) & 255;
  const b0 = n & 255;
  for (let y = 0; y < 256; y++) {
    const band = 1 + Math.sin(y * 0.055) * 0.05 + Math.sin(y * 0.019 + 1.7) * 0.035;
    ctx.fillStyle = `rgb(${Math.round(r0 * band)},${Math.round(g0 * band)},${Math.round(b0 * band)})`;
    ctx.fillRect(0, y, 512, 1);
  }
  // 一点斑驳，避免纯色球看起来像塑料
  for (let i = 0; i < 260; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 256;
    const a = 0.03 + Math.random() * 0.05;
    ctx.fillStyle = Math.random() < 0.5 ? `rgba(0,0,0,${a})` : `rgba(255,255,255,${a})`;
    ctx.beginPath();
    ctx.ellipse(x, y, 4 + Math.random() * 14, 1 + Math.random() * 3, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  return c;
}

const planetBallCache = new Map();

async function planetBallUrl(p) {
  const id = p?.id;
  if (!id) return null;
  if (planetBallCache.has(id)) return planetBallCache.get(id);
  let cv;
  if (id === 'saturn') cv = makeSaturnSurfaceCanvas();
  else if (id === 'earth') cv = await loadEarthAlbedoCanvas();
  else cv = makeColorTexture(BALL_COLOR[id] || '#9a948a');

  const ball = paintPlanetBall(cv, {
    tilt: -0.35,
    ambient: 0.14,
    rim: id === 'earth' ? [0.2, 0.42, 0.88] : null,
    rimPower: 4.5,
    spin: 0.3,
  });
  const url = ball.toDataURL('image/png');
  planetBallCache.set(id, url);
  return url;
}

let ballJob2 = null;
function applyPlanetBall(p) {
  if (!p || !els.cmpSaturn) return;
  const run = async () => {
    try {
      const url = await planetBallUrl(p);
      if (!url) return;
      applyBall(els.cmpSaturn, url);
      applyBall(els.dnsBall, url); // 密度水池里浮的就是这颗行星
    } catch (err) {
      console.warn('[compare] 行星贴图生成失败，退回纯色球', err);
    }
  };
  ballJob2 = run();
  return ballJob2;
}

/* ---------------- 密度实验：土星放进水池 ----------------
   规则就是用户说的那条：ρ < 水 → 浮，ρ > 水 → 沉底。
   浮着的时候浸入多少不是"摆"出来的：球的浸入体积比 = ρ/ρ水，
   再反解水面切到直径的哪里（3x² − 2x³ = f）。 */

const WATER_RHO = 1.0; // g/cm³

/** 浸入体积比 f → 水面切到的直径比例 x（解 3x² − 2x³ = f） */
function submergedDiameterRatio(f) {
  const target = Math.min(1, Math.max(0, f));
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 32; i++) {
    const m = (lo + hi) / 2;
    if (3 * m * m - 2 * m * m * m < target) lo = m;
    else hi = m;
  }
  return (lo + hi) / 2;
}

/** 从资料卡的数据里拿密度（目前只有土星标了 compare:'density'） */
function planetDensity(planet) {
  const f = planet?.facts?.find((x) => x.compare === 'density');
  let v = parseFloat(String(f?.value ?? '').replace(/,/g, ''));
  // 资料卡里有的写 g/cm³（土星），有的写 kg/m³（其余七颗），统一成 g/cm³
  if (/kg/i.test(f?.unit ?? '')) v /= 1000;
  return Number.isFinite(v) && v > 0 ? v : WATER_RHO;
}

function layoutDensity() {
  const tank = els.dnsTank;
  const W = tank.clientWidth;
  const H = tank.clientHeight;
  if (!W || !H) return;

  const rho = planetDensity(activePlanet);
  const ratio = rho / WATER_RHO;
  const sinks = ratio >= 1;

  const waterH = Math.round(sinks ? H - 4 : H * 0.44);
  tank.style.setProperty('--water', `${waterH}px`);

  const diameter = Math.min(W * 0.34, H * 0.6);
  const surfaceY = H - waterH; // 水面到池顶的距离
  const x = sinks ? 1 : submergedDiameterRatio(ratio);
  let top = sinks ? H - diameter - 6 : surfaceY - (1 - x) * diameter;
  top = Math.max(4, Math.min(top, H - diameter - 4));

  els.dnsBall.style.width = `${diameter}px`;
  els.dnsBall.style.height = `${diameter}px`;
  els.dnsBall.style.top = `${top}px`;
  els.dnsBall.classList.toggle('sinking', sinks);

  const above = Math.round((1 - ratio) * 100);
  els.dnsAbove.hidden = sinks;
  els.dnsAbove.textContent = sinks ? '' : `露出 ${above}%`;
  els.dnsBelow.textContent = sinks ? '沉底' : `浸入 ${Math.round(ratio * 100)}%`;

  const pName = activePlanet?.name ?? '它';
  const isEarth = activePlanet?.id === 'earth';
  els.dnsNote.innerHTML = sinks
    ? `平均密度 <b>${rho.toFixed(2)} g/cm³</b>，比水重——放进去会沉底。` +
      (isEarth ? `（地球是太阳系密度最大的行星，岩石包着铁核。）` : `（换成地球 5.51 也一样沉。）`)
    : `平均密度 <b>${rho.toFixed(3)} g/cm³</b>，只有水的 <b>${ratio.toFixed(2)} 倍</b>——` +
      `放进足够大的水池，它会浮着，约 <b>${above}%</b> 的体积露在水面外。` +
      (activePlanet?.id === 'saturn' ? `太阳系里只有${pName}能浮在水上。` : '');
}

/* ---------------- 大气成分对比：土星 / 地球 ----------------
   数据在 planets.js 的 surface.air 里；这里只负责画：
   一条 100% 堆叠条 + 图例，左右两栏。 */
function airSide(side) {
  const card = document.createElement('div');
  card.className = 'air-card';

  const head = document.createElement('div');
  head.className = 'air-head';
  const name = document.createElement('span');
  name.className = 'air-name';
  name.textContent = side.name;
  const tag = document.createElement('span');
  tag.className = 'air-tag';
  tag.textContent = side.tag;
  head.append(name, tag);

  const note = document.createElement('p');
  note.className = 'air-note';
  note.textContent = side.note;

  const bar = document.createElement('div');
  bar.className = 'air-bar';
  for (const p of side.parts) {
    const seg = document.createElement('span');
    seg.className = 'air-seg';
    // 用 flex-basis 让 0.04% 那种细条也能看见一点（有 min-width 兜底）
    seg.style.flex = `0 0 ${p.pct}%`;
    seg.style.background = p.color;
    seg.title = `${p.label} ${p.pct}%`;
    bar.append(seg);
  }

  const rows = document.createElement('ul');
  rows.className = 'air-rows';
  for (const p of side.parts) {
    const li = document.createElement('li');
    li.className = 'air-row';
    const dot = document.createElement('span');
    dot.className = 'air-dot';
    dot.style.background = p.color;
    const label = document.createElement('span');
    label.className = 'air-label';
    label.textContent = p.label;
    const pct = document.createElement('span');
    pct.className = 'air-pct';
    pct.textContent = `${p.pct}%`;
    li.append(dot, label, pct);
    rows.append(li);
  }

  card.append(head, note, bar, rows);
  return card;
}

function buildAirPanel(data) {
  if (!data) return;
  els.airNote.textContent = data.note || '';
  els.airBody.replaceChildren(airSide(data.saturn), airSide(data.earth));
}

/* ---------------- 风速：三条同比例横条 ----------------
   400 m/s 单看没有参照；和音速 343、地球最强台风 62 放在同一把尺上，
   "比声音还快"才是量出来的。倍数在这里算，不在数据里写死。 */
function buildWindPanel(d) {
  if (!d) return;

  const max = Math.max(d.saturnMs, d.soundMs, d.typhoonMs);
  const rows = [
    { key: 'saturn', lab: '土星云顶', ms: d.saturnMs },
    { key: 'sound', lab: '音速（海平面）', ms: d.soundMs },
    { key: 'calm', lab: '地球最强台风', ms: d.typhoonMs },
  ];

  const list = document.createElement('div');
  list.className = 'wind-rows';

  for (const r of rows) {
    const row = document.createElement('div');
    row.className = `wind-row ${r.key}`;

    const lab = document.createElement('span');
    lab.className = 'wind-lab';
    lab.textContent = r.lab;

    const track = document.createElement('span');
    track.className = 'wind-track';
    const bar = document.createElement('span');
    bar.className = 'wind-bar';
    // 同一条尺：最长的（400）占满，其余按比例；0.6% 兜底，细的也看得见
    bar.style.width = `${Math.max(0.6, (r.ms / max) * 100).toFixed(2)}%`;
    track.append(bar);

    const val = document.createElement('span');
    val.className = 'wind-val';
    val.textContent = `${r.ms} m/s`;

    row.append(lab, track, val);

    if (r.key === 'saturn') {
      const tag = document.createElement('span');
      tag.className = 'wind-tag';
      tag.textContent = '超过音速';
      row.append(tag);
    }

    list.append(row);
  }

  const mult = (d.saturnMs / d.soundMs).toFixed(2);
  const vs = (d.saturnMs / d.typhoonMs).toFixed(1);
  const punch = document.createElement('p');
  punch.className = 'wind-punch';
  const b1 = document.createElement('b');
  b1.textContent = `${mult}×`;
  const b2 = document.createElement('b');
  b2.textContent = `${vs}×`;
  punch.append(document.createTextNode('土星云顶的风是音速的 '));
  punch.append(b1);
  punch.append(document.createTextNode('，是地球最强台风的 '));
  punch.append(b2);
  punch.append(document.createTextNode('。'));

  els.windBody.replaceChildren(list, punch);
  els.windNote.textContent = d.note || '';
}

/* ---------------- 土星环：宽度 vs 厚度 ----------------
   两个数放在一起没有任何感觉，除非换算成同一个比例。
   宽度画满整条，厚度只能是 1px（真实比例下还不到 0.0001px）； */
function buildRingPanel(d) {
  if (!d) return;

  const midM = (d.thickM[0] + d.thickM[1]) / 2000; // 厚度中值 → km
  const ratio = d.spanKm / midM; // 宽度 / 厚度
  const moonPct = Math.round((d.spanKm / d.moonKm) * 100);
  const hairKm = (d.hairMm / 1e6) * ratio; // 厚度 = 一根头发时，宽度相当于多少 km

  const stat = (lab, num, unit) => {
    const box = document.createElement('div');
    box.className = 'v';
    const value = document.createElement('span');
    value.className = 'ring-num';
    value.textContent = num;
    const u = document.createElement('i');
    u.className = 'u';
    u.textContent = unit;
    value.append(u);
    const l = document.createElement('span');
    l.className = 'ring-lab';
    l.textContent = lab;
    box.append(value, l);
    return box;
  };

  const stats = document.createElement('div');
  stats.className = 'ring-stat';
  stats.append(
    stat('宽度 · 主环跨度', `${(d.spanKm / 10000).toFixed(1)} 万`, 'km'),
    stat('厚度', `${d.thickM[0]}–${d.thickM[1]}`, 'm')
  );

  const track = document.createElement('div');
  track.className = 'ring-track';
  const bar = document.createElement('span');
  bar.className = 'ring-bar';
  track.append(bar);

  const capWidth = document.createElement('p');
  capWidth.className = 'ring-cap';
  capWidth.textContent = `宽度 ≈ 地月距离的 ${moonPct}%（384,400 km）`;

  const hair = document.createElement('span');
  hair.className = 'ring-hair';

  const capThick = document.createElement('p');
  capThick.className = 'ring-cap';
  capThick.textContent = '同一比例下，厚度不到 0.0001 像素——这里放大到 1 像素，才看得见它确实存在';

  const punch = document.createElement('p');
  punch.className = 'ring-punch';
  punch.innerHTML =
    `把厚度画成一根头发（${d.hairMm} mm），光环的宽度要有 <b>${hairKm.toFixed(1)} 公里</b>。`;

  els.ringBody.replaceChildren(stats, track, capWidth, hair, capThick, punch);
  els.ringNote.textContent = d.note || '';
}

/* ---------------- 火卫一轨道：为什么从西边升起 ----------------
   两个时间放同一条比例尺：火星自转 24.62 h，火卫一公转 7.66 h。
   倍数（3.2 圈）和"一天两次"都在这里算，不写死。 */
function buildOrbitPanel(d) {
  if (!d) {
    els.orbitBody.replaceChildren();
    els.orbitNote.textContent = '轨道数据还没准备好。';
    return;
  }

  const periodRatio = d.marsDayH / d.phobosPeriodH;
  const radiusRatio = d.orbitRadiusKm / d.marsRadiusKm;

  const row = (label, value, pct, cls = '') => {
    const line = document.createElement('div');
    line.className = 'orbit-row';
    const name = document.createElement('b');
    name.textContent = label;
    const track = document.createElement('span');
    track.className = 'orbit-track';
    const fill = document.createElement('span');
    fill.className = `orbit-fill ${cls}`.trim();
    fill.style.width = `${Math.max(2, Math.min(100, pct))}%`;
    track.append(fill);
    const val = document.createElement('i');
    val.textContent = value;
    line.append(name, track, val);
    return line;
  };

  const punch = document.createElement('p');
  punch.className = 'orbit-punch';
  punch.innerHTML =
    `火星自转一圈，火卫一已经绕了 <b>${periodRatio.toFixed(1)} 圈</b>；` +
    `它的轨道半径只有火星半径的 <b>${radiusRatio.toFixed(1)} 倍</b>——` +
    `所以在火星地面上看，它从西边升起、东边落下，一天能看两次。`;

  els.orbitBody.replaceChildren(
    row('火星自转', `${d.marsDayH.toFixed(2)} h`, 100, 'mars'),
    row('火卫一公转', `${d.phobosPeriodH.toFixed(2)} h`, (d.phobosPeriodH / d.marsDayH) * 100),
    row('火星半径', `${d.marsRadiusKm.toLocaleString('en-US')} km`, (d.marsRadiusKm / d.orbitRadiusKm) * 100, 'mars'),
    row('火卫一轨道', `${d.orbitRadiusKm.toLocaleString('en-US')} km`, 100),
    punch
  );
  els.orbitNote.textContent = d.note || '';
}

/* ---------------- 没有地面：一层层往下 ----------------
   土星没有"地表"这一层，往下只是同一团流体在加压。 */
function buildInsidePanel(d) {
  if (!d) return;

  const col = document.createElement('div');
  col.className = 'inside-col';

  d.layers.forEach((L, i) => {
    const row = document.createElement('div');
    row.className = 'in-layer';
    row.style.setProperty('--grow', String(L.grow ?? 1));
    row.style.background = `linear-gradient(180deg, ${L.color}26, ${L.color}0d)`;

    const main = document.createElement('div');
    main.className = 'in-main';
    const name = document.createElement('b');
    name.className = 'in-name';
    name.textContent = L.name;
    const at = document.createElement('span');
    at.className = 'in-at';
    at.textContent = L.at;
    main.append(name, at);

    const desc = document.createElement('p');
    desc.className = 'in-desc';
    desc.textContent = L.desc;

    row.append(main, desc);
    col.append(row);

    // 本该是地面的位置：画一条虚线
    if (i === d.dashedAt) {
      const dash = document.createElement('div');
      dash.className = 'in-dash';
      const label = document.createElement('span');
      label.className = 'in-dash-label';
      label.textContent = d.dashedLabel;
      dash.append(label);
      col.append(dash);
    }
  });

  els.insideBody.replaceChildren(col);
  els.insideNote.textContent = d.note || '';
}

/* 两颗球用场景里同一张贴图（土星 = 程序化云带，地球 = Blue Marble + 云层），
   在 Canvas 上投成球面再当图片用 —— 所以它们和场景里是"同一颗星"。 */
let ballJob = null;

function applyBall(el, url) {
  if (!el || !url) return;
  el.style.backgroundImage = `url(${url})`;
  el.classList.add('painted');
}

function ensureCompareBalls() {
  if (ballJob) return ballJob;
  ballJob = (async () => {
    // 左边那颗由 prepareCompare() 按当前行星生成；这里只保证地球那张图就位
    try {
      const earthCv = await loadEarthAlbedoCanvas();
      const earth = paintPlanetBall(earthCv, {
        tilt: -0.35,
        ambient: 0.12,
        rim: [0.2, 0.42, 0.88],
        rimPower: 4.5,
        spin: 0.25, // 让非洲 / 欧洲这一面朝向观察者
      });
      applyBall(els.cmpEarth, earth.toDataURL('image/png'));
    } catch (err) {
      console.warn('[compare] 地球贴图生成失败，退回纯色球', err);
    }
  })();
  return ballJob;
}

const cardPlanet = activePlanet;
if (cardPlanet) buildCard(cardPlanet);
if (cardPlanet) buildSkyMoons(cardPlanet);

/* ---------------- 云顶场景 + 知识标注 ---------------- */

/* 带 compare 的标注会渲染成按钮（点开对应浮层）；
   手势模式下用准星压住它 + 捏合也能打开，所以留一份引用做命中测试。 */
let markRows = [];

/* 标注所属的层与天体：详情浮层的抬头和来源按这个来，不用每条标注自己写一遍 */
function markCtx(layer) {
  const moon = groundPinned ? groundMoon : null;
  const planet = activePlanet;
  const source = planet?.source
    ? `数据：${planet.source}${planet.sourceDate ? ' · ' + planet.sourceDate : ''}`
    : '数据：NASA NSSDCA 行星事实表';
  return { body: moon?.name ?? planet?.name ?? '', layer, source };
}

function buildMarks(marks, context = {}) {
  if (!marks) return;
  markRows = [];
  els.marks.replaceChildren(
    ...marks.map((m) => {
      // 没有专属浮层的标注一律落到通用知识详情：任何一条标注都能点开
      const kind = m.compare || 'note';
      const el = document.createElement('button');
      el.className = 'mark hide mark-action';
      el.dataset.anchor = m.anchor;
      el.type = 'button';
      el.setAttribute('aria-label', `${m.label}：${m.tag || (kind === 'note' ? '打开知识详情' : '打开知识浮层')}`);

      const dot = document.createElement('span');
      dot.className = 'm-dot';

      const line = document.createElement('span');
      line.className = 'm-line';

      const body = document.createElement('span');
      body.className = 'm-body';
      const key = document.createElement('b');
      key.className = 'm-k';
      key.textContent = m.label;
      const value = document.createElement('i');
      value.className = 'm-v';
      value.textContent = m.value;
      body.append(key, value);

      const tag = document.createElement('span');
      tag.className = 'm-tag';
      tag.textContent = m.tag || (kind === 'moon' ? '看资料' : kind === 'note' ? '看详情' : '对比地球');
      body.append(tag);
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        // 地表上的「看资料」永远指当前这颗卫星；土卫六用 titanMoon
        if (kind === 'moon') {
          openMoonCard(
            viewMode === 'titan' ? titanMoon : groundMoon,
            { label: m.label, value: m.value, detail: m.detail }
          );
          return;
        }
        if (kind === 'note') {
          openNote(m, context);
          return;
        }
        openModal(kind);
      });
      // 按钮本身是 0×0 的锚点，命中测试要用里面那张卡片
      markRows.push({ kind, el, body, mark: m, context, focus: { label: m.label, value: m.value } });

      el.append(dot, line, body);
      return el;
    })
  );
}

/* 视图管理：space（太空）→ top（云顶）→ below（云层之下）/ titan（土卫六地表）
   space 和 top 之间用 canvas 淡入淡出；其余共用一张画布，
   中间用一次闪白遮住硬切。 */
/* space（太阳系）→ closeup（选中：太空近景）→ top（云顶）→ below（云层之下）/ titan（土卫六）
   前两层里的 space 用 canvas 透明度过渡；后面几层共用一张画布，用闪白遮住硬切。 */
let viewMode = 'space';
let hoverMoon = null; // 鼠标悬停在哪颗卫星上（悬停时冻结环视）
let moonFrom = 'top'; // 卫星支线是从哪一层进去的：'closeup' 或 'top'
let moonSel = null; // 近景层捏合选中的卫星：等张开手掌才真正进入
let viewSwitching = false;

const titanMoon = cardPlanet?.moons?.find((m) => m.hasSurface) ?? null;

function applyView(next) {
  // 换场景时着色器要编译，先别把这几十毫秒当成掉帧
  quality.grace(1.2);
  viewMode = next;
  // 太空→近景不闪白（用 canvas 透明度过渡），但把下一次层级切换的闪光颜色先备好
  setFlashTint(activePlanet?.id);
  moonSel = null;
  armedOnBody = false;
  if (next !== 'space' && next !== 'closeup') armed = false; // 进下一层要重新捏合解锁
  document.body.classList.toggle('surface', next !== 'space');
  document.body.classList.toggle('closeup', next === 'closeup' || next === 'planet');
  document.body.classList.toggle('top', next === 'top');
  document.body.classList.toggle('below', next === 'below' || next === 'under');
  document.body.classList.toggle('titan', next === 'titan');
  document.body.classList.toggle('ground', next === 'ground');
  document.body.classList.toggle('deep', next === 'deep');
  scene.skipRender = next !== 'space';

  // "返回"按钮只给支线（土卫六 / 卫星地表）
  const branch = next === 'titan' || (next === 'ground' && groundPinned);
  els.backBtn.hidden = !branch;
  if (els.moonCardBtn) {
    els.moonCardBtn.hidden = !branch;
    if (branch) {
      // 这一行在 groundMoon 赋值之前执行，所以直接按 groundKey 找，别读旧值
      const m = next === 'titan'
        ? titanMoon
        : (activePlanet?.moons ?? []).find((x) => x.id === groundKey) ?? groundMoon;
      els.moonCardBtn.textContent = `知识卡 · ${m?.name ?? '卫星'}`;
    }
  }
  if (next === 'titan') els.backBtn.textContent = moonFrom === 'closeup' ? '← 返回近景' : '← 返回云顶';
  if (next === 'ground' && groundPinned) els.backBtn.textContent = '← 返回近景';

  // 换层时把卫星资料卡收掉：地表上再点「卫星资料」才重新打开
  closeDossier();

  const isSaturn = activePlanet?.id === 'saturn';
  if (next !== 'ground') groundPinned = false;
  if (next !== 'deep' && els.specBadge) els.specBadge.hidden = true;

  if (next === 'closeup') {
    surface.resize();
    surface.activate();
    buildMarks([]); // 这一层看的是星球资料卡，不挂云顶标注
  } else if (next === 'planet') {
    const m = getCloseup();
    m.resize();
    m.activate();
    if (activePlanet) {
      m.setPlanet(activePlanet.id);
      m.setMoons(activePlanet.moons ?? []);
    }
    buildMarks([]);
  } else if (next === 'top') {
    if (isSaturn) {
      clouds.resize();
      clouds.activate();
      buildMarks(activePlanet?.surface?.marks ?? [], markCtx('近景'));
    } else if (CLOUD_CFG[activePlanet?.id]) {
      const d = getCloudDeck(activePlanet.id);
      d.resize();
      d.activate();
      buildMarks(activePlanet?.cloudTop?.marks ?? [], markCtx('云顶'));
      surface.resize(); // 云顶和近景共用画布，尺寸要一致
    }
  } else if (next === 'below') {
    below.resize();
    below.activate();
    buildMarks(activePlanet?.below?.marks ?? [], markCtx('云下'));
  } else if (next === 'under') {
    if (UNDER_CFG[activePlanet?.id]) {
      const u = getUnderCloud(activePlanet.id);
      u.resize();
      u.activate();
      buildMarks(activePlanet?.cloudBelow?.marks ?? [], markCtx('云下'));
      surface.resize();
    }
  } else if (next === 'deep') {
    const d = getDeep(activePlanet?.id);
    if (d) {
      d.resize();
      d.activate();
      buildMarks(activePlanet?.deep?.marks ?? [], markCtx('深处'));
      surface.resize();
    }
    if (els.specBadge) els.specBadge.hidden = false;
  } else if (next === 'ground') {
    // 从层链走进来的地表用当前行星自己的配置；卫星支线才保留 groundKey
    if (!groundPinned) groundKey = GROUND_CFG[activePlanet?.id] ? activePlanet.id : 'mercury';
    groundMoon = (activePlanet?.moons ?? []).find((m) => m.id === groundKey) ?? null;
    if (GROUND_CFG[groundKey]) {
      const g = getGround(groundKey);
      g.resize();
      g.activate();
      // 卫星支线挂这颗卫星自己的地表标注；行星地表才挂母星的标注。
      // 通用 GroundScene 只有 sky/haze/ground/far 四个锚点；旧数据里还留着
      // jupiter/vent/crater 这类语义锚点，按顺序落到四个可视位置，别让标注"有数据但全隐藏"。
      const GROUND_MARK_KEYS = ['sky', 'haze', 'ground', 'far'];
      const picked = groundPinned ? groundMoon?.surfaceMarks ?? [] : activePlanet?.ground?.marks ?? [];
      const normalized = picked.map((m, i) => (
        GROUND_MARK_KEYS.includes(m.anchor)
          ? m
          : { ...m, anchor: GROUND_MARK_KEYS[i % GROUND_MARK_KEYS.length] }
      ));
      // 卫星地表的每一条标注都能点开知识卡（带这一处的标签），
      // 已经挂了自己浮层的（火卫一「轨道」）保持原样。
      if (groundPinned) {
        for (let i = 0; i < normalized.length; i++) {
          if (!normalized[i].compare) {
            normalized[i] = { ...normalized[i], compare: 'moon', tag: '看资料' };
          }
        }
      }
      buildMarks(normalized, markCtx('地表'));
    }
  } else if (next === 'titan' && titanMoon) {
    titan.resize();
    titan.activate();
    // 土卫六地表同理：每条标注都能点开知识卡
    const titanMarks = (titanMoon.surfaceMarks ?? []).map((m) => (
      m.compare ? m : { ...m, compare: 'moon', tag: '看资料' }
    ));
    buildMarks(titanMarks, markCtx('地表'));
  }
  // 真实数据来源牌：任意 DEM 地表 / 地球 360° / 地球真实云图
  if (els.terrainBadge) {
    const hf = next === 'ground' && groundPinned ? GROUND_CFG[groundKey]?.heightfield : null;
    // 地球自己的地表才挂 360° 实景牌；从地球进月球时 groundPinned 为 true，不能误挂
    const isEarthPano = next === 'ground' && !groundPinned && groundKey === 'earth';
    const isEarthCloud = next === 'top' && activePlanet?.id === 'earth';
    els.terrainBadge.hidden = !(hf || isEarthPano || isEarthCloud);
    if (hf) {
      if (els.terrainBadgeTitle) els.terrainBadgeTitle.textContent = hf.sourceTitle ?? '实测地形 · NASA / USGS';
      if (els.terrainBadgeNote) els.terrainBadgeNote.textContent = hf.sourceNote ?? hf.credit ?? '';
    } else if (isEarthPano) {
      if (els.terrainBadgeTitle) els.terrainBadgeTitle.textContent = '实景 360° · Blender BlendedSkies Beach 1';
      if (els.terrainBadgeNote) els.terrainBadgeNote.textContent = 'CC0 / Sam Schad / Juris Graphix · 4K HDR → 4096×2048';
    } else if (isEarthCloud) {
      if (els.terrainBadgeTitle) els.terrainBadgeTitle.textContent = '真实云图 · NASA Blue Marble Clouds';
      if (els.terrainBadgeNote) els.terrainBadgeNote.textContent = '4096×2048 全球云量合成 · 3 层视差 · Solar System Scope CC BY 4.0';
    }
  }
  pulseTitle();
}

/** 每一层的中文名（"往下"按钮和标题共用） */
const LAYER_LABEL = { top: '云顶', below: '云下', under: '云下', ground: '地表', deep: '深处' };

/** 当前该用哪个场景做投影（卫星位置 / 标注） */
function activeScene() {
  const id = activePlanet?.id;
  if (viewMode === 'closeup') return surface;
  if (viewMode === 'planet') return closeupScene;
  if (viewMode === 'top') return id === 'saturn' ? clouds : cloudDecks.get(id) ?? null;
  if (viewMode === 'below') return below;
  if (viewMode === 'under') return underClouds.get(id) ?? null;
  if (viewMode === 'deep') return deepScenes.get(id) ?? null;
  if (viewMode === 'ground') return grounds.get(groundKey) ?? null;
  if (viewMode === 'titan') return titan;
  return null;
}

/* ---------------- 卫星入口 + 资料卡 ---------------- */

function buildSkyMoons(planet) {
  // 没有卫星的行星（水星、金星）要把上一颗行星的标签清掉，
  // 否则近景层会浮着土星那几颗卫星的名字
  if (!planet?.moons) {
    els.skyMoons.replaceChildren();
    return;
  }
  els.skyMoons.replaceChildren(
    ...planet.moons.map((m) => {
      const el = document.createElement('div');
      el.className = 'sky-moon hide';
      el.dataset.id = m.id;

      const name = document.createElement('span');
      name.className = 'sm-name';
      name.textContent = m.name;
      el.append(name);

      if (m.hasSurface) {
        const tag = document.createElement('span');
        tag.className = 'sm-tag';
        tag.textContent = '地表';
        el.append(tag);
      }

      el.addEventListener('click', (e) => {
        e.stopPropagation();
        openMoon(m);
      });
      el.addEventListener('mouseenter', () => {
        hoverMoon = m.id;
      });
      el.addEventListener('mouseleave', () => {
        if (hoverMoon === m.id) hoverMoon = null;
      });
      return el;
    })
  );
}

/* 名字贴在 3D 卫星圆盘旁边；准星靠近时亮起来 */
function updateSkyMoons(px, py) {
  const sc = activeScene();
  if (!sc || typeof sc.project !== 'function') {
    for (const el of els.skyMoons.children) el.classList.add('hide');
    return;
  }
  for (const el of els.skyMoons.children) {
    const p = sc.project('moon:' + el.dataset.id) ?? { visible: false };
    if (!p.visible) {
      el.classList.add('hide');
      continue;
    }
    el.classList.remove('hide');
    const near = Math.hypot(p.x - px, p.y - py) < 58;
    el.classList.toggle('near', near || hoverMoon === el.dataset.id);
    el.style.transform = `translate3d(${p.x + 22}px, ${p.y.toFixed(1)}px, 0) translateY(-50%)`;
  }
}

function moonNear(px, py, radius = 95) {
  const sc = activeScene();
  if (!sc || typeof sc.project !== 'function') return null;
  // 必须用"当前这颗行星"的卫星：cardPlanet 是加载时的快照（永远是土星）
  for (const m of activePlanet?.moons ?? cardPlanet?.moons ?? []) {
    const p = sc.project('moon:' + m.id) ?? { visible: false };
    if (p.visible && Math.hypot(p.x - px, p.y - py) < radius) return m;
  }
  return null;
}

function moonAt(px, py) {
  return moonNear(px, py, 95);
}

function openMoon(m) {
  // 记住是从哪一层点进去的，返回时回到那一层
  moonFrom = viewMode === 'closeup' ? 'closeup' : 'top';
  if (m.id === 'titan' && GROUND_CFG.titan) {
    // 土卫六不再走 titan.js 的程序化湖/沙丘，改用 Cassini RADAR 实测地形。
    groundKey = 'titan';
    groundPinned = true;
    groundStay = Math.max(1, scene.settledLevel);
    switchView('ground');
  } else if (m.hasSurface && GROUND_CFG[m.id]) {
    // 其余卫星地表走通用地表层
    groundKey = m.id;
    groundPinned = true;
    groundStay = Math.max(1, scene.settledLevel);
    switchView('ground');
  } else if (m.id === 'titan') {
    switchView('titan');
  } else {
    openDossier(m);
  }
}

function openDossier(m) {
  els.dossierEn.textContent = m.en;
  els.dossierName.textContent = m.name;
  els.dossierOne.textContent = m.one;
  // 每颗卫星的来源不一样：别再让月球顶着 Cassini-Huygens 的出处
  if (els.dossierSrc) {
    els.dossierSrc.textContent = m.id === 'titan'
      ? '数据：NASA NSSDCA 卫星事实表 / Cassini-Huygens'
      : '数据：NASA NSSDCA 卫星事实表 / IAU 行星命名';
  }
  els.dossierFacts.replaceChildren(
    ...m.facts.map(([k, v]) => {
      const row = document.createElement('div');
      const dt = document.createElement('dt');
      dt.textContent = k;
      const dd = document.createElement('dd');
      dd.textContent = v;
      row.append(dt, dd);
      return row;
    })
  );
  els.dossier.hidden = false;
}

function closeDossier() {
  if (els.dossier) els.dossier.hidden = true;
}

/* ---------------- 卫星知识卡 ----------------
   月球/火卫一这些地表以前只有静态标注，没有可打开的知识卡。
   现在：地表每一条标注都是「看资料」按钮，右上角也有「知识卡」，
   两边都打开同一张卡：真实直径条 + 这颗卫星的全部事实。 */
function moonDiameterKm(m) {
  // 优先用「直径」事实（月球写的是 3,475 km）；没有就半径 ×2。
  // 只取第一个数字，避免把「地球的 0.27 倍」里的 0.27 也拼进来。
  const fact = (m?.facts ?? []).find(([k]) => String(k).includes('直径'));
  const text = fact ? fact[1] : m?.radius;
  const match = String(text ?? '').match(/([\d,]+(?:\.\d+)?)/);
  if (!match) return 0;
  const v = parseFloat(match[1].replace(/,/g, ''));
  if (!Number.isFinite(v) || v <= 0) return 0;
  return fact ? v : v * 2;
}

function sizeText(pct) {
  if (pct >= 10) return pct.toFixed(1);
  if (pct >= 1) return pct.toFixed(1);
  if (pct >= 0.1) return pct.toFixed(2);
  return pct.toFixed(3);
}

function moonSizeRow(label, value, pct, cls = '') {
  const row = document.createElement('div');
  row.className = 'moon-size-row';

  const name = document.createElement('b');
  name.textContent = label;

  const track = document.createElement('span');
  track.className = 'moon-size-track';
  const fill = document.createElement('span');
  fill.className = `moon-size-fill ${cls}`.trim();
  // 真实比例：小卫星的条只有一两像素，别偷偷放大
  fill.style.width = `${Math.max(0.4, Math.min(100, pct))}%`;
  track.append(fill);

  const val = document.createElement('i');
  val.textContent = value;

  row.append(name, track, val);
  return row;
}

function buildMoonPanel(m) {
  if (!m) {
    els.moonCardEn.textContent = 'MOON FILE';
    els.moonCardTitle.textContent = '卫星知识卡';
    els.moonCardOne.textContent = '这颗卫星还没有资料。';
    if (els.moonFocus) {
      els.moonFocus.replaceChildren();
      els.moonFocus.hidden = true;
    }
    els.moonSize.replaceChildren();
    els.moonFacts.replaceChildren();
    els.moonCardNote.textContent = '数据来源：NASA NSSDCA 卫星事实表';
    return;
  }

  els.moonCardEn.textContent = `${m.en || 'MOON'} · 卫星档案`;
  els.moonCardTitle.textContent = m.name;
  els.moonCardOne.textContent = m.one || '';

  // 从地表某条标注点进来时，先把这一处的问题贴在卡片最上面
  if (els.moonFocus) {
    if (moonCardFocus?.label) {
      const key = document.createElement('span');
      key.className = 'mf-k';
      key.textContent = '标注';
      const label = document.createElement('b');
      label.textContent = moonCardFocus.label;
      const value = document.createElement('span');
      value.textContent = moonCardFocus.value || '';
      const kids = [key, label, value];
      // 这条标注自己的解释（planets.js 里的 detail），有就贴在下面
      const lines = Array.isArray(moonCardFocus.detail) ? moonCardFocus.detail : [];
      if (lines.length) {
        const d = document.createElement('span');
        d.className = 'mf-d';
        d.textContent = lines.join(' ');
        kids.push(d);
      }
      els.moonFocus.replaceChildren(...kids);
      els.moonFocus.hidden = false;
    } else {
      els.moonFocus.replaceChildren();
      els.moonFocus.hidden = true;
    }
  }

  const dia = moonDiameterKm(m);
  if (dia > 0) {
    const pct = (dia / EARTH_KM) * 100; // EARTH_KM = 12,756 km
    els.moonSize.replaceChildren(
      moonSizeRow(
        m.name,
        `${Math.round(dia).toLocaleString('en-US')} km · 地球的 ${sizeText(pct)}%`,
        pct
      ),
      moonSizeRow('地球', `${EARTH_KM.toLocaleString('en-US')} km · 100%`, 100, 'earth')
    );
  } else {
    els.moonSize.replaceChildren();
  }

  els.moonFacts.replaceChildren(
    ...(m.facts ?? []).map(([k, v]) => {
      const row = document.createElement('div');
      row.className = 'mf-row';
      const dt = document.createElement('dt');
      dt.textContent = k;
      const dd = document.createElement('dd');
      dd.textContent = v;
      row.append(dt, dd);
      return row;
    })
  );

  const parent = activePlanet?.name ? `绕${activePlanet.name}运行 · ` : '';
  els.moonCardNote.textContent =
    `${parent}直径对比按真实比例 · 数据来源：NASA NSSDCA 卫星事实表 / IAU 行星命名`;
}

function openMoonCard(m, focus = null) {
  moonModalTarget = m ?? (viewMode === 'titan' ? titanMoon : groundMoon);
  if (!moonModalTarget) return;
  moonCardFocus = focus;
  // 完整知识卡打开时先收起右侧小资料卡，免得背后叠一层
  closeDossier();
  openModal('moon');
}

/* 进入某一层时闪一下的颜色：按目标行星的大气色给，别让天王星/海王星
   也闪一层暖金色。键是 activePlanet?.id。 */
const FLASH_TINT = {
  saturn: ['rgba(255,246,228,0.98)', 'rgba(255,200,148,0.92)'],
  jupiter: ['rgba(255,244,222,0.98)', 'rgba(232,178,112,0.92)'],
  uranus: ['rgba(232,255,255,0.98)', 'rgba(126,214,224,0.92)'],
  neptune: ['rgba(226,236,255,0.98)', 'rgba(96,132,226,0.92)'],
  earth: ['rgba(238,248,255,0.98)', 'rgba(118,176,232,0.92)'],
  mars: ['rgba(255,232,214,0.98)', 'rgba(206,112,68,0.92)'],
  venus: ['rgba(255,246,214,0.98)', 'rgba(232,192,112,0.92)'],
  mercury: ['rgba(248,244,238,0.98)', 'rgba(172,146,126,0.92)'],
};

function setFlashTint(id) {
  const [a, b] = FLASH_TINT[id] ?? FLASH_TINT.saturn;
  els.flash.style.setProperty('--flash-a', a);
  els.flash.style.setProperty('--flash-b', b);
}

/** 每一层结束后短暂亮起的标题（层级切换的"场面"跟着一起变） */
function pulseTitle() {
  if (!els.titleblock) return;
  els.titleblock.classList.remove('pulse');
  // 强制 reflow，连续两次切层也能重新触发
  void els.titleblock.offsetWidth;
  els.titleblock.classList.add('pulse');
}

function switchView(next) {
  if (next === viewMode || viewSwitching) return;

  // 进出太空：让 canvas 的 opacity 过渡去做，不需要闪白
  if (viewMode === 'space' || next === 'space') {
    applyView(next);
    return;
  }

  // 共用画布的场景之间：闪一下再换
  viewSwitching = true;
  setFlashTint(activePlanet?.id);
  els.flash.classList.add('on');
  setTimeout(() => applyView(next), 300);
  setTimeout(() => {
    els.flash.classList.remove('on');
    viewSwitching = false;
  }, 760);
}

/* 知识标注跟着 3D 锚点走，环视时会一起移动 */
function updateMarks(sceneRef) {  for (const el of els.marks.children) {
    const p = sceneRef.project(el.dataset.anchor);
    if (!p.visible) {
      el.classList.add('hide');
      // 转到画面外时别让它还能被 Tab 到
      if (el.tagName === 'BUTTON') el.disabled = true;
      continue;
    }
    el.classList.remove('hide');
    if (el.tagName === 'BUTTON') el.disabled = false;
    el.classList.toggle('flip', p.x > view.w - 360); // 卡片加宽后，翻到左侧的提前量也要跟着加
    el.style.transform = `translate3d(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px, 0)`;
  }
}

/* 手势模式下没有 hover：准星靠近可点的标注时，卡片自己亮起来，
   否则用户永远不知道那张卡能捏。
   判断用的是"准星到卡片矩形的距离"，不是命中——提前亮，压上去就能捏。 */
function updateMarkAffordance() {
  if (!markRows.length) return;
  const px = cur.x * view.w;
  const py = cur.y * view.h;
  for (const row of markRows) {
    let near = false;
    if (!row.el.classList.contains('hide')) {
      const r = row.body.getBoundingClientRect();
      const dx = Math.max(r.left - px, 0, px - r.right);
      const dy = Math.max(r.top - py, 0, py - r.bottom);
      near = Math.hypot(dx, dy) < 64;
    }
    row.el.classList.toggle('near', near);
  }
}

/* 浮层开着时，准星靠近右上角的 × 也给它一圈高亮：
   手势模式下这是唯一"看得见"的目标。 */
function updateCloseAffordance() {
  if (!activeModal) return;
  const btn = modalEl(activeModal)?.querySelector('.cmp-close');
  if (!btn) return;
  const px = cur.x * view.w;
  const py = cur.y * view.h;
  const r = btn.getBoundingClientRect();
  const dx = Math.max(r.left - px, 0, px - r.right);
  const dy = Math.max(r.top - py, 0, py - r.bottom);
  btn.classList.toggle('near', Math.hypot(dx, dy) < 56);
}

/* ---------------- 三个动作 ---------------- */

/* 哪些行星"能进"：现在除土星（另有自己的四级流程）之外，另外七颗都有一层近景。
   留着这个集合是为了以后加新行星时的"还没做"提示。 */
const ENTERABLE = new Set(['saturn', 'mercury', 'venus', 'earth', 'mars', 'jupiter', 'uranus', 'neptune']);

function doSelect(source) {
  if (scene.settledLevel !== 0) return false;
  if (!overPlanet || !overPlanetId) {
    toast(source === 'mouse' ? '把准星放到一颗行星上再点' : '先把手掌移到行星上再捏合', 1800);
    return false;
  }
  if (!ENTERABLE.has(overPlanetId)) {
    const p = getPlanet(overPlanetId);
    toast(`${p ? p.name : '这颗行星'}还没做`, 2200);
    return false;
  }
  const p = getPlanet(overPlanetId);
  if (p) {
    activePlanet = p;
    buildCard(p);
    buildSkyMoons(p);
    if (viewMode !== 'space') applyView('space');
  }
  // 现在就排队合成那颗星的贴图：推进动画有 0.9 秒，等切过去时 1024 版基本已经好了
  closeupScene.preload(overPlanetId);
  scene.selectPlanet(overPlanetId);
  scene.goTo(1);
  return true;
}

function doOpen() {
  const lv = scene.settledLevel;
  if (lv < 1) return false;
  // 这颗行星往下有几层由 PLANET_LAYERS 决定
  const maxLv = viewChain(activePlanet?.id).length - 1;
  if (lv >= maxLv) return false;
  scene.goTo(lv + 1);
  return true;
}

function doBack() {
  const lv = scene.settledLevel;
  if (lv < 1) return false;
  scene.goTo(lv - 1);
  return true;
}

function gestureAction(pose) {
  // 知识点浮层是模态的：只认「五指聚拢」关闭，其他手势一律不生效。
  // 不用捏合：捏合就是打开浮层的那一下，手松开再捏很容易被判成"又点一次"，浮层刚开就关。
  if (activeModal) {
    if (pose === 'fist') {
      closeModal();
      cmdLockUntil = performance.now() + 500;
    }
    return;
  }

  // 卫星资料卡不是模态，但手势模式下没有指针、那个 × 点不到：也用五指聚拢关。
  // 和浮层一样，卡片开着时**其他手势一律不生效**（否则捏合会在卡片后面又选星/开浮层，
  // 看起来就像"随便一个手势都能把卡片弄没"）。鼠标模式不受影响。
  if (!els.dossier.hidden) {
    if (pose === 'fist') {
      closeDossier();
      cmdLockUntil = performance.now() + 500;
    }
    return;
  }

  /* 准星压在资料卡里某个可点的知识点行上时，捏合 = 打开对应浮层。
     鼠标模式下直接点那一行；这里给手势补同一个入口。 */
  if (pose === 'pinch' && compareRows.length && els.card.classList.contains('on')) {
    const px = cur.x * view.w;
    const py = cur.y * view.h;
    for (const row of compareRows) {
      const r = row.el.getBoundingClientRect();
      if (px >= r.left && px <= r.right && py >= r.top && py <= r.bottom) {
        openModal(row.kind);
        cmdLockUntil = performance.now() + 500;
        return;
      }
    }
  }

  /* 云顶 / 云下：准星压住可点的知识标注（目前只有「大气」）+ 捏合 */
  if (pose === 'pinch' && markRows.length) {
    const px = cur.x * view.w;
    const py = cur.y * view.h;
    for (const row of markRows) {
      if (row.el.classList.contains('hide')) continue;
      const r = row.body.getBoundingClientRect();
      if (px >= r.left && px <= r.right && py >= r.top && py <= r.bottom) {
        if (row.kind === 'moon') {
          // 手势捏合和鼠标点击走同一个入口，否则会丢掉「刚才点的是哪一处」
          openMoonCard(viewMode === 'titan' ? titanMoon : groundMoon, row.focus);
        } else if (row.kind === 'note') {
          openNote(row.mark, row.context);
        } else {
          openModal(row.kind);
        }
        cmdLockUntil = performance.now() + 500;
        return;
      }
    }
  }

  /* 土卫六地表：和其他层一样的闸门——
     先捏合解锁，再五指聚拢保持（准星上会显示百分比），才真的退回去。
     以前这里是一握拳就退，没有解锁、也没有进度反馈。 */
  if (viewMode === 'titan') {
    const now = performance.now();
    if (calibrating || !tracker.calib) return;
    if (now < cmdLockUntil) return;
    if (armed && now - armedAt > ARM_MS) armed = false;

    if (pose === 'pinch') {
      armed = true;
      armedAt = now;
      cmdLockUntil = now + 400;
      toast('已解锁：五指聚拢保持 = 返回' + (moonFrom === 'closeup' ? '近景' : '云顶'), 2200);
      return;
    }
    if (pose === 'fist' && armed) {
      armed = false;
      cmdLockUntil = now + 500;
      switchView(moonFrom);
      return;
    }
    return;
  }

  /* 云下 / 行星地表：和土卫六地表同一套闸门（解锁 → 聚拢保持 → 退回上一层） */
  if (viewMode === 'under' || viewMode === 'deep' || (viewMode === 'ground' && !groundPinned)) {
    const now = performance.now();
    if (calibrating || !tracker.calib) return;
    if (now < cmdLockUntil) return;
    if (armed && now - armedAt > ARM_MS) armed = false;
    const chain = viewChain(activePlanet?.id);
    const hasNext = scene.settledLevel < chain.length - 1;
    const nextName = LAYER_LABEL[chain[scene.settledLevel + 1]] ?? '下一层';

    if (pose === 'pinch') {
      armed = true;
      armedAt = now;
      cmdLockUntil = now + 400;
      toast(
        hasNext
          ? '已解锁：张开 = 进入' + nextName + '，聚拢保持 = 退回'
          : '已解锁：五指聚拢保持 = 退回上一层',
        2200
      );
      return;
    }
    /* 这里原来只有 pinch / fist，缺了 open ——
       提示写着"张开 = 继续往下"，代码里却没这个分支，所以怎么张都没反应。 */
    if (pose === 'open' && armed) {
      armed = false;
      cmdLockUntil = now + 700;
      if (hasNext && doOpen()) {
        toast('进入' + (activePlanet?.name ?? '') + ' · ' + nextName, 1400);
      } else {
        toast('已经是最后一层了：聚拢保持 = 退回', 1800);
      }
      return;
    }
    if (pose === 'fist' && armed) {
      armed = false;
      cmdLockUntil = now + 520;
      doBack();
      return;
    }
    return;
  }

  /* 卫星地表（支线）：聚拢 = 回到进入前的那一层 */
  if (viewMode === 'ground' && groundPinned) {
    const now = performance.now();
    if (calibrating || !tracker.calib) return;
    if (now < cmdLockUntil) return;
    if (armed && now - armedAt > ARM_MS) armed = false;
    if (pose === 'pinch') {
      armed = true;
      armedAt = now;
      cmdLockUntil = now + 400;
      toast('已解锁：五指聚拢保持 = 返回', 2200);
      return;
    }
    if (pose === 'fist' && armed) {
      armed = false;
      cmdLockUntil = now + 520;
      const chain = viewChain(activePlanet?.id);
      switchView(chain[Math.min(groundStay, chain.length - 1)]);
      return;
    }
    return;
  }

  /* 行星近景：流程和土星近景**完全一致**——
       捏合在卫星上 → 选中（张开手掌进入该卫星）
       捏合在星球上 → 直接进下一层
       捏合在空处   → 解锁；张开 = 进下一层，五指聚拢保持 = 退回太阳系
     以前这里 pinch 之后直接 return，所以"张开手掌"永远没反应。 */
  if (viewMode === 'planet') {
    const now = performance.now();
    if (calibrating || !tracker.calib) return;
    if (now < cmdLockUntil) return;
    if (armed && now - armedAt > ARM_MS) armed = false;
    const px = cur.x * view.w;
    const py = cur.y * view.h;
    const onPlanet = !!closeupScene?.hitTest(px, py).hit;
    const chain = viewChain(activePlanet?.id);
    const nextName = LAYER_LABEL[chain[2]] ?? '下一层';
    const hasNext = chain.length > 2;

    if (pose === 'pinch') {
      const m = moonNear(px, py, 82);
      if (m) {
        moonSel = m;
        armed = true;
        armedAt = now;
        cmdLockUntil = now + 400;
        toast('已选中 ' + m.name + '：张开手掌进入', 2200);
        return;
      }
      if (onPlanet) {
        // 落在星球上 = 选中（不直接进去，必须再张开手掌）
        moonSel = null;
        armed = true;
        armedOnBody = true;
        armedAt = now;
        cmdLockUntil = now + 450;
        toast('已选中' + (activePlanet?.name ?? '行星') + '：张开手掌进入' + nextName, 2200);
        return;
      }
      // 空白处 / 环上：既不选中也不解锁
      armed = false;
      armedOnBody = false;
      cmdLockUntil = now + 350;
      toast('准星要压在' + (activePlanet?.name ?? '行星') + '本体上再捏合（空白不算）', 2000);
      return;
    }

    if (pose === 'open' && armed) {
      if (moonSel) {
        const m = moonSel;
        moonSel = null;
        armed = false;
        armedOnBody = false;
        cmdLockUntil = now + 600;
        openMoon(m);
        return;
      }
      if (!armedOnBody) {
        armed = false;
        toast('先把手放在' + (activePlanet?.name ?? '行星') + '本体上捏合，再张开', 1800);
        return;
      }
      armed = false;
      armedOnBody = false;
      cmdLockUntil = now + 700;
      if (hasNext && doOpen()) {
        toast('进入' + (activePlanet?.name ?? '行星') + ' · ' + nextName, 1400);
      } else {
        toast('已经是最后一层了：五指聚拢保持 = 退回太阳系', 1800);
      }
      return;
    }

    if (pose === 'fist' && armed) {
      armed = false;
      cmdLockUntil = now + 520;
      scene.goTo(0);
      return;
    }
    return;
  }

  // 近景：捏合 = 选中（卫星 / 土星本体），张开手掌才真的进入
  if (viewMode === 'closeup' && pose === 'pinch') {
    const px = cur.x * view.w;
    const py = cur.y * view.h;
    const m = moonNear(px, py, 95);
    if (m) {
      moonSel = m;
      armed = true;
      armedOnBody = false;
      armedAt = performance.now();
      cmdLockUntil = performance.now() + 400;
      toast('已选中 ' + m.name + '：张开手掌进入', 2200);
      return;
    }
    if (surface.hitTest(px, py).hit) {
      // 落在本体上 = 选中（不直接进去，必须再张开手掌；手从画面里划过不会穿层）
      moonSel = null;
      armed = true;
      armedOnBody = true;
      armedAt = performance.now();
      cmdLockUntil = performance.now() + 450;
      toast('已选中土星：张开手掌进入下一层', 2200);
      return;
    }
    // 环上 / 空白处：既不选中也不解锁
    armed = false;
    armedOnBody = false;
    cmdLockUntil = performance.now() + 350;
    toast('准星要压在土星本体上再捏合（环上不算）', 2000);
    return;
  }

  // 近景：张开手掌 → 只有"刚在本体上捏合过"才往下钻
  if (viewMode === 'closeup' && pose === 'open' && armed && !moonSel) {
    if (!armedOnBody) {
      armed = false;
      toast('先把手放在土星本体上捏合，再张开', 1800);
      return;
    }
    armedOnBody = false;
    armed = false;
    cmdLockUntil = performance.now() + 700;
    if (!doOpen()) toast('已经是最后一层了', 1400);
    return;
  }

  // 近景：张开手掌 → 进入刚才选中的卫星
  if (viewMode === 'closeup' && pose === 'open' && armed && moonSel) {
    const m = moonSel;
    moonSel = null;
    armed = false;
    cmdLockUntil = performance.now() + 600;
    openMoon(m);
    return;
  }

  const now = performance.now();
  if (calibrating || !tracker.calib) return;
  if (now < cmdLockUntil) return;
  if (armed && now - armedAt > ARM_MS) armed = false;

  const lv = scene.settledLevel;
  if (lv < 0) return;

  if (pose === 'pinch') {
    if (lv === 0) {
      if (doSelect('hand')) {
        cmdLockUntil = now + 500;
        armed = false;
        toast('已选中' + (activePlanet ? activePlanet.name : '行星'), 1200);
      }
    } else {
      armed = true;
      armedAt = now;
      cmdLockUntil = now + 400;
      const chain = viewChain(activePlanet?.id);
      const canOpen = lv < chain.length - 1;
      toast(canOpen ? '已解锁：张开 = 继续往下，聚拢 = 退回' : '已解锁：聚拢 = 退回', 2000);
    }
    return;
  }

  if (!armed) return;

  let done = false;
  if (pose === 'open' && lv >= 1) done = doOpen();
  else if (pose === 'fist' && lv >= 1) done = doBack();
  if (!done) return;

  armed = false;
  cmdLockUntil = now + 500;
  toast(pose === 'open' ? '进入' + (activePlanet ? activePlanet.name : '行星') : '退回', 1000);
}

tracker.onMove = (nx, ny) => {
  if (mode !== 'hand') return;
  target.x = nx;
  target.y = ny;
  lastHandAt = performance.now();
};

tracker.onPose = (pose) => {
  if (mode !== 'hand') return;
  gestureAction(pose);
};

/* ---------------- 鼠标 / 键盘 ---------------- */

window.addEventListener('mousemove', (e) => {
  if (mode === 'hand' && performance.now() - lastHandAt < 1200) return;
  target.x = e.clientX / view.w;
  target.y = e.clientY / view.h;
});

window.addEventListener('pointerdown', (e) => {
  if (mode === 'hand') return;
  if (e.target.closest('button')) return;
  // 面板里的点击（画质一行、按钮）不触发场景动作
  if (e.target.closest('#panel')) return;
  // 资料卡上的点击不触发层级跳转
  if (e.target.closest('#dossier')) return;
  // 知识点浮层是模态的：点在它上面（背板）只负责关闭，别同时退回上一层
  if (e.target.closest('#compare, #density, #air, #ring, #inside, #wind, #orbit')) return;
  if (e.target.closest('.sky-moon')) return;

  // 土卫六地表 / 水星近景：任意点击 = 返回
  if (viewMode === 'titan') {
    switchView(moonFrom);
    return;
  }
  if (viewMode === 'planet') {
    if (closeupScene && closeupScene.hitTest(e.clientX, e.clientY).hit) {
      doOpen();
    } else {
      const chain = viewChain(activePlanet?.id);
      const nextName = LAYER_LABEL[chain[2]] ?? '下一层';
      toast('点星球 = 进入' + nextName + '　｜　右键 / Esc = 退回太阳系', 1900);
    }
    return;
  }
  // 云下 / 行星地表：点空白 = 退回（和近景的"点星球才进去"区分开）
  if (viewMode === 'under' || viewMode === 'deep') {
    const chain = viewChain(activePlanet?.id);
    const lv = scene.settledLevel;
    // 云下还有"深处"时，点空白也是往下走；到底了才退回
    if (lv < chain.length - 1) doOpen();
    else doBack();
  }
  if (viewMode === 'ground') {
    if (groundPinned) {
      const chain = viewChain(activePlanet?.id);
      switchView(chain[Math.min(groundStay, chain.length - 1)]);
    } else {
      doBack();
    }
    return;
  }
  if (viewMode === 'top' && activePlanet?.id !== 'saturn') {
    // 其它行星的云顶：点空白 = 往下钻 / 再点 = 退回
    const lv = scene.settledLevel;
    if (lv < viewChain(activePlanet?.id).length - 1) doOpen();
    else doBack();
    return;
  }

  // 近景层：先看是不是点在卫星上，再看是不是点在土星本体上（点空白不动作）
  if (viewMode === 'closeup') {
    const m = moonAt(e.clientX, e.clientY);
    if (m) {
      openMoon(m);
      return;
    }
    if (surface.hitTest(e.clientX, e.clientY).hit) doOpen();
    else toast('点土星本体 = 进入　｜　点卫星名 = 查看卫星', 1800);
    return;
  }

  const now = performance.now();
  if (now < cmdLockUntil) return;

  let done = false;
  if (e.button === 2) done = doBack();
  else if (e.button === 0) {
    const lv = scene.settledLevel;
    if (lv === 0) done = doSelect('mouse');
    else if (lv === 1 || lv === 2) done = doOpen();
    else done = doBack();
  }
  if (done) cmdLockUntil = now + 500;
});

window.addEventListener('contextmenu', (e) => e.preventDefault());

window.addEventListener('keydown', (e) => {
  // 焦点在按钮上（例如「对比地球」）时，Enter / 空格交给按钮自己处理，
  // 否则会同时触发下面的场景动作，点一下等于干了两件事
  if (e.key !== 'Escape' && e.target?.closest?.('button')) return;

  const step = 0.02;
  if (e.key === 'ArrowLeft') target.x -= step;
  else if (e.key === 'ArrowRight') target.x += step;
  else if (e.key === 'ArrowUp') target.y -= step;
  else if (e.key === 'ArrowDown') target.y += step;
  else if (e.key === ' ' || e.key === 'Enter') {
    e.preventDefault();
    const lv = scene.settledLevel;
    if (lv === 0) doSelect('mouse');
    else doOpen();
  } else if (e.key === 'Escape' || e.key === 'Backspace') {
    e.preventDefault();
    if (activeModal) closeModal();
    else if (viewMode === 'titan') switchView(moonFrom);
    else if (viewMode === 'ground' && groundPinned) {
      const chain = viewChain(activePlanet?.id);
      switchView(chain[Math.min(groundStay, chain.length - 1)]);
    } else if (!els.dossier.hidden) closeDossier();
    else doBack();
  } else if (e.key === 'q' || e.key === 'Q') {
    quality.cycle();
    return;
  } else return;
  target.x = Math.min(1, Math.max(0, target.x));
  target.y = Math.min(1, Math.max(0, target.y));
});

/* ---------------- 校准 ---------------- */

const CALIB_STEPS = [
  { key: 'open', label: '张开手掌', hint: '五指自然张开、彼此分开一点，手掌对着摄像头' },
  { key: 'pinch', label: '捏合', hint: '食指和拇指捏在一起，其余手指自然张开' },
  { key: 'fist', label: '五指聚拢', hint: '五个指尖收拢到一处' },
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** 一组特征样本的平均离散度：手在动 → 数值大 */
function rawSpread(frames) {
  if (!frames.length) return 0;
  const dim = frames[0].length;
  const mean = new Array(dim).fill(0);
  for (const f of frames) for (let i = 0; i < dim; i++) mean[i] += f[i] / frames.length;
  let s = 0;
  for (const f of frames) {
    let d = 0;
    for (let i = 0; i < dim; i++) d += (f[i] - mean[i]) ** 2;
    s += Math.sqrt(d);
  }
  return s / frames.length;
}

async function waitHand(timeoutMs) {
  const t0 = performance.now();
  while (performance.now() - t0 < timeoutMs) {
    if (tracker.visible) return true;
    await sleep(100);
  }
  return false;
}

function countdown(ms, onProgress) {
  return new Promise((resolve) => {
    const t0 = performance.now();
    const step = () => {
      const p = Math.min(1, (performance.now() - t0) / ms);
      onProgress(p);
      if (p < 1) requestAnimationFrame(step);
      else resolve();
    };
    requestAnimationFrame(step);
  });
}

function loadCalibration() {
  try {
    const raw = localStorage.getItem(CALIB_KEY);
    if (!raw) return null;
    const c = JSON.parse(raw);
    if (!c?.centroids?.open || !c?.centroids?.pinch || !c?.centroids?.fist) return null;
    return c;
  } catch {
    return null;
  }
}

async function runCalibration() {
  if (calibrating) return false;
  calibrating = true;
  armed = false;
  els.calib.hidden = false;

  const samples = {};

  for (let i = 0; i < CALIB_STEPS.length; i++) {
    const s = CALIB_STEPS[i];
    let done = false;

    for (let attempt = 0; attempt < 2 && !done; attempt++) {
      els.calibStep.textContent = `${i + 1} / ${CALIB_STEPS.length}`;
      els.calibTitle.textContent = s.label;
      els.calibHint.textContent = s.hint;
      els.calibFill.style.width = '0%';
      els.calibStatus.textContent = attempt > 0 ? '这次没收到，再来一次…' : '把手放进画面里…';

      if (!(await waitHand(6000))) {
        els.calibStatus.textContent = '一直没检测到手，检查光线和摄像头';
        continue;
      }

      els.calibStatus.textContent = '手保持稳定，准备采样…';
      // 先把上一个姿势的残留甩掉：手摆稳再开始采，避免把"上一个手势"录进去
      await sleep(700);
      if (!tracker.visible || !tracker.inFrame) {
        els.calibStatus.textContent = '手要完整放进画面中间';
        continue;
      }

      els.calibStatus.textContent = '保持住…';
      tracker.beginCapture();
      await countdown(1400, (p) => {
        els.calibFill.style.width = `${(p * 100).toFixed(0)}%`;
      });
      const frames = tracker.endCapture();

      if (frames.length < 10) {
        els.calibStatus.textContent = `只收到 ${frames.length} 帧，手可能出画了`;
        await sleep(700);
        continue;
      }
      // 采样期间抖动太大 = 手在动，这一遍作废（否则会把"上一个姿势"录进去）
      const sp = rawSpread(frames);
      if (sp > 0.45) {
        els.calibStatus.textContent = `这一步手在动（抖动 ${sp.toFixed(2)}），保持不动再来`;
        await sleep(800);
        continue;
      }
      samples[s.key] = frames;
      done = true;
    }

    if (!done) {
      els.calib.hidden = true;
      calibrating = false;
      toast('校准没成功，先用鼠标吧', 3200);
      setMode('mouse');
      return false;
    }
    await sleep(350);
  }

  const calib = buildCalibration(samples);
  if (!calib) {
    els.calib.hidden = true;
    calibrating = false;
    toast('校准数据不足，再来一次', 3000);
    return false;
  }

  try {
    localStorage.setItem(CALIB_KEY, JSON.stringify(calib));
  } catch {
    /* 隐私模式下写不了，忽略 */
  }

  tracker.setCalibration(calib);
  els.calib.hidden = true;
  calibrating = false;
  toast('校准完成，可以开始了', 2400);
  return true;
}

els.calibSkip.addEventListener('click', () => {
  els.calib.hidden = true;
  calibrating = false;
  setMode('mouse');
});

els.recalibBtn.addEventListener('click', () => runCalibration());

/* ---------------- 开场 ---------------- */

async function startHand() {
  setMode('hand');

  if (!tracker.running) {
    tracker.prefetch();
    try {
      await tracker.start();
    } catch (err) {
      console.error(err);
      tracker.cancel();          // 失败时把摄像头关掉，别让指示灯亮着
      stopModelStatus();
      els.camOff.hidden = false;
      els.camTag.textContent = '—';
      els.camTag.classList.remove('live');
      document.documentElement.dataset.cam = 'error';
      setMode('mouse');
      toast(`摄像头/模型启动失败：${err?.message || err}　先用鼠标试试`, 4200);
      showError(`[camera] ${err?.message || err}`);
      return false;
    }
  }

  // 走到这里模型已就绪（tracker.onState('ready') 已经把界面切到 LIVE）
  els.camOff.hidden = true;
  els.camTag.textContent = 'LIVE';
  els.camTag.classList.add('live');
  stopModelStatus();

  // 等待期间用户已经切回鼠标：模型留着，等他再切回手势模式时再校准
  if (mode !== 'hand') return true;

  if (!tracker.calib) {
    const saved = loadCalibration();
    if (saved) {
      tracker.setCalibration(saved);
      toast('已载入上次的校准，想重来点「重新校准」', 2600);
    } else {
      await runCalibration();
    }
  }
  return true;
}

els.startCam.addEventListener('click', async () => {
  els.startCam.disabled = true;
  els.startCam.textContent = '正在启动摄像头…';
  els.intro.classList.add('gone');
  const ok = await startHand();
  if (!ok) {
    els.startCam.disabled = false;
    els.startCam.textContent = '开启摄像头并校准';
  }
});

els.startMouse.addEventListener('click', () => {
  els.intro.classList.add('gone');
  setMode('mouse');
  toast('鼠标：点选行星 → 再点放大 → 右键退回', 3000);
});

els.modeBtn.addEventListener('click', async () => {
  if (mode === 'mouse') await startHand();
  else setMode('mouse');
});

els.dossierClose.addEventListener('click', (e) => {
  e.stopPropagation();
  closeDossier();
});

els.backBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  // 卫星地表返回进入前那一层（近景或云顶），别再一律回云顶
  if (viewMode === 'ground' && groundPinned) {
    const chain = viewChain(activePlanet?.id);
    switchView(chain[Math.min(groundStay, chain.length - 1)]);
  } else if (viewMode === 'titan') {
    switchView(moonFrom);
  } else {
    switchView('top');
  }
});

els.moonCardBtn?.addEventListener('click', (e) => {
  e.stopPropagation();
  const m = viewMode === 'titan' ? titanMoon : groundMoon;
  if (m) openMoonCard(m);
});

/* ---------------- 主循环 ---------------- */

let lastFrame = performance.now();
let fpsAcc = 0;
let fpsFrames = 0;

function tick(now) {
  requestAnimationFrame(tick);

  const rawDt = Math.min((now - lastFrame) / 1000, 0.5); // 画质统计用真实帧间隔
  const dt = Math.min(rawDt, 0.05);
  lastFrame = now;
  quality.sample(rawDt);

  const handAlive = mode === 'hand' && performance.now() - lastHandAt < 1200;
  if (mode === 'hand' && !tracker.visible) armed = false;

  const speed = handAlive ? 13 : 30;
  const k = 1 - Math.exp(-dt * speed);
  cur.x += (target.x - cur.x) * k;
  cur.y += (target.y - cur.y) * k;

  const px = cur.x * view.w;
  const py = cur.y * view.h;

  scene.hover = scene.settledLevel === 0 && overPlanet;
  // 等级 → 视图：
  //   p < 1  太阳系
  //   p ≈ 1  近景（太空看土星，卫星从这里进）
  //   p ≈ 2  云顶
  //   p ≈ 3  云层之下
  /* 视图链驱动：chain[0] = 太阳系，chain[1] = 近景，之后是各行星自己的层 */
  const chain = viewChain(activePlanet?.id);
  const topLevel = chain.length - 1;
  const tLevel = Math.max(0, Math.min(topLevel, Math.round(scene.targetP)));
  let wantView = 'space';
  if (tLevel >= 1) {
    // 上行时 p 走到"差一点到"才切，画面不会提前跳；下行时按 p 回退
    const thresh = tLevel === 1 ? 0.55 : tLevel - 0.28;
    wantView = scene.p > thresh ? chain[tLevel] : chain[tLevel - 1];
  }

  /* 支线（土卫六 / 卫星地表）是手动进的：只有"层级真的变了"才把视图顶回去，
     否则刚点进去那一帧就会被切走（表现就是"点不进去"）。 */
  if (viewMode === 'titan') {
    const stayLevel = moonFrom === 'closeup' ? 1 : 2;
    if (scene.targetP !== stayLevel) {
      switchView(scene.targetP >= 2 ? chain[Math.min(2, topLevel)] : scene.targetP >= 1 ? chain[1] : 'space');
    }
  } else if (viewMode === 'ground' && groundPinned) {
    if (scene.targetP !== groundStay) switchView(chain[Math.min(groundStay, topLevel)]);
  } else {
    switchView(wantView);
  }
  scene.update(dt);

  if (viewMode === 'closeup') {
    // 近景层：准星靠近卫星时冻结环视
    const overMoon = moonNear(px, py, 95);
    if (hoverMoon || overMoon) surface.holdLook();
    else surface.look(cur.x, cur.y);
    surface.update(dt);
    updateSkyMoons(px, py);
  } else if (viewMode === 'top') {
    const isSaturn = activePlanet?.id === 'saturn';
    const sc = isSaturn ? clouds : activeScene();
    if (sc) {
      const overMoon = moonNear(px, py, 95);
      if (hoverMoon || overMoon) sc.holdLook();
      else sc.look(cur.x, cur.y);
      sc.update(dt);
      updateMarks(sc);
      updateSkyMoons(px, py);
    }
  } else if (viewMode === 'below') {
    below.look(cur.x, cur.y);
    below.update(dt);
    updateMarks(below);
  } else if (viewMode === 'planet') {
    // 近景层：准星靠近卫星时冻结环视
    const overMoon = moonNear(px, py, 95);
    if (hoverMoon || overMoon) getCloseup().holdLook();
    else getCloseup().look(cur.x, cur.y);
    getCloseup().update(dt);
    updateSkyMoons(px, py);
  } else if (viewMode === 'deep') {
    const d = deepScenes.get(activePlanet?.id);
    if (d) {
      d.look(cur.x, cur.y);
      d.update(dt);
      updateMarks(d);
    }
  } else if (viewMode === 'under') {
    const u = activeScene();
    if (u) {
      u.look(cur.x, cur.y);
      u.update(dt);
      updateMarks(u);
    }
  } else if (viewMode === 'ground') {
    const g = activeScene();
    if (g) {
      g.look(cur.x, cur.y);
      g.update(dt);
      updateMarks(g);
    }
  } else if (viewMode === 'titan') {
    titan.look(cur.x, cur.y);
    titan.update(dt);
    updateMarks(titan);
  }

  updateMarkAffordance();
  updateCloseAffordance();

  const probe = scene.pickPlanet(px, py);
  overPlanet = !!probe.hit && scene.settledLevel === 0;
  overPlanetId = overPlanet ? probe.id : null;
  overPlanetName = overPlanetId ? (getPlanet(overPlanetId)?.name ?? null) : null;
  const overCloseupTarget =
    (viewMode === 'closeup' && surface.hitTest(px, py).hit) ||
    (viewMode === 'planet' && !!closeupScene && closeupScene.hitTest(px, py).hit);

  const lv = scene.settledLevel;
  syncCard(lv);

  // 准星
  const reticleOn = mode !== 'none';
  els.reticle.classList.toggle('off', !reticleOn);
  els.reticle.classList.toggle('lost', mode === 'hand' && !handAlive);
  els.reticle.style.transform = `translate3d(${px.toFixed(1)}px, ${py.toFixed(1)}px, 0)`;
  els.reticle.classList.toggle('hot', overPlanet || overCloseupTarget);
  els.reticle.classList.toggle('armed', armed && mode === 'hand');

  // 握拳退回要按住；浮层/卫星资料卡打开时也靠它关闭，所以这几种状态都要给进度反馈
  const holdP =
    mode === 'hand' && (armed || activeModal || !els.dossier.hidden) && tracker.candidate === 'fist'
      ? tracker.candidateProgress
      : 0;
  els.reticle.classList.toggle('holding', holdP > 0.03);
  els.retTag.textContent =
    holdP > 0.03
      ? `保持 ${Math.round(holdP * 100)}%`
      : (activeModal || !els.dossier.hidden) && mode === 'hand'
        ? '五指聚拢关闭'
        : armed && mode === 'hand'
          ? '已解锁'
          : overPlanet
            ? '捏合选中'
            : '';

  // 标题
  /* 标题：按"当前视图在层链里的位置"取名，不再写死土星 */
  const LAYER_TITLE = {
    top: ['云顶', 'CLOUD TOPS'],
    below: ['云下', 'UNDER THE CLOUDS'],
    under: ['云下', 'UNDER THE CLOUDS'],
    deep: ['深处', 'DEEP INTERIOR'],
    ground: ['地表', 'SURFACE'],
  };
  let t;
  if (viewMode === 'titan') {
    t = ['土卫六 · 地表', 'TITAN SURFACE'];
  } else if (viewMode === 'ground' && groundPinned) {
    const mm = (activePlanet?.moons ?? []).find((x) => x.id === groundKey);
    t = [(mm?.name ?? '卫星') + ' · 地表', (mm?.en ?? 'MOON') + ' SURFACE'];
  } else {
    const curChain = viewChain(activePlanet?.id);
    const rawLv = lv >= 0 ? lv : Math.round(scene.p);
    const level = Math.max(0, Math.min(curChain.length - 1, rawLv));
    const view = curChain[level];
    const pName = activePlanet?.name ?? '太阳系';
    const pEn = activePlanet?.en ?? '';
    if (level === 0) t = ['太阳系', 'SOLAR SYSTEM'];
    else if (level === 1) t = [pName + ' · 近景', pEn + ' CLOSE-UP'];
    else {
      const lt = LAYER_TITLE[view] ?? ['近景', 'CLOSE-UP'];
      t = [pName + ' · ' + lt[0], lt[1]];
    }
  }
  if (els.titleName.textContent !== t[0]) {
    els.titleName.textContent = t[0];
    els.titleEn.textContent = t[1];
  }
  els.titleName.classList.toggle('hot', lv >= 1);

  // 大小比例开关只在太阳系那一层有意义，进到土星里就收起来
  const hideScale = !(viewMode === 'space' && lv === 0);
  if (els.scaleSwitch.hidden !== hideScale) els.scaleSwitch.hidden = hideScale;

  // 提示
  if (viewMode === 'planet') {
    // 近景层的提示必须点名"进入哪一层"，不然用户找不到往下的入口
    const nextName = LAYER_LABEL[viewChain(activePlanet?.id)[2]] ?? '下一层';
    setHint(
      mode === 'hand'
        ? armed
          ? '捏合 / 张开 = 进入' + nextName + '　｜　五指聚拢保持 = 退回太阳系'
          : '准星压在星球上捏合 = 进入' + nextName
        : '点星球 = 进入' + nextName + '　｜　点卫星名 = 查看　｜　右键 / Esc = 退回'
    );
  } else if (viewMode === 'titan') {
    setHint(
      mode === 'hand'
        ? '移动手掌 = 环视　｜　捏合解锁 → 五指聚拢保持 = 返回'
        : '移动准星 = 环视　｜　点击 / 右键 / Esc = 返回'
    );
  } else if (mode === 'hand') {
    const hChain = viewChain(activePlanet?.id);
    const hMax = hChain.length - 1;
    if (lv === 0)
      setHint(
        !overPlanet
          ? '移动手掌，把准星对准一颗行星'
          : ENTERABLE.has(overPlanetId)
            ? '捏合 → 选中' + (overPlanetName ?? '行星')
            : '这颗还没做'
      );
    else if (viewMode === 'ground' && groundPinned)
      setHint(armed ? '移动手掌 = 环视　｜　五指聚拢保持 = 返回' : '先捏合一下 → 解锁返回');
    else if (lv === 1) {
      const nextName = LAYER_LABEL[viewChain(activePlanet?.id)[2]] ?? '下一层';
      setHint(
        armed
          ? '张开手掌 = 进入' + nextName + '　｜　五指聚拢保持 = 退回'
          : '捏合土星本体 = 选中　｜　张开手掌 = 进入' + nextName
      );
    }
    else if (lv < hMax) {
      const nn = LAYER_LABEL[viewChain(activePlanet?.id)[lv + 1]] ?? '下一层';
      setHint(armed ? '张开 = 进入' + nn + '　｜　五指聚拢保持 = 退回' : '先捏合一下 → 解锁');
    }
    else setHint(armed ? '移动手掌 = 环视　｜　五指聚拢保持 = 退回' : '先捏合一下 → 解锁退回（移动手掌可环视）');
  } else {
    const hChainM = viewChain(activePlanet?.id);
    const hMax = hChainM.length - 1;
    if (lv === 0)
      setHint(
        !overPlanet
          ? '移动准星，对准一颗行星'
          : ENTERABLE.has(overPlanetId)
            ? '点击 → 选中' + (overPlanetName ?? '行星')
            : '这颗还没做'
      );
    else if (viewMode === 'ground' && groundPinned) setHint('移动准星 = 环视　｜　点击 / 右键 / Esc = 返回');
    else if (lv === 1) {
      const nextName = LAYER_LABEL[viewChain(activePlanet?.id)[2]] ?? '下一层';
      setHint('点星球 = 进入' + nextName + '　｜　点卫星名 = 查看卫星　｜　右键 / Esc = 退回');
    }
    else if (lv < hMax) {
      const nn = LAYER_LABEL[viewChain(activePlanet?.id)[lv + 1]] ?? '下一层';
      setHint('点空白 = 进入' + nn + '　｜　右键 / Esc = 退回');
    }
    else setHint('移动准星 = 环视　｜　点击 / 右键 / Esc = 退回');
  }
  els.hintbar.classList.toggle('hot', overPlanet || armed);

  // 手贴边时优先提示挪回画面中间（关节点残缺，判定不可信）
  if (mode === 'hand' && tracker.visible && !tracker.inFrame) setHint('手往画面中间挪，别贴边');

  // 面板
  if (mode === 'hand') {
    const label = tracker.poseLabel;
    if (els.gPose.textContent !== label) els.gPose.textContent = label;

    const m = tracker.match;
    const mTxt =
      tracker.calib && tracker.visible && Number.isFinite(m.d1)
        ? `${m.d1.toFixed(2)} / ${m.d2.toFixed(2)}`
        : '—';
    if (els.gMatch.textContent !== mTxt) els.gMatch.textContent = mTxt;
  }

  fpsAcc += dt;
  fpsFrames++;
  if (fpsAcc >= 0.5) {
    els.fps.textContent = Math.round(fpsFrames / fpsAcc);
    fpsAcc = 0;
    fpsFrames = 0;
  }

  if (!firstFrameDone) {
    firstFrameDone = true;
    document.documentElement.dataset.ready = '1';
  }
}

requestAnimationFrame(tick);

/* ---------------- 调试参数 ----------------
   ?auto=mouse   跳过开场，直接鼠标模式
   ?auto=hand    跳过开场，直接连摄像头（没校准会走校准流程）
   ?level=1|2|3  直接跳到这颗行星的第几层
   ?ground=io    直接进某颗卫星的地表（月球 / 木卫一 / 木卫二 / 海卫一）
   ?nocalib=1    不弹校准
   ?static=1     关掉所有过渡（无头截图用）
------------------------------------------------ */
{
  const params = new URLSearchParams(location.search);
  if (params.get('static') === '1') {
    document.documentElement.classList.add('no-anim');
  }

  // 画质：默认自动；?quality=high|mid|low 锁档（优先级最高）；?static=1（截图）默认锁高，保证出图一致
  const qp = params.get('quality');
  if (qp === 'auto') quality.unlock('auto');
  else if (qp === 'high' || qp === 'mid' || qp === 'low') quality.lock(qp, 'url');
  else if (params.get('static') === '1') quality.lock('high', 'static');

  const auto = params.get('auto');
  if (auto !== null && auto !== '0') {
    els.intro.style.display = 'none';
    if (auto === 'hand') startHand();
    else setMode('mouse');
  }

  // 直接进某颗行星（截图 / 调试用）：?planet=venus
  const wantPlanet = params.get('planet');
  if (wantPlanet && (PLANET_SETUP[wantPlanet] || wantPlanet === 'saturn')) {
    activePlanet = getPlanet(wantPlanet) ?? activePlanet;
    if (activePlanet) {
      buildCard(activePlanet);
      buildSkyMoons(activePlanet);
    }
    if (wantPlanet !== 'saturn') closeupScene.preload(wantPlanet);
    const enterPlanet = () => {
      scene.selectPlanet(wantPlanet);
      scene.goTo(1);
      scene.p = 1;
      scene.targetP = 1;
    };
    setTimeout(enterPlanet, 500);
    // 有些行星（土星是初始选中那颗）在 selectPlanet 里会重排机位，5 秒后再补一次
    setTimeout(() => {
      if (scene.settledLevel < 1) enterPlanet();
    }, 1600);
  }

  /* ?level=N 跳到这颗行星的第 N 层（1 近景 / 2 云顶或地表 / 3 最里层）。
     必须放在 ?planet 之后：先定行星，才知道它有几层。 */
  const wantLevel = Number(params.get('level'));
  if (wantLevel >= 1) {
    const maxLv = viewChain(activePlanet?.id).length - 1;
    const lv = Math.min(wantLevel, maxLv);
    setTimeout(() => {
      scene.goTo(lv);
      scene.p = lv;
      scene.targetP = lv;
    }, 700);
  }

  // 直接进某颗卫星 / 行星的地表（截图 / 调试用）：?ground=io / ?ground=mars
  const wantGround = params.get('ground');
  if (wantGround && GROUND_CFG[wantGround]) {
    // 找到它属于哪颗行星（卫星地表要先把那颗行星的层级推到近景，支线才站得住）
    const owner = PLANET_LIST.find((pl) => (pl.moons ?? []).some((m) => m.id === wantGround));
    const planetId = owner?.id ?? (PLANET_SETUP[wantGround] ? wantGround : null);
    setTimeout(() => {
      if (planetId && planetId !== activePlanet?.id) {
        activePlanet = getPlanet(planetId) ?? activePlanet;
        if (activePlanet) { buildCard(activePlanet); buildSkyMoons(activePlanet); }
        scene.selectPlanet(planetId);
      }
      // 卫星地表：层级停在近景（1），靠 groundPinned 站住
      // 行星自己的地表：层级要真的推到那一层，否则主循环会把视图顶回去
      const isMoon = !!(owner && owner.id !== wantGround);
      const chain = viewChain(planetId ?? activePlanet?.id);
      const groundLevel = isMoon ? 1 : Math.max(2, chain.indexOf('ground'));
      scene.goTo(groundLevel);
      scene.p = groundLevel;
      scene.targetP = groundLevel;
      groundKey = wantGround;
      groundPinned = isMoon;
      groundStay = groundLevel;
      switchView('ground');
    }, 900);
  }

  if (params.get('nocalib') === '1') {
    els.calib.hidden = true;
    calibrating = true; // 阻止手势动作
  }

  // 直接开真实大小比例（截图 / 调试用）
  if (params.get('scale') === 'true') setScaleScheme('true');

  // 直接进土卫六地表（截图 / 调试用）：现在走 Cassini RADAR 通用地表
  if (params.get('moon') === 'titan') {
    setTimeout(() => {
      scene.goTo(2);
      scene.p = 2;
      scene.targetP = 2;
    }, 500);
    setTimeout(() => {
      groundKey = 'titan';
      groundPinned = true;
      groundStay = 2;
      switchView('ground');
    }, 1600);
  }
}

// 开场读文案这几秒，先把手部模型预取进浏览器缓存（省掉首次点击时的一大段等待）
window.setTimeout(() => {
  try {
    const conn = navigator.connection;
    if (conn && /(^|-)2g$/.test(conn.effectiveType || '')) return;
    if (!els.intro.classList.contains('gone')) tracker.prefetch();
  } catch (e) { /* 忽略 */ }
}, 4000);
