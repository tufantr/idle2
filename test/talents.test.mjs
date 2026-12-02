// The War Tree (DESIGN §3.33): Combat's levels go on past 99, each a talent point; three trees of seven rows, a row
// opening with five more points in its tree, a talent once one joined to it from above is full; unlearning for essence, more
// each time. The talents' stats reach the hero as a perk's do, their rules bite in the fight (never the clan boss's),
// and saves keep only a tree a hero could have learned.
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { Game } from '../src/game.js';
import { rng, seededRandom } from '../src/core/rng.js';
import { migrateState } from '../src/core/state.js';
import { BALANCE, enemyDamage, enemyForStage, goldForKill } from '../src/core/formulas.js';
import { BASE, isFocused } from '../src/core/modifiers.js';
import { levelForXp, combatLevelForXp, xpForCombatLevel, COMBAT_XP_CAP, XP_FOR_MAX_LEVEL, MAX_COMBAT_LEVEL } from '../src/core/xp.js';
import { TREES, TALENTS, ROWS, ROW_POINTS, RESPEC, RELENTLESS, SECOND_WIND_MS, TALENT_POINTS_MAX, WAR_XP_SHARE, talentById, rowOpensAt, talentFx, respecPrice, talentParents } from '../src/data/talents.js';
import { warLevel, talentPoints, talentsOpen, talentBoard, buildsOpen, buildNow, buildNext, asBuild } from '../src/systems/talents.js';
import { grantXp } from '../src/systems/progress.js';
import { spawnEnemy, playerAttack, enemyAttack, onEnemyDeath, onBossTimeout, tickCombat } from '../src/systems/combat.js';
import { seen } from '../src/systems/disclosure.js';
import { SPRITES } from '../src/data/sprites.js';

const T0 = 1_760_000_000_000;

/** A hero at combat level `level` (past 99 for points), with gear, fighting at stage 121. */
function hero(level = 106) {
    rng.setSource(seededRandom(3));
    const game = new Game(null, T0);
    const s = game.state;
    s.skills.combat.xp = xpForCombatLevel(level);
    s.equipped.Weapon = { id: 900, type: 'Weapon', tier: 7, atk: 5000, def: 0, affixes: [], upgrade: 0 };
    s.equipped.Body = { id: 901, type: 'Body', tier: 7, atk: 0, def: 3000, affixes: [], upgrade: 0 };
    Object.assign(s.combat, { bestStage: 400, maxStage: 121, stage: 121, mode: 'stages' });
    game.recompute();
    return game;
}

/** The hero with these talents learned (straight into the save, as if learned in order). */
function withTalents(game, ranks) {
    game.state.talents.ranks = { ...ranks };
    game.recompute();
    return game;
}

/** rng fixed at `v`: no randomness in a swing (float(0.9, 1.1) is 1 at 0.5), and chance(p) is v < p. */
const fixed = v => rng.setSource(() => v);

test('Combat goes on past 99 on the same table, a talent point each level; the other skills stop as before', () => {
    const game = hero(99);
    const s = game.state;
    assert.equal(warLevel(s), 0);
    assert.equal(talentsOpen(s), false);
    game.drainEvents();
    // past 99 a share of the XP counts (WAR_XP_SHARE): the same table, at the pace the owner was shown
    const from = s.skills.combat.xp;
    grantXp(game, 'combat', 1000);
    assert.equal(s.skills.combat.xp, from + 1000 * WAR_XP_SHARE);
    grantXp(game, 'combat', (xpForCombatLevel(101) - s.skills.combat.xp) / WAR_XP_SHARE + 5);
    const points = game.drainEvents().filter(e => e.type === 'talentPoint');
    assert.deepEqual(points.map(e => [e.level, e.points]), [[101, 2]]);
    assert.equal(warLevel(s), 2);
    assert.equal(levelForXp(s.skills.combat.xp), 99, 'every formula still sees 99');
    assert.equal(game.derived.combatLevel, 99);
    // the old cap is level 106: seven points at once for a capped hero
    assert.equal(combatLevelForXp(2 * XP_FOR_MAX_LEVEL), 106);
    // the climb goes on to the level that fills the tree, no further
    grantXp(game, 'combat', 1e15);
    assert.equal(s.skills.combat.xp, COMBAT_XP_CAP);
    assert.equal(combatLevelForXp(COMBAT_XP_CAP), MAX_COMBAT_LEVEL);
    assert.equal(warLevel(s), TALENT_POINTS_MAX);
    grantXp(game, 'mining', 1e15);
    assert.equal(s.skills.mining.xp, 2 * XP_FOR_MAX_LEVEL);
    // and the tree opens as a piece of the screen once Combat passes 99
    game.tick(T0 + 1000);
    assert.equal(seen(s, 'talents'), true);
    assert.equal(seen(hero(99).state, 'talents'), false);
});

test('learning: a point a rank, rows open five points at a time, a talent that needs another once that one is full', () => {
    const game = hero(106);
    const s = game.state;
    assert.equal(talentPoints(s), 7);
    const atk = game.derived.atk;
    assert.equal(game.learnTalent('sharpened_edge'), true);
    assert.ok(Math.abs(game.derived.atk / atk - 1.01) < 0.002, 'its stat at once');
    assert.equal(game.learnTalent('opening_blow'), false, 'row 2 waits for five in Blade');
    assert.match(game.drainEvents().find(e => e.type === 'error').text, /row/);
    for (let i = 0; i < 4; i++) game.learnTalent('sharpened_edge');
    assert.equal(game.learnTalent('sharpened_edge'), false, 'full');
    assert.equal(game.learnTalent('opening_blow'), true);
    assert.equal(game.learnTalent('opening_blow'), true);
    assert.equal(talentPoints(s), 0);
    assert.equal(game.learnTalent('precision'), false, 'no points');
    // Execute hangs from Opening Blow and needs it full (and its row ten points)
    s.skills.combat.xp = xpForCombatLevel(120);
    assert.equal(talentPoints(s), 14);
    for (let i = 0; i < 3; i++) game.learnTalent('keen_eye');
    assert.equal(game.learnTalent('execute'), false);
    assert.match(game.drainEvents().filter(e => e.type === 'error').pop().text, /above it/);
    game.learnTalent('opening_blow');
    assert.equal(game.learnTalent('execute'), true);
    assert.equal(game.derived.talents.execute, 0.02);
    assert.equal(game.derived.talents.openingBlow, 3);
    assert.equal(game.learnTalent('nonsense'), false);
});

