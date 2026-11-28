/**
 * FxLayer — screen-space effects that travel BETWEEN views (a coin's trail to
 * the chest, a scatter's trail to its pot). Sits above the panel and the pots;
 * callers pass global positions, so it never needs to know who owns them.
 */
import * as PIXI from "pixi.js";
import gsap from "gsap";
import type { Spine } from "@esotericsoftware/spine-pixi-v8";
import { createSpine } from "../assets/assets";
import { Pool } from "../util/Pool";

export type TrailColor = "red" | "blue" | "green" | "gold" | "white";

/** The rig's own flight time: the `explode` event fires here, at the target. */
const TRAIL_HIT_S = 0.87;
const TRAIL_TOTAL_S = 1.4;
/** The rig at full size dwarfs a 118px cell; the flight distance is compensated on the `target` bone. */
const TRAIL_SCALE = 1 / 3;

export default class FxLayer extends PIXI.Container {
  private readonly trails = new Pool<Spine>(
    () => createSpine("trail"),
    (s) => {
      s.state.clearTracks();
      s.skeleton.setToSetupPose();
    },
    6,
  );

  /**
   * Fly a trail from one global point to another. Resolves when it HITS the
   * target (the rig keeps bursting for a moment after and then recycles itself).
   */
  trail(from: PIXI.PointData, to: PIXI.PointData, color: TrailColor, quick = false, scale = TRAIL_SCALE): Promise<void> {
    const spine = this.trails.acquire();
    const a = this.toLocal(from);
    const b = this.toLocal(to);
    spine.position.copyFrom(a);
    spine.scale.set(scale);
    spine.skeleton.setSkinByName(color);
    spine.skeleton.setSlotsToSetupPose();
    // The rig stretches from its origin to the `target` bone (IK). Bone-local y is
    // up; spine-pixi flips it at the root, hence the minus.
    const target = spine.skeleton.findBone("target");
    if (target) {
      target.x = (b.x - a.x) / scale;
      target.y = -(b.y - a.y) / scale;
    }
    const speed = quick ? 2.5 : 1;
    spine.state.timeScale = speed;
    spine.state.setAnimation(0, "collect", false);
    this.addChild(spine);
    gsap.delayedCall(TRAIL_TOTAL_S / speed, () => {
      this.removeChild(spine);
      this.trails.release(spine);
    });
    return new Promise((resolve) => {
      gsap.delayedCall(TRAIL_HIT_S / speed, resolve);
    });
  }
}
