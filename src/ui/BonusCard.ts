/**
 * BonusCard — the picture card of a bonus, built from the game's CURRENT art
 * (no pre-baked card images):
 *   - the bonus name: the artist's PSD title (`stage` sheet, `bonus/<name>/title` + its glow),
 *   - the host: the pot's pig rig (`chest_blue` / `chest_red` / `chest_green`) in its top look (`idle3`),
 *   - the special coin: the high-resolution scatter still (`introCoin<type>`, from Symbols.psd).
 *
 * Drawn at CARD_W x CARD_H with the origin at the card's centre; callers scale it.
 * `live` false freezes the rig on its first frame (for still renders, e.g. the rules page).
 */
import type { BuyCardFace } from "@naskistudios/slot-kit";
import * as PIXI from "pixi.js";
import type { Spine } from "@esotericsoftware/spine-pixi-v8";
import { createSpine, introCoin, tex, type SpineKey } from "../resources/assets";
import { BONUS, type BonusType } from "../features/game";

export const CARD_W = 420;
export const CARD_H = 720;

const RIG: Record<BonusType, SpineKey> = { 1: "potRed", 2: "potBlue", 3: "potGreen" };
const TITLE: Record<BonusType, string> = { 1: "column", 2: "collect", 3: "multy" };
/** The card body per bonus: top, middle, bottom of the inner gradient. */
const BODY: Record<BonusType, [number, number, number]> = {
  1: [0xff6fc4, 0x9a1466, 0x3a0626],
  2: [0x5ab8ff, 0x1a4aa8, 0x081a48],
  3: [0x7ae05a, 0x1f7a2a, 0x082a10],
};

const lin = (stops: [number, number][], x1 = 0, y1 = 1): PIXI.FillGradient =>
  new PIXI.FillGradient({
    type: "linear",
    start: { x: 0, y: 0 },
    end: { x: x1, y: y1 },
    textureSpace: "local",
    colorStops: stops.map(([offset, color]) => ({ offset, color })),
  });

/** Gold rim, tinted body, marquee bulbs: the frame every card shares. */
function frame(body: [number, number, number]): PIXI.Container {
  const c = new PIXI.Container();
  const w = CARD_W, hh = CARD_H;
  const g = new PIXI.Graphics()
    .roundRect(-w / 2, -hh / 2, w, hh, 46)
    .fill(lin([[0, 0xfff1a0], [0.45, 0xe0a23a], [1, 0x8a5310]], 1, 1))
    .roundRect(-w / 2 + 16, -hh / 2 + 16, w - 32, hh - 32, 32)
    .fill(lin([[0, body[0]], [0.45, body[1]], [1, body[2]]]));
  // a soft spotlight behind the host
  const spot = new PIXI.Graphics().ellipse(0, -10, 175, 230).fill({ color: 0xffffff, alpha: 0.22 });
  const blur = new PIXI.BlurFilter({ strength: 40, quality: 4 });
  blur.padding = 120;
  spot.filters = [blur];
  const bulbs = new PIXI.Graphics();
  const x0 = -w / 2 + 31, y0 = -hh / 2 + 31, x1 = w / 2 - 31, y1 = hh / 2 - 31;
  const nx = Math.round((x1 - x0) / 46), ny = Math.round((y1 - y0) / 46);
  for (let i = 0; i <= nx; i++) bulbs.circle(x0 + ((x1 - x0) * i) / nx, y0, 6.5).circle(x0 + ((x1 - x0) * i) / nx, y1, 6.5);
  for (let i = 1; i < ny; i++) bulbs.circle(x0, y0 + ((y1 - y0) * i) / ny, 6.5).circle(x1, y0 + ((y1 - y0) * i) / ny, 6.5);
  bulbs.fill(0xfff3c4);
  const glow = bulbs.clone();
  const gb = new PIXI.BlurFilter({ strength: 6 });
  gb.padding = 20;
  glow.filters = [gb];
  glow.tint = 0xffc23a;
  c.addChild(g, spot, glow, bulbs);
  return c;
}

/** A special coin with a glow of its bonus colour. */
function coin(type: BonusType, size: number): PIXI.Container {
  const c = new PIXI.Container();
  const halo = new PIXI.Graphics().circle(0, 0, size * 0.62).fill({ color: BONUS[type].tint, alpha: 0.85 });
  const hb = new PIXI.BlurFilter({ strength: 18, quality: 3 });
  hb.padding = 60;
  halo.filters = [hb];
  const s = new PIXI.Sprite(introCoin(type));
  s.anchor.set(0.5);
  s.scale.set(size / s.texture.width);
  c.addChild(halo, s);
  return c;
}

export interface BonusCardView extends PIXI.Container {
  /** The pig rig; pause it while the card is hidden. */
  rig: Spine;
}

export function buildBonusCard(type: BonusType, live = true): BonusCardView {
  const card = new PIXI.Container() as BonusCardView;
  card.addChild(frame(BODY[type]));

  const rig = createSpine(RIG[type]);
  rig.state.setAnimation(0, "idle3", true);
  if (!live) {
    rig.update(0);
    rig.autoUpdate = false;
  }
  // origin = bottom centre of the pig's counter; the tallest look is ~812 x 655 rig units
  rig.scale.set(0.6);
  rig.position.set(0, 240);
  // keep the feathers and hair inside the frame
  const mask = new PIXI.Graphics().roundRect(-CARD_W / 2 + 16, -CARD_H / 2 + 16, CARD_W - 32, CARD_H - 32, 32).fill(0xffffff);
  rig.mask = mask;
  card.addChild(mask, rig);
  card.rig = rig;

  const sc = coin(type, 160);
  sc.position.set(0, 262);
  card.addChild(sc);

  const glow = new PIXI.Sprite(tex("stage", `bonus/${TITLE[type]}/title_glow`));
  glow.anchor.set(0.5);
  glow.scale.set(0.42);
  glow.alpha = 0.8;
  const title = new PIXI.Sprite(tex("stage", `bonus/${TITLE[type]}/title`));
  title.anchor.set(0.5);
  title.scale.set(Math.min(0.78, 360 / title.texture.width));
  glow.position.set(0, -CARD_H / 2 + 78);
  title.position.copyFrom(glow.position);
  card.addChild(glow, title);
  return card;
}

/** The Bonus Buy card: the live card, its pig paused while the popup is closed. */
export function buyCard(type: BonusType): BuyCardFace {
  const card: BuyCardFace & BonusCardView = buildBonusCard(type);
  card.setRunning = (on) => (card.rig.autoUpdate = on);
  return card;
}
