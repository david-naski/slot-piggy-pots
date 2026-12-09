/**
 * smoke — headless end-to-end run of the REAL client against a real engine.
 *
 *   npm run smoke            (needs `npm run dev` and the engine on :3000)
 *
 * Drives the game through the dev hook (`window.__game`) and the keyboard:
 * loading → intro → idle → normal spins → coin collect → the three bonuses →
 * bonus bet → bonus buy → turbo → autoplay → a dead server → portrait.
 * Screenshots land in smoke-shots/; any console error or page error fails it.
 *
 * Env: CLIENT, ENGINE, OUT, CHROME, ONLY (comma list of step names).
 */
import { chromium } from "playwright-core";
import fs from "node:fs";
import path from "node:path";

const CLIENT = process.env.CLIENT || "http://localhost:5174";
const ENGINE = process.env.ENGINE || "http://localhost:3000";
const OUT = path.resolve(process.env.OUT || "./smoke-shots");
const ONLY = process.env.ONLY ? process.env.ONLY.split(",") : null;
const CHROME =
  process.env.CHROME ||
  ["C:/Program Files/Google/Chrome/Application/chrome.exe", "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", "/usr/bin/google-chrome"].find((p) =>
    fs.existsSync(p),
  );
if (!CHROME) throw new Error("no Chrome/Edge found — set CHROME");
fs.mkdirSync(OUT, { recursive: true });

