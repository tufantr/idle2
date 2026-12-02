// Offline progress: replay the active action (or combat) for the time away, up to the cap.
// Uses the same code paths as online play so food, materials and deaths behave identically.

import { resolveAction, completeAction, canComplete, intervalFor } from './skilling.js';
import { tickCombat } from './combat.js';
import { spendWorkPotion } from './potions.js';
import { tickAutoPrestige } from './prestige.js';
import { masteryLevel } from './mastery.js';
import { isFocused, bonfireLit } from '../core/modifiers.js';
import { RESOURCES } from '../data/resources.js';
import { SKILLS } from '../data/skills.js';
import { levelForXp, combatLevelForXp } from '../core/xp.js';
import { DUNGEONS, dungeonAt } from '../data/dungeons.js';
import { ACHIEVEMENTS } from '../data/achievements.js';
import { RARITIES } from '../data/items.js';
import { itemScore, isUpgrade, canWear } from './inventory.js';
import { checkAchievements } from './progress.js';
import { expireMinigames } from './minigame.js';
import { PETS, petsHeld } from '../data/pets.js';
import { CAPES, capeTrimmed } from '../data/capes.js';
import { landsKnown } from '../data/bestiary.js';
import { ACTS, SPEAKING_LORDS } from '../data/story.js';
import { doorAfter, doorName } from '../data/endboss.js';
import { unsungFalls, unsungDoor } from './endboss.js';
import { MAX_STAGE } from '../core/state.js';

export const OFFLINE_MIN_MS = 60 * 1000;
// The replay hands control back every REPLAY_SLICE_MS of game time (offlineReplay), so a page can draw a frame
// between slices: a game minute of a deep hero with Auto prestige is about 5 ms at Chrome's 4× CPU throttle.
export const REPLAY_SLICE_MS = 60 * 1000;

/** Where he is in the climb: his stage, or the one he left to hunt (systems/hunt.js). */
const climbStage = state => state.combat.hunt?.back ?? state.combat.stage;

function snapshot(state) {
    return {
        resources: { ...state.resources },
        gold: state.gold,
        skills: Object.fromEntries(Object.entries(state.skills).map(([k, v]) => [k, v.xp])),
        stage: climbStage(state),
        kills: state.stats.kills,
        items: state.inventory.length,
        itemIds: new Set(state.inventory.map(i => i.id)),
        salvaged: state.stats.itemsSalvaged || 0,
        deaths: state.stats.deaths,
        dungeons: Object.fromEntries(DUNGEONS.map(d => [d.id, { ...state.dungeons[d.id] }])),
        pets: { ...state.pets, ...state.bossPets },
        uniques: state.stats.uniquesFound || 0,
        prestiges: state.prestige.count,
        tokens: state.prestige.tokens,
        gilded: state.stats.gildedKills || 0,
        stars: state.stats.bestiaryStars || 0,
        festival: state.events?.tokens || 0,
        combatMode: state.combat.mode
    };
}

/**
 * The best piece found or made while away (in the bag, and not among `knownIds`), worth a picture on the
 * welcome-back card: rare or better, or one that beats what he wears (the rarest first, then the strongest).
 * Null when none.
 */
export function bestFind(state, knownIds) {
    const rank = item => RARITIES.findIndex(r => r.id === item.rarity);
    let best = null;
    for (const item of state.inventory) {
        if (knownIds.has(item.id)) continue;
        if (!best || rank(item) > rank(best) || (rank(item) === rank(best) && itemScore(item) > itemScore(best))) best = item;
    }
    if (!best || (rank(best) < 2 && !(canWear(state, best) && isUpgrade(state, best)))) return null;
    return { ...best, upgrade: canWear(state, best) && isUpgrade(state, best) };
}

