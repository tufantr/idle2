// One measure for gear and the camp (the research loop's P-075, 12 November 2026; systems/worth.js): what a change is
// worth in stages at the wall that binds, counting defence only below the 90% cap and health only while a boss's blow
// still threatens. Deep heroes are built from the game's own drops (generateDrop) and checked against what research
// loop 047 measured a deep drop is worth: ln(damage a second with it ÷ without) over ln(the boss's health growth a stage).
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { Game } from '../src/game.js';
import { rng, seededRandom } from '../src/core/rng.js';
import { xpForLevel } from '../src/core/xp.js';
import { deriveStats, collectModifiers } from '../src/core/modifiers.js';
import { generateDrop, enemyForStage, enemyBaseStats, enemyDamage, goldPerKillAtStage, BALANCE } from '../src/core/formulas.js';
import { zoneForStage } from '../src/data/zones.js';
import { EQUIP_SLOTS, TYPE_SLOTS, SMITHING_TYPES } from '../src/data/items.js';
import { CAMP_GOLD } from '../src/data/camp.js';
import { expectedDps } from '../src/core/power.js';
import { migrateState } from '../src/core/state.js';
import { wallJudge, judgeOf, wallStage, wallCampLevels, THREAT_SHARE } from '../src/systems/worth.js';
import { equipGain, gainStages, findUpgrade, isUpgrade, weakerInBag, bagByWorth, addItem, itemScore } from '../src/systems/inventory.js';
import { spawnEnemy, onEnemyDeath } from '../src/systems/combat.js';
import { powerLedger } from '../src/systems/powerledger.js';

const T0 = 1_760_000_000_000;
const KINDS = Object.keys(TYPE_SLOTS);
const NO_ATTACK = ['Shield', 'Head', 'Body', 'Legs'];   // 40 of the drop table's 100 weights carry no attack
const typeOf = slot => KINDS.find(t => TYPE_SLOTS[t].includes(slot));

/**
 * A hero at his wall at `best`: legendary drops from 60 stages back in every slot, forge and bench levels, the camp a
 * run near its best buys (as tools/ledger.mjs sets it), Combat Potion III running, Knight, Warlord and Rogue, and the
 * tokens that make the wall's boss fall in about 28 of its 30 seconds: the clock is his wall.
 */
function deepHero(best, seed = 1) {
    rng.setSource(seededRandom(seed));
    const game = new Game(null, T0);
    const s = game.state;
    s.combat.bestStage = s.combat.maxStage = s.combat.stage = best;
    s.skills.combat.xp = xpForLevel(99);
    s.settings.autoSalvage = 'off';
    const z = zoneForStage(best - 60);
    for (const slot of EQUIP_SLOTS) s.equipped[slot] = generateDrop(z.gearTier, true, s.idCounter++, z.depth, [{ type: typeOf(slot), weight: 1 }], { rarity: 'legendary', tier: z.gearTier });
    const level = Math.round(best / 40);
    for (const t of SMITHING_TYPES) s.forge[t] = { level, tier: 7 };
    for (const slot of ['Neck', 'Ring1', 'Ring2', 'Ear1', 'Ear2']) s.bench[slot] = { level, tier: 7 };
    const past = Math.max(0, Math.floor(Math.log(Math.max(1, 100 * goldPerKillAtStage(best) / CAMP_GOLD.base)) / Math.log(CAMP_GOLD.growth)));
    s.camp = { whetstone: CAMP_GOLD.from + past, armory: CAMP_GOLD.from + past, hearth: CAMP_GOLD.from + past };
    s.resources.combat_potion_3 = 500;
    s.combat.potion = 'combat_potion_3';
    s.combat.potionMs = 60000;
    Object.assign(s.perks, { knight: 25, warlord: 25, rogue: 15 });
    s.prestige.count = 200;
    const boss = enemyForStage(wallStage(best));
    let lo = 1, hi = 1e15;
    for (let i = 0; i < 70; i++) {
        s.prestige.tokens = Math.sqrt(lo * hi);
        game.recompute();
        if (boss.hp / expectedDps(game.derived) > 28) lo = s.prestige.tokens; else hi = s.prestige.tokens;
    }
    game.recompute();
    return game;
}

