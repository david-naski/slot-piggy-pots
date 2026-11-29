// Headless screenshots of the preview build: node scripts/preview/shoot.mjs <url> <w> <h> base|column|collect|multy
import { createRequire } from 'node:module';
import fs from 'node:fs';
const require = createRequire(process.env.PLAYWRIGHT_DIR || import.meta.url);
const { chromium } = require('playwright');
const [,, url = 'http://localhost:5199/?engine=http://localhost:5199', w = '1600', h = '900', script = 'base'] = process.argv;
const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ viewport: { width: +w, height: +h } });
fs.mkdirSync('./.preview/shots', { recursive: true });
const tag = `${script}-${w}x${h}`;
const logs = [];
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') logs.push(`[${m.type()}] ${m.text()}`); });
page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message} ${(e.stack || '').split('\n').slice(1, 4).join(' | ')}`));
const shot = async (name) => page.screenshot({ path: `./.preview/shots/${tag}-${name}.png` });
const state = () => page.evaluate(() => window.__game?.fsm.activeKey);
const waitState = async (key, ms = 60000) => { const t = Date.now(); while (Date.now() - t < ms) { if ((await state()) === key) return true; await page.waitForTimeout(150); } return false; };
const emit = (ev, arg) => page.evaluate(([ev, arg]) => window.__game.ctx.ui.emit(ev, arg), [ev, arg]);
await page.goto(url);
await page.waitForTimeout(3000);
await shot('01-intro');
for (let i = 0; i < 20 && !(await page.evaluate(() => !!window.__game)); i++) { await page.mouse.click(+w / 2, +h / 2); await page.waitForTimeout(500); }
await page.mouse.click(+w / 2, +h / 2);
const ok = await waitState('idle', 20000);
await page.waitForTimeout(1500);
await shot('02-idle');
// the pig levels: Collect pot at level 1, Column at level 3, Multy at level 2
await page.evaluate(() => window.__game.ctx.pots.restore({ 1: 30, 2: 0, 3: 12 }));
await page.waitForTimeout(1200);
await shot('02b-levels');
const steps = {
  base: async () => {
    await emit('spin'); await page.waitForTimeout(700); await shot('03-spinning');
    await waitState('idle', 20000); await page.waitForTimeout(400);
    await emit('cheatSelected', 'CoinCollect'); await page.waitForTimeout(2600); await shot('04-landed');
    await page.waitForTimeout(1500); await shot('05-collect');
    await page.waitForTimeout(2000); await shot('06-win');
    await waitState('idle', 40000); await page.waitForTimeout(400); await shot('07-idle');
  },
  column: () => bonus('BonusColumn'),
  collect: () => bonus('BonusCollect'),
  multy: () => bonus('BonusMulty'),
};
async function bonus(rig) {
  await emit('cheatSelected', rig);
  await page.waitForTimeout(3500); await shot('03-scatters'); await page.waitForTimeout(1200); await shot('03b-trigger');
  await waitState('bonusIntro', 30000); await page.waitForTimeout(1200); await shot('04-intro');
  await page.mouse.click(+w / 2, +h / 2);
  await waitState('bonusSpin', 10000); await page.waitForTimeout(3000); await shot('05-spin');
  if (rig === 'BonusColumn') {
    // preview of a collected column's pig (presentation only)
    await page.evaluate(() => window.__game.ctx.board.heads[1].set('€12.50', true, true));
    await page.waitForTimeout(250); await shot('05b-pig-grow');
    await page.waitForTimeout(1200); await shot('05c-pig-full');
  }
  for (let i = 6; i < 12; i++) { await page.waitForTimeout(4000); const s = await state(); if (s !== 'bonusSpin') break; await shot(`${String(i).padStart(2, '0')}-spin`); }
  await waitState('bonusOutro', 180000); await page.waitForTimeout(3000); await shot('20-outro');
  await page.mouse.click(+w / 2, +h / 2);
  await waitState('idle', 10000); await page.waitForTimeout(800); await shot('21-idle');
}
console.log('idle reached', ok);
await steps[script]();
console.log(logs.slice(0, 30).join('\n'));
await browser.close();
