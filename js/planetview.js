import * as THREE from 'three';
import { buildSurfaceMap } from './surface-map.js';

/* ============================================================
   行星 · 近景（通用；土星另有自己的四级流程，不在这里）

   这是"土星近景那条渲染路径"的通用版：
     · 1 单位 = 1 km；机位按星体半径的固定倍数摆（各行星画面占比一致）
     · 球面着色器采样「反照率 + 法线」两张贴图，晨昏线按各星大气厚度给软硬
     · 星空点云 + 太阳双层 Sprite（太阳视直径按真实距离给）
     · 画面借 surface.renderExternal() 那套后期链（HDR → 泛光 → ACES → 调色/颗粒）

   表面来源分两类：
     · 岩石星 / 气态星：js/surface-map.js 在 CPU 上合成（撞击坑 / 纬向云带 / 风暴斑）
     · 地球：NASA Blue Marble 实测贴图（vendor/planets/）——程序化大陆一眼就"不是地球"

   各星球参数集中在 PLANET_SETUP（尺寸、机位、相位、自转轴倾角、大气薄厚、太阳视直径）。
   ============================================================ */

/* 天文数据：半径 / 极半径 km、距日 AU、自转轴倾角（NASA NSSDCA 行星事实表，2026-11 版） */
export const PLANET_SETUP = {
  mercury: {
    name: '水星', rKm: 2440.5, polarKm: 2438.3, au: 0.387, tiltDeg: 0.03,
    camDistR: 3.9, camLat: 0.22, camAz: 0.42, phaseDeg: 68,
    kind: 'rocky', map: 'mercury', gain: 2.2, bump: 1.0, spin: 0.008,
    terminator: 0.048, limb: 0.50,
    atmo: null,
  },
  venus: {
    name: '金星', rKm: 6051.8, polarKm: 6051.8, au: 0.723, tiltDeg: 177.4,
    camDistR: 4.0, camLat: 0.18, camAz: 0.42, phaseDeg: 76,
    kind: 'clouds', map: 'venus', gain: 1.45, bump: 0.35, spin: 0.003,
    terminator: 0.55, limb: 0.35,
    atmo: { color: '#efe0b4', strength: 1.0, scale: 1.022 },
  },
  earth: {
    name: '地球', rKm: 6378.1, polarKm: 6356.8, au: 1.0, tiltDeg: 23.4,
    camDistR: 3.9, camLat: 0.20, camAz: 0.42, phaseDeg: 62,
    kind: 'earth', gain: 1.55, bump: 1.0, spin: 0.03, spec: 0.45,
    terminator: 0.26, limb: 0.45,
    atmo: { color: '#6ea8ff', strength: 0.95, scale: 1.013 },
  },
  mars: {
    name: '火星', rKm: 3396.2, polarKm: 3376.2, au: 1.524, tiltDeg: 25.2,
    camDistR: 3.9, camLat: 0.10, camAz: 0.42, phaseDeg: 64,
    kind: 'rocky', map: 'mars', gain: 1.55, bump: 1.0, spin: 0.03,
    terminator: 0.14, limb: 0.55,
    atmo: { color: '#d8a684', strength: 0.16, scale: 1.006 },
  },
  jupiter: {
    name: '木星', rKm: 71492, polarKm: 66854, au: 5.203, tiltDeg: 3.1,
    camDistR: 3.5, camLat: -0.20, camAz: 0.42, phaseDeg: 46,
    kind: 'clouds', map: 'jupiter', gain: 1.05, bump: 0.7, spin: 0.04,
    terminator: 0.36, limb: 0.40,
    atmo: { color: '#e3d3b4', strength: 0.42, scale: 1.008 },
  },
  uranus: {
    name: '天王星', rKm: 25559, polarKm: 24973, au: 19.19, tiltDeg: 97.8,
    camDistR: 3.6, camLat: 0.30, camAz: 0.42, phaseDeg: 58,
    kind: 'clouds', map: 'uranus', gain: 1.0, bump: 0.4, spin: 0.02,
    terminator: 0.52, limb: 0.42,
    atmo: { color: '#a8e2e8', strength: 0.55, scale: 1.01 },
  },
  neptune: {
    name: '海王星', rKm: 24764, polarKm: 24341, au: 30.07, tiltDeg: 28.3,
    camDistR: 3.6, camLat: -0.18, camAz: 0.42, phaseDeg: 58,
    kind: 'clouds', map: 'neptune', gain: 1.15, bump: 0.4, spin: 0.03,
    terminator: 0.52, limb: 0.42,
    atmo: { color: '#8fa8e8', strength: 0.55, scale: 1.01 },
  },
};

