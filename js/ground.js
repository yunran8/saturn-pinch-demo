import * as THREE from 'three';

/* ============================================================
   地表（第一人称）—— 通用版

   土卫六那层（js/titan.js）是给土卫六写死的。这里抽成"配置驱动"：
     · 地形类型：craters（撞击坑平原）/ dunes（沙丘）/ ice（冰面裂隙）/
       sulfur（硫磺平原 + 喷发柱）/ coast（海岸）/ basalt（玄武岩台地）
     · 天空：天顶色 → 地平线色、太阳高度与颜色、远处的山脊剪影
     · 天空里的天体：母行星或月球（木星挂在木卫二的天空、土星挂在土卫六的天空）
     · 雾：把地面接到地平线上，避免露出平面的边

   单位是米，机位高度 1.7 m（人眼高度），所以远景靠雾和剪影撑住。
   ============================================================ */

const NOISE_GLSL = /* glsl */ `
  float h21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }
  float vnoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), u.x),
               mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), u.x), u.y);
  }
  float fbm2(vec2 p) {
    float s = 0.0, a = 0.5;
    mat2 rot = mat2(0.80, 0.60, -0.60, 0.80);
    for (int i = 0; i < 5; i++) { s += a * vnoise(p); p = rot * p * 2.03; a *= 0.5; }
    return s;
  }
  float ridged(vec2 p) {
    float s = 0.0, a = 0.5;
    for (int i = 0; i < 4; i++) { s += a * (1.0 - abs(vnoise(p) * 2.0 - 1.0)); p *= 2.07; a *= 0.5; }
    return s;
  }
`;