/** 047's worth of a piece: ln(damage a second with it ÷ without), over ln(the boss's health growth a stage). */
function measuredWorth(game, item, slot) {
    const s = game.state;
    const judge = wallJudge(s, game);
    const before = expectedDps(deriveStats(s));
    const after = expectedDps(deriveStats({ ...s, equipped: { ...s.equipped, [slot]: item } }));
    return Math.log(after / before) / Math.log(judge.wall.gHp);
}

/** What the Equip card said before the measure (gainStages until 12 November 2026): no cap, no threat. */
function oldCard(state, gain) {
    const best = state.combat.bestStage;
    const here = enemyBaseStats(best);
    const next = enemyBaseStats(best + 1);
    const ln = v => Math.log(1 + Math.max(-0.99, v));
    const boss = ln(gain.atk) / Math.log(next.hp / here.hp);
    const blow = (ln(gain.def) + ln(gain.hp)) / (2 * Math.log(next.atk / here.atk));
    return Math.abs(boss) >= Math.abs(blow) ? boss : blow;
}

const frontier = (game, type, rarity, id) => {
    const z = zoneForStage(game.state.combat.bestStage);
    return generateDrop(z.gearTier, true, id, z.depth, [{ type, weight: 1 }], { rarity, tier: z.gearTier });
};

for (const best of [700, 1300, 2000]) {
    test(`at stage ${best} the Equip card says what a frontier piece is worth: armour without attack next to nothing, the weapon most`, () => {
        const game = deepHero(best);
        const s = game.state;
        const judge = judgeOf(game);
        assert.ok(judge.wall.threat < THREAT_SHARE, `a boss's blow is ${(100 * judge.wall.threat).toFixed(2)}% of his health: it doesn't threaten him`);
        assert.equal(judge.wall.survival, false);
        // (and he really stands at the clock: the boss falls in about its 30 s)
        const kill = enemyForStage(judge.wall.stage).hp / expectedDps(game.derived);
        assert.ok(kill > 25 && kill < 30, `${kill.toFixed(1)} s`);
        rng.setSource(seededRandom(best));
        for (const rarity of ['legendary', 'mythic']) {
            for (const type of KINDS) {
                const rolls = Array.from({ length: 8 }, (_, i) => frontier(game, type, rarity, 50000 + i));
                let card = 0, measured = 0, old = 0;
                for (const item of rolls) {
                    const { slot, stages } = judge.place(item);
                    const worth = measuredWorth(game, item, slot);
                    assert.ok(Math.abs(stages - worth) <= 2, `${rarity} ${type}: the card says ${stages.toFixed(1)}, it is worth ${worth.toFixed(1)}`);
                    card += stages / rolls.length;
                    measured += worth / rolls.length;
                    old += oldCard(s, equipGain(s, item, slot)) / rolls.length;
                }
                if (NO_ATTACK.includes(type)) {
                    assert.ok(Math.abs(card) <= 2, `${rarity} ${type}: ${card.toFixed(1)} stages, all of it from its bonuses`);
                    assert.ok(old >= 5, `${rarity} ${type}: the old card said ${old.toFixed(1)}`);
                }
                if (type === 'Weapon') assert.ok(card >= 15, `${rarity} weapon: ${card.toFixed(1)} stages`);
                if (['Gloves', 'Ring', 'Neck', 'Ear'].includes(type)) assert.ok(card >= 2, `${rarity} ${type}: ${card.toFixed(1)} stages`);
            }
        }
    });
}

