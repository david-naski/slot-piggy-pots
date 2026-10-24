/**
 * Game — the orchestrator. Builds the scene graph (scene + panel, UI), wires
 * the GameContext, registers the flow states and starts at Boot. Nothing in
 * here reacts to gameplay: the flow lives entirely in `game/states/*`.
 *
 * Flow: Boot → Idle ──spin──► Spin ──(server state)──► Idle
 *                               ├─ MAIN_TO_BONUS ► BonusIntro ─tap─► FreeSpins ─► Spin
 *                               ├─ BONUS ────────► FreeSpins ─────────────────► Spin
 *                               └─ BONUS_TO_MAIN ► BonusOutro ─tap─► Idle
 */
import type * as PIXI from "pixi.js";
import { Connector } from "./server/Connector";
import { audio } from "./audio/AudioManager";
import { onLayout } from "./util/Layout";
import { THEORETICAL_RTP } from "./features/stages";
import PanelView from "./panel/PanelView";
import SceneView from "./views/SceneView";
import UIView from "./ui/UIView";
import InfoPopup from "./ui/InfoPopup";
import { buildGameRules } from "./ui/GameRules";
import { extractRulesImages } from "./ui/rulesImages";
import { S, StateMachine } from "./game/StateMachine";
import GameContext from "./game/GameContext";
import StateBoot from "./game/states/StateBoot";
import StateIdle from "./game/states/StateIdle";
import StateSpin from "./game/states/StateSpin";
import StateBonusIntro from "./game/states/StateBonusIntro";
import StateFreeSpins from "./game/states/StateFreeSpins";
import StateBonusOutro from "./game/states/StateBonusOutro";

export default class Game {
  private ctx!: GameContext;
  private infoPopup = new InfoPopup();
  private rulesImages: Record<string, string> | null = null;
  private readonly cheatsEnabled: boolean;

  constructor(private readonly app: PIXI.Application) {
    const params = new URLSearchParams(window.location.search);
    this.cheatsEnabled = import.meta.env.DEV || params.get("cheats") === "1";
  }

  start(): void {
    const panel = new PanelView();
    const scene = new SceneView(panel);
    const ui = new UIView({ cheatsEnabled: this.cheatsEnabled });
    this.app.stage.addChild(scene, ui);

    const fsm = new StateMachine();
    this.ctx = new GameContext({ fsm, scene, panel, ui, connector: new Connector(), audio });
    fsm.register(S.Boot, new StateBoot(this.ctx));
    fsm.register(S.Idle, new StateIdle(this.ctx));
    fsm.register(S.Spin, new StateSpin(this.ctx));
    fsm.register(S.BonusIntro, new StateBonusIntro(this.ctx));
    fsm.register(S.FreeSpins, new StateFreeSpins(this.ctx));
    fsm.register(S.BonusOutro, new StateBonusOutro(this.ctx));

    // Global, state-independent wiring: settings toggles and the rules page.
    ui.on("turboChanged", (on: boolean) => {
      this.ctx.turbo = on;
    });
    ui.on("info", () => void this.openRules());

    onLayout((l) => {
      scene.layout(l);
      panel.layout(l);
      ui.layout(l);
    });

    // Dev-only automation hook (headless smoke tests, debugging): never shipped in production builds.
    if (import.meta.env.DEV) {
      (window as unknown as { __gannicus: unknown }).__gannicus = { ctx: this.ctx, fsm, S };
    }

    fsm.go(S.Boot);
  }

  private async openRules(): Promise<void> {
    const init = this.ctx.initData;
    if (!init) return;
    this.rulesImages ??= await extractRulesImages(this.app.renderer);
    this.infoPopup.show(
      buildGameRules({
        init,
        bet: this.ctx.bet,
        images: this.rulesImages,
        rtpPercent: THEORETICAL_RTP * 100,
        cheatsEnabled: this.cheatsEnabled,
      }),
    );
  }
}