function diff(before, state) {
    const resources = {};
    for (const id of Object.keys(state.resources)) {
        const delta = state.resources[id] - before.resources[id];
        if (delta !== 0) resources[id] = delta;
    }
    const skills = {};
    for (const [id, xp] of Object.entries(before.skills)) {
        const delta = state.skills[id].xp - xp;
        const level = id === 'combat' ? combatLevelForXp : levelForXp;   // (Combat past 99 too: the War Tree's levels)
        if (delta > 0) skills[id] = { xp: Math.round(delta), from: level(xp), to: level(state.skills[id].xp) };
    }
    return {
        resources, skills,
        gold: state.gold - before.gold,
        stages: climbStage(state) - before.stage,
        kills: state.stats.kills - before.kills,
        items: state.inventory.length - before.items,
        best: bestFind(state, before.itemIds),
        salvaged: (state.stats.itemsSalvaged || 0) - before.salvaged, // auto-salvages count here too
        died: state.stats.deaths > before.deaths,
        deaths: state.stats.deaths - before.deaths,
        dungeonClears: DUNGEONS.map(d => ({ id: d.id, name: dungeonAt(d, state.dungeonTier).name, clears: state.dungeons[d.id].clears - before.dungeons[d.id].clears, fragments: state.dungeons[d.id].fragments - before.dungeons[d.id].fragments }))
            .filter(d => d.clears > 0),
        pets: petsHeld(state).filter(p => !before.pets[p.id]).map(p => `${p.icon ? `${p.icon} ` : ''}${p.name}`),
        petIds: petsHeld(state).filter(p => !before.pets[p.id]).map(p => p.id),
        uniques: (state.stats.uniquesFound || 0) - before.uniques,
        prestiges: state.prestige.count - before.prestiges,   // by the auto-prestige
        tokens: state.prestige.tokens - before.tokens,
        gilded: (state.stats.gildedKills || 0) - before.gilded,        // gilded monsters defeated
        stars: (state.stats.bestiaryStars || 0) - before.stars,        // bestiary stars earned
        festival: (state.events?.tokens || 0) - before.festival,       // Festival Tokens won (the re-entry strip's event line)
        startedInDungeon: before.combatMode === 'dungeon'
    };
}

/**
 * Replay the work under way for `duration` ms from the moment `from`. Each action happens when it would
 * have, so the bonfire burns out, Focus starts and a weekend event begins or ends at the right moment
 * (and tokens land on the right day). Returns why the work stopped early (or null), and its mastery.
 * A generator, as offlineReplay: every `slice` ms of game time it yields `where` (its clock in `at`).
 */
function* replayWork(game, from, duration, where, slice) {
    const state = game.state;
    let def = resolveAction(state);
    const mastery = def.mastery ? { name: def.label, from: def.mastery.level } : null;
    let stalledReason = null;
    const savedNow = game.now;
    game.now = from;
    game.recompute();
    let interval = intervalFor(def, game.derived);
    let remaining = duration + (state.action?.progress || 0);   // the action under way when the game left off goes on
    let guard = 0;
    let next = from + slice;
    while (remaining >= interval && guard++ < 200000) {
        if (!canComplete(state, def).ok) { stalledReason = `ran out of materials for ${def.label}`; break; }
        game.now += interval;
        if (!completeAction(game, def, { offline: true })) break;
        spendWorkPotion(game, interval);   // the work potion's dose runs with the work, as online
        remaining -= interval;
        if (!state.action) { stalledReason = 'the tool was finished'; break; } // one-off actions (tools)
        expireMinigames(game);    // a mini-game boost lasts its own time, not the whole absence
        checkAchievements(game);  // and a medal earned on the way counts from then on, as it would online
        // A mastery level, Focus, the bonfire or an event changing makes the next action different;
        // so does anything that marked the game dirty (a level-up, say 99 with its cape, or a pet).
        const stale = game.dirty || (def.mastery && masteryLevel(state, def.skill, def.mastery.key) !== def.mastery.level)
            || isFocused(state, game.now) !== game.derived.focused || bonfireLit(state, game.now) !== game.derived.bonfire
            || game.eventId(game.now) !== game.derived.event;
        if (stale) { game.recompute(); def = resolveAction(state); interval = intervalFor(def, game.derived); }
        if (game.now >= next) { next = game.now + slice; where.at = game.now; yield where; }
    }
    game.now = savedNow;
    game.recompute();
    // What was left over is progress toward the next action, as it would be online.
    if (state.action) state.action.progress = !stalledReason && remaining < interval ? Math.max(0, remaining) : 0;
    if (mastery) mastery.to = masteryLevel(state, def.skill, def.mastery.key);
    return { stalledReason, mastery };
}

/**
 * Apply progress for the time between the last save and now.
 * Returns a summary for the "welcome back" modal, or null if under a minute passed.
 */
export function applyOffline(game, now, options) {
    const replay = offlineReplay(game, now, options);
    for (;;) {
        const step = replay.next();
        if (step.done) return step.value;
    }
}

/**
 * applyOffline a slice at a time, for a page that draws between slices (main.js catchUp): a generator that
 * yields every `slice` ms of game time where the replay stands ({ from, to, at, mode }: its clock in `at`) and
 * returns the summary. Between slices the game is mid-replay (its clock in the past, silent), so nothing else
 * may touch it (Game.beginResume and beginGap see to that): the slices end exactly as the replay in one go.
 */