const SKY_VERT = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const SKY_FRAG = /* glsl */ `
  precision highp float;
  varying vec3 vDir;
  uniform vec3 uZenith, uHorizon, uSunCol, uSunDir, uRidgeCol;
  uniform float uSunGlow, uRidge, uRidgeH, uStars, uHazeBand;

  ${NOISE_GLSL}

  void main() {
    vec3 d = normalize(vDir);
    float up = clamp(d.y, -1.0, 1.0);
    vec3 col = mix(uHorizon, uZenith, pow(clamp(up, 0.0, 1.0), 0.62));

    // 太阳：一个很小很硬的盘 + 柔光（地表看到的就是这样）
    vec3 L = normalize(uSunDir);
    float cosA = max(dot(d, L), 0.0);
    col += uSunCol * pow(cosA, 3000.0) * 30.0;
    col += uSunCol * pow(cosA, 60.0) * 0.30 * uSunGlow;
    col += uSunCol * pow(cosA, 6.0) * 0.06 * uSunGlow;

    // 远处的山脊剪影：一条随方位起伏的暗边（奥林匹斯山 / 环形山壁 / 火山锥）
    if (uRidge > 0.001 && up < 0.12) {
      float az = atan(d.z, d.x);
      float h = uRidgeH * (0.55 + 0.45 * fbm2(vec2(az * 2.6, 7.7)));
      h *= uRidge;
      if (d.y < h) {
        float k = smoothstep(h - 0.004, h + 0.012, d.y);
        col = mix(uRidgeCol, col, k);
      }
    }

    // 高空星（火星/月球这种大气极薄的地方白天也能看到几颗亮星）
    if (uStars > 0.001 && up > 0.02) {
      vec3 q = floor(d * 240.0);
      float r = h21(q.xy + q.z);
      col += vec3(0.9, 0.94, 1.0) * step(0.996, r) * uStars;
    }

    // 地平线附近的一层霾
    col += uHorizon * exp(-pow(up * 14.0, 2.0)) * uHazeBand;

    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const GROUND_VERT = /* glsl */ `
  varying vec3 vWorld;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorld = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const GROUND_FRAG = /* glsl */ `
  precision highp float;
  varying vec3 vWorld;
  uniform vec3 uSunDir, uSunCol, uFogCol;
  uniform vec3 uCa, uCb, uCc;
  uniform float uType;   // 0 craters 1 dunes 2 ice 3 sulfur 4 coast 5 basalt
  uniform float uRough;  // 起伏强度
  uniform float uTime;
  uniform float uFogDensity;

  ${NOISE_GLSL}

  float terrain(vec2 p, out float rockMask, out float waterMask) {
    rockMask = 0.0;
    waterMask = 0.0;
    vec2 q = p * 0.012;

    if (uType < 0.5) {
      /* 撞击坑平原：大缓坡 + 三个尺度的"环形坑"
         坑 = 圆心附近的碗 + 坑缘的一圈隆起。用 ridged 噪声取阈值来近似，
         比纯噪声更像坑，又不用在着色器里枚举几千个坑。 */
      float big = fbm2(q * 0.35) - 0.5;
      float grain = fbm2(q * 22.0 + 5.0) - 0.5;   // 约 4 米的颗粒感
      float c1 = ridged(q * 3.0 + 3.1);    // 约 170 米的坑
      float c2 = ridged(q * 9.0 + 9.7);    // 约 58 米
      float c3 = ridged(q * 26.0 + 21.3);  // 约 20 米
      float rings = smoothstep(0.62, 0.78, c1) * 0.55
                  + smoothstep(0.66, 0.8, c2) * 0.30
                  + smoothstep(0.7, 0.84, c3) * 0.12;
      rockMask = rings;
      return big * 0.9 + rings * 0.6 - (1.0 - rings) * 0.18 + grain * 0.12;
    } else if (uType < 1.5) {
      // 沙丘：一条条平行的长脊 + 风纹
      float warp = fbm2(q * 0.5 + 2.0) - 0.5;
      float dune = sin((q.x + warp * 1.6) * 26.0);
      float ripple = sin(q.x * 150.0 + fbm2(q * 6.0) * 4.0) * 0.05;
      rockMask = smoothstep(0.62, 0.8, fbm2(q * 3.0 + 9.0));
      return dune * 0.55 + fbm2(q * 1.4) * 0.5 + ripple + (fbm2(q * 34.0) - 0.5) * 0.08;
    } else if (uType < 2.5) {
      // 冰面：大块平板 + 深色裂隙（木卫二/海卫一）
      float plate = fbm2(q * 0.9 + 5.0);
      float cracks = 1.0 - smoothstep(0.0, 0.06, abs(fbm2(q * 2.4 + 13.0) - 0.5));
      rockMask = cracks;
      return plate * 0.35 - cracks * 0.25 + (fbm2(q * 30.0) - 0.5) * 0.06;
    } else if (uType < 3.5) {
      // 硫磺平原：大片斑块 + 暗色火山口
      float splat = fbm2(q * 1.6);
      float vents = smoothstep(0.72, 0.86, fbm2(q * 2.8 + 21.0));
      rockMask = vents;
      return splat * 0.7 + vents * 0.4 + fbm2(q * 12.0) * 0.06 + (fbm2(q * 40.0) - 0.5) * 0.07;
    } else if (uType < 4.5) {
      // 海岸：低频噪声当陆海分界，海面压平
      float land = fbm2(q * 1.6 + 4.0) * 0.65 + fbm2(q * 5.0 + 9.0) * 0.35;
      float shore = smoothstep(0.6, 0.645, land);
      waterMask = 1.0 - shore;
      rockMask = smoothstep(0.7, 0.9, fbm2(q * 3.1 + 7.0)) * shore;
      return mix(-0.25, land * 1.2, shore);
    }
    // 玄武岩台地：板块 + 裂缝（金星地面）
    float slab = fbm2(q * 0.8 + 31.0);
    float crack = 1.0 - smoothstep(0.0, 0.05, abs(fbm2(q * 2.0 + 3.0) - 0.5));
    rockMask = crack;
    return slab * 0.6 - crack * 0.3 + (fbm2(q * 28.0) - 0.5) * 0.06;
  }

  void main() {
    vec2 p = vWorld.xz;
    float rockMask, waterMask;
    float h = terrain(p, rockMask, waterMask);

    float e = 160.0;
    float r2, w2;
    float hx = terrain(p + vec2(e, 0.0), r2, w2) - h;
    float hz = terrain(p + vec2(0.0, e), r2, w2) - h;
    // 距离越远，法线越平（否则地平线一带会出现一圈"亮条纹"的摩尔纹）
    float distN = length(vWorld - cameraPosition);
    float relief = uRough / (1.0 + distN * 0.0012);
    vec3 n = normalize(vec3(-hx * relief, 1.0, -hz * relief));

    // 基色
    vec3 col = mix(uCa, uCb, smoothstep(-0.3, 0.6, h));
    col = mix(col, uCc, rockMask * 0.8);
    vec3 V = normalize(cameraPosition - vWorld);
    vec3 L = normalize(uSunDir);

    float spec = 0.0;
    if (waterMask > 0.5) {
      // 海面：深蓝 → 近岸浅一点，加一层细波和高光
      float wob = fbm2(p * 0.9 + vWorld.xz * 0.002 + uTime * 0.05);
      vec3 wn = normalize(vec3((wob - 0.5) * 0.35, 1.0, (wob - 0.5) * 0.35));
      n = wn;
      col = mix(uCa * 0.30, uCa * 0.55, smoothstep(0.0, 0.5, wob));
      vec3 H = normalize(L + V);
      spec = pow(max(dot(wn, H), 0.0), 120.0) * 0.9 + pow(max(dot(wn, H), 0.0), 12.0) * 0.08;
    }

    float ndl = max(dot(n, L), 0.0);
    float sky = 0.06 + 0.10 * max(n.y, 0.0);
    col = col * (uSunCol * ndl * 1.35 + uFogCol * sky);
    col += uSunCol * spec;

    // 距离雾：地平线处完全化进霾色
    float dist = length(vWorld - cameraPosition);
    float fog = 1.0 - exp(-pow(dist * uFogDensity, 1.35));
    col = mix(col, uFogCol, fog);

    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

/* 天空里的天体（母行星 / 大卫星）：一个球，按配置给云带或纯色 */
const BODY_VERT = /* glsl */ `
  varying vec3 vWorld;
  varying vec3 vLocal;
  varying vec3 vNormalW;
  varying vec2 vUv2;
  void main() {
    vUv2 = uv;
    vLocal = normalize(position);
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorld = wp.xyz;
    vNormalW = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const BODY_FRAG = /* glsl */ `
  precision highp float;
  varying vec3 vWorld;
  varying vec3 vLocal;
  varying vec3 vNormalW;
  varying vec2 vUv2;
  uniform vec3 uSunDir, uSunCol, uColorA, uColorB;
  uniform float uBands;   // 0 = 纯色，>0 = 云带频率
  uniform float uGain;
  uniform sampler2D uMap;
  uniform float uHasMap;

  ${NOISE_GLSL}

  void main() {
    vec3 n = normalize(vNormalW);
    vec3 nL = normalize(vLocal);
    vec3 V = normalize(cameraPosition - vWorld);
    vec3 L = normalize(uSunDir);

    vec3 alb = uColorA;
    if (uHasMap > 0.5) {
      // 有实测贴图（地球）就直接采样，别用纯色
      vec3 t = texture2D(uMap, vUv2).rgb;
      alb = pow(t, vec3(2.2));
    } else if (uBands > 0.001) {
      float lat = asin(clamp(nL.y, -1.0, 1.0));
      float w = fbm2(vec2(lat * uBands, 1.0)) - 0.5;
      float band = sin(lat * uBands + w * 2.0) * 0.5 + 0.5;
      alb = mix(uColorA, uColorB, band);
    }

    float ndl = dot(normalize(nL), L);
    float day = smoothstep(-0.15, 0.25, ndl);
    vec3 col = alb * (uSunCol * max(ndl, 0.0) * uGain + vec3(0.02, 0.025, 0.035));
    col = mix(col * 0.05, col, day);
    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export class GroundScene {
  /**
   * @param {THREE.WebGLRenderer} renderer
   * @param {HTMLCanvasElement} canvas
   * @param {object} cfg js/layers.js 里的 GROUND_CFG 条目
   */
  constructor(renderer, canvas, cfg) {
    this.renderer = renderer;
    this.canvas = canvas;
    this.cfg = cfg;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(cfg.fov ?? 66, 1, 0.1, 400000);
    this.camera.rotation.order = 'YXZ';

    this.t = 0;
    this.yaw = 0;
    this.pitch = 0;
    this.targetYaw = 0;
    this.targetPitch = 0;

    this.sunDir = new THREE.Vector3(
      Math.sin(cfg.sunAz) * Math.cos(cfg.sunEl),
      Math.sin(cfg.sunEl),
      Math.cos(cfg.sunAz) * Math.cos(cfg.sunEl)
    ).normalize();

    this._buildSky();
    this._buildGround();
    for (const b of cfg.skyBodies ?? []) this._buildSkyBody(b);

    this.camera.position.set(0, cfg.eye ?? 1.7, 0);
    this._updateCamera();
    this.resize();
  }

  _buildSky() {
    const cfg = this.cfg;
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      depthTest: false,
      uniforms: {
        uZenith: { value: new THREE.Color(cfg.skyZenith) },
        uHorizon: { value: new THREE.Color(cfg.skyHorizon) },
        uSunCol: { value: new THREE.Color(cfg.sunColor) },
        uSunDir: { value: this.sunDir },
        uSunGlow: { value: cfg.sunGlow ?? 1 },
        uRidge: { value: cfg.ridge ? 1 : 0 },
        uRidgeH: { value: cfg.ridgeHeight ?? 0.05 },
        uRidgeCol: { value: new THREE.Color(cfg.ridgeColor ?? '#2a1a12') },
        uStars: { value: cfg.stars ?? 0 },
        uHazeBand: { value: cfg.hazeBand ?? 0.25 },
      },
      vertexShader: SKY_VERT,
      fragmentShader: SKY_FRAG,
    });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(300000, 40, 28), mat);
    this.sky.renderOrder = -10;
    this.sky.frustumCulled = false;
    this.scene.add(this.sky);
  }

  _buildGround() {
    const cfg = this.cfg;
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uSunDir: { value: this.sunDir },
        uSunCol: { value: new THREE.Color(cfg.sunColor) },
        uFogCol: { value: new THREE.Color(cfg.haze) },
        uCa: { value: new THREE.Color(cfg.palette[0]) },
        uCb: { value: new THREE.Color(cfg.palette[1]) },
        uCc: { value: new THREE.Color(cfg.palette[2]) },
        uType: { value: cfg.typeIndex ?? 0 },
        uRough: { value: cfg.rough ?? 3.0 },
        uTime: { value: 0 },
        uFogDensity: { value: cfg.fogDensity ?? 0.00055 },
      },
      vertexShader: GROUND_VERT,
      fragmentShader: GROUND_FRAG,
    });
    const geo = new THREE.PlaneGeometry(200000, 200000, 1, 1);
    geo.rotateX(-Math.PI / 2);
    this.ground = new THREE.Mesh(geo, mat);
    this.ground.frustumCulled = false;
    this.scene.add(this.ground);
  }

  _buildSkyBody(b) {
    const dist = b.dist ?? 220000;
    const r = dist * Math.tan(((b.angularDeg ?? 2) * Math.PI) / 360);
    const geo = new THREE.SphereGeometry(r, 48, 32);
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uSunDir: { value: this.sunDir },
        uSunCol: { value: new THREE.Color(this.cfg.sunColor) },
        uColorA: { value: new THREE.Color(b.colorA ?? '#c9c0b0') },
        uColorB: { value: new THREE.Color(b.colorB ?? '#8a7f72') },
        uBands: { value: b.bands ?? 0 },
        uGain: { value: b.gain ?? 1.4 },
        uMap: { value: null },
        uHasMap: { value: 0 },
      },
      vertexShader: BODY_VERT,
      fragmentShader: BODY_FRAG,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;

    // 地球这种有现成贴图的，直接贴上去（不然天空里就是一颗蓝蛋）
    if (b.tex) {
      const url = new URL(`../vendor/planets/${b.tex}`, import.meta.url).href;
      new THREE.TextureLoader().load(url, (t) => {
        t.colorSpace = THREE.SRGBColorSpace;
        t.wrapS = THREE.RepeatWrapping;
        mat.uniforms.uMap.value = t;
        mat.uniforms.uHasMap.value = 1;
      });
    }
    const az = b.az ?? 0;
    const el = b.el ?? 0.4;
    mesh.position.set(
      Math.sin(az) * Math.cos(el) * dist,
      Math.sin(el) * dist,
      Math.cos(az) * Math.cos(el) * dist
    );
    this.scene.add(mesh);

    /* 环（土星的卫星抬头就能看见）：几道同心环带。
       关键是要开 depthTest —— 否则整个环面会画在行星前面，看起来像贴了张灰纸。
       行星是不透明的、先渲染，所以被挡住的半圈会被正常遮掉。 */
    if (b.rings) {
      const bands = [
        { i: 1.34, o: 1.62, a: 0.55 },
        { i: 1.66, o: 1.98, a: 0.4 },
        { i: 2.02, o: 2.34, a: 0.22 },
      ];
      for (const band of bands) {
        const rg = new THREE.RingGeometry(r * band.i, r * band.o, 160, 1);
        const rm = new THREE.MeshBasicMaterial({
          color: new THREE.Color(b.rings),
          transparent: true,
          opacity: band.a,
          side: THREE.DoubleSide,
          depthWrite: false,
          depthTest: true,
          blending: THREE.AdditiveBlending,
          fog: false,
        });
        const ring = new THREE.Mesh(rg, rm);
        ring.position.copy(mesh.position);
        // 环面相对视线倾斜，看到它"套"在行星腰上
        ring.rotation.set(-1.35, b.az ?? 0, 0.3);
        ring.renderOrder = 2;
        ring.frustumCulled = false;
        this.scene.add(ring);
      }
    }
  }

  _buildRocks() {
    const cfg = this.cfg;
    const n = cfg.rocks.count ?? 26;
    const geo = new THREE.DodecahedronGeometry(1, 0);
    const mat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(cfg.palette[1]),
      roughness: 1,
      metalness: 0,
    });
    this.rocks = new THREE.Group();
    for (let i = 0; i < n; i++) {
      const m = new THREE.Mesh(geo, mat);
      const a = (i / n) * Math.PI * 2 + Math.random() * 0.3;
      const d = 6 + Math.random() * 45;
      const s = 0.18 + Math.random() * 0.55;
      m.position.set(Math.cos(a) * d, s * 0.35, Math.sin(a) * d);
      m.scale.set(s, s * (0.6 + Math.random() * 0.5), s);
      m.rotation.set(Math.random(), Math.random() * 3, Math.random());
      this.rocks.add(m);
    }
    const sun = new THREE.DirectionalLight(0xffffff, 2.2);
    sun.position.copy(this.sunDir).multiplyScalar(100);
    this.scene.add(sun, new THREE.AmbientLight(0x404860, 1.4));
    this.scene.add(this.rocks);
  }

  /* ---------- 交互 ---------- */

  activate() {
    this.targetYaw = 0;
    this.targetPitch = 0;
  }

  look(nx, ny) {
    this.targetYaw = (0.5 - nx) * 0.5;
    this.targetPitch = (0.5 - ny) * 0.12;
  }

  holdLook() {
    this.targetYaw = this.yaw;
    this.targetPitch = this.pitch;
  }

  _updateCamera() {
    this.camera.rotation.set(this.pitch - 0.02, Math.PI + this.yaw, 0);
    this.camera.position.y = this.cfg.eye ?? 1.7;
  }

  update(dt) {
    if (!this.canvas.clientWidth || !this.canvas.clientHeight) return;
    this.t += dt;
    const k = 1 - Math.exp(-dt * 3);
    this.yaw += (this.targetYaw - this.yaw) * k;
    this.pitch += (this.targetPitch - this.pitch) * k;
    this._updateCamera();
    this.sky.position.copy(this.camera.position);
    this.ground.material.uniforms.uTime.value = this.t;
    this.renderer.setRenderTarget(null);
    this.renderer.render(this.scene, this.camera);
  }

  /** 这一层没有挂在天上的标注点（main.js 的投影会先问一下） */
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
