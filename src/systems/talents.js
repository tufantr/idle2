// The War Tree (data/talents.js): talent points from Combat's levels past 99, learned a rank at a time, unlearned all
// together for essence. The talents themselves are read where they bite (core/modifiers.js for their stats,
// systems/combat.js for their rules); this module says what a hero has and changes it.
//
// From the second Ascension (data/ascension.js BUILDS_FROM) he keeps two builds (the research loop's P-109: unlearning costs more each
// time, so nobody took a run in another build). Each has all his points. `ranks` is the build he fights with, `other` the one set
// aside, `build` which of the two he fights with (0 or 1), and `swap` that the next run takes the other up: the switch is free, and
// comes with a prestige only, so no run is spent changing builds between fights.

import { TALENTS, TALENT_POINTS_MAX, talentById, treeById, talentRank, talentPointsSpent, talentBlock, respecPrice } from '../data/talents.js';
import { BUILDS_FROM } from '../data/ascension.js';
import { combatLevelForXp, MAX_LEVEL } from '../core/xp.js';
import { log } from './progress.js';

export { talentRank, talentPointsSpent, respecPrice };

// (kept in `meta.talents` too, as the forge's levels are: core/state.js; a page running the older game drops `talents`. The second
// build has a key of its own there, `meta.builds`: a page from before it writes `meta.talents` anew)
const mirror = state => {
    const t = state.talents;
    state.meta.talents = { ranks: { ...t.ranks }, respecs: t.respecs || 0 };
    state.meta.builds = { other: { ...t.other }, build: t.build || 0, swap: !!t.swap };
};

/** Combat's levels past 99: the talent points earned (0 below 100). */
export const warLevel = state => Math.max(0, Math.min(TALENT_POINTS_MAX, combatLevelForXp(state.skills?.combat?.xp || 0) - MAX_LEVEL));

/** Talent points earned and not yet spent. */
export const talentPoints = state => Math.max(0, warLevel(state) - talentPointsSpent(state));

/** The War Tree is open once Combat passes level 99 (the disclosure `talents`). */
export const talentsOpen = state => warLevel(state) > 0 || !!state.settings?.devUnlockAll;

/** Are there two builds to keep? From the second Ascension, once the tree is open. */
export const buildsOpen = state => talentsOpen(state) && ((state.ascension?.count || 0) >= BUILDS_FROM || !!state.settings?.devUnlockAll);

/** The build he fights with (0 or 1), and the one the next run takes up. */
export const buildNow = state => (state.talents?.build === 1 ? 1 : 0);
export const buildNext = state => (buildsOpen(state) && state.talents?.swap ? 1 - buildNow(state) : buildNow(state));

/** The save as it would be with build `n` learned: what the tree shows and checks for the build set aside. (The state itself for his own.) */
export const asBuild = (state, n) => (n === undefined || n === buildNow(state) ? state : { ...state, talents: { ...state.talents, ranks: state.talents.other || {} } });

/** Pick the build the next run fights with: free, at the next prestige (systems/prestige.js turnBuild). True if it is one of two. */
export function chooseBuild(game, n) {
    const state = game.state;
    if (!buildsOpen(state) || (n !== 0 && n !== 1)) return false;
    state.talents.swap = n !== buildNow(state);
    mirror(state);
    game.markDirty();
    return true;
}

/** A new run begins: the build picked for it is taken up (called by doPrestige, before the stats are worked out). */
export function turnBuild(state) {
    const t = state.talents;
    if (!t?.swap) return false;
    t.swap = false;
    if (buildsOpen(state)) {
        [t.ranks, t.other] = [t.other || {}, t.ranks];
        t.build = 1 - buildNow(state);
    }
    mirror(state);
    return true;
}

/** Why a talent can't take a rank now (data/talents.js talentBlock), or null. */
export const learnBlock = (state, id) => {
    const t = talentById(id);
    return t ? talentBlock(state, t, talentPoints(state)) : 'unknown';
};

const BLOCKED = {
    full: 'That talent is full.',
    points: 'No talent points left: each combat level past 99 brings one.',
    row: 'That row opens with more points in its tree.',
    needs: 'Fill the talent above it first.',
    bridge: 'Fill a talent joined to it from above first.'
};

/** Learn one rank of a talent, in his own build or in build `n`. True if learned. */
export function learnTalent(game, id, n = buildNow(game.state)) {
    const state = game.state;
    const t = talentById(id);
    if (!t || !talentsOpen(state) || (n !== buildNow(state) && !buildsOpen(state))) return false;
    const view = asBuild(state, n);
    const block = talentBlock(view, t, talentPoints(view));
    if (block) { game.emit({ type: 'error', text: BLOCKED[block] }); return false; }
    if (view !== state && !state.talents.other) state.talents.other = {};
    const ranks = view === state ? state.talents.ranks : state.talents.other;
    ranks[id] = talentRank(view, id) + 1;
    mirror(state);
    const rank = ranks[id];
    game.recompute();
    game.emit({ type: 'talent', id, rank, max: t.max });
    if (rank === t.max && t.row === 7) log(game, `⚔️ ${t.name}: the ${treeById(t.tree).name}'s capstone.`, 'achievement');
    game.markDirty();
    return true;
}

/** Unlearn every talent of his own build, or of build `n`, all its points back, for essence (more each time: data/talents.js RESPEC). True if done. */
export function unlearnTalents(game, n = buildNow(game.state)) {
    const state = game.state;
    if (n !== buildNow(state) && !buildsOpen(state)) return false;
    const own = n === buildNow(state);
    if (!talentPointsSpent(asBuild(state, n))) return false;
    const price = respecPrice(state);
    if ((state.resources.essence || 0) < price) { game.emit({ type: 'error', text: `Unlearning the War Tree costs ${price.toLocaleString('en-US')} essence.` }); return false; }
    state.resources.essence -= price;
    if (own) state.talents.ranks = {};
    else state.talents.other = {};
    state.talents.respecs = (state.talents.respecs || 0) + 1;
    mirror(state);
    game.recompute();
    log(game, `⚔️ The War Tree unlearned for ${price.toLocaleString('en-US')} essence: every point back.`, 'info');
    game.emit({ type: 'talentsReset', price });
    game.markDirty();
    return true;
}

/** Every talent with its rank and what stands in its way: what the War Tree lays out. */
export function talentBoard(state) {
    const points = talentPoints(state);
    return TALENTS.map(t => ({ talent: t, rank: talentRank(state, t.id), block: talentBlock(state, t, points) }));
}
