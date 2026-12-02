// Hunts on the bestiary (R34, systems/hunt.js; DESIGN §3.41): a kind's card sends the hero to the stage it stands on until its
// next star, and back to where he was climbing; a land's hunt takes its kinds in turn. Offline as online; no power in it.
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { Game } from '../src/game.js';
import { rng, seededRandom } from '../src/core/rng.js';
import { migrateState } from '../src/core/state.js';
import { BESTIARY, KILL_STARS, landById, landKnown, landOf, landsKnown } from '../src/data/bestiary.js';
import { enemyForStage } from '../src/core/formulas.js';
import { huntBlock, huntKind, huntMs, landPrey } from '../src/systems/hunt.js';
import { onEnemyDeath, spawnEnemy, onPlayerDeath, onBossTimeout } from '../src/systems/combat.js';
import { autoPrestigeIn } from '../src/systems/prestige.js';
import { applyOffline } from '../src/systems/offline.js';
import { enterDungeon } from '../src/systems/dungeon.js';

const T0 = 1_760_000_000_000;
const meadow = BESTIARY[0];

/** A strong hero fighting at stage 320 of a run whose best is 320 (ever: 900). */
function deep() {
    rng.setSource(seededRandom(5));
    const game = new Game(null, T0);
    const s = game.state;
    Object.assign(s.prestige, { count: 60, tokens: 5e7, firstAt: T0 - 1e9, runStartedAt: T0 - 3_600_000 });
    Object.assign(s.unlocks, { prestige: true, achievements: true });
    Object.assign(s.combat, { bestStage: 900, maxStage: 320, stage: 320, farmMode: false });
    game.recompute();
    game.enterCombat();
    spawnEnemy(game);
    game.drainEvents();
    return game;
}
/** The monster in front of him falls. */
const fell = game => { onEnemyDeath(game); return game.drainEvents(); };

test('every kind of the ladder can be hunted where it stands; a dungeon\'s is met there', () => {
    for (const g of BESTIARY.filter(g => g.kind !== 'dungeon')) for (const m of g.monsters) {
        assert.equal(huntKind(m.name).at, m.at);
        assert.equal(enemyForStage(m.at).baseName, m.name, m.name);
    }
    const game = deep();
    const dungeonKind = BESTIARY.find(g => g.kind === 'dungeon').monsters[0].name;
    assert.equal(huntBlock(game.state, dungeonKind), 'place');
    assert.equal(game.startHunt(dungeonKind), false);
    assert.equal(game.startHunt('Nobody'), false);
});

test('a hunt: to the kind\'s stage, staying until its next star, then back to the climb', () => {
    const game = deep();
    const s = game.state;
    const c = s.combat;
    const kind = meadow.monsters.find(m => !m.boss);
    s.stats.killsByMonster[kind.name] = 7;
    assert.ok(huntMs(s, game.derived, kind.name) > 0);
    assert.equal(game.startHunt(kind.name), true);
    assert.deepEqual(c.hunt, { name: kind.name, to: 10, back: 320, stay: false, land: null });
    assert.deepEqual([c.stage, c.farmMode, c.enemy.baseName, c.maxStage], [kind.at, true, kind.name, 320]);
    assert.equal(autoPrestigeIn({ ...s, settings: { ...s.settings, autoPrestige: true } }, game.now), null, 'Auto prestige waits meanwhile');
    game.drainEvents();
    assert.ok(!fell(game).some(e => e.type === 'hunted'));
    assert.equal(c.stage, kind.at, 'it stays');
    fell(game);
    const last = fell(game);
    assert.ok(last.some(e => e.type === 'bestiaryStar' && e.stars === 1));
    assert.deepEqual(last.filter(e => e.type === 'hunted').map(e => [e.name, e.next, e.stage]), [[kind.name, null, 320]]);
    assert.deepEqual([c.hunt, c.farmMode, c.stage, c.enemy.stage], [null, false, 320, 320]);
    // the next star is the next hunt's
    game.startHunt(kind.name);
    assert.equal(c.hunt.to, 100);
});

test('a hero who was staying on a stage goes back to staying on it; one hunt turned into another goes back to where the first began', () => {
    const game = deep();
    const c = game.state.combat;
    game.setStage(250); game.setFarmMode(true);
    const [a, b] = meadow.monsters.filter(m => !m.boss);
    game.startHunt(a.name);
    game.startHunt(b.name);
    assert.deepEqual([c.hunt.name, c.hunt.back, c.hunt.stay, c.stage], [b.name, 250, true, b.at]);
    assert.equal(game.stopHunt(), true);
    assert.deepEqual([c.hunt, c.stage, c.farmMode, c.enemy.stage], [null, 250, true, 250]);
    assert.equal(game.stopHunt(), false);
});

