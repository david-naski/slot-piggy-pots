/**
 * GameScene — the game itself. Builds the scene graph, wires the GameContext,
 * registers the flow states and starts at Boot. Nothing in here reacts to
 * gameplay: the flow lives entirely in `game/states/*`.
 *
 * The only listeners it owns are the state-independent ones: the turbo
 * toggle, the rules page and the layout.
 *
 *   Boot → Idle ─► Spinning ─► Stopping ─► CollectCoins ─► Win ─► CollectScatters ─► RoundEnd ─► Idle
 *                                                                                      │ MAIN_TO_HOLD
 *                                     BonusIntro ─► BonusSpin ⟲ ─► BonusOutro ─► Idle ◄┘
 */
import * as PIXI from "pixi.js";
import { Connector } from "../server/Connector";
import { audio } from "../audio/AudioManager";
import type { Layout } from "../util/Layout";
import { THEORETICAL_RTP } from "../features/game";
import PanelView, { PANEL_H } from "../panel/PanelView";
import BonusBoardView from "../bonus/BonusBoardView";
import BackgroundView from "../views/BackgroundView";
import PotsView from "../views/PotsView";
import JackpotsView from "../views/JackpotsView";
import FxLayer from "../views/FxLayer";
import WinPresenter from "../views/WinPresenter";
import { BonusIntroView, TotalWinView } from "../views/BonusPopups";
import UIView from "../ui/UIView";
import InfoPopup from "../ui/InfoPopup";
import { ReplayBanner, buildHistoryPage, buildInfoFrame, buildMessagePage, type InfoTab } from "../ui/HistoryView";
import { groupRounds, type HistoryRound } from "../server/history";
import { buildGameRules, extractRulesImages } from "../ui/GameRules";
import { S, StateMachine } from "../game/StateMachine";
import GameContext from "../game/GameContext";
import StateBoot from "../game/states/StateBoot";
import StateIdle from "../game/states/StateIdle";
import StateSpinning from "../game/states/StateSpinning";
import StateStopping from "../game/states/StateStopping";
import StateCollectCoins from "../game/states/StateCollectCoins";
import StateWin from "../game/states/StateWin";
import StateCollectScatters from "../game/states/StateCollectScatters";
import StateRoundEnd from "../game/states/StateRoundEnd";
import StateBonusIntro from "../game/states/StateBonusIntro";
import StateBonusSpin from "../game/states/StateBonusSpin";
import StateBonusOutro from "../game/states/StateBonusOutro";
import type { Scene } from "./Scene";

export default class GameScene implements Scene {
  readonly view = new PIXI.Container();
  private readonly ctx: GameContext;
  private readonly fsm = new StateMachine();
  private readonly infoPopup = new InfoPopup();
  private readonly replayBanner = new ReplayBanner();
  private rulesImages: Record<string, string> | null = null;

  constructor(private readonly app: PIXI.Application) {
    const params = new URLSearchParams(window.location.search);
    const cheatsEnabled = import.meta.env.DEV || params.get("cheats") === "1";

    // Back to front. The UI's tap catcher sits above the world and below the popups' "tap to continue".
    const background = new BackgroundView();
    const panel = new PanelView();
    const pots = new PotsView();
    const jackpots = new JackpotsView();
    const fx = new FxLayer();
    const board = new BonusBoardView(fx);
    const winPresenter = new WinPresenter();
    const bonusIntro = new BonusIntroView();
    const totalWin = new TotalWinView();
    const ui = new UIView({ cheatsEnabled });
    this.view.addChild(background, panel, jackpots, board, pots, fx, winPresenter, bonusIntro, totalWin, ui);

    const fsm = this.fsm;
    const ctx = (this.ctx = new GameContext({
      fsm,
      background,
      panel,
      pots,
      jackpots,
      board,
      fx,
      winPresenter,
      bonusIntro,
      totalWin,
      ui,
      connector: new Connector(),
      audio,
    }));
    fsm.register(S.Boot, new StateBoot(ctx));
    fsm.register(S.Idle, new StateIdle(ctx));
    fsm.register(S.Spinning, new StateSpinning(ctx));
    fsm.register(S.Stopping, new StateStopping(ctx));
    fsm.register(S.CollectCoins, new StateCollectCoins(ctx));
    fsm.register(S.Win, new StateWin(ctx));
    fsm.register(S.CollectScatters, new StateCollectScatters(ctx));
    fsm.register(S.RoundEnd, new StateRoundEnd(ctx));
    fsm.register(S.BonusIntro, new StateBonusIntro(ctx));
    fsm.register(S.BonusSpin, new StateBonusSpin(ctx));
    fsm.register(S.BonusOutro, new StateBonusOutro(ctx));

    // Global, state-independent wiring: settings toggles and the rules page.
    ui.on("turboChanged", (on: boolean) => {
      ctx.turbo = on;
    });
    ui.on("info", () => void this.openInfo("rules"));
    ctx.onReplayEnded = () => this.replayBanner.hide();

    // Dev-only automation hook (headless smoke tests, debugging): never shipped in production builds.
    if (import.meta.env.DEV) {
      (window as unknown as { __game: unknown }).__game = { ctx, fsm, S };
    }
  }

