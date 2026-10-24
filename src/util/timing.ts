/**
 * Timing helpers — every delay rides the gsap ticker (never setTimeout) so it
 * pauses/scales with the tweens. States guard every resumption with their
 * `exited` flag, so a wait that outlives its state is harmless.
 */
import gsap from "gsap";

/** Resolve after `seconds` on the gsap ticker. */
export function wait(seconds: number): Promise<void> {
  return new Promise((resolve) => {
    gsap.delayedCall(Math.max(0, seconds), resolve);
  });
}

/**
 * A bag of tweens/delayed calls owned by one object; `killAll()` in the
 * owner's exit/teardown cancels everything still in flight.
 */
export class TweenBag {
  private items = new Set<gsap.core.Tween | gsap.core.Timeline>();

  add<T extends gsap.core.Tween | gsap.core.Timeline>(t: T): T {
    this.items.add(t);
    const prev = t.eventCallback("onComplete") as (() => void) | null;
    t.eventCallback("onComplete", () => {
      this.items.delete(t);
      prev?.();
    });
    return t;
  }

  /** A killable delay; resolves on the ticker unless killed first (then never — callers guard with `exited`). */
  delay(seconds: number): Promise<void> {
    return new Promise((resolve) => {
      this.add(gsap.delayedCall(Math.max(0, seconds), resolve));
    });
  }

  killAll(): void {
    for (const t of this.items) t.kill();
    this.items.clear();
  }
}
