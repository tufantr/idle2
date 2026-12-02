// The Unsung (R30; src/data/endboss.js, src/systems/endboss.js; DESIGN §3.42): its door, its two forms, what a try and a fall do,
// and that it is a fight like the Titan's to everything else in the game.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Game } from '../src/game.js';
import { migrateState, MAX_STAGE } from '../src/core/state.js';
import { recordsOf } from '../src/core/modifiers.js';
import { rng, seededRandom } from '../src/core/rng.js';
import { UNSUNG, doorAfter, doorsDownTo, doorName } from '../src/data/endboss.js';
import { unsungDoor, unsungEnemy, unsungOdds, doorInSight, doorOpen, unsungFalls } from '../src/systems/endboss.js';
import { prestigeBlockedBy } from '../src/systems/prestige.js';
import { applyOffline } from '../src/systems/offline.js';
import { enemyAttack, onEnemyDeath, spawnEnemy } from '../src/systems/combat.js';

const T0 = 1764600000000;

/** A hero at `best`, his attack and health set by what a try should do: `dps` a second and `health` as shares of what it takes. */
function hero(best = 2200, { power = 1, health = 100 } = {}) {
    rng.setSource(seededRandom(7));
    const game = new Game(null, T0);
    const s = game.state;
    Object.assign(s.combat, { bestStage: best, maxStage: best, stage: best });
    s.combat.autoEat = 'none';
    game.recompute();
    const enemy = unsungEnemy(s, unsungDoor(s) || doorAfter(0));
    const recompute = game.recompute.bind(game);
    game.recompute = () => {
        const hp = s.combat.hp;   // (the game's own recompute would cut it to a new hero's hundred)
        recompute();
        game.derived = { ...game.derived, atk: enemy.maxHp / (UNSUNG.timeMs / 1000) * power * (game.derived.attackInterval / 1000) * 1.1, critChance: 0, maxHp: enemy.atk * health, def: 0, dodge: 0, lifesteal: 0 };
        s.combat.hp = Math.min(hp, game.derived.maxHp);
    };
    game.recompute();
    return game;
}
const fight = (game, ms = UNSUNG.timeMs + 2000, step = 100) => {
    const events = [];
    const from = game.now;
    while (game.state.combat.mode === 'unsung' && game.now - from < ms) { game.tick(game.now + step); events.push(...game.drainEvents()); }
    return events;
};

test('its doors: one at a time, each a round of the strata deeper, as strong as the stages a tenth past it', () => {
    assert.deepEqual(doorAfter(0), { n: 0, stage: 2000, strength: 2200 });
    assert.deepEqual(doorAfter(1), { n: 1, stage: 3500, strength: 3850 });
    assert.equal(doorAfter(5, MAX_STAGE).strength, MAX_STAGE, 'never stronger than the stages go');
    assert.equal(doorAfter(6, MAX_STAGE), null, 'and none past them, until they go deeper');
    assert.deepEqual([1999, 2000, 3499, 3500, 9999].map(doorsDownTo), [0, 1, 1, 2, 6]);
    assert.deepEqual([0, 1, 2, 4].map(doorName), ['The Unsung', 'Echo of the Unsung', 'Echo of the Unsung II', 'Echo of the Unsung IV']);
});

test('the door shows from stage 1,500 and opens at 2,000', () => {
    const game = hero(1490);
    assert.equal(doorInSight(game.state), false);
    game.state.combat.bestStage = 1500;
    assert.equal(doorInSight(game.state), true);
    assert.equal(doorOpen(game.state), false);
    assert.equal(game.challengeUnsung(), false);
    assert.match(game.drainEvents().find(e => e.type === 'error').text, /opens at stage 2,000/);
    game.state.combat.bestStage = 2000;
    assert.equal(doorOpen(game.state), true);
    assert.equal(game.challengeUnsung(), true);
    assert.equal(game.state.combat.mode, 'unsung');
    assert.equal(game.state.combat.hp, game.derived.maxHp, 'at full health');
    assert.equal(game.state.unsung.tries, 1);
});

