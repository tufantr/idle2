// The clan's life (R35, data/clanfeed.js): the moments an upload makes, from a member's numbers before and after it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { feedMoments, FEED_99S, FEED_KINDS } from '../src/data/clanfeed.js';
import { powerSummary } from '../src/core/power.js';
import { Game } from '../src/game.js';

const base = { bestStage: 140, skills99: ['mining'], pets: ['fang'], uniques: ['crystal_heart'], trialTiers: 4, ascensions: 0 };

test('an upload makes a line for each kind that moved, the hundred of the best stage among them', () => {
    assert.deepEqual(feedMoments(null, base), [], 'a first upload: nothing to compare with');
    assert.deepEqual(feedMoments(base, { ...base, bestStage: 199 }), [], 'the same hundred');
    assert.deepEqual(feedMoments(base, { ...base, bestStage: 205 }), [{ kind: 'stage', value: '200' }]);
    assert.deepEqual(feedMoments({ ...base, bestStage: 40 }, { ...base, bestStage: 99 }), [], 'no hundred yet');
    assert.deepEqual(feedMoments(base, { ...base, skills99: ['mining', 'cooking'] }), [{ kind: 'skill99', value: 'cooking' }]);
    assert.deepEqual(feedMoments(base, { ...base, pets: ['fang', 'pebble'] }), [{ kind: 'pet', value: 'pebble' }]);
    assert.deepEqual(feedMoments(base, { ...base, uniques: ['crystal_heart', 'goblin_crown'] }), [{ kind: 'unique', value: 'goblin_crown' }]);
    assert.deepEqual(feedMoments(base, { ...base, trialTiers: 6 }), [{ kind: 'trial', value: '6' }]);
    assert.deepEqual(feedMoments(base, { ...base, ascensions: 1 }), [{ kind: 'ascension', value: '1' }]);
    for (const m of feedMoments(base, { ...base, bestStage: 900, ascensions: 2 })) assert.ok(FEED_KINDS.includes(m.kind));
});

test('a member back after a month makes one line a kind, at most a few 99s, and nothing the numbers before never counted', () => {
    const month = { bestStage: 1450, skills99: ['mining', 'cooking', 'fishing', 'smithing', 'crafting', 'farming'], pets: ['fang', 'pebble', 'ember'],
        uniques: ['crystal_heart', 'goblin_crown', 'void_aegis'], trialTiers: 20, ascensions: 3 };
    const moments = feedMoments(base, month);
    assert.deepEqual(moments.filter(m => m.kind === 'stage'), [{ kind: 'stage', value: '1400' }], 'only the latest hundred');
    assert.equal(moments.filter(m => m.kind === 'skill99').length, FEED_99S);
    for (const kind of ['pet', 'unique', 'trial', 'ascension']) assert.equal(moments.filter(m => m.kind === kind).length, 1, kind);
    // numbers from an upload before the feed counted them: only the best stage can move
    const old = { bestStage: 140 };
    assert.deepEqual(feedMoments(old, month), [{ kind: 'stage', value: '1400' }]);
});

test("the server's numbers carry what the feed reads", () => {
    const game = new Game(null, 1_700_000_000_000);
    game.state.pets.fang = true;
    game.state.uniques.crystal_heart = true;
    game.state.stats.trialTiers = 3;
    const m = powerSummary(game.state, 1_700_000_000_000);
    assert.deepEqual([m.pets, m.uniques, m.trialTiers, m.ascensions, m.skills99], [['fang'], ['crystal_heart'], 3, 0, []]);
});

