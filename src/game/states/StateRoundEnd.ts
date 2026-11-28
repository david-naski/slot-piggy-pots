/**
 * StateRoundEnd — the base round has been presented: settle from the response
 * (balance + session state are the server's) and route on the SERVER state.
 *
 *   MAIN          → Idle (a winning panel keeps cycling its paylines, each with its win)
 *   MAIN_TO_HOLD  → BonusIntro
 *   HOLD          → BonusSpin        (defensive: a bonus the client lost track of)
 *   anything else → Idle             (never strand the flow)
 */
import type { State } from "../StateMachine";
import { S } from "../StateMachine";
import type GameContext from "../GameContext";
import { GameState } from "../../server/types";
import { isBonusType } from "../../features/game";
import { fmt } from "../../util/format";

export default class StateRoundEnd implements State {
  constructor(private ctx: GameContext) {}

  enter(): void {
    const ctx = this.ctx;
    const data = ctx.response;
    if (!data) {
      ctx.fsm.go(S.Idle);
      return;
    }

    ctx.reconcile(data);
    ctx.setWin(data.roundWin);

    if (data.state === GameState.MAIN_TO_HOLD && isBonusType(data.bonusType)) {
      ctx.fsm.go(S.BonusIntro);
      return;
    }
    if (data.state === GameState.HOLD) {
      ctx.fsm.go(S.BonusSpin);
      return;
    }
    const lines = ctx.round?.lineWins ?? [];
    if (lines.length) {
      ctx.panel.startWinLoop(
        lines,
        lines.map((w) => (w.payline === undefined ? fmt(w.win) : `Line ${w.payline + 1} pays ${fmt(w.win)}`)),
      );
    }
    ctx.fsm.go(S.Idle);
  }

  exit(): void {}
}
