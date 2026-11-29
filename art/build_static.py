"""Rebuild the static art the client still reads as frames/textures (atlas/main + textures/*) from the new cut layers.
Frame NAMES stay (panelFront, symbols-*, boardSign ...) so the code only needs geometry constants retuned."""
import json, os
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

OLD = "/home/claude/pp/slot-piggy-pots/public/assets"
OUT = "out/static"
os.makedirs(f"{OUT}/atlas", exist_ok=True)
os.makedirs(f"{OUT}/textures", exist_ok=True)
L = lambda n: Image.open(f"cut/{n}.png").convert("RGBA")
cut = json.load(open("cut/cut.json"))

old = json.load(open(f"{OLD}/atlas/main.json"))
sheet = Image.open(f"{OLD}/atlas/main.png").convert("RGBA")
frames = {}  # name -> (image on its source canvas, trimmed?)
for n, f in old["frames"].items():
    r = f["frame"]
    im = sheet.crop((r["x"], r["y"], r["x"] + r["w"], r["y"] + r["h"]))
    canvas = Image.new("RGBA", (f["sourceSize"]["w"], f["sourceSize"]["h"]), (0, 0, 0, 0))
    canvas.alpha_composite(im, (f["spriteSourceSize"]["x"], f["spriteSourceSize"]["y"]))
    frames[n] = canvas


def contain(im, w, h):
    s = min(w / im.width, h / im.height)
    return im.resize((max(1, round(im.width * s)), max(1, round(im.height * s))), Image.LANCZOS)