test('unlearning gives every point back, for essence, more each time', () => {
    const game = withTalents(hero(106), { patient_hunter: 5, scavenger: 2 });
    const s = game.state;
    assert.equal(respecPrice(s), RESPEC.essence);
    s.resources.essence = RESPEC.essence - 1;
    assert.equal(game.unlearnTalents(), false);
    assert.equal(s.talents.ranks.patient_hunter, 5);
    s.resources.essence = 1e6;
    assert.equal(game.unlearnTalents(), true);
    assert.deepEqual(s.talents.ranks, {});
    assert.equal(talentPoints(s), 7);
    assert.equal(s.resources.essence, 1e6 - RESPEC.essence);
    assert.equal(respecPrice(s), Math.round(RESPEC.essence * RESPEC.growth));
    assert.equal(game.unlearnTalents(), false, 'nothing to unlearn');
    assert.equal(game.derived.talents.patientMs, undefined);
});

test('saves keep a tree a hero could have learned, and only as many points as his levels past 99', () => {
    const game = hero(106);
    const save = () => JSON.parse(game.serialize(T0));
    const raw = save();
    raw.talents = { ranks: { patient_hunter: 5, scavenger: 9, nonsense: 2, treasure_sense: '1.8' }, respecs: '3' };
    const s = migrateState(raw, T0);
    const one = state => ({ ranks: state.talents.ranks, respecs: state.talents.respecs });   // (his own build: the second has its test below)
    // scavenger at its most (5): 11 points spent, 7 earned: all unlearned
    assert.deepEqual(one(s), { ranks: {}, respecs: 3 });
    raw.talents = { ranks: { patient_hunter: 5, scavenger: 1, treasure_sense: '1.8' } };
    assert.deepEqual(one(migrateState(raw, T0)), { ranks: { patient_hunter: 5, scavenger: 1, treasure_sense: 1 }, respecs: 0 });
    // a row before its points, or a talent before the one it needs is full: unlearned
    raw.skills.combat.xp = xpForCombatLevel(150);
    raw.talents = { ranks: { patient_hunter: 5, second_chance: 1 } };
    assert.deepEqual(migrateState(raw, T0).talents.ranks, {});
    raw.talents = { ranks: { patient_hunter: 4, scavenger: 5, treasure_sense: 1, second_chance: 1 } };
    assert.deepEqual(migrateState(raw, T0).talents.ranks, {});
    raw.talents = { ranks: { patient_hunter: 5, scavenger: 5, second_chance: 2 } };
    assert.deepEqual(migrateState(raw, T0).talents.ranks, { patient_hunter: 5, scavenger: 5, second_chance: 2 });
    // XP past the top comes down to it; odd values and old saves
    raw.skills.combat.xp = 1e300;
    assert.equal(migrateState(raw, T0).skills.combat.xp, COMBAT_XP_CAP);
    for (const t of [null, 7, 'x', [], { ranks: [1, 2] }]) {
        const r = save();
        r.talents = t;
        assert.deepEqual(one(migrateState(r, T0)), { ranks: {}, respecs: 0 });
    }
    const old = save();
    delete old.talents;
    assert.deepEqual(one(migrateState(old, T0)), { ranks: {}, respecs: 0 });
    // the fight's own counters come back in range
    const fight = save();
    Object.assign(fight.combat, { swings: 77, vengeance: 'yes', cleaveCarry: 1e9, secondWindAt: T0 + 1e9, relentless: { stage: 130, ms: 1e9 } });
    const c = migrateState(fight, T0).combat;
    assert.deepEqual([c.swings, c.vengeance, c.cleaveCarry, c.secondWindAt, c.relentless], [9, false, 0, T0, { stage: 130, ms: RELENTLESS.maxMs }]);
});

test("Blade's rules: Opening Blow, Giant Slayer and Weak Spot on a boss, Execute, Deathblow, Cleave, Flurry and Berserker", () => {
    const game = withTalents(hero(150), { opening_blow: 3, execute: 3, giant_slayer: 5, deathblow: 1, cleave: 3, berserker: 2 });
    const s = game.state;
    const c = s.combat;
    fixed(0.5);   // no crits, no spread
    const d = game.derived;
    // a boss: the first swing ×3, every swing +10% (Giant Slayer)
    Object.assign(c, { stage: 130, active: true, hp: d.maxHp });
    spawnEnemy(game);
    c.enemy.hp = c.enemy.maxHp = 1e15;
    const first = playerAttack(game);
    const second = playerAttack(game);
    assert.equal(first, Math.round(d.atk * 3 * 1.1));
    assert.equal(second, Math.round(d.atk * 1.1));
    // Deathblow: the tenth swing (two were above) deals double
    const swings = [];
    for (let i = 0; i < 8; i++) swings.push(playerAttack(game));
    assert.deepEqual(swings.map(x => x === second * 2), [false, false, false, false, false, false, false, true]);
    // Execute: a boss left at 6% of its health or less falls
    game.drainEvents();
    c.enemy.hp = Math.round(c.enemy.maxHp * 0.06) + Math.round(d.atk * 1.1) - 10;
    playerAttack(game);
    const hit = game.drainEvents().find(e => e.type === 'hit');
    assert.equal(hit.executed, true);
    assert.equal(c.stage, 131, 'the boss fell: he moved on');
    // Cleave: a killing blow's spare damage lands on the next monster, never felling it
    spawnEnemy(game);
    c.enemy.hp = 100;
    const next = c.enemy;
    playerAttack(game);
    assert.notEqual(c.enemy, next);
    const fresh = c.enemy.maxHp;
    assert.equal(c.enemy.hp, Math.max(1, fresh - Math.floor((Math.round(d.atk) - 100) * 0.6)));
    // Berserker: under half his health, +20%
    spawnEnemy(game);
    c.enemy.hp = c.enemy.maxHp = 1e15;
    c.hp = d.maxHp * 0.4;
    c.swings = 0;
    assert.equal(playerAttack(game), Math.round(d.atk * 1.2));
    // Flurry and Weak Spot: a critical swing readies the next one sooner, and on a boss hits harder
    withTalents(game, { keen_eye: 5, precision: 5, flurry: 3, weak_spot: 3, sharpened_edge: 5 });
    fixed(0);   // every chance comes true: a critical hit
    Object.assign(c, { stage: 130, hp: game.derived.maxHp });
    spawnEnemy(game);
    c.enemy.opened = true;
    c.enemy.hp = c.enemy.maxHp = 1e15;
    c.playerTimer = 0;
    const crit = playerAttack(game);
    assert.equal(crit, Math.round(game.derived.atk * game.derived.critDmg * 1.12 * 0.9));   // (the swing's spread at its low end)
    assert.equal(c.playerTimer, 0.25 * game.derived.attackInterval);
});

