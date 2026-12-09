"""
import-assets — bring an art drop (Cocos Creator export) into public/assets.

    python scripts/import-assets.py "<path to the assets folder>"

What it does (re-runnable; it only writes under public/assets):
  atlas/                        -> skipped (the drop's sheet is no longer used)
  newSpine/**/<rig>.{json,atlas,png} -> spine/<rig>.* (flattened, lower-cased);
                                   `newWins` wins over the older `wins` folder
  Textures/*.jpg                -> textures/*.jpg

Spine atlases are checked against their pages: several rigs (the reel symbols)
were exported with `pma:true` over straight-alpha PNGs, which renders dark
fringes. Where the pixels are not premultiplied the copied atlas is rewritten
to `pma:false` (needs Pillow + numpy; skipped with a "?" without them).

Cocos `.meta` files are skipped.
"""
import json
import re
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "public" / "assets"
# Folders whose rigs are superseded by another folder with the same file names.
SUPERSEDED = {"wins"}


def is_premultiplied(png: Path) -> bool | None:
    """True when no translucent pixel is brighter than its alpha (None = cannot tell)."""
    try:
        import numpy as np
        from PIL import Image
    except ImportError:
        return None
    px = np.asarray(Image.open(png).convert("RGBA")).astype(int)
    alpha = px[..., 3]
    translucent = (alpha > 0) & (alpha < 250)
    if not translucent.any():
        return None
    brighter = (px[..., :3].max(axis=2) > alpha + 2) & translucent
    return brighter.sum() / translucent.sum() < 0.01


def copy_spine(src: Path) -> list[str]:
    dst = OUT / "spine"
    dst.mkdir(parents=True, exist_ok=True)
    rigs = []
    for skeleton in sorted((src / "newSpine").rglob("*.json")):
        if SUPERSEDED & set(p.name for p in skeleton.parents):
            continue
        rig = skeleton.stem.lower()
        folder = skeleton.parent
        # File names differ in case between skeleton and atlas (Panel.json / panel.atlas).
        siblings = {p.name.lower(): p for p in folder.iterdir()}
        atlas = siblings[f"{rig}.atlas"]
        shutil.copyfile(skeleton, dst / f"{rig}.json")
        shutil.copyfile(atlas, dst / f"{rig}.atlas")
        text = atlas.read_text()
        note = ""
        for page in re.findall(r"^(\S+\.png)$", text, flags=re.M):
            shutil.copyfile(siblings[page.lower()], dst / page)
            pma = is_premultiplied(dst / page)
            if pma is None:
                note = "?"
            elif "pma:true" in text and not pma:
                (dst / f"{rig}.atlas").write_text(text.replace("pma:true", "pma:false"))
                note = "(pma off)"
        rigs.append(f"{rig}{note}")
    return rigs


def copy_textures(src: Path) -> int:
    dst = OUT / "textures"
    dst.mkdir(parents=True, exist_ok=True)
    files = sorted((src / "Textures").glob("*.jpg"))
    for f in files:
        shutil.copyfile(f, dst / f.name)
    return len(files)


def main() -> None:
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    src = Path(sys.argv[1])
    print(f"spine: {', '.join(copy_spine(src))}")
    print(f"textures: {copy_textures(src)} files")


if __name__ == "__main__":
    main()
