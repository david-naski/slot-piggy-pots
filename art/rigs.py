"""Build every Piggy Show Spine rig from the cut Scenario layers (art/cut) -> out/spine.

The rigs keep the contracts of the Viking rigs they replace (rig file names, skins,
animation names, the jackpots' `value` bone), so the client's Spine code is unchanged.
    python rigs.py            -> out/spine/*.json|atlas|png  +  out/images/<rig>/*.png (for the Spine editor)
"""
import random
from PIL import Image
from spinekit import Rig
import fx

CUT = "cut"
OUT = "out/spine"
IMG = "out/images"
random.seed(7)


def load(n):
    return Image.open(f"{CUT}/{n}.png").convert("RGBA")


STAR = fx.star(160)
DOT = fx.soft_dot(96)

# ── symbols ──────────────────────────────────────────────────────────────────

def add_symbol_layers(rig, key, img, glow_col, skin="default", shine=True, n_spark=4):
    """glow (behind) · base · shine frames · flash · sparkles. Attachment names are skin-independent."""
    w, h = img.size
    cx, cy = rig.ox, rig.oy
    tl = (cx - w / 2, cy - h / 2)
    g, p = fx.glow(img, glow_col, grow=0.06, blur=0.05, strength=1.3)
    regs = {"glow": g, "base": img, "flash": fx.flash(img)}
    if shine:
        for i, f in enumerate(fx.shine_frames(img, 6)):
            regs[f"shine{i}"] = f
    for att, im in regs.items():
        rname = f"{key}_{att}" if skin != "default" else att
        rig.region(rname, im)
        size = im.size
        rig.attach(att if not att.startswith("shine") else "shine", att, rname, "art", center=(cx, cy), size=size, skin=skin)


def symbol_skeleton(rig, n_spark=4, shine=True):
    rig.bone("main", "root", at=(rig.ox, rig.oy))
    rig.bone("art", "main")
    rig.slot("glow", "art", "glow", "additive", "ffffff00")
    rig.slot("base", "art", "base")
    if shine:
        rig.slot("shine", "art", None, "additive")
    rig.slot("flash", "art", "flash", "additive", "ffffff00")
    rig.region("star", STAR)
    for i in range(n_spark):
        b = rig.bone(f"sp{i}", "main", at=(rig.ox + random.uniform(-0.4, 0.4) * rig.sw, rig.oy + random.uniform(-0.4, 0.4) * rig.sh), scale=0.0001)
        rig.slot(f"sp{i}", b, "star", "additive")
        rig.attach(f"sp{i}", "star", "star", b, center=rig._bone_pos[b], size=(rig.sw * 0.32, rig.sw * 0.32))


def symbol_anims(rig, shine=True, n_spark=4, match_names=("match",), big=False, land_glow=True):
    k = 1.25 if big else 1
    a = rig.anim("idle", 2.4)
    a.scale("art", [(0, 1, "sine"), (1.2, 1.018, "sine"), (2.4, 1)])
    a.rgba("glow", [(0, "ffffff33"), (1.2, "ffffff70"), (2.4, "ffffff33")])
    t0 = random.uniform(0.3, 1.4)
    a.scale("sp0", [(0, 0.0001), (t0, 0.0001, "out"), (t0 + 0.35, 0.8, "in"), (t0 + 0.7, 0.0001), (2.4, 0.0001)])
    a.rotate("sp0", [(0, 0), (t0 + 0.7, 90, "linear"), (2.4, 90)])

    a = rig.anim("impact", 0.45)
    a.scale("art", [(0, (1.1, 0.86), "out"), (0.12, (0.95, 1.06), "inOut"), (0.26, (1.02, 0.98), "inOut"), (0.45, (1, 1))])
    a.translate("art", [(0, (0, -0.06 * rig.sh), "out"), (0.14, (0, 0.02 * rig.sh)), (0.45, (0, 0))])
    if land_glow:  # coins, scatters, wild: the land flares; every other symbol lands without a glow
        a.rgba("glow", [(0, "ffffffcc"), (0.45, "ffffff00")])
        a.rgba("flash", [(0, "ffffff66"), (0.2, "ffffff00")])
    else:
        a.rgba("glow", [(0, "ffffff00")])
        a.rgba("flash", [(0, "ffffff00")])

    for name in match_names:
        d = 1.4
        a = rig.anim(name, d)
        a.scale("art", [(0, 1, "out"), (0.08, 0.9, "backOut"), (0.32, 1.2 * k, "inOut"), (0.8, 1.14 * k, "inOut"), (1.15, 1.0, "out"), (1.25, 1.02), (d, 1)])
        a.rotate("art", [(0, 0), (0.32, -5, "sine"), (0.5, 5, "sine"), (0.68, -3, "sine"), (0.86, 2, "sine"), (1.05, 0), (d, 0)])
        a.rgba("glow", [(0, "ffffff40"), (0.3, "ffffffff"), (0.9, "ffffffd0"), (d, "ffffff40")])
        a.rgba("flash", [(0, "ffffff00"), (0.24, "ffffff00"), (0.32, "ffffff99"), (0.6, "ffffff00")])
        if shine:
            a.attachment("shine", [(0.35 + 0.07 * i, f"shine{i}") for i in range(6)] + [(0.35 + 0.42, None)])
        for i in range(n_spark):
            t = 0.3 + 0.1 * i
            a.scale(f"sp{i}", [(0, 0.0001), (t, 0.0001, "backOut"), (t + 0.25, 1.1, "in"), (t + 0.6, 0.0001), (d, 0.0001)])
            a.rotate(f"sp{i}", [(0, 0), (t, 0, "linear"), (t + 0.6, 120), (d, 120)])
            dx, dy = random.uniform(-1, 1) * 0.12 * rig.sw, random.uniform(-1, 1) * 0.12 * rig.sh
            a.translate(f"sp{i}", [(0, (0, 0)), (t, (0, 0), "out"), (t + 0.6, (dx, dy)), (d, (dx, dy))])


