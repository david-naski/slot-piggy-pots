/**
 * verify-engine — drive real rounds against an engine and assert the wire
 * invariants this client relies on. No browser involved.
 *
 *   npm run verify:engine [url] [rounds]      (default http://localhost:3000, 400)
 *
 * Every round (normal / Golden Bet / Bonus Buy / each rig) is checked for:
 *   base   panel 5x4 · one `base` sub-result · QH cells ↔ qhValues ·
 *          each chest pays (every coin in view) × bet ·
 *          Σ line wins + Σ collects = spinWin · roundWin = min(spinWin, cap) ·
 *          balance = before − cost + roundWin · MAIN | MAIN_TO_HOLD(+bonusType)
 *   bonus  no bet taken · balance frozen until the last respin ·
 *          cells 5x4 · total = Σ cells + Σ collectors · the step explains the
 *          change from the previous cells · HOLD_TO_MAIN pays total × bet
 *          (round cap applied) and totalWin = trigger win + bonus win
 */
const ENGINE = process.argv[2] || "http://localhost:3000";
const ROUNDS = Number(process.argv[3] || 400);
const GAME = "3-piggy-pots";
const PLAYER = `verify-${Date.now()}`;
const REELS = 5;
const ROWS = 4;
const COST = { bet: 2, buy: 50 };
const EPS = 0.011;

