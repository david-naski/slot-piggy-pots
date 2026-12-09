/**
 * StateBonusSpin — ONE hold & spin respin: request it (no bet is taken),
 * replay the step the server played, make the board match the server's cells,
 * then re-enter itself (HOLD) or hand over to the outro (HOLD_TO_MAIN).
 *
 * What a step can contain, by bonus:
 *   all      new coins land on empty cells; any landing resets the respins
 *   Column   a multiplier symbol boosts every coin on its column;
 *            a full column is banked by its collector and its cells are freed
 *   Collect  the Collect coin swallows every coin and stays holding the sum;
 *            each Collect raises the coin value tier
 *   Multy    every column has its own multiplier for this respin's new coins;
 *            the Collect symbol adds up the board and stays
 *
 * Pacing: every empty cell turns as its own mini reel and they stop one after
 * another, spread so a respin lasts ~4 s (the board owns the timing). The
 * stop button / a tap is the slam stop: everything still turning stops
 * together and the rest of the respin plays quick. Turbo slams every respin.
 * A failed request keeps retrying — the server is inside the bonus, so there
 * is nowhere else for the flow to go.
 */
import gsap from "gsap";
import type { State } from "../StateMachine";
import { S } from "../StateMachine";
import type GameContext from "../GameContext";
import { GameState, baseOf, type BonusData, type SpinResponse } from "../../server/types";
import { BONUS, BONUS_RESPINS, COIN_VALUES, isBonusType, multLabel, type BonusType } from "../../features/game";
import { COLLECT_BLUE, COLLECT_GREEN } from "../../panel/SymbolView";
import { fmt } from "../../util/format";
import { wait } from "../../util/timing";

const RETRY_DELAY_S = 1.5;
const BEAT_S = 0.45;
const BEAT_QUICK_S = 0.12;

export default class StateBonusSpin implements State {
  private exited = false;
  private quick = false;
  private retryTimer: gsap.core.Tween | null = null;

  private readonly onStopButton = (): void => {
    if (this.ctx.autoplay.active) this.ctx.cancelAutoplay();
    this.slam();
  };

  private readonly onScreenTap = (): void => {
    this.slam();
  };

  /** Slam stop: the cells stop together and the rest of this respin plays quick. */
  private slam(): void {
    this.quick = true;
    this.ctx.board.slam();
  }

  constructor(private ctx: GameContext) {}

  /** `params.resume`: a respin response already in hand (the client rejoined a bonus). */
  async enter(params?: unknown): Promise<void> {
    const ctx = this.ctx;
    this.exited = false;
    this.quick = ctx.turbo;
    ctx.ui.setBonusMode(true);
    ctx.ui.setMode("spinning");
    ctx.ui.on("stop", this.onStopButton);
    ctx.ui.on("screenTap", this.onScreenTap);

    let data = (params as { resume?: SpinResponse } | undefined)?.resume;
    if (!data) {
      // The respin starts: the counter counts it at once (a landing coin puts it back to full).
      const before = ctx.board.spinsLeft;
      ctx.board.decrementSpins();
      ctx.board.startRoll();
      try {
        data = await ctx.connector.spin(ctx.bet);
      } catch (err) {
        console.error("/spin (bonus respin) failed:", err);
        if (this.exited) return;
        ctx.board.killRoll();
        ctx.board.setSpinsLeft(before); // the retry counts this respin again
        ctx.showError(`Respin failed — ${(err as Error).message ?? "network error"}\nRetrying…`);
        this.retryTimer = gsap.delayedCall(RETRY_DELAY_S, () => {
          this.retryTimer = null;
          ctx.fsm.go(S.BonusSpin);
        });
        return;
      }
      if (this.exited) return;
      ctx.hideError();
    }

    ctx.response = data;
    const bonus = data.bonus;
    if (!bonus || !isBonusType(bonus.type)) {
      // The server is not in a bonus after all: this was a base spin. Show its
      // panel and settle it — never strand the flow.
      ctx.board.killRoll();
      ctx.leaveBonus();
      ctx.round = baseOf(data);
      ctx.lastPanel = data.panel;
      ctx.panel.setPanel(data.panel, ctx.coinLabels(ctx.round));
      ctx.fsm.go(S.RoundEnd);
      return;
    }
    ctx.enterBonus(bonus.type, bonus.spinsLeft); // no-op when the board is already up

    await this.present(bonus.type, bonus);
    if (this.exited) return;

    // Server truth: the board, the counter and the running total.
    ctx.board.reconcile(
      bonus.cells.map((column) => column.map((v) => (v === null ? null : ctx.coinText(v)))),
      bonus.collectors?.map((v) => (v === null ? null : ctx.amountText(v))),
    );
    // Every coin whose value changed this respin: the ones now showing a jackpot name celebrate.
    ctx.celebrateJackpots(bonus.cells.flatMap((column, reel) => column.filter((v, row): v is number => v !== null && v !== ctx.bonusCells[reel]?.[row])));
    ctx.bonusCells = bonus.cells.map((column) => [...column]);
    ctx.board.setSpinsLeft(bonus.spinsLeft, bonus.spinsLeft > 0);
    ctx.board.setTotal(fmt(bonus.total * ctx.bet));
    ctx.displayBalance = data.balance;
    ctx.serverState = data.state;
    ctx.updateUI();

    await wait(this.quick ? BEAT_QUICK_S : BEAT_S);
    if (this.exited) return;

    // HOLD → another respin; HOLD_TO_MAIN (or anything unexpected) → the bonus is over.
    ctx.fsm.go(data.state === GameState.HOLD ? S.BonusSpin : S.BonusOutro);
  }

