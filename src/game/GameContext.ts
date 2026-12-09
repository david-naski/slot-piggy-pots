/**
 * GameContext — the shared blackboard every state reads/writes.
 *
 * Views + services are injected once (readonly); round runtime data is
 * mutable. States never talk to each other directly — they mutate the context
 * and transition via `ctx.fsm.go(...)`.
 *
 * Server-authoritative: balance and flow state always come from the engine.
 * `displayBalance` is display-only: optimistically debited when a paid round
 * starts and reconciled from the response at settle.
 */
import { S, type StateMachine } from "./StateMachine";
import type { Connector } from "../server/Connector";
import type { BaseSubResult, InitResponse, SpinResponse } from "../server/types";
import { GameState } from "../server/types";
import type { AudioManager } from "../resources/AudioManager";
import { MUSIC, SFX } from "../resources/sounds";
import { BONUS_BUY_COST, COIN_VALUES, GOLDEN_BET_COST, JACKPOTS, rollFaceWeights, MODE_GOLDEN, REELS, ROWS, costOfMode, jackpotOfValue, type BonusType } from "../features/game";
import { fmt } from "../util/format";
import { wait } from "../util/timing";
import type PanelView from "../panel/PanelView";
import type { CoinLabel } from "../panel/PanelView";
import type BonusBoardView from "../bonus/BonusBoardView";
import type UIView from "../ui/UIView";
import type BackgroundView from "../views/BackgroundView";
import type PotsView from "../views/PotsView";
import type JackpotsView from "../views/JackpotsView";
import type FxLayer from "../views/FxLayer";
import type WinPresenter from "../views/WinPresenter";
import type { BonusIntroView, TotalWinView } from "../views/BonusPopups";

const JACKPOT_COLLECT_DELAY_S = 0.4;

export interface GameContextDeps {
  fsm: StateMachine;
  background: BackgroundView;
  panel: PanelView;
  pots: PotsView;
  jackpots: JackpotsView;
  board: BonusBoardView;
  fx: FxLayer;
  winPresenter: WinPresenter;
  bonusIntro: BonusIntroView;
  totalWin: TotalWinView;
  ui: UIView;
  connector: Connector;
  audio: AudioManager;
}

/** Autoplay session: `armed` is the count picked in the popup (-1 = ∞), `active` once the player pressed spin. */
export interface Autoplay {
  armed: number;
  remaining: number;
  active: boolean;
}

export default class GameContext {
  readonly fsm: StateMachine;
  readonly background: BackgroundView;
  readonly panel: PanelView;
  readonly pots: PotsView;
  readonly jackpots: JackpotsView;
  readonly board: BonusBoardView;
  readonly fx: FxLayer;
  readonly winPresenter: WinPresenter;
  readonly bonusIntro: BonusIntroView;
  readonly totalWin: TotalWinView;
  readonly ui: UIView;
  readonly connector: Connector;
  readonly audio: AudioManager;

  /** /init payload (set once by StateBoot). */
  initData: InitResponse | null = null;
  /** The spin payload currently being / last presented. */
  response: SpinResponse | null = null;
  /** The base sub-result of `response` (line wins, coins, collects) while a base round is presented. */
  round: BaseSubResult | null = null;
  /** The engine session state as of the last response (or /init). */
  serverState: string = GameState.MAIN;
  /** What the reels last landed on — where they return to when a spin request fails. */
  lastPanel: string[][] = [];
  /** The coin value texts on `lastPanel`, exactly as they were shown. */
  lastLabels: CoinLabel[] = [];

  displayBalance = 0;
  bet = 1;
  bets: number[] = [1];

  autoplay: Autoplay = { armed: 0, remaining: 0, active: false };
  /** Turbo toggle: every round quick-stops from its start. */
  turbo = false;
  /** Bonus Bet toggle: base spins are requested in mode "bet" and cost GOLDEN_BET_COST x bet. */
  goldenBet = false;
  /** One-shot request mode for the NEXT spin (a rig key or a Bonus Buy); consumed by StateSpinning. */
  mode: string | null = null;

