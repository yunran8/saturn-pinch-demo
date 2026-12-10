import * as THREE from 'three';
import { buildSurfaceArrays } from './surface-map-core.js';

/* ============================================================
   行星表面贴图：把 surface-map-core.js 算出来的数组包成 three 贴图

   计算本身（几千个坑 / 多层云带）在主线程里要 0.5–2 秒，
   所以正式流程走 Web Worker（js/surface-map-worker.js）；
   这个同步版本留给实验页和自测用（在那里阻塞一下无所谓）。
   ============================================================ */

function toTexture(data, W, H) {
  const tex = new THREE.DataTexture(data, W, H, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

/** 同步合成（会阻塞；正式流程请用 Worker） */
export function buildSurfaceMap(cfg) {
  const out = buildSurfaceArrays(cfg);
  return {
    albedo: toTexture(out.albedo, out.W, out.H),
    normal: toTexture(out.normal, out.W, out.H),
    stats: out.stats,
  };
}

/** 把 Worker 传回来的裸数组包成贴图 */
export function wrapSurfaceTextures({ albedo, normal, W, H }) {
  return {
    albedo: toTexture(new Uint8Array(albedo), W, H),
    normal: toTexture(new Uint8Array(normal), W, H),
  };
}
