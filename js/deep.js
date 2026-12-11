import * as THREE from 'three';

/* ============================================================
   气态 / 冰巨行星的「深处剖面」（第一人称）

   ⚠️ 没有任何实拍依据：没有任何探测器进过巨行星内部。
   画面按内部结构模型做示意，界面上常驻"推测剖面 · 无人到达"。

   结构模型（NASA/JPL）：
     木星：分子氢 → 约 0.8 R 处转金属氢，温度上万 K
     土星：同上，金属氢层更厚、核心更小
     天王星 / 海王星：氢氦外壳下的高温高压冰幔，理论上会下钻石雨

   ── 为什么不能只铺几张平面（"PPT 感"） ────────────────
   1) 多层视差：二十来层不同高度、不同倾角、不同种子的云层，
      视线移动时层与层之间会错开，才有空间纵深；
   2) 每层用 6 八度噪声，近处有细结构、远处有团块，不是一片色块；
   3) 层与层之间叠出密度，靠透明度累积而不是一张不透明贴图；
   4) 走 surface 的后期链（HDR → 泛光 → ACES）：下方的热辉光会晕开，
      不然就是一块平的橙色；
   5) 相机有极慢的漂移 + 上升粒子，画面不会像静态图。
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
    for (int i = 0; i < 6; i++) { s += a * vnoise(p); p = rot * p * 2.03; a *= 0.5; }
    return s;
  }
`;

/* ---------- 天穹 ---------- */

