import * as THREE from 'three';

/* ============================================================
   土星 · 云顶上方 200 km（第一人称）

   资料依据：NASA Saturn Facts / PDS Ring-Moon Systems Node / 卡西尼影像
   （资料包：07-产出与交付物\2026-12-10-土星第一人称渲染资料包）

   ── 这一版的物理底子 ────────────────────────────────────────
   1) 1 单位 = 1 km。土星赤道半径 60,268 km，镜头在云顶上方 200 km，
      所以半径 60,468 km。地平线俯角 = sqrt(2h/R) ≈ 4.67°：
      云顶会弯成一道弧，不是一条直线。
   2) 镜头在纬度约 1° 处：眼睛比环平面高 (R+h)·sin1° ≈ 1,055 km。
      在这个高度，环不可能横跨天顶——它被压成一条**贴着地平线的光带**
      （从遮挡它的地平线一直抬到 0° 视线高度）。想看到横跨天空的环，
      得退到几十万公里外的太空，那是另一个镜头。
   3) 太阳 13.8° 高。土星处太阳视直径 0.056°、辐照度 14.8 W/m²（地球的 1/92），
      所以云顶是暗的，亮的是临边的散射光（limb haze）和被太阳照亮的环。
   4) 环按真实半径画：C 74,658–92,000 / B 92,000–117,580 / 卡西尼缝 /
      A 122,170–136,775 / F 140,180 / E 180,000–480,000（PDS Rings Node）。
   5) 反照率采样卡西尼全球图：#fee9c3 / #e8d1a7 / #cfb89a。

   后期：线性 HDR → 泛光 → 太阳光束 → 电影调色 / 暗角 / 颗粒
   ============================================================ */

const KM = 1;
const R_EQ = 60268 * KM; // 赤道半径
const ALT = 200 * KM; // 云顶上方高度
const R_EYE = R_EQ + ALT; // 眼睛到地心的距离
const LAT = 1.0 * (Math.PI / 180); // 观测点纬度：决定眼睛比环平面高多少
const RING_PLANE_Y = -R_EYE * Math.sin(LAT); // 环平面在镜头下方多深（≈ −1055 km）

const SUN_EL = 0.240; // 太阳高度角 ≈13.8°
const SUN_AZ = 0.34;
const SUN_DIR = new THREE.Vector3(
  Math.sin(SUN_AZ) * Math.cos(SUN_EL),
  Math.sin(SUN_EL),
  -Math.cos(SUN_AZ) * Math.cos(SUN_EL)
).normalize();

/* 环半径（km） */
const RING = {
  cIn: 74658,
  cOut: 92000,
  bOut: 117580,
  cassOut: 122170,
  aOut: 136775,
  f: 140180,
  eOut: 480000,
};

const FAR = 4000000; // 4e6 km，够放下星空
const STAR_R = 3000000;