  /** The bonus being played (null in the base game). */
  bonusType: BonusType | null = null;
  /** The bonus board as of the last respin, in bet multiples — what a multiplier symbol acts on. */
  bonusCells: (number | null)[][] = [];

  constructor(deps: GameContextDeps) {
    this.fsm = deps.fsm;
    this.background = deps.background;
    this.panel = deps.panel;
    this.pots = deps.pots;
    this.jackpots = deps.jackpots;
    this.board = deps.board;
    this.fx = deps.fx;
    this.winPresenter = deps.winPresenter;
    this.bonusIntro = deps.bonusIntro;
    this.totalWin = deps.totalWin;
    this.ui = deps.ui;
    this.connector = deps.connector;
    this.audio = deps.audio;
  }

  // ── request modes / prices ────────────────────────────────────────────────

  /** The mode the next base spin will be requested with, WITHOUT consuming the one-shot. */
  get nextMode(): string | null {
    return this.mode ?? (this.goldenBet ? MODE_GOLDEN : null);
  }

  /** What a round in `mode` costs at the current bet (display debit + affordability check). */
  costOf(mode: string | null): number {
    return costOfMode(mode) * this.bet;
  }

  canAfford(mode: string | null): boolean {
    return this.displayBalance >= this.costOf(mode);
  }

  /**
   * What a coin worth `value` bets shows on its face: the jackpot name when
   * the value is one of the jackpot values, else the amount at the current bet.
   */
  coinText(value: number): string {
    return jackpotOfValue(value)?.name ?? this.amountText(value);
  }

  /** The value texts of a base round's coins; remembered as the labels of the panel being landed. */
  coinLabels(round: BaseSubResult): CoinLabel[] {
    this.lastLabels = round.qhValues.map((c) => ({ reel: c.reel, row: c.row, text: this.coinText(c.value) }));
    return this.lastLabels;
  }

  /** A bet-multiple value as money at the current bet, formatted like the UI win readout (never a jackpot name). */
  amountText(value: number): string {
    return fmt(value * this.bet);
  }

  /** Jackpot coins landed: their plaques on the jackpot panel celebrate. */
  celebrateJackpots(values: number[]): void {
    let landed = false;
    for (const v of values) {
      const jackpot = jackpotOfValue(v);
      if (jackpot) this.jackpots.celebrate(jackpot.key);
      landed ||= !!jackpot;
    }
    if (!landed) return;
    this.audio.play(SFX.jackpotLand);
    // The plaques update right after the coin has landed.
    wait(JACKPOT_COLLECT_DELAY_S).then(() => this.audio.play(SFX.jackpotCollect));
  }

  // ── UI ────────────────────────────────────────────────────────────────────

  /** THE single UI refresh point — balance, bet and price tags from context. */
  updateUI(): void {
    this.ui.setBalance(this.displayBalance);
    this.ui.setBet(this.bet);
    this.ui.setCosts(GOLDEN_BET_COST * this.bet, BONUS_BUY_COST * this.bet);
    this.ui.setGoldenBet(this.goldenBet);
    this.jackpots.setValues(Object.fromEntries(JACKPOTS.map((j) => [j.key, fmt(j.multiplier * this.bet)])));
  }

  /** The Bonus Bet button's "Nx BONUS CHANCE" line; `times` comes from /init (a generic note when the engine sends none). */
  setBonusBetChance(times: number | undefined): void {
    this.ui.setBonusBetChance(times);
  }

  /** Show a win amount on the UI bar (0 clears it). */
  setWin(amount: number): void {
    this.ui.setWin(amount);
  }

  /** Server-authoritative settle: take balance/state from the response. */
  reconcile(data: SpinResponse): void {
    this.displayBalance = data.balance;
    this.serverState = data.state;
    this.updateUI();
  }

