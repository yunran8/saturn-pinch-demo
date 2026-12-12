"""把公开科学影像整理成近景用的等距圆柱贴图。

数据来源（都是 NASA / JPL 影像再投影，非手绘）：
  Neptune 1989：Björn Jónsson 用 Voyager 2 的 27 张橙/绿/蓝滤光片影像做的
    1800×900 圆柱图，含 1989 年的大暗斑与伴生亮云。
    https://bjj.mmedia.is/data/neptune/index.html
  Uranus 1986：Solar System Scope 的 2K 圆柱图（NASA/JPL 数据，CC BY 4.0），
    可见光下本来就几乎无特征；这里只做高质量放大与轻微调色，不画假地貌。
    https://www.solarsystemscope.com/textures/

说明：冰巨星的"真实"可见光影像对比度极低，NASA 公开图也普遍做过对比度拉伸。
这里做的是同一类温和拉伸（约 1.1–1.2 倍），不添加虚构风暴。

用法：python tools/prepare-ice-textures.py
输出：vendor/planets/neptune.jpg / uranus.jpg（4096×2048）
"""
from pathlib import Path

import numpy as np
from PIL import Image, ImageEnhance, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
PLANETS = ROOT / "vendor" / "planets"
TMP = ROOT / ".tmp"


def upscale(img: Image.Image, size=(4096, 2048)) -> Image.Image:
    return img.convert("RGB").resize(size, Image.LANCZOS)


def grade_neptune(img: Image.Image) -> Image.Image:
    """Voyager 2 的原始颜色偏淡紫；压暗并加深蓝色，保留暗斑与亮云的相对亮度。"""
    a = np.asarray(img).astype(np.float32) / 255.0
    # 温和 S 曲线：把云带/暗斑从低对比里拉出来，不把噪声也拉爆
    a = np.clip((a - 0.5) * 1.18 + 0.5, 0.0, 1.0)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    out = np.stack(
        [
            r * 0.58 + b * 0.035,
            g * 0.76 + b * 0.025,
            b * 0.86 + g * 0.04,
        ],
        axis=-1,
    )
    # 轻微提饱和，避免整颗星变成灰蓝
    lum = out @ np.array([0.299, 0.587, 0.114], dtype=np.float32)
    out = np.clip(lum[..., None] + (out - lum[..., None]) * 1.12, 0.0, 1.0)
    im = Image.fromarray((out * 255.0 + 0.5).astype(np.uint8))
    return im.filter(ImageFilter.UnsharpMask(radius=2.2, percent=42, threshold=2))


def grade_uranus(img: Image.Image) -> Image.Image:
    """天王星可见光下几乎是一块淡青色；只做轻微对比与锐化，补一点极区亮度差。"""
    im = ImageEnhance.Contrast(img).enhance(1.10)
    im = ImageEnhance.Color(im).enhance(1.08)
    a = np.asarray(im).astype(np.float32) / 255.0
    h = a.shape[0]
    v = np.linspace(0.0, 1.0, h, dtype=np.float32)[:, None, None]
    # 南北极各亮 2.5%，赤道略暗 1.5%——真实天王星极区确实更亮，但幅度必须很克制
    polar = 1.0 + 0.025 * np.abs(v - 0.5) * 2.0 - 0.015 * (1.0 - np.abs(v - 0.5) * 2.0)
    a = np.clip(a * polar, 0.0, 1.0)
    im = Image.fromarray((a * 255.0 + 0.5).astype(np.uint8))
    return im.filter(ImageFilter.UnsharpMask(radius=1.6, percent=28, threshold=2))


def main() -> None:
    neptune_src = TMP / "neptune_map_bjj.jpg"
    if not neptune_src.exists():
        raise SystemExit(f"缺少 {neptune_src}；先按脚本顶部 URL 下载 1800×900 的 jpg")

    neptune = grade_neptune(upscale(Image.open(neptune_src)))
    neptune.save(PLANETS / "neptune.jpg", quality=90, optimize=True)

    uranus_src = TMP / "uranus_src.jpg"
    if not uranus_src.exists():
        raise SystemExit(
            f"缺少 {uranus_src}；它是 Solar System Scope 的 2K 原始图，"
            "先 `git show <旧提交>:vendor/planets/uranus.jpg` 取出来再跑，避免把已调色的 4K 再调一遍"
        )
    uranus = grade_uranus(upscale(Image.open(uranus_src)))
    uranus.save(PLANETS / "uranus.jpg", quality=92, optimize=True)

    for name in ("neptune.jpg", "uranus.jpg"):
        p = PLANETS / name
        print(f"{name}: {p.stat().st_size / 1024:.0f} KB")


if __name__ == "__main__":
    main()
