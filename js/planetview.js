import * as THREE from 'three';
import { wrapSurfaceTextures } from './surface-map.js';
import { MOON_SKY } from './layers.js';

/* ============================================================
   行星 · 近景（通用；土星另有自己的四级流程，不在这里）

   这是"土星近景那条渲染路径"的通用版：
     · 1 单位 = 1 km；机位按星体半径的固定倍数摆（各行星画面占比一致）
     · 球面着色器采样「反照率 + 法线」两张贴图，晨昏线按各星大气厚度给软硬
     · 星空点云 + 太阳双层 Sprite（太阳视直径按真实距离给）
     · 画面借 surface.renderExternal() 那套后期链（HDR → 泛光 → ACES → 调色/颗粒）

   表面来源分两类：
     · 岩石星 / 气态星：js/surface-map-core.js 在 Worker 里合成（撞击坑 / 纬向云带）
     · 地球：NASA Blue Marble 实测贴图（vendor/planets/），程序化大陆一眼就"不是地球"

   ── 两条不能破坏的性能约束 ────────────────────────────────
   1) 贴图合成必须在 Worker 里：4096×2048 的坑场要 1–2 秒，放主线程就是一次
      明显卡顿（实测切场景时画面冻住约 0.4 秒）。这里用 Worker + 两级进度：
      1024 先顶上（几毫秒），4096 算完替换。
   2) **一个材质、一个几何体，全程复用**：以前每换一颗行星都新建 ShaderMaterial，
      结果首次渲染要重新编译着色器（几百毫秒）。现在换星只改 uniform / 缩放 / 倾角。
   ============================================================ */

/* 天文数据：半径 / 极半径 km、距日 AU、自转轴倾角（NASA NSSDCA 行星事实表，2026-11 版） */
export const PLANET_SETUP = {
  mercury: {
    name: '水星', rKm: 2440.5, polarKm: 2438.3, au: 0.387, tiltDeg: 0.03,
    camDistR: 3.9, camLat: 0.22, camAz: 0.42, phaseDeg: 68,
    kind: 'rocky', map: 'mercury', gain: 2.2, bump: 1.0, spin: 0.008,
    terminator: 0.048, limb: 0.50, base: '#6b665f',
    atmo: null,
  },
  venus: {
    name: '金星', rKm: 6051.8, polarKm: 6051.8, au: 0.723, tiltDeg: 177.4,
    camDistR: 4.0, camLat: 0.18, camAz: 0.42, phaseDeg: 76,
    kind: 'clouds', map: 'venus', gain: 1.45, bump: 0.35, spin: 0.003,
    terminator: 0.55, limb: 0.35, base: '#e2d3b4',
    atmo: { color: '#efe0b4', strength: 1.0, scale: 1.022 },
  },
  earth: {
    name: '地球', rKm: 6378.1, polarKm: 6356.8, au: 1.0, tiltDeg: 23.4,
    camDistR: 3.9, camLat: 0.20, camAz: 0.42, phaseDeg: 62,
    kind: 'earth', gain: 1.55, bump: 1.0, spin: 0.03, spec: 0.45,
    terminator: 0.26, limb: 0.45, base: '#2f6ab0',
    atmo: { color: '#6ea8ff', strength: 0.95, scale: 1.013 },
  },
  mars: {
    name: '火星', rKm: 3396.2, polarKm: 3376.2, au: 1.524, tiltDeg: 25.2,
    camDistR: 3.9, camLat: 0.10, camAz: 0.42, phaseDeg: 64,
    kind: 'rocky', map: 'mars', gain: 1.55, bump: 1.0, spin: 0.03,
    terminator: 0.14, limb: 0.55, base: '#9d7256',
    atmo: { color: '#d8a684', strength: 0.16, scale: 1.006 },
  },
  jupiter: {
    name: '木星', rKm: 71492, polarKm: 66854, au: 5.203, tiltDeg: 3.1,
    camDistR: 3.5, camLat: -0.20, camAz: 0.42, phaseDeg: 46,
    kind: 'clouds', map: 'jupiter', gain: 1.05, bump: 0.7, spin: 0.04,
    terminator: 0.36, limb: 0.40, base: '#c9b795',
    atmo: { color: '#e3d3b4', strength: 0.42, scale: 1.008 },
  },
  uranus: {
    name: '天王星', rKm: 25559, polarKm: 24973, au: 19.19, tiltDeg: 97.8,
    camDistR: 3.6, camLat: 0.30, camAz: 0.42, phaseDeg: 58,
    kind: 'clouds', map: 'uranus', gain: 1.0, bump: 0.4, spin: 0.02,
    terminator: 0.52, limb: 0.42, base: '#9cc9ce',
    atmo: { color: '#a8e2e8', strength: 0.55, scale: 1.01 },
  },
  neptune: {
    name: '海王星', rKm: 24764, polarKm: 24341, au: 30.07, tiltDeg: 28.3,
    camDistR: 3.6, camLat: -0.18, camAz: 0.42, phaseDeg: 58,
    kind: 'clouds', map: 'neptune', gain: 1.15, bump: 0.4, spin: 0.03,
    terminator: 0.52, limb: 0.42, base: '#2c457f',
    atmo: { color: '#8fa8e8', strength: 0.55, scale: 1.01 },
  },
};

