import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright-core");
const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), "shots");
const CLIENT = process.env.CLIENT || "http://localhost:5191";
const CHROME = ["C:/Program Files/Google/Chrome/Application/chrome.exe", "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"].find((p) => fs.existsSync(p));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
const shot = (n) => page.screenshot({ path: path.join(OUT, `${n}.png`) });
const state = () => page.evaluate(() => window.__game?.fsm.activeKey ?? "");
await page.goto(`${CLIENT}/?playerId=deck-${Date.now()}`, { waitUntil: "load" });
for (let i = 0; i < 200 && (await state()) !== "idle"; i++) { await sleep(300); if (i >= 14) await page.keyboard.press("Space"); }
await sleep(600);
for (const [rig, name] of [["BonusColumn", "column"], ["BonusCollect", "collect"], ["BonusMulty", "multy"]]) {
  await page.evaluate((k) => window.__game.ctx.ui.emit("cheatSelected", k), rig);
  for (let i = 0; i < 100 && (await state()) !== "bonusIntro"; i++) await sleep(300);
  await sleep(2800);
  await shot(`${name}-intro`);
  await page.keyboard.press("Space");
  for (let i = 0; i < 100 && (await state()) !== "bonusSpin"; i++) await sleep(200);
  for (const [k, ms] of [["a", 5000], ["b", 5000], ["c", 6000]]) {
    await sleep(ms);
    if ((await state()) !== "bonusSpin") break;
    await shot(`${name}-board-${k}`);
  }
  for (let i = 0; i < 300 && (await state()) !== "idle"; i++) { await page.keyboard.press("Space"); await sleep(400); }
  await sleep(1500);
}
await browser.close();
console.log(fs.readdirSync(OUT).filter((f) => f.includes("board")).join(" "));
