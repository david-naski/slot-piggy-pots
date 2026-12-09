"""Copy the artist's final Spine exports into public/assets/spine with lowercase file names.

    python scripts/import-final-rigs.py <folder> [<folder> ...]

Each folder holds <Name>.json / .atlas / .webp. Hosting is case sensitive, so the
files are stored lowercase and the atlas page line is rewritten to match.
The exports are premultiplied; the game runs them straight alpha, so every page is
un-premultiplied and its atlas is rewritten to pma:false. That also removes the
fringes the lossy colour in transparent pixels gave under premultiplied blending.
"""
import shutil
import sys
from pathlib import Path

import numpy as np
from PIL import Image

OUT = Path(__file__).resolve().parent.parent / "public" / "assets" / "spine"

for folder in sys.argv[1:]:
    for atlas in sorted(Path(folder).glob("*.atlas")):
        stem = atlas.stem
        low = stem.lower()
        text = atlas.read_text(encoding="utf-8").replace("\r\n", "\n")
        pages = [line for line in text.split("\n") if line.endswith((".webp", ".png"))]
        for page in pages:
            px = np.asarray(Image.open(atlas.parent / page).convert("RGBA")).astype(np.float32)
            alpha = px[..., 3:4]
            px[..., :3] = np.where(alpha > 0, np.minimum(255, px[..., :3] * 255 / np.maximum(alpha, 1)), 0)
            clean = Image.fromarray(px.round().astype(np.uint8), "RGBA")
            clean.save((OUT / page.lower()).with_suffix(".webp"), quality=92, alpha_quality=100, exact=True, method=6)
            text = text.replace(page, page.lower())
        text = text.replace("pma:true", "pma:false")
        (OUT / f"{low}.atlas").write_text(text, encoding="utf-8", newline="\n")
        shutil.copyfile(atlas.with_suffix(".json"), OUT / f"{low}.json")
        print(f"{stem} -> {low} ({len(pages)} page)")