def single_symbol(name, sprite, glow_col, match_names=("match",), big=False, land_glow=False):
    img = load(sprite)
    rig = Rig(name, origin=(img.width / 2, img.height / 2), atlas_scale=0.6)
    rig.sw, rig.sh = img.size
    symbol_skeleton(rig)
    add_symbol_layers(rig, sprite, img, glow_col)
    symbol_anims(rig, match_names=match_names, big=big, land_glow=land_glow)
    rig.save(OUT, IMG)


def skinned_symbol(name, skins, anims_extra=(), size=None, shine=True, offsets=None, land_glow=False):
    """skins: {skin: (sprite, glow colour)} — one skeleton, one look per skin."""
    imgs = {s: load(sp) for s, (sp, _) in skins.items()}
    W = max(i.width for i in imgs.values())
    H = max(i.height for i in imgs.values())
    rig = Rig(name, origin=(W / 2, H / 2), atlas_scale=0.55)
    rig.sw, rig.sh = W, H
    rig.bone("main", "root", at=(rig.ox, rig.oy))
    rig.bone("art", "main")
    rig.slot("glow", "art", "glow", "additive", "ffffff00")
    rig.slot("base", "art", "base")
    if shine:
        rig.slot("shine", "art", None, "additive")
    rig.slot("flash", "art", "flash", "additive", "ffffff00")
    rig.region("star", STAR)
    for i in range(4):
        b = rig.bone(f"sp{i}", "main", at=(rig.ox + random.uniform(-0.4, 0.4) * W, rig.oy + random.uniform(-0.4, 0.4) * H), scale=0.0001)
        rig.slot(f"sp{i}", b, "star", "additive")
        rig.attach(f"sp{i}", "star", "star", b, center=rig._bone_pos[b], size=(W * 0.32, W * 0.32))
    rig.skins["default"] = {k: v for k, v in rig.skins["default"].items()}
    for s, (sp, col) in skins.items():
        img = imgs[s]
        g, _ = fx.glow(img, col, grow=0.06, blur=0.05, strength=1.3)
        regs = {"glow": g, "base": img, "flash": fx.flash(img)}
        if shine:
            for i, f in enumerate(fx.shine_frames(img, 6)):
                regs[f"shine{i}"] = f
        for att, im in regs.items():
            rn = f"{s}_{att}"
            rig.region(rn, im)
            dx, dy = (offsets or {}).get(s, (0, 0))
            rig.attach("shine" if att.startswith("shine") else att, att, rn, "art", center=(rig.ox + dx, rig.oy + dy), size=im.size, skin=s)
    symbol_anims(rig, shine=shine, match_names=("match",) + tuple(anims_extra), land_glow=land_glow)
    rig.save(OUT, IMG)
    return rig


# ── pigs (the three pots) ────────────────────────────────────────────────────
PIGS = {
    # rig: (sprite, glow, head poly, neck pivot, keep-alpha-below, arm poly, arm pivot, arm swing, podium poly, pile centre-bottom)
    "chest_blue": ("PIG_ELVIS", (80, 170, 255),
                   [(125, 215), (165, 155), (250, 100), (330, 45), (450, 15), (560, 40), (605, 120), (625, 280), (590, 300), (580, 360), (560, 430), (525, 490), (500, 545), (440, 560), (380, 545), (330, 505), (300, 440), (240, 420), (180, 400), (150, 340)],
                   (430, 560), 520,
                   [(600, 420), (705, 415), (745, 470), (805, 515), (835, 590), (855, 655), (820, 690), (780, 650), (740, 610), (690, 600), (665, 545), (612, 480)],
                   (750, 620), 7,
                   [(0, 815), (300, 815), (320, 795), (470, 795), (490, 815), (900, 815), (900, 1400), (0, 1400)],
                   (390, 890)),
    "chest_red": ("PIG_SHOWGIRL", (255, 80, 190),
                  [(85, 265), (105, 175), (165, 105), (290, 70), (330, 10), (440, 8), (560, 60), (670, 160), (705, 290), (695, 400), (600, 420), (585, 470), (580, 545), (540, 610), (480, 675), (380, 705), (290, 700), (215, 670), (170, 615), (150, 555), (150, 470), (145, 400), (105, 330)],
                  (370, 715), 650,
                  [(600, 580), (800, 540), (812, 575), (770, 640), (755, 720), (750, 815), (700, 835), (645, 805), (635, 720), (655, 645)],
                  (700, 830), -6,
                  [(0, 915), (330, 915), (345, 900), (560, 900), (575, 915), (900, 915), (900, 1500), (0, 1500)],
                  (420, 985)),
    "chest_green": ("PIG_BOSS", (90, 235, 120),
                    [(150, 175), (160, 120), (230, 80), (270, 30), (350, 5), (455, 10), (500, 55), (565, 55), (640, 120), (632, 195), (605, 205), (612, 285), (592, 360), (542, 412), (470, 452), (380, 468), (300, 456), (250, 422), (200, 372), (176, 300), (186, 232)],
                    (380, 475), 420,
                    [(185, 578), (305, 570), (318, 640), (268, 705), (190, 700), (148, 655)],
                    (170, 665), 8,
                    [(0, 750), (300, 750), (320, 728), (500, 728), (520, 750), (900, 750), (900, 1300), (0, 1300)],
                    (410, 820)),
}
PILE_W5 = 430  # width of the level-5 pile on the counter, in pig px


