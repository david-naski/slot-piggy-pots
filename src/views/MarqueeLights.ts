/** MarqueeLights — the bulbs of a marquee sign, lit one by one from a "lights on" image laid over the unlit frame. */
import * as PIXI from "pixi.js";
import gsap from "gsap";

const CHASE_S = 3.2;
const BLINK_S = 2;
const PULSE_S = 1.6;
const LOOP_S = CHASE_S + BLINK_S + PULSE_S;
/** Lit groups running round the frame during the chase. */
const CHASE_LOBES = 5;

export default class MarqueeLights extends PIXI.Container {
  private readonly bulbs: PIXI.Sprite[] = [];
  private tween: gsap.core.Tween | null = null;

  /** `lights`: the lit image, same size as the frame; `centres`: bulb centres in its pixels, in chase order. */
  constructor(lights: PIXI.Texture, centres: readonly (readonly [number, number])[], radius: number) {
    super();
    // The sheet trims the image's transparent margins: cut each bulb inside the packed part only.
    const trim = lights.trim ?? new PIXI.Rectangle(0, 0, lights.width, lights.height);
    for (const [x, y] of centres) {
      const left = Math.max(x - radius, trim.x);
      const top = Math.max(y - radius, trim.y);
      const right = Math.min(x + radius, trim.x + trim.width);
      const bottom = Math.min(y + radius, trim.y + trim.height);
      const frame = new PIXI.Rectangle(lights.frame.x + left - trim.x, lights.frame.y + top - trim.y, right - left, bottom - top);
      const bulb = new PIXI.Sprite(new PIXI.Texture({ source: lights.source, frame }));
      bulb.position.set(left - lights.width / 2, top - lights.height / 2);
      bulb.alpha = 0;
      this.bulbs.push(bulb);
      this.addChild(bulb);
    }
  }

  /** Chase round the frame, then alternate blink, then all pulse; loops until `stop()`. */
  play(): void {
    this.stop();
    const clock = { t: 0 };
    const n = this.bulbs.length;
    this.tween = gsap.to(clock, {
      t: LOOP_S,
      duration: LOOP_S,
      ease: "none",
      repeat: -1,
      onUpdate: () => {
        const t = clock.t;
        this.bulbs.forEach((bulb, i) => {
          let level: number;
          if (t < CHASE_S) {
            level = Math.max(0, Math.cos(2 * Math.PI * ((i / n) * CHASE_LOBES - t * 1.5))) ** 2;
          } else if (t < CHASE_S + BLINK_S) {
            const on = Math.floor((t - CHASE_S) * 5) % 2 === i % 2;
            level = on ? 1 : 0;
          } else {
            level = 0.15 + 0.85 * Math.abs(Math.sin(((t - CHASE_S - BLINK_S) / PULSE_S) * Math.PI * 2));
          }
          bulb.alpha = level;
        });
      },
    });
  }

  stop(): void {
    this.tween?.kill();
    this.tween = null;
    for (const bulb of this.bulbs) bulb.alpha = 0;
  }
}