/* 采样自卡西尼全球图 */
const C = {
  hi: '#fee9c3',
  mid: '#e8d1a7',
  belt: '#cdb391',
  haze: '#f3d6a6',
  sun: '#fff3da',
  ring: '#e6ddcd',
  ringDark: '#a99f8e',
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

function makeGlowTexture(size = 256) {
  const S = size;
  const cv = document.createElement('canvas');
  cv.width = S;
  cv.height = S;
  const ctx = cv.getContext('2d');
  const g = ctx.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.18, 'rgba(255,246,228,0.55)');
  g.addColorStop(0.45, 'rgba(255,230,190,0.12)');
  g.addColorStop(1, 'rgba(255,214,160,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);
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
  g.addColorStop(0.44, 'rgba(250,241,220,0.98)');
  g.addColorStop(0.56, 'rgba(232,216,188,0.45)');
  g.addColorStop(1, 'rgba(190,168,140,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/* 卫星：真实视直径很小，这里略放大才点得中；位置按赤道面附近摆 */
const MOON_SKY = {
  titan: { az: 0.10, el: 0.055, size: 26 },
  enceladus: { az: -0.52, el: 0.045, size: 18 },
  mimas: { az: -0.30, el: 0.030, size: 16 },
  iapetus: { az: 0.40, el: 0.070, size: 17 },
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

    /* 着色器编译失败时 three 只往 console 里打一行，页面看起来就是"全黑"。
       这里把它接到 onError 上，屏幕上能直接看到原因。 */
    this.onError = null;
    this._watchdogDone = false;
    this.renderer.debug.onShaderError = (gl, program, vs, fs) => {
      const info = gl.getProgramInfoLog(program) || '';
      const vlog = gl.getShaderInfoLog(vs) || '';
      const flog = gl.getShaderInfoLog(fs) || '';
      const msg = ('着色器编译失败：' + (info + vlog + flog)).slice(0, 400);
      console.error(msg);
      if (this.onError) this.onError(msg);
    };

    this.scene = new THREE.Scene();

    // near/far 比例压到 4e5：远景是环（最远 48 万 km），近处是 200 km 外的云顶
    this.camera = new THREE.PerspectiveCamera(58, 1, 10, FAR);
    this.camera.rotation.order = 'YXZ';
    this.camera.position.set(0, 0, 0);

    this.yaw = 0;
    this.pitch = 0;
    this.targetYaw = 0;
    this.targetPitch = 0;
    this.t = 0;

    /* 知识标注锚点：仰角负数在地平线以上（地平线在 −4.67°），
       环带在 −4.5° ~ 0° 之间，所以环的标注用 −2.2° */
    const at = (azDeg, elDeg, dist) => {
      const az = azDeg * (Math.PI / 180);
      const el = elDeg * (Math.PI / 180);
      return new THREE.Vector3(
        Math.sin(az) * Math.cos(el) * dist,
        Math.sin(el) * dist,
        -Math.cos(az) * Math.cos(el) * dist
      );
    };

    this.anchorPoints = {
      ring: at(16, -2.2, 6000),
      wind: at(-16, -13.5, 900),
      temp: at(11, -10.5, 1200),
      air: at(-34, -4.2, 6000),
    };
    for (const [id, m] of Object.entries(MOON_SKY)) {
      this.anchorPoints['moon:' + id] = at(
        (m.az * 180) / Math.PI,
        (m.el * 180) / Math.PI,
        90000
      );
    }

    const col = (hex) => new THREE.Color(hex);
    this.uSun = { value: SUN_DIR.clone() };
    this.uSunCol = { value: col(C.sun) };
    this.uHaze = { value: col(C.haze) };
    this.uTime = { value: 0 };
    this.uCenter = { value: new THREE.Vector3(0, -R_EYE, 0) };
    this.uSunUV = { value: new THREE.Vector2(1, 0) };

    this._buildStars();
    this._buildDeck();
    this._buildRings();
    this._buildSun();
    this._buildSkyMoons();
    this._buildPost();

    this.noPost = new URLSearchParams(location.search).get('nopost') === '1';
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  /* ---------------- 星空 ---------------- */

  _buildStars() {
    const N = 4200;
    const pos = new Float32Array(N * 3);
    const col = new Float32Array(N * 3);
    const size = new Float32Array(N);
    const rnd = (i, k) => hash(i * 12.9898 + k * 78.233, i * 39.346 + k * 11.135);

    for (let i = 0; i < N; i++) {
      // 球面均匀取点
      const u = rnd(i, 1) * 2 - 1;
      const phi = rnd(i, 2) * Math.PI * 2;
      const s = Math.sqrt(Math.max(0, 1 - u * u));
      pos[i * 3] = Math.cos(phi) * s * STAR_R;
      pos[i * 3 + 1] = u * STAR_R;
      pos[i * 3 + 2] = Math.sin(phi) * s * STAR_R;

      // 色温：偏蓝到偏橙
      const t = rnd(i, 3);
      const b = 0.55 + rnd(i, 4) * 0.45;
      col[i * 3] = (0.75 + 0.25 * t) * b;
      col[i * 3 + 1] = (0.82 + 0.1 * (1 - Math.abs(t - 0.5) * 2)) * b;
      col[i * 3 + 2] = (1.0 - 0.3 * t) * b;
      size[i] = 1.2 + Math.pow(rnd(i, 5), 3) * 5.5;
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
      vertexShader: /* glsl */ `
        attribute float aSize;
        varying vec3 vCol;
        uniform float uTime;
        void main() {
          vCol = color;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          // 星点不随距离缩小：固定在无限远
          gl_Position = projectionMatrix * mv;
          gl_PointSize = aSize * (0.9 + 0.25 * sin(uTime * 1.3 + position.x * 0.01));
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
          gl_FragColor = vec4(vCol * 1.15, a);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    });
    mat.vertexColors = true;

    this.stars = new THREE.Points(geo, mat);
    this.stars.frustumCulled = false;
    this.stars.renderOrder = -5;
    this.scene.add(this.stars);
  }

  /* ---------------- 云顶（球面） ---------------- */

  _buildDeck() {
    const geo = new THREE.SphereGeometry(R_EQ, 192, 128);
    geo.translate(0, -R_EYE, 0);

    const mat = new THREE.ShaderMaterial({
      toneMapped: true,
      uniforms: {
        uSun: this.uSun,
        uSunCol: this.uSunCol,
        uHaze: this.uHaze,
        uCenter: this.uCenter,
        uTime: this.uTime,
        uHi: { value: new THREE.Color(C.hi) },
        uMid: { value: new THREE.Color(C.mid) },
        uBelt: { value: new THREE.Color(C.belt) },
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

        uniform vec3 uSun, uSunCol, uHaze, uCenter;
        uniform vec3 uHi, uMid, uBelt;
        uniform float uTime;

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
          for (int i = 0; i < 4; i++) { s += a * vnoise(p); p = rot * p * 2.03; a *= 0.5; }
          return s;
        }

        void main() {
          vec3 rel = vWorld - uCenter;
          vec3 n = normalize(rel);

          // 行星坐标：纬度 + 经度。纬向云带沿经度拉长
          float lat = asin(clamp(n.y, -1.0, 1.0));
          float lon = atan(rel.z, rel.x);

          // 三档波长的纬向带（真实土星就是这种低对比条带）
          float bands = sin(lat * 420.0) * 0.5 + sin(lat * 960.0 + 1.3) * 0.3 + sin(lat * 2100.0 + 2.7) * 0.2;
          // 纬向拉长的细絮
          float w1 = fbm2(vec2(lon * 520.0 + uTime * 0.06, lat * 2600.0));
          float w2 = fbm2(vec2(lon * 1700.0 + uTime * 0.10, lat * 8200.0) + 7.7);

          float alb = 0.54 + bands * 0.06 + (w1 - 0.5) * 0.14 + (w2 - 0.5) * 0.08;

          vec3 L = normalize(uSun);
          vec3 V = normalize(cameraPosition - vWorld);
          float ndl = max(dot(n, L), 0.0);

          vec3 albedo = mix(uBelt, uHi, clamp(alb, 0.0, 1.0));
          albedo = mix(albedo, uMid, 0.3);

          /* 太阳只有 13.8° 高：云顶本身是暗的（1 bar 处辐照度是地球的 1/92）。
             画面里的亮度全部来自临边散射光和环，云面只留一层暗底 + 极淡的条带。 */
          float sunSide = 0.55 + 0.45 * max(dot(normalize(vec3(L.x, 0.0, L.z)), normalize(vec3(-V.x, 0.0, -V.z))), 0.0);
          vec3 col = albedo * (0.030 + 0.05 * ndl) * sunSide * clamp(0.75 + 0.45 * bands + 0.3 * (w1 - 0.5), 0.25, 1.35);

          /* 临边辉光直接按"视线俯角"给，不依赖曲面法线：
             俯角 0° = 视线水平，越接近地平线（俯角 ≈ 4.67°）穿过的大气越厚，
             颜色越暖越亮；往下看则是背光的暗云顶。 */
          float dep = asin(clamp(-normalize(vWorld - cameraPosition).y, -1.0, 1.0));
          // 地平线的俯角：sqrt(2h/R) ≈ 4.67e-2 rad（200 km 高度）
          float horizonDep = 0.0813;
          vec3 hazeGlow = uHaze * (0.55 + 1.0 * pow(max(dot(-V, L), 0.0), 2.0));

          // 地平线往下 4° 左右是厚大气：亮，但别糊成一大片
          float haze = pow(1.0 - smoothstep(horizonDep + 0.002, horizonDep + 0.30, dep), 1.5);
          col = mix(col, hazeGlow * 0.85, clamp(haze * 0.9, 0.0, 1.0));

          // 临边那一条亮线（大气顶与真空的分界）
          float limbLine = exp(-pow((dep - horizonDep) / 0.0045, 2.0));
          col += hazeGlow * limbLine * 1.9;

          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    });

    this.deck = new THREE.Mesh(geo, mat);
    this.deck.frustumCulled = false;
    this.scene.add(this.deck);
  }

  /* ---------------- 环 ---------------- */

  _ringMaterial(inner, outer, opts = {}) {
    return new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      depthTest: true,
      side: THREE.DoubleSide,
      blending: THREE.NormalBlending,
      uniforms: {
        uSun: this.uSun,
        uSunCol: this.uSunCol,
        uRingCol: { value: new THREE.Color(C.ring) },
        uDarkCol: { value: new THREE.Color(C.ringDark) },
        uInner: { value: inner },
        uOuter: { value: outer },
        uOpacity: { value: opts.opacity ?? 1 },
        uIsE: { value: opts.isE ? 1 : 0 },
      },
      vertexShader: /* glsl */ `
        varying vec3 vWorld;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorld = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        precision highp float;
        varying vec3 vWorld;

        uniform vec3 uSun, uSunCol, uRingCol, uDarkCol;
        uniform float uInner, uOuter, uOpacity, uIsE;

        // 1D 噪声：环里的细环（ringlets）
        float h11(float x) {
          return fract(sin(x * 127.1) * 43758.5453);
        }
        float n11(float x) {
          float i = floor(x), f = fract(x);
          f = f * f * (3.0 - 2.0 * f);
          return mix(h11(i), h11(i + 1.0), f);
        }

        void main() {
          float r = length(vWorld.xz);
          float t = clamp((r - uInner) / (uOuter - uInner), 0.0, 1.0);

          /* 光学厚度剖面（D/C/B/卡西尼缝/A/F/E）按真实半径归一化到这张几何上 */
          float rD = 66900.0, rC = 74658.0, rB = 117580.0, rCass = 122170.0, rA = 136775.0, rF = 140180.0;
          float rE = 480000.0;
          float alpha;

          if (uIsE > 0.5) {
            // E 环：极稀薄，靠距离衰减
            alpha = 0.055 * smoothstep(180000.0, 240000.0, r) * (1.0 - smoothstep(400000.0, rE, r));
          } else {
            float d = (r - rD) / (rE - rD); // 0..1（不含 E）
            if (r < rC) alpha = 0.05;
            else if (r < rB) alpha = 0.30;
            else if (r < rCass) alpha = 0.95;
            else if (r < rA) alpha = 0.10;
            else if (r <= rF) alpha = 0.55;
            else alpha = 0.0;

            // 卡西尼缝、恩克缝、以及细环纹理
            if (r > rCass - 700.0 && r < rCass) alpha *= 0.25;
            if (r > 133424.0 && r < 133800.0) alpha *= 0.2; // Encke gap
            alpha *= 0.82 + 0.18 * n11(r * 0.004);
            alpha *= 0.9 + 0.1 * n11(r * 0.02);
            alpha *= smoothstep(rD, rD + 900.0, r) * (1.0 - smoothstep(rF - 300.0, rF + 500.0, r));
          }

          // 前向散射：朝太阳方向看，环粒子的亮度明显提高
          vec3 L = normalize(uSun);
          vec3 V = normalize(cameraPosition - vWorld);
          float fwd = pow(max(dot(-V, L), 0.0), 2.0);
          vec3 col = mix(uDarkCol, uRingCol, 0.35 + 0.65 * (0.5 + 0.5 * dot(normalize(vWorld), L)));
          col = mix(col, uSunCol, 0.25 + 0.6 * fwd);
          col *= 0.55 + 1.5 * fwd;

          gl_FragColor = vec4(col, clamp(alpha * uOpacity, 0.0, 1.0));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    });
  }

  _buildRings() {
    const mk = (inner, outer, opts) => {
      const geo = new THREE.RingGeometry(inner, outer, 720, 12);
      geo.rotateX(-Math.PI / 2);
      const mesh = new THREE.Mesh(geo, this._ringMaterial(inner, outer, opts));
      mesh.position.y = RING_PLANE_Y;
      mesh.renderOrder = 2;
      mesh.frustumCulled = false;
      this.scene.add(mesh);
      return mesh;
    };

    this.ringMain = mk(66900, RING.f, { opacity: 1 });
    this.ringE = mk(180000, RING.eOut, { opacity: 1, isE: true });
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
        opacity: 0.9,
        fog: false,
      })
    );
    this.sunGlow.position.copy(SUN_DIR).multiplyScalar(STAR_R * 0.8);
    this.sunGlow.scale.setScalar(260000);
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
    this.sunCore.position.copy(SUN_DIR).multiplyScalar(STAR_R * 0.8 - 1000);
    // 视直径 0.056°：在 3e6 km 的距离上约 2,900 km
    this.sunCore.scale.setScalar(4200);
    this.sunCore.renderOrder = 7;
    this.scene.add(this.sunCore);
  }

  _buildSkyMoons() {
    const tex = makeMoonTexture();
    this.moonSprites = {};
    for (const [id, m] of Object.entries(MOON_SKY)) {
      const sprite = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: tex,
          color: 0xfff2dc,
          transparent: true,
          depthWrite: false,
          depthTest: false,
          blending: THREE.AdditiveBlending,
          opacity: 0.8,
          fog: false,
        })
      );
      sprite.position.copy(this.anchorPoints['moon:' + id]);
      sprite.scale.setScalar(m.size * 46);
      sprite.renderOrder = 5;
      this.scene.add(sprite);
      this.moonSprites[id] = sprite;
    }
  }

  /* ---------------- 后期 ---------------- */

  _buildPost() {
    /* 后期需要浮点渲染目标。老显卡 / 部分驱动不支持 "半浮点 + 多重采样"，
       直接建会拿到不完整的帧缓冲，画面全黑（只有 HUD 还在）。这里先探测再降级。 */
    const gl = this.renderer.getContext();
    const caps = this.renderer.capabilities;
    const hasFloatRT = !!(
      gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float')
    );
    this.rtType = hasFloatRT ? THREE.HalfFloatType : THREE.UnsignedByteType;
    const maxSamples = caps.maxSamples || 0;
    this.rtSamples = Math.min(4, maxSamples);

    this.rtScene = new THREE.WebGLRenderTarget(2, 2, {
      type: this.rtType,
      depthBuffer: true,
      stencilBuffer: false,
      samples: this.rtSamples,
    });
    this.rtBright = new THREE.WebGLRenderTarget(2, 2, { type: this.rtType, depthBuffer: false });
    this.rtA = new THREE.WebGLRenderTarget(2, 2, { type: this.rtType, depthBuffer: false });
    this.rtB = new THREE.WebGLRenderTarget(2, 2, { type: this.rtType, depthBuffer: false });

    this.quadScene = new THREE.Scene();
    this.quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), null);
    this.quad.frustumCulled = false;
    this.quadScene.add(this.quad);

    this.matBright = new THREE.ShaderMaterial({
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
      uniforms: { tSrc: { value: null }, uThreshold: { value: 1.3 }, uKnee: { value: 0.8 } },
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
        uBloom: { value: 0.16 },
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

          // 太阳光束（穿过环缝/大气时的那种放射感）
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
            float sunNear = smoothstep(1.15, 0.10, length(uv - uSunScreen));
            col += rays * vec3(1.0, 0.85, 0.62) * 0.30 * uSunOn * sunNear;
          }

          // 横向光斑
          vec3 streak = vec3(0.0);
          for (int i = 1; i <= 6; i++) {
            float o = float(i) * 0.011;
            streak += texture2D(tBloom, uv + vec2(o, 0.0)).rgb;
            streak += texture2D(tBloom, uv - vec2(o, 0.0)).rgb;
          }
          col += streak * vec3(0.32, 0.28, 0.40) * 0.045 * uSunOn;

          col *= 1.02;
          col = aces(max(col, 0.0));

          col *= vec3(1.04, 1.0, 0.95);
          float l = dot(col, vec3(0.299, 0.587, 0.114));
          col = mix(vec3(l), col, 1.08);
          col = col * 0.97 + vec3(0.006, 0.006, 0.010);

          float vig = smoothstep(0.95, 0.25, r2 * 1.5);
          col *= mix(0.70, 1.0, vig);
          col += (h21(uv * uRes + uTime * 61.0) - 0.5) * 0.020;

          gl_FragColor = vec4(max(col, 0.0), 1.0);
          #include <colorspace_fragment>
        }
      `,
    });
  }

  _blit(material, target) {
    this.quad.material = material;
    this.renderer.setRenderTarget(target);
    this.renderer.clear(true, false, false);
    this.renderer.render(this.quadScene, this.quadCam);
  }

  _renderPost() {
    const r = this.renderer;

    r.setRenderTarget(this.rtScene);
    r.clear();
    r.render(this.scene, this.camera);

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

    const u = this.matComposite.uniforms;
    u.tScene.value = this.rtScene.texture;
    u.tBloom.value = this.rtB.texture;
    u.tBright.value = this.rtBright.texture;
    u.uTime.value = this.t;
    u.uRes.value.set(this.rtScene.width, this.rtScene.height);

    const sp = SUN_DIR.clone().multiplyScalar(STAR_R * 0.8).add(this.camera.position);
    sp.project(this.camera);
    const onScreen = sp.z < 1 && Math.abs(sp.x) < 1.4 && Math.abs(sp.y) < 1.4;
    u.uSunScreen.value.set(sp.x * 0.5 + 0.5, sp.y * 0.5 + 0.5);
    u.uSunOn.value = onScreen ? 1.0 : 0.0;

    const dirLen = Math.hypot(sp.x, sp.y) || 1;
    this.uSunUV.value.set(sp.x / dirLen, sp.y / dirLen);

    r.setRenderTarget(null);
    // 视口必须用"绘制缓冲"尺寸（CSS 尺寸 × devicePixelRatio），
    // 用 CSS 尺寸会让合成画面只画进左下角一小块，其余是黑的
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
  }

  look(nx, ny) {
    this.targetYaw = (0.5 - nx) * 1.15;
    this.targetPitch = (0.5 - ny) * 0.5;
  }

  holdLook() {
    this.targetYaw = this.yaw;
    this.targetPitch = this.pitch;
  }

  /* ---------- 每帧 ---------- */

  update(dt) {
    // 画布还没被布局（宽高为 0）时不要渲染：视口会退化成 1×1，整屏就是黑的
    if (!this.canvas.clientWidth || !this.canvas.clientHeight) return;
    this.t += dt;
    this.uTime.value = this.t;

    const k = 1 - Math.exp(-dt * 5);
    this.yaw += (this.targetYaw - this.yaw) * k;
    this.pitch += (this.targetPitch - this.pitch) * k;

    // 悬浮感：极慢的起伏 + 呼吸式偏航 + 一点点侧倾
    const bob = Math.sin(this.t * 0.5) * 0.05 + Math.sin(this.t * 0.19 + 1.1) * 0.03;
    this.camera.position.set(0, bob, 0);
    this.camera.rotation.x = this.pitch - 0.02 + Math.sin(this.t * 0.17) * 0.004;
    this.camera.rotation.y = this.yaw + Math.sin(this.t * 0.13) * 0.006;
    this.camera.rotation.z = Math.sin(this.t * 0.09 + 0.6) * 0.004;

    this.stars.position.copy(this.camera.position);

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

  /** 后期链路不工作时退回"直接渲染"（没有泛光/调色，但至少看得见） */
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

  /* 兜底自检：合成之后读一次画布中心像素，全黑就说明后期链路在这台机器上没工作 */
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

  /* ---------- 投影 ---------- */

  project(key) {
    const v = this.anchorPoints[key];
    if (!v) return { visible: false, x: 0, y: 0 };

    const view = v.clone().applyMatrix4(this.camera.matrixWorldInverse);
    if (view.z > -40) return { visible: false, x: 0, y: 0 };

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

    // 渲染目标尺寸跟随真实绘制缓冲，但设个上限：4K 屏 × 半浮点 × 4xMSAA 很容易把显存/驱动搞崩
    const dsize = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    const cap = 2560;
    const k = Math.min(1, cap / Math.max(dsize.x, 1));
    const rw = Math.max(2, Math.floor(dsize.x * k));
    const rh = Math.max(2, Math.floor(dsize.y * k));
    this.rtScene.setSize(rw, rh);
    this.bw = Math.max(2, Math.floor(rw / 4));
    this.bh = Math.max(2, Math.floor(rh / 4));
    this.rtBright.setSize(this.bw, this.bh);
    this.rtA.setSize(this.bw, this.bh);
    this.rtB.setSize(this.bw, this.bh);
  }
}