test('deep, the dock offers the sword before the plate, the ▲ and Weaker take the plate for what it is, and the bag is in that order', () => {
    const game = deepHero(1300);
    const s = game.state;
    rng.setSource(seededRandom(5));
    const plate = frontier(game, 'Body', 'mythic', 60001);
    plate.affixes = plate.affixes.filter(a => !['critChance', 'critDmg', 'attackSpeed'].includes(a.stat));   // nothing for the clock
    const sword = frontier(game, 'Weapon', 'legendary', 60002);
    s.inventory.push(plate, sword);
    const judge = judgeOf(game);
    assert.ok(itemScore(plate) - itemScore(s.equipped.Body) > itemScore(sword) - itemScore(s.equipped.Weapon), 'by score the plate gains more');
    assert.equal(findUpgrade(s, judge).item, sword, 'the dock offers the sword');
    assert.ok(isUpgrade(s, sword, judge));
    assert.equal(isUpgrade(s, plate, judge), judge.worth(plate) > 0, 'the ▲ is the measure');
    assert.deepEqual(bagByWorth(s, judge).map(e => e.item.id), [60002, 60001], 'the sword first');
    // a plate whose bonuses give the clock less than the one worn: no ▲, and Weaker takes it as it lands
    const worn = s.equipped.Body;
    worn.affixes = [{ id: 'critDmg', name: 'Crit Damage', stat: 'critDmg', value: 0.2, format: 'pct' }];
    game.recompute();
    const now = judgeOf(game);
    assert.ok(now.worth(plate) < 0, `${now.worth(plate).toFixed(2)} stages`);
    assert.equal(isUpgrade(s, plate, now), false);
    assert.ok(weakerInBag(s, now).includes(plate), 'Salvage weaker takes it');
    s.inventory = [];
    s.settings.autoSalvage = 'weaker';
    assert.equal(addItem(game, plate).kept, false, 'the Weaker auto-salvage takes it as it lands');
    assert.equal(addItem(game, sword).kept, true, 'and keeps the sword');
});

test('where a boss\'s blow threatens, defence and health still count, and defence only below the 90% cap', () => {
    const game = deepHero(300);
    const s = game.state;
    const judge = judgeOf(game);
    assert.ok(judge.wall.threat >= THREAT_SHARE, `a blow is ${(100 * judge.wall.threat).toFixed(0)}% of his health`);
    rng.setSource(seededRandom(9));
    const plate = frontier(game, 'Body', 'legendary', 61001);
    plate.affixes = s.equipped.Body.affixes.map(a => ({ ...a }));   // the worn plate's bonuses: only its defence differs
    const gain = judge.gain(plate);
    assert.ok(gain.def > 0.05 && Math.abs(gain.dps) < 1e-12, 'a plate: defence and health, nothing for the clock');
    assert.ok(judge.worth(plate) > 5, `${judge.worth(plate).toFixed(1)} stages at the blow`);
    // defence past the cap is only a number, health still counts: a hero with nine times the boss's attack and more
    const atk = enemyForStage(judge.wall.stage).atk;
    const capped = wallJudge(s, { mods: game.mods, derived: { ...game.derived, def: 1000 * atk, maxHp: atk / 2 } });
    assert.ok(capped.wall.survival, 'his blow is a fifth of his health even at the cap');
    assert.ok(Math.abs(capped.stagesOf({ atk: 0, def: 1, hp: 0 })) < 1e-9, 'twice the defence: nothing');
    assert.ok(capped.stagesOf({ atk: 0, def: 0, hp: 1 }) > 5, 'twice the health: stages');
    assert.equal(enemyDamage(atk, 1000 * atk), enemyDamage(atk, 2000 * atk), '(the fight agrees: the blow is the same)');
    // Glass Hero: the first blow that lands fells him, whatever his defence and health
    s.trials.active = ['glass'];
    game.recompute();
    const glass = judgeOf(game);
    assert.equal(glass.wall.survival, false);
    assert.ok(Math.abs(glass.worth(plate) - Math.log(1 + glass.gain(plate).dps) / Math.log(glass.wall.gHp)) < 1e-9, 'a plate is worth what it does for the clock');
    s.trials.active = null;
});

test('before the deep ladder armour counts whatever share a blow takes: first walls fell heroes with small blows', () => {
    const game = new Game(null, T0);
    const s = game.state;
    s.skills.combat.xp = xpForLevel(20);
    Object.assign(s.combat, { stage: 20, maxStage: 20, bestStage: 20 });
    const piece = (def, id) => ({ id, type: 'Body', tier: 1, name: 'Plate', rarity: 'common', atk: 0, def, affixes: [], upgrade: 0, reforges: 0, locked: false, value: 1, source: 'drop', materials: null });
    s.equipped.Body = piece(15, 1);
    game.recompute();
    const better = piece(32, 2);
    s.inventory.push(better);
    const judge = judgeOf(game);
    assert.ok(judge.wall.threat < THREAT_SHARE, `a blow is ${(100 * judge.wall.threat).toFixed(1)}% of his health`);
    assert.equal(judge.wall.survival, true, 'stage 20: his blows count');
    assert.ok(judge.worth(better) > 0 && isUpgrade(s, better, judge));
    assert.equal(findUpgrade(s, judge)?.item, better, 'the Equip is offered');
    assert.ok(!weakerInBag(s, judge).includes(better), 'and Weaker leaves it');
    // from stage 150 on the blow's share decides again: a boss at 150 that hardly scratches him
    s.combat.bestStage = s.combat.maxStage = 150;
    s.equipped.Body = piece(1e7, 1);
    game.recompute();
    const deep = judgeOf(game);
    assert.equal(deep.wall.stage, 150);
    assert.ok(deep.wall.threat < THREAT_SHARE);
    assert.equal(deep.wall.survival, false);
});

