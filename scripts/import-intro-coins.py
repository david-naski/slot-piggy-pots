"""Intro cards: the three scatter coins as high-resolution stills from the artist's Symbols.psd.
python -I scripts/import-intro-coins.py <Symbols.psd>"""
import sys
from pathlib import Path

from PIL import Image
from psd_tools import PSDImage

OUT = Path(__file__).resolve().parent.parent / "public" / "assets" / "textures"
LAYERS = {1: "Red scatter", 2: "Blue scatter", 3: "Green scatter"}
WIDTH = 420

psd = PSDImage.open(sys.argv[1])
found = {l.name: l for l in psd.descendants() if not l.is_group()}
for bonus, name in LAYERS.items():
    im = found[name].topil().convert("RGBA")
    im = im.crop(im.getbbox())
    # Downscale on premultiplied alpha so the edge keeps no fringe.
    im = im.convert("RGBa").resize((WIDTH, round(im.height * WIDTH / im.width)), Image.LANCZOS).convert("RGBA")
    im.save(OUT / f"introCoin{bonus}.webp", quality=95, alpha_quality=100, exact=True, method=6)
    print(bonus, name, im.size)
