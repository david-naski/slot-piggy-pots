/**
 * StateBonusIntro — "You won N free spins": bonus scenery, the curtain popup,
 * wait for the tap (auto-continues under autoplay), then the triggering
 * scatters fly into the ladder and the free spins begin.
 */
import gsap from "gsap";
import type { State } from "../StateMachine";
import { S } from "../StateMachine";
import type GameContext from "../GameContext";
import { MUSIC } from "../../audio/sounds";
import { FREE_SPINS_PER_STAGE } from "../../features/stages";

const AUTOPLAY_CONTINUE_S = 3;

export default class StateBonusIntro implements State {
  private exited = false;
  private tapResolve: (() => void) | null = null;
  private timer: gsap.core.Tween | null = null;
  private onTap = (): void => {
    this.tapResolve?.();
  };

  constructor(private ctx: GameContext) {}

  async enter(): Promise<void> {
    const ctx = this.ctx;
    this.exited = false;
    const data = ctx.response;
    if (!data) {
      // Defensive — never strand the flow on a malformed transition.
      ctx.fsm.go(S.Idle);
      return;
    }
    const spins = data.freespins ?? FREE_SPINS_PER_STAGE;

    ctx.ui.setMode("locked");
    ctx.ui.setFreeSpins(true);
    ctx.scene.switchBackground(true);

    await ctx.panel.showBonusIntro(spins);
    if (this.exited) return;

    await this.waitForTap(ctx.autoplay.active ? AUTOPLAY_CONTINUE_S : null);
    if (this.exited) return;

    await ctx.panel.hideBonusIntro();
    if (this.exited) return;

    ctx.audio.setMusic(MUSIC.bonus);
    ctx.panel.multiplierPanel.beginBonus();
    ctx.panel.bonusCounter.set(spins);
    ctx.panel.bonusCounter.visible = true;
    ctx.freespinsLeft = spins;

    await ctx.panel.collectScatters(data.scatters, data.scattersCollected ?? data.scatters?.coordinates.length ?? 0);
    if (this.exited) return;

    ctx.fsm.go(S.FreeSpins);
  }

  /** Resolve on a screen tap, or after `autoSeconds` when given. */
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
    this.ctx.ui.off("screenTap", this.onTap);
    this.ctx.panel.bonusIntro.hideNow();
  }
}
