// Pets: rare finds while training, kept forever (through prestige). Melvor's formula: the chance per
// action is (action seconds x skill level) / 25,000,000, so the expected wait is 25,000,000 / level
// seconds of training — about 70 hours at level 99 — whatever the action's speed.

export const PET_BASE = 25_000_000;
export const COMBAT_PET_SECONDS = 4; // combat rolls once per kill, as if each kill took 4 s
// Farming rolls once per harvest, as if the plot's growing time were the action.

export const PETS = [
    { id: 'pebble',  skill: 'mining',      name: 'Pebble',  icon: '🪨', desc: '+3% Mining speed',      mods: { skillSpeed: { mining: 0.03 } } },
    { id: 'twig',    skill: 'woodcutting', name: 'Twig',    icon: '🌱', desc: '+3% Woodcutting speed', mods: { skillSpeed: { woodcutting: 0.03 } } },
    { id: 'scout',   skill: 'hunting',     name: 'Scout',   icon: '🦊', desc: '+3% Hunting speed',     mods: { skillSpeed: { hunting: 0.03 } } },
    { id: 'crumb',   skill: 'cooking',     name: 'Crumb',   icon: '🐭', desc: '+3% Cooking speed',     mods: { skillSpeed: { cooking: 0.03 } } },
    { id: 'bubbles', skill: 'alchemy',     name: 'Bubbles', icon: '🐸', desc: '+3% Alchemy speed',     mods: { skillSpeed: { alchemy: 0.03 } } },
    { id: 'ember',   skill: 'smithing',    name: 'Ember',   icon: '🦎', desc: '+3% Smithing speed',    mods: { skillSpeed: { smithing: 0.03 } } },
    { id: 'glimmer', skill: 'crafting',    name: 'Glimmer', icon: '🦋', desc: '+3% Crafting speed',    mods: { skillSpeed: { crafting: 0.03 } } },
    { id: 'fang',    skill: 'combat',      name: 'Fang',    icon: '🐺', desc: '+3% ATK and DEF',       mods: { atkMult: 0.03, defMult: 0.03 } },
    { id: 'finn',    skill: 'hunting',     name: 'Finn',    icon: '🐟', desc: '+3% Hunting speed',     mods: { skillSpeed: { hunting: 0.03 } } },   // (Fishing's, before it joined Hunting: Hunting has two to find)
    { id: 'cinder',  skill: 'firemaking',  name: 'Cinder',  icon: '🦔', desc: '+3% Firemaking speed',  mods: { skillSpeed: { firemaking: 0.03 } } },
    { id: 'sprout',  skill: 'farming',     name: 'Sprout',  icon: '🐛', desc: '+3% crop growth speed', mods: { skillSpeed: { farming: 0.03 } } },
    { id: 'hopper',  skill: 'agility',     name: 'Hopper',  icon: '🐇', desc: '+3% Agility speed',     mods: { skillSpeed: { agility: 0.03 } } }
];

// The dungeons' companions (R34, the research loop's P-030; Landing 6, December 2026): a small one of each dungeon's boss, about
// BOSS_PET_HOURS of that dungeon away. For looks only (`state.bossPets`): they give nothing and no part of the completion figure
// counts them. 90-97% of heroes at 99 held their skill's pet, so nothing was left to hunt; OSRS's boss pets are hunted for years.
// The chance is a clear's own length over those hours (systems/progress.js rollBossPet), so a faster hero finds no more an hour.
export const BOSS_PET_HOURS = 100;
export const BOSS_PETS = [
    { id: 'kinglet',  dungeon: 'goblin_warren',     boss: 'Goblin King',        name: 'Kinglet' },
    { id: 'shard',    dungeon: 'crystal_depths',    boss: 'Crystal Wyrm',       name: 'Shard' },
    { id: 'overling', dungeon: 'orc_stronghold',    boss: 'Orc Overlord',       name: 'Overling' },
    { id: 'junior',   dungeon: 'dragons_lair',      boss: 'Elder Dragon',       name: 'Junior' },
    { id: 'nix',      dungeon: 'void_citadel',      boss: 'Void King',          name: 'Nix' },
    { id: 'nibbles',  dungeon: 'abyssal_maw',       boss: 'Devourer',           name: 'Nibbles' },
    { id: 'puddle',   dungeon: 'sunken_necropolis', boss: 'Sunken King',        name: 'Puddle' },
    { id: 'doorstop', dungeon: 'hellforge',         boss: 'Obsidian Colossus',  name: 'Doorstop' }
];
export const bossPetOf = dungeon => BOSS_PETS.find(p => p.dungeon === dungeon) || null;

// Gilded pets (R34, P-040): once every pet of a skill has been found, its work can turn up each one's gilded form, at a
// GILDED_PET_ODDS-th of the chance (about 700 hours at 99). It is worn at once and is a look only (`state.gildedPets`).
export const GILDED_PET_ODDS = 10;

/** Any pet by its id, a skill's or a dungeon's, or null. */
export const petById = id => PETS.find(p => p.id === id) || BOSS_PETS.find(p => p.id === id) || null;
/** Is this pet the hero's, a skill's or a dungeon's? */
export const petHeld = (state, id) => !!state?.pets?.[id] || !!state?.bossPets?.[id];
/**
 * Is this pet in his gilded coat? Once found, the gilded form is worn at once; the player can put him back in his plain coat
 * (`state.plainPets`, the Collection's card) and gild him again. A look only, as the find is (DESIGN §3.41).
 */
export const petGilt = (state, id) => !!state?.gildedPets?.[id] && !state?.plainPets?.[id];
/** A pet's sprite: its own, or its boss's, small. */
export const petSprite = id => { const boss = BOSS_PETS.find(p => p.id === id); return boss ? `mon/${boss.boss}` : `pet/${id}`; };
/** Every pet of the hero's, in the order of the lists. */
export const petsHeld = state => [...PETS, ...BOSS_PETS].filter(p => petHeld(state, p.id));

/** The pet at the hero's side in the fight: the one picked in the Collection, else Fang, else the first found. */
export function companionPet(state) {
    const picked = state.hero?.pet;
    if (picked && petHeld(state, picked)) return picked;
    return state.pets?.fang ? 'fang' : petsHeld(state)[0]?.id || '';
}

/** The pet whose gilded form a skill's work can turn up, once every pet of the skill is found, or null. */
export const petToGild = (state, skill) => (petToFind(state, skill) ? null : PETS.find(p => p.skill === skill && !state.gildedPets?.[p.id]) || null);

export function petForSkill(skill) {
    return PETS.find(p => p.skill === skill) || null;
}

/** The pet a skill's work can still turn up: its first not yet found (Hunting has two: Scout, then Finn). */
export function petToFind(state, skill) {
    return PETS.find(p => p.skill === skill && !state.pets?.[p.id]) || null;
}

export function petChance(actionMs, level) {
    return (actionMs / 1000) * level / PET_BASE;
}