test('it rises at half its health, however hard the blow, and hits harder; then it falls', () => {
    const game = hero(2200, { power: 500 });   // (one swing is many times its health)
    game.enterCombat();
    game.challengeUnsung();
    const blow = game.state.combat.enemy.atk;
    const events = fight(game, 5000, 50);
    const rises = events.findIndex(e => e.type === 'unsungRises');
    const won = events.findIndex(e => e.type === 'unsung' && e.won);
    assert.ok(rises >= 0 && won > rises, 'both its forms are fought');
    assert.equal(events.filter(e => e.type === 'unsungRises').length, 1);
    const kill = events.find(e => e.type === 'kill');
    assert.equal(kill.enemy.atk, Math.floor(blow * UNSUNG.risenBlow));
    assert.equal(kill.enemy.baseName, UNSUNG.risen);
    const s = game.state;
    assert.equal(unsungFalls(s), 1);
    assert.equal(s.hero.crown, true, 'the crown, put on');
    assert.ok(s.unsung.firstAt > 0 && s.unsung.best === 0);
    assert.equal(s.stats.unsungFalls, 1);
    assert.equal(events.find(e => e.type === 'unsung').next, 3500, 'and the next door is told at once');
    assert.equal(s.combat.mode, 'stages');
    assert.equal(s.combat.active, true, 'he fights on where he was');
    assert.equal(s.combat.stage, 2200);
    assert.equal(doorOpen(s), false, 'the next stands at 3,500');
});

test('each fall is a record', () => {
    const game = hero(2200, { power: 500 });
    const before = recordsOf(game.state);
    game.challengeUnsung(); fight(game, 5000, 50);
    const after = recordsOf(game.state);
    assert.equal(after.count, before.count + 1);
    assert.equal(after.unsung, 1);
});

test('a hero a little short runs out of its clock, and the most he took of it is kept', () => {
    const game = hero(2200, { power: 0.7 });
    game.challengeUnsung();
    const events = fight(game);
    const end = events.find(e => e.type === 'unsung');
    assert.equal(end.won, false);
    assert.equal(end.reason, 'time');
    assert.ok(end.dealt > 0.6 && end.dealt < 0.85, String(end.dealt));
    assert.equal(game.state.unsung.best, end.dealt);
    assert.equal(unsungFalls(game.state), 0);
    assert.ok(!game.state.hero.crown);
    game.challengeUnsung(); fight(game, 3000);
    game.toggleCombat();   // Give up
    assert.equal(game.state.combat.mode, 'stages');
    assert.ok(game.state.unsung.best >= end.dealt, 'a worse try leaves it');
    assert.equal(game.state.unsung.tries, 2, 'tries are counted, and have no limit');
});

test('a hero who can\'t take its blows falls, rests and fights on at the stages', () => {
    const game = hero(2200, { power: 0.9, health: 8 });
    game.enterCombat();
    game.challengeUnsung();
    const events = fight(game);
    assert.equal(events.find(e => e.type === 'unsung').reason, 'fell');
    assert.ok(events.some(e => e.type === 'death' && e.mode === 'unsung'));
    const c = game.state.combat;
    assert.equal(c.mode, 'stages');
    assert.equal(c.stage, 2200, 'his place in the climb is untouched');
    assert.ok(!c.active && c.recovering);
});

test('what he was doing comes back when it ends, and the other fights wait their turn', () => {
    const game = hero(2200, { power: 0.5 });
    game.startNodeAction('mining', 'copper_ore');
    assert.ok(game.state.action);
    game.challengeUnsung();
    assert.equal(game.state.action, null);
    assert.equal(prestigeBlockedBy(game.state), 'unsung', 'no prestige in the middle of it');
    assert.equal(game.prestige(), false);
    for (const other of [() => game.challengeTitan(), () => game.enterDungeon('goblin_warren'), () => game.startClanFight({ week: '2026-W49', hp: 100, maxHp: 100 })]) {
        game.state.titan.readyAt = 0;
        other();
        assert.match(game.drainEvents().filter(e => e.type === 'error').pop()?.text || '', /Finish the Cradle fight first/);
        assert.equal(game.state.combat.mode, 'unsung');
    }
    fight(game);
    assert.equal(game.state.action?.skill, 'mining', 'back to the vein');
    assert.equal(game.state.combat.active, false);
    game.state.titan.readyAt = 0;
    game.challengeTitan();
    game.challengeUnsung();
    assert.match(game.drainEvents().filter(e => e.type === 'error').pop().text, /Finish the Titan fight first/);
});

test('closing the game in the middle ends the try, and he is back at what he did', () => {
    const game = hero(2200, { power: 0.5 });
    game.startNodeAction('mining', 'copper_ore');
    game.challengeUnsung();
    fight(game, 3000);
    assert.equal(game.state.combat.mode, 'unsung');
    const back = new Game(migrateState(JSON.parse(game.serialize(game.now)), game.now), game.now);
    assert.equal(back.state.combat.mode, 'stages');
    assert.equal(back.state.action?.skill, 'mining');
    assert.equal(back.state.unsung.tries, 1);
    assert.ok(back.state.combat.enemy && !back.state.combat.enemy.unsung);
});

