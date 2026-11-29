"""Cut the Scenario sheets (art/raw) into transparent PNG layers (art/cut) for the Spine rigs and the static atlas."""
import json, os, sys
import numpy as np
from PIL import Image, ImageDraw
import slicelib as S

RAW, OUT = "raw", "cut"
SHEETS = [
    ("sheet_high.png", (0, 0, 1, 1), 3, 3, ["H1", "H2", "H3", "H4", "H5", "W", "S1", "S2", "S3"], 640),
    ("sheet_low.png", (0, 0, 1, 1), 3, 3, ["L1", "L2", "L4", "L3", "QH", "C", "COLLECT_BLUE", "COLLECT_GREEN", "MULT"], 640),
    ("logo_hall.png", (0, 0, 1, 1), 1, 1, ["LOGO"], 1400),  # "3 PIGGY HALL" (the PIGGY CASINO logo of logo_jackpots is unused)
    ("logo_jackpots.png", (0, 0.42, 1, 1), 2, 2, ["JP_GRAND", "JP_MAJOR", "JP_MINOR", "JP_MINI"], 900),
    ("win_banners.png", (0, 0, 1, 1), 2, 2, ["WIN_BIG", "WIN_MEGA", "WIN_EPIC", "WIN_TOTAL"], 1000),
    ("bonus_cards.png", (0, 0, 1, 1), 3, 1, ["CARD_COLLECT", "CARD_COLUMN", "CARD_MULTY"], 1000),
    ("pigs.png", (0, 0, 1, 1), 3, 1, ["PIG_ELVIS", "PIG_SHOWGIRL", "PIG_BOSS"], 4000),
    ("coin_piles.png", (0, 0, 1, 1), 5, 1, [f"PILE_{i}" for i in range(1, 6)], 4000),
    ("levels_elvis.png", (0, 0, 1, 1), 5, 1, [f"ELVIS_{i}" for i in range(1, 6)], 4000),
    ("levels_showgirl.png", (0, 0, 1, 1), 5, 1, [f"SHOWGIRL_{i}" for i in range(1, 6)], 4000),
    ("levels_boss.png", (0, 0, 1, 1), 5, 1, [f"BOSS_{i}" for i in range(1, 6)], 4000),
    ("pigbank.png", (0, 0, 1, 1), 2, 1, ["PIGBANK_EMPTY", "PIGBANK_FULL_OLD"], 640),
    ("pigbank_pile.png", (0, 0, 1, 1), 1, 1, ["PIGBANK_FULL"], 760),  # the gold pig with a pile of coins beside it
    ("ui_bits.png", (0, 0, 1, 1), 3, 1, ["HEAD_SIGN", "COUNTER", "BONUS_BANNER"], 1000),
]
S.HOLES = set()  # nothing here encloses background; clearing white holes punched the highlights
S.HALOS = set()
S.ROUND = set()

def keep_main(im):
    """Keep the largest blob and whatever lies inside its box (a neighbour's stray edge cut into the cell goes)."""
    import cv2
    a = (np.asarray(im)[..., 3] > 20).astype(np.uint8)
    n, lab, st, _ = cv2.connectedComponentsWithStats(a, 8)
    if n <= 2:
        return im
    k = 1 + int(np.argmax(st[1:, cv2.CC_STAT_AREA]))
    x, y, w, h = st[k, 0], st[k, 1], st[k, 2], st[k, 3]
    arr = np.asarray(im).copy()
    mask = np.zeros(a.shape, bool)
    mask[y:y + h, x:x + w] = True
    arr[~mask, 3] = 0
    return S.trim(Image.fromarray(arr, "RGBA"))


def despeckle(im, frac=0.004):
    import cv2
    a = (np.asarray(im)[..., 3] > 20).astype(np.uint8)
    n, lab, stats, _ = cv2.connectedComponentsWithStats(a, 8)
    if n <= 2:
        return im
    keep = np.zeros(n, bool)
    keep[1:] = stats[1:, cv2.CC_STAT_AREA] >= a.sum() * frac
    arr = np.asarray(im).copy()
    arr[~keep[lab] & (lab > 0), 3] = 0
    return S.trim(Image.fromarray(arr, "RGBA"))


