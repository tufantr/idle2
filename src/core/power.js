// Deterministic combat power from a save, shared by the game and the server. The server computes
// clan-boss damage and leaderboard numbers with this from the save it stores, so a client never
// submits a number another player sees.

import { migrateState, MAX_STAGE } from './state.js';
import { deriveStats, BASE } from './modifiers.js';
import { levelForXp, combatLevelForXp, XP_FOR_MAX_LEVEL, MAX_LEVEL } from './xp.js';
import { enemyBaseStats, BALANCE, supplyMult } from './formulas.js';
import { TRIALS, WEEK_MS, WEEKLY_FROM, PACT_MAX, trialTarget, trialTier, laurelsOf, weeklyTrialAt } from '../data/trials.js';
import { capeWorn, capeTrimmed } from '../data/capes.js';
import { companionPet, petGilt } from '../data/pets.js';
import { CLAN_ATTACK_SECONDS, CLAN_FIGHT_MS, CLAN_GUARD, CLAN_ATTACKS_PER_DAY, CLAN_ATTACK_BANK, CLAN_BANNER, CLAN_BOSS, clanBossHealth, ENDLESS, CLAN_DIVISIONS, CLAN_TABLE, rankedAsTable, clanTable, divisionOf, endlessDepth, clanDepthScore, CLAN_POWER, clanPowerOf } from '../data/social.js';

export { CLAN_ATTACK_SECONDS, CLAN_FIGHT_MS, CLAN_GUARD, CLAN_ATTACKS_PER_DAY, CLAN_ATTACK_BANK, CLAN_BANNER, CLAN_BOSS, clanBossHealth, ENDLESS, CLAN_DIVISIONS, CLAN_TABLE, rankedAsTable, clanTable, divisionOf, endlessDepth, clanDepthScore, CLAN_POWER, clanPowerOf };   // the server reads them here

/** The start of the week holding `now`, as the week's Trial counts weeks (for the server's board). */
export { LEADER_AWAY_DAYS } from '../data/social.js';
export const trialWeekStart = now => weeklyTrialAt(now).start;
export { supplyMult };   // the server sizes the clan boss by it (api/index.js shareOf)
export { clanWordsOk, CLAN_WORDS_REFUSED } from '../data/social.js';   // what a clan's words may hold (api/index.js)
export { HALL, HALL_ROOMS, HALL_STAGES, ROOM_SECONDS, WEEKLY_SECONDS, CLOAK_STAGE, BANNER_COLOURS, BANNER_EMBLEMS, roomLevel, hallLevels, hallStage, hallRoom, giftWorth, roomTakes } from '../data/clanhall.js';   // the Clan Hall's (api/index.js)
export { CLAN_QUESTS, QUEST_STEPS, QUEST_STEP_WORK, QUEST_SHARE_CAP, questBoard, questAmounts } from '../data/clanquests.js';   // clan quests (api/index.js questsOf)
export { FEED_DAYS, FEED_SHOWN, feedMoments } from '../data/clanfeed.js';   // the clan's life (api/index.js, the save and the clan)

/** Expected damage per second: attack × crit expectation ÷ interval. No dice. */
export function expectedDps(derived) {
    const critMult = 1 + derived.critChance * (derived.critDmg - 1);
    return derived.atk * critMult / (derived.attackInterval / 1000);
}

/**
 * The hero of a stored save as the server judges it: no Focus, timed boosts, potion or Trial, so numbers are
 * stable. A clan attack (`clan`) is fought with the combat potion picked (the owner, October 2026), as the
 * game's own clan fight drinks it at its start: it counts with a dose running or a bottle left
 * (core/modifiers.js potionEffects).
 */
function stableState(rawState, now, { clan = false } = {}) {
    const state = migrateState(rawState, now);
    state.meta.lastInputAt = now;
    state.meta.lastActiveAt = now;
    for (const mg of Object.values(state.minigame)) mg.boostUntil = 0;
    state.bonfire.until = 0;
    if (clan) state.combat.mode = 'clan';
    else state.combat.potion = 'none';
    state.combat.dungeonPotion = 'none';
    state.workPotion = { id: 'none', ms: 0 };
    state.trials.active = null;   // a Trial's rule handicaps a run, not the hero the boards compare
    state.clanBanner = { week: '', kills: 0 };   // the clan's banner is the week's: not on the boards, nor in the clan fight
    return state;
}

/** Is the clan boss's guard down `ms` into a fight? */
export function clanGuardDown(ms) {
    const t = ms - CLAN_GUARD.first;
    return t >= 0 && t % CLAN_GUARD.every < CLAN_GUARD.open;
}

/**
 * The strikes a fight of `ms` could really hold, from what a page sent: numbers inside the fight, in
 * time order, at most one per BALANCE.combat.strikeGapMs (the game's own rule). The rest are dropped,
 * so a forged list deals no more than a perfect player's.
 */
