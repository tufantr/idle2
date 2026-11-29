// The "What's new" card's facts (data/changes.js): the releases the player hasn't been told, newest first, each line only
// if the player has met what it is about. Pure: the UI writes the card, the Game marks it told.

import { CHANGES, CHANGES_SHOWN_MAX, LATEST_CHANGES } from '../data/changes.js';
import { seen } from './disclosure.js';
import { isUnlocked } from '../data/unlocks.js';

/** Has the player met what a line is about? */
function meets(state, need) {
    if (!need) return true;
    const [kind, id] = String(need).split(':');
    if (kind === 'tab') return isUnlocked(state, id);
    if (kind === 'seen') return seen(state, id);
    return false;
}

/**
 * The card to show: { id, lines } (`id` the newest release told now; lines newest first, at most CHANGES_SHOWN_MAX), or
 * null when every release has been told. A release with no line for this player is told without a card ({ id, lines: [] }).
 */
export function changesToTell(state) {
    const told = String(state.meta?.changesSeen || '');
    if (told === LATEST_CHANGES) return null;
    const at = CHANGES.findIndex(r => r.id === told);
    const fresh = at < 0 ? CHANGES : CHANGES.slice(0, at);
    if (!fresh.length) return null;
    const lines = fresh.flatMap(r => r.lines.filter(l => meets(state, l.need))).slice(0, CHANGES_SHOWN_MAX);
    return { id: fresh[0].id, lines };
}

/** The card was read (or had nothing for the player): every release up to the newest is told. */
export function markChangesTold(state) {
    if (!state.meta) return false;
    if (state.meta.changesSeen === LATEST_CHANGES) return false;
    state.meta.changesSeen = LATEST_CHANGES;
    return true;
}
