from PIL import Image
from pathlib import Path

ROOT = Path("app/src/main/res")
SOURCE = Path("app/src/main/assets/samyfnails-original-logo.png")
LEGACY_SIZES = {"mdpi": 48, "hdpi": 72, "xhdpi": 96, "xxhdpi": 144, "xxxhdpi": 192}
ADAPTIVE_SIZES = {"mdpi": 108, "hdpi": 162, "xhdpi": 216, "xxhdpi": 324, "xxxhdpi": 432}

def full_image(size):
    # Use the complete supplied logo image as the icon artwork.
    # No circular crop, alpha mask, transparent exterior, or added color tile.
    source = Image.open(SOURCE).convert("RGB")
    return source.resize((size, size), Image.Resampling.LANCZOS).convert("RGBA")

for density, size in LEGACY_SIZES.items():
    folder = ROOT / f"mipmap-{density}"
    folder.mkdir(parents=True, exist_ok=True)
    full_image(size * 4).resize((size, size), Image.Resampling.LANCZOS).save(
        folder / "ic_launcher_legacy.png", optimize=True
    )

# Keep adaptive foreground fully opaque and edge-to-edge as well. Android may
# apply the device's standard launcher silhouette, but the source itself has
# no transparent area and no separately generated colored background.
for density, size in ADAPTIVE_SIZES.items():
    folder = ROOT / f"mipmap-{density}"
    folder.mkdir(parents=True, exist_ok=True)
    full_image(size).save(folder / "ic_launcher_foreground.png", optimize=True)

print("Generated full-image, opaque launcher icons.")
