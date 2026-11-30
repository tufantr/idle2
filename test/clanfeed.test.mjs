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
