// Collections without power (R34, Landing 6; DESIGN §3.41): the dungeons' companions, the skill pets' gilded forms, the capes' trim
// and the medals' next rung. None of it changes a number of his.
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { Game } from '../src/game.js';
import { rng, seededRandom } from '../src/core/rng.js';
import { migrateState } from '../src/core/state.js';
import { powerSummary } from '../src/core/power.js';
import { xpForLevel } from '../src/core/xp.js';
import { DUNGEONS } from '../src/data/dungeons.js';
import { SPRITES } from '../src/data/sprites.js';
import { PETS, BOSS_PETS, BOSS_PET_HOURS, GILDED_PET_ODDS, petChance, petById, petHeld, petSprite, petsHeld, petToFind, petToGild, companionPet } from '../src/data/pets.js';
import { rollPet, rollBossPet } from '../src/systems/progress.js';
import { completion } from '../src/systems/completion.js';

const T0 = 1_760_000_000_000;
const fresh = () => { rng.setSource(seededRandom(11)); return new Game(null, T0); };
/** The share of `n` tries in which `fn` found something. */
const rate = (n, fn) => { let hits = 0; for (let i = 0; i < n; i++) if (fn()) hits++; return hits / n; };
/** Every number of the hero's that a find could move. */
const numbers = game => { game.recompute(); const { talents, records, ...d } = game.derived; return JSON.stringify(d); };

test('each dungeon has a companion of its own: a small one of its boss, by a name no other pet has', () => {
    assert.deepEqual(BOSS_PETS.map(p => p.dungeon).sort(), DUNGEONS.map(d => d.id).sort());
    for (const p of BOSS_PETS) {
        assert.equal(p.boss, DUNGEONS.find(d => d.id === p.dungeon).boss.name, p.id);
        assert.ok(SPRITES[petSprite(p.id)], p.id);
        assert.equal(petById(p.id), p);
    }
    const all = [...PETS, ...BOSS_PETS];
    assert.equal(new Set(all.map(p => p.id)).size, all.length);
    assert.equal(new Set(all.map(p => p.name)).size, all.length);
});

test('a clear brings the dungeon\'s companion about once in a hundred hours of it, however fast he clears it; once, and no power', () => {
    const game = fresh();
    const s = game.state;
    const before = numbers(game);
    const at = (ms, n) => rate(n, () => { const found = rollBossPet(game, 'goblin_warren', ms); s.bossPets = {}; return found; });
    const hour = 3_600_000;
    assert.ok(Math.abs(at(hour / 2, 40_000) * 2 * BOSS_PET_HOURS - 1) < 0.15, 'half-hour runs: 1 in 200');
    assert.ok(Math.abs(at(hour / 10, 120_000) * 10 * BOSS_PET_HOURS - 1) < 0.15, 'six-minute runs: 1 in 1,000');
    assert.equal(at(0, 100), 0);
    rng.setSource(() => 0);
    assert.equal(rollBossPet(game, 'goblin_warren', 1000).id, 'kinglet');
    assert.equal(rollBossPet(game, 'goblin_warren', 1000), null, 'once');
    assert.equal(numbers(game), before, 'a look only');
    const completionBefore = completion(new Game(null, T0).state).share;
    assert.equal(completion(s).share, completionBefore, 'no part of the completion figure');
    assert.equal(s.stats.petsFound, 0, 'nor of the pets\' medal');
    // at his side, in the clan's life, and in a save (also through a page that drops what it doesn't know)
    assert.deepEqual([companionPet(s), petHeld(s, 'kinglet'), petsHeld(s).map(p => p.id)], ['kinglet', true, ['kinglet']]);
    s.pets.fang = true;
    assert.equal(companionPet(s), 'fang');
    assert.equal(game.setCompanion('kinglet'), true);
    assert.equal(companionPet(s), 'kinglet');
    assert.equal(game.setCompanion('nibbles'), false, 'not his');
    assert.ok(powerSummary(JSON.parse(game.serialize(T0)), T0).pets.includes('kinglet'));
    const old = JSON.parse(game.serialize(T0));
    delete old.bossPets; delete old.gildedPets;
    const back = migrateState(old, T0);
    assert.deepEqual([back.bossPets, back.hero.pet], [{ kinglet: true }, 'kinglet']);
    const bad = JSON.parse(game.serialize(T0));
    Object.assign(bad, { bossPets: { nobody: 1 }, gildedPets: 'x' }); bad.meta.finds = null; bad.hero.pet = 'nibbles';
    const fixed = migrateState(bad, T0);
    assert.deepEqual([fixed.bossPets, fixed.gildedPets, fixed.hero.pet], [{}, {}, '']);
});

