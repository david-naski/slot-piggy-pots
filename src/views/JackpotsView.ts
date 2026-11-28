/**
 * JackpotsView — the four jackpot plaques (GRAND / MAJOR / MINOR / MINI),
 * stacked beside the panel in landscape and in a row at the top in portrait.
 *
 * Each plaque shows what its coin is worth at the current bet; the texts
 * arrive formatted. `celebrate()` plays a plaque's burst when its coin lands.
 * The amount rides the rig's own `value` bone.
 */
import * as PIXI from "pixi.js";
import type { Spine } from "@esotericsoftware/spine-pixi-v8";
import { createSpine, FONTS, type SpineKey } from "../assets/assets";
import { JACKPOTS, type Jackpot } from "../features/game";
import type { Layout } from "../util/Layout";

type Key = Jackpot["key"];

/** The rigs are authored at ~6.7x their texture resolution; sizes below are in rig units. */
const RIG: Record<Key, { rig: SpineKey; height: number }> = {
  grand: { rig: "jpGrand", height: 1500 },
  major: { rig: "jpMajor", height: 1150 },
  minor: { rig: "jpMinor", height: 1100 },
  mini: { rig: "jpMini", height: 1100 },
};
const VALUE_FONT_PX = 44;
const VALUE_SCALE = 5.6;
const VALUE_MAX_WIDTH = 1500;

class Plaque extends PIXI.Container {
  private readonly spine: Spine;
  private readonly amount: PIXI.Text;

  constructor(key: Key) {
    super();
    this.spine = createSpine(RIG[key].rig);
    this.spine.state.setAnimation(0, "idle", true);
    this.amount = new PIXI.Text({
      text: "",
      style: { fontFamily: FONTS.text, fontSize: VALUE_FONT_PX, fill: 0xfff3c4, stroke: { color: 0x3a1c05, width: 6, join: "round" } },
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

export default class JackpotsView extends PIXI.Container {
  private readonly plaques = new Map<Key, Plaque>();

  constructor() {
    super();
    for (const j of JACKPOTS) {
      const plaque = new Plaque(j.key);
      this.plaques.set(j.key, plaque);
      this.addChild(plaque);
    }
  }

  /** `texts`: jackpot key → the amount it is worth at the current bet. */
  setValues(texts: Record<string, string>): void {
    for (const [key, plaque] of this.plaques) plaque.setValue(texts[key] ?? "");
  }

  celebrate(key: Key): void {
    this.plaques.get(key)?.celebrate();
  }

  /** Every plaque back to its resting loop. */
  rest(): void {
    for (const plaque of this.plaques.values()) plaque.rest();
  }

  layout(l: Layout): void {
    if (l.portrait) {
      // A row across the top, largest first.
      const scale = Math.min(0.106, (l.halfWidth * 2) / 4 / 2500);
      const step = (l.halfWidth * 2) / 4;
      JACKPOTS.forEach((j, i) => {
        const plaque = this.plaques.get(j.key)!;
        plaque.scale.set(scale);
        plaque.position.set((i - 1.5) * step, -870);
      });
    } else {
      // A column in the gap left of the panel, grand on top.
      const scale = 0.131;
      const x = -(l.halfWidth - 185);
      let y = -470;
      for (const j of JACKPOTS) {
        const plaque = this.plaques.get(j.key)!;
        const h = RIG[j.key].height * scale;
        plaque.scale.set(scale);
        plaque.position.set(x, y + h / 2);
        y += h + 22;
      }
    }
  }
}
