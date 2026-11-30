// The story (R33, data/story.js): the Lords' words on their first fall, the two acts, and the Chronicle that keeps them.
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { Game } from '../src/game.js';
import { onEnemyDeath } from '../src/systems/combat.js';
import { LORDS } from '../src/data/zones.js';
import { LORD_LINES, LORD_LINES_TO, SPEAKING_LORDS, ACTS, lordWords, storyWords } from '../src/data/story.js';
import { CHRONICLE_MAX, chronicleEntry, noteChronicle, rememberStory, trimChronicle } from '../src/systems/chronicle.js';
import { migrateState } from '../src/core/state.js';

const T0 = 1_700_000_000_000;

function heroAt(stage, best = stage) {
    const game = new Game(null, T0);
    game.enterCombat();
    Object.assign(game.state.combat, { stage, maxStage: stage, bestStage: best });
    game.state.combat.enemy = null;
    game.tick(T0 + 100);
    game.drainEvents();
    return game;
}
/** Fells what the hero fights (its whole pack at a pack's stage): the events it made. */
function fell(game) {
    const events = [];
    for (let i = 0; i < 12 && game.state.combat.enemy; i++) {
        const stage = game.state.combat.stage;
        game.state.combat.enemy.hp = 0;
        onEnemyDeath(game);
        events.push(...game.drainEvents());
        if (game.state.combat.stage !== stage) break;
    }
    return events;
}

test('fifteen Lords speak, one line each, from stage 200 to 1,600; from 1,700 they come round again', () => {
    assert.equal(SPEAKING_LORDS.length, 15);
    assert.equal(Object.keys(LORD_LINES).length, 15);
    assert.equal(LORD_LINES_TO, 1600);
    assert.deepEqual(SPEAKING_LORDS.map(w => w.stage), Array.from({ length: 15 }, (_, i) => LORDS.from + i * LORDS.every));
    assert.equal(new Set(SPEAKING_LORDS.map(w => w.lord)).size, 15, 'fifteen different Lords');
    for (const w of SPEAKING_LORDS) assert.ok(w.line.length > 10 && w.line.length <= 90, `${w.lord}'s line is short: ${w.line}`);
    assert.equal(lordWords(1700), null, 'the Flame Tyrant again: nothing new to say');
    assert.equal(lordWords(250), null);
    assert.equal(lordWords(100), null, 'the ten lands have no Lord');
    assert.equal(lordWords(200).lord, 'Flame Tyrant');
    assert.match(storyWords('I ruled the sky.'), /^“I ruled the sky\.”$/);
    assert.equal(storyWords('(It has no words.)'), 'It has no words.', 'a line told, not said, shows without quotes');
});

test("a Lord's first fall says its words before its due, once; the Chronicle keeps them", () => {
    const game = heroAt(200);
    const events = fell(game);
    const words = events.findIndex(e => e.type === 'lordFell');
    const due = events.findIndex(e => e.type === 'itemDropped' && e.lord);
    assert.ok(words >= 0, 'the Flame Tyrant speaks');
    assert.deepEqual(events[words], { type: 'lordFell', stage: 200, lord: 'Flame Tyrant', place: 'The Ember Pits', line: LORD_LINES['Flame Tyrant'] });
    if (due >= 0) assert.ok(words < due, 'the words come before the due');
    assert.deepEqual(game.state.chronicle.filter(e => e.kind === 'lord').map(e => e.id), ['Flame Tyrant']);
    // felled again in a later run: no words, no second entry
    Object.assign(game.state.combat, { stage: 200, maxStage: 200 });
    game.state.combat.enemy = null;
    game.tick(T0 + 200);
    game.drainEvents();
    assert.ok(!fell(game).some(e => e.type === 'lordFell'));
    assert.equal(game.state.chronicle.filter(e => e.kind === 'lord').length, 1);
    // the Lords of the second round have nothing new to say
    const deep = heroAt(1700);
    deep.state.combat.lordsBeaten = 1600;
    assert.ok(!fell(deep).some(e => e.type === 'lordFell'));
});

test('the acts: the first step past the ten lands, and past Pandemonium, where its card stands in for the land\'s', () => {
    const gate = heroAt(100);
    const first = fell(gate);
    assert.deepEqual(first.filter(e => e.type === 'act').map(e => [e.id, e.stage]), [['act1', 101]]);
    assert.ok(gate.state.chronicle.some(e => e.kind === 'act' && e.id === 'act1'));
    const bottom = heroAt(500);
    const below = fell(bottom);
    assert.deepEqual(below.filter(e => e.type === 'act').map(e => e.id), ['act2']);
    const land = below.find(e => e.type === 'zoneReached');
    assert.equal(land.zone, 'weeping-2');
    assert.equal(land.act, 'act2', "the land below carries its act: the act's card stands in for it");
    assert.ok(!bottom.state.chronicle.some(e => e.kind === 'zone' && e.id === 'weeping-2'), "a land's later round is not noted again");
    // a hero who has been further before: no act again
    const again = heroAt(100, 300);
    assert.ok(!fell(again).some(e => e.type === 'act'));
});

