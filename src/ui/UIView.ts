/**
 * UIView — the control bar and its popups. Pure presentation + input:
 *   emits  "spin" | "stop" | "betChanged"(bet) | "autoplayArmed"(count)
 *          | "cheatSelected"(key) | "screenTap" | "turboChanged"(on) | "info"
 *   takes  setMode / setFreeSpins / setBalance / setWin / setBet /
 *          setAutoplayCount / showError / layout.
 *
 * StateIdle's subscription lifetime is the real input guard; `setMode` only
 * makes the controls LOOK (and feel) enabled or not. A full-screen catcher
 * under the buttons turns any other tap into "screenTap" (quick stop,
 * continue a popup); it closes an open list popup first.
 */
import * as PIXI from "pixi.js";
import { FONTS, tex } from "../assets/assets";
import { audio } from "../audio/AudioManager";
import { SFX } from "../audio/sounds";
import { fmt } from "../util/format";
import type { Layout } from "../util/Layout";
import { IconButton, SpinButton, ToggleButton } from "./buttons";
import ListPopup from "./ListPopup";
import TextTitlePair from "./TextTitlePair";

export type UIMode = "idle" | "spinning" | "locked";

const AUTOPLAY_OPTIONS = [10, 20, 30, 50, 100, 250, 500, -1];

export default class UIView extends PIXI.Container {
  private readonly catcher: PIXI.Graphics;
  private readonly bottomCover = new PIXI.Graphics();
  private readonly bar: PIXI.Sprite;
  private readonly balance: TextTitlePair;
  private readonly win: TextTitlePair;
  private readonly betButton: IconButton;
  private readonly betTitle: PIXI.Text;
  private readonly betValue: PIXI.Text;
  private readonly spinButton = new SpinButton();
  private readonly autoplayButton = new IconButton("autoplayButton.webp");
  private readonly turboButton = new ToggleButton("fastOff.webp", "fastOn.webp");
  private readonly soundButton = new ToggleButton("soundOff.webp", "soundOn.webp", true);
  private readonly infoButton = new IconButton("info.webp");
  private readonly cheatButton = new IconButton("buyButton.webp");
  private readonly betPopup = new ListPopup<number>("Bet", 4, 700, 700);
  private readonly autoplayPopup = new ListPopup<number>("Autoplay", 3, 500, 700);
  private readonly cheatPopup = new ListPopup<string>("Cheats", 3, 700, 700, 200);
  private readonly errorBox = new PIXI.Container();
  private readonly errorText: PIXI.Text;

  private mode: UIMode = "locked";
  private freeSpins = false;
  private cheatsEnabled: boolean;
  private hasCheats = false;
  private portrait = false;

  constructor(opts: { cheatsEnabled: boolean }) {
    super();
    this.cheatsEnabled = opts.cheatsEnabled;

    // Full-screen tap catcher — sits under every button, above the scene.
    this.catcher = new PIXI.Graphics().rect(-4096, -4096, 8192, 8192).fill({ color: 0xffffff, alpha: 1 });
    this.catcher.alpha = 0;
    this.catcher.eventMode = "static";
    this.catcher.on("pointertap", () => this.handleScreenTap());
    this.addChild(this.catcher);

    this.addChild(this.bottomCover);
    this.bar = new PIXI.Sprite(tex("ui", "bottomBar.webp"));
    this.bar.anchor.set(0.5);
    this.addChild(this.bar);

    this.balance = new TextTitlePair("Balance", fmt(0), 30, 20);
    this.win = new TextTitlePair("Win", fmt(0), 30, 20);
    this.addChild(this.balance, this.win);

    // Bet button: sprite + "Bet" title + amount.
    this.betButton = new IconButton("betButton.webp");
    const betStyle = { fill: 0xffffff, fontWeight: "bold" as const, fontSize: 40, fontFamily: FONTS.ui, stroke: { color: 0x000000, width: 2 } };
    this.betTitle = new PIXI.Text({ text: "Bet", style: betStyle });
    this.betValue = new PIXI.Text({ text: "", style: betStyle });
    this.betValue.anchor.set(0.5);
    this.betValue.y = -8;
    this.betButton.addChild(this.betTitle, this.betValue);
    this.addChild(this.betButton);

    this.addChild(this.autoplayButton, this.turboButton, this.soundButton, this.infoButton, this.cheatButton, this.spinButton);
    this.infoButton.scale.set(0.5);
    this.cheatButton.visible = this.cheatsEnabled;

    this.addChild(this.betPopup, this.autoplayPopup, this.cheatPopup);

    // Error banner (boot/spin failures).
    const bg = new PIXI.Graphics().roundRect(-420, -60, 840, 120, 16).fill({ color: 0x000000, alpha: 0.85 }).stroke({ width: 3, color: 0xc0392b });
    this.errorText = new PIXI.Text({
      text: "",
      style: { fill: 0xffffff, fontSize: 26, fontFamily: FONTS.ui, align: "center", wordWrap: true, wordWrapWidth: 800 },
    });
    this.errorText.anchor.set(0.5);
    this.errorBox.addChild(bg, this.errorText);
    this.errorBox.visible = false;
    this.errorBox.eventMode = "static";
    this.addChild(this.errorBox);

    this.wireButtons();
    window.addEventListener("keydown", (e) => this.onKeyDown(e));
    this.setMode("locked");
  }

