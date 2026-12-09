import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright-core");
const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(HERE, "shots");
const CLIENT = process.env.CLIENT || "http://localhost:5174";
const CHROME = ["C:/Program Files/Google/Chrome/Application/chrome.exe", "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"].find((p) => fs.existsSync(p));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
fs.mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });

async function open(width, height, name) {
  const page = await browser.newPage({ viewport: { width, height } });
  const shot = (n) => page.screenshot({ path: path.join(OUT, `${n}.png`) });
  await page.goto(`${CLIENT}/?playerId=deck-${Date.now()}`, { waitUntil: "load" });
  for (let i = 0; i < 200; i++) {
    if (await page.evaluate(() => window.__game?.fsm.activeKey === "idle")) break;
    await sleep(300);
    if (i === 20 && name) await shot(name);
    if (i >= 21) await page.keyboard.press("Space");
  }
  await sleep(600);
  return { page, shot };
}

const state = (page) => page.evaluate(() => window.__game?.fsm.activeKey ?? "");

/** Starts a rigged bonus, shoots its intro and the board after `spins` respins, then plays it out. */
async function bonus(page, shot, rig, name, spins) {
  await page.evaluate((k) => window.__game.ctx.ui.emit("cheatSelected", k), rig);
  for (let i = 0; i < 80 && (await state(page)) !== "bonusIntro"; i++) await sleep(300);
  await sleep(2600);
  await shot(`${name}-intro`);
  await page.keyboard.press("Space");
  let since = 0;
  let done = false;
  for (let i = 0; i < 400; i++) {
    const s = await state(page);
    if (s === "idle") break;
    if (s === "bonusSpin" && !since) since = Date.now();
    if (s === "bonusSpin" && !done && Date.now() - since > spins * 1000) {
      done = true;
      await shot(`${name}-board`);
    }
    if (s === "bonusOutro") {
      await sleep(3200);
      await shot(`${name}-total`);
      await page.keyboard.press("Space");
      await sleep(600);
      await page.keyboard.press("Space");
    }
    await sleep(350);
  }
  await sleep(800);
}

const PANEL = [["H1", "QH", "L1", "H4"], ["QH", "H2", "QH", "L3"], ["W", "C", "H3", "QH"], ["QH", "S1", "QH", "L2"], ["QH", "H5", "QH", "QH"]];
const LABELS = [
  { reel: 0, row: 1, text: "2.00" }, { reel: 1, row: 0, text: "1.00" }, { reel: 1, row: 2, text: "5.00" }, { reel: 2, row: 3, text: "MINI" },
  { reel: 3, row: 0, text: "3.00" }, { reel: 3, row: 2, text: "MAJOR" }, { reel: 4, row: 0, text: "GRAND" }, { reel: 4, row: 2, text: "1.50" }, { reel: 4, row: 3, text: "MINOR" },
];

{
  const { page, shot } = await open(1600, 900, "intro");
  await shot("main");
  await page.evaluate(([p, l]) => window.__game.ctx.panel.setPanel(p, l), [PANEL, LABELS]);
  await sleep(700);
  await shot("coins");
  await page.evaluate(() => window.__game.ctx.ui.buyButton.emit("press"));
  await sleep(2600);
  await shot("buy");
  await page.mouse.click(8, 450);
  await sleep(500);
  page.evaluate(() => window.__game.ctx.winPresenter.show(1234.5, 80));
  await sleep(2600);
  await shot("win");
  await page.evaluate(() => window.__game.ctx.winPresenter.skip());
  await sleep(2800);
  await bonus(page, shot, "BonusColumn", "column", 7);
  await bonus(page, shot, "BonusCollect", "collect", 6);
  await bonus(page, shot, "BonusMulty", "multy", 6);
  await page.close();
}
{
  const { page, shot } = await open(540, 1050, "p-intro");
  await shot("p-main");
  await bonus(page, shot, "BonusMulty", "p-multy", 5);
  await page.close();
}
await browser.close();
console.log(fs.readdirSync(OUT).join(" "));
