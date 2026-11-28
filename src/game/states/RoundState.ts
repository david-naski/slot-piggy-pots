/**
 * RoundState — the base of every state that PRESENTS part of a base round
 * (Spinning, Stopping, CollectCoins, Win, CollectScatters).
 *
 * It carries the three things those states share, so each concrete state is
 * only its own `run()`:
 *   - the `exited` flag (every `await` in `run()` is followed by
 *     `if (this.exited) return;`),
 *   - the quick-stop listeners, wired in `enter()` and removed in `exit()`:
 *     the stop button also ends an autoplay session, a screen tap only
 *     fast-forwards,
 *   - a safety net: a `run()` that throws settles the round instead of
 *     stranding the flow.
 */
import type { State } from "../StateMachine";
import { S } from "../StateMachine";
import type GameContext from "../GameContext";

export default abstract class RoundState implements State {
  protected exited = false;

  private readonly onStopButton = (): void => {
    if (this.ctx.autoplay.active) this.ctx.cancelAutoplay();
    this.ctx.quickStop();
  };

  private readonly onScreenTap = (): void => {
    this.ctx.quickStop();
  };

  constructor(protected readonly ctx: GameContext) {}

  enter(): void {
    this.exited = false;
    this.ctx.ui.on("stop", this.onStopButton);
    this.ctx.ui.on("screenTap", this.onScreenTap);
    this.run().catch((err) => {
      console.error("round presentation failed:", err);
      if (!this.exited) this.ctx.fsm.go(S.RoundEnd);
    });
  }

  /** The state's work. Guard every resumption with `this.exited`. */
  protected abstract run(): Promise<void>;

  /** Extra teardown for a subclass (timers). */
  protected cleanup(): void {}

  exit(): void {
    this.exited = true;
    this.ctx.ui.off("stop", this.onStopButton);
    this.ctx.ui.off("screenTap", this.onScreenTap);
    this.cleanup();
  }
}
