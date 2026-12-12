"""把 Blender BlendedSkies 的 CC0 海滩 360° HDR 转成浏览器用的 8-bit 全景。

来源（CC0，可商用/可修改）：
  Beach 1 — BlendedSkies
  https://download.blender.org/archive/hdri/blendedskies/beach-1/
  Images courtesy Sam Schad / Juris Graphix, LLC；Blender Foundation 发布。
  4K HDR 原图：
  https://download.blender.org/demo-files/archives/hdri/blendedskies/beach-1/Beach1.Panorama.8000x4000_4k-172087ebf1cb4b20abed47515d8f0104.hdr

用法：
  1) 把上面的 4K HDR 下载到 .tmp/earth/beach1_4k.hdr
  2) pip install opencv-python-headless
  3) python tools/prepare-earth-panorama.py
输出：vendor/earth/earth_surface_360.jpg（4096×2048）

为什么用全景而不是程序化海岸：
  地球表面没有"从地面看全球"的官方 3D 地形；旧版用程序化沙地/海面/天空，
  一眼假。真实 360° 实景照片至少在"看到的每个像素"上是有依据的。
"""
from pathlib import Path

import cv2
import numpy as np

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / ".tmp" / "earth" / "beach1_4k.hdr"
OUT = ROOT / "vendor" / "earth"
OUT.mkdir(parents=True, exist_ok=True)

if not SRC.exists():
    raise SystemExit(f"缺少 {SRC}；先按脚本顶部 URL 下载 4K HDR")

# OpenCV 以 float32 BGR 读 Radiance HDR；值已在 0..1，做 sRGB gamma 后存 JPEG
# OpenCV 在 Windows 上对中文路径的 imread 会失败；用 fromfile + imdecode 绕开
raw = np.fromfile(str(SRC), dtype=np.uint8)
bgr = cv2.imdecode(raw, cv2.IMREAD_ANYDEPTH | cv2.IMREAD_COLOR)
if bgr is None:
    raise SystemExit("HDR 读取失败")
srgb = np.clip(bgr, 0.0, 1.0) ** (1.0 / 2.2)
rgb = cv2.cvtColor((srgb * 255.0 + 0.5).astype(np.uint8), cv2.COLOR_BGR2RGB)
from PIL import Image  # noqa: E402  (只用 Pillow 存，避免 OpenCV 的 BGR 混乱)

Image.fromarray(rgb).resize((4096, 2048), Image.LANCZOS).save(
    OUT / "earth_surface_360.jpg", quality=88, optimize=True
)
print("wrote", OUT / "earth_surface_360.jpg", (OUT / "earth_surface_360.jpg").stat().st_size)
