"""生成便签贴图标（PNG + ICO）。用法：python3 dev/make_icons.py"""
from pathlib import Path
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
ICONS = ROOT / "src-tauri" / "icons"
ICONS.mkdir(parents=True, exist_ok=True)

SIZE = 512
img = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
d = ImageDraw.Draw(img)

# 阴影
d.rounded_rectangle((56, 72, 464, 468), radius=56, fill=(90, 70, 20, 60))
# 便签主体
d.rounded_rectangle((48, 52, 456, 448), radius=52, fill=(255, 213, 79, 255))
# 顶部胶带
d.rounded_rectangle((176, 24, 336, 92), radius=18, fill=(255, 239, 168, 235))
# 右下折角
d.polygon([(456, 340), (456, 448), (348, 448)], fill=(240, 180, 40, 255))
d.polygon([(456, 340), (348, 448), (376, 328)], fill=(255, 232, 140, 255))
# 横线
for i, y in enumerate((176, 236, 296)):
    w = 280 if i < 2 else 200
    d.rounded_rectangle((112, y, 112 + w, y + 22), radius=11, fill=(122, 92, 20, 190))

img.resize((512, 512), Image.LANCZOS).save(ICONS / "icon.png")
for size, name in ((32, "32x32.png"), (128, "128x128.png"), (256, "128x128@2x.png")):
    img.resize((size, size), Image.LANCZOS).save(ICONS / name)
img.resize((256, 256), Image.LANCZOS).save(
    ICONS / "icon.ico", sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)]
)
print("icons written to", ICONS)
