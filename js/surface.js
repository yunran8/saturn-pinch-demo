import * as THREE from 'three';

/* ============================================================
   土星 · 近景（太空视角）

   资料依据：NASA Saturn Facts / PDS Ring-Moon Systems Node / 卡西尼影像
   （资料包：07-产出与交付物\2026-12-10-土星第一人称渲染资料包）

   ── 这一版的物理底子 ────────────────────────────────────────
   1) 1 单位 = 1 km。土星赤道半径 60,268 km、极半径 54,364 km（扁率 9.8%），
      所以星球必须是**椭球**，用球会一眼假。
   2) 机位在土星中心外约 33 万 km、环平面上方约 19°：
      星球张角 ~22°，环系（66,900–136,775 km）张角 ~50°，于是**环横跨整个画面**。
      云顶上方（200 km 高度）永远做不到这个构图——那里的环被压成贴地平线的一条线。
   3) 环按真实半径画：C 74,658–92,000 / B 92,000–117,580 / 卡西尼缝 117,580–122,170 /
      A 122,170–136,775（恩克缝 133,424–133,800）/ F 140,180 / E 180,000–480,000。
      透明度来自光学厚度：B 环最厚最亮，卡西尼缝几乎透明。
   4) 两个影子都做了，这也是"像照片"的关键：
      · **环影投在云顶**（rays from 云顶 → 太阳 穿过环平面时被环挡住）
      · **土星影投在环上**（rays from 环 → 太阳 穿过土星本体时被挡住）
   5) 太阳 13.8° 高、视直径 0.056°；辐照度 14.8 W/m²（地球的 1/92）。

   后期：线性 HDR → 泛光 → 太阳光束 → 电影调色 / 暗角 / 颗粒
   ============================================================ */

const R_EQ = 60268; // 赤道半径
const R_POL = 54364; // 极半径（扁率 9.8%）
const FLAT = R_POL / R_EQ;

const CAM_DIST = 250000; // 机位到土星中心
const CAM_LAT = 0.30; // 环平面上方约 19°
const CAM_AZ = 0.42;

/* 太阳方向（世界坐标）：从右后方照过来，星球右侧受光、左侧进夜面 */
const SUN_DIR = new THREE.Vector3(-0.45, 0.26, 0.85).normalize();

/* 环半径 */
const R_DRING_IN = 66900;
const R_C = 74658;
const R_B = 117580;
const R_CASS = 122170;
const R_A = 136775;
const R_F = 140180;
const R_E_IN = 180000;
const R_E_OUT = 480000;

const FAR = 8000000;
const STAR_R = 6000000;

const C = {
  hi: '#fee9c3',
  mid: '#e8d1a7',
  belt: '#cdb391',
  haze: '#f3d6a6',
  sun: '#fff3da',
  ring: '#e8dfcd',
  ringDark: '#8f8574',
};

/* ---------------- 噪声 ---------------- */

function hash(x, y) {
  const h = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return h - Math.floor(h);
}

function noise2(x, y) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const a = hash(xi, yi);
  const b = hash(xi + 1, yi);
  const c = hash(xi, yi + 1);
  const d = hash(xi + 1, yi + 1);
  return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
}

function fbm(x, y, octaves = 4) {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    sum += amp * noise2(x * freq, y * freq);
    freq *= 2.03;
    amp *= 0.5;
  }
  return sum;
}

/* 真实贴图：vendor/planets/saturn.jpg（Solar System Scope，CC BY 4.0）。
   加载失败就退回程序化云带，画质不会崩。 */
function loadAlbedoTexture() {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const tex = new THREE.Texture(img);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.ClampToEdgeWrapping;
      tex.anisotropy = 8;
      tex.needsUpdate = true;
      resolve(tex);
    };
    img.onerror = () => resolve(null);
    img.src = new URL('../vendor/planets/saturn.jpg', import.meta.url).href;
  });
}

