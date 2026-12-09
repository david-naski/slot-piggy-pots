# slot-piggy-pots — Project Knowledge

**The Piggy Show** (working title 3 Piggy Pots; the repo, the Firebase project and the engine `gameId: 3-piggy-pots` keep the old name) is a 5x4, 40-line video slot client: Vite 7 + TypeScript + **Pixi.js v8**
+ gsap + Spine (`@esotericsoftware/spine-pixi-v8`) + `@pixi/sound`. It started as a copy
of `slot-gannicus` (then named `slot-gannicus-new`) and keeps that client's architecture (key-based state machine +
GameContext blackboard, see the `code-slot-client` skill) and its UI kit.

**Server-authoritative.** The engine at `C:\Projects\engine` (`gameId: 3-piggy-pots`,
`src/engines/3-piggy-pots/engine.ts`) decides every outcome; the client only replays
`/spin` responses. It never computes a win, a balance, or a feature decision.

The game: paylines + **coin collect** (QH coins carry a value, a C chest pays every coin
in view) + **three hold & spin bonuses**, one per scatter / pot (S1 Column,
S2 Collect, S3 Multy) + **Bonus Bet** (2x) + **Bonus Buy** (50x).

## Commands

| Command | What |
|---|---|
| `npm run dev` | Vite dev server (port 5174) — expects the engine on `localhost:3000` (`cd C:\Projects\engine && npm run dev`) |
| `npm run build` | `tsc -b && vite build` — must exit 0 (strict, no unused locals) |
| `npm run typecheck` | `tsc -b` only |
| `npm run verify:engine [url] [rounds]` | drives real rounds (normal / golden / buy / rigs, bonuses played out) and asserts the wire invariants (`scripts/verify-engine.mjs`) |
| `npm run smoke` | headless Chrome run of the real client (loading, intro, spins, coin collect, the 3 bonuses, bonus bet, bonus buy, turbo+autoplay, failed spin, rules, portrait); screenshots in `smoke-shots/`. `ONLY=boot,bonusMulty` runs a subset. Needs `npm run dev` + the engine |
| `python scripts/import-assets.py "<art folder>"` | re-import an art drop (Cocos export: `newSpine/`, `Textures/`; its `atlas/` is no longer used) into `public/assets` |
| `npm run atlas [sheet]` | pack `src/assets/<sheet>/**` into `public/assets/atlas/<sheet>.webp|json` (sharp; trimmed, multi-page past 4096; also the first step of `npm run build`) |
| `npm run audio` | build `src/audio/*` into the audiosprite `public/assets/audio/audioSprite.mp3|json` (ffmpeg-static; byte-identical `name(1).wav` copies skipped) |
| `npm run deploy` | build + firebase hosting |
| `python -I scripts/import-ui-psd.py [ui-psd folder]` | re-import the artist's stage art (PSD layer export) into `src/assets/stage/` + `src/resources/stageArt.ts`, then `npm run atlas stage` |
| `npm run spine` | Spine skeleton preview on port 5190: pick a rig in `public/assets/spine`, an animation and a skin (`scripts/spine-preview`) |

URL params: `?engine=<url>` (engine override; default localhost when served locally, else the Cloud Run engine),
`?playerId=`, `?gameId=`, `?cheats=1` (show the RIG button in production builds; always on in `dev`).

## Folders

