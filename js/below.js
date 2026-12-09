import * as THREE from 'three';

/* ============================================================
   土星 · 云层之下（第 3 级 / 第 4 层）

   依据（NASA / Cassini / 热化学模型）：
     · 云层：氨冰云 1–1.5 巴 → 硫化氢铵云 3–4 巴 → 水云更深
     · 1 巴处温度 134 K（−139 °C），往下沿绝热线上行，越来越热
     · 大气 96.3% 氢 + 3.25% 氦
     · 没有固体地面：再往下是氢的流体，直到金属氢
     · Cassini/RPWS 记录到土星静电放电（SED）——大气里的闪电

   画面取“约 2 巴、氨冰云底之下”：头顶是被上方阳光照亮的云底，
   脚下是无底的暗棕色深渊，偶尔有闪电照亮云团。
   平台是人造观测站（示意），提供“脚踩实地”的立足点。
   ============================================================ */

const SUN_DIR = new THREE.Vector3(-0.42, 0.62, -0.66).normalize();
const EYE = 1.75;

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

/* ---------------- 贴图 ---------------- */

// 云底：暗棕色、拉长的絮状纹理，靠近一侧稍亮（上方透下来的光）
// 闪电 / 仪器灯的软光斑
function makeGlowTexture(inner = 'rgba(255,245,220,1)', mid = 'rgba(255,190,110,0.55)') {
  const S = 256;
  const cv = document.createElement('canvas');
  cv.width = S;
  cv.height = S;
  const ctx = cv.getContext('2d');
  const g = ctx.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  g.addColorStop(0, inner);
  g.addColorStop(0.25, mid);
  g.addColorStop(0.6, 'rgba(200,110,40,0.08)');
  g.addColorStop(1, 'rgba(160,70,20,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/* ---------------- 场景 ---------------- */

export class BelowScene {
  constructor(renderer, canvas) {
    this.renderer = renderer;
    this.canvas = canvas;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0a0708);
    this.scene.fog = new THREE.FogExp2(0x1a100a, 0.0014);

    this.camera = new THREE.PerspectiveCamera(64, 1, 0.05, 8000);
    this.camera.rotation.order = 'YXZ';
    this.camera.position.set(0, EYE, 0.4);

    this.yaw = 0;
    this.pitch = 0.02;
    this.targetYaw = 0;
    this.targetPitch = 0.02;
    this.t = 0;

    this.anchorPoints = {
      deck: new THREE.Vector3(0, 1.0, -11),
      layers: new THREE.Vector3(250, 120, -420),
      wind: new THREE.Vector3(-300, 34, -260),
      flash: new THREE.Vector3(330, -190, -760),
      nope: new THREE.Vector3(-90, -110, -520),
    };

    this._buildLights();
    this._buildCeiling();
    this._buildAbyss();
    this._buildPlatform();
    this._buildLightning();
    this._buildWind();

    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  /* ---------- 构建 ---------- */

  _buildLights() {
    // 上方云底透下来的暗光
    const up = new THREE.DirectionalLight(0xffb877, 0.55);
    up.position.set(-120, 260, -160);
    this.scene.add(up);

    const hemi = new THREE.HemisphereLight(0x3a2416, 0x04030a, 0.55);
    this.scene.add(hemi);

    const amb = new THREE.AmbientLight(0x1b1310, 0.7);
    this.scene.add(amb);

    // 平台上的仪器灯，给前景一点暖色
    this.lamp = new THREE.PointLight(0xffa850, 1.2, 20, 2);
    this.lamp.position.set(-4.3, 1.25, -4.4);
    this.scene.add(this.lamp);

    const lampSprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: makeGlowTexture(),
        color: 0xffc070,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        opacity: 0.85,
      })
    );
    lampSprite.position.copy(this.lamp.position);
    lampSprite.scale.setScalar(1.0);
    this.scene.add(lampSprite);
  }

  _buildCeiling() {
    const geo = new THREE.PlaneGeometry(3000, 3000, 1, 1);
    geo.rotateX(Math.PI / 2); // 面朝下

    /* 云底同样用程序化着色器：贴图在近处会被放大成色块 */
    const mat = new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      toneMapped: true,
      uniforms: {
        uFogColor: { value: new THREE.Color(0x1a100a) },
        uFogDensity: { value: 0.0014 },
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
          return mix(
            mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
            mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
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

        void main() {
          vec2 p = vWorld.xz;
          // 横向拉长，像被高空风吹出的条带
          vec2 q = vec2(fbm(p * 0.004), fbm(p * 0.004 + 3.7));
          float h = fbm(vec2(p.x * 0.0035, p.y * 0.016) + q * 0.9);
          float fine = fbm(vec2(p.x * 0.02, p.y * 0.09) + q * 0.4);
          float v = h * 0.72 + fine * 0.28;

          vec3 dark = vec3(0.035, 0.022, 0.014);
          vec3 warm = vec3(0.34, 0.20, 0.10);
          vec3 col = mix(dark, warm, smoothstep(0.15, 0.85, v));
          // 靠近"太阳那侧"稍亮
          col *= 0.75 + 0.55 * smoothstep(-1400.0, 900.0, p.x);

          float dist = length(vWorld - cameraPosition);
          float fog = 1.0 - exp(-uFogDensity * uFogDensity * dist * dist);
          col = mix(col, uFogColor, clamp(fog, 0.0, 1.0));

          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    });
    this.ceiling = new THREE.Mesh(geo, mat);
    this.ceiling.position.set(0, 120, -260);
    this.scene.add(this.ceiling);

    // 地平线：云底透下来的一点光，给深渊和云层一个分界
    this.horizonGlow = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: makeGlowTexture('rgba(255,214,160,0.9)', 'rgba(255,170,90,0.35)'),
        color: 0xffc98e,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        opacity: 0.16,
      })
    );
    this.horizonGlow.position.set(0, 34, -1500);
    this.horizonGlow.scale.set(2600, 340, 1);
    this.scene.add(this.horizonGlow);

    // 云底再往下一点的一层薄雾，增加"压顶"的体积（不用贴图，避免放大成色块）
    this.veil = new THREE.Mesh(
      new THREE.PlaneGeometry(2600, 2600),
      new THREE.MeshBasicMaterial({
        color: 0x2a1a10,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.22,
        depthWrite: false,
        fog: true,
      })
    );
    this.veil.rotation.x = Math.PI / 2;
    this.veil.position.set(0, 78, -280);
    this.scene.add(this.veil);
  }

  _buildAbyss() {
    // 脚下极深的暗色平面，给"没有底"一个视觉落点
    this.abyss = new THREE.Mesh(
      new THREE.PlaneGeometry(6000, 6000),
      new THREE.MeshBasicMaterial({ color: 0x0a0607, fog: true })
    );
    this.abyss.rotation.x = -Math.PI / 2;
    this.abyss.position.set(0, -420, -400);
    this.scene.add(this.abyss);
  }

  _buildPlatform() {
    this.platform = new THREE.Group();

    const deckMat = new THREE.MeshStandardMaterial({
      color: 0x23262c,
      metalness: 0.55,
      roughness: 0.55,
    });
    const deck = new THREE.Mesh(new THREE.BoxGeometry(16, 0.3, 10), deckMat);
    deck.position.set(0, 0, 0);
    this.platform.add(deck);

    // 地板格栅的暗线
    const lineMat = new THREE.MeshBasicMaterial({ color: 0x14161a, fog: true });
    for (let i = -7; i <= 7; i += 1.4) {
      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.32, 10), lineMat);
      strip.position.set(i, 0.01, 0);
      this.platform.add(strip);
    }

    const railMat = new THREE.MeshStandardMaterial({
      color: 0x2c3038,
      metalness: 0.7,
      roughness: 0.4,
    });
    const postGeo = new THREE.CylinderGeometry(0.05, 0.05, 1.15, 10);
    const frontZ = -7.4;
    for (let i = -7; i <= 7; i += 2.4) {
      const post = new THREE.Mesh(postGeo, railMat);
      post.position.set(i, 0.72, frontZ);
      this.platform.add(post);
    }
    const railGeo = new THREE.CylinderGeometry(0.055, 0.055, 15, 12);
    const rail = new THREE.Mesh(railGeo, railMat);
    rail.rotation.z = Math.PI / 2;
    rail.position.set(0, 1.22, frontZ);
    this.platform.add(rail);

    const midRail = rail.clone();
    midRail.position.y = 0.74;
    this.platform.add(midRail);

    // 侧栏杆（只做近处两根，避免画面太满）
    for (const side of [-1, 1]) {
      const sideRail = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 9, 10), railMat);
      sideRail.rotation.x = Math.PI / 2;
      sideRail.position.set(side * 7.9, 1.29, -0.5);
      this.platform.add(sideRail);
    }

    // 左侧控制台 + 一盏仪器灯
    const consoleBox = new THREE.Mesh(
      new THREE.BoxGeometry(1.1, 0.9, 0.5),
      new THREE.MeshStandardMaterial({ color: 0x22262c, metalness: 0.5, roughness: 0.6 })
    );
    consoleBox.position.set(-4.6, 0.6, -3.6);
    this.platform.add(consoleBox);

    this.scene.add(this.platform);
  }

  _buildLightning() {
    this.flashes = [];
    const tex = makeGlowTexture('rgba(255,244,220,1)', 'rgba(255,180,90,0.5)');

    const spots = [
      { x: 40, y: -170, z: -620, s: 260 },
      { x: -220, y: -230, z: -820, s: 340 },
      { x: 260, y: -260, z: -980, s: 420 },
      { x: -60, y: -300, z: -1100, s: 380 },
      { x: 150, y: -120, z: -760, s: 220 },
    ];

    for (let i = 0; i < spots.length; i++) {
      const s = spots[i];
      const sprite = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: tex,
          color: 0xffe2b0,
          transparent: true,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          opacity: 0,
        })
      );
      sprite.position.set(s.x, s.y, s.z);
      sprite.scale.set(s.s, s.s * 0.7, 1);
      this.scene.add(sprite);
      this.flashes.push({
        sprite,
        next: 0.5 + Math.random() * 2.2, // 第一轮来得快一点，进场景就能看到闪电
        life: 0,
        dur: 0.18 + Math.random() * 0.12,
        peak: 0.55 + Math.random() * 0.45,
      });
    }
  }

  _buildWind() {
    const N = 420;
    const pos = new Float32Array(N * 6); // 每条线段两个端点
    for (let i = 0; i < N; i++) {
      const x = (Math.random() - 0.5) * 900;
      const y = -120 + Math.random() * 240;
      const z = -150 - Math.random() * 900;
      const len = 6 + Math.random() * 22;
      pos[i * 6] = x;
      pos[i * 6 + 1] = y;
      pos[i * 6 + 2] = z;
      pos[i * 6 + 3] = x + len;
      pos[i * 6 + 4] = y;
      pos[i * 6 + 5] = z;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.wind = new THREE.LineSegments(
      geo,
      new THREE.LineBasicMaterial({
        color: 0xffcf9a,
        transparent: true,
        opacity: 0.16,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    this.scene.add(this.wind);
  }

  /* ---------- 交互 ---------- */

  activate() {
    this.targetYaw = 0;
    this.targetPitch = 0.06;
  }

  look(nx, ny) {
    this.targetYaw = (0.5 - nx) * 1.0;
    this.targetPitch = (0.5 - ny) * 0.44 + 0.02;
  }

  /* ---------- 每帧 ---------- */

  update(dt) {
    this.t += dt;

    const k = 1 - Math.exp(-dt * 5);
    this.yaw += (this.targetYaw - this.yaw) * k;
    this.pitch += (this.targetPitch - this.pitch) * k;

    // 平台上会有轻微晃动（悬吊结构 / 风）
    const sway = Math.sin(this.t * 0.6) * 0.012;
    this.camera.position.set(0, EYE + Math.sin(this.t * 0.9) * 0.02, 0.4);
    this.camera.rotation.x = this.pitch + Math.sin(this.t * 0.33) * 0.004;
    this.camera.rotation.y = this.yaw + sway;
    this.camera.rotation.z = Math.sin(this.t * 0.21) * 0.004;

    // 闪电：随机点亮，快速衰减
    for (const f of this.flashes) {
      f.next -= dt;
      if (f.next <= 0 && f.life <= 0) {
        f.life = f.dur;
        f.next = 2.5 + Math.random() * 7;
      }
      if (f.life > 0) {
        f.life -= dt;
        const p = Math.max(0, f.life / f.dur);
        f.sprite.material.opacity = f.peak * p * p;
      } else {
        f.sprite.material.opacity = 0;
      }
    }

    // 风：整条线段横移
    const attr = this.wind.geometry.attributes.position;
    for (let i = 0; i < attr.count; i += 2) {
      let x0 = attr.getX(i) + dt * 150;
      if (x0 > 460) x0 -= 900;
      const len = attr.getX(i + 1) - attr.getX(i);
      attr.setX(i, x0);
      attr.setX(i + 1, x0 + len);
    }
    attr.needsUpdate = true;

    // 仪器灯轻微起伏
    this.lamp.intensity = 2.2 + Math.sin(this.t * 2.1) * 0.25;

    this.renderer.render(this.scene, this.camera);
  }

  /* ---------- 投影 ---------- */

  project(key) {
    const v = this.anchorPoints[key];
    if (!v) return { visible: false, x: 0, y: 0 };

    const view = v.clone().applyMatrix4(this.camera.matrixWorldInverse);
    if (view.z > -6) return { visible: false, x: 0, y: 0 };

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