def pig_rig(name, spec):
    sprite, col, head_p, neck, keep_below, arm_p, wrist, swing, pod_p, pile_at = spec
    img = load(sprite)
    W, H = img.size
    # layers: podium (static) · body (head + arm holes inpainted) · head · arm
    podium = fx.cut(img, pod_p, 1)
    head = fx.cut(img, head_p, 2)
    arm = fx.cut(img, arm_p, 2)
    # body = everything but the podium, reaching 30px down behind the counter (no seam when it breathes)
    import numpy as np
    pm = np.asarray(fx.poly_mask(img.size, [(x, y + 30) for x, y in pod_p], 0)) > 0
    ra = np.asarray(img).copy()
    ra[pm, 3] = 0
    rest = Image.fromarray(ra, "RGBA")
    body = fx.remove_and_fill(rest, head_p, keep_alpha_below=keep_below)
    body = fx.remove_and_fill(body, arm_p, keep_alpha_below=None)
    rig = Rig(name, origin=(W / 2, H), atlas_scale=0.5)  # origin: bottom centre of the podium
    rig.sw, rig.sh = W, H
    top_y = min(p[1] for p in pod_p)
    rig.bone("pig", "root", at=(W / 2, H))
    rig.bone("body", "pig", at=(W / 2, top_y + 40))
    rig.bone("head", "body", at=neck)
    rig.bone("arm", "body", at=wrist)
    rig.bone("podium", "pig", at=(W / 2, H))
    rig.bone("pile", "pig", at=pile_at)
    rig.bone("fx", "pig", at=(W / 2, H * 0.45))
    g, p = fx.glow(img, col, grow=0.05, blur=0.05, strength=1.4)
    rig.region("halo", g)
    rig.slot("halo", "fx", "halo", "additive", "ffffff00")
    rig.attach("halo", "halo", "halo", "fx", topleft=(-p, -p))
    for part, im, bone in (("body", body, "body"), ("head", head, "head"), ("arm", arm, "arm"), ("podium", podium, "podium")):
        c, tl = fx.crop_part(im)
        rig.region(part, c)
        rig.slot(part, bone, part)
        rig.attach(part, part, part, bone, topleft=tl)
    # coin piles, levels 1..5, scaled together (level 5 = PILE_W5 wide), standing on the counter
    piles = [load(f"PILE_{i}") for i in range(1, 6)]
    s = PILE_W5 / piles[4].width
    rig.slot("pile", "pile", "pile1")
    rig.slot("pileFlash", "pile", None, "additive")
    for i, pim in enumerate(piles, 1):
        w, h = pim.width * s, pim.height * s
        rig.region(f"pile{i}", pim)
        rig.attach("pile", f"pile{i}", f"pile{i}", "pile", center=(pile_at[0], pile_at[1] - h / 2), size=(w, h))
        fl = fx.flash(pim, (255, 240, 180))
        rig.region(f"pileFlash{i}", fl)
        rig.attach("pileFlash", f"pileFlash{i}", f"pileFlash{i}", "pile", center=(pile_at[0], pile_at[1] - h / 2), size=(w, h))
    rig.region("star", STAR)
    for i in range(6):
        b = rig.bone(f"sp{i}", "pile", at=(pile_at[0] + random.uniform(-0.5, 0.5) * PILE_W5, pile_at[1] - random.uniform(0.1, 0.9) * PILE_W5 * 0.8), scale=0.0001)
        rig.slot(f"sp{i}", b, "star", "additive")
        rig.attach(f"sp{i}", "star", "star", b, center=rig._bone_pos[b], size=(150, 150))

    sw = swing
    for lv in range(1, 6):
        halo = ["00", "00", "30", "50", "70"][lv - 1]
        a = rig.anim(f"idle{lv}", 3.2)
        a.attachment("pile", [(0, f"pile{lv}")])
        a.attachment("pileFlash", [(0, None)])
        a.rotate("head", [(0, -2.2, "sine"), (1.6, 2.2, "sine"), (3.2, -2.2)])
        a.translate("head", [(0, (0, 0), "sine"), (0.8, (0, -6), "sine"), (1.6, (0, 0), "sine"), (2.4, (0, -6), "sine"), (3.2, (0, 0))])
        a.scale("body", [(0, (1, 1), "sine"), (1.6, (1.008, 1.018), "sine"), (3.2, (1, 1))])
        a.rotate("arm", [(0, 0, "sine"), (0.8, sw, "sine"), (1.6, 0, "sine"), (2.4, sw * 0.6, "sine"), (3.2, 0)])
        a.rgba("halo", [(0, f"ffffff{halo}"), (1.6, "ffffff" + format(min(255, int(halo, 16) * 2), "02x")), (3.2, f"ffffff{halo}")])
        if lv >= 4:
            t = 0.9 if lv == 4 else 0.4
            a.scale("sp0", [(0, 0.0001), (t, 0.0001, "out"), (t + 0.4, 0.7, "in"), (t + 0.8, 0.0001), (3.2, 0.0001)])
            a.scale("sp1", [(0, 0.0001), (t + 1.4, 0.0001, "out"), (t + 1.8, 0.6, "in"), (t + 2.2, 0.0001), (3.2, 0.0001)])

        a = rig.anim(f"collect{lv}", 0.6)
        a.attachment("pile", [(0, f"pile{lv}")])
        a.scale("pile", [(0, (1.14, 0.88), "out"), (0.16, (0.96, 1.06)), (0.32, (1.02, 0.98)), (0.6, (1, 1))])
        a.attachment("pileFlash", [(0, f"pileFlash{lv}"), (0.35, None), (0.6, None)])
        a.rgba("pileFlash", [(0, "ffffffb0"), (0.35, "ffffff00")])
        a.rotate("head", [(0, 0, "out"), (0.15, -5, "inOut"), (0.4, 3), (0.6, 0)])
        a.scale("body", [(0, (1.03, 0.97), "out"), (0.2, (0.99, 1.02)), (0.6, (1, 1))])

        if lv < 5:
            a = rig.anim(f"transform{lv}_{lv + 1}", 0.9)
            a.attachment("pile", [(0, f"pile{lv}"), (0.25, f"pile{lv + 1}")])
            a.scale("pile", [(0, 1, "in"), (0.25, 0.7, "backOut"), (0.55, 1.22, "inOut"), (0.9, 1)])
            a.attachment("pileFlash", [(0, None), (0.25, f"pileFlash{lv + 1}"), (0.7, None)])
            a.rgba("pileFlash", [(0, "ffffff00"), (0.25, "ffffffff"), (0.7, "ffffff00")])
            a.rgba("halo", [(0, "ffffff00"), (0.3, "ffffffd0"), (0.9, "ffffff40")])
            a.translate("body", [(0, (0, 0), "out"), (0.3, (0, -18), "in"), (0.55, (0, 0)), (0.9, (0, 0))])
            for i in range(6):
                t = 0.25 + 0.05 * i
                a.scale(f"sp{i}", [(0, 0.0001), (t, 0.0001, "backOut"), (t + 0.2, 1.1, "in"), (t + 0.5, 0.0001), (0.9, 0.0001)])
                a.rotate(f"sp{i}", [(0, 0), (t, 0, "linear"), (t + 0.5, 140), (0.9, 140)])

        a = rig.anim(f"match{lv}", 1.4)
        a.attachment("pile", [(0, f"pile{lv}")])
        a.rgba("halo", [(0, "ffffff30"), (0.2, "ffffffff"), (1.0, "ffffffe0"), (1.4, "ffffff50")])
        a.translate("body", [(0, (0, 0), "out"), (0.2, (0, -40), "in"), (0.4, (0, 0), "out"), (0.6, (0, -24), "in"), (0.8, (0, 0)), (1.4, (0, 0))])
        a.rotate("head", [(0, 0), (0.2, 6, "sine"), (0.45, -6, "sine"), (0.7, 5, "sine"), (0.95, -3, "sine"), (1.2, 0), (1.4, 0)])
        a.rotate("arm", [(0, 0, "out"), (0.25, sw * 3, "inOut"), (0.9, sw * 2.5, "inOut"), (1.3, 0), (1.4, 0)])
        a.scale("pile", [(0, 1), (0.2, 1.2, "inOut"), (0.4, 1.0), (0.6, 1.15), (0.8, 1), (1.4, 1)])
        a.attachment("pileFlash", [(0, None), (0.15, f"pileFlash{lv}"), (0.9, None)])
        a.rgba("pileFlash", [(0, "ffffff00"), (0.15, "ffffffd0"), (0.9, "ffffff00")])
        for i in range(6):
            t = 0.1 + 0.12 * i
            a.scale(f"sp{i}", [(0, 0.0001), (t, 0.0001, "backOut"), (t + 0.25, 1.2, "in"), (t + 0.6, 0.0001), (1.4, 0.0001)])
            a.rotate(f"sp{i}", [(0, 0), (t, 0, "linear"), (t + 0.6, 150), (1.4, 150)])
    rig.save(OUT, IMG)