Sources only in `src/assets` and `src/audio`, no code: `src/assets/<sheet>/` holds the images of each Pixi sheet
(`loading` the loading-bar frame, `ui` the control bar, `stage` the PSD layers, `signs` the marquee) and `npm run atlas`
packs them; `src/audio/` holds the sounds and their spec and `npm run audio` builds the sprite. Build tools live in
`scripts/`, the asset and sound code in `src/resources/`. Generated outputs are in `public/assets`.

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
ui/            UIView (re-export of the kit control bar) · BonusCard (the Bonus Buy card faces) ·
               GameRules (Paytable / Features / Rules pages from the kit's info builders + local jackpot / payline / bonus CSS)
server/        Connector (rejects on failure) · types (wire contract mirror)
features/game.ts   symbols, bonus metadata, mode prices — presentation + rules text only
resources/     assets.ts (manifest + two load phases through standard Pixi loaders) · stageArt.ts (generated) · sounds.ts · AudioManager.ts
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

The engine's `rig` field carries the mode: a `rigData` key (dev cheats), `"bet"` (Bonus
Bet) or `"buy:<1-3>"` (Bonus Buy: the player picks the bonus; there is no random buy). `ctx.mode` is a one-shot set by Idle;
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
  in `resources/assets.ts`. Audio keys in `resources/sounds.ts`.

## Art notes

- **Theme: The Piggy Show** (logo rig `logo` built by the SlotPipeline animator from `Logo.psd`: `spine/src/build_logo.py`, units = export px, origin = plaque centre, `idle_logo1` 4 s → `idle_logo2` 2.8 s; placed at the PSD position `LOGO_AT` in GameScene) — a luxury Las Vegas VIP lounge with a jazz stage (backgrounds `art/gen/bg2/bg_main4_day` / `bg_bonus3_a`, mirrored on export: one lounge with the jazz stage on the right — daytime windows and no show lights in the main game, night with spotlights, neon and confetti in the bonus), in the style of the
  user's concept screen `art/style-ref/ref_full.jpg`.
  Generated in Scenario, cut into layers and **rigged in Spine by script**: `art/README.md` is the whole
  pipeline (`art/cut.py` → `art/rigs.py` → `art/build_static.py` → `art/font.py`), prompts in `art/prompts.py`,
  every Scenario output in `art/gen/`. Open a rig in the Spine editor: Import Data `public/assets/spine/<rig>.json`, images `art/spine/images/<rig>/`.
- **Stage art is the artist's layered PSDs** (reel frame + arch, the three bonus panels with title / stone, jackpot scoreboard,
  multiplier plates, Column piggy banks, respin badge), exported by the art agent to
  `C:/Projects/SlotPipeline/projects/3-piggy-pots/art/layers/ui-psd` (+ `manifest.json`). `python -I scripts/import-ui-psd.py`
  writes the layers to `src/assets/stage/` (sheet `stage`, `npm run atlas stage`) and generates `src/resources/stageArt.ts` (`STAGE`: frames, centres,
  text styles, geometry). Units there are EXPORT px from the reel-window centre; `views/stageSprite.ts` maps them to panel
  units (`STAGE_UNIT` = 118 x 5 / window width) and builds the sprites / texts. Never copy manifest numbers into a view.
  The artist's font (Phosphate) is not available: dynamic texts use `FONTS.text` at the artist's capital height.
  Still old: the portrait jackpot plaques (`grand/major/minor/mini` rigs), `panel` rig unused.
- **Symbols and win banners are the artist's final Spine exports** (2026-12-09), imported with
  `python scripts/import-final-rigs.py <symbols folder> <wins folder>` (lowercase file names; the exports are premultiplied,
  the script un-premultiplies the pages and writes `pma:false`). One rig per symbol
  (`h1_boss`, `h2_limo`, `h3_watch`, `champagne`, `dice`, `hearts`, `diamonds`, `spades`, `clubs`, `wild`, `piggy_bank`,
  `coin`, `scatter_red/blue/green`), animations `idle` (a still pose) / `land` / `match`; banners `big/mega/epic/total_win`
  with `in` / `loop` / `out`. The portrait jackpot plaques and `panel` are still the scripted / old rigs;
  the scripted symbol and win rigs they replaced are in `_obsolete/spine-scripted/`.
- **Pots (`chest_blue` / `chest_red` / `chest_green`)** are layered skeletal rigs built from `Render-Sketch-Game-Pig.psd` (2026-12-09) by the
  SlotPipeline agents: parts, builder (`spine/src/build_collectors.py`) and handoffs in `C:\Projects\SlotPipeline\projects\3-piggy-pots`.
  Do NOT copy the pigs from `art/rigs.py` over them. The previous rigs and layout are in `_obsolete/collectors-before-psd/`.
