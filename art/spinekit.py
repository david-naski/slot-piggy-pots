"""
spinekit — write Spine 4.2 skeletons (JSON) + texture atlases from Python.

Coordinates: you author in SOURCE-IMAGE pixels (x right, y DOWN) relative to an
origin you pick; the kit converts to Spine's y-up space. Every region attachment
is an image (PIL RGBA) placed by its top-left corner in source pixels.

    rig = Rig("h1", origin=(300, 300))          # origin in source px
    rig.bone("main", "root", at=(300, 300))
    rig.image("h1_base", img, slot="base", bone="main", topleft=(0, 0))
    a = rig.anim("match", 1.33)
    a.scale("main", [(0, 1), (0.25, 1.18, "backOut"), (1.33, 1)])
    a.rgba("glow", [(0, "ffffff00"), (0.3, "ffffffff"), (1.0, "ffffff00")])
    rig.save("out/")   # out/h1.json, out/h1.atlas, out/h1.png, out/images/h1/*.png

Bezier easing is written as Spine 4.x absolute curves (cx1, cy1, cx2, cy2 per channel).
"""
import json, os, math, hashlib
from PIL import Image

EASE = {
    None: None,
    "linear": None,
    "in": (0.42, 0, 1, 1),
    "out": (0, 0, 0.58, 1),
    "inOut": (0.42, 0, 0.58, 1),
    "sine": (0.37, 0, 0.63, 1),
    "backOut": (0.34, 1.56, 0.64, 1),
    "backIn": (0.36, 0, 0.66, -0.56),
    "quadOut": (0.5, 1, 0.89, 1),
    "expoOut": (0.16, 1, 0.3, 1),
}


def _curve(t0, vals0, t1, vals1, ease):
    """Spine 4.x curve array for a key going (t0, vals0) -> (t1, vals1)."""
    if ease == "stepped":
        return "stepped"
    b = EASE.get(ease, ease)
    if b is None:
        return None
    a, bb, c, d = b
    out = []
    for v0, v1 in zip(vals0, vals1):
        out += [round(t0 + a * (t1 - t0), 4), round(v0 + bb * (v1 - v0), 4), round(t0 + c * (t1 - t0), 4), round(v0 + d * (v1 - v0), 4)]
    return out


class Anim:
    def __init__(self, rig, name, duration):
        self.rig, self.name, self.duration = rig, name, duration
        self.data = {}
        self.events = []

    def _keys(self, kind, target, timeline, keys, fields, default):
        """keys: [(time, value | (v1, v2), ease_to_next?)]"""
        out = []
        norm = []
        for k in keys:
            t, v = k[0], k[1]
            ease = k[2] if len(k) > 2 else "inOut"
            vals = list(v) if isinstance(v, (tuple, list)) else [v]
            norm.append((t, vals, ease))
        for i, (t, vals, ease) in enumerate(norm):
            key = {}
            if t:
                key["time"] = round(t, 4)
            for f, v in zip(fields, vals):
                if v != default or True:
                    key[f] = round(v, 4)
            if i + 1 < len(norm):
                c = _curve(t, vals, norm[i + 1][0], norm[i + 1][1], ease)
                if c is not None:
                    key["curve"] = c
            out.append(key)
        self.data.setdefault(kind, {}).setdefault(target, {})[timeline] = out
        return self

    # bone timelines (values are ABSOLUTE offsets from the setup pose, as in Spine)
    def rotate(self, bone, keys):
        return self._keys("bones", bone, "rotate", keys, ["value"], 0)

    def translate(self, bone, keys):
        # keys give (dx, dy) in SOURCE px (y down) -> spine y up
        conv = [(k[0], (k[1][0], -k[1][1]), *k[2:]) for k in keys]
        return self._keys("bones", bone, "translate", conv, ["x", "y"], 0)

    def scale(self, bone, keys):
        conv = [(k[0], (k[1], k[1]) if not isinstance(k[1], (tuple, list)) else k[1], *k[2:]) for k in keys]
        return self._keys("bones", bone, "scale", conv, ["x", "y"], 1)

    def shear(self, bone, keys):
        return self._keys("bones", bone, "shear", keys, ["x", "y"], 0)

    def rgba(self, slot, keys):
        out = []
        for i, k in enumerate(keys):
            key = {"color": k[1]}
            if k[0]:
                key["time"] = round(k[0], 4)
            if len(k) > 2 and k[2] == "stepped":
                key["curve"] = "stepped"
            out.append(key)
        self.data.setdefault("slots", {}).setdefault(slot, {})["rgba"] = out
        return self

    def attachment(self, slot, keys):
        """keys: [(time, attachment name | None)]"""
        out = []
        for t, name in keys:
            key = {"name": name}
            if t:
                key["time"] = round(t, 4)
            out.append(key)
        self.data.setdefault("slots", {}).setdefault(slot, {})["attachment"] = out
        return self

    def event(self, t, name):
        self.rig.events.add(name)
        self.events.append({"time": round(t, 4), "name": name})
        return self

    def json(self):
        d = dict(self.data)
        if self.events:
            d["events"] = sorted(self.events, key=lambda e: e["time"])
        # pin the duration with a dummy key on root if needed
        d.setdefault("bones", {}).setdefault("root", {}).setdefault("rotate", [{"value": 0}, {"time": round(self.duration, 4), "value": 0}])
        return d