test('it never begins while the player is away, and one under way ends there', () => {
    const game = hero(2200, { power: 0.9 });
    game.challengeUnsung();
    applyOffline(game, game.now + 600000);
    assert.equal(game.state.combat.mode, 'stages');
    assert.equal(game.state.unsung.tries, 1);
});

test('a save\'s falls are whole, and no more than the doors he has come to; an older page\'s loss comes back', () => {
    const game = hero(2200, { power: 500 });
    game.challengeUnsung(); fight(game, 5000, 50);
    const saved = JSON.parse(game.serialize(game.now));
    const raw = saved.state || saved;
    const again = migrateState(JSON.parse(JSON.stringify(raw)), T0);
    assert.equal(unsungFalls(again), 1); assert.equal(again.hero.crown, true);
    const older = JSON.parse(JSON.stringify(raw)); delete older.unsung; delete older.hero.crown;
    const kept = migrateState(older, T0);
    assert.equal(unsungFalls(kept), 1, 'the older game drops what it doesn\'t know; meta keeps the fall');
    assert.equal(kept.hero.crown, true);
    const forged = JSON.parse(JSON.stringify(raw)); forged.unsung.falls = 50; forged.meta.unsung.falls = 50;
    assert.equal(unsungFalls(migrateState(forged, T0)), 1, 'a door opens at its stage');
    const odd = JSON.parse(JSON.stringify(raw)); odd.unsung = { falls: 'many', best: 'x', tries: -4, before: 7 }; odd.meta.unsung = null;
    assert.deepEqual(migrateState(odd, T0).unsung, { falls: 0, best: 0, tries: 0, firstAt: 0, before: null });
    const shy = JSON.parse(JSON.stringify(raw)); shy.hero.crown = false;
    assert.equal(migrateState(shy, T0).hero.crown, false, 'a crown put by stays put by');
    assert.equal(game.setCrown(false), true); assert.equal(game.state.hero.crown, false);
    assert.equal(hero(2200).setCrown(true), false, 'and nobody wears it who hasn\'t won it');
});

test('how he stands before it is told in stages, and in seconds', () => {
    const game = hero(2200, { power: 1.4, health: 1000 });
    const can = unsungOdds(game.state, game.derived);
    assert.equal(can.short, 0);
    assert.ok(can.seconds > 120);
    const weak = hero(2200, { power: 1 / 32, health: 10 });
    const odds = unsungOdds(weak.state, weak.derived);
    assert.ok(odds.short > 80 && odds.short < 120, `about ln(32) over the bosses' growth: ${odds.short}`);
    assert.ok(odds.seconds > 8 && odds.seconds < 16, String(odds.seconds));
});

test('he goes in with the full health he fights with: the potion picked is drunk first, from work and from a dungeon too', () => {
    for (const before of [g => g.startNodeAction('mining', 'copper_ore'), g => g.enterDungeon('goblin_warren'), g => g.enterCombat()]) {
        rng.setSource(seededRandom(3));
        const game = new Game(null, T0);
        const s = game.state;
        Object.assign(s.combat, { bestStage: 2200, maxStage: 2200, stage: 2200 });
        s.prestige.tokens = 1e30;
        s.resources.combat_potion_6 = 5;
        s.combat.potion = 'combat_potion_6';
        game.recompute();
        before(game);
        game.challengeUnsung();
        assert.equal(s.combat.mode, 'unsung');
        assert.ok(s.combat.potionMs > 0, 'the dose is running');
        assert.equal(s.combat.hp, game.derived.maxHp);
    }
});

test('a Riposte that takes it to its mark makes it rise as a swing does', () => {
    const game = hero(2200, { power: 0.2 });
    game.challengeUnsung();
    const e = game.state.combat.enemy;
    e.hp = Math.floor(e.maxHp * UNSUNG.riseAt) + 1;
    game.derived = { ...game.derived, dodge: 1, talents: { ...(game.derived.talents || {}), riposte: 1 } };
    enemyAttack(game);
    assert.ok(game.drainEvents().some(ev => ev.type === 'unsungRises'));
    assert.equal(e.risen, true);
    assert.equal(e.hp, Math.floor(e.maxHp * UNSUNG.riseAt), 'whole for its second form, and it never gets health back later');
});

