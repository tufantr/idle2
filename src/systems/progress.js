// XP, level-ups, achievements, unlocks, stats and the event log.

import { SKILLS } from '../data/skills.js';
import { ACHIEVEMENTS } from '../data/achievements.js';
import { evaluateUnlocks, openWaitingPlace } from '../data/unlocks.js';
import { evaluateDisclosures } from './disclosure.js';
import { levelForXp, combatLevelForXp, MAX_LEVEL, XP_FOR_MAX_LEVEL, COMBAT_XP_CAP } from '../core/xp.js';
import { petToFind, petChance, petToGild, bossPetOf, BOSS_PET_HOURS, GILDED_PET_ODDS } from '../data/pets.js';
import { capeFor, capeTrimmed } from '../data/capes.js';
import { trialBite } from '../data/trials.js';
import { WAR_XP_SHARE } from '../data/talents.js';
import { rng } from '../core/rng.js';
import { BASE, skillLevelsTotal } from '../core/modifiers.js';

const LOG_LIMIT = 60;

export function log(game, text, type = 'info') {
    const entry = { t: game.now, type, text };
    game.state.log.push(entry);
    if (game.state.log.length > LOG_LIMIT) game.state.log.splice(0, game.state.log.length - LOG_LIMIT);
    return entry;
}

/** Add raw XP to a skill (the caller applies multipliers). Emits level-up events. */
export function grantXp(game, skillId, amount) {
    const skill = game.state.skills[skillId];
    if (!skill || !(amount > 0)) return 0;
    const before = levelForXp(skill.xp);
    const trimmed = capeTrimmed(game.state, skillId);
    // Combat's XP goes on past 99 for the War Tree (data/talents.js); every other skill's stops at twice level 99's
    const combat = skillId === 'combat';
    const warBefore = combat ? combatLevelForXp(skill.xp) : 0;
    // (past level 99 a share of it counts: data/talents.js WAR_XP_SHARE)
    const below = combat ? Math.max(0, Math.min(amount, XP_FOR_MAX_LEVEL - skill.xp)) : amount;
    const end = combat ? COMBAT_XP_CAP : XP_FOR_MAX_LEVEL * 2;
    const to = skill.xp + below + (amount - below) * (combat ? WAR_XP_SHARE : 1);
    // (work in a finished skill adds to no level, but a clan's Work quest counts it: data/clanquests.js; in `meta` too, which a page running an older game leaves alone)
    if (!combat && to > end) game.state.meta.xpPast = game.state.stats.xpPast = (game.state.stats.xpPast || 0) + to - end;
    skill.xp = Math.min(end, to);
    const after = levelForXp(skill.xp);
    if (!trimmed && capeTrimmed(game.state, skillId)) {   // the end of the skill's XP: its cape is edged in gold (data/capes.js)
        log(game, `${SKILLS[skillId].icon} ${SKILLS[skillId].name}, trained to the very end: its cape is trimmed in gold.`, 'achievement');
        game.emit({ type: 'capeTrimmed', skill: skillId });
        game.markDirty();
    }
    if (combat) {
        const warAfter = combatLevelForXp(skill.xp);
        if (warAfter > warBefore && warAfter > MAX_LEVEL) {   // a level past 99: a talent point (systems/talents.js)
            log(game, `${SKILLS.combat.icon} Combat level ${warAfter}: a talent point.`, 'level');
            game.emit({ type: 'talentPoint', level: warAfter, points: warAfter - Math.max(MAX_LEVEL, warBefore) });
            game.markDirty();
        }
    }
    if (after > before) {
        game.emit({ type: 'levelUp', skill: skillId, level: after, from: before });
        // A combat level-up restores the hero's health (each level adds to it): the first levels, which
        // come every few kills, carry a new hero through his first fights. Not in the Fasting Trial's
        // fights, where no health comes back.
        const fasting = trialBite(game.state).noRegen && game.state.combat.active;
        if (skillId === 'combat' && game.state.combat.hp > 0 && game.recompute && !fasting) { game.recompute(); game.state.combat.hp = game.derived.maxHp; }
        log(game, `${SKILLS[skillId].icon} ${SKILLS[skillId].name} level ${after}!`, 'level');
        // every BASE.recordSkillLevels levels of the skills together is a record (core/modifiers.js recordsOf)
        if (skillId !== 'combat') {
            const total = skillLevelsTotal(game.state);
            const step = BASE.recordSkillLevels;
            if (Math.floor(total / step) > Math.floor((total - (after - before)) / step) && game.recompute) {
                game.recompute();
                game.emit({ type: 'skillRecord', levels: Math.floor(total / step) * step, records: game.derived.records });
            }
        }
        if (after >= MAX_LEVEL) {
            game.state.stats.skills99 = Object.values(game.state.skills).filter(s => levelForXp(s.xp) >= MAX_LEVEL).length;
            if (before < MAX_LEVEL && capeFor(skillId) && game.state.hero) game.state.hero.cape = skillId;   // the hero puts on the new cape
        }
        game.markDirty();
    }
    return after - before;
}