/* 程序化表面配方（地球不用，见 loadEarthTextures） */
export const MAP_CFG = {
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
    /* 环带色按 NASA PIA22946（Jupiter Marble）取样：
       亮区 #c9beaf / 中带 #968672 / 暗带 #695d4f / 大红斑 #9b5124 */
    bands: [
      { t: 0.0, color: '#6b5f52' },
      { t: 0.06, color: '#8e8070' },
      { t: 0.12, color: '#c9beaf' },
      { t: 0.18, color: '#7d6a52' },
      { t: 0.26, color: '#dcd4c6' },
      { t: 0.33, color: '#7a6549' },
      { t: 0.4, color: '#e6dfd2' },
      { t: 0.47, color: '#8b7154' },
      { t: 0.54, color: '#e2dacb' },
      { t: 0.62, color: '#83694c' },
      { t: 0.7, color: '#d3c9b8' },
      { t: 0.78, color: '#6f5c46' },
      { t: 0.86, color: '#b5a894' },
      { t: 0.93, color: '#6a5f50' },
      { t: 1.0, color: '#5e5344' },
    ],
    // 大红斑：22°S，直径约 1.6 万 km
    spots: [{ lat: -20, lon: -66, r: 10.5, color: '#9b5124', strength: 0.72 }],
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

/* 贴图尺寸：先出 1024 顶上，再算 4096（4096 宽对 390 px 的盘面 ≈ 1:1） */
const TEX_PREVIEW = 2048;
const TEX_FULL = 4096;

/* 太阳视直径：地球上看 0.533°，按距离反比 */
const sunAngleDeg = (au) => 0.533 / au;

/* ---------------- 地球贴图（NASA Blue Marble） ---------------- */

/* 真实影像：vendor/planets/<id>.jpg（Solar System Scope，CC BY 4.0）。
   有就用真图，没有（或加载失败）才退回 Worker 合成的程序化表面。 */
const REAL_TEX = {
  mercury: 'mercury.jpg',
  venus: 'venus.jpg',
  mars: 'mars.jpg',
  jupiter: 'jupiter.jpg',
  uranus: 'uranus.jpg',
  neptune: 'neptune.jpg',
  saturn: 'saturn.jpg',
};

function loadRealTexture(id) {
  const file = REAL_TEX[id];
  if (!file) return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const tex = new THREE.Texture(img);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.ClampToEdgeWrapping;
      tex.anisotropy = 8;
      tex.needsUpdate = true;
      resolve({ albedo: tex, normal: null, spec: null, stage: 'full', real: true });
    };
    img.onerror = () => resolve(null);
    img.src = new URL('../vendor/planets/' + file, import.meta.url).href;
  });
}

function loadEarthImages() {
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
        if (--left === 0) resolve(imgs);
      };
      img.onerror = () => reject(new Error('地球贴图加载失败：' + files[key]));
      img.src = new URL(files[key], base).href;
    }
  });
}

/** 反照率 + 云层 合成到一张等距圆柱 canvas（近景和大小对比浮层共用这一份） */
function earthAlbedoCanvas(imgs) {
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
  return cv;
}

/** 给大小对比浮层用：要的是合成后的图，不是 three 贴图 */
export function loadEarthAlbedoCanvas() {
  return loadEarthImages().then(earthAlbedoCanvas);
}

function loadEarthTextures() {
  return loadEarthImages().then(blendEarth);
}

