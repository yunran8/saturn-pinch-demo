import * as THREE from 'three';

/* ============================================================
   土卫六 · 地表（悬停观察）

   数据来源：
     · NASA NSSDCA 土星卫星事实表：半径 2,575 km、轨道周期 15.945 天
     · NASA / ESA Cassini-Huygens：地表约 −179 °C、气压约 1.47 巴、
       大气 95% 氮 + 5% 甲烷；地表为水冰基岩 + 有机沙丘（托林），
       北极有液态甲烷/乙烷湖

   注意：土卫六的“土壤”不是硅酸盐，而是水冰碎块和有机颗粒。
   ============================================================ */

const SUN_DIR = new THREE.Vector3(-0.28, 0.34, -0.9).normalize();
const EYE = 1.7;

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

function fbm(x, y, oct = 5) {
  let s = 0;
  let amp = 0.5;
  let f = 1;
  for (let i = 0; i < oct; i++) {
    s += amp * noise2(x * f, y * f);
    f *= 2.03;
    amp *= 0.5;
  }
  return s;
}

/* ---------------- 贴图 ---------------- */

// 冰砾地面：深灰底 + 浅色圆砾，Huygens 着陆点的观感
function makeSoftTexture() {
  const S = 256;
  const cv = document.createElement('canvas');
  cv.width = S;
  cv.height = S;
  const ctx = cv.getContext('2d');
  const g = ctx.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  g.addColorStop(0, 'rgba(255,214,160,0.85)');
  g.addColorStop(0.5, 'rgba(240,170,110,0.35)');
  g.addColorStop(1, 'rgba(200,120,60,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);
  return new THREE.CanvasTexture(cv);
}

/* ---------------- 场景 ---------------- */

export class TitanScene {
  constructor(renderer, canvas) {
    this.renderer = renderer;
    this.canvas = canvas;

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(0xa86a3c, 0.02);

    this.camera = new THREE.PerspectiveCamera(64, 1, 0.1, 6000);
    this.camera.rotation.order = 'YXZ';
    this.camera.position.set(0, EYE, 0);
    this.camera.rotation.x = -0.02;

    this.yaw = 0;
    this.pitch = -0.02;
    this.targetYaw = 0;
    this.targetPitch = -0.02;
    this.t = 0;

    this.anchorPoints = {
      haze: new THREE.Vector3(-180, 260, -900),
      dune: new THREE.Vector3(-320, 8, -420),
      lake: new THREE.Vector3(300, -4, -700),
      ground: new THREE.Vector3(60, 0.2, -60),
      temp: new THREE.Vector3(-120, 60, -300),
    };

    this._buildSky();
    this._buildLights();
    this._buildGround();
    this._buildDunes();
    this._buildLake();
    this._buildHaze();

    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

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

          // 土卫六的雾霭大气：整体橙褐色，越靠地平线越亮
          vec3 zenith = vec3(0.30, 0.16, 0.08);
          vec3 upper  = vec3(0.55, 0.30, 0.14);
          vec3 horizon = vec3(0.82, 0.50, 0.24);
          vec3 below  = vec3(0.52, 0.30, 0.15);

          vec3 col = mix(horizon, upper, smoothstep(0.0, 0.3, h));
          col = mix(col, zenith, smoothstep(0.25, 0.85, h));
          col = mix(below, col, smoothstep(-0.2, 0.01, h));

          float sd = max(dot(d, normalize(uSun)), 0.0);
          col += vec3(1.0, 0.85, 0.6) * pow(sd, 220.0) * 1.6;
          col += vec3(0.9, 0.5, 0.22) * pow(sd, 6.0) * 0.18;

          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    });

    this.sky = new THREE.Mesh(new THREE.SphereGeometry(2800, 48, 32), this.skyMat);
    this.sky.frustumCulled = false;
    this.scene.add(this.sky);
  }

  _buildLights() {
    // 土卫六太阳光很弱（约地球的 1/100），但大气散射把地面照成橙色
    const sun = new THREE.DirectionalLight(0xffc48a, 1.1);
    sun.position.copy(SUN_DIR).multiplyScalar(600);
    this.scene.add(sun);

    const hemi = new THREE.HemisphereLight(0xc98a4e, 0x3a2a1c, 0.9);
    this.scene.add(hemi);

    const amb = new THREE.AmbientLight(0x5a3a20, 0.7);
    this.scene.add(amb);
  }

  _buildGround() {
    const geo = new THREE.PlaneGeometry(1600, 1600, 140, 140);
    geo.rotateX(-Math.PI / 2);

    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      // 极平缓的起伏，冰砾平原
      pos.setY(i, (fbm(x * 0.01 + 3.3, z * 0.01 + 7.7, 4) - 0.5) * 2.4);
    }
    geo.computeVertexNormals();

    /* 地面同样改成程序化着色器：冰砾 + 有机颗粒逐像素生成，近处不会糊成色块 */
    const mat = new THREE.ShaderMaterial({
      toneMapped: true,
      uniforms: {
        uSun: { value: SUN_DIR.clone() },
        uFogColor: { value: new THREE.Color(0xa86a3c) },
        uFogDensity: { value: 0.02 },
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

        float hgt(vec2 p) {
          float base = fbm(p * 0.05);
          float grain = noise(p * 2.4) * 0.5 + noise(p * 5.1) * 0.5;
          return base * 0.78 + grain * 0.22;
        }

        void main() {
          vec2 p = vWorld.xz;
          float h = hgt(p);
          float e = 0.08;
          float hx = hgt(p + vec2(e, 0.0));
          float hz = hgt(p + vec2(0.0, e));
          vec3 n = normalize(vec3(-(hx - h) / e * 0.35, 1.0, -(hz - h) / e * 0.35));

          float dist = length(vWorld - cameraPosition);
          // 冰砾：高频噪声越过阈值的部分打成浅色颗粒；远处淡出，避免闪烁
          float nearFade = 1.0 - smoothstep(40.0, 140.0, dist);
          float pebble = smoothstep(0.68, 0.78, noise(p * 3.4) * 0.55 + noise(p * 7.5) * 0.45) * nearFade;

          vec3 soil = mix(vec3(0.10, 0.065, 0.045), vec3(0.22, 0.145, 0.095), h);
          vec3 ice = vec3(0.60, 0.55, 0.48);
          vec3 albedo = mix(soil, ice, pebble * 0.72);

          vec3 L = normalize(uSun);
          float diff = clamp(dot(n, L), 0.0, 1.0);
          vec3 col = albedo * (0.45 + 0.75 * diff);
          // 橙色大气给地面染的暖色
          col *= vec3(1.10, 0.86, 0.62);

          float fog = 1.0 - exp(-uFogDensity * uFogDensity * dist * dist);
          col = mix(col, uFogColor, clamp(fog, 0.0, 1.0));

          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    });

    this.ground = new THREE.Mesh(geo, mat);
    this.ground.position.y = -0.05;
    this.scene.add(this.ground);

    // 近处的冰砾：给地面一点真实的尺度感
    const rnd = (i) => hash(i * 3.7, i * 1.9);
    const pebbleMat = new THREE.MeshStandardMaterial({ color: 0xd6c8b2, roughness: 0.9 });
    const pebbleGeo = new THREE.SphereGeometry(1, 8, 6);
    this.pebbles = new THREE.Group();
    for (let i = 0; i < 90; i++) {
      const p = new THREE.Mesh(pebbleGeo, pebbleMat);
      const r = 0.05 + rnd(i) * 0.16;
      p.scale.set(r, r * 0.6, r * 1.1);
      p.position.set((rnd(i + 1) - 0.5) * 26, r * 0.5, -4 - rnd(i + 2) * 40);
      p.rotation.y = rnd(i + 3) * Math.PI;
      this.pebbles.add(p);
    }
    this.scene.add(this.pebbles);
  }

  _buildDunes() {
    // 赤道沙丘：有机颗粒堆成的长条脊
    this.dunes = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({ color: 0x4a3524, roughness: 1 });
    const rnd = (i) => hash(i * 5.3, i * 2.1);

    for (let i = 0; i < 5; i++) {
      const geo = new THREE.SphereGeometry(1, 24, 12);
      const d = new THREE.Mesh(geo, mat);
      d.scale.set(60 + rnd(i) * 80, 6 + rnd(i + 1) * 5, 18 + rnd(i + 2) * 20);
      d.position.set(-380 + rnd(i + 3) * 220, -2, -320 - rnd(i + 4) * 260);
      d.rotation.y = rnd(i + 5) * 0.6;
      this.dunes.add(d);
    }
    this.scene.add(this.dunes);
  }

  _buildLake() {
    // 远处一片液态甲烷/乙烷湖：暗、平、反光
    const geo = new THREE.PlaneGeometry(520, 260);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshStandardMaterial({
      color: 0x1c1a17,
      roughness: 0.18,
      metalness: 0.25,
    });
    this.lake = new THREE.Mesh(geo, mat);
    this.lake.position.set(330, -1.2, -720);
    this.scene.add(this.lake);

    // 湖面上一层薄雾，边缘不会太硬
    const haze = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: makeSoftTexture(),
        color: 0xd08a50,
        transparent: true,
        opacity: 0.5,
        depthWrite: false,
      })
    );
    haze.position.set(330, 2, -700);
    haze.scale.set(700, 160, 1);
    this.scene.add(haze);
  }

  _buildHaze() {
    const tex = makeSoftTexture();
    this.hazeSprites = [];
    const rnd = (i) => hash(i * 7.1, i * 4.3);
    for (let i = 0; i < 5; i++) {
      const s = new THREE.Sprite(
        new THREE.SpriteMaterial({ map: tex, color: 0xc47a44, transparent: true, opacity: 0.22, depthWrite: false })
      );
      s.position.set((rnd(i) - 0.5) * 700, 20 + rnd(i + 1) * 60, -300 - rnd(i + 2) * 500);
      s.scale.set(360 + rnd(i + 3) * 300, 90 + rnd(i + 4) * 60, 1);
      this.scene.add(s);
      this.hazeSprites.push({ s, baseX: s.position.x, d: 2 + rnd(i + 5) * 3 });
    }
  }

  activate() {
    this.targetYaw = 0;
    this.targetPitch = -0.02;
  }

  look(nx, ny) {
    this.targetYaw = (0.5 - nx) * 1.1;
    this.targetPitch = (0.5 - ny) * 0.4 - 0.02;
  }

  update(dt) {
    this.t += dt;

    const k = 1 - Math.exp(-dt * 5);
    this.yaw += (this.targetYaw - this.yaw) * k;
    this.pitch += (this.targetPitch - this.pitch) * k;

    this.camera.position.set(0, EYE + Math.sin(this.t * 0.8) * 0.03, 0);
    this.camera.rotation.x = this.pitch + Math.sin(this.t * 0.27) * 0.004;
    this.camera.rotation.y = this.yaw + Math.sin(this.t * 0.19) * 0.005;

    this.sky.position.copy(this.camera.position);

    for (const h of this.hazeSprites) {
      h.s.position.x = h.baseX + Math.sin(this.t * 0.05 + h.d) * 14;
    }

    this.renderer.render(this.scene, this.camera);
  }

  project(key) {
    const v = this.anchorPoints[key];
    if (!v) return { visible: false, x: 0, y: 0 };

    const view = v.clone().applyMatrix4(this.camera.matrixWorldInverse);
    if (view.z > -5) return { visible: false, x: 0, y: 0 };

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
