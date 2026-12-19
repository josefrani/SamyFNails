from PIL import Image
from pathlib import Path

ROOT = Path("app/src/main/res")
SOURCE = Path("app/src/main/assets/samyfnails-original-logo.png")
SIZES = {"mdpi": 48, "hdpi": 72, "xhdpi": 96, "xxhdpi": 144, "xxxhdpi": 192}

def make_icon(size):
    # Preserve the original logo's transparency: no colored square or frame.
    logo = Image.open(SOURCE).convert("RGBA")
    alpha = logo.getchannel("A")
    bounds = alpha.getbbox()
    if bounds:
        logo = logo.crop(bounds)

    inset = int(size * 0.06)
    available = size - inset * 2
    logo.thumbnail((available, available), Image.Resampling.LANCZOS)

    canvas = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    x = (size - logo.width) // 2
    y = (size - logo.height) // 2
    canvas.alpha_composite(logo, (x, y))
    return canvas

for density, size in SIZES.items():
    folder = ROOT / f"mipmap-{density}"
    folder.mkdir(parents=True, exist_ok=True)
    make_icon(size).save(folder / "ic_launcher.png", optimize=True)

print("Generated transparent Android launcher icons with the original Samy FNails logo.")