export function cleanStrikes(raw, ms = CLAN_FIGHT_MS) {
    if (!Array.isArray(raw)) return [];
    const gap = BALANCE.combat.strikeGapMs;
    const times = raw.slice(0, 2000).filter(t => typeof t === 'number' && Number.isFinite(t) && t >= 0 && t <= ms).sort((a, b) => a - b);
    const kept = [];
    for (const t of times) if (!kept.length || t - kept[kept.length - 1] >= gap) kept.push(Math.round(t));
    return kept;
}

/**
 * Damage of a clan fight of `ms` milliseconds for the hero `derived`, with its strikes (ms into the
 * fight, cleaned). Expected values, no dice: the hero attacks every attackInterval from the start; a
 * strike while the guard is down is CLAN_GUARD.mult × BALANCE.combat.manualHitMult of an attack and
 * builds the combo, which raises every hit as it does in a fight (systems/combat.js); one at another
 * time glances off.
 */
export function clanFightDamage(derived, strikes, ms = CLAN_FIGHT_MS) {
    const b = BALANCE.combat;
    const hit = derived.atk * (1 + Math.min(BASE.caps.critChance, derived.critChance) * (derived.critDmg - 1));
    const interval = Math.max(1, derived.attackInterval);
    const step = 50;
    let combo = 0, lastStrike = -Infinity, nextAttack = interval, s = 0;
    let base = 0, struck = 0, guarded = 0;
    for (let t = 0; t <= ms; t += step) {
        if (combo > 0 && t - lastStrike > b.comboDecayAfterMs) combo = Math.max(0, combo - (0.05 + combo / 100));
        for (; s < strikes.length && strikes[s] < t + step; s++) {
            if (!clanGuardDown(strikes[s])) continue;   // it glances off the guard
            combo = Math.min(b.comboMax, combo + 1 / (1 + combo / 40));
            lastStrike = strikes[s];
            guarded++;
            struck += hit * b.manualHitMult * CLAN_GUARD.mult * (1 + Math.min(b.comboMax, combo) * b.comboDmgPerStack);
        }
        for (; nextAttack < t + step && nextAttack <= ms; nextAttack += interval) base += hit * (1 + Math.min(b.comboMax, combo) * b.comboDmgPerStack);
    }
    return { damage: Math.floor(base + struck), base: Math.floor(base), struck: Math.floor(struck), strikes: strikes.length, guarded };
}

/**
 * What striking through every opening (a strike each BALANCE.combat.strikeGapMs while the guard is down) makes a clan attack
 * worth against one only watched, for a hero swinging every `interval` ms: ×1.33 at attack speed's cap, more for a slower
 * hero, whose own swings count for less beside his strikes (the Clan's "?" says it; tools/clanpower.mjs sizes the boss on it).
 */
export function strikeWorth(interval) {
    const hero = { atk: 1000, critChance: 0, critDmg: 1, attackInterval: interval };
    const strikes = [];
    for (let t = 0; t <= CLAN_FIGHT_MS; t += BALANCE.combat.strikeGapMs) if (clanGuardDown(t)) strikes.push(t);
    return clanFightDamage(hero, strikes).damage / clanFightDamage(hero, []).damage;
}

/** The hero's plain attack: a whole clan fight without a strike or a potion (the clan's boss is sized by it, and the boards show it). */
export function plainAttack(rawState, now = Date.now()) {
    return clanFightDamage(deriveStats(stableState(rawState, now)), []).damage;
}

/**
 * How much harder than the hero is now a clan attack lands: his best plain attack of the past week over his plain
 * attack now, never below 1. The camp is packed up at every prestige and grows through a run, so the same hero hit
 * seven times harder at a run's end than just after a prestige (the owner, October 2026): the attack is his best.
 */
export function clanAttackScale(best, plain) {
    return Number.isFinite(best) && best > 0 && Number.isFinite(plain) && plain > 0 ? Math.max(1, best / plain) : 1;
}

/**
 * A clan attack from a stored save (the server's reckoning): `strikes` and `ms` as the page sent them, `best` the hero's
 * best plain attack of the past week (the server's record of his saves: api/index.js). The fight is the hero's own, so
 * its strikes, its potion and its length count as they do; its damage is then raised to his best (clanAttackScale).
 */
export function clanAttackFromSave(rawState, strikes, ms = CLAN_FIGHT_MS, now = Date.now(), best = 0) {
    const fightMs = Math.max(0, Math.min(CLAN_FIGHT_MS, Number.isFinite(Number(ms)) ? Number(ms) : CLAN_FIGHT_MS));
    const fight = clanFightDamage(deriveStats(stableState(rawState, now, { clan: true })), cleanStrikes(strikes, fightMs), fightMs);
    const plain = plainAttack(rawState, now);
    const scale = clanAttackScale(best, plain);
    return { ...fight, damage: Math.floor(fight.damage * scale), base: Math.floor(fight.base * scale), struck: Math.floor(fight.struck * scale), plain, scale };
}

