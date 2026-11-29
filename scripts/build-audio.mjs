/**
 * Builds the game's audiosprite from every .wav in art/audio/ into ONE mp3 + a Howler-format JSON
 * (the same output as the `audiosprite --format howler2` builds of the other games):
 *
 *   art/audio/*.wav  →  public/assets/audio/audioSprite.mp3
 *                       public/assets/audio/audioSprite.json   { src: ["audioSprite.mp3"], sprite: { key: [offsetMs, durationMs, loop?] } }
 *
 * Sprite key = file name without .wav (musicMain.wav → "musicMain"). Each clip starts on a 250 ms
 * boundary after the previous one plus GAP_S of silence, so regions never bleed into each other.
 * Keys listed in LOOPS get the loop flag. The client loads it with `audio.loadSprite("audioSprite.json")`.
 *
 * Calls ffmpeg directly (FFMPEG=path, else `ffmpeg` on PATH) — no npm dependency.
 * Usage: node scripts/build-audio.mjs   (or `npm run audio`)
 */
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const SRC_DIR = "art/audio";
const OUT_DIR = "public/assets/audio";
const OUT = path.join(OUT_DIR, "audioSprite");
const GAP_S = 0.25;
const LOOPS = new Set(["musicMain", "musicBonus"]);
const FFMPEG = process.env.FFMPEG || "ffmpeg";

/** Duration of an audio file in seconds (from ffmpeg's own probe line). */
function duration(file) {
  const r = spawnSync(FFMPEG, ["-hide_banner", "-i", file], { encoding: "utf8" });
  const m = /Duration: (\d+):(\d+):([\d.]+)/.exec(r.stderr || "");
  if (!m) throw new Error(`cannot read the duration of ${file}`);
  return +m[1] * 3600 + +m[2] * 60 + +m[3];
}

const wavs = fs
  .readdirSync(SRC_DIR)
  .filter((f) => f.toLowerCase().endsWith(".wav"))
  .sort()
  .map((f) => path.join(SRC_DIR, f));
if (!wavs.length) {
  console.error(`No .wav files in ${SRC_DIR}/`);
  process.exit(1);
}

// Lay the clips out: every clip gets a slot (its length + gap, rounded up to 250 ms).
const sprite = {};
const slots = [];
let at = 0;
for (const w of wavs) {
  const key = path.basename(w, path.extname(w));
  const d = duration(w);
  const slot = Math.ceil((d + GAP_S) * 4) / 4;
  sprite[key] = [Math.round(at * 1000), +(d * 1000).toFixed(3), ...(LOOPS.has(key) ? [true] : [])];
  slots.push(slot);
  at += slot;
}

// One ffmpeg pass: normalise each clip to 44.1 kHz stereo, pad it to its slot, concatenate, encode mp3.
const inputs = wavs.flatMap((w) => ["-i", w]);
const chains = wavs.map((_, i) => `[${i}:a]aformat=sample_rates=44100:channel_layouts=stereo,apad=whole_dur=${slots[i]}[a${i}]`);
const filter = `${chains.join(";")};${wavs.map((_, i) => `[a${i}]`).join("")}concat=n=${wavs.length}:v=0:a=1[out]`;
fs.mkdirSync(OUT_DIR, { recursive: true });
execFileSync(FFMPEG, ["-hide_banner", "-loglevel", "error", "-y", ...inputs, "-filter_complex", filter, "-map", "[out]", "-c:a", "libmp3lame", "-b:a", "128k", `${OUT}.mp3`], { stdio: "inherit" });

fs.writeFileSync(`${OUT}.json`, JSON.stringify({ src: ["audioSprite.mp3"], sprite }, null, 2));
console.log(`✓ ${OUT}.mp3 (${at.toFixed(2)} s)`);
console.log(`✓ ${OUT}.json — ${Object.keys(sprite).join(", ")}`);
