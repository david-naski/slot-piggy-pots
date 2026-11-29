"""
Art pipeline step 2: cut the raw Scenario sheets (art/raw/*.png, flat white
backgrounds) into transparent sprites for the client (public/assets/theme/)
and write public/assets/theme/theme.json (every sprite with its size; the reel
frame also with its inner window).

    python scripts/art/slice.py            (from the project root)

Sheet layout is declared in SHEETS below: a grid (cols x rows) inside an
optional sub-rectangle of the sheet, and the sprite names in reading order.
Split lines are found where the alpha is emptiest near the expected grid
line, so items that are not perfectly centred in their cells still separate.
"""
import json, os, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
RAW = os.path.join(ROOT, "art", "raw")
OUT = os.path.join(ROOT, "public", "assets", "theme")

# name: (file, sub-rect as fractions (x0,y0,x1,y1), cols, rows, [names], max side px)
SHEETS = [
    ("sheet1_high.png", (0, 0, 1, 1), 3, 3, ["H1", "H2", "H3", "H4", "H5", "W", "S_VAULT", "S_INFINITY", "S_MULTIPLIER"], 360),
    ("sheet2_low.png", (0, 0, 1, 1), 3, 3, ["L1", "L2", "L3", "L4", "QH", "C", "TOAD", "FIRECRACKER", "MEDALLION"], 360),
    ("logo_jackpots.png", (0, 0, 1, 0.5), 1, 1, ["LOGO"], 1100),
    ("logo_jackpots.png", (0, 0.5, 1, 1), 2, 2, ["JP_GRAND", "JP_MAJOR", "JP_MINOR", "JP_MINI"], 520),
    ("win_banners.png", (0, 0, 1, 1), 2, 2, ["WIN_BIG", "WIN_MEGA", "WIN_EPIC", "WIN_TOTAL"], 760),
    ("bonus_cards.png", (0, 0, 1, 1), 3, 1, ["CARD_VAULT", "CARD_INFINITY", "CARD_MULTIPLIER"], 700),
    ("hercules.png", (0, 0, 1, 1), 1, 1, ["HERCULES"], 1400),
    ("bonus_badges.png", (0, 0, 1, 1), 3, 1, ["BADGE_VAULT", "BADGE_INFINITY", "BADGE_MULTIPLIER"], 640),
    ("pots.png", (0, 0, 1, 1), 5, 3, [f"POT_{n}_{l}" for n in ("VAULT", "INFINITY", "MULTIPLIER") for l in range(1, 6)], 4000),  # no resize: levels keep their relative size
]
BACKGROUNDS = [("bg_main.png", "BG_MAIN"), ("bg_bonus.png", "BG_BONUS"), ("bg_main_p.png", "BG_MAIN_P"), ("bg_bonus_p.png", "BG_BONUS_P")]
FRAME = ("reel_frame.png", "FRAME")

WHITE_T = 34  # a pixel within this distance of pure white can be background
# Sprites with enclosed white gaps (between the lyre's strings, inside amphora / krater / pot handles): large white areas go.
HOLES = {"H4", "H5", "C"} | {f"POT_{n}_{l}" for n in ("VAULT", "INFINITY", "MULTIPLIER") for l in range(1, 6)}


