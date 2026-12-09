import * as THREE from 'three';

/* ============================================================
   土星 · 云顶（第一人称）

   土星没有固体地面：这里把镜头放在云层顶端，脚下是氨冰晶组成的云海，
   头顶横跨着一整圈光环。

   场景里的数值都来自 NASA NSSDCA 2025-03 事实表：
     1 巴处温度 134 K（−139 °C）
     风速 ≤ 400 m/s
     大气 96.3% 氢 + 3.25% 氦
     主环由水冰组成，厚 5–30 米
   ============================================================ */

const SUN_DIR = new THREE.Vector3(-0.33, 0.19, -0.92).normalize();

const EYE = 18; // 视线高度（米，示意）
const TERRAIN_SIZE = 2000;
const RING_Z = -1700;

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

function fbm(x, y, octaves = 5) {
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

/* ---------------- 程序化贴图 ---------------- */

// 云海表面：暖米色，带一点絮状起伏
// 光环：从云顶仰望时，它是一整条横跨天际的亮带，中间有卡西尼缝
function makeRingBandTexture() {
  const W = 1024;
  const H = 256;
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const ctx = cv.getContext('2d');
  ctx.clearRect(0, 0, W, H);

  // 由内到外的环带剖面（C 环 / B 环 / 卡西尼缝 / A 环 / 恩克缝）
  const profile = (t) => {
    let a;
    if (t < 0.03) a = 0.08;
    else if (t < 0.3) a = 0.28;
    else if (t < 0.58) a = 0.95;
    else if (t < 0.63) a = 0.06;
    else if (t < 0.86) a = 0.6;
    else if (t < 0.9) a = 0.08;
    else a = 0.34;
    a *= 0.7 + 0.3 * Math.abs(Math.sin(t * 97.0) * Math.sin(t * 23.0));
    a *= 0.25 + 0.75 * Math.min(1, t / 0.05) * Math.min(1, (1 - t) / 0.02);
    return a;
  };

  for (let y = 0; y < H; y++) {
    const t = y / (H - 1);
    const a = profile(t);
    if (a <= 0.004) continue;
    const warm = 226 + Math.random() * 24;
    ctx.fillStyle = `rgba(${warm | 0},${(warm - 14) | 0},${(warm - 46) | 0},${a})`;
    ctx.fillRect(0, y, W, 1);
  }

  // 两端淡出，避免出现一条生硬的矩形边
  const fade = ctx.createLinearGradient(0, 0, W, 0);
  fade.addColorStop(0, 'rgba(0,0,0,1)');
  fade.addColorStop(0.18, 'rgba(0,0,0,0)');
  fade.addColorStop(0.82, 'rgba(0,0,0,0)');
  fade.addColorStop(1, 'rgba(0,0,0,1)');
  ctx.globalCompositeOperation = 'destination-out';
  ctx.fillStyle = fade;
  ctx.fillRect(0, 0, W, H);

  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// 远景云团：软边径向渐变
function makeSoftCloudTexture() {
  const S = 256;
  const cv = document.createElement('canvas');
  cv.width = S;
  cv.height = S;
  const ctx = cv.getContext('2d');
  const g = ctx.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  g.addColorStop(0, 'rgba(255,238,214,0.85)');
  g.addColorStop(0.42, 'rgba(240,214,180,0.45)');
  g.addColorStop(0.72, 'rgba(220,186,148,0.12)');
  g.addColorStop(1, 'rgba(200,164,124,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// 冰晶粒子的点贴图：小圆点，近看也不会变成方块
function makeDotTexture() {
  const S = 64;
  const cv = document.createElement('canvas');
  cv.width = S;
  cv.height = S;
  const ctx = cv.getContext('2d');
  const g = ctx.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.35, 'rgba(255,240,214,0.7)');
  g.addColorStop(1, 'rgba(255,230,190,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}


// 卫星：天空里的一枚小圆盘（真实视直径只有零点几度，这里略放大以便点击）
function makeMoonTexture() {
  const S = 128;
  const cv = document.createElement('canvas');
  cv.width = S;
  cv.height = S;
  const ctx = cv.getContext('2d');
  const g = ctx.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  g.addColorStop(0, 'rgba(255, 250, 238, 1)');
  g.addColorStop(0.5, 'rgba(252, 242, 220, 0.98)');
  g.addColorStop(0.62, 'rgba(236, 220, 190, 0.7)');
  g.addColorStop(0.72, 'rgba(210, 188, 158, 0.18)');
  g.addColorStop(1, 'rgba(190, 168, 140, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/* 卫星在天空里的位置：都在赤道面附近，所以排在光环带那一带。
   真实视直径很小（土卫六约 0.25°），这里放大约 3 倍才点得中。 */
const MOON_SKY = {
  titan: { pos: new THREE.Vector3(40, 432, -1500), size: 38 },
  enceladus: { pos: new THREE.Vector3(-430, 402, -1500), size: 28 },
  mimas: { pos: new THREE.Vector3(-230, 382, -1500), size: 24 },
  iapetus: { pos: new THREE.Vector3(300, 468, -1500), size: 26 },
};

/* ---------------- 场景 ---------------- */

export class SurfaceScene {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.95;

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(0xc7a071, 0.0009);

    this.camera = new THREE.PerspectiveCamera(62, 1, 0.1, 9000);
    this.camera.rotation.order = 'YXZ';
    this.camera.position.set(0, EYE, 0);

    this.yaw = 0;
    this.pitch = 0;
    this.targetYaw = 0;
    this.targetPitch = 0;
    this.t = 0;

    // 场景里知识标注的锚点（世界坐标）
    this.anchorPoints = {
      ring: new THREE.Vector3(0, 196, RING_Z),
      wind: new THREE.Vector3(-300, 62, -430),
      temp: new THREE.Vector3(470, 320, -1050),
      air: new THREE.Vector3(30, 430, -900),
    };
    for (const [id, m] of Object.entries(MOON_SKY)) {
      this.anchorPoints['moon:' + id] = m.pos;
    }

    this._buildSky();
    this._buildLights();
    this._buildTerrain();
    this._buildRingBand();
    this._buildSkyMoons();
    this._buildClouds();
    this._buildBillows();
    this._buildParticles();

    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  /* ---------- 构建 ---------- */

  _buildSky() {
    this.skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: { uSun: { value: SUN_DIR.clone() } },
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec3 vDir;
        uniform vec3 uSun;

        void main() {
          vec3 d = normalize(vDir);
          float h = d.y;

          vec3 zenith  = vec3(0.030, 0.045, 0.090);
          vec3 upper   = vec3(0.150, 0.125, 0.135);
          vec3 horizon = vec3(0.560, 0.340, 0.180);
          vec3 below   = vec3(0.260, 0.165, 0.105);

          vec3 col = mix(horizon, upper, smoothstep(0.0, 0.24, h));
          col = mix(col, zenith, smoothstep(0.18, 0.8, h));
          col = mix(below, col, smoothstep(-0.18, 0.01, h));

          float sd = max(dot(d, normalize(uSun)), 0.0);
          col += vec3(1.0, 0.82, 0.55) * pow(sd, 220.0) * 2.2;
          col += vec3(1.0, 0.62, 0.3) * pow(sd, 9.0) * 0.14;

          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    });

    this.sky = new THREE.Mesh(new THREE.SphereGeometry(3200, 48, 32), this.skyMat);
    this.sky.frustumCulled = false;
    this.scene.add(this.sky);
  }

  _buildLights() {
    const sun = new THREE.DirectionalLight(0xffe8c8, 2.3);
    sun.position.copy(SUN_DIR).multiplyScalar(800);
    this.scene.add(sun);

    const hemi = new THREE.HemisphereLight(0xc3d2e8, 0x6d5c4a, 0.68);
    this.scene.add(hemi);

    const fill = new THREE.AmbientLight(0x39435c, 0.3);
    this.scene.add(fill);
  }

  _buildTerrain() {
    const geo = new THREE.PlaneGeometry(TERRAIN_SIZE, TERRAIN_SIZE, 220, 220);
    geo.rotateX(-Math.PI / 2);

    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const big = fbm(x * 0.0034 + 11.3, z * 0.0034 + 4.7, 4);
      const mid = fbm(x * 0.012 + 3.1, z * 0.012 + 8.9, 3);
      // 云海是软包：大尺度圆缓起伏 + 一点点絮状，不要沙丘那种颗粒感
      pos.setY(i, (big - 0.5) * 34 + (mid - 0.5) * 5.5);
    }
    geo.computeVertexNormals();

    /* 云面用程序化着色器，不用贴图：
       贴图在近处会被放成马赛克；逐像素 fBm 有无限细节，也不会重复。 */
    const mat = new THREE.ShaderMaterial({
      toneMapped: true,
      uniforms: {
        uSun: { value: SUN_DIR.clone() },
        uFogColor: { value: new THREE.Color(0xc7a071) },
        uFogDensity: { value: 0.0009 },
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
        uniform vec3 uSun;
        uniform vec3 uFogColor;
        uniform float uFogDensity;

        float hash(vec2 p) {
          p = fract(p * vec2(123.34, 456.21));
          p += dot(p, p + 45.32);
          return fract(p.x * p.y);
        }

        float noise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          float a = hash(i);
          float b = hash(i + vec2(1.0, 0.0));
          float c = hash(i + vec2(0.0, 1.0));
          float d = hash(i + vec2(1.0, 1.0));
          return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
        }

        float fbm(vec2 p) {
          float s = 0.0;
          float a = 0.5;
          mat2 rot = mat2(0.80, 0.60, -0.60, 0.80);
          for (int i = 0; i < 4; i++) {
            s += a * noise(p);
            p = rot * p * 2.02;
            a *= 0.5;
          }
          return s;
        }

        /* 云面高度：低频软包 + 高频絮状，再叠一次域扭曲让云有“翻卷”感 */
        float hgt(vec2 p) {
          vec2 q = vec2(fbm(p * 0.02), fbm(p * 0.02 + 7.3));
          float base = fbm(p * 0.010 + q * 1.2);
          float fine = fbm(p * 0.16 + q * 0.5);
          return base * 0.78 + fine * 0.22;
        }

        void main() {
          vec2 p = vWorld.xz;
          float h = hgt(p);
          float e = 0.8;
          float hx = hgt(p + vec2(e, 0.0));
          float hz = hgt(p + vec2(0.0, e));
          vec3 n = normalize(vec3(-(hx - h) / e * 5.0, 1.0, -(hz - h) / e * 5.0));

          vec3 L = normalize(uSun);
          float diff = clamp(dot(n, L), 0.0, 1.0);
          float sky = clamp(n.y, 0.0, 1.0);
          float ao = mix(0.42, 1.0, smoothstep(0.30, 0.75, h));

          vec3 shadow = vec3(0.30, 0.31, 0.37);
          vec3 lit = vec3(1.00, 0.95, 0.86);
          vec3 col = mix(shadow, lit, pow(diff, 1.15) * 0.72 + sky * 0.28);
          col *= ao;
          // 云缝里的暖色 + 背光面偏冷
          col += vec3(0.14, 0.09, 0.04) * smoothstep(0.42, 0.06, h);
          col = mix(col, vec3(0.52, 0.50, 0.52), smoothstep(0.45, 0.22, h) * 0.30);

          float dist = length(vWorld - cameraPosition);
          float fog = 1.0 - exp(-uFogDensity * uFogDensity * dist * dist);
          col = mix(col, uFogColor, clamp(fog, 0.0, 1.0));

          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    });

    this.terrain = new THREE.Mesh(geo, mat);
    this.terrain.position.y = -6;
    this.scene.add(this.terrain);
  }

  _buildRingBand() {
    const geo = new THREE.PlaneGeometry(3400, 260);
    const mat = new THREE.MeshBasicMaterial({
      map: makeRingBandTexture(),
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: true,
      side: THREE.DoubleSide,
      opacity: 0.5,
      fog: false,
    });

    this.ringBand = new THREE.Mesh(geo, mat);
    this.ringBand.position.set(0, 232, RING_Z);
    this.ringBand.rotation.z = -0.09;
    this.ringBand.renderOrder = 1;
    this.scene.add(this.ringBand);

    // 光环外圈一层很淡的辉光，避免边缘像贴纸
    this.ringGlow = new THREE.Mesh(
      new THREE.PlaneGeometry(3600, 620),
      new THREE.MeshBasicMaterial({
        map: makeSoftCloudTexture(),
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        opacity: 0.05,
        color: 0xffd9a8,
        fog: false,
      })
    );
    this.ringGlow.position.set(0, 236, RING_Z - 40);
    this.ringGlow.rotation.z = -0.09;
    this.scene.add(this.ringGlow);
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
          opacity: 0.95,
          fog: false,
        })
      );
      sprite.position.copy(m.pos);
      sprite.scale.set(m.size, m.size, 1);
      sprite.renderOrder = 3;
      this.scene.add(sprite);
      this.moonSprites[id] = sprite;
    }
  }
  _buildClouds() {
    const tex = makeSoftCloudTexture();
    this.clouds = [];
    const rnd = (i) => hash(i * 7.3, i * 3.1);

    for (let i = 0; i < 11; i++) {
      const sprite = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: tex,
          transparent: true,
          depthWrite: false,
          opacity: 0.18 + rnd(i) * 0.2,
          color: 0xf0d3ac,
          fog: false,
        })
      );
      const side = i % 2 === 0 ? 1 : -1;
      sprite.position.set(side * (180 + rnd(i + 1) * 760), 6 + rnd(i + 2) * 70, -380 - rnd(i + 3) * 1100);
      sprite.scale.set(380 + rnd(i + 4) * 520, 100 + rnd(i + 5) * 120, 1);
      this.scene.add(sprite);
      this.clouds.push({ sprite, baseX: sprite.position.x, drift: 4 + rnd(i + 6) * 6 });
    }
  }

  _buildBillows() {
    const tex = makeSoftCloudTexture();
    this.billows = [];
    const rnd = (i) => hash(i * 5.1, i * 2.3);

    for (let i = 0; i < 6; i++) {
      const sprite = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: tex,
          transparent: true,
          depthWrite: false,
          opacity: 0.15 + rnd(i) * 0.13,
          color: 0xfff6e6,
          fog: false,
        })
      );
      const side = i % 2 === 0 ? 1 : -1;
      // 贴着云面的一团团云包：给近景一点体积，不然像一张铺开的纸
      sprite.position.set(side * (80 + rnd(i + 1) * 300), 2 + rnd(i + 2) * 26, -70 - rnd(i + 3) * 240);
      sprite.scale.set(240 + rnd(i + 4) * 260, 80 + rnd(i + 5) * 80, 1);
      this.scene.add(sprite);
      this.billows.push({ sprite, baseX: sprite.position.x, drift: 2 + rnd(i + 6) * 4 });
    }
  }

  _buildParticles() {
    const N = 700;
    const pos = new Float32Array(N * 3);
    const rnd = (k) => hash(k * 1.7, k * 9.1);

    for (let i = 0; i < N; i++) {
      pos[i * 3] = (rnd(i) - 0.5) * 520;
      pos[i * 3 + 1] = 2 + rnd(i + 1) * 130;
      // 全部留在镜头前方：粒子一旦贴到镜头前，会被 sizeAttenuation 放大成一大块光斑
      pos[i * 3 + 2] = -60 - rnd(i + 2) * 460;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));

    this.particles = new THREE.Points(
      geo,
      new THREE.PointsMaterial({
        size: 2.6,
        map: makeDotTexture(),
        color: 0xffe4c0,
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        sizeAttenuation: true,
        fog: false,
      })
    );
    this.scene.add(this.particles);
  }

  /* ---------- 交互 ---------- */

  activate() {
    this.targetYaw = 0;
    this.targetPitch = 0;
  }

  /** nx / ny：准星在屏幕上的归一化位置（0–1） */
  look(nx, ny) {
    this.targetYaw = (0.5 - nx) * 1.15;
    this.targetPitch = (0.5 - ny) * 0.5;
  }

  /** 悬停在卫星上时冻结环视，避免目标从准星下滑走 */
  holdLook() {
    this.targetYaw = this.yaw;
    this.targetPitch = this.pitch;
  }

  /* ---------- 每帧 ---------- */

  update(dt) {
    this.t += dt;

    const k = 1 - Math.exp(-dt * 5);
    this.yaw += (this.targetYaw - this.yaw) * k;
    this.pitch += (this.targetPitch - this.pitch) * k;

    // 悬浮感：轻微上下浮动 + 极慢的呼吸式偏航
    const bob = Math.sin(this.t * 0.75) * 0.22;
    this.camera.position.set(0, EYE + bob, 0);
    this.camera.rotation.x = this.pitch + Math.sin(this.t * 0.21) * 0.004;
    this.camera.rotation.y = this.yaw + Math.sin(this.t * 0.17) * 0.006;

    this.sky.position.copy(this.camera.position);

    // 云面细节由着色器逐像素生成，不需要滚动贴图

    // 风：冰晶粒子整体横移
    const p = this.particles.geometry.attributes.position;
    for (let i = 0; i < p.count; i++) {
      let x = p.getX(i) + dt * 26;
      if (x > 270) x -= 540;
      p.setX(i, x);
    }
    p.needsUpdate = true;

    // 远景云团漂移
    for (const c of this.clouds) {
      c.sprite.position.x = c.baseX + Math.sin(this.t * 0.04 + c.drift) * 26;
    }
    // 近景云包：更慢、幅度更大，像被风推着走
    for (const b of this.billows) {
      b.sprite.position.x = b.baseX + Math.sin(this.t * 0.03 + b.drift) * 18;
    }

    this.renderer.render(this.scene, this.camera);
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
  }
}
