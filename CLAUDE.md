# slot-piggy-pots — Project Knowledge

**3 Piggy Pots** is a 5x4, 40-line video slot client: Vite 7 + TypeScript + **Pixi.js v8**
+ gsap + Spine (`@esotericsoftware/spine-pixi-v8`) + `@pixi/sound`. It started as a copy
of `slot-gannicus` (then named `slot-gannicus-new`) and keeps that client's architecture (key-based state machine +
GameContext blackboard, see the `code-slot-client` skill) and its UI kit.

**Server-authoritative.** The engine at `C:\Projects\engine` (`gameId: 3-piggy-pots`,
`src/engines/3-piggy-pots/engine.ts`) decides every outcome; the client only replays
`/spin` responses. It never computes a win, a balance, or a feature decision.

The game: paylines + **coin collect** (QH coins carry a value, a C chest pays every coin
in view) + **three hold & spin bonuses**, one per scatter / pot (S1 Column,
S2 Collect, S3 Multy) + **Golden Bet** (2x) + **Bonus Buy** (50x).

## Commands

| Command | What |
|---|---|
| `npm run dev` | Vite dev server (port 5174) — expects the engine on `localhost:3000` (`cd C:\Projects\engine && npm run dev`) |
| `npm run build` | `tsc -b && vite build` — must exit 0 (strict, no unused locals) |
| `npm run typecheck` | `tsc -b` only |
| `npm run verify:engine [url] [rounds]` | drives real rounds (normal / golden / buy / rigs, bonuses played out) and asserts the wire invariants (`scripts/verify-engine.mjs`) |
| `npm run smoke` | headless Chrome run of the real client (loading, intro, spins, coin collect, the 3 bonuses, golden bet, bonus buy, turbo+autoplay, failed spin, rules, portrait); screenshots in `smoke-shots/`. `ONLY=boot,bonusMulty` runs a subset. Needs `npm run dev` + the engine |
| `python scripts/import-assets.py "<art folder>"` | re-import an art drop (Cocos export: `atlas/`, `newSpine/`, `Textures/`) into `public/assets` |
| `npm run deploy` | build + firebase hosting |

URL params: `?engine=<url>` (engine override; default localhost when served locally, else the Cloud Run engine),
`?playerId=`, `?gameId=`, `?cheats=1` (show the RIG button in production builds; always on in `dev`).

## Architecture in one breath

```
main.ts        Pixi app, single resize owner (util/Layout pushLayout); scene sequence
scenes/        Scene.ts (showScene) · LoadingScene (bar) · IntroScene (logo, bonus cards, tap) ·
               GameScene (builds views + GameContext, registers states, owns ONLY the global listeners)
game/
  StateMachine.ts   key-based FSM (S map); states reference each other by key only
  GameContext.ts    blackboard: views+services readonly; response, round, displayBalance, bet,
                    autoplay, turbo, goldenBet, mode (one-shot), bonusType, bonusCells
  states/           RoundState (base: exited flag + quick-stop listeners + safety net) · TapWait
                    Boot → Idle → Spinning → Stopping → CollectCoins → Win → CollectScatters → RoundEnd
                    BonusIntro → BonusSpin ⟲ → BonusOutro
panel/         PanelView (reels + base-game hooks) · ReelView · SymbolView (+SymbolPool) · PaylineView
bonus/         BonusBoardView — the 5x4 hold & spin board and every bonus presentation hook
views/         PotsView (3 pots on the roof) · JackpotsView (4 plaques) · FxLayer (trails between views) · WinPresenter (tiered celebration) ·
               BonusPopups (BonusIntroView, TotalWinView) · BackgroundView
ui/            UIView (Gannicus control bar + Bonus Buy popup + Golden Bet toggle + RIG) · GameRules (HTML)
server/        Connector (rejects on failure) · types (wire contract mirror)
features/game.ts   symbols, bonus metadata, mode prices — presentation + rules text only
assets/assets.ts   manifest + two load phases through standard Pixi loaders
audio/         AudioManager + sounds catalog (still the Gannicus sound set)
```

### The flow

```
Idle ──spin / buy / rig──► Spinning   debit (cost of the mode), reels turn, /spin
                           Stopping   land the panel, stamp coin values
                           CollectCoins   coins fly into the chest (skips itself when no chest paid)
                           Win        payline highlight + tiered celebration of roundWin
                           CollectScatters   scatters fly into their pots; a triggered pot bursts
                           RoundEnd   reconcile, route on response.state
                             MAIN → Idle        MAIN_TO_HOLD → BonusIntro        HOLD → BonusSpin
BonusIntro ─tap─► BonusSpin (one /spin = one respin, re-enters itself on HOLD) ─HOLD_TO_MAIN─► BonusOutro ─tap─► Idle
```

Each state that has nothing to present transitions on immediately, so every round walks
the same chain. Flow protocol: **stateful multi-call** — the bet is charged on the
triggering request only; respins take no bet and pay on the last one.

### Request modes

