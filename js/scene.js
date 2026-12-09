import * as THREE from 'three';

/* ============================================================
   土星 · 手势演示 —— 3D 场景
   只包含：星空、太阳、示意轨道、土星（含光环）
   ============================================================ */

export const CONFIG = {
  fov: 45,
  saturnRadius: 0.62,
  focusDistance: 8.6,   // 选中后土星到相机的距离
  closeDistance: 3.0,   // 打开后相机推进到离土星多近
  duration: 0.9,        // 走完一级用的秒数
};

const DEG = Math.PI / 180;

/* ---------------- 小工具 ---------------- */

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function easeInOutCubic(x) {
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

const clamp255 = (v) => (v < 0 ? 0 : v > 255 ? 255 : v | 0);

function circleGeometry(r, seg = 256) {
  const pts = [];
  for (let i = 0; i <= seg; i++) {
    const a = (i / seg) * Math.PI * 2;
    pts.push(new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r));
  }
  return new THREE.BufferGeometry().setFromPoints(pts);
}

/* ---------------- 程序化贴图 ---------------- */

// 土星云带（等距圆柱投影）
function makeSaturnSurface() {
  const W = 1024;
  const H = 512;
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const ctx = cv.getContext('2d');
  const rnd = mulberry32(20261205);

  const stops = [
    [0.0, [92, 74, 50]],
    [0.09, [172, 142, 98]],
    [0.22, [221, 193, 147]],
    [0.36, [244, 225, 187]],
    [0.49, [232, 207, 164]],
    [0.57, [249, 232, 197]],
    [0.7, [215, 183, 135]],
    [0.85, [163, 133, 92]],
    [1.0, [86, 68, 45]],
  ];

  function sample(v) {
    for (let i = 0; i < stops.length - 1; i++) {
      const [v0, c0] = stops[i];
      const [v1, c1] = stops[i + 1];
      if (v >= v0 && v <= v1) {
        const t = (v - v0) / (v1 - v0);
        return [
          c0[0] + (c1[0] - c0[0]) * t,
          c0[1] + (c1[1] - c0[1]) * t,
          c0[2] + (c1[2] - c0[2]) * t,
        ];
      }
    }
    return stops[stops.length - 1][1];
  }

  const band = (v) =>
    Math.sin(v * Math.PI * 9.0) * 0.5 +
    Math.sin(v * Math.PI * 20.0 + 1.3) * 0.26 +
    Math.sin(v * Math.PI * 44.0 + 2.7) * 0.12;

  for (let y = 0; y < H; y++) {
    const v = y / (H - 1);
    const c = sample(v);
    const b = 1 + 0.18 * band(v);
    ctx.fillStyle = `rgb(${clamp255(c[0] * b)},${clamp255(c[1] * b)},${clamp255(c[2] * b)})`;
    ctx.fillRect(0, y, W, 1);
  }

  // 细密条纹（气体巨行星的湍流感）
  for (let i = 0; i < 1100; i++) {
    const y = rnd() * H;
    const w = 60 + rnd() * 640;
    const x = rnd() * W - w * 0.5;
    const th = 0.7 + rnd() * 3.4;
    const light = rnd() > 0.5;
    ctx.fillStyle = light
      ? `rgba(255,244,216,${0.03 + rnd() * 0.07})`
      : `rgba(80,56,34,${0.03 + rnd() * 0.065})`;
    ctx.beginPath();
    ctx.ellipse(x + w / 2, y, w / 2, th, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // 极区压暗
  const pole = ctx.createLinearGradient(0, 0, 0, H);
  pole.addColorStop(0, 'rgba(28,22,14,0.42)');
  pole.addColorStop(0.16, 'rgba(28,22,14,0)');
  pole.addColorStop(0.84, 'rgba(28,22,14,0)');
  pole.addColorStop(1, 'rgba(28,22,14,0.42)');
  ctx.fillStyle = pole;
  ctx.fillRect(0, 0, W, H);

  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.wrapS = THREE.RepeatWrapping;
  return tex;
}

// 光环：极坐标绘制，配合 RingGeometry 的平面 UV
function makeRingTexture(innerR, outerR) {
  const S = 1024;
  const C = S / 2;
  const cv = document.createElement('canvas');
  cv.width = S;
  cv.height = S;
  const ctx = cv.getContext('2d');
  ctx.clearRect(0, 0, S, S);

  const rnd = mulberry32(7788);
  const innerPx = (C * innerR) / outerR;

  // C 环 / B 环 / 卡西尼缝 / A 环 / 恩克缝
  const profile = (t) => {
    let a;
    if (t < 0.035) a = 0.1;
    else if (t < 0.3) a = 0.26;
    else if (t < 0.6) a = 0.9;
    else if (t < 0.655) a = 0.07;
    else if (t < 0.88) a = 0.58;
    else if (t < 0.915) a = 0.08;
    else if (t < 0.975) a = 0.46;
    else a = 0.0;
    a *= 0.72 + 0.28 * Math.abs(Math.sin(t * 210.0) * Math.sin(t * 47.0));
    a *= 0.55 + 0.45 * Math.min(1, t / 0.06) * Math.min(1, (1 - t) / 0.03);
    return a;
  };

  const steps = 460;
  for (let i = 0; i < steps; i++) {
    const t = i / (steps - 1);
    const r = innerPx + t * (C - innerPx);
    const a = profile(t);
    if (a <= 0.004) continue;
    const warm = 214 + rnd() * 28;
    ctx.strokeStyle = `rgba(${warm | 0},${(warm - 16) | 0},${(warm - 52) | 0},${a})`;
    ctx.lineWidth = (C - innerPx) / steps + 0.8;
    ctx.beginPath();
    ctx.arc(C, C, r, 0, Math.PI * 2);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function makeGlowTexture() {
  const S = 256;
  const cv = document.createElement('canvas');
  cv.width = S;
  cv.height = S;
  const ctx = cv.getContext('2d');
  const g = ctx.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  g.addColorStop(0.0, 'rgba(255,252,240,1)');
  g.addColorStop(0.1, 'rgba(255,238,196,0.82)');
  g.addColorStop(0.22, 'rgba(255,204,132,0.3)');
  g.addColorStop(0.46, 'rgba(255,160,84,0.055)');
  g.addColorStop(1.0, 'rgba(255,150,70,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/* ---------------- 场景 ---------------- */

export class SpaceScene {
  constructor(canvas) {
    this.canvas = canvas;

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x04060c);

    this.camera = new THREE.PerspectiveCamera(CONFIG.fov, 1, 0.1, 6000);

    // 绕日相机
    this.orbitAngle = 0;
    this.orbitRadius = 15.0;
    this.orbitHeight = 5.6;
    // 镜头保持不动：自动公转会让土星在屏幕上漂移、时而贴近镜头变成一堵墙，
    // 用手去瞄一个会跑的目标基本不可能
    this.orbitSpeed = 0;
    this.lookAtPoint = new THREE.Vector3(2.2, 0, -0.6);

    // 土星起始位置（正好落在示意轨道上）；这个角度会随时间慢慢增大，让行星真的绕起来
    this.planetTheta = 2.2;
    this.homePos = new THREE.Vector3(
      Math.sin(this.planetTheta) * 9.0,
      0.35,
      Math.cos(this.planetTheta) * 9.0
    );
    // 7 分钟一圈：慢到能瞄准，又不至于看不出在动
    this.planetOrbitSpeed = 0.015;
    // 自转：约 40 秒一圈，近景时云带明显在流
    this.spinSpeed = 0.16;
    this.starMats = [];
    // 云顶场景接管画面时，主场景只算不画
    this.skipRender = false;

    this.hover = false;

    /* 两级推进：
       p = 0   太阳系视角
       p = 1   选中：土星停在镜头正前方
       p = 2   打开：相机沿视线推到土星跟前 */
    this.p = 0;
    this.targetP = 0;

    this.frozenPos = new THREE.Vector3();
    this.frozenQuat = new THREE.Quaternion();
    this.frontPos = new THREE.Vector3();

    this._buildStars();
    this._buildSun();
    this._buildOrbits();
    this._buildSaturn();

    this._applyOrbitCamera();
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  /* ---------- 构建 ---------- */

  _buildStars() {
    const layers = [
      { count: 3200, size: 1.5, opacity: 0.72, spread: 1.0 },
      { count: 260, size: 2.8, opacity: 0.9, spread: 0.9 },
    ];
    for (const L of layers) {
      const pos = new Float32Array(L.count * 3);
      const col = new Float32Array(L.count * 3);
      for (let i = 0; i < L.count; i++) {
        const r = 320 + Math.random() * 520;
        const u = Math.random() * 2 - 1;
        const phi = Math.random() * Math.PI * 2;
        const s = Math.sqrt(1 - u * u);
        pos[i * 3] = r * s * Math.cos(phi);
        pos[i * 3 + 1] = r * u * L.spread;
        pos[i * 3 + 2] = r * s * Math.sin(phi);
        const t = 0.75 + Math.random() * 0.25;
        col[i * 3] = t * (0.9 + Math.random() * 0.1);
        col[i * 3 + 1] = t * (0.92 + Math.random() * 0.08);
        col[i * 3 + 2] = t;
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
      const mat = new THREE.PointsMaterial({
        size: L.size,
        sizeAttenuation: false,
        vertexColors: true,
        transparent: true,
        opacity: L.opacity,
        depthWrite: false,
      });
      this.scene.add(new THREE.Points(geo, mat));
      this.starMats.push({ mat, base: L.opacity, phase: Math.random() * Math.PI * 2 });
    }
  }

  _buildSun() {
    this.sun = new THREE.Mesh(
      new THREE.SphereGeometry(1.0, 48, 48),
      new THREE.MeshBasicMaterial({ color: 0xfff2cc, transparent: true, opacity: 1 })
    );
    this.scene.add(this.sun);

    this.sunGlow = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: makeGlowTexture(),
        color: 0xffd79b,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        // 必须参与深度测试，否则光晕会盖在被挡住的行星上面
        depthTest: true,
        opacity: 0.9,
      })
    );
    this.sunGlow.scale.setScalar(10.5);
    this.sunGlow.renderOrder = -1;
    this.scene.add(this.sunGlow);

    this.sunLight = new THREE.DirectionalLight(0xfff1d8, 2.3);
    this.sunLight.position.set(0, 0, 0);
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    this.scene.add(new THREE.AmbientLight(0x2b3a5e, 0.55));

    // 聚焦时补一盏"跟着镜头"的补光：飞到土星面前正好是夜面，没有它行星就是一团黑
    this.fillLight = new THREE.DirectionalLight(0xcfe0ff, 0);
    this.scene.add(this.fillLight);
    this.scene.add(this.fillLight.target);
  }

  _buildOrbits() {
    this.ringMats = [];
    this.ringGroup = new THREE.Group();
    const radii = [2.8, 4.2, 5.6, 7.2, 9.0];
    radii.forEach((r, i) => {
      const isSaturn = i === radii.length - 1;
      const mat = new THREE.LineBasicMaterial({
        color: isSaturn ? 0x86aada : 0x36507a,
        transparent: true,
        opacity: isSaturn ? 0.55 : 0.28,
        depthWrite: false,
      });
      this.ringMats.push({ mat, base: mat.opacity });
      this.ringGroup.add(new THREE.Line(circleGeometry(r), mat));
    });
    this.scene.add(this.ringGroup);
  }

  _buildSaturn() {
    this.saturnGroup = new THREE.Group();
    this.saturnGroup.position.copy(this.homePos);
    // 整体放大一点：目标是靠手去指的，太小了根本瞄不准
    this.saturnGroup.scale.setScalar(1.25);
    // 夸张一点的自转轴倾角，让光环张开成好看的椭圆（真实值 26.7°，正侧视角度下几乎成一条线）
    this.saturnGroup.rotation.set(-0.62, 0, 0.28);

    this.planet = new THREE.Mesh(
      new THREE.SphereGeometry(CONFIG.saturnRadius, 96, 64),
      new THREE.MeshStandardMaterial({
        map: makeSaturnSurface(),
        roughness: 0.94,
        metalness: 0.0,
      })
    );
    this.planet.scale.set(1, 0.9, 1); // 扁率

    const inner = 1.14;
    const outer = 1.9;
    this.rings = new THREE.Mesh(
      new THREE.RingGeometry(inner, outer, 240, 1),
      new THREE.MeshBasicMaterial({
        map: makeRingTexture(inner, outer),
        transparent: true,
        side: THREE.DoubleSide,
        depthWrite: false,
        opacity: 0.95,
      })
    );
    this.rings.rotation.x = -Math.PI / 2;
    this.rings.renderOrder = 2;

    // 一圈极淡的大气散射光晕，远看更"有厚度"
    this.halo = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: makeGlowTexture(),
        color: 0xd8c39a,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        opacity: 0.16,
      })
    );
    this.halo.scale.setScalar(CONFIG.saturnRadius * 5.2);

    this.saturnGroup.add(this.planet, this.rings, this.halo);
    this.scene.add(this.saturnGroup);
  }

  /* ---------- 相机 ---------- */

  _applyOrbitCamera() {
    const a = this.orbitAngle;
    this.camera.position.set(
      Math.sin(a) * this.orbitRadius,
      this.orbitHeight,
      Math.cos(a) * this.orbitRadius
    );
    this.camera.lookAt(this.lookAtPoint);
  }

  /* ---------- 两级推进 ---------- */

  /** level: 0 太阳系 / 1 选中 / 2 云顶 / 3 云层之下 */
  goTo(level) {
    const target = Math.max(0, Math.min(3, level));
    // 从太阳系往外走时，先把当前机位钉住，土星才有参照物飞过来
    if (target > 0 && this.p < 0.001) this._freezeCamera();
    this.targetP = target;
    return true;
  }

  _freezeCamera() {
    this.frozenPos.copy(this.camera.position);
    this.frozenQuat.copy(this.camera.quaternion);
    const fwd = new THREE.Vector3(0, 0, -1)
      .applyQuaternion(this.camera.quaternion)
      .normalize();
    this.frontPos.copy(this.frozenPos).addScaledVector(fwd, CONFIG.focusDistance);
  }

  /** 当前停稳在第几级（动画途中返回 -1） */
  get settledLevel() {
    if (Math.abs(this.p - this.targetP) > 0.01) return -1;
    return Math.round(this.p);
  }

  /* ---------- 每帧 ---------- */

  update(dt) {
    // 推进 p
    if (this.p !== this.targetP) {
      const step = dt / CONFIG.duration;
      this.p =
        this.p < this.targetP
          ? Math.min(this.targetP, this.p + step)
          : Math.max(this.targetP, this.p - step);
    }

    if (this.p <= 0.0001) {
      // 太阳系视角：土星沿示意轨道慢慢绕。准星靠近时自动减速，
      // 既看得出在动，又不至于用手去追一个跑掉的目标
      const slow = this.hover ? 0.08 : 1;
      this.planetTheta += this.planetOrbitSpeed * slow * dt;
      this.homePos.set(
        Math.sin(this.planetTheta) * 9.0,
        0.35,
        Math.cos(this.planetTheta) * 9.0
      );
      this._applyOrbitCamera();
      this.saturnGroup.position.copy(this.homePos);
    } else {
      // 机位冻结在进入那一刻；p > 1 时相机沿视线继续推向土星
      const push = Math.max(0, this.p - 1) * (CONFIG.focusDistance - CONFIG.closeDistance);
      const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(this.frozenQuat).normalize();
      this.camera.position.copy(this.frozenPos).addScaledVector(fwd, push);
      this.camera.quaternion.copy(this.frozenQuat);

      const k = easeInOutCubic(Math.min(1, this.p));
      this.saturnGroup.position.lerpVectors(this.homePos, this.frontPos, k);

      // 定住之后给一点手持感：镜头极慢地飘，画面才不会像一张静止截图
      const sway = Math.max(0, Math.min(1, (this.p - 1) * 4));
      const tt = performance.now() * 0.001;
      this.camera.position.x += Math.sin(tt * 0.33) * 0.05 * sway;
      this.camera.position.y += Math.sin(tt * 0.21 + 1.1) * 0.03 * sway;
    }

    // 自转：云带一直在流
    this.planet.rotation.y += dt * this.spinSpeed;

    // 星点呼吸 / 太阳光晕轻微起伏
    const tNow = performance.now() * 0.001;
    for (const s of this.starMats) {
      s.mat.opacity = s.base * (0.9 + 0.1 * Math.sin(tNow * 1.6 + s.phase));
    }

    // 推进时压暗背景元素，让土星成为唯一主体
    const dim = Math.min(1, this.p);
    for (const o of this.ringMats) {
      o.mat.opacity = o.base * (1 - dim * 0.88);
    }
    // 太阳在示意尺度下离土星太近，凑近看会变成一堵墙，所以整段淡出
    const sunFade = Math.max(0, 1 - dim * 1.15);
    this.sun.material.opacity = sunFade;
    this.sunGlow.material.opacity =
      0.9 * Math.max(0, 1 - dim * 1.1) * (0.94 + 0.06 * Math.sin(tNow * 1.1));
    this.sun.visible = sunFade > 0.004;
    this.sunGlow.visible = this.sunGlow.material.opacity > 0.004;

    // 阳光始终从太阳射向土星
    this.sunLight.target.position.copy(this.saturnGroup.position);
    this.sunLight.target.updateMatrixWorld();

    // 镜头补光：只在聚焦时逐渐亮起，把夜面提起来（略微抬高，避免打平失去体积感）
    const camUp = new THREE.Vector3(0, 1, 0).applyQuaternion(this.camera.quaternion);
    this.fillLight.position.copy(this.camera.position).addScaledVector(camUp, 5);
    this.fillLight.target.position.copy(this.saturnGroup.position);
    this.fillLight.target.updateMatrixWorld();
    this.fillLight.intensity = 1.25 * dim;

    this.halo.material.opacity = 0.16 + 0.1 * dim;

    if (!this.skipRender) this.render();
  }

  render() {
    this.renderer.render(this.scene, this.camera);
  }

  /* ---------- 命中判定 ---------- */

  /** 土星在屏幕上的中心与半径（CSS 像素） */
  projectSaturn() {
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    const world = new THREE.Vector3();
    this.saturnGroup.getWorldPosition(world);
    const dist = this.camera.position.distanceTo(world);
    const ndc = world.clone().project(this.camera);
    const radiusPx =
      ((CONFIG.saturnRadius * this.saturnGroup.scale.x) /
        (dist * Math.tan(CONFIG.fov * 0.5 * DEG))) *
      (h * 0.5);
    return {
      x: (ndc.x * 0.5 + 0.5) * w,
      y: (-ndc.y * 0.5 + 0.5) * h,
      radiusPx,
      visible: ndc.z < 1,
    };
  }

  /** 准星是否落在可点击范围内（容错比 planet 本身大一圈） */
  hitTest(px, py) {
    const p = this.projectSaturn();
    // 手会抖，判定范围给得比行星本身宽不少
    const reach = p.radiusPx * 1.7 + 54;
    const d = Math.hypot(px - p.x, py - p.y);
    return { hit: p.visible && d < reach, cx: p.x, cy: p.y, dist: d, reach };
  }

  resize() {
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }
}
