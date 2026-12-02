# The music: ten pieces, and how to ask for them

The game's music (R36) is an album of its own, made with Taksym, the owner's music service (Google's Lyria behind it: AI music, and said so
in Settings' credits and in itch.io's disclosure). The owner is Taksym's, so the licence is theirs to give. `src/data/music.js` says which piece a
place has; `src/ui/music.js` plays it. A song costs $0.08 (Google's price list, 2 December 2026); three takes of each are about $2.40.

## What every piece keeps to

- **Instrumental**, no words. A voice only as an instrument: the Choir's, wordless and far off.
- **One small band** on the whole album, so ten pieces are one game's: lute, nyckelharpa, low strings, wooden flutes, frame drums, a few bells. Real rooms, warm
  tape, nothing that sounds like a trailer.
- **Under an idle game.** It is heard for hours beside the game's own sounds: no big melody that tires, no sudden loud, no drop, no solo. Something moves all the time,
  and little happens.
- **About two and a half minutes, made to go round.** It begins and ends in the middle of itself, on a bar: `tools/music.py` crosses a take's last five seconds over its first five and writes the loop, and the
  game's player lets the browser repeat exactly that much (measured with a metronome in Chromium, WebKit and Firefox: every beat 500 ms apart across the seam, where two players crossed live were 80 to 200 ms
  apart in Safari's engine). A take whose length less five seconds is a whole number of bars goes round on the beat.
- **One falling figure of four notes** (D, C, A, F in the home key) in the hearth, the stair and the lullaby: the album's thread, as the Lords' lines have one.
- One loudness (−16 LUFS: under the game's sounds), MP3 at 112 kbps, named by its place: `tools/music.py` sees to it.

## The pieces

| File | Working title | Where it plays | Sound |
|---|---|---|---|
| `hearth` | By the Guild Fire | The menus, the camp, the work at a skill | 72 bpm, D Dorian. Lute and nyckelharpa by a fire, a low drum now and then. Home, and unhurried |
| `meadow` | Grass and Sunlight | Sunlit Meadow, Whispering Forest | 96 bpm, G major. A light walking tune: wooden flute, lute, a hand on a frame drum. The first morning out |
| `wilds` | Water Under Stone | Glimmering Caves, Fever Marsh, Drowned Ruins | 80 bpm, E minor. Hammered dulcimer dripping over low strings, a bass flute. Curious, a little damp |
| `heights` | Above the Weather | Stormy Highlands, Frozen Wastes, Skyreach Spire; the Frozen Void, the Storm Wastes, the Glass Garden | 76 bpm, A Dorian. Wide and cold: bowed strings held long, a far horn, wind in the room |
| `fire` | What the Mountain Keeps | Ember Volcano; the Ember Pits, the Burning Choir | 108 bpm, C minor. A cello figure that doesn't stop, skin drums, low brass as heat. Driven, never shouting |
| `abyss` | The Stair | The Abyss; the Weeping Dark, the Bone Reaches, the Starless Sea, the Rotting Deep | 60 bpm, D minor. A drone with a heartbeat in it, cello harmonics, the four notes far down. The longest way there is |
| `deep` | Halls Below | The Writhing Maze, the Shadow Court, the Iron Halls, the Hollow Throne, the Spatial Rift, Pandemonium | 84 bpm, F minor, three in a bar. A court's dance gone wrong: clavichord, low strings, a hammer on iron two rooms away |
| `dungeon` | Doors in the Dark | The eight dungeons | 100 bpm, B minor. Plucked strings on tiptoe, hand drums, a double bass that knows the way |
| `titan` | One Minute | The Titan, the clan's boss | 128 bpm, C minor. The album's only race: big drums, strings in one figure, brass that climbs |
| `cradle` | Lullaby for Something Else | The Unsung | 66 bpm, D minor, three in a bar. A music box plays the four notes, the Choir hums under it; halfway through, strings stand up behind them and it isn't a lullaby any more |

## Making them

`python3 tools/music.py --prompts` writes the ten prompts (its `PIECES` list is this table in a music model's words). The takes are asked for on the owner's Mac, through Taksym's own
code and key, by a script that stays out of this repository, and land in a folder as `<piece>-a.mp3`, `<piece>-b.mp3`. Then:

```bash
python3 tools/music.py <folder> --look                        # measures every take: length, loudness, jumps, an end that dies away
python3 tools/music.py <folder> --pick=hearth-a,meadow-b,…    # writes assets/music/<piece>.mp3, all at one loudness
```

There is music in the game from the menus' piece on (`MUSIC_READY`: `hearth` has a length); a place whose own piece isn't made yet has that one (`pieceFor`). With it go Taksym in Settings' credits and
`assets/CREDITS.md`, a What's new line, and "sound" ticked in itch.io's AI disclosure.

## Choosing

Three takes of each, heard by the owner on a private page that plays them as the game does (each round and round, its end crossing its beginning, at the game's volume or at full): the one that is
forgotten while playing and missed when it stops. A take with a voice that sings words, a click at its seam, or a tune that comes back louder is out.
