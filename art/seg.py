"""Automatic part lines for a pig-behind-podium image: podium top and neck line."""
import numpy as np
from PIL import Image

def profile(im):
    a = np.asarray(im)[..., 3] > 60
    w = np.array([(np.where(r)[0].max() - np.where(r)[0].min()) if r.any() else 0 for r in a])
    return a, w

def lines(im):
    a, w = profile(im)
    H, W = a.shape
    top = int(np.argmax(w > 0))
    # podium: the bottom block of wide rows; its top edge = first row (from the top) where the width
    # reaches 90% of the podium width and stays wide down to the bottom
    pw = np.median(w[int(H * 0.85):int(H * 0.97)])
    def edges(r):
        xs = np.where(a[r])[0]
        return (xs.min(), xs.max()) if len(xs) else (W, 0)
    y0 = int(H * 0.88)
    L0, R0 = edges(y0)
    y = y0
    while y > 0:
        l, r = edges(y)
        if l > L0 + 0.05 * W and r < R0 - 0.05 * W:
            break
        y -= 1
    pod_top = y + 1
    # neck: narrowest central run between 30% and 75% of the character height (head .. shoulders)
    cx = W / 2
    def run(r):
        xs = np.where(a[r])[0]
        if not len(xs):
            return 0
        # contiguous run around the centre column
        c = int(cx)
        if not a[r, c]:
            return 0
        l = c
        while l > 0 and a[r, l - 1]:
            l -= 1
        rr = c
        while rr < W - 1 and a[r, rr + 1]:
            rr += 1
        return rr - l
    h = pod_top - top
    ys = list(range(top + int(h * 0.35), top + int(h * 0.78)))
    runs = [run(r) for r in ys]
    neck = ys[int(np.argmin(runs))]
    return top, neck, pod_top
