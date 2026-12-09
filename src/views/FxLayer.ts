/**
 * FxLayer — screen-space effects that travel BETWEEN views (a coin's comet to
 * the chest, a scatter's comet to its pot). Sits above the panel and the pots;
 * callers pass global positions, so it never needs to know who owns them.
 */
import * as PIXI from "pixi.js";
import gsap from "gsap";
import { Pool } from "../util/Pool";

const COMET_S = 0.62;
const COMET_QUICK_S = 0.26;
/** How far the comet's arc bows sideways, as a share of the flight distance. */
const COMET_BOW = 0.28;
/** Stage units of flight per sparkle left behind. */
const SPARKLE_EVERY = 9;
const BURST_SPARKS = 30;

const rand = (a: number, b: number): number => a + Math.random() * (b - a);

/** A soft round glow and a four-point star, drawn once. */
function makeTextures(): { glow: PIXI.Texture; star: PIXI.Texture } {
  const glow = document.createElement("canvas");
  glow.width = glow.height = 64;
  const g = glow.getContext("2d")!;
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, "rgba(255,255,255,1)");
  grad.addColorStop(0.35, "rgba(255,255,255,0.55)");
  grad.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);

  const star = document.createElement("canvas");
  star.width = star.height = 64;
  const s = star.getContext("2d")!;
  s.translate(32, 32);
  s.fillStyle = "#fff";
  s.beginPath();
  for (let i = 0; i < 8; i++) {
    const r = i % 2 ? 5 : 31;
    const a = (i * Math.PI) / 4;
    s.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  s.closePath();
  s.fill();
  return { glow: PIXI.Texture.from(glow), star: PIXI.Texture.from(star) };
}

/** `color` washed towards white by `t`. */
function lighten(color: number, t: number): number {
  const mix = (c: number): number => Math.round(c + (255 - c) * t);
  return (mix((color >> 16) & 255) << 16) | (mix((color >> 8) & 255) << 8) | mix(color & 255);
}

export default class FxLayer extends PIXI.Container {
  private tex: { glow: PIXI.Texture; star: PIXI.Texture } | null = null;
  private readonly sparks = new Pool<PIXI.Sprite>(
    () => {
      const s = new PIXI.Sprite();
      s.anchor.set(0.5);
      s.blendMode = "add";
      return s;
    },
    (s) => {
      gsap.killTweensOf(s);
      gsap.killTweensOf(s.scale);
      s.alpha = 1;
      s.rotation = 0;
    },
    40,
  );

  /** `solid`: drawn in its own colour instead of added as light, so it stays coloured over a bright scene. */
  private spark(kind: "glow" | "star", x: number, y: number, tint: number, scale: number, solid = false): PIXI.Sprite {
    this.tex ??= makeTextures();
    const s = this.sparks.acquire();
    s.blendMode = solid ? "normal" : "add";
    s.texture = this.tex[kind];
    s.tint = tint;
    s.position.set(x, y);
    s.scale.set(scale);
    this.addChild(s);
    return s;
  }

  private retire(s: PIXI.Sprite): void {
    this.removeChild(s);
    this.sparks.release(s);
  }

  /** A sparkle that drifts off and fades. */
  private shed(x: number, y: number, tint: number, dx: number, dy: number, life: number, scale: number): void {
    const star = Math.random() < 0.4;
    const solid = Math.random() < 0.5;
    const s = this.spark(star ? "star" : "glow", x, y, solid ? tint : lighten(tint, rand(0.2, 0.7)), scale, solid);
    if (star) s.rotation = rand(0, Math.PI);
    gsap.to(s, { x: x + dx, y: y + dy, alpha: 0, rotation: s.rotation + rand(-1.5, 1.5), duration: life, ease: "power1.out", onComplete: () => this.retire(s) });
    gsap.to(s.scale, { x: 0, y: 0, duration: life, ease: "power2.in" });
  }

