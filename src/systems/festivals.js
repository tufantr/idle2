// The calendar's festivals (data/festivals.js): open on their day, started by the player within the first week (or by
// themselves at its end), running FESTIVAL days for that player. Pure where it can be; the Game starts one.

import { FESTIVALS, festivalById, festivalWindow } from '../data/festivals.js';
import { log } from './progress.js';

const DAY = 24 * 3600 * 1000;

/**
 * A festival as it stands for this player at `now`: { festival, phase, opens, startBy, startedAt, endsAt, earned, milestones }.
 * phase: 'soon' (before its day), 'open' (to start: until startBy), 'running', 'over' (this year's done or missed).
 * A festival not started by startBy counts as started then.
 */
export function festivalNow(state, festival, now) {
    const w = festivalWindow(festival, now);
    const mine = state.festivals?.[festival.id];
    const own = mine && mine.year === w.year ? mine : null;
    const startedAt = own?.startedAt ?? (now >= w.startBy ? w.startBy : null);
    const endsAt = startedAt === null ? null : startedAt + festival.days * DAY;
    const phase = now < w.opens ? 'soon' : startedAt === null ? 'open' : now < endsAt ? 'running' : 'over';
    return { festival, phase, opens: w.opens, startBy: w.startBy, startedAt, endsAt, year: w.year, earned: own?.earned || 0, milestones: own?.milestones || [] };
}

/** The festival running now for this player, or null (one at a time: the first in the list). */
export function runningFestival(state, now) {
    for (const f of FESTIVALS) { const s = festivalNow(state, f, now); if (s.phase === 'running') return s; }
    return null;
}

/** A festival open to start, or null. */
export function openFestival(state, now) {
    for (const f of FESTIVALS) { const s = festivalNow(state, f, now); if (s.phase === 'open') return s; }
    return null;
}

/** This year's record of a festival for the player, made as it is first needed (started at `startedAt`). */
function record(state, status) {
    if (!state.festivals) state.festivals = {};
    const mine = state.festivals[status.festival.id];
    if (!mine || mine.year !== status.year) state.festivals[status.festival.id] = { year: status.year, startedAt: status.startedAt, earned: 0, milestones: [] };
    return state.festivals[status.festival.id];
}

/** Start a festival now (its window open, not started yet). True if it began. */
export function startFestival(game, id) {
    const festival = festivalById(id);
    if (!festival) return false;
    const status = festivalNow(game.state, festival, game.now);
    if (status.phase !== 'open') { game.emit({ type: 'error', text: status.phase === 'soon' ? `${festival.name} opens on its day.` : `${festival.name} has begun already.` }); return false; }
    const mine = record(game.state, { ...status, startedAt: game.now });
    mine.startedAt = game.now;
    log(game, `${festival.icon} ${festival.name} begins: ${festival.days} days. ${festival.desc}`, 'achievement');
    game.emit({ type: 'festivalStart', festival: festival.id, endsAt: game.now + festival.days * DAY });
    game.markDirty();
    return true;
}

/**
 * A Festival Token earned while a festival runs (systems/events.js eventProgress): counted toward its milestones, each paid
 * once by `grant`. Returns the milestones reached.
 */
export function festivalTokenEarned(game, grant) {
    const status = runningFestival(game.state, game.now);
    if (!status) return [];
    const mine = record(game.state, status);
    if (mine.startedAt == null) mine.startedAt = status.startedAt;
    mine.earned = (mine.earned || 0) + 1;
    const reached = [];
    for (const m of status.festival.milestones) {
        if (mine.earned >= m.tokens && !mine.milestones.includes(m.tokens)) {
            mine.milestones.push(m.tokens);
            grant(game.state, m.reward);
            log(game, `${status.festival.icon} ${status.festival.name}: ${m.tokens} tokens earned — ${m.desc}!`, 'achievement');
            game.emit({ type: 'festivalMilestone', festival: status.festival.id, milestone: m });
            reached.push(m);
        }
    }
    return reached;
}