The engine's `rig` field carries the mode: a `rigData` key (dev cheats), `"bet"` (Golden
Bet) or `"buy"` / `"buy:<1-3>"` (Bonus Buy). `ctx.mode` is a one-shot set by Idle;
`ctx.goldenBet` is the standing toggle; `ctx.nextMode` resolves them. The display debit is
`costOfMode(mode) × bet` (`features/game.ts` mirrors `goldenBet.cost` / `buy.cost`, which
/init does not carry).

## Conventions (don't break these)

- **States own their subscriptions and timers** (wired in `enter()`, killed in `exit()`), and every
  `await` inside a state is followed by `if (this.exited) return;`. Round-presenting states extend
  `RoundState` and only implement `run()`.
- **StateIdle's subscription lifetime is the input guard.** `UIView.setMode()` only changes looks.
- **Never strand the flow**: unknown server state → Idle; failed `/init` → error banner; failed `/spin`
  → roll back the display debit, put the reels back on `ctx.lastPanel`, cancel autoplay, Idle after
  1.5 s; a failed bonus respin retries (the server is inside the bonus); a response that carries
  `bonus` when the client expected a base spin joins the bonus (`StateSpinning`).
- **Autoplay lives in `ctx.autoplay`** and is consumed by StateIdle.
- **Quick stop** is one flag per round inside PanelView (`quickStop()` / `waitQuick()`), plus
  `winPresenter.skip()`; `ctx.quickStop()` does both. Turbo = quick from the start of every round
  and every respin. Stop button (also ends autoplay) and screen tap both quick-stop.
- **Views present, states decide.** Views never format money: states pass texts
  (`ctx.coinText(value)` = coin value × bet). Coin values on the wire are BET MULTIPLES;
  `win`/`roundWin`/`totalWin`/`balance` are currency.
- **Server truth on the bonus board**: after presenting a step, `board.reconcile(cells, collectors)`
  makes the board match `response.bonus.cells`.
- **No `setTimeout`** — all delays go through gsap (`util/timing.ts`).
- **Money**: `util/format.ts` (`fmt` for Text — the UI readouts AND coin faces; `fmtPlain` for the bitmap win font).
- **Assets**: Spine rigs are `createSpine(key)`; frames `tex("main" | "ui", frame)`; everything is listed
  in `assets/assets.ts`. Audio keys in `audio/sounds.ts`.

## Art notes

- The art drop is a Cocos Creator export (viking theme, logo "Treasure of Vikings").
  `scripts/import-assets.py` converts `atlas/main.plist` to a Pixi spritesheet and flattens the Spine
  folders. `newWins` supersedes `wins`.
- **Symbol placement is calibrated, not hand-tuned**: the rigs are not authored around their origin,
  so `SymbolView` measures each rig once (`util/spineFit.ts`) and fits it onto the box its static atlas
  frame (`symbols-*`) occupies in a cell. A new symbol needs an `ART` entry (rig, skin, frame) and nothing else.
- Panel geometry is in art pixels: base cell 118x110 (`panelFront`), bonus cell 121x112 (`panelBonus1`).
- Symbol map: H1 jarl, H2 berserker, H3 shieldmaiden, H4 hammer, H5 axe, L1-L4 heart/diamond/spade/club,
  W wild, QH gold coin, C chest, S1 raven / S2 wolf / S3 bull (pots red / blue / green).
- **Jackpots are named coin values**, not a separate mechanic: `JACKPOTS` in `features/game.ts`
  (GRAND 500x, MAJOR 200x, MINOR 100x, MINI 50x). `ctx.coinText(value)` returns the name for those
  values on ANY coin (base game and bonus board); `ctx.amountText` never does (collector heads, totals).
  The plaques show value × bet and celebrate when such a coin lands.
- Coin skins: QH `gold`; base-game scatters `red` / `blue` / `green`; bonus-board collectors
  `bonus_wolf` / `bonus_bull`; multiplier coin `x`. All coin skins are sized from the gold coin still.
- **Premultiplied alpha**: the reel-symbol rigs were exported with `pma:true` over straight-alpha PNGs.
  `import-assets.py` detects that from the pixels and rewrites those atlases to `pma:false`
  (coins, pots, jackpots, logo and trail really are premultiplied and stay as they are).
- The pots' growth (levels 1-5) is decoration: the engine keeps no pot state and rolls each
  scatter's conversion chance independently.
- Paylines are drawn (40 lines; the atlas only ships 9 payline images from another game).

## Known gaps

- The engine config has no `initPanel`: the launch grid is random pay symbols (can show a line).
- `/init` resets the session to MAIN, so a bonus interrupted by a reload is lost server-side.
- Sounds are still the Gannicus set; the art drop carried no audio.
- `Background3/4` (winter variants) and `panelTall`, `bonusBg`, `multiplierBoard`, the 9 payline
  images, `axe/sword` icons are imported but unused.
- `prototype-old/` holds the earlier one-file prototype (not compiled); `public/assets/symbols` and
  `public/assets/bg` are its art (not loaded).