test('with BALANCE.rewards.keepByWorth at 0 the bag judges by score, as before the measure', () => {
    const game = deepHero(1300);
    const s = game.state;
    s.settings.autoSalvage = 'weaker';
    s.inventory = [];
    rng.setSource(seededRandom(11));
    const plate = frontier(game, 'Body', 'legendary', 62001);
    plate.affixes = [];
    plate.def = 10 * s.equipped.Body.def + 1000;   // far past the worn one by score, and nothing at the wall
    plate.atk = 0;
    assert.ok(!(judgeOf(game).worth(plate) > 0) && itemScore(plate) > itemScore(s.equipped.Body));
    assert.equal(isUpgrade(s, plate, judgeOf(game)), false, 'by what it adds: no');
    assert.equal(addItem(game, { ...plate }).kept, false, 'Weaker takes it as it lands');
    const was = BALANCE.rewards.keepByWorth;
    try {
        BALANCE.rewards.keepByWorth = 0;
        assert.equal(isUpgrade(s, plate, judgeOf(game)), true, 'by score: yes');
        assert.equal(addItem(game, { ...plate }).kept, true, 'and the bag keeps it');
        assert.deepEqual(weakerInBag(s, judgeOf(game)), [], 'nor does Salvage weaker take it');
    } finally {
        BALANCE.rewards.keepByWorth = was;
    }
    s.inventory = [];
});

test('the old ratios still read: gainStages counts the wall that binds', () => {
    const game = new Game(null, T0);
    const s = game.state;
    s.combat.bestStage = 900;
    assert.ok(Math.abs(gainStages(s, { atk: 1, def: 0, hp: 0 }) - Math.log(2) / Math.log(1.035)) < 0.01, 'twice the attack');
    assert.equal(gainStages(s, { atk: Infinity, def: 0, hp: 0 }), null);
    const deep = deepHero(1300);
    assert.ok(Math.abs(gainStages(deep.state, { atk: 0, def: 0.5, hp: 0.5 })) < 1e-9, 'deep, half as much defence and health again is worth nothing');
});

test('gear is judged on the camp the hero has at his wall, not on a run that has just begun; the camp\'s levels on the run\'s', () => {
    const game = deepHero(1300);
    const s = game.state;
    s.meta.wallCamp = { ...s.camp };
    const atWall = judgeOf(game).wall;
    s.camp = { whetstone: 0, armory: 0, hearth: 0 };   // a new run
    game.recompute();
    const judge = judgeOf(game);
    assert.deepEqual(wallCampLevels(s), s.meta.wallCamp);
    assert.ok(Math.abs(judge.wall.threat / atWall.threat - 1) < 1e-6, 'the same wall');
    assert.equal(judge.wall.survival, false);
    const run = wallJudge(s, game, { camp: 'run' });
    assert.ok(run.wall.threat > judge.wall.threat * 100, 'the run itself, with no camp yet, is far from his wall');
});

