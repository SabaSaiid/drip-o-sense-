"""Trim the transparent edges of build/art/*.png and save them as WebP for the website."""
import pathlib

from PIL import Image

ROOT = pathlib.Path(__file__).resolve().parents[1]
OUT = ROOT / "dashboard/public/art"
OUT.mkdir(parents=True, exist_ok=True)
for name in ("hero", "weigh", "count", "warn", "blocked", "team", "i_drop", "i_bell", "i_heart", "i_clock"):
    image = Image.open(ROOT / f"build/art/{name}.png").convert("RGBA")
    image = image.crop(image.getchannel("A").point(lambda a: 255 if a > 8 else 0).getbbox())
    image.save(OUT / f"{name}.webp", quality=86, method=6)
    print(name, image.size, (OUT / f"{name}.webp").stat().st_size // 1024, "KB")