# ── jackpot plaques ──────────────────────────────────────────────────────────

def window_centre(img):
    import numpy as np
    a = np.asarray(img).astype(np.int16)
    dark = (a[..., :3].max(axis=2) < 90) & (a[..., 3] > 200)
    h, w = dark.shape
    ys, xs = np.where(dark[int(h * 0.3):, int(w * 0.15):int(w * 0.85)])
    return (int(w * 0.15) + xs.mean(), int(h * 0.3) + ys.mean())


def jackpot_rig(name, sprite, col):
    img = load(sprite)
    W, H = img.size
    rig = Rig(name, origin=(W / 2, H / 2), atlas_scale=0.6)
    rig.bone("main", "root", at=(W / 2, H / 2))
    rig.bone("value", "main", at=window_centre(img))
    g, p = fx.glow(img, col, grow=0.05, blur=0.05, strength=1.3)
    rig.region("glow", g)
    rig.slot("glow", "main", "glow", "additive", "ffffff00")
    rig.attach("glow", "glow", "glow", "main", center=(W / 2, H / 2))
    rig.image("base", img, bone="main", center=(W / 2, H / 2))
    rig.slot("value", "value")  # the client hangs the amount text here (addSlotObject)
    lt = fx.lights(img)
    rig.image("lights", lt, bone="main", center=(W / 2, H / 2), blend="additive", color="ffffff00")
    rig.image("flash", fx.flash(img), bone="main", center=(W / 2, H / 2), blend="additive", color="ffffff00")
    a = rig.anim("idle", 1.6)
    a.rgba("lights", [(0, "ffffff30"), (0.8, "ffffffb0"), (1.6, "ffffff30")])
    a = rig.anim("idle_active", 0.8)
    a.rgba("lights", [(0, "ffffff60"), (0.2, "ffffffff"), (0.4, "ffffff60"), (0.6, "ffffffff"), (0.8, "ffffff60")])
    a.rgba("glow", [(0, "ffffff80"), (0.4, "ffffffff"), (0.8, "ffffff80")])
    a.scale("main", [(0, 1, "sine"), (0.4, 1.03, "sine"), (0.8, 1)])
    a = rig.anim("match", 1.2)
    a.scale("main", [(0, 1, "out"), (0.1, 0.92, "backOut"), (0.35, 1.18, "inOut"), (0.8, 1.1, "inOut"), (1.2, 1)])
    a.rgba("flash", [(0, "ffffff00"), (0.3, "ffffffa0"), (0.6, "ffffff00")])
    a.rgba("glow", [(0, "ffffff00"), (0.3, "ffffffff"), (1.2, "ffffff80")])
    a.rgba("lights", [(0, "ffffffff"), (0.15, "ffffff40"), (0.3, "ffffffff"), (0.45, "ffffff40"), (0.6, "ffffffff"), (1.2, "ffffff80")])
    rig.save(OUT, IMG)
    return rig