test("a hero's look for his clanmates' hall: his body, the cape he wears, his gear's tiers; drawn back the same", async () => {
    const { heroDoll } = await import('../src/core/power.js');
    const { dollSprite, heroLayers } = await import('../src/ui/sprites.js');
    const game = new Game(null, 1_700_000_000_000);
    const s = game.state;
    s.hero.look = 'raven';
    s.prestige.count = 12;
    s.equipped.Body = { id: 1, type: 'Body', tier: 4 };
    s.equipped.Weapon = { id: 2, type: 'Weapon', tier: 5, uniqueId: 'warlord_cleaver' };
    const doll = heroDoll(s);
    assert.deepEqual(doll, { look: 'raven', cape: '', prestiges: 12, gear: { Body: { tier: 4 }, Weapon: { tier: 5, uniqueId: 'warlord_cleaver' } } });
    // the hall draws the same layers as the hero's own sprite
    const drawn = dollSprite(doll, { scale: 1 });
    for (const key of heroLayers(s)) assert.ok(drawn.includes('spr'), key);
    assert.equal((drawn.match(/<i class="spr/g) || []).length, heroLayers(s).length);
    assert.equal(dollSprite(null), '');
    assert.equal(dollSprite({ look: 'x' }), '', 'not a doll');
});

test("the pet at his side goes with him: the one picked, in gold if he is, and no pet this game doesn't know", async () => {
    const { heroDoll } = await import('../src/core/power.js');
    const { dollPet } = await import('../src/ui/sprites.js');
    const { renderClan } = await import('../src/ui/render.js');
    const game = new Game(null, 1_700_000_000_000);
    const s = game.state;
    assert.equal(heroDoll(s).pet, undefined, 'none found yet');
    assert.equal(dollPet(heroDoll(s)), '');
    s.pets = { fang: true, pebble: true };
    assert.equal(heroDoll(s).pet, 'fang', 'as in the fight: Fang unless another is picked');
    s.hero.pet = 'pebble';
    assert.deepEqual([heroDoll(s).pet, heroDoll(s).gilt], ['pebble', undefined]);
    s.gildedPets = { pebble: true };
    assert.equal(heroDoll(s).gilt, true);
    assert.match(dollPet(heroDoll(s)), /gilded-pet/);
    s.bossPets = { junior: true };
    s.hero.pet = 'junior';
    assert.match(dollPet(heroDoll(s)), /class="spr/);
    assert.equal(powerSummary(JSON.parse(JSON.stringify(s)), 1_700_000_000_000).doll.pet, 'junior', 'and the server takes him from the save');
    for (const pet of ['dragon', '<b>', null, 7, { id: 'fang' }, 'constructor']) assert.equal(dollPet({ ...heroDoll(s), pet }), '', String(pet));
    // in the hall: beside each who has one
    const doll = { look: 'raven', cape: '', prestiges: 3, gear: {} };
    const members = [{ userId: 1, username: 'A', you: true, doll: { ...doll, pet: 'fang', gilt: true } }, { userId: 2, username: 'B', doll }, { userId: 3, username: 'C', doll: { ...doll, pet: '"><img>' } }];
    const html = renderClan(game, { social: { loaded: true, clan: { id: 7, name: 'Wolves', tag: 'WLF' }, members, hall: { rooms: {}, stage: 0 } } }, { loggedIn: true });
    assert.equal((html.match(/class="hall-hero/g) || []).length, 3);
    assert.equal((html.match(/class="hall-pet"/g) || []).length, 1);
    assert.ok(!html.includes('<img>'));
    // the player in the middle, wherever they are on the list
    for (const n of [1, 2, 3, 4, 7, 20]) for (const me of [0, n - 1]) {
        const list = Array.from({ length: n }, (_, i) => ({ userId: i, username: `U${i}`, you: i === me, doll }));
        const row = renderClan(game, { social: { loaded: true, clan: { id: 7, name: 'Wolves', tag: 'WLF' }, members: list, hall: { rooms: {}, stage: 0 } } }, { loggedIn: true }).match(/class="hall-hero[^"]*"/g);
        assert.equal(row.length, n);
        assert.equal(row.findIndex(x => x.includes(' you')), Math.floor((n - 1) / 2), `${me} of ${n}`);
    }
});