/**
 * 合成地球贴图：
 *  · 反照率 = Blue Marble + 云层
 *  · 法线 = three 提供的地球法线图（本来就是切空间）
 *  · 高光 = 海洋掩膜（只有海面反光，陆地是哑的）
 */
function blendEarth(imgs) {
  const W = imgs.albedo.naturalWidth;
  const H = imgs.albedo.naturalHeight;

  const cv = earthAlbedoCanvas(imgs);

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
  uniform float uBandAmt;   // 冰巨星：影像太平时补一层纬向带纹
  uniform float uSpotAmt;   // 海王星大暗斑
  uniform vec3 uSpotDir;
  uniform float uStreakAmt; // 金星：云顶的 Y 形暗纹（紫外线影像里才明显）

  float h21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }
  float vn2(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), u.x),
               mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), u.x), u.y);
  }
  float fbm2(vec2 p) {
    float s = 0.0, a = 0.5;
    mat2 rot = mat2(0.80, 0.60, -0.60, 0.80);
    for (int i = 0; i < 4; i++) { s += a * vn2(p); p = rot * p * 2.03; a *= 0.5; }
    return s;
  }

  void main() {
    vec3 n = normalize(vNormal);
    vec3 T = normalize(vTangent);
    vec3 B = normalize(vBitangent);

    vec3 nm = texture2D(uNormalTex, vUv).xyz * 2.0 - 1.0;
    vec3 nB = normalize(n + (T * nm.x + B * nm.y) * uBump);

    vec3 albedo = texture2D(uAlbedoTex, vUv).rgb;

    /* 冰巨星的影像几乎是纯色，直接贴会像一块蓝塑料。
       按纬度补一层很弱的带纹；海王星再给一个暗斑（1989 年旅行者 2 号拍到的那只）。 */
    if (uBandAmt > 0.001) {
      float lat0 = asin(clamp(normalize(vNormal).y, -1.0, 1.0));
      float bb = sin(lat0 * 22.0 + 1.2) * 0.5 + sin(lat0 * 7.0 - 0.6) * 0.5;
      albedo *= 1.0 + uBandAmt * bb * 0.55;
    }
    if (uSpotAmt > 0.001) {
      float dd = distance(normalize(vNormal), normalize(uSpotDir));
      float oval = smoothstep(0.34, 0.20, dd);
      albedo = mix(albedo, albedo * vec3(0.42, 0.55, 0.92), oval * uSpotAmt);
    }

    /* 金星：可见光下云顶几乎是均匀的硫酸云，照片本来就"平"。
       但紫外线影像里有一大片 Y 形暗纹（日本拂晓号拍得最清楚），
       这里按经纬画一层，让它不像一块塑料。 */
    if (uStreakAmt > 0.001) {
      vec3 nl = normalize(vNormal);
      float lon0 = atan(nl.z, nl.x);
      float lat1 = asin(clamp(nl.y, -1.0, 1.0));
      float swirl = fbm2(vec2(lon0 * 1.6 + lat1 * 1.2, lat1 * 5.0 + 3.0));
      float y1 = fbm2(vec2(lon0 * 3.2 - lat1 * 2.0, lat1 * 12.0));
      float streak = (swirl - 0.5) * 0.6 + (y1 - 0.5) * 0.4;
      albedo *= 1.0 + streak * uStreakAmt * 0.30;
      // 极区略暗（金星极冠的霾）
      float pole = smoothstep(0.72, 1.0, abs(nl.y));
      albedo *= 1.0 - pole * 0.10 * uStreakAmt;
    }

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
      float s = pow(max(dot(nB, H), 0.0), 220.0);
      float mask = texture2D(uSpecTex, vUv).r;
      // 高光收窄、减弱：原来一颗大光斑糊在太平洋上
      col += uSunCol * s * mask * uSpec * 0.45 * day;
    }

    col *= mix(1.0 - uLimb, 1.0, pow(mu, 0.5));
    col = mix(col * 0.012, col, day);

    /* 大气临边：直接在球面上算，不套壳（套壳会看到"两层环"） */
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
    // 几何体是单位球，由 mesh.scale 放大到实际半径；椭球在这里压扁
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

function solidTexture(hex) {
  const c = new THREE.Color(hex);
  const data = new Uint8Array([
    Math.round(c.r * 255), Math.round(c.g * 255), Math.round(c.b * 255), 255,
  ]);
  const tex = new THREE.DataTexture(data, 1, 1, THREE.RGBAFormat);
  tex.needsUpdate = true;
  return tex;
}