test("Bulwark's rules: Fortress, Brace and Unbreakable lessen a blow, Second Wind keeps him up once a minute, Riposte and Vengeance answer a dodge", () => {
    const game = withTalents(hero(150), { light_feet: 5, fortress: 5, brace: 3, unbreakable: 1, second_wind: 1, riposte: 3, vengeance: 2, hamstring: 3, rally: 3 });
    const s = game.state;
    const c = s.combat;
    const d = game.derived;
    fixed(0.5);   // nothing is dodged (5%), no spread
    Object.assign(c, { stage: 121, active: true, hp: d.maxHp });
    spawnEnemy(game);
    // a blow of 40% of his health: -15% (Fortress), then -20% (Brace: still over 30% of his health)
    const big = d.maxHp * 0.4;
    const hit = n => { c.hp = d.maxHp; c.enemy.atk = n; return enemyAttack(game); };
    // (find the attack that deals half his health through his defence: enemyDamage is monotone)
    let lo = 1, hi = 1e15;
    while (hi - lo > 1) { const mid = (lo + hi) / 2; if (enemyDamage(mid, d.def) < big) lo = mid; else hi = mid; }
    const raw = enemyDamage(hi, d.def);
    assert.equal(hit(hi), Math.max(1, Math.round(raw * 0.85 * 0.8)));
    // a blow of three times his health: no more than a third of it (Unbreakable)
    lo = 1; hi = 1e18;
    while (hi - lo > 1) { const mid = (lo + hi) / 2; if (enemyDamage(mid, d.def) < d.maxHp * 3) lo = mid; else hi = mid; }
    assert.equal(hit(hi), Math.round(d.maxHp / 3));
    // Second Wind: a felling blow leaves him standing at 1, once a minute
    game.drainEvents();
    c.hp = 10;
    c.enemy.atk = hi;
    enemyAttack(game);
    assert.equal(game.drainEvents().some(e => e.type === 'secondWind'), true);
    assert.ok(c.hp >= 1 && c.active);
    c.hp = 10;
    enemyAttack(game);
    assert.equal(game.drainEvents().some(e => e.type === 'death'), true, 'not twice in a minute');
    game.now += SECOND_WIND_MS;
    Object.assign(c, { active: true, recovering: false, hp: 10 });
    spawnEnemy(game);
    c.enemy.atk = hi;
    enemyAttack(game);
    assert.equal(game.drainEvents().some(e => e.type === 'secondWind'), true, 'a minute later, again');
    // Hamstring: a boss swings 15% slower
    c.stage = 130;
    spawnEnemy(game);
    assert.equal(c.enemy.interval, Math.round(enemyForStage(130).interval * 1.15));
    // a dodge: Riposte strikes back with a whole swing, and Vengeance readies the next for +50%
    fixed(0);   // every chance comes true: a dodge (and a crit, which a riposte never is)
    c.enemy.hp = c.enemy.maxHp = 1e15;
    game.drainEvents();
    enemyAttack(game);
    const riposte = game.drainEvents().find(e => e.type === 'hit' && e.riposte);
    assert.equal(riposte.dmg, Math.round(d.atk * 0.9));   // (the spread at its low end)
    assert.equal(c.vengeance, true);
    fixed(0.5);
    c.enemy.opened = true;
    assert.equal(playerAttack(game), Math.round(d.atk * 1.5));
    assert.equal(c.vengeance, false);
    // Rally: a kill heals 3% of his health (not in Fasting)
    c.stage = 121;
    spawnEnemy(game);
    c.hp = d.maxHp / 2;
    onEnemyDeath(game);
    assert.equal(c.hp, d.maxHp / 2 + d.maxHp * 0.03);
    s.trials.active = ['fasting'];
    game.recompute();
    c.hp = game.derived.maxHp / 2;
    onEnemyDeath(game);
    assert.equal(c.hp, game.derived.maxHp / 2);
});

test('Glass Hero still falls to the first blow: no Second Wind, Fortress or Unbreakable under it', () => {
    const game = withTalents(hero(150), { fortress: 5, brace: 3, unbreakable: 1, second_wind: 1 });
    const c = game.state.combat;
    game.state.trials.active = ['glass'];
    game.recompute();
    fixed(0.99);
    Object.assign(c, { stage: 121, active: true, hp: game.derived.maxHp });
    spawnEnemy(game);
    c.enemy.atk = 1;
    game.drainEvents();
    enemyAttack(game);
    assert.equal(game.drainEvents().some(e => e.type === 'death'), true);
});

test("Hunt's rules: the boss's clock, the regroup, Relentless, Bounty, Essence Drinker and Lord's Due", () => {
    const game = withTalents(hero(160), { patient_hunter: 5, second_chance: 2, scavenger: 5, treasure_sense: 5, essence_drinker: 3, gilded_eye: 3, long_draught: 3, lords_due: 3, bounty: 5, relentless: 1 });
    const s = game.state;
    const c = s.combat;
    fixed(0.99);
    // Patient Hunter: +5 s on a stage boss's clock; a Trial's share of it after (Swift Bosses: a tenth)
    Object.assign(c, { stage: 130, active: true, farmMode: false });
    spawnEnemy(game);
    assert.equal(c.bossTimeLeft, BALANCE.combat.bossTimeMs + 5000);
    s.trials.active = ['swift_bosses'];
    game.recompute();
    spawnEnemy(game);
    assert.equal(c.bossTimeLeft, (BALANCE.combat.bossTimeMs + 5000) * 0.1);
    s.trials.active = null;
    game.recompute();
    // a boss holds out: no regroup with Second Chance's both ranks, and Relentless gives its next try 2 s more, up to 10
    spawnEnemy(game);
    onBossTimeout(game);
    assert.equal(c.regroupLeft, 0);
    assert.equal(c.stage, 129);
    c.stage = 130;
    spawnEnemy(game);
    assert.equal(c.bossTimeLeft, BALANCE.combat.bossTimeMs + 5000 + RELENTLESS.stepMs);
    for (let i = 0; i < 9; i++) { onBossTimeout(game); c.stage = 130; spawnEnemy(game); }
    assert.equal(c.bossTimeLeft, BALANCE.combat.bossTimeMs + 5000 + RELENTLESS.maxMs);
    // Bounty: the boss's first fall pays +100% gold (and XP); its fall ends Relentless's extra
    const gold = s.gold;
    c.maxStage = 130;
    onEnemyDeath(game);
    assert.equal(s.gold - gold, goldForKill(enemyForStage(130), game.derived.goldMult) * 2);
    assert.equal(c.relentless, null);
    // the stats: gold, drops, gilded monsters, the potion's dose
    assert.ok(Math.abs(game.derived.goldMult - (1 + 0.25)) < 1e-9 || game.derived.goldMult >= 1.25);
    assert.equal(talentFx(s).essence, 0.45);
    // Lord's Due: a Lord's first fall leaves a second piece (at rank 3, half the time)
    fixed(0.4);
    Object.assign(c, { stage: 200, maxStage: 200, lordsBeaten: 0 });
    spawnEnemy(game);
    assert.equal(c.enemy.lord, true);
    game.drainEvents();
    onEnemyDeath(game);
    const lordPieces = game.drainEvents().filter(e => e.type === 'itemDropped' && e.lord);
    assert.equal(lordPieces.length, 2);
});

