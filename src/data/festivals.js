// Festivals on the calendar (R32, the research loop's P-107): once a year each, beside the weekend events (data/events.js).
// A festival opens on its day; each player starts it when they choose within its first `startWithin` days (it starts by
// itself at the end of them), and it runs `days` from then for that player. While it runs: its modifiers apply, Festival
// Tokens come every day as on an event's weekend (one count, one daily cap: a weekend inside it earns no more), the event
// shop is open with its cloak, and its own milestones pay by the tokens earned in it. The weekend events go on around it.
// The words are the owner's; the numbers are small, as an event's are.

export const FESTIVALS = [
    {
        id: 'midwinter', name: 'Midwinter', month: 11, day: 18, startWithin: 7, days: 14,   // (month 0-11: 18 December)
        cloak: '#6fa8dc', icon: '❄️', color: '#93c5fd', art: 'frost', particles: 'snow',   // (the fight's air while it runs: ui/scene.js)
        desc: 'The long nights: +10% XP from every skill and +10% gold, and Festival Tokens every day.',
        mods: { xpMult: 0.10, goldMult: 0.10 },
        milestones: [
            { tokens: 100, reward: { essence: 300 }, desc: '300 essence' },
            { tokens: 300, reward: { essence: 600, diamond: 2 }, desc: '600 essence and two diamonds' },
            { tokens: 600, reward: { essence: 1000, diamond: 4 }, desc: '1,000 essence and four diamonds' }
        ]
    }
];

export const festivalById = id => FESTIVALS.find(f => f.id === id) || null;

const DAY = 24 * 3600 * 1000;

/** A festival's window in the year of `now`: { opens, startBy, closes } (ms, UTC), `closes` the last day a run can end. */
export function festivalWindow(festival, now) {
    const year = new Date(now).getUTCFullYear();
    const at = y => Date.UTC(y, festival.month, festival.day);
    // a window that opened late last year may still be running in the new one (Midwinter into January)
    const opens = now < at(year) && now < at(year - 1) + (festival.startWithin + festival.days) * DAY ? at(year - 1) : at(year);
    return { opens, startBy: opens + festival.startWithin * DAY, closes: opens + (festival.startWithin + festival.days) * DAY, year: new Date(opens).getUTCFullYear() };
}
