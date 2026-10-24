# slot-gannicus (new) — Project Knowledge

**Gannicus** is a 5x3, 20-line video slot client: Vite 7 + TypeScript + **Pixi.js v8**
+ gsap + Spine (`@esotericsoftware/spine-pixi-v8`) + `@pixi/sound`. It is the
clean rewrite of `C:\Projects\slot-gannicus` (Parcel-era) onto the key-based
state-machine architecture used by `instant-cave` and the `slot-roman-glory` /
`slot-coin-collect` templates (see the `code-slot-client` skill).

**Server-authoritative.** The engine at `C:\Projects\engine` (`gameId: gannicus`)
decides every outcome; the client only replays `/spin` responses. It never
computes a win, a balance, or a feature decision.

## Commands

| Command | What |
|---|---|
| `npm run dev` | Vite dev server (port 5174) — expects the engine on `localhost:3000` (`cd C:\Projects\engine && npm run dev`) |
| `npm run build` | `tsc -b && vite build` — must exit 0 (strict, no unused locals) |
| `npm run typecheck` | `tsc -b` only |
| `npm run verify:engine [url] [spins]` | drives real spins against an engine and asserts the wire invariants (`scripts/verify-engine.mjs`) |
| `npm run smoke` | headless Chrome end-to-end run of the real client (boot, spin, forced bonus, turbo, autoplay, failed spin, portrait) with screenshots in `smoke-shots/` — needs `npm run dev` + the engine running |
| `npm run deploy` | build + firebase hosting |

URL params: `?engine=<url>` (engine override; default localhost when served locally, else the Cloud Run engine),
`?playerId=`, `?gameId=`, `?cheats=1` (show the rig/cheat button in production builds; always on in `dev`).

## Architecture in one breath

```
main.ts      Pixi app, single resize owner (util/Layout pushLayout) → IntroView → Game
Game.ts      builds SceneView(panel) + UIView, wires GameContext, registers states, go(Boot)
game/
  StateMachine.ts   key-based FSM (S map); states reference each other by key only
  GameContext.ts    blackboard: views+services readonly; response, serverState, displayBalance, bet, autoplay, turbo, rig
  states/           Boot → Idle ⇄ Spin → BonusIntro → FreeSpins ⇄ Spin → BonusOutro → Idle
panel/PanelView.ts  the reel panel + every awaitable presentation hook (beginSpin, presentWilds, stopReels,
                    showWins, startWinLoop, showScatterHit, collectScatters, bonus popups, quickStop)
panel/ReelView.ts, SymbolView.ts (per-type SymbolPool), PaylineView.ts
views/              WinPresenter (tiered celebration), MultiplierPanelView/MultiplierView (ladder),
                    BonusCounter/Intro/Win, RetriggerView, TorchView, ScatterProjectile, CoinParticles, SceneView
ui/UIView.ts        control bar + ListPopup popups + tap catcher; emits spin/stop/betChanged/autoplayArmed/cheatSelected/screenTap
ui/GameRules.ts     HTML rules page generated from /init paytable × bet + features/stages (never hardcoded pays)
server/             Connector (rejects on failure), types (wire contract mirror)
features/stages.ts  the multiplier ladder mirror of the engine's _checkMultiplier (presentation + rules text only)
audio/              AudioManager (@pixi/sound wrapper, music crossfade/duck) + sounds catalog
assets/assets.ts    manifest + two load phases through standard Pixi loaders (no custom atlas parsing)
```

Flow protocol: **stateful multi-call**. Each `/spin` is one spin; free spins are real
spins the player watches. `StateSpin.branch()` routes on `response.state`
(`MAIN | MAIN_TO_BONUS | BONUS | BONUS_TO_MAIN`, unknown → Idle). The bet is
charged only when the *requested-from* state is `MAIN`/`BONUS_TO_MAIN`
(`ctx.nextSpinIsFree`), which is also when the optimistic display debit happens.

## Conventions (don't break these)

- **States own their subscriptions and timers** (wired in `enter()`, killed in `exit()`), and every
  `await` inside a state is followed by `if (this.exited) return;`.
- **StateIdle's subscription lifetime is the input guard.** `UIView.setMode()` only changes looks.
- **Never strand the flow**: unknown server state → Idle; failed `/init` → error banner; failed `/spin`
  → roll back the display debit, land the reels on the last panel, cancel autoplay, Idle after 1.5 s.
- **Autoplay lives in `ctx.autoplay`** and is consumed by StateIdle (no synchronous button re-emits).
- **Quick stop** is one flag per spin inside PanelView (`quickStop()`): reels, waits, win celebration.
  Turbo = quick stop from the start of every spin. Stop button and screen tap both quick-stop.
- **Server truth for feature counters**: the ladder reconciles to `response.scattersCollected`, the
  counter to `response.freespins` (a jump above the expected value = retrigger toast).
- **No `setTimeout`** — all delays go through gsap (`util/timing.ts`).
- **Money**: `util/format.ts` (`fmt` for Text, `fmtPlain` for the bitmap win font), currency from /init.
- **Assets**: Spine rigs are `createSpine(key)`; frames `tex(sheet, frame)`; everything is listed in
  `assets/assets.ts`. Audio keys in `audio/sounds.ts`.

## Engine ↔ art contract notes

- The ladder is **1 / 2 / 3 / 5 / 20** in both the engine (`_checkMultiplier`, changed from x10 to
  x20 on 2026-10-24 to match the art) and `features/stages.ts`; the wild art ships exactly those skins
  (`w, x2, x3, x5, x20`). The x20 stage added ~3 pp of RTP, compensated engine-side by diluting the
  BONUS reel strips with low symbols (`src/core/tune-gannicus-scatters.ts`), back to ~96%. `SymbolView.setMultiplier` / `MultiplierView` still fall back to the plain
  skin plus a text label for any value without a skin, so a future engine change can't break the client.
- A base-game random-wild feature (torches, lit brazier, roaming wilds) resets when the next spin
  starts (`PanelView.beginSpin` with `keepWilds: false`) and when a bonus begins (`beginBonus`).
- Base-game random-wild multipliers are `{2, 3, 5}` (engine `weights.multiplierWeights`); the old
  client's rules text (20) was wrong and is now generated from `features/stages.ts`.
- `/init` always returns `state: MAIN`; StateBoot still handles a resumed bonus defensively.
