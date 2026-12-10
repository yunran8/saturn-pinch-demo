/* ============================================================
   行星表面贴图合成 —— 纯计算部分（不依赖 three，可以直接放进 Web Worker）

   输出两张同尺寸的 8 位数组：
     · albedo：线性反照率（不是 sRGB，着色器里直接当 albedo 用）
     · normal：切空间法线（由 km 高度场算真梯度）

   两种地貌：
     rocky  —— 岩石星：撞击坑 + 极冠 + 大构造（峡谷 / 火山）
     clouds —— 有厚大气的星：纬向云带 + 湍流 + 风暴斑

   为什么放在 CPU 上算：球面着色器里最多算几百个坑，只能得到稀疏的大圆盘、
   坑缘还会变成刻线；放到 CPU 上可以铺几千个坑、多层湍流，法线是真高度梯度。
   代价是一次合成 0.5–2 秒，所以必须放到 Worker 里，别卡主线程。
   ============================================================ */

const D2R = Math.PI / 180;

/* 均匀球面取点 */
function randSphere(rnd) {
  const u = rnd() * 2 - 1;
  const phi = rnd() * Math.PI * 2;
  const s = Math.sqrt(Math.max(0, 1 - u * u));
  return { x: Math.cos(phi) * s, y: u, z: Math.sin(phi) * s };
}

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* 2D 值噪声
   哈希不用 Math.sin：每个格点一次 sin 在 4096 的图上要跑几千万次，
   实测 2048 的贴图光哈希就要 2 秒多。换成整数哈希后快了 4 倍以上。 */
function hash2(x, y) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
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

/* '#rrggbb' → 线性 [r,g,b]（不依赖 three） */
function toLinear(hex) {
  const n = parseInt(hex.slice(1), 16);
  const s = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => v / 255);
  return s.map((c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)));
}
function mix3(a, b, t) {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}
function mul3(a, k) {
  return [a[0] * k, a[1] * k, a[2] * k];
}
function smoothstepJs(a, b, x) {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

/* ------------------------------------------------------------
   岩石星：撞击坑
   ------------------------------------------------------------ */

function paintCraters(o) {
  const { W, H, height, albedo, plainsMask, pxPerKm, latOf, craters } = o;

  function paint(x0, y0, cr) {
    const rPx = cr.rKm * pxPerKm;
    if (rPx < 0.7) return;
    const lat = latOf(y0);
    const cosLat = Math.max(0.08, Math.cos(lat));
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
        let x = (x0 + dx) % W;
        if (x < 0) x += W;

        const u = dx / rxPx;
        const v = dy / ryPx;
        const eu = u * ca - v * sa;
        const ev = (u * sa + v * ca) / cr.ellipse;
        const d = Math.sqrt(eu * eu + ev * ev);
        if (d > 1.55) continue;

        const ix = y * W + x;
        const att = 1 - 0.72 * plainsMask[ix];

        let h = 0;
        if (d < 1) h -= depthKm * Math.pow(1 - d * d, 1.25) * att;
        const rimT = (d - 1.0) / 0.34;
        h += rimKm * Math.exp(-rimT * rimT) * att;
        if (h < 0) height[ix] = Math.min(height[ix], height[ix] * 0.35 + h);
        else height[ix] = Math.max(height[ix], height[ix] * 0.55 + h);

        let k = 1;
        if (d < 1) k *= 1 - 0.30 * cr.floorDark * (1 - d * d) * att;
        const bright = cr.fresh * Math.exp(-rimT * rimT * 0.6) * att;
        k *= 1 + 0.5 * bright;
        k *= 1 + (cr.tone - 1) * (1 - Math.min(1, d * d));

        albedo[ix * 3] *= k * 1.005;
        albedo[ix * 3 + 1] *= k;
        albedo[ix * 3 + 2] *= k * 0.995;
      }
    }
  }

  for (const cr of craters) {
    const lat = Math.asin(Math.max(-1, Math.min(1, cr.y)));
    const lon = Math.atan2(cr.z, cr.x);
    const y0 = Math.round((0.5 - lat / Math.PI) * H - 0.5);
    const x0 = Math.round(((lon + Math.PI) / (Math.PI * 2)) * W - 0.5);
    paint(x0, y0, cr);
  }

  const freshBig = craters.filter((c) => c.fresh > 0.5).slice(0, 10);
  for (const cr of freshBig) paintRays({ ...o, cr });
}