test("Veteran's Focus brings Focus sooner, and Lifeblood raises lifesteal's ceiling", () => {
    const game = withTalents(hero(160), { patient_hunter: 5, scavenger: 5, treasure_sense: 5, gilded_eye: 3, long_draught: 3, lords_due: 3, veterans_focus: 3, thick_skin: 5, iron_hide: 5, lifeblood: 2 });
    const s = game.state;
    s.meta.lastInputAt = T0;
    assert.equal(isFocused(s, T0 + 15000), true);
    assert.equal(isFocused(withTalents(hero(160), {}).state, T0 + 59000), false);
    // a second of fighting fills lifesteal's room at 4% of his health, not 3%
    const c = s.combat;
    Object.assign(c, { stage: 121, active: true, hp: game.derived.maxHp, lifestealRoom: 0 });
    spawnEnemy(game);
    c.enemy.atk = 0; c.enemy.interval = 1e9; c.playerTimer = -1e9;
    tickCombat(game, 1000);
    assert.ok(Math.abs(c.lifestealRoom - game.derived.maxHp * (BASE.lifestealPerSecond + 0.01)) < 1);
});

test("the clan boss's fight leaves the talents' rules out, as the server reckons it", () => {
    const game = withTalents(hero(150), { opening_blow: 3, sharpened_edge: 5, deathblow: 1, savage_blows: 5, giant_slayer: 5 });
    game.state.combat.mode = 'clan';
    game.recompute();
    assert.deepEqual(game.derived.talents, {});
    game.state.combat.mode = 'stages';
    game.recompute();
    assert.equal(game.derived.talents.openingBlow, 3);
});

test('the War Tree data hangs together: three trees of seven rows, every row reachable, a capstone each', () => {
    const ids = new Set();
    for (const tree of TREES) {
        const ts = TALENTS.filter(t => t.tree === tree.id);
        const cells = new Set();
        for (const t of ts) {
            assert.ok(!ids.has(t.id), t.id); ids.add(t.id);
            assert.match(t.id, /^[a-z_]+$/);
            assert.ok(t.row >= 1 && t.row <= ROWS && t.col >= 1 && t.col <= 3 && t.max >= 1 && t.max <= 5, t.id);
            assert.ok(!cells.has(`${t.row}:${t.col}`), `${t.id} shares its cell`); cells.add(`${t.row}:${t.col}`);
            assert.ok(SPRITES[t.icon], `${t.id}: ${t.icon}`);
            for (let r = 1; r <= t.max; r++) assert.ok(typeof t.text(r) === 'string' && t.text(r).length > 5, `${t.id} ${r}`);
            for (const values of Object.values(t.fx || {})) assert.equal(values.length, t.max, t.id);
        }
        for (let row = 2; row <= ROWS; row++) {
            const below = ts.filter(t => t.row < row).reduce((n, t) => n + t.max, 0);
            assert.ok(below >= rowOpensAt(row), `${tree.id} row ${row}`);
        }
        const caps = ts.filter(t => t.row === ROWS);
        assert.equal(caps.length, 1, tree.id);
        assert.equal(caps[0].max, 1);
        assert.equal(rowOpensAt(ROWS) + 1, ROW_POINTS * 6 + 1);
    }
    assert.equal(TALENT_POINTS_MAX, TALENTS.reduce((n, t) => n + t.max, 0));
    assert.equal(MAX_COMBAT_LEVEL, 99 + TALENT_POINTS_MAX);
});

test("the bridges (the owner, 2 November 2026): every talent below the first row hangs from one above it, no two cross, and all but a dead end lead to the capstone", () => {
    for (const tree of TREES) {
        const ts = TALENTS.filter(t => t.tree === tree.id);
        const cap = ts.find(t => t.row === ROWS);
        const lines = [];
        for (const t of ts) {
            const parents = talentParents(t);
            assert.ok(!(t.needs && t.from), `${t.id}: needs or from, not both`);
            assert.equal(parents.length > 0, t.row > 1, `${t.id} ${t.row === 1 ? 'tops its tree' : 'hangs from nothing'}`);
            for (const id of parents) {
                const from = talentById(id);
                assert.ok(from && from.tree === t.tree && from.row < t.row, `${t.id} from ${id}`);
                // straight down past no talent, or one row down to the next column
                if (from.col === t.col) assert.ok(!ts.some(o => o.col === t.col && o.row > from.row && o.row < t.row), `${id} to ${t.id} runs through a talent`);
                else assert.ok(t.row === from.row + 1 && Math.abs(t.col - from.col) === 1, `${id} to ${t.id}: too long a slant`);
                lines.push({ name: `${id} to ${t.id}`, a: [from.col, from.row], b: [t.col, t.row] });
            }
        }
        const side = (p, q, r) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]));
        const same = (p, q) => p[0] === q[0] && p[1] === q[1];
        for (const [i, l] of lines.entries()) for (const m of lines.slice(i + 1)) {
            if (same(l.a, m.a) || same(l.a, m.b) || same(l.b, m.a) || same(l.b, m.b)) continue;
            const crosses = side(l.a, l.b, m.a) !== side(l.a, l.b, m.b) && side(m.a, m.b, l.a) !== side(m.a, m.b, l.b);
            assert.ok(!crosses, `${l.name} crosses ${m.name}`);
        }
        const children = id => ts.filter(t => talentParents(t).includes(id));
        const reaches = t => t === cap || children(t.id).some(reaches);
        const deadEnds = ts.filter(t => t !== cap && !children(t.id).length);
        assert.ok(deadEnds.length <= 1, `${tree.id}: dead ends ${deadEnds.map(t => t.id)}`);
        for (const t of ts) if (!deadEnds.includes(t) && !children(t.id).every(c => deadEnds.includes(c))) assert.ok(reaches(t), `${t.id} leads to no capstone`);
    }
});