  /** Start the flow (after the scene is mounted and laid out). */
  start(): void {
    this.fsm.go(S.Boot);
  }

  layout(l: Layout): void {
    const { background, panel, board, pots, jackpots, winPresenter, bonusIntro, totalWin, ui } = this.ctx;
    background.layout(l);
    if (l.portrait) {
      // As large as the width allows: the reel window fills it, pillars and roof run off the sides.
      const s = Math.min(2.07, (l.halfWidth * 2) / 600);
      panel.scale.set(s);
      panel.position.set(0, 40);
      board.scale.set(Math.min(1.25, (l.halfWidth * 2) / 860));
      board.position.set(0, 0);
    } else {
      // The reel window fills the height between the pots and the control bar; the roof runs off the top.
      panel.scale.set(1.395);
      panel.position.set(0, 122);
      board.scale.set(1.05);
      board.position.set(0, 95);
    }
    board.layout(l);
    pots.layout(l, panel.y - (PANEL_H / 2) * panel.scale.y);
    jackpots.layout(l);
    winPresenter.layout(l);
    bonusIntro.layout(l);
    totalWin.layout(l);
    ui.layout(l);
  }

  /** The info popup: the rules page or the round history, switched by its tab row. */
  private async openInfo(tab: InfoTab): Promise<void> {
    const ctx = this.ctx;
    const init = ctx.initData;
    if (!init) return;
    const show = (page: HTMLElement): void => this.infoPopup.show(buildInfoFrame(tab, page, (t) => void this.openInfo(t)));
    if (tab === "rules") {
      this.rulesImages ??= await extractRulesImages(this.app.renderer);
      show(buildGameRules({ init, bet: ctx.bet, images: this.rulesImages, rtpPercent: THEORETICAL_RTP * 100 }));
      return;
    }
    show(buildMessagePage("Loading…"));
    try {
      const page = await ctx.connector.history();
      if (!this.infoPopup.isOpen) return;
      // A past round can only take over the screen while nothing else is running.
      const idle = this.fsm.activeKey === S.Idle && !ctx.autoplay.active && !ctx.replaying;
      show(buildHistoryPage(groupRounds(page.rounds), idle, (round) => void this.replay(round)));
    } catch (err) {
      console.error("/history failed:", err);
      if (this.infoPopup.isOpen) show(buildMessagePage("Could not load the round history. Try again in a moment."));
    }
  }

  /** Fetches a past round's stored answers and plays them through the normal flow. */
  private async replay(round: HistoryRound): Promise<void> {
    const ctx = this.ctx;
    this.infoPopup.hide();
    try {
      const details = await Promise.all(round.ids.map((id) => ctx.connector.round(id)));
      // The player may have started something while the round was loading.
      if (this.fsm.activeKey !== S.Idle || ctx.autoplay.active || ctx.replaying) return;
      this.replayBanner.show(round);
      ctx.startReplay(details.map((d) => d.roundData), round.bet, round.mode);
    } catch (err) {
      console.error("/round failed:", err);
      ctx.showError("Could not load that round. Try again in a moment.", 2.5);
    }
  }

  dispose(): void {}
}
