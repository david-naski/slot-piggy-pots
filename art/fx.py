"""Effect layers derived from a flat sprite: glow, flash, shine band, light bulbs, sparkles, rays, cut-out parts."""
import math
import numpy as np
import cv2
from PIL import Image, ImageDraw, ImageFilter


def pad(img, p):
    out = Image.new("RGBA", (img.width + 2 * p, img.height + 2 * p), (0, 0, 0, 0))
    out.alpha_composite(img, (p, p))
    return out


def glow(img, color=(255, 220, 120), grow=0.08, blur=0.06, strength=1.0):
    """A soft coloured halo around the sprite's silhouette (draw ADDITIVE behind or in front). Returns (image, pad)."""
    p = int(max(img.size) * (grow + blur * 2))
    a = pad(img, p).getchannel("A")
    a = a.filter(ImageFilter.MaxFilter(max(3, int(max(img.size) * grow) // 2 * 2 + 1)))
    a = a.filter(ImageFilter.GaussianBlur(max(img.size) * blur))
    a = a.point(lambda v: int(min(255, v * strength)))
    out = Image.new("RGBA", a.size, color + (0,))
    out.putalpha(a)
    return out, p


def flash(img, color=(255, 255, 255)):
    """The sprite's silhouette in one colour (an additive flash over it)."""
    out = Image.new("RGBA", img.size, color + (0,))
    out.putalpha(img.getchannel("A"))
    return out


def shine_frames(img, n=6, width=0.18, angle=25, alpha=200):
    """A diagonal light band sweeping across the sprite, clipped to its alpha: n frames."""
    w, h = img.size
    a = np.asarray(img.getchannel("A")).astype(np.float32) / 255
    yy, xx = np.mgrid[0:h, 0:w]
    t = math.tan(math.radians(angle))
    d = xx + yy * t  # band coordinate
    lo, hi = d.min(), d.max()
    frames = []
    bw = (hi - lo) * width
    for i in range(n):
        c = lo - bw + (hi - lo + 2 * bw) * (i + 0.5) / n
        band = np.clip(1 - np.abs(d - c) / bw, 0, 1) ** 1.6
        al = (band * a * alpha).astype(np.uint8)
        f = Image.new("RGBA", (w, h), (255, 255, 240, 0))
        f.putalpha(Image.fromarray(al, "L"))
        frames.append(f)
    return frames


def lights(img, thresh=225, grow=3, blur=2):
    """The brightest pixels (bulbs, highlights) as an additive light layer."""
    arr = np.asarray(img).astype(np.int16)
    lum = arr[..., :3].mean(axis=2)
    m = ((lum > thresh) & (arr[..., 3] > 200)).astype(np.uint8) * 255
    mi = Image.fromarray(m, "L").filter(ImageFilter.MaxFilter(grow * 2 + 1)).filter(ImageFilter.GaussianBlur(blur))
    out = Image.new("RGBA", img.size, (255, 240, 190, 0))
    out.putalpha(mi)
    return out


def star(size=128, color=(255, 250, 220)):
    """A four-point sparkle with a soft core."""
    s = size
    im = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    c = s / 2
    for ang, ln, wd in ((0, 0.5, 0.07), (90, 0.5, 0.07), (45, 0.28, 0.045), (135, 0.28, 0.045)):
        r = math.radians(ang)
        dx, dy = math.cos(r), math.sin(r)
        px, py = -dy, dx
        L, W = s * ln, s * wd
        d.polygon([(c + dx * L, c + dy * L), (c + px * W, c + py * W), (c - dx * L, c - dy * L), (c - px * W, c - py * W)], fill=color + (255,))
    im = im.filter(ImageFilter.GaussianBlur(s * 0.012))
    core = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    ImageDraw.Draw(core).ellipse((c - s * 0.12, c - s * 0.12, c + s * 0.12, c + s * 0.12), fill=color + (255,))
    core = core.filter(ImageFilter.GaussianBlur(s * 0.06))
    im.alpha_composite(core)
    return im


def soft_dot(size=128, color=(255, 230, 150)):
    im = Image.new("L", (size, size), 0)
    ImageDraw.Draw(im).ellipse((size * 0.2, size * 0.2, size * 0.8, size * 0.8), fill=255)
    im = im.filter(ImageFilter.GaussianBlur(size * 0.12))
    out = Image.new("RGBA", (size, size), color + (0,))
    out.putalpha(im)
    return out


def rays(size=1024, n=16, color=(255, 220, 140), inner=0.04):
    """Radial light rays fading outwards (rotate the slot for a spin)."""
    s = size
    im = Image.new("L", (s, s), 0)
    d = ImageDraw.Draw(im)
    c = s / 2
    for i in range(n):
        a0 = 2 * math.pi * i / n
        a1 = a0 + math.pi / n * 0.55
        d.polygon([(c + math.cos(a0) * s * inner, c + math.sin(a0) * s * inner), (c + math.cos(a0) * s, c + math.sin(a0) * s), (c + math.cos(a1) * s, c + math.sin(a1) * s)], fill=255)
    yy, xx = np.mgrid[0:s, 0:s]
    r = np.hypot(xx - c, yy - c) / c
    fade = np.clip(1 - r, 0, 1) ** 1.3
    a = (np.asarray(im).astype(np.float32) * fade).astype(np.uint8)
    out = Image.new("RGBA", (s, s), color + (0,))
    out.putalpha(Image.fromarray(a, "L").filter(ImageFilter.GaussianBlur(s * 0.004)))
    return out


# ── cut-out parts ─────────────────────────────────────────────────────────────

def poly_mask(size, poly, feather=2):
    m = Image.new("L", size, 0)
    ImageDraw.Draw(m).polygon([tuple(p) for p in poly], fill=255)
    if feather:
        m = m.filter(ImageFilter.GaussianBlur(feather))
    return m


def cut(img, poly, feather=2):
    """The part of `img` inside `poly` (full canvas, transparent elsewhere)."""
    m = poly_mask(img.size, poly, feather)
    out = img.copy()
    out.putalpha(Image.fromarray(np.minimum(np.asarray(img.getchannel("A")), np.asarray(m)), "L"))
    return out


def remove_and_fill(img, poly, keep_alpha_below=None, radius=9):
    """`img` with the polygon cut out and the hole inpainted (so a part moving over it never reveals a gap).
    The hole's alpha is inpainted too; above `keep_alpha_below` (source y) it is cleared to transparent."""
    arr = np.asarray(img).copy()
    m = np.asarray(poly_mask(img.size, poly, 0)) > 0
    # grow the hole a little so the part's soft edge is covered
    hole = cv2.dilate(m.astype(np.uint8), np.ones((5, 5), np.uint8)) > 0
    rgb = arr[..., :3].copy()
    al = arr[..., 3].copy()
    rgb_f = cv2.inpaint(np.ascontiguousarray(rgb), hole.astype(np.uint8) * 255, radius, cv2.INPAINT_TELEA)
    al_f = cv2.inpaint(np.ascontiguousarray(al), hole.astype(np.uint8) * 255, radius, cv2.INPAINT_TELEA)
    arr[..., :3] = np.where(hole[..., None], rgb_f, rgb)
    newa = np.where(hole, al_f, al)
    if keep_alpha_below is not None:
        ys = np.arange(img.height)[:, None]
        newa = np.where(hole & (ys < keep_alpha_below), 0, newa)
    arr[..., 3] = newa
    return Image.fromarray(arr, "RGBA")


def bbox(img, pad_px=2):
    a = np.asarray(img.getchannel("A"))
    ys, xs = np.where(a > 4)
    if not len(xs):
        return (0, 0, 1, 1)
    return (max(0, xs.min() - pad_px), max(0, ys.min() - pad_px), min(img.width, xs.max() + pad_px + 1), min(img.height, ys.max() + pad_px + 1))


def crop_part(img):
    """(cropped image, top-left in source px)."""
    b = bbox(img)
    return img.crop(b), (b[0], b[1])