  /** Replay one step. Every await is followed by an `exited` check. */
  private async present(type: BonusType, bonus: BonusData): Promise<void> {
    const ctx = this.ctx;
    const board = ctx.board;
    const step = bonus.step;
    const T = (v: number): string => ctx.coinText(v);

    if (type === 2 && step.tier && step.tierRange) {
      const min = step.tierRange.min;
      board.setCollectLevel(step.tier, COIN_VALUES.filter((v) => v < min).map(T), T(min), !this.quick);
      ctx.setRollFaces(min);
    }
    if (type === 3 && step.columnMultipliers) {
      board.setColumnMultipliers(
        step.columnMultipliers.map(multLabel),
        step.columnMultipliers.map((m) => m > 1),
      );
    }

    // The cells stop one by one; a new coin lands showing the value that was drawn for it,
    // and the first one to land resets the respin counter.
    board.respinReset = BONUS_RESPINS;
    await board.stopRoll(
      step.newCoins.map((c) => ({ reel: c.reel, row: c.row, text: T(c.baseValue ?? c.value) })),
      this.quick,
      type === 1, // Column: the last empty cell of a column is teased
    );
    board.respinReset = null;
    if (this.exited) return;

    // …Multy: then take their column's multiplier.
    const multiplied = step.newCoins.filter((c) => c.baseValue !== undefined && c.baseValue !== c.value);
    if (multiplied.length) {
      await wait(this.quick ? 0.08 : 0.3);
      if (this.exited) return;
      await board.applyColumnMultipliers(
        multiplied.map((c) => ({ reel: c.reel, row: c.row, text: T(c.value) })),
        this.quick,
      );
      if (this.exited) return;
      await wait(this.quick ? 0.1 : 0.35);
      if (this.exited) return;
    }

    // Column: the multiplier symbol boosts every coin on its column — the ones
    // that were there (last respin's cells) and the ones that just landed.
    const mult = step.multiplierSymbol;
    if (mult) {
      const column = [...(ctx.bonusCells[mult.reel] ?? [])];
      for (const c of step.newCoins) if (c.reel === mult.reel) column[c.row] = c.value;
      const boosted = column.flatMap((v, row) => (v === null ? [] : [{ reel: mult.reel, row, text: T(v * mult.multiplier) }]));
      await board.playMultiplierSymbol({ reel: mult.reel, row: mult.row, text: multLabel(mult.multiplier) }, boosted, this.quick);
      if (this.exited) return;
    }

    // Column: full columns are banked by their collectors.
    for (const collect of step.columnCollects ?? []) {
      await board.collectColumn(collect.reel, ctx.amountText(collect.value), this.quick);
      if (this.exited) return;
    }

    // Collect: the Collect coin swallows the board.
    if (step.collect) {
      await board.collectAll({ ...step.collect, text: T(step.collect.value) }, COLLECT_BLUE, this.quick);
      if (this.exited) return;
    }

    // Multy: the Collect symbol adds up the board and stays.
    if (step.collectSymbol) {
      await board.addCollectSymbol({ ...step.collectSymbol, text: T(step.collectSymbol.value) }, COLLECT_GREEN, BONUS[3].tint, this.quick);
    }
  }

  exit(): void {
    this.exited = true;
    this.retryTimer?.kill();
    this.retryTimer = null;
    this.ctx.board.killRoll();
    this.ctx.ui.off("stop", this.onStopButton);
    this.ctx.ui.off("screenTap", this.onScreenTap);
  }
}
