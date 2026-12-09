/**
 * Builds the Pixi spritesheets from their source images with sharp:
 *
 *   src/assets/<sheet>/**  →  public/assets/atlas/<sheet>.{webp,json}   (+ <sheet>-1, -2 … pages when it needs more than one)
 *
 * One sheet per folder of src/assets. Frame key = the file's path inside its sheet folder with a
 * `.png` extension dropped ("stage/bonus/collect/title.png" → "bonus/collect/title"); any other image
 * (.webp, .jpg) keeps its full file name as key ("ui/bottomBar.webp" → "bottomBar.webp", what the
 * slot-kit control bar asks for). Transparent margins are trimmed off the sheet and kept in the frame
 * data, so a frame draws at its full source size. Sources are never scaled.
 *
 * Usage: node scripts/build-atlas.mjs [sheet …]   (or `npm run atlas`)
 */
import sharp from "sharp";
import fs from "node:fs";
import path from "node:path";
import { packInto, packSmallest } from "./lib/maxrects.mjs";

const SRC_DIR = "src/assets";
const OUT_DIR = "public/assets/atlas";
const PADDING = 4;
const MAX = 4096;
const IMAGE = /\.(png|webp|jpe?g)$/i;

function listImages(dir, rel = "") {
  return fs
    .readdirSync(path.join(dir, rel), { withFileTypes: true })
    .flatMap((e) => {
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) return listImages(dir, r);
      return IMAGE.test(e.name) ? [r] : [];
    })
    .sort();
}

async function loadSprite(file, key) {
  const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width: w, height: h } = info;
  let minX = w;
  let minY = h;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (data[(y * w + x) * 4 + 3] === 0) continue;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  // A fully transparent frame keeps one pixel, so it still exists in the sheet.
  const box = maxX < 0 ? { x: 0, y: 0, w: 1, h: 1 } : { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 };
  const input = await sharp(data, { raw: { width: w, height: h, channels: 4 } })
    .extract({ left: box.x, top: box.y, width: box.w, height: box.h })
    .png()
    .toBuffer();
  return { key, input, box, source: { w, h } };
}

/** One page when everything fits, else as many full pages as it takes (largest sprites first). */
function paginate(sprites) {
  const rect = (s) => ({ id: s.key, w: s.box.w, h: s.box.h });
  try {
    return [packSmallest(sprites.map(rect), { padding: PADDING, max: MAX })];
  } catch {
    const pages = [];
    const order = [...sprites].sort((a, b) => b.box.w * b.box.h - a.box.w * a.box.h);
    for (const s of order) {
      const page = pages.find((p) => packInto([...p, s].map(rect), MAX, MAX, PADDING));
      if (page) page.push(s);
      else pages.push([s]);
    }
    return pages.map((p) => packSmallest(p.map(rect), { padding: PADDING, max: MAX }));
  }
}

async function buildSheet(name) {
  const dir = path.join(SRC_DIR, name);
  const files = listImages(dir);
  if (!files.length) {
    console.warn(`SKIP ${name}: no images in ${dir}`);
    return;
  }
  const sprites = await Promise.all(files.map((f) => loadSprite(path.join(dir, f), f.replace(/\.png$/i, ""))));
  const byKey = new Map(sprites.map((s) => [s.key, s]));
  const pages = paginate(sprites);
  const stem = (i) => (i === 0 ? name : `${name}-${i}`);

  const written = new Set();
  for (const [i, { width, height, placed }] of pages.entries()) {
    written.add(`${stem(i)}.webp`).add(`${stem(i)}.json`);
    const frames = {};
    const composites = [];
    for (const [key, p] of [...placed].sort(([a], [b]) => a.localeCompare(b))) {
      const s = byKey.get(key);
      composites.push({ input: s.input, left: p.x, top: p.y });
      frames[key] = {
        frame: { x: p.x, y: p.y, w: s.box.w, h: s.box.h },
        rotated: false,
        trimmed: s.box.w !== s.source.w || s.box.h !== s.source.h,
        spriteSourceSize: s.box,
        sourceSize: s.source,
      };
    }
    await sharp({ create: { width, height, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
      .composite(composites)
      .webp({ quality: 92, alphaQuality: 100, effort: 6 })
      .toFile(path.join(OUT_DIR, `${stem(i)}.webp`));
    const meta = { app: "build-atlas", image: `${stem(i)}.webp`, format: "RGBA8888", size: { w: width, h: height }, scale: "1" };
    if (i === 0 && pages.length > 1) meta.related_multi_packs = pages.slice(1).map((_, j) => `${stem(j + 1)}.json`);
    fs.writeFileSync(path.join(OUT_DIR, `${stem(i)}.json`), JSON.stringify({ frames, meta }, null, 1));
    console.log(`✓ ${OUT_DIR}/${stem(i)}.webp ${width}x${height}, ${placed.size} frames`);
  }
  // Stale pages go only after the new ones are written, so an interrupted build never leaves a sheet missing.
  for (const f of fs.readdirSync(OUT_DIR)) {
    if (!written.has(f) && new RegExp(`^${name}(-\\d+)?\\.(json|webp|png)$`).test(f)) fs.rmSync(path.join(OUT_DIR, f));
  }
}

const wanted = process.argv.slice(2);
const sheets = fs
  .readdirSync(SRC_DIR, { withFileTypes: true })
  .filter((e) => e.isDirectory() && (!wanted.length || wanted.includes(e.name)))
  .map((e) => e.name);
fs.mkdirSync(OUT_DIR, { recursive: true });
for (const s of sheets) await buildSheet(s);
