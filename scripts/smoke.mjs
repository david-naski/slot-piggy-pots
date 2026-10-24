#!/usr/bin/env node
/**
 * Headless end-to-end smoke test (playwright-core + a local Chrome).
 *
 *   npm run dev            (client on :5174)   +   engine on :3000
 *   npm run smoke          → screenshots in ./smoke-shots, exit 1 on any problem
 *
 * Env: CLIENT, ENGINE, OUT, CHROME (path to chrome.exe / msedge.exe).
 * Drives the real client through: boot → base spin (balance math) → forced
 * bonus (rig "Bonus", plays out) → turbo spin → autoplay x3 → failed /spin
 * (rollback + recovery) → portrait relayout, collecting console/page errors.
 * Uses the dev-only `window.__gannicus` hook exposed by Game.ts.
 */
import { chromium } from "playwright-core";
import fs from "node:fs";
import path from "node:path";

const CLIENT = process.env.CLIENT || "http://localhost:5174";
const ENGINE = process.env.ENGINE || "http://localhost:3000";
const OUT = path.resolve(process.env.OUT || "./smoke-shots");
const CHROME =
  process.env.CHROME ||
  ["C:/Program Files/Google/Chrome/Application/chrome.exe", "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"].find((p) => fs.existsSync(p));
if (!CHROME) throw new Error("No Chrome/Edge found — set CHROME=<path to chrome.exe>");
fs.mkdirSync(OUT, { recursive: true });

const url = `${CLIENT}/?engine=${encodeURIComponent(ENGINE)}&playerId=smoke-${Date.now()}`;
const problems = [];
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await chromium.launch({
  executablePath: CHROME,
  headless: true,
  args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--autoplay-policy=no-user-gesture-required"],
});
const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
let expectSpinFailure = false;
page.on("console", (m) => {
  if (m.type() !== "error") return;
  const t = m.text();
  if (expectSpinFailure && t.includes("/spin failed")) return;
  problems.push(`console.error: ${t.slice(0, 200)}`);
});
page.on("pageerror", (e) => problems.push(`pageerror: ${e.message}`));
page.on("requestfailed", (r) => problems.push(`requestfailed: ${r.url()} ${r.failure()?.errorText}`));
page.on("response", (r) => {
  if (r.status() >= 400) problems.push(`http ${r.status()}: ${r.url()}`);
});

for (let i = 0; ; i++) {
  try {
    await page.goto(url, { waitUntil: "load", timeout: 10000 });
    break;
  } catch (e) {
    if (i > 10) throw e;
    await sleep(1000);
  }
}
log("loaded", url);

const state = () => page.evaluate(() => globalThis.__gannicus?.fsm.activeKey ?? null);
const ctx = (expr) => page.evaluate((e) => new Function("g", `return (${e})`)(globalThis.__gannicus), expr);
const waitState = async (want, timeoutMs, label) => {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    const s = await state();
    if (Array.isArray(want) ? want.includes(s) : s === want) return s;
    await sleep(100);
  }
  const s = await state();
  problems.push(`${label}: expected ${want}, got ${s} after ${timeoutMs}ms`);
  return s;
};
const shot = async (name) => {
  await page.screenshot({ path: path.join(OUT, name) });
  log("shot", name);
};
const tapThroughIntro = async (x, y) => {
  for (let i = 0; i < 90; i++) {
    if (await page.evaluate(() => !!globalThis.__gannicus)) return true;
    await page.mouse.click(x, y);
    await sleep(1000);
  }
  problems.push("game never started (intro never dismissed)");
  return false;
};
const settleBonusIfAny = async (label) => {
  let s = await state();
  if (s === "bonusIntro") await page.mouse.click(800, 450);
  s = await waitState(["idle", "bonusOutro"], 240000, `${label}: bonus play-out`);
  if (s === "bonusOutro") {
    await sleep(5500);
    await page.mouse.click(800, 450);
    await waitState("idle", 15000, `${label}: idle after outro`);
  }
};

await tapThroughIntro(800, 450);
await waitState("idle", 15000, "boot");
await sleep(800);
await shot("01-idle-landscape.png");
log("init", JSON.stringify(await ctx("({bal: g.ctx.displayBalance, bet: g.ctx.bet, state: g.ctx.serverState})")));