/** Summary of a stored save for social features. Accepts any raw save object. */
const weekOfTrials = at => Math.floor((at - WEEKLY_FROM) / WEEK_MS);

export function powerSummary(rawState, now = Date.now()) {
    const state = stableState(rawState, now);
    const derived = deriveStats(state);
    const totalLevel = Object.values(state.skills).reduce((sum, s) => sum + levelForXp(s.xp), 0);
    return {
        dps: expectedDps(derived),
        attackDamage: clanFightDamage(derived, []).damage,   // a clan fight without a strike (sizes the boss)
        bestStage: state.combat.bestStage,
        totalLevel,
        // (Combat's XP past twice level 99's is the War Tree's, counted by its levels below: data/talents.js)
        totalXp: Object.entries(state.skills).reduce((sum, [id, s]) => sum + Math.min(s.xp || 0, id === 'combat' ? 2 * XP_FOR_MAX_LEVEL : Infinity), 0),
        xpPast: Math.floor(state.stats.xpPast || 0),   // XP earned in skills already at their last: with totalXp, what a clan's Work quest counts (data/clanquests.js)
        warLevel: Math.max(0, combatLevelForXp(state.skills.combat?.xp || 0) - MAX_LEVEL),   // Combat's levels past 99: the War Tree's points
        tokens: state.prestige.tokens,
        combatLevel: derived.combatLevel,
        titanKills: state.titan.kills,
        dungeonClears: state.stats.dungeonClears || 0,
        prestiges: state.prestige.count,
        stars: state.ascension.stars,                // Ascension's Stars (data/ascension.js)
        tokenGain: derived.tokenMult,                // what every prestige's tokens are multiplied by (Stars, medals, uniques)
        // Trial tiers whose stage is past the best stage ever reached: none in a save that was played
        trialTiersBeyondBest: TRIALS.reduce((n, t) => n + Array.from({ length: trialTier(state, t.id) }, (_, i) => trialTarget(t, i + 1)).filter(stage => stage > state.combat.bestStage).length, 0),
        // the best stage this week in the week's Trial, and the week it belongs to (the week's board)
        weeklyTrial: state.trials.weekly?.start === weeklyTrialAt(now).start ? state.trials.weekly.best || 0 : 0,
        weeklyTrialWeek: weeklyTrialAt(now).start,
        // laurels past what the weeks since the save began allow: the Trial's weeks, Monday to Monday (data/trials.js), the
        // one it began in among them; a Pact with the week's Trial stakes up to PACT_MAX a week
        laurelsBeyondWeeks: Math.max(0, laurelsOf(state) - PACT_MAX * Math.max(1, weekOfTrials(now) - weekOfTrials(Number(state.meta.createdAt) || 0) + 1)),
        // what the clan's life notices between two uploads (data/clanfeed.js feedMoments): skills at 99, pets, uniques found,
        // Trial tiers cleared, Ascensions
        skills99: Object.entries(state.skills).filter(([, s]) => levelForXp(s.xp || 0) >= MAX_LEVEL).map(([id]) => id),
        pets: [...Object.keys(state.pets || {}).filter(id => state.pets[id]), ...Object.keys(state.bossPets || {}).filter(id => state.bossPets[id])],   // (the dungeons' companions too: data/pets.js)
        uniques: Object.keys(state.uniques || {}).filter(id => state.uniques[id]),
        trialTiers: Math.max(0, Math.floor(state.stats.trialTiers || 0)),
        ascensions: Math.max(0, Math.floor(state.ascension.count || 0)),
        unsung: Math.max(0, Math.floor(state.unsung?.falls || 0)),   // the Unsung and its Echoes felled (systems/endboss.js)
        // how the hero looks, for his clanmates' hall (R35, P-038): no sprite names, what ui/sprites.js heroLayers draws from
        doll: heroDoll(state)
    };
}

/** The gear slots a hero's looks show (ui/sprites.js heroLayers). */
export const DOLL_SLOTS = ['Boots', 'Legs', 'Body', 'Gloves', 'Head', 'Weapon', 'Shield'];

/**
 * How a hero looks, as the clan's hall draws him (R35, P-038): his body and hair (data/looks.js), the cape he wears if he has
 * earned it (else his rank's cloak, from his prestiges), the tier of each piece he wears, a unique's id with it, and the pet
 * at his side (data/pets.js companionPet; `gilt`: in gold).
 */
