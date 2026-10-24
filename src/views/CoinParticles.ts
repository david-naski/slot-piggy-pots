/** CoinParticles — a small fountain of animated coins for the big-win tiers (ticker driven, no intervals). */
import * as PIXI from "pixi.js";
import { frames } from "../assets/assets";

const SPREAD_X = 10;
const LAUNCH_Y = 15;
const GRAVITY = 0.2;
const LIFE_FRAMES = 300;

class Coin extends PIXI.Container {
  readonly sprite: PIXI.AnimatedSprite;
  vx = 0;
  vy = 0;
  life = 0;
  active = false;

  constructor(textures: PIXI.Texture[]) {
    super();
    this.sprite = new PIXI.AnimatedSprite(textures);
    this.sprite.anchor.set(0.5);
    this.sprite.animationSpeed = 0.3;
    this.addChild(this.sprite);
    this.visible = false;
  }

  launch(x: number, y: number): void {
    this.position.set(x + Math.random() * 400 - 200, y);
    this.vx = Math.random() * SPREAD_X - SPREAD_X / 2;
    this.vy = -Math.random() * LAUNCH_Y;
    this.sprite.scale.set(0.5 + Math.random() * 0.5);
    this.life = LIFE_FRAMES;
    this.active = true;
    this.visible = true;
    this.sprite.gotoAndPlay(Math.floor(Math.random() * 10));
  }

  tick(dt: number): void {
    if (!this.active) return;
    this.vy += GRAVITY * dt;
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    this.angle += dt;
    this.life -= dt;
    if (this.life <= 0) {
      this.active = false;
      this.sprite.stop();
      this.visible = false;
    }
  }
}

export default class CoinParticles extends PIXI.Container {
  private coins: Coin[];
  private emitting = false;
  private emitAt = { x: 0, y: 0 };
  private intervalFrames = 6;
  private accumulator = 0;

  constructor(maxParticles = 100) {
    super();
    const textures = frames("coin", "coin");
    this.coins = Array.from({ length: maxParticles }, () => new Coin(textures));
    for (const c of this.coins) this.addChild(c);
    PIXI.Ticker.shared.add(this.update, this);
  }

  /** Emit one coin every `intervalMs` from (x, y). */
  start(x: number, y: number, intervalMs = 100): void {
    this.emitAt = { x, y };
    this.intervalFrames = (intervalMs / 1000) * 60;
    this.accumulator = 0;
    this.emitting = true;
  }

  stop(): void {
    this.emitting = false;
  }

  private update = (ticker: PIXI.Ticker): void => {
    const dt = ticker.deltaTime;
    if (this.emitting) {
      this.accumulator += dt;
      while (this.accumulator >= this.intervalFrames) {
        this.accumulator -= this.intervalFrames;
        this.coins.find((c) => !c.active)?.launch(this.emitAt.x, this.emitAt.y);
      }
    }
    for (const c of this.coins) c.tick(dt);
  };

  override destroy(options?: PIXI.DestroyOptions): void {
    PIXI.Ticker.shared.remove(this.update, this);
    super.destroy(options);
  }
}
