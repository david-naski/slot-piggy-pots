/**
 * InfoPopup — the HTML rules/paytable overlay. One instance; `show(content)`
 * mounts fresh content (so the paytable always reflects the current bet),
 * a click on the backdrop closes it and fires `onClosed`.
 */
const LANDSCAPE_MAX_PX = "750px";
const PORTRAIT_MAX_PX = "350px";

export default class InfoPopup {
  private panel: HTMLDivElement;
  private backdrop: HTMLDivElement;
  onClosed: (() => void) | null = null;

  constructor() {
    this.backdrop = document.createElement("div");
    Object.assign(this.backdrop.style, {
      display: "none",
      position: "fixed",
      inset: "0",
      background: "rgba(0,0,0,0.35)",
      zIndex: "9997",
    });
    this.backdrop.addEventListener("click", () => this.hide());

    this.panel = document.createElement("div");
    this.panel.id = "info-popup";
    Object.assign(this.panel.style, {
      display: "none",
      position: "fixed",
      top: "50%",
      left: "50%",
      transform: "translate(-50%, -50%)",
      background: "rgba(0, 0, 0, 0.9)",
      borderRadius: "20px",
      zIndex: "9998",
      fontFamily: "Arial, sans-serif",
      fontWeight: "bold",
      color: "white",
      overflow: "hidden",
    });
    document.body.append(this.backdrop, this.panel);
    window.addEventListener("resize", () => this.resize());
    this.resize();
  }

  private resize(): void {
    const portrait = window.innerWidth < window.innerHeight;
    const max = portrait ? PORTRAIT_MAX_PX : LANDSCAPE_MAX_PX;
    const preferred = portrait ? "80vw" : "60vh";
    this.panel.style.width = `clamp(100px, ${preferred}, ${max})`;
    this.panel.style.height = `clamp(100px, ${portrait ? "60vh" : "60vh"}, ${max})`;
    this.panel.style.fontSize = `clamp(0.6rem, ${portrait ? "2vh" : "3vh"}, ${portrait ? "1.25rem" : "3rem"})`;
  }

  show(content: HTMLElement): void {
    this.panel.replaceChildren(content);
    this.panel.style.display = "block";
    this.backdrop.style.display = "block";
  }

  hide(): void {
    if (this.panel.style.display === "none") return;
    this.panel.style.display = "none";
    this.backdrop.style.display = "none";
    this.onClosed?.();
  }

  get isOpen(): boolean {
    return this.panel.style.display !== "none";
  }
}