/** How far along an achievement's requirement is: { have, need }. */
export function achievementProgress(state, req) {
    if (req.type === 'stat') return { have: state.stats[req.key] || 0, need: req.value };
    if (req.type === 'skillLevel') return { have: levelForXp(state.skills[req.skill]?.xp || 0), need: req.level };
    return { have: 0, need: 1 };
}

function meetsRequirement(state, req) {
    if (req.type === 'stat') return (state.stats[req.key] || 0) >= req.value;
    if (req.type === 'skillLevel') return levelForXp(state.skills[req.skill]?.xp || 0) >= req.level;
    return false;
}

export function checkAchievements(game) {
    const state = game.state;
    let unlocked = 0;
    for (const ach of ACHIEVEMENTS) {
        if (state.achievements[ach.id]) continue;
        if (meetsRequirement(state, ach.req)) {
            state.achievements[ach.id] = true;
            unlocked++;
            game.emit({ type: 'achievement', id: ach.id, name: ach.name, reward: ach.reward, secret: !!ach.secret });
            log(game, `🏆 Achievement: ${ach.name} — ${ach.reward}`, 'achievement');
        }
    }
    if (unlocked) game.markDirty();
    return unlocked;
}

export function checkUnlocks(game) {
    const newly = evaluateUnlocks(game.state);
    for (const id of newly) {
        game.emit({ type: 'unlock', id });
        log(game, `🔓 Unlocked: ${id.charAt(0).toUpperCase() + id.slice(1)}`, 'unlock');
    }
    return newly;
}

/** Back from time away: the place that was waiting opens now, one per return (data/unlocks.js). Its id, or null. */
export function openPlaceOnReturn(game) {
    const id = openWaitingPlace(game.state);
    if (id) {
        game.emit({ type: 'unlock', id, onReturn: true });
        log(game, `🔓 Unlocked: ${id.charAt(0).toUpperCase() + id.slice(1)}`, 'unlock');
    }
    return id;
}

/** Open the pieces of the interface the player has now met (systems/disclosure.js). */
export function checkDisclosures(game) {
    const newly = evaluateDisclosures(game.state);
    for (const id of newly) game.emit({ type: 'reveal', id });
    return newly;
}

export function bumpStat(game, key, amount = 1) {
    game.state.stats[key] = (game.state.stats[key] || 0) + amount;
}

/** Roll for the skill's pet after an action (Melvor's formula; see data/pets.js). */
export function rollPet(game, skill, actionMs) {
    const pet = petToFind(game.state, skill);
    const level = levelForXp(game.state.skills[skill]?.xp || 0);
    if (!pet) return rollGilded(game, skill, petChance(actionMs, level));
    if (!rng.chance(petChance(actionMs, level) * (game.derived?.petMult || 1))) return null;
    game.state.pets[pet.id] = true;
    bumpStat(game, 'petsFound');
    log(game, `🐾 A pet found you: ${pet.icon} ${pet.name} (${pet.desc}).`, 'achievement');
    game.emit({ type: 'pet', pet });
    game.markDirty();
    return pet;
}

// (kept in `meta.finds` too, as the second War Tree build is: a page running the older game drops `bossPets` and `gildedPets`, a hundred hours' find)
const keepFinds = state => { state.meta.finds = { bossPets: { ...state.bossPets }, gildedPets: { ...state.gildedPets } }; };

/** Every pet of the skill is found: the same work can turn up their gilded forms, ten times as rare (data/pets.js), a look only. */
function rollGilded(game, skill, chance) {
    const pet = petToGild(game.state, skill);
    if (!pet || !rng.chance(chance * (game.derived?.petMult || 1) / GILDED_PET_ODDS)) return null;
    game.state.gildedPets[pet.id] = true;
    keepFinds(game.state);
    log(game, `🐾 ${pet.name} turned to gold: a gilded ${pet.name} (a look only).`, 'achievement');
    game.emit({ type: 'petGilded', pet });
    game.markDirty();
    return pet;
}

/**
 * A dungeon's clear may bring the small one of its boss (data/pets.js BOSS_PETS): the chance is the run's own length over
 * BOSS_PET_HOURS, so about a hundred hours of the dungeon whoever runs it. For looks only.
 */
export function rollBossPet(game, dungeonId, runMs) {
    const pet = bossPetOf(dungeonId);
    if (!pet || game.state.bossPets[pet.id] || !(runMs > 0)) return null;
    if (!rng.chance(Math.min(runMs, 1_800_000) / (BOSS_PET_HOURS * 3_600_000) * (game.derived?.petMult || 1))) return null;
    game.state.bossPets[pet.id] = true;
    keepFinds(game.state);
    log(game, `🐾 ${pet.name} followed you out: a small ${pet.boss} (a companion, for looks only).`, 'achievement');
    game.emit({ type: 'pet', pet: { ...pet, desc: `A small ${pet.boss}, for looks only` } });
    game.markDirty();
    return pet;
}
