from PIL import Image, ImageDraw
from pathlib import Path

ROOT = Path("app/src/main/res")
# Use the same current, full-colour logo as the two-second splash.
SOURCE = Path("app/src/main/assets/samyfnails-original-logo.png")
SIZES = {"mdpi": 48, "hdpi": 72, "xhdpi": 96, "xxhdpi": 144, "xxxhdpi": 192}

def make_icon(size):
    logo = Image.open(SOURCE).convert("RGBA")

    # Center-crop to a square, then make the corners transparent. This keeps
    # the original artwork and colours without a tinted square background.
    side = min(logo.width, logo.height)
    left = (logo.width - side) // 2
    top = (logo.height - side) // 2
    logo = logo.crop((left, top, left + side, top + side))

    # Render larger before downsampling for clean circular edges.
    render_size = size * 4
    logo = logo.resize((render_size, render_size), Image.Resampling.LANCZOS)
    mask = Image.new("L", (render_size, render_size), 0)
    ImageDraw.Draw(mask).ellipse((1, 1, render_size - 2, render_size - 2), fill=255)
    logo.putalpha(mask)

    inset = int(render_size * 0.035)
    logo.thumbnail((render_size - inset * 2, render_size - inset * 2), Image.Resampling.LANCZOS)
    canvas = Image.new("RGBA", (render_size, render_size), (0, 0, 0, 0))
    canvas.alpha_composite(logo, ((render_size - logo.width) // 2, (render_size - logo.height) // 2))
    return canvas.resize((size, size), Image.Resampling.LANCZOS)

for density, size in SIZES.items():
    folder = ROOT / f"mipmap-{density}"
    folder.mkdir(parents=True, exist_ok=True)
    make_icon(size).save(folder / "ic_launcher.png", optimize=True)

print("Generated circular Android launcher icons from the current full-colour Samy FNails logo.")
