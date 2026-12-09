/**
 * StateCollectScatters — every scatter in view (S1 raven, S2 wolf, S3 bull)
 * flies into its own pot. When the server triggered a bonus, that pot bursts
 * before the flow moves on. Skipped when no scatter landed. → RoundEnd.
 *
 * Whether a scatter converts into its bonus is the engine's roll; the pots
 * only show where the scatters went.
 */
import { S } from "../StateMachine";
import RoundState from "./RoundState";
import { GameState, type Coordinate } from "../../server/types";
import { BONUS_UPGRADE, SFX } from "../../resources/sounds";
import { BONUS, bonusOfScatter, isBonusType, type BonusType } from "../../features/game";

export default class StateCollectScatters extends RoundState {
  protected async run(): Promise<void> {
    const ctx = this.ctx;
    const panel = ctx.panel;
    const data = ctx.response;
    const round = ctx.round;
    if (!data || !round) {
      ctx.fsm.go(S.RoundEnd);
      return;
    }

    const scatters: (Coordinate & { type: BonusType })[] = [];
    round.panel.forEach((column, reel) =>
      column.forEach((symbol, row) => {
        const type = bonusOfScatter(symbol);
        if (type) scatters.push({ reel, row, type });
      }),
    );

    const triggers = data.state === GameState.MAIN_TO_HOLD && isBonusType(data.bonusType);
    const anticipation = triggers && scatters.length ? ctx.audio.play(SFX.anticipation) : null;
    for (const s of scatters) {
      panel.spotlight([s]);
      ctx.audio.play(SFX.bonusCollect);
      void panel.symbolAt(s)?.playMatch(panel.isQuick);
      await panel.waitQuick(0.45);
      if (this.exited) return;
      await ctx.fx.comet(panel.cellGlobal(s), ctx.pots.targetGlobal(s.type), BONUS[s.type].tint, panel.isQuick);
      if (this.exited) return;
      ctx.pots.collect(s.type);
      ctx.audio.play(BONUS_UPGRADE[s.type]);
      panel.clearSpotlight();
      await panel.waitQuick(0.35);
      if (this.exited) return;
    }

    anticipation?.stop();
    if (triggers && isBonusType(data.bonusType)) {
      ctx.audio.play(SFX.bonusTrigger);
      ctx.audio.play(BONUS_UPGRADE[data.bonusType]);
      await ctx.pots.celebrate(data.bonusType, panel.isQuick);
      if (this.exited) return;
    }

    ctx.fsm.go(S.RoundEnd);
  }

  protected override cleanup(): void {
    this.ctx.panel.clearSpotlight();
  }
}