test('a talent opens once one joined to it from above is full, either of two will do, and a tree learned before the bridges stays', () => {
    const game = hero(130);
    for (let i = 0; i < 5; i++) game.learnTalent('sharpened_edge');
    assert.equal(game.learnTalent('precision'), false, 'its row is open, but nothing leads to it');
    assert.match(game.drainEvents().filter(e => e.type === 'error').pop().text, /joined to it from above/);
    for (let i = 0; i < 4; i++) game.learnTalent('keen_eye');
    assert.equal(game.learnTalent('precision'), false, 'Keen Eye at 4 of 5 is not full');
    game.learnTalent('keen_eye');
    assert.equal(game.learnTalent('precision'), true);
    assert.equal(game.learnTalent('cleave'), false, 'neither Opening Blow nor Precision is full');
    for (let i = 0; i < 4; i++) game.learnTalent('precision');
    assert.equal(game.learnTalent('cleave'), true, 'Cleave hangs from Opening Blow or Precision: Precision will do');
    // an old save: Precision with nothing above it keeps its rank and may go on
    const raw = JSON.parse(hero(130).serialize(T0));
    raw.talents = { ranks: { sharpened_edge: 5, precision: 1 } };
    const old = new Game(raw, T0);
    assert.deepEqual(old.state.talents.ranks, { sharpened_edge: 5, precision: 1 });
    assert.equal(old.learnTalent('precision'), true);
});

test('with every bridge asking for a full talent, a capstone is still the 31st point in its tree', () => {
    const r = (id, n) => Array(n).fill(id);
    const builds = {
        deathblow: [...r('sharpened_edge', 5), ...r('keen_eye', 5), ...r('opening_blow', 3), ...r('execute', 3), 'cleave', ...r('weak_spot', 3), ...r('giant_slayer', 5), ...r('savage_blows', 5), 'deathblow'],
        unbreakable: [...r('thick_skin', 5), ...r('iron_hide', 5), ...r('brace', 3), 'second_wind', ...r('lifeblood', 2), ...r('hamstring', 3), 'light_feet', ...r('stalwart', 5), ...r('fortress', 5), 'unbreakable'],
        relentless: [...r('patient_hunter', 5), ...r('scavenger', 5), ...r('treasure_sense', 5), ...r('essence_drinker', 2), ...r('second_chance', 2), ...r('long_draught', 3), ...r('veterans_focus', 3), ...r('bounty', 5), 'relentless']
    };
    for (const [capstone, build] of Object.entries(builds)) {
        const game = hero(130);
        assert.equal(build.length, 31);
        for (const [i, id] of build.entries()) assert.equal(game.learnTalent(id), true, `${capstone}: point ${i + 1}, ${id}`);
        assert.equal(game.state.talents.ranks[capstone], 1);
    }
});

test('Unlearn all is pressed only with the essence for it', async () => {
    const { renderPerksModal } = await import('../src/ui/render.js');
    const game = hero(140);
    game.state.seen.talents = true;
    const button = () => renderPerksModal(game, { view: 'talents', pick: null, tree: null }).match(/<button class="mini-btn war-unlearn"[^>]*>/)?.[0];
    assert.equal(button(), undefined, 'nothing learned, nothing to unlearn');
    game.learnTalent('sharpened_edge');
    game.state.resources.essence = RESPEC.essence - 1;
    assert.match(button(), /disabled/);
    game.state.resources.essence = RESPEC.essence;
    assert.doesNotMatch(button(), /disabled/);
});

test("the tree's bridges are drawn: one line for each, crossed once the talent above is full", async () => {
    const { renderPerksModal } = await import('../src/ui/render.js');
    const game = hero(140);
    game.state.seen.talents = true;   // (the tree shows once its disclosure has opened)
    const drawn = () => [...renderPerksModal(game, { view: 'talents', pick: null, tree: null }).matchAll(/<line class="bridge( on)?" x1="([\d.]+)" y1="([\d.]+)" x2="([\d.]+)" y2="([\d.]+)"\/>/g)];
    const wanted = TALENTS.flatMap(t => talentParents(t).map(id => { const f = talentById(id); return `${f.col - 0.5},${f.row - 0.5},${t.col - 0.5},${t.row - 0.5}`; })).sort();
    assert.deepEqual(drawn().map(m => m.slice(2, 6).join(',')).sort(), wanted);
    for (let i = 0; i < 4; i++) game.learnTalent('sharpened_edge');
    assert.equal(drawn().filter(m => m[1]).length, 0, 'four of five crosses nothing');
    game.learnTalent('sharpened_edge');
    assert.equal(drawn().filter(m => m[1]).length, 1, 'full: the bridge to Opening Blow');
    for (let i = 0; i < 3; i++) game.learnTalent('opening_blow');
    assert.equal(drawn().filter(m => m[1]).length, 3, 'and on to Execute and Cleave');
});

test("the sidebar's Combat badge counts the levels past 99, with the bar to the next (the owner's report: 106 showed as 99)", async () => {
    const { renderNav } = await import('../src/ui/render.js');
    const game = hero(106);
    game.state.skills.combat.xp = (xpForCombatLevel(106) + xpForCombatLevel(107)) / 2;
    const badge = renderNav(game, { tab: 'combat', fresh: new Set() }).match(/id="nav-combat"[^]*?<\/button>/)[0];
    assert.match(badge, /<span class="nav-level" title="[^"]+ XP"><span class="sr-only">, level <\/span>106<\/span>/, 'a level, said in words too');
    assert.match(badge, /class="nav-xp" style="--p:5\d\.\d%"/, 'its bar half way to 107');
    const mining = renderNav(game, { tab: 'combat', fresh: new Set() }).match(/id="nav-mining"[^]*?<\/button>/)?.[0] || '';
    if (mining) assert.doesNotMatch(mining, />1\d\d</, "the other skills stop at 99");
    game.state.skills.combat.xp = xpForCombatLevel(MAX_COMBAT_LEVEL);
    assert.match(renderNav(game, { tab: 'combat', fresh: new Set() }), new RegExp(`class="nav-level max" title="Max level"><span class="sr-only">, level </span>${MAX_COMBAT_LEVEL}<`));
});

