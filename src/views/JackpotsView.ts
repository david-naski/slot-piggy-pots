/**
 * JackpotsView — the four jackpots (GRAND / MAJOR / MINOR / MINI): the artist's
 * scoreboard beside the panel in landscape, a row of plaque rigs at the top in portrait.
 *
 * Each shows what its coin is worth at the current bet; the texts arrive
 * formatted. `celebrate()` plays a jackpot's burst when its coin lands.
 */
import * as PIXI from "pixi.js";
import gsap from "gsap";
import type { Spine } from "@esotericsoftware/spine-pixi-v8";
import { createSpine, FONTS, type SpineKey } from "../resources/assets";
import { STAGE } from "../resources/stageArt";
import { JACKPOTS, type Jackpot } from "../features/game";
import type { Layout } from "../util/Layout";
import { fitText, pulse, stageSprite, stageText, STAGE_UNIT } from "./stageSprite";

type Key = Jackpot["key"];

/** The marquee rigs: 900 x ~440 rig units of plaque (their glow reaches further); sizes below are in rig units. */
const RIG: Record<Key, { rig: SpineKey; height: number }> = {
  grand: { rig: "jpGrand", height: 440 },
  major: { rig: "jpMajor", height: 440 },
  minor: { rig: "jpMinor", height: 440 },
  mini: { rig: "jpMini", height: 440 },
};
const PLAQUE_W = 900;
const VALUE_FONT_PX = 44;
const VALUE_SCALE = 2.6;
const VALUE_MAX_WIDTH = 620;

class Plaque extends PIXI.Container {
  private readonly spine: Spine;
  private readonly amount: PIXI.Text;

  constructor(key: Key) {
    super();
    this.spine = createSpine(RIG[key].rig);
    this.spine.state.setAnimation(0, "idle", true);
    this.amount = new PIXI.Text({
      text: "",
      style: { fontFamily: FONTS.text, fontSize: VALUE_FONT_PX, fill: 0xfff3c4, stroke: { color: 0x2a0a2a, width: 6, join: "round" } },
    });
    this.amount.anchor.set(0.5);
    this.amount.scale.set(VALUE_SCALE);
    const holder = new PIXI.Container();
    holder.addChild(this.amount);
    const slot = this.spine.skeleton.slots.find((s) => s.bone.data.name === "value");
    if (slot) this.spine.addSlotObject(slot, holder);
    else this.spine.addChild(holder);
    this.addChild(this.spine);
  }

  setValue(text: string): void {
    this.amount.text = text;
    const natural = this.amount.width / this.amount.scale.x;
    this.amount.scale.set(Math.min(VALUE_SCALE, VALUE_MAX_WIDTH / Math.max(1, natural)));
  }

  celebrate(): void {
    this.spine.state.setAnimation(0, "match", false);
    this.spine.state.addAnimation(0, "idle_active", true, 0);
  }

  /** Back to the resting loop (a new round started). */
  rest(): void {
    if (this.spine.state.getCurrent(0)?.animation?.name !== "idle") this.spine.state.setAnimation(0, "idle", true);
  }
}

/** An amount may take this share of its row glow's width. */
const AMOUNT_FIT = 0.5;
/** A row's glow stays lit this long after its coin landed, then fades out. */
const GLOW_HOLD_S = 1.6;
/** Stage units kept free between the scoreboard and the screen edge on a narrow window. */
const EDGE_MARGIN = 10;
/** Portrait: the plaque row's least distance from the screen top, and its gap above the pigs. */
const PORTRAIT_TOP_MARGIN = 30;
const PORTRAIT_POTS_GAP = 14;

interface Row {
  glow: PIXI.Sprite;
  amount: PIXI.Text;
}

/** The artist's scoreboard (landscape): export px from the reel-window centre, pivot on the middle of its right edge. */
class Scoreboard extends PIXI.Container {
  private readonly rows = new Map<Key, Row>();
  /** Export px. */
  readonly bodyW: number;

