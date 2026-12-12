import * as THREE from 'three';

/* ============================================================
   命中判定：准星射线 vs 星体椭球

   以前用"进场时渲染一帧红色掩码，量包围盒"的办法（见 21abe47），
   问题是后期链会把红色压到阈值以下、泛光又把轮廓放大，标定出来的椭圆
   和实际球面不一定对得上；一旦标定失败还会悄悄退回解析投影，
   表现就是**环上有反应、本体反而没反应**。

   这里改成解析求交：从相机经过准星发一条射线，和星体椭球求交。
   · 与后期链、贴图、泛光、DPR 全部无关；
   · 环是另一个 mesh，射线根本不会碰到它，所以"环上不算"是几何上保证的；
   · 扁球（土星/木星）用 rx/ry/rz 三个半径，和着色器里的压扁一致。

   坐标约定：px / py 是 CSS 像素（和 pointer 事件、准星一致），
   不是 canvas 的 drawingBuffer 像素。
   ============================================================ */

const _ray = new THREE.Ray();
const _ndc = new THREE.Vector2();

/** 从 CSS 像素 (px,py) 发一条穿过相机视锥的射线，写进 outRay（默认复用模块内的一条）。 */
export function screenRay(camera, canvas, px, py, outRay = _ray) {
  const w = canvas.clientWidth || (typeof window !== 'undefined' ? window.innerWidth : 1);
  const h = canvas.clientHeight || (typeof window !== 'undefined' ? window.innerHeight : 1);
  camera.updateMatrixWorld();
  _ndc.set((px / w) * 2 - 1, -(py / h) * 2 + 1);
  outRay.origin.copy(camera.position);
  outRay.direction
    .set(_ndc.x, _ndc.y, 0.5)
    .unproject(camera)
    .sub(outRay.origin)
    .normalize();
  return outRay;
}

/**
 * 射线与"以原点为中心、三轴半径 rx/ry/rz"的椭球求交。
 * 只认 `t > 0`（相机前方）；相机在球内时也能正确返回。
 * @returns {{hit:boolean,t:number}}
 */
export function rayEllipsoid(ray, rx, ry, rz) {
  return rayEllipsoidAt(ray.origin, ray.direction, rx, ry, rz);
}

/** 同上，但直接给 origin / direction（用于先把射线变到行星局部坐标）。 */
export function rayEllipsoidAt(origin, direction, rx, ry, rz) {
  const ox = origin.x / rx;
  const oy = origin.y / ry;
  const oz = origin.z / rz;
  const dx = direction.x / rx;
  const dy = direction.y / ry;
  const dz = direction.z / rz;

  const a = dx * dx + dy * dy + dz * dz;
  const b = 2 * (ox * dx + oy * dy + oz * dz);
  const c = ox * ox + oy * oy + oz * oz - 1;
  if (a < 1e-12) return { hit: false, t: Infinity };

  const disc = b * b - 4 * a * c;
  if (disc < 0) return { hit: false, t: Infinity };
  const s = Math.sqrt(disc);
  // 先取近交点；若近交点在相机后方（相机在星体内部），再取远交点
  let t = (-b - s) / (2 * a);
  if (t <= 0) t = (-b + s) / (2 * a);
  return { hit: t > 0, t };
}

/** 便于调试/自测：准星压在某点是否命中一个轴对齐椭球。 */
export function hitEllipsoidAtPixel(camera, canvas, px, py, rx, ry, rz, outRay = _ray) {
  screenRay(camera, canvas, px, py, outRay);
  return rayEllipsoid(outRay, rx, ry, rz);
}
