#!/usr/bin/env node
/**
 * Live wire-contract verification against a running engine.
 *
 *   node scripts/verify-engine.mjs [engineUrl] [spins]
 *   ENGINE=http://localhost:3000 SPINS=800 node scripts/verify-engine.mjs
 *
 * Drives /init + /spin for the gannicus game the way the client does and
 * asserts, per response, the invariants the presentation relies on:
 *   - balance evolves by -bet (paid spins only) + roundWin
 *   - Σ wins.win == roundWin (unless the max-win cap cut the round)
 *   - panel/panelNew are 5x3, panelNew == panel with the roaming wilds applied
 *   - roaming wilds: "10_<m>", m ∈ {1,2,3,5,10}; base game ∈ {2,3,5}; two per free spin
 *   - legal state transitions; freespins tick down by 1 or jump +5 (ladder stage)
 *   - scattersCollected only grows inside a bonus; MAIN_TO_BONUS has ≥3 scatters
 *   - every win coordinate is inside the grid; totalWin accumulates in the bonus
 * Also forces every rig in /init's rigData once (incl. the "Bonus" rig, playing the bonus out).
 */
const ENGINE = process.argv[2] || process.env.ENGINE || "http://localhost:3000";
const SPINS = parseInt(process.argv[3] || process.env.SPINS || "600", 10);
const GAME_ID = "gannicus";
const PLAYER = `verify-${Date.now()}`;
const BET = 1;
const EPS = 1e-6;

const LADDER = [1, 2, 3, 5, 20];
const MAIN_MULTS = [2, 3, 5];
const LEGAL = {
  MAIN: ["MAIN", "MAIN_TO_BONUS"],
  MAIN_TO_BONUS: ["BONUS"],
  BONUS: ["BONUS", "BONUS_TO_MAIN"],
  BONUS_TO_MAIN: ["MAIN", "MAIN_TO_BONUS"],
};

const errors = [];
const fail = (ctx, msg) => errors.push(`#${ctx.n} [${ctx.from}→${ctx.to}] ${msg}`);

