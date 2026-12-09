/**
 * StateBonusIntro — a bonus was triggered (or bought): the "BONUS GAME" popup
 * says which one and what it does, waits for the tap (auto-continues under
 * autoplay / turbo), then the reels give way to the empty hold & spin board.
 * → BonusSpin.
 */
import type { State } from "../StateMachine";
import { S } from "../StateMachine";
import type GameContext from "../GameContext";
import { BONUS, BONUS_RESPINS, isBonusType } from "../../features/game";
import { MUSIC } from "../../resources/sounds";
import TapWait from "./TapWait";

const AUTO_CONTINUE_S = 3;

export default class StateBonusIntro implements State {
  private exited = false;
  private readonly tap: TapWait;

  constructor(private ctx: GameContext) {
    this.tap = new TapWait(ctx.ui);
  }

  async enter(): Promise<void> {
    const ctx = this.ctx;
    this.exited = false;
    const data = ctx.response;
    const type = data?.bonusType;
    if (!data || !isBonusType(type)) {
      ctx.fsm.go(S.Idle); // defensive — never strand the flow on a malformed transition
      return;
    }

    // "spinning" keeps the spin button live as a continue button; side controls are hidden.
    ctx.ui.setBonusMode(true);
    ctx.ui.setMode("spinning");
    ctx.panel.stopWinLoop();
    ctx.audio.setMusic(MUSIC.bonusIdle);

    const meta = BONUS[type];
    await ctx.bonusIntro.show(type, `${meta.blurb}\n${BONUS_RESPINS} respins — every new coin resets them.`);
    if (this.exited) return;

    await this.tap.wait(ctx.autoplay.active || ctx.turbo ? AUTO_CONTINUE_S : null);
    if (this.exited) return;

    ctx.enterBonus(type, data.holdspins ?? BONUS_RESPINS);
    await ctx.bonusIntro.hide();
    if (this.exited) return;

    ctx.fsm.go(S.BonusSpin);
  }

  exit(): void {
    this.exited = true;
    this.tap.cancel();
    this.ctx.bonusIntro.hideNow();
  }
}
