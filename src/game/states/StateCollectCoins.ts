/**
 * StateCollectCoins — the coin collect. Each chest (C) pays the sum of EVERY
 * coin in view (its own reel included), so the coins visibly fly into it: the
 * flight is the explanation of the rule. The win readout climbs by each chest's
 * server-paid `win`. Skipped when no chest paid. → Win.
 */
import { S } from "../StateMachine";
import RoundState from "./RoundState";
import { SFX } from "../../audio/sounds";

export default class StateCollectCoins extends RoundState {
  protected async run(): Promise<void> {
    const ctx = this.ctx;
    const panel = ctx.panel;
    const round = ctx.round;
    const collects = round?.collectWins.filter((c) => c.win > 0) ?? [];
    if (!round || !collects.length) {
      ctx.fsm.go(S.Win);
      return;
    }

    let paid = 0;
    for (const chest of collects) {
      const coins = round.qhValues;
      panel.spotlight([chest, ...coins]);
      await panel.waitQuick(0.3);
      if (this.exited) return;

      ctx.audio.play(SFX.collectBonus);
      const to = panel.cellGlobal(chest);
      await Promise.all(coins.map((c) => ctx.fx.trail(panel.cellGlobal(c), to, "gold", panel.isQuick)));
      if (this.exited) return;

      paid += chest.win;
      ctx.setWin(paid);
      await panel.symbolAt(chest)?.playMatch(panel.isQuick);
      if (this.exited) return;
      panel.clearSpotlight();
    }

    ctx.fsm.go(S.Win);
  }

  protected override cleanup(): void {
    this.ctx.panel.clearSpotlight();
  }
}