function makeGlowTexture(size = 256) {  const S = size;
  const cv = document.createElement('canvas');
  cv.width = S;
  cv.height = S;
  const ctx = cv.getContext('2d');
  const g = ctx.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.16, 'rgba(255,246,228,0.5)');
  g.addColorStop(0.42, 'rgba(255,230,190,0.10)');
  g.addColorStop(1, 'rgba(255,214,160,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/* 卫星外圈的细环：纯 UI 标记，用来告诉玩家"这里能点"，不代表卫星有环 */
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

/* 卫星：真实视直径很小，放大约 3 倍才点得中；位置按赤道面附近摆 */
/* 卫星：真实视直径只有零点几度，这里放大约 4 倍才看得清、点得中；
   位置按赤道面附近摆，全部放在画面右侧（左侧是资料卡） */
const MOON_SKY = {
  // 四颗代表卫星排在环平面附近、同一个半径上：
  // 这样画面上的大小只由真实半径决定（土卫六最大），名字也不会和球脱开
  titan: { lon: 0.30, lat: 0.26, r: 160000, size: 0.042 },
  enceladus: { lon: 0.62, lat: 0.06, r: 160000, size: 0.028 },
  mimas: { lon: 0.46, lat: -0.14, r: 160000, size: 0.024 },
  iapetus: { lon: 0.86, lat: 0.34, r: 160000, size: 0.026 },
};

/* ---------------- 场景 ---------------- */

export class SurfaceScene {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;

    this.onError = null;
    this._watchdogDone = false;
    this.noPost = new URLSearchParams(location.search).get('nopost') === '1';
    this.quality = null;   // 画质档位，由 js/quality.js 注入（未注入时按高画质）
    this.renderer.debug.onShaderError = (gl, program, vs, fs) => {
      const info = gl.getProgramInfoLog(program) || '';
      const vlog = gl.getShaderInfoLog(vs) || '';
      const flog = gl.getShaderInfoLog(fs) || '';
      const msg = ('着色器编译失败：' + (info + vlog + flog)).slice(0, 400);
      console.error(msg);
      if (this.onError) this.onError(msg);
    };

    this.scene = new THREE.Scene();

    this.camera = new THREE.PerspectiveCamera(58, 1, 2000, FAR);
    this.camera.rotation.order = 'YXZ';

    this.yaw = 0;
    this.pitch = 0;
    this.targetYaw = 0;
    this.targetPitch = 0;
    this.t = 0;

    const col = (hex) => new THREE.Color(hex);
    this.uSun = { value: SUN_DIR.clone() };
    this.uSunCol = { value: col(C.sun) };
    this.uHaze = { value: col(C.haze) };
    this.uTime = { value: 0 };
    this.uSunUV = { value: new THREE.Vector2(1, 0) };
    this.uCamDist = { value: CAM_DIST };

    this._buildStars();
    this._buildPlanet();
    this._buildAtmosphere();
    this._loadRingTexture();
    this._buildRings();
    this._buildSun();
    this._buildSkyMoons();
    this._buildPost();

    this._placeCamera(0, 0);
    this._anchors();

    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  /* ---------------- 机位 ---------------- */

  _placeCamera(dYaw, dPitch) {
    const lat = CAM_LAT + dPitch;
    const az = CAM_AZ + dYaw;
    const y = Math.sin(lat) * CAM_DIST;
    const r = Math.cos(lat) * CAM_DIST;
    this.camera.position.set(Math.sin(az) * r, y, Math.cos(az) * r);
    this.camera.lookAt(0, 0, 0);
  }

  /* ---------------- 星空 ---------------- */

  _buildStars() {
    const N = 5200;
    const pos = new Float32Array(N * 3);
    const col = new Float32Array(N * 3);
    const size = new Float32Array(N);
    const rnd = (i, k) => hash(i * 12.9898 + k * 78.233, i * 39.346 + k * 11.135);

    for (let i = 0; i < N; i++) {
      const u = rnd(i, 1) * 2 - 1;
      const phi = rnd(i, 2) * Math.PI * 2;
      const s = Math.sqrt(Math.max(0, 1 - u * u));
      pos[i * 3] = Math.cos(phi) * s * STAR_R;
      pos[i * 3 + 1] = u * STAR_R;
      pos[i * 3 + 2] = Math.sin(phi) * s * STAR_R;

      const t = rnd(i, 3);
      const b = 0.5 + rnd(i, 4) * 0.5;
      col[i * 3] = (0.75 + 0.25 * t) * b;
      col[i * 3 + 1] = (0.82 + 0.1 * (1 - Math.abs(t - 0.5) * 2)) * b;
      col[i * 3 + 2] = (1.0 - 0.3 * t) * b;
      size[i] = 1.3 + Math.pow(rnd(i, 5), 3) * 6.0;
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
          gl_PointSize = aSize * (0.9 + 0.22 * sin(uTime * 1.3 + position.x * 0.001));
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
          gl_FragColor = vec4(vCol * 1.2, a);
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

  /* ---------------- 土星本体 ---------------- */

  _buildPlanet() {
    const geo = new THREE.SphereGeometry(R_EQ, 160, 120);
    const mat = new THREE.ShaderMaterial({
      toneMapped: true,
      uniforms: {
        uSun: this.uSun,
        uSunCol: this.uSunCol,
        uHaze: this.uHaze,
        uTime: this.uTime,
        uFlat: { value: FLAT },
        uHi: { value: new THREE.Color(C.hi) },
        uMid: { value: new THREE.Color(C.mid) },
        uBelt: { value: new THREE.Color(C.belt) },
        uRingIn: { value: R_DRING_IN },
        uRingOut: { value: R_F },
        uAlbedo: { value: null },
        uHasAlbedo: { value: 0 },
      },
      vertexShader: /* glsl */ `
        varying vec3 vWorld;
        varying vec3 vNormal;
        uniform float uFlat;
        void main() {
          // 椭球：y 方向压扁，法线要按逆变换修正
          vec3 p = vec3(position.x, position.y * uFlat, position.z);
          vec3 n = normalize(vec3(normal.x, normal.y / uFlat, normal.z));
          vec4 wp = modelMatrix * vec4(p, 1.0);
          vWorld = wp.xyz;
          vNormal = normalize(mat3(modelMatrix) * n);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        precision highp float;
        varying vec3 vWorld;
        varying vec3 vNormal;

        uniform vec3 uSun, uSunCol, uHaze;
        uniform vec3 uHi, uMid, uBelt;
        uniform float uTime, uFlat, uRingIn, uRingOut;
        uniform sampler2D uAlbedo;
        uniform float uHasAlbedo;

        float hash(vec2 p) {
          p = fract(p * vec2(123.34, 456.21));
          p += dot(p, p + 45.32);
          return fract(p.x * p.y);
        }
        float vnoise(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
                     mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
        }
        float fbm2(vec2 p) {
          float s = 0.0, a = 0.5;
          mat2 rot = mat2(0.80, 0.60, -0.60, 0.80);
          for (int i = 0; i < 5; i++) { s += a * vnoise(p); p = rot * p * 2.03; a *= 0.5; }
          return s;
        }

        void main() {
          vec3 n = normalize(vNormal);
          vec3 rel = vec3(vWorld.x, vWorld.y / uFlat, vWorld.z);

          // 行星坐标：纬度 + 经度
          float lat = asin(clamp(rel.y / length(rel), -1.0, 1.0));
          float lon = atan(rel.z, rel.x);

          // 纬向云带：多尺度低对比条带（真实土星的样子）
          float bands = sin(lat * 58.0) * 0.5 + sin(lat * 141.0 + 1.3) * 0.3 + sin(lat * 310.0 + 2.7) * 0.2;
          float w1 = fbm2(vec2(lon * 9.0 + uTime * 0.004, lat * 120.0));
          float w2 = fbm2(vec2(lon * 23.0 + uTime * 0.006, lat * 340.0) + 7.7);
          float alb = 0.48 + bands * 0.30 + (w1 - 0.5) * 0.34 + (w2 - 0.5) * 0.16;
          vec3 albedo = mix(uBelt, uHi, clamp(alb, 0.0, 1.0));
          albedo = mix(albedo, uMid, 0.3);

          // 有真实影像就用影像：等距圆柱 UV + 一点点噪声，避免看起来像贴了张图
          if (uHasAlbedo > 0.5) {
            vec2 uv = vec2(lon / 6.2831853 + 0.5, 0.5 - lat / 3.14159265);
            vec3 tex = texture2D(uAlbedo, uv).rgb;
            albedo = mix(tex * (0.96 + (w2 - 0.5) * 0.10), uMid, 0.05);
          }

          vec3 L = normalize(uSun);
          vec3 V = normalize(cameraPosition - vWorld);
          float ndl = dot(n, L);

          // 昼夜过渡：土星大气很厚，晨昏线不该是硬边
          float day = smoothstep(-0.12, 0.30, ndl);
          vec3 col = albedo * (uSunCol * max(ndl, 0.0) * 1.9 + vec3(0.012, 0.014, 0.024));

          /* 环影投在云顶：从这块云顶出发往太阳走，穿过环平面（y=0）时
             落点在环系半径内 → 被环挡住。 */
          float shadow = 1.0;
          if (abs(L.y) > 0.0005) {
            float t = -vWorld.y / L.y;
            if (t > 0.0) {
              vec3 hit = vWorld + L * t;
              float rr = length(hit.xz);
              if (rr > uRingIn && rr < uRingOut) {
                // 环的光学厚度（粗粒度）：B 环最厚，卡西尼缝几乎透明
                float tau = 0.0;
                if (rr < 74658.0)               tau = 0.06;
                else if (rr < 92000.0)          tau = 0.25;
                else if (rr < 117580.0)         tau = 1.6;
                else if (rr < 122170.0)         tau = 0.05;
                else if (rr < 136775.0)         tau = 0.55;
                else                            tau = 0.10;
                shadow = exp(-tau * 1.35);
              }
            }
          }
          col *= mix(0.45, 1.0, shadow);

          // 临边：大气这条亮边（卡西尼影像最标志性的特征）
          float mu = clamp(dot(n, V), 0.0, 1.0);
          float limb = pow(1.0 - mu, 3.0);
          vec3 rim = uHaze * (0.35 + 0.9 * pow(max(dot(-V, L), 0.0), 1.5));
          col = mix(col, rim, limb * 0.85 * day);

          // 夜面：极暗，只留一点点行星反照
          col *= mix(0.05, 1.0, day);

          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    });

    this.planet = new THREE.Mesh(geo, mat);
    this.planet.frustumCulled = false;
    this.scene.add(this.planet);

    // 异步换成真实影像；没加载到就继续用程序化云带
    this._albedo = null;
    loadAlbedoTexture().then((tex) => {
      if (!tex) return;
      this._albedo = tex;
      mat.uniforms.uAlbedo.value = tex;
      mat.uniforms.uHasAlbedo.value = 1;
    });
  }

  /* ---------------- 大气临边 ---------------- */

  _buildAtmosphere() {
    const geo = new THREE.SphereGeometry(R_EQ + 260, 128, 96);
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      depthTest: true,
      side: THREE.FrontSide,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uSun: this.uSun,
        uSunCol: this.uSunCol,
        uHaze: this.uHaze,
        uFlat: { value: FLAT },
      },
      vertexShader: /* glsl */ `
        varying vec3 vWorld;
        varying vec3 vNormal;
        uniform float uFlat;
        void main() {
          vec3 p = vec3(position.x, position.y * uFlat, position.z);
          vec4 wp = modelMatrix * vec4(p, 1.0);
          vWorld = wp.xyz;
          vNormal = normalize(mat3(modelMatrix) * normal);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        precision highp float;
        varying vec3 vWorld;
        varying vec3 vNormal;
        uniform vec3 uSun, uSunCol, uHaze;

        void main() {
          vec3 n = normalize(vNormal);
          vec3 V = normalize(cameraPosition - vWorld);
          vec3 L = normalize(uSun);

          // 只在轮廓边缘亮起来：这是大气层的那道薄边
          float grazing = pow(1.0 - abs(dot(n, V)), 7.0);
          float day = smoothstep(-0.15, 0.35, dot(n, L));
          vec3 col = mix(uHaze, uSunCol, 0.4) * grazing * (0.25 + 1.2 * day);

          gl_FragColor = vec4(col * 1.6, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    });

    this.atmo = new THREE.Mesh(geo, mat);
    this.atmo.frustumCulled = false;
    this.atmo.renderOrder = 1;
    this.scene.add(this.atmo);
  }

  /* ---------------- 环 ---------------- */

  _ringMaterial(inner, outer, opts = {}) {
    return new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      depthTest: true,
      side: THREE.DoubleSide,
      blending: opts.isE ? THREE.AdditiveBlending : THREE.NormalBlending,
      uniforms: {
        uSun: this.uSun,
        uSunCol: this.uSunCol,
        uRingCol: { value: new THREE.Color(C.ring) },
        uDarkCol: { value: new THREE.Color(C.ringDark) },
        uInner: { value: inner },
        uOuter: { value: outer },
        uOpacity: { value: opts.opacity ?? 1 },
        uIsE: { value: opts.isE ? 1 : 0 },
        uR: { value: R_EQ },
        uEll: { value: FLAT },
        uRingTex: { value: this._ringTex ?? null },
        uRingTexOn: { value: this._ringTex ? 1 : 0 },
      },
      vertexShader: /* glsl */ `
        varying vec3 vWorld;
        varying vec2 vUv;
        void main() {
          vUv = uv;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorld = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        precision highp float;
        varying vec3 vWorld;
        varying vec2 vUv;

        uniform vec3 uSun, uSunCol, uRingCol, uDarkCol;
        uniform float uInner, uOuter, uOpacity, uIsE, uR, uEll;
        uniform sampler2D uRingTex;
        uniform float uRingTexOn;

        float h11(float x) { return fract(sin(x * 127.1) * 43758.5453); }
        float n11(float x) {
          float i = floor(x), f = fract(x);
          f = f * f * (3.0 - 2.0 * f);
          return mix(h11(i), h11(i + 1.0), f);
        }

        // 环的光学厚度剖面（按真实半径）
        float tau(float r) {
          if (r < 74658.0) return 0.07;                 // D 环
          if (r < 92000.0) return 0.22;                 // C 环
          if (r < 117580.0) return 1.25;                // B 环（最厚最亮）
          if (r < 122170.0) return 0.045;               // 卡西尼缝
          if (r < 136775.0) return 0.55;                // A 环
          return 0.0;
        }

        void main() {
          float r = length(vWorld.xz);
          if (r < uInner || r > uOuter) discard;

          float a;
          if (uIsE > 0.5) {
            // E 环：极稀薄的一层
            a = 0.022 * smoothstep(180000.0, 240000.0, r) * (1.0 - smoothstep(420000.0, 480000.0, r));
          } else {
            float t = tau(r);
            if (r > 117400.0 && r < 117700.0) t *= 0.5;      // B 环内缘的细缝
            if (r > 133424.0 && r < 133800.0) t *= 0.22;     // 恩克缝
            if (r > 135900.0 && r < 136200.0) t *= 0.5;      // 基勒缝
            // 细环纹理（ringlets）
            t *= 0.80 + 0.20 * n11(r * 0.0035);
            t *= 0.92 + 0.08 * n11(r * 0.018);
            /* 真实环影像（Cassini 拼图）：按半径采样 alpha，
               C 环 74,658 → A 环外缘 136,775 映射到纹理 0..1。
               它带的是真实环缝 / 细环结构，比噪声更像"照片"。 */
            if (uRingTexOn > 0.5) {
              float ru = (r - 74658.0) / (136775.0 - 74658.0);
              float ta = texture2D(uRingTex, vec2(clamp(ru, 0.0, 1.0), 0.5)).a;
              t *= 0.35 + 1.30 * ta;
            }
            a = 1.0 - exp(-t * 1.25);
            // 内外缘淡出，避免刀切边
            a *= smoothstep(uInner, uInner + 400.0, r) * (1.0 - smoothstep(136500.0, 137200.0, r));
          }

          vec3 L = normalize(uSun);
          vec3 V = normalize(cameraPosition - vWorld);

          // 环的两个面亮度不同：跟着太阳的那面亮，背面靠前向散射
          vec3 nrm = vec3(0.0, 1.0, 0.0);
          float face = dot(nrm, L);
          float lit = abs(face);
          float fwd = pow(max(dot(-V, L), 0.0), 2.0);

          vec3 col = mix(uDarkCol, uRingCol, 0.45 + 0.55 * lit);
          col = mix(col, uSunCol, 0.30 + 0.55 * fwd);
          col *= (0.45 + 1.5 * lit) * (0.55 + 0.9 * fwd);

          /* 土星本体投在环上的影子：从环上这点朝太阳走，会不会被土星挡住。
             用球近似（x² + (y/flat)² + z² < R²）。 */
          float shadow = 1.0;
          float tHit = -dot(vWorld, L);
          if (tHit > 0.0) {
            vec3 p = vWorld + L * tHit;
            float d = sqrt(p.x * p.x + pow(p.y / uEll, 2.0) + p.z * p.z);
            shadow = smoothstep(uR * 0.985, uR * 1.02, d);
          }
          // 影子不是全黑：环粒子会散射一点旁光
          col *= mix(0.10, 1.0, shadow);

          gl_FragColor = vec4(col, clamp(a * uOpacity, 0.0, 1.0));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    });
  }

  _buildRings() {
    const mk = (inner, outer, opts) => {
      const geo = new THREE.RingGeometry(inner, outer, 900, 16);
      geo.rotateX(-Math.PI / 2);
      const mesh = new THREE.Mesh(geo, this._ringMaterial(inner, outer, opts));
      mesh.renderOrder = 2;
      mesh.frustumCulled = false;
      this.scene.add(mesh);
      return mesh;
    };

    this.ringMain = mk(R_DRING_IN, R_F, { opacity: 1 });
    this.ringE = mk(R_E_IN, R_E_OUT, { opacity: 1, isE: true });
  }

  /** 真实环影像（Solar System Scope 的土星环 alpha 图，CC BY 4.0）：
      按半径采样，给出真实环缝和细环结构；加载不到就继续用程序化噪声。 */
  _loadRingTexture() {
    this._ringTex = null;
    const img = new Image();
    img.onload = () => {
      const tex = new THREE.Texture(img);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.wrapS = THREE.ClampToEdgeWrapping;
      tex.wrapT = THREE.ClampToEdgeWrapping;
      tex.needsUpdate = true;
      this._ringTex = tex;
      for (const m of [this.ringMain, this.ringE]) {
        if (!m) continue;
        m.material.uniforms.uRingTex.value = tex;
        m.material.uniforms.uRingTexOn.value = 1;
      }
    };
    img.onerror = () => {
      /* 没图也能跑：程序化环缝还在 */
    };
    img.src = new URL('../vendor/planets/saturn_ring_alpha.png', import.meta.url).href;
  }

  /* ---------------- 太阳 ---------------- */
  _buildSun() {
    const tex = makeGlowTexture();
    this.sunGlow = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: tex,
        color: 0xfff1d6,
        transparent: true,
        depthWrite: false,
        depthTest: false,
        blending: THREE.AdditiveBlending,
        opacity: 0.95,
        fog: false,
      })
    );
    this.sunGlow.position.copy(SUN_DIR).multiplyScalar(STAR_R * 0.75);
    this.sunGlow.scale.setScalar(520000);
    this.sunGlow.renderOrder = 6;
    this.scene.add(this.sunGlow);

    this.sunCore = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: tex,
        color: 0xfffdf4,
        transparent: true,
        depthWrite: false,
        depthTest: false,
        blending: THREE.AdditiveBlending,
        opacity: 1,
        fog: false,
      })
    );
    this.sunCore.position.copy(SUN_DIR).multiplyScalar(STAR_R * 0.75 - 2000);
    this.sunCore.scale.setScalar(9000);
    this.sunCore.renderOrder = 7;
    this.scene.add(this.sunCore);
  }

  _buildSkyMoons() {
    const ringMarkerTex = makeRingMarkerTexture();
    this.moonSprites = {};
    this.moonMarkers = {};
    const COLORS = {
      titan: '#d9a866',
      enceladus: '#eef3f6',
      mimas: '#cfd3d6',
      iapetus: '#d8d2c6',
    };
    // 本体：真的画成球（受光 + 晨昏线 + 一点边缘光）
    // 大小按真实半径的平方根压缩：土卫六最大，土卫二/土卫一明显更小，
    // 但都还看得见、点得到（纯真实比例下土卫二不到 2px）。
    const RADIUS_KM = { titan: 2575, iapetus: 735, enceladus: 252, mimas: 198 };
    const TITAN_VIS = 3400; // 土卫六的视觉半径（km，约 10px）——再大就抢土星的戏
    const sphereGeo = new THREE.SphereGeometry(1, 40, 28);
    for (const [id, m] of Object.entries(MOON_SKY)) {
      const bodyMat = new THREE.ShaderMaterial({
        toneMapped: true,
        uniforms: {
          uSun: this.uSun,
          uCol: { value: new THREE.Color(COLORS[id] ?? '#c9c9c9') },
        },
        vertexShader: /* glsl */ `
          varying vec3 vWorld;
          varying vec3 vNormal;
          void main() {
            vec4 wp = modelMatrix * vec4(position, 1.0);
            vWorld = wp.xyz;
            vNormal = normalize(mat3(modelMatrix) * normal);
            gl_Position = projectionMatrix * viewMatrix * wp;
          }
        `,
        fragmentShader: /* glsl */ `
          precision highp float;
          varying vec3 vWorld;
          varying vec3 vNormal;
          uniform vec3 uSun, uCol;
          void main() {
            vec3 n = normalize(vNormal);
            vec3 L = normalize(uSun);
            vec3 V = normalize(cameraPosition - vWorld);
            float ndl = dot(n, L);
            float day = smoothstep(-0.10, 0.35, ndl);
            vec3 col = uCol * (max(ndl, 0.0) * 1.25 + 0.06);
            // 边缘一点点光，别让黑背景把轮廓吃掉
            float rim = pow(1.0 - clamp(dot(n, V), 0.0, 1.0), 3.0);
            col += uCol * rim * 0.30 * day;
            col = mix(col * 0.10, col, day);
            gl_FragColor = vec4(col, 1.0);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }
        `,
      });
      const body = new THREE.Mesh(sphereGeo, bodyMat);

      const y = Math.sin(m.lat) * m.r * 0.6;
      const rr = Math.cos(m.lat) * m.r;
      const pos = new THREE.Vector3(Math.sin(m.lon) * rr, y, Math.cos(m.lon) * rr);

      body.position.copy(pos);
      const rel = Math.sqrt((RADIUS_KM[id] ?? 500) / RADIUS_KM.titan);
      body.scale.setScalar(TITAN_VIS * rel);
      body.renderOrder = 4;
      this.scene.add(body);
      this.moonSprites[id] = body;

      // 外面套一圈细环：标出"这颗可以点"，不改变卫星本身的大小
      const marker = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: ringMarkerTex,
          color: 0xffe2b0,
          transparent: true,
          depthWrite: false,
          depthTest: false,
          blending: THREE.AdditiveBlending,
          opacity: 0.36,
          fog: false,
        })
      );
      marker.position.copy(pos);
      marker.scale.setScalar(m.size * CAM_DIST * 1.5);
      marker.renderOrder = 3;
      this.scene.add(marker);
      this.moonMarkers[id] = marker;
    }
  }

  /* ---------------- 标注锚点 ---------------- */

  _anchors() {
    this.anchorPoints = {};
    // 环：放在右侧 A 环上
    const ringR = 126000;
    this.anchorPoints.ring = new THREE.Vector3(
      Math.sin(0.62) * ringR,
      0,
      Math.cos(0.62) * ringR
    );

    // 云顶上的点：面向镜头的一侧（按纬度给几处）
    const onPlanet = (latDeg, lonOffset) => {
      const lat = (latDeg * Math.PI) / 180;
      const lon = CAM_AZ + lonOffset;
      return new THREE.Vector3(
        Math.cos(lat) * Math.cos(lon) * R_EQ,
        Math.sin(lat) * R_POL,
        Math.cos(lat) * Math.sin(lon) * R_EQ
      );
    };
    this.anchorPoints.temp = onPlanet(-6, Math.PI - 0.55); // 赤道带
    this.anchorPoints.wind = onPlanet(30, Math.PI - 0.45);
    this.anchorPoints.air = onPlanet(-38, Math.PI + 0.95);

    for (const [id, m] of Object.entries(MOON_SKY)) {
      const y = Math.sin(m.lat) * m.r * 0.6;
      const rr = Math.cos(m.lat) * m.r;
      this.anchorPoints['moon:' + id] = new THREE.Vector3(
        Math.sin(m.lon) * rr,
        y,
        Math.cos(m.lon) * rr
      );
    }
  }

  /* ---------------- 后期 ---------------- */

  _buildPost() {
    const gl = this.renderer.getContext();
    const caps = this.renderer.capabilities;
    const hasFloatRT = !!(
      gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float')
    );
    this.rtType = hasFloatRT ? THREE.HalfFloatType : THREE.UnsignedByteType;
    this.maxSamples = caps.maxSamples || 0;
    this.rtSamples = Math.min(this.quality ? this.quality.samples : 4, this.maxSamples);
    this._allocTargets();

    this.quadScene = new THREE.Scene();
    this.quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), null);
    this.quad.frustumCulled = false;
    this.quadScene.add(this.quad);

    this.matBright = new THREE.ShaderMaterial({
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
      uniforms: { tSrc: { value: null }, uThreshold: { value: 0.9 }, uKnee: { value: 0.75 } },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
      `,
      fragmentShader: /* glsl */ `
        precision highp float;
        varying vec2 vUv;
        uniform sampler2D tSrc;
        uniform float uThreshold, uKnee;
        void main() {
          vec3 c = texture2D(tSrc, vUv).rgb;
          float l = max(max(c.r, c.g), c.b);
          gl_FragColor = vec4(c * smoothstep(uThreshold, uThreshold + uKnee, l), 1.0);
        }
      `,
    });

    this.matBlur = new THREE.ShaderMaterial({
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
      uniforms: { tSrc: { value: null }, uDir: { value: new THREE.Vector2(1, 0) } },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
      `,
      fragmentShader: /* glsl */ `
        precision highp float;
        varying vec2 vUv;
        uniform sampler2D tSrc;
        uniform vec2 uDir;
        void main() {
          vec3 s = texture2D(tSrc, vUv).rgb * 0.227;
          s += texture2D(tSrc, vUv + uDir * 1.3846).rgb * 0.316;
          s += texture2D(tSrc, vUv - uDir * 1.3846).rgb * 0.316;
          s += texture2D(tSrc, vUv + uDir * 3.2308).rgb * 0.070;
          s += texture2D(tSrc, vUv - uDir * 3.2308).rgb * 0.070;
          gl_FragColor = vec4(s, 1.0);
        }
      `,
    });

    this.matComposite = new THREE.ShaderMaterial({
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
      uniforms: {
        tScene: { value: null },
        tBloom: { value: null },
        tBright: { value: null },
        uSunScreen: { value: new THREE.Vector2(0.5, 0.5) },
        uSunOn: { value: 0 },
        uRes: { value: new THREE.Vector2(1, 1) },
        uTime: { value: 0 },
        uBloom: { value: 0.35 },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
      `,
      fragmentShader: /* glsl */ `
        precision highp float;
        varying vec2 vUv;
        uniform sampler2D tScene, tBloom, tBright;
        uniform vec2 uSunScreen, uRes;
        uniform float uSunOn, uTime, uBloom;

        float h21(vec2 p) {
          p = fract(p * vec2(443.897, 441.423));
          p += dot(p, p + 19.19);
          return fract(p.x * p.y);
        }
        vec3 aces(vec3 x) {
          return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
        }

        void main() {
          vec2 uv = vUv;
          vec2 d = uv - 0.5;
          float r2 = dot(d, d);

          float ca = 0.0016 * r2;
          vec3 col;
          col.r = texture2D(tScene, uv + d * ca).r;
          col.g = texture2D(tScene, uv).g;
          col.b = texture2D(tScene, uv - d * ca).b;

          col += texture2D(tBloom, uv).rgb * uBloom;

          if (uSunOn > 0.001) {
            vec2 dir = (uSunScreen - uv) * 0.5;
            vec3 rays = vec3(0.0);
            float w = 0.0;
            for (int i = 0; i < 20; i++) {
              float t = float(i) / 19.0;
              float ww = pow(1.0 - t, 2.8);
              rays += texture2D(tBright, uv + dir * t).rgb * ww;
              w += ww;
            }
            rays /= max(w, 0.001);
            float near = smoothstep(1.2, 0.15, length(uv - uSunScreen));
            col += rays * vec3(1.0, 0.86, 0.64) * 0.4 * uSunOn * near;
          }

          vec3 streak = vec3(0.0);
          for (int i = 1; i <= 6; i++) {
            float o = float(i) * 0.011;
            streak += texture2D(tBloom, uv + vec2(o, 0.0)).rgb;
            streak += texture2D(tBloom, uv - vec2(o, 0.0)).rgb;
          }
          col += streak * vec3(0.34, 0.30, 0.42) * 0.04 * uSunOn;

          col *= 1.0;
          col = aces(max(col, 0.0));

          col *= vec3(1.05, 1.0, 0.95);
          float l = dot(col, vec3(0.299, 0.587, 0.114));
          col = mix(vec3(l), col, 1.08);
          col = col * 0.97 + vec3(0.006, 0.006, 0.010);

          float vig = smoothstep(0.95, 0.25, r2 * 1.5);
          col *= mix(0.68, 1.0, vig);
          col += (h21(uv * uRes + uTime * 61.0) - 0.5) * 0.018;

          gl_FragColor = vec4(max(col, 0.0), 1.0);
          #include <colorspace_fragment>
        }
      `,
    });
  }

  /** 重建后期用的 RenderTarget（换档时 MSAA 采样数会变，必须重建） */
  _allocTargets() {
    for (const k of ['rtScene', 'rtBright', 'rtA', 'rtB']) {
      if (this[k]) {
        this[k].dispose();
        this[k] = null;
      }
    }
    const s = Math.max(0, Math.min(this.rtSamples || 0, this.maxSamples || 0));
    this.rtScene = new THREE.WebGLRenderTarget(2, 2, {
      type: this.rtType,
      depthBuffer: true,
      stencilBuffer: false,
      samples: s,
    });
    this.rtBright = new THREE.WebGLRenderTarget(2, 2, { type: this.rtType, depthBuffer: false });
    this.rtA = new THREE.WebGLRenderTarget(2, 2, { type: this.rtType, depthBuffer: false });
    this.rtB = new THREE.WebGLRenderTarget(2, 2, { type: this.rtType, depthBuffer: false });
  }

  _blit(material, target) {
    this.quad.material = material;
    this.renderer.setRenderTarget(target);
    this.renderer.clear(true, false, false);
    this.renderer.render(this.quadScene, this.quadCam);
  }

  /**
   * 用同一套后期渲染任意场景（云顶 / 水星近景共用这个 renderer 和后期链）。
   * sunDir 是"从星体指向太阳"的世界方向：太阳光束要从各自场景的太阳位置射出来，
   * 不传就沿用土星近景的方向。
   */
  renderExternal(scene, camera, sunDir = SUN_DIR) {
    this._renderPost(scene, camera, sunDir);
  }

  /**
   * 画质档位（由 js/quality.js 分发）。
   * 近景/云顶走后期链，所以这一层的降级最有效：
   * 像素比、后期分辨率、MSAA 采样数、泛光、太阳光束。
   */
  setQuality(q) {
    this.quality = q;
    let dirty = false;

    // 上限放到 2.0：以前压到 1.5，2x 屏上等于先缩再放大，画面会发软
    const pr = Math.max(0.5, Math.min(window.devicePixelRatio || 1, q.pixelRatio, 2.0));
    if (Math.abs(this.renderer.getPixelRatio() - pr) > 0.001) {
      this.renderer.setPixelRatio(pr);
      dirty = true;
    }

    const want = Math.max(0, Math.min(q.samples, this.maxSamples || 0));
    if (want !== this.rtSamples) {
      this.rtSamples = want;
      this._allocTargets();
      this.resize();
      dirty = false; // resize 已经在上面做过了
    }

    if (dirty) this.resize();
  }

  _renderPost(scene = this.scene, camera = this.camera, sunDir = SUN_DIR) {
    const r = this.renderer;
    const q = this.quality || { bloom: 0.35, godrays: true };
    const doBloom = q.bloom > 0.001;

    r.setRenderTarget(this.rtScene);
    r.clear();
    r.render(scene, camera);

    if (doBloom) {
      this.matBright.uniforms.tSrc.value = this.rtScene.texture;
      this._blit(this.matBright, this.rtBright);

      let src = this.rtBright;
      for (let i = 0; i < 2; i++) {
        this.matBlur.uniforms.tSrc.value = src.texture;
        this.matBlur.uniforms.uDir.value.set(1.0 / this.bw, 0);
        this._blit(this.matBlur, this.rtA);
        this.matBlur.uniforms.tSrc.value = this.rtA.texture;
        this.matBlur.uniforms.uDir.value.set(0, 1.0 / this.bh);
        this._blit(this.matBlur, this.rtB);
        src = this.rtB;
      }
    }

    const u = this.matComposite.uniforms;
    u.tScene.value = this.rtScene.texture;
    u.tBloom.value = this.rtB.texture;
    u.tBright.value = this.rtBright.texture;
    u.uBloom.value = doBloom ? q.bloom : 0;
    u.uTime.value = this.t;
    u.uRes.value.set(this.rtScene.width, this.rtScene.height);

    const sp = sunDir.clone().multiplyScalar(STAR_R * 0.75).add(this.camera.position);
    sp.project(this.camera);
    const onScreen = sp.z < 1 && Math.abs(sp.x) < 1.4 && Math.abs(sp.y) < 1.4;
    u.uSunScreen.value.set(sp.x * 0.5 + 0.5, sp.y * 0.5 + 0.5);
    u.uSunOn.value = onScreen && q.godrays ? 1.0 : 0.0;

    const dirLen = Math.hypot(sp.x, sp.y) || 1;
    this.uSunUV.value.set(sp.x / dirLen, sp.y / dirLen);

    r.setRenderTarget(null);
    const dbuf = r.getDrawingBufferSize(this._v2 || (this._v2 = new THREE.Vector2()));
    r.setViewport(0, 0, dbuf.x, dbuf.y);
    r.setScissorTest(false);
    this.quad.material = this.matComposite;
    r.render(this.quadScene, this.quadCam);
  }

  /* ---------- 交互 ---------- */

  activate() {
    this.targetYaw = 0;
    this.targetPitch = 0;
    // 进场时用一帧"红色掩码"量一下土星在屏幕上的真实位置：
    // 解析投影和后期链输出过的不一定是同一个位置（截图实测会偏），所以以画面为准。
    this._needCalib = true;
  }

  look(nx, ny) {
    this.targetYaw = (0.5 - nx) * 0.30;
    this.targetPitch = (0.5 - ny) * 0.16;
  }

  holdLook() {
    this.targetYaw = this.yaw;
    this.targetPitch = this.pitch;
  }

  /* ---------- 每帧 ---------- */

  update(dt) {
    if (!this.canvas.clientWidth || !this.canvas.clientHeight) return;
    this.t += dt;
    this.uTime.value = this.t;

    const k = 1 - Math.exp(-dt * 4);
    this.yaw += (this.targetYaw - this.yaw) * k;
    this.pitch += (this.targetPitch - this.pitch) * k;

    // 极慢的环绕（几十秒才动一度），像镜头在轨道上漂
    const driftYaw = Math.sin(this.t * 0.02) * 0.012;
    const driftPitch = Math.sin(this.t * 0.017 + 1.1) * 0.006;
    this._placeCamera(this.yaw + driftYaw, this.pitch + driftPitch);

    this.stars.position.copy(this.camera.position);

    // 进场后先量一次"画面上土星在哪"，再正常渲染这一帧（红色掩码帧会被覆盖，不会闪）
    if (this._needCalib) {
      this._needCalib = false;
      this._calibrateHitScreen();
    }

    if (this.noPost) {
      this.renderer.setRenderTarget(null);
      this.renderer.render(this.scene, this.camera);
    } else {
      try {
        this._renderPost();
        this._watchdog();
      } catch (e) {
        this._fallback('后期渲染失败：' + (e && e.message ? e.message : e));
      }
    }
  }

  _fallback(msg) {
    if (this.noPost) return;
    this.noPost = true;
    const gl = this.renderer.getContext();
    let info = '';
    try {
      info =
        ' / ' + gl.getParameter(gl.VERSION) +
        ' / maxTex=' + gl.getParameter(gl.MAX_TEXTURE_SIZE) +
        ' / samples=' + this.rtSamples +
        ' / floatRT=' + (this.rtType === THREE.HalfFloatType) +
        ' / ' + this.canvas.width + 'x' + this.canvas.height +
        ' / dpr=' + (window.devicePixelRatio || 1);
    } catch (e) {
      /* 忽略 */
    }
    console.error('[surface] ' + msg + info);
    if (this.onError) this.onError(msg + info);
  }

  _watchdog() {
    if (this._watchdogDone || this.t < 0.2) return;
    this._watchdogDone = true;
    const gl = this.renderer.getContext();
    const buf = new Uint8Array(4);
    const w = this.renderer.domElement.width;
    const h = this.renderer.domElement.height;
    try {
      gl.readPixels(Math.floor(w / 2), Math.floor(h * 0.5), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, buf);
    } catch (e) {
      return;
    }
    if (buf[0] + buf[1] + buf[2] === 0) {
      this._fallback('后期画面是黑的，已自动切到简化渲染');
    }
  }

  /* ---------- 命中判定 ---------- */

  /** 土星本体在屏幕上的位置与半径（CSS 像素） */
  projectPlanet() {
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    const p = new THREE.Vector3(0, 0, 0).project(this.camera);
    const dist = this.camera.position.length();
    const radiusPx =
      ((R_EQ / (dist * Math.tan((this.camera.fov * Math.PI) / 360))) * h) / 2;
    return {
      x: (p.x * 0.5 + 0.5) * w,
      y: (-p.y * 0.5 + 0.5) * h,
      radiusPx,
      visible: p.z < 1,
    };
  }

  /** 用一帧红色掩码量出"画面上土星真实的圆心和半径"（CSS 像素）
      解析投影和后期链输出实测会差一截，所以以画面为准；调用后必须紧接着正常渲染一帧。 */
  _calibrateHitScreen() {
    if (!this.planet) return;
    const r = this.renderer;
    const canvas = r.domElement;
    if (!canvas.clientWidth || typeof document !== 'undefined' && document.hidden) return;

    const gl = r.getContext();
    const hidden = [];
    for (const o of this.scene.children) {
      if (o !== this.planet && o.visible) {
        o.visible = false;
        hidden.push(o);
      }
    }
    const oldMat = this.planet.material;
    this.planet.material = new THREE.MeshBasicMaterial({ color: 0xff0000, toneMapped: false });

    try {
      this._renderPost(this.scene, this.camera);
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
        // 用包围盒而不是质心：扁球（土星）上下被压扁，包围盒才是它真正的轮廓
        this.hitCenter = {
          x: (minX + maxX) / 2 / dpr,
          y: (h - (minY + maxY) / 2) / dpr,
        };
        this.hitRx = Math.max(4, (maxX - minX) / 2 / dpr);
        this.hitRy = Math.max(4, (maxY - minY) / 2 / dpr);
        this.hitRadius = Math.max(this.hitRx, this.hitRy);
      }
    } catch (e) {
      console.warn('[surface] 命中圈标定失败，退回解析投影', e);
    } finally {
      this.planet.material = oldMat;
      for (const o of hidden) o.visible = true;
    }
  }

  /** 准星是否落在土星圆面上（用来区分"捏土星"和"捏卫星"） */
  hitTest(px, py) {
    // 优先用进场时量出来的真实轮廓（见 _calibrateHitScreen）
    // 椭圆判定：扁球的上下边缘不该算命中；正常圆球时 rx≈ry，等价于圆
    if (this.hitCenter && this.hitRx > 4 && this.hitRy > 4) {
      const dx = (px - this.hitCenter.x) / this.hitRx;
      const dy = (py - this.hitCenter.y) / this.hitRy;
      const d = Math.hypot(dx, dy); // 1.0 = 正好在轮廓上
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

  /* ---------- 投影 ---------- */

  project(key) {
    const v = this.anchorPoints[key];
    if (!v) return { visible: false, x: 0, y: 0 };

    const view = v.clone().applyMatrix4(this.camera.matrixWorldInverse);
    if (view.z > -1000) return { visible: false, x: 0, y: 0 };

    const p = v.clone().project(this.camera);
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    const x = (p.x * 0.5 + 0.5) * w;
    const y = (-p.y * 0.5 + 0.5) * h;

    const visible = x > -40 && x < w + 40 && y > -40 && y < h + 40;
    return { visible, x, y };
  }

  resize() {
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();

    const dsize = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    const cap = 2560;
    const k = Math.min(1, cap / Math.max(dsize.x, 1));
    // 画质档位里的后期分辨率系数：低配把 HDR 场景渲染到更小的 RT 再放大
    const scale = (this.quality && this.quality.rtScale) || 1;
    const rw = Math.max(2, Math.floor(dsize.x * k * scale));
    const rh = Math.max(2, Math.floor(dsize.y * k * scale));
    this.rtScene.setSize(rw, rh);
    this.bw = Math.max(2, Math.floor(rw / 4));
    this.bh = Math.max(2, Math.floor(rh / 4));
    this.rtBright.setSize(this.bw, this.bh);
    this.rtA.setSize(this.bw, this.bh);
    this.rtB.setSize(this.bw, this.bh);

    // 画布尺寸变了，命中圈要重新量
    this.hitCenter = null;
    this._needCalib = true;
  }
}
