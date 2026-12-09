# Piggy Casino art pipeline (Scenario → layers → Spine)

The game's look comes from the user's concept screen (`art/style-ref/ref_full.jpg`). Every sheet was generated
in Scenario (Nano Banana 2.1, 2K, 2 images per prompt, the concept screen attached as the reference image);
prompts in `art/prompts.py`, every output in `art/gen/` (`_a` / `_b` = the two images of a prompt).

```
art/gen/*.png ──pick──► art/raw/<sheet>.png
   python art/cut.py           → art/cut/<NAME>.png + cut.json     (white bg out, grid split, despeckle, frame window)
   python art/rigs.py          → art/out/spine/<rig>.json|atlas|webp  + art/out/images/<rig>/*.png
   python art/build_static.py  → art/out/static/atlas/main.*, textures/*.jpg   (frames the code reads by name)
   python art/font.py          → art/out/static/fonts/winFont.*                 (bitmap win font)
copy art/out/spine → public/assets/spine, art/out/static/* → public/assets/*
```
`art/spinekit.py` writes Spine 4.2 skeleton JSON + atlases from Python; `art/fx.py` derives the effect layers.

## Picks
| sheet | file | sprites |
|---|---|---|
| sheet_high | sheet_high_a | H1 boss tile, H2 limo, H3 watch, H4 champagne, H5 dice, W, GEM_1..3 (heart / sapphire / emerald coins); S1-S3 are COMPOSED in cut.py: the bonus's casino chip with its gem coin inside |
| sheet_low | sheet_low_a | L1 heart, L2 diamond, L4 club, L3 spade, QH gold coin (pig ears masked off: `round_coin`), C piggy bank, COLLECT_BLUE / COLLECT_GREEN / MULT chips |
| logo_jackpots | logo_jackpots_b | LOGO, JP_GRAND/MAJOR/MINOR/MINI marquees |
| pigs | pigs_b | PIG_ELVIS / PIG_SHOWGIRL / PIG_BOSS (reference for the level sheets; v1 rigs) |
| levels_elvis / levels_showgirl / levels_boss | levels_*_a | ELVIS_1..5, SHOWGIRL_1..5, BOSS_1..5 (prompts: `prompts_pig_levels.py`; podium lines: `cut/podium_tops.json`) |
| coin_piles | coin_piles_a | PILE_1..5 (pot levels) |
| win_banners | win_banners_b | WIN_BIG, WIN_MEGA, WIN_EPIC, WIN_TOTAL |
| bonus_cards | bonus_cards_b | CARD_COLLECT, CARD_COLUMN, CARD_MULTY (titles → bonusWolf/Raven/Bull frames) |
| ui_bits | ui_bits_a | HEAD_SIGN (respin badge, bonus popup), COUNTER (column heads, board plate), BONUS_BANNER |
| reel_frame | reel_frame_a | FRAME (window measured → panelFront / panelBonus1) |
| bg_main / bg_bonus | bg2/bg_main4_day (bg_main3_b edited: daytime windows, no spotlights) / bg2/bg_bonus3_a (bg_main3_b edited: night, show lights, neon, confetti), both MIRRORED on export so the stage is on the right; Nano Banana 3, 2K, references: a game screenshot + the previous lounge | Background1 / Background2 (2048 wide jpg) |
| logo_hall | logo_hall_b | LOGO "3 PIGGY HALL" |
| font_glyphs | font_glyphs_b | winFont |

## Rigs (same names, skins and animations as the Viking rigs they replaced)
| rig | art | layers | animations |
|---|---|---|---|
| h1 h2 h3 hammer axe wild chest | one symbol | glow (add) · base · shine0-5 (add, clipped band) · flash (add) · 4 stars | idle · impact · match (chest also match1) |
| low_symbols | skins L1-L4 | same, per skin | idle · impact · match |
| coins | skins gold red blue green bonus_wolf bonus_bull bonus_raven x | same, per skin | idle · impact · match · transitionWolf · transitionBull |
| chest_blue / chest_red / chest_green (REPLACED 2026-12-09 by the PSD rigs, see CLAUDE.md) | Elvis / showgirl / boss pig, **3 levels** = sheet looks 3, 4, 5 (`ART_LEVELS` in rigs.py; looks 1-2 of the level sheets are skipped) | halo1-3 (add) · podium1-3 · char1-3 = weighted grid mesh (torso + head bones, the head sways without seams) · pile1-3 = 2 / 3 / 5 of the bonus's casino chips on the counter · pileFlash · flash1-3 · 6 stars | idle1-3 · collect1-3 · transform1_2, transform2_3 (white flash, swap the pig, squash) · match1-3 |
| grand major minor mini | marquee plaque | glow · base · `value` slot (amount text) · lights (bulbs, add) · flash | idle · idle_active · match |
| big_win mega_win epic_win total_win | banner | rays (add, spins) · glow · base · shine0-7 · flash · 8 stars | in · loop · out |
| logo | logo | glow · base · shine0-7 · 5 stars | idle_logo1 · idle_logo2 |

Open a rig in the Spine editor: Spine → Import Data → `public/assets/spine/<rig>.json`, images folder `art/spine/images/<rig>/` (the scripts write fresh copies to `art/out/`).

Low symbols L1-L4 are drawn 30 % smaller than the highs (their `symbols-L*` stills are 196 px on the 367 canvas; the rigs are fitted onto those boxes).

Art fixes in cut.py: `strip_burst` removes the painted explosion behind H4 champagne / H5 dice; `round_coin` masks the QH ears off; no `clear_holes` on symbols (it punched white highlights). font.py: `clear_counters` clears only the digits' counters (white regions ringed by the dark outline), never the glossy highlights.
