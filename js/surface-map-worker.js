import { buildSurfaceArrays } from './surface-map-core.js';

/* ============================================================
   表面贴图合成 Worker

   为什么要有它：合成一颗行星的贴图要 0.5–2 秒（几千个撞击坑 / 多层云带），
   在主线程里做就是一次明显的卡顿——之前切到行星近景时会冻住约 0.4 秒，
   正好卡在"推进到一半、画面刚切过去"的那一刻。

   两级进度：先按 previewSize（1024）算一张，几毫秒就回来，先顶上；
   再按 fullSize（4096）算一张，算完替换。用户先看到模糊版再变清晰，
   比干等 2 秒好受，而且全程主线程不阻塞。

   消息：
     in : { id, cfg: {...}, previewSize, fullSize }
     out: { id, stage: 'preview'|'full', albedo: ArrayBuffer, normal: ArrayBuffer, W, H, stats }
   ============================================================ */

self.onmessage = (e) => {
  const { id, cfg, previewSize, fullSize } = e.data;
  const sizes = [];
  if (previewSize) sizes.push({ stage: 'preview', size: previewSize });
  if (fullSize) sizes.push({ stage: 'full', size: fullSize });

  for (const item of sizes) {
    try {
      const out = buildSurfaceArrays({ ...cfg, size: item.size });
      self.postMessage(
        {
          id,
          stage: item.stage,
          albedo: out.albedo.buffer,
          normal: out.normal.buffer,
          W: out.W,
          H: out.H,
          stats: out.stats,
        },
        [out.albedo.buffer, out.normal.buffer]
      );
    } catch (err) {
      self.postMessage({ id, stage: item.stage, error: String(err && err.message ? err.message : err) });
    }
  }
};
