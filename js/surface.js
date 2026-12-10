import * as THREE from 'three';

/* ============================================================
   土星 · 云顶（第一人称）— 第 4 版

   资料依据：NASA Saturn Facts / PDS Ring-Moon Systems Node / 卡西尼影像
   （资料包：07-产出与交付物\2026-12-10-土星第一人称渲染资料包）

   这一版放弃"地球积云"的做派，回到卡西尼实拍的土星云顶：

   1) 土星云顶是**平滑的纬向云带**，不是地球那种一朵朵积云
      画面由东西向长条云带 + 细絮 + 强大气透视组成（低对比、奶油色）
   2) 光是低太阳（5.7°）的掠射光
      太阳视直径只有 0.056°（画面上 1～2 像素），辐照度是地球的 1/92。
      所以贴近地面的平顶只拿到 ~0.1 的直射，画面不能通亮：
      近处暗、远处被散射光提亮，明暗结构靠这个梯度
   3) 天空是米黄 → 暗褐，不是蓝色
      氢氦大气瑞利散射极弱（NASA：pale yellow-beige）
   4) 环只在赤道地平线上
      站在赤道云顶，眼睛就在环平面上，27 万公里的环被压成一条贴着地平线的亮线
   5) 反照率取自卡西尼全球图采样（2880×1440，Björn Jónsson 拼图）
      亮带 #fee9c3 / 中带 #e8d1a7 / 暗带 #cfb89a

   后期：线性 HDR → 亮部提取 → 泛光 → 太阳光束 → 电影调色 / 暗角 / 颗粒
   ============================================================ */

const SUN_EL = 0.100; // 太阳高度角 ≈5.7°
const SUN_AZ = 0.32;
const SUN_DIR = new THREE.Vector3(
  Math.sin(SUN_AZ) * Math.cos(SUN_EL),
  Math.sin(SUN_EL),
  -Math.cos(SUN_AZ) * Math.cos(SUN_EL)
).normalize();

const EYE = 140; // 视线高度（米）：贴着云顶
const DECK_SIZE = 12000;
const RING_R = 5000;

