#!/usr/bin/env python3
"""README banner from the Blender renders."""
import pathlib

from PIL import Image, ImageDraw, ImageFont

ASSETS = pathlib.Path(__file__).resolve().parents[1] / "docs/assets"
W, H = 1600, 520
exploded = Image.open(ASSETS / "renders/exploded.png").convert("RGB")
canvas = Image.new("RGB", (W, H), exploded.getpixel((5, 5)))
crop = exploded.crop((380, 140, 1100, 1030))
crop.thumbnail((W, H - 20))
canvas.paste(crop, (W - crop.width - 120, (H - crop.height) // 2))
draw = ImageDraw.Draw(canvas)
font_candidates = (
    "/System/Library/Fonts/Helvetica.ttc",
    "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
    "C:/Windows/Fonts/arial.ttf",
    "C:/Windows/Fonts/segoeui.ttf",
)
font_path = next((p for p in font_candidates if pathlib.Path(p).exists()), None)
load_font = lambda size: ImageFont.truetype(font_path, size) if font_path else ImageFont.load_default(size)
draw.text((90, 190), "Drip-Sense", font=load_font(110), fill="#16212b")
draw.text((96, 330), "Know before the IV bag runs out", font=load_font(40), fill="#16212b")
draw.text((96, 395), "Prototype software, CAD and simulation", font=load_font(28), fill="#52616d")
canvas.save(ASSETS / "banner.jpg", quality=92)
