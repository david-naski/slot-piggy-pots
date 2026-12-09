"""Import the artist's UI PSD export (art agent: layers + manifest.json) as the stage art:
the layers into src/assets/stage/ (the `stage` sheet: run `npm run atlas` after) and src/resources/stageArt.ts
(frames, centres, geometry).

    python -I scripts/import-ui-psd.py [ui-psd folder] && npm run atlas stage
"""
import json
import shutil
import sys
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SRC = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(r"C:\Projects\SlotPipeline\projects\3-piggy-pots\art\layers\ui-psd")
SHEET_SRC = ROOT / "src" / "assets" / "stage"
OUT_TS = ROOT / "src" / "resources" / "stageArt.ts"
# The logo is rigged separately; the client draws its own uniform cell grid.
SKIP = ("text_samples/", "logo/", "bonus/grid.png")
BONUS_TYPE = {"column": 1, "collect": 2, "multy": 3}
BONUS_BACK = ("glow", "panel_top", "title_glow", "title", "stone_glow", "sparkles", "stone", "top_shine")
JACKPOT_KEYS = ("grand", "major", "minor", "mini")

man = json.loads((SRC / "manifest.json").read_text(encoding="utf-8"))
comps = man["compositions"]
geo = man["geometry"]


def frame_name(file):
    return file[:-4]


def write_sources():
    """Every layer as a source image of the `stage` sheet (packed by `npm run atlas`)."""
    shutil.rmtree(SHEET_SRC, ignore_errors=True)
    for entry in man["images"]:
        f = entry["file"]
        if f.startswith(SKIP):
            continue
        out = SHEET_SRC / f
        out.parent.mkdir(parents=True, exist_ok=True)
        Image.open(SRC / f).convert("RGBA").save(out)


def r(v):
    return round(float(v), 3)


def layer(l, origin=(0, 0)):
    scale = l["drawSize"][0] / l["size"][0]
    return {"id": l["id"], "frame": frame_name(l["file"]), "x": r(l["center"][0] - origin[0]), "y": r(l["center"][1] - origin[1]), "scale": r(scale)}


def by_id(comp, ident):
    return next(l for l in comps[comp]["layers"] if l["id"] == ident)