test('the Chronicle notes the climb\'s medals and each Ascension, and its cap keeps the story\'s turns', () => {
    const s = new Game(null, T0).state;
    assert.deepEqual(chronicleEntry(s, { type: 'achievement', id: 'deep_500' }), { kind: 'medal', id: 'deep_500' });
    assert.equal(chronicleEntry(s, { type: 'achievement', id: 'slayer_1' }), null, 'only the climb\'s medals');
    assert.deepEqual(chronicleEntry(s, { type: 'ascend', count: 2 }), { kind: 'ascension', id: '2' });
    assert.equal(chronicleEntry(s, { type: 'zoneReached', zone: 'weeping-3' }), null);
    assert.deepEqual(chronicleEntry(s, { type: 'zoneReached', zone: 'weeping' }), { kind: 'zone', id: 'weeping' });
    // full of lands: the start, the first prestige and the Lords stay; the oldest lands go
    s.chronicle = [{ t: T0, kind: 'start', id: '' }, { t: T0 + 1, kind: 'prestige', id: '1' }, { t: T0 + 2, kind: 'lord', id: 'Flame Tyrant' }];
    for (let i = 0; i < CHRONICLE_MAX; i++) s.chronicle.push({ t: T0 + 10 + i, kind: 'zone', id: `land${i}` });
    noteChronicle(s, { type: 'pet', pet: { id: 'fang' } }, T0 + 9999);
    assert.equal(s.chronicle.length, CHRONICLE_MAX);
    assert.deepEqual(s.chronicle.slice(0, 3).map(e => e.kind), ['start', 'prestige', 'lord']);
    assert.equal(s.chronicle.at(-1).id, 'fang');
    assert.ok(!s.chronicle.some(e => e.id === 'land0'), 'the oldest land went first');
    assert.equal(trimChronicle([{ t: 1, kind: 'zone', id: 'a' }]).length, 1);
    // a land's later rounds, noted before they were left out, go before any first
    const rounds = [{ t: T0, kind: 'start', id: '' }, { t: T0 + 1, kind: 'zone', id: 'goblin_woods' }];
    for (let i = 0; rounds.length < CHRONICLE_MAX + 2; i++) rounds.push({ t: T0 + 10 + i, kind: 'zone', id: `weeping-${2 + i}` });
    const cut = trimChronicle(rounds);
    assert.equal(cut.length, CHRONICLE_MAX);
    assert.ok(cut.some(e => e.id === 'goblin_woods'), 'the first land stays');
    assert.ok(!cut.some(e => e.id === 'weeping-2') && !cut.some(e => e.id === 'weeping-3'), 'the oldest rounds went');
});

test('a hero past Lords before the story was told remembers their words once, in a save that keeps them', () => {
    const fresh = new Game(null, T0);
    assert.ok(!fresh.state.chronicle.some(e => e.old), 'a new hero remembers nothing');
    const veteran = new Game(null, T0);
    Object.assign(veteran.state.combat, { bestStage: 1050, maxStage: 1050, lordsBeaten: 1000 });
    const loaded = migrateState(JSON.parse(veteran.serialize(T0)), T0 + 5);
    const old = loaded.chronicle.filter(e => e.old);
    assert.deepEqual(old.filter(e => e.kind === 'act').map(e => e.id), ['act1', 'act2']);
    assert.deepEqual(old.filter(e => e.kind === 'lord').map(e => e.id), SPEAKING_LORDS.filter(w => w.stage <= 1000).map(w => w.lord));
    // loaded again: nothing twice, and the mark kept
    const again = migrateState(JSON.parse(JSON.stringify(loaded)), T0 + 9);
    assert.equal(again.chronicle.filter(e => e.old).length, old.length);
    // the next Lord felled for real is dated, not remembered
    noteChronicle(again, { type: 'lordFell', stage: 1100 }, T0 + 50);
    assert.deepEqual(again.chronicle.at(-1), { t: T0 + 50, kind: 'lord', id: 'Iron Dragon' });
    // between the acts: the first only
    const mid = new Game(null, T0);
    Object.assign(mid.state.combat, { bestStage: 150, maxStage: 150, lordsBeaten: 0 });
    rememberStory(mid.state, T0);
    assert.deepEqual(mid.state.chronicle.filter(e => e.old).map(e => e.id), ['act1']);
    assert.ok(ACTS.every(a => a.line.length <= 90));
});

test("a Lord felled while away says its words when the player is back, and is noted once", () => {
    const game = new Game(null, T0);
    game.state.prestige.tokens = 1e12;     // strong enough to walk through the Ember Pits
    game.recompute();
    game.enterCombat();
    Object.assign(game.state.combat, { stage: 195, maxStage: 195, bestStage: 195, lordsBeaten: 100 });
    game.state.combat.enemy = null;
    const saved = JSON.parse(game.serialize(T0));
    const later = T0 + 2 * 3600 * 1000;
    const back = new Game(saved, later);
    back.resumeFromSave(later);
    assert.ok(back.state.combat.bestStage > 200, `climbed to ${back.state.combat.bestStage}`);
    const told = back.drainEvents().filter(e => e.type === 'lordFell');
    assert.deepEqual(told.map(e => [e.lord, e.replayed]), [['Flame Tyrant', true]], 'its card, once the player is back');
    assert.equal(back.state.chronicle.filter(e => e.kind === 'lord' && e.id === 'Flame Tyrant').length, 1, 'noted once, when it fell');
    assert.ok(!back.state.chronicle.find(e => e.kind === 'lord').old, 'dated: it fell while away, not before the story');
});