/* 程序化表面配方（地球不用，见 loadEarthTextures） */
const MAP_CFG = {
  mercury: {
    kind: 'rocky',
    palette: { high: '#6d6a66', plain: '#595753', rim: '#9c988f', dark: '#3f3d3a' },
    craterCount: 3800, craterMinKm: 6, craterMaxKm: 330, darkRatio: 0.22,
  },
  mars: {
    kind: 'rocky',
    palette: { high: '#9d7256', plain: '#78553f', rim: '#c6a184', dark: '#4b392d' },
    craterCount: 2600, craterMinKm: 7, craterMaxKm: 280, craterSkew: 3.0, darkRatio: 0.34,
    caps: [
      { north: true, latDeg: 79, color: '#e8e0d4' },
      { north: false, latDeg: -78, color: '#ded6c9' },
    ],
    features: [
      // 水手号峡谷：约 300°E（= −60°）、赤道附近、长约 4000 km
      { type: 'canyon', latDeg: -7, lon0: -118, lon1: -48, widthDeg: 10, depthKm: 9 },
      // 奥林匹斯山（18.6°N, 226°E = −134°）：太阳系最高的火山，直径约 600 km
      { type: 'volcano', latDeg: 18.6, lonDeg: -95, rDeg: 5.0, heightKm: 13 },
    ],
  },
  venus: {
    kind: 'clouds',
    turbAmp: 0.05, turbScale: 2.6, streak: 0.16, relief: 0.0005, poleDark: 0.9,
    bands: [
      { t: 0.0, color: '#c9b899' },
      { t: 0.12, color: '#dfd0af' },
      { t: 0.3, color: '#ecdfc3' },
      { t: 0.5, color: '#f1e5ca' },
      { t: 0.7, color: '#ebdec1' },
      { t: 0.88, color: '#dccdac' },
      { t: 1.0, color: '#c4b294' },
    ],
  },
  jupiter: {
    kind: 'clouds',
    turbAmp: 0.024, turbScale: 3.6, streak: 0.36, relief: 0.0016, poleDark: 0.78,
    bands: [
      { t: 0.0, color: '#6d5c48' },
      { t: 0.06, color: '#9c8163' },
      { t: 0.12, color: '#d8c8a8' },
      { t: 0.18, color: '#8f6136' },
      { t: 0.26, color: '#e8dcc0' },
      { t: 0.33, color: '#8a5a30' },
      { t: 0.4, color: '#efe4ca' },
      { t: 0.47, color: '#9c6a3c' },
      { t: 0.54, color: '#ece0c4' },
      { t: 0.62, color: '#8d5d34' },
      { t: 0.7, color: '#ddceac' },
      { t: 0.78, color: '#7e5330' },
      { t: 0.86, color: '#c3ae8c' },
      { t: 0.93, color: '#7d6a52' },
      { t: 1.0, color: '#64523e' },
    ],
    // 大红斑：22°S，直径约 1.6 万 km（约 13°）
    spots: [{ lat: -20, lon: -66, r: 10.5, color: '#a35c3c', strength: 0.72 }],
  },
  uranus: {
    kind: 'clouds',
    turbAmp: 0.012, turbScale: 2.2, streak: 0.1, relief: 0.0004, poleDark: 0.92,
    bands: [
      { t: 0.0, color: '#7db0b7' },
      { t: 0.2, color: '#8dc0c6' },
      { t: 0.45, color: '#97c9ce' },
      { t: 0.62, color: '#92c4c9' },
      { t: 0.82, color: '#88b9bf' },
      { t: 1.0, color: '#79aab1' },
    ],
  },
  neptune: {
    kind: 'clouds',
    turbAmp: 0.018, turbScale: 2.6, streak: 0.22, relief: 0.0006, poleDark: 0.85,
    bands: [
      { t: 0.0, color: '#1d2d5e' },
      { t: 0.15, color: '#233a72' },
      { t: 0.35, color: '#284481' },
      { t: 0.5, color: '#264080' },
      { t: 0.65, color: '#223a74' },
      { t: 0.85, color: '#1d3165' },
      { t: 1.0, color: '#192956' },
    ],
    spots: [
      { lat: -20, lon: -66, r: 8.5, color: '#12204f', strength: 0.85 },
      { lat: -31, lon: -40, r: 4.0, color: '#a8c4ee', strength: 0.35 },
    ],
  },
};

