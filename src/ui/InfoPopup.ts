/**
 * InfoPopup — the HTML paytable / features / rules / history overlay (this
 * game's own, replacing the kit's plain black box). One instance;
 * `show(content)` mounts fresh content (so the paytable always reflects the
 * current bet). The backdrop, the close button and Escape close it and fire
 * `onClosed`. Sized to the window: wide in landscape, nearly full screen in
 * portrait (the `pp-narrow` class switches the page layouts).
 */
import { h, injectInfoStyle } from "./infoStyle";

export default class InfoPopup {
  private readonly panel: HTMLElement;
  private readonly inner: HTMLElement;
  private readonly backdrop: HTMLElement;
  onClosed: (() => void) | null = null;

  constructor() {
    injectInfoStyle();
    this.backdrop = h("div", "pp-backdrop");
    this.backdrop.addEventListener("click", () => this.hide());
    this.panel = h("div", "pp-panel");
    this.panel.id = "info-popup";
    this.inner = h("div", "pp-inner");
    this.panel.append(this.inner);
    // A click inside never reaches the backdrop.
    this.panel.addEventListener("click", (e) => e.stopPropagation());
    document.body.append(this.backdrop, this.panel);
    window.addEventListener("resize", () => this.resize());
    window.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && this.isOpen) this.hide();
    });
    this.resize();
  }

  private resize(): void {
    const portrait = window.innerWidth < window.innerHeight * 1.4;
    const s = this.panel.style;
    if (portrait) {
      s.width = "min(94vw, 720px)";
      s.height = "min(90dvh, 1100px)";
      s.fontSize = "clamp(12px, 3.4vw, 19px)";
    } else {
      s.width = "min(92vw, 1180px)";
      s.height = "min(88dvh, 820px)";
      s.fontSize = "clamp(12px, 1.9vh, 19px)";
    }
    this.panel.classList.toggle("pp-narrow", portrait);
  }

  show(content: HTMLElement): void {
    this.inner.replaceChildren(content);
    if (!this.isOpen) {
      this.panel.classList.add("pp-open");
      this.backdrop.style.display = "block";
    }
  }

  hide(): void {
    if (!this.isOpen) return;
    this.panel.classList.remove("pp-open");
    this.backdrop.style.display = "none";
    this.onClosed?.();
  }

  get isOpen(): boolean {
    return this.panel.classList.contains("pp-open");
  }
}