export function* offlineReplay(game, now, { minMs = OFFLINE_MIN_MS, slice = REPLAY_SLICE_MS } = {}) {
    const state = game.state;
    const elapsed = now - (state.meta.savedAt || now);
    if (elapsed < minMs) return null;
    const cap = game.derived.offlineMs;
    const simulated = Math.min(elapsed, cap);
    const before = snapshot(state);
    let mode = 'rest';
    let stalledReason = null;
    // Replay silently: hours of per-hit events would only be thrown away; the summary reports instead.
    const wasSilent = game.silent;
    game.silent = true;
    const medalsBefore = new Set(Object.keys(state.achievements || {}).filter(id => state.achievements[id]));
    const storyBefore = { lords: state.combat.lordsBeaten || 0, best: state.combat.bestStage || 0 };   // (the story met while away: its cards below)
    const unsungBefore = { falls: unsungFalls(state), best: state.combat.bestStage || 0 };
    const looksBefore = { gilded: { ...state.gildedPets }, lands: new Set(landsKnown(state.stats.killsByMonster).map(g => g.id)), trims: new Set(CAPES.filter(c => capeTrimmed(state, c.skill)).map(c => c.skill)) };
    const where = { from: now - simulated, to: now, at: now - simulated, mode };

    let mastery = null;
    if (resolveAction(state)) {
        mode = where.mode = 'skill';
        ({ stalledReason, mastery } = yield* replayWork(game, now - simulated, simulated, where, slice));
    } else if (state.combat.active || state.combat.recovering) {
        mode = where.mode = 'combat';
        // Replay in 1 s steps: tickCombat resolves every attack inside a step in time order, so bigger
        // steps give the same fight with a tenth of the work. A fall is not the end: the hero rests to
        // full health and fights on (combat stops only if something else ends it).
        const step = 1000;
        let remaining = simulated;
        const savedNow = game.now;
        game.now = now - simulated;
        let next = game.now + slice;
        while (remaining > 0 && (state.combat.active || state.combat.recovering)) {
            const dt = Math.min(step, remaining);
            tickCombat(game, dt);
            remaining -= dt;
            game.now += dt;
            tickAutoPrestige(game);   // a stalled run is prestiged while away too, if the switch is on
            checkAchievements(game);  // a medal earned on the way counts from then on
            if (game.dirty) game.recompute(); // level-ups, medals and potion charges take effect mid-replay
            if (game.now >= next) { next += slice; where.at = game.now; yield where; }
        }
        game.now = savedNow;
        if (remaining > 0 && resolveAction(state)) {
            // a Titan fight ended on the way, and the hero went back to his work: it fills the rest of the time
            mode = where.mode = 'skill';
            ({ stalledReason, mastery } = yield* replayWork(game, now - remaining, remaining, where, slice));
        } else if (!state.combat.active && !state.combat.recovering) stalledReason = 'combat stopped';
    }
    game.silent = wasSilent;
    // Medals earned while away took effect as they came; their cards show now.
    for (const ach of ACHIEVEMENTS) {
        if (state.achievements?.[ach.id] && !medalsBefore.has(ach.id)) game.emit({ type: 'achievement', id: ach.id, name: ach.name, reward: ach.reward, secret: !!ach.secret, replayed: true });
    }
    // The story met on the way (data/story.js): each act passed and each Lord's words, its card now (noted when it happened).
    for (const act of ACTS) if (storyBefore.best <= act.after && (state.combat.bestStage || 0) > act.after) game.emit({ type: 'act', id: act.id, stage: act.after + 1, replayed: true });
    for (const w of SPEAKING_LORDS) if (w.stage > storyBefore.lords && w.stage <= (state.combat.lordsBeaten || 0)) game.emit({ type: 'lordFell', ...w, replayed: true });

    // The Unsung (systems/endboss.js): a fight under way when the machine slept, won on the way, and the doors he came to.
    for (let n = unsungBefore.falls; n < unsungFalls(state); n++) game.emit({ type: 'unsung', won: true, reason: 'won', n, name: doorName(n), tries: 0, next: doorAfter(n + 1, MAX_STAGE)?.stage || null, replayed: true });
    const door = unsungDoor(state);
    if (door && door.stage > unsungBefore.best && door.stage <= (state.combat.bestStage || 0)) game.emit({ type: 'doorOpens', n: door.n, stage: door.stage, replayed: true });
    // And the looks won on the way: a gilded pet, a land known, a cape trimmed in gold.
    for (const pet of PETS) if (state.gildedPets?.[pet.id] && !looksBefore.gilded[pet.id]) game.emit({ type: 'petGilded', pet, replayed: true });
    for (const g of landsKnown(state.stats.killsByMonster)) if (!looksBefore.lands.has(g.id)) game.emit({ type: 'landKnown', id: g.id, replayed: true });
    for (const c of CAPES) if (capeTrimmed(state, c.skill) && !looksBefore.trims.has(c.skill)) game.emit({ type: 'capeTrimmed', skill: c.skill, replayed: true });

    const summary = { elapsed, simulated, capped: elapsed > cap, mode, stalledReason, ...diff(before, state) };
    // Where the run stands: the stage it reached and how long it has climbed without a new best since
    // (combat.stallMs), for the welcome-back's "climbed to X, then held there for Y".
    if (mode === 'combat') summary.run = { stage: state.combat.maxStage, best: state.combat.bestStage, stallMs: state.combat.stallMs || 0 };
    if (mastery && mastery.to > mastery.from) summary.mastery = mastery;
    summary.plotsReady = (state.farming?.plots || []).filter(p => p.crop && now >= p.readyAt).length;
    game.emit({ type: 'offline', summary });
    return summary;
}

