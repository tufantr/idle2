// Weekend events: which one is running, Festival Tokens from play, milestones and the event shop.
// Everything is derived from the UTC calendar, so events work offline and need no server.

import { charmById, CHARM_TOKEN_COST } from '../data/charms.js';
import { charmOpen, charmRoom, addCharges } from './charms.js';
import { EVENTS, EVENT_START_DAY, EVENT_LENGTH_HOURS, EVENT_ACTIONS_PER_TOKEN, EVENT_DAILY_CAP, EVENT_MILESTONES, EVENT_SHOP, FESTIVAL_CLOAK_COST, eventById } from '../data/events.js';
import { RESOURCES } from '../data/resources.js';
import { log } from './progress.js';
import { runningFestival, festivalTokenEarned } from './festivals.js';
import { festivalById } from '../data/festivals.js';

const DAY = 24 * 3600 * 1000;
const WEEK = 7 * DAY;
// The rotation counts weekends (from a Friday) through the first `count` events, starting at `offset`.
// When an event joins, a new era begins at a future weekend, so the weekends already run (and the one
// running) keep their events.
export const ROTATION_ERAS = [
    { from: Date.UTC(2024, 0, 5), count: 5, offset: 0 },
    { from: Date.UTC(2026, 9, 16), count: 6, offset: 5 }    // Lucky Paws joins, after Gold Fever
];

/** 00:00 UTC of the most recent event start day at or before `now`. */
function windowStart(now) {
    const d = new Date(now);
    const midnight = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
    return midnight - ((d.getUTCDay() - EVENT_START_DAY + 7) % 7) * DAY;
}

function eventForWindow(start) {
    let era = ROTATION_ERAS[0];
    for (const e of ROTATION_ERAS) if (start >= e.from) era = e;
    const n = Math.floor((start - era.from) / WEEK) + era.offset;
    return EVENTS[((n % era.count) + era.count) % era.count];
}

/**
 * The current or next event: { event, active, instance, startsAt, endsAt }. `instance` identifies
 * one run of an event (its milestones reset with it). settings.forceEvent (developer) runs one now.
 */
export function eventStatus(state, now) {
    const forced = state.settings?.forceEvent && eventById(state.settings.forceEvent);
    if (forced) return { event: forced, active: true, instance: `${forced.id}:forced`, startsAt: now - DAY, endsAt: now + DAY };
    const start = windowStart(now);
    const end = start + EVENT_LENGTH_HOURS * 3600 * 1000;
    if (now < end) {
        const event = eventForWindow(start);
        return { event, active: true, instance: `${event.id}:${start}`, startsAt: start, endsAt: end };
    }
    const next = start + WEEK;
    return { event: eventForWindow(next), active: false, instance: null, startsAt: next, endsAt: next + EVENT_LENGTH_HOURS * 3600 * 1000 };
}

function grant(state, reward) {
    for (const [id, qty] of Object.entries(reward)) if (RESOURCES[id]) state.resources[id] += qty;
}

/**
 * Count `amount` actions (a skill action, a kill; a harvest counts 5) toward Festival Tokens.
 * Returns the number of tokens earned.
 */
export function eventProgress(game, amount = 1) {
    const state = game.state;
    const status = eventStatus(state, game.now);
    // a calendar festival (data/festivals.js) running makes tokens come every day, on one count and one daily cap
    const festival = runningFestival(state, game.now);
    if (!status.active && !festival) return 0;
    const ev = state.events;
    const day = new Date(game.now).toISOString().slice(0, 10);
    if (ev.day !== day) { ev.day = day; ev.earnedToday = 0; }
    if (status.active && ev.instance !== status.instance) { ev.instance = status.instance; ev.instanceEarned = 0; ev.milestones = []; }
    if (ev.earnedToday >= EVENT_DAILY_CAP) return 0;
    ev.progress += amount;
    let earned = 0;
    while (ev.progress >= EVENT_ACTIONS_PER_TOKEN && ev.earnedToday < EVENT_DAILY_CAP) {
        ev.progress -= EVENT_ACTIONS_PER_TOKEN;
        ev.tokens++;
        ev.earnedToday++;
        earned++;
        if (festival) festivalTokenEarned(game, grant);
        if (!status.active) continue;   // (the weekend's milestones count the weekend's tokens)
        ev.instanceEarned++;
        for (const m of EVENT_MILESTONES) {
            if (ev.instanceEarned >= m.tokens && !ev.milestones.includes(m.tokens)) {
                ev.milestones.push(m.tokens);
                grant(state, m.reward);
                log(game, `${status.event.icon} ${status.event.name}: ${m.tokens} tokens earned — ${m.desc}!`, 'achievement');
                game.emit({ type: 'eventMilestone', event: status.event, milestone: m });
            }
        }
    }
    if (ev.earnedToday >= EVENT_DAILY_CAP) ev.progress = 0;
    if (earned) game.markDirty();
    return earned;
}