const FAR = 8000000;
const STAR_R = 5000000;

/* 太阳视直径：地球上看 0.533°，按距离反比 */
const sunAngleDeg = (au) => 0.533 / au;

/* ---------------- 地球贴图（NASA Blue Marble） ---------------- */

function loadEarthTextures() {
  const base = new URL('../vendor/planets/', import.meta.url);
  return new Promise((resolve, reject) => {
    const imgs = {};
    const files = {
      albedo: 'earth_atmos_2048.jpg',
      clouds: 'earth_clouds_1024.png',
      normal: 'earth_normal_2048.jpg',
      spec: 'earth_specular_2048.jpg',
    };
    const keys = Object.keys(files);
    let left = keys.length;
    for (const key of keys) {
      const img = new Image();
      img.onload = () => {
        imgs[key] = img;
        if (--left === 0) resolve(blendEarth(imgs));
      };
      img.onerror = () => reject(new Error('地球贴图加载失败：' + files[key]));
      img.src = new URL(files[key], base).href;
    }
  });
}

/**
 * 合成地球贴图：
 *  · 反照率 = Blue Marble + 云层（叠上去；云单独做一层壳在这个尺度上收益不大）
 *  · 法线 = three 提供的地球法线图（本来就是切空间）
 *  · 高光 = 海洋掩膜（只有海面反光，陆地是哑的）
 * 三张都转成线性/原始数值后做成 DataTexture，避免自定义着色器里再做 sRGB 解码。
 */
function blendEarth(imgs) {
  const W = imgs.albedo.naturalWidth;
  const H = imgs.albedo.naturalHeight;

  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const ctx = cv.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(imgs.albedo, 0, 0, W, H);
  ctx.globalAlpha = 0.72;
  ctx.drawImage(imgs.clouds, 0, 0, W, H);
  ctx.globalAlpha = 1;

  const toTexture = (src, convert, w = W, h = H) => {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(src, 0, 0, w, h);
    const px = g.getImageData(0, 0, w, h).data;
    const out = new Uint8Array(w * h * 4);
    for (let i = 0; i < out.length; i += 4) {
      let r = px[i] / 255;
      let gg = px[i + 1] / 255;
      let b = px[i + 2] / 255;
      if (convert) {
        r = Math.pow(r, 2.2);
        gg = Math.pow(gg, 2.2);
        b = Math.pow(b, 2.2);
      }
      out[i] = Math.round(r * 255);
      out[i + 1] = Math.round(gg * 255);
      out[i + 2] = Math.round(b * 255);
      out[i + 3] = 255;
    }
    const tex = new THREE.DataTexture(out, w, h, THREE.RGBAFormat);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.generateMipmaps = true;
    tex.needsUpdate = true;
    return tex;
  };

  return {
    albedo: toTexture(cv, true),
    normal: toTexture(imgs.normal, false),
    spec: toTexture(imgs.spec, false),
  };
}

/* ---------------- 着色器 ---------------- */

