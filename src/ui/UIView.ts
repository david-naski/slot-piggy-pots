/**
 * UIView — the control bar and its popups. Pure presentation + input:
 *   emits  "spin" | "stop" | "betChanged"(bet) | "autoplayArmed"(count)
 *          | "cheatSelected"(key) | "buySelected"(mode) | "goldenBetChanged"(on)
 *          | "screenTap" | "turboChanged"(on) | "info"
 *   takes  setMode / setBonusMode / setBalance / setWin / setBet / setCosts /
 *          setGoldenBet / setBonusBetChance / setAutoplayCount / showError / layout.
 *
 * This game's own copy of the slot-kit UIView (same API and events), restyled:
 *  - no black bar behind the controls: a soft fade at the bottom edge keeps the readouts legible
 *    and the stage art shows through;
 *  - Bonus Bet is a BonusBetButton (orange disc + capsule, in the style of the spin and buy
 *    buttons) with its description built in;
 *  - Bonus Buy opens the picture-card BuyPopup (with a confirm step);
 *  - the RIG cheat button is a small, faint chip in the top-left corner.
 *
 * StateIdle's subscription lifetime is the real input guard; `setMode` only
 * makes the controls LOOK (and feel) enabled or not. A full-screen catcher
 * under the buttons turns any other tap into "screenTap" (quick stop,
 * continue a popup); it closes an open popup first.
 */
import * as PIXI from "pixi.js";
import gsap from "gsap";
import { FONTS, IconButton, ListPopup, SpinButton, TextTitlePair, ToggleButton, audio, fmt, type Layout } from "@naskistudios/slot-kit";
import { SFX } from "../resources/sounds";
import BonusBetButton from "./BonusBetButton";
import BuyPopup from "./BuyPopup";

export type UIMode = "idle" | "spinning" | "locked";

const AUTOPLAY_OPTIONS = [10, 20, 30, 50, 100, 250, 500, -1];

/** Faint until hovered: the cheat chip must not draw the eye. */
const RIG_ALPHA = 0.22;

export default class UIView extends PIXI.Container {
  private readonly catcher: PIXI.Graphics;
  /** The fade behind the readouts (replaces the kit's black bar). */
  private readonly fade = new PIXI.Graphics();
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
  private readonly buyButton = new IconButton("buyButton.webp");
  private readonly buyLabel: PIXI.Text;
  private readonly goldenToggle = new BonusBetButton();
  private readonly cheatButton = new PIXI.Container();
  private readonly buyPopup = new BuyPopup();
  private readonly betPopup = new ListPopup("Bet", 4, 700, 700);
  private readonly autoplayPopup = new ListPopup("Autoplay", 3, 500, 700);
  private readonly cheatPopup = new ListPopup("Cheats", 3, 700, 700, 200);
  private readonly errorBox = new PIXI.Container();
  private readonly errorText: PIXI.Text;
  private mode: UIMode = "locked";
  private bonusMode = false;
  private canConfigure = false;
  private errorTimer: gsap.core.Tween | null = null;
  private readonly cheatsEnabled: boolean;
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
    this.addChild(this.catcher, this.fade);

    this.balance = new TextTitlePair("Balance", fmt(0), 30, 20);
    this.win = new TextTitlePair("Win", fmt(0), 30, 20);
    this.addChild(this.balance, this.win);

    // Bet button: sprite + "Bet" title + amount.
    this.betButton = new IconButton("betButton.webp");
    const betStyle: Partial<PIXI.TextStyleOptions> = { fill: 0xffffff, fontWeight: "bold", fontSize: 40, fontFamily: FONTS.ui, stroke: { color: 0x000000, width: 2 } };
    this.betTitle = new PIXI.Text({ text: "Bet", style: betStyle });
    this.betValue = new PIXI.Text({ text: "", style: betStyle });
    this.betValue.anchor.set(0.5);
    this.betValue.y = -8;
    this.betButton.addChild(this.betTitle, this.betValue);
    this.addChild(this.betButton);

    // "BUY BONUS" under the cart, so the button says what it does.
    this.buyLabel = new PIXI.Text({
      text: "BUY\nBONUS",
      style: { fontFamily: FONTS.text, fontSize: 22, fill: 0xfff3e6, align: "center", lineHeight: 21, stroke: { color: 0x2a1405, width: 4, join: "round" } },
    });
    this.buyLabel.anchor.set(0.5, 0);
    this.buyLabel.y = 52;
    this.buyButton.addChild(this.buyLabel);

    this.buildCheatChip();