// base spin via keyboard
let before = await ctx("g.ctx.displayBalance");
let t0 = Date.now();
await page.keyboard.press("Space");
await waitState("spin", 3000, "spin start");
await sleep(1500);
await shot("02-spinning.png");
let s = await waitState(["idle", "bonusIntro"], 60000, "spin settle");
let r = await ctx("({win: g.ctx.response?.roundWin, state: g.ctx.response?.state, bal: g.ctx.displayBalance})");
log(`spin → ${s} in ${Date.now() - t0}ms`, JSON.stringify(r));
if (s === "idle" && Math.abs(before - (await ctx("g.ctx.bet")) + r.win - r.bal) > 0.005) problems.push(`balance after spin: ${before} - bet + ${r.win} != ${r.bal}`);
await settleBonusIfAny("spin #1");

// forced bonus
await ctx("(g.ctx.rig = 'Bonus', g.fsm.go('spin'), 1)");
await waitState("bonusIntro", 60000, "bonus intro");
await sleep(2500);
await shot("03-bonus-intro.png");
await page.mouse.click(800, 450);
await waitState(["freeSpins", "spin"], 15000, "free spins begin");
await sleep(2500);
await shot("04-free-spin.png");
let freeSpins = 0;
let last = null;
t0 = Date.now();
while (Date.now() - t0 < 240000) {
  const cur = await state();
  if (cur === "spin" && last !== "spin") freeSpins++;
  if (cur === "bonusOutro") break;
  last = cur;
  await sleep(100);
}
await waitState("bonusOutro", 1000, "bonus outro");
log(`bonus: ${freeSpins} free spins`, JSON.stringify(await ctx("({total: g.ctx.response?.totalWin, collected: g.ctx.response?.scattersCollected})")));
if (freeSpins < 5) problems.push(`bonus played only ${freeSpins} free spins`);
await sleep(5500);
await shot("05-bonus-outro.png");
await page.mouse.click(800, 450);
await waitState("idle", 15000, "idle after outro");

// turbo
await ctx("(g.ctx.turbo = true, 1)");
t0 = Date.now();
await page.keyboard.press("Space");
await waitState("spin", 2000, "turbo start");
s = await waitState(["idle", "bonusIntro"], 30000, "turbo settle");
log(`turbo spin → ${s} in ${Date.now() - t0}ms`);
await settleBonusIfAny("turbo");
await ctx("(g.ctx.turbo = false, 1)");

// autoplay x3
await ctx("(g.ctx.autoplay = { armed: 3, remaining: 3, active: false }, g.ctx.ui.setAutoplayCount(3), 1)");
t0 = Date.now();
await page.keyboard.press("Space");
let spins = 0;
last = null;
while (Date.now() - t0 < 300000) {
  const cur = await state();
  if (cur === "spin" && last !== "spin") spins++;
  if (cur === "idle" && !(await ctx("g.ctx.autoplay.active")) && spins > 0) break;
  if (cur === "bonusIntro" || cur === "bonusOutro") await page.mouse.click(800, 450);
  last = cur;
  await sleep(100);
}
const ap = await ctx("g.ctx.autoplay");
log(`autoplay ran ${spins} spin(s) in ${Date.now() - t0}ms`);
if (spins !== 3 || ap.active) problems.push(`autoplay x3 ran ${spins} spins, active=${ap.active}`);

// failed /spin: rollback + recovery
before = await ctx("g.ctx.displayBalance");
expectSpinFailure = true;
await ctx("(g.ctx.connector.spin = () => Promise.reject(new Error('engine unreachable (test)')), 1)");
t0 = Date.now();
await page.keyboard.press("Space");
await waitState("spin", 2000, "dead spin start");
await sleep(900);
await shot("06-failed-spin.png");
s = await waitState("idle", 15000, "recover after failed spin");
const after = await ctx("g.ctx.displayBalance");
log(`failed spin → ${s} in ${Date.now() - t0}ms, balance ${before} → ${after}`);
if (Math.abs(before - after) > 0.005) problems.push(`balance not rolled back after failed spin: ${before} → ${after}`);
expectSpinFailure = false;

// portrait (fresh load)
await page.reload({ waitUntil: "load" });
await page.setViewportSize({ width: 480, height: 960 });
await tapThroughIntro(240, 480);
await waitState("idle", 15000, "portrait boot");
await sleep(800);
await shot("07-idle-portrait.png");
await page.keyboard.press("Space");
await sleep(1500);
await shot("08-portrait-spinning.png");
await waitState(["idle", "bonusIntro"], 60000, "portrait spin settle");

await browser.close();
console.log(`\n${problems.length} problem(s)`);
for (const p of problems) console.log("  " + p);
process.exit(problems.length ? 1 : 0);
