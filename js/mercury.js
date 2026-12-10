import * as THREE from 'three';
import { buildMercuryMaps } from './mercury-map.js';

/* ============================================================
   水星 · 近景（太空视角）

   这是**土星近景（js/surface.js）那条渲染路径的复刻**，不是另起一套：
     · 1 单位 = 1 km，机位按真实尺度摆（土星近景 250000/60268 ≈ 4.15 R，这里 3.9 R）
     · 材质直接算表面，不走"小贴图拉大"那条路（见下面的决定变更）
     · 星空点云 + 太阳双层 Sprite
     · 画面走 surface 那套后期链（HDR → 泛光 → 太阳光束 → ACES → 调色/暗角/颗粒）
       —— 这里不自己复制一遍后期，直接借用 SurfaceScene 的 renderExternal()

   由于水星没有土星那两样东西，复刻时要**改掉**的部分：
     1) 没有环 → 环影、E 环、环投在本体的阴影全部删掉
     2) 没有大气（只有一层极稀薄的逸出层）→ 没有临边辉光、没有大气透视，
        晨昏线是**硬边**
     3) 表面是撞击坑地貌 → 见下面"决定变更"

   ── 决定变更：坑从"着色器里算"改成"离线合成贴图" ──────────────
   前几版在球面着色器里铺坑（3×3×3 细胞噪声一版，显式坑表一版），问题是：
     · 细胞噪声版：大小分布太均匀、坑缘太窄，出来是"墨线雕的塑料球"，边缘还全是噪点
     · 显式坑表版：一个像素最多算几百个坑，只能得到稀疏的大圆盘，
       坑缘靠屏幕空间导数凑 → 一圈刻线；而且每个坑都是正圆，盖章感很重
   所以改成 js/mercury-map.js 在 CPU 上合成 2048×1024 的反照率 + 法线贴图：
   几千个坑、真高度断面、跨接缝环绕、坑缘不规则。着色器只负责采样和光照。
   （和"不做 512×256 canvas 贴图"的旧结论不冲突 —— 旧结论反对的是分辨率不足、
     近看一块块色斑；2048×1024 对 390 像素的球是 2.6 倍过采样。）

   资料依据：NASA NSSDCA 水星事实表
     https://nssdc.gsfc.nasa.gov/planetary/factsheet/mercuryfact.html
     · 赤道半径 2440.5 km、极半径 2438.3 km（扁率 0.0009，肉眼不可辨，仍按椭球写）
     · Bond 反照率 0.068 / 几何反照率 0.142 —— 水星其实**很黑**，比月球还暗
     · 太阳辐照度 9082.7 W/m²（地球的 6.7 倍）
     · 太阳视直径约 1.37°（地球看是 0.53°）
     · 无卫星、无环
   ============================================================ */

const R_EQ = 2440.5; // 赤道半径 km
const R_POL = 2438.3; // 极半径 km（扁率 0.0009）
const FLAT = R_POL / R_EQ;

/* 机位：到星心 3.9 R。这个距离下星体张角约 29°，和土星近景同一档构图。 */
const CAM_DIST = 3.9 * R_EQ;
const CAM_LAT = 0.22; // 视线上抬约 13°
const CAM_AZ = 0.42;

/* 太阳相对视线中心的偏移（弧度）。往右上偏得比较开：
   相位角约 68°，晨昏线斜切过球面、夜面占三成——太空里的水星就该是这样，
   别做成"满月"。水星没有大气把光散回去，相位给平了整颗球会显得没有体积。 */
const SUN_OFF_AZ = 1.20;
const SUN_OFF_LAT = 0.10;

const FAR = 8000000;
const STAR_R = 5000000;

/* 卡洛里盆地：直径 1550 km，水星最标志性的构造。
   方向固定（和木星大红斑同一个做法），摆在朝向镜头这一侧，用作知识标注的锚点。 */
const CAL_DIR = new THREE.Vector3(0.30, 0.26, 0.918).normalize();

const C = {
  sun: '#fffaf2',
};

