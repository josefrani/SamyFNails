from PIL import Image
from pathlib import Path

ROOT = Path("app/src/main/res")
SOURCE = Path("app/src/main/assets/samyfnails-original-logo.png")
LEGACY_SIZES = {"mdpi": 48, "hdpi": 72, "xhdpi": 96, "xxhdpi": 144, "xxxhdpi": 192}
ADAPTIVE_SIZES = {"mdpi": 108, "hdpi": 162, "xhdpi": 216, "xxhdpi": 324, "xxxhdpi": 432}

def contain_logo(size, safe_fraction):
    logo = Image.open(SOURCE).convert("RGBA")
    # Preserve the complete artwork and aspect ratio; do not square-crop it.
    limit = int(size * safe_fraction)
    logo.thumbnail((limit, limit), Image.Resampling.LANCZOS)
    canvas = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    canvas.alpha_composite(logo, ((size - logo.width) // 2, (size - logo.height) // 2))
    return canvas

for density, size in LEGACY_SIZES.items():
    folder = ROOT / f"mipmap-{density}"
    folder.mkdir(parents=True, exist_ok=True)
    contain_logo(size * 4, 0.86).resize((size, size), Image.Resampling.LANCZOS).save(
        folder / "ic_launcher.png", optimize=True
    )

for density, size in ADAPTIVE_SIZES.items():
    folder = ROOT / f"mipmap-{density}"
    folder.mkdir(parents=True, exist_ok=True)
    contain_logo(size, 0.61).save(folder / "ic_launcher_foreground.png", optimize=True)

print("Generated full-artwork launcher icons with transparent backgrounds and adaptive foreground layers.")
