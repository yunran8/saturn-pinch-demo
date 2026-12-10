import * as THREE from 'three';

/* ============================================================
   水星表面贴图：在 CPU 上合成「反照率 + 法线」两张等距圆柱投影图

   为什么改成贴图（这是本轮的一个决定变更，理由要记住）：
     在球面着色器里直接铺坑（js/mercury.js 前几版试过）有两个绕不过去的限制：
       1) 一帧最多算几百个坑 —— 真实水星表面是"被坑填满"的，几百个坑只能得到
          稀疏的几个"大圆盘"，一眼就是盖章。
       2) 坑缘的明暗只能靠屏幕空间导数去凑，坑缘会变成一圈刻线。
     改成离线合成之后，坑可以画几千个（含 1–2 像素的小坑），坑缘是真正算出来的
     高度断面，法线是真梯度，不会再出现刻线感。

   分辨率：2048×1024。近景里星体在 1600×900 上占 ~390 像素，
   半球对应 1024 个纹素 —— 约 2.6 倍过采样，够用且不爆显存。
   经度方向是精确环绕的（跨接缝的坑画两遍），所以用 RepeatWrapping 不会露缝。
   ============================================================ */

const R_KM = 2440.5;

/* 均匀球面取点：纬度按 asin 均匀采样 */
function randSphere(rnd) {
  const u = rnd() * 2 - 1;
  const phi = rnd() * Math.PI * 2;
  const s = Math.sqrt(Math.max(0, 1 - u * u));
  return { x: Math.cos(phi) * s, y: u, z: Math.sin(phi) * s };
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* 2D 值噪声（只用来做低频斑驳，不需要高质量） */
function hash2(x, y) {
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
  const a = hash2(xi, yi);
  const b = hash2(xi + 1, yi);
  const c = hash2(xi, yi + 1);
  const d = hash2(xi + 1, yi + 1);
  return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
}
function fbm2(x, y, oct = 4) {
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

/**
 * 合成水星表面。
 * @param {object} opts { size, seed, craterCount }
 * @returns {{ albedo: THREE.DataTexture, normal: THREE.DataTexture, height: Float32Array, stats: object }}
 */
export function buildMercuryMaps(opts = {}) {
  const W = opts.size ?? 2048;
  const H = W / 2;
  const rnd = mulberry32(opts.seed ?? 20261210);
  const craterCount = opts.craterCount ?? 3200;

  const height = new Float32Array(W * H); // 单位 km
  const albedo = new Float32Array(W * H * 3); // 线性 0–1
  const plainsMask = new Float32Array(W * H); // 1 = 平滑平原（火山泛滥平原）
  const pxPerKm = W / (2 * Math.PI * R_KM);
  const kmPerPx = 1 / pxPerKm;

  /* ---------- 1. 底：低频地形 + 斑驳反照率 ---------- */
  for (let y = 0; y < H; y++) {
    const lat = ((y + 0.5) / H - 0.5) * Math.PI; // 第 0 行 = 南极（贴图 v=0 在南，和球面 UV 一致）
    for (let x = 0; x < W; x++) {
      const ix = y * W + x;
      const lon = ((x + 0.5) / W) * Math.PI * 2 - Math.PI;
      // 球面坐标 → 三维，噪声在三维上取样，两极不会挤压
      const cx = Math.cos(lat) * Math.cos(lon);
      const cy = Math.sin(lat);
      const cz = Math.cos(lat) * Math.sin(lon);
      const n1 = fbm2(cx * 2.6 + 11, cz * 2.6 + cy * 2.6, 4);
      const n2 = fbm2(cx * 7.5 + 31, cz * 7.5 + cy * 7.5, 3);
      height[ix] = (n1 - 0.5) * 3.4 + (n2 - 0.5) * 0.9;

      // 平滑平原：水星有大片火山泛滥平原，坑少、更暗（卡洛里盆地内部就是典型）
      const pm = fbm2(cx * 1.9 + 5.5, cz * 1.9 + cy * 1.9, 3);
      plainsMask[ix] = Math.max(0, Math.min(1, (pm - 0.46) * 3.6));

      const base = 0.150 + (n1 - 0.5) * 0.075 + (n2 - 0.5) * 0.03;
      const dim = 1 - 0.22 * plainsMask[ix];
      // 轻微暖色：水星的灰带一点褐
      albedo[ix * 3] = base * 1.03 * dim;
      albedo[ix * 3 + 1] = base * dim;
      albedo[ix * 3 + 2] = base * 0.95 * dim;
    }
  }

  /* ---------- 2. 坑：按半径从大到小叠（大的先画，小的压在上面） ---------- */
  const craters = [];
  for (let i = 0; i < craterCount; i++) {
    const p = randSphere(rnd);
    // 平原里的坑要稀疏：先在这里筛掉大部分
    const lat0 = Math.asin(Math.max(-1, Math.min(1, p.y)));
    const lon0 = Math.atan2(p.z, p.x);
    const py0 = Math.round((0.5 - lat0 / Math.PI) * H - 0.5);
    const px0 = Math.round(((lon0 + Math.PI) / (Math.PI * 2)) * W - 0.5);
    const pl =
      plainsMask[Math.max(0, Math.min(H - 1, py0)) * W + ((px0 % W) + W) % W] ?? 0;
    if (pl > 0.55 && rnd() < 0.85) continue;

    // 半径分布：绝大多数小坑，少量大坑（6 km 到 ~330 km）
    const rKm = 6 + Math.pow(rnd(), 3.4) * 330;
    craters.push({
      ...p,
      rKm,
      depthRatio: Math.min(0.34, Math.max(0.07, 0.34 - 0.00042 * rKm)),
      rimRatio: 0.035 + rnd() * 0.038,
      fresh: rnd() < 0.18 ? 0.6 + rnd() * 0.4 : 0,
      floorDark: 0.4 + rnd() * 0.5,
      ellipse: 0.80 + rnd() * 0.20,
      rot: rnd() * Math.PI,
      tone: 0.88 + rnd() * 0.24,
    });
  }
  craters.sort((a, b) => b.rKm - a.rKm);

  const latOf = (y) => ((y + 0.5) / H - 0.5) * Math.PI;

  function paint(x0, y0, cr) {
    const rPx = cr.rKm * pxPerKm;
    if (rPx < 0.7) return;
    const lat = latOf(y0);
    const cosLat = Math.max(0.08, Math.cos(lat));
    // 等距圆柱投影里，经度方向要按 cos(lat) 压缩，球上的圆才不会被拉成椭圆
    const rxPx = rPx / cosLat;
    const ryPx = rPx;
    const xSpan = Math.ceil(rxPx * 1.9);
    const ySpan = Math.ceil(ryPx * 1.9);
    const ca = Math.cos(cr.rot);
    const sa = Math.sin(cr.rot);
    const depthKm = cr.depthRatio * cr.rKm;
    const rimKm = cr.rimRatio * cr.rKm;

    for (let dy = -ySpan; dy <= ySpan; dy++) {
      const y = y0 + dy;
      if (y < 0 || y >= H) continue;
      for (let dx = -xSpan; dx <= xSpan; dx++) {
        // 经度环绕
        let x = (x0 + dx) % W;
        if (x < 0) x += W;

        const u = dx / rxPx;
        const v = dy / ryPx;
        // 椭圆 + 朝向
        const eu = u * ca - v * sa;
        const ev = (u * sa + v * ca) / cr.ellipse;
        const d = Math.sqrt(eu * eu + ev * ev);
        if (d > 1.55) continue;

        const ix = y * W + x;
        // 平滑平原里坑被"填"掉大半：高度起伏和坑缘都压下去
        const att = 1 - 0.72 * plainsMask[ix];

        // 高度：圆底碗 + 宽坑缘（坑缘在 d≈1 处最高，外侧 1.4 处衰减完）
        let h = 0;
        if (d < 1) h -= depthKm * Math.pow(1 - d * d, 1.25) * att;
        const rimT = (d - 1.0) / 0.34;
        h += rimKm * Math.exp(-rimT * rimT) * att;
        if (h < 0) height[ix] = Math.min(height[ix], height[ix] * 0.35 + h);
        else height[ix] = Math.max(height[ix], height[ix] * 0.55 + h);

        // 反照率：坑底压暗、新鲜坑的坑缘提亮、每个坑自带一点色调差
        let k = 1;
        if (d < 1) k *= 1 - 0.30 * cr.floorDark * (1 - d * d) * att;
        const bright = cr.fresh * Math.exp(-rimT * rimT * 0.6) * att;
        k *= 1 + 0.50 * bright;
        k *= 1 + (cr.tone - 1) * (1 - Math.min(1, d * d));

        albedo[ix * 3] *= k * 1.005;
        albedo[ix * 3 + 1] *= k;
        albedo[ix * 3 + 2] *= k * 0.995;
      }
    }
  }

  /* 新鲜大坑的放射状亮纹：水星/月球最有辨识度的反照率特征之一。
     只给最大的若干个"年轻"坑画，画多了整颗球会变花。 */
  function paintRays(cr, rays = 16) {
    const rPx = cr.rKm * pxPerKm;
    if (rPx < 8) return;
    const lat = Math.asin(Math.max(-1, Math.min(1, cr.y)));
    const lon = Math.atan2(cr.z, cr.x);
    const y0 = Math.round((0.5 - lat / Math.PI) * H - 0.5);
    const x0 = Math.round(((lon + Math.PI) / (Math.PI * 2)) * W - 0.5);
    const cosLat = Math.max(0.08, Math.cos(latOf(y0)));
    const rxPx = rPx / cosLat;
    const reach = 3.4;
    const xSpan = Math.ceil(rxPx * reach);
    const ySpan = Math.ceil(rPx * reach);
    const phase = cr.rot * 3.0;

    for (let dy = -ySpan; dy <= ySpan; dy++) {
      const y = y0 + dy;
      if (y < 0 || y >= H) continue;
      for (let dx = -xSpan; dx <= xSpan; dx++) {
        let x = (x0 + dx) % W;
        if (x < 0) x += W;
        const u = dx / rxPx;
        const v = dy / rPx;
        const d = Math.sqrt(u * u + v * v);
        if (d < 0.95 || d > reach) continue;
        const ang = Math.atan2(v, u);
        // 若干条窄亮纹，随半径衰减
        const stripe = Math.pow(Math.max(0, Math.cos(ang * rays * 0.5 + phase)), 24);
        const fall = Math.exp(-(d - 0.95) * 1.15);
        const add = 0.16 * stripe * fall;
        if (add < 0.002) continue;
        const ix = y * W + x;
        albedo[ix * 3] += add * 1.02;
        albedo[ix * 3 + 1] += add;
        albedo[ix * 3 + 2] += add * 0.97;
      }
    }
  }

  const t0 = Date.now();
  for (const cr of craters) {
    // 球面方向 → 像素坐标
    const lat = Math.asin(Math.max(-1, Math.min(1, cr.y)));
    const lon = Math.atan2(cr.z, cr.x);
    const y0 = Math.round(((0.5 - lat / Math.PI) * H - 0.5));
    const x0 = Math.round((((lon + Math.PI) / (Math.PI * 2)) * W - 0.5));
    paint(x0, y0, cr);
  }
  // 只给最大的几颗"年轻坑"画亮纹
  const freshBig = craters.filter((c) => c.fresh > 0.5).slice(0, 10);
  for (const cr of freshBig) {
    const lat = Math.asin(Math.max(-1, Math.min(1, cr.y)));
    const lon = Math.atan2(cr.z, cr.x);
    const y0 = Math.round(((0.5 - lat / Math.PI) * H - 0.5));
    const x0 = Math.round((((lon + Math.PI) / (Math.PI * 2)) * W - 0.5));
    paintRays(cr);
  }
  const craterMs = Date.now() - t0;

  /* ---------- 3. 反照率收尾：暗色平原 + 亮纹 ---------- */
  for (let y = 0; y < H; y++) {
    const lat = latOf(y);
    for (let x = 0; x < W; x++) {
      const ix = y * W + x;
      const lon = ((x + 0.5) / W) * Math.PI * 2 - Math.PI;
      const cx = Math.cos(lat) * Math.cos(lon);
      const cy = Math.sin(lat);
      const cz = Math.cos(lat) * Math.sin(lon);
      // 大片暗区（类似水星的"暗色平原"）
      const dark = fbm2(cx * 3.1 + 71, cz * 3.1 + cy * 3.1, 3);
      const m = 1 - 0.22 * Math.max(0, Math.min(1, (dark - 0.45) * 3.2));
      albedo[ix * 3] *= m;
      albedo[ix * 3 + 1] *= m;
      albedo[ix * 3 + 2] *= m;
    }
  }

  /* ---------- 4. 高度 → 法线 ---------- */
  const normal = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++) {
    // 第 0 行 = 南极，所以 y+1 是「北」、y−1 是「南」
    const yN = Math.min(H - 1, y + 1);
    const yS = Math.max(0, y - 1);
    const lat = latOf(y);
    const cosLat = Math.max(0.08, Math.cos(lat));
    for (let x = 0; x < W; x++) {
      const xl = (x - 1 + W) % W;
      const xr = (x + 1) % W;
      const hl = height[y * W + xl];
      const hr = height[y * W + xr];
      const hN = height[yN * W + x];
      const hS = height[yS * W + x];

      // 坡度 = Δh / Δkm。经度方向一个像素跨 cos(lat)·kmPerPx 公里，
      // 纬度方向就是 kmPerPx —— 这一步不做，两极附近的法线会整片歪掉。
      const slopeEast = (hr - hl) / (2 * kmPerPx * cosLat);
      const slopeNorth = (hN - hS) / (2 * kmPerPx);

      let nx = -slopeEast;
      let ny = -slopeNorth;
      let nz = 1;
      const len = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
      nx /= len;
      ny /= len;
      nz /= len;
      const ix = (y * W + x) * 4;
      normal[ix] = Math.round((nx * 0.5 + 0.5) * 255);
      normal[ix + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      normal[ix + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      normal[ix + 3] = 255;
    }
  }

  /* ---------- 5. 打包成贴图 ---------- */
  const albedoData = new Uint8Array(W * H * 4);
  for (let i = 0; i < W * H; i++) {
    albedoData[i * 4] = Math.min(255, Math.round(albedo[i * 3] * 255));
    albedoData[i * 4 + 1] = Math.min(255, Math.round(albedo[i * 3 + 1] * 255));
    albedoData[i * 4 + 2] = Math.min(255, Math.round(albedo[i * 3 + 2] * 255));
    albedoData[i * 4 + 3] = 255;
  }

  const albedoTex = new THREE.DataTexture(albedoData, W, H, THREE.RGBAFormat);
  albedoTex.wrapS = THREE.RepeatWrapping;
  albedoTex.wrapT = THREE.ClampToEdgeWrapping;
  albedoTex.magFilter = THREE.LinearFilter;
  albedoTex.minFilter = THREE.LinearMipmapLinearFilter;
  albedoTex.generateMipmaps = true;
  albedoTex.needsUpdate = true;

  const normalTex = new THREE.DataTexture(normal, W, H, THREE.RGBAFormat);
  normalTex.wrapS = THREE.RepeatWrapping;
  normalTex.wrapT = THREE.ClampToEdgeWrapping;
  normalTex.magFilter = THREE.LinearFilter;
  normalTex.minFilter = THREE.LinearMipmapLinearFilter;
  normalTex.generateMipmaps = true;
  normalTex.needsUpdate = true;

  return {
    albedo: albedoTex,
    normal: normalTex,
    height,
    stats: { W, H, craters: craters.length, craterMs },
  };
}