/** A hero at a boss's clock wall at stage 150: its monsters fall in about five swings, the boss (seven times their health) holds out. */
function atTheClock(ranks = {}) {
    const game = withTalents(hero(106), ranks);
    const s = game.state;
    Object.assign(s.combat, { bestStage: 150, maxStage: 150, stage: 149, active: true, mode: 'stages', regroupLeft: 0 });
    s.settings.autoSalvage = 'off';
    s.equipped.Body.def = 1e8;   // (no blow there fells him: the wall is the boss's clock)
    const target = enemyForStage(149).maxHp / 4.5;   // a swing's worth
    for (let i = 0; i < 4; i++) {
        const perSwing = game.derived.atk * (1 + game.derived.critChance * (game.derived.critDmg - 1));
        s.equipped.Weapon.atk = Math.max(1, (s.equipped.Weapon.atk + 5) * target / perSwing - 5);
        game.recompute();
    }
    spawnEnemy(game);
    return game;
}

/** An hour of that wall: the gold and combat XP earned, and how often the boss held out. */
function anHour(game) {
    const s = game.state;
    const gold = s.gold, xp = s.skills.combat.xp, held = s.stats.bossEscapes;
    for (let t = 1; t <= 3600; t++) game.tick(T0 + t * 1000);
    return { gold: s.gold - gold, xp: s.skills.combat.xp - xp, held: s.stats.bossEscapes - held, best: s.combat.bestStage };
}

test('Second Chance pays the farming it skips at once: the same gold an hour at a boss\'s clock wall, the tries far more often', () => {
    rng.setSource(seededRandom(8));
    const plain = anHour(atTheClock({ patient_hunter: 5 }));
    rng.setSource(seededRandom(8));
    const chance = anHour(atTheClock({ patient_hunter: 5, second_chance: 2 }));
    assert.equal(plain.best, 150, 'the boss never falls: a clock wall');
    assert.equal(chance.best, 150);
    assert.ok(chance.held >= 2 * plain.held, `tried ${chance.held} times against ${plain.held}`);
    assert.ok(chance.gold >= 0.85 * plain.gold && chance.gold <= 1.35 * plain.gold, `gold ${chance.gold} against ${plain.gold} (tries ${chance.held}, ${plain.held})`);
    assert.ok(chance.xp >= 0.85 * plain.xp, `combat XP ${chance.xp} against ${plain.xp}`);
    // the old rule, with nothing paid: the talent cost most of the wall's gold (research loop 032: 0.29 of it)
    BALANCE.combat.secondChancePay = 0;
    try {
        rng.setSource(seededRandom(8));
        const old = anHour(atTheClock({ patient_hunter: 5, second_chance: 2 }));
        assert.ok(old.gold < 0.5 * plain.gold, `the old rule: gold ${old.gold} against ${plain.gold}`);
    } finally {
        BALANCE.combat.secondChancePay = 1;
    }
});

test('Second Chance\'s payout: the cut time\'s farming at the game\'s own payout, a third of it at rank 2 for a 30 s try', async () => {
    const { regroupPayout } = await import('../src/systems/combat.js');
    const game = atTheClock({ patient_hunter: 5, second_chance: 2 });
    const s = game.state;
    const d = game.derived;
    s.combat.stage = 150;
    spawnEnemy(game);
    const tryMs = s.combat.enemy.timeLimit;
    assert.equal(tryMs, BALANCE.combat.bossTimeMs + 5000, 'Patient Hunter\'s 5 s on the clock');
    const pay = regroupPayout(s, d, 149, 60000, tryMs);
    const e = enemyForStage(149);
    const perSwing = d.atk * (1 + d.critChance * (d.critDmg - 1));
    const killMs = Math.ceil(e.maxHp / perSwing) * d.attackInterval;
    assert.ok(Math.abs(pay.kills - 60000 * tryMs / (tryMs + 60000) / killMs) < 1e-9);
    assert.ok(pay.gold >= Math.floor(pay.kills * goldForKill(e, d.goldMult)), 'at its monsters\' gold (and a gilded one now and then)');
    const gold = s.gold;
    game.drainEvents();
    onBossTimeout(game);
    assert.equal(s.combat.regroupLeft, 0, 'tried again at once');
    assert.equal(s.combat.stage, 149);
    assert.equal(s.gold - gold, pay.gold, 'paid on the spot');
    const ev = game.drainEvents().find(x => x.type === 'bossTimeout');
    assert.equal(ev.paid, pay.gold);
    assert.equal(ev.regroupMs, 0);
    assert.match(s.log.at(-1).text, /tried again at once; its farming is paid at once/);
    // rank 1: half the regroup farmed, the other half paid
    withTalents(game, { patient_hunter: 5, second_chance: 1 });
    s.combat.stage = 150;
    spawnEnemy(game);
    const before = s.gold;
    onBossTimeout(game);
    assert.equal(s.combat.regroupLeft, 30000);
    assert.equal(s.gold - before, regroupPayout(s, game.derived, 149, 30000, tryMs).gold);
    // and without the talent nothing is paid, as before
    withTalents(game, { patient_hunter: 5 });
    s.combat.stage = 150;
    spawnEnemy(game);
    const was = s.gold;
    onBossTimeout(game);
    assert.equal(s.gold, was);
    assert.equal(s.combat.regroupLeft, BALANCE.combat.regroupMs);
});

// ---------- Berserker (the player's report D5, November 2026): his health, or a boss's clock ----------

/** A hero with these talents at the boss of stage 130, unkillable: `fight(ms)` steps until its clock ends, and gives what each swing dealt. */
function bossFight(ranks, { seed = 7, step = 100 } = {}) {
    const game = withTalents(hero(150), ranks);
    rng.setSource(seededRandom(seed));
    const c = game.state.combat;
    Object.assign(c, { stage: 130, active: true, hp: game.derived.maxHp });
    spawnEnemy(game);
    const boss = c.enemy;
    boss.hp = boss.maxHp = 1e18;
    boss.atk = 1;   // (it must not fell him: the fight is its whole clock)
    let now = T0;
    const dealt = [];
    for (let guard = 0; c.enemy === boss && guard < 100000; guard++) {
        now += step;
        game.now = now;
        tickCombat(game, step);
        for (const ev of game.drainEvents()) if (ev.type === 'hit') dealt.push(ev.dmg);
    }
    assert.notEqual(c.enemy, boss, 'its clock ran out');
    return dealt;
}
const sum = xs => xs.reduce((a, b) => a + b, 0);

