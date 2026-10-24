/**
 * AudioManager — a compact wrapper over @pixi/sound.
 *
 *  - `load(defs, progress)` preloads a catalog (files under assets/audio).
 *  - `play(key)` returns a `SoundHandle` for the one instance it started
 *    (loops and long cues are stopped through their handle).
 *  - `setMusic(key | null)` crossfades the looping background layer.
 *  - `duckMusic()/unduckMusic()` lower the music under win presentations.
 *  - User mute + tab-hidden mute compose into one master mute.
 *
 * Every fade rides gsap so it pauses with the rest of the game.
 */
import gsap from "gsap";
import { sound, type Sound, type IMediaInstance } from "@pixi/sound";
import type { MusicKey, SoundDef } from "./sounds";

const BASE = `${import.meta.env.BASE_URL}assets/audio/`;
const MUSIC_FADE_S = 0.6;
const DUCK_LEVEL = 0.25;

export interface SoundHandle {
  readonly key: string;
  stop(): void;
  /** Fade this instance to `volume` (0..1) over `seconds`. */
  fadeTo(volume: number, seconds?: number): void;
}

const NOOP_HANDLE: SoundHandle = { key: "", stop() {}, fadeTo() {} };

export class AudioManager {
  private defs = new Map<string, SoundDef>();
  private userMuted = false;
  private tabHidden = false;
  private music: { key: MusicKey; instance: IMediaInstance; base: number } | null = null;
  private ducked = false;

  constructor() {
    document.addEventListener("visibilitychange", () => {
      this.tabHidden = document.hidden;
      this.applyMute();
    });
  }

  async load(defs: SoundDef[], onProgress?: (p: number) => void): Promise<void> {
    let done = 0;
    await Promise.all(
      defs.map(
        (def) =>
          new Promise<void>((resolve) => {
            this.defs.set(def.key, def);
            if (sound.exists(def.key)) {
              done++;
              onProgress?.(done / defs.length);
              resolve();
              return;
            }
            sound.add(def.key, {
              url: `${BASE}${def.file}`,
              preload: true,
              loop: def.loop ?? false,
              volume: def.volume ?? 1,
              loaded: (err) => {
                if (err) console.warn(`[audio] failed to load ${def.file}`, err);
                done++;
                onProgress?.(done / defs.length);
                resolve(); // a missing sound never blocks the game
              },
            });
          }),
      ),
    );
  }

  /** Start one instance of `key`. Unknown/unloaded keys return a no-op handle. */
  play(key: string, opts: { loop?: boolean; volume?: number } = {}): SoundHandle {
    const s = this.find(key);
    if (!s) return NOOP_HANDLE;
    const def = this.defs.get(key);
    const base = opts.volume ?? def?.volume ?? 1;
    const started = s.play({ loop: opts.loop ?? def?.loop ?? false, volume: base });
    if (started instanceof Promise) {
      // Not decoded yet (should not happen after load()); let it play, nothing to hand back.
      return NOOP_HANDLE;
    }
    return this.handle(key, started);
  }

  stopAll(key: string): void {
    if (sound.exists(key)) sound.stop(key);
  }

  /** Crossfade the music layer to `key` (null = fade out). Idempotent for the same key. */
  setMusic(key: MusicKey | null, fadeSeconds = MUSIC_FADE_S): void {
    if ((this.music?.key ?? null) === key) return;
    const old = this.music;
    this.music = null;
    if (old) {
      const inst = old.instance;
      gsap.killTweensOf(inst);
      gsap.to(inst, { volume: 0, duration: fadeSeconds, onComplete: () => inst.stop() });
    }
    if (!key) return;
    const s = this.find(key);
    if (!s) return;
    const base = this.defs.get(key)?.volume ?? 1;
    const started = s.play({ loop: true, volume: 0 });
    if (started instanceof Promise) return;
    this.music = { key, instance: started, base };
    gsap.to(started, { volume: this.ducked ? base * DUCK_LEVEL : base, duration: fadeSeconds });
  }

  get currentMusic(): MusicKey | null {
    return this.music?.key ?? null;
  }

  duckMusic(): void {
    this.ducked = true;
    if (this.music) gsap.to(this.music.instance, { volume: this.music.base * DUCK_LEVEL, duration: 0.3 });
  }

  unduckMusic(): void {
    this.ducked = false;
    if (this.music) gsap.to(this.music.instance, { volume: this.music.base, duration: 0.6 });
  }

  setMuted(muted: boolean): void {
    this.userMuted = muted;
    this.applyMute();
  }

  get muted(): boolean {
    return this.userMuted;
  }

  private applyMute(): void {
    if (this.userMuted || this.tabHidden) sound.muteAll();
    else sound.unmuteAll();
  }

  private find(key: string): Sound | null {
    if (!sound.exists(key)) {
      console.warn(`[audio] "${key}" is not loaded`);
      return null;
    }
    const s = sound.find(key);
    return s.isLoaded ? s : null;
  }

  private handle(key: string, instance: IMediaInstance): SoundHandle {
    return {
      key,
      stop: () => {
        gsap.killTweensOf(instance);
        instance.stop();
      },
      fadeTo: (volume, seconds = 0.25) => {
        gsap.to(instance, { volume, duration: seconds });
      },
    };
  }
}

/** The one audio manager; views import it directly, states reach it via `ctx.audio`. */
export const audio = new AudioManager();