test('every clear counts, the first of a visit too: a hero who ends the dungeon after each one finds the companion as well', () => {
    const game = fresh();
    const s = game.state;
    Object.assign(s.combat, { bestStage: 400, maxStage: 400 });
    s.prestige.tokens = 1e9;
    game.recompute();
    assert.equal(game.enterDungeon('goblin_warren'), true);
    assert.equal(s.combat.dungeon.at, game.now, 'the run\'s start is noted as he goes in');
    rng.setSource(() => 0);
    for (let i = 0; i < 4000 && !s.dungeons.goblin_warren.clears; i++) game.tick(game.now + 250);
    assert.equal(s.dungeons.goblin_warren.clears, 1);
    assert.equal(s.bossPets.kinglet, true);
});

test('a gilded pet, a land known and a trimmed cape won while away have their cards when he is back', async () => {
    const { applyOffline } = await import('../src/systems/offline.js');
    const { TRIM_XP } = await import('../src/data/capes.js');
    const { BESTIARY } = await import('../src/data/bestiary.js');
    const game = fresh();
    const s = game.state;
    s.pets.pebble = true;
    s.skills.mining.xp = TRIM_XP - 5;
    game.startNodeAction('mining', 'copper_ore');
    for (const m of BESTIARY[0].monsters) s.stats.killsByMonster[m.name] = 1000;
    s.stats.killsByMonster[BESTIARY[0].monsters[0].name] = 999;
    s.meta.savedAt = T0;
    game.drainEvents();
    rng.setSource(() => 0);   // (the rare find at once)
    applyOffline(game, T0 + 3_600_000);
    const events = game.drainEvents().filter(e => e.replayed);
    assert.deepEqual(events.filter(e => e.type === 'petGilded').map(e => e.pet.id), ['pebble']);
    assert.deepEqual(events.filter(e => e.type === 'capeTrimmed').map(e => e.skill), ['mining']);
    assert.deepEqual(events.filter(e => e.type === 'landKnown'), [], 'nothing hunted, nothing known');
});

test('once every pet of a skill is found its work can turn up their gilded forms, ten times as rare, and no power', () => {
    const game = fresh();
    const s = game.state;
    s.skills.hunting.xp = xpForLevel(99);
    s.pets.scout = true;
    assert.deepEqual([petToFind(s, 'hunting').id, petToGild(s, 'hunting')], ['finn', null], 'Hunting has another pet to find first');
    s.pets.finn = true;
    game.recompute();
    const before = numbers(game);
    assert.deepEqual([petToFind(s, 'hunting'), petToGild(s, 'hunting').id], [null, 'scout']);
    const ms = 3_600_000;
    const p = petChance(ms, 99) / GILDED_PET_ODDS;
    const got = rate(200_000, () => { const found = rollPet(game, 'hunting', ms); s.gildedPets = {}; return found; });
    assert.ok(Math.abs(got / p - 1) < 0.1, `${got} against ${p}`);
    rng.setSource(() => 0);
    rollPet(game, 'hunting', 1000); rollPet(game, 'hunting', 1000);
    assert.deepEqual(s.gildedPets, { scout: true, finn: true });
    assert.equal(rollPet(game, 'hunting', 1000), null);
    assert.equal(numbers(game), before);
    assert.deepEqual(migrateState(JSON.parse(game.serialize(T0)), T0).gildedPets, { scout: true, finn: true });
});