test("Berserker counts under half his health or once a boss's clock is under its mark, one bonus however many hold", () => {
    const share = BALANCE.combat.berserkerClock;
    assert.ok(share > 0 && share < 1, 'on by default');
    const game = withTalents(hero(150), { berserker: 2 });
    const c = game.state.combat;
    const d = game.derived;
    fixed(0.5);   // no crits, no spread
    Object.assign(c, { stage: 130, active: true, hp: d.maxHp });
    spawnEnemy(game);
    const clock = BALANCE.combat.bossTimeMs;
    assert.equal(c.bossTimeLeft, clock);
    const swing = () => { c.enemy.hp = c.enemy.maxHp = 1e15; return playerAttack(game); };
    const plain = Math.round(d.atk);
    const raging = Math.round(d.atk * 1.2);
    assert.equal(swing(), plain, 'a fresh clock, full health: nothing');
    c.bossTimeLeft = clock * share + 1;
    assert.equal(swing(), plain, 'a moment over the mark');
    c.bossTimeLeft = clock * share;
    assert.equal(swing(), raging, 'at the mark: +20%');
    c.bossTimeLeft = 1000;
    assert.equal(swing(), raging);
    c.hp = d.maxHp * 0.4;
    assert.equal(swing(), raging, 'under half his health as well: still the one bonus');
    c.bossTimeLeft = clock;
    assert.equal(swing(), raging, 'under half his health alone, as ever');
    c.hp = d.maxHp;
    // a boss's own clock: more time from Patient Hunter (or a Trial's less) moves the mark with it
    c.enemy.timeLimit = 40000;
    c.bossTimeLeft = 40000 * share - 1;
    assert.equal(swing(), raging);
    c.bossTimeLeft = 40000 * share + 1;
    assert.equal(swing(), plain);
    // a monster that isn't a boss has no clock
    c.stage = 131;
    spawnEnemy(game);
    assert.ok(!c.enemy.boss);
    assert.equal(c.bossTimeLeft, 0);
    assert.equal(swing(), plain, 'no boss, no clock');
    // the first rank: +10%
    withTalents(game, { berserker: 1 });
    fixed(0.5);
    c.stage = 130;
    spawnEnemy(game);
    c.bossTimeLeft = 1000;
    assert.equal(swing(), Math.round(game.derived.atk * 1.1));
});

test("a dungeon's boss counts for Berserker's clock; the Titan's minute and the clan's fight don't", () => {
    const game = withTalents(hero(150), { berserker: 2 });
    const c = game.state.combat;
    fixed(0.5);
    c.hp = game.derived.maxHp;
    const atk = Math.round(game.derived.atk);
    const raging = Math.round(game.derived.atk * 1.2);
    const onClock = (enemy, left) => { c.enemy = { name: 'x', stage: 130, atk: 1, interval: 2000, hp: 1e15, maxHp: 1e15, boss: true, ...enemy }; c.bossTimeLeft = left; return playerAttack(game); };
    c.active = true;
    c.mode = 'dungeon';
    assert.equal(onClock({ timeLimit: 60000 }, 60000 * BALANCE.combat.berserkerClock + 1), atk);
    assert.equal(onClock({ timeLimit: 60000 }, 60000 * BALANCE.combat.berserkerClock), raging, "a dungeon boss's clock counts");
    c.mode = 'titan';
    assert.equal(onClock({ titan: true, timeLimit: 60000 }, 1000), atk, "the Titan's minute doesn't: the race is scored by its damage");
    c.hp = game.derived.maxHp * 0.4;
    assert.equal(onClock({ titan: true, timeLimit: 60000 }, 50000), raging, 'though under half his health it counts there as ever');
    c.hp = game.derived.maxHp;
    // the clan's boss: the talents' rules stay out of its fight
    c.mode = 'clan';
    game.recompute();
    assert.equal(game.derived.talents.berserker, undefined);
    game.state.clanFight = { scale: 1 };
    assert.equal(onClock({ timeLimit: 60000 }, 1000), Math.round(game.derived.atk));
    c.mode = 'stages';
    game.recompute();
});

test("Berserker's mark on the clock is exact in a step of any length, and only a hero who has it is touched", () => {
    const fine = bossFight({ berserker: 2 });
    const long = bossFight({ berserker: 2 }, { step: 7000 });
    assert.deepEqual(long, fine, 'the same swings, the mark inside a 7 s step or not');
    const without = bossFight({});
    assert.ok(fine.length === without.length);
    // up to the mark as it was, past it +20%: over the clock +20% of the share past the mark
    const share = BALANCE.combat.berserkerClock;
    const expected = 1 + 0.2 * share;
    assert.ok(Math.abs(sum(fine) / sum(without) - expected) < 0.02, `${(sum(fine) / sum(without)).toFixed(3)} of the damage over the clock, about ${expected}`);
    const before = Math.floor(fine.length * (1 - share)) - 1;
    assert.equal(sum(fine.slice(0, before)), sum(without.slice(0, before)), 'the swings before the mark as they were');
    assert.ok(sum(fine.slice(before + 2)) > sum(without.slice(before + 2)) * 1.15, 'the swings past it harder');
});