const post = async (path, body) => {
  const res = await fetch(`${ENGINE}${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  if (!res.ok) throw new Error(`${path} ${res.status}: ${await res.text()}`);
  return res.json();
};
const spin = (bet, rig) => post("/spin", { gameId: GAME, playerId: PLAYER, bet, ...(rig ? { rig } : {}) });
const sum = (a) => a.reduce((t, v) => t + v, 0);
const near = (a, b) => Math.abs(a - b) < EPS;

const failures = [];
const stats = { rounds: 0, wins: 0, collects: 0, bonuses: { 1: 0, 2: 0, 3: 0 }, respins: 0, staked: 0, paid: 0 };
function check(cond, message, context) {
  if (!cond) failures.push(`${message}${context ? `  ${JSON.stringify(context).slice(0, 300)}` : ""}`);
}

const init = await post("/init", { gameId: GAME, playerId: PLAYER });
check(init.state === "MAIN", "/init state is MAIN", init.state);
check(Array.isArray(init.paylines) && init.paylines.length === 40, "/init carries 40 paylines");
check(init.paytable && init.paytable.W, "/init carries the paytable");
const maxWin = init.maxWin;
const bet = init.bets.includes(1) ? 1 : init.bets[0];
let balance = init.balance;

function checkBase(r, cost, label) {
  const ctx = { label, roundId: r.roundId };
  check(r.panel.length === REELS && r.panel.every((c) => c.length === ROWS), "base panel is 5x4", ctx);
  const subs = r.bocSubSpins ?? [];
  check(subs.length === 1 && subs[0].kind === "base", "exactly one base sub-result", ctx);
  const b = subs[0];
  if (!b) return;
  const qhCells = [];
  r.panel.forEach((col, reel) => col.forEach((s, row) => s === "QH" && qhCells.push(`${reel},${row}`)));
  check(
    qhCells.sort().join("|") ===
      b.qhValues
        .map((c) => `${c.reel},${c.row}`)
        .sort()
        .join("|"),
    "qhValues match the QH cells",
    ctx,
  );
  for (const c of b.collectWins) {
    check(r.panel[c.reel][c.row] === "C", "collect win sits on a C cell", ctx);
    const coins = sum(b.qhValues.map((q) => q.value));
    check(near(c.win, coins * bet), "chest pays every coin in view", { ...ctx, win: c.win, coins });
  }
  for (const s of ["S1", "S2", "S3"]) check(r.panel.flat().filter((x) => x === s).length <= 1, `at most one ${s}`, ctx);
  const spinWin = sum(b.lineWins.map((w) => w.win)) + sum(b.collectWins.map((c) => c.win));
  check(near(spinWin, b.spinWin), "Σ line wins + Σ collects = spinWin", { ...ctx, spinWin, wire: b.spinWin });
  check(near(r.roundWin, Math.min(b.spinWin, maxWin * bet)), "roundWin = min(spinWin, cap)", ctx);
  check(near(r.balance, balance - cost + r.roundWin), "balance = before − cost + roundWin", { ...ctx, before: balance, cost, roundWin: r.roundWin, after: r.balance });
  check(r.state === "MAIN" || r.state === "MAIN_TO_HOLD", "base state is MAIN or MAIN_TO_HOLD", { ...ctx, state: r.state });
  if (r.state === "MAIN_TO_HOLD") {
    check([1, 2, 3].includes(r.bonusType), "trigger carries bonusType", ctx);
    check(r.holdspins === 3, "trigger carries holdspins 3", ctx);
  }
  if (b.collectWins.some((c) => c.win > 0)) stats.collects++;
  if (r.roundWin > 0) stats.wins++;
}

async function playBonus(trigger, label) {
  const type = trigger.bonusType;
  stats.bonuses[type]++;
  let prev = Array.from({ length: REELS }, () => new Array(ROWS).fill(null));
  let prevCollectors = new Array(REELS).fill(null);
  for (let guard = 0; guard < 2500; guard++) {
    const r = await spin(bet);
    stats.respins++;
    const ctx = { label, type, respin: guard + 1, roundId: r.roundId };
    const bonus = r.bonus;
    check(!!bonus, "respin carries `bonus`", ctx);
    if (!bonus) return;
    check(bonus.type === type, "bonus type is stable", ctx);
    check(bonus.cells.length === REELS && bonus.cells.every((c) => c.length === ROWS), "bonus cells are 5x4", ctx);
    const collectors = bonus.collectors ?? [];
    const total = sum(bonus.cells.flat().map((v) => v ?? 0)) + sum(collectors.map((v) => v ?? 0));
    check(near(total, bonus.total), "total = Σ cells + Σ collectors", { ...ctx, total, wire: bonus.total });

    // Replay the step on the previous cells; it must produce exactly the wire cells.
    const step = bonus.step;
    const cells = prev.map((c) => [...c]);
    for (const c of step.newCoins) {
      check(cells[c.reel][c.row] === null, "a new coin lands on an empty cell", ctx);
      cells[c.reel][c.row] = c.value;
    }
    if (step.multiplierSymbol) {
      const m = step.multiplierSymbol;
      check(cells[m.reel][m.row] === null, "multiplier symbol lands on an empty cell", ctx);
      for (let row = 0; row < ROWS; row++) if (cells[m.reel][row] !== null) cells[m.reel][row] *= m.multiplier;
    }
    const nextCollectors = [...prevCollectors];
    for (const cc of step.columnCollects ?? []) {
      check(cells[cc.reel].every((v) => v !== null), "a collected column was full", ctx);
      check(near(sum(cells[cc.reel]), cc.value), "collector takes the column sum", ctx);
      check(prevCollectors[cc.reel] === null, "a collector fires once", ctx);
      nextCollectors[cc.reel] = cc.value;
      cells[cc.reel] = new Array(ROWS).fill(null);
    }
    if (step.collect) {
      const s = sum(cells.flat().map((v) => v ?? 0));
      check(near(s, step.collect.value), "Collect coin holds the board sum", ctx);
      for (const col of cells) col.fill(null);
      cells[step.collect.reel][step.collect.row] = step.collect.value;
    }
    if (step.collectSymbol) {
      const s = sum(cells.flat().map((v) => v ?? 0));
      check(near(s, step.collectSymbol.value), "Collect symbol holds the board sum", ctx);
      cells[step.collectSymbol.reel][step.collectSymbol.row] = step.collectSymbol.value;
    }
    if (type === 3) {
      check(step.columnMultipliers?.length === REELS, "Multy carries 5 column multipliers", ctx);
      for (const c of step.newCoins) check(near(c.value, c.baseValue * step.columnMultipliers[c.reel]), "coin = baseValue × column multiplier", ctx);
    }
    const same = cells.every((col, reel) => col.every((v, row) => (v === null ? bonus.cells[reel][row] === null : near(v, bonus.cells[reel][row] ?? NaN))));
    check(same, "step replays to the wire cells", { ...ctx, expected: cells, wire: bonus.cells });
    if (type === 1) check(JSON.stringify(nextCollectors) === JSON.stringify(collectors), "collectors match the step", ctx);
    check(step.spinsLeft === bonus.spinsLeft && r.holdspins === bonus.spinsLeft, "spinsLeft agrees", ctx);
    prev = bonus.cells.map((c) => [...c]);
    prevCollectors = [...collectors];

    if (r.state === "HOLD") {
      check(r.roundWin === 0, "nothing is paid mid-bonus", ctx);
      check(near(r.balance, balance), "balance is frozen mid-bonus", ctx);
      continue;
    }
    check(r.state === "HOLD_TO_MAIN", "the bonus ends with HOLD_TO_MAIN", { ...ctx, state: r.state });
    const expected = Math.min(bonus.total * bet, Math.max(0, maxWin * bet - trigger.roundWin));
    check(near(r.roundWin, expected), "bonus pays total × bet (round cap applied)", { ...ctx, roundWin: r.roundWin, expected });
    check(near(r.totalWin, trigger.roundWin + r.roundWin), "totalWin = trigger win + bonus win", ctx);
    check(near(r.balance, balance + r.roundWin), "balance += bonus win", ctx);
    balance = r.balance;
    stats.paid += r.roundWin;
    return;
  }
  check(false, "bonus did not end", { label });
}

async function round(rig, label) {
  const cost = (rig && rig.startsWith("buy") ? COST.buy : rig === "bet" ? COST.bet : 1) * bet;
  const r = await spin(bet, rig);
  stats.rounds++;
  stats.staked += cost;
  stats.paid += r.roundWin;
  checkBase(r, cost, label);
  balance = r.balance;
  if (rig && rig.startsWith("buy")) {
    check(r.state === "MAIN_TO_HOLD" && r.bought === true, "a buy always starts a bought bonus", { label });
    if (rig.includes(":")) check(r.bonusType === Number(rig.split(":")[1]), "buy:<n> starts that bonus", { label });
  }
  if (r.state === "MAIN_TO_HOLD") await playBonus(r, label);
}

const t0 = Date.now();
for (const key of Object.keys(init.rigData ?? {})) await round(key, `rig:${key}`);
for (const rig of ["buy", "buy:1", "buy:2", "buy:3"]) await round(rig, rig);
for (let i = 0; i < ROUNDS; i++) await round(i % 4 === 3 ? "bet" : undefined, i % 4 === 3 ? "golden" : "normal");

console.log(
  `${stats.rounds} rounds in ${((Date.now() - t0) / 1000).toFixed(1)}s — ${stats.wins} winning, ${stats.collects} coin collects, ` +
    `bonuses ${JSON.stringify(stats.bonuses)} (${stats.respins} respins), staked ${stats.staked.toFixed(2)}, paid ${stats.paid.toFixed(2)}`,
);
if (failures.length) {
  console.log(`\n${failures.length} FAILED invariant check(s):`);
  for (const f of failures.slice(0, 25)) console.log(`  ✗ ${f}`);
  process.exit(1);
}
console.log("all wire invariants hold");
