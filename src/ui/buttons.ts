/**
 * Small sprite buttons for the control bar.
 *  - IconButton: one texture, "press" event, enable()/disable() dims it.
 *  - ToggleButton: two textures (off/on), "toggle" event with the new value.
 *  - SpinButton: spin/stop textures + an autoplay count label; emits "press".
 */
import * as PIXI from "pixi.js";
import { FONTS, tex } from "../assets/assets";

export class IconButton extends PIXI.Container {
  protected sprite: PIXI.Sprite;
  private enabled = true;

  constructor(frame: string) {
    super();
    this.sprite = new PIXI.Sprite(tex("ui", frame));
    this.sprite.anchor.set(0.5);
    this.addChild(this.sprite);
    this.eventMode = "static";
    this.cursor = "pointer";
    this.on("pointertap", () => {
      if (this.enabled) this.emit("press");
    });
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    this.sprite.alpha = enabled ? 1 : 0.4;
    this.cursor = enabled ? "pointer" : "default";
  }

  get isEnabled(): boolean {
    return this.enabled;
  }

  setTexture(frame: string): void {
    this.sprite.texture = tex("ui", frame);
  }

  /** Size of the icon art alone (excluding any labels added by subclasses), in local units. */
  get iconWidth(): number {
    return this.sprite.width;
  }

  get iconHeight(): number {
    return this.sprite.height;
  }
}

export class ToggleButton extends IconButton {
  private isOn = false;

  constructor(
    private readonly offFrame: string,
    private readonly onFrame: string,
    initial = false,
  ) {
    super(initial ? onFrame : offFrame);
    this.isOn = initial;
    this.on("press", () => this.setValue(!this.isOn, true));
  }

  setValue(value: boolean, emit = false): void {
    this.isOn = value;
    this.setTexture(value ? this.onFrame : this.offFrame);
    if (emit) this.emit("toggle", value);
  }

  get value(): boolean {
    return this.isOn;
  }
}

export class SpinButton extends IconButton {
  private countLabel: PIXI.Text;

  constructor() {
    super("spinButton.webp");
    this.countLabel = new PIXI.Text({
      text: "",
      style: { fill: 0xffffff, fontSize: 30, fontWeight: "bold", fontFamily: FONTS.ui, align: "center" },
    });
    this.countLabel.anchor.set(0.5);
    this.countLabel.visible = false;
    this.addChild(this.countLabel);
  }

  /** Show the stop icon (spinning / autoplay running) or the spin icon. */
  setStopIcon(stop: boolean): void {
    this.setTexture(stop ? "stopButton.webp" : "spinButton.webp");
    this.countLabel.style.fill = stop ? 0xff8531 : 0xffffff;
  }

  /** Autoplay count on the button (null hides it, -1 shows ∞). */
  setCount(count: number | null): void {
    this.countLabel.visible = count !== null;
    if (count !== null) this.countLabel.text = count < 0 ? "∞" : String(count);
  }
}