# ── win banners ──────────────────────────────────────────────────────────────

def win_rig(name, sprite, col):
    img = load(sprite)
    W, H = img.size
    R = int(max(W, H) * 1.9)
    rig = Rig(name, origin=(W / 2, H / 2), atlas_scale=0.6)
    rig.bone("main", "root", at=(W / 2, H / 2))
    rig.bone("rays", "main")
    rig.bone("banner", "main")
    rig.image("rays", fx.rays(1024, 18, col), bone="rays", center=(W / 2, H / 2), size=(R, R), blend="additive", color="ffffff00")
    g, p = fx.glow(img, col, grow=0.06, blur=0.06, strength=1.4)
    rig.region("glow", g)
    rig.slot("glow", "banner", "glow", "additive", "ffffff00")
    rig.attach("glow", "glow", "glow", "banner", center=(W / 2, H / 2))
    rig.image("base", img, bone="banner", center=(W / 2, H / 2))
    rig.slot("shine", "banner", None, "additive")
    for i, f in enumerate(fx.shine_frames(img, 8, 0.14)):
        rig.region(f"shine{i}", f)
        rig.attach("shine", f"shine{i}", f"shine{i}", "banner", center=(W / 2, H / 2))
    rig.image("flash", fx.flash(img), bone="banner", center=(W / 2, H / 2), blend="additive", color="ffffff00")
    rig.region("star", STAR)
    n = 8
    for i in range(n):
        b = rig.bone(f"sp{i}", "main", at=(W / 2 + random.uniform(-0.55, 0.55) * W, H / 2 + random.uniform(-0.55, 0.55) * H), scale=0.0001)
        rig.slot(f"sp{i}", b, "star", "additive")
        rig.attach(f"sp{i}", "star", "star", b, center=rig._bone_pos[b], size=(W * 0.22, W * 0.22))
    a = rig.anim("in", 0.7)
    a.scale("banner", [(0, 0.0001, "backOut"), (0.45, 1.08, "inOut"), (0.7, 1)])
    a.rotate("banner", [(0, -12, "out"), (0.45, 2, "inOut"), (0.7, 0)])
    a.scale("rays", [(0, 0.2, "out"), (0.6, 1)])
    a.rgba("rays", [(0, "ffffff00"), (0.6, "ffffffb0")])
    a.rgba("flash", [(0, "ffffff00"), (0.35, "ffffff00"), (0.45, "ffffffc0"), (0.7, "ffffff00")])
    a.rgba("glow", [(0, "ffffff00"), (0.45, "ffffffff"), (0.7, "ffffffa0")])
    a = rig.anim("loop", 2.4)
    a.rotate("rays", [(0, 0, "linear"), (2.4, -30)])
    a.rgba("rays", [(0, "ffffffb0")])
    a.scale("banner", [(0, 1, "sine"), (1.2, 1.035, "sine"), (2.4, 1)])
    a.rgba("glow", [(0, "ffffffa0"), (1.2, "ffffffff"), (2.4, "ffffffa0")])
    a.attachment("shine", [(0.4 + 0.06 * i, f"shine{i}") for i in range(8)] + [(0.4 + 0.48, None)])
    for i in range(n):
        t = (i * 0.29) % 2.0
        a.scale(f"sp{i}", [(0, 0.0001), (t, 0.0001, "out"), (t + 0.25, 1, "in"), (t + 0.5, 0.0001), (2.4, 0.0001)])
        a.rotate(f"sp{i}", [(0, 0), (t, 0, "linear"), (t + 0.5, 90), (2.4, 90)])
    a = rig.anim("out", 0.45)
    a.scale("banner", [(0, 1, "in"), (0.15, 1.08, "backIn"), (0.45, 0.0001)])
    a.rgba("rays", [(0, "ffffffb0"), (0.35, "ffffff00")])
    a.rgba("glow", [(0, "ffffffa0"), (0.3, "ffffff00")])
    rig.save(OUT, IMG)
    return rig


