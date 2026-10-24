/**
 * ListPopup — a titled grid of UIButtons (bets, autoplay counts, cheats).
 * Its backdrop is interactive so taps inside never reach the screen catcher;
 * UIView closes it on an outside tap. Emits "select" with the item's value.
 */
import * as PIXI from "pixi.js";
import { FONTS } from "../assets/assets";
import UIButton from "./UIButton";

export interface ListItem<T> {
  label: string;
  value: T;
}

export default class ListPopup<T> extends PIXI.Container {
  private buttons: UIButton<T>[] = [];
  private selectedValue: T | null = null;

  constructor(
    title: string,
    private readonly columns: number,
    width: number,
    height: number,
    private readonly buttonWidth = UIButton.WIDTH,
  ) {
    super();
    const bg = new PIXI.Graphics().roundRect(-width / 2, -height / 2, width, height, 20).fill(0x000000);
    bg.alpha = 0.85;
    bg.eventMode = "static";
    this.addChild(bg);
    const t = new PIXI.Text({
      text: title,
      style: { fill: 0xff8531, fontWeight: "bold", fontSize: 30, fontFamily: FONTS.ui },
    });
    t.anchor.set(0.5);
    t.y = -height / 2 + 50;
    this.addChild(t);
    this.visible = false;
  }

  setItems(items: ListItem<T>[], selected: T | null = null): void {
    for (const b of this.buttons) this.removeChild(b);
    this.buttons = [];
    this.selectedValue = selected;

    const rows = Math.ceil(items.length / this.columns);
    const padding = 20;
    const bw = this.buttonWidth;
    const bh = UIButton.HEIGHT;
    const totalW = this.columns * bw + (this.columns - 1) * padding;
    const totalH = rows * bh + (rows - 1) * padding;
    const startX = -totalW / 2 + bw / 2;
    const startY = -totalH / 2 + 50;

    items.forEach((item, i) => {
      const col = i % this.columns;
      const row = Math.floor(i / this.columns);
      const b = new UIButton<T>(item.label, item.value, bw, bh);
      b.position.set(startX + col * (bw + padding), startY + row * (bh + padding));
      b.selected = selected !== null && item.value === selected;
      b.on("select", () => {
        this.select(item.value);
        this.emit("select", item.value);
      });
      this.addChild(b);
      this.buttons.push(b);
    });
  }

  select(value: T | null): void {
    this.selectedValue = value;
    for (const b of this.buttons) b.selected = value !== null && b.value === value;
  }

  get selected(): T | null {
    return this.selectedValue;
  }

  show(): void {
    this.visible = true;
  }

  hide(): void {
    this.visible = false;
  }

  get isOpen(): boolean {
    return this.visible;
  }
}
