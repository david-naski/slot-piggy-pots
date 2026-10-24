/**
 * ScatterProjectile — the fireball that flies a collected scatter into the
 * multiplier ladder, explodes, and returns itself to the pool.
 */
import * as PIXI from "pixi.js";
import gsap from "gsap";
import type { Spine } from "@esotericsoftware/spine-pixi-v8";
import { createSpine } from "../assets/assets";
import { Pool } from "../util/Pool";

export default class ScatterProjectile extends PIXI.Container {
  private spine: Spine;
  private onExploded: (() => void) | null = null;

  constructor() {
    super();
    this.spine = createSpine("projectile");
    this.spine.scale.set(0.1);
    this.spine.state.setAnimation(0, "idle", true);
    this.spine.state.addListener({
      complete: (entry) => {
        if (entry.animation?.name === "explosion") {
          this.visible = false;
          this.onExploded?.();
          this.onExploded = null;
        }
      },
    });
    this.addChild(this.spine);
  }

  reset(): void {
    gsap.killTweensOf(this);
    this.visible = true;
    this.rotation = 0;
    this.scale.set(1);
    this.onExploded = null;
    this.spine.state.setAnimation(0, "idle", true);
  }

  /**
   * Fly from the current position to (x, y) in parent space; resolves on
   * arrival (the explosion plays on after). `onExploded` fires once the burst
   * finishes — the pool owner uses it to recycle the view.
   */
  fly(x: number, y: number, onExploded?: () => void): Promise<void> {
    this.onExploded = onExploded ?? null;
    return new Promise((resolve) => {
      const angle = Math.atan2(y - this.y, x - this.x) - Math.PI / 2;
      this.rotation = angle;
      gsap.to(this, {
        x,
        y,
        duration: 0.2,
        ease: "power1.inOut",
        onComplete: () => {
          this.spine.state.setAnimation(0, "explosion", false);
          resolve();
        },
      });
    });
  }
}

export function createProjectilePool(prewarm = 6): Pool<ScatterProjectile> {
  return new Pool<ScatterProjectile>(
    () => new ScatterProjectile(),
    (p) => p.reset(),
    prewarm,
  );
}
