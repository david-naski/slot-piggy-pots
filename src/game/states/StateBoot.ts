/**
 * StateBoot — one-shot: lock the UI, `await /init`, seed everything
 * display-side from it, start the music, → Idle. A failed /init shows a
 * visible error with the engine URL instead of hanging.
 */
import type { State } from "../StateMachine";
import { S } from "../StateMachine";
import type GameContext from "../GameContext";
import { GameState, isFreeSpinState } from "../../server/types";
import { setCurrency } from "../../util/format";
import { MUSIC } from "../../audio/sounds";
import { randomFillerType } from "../../panel/SymbolView";
import { REELS, ROWS } from "../../features/stages";

export default class StateBoot implements State {
  private exited = false;

  constructor(private ctx: GameContext) {}

  async enter(): Promise<void> {
    const ctx = this.ctx;
    this.exited = false;
    ctx.ui.setMode("locked");
    ctx.hideError();

    let data;
    try {
      data = await ctx.connector.init();
    } catch (err) {
      console.error("/init failed:", err);
      if (this.exited) return;
      ctx.showError(
        `Could not reach the game server at ${ctx.connector.baseUrl}.\n` +
          `Start the engine, or add ?engine=<url> to the address and reload.`,
      );
      return; // stopped on purpose — a visible error beats a silent hang
    }
    if (this.exited) return;

    ctx.initData = data;
    setCurrency(data.currencyCode);
    ctx.displayBalance = data.balance;
    ctx.bets = data.bets?.length ? [...data.bets] : [data.bet];
    ctx.bet = ctx.bets.includes(data.bet) ? data.bet : ctx.bets[0];
    ctx.serverState = data.state ?? GameState.MAIN;

    if (data.panel?.length === REELS) {
      ctx.panel.setPanel(data.panel);
    } else {
      // Dev fallback only — a production engine config must ship a non-winning initPanel.
      console.warn("/init carried no launch panel; seeding a random grid");
      ctx.panel.setPanel(Array.from({ length: REELS }, () => Array.from({ length: ROWS }, randomFillerType)));
    }

    ctx.ui.setup(ctx.bets, ctx.bet, Object.keys(data.rigData ?? {}));
    ctx.setWin(0);
    ctx.updateUI();
    ctx.audio.setMusic(MUSIC.main);

    // The engine resets a player to MAIN on /init today; stay correct if it ever resumes a bonus.
    if (isFreeSpinState(ctx.serverState)) {
      ctx.ui.setFreeSpins(true);
      ctx.scene.switchBackground(true);
      ctx.panel.setBonusFrame(true);
      ctx.fsm.go(S.FreeSpins);
      return;
    }
    ctx.fsm.go(S.Idle);
  }

  exit(): void {
    this.exited = true;
  }
}
