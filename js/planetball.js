/* ============================================================
   把等距圆柱贴图画成一颗球（纯 Canvas 2D，逐像素投影）

   为什么不用 CSS 渐变：大小对比里那两颗球要和场景里的土星/地球是"同一颗星"，
   所以直接拿场景用的那张贴图（土星是程序化云带，地球是 Blue Marble + 云层）
   按球面公式采样一遍，再打一盏固定方向的平行光。

   只做一次（默认 512²），之后当图片用，不占 WebGL 上下文。
   ============================================================ */

const TAU = Math.PI * 2;

/* sRGB ↔ 线性：光照要在线性空间里算，否则晨昏线会发灰 */
const LIN = new Float32Array(256);
for (let i = 0; i < 256; i++) LIN[i] = Math.pow(i / 255, 2.2);

const SRGB = new Uint8Array(1024);
for (let i = 0; i < 1024; i++) SRGB[i] = Math.round(Math.pow(i / 1023, 1 / 2.2) * 255);

const toSrgb = (v) => SRGB[v <= 0 ? 0 : v >= 1 ? 1023 : (v * 1023) | 0];

const norm3 = (v) => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};

/**
 * @param {HTMLCanvasElement} source 等距圆柱贴图（左 180°W，上为北极）
 * @param {object} opts
 *   size     输出边长（默认 512）
 *   tilt     绕屏幕水平轴的倾角（弧度，负值 = 北极朝观察者倾）
 *   ambient  暗面保底亮度（0–1）
 *   light    屏幕空间的平行光方向
 *   rim      大气边缘光的颜色（[r,g,b] 0–1），不给就没有
 *   spin     经度偏移（弧度），用来挑一张好看的正脸
 */
export function paintPlanetBall(source, opts = {}) {
  const size = Math.max(64, Math.round(opts.size ?? 512));
  const tilt = opts.tilt ?? -0.4;
  const ambient = Math.max(0, Math.min(0.9, opts.ambient ?? 0.2));
  const rim = opts.rim ?? null;
  const rimPower = opts.rimPower ?? 5;
  const spin = opts.spin ?? 0;
  const light = norm3(opts.light ?? [-0.5, 0.52, 0.69]);

  const sw = source.width;
  const sh = source.height;
  const sd = source.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, sw, sh).data;

  const out = document.createElement('canvas');
  out.width = size;
  out.height = size;
  const octx = out.getContext('2d');
  const img = octx.createImageData(size, size);
  const od = img.data;

  /* 明暗表：lam 量化成 256 档，省掉逐像素 pow */
  const shadeTab = new Float32Array(257);
  for (let i = 0; i <= 256; i++) {
    shadeTab[i] = ambient + (1 - ambient) * Math.pow(i / 256, 0.85);
  }

  const cx = size / 2;
  const cy = size / 2;
  const R = size / 2 - 0.5;
  const ct = Math.cos(tilt);
  const st = Math.sin(tilt);
  const acc = [0, 0, 0];

  /* 双线性采样（线性空间）；u 环绕，v 夹紧 */
  const sample = (u, v) => {
    let fx = u * sw;
    fx -= Math.floor(fx / sw) * sw;
    let fy = v * sh;
    fy = fy < 0 ? 0 : fy > sh - 1 ? sh - 1 : fy;

    const x0 = fx | 0;
    const y0 = fy | 0;
    const x1 = x0 + 1 >= sw ? 0 : x0 + 1;
    const y1 = y0 + 1 >= sh ? sh - 1 : y0 + 1;
    const tx = fx - x0;
    const ty = fy - y0;

    const i00 = (y0 * sw + x0) << 2;
    const i10 = (y0 * sw + x1) << 2;
    const i01 = (y1 * sw + x0) << 2;
    const i11 = (y1 * sw + x1) << 2;

    for (let c = 0; c < 3; c++) {
      const a = LIN[sd[i00 + c]];
      const b = LIN[sd[i10 + c]];
      const d = LIN[sd[i01 + c]];
      const e = LIN[sd[i11 + c]];
      const top = a + (b - a) * tx;
      const bot = d + (e - d) * tx;
      acc[c] = top + (bot - top) * ty;
    }
  };

  for (let y = 0; y < size; y++) {
    const ny = (y + 0.5 - cy) / R;
    for (let x = 0; x < size; x++) {
      const nx = (x + 0.5 - cx) / R;
      const i = (y * size + x) << 2;
      const d2 = nx * nx + ny * ny;
      if (d2 >= 1) {
        od[i + 3] = 0;
        continue;
      }

      const nz = Math.sqrt(1 - d2);

      /* 屏幕 y 向下、球坐标 y 向上：先把 ny 翻过来，再绕屏幕水平轴倾斜 */
      const uy = -ny;
      const ty3 = uy * ct - nz * st;
      const tz3 = uy * st + nz * ct;
      const lat = Math.asin(ty3 < -1 ? -1 : ty3 > 1 ? 1 : ty3);
      const lon = Math.atan2(nx, tz3) + spin;
      const u = lon / TAU + 0.5;
      const v = 0.5 - lat / Math.PI;

      sample(u, v);

      const ndl = nx * light[0] + uy * light[1] + nz * light[2];
      const lam = ndl > 0 ? ndl : 0;
      const shade = shadeTab[(lam * 256) | 0];

      let r = acc[0] * shade;
      let g = acc[1] * shade;
      let b = acc[2] * shade;

      if (rim) {
        const e = Math.pow(1 - nz, rimPower);
        r += rim[0] * e;
        g += rim[1] * e;
        b += rim[2] * e;
      }

      // 圆边一点羽化，缩放到实际显示尺寸时不会有锯齿
      const edge = (1 - Math.sqrt(d2)) * R;
      od[i] = toSrgb(r);
      od[i + 1] = toSrgb(g);
      od[i + 2] = toSrgb(b);
      od[i + 3] = edge + 0.5 > 1 ? 255 : Math.round((edge + 0.5) * 255);
    }
  }

  octx.putImageData(img, 0, 0);
  return out;
}
