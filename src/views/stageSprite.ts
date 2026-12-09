/** Builders for the stage art (`assets/stageArt.ts`): sprites and texts placed in the artist's export px. */
import * as PIXI from "pixi.js";
import gsap from "gsap";
import { FONTS, tex } from "../resources/assets";
import { STAGE, type StageLayer, type StageText } from "../resources/stageArt";
import { REELS } from "../features/game";
import { SYMBOL_W } from "../panel/SymbolView";

/** Panel-art px per export px. */
export const STAGE_UNIT = (SYMBOL_W * REELS) / STAGE.window.w;
/** Capital height of FONTS.text (Lilita One) per font size. */
const CAP_RATIO = 0.7;

export function stageSprite(l: StageLayer): PIXI.Sprite {
  const s = new PIXI.Sprite(tex("stage", l.frame));
  s.anchor.set(0.5);
  s.scale.set(l.scale);
  s.position.set(l.x, l.y);
  s.label = l.id;
  return s;
}

/** `layers` back to front in a container that maps export px to panel units. */
export function stageGroup(layers: StageLayer[] = []): PIXI.Container {
  const group = new PIXI.Container();
  group.scale.set(STAGE_UNIT);
  for (const l of layers) group.addChild(stageSprite(l));
  return group;
}

/** `panel_bg` ends exactly at the frame's inner edge: drawn this many export px larger on every side, under the frame. */
const BG_GROW = 3;

export function stageWindowBg(): PIXI.Sprite {
  const bg = stageSprite(STAGE.panel.bg);
  bg.width += 2 * BG_GROW;
  bg.height += 2 * BG_GROW;
  return bg;
}

export function stageText(t: StageText, text = ""): PIXI.Text {
  const label = new PIXI.Text({
    text,
    style: {
      fontFamily: FONTS.text,
      fontSize: t.capH / CAP_RATIO,
      fill: t.fill,
      align: "center",
      // Photoshop strokes outside the glyph; Pixi centres the stroke on its edge.
      stroke: { color: t.stroke, width: t.strokeW * 2, join: "round" },
    },
  });
  label.anchor.set(0.5);
  label.position.set(t.x, t.y);
  return label;
}

/** Shrink a text (never grow it) so it is at most `maxW` wide. */
export function fitText(label: PIXI.Text, maxW: number): void {
  label.scale.set(Math.min(1, maxW / Math.max(1, label.width / label.scale.x)));
}

/** An endless soft pulse of `props` (alpha, scale...) and back. */
export function pulse(target: object, props: gsap.TweenVars, seconds: number, delay = 0): gsap.core.Tween {
  return gsap.to(target, { ...props, duration: seconds, delay, yoyo: true, repeat: -1, ease: "sine.inOut" });
}