  private click(): void {
    audio.play(SFX.buttonClick);
  }

  private wireButtons(): void {
    this.spinButton.on("press", () => {
      this.click();
      this.closePopups();
      if (this.mode === "idle") this.emit("spin");
      else if (this.mode === "spinning") this.emit("stop");
    });
    this.autoplayButton.on("press", () => {
      this.click();
      this.togglePopup(this.autoplayPopup);
    });
    this.betButton.on("press", () => {
      this.click();
      this.togglePopup(this.betPopup);
    });
    this.cheatButton.on("press", () => {
      this.click();
      this.togglePopup(this.cheatPopup);
    });
    this.turboButton.on("toggle", (on: boolean) => {
      this.click();
      this.emit("turboChanged", on);
    });
    this.soundButton.on("toggle", (on: boolean) => {
      audio.setMuted(!on);
      this.click();
    });
    this.infoButton.on("press", () => {
      this.click();
      this.closePopups();
      this.emit("info");
    });

    this.betPopup.on("select", (bet: number) => {
      this.click();
      this.setBet(bet);
      this.betPopup.hide();
      this.emit("betChanged", bet);
    });
    this.autoplayPopup.on("select", (count: number) => {
      this.click();
      this.autoplayPopup.hide();
      this.setAutoplayCount(count);
      this.emit("autoplayArmed", count);
    });
    this.cheatPopup.on("select", (key: string) => {
      this.click();
      this.cheatPopup.hide();
      this.emit("cheatSelected", key);
    });
  }

  private togglePopup(popup: ListPopup<unknown>): void {
    const open = popup.isOpen;
    this.closePopups();
    if (!open) popup.show();
  }

  closePopups(): void {
    this.betPopup.hide();
    this.autoplayPopup.hide();
    this.cheatPopup.hide();
  }

  get hasOpenPopup(): boolean {
    return this.betPopup.isOpen || this.autoplayPopup.isOpen || this.cheatPopup.isOpen;
  }

  /** Any tap that no button handled. */
  handleScreenTap(): void {
    if (this.hasOpenPopup) {
      this.closePopups();
      return;
    }
    this.emit("screenTap");
  }

  private onKeyDown(e: KeyboardEvent): void {
    if (e.code !== "Space" && e.code !== "Enter") return;
    const target = e.target as HTMLElement | null;
    if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA")) return;
    e.preventDefault();
    if (e.repeat) return;
    if (this.hasOpenPopup) {
      this.closePopups();
      return;
    }
    if (this.mode === "idle") this.emit("spin");
    else if (this.mode === "spinning") this.emit("stop");
    else this.emit("screenTap");
  }

  // ── state the flow pushes in ──────────────────────────────────────────────

  setup(bets: number[], bet: number, cheats: string[]): void {
    this.betPopup.setItems(
      bets.map((b) => ({ label: fmt(b), value: b })),
      bet,
    );
    this.autoplayPopup.setItems(AUTOPLAY_OPTIONS.map((n) => ({ label: n < 0 ? "∞" : String(n), value: n })));
    this.cheatPopup.setItems(cheats.map((c) => ({ label: c, value: c })));
    this.hasCheats = cheats.length > 0;
    this.setBet(bet);
    this.refreshSideButtons(this.mode === "idle");
  }

  /** idle = accepting a spin; spinning = stop button live; locked = nothing (popups / boot). */
  setMode(mode: UIMode): void {
    this.mode = mode;
    if (mode !== "idle") this.closePopups();
    const idle = mode === "idle";
    this.spinButton.visible = mode !== "locked";
    this.spinButton.setStopIcon(mode === "spinning");
    this.spinButton.setEnabled(mode !== "locked");
    this.refreshSideButtons(idle);
  }

