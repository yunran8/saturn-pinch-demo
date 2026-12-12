"""把真实行星 DEM + 影像裁成桌面级地形贴图。

第一批：木卫一 Tvashtar Paterae（Galileo SSI 900 m DEM + 185 m 正射）
        木卫二 Pwyll 坑（USGS Galileo 控制 DTM + 242 m 正射）
        土卫二 20°S / 180°E 坑原（Cassini 全球 DEM 200 m + 100 m 镶嵌）

输入放在 .tmp/data/（不提交），输出到 vendor/<moon>/：
  <moon>_dem.png      8-bit 高度图，512×512
  <moon>_albedo.jpg   1024×1024 影像（真实灰度/彩色），SRGB
  meta.json           裁切范围、米/像素、高程范围、来源

数据源（均为 NASA/USGS 公开产品）：
  Io DEM  : https://planetarymaps.usgs.gov/mosaic/Io/TvashtarPaterae_DEM/TvashtarPaterae_DEM_900m.tif
  Io ortho: https://astrogeology.usgs.gov/ckan/dataset/0fb0dbb3-0c27-4088-9c4f-12396b7ed3c1/resource/dd59b8e4-3731-4b91-9bb0-668c4d0f9641/download/tvashtarpaterae_5713r_ortho_185m.tif
  Europa  : https://astrogeo-ard.s3-us-west-2.amazonaws.com/jupiter/europa/galileo_voyager/usgs_controlled_dtms/Pwyll_Crater/Pwyll_Crater.tif
            https://astrogeo-ard.s3-us-west-2.amazonaws.com/jupiter/europa/galileo_voyager/usgs_controlled_observations/s0383715504/s0383715504.equi.photr.tif
            https://astrogeo-ard.s3-us-west-2.amazonaws.com/jupiter/europa/galileo_voyager/usgs_controlled_observations/s0383715500/s0383715500.equi.photr.tif
  Enceladus: https://asc-astropedia.s3.us-west-2.amazonaws.com/Enceladus/Cassini/Enceladus_Cassini_DEM_global_200m_schenk2024.tif
             https://asc-astropedia.s3.us-west-2.amazonaws.com/Enceladus/Cassini/Enceladus_Cassini_mosaic_global_100m_schenk2024.tif

用法：
  python tools/prepare-moon-terrain.py
"""
from __future__ import annotations

import json
import math
import os
import sys

import cv2
import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, ".tmp", "data")
OUT = os.path.join(ROOT, "vendor")
NODATA = -3.0e38
OUT_SIZE = 512
ALB_SIZE = 1024


def read(path: str) -> np.ndarray:
    # cv2.imread 在 Windows 上读不了带中文的绝对路径；用 fromfile + imdecode
    buf = np.fromfile(path, dtype=np.uint8)
    img = cv2.imdecode(buf, cv2.IMREAD_UNCHANGED)
    if img is None:
        raise SystemExit(f"读不到 {path}")
    return img.astype(np.float32)


def clean(img: np.ndarray) -> np.ndarray:
    img = img.copy()
    img[img < -1.0e30] = np.nan
    return img


def fill_nan(img: np.ndarray) -> np.ndarray:
    """最近邻补洞：DEM 的小缺口不该变成黑洞。"""
    mask = (~np.isfinite(img)).astype(np.uint8)
    if mask.mean() < 0.0005:
        return np.nan_to_num(img, nan=float(np.nanmedian(img)))
    filled = img.copy()
    filled[mask > 0] = np.nanmedian(img)
    # inpaint 对 float32 支持不好，放大到 0..255 再补再还原
    lo = float(np.nanmin(img))
    hi = float(np.nanmax(img))
    if hi <= lo:
        return filled
    norm = np.clip((filled - lo) / (hi - lo), 0, 1)
    u8 = (norm * 255).astype(np.uint8)
    fixed = cv2.inpaint(u8, mask, 3, cv2.INPAINT_TELEA)
    return fixed.astype(np.float32) / 255.0 * (hi - lo) + lo


def stats(img: np.ndarray, lo_pct=1.0, hi_pct=99.0):
    v = img[np.isfinite(img)]
    lo = float(np.percentile(v, lo_pct))
    hi = float(np.percentile(v, hi_pct))
    return lo, hi


