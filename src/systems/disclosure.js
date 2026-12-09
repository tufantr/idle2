// Progressive disclosure inside the screens. Unlocks (data/unlocks.js) open whole tabs; the rules
// here open the pieces within them: a currency in the purse, the camp, the world map, the mastery
// bars. Each piece opens the first time it means something to the player and then stays open
// (state.seen), so a new player's screen holds only what they have met so far, and nothing they have
// met ever disappears again. Pure: the UI only asks `seen(state, id)`.

import { CAMP_UPGRADES } from '../data/camp.js';
import { RESOURCES } from '../data/resources.js';
import { NON_COMBAT_SKILLS, SKILLS } from '../data/skills.js';
import { STAGES_PER_ZONE, AUTHORED_STAGES, LORDS } from '../data/zones.js';
import { ANVIL_LEVEL_PER_UPGRADE, BENCH_LEVEL_PER_UPGRADE, BENCH_SLOTS } from '../data/workshop.js';
import { SMITHING_TYPES, BAG_SIZE, BAG_UPGRADE } from '../data/items.js';
import { levelForXp, combatLevelForXp, MAX_LEVEL } from '../core/xp.js';
import { BALANCE } from '../core/formulas.js';
import { TRIALS_FROM, trialById } from '../data/trials.js';
import { ASCEND_FROM, BUILDS_FROM, startsDeeper } from '../data/ascension.js';
import { potionsFor } from '../data/potions.js';
import { DUNGEON_TIER_CLEARS } from '../data/dungeons.js';
import { CHARMS } from '../data/charms.js';
import { UNSUNG } from '../data/endboss.js';

const SKILL_POTIONS = potionsFor('skill');
const RIVER_CATCH = SKILLS.hunting.nodes.filter(n => n.fish).map(n => n.produces);

// The Auto switch, earned (systems/prestige.js autoPrestigeEarned, which this mirrors to stay free of it).
const autoEarned = s => s.prestige.count >= BALANCE.prestige.autoAfter
    || (s.prestige.count >= 1 && s.prestige.firstAt > 0 && (s.meta?.lastActiveAt || 0) - s.prestige.firstAt >= BALANCE.prestige.autoAfterMs);

const CHEAPEST_CAMP = Math.min(...CAMP_UPGRADES.map(u => u.baseCost));
const JEWELLERY = new Set(['Ring', 'Neck', 'Ear']);
const owns = (state, category) => Object.keys(RESOURCES).some(id => RESOURCES[id].category === category && state.resources[id] > 0);
const gear = state => [...state.inventory, ...Object.values(state.equipped)].filter(Boolean);

