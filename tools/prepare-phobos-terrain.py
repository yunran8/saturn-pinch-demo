"""从 USGS/NASA 的 Phobos 真实数据里切一块"Stickney 坑"局部地形。

数据（公有领域，USGS Astrogeology / ESA Mars Express / NASA）：
  DEM：Phobos_ME_HRSC_DEM_Global_2ppd.tif（699×349，16-bit，约 100 m/px）
       https://planetarymaps.usgs.gov/mosaic/Phobos_ME_HRSC_DEM_Global_2ppd.tif
  影像：Phobos_ME_SRC_Mosaic_Global_16ppd.tif（5760×2880，8-bit，约 12 m/px）
       https://planetarymaps.usgs.gov/mosaic/Phobos_ME_SRC_Mosaic_Global_16ppd.tif
  产品页：https://astrogeology.usgs.gov/search/map/phobos_mars_express_src_global_mosaic_12m
          https://astrogeology.usgs.gov/search/map/phobos_mars_express_hrsc_dem_global_100m

切图中心取 Stickney 坑（约 1°N, 49°W），范围 120°×80°，约 23×15 km。
依赖：`pip install tifffile`（Pillow 读这个 16-bit DEM 会报 truncated）。
输出（浏览器用）：
  vendor/phobos/phobos_dem.png     8-bit 高度图（归一化）
  vendor/phobos/phobos_albedo.jpg  真实影像裁片
  终端打印 meta，复制到 js/layers.js 的 heightfield 配置
"""
from pathlib import Path

import numpy as np
import tifffile
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
TMP = ROOT / ".tmp" / "phobos"
OUT = ROOT / "vendor" / "phobos"
OUT.mkdir(parents=True, exist_ok=True)

DEM = TMP / "Phobos_ME_HRSC_DEM_Global_2ppd.tif"
MOSAIC = TMP / "Phobos_ME_SRC_Mosaic_Global_16ppd.tif"

# Stickney 中心（planetocentric, positive east, -180..180）
# IAU 坐标：1°N, 49°W（西经），不是东经。
LON0, LAT0 = -49.0, 1.0
LON_SPAN, LAT_SPAN = 120.0, 80.0
R_M = 11100.0


def crop_indices(w, h, lon0, lat0, lon_span, lat_span):
    """简单圆柱投影：x 从 -180..180，y 从 +90..-90。"""
    x0 = (lon0 - lon_span / 2 + 180.0) / 360.0 * w
    x1 = (lon0 + lon_span / 2 + 180.0) / 360.0 * w
    y0 = (90.0 - (lat0 + lat_span / 2)) / 180.0 * h
    y1 = (90.0 - (lat0 - lat_span / 2)) / 180.0 * h
    return int(round(x0)), int(round(y0)), int(round(x1)), int(round(y1))


dem = tifffile.imread(DEM).astype(np.float32)
mos = tifffile.imread(MOSAIC).astype(np.uint8)

dx0, dy0, dx1, dy1 = crop_indices(dem.shape[1], dem.shape[0], LON0, LAT0, LON_SPAN, LAT_SPAN)
mx0, my0, mx1, my1 = crop_indices(mos.shape[1], mos.shape[0], LON0, LAT0, LON_SPAN, LAT_SPAN)
dem_c = dem[dy0:dy1, dx0:dx1]
mos_c = mos[my0:my1, mx0:mx1]
print("dem crop", dem_c.shape, "mosaic crop", mos_c.shape)
print("height m: min %.0f max %.0f center %.0f" % (
    dem_c.min(), dem_c.max(), dem_c[dem_c.shape[0] // 2, dem_c.shape[1] // 2]
))

# 高度归一到 0..255，保留 meta 里的真实米数
lo, hi = float(dem_c.min()), float(dem_c.max())
dem8 = ((dem_c - lo) / max(1.0, hi - lo) * 255.0 + 0.5).astype(np.uint8)
Image.fromarray(dem8, mode="L").resize((512, 340), Image.LANCZOS).save(
    OUT / "phobos_dem.png", optimize=True
)

alb = Image.fromarray(mos_c, mode="L").convert("RGB")
alb = alb.resize((1024, 683), Image.LANCZOS)
alb = alb.point(lambda v: int(max(0, min(255, (v / 255.0) ** 0.92 * 255))))
alb.save(OUT / "phobos_albedo.jpg", quality=88, optimize=True)

# 局部平面尺寸：球面弧长（米）
width_m = R_M * np.radians(LON_SPAN) * np.cos(np.radians(LAT0))
height_m = R_M * np.radians(LAT_SPAN)
center_m = float(dem_c[dem_c.shape[0] // 2, dem_c.shape[1] // 2])
print({
    "widthM": round(width_m, 1),
    "heightM": round(height_m, 1),
    "minM": round(lo, 1),
    "maxM": round(hi, 1),
    "centerM": round(center_m, 1),
    "radiusM": R_M,
    "lon0": LON0,
    "lat0": LAT0,
    "lonSpan": LON_SPAN,
    "latSpan": LAT_SPAN,
})
print("wrote", OUT / "phobos_dem.png", OUT / "phobos_albedo.jpg")
