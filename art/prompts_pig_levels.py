COMMON = ("Character evolution sheet for the video slot \"Piggy Casino\": the {who} from the attached reference images (the {pos} pig), growing richer and fancier in 5 levels. "
  "A strict row of 5 separate versions of the same pig, level 1 on the far left to level 5 on the far right, each centered in its own equal-width cell with clear empty white space between them. "
  "Every version in EXACTLY the same front-facing pose, framing and size: the pig seen from the waist up, sitting behind a rounded podium counter that spans the full width of the character, "
  "the podium the same size and at the same height in all five, the head at the same height, the face and expression recognizably the same pig. "
  "Match the attached reference images exactly in style: glossy high-detail 2.5D cartoon casino slot rendering, juicy saturated colors, polished gold, strong rim light, bright specular highlights, clean dark outlines, chunky friendly proportions. ")
END = " Isolated on a flat solid pure white background, no grid lines, no shadows on the background. No text, no numbers."
PIGS = {
 "levels_elvis": COMMON.format(who="singer pig with the black pompadour", pos="left, blue") +
  "Level 1: a simple young pig with neat short black hair and a plain white t-shirt, a plain small blue wooden podium. "
  "Level 2: black pompadour hair, a white shirt with a big collar, holding a plain silver microphone, a blue podium with a thin gold rim. "
  "Level 3: a white jumpsuit with a few blue rhinestones and a high collar, small gold sunglasses, a microphone, a glossy blue podium with gold rim and a small gold diamond emblem. "
  "Level 4: exactly the Elvis pig of the reference - big black pompadour, gold aviator sunglasses, white jumpsuit covered in blue and gold rhinestones, microphone, blue and gold podium with the gold diamond emblem. "
  "Level 5: the superstar - a shining gold jumpsuit covered in diamonds with a sapphire-blue cape, diamond-studded gold sunglasses, a golden microphone, a tiny gold crown on the pompadour, sparkles all around, a luxurious gold and sapphire podium with a big glowing diamond emblem." + END,
 "levels_showgirl": COMMON.format(who="showgirl pig with the feather headdress", pos="middle, pink") +
  "Level 1: a simple sweet pig girl with a small pink hair bow and a plain pink top, a plain small pink wooden podium. "
  "Level 2: a small pink feather hair clip, pearl stud earrings, a pink dress, a pink podium with a thin gold rim. "
  "Level 3: a medium magenta feather headband with a little ruby, a pearl necklace, a red sequin dress, holding a martini glass, a glossy pink podium with gold rim and a small gold heart emblem. "
  "Level 4: exactly the showgirl pig of the reference - huge magenta feather headdress with a ruby, pearl necklace and earrings, sparkly red dress, long dark-red gloves, martini glass, pink and gold podium with the gold heart emblem. "
  "Level 5: the diva - a gigantic gold and magenta feather headdress with a diamond tiara, a diamond necklace, a shining gold sequin gown, long gloves, a golden champagne coupe, sparkles all around, a luxurious gold and ruby podium with a big glowing heart emblem." + END,
 "levels_boss": COMMON.format(who="boss pig in the green tuxedo", pos="right, green") +
  "Level 1: a simple chubby pig with neat black hair in a plain green sweater vest over a white shirt, a plain small green wooden podium. "
  "Level 2: slicked black hair, a green waistcoat with a small green bow tie, a green podium with a thin gold rim. "
  "Level 3: a green suit jacket, green bow tie, a gold ring, a confident smirk, a glossy green podium with gold rim and a small gold spade emblem. "
  "Level 4: exactly the boss pig of the reference - slicked black hair, sly smile, green tuxedo with green bow tie, gold rings, green and gold podium with the gold spade emblem. "
  "Level 5: the kingpin - an emerald velvet tuxedo with gold lapels, a gold top hat, a thick gold chain, big diamond rings on both hands, a golden pocket watch, sparkles all around, a luxurious gold and emerald podium with a big glowing spade emblem." + END,
}
if __name__ == "__main__":
    import sys; print(PIGS[sys.argv[1]])