def gemstone(coin):
    """The coloured gem set in a gem coin, without the gold coin around it."""
    import cv2
    a = np.asarray(coin)
    hsv = cv2.cvtColor(np.ascontiguousarray(a[..., :3]), cv2.COLOR_RGB2HSV)
    h, s = hsv[..., 0].astype(int) * 2, hsv[..., 1]
    H, W = h.shape
    gold = (h >= 18) & (h <= 62) & (s > 70)
    yy, xx = np.mgrid[0:H, 0:W]
    centre = ((xx - W / 2) ** 2 / (W * 0.32) ** 2 + (yy - H / 2) ** 2 / (H * 0.32) ** 2) < 1
    m = ((~gold) & (s > 60) & (a[..., 3] > 200) & centre).astype(np.uint8)
    n, lab, st, _ = cv2.connectedComponentsWithStats(m, 8)
    g = (lab == 1 + np.argmax(st[1:, cv2.CC_STAT_AREA])).astype(np.uint8)
    cnts, _ = cv2.findContours(g, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
    g = np.zeros_like(g)
    cv2.drawContours(g, cnts, -1, 1, -1)
    g = cv2.GaussianBlur(cv2.dilate(g, np.ones((9, 9), np.uint8)).astype(np.float32), (5, 5), 0)
    b = a.copy()
    b[..., 3] = (a[..., 3] * g).astype(np.uint8)
    out = Image.fromarray(b, "RGBA")
    return out.crop(out.getchannel("A").getbbox())


def strip_burst(im):
    """Remove the painted yellow explosion behind a symbol (champagne, dice): flood from the outside
    through transparent / light yellow / pale pixels; the object's dark outline stops the flood."""
    import cv2
    a = np.asarray(im).copy()
    al = a[..., 3]
    lum = a[..., :3].astype(np.int16).mean(axis=2)
    hsv = cv2.cvtColor(np.ascontiguousarray(a[..., :3]), cv2.COLOR_RGB2HSV)
    h, s = hsv[..., 0].astype(int) * 2, hsv[..., 1]
    passable = ((al < 40) | ((lum > 150) & (((h >= 25) & (h <= 70)) | (s < 60)))).astype(np.uint8)
    pad = np.pad(passable, 1, constant_values=1)
    _, lab = cv2.connectedComponents(pad, connectivity=4)
    keep = ((lab != lab[0, 0])[1:-1, 1:-1] & (al > 20)).astype(np.uint8)
    n, l2, st, _ = cv2.connectedComponentsWithStats(keep, 8)
    big = np.zeros_like(keep)
    for i in range(1, n):
        if st[i, cv2.CC_STAT_AREA] > keep.sum() * 0.01:
            big[l2 == i] = 1
    m = cv2.GaussianBlur(cv2.dilate(big, np.ones((3, 3), np.uint8)).astype(np.float32), (3, 3), 0)
    a[..., 3] = (al * m).astype(np.uint8)
    out = Image.fromarray(a, "RGBA")
    return S.trim(out, pad=4)


def strip_burst_outline(im):
    """Remove a burst whose glow runs into a gold object (the WILD badge): the object is what the dark
    outline encloses; flood from the outside through every non-dark pixel, keep the rest."""
    import cv2
    a = np.asarray(im).copy()
    al = a[..., 3]
    lum = a[..., :3].astype(int).mean(axis=2)
    dark = ((lum < 125) & (al > 100)).astype(np.uint8)
    passable = (1 - cv2.dilate(dark, np.ones((5, 5), np.uint8))).astype(np.uint8)
    _, lab = cv2.connectedComponents(np.pad(passable, 1, constant_values=1), connectivity=4)
    obj = (lab != lab[0, 0])[1:-1, 1:-1].astype(np.uint8)
    n, l2, st, _ = cv2.connectedComponentsWithStats(obj, 8)
    obj = (l2 == 1 + int(np.argmax(st[1:, cv2.CC_STAT_AREA]))).astype(np.uint8)
    obj = cv2.erode(obj, np.ones((3, 3), np.uint8))
    a[..., 3] = (al * cv2.GaussianBlur(obj.astype(np.float32), (3, 3), 0)).astype(np.uint8)
    return S.trim(Image.fromarray(a, "RGBA"), pad=4)


def round_coin(im):
    """Mask the coin to its disc (the generated coin has pig ears on its rim; the game's coin is plain)."""
    from PIL import ImageFilter
    a = np.asarray(im)[..., 3]
    h = a.shape[0]
    bottom = np.where(a > 128)[0].max()
    def wid(y):
        r = np.where(a[y] > 128)[0]
        return (r.max() - r.min()) if len(r) else 0
    d, yw = max((wid(y), y) for y in range(h // 2, h))
    row = np.where(a[yw] > 128)[0]
    r, cx = d / 2, (row.min() + row.max()) / 2
    cy = bottom - r
    m = Image.new("L", im.size, 0)
    ImageDraw.Draw(m).ellipse((cx - r - 1, cy - r - 1, cx + r + 1, cy + r + 1), fill=255)
    arr = np.asarray(im).copy()
    arr[..., 3] = np.minimum(arr[..., 3], np.asarray(m.filter(ImageFilter.GaussianBlur(1.2))))
    return S.trim(Image.fromarray(arr, "RGBA"), pad=4)


def save(im, name, man, extra=None):
    if name == "QH":
        im = round_coin(im)
    if name in ("H4", "H5"):
        im = strip_burst(im)
    if name == "PIGBANK_FULL_OLD":
        im = S.strip_halo(im)
    if name == "W":
        im = strip_burst_outline(im)
    if name.startswith("JP_"):
        im = keep_main(im)
        im = im.resize((900, round(im.height * 900 / im.width)), Image.LANCZOS)  # every plaque 900 wide
    if name != "FRAME" and not name.startswith("PILE"):
        im = despeckle(im, 0.012 if name.split("_")[0] in ("ELVIS", "SHOWGIRL", "BOSS") else 0.004)
    if name in S.HOLES:
        im = S.clear_holes(im, 19)
    im.save(f"{OUT}/{name}.png")
    man[name] = {"w": im.width, "h": im.height, **(extra or {})}
    print(name, im.size)

def main():
    os.makedirs(OUT, exist_ok=True)
    man, cache = {}, {}
    for file, rect, cols, rows, names, side in SHEETS:
        if file not in cache:
            cache[file] = S.remove_white(Image.open(f"{RAW}/{file}"))
        sheet = cache[file]
        W, H = sheet.size
        sub = sheet.crop((int(rect[0] * W), int(rect[1] * H), int(rect[2] * W), int(rect[3] * H)))
        a = np.asarray(sub)[..., 3].astype(np.float32)
        xs, ys = S.splits(a.sum(axis=0), cols), S.splits(a.sum(axis=1), rows)
        k = 0
        for r in range(rows):
            for c in range(cols):
                save(S.fit(S.trim(sub.crop((xs[c], ys[r], xs[c + 1], ys[r + 1]))), side), names[k], man)
                k += 1
    # frame: white outside + black window -> transparent, measure the window
    im = S.remove_white(Image.open(f"{RAW}/reel_frame.png"))
    rgba = np.asarray(im).copy()
    dark = (rgba[..., :3].max(axis=2) < 40).astype(np.uint8) * 255
    m = Image.fromarray(dark, "L").copy()
    ImageDraw.floodfill(m, (im.width // 2, im.height * 2 // 5), 128)
    win = np.asarray(m) == 128
    ys, xs = np.where(win)
    inner = [int(xs.min()), int(ys.min()), int(xs.max() + 1), int(ys.max() + 1)]
    rgba[win, 3] = 0
    fr = Image.fromarray(rgba, "RGBA")
    fy, fx = np.where(np.asarray(fr)[..., 3] > 8)
    box = (int(fx.min()), int(fy.min()), int(fx.max() + 1), int(fy.max() + 1))
    fr = fr.crop(box)
    inner = [inner[0] - box[0], inner[1] - box[1], inner[2] - box[0], inner[3] - box[1]]
    save(fr, "FRAME", man, {"inner": inner})
    # scatters = the bonus's casino chip with only the GEMSTONE of its gem coin in the centre (no gold coin)
    for s_name, chip in (("S1", "MULT"), ("S2", "COLLECT_BLUE"), ("S3", "COLLECT_GREEN")):
        gem_coin = Image.open(f"{OUT}/{s_name}.png").convert("RGBA") if not os.path.exists(f"{OUT}/GEM_{s_name[1]}.png") else Image.open(f"{OUT}/GEM_{s_name[1]}.png").convert("RGBA")
        gem_coin.save(f"{OUT}/GEM_{s_name[1]}.png")
        gem = gemstone(gem_coin)
        gem.save(f"{OUT}/GEMSTONE_{s_name[1]}.png")
        ch = Image.open(f"{OUT}/{chip}.png").convert("RGBA")
        k = 0.5 * ch.width / max(gem.size)
        g2 = gem.resize((round(gem.width * k), round(gem.height * k)), Image.LANCZOS)
        out = ch.copy()
        out.alpha_composite(g2, ((ch.width - g2.width) // 2, (ch.height - g2.height) // 2))
        save(out, s_name, man)
    # the Collect symbol is the golden piggy bank (no coins around it)
    Image.open(f"{OUT}/PIGBANK_EMPTY.png").save(f"{OUT}/C.png")
    man["C"] = man["PIGBANK_EMPTY"]
    json.dump(man, open(f"{OUT}/cut.json", "w"), indent=1)

main()