  constructor() {
    super();
    const art = STAGE.jackpots;
    for (const l of art.layers) this.addChild(stageSprite(l));
    const body = this.getChildByLabel("scoreboard_body") as PIXI.Sprite;
    this.bodyW = body.width;
    this.pivot.set(body.x + body.width / 2, body.y);
    const lights = this.getChildByLabel("lights");
    if (lights) pulse(lights, { alpha: 0.45 }, 0.55);
    const labels: PIXI.Container[] = [];
    for (const j of JACKPOTS) {
      const row = art.rows[j.key];
      // Dark at rest: a row lights up only when its coin lands.
      const glow = stageSprite(row.glow);
      glow.alpha = 0;
      const amount = stageText(row.amount);
      this.rows.set(j.key, { glow, amount });
      this.addChild(glow);
      labels.push(amount, stageSprite(row.label));
    }
    this.addChild(...labels);
  }

  setValue(key: Key, text: string): void {
    const row = this.rows.get(key);
    if (!row) return;
    gsap.killTweensOf(row.amount.scale);
    row.amount.text = text;
    fitText(row.amount, row.glow.width * AMOUNT_FIT);
  }

  /** Its coin landed: the row's glow flashes on, holds and fades out; the amount pops. */
  celebrate(key: Key): void {
    const row = this.rows.get(key);
    if (!row) return;
    const { glow, amount } = row;
    this.dim(glow);
    gsap.timeline()
      .fromTo(glow, { alpha: 1 }, { alpha: 0.3, duration: 0.11, yoyo: true, repeat: 7, ease: "none" })
      .fromTo(glow.scale, { x: 1.5, y: 1.5 }, { x: 1, y: 1, duration: 0.5, ease: "power2.out" }, 0)
      .to(glow, { alpha: 0, duration: 0.6, ease: "power1.in" }, `+=${GLOW_HOLD_S}`);
    const k = amount.scale.x;
    gsap.killTweensOf(amount.scale);
    gsap.fromTo(amount.scale, { x: k * 1.45, y: k * 1.45 }, { x: k, y: k, duration: 0.45, ease: "back.out(2.5)" });
  }

  private dim(glow: PIXI.Sprite): void {
    gsap.killTweensOf(glow);
    gsap.killTweensOf(glow.scale);
    glow.alpha = 0;
    glow.scale.set(1);
  }

  rest(): void {
    for (const row of this.rows.values()) this.dim(row.glow);
  }
}

export default class JackpotsView extends PIXI.Container {
  private readonly plaques = new Map<Key, Plaque>();
  private readonly board = new Scoreboard();

  constructor() {
    super();
    this.addChild(this.board);
    for (const j of JACKPOTS) {
      const plaque = new Plaque(j.key);
      this.plaques.set(j.key, plaque);
      this.addChild(plaque);
    }
  }

  /** `texts`: jackpot key → the amount it is worth at the current bet. */
  setValues(texts: Record<string, string>): void {
    for (const [key, plaque] of this.plaques) {
      plaque.setValue(texts[key] ?? "");
      this.board.setValue(key, texts[key] ?? "");
    }
  }

  celebrate(key: Key): void {
    this.plaques.get(key)?.celebrate();
    this.board.celebrate(key);
  }

  /** Everything back to its resting look. */
  rest(): void {
    for (const plaque of this.plaques.values()) plaque.rest();
    this.board.rest();
  }

  /**
   * `panel`: the reel panel as laid out (the landscape scoreboard stands at its PSD place beside it).
   * `potsTop`: the pigs' top; in portrait the plaque row sits just above them when the screen has room.
   */
  layout(l: Layout, panel: PIXI.Container, potsTop: number): void {
    this.board.visible = !l.portrait;
    for (const plaque of this.plaques.values()) plaque.visible = l.portrait;
    if (l.portrait) {
      // A row across the top, grand first.
      const step = (l.halfWidth * 2 - 16) / 4;
      const scale = Math.min(0.3, (step - 8) / PLAQUE_W);
      JACKPOTS.forEach((j, i) => {
        const plaque = this.plaques.get(j.key)!;
        plaque.scale.set(scale);
        const h = RIG[j.key].height * scale;
        plaque.position.set((i - 1.5) * step, Math.max(-l.halfHeight + PORTRAIT_TOP_MARGIN + h / 2, potsTop - PORTRAIT_POTS_GAP - h / 2));
      });
    } else {
      const k = panel.scale.x * STAGE_UNIT;
      const b = this.board;
      b.position.set(panel.x + b.pivot.x * k, panel.y + b.pivot.y * k);
      // A narrow window: shrink towards the reel frame so the board stays on screen.
      b.scale.set(k * Math.min(1, (l.halfWidth - EDGE_MARGIN + b.x) / (b.bodyW * k)));
    }
  }
}
