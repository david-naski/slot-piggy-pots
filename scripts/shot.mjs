/** Minimal headless screenshot of the Nuclear Tumble prototype. */
import { chromium } from "playwright-core";
import fs from "node:fs";
import path from "node:path";
const CLIENT = process.env.CLIENT || "http://localhost:5174";
const ENGINE = process.env.ENGINE || "http://localhost:3000";
const OUT = path.resolve(process.env.OUT || "./smoke-shots");
const CHROME = process.env.CHROME ||
  ["C:/Program Files/Google/Chrome/Application/chrome.exe",
   "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"].find(p => fs.existsSync(p));
if (!CHROME) throw new Error("no Chrome/Edge found");
fs.mkdirSync(OUT, { recursive: true });
const problems = [];
const browser = await chromium.launch({ executablePath: CHROME, headless: true,
  args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
page.on("console", m => { if (m.type() === "error") problems.push("console: " + m.text().slice(0, 180)); });
page.on("pageerror", e => problems.push("pageerror: " + e.message.slice(0, 180)));
const sleep = ms => new Promise(r => setTimeout(r, ms));
await page.goto(`${CLIENT}/?engine=${encodeURIComponent(ENGINE)}&playerId=shot-${Date.now()}`, { waitUntil: "load" });
await sleep(2500);
await page.screenshot({ path: path.join(OUT, "01-idle.png") });
for (let i = 1; i <= 4; i++) {
  await page.keyboard.press("Space");
  await sleep(3200);
  await page.screenshot({ path: path.join(OUT, `02-spin${i}.png`) });
}
await browser.close();
console.log(problems.length ? "PROBLEMS:\n  " + problems.join("\n  ") : "no console/page errors");
console.log("shots in", OUT);
