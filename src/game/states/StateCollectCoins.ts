/**
 * StateCollectCoins — the coin collect. Each chest (C) pays the sum of EVERY
 * coin in view (its own reel included), so the coins visibly fly into it: the
 * flight is the explanation of the rule. Coins leave one by one (all at once after a
 * quick stop) and the win readout climbs coin by coin up to each chest's server-paid `win`. Skipped when no chest paid. → Win.
 */
import { S } from "../StateMachine";
import RoundState from "./RoundState";
import { SFX } from "../../audio/sounds";

/** Gap between two coins leaving for the chest (a quick stop sends the rest at once). */
const COIN_INTERVAL_S = 0.18;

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
      // The coins fly in ONE BY ONE (COIN_INTERVAL_S apart) and the win readout climbs with each
      // arrival. A quick stop launches every coin still waiting at once, at quick speed.
      const to = panel.cellGlobal(chest);
      const total = coins.reduce((sum, c) => sum + c.value, 0) || 1;
      const bank = panel.symbolAt(chest);
      let banked = 0;
      const flights: Promise<void>[] = [];
      for (const coin of coins) {
        // The coin's value leaves with it (it is back on the coin once the win presentation is over: StateWin).
        panel.symbolAt(coin)?.setValue("");
        flights.push(
          ctx.fx.trail(panel.cellGlobal(coin), to, "gold", panel.isQuick).then(() => {
            if (this.exited) return;
            banked += coin.value;
            ctx.setWin(paid + (chest.win * banked) / total);
            if (!panel.isQuick) bank?.land();
          }),
        );
        if (!panel.isQuick) await panel.waitQuick(COIN_INTERVAL_S);
        if (this.exited) return;
      }
      await Promise.all(flights);
      if (this.exited) return;

      paid += chest.win;
      ctx.setWin(paid);
      // The golden piggy bank is full now.
      bank?.setSkin("full");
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
