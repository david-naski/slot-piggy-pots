/**
 * StateBonusOutro — the bonus is over: settle from the last respin's response
 * (it carries the bonus win and the new balance), play the total-win screen,
 * wait for the tap (auto-continues under autoplay / turbo), restore the base
 * game and return to Idle.
 */
import gsap from "gsap";
import type { State } from "../StateMachine";
import { S } from "../StateMachine";
import type GameContext from "../GameContext";
import { SFX } from "../../audio/sounds";
import TapWait from "./TapWait";

const AUTO_CONTINUE_S = 3;
const MUSIC_FADE_S = 1;

export default class StateBonusOutro implements State {
  private exited = false;
  private readonly tap: TapWait;
  private fanfare: gsap.core.Tween | null = null;
  /** A tap while the total is still counting jumps the count; the next tap continues. */
  private readonly onSkip = (): void => this.ctx.totalWin.skip();

  constructor(private ctx: GameContext) {
    this.tap = new TapWait(ctx.ui);
  }

  async enter(): Promise<void> {
    const ctx = this.ctx;
    this.exited = false;
    const data = ctx.response;
    // On HOLD_TO_MAIN `roundWin` is the bonus win and `totalWin` adds the trigger spin's win.
    const bonusWin = data?.roundWin ?? 0;

    ctx.ui.setMode("spinning");
    if (data) {
      ctx.reconcile(data);
      ctx.setWin(data.totalWin);
    }
    ctx.audio.setMusic(null, MUSIC_FADE_S);
    this.fanfare = gsap.delayedCall(MUSIC_FADE_S * 0.5, () => {
      this.fanfare = null;
      ctx.audio.play(SFX.totalWin);
    });

    ctx.ui.on("screenTap", this.onSkip);
    ctx.ui.on("stop", this.onSkip);
    await ctx.totalWin.show(bonusWin);
    ctx.ui.off("screenTap", this.onSkip);
    ctx.ui.off("stop", this.onSkip);
    if (this.exited) return;

    await this.tap.wait(ctx.autoplay.active || ctx.turbo ? AUTO_CONTINUE_S : null);
    if (this.exited) return;

    ctx.leaveBonus();
    await ctx.totalWin.hide();
    if (this.exited) return;

    ctx.fsm.go(S.Idle);
  }

  exit(): void {
    this.exited = true;
    this.tap.cancel();
    this.fanfare?.kill();
    this.fanfare = null;
    this.ctx.ui.off("screenTap", this.onSkip);
    this.ctx.ui.off("stop", this.onSkip);
    this.ctx.totalWin.hideNow();
  }
}