  /**
   * A comet in `tint` arcs from one global point to another, shedding sparkles, and
   * bursts at the target. Resolves when it HITS; the burst plays on after.
   */
  comet(from: PIXI.PointData, to: PIXI.PointData, tint: number, quick = false, size = 1): Promise<void> {
    const a = this.toLocal(from);
    const b = this.toLocal(to);
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const dist = Math.hypot(dx, dy);
    // The arc bows away from the screen centre so neighbouring flights fan out.
    const side = a.x + dx / 2 < 0 ? -1 : 1;
    const cx = a.x + dx / 2 + (-dy / (dist || 1)) * dist * COMET_BOW * side;
    const cy = a.y + dy / 2 + (dx / (dist || 1)) * dist * COMET_BOW * side - dist * 0.12;

    const halo = this.spark("glow", a.x, a.y, tint, 3.4 * size, true);
    const core = this.spark("glow", a.x, a.y, lighten(tint, 0.75), 0.9 * size);
    const flare = this.spark("star", a.x, a.y, lighten(tint, 0.4), 1.7 * size);
    const head = [halo, core, flare];
    // The scatter lets go of it with a small pop.
    for (let i = 0; i < 10; i++) {
      const ang = rand(0, Math.PI * 2);
      const r = rand(30, 70);
      this.shed(a.x, a.y, tint, Math.cos(ang) * r, Math.sin(ang) * r, rand(0.3, 0.55), rand(0.3, 0.6));
    }

    const state = { t: 0 };
    let last = { x: a.x, y: a.y };
    let owed = 0;
    return new Promise((resolve) => {
      gsap.to(state, {
        t: 1,
        duration: quick ? COMET_QUICK_S : COMET_S,
        ease: "power2.in",
        onUpdate: () => {
          const t = state.t;
          const u = 1 - t;
          const x = u * u * a.x + 2 * u * t * cx + t * t * b.x;
          const y = u * u * a.y + 2 * u * t * cy + t * t * b.y;
          for (const s of head) s.position.set(x, y);
          flare.rotation += 0.25;
          // Sparkles are laid along the stretch flown since the last frame, so the trail has no gaps at a low frame rate.
          const flown = Math.hypot(x - last.x, y - last.y);
          for (owed += flown; owed >= SPARKLE_EVERY; owed -= SPARKLE_EVERY) {
            const k = flown ? 1 - owed / flown : 1;
            const px = last.x + (x - last.x) * Math.max(0, k);
            const py = last.y + (y - last.y) * Math.max(0, k);
            this.shed(px + rand(-10, 10), py + rand(-10, 10), tint, rand(-26, 26), rand(-10, 46), rand(0.4, 0.9), rand(0.3, 0.8) * size);
          }
          last = { x, y };
        },
        onComplete: () => {
          for (const s of head) this.retire(s);
          this.burst(b.x, b.y, tint, size);
          resolve();
        },
      });
    });
  }

  /** The celebration where a comet lands: a flash and a shower of sparks. */
  private burst(x: number, y: number, tint: number, size: number): void {
    const wash = this.spark("glow", x, y, tint, 1, true);
    gsap.to(wash.scale, { x: 9 * size, y: 9 * size, duration: 0.55, ease: "power2.out" });
    gsap.to(wash, { alpha: 0, duration: 0.55, ease: "power1.in", onComplete: () => this.retire(wash) });
    const flash = this.spark("glow", x, y, lighten(tint, 0.6), 1);
    gsap.to(flash.scale, { x: 5 * size, y: 5 * size, duration: 0.45, ease: "power2.out" });
    gsap.to(flash, { alpha: 0, duration: 0.45, ease: "power1.in", onComplete: () => this.retire(flash) });

    for (let i = 0; i < BURST_SPARKS * size; i++) {
      const ang = rand(0, Math.PI * 2);
      const r = rand(60, 190) * size;
      const star = i % 3 === 0;
      const solid = i % 2 === 0;
      const s = this.spark(star ? "star" : "glow", x, y, solid ? tint : lighten(tint, rand(0.3, 0.8)), rand(0.4, star ? 1.2 : 0.9) * size, solid);
      const life = rand(0.55, 1.05);
      // Out fast, then a slow fall, like confetti.
      gsap.to(s, { x: x + Math.cos(ang) * r, duration: life, ease: "power3.out" });
      gsap.to(s, { y: y + Math.sin(ang) * r + rand(30, 90), duration: life, ease: "power2.out" });
      gsap.to(s, { alpha: 0, rotation: rand(-3, 3), duration: life * 0.5, delay: life * 0.5, onComplete: () => this.retire(s) });
      gsap.to(s.scale, { x: 0.1, y: 0.1, duration: life, ease: "power2.in" });
    }
  }
}
