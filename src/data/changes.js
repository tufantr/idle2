// What changed in the game, release by release (R13, the research loop's P-016): after a new version loads, a card lists
// its changes once, newest first, to a player who played before it (a new game starts with every release told). A line
// speaks only to a player who has met what it is about, so it spoils nothing (`need`: 'tab:<id>', a place opened, data/
// unlocks.js; 'seen:<id>', a piece of a screen, systems/disclosure.js; none: everyone). Its picture is that place's
// (`place`, a FEATURES key in ui/features.js). The words are the owner's: a release's lines wait for their OK.

export const CHANGES = [
    {
        id: '2026-12-02',
        lines: [
            { place: 'clan', need: 'tab:clan', text: "After a clan attack, its card says how much of the boss still stands." },
            { place: 'clan', need: 'tab:clan', text: 'The Clan "?" says what takes more of the boss: your depth, your strikes in its openings and your combat potion.' },
            { place: 'achievements', need: 'seen:tokens', text: 'Records stops at the last skill record there is.' },
            { place: 'achievements', need: 'tab:achievements', text: 'The time to a pet counts Lucky Paws and the other pet bonuses.' }
        ]
    }
];

/** The most lines one card shows, however many releases came while the player was away (a month back stays short). */
export const CHANGES_SHOWN_MAX = 6;

/** The newest release's id: what a new game has already been told. */
export const LATEST_CHANGES = CHANGES[0]?.id || '';
