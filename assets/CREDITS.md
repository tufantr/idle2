# Art credits

`sprites.png` is packed by `tools/atlas.py` from the tile set of **Dungeon Crawl Stone Soup**
(https://github.com/crawl/crawl, `crawl-ref/source/rltiles`), whose tiles and artwork are released
under the **CC0 1.0 Universal** public-domain dedication (see the project's LICENSE: "Public
Domain|CC0: most of tiles"; details at https://github.com/crawl/tiles). Some of those tiles derive
from the public-domain **RLTiles** set (http://rltiles.sf.net).

The mapping from this game's monsters, equipment and hero layers to DCSS tiles is in
`tools/atlas.py`. The draconian "dragonkin" are flattened from a DCSS base and job layer.

The resource icons in the same sheet come from `tools/resource_art.py`. Gems, potions, meat, fruit,
herbs and the bait worm are DCSS tiles (CC0, as above), several recolored per tier. Ores, bars,
logs, fish, shrimp, lobster, bowls and the crops are drawn pixel by pixel by that script, in the
tiles' manner, and are original to this project. The pets are DCSS creatures (one, the fish, is the
drawn trout), and the farm plot's mound and sprout are drawn by the same script.

The perk badges are DCSS spell and god icons (CC0, as above: Sure Blade, Charming, Haste, Fedhas's
Grow Oklob, Zin's Recite, Cheibriados's Temporal Distortion) and DCSS items (a meat chunk, browned; a
gold pile; the Crown of Vainglory) set in a gold frame drawn by `tools/resource_art.py`. The axe, the
bow and the daily crate (the Box of Beasts) are DCSS items, the settings cog is cut from the Invent
Gizmo ability icon, and the hero's hoe keeps the haft of the DCSS scythe. The pickaxe, hoe, fishing
rod and tinderbox icons are drawn by the same script and are original to this project.

Of the agility obstacles, the rope swing (the DCSS bullwhip), the cargo net (the throwing net,
recolored), the gap leap (the Seven-League Boots), and the textures of the mud pit and the lava
crossing (DCSS floor tiles) come from DCSS; the other obstacles and the campfire are drawn by
`tools/resource_art.py` and are original to this project.

The hero's looks (`hero/look/*`) are DCSS player bases and hairstyles (CC0, as above), listed in
`src/data/looks.js`.

The small glyphs beside numbers (`icon/*`) are DCSS status icons (CC0, as above: the heart, Slowed's
hourglass, the new-stair star, Vengeance, Still Winds, Strong Willed, Sticky Flame, Dazed and
Sleeping) blown up at whole scales; the skull, the padlock, the die and the turning arrow are drawn
pixel by pixel in `tools/resource_art.py` and are original to this project.

`backdrops/*.webp` are painted by `tools/backdrops.py` from noise, gradients and glow; the interiors
(caves, volcano, frost, abyss, dungeon, workshop) also tile DCSS floor and wall tiles (CC0, as above).

`paint/*.webp` are AI-generated with Google Gemini from the prompts in `docs/art/gemini.md`,
then scaled by `tools/paint.py`: the seventeen backdrops, the eight dungeons (warren, depths,
stronghold, lair, citadel, maw, necropolis, hellforge; the maw painted in October 2026, with a small
figure on its horizon painted out by hand), the end boss's Cradle (December 2026), the fifteen strata of the Abyss (weeping, bone, ember,
frozen, writhing, shadow, storm, starless, iron, hollow, choir, glass, rot, rift, pandemonium; painted
in October 2026), the pictures for cards and banners (market, shrine, hall, festival, clanhall,
farm, course; the farm and the course are also the Farming and Agility stages), the world map, and
the ten rooms behind the menus' panels (guild hall, armory, chest, storeroom, vault, library,
study, supply table, war table, and the Charm Maker's bench, painted in October 2026), and the five
stages of the Clan Hall (camp, longhouse, great hall, keep, citadel: one clearing, painted in October 2026).

`paint/cards/*.webp`, the ninety pictures on the action cards, are AI-generated with Google Gemini
too, nine to a sheet from the prompts in `tools/cards.py`, and cut out and scaled by that script.
The three kinds of potion (combat, dungeon and skill, each card shared by its six tiers) were painted the
same way in October 2026, on an eleventh sheet of three tries at each (`cards11` in `tools/cards.py`, the
best of each row kept); the potions' eighteen icons are DCSS potion tiles (CC0, as above), packed by
`tools/atlas.py`. (The Gatherer's Draught, the Scholar's Tonic and the Fortune Draught before them had
other potions' paintings recoloured by `tools/cards.py --recolour`.) The two late herbs, Ranarr and Torstol,
are DCSS plant tiles (the scrub nettle and a starflower, CC0); their cards were painted the same way on 22 October
2026, on a twelfth sheet of three tries at each and three more (`cards12`, the best of each kept).

`og-image.jpg`, the picture beside a link to the game, is the game's own fight (the Ember Volcano's Gemini
painting and the DCSS sprites above) with its title, rendered by `tools/preview.mjs`.

## Music

`music/*.mp3` is an album made for the game in December 2026 with **Taksym** (https://www.taksym.com/album/fantasy-idle, where each song is whole, with its own beginning and ending), the game's owner's own music project, whose engine is Google's Lyria 3.5, an AI: ten instrumental pieces for
the same few players in a small room, each described in `docs/art/music.md`. Taksym made and mastered them, the owner chose them by ear, and `tools/music.py` made each a loop at the game's loudness.
The game's own sounds are made by its code (`src/ui/sound.js`).

## Type

`fonts/` holds the game's two typefaces, served by the game and the wiki from their own server since November 2026 (until
then they came from Google Fonts): **Cinzel**, Copyright 2020 The Cinzel Project Authors (https://github.com/NDISCOVER/Cinzel),
and **Outfit**, Copyright 2021 The Outfit Project Authors (https://github.com/Outfitio/Outfit-Fonts), both under the **SIL
Open Font License 1.1** (https://scripts.sil.org/OFL, as each file names it in its metadata beside its copyright). The four
files are Google Fonts' own cuts, unchanged: each family as a variable font in woff2, its Latin and its Latin Extended
letters; `fonts/fonts.css` names their weights as Google's stylesheet did.

Everything else in the interface (scenery drawn in CSS, icons) is original to this project.
