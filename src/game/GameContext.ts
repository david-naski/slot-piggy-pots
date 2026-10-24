/**
 * GameContext — the shared blackboard every state reads/writes.
 *
 * Views + services are injected once (readonly); round runtime data is
 * mutable. States never talk to each other directly — they mutate the context
 * and transition via `ctx.fsm.go(...)`.
 *
 * Server-authoritative: balance and flow state always come from the engine.
 * `displayBalance` is display-only: optimistically debited on paid spins and
 * reconciled from every response at settle.
 */
import type { StateMachine } from "./StateMachine";
import type { Connector } from "../server/Connector";
import type { InitResponse, SpinResponse } from "../server/types";
import { GameState, isFreeSpinState } from "../server/types";
import type { AudioManager } from "../audio/AudioManager";
import type PanelView from "../panel/PanelView";
import type UIView from "../ui/UIView";
import type SceneView from "../views/SceneView";

export interface GameContextDeps {
  fsm: StateMachine;
  scene: SceneView;
  panel: PanelView;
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
  readonly scene: SceneView;
  readonly panel: PanelView;
  readonly ui: UIView;
  readonly connector: Connector;
  readonly audio: AudioManager;

  /** /init payload (set once by StateBoot). */
  initData: InitResponse | null = null;
  /** The spin payload currently being / last presented. */
  response: SpinResponse | null = null;
  /** The engine session state as of the last response (or /init). The NEXT spin is requested from here. */
  serverState: string = GameState.MAIN;

  displayBalance = 0;
  bet = 1;
  bets: number[] = [1];

  autoplay: Autoplay = { armed: 0, remaining: 0, active: false };
  /** Turbo toggle: every spin quick-stops as soon as the outcome arrives. */
  turbo = false;
  /** Dev cheat for the next spin (a key of initData.rigData), consumed by StateSpin. */
  rig: string | null = null;
  /** Free spins left as the client last saw them (display mirror of response.freespins). */
  freespinsLeft = 0;

  constructor(deps: GameContextDeps) {
    this.fsm = deps.fsm;
    this.scene = deps.scene;
    this.panel = deps.panel;
    this.ui = deps.ui;
    this.connector = deps.connector;
    this.audio = deps.audio;
  }

  /** The next spin is a free spin (unpaid, bonus presentation). */
  get nextSpinIsFree(): boolean {
    return isFreeSpinState(this.serverState);
  }

  /** THE single UI refresh point — balance + bet readouts from context. */
  updateUI(): void {
    this.ui.setBalance(this.displayBalance);
    this.ui.setBet(this.bet);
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

  cancelAutoplay(): void {
    this.autoplay = { armed: 0, remaining: 0, active: false };
    this.ui.setAutoplayCount(null);
  }

  showError(message: string): void {
    this.ui.showError(message);
  }

  hideError(): void {
    this.ui.hideError();
  }
}