class Rig:
    def __init__(self, name, origin=(0, 0), images_dir=None, atlas_scale=1.0, max_page=2048):
        self.name = name
        self.ox, self.oy = origin
        self.bones = [{"name": "root"}]
        self._bone_pos = {"root": (self.ox, self.oy)}
        self.slots = []
        self.skins = {"default": {}}
        self.regions = {}  # region name -> PIL image
        self.anims = {}
        self.events = set()
        self.atlas_scale = atlas_scale  # regions are stored at this scale (attachment size stays in source px)
        self.max_page = max_page
        self.extra = {}  # e.g. constraints

    # ── structure ──
    def bone(self, name, parent="root", at=None, rotation=0, scale=1, **kw):
        """at: bone position in SOURCE px (absolute)."""
        px, py = at if at is not None else self._bone_pos[parent]
        bx, by = self._bone_pos[parent]
        b = {"name": name, "parent": parent}
        dx, dy = px - bx, -(py - by)
        if dx:
            b["x"] = round(dx, 2)
        if dy:
            b["y"] = round(dy, 2)
        if rotation:
            b["rotation"] = rotation
        if scale != 1:
            b["scaleX"] = b["scaleY"] = scale
        b.update(kw)
        self.bones.append(b)
        self._bone_pos[name] = (px, py)
        return name

    def slot(self, name, bone, attachment=None, blend=None, color=None):
        s = {"name": name, "bone": bone}
        if attachment:
            s["attachment"] = attachment
        if blend:
            s["blend"] = blend
        if color:
            s["color"] = color
        self.slots.append(s)
        return name

    def region(self, name, img):
        self.regions[name] = img
        return name

    def attach(self, slot, att, region, bone, topleft=None, center=None, size=None, skin="default", rotation=0):
        """Place a region attachment. topleft/center in SOURCE px (absolute); size defaults to the image size."""
        img = self.regions[region]
        w, h = size or img.size
        if center is None:
            center = (topleft[0] + w / 2, topleft[1] + h / 2)
        bx, by = self._bone_pos[bone]
        a = {"x": round(center[0] - bx, 2), "y": round(-(center[1] - by), 2), "width": round(w, 2), "height": round(h, 2)}
        if region != att:
            a["path"] = region
        if rotation:
            a["rotation"] = rotation
        self.skins.setdefault(skin, {}).setdefault(slot, {})[att] = a
        return att

    def image(self, name, img, slot=None, bone="root", topleft=(0, 0), center=None, blend=None, color=None, visible=True, size=None):
        """region + slot + attachment in one call (slot name defaults to the image name)."""
        slot = slot or name
        self.region(name, img)
        if not any(s["name"] == slot for s in self.slots):
            self.slot(slot, bone, name if visible else None, blend, color)
        self.attach(slot, name, name, bone, topleft=None if center else topleft, center=center, size=size)
        return slot

    def anim(self, name, duration):
        a = Anim(self, name, duration)
        self.anims[name] = a
        return a

    # ── output ──
    def _pack(self):
        items = sorted(self.regions.items(), key=lambda kv: -kv[1].height)
        pages, page, x, y, row_h = [], [], 1, 1, 0
        P = self.max_page
        scaled = {}
        for n, im in items:
            if self.atlas_scale != 1:
                im = im.resize((max(1, round(im.width * self.atlas_scale)), max(1, round(im.height * self.atlas_scale))), Image.LANCZOS)
            if im.width > P - 2 or im.height > P - 2:
                s = (P - 2) / max(im.size)
                im = im.resize((int(im.width * s), int(im.height * s)), Image.LANCZOS)
            # strip transparent margins; the atlas `offsets` line restores them
            b = im.getchannel("A").point(lambda v: 255 if v > 2 else 0).getbbox() or (0, 0, 1, 1)
            ow, oh = im.size
            im = im.crop(b)
            im.info["offsets"] = (b[0], oh - b[3], ow, oh)
            scaled[n] = im
        for n in [k for k, _ in items]:
            im = scaled[n]
            if x + im.width + 1 > P:
                x, y, row_h = 1, y + row_h + 2, 0
            if y + im.height + 1 > P:
                pages.append(page)
                page, x, y, row_h = [], 1, 1, 0
            page.append((n, x, y, im))
            x += im.width + 2
            row_h = max(row_h, im.height)
        if page:
            pages.append(page)
        return pages

    def save(self, out_dir, images_dir=None):
        os.makedirs(out_dir, exist_ok=True)
        pages = self._pack()
        atlas_lines = []
        for i, page in enumerate(pages):
            W = max(x + im.width for _, x, _, im in page) + 1
            H = max(y + im.height for _, _, y, im in page) + 1
            W, H = 1 << (W - 1).bit_length(), 1 << (H - 1).bit_length()
            sheet = Image.new("RGBA", (W, H), (0, 0, 0, 0))
            for n, x, y, im in page:
                sheet.alpha_composite(im.convert("RGBA"), (x, y))
            ext = getattr(self, "page_format", "webp")
            fname = f"{self.name}.{ext}" if len(pages) == 1 else f"{self.name}_{i + 1}.{ext}"
            if ext == "webp":
                sheet.save(os.path.join(out_dir, fname), "WEBP", quality=88, method=6, exact=True)
            else:
                sheet.save(os.path.join(out_dir, fname), optimize=True)
            atlas_lines += ([""] if i else []) + [fname, f"size:{W},{H}", "filter:Linear,Linear", "pma:false"]
            for n, x, y, im in page:
                atlas_lines += [n, f"bounds:{x},{y},{im.width},{im.height}"]
                ox, oy, ow, oh = im.info["offsets"]
                if (ox, oy, ow, oh) != (0, 0, im.width, im.height):
                    atlas_lines.append(f"offsets:{ox},{oy},{ow},{oh}")
        open(os.path.join(out_dir, f"{self.name}.atlas"), "w").write("\n".join(atlas_lines) + "\n")
        if images_dir:  # editor-friendly loose images (Spine "Import Data" + images folder)
            d = os.path.join(images_dir, self.name)
            os.makedirs(d, exist_ok=True)
            for n, im in self.regions.items():
                im.save(os.path.join(d, f"{n}.png"))
        # bounds for the skeleton header
        xs, ys = [], []
        for skin in self.skins.values():
            for slot, atts in skin.items():
                bone = next(s["bone"] for s in self.slots if s["name"] == slot)
                bx, by = self._bone_pos[bone]
                for a in atts.values():
                    if a.get("type") == "mesh":
                        continue
                    cx, cy = bx - self.ox + a["x"], -(by - self.oy) + a["y"]
                    xs += [cx - a["width"] / 2, cx + a["width"] / 2]
                    ys += [cy - a["height"] / 2, cy + a["height"] / 2]
        # the root bone sits at the origin
        self.bones[0] = {"name": "root"}
        for b in self.bones[1:]:
            if b["parent"] == "root":
                px, py = self._bone_pos[b["name"]]
                b["x"], b["y"] = round(px - self.ox, 2), round(-(py - self.oy), 2)
                if not b["x"]:
                    b.pop("x")
                if not b["y"]:
                    b.pop("y")
        body = {
            "bones": self.bones,
            "slots": self.slots,
            **self.extra,
            "skins": [{"name": k, "attachments": v} for k, v in self.skins.items()],
            "animations": {k: a.json() for k, a in self.anims.items()},
        }
        if self.events:
            body = {"events": {e: {} for e in sorted(self.events)}, **body}
        h = hashlib.sha1(json.dumps(body, sort_keys=True).encode()).hexdigest()[:11]
        skel = {"hash": h, "spine": "4.2.43", "x": round(min(xs), 2) if xs else 0, "y": round(min(ys), 2) if ys else 0,
                "width": round(max(xs) - min(xs), 2) if xs else 0, "height": round(max(ys) - min(ys), 2) if ys else 0, "images": "./images/"}
        json.dump({"skeleton": skel, **body}, open(os.path.join(out_dir, f"{self.name}.json"), "w"), separators=(",", ":"))
        return pages


