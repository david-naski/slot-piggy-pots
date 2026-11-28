/**
 * TapWait — "tap anywhere to continue", owned by one state.
 * `wait(auto)` resolves on a screen tap (or a stop/spin press), or by itself
 * after `auto` seconds; `cancel()` in the state's `exit()` drops the listeners
 * and the timer (the promise then never resolves — the state has exited).
 */
import gsap from "gsap";
import type UIView from "../../ui/UIView";

export default class TapWait {
  private resolve: (() => void) | null = null;
  private timer: gsap.core.Tween | null = null;
  private readonly onTap = (): void => {
    const done = this.resolve;
    this.cancel();
    done?.();
  };

  constructor(private readonly ui: UIView) {}

  wait(autoSeconds: number | null): Promise<void> {
    this.cancel();
    return new Promise((resolve) => {
      this.resolve = resolve;
      this.ui.on("screenTap", this.onTap);
      this.ui.on("stop", this.onTap);
      if (autoSeconds !== null) this.timer = gsap.delayedCall(autoSeconds, this.onTap);
    });
  }

  cancel(): void {
    this.resolve = null;
    this.timer?.kill();
    this.timer = null;
    this.ui.off("screenTap", this.onTap);
    this.ui.off("stop", this.onTap);
  }
}