test('with BALANCE.combat.berserkerClock at 0 Berserker is the old rule: nothing changes but the words', () => {
    const was = BALANCE.combat.berserkerClock;
    try {
        BALANCE.combat.berserkerClock = 0;
        assert.deepEqual(bossFight({ berserker: 2 }), bossFight({}), 'at full health a whole fight is swing for swing the same as without the talent');
        assert.equal(talentById('berserker').text(2), '+20% damage while under half his health');
        const game = withTalents(hero(150), { berserker: 2 });
        const c = game.state.combat;
        fixed(0.5);
        Object.assign(c, { stage: 130, active: true, hp: game.derived.maxHp });
        spawnEnemy(game);
        c.enemy.hp = c.enemy.maxHp = 1e15;
        c.bossTimeLeft = 1;
        assert.equal(playerAttack(game), Math.round(game.derived.atk), 'a clock nearly out: nothing');
        c.bossTimeLeft = -5;
        assert.equal(playerAttack(game), Math.round(game.derived.atk), 'not even past its end inside a step');
        c.hp = game.derived.maxHp * 0.4;
        assert.equal(playerAttack(game), Math.round(game.derived.atk * 1.2), 'under half his health it counts');
        // and a hero without the talent fights the same with the switch on or off
        BALANCE.combat.berserkerClock = 0.5;
        const on = bossFight({});
        BALANCE.combat.berserkerClock = 0;
        assert.deepEqual(bossFight({}), on);
    } finally {
        BALANCE.combat.berserkerClock = was;
    }
    assert.match(talentById('berserker').text(2), /boss's clock is under/);
});

// ---------- two builds (R28, Landing 6): from the second Ascension ----------

/** A hero at combat level `level` who has ascended `ascensions` times, half an hour into a run that may prestige. */
function ascended(level = 130, ascensions = 2) {
    const game = hero(level);
    const s = game.state;
    Object.assign(s.ascension, { count: ascensions, stars: 20 });
    Object.assign(s.prestige, { count: 60, tokens: 50_000, firstAt: T0 - 30 * 86_400_000, runStartedAt: T0 - 30 * 60_000 });
    s.unlocks.prestige = true;
    game.recompute();
    return game;
}

test('a second build opens with the second Ascension, with all his points again, learned and unlearned on its own', () => {
    const before = ascended(130, 1);
    assert.equal(buildsOpen(before.state), false);
    assert.equal(before.chooseBuild(1), false);
    assert.equal(before.learnTalent('thick_skin', 1), false, 'no second build to learn in yet');
    const game = ascended();
    const s = game.state;
    assert.equal(buildsOpen(s), true);
    assert.deepEqual([buildNow(s), buildNext(s)], [0, 0]);
    for (let i = 0; i < 5; i++) assert.ok(game.learnTalent('sharpened_edge'));
    const two = asBuild(s, 1);
    assert.deepEqual([talentPoints(s), talentPoints(two)], [26, 31], 'each build has every point');
    const atk = game.derived.atk, hp = game.derived.maxHp;
    for (let i = 0; i < 5; i++) assert.ok(game.learnTalent('thick_skin', 1));
    assert.equal(game.learnTalent('thick_skin', 1), false, 'full');
    assert.deepEqual([game.derived.atk, game.derived.maxHp], [atk, hp], 'the build set aside does nothing for him');
    assert.deepEqual([s.talents.ranks, s.talents.other], [{ sharpened_edge: 5 }, { thick_skin: 5 }]);
    assert.equal(talentBoard(asBuild(s, 1)).find(r => r.talent.id === 'thick_skin').block, 'full');
    // unlearning one leaves the other, and each costs more than the last
    s.resources.essence = 1e6;
    assert.equal(game.unlearnTalents(1), true);
    assert.deepEqual([s.talents.ranks, s.talents.other, s.talents.respecs, s.resources.essence], [{ sharpened_edge: 5 }, {}, 1, 1e6 - RESPEC.essence]);
    assert.equal(game.unlearnTalents(1), false, 'nothing to give back');
    assert.equal(respecPrice(s), Math.round(RESPEC.essence * RESPEC.growth));
});

test('the switch is free and comes with a prestige: by hand, into a Trial, by Auto, or an Ascension', () => {
    const game = ascended();
    const s = game.state;
    for (let i = 0; i < 5; i++) { game.learnTalent('sharpened_edge'); game.learnTalent('thick_skin', 1); }
    const hp = game.derived.maxHp;
    s.resources.essence = 77;
    assert.equal(game.chooseBuild(1), true);
    assert.deepEqual([buildNow(s), buildNext(s)], [0, 1]);
    assert.equal(game.derived.maxHp, hp, 'this run goes on as it was');
    assert.deepEqual(s.talents.ranks, { sharpened_edge: 5 });
    assert.equal(game.prestige(), true);
    assert.deepEqual([buildNow(s), buildNext(s), s.talents.ranks, s.talents.other], [1, 1, { thick_skin: 5 }, { sharpened_edge: 5 }]);
    assert.equal(s.resources.essence, 77, 'free');
    assert.ok(game.derived.maxHp > hp, 'Thick Skin works from the new run');
    // the next prestige keeps it, until another is picked; a change of mind before it changes nothing
    const later = () => { game.now += 3_600_000; s.combat.maxStage = 200; s.combat.stage = 200; };
    later(); game.prestige();
    assert.equal(buildNow(s), 1);
    game.chooseBuild(0); game.chooseBuild(1);
    later(); game.prestige();
    assert.equal(buildNow(s), 1);
    // into a Trial, and in an Ascension
    game.chooseBuild(0); later();
    assert.equal(game.startTrial('brutes'), true);
    assert.deepEqual([buildNow(s), s.talents.ranks], [0, { sharpened_edge: 5 }]);
    game.chooseBuild(1); later(); s.ascension.lastAt = 0;
    assert.equal(game.ascend(), true);
    assert.equal(buildNow(s), 1);
});

test('saves keep both builds, each one a hero could have learned, and an older page only sets the second aside', () => {
    const game = ascended();
    const s = game.state;
    for (let i = 0; i < 5; i++) { game.learnTalent('sharpened_edge'); game.learnTalent('thick_skin', 1); }
    game.chooseBuild(1);
    const load = data => migrateState(JSON.parse(JSON.stringify(data)), T0).talents;
    const kept = { ranks: { sharpened_edge: 5 }, respecs: 0, other: { thick_skin: 5 }, build: 0, swap: true };
    assert.deepEqual(load(s), kept);
    // a save from before them: one build
    const old = JSON.parse(JSON.stringify(s));
    old.talents = { ranks: { sharpened_edge: 5 }, respecs: 2 };
    delete old.meta.builds;
    assert.deepEqual(load(old), { ranks: { sharpened_edge: 5 }, respecs: 2, other: {}, build: 0, swap: false });
    // a page from before them loaded it and saved: `talents` and `meta.talents` anew, `meta.builds` as it was
    const through = JSON.parse(JSON.stringify(s));
    through.talents = { ranks: { sharpened_edge: 5, keen_eye: 1 }, respecs: 0 };
    through.meta.talents = { ranks: { sharpened_edge: 5, keen_eye: 1 }, respecs: 0 };
    assert.deepEqual(load(through), { ...kept, ranks: { sharpened_edge: 5, keen_eye: 1 } });
    // a second build no hero could have learned, or with more points than he has, goes back to its points
    const bad = JSON.parse(JSON.stringify(s));
    bad.talents.other = { unbreakable: 1 };
    assert.deepEqual(load(bad).other, {});
    bad.talents.other = Object.fromEntries(TALENTS.map(t => [t.id, t.max]));
    assert.deepEqual(load(bad).other, {});
});