def text(l, origin=(0, 0)):
    t = l["text"]
    fill = t["fill"]
    # A gradient fill becomes its middle stop.
    color = fill["color"] if fill["type"] == "solid" else fill["stops"][len(fill["stops"]) // 2]["color"]
    return {
        "x": r(t["glyphBoxCenter"][0] - origin[0]),
        "y": r(t["glyphBoxCenter"][1] - origin[1]),
        "capH": r(t["glyphBoxSize"][1]),
        "fill": int(color[1:], 16),
        "stroke": int(t["stroke"]["color"][1:], 16),
        "strokeW": r(t["stroke"]["size"]),
    }


def build_data():
    panel = comps["panel"]["layers"]
    pick = lambda comp, ids: [layer(l) for l in comps[comp]["layers"] if l["id"] in ids]
    src = man["sources"]["Panel"]["size"]
    k = man["exportScale"]
    origin = comps["panel"]["originInPsdExportPx"]

    mult = [l for l in comps["bonus_multy"]["layers"] if l["id"].startswith("multiplier_") and l["kind"] == "textDynamic"]
    plate_y = geo["multipliers"][0]["plateCenter"][1]
    mult_text = text(mult[0], (0, plate_y))
    mult_text["x"] = 0

    cols = comps["bonus_column"]["layers"]
    empty = next(c for c in geo["collectors"] if c["look"] == "empty")
    full = next(c for c in geo["collectors"] if c["look"] == "full")
    empty_layers = [
        {"id": "shadow", "frame": "bonus/column/collector_empty_shadow", "x": r(empty["shadowCenter"][0] - empty["bankCenter"][0]), "y": r(empty["shadowCenter"][1] - empty["bankCenter"][1]), "scale": 1},
        {"id": "bank", "frame": "bonus/column/collector_empty_bank", "x": 0, "y": 0, "scale": 1},
    ]
    order = [l["id"] for l in cols if l["id"].startswith("collector_full_")]
    order = list(dict.fromkeys(order))
    full_layers = [
        {"id": i.replace("collector_full_", ""), "frame": f"bonus/column/{i}", "x": r(full["layersRelativeToBank"][i][0]), "y": r(full["layersRelativeToBank"][i][1]), "scale": 1}
        for i in order
    ]
    amount = next(l for l in cols if l["id"].startswith("collector_amount_"))
    amount_col = next(c for c in geo["collectors"] if c["column"] == int(amount["id"][-1]))

    return {
        "canvas": {"w": src[0] * k, "h": src[1] * k, "originX": origin[0], "originY": origin[1]},
        "window": {"w": geo["reelWindow"]["size"][0], "h": geo["reelWindow"]["size"][1]},
        "panel": {
            "back": pick("panel", ("glow", "panel_top")),
            "bg": layer(by_id("panel", "panel_bg")),
            "front": pick("panel", ("lines", "frame", "shine")),
        },
        "bonus": {str(t): pick(f"bonus_{name}", BONUS_BACK) for name, t in sorted(BONUS_TYPE.items(), key=lambda kv: kv[1])},
        "bonusFront": pick("bonus_multy", ("frame", "shine")),
        "jackpots": {
            "layers": [layer(l) for l in panel if l["id"] in ("scoreboard_body", "scoreboard_top", "lights")],
            "rows": {
                key: {"glow": layer(by_id("panel", f"glow_{key}")), "label": layer(by_id("panel", f"label_{key}")), "amount": text(by_id("panel", f"jackpot_amount_{key}"))}
                for key in JACKPOT_KEYS
            },
        },
        "multipliers": {"shadow": layer(by_id("bonus_multy", "multipliers_shadow")), "plate": "bonus/multy/multiplier_plate", "y": r(plate_y), "text": mult_text},
        "collectors": {
            "emptyY": r(empty["bankCenter"][1]),
            "fullY": r(full["bankCenter"][1]),
            "empty": empty_layers,
            "full": full_layers,
            "amount": text(amount, amount_col["bankCenter"]),
        },
        "respins": {
            "badge": layer(by_id("bonus_multy", "respins_badge")),
            "digit": text(by_id("bonus_multy", "respins_digit")),
            "label": layer(by_id("bonus_multy", "respins_label")),
        },
    }


TS_HEAD = """/** Generated by scripts/import-ui-psd.py from the artist's UI PSD export: do not edit. Export px, from the reel-window centre. */
export interface StageLayer {
  id: string;
  frame: string;
  x: number;
  y: number;
  scale: number;
}
/** A dynamic text: its centre, the height of its capitals, colours. */
export interface StageText {
  x: number;
  y: number;
  capH: number;
  fill: number;
  stroke: number;
  strokeW: number;
}
interface JackpotRow {
  glow: StageLayer;
  label: StageLayer;
  amount: StageText;
}
export interface StageData {
  /** The PSD canvas and where the window centre sits in it. */
  canvas: { w: number; h: number; originX: number; originY: number };
  window: { w: number; h: number };
  panel: { back: StageLayer[]; bg: StageLayer; front: StageLayer[] };
  /** Per bonus type: what stands behind the window. */
  bonus: Record<1 | 2 | 3, StageLayer[]>;
  bonusFront: StageLayer[];
  jackpots: { layers: StageLayer[]; rows: Record<"grand" | "major" | "minor" | "mini", JackpotRow> };
  multipliers: { shadow: StageLayer; plate: string; y: number; text: StageText };
  /** Layers and the amount are relative to the bank's centre. */
  collectors: { emptyY: number; fullY: number; empty: StageLayer[]; full: StageLayer[]; amount: StageText };
  respins: { badge: StageLayer; digit: StageText; label: StageLayer };
}

export const STAGE: StageData = """

write_sources()
OUT_TS.write_text(TS_HEAD + json.dumps(build_data(), indent=2) + ";\n", encoding="utf-8", newline="\n")
print(f"wrote {OUT_TS}")
