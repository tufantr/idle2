// A run at its wall (R31, systems/wall.js): the fight's dock offers a dungeon the hero clears, to a player without Auto.
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { Game } from '../src/game.js';
import { BALANCE } from '../src/core/formulas.js';
import { DUNGEONS } from '../src/data/dungeons.js';
import { atWall, dungeonAtWall } from '../src/systems/wall.js';
import { dungeonUnlocked, dungeonNow } from '../src/systems/dungeon.js';

const T0 = 1_700_000_000_000;
const WALL = BALANCE.prestige.readyStallMs;

/** A hero fighting at stage `stage`, his run stalled `stall` ms, `tokens` strong, `prestiges` behind him. */
function heroAtWall({ stage = 60, stall = WALL, tokens = 1e6, prestiges = 1 } = {}) {
    const game = new Game(null, T0);
    const s = game.state;
    s.prestige.tokens = tokens;
    s.prestige.count = prestiges;
    s.prestige.firstAt = T0;
    s.unlocks.dungeons = true;
    game.enterCombat();
    Object.assign(s.combat, { stage, maxStage: stage, bestStage: stage, stallMs: stall });
    game.recompute();
    return game;
}

test('at its wall, without Auto: the deepest dungeon he clears whose unique is not yet his', () => {
    const game = heroAtWall();
    const s = game.state;
    assert.ok(atWall(s));
    const open = DUNGEONS.filter(d => dungeonUnlocked(s, dungeonNow(s, d)));
    assert.ok(open.length >= 2, 'a few dungeons are open at stage 60');
    const offer = dungeonAtWall(s, game.derived, T0);
    assert.ok(offer, 'a dungeon is offered');
    assert.equal(offer.id, open.at(-1).id, 'the deepest open one, all of them cleared with ease');
    // its unique held at this tier (a copy in the bag): the next deepest whose unique isn't his
    s.inventory.push({ id: 999001, type: 'Weapon', uniqueId: offer.unique, uniqueTier: offer.tier || 1 });
    const next = dungeonAtWall(s, game.derived, T0);
    assert.ok(next && next.id !== offer.id, 'the next deepest');
    assert.equal(next.id, open.at(-2).id);
    // every unique held: the deepest again
    for (const d of open) s.inventory.push({ id: 999100 + open.indexOf(d), type: 'Weapon', uniqueId: dungeonNow(s, d).unique, uniqueTier: 1 });
    assert.equal(dungeonAtWall(s, game.derived, T0).id, open.at(-1).id);
});

test('no offer: before the wall, staying on a stage, out of the fight, with Auto earned, or no dungeon he clears', () => {
    assert.equal(dungeonAtWall(heroAtWall({ stall: WALL - 1000 }).state, heroAtWall({ stall: WALL - 1000 }).derived, T0), null, 'not yet at the wall');
    const farming = heroAtWall();
    farming.state.combat.farmMode = true;
    assert.equal(dungeonAtWall(farming.state, farming.derived, T0), null, 'staying on a stage on purpose');
    const auto = heroAtWall({ prestiges: BALANCE.prestige.autoAfter });
    assert.equal(dungeonAtWall(auto.state, auto.derived, T0), null, 'Auto earned: it prestiges a stalled run, and pays more');
    const weak = heroAtWall({ tokens: 0, stage: 60 });
    assert.equal(dungeonAtWall(weak.state, weak.derived, T0), null, 'no dungeon boss falls well inside its time');
    const locked = heroAtWall();
    locked.state.unlocks.dungeons = false;
    assert.equal(dungeonAtWall(locked.state, locked.derived, T0), null, 'the dungeons not open yet');
    const resting = heroAtWall();
    resting.state.combat.active = false;
    resting.state.combat.recovering = true;
    assert.ok(dungeonAtWall(resting.state, resting.derived, T0), 'resting after a fall at the wall: still there');
});
