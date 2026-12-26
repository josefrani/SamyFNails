from PIL import Image, ImageDraw
from pathlib import Path

ROOT = Path("app/src/main/res")
SOURCE = Path("app/src/main/assets/samyfnails-original-logo.png")
LEGACY_SIZES = {"mdpi": 48, "hdpi": 72, "xhdpi": 96, "xxhdpi": 144, "xxxhdpi": 192}
ADAPTIVE_SIZES = {"mdpi": 108, "hdpi": 162, "xhdpi": 216, "xxhdpi": 324, "xxxhdpi": 432}

def circular_artwork(size):
    source = Image.open(SOURCE).convert("RGBA")
    # The actual round logo is inset in the rectangular source canvas.
    # Crop to its outer circular border (not to the rectangular canvas), then
    # apply alpha outside that circle so Android cannot show a white/black tile.
    w, h = source.size
    # Source artwork: circular border centered approximately at (0.513w, 0.501h).
    cx, cy = w * 0.508, h * 0.501
    radius = min(w * 0.492, h * 0.459)
    left, top = cx - radius, cy - radius
    right, bottom = cx + radius, cy + radius
    source = source.crop((round(left), round(top), round(right), round(bottom)))
    source = source.resize((size, size), Image.Resampling.LANCZOS)

    scale = 4
    mask = Image.new("L", (size * scale, size * scale), 0)
    ImageDraw.Draw(mask).ellipse((0, 0, size * scale - 1, size * scale - 1), fill=255)
    source.putalpha(mask.resize((size, size), Image.Resampling.LANCZOS))
    return source

for density, size in LEGACY_SIZES.items():
    folder = ROOT / f"mipmap-{density}"
    folder.mkdir(parents=True, exist_ok=True)
    circular_artwork(size * 4).resize((size, size), Image.Resampling.LANCZOS).save(
        folder / "ic_launcher_legacy.png", optimize=True
    )

# Adaptive foreground is also transparent; Android applies only its own
# launcher silhouette. No colored square/background layer is generated.
for density, size in ADAPTIVE_SIZES.items():
    folder = ROOT / f"mipmap-{density}"
    folder.mkdir(parents=True, exist_ok=True)
    canvas = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    logo_size = round(size * 0.92)
    logo = circular_artwork(logo_size)
    canvas.alpha_composite(logo, ((size - logo_size) // 2, (size - logo_size) // 2))
    canvas.save(folder / "ic_launcher_foreground.png", optimize=True)

print("Generated edge-to-edge circular logo icons with transparent exterior.")