function paintRays(o) {
  const { W, H, albedo, pxPerKm, latOf, cr, rays = 16 } = o;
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

/* ------------------------------------------------------------
   ／气态星：纬向云带 + 风暴斑
   ------------------------------------------------------------ */

function paintBands(o) {
  const { W, H, height, albedo, latOf, cfg, rKm } = o;
  const stops = cfg.bands.map((b) => ({ t: b.t, col: toLinear(b.color) }));
  const sample = (v) => {
    for (let i = 0; i < stops.length - 1; i++) {
      const a = stops[i];
      const b = stops[i + 1];
      if (v >= a.t && v <= b.t) {
        const k = (v - a.t) / Math.max(1e-6, b.t - a.t);
        return mix3(a.col, b.col, k);
      }
    }
    return v < stops[0].t ? stops[0].col : stops[stops.length - 1].col;
  };

  const turbScale = cfg.turbScale ?? 3.2;
  const turbAmp = cfg.turbAmp ?? 0.045;
  const streak = cfg.streak ?? 0.5;
  const hAmp = rKm * (cfg.relief ?? 0.0012);

  for (let y = 0; y < H; y++) {
    const lat = latOf(y);
    for (let x = 0; x < W; x++) {
      const ix = y * W + x;
      const lon = ((x + 0.5) / W) * Math.PI * 2 - Math.PI;
      const cx = Math.cos(lat) * Math.cos(lon);
      const cy = Math.sin(lat);
      const cz = Math.cos(lat) * Math.sin(lon);

      const t1 = fbm2(cx * turbScale + 11, cy * turbScale + cz * turbScale, 4) - 0.5;
      const t2 = fbm2(lon * 9.0 + 3, lat * 26.0, 3) - 0.5;
      // 纬度归一化必须用 lat 本身（线性），用 sin(lat) 会把云带全挤到极点附近
      const v = 0.5 - lat / Math.PI;

      let col = sample(Math.max(0, Math.min(1, v + t1 * turbAmp + t2 * 0.014)));
      const fine = fbm2(lon * 7.0, lat * 48.0, 3) - 0.5;
      const fine2 = fbm2(lon * 18.0 + 7, lat * 120.0, 2) - 0.5;
      const mottle = fbm2(lon * 3.5 + 13, lat * 26.0, 3) - 0.5;
      col = mul3(col, 1 + fine * streak + fine2 * streak * 0.45 + mottle * 0.1);

      /* 风暴斑：用"(纬度差, 经度差×cos纬度)"的椭圆距离，
         而不是 3D 弦长 + 压扁系数（后者会切出一条直边，出来是个方块）。 */
      for (const sp of cfg.spots ?? []) {
        const slat = sp.lat * D2R;
        const dLat = lat - slat;
        let dLon = lon - sp.lon * D2R;
        if (dLon > Math.PI) dLon -= Math.PI * 2;
        if (dLon < -Math.PI) dLon += Math.PI * 2;
        const dLonS = dLon * Math.cos(slat);
        const rr = sp.r * D2R;
        const e = (dLat / (rr * 0.62)) ** 2 + (dLonS / (rr * 1.15)) ** 2;
        const m = Math.max(0, 1 - e);
        if (m <= 0) continue;
        const k = Math.pow(m, 1.6) * (sp.strength ?? 1);
        const rim = Math.max(0, 1 - Math.abs(1 - m * 2.6));
        col = mix3(col, mul3(toLinear(sp.color), 1 - 0.35 * rim), Math.min(1, k * 0.9));
      }

      const pole = smoothstepJs(0.62, 1.0, Math.abs(Math.sin(lat)));
      col = mix3(col, mul3(col, cfg.poleDark ?? 0.72), pole * 0.55);

      albedo[ix * 3] = col[0];
      albedo[ix * 3 + 1] = col[1];
      albedo[ix * 3 + 2] = col[2];

      height[ix] = t1 * hAmp + fine * hAmp * 0.35;
    }
  }
}

/* ------------------------------------------------------------
   大构造（火星的峡谷 / 火山）
   ------------------------------------------------------------ */

function paintFeatures(o) {
  const { W, H, height, albedo, latOf, cfg } = o;

  for (const f of cfg.features ?? []) {
    if (f.type === 'canyon') {
      const halfW = f.widthDeg * 0.5;
      for (let y = 0; y < H; y++) {
        const latDeg = (latOf(y) * 180) / Math.PI;
        const dLat = latDeg - f.latDeg;
        if (Math.abs(dLat) > halfW * 2.2) continue;
        for (let x = 0; x < W; x++) {
          const lonDeg = ((x + 0.5) / W) * 360 - 180;
          if (lonDeg < f.lon0 || lonDeg > f.lon1) continue;
          const t = (lonDeg - f.lon0) / (f.lon1 - f.lon0);
          const w = halfW * (0.55 + 0.45 * Math.sin(t * Math.PI));
          const k = 1 - Math.min(1, Math.abs(dLat) / Math.max(0.5, w));
          if (k <= 0) continue;
          const ix = y * W + x;
          height[ix] -= f.depthKm * k * k;
          albedo[ix * 3] *= 1 - 0.35 * k;
          albedo[ix * 3 + 1] *= 1 - 0.38 * k;
          albedo[ix * 3 + 2] *= 1 - 0.4 * k;
        }
      }
    } else if (f.type === 'volcano') {
      const cx = Math.cos(f.latDeg * D2R) * Math.cos(f.lonDeg * D2R);
      const cy = Math.sin(f.latDeg * D2R);
      const cz = Math.cos(f.latDeg * D2R) * Math.sin(f.lonDeg * D2R);
      const rr = f.rDeg * D2R;
      for (let y = 0; y < H; y++) {
        const lat = latOf(y);
        for (let x = 0; x < W; x++) {
          const lon = ((x + 0.5) / W) * Math.PI * 2 - Math.PI;
          const px = Math.cos(lat) * Math.cos(lon);
          const py = Math.sin(lat);
          const pz = Math.cos(lat) * Math.sin(lon);
          const dd = Math.sqrt((px - cx) ** 2 + (py - cy) ** 2 + (pz - cz) ** 2) / rr;
          if (dd > 1.4) continue;
          const ix = y * W + x;
          height[ix] += Math.max(0, 1 - dd * dd) * f.heightKm;
          if (dd < 0.16) height[ix] -= f.heightKm * 0.55;
          const bright = smoothstepJs(0.12, 0.42, dd) * (1 - smoothstepJs(0.75, 1.15, dd));
          albedo[ix * 3] *= 1 + 0.16 * bright;
          albedo[ix * 3 + 1] *= 1 + 0.15 * bright;
          albedo[ix * 3 + 2] *= 1 + 0.13 * bright;
        }
      }
    }
  }
}

/* ------------------------------------------------------------
   主入口
   ------------------------------------------------------------ */

/**
 * 合成表面两张数组。
 * @param {object} cfg kind / size / seed / rKm + 地貌参数
 * @returns {{ albedo: Uint8Array, normal: Uint8Array, W: number, H: number, stats: object }}
 */
export function buildSurfaceArrays(cfg) {
  const W = cfg.size ?? 2048;
  const H = W / 2;
  const rnd = mulberry32(cfg.seed ?? 20261210);
  const rKm = cfg.rKm ?? 2440.5;
  const t0 = Date.now();

  const height = new Float32Array(W * H);
  const albedo = new Float32Array(W * H * 3);
  const plainsMask = new Float32Array(W * H);
  const pxPerKm = W / (2 * Math.PI * rKm);
  const kmPerPx = 1 / pxPerKm;
  const latOf = (y) => ((y + 0.5) / H - 0.5) * Math.PI; // 第 0 行 = 南极

  if (cfg.kind === 'clouds') {
    paintBands({ W, H, height, albedo, latOf, cfg, rKm });
  } else {
    const high = toLinear(cfg.palette.high);
    const plain = toLinear(cfg.palette.plain);
    const dark = toLinear(cfg.palette.dark);

    for (let y = 0; y < H; y++) {
      const lat = latOf(y);
      for (let x = 0; x < W; x++) {
        const ix = y * W + x;
        const lon = ((x + 0.5) / W) * Math.PI * 2 - Math.PI;
        const cx = Math.cos(lat) * Math.cos(lon);
        const cy = Math.sin(lat);
        const cz = Math.cos(lat) * Math.sin(lon);
        const n1 = fbm2(cx * 2.6 + 11, cz * 2.6 + cy * 2.6, 3);
        const n2 = fbm2(cx * 7.5 + 31, cz * 7.5 + cy * 7.5, 2);
        height[ix] = (n1 - 0.5) * 3.4 + (n2 - 0.5) * 0.9;

        const pm = fbm2(cx * 1.9 + 5.5, cz * 1.9 + cy * 1.9, 2);
        plainsMask[ix] = Math.max(0, Math.min(1, (pm - 0.46) * 3.6));

        const base = mix3(plain, high, Math.max(0, Math.min(1, n1 * 0.9 + 0.15)));
        const dim = 1 - 0.2 * plainsMask[ix];
        albedo[ix * 3] = base[0] * dim;
        albedo[ix * 3 + 1] = base[1] * dim;
        albedo[ix * 3 + 2] = base[2] * dim;
      }
    }

    const craters = [];
    const craterCount = cfg.craterCount ?? 3200;
    const rMin = cfg.craterMinKm ?? 6;
    const rMax = cfg.craterMaxKm ?? 330;
    const skew = cfg.craterSkew ?? 3.4;
    for (let i = 0; i < craterCount; i++) {
      const p = randSphere(rnd);
      const lat0 = Math.asin(Math.max(-1, Math.min(1, p.y)));
      const lon0 = Math.atan2(p.z, p.x);
      const py0 = Math.round((0.5 - lat0 / Math.PI) * H - 0.5);
      const px0 = Math.round(((lon0 + Math.PI) / (Math.PI * 2)) * W - 0.5);
      const pl = plainsMask[Math.max(0, Math.min(H - 1, py0)) * W + ((px0 % W) + W) % W] ?? 0;
      if (pl > 0.55 && rnd() < 0.85) continue;

      const r = rMin + Math.pow(rnd(), skew) * (rMax - rMin);
      craters.push({
        ...p,
        rKm: r,
        depthRatio: Math.min(0.34, Math.max(0.07, 0.34 - 0.00042 * r)),
        rimRatio: 0.035 + rnd() * 0.038,
        fresh: rnd() < (cfg.freshRate ?? 0.18) ? 0.6 + rnd() * 0.4 : 0,
        floorDark: 0.4 + rnd() * 0.5,
        ellipse: 0.8 + rnd() * 0.2,
        rot: rnd() * Math.PI,
        tone: 0.9 + rnd() * 0.2,
      });
    }
    craters.sort((a, b) => b.rKm - a.rKm);
    paintCraters({ W, H, height, albedo, plainsMask, pxPerKm, latOf, craters });

    paintFeatures({ W, H, height, albedo, latOf, cfg, rKm, pxPerKm });

    // 极冠
    for (const cap of cfg.caps ?? []) {
      const capCol = toLinear(cap.color);
      const edge = cap.latDeg * 0.012 + 1.4;
      for (let y = 0; y < H; y++) {
        const latDeg = (latOf(y) * 180) / Math.PI;
        // 南半球极冠要反过来：latDeg 比 cap.latDeg 更"南"（更小）时才是 1
        const k = cap.north
          ? smoothstepJs(cap.latDeg - edge, cap.latDeg + edge, latDeg)
          : 1 - smoothstepJs(cap.latDeg - edge, cap.latDeg + edge, latDeg);
        if (k <= 0.001) continue;
        for (let x = 0; x < W; x++) {
          const ix = y * W + x;
          const lon = ((x + 0.5) / W) * Math.PI * 2 - Math.PI;
          const ragged = (fbm2(Math.cos(latDeg) * 6 + lon * 3, latDeg * 0.35, 2) - 0.5) * 0.9;
          const kk = Math.max(0, Math.min(1, k + ragged * k));
          albedo[ix * 3] = albedo[ix * 3] * (1 - kk) + capCol[0] * kk;
          albedo[ix * 3 + 1] = albedo[ix * 3 + 1] * (1 - kk) + capCol[1] * kk;
          albedo[ix * 3 + 2] = albedo[ix * 3 + 2] * (1 - kk) + capCol[2] * kk;
        }
      }
    }

    // 暗色斑块
    for (let y = 0; y < H; y++) {
      const lat = latOf(y);
      for (let x = 0; x < W; x++) {
        const ix = y * W + x;
        const lon = ((x + 0.5) / W) * Math.PI * 2 - Math.PI;
        const cx = Math.cos(lat) * Math.cos(lon);
        const cy = Math.sin(lat);
        const cz = Math.cos(lat) * Math.sin(lon);
        const m = fbm2(cx * 3.1 + 71, cz * 3.1 + cy * 3.1, 2);
        const k = 1 - (cfg.darkRatio ?? 0.22) * smoothstepJs(0.45, 0.75, m);
        albedo[ix * 3] = albedo[ix * 3] * k + dark[0] * (1 - k) * 0.5;
        albedo[ix * 3 + 1] = albedo[ix * 3 + 1] * k + dark[1] * (1 - k) * 0.5;
        albedo[ix * 3 + 2] = albedo[ix * 3 + 2] * k + dark[2] * (1 - k) * 0.5;
      }
    }
  }

  /* ---------- 打包反照率（线性值直接存 8 位） ---------- */
  const albedoData = new Uint8Array(W * H * 4);
  for (let i = 0; i < W * H; i++) {
    albedoData[i * 4] = Math.min(255, Math.round(albedo[i * 3] * 255));
    albedoData[i * 4 + 1] = Math.min(255, Math.round(albedo[i * 3 + 1] * 255));
    albedoData[i * 4 + 2] = Math.min(255, Math.round(albedo[i * 3 + 2] * 255));
    albedoData[i * 4 + 3] = 255;
  }

  /* ---------- 高度 → 法线 ---------- */
  const normal = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++) {
    const yN = Math.min(H - 1, y + 1);
    const yS = Math.max(0, y - 1);
    const cosLat = Math.max(0.08, Math.cos(latOf(y)));
    for (let x = 0; x < W; x++) {
      const xl = (x - 1 + W) % W;
      const xr = (x + 1) % W;
      const hL = height[y * W + xl];
      const hR = height[y * W + xr];
      const hN = height[yN * W + x];
      const hS = height[yS * W + x];
      // 坡度 = Δh/Δkm；经度方向一像素跨 cos(lat)·kmPerPx 公里
      const slopeE = (hR - hL) / (2 * kmPerPx * cosLat);
      const slopeN = (hN - hS) / (2 * kmPerPx);
      let nx = -slopeE;
      let ny = -slopeN;
      let nz = 1;
      const len = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
      const ix = (y * W + x) * 4;
      normal[ix] = Math.round((nx / len * 0.5 + 0.5) * 255);
      normal[ix + 1] = Math.round((ny / len * 0.5 + 0.5) * 255);
      normal[ix + 2] = Math.round((nz / len * 0.5 + 0.5) * 255);
      normal[ix + 3] = 255;
    }
  }

  return {
    albedo: albedoData,
    normal,
    W,
    H,
    stats: { W, H, kind: cfg.kind, ms: Date.now() - t0 },
  };
}