/* 卫星在近景层里的样子：一个有明暗的球。
   以前是加色混合的 Sprite，看着就是个亮点，外面还套一圈夸张的金环。 */
const MOON_VERT = /* glsl */ `
  varying vec3 vWorld;
  varying vec3 vNrm;
  varying vec3 vLocal;
  void main() {
    vLocal = normalize(position);
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorld = wp.xyz;
    vNrm = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const MOON_FRAG = /* glsl */ `
  precision highp float;
  varying vec3 vWorld;
  varying vec3 vNrm;
  varying vec3 vLocal;
  uniform vec3 uSun, uSunCol, uA, uB;
  uniform float uSeed, uGain;

  float h21(vec3 p) {
    p = fract(p * 0.3183099 + vec3(0.71, 0.113, 0.419));
    p *= 17.0;
    return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
  }
  float vn3(vec3 p) {
    vec3 i = floor(p), f = fract(p);
    vec3 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(mix(h21(i), h21(i + vec3(1,0,0)), u.x), mix(h21(i + vec3(0,1,0)), h21(i + vec3(1,1,0)), u.x), u.y),
      mix(mix(h21(i + vec3(0,0,1)), h21(i + vec3(1,0,1)), u.x), mix(h21(i + vec3(0,1,1)), h21(i + vec3(1,1,1)), u.x), u.y),
      u.z);
  }
  float fbm3(vec3 p) {
    float s = 0.0, a = 0.5;
    for (int i = 0; i < 4; i++) { s += a * vn3(p); p *= 2.03; a *= 0.5; }
    return s;
  }

  void main() {
    vec3 N = normalize(vNrm);
    vec3 L = normalize(uSun);

    // 表面斑驳（老坑地 / 冰面 / 硫磺都靠这个区分）
    float n = fbm3(vLocal * 3.0 + uSeed);
    float pits = 1.0 - smoothstep(0.0, 0.055, abs(fbm3(vLocal * 11.0 + uSeed * 2.0) - 0.5));
    vec3 alb = mix(uB, uA, smoothstep(0.34, 0.72, n));
    alb *= 0.86 + 0.24 * pits;

    float ndl = dot(N, L);
    float day = smoothstep(-0.08, 0.22, ndl);
    vec3 col = alb * (uSunCol * max(ndl, 0.0) * uGain + vec3(0.020, 0.024, 0.036));
    col = mix(col * 0.03, col, day);

    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

/* 卫星外面那圈细环：只表示"这里能点" */
function makeMoonTexture() {
  const S = 128;
  const cv = document.createElement('canvas');
  cv.width = S;
  cv.height = S;
  const ctx = cv.getContext('2d');
  const g = ctx.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  g.addColorStop(0, 'rgba(255,251,240,1)');
  g.addColorStop(0.42, 'rgba(250,241,220,0.98)');
  g.addColorStop(0.55, 'rgba(232,216,188,0.4)');
  g.addColorStop(1, 'rgba(190,168,140,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/* 卫星外面那圈细环：只表示"这里能点"，不改变大小 */
function makeRingMarkerTexture() {
  const S = 256;
  const cv = document.createElement('canvas');
  cv.width = S;
  cv.height = S;
  const ctx = cv.getContext('2d');
  ctx.strokeStyle = 'rgba(255, 226, 176, 0.95)';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(S / 2, S / 2, S / 2 - 10, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255, 236, 200, 0.35)';
  ctx.lineWidth = 12;
  ctx.beginPath();
  ctx.arc(S / 2, S / 2, S / 2 - 10, 0, Math.PI * 2);
  ctx.stroke();
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function flatNormalTexture() {
  const tex = new THREE.DataTexture(new Uint8Array([128, 128, 255, 255]), 1, 1, THREE.RGBAFormat);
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

    this._cache = new Map(); // id → { albedo, normal, spec, stage }
    this._inflight = new Set();
    this._flatNormal = flatNormalTexture();
    this._solid = new Map(); // 占位纯色贴图
    this._black = solidTexture('#000000');

    this.moonGroup = new THREE.Group();
    this.scene.add(this.moonGroup);
    this.moonSprites = {};
    this._moonTex = makeMoonTexture();
    this._ringTex = makeRingMarkerTexture();

    this._buildStars();
    this._buildSun();
    this._buildPlanetRig();
    this._startWorker();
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
      col[i * 3 + 1] = (0.8 + 0.1 * (1 - Math.abs(t - 0.5) * 2)) * b;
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

  /* ---------------- 星球本体：一个几何体 + 一个材质，全程复用 ---------------- */

  _buildPlanetRig() {
    this._geo = new THREE.SphereGeometry(1, 192, 128);
    this._mat = new THREE.ShaderMaterial({
      toneMapped: true,
      uniforms: {
        uAlbedoTex: { value: this._black },
        uNormalTex: { value: this._flatNormal },
        uSpecTex: { value: this._black },
        uHasSpec: { value: 0 },
        uSun: this.uSun,
        uSunCol: this.uSunCol,
        uTime: this.uTime,
        uFlat: { value: 1 },
        uBump: { value: 1 },
        uGain: { value: 2 },
        uTerm: { value: 0.05 },
        uLimb: { value: 0.45 },
        uSpec: { value: 0 },
        uAtmoCol: { value: new THREE.Color('#ffffff') },
        uAtmo: { value: 0 },
        uBandAmt: { value: 0 },
        uSpotAmt: { value: 0 },
        uSpotDir: { value: new THREE.Vector3(0.3, -0.18, 0.94) },
        uStreakAmt: { value: 0 },
      },
      vertexShader: VERT,
      fragmentShader: FRAG,
    });

    this.planet = new THREE.Mesh(this._geo, this._mat);
    this.planet.frustumCulled = false;
    this.planet.visible = false;
    this.holder = new THREE.Group();
    this.holder.add(this.planet);
    this.scene.add(this.holder);

    // 启动时就把着色器编译掉，别等第一次切场景（那一下要几百毫秒）
    this.planet.visible = true;
    this.holder.scale.setScalar(1000);
    try {
      this.renderer.compile(this.scene, this.camera);
    } catch {
      /* 编译预热的失败不影响后面渲染 */
    }
    this.planet.visible = false;
  }

  _startWorker() {
    try {
      this._worker = new Worker(new URL('./surface-map-worker.js', import.meta.url), {
        type: 'module',
      });
      this._worker.onmessage = (e) => this._onWorker(e.data);
      this._worker.onerror = (e) => console.error('[planet] 贴图 Worker 出错', e.message);
    } catch (e) {
      console.error('[planet] Worker 不可用，退回主线程合成', e);
      this._worker = null;
    }
  }

  _onWorker(msg) {
    const { id, stage, error } = msg;
    this._inflight.delete(id);
    if (error || !id) {
      console.error('[planet] 贴图合成失败', id, error);
      return;
    }
    const tex = wrapSurfaceTextures(msg);
    const prev = this._cache.get(id);
    const entry = { albedo: tex.albedo, normal: tex.normal, spec: prev?.spec ?? null, stage };

    // 预览版到了：先换上（如果正停在这颗星上）
    if (stage === 'preview') {
      if (prev?.stage === 'full') {
        // 已经有高清版了，丢掉这次的预览
        tex.albedo.dispose();
        tex.normal.dispose();
        return;
      }
      if (prev) {
        prev.albedo?.dispose();
        prev.normal?.dispose();
      }
      this._cache.set(id, entry);
      if (this.currentId === id) this._applyTextures(entry);
      return;
    }

    // 高清版到了：换掉预览、清掉其他星的贴图（显存吃紧）
    if (prev && prev.albedo !== tex.albedo) {
      prev.albedo?.dispose();
      prev.normal?.dispose();
    }
    this._cache.set(id, entry);
    if (this.currentId === id) this._applyTextures(entry);
    this._evictExcept(id);
    console.info(
      `[planet] ${id} 表面贴图 ${msg.W}×${msg.H} 就绪（${msg.stats?.ms ?? '?'} ms）`
    );
  }

  _evictExcept(keepId) {
    for (const [id, entry] of this._cache) {
      if (id === keepId) continue;
      entry.albedo?.dispose();
      entry.normal?.dispose();
      entry.spec?.dispose?.();
      this._cache.delete(id);
    }
  }

  /** 提前开始合成（用户刚选中行星时就调，等真进场时贴图往往已经好了） */
  preload(id) {
    if (!PLANET_SETUP[id]) return;
    if (this._cache.has(id) || this._inflight.has(id)) return;
    if (id === 'earth') {
      this._loadEarth();
      return;
    }
    // 有真实影像就优先用，合成贴图只作退路
    if (REAL_TEX[id]) {
      this._inflight.add(id);
      loadRealTexture(id).then((entry) => {
        this._inflight.delete(id);
        if (!entry) {
          this._inflight.delete(id);
          this._requestSynth(id);
          return;
        }
        this._cache.set(id, entry);
        if (this.currentId === id) this._applyTextures(entry);
      });
      return;
    }
    this._requestSynth(id);
  }

  /** 程序化合成（Worker）：真实影像缺失时的退路 */
  _requestSynth(id) {
    if (this._cache.has(id) || this._inflight.has(id)) return;
    const cfg = MAP_CFG[id];
    if (!cfg) return;
    this._inflight.add(id);
    if (this._worker) {
      this._worker.postMessage({
        id,
        cfg: { ...cfg, rKm: PLANET_SETUP[id].rKm, seed: 20261210 },
        previewSize: TEX_PREVIEW,
        fullSize: TEX_FULL,
      });
    } else {
      // 没有 Worker 就退化成同步合成（会卡一下，但至少能用）
      const { buildSurfaceMap } = window.__surfaceMapSync ?? {};
      if (buildSurfaceMap) {
        const m = buildSurfaceMap({ ...cfg, rKm: PLANET_SETUP[id].rKm, seed: 20261210, size: TEX_FULL });
        this._cache.set(id, { albedo: m.albedo, normal: m.normal, spec: null, stage: 'full' });
        this._inflight.delete(id);
        if (this.currentId === id) this._applyTextures(this._cache.get(id));
      }
    }
  }

  _loadEarth() {
    if (this._cache.has('earth') || this._inflight.has('earth')) return;
    this._inflight.add('earth');
    loadEarthTextures()
      .then((maps) => {
        this._inflight.delete('earth');
        this._cache.set('earth', { ...maps, stage: 'full' });
        if (this.currentId === 'earth') this._applyTextures(this._cache.get('earth'));
        this._evictExcept('earth');
      })
      .catch((e) => {
        this._inflight.delete('earth');
        console.error('[planet] 地球贴图加载失败，退回程序化表面', e);
        this._cache.delete('earth');
        // 用火星那套配方凑一个能看的球
        const cfg = MAP_CFG.mars;
        this._inflight.add('earth');
        if (this._worker) {
          this._worker.postMessage({
            id: 'earth',
            cfg: { ...cfg, rKm: 6378.1, seed: 20261210 },
            previewSize: TEX_PREVIEW,
            fullSize: TEX_FULL,
          });
        }
      });
  }

  _applyTextures(tex) {
    const u = this._mat.uniforms;
    u.uAlbedoTex.value = tex.albedo ?? this._black;
    u.uNormalTex.value = tex.normal ?? this._flatNormal;
    if (tex.spec) {
      u.uSpecTex.value = tex.spec;
      u.uHasSpec.value = 1;
    } else {
      u.uSpecTex.value = this._black;
      u.uHasSpec.value = 0;
    }
  }

  _solidFor(id) {
    if (!this._solid.has(id)) {
      this._solid.set(id, solidTexture(PLANET_SETUP[id]?.base ?? '#777777'));
    }
    return this._solid.get(id);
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

    // 只改 uniform / 变换，不新建材质（新建就会重新编译着色器 → 卡一下）
    const u = this._mat.uniforms;
    u.uFlat.value = setup.polarKm / setup.rKm;
    u.uBump.value = setup.bump ?? 1;
    u.uGain.value = setup.gain ?? 2;
    u.uTerm.value = setup.terminator ?? 0.05;
    u.uLimb.value = setup.limb ?? 0.45;
    u.uSpec.value = setup.spec ?? 0;
    u.uAtmoCol.value.set(setup.atmo?.color ?? '#ffffff');
    u.uAtmo.value = setup.atmo ? setup.atmo.strength * 0.55 : 0;
    // 冰巨星的影像太"平"，按行星补带纹；海王星再加一只大暗斑
    u.uBandAmt.value = setup.bandAmt ?? (id === 'neptune' || id === 'uranus' ? 0.6 : 0);
    u.uSpotAmt.value = setup.spotAmt ?? (id === 'neptune' ? 0.9 : 0);
    u.uStreakAmt.value = setup.streakAmt ?? (id === 'venus' ? 1.0 : 0);
    {
      const saz = setup.camAz + 0.30;
      u.uSpotDir.value.set(Math.sin(saz), -0.16, Math.cos(saz)).normalize();
    }

    this.holder.scale.setScalar(setup.rKm);
    // 自转轴倾角：天王星 97.8°（几乎躺着转）、金星 177.4°（倒着转）
    this.holder.rotation.z = (setup.tiltDeg * Math.PI) / 180;
    this.holder.rotation.y = 0;
    this.planet.visible = true;

    // 贴图：有就用，没有先挂纯色然后把合成排上
    const entry = this._cache.get(id);
    if (entry) {
      this._applyTextures(entry);
    } else {
      const solid = this._solidFor(id);
      u.uAlbedoTex.value = solid;
      u.uNormalTex.value = this._flatNormal;
      u.uSpecTex.value = this._black;
      u.uHasSpec.value = 0;
      this.preload(id);
    }

    // 太阳视直径按真实距离给（木星上看太阳只有 0.1°）
    const angRad = (sunAngleDeg(setup.au) * Math.PI) / 180;
    const D = 2 * STAR_R * 0.9 * Math.tan(angRad * 0.5);
    this.sunCore.position.copy(this.SUN_DIR).multiplyScalar(STAR_R * 0.9 - 5000);
    this.sunCore.scale.setScalar(Math.max(D, 900));
    this.sunGlow.position.copy(this.SUN_DIR).multiplyScalar(STAR_R * 0.9);
    this.sunGlow.scale.setScalar(Math.max(D * 7.5, 45000));

    this._placeCamera(0, 0);
  }

  /**
   * 把卫星挂到近景的天空里（和土星近景那层一样：圆盘 + 可点细环）。
   * 位置用 layers.js 的 MOON_SKY（lon/lat/size 都是示意，真实视直径太小点不中）。
   */
  setMoons(moons) {
    for (const obj of [...this.moonGroup.children]) {
      this.moonGroup.remove(obj);
      obj.material?.dispose?.();
    }
    this.moonSprites = {};
    if (!this.setup || !moons) return;

    const rKm = this.setup.rKm;
    const camDist = this.camDist ?? 3.9 * rKm;
    moons.forEach((m, i) => {
      const sky = MOON_SKY[m.id];
      if (!sky) return;
      /* 摆位：以"镜头所在方位"为基准左右铺开（±1.3 rad），上下略微错开。
         以前用绝对经度，结果有卫星正好在镜头和星球之间，怼脸放得老大。 */
      const n = moons.length;
      // 全部铺在右侧弧上（左边是资料卡，铺过去会被挡）
      const spread = n > 1 ? 0.42 + (i / (n - 1)) * 1.75 : 0.5;
      const az = (this.setup.camAz ?? 0.42) + spread;
      const el = (sky.lat - 0.3) * 0.95 + (i % 2 ? 0.06 : -0.04);
      const rad = rKm * 2.0;
      const pos = new THREE.Vector3(
        Math.sin(az) * Math.cos(el) * rad,
        Math.sin(el) * rad,
        Math.cos(az) * Math.cos(el) * rad
      );

      // 半径由"视直径"换算：size 是弧度
      const moonR = Math.tan((sky.size ?? 0.03) * 0.5) * camDist;
      const ball = new THREE.Mesh(
        new THREE.SphereGeometry(1, 32, 24),
        new THREE.ShaderMaterial({
          uniforms: {
            uSun: this.uSun,
            uSunCol: this.uSunCol,
            uA: { value: new THREE.Color(sky.a ?? '#d8d4cc') },
            uB: { value: new THREE.Color(sky.b ?? '#6f6a62') },
            uSeed: { value: 3.7 + i * 5.13 },
            uGain: { value: 1.55 },
          },
          vertexShader: MOON_VERT,
          fragmentShader: MOON_FRAG,
        })
      );
      ball.position.copy(pos);
      ball.scale.setScalar(moonR);
      ball.renderOrder = 3;
      this.moonGroup.add(ball);

      // 可点的细环：贴着球外一点点，不是原来那种套在球外的巨大金圈
      const marker = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: this._ringTex,
          color: 0xffe2b0,
          transparent: true,
          depthWrite: false,
          depthTest: false,
          blending: THREE.AdditiveBlending,
          opacity: 0.1,
          fog: false,
        })
      );
      marker.position.copy(pos);
      marker.scale.setScalar(moonR * 1.62);
      marker.renderOrder = 4;
      this.moonGroup.add(marker);

      this.moonSprites[m.id] = ball;
    });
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
    // 进场后量一次"画面上这颗行星在哪"（解析投影和后期链输出会差一截）
    this._needCalib = true;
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

    if (this._needCalib) {
      this._needCalib = false;
      this._calibrateHitScreen();
    }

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
    // 轮廓按椭圆判定（rx / ry 各自量），准星压在星球本体上才算命中
    if (this.hitCenter && this.hitRx > 4 && this.hitRy > 4) {
      const dx = (px - this.hitCenter.x) / this.hitRx;
      const dy = (py - this.hitCenter.y) / this.hitRy;
      const d = Math.hypot(dx, dy);
      return {
        hit: d <= 1,
        cx: this.hitCenter.x,
        cy: this.hitCenter.y,
        dist: d * Math.min(this.hitRx, this.hitRy),
        reach: Math.min(this.hitRx, this.hitRy),
      };
    }
    const p = this.projectPlanet();
    const d = Math.hypot(px - p.x, py - p.y);
    return { hit: p.visible && d < p.radiusPx * 1.04, cx: p.x, cy: p.y, dist: d, reach: p.radiusPx };
  }

  project(key) {
    if (!key || key.indexOf('moon:') !== 0) return { visible: false, x: 0, y: 0 };
    const sprite = this.moonSprites[key.slice(5)];
    if (!sprite) return { visible: false, x: 0, y: 0 };
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    const p = sprite.position.clone().project(this.camera);
    const x = (p.x * 0.5 + 0.5) * w;
    const y = (-p.y * 0.5 + 0.5) * h;
    return {
      visible: p.z < 1 && x > -40 && x < w + 40 && y > -40 && y < h + 40,
      x,
      y,
    };
  }

  /** 用一帧红色掩码量出"画面上这颗行星真实的圆心和半径"（CSS 像素）
      解析投影和后期链输出实测会差一截，所以以画面为准；调用后必须紧接着正常渲染一帧。 */
  _calibrateHitScreen() {
    if (!this.planet || !this.setup) return;
    const film = this.film;
    const renderer = film ? film.renderer : this.renderer;
    const canvas = renderer.domElement;
    if (!canvas.clientWidth || (typeof document !== 'undefined' && document.hidden)) return;
    const gl = renderer.getContext();

    const hidden = [];
    for (const o of this.scene.children) {
      if (o !== this.holder && o.visible) {
        o.visible = false;
        hidden.push(o);
      }
    }
    const oldMat = this.planet.material;
    this.planet.material = new THREE.MeshBasicMaterial({ color: 0xff0000, toneMapped: false });

    try {
      if (film && !film.noPost) film.renderExternal(this.scene, this.camera, this.SUN_DIR);
      else renderer.render(this.scene, this.camera);

      const w = canvas.width;
      const h = canvas.height;
      const buf = new Uint8Array(w * h * 4);
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, buf);

      let n = 0;
      let sx = 0;
      let sy = 0;
      let minX = w;
      let maxX = -1;
      let minY = h;
      let maxY = -1;
      for (let y = 0; y < h; y += 2) {
        for (let x = 0; x < w; x += 2) {
          const i = (y * w + x) * 4;
          if (buf[i] > 240 && buf[i + 1] < 40 && buf[i + 2] < 40) {
            n++;
            sx += x;
            sy += y;
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;
          }
        }
      }
      if (n > 40) {
        const dpr = w / (canvas.clientWidth || w);
        this.hitCenter = {
          x: (minX + maxX) / 2 / dpr,
          y: (h - (minY + maxY) / 2) / dpr,
        };
        this.hitRx = Math.max(4, (maxX - minX) / 2 / dpr);
        this.hitRy = Math.max(4, (maxY - minY) / 2 / dpr);
        this.hitRadius = Math.max(this.hitRx, this.hitRy);
      }
    } catch (e) {
      console.warn('[planetview] 命中圈标定失败，退回解析投影', e);
    } finally {
      this.planet.material = oldMat;
      for (const o of hidden) o.visible = true;
    }
  }

  resize() {
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();

    // 尺寸变了，命中圈要重新量
    this.hitCenter = null;
    this._needCalib = true;
  }
}
