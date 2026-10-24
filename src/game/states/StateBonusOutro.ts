/**
 * StateBonusOutro — the bonus is over: fade the bonus music into the
 * total-win fanfare, show the total, wait for the tap (auto under autoplay),
 * restore the base-game scenery and return to Idle.
 */
import gsap from "gsap";
import type { State } from "../StateMachine";
import { S } from "../StateMachine";
import type GameContext from "../GameContext";
import { MUSIC, SFX } from "../../audio/sounds";

const AUTOPLAY_CONTINUE_S = 3;
const MUSIC_FADE_S = 1.5;

export default class StateBonusOutro implements State {
  private exited = false;
  private tapResolve: (() => void) | null = null;
  private timer: gsap.core.Tween | null = null;
  private fanfare: gsap.core.Tween | null = null;
  private onTap = (): void => {
    this.tapResolve?.();
  };

  constructor(private ctx: GameContext) {}

  async enter(): Promise<void> {
    const ctx = this.ctx;
    this.exited = false;
    const total = ctx.response?.totalWin ?? 0;

    ctx.ui.setMode("locked");
    ctx.setWin(total);
    ctx.updateUI();
    ctx.audio.setMusic(null, MUSIC_FADE_S);
    this.fanfare = gsap.delayedCall(MUSIC_FADE_S, () => {
      this.fanfare = null;
      ctx.audio.play(SFX.totalWin);
    });

    await ctx.panel.showBonusWin(total);
    if (this.exited) return;

    await this.waitForTap(ctx.autoplay.active ? AUTOPLAY_CONTINUE_S : null);
    if (this.exited) return;

    await ctx.panel.hideBonusWin();
    if (this.exited) return;

    ctx.scene.switchBackground(false);
    ctx.audio.setMusic(MUSIC.main);
    ctx.ui.setFreeSpins(false);
    ctx.fsm.go(S.Idle);
  }

  private waitForTap(autoSeconds: number | null): Promise<void> {
    return new Promise((resolve) => {
      this.tapResolve = () => {
        this.tapResolve = null;
        this.timer?.kill();
        this.timer = null;
        resolve();
      };
      this.ctx.ui.on("screenTap", this.onTap);
      if (autoSeconds !== null) this.timer = gsap.delayedCall(autoSeconds, () => this.tapResolve?.());
    });
  }

  exit(): void {
    this.exited = true;
    this.tapResolve = null;
    this.timer?.kill();
    this.timer = null;
    this.fanfare?.kill();
    this.fanfare = null;
    this.ctx.ui.off("screenTap", this.onTap);
    this.ctx.panel.bonusWin.hideNow();
  }
}
