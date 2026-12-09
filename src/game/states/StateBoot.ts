/**
 * StateBoot — one-shot: lock the UI, `await /init`, seed everything
 * display-side from it, start the music, → Idle. A failed /init shows a
 * visible error with the engine URL instead of hanging.
 *
 * The engine resets a player to MAIN on /init (a bonus in progress is not
 * resumed), so boot always lands in the base game.
 */
import type { State } from "../StateMachine";
import { S } from "../StateMachine";
import type GameContext from "../GameContext";
import { GameState } from "../../server/types";
import { setCurrency } from "../../util/format";
import { MUSIC } from "../../resources/sounds";
import { setPaylines } from "../../panel/PaylineView";
import { buyCard } from "../../ui/BonusCard";
import { BONUS, BONUS_BUY_COST, BONUS_TYPES, REELS, ROWS, buyMode, randomFillerType } from "../../features/game";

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
    ctx.setBonusBetChance(data.bonusBet?.bonusChanceMultiplier);
    setCurrency(data.currencyCode);
    setPaylines(data.paylines ?? []);
    ctx.displayBalance = data.balance;
    ctx.bets = data.bets?.length ? [...data.bets] : [data.bet];
    ctx.bet = ctx.bets.includes(data.bet) ? data.bet : ctx.bets[0];
    ctx.serverState = data.state ?? GameState.MAIN;

    // The engine config ships no initPanel yet, so seed a grid of pay symbols
    // (random, so it can show a line — a production config must ship a non-winning initPanel).
    ctx.lastPanel =
      data.panel?.length === REELS ? data.panel : Array.from({ length: REELS }, () => Array.from({ length: ROWS }, randomFillerType));
    ctx.panel.setPanel(ctx.lastPanel);

    ctx.ui.setup(
      ctx.bets,
      ctx.bet,
      Object.keys(data.rigData ?? {}),
      BONUS_TYPES.map((t) => ({
        value: buyMode(t),
        label: BONUS[t].name,
        tint: BONUS[t].tint,
        blurb: BONUS[t].blurb.replace(/\n/g, " "),
        cost: BONUS_BUY_COST,
        card: () => buyCard(t),
      })),
    );
    ctx.setWin(0);
    ctx.updateUI();
    ctx.audio.setMusic(MUSIC.main);
    ctx.fsm.go(S.Idle);
  }

  exit(): void {
    this.exited = true;
  }
}
