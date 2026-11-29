"""
Art pipeline: build the bitmap win font (BMFont .xml + .png, family "winFont")
from the Scenario glyph sheet art/raw/font_glyphs.png.

    python scripts/art/font.py        (from the project root)

The sheet is a 5x3 grid: 0 1 2 3 4 / 5 6 7 8 9 / . , x (two empty cells).
Digits are monospaced (a counting amount never jitters) and everything sits
on the digits' baseline. The metrics keep the proportions of the kit's old
win font (size vs glyph height, line height, base), so every BitmapText in
the game keeps its size and placement.
"""
import os
import numpy as np
from PIL import Image

import slicelib as S

ROOT = "."
SRC = "raw/font_glyphs.png"
OUT = "out/static/fonts"
ORDER = ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9", ".", ",", "x", None, None]
H = 160  # digit height in the atlas, px
# Old font: size 72, digit height 265, lineHeight 76, base 59 — keep those ratios.
SIZE = round(H * 72 / 265)
LINE_H = round(H * 76 / 265)
BASE = round(H * 59 / 265)


def clear_counters(im: Image.Image) -> Image.Image:
    """Make only the digits' COUNTERS transparent (the white inside 0 6 8 9 4 …).
    A counter is a near-pure-white region whose surrounding ring is the dark outline;
    the glossy highlights on the cream faces are white too but sit on light pixels, so they stay."""
    import cv2
    a = np.asarray(im).copy()
    rgb = a[..., :3].astype(np.int16)
    mn, mx = rgb.min(axis=2), rgb.max(axis=2)
    white = ((mn > 228) & (mx - mn < 22)).astype(np.uint8)
    n, lab = cv2.connectedComponents(white, connectivity=8)
    lum = rgb.mean(axis=2)
    k = np.ones((7, 7), np.uint8)
    for i in range(1, n):
        comp = (lab == i).astype(np.uint8)
        if comp.sum() < 30:
            continue
        ring = (cv2.dilate(comp, k) > 0) & (comp == 0)
        if ring.any() and np.median(lum[ring]) < 120:
            grow = cv2.dilate(comp, np.ones((3, 3), np.uint8)) > 0
            a[grow & (lum > 150), 3] = 0
    return Image.fromarray(a, "RGBA")


def main() -> None:
    sheet = S.remove_white(Image.open(SRC))
    a = np.asarray(sheet)[..., 3].astype(np.float32)
    xs, ys = S.splits(a.sum(axis=0), 5), S.splits(a.sum(axis=1), 3)
    raw = {}
    k = 0
    for r in range(3):
        for c in range(5):
            ch = ORDER[k]
            k += 1
            if ch is None:
                continue
            raw[ch] = clear_counters(S.trim(sheet.crop((xs[c], ys[r], xs[c + 1], ys[r + 1])), pad=2))
    scale = H / float(np.median([raw[d].height for d in "0123456789"]))
    glyphs = {ch: im.resize((max(1, round(im.width * scale)), max(1, round(im.height * scale))), Image.LANCZOS) for ch, im in raw.items()}
    adv_digit = round(max(glyphs[d].width for d in "0123456789") * 0.9)

    # Pack in one row-wrapped atlas.
    W = 1024
    x = y = row_h = 0
    places = {}
    for ch, im in glyphs.items():
        if x + im.width + 2 > W:
            x, y, row_h = 0, y + row_h + 2, 0
        places[ch] = (x, y)
        x += im.width + 2
        row_h = max(row_h, im.height)
    atlas = Image.new("RGBA", (W, y + row_h + 2), (0, 0, 0, 0))
    for ch, im in glyphs.items():
        atlas.paste(im, places[ch])
    atlas.save(os.path.join(OUT, "winFont.png"))

    lines = [
        f'<?xml version="1.0"?>',
        f"<font>",
        f'  <info face="winFont" size="{SIZE}" bold="0" italic="0" charset="" unicode="1" stretchH="100" smooth="1" aa="1" padding="0,0,0,0" spacing="2,2"/>',
        f'  <common lineHeight="{LINE_H}" base="{BASE}" scaleW="{atlas.width}" scaleH="{atlas.height}" pages="1" packed="0"/>',
        f'  <pages><page id="0" file="winFont.png"/></pages>',
        f'  <chars count="{len(glyphs) + 1}">',
        f'    <char id="32" x="0" y="0" width="0" height="0" xoffset="0" yoffset="0" xadvance="{round(adv_digit * 0.4)}" page="0" chnl="15"/>',
    ]
    for ch, im in glyphs.items():
        px, py = places[ch]
        if ch.isdigit():
            adv = adv_digit
        elif ch == "x":
            adv = im.width + 4
        else:
            adv = round(adv_digit * 0.5)
        xoff = (adv - im.width) // 2
        # Bottom-aligned on the digits' bottom; the comma hangs a little below it.
        yoff = H - im.height + (round(H * 0.12) if ch == "," else 0) - 1
        lines.append(f'    <char id="{ord(ch)}" x="{px}" y="{py}" width="{im.width}" height="{im.height}" xoffset="{xoff}" yoffset="{yoff}" xadvance="{adv}" page="0" chnl="15"/>')
    lines += ["  </chars>", "</font>", ""]
    with open(os.path.join(OUT, "winFont.xml"), "w") as f:
        f.write("\n".join(lines))
    print(f"winFont: {len(glyphs)} glyphs, size {SIZE}, atlas {atlas.width}x{atlas.height}")


if __name__ == "__main__":
    main()