test('a new best stage notes the camp that pushed it; a save keeps it, one from before has its run\'s when at its wall', async () => {
    const { onEnemyDeath, spawnEnemy } = await import('../src/systems/combat.js');
    const game = new Game(null, T0);
    const s = game.state;
    s.combat.stage = s.combat.maxStage = s.combat.bestStage = 61;
    s.camp = { whetstone: 7, armory: 3, hearth: 5 };
    s.combat.active = true;
    spawnEnemy(game);
    onEnemyDeath(game);
    assert.equal(s.combat.bestStage, 62);
    assert.deepEqual(s.meta.wallCamp, { whetstone: 7, armory: 3, hearth: 5 });
    const saved = JSON.parse(game.serialize(T0));
    assert.deepEqual(migrateState(saved, T0).meta.wallCamp, { whetstone: 7, armory: 3, hearth: 5 });
    saved.meta.wallCamp = { whetstone: -4, armory: 'x', hearth: 1e9 };
    assert.deepEqual(migrateState(saved, T0).meta.wallCamp, { whetstone: 0, armory: 0, hearth: 2500 }, 'whole levels in range');
    delete saved.meta.wallCamp;
    assert.deepEqual(migrateState(saved, T0).meta.wallCamp, { whetstone: 7, armory: 3, hearth: 5 }, 'at its wall: this run\'s');
    saved.combat.maxStage = 10;
    saved.combat.stage = 10;
    assert.equal(migrateState(saved, T0).meta.wallCamp, undefined, 'climbing back: none yet');
});

test('the game\'s judge is the one worked out afresh: the stats as they are, with the wall\'s camp, potion and Focus put in', () => {
    const game = deepHero(700);
    const s = game.state;
    s.meta.wallCamp = { ...s.camp };
    s.camp = { whetstone: 40, armory: 10, hearth: 20 };   // less than at the wall
    s.combat.potionMs = 0;                               // a bottle left, none running now
    s.meta.lastInputAt = T0;                             // and the player at the keys: no Focus
    game.now = T0;
    game.recompute();
    assert.equal(game.mods.focused, false);
    rng.setSource(seededRandom(3));
    const items = KINDS.flatMap((type, i) => [frontier(game, type, 'legendary', 70000 + i), frontier(game, type, 'mythic', 70100 + i)]);
    for (const mode of ['stages', 'dungeon', 'titan']) {
        s.combat.mode = mode;
        game.recompute();
        const fast = wallJudge(s, game);
        const fresh = wallJudge(s);
        for (const key of ['threat', 'def', 'hp', 'gHp', 'gAtk', 'stage']) assert.ok(Math.abs(fast.wall[key] / fresh.wall[key] - 1) < 1e-6, `${mode}: ${key}`);
        for (const item of items) assert.ok(Math.abs(fast.worth(item) - fresh.worth(item)) < 1e-6, `${mode}: ${item.type}`);
    }
    s.combat.mode = 'stages';
});

test('the measure only reads: the fight goes exactly as it would, and the state is untouched', () => {
    const run = ask => {
        rng.setSource(seededRandom(11));
        const game = new Game(null, T0);
        const s = game.state;
        s.skills.combat.xp = xpForLevel(40);
        s.combat.stage = s.combat.maxStage = s.combat.bestStage = 35;
        s.settings.autoSalvage = 'weaker';
        const z = zoneForStage(35);
        for (const type of ['Weapon', 'Shield', 'Body', 'Head']) s.equipped[type] = generateDrop(z.gearTier, true, s.idCounter++, 0, [{ type, weight: 1 }], { rarity: 'rare' });
        game.recompute();
        game.enterCombat();
        for (let t = 1; t <= 900; t++) {
            if (ask) {
                const before = JSON.stringify(s);
                const judge = judgeOf(game);
                findUpgrade(s, judge);
                bagByWorth(s, judge);
                weakerInBag(s, judge);
                for (const item of s.inventory) isUpgrade(s, item, judge);
                wallJudge(s).worth(s.inventory[0] || s.equipped.Weapon || { type: 'Weapon', atk: 1, def: 0, affixes: [] });
                assert.equal(JSON.stringify(s), before);
            }
            game.tick(T0 + t * 1000);
        }
        return { stats: deriveStats(s, collectModifiers(s)), state: JSON.parse(JSON.stringify(s)) };
    };
    const plain = run(false);
    const asked = run(true);
    assert.deepEqual(asked.stats, plain.stats);
    assert.deepEqual(asked.state, plain.state);
    assert.ok(plain.state.stats.kills > 50 && plain.state.stats.itemsDropped > 0, `${plain.state.stats.kills} kills, ${plain.state.stats.itemsDropped} drops`);
});

