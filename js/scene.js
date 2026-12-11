import * as THREE from 'three';
import { createPlanetMaterial } from './planetmat.js';

/* ============================================================
   土星 · 手势演示 —— 3D 场景
   星空、太阳、示意轨道、八大行星（示意大小/颜色）
   只有土星可操作；其余行星仅展示。
   ============================================================ */

export const CONFIG = {
  fov: 45,
  saturnRadius: 0.62,
  focusDistance: 8.6,   // 选中后土星到相机的距离
  closeDistance: 3.0,   // 打开后相机推进到离土星多近
  duration: 0.9,        // 走完一级用的秒数
};

/* 太阳系布局：半径、大小、颜色都是示意值，不是真实比例。
   土星放在第 6 条轨道（9.0），和 homePos 里的 9.0 对应。
   tilt = 自转轴倾角（弧度），按真实值给：天王星几乎躺着转，金星是倒着转的。
   radiusKm = 真实半径，用来算「真实大小」模式下的比例（太阳半径 = 1）。 */
const ORBIT_RADII = [2.2, 3.1, 4.1, 5.2, 6.5, 9.0, 10.8, 12.6];
const SATURN_ORBIT_INDEX = 5;
const SUN_RADIUS_KM = 696000;

/* 「真实大小」模式：
   以土星为基准（它在这张图里的半径不变，CONFIG.saturnRadius），
   其他行星按真实半径 / 土星半径缩放。太阳比土星大 11.9 倍，
   真按比例画会把内圈轨道整个吞掉，所以太阳仍按示意大小画。
   副作用是真实比例下水星、火星只有 1~2 像素，最小的托底到 2 像素左右，
   这个托底会在界面文字里说明，不假装是纯比例。 */
const SATURN_RADIUS_KM = 58232;
const TRUE_SIZE_FLOOR = 0.036;

const PLANETS = [
  { key: 'mercury', r: 2.2, size: 0.26, radiusKm: 2439.7, color: '#8f877d', kind: 'rock', angle: 0.5, spin: 0.05, tilt: 0.001 },
  { key: 'venus', r: 3.1, size: 0.40, radiusKm: 6051.8, color: '#d7b98a', kind: 'venus', angle: 2.1, spin: 0.02, tilt: 3.09 },
  { key: 'earth', r: 4.1, size: 0.42, radiusKm: 6371, color: '#1e4f8f', kind: 'earth', angle: 3.6, spin: 0.12, tilt: 0.41 },
  { key: 'mars', r: 5.2, size: 0.32, radiusKm: 3389.5, color: '#a9502f', kind: 'mars', angle: 5.1, spin: 0.11, tilt: 0.44 },
  { key: 'jupiter', r: 6.5, size: 0.92, radiusKm: 69911, color: '#c9a06a', kind: 'bands', angle: 1.0, spin: 0.10, tilt: 0.05 },
  { key: 'uranus', r: 10.8, size: 0.58, radiusKm: 25362, color: '#9fd6d6', kind: 'ice', angle: 4.2, spin: 0.06, tilt: 1.71 },
  { key: 'neptune', r: 12.6, size: 0.56, radiusKm: 24622, color: '#3f63c4', kind: 'ice', angle: 0.9, spin: 0.06, tilt: 0.49 },
];

const DEG = Math.PI / 180;

/* ---------------- 小工具 ---------------- */

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function easeInOutCubic(x) {
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

const clamp255 = (v) => (v < 0 ? 0 : v > 255 ? 255 : v | 0);

function circleGeometry(r, seg = 256) {
  const pts = [];
  for (let i = 0; i <= seg; i++) {
    const a = (i / seg) * Math.PI * 2;
    pts.push(new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r));
  }
  return new THREE.BufferGeometry().setFromPoints(pts);
}

/* ---------------- 程序化贴图 ---------------- */