/** Is the event shop open: a weekend event running, or a calendar festival (data/festivals.js)? */
export const eventShopOpen = (state, now) => eventStatus(state, now).active || !!runningFestival(state, now);

/**
 * Buy a festival cloak (data/capes.js): a look to keep. The running weekend event's, or with `id` a running festival's
 * (data/festivals.js).
 */
export function buyFestivalCloak(game, id = null) {
    const state = game.state;
    const status = eventStatus(state, game.now);
    const festival = id ? runningFestival(state, game.now) : null;
    if (id && festival?.festival.id !== id) { game.emit({ type: 'error', text: `${festivalById(id)?.name || 'That festival'} isn't running.` }); return false; }
    if (!festival && !status.active) { game.emit({ type: 'error', text: 'The event shop opens when the next event starts.' }); return false; }
    const e = festival ? festival.festival : status.event;
    if (!e.cloak) return false;
    if (!state.events.cloaks) state.events.cloaks = {};
    if (state.events.cloaks[e.id]) { game.emit({ type: 'error', text: `You have the ${e.name} cloak already.` }); return false; }
    if (state.events.tokens < FESTIVAL_CLOAK_COST) { game.emit({ type: 'error', text: `The ${e.name} cloak costs ${FESTIVAL_CLOAK_COST} Festival Tokens.` }); return false; }
    state.events.tokens -= FESTIVAL_CLOAK_COST;
    state.events.cloaks[e.id] = true;
    log(game, `🎉 The ${e.name} cloak is yours: wear it from Settings.`, 'achievement');
    game.emit({ type: 'festivalCloak', event: e.id, cape: `fest_${e.id}` });
    game.markDirty();
    return true;
}

/** A charm's charges for Festival Tokens (data/charms.js CHARM_TOKEN_COST), once the charm has opened. True if bought. */
export function buyEventCharm(game, id) {
    const state = game.state;
    const charm = charmById(id);
    if (!charm || !charmOpen(state, charm)) return false;
    if (!eventShopOpen(state, game.now)) { game.emit({ type: 'error', text: 'The event shop opens when the next event starts.' }); return false; }
    if (state.events.tokens < CHARM_TOKEN_COST) { game.emit({ type: 'error', text: `${charm.name} costs ${CHARM_TOKEN_COST} Festival Tokens.` }); return false; }
    if (!charmRoom(game, charm)) return false;
    state.events.tokens -= CHARM_TOKEN_COST;
    addCharges(game, charm, `${CHARM_TOKEN_COST} Festival Tokens`);
    return true;
}

export function buyEventItem(game, itemId) {
    const state = game.state;
    const item = EVENT_SHOP.find(i => i.id === itemId);
    if (!item) return false;
    if (!eventShopOpen(state, game.now)) { game.emit({ type: 'error', text: 'The event shop opens when the next event starts.' }); return false; }
    if (state.events.tokens < item.cost) { game.emit({ type: 'error', text: `${item.name} costs ${item.cost} Festival Tokens.` }); return false; }
    state.events.tokens -= item.cost;
    grant(state, item.gives);
    log(game, `🎉 Bought ${item.name} (${item.desc}).`, 'loot');
    game.markDirty();
    return true;
}