def remove_white(im: Image.Image) -> Image.Image:
    """Alpha out the white background reachable from the border; soften the edge."""
    rgb = np.asarray(im.convert("RGB")).astype(np.int16)
    dist = 255 - rgb.min(axis=2)  # 0 = pure white
    near = (dist <= WHITE_T).astype(np.uint8) * 255
    mask = Image.fromarray(near, "L").copy()  # copy: floodfill on a numpy-backed image is lost
    w, h = mask.size
    for seed in [(0, 0), (w - 1, 0), (0, h - 1), (w - 1, h - 1), (w // 2, 0), (w // 2, h - 1), (0, h // 2), (w - 1, h // 2)]:
        if mask.getpixel(seed) == 255:
            ImageDraw.floodfill(mask, seed, 128)
    bg = np.asarray(mask) == 128
    alpha = np.where(bg, 0.0, 1.0)
    # Soft edge: foreground pixels next to the background fade by how white they are.
    edge = np.asarray(Image.fromarray((bg * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(5))) > 0
    edge &= ~bg
    soft = np.clip(dist / 90.0, 0, 1)
    alpha = np.where(edge, np.minimum(alpha, soft), alpha)
    a = alpha[..., None]
    col = rgb.astype(np.float32)
    # Decontaminate: remove the white the edge pixels were blended with.
    col = np.where(a > 0.02, (col - (1 - a) * 255) / np.maximum(a, 0.02), 0)
    out = np.dstack([np.clip(col, 0, 255), alpha * 255]).astype(np.uint8)
    return Image.fromarray(out, "RGBA")


def splits(profile: np.ndarray, n: int) -> list:
    """n-1 cut positions where `profile` is lowest near each expected grid line."""
    L = len(profile)
    cuts = [0]
    for i in range(1, n):
        e = int(L * i / n)
        r = int(L * 0.12)
        win = profile[max(0, e - r): e + r]
        cuts.append(max(0, e - r) + int(np.argmin(win)))
    cuts.append(L)
    return cuts


def trim(im: Image.Image, pad: int = 6) -> Image.Image:
    a = np.asarray(im)[..., 3]
    ys, xs = np.where(a > 8)
    if not len(xs):
        return im
    x0, x1, y0, y1 = max(0, xs.min() - pad), min(im.width, xs.max() + pad + 1), max(0, ys.min() - pad), min(im.height, ys.max() + pad + 1)
    return im.crop((x0, y0, x1, y1))


def fit(im: Image.Image, side: int) -> Image.Image:
    s = min(1.0, side / max(im.size))
    return im if s >= 1 else im.resize((round(im.width * s), round(im.height * s)), Image.LANCZOS)


def clear_holes(im: Image.Image, open_px: int = 19) -> Image.Image:
    """Enclosed white holes (a letter's counter, a coin's square hole) become transparent.
    Only LARGE white regions go: an opening removes small specular highlights from the mask."""
    a = np.asarray(im).copy()
    white = Image.fromarray(((a[..., :3].min(axis=2) > 225) * 255).astype(np.uint8), "L")
    big = white.filter(ImageFilter.MinFilter(open_px)).filter(ImageFilter.MaxFilter(open_px + 2))
    hole = (np.asarray(big) > 0) & (np.asarray(white) > 0)
    a[hole, 3] = 0
    return Image.fromarray(a, "RGBA")


def strip_halo(im: Image.Image) -> Image.Image:
    """Remove a painted glow halo (light, low-saturation pixels connected to the outside).
    Enclosed light areas (porcelain bands) are untouched; the game draws its own glow."""
    a = np.asarray(im).astype(np.int16)
    rgb, alpha = a[..., :3], a[..., 3]
    mx, mn = rgb.max(axis=2), rgb.min(axis=2)
    sat = (mx - mn) / np.maximum(mx, 1)
    halo = ((mn > 150) & (sat < 0.5)) | (alpha < 10)
    m = Image.fromarray((halo * 255).astype(np.uint8), "L").copy()
    w, h = m.size
    for seed in [(0, 0), (w - 1, 0), (0, h - 1), (w - 1, h - 1), (w // 2, 0), (0, h // 2), (w - 1, h // 2)]:
        if m.getpixel(seed) == 255:
            ImageDraw.floodfill(m, seed, 128)
    out = a.copy()
    gone = np.asarray(m) == 128
    out[gone, 3] = 0
    # Soften the new edge by a pixel.
    al = Image.fromarray(out[..., 3].astype(np.uint8), "L").filter(ImageFilter.GaussianBlur(1))
    out[..., 3] = np.minimum(out[..., 3], np.asarray(al))
    return trim(Image.fromarray(out.astype(np.uint8), "RGBA"))


# Level-5 pots: painted halo out.
HALOS: set = set()
# Sprites whose painted glow fills their square cell: faded out with a soft round mask instead.
ROUND = {"FIRECRACKER"}


def round_mask(im: Image.Image) -> Image.Image:
    a = np.asarray(im).astype(np.float32)
    h, w = a.shape[:2]
    yy, xx = np.mgrid[0:h, 0:w]
    r = np.hypot((xx - w / 2) / (w / 2), (yy - h / 2) / (h / 2))
    t = np.clip((r - 0.78) / (0.98 - 0.78), 0, 1)
    a[..., 3] *= 1 - t * t * (3 - 2 * t)
    return Image.fromarray(a.astype(np.uint8), "RGBA")


def save(im: Image.Image, name: str, manifest: dict, extra=None, fmt="webp") -> None:
    if name in HOLES:
        im = clear_holes(im, 7 if name.startswith("POT_") else 19)
    if name in HALOS:
        im = strip_halo(im)
    if name in ROUND:
        im = round_mask(im)
    path = os.path.join(OUT, f"{name}.{fmt}")
    if fmt == "webp":
        im.save(path, "WEBP", quality=90, method=6)
    else:
        im.save(path, quality=88)
    manifest[name] = {"file": f"{name}.{fmt}", "w": im.width, "h": im.height, **(extra or {})}
    print(f"  {name}: {im.width}x{im.height}")


def main() -> None:
    os.makedirs(OUT, exist_ok=True)
    manifest: dict = {}
    cache: dict = {}
    for file, rect, cols, rows, names, side in SHEETS:
        if file not in cache:
            print(file)
            cache[file] = remove_white(Image.open(os.path.join(RAW, file)))
        sheet = cache[file]
        W, H = sheet.size
        sub = sheet.crop((int(rect[0] * W), int(rect[1] * H), int(rect[2] * W), int(rect[3] * H)))
        a = np.asarray(sub)[..., 3].astype(np.float32)
        xs, ys = splits(a.sum(axis=0), cols), splits(a.sum(axis=1), rows)
        k = 0
        for r in range(rows):
            for c in range(cols):
                cell = sub.crop((xs[c], ys[r], xs[c + 1], ys[r + 1]))
                save(fit(trim(cell), side), names[k], manifest)
                k += 1
    for file, name in BACKGROUNDS:
        im = Image.open(os.path.join(RAW, file)).convert("RGB")
        w = 1920 if im.width >= im.height else 1200  # portrait backdrops: 1200 wide
        im = im.resize((w, round(w * im.height / im.width)), Image.LANCZOS)
        save(im, name, manifest, fmt="jpg")
    # Reel frame: white outside and the black window both become transparent.
    file, name = FRAME
    im = remove_white(Image.open(os.path.join(RAW, file)))
    rgba = np.asarray(im).copy()
    dark = (rgba[..., :3].max(axis=2) < 40).astype(np.uint8) * 255
    m = Image.fromarray(dark, "L").copy()
    ImageDraw.floodfill(m, (im.width // 2, im.height // 2), 128)
    win = np.asarray(m) == 128
    ys, xs = np.where(win)
    inner = [int(xs.min()), int(ys.min()), int(xs.max() + 1), int(ys.max() + 1)]
    rgba[win, 3] = 0
    frame = Image.fromarray(rgba, "RGBA")
    a = np.asarray(frame)[..., 3]
    fy, fx = np.where(a > 8)
    box = (int(fx.min()), int(fy.min()), int(fx.max() + 1), int(fy.max() + 1))
    frame = frame.crop(box)
    inner = [inner[0] - box[0], inner[1] - box[1], inner[2] - box[0], inner[3] - box[1]]
    s = 1400 / frame.width
    frame = frame.resize((1400, round(frame.height * s)), Image.LANCZOS)
    inner = [round(v * s) for v in inner]
    save(frame, name, manifest, {"inner": inner})
    with open(os.path.join(OUT, "theme.json"), "w") as f:
        json.dump(manifest, f, indent=1)
    print("wrote", os.path.join(OUT, "theme.json"))


if __name__ == "__main__":
    sys.exit(main())
