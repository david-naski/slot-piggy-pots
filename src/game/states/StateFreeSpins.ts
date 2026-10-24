/**
 * StateFreeSpins — a beat between free spins, then the next spin starts by
 * itself. The server decides when the bonus ends (StateSpin branches on it).
 */
import gsap from "gsap";
import type { State } from "../StateMachine";
import { S } from "../StateMachine";
import type GameContext from "../GameContext";

const NEXT_SPIN_DELAY_S = 0.3;

export default class StateFreeSpins implements State {
  private timer: gsap.core.Tween | null = null;

  constructor(private ctx: GameContext) {}

  enter(): void {
    this.ctx.ui.setMode("locked");
    this.ctx.ui.setFreeSpins(true);
    this.timer = gsap.delayedCall(NEXT_SPIN_DELAY_S, () => {
      this.timer = null;
      this.ctx.fsm.go(S.Spin);
    });
  }

  exit(): void {
    this.timer?.kill();
    this.timer = null;
  }
}
