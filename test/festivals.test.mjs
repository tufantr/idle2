// The calendar's festivals (R32, the research loop's P-107; data/festivals.js, systems/festivals.js): Midwinter opens on 18
// December, each player starts it within its first week (or it starts by itself after), and it runs 14 days for them,
// beside the weekend events: its bonuses, Festival Tokens every day on the one daily cap, its milestones, its cloak.
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { Game } from '../src/game.js';
import { migrateState } from '../src/core/state.js';
import { FESTIVALS, festivalById, festivalWindow } from '../src/data/festivals.js';
import { festivalNow, runningFestival, openFestival } from '../src/systems/festivals.js';
import { eventStatus, eventProgress } from '../src/systems/events.js';
import { EVENT_ACTIONS_PER_TOKEN, EVENT_DAILY_CAP, FESTIVAL_CLOAK_COST } from '../src/data/events.js';

const DAY = 24 * 3600 * 1000;
const MID = festivalById('midwinter');
const OPENS = Date.UTC(2026, 11, 18);

test('Midwinter on the calendar: soon, then open a week, then 14 days from the start, then over; into January too', () => {
    const s = new Game(null, OPENS - 5 * DAY).state;
    assert.equal(festivalNow(s, MID, OPENS - DAY).phase, 'soon');
    assert.equal(festivalNow(s, MID, OPENS + DAY).phase, 'open');
    assert.equal(openFestival(s, OPENS + DAY).festival.id, 'midwinter');
    // not started by the week's end: it begins by itself then
    const late = festivalNow(s, MID, OPENS + 8 * DAY);
    assert.deepEqual([late.phase, late.startedAt, late.endsAt], ['running', OPENS + 7 * DAY, OPENS + 21 * DAY]);
    // started on its first day, it ends 14 days later: over for the rest of the window, then next year's is soon
    s.festivals = { midwinter: { year: 2026, startedAt: OPENS, earned: 0, milestones: [] } };
    assert.equal(festivalNow(s, MID, OPENS + 15 * DAY).phase, 'over');
    assert.equal(festivalNow(s, MID, OPENS + 22 * DAY).phase, 'soon');
    s.festivals = {};
    // a January day still belongs to the December's window, and February waits for next December
    assert.equal(festivalWindow(MID, Date.UTC(2027, 0, 3)).opens, OPENS);
    assert.equal(festivalNow(s, MID, Date.UTC(2027, 0, 3)).phase, 'running');
    assert.equal(festivalNow(s, MID, Date.UTC(2027, 1, 1)).phase, 'soon');
    assert.equal(festivalWindow(MID, Date.UTC(2027, 1, 1)).opens, Date.UTC(2027, 11, 18));
});

test('started by the player when they choose, it runs 14 days from then, and its bonuses apply only then', () => {
    const game = new Game(null, OPENS - DAY);
    assert.equal(game.startFestival('midwinter'), false, 'not before its day');
    game.now = OPENS + 2 * DAY;
    game.recompute();
    assert.equal(game.derived.festival, null);
    const xp = game.derived.xpMult;
    assert.equal(game.startFestival('midwinter'), true);
    assert.equal(game.startFestival('midwinter'), false, 'once');
    const run = runningFestival(game.state, game.now);
    assert.deepEqual([run.startedAt, run.endsAt], [OPENS + 2 * DAY, OPENS + 16 * DAY]);
    game.recompute();
    assert.equal(game.derived.festival, 'midwinter');
    assert.ok(game.derived.xpMult > xp, 'its XP');
    // saved and loaded
    const back = migrateState(JSON.parse(game.serialize(game.now)), game.now);
    assert.deepEqual(back.festivals.midwinter, { year: 2026, startedAt: OPENS + 2 * DAY, earned: 0, milestones: [] });
    assert.equal(runningFestival(back, OPENS + 15 * DAY).festival.id, 'midwinter');
    assert.equal(runningFestival(back, OPENS + 17 * DAY), null, 'over after its 14 days');
    // odd values come back in range, unknown festivals go
    const odd = JSON.parse(game.serialize(game.now));
    odd.festivals = { midwinter: { year: '2026', startedAt: 'x', earned: -5, milestones: [100, 7, 'a'] }, nonsense: { year: 2026 } };
    assert.deepEqual(migrateState(odd, game.now).festivals, { midwinter: { year: 2026, startedAt: null, earned: 0, milestones: [100] } });
});

