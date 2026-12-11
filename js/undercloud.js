import * as THREE from 'three';

/* ============================================================
   云下（第一人称）—— 通用版

   土星那层（js/below.js）有观测平台、闪电、云底。这里抽出"没有平台"的通用版：
   你悬在云层底部，头顶是被上方阳光从背面照亮的云底，脚下是无底的暗。
     · 云底：大平面 + 沿一个方向拉长的絮状纹理（气态星的云底是一层层铺开的）
     · 透光：靠近太阳方位的地方更亮（阳光从上面漏下来）
     · 深渊：往下渐暗的穹顶
     · 颗粒：慢慢飘的云粒
     · 可选闪电（金星没有、木星有、海王星偶尔有）
   ============================================================ */

const VERT = /* glsl */ `
  varying vec3 vWorld;
  varying vec2 vUv;
  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorld = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const CEILING_FRAG = /* glsl */ `
  precision highp float;
  varying vec3 vWorld;
  uniform vec3 uBase, uGlow, uHaze, uSunCol;
  uniform vec2 uSunAz;   // (sin, cos) 太阳的水平方向
  uniform float uTime;
  uniform float uDetail;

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

  void main() {
    vec2 p = vWorld.xz;
    // 云底纹理：沿 x 拉长的絮（气态星的云底在东西方向上是成层的）
    vec2 q = p * 0.004;
    // 域扭曲：让絮状边缘不规则，不然会看出"横向条纹 + 逐像素格子"（马赛克感）
    vec2 warp = vec2(fbm2(q * vec2(0.6, 1.8)), fbm2(q * vec2(0.6, 1.8) + 4.7)) - 0.5;
    vec2 qw = q + warp * 0.55;
    float streak = fbm2(qw * vec2(0.35, 2.2) + vec2(uTime * 0.006, 0.0));
    float fine = fbm2(qw * vec2(1.4, 6.0) + 7.3);
    float fine2 = fbm2(qw * vec2(4.2, 11.0) + 15.1);
    float m = streak * 0.58 + fine * 0.30 + fine2 * 0.12;

    vec3 col = mix(uBase, uGlow, smoothstep(0.35, 0.85, m) * uDetail);
    col *= 0.78 + 0.44 * m;
    // 云底有厚有薄：薄的地方透光更亮，厚的地方压暗，形成团块而不是平涂
    col = mix(col, uGlow * 1.15, smoothstep(0.70, 1.0, fine2) * 0.22);
    col *= 0.94 + 0.12 * fine2;

    // 透光：太阳方位附近明显更亮（阳光穿过上面那层云）
    vec2 dir = normalize(vWorld.xz + vec2(0.001, 0.0));
    float facing = max(dot(dir, uSunAz), 0.0);
    col += uSunCol * pow(facing, 3.0) * 0.35 * uDetail;

    // 远处化进霾
    float dist = length(vWorld - cameraPosition);
    col = mix(col, uHaze, 1.0 - exp(-dist * 0.00035));

    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const ABYSS_FRAG = /* glsl */ `
  precision highp float;
  varying vec3 vDir;
  uniform vec3 uTop, uBottom, uHaze;
  void main() {
    vec3 d = normalize(vDir);
    float up = clamp(d.y, -1.0, 1.0);
    // 下方是无底的暗，地平线附近是霾
    vec3 col = mix(uHaze, uBottom, pow(clamp(-up, 0.0, 1.0), 0.7));
    col = mix(col, uTop, clamp(up, 0.0, 1.0));
    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const ABYSS_VERT = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

export class UnderCloud {
  constructor(renderer, canvas, cfg) {
    this.renderer = renderer;
    this.canvas = canvas;
    this.cfg = cfg;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(64, 1, 0.5, 200000);
    this.camera.rotation.order = 'YXZ';

    this.t = 0;
    this.yaw = 0;
    this.pitch = 0;
    this.targetYaw = 0;
    this.targetPitch = 0;

    const sunDir = new THREE.Vector3(Math.sin(cfg.sunAz), 0, Math.cos(cfg.sunAz)).normalize();
    this.uSunAz = { value: new THREE.Vector2(sunDir.x, sunDir.z) };

    this._buildAbyss();
    this._buildCeiling();
    this._buildParticles();
    if (cfg.lightningRate) this._buildLightning();

    this.camera.position.set(0, 0, 0);
    this._updateCamera();

    /* 知识标注锚点：相机朝 +Z，往前方摆。文案在 planets.js 的 cloudBelow.marks 里。 */
    this.anchorPoints = {
      ceiling: new THREE.Vector3(0, 520, 1800),
      deep: new THREE.Vector3(-300, -110, 1500),
      flash: new THREE.Vector3(620, 40, 2000),
      far: new THREE.Vector3(0, 240, 2600),
    };

    this.resize();
  }

  /** 云下的知识标注锚点（文案在 planets.js 的 cloudBelow.marks 里） */
  project(key) {
    // 相机矩阵在渲染时才更新，这里先算一次，否则首帧会全部判成不可见
    this.camera.updateMatrixWorld();
    const v = this.anchorPoints?.[key];
    if (!v) return { visible: false, x: 0, y: 0 };

    const view = v.clone().applyMatrix4(this.camera.matrixWorldInverse);
    if (view.z > -20) return { visible: false, x: 0, y: 0 };

    const p = v.clone().project(this.camera);
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    const x = (p.x * 0.5 + 0.5) * w;
    const y = (-p.y * 0.5 + 0.5) * h;
    const visible = x > -40 && x < w + 40 && y > -40 && y < h + 40;
    return { visible, x, y };
  }

  _buildAbyss() {
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      depthTest: false,
      uniforms: {
        uTop: { value: new THREE.Color(this.cfg.ceiling) },
        uBottom: { value: new THREE.Color(this.cfg.abyss) },
        uHaze: { value: new THREE.Color(this.cfg.haze) },
      },
      vertexShader: ABYSS_VERT,
      fragmentShader: ABYSS_FRAG,
    });
    this.abyss = new THREE.Mesh(new THREE.SphereGeometry(150000, 32, 24), mat);
    this.abyss.renderOrder = -10;
    this.abyss.frustumCulled = false;
    this.scene.add(this.abyss);
  }

  _buildCeiling() {
    const cfg = this.cfg;
    const mat = new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      uniforms: {
        uBase: { value: new THREE.Color(cfg.ceiling) },
        uGlow: { value: new THREE.Color(cfg.glow) },
        uHaze: { value: new THREE.Color(cfg.haze) },
        uSunCol: { value: new THREE.Color(cfg.glow) },
        uSunAz: this.uSunAz,
        uTime: { value: 0 },
        uDetail: { value: cfg.detail ?? 1 },
      },
      vertexShader: VERT,
      fragmentShader: CEILING_FRAG,
    });
    const geo = new THREE.PlaneGeometry(240000, 240000, 1, 1);
    geo.rotateX(Math.PI / 2); // 朝下
    this.ceiling = new THREE.Mesh(geo, mat);
    this.ceiling.position.y = cfg.ceilingHeight ?? 900;
    this.ceiling.frustumCulled = false;
    this.scene.add(this.ceiling);
  }

  _buildParticles() {
    const n = Math.round(260 * (this.cfg.particles ?? 0.5));
    if (n <= 0) return;
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 6000;
      pos[i * 3 + 1] = Math.random() * 700;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 6000;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({
      color: new THREE.Color(this.cfg.glow),
      size: 6,
      transparent: true,
      opacity: 0.35,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true,
    });
    this.particles = new THREE.Points(geo, mat);
    this.particles.frustumCulled = false;
    this.scene.add(this.particles);
  }

  _buildLightning() {
    const mat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(this.cfg.glow),
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const geo = new THREE.PlaneGeometry(2600, 380, 1, 1);
    geo.rotateX(Math.PI / 2);
    this.flash = new THREE.Mesh(geo, mat);
    this.flash.frustumCulled = false;
    this.flash.position.y = 820;
    this.scene.add(this.flash);
    this._nextFlash = 1 + Math.random() * 3;
    this._flashT = 0;
  }

  /* ---------- 交互 ---------- */

  activate() {
    this.targetYaw = 0;
    this.targetPitch = 0;
  }

  look(nx, ny) {
    this.targetYaw = (0.5 - nx) * 0.5;
    this.targetPitch = (0.5 - ny) * 0.14;
  }

  holdLook() {
    this.targetYaw = this.yaw;
    this.targetPitch = this.pitch;
  }

  _updateCamera() {
    // 稍微抬头：头顶才是这一层的主角
    this.camera.rotation.set(this.pitch + 0.22, Math.PI + this.yaw, 0);
  }

  update(dt) {
    if (!this.canvas.clientWidth || !this.canvas.clientHeight) return;
    this.t += dt;
    const k = 1 - Math.exp(-dt * 3);
    this.yaw += (this.targetYaw - this.yaw) * k;
    this.pitch += (this.targetPitch - this.pitch) * k;
    this._updateCamera();

    this.abyss.position.copy(this.camera.position);
    this.ceiling.material.uniforms.uTime.value = this.t;

    if (this.particles) {
      const p = this.particles.geometry.attributes.position;
      for (let i = 0; i < p.count; i++) {
        let y = p.getY(i) - dt * 30;
        if (y < 0) y += 700;
        p.setY(i, y);
      }
      p.needsUpdate = true;
    }

    if (this.flash) {
      this._nextFlash -= dt;
      if (this._nextFlash <= 0) {
        this._nextFlash = 1.5 + Math.random() * 5 / (this.cfg.lightningRate ?? 1);
        this._flashT = 1;
        this.flash.position.set((Math.random() - 0.5) * 7000, 820, (Math.random() - 0.5) * 7000);
        this.flash.rotation.y = Math.random() * Math.PI;
      }
      this._flashT = Math.max(0, this._flashT - dt * 4);
      this.flash.material.opacity = this._flashT;
    }

    this.renderer.setRenderTarget(null);
    this.renderer.render(this.scene, this.camera);
  }

  resize() {
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }
}