  /** During the bonus the bet/autoplay/cheat controls are hidden. */
  setFreeSpins(on: boolean): void {
    this.freeSpins = on;
    this.refreshSideButtons(this.mode === "idle");
  }

  private refreshSideButtons(idle: boolean): void {
    const canConfigure = idle && !this.freeSpins;
    this.betButton.setEnabled(canConfigure);
    this.autoplayButton.setEnabled(canConfigure);
    this.cheatButton.setEnabled(canConfigure);
    this.betButton.visible = !this.freeSpins;
    this.autoplayButton.visible = !this.freeSpins;
    this.cheatButton.visible = this.cheatsEnabled && this.hasCheats && !this.freeSpins;
    this.infoButton.setEnabled(idle || this.mode === "locked");
  }

  setBalance(v: number): void {
    this.balance.setText(fmt(v));
  }

  setWin(v: number): void {
    this.win.setText(fmt(v));
  }

  setBet(v: number): void {
    this.betValue.text = fmt(v);
    this.betPopup.select(v);
  }

  setAutoplayCount(count: number | null): void {
    this.spinButton.setCount(count);
  }

  setTurbo(on: boolean): void {
    this.turboButton.setValue(on);
  }

  showError(message: string): void {
    this.errorText.text = message;
    this.errorBox.visible = true;
  }

  hideError(): void {
    this.errorBox.visible = false;
  }

  // ── layout (positions tuned to the bar art) ───────────────────────────────
  layout(l: Layout): void {
    this.portrait = l.portrait;
    this.balance.setPortrait(l.portrait);
    this.win.setPortrait(l.portrait);
    this.errorBox.position.set(0, l.portrait ? -700 : -380);

    if (l.portrait) {
      this.bar.texture = tex("ui", "bottomBarPortrait.webp");
      this.bar.width = 1920 * l.ratio;
      this.bar.y = 800;
      this.balance.setFontSize(40);
      this.balance.scale.set(1);
      this.balance.position.set(-320, 880);
      this.win.setFontSize(40);
      this.win.scale.set(1);
      this.win.position.set(0, 880);
      this.betButton.scale.set(1);
      this.betButton.position.set(350, 880);
      this.betTitle.position.set(-this.betTitle.width / 2, -this.betButton.iconHeight / 2 - this.betTitle.height - 4);

      const y = 650;
      this.autoplayButton.scale.set(2);
      this.autoplayButton.position.set(-210, y);
      this.turboButton.scale.set(2);
      this.turboButton.position.set(380, y);
      this.soundButton.scale.set(2);
      this.soundButton.position.set(-390, y);
      this.spinButton.scale.set(1.5);
      this.spinButton.position.set(0, y);
      this.cheatButton.scale.set(1.3);
      this.cheatButton.position.set(220, y);
      this.infoButton.scale.set(0.5);
      this.infoButton.position.set(-300, 740);

      for (const p of [this.betPopup, this.autoplayPopup, this.cheatPopup]) p.scale.set(1.3);
      this.bottomCover.clear().rect(-2048, 950, 4096, 512).fill(0x000000);
    } else {
      const k = Math.max(1.7 / l.ratio, 1) * 1.1;
      this.bar.texture = tex("ui", "bottomBar.webp");
      this.bar.width = 2600;
      this.bar.y = 470;
      this.balance.setFontSize(40);
      this.balance.scale.set(0.7);
      this.balance.position.set(-750 / k, 515);
      this.win.setFontSize(40);
      this.win.scale.set(0.7);
      this.win.position.set(0, 515);
      this.betButton.scale.set(0.7);
      this.betButton.position.set(340 / k, 515);
      this.betTitle.position.set(-this.betButton.iconWidth / 2 - this.betTitle.width - 10, -this.betTitle.height / 2);

      this.autoplayButton.scale.set(1);
      this.autoplayButton.position.set(650 / k, 500);
      this.turboButton.scale.set(1);
      this.turboButton.position.set(550 / k, 500);
      this.soundButton.scale.set(1);
      this.soundButton.position.set(-800 / k, 450);
      this.spinButton.scale.set(1);
      this.spinButton.position.set(900 / k, 450);
      this.cheatButton.scale.set(1);
      this.cheatButton.position.set(900 / k, 300);
      this.infoButton.scale.set(0.32);
      this.infoButton.position.set(-890 / k, 450);

      for (const p of [this.betPopup, this.autoplayPopup, this.cheatPopup]) p.scale.set(1);
      this.bottomCover.clear().rect(-2048, 540, 4096, 512).fill(0x000000);
    }
  }

  get isPortrait(): boolean {
    return this.portrait;
  }
}
