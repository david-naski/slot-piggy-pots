"""The Piggy Show — Scenario prompts (Nano Banana 2.1, 2K, 2 images each).
Reference: the user's concept screen "Piggy Casino" (art/style-ref/ref_full.jpg + crops)."""

STYLE = (
    "Match the attached reference image exactly - it is this game's own concept art: the same glossy high-detail "
    "2.5D cartoon casino slot rendering, juicy saturated colors, polished gold, hot pink, magenta, purple, sapphire blue "
    "and emerald green accents, sparkles, strong rim light, bright specular highlights, clean dark outlines, chunky "
    "friendly proportions, front-facing, very readable at small size. Las Vegas pig casino theme."
)
WHITE = "Isolated on a flat solid pure white background, no grid lines, no shadows on the background."
GRID = "each centered in its own cell with generous empty white space around it, all in exactly the same rendering style."
BG_STYLE = (
    "Match the attached reference image exactly in style and mood - it is this game's own concept art: a high-detail "
    "2.5D cartoon casino slot background, glowing pink and purple neon light, golden chandeliers, soft painterly "
    "shading, sparkles and soft atmospheric depth."
)
T = "\"Piggy Casino\""

PROMPTS = {
    # name: (aspect, [refs], prompt)
    "sheet_high": ("1:1", ["ref_symbols.jpg", "ref_full.jpg"],
        f"Slot machine symbol sheet for the video slot {T}. A strict 3x3 grid of 9 separate game icons, {GRID} {STYLE} "
        "Row 1: (1) a square portrait tile with a gold frame and a purple background: the mob boss pig from the reference - "
        "pinstripe suit, black top hat, gold chain with a dollar sign, smoking a cigar, sly grin; (2) a square tile with a "
        "gold frame and a green background: a shiny black stretch limousine on a red carpet between velvet ropes, as in "
        "the reference; (3) a square tile with a gold frame and a blue background: a diamond-studded gold wristwatch on a "
        "red velvet cushion, as in the reference. Row 2: (4) two crossed green champagne bottles popping with foam and gold "
        "sparkles; (5) a pair of glossy red dice with white dots and a gold sparkle burst; (6) the WILD symbol: a red and "
        "gold hexagon badge with the word WILD in big chunky gold letters, as in the reference. Row 3: three round gold "
        "coins with a gem in the middle and a colored glow, as in the reference: (7) a gold coin with a big ruby-pink heart "
        "gem and a hot pink glow; (8) a gold coin with a big blue sapphire gem and a blue glow; (9) a gold coin with a big "
        "square emerald gem and a green glow. " + WHITE + " No text except WILD."),
    "sheet_low": ("1:1", ["ref_symbols.jpg"],
        f"Slot machine symbol sheet for the video slot {T}. A strict 3x3 grid of 9 separate game icons, {GRID} {STYLE} "
        "Row 1: (1) a glossy faceted ruby-red heart gem; (2) a glossy faceted purple-magenta diamond gem; (3) a glossy "
        "sapphire-blue club gem (card-suit shape). Row 2: (4) a glossy emerald-green spade gem (card-suit shape); (5) a big "
        "shiny gold coin with two little pig ears on top of its rim and a large plain smooth EMPTY flat center face with no "
        "picture and no text; (6) a happy pink piggy bank sitting on a heap of gold coins with a coin dropping into its "
        "slot, as in the reference. Row 3: (7) a round blue casino chip of sapphire and gold with a tiny gold microphone "
        "emblem at the top edge and a large plain EMPTY dark-blue center; (8) a round green casino chip of emerald and gold "
        "with a tiny gold dollar emblem at the top edge and a large plain EMPTY dark-green center; (9) a round pink casino "
        "chip of ruby and gold with a tiny gold heart emblem at the top edge and a large plain EMPTY dark-pink center. The "
        "four gems the same size, chunky, with bright reflections. " + WHITE + " No text."),
    "logo_jackpots": ("1:1", ["ref_top.jpg"],
        f"Game UI sheet for the video slot {T}. {STYLE} Top half: the game logo exactly as in the reference: the words "
        "\"PIGGY\" in chunky rounded glossy pink letters over \"CASINO\" in chunky rounded gold letters, on a diamond-shaped "
        "deep magenta badge with a thick gold rim, sparkles. Bottom half: four separate horizontal jackpot plaques in a 2x2 "
        "grid, each a rounded rectangle marquee sign with a gold frame lined with glowing light bulbs, its name in chunky "
        "letters along its top and a dark EMPTY value window in its middle, exactly like the reference: \"GRAND\" (gold "
        "letters, ruby red plaque), \"MAJOR\" (pink letters, purple plaque), \"MINOR\" (light-blue letters, blue plaque), "
        "\"MINI\" (green letters, green plaque). Every element clearly separated. " + WHITE + " No other text."),
    "pigs": ("16:9", ["ref_pigs.jpg", "ref_full.jpg"],
        f"Character sheet for the video slot {T}: the three pig hosts exactly as in the reference, side by side with clear "
        f"empty white space between them, each the same size, {STYLE} Each pig is shown from the waist up sitting behind "
        "its own short rounded glossy podium counter that spans the full width of the character, with a small gold gem "
        "emblem on the counter front. Left: the Elvis pig - black pompadour hair, gold aviator sunglasses, white jumpsuit "
        "covered in blue rhinestones with a high collar, holding a microphone, blue podium with a gold diamond emblem. "
        "Middle: the showgirl pig - a huge magenta feather headdress with a ruby, long eyelashes, pearl necklace, sparkly "
        "red dress, long dark-red gloves holding a martini glass, hot pink podium with a gold heart emblem. Right: the "
        "boss pig - slicked black hair, sly smile, green tuxedo with a green bow tie, green podium with a gold spade "
        "emblem. " + WHITE + " No text."),
    "coin_piles": ("16:9", ["ref_symbols.jpg"],
        f"Game asset sheet for the video slot {T}: a pile of gold coins growing in 5 levels. A strict row of 5 separate "
        f"piles left to right, {GRID} {STYLE} Level 1: three gold coins lying flat. Level 2: a small stack of gold coins. "
        "Level 3: a heap of gold coins with a few gems. Level 4: a big mound of gold coins with pink, blue and green gems "
        "and sparkles. Level 5: a towering overflowing mountain of gold coins and gems with a gold crown on top and big "
        "sparkles. All piles sit on the same bottom line, front view. " + WHITE + " No text."),
    "win_banners": ("1:1", ["ref_full.jpg", "ref_pigs.jpg"],
        f"Win celebration title sheet for the video slot {T}. A 2x2 grid of four separate win badges, {GRID} {STYLE} "
        "(1) \"BIG WIN\" on a hot pink Las Vegas marquee sign with a gold frame of light bulbs, crossed champagne bottles "
        "and gold coins behind it; (2) \"MEGA WIN\" on a purple and gold diamond-shaped casino sign with the pink piggy bank "
        "bursting with coins on top and gems flying; (3) \"EPIC WIN\": the mob boss pig in a pinstripe suit and top hat "
        "laughing and throwing gold coins in the air, rising behind a wide ornate red and gold banner reading EPIC WIN; "
        "(4) \"TOTAL WIN\" on a wide deep magenta plaque with a gold rim of light bulbs and a pair of red dice and a gold "
        "wristwatch on its corners. Chunky rounded glossy gold letters with a dark outline on every badge. " + WHITE +
        " No other text."),
    "bonus_cards": ("16:9", ["ref_pigs.jpg", "ref_full.jpg"],
        f"Three bonus feature title cards side by side for the video slot {T}, with clear empty white space between the "
        f"cards. {STYLE} Each card a tall rounded marquee panel with a gold frame lined with glowing light bulbs and its "
        "title in chunky glossy letters on top. Left card, hot pink: title \"COLUMN\", below it the showgirl pig with the "
        "magenta feather headdress blowing a kiss over stacks of gold coins in four columns. Middle card, sapphire blue: "
        "title \"COLLECT\", below it the Elvis pig with gold sunglasses singing into a microphone while a swirl of gold "
        "coins flies into a blue casino chip. Right card, emerald green: title \"MULTY\", below it the boss pig in a green "
        "tuxedo grinning behind a roulette table with glowing x2 x5 x10 chips. " + WHITE + " No other text."),
    "ui_bits": ("16:9", ["ref_top.jpg"],
        f"Game UI sheet for the video slot {T}. A strict row of 3 separate elements, {GRID} {STYLE} (1) a small square "
        "marquee sign with a gold frame lined with glowing light bulbs and a plain EMPTY dark purple center; (2) a wide "
        "rounded counter plaque with a gold frame lined with glowing light bulbs and a plain EMPTY dark magenta center; "
        "(3) a wide gold and magenta ribbon banner reading \"BONUS GAME\" in chunky glossy gold letters with sparkles. "
        + WHITE + " No other text."),
    "reel_frame": ("4:3", ["ref_full.jpg"],
        f"Slot machine reel frame for the video slot {T}, straight front view, exactly the frame of the reference: a thick "
        "polished gold frame with rounded corners and a thin inner gold line, sparkles on the corners, and a wide gold base "
        "platform below it with an art-deco ornament. " + STYLE + " The frame border is fairly thin (about 6 percent of "
        "the width). The large inner rectangle, proportions exactly 5 wide by 4 tall, is completely flat solid pure black "
        "with nothing in it. The area outside the frame is flat solid pure white. No text, no symbols, no reels, no pigs, "
        "no shadows on the background."),
    "bg_main": ("16:9", ["ref_full.jpg"],
        f"Landscape background art for the video slot {T}, 16:9. {BG_STYLE} The pig casino hall of the reference: purple "
        "walls, golden pig statues on columns, crystal chandeliers, rows of PIG JACKPOT slot machines on the left, "
        "roulette and card tables on the right, a swirling pink and purple carpet, pink neon light beams. The center of "
        "the image is calmer and less detailed (the slot reels will sit there); symmetrical composition. No characters "
        "in the foreground, no text, no UI, no slot reels."),
    "bg_main_p": ("9:16", ["ref_full.jpg"],
        f"Portrait (vertical, 9:16) mobile background art for the video slot {T}. {BG_STYLE} The pig casino hall of the "
        "reference: crystal chandeliers and pink neon beams at the top, golden pig statues on purple columns on the left "
        "and right sides, slot machines and card tables in the lower corners, a swirling pink and purple carpet at the "
        "bottom. The center from about 20 percent to 80 percent of the height is calmer and less detailed (the slot reels "
        "will sit there); symmetrical composition. No characters, no text, no UI, no slot reels."),
    "bg_bonus": ("16:9", ["ref_full.jpg"],
        f"Landscape bonus-game background art for the video slot {T}, 16:9. {BG_STYLE} The VIP high-roller vault of the "
        "pig casino at night: deep purple and midnight blue, a giant round gold vault door glowing behind, mountains of "
        "gold coins and gem piles on both sides, golden pig statues, magenta neon light and sparkles in the air. The "
        "center is calmer and darker (a game board will sit there); symmetrical composition. No characters, no text, no UI."),
    "bg_bonus_p": ("9:16", ["ref_full.jpg"],
        f"Portrait (vertical, 9:16) bonus-game background art for the video slot {T}. {BG_STYLE} The VIP high-roller "
        "vault of the pig casino at night: a giant round gold vault door glowing at the top, mountains of gold coins and "
        "gems on the left and right sides, golden pig statues, magenta neon light and sparkles. The center from about 20 "
        "percent to 80 percent of the height is calmer and darker; symmetrical composition. No characters, no text, no UI."),
    "font_glyphs": ("16:9", ["ref_top.jpg"],
        f"Bitmap font glyph sheet for the win counter of the video slot {T}. A strict grid of 5 columns and 3 rows, each "
        "glyph centered in its own cell with generous empty space around it. Row 1: the digits 0 1 2 3 4. Row 2: the "
        "digits 5 6 7 8 9. Row 3: a period, a comma, a lowercase x, and two empty cells. Every glyph in exactly the style "
        "of the jackpot numbers in the reference image: chunky rounded bold numerals, glossy cream-gold face with a bright "
        "highlight, warm orange bevel, thick dark purple-brown outline. All digits the same height and stroke weight, "
        "upright, no decoration around them. " + WHITE + " No other text."),
}

if __name__ == "__main__":
    import json, sys
    if len(sys.argv) > 1:
        print(PROMPTS[sys.argv[1]][2])
    else:
        json.dump({k: {"aspect": v[0], "refs": v[1], "len": len(v[2])} for k, v in PROMPTS.items()}, sys.stdout, indent=1)