test('the tries told at an Echo are that door\'s', () => {
    const game = hero(3600, { power: 500 });
    game.challengeUnsung(); game.toggleCombat();
    game.challengeUnsung(); game.toggleCombat();
    game.challengeUnsung();
    assert.equal(fight(game, 5000, 50).find(e => e.type === 'unsung' && e.won).tries, 3);
    const s = game.state;
    assert.equal(s.unsung.tries, 0);
    const enemy = unsungEnemy(s);
    const recompute = game.recompute;
    game.recompute = () => { const hp = s.combat.hp; recompute(); game.derived.atk = enemy.maxHp * 10; game.derived.maxHp = enemy.atk * 100; s.combat.hp = Math.min(hp, game.derived.maxHp); };
    game.recompute();
    assert.equal(doorOpen(s), true, 'the Echo\'s door, at 3,500');
    game.challengeUnsung();
    const echo = fight(game, 5000, 50).find(e => e.type === 'unsung' && e.won);
    assert.deepEqual([echo.won, echo.n, echo.tries, echo.name], [true, 1, 1, 'Echo of the Unsung']);
});

test('won while the machine slept, and a door come to while away, are told when he is back', () => {
    const game = hero(2200, { power: 500 });
    game.challengeUnsung();
    game.drainEvents();
    game.state.meta.savedAt = game.now;
    applyOffline(game, game.now + 600000);
    const told = game.drainEvents().filter(e => e.replayed);
    assert.deepEqual(told.filter(e => e.type === 'unsung').map(e => [e.won, e.n, e.next]), [[true, 0, 3500]]);
    const climber = new Game(null, T0);
    Object.assign(climber.state.combat, { bestStage: 1995, maxStage: 1995, stage: 1995, hp: 1e300 });
    climber.state.prestige.tokens = 1e60;
    climber.recompute();
    climber.state.combat.hp = climber.derived.maxHp;
    climber.enterCombat();
    climber.drainEvents();
    climber.state.meta.savedAt = climber.now;
    applyOffline(climber, climber.now + 600000);
    assert.ok(climber.state.combat.bestStage > 2000, String(climber.state.combat.bestStage));
    assert.deepEqual(climber.drainEvents().filter(e => e.type === 'doorOpens').map(e => [e.n, e.stage, e.replayed]), [[0, 2000, true]]);
});

test('as his best stage comes to a door it is told, once, and noted in the log', () => {
    const game = new Game(null, T0);
    const s = game.state;
    Object.assign(s.combat, { bestStage: 1999, maxStage: 1999, stage: 1999 });
    game.recompute();
    spawnEnemy(game);
    game.enterCombat();
    game.drainEvents();
    onEnemyDeath(game);
    assert.equal(s.combat.bestStage, 2000);
    assert.deepEqual(game.drainEvents().filter(e => e.type === 'doorOpens').map(e => [e.n, e.stage]), [[0, 2000]]);
    assert.ok(s.log.some(l => /A door opens beside stage 2,000: The Cradle/.test(l.text)));
    s.combat.stage = 1999; spawnEnemy(game); onEnemyDeath(game);
    assert.deepEqual(game.drainEvents().filter(e => e.type === 'doorOpens'), []);
});

test('a page running the older game drops the Chronicle\'s line and the medal\'s count: both come back', () => {
    const game = hero(2200, { power: 500 });
    game.challengeUnsung(); fight(game, 5000, 50);
    const day = game.state.unsung.firstAt;
    const raw = JSON.parse(game.serialize(game.now));
    const older = raw.state || raw;
    assert.ok(older.chronicle.some(e => e.kind === 'unsung'));
    older.chronicle = older.chronicle.filter(e => e.kind !== 'unsung');
    delete older.stats.unsungFalls; delete older.unsung;
    const back = migrateState(older, game.now + 1000);
    assert.deepEqual(back.chronicle.filter(e => e.kind === 'unsung').map(e => [e.id, e.t, !!e.old]), [['1', day, false]]);
    assert.equal(back.stats.unsungFalls, 1);
    assert.deepEqual(migrateState(JSON.parse(JSON.stringify(back)), game.now + 2000).chronicle.filter(e => e.kind === 'unsung').length, 1, 'once');
    const times = back.chronicle.filter(e => !e.old).map(e => e.t);
    assert.deepEqual(times, [...times].sort((a, b) => a - b), 'in its place by its day');
});