const DOME_VERT = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const DOME_FRAG = /* glsl */ `
  precision highp float;
  varying vec3 vDir;
  uniform vec3 uTop, uBottom, uCoreCol;
  uniform float uCore, uCoreSize, uTime;

  ${NOISE_GLSL}

  void main() {
    vec3 d = normalize(vDir);
    float down = clamp(-d.y, 0.0, 1.0);
    vec3 col = mix(uTop, uBottom, pow(down, 0.95));

    /* 内部热辉光：集中在正下方，用两级噪声揉出"翻涌"的结构，
       而不是一块平渐变。 */
    float core = pow(max(-d.y, 0.0), uCoreSize);
    vec2 q = vec2(d.x, d.z) * 4.0;
    float n = fbm2(q + uTime * 0.012) * 0.6 + fbm2(q * 2.7 - uTime * 0.02) * 0.4;
    float wob = 0.45 + 0.85 * n;
    col += uCoreCol * core * uCore * wob;

    // 上方极淡的散射，避免天顶死黑一片
    col += uTop * 0.6 * clamp(d.y, 0.0, 1.0) * 0.25;

    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

/* ---------- 云层（多层） ---------- */

const LAYER_VERT = /* glsl */ `
  varying vec3 vWorld;
  varying vec2 vUv2;
  void main() {
    vUv2 = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorld = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const LAYER_FRAG = /* glsl */ `
  precision highp float;
  varying vec3 vWorld;
  varying vec2 vUv2;
  uniform vec3 uColA, uColB, uFog;
  uniform float uTime, uOpacity, uStreak, uSeed, uScale;

  ${NOISE_GLSL}

  void main() {
    vec3 toCam = cameraPosition - vWorld;
    float dist = length(toCam);

    /* 三层噪声明暗：
       1) 大团块（几十公里尺度）
       2) 拉长的条带（高压大气的层状流动）
       3) 细结构（一公里级）
       合起来才有"云里有东西"的层次。 */
    vec2 p = vWorld.xz * uScale;
    vec2 flow = vec2(uTime * 0.006, uTime * 0.002);
    float big = fbm2(p * 0.18 + uSeed + flow);
    float band = fbm2(vec2(p.x * 0.5, p.y * 3.4) + big * 1.8 + flow * 2.0);
    float fine = fbm2(p * 2.2 + uSeed * 3.0 - flow * 3.0);
    float m = mix(big, band, uStreak) * 0.72 + fine * 0.28;

    vec3 col = mix(uColA, uColB, smoothstep(0.25, 0.72, m));
    col *= 0.85 + 0.70 * fine;

    /* 越远越化进暗色：避免看到平面边界。
       注意用"相对相机"的衰减，不用 uv 边缘 —— uv 边缘会露出直边。 */
    float fade = 1.0 - smoothstep(1400.0, 11000.0, dist);
    float near = smoothstep(120.0, 700.0, dist);   // 贴脸的那块淡掉，防止糊屏
    float a = uOpacity * fade * near;
    if (a < 0.004) discard;

    gl_FragColor = vec4(mix(col, uFog, 0.45), a);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

/* ---------- 粒子 ---------- */

function makeParticleTexture(kind) {
  const S = 64;
  const cv = document.createElement('canvas');
  cv.width = S;
  cv.height = S;
  const ctx = cv.getContext('2d');
  const g = ctx.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  if (kind === 'diamond') {
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.16, 'rgba(225,242,255,0.92)');
    g.addColorStop(0.45, 'rgba(150,195,255,0.14)');
    g.addColorStop(1, 'rgba(110,160,255,0)');
  } else {
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.22, 'rgba(255,210,150,0.75)');
    g.addColorStop(0.55, 'rgba(255,150,80,0.13)');
    g.addColorStop(1, 'rgba(255,120,60,0)');
  }
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/* ---------- 场景 ---------- */

export class DeepInterior {
  /**
   * @param {THREE.WebGLRenderer} renderer
   * @param {HTMLCanvasElement} canvas
   * @param {object} cfg js/layers.js 的 DEEP_CFG 条目
   * @param {object} [film] 提供 renderExternal() 的后期宿主（走同一条泛光链）
   */
  constructor(renderer, canvas, cfg, film = null) {
    this.renderer = renderer;
    this.canvas = canvas;
    this.cfg = cfg;
    this.film = film;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(72, 1, 1, 200000);
    this.camera.rotation.order = 'YXZ';

    this.t = 0;
    this.yaw = 0;
    this.pitch = 0;
    this.targetYaw = 0;
    this.targetPitch = 0;

    this._buildDome();
    this._buildVolumes();
    this._buildCoreGlow();
    this._buildParticles();

    this.camera.position.set(0, 0, 0);
    this._updateCamera();

    /* 知识标注锚点：相机朝 +Z，往前方摆。文案在 planets.js 的 deep.marks 里。 */
    this.anchorPoints = {
      top: new THREE.Vector3(0, 620, 1400),
      mid: new THREE.Vector3(-520, 120, 1200),
      low: new THREE.Vector3(480, -380, 1500),
      core: new THREE.Vector3(0, -160, 2200),
    };

    this.resize();
  }

  _buildDome() {
    const cfg = this.cfg;
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      depthTest: false,
      uniforms: {
        uTop: { value: new THREE.Color(cfg.skyTop) },
        uBottom: { value: new THREE.Color(cfg.skyBottom) },
        uCoreCol: { value: new THREE.Color(cfg.coreColor) },
        uCore: { value: cfg.coreStrength ?? 1.2 },
        uCoreSize: { value: cfg.coreSize ?? 4.0 },
        uTime: { value: 0 },
      },
      vertexShader: DOME_VERT,
      fragmentShader: DOME_FRAG,
    });
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(70000, 40, 28), mat);
    this.dome.renderOrder = -20;
    this.dome.frustumCulled = false;
    this.scene.add(this.dome);
  }

  /**
   * 二十来层云：高度、尺寸、倾角、种子都不同。
   * 视线一动，层与层错开 → 才有纵深，不是一张背景板。
   */
  _buildVolumes() {
    const cfg = this.cfg;
    this.layers = [];
    const N = 24;
    const rnd = (i, k) => {
      const h = Math.sin(i * 127.1 + k * 311.7 + 7.3) * 43758.5453;
      return h - Math.floor(h);
    };

    for (let i = 0; i < N; i++) {
      // 高度从 +5200 铺到 -6500，越往下越密（深处更致密）
      const u = i / (N - 1);
      const y = 5200 - u * 11700 - rnd(i, 1) * 700;
      const size = 9000 + rnd(i, 2) * 20000;
      const opacity = (0.30 + rnd(i, 3) * 0.34) * (0.55 + 0.85 * u);
      const seed = rnd(i, 4) * 40;
      const streak = 0.25 + rnd(i, 5) * 0.6;
      const scale = 0.00022 + rnd(i, 6) * 0.00055;
      const tilt = (rnd(i, 7) - 0.5) * 0.22;
      const rot = rnd(i, 8) * Math.PI;

      const geo = new THREE.PlaneGeometry(size, size, 1, 1);
      geo.rotateX(Math.PI / 2);
      const mat = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        depthTest: true,
        side: THREE.DoubleSide,
        blending: THREE.NormalBlending,
        uniforms: {
          uColA: { value: new THREE.Color(cfg.bands[0]) },
          uColB: { value: new THREE.Color(cfg.bands[1]) },
          uFog: { value: new THREE.Color(cfg.fog) },
          uTime: { value: 0 },
          uOpacity: { value: opacity },
          uStreak: { value: streak },
          uSeed: { value: seed },
          uScale: { value: scale },
        },
        vertexShader: LAYER_VERT,
        fragmentShader: LAYER_FRAG,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set((rnd(i, 9) - 0.5) * 2600, y, (rnd(i, 10) - 0.5) * 2600);
      mesh.rotation.set(tilt, rot, tilt * 0.6);
      mesh.frustumCulled = false;
      mesh.renderOrder = -10 + i;
      this.scene.add(mesh);
      this.layers.push(mesh);
    }
  }

  /** 下方深处的热辉光：一个很大的加色 Sprite，靠泛光晕开 */
  _buildCoreGlow() {
    const cfg = this.cfg;
    const S = 256;
    const cv = document.createElement('canvas');
    cv.width = S;
    cv.height = S;
    const ctx = cv.getContext('2d');
    const g = ctx.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
    g.addColorStop(0, 'rgba(255,255,255,0.95)');
    g.addColorStop(0.22, 'rgba(255,235,210,0.42)');
    g.addColorStop(0.55, 'rgba(255,200,150,0.10)');
    g.addColorStop(1, 'rgba(255,180,120,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, S, S);
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;

    this.coreGlow = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: tex,
        color: new THREE.Color(cfg.coreColor),
        transparent: true,
        depthWrite: false,
        depthTest: false,
        blending: THREE.AdditiveBlending,
        opacity: 1.0,
        fog: false,
      })
    );
    this.coreGlow.position.set(0, -11000, 0);
    this.coreGlow.scale.setScalar(60000);
    this.coreGlow.renderOrder = 30;
    this.scene.add(this.coreGlow);
  }

  _buildParticles() {
    const cfg = this.cfg;
    const n = cfg.particleCount ?? 1400;
    const tex = makeParticleTexture(cfg.particles ?? 'ember');
    const pos = new Float32Array(n * 3);
    const spd = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 12000;
      pos[i * 3 + 1] = (Math.random() - 0.5) * 7000;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 12000;
      spd[i] = 0.35 + Math.random() * 1.1;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aSpeed', new THREE.BufferAttribute(spd, 1));

    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uMap: { value: tex },
        uColor: { value: new THREE.Color(cfg.particleColor ?? '#ffb070') },
        uSize: { value: cfg.particleSize ?? 26 },
      },
      vertexShader: /* glsl */ `
        attribute float aSpeed;
        varying float vA;
        uniform float uSize;
        void main() {
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = uSize * aSpeed * (320.0 / max(-mv.z, 1.0));
          // 太近会糊屏、太远看不清
          vA = smoothstep(260.0, 1100.0, -mv.z) * (1.0 - smoothstep(5000.0, 9500.0, -mv.z));
        }
      `,
      fragmentShader: /* glsl */ `
        precision highp float;
        varying float vA;
        uniform sampler2D uMap;
        uniform vec3 uColor;
        void main() {
          vec4 t = texture2D(uMap, gl_PointCoord);
          gl_FragColor = vec4(uColor * t.rgb, t.a * vA * 0.9);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    });
    this.particles = new THREE.Points(geo, mat);
    this.particles.frustumCulled = false;
    this.particles.renderOrder = 20;
    this.scene.add(this.particles);
  }

  /* ---------- 交互 ---------- */

  activate() {
    this.targetYaw = 0;
    this.targetPitch = 0;
  }

  look(nx, ny) {
    this.targetYaw = (0.5 - nx) * 0.62;
    this.targetPitch = (0.5 - ny) * 0.18;
  }

  holdLook() {
    this.targetYaw = this.yaw;
    this.targetPitch = this.pitch;
  }

  _updateCamera() {
    // 极慢的漂移：静态画面在深处这一层会显得很假
    const t = this.t;
    const driftYaw = Math.sin(t * 0.031) * 0.012 + Math.sin(t * 0.011 + 1.7) * 0.020;
    const driftPitch = Math.sin(t * 0.026 + 0.6) * 0.008;
    const bob = Math.sin(t * 0.21) * 12 + Math.sin(t * 0.07) * 30;
    this.camera.rotation.set(this.pitch + 0.14 + driftPitch, Math.PI + this.yaw + driftYaw, 0);
    this.camera.position.y = bob;
  }

  update(dt) {
    if (!this.canvas.clientWidth || !this.canvas.clientHeight) return;
    this.t += dt;
    const k = 1 - Math.exp(-dt * 2.2);
    this.yaw += (this.targetYaw - this.yaw) * k;
    this.pitch += (this.targetPitch - this.pitch) * k;
    this._updateCamera();

    this.dome.position.copy(this.camera.position);
    this.dome.material.uniforms.uTime.value = this.t;
    for (const l of this.layers) l.material.uniforms.uTime.value = this.t;
    this.coreGlow.material.opacity = 0.5 + 0.1 * Math.sin(this.t * 0.17);

    if (this.particles) {
      const pos = this.particles.geometry.attributes.position;
      const spd = this.particles.geometry.attributes.aSpeed;
      const dir = this.cfg.particles === 'diamond' ? -1 : 1;
      for (let i = 0; i < pos.count; i++) {
        let y = pos.getY(i) + dt * 80 * spd.getX(i) * dir;
        if (y > 3600) y -= 7200;
        if (y < -3600) y += 7200;
        pos.setY(i, y);
      }
      pos.needsUpdate = true;
    }

    if (this.film) {
      if (this.film.noPost) this.renderer.render(this.scene, this.camera);
      else this.film.renderExternal(this.scene, this.camera, new THREE.Vector3(0, -1, 0));
    } else {
      this.renderer.setRenderTarget(null);
      this.renderer.render(this.scene, this.camera);
    }
  }

  /** 深处剖面的知识标注（文案在 planets.js 的 deep.marks 里） */
  project(key) {
    this.camera.updateMatrixWorld();
    const v = this.anchorPoints?.[key];
    if (!v) return { visible: false, x: 0, y: 0 };
    const view = v.clone().applyMatrix4(this.camera.matrixWorldInverse);
    if (view.z > -50) return { visible: false, x: 0, y: 0 };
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