def grid_mesh(rig, slot, att, region, img_topleft, size, bones_weights, cols=5, rows=8, skin="default"):
    """A weighted grid mesh over a region. bones_weights(x, y) -> [(bone, weight), ...] for a vertex at
    SOURCE px (x, y). Vertices are bound in each bone's setup space (bones must be unrotated, scale 1)."""
    x0, y0 = img_topleft
    w, h = size
    idx = {}
    order = []
    # hull first (clockwise around the border), then the interior
    border = [(c, 0) for c in range(cols + 1)] + [(cols, r) for r in range(1, rows + 1)] + \
             [(c, rows) for c in range(cols - 1, -1, -1)] + [(0, r) for r in range(rows - 1, 0, -1)]
    inner = [(c, r) for r in range(1, rows) for c in range(1, cols)]
    for p in border + inner:
        idx[p] = len(order)
        order.append(p)
    bone_index = {b["name"]: i for i, b in enumerate(rig.bones)}
    uvs, verts = [], []
    for c, r in order:
        u, v = c / cols, r / rows
        px, py = x0 + u * w, y0 + v * h
        uvs += [round(u, 5), round(v, 5)]
        bw = [(b, wt) for b, wt in bones_weights(px, py) if wt > 1e-4]
        s = sum(wt for _, wt in bw)
        verts.append(len(bw))
        for b, wt in bw:
            bx, by = rig._bone_pos[b]
            verts += [bone_index[b], round(px - bx, 2), round(-(py - by), 2), round(wt / s, 4)]
    tris = []
    for r in range(rows):
        for c in range(cols):
            a, b_, cc, d = idx[(c, r)], idx[(c + 1, r)], idx[(c + 1, r + 1)], idx[(c, r + 1)]
            tris += [a, b_, cc, a, cc, d]
    m = {"type": "mesh", "uvs": uvs, "triangles": tris, "vertices": verts, "hull": len(border), "width": round(w, 2), "height": round(h, 2)}
    if region != att:
        m["path"] = region
    rig.skins.setdefault(skin, {}).setdefault(slot, {})[att] = m
    return att
