/** Render the textures the rules page shows into data URLs (once, after assets load). */
import * as PIXI from "pixi.js";
import { tex, texture } from "../assets/assets";
import { RULE_IMAGE_KEYS } from "./GameRules";

export async function extractRulesImages(renderer: PIXI.Renderer): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  const grab = async (key: string, t: PIXI.Texture): Promise<void> => {
    const sprite = new PIXI.Sprite(t);
    try {
      out[key] = await renderer.extract.base64({ target: sprite, format: "png" });
    } catch (err) {
      console.warn(`rulesImages: could not extract ${key}`, err);
    } finally {
      sprite.destroy();
    }
  };
  for (const frame of RULE_IMAGE_KEYS.symbols) await grab(frame, tex("symbols", frame));
  for (const frame of RULE_IMAGE_KEYS.ui) await grab(frame, tex("ui", frame));
  for (const alias of RULE_IMAGE_KEYS.textures) await grab(alias, texture(alias));
  return out;
}
