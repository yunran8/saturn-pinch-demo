/* ============================================================
   地表细节贴图（CPU 生成，可平铺）

   为什么要贴图而不是全在着色器里算：
     · 着色器里做法线要多次采样噪声，越细越贵；
     · 贴图带 mipmap，远处自动收敛，不会闪烁；
     · 512×512 生成一次约 40 ms，之后所有地表场景共用。

   产出两张：
     · normal —— 切空间法线（砾石 + 沙纹）
     · albedo —— 颗粒明暗（乘在基色上，0.5 为中性）

   kind:
     'rock'  岩石风化层：大小不一的碎石与坑
     'sand'  风成沙：细密沙纹 + 缓坡
     'crack' 冰/玄武岩：板块 + 裂隙

   纹理可平铺：噪声用整数周期的格点，八度翻倍时周期同步翻倍。
   ============================================================ */

const SIZE = 512;
const PERIOD = 64; // 格点周期（必须是 2 的幂）

function mulberry32(a) {
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 周期性格点噪声：在 [0,1) 上平铺 */
function makeLattice(seed) {
  const rnd = mulberry32(seed);
  const n = PERIOD * PERIOD;
  const grid = new Float32Array(n);
  for (let i = 0; i < n; i++) grid[i] = rnd();

  const at = (x, y) => {
    const xi = ((x % PERIOD) + PERIOD) % PERIOD;
    const yi = ((y % PERIOD) + PERIOD) % PERIOD;
    return grid[yi * PERIOD + xi];
  };

  /** u,v ∈ [0,1)，freq 为每单位重复的格点数（必须是整数且为 2 的幂） */
  function noise(u, v, freq) {
    const x = u * freq;
    const y = v * freq;
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const xf = x - xi;
    const yf = y - yi;
    const su = xf * xf * (3 - 2 * xf);
    const sv = yf * yf * (3 - 2 * yf);
    const a = at(xi, yi);
    const b = at(xi + 1, yi);
    const c = at(xi, yi + 1);
    const d = at(xi + 1, yi + 1);
    return (a * (1 - su) + b * su) * (1 - sv) + (c * (1 - su) + d * su) * sv;
  }

  /** 平铺 fbm：freq 从 base 开始逐层翻倍（保持整数 → 仍平铺） */
  function fbm(u, v, base, oct) {
    let sum = 0;
    let amp = 0.5;
    let f = base;
    for (let o = 0; o < oct; o++) {
      sum += amp * noise(u, v, f);
      f *= 2;
      amp *= 0.5;
    }
    return sum;
  }

  return { noise, fbm, rnd };
}

function smoothstep(a, b, x) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

/** 石头/坑：在格点上撒随机圆，叠出"碎石地"的高频起伏 */
function pebbleField(u, v, freq, rnd, radius = 0.42) {
  // 用最近 9 个格点的圆凸起来近似碎石，天然平铺
  const x = u * freq;
  const y = v * freq;
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  let h = 0;
  for (let oy = -1; oy <= 1; oy++) {
    for (let ox = -1; ox <= 1; ox++) {
      const cx = xi + ox;
      const cy = yi + oy;
      const k = ((cx % freq) + freq) % freq;
      const l = ((cy % freq) + freq) % freq;
      const r1 = rnd(((k * 73856093) ^ (l * 19349663)) >>> 0);
      const r2 = rnd(((k * 83492791) ^ (l * 2971215073)) >>> 0);
      const px = cx + 0.2 + r1 * 0.6;
      const py = cy + 0.2 + r2 * 0.6;
      const dx = x - px;
      const dy = y - py;
      const d2 = dx * dx + dy * dy;
      const rr = radius * (0.45 + r1 * 0.75);
      if (d2 < rr * rr) {
        const t = 1 - Math.sqrt(d2) / rr;
        h += t * t * (0.6 + r2 * 0.7);
      }
    }
  }
  return h;
}

/**
 * 生成细节贴图。
 * @returns {{ normal: Uint8Array, albedo: Uint8Array, size: number }}
 */
export function buildDetailMaps(kind = 'rock', seed = 20261211) {
  const L = makeLattice(seed);
  const N = SIZE * SIZE;
  const height = new Float32Array(N);

  if (kind === 'sand') {
    // 沙：细密沙纹（一组方向的波纹）+ 低频起伏
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        const u = x / SIZE;
        const v = y / SIZE;
        // 沙纹方向：沿 u 轻微弯折，用 v 做相位
        const warp = L.fbm(u, v, 8, 3) * 2.0 - 1.0;
        const ripple = Math.sin((v * 26 + warp * 5.0) * Math.PI * 2) * 0.5 + 0.5;
        const base = L.fbm(u, v, 4, 4);
        const grain = L.noise(u, v, 256) * 0.16;
        height[y * SIZE + x] = ripple * 0.45 + base * 0.4 + grain;
      }
    }
  } else if (kind === 'crack') {
    // 冰/玄武岩：板块 + 裂隙（裂隙处下陷）
    const rnd = mulberry32(seed ^ 0x9e37);
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        const u = x / SIZE;
        const v = y / SIZE;
        const plate = L.fbm(u, v, 8, 4);
        const veins = 1 - smoothstep(0, 0.05, Math.abs(L.fbm(u, v, 16, 3) - 0.5));
        const grain = L.noise(u, v, 256) * 0.1;
        height[y * SIZE + x] = plate * 0.7 - veins * 0.5 + grain;
        void rnd;
      }
    }
  } else {
    // 岩石风化层：三层不同尺度的碎石 + 低频起伏
    const rnd = mulberry32(seed ^ 0x51ed);
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        const u = x / SIZE;
        const v = y / SIZE;
        const big = L.fbm(u, v, 4, 4) * 0.55;
        const p1 = pebbleField(u, v, 16, rnd, 0.55) * 0.55; // 大石
        const p2 = pebbleField(u, v, 48, rnd, 0.5) * 0.3; // 小石
        const grain = L.noise(u, v, 256) * 0.14; // 砂砾
        height[y * SIZE + x] = big + p1 + p2 + grain;
      }
    }
  }

  // 归一到 0..1
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 0; i < N; i++) {
    const h = height[i];
    if (h < lo) lo = h;
    if (h > hi) hi = h;
  }
  const span = hi - lo || 1;
  for (let i = 0; i < N; i++) height[i] = (height[i] - lo) / span;

  // ---- 法线（中央差分，平铺）----
  const normal = new Uint8Array(N * 4);
  const strength = kind === 'sand' ? 3.2 : kind === 'crack' ? 2.8 : 4.4;
  const S = SIZE;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const i = y * S + x;
      const xl = height[y * S + ((x - 1 + S) % S)];
      const xr = height[y * S + ((x + 1) % S)];
      const yu = height[((y - 1 + S) % S) * S + x];
      const yd = height[((y + 1) % S) * S + x];
      let nx = (xl - xr) * strength;
      let ny = (yu - yd) * strength;
      let nz = 1;
      const inv = 1 / Math.hypot(nx, ny, nz);
      nx *= inv;
      ny *= inv;
      nz *= inv;
      const o = i * 4;
      normal[o] = Math.round((nx * 0.5 + 0.5) * 255);
      normal[o + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      normal[o + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      normal[o + 3] = 255;
    }
  }

  // ---- 反照率（颗粒明暗）----
  const albedo = new Uint8Array(N * 4);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const i = y * S + x;
      const h = height[i];
      // 高处（石头顶）偏亮，凹处（缝隙）偏暗
      // 对比拉强：石头顶亮、缝隙暗，否则贴到地上看不出来
      let v2 = 0.26 + h * 1.05;
      v2 = Math.min(1, Math.max(0.10, v2));
      const o = i * 4;
      const c = Math.round(v2 * 255);
      albedo[o] = c;
      albedo[o + 1] = c;
      albedo[o + 2] = c;
      albedo[o + 3] = 255;
    }
  }

  return { normal, albedo, size: SIZE };
}

/* 缓存：所有地表场景共用同一份贴图（按 kind） */
const cache = new Map();
export function getDetailMaps(kind) {
  if (!cache.has(kind)) cache.set(kind, buildDetailMaps(kind));
  return cache.get(kind);
}