test('a land\'s hunt takes its kinds in the order they are met, each to its last star, its boss too', () => {
    const game = deep();
    const s = game.state;
    const c = s.combat;
    for (const m of meadow.monsters) s.stats.killsByMonster[m.name] = 999;
    s.stats.killsByMonster[meadow.monsters[1].name] = 1000;   // this one has its three
    const order = meadow.monsters.filter(m => m !== meadow.monsters[1]).sort((x, y) => x.at - y.at).map(m => m.name);
    assert.deepEqual(landPrey(s, meadow.id).map(m => m.name), order);
    assert.equal(game.startLandHunt(meadow.id), true);
    const met = [];
    for (let i = 0; i < order.length; i++) { met.push(c.enemy.baseName); fell(game); }
    assert.deepEqual(met, order);
    assert.deepEqual([c.hunt, c.stage], [null, 320]);
    assert.ok(meadow.monsters.every(m => s.stats.killsByMonster[m.name] >= 1000));
    assert.equal(game.startLandHunt(meadow.id), false, 'nothing left to hunt');
});

test('only what this run has reached, and a boss it has beaten; not from another fight', () => {
    const game = deep();
    const s = game.state;
    const strata = BESTIARY.filter(g => g.kind === 'stratum');
    const far = strata.find(g => g.from > 320);
    assert.equal(huntBlock(s, far.monsters[0].name), 'far');
    s.combat.maxStage = 30;
    const boss30 = BESTIARY[2].monsters.find(m => m.boss);
    assert.equal(huntBlock(s, boss30.name), 'far', 'the boss of the stage he stands at, not beaten yet');
    s.combat.maxStage = 31;
    assert.equal(huntBlock(s, boss30.name), null);
    s.combat.mode = 'dungeon';
    assert.equal(huntBlock(s, boss30.name), 'busy');
    s.combat.mode = 'stages';
    assert.equal(huntBlock(s, boss30.name, { ...game.derived, atk: 1 }), 'weak', 'one that takes him longer than a boss\'s clock');
    s.stats.killsByMonster[boss30.name] = 1000;
    assert.equal(huntBlock(s, boss30.name), 'done');
});

test('a fall, a boss that holds out, a prestige and a stage picked by hand each end it', () => {
    const start = () => { const g = deep(); g.startHunt(meadow.monsters[0].name); g.drainEvents(); return g; };
    let game = start();
    game.state.combat.hp = 0; onPlayerDeath(game);
    assert.deepEqual([game.state.combat.hunt, game.state.combat.farmMode], [null, false]);
    assert.ok(game.state.combat.stage > 300, 'he falls back from the climb he left, not from the meadow');
    let said = game.drainEvents();
    assert.ok(said.some(e => e.type === 'huntOff'));
    assert.equal(said.find(e => e.type === 'death').stage, meadow.monsters[0].at, 'and it is told where he fell, not where he goes back to');
    assert.match(game.state.log.at(-1).text, /defeated at stage 1, hunting\. Back to stage 31/);
    game = deep();
    const boss = BESTIARY[4].monsters.find(m => m.boss);
    game.startHunt(boss.name); onBossTimeout(game);
    assert.deepEqual([game.state.combat.hunt, game.state.combat.stage, game.state.combat.regroupLeft], [null, 320, 0]);
    game = start();
    assert.equal(game.prestige(), true);
    assert.deepEqual([game.state.combat.hunt, game.state.combat.farmMode], [null, false]);
    game = start();
    game.setStage(200);
    assert.deepEqual([game.state.combat.hunt, game.state.combat.farmMode, game.state.combat.stage], [null, false, 200]);
    game = start();
    game.travel(101);
    assert.deepEqual([game.state.combat.hunt, game.state.combat.stage], [null, 101]);
    game = start();
    game.setFarmMode(true);
    assert.deepEqual([game.state.combat.hunt, game.state.combat.farmMode], [null, true]);
});

test('a Travel refused in the middle of another fight leaves the hunt as it is', () => {
    const game = deep();
    game.startHunt(meadow.monsters[0].name);
    const hunt = { ...game.state.combat.hunt };
    game.startClanFight({ week: '2026-W49', hp: 1e9, maxHp: 1e9 });
    game.drainEvents();
    assert.equal(game.travel(200), false);
    assert.equal(game.setStage(200), false);
    assert.deepEqual([game.state.combat.hunt, game.state.combat.farmMode], [hunt, true]);
});

test('a hunt that went through a page running the older game is his only while he still stands where it took him', () => {
    const game = deep();
    const s = game.state;
    const kind = meadow.monsters[0];
    s.stats.killsByMonster[kind.name] = 40;
    game.startHunt(kind.name);
    const older = change => { const raw = JSON.parse(game.serialize(T0)); change(raw.combat, raw); const c = migrateState(raw, T0).combat; return [c.hunt?.name || null, c.stage, c.farmMode]; };
    assert.deepEqual(older(() => {}), [kind.name, kind.at, true], 'untouched, it goes on');
    assert.deepEqual(older((c, raw) => { raw.stats.killsByMonster[kind.name] = 120; }), [null, 320, false], 'its star won there: back to the climb');
    assert.deepEqual(older(c => { c.maxStage = 250; c.stage = 230; c.farmMode = false; }), [null, 230, false], 'prestiged there, or climbing again: where he is');
    assert.deepEqual(older(c => { c.stage = 200; c.farmMode = true; }), [null, 200, true], 'staying on another stage there: he stays on it');
});