// id -> when it opens. Ids are plain words (a-z, 0-9, _): they are saved.
export const DISCLOSURES = [
    // the purse: a currency shows once you hold some
    { id: 'essence',      when: s => s.resources.essence > 0 },
    { id: 'tokens',       when: s => s.prestige.tokens > 0 || s.prestige.count > 0 },
    { id: 'auto_prestige', when: autoEarned },   // the dock's Auto switch, earned
    { id: 'small_window', when: s => s.prestige.count >= 1 },   // the fight in a small window of its own (ui/smallwindow.js): a run in, it can be left to go on
    { id: 'ascension',    when: s => s.combat.bestStage >= ASCEND_FROM || (s.ascension?.count || 0) > 0 },   // the prestige dialog's Ascend
    { id: 'stars',        when: s => (s.ascension?.stars || 0) > 0 },   // the purse's Stars
    { id: 'ascended',     when: s => (s.ascension?.count || 0) >= 1 },   // the first Ascension made: Hold the Line (data/trials.js), and What's new of it
    { id: 'shield_arm',   when: s => (s.ascension?.count || 0) >= trialById('shield_arm').ascensions },   // the third: Shield Arm, and What's new of it
    { id: 'deeper',       when: s => startsDeeper(s.ascension?.count) },   // the fourth: runs that start deeper (core/formulas.js prestigeStartStage), and What's new of it
    { id: 'trials',       when: s => s.combat.bestStage >= TRIALS_FROM || !!s.trials?.active || Object.keys(s.trials?.cleared || {}).length > 0 },   // the prestige dialog's Trials
    { id: 'legacy',       when: s => s.prestige.count >= 1 },   // Legacy (core/modifiers.js legacyMult): from the second prestige, in its dialog
    { id: 'power_sources', when: s => s.prestige.count >= 1 },  // the hero's panel's Sources of power (systems/powerledger.js): a prestige in, there is more than gear to tell apart
    { id: 'skill_points', when: s => s.prestige.skillPoints > 0 || s.prestige.count > 0 || Object.values(s.perks).some(level => level > 0) },
    { id: 'talents',      when: s => combatLevelForXp(s.skills.combat.xp) > MAX_LEVEL },   // the War Tree (data/talents.js): Combat past 99
    { id: 'builds',       when: s => (s.ascension?.count || 0) >= BUILDS_FROM && combatLevelForXp(s.skills.combat.xp) > MAX_LEVEL },   // its second build (systems/talents.js)
    { id: 'charms',       when: s => CHARMS.some(c => c.opens(s, id => levelForXp(s.skills[id]?.xp || 0)) || (s.charms?.[c.id] || 0) > 0) },   // the Shop's Charms (data/charms.js)
    // the combat tab
    { id: 'camp',         when: s => s.gold >= CHEAPEST_CAMP || Object.values(s.camp).some(level => level > 0) || s.prestige.count > 0 },
    { id: 'stage_nav',    when: s => s.stats.deaths > 0 || s.stats.bossEscapes > 0 || s.combat.bestStage > STAGES_PER_ZONE },  // "Stay on this stage": staying means something after a setback
    { id: 'world_map',    when: s => s.combat.bestStage > STAGES_PER_ZONE },                                                     // a second zone to travel to
    { id: 'food',         when: s => !!s.unlocks.cooking || owns(s, 'food') },
    { id: 'potions',      when: s => !!s.unlocks.alchemy || owns(s, 'potion') },
    // the skill potion's row on the skill tabs, once Alchemy is open or there is one to pick (data/potions.js)
    { id: 'work_potions', when: s => !!s.unlocks.alchemy || SKILL_POTIONS.some(id => s.resources[id] > 0) || (s.workPotion?.id || 'none') !== 'none' },
    { id: 'gear',         when: s => s.stats.itemsDropped > 0 || s.stats.itemsCrafted > 0 || gear(s).length > 0 },
    { id: 'pity',         when: s => (s.combat.pity || 0) >= 2 || (s.stats.pityDrops || 0) > 0 },   // the bosses' due: a ring round the boss's node, once it has marks worth seeing
    // the armory
    { id: 'jewellery',    when: s => !!s.unlocks.crafting || gear(s).some(item => JEWELLERY.has(item.type)) },
    { id: 'bag_tools',    when: s => s.stats.itemsDropped + s.stats.itemsCrafted >= 5 },
    { id: 'auto_salvage', when: s => s.stats.itemsDropped >= 10 },
    // the bag full for the first time: its Weaker pill glows (render.js) until Weaker is picked once (the research loop's P-077)
    { id: 'bag_full',     when: s => s.inventory.length >= BAG_SIZE + BAG_UPGRADE.slots * Math.max(0, Math.min(BAG_UPGRADE.max, s.bagUpgrades || 0)) },
    { id: 'weaker_tried', when: s => s.settings.autoSalvage === 'weaker' },
    // the skill tabs
    { id: 'anvil',        when: s => levelForXp(s.skills.smithing.xp) >= ANVIL_LEVEL_PER_UPGRADE || SMITHING_TYPES.some(t => (s.forge?.[t]?.level || 0) > 0) },   // Smithing's anvil: the first reinforcing a smith can do
    // Crafting's bench (systems/bench.js): the first upgrade a jeweller can do, or a jewellery slot with levels already
    // (pieces upgraded before the bench gave theirs to the slots, core/state.js sanitizeBench)
    { id: 'bench',        when: s => levelForXp(s.skills.crafting.xp) >= BENCH_LEVEL_PER_UPGRADE || BENCH_SLOTS.some(slot => (s.bench?.[slot]?.level || 0) > 0) },
    // the dungeons' Seal (systems/dungeon.js sealProgress): once a dungeon has its tier's clears, or a tier is sealed
    { id: 'dungeon_seal', when: s => (s.dungeonTier || 1) > 1 || Object.values(s.dungeons || {}).some(d => (d?.clears || 0) >= DUNGEON_TIER_CLEARS) },
    // Hunting's river spots: once the kitchen has been used (as Fishing opened, before it joined Hunting)
    { id: 'river',        when: s => (s.stats.actionsBySkill.cooking || 0) >= 5 || (s.stats.fishCaught || 0) > 0 || RIVER_CATCH.some(id => s.resources[id] > 0) },
    { id: 'mastery',      when: s => s.stats.masteryLevels >= 20 },
    { id: 'minigames',    when: s => s.stats.minigameWins > 0 || NON_COMBAT_SKILLS.some(id => s.minigame[id]?.opportunityUntil > 0 || !!s.minigame[id]?.challenge) },
    // Settings' switch for each effect (data/settings.js EFFECTS), once it has been seen: numbers from the first blow or finished
    // work, coins from the first kill, confetti with the first place opened, the shake with the first boss
    { id: 'fx_numbers',   when: s => s.stats.kills > 0 || Object.values(s.stats.actionsBySkill).some(n => n > 0) },
    { id: 'fx_coins',     when: s => s.stats.kills > 0 },
    { id: 'fx_confetti',  when: s => Object.values(s.unlocks).some(Boolean) },
    { id: 'fx_shake',     when: s => s.combat.bestStage >= STAGES_PER_ZONE || s.stats.bossKills > 0 },
    { id: 'big_numbers',  when: s => s.gold >= 1e6 || s.stats.goldEarned >= 1e6 },   // Settings' choice of how they are written, once there are any
    // the welcome-back report's strip of what the world did meanwhile (systems/reentry.js): once a part of it that moves
    // while the player is away has opened (the clan, the weekend events, the Trials' weeks)
    { id: 'reentry',      when: s => !!(s.unlocks.clan || s.unlocks.events || s.seen.trials) },
    { id: 'cradle',       when: s => s.combat.bestStage >= UNSUNG.sight || (s.unsung?.falls || 0) > 0 },   // the Unsung's door, on the Dungeons tab and the map, shut at first (data/endboss.js)
    { id: 'hunts',        when: s => s.combat.bestStage > AUTHORED_STAGES },   // the bestiary's Hunt (systems/hunt.js), once the ten lands are behind him
    // a Lord felled (data/story.js): the Lords' words have begun, and the Chronicle keeps them (What's new speaks of them from here)
    { id: 'lords',        when: s => (s.combat.lordsBeaten || 0) >= LORDS.from },
    { id: 'gilded_pet',   when: s => Object.keys(s.gildedPets || {}).length > 0 }   // a pet's gilded form found (data/pets.js): his coat to choose, and What's new of it
];

/** Has this piece of the interface opened for the player? (Developer mode opens everything.) */
export function seen(state, id) {
    return !!state.seen?.[id] || !!state.settings?.devUnlockAll;
}

/** Open whatever the state has earned; returns the ids opened by this call. */
export function evaluateDisclosures(state) {
    const newly = [];
    for (const rule of DISCLOSURES) {
        if (state.seen[rule.id]) continue;
        if (rule.when(state)) {
            state.seen[rule.id] = true;
            newly.push(rule.id);
        }
    }
    return newly;
}
