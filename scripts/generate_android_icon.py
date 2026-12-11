from PIL import Image, ImageDraw, ImageFont
from pathlib import Path

ROOT = Path("app/src/main/res")
SIZES = {"mdpi": 48, "hdpi": 72, "xhdpi": 96, "xxhdpi": 144, "xxxhdpi": 192}
FONT_BOLD = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
FONT_REG = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"

def make_icon(size):
    # Rich violet tile with a subtle lilac highlight and a clean salon identity.
    im = Image.new("RGB", (size, size), "#7655A8")
    d = ImageDraw.Draw(im)
    d.rounded_rectangle((1, 1, size-2, size-2), radius=int(size*.23), fill="#8060B5", outline="#DCCCF2", width=max(1, size//48))
    d.ellipse((int(size*.67), int(size*.08), int(size*.93), int(size*.34)), fill="#A98BD2")
    # small sparkle
    cx, cy = int(size*.80), int(size*.21)
    d.polygon([(cx,cy-int(size*.09)),(cx+int(size*.025),cy-int(size*.025)),(cx+int(size*.09),cy),(cx+int(size*.025),cy+int(size*.025)),(cx,cy+int(size*.09)),(cx-int(size*.025),cy+int(size*.025)),(cx-int(size*.09),cy),(cx-int(size*.025),cy-int(size*.025))], fill="#FFF5FF")
    # Main brand lettering
    f1 = ImageFont.truetype(FONT_BOLD, max(9, int(size*.245)))
    f2 = ImageFont.truetype(FONT_BOLD, max(6, int(size*.105)))
    title = "SAMY"
    box = d.textbbox((0,0), title, font=f1, stroke_width=0)
    d.text(((size-(box[2]-box[0]))/2, size*.31), title, font=f1, fill="#FFFFFF")
    sub = "NAILS"
    box2 = d.textbbox((0,0), sub, font=f2)
    d.text(((size-(box2[2]-box2[0]))/2, size*.66), sub, font=f2, fill="#F5EFFF")
    # delicate underline
    y = int(size*.83)
    d.rounded_rectangle((int(size*.28), y, int(size*.72), y+max(1,size//48)), radius=max(1,size//96), fill="#E8D9FA")
    return im

for density, size in SIZES.items():
    folder = ROOT / f"mipmap-{density}"
    folder.mkdir(parents=True, exist_ok=True)
    make_icon(size).save(folder / "ic_launcher.png", optimize=True)
print("Generated SAMY NAILS launcher icons for all Android densities.")