- Only coins, scatters (chips) and the wild glow when they land; the other symbols land without a glow.
- Reel / bonus symbols rest in the setup pose and play only `land` and `match` (`SymbolView.rest()`).
  Pigs, jackpots, logo and banners keep their idles.
- The coin collect sends the coins one after another as gold `FxLayer.comet()`s (the next leaves when the previous hits), the win readout climbing per
  coin; a quick stop sends the rest together at quick speed. The pig collectors are drawn IN FRONT of the panel, their counters on the top bar of the reel frame; when a bonus triggers, its pig climbs straight to the top level (`PotView.celebrate`) and drops back to level 1 after the bonus.
- Landscape layout follows the PSD (GameScene): its canvas fitted to the stage height puts the reel window top at y -211; the panel
  shrinks about that top (to ~95 %) until the frame's tray clears the control bar (`BAR_TOP`). Scoreboard and respin badge stand at
  their PSD places relative to the panel; on a narrow window the scoreboard shrinks towards the frame. Portrait: window + frame walls
  fill the width, plaque rigs in a row on top, respin badge right of the title arch. The bonus board uses the panel's scale and
  position: title arch above the window, the column heads (Multy plates / Column piggy banks) on the tray below it, no state line.
  Win amounts are drawn 50 % larger than the kit's.
- The Collect symbol C (`piggy_bank`) has one look (its rig has no `full` skin, so the switch after a collect is a no-op). Collected coins hide their values while they fly; StateWin's cleanup puts them back.
  the Multy collect symbol takes the coins one by one (`COLLECT_INTERVAL_S`), all at once after a slam stop.
- The win loop starts `WIN_LOOP_DELAY_S` (1 s) after the round's win presentation; a new spin cancels it.
- Respin counter: `decrementSpins()` when a respin starts (before the request); a coin that stops puts it back to `BONUS_RESPINS` once its `land` animation has played (`board.respinReset`);
  the server's `spinsLeft` is applied after each step. A failed respin restores the count before the retry.
- Bonus board: thin gold cell grid IN FRONT of the coins with stronger reel dividers; no running TOTAL is shown in any bonus; coins are 14 % larger than on the reels; a spinning cell
  shows the bonus's casino chip as a 5 % tease (`CHIP_CHANCE` in CellRoller); its passing gold coins carry random values, jackpot skins
  included (`rollFaceWeights` in features/game: the engine's `qhMultipliers` values + Bonus1 weights mirrored, tilted to higher values by
  value^0.5; in Collect only values from the current level up). A cell that stops on a coin shows its real value as it slides in.
  Collect bonus: the coin level strip on the tray (`CollectLevelView`: one Collect coin per Collect so far, side by side, the removed low coins
  crossed out, COINS FROM the lowest coin, whose value updates), from the step's `tier` / `tierRange`. The respin counter sounds only when it resets, not when it counts down. Column bonus: the artist's piggy bank
  under each reel (the empty look until its column is collected, then the full look, drawn at `FULL_SCALE` and `FULL_DROP` lower so it clears the bottom-row coin, grows in with a shake and its amount pops in) and a pink light behind every column.
- The symbol rigs share one scale and origin (a high tile is 1024 units wide), so `SymbolView` draws them all at
  `RIG_SCALE`; coins and scatters get `COIN_BOOST` on top. A new symbol needs an `ART` entry and nothing else.
- The `coin` rig's skin follows its value (`SymbolView.setValue`): `default` plain, `normal` with the value plate
  (the amount is drawn on it), `grand/major/minor/mini` with the jackpot name as art (no text). The bonus-board
  specials are the scatter rigs with the value over the middle.