const problems = [];
const browser = await chromium.launch({
  executablePath: CHROME,
  headless: true,
  args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--autoplay-policy=no-user-gesture-required"],
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let shotIndex = 0;

async function open(viewport, extra = "") {
  const page = await browser.newPage({ viewport });
  page.on("console", (m) => {
    if (m.type() === "error") problems.push(`console: ${m.text().slice(0, 240)}`);
  });
  page.on("pageerror", (e) => problems.push(`pageerror: ${e.message.slice(0, 240)}`));
  const url = `${CLIENT}/?engine=${encodeURIComponent(ENGINE)}&playerId=smoke-${Date.now()}-${Math.floor(Math.random() * 1e6)}${extra}`;
  await page.goto(url, { waitUntil: "load" });
  return page;
}
const shot = async (page, name) => {
  const file = path.join(OUT, `${String(++shotIndex).padStart(2, "0")}-${name}.png`);
  await page.screenshot({ path: file });
  return file;
};
const state = (page) => page.evaluate(() => window.__game?.fsm.activeKey ?? null);
async function waitState(page, key, timeout = 60000) {
  const t0 = Date.now();
  for (;;) {
    const s = await state(page);
    if (s === key) return;
    if (Date.now() - t0 > timeout) throw new Error(`timeout waiting for state "${key}" (stuck in "${s}")`);
    await sleep(100);
  }
}
/** Through loading + intro into Idle. */
async function enterGame(page, shots = false) {
  await page.waitForFunction(() => !!document.querySelector("canvas"), null, { timeout: 30000 });
  if (shots) {
    await sleep(350);
    await shot(page, "loading");
  }
  // The intro is up once the loading scene is gone; the dev hook only exists after the tap.
  for (let i = 0; i < 300 && !(await state(page)); i++) {
    await sleep(300);
    if (shots && i === 12) await shot(page, "intro");
    if (i >= 12) await page.keyboard.press("Space");
  }
  await waitState(page, "idle");
}
const cheat = (page, key) => page.evaluate((k) => window.__game.ctx.ui.emit("cheatSelected", k), key);
const emit = (page, event, arg) => page.evaluate(([e, a]) => window.__game.ctx.ui.emit(e, a), [event, arg]);
/** Play a bonus to the end, tapping through the popups; screenshots along the way. */
async function playBonus(page, name) {
  await waitState(page, "bonusIntro");
  await sleep(700);
  await shot(page, `${name}-intro`);
  await page.keyboard.press("Space");
  await waitState(page, "bonusSpin");
  if (process.env.SPIN_FRAMES) for (let i = 0; i < 10; i++) { await sleep(500); await shot(page, `${name}-spin${i}`); }
  await sleep(2500);
  await shot(page, `${name}-board`);
  await page.evaluate(() => (window.__game.ctx.turbo = true));
  await waitState(page, "bonusOutro", 240000);
  await page.evaluate(() => (window.__game.ctx.turbo = false));
  await sleep(600);
  await shot(page, `${name}-board-final`);
  await sleep(3200);
  await shot(page, `${name}-total`);
  await page.keyboard.press("Space");
  await sleep(300);
  await page.keyboard.press("Space");
  await waitState(page, "idle");
}

const steps = {
  async boot(page) {
    await shot(page, "idle");
  },
  async spins(page) {
    for (let i = 0; i < 3; i++) {
      await page.keyboard.press("Space");
      await sleep(350);
      if (i === 0) await shot(page, "spinning");
      await waitState(page, "idle");
    }
    await shot(page, "after-spins");
  },
  async coinCollect(page) {
    await cheat(page, "CoinCollect");
    await waitState(page, "collectCoins");
    await sleep(600);
    await shot(page, "coin-collect");
    await waitState(page, "idle");
    await shot(page, "coin-collect-done");
  },
  async epicWin(page) {
    await cheat(page, "WinMega");
    await page.waitForFunction(() => window.__game.ctx.winPresenter.isShowing, null, { timeout: 30000 });
    const t0 = Date.now();
    if (process.env.DEBUG_WIN) {
      await sleep(1500);
      console.log(await page.evaluate(() => [...window.__game.ctx.winPresenter.rigs].map(([k, { spine, amount }]) => {
        const b = spine.skeleton.findBone("counter_glow");
        const g = spine.toGlobal({ x: b.worldX, y: b.worldY });
        const a = amount.getBounds();
        return `${k}: spine.y ${spine.y.toFixed(0)} glow bone ${b.worldX.toFixed(0)},${b.worldY.toFixed(0)} -> screen ${g.x.toFixed(0)},${g.y.toFixed(0)}; amount screen centre ${(a.x + a.width / 2).toFixed(0)},${(a.y + a.height / 2).toFixed(0)}`;
      }).join("\n")));
    }
    for (const [at, name] of [[5000, "win-big"], [12500, "win-mega"], [20000, "win-epic"]]) {
      await sleep(at - (Date.now() - t0));
      await shot(page, name);
    }
    await page.waitForFunction(() => !window.__game.ctx.winPresenter.isShowing, null, { timeout: 60000 });
    console.log(`  epic win shown for ${((Date.now() - t0) / 1000).toFixed(1)} s`);
    await waitState(page, "idle", 60000);
  },
  async epicWinSkip(page) {
    await cheat(page, "WinMega");
    await page.waitForFunction(() => window.__game.ctx.winPresenter.isShowing, null, { timeout: 30000 });
    await sleep(4000);
    await page.keyboard.press("Space");
    const t0 = Date.now();
    await sleep(600);
    await shot(page, "win-skipped");
    await page.waitForFunction(() => !window.__game.ctx.winPresenter.isShowing, null, { timeout: 30000 });
    console.log(`  skipped win hid ${((Date.now() - t0) / 1000).toFixed(1)} s after the quick stop`);
    await waitState(page, "idle", 60000);
  },
  async bonusColumn(page) {
    await cheat(page, "BonusColumn");
    await waitState(page, "collectScatters");
    await sleep(500);
    await shot(page, "scatter-to-pot");
    await playBonus(page, "column");
  },
  async bonusCollect(page) {
    await cheat(page, "BonusCollect");
    await playBonus(page, "collect");
  },
  async bonusMulty(page) {
    await cheat(page, "BonusMulty");
    await playBonus(page, "multy");
  },
  async goldenBet(page) {
    const before = await page.evaluate(() => window.__game.ctx.displayBalance);
    await emit(page, "goldenBetChanged", true);
    await page.keyboard.press("Space");
    await sleep(150);
    const during = await page.evaluate(() => window.__game.ctx.displayBalance);
    const bet = await page.evaluate(() => window.__game.ctx.bet);
    if (Math.abs(before - during - 2 * bet) > 0.001) problems.push(`bonus bet debit: expected ${2 * bet}, got ${before - during}`);
    await shot(page, "golden-bet");
    await waitState(page, "idle");
    if ((await state(page)) !== "idle") await waitState(page, "idle", 240000);
    await emit(page, "goldenBetChanged", false);
  },
  async bonusBuy(page) {
    const before = await page.evaluate(() => window.__game.ctx.displayBalance);
    await emit(page, "buySelected", "buy:2");
    await sleep(150);
    const during = await page.evaluate(() => window.__game.ctx.displayBalance);
    const bet = await page.evaluate(() => window.__game.ctx.bet);
    if (Math.abs(before - during - 50 * bet) > 0.001) problems.push(`bonus buy debit: expected ${50 * bet}, got ${before - during}`);
    await playBonus(page, "buy");
  },
  async turboAutoplay(page) {
    await page.evaluate(() => (window.__game.ctx.turbo = true));
    await emit(page, "autoplayArmed", 10);
    await page.keyboard.press("Space");
    await sleep(1500);
    await shot(page, "turbo-autoplay");
    // Autoplay may run into a bonus; it auto-continues under turbo.
    for (let i = 0; i < 1200; i++) {
      const done = await page.evaluate(() => !window.__game.ctx.autoplay.active && window.__game.fsm.activeKey === "idle");
      if (done) break;
      await sleep(250);
    }
    const left = await page.evaluate(() => window.__game.ctx.autoplay.active);
    if (left) problems.push("autoplay did not finish");
    await page.evaluate(() => (window.__game.ctx.turbo = false));
  },
  async deadServer(page) {
    await page.route("**/spin", (route) => route.abort());
    const before = await page.evaluate(() => window.__game.ctx.displayBalance);
    await page.keyboard.press("Space");
    await sleep(900);
    await shot(page, "failed-spin");
    await page.unroute("**/spin");
    await waitState(page, "idle");
    const after = await page.evaluate(() => window.__game.ctx.displayBalance);
    if (Math.abs(before - after) > 0.001) problems.push(`failed spin did not roll back the debit (${before} → ${after})`);
    problems.splice(0, problems.length, ...problems.filter((p) => !/spin failed|ERR_FAILED|Failed to load resource|Failed to fetch/i.test(p)));
  },
  async rules(page) {
    await emit(page, "info");
    // The symbol stills are extracted from the GPU on first open — slow under software GL.
    await page.waitForFunction(() => !!document.getElementById("info-popup")?.getClientRects().length, null, { timeout: 30000 });
    await shot(page, "rules");
    await page.mouse.click(5, 5);
  },
};

try {
  const page = await open({ width: 1600, height: 900 });
  await enterGame(page, !ONLY);
  for (const [name, step] of Object.entries(steps)) {
    if (ONLY && !ONLY.includes(name)) continue;
    console.log(`- ${name}`);
    await step(page);
  }
  await page.close();

  if (!ONLY || ONLY.includes("portrait")) {
    console.log("- portrait");
    const portrait = await open({ width: Number(process.env.PW ?? 540), height: Number(process.env.PH ?? 960) });
    await enterGame(portrait);
    await shot(portrait, "portrait-idle");
    await cheat(portrait, "CoinCollect");
    await waitState(portrait, "idle");
    await shot(portrait, "portrait-collect");
    await cheat(portrait, "BonusMulty");
    await waitState(portrait, "bonusIntro");
    await sleep(700);
    await shot(portrait, "portrait-bonus-intro");
    await portrait.keyboard.press("Space");
    await waitState(portrait, "bonusSpin");
    await sleep(3500);
    await shot(portrait, "portrait-bonus-board");
    await portrait.close();
  }
} catch (err) {
  problems.push(`smoke aborted: ${err.message}`);
} finally {
  await browser.close();
}

console.log(problems.length ? `PROBLEMS:\n  ${problems.join("\n  ")}` : "smoke OK — no console/page errors");
console.log(`shots in ${OUT}`);
process.exit(problems.length ? 1 : 0);