const FRAG = /* glsl */ `
  precision highp float;
  varying vec3 vWorld;
  varying vec3 vNormal;
  varying vec3 vTangent;
  varying vec3 vBitangent;
  varying vec2 vUv;

  uniform sampler2D uAlbedoTex;
  uniform sampler2D uNormalTex;
  uniform sampler2D uSpecTex;
  uniform vec3 uSun;
  uniform vec3 uSunCol;
  uniform float uBump;
  uniform float uGain;
  uniform float uTerm;
  uniform float uLimb;
  uniform float uSpec;
  uniform float uHasSpec;
  uniform vec3 uAtmoCol;
  uniform float uAtmo;

  void main() {
    vec3 n = normalize(vNormal);
    vec3 T = normalize(vTangent);
    vec3 B = normalize(vBitangent);

    vec3 nm = texture2D(uNormalTex, vUv).xyz * 2.0 - 1.0;
    vec3 nB = normalize(n + (T * nm.x + B * nm.y) * uBump);

    vec3 albedo = texture2D(uAlbedoTex, vUv).rgb;

    vec3 V = normalize(cameraPosition - vWorld);
    vec3 L = normalize(uSun);

    float ndl = dot(nB, L);
    // 有厚大气的星：晨昏线不该是硬边；空气星（水星/火星）就是硬边
    float day = smoothstep(-uTerm, uTerm * 0.62, ndl);
    float mu = clamp(dot(nB, V), 0.0, 1.0);

    vec3 col = albedo * (uSunCol * max(ndl, 0.0) * uGain + vec3(0.0016, 0.0019, 0.0034));

    // 海洋镜面：只有海面反光
    if (uHasSpec > 0.5) {
      vec3 H = normalize(L + V);
      float s = pow(max(dot(nB, H), 0.0), 90.0);
      float mask = texture2D(uSpecTex, vUv).r;
      col += uSunCol * s * mask * uSpec * day;
    }

    col *= mix(1.0 - uLimb, 1.0, pow(mu, 0.5));
    col = mix(col * 0.012, col, day);

    /* 大气临边：直接在球面上算，不再套一层壳。
       套壳会看到"两层环"（壳的轮廓 + 星体轮廓各亮一圈），一眼就是假的。 */
    col += uAtmoCol * pow(1.0 - mu, 4.0) * uAtmo * day;

    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const VERT = /* glsl */ `
  varying vec3 vWorld;
  varying vec3 vNormal;
  varying vec3 vTangent;
  varying vec3 vBitangent;
  varying vec2 vUv;
  uniform float uFlat;

  void main() {
    // 椭球：y 方向压扁，法线按逆变换修正
    vec3 p = vec3(position.x, position.y * uFlat, position.z);
    vec3 nn = normalize(vec3(normal.x, normal.y / uFlat, normal.z));
    vec4 wp = modelMatrix * vec4(p, 1.0);

    vec3 nW = normalize(mat3(modelMatrix) * nn);
    /* 经度方向 = 球面 d(position)/du。
       three 的球面是 x = −cos(φ)sinθ、z = sin(φ)sinθ，所以 dP/du ∝ (z, 0, −x)。 */
    vec3 east = vec3(position.z, 0.0, -position.x);
    float el = length(east);
    vec3 tW = normalize(mat3(modelMatrix) * (el > 1e-4 ? east / el : vec3(1.0, 0.0, 0.0)));

    vWorld = wp.xyz;
    vNormal = nW;
    vTangent = normalize(tW - nW * dot(tW, nW));
    // 副切线 = N × T（指北）：切空间要右手系，写反了坑会翻成鼓包
    vBitangent = cross(nW, vTangent);
    vUv = uv;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

function makeGlowTexture(size = 256) {
  const cv = document.createElement('canvas');
  cv.width = size;
  cv.height = size;
  const ctx = cv.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.14, 'rgba(255,248,232,0.55)');
  g.addColorStop(0.38, 'rgba(255,233,196,0.12)');
  g.addColorStop(1, 'rgba(255,214,160,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/* 1×1 黑贴图：没有高光贴图的星球用它占位（避免采样未绑定的 sampler） */
function blackTexture() {
  const tex = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1, THREE.RGBAFormat);
  tex.needsUpdate = true;
  return tex;
}

/* ---------------- 场景 ---------------- */

export class PlanetCloseup {
  /**
   * @param {THREE.WebGLRenderer} renderer
   * @param {HTMLCanvasElement} canvas
   * @param {object} film 提供 renderExternal() 的后期宿主（surface 实例）
   */
  constructor(renderer, canvas, film = null) {
    this.canvas = canvas;
    this.renderer = renderer;
    this.film = film;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(58, 1, 20, FAR);

    this.t = 0;
    this.yaw = 0;
    this.pitch = 0;
    this.targetYaw = 0;
    this.targetPitch = 0;

    this.SUN_DIR = new THREE.Vector3(0, 0, 1);
    this.uSun = { value: this.SUN_DIR.clone() };
    this.uSunCol = { value: new THREE.Color('#fffaf2') };
    this.uTime = { value: 0 };

    this._mapCache = new Map();
    this._black = blackTexture();

    this._buildStars();
    this._buildSun();
    this.resize();
  }

  /* ---------------- 星空（所有行星共用） ---------------- */

  _buildStars() {
    const N = 3600;
    const pos = new Float32Array(N * 3);
    const col = new Float32Array(N * 3);
    const size = new Float32Array(N);
    const rnd = (i, k) => {
      const h = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453123;
      return h - Math.floor(h);
    };
    for (let i = 0; i < N; i++) {
      const u = rnd(i, 1) * 2 - 1;
      const phi = rnd(i, 2) * Math.PI * 2;
      const s = Math.sqrt(Math.max(0, 1 - u * u));
      pos[i * 3] = Math.cos(phi) * s * STAR_R;
      pos[i * 3 + 1] = u * STAR_R;
      pos[i * 3 + 2] = Math.sin(phi) * s * STAR_R;
      const t = rnd(i, 3);
      const b = 0.42 + rnd(i, 4) * 0.58;
      col[i * 3] = (0.72 + 0.28 * t) * b;
      col[i * 3 + 1] = (0.80 + 0.1 * (1 - Math.abs(t - 0.5) * 2)) * b;
      col[i * 3 + 2] = (1.0 - 0.28 * t) * b;
      size[i] = 1.2 + Math.pow(rnd(i, 5), 3) * 5.0;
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
      uniforms: { uTime: this.uTime },
      vertexColors: true,
      vertexShader: /* glsl */ `
        attribute float aSize;
        varying vec3 vCol;
        uniform float uTime;
        void main() {
          vCol = color;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = aSize * (0.92 + 0.18 * sin(uTime * 1.1 + position.x * 0.001));
        }
      `,
      fragmentShader: /* glsl */ `
        precision highp float;
        varying vec3 vCol;
        void main() {
          vec2 d = gl_PointCoord - 0.5;
          float r = length(d);
          if (r > 0.5) discard;
          float a = pow(1.0 - r * 2.0, 2.2);
          gl_FragColor = vec4(vCol * 1.25, a);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    });
    this.stars = new THREE.Points(geo, mat);
    this.stars.frustumCulled = false;
    this.stars.renderOrder = -5;
    this.scene.add(this.stars);
  }

  _buildSun() {
    const tex = makeGlowTexture();
    this.sunGlow = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: tex,
        color: 0xfff2da,
        transparent: true,
        depthWrite: false,
        depthTest: false,
        blending: THREE.AdditiveBlending,
        opacity: 0.9,
        fog: false,
      })
    );
    this.sunGlow.renderOrder = 6;
    this.scene.add(this.sunGlow);

    this.sunCore = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: tex,
        color: 0xfffdf6,
        transparent: true,
        depthWrite: false,
        depthTest: false,
        blending: THREE.AdditiveBlending,
        opacity: 1,
        fog: false,
      })
    );
    this.sunCore.renderOrder = 7;
    this.scene.add(this.sunCore);
  }

  /* ---------------- 切到某颗行星 ---------------- */

  setPlanet(id) {
    const setup = PLANET_SETUP[id];
    if (!setup) return;
    if (this.currentId === id) return;

    this.currentId = id;
    this.setup = setup;

    // 太阳方向：镜头轴与太阳方向的夹角 = 相位角
    const phase = (setup.phaseDeg * Math.PI) / 180;
    const sunAz = setup.camAz + phase;
    const sunLat = setup.camLat * 0.45;
    this.SUN_DIR.set(
      Math.sin(sunAz) * Math.cos(sunLat),
      Math.sin(sunLat),
      Math.cos(sunAz) * Math.cos(sunLat)
    ).normalize();
    this.uSun.value.copy(this.SUN_DIR);

    this.camDist = setup.camDistR * setup.rKm;

    // 拆掉旧的星球 / 大气壳
    for (const key of ['planetHolder']) {
      const obj = this[key];
      if (obj) {
        this.scene.remove(obj);
        obj.traverse((o) => {
          o.geometry?.dispose?.();
          o.material?.dispose?.();
        });
        this[key] = null;
      }
    }

    const tex = this._texturesFor(id);
    this._buildPlanetMesh(setup, tex);

    // 太阳视直径按真实距离给（木星上看太阳只有 0.1°）
    const angRad = (sunAngleDeg(setup.au) * Math.PI) / 180;
    const D = 2 * STAR_R * 0.9 * Math.tan(angRad * 0.5);
    this.sunCore.position.copy(this.SUN_DIR).multiplyScalar(STAR_R * 0.9 - 5000);
    this.sunCore.scale.setScalar(Math.max(D, 900));
    this.sunGlow.position.copy(this.SUN_DIR).multiplyScalar(STAR_R * 0.9);
    this.sunGlow.scale.setScalar(Math.max(D * 7.5, 45000));

    this._placeCamera(0, 0);
  }

  _texturesFor(id) {
    if (this._mapCache.has(id)) return this._mapCache.get(id);

    if (id === 'earth') {
      // 地球用实测贴图：异步加载，先挂占位，加载完再换上去
      const holder = { pending: true, albedo: null, normal: null, spec: null };
      this._mapCache.set(id, holder);
      loadEarthTextures()
        .then((maps) => {
          Object.assign(holder, maps, { pending: false });
          if (this.currentId === 'earth') this._applyTextures(holder);
        })
        .catch((e) => {
          console.error('[planet] 地球贴图加载失败，退回程序化表面', e);
          const fb = buildSurfaceMap({ ...MAP_CFG.mars, rKm: 6378.1, size: 1280 });
          Object.assign(holder, { albedo: fb.albedo, normal: fb.normal, spec: null, pending: false });
          if (this.currentId === 'earth') this._applyTextures(holder);
        });
      return holder;
    }

    const cfg = MAP_CFG[id];
    const map = buildSurfaceMap({ ...cfg, rKm: PLANET_SETUP[id].rKm, size: 2048, seed: 20261210 });
    const out = { albedo: map.albedo, normal: map.normal, spec: null };
    this._mapCache.set(id, out);
    console.info(`[planet] ${id} 表面合成 ${map.stats.ms} ms`);
    return out;
  }

  _applyTextures(tex) {
    const u = this.planet?.material?.uniforms;
    if (!u) return;
    if (tex.albedo) u.uAlbedoTex.value = tex.albedo;
    if (tex.normal) u.uNormalTex.value = tex.normal;
    u.uSpecTex.value = tex.spec ?? this._black;
    u.uHasSpec.value = tex.spec ? 1 : 0;
  }

  _buildPlanetMesh(setup, tex) {
    const holder = new THREE.Group();
    // 自转轴倾角：天王星几乎躺着转（97.8°），金星是倒着转（177.4°）
    holder.rotation.z = (setup.tiltDeg * Math.PI) / 180;

    const geo = new THREE.SphereGeometry(setup.rKm, 192, 128);
    const mat = new THREE.ShaderMaterial({
      toneMapped: true,
      uniforms: {
        uAlbedoTex: { value: tex.albedo ?? this._black },
        uNormalTex: { value: tex.normal ?? this._black },
        uSpecTex: { value: tex.spec ?? this._black },
        uHasSpec: { value: tex.spec ? 1 : 0 },
        uSun: this.uSun,
        uSunCol: this.uSunCol,
        uTime: this.uTime,
        uFlat: { value: setup.polarKm / setup.rKm },
        uBump: { value: setup.bump ?? 1 },
        uGain: { value: setup.gain ?? 2 },
        uTerm: { value: setup.terminator ?? 0.05 },
        uLimb: { value: setup.limb ?? 0.45 },
        uSpec: { value: setup.spec ?? 0 },
        uAtmoCol: { value: new THREE.Color(setup.atmo?.color ?? '#ffffff') },
        uAtmo: { value: setup.atmo ? setup.atmo.strength * 0.55 : 0 },
      },
      vertexShader: VERT,
      fragmentShader: FRAG,
    });
    this.planet = new THREE.Mesh(geo, mat);
    this.planet.frustumCulled = false;
    holder.add(this.planet);
    this.scene.add(holder);
    this.planetHolder = holder;
  }

  /* ---------------- 机位 ---------------- */

  _placeCamera(dYaw, dPitch) {
    const s = this.setup;
    if (!s) return;
    const lat = s.camLat + dPitch;
    const az = s.camAz + dYaw;
    const y = Math.sin(lat) * this.camDist;
    const r = Math.cos(lat) * this.camDist;
    this.camera.position.set(Math.sin(az) * r, y, Math.cos(az) * r);
    this.camera.lookAt(0, 0, 0);
  }

  /* ---------- 交互 ---------- */

  activate() {
    this.targetYaw = 0;
    this.targetPitch = 0;
  }

  look(nx, ny) {
    this.targetYaw = (0.5 - nx) * 0.20;
    this.targetPitch = (0.5 - ny) * 0.11;
  }

  holdLook() {
    this.targetYaw = this.yaw;
    this.targetPitch = this.pitch;
  }

  /* ---------- 每帧 ---------- */

  update(dt) {
    if (!this.canvas.clientWidth || !this.canvas.clientHeight) return;
    if (!this.setup) return;
    this.t += dt;
    this.uTime.value = this.t;

    const k = 1 - Math.exp(-dt * 4);
    this.yaw += (this.targetYaw - this.yaw) * k;
    this.pitch += (this.targetPitch - this.pitch) * k;

    const driftYaw = Math.sin(this.t * 0.018) * 0.010;
    const driftPitch = Math.sin(this.t * 0.015 + 1.1) * 0.005;
    this._placeCamera(this.yaw + driftYaw, this.pitch + driftPitch);
    if (this.planet) this.planet.rotation.y += dt * (this.setup.spin ?? 0.02);

    this.stars.position.copy(this.camera.position);

    if (this.film) {
      if (this.film.noPost) this.renderer.render(this.scene, this.camera);
      else this.film.renderExternal(this.scene, this.camera, this.SUN_DIR);
    } else {
      this.renderer.setRenderTarget(null);
      this.renderer.render(this.scene, this.camera);
    }
  }

  /* ---------- 命中判定 / 投影 ---------- */

  projectPlanet() {
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    const p = new THREE.Vector3(0, 0, 0).project(this.camera);
    const dist = this.camera.position.length();
    const rKm = this.setup ? this.setup.rKm : 1;
    const radiusPx = ((rKm / (dist * Math.tan((this.camera.fov * Math.PI) / 360))) * h) / 2;
    return { x: (p.x * 0.5 + 0.5) * w, y: (-p.y * 0.5 + 0.5) * h, radiusPx, visible: p.z < 1 };
  }

  hitTest(px, py) {
    const p = this.projectPlanet();
    const d = Math.hypot(px - p.x, py - p.y);
    return { hit: p.visible && d < p.radiusPx * 1.04, cx: p.x, cy: p.y, dist: d, reach: p.radiusPx };
  }

  project() {
    return { visible: false, x: 0, y: 0 };
  }

  resize() {
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }
}
