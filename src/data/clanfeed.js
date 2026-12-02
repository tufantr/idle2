// The clan's life (R35, the research loop's P-003; Landing 5, December 2026): the Clan tab lists members' moments, as their
// saves upload: a new best stage at each hundred (a Lord's from 200), a skill at 99, a pet, a unique, a Trial tier, an
// Ascension, the Unsung's fall. The server notes them (api/index.js, the save), from the member's numbers before the upload and after it
// (core/power.js powerSummary), and keeps them FEED_DAYS; members see the latest FEED_SHOWN.
// A member back after a month must not flood it: an upload makes at most one line of each kind (its latest), a skill's 99s
// at most FEED_99S. A number the numbers before it didn't have (an upload from before this) makes none: it was always there.

export const FEED_DAYS = 14;
export const FEED_SHOWN = 20;
export const FEED_99S = 3;
export const FEED_KINDS = ['stage', 'skill99', 'pet', 'unique', 'trial', 'ascension', 'unsung'];

const hundredOf = n => Math.floor((Number(n) || 0) / 100) * 100;
const list = v => (Array.isArray(v) ? v.map(String) : null);
const count = v => (Number.isFinite(Number(v)) && v !== null && v !== undefined ? Number(v) : null);

/**
 * The moments an upload makes ([{ kind, value }], `value` a string), from the member's numbers before it and after it; none
 * for a first upload (nothing before), and none of a kind the numbers before it didn't count.
 */
export function feedMoments(before, after) {
    if (!before || !after) return [];
    const out = [];
    const stage = hundredOf(after.bestStage);
    if (stage >= 100 && stage > hundredOf(before.bestStage)) out.push({ kind: 'stage', value: String(stage) });
    const was99 = list(before.skills99);
    if (was99) for (const id of (list(after.skills99) || []).filter(id => !was99.includes(id)).slice(0, FEED_99S)) out.push({ kind: 'skill99', value: id });
    const pets = list(before.pets);
    const newPet = pets && (list(after.pets) || []).find(id => !pets.includes(id));
    if (newPet) out.push({ kind: 'pet', value: newPet });
    const uniques = list(before.uniques);
    const newUnique = uniques && (list(after.uniques) || []).filter(id => !uniques.includes(id)).at(-1);
    if (newUnique) out.push({ kind: 'unique', value: newUnique });
    const tiers = count(before.trialTiers);
    if (tiers !== null && (Number(after.trialTiers) || 0) > tiers) out.push({ kind: 'trial', value: String(Math.floor(after.trialTiers)) });
    const ascended = count(before.ascensions);
    if (ascended !== null && (Number(after.ascensions) || 0) > ascended) out.push({ kind: 'ascension', value: String(Math.floor(after.ascensions)) });
    const felled = count(before.unsung);
    if (felled !== null && (Number(after.unsung) || 0) > felled) out.push({ kind: 'unsung', value: String(Math.floor(after.unsung)) });
    return out;
}
