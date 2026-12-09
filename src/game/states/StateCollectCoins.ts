/**
 * StateCollectCoins — the coin collect. Each chest (C) pays the sum of EVERY
 * coin in view (its own reel included), so the coins visibly fly into it: the
 * flight is the explanation of the rule. Each coin's comet leaves when the previous one
 * hits (the rest all at once after a quick stop) and the win readout climbs coin by coin up to each chest's server-paid `win`. Skipped when no chest paid. → Win.
 */
import { S } from "../StateMachine";
import RoundState from "./RoundState";
import { SFX, playSingle } from "../../resources/sounds";

const COMET_TINT = 0xffc83a;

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

      ctx.audio.play(SFX.coinCollect);
      // The coins fly in one after another and the win readout climbs with each arrival.
      // A quick stop launches every coin still waiting at once, at quick speed.
      const to = panel.cellGlobal(chest);
      const total = coins.reduce((sum, c) => sum + c.value, 0) || 1;
      const bank = panel.symbolAt(chest);
      let banked = 0;
      const flights: Promise<void>[] = [];
      for (const coin of coins) {
        // The coin's value leaves with it (it is back on the coin once the win presentation is over: StateWin).
        panel.symbolAt(coin)?.setValue("");
        const flight = ctx.fx.comet(panel.cellGlobal(coin), to, COMET_TINT, panel.isQuick).then(() => {
          if (this.exited) return;
          banked += coin.value;
          ctx.setWin(paid + (chest.win * banked) / total);
          if (panel.isQuick) return;
          bank?.land();
          playSingle(SFX.countUpTick);
        });
        flights.push(flight);
        // The long wait only stands in for "until a quick stop": the comet's hit comes first.
        if (!panel.isQuick) await Promise.race([flight, panel.waitQuick(5)]);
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