  // ── replay of a past round ───────────────────────────────────────────────

  /** What the live game looked like before a replay took over the display; null when not replaying. */
  private replaySaved: { balance: number; bet: number; goldenBet: boolean; serverState: string; pots: Record<BonusType, number> } | null = null;

  get replaying(): boolean {
    return this.replaySaved !== null;
  }

  /**
   * Plays a stored round through the normal flow: the connector hands out its
   * stored answers instead of calling the engine. Only the display changes
   * (it shows that round's bet and balances); endReplay() puts the live values back.
   * Call from Idle only.
   */
  startReplay(responses: SpinResponse[], bet: number, mode: string | null): void {
    if (this.replaySaved || !responses.length) return;
    this.cancelAutoplay();
    this.replaySaved = { balance: this.displayBalance, bet: this.bet, goldenBet: this.goldenBet, serverState: this.serverState, pots: this.pots.snapshot() };
    this.bet = bet;
    this.goldenBet = false;
    this.displayBalance = responses[0].balance - responses[0].roundWin + costOfMode(mode) * bet; // balance before that round
    this.connector.beginReplay(responses);
    this.mode = mode;
    this.fsm.go(S.Spinning);
  }

  /** Back to the live game. Safe to call when no replay is running. */
  endReplay(): void {
    const saved = this.replaySaved;
    if (!saved) return;
    this.replaySaved = null;
    this.connector.endReplay();
    this.displayBalance = saved.balance;
    this.bet = saved.bet;
    this.goldenBet = saved.goldenBet;
    this.serverState = saved.serverState;
    this.pots.restore(saved.pots);
    this.panel.stopWinLoop();
    this.setWin(0);
    this.onReplayEnded?.();
  }

  onReplayEnded: (() => void) | null = null;

  cancelAutoplay(): void {
    this.autoplay = { armed: 0, remaining: 0, active: false };
    this.ui.setAutoplayCount(null);
  }

  showError(message: string, seconds?: number): void {
    this.ui.showError(message, seconds);
  }

  hideError(): void {
    this.ui.hideError();
  }

  /** Fast-forward whatever the current round is presenting (reels, waits, win celebration). */
  quickStop(): void {
    this.panel.quickStop();
    this.winPresenter.skip();
  }

  // ── bonus scenery ─────────────────────────────────────────────────────────

  /** Swap the reels for an empty hold & spin board. Idempotent for the same bonus. */
  /** The values the bonus board's spinning cells show in passing, from `min` up (the Collect level). */
  setRollFaces(min = 0): void {
    this.board.setRollFaces(rollFaceWeights(min).map((f) => ({ text: this.coinText(f.value), weight: f.weight })));
  }

  enterBonus(type: BonusType, spinsLeft: number): void {
    if (this.bonusType === type && this.board.visible) return;
    this.bonusType = type;
    this.bonusCells = Array.from({ length: REELS }, () => new Array<number | null>(ROWS).fill(null));
    this.panel.stopWinLoop();
    this.panel.visible = false;
    this.pots.visible = false;
    this.board.open(type);
    if (type === 2) this.board.setCollectLevel(1, [], this.coinText(COIN_VALUES[0]), false);
    this.setRollFaces();
    this.board.setSpinsLeft(spinsLeft);
    this.background.setBonus(true);
    this.audio.setMusic(MUSIC.bonus);
    this.ui.setBonusMode(true);
  }

  /** Back to the base game look. */
  leaveBonus(): void {
    if (this.bonusType) this.pots.reset(this.bonusType);
    this.bonusType = null;
    this.bonusCells = [];
    this.board.close();
    this.panel.visible = true;
    this.pots.visible = true;
    this.background.setBonus(false);
    this.audio.setMusic(MUSIC.main);
    this.ui.setBonusMode(false);
  }
}