test('the welcome-back counts the climb, not the way to a hunt and home', () => {
    const away = (start, hours) => {
        const game = deep();
        game.state.combat.farmMode = false;
        start(game);
        game.state.combat.stallMs = 0;
        const top = game.state.combat.maxStage;
        const back = new Game(JSON.parse(game.serialize(T0)), T0);
        back.state.settings.autoPrestige = false;
        return { summary: applyOffline(back, T0 + hours * 3_600_000), climbed: back.state.combat.maxStage - top, hunting: !!back.state.combat.hunt };
    };
    const kind = meadow.monsters[0];
    const done = away(g => { g.state.stats.killsByMonster[kind.name] = 95; g.startHunt(kind.name); }, 0.1);
    assert.equal(done.hunting, false);
    assert.ok(done.summary.stages <= Math.max(0, done.climbed), `${done.summary.stages} stages gained, ${done.climbed} climbed`);
    const still = away(g => { g.startLandHunt(BESTIARY[0].id); }, 0.1);
    if (still.hunting) assert.equal(still.summary.stages, 0, 'still hunting: he has climbed nothing');
});

test('saves keep a hunt that can go on, and it goes on while the player is away', () => {
    const game = deep();
    const s = game.state;
    const kind = meadow.monsters[0];
    s.stats.killsByMonster[kind.name] = 40;
    game.startHunt(kind.name);
    const load = data => migrateState(JSON.parse(JSON.stringify(data)), T0).combat;
    assert.deepEqual(load(s).hunt, s.combat.hunt);
    for (const bad of [{ ...s.combat.hunt, name: 'Nobody' }, { ...s.combat.hunt, to: 55 }, { ...s.combat.hunt, back: 0 }, 'x', { ...s.combat.hunt, to: 10 }]) {
        const raw = JSON.parse(JSON.stringify(s));
        raw.combat.hunt = bad;
        const c = load(raw);
        assert.deepEqual([c.hunt, c.farmMode], [null, false]);
    }
    const back = new Game(JSON.parse(game.serialize(T0)), T0);
    applyOffline(back, T0 + 2 * 3_600_000);
    assert.ok(back.state.stats.killsByMonster[kind.name] >= 100);
    assert.equal(back.state.combat.hunt, null);
    assert.ok(back.state.combat.stage > 100 && !back.state.combat.farmMode, 'and then back to the climb');
});

// ---------- a land known (R34, P-044): its painting behind his portrait ----------

test('a land is known with every kind of it at its last star: said once, as the last one falls', () => {
    const game = deep();
    const s = game.state;
    const kills = s.stats.killsByMonster;
    const [last, ...rest] = meadow.monsters.filter(m => !m.boss).concat(meadow.monsters.filter(m => m.boss));
    for (const m of rest) kills[m.name] = KILL_STARS.at(-1);
    kills[last.name] = KILL_STARS.at(-1) - 1;
    assert.equal(landKnown(kills, 'meadow'), false);
    assert.equal(game.setHeroLand('meadow'), false);
    game.startHunt(last.name); game.drainEvents();
    const events = fell(game);
    assert.deepEqual(events.filter(e => e.type === 'landKnown').map(e => e.id), ['meadow']);
    assert.deepEqual(landsKnown(kills).map(g => g.id), ['meadow']);
    assert.ok(!fell(game).some(e => e.type === 'landKnown'));
    assert.deepEqual([landOf(last.name), landById('meadow')], [meadow, meadow]);
});

test('his portrait stands in a land he knows, and a save keeps only one he does', () => {
    const game = deep();
    const s = game.state;
    const dungeon = BESTIARY.find(g => g.kind === 'dungeon');
    for (const m of dungeon.monsters) s.stats.killsByMonster[m.name] = 1200;
    assert.equal(landKnown(s.stats.killsByMonster, dungeon.id), dungeon.monsters.length > 0);
    assert.equal(game.setHeroLand(dungeon.id), true);
    const atk = game.derived.atk;
    assert.equal(migrateState(JSON.parse(JSON.stringify(s)), T0).hero.land, dungeon.id);
    s.stats.killsByMonster[dungeon.monsters[0].name] = 999;
    assert.equal(migrateState(JSON.parse(JSON.stringify(s)), T0).hero.land, '');
    assert.equal(game.setHeroLand(''), true);
    assert.equal(game.derived.atk, atk, 'a look, no power');
});
