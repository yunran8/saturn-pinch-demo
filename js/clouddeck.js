import * as THREE from 'three';

/* ============================================================
   云顶（第一人称）—— 通用版

   土星那层（js/clouds.js）是手写死的：云带颜色、太阳高度、环带位置全写在里面。
   这里抽成"配置驱动"的一层，行星之间只差参数：
     · 纬向云带（色标 + 湍流）→ 金星硫酸云 / 木星条带 / 天王星一片淡青 / 海王星深蓝
     · 太阳高度角与颜色（外行星的太阳又小又暗）
     · 地平线霾（大气越厚越明显）
     · 可选的远处环带（土星用；其它巨行星环太暗，不画）
     · 可选闪电（金星、木星）

   单位还是米：云顶就是 y=0 这一层，机位在它上方几公里。
   ============================================================ */

const CLOUD_GLSL = /* glsl */ `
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
`;

const DECK_VERT = /* glsl */ `
  varying vec3 vWorld;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorld = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const DECK_FRAG = /* glsl */ `
  precision highp float;
  varying vec3 vWorld;
  uniform vec3 uSunDir, uSunCol, uHaze;
  uniform vec3 uCa, uCb, uCc;   // 云带三段色（暗带 / 中间 / 亮带）
  uniform float uFreq;          // 云带频率（纬向）
  uniform float uTurb;          // 湍流强度
  uniform float uTime;
  uniform float uSpeed;         // 云顶漂移速度（沿 X）
  uniform float uSpots;         // 风暴/暗斑强度（木星大红斑那种）
  uniform float uFogK;          // 雾的浓度（每米）

  ${CLOUD_GLSL}

  /* 云顶高度场（米级起伏，用来算法线，给云带体积感）
     注意单位：uFreq 现在是"云带宽度 = 多少米"，别再按弧度算——
     之前按频率算出来云带周期只有 200 米，屏幕上全是细条纹。 */
  float heightAt(vec2 p, out float band) {
    vec2 q = p / 1000.0;              // 公里
    q.x += uTime * uSpeed * 60.0;
    // 纬向带：沿 z（"南北"）变化，沿 x（"东西"）几乎不变 → 这就是云带
    float warp = (fbm2(q * vec2(0.08, 0.45)) - 0.5) * uTurb;
    float t = (p.y / uFreq) * 6.2831 + warp;
    band = sin(t) * 0.5 + 0.5;
    float detail = fbm2(vec2(q.x * 0.9, q.y * 2.6) + 11.0);
    return band * 0.85 + detail * 0.22;
  }

  void main() {
    vec2 p = vWorld.xz;
    float b;
    float h = heightAt(p, b);
    // 法线：两个方向的差分
    float e = 1400.0;
    float hx = heightAt(p + vec2(e, 0.0), b) - h;
    float hz = heightAt(p + vec2(0.0, e), b) - h;
    vec3 n = normalize(vec3(-hx * 2.2, 1.0, -hz * 2.2));

    /* 细节层：两层不同尺度的高频絮状结构。
       之前只有 heightAt 里那一层低频 fbm，云顶看起来像一块块色板（"PPT"感），
       这里补上更细的丝缕和团块，并让它参与法线，近看才有体积。 */
    vec2 qf = p / 1000.0;
    qf.x += uTime * uSpeed * 60.0;
    float fine = fbm2(qf * vec2(3.6, 8.5) + 3.1);
    float billow = fbm2(qf * vec2(1.1, 2.4) + 21.7);
    n = normalize(n + vec3((fine - 0.5) * 0.30, 0.0, (billow - 0.5) * 0.22));

    /* 云带颜色：三段色插值，但边缘要"硬"一点 ——
       真实木星的带边界是明显的，软过渡会变成一片沙漠色。 */
    vec3 col = mix(uCa, uCb, smoothstep(0.30, 0.58, b));
    col = mix(col, uCc, smoothstep(0.60, 0.88, b));
    // 带边界再加一道暗线（云带之间的下沉区）
    float edge = 1.0 - smoothstep(0.0, 0.06, abs(b - 0.5));
    col *= 1.0 - 0.18 * edge;
    col *= 0.86 + 0.34 * (h - 0.5);
    // 云顶受光的那一面更白（云团是有厚度的，不是一块平板）
    col = mix(col, uCc * 1.06, smoothstep(0.72, 1.0, h) * 0.45);

    // 高频细节调制：亮处更白、暗处更沉，模拟云的絮状结构
    col *= 0.90 + 0.22 * fine;
    col = mix(col, uCc * 1.02, smoothstep(0.62, 1.0, billow) * 0.22);

    /* 风暴斑：一个椭圆形暗斑（木星大红斑 / 海王星大暗斑从云顶往上看的样子）。
       位置固定在世界坐标里，镜头移动时它会跟着"地面"走。 */
    if (uSpots > 0.001) {
      vec2 sp = vec2(18000.0, -6000.0);
      vec2 d = (p - sp) / vec2(9000.0, 5200.0);
      float ov = max(0.0, 1.0 - dot(d, d));
      col = mix(col, col * vec3(1.15, 0.72, 0.55), ov * uSpots);
    }

    vec3 L = normalize(uSunDir);
    float ndl = max(dot(n, L), 0.0);
    // 云是多次散射的：给一个很柔的衰减，别做成硬阴影
    float diff = pow(ndl, 0.75);
    col = col * (uSunCol * diff * 1.35 + vec3(0.10, 0.11, 0.14));

    // 距离雾：远处化进地平线霾色里，云层才不会露出边
    float dist = length(vWorld - cameraPosition);
    float fog = 1.0 - exp(-dist * uFogK);
    col = mix(col, uHaze * (0.85 + 0.25 * diff), fog);

    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

/* 真实云图云层：把等距圆柱云量图铺在三层大平面上。
   白 = 云，黑 = 透明；三个高度/尺度/漂移速度不同，转头时会产生视差。 */
const MAP_DECK_FRAG = /* glsl */ `
  precision highp float;
  varying vec3 vWorld;
  uniform sampler2D uMap;
  uniform vec3 uSunCol, uHaze;
  uniform vec2 uOffset;
  uniform float uScale, uTime, uSpeed, uOpacity, uFogK;

  void main() {
    vec2 uv = vWorld.xz * uScale + uOffset;
    uv.x += uTime * uSpeed;
    uv.y += sin(uTime * 0.025 + uOffset.x * 6.2831) * 0.0018;

    vec4 t = texture2D(uMap, uv);
    float lum = max(t.r, max(t.g, t.b));
    // 黑色是晴空；只让云絮本身有 alpha。阈值拉开，云缝才不会糊成一片。
    float a = smoothstep(0.13, 0.56, lum);
    if (a < 0.008) discard;

    // 云顶亮白，云底偏冷灰；再乘太阳色。云越厚越亮，别整体打成灰雾。
    vec3 col = mix(vec3(0.38, 0.44, 0.54), vec3(1.0), smoothstep(0.30, 0.94, lum));
    col *= uSunCol * (0.76 + 0.34 * lum);

    float dist = length(vWorld - cameraPosition);
    float fog = 1.0 - exp(-dist * uFogK);
    col = mix(col, uHaze * (0.92 + 0.08 * a), fog);

    gl_FragColor = vec4(col, a * uOpacity * (1.0 - fog * 0.10));
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

/* 云层下方的“底云”：云图画的是云量，云缝里不能透出天空，
   否则白天空和白云会糊成一片。底云是一块偏冷的灰蓝云海，远处收进霾里。 */
const BASE_DECK_FRAG = /* glsl */ `
  precision highp float;
  varying vec3 vWorld;
  uniform vec3 uBase, uHaze, uSunCol;
  uniform float uFogK;

  ${CLOUD_GLSL}

  void main() {
    float n = fbm2(vWorld.xz * 0.000035);
    vec3 col = uBase * uSunCol * (0.86 + 0.22 * n);
    float dist = length(vWorld - cameraPosition);
    float fog = 1.0 - exp(-dist * uFogK);
    col = mix(col, uHaze * (0.92 + 0.08 * n), fog);
    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const SKY_FRAG = /* glsl */ `  precision highp float;
  varying vec3 vDir;
  uniform vec3 uZenith, uHorizon, uSunCol, uSunDir;
  uniform float uSunGlow;
  uniform float uStars;

  float h31(vec3 p) {
    p = fract(p * 0.3183099 + vec3(0.1, 0.2, 0.3));
    p *= 17.0;
    return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
  }

  void main() {
    vec3 d = normalize(vDir);
    float up = clamp(d.y, -1.0, 1.0);
    // 天空从上到下渐变，地平线附近偏亮偏霾
    vec3 col = mix(uHorizon, uZenith, pow(clamp(up, 0.0, 1.0), 0.55));

    vec3 L = normalize(uSunDir);
    float cosA = max(dot(d, L), 0.0);
    // 太阳本体 + 一圈很紧的辉光（云顶看得见的太阳其实很小）
    col += uSunCol * pow(cosA, 30000.0) * 90.0;
    col += uSunCol * pow(cosA, 1200.0) * 0.5 * uSunGlow;
    col += uSunCol * pow(cosA, 60.0) * 0.04 * uSunGlow;

    // 高空星星（只在暗的行星上给）
    if (uStars > 0.001 && up > -0.02) {
      vec3 q = floor(d * 260.0);
      float r = h31(q);
      float s = step(0.9955, r) * smoothstep(-0.02, 0.25, up);
      col += vec3(0.9, 0.94, 1.0) * s * uStars;
    }

    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const SKY_VERT = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

export class CloudDeck {
  /**
   * @param {THREE.WebGLRenderer} renderer
   * @param {HTMLCanvasElement} canvas
   * @param {object} film 提供 renderExternal() 的后期宿主
   * @param {object} cfg js/layers.js 里的 CLOUD_CFG 条目
   */
  constructor(renderer, canvas, film, cfg) {
    this.renderer = renderer;
    this.canvas = canvas;
    this.film = film;
    this.cfg = cfg;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(cfg.fov ?? 62, 1, 5, 400000);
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
    if (cfg.cloudMap) this._buildCloudMapDeck();
    else this._buildDeck();
    this._buildHaze();
    if (cfg.lightning) this._buildLightning();

    this.camera.position.set(0, cfg.eyeHeight ?? 6000, 0);
    this._updateCamera();

    /* 知识标注锚点：相机朝 +Z，往前方摆。文案在 planets.js 的 cloudTop.marks 里。 */
    this.anchorPoints = {
      sky: new THREE.Vector3(0, (cfg.eyeHeight ?? 6000) + 6500, 24000),
      band: new THREE.Vector3(5200, (cfg.eyeHeight ?? 6000) - 2600, 20000),
      sun: new THREE.Vector3(-7000, (cfg.eyeHeight ?? 6000) + 900, 22000),
      low: new THREE.Vector3(-2600, (cfg.eyeHeight ?? 6000) - 1500, 12000),
    };

    this.resize();
  }

  /** 云顶的知识标注锚点（文案在 planets.js 的 cloudTop.marks 里） */
  project(key) {
    // 相机矩阵在渲染时才更新，这里先算一次，否则首帧会全部判成不可见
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
    const visible = x > -40 && x < w + 40 && y > -40 && y < h + 40;
    return { visible, x, y };
  }

  _buildSky() {
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      depthTest: false,
      uniforms: {
        uZenith: { value: new THREE.Color(this.cfg.skyZenith) },
        uHorizon: { value: new THREE.Color(this.cfg.skyHorizon) },
        uSunCol: { value: new THREE.Color(this.cfg.sunColor) },
        uSunDir: { value: this.sunDir },
        uSunGlow: { value: this.cfg.sunGlow ?? 1 },
        uStars: { value: this.cfg.stars ?? 0 },
      },
      vertexShader: SKY_VERT,
      fragmentShader: SKY_FRAG,
    });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(300000, 32, 24), mat);
    this.sky.renderOrder = -10;
    this.sky.frustumCulled = false;
    this.scene.add(this.sky);
  }

  _buildDeck() {
    const cfg = this.cfg;
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uSunDir: { value: this.sunDir },
        uSunCol: { value: new THREE.Color(cfg.sunColor) },
        uHaze: { value: new THREE.Color(cfg.haze) },
        uCa: { value: new THREE.Color(cfg.bands[0]) },
        uCb: { value: new THREE.Color(cfg.bands[1]) },
        uCc: { value: new THREE.Color(cfg.bands[2]) },
        uFreq: { value: cfg.bandFreq ?? 90 },
        uTurb: { value: cfg.turb ?? 2.4 },
        uTime: { value: 0 },
        uSpeed: { value: cfg.speed ?? 0.02 },
        uSpots: { value: cfg.spots ?? 0 },
        uFogK: { value: cfg.fogK ?? 0.000008 },
      },
      vertexShader: DECK_VERT,
      fragmentShader: DECK_FRAG,
    });
    // 云层用一张很大的平面（远处的边被雾吃掉）
    const geo = new THREE.PlaneGeometry(240000, 240000, 1, 1);
    geo.rotateX(-Math.PI / 2);
    this.deck = new THREE.Mesh(geo, mat);
    this.deck.frustumCulled = false;
    this.scene.add(this.deck);
  }

  /* 真实云图：加载 vendor/earth/earth_clouds_4096.jpg，铺 2–4 层 */
  _buildCloudMapDeck() {
    const cfg = this.cfg;
    const cm = cfg.cloudMap;
    this.cloudLayers = [];
    this.deck = new THREE.Group();

    // 先铺一层暗一点的底云，云缝里不再直接透出天空
    const baseMat = new THREE.ShaderMaterial({
      uniforms: {
        uBase: { value: new THREE.Color(cm.base ?? '#4d667e') },
        uHaze: { value: new THREE.Color(cfg.haze) },
        uSunCol: { value: new THREE.Color(cfg.sunColor) },
        uFogK: { value: cm.fogK ?? 0.000012 },
      },
      vertexShader: DECK_VERT,
      fragmentShader: BASE_DECK_FRAG,
    });
    const baseGeo = new THREE.PlaneGeometry(420000, 420000, 1, 1);
    baseGeo.rotateX(-Math.PI / 2);
    this.baseDeck = new THREE.Mesh(baseGeo, baseMat);
    this.baseDeck.position.y = cm.baseY ?? -1200;
    this.baseDeck.frustumCulled = false;
    this.deck.add(this.baseDeck);

    const layers = cm.layers ?? [{ y: 0, scale: 1 / 60000, opacity: 0.6, speed: 0.01, offset: [0.2, 0.5] }];
    for (const [i, layer] of layers.entries()) {
      const mat = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        depthTest: true,
        side: THREE.FrontSide,
        uniforms: {
          uMap: { value: null },
          uSunCol: { value: new THREE.Color(cfg.sunColor) },
          uHaze: { value: new THREE.Color(cfg.haze) },
          uOffset: { value: new THREE.Vector2(layer.offset?.[0] ?? 0.2, layer.offset?.[1] ?? 0.5) },
          uScale: { value: layer.scale ?? 1 / 60000 },
          uTime: { value: 0 },
          uSpeed: { value: layer.speed ?? 0.01 },
          uOpacity: { value: layer.opacity ?? 0.6 },
          uFogK: { value: cm.fogK ?? 0.000012 },
        },
        vertexShader: DECK_VERT,
        fragmentShader: MAP_DECK_FRAG,
      });
      const geo = new THREE.PlaneGeometry(420000, 420000, 1, 1);
      geo.rotateX(-Math.PI / 2);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.y = layer.y ?? 0;
      mesh.renderOrder = 1 + i;
      mesh.frustumCulled = false;
      this.cloudLayers.push(mesh);
      this.deck.add(mesh);
    }
    this.scene.add(this.deck);

    const url = new URL(`../vendor/earth/${cm.image}`, import.meta.url).href;
    new THREE.TextureLoader().load(
      url,
      (tex) => {
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        tex.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
        tex.needsUpdate = true;
        for (const mesh of this.cloudLayers) mesh.material.uniforms.uMap.value = tex;
      },
      undefined,
      (e) => {
        console.warn('[clouddeck] 地球云图加载失败，回退程序化云带', e);
        for (const mesh of this.cloudLayers) mesh.visible = false;
        this.cloudLayers = null;
        this._buildDeck();
      }
    );
  }

  _buildHaze() {    // 地平线附近的一层霾：把云面与天空的接缝柔化
    const cfg = this.cfg;
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      depthTest: false,
      side: THREE.BackSide,
      blending: THREE.NormalBlending,
      uniforms: {
        uHaze: { value: new THREE.Color(cfg.haze) },
        uStrength: { value: cfg.hazeStrength ?? 0.85 },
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
        uniform vec3 uHaze;
        uniform float uStrength;
        void main() {
          vec3 d = normalize(vDir);
          float band = exp(-pow(d.y * 9.0, 2.0)) + 0.5 * exp(-pow(d.y * 3.0, 2.0));
          gl_FragColor = vec4(uHaze, clamp(band * uStrength, 0.0, 1.0));
          #include <colorspace_fragment>
        }
      `,
    });
    this.haze = new THREE.Mesh(new THREE.SphereGeometry(200000, 32, 24), mat);
    this.haze.renderOrder = -5;
    this.haze.frustumCulled = false;
    this.scene.add(this.haze);
  }

  _buildLightning() {
    const cfg = this.cfg;
    const geo = new THREE.BufferGeometry();
    const N = 220;
    const pos = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 20000 + Math.random() * 90000;
      pos[i * 3] = Math.cos(a) * r;
      pos[i * 3 + 1] = -800 + Math.random() * 400;
      pos[i * 3 + 2] = Math.sin(a) * r;
    }
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({
      color: new THREE.Color(cfg.lightningColor ?? '#cfe4ff'),
      size: 900,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true,
    });
    this.lightning = new THREE.Points(geo, mat);
    this.lightning.frustumCulled = false;
    this.scene.add(this.lightning);
    this._nextFlash = 1.5 + Math.random() * 4;
    this._flashT = 0;
  }

  /* ---------- 交互 ---------- */

  activate() {
    this.targetYaw = 0;
    this.targetPitch = 0;
  }

  look(nx, ny) {
    // 只允许小幅环视：这是"站在云上"，不是自由飞行
    this.targetYaw = (0.5 - nx) * 0.55;
    this.targetPitch = (0.5 - ny) * 0.16;
  }

  holdLook() {
    this.targetYaw = this.yaw;
    this.targetPitch = this.pitch;
  }

  _updateCamera() {
    const c = this.camera;
    c.rotation.set(this.pitch - 0.06, Math.PI + this.yaw, 0);
    c.position.y = this.cfg.eyeHeight ?? 6000;
  }

  update(dt) {
    if (!this.canvas.clientWidth || !this.canvas.clientHeight) return;
    this.t += dt;
    const k = 1 - Math.exp(-dt * 3);
    this.yaw += (this.targetYaw - this.yaw) * k;
    this.pitch += (this.targetPitch - this.pitch) * k;
    // 极慢的漂移，画面不会死
    this.yaw += Math.sin(this.t * 0.05) * dt * 0.004;
    this._updateCamera();

    if (this.cloudLayers) {
      for (const mesh of this.cloudLayers) mesh.material.uniforms.uTime.value = this.t;
    } else {
      this.deck.material.uniforms.uTime.value = this.t;
    }
    this.sky.position.copy(this.camera.position);
    this.haze.position.copy(this.camera.position);

    if (this.lightning) {
      this._nextFlash -= dt;
      if (this._nextFlash <= 0) {
        this._nextFlash = 2.5 + Math.random() * 6;
        this._flashT = 1;
      }
      if (this._flashT > 0) {
        this._flashT = Math.max(0, this._flashT - dt * 3.2);
        this.lightning.material.opacity = this._flashT * 0.9;
      } else {
        this.lightning.material.opacity = 0;
      }
    }

    if (this.film) {
      if (this.film.noPost) this.renderer.render(this.scene, this.camera);
      else this.film.renderExternal(this.scene, this.camera, this.sunDir);
    } else {
      this.renderer.setRenderTarget(null);
      this.renderer.render(this.scene, this.camera);
    }
  }

  resize() {
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }
}
