# Proposals for Fantasy Idle, from the research loop

Every improvement the loop suggests, strongest first. Nothing here is built until the owner picks it.

- **Kind:** Add, Change or Remove.
- **Effort:** S (a day or less), M (a few days), L (a week or more). Checked against the code on 4 November (`012-proposals-against-the-code.md`)
  and, from P-023 on, on 11 November (`041-newer-proposals-against-the-code.md`).
- **Status:** new (not yet shown) → shown (put to the owner, with the date) → picked or declined (the owner's word) →
  built (the commit).
- **Evidence:** the findings files and their sources; a proposal with one source is marked thin.

## The final ranking (12 November 2026)

The loop's report to the owner ranks every proposal into 40 items in four tiers, each merging the rows below that it names. The
report itself is a Claude Doc the owner reads and picks from; this list is its spine, so the log and the report agree.

**Build first:**

- **R1.** Raise the server's ceilings, and tell a flagged player what happened (P-024, P-025, P-099)
- **R2.** Backups off the server, tested (P-094)
- **R3.** Fix the simulator's stall test (measured in 039: two lines) (P-122, P-114)
- **R4.** The small fixes (P-026)
- **R5.** Keep the two promises of 1 November (P-074)
- **R6.** Say the hours the cap cut (P-093)
- **R7.** Open the door before the next post (21 November) (P-065, P-067, P-020, P-068)
- **R8.** Completion that new content can't lower (P-108, P-117)
- **R9.** Close the path from a package to root (P-103)
- **R10.** The accessibility pass (P-084, P-085, P-086, P-080)
- **R11.** The boards open on This week (P-129)
- **R12.** Account safety (P-096, P-101, P-098, P-100)

**Next:**

- **R13.** Say what changed (P-016, P-111, P-043, P-112)
- **R14.** Clans easy to find and to keep clean (P-035, P-009, P-113, P-110, P-125)
- **R15.** The minimum online-safety plan (P-124, P-097, P-048)
- **R16.** One measure for gear and the camp (P-075, P-076, P-077, P-091, P-078)
- **R17.** Show where the power comes from (P-022, P-002)
- **R18.** Fonts from the game's own server (P-066)
- **R19.** Keep guests' saves, and let accounts leave (P-069, P-070)
- **R20.** Coming back: one replay in slices, and a re-entry strip (P-123, P-127)
- **R21.** A quieter fight (P-081, P-082, P-037)
- **R22.** The hand points again at the first wall (P-079)
- **R23.** Small clarity fixes (P-007, P-006, P-001, P-010, P-018, P-019, P-089, P-090, P-083)
- **R24.** Lower metals that can be trained (P-058)
- **R25.** Second Chance keeps the regroup's farming (P-121)

**The big choices:**

- **R26.** Clan quests first (the first of the big choices) (P-004, P-031, P-034)
- **R27.** Survival deep: a direction (047: say it plainly; a deep test must be a rule on the hero) (P-023, P-061, P-062, P-126)
- **R28.** Ascensions I to IV each open one piece (P-063, P-106, P-109)
- **R29.** A once-a-day player keeps up: the Titan banks 8, a missed laurel waits (P-115, P-059, P-017)
- **R30.** An end boss behind a gate at stage 2,000 (P-021, P-029)
- **R31.** The dock offers the dungeon at the wall, to players without Auto (P-120)
- **R32.** Festivals (P-107, P-064, P-092, P-039, P-060)
- **R33.** The story (P-027, P-028, P-119)
- **R34.** Collections without power (P-032, P-044, P-030, P-040, P-118, P-005, P-014)
- **R35.** Clan life (P-003, P-038, P-015, P-036)
- **R36.** Music (P-012)
- **R37.** The fight beside other work (P-105, P-041)

**Later, or on a condition:**

- **R38.** Platforms (P-008, P-071, P-073, P-072, P-042)
- **R39.** Save history (P-013)
- **R40.** Small or thin (P-033, P-045, P-104, P-102, P-128)

**Rules to adopt now:** P-116, P-057. **Money, the owner's decision:** P-047, P-049, P-050, P-051, P-052, P-053, P-054, P-055, P-056, with P-048 first. **Not recommended:** P-046. **Built:** P-095.

## The owner's picks (29 November 2026)

R1 to R25 are built and live (Landings 1 and 2, 19 and 26 November) but R13. On 29 November the owner said R26 to R37 "looks good"
and to start, after a re-check against the live game (seven heroes past 2,000, six past 2,200, the top at 3,340; 12 accounts
active in the week; all 11 heroes past 1,000 in a clan). Picked with these changes:

- **R27** is answered by R28's bleeding Trial (P-106); its first answer (honest cards) is built (Landing 2); the Lord's
  tribulation (P-126) stays out, as close to the declined boss laws; the spill (P-062) is worth 1.6–3.5 stages and Focus
  already has it.
- **R28** opens the bleeding Trial and a free second War Tree build first; "Auto takes the week's Trial" stays out (the
  Quartermaster's objection, and R29 answers it).
- **R29** lands after the Shop's after-prestige fix: a Titan pays 30 kills of gold at the best stage while the Shop prices packs at
  the run's stage, so right after a prestige one win buys about 1e28 essence at best 1,500 (a player's report, 25 November).
- **R30** without credits, plain, its stages from live depth (P-021 above).
- **R32** without the weekend board (P-060, the removed quest board's shape); P-092 moves into the Shop fix.
- **R34** without pets' bad-luck protection (P-014, thin); P-005 waits for the owner to say what 100% means.
- **R35**'s rival of the week (P-036) later.

## What the code check of 11 November changed (041)

The rows below carry its corrections where a claim was wrong; the rest is gathered here until the final report merges the rows.

- **Wrong, now corrected in the rows:** P-120 (the dock has no dungeon button, and its +190 to +270 came from the broken bot);
  P-108 (every completion part divides by its content, not two); P-103 (builders' names are already escaped; the real item is the
  release folder, a path from a package's install script to root); P-034, P-069 and P-089 (renown, a "?" on the Guest pill and a
  "?" on Settings don't exist); P-024 (understated: the save itself stops at stage 10,000, about 16 weeks off).
- **Bigger than they read:** P-062 (M to M–L), P-063 (M–L), P-075 (M: the ▲, Weaker, the bag's keep list and its sort all use the
  same score), P-105 (M or more), P-107 (M: two events at once), P-119 (S–M), P-122's batches (M). P-059 must move the growth
  check's Titan allowance (`flat: 3`) with the bank. P-073 needs nginx's rule against dot paths changed. P-098's CSP can't guard
  scripts while 185 inline handlers stand; its useful parts are HSTS, `frame-ancestors` and `connect-src 'self'`.
- **Smaller:** P-093 is one line; the real time away is already in the summary.
- **Partly built already:** P-028 (stage 501's card says the strata come round again), P-034 (the hall's stage is on each clan's
  row), P-065 (framed listings start as guests), P-090 (the battle's banner is a polite live region), P-094 (nightly dumps on the
  same disk), P-098, P-100, P-102, P-103.
- **Merge:** P-024 with P-025 and P-099 (one pass over the flags); P-108 with P-026's Trials bar, P-117 and P-005; P-027 with
  P-028 and P-119 (the story); P-075, then P-076, P-077 and P-091 on one measure; P-115 with P-059 and P-017; P-106 into P-063 as
  its ninth Trial, with P-109; P-064's December idea into P-107; P-031 and P-034 into P-004; P-016 with P-111 (one changelog);
  P-065 with P-067 (one link parameter); P-009, P-035, P-113 and P-025's report row (the clan list); P-030, P-040 and P-044 under
  P-108's rule.
- **Pick one direction:** P-062 (capped stats pay) against P-075 and P-091 (say they don't); P-023 decides. P-063's "Auto takes the
  week's Trial" and P-017 answer the same problem. P-120, P-121 and P-061 answer the same stall: measure them together.
- **Order:** P-122 before every balance change; P-108 before any new Trial, festival or pet; P-075 before P-076, P-077 and P-091;
  P-024 within about eight weeks; P-066 before P-042 and P-098's CSP; P-065 and P-020 before P-068; P-048 before the wording of
  P-047, P-049 and P-097; P-094 before P-013 and any sale; P-008 and P-070 before P-073.
- **The check's ten with the most value for the effort:** P-024, P-094, P-122 with P-114, P-026, P-093, P-074, P-065 with
  P-067, P-108, P-103's release folder, P-084. Next: P-096, P-066, P-113 with P-035, P-069, P-016.

## Ranked

### Fixes: sure, small, worth doing whatever else is chosen

| # | Proposal | Kind | Effort | Evidence | Status |
|---|---|---|---|---|---|
| P-024 | **Ceilings that keep up**: the server calls a best stage past 6,000 impossible and flags it. The best live player went from 1,980 to 2,440 in the week to 11 November: at that pace 6,000 is about eight weeks off. Two medals (7,500 and 10,000), and with them 100% completion, already lie past it. Behind it waits the save's own wall: a load clamps the stage at 10,000 (`MAX_STAGE`), about 16 weeks off at that pace, and the Trials' top tier is hard-coded there too. The fixed bot passes 6,000 near hour 5,000 to 8,000; the live best climbs about twice its pace, which puts 6,000 at 11 to 21 weeks off (late January to April 2027), eight if 460 a week holds. It is the only ceiling in `RANKED` a hero can meet; the total-XP ceiling counts 13 skills where the game has 11 (039) | Change | S (the ceiling); plan `MAX_STAGE` next | 009, 012, 016, 041, 043, 039 | shown 4 Nov; more pressing 11 Nov |
| P-025 | **A flagged player is told, and can answer**: plain words on what a flag does and how to contest it, short rules, a report row for clan names. In November false flags sat unnoticed for days, and the one word in the game was misread | Change | S–M | 001, 006, 010, 012, 042 | new |
| P-026 | **The check's small fixes**: tokens as long raw digits (`ui/render.js:483,490,679,1650,1653`, `systems/prestige.js:88`); the Shop's "best stage" that is this run's highest (`ui/render.js:1650`); an empty bag's "a smith can forge it", with forging gone (`:1479`); cards understating XP under a skill potion (`:940,1055,1264,2102`); the title card's and the wiki home's "forge your gear" (`ui/render.js:2927`, `wiki/pages/home.mjs:23`); the README's twelve skills, six dungeons and old Play link; `cloudflare.sh` named where the file is `cloudflare.mjs` (`deploy/vps/activate.sh:38`, `provision.sh:5`, `nginx.conf:4`). Completion's Trials bar moves to P-108. A parked boss paying about three times a plain stage (014) is a balance change, after P-122. The total-XP ceiling in `RANKED` counts 13 skills at twice level 99's XP where the game has 11 (039): fix the comment or the number with P-024 | Change | S | 012, 014, 028, 041 | new |
| P-122 | **Fix the simulator's stall test, then measure the deep balance again**: the bot re-decides every 10 minutes and restarting the fight resets its 15-minute clock, so the test fired 0 times in 31 runs; past stage 700 it enters a dungeon only after a death and waits out an hour at each wall. Every deep balance number so far carries that bias. Live players are faster: one went from stage 183 to 1,650 in a week and past 2,000 the next, while the bot needs 831–847 hours for 2,000 (044). Measured (039): the fix is two lines, reading the game's own `combat.stallMs`, and worth landing in `tools/simulate.mjs`. With it the always-on bot stands at 1,670 at hour 300 (1,450 before) and 2,050 at 600 (1,850): the old deep figures were 210–220 stages low. The Auto bot's figures, from which DESIGN §3.26, §3.30 and §3.33 were set, stand; the growth check's climb needs no refit (the fixed bot's worst window is 38–42% of `honestClimb`, under the 49% allowed). Also (040): the bot fights every banked Titan, so with a larger bank its hero stuck at stage 40 in 12 of 18 runs; make it fight only the Titans it can beat, and resume a Titan that outlasts a visit, before any bank is balanced with it | Change | S (a tool) | 032, 044, 039 | measured 12 Nov (039); the tool fix is ready |
| P-114 | **A pool check in the report card**: the simulator books gold by sink and nothing else; book essence, bars and gems the same way, and flag any resource spent under a tenth of its income over 50 hours, and any camp level or worn affix past its cap. 95–96% of essence and 87–93% of diamonds went unspent by hour 300 | Add | S (a tool) | 022, 034, 039 | new |
| P-115 | **A day's floor for every clock that pays lasting power**: a line in DESIGN and a test that fails when such a clock banks less than a day. Today the Titan (three hours) and the week's laurel (none) fail it; the crate and clan attacks pass. It names the rule P-059 and P-017 share. By 040's measure the Titan needs a third of a day, not a day; the laurel fails the floor in fact, not only in principle (lost Pact weeks) | Change | S | 014, 026, 029, 034, 036, 045, 043, 040 | new; carried out through P-059 and P-017 |
| P-074 | **The two fixes promised to a player on 1 November**: a link to the wiki in the game, and a mark when attack speed reaches its cap. Every one of twelve simulated deep heroes sat 7 to 48 points past it, so the affix, Focus's +15% and the top of Rogue were adding nothing (015) | Change | S | 001, 015, 044, 043 | new; promised "this week" |
| P-108 | **Completion that new content can't lower**: every part divides by its own content (medals, pets, uniques, the codex, stars, mastery, levels; only the Titans and the course are fixed), so a seventh festival takes about 1.3 points from a hero who has everything, and so would a new medal, pet or unique. The Trials part counts rungs, so a deep hero fills it with Trials uncleared. Keep each part's total fixed and let new things fill it, with P-026's Trials bar, P-117 and P-005 decided at once. P-030, P-040, P-044, P-063, P-064, P-106 and P-107 need it first | Change | S | 026, 041 | new |
| P-093 | **The welcome-back report names the hours the cap cut**: 30 hours away reads "24h 0m" and "capped", with the six lost hours nowhere; Melvor and Cookie Clicker say them | Change | S | 022, 045 | new |
| P-127 | **A re-entry strip after a day or more away**: under the welcome-back report's haul, one line each, only for what the player has met: the hours the cap cut (P-093), what the new version changed (P-016), the clan's week (levels felled, the banner), the event that ran or runs, the week's Trial and whether its laurel is open; when nothing waits, one line says so. Facts and taps only, no "do this next". The report covers the hero, not the world; CHI 2026's developers ask for re-orientation tools after time away. A month back must stay short (P-003's warning). 040 saw the welcome-back report open in a tab hidden for half an hour that the player never left: the strip should read the same for a hidden tab and a closed one | Change | S–M | 045, 040 | new |
| P-091 | **The camp says which levels still work**: past stage 1,000, 51–67% of camp gold buys Armour Rack and Hearth levels past the defence cap and past any threat. Each token shows its next level's worth in stages at the wall that binds, as items do. Moving that gold would add only 3.3 stages: honesty on the button, not power | Change | S–M | 013, 015, 022, 047 | new |
| P-075 | **The Equip card counts the wall that binds**: past about stage 700 it credits armour with stages it doesn't give (a legendary plate: +19 said, 0 got, at 1,000), and the dock offers that plate before a sword. Count defence only below the 90% cap and health only while blows still threaten. Confirmed on the game's own drops (047): for a mythic shield, helm, plate or greaves the card says +5 to +23 stages where the piece is worth −1.5 to +1.7; for the weapon, jewellery and gloves it is within two. The same figure should rank `laggingSlot`, which sends a Lord's due and the bosses' due to the armour that lags (a mythic there is worth 0.4–3.7 stages, a mythic weapon 15–29), and the dock's pick | Change | S–M | 013, 015, 017, 042, 047 | new |
| P-007 | **Faithless's card says the tokens come back** at the next prestige. (The pick line already says in numbers what a Trial pays, so this is one sentence) | Change | under S | 001, 004, 012, 045 | half built |
| P-006 | **The boss says what it takes**: each level's attacks and striking's x1.33, behind the "?", which already gives level 1 and the strike's x2.5. Idle Cultivation added a tribulation's stats before its fight (042) | Change | S or less | 003, 005, 012, 042 | shown 30 Oct; partly built |
| P-010 | **One table, three crowns**: no divisions below about eight clans (today four divisions crown the top three of each, so all five clans can wear one); a crown for 1st in levels felled, in depth per member who fought, and in most improved on the clan's own best | Change | S | 001, 003, 011, 012 | extended 4 Nov |
| P-058 | **Lower metals that can still be trained**: a slot works only the best metal it has held, so a lower metal trains by rerolling a worn low piece: 36,207 rerolls of a copper chest piece for mastery 99. The owner told a player "for now, yes" | Change | S–M | 001 | new; a player's question |
| P-002 | **Rates on the skill screens**: XP per hour and time to the next level in each skill's header; on a worked card, how long the materials last; on Agility's course, XP per hour per slot (a slot's three obstacles share time and XP, and every slot raises the rate, 12,000 to 57,459 an hour) | Add | S–M | 001, 002, 012 | shown 30 Oct |
| P-016 | **What's new, inside the game**: after a new version loads, a small card lists what changed; entries need a disclosure id, so a line can't spoil the War Tree at stage 20. Praise for the developer and updates rises to 14% of positive reviews past 100 hours (036); the fixes of 4 November went unannounced, and nobody has posted in the Discord since (044) | Add | S, plus a line at every deploy | 001, 004, 007, 036, 044, 045 | shown 30 Oct |
| P-020 | **Say in the game how it was made**: a credits line in Settings saying exactly what Gemini made (the 161 pictures, edited how), what people made (the CC0 sprites), what is synthesized and how the code was written; the wiki already has the words. On Steam, games disclosing AI are recommended 68% against 86%, free ones 50%, and a disclosure that understates draws anger. Beside it, a human pass over the words a new player meets first. The itch.io page and the credits use r/incremental_games' four answers of 11 November (code, graphics, text and sounds: all yes), where itch.io names three today. A cultivation idle that disclosed AI code on Reddit but not on its store page has, as its most voted review, a 0.1-hour player calling it AI slop (042) | Change | S, hours | 004, 006, 012, 018, 020, 024, 025, 037, 042 | new |
| P-001 | **Crowns that read 1st, 2nd, 3rd**: tint the 1st gold, with the place in a tip a phone can show. The reporter withdrew it after reading the wiki, so this is polish | Change | S, hours | 001, 012 | shown 30 Oct |
| P-129 | **The boards open on This week**: today they open on all-time best stage (`main.js:122`), which the beta's players will hold when a post or a Steam page brings strangers; This week already exists one tap away and counts from each player's first upload of the week, and live players below stage 1,800 gain 600–1,470 stages a week against 60–200 above it (044). Mimic2's launch was judged on its testers' head start (6 of its 10 most helpful reviews), Dungeon Crusher's Steam launch on veterans with no fresh servers. If the week's board holds fewer than five names, open on All time | Change | under S | 043, 044 | new |

### The big choices

| # | Proposal | Kind | Effort | Evidence | Status |
|---|---|---|---|---|---|
| P-004 | **Clan quests first, paying into the Hall** (answers the owner's open choice): four weekly quests of work every hero does, fed by uploads, scaled to members who played, capped per member, with no leader's click. Each pays hall work and renown. The five recent builds elsewhere all chose shared goals. A clan level is mostly there already (the Hall); wars need about 16 clans with 5+ active each. About 11 players attack the clan boss each week, and every player past stage 1,000 is in a clan (044) | Add | M as shaped in 011 (L with buffs and talents) | 003, 006, 008, 011, 012, 014, 036, 044 | shown 30 Oct; reshaped and shown 4 Nov |
| P-120 | **The dock offers the dungeon when a run stands at its wall**: the dock has no dungeon button today (the Map's pins hold the dungeons), so a new button or a glow on Map and the pin. A bot that spent 25 minutes of each stalled hour in a dungeon climbed from 1,450 to 1,680 by hour 300, but that bot's stall test was broken (P-122): measure again first. A glow where no reward waits advises a move, close to "no suggestions". Measured (039): leaving the wall pays against waiting (+220 at hour 300, 5 Seals against 2) and 25 minutes is the best visit, but the Auto bot, prestiging after 10 minutes of stall, is ahead of both (1,900 at 300 h against 1,700). Offer the dungeon only to a player without Auto, never in place of a prestige | Add | S–M | 013, 032, 041, 039 | new; measured 12 Nov (039) |
| P-063 | **Ascensions I to IV each open one piece** (the ROADMAP's open item): one thing new with each of the four that pay, shown on the Ascension card; saves already past get them at once; from V on, Stars only. Candidates for the owner's pick: Auto may take the week's Trial while its laurel is open, or a ninth and tenth Trial. Unnamed Space Idle's first Reinforces each paid a set piece; Synergism, AD and Revolution Idle open challenges with each layer. Immortality Idle makes what carries over a ladder of nine ranks; Idle Cultivation gives one soul perk per kept system (042) | Change | M | 016, 042, 045 | new |
| P-021 | **An end boss behind a gate at stage 2,000**, off the ladder: one fixed fight, falling about 10% past its gate, winnable without clicking; a chapter card when it falls (the hero's record and the next goal, closed with one tap), never credits or anything that reads as the end; then a crown and Echoes at later Lords. Plain phases (more health and attack), since the boss laws were declined; the gate and the Echoes set from live depth (29 November: six heroes past 2,200, the top at 3,340) | Add | M | 004, 008, 009, 012 | shown 4 Nov; picked 29 Nov; credits taken out at the owner's word: "player might think the game ended and never play again" |
| P-023 | **Does survival matter deep?** Past about stage 700 a fresh run stops dying, food buys nothing (0–2 dishes a run at stage 1,000), and defence has been past its 90% cap since about stage 180; 015 found the same to stage 2,300. The owner asked on 14 October for food to be crucial throughout. Making monsters' attack keep pace is off the table: it would make them hit ×38 harder at 1,300 and ×9,461 at 2,440, felling every deep live hero at once. Left: dishes that also give a fight bonus, the Bulwark paying at the clock (P-061), or leave it and say so. With the fixed bot, food still spares deaths, not stages: without food it reached the same 1,650–1,670 at hour 300, with 2,840–3,040 deaths against 2,107–2,465 (039). Answered for every fight the game has (047): from stage 1,300, food, defence ×0.1 to ×10 and health ×0.5 to ×2 change no outcome in the plain climb, the eight Trials, the Hellforge at the deepest tier opened, the Titan or the clan boss (which can't strike); at 700 food is worth one gate under Brutes and Faithless. So "say so" is honest past 1,000 everywhere, and a survival test deep has to be a rule on the hero (P-106, P-126) | Change | S–M | 005, 013, 015, 042, 039, 047 | shown 4 Nov; the owner's call |
| P-061 | **The Bulwark pays at the boss's clock**: 12 of its 14 talents add nothing at the wall past stage 1,300, and a 31-point Bulwark build scores −0.1 stages. Defence past the cap, health or a dodge could add attack or give clock time back (Second Wind could hold the clock 3 s once a boss). Size it near the Blade's 14 for 31 points; check stage 800, so defence doesn't become the best stat | Change | M | 013, 015, 042, 047 | new |
| P-106 | **A Trial that bleeds the hero**: each blow also takes a share of his max health that armour can't floor, as Trimps' Bogged does. Most of the Bulwark would then pay (Fortress, Second Wind, Rally, Lifeblood, the dodge line with its counters, Hamstring). A shape for P-063's ninth Trial and an answer to P-023 and P-061 that is a Trial the player picks, not a law on a boss. Measured on a copy (047): a bleed of 1% a blow does nothing deep, and 3% only adds falls under Brutes, because lifesteal refills up to 3% of health a second. Sized past that ceiling, or with lifesteal off as Fasting does, food answers it at once (a dish heals 34–40%): a food-and-sustain Trial, not a defence one | Add | M | 015, 026, 047 | new |
| P-126 | **A tribulation at a Lord's first fall**: the first time a hero meets a Lord, the sky strikes before the fight, a fixed count of strikes over a few seconds, each a share of max health that armour can't floor; food is eaten between strikes, and six of the Bulwark's talents pay there (Brace, Light Feet's dodge, Second Wind, Hearty Meals, Fortress, Unbreakable). A fall regroups as at a timeout and costs nothing; the count and the share are on the Lord's "?" first; no chance beyond the dodge; later runs pass without it. Cultivation idles test the body this way (Path of the Idle Cultivator's 20-strike tribulations; Idle Cultivation shows the stats first). A fourth answer to P-023, seen and heard once a Lord; close to the boss laws declined on 27 October, so the owner's call. Sized with the simulator after P-122. By 047's arithmetic only the strike count and size, food and dodge decide (no swing lands before the fight, so lifesteal gives nothing): deep it would be the one place food counts | Add | M (M–L with balance runs) | 013, 015, 042, 047 | new; the owner's call |
| P-107 | **One festival on the calendar, started when the player chooses**: a two-week winter festival from about 18 December with its own cloak, which each player starts in its first week (as in Idling to Rule the Gods); the weekend rotation goes on around it. After P-108. Your Chronicle's best month and all-time peak each came within a week of a new chapter and its seven-day festival (043) | Change | S–M | 016, 026, 043 | new |
| P-059 | **The Titan's three-hour bank**: a once-a-day player wins 29 Titans in 300 hours against an always-on player's 245, and Titans are worth 7–10% of the climb. A bank of a day; banked Titans fought while away (near the parked Quartermaster in spirit); or keep it and say the cadence on its "?". Nonstop Knight 2's slow-refilling keys fill about 20 of its 50 most helpful App Store reviews (043). Measured (040), with a bot that fights only the Titans it can beat: a bank of 8 lifts a once-a-day player's hero from 34.5 Titans to 60 in two weeks (+74%), level at his depth, and 24 adds 0.5; a check-in player rises from 73.5 to 89; the always-on run is untouched. Fighting banked Titans in the replay at today's bank gives 52.5. The growth check must allow 8 at a return | Change | S (a bank of 8 and its allowance); M with the replay | 014, 036, 043, 040 | new; measured 12 Nov (040): 8 is enough |
| P-064 | **A new festival every six weeks**: by week seven a player has met all six festivals and can own all six cloaks. One `EVENTS` entry and a new cloak each turn; no combat stats; optionally a December festival that opens a piece a day | Add | S–M each | 016 | new |
| P-003 | **A clan feed**: the Clan tab lists members' moments, from their uploads (a new best stage past each hundred, a Lord, a 99, a pet, a unique, a Trial tier). Hall gifts have one already; a member back after a month must not flood it | Add | S–M | 003, 008, 012 | shown 30 Oct; partly built |
| P-017 | **Laurels that wait**: a missed week's laurel can be won later. A missed Pact week costs ×1.16 on what the tokens give, for good; Jagex's "no benefit to logging in today versus tomorrow". Banking is S–M; "open three weeks" is M and must keep within the growth check. Measured (040): with Pacts, a bot that played every day lost a whole week's three laurels in 2 of 3 seeds, the check-in bot in 1 of 3; a laurel that waited one week would have given back 2 of the 3 lost weeks | Change | S–M | 004, 008, 012, 045, 040 | shown 30 Oct |
| P-005 | **Rungs on the way to completion**: 100% can't be reached today (it needs the stage-10,000 medal, and mastery alone is near 4,800 hours). The owner decides what 100% means, then a trim on the cloak: eight rungs by about 70%, the top at 90%, as OSRS's log ranks are | Change | S–M | 002, 008, 012 | shown 30 Oct as a cape; reshaped and shown 4 Nov |

### Smaller additions

| # | Proposal | Kind | Effort | Evidence | Status |
|---|---|---|---|---|---|
| P-032 | **Hunts on the bestiary**: tap a kind's tile and the hero goes there, stays to its next star, then climbs again, in the replay too. From best stage 1,000 every run starts past the ten lands, so their 50 kinds' stars freeze; fetching all of them costs about 7.5 hours parked. No marks, no offers of three, no board: it survives the owner's "No suggestions" and the Quartermaster refusal | Add | S–M | 008, 014 | reshaped 11 Nov |
| P-062 | **Capped stats spill into damage**, deep drops without dead affixes, a reroll that keeps one bonus, and refunds for perks that do nothing deep: 51% of 490 worn affixes do nothing past stage 1,300, every deep hero is past the attack-speed cap, and Warlord's 275 skill points would be worth about 9.5 stages in Paragon. Diablo 3 and 4 took useless stats off loot. Keep dodge: Brutes, Glass Hero and the counters use it. Measured (047): deep, only attack speed is past its cap (1.11–1.26), and spilling it would be worth 1.6–3.5 stages; the larger dead weight is the survival bonuses and the armour's defence (47–56% of worn bonuses do nothing). Deep drops without dead affixes pay more than the spill | Change | S–M | 015, 043, 047 | new |
| P-092 | **Rewards in materials priced like gold**: where the game pays a fixed count of essence, diamonds or bars (event milestones and shop, the crate, the Titan), pay a share of the hero's next forge or bench level. At hour 300 the event shop's 10 runite bars are 0.15% of the weapon's next level, with 2M essence unspent | Change | S–M | 022 | new |
| P-105 | **A small window for the fight**: where the browser has Document Picture-in-Picture (Chrome on desktop), a dock button moves the battle scene into an always-on-top window. Taskbar idle RPGs drew 50,099 reviews in under six months (TBH) | Add | M | 024 (medium), 042, 045 | new |
| P-076 | **Equip all**: once two pieces wait, one tap puts on the best for every slot. About six kinds of upgrade wait at nearly every return. After P-075 | Add | S | 017 | new |
| P-077 | **Weaker that stays**: with Weaker on, an Equip also takes what it made weaker; the pill glows once the bag first fills; automatic salvage gathers into a line a minute in the log. The bag is full from hour 10 to 39 and stays full unless swept by hand | Change | S | 017 | new |
| P-078 | **Undo the last sale or salvage**, a few seconds on the toast. Melvor's Undo Sell mod has 29,579 subscribers, and the sequel's players asked for a buy-back | Add | S | 017 | new |
| P-109 | **A second War Tree build, switched for free between runs**: an Unlearn costs 20,000 essence and ×1.5 each time, so switching in and out for a weekly bleed Trial (P-106) costs more than a week's essence by week five. Spire Assault and BIOTOMATA pair fights that ask for builds with cheap switching. Farmer Against Potatoes Idle (94.5% of 8,613) lets talents change freely and gives a class at each reincarnation; Outhold refunds its tree freely (043) | Add | S–M | 029, 042, 045, 043 | new; with P-106 |
| P-113 | **Clan owners edit their clan's words, and the owner can clear them**: the description and "looking for" line, not the name; a leader who inherits a clan keeps the founder's words for good today. Beside it, a route for the game's owner to clear or rename any clan, with a log, so a takedown is quick without SQL on the live database (the UK Act's swift-takedown measure and records) | Change | S | 030, 038 | new |
| P-116 | **A weakening change gives back what it took**: when an update lowers what a bought thing gives (a talent, a perk, a camp level, an anvil level), its price comes back once, through a migration, and the what's-new card says so. Updates that took something away are 17% of negative reviews written after 100 hours. Its plainest case: the most helpful negative review in Revolution Idle's Minerals month (109 helpful) was a nerf to a boost bought with money; the developer later refunded the cut automatically, and CIFI gave a free respec with a rework (045) | Change | S each time | 035, 042, 045, 043 | new |
| P-117 | **Secret medals for fun, not power**: Antimatter Dimensions' 32 and Cookie Clicker's 17 pay nothing; Fantasy Idle's three pay power, count in completion and are listed on the wiki. Take them out of completion; whether they keep their power is the owner's call | Change | S | 031 | new |
| P-119 | **Each line said once, and a Chronicle that keeps the story**: past stage 500 each round repeats its stratum's line (78 of 93 cards to stage 2,440 are repeats); the Chronicle notes no Lord, medal or Ascension, fills with strata, and from about stage 3,100–4,100 its 200-entry cap drops the start first | Change | S | 031, 042 | new |
| P-121 | **Second Chance keeps the regroup minute's farming**: it removes the regroup minute whose gold buys the camp, so it costs 5 of 8 heroes a boss gate | Change | S | 032 | new |
| P-118 | **The stage medals show only their next rung**: the house rule supports it; Steam, OSRS and Melvor show every goal | Change | S | 031 | new; the owner's call |
| P-027 | **The Lords speak**: one line for each of the 15 Lords on its first fall, under its sprite, kept in the Chronicle, written or edited by the owner (a human pass, as AI-read words cost Lowmoor most of its negatives). Trimps tells its story this way; NGU's blank bosses and Soda Dungeon 2's silent end show the cost. From stage 1,700 the Lords repeat | Add | S | 009, 024, 028, 031, 043 | new |
| P-028 | **Two acts: stage 100 and stage 500**: the first fall of the Abyss's gate at stage 100, where the ten painted lands end (about 2.5 hours in for a keen player; five of 15 active accounts are still below it), and the Pandemonium Lord at 500 each get a card of their own and a line that the stair goes on. Short arcs keep 57–92% of players to an end one to five hours in | Change | S | 009, 028 | new |
| P-034 | **A clan level as a shown number**: room levels on the header and list, no perks; renown would come with P-004, which doesn't exist yet, and the hall's stage already shows on each clan's row. Merge into P-004 | Add | S | 011, 041 | new; into P-004 |
| P-035 | **The clan list says who plays**: active members this week on each row, sorted by it, so newcomers find live clans | Change | S | 011, 042 | new |
| P-009 | **"Last seen", and a leader away 30 days hands over** to the longest-serving active member. Today an absent leader stays for good. Rounded days: clanmates would see when someone plays | Add | S | 003, 012 | new |
| P-030 | **Boss pets, for looks only**: a rare companion from each of the eight dungeon bosses, about 100 hours of that boss. 90–97% of level-99 heroes already hold their skill pet, so nothing is left to hunt; OSRS's are hunted for years | Add | S–M | 008 | new |
| P-031 | **The clan's week: a skill to race**: a skill in turn each week, ranked by XP gained, worked out on the server. OSRS's clans build this themselves by the thousand. Thin while clans are small | Add | M | 008 | new |
| P-022 | **Where the power comes from**: one panel with each source's share (`tools/ledger.mjs` reckons it). Worked out on opening, listing only what the player has met, opened by tap (P-080). No longer thin: Lowmoor and Evitania built it this autumn, and a paid idle ARPG's most helpful negative review (112 helpful) is its lack. Unnamed Space Idle's interface draws 14 praises per fault, for a screen that shows the speed-ups not in use (036) | Add | S–M | 002, 004, 012, 037, 036, 043 | new |
| P-018 | **A notation setting**: letters as today, mixed (letters to 1e30, then 1.23e33, Antimatter Dimensions' default) or scientific. New saves could start on mixed; old saves keep letters. At stage 2,440 a monster's health reads 295QaDc today | Add | S | 004, 012, 019, 022, 042 | new |
| P-019 | **Text size**: an 11 px floor on phones first (the stage numbers are 8.8 px; 34–63% of a phone's words are under 12 px), then a setting kept per device, and Chrome's `text-scale` tag so rem type follows the phone (150% already fits at 390 px) | Add | S, then S–M | 004, 012, 019, 021 | new |
| P-037 | **A battery saver**, on by default on phones, kept per device: a lower frame rate and still glows once the page has been left alone. Painting costs the most, so the CSS matters more than a frame cap. Never as a pop-up: Your Chronicle's Low CPU prompt that can't be turned off drew a negative review (043). Measured (040): in three hours left alone nothing grows (heap 4.0–4.7 MB, about 1,000 nodes); the cost is the frame, 60 a second with a layout and a style recalculation each, 15% of a core, half a core at a 4× CPU throttle. A lower frame rate once untouched cuts it in proportion; hidden, Chrome already stops the game, and `render()` could skip while hidden (S) | Add | S–M | 004, 005, 012, 045, 043, 040 | new |
| P-038 | **Clanmates in the hall**: members' heroes, in their looks, in the Hall's painting. Needs the look stored at upload; up to 20 heroes at 390 px | Add | S–M | 006, 012 | new |
| P-041 | **Hold to strike**, as an accessibility setting: holding strikes at the rate a macro gets; the click and its combo stay. Reopens a deliberate choice; at the clan boss it is perfect play. Two of the ten most-voted positive reviews of 035's ten games (602 votes) praise play with no hands, or one | Change | S | 006, 012, 036, 043 | new |
| P-044 | **Bestiary sets that pay**: a land whose kinds all have three stars pays in convenience or looks, as OSRS's diaries do, rather than power | Add | S–M | 007, 008, 012, 043 | new |
| P-043 | **A monthly "state of the realm"**: server totals as a Discord post, in the owner's words | Add | S | 006, 012, 044, 045 | new |
| P-040 | **Collector goals without power**: a rare shiny form of a pet, a trimmed cape. Kept out of the completion figure, which only ever rises | Add | S–M | 006, 012 | new |
| P-039 | **A shared goal in weekend events**: every player's progress raises a small bonus for all, each player's share capped (one Idle Clans player gave 14% of a 77.5-billion meter); or one boss for the whole realm, fought by each saved hero as the clan boss is, a level higher after each fall (Firestone's monthly god). Off the boards and the clan boss | Add | M | 006, 012, 024, 025 | new |
| P-008 | **The game starts without the server**: a service worker keeps the files. 305 files and no build step, so the deploy must write the list; never on a local host | Add | M | 002, 012, 043 | new; risk of stale files |
| P-012 | **Music**: a quiet loop per group of lands, human-made (CC0 or licensed and credited, never AI), its own volume, a fade between lands, stopped while hidden unless the player turns on music in the background. Melvor's silence cost it at the door; Melvor Idle 2's music leads its demo's praise. Art, writing and sound draw 10 praises per fault across ten idle RPGs, 0.8 in silent Melvor; 12 of 20 sound praises name music (036) | Add | M | 002, 020, 036 | new; licences first |
| P-013 | **Save history**, so lost progress can be undone. An owner's restore by SQL is S, and nightly dumps exist; a player's button is M or more, since an open game re-uploads over a restore, and it rubs against the removal of rollback | Add | S, or M+ | 002, 004, 012, 043 | new |
| P-015 | **A newcomer's banner from the next week**. As it stands this would take the banner from a new clan's first week, so it needs a founder's exception or a wait in hours | Change | S | 003, 012 | new; low priority |

### Later or thin

| # | Proposal | Kind | Effort | Evidence | Status |
|---|---|---|---|---|---|
| P-060 | **A weekend board**: a 3×3 of things the hero has opened, filled by play and the replay, a line paying tokens, the board a hem on the festival cloak. No server. Against it: it is a list of things to do, the removed quest board's shape, and no idle game has one | Add | M | 014 (thin) | new; the owner's call |
| P-033 | **Pin a goal in the Next slot**: after the last unlock the card stays blank. The player sets it, so it is no suggestion note, but it stretches the house rule | Add | S | 008 (thin) | new |
| P-036 | **A rival of the week**, on numbers that exist. No game does just this. No longer without a precedent: Fantasy Hike (4.83 of 15,087) races its walkers against fantasy characters on a set pace, which needs no other players (043) | Add | S–M | 011 (thin), 043 | new; later |
| P-029 | **First to fell**: the server keeps who felled the end boss first | Add | S, after P-021 | 009 (thin) | new |
| P-014 | **Bad luck protection for pets**. Weakened: OSRS has none, and pets here are near sure by 99 | Change | S | 002, 008 (thin) | new |
| P-045 | **Projected gains**: "away 8 hours: about this many stages". A closing page can't show it, and an honest figure needs a replay on a clone | Add | M | 007, 012 (thin) | new |
| P-042 | **Translations**, Simplified Chinese first, with a native speaker checking: the median idle game on Steam has 34% of its reviews in other languages, Chinese the largest. There is no text layer yet, and the fonts must come from the game's own server first (P-066). Chinese reviews dominate Chinese-made idles on Steam (Dragon Cliff: 5,679 of 7,989), and English made from Chinese is faulted (042) | Add | L or more | 006, 012, 018, 042 | new |
| P-046 | **A guest's save on the server**. Not recommended: L, and it reverses the owner's "opening account should restart the process, not move it" | Change | L | 006, 012 | new; against a past decision |

### Readability, feel and accessibility

| # | Proposal | Kind | Effort | Evidence | Status |
|---|---|---|---|---|---|
| P-084 | **The measured accessibility faults, in one pass**: 24-px stage buttons on phones and larger checkboxes, a broken `font` rule repaired, focus kept inside dialogs, nothing focused under the hotbar, a backing for Farming's header, unpicked supplies above 4.5:1, words for badges, and a switch for the M and Space shortcuts (WCAG A and AA) | Change | S | 021 | new |
| P-080 | **Every tip a phone can open**: 121 of 134 hover tips never show on a phone, the monster's three numbers among them; the chips, pills, the monster's line and the hero's stat rows join the tap targets | Change | S | 019, 021, 045 | new |
| P-079 | **The hand points again at the first wall**: in a first run, after a fall or a boss that held out, the hand points at a waiting Equip, then a camp level, before the boss. A player who pressed only where the hand pointed fell at the stage-20 boss with 658–679 gold unspent | Change | S | 019 | new |
| P-081 | **A wall that repeats goes quiet**: the first fall or timeout at a stage keeps its jingle, banner and toast; repeats within ten minutes play a soft cue and fold into one counted toast. At stage 300 a hero fell about twice a minute, each with a defeat jingle and a red edge | Change | S | 020 | new |
| P-085 | **At most three monster flashes a second**: striking four times a second makes five, on up to 90% of WCAG's area limit on big sprites | Change | S | 021 | new |
| P-086 | **Rarity told twice**: a mark per rarity on the tile, as pips; for deuteranopes Rare and Epic look the same (ΔE 1.0). The War Tree's ready frame too | Change | S | 021 | new |
| P-082 | **Effects that turn down one by one**: vibration apart from sound (a basic guideline), and under Reduce motion switches for floating numbers, coin flights, confetti and the boss's shake, each shown once met; blows heard at every hit or only for crits and kills. A watched fight makes 83–92 sounds a minute | Add | S | 020, 021, 043 | new |
| P-089 | **An accessibility note**: the switches and keys behind a new "?" on Settings (it has none today) and on the wiki; stores will ask for it (Steam's features, Apple's labels). After P-082's and P-084's switches exist | Add | S | 021, 041, 043 | new |
| P-090 | **The fight for screen readers**: a hidden summary of stage, health and monster, as Trimps has, and polite lines for a boss, a fall, a level and a rare find | Add | M | 021, 043 | new |
| P-083 | **Thin, from the shots and the code**: each painting's landmark kept in view on phones (a focal point per painting), and a work sound per skill in place of the one shared sound | Change | S | 020 (thin) | new |
| P-123 | **One replay of the time away, a slice at a time, behind a bar**: the boot replays up to 24 hours in one go before it draws anything (0.6–2.6 s for a day on a fast laptop, phones unmeasured), and a signed-in player whose server save wins replays twice. Wait for the server's choice, replay only the save that will be played, a game hour per frame behind a bar of stage and gold, then the welcome-back report. Lowmoor fixed the same freeze on 1 September. The replay's events and order must not change; measure first at Chrome's 4× throttle. Measured (047): at Chrome's 4× throttle a guest back after a day with Auto prestige on sees only the sidebar's title for 6.8–7.4 s (a stage-1,300 hero) or 10.7–11.0 s (2,000), in one task that answers no tap; plain, 1.6 and 2.4 s. Auto's 55 prestiges in the replayed day make it about five times dearer. Slices of about ten game minutes keep a frame near 50 ms | Change | S–M | 037, 047 | new; measured 12 Nov (047) |

### Safety and operations

| # | Proposal | Kind | Effort | Evidence | Status |
|---|---|---|---|---|---|
| P-095 | **The API on patched packages**, compressed bodies refused | Change | S | 023 | built 11 Nov (8a53d4d), on the owner's word |
| P-094 | **Backups off the server, encrypted and tested**: every account and every nightly dump sits on one disk, and no restore has been tried. A nightly encrypted copy to object storage (Cloudflare R2's free tier covers it), a monthly restore into a scratch database, an alert when a night is missed. Polish draws 1.2 praises per fault, under 1 in four of five games: a save that holds earns no praise, a lost one costs reviews (036) | Add | S | 023, 036, 042 | new; the first to do |
| P-096 | **Tokens that can be revoked**: a 30-day token survives a password reset today. A version per account in each token, bumped by a reset and a "Sign out everywhere"; a mail when the password changes | Change | S | 023 | new |
| P-097 | **A privacy page and a cleanup job**: emails and IP-keyed counters are kept with no privacy text, no retention rule and no deletion. The law asks for the notice at collection, sale or not; the wording waits for P-048's lawyer. In the shape the UK's children's code asks (045): one page in two layers, a top a 13-year-old can read (what is kept, why, for how long, who helps: the host, Cloudflare, Resend, Google's fonts until P-066) over the full notice; just-in-time lines at the email field and at clan creation; the code applied to every player instead of an age gate. The game's defaults already pass (opt-in boards, a one-tap leave) | Add | S–M | 010, 023, 045 | new |
| P-098 | **Security headers**: HSTS through Cloudflare, a CSP with `frame-ancestors` for the listings and `connect-src 'self'`, `X-Powered-By` off | Change | S | 023 | new |
| P-100 | **Abuse guards**: CORS limited to the game's origin; Turnstile on sign-up and reset; an alert near the 100-mails-a-day cap; a per-address request limit on the API | Change | S | 023 | new |
| P-099 | **Flags that list before they act**: only the ceilings act at once; a save that grows fast within the limits goes on a weekly list for the owner. Players elsewhere resent silent fixed limits most (IdleOn) | Change | S–M | 023, 024 | new; with P-025 |
| P-101 | **Refuse common passwords** at sign-up and reset (NIST asks for a blocklist) | Change | S | 023 | new |
| P-102 | **An origin that answers only its own zone**: authenticated origin pulls or a tunnel, as the firewall admits all of Cloudflare's ranges | Change | S–M | 023 | new |
| P-103 | **Small hardening, the release folder first**: during a deploy the release folder belongs to the app user while `npm ci` runs as that user, and root then installs the unit file and nginx.conf from it, so any package's install script could reach root; keep it root's while packages install, with a deploy user. Also one answer at sign-up whether an email is used or not, and a placeholder name in the README's gift example. (Builders' names are already escaped and limited to safe letters) | Change | S | 023, 041 | new |
| P-104 | **The Hydra counted like the boss**: depth from how the fight went against the hero's own plain attack, so a doctored save's gear stops counting there. Against: gear would stop counting at the Hydra, which may be its point | Change | S–M | 023 | new; the owner's call |
| P-124 | **The minimum online-safety plan**: a rules and terms page linked at sign-up and on the Clan tab (what clan words may not hold, that the owner may edit or clear them, how to report and appeal, what a flag is); a short risk note kept with the code; a log of each report, edit and removal; a line on the Discord link saying it is a separate service. If the UK's Online Safety Act applies (clan text is very likely user-to-user content; UK links unknown), its first risk and children's access assessments fall due about mid-January 2027. About a day of writing, two to three days with P-110 and P-113. Not legal advice: P-048's lawyer settles it. The risk note also covers the two new priority offences (serious self-harm, cyberflashing; autumn 2026), the duty to report detected child sexual abuse content to the National Crime Agency (since 7 April 2026), and the indicative result of Ofcom's ten-minute regulation checker, which the owner fills in (046) | Add | S | 030, 038, 042, 046 | new |
| P-125 | **No links or handles in clan words**: refuse web addresses, "@" handles and invite codes in a clan's description and "looking for" line (names already can't hold them). Grooming is the first risk Ofcom's gaming guidance names, and steering minors to other apps is what the EU's KIDS Act proposal targets. Against: a clan can't name its own Discord | Change | S | 038, 046 | new; the owner's call |

### Finding players

| # | Proposal | Kind | Effort | Evidence | Status |
|---|---|---|---|---|---|
| P-065 | **A link that starts as a guest**, for posts and listings: straight into the fight, the account one click away, while the bare address keeps the sign-in first. The beta post's top comment was "Instant downvote for needing an account"; galaxy.click refuses email walls; CrazyGames puts guests first. Today 46 words and three fields stand before the first blow, and only 52% of accounts came back after a day (027) | Change | S | 018, 019, 027 | new |
| P-066 | **Serve the two fonts from the game's own server**: one blocking request to Google gone, which is also unreliable in mainland China and drew a court award in Munich | Change | S | 018 | new |
| P-069 | **Keep a guest's game on phones**: ask the browser to persist the save, and say in the sign-in dialog or Settings (the Guest pill has no "?"; it opens the sign-in) that Safari clears a site's data after seven days away unless it's on the Home Screen | Add | S | 018, 041, 043 | new |
| P-067 | **Count where accounts come from**: a tag on each listing's link, counted at sign-up with no personal data. At 45 accounts nobody can tell which channel works | Add | S | 018 | new |
| P-128 | **List on scapelikes.com, without vote rewards**: a free directory of RuneScape-like games, reviewed, where AI is no bar; nine of its top ten are browser games, five idle. r/ScapeLikes itself is no launch pad (idle posts score about 1). Rewarding a vote every 10 hours would add a clock that pays players to advertise; tag the link (P-067) | Add | under S | 018, 045 | new; the owner's call |
| P-110 | **A way to reach the owner without Discord**: one address on the game's domain (Cloudflare's free Email Routing), shown in Settings and the wiki, the Reply-To of account mails, and a "Report" link on a clan's row. Today Discord is the only way in, and it is blocked in some countries. A report gets a receipt, a decision and a way to ask again; the address is public, since people named in clan text may report without an account (038) | Add | S | 030, 038, 043 | new |
| P-111 | **A changelog the owner approves at each deploy**: the deploy gathers the shipped commits' lines, and on the owner's yes the server posts them to the Discord. #announcements was last used on 29 October (044) | Add | S | 016, 030, 036, 044, 045 | new; with P-016 |
| P-112 | **The Discord set up for one person**: bugs and suggestions as forum channels with status tags, a thread per clan, open choices as native polls with an end date. Discord settings only | Change | under S | 001, 030, 042 | new |
| P-068 | **A second post from 21 November, after P-065 and P-020** (the sub allows one in 30 days): the guest link, a title naming free browser and phone play and the clan boss, a clip of the fight, one question, the full disclosure (P-020) in the sub's new form of 11 November: yes or no for code, graphics, text and sounds, all four yes here (sound made by AI-written code counts). Melvor Idle 2 opens on Steam only ($14.99, Windows, Mac and Linux, no phone or browser date), and its players asked about phones and browsers. Beside the post, the README's first line and the listings lead with what is the game's own and name Melvor lower: "a copy" is 7% of idle RPGs' negative reviews, at a median of 3.6 hours. Positive reviews praise a likeness about 10 times for each time they fault one (036): RuneScape without the chores, Melvor with friends. So name RuneScape's skills as the lineage, and lead with what is added: the full-screen fight and the weekly clan boss | Change | S | 018, 033, 035, 037, 036, 045, 043 | new; the owner's call |
| P-070 | **Delete my account**, in Settings and by a web page. Both app stores require it, and so does P-049's groundwork | Add | S–M | 018, 042, 045 | new |
| P-071 | **Opt-in push** for a full bank of crates and full offline time, accounts only, after P-008 | Add | M | 018 (thin demand) | new |
| P-073 | **Google Play as a Trusted Web Activity**, the same site; a closed test of 12 testers for 14 days first. The App Store last | Add | M | 018 | new |
| P-072 | **Steam later**: a Playtest to try a shell, then a page for Next Fest in June 2027. The web stays free. Reshaped by Kittens Game's paid Steam build of its free web game (80 reviews, about 100–120 playing, its sour note "a wrapper"): free on Steam, or a price only for Steam's own things, said beside "the web stays free" (045). Stone Story RPG costs $29.99 on Steam and nothing on iPhone, and 6 of its 10 most helpful Steam reviews fault the price (043) | Add | L | 010, 018, 045, 043 | new |

## Money: the owner's later plan

The evidence is in `010-money.md`; it is input to the owner's decision (ROADMAP, Decisions 2), not a recommendation to sell or not to. At 43 accounts money is negligible in any model, so it supports stating the plan now and charging at a store launch or a larger size.

**Whatever is chosen:**

| # | Proposal | Kind | Effort | Status |
|---|---|---|---|---|
| P-048 | **One page of questions to a lawyer and an accountant.** In Turkey, game-platform duties took effect on 1 November 2026, including for natural persons, with no size floor on the rating duty; no source says whether a developer's own site counts. If it does, the duty applies with nothing on sale. 038 adds ten questions on the UK's Online Safety Act, the EU's Digital Services Act and the KIDS and Digital Fairness Act proposals. 045 adds six: four on Turkey's game-platform and social-network texts (the age-rating regulation isn't published; a children's regulation for social network providers took effect on 1 November), one on the UK's children's code, one on the Digital Fairness Act's Annex I. 046 adds one: whether the UK's under-16 social media ban (regulations due by the end of 2026, in force in 2027, on Australia's model, which excludes online games) reaches a game with clans | Add | S | new; the most time-sensitive here |
| P-047 | **Say the plan in public**: `index.html` says "nothing to buy". Melvor's one sour note when it began charging was an old promise | Change | S | new |
| P-049 | **Groundwork before any sale**: terms, privacy, refund and contact pages; an age question, spending off for minors; flags with an appeal (P-025); purchases in a server table with revocation; backups off the server. If the UK Act applies, the terms and contact are due now, not at a sale (P-124). The Digital Fairness Act's Annex I (62 practices) is the checklist for any sale: keep off items 11–14, 29, 31, 49 and 51–62 (045) | Add | M | new |
| P-050 | **Ask the players** what may be sold, as OSRS and Milky Way Idle did. Thin at tens of voters | Add | S | new |
| P-057 | **Never sell**: offline hours, random items, a tradable currency, one hero's extra clan attacks or potions. Each has a named cost in 006, 007 and 010. The EU's Digital Fairness Act proposal (11 November) would also bar pay-to-win and pay-to-progress for minors, which a game without age checks can't tell apart (038). Add help at a gate (anything that changes how a boss, a Lord, the Titan or a Trial tier goes) and looks that expire: the cultivation phone giants sell what breakthroughs need, and about 27 and 21 of their 50 most helpful US reviews raise paying, at 3.9 and 3.3 stars against 4.75 overall (042) | Remove | S | new |

**The options, least risk first:**

| # | Option | Brings (estimates, unverified) | Risk | Effort |
|---|---|---|---|---|
| P-051 | A: tips or a supporter badge | Tens to hundreds of dollars a month at best | Almost none | S–M |
| P-052 | B: one price at a store launch, a free tier, existing accounts keep all | $137,000 in six weeks (Scapewatch) to millions over years (Melvor), less the store's 30% | Where the free tier stops in a clan game; Steam's Wallet rule | L |
| P-053 | C: paid expansions | Melvor's yearly $4.99 | Judged by content; new power behind a price | L |
| P-054 | D: capped power that play can also earn (the owner's plan in its mildest form with a record, in solo games only) | Unknown here; such games score 92–95% | Compounding, buyers' standing, balance changes bound by what was sold | L |
| P-055 | E: a capped buy that lifts the whole clan, through the Hall (Clicker Heroes, at 89%) | Unknown | Clans pressing members to pay; must stay out of the Hydra ranking | M–L |
| P-056 | F: an open store of gems, passes and packs | The most money at scale; the evidence doesn't support it at this size | IdleOn's 26%, Milky Way Idle's dispute, regulators; needs phones and an audience | L |

## Research the loop will do before proposing

In the queue (`README.md`): a cross-browser check (Firefox, Safari); why the sensible bot climbs faster when sent away from the boss wall (013); how the Golbin Raid, Melvor's roguelite side mode, was received; task systems and a design for Hunts; whether to post near Melvor Idle 2's launch on 17 November 2026 (the owner's call).

## Deliberate choices the research questions (kept unless the owner reopens them)

- **Clicking pays:** a hand or macro at two clicks a second fells about twice an idle hero on easy stages. Players
  dislike idle games that reward sustained clicking (004); the owner keeps the click and calls a macro fair play.
- **A guest's game doesn't move to an account, and saves can't be exported** (001, 004): it keeps unchecked saves off
  the clans and boards; the cost is a player who wants an account later starts over.
- **The camp is bought by hand** (004: manual work should become automation): the Quartermaster is parked by the owner.
- **No chat, DMs or uploads** (deferred in the ROADMAP; 038 supports it): each would move the game's risk under the UK's Online
  Safety Act from low toward grooming and harassment, which Ofcom's gaming guidance ties to chat.

## Waiting on the owner from before this loop

- The clan ideas (27 October 2026): clan level and talents, clan wars, clan quests. The Clan Hall, the owner's
  favourite of them, is built (DESIGN §3.35). The owner's roadmap post (28 October, #general) asked players to vote
  between levels and quests; by 30 October it had no votes (001). P-004 now recommends quests first.
- ROADMAP's long-game items: an end boss (P-021), early Ascensions that each open something new, a cape for 100%
  completion (P-005).
- An in-game wiki link and a mark at attack speed's cap: the owner told a player on 1 November both would come "this
  week" (001). Not built.

## Declined or parked (kept so they are not proposed again without new evidence)

- A Wardrobe of bought looks (declined 27 October: "I want players to see their gear").
- The Quartermaster, a camp auto-buyer (parked 27 October: it would make prestiging stronger).
- Boss laws, rules that change the bosses (declined 27 October: rules on the walls go unnoticed). P-021 brings back one
  case, and says so.
- The clan rulers' habits (parked 27 October for a better clan idea).
- Ascend into a Trial (P-011, a player's idea): withdrawn 1 November. Faithless lasts one run and the tokens come back at
  the next prestige, so any prestige works.
- An announcement about the false flags, and giving back attacks beyond the one player's 4 (declined 4 November).