test('while it runs, Festival Tokens come every day on the one daily cap, and its milestones pay by them', () => {
    const tuesday = Date.UTC(2026, 11, 22, 12);   // a weekday inside the festival, no weekend event
    const game = new Game(null, tuesday);
    const s = game.state;
    assert.equal(eventStatus(s, tuesday).active, false);
    assert.equal(eventProgress(game, EVENT_ACTIONS_PER_TOKEN * 5), 0, 'a weekday without the festival: nothing');
    s.festivals = { midwinter: { year: 2026, startedAt: OPENS, earned: 0, milestones: [] } };
    s.resources.essence = 0;
    assert.equal(eventProgress(game, EVENT_ACTIONS_PER_TOKEN * 5), 5);
    assert.equal(s.events.tokens, 5);
    assert.equal(s.festivals.midwinter.earned, 5);
    // the day's cap holds
    eventProgress(game, EVENT_ACTIONS_PER_TOKEN * 1000);
    assert.equal(s.events.earnedToday, EVENT_DAILY_CAP);
    assert.equal(s.festivals.midwinter.earned, EVENT_DAILY_CAP);
    // its first milestone at 100: the next days
    for (let d = 1; d <= 2; d++) { game.now = tuesday + d * DAY; eventProgress(game, EVENT_ACTIONS_PER_TOKEN * EVENT_DAILY_CAP); }
    assert.ok(s.festivals.midwinter.milestones.includes(100));
    assert.equal(s.resources.essence, MID.milestones[0].reward.essence);
});

test("its cloak is in the event shop while it runs, a look to keep", () => {
    const game = new Game(null, Date.UTC(2026, 11, 22, 12));
    const s = game.state;
    s.events.tokens = FESTIVAL_CLOAK_COST + 1;
    assert.equal(game.buyFestivalCloak('midwinter'), false, 'not while it is not running');
    s.festivals = { midwinter: { year: 2026, startedAt: OPENS, earned: 0, milestones: [] } };
    assert.equal(game.buyFestivalCloak('midwinter'), true);
    assert.equal(s.events.cloaks.midwinter, true);
    assert.equal(s.events.tokens, 1);
    assert.equal(game.setHeroCape('fest_midwinter'), true, 'worn as a look');
    assert.equal(migrateState(JSON.parse(game.serialize(game.now)), game.now).events.cloaks.midwinter, true);
});

test('the calendar data hangs together', () => {
    for (const f of FESTIVALS) {
        assert.ok(f.days > 0 && f.startWithin > 0 && f.month >= 0 && f.month < 12 && f.day >= 1 && f.day <= 28);
        assert.match(f.cloak, /^#[0-9a-f]{6}$/i);
        assert.deepEqual(f.milestones.map(m => m.tokens), [...f.milestones.map(m => m.tokens)].sort((a, b) => a - b));
        assert.ok(f.milestones.at(-1).tokens <= f.days * EVENT_DAILY_CAP, 'its last milestone can be reached in its days');
    }
});

test('on the Events tab: a button to begin it while it waits, then its milestones; the shop open on a weekday; a "!" and a pill', async () => {
    const { renderEvents, renderNav, renderHeader } = await import('../src/ui/render.js');
    const tuesday = Date.UTC(2026, 11, 22, 12);
    const game = new Game(null, tuesday);
    const s = game.state;
    s.unlocks.events = true;
    game.recompute();
    const open = renderEvents(game);
    assert.match(open, /FI\.startFestival\('midwinter'\)/, 'a button to begin it');
    assert.match(open, /Begins by itself in/);
    assert.match(renderNav(game, { tab: 'combat' }), /Midwinter is here: begin it when you choose/, 'a "!" on the Events tab');
    assert.equal(game.startFestival('midwinter'), true);
    game.recompute();
    const running = renderEvents(game);
    assert.doesNotMatch(running, /FI\.startFestival/);
    assert.match(running, /Ends in/);
    assert.match(running, /ms-track[^>]*Milestones: 0 tokens earned in Midwinter/);
    assert.match(running, /FI\.buyFestivalCloak\('midwinter'\)/, 'its cloak in the shop');
    assert.match(running, /<h2>Event shop<\/h2><span class="muted small">Open<\/span>/, 'open on a weekday while it runs');
    assert.doesNotMatch(renderNav(game, { tab: 'combat' }), /Midwinter is here/, 'begun: no "!"');
    assert.match(renderHeader(game, { tab: 'combat' }, { loggedIn: false }), /festival-pill[^>]*aria-label="Midwinter, /, 'a pill while it runs');
    // before its day, nothing of it
    const early = new Game(null, Date.UTC(2026, 11, 1, 12));
    early.state.unlocks.events = true;
    early.recompute();
    assert.doesNotMatch(renderEvents(early), /Midwinter/);
});