test('a gilded pet can wear his plain coat again, and gold again: his look everywhere, kept in a save, of a gilded pet only', async () => {
    const { petGilt } = await import('../src/data/pets.js');
    const { petFigure } = await import('../src/ui/sprites.js');
    const { heroDoll } = await import('../src/core/power.js');
    const { renderHall } = await import('../src/ui/render.js');
    const game = fresh();
    const s = game.state;
    s.pets.fang = true; s.pets.pebble = true;
    s.gildedPets = { fang: true };
    game.setCompanion('fang');
    game.recompute();
    const before = numbers(game);
    const looks = () => [petGilt(s, 'fang'), /gilded-pet/.test(petFigure(s, 'fang')), heroDoll(s).gilt === true];
    assert.deepEqual(looks(), [true, true, true], 'gold once found, in the fight and in the hall');
    const coat = () => renderHall(game, { hallView: 'collection' }).match(/<button[^>]*class="pet-coat[^"]*"[^>]*>/g) || [];
    assert.equal(coat().length, 1, 'a coat to choose on the gilded pet\'s card only');
    assert.match(coat()[0], /id="pet-coat-fang"/, 'found again by its id after a re-render (main.js focusFinder), for the keyboard');
    assert.match(coat()[0], /class="pet-coat on".*aria-pressed="true"/);
    assert.match(coat()[0], /FI\.petCoat\('fang', false\)/);
    assert.equal(game.setPetCoat('fang', false), true);
    assert.deepEqual(looks(), [false, false, false], 'his plain coat, everywhere');
    assert.match(coat()[0], /class="pet-coat".*aria-pressed="false"/);
    assert.match(coat()[0], /FI\.petCoat\('fang', true\)/);
    assert.equal(numbers(game), before, 'a look only');
    assert.deepEqual(s.meta.plainPets, { fang: true }, 'in meta too');
    const saved = game.serialize(T0);
    const copy = () => JSON.parse(saved);
    assert.deepEqual(migrateState(copy(), T0).plainPets, { fang: true }, 'kept in a save');
    assert.equal(game.setPetCoat('fang', true), true);
    assert.deepEqual(looks(), [true, true, true], 'and gold again');
    assert.equal(s.meta.plainPets, undefined);
    assert.equal(game.setPetCoat('pebble', false), false, 'Pebble has no gilded coat to put by');
    assert.deepEqual(s.plainPets, {});
    // a page running the older game drops the key it doesn't know, never meta's: he stays in his plain coat
    const dropped = copy(); delete dropped.plainPets;
    assert.equal(petGilt(migrateState(dropped, T0), 'fang'), false);
    assert.deepEqual(migrateState(dropped, T0).meta.plainPets, { fang: true });
    const neither = copy(); delete neither.plainPets; delete neither.meta.plainPets;
    assert.ok(petGilt(migrateState(neither, T0), 'fang'), 'with neither, gilded as found');
    // a choice of a pet not gilded, or nonsense, loads as nothing
    for (const plainPets of [{ pebble: true, fang: 'yes', nobody: true }, 'x', null, ['fang']]) {
        const odd = copy(); delete odd.meta.plainPets; odd.plainPets = plainPets;
        assert.deepEqual(migrateState(odd, T0).plainPets, {}, JSON.stringify(plainPets));
        const meta = copy(); delete meta.plainPets; meta.meta.plainPets = plainPets;
        assert.deepEqual(migrateState(meta, T0).plainPets, {}, `meta: ${JSON.stringify(plainPets)}`);
    }
    const lost = copy(); lost.gildedPets = {}; lost.meta.finds = { bossPets: {}, gildedPets: {} };
    assert.deepEqual([migrateState(lost, T0).plainPets, migrateState(lost, T0).meta.plainPets], [{}, undefined], 'no coat to choose without the gilded form');
});

