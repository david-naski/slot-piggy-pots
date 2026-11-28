/**
 * StateStopping — the outcome is known: land the server's panel reel by reel
 * (quick stop lands them together). Coins carry their value as they land.
 * → CollectCoins.
 */
import { S } from "../StateMachine";
import RoundState from "./RoundState";

export default class StateStopping extends RoundState {
  protected async run(): Promise<void> {
    const ctx = this.ctx;
    const round = ctx.round;
    if (!round) {
      ctx.fsm.go(S.RoundEnd); // defensive — never strand the flow on a malformed transition
      return;
    }

    await ctx.panel.stopReels(round.panel, ctx.coinLabels(round));
    if (this.exited) return;

    ctx.lastPanel = round.panel;
    ctx.celebrateJackpots(round.qhValues.map((c) => c.value));
    ctx.fsm.go(S.CollectCoins);
  }
}