// 土星云带（等距圆柱投影）
// 导出 canvas 版本：大小对比浮层要拿同一张贴图去画球，保证"看起来是同一颗土星"
let saturnCanvasCache = null;
export function makeSaturnSurfaceCanvas() {
  if (saturnCanvasCache) return saturnCanvasCache; // 太空场景和对比浮层共用这一份
  const W = 1024;
  const H = 512;
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const ctx = cv.getContext('2d');
  const rnd = mulberry32(20261205);

  const stops = [
    [0.0, [92, 74, 50]],
    [0.09, [172, 142, 98]],
    [0.22, [221, 193, 147]],
    [0.36, [244, 225, 187]],
    [0.49, [232, 207, 164]],
    [0.57, [249, 232, 197]],
    [0.7, [215, 183, 135]],
    [0.85, [163, 133, 92]],
    [1.0, [86, 68, 45]],
  ];

  function sample(v) {
    for (let i = 0; i < stops.length - 1; i++) {
      const [v0, c0] = stops[i];
      const [v1, c1] = stops[i + 1];
      if (v >= v0 && v <= v1) {
        const t = (v - v0) / (v1 - v0);
        return [
          c0[0] + (c1[0] - c0[0]) * t,
          c0[1] + (c1[1] - c0[1]) * t,
          c0[2] + (c1[2] - c0[2]) * t,
        ];
      }
    }
    return stops[stops.length - 1][1];
  }

  const band = (v) =>
    Math.sin(v * Math.PI * 9.0) * 0.5 +
    Math.sin(v * Math.PI * 20.0 + 1.3) * 0.26 +
    Math.sin(v * Math.PI * 44.0 + 2.7) * 0.12;

  for (let y = 0; y < H; y++) {
    const v = y / (H - 1);
    const c = sample(v);
    const b = 1 + 0.18 * band(v);
    ctx.fillStyle = `rgb(${clamp255(c[0] * b)},${clamp255(c[1] * b)},${clamp255(c[2] * b)})`;
    ctx.fillRect(0, y, W, 1);
  }

  // 细密条纹（气体巨行星的湍流感）
  for (let i = 0; i < 1100; i++) {
    const y = rnd() * H;
    const w = 60 + rnd() * 640;
    const x = rnd() * W - w * 0.5;
    const th = 0.7 + rnd() * 3.4;
    const light = rnd() > 0.5;
    ctx.fillStyle = light
      ? `rgba(255,244,216,${0.03 + rnd() * 0.07})`
      : `rgba(80,56,34,${0.03 + rnd() * 0.065})`;
    ctx.beginPath();
    ctx.ellipse(x + w / 2, y, w / 2, th, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // 极区压暗
  const pole = ctx.createLinearGradient(0, 0, 0, H);
  pole.addColorStop(0, 'rgba(28,22,14,0.42)');
  pole.addColorStop(0.16, 'rgba(28,22,14,0)');
  pole.addColorStop(0.84, 'rgba(28,22,14,0)');
  pole.addColorStop(1, 'rgba(28,22,14,0.42)');
  ctx.fillStyle = pole;
  ctx.fillRect(0, 0, W, H);

  saturnCanvasCache = cv;
  return cv;
}

function makeSaturnSurface() {
  const tex = new THREE.CanvasTexture(makeSaturnSurfaceCanvas());
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.wrapS = THREE.RepeatWrapping;
  return tex;
}

// 光环：极坐标绘制，配合 RingGeometry 的平面 UV
function makeRingTexture(innerR, outerR) {
  const S = 1024;
  const C = S / 2;
  const cv = document.createElement('canvas');
  cv.width = S;
  cv.height = S;
  const ctx = cv.getContext('2d');
  ctx.clearRect(0, 0, S, S);

  const rnd = mulberry32(7788);
  const innerPx = (C * innerR) / outerR;

  // C 环 / B 环 / 卡西尼缝 / A 环 / 恩克缝
  const profile = (t) => {
    let a;
    if (t < 0.035) a = 0.1;
    else if (t < 0.3) a = 0.26;
    else if (t < 0.6) a = 0.9;
    else if (t < 0.655) a = 0.07;
    else if (t < 0.88) a = 0.58;
    else if (t < 0.915) a = 0.08;
    else if (t < 0.975) a = 0.46;
    else a = 0.0;
    a *= 0.72 + 0.28 * Math.abs(Math.sin(t * 210.0) * Math.sin(t * 47.0));
    a *= 0.55 + 0.45 * Math.min(1, t / 0.06) * Math.min(1, (1 - t) / 0.03);
    return a;
  };

  const steps = 460;
  for (let i = 0; i < steps; i++) {
    const t = i / (steps - 1);
    const r = innerPx + t * (C - innerPx);
    const a = profile(t);
    if (a <= 0.004) continue;
    const warm = 214 + rnd() * 28;
    ctx.strokeStyle = `rgba(${warm | 0},${(warm - 16) | 0},${(warm - 52) | 0},${a})`;
    ctx.lineWidth = (C - innerPx) / steps + 0.8;
    ctx.beginPath();
    ctx.arc(C, C, r, 0, Math.PI * 2);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function makeGlowTexture() {
  const S = 256;
  const cv = document.createElement('canvas');
  cv.width = S;
  cv.height = S;
  const ctx = cv.getContext('2d');
  const g = ctx.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  g.addColorStop(0.0, 'rgba(255,252,240,1)');
  g.addColorStop(0.1, 'rgba(255,238,196,0.82)');
  g.addColorStop(0.22, 'rgba(255,204,132,0.3)');
  g.addColorStop(0.46, 'rgba(255,160,84,0.055)');
  g.addColorStop(1.0, 'rgba(255,150,70,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/* ---------------- 场景 ---------------- */

export class SpaceScene {
  constructor(canvas) {
    this.canvas = canvas;

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x04060c);

    this.camera = new THREE.PerspectiveCamera(CONFIG.fov, 1, 0.1, 6000);

    // 绕日相机
    this.orbitAngle = 0;
    this.orbitRadius = 19.0;
    this.orbitHeight = 8.2;
    // 镜头保持不动：自动公转会让土星在屏幕上漂移、时而贴近镜头变成一堵墙，
    // 用手去瞄一个会跑的目标基本不可能
    this.orbitSpeed = 0;
    this.lookAtPoint = new THREE.Vector3(1.0, 0, -2.2);

    // 土星起始位置（正好落在示意轨道上）；这个角度会随时间慢慢增大，让行星真的绕起来
    this.planetTheta = 2.2;
    this.homePos = new THREE.Vector3(
      Math.sin(this.planetTheta) * 9.0,
      0.35,
      Math.cos(this.planetTheta) * 9.0
    );
    // 7 分钟一圈：慢到能瞄准，又不至于看不出在动
    this.planetOrbitSpeed = 0.015;
    // 自转：约 40 秒一圈，近景时云带明显在流
    this.spinSpeed = 0.24;
    this.starMats = [];
    // 云顶场景接管画面时，主场景只算不画
    this.skipRender = false;

    this.hover = false;

    /* 当前要进哪颗行星：'saturn' 走原来的云顶/云下四级流程，
       其它行星（目前是水星）走自己的一层近景。 */
    this.selectId = 'saturn';
    this.focusDist = CONFIG.focusDistance;
    this.flyFrom = new THREE.Vector3();

    // 行星大小比例：false = 示意（放大过的小行星），true = 真实半径比例
    this.trueScale = false;
    this.scaleMix = 0;
    this.scaleMixEased = 0;

    /* 两级推进：
       p = 0   太阳系视角
       p = 1   选中：土星停在镜头正前方
       p = 2   打开：相机沿视线推到土星跟前 */
    this.p = 0;
    this.targetP = 0;

    this.frozenPos = new THREE.Vector3();
    this.frozenQuat = new THREE.Quaternion();
    this.frontPos = new THREE.Vector3();

    // 相机姿态混合用的临时量（避免每帧 new）
    this._camPosA = new THREE.Vector3();
    this._camPosB = new THREE.Vector3();
    this._camQuatA = new THREE.Quaternion();
    this._camQuatB = new THREE.Quaternion();
    this._camMat = new THREE.Matrix4();
    this._camUp = new THREE.Vector3(0, 1, 0);

    this._buildStars();
    this._buildSun();
    this._buildOrbits();
    this._buildSaturn();
    this._buildPlanets();

    this._applyOrbitCamera();
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  /* ---------- 构建 ---------- */

  _buildStars() {
    this._buildMilkyWay();

    /* 银河带法线：天球上一个倾斜的大圆，星星向它聚集 */
    const galN = new THREE.Vector3(0.34, 0.86, -0.38).normalize();

    /* 真实星空的观感来自"层次"，不是数量：
       绝大多数是几乎看不见的暗星，少数明显，极少数特别亮（带光晕）。
       所以这里按 80/16/4 的比例分三档，而不是一个均匀的随机分布。 */
    const N = 1500;
    const pos = new Float32Array(N * 3);
    const col = new Float32Array(N * 3);
    const size = new Float32Array(N);

    const tmp = new THREE.Vector3();
    for (let i = 0; i < N; i++) {
      // 球面均匀方向
      const u = Math.random() * 2 - 1;
      const phi = Math.random() * Math.PI * 2;
      const s = Math.sqrt(1 - u * u);
      tmp.set(s * Math.cos(phi), u, s * Math.sin(phi));

      // 三成星星往银道面收，星带才看得出来
      if (i % 10 < 3) {
        const d = tmp.dot(galN);
        tmp.addScaledVector(galN, -d * (1 - Math.random() * 0.35)).normalize();
      }

      const r = 900 + Math.random() * 900;
      pos[i * 3] = tmp.x * r;
      pos[i * 3 + 1] = tmp.y * r;
      pos[i * 3 + 2] = tmp.z * r;

      // 色温：偏蓝的白 / 白 / 偏黄 / 偏橙
      const t = Math.random();
      let cr;
      let cg;
      let cb;
      if (t < 0.22) {
        cr = 0.74; cg = 0.84; cb = 1.0;
      } else if (t < 0.72) {
        cr = 1.0; cg = 0.98; cb = 0.94;
      } else if (t < 0.92) {
        cr = 1.0; cg = 0.9; cb = 0.72;
      } else {
        cr = 1.0; cg = 0.76; cb = 0.56;
      }

      // 三档：暗星（大多数）、普通星、亮星
      const tier = Math.random();
      let b;
      let sz;
      if (tier < 0.80) {
        b = 0.10 + Math.random() * 0.18;
        sz = 0.55 + Math.random() * 0.35;
      } else if (tier < 0.96) {
        b = 0.32 + Math.random() * 0.3;
        sz = 1.0 + Math.random() * 0.7;
      } else {
        b = 0.9 + Math.random() * 0.5;
        sz = 2.0 + Math.random() * 1.4;
      }

      col[i * 3] = cr * b;
      col[i * 3 + 1] = cg * b;
      col[i * 3 + 2] = cb * b;
      size[i] = sz;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));

    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.AdditiveBlending,
      uniforms: { uOpacity: { value: 0.95 }, uTime: { value: 0 } },
      vertexShader: /* glsl */ `
        attribute float aSize;
        varying vec3 vCol;
        varying float vSize;
        uniform float uTime;
        void main() {
          vCol = color;
          vSize = aSize;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mv;
          // 每颗星自己的大小 + 轻微闪烁
          float tw = 0.86 + 0.14 * sin(uTime * 1.6 + position.x * 0.05);
          gl_PointSize = aSize * tw;
        }
      `,
      fragmentShader: /* glsl */ `
        precision highp float;
        varying vec3 vCol;
        varying float vSize;
        uniform float uOpacity;
        void main() {
          vec2 d = gl_PointCoord - 0.5;
          float r = length(d);
          if (r > 0.5) discard;
          // 核心 + 亮星的一圈柔光（vSize 在顶点里传进来）
          float core = smoothstep(0.5, 0.12, r);
          float halo = smoothstep(0.5, 0.0, r) * 0.35 * step(1.9, vSize);
          gl_FragColor = vec4(vCol, (core + halo) * uOpacity);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    });
    mat.vertexColors = true;

    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false;
    pts.renderOrder = -2;
    this.scene.add(pts);
    this.starMats.push({ mat, base: 0.95, phase: Math.random() * Math.PI * 2, isPoints: true });
  }

  /* 银河穹顶：亮带是"密集的小星"，不是一片雾。
     真实夜空里银河之所以看得见，是因为那条带上恒星密度高一个量级，
     暗尘带则是"星被挡住了"留下的空缺——所以这里用密度场控制星的出现概率。 */
  _buildMilkyWay() {
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      depthTest: false,
      fog: false,
      uniforms: { uGalN: { value: new THREE.Vector3(0.34, 0.86, -0.38).normalize() } },
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          vDir = position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        precision highp float;
        varying vec3 vDir;
        uniform vec3 uGalN;

        float hash21(vec2 p) {
          p = fract(p * vec2(123.34, 456.21));
          p += dot(p, p + 45.32);
          return fract(p.x * p.y);
        }
        float vnoise(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
                     mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x), u.y);
        }
        float fbm2(vec2 p) {
          float s = 0.0, a = 0.5;
          mat2 rot = mat2(0.80, 0.60, -0.60, 0.80);
          for (int i = 0; i < 4; i++) { s += a * vnoise(p); p = rot * p * 2.03; a *= 0.5; }
          return s;
        }

        void main() {
          vec3 d = normalize(vDir);
          float lon = atan(d.z, d.x);
          float lat = asin(clamp(d.y, -1.0, 1.0));
          float b = dot(d, uGalN);

          // 银河的"密度"，不是"亮度"
          float band = exp(-pow(b * 4.6, 2.0));
          vec2 q = vec2(lon * 2.0, lat * 8.5);
          float cl = fbm2(q * 2.0 + 3.1);
          float dust = fbm2(q * 6.0 + 1.7);
          float lane = exp(-pow((b - 0.008) * 16.0, 2.0)) * smoothstep(0.46, 0.78, dust);

          float dens = band * (0.10 + 0.55 * cl);
          dens *= 1.0 - 0.88 * lane;          // 尘带 = 星被挡住

          // 颗粒：方向空间上的小格，每格最多一颗小星
          vec2 sp = vec2(lon, lat) * 190.0;
          vec2 cell = floor(sp);
          vec2 f = fract(sp) - 0.5;
          float rnd = hash21(cell);
          float pick = step(1.0 - dens * 0.10, rnd);
          float dotSize = smoothstep(0.34, 0.0, length(f));
          float bright = 0.45 + 0.55 * hash21(cell + 19.7);
          vec3 tint = mix(vec3(0.80, 0.86, 1.0), vec3(1.0, 0.92, 0.80), hash21(cell + 7.3));

          vec3 col = tint * pick * dotSize * bright * 1.6;

          // 真实银河还有一层未分解的暗光（很淡，别做成云）
          col += vec3(0.55, 0.62, 0.85) * dens * 0.06;
          col += vec3(0.85, 0.76, 0.62) * band * cl * 0.02;

          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    });

    this.milkyWay = new THREE.Mesh(new THREE.SphereGeometry(4200, 64, 48), mat);
    this.milkyWay.frustumCulled = false;
    this.milkyWay.renderOrder = -10;
    this.scene.add(this.milkyWay);
  }
  _buildSun() {
    /* 太阳表面：米粒组织（对流胞）+ 黑子 + 临边变暗 + 缓慢翻涌。
       注意：太阳没有"火"，亮的是被电离的等离子体；但米粒组织和黑子在
       望远镜里确实是这个观感（DKIST 的高分辨率影像）。 */
    const sunMat = new THREE.ShaderMaterial({
      transparent: true,
      uniforms: {
        uTime: { value: 0 },
        uFade: { value: 1 },
        uCore: { value: new THREE.Color('#fff6dd') },
        uMid: { value: new THREE.Color('#ffc861') },
        uEdge: { value: new THREE.Color('#ff8b32') },
      },
      vertexShader: /* glsl */ `
        varying vec3 vLocal;
        varying vec3 vNormalW;
        varying vec3 vPosW;
        void main() {
          vLocal = normalize(position);
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vPosW = wp.xyz;
          vNormalW = normalize(mat3(modelMatrix) * normal);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        precision highp float;
        varying vec3 vLocal;
        varying vec3 vNormalW;
        varying vec3 vPosW;
        uniform float uTime, uFade;
        uniform vec3 uCore, uMid, uEdge;

        float h31(vec3 p) {
          p = fract(p * 0.3183099 + vec3(0.1, 0.2, 0.3));
          p *= 17.0;
          return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
        }
        float n3(vec3 x) {
          vec3 i = floor(x), f = fract(x);
          f = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(mix(h31(i), h31(i + vec3(1,0,0)), f.x),
                mix(h31(i + vec3(0,1,0)), h31(i + vec3(1,1,0)), f.x), f.y),
            mix(mix(h31(i + vec3(0,0,1)), h31(i + vec3(1,0,1)), f.x),
                mix(h31(i + vec3(0,1,1)), h31(i + vec3(1,1,1)), f.x), f.y), f.z);
        }
        float fbm3(vec3 p) {
          float s = 0.0, a = 0.5;
          for (int i = 0; i < 5; i++) { s += a * n3(p); p *= 2.03; a *= 0.5; }
          return s;
        }

        void main() {
          vec3 n = normalize(vNormalW);
          vec3 V = normalize(cameraPosition - vPosW);
          float mu = clamp(dot(n, V), 0.0, 1.0);

          // 米粒组织：两层不同尺度的对流胞，慢慢翻涌
          vec3 p = vLocal * 7.0 + vec3(uTime * 0.03, uTime * 0.02, -uTime * 0.025);
          float gran = fbm3(p);
          float gran2 = fbm3(p * 2.7 + 5.1);
          float cells = pow(clamp(gran * 0.7 + gran2 * 0.45, 0.0, 1.0), 1.5);

          // 黑子：低频噪声里偶尔出现的一块暗区
          float spotNoise = fbm3(vLocal * 2.1 + 3.4);
          float spot = smoothstep(0.62, 0.74, spotNoise);

          // 颜色：中心白热 → 中层金黄 → 边缘橙红
          vec3 col = mix(uMid, uCore, smoothstep(0.15, 0.9, cells));
          col = mix(col, uEdge, pow(1.0 - mu, 1.7) * 1.0);
          col *= 0.82 + 0.55 * cells;
          col *= 1.0 - spot * 0.75;

          // 临边变暗（太阳真实存在，而且很明显）
          col *= pow(mu, 0.42);

          gl_FragColor = vec4(col * 2.7, uFade);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    });

    this.sunMat = sunMat;
    this.sun = new THREE.Mesh(new THREE.SphereGeometry(1.0, 72, 56), sunMat);
    this.scene.add(this.sun);

    this.sunGlow = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: makeGlowTexture(),
        color: 0xffd79b,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        // 必须参与深度测试，否则光晕会盖在被挡住的行星上面
        depthTest: true,
        opacity: 0.9,
      })
    );
    this.sunGlow.scale.setScalar(10.5);
    this.sunGlow.renderOrder = -1;
    this.scene.add(this.sunGlow);

    this.sunLight = new THREE.DirectionalLight(0xfff1d8, 2.3);
    this.sunLight.position.set(0, 0, 0);
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    this.scene.add(new THREE.AmbientLight(0x2b3a5e, 0.55));

    // 聚焦时补一盏"跟着镜头"的补光：飞到土星面前正好是夜面，没有它行星就是一团黑
    this.fillLight = new THREE.DirectionalLight(0xcfe0ff, 0);
    this.scene.add(this.fillLight);
    this.scene.add(this.fillLight.target);
  }

  _buildOrbits() {
    this.ringMats = [];
    this.ringGroup = new THREE.Group();
    ORBIT_RADII.forEach((r, i) => {
      const isSaturn = i === SATURN_ORBIT_INDEX;
      const mat = new THREE.LineBasicMaterial({
        color: isSaturn ? 0x86aada : 0x36507a,
        transparent: true,
        opacity: isSaturn ? 0.55 : 0.22,
        depthWrite: false,
      });
      this.ringMats.push({ mat, base: mat.opacity });
      this.ringGroup.add(new THREE.Line(circleGeometry(r), mat));
    });
    this.scene.add(this.ringGroup);
  }

  _buildSaturn() {
    this.saturnGroup = new THREE.Group();
    this.saturnGroup.position.copy(this.homePos);
    // 整体放大一点：目标是靠手去指的，太小了根本瞄不准
    this.saturnGroup.scale.setScalar(1.25);
    // 夸张一点的自转轴倾角，让光环张开成好看的椭圆（真实值 26.7°，正侧视角度下几乎成一条线）
    this.saturnGroup.rotation.set(-0.62, 0, 0.28);

    this.planet = new THREE.Mesh(
      new THREE.SphereGeometry(CONFIG.saturnRadius, 96, 64),
      new THREE.MeshStandardMaterial({
        map: makeSaturnSurface(),
        roughness: 0.94,
        metalness: 0.0,
      })
    );
    this.planet.scale.set(1, 0.9, 1); // 扁率

    const inner = 1.14;
    const outer = 1.9;
    this.rings = new THREE.Mesh(
      new THREE.RingGeometry(inner, outer, 240, 1),
      new THREE.MeshBasicMaterial({
        map: makeRingTexture(inner, outer),
        transparent: true,
        side: THREE.DoubleSide,
        depthWrite: false,
        opacity: 0.95,
      })
    );
    this.rings.rotation.x = -Math.PI / 2;
    this.rings.renderOrder = 2;

    // 一圈极淡的大气散射光晕，远看更"有厚度"
    this.halo = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: makeGlowTexture(),
        color: 0xd8c39a,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        opacity: 0.16,
      })
    );
    this.halo.scale.setScalar(CONFIG.saturnRadius * 5.2);

    this.saturnGroup.add(this.planet, this.rings, this.halo);
    this.scene.add(this.saturnGroup);
  }

  /* 其余七颗行星：只做展示，不参与命中判定，也打不开 */
  _buildPlanets() {
    this.planetsGroup = new THREE.Group();
    this.planets = [];
    this.planetMats = [];
    this.planetHalos = [];

    PLANETS.forEach((def, i) => {
      // 用 holder 承载轴倾角：里面的球只负责自转
      const holder = new THREE.Group();
      holder.rotation.z = def.tilt ?? 0;
      holder.position.set(Math.sin(def.angle) * def.r, 0.35, Math.cos(def.angle) * def.r);

      const mat = createPlanetMaterial(def, {
        // 太阳在原点：每颗行星的受光方向就是"从自己指向太阳"
        sun: holder.position.clone().normalize().negate(),
      });
      const mesh = new THREE.Mesh(new THREE.SphereGeometry(def.size, 96, 64), mat);
      holder.add(mesh);

      // 一圈很淡的大气光晕（土星同款做法），让行星边缘不至于生硬
      const haloMat = new THREE.SpriteMaterial({
        map: makeGlowTexture(),
        color: def.color,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        opacity: 0.1,
      });
      const halo = new THREE.Sprite(haloMat);
      halo.scale.setScalar(def.size * 3.4);
      holder.add(halo);

      this.planetsGroup.add(holder);
      this.planetMats.push(mat);
      this.planetHalos.push(haloMat);

      this.planets.push({
        holder,
        mesh,
        mat,
        key: def.key,
        r: def.r,
        angle: def.angle,
        size: def.size,
        // 真实半径比例（土星 = 1），太小的托底一点，否则完全看不见
        trueSize: Math.max(TRUE_SIZE_FLOOR, (CONFIG.saturnRadius * def.radiusKm) / SATURN_RADIUS_KM),
        // 内圈快、外圈慢（开普勒的近似），整体放慢
        speed: 0.006 * Math.pow(9.0 / def.r, 1.5),
        spin: def.spin,
      });
    });

    this.scene.add(this.planetsGroup);

    // 概览层也用真实影像（vendor/planets/*.jpg，Solar System Scope，CC BY 4.0）
    this._loadOverviewTextures();
  }

  /** 给概览层的七颗行星补真实反照率贴图；没加载到就继续用程序化配色 */
  _loadOverviewTextures() {
    const FILES = {
      mercury: 'mercury.jpg',
      venus: 'venus.jpg',
      earth: 'earth_atmos_2048.jpg',
      mars: 'mars.jpg',
      jupiter: 'jupiter.jpg',
      uranus: 'uranus.jpg',
      neptune: 'neptune.jpg',
    };
    // 真实影像自带的亮度不一，概览层按行星微调，避免木星过曝、海王星发灰
    const GAIN = {
      mercury: 1.0,
      venus: 0.95,
      earth: 1.55,
      mars: 1.0,
      jupiter: 0.55,
      uranus: 1.15,
      neptune: 1.25,
    };
    for (const pl of this.planets) {
      const file = FILES[pl.key];
      if (!file) continue;
      const img = new Image();
      img.onload = () => {
        const tex = new THREE.Texture(img);
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.ClampToEdgeWrapping;
        tex.anisotropy = 4;
        tex.needsUpdate = true;
        pl.mat.uniforms.uAlbedo.value = tex;
        pl.mat.uniforms.uHasAlbedo.value = 1;
        pl.mat.uniforms.uTexGain.value = GAIN[pl.key] ?? 1;
      };
      img.onerror = () => {
        /* 缺图就算了，程序化配色还能看 */
      };
      img.src = new URL('../vendor/planets/' + file, import.meta.url).href;
    }
  }

  /* ---------- 大小比例 ---------- */

  /** 切换「示意大小 ⇄ 真实大小」，返回切换后的状态 */
  setTrueScale(on) {
    this.trueScale = !!on;
    return this.trueScale;
  }

  /** 画质档位（由 js/quality.js 分发）：太阳系这一层没有后期，只调像素比 */
  setQuality(q) {
    this.quality = q;
    const pr = Math.max(0.5, Math.min(window.devicePixelRatio || 1, q.pixelRatio));
    if (Math.abs(this.renderer.getPixelRatio() - pr) > 0.001) {
      this.renderer.setPixelRatio(pr);
      this.resize();
    }
  }

  /** 把过渡进度落到每颗行星（缩放挂在 holder 上，球体和光晕一起变） */
  _applyPlanetScale() {
    const m = this.scaleMixEased;
    for (const pl of this.planets) {
      pl.holder.scale.setScalar((pl.size + (pl.trueSize - pl.size) * m) / pl.size);
    }
  }

  /* ---------- 相机 ---------- */

  _applyOrbitCamera() {
    const a = this.orbitAngle;
    this.camera.position.set(
      Math.sin(a) * this.orbitRadius,
      this.orbitHeight,
      Math.cos(a) * this.orbitRadius
    );
    this.camera.lookAt(this.lookAtPoint);
  }

  /** 只算出"轨道相机"的姿态，不写进 camera（返回太阳系时要和冻结姿态做混合） */
  _orbitPose(outPos, outQuat) {
    const a = this.orbitAngle;
    outPos.set(Math.sin(a) * this.orbitRadius, this.orbitHeight, Math.cos(a) * this.orbitRadius);
    this._camMat.lookAt(outPos, this.lookAtPoint, this._camUp);
    outQuat.setFromRotationMatrix(this._camMat);
  }

  /* ---------- 两级推进 ---------- */

  /** level: 0 太阳系 / 1 选中 / 2 云顶 / 3 云层之下 */
  goTo(level) {
    /* 以前硬钳到 3（土星那四级）。气态行星后来多了"深处"层，层链到 4，
       这个 3 就把第 4 层永远挡在外面 —— 表现为"张开手掌要继续往下但没反应"。 */
    const target = Math.max(0, Math.min(8, level));
    // 从太阳系往外走时，先把当前机位钉住，土星才有参照物飞过来
    if (target > 0 && this.p < 0.001) this._freezeCamera();
    this.targetP = target;
    return true;
  }

  _freezeCamera() {
    this.frozenPos.copy(this.camera.position);
    this.frozenQuat.copy(this.camera.quaternion);
    const fwd = new THREE.Vector3(0, 0, -1)
      .applyQuaternion(this.camera.quaternion)
      .normalize();
    // 小行星要飞得更近（focusDist 由 selectPlanet 按星体大小给）
    this.frontPos.copy(this.frozenPos).addScaledVector(fwd, this.focusDist);
  }

  /** 当前停稳在第几级（动画途中返回 -1） */
  get settledLevel() {
    if (Math.abs(this.p - this.targetP) > 0.01) return -1;
    return Math.round(this.p);
  }

  /* ---------- 每帧 ---------- */

  update(dt) {
    // 推进 p
    if (this.p !== this.targetP) {
      const step = dt / CONFIG.duration;
      this.p =
        this.p < this.targetP
          ? Math.min(this.targetP, this.p + step)
          : Math.max(this.targetP, this.p - step);
    }

    // 行星大小比例：示意 ⇄ 真实，0.45 秒过渡（只在太阳系视角下看得到）
    const wantMix = this.trueScale ? 1 : 0;
    if (Math.abs(this.scaleMix - wantMix) > 0.0001) {
      const k = dt / 0.45;
      this.scaleMix =
        this.scaleMix < wantMix
          ? Math.min(wantMix, this.scaleMix + k)
          : Math.max(wantMix, this.scaleMix - k);
      this.scaleMixEased = easeInOutCubic(this.scaleMix);
      this._applyPlanetScale();
    }

    if (this.p <= 0.0001) {
      // 太阳系视角：土星沿示意轨道慢慢绕。准星靠近时自动减速，
      // 既看得出在动，又不至于用手去追一个跑掉的目标
      const slow = this.hover ? 0.08 : 1;
      this.planetTheta += this.planetOrbitSpeed * slow * dt;
      this.homePos.set(
        Math.sin(this.planetTheta) * 9.0,
        0.35,
        Math.cos(this.planetTheta) * 9.0
      );
      this._applyOrbitCamera();
      this.saturnGroup.position.copy(this.homePos);

      for (const pl of this.planets) {
        pl.angle += pl.speed * dt;
        pl.holder.position.set(Math.sin(pl.angle) * pl.r, 0.35, Math.cos(pl.angle) * pl.r);
        pl.mesh.rotation.y += dt * pl.spin;
      }
    } else {
      /* 推进 / 退回时，相机在"冻结姿态"和"轨道姿态"之间按 p 混合。
         以前是 p 归零那一帧直接切到轨道相机，画面会"啪"一下跳位——
         从近景退回太阳系时最明显（就是那个卡顿）。 */
      const w = easeInOutCubic(Math.min(1, this.p));

      // 轨道姿态（B）
      this._orbitPose(this._camPosB, this._camQuatB);

      // 冻结姿态（A）：p > 1 时沿视线继续推向选中的星体
      const push = Math.max(0, this.p - 1) * (CONFIG.focusDistance - CONFIG.closeDistance);
      const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(this.frozenQuat).normalize();
      const posA = this._camPosA.copy(this.frozenPos).addScaledVector(fwd, push);

      // 定住之后镜头极慢地偏一点：光环角度会变，画面才有立体感。
      // still 让这个"环绕"只在真正停稳后生效，过渡途中不动。
      const tt = performance.now() * 0.001;
      const still = Math.max(0, Math.min(1, (this.p - 0.88) / 0.12));
      const drift = still * Math.min(1, Math.max(0, (this.p - 0.95) * 8)) * 0.06;
      const a = tt * 0.02 * still + Math.sin(tt * 0.17) * drift * 0.35;
      const rel = posA.clone().sub(this.frontPos);
      rel.applyAxisAngle(new THREE.Vector3(0, 1, 0), a);
      rel.applyAxisAngle(new THREE.Vector3(1, 0, 0), Math.sin(tt * 0.11 + 0.7) * drift * 0.25);
      posA.copy(this.frontPos).add(rel);

      // 手持感（只在哪一级停稳后才有）
      const sway = Math.max(0, Math.min(1, (this.p - 1) * 4));
      posA.x += Math.sin(tt * 0.33) * 0.05 * sway;
      posA.y += Math.sin(tt * 0.21 + 1.1) * 0.03 * sway;

      this._camMat.lookAt(posA, this.frontPos, this._camUp);
      this._camQuatA.setFromRotationMatrix(this._camMat);

      // 混合：p=0 完全轨道，p≥1 完全冻结
      this.camera.position.lerpVectors(this._camPosB, posA, w);
      this.camera.quaternion.copy(this._camQuatB).slerp(this._camQuatA, w);

      const k = easeInOutCubic(Math.min(1, this.p));
      if (this.selectId === 'saturn') {
        this.saturnGroup.position.lerpVectors(this.homePos, this.frontPos, k);
      } else {
        // 选的是别的行星：土星留在原位，那颗行星飞到镜头正前方
        this.saturnGroup.position.copy(this.homePos);
        const pl = this.planets.find((p) => p.key === this.selectId);
        if (pl) {
          pl.holder.position.lerpVectors(this.flyFrom, this.frontPos, k);
          // 受光方向按它现在的位置算（太阳在原点）
          pl.mat.uniforms.uSunDir.value.copy(pl.holder.position).normalize().negate();
        }
      }
    }

    // 自转：云带一直在流
    this.planet.rotation.y += dt * this.spinSpeed;

    // 星点呼吸 / 太阳光晕轻微起伏
    // 真实比例下行星只有几像素，和星点混在一起就认不出来了，所以背景星稍微压暗
    const tNow = performance.now() * 0.001;
    const starDim = 1 - 0.45 * this.scaleMixEased;
    for (const s of this.starMats) {
      const v = s.base * (0.9 + 0.1 * Math.sin(tNow * 1.6 + s.phase)) * starDim;
      if (s.isPoints && s.mat.uniforms) s.mat.uniforms.uOpacity.value = v;
      else s.mat.opacity = v;
    }

    // 推进时压暗背景元素，让土星成为唯一主体
    const dim = Math.min(1, this.p);
    for (const o of this.ringMats) {
      o.mat.opacity = o.base * (1 - dim * 0.88);
    }

    // 选中之后，其他行星淡出，别和选中的那颗抢画面
    const planetFade = Math.max(0, 1 - dim * 2.4);
    this.planetsGroup.visible = planetFade > 0.01 || this.selectId !== 'saturn';
    for (let i = 0; i < this.planets.length; i++) {
      const pl = this.planets[i];
      const f = pl.key === this.selectId ? 1 : planetFade;
      if (pl.mat.uniforms && pl.mat.uniforms.uFade) pl.mat.uniforms.uFade.value = f;
      else pl.mat.opacity = f;
    }
    for (let i = 0; i < this.planetHalos.length; i++) {
      const pl = this.planets[i];
      const f = pl.key === this.selectId ? 1 : planetFade;
      this.planetHalos[i].opacity = (0.1 + 0.16 * this.scaleMixEased) * f;
    }
    // 太阳在示意尺度下离土星太近，凑近看会变成一堵墙，所以整段淡出
    const sunFade = Math.max(0, 1 - dim * 1.15);
    if (this.sunMat) {
      this.sunMat.uniforms.uFade.value = sunFade;
      this.sunMat.uniforms.uTime.value = tNow;
    }
    this.sunGlow.material.opacity =
      0.9 * Math.max(0, 1 - dim * 1.1) * (0.94 + 0.06 * Math.sin(tNow * 1.1));
    this.sun.visible = sunFade > 0.004;
    this.sunGlow.visible = this.sunGlow.material.opacity > 0.004;

    // 阳光始终从太阳射向土星
    this.sunLight.target.position.copy(this.saturnGroup.position);
    this.sunLight.target.updateMatrixWorld();

    // 镜头补光：只在聚焦时逐渐亮起，把夜面提起来（略微抬高，避免打平失去体积感）
    const camUp = new THREE.Vector3(0, 1, 0).applyQuaternion(this.camera.quaternion);
    this.fillLight.position.copy(this.camera.position).addScaledVector(camUp, 5);
    this.fillLight.target.position.copy(this.saturnGroup.position);
    this.fillLight.target.updateMatrixWorld();
    this.fillLight.intensity = 1.25 * dim;

    this.halo.material.opacity = 0.16 + 0.1 * dim + 0.012 * Math.sin(tNow * 0.8);

    if (!this.skipRender) this.render();
  }

  render() {
    this.renderer.render(this.scene, this.camera);
  }

  /* ---------- 命中判定 ---------- */

  /** 土星在屏幕上的中心与半径（CSS 像素） */
  projectSaturn() {
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    const world = new THREE.Vector3();
    this.saturnGroup.getWorldPosition(world);
    const dist = this.camera.position.distanceTo(world);
    const ndc = world.clone().project(this.camera);
    const radiusPx =
      ((CONFIG.saturnRadius * this.saturnGroup.scale.x) /
        (dist * Math.tan(CONFIG.fov * 0.5 * DEG))) *
      (h * 0.5);
    return {
      x: (ndc.x * 0.5 + 0.5) * w,
      y: (-ndc.y * 0.5 + 0.5) * h,
      radiusPx,
      visible: ndc.z < 1,
    };
  }

  /** 准星是否落在可点击范围内（容错比 planet 本身大一圈） */
  hitTest(px, py) {
    const p = this.projectSaturn();
    // 手会抖，判定范围给得比行星本身宽不少
    const reach = p.radiusPx * 1.7 + 54;
    const d = Math.hypot(px - p.x, py - p.y);
    return { hit: p.visible && d < reach, cx: p.x, cy: p.y, dist: d, reach };
  }

  /* ---------- 选中哪颗行星 ---------- */

  /** 选中一颗行星（'saturn' 或 PLANETS 里的 key）。要在 goTo(1) 之前调用。 */
  selectPlanet(id) {
    this.selectId = id === 'saturn' ? 'saturn' : id;
    const pl = this.planets.find((p) => p.key === this.selectId);
    if (this.selectId === 'saturn') {
      this.focusDist = CONFIG.focusDistance;
      this.flyFrom.copy(this.homePos);
    } else if (pl) {
      // 小行星得让它飞得更近，不然推进结束时它只是画面里的一个小点
      this.focusDist = Math.max(1.8, pl.size * 8.0);
      this.flyFrom.copy(pl.holder.position);
    }
    return this.selectId;
  }

  /** 某颗行星在屏幕上的中心与半径（CSS 像素） */
  projectBody(id) {
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    let world;
    let radius;
    if (id === 'saturn') {
      world = new THREE.Vector3();
      this.saturnGroup.getWorldPosition(world);
      radius = CONFIG.saturnRadius * this.saturnGroup.scale.x;
    } else {
      const pl = this.planets.find((p) => p.key === id);
      if (!pl) return { x: 0, y: 0, radiusPx: 0, visible: false };
      world = new THREE.Vector3();
      pl.holder.getWorldPosition(world);
      radius = pl.size * pl.holder.scale.x;
    }
    const dist = this.camera.position.distanceTo(world);
    const ndc = world.clone().project(this.camera);
    const radiusPx = (radius / (dist * Math.tan(CONFIG.fov * 0.5 * DEG))) * (h * 0.5);
    return {
      x: (ndc.x * 0.5 + 0.5) * w,
      y: (-ndc.y * 0.5 + 0.5) * h,
      radiusPx,
      visible: ndc.z < 1,
    };
  }

  /** 准星附近最近的一颗可点行星（只在太阳系视角下用） */
  pickPlanet(px, py) {
    let best = null;
    const ids = ['saturn', ...this.planets.map((p) => p.key)];
    for (const id of ids) {
      const p = this.projectBody(id);
      if (!p.visible || p.radiusPx <= 0) continue;
      const reach = p.radiusPx * 1.7 + (id === 'saturn' ? 54 : 40);
      const d = Math.hypot(px - p.x, py - p.y);
      if (d > reach) continue;
      if (!best || d < best.dist) best = { id, hit: true, x: p.x, y: p.y, dist: d, reach };
    }
    return best ?? { hit: false, id: null, x: 0, y: 0, dist: Infinity, reach: 0 };
  }

  resize() {
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }
}