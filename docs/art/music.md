# The music: ten pieces, and how they were made

The game's music (R36) is an album of its own, made with Taksym, the owner's music service (Google's Lyria behind it: AI music, and said so
in Settings' credits and `assets/CREDITS.md`). The owner is Taksym's, so the licence is theirs to give. `src/data/music.js` says which piece a
place has; `src/ui/music.js` plays it. All ten were made on 2 and 3 December 2026 and chosen by the owner. The album itself, "Fantasy Idle (Original Game Soundtrack)" by The
Guild Fire Players, is public since 3 December at https://www.taksym.com/album/fantasy-idle (`ALBUM_URL`), each song whole, with its own beginning and ending.

## What every piece keeps to

- **Instrumental**, no words. A voice only as an instrument: the Choir's, wordless and far off.
- **One small band** on the whole album, so ten pieces are one game's: lute, cello and other low strings, a wooden flute, frame drums, a double bass, a few bells. Real
  rooms, warm tape, nothing that sounds like a trailer.
- **Under an idle game.** It is heard for hours beside the game's own sounds: no big melody that tires, no sudden loud, no drop, no solo. Something moves all the time,
  and little happens.
- **About two and a half minutes, made to go round.** It begins and ends in the middle of itself, on a bar: `tools/music.py` crosses a take's last five seconds over its first five and writes the loop, and the
  game's player lets the browser repeat exactly that much (measured with a metronome in Chromium, WebKit and Firefox: every beat 500 ms apart across the seam, where two players crossed live were 80 to 200 ms
  apart in Safari's engine). A take whose length less five seconds is a whole number of bars goes round on the beat.
- One loudness (−16 LUFS; at its slider's start the game's own sounds sit under it: `LEVELS` in `src/ui/sound.js`, `node tools/mix.mjs`), MP3 at 112 kbps, named by its place: `tools/music.py` sees to it.

## The pieces

What was made, not what was planned: the model keeps to a few real players (lute, cello, a flute, a frame drum, a double bass) and not to a key, a metre or a named tune, so those were let go. The prompts in
`tools/music.py` (`PIECES`) are still the plan's; what Taksym asked for in the end is in `<take>.txt` beside each master.

| File | Title | Where it plays | Take | Sound |
|---|---|---|---|---|
| `hearth` | By the Guild Fire | The menus, the camp, the work at a skill | b | C major. Lute and cello by a fire, warm and unhurried |
| `meadow` | Grass and Sunlight | Sunlit Meadow, Whispering Forest | a | C major. Wooden flute, lute, frame drum, a soft bass: light, and the flute leaves two thirds of it to the lute |
| `wilds` | Water Under Stone | Glimmering Caves, Fever Marsh, Drowned Ruins | a | F major, no clear beat. Single notes falling like drops over low strings |
| `heights` | Above the Weather | Stormy Highlands, Frozen Wastes, Skyreach Spire; the Frozen Void, the Storm Wastes, the Glass Garden | a | G minor, no clear beat. Two cellos: long bowed notes, short rests, a wide cold place |
| `fire` | What the Mountain Keeps | Ember Volcano; the Ember Pits, the Burning Choir | a | A minor. Lute, frame drum and double bass, driven and contained; the drum rests half a minute in the middle |
| `abyss` | The Stair | The Abyss; the Weeping Dark, the Bone Reaches, the Starless Sea, the Rotting Deep | b | A minor. Cello and lute slowed like a tape: deep and dark, a tune far down |
| `deep` | Halls Below | The Writhing Maze, the Shadow Court, the Iron Halls, the Hollow Throne, the Spatial Rift, Pandemonium | a | F major leaning to D minor. Lute and low strings: a slow, polite, slightly wrong dance |
| `dungeon` | Doors in the Dark | The eight dungeons | b | D major. Lute, plucked double bass, frame drum: steady and secretive |
| `titan` | One Minute | The Titan, the clan's boss | a | C sharp minor. The race: lute, cello and big frame drums, running the whole way |
| `cradle` | Lullaby for Something Else | The Unsung | a | D major, leaning to its minor side. A low humming voice over a lute, a cello that darkens its middle, a faint music box in a huge hall |

## How they were made

- **The songs** are Lyria 3.5's, asked for by Taksym on the owner's own key ($0.08 a song by Google's price list; the whole album came to $4.93, most of it tries nobody else heard). Taksym picked its
  best by a listening model and by measuring, evened their slow changes of level, mastered them without a compressor, and cut each on its bars or where its opening returns, its last five seconds being its first five again.
- **The owner chose** by ear on a private page that plays the takes as the game does, round and round, at the game's volume or at full: two to four takes of the first, one or two of the others, one of the lullaby.
- **The masters** (lossless, with what each one is) stay out of the repository, on the owner's Mac and in the project's library. To put a take in the game:

```bash
python3 tools/music.py <folder of takes> --look                           # measures every take: length, loudness, jumps, an end that dies away
python3 tools/music.py <folder of masters> --whole --pick=hearth-b,…      # writes assets/music/<piece>.mp3 and its length in src/data/music.js
```

There is music in the game from the menus' piece on (`MUSIC_READY`: `hearth` has a length); a place whose own piece isn't made yet has that one (`pieceFor`). `python3 tools/music.py --prompts` writes prompts for new pieces.

A take that isn't for the game: a voice that sings words, a click at its seam, a tune that comes back louder, an end that dies away, or anything that would be noticed the tenth time round. The right one is forgotten while
playing and missed when it stops.