test('a skill trained to twice level 99\'s XP has its cape trimmed: said once, drawn over the cape, a look only', async () => {
    const { CAPES, TRIM_XP, capeTrimmed } = await import('../src/data/capes.js');
    const { XP_FOR_MAX_LEVEL } = await import('../src/core/xp.js');
    const { grantXp } = await import('../src/systems/progress.js');
    const { heroLayers } = await import('../src/ui/sprites.js');
    const { heroDoll } = await import('../src/core/power.js');
    assert.equal(TRIM_XP, 2 * XP_FOR_MAX_LEVEL, 'where a skill\'s XP stops (systems/progress.js)');
    const game = fresh();
    const s = game.state;
    s.skills.mining.xp = TRIM_XP - 50;
    s.hero.cape = 'mining';
    game.recompute();
    const before = numbers(game);
    assert.equal(capeTrimmed(s, 'mining'), false);
    assert.ok(!heroLayers(s).includes('hero/capes/trim'));
    grantXp(game, 'mining', 20);
    assert.ok(!game.drainEvents().some(e => e.type === 'capeTrimmed'));
    grantXp(game, 'mining', 1000);
    assert.deepEqual(game.drainEvents().filter(e => e.type === 'capeTrimmed').map(e => e.skill), ['mining']);
    grantXp(game, 'mining', 1000);
    assert.ok(!game.drainEvents().some(e => e.type === 'capeTrimmed'), 'once');
    assert.equal(s.skills.mining.xp, TRIM_XP);
    assert.equal(numbers(game), before);
    const layers = heroLayers(s);
    assert.deepEqual(layers.slice(0, 2), ['hero/capes/mining', 'hero/capes/trim'], 'over the cape, under everything else');
    assert.deepEqual([heroDoll(s).cape, heroDoll(s).trim], ['mining', true], 'a clanmate sees it');
    s.hero.cape = '';   // the rank's cloak has no trim
    assert.ok(!heroLayers(s).includes('hero/capes/trim') && heroDoll(s).trim === undefined);
    // every skill cape can be trimmed: Combat's XP goes on past it, for the War Tree
    for (const c of CAPES) { s.skills[c.skill].xp = TRIM_XP; assert.ok(capeTrimmed(s, c.skill), c.skill); }
    assert.equal(capeTrimmed(s, 'fest_midwinter'), false);
});

test('a ladder of medals shows those won and the next rung only; medals of other deeds stand on their own', async () => {
    const { ACHIEVEMENTS, medalShown } = await import('../src/data/achievements.js');
    const game = fresh();
    const s = game.state;
    const stages = ACHIEVEMENTS.filter(a => a.req.key === 'maxStage').sort((a, b) => a.req.value - b.req.value);
    const shown = () => stages.filter(a => medalShown(s, a)).map(a => a.id);
    assert.deepEqual(shown(), [stages[0].id]);
    for (const a of stages.slice(0, 4)) s.achievements[a.id] = T0;
    assert.deepEqual(shown(), stages.slice(0, 5).map(a => a.id));
    delete s.achievements[stages[1].id];   // one missed below (an old save): it is the next
    assert.deepEqual(shown(), [stages[0], stages[1], stages[2], stages[3]].map(a => a.id));
    for (const a of stages) s.achievements[a.id] = T0;
    assert.equal(shown().length, stages.length);
    // Hunting's two levels are a ladder; a skill's single medal shows from the start
    const ids = ['tracker', 'angler', 'excavator'];
    assert.deepEqual(ids.filter(id => medalShown(fresh().state, ACHIEVEMENTS.find(a => a.id === id))), ['tracker', 'excavator']);
    // nothing about winning one changes: a medal not shown is still won when its deed is done
    const deep = fresh();
    Object.assign(deep.state.combat, { bestStage: 600, maxStage: 600 }); deep.state.stats.maxStage = 600;
    deep.tick(T0 + 1000);
    assert.ok(['boss_1', 'deep_200', 'deep_500'].every(id => deep.state.achievements[id]));
});
