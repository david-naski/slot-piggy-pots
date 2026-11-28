/**
 * replay-smoke — headless check of the round history and replay.
 *
 *   node scripts/replay-smoke.mjs      (needs `npm run dev` and the engine on :3000)
 *
 * Plays a plain spin and a Column bonus for a fresh player, opens
 * info → History, replays both rounds and checks that a replay
 *   - never sends a /spin to the engine,
 *   - walks the same states as the live round (the bonus included),
 *   - leaves the live balance and bet exactly as they were.
 * Screenshots land in smoke-shots/replay-*.png. Env: CLIENT, ENGINE, OUT, CHROME.
 */
import { chromium } from "playwright-core";
import fs from "node:fs";
import path from "node:path";

const CLIENT = process.env.CLIENT || "http://localhost:5174";
const ENGINE = process.env.ENGINE || "http://localhost:3000";
const OUT = path.resolve(process.env.OUT || "./smoke-shots");
const CHROME =
  process.env.CHROME ||
  ["C:/Program Files/Google/Chrome/Application/chrome.exe", "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", "/usr/bin/google-chrome"].find((p) =>
    fs.existsSync(p),
  );
if (!CHROME) throw new Error("no Chrome/Edge found — set CHROME");
fs.mkdirSync(OUT, { recursive: true });

const problems = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await chromium.launch({
  executablePath: CHROME,
  headless: true,
  args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--autoplay-policy=no-user-gesture-required"],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.on("console", (m) => m.type() === "error" && problems.push(`console: ${m.text().slice(0, 240)}`));
page.on("pageerror", (e) => problems.push(`pageerror: ${e.message.slice(0, 240)}`));
let spinRequests = 0;
page.on("request", (r) => r.method() === "POST" && r.url().endsWith("/spin") && spinRequests++);

const state = () => page.evaluate(() => window.__game?.fsm.activeKey ?? null);
async function waitState(key, timeout = 240000) {
  const t0 = Date.now();
  for (;;) {
    const s = await state();
    if (s === key) return;
    if (Date.now() - t0 > timeout) throw new Error(`timeout waiting for state "${key}" (stuck in "${s}")`);
    await sleep(100);
  }
}
const live = () => page.evaluate(() => ({ balance: window.__game.ctx.displayBalance, bet: window.__game.ctx.bet, replaying: window.__game.ctx.replaying }));
const shot = (name) => page.screenshot({ path: path.join(OUT, `replay-${name}.png`) });
/** Tap through a bonus (live or replayed) until the game is idle again; returns the states seen. */
async function throughBonus() {
  const seen = new Set();
  await page.evaluate(() => (window.__game.ctx.turbo = true));
  for (let i = 0; i < 2400; i++) {
    const s = await state();
    seen.add(s);
    if (s === "idle" && i > 5) break;
    if (s === "bonusIntro" || s === "bonusOutro") await page.keyboard.press("Space");
    await sleep(150);
  }
  await page.evaluate(() => (window.__game.ctx.turbo = false));
  await waitState("idle");
  return seen;
}
async function openHistory() {
  await page.evaluate(() => window.__game.ctx.ui.emit("info"));
  await page.waitForSelector("#info-popup button", { timeout: 20000 });
  await page.evaluate(() => [...document.querySelectorAll("#info-popup button")].find((b) => b.textContent === "History").click());
  await page.waitForFunction(() => [...document.querySelectorAll("#info-popup button")].some((b) => b.textContent === "Replay"), null, { timeout: 20000 });
}
const rows = () =>
  page.evaluate(() => [...document.querySelectorAll("#info-popup button")].filter((b) => b.textContent === "Replay").map((b) => b.parentElement.textContent.replace("Replay", "")));
const clickReplay = (index) => page.evaluate((i) => [...document.querySelectorAll("#info-popup button")].filter((b) => b.textContent === "Replay")[i].click(), index);
const bannerShown = () => page.evaluate(() => [...document.body.children].some((n) => n.textContent.startsWith("REPLAY") && n.style.display !== "none"));

try {
  await page.goto(`${CLIENT}/?engine=${encodeURIComponent(ENGINE)}&playerId=replay-smoke-${Date.now()}`, { waitUntil: "load" });
  await page.waitForFunction(() => !!document.querySelector("canvas"), null, { timeout: 30000 });
  for (let i = 0; i < 300 && !(await state()); i++) {
    await sleep(300);
    if (i >= 12) await page.keyboard.press("Space");
  }
  await waitState("idle");

  // live rounds: a plain spin, then a Column bonus
  await page.keyboard.press("Space");
  await sleep(400);
  await waitState("idle");
  await page.evaluate(() => window.__game.ctx.ui.emit("cheatSelected", "BonusColumn"));
  await sleep(400);
  const liveStates = await throughBonus();
  if (!liveStates.has("bonusSpin")) problems.push("the live bonus round never reached bonusSpin");
  const before = await live();
  const liveSpins = spinRequests;

  // the history list
  await openHistory();
  const list = await rows();
  await shot("history");
  console.log("history rows:\n  " + list.join("\n  "));
  if (list.length < 2) problems.push(`expected 2 replayable rounds, the list has ${list.length}`);
  if (!/bonus/i.test(list[0] ?? "")) problems.push(`the newest round should be the bonus round: "${list[0]}"`);

  // replay the bonus round (newest)
  await clickReplay(0);
  await sleep(800);
  if (!(await bannerShown())) problems.push("no REPLAY banner while replaying");
  if (!(await live()).replaying) problems.push("ctx.replaying is false right after Replay");
  await shot("bonus-start");
  const replayStates = await throughBonus();
  // (the opening spin is over within the first second: its stored answer is there at once)
  for (const s of ["bonusSpin", "bonusOutro"]) if (!replayStates.has(s)) problems.push(`the replayed bonus round skipped "${s}"`);
  let after = await live();
  if (after.replaying) problems.push("still replaying after the round ended");
  if (await bannerShown()) problems.push("the REPLAY banner stayed up");
  if (Math.abs(after.balance - before.balance) > 0.001 || after.bet !== before.bet) problems.push(`live values changed by the bonus replay: ${JSON.stringify(before)} → ${JSON.stringify(after)}`);
  if (spinRequests !== liveSpins) problems.push(`the bonus replay sent ${spinRequests - liveSpins} /spin request(s) to the engine`);
  await shot("bonus-done");

  // replay the plain spin (second newest)
  await openHistory();
  await clickReplay(1);
  await sleep(300);
  await waitState("idle");
  await sleep(300);
  after = await live();
  if (Math.abs(after.balance - before.balance) > 0.001 || after.replaying) problems.push(`live values changed by the spin replay: ${JSON.stringify(after)}`);
  if (spinRequests !== liveSpins) problems.push(`the spin replay sent ${spinRequests - liveSpins} /spin request(s) to the engine`);

  // the game still plays for real afterwards
  await page.keyboard.press("Space");
  await sleep(400);
  await waitState("idle");
  if (spinRequests !== liveSpins + 1) problems.push("a real spin after the replays did not reach the engine exactly once");
  const end = await live();
  console.log(`live balance before replays ${before.balance}, after ${after.balance}, after one more real spin ${end.balance}`);
} catch (err) {
  problems.push(`exception: ${err.message}`);
  await shot("failure").catch(() => {});
}
await browser.close();
if (problems.length) {
  console.error("REPLAY SMOKE FAILED\n  " + problems.join("\n  "));
  process.exit(1);
}
console.log("replay smoke passed");