def logo_rig():
    img = load("LOGO")
    W, H = img.size
    rig = Rig("logo", origin=(W / 2, H / 2), atlas_scale=0.7)
    rig.bone("main", "root", at=(W / 2, H / 2))
    g, p = fx.glow(img, (255, 110, 200), grow=0.04, blur=0.04, strength=1.2)
    rig.region("glow", g)
    rig.slot("glow", "main", "glow", "additive", "ffffff60")
    rig.attach("glow", "glow", "glow", "main", center=(W / 2, H / 2))
    rig.image("base", img, bone="main", center=(W / 2, H / 2))
    rig.slot("shine", "main", None, "additive")
    for i, f in enumerate(fx.shine_frames(img, 8, 0.12)):
        rig.region(f"shine{i}", f)
        rig.attach("shine", f"shine{i}", f"shine{i}", "main", center=(W / 2, H / 2))
    rig.region("star", STAR)
    for i in range(5):
        b = rig.bone(f"sp{i}", "main", at=(W / 2 + random.uniform(-0.42, 0.42) * W, H / 2 + random.uniform(-0.35, 0.35) * H), scale=0.0001)
        rig.slot(f"sp{i}", b, "star", "additive")
        rig.attach(f"sp{i}", "star", "star", b, center=rig._bone_pos[b], size=(H * 0.3, H * 0.3))
    for name, shine in (("idle_logo1", False), ("idle_logo2", True)):
        a = rig.anim(name, 3.0)
        a.scale("main", [(0, 1, "sine"), (1.5, 1.025, "sine"), (3.0, 1)])
        a.rgba("glow", [(0, "ffffff50"), (1.5, "ffffffb0"), (3.0, "ffffff50")])
        if shine:
            a.attachment("shine", [(0.6 + 0.07 * i, f"shine{i}") for i in range(8)] + [(0.6 + 0.56, None)])
        for i in range(5):
            t = (0.3 + i * 0.55) % 2.6
            a.scale(f"sp{i}", [(0, 0.0001), (t, 0.0001, "out"), (t + 0.25, 1, "in"), (t + 0.5, 0.0001), (3.0, 0.0001)])
            a.rotate(f"sp{i}", [(0, 0), (t, 0, "linear"), (t + 0.5, 90), (3.0, 90)])
    rig.save(OUT, IMG)


def main():
    single_symbol("h1", "H1", (190, 110, 255))
    single_symbol("h2", "H2", (90, 230, 120))
    single_symbol("h3", "H3", (90, 170, 255))
    single_symbol("hammer", "H4", (140, 255, 120))
    single_symbol("axe", "H5", (255, 90, 90))
    single_symbol("wild", "W", (255, 200, 80), big=True)
    single_symbol("chest", "C", (255, 140, 210), match_names=("match", "match1"))
    skinned_symbol("low_symbols", {"L1": ("L1", (255, 70, 90)), "L2": ("L2", (220, 90, 255)), "L3": ("L3", (90, 230, 120)), "L4": ("L4", (90, 150, 255))})
    skinned_symbol("coins", {
        "gold": ("QH", (255, 210, 90)), "red": ("S1", (255, 90, 190)), "blue": ("S2", (90, 170, 255)), "green": ("S3", (90, 235, 120)),
        "bonus_wolf": ("COLLECT_BLUE", (90, 170, 255)), "bonus_bull": ("COLLECT_GREEN", (90, 235, 120)),
        "bonus_raven": ("MULT", (255, 90, 190)), "x": ("MULT", (255, 90, 190)),
    }, anims_extra=("transitionWolf", "transitionBull"))
    for name, (prefix, chip, col) in LEVEL_PIGS.items():
        pig_levels_rig(name, prefix, chip, col)
    for name, sp, col in (("grand", "JP_GRAND", (255, 80, 80)), ("major", "JP_MAJOR", (220, 90, 255)), ("minor", "JP_MINOR", (80, 180, 255)), ("mini", "JP_MINI", (90, 235, 110))):
        jackpot_rig(name, sp, col)
    for name, sp, col in (("big_win", "WIN_BIG", (255, 120, 200)), ("mega_win", "WIN_MEGA", (200, 120, 255)), ("epic_win", "WIN_EPIC", (255, 200, 90)), ("total_win", "WIN_TOTAL", (255, 120, 200))):
        win_rig(name, sp, col)
    logo_rig()


if __name__ == "__main__":
    import sys
    main()


# ── pigs with 5 levels (the pots, v2) ────────────────────────────────────────
import json as _json
import numpy as _np
from spinekit import grid_mesh

ART_LEVELS = (3, 4, 5)  # the level sheets' looks used in the game (levels 1-2 of the sheets are skipped)
NL = len(ART_LEVELS)
CHIPS = (2, 3, 5)  # chips on the counter per level
SHOW_CHIPS = False  # the user removed the chips from the collectors
POD_W = 520  # every level is scaled so its podium is this wide (rig units)
LEVEL_PIGS = {
    # rig: (sprite prefix, chip sprite for the counter, glow colour)
    "chest_blue": ("ELVIS", "COLLECT_BLUE", (80, 170, 255)),
    "chest_red": ("SHOWGIRL", "MULT", (255, 80, 190)),
    "chest_green": ("BOSS", "COLLECT_GREEN", (90, 235, 120)),
}


def podium_width(img, y):
    a = _np.asarray(img)[..., 3] > 60
    xs = _np.where(a[min(img.height - 1, y)])[0]
    return xs.max() - xs.min() if len(xs) else img.width