export function heroDoll(state) {
    const eq = state.equipped || {};
    const gear = {};
    for (const slot of DOLL_SLOTS) {
        const item = eq[slot];
        if (item) gear[slot] = { tier: Math.max(1, Math.floor(Number(item.tier) || 1)), ...(item.uniqueId ? { uniqueId: String(item.uniqueId).slice(0, 40) } : {}) };
    }
    const cape = capeWorn(state)?.skill || '';
    const crown = !!state.hero?.crown && (state.unsung?.falls || 0) > 0;
    const pet = companionPet(state);
    return { look: String(state.hero?.look || ''), cape, ...(capeTrimmed(state, cape) ? { trim: true } : {}), ...(crown ? { crown: true } : {}),
        ...(pet ? { pet, ...(petGilt(state, pet) ? { gilt: true } : {}) } : {}), prestiges: Math.max(0, Math.floor(state.prestige?.count || 0)), gear };
}

// The fastest honest climb of the best stage, by depth: the most stages the simulator's players gained
// from each depth in an hour, four hours and a day fit `burst + perHour × hours`, from these rows
// ([stage, burst, perHour], straight lines between them; docs/DESIGN.md §3.17). First fitted to 166 runs
// of 150 to 400 hours; from stage 200 refitted in October 2026 to 378 runs of 150 to 1,000 hours on the
// balance since (Auto, Ascension, the records, the deep Abyss's easing past 400): a hero now gains up to
// 20 stages in an hour and 70 in a day around stage 250, 10 and 50 past 400, and 20 a day past 500. Refitted
// again for the endless climb (October 2026, DESIGN §3.30) to 28 runs of 600 to 1,200 hours with Auto, 21 of them
// on varied plans: the camp past 25 and the Legacy from the start, and the dense deep Abyss, where a run fresh
// from a prestige can gain 150 stages in an hour around stage 700 and 240 in a day. No row came down. With the
// forge without a top and Mythic gear, 90 in an hour past 1,500 (worst honest climb 50% of the allowance, then 1,500's
// row raised). Raised again with the Trials' endless ladders and Pacts (27 October 2026, DESIGN §3.26) on 28 runs of 400
// hours with Auto, the bot going into a Trial every fifth prestige as a player would: the 40 tiers fall between stages
// 300 and 500 and the rungs keep coming past them, so from 300 a hero gained 430 stages in 43 hours (76% of the
// allowance) and from 1,200 340 in 48 (72%). The rates an hour went up from 150 to 1,500 (a day's climb, not an hour's
// burst, was what came close); now the worst is 49%, and no row came down.
const CLIMB = [[0, 95, 10], [50, 55, 6], [100, 25, 4.5], [150, 25, 6.5], [200, 35, 6], [300, 40, 6.5], [350, 60, 6.5], [400, 60, 6.6],
    [450, 80, 7.2], [500, 130, 5.2], [600, 160, 4.5], [700, 170, 4.5], [800, 150, 5], [1000, 125, 4.2], [1200, 90, 3.8], [1500, 90, 1.5]];
export const CLIMB_MARGIN = 3;   // what the server allows over it: players who tap, and better plans than the bot's

/** The most a best stage of `fromStage` can honestly grow in `hours`, times CLIMB_MARGIN. */
export function honestClimb(fromStage, hours) {
    const s = Math.max(0, Number(fromStage) || 0);
    const next = CLIMB.findIndex(([at]) => at > s);
    let burst, perHour;
    if (next === -1) [, burst, perHour] = CLIMB[CLIMB.length - 1];
    else if (next === 0) [, burst, perHour] = CLIMB[0];
    else {
        const [a, b0, r0] = CLIMB[next - 1];
        const [b, b1, r1] = CLIMB[next];
        const f = (s - a) / (b - a);
        burst = b0 + (b1 - b0) * f;
        perHour = r0 + (r1 - r0) * f;
    }
    return CLIMB_MARGIN * (burst + perHour * Math.max(0, Number(hours) || 0));
}

/**
 * The most damage a clan attack can plausibly deal for a hero whose best stage is `bestStage`: felling
 * a boss 40 stages beyond it in 5 seconds, for the whole fight. Honest heroes stay far below it (at
 * most ~12% of it over 150 simulated hours), so only a save whose gear no play could have made goes
 * past it. The server flags such saves and never sizes a clan boss beyond it.
 */
export function plausibleAttackDamage(bestStage) {
    const stage = Math.max(1, Math.min(MAX_STAGE, Math.floor(Number(bestStage) || 1))) + 40;
    const bossHp = enemyBaseStats(stage).hp * BALANCE.enemy.bossHpMult * supplyMult(stage);   // (as tough as the supplies made it)
    return Math.floor(bossHp / 5 * CLAN_ATTACK_SECONDS);
}