const FRAG = /* glsl */ `
  precision highp float;
  varying vec3 vWorld;
  varying vec3 vNormal;
  varying vec3 vTangent;
  varying vec3 vBitangent;
  varying vec2 vUv;

  uniform sampler2D uAlbedoTex;
  uniform sampler2D uNormalTex;
  uniform vec3 uSun;
  uniform vec3 uSunCol;
  uniform float uBump;     // 法线强度（1 = 贴图里的真实坡度）
  uniform float uGain;     // 阳光强度

  void main() {
    vec3 n = normalize(vNormal);
    vec3 T = normalize(vTangent);
    vec3 B = normalize(vBitangent);

    // 切空间法线：贴图里存的就是按 km 高度场算出来的真实坡度
    vec3 nm = texture2D(uNormalTex, vUv).xyz * 2.0 - 1.0;
    vec3 nB = normalize(n + (T * nm.x + B * nm.y) * uBump);

    // 反照率贴图存的是线性值，直接当 albedo 用
    vec3 albedo = texture2D(uAlbedoTex, vUv).rgb;

    vec3 V = normalize(cameraPosition - vWorld);
    vec3 L = normalize(uSun);

    /* 没有大气 → 晨昏线是硬边；夜面就是黑的（水星夜面没有散射光）。
       土星那边留的"夜面色阶"和"临边辉光"在这里都是错的，全部不给。 */
    float ndl = dot(nB, L);
    float day = smoothstep(-0.018, 0.030, ndl);
    float mu = clamp(dot(nB, V), 0.0, 1.0);

    vec3 col = albedo * (uSunCol * max(ndl, 0.0) * uGain + vec3(0.0016, 0.0019, 0.0034));
    col *= mix(0.64, 1.0, pow(mu, 0.50));  // 微弱的临边变暗（无大气，只留一点点）
    col = mix(col * 0.011, col, day);      // 夜面极暗：只剩一点点轮廓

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
    // 椭球：y 方向压扁，法线按逆变换修正（和土星近景同一套写法）
    vec3 p = vec3(position.x, position.y * uFlat, position.z);
    vec3 nn = normalize(vec3(normal.x, normal.y / uFlat, normal.z));
    vec4 wp = modelMatrix * vec4(p, 1.0);

    vec3 nW = normalize(mat3(modelMatrix) * nn);
    /* 经度方向 = 球面上 d(position)/du。
       three 的球面参数是 x = −cos(φ)sinθ、z = sin(φ)sinθ，
       所以 dP/du ∝ (z, 0, −x) —— 符号写反的话，法线贴图的 X 会整片翻转，
       所有坑都会从"凹"变成"鼓"。 */
    vec3 east = vec3(position.z, 0.0, -position.x);
    float el = length(east);
    vec3 tW = normalize(mat3(modelMatrix) * (el > 1e-4 ? east / el : vec3(1.0, 0.0, 0.0)));

    vWorld = wp.xyz;
    vNormal = nW;
    vTangent = normalize(tW - nW * dot(tW, nW));
    // 副切线 = N × T（指北）。切空间要右手系（T×B = N），写反了坑会翻成鼓包。
    vBitangent = cross(nW, vTangent);
    vUv = uv;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

/* ---------------- 贴图（模块级缓存，反复进出场景不重建） ---------------- */

let MAPS = null;
function getMaps() {
  if (!MAPS) {
    const t0 = performance.now();
    const built = buildMercuryMaps({ size: 2048, craterCount: 4200 });
    MAPS = built;
    console.info(
      `[mercury] 表面贴图合成完成：${built.stats.W}×${built.stats.H}，` +
        `${built.stats.craters} 个坑，坑场 ${built.stats.craterMs} ms，` +
        `合计 ${Math.round(performance.now() - t0)} ms`
    );
  }
  return MAPS;
}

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

/* ---------------- 场景 ---------------- */

/** 由"镜头方位 + 偏移"算出太阳方向（世界坐标，从星心指向太阳） */
function sunDirection(camAz = CAM_AZ, camLat = CAM_LAT, dAz = SUN_OFF_AZ, dLat = SUN_OFF_LAT) {
  const az = camAz + dAz;
  const lat = camLat + dLat;
  return new THREE.Vector3(
    Math.sin(az) * Math.cos(lat),
    Math.sin(lat),
    Math.cos(az) * Math.cos(lat)
  ).normalize();
}

export class MercuryScene {
  /**
   * @param {THREE.WebGLRenderer} renderer 和近景共用同一个 renderer / 画布
   * @param {HTMLCanvasElement} canvas
   * @param {object} film 提供 renderExternal() 的后期宿主（传 surface 实例）；
   *                      不传就直接渲染，方便单独调试
   * @param {object} opts 调试用覆盖：{ camDist, camAz, camLat, sunAz, sunLat, bump, gain }
   */
  constructor(renderer, canvas, film = null, opts = {}) {
    this.canvas = canvas;
    this.renderer = renderer;
    this.film = film;

    this.camDist = opts.camDist ?? CAM_DIST;
    this.camAz = opts.camAz ?? CAM_AZ;
    this.camLat = opts.camLat ?? CAM_LAT;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(58, 1, 20, FAR);
    this.camera.rotation.order = 'YXZ';

    this.SUN_DIR = sunDirection(this.camAz, this.camLat, opts.sunAz, opts.sunLat);
    this.t = 0;
    this.yaw = 0;
    this.pitch = 0;
    this.targetYaw = 0;
    this.targetPitch = 0;

    this.uSun = { value: this.SUN_DIR.clone() };
    this.uSunCol = { value: new THREE.Color(C.sun) };
    this.uTime = { value: 0 };

    this._buildStars();
    this._buildPlanet(opts);
    this._buildSun();
    this._placeCamera(0, 0);
    this._anchors();

    this.resize();
  }

  /* ---------------- 机位 ---------------- */

  _placeCamera(dYaw, dPitch) {
    const lat = this.camLat + dPitch;
    const az = this.camAz + dYaw;
    const y = Math.sin(lat) * this.camDist;
    const r = Math.cos(lat) * this.camDist;
    this.camera.position.set(Math.sin(az) * r, y, Math.cos(az) * r);
    this.camera.lookAt(0, 0, 0);
  }

  /* ---------------- 星空 ---------------- */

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

  /* ---------------- 水星本体 ---------------- */

  _buildPlanet(opts = {}) {
    this.maps = getMaps();

    const geo = new THREE.SphereGeometry(R_EQ, 192, 128);
    const mat = new THREE.ShaderMaterial({
      toneMapped: true,
      uniforms: {
        uAlbedoTex: { value: this.maps.albedo },
        uNormalTex: { value: this.maps.normal },
        uSun: this.uSun,
        uSunCol: this.uSunCol,
        uTime: this.uTime,
        uFlat: { value: FLAT },
        uBump: { value: opts.bump ?? 1.0 },
        uGain: { value: opts.gain ?? 2.2 },
      },
      vertexShader: VERT,
      fragmentShader: FRAG,
    });

    this.planet = new THREE.Mesh(geo, mat);
    this.planet.frustumCulled = false;
    this.scene.add(this.planet);
  }

  /* ---------------- 太阳 ---------------- */

  _buildSun() {
    const tex = makeGlowTexture();

    // 水星上的太阳视直径约 1.37°（地球看是 0.53°），核心 Sprite 按真实大小给
    const D_CORE = 2 * STAR_R * 0.9 * Math.tan(0.00685);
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
    this.sunGlow.position.copy(this.SUN_DIR).multiplyScalar(STAR_R * 0.9);
    this.sunGlow.scale.setScalar(D_CORE * 7.5);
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
    this.sunCore.position.copy(this.SUN_DIR).multiplyScalar(STAR_R * 0.9 - 5000);
    this.sunCore.scale.setScalar(D_CORE);
    this.sunCore.renderOrder = 7;
    this.scene.add(this.sunCore);
  }

  /* ---------------- 标注锚点（以后加知识标注用） ---------------- */

  _anchors() {
    const onPlanet = (dir) => dir.clone().normalize().multiplyScalar(R_EQ);
    this.anchorPoints = {
      caloris: onPlanet(CAL_DIR),
      plains: onPlanet(new THREE.Vector3(-0.55, -0.35, 0.76)),
      ice: onPlanet(new THREE.Vector3(0.1, 0.985, 0.1)), // 极区永久阴影坑里的水冰
    };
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
    this.t += dt;
    this.uTime.value = this.t;

    const k = 1 - Math.exp(-dt * 4);
    this.yaw += (this.targetYaw - this.yaw) * k;
    this.pitch += (this.targetPitch - this.pitch) * k;

    // 极慢的环绕 + 自转（水星自转 58.65 天，视觉上几乎静止，这里只给一点点"活着"的感觉）
    const driftYaw = Math.sin(this.t * 0.018) * 0.010;
    const driftPitch = Math.sin(this.t * 0.015 + 1.1) * 0.005;
    this._placeCamera(this.yaw + driftYaw, this.pitch + driftPitch);
    this.planet.rotation.y += dt * 0.008;

    this.stars.position.copy(this.camera.position);

    if (this.film) {
      // 共用近景那套后期链；太阳方向按水星自己的给（god rays 才不会跑偏）
      if (this.film.noPost) this.renderer.render(this.scene, this.camera);
      else this.film.renderExternal(this.scene, this.camera, this.SUN_DIR);
    } else {
      this.renderer.setRenderTarget(null);
      this.renderer.render(this.scene, this.camera);
    }
  }

  /* ---------- 命中判定 ---------- */

  /** 水星本体在屏幕上的位置与半径（CSS 像素） */
  projectPlanet() {
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    const p = new THREE.Vector3(0, 0, 0).project(this.camera);
    const dist = this.camera.position.length();
    const radiusPx = ((R_EQ / (dist * Math.tan((this.camera.fov * Math.PI) / 360))) * h) / 2;
    return { x: (p.x * 0.5 + 0.5) * w, y: (-p.y * 0.5 + 0.5) * h, radiusPx, visible: p.z < 1 };
  }

  hitTest(px, py) {
    const p = this.projectPlanet();
    const d = Math.hypot(px - p.x, py - p.y);
    return { hit: p.visible && d < p.radiusPx * 1.04, cx: p.x, cy: p.y, dist: d, reach: p.radiusPx };
  }

  /* ---------- 投影 ---------- */

  project(key) {
    const v = this.anchorPoints[key];
    if (!v) return { visible: false, x: 0, y: 0 };
    const view = v.clone().applyMatrix4(this.camera.matrixWorldInverse);
    if (view.z > -200) return { visible: false, x: 0, y: 0 };
    const p = v.clone().project(this.camera);
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    const x = (p.x * 0.5 + 0.5) * w;
    const y = (-p.y * 0.5 + 0.5) * h;
    return { visible: x > -40 && x < w + 40 && y > -40 && y < h + 40, x, y };
  }

  resize() {
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }
}