def chip_fan(chip, n, size):
    """n casino chips leaning on each other on the counter (bottom-aligned), as one image."""
    c = chip.resize((size, size), Image.LANCZOS)
    W = int(size * (1 + 0.42 * (n - 1))) + 20
    H = size + 30 + int(size * 0.12 * (n - 1))
    out = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    order = list(range(n))
    for i in order:
        rot = [-14, 10, -6, 14, -10][i]
        r = c.rotate(rot, resample=Image.BICUBIC, expand=True)
        x = 10 + int(i * size * 0.42) - (r.width - size) // 2
        y = H - r.height - int(size * 0.12 * ((i * 3) % n)) // max(1, n - 1 or 1) - 4
        out.alpha_composite(r, (max(0, x), max(0, y)))
    return out


def pig_levels_rig(name, prefix, chip_name, col):
    tops = _json.load(open(f"{CUT}/podium_tops.json"))
    chip = load(chip_name)
    rig = Rig(name, origin=(0, 0), atlas_scale=0.75)
    rig.bone("pig", "root", at=(0, 0))
    levels = []
    for L, art_level in enumerate(ART_LEVELS, 1):
        img = load(f"{prefix}_{art_level}")
        pt = tops[f"{prefix}_{art_level}"]
        k = POD_W / podium_width(img, pt + 40)
        img = img.resize((round(img.width * k), round(img.height * k)), Image.LANCZOS)
        pt = round(pt * k)
        W, H = img.size
        tl = (-W / 2, -H)  # bottom centre of the podium at the origin
        top_y = -H + fx.bbox(img)[1]
        pod_y = -H + pt
        levels.append(dict(img=img, tl=tl, top=top_y, pod=pod_y, W=W, H=H))
    rig.sw, rig.sh = POD_W, max(l["H"] for l in levels)
    # halo behind everything (one per level)
    rig.bone("fx", "pig", at=(0, -rig.sh * 0.45))
    rig.slot("halo", "fx", None, "additive", "ffffff00")
    for L, lv in enumerate(levels, 1):
        g, p = fx.glow(lv["img"], col, grow=0.05, blur=0.05, strength=1.3)
        rig.region(f"halo{L}", g)
        rig.attach("halo", f"halo{L}", f"halo{L}", "fx", topleft=(lv["tl"][0] - p, lv["tl"][1] - p))
    for L, lv in enumerate(levels, 1):
        img, (x0, y0) = lv["img"], lv["tl"]
        h = lv["pod"] - lv["top"]
        torso = rig.bone(f"torso{L}", "pig", at=(0, lv["pod"]))
        head = rig.bone(f"head{L}", f"torso{L}", at=(0, lv["top"] + 0.55 * h))
        # podium (static) and the character as a weighted mesh (head sways, torso breathes, no seams)
        cut_y = int(lv["pod"] - y0 + 20)
        pod = img.crop((0, int(lv["pod"] - y0 - 10), img.width, img.height))
        char = img.crop((0, 0, img.width, cut_y))
        rig.region(f"podium{L}", pod)
        rig.slot(f"podium{L}", "pig", None)
        rig.attach(f"podium{L}", f"podium{L}", f"podium{L}", "pig", topleft=(x0, lv["pod"] - 10))
        rig.region(f"char{L}", char)
        rig.slot(f"char{L}", torso, None)
        ya, yb = lv["top"] + 0.72 * h, lv["top"] + 0.32 * h

        def weights(px, py, torso=torso, head=head, ya=ya, yb=yb):
            t = min(1, max(0, (ya - py) / (ya - yb)))
            t = t * t * (3 - 2 * t)
            return [(torso, 1 - t), (head, t)]
        grid_mesh(rig, f"char{L}", f"char{L}", f"char{L}", (x0, y0), char.size, weights, cols=6, rows=9)
    # chips on the counter (grow with the level), flashes, stars
    pile_y = sum(l["pod"] for l in levels) / len(levels) + 46
    rig.bone("pile", "pig", at=(POD_W * 0.22, pile_y))
    rig.slot("pile", "pile", None)
    rig.slot("pileFlash", "pile", None, "additive")
    size = int(POD_W * 0.27)
    for L in range(1, NL + 1):
        fan = chip_fan(chip, CHIPS[L - 1], size)
        rig.region(f"pile{L}", fan)
        rig.attach("pile", f"pile{L}", f"pile{L}", "pile", center=(POD_W * 0.22, pile_y - fan.height / 2), size=fan.size)
        rig.region(f"pileFlash{L}", fx.flash(fan, (255, 240, 200)))
        rig.attach("pileFlash", f"pileFlash{L}", f"pileFlash{L}", "pile", center=(POD_W * 0.22, pile_y - fan.height / 2), size=fan.size)
    rig.slot("flash", "pig", None, "additive")
    for L, lv in enumerate(levels, 1):
        rig.region(f"flash{L}", fx.flash(lv["img"]))
        rig.attach("flash", f"flash{L}", f"flash{L}", "pig", topleft=lv["tl"])
    rig.region("star", STAR)
    for i in range(6):
        b = rig.bone(f"sp{i}", "pig", at=(random.uniform(-0.5, 0.5) * POD_W, -random.uniform(0.35, 0.95) * rig.sh * 0.8), scale=0.0001)
        rig.slot(f"sp{i}", b, "star", "additive")
        rig.attach(f"sp{i}", "star", "star", b, center=rig._bone_pos[b], size=(120, 120))

    def show(a, L, t=0):
        """level L's attachments on (every other level off) at time t."""
        for M in range(1, NL + 1):
            a.attachment(f"podium{M}", [(t, f"podium{M}" if M == L else None)])
            a.attachment(f"char{M}", [(t, f"char{M}" if M == L else None)])
        a.attachment("pile", [(t, f"pile{L}")])
        a.attachment("halo", [(t, f"halo{L}")])

    for L in range(1, NL + 1):
        halo = ["30", "50", "70"][L - 1]
        a = rig.anim(f"idle{L}", 3.2)
        show(a, L)
        a.attachment("flash", [(0, None)])
        a.attachment("pileFlash", [(0, None)])
        a.rotate(f"head{L}", [(0, -3, "sine"), (1.6, 3, "sine"), (3.2, -3)])
        a.scale(f"torso{L}", [(0, (1, 1), "sine"), (1.6, (1.01, 1.025), "sine"), (3.2, (1, 1))])
        a.rgba("halo", [(0, f"ffffff{halo}"), (1.6, "ffffff" + format(min(255, int(halo, 16) * 2), "02x")), (3.2, f"ffffff{halo}")])
        if L >= 2:
            t = 0.9 if L == 2 else 0.4
            a.scale("sp0", [(0, 0.0001), (t, 0.0001, "out"), (t + 0.4, 0.7, "in"), (t + 0.8, 0.0001), (3.2, 0.0001)])
            a.scale("sp1", [(0, 0.0001), (t + 1.4, 0.0001, "out"), (t + 1.8, 0.6, "in"), (t + 2.2, 0.0001), (3.2, 0.0001)])

        a = rig.anim(f"collect{L}", 0.6)
        show(a, L)
        a.scale("pile", [(0, (1.18, 0.86), "out"), (0.16, (0.95, 1.08)), (0.32, (1.02, 0.98)), (0.6, (1, 1))])
        a.attachment("pileFlash", [(0, f"pileFlash{L}"), (0.35, None)])
        a.rgba("pileFlash", [(0, "ffffffc0"), (0.35, "ffffff00")])
        a.attachment("flash", [(0, None)])
        a.rotate(f"head{L}", [(0, 0, "out"), (0.15, -6, "inOut"), (0.4, 4), (0.6, 0)])
        a.scale(f"torso{L}", [(0, (1.04, 0.96), "out"), (0.2, (0.99, 1.03)), (0.6, (1, 1))])

        if L < NL:
            N = L + 1
            a = rig.anim(f"transform{L}_{N}", 1.0)
            show(a, L, 0)
            show(a, N, 0.32)
            a.attachment("flash", [(0, f"flash{L}"), (0.32, f"flash{N}"), (0.9, None)])
            a.rgba("flash", [(0, "ffffff00"), (0.3, "ffffffff", "stepped"), (0.32, "ffffffff"), (0.9, "ffffff00")])
            a.scale("pig", [(0, 1, "in"), (0.3, (1.08, 0.9), "out"), (0.45, (0.92, 1.12), "inOut"), (0.7, (1.03, 0.98)), (1.0, 1)])
            a.rgba("halo", [(0, "ffffff20"), (0.32, "ffffffff"), (1.0, "ffffff60")])
            a.attachment("pileFlash", [(0, None)])
            for i in range(6):
                t = 0.3 + 0.05 * i
                a.scale(f"sp{i}", [(0, 0.0001), (t, 0.0001, "backOut"), (t + 0.22, 1.2, "in"), (t + 0.55, 0.0001), (1.0, 0.0001)])
                a.rotate(f"sp{i}", [(0, 0), (t, 0, "linear"), (t + 0.55, 140), (1.0, 140)])

        a = rig.anim(f"match{L}", 1.4)
        show(a, L)
        a.rgba("halo", [(0, "ffffff30"), (0.2, "ffffffff"), (1.0, "ffffffe0"), (1.4, "ffffff50")])
        a.translate("pig", [(0, (0, 0), "out"), (0.2, (0, -34), "in"), (0.4, (0, 0), "out"), (0.6, (0, -20), "in"), (0.8, (0, 0)), (1.4, (0, 0))])
        a.rotate(f"head{L}", [(0, 0), (0.2, 7, "sine"), (0.45, -7, "sine"), (0.7, 5, "sine"), (0.95, -3, "sine"), (1.2, 0), (1.4, 0)])
        a.scale("pile", [(0, 1), (0.2, 1.22, "inOut"), (0.4, 1.0), (0.6, 1.15), (0.8, 1), (1.4, 1)])
        a.attachment("flash", [(0, None), (0.1, f"flash{L}"), (0.6, None)])
        a.rgba("flash", [(0, "ffffff00"), (0.1, "ffffff90"), (0.6, "ffffff00")])
        a.attachment("pileFlash", [(0, None)])
        for i in range(6):
            t = 0.1 + 0.12 * i
            a.scale(f"sp{i}", [(0, 0.0001), (t, 0.0001, "backOut"), (t + 0.25, 1.2, "in"), (t + 0.6, 0.0001), (1.4, 0.0001)])
            a.rotate(f"sp{i}", [(0, 0), (t, 0, "linear"), (t + 0.6, 150), (1.4, 150)])
    if not SHOW_CHIPS:
        # No chips on the counters: drop the pile art (the `pile` bone stays: scatters fly to it).
        for slot in ("pile", "pileFlash"):
            rig.skins["default"].pop(slot, None)
            for a in rig.anims.values():
                a.data.get("slots", {}).pop(slot, None)
        for k in [k for k in rig.regions if k.startswith("pile")]:
            del rig.regions[k]
    rig.save(OUT, IMG)
    return rig, levels