    this.addChild(this.autoplayButton, this.turboButton, this.soundButton, this.infoButton);
    this.addChild(this.buyButton, this.goldenToggle, this.cheatButton, this.spinButton);
    this.infoButton.scale.set(0.5);
    this.cheatButton.visible = this.cheatsEnabled;
    this.addChild(this.betPopup, this.autoplayPopup, this.cheatPopup, this.buyPopup);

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

  /** A small dark chip with "rig" in it, nearly transparent until hovered. */
  private buildCheatChip(): void {
    const chip = new PIXI.Graphics().roundRect(-34, -16, 68, 32, 16).fill({ color: 0x000000, alpha: 0.6 }).stroke({ width: 1.5, color: 0xffffff, alpha: 0.35 });
    const label = new PIXI.Text({ text: "rig", style: { fontFamily: FONTS.ui, fontSize: 18, fill: 0xffffff, letterSpacing: 1 } });
    label.anchor.set(0.5);
    this.cheatButton.addChild(chip, label);
    this.cheatButton.alpha = RIG_ALPHA;
    this.cheatButton.eventMode = "static";
    this.cheatButton.cursor = "pointer";
    this.cheatButton.on("pointerover", () => {
      if (this.canConfigure) this.cheatButton.alpha = 0.9;
    });
    this.cheatButton.on("pointerout", () => {
      this.cheatButton.alpha = RIG_ALPHA;
    });
  }

  private click(key: string = SFX.button): void {
    audio.play(key);
  }

