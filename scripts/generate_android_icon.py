from PIL import Image
from pathlib import Path

ROOT = Path("app/src/main/res")
SOURCE = Path("app/src/main/assets/samyfnails-original-logo.png")
SIZES = {"mdpi": 48, "hdpi": 72, "xhdpi": 96, "xxhdpi": 144, "xxxhdpi": 192}

def make_icon(size):
    # Keep the complete original circular logo inside Android's launcher mask.
    logo = Image.open(SOURCE).convert("RGB")
    inset = int(size * 0.12)
    inner = size - inset * 2
    logo = logo.resize((inner, inner), Image.Resampling.LANCZOS)
    canvas = Image.new("RGB", (size, size), "#F7DDEA")
    canvas.paste(logo, ((size - inner) // 2, (size - inner) // 2))
    return canvas

for density, size in SIZES.items():
    folder = ROOT / f"mipmap-{density}"
    folder.mkdir(parents=True, exist_ok=True)
    make_icon(size).save(folder / "ic_launcher.png", optimize=True)

print("Generated Android launcher icons using Samy FNails' original logo.")