test('the camp\'s tokens say what their next level is worth at the wall: deep, defence and health nothing, attack its stages', async () => {
    const { renderCombat } = await import('../src/ui/render.js');
    const { CAMP_UPGRADES } = await import('../src/data/camp.js');
    const level = (judge, id) => { const u = CAMP_UPGRADES.find(x => x.id === id); return judge.stagesOf({ [u.stat]: u.bonus }); };
    const game = deepHero(1300);
    const s = game.state;
    const run = wallJudge(s, game, { camp: 'run' });
    assert.ok(Math.abs(level(run, 'whetstone') - Math.log(1.05) / Math.log(1.035)) < 1e-6, 'the Whetstone: +5% attack, 1.4 stages');
    assert.equal(level(run, 'armory'), 0, 'the Armour Rack: defence far past its cap');
    assert.equal(level(run, 'hearth'), 0, 'the Hearth: no blow to fear');
    s.seen.camp = true;
    s.combat.active = true;
    const html = renderCombat(game, { tab: 'combat' });
    assert.match(html, /data-camp="whetstone"[\s\S]*?camp-worth">\+1\.4 stages/);
    assert.match(html, /data-camp="armory"[\s\S]*?camp-worth nil">\+0 stages/);
    assert.match(html, /data-camp="hearth"[\s\S]*?camp-worth nil">\+0 stages/);
    // a run that has just begun, its camp not yet bought: its levels still count where they would
    s.camp = { whetstone: 0, armory: 0, hearth: 0 };
    game.recompute();
    const fresh = wallJudge(s, game, { camp: 'run' });
    assert.ok(fresh.wall.survival && level(fresh, 'armory') > 0 && level(fresh, 'hearth') > 0);
    // where blows threaten the Hearth counts, and the Armour Rack too until the defence reaches its cap
    const shallow = deepHero(300);
    const at300 = wallJudge(shallow.state, shallow, { camp: 'run' });
    assert.ok(at300.wall.survival && level(at300, 'hearth') > 0.1, `the Hearth: ${level(at300, 'hearth').toFixed(2)} stages`);
    const bossAtk = enemyForStage(at300.wall.stage).atk;
    assert.ok(at300.wall.def >= 9 * bossAtk, 'this hero\'s defence is past the cap already (nine times the boss\'s attack)');
    assert.equal(level(at300, 'armory'), 0, 'so a level of the Rack is worth nothing');
});

test('in Shield Arm he strikes with his defence: the plate before the sword, the Armour Rack for the Whetstone', () => {
    const game = deepHero(1300);
    const s = game.state;
    rng.setSource(seededRandom(5));
    const bare = item => { item.affixes = []; return item; };   // (attack and defence alone: a crit counts in either run)
    const plate = bare(frontier(game, 'Body', 'mythic', 60001));
    const sword = bare(frontier(game, 'Weapon', 'mythic', 60002));
    s.equipped.Body.affixes = []; s.equipped.Weapon.affixes = [];
    s.inventory.push(plate, sword);
    game.recompute();
    const level = (judge, id) => judge.stagesOf(id === 'whetstone' ? { atk: 0.05 } : { def: 0.05 });
    const plain = judgeOf(game);
    assert.ok(plain.worth(sword) > 1 && plain.worth(plate) === 0, 'a plain run: the sword, and nothing in the plate');
    s.trials.active = ['shield_arm'];
    game.recompute();
    const shield = judgeOf(game);
    assert.ok(shield.worth(plate) > 1, `the plate ${shield.worth(plate).toFixed(2)} stages`);
    assert.equal(shield.worth(sword), 0, 'and nothing in the sword');
    assert.equal(findUpgrade(s, shield).item, plate, 'the dock offers the plate');
    const run = wallJudge(s, game, { camp: 'run' });
    assert.equal(level(run, 'whetstone'), 0);
    assert.ok(Math.abs(level(run, 'armory') - Math.log(1.05) / Math.log(run.wall.gHp)) < 1e-9, 'a level of the Armour Rack is worth what the Whetstone\'s is in a plain run');
    // what an Equip says it does, and the judge worked out afresh, agree with it
    const gain = equipGain(s, plate, 'Body');
    assert.ok(Math.abs(gain.atk - gain.def) < 1e-6 && gain.atk > 0);
    assert.ok(Math.abs(wallJudge(s).worth(plate) - shield.worth(plate)) < 1e-6);
    // the hero's Sources of power: what the gear and the records give his defence they give his blows
    const gear = powerLedger(s).parts.find(x => x.id === 'gear');
    assert.equal(gear.atk, gear.def);
    // a Pact with Glass Hero: no blow to weigh, the clock alone
    s.trials.active = ['shield_arm', 'glass'];
    game.recompute();
    assert.ok(judgeOf(game).worth(plate) > 1);
});

test('in Shield Arm the bag keeps what his other runs would wear: a better sword is never salvaged by itself, nor the ring put aside for the run', () => {
    const game = deepHero(1300);
    const s = game.state;
    rng.setSource(seededRandom(5));
    const bare = item => { item.affixes = []; return item; };
    s.equipped.Weapon.affixes = []; s.equipped.Body.affixes = [];
    s.trials.active = ['shield_arm'];
    s.settings.autoSalvage = 'weaker';
    game.recompute();
    const sword = bare(frontier(game, 'Weapon', 'mythic', 60002));
    const plate = bare(frontier(game, 'Body', 'mythic', 60001));
    assert.equal(judgeOf(game).worth(sword), 0);
    assert.equal(addItem(game, sword).kept, true, 'the Weaker auto-salvage keeps it');
    assert.equal(addItem(game, plate).kept, true);
    assert.ok(!weakerInBag(s, judgeOf(game)).includes(sword), 'and Salvage weaker');
    assert.equal(findUpgrade(s, judgeOf(game)).item, plate, 'while the dock offers what this run wants');
    assert.equal(isUpgrade(s, sword, judgeOf(game)), false);
    // worse than what is worn for either kind of run: salvaged as ever
    const junk = { ...bare(frontier(game, 'Weapon', 'common', 60003)), atk: 1, def: 0 };
    assert.equal(addItem(game, junk).kept, false);
    // a full bag: the sword stays, whatever else goes
    for (let i = 0; i < 80; i++) s.inventory.push({ ...junk, id: 61000 + i });
    const full = { ...bare(frontier(game, 'Ring', 'common', 60004)), atk: 1, def: 1 };
    s.settings.autoSalvage = 'off';
    addItem(game, full);
    assert.ok(s.inventory.includes(sword) && s.inventory.includes(plate));
    // a ring of crits put aside for one of plain defence: kept for the runs after
    const crit = s.equipped.Ring1;
    crit.affixes = [{ id: 'critDmg', name: 'Crit Damage', stat: 'critDmg', value: 0.5, format: 'pct' }];
    s.inventory = [crit];
    s.equipped.Ring1 = { ...crit, id: 60005, affixes: [], def: crit.def * 3 };
    game.recompute();
    assert.ok(!weakerInBag(s, judgeOf(game)).includes(crit));
    // a plain run asks one judge, as before
    s.trials.active = null;
    game.recompute();
    assert.equal(judgeOf(game).usual, null);
});

test('in any Trial, or a Pact, the bag judges by his other runs too, under no rule: the plate of crits put aside for the run is kept', () => {
    for (const rule of [['shield_arm'], ['hold_the_line'], ['rusted'], ['shield_arm', 'hold_the_line'], ['shield_arm', 'no_camp', 'faithless'], ['shield_arm', 'rusted'], ['glass', 'shield_arm']]) {
        const game = deepHero(1300);
        const s = game.state;
        rng.setSource(seededRandom(5));
        // worn: a plate of crits; found: a newer one, thicker and bare
        const crits = { ...s.equipped.Body, affixes: [{ id: 'critDmg', name: 'Crit Damage', stat: 'critDmg', value: 0.5, format: 'pct' }, { id: 'critChance', name: 'Crit Chance', stat: 'critChance', value: 0.05, format: 'pct' }] };
        s.equipped.Body = crits;
        s.settings.autoSalvage = 'weaker';
        game.recompute();
        assert.equal(judgeOf(game).usual, null, 'a plain run asks one judge');
        s.trials.active = rule;
        game.recompute();
        const plate = { ...frontier(game, 'Body', 'legendary', 60010), affixes: [] };
        plate.def = crits.def * 4;
        s.inventory = [plate];
        assert.equal(game.equipItem(plate.id), true);
        assert.equal(s.equipped.Body, plate);
        assert.ok(s.inventory.includes(crits), `${rule.join('+')}: kept as it comes off`);
        assert.ok(!weakerInBag(s, judgeOf(game)).includes(crits));
        // the usual judge is the plain run's own, whatever the run's rules do to his numbers
        const there = judgeOf(game).usual.worth(crits);
        s.trials.active = null;
        game.recompute();
        assert.ok(Math.abs(there - judgeOf(game).worth(crits)) < 0.02, `${rule.join('+')}: ${there.toFixed(3)} stages, and ${judgeOf(game).worth(crits).toFixed(3)} after the run`);
        assert.equal(findUpgrade(s, judgeOf(game)).item, crits, 'and the dock offers it back');
    }
});

test('a Lord\'s due and the bosses\' due go where his other runs want them, whatever the Trial: they are for good', () => {
    const dueIn = rule => {
        const game = deepHero(799);
        const s = game.state;
        Object.assign(s.combat, { lordsBeaten: 700, active: true, recovering: false, farmMode: false, mode: 'stages' });
        s.trials.active = rule;
        game.recompute();
        s.combat.maxStage = s.combat.stage = 800;
        spawnEnemy(game);
        assert.ok(s.combat.enemy.lord, 'a Lord stands at 800');
        s.combat.enemy.hp = 1;
        s.combat.bossTimeLeft = 1000;   // (past Hold the Line's stand)
        game.drainEvents();
        rng.setSource(seededRandom(21));
        onEnemyDeath(game);
        return game.drainEvents().find(e => e.type === 'itemDropped' && e.lord)?.item.type;
    };
    assert.equal(dueIn(null), 'Weapon');
    for (const rule of [['shield_arm'], ['shield_arm', 'hold_the_line'], ['hold_the_line'], ['rusted']]) assert.equal(dueIn(rule), 'Weapon', rule.join('+'));
});

test('with the switch BALANCE.rewards.dueByWorth a sure piece goes where it adds the most at the wall: deep, the weapon', async () => {
    const { BALANCE } = await import('../src/core/formulas.js');
    const { laggingSlot, dueSlot } = await import('../src/systems/inventory.js');
    const { spawnEnemy, onEnemyDeath } = await import('../src/systems/combat.js');
    const game = deepHero(1300);
    const s = game.state;
    const zone = zoneForStage(1300);
    const old = zoneForStage(1000);
    s.equipped.Legs = generateDrop(old.gearTier, true, s.idCounter++, old.depth, [{ type: 'Legs', weight: 1 }], { rarity: 'legendary', tier: old.gearTier });   // greaves left far behind
    game.recompute();
    const lag = laggingSlot(s, zone);
    assert.equal(lag.type, 'Legs', 'by score the greaves lag');
    assert.equal(BALANCE.rewards.dueByWorth, 1, "on: the owner's decision (Landing 2, 25 November 2026)");
    BALANCE.rewards.dueByWorth = 0;
    try { assert.deepEqual(dueSlot(s, zone, [], { rarity: 'mythic', judge: judgeOf(game) }), lag, 'off: the laggard, as before'); } finally { BALANCE.rewards.dueByWorth = 1; }
    {
        const due = dueSlot(s, zone, [], { rarity: 'mythic', judge: judgeOf(game) });
        assert.equal(due.type, 'Weapon', 'on: the weapon');
        assert.equal(due.ratio, lag.ratio, 'the pity count\'s gate still reads the laggard');
        assert.notEqual(dueSlot(s, zone, ['Weapon'], { rarity: 'mythic', judge: judgeOf(game) }).type, 'Weapon', "Lord's Due's second piece: the next");
        // a Lord's first fall in play
        Object.assign(s.combat, { stage: 1300, maxStage: 1300, lordsBeaten: 1200, active: true, mode: 'stages' });
        spawnEnemy(game);
        assert.equal(s.combat.enemy.lord, true);
        game.drainEvents();
        onEnemyDeath(game);
        const lord = game.drainEvents().find(e => e.type === 'itemDropped' && e.lord);
        assert.equal(lord.item.type, 'Weapon');
    }
});
