// What changed in the game, release by release (R13, the research loop's P-016): after a new version loads, a card lists
// its changes once, newest first, to a player who played before it (a new game starts with every release told). A line
// speaks only to a player who has met what it is about, so it spoils nothing (`need`: 'tab:<id>', a place opened, data/
// unlocks.js; 'seen:<id>', a piece of a screen, systems/disclosure.js; none: everyone). Its picture is that place's
// (`place`, a FEATURES key in ui/features.js). The words are the owner's: a release's lines wait for their OK.

export const CHANGES = [
    {
        id: '2027-01-20',
        lines: [
            { place: 'achievements', need: 'seen:gilded_pet', text: "A gilded pet can wear its plain coat again: tap the coin on its card in the Collection." },
            { place: 'clan', need: 'tab:clan', text: "If your game can't be saved to the server, a clan attack now waits instead of counting an older save." }
        ]
    },
    {
        id: '2027-01-13',
        lines: [
            { place: 'accessibility', text: "The game's own sounds are softer now, so the music comes through." }
        ]
    },
    {
        id: '2027-01-06',
        lines: [
            { place: 'clanquests', need: 'tab:clan', text: "Your clan's Work quest counts XP past a skill's end too." },
            { place: 'trials', need: 'seen:ascended', text: 'Hold the Line: bosses stand their ten seconds only past the last tier you cleared there.' },
            { place: 'clanhall', need: 'tab:clan', text: "Your clanmates' pets stand beside them in your clan's hall." },
            { place: 'accessibility', text: "On phones and tablets the game's own sounds play again." }
        ]
    },
    {
        id: '2026-12-30',
        lines: [
            { place: 'camp', text: 'The game has music: a quiet piece for each kind of place. Its slider is in Settings; the sound button turns it off with the rest.' },
            { place: 'unsung', need: 'seen:cradle', text: 'A door beside the stair, open from stage 2,000: the Cradle, on the Dungeons tab and off the map\'s edge.' },
            { place: 'unsung', need: 'seen:cradle', text: 'The leaderboards have the Cradle too: who has been through its door, and who was first.' },
            { place: 'trials', need: 'seen:shield_arm', text: 'Your third Ascension opens a tenth Trial, Shield Arm: your hero strikes with his defence, and his attack counts for nothing.' },
            { place: 'prestige', need: 'seen:deeper', text: 'From your fourth Ascension your runs start at a fifth of your best stage, not a tenth.' },
            { place: 'inventory', need: 'seen:trials', text: 'In a Trial\'s run the bag now keeps the gear your other runs want, whatever that run thinks of it.' }
        ]
    },
    {
        id: '2026-12-23',
        lines: [
            { place: 'trials', need: 'seen:ascended', text: 'A ninth Trial, Hold the Line, opens with your first Ascension: for a hero who can take a blow.' },
            { place: 'talents', need: 'seen:builds', text: 'From your second Ascension you keep two War Tree builds, and pick one for each run as you prestige, free.' },
            { place: 'achievements', need: 'seen:hunts', text: 'Hunts: tap a monster in the Bestiary, and your hero goes back for its next star, or for a whole land\'s.' },
            { place: 'achievements', need: 'tab:achievements', text: 'New to collect, for looks only: small companions from the dungeon bosses, gilded pets, and gold trim for a skill at its last XP.' },
            { place: 'combat', need: 'seen:small_window', text: 'In Chrome on a computer, the fight can go into a small window that stays on top: its button is in the top bar.' },
            { place: 'titan', need: 'seen:potions', text: 'A dungeon run or a Titan\'s fight begun with a fresh potion starts at your full health now, not at a fifth of it.' }
        ]
    },
    {
        id: '2026-12-16',
        lines: [
            { place: 'achievements', need: 'seen:lords', text: 'The Lords speak: each says one line when it first falls, and your Chronicle in Records keeps them, those you felled before too.' },
            { place: 'clan', need: 'tab:clan', text: "Clan life: your clanmates' new best stages, 99s, pets and uniques, on the Clan tab." },
            { place: 'clanhall', need: 'tab:clan', text: 'Your clanmates now stand in your clan\'s hall, each as they look.' },
            { place: 'clan', need: 'tab:clan', text: 'Join a clan mid-week and its banner is yours from Monday; a new clan\'s first week flies it at once.' },
            { place: 'accessibility', text: 'Hold to strike, in Settings: a press held on the monster, or Space held, strikes as often as clicking could.' }
        ]
    },
    {
        id: '2026-12-09',
        lines: [
            { place: 'clanquests', need: 'tab:clan', text: 'Clan quests: four goals a week, filled by what your clan does anyway, each third paying the hall.' },
            { place: 'clanhall', need: 'tab:clan', text: "A clan's level, its hall's room levels added up, shows on its header and in the clan list." }
        ]
    },
    {
        id: '2026-12-02',
        lines: [
            { place: 'clan', need: 'tab:clan', text: 'A clan attack\'s card says how much of the boss still stands, and the Clan "?" what takes more of it.' },
            { place: 'shop', need: 'tab:shop', text: 'Each Shop pack has a stock of 10 now, back over the hour.' },
            { place: 'titan', need: 'tab:dungeons', text: 'Up to 8 Titan attempts now wait for you, not 3.' },
            { place: 'trials', need: 'seen:trials', text: "A week's laurels you don't win now wait one week more." },
            { place: 'talents', need: 'seen:talents', text: "Berserker also counts once a boss's clock is under half, not a quarter." },
            { place: 'achievements', need: 'tab:achievements', text: 'Records stops at the last skill record there is, and a pet\'s time counts Lucky Paws.' }
        ]
    }
];

/** The most lines one card shows, however many releases came while the player was away (a month back stays short). */
export const CHANGES_SHOWN_MAX = 10;

/** The newest release's id: what a new game has already been told. */
export const LATEST_CHANGES = CHANGES[0]?.id || '';