def write_img(path: str, img: np.ndarray, params=None):
    ext = os.path.splitext(path)[1]
    ok, buf = cv2.imencode(ext, img, params or [])
    if not ok:
        raise SystemExit(f"编码失败 {path}")
    buf.tofile(path)


def bake_normal(dem: np.ndarray, width_m: float, height_m: float, strength: float = 1.0) -> np.ndarray:
    """由 DEM 烘一张世界坐标法线图；比 512 网格的顶点法线细，近景才不是一块平板。"""
    h = fill_nan(dem)
    gh, gw = np.gradient(h)
    # 行方向是向南（z 减小），所以 dh/dz = -dh/drow；法线 z 分量取 +dh/drow
    cell_x = width_m / max(1, h.shape[1] - 1)
    cell_z = height_m / max(1, h.shape[0] - 1)
    nx = -gw / cell_x * strength
    nz = gh / cell_z * strength
    n = np.stack([nx, np.ones_like(nx), nz], axis=-1)
    n /= np.maximum(np.linalg.norm(n, axis=-1, keepdims=True), 1e-6)
    return ((n * 0.5 + 0.5) * 255).astype(np.uint8)


def bake_ao(dem: np.ndarray, width_m: float, height_m: float, size: int = 1024) -> np.ndarray:
    """地平线法 AO：从每个点向 8 个方向看，越高越暗。让坑缘/山脊有层叠关系。"""
    h = fill_nan(dem)
    h = cv2.resize(h, (size, size), interpolation=cv2.INTER_CUBIC)
    cell_x = width_m / max(1, size - 1)
    cell_z = height_m / max(1, size - 1)
    grid_y, grid_x = np.mgrid[0:size, 0:size].astype(np.float32)
    occ = np.zeros((size, size), np.float32)
    dirs = [(1, 0), (0.707, 0.707), (0, 1), (-0.707, 0.707),
            (-1, 0), (-0.707, -0.707), (0, -1), (0.707, -0.707)]
    steps = 18
    for dx, dz in dirs:
        max_slope = np.zeros((size, size), np.float32)
        for k in range(1, steps + 1):
            mx = (grid_x + dx * k).astype(np.float32)
            my = (grid_y + dz * k).astype(np.float32)
            samp = cv2.remap(h, mx, my, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
            dist = k * math.hypot(cell_x * dx, cell_z * dz)
            slope = (samp - h) / max(dist, 1e-6)
            max_slope = np.maximum(max_slope, slope)
        occ += np.clip(max_slope / 1.35, 0, 1)
    ao = 1.0 - (occ / len(dirs)) * 0.9
    ao = np.clip(ao, 0.18, 1.0)
    ao8 = (ao * 255).astype(np.uint8)
    return cv2.resize(ao8, (ALB_SIZE, ALB_SIZE), interpolation=cv2.INTER_CUBIC)


def write_body(
    name: str,
    dem_crop: np.ndarray,
    alb_crop: np.ndarray,
    *,
    width_m: float,
    height_m: float,
    radius_m: float,
    horizon_m: float,
    center_m: float,
    min_m: float,
    max_m: float,
    source_title: str,
    source_note: str,
    credit: str,
    crop_note: str,
    albedo_note: str,
    albedo_tint,
    detail_scale: float,
    micro_bump: float,
    ambient: float,
    gain: float,
    normal_strength: float = 0.65,
):
    out_dir = os.path.join(OUT, name)
    os.makedirs(out_dir, exist_ok=True)

    dem = fill_nan(dem_crop)
    lo, hi = min_m, max_m
    span = max(hi - lo, 1e-6)
    dem8 = np.clip((dem - lo) / span, 0, 1)
    dem8 = (dem8 * 255.0 + 0.5).astype(np.uint8)
    dem8 = cv2.resize(dem8, (OUT_SIZE, OUT_SIZE), interpolation=cv2.INTER_LINEAR)
    write_img(os.path.join(out_dir, f"{name}_dem.png"), dem8)

    # 法线 + AO：都从同一份实测 DEM 烘出来，不是凭空画的噪声
    normal = bake_normal(dem, width_m, height_m, strength=1.0)
    normal = cv2.resize(normal, (ALB_SIZE, ALB_SIZE), interpolation=cv2.INTER_CUBIC)
    write_img(os.path.join(out_dir, f"{name}_normal.png"), normal)
    ao = bake_ao(dem, width_m, height_m)
    write_img(os.path.join(out_dir, f"{name}_ao.jpg"), ao, [cv2.IMWRITE_JPEG_QUALITY, 90])

    alb = alb_crop.copy()
    alb[~np.isfinite(alb)] = np.nan
    alo, ahi = stats(alb, 1.0, 99.0)
    alb = np.nan_to_num(alb, nan=alo)
    alb = np.clip((alb - alo) / max(ahi - alo, 1e-6), 0, 1)
    # 真实影像的对比度通常偏低；只做显示用的温和拉伸，不改变结构
    alb = np.clip((alb - 0.5) * 1.18 + 0.5, 0, 1)
    alb8 = (alb * 255.0 + 0.5).astype(np.uint8)
    alb8 = cv2.resize(alb8, (ALB_SIZE, ALB_SIZE), interpolation=cv2.INTER_CUBIC)
    write_img(os.path.join(out_dir, f"{name}_albedo.jpg"), alb8, [cv2.IMWRITE_JPEG_QUALITY, 90])

    meta = {
        "name": name,
        "dem": f"{name}_dem.png",
        "normal": f"{name}_normal.png",
        "ao": f"{name}_ao.jpg",
        "albedo": f"{name}_albedo.jpg",
        "widthM": round(width_m, 1),
        "heightM": round(height_m, 1),
        "radiusM": radius_m,
        "horizonM": horizon_m,
        "minM": round(min_m, 2),
        "maxM": round(max_m, 2),
        "centerM": round(center_m, 2),
        "sourceTitle": source_title,
        "sourceNote": source_note,
        "credit": credit,
        "cropNote": crop_note,
        "albedoNote": albedo_note,
        "albedoTint": albedo_tint,
        "detailScale": detail_scale,
        "microBump": micro_bump,
        "ambient": ambient,
        "gain": gain,
        "normalStrength": normal_strength,
    }
    with open(os.path.join(out_dir, "meta.json"), "w", encoding="utf-8") as f:
        json.dump(meta, f, ensure_ascii=False, indent=2)
    print(f"[{name}] dem {dem8.shape} albedo {alb8.shape} range {min_m:.1f}..{max_m:.1f} m")


def prepare_io():
    dem = clean(read(os.path.join(DATA, "io_dem.tif")))
    ortho = clean(read(os.path.join(DATA, "io_5713.tif")))
    # DEM 286×641，正射 1391×3118；同一等距圆柱投影，缩放即可对齐
    x0, y0, w, h = 135, 368, 50, 50
    dem_crop = dem[y0:y0 + h, x0:x0 + w]
    sx = ortho.shape[1] / dem.shape[1]
    sy = ortho.shape[0] / dem.shape[0]
    ox0, oy0 = int(round(x0 * sx)), int(round(y0 * sy))
    ow, oh = int(round(w * sx)), int(round(h * sy))
    alb_crop = ortho[oy0:oy0 + oh, ox0:ox0 + ow]

    v = dem_crop[np.isfinite(dem_crop)]
    lo = float(np.percentile(v, 0.5))
    hi = float(np.percentile(v, 99.5))
    center = float(dem_crop[h // 2, w // 2])
    if not np.isfinite(center):
        center = float(np.nanmedian(v))
    write_body(
        "io",
        dem_crop,
        alb_crop,
        width_m=w * 900.0,
        height_m=h * 900.0,
        radius_m=1821460.0,
        horizon_m=20900.0,
        center_m=center,
        min_m=lo,
        max_m=hi,
        source_title="实测地形 · Galileo SSI / USGS",
        source_note="Tvashtar Paterae · DEM 900 m + 正射 185 m；低空 120 m 视角，灰度影像硫磺色调",
        credit="NASA/JPL Galileo SSI · USGS Astrogeology, Tvashtar Paterae DEM 900 m",
        crop_note="Tvashtar Paterae 东缘，55.6–73.8°N / 128.6–110.3°W，裁 50×50 DEM 像素（45 km）",
        albedo_note="Galileo SSI 5713r 正射灰度，硫磺暖色调映射；不是可见光真彩色",
        albedo_tint=[1.0, 0.86, 0.62],
        detail_scale=0.075,
        micro_bump=0.42,
        ambient=0.025,
        gain=1.15,
    )


def prepare_europa():
    dtm = clean(read(os.path.join(DATA, "europa_yelland_dtm.tif")))
    imgs = [
        (clean(read(os.path.join(DATA, "europa_yell_39.tif"))), 162.645413806352, -16.9942483081403, 162.887694780715, -16.697784497692),
        (clean(read(os.path.join(DATA, "europa_yell_42.tif"))), 162.837917053255, -16.9515187544798, 163.080198027619, -16.68429808821),
        (clean(read(os.path.join(DATA, "europa_yell_46.tif"))), 163.045838180345, -16.9788304279535, 163.292524263333, -16.6779615088805),
        (clean(read(os.path.join(DATA, "europa_yell_49.tif"))), 163.253759307435, -16.9642935694917, 163.501326412148, -16.6637393010347),
    ]

    # DTM: Yelland Ridges, 61.8 m/post，经度 162.84..163.28 E，纬度 -16.98..-16.69
    min_lon, max_lon = 162.84282498762622, 163.28241822012188
    min_lat, max_lat = -16.97949118932632, -16.685670444055866
    H, W = dtm.shape
    x0, y0, w, h = 40, 20, 100, 90
    dem_crop = dtm[y0:y0 + h, x0:x0 + w]

    out_lon0 = min_lon + x0 / W * (max_lon - min_lon)
    out_lon1 = min_lon + (x0 + w) / W * (max_lon - min_lon)
    out_lat0 = max_lat - (y0 + h) / H * (max_lat - min_lat)
    out_lat1 = max_lat - y0 / H * (max_lat - min_lat)
    acc = np.zeros((ALB_SIZE, ALB_SIZE), np.float32)
    cnt = np.zeros_like(acc)
    for img, lo0, la0, lo1, la1 in imgs:
        rows, cols = img.shape
        lon = out_lon0 + (np.arange(ALB_SIZE) + 0.5) / ALB_SIZE * (out_lon1 - out_lon0)
        lat = out_lat1 - (np.arange(ALB_SIZE) + 0.5) / ALB_SIZE * (out_lat1 - out_lat0)
        xx = ((lon - lo0) / (lo1 - lo0) * (cols - 1)).astype(np.float32)
        yy = ((la1 - lat) / (la1 - la0) * (rows - 1)).astype(np.float32)
        mx, my = np.meshgrid(xx, yy)
        samp = cv2.remap(img, mx, my, cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT,
                         borderValue=float("nan"))
        ok = np.isfinite(samp)
        acc[ok] += samp[ok]
        cnt[ok] += 1
    alb_crop = np.where(cnt > 0, acc / np.maximum(cnt, 1), np.nan)

    v = dem_crop[np.isfinite(dem_crop)]
    lo = float(np.percentile(v, 0.5))
    hi = float(np.percentile(v, 99.5))
    center = float(dem_crop[h // 2, w // 2])
    px = 61.814749332840975
    write_body(
        "europa",
        dem_crop,
        alb_crop,
        width_m=w * px * math.cos(math.radians(16.8)),
        height_m=h * px,
        radius_m=1560800.0,
        horizon_m=7800.0,
        center_m=center,
        min_m=lo,
        max_m=hi,
        source_title="实测地形 · Galileo SSI / USGS",
        source_note="Yelland 双脊 · DTM 62 m + 正射 12 m（Bland et al. 2021 控制网）",
        credit="NASA/JPL Galileo SSI · USGS Astrogeology, Yelland Ridges DTM",
        crop_note="Yelland 双脊，16.8°S / 163.1°E，裁 100×90 DTM posts（约 6.2×5.6 km）",
        albedo_note="Galileo 12 m 正射 4 景镶嵌，灰度；冰面冷白显示",
        albedo_tint=[0.94, 0.97, 1.0],
        detail_scale=0.055,
        micro_bump=0.30,
        ambient=0.03,
        gain=1.1,
    )


def prepare_enceladus():
    dem = clean(read(os.path.join(DATA, "enceladus_dem.tif")))
    mos = clean(read(os.path.join(DATA, "enceladus_mosaic.tif")))
    # 20°S / 180°E 的大坑东缘：160×160 DEM 像素 = 32 km；机位在坑缘，向西看坑内。
    x0, y0, w, h = 3933, 2323, 160, 160
    dem_crop = dem[y0:y0 + h, x0:x0 + w]
    alb_crop = mos[y0 * 2:y0 * 2 + h * 2, x0 * 2:x0 * 2 + w * 2]
    v = dem_crop[np.isfinite(dem_crop)]
    # 产品标签写明 DEM 高程单位是 km（-2.73305 .. 2.33912 km）
    lo = float(np.percentile(v, 0.5)) * 1000.0
    hi = float(np.percentile(v, 99.5)) * 1000.0
    center = float(dem_crop[h // 2, w // 2]) * 1000.0
    # 20°S 处经线方向的实际地面距离要乘 cos(lat)
    width_m = w * 200.0 * math.cos(math.radians(20.0))
    height_m = h * 200.0
    write_body(
        "enceladus",
        dem_crop * 1000.0,
        alb_crop,
        width_m=width_m,
        height_m=height_m,
        radius_m=256200.0,
        horizon_m=6400.0,
        center_m=center,
        min_m=lo,
        max_m=hi,
        source_title="实测地形 · Cassini ISS / USGS",
        source_note="全球 DEM 200 m（Schenk 2024）+ 镶嵌 100 m；20°S/180°E 坑缘 30 km 裁片",
        credit="NASA/JPL/SSI Cassini · Schenk & McKinnon 2024, USGS Astrogeology",
        crop_note="20°S / 180°E 大坑东缘，160×160 DEM 像素（30×32 km）；经度方向按 cos20° 校正",
        albedo_note="Cassini ISS 全球灰度镶嵌（100 m）",
        albedo_tint=[0.98, 0.99, 1.0],
        detail_scale=0.065,
        micro_bump=0.34,
        ambient=0.05,
        gain=1.25,
    )


def prepare_titan():
    """Corlies et al. 2017 的 32 ppd 实测地形 + SAR 后向散射。
    北极 72°N 一小块（96×96，1.4 km/px）——实测覆盖最好的一处。"""
    ts = tl = 480
    txn = 24
    samples, lines = 11520, 5760
    tile_ty = 1
    x0, y0, w, h = 10104, 584, 96, 96
    out = {}
    for key, path in [('dem', 'dtm_32PPD.cub'), ('sar', 'sar_32PPD.cub')]:
        arr = np.full((h, w), np.nan, dtype=np.float32)
        for ty in range(tile_ty, tile_ty + 2):
            for tx in range(txn):
                X, Y = tx * ts, ty * tl
                if X + ts <= x0 or X >= x0 + w or Y + tl <= y0 or Y >= y0 + h:
                    continue
                with open(os.path.join(DATA, 'titan_topo', path), 'rb') as f:
                    f.seek(65536 + ((ty * txn + tx) * ts * tl) * 4)
                    tile = np.fromfile(f, dtype='<f4', count=ts * tl).reshape(tl, ts)
                ax0, ax1 = max(x0, X), min(x0 + w, X + ts)
                ay0, ay1 = max(y0, Y), min(y0 + h, Y + tl)
                arr[ay0 - y0:ay1 - y0, ax0 - x0:ax1 - x0] = tile[ay0 - Y:ay1 - Y, ax0 - X:ax1 - X]
        out[key] = arr
    dem = out['dem']
    sar = out['sar']
    if np.mean(np.isfinite(dem)) < 0.5:
        raise SystemExit('Titan DEM 选块覆盖不足，换一块')

    # 反照率用 HiSAR 351 m 全球镶嵌（比 32 ppd SAR 细 4 倍），裁同一块 384×384
    hi_path = os.path.join(DATA, 'titan_sar_351.tif')
    if os.path.exists(hi_path):
        hi = read(hi_path)
        hx0, hy0 = 17376, 2336
        alb_raw = hi[hy0:hy0 + 384, hx0:hx0 + 384]
        alb_note = 'Cassini RADAR HiSAR 351 m 后向散射；黑色为雷达暗的甲烷湖'
    else:
        # 没有 351 m 文件时退回 32 ppd SAR
        s = out['sar'].copy()
        s[~np.isfinite(s)] = np.nan
        alb_raw = np.nan_to_num(s, nan=float(np.nanmedian(s)))
        alb_note = 'Cassini RADAR SAR 1.4 km 后向散射（缺 351 m 文件）'
    v = dem[np.isfinite(dem)]
    lo = float(np.percentile(v, 0.5))
    hi = float(np.percentile(v, 99.5))
    center = float(dem[h // 2, w // 2])

    # 灰度拉伸；黑色湖面保留，别补成灰块
    qlo, qhi = np.nanpercentile(alb_raw, [1, 99])
    norm = np.clip((alb_raw - qlo) / max(qhi - qlo, 1e-6), 0, 1)
    u8 = (norm * 255).astype(np.uint8)
    u8 = cv2.createCLAHE(clipLimit=1.6, tileGridSize=(8, 8)).apply(u8)
    alb = cv2.resize(u8, (ALB_SIZE, ALB_SIZE), interpolation=cv2.INTER_CUBIC).astype(np.float32) / 255.0

    # 纬度 72° 附近，等距圆柱的经度像素实际地面距离要乘 cos(lat)
    px = 1404.4446324642
    lat = 71.75
    write_body(
        'titan',
        dem,
        alb,
        width_m=w * px * math.cos(math.radians(lat)),
        height_m=h * px,
        radius_m=2575000.0,
        horizon_m=39300.0,
        center_m=center,
        min_m=lo,
        max_m=hi,
        source_title='实测地形 · Cassini RADAR / Cornell',
        source_note='32 ppd 实测地形 1.4 km + HiSAR 351 m；北极 72°N，低空 300 m 视角',
        credit='Corlies et al. 2017, Titan SARtopo DEM (CC0) · Cassini RADAR HiSAR',
        crop_note='北纬 72°，96×96 个 32 ppd 像素（经度方向按 cos72° 校正）',
        albedo_note=alb_note,
        albedo_tint=[1.0, 0.70, 0.40],
        detail_scale=0.04,
        micro_bump=0.18,
        ambient=0.10,
        gain=1.35,
    )


def polish_from_vendor():
    """源数据已删时，用 vendor 里已归一化的 DEM 重烘法线/AO。"""
    for name in ['io', 'europa', 'enceladus', 'titan', 'phobos']:
        d = os.path.join(OUT, name)
        meta_path = os.path.join(d, 'meta.json')
        dem_path = os.path.join(d, f'{name}_dem.png')
        if not (os.path.exists(meta_path) and os.path.exists(dem_path)):
            print(f'[{name}] 缺 meta/dem，跳过')
            continue
        with open(meta_path, encoding='utf-8') as f:
            meta = json.load(f)
        dem8 = read(dem_path)
        if dem8.ndim == 3:
            dem8 = dem8[:, :, 0]
        dem = meta['minM'] + (dem8 / 255.0) * (meta['maxM'] - meta['minM'])
        normal = bake_normal(dem, meta['widthM'], meta['heightM'])
        normal = cv2.resize(normal, (ALB_SIZE, ALB_SIZE), interpolation=cv2.INTER_CUBIC)
        write_img(os.path.join(d, f'{name}_normal.png'), normal)
        ao = bake_ao(dem, meta['widthM'], meta['heightM'])
        write_img(os.path.join(d, f'{name}_ao.jpg'), ao, [cv2.IMWRITE_JPEG_QUALITY, 90])
        meta['normal'] = f'{name}_normal.png'
        meta['ao'] = f'{name}_ao.jpg'
        meta.setdefault('normalStrength', 0.65)
        with open(meta_path, 'w', encoding='utf-8') as f:
            json.dump(meta, f, ensure_ascii=False, indent=2)
        print(f'[{name}] normal + ao 完成')


def main():
    if not os.path.isdir(DATA):
        raise SystemExit(f"缺少 {DATA}，先把 DEM/影像下载到 .tmp/data/")
    prepare_io()
    prepare_europa()
    prepare_enceladus()
    prepare_titan()


if __name__ == "__main__":
    if len(sys.argv) > 1 and sys.argv[1] == "--maps-only":
        sys.exit(polish_from_vendor())
    sys.exit(main())
