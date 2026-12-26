from PIL import Image, ImageDraw
from pathlib import Path

ROOT = Path("app/src/main/res")
SOURCE = Path("app/src/main/assets/samyfnails-original-logo.png")
LEGACY_SIZES = {"mdpi": 48, "hdpi": 72, "xhdpi": 96, "xxhdpi": 144, "xxxhdpi": 192}
ADAPTIVE_SIZES = {"mdpi": 108, "hdpi": 162, "xhdpi": 216, "xxhdpi": 324, "xxxhdpi": 432}
# The artwork itself has a pale pink circular field. Keep that color behind the
# adaptive foreground so Android never substitutes black for transparent pixels.
ADAPTIVE_BACKGROUND = "#F7C9E0"

def circular_artwork(size):
    source = Image.open(SOURCE).convert("RGBA")
    # The supplied logo is almost square; trim only the excess vertical canvas,
    # preserving the complete circular border and all lettering/artwork.
    side = min(source.width, source.height)
    left = (source.width - side) // 2
    top = (source.height - side) // 2
    source = source.crop((left, top, left + side, top + side))
    source = source.resize((size, size), Image.Resampling.LANCZOS)

    # Antialiased circular alpha mask: no square corners or opaque rectangle.
    scale = 4
    mask = Image.new("L", (size * scale, size * scale), 0)
    draw = ImageDraw.Draw(mask)
    draw.ellipse((0, 0, size * scale - 1, size * scale - 1), fill=255)
    mask = mask.resize((size, size), Image.Resampling.LANCZOS)
    source.putalpha(mask)
    return source

for density, size in LEGACY_SIZES.items():
    folder = ROOT / f"mipmap-{density}"
    folder.mkdir(parents=True, exist_ok=True)
    circular_artwork(size * 4).resize((size, size), Image.Resampling.LANCZOS).save(
        folder / "ic_launcher_legacy.png", optimize=True
    )

for density, size in ADAPTIVE_SIZES.items():
    folder = ROOT / f"mipmap-{density}"
    folder.mkdir(parents=True, exist_ok=True)
    canvas = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    # Android's adaptive safe zone is about 2/3 of the canvas. Keep the whole
    # circular logo inside it; the pink background layer fills the round mask.
    logo_size = round(size * 0.66)
    logo = circular_artwork(logo_size)
    canvas.alpha_composite(logo, ((size - logo_size) // 2, (size - logo_size) // 2))
    canvas.save(folder / "ic_launcher_foreground.png", optimize=True)

print("Generated circular full-logo launcher icons with no square artwork background.")