def on_canvas(im, cw, ch, fw, fh):
    c = Image.new("RGBA", (cw, ch), (0, 0, 0, 0))
    im = contain(im, fw, fh)
    c.alpha_composite(im, ((cw - im.width) // 2, (ch - im.height) // 2))
    return c

# symbol stills: 367x348 canvas (one cell); coin 290 px
for n, sp, box in [("H1", "H1", 330), ("H2", "H2", 330), ("H3", "H3", 330), ("H4", "H4", 320), ("H5", "H5", 320),
                   ("L1", "L1", 196), ("L2", "L2", 196), ("L3", "L3", 196), ("L4", "L4", 196), ("wild", "W", 340),
                   ("chest", "C", 330), ("qh", "QH", 290), ("sc1", "S1", 300), ("sc2", "S2", 300), ("sc3", "S3", 300)]:
    frames[f"symbols-{n}"] = on_canvas(L(sp), 367, 348, box, box)

# the bonus's special chip, shown as a 5 % tease on the spinning bonus cells (same canvas/box as the gold coin)
for t, sp in ((1, "MULT"), (2, "COLLECT_BLUE"), (3, "COLLECT_GREEN")):
    frames[f"chip-{t}"] = on_canvas(L(sp), 367, 348, 290, 290)

# the Column bonus collectors under the reels: golden piggy bank, empty / full of coins
# one pixel scale for both (the bodies match), bottoms aligned; the coins of the full one rise above
_pe, _pf = L("PIGBANK_EMPTY"), L("PIGBANK_FULL")
for _name, _im in (("pigbank-empty", _pe), ("pigbank-full", _pf)):
    _k = (270 if _name == "pigbank-empty" else 300) / _im.width  # the full one is the same pig plus coins at its side
    _im = _im.resize((round(_im.width * _k), round(_im.height * _k)), Image.LANCZOS)
    _c = Image.new("RGBA", (367, 440), (0, 0, 0, 0))
    _c.alpha_composite(_im, ((367 - _im.width) // 2, 440 - 10 - _im.height))
    frames[_name] = _c

# reel frames: FRAME stretched so its window = the reel window (+ overlap)
fr = L("FRAME")
inner = cut["FRAME"]["inner"]
offsets = {}
for name, gw, gh in (("panelFront", 590, 440), ("panelBonus1", 605, 448)):
    ov = 6
    sx = (gw + 2 * ov) / (inner[2] - inner[0])
    sy = (gh + 2 * ov) / (inner[3] - inner[1])
    im = fr.resize((round(fr.width * sx), round(fr.height * sy)), Image.LANCZOS)
    frames[name] = im
    wcx, wcy = (inner[0] + inner[2]) / 2 * sx, (inner[1] + inner[3]) / 2 * sy
    # FRONT_OFFSET = where the frame's centre sits relative to the window centre
    offsets[name] = (round(im.width / 2 - wcx, 1), round(im.height / 2 - wcy, 1), im.size)

frames["boardSign"] = L("COUNTER").resize((176, 78), Image.LANCZOS)
frames["vaultBoard"] = L("COUNTER").resize((638, 270), Image.LANCZOS)
frames["fsCounter"] = L("HEAD_SIGN").resize((205, 202), Image.LANCZOS)
frames["sellupBg"] = L("HEAD_SIGN").resize((553, 430), Image.LANCZOS)
for fname, card in (("bonusRaven", "CARD_COLUMN"), ("bonusWolf", "CARD_COLLECT"), ("bonusBull", "CARD_MULTY")):
    c = L(card)
    top = c.crop((0, 0, c.width, int(c.height * 0.215)))
    a = np.asarray(top).copy()
    fade = 30  # the card body below the title fades out
    a[-fade:, :, 3] = (a[-fade:, :, 3] * np.linspace(1, 0, fade)[:, None]).astype(np.uint8)
    top = Image.fromarray(a, "RGBA")
    frames[fname] = on_canvas(top, 573, 178, 573, 178)

# loading frame: a gold rounded rim
lf = Image.new("RGBA", (425 * 2, 56 * 2), (0, 0, 0, 0))
d = ImageDraw.Draw(lf)
d.rounded_rectangle((4, 4, lf.width - 5, lf.height - 5), 40, outline=(255, 214, 110, 255), width=10)
d.rounded_rectangle((12, 12, lf.width - 13, lf.height - 13), 32, outline=(150, 70, 20, 255), width=3)
frames["loadingFrame"] = lf.resize((425, 56), Image.LANCZOS)

# pack (simple shelves, 2048 wide), trimmed frames
items = []
for n, im in frames.items():
    b = im.getchannel("A").getbbox() or (0, 0, 1, 1)
    items.append((n, im, b))
items.sort(key=lambda t: -(t[2][3] - t[2][1]))
W = 2048
x = y = 1
row = 0
place = {}
for n, im, b in items:
    w, h = b[2] - b[0], b[3] - b[1]
    if x + w + 1 > W:
        x, y, row = 1, y + row + 2, 0
    place[n] = (x, y)
    x += w + 2
    row = max(row, h)
H = 1 << (y + row + 2 - 1).bit_length()
page = Image.new("RGBA", (W, H), (0, 0, 0, 0))
out = {"frames": {}, "meta": {"image": "main.png", "format": "RGBA8888", "size": {"w": W, "h": H}, "scale": "1"}}
for n, im, b in items:
    px, py = place[n]
    page.alpha_composite(im.crop(b), (px, py))
    w, h = b[2] - b[0], b[3] - b[1]
    out["frames"][n] = {"frame": {"x": px, "y": py, "w": w, "h": h}, "rotated": False, "trimmed": (w, h) != im.size,
                        "spriteSourceSize": {"x": b[0], "y": b[1], "w": w, "h": h}, "sourceSize": {"w": im.width, "h": im.height}}
page.save(f"{OUT}/atlas/main.png", optimize=True)
json.dump(out, open(f"{OUT}/atlas/main.json", "w"))

# textures
def bg(src, name):
    im = Image.open(src).convert("RGB")
    im = im.resize((2048, round(2048 * im.height / im.width)), Image.LANCZOS)
    im.save(f"{OUT}/textures/{name}.jpg", quality=86)
bg("raw/bg_main.png", "Background1")
if os.path.exists("raw/bg_bonus.png"):
    bg("raw/bg_bonus.png", "Background2")
# reel well: deep magenta -> plum
g = Image.new("RGB", (662, 471))
for yy in range(471):
    t = yy / 470
    c = tuple(int(a + (b - a) * t) for a, b in zip((74, 16, 66), (30, 6, 36)))
    ImageDraw.Draw(g).line([(0, yy), (662, yy)], fill=c)
g.save(f"{OUT}/textures/panelBack.jpg", quality=90)
lb = Image.new("RGB", (398, 30))
for xx in range(398):
    t = xx / 397
    ImageDraw.Draw(lb).line([(xx, 0), (xx, 30)], fill=tuple(int(a + (b - a) * t) for a, b in zip((255, 80, 190), (255, 210, 90))))
lb.save(f"{OUT}/textures/loadingBar.jpg", quality=90)
print(json.dumps(offsets), (W, H))
