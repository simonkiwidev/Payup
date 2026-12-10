"""Build the PWA / favicon icons from assets/icon-source.jpg (square artwork on a pale green background).

Usage: python3 scripts/make-icons.py   (needs Pillow)
"""
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "assets" / "icon-source.jpg"
OUT = ROOT / "public"
BG = (225, 232, 216)  # artwork background colour (#E1E8D8)

src = Image.open(SRC).convert("RGB")
W, H = src.size
cx, cy = 0.500 * W, 0.509 * H  # centre of the hands + coin

# fade the photo's slightly darker edges into the flat background so padding has no seam
FEATHER = Image.new("L", (W, H), 0)
_f = round(0.08 * W)
for i in range(_f):
    v = round(255 * i / _f)
    FEATHER.paste(v, (i, i, W - i, H - i))


def crop(side_frac: float) -> Image.Image:
    """Square crop of side side_frac*W around the artwork centre, padding with BG if needed."""
    side = round(side_frac * W)
    canvas = Image.new("RGB", (side, side), BG)
    left, top = round(cx - side / 2), round(cy - side / 2)
    canvas.paste(src, (-left, -top), FEATHER)
    return canvas


def save(img: Image.Image, size: int, name: str):
    img.resize((size, size), Image.LANCZOS).save(OUT / name, optimize=True)
    print("wrote", name)


app = crop(0.89)        # artwork fills ~82% of the icon
maskable = crop(1.20)   # artwork inside the 80% safe zone for Android masks
coin = crop(0.30)       # just the split coin, readable at favicon sizes

save(app, 192, "pwa-192.png")
save(app, 512, "pwa-512.png")
save(maskable, 512, "pwa-maskable-512.png")
save(app, 180, "apple-touch-icon.png")
save(app, 192, "logo.png")
save(coin, 48, "favicon-48.png")
save(coin, 32, "favicon-32.png")