  private wireButtons(): void {
    this.spinButton.on("press", () => {
      this.click(this.mode === "spinning" ? SFX.stopButton : SFX.button);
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
    this.cheatButton.on("pointertap", () => {
      if (!this.canConfigure) return;
      this.click();
      this.togglePopup(this.cheatPopup);
    });
    this.buyButton.on("press", () => {
      this.click();
      this.togglePopup(this.buyPopup);
    });
    this.goldenToggle.on("toggle", (on: boolean) => {
      this.click(on ? SFX.feature : SFX.button);
      this.closePopups();
      this.emit("goldenBetChanged", on);
    });
    this.buyPopup.on("select", (mode: string) => {
      this.click(SFX.feature);
      this.buyPopup.hide();
      this.emit("buySelected", mode);
    });
    this.turboButton.on("toggle", (on: boolean) => {
      this.click(on ? SFX.feature : SFX.button);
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
      this.click(SFX.feature);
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

  private togglePopup(popup: { isOpen: boolean; show(): void }): void {
    const open = popup.isOpen;
    this.closePopups();
    if (!open) popup.show();
  }

  closePopups(): void {
    this.betPopup.hide();
    this.autoplayPopup.hide();
    this.cheatPopup.hide();
    this.buyPopup.hide();
  }

  get hasOpenPopup(): boolean {
    return this.betPopup.isOpen || this.autoplayPopup.isOpen || this.cheatPopup.isOpen || this.buyPopup.isOpen;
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

  /** `buyOptions`: the Bonus Buy choices (label + the mode sent with the spin). */
  setup(bets: number[], bet: number, cheats: string[], buyOptions: { label: string; value: string }[]): void {
    this.buyPopup.setOptions(buyOptions);
    this.betPopup.setItems(bets.map((b) => ({ label: fmt(b), value: b })), bet);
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

  /** During a bonus the bet / autoplay / buy / bonus-bet / cheat controls are hidden. */
  setBonusMode(on: boolean): void {
    this.bonusMode = on;
    this.refreshSideButtons(this.mode === "idle");
  }

  private refreshSideButtons(idle: boolean): void {
    const canConfigure = idle && !this.bonusMode;
    this.canConfigure = canConfigure;
    this.betButton.setEnabled(canConfigure);
    this.autoplayButton.setEnabled(canConfigure);
    this.buyButton.setEnabled(canConfigure);
    this.buyLabel.alpha = canConfigure ? 1 : 0.4;
    this.goldenToggle.setEnabled(canConfigure);
    this.betButton.visible = !this.bonusMode;
    this.autoplayButton.visible = !this.bonusMode;
    this.buyButton.visible = !this.bonusMode;
    this.goldenToggle.visible = !this.bonusMode;
    this.cheatButton.visible = this.cheatsEnabled && this.hasCheats && !this.bonusMode;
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

  /** Price tags: what a Bonus Bet spin and a Bonus Buy cost at the current bet. */
  setCosts(goldenCost: number, buyCost: number): void {
    this.goldenToggle.setPrice(fmt(goldenCost));
    this.buyPopup.setPrice(fmt(buyCost));
  }

  setGoldenBet(on: boolean): void {
    this.goldenToggle.setValue(on);
  }

  /** How many times likelier a bonus is with Bonus Bet on (/init `bonusBet.bonusChanceMultiplier`). */
  setBonusBetChance(times: number | undefined): void {
    this.goldenToggle.setChance(times ? Math.round(times * 10) / 10 : null);
  }

  setAutoplayCount(count: number | null): void {
    this.spinButton.setCount(count);
  }

  setTurbo(on: boolean): void {
    this.turboButton.setValue(on);
  }

  /** Show the banner; with `seconds` it hides itself again. */
  showError(message: string, seconds?: number): void {
    this.errorTimer?.kill();
    this.errorTimer = null;
    this.errorText.text = message;
    this.errorBox.visible = true;
    if (seconds) this.errorTimer = gsap.delayedCall(seconds, () => this.hideError());
  }

  hideError(): void {
    this.errorTimer?.kill();
    this.errorTimer = null;
    this.errorBox.visible = false;
  }

  // ── layout (positions tuned to the bar art) ───────────────────────────────

  /** A vertical fade from transparent (at `top`) to `alpha` black (at `bottom`), full width. */
  private drawFade(l: Layout, top: number, bottom: number, alpha: number): void {
    const w = l.halfWidth * 2 + 8;
    this.fade
      .clear()
      .rect(-w / 2, top, w, bottom - top)
      .fill(
        new PIXI.FillGradient({
          type: "linear",
          start: { x: 0, y: 0 },
          end: { x: 0, y: 1 },
          textureSpace: "local",
          colorStops: [
            { offset: 0, color: "rgba(10,2,14,0)" },
            { offset: 0.55, color: `rgba(10,2,14,${alpha * 0.6})` },
            { offset: 1, color: `rgba(10,2,14,${alpha})` },
          ],
        }),
      );
  }

  layout(l: Layout): void {
    this.portrait = l.portrait;
    this.balance.setPortrait(l.portrait);
    this.win.setPortrait(l.portrait);
    this.errorBox.position.set(0, l.portrait ? -700 : -380);
    this.buyPopup.layout(l);
    // the cheat chip: the top-left corner, out of the way
    this.cheatButton.position.set(-l.halfWidth + 52, -l.halfHeight + 30);

    if (l.portrait) {
      this.drawFade(l, 560, l.halfHeight + 4, 0.78);
      this.balance.setFontSize(40);
      this.balance.scale.set(1);
      this.balance.position.set(-320, 912);
      this.win.setFontSize(40);
      this.win.scale.set(1);
      this.win.position.set(0, 912);
      this.betButton.scale.set(1);
      this.betButton.position.set(350, 912);
      this.betTitle.position.set(-this.betTitle.width / 2, -this.betButton.iconHeight / 2 - this.betTitle.height - 4);
      // Row 1: sound · autoplay · SPIN · buy · turbo, evenly spaced about the spin button.
      const y = 610;
      this.soundButton.scale.set(1.9);
      this.soundButton.position.set(-400, y);
      this.autoplayButton.scale.set(1.9);
      this.autoplayButton.position.set(-235, y);
      this.spinButton.scale.set(1.4);
      this.spinButton.position.set(0, y);
      this.buyButton.scale.set(1.2);
      this.buyButton.position.set(235, y);
      this.buyLabel.visible = false; // no room under it in portrait
      this.turboButton.scale.set(1.9);
      this.turboButton.position.set(400, y);
      // Row 2, under the side buttons: info on the left, Bonus Bet on the right.
      const y2 = 752;
      this.infoButton.scale.set(0.42);
      this.infoButton.position.set(-318, y2);
      this.goldenToggle.setBaseScale(1);
      this.goldenToggle.position.set(300, y2);
      this.cheatButton.scale.set(1.4);
      for (const p of [this.betPopup, this.autoplayPopup, this.cheatPopup]) p.scale.set(1.3);
    } else {
      const k = Math.max(1.7 / l.ratio, 1) * 1.1;
      this.drawFade(l, 360, l.halfHeight + 4, 0.7);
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
      this.buyButton.scale.set(1);
      this.buyButton.position.set(900 / k, 246);
      this.buyLabel.visible = true;
      this.goldenToggle.setBaseScale(0.95);
      // keep its right edge on screen on narrower landscape windows
      this.goldenToggle.position.set(Math.min(900 / k - 10, l.halfWidth - 20 - 150 * 0.95), 100);
      this.cheatButton.scale.set(1);
      this.infoButton.scale.set(0.32);
      this.infoButton.position.set(-890 / k, 450);
      for (const p of [this.betPopup, this.autoplayPopup, this.cheatPopup]) p.scale.set(1);
    }
  }

  get isPortrait(): boolean {
    return this.portrait;
  }
}