/* 采样自卡西尼全球图（纬度带均值） */
const C = {
  hi: '#fee9c3',
  mid: '#e8d1a7',
  belt: '#cdb391',
  haze: '#efd3a6',
  skyHor: '#f9e1b6',
  skyMid: '#a2836a',
  skyZen: '#2f272a',
  sun: '#fff3da',
  ring: '#ece1cf',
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

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (a, b, x) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/* ---------------- 程序化贴图 ---------------- */

/* 云体：abs 噪声（billow）做出"一团一团"的蓬松轮廓，
   底部实、顶部碎，椭圆域收边。alpha 就是云的形状。 */
function makeCloudTexture(seed, opts = {}) {
  const { freq = 4.2, thr0 = 0.34, thr1 = 0.56, radialK = 0.42, fine = 0.3, size = 384 } = opts;
  const S = size;
  const cv = document.createElement('canvas');
  cv.width = S;
  cv.height = S;
  const ctx = cv.getContext('2d');
  const img = ctx.createImageData(S, S);
  const d = img.data;

  for (let y = 0; y < S; y++) {
    const v = y / (S - 1);
    for (let x = 0; x < S; x++) {
      const u = x / (S - 1);
      const dx = (u - 0.5) * 2.0;
      const dy = (v - 0.5) * 2.0;
      const radial = Math.sqrt(dx * dx * 0.55 + dy * dy);

      let n = 0;
      let amp = 0.55;
      let f = freq;
      for (let o = 0; o < 5; o++) {
        const nn = noise2(u * f + seed * 13.7 + o * 5.1, v * f * 1.15 + seed * 7.3 + o * 9.7);
        n += amp * Math.abs(nn * 2 - 1);
        f *= 2.01;
        amp *= 0.5;
      }

      let a = smooth(thr0, thr1, n * 1.5 - radialK * radial);
      // 边缘加细碎，别像一团雾
      const fn = noise2(u * 13.0 + seed * 3.3, v * 13.0 + seed * 1.7);
      a = a * (1.0 - fine) + a * fine * (0.4 + 1.2 * fn);
      // 底部实、顶部碎
      a *= 0.5 + 0.5 * smooth(0.08, 0.62, v);
      a *= 1.0 - smooth(0.72, 1.0, radial);

      const i4 = (y * S + x) * 4;
      d[i4] = 255;
      d[i4 + 1] = 249;
      d[i4 + 2] = 236;
      d[i4 + 3] = Math.round(clamp01(a) * 255);
    }
  }

  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  return tex;
}

function makeSoftTexture() {
  const S = 256;
  const cv = document.createElement('canvas');
  cv.width = S;
  cv.height = S;
  const ctx = cv.getContext('2d');
  const g = ctx.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.4, 'rgba(255,247,232,0.5)');
  g.addColorStop(1, 'rgba(255,240,214,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeDotTexture() {
  const S = 64;
  const cv = document.createElement('canvas');
  cv.width = S;
  cv.height = S;
  const ctx = cv.getContext('2d');
  const g = ctx.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.3, 'rgba(255,242,220,0.6)');
  g.addColorStop(1, 'rgba(255,232,196,0)');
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
  g.addColorStop(0.46, 'rgba(250,241,220,0.98)');
  g.addColorStop(0.58, 'rgba(232,216,188,0.5)');
  g.addColorStop(0.72, 'rgba(208,186,156,0.12)');
  g.addColorStop(1, 'rgba(190,168,140,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/* 卫星视直径真实值很小（土卫六约 0.25°），这里放大约 3 倍才点得中 */
const MOON_SKY = {
  titan: { pos: new THREE.Vector3(58, 470, -1520), size: 24 },
  enceladus: { pos: new THREE.Vector3(-480, 322, -1520), size: 17 },
  mimas: { pos: new THREE.Vector3(-262, 268, -1520), size: 15 },
  iapetus: { pos: new THREE.Vector3(340, 372, -1520), size: 16 },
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

    this.scene = new THREE.Scene();

    this.camera = new THREE.PerspectiveCamera(58, 1, 0.5, 16000);
    this.camera.rotation.order = 'YXZ';
    this.camera.position.set(0, EYE, 0);

    this.yaw = 0;
    this.pitch = 0;
    this.targetYaw = 0;
    this.targetPitch = 0;
    this.t = 0;

    this.anchorPoints = {
      ring: new THREE.Vector3(-2200, 44, -3500),
      wind: new THREE.Vector3(520, 130, -700),
      temp: new THREE.Vector3(470, 300, -1100),
      air: new THREE.Vector3(70, 600, -1000),
    };
    for (const [id, m] of Object.entries(MOON_SKY)) {
      this.anchorPoints['moon:' + id] = m.pos;
    }

    const col = (hex) => new THREE.Color(hex);
    this.uSun = { value: SUN_DIR.clone() };
    this.uSunCol = { value: col(C.sun) };
    this.uHaze = { value: col(C.haze) };
    this.uSkyMid = { value: col(C.skyMid) };
    this.uSkyLow = { value: col(C.skyHor) };
    this.uSkyZen = { value: col(C.skyZen) };
    this.uTime = { value: 0 };
    this.uSunUV = { value: new THREE.Vector2(1, 0) };

    this._buildSky();
    this._buildDeck();
    this._buildWisps();
    this._buildRingLine();
    this._buildHorizonBand();
    this._buildMist();
    this._buildSkyMoons();
    this._buildParticles();
    this._buildPost();

    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  /* ---------------- 天空 ---------------- */

  _buildSky() {
    this.skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      depthTest: false,
      fog: false,
      uniforms: {
        uSun: this.uSun,
        uSunCol: this.uSunCol,
        uHaze: this.uHaze,
        uSkyMid: this.uSkyMid,
        uSkyLow: this.uSkyLow,
        uSkyZen: this.uSkyZen,
        uTime: this.uTime,
      },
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
        uniform vec3 uSun, uSunCol, uHaze, uSkyMid, uSkyLow, uSkyZen;
        uniform float uTime;

        float h21(vec2 p) {
          p = fract(p * vec2(123.34, 456.21));
          p += dot(p, p + 45.32);
          return fract(p.x * p.y);
        }

        void main() {
          vec3 d = normalize(vDir);
          float h = d.y;

          // 氢氦大气瑞利散射极弱：天空是"米黄 → 暗褐"，不是蓝的
          vec3 col = mix(uSkyLow, uSkyMid, smoothstep(-0.02, 0.13, h));
          col = mix(col, uSkyZen, smoothstep(0.04, 0.62, h));
          col += uHaze * exp(-abs(h) * 16.0) * 0.30;
          col += uSkyLow * exp(-abs(h) * 240.0) * 0.42;
          // 地平线以下（云海远处的散射光）压暗一点，远景云带才有剪影可读
          col = mix(vec3(0.16, 0.115, 0.085), col, smoothstep(-0.20, -0.005, h));

          // 太阳：视直径 0.056°（1～2 像素）；周围是大范围前向散射光晕
          float sd = max(dot(d, uSun), 0.0);
          col += uSunCol * smoothstep(0.99990, 0.99996, sd) * 9.0;
          col += uSunCol * pow(sd, 2400.0) * 1.7;
          col += uSunCol * pow(sd, 110.0) * 0.55;
          col += uSunCol * pow(sd, 9.0) * 0.075;

          // 高处才有的星
          vec2 sp = vec2(atan(d.z, d.x), asin(clamp(h, -1.0, 1.0))) * 170.0;
          float star = step(0.9975, h21(floor(sp) + 2.7));
          float tw = 0.65 + 0.35 * sin(uTime * 1.7 + h21(floor(sp)) * 30.0);
          col += vec3(0.85, 0.88, 1.0) * star * tw * smoothstep(0.16, 0.5, h) * 0.45;

          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    });

    this.sky = new THREE.Mesh(new THREE.SphereGeometry(7000, 48, 32), this.skyMat);
    this.sky.frustumCulled = false;
    this.sky.renderOrder = -10;
    this.scene.add(this.sky);
  }

  /* ---------------- 云海：纬向云带 ---------------- */

  _buildDeck() {
    const SEG = 256;
    const geo = new THREE.PlaneGeometry(DECK_SIZE, DECK_SIZE, SEG, SEG);
    geo.rotateX(-Math.PI / 2);

    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      // 极缓的云涌：只为让地平线不是一条几何直线
      const swell = fbm(x * 0.00055 + 11.3, z * 0.0021 + 4.7, 3);
      let hgt = (swell - 0.5) * 26;
      const d = Math.hypot(x, z);
      hgt *= 0.35 + 0.65 * Math.min(1, Math.max(0, (d - 120) / 600));
      pos.setY(i, hgt - 1.5);
    }
    geo.computeVertexNormals();

    const mat = new THREE.ShaderMaterial({
      toneMapped: true,
      uniforms: {
        uSun: this.uSun,
        uSunCol: this.uSunCol,
        uHaze: this.uHaze,
        uSkyMid: this.uSkyMid,
        uSkyLow: this.uSkyLow,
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

        uniform vec3 uSun, uSunCol, uHaze, uSkyMid, uSkyLow;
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
          for (int i = 0; i < 3; i++) { s += a * vnoise(p); p = rot * p * 2.03; a *= 0.5; }
          return s;
        }

        void main() {
          vec2 p = vWorld.xz;
          // 风：赤道急流 ~400 m/s，画面里按比例缩小
          vec2 flow = vec2(uTime * 24.0, uTime * 1.0);

          /* 纬向云带：土星云顶的主结构是东西向长条，但对比度极低（真实就这样），
             再叠一层沿 x 缓慢起伏的相位，避免变成"直条纹" */
          float warp = fbm2(p * 0.0009 + 4.1);
          float zc = p.y + (warp - 0.5) * 2400.0 + sin(p.x * 0.00021 + 1.3) * 380.0;
          float bands = sin(zc * 0.00085) * 0.5
                      + sin(zc * 0.0027 + 1.7) * 0.3
                      + sin(zc * 0.0093 + 3.4) * 0.2;

          // 细絮：东西向拉长
          float w1 = fbm2((p - flow) * vec2(0.0026, 0.0092));
          float w2 = fbm2((p - flow * 1.6) * vec2(0.0048, 0.0360) + 7.7);

          float alb = 0.52 + bands * 0.006 + (w1 - 0.5) * 0.022 + (w2 - 0.5) * 0.014;

          // 轻微法线起伏（不要做出沙丘那种颗粒感）
          float e = 9.0;
          float h0 = fbm2((p - flow) * vec2(0.0026, 0.0092));
          float hx = fbm2((p - flow + vec2(e, 0.0)) * vec2(0.0026, 0.0092));
          float hz = fbm2((p - flow + vec2(0.0, e)) * vec2(0.0026, 0.0092));
          vec3 n = normalize(vNormal + vec3(-(hx - h0) * 0.35, 0.0, -(hz - h0) * 0.9));

          vec3 L = normalize(uSun);
          vec3 V = normalize(cameraPosition - vWorld);
          float ndl = max(dot(n, L), 0.0);

          vec3 albedo = mix(uBelt, uHi, clamp(alb, 0.0, 1.0));
          albedo = mix(albedo, uMid, 0.35);

          // 太阳只有 5.7° 高：直射很弱，近处云海几乎全暗——画面需要这个"暗下沿"
          vec3 col = albedo * (uSunCol * ndl * 0.35 + mix(uSkyLow, uSkyMid, 0.55) * 0.03);
          col += uSunCol * pow(ndl, 2.5) * 0.05;

          // 大气透视：近处暗、远处被散射光吃掉——整幅画面的明暗结构靠这个
          float dist = length(vWorld - cameraPosition);
          float k = 1.0 - exp(-dist * 0.00024);

          // 朝太阳方位的前向散射亮带（真实存在，只在远处明显）
          float azP = atan(vWorld.x - cameraPosition.x, -(vWorld.z - cameraPosition.z));
          float azS = atan(L.x, -L.z);
          float align = pow(max(cos(azP - azS), 0.0), 5.0);
          col += uSunCol * align * 0.95 * smoothstep(0.15, 0.9, k);

          float fwd = pow(max(dot(-V, L), 0.0), 2.5);
          vec3 hazeCol = mix(uHaze, uSunCol, 0.30 + 0.70 * fwd) * 0.9;
          col = mix(col, hazeCol, clamp(pow(k, 1.8), 0.0, 0.97));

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

  /* ---------------- 云体：大块、分层、按伪法线打光 ---------------- */

  _cloudMaterial(tex, opacity) {
    return new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      depthTest: true,
      fog: false,
      uniforms: {
        uMap: { value: tex },
        uSunCol: this.uSunCol,
        uHaze: this.uHaze,
        uSun: this.uSun,
        uSunUV: this.uSunUV,
        uOpacity: { value: opacity },
        uLit: { value: new THREE.Color('#e2c9a2') },
        uDim: { value: new THREE.Color('#221a14') },
        uSize: { value: new THREE.Vector2(1, 1) },
      },
      vertexShader: /* glsl */ `
        uniform vec2 uSize;
        varying vec2 vUv;
        varying vec3 vWorld;
        void main() {
          vUv = uv;
          vec4 origin = modelMatrix * vec4(0.0, 0.0, 0.0, 1.0);
          vWorld = origin.xyz;
          vec4 mv = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
          mv.xy += position.xy * uSize;
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        precision highp float;
        varying vec2 vUv;
        varying vec3 vWorld;

        uniform sampler2D uMap;
        uniform vec3 uSunCol, uHaze, uSun;
        uniform vec2 uSunUV;
        uniform float uOpacity;
        uniform vec3 uLit, uDim;

        void main() {
          float a = texture2D(uMap, vUv).a;
          if (a < 0.02) discard;
          a = smoothstep(0.14, 0.60, a);

          // alpha 的梯度当伪法线：云体内部平，迎光边缘朝太阳、背光边缘朝反向
          float d = 0.006;
          float hx = texture2D(uMap, vUv + vec2(d, 0.0)).a - texture2D(uMap, vUv - vec2(d, 0.0)).a;
          float hy = texture2D(uMap, vUv + vec2(0.0, d)).a - texture2D(uMap, vUv - vec2(0.0, d)).a;
          vec3 n = normalize(vec3(-hx * 6.5, -hy * 6.5, 1.0));
          vec3 L = normalize(vec3(uSunUV.x, uSunUV.y, 0.5));

          float ndl = dot(n, L);
          float lit = smoothstep(-0.45, 0.85, ndl);
          vec3 col = mix(uDim, uLit, lit);
          col += uSunCol * pow(max(ndl, 0.0), 2.4) * 0.7;

          // 云底暗、云顶亮
          col *= 0.40 + 0.66 * smoothstep(0.0, 0.95, vUv.y);

          // 距离雾：远处的云堤化在地平线的光里
          float dist = length(vWorld - cameraPosition);
          float fog = 1.0 - exp(-dist * 0.00015);
          vec3 V = normalize(vWorld - cameraPosition);
          float fwd = pow(max(dot(-V, normalize(uSun)), 0.0), 3.0);
          vec3 fogCol = mix(uHaze, uSunCol, 0.3 + 0.7 * fwd) * 0.9;
          col = mix(col, fogCol, clamp(fog, 0.0, 0.93));

          gl_FragColor = vec4(col, a * uOpacity);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    });
  }

  _buildWisps() {
    this.wisps = [];
    const rnd = (i) => hash(i * 3.71, i * 8.13);
    const geo = new THREE.PlaneGeometry(1, 1, 1, 1);
    const texs = [
      makeCloudTexture(1.7, { freq: 4.2 }),
      makeCloudTexture(4.3, { freq: 3.6, thr0: 0.3, thr1: 0.54 }),
      makeCloudTexture(9.1, { freq: 5.0 }),
    ];

    const put = (az, dist, w, h, y, op) => {
      const i = this.wisps.length;
      const mat = this._cloudMaterial(texs[i % 3], op);
      mat.uniforms.uSize.value.set(w, h);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(Math.sin(az) * dist, y, -Math.cos(az) * dist);
      mesh.renderOrder = 2;
      mesh.frustumCulled = false;
      this.scene.add(mesh);
      this.wisps.push({
        mesh,
        baseX: mesh.position.x,
        drift: 1.5 + rnd(i + 3) * 4,
        phase: rnd(i + 5) * 6.28,
      });
    };

    /* 地平线上的几层云堤：只为打散那条几何地平线，
       不做满屏云团——土星云顶本来就不是地球那种积云 */
    put(-0.55, 3000, 5200, 620, 20, 0.55);
    put(0.62, 3600, 6000, 700, 10, 0.5);
    put(-1.65, 2700, 4600, 560, 60, 0.45);
    put(1.75, 4200, 6800, 760, -20, 0.4);
    put(0.05, 4400, 7200, 820, 40, 0.38);
  }

  /* ---------------- 环：赤道云顶只能看到一条贴地平线的亮线 ---------------- */

  _buildRingLine() {
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      depthTest: true,
      fog: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uSun: this.uSun,
        uSunCol: this.uSunCol,
        uRingCol: { value: new THREE.Color(C.ring) },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        varying vec3 vWorld;
        void main() {
          vUv = uv;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorld = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        precision highp float;
        varying vec2 vUv;
        varying vec3 vWorld;
        uniform vec3 uSun, uSunCol, uRingCol;

        void main() {
          vec3 L = normalize(uSun);
          float az = atan(vWorld.x, -vWorld.z);
          float sunAz = atan(L.x, -L.z);
          float dAz = abs(mod(az - sunAz + 3.14159265, 6.2831853) - 3.14159265);
          float sunward = pow(max(cos(dAz), 0.0), 1.5);

          float y = vUv.y;
          float core = exp(-pow((y - 0.5) * 20.0, 2.0));
          float glow = exp(-pow((y - 0.5) * 1.15, 2.0)) * 1.1;
          float bright = 0.30 + 1.0 * sunward;

          float bands = 0.85 + 0.15 * sin(az * 37.0 + 1.7) * sin(az * 11.0);
          vec3 col = mix(uRingCol, uSunCol, sunward * 0.4) * (core * 9.0 + glow) * bright * bands;
          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    });

    this.ringLine = new THREE.Mesh(
      new THREE.CylinderGeometry(RING_R, RING_R, 90, 160, 1, true),
      mat
    );
    this.ringLine.position.y = EYE + 4;
    this.ringLine.renderOrder = 1;
    this.scene.add(this.ringLine);
  }

  /* ---------------- 地平线雾幕：把云海与天空的接缝化开 ---------------- */

  _buildHorizonBand() {
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      depthTest: true,
      fog: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uSun: this.uSun,
        uSunCol: this.uSunCol,
        uHaze: this.uHaze,
        uSkyLow: this.uSkyLow,
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        varying vec3 vWorld;
        void main() {
          vUv = uv;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorld = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        precision highp float;
        varying vec2 vUv;
        varying vec3 vWorld;
        uniform vec3 uSun, uSunCol, uHaze, uSkyLow;

        void main() {
          vec3 L = normalize(uSun);
          float az = atan(vWorld.x, -vWorld.z);
          float sunAz = atan(L.x, -L.z);
          float dAz = abs(mod(az - sunAz + 3.14159265, 6.2831853) - 3.14159265);
          float sunward = pow(max(cos(dAz), 0.0), 1.4);

          // 上下对称的一层薄雾：中间最亮，把地平线糊开
          float y = abs(vUv.y - 0.5) * 2.0;
          float band = exp(-y * 5.5) * 0.55 + exp(-y * 1.6) * 0.18;
          vec3 col = mix(uHaze, uSkyLow, 0.25) * (0.35 + 0.9 * sunward) * band;
          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    });

    this.horizonBand = new THREE.Mesh(
      new THREE.CylinderGeometry(6800, 6800, 1500, 96, 1, true),
      mat
    );
    this.horizonBand.position.y = EYE;
    this.horizonBand.renderOrder = 3;
    this.scene.add(this.horizonBand);
  }

  /* ---------------- 远景霾 ---------------- */

  _buildMist() {
    const tex = makeSoftTexture();
    this.mist = [];
    const rnd = (i) => hash(i * 3.9, i * 7.3);
    for (let i = 0; i < 4; i++) {
      const sprite = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: tex,
          color: 0xffe9c6,
          transparent: true,
          opacity: 0.016 + rnd(i) * 0.012,
          depthWrite: false,
          depthTest: true,
          blending: THREE.AdditiveBlending,
          fog: false,
        })
      );
      const az = (rnd(i + 1) - 0.5) * 2.8;
      const dist = 4000 + rnd(i + 2) * 2200;
      sprite.position.set(Math.sin(az) * dist, 150 + rnd(i + 3) * 180, -Math.cos(az) * dist);
      sprite.scale.set(5600 + rnd(i + 4) * 2000, 260 + rnd(i + 5) * 200, 1);
      sprite.renderOrder = 0;
      this.scene.add(sprite);
      this.mist.push({ sprite, baseX: sprite.position.x, drift: 2 + rnd(i) * 3 });
    }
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
          opacity: 0.75,
          fog: false,
        })
      );
      sprite.position.copy(m.pos);
      sprite.scale.set(m.size, m.size, 1);
      sprite.renderOrder = 4;
      this.scene.add(sprite);
      this.moonSprites[id] = sprite;
    }
  }

  _buildParticles() {
    const N = 700;
    const pos = new Float32Array(N * 3);
    const rnd = (k) => hash(k * 1.7, k * 9.1);
    for (let i = 0; i < N; i++) {
      pos[i * 3] = (rnd(i) - 0.5) * 1200;
      pos[i * 3 + 1] = 4 + rnd(i + 1) * 240;
      pos[i * 3 + 2] = -40 - rnd(i + 2) * 1100;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));

    this.particles = new THREE.Points(
      geo,
      new THREE.PointsMaterial({
        size: 2.4,
        map: makeDotTexture(),
        color: 0xffe6c4,
        transparent: true,
        opacity: 0.22,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        sizeAttenuation: true,
        fog: false,
      })
    );
    this.particles.renderOrder = 3;
    this.scene.add(this.particles);
  }

  /* ---------------- 后期 ---------------- */

  _buildPost() {
    this.rtScene = new THREE.WebGLRenderTarget(2, 2, {
      type: THREE.HalfFloatType,
      depthBuffer: true,
      stencilBuffer: false,
      samples: 4,
    });
    this.rtBright = new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, depthBuffer: false });
    this.rtA = new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, depthBuffer: false });
    this.rtB = new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, depthBuffer: false });

    this.quadScene = new THREE.Scene();
    this.quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), null);
    this.quad.frustumCulled = false;
    this.quadScene.add(this.quad);

    this.matBright = new THREE.ShaderMaterial({
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
      uniforms: { tSrc: { value: null }, uThreshold: { value: 1.0 }, uKnee: { value: 0.9 } },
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
        uBloom: { value: 0.38 },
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

        // 渲染到 render target 时 three 不做色调映射，线性 HDR 的曝光统一放这里
        vec3 aces(vec3 x) {
          return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
        }

        void main() {
          vec2 uv = vUv;
          vec2 d = uv - 0.5;
          float r2 = dot(d, d);

          float ca = 0.0014 * r2;
          vec3 col;
          col.r = texture2D(tScene, uv + d * ca).r;
          col.g = texture2D(tScene, uv).g;
          col.b = texture2D(tScene, uv - d * ca).b;

          col += texture2D(tBloom, uv).rgb * uBloom;

          // 太阳光束
          if (uSunOn > 0.001) {
            vec2 dir = (uSunScreen - uv) * 0.55;
            vec3 rays = vec3(0.0);
            float w = 0.0;
            for (int i = 0; i < 16; i++) {
              float t = float(i) / 15.0;
              float ww = pow(1.0 - t, 2.6);
              rays += texture2D(tBright, uv + dir * t).rgb * ww;
              w += ww;
            }
            rays /= max(w, 0.001);
            col += rays * vec3(1.0, 0.84, 0.58) * 0.45 * uSunOn;
          }

          // 横向光斑（很轻）
          vec3 streak = vec3(0.0);
          for (int i = 1; i <= 5; i++) {
            float o = float(i) * 0.010;
            streak += texture2D(tBloom, uv + vec2(o, 0.0)).rgb;
            streak += texture2D(tBloom, uv - vec2(o, 0.0)).rgb;
          }
          col += streak * vec3(0.35, 0.30, 0.42) * 0.03 * uSunOn;

          col *= 0.96;
          col = aces(max(col, 0.0));

          // 调色：暖高光、压暗部、略提饱和
          col *= vec3(1.05, 1.0, 0.94);
          col = mix(col, vec3(1.0, 0.93, 0.82) * max(max(col.r, col.g), col.b), 0.13);
          float l = dot(col, vec3(0.299, 0.587, 0.114));
          col = mix(vec3(l), col, 1.1);
          col = col * 0.97 + vec3(0.010, 0.008, 0.011);

          float vig = smoothstep(0.95, 0.25, r2 * 1.5);
          col *= mix(0.68, 1.0, vig);
          col += (h21(uv * uRes + uTime * 61.0) - 0.5) * 0.021;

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

    const sp = SUN_DIR.clone().multiplyScalar(4000).add(this.camera.position);
    sp.project(this.camera);
    const onScreen = sp.z < 1 && Math.abs(sp.x) < 1.3 && Math.abs(sp.y) < 1.3;
    u.uSunScreen.value.set(sp.x * 0.5 + 0.5, sp.y * 0.5 + 0.5);
    u.uSunOn.value = onScreen ? 1.0 : 0.0;

    const dirLen = Math.hypot(sp.x, sp.y) || 1;
    this.uSunUV.value.set(sp.x / dirLen, sp.y / dirLen);

    r.setRenderTarget(null);
    r.setViewport(0, 0, this.canvas.clientWidth || 1, this.canvas.clientHeight || 1);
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
    this.t += dt;
    this.uTime.value = this.t;

    const k = 1 - Math.exp(-dt * 5);
    this.yaw += (this.targetYaw - this.yaw) * k;
    this.pitch += (this.targetPitch - this.pitch) * k;

    // 悬浮感：上下浮 + 极慢的呼吸式偏航 + 一点侧倾
    const bob = Math.sin(this.t * 0.62) * 0.3 + Math.sin(this.t * 0.23 + 1.1) * 0.14;
    this.camera.position.set(0, EYE + bob, 0);
    this.camera.rotation.x = this.pitch - 0.05 + Math.sin(this.t * 0.19) * 0.0045;
    this.camera.rotation.y = this.yaw + Math.sin(this.t * 0.14) * 0.008;
    this.camera.rotation.z = Math.sin(this.t * 0.11 + 0.6) * 0.005;

    this.sky.position.copy(this.camera.position);
    this.ringLine.position.x = this.camera.position.x;
    this.horizonBand.position.x = this.camera.position.x;

    for (const w of this.wisps) {
      w.mesh.position.x = w.baseX + Math.sin(this.t * 0.02 * w.drift + w.phase) * w.drift * 20;
    }
    for (const m of this.mist) {
      m.sprite.position.x = m.baseX + Math.sin(this.t * 0.02 + m.drift) * 40;
    }

    const pos = this.particles.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      let x = pos.getX(i) + dt * 40;
      if (x > 600) x -= 1200;
      pos.setX(i, x);
    }
    pos.needsUpdate = true;

    this._renderPost();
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

    const pr = Math.min(window.devicePixelRatio || 1, 2);
    const rw = Math.max(2, Math.floor(w * pr));
    const rh = Math.max(2, Math.floor(h * pr));
    this.rtScene.setSize(rw, rh);
    this.bw = Math.max(2, Math.floor(rw / 4));
    this.bh = Math.max(2, Math.floor(rh / 4));
    this.rtBright.setSize(this.bw, this.bh);
    this.rtA.setSize(this.bw, this.bh);
    this.rtB.setSize(this.bw, this.bh);
  }
}
