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

- **Theme: 3 Piggy Hall** (logo `logo_hall_b`) — a luxury Las Vegas VIP lounge with a jazz stage (background `bg_music_a`; bonus: the hall's concert stage `bg_stage_a`), in the style of the
  user's concept screen `art/style-ref/ref_full.jpg`.
  Generated in Scenario, cut into layers and **rigged in Spine by script**: `art/README.md` is the whole
  pipeline (`art/cut.py` → `art/rigs.py` → `art/build_static.py` → `art/font.py`), prompts in `art/prompts.py`,
  every Scenario output in `art/gen/`. Open a rig in the Spine editor: Import Data `public/assets/spine/<rig>.json`, images `art/spine/images/<rig>/`.
- The new rigs keep the old rig **names, skins and animation names** (h1/h2/h3/hammer/axe/wild/chest, low_symbols
  L1-L4, coins gold/red/blue/green/bonus_*/x, chest_red/blue/green pots, grand/major/minor/mini with a `value`
  slot, big/mega/epic/total_win in/loop/out, logo idle_logo1/2), so the Spine code paths are unchanged.
  `trail_fx` and `panel` are still the old drop's rigs.
- Only coins, scatters (chips) and the wild glow when they land; the other symbols land without a glow.
- Reel / bonus symbols have NO idle loop: they rest in the setup pose and play only `impact` (land) and `match`
  (`SymbolView.rest()`, `addEmptyAnimation` back to setup). Pigs, jackpots, logo and banners keep their idles.
- The coin collect sends the coins one by one (`COIN_INTERVAL_S` in StateCollectCoins), the win readout climbing per
  coin; a quick stop sends the rest together at quick speed. The pig collectors are drawn BEHIND the panel; when a bonus triggers, its pig climbs straight to the top level (`PotView.celebrate`) and drops back to level 1 after the bonus.
- Landscape layout: the reel window spans `WINDOW_TOP..WINDOW_BOTTOM` (GameScene) — as big as the height allows; the logo and jackpot
  column shrink to fit beside it. Bonus board: only the bonus title (COLUMN / COLLECT / MULTY) above the grid, the column heads
  (collectors / multipliers) and the state line on the frame base below it. Win amounts are drawn 50 % larger than the kit's.
- The Collect symbol C (rig `chest`, skins `empty` / `full` = the gold pig with a coin pile beside it, `pigbank_pile_b`) switches to
  `full` after its collect (StateCollectCoins). Collected coins hide their values while they fly; StateWin's cleanup puts them back.
  the Multy collect symbol takes the coins one by one (`COLLECT_INTERVAL_S`), all at once after a slam stop.
- The win loop starts `WIN_LOOP_DELAY_S` (1 s) after the round's win presentation; a new spin cancels it.
- Respin counter: `decrementSpins()` when a respin starts; the first coin that lands puts it back to `BONUS_RESPINS` (`board.respinReset`);
  the server's `spinsLeft` is applied after each step. A failed respin restores the count before the retry.
- Bonus board: thin gold cell grid IN FRONT of the coins with stronger reel dividers; no running TOTAL is shown in any bonus; coins are 14 % larger than on the reels; a spinning cell
  shows the bonus's casino chip as a 5 % tease (`CHIP_CHANCE` in CellRoller, frames `chip-1..3`). Column bonus: a golden piggy bank
  under each reel (small until its column is collected, then it grows with a shake and its value pops in) (`pigbank-empty` / `pigbank-full` after its column is collected, the amount on it) and a pink light behind every column.
- Every rig draws its art in a slot named `base`; `SymbolView` measures only that slot (`spineFit`) and fits it
  onto the box its static frame (`symbols-*`) occupies in a cell. A new symbol needs an `ART` entry and nothing else.
- Panel geometry is in art pixels: base cell 118x110 (`panelFront`), bonus cell 121x112 (`panelBonus1`); both
  frames are the generated FRAME stretched onto the window (`FRONT_OFFSET` = the window centre from build_static.py).
- Symbol map: H1 boss pig tile, H2 limousine, H3 diamond watch, H4 champagne, H5 dice, L1-L4 heart/diamond/spade/club,
  W WILD badge, QH plain gold coin, C golden piggy bank (`pigbank_a`), S1 pink / S2 blue / S3 green casino chip (with its gem). Lows are
  30 % smaller than highs. Pots = the three pig hosts, each in 3 looks (levels at 10 / 25 scatters): stage outfit (level 1),
  the reference look (level 2), superstar / diva / kingpin (level 3), (no chips on the counters):
  chest_blue Elvis (Collect, blue chips), chest_red showgirl (Column, middle, pink chips), chest_green boss (Multy, green chips). Bonus chips: bonus_wolf blue (Collect coin),
  bonus_bull green (Multy collect), bonus_raven / x pink (Column multiplier).
- **Jackpots are named coin values**, not a separate mechanic: `JACKPOTS` in `features/game.ts`
  (GRAND 500x, MAJOR 200x, MINOR 100x, MINI 50x). `ctx.coinText(value)` returns the name for those
  values on ANY coin (base game and bonus board); `ctx.amountText` never does (collector heads, totals).
  The plaques show value × bet and celebrate when such a coin lands.
- Atlases are straight alpha (`pma:false`), pages are webp.
- The pots' growth (levels 1-5) is decoration: the engine keeps no pot state and rolls each
  scatter's conversion chance independently.
- Paylines are drawn (40 lines).
- Headless preview (Linux, no Vite): `scripts/preview/build-client.sh` + `server.mjs` (real engine class) + `shoot.mjs`
  (`base|column|collect|multy`, any viewport). The stub server holds ONE engine state: run shots one at a time.

## Known gaps

- The engine config has no `initPanel`: the launch grid is random pay symbols (can show a line).
- `/init` resets the session to MAIN, so a bonus interrupted by a reload is lost server-side.
- Music: the main theme is `art/audio/musicMain.wav` (the user's piggy-pots.wav) built into `public/assets/audio/audioSprite.mp3|json`
  by `npm run audio` (scripts/build-audio.mjs: ffmpeg, Howler `sprite` JSON like the other games' audiosprite builds) and loaded with
  the kit's `audio.loadSprite()` (slot-kit AudioManager sprite support — needs a kit release). Add more .wav files to art/audio to put
  them in the same sprite. The other sounds are still the Gannicus set.
- `Background3/4` and the old Viking frames still in `atlas/main` (`panelTall`, `bonusBg`, `multiplierBoard`,
  payline images, `axe/sword` icons) are unused; the old rigs are in `_obsolete/`.
- `prototype-old/` holds the earlier one-file prototype (not compiled); `public/assets/symbols` and
  `public/assets/bg` are its art (not loaded).