async function post(path, body) {
  const res = await fetch(`${ENGINE}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`${path} ${res.status}: ${await res.text()}`);
  return res.json();
}

function check(ctx, prev, data, stats) {
  const paid = prev.state === "MAIN" || prev.state === "BONUS_TO_MAIN";
  // Rigged (cheat) spins deliberately use multipliers outside the natural ranges (x1, x20).
  const natural = !ctx.rigged;
  const expected = prev.balance - (paid ? BET : 0) + data.roundWin;
  if (Math.abs(expected - data.balance) > 0.005) fail(ctx, `balance ${prev.balance} → ${data.balance}, expected ${expected.toFixed(2)}`);

  if (!LEGAL[prev.state]?.includes(data.state)) fail(ctx, `illegal transition`);

  if (data.panel.length !== 5 || data.panel.some((r) => r.length !== 3)) fail(ctx, `panel not 5x3`);
  if (data.panelNew.length !== 5 || data.panelNew.some((r) => r.length !== 3)) fail(ctx, `panelNew not 5x3`);

  const wilds = data.randomWilds ?? [];
  const applied = data.panel.map((r) => [...r]);
  for (const w of wilds) {
    const [sym, mRaw] = w.symbol.split("_");
    const m = parseInt(mRaw ?? "1", 10);
    if (sym !== "10") fail(ctx, `wild symbol ${w.symbol}`);
    if (natural && !LADDER.includes(m)) fail(ctx, `wild multiplier ${m} not in ladder`);
    if (natural && paid && !MAIN_MULTS.includes(m)) fail(ctx, `base-game wild multiplier ${m}`);
    const { reel, row } = w.coordinates;
    if (reel < 0 || reel > 4 || row < 0 || row > 2) fail(ctx, `wild out of grid`);
    else applied[reel][row] = w.symbol;
    stats.maxMult = Math.max(stats.maxMult, m);
  }
  if (!paid && wilds.length !== 2) fail(ctx, `free spin with ${wilds.length} roaming wilds`);
  if (JSON.stringify(applied) !== JSON.stringify(data.panelNew)) fail(ctx, `panelNew != panel + wilds`);

  const sum = data.wins.reduce((t, w) => t + w.win, 0);
  const capped = data.totalWin >= 5000 * BET - EPS;
  if (!capped && Math.abs(sum - data.roundWin) > 0.011) fail(ctx, `Σwins ${sum.toFixed(2)} != roundWin ${data.roundWin}`);
  if (Math.abs(data.odd - data.roundWin / BET) > 0.011) fail(ctx, `odd ${data.odd} != roundWin/bet`);
  for (const w of data.wins) {
    for (const c of w.coordinates) if (c.reel < 0 || c.reel > 4 || c.row < 0 || c.row > 2) fail(ctx, `win coordinate out of grid`);
    if (w.payline === undefined || w.payline < 0 || w.payline > 19) fail(ctx, `win payline ${w.payline}`);
  }

  const sc = data.scatters?.coordinates?.length ?? 0;
  if (data.state === "MAIN_TO_BONUS" && sc < 3) fail(ctx, `MAIN_TO_BONUS with ${sc} scatters`);
  if (paid && data.state === "MAIN" && sc !== 0) fail(ctx, `MAIN response carries ${sc} scatters`);

  if (!paid) {
    const prevFs = prev.freespins ?? 0;
    const fs = data.freespins ?? 0;
    const delta = fs - (prevFs - 1);
    if (delta !== 0 && delta !== 5) fail(ctx, `freespins ${prevFs} → ${fs}`);
    if (delta === 5) stats.stageUps++;
    if ((data.scattersCollected ?? 0) < (prev.scattersCollected ?? 0)) fail(ctx, `scattersCollected decreased`);
    if (Math.abs(data.totalWin - (prev.totalWin + data.roundWin)) > 0.011 && !capped) fail(ctx, `totalWin not accumulating`);
    if (data.state === "BONUS_TO_MAIN" && fs !== 0) fail(ctx, `BONUS_TO_MAIN with ${fs} spins left`);
    stats.freeSpins++;
  } else {
    if (data.state === "MAIN_TO_BONUS") {
      if ((data.freespins ?? 0) !== 5) fail(ctx, `trigger awards ${data.freespins} spins`);
      if ((data.scattersCollected ?? 0) !== sc) fail(ctx, `scattersCollected ${data.scattersCollected} != ${sc} on trigger`);
      stats.bonuses++;
    }
    if (Math.abs(data.totalWin - data.roundWin) > 0.011 && data.state !== "BONUS_TO_MAIN") fail(ctx, `base totalWin != roundWin`);
    stats.paid++;
    if (data.roundWin > 0) stats.hits++;
    stats.wagered += BET;
  }
  stats.won += data.roundWin;
  if (wilds.length && paid) stats.mainWilds++;
}

async function main() {
  console.log(`engine ${ENGINE}, player ${PLAYER}, ${SPINS} spins`);
  const init = await post("/init", { gameId: GAME_ID, playerId: PLAYER });
  if (!init.bets.includes(BET)) throw new Error(`bet ${BET} not offered: ${init.bets}`);
  if (init.panel.length !== 5) errors.push(`/init panel not 5 reels`);
  console.log(`init ok: balance ${init.balance}, ${init.bets.length} bets, rigs: ${Object.keys(init.rigData).join(", ")}`);

  const stats = { paid: 0, freeSpins: 0, bonuses: 0, stageUps: 0, hits: 0, wagered: 0, won: 0, maxMult: 0, mainWilds: 0 };
  let prev = { state: init.state, balance: init.balance, freespins: 0, scattersCollected: 0, totalWin: 0 };
  let n = 0;
  let currentPlayer = PLAYER;

  const spinOnce = async (rig) => {
    const data = await post("/spin", { gameId: GAME_ID, playerId: currentPlayer, bet: BET, ...(rig ? { rig } : {}) });
    n++;
    check({ n, from: prev.state, to: data.state, rigged: !!rig }, prev, data, stats);
    prev = data;
    return data;
  };

  // Every rig once (the bonus rig is then played out so the whole feature is exercised).
  for (const rig of Object.keys(init.rigData)) {
    const data = await spinOnce(rig);
    let guard = 0;
    while (prev.state !== "MAIN" && prev.state !== "BONUS_TO_MAIN" && guard++ < 200) await spinOnce();
    if (prev.state === "BONUS_TO_MAIN") await spinOnce();
    console.log(`rig ${rig}: roundWin ${data.roundWin}, state ${data.state}`);
  }

  // Random play, keeping the balance topped up by re-initting a fresh player when low.
  while (n < SPINS) {
    if (prev.balance < BET * 2 && (prev.state === "MAIN" || prev.state === "BONUS_TO_MAIN")) {
      const fresh = await post("/init", { gameId: GAME_ID, playerId: `${PLAYER}-${n}` });
      prev = { state: fresh.state, balance: fresh.balance, freespins: 0, scattersCollected: 0, totalWin: 0 };
      currentPlayer = fresh.playerId;
    }
    await spinOnce();
  }

  const rtp = stats.wagered ? stats.won / stats.wagered : 0;
  console.log(
    `\n${n} spins (${stats.paid} paid, ${stats.freeSpins} free), ${stats.bonuses} bonuses, ${stats.stageUps} stage-ups, ` +
      `base hit rate ${(stats.hits / Math.max(1, stats.paid)).toFixed(3)}, main-game wild spins ${stats.mainWilds}, ` +
      `max wild mult x${stats.maxMult}, sample RTP ${(rtp * 100).toFixed(1)}%`,
  );
  if (errors.length) {
    console.error(`\n${errors.length} invariant violation(s):`);
    for (const e of errors.slice(0, 50)) console.error("  " + e);
    process.exit(1);
  }
  console.log("all invariants held");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