- Stills (bonus-board spinning cells, rules page) are rendered from the rigs: `SymbolView.still(renderer, id)`.
  The intro cards use high-resolution scatter stills (`textures/introCoin1..3.webp`, `python -I scripts/import-intro-coins.py <Symbols.psd>`).
- Win banners: the amount stays at one place (`AMOUNT_Y`) through BIG → MEGA → EPIC; each rig is moved so its `counter_glow` bone is under it (WinPresenter). winFont's digits are taller than its lineHeight, so the banner amount is anchored at the digit centre (`DIGIT_ANCHOR_Y`). TotalWinView: `AMOUNT_Y` in rig units.
- Panel geometry is in art pixels: one cell is 118 x 105.3 (`SYMBOL_W`, `SYMBOL_H` from the artist's 1103.25 x 787.5 window), uniform
  columns and rows centred on the window (the artist's dividers are ~1 px off; ignored), the same for the base panel and the bonus board.
  The reel mask is exactly the window; `panel_bg` is drawn 3 px larger under the frame. `SYMBOL_SCALE` = 1.01 (a 2-3 px gap between two
  high tiles) x 0.97 (3 % smaller, the user's request).
  The bonus board draws its own cell grid (`buildCellGrid`), not the artist's `grid.png` (uneven rows).
- Jackpot scoreboard (landscape): the row glows are hidden at rest and light up only when a coin of that jackpot lands (`celebrate`), then fade out.
- Symbol map: H1 boss pig tile, H2 limousine, H3 diamond watch, H4 champagne, H5 dice, L1-L4 heart/diamond/spade/club,
  W WILD badge, QH gold pig coin, C pink piggy bank, S1 red / S2 blue / S3 green gem coin. Pots = the three pig hosts,
  each in 3 looks (levels at 10 / 25 scatters): chest_blue Elvis (Collect), chest_red showgirl (Column, middle),
  chest_green boss (Multy). Bonus board: blue gem coin = Collect coin, green = Multy collect, red = Column multiplier.
- **Jackpots are named coin values**, not a separate mechanic: `JACKPOTS` in `features/game.ts`
  (GRAND 500x, MAJOR 200x, MINOR 100x, MINI 50x). `ctx.coinText(value)` returns the name for those
  values on ANY coin (base game and bonus board); `ctx.amountText` never does (collector heads, totals).
  The plaques show value × bet and celebrate when such a coin lands.
- Every atlas is straight alpha (`pma:false`). Pages are webp.
- A scatter flies to its pig as `FxLayer.comet()` in the bonus's tint: a sparkle trail, then a burst of sparks (no ring). The base-game coin collect and the bonus-board flights (Multy collect, column multipliers) use the same comet; the `trail_fx` rig is retired (`_obsolete/spine-scripted/`).
- Bonus respin: the cells stop row by row (top row left → right, then the next row); a coin that stops plays `land` then `match` (`SymbolView.landThenMatch`).
- Bonus intro popup: the marquee sign `introSign` + `introSignLights` (sheet `signs`: `python art/signs.py` writes `src/assets/signs/`, then `npm run atlas signs`; from the Scenario pair in `art/gen/signs`: bulbs off / on, widened by tiling one bulb period); `MarqueeLights` lights the bulbs one by one (chase, blink, pulse). Bulb positions: `src/views/signData.ts` (generated).
- Bonus-board chips (Collect / Multy collect / Column multiplier) show their value under the gem (`CHIP_VALUE_Y`).
- Bonus intro popup (`BonusIntroView`): the sign drops in from above with a bounce; the upper half is a picture of the mechanic built from the live art (`demo(type)`: coins / chips with example multiples, the Column bank, the Multy plates, a crossed-out low coin for Collect), popping in piece by piece; the lower half is the text area, where the text takes the largest of `TEXT_SIZES` that fits `TEXT_AREA`.
- Multy plates stand `MULT_DROP` export px below their PSD place (clear of the bottom-row coins) and change in a wave, left to right
  (`MULT_WAVE_S` apart): each plate pops and its number drops in (`BonusBoardView.setColumnMultipliers`).
- The pots' growth (levels 1-5) is decoration: the engine keeps no pot state and rolls each
  scatter's conversion chance independently.
- Bonus Bet: the kit `BonusBetButton` (orange disc + capsule in the spin/buy button style) carries its description ("{x}x BONUS CHANCE"); `x` is `/init` `bonusBet.bonusChanceMultiplier` (engine `getBonusBetInfo`), pushed through `ctx.setBonusBetChance` → `ui.setBonusBetChance`; without it the line reads "MORE BONUSES".
- Bonus Buy cards are built in code from the current art (`ui/BonusCard.ts`): the PSD bonus title (`stage` `bonus/<name>/title`), the pot's pig rig in its top look (`idle3`, live in the popup) and the high-resolution special coin (`introCoin<type>`). The rules page renders the same cards as stills. Only the banner is a texture (`textures/buyBanner.webp`, from `art/cut/BONUS_BANNER.png`). The old `art/cut/CARD_*.png` are not used.
- The UI comes from slot-kit (control bar, BonusBetButton, BuyPopup, InfoPopup, HistoryView, info page builders); this game's plum/gold look is the kit's default `THEME`. Buy choices pass `card: () => buyCard(type)`; history rounds carry `kind`.
- Paylines are drawn (40 lines).
- Base-game tips rotate on the frame tray under the reels (`panel/TrayTips.ts`, as slot-odyssey's info board); a payline caption takes their place during the win loop.
- Portrait jackpot plaques sit just above the pigs (`PotsView.top`), never closer than `PORTRAIT_TOP_MARGIN` to the screen top.
- Headless preview (Linux, no Vite): `scripts/preview/build-client.sh` + `server.mjs` (real engine class) + `shoot.mjs`
  (`base|column|collect|multy`, any viewport). The stub server holds ONE engine state: run shots one at a time.

## Known gaps

- The engine config has no `initPanel`: the launch grid is random pay symbols (can show a line).
- `/init` resets the session to MAIN, so a bonus interrupted by a reload is lost server-side.
- Sound: every sound is one region of the audiosprite (`npm run audio`), loaded behind the loading bar with the kit's `audio.loadSprite()`.
  The sources and the spec are in `src/audio/` (`Piggy Casino - Sound Documentation (v3).xlsx`; all 49 sounds delivered 2026-12-09);
  the catalog `resources/sounds.ts` uses the spec's names and every documented moment is wired. Loops = the spec's "Looping Sounds"
  sheet (`SPRITE_SOUNDS`). Music: SND_Background (base) → SND_Bonus_Idle (bonus intro popup) → SND_Bonus_Background (respins) →
  SND_Bonus_Summary (total win). In the bonus, plain coins land with SND_Bonus_CoinLand; in Column the coin that fills its column
  plays SND_Bonus_Column_CoinLand. SND_Bonus_JackpotCollect plays as the plaques update, 0.4 s after the jackpot coin's land;
  bonus respins play SND_Spin like the reels. No place for SND_Introduction_EntrySlide (the intro has no feature toggle). Win sounds:
  < 1x Win1, count-up Win2 (< 5x) / Win3, Big/Mega/Epic. Win timings follow the sounds (`soundSeconds`, region lengths read at load):
  the count runs for the tier track (Big/Mega/Epic: 3 s shorter, the amount holding while the track finishes); the End sting plays only
  when a quick stop cut the track. A banner win climbs
  BIG → MEGA → EPIC (at 30x / 60x) under the final tier's one track, as in slot-gannicus. Every count-up runs SND_CountUp and ends with SND_CountUpEnd.
  Never call `audio.stopAll(key)` on a sprite key: it stops the whole sprite file, music included.
- `Background3/4` and `textures/panelBack.jpg` are unused; the old rigs are in `_obsolete/`.
- `prototype-old/` holds the earlier one-file prototype (not compiled); `public/assets/symbols` and
  `public/assets/bg` are its art (not loaded).
