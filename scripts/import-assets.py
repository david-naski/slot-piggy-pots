"""
import-assets — bring an art drop (Cocos Creator export) into public/assets.

    python scripts/import-assets.py "<path to the assets folder>"

What it does (re-runnable; it only writes under public/assets):
  atlas/main.plist + main.png   -> atlas/main.json (Pixi spritesheet) + main.png
                                   frame names lose the "main-" prefix and ".png"
                                   ("main-symbols-H1.png" -> "symbols-H1")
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
import plistlib
import re
import shutil
import sys
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / "public" / "assets"
# Folders whose rigs are superseded by another folder with the same file names.
SUPERSEDED = {"wins"}


def nums(s: str) -> list[int]:
    return [int(float(x)) for x in re.findall(r"-?\d+\.?\d*", s)]


def convert_atlas(src: Path) -> int:
    pl = plistlib.load(open(src / "atlas" / "main.plist", "rb"))
    frames = {}
    for key, v in pl["frames"].items():
        name = re.sub(r"^main-", "", key).removesuffix(".png")
        x, y, w, h = nums(v["textureRect"])
        sw, sh = nums(v["spriteSourceSize"])
        ox, oy = nums(v["spriteOffset"])  # trimmed centre minus source centre, y up
        frames[name] = {
            "frame": {"x": x, "y": y, "w": w, "h": h},
            "rotated": bool(v["textureRotated"]),
            "trimmed": (w, h) != (sw, sh),
            "spriteSourceSize": {"x": round((sw - w) / 2 + ox), "y": round((sh - h) / 2 - oy), "w": w, "h": h},
            "sourceSize": {"w": sw, "h": sh},
        }
    tw, th = nums(pl["metadata"]["size"])
    dst = OUT / "atlas"
    dst.mkdir(parents=True, exist_ok=True)
    meta = {"image": "main.png", "format": "RGBA8888", "size": {"w": tw, "h": th}, "scale": "1"}
    (dst / "main.json").write_text(json.dumps({"frames": frames, "meta": meta}, indent=1))
    shutil.copyfile(src / "atlas" / "main.png", dst / "main.png")
    return len(frames)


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
    print(f"atlas: {convert_atlas(src)} frames")
    print(f"spine: {', '.join(copy_spine(src))}")
    print(f"textures: {copy_textures(src)} files")


if __name__ == "__main__":
    main()
