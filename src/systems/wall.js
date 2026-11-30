// A run at its wall (R31, the research loop's P-120; Landing 5, December 2026): the fight's dock offers the dungeon.
// The dungeons were reached from the Map's pins or the Dungeons tab, whose "!" is out of sight while the fight fills the
// screen. Measured with the fixed bot (research 039): a run standing at its wall gains by leaving it for a dungeon (+220
// stages at hour 300, five Seals against two) against waiting at it, but a player with Auto, which prestiges a stalled run,
// is ahead of both. So the offer goes only to a player who hasn't earned Auto, and beside Prestige, never in its place.

import { BALANCE } from '../core/formulas.js';
import { DUNGEONS, dungeonBossTime } from '../data/dungeons.js';
import { isUnlocked } from '../data/unlocks.js';
import { autoPrestigeEarned } from './prestige.js';
import { dungeonNow, dungeonPreview, dungeonTier, dungeonUnlocked, ownsUnique } from './dungeon.js';

/** A run stands at its wall: fighting on the stages (not staying on a stage on purpose), BALANCE.prestige.readyStallMs without a new best. */
export const atWall = state => {
    const c = state.combat;
    return !!(c.active || c.recovering) && c.mode === 'stages' && !c.farmMode && (c.stallMs || 0) >= BALANCE.prestige.readyStallMs;   // (resting after a fall at it too)
};

/** A dungeon's boss beaten well inside its time (the dungeon card's "You are ready": render.js readinessClass). */
function sureClear(derived, d) {
    const fight = dungeonPreview(derived, d).bossFight;
    return fight.killSeconds <= 0.7 * Math.min(dungeonBossTime(d.tier) / 1000, fight.surviveSeconds);
}

/**
 * The dungeon the dock offers a run at its wall, at the open tier, or null: to a player without Auto earned, a dungeon whose
 * boss he beats well inside its time, the deepest such whose unique isn't his at this tier, else the deepest.
 */
export function dungeonAtWall(state, derived, now) {
    if (!derived || !isUnlocked(state, 'dungeons') || autoPrestigeEarned(state, now) || !atWall(state)) return null;
    const cleared = DUNGEONS.map(base => dungeonNow(state, base)).filter(d => dungeonUnlocked(state, d) && sureClear(derived, d));
    if (!cleared.length) return null;
    const tier = dungeonTier(state);
    const wanted = cleared.filter(d => !ownsUnique(state, d.unique, tier));
    return (wanted.length ? wanted : cleared).at(-1);
}