/** Human-readable lines for the offline summary. */
export function describeOffline(summary) {
    const lines = [];
    const mins = Math.floor(summary.simulated / 60000);
    const hours = Math.floor(mins / 60);
    lines.push(`You were away for ${hours ? `${hours}h ${mins % 60}m` : `${mins}m`}${summary.capped ? ' (offline progress is capped — Endurance perks extend it)' : ''}.`);
    if (summary.mode === 'rest') lines.push('Your hero rested at camp the whole time: nothing was under way when you left.');
    if (summary.mode === 'skill') lines.push(summary.stalledReason ? `Work stopped early: ${summary.stalledReason}.` : 'Your hero kept working the whole time.');
    if (summary.mode === 'combat') {
        const fell = summary.deaths ? ` — ${summary.startedInDungeon ? 'a dungeon run failed, ' : ''}you fell ${summary.deaths === 1 ? 'once' : `${summary.deaths} times`} and got up again` : '';
        lines.push(`${summary.kills.toLocaleString()} monsters defeated${summary.stages > 0 && !summary.prestiges ? `, ${summary.stages} stage${summary.stages === 1 ? '' : 's'} gained` : ''}${fell}.`);
        if (summary.prestiges > 0) lines.push(`✨ Your hero prestiged ${summary.prestiges === 1 ? 'once' : `${summary.prestiges} times`} on his own: +${summary.tokens.toLocaleString()} tokens.`);
        for (const d of summary.dungeonClears || []) lines.push(`${d.clears.toLocaleString()} ${d.name} clear${d.clears > 1 ? 's' : ''} (+${d.fragments} fragment${d.fragments === 1 ? '' : 's'})`);
    }
    if (summary.plotsReady) lines.push(`🌾 ${summary.plotsReady} farming plot${summary.plotsReady > 1 ? 's are' : ' is'} ready to harvest.`);
    for (const pet of summary.pets || []) lines.push(`🐾 A pet found you: ${pet}!`);
    if (summary.uniques > 0) lines.push(`🌟 ${summary.uniques} unique item${summary.uniques > 1 ? 's' : ''} found!`);
    for (const [id, delta] of Object.entries(summary.resources)) {
        if (delta > 0) lines.push(`+${delta.toLocaleString()} ${RESOURCES[id]?.name || id}`);
    }
    for (const [id, delta] of Object.entries(summary.resources)) {
        if (delta < 0) lines.push(`−${(-delta).toLocaleString()} ${RESOURCES[id]?.name || id} used`);
    }
    if (summary.gold > 0) lines.push(`+${summary.gold.toLocaleString()} gold`);
    if (summary.items > 0) lines.push(`+${summary.items} ${summary.items === 1 ? 'item' : 'items'} ${summary.mode === 'combat' ? 'found' : 'made'}${summary.salvaged > 0 ? ` (${summary.salvaged} more salvaged)` : ''}`);
    else if (summary.salvaged > 0) lines.push(`${summary.salvaged} item${summary.salvaged === 1 ? '' : 's'} salvaged for essence and bars`);
    for (const [id, s] of Object.entries(summary.skills)) {
        lines.push(`+${s.xp.toLocaleString()} ${SKILLS[id]?.name || id} XP${s.to > s.from ? ` (level ${s.from} → ${s.to})` : ''}`);
    }
    if (summary.mastery) lines.push(`${summary.mastery.name} mastery ${summary.mastery.from} → ${summary.mastery.to}`);
    return lines;
}
