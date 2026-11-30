// The "What's new" card (R13, the research loop's P-016; data/changes.js, systems/changes.js): once a release, after a new
// version, to a player who played before it, each line only if the player has met what it is about.
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { Game } from '../src/game.js';
import { migrateState } from '../src/core/state.js';
import { CHANGES, CHANGES_SHOWN_MAX, LATEST_CHANGES } from '../src/data/changes.js';
import { changesToTell, markChangesTold } from '../src/systems/changes.js';
import { UNLOCKS } from '../src/data/unlocks.js';
import { DISCLOSURES } from '../src/systems/disclosure.js';
import { FEATURES } from '../src/ui/features.js';
import { renderWhatsNew } from '../src/ui/render.js';

const T = Date.UTC(2026, 11, 2, 9);

test('a new game has been told every release: no card', () => {
    const game = new Game(null, T);
    assert.equal(game.state.meta.changesSeen, LATEST_CHANGES);
    assert.equal(changesToTell(game.state), null);
    const again = migrateState(JSON.parse(JSON.stringify(game.state)), T);
    assert.equal(changesToTell(again), null, 'and a reload keeps it told');
});

test('a save from before the card hears the newest release once, only what it has met', () => {
    const game = new Game(null, T);
    const old = JSON.parse(JSON.stringify(game.state));
    delete old.meta.changesSeen;
    const state = migrateState(old, T);
    assert.equal(state.meta.changesSeen, '', 'told none');
    const tell = changesToTell(state);
    assert.equal(tell.id, CHANGES[0].id);
    assert.ok(tell.lines.every(l => !String(l.need).startsWith('tab:clan')), 'no clan line before the clan is met');
    state.unlocks.clan = true;
    state.unlocks.achievements = true;
    state.seen.tokens = true;
    const met = changesToTell(state);
    assert.ok(met.lines.some(l => l.place === 'clan'), 'the clan lines once it is');
    assert.ok(met.lines.length <= CHANGES_SHOWN_MAX);
    assert.equal(markChangesTold(state), true);
    assert.equal(changesToTell(state), null, 'told once');
    assert.equal(markChangesTold(state), false);
});

test("the Game marks the card read, through its own method", () => {
    const game = new Game(null, T);
    game.state.meta.changesSeen = '';
    assert.ok(changesToTell(game.state));
    game.seeChanges();
    assert.equal(changesToTell(game.state), null);
});

test('every line says what it is about by a real place or piece, with a picture, in a short sentence', () => {
    const tabs = new Set(UNLOCKS.map(u => u.id));
    const pieces = new Set(DISCLOSURES.map(d => d.id));
    assert.ok(CHANGES.length > 0);
    const ids = CHANGES.map(r => r.id);
    assert.deepEqual(ids, [...ids].sort().reverse(), 'newest first');
    for (const r of CHANGES) {
        assert.match(r.id, /^\d{4}-\d{2}-\d{2}$/);
        for (const l of r.lines) {
            assert.ok(FEATURES[l.place], `${l.place} has a picture`);
            if (l.need) {
                const [kind, id] = l.need.split(':');
                assert.ok(kind === 'tab' ? tabs.has(id) : kind === 'seen' ? pieces.has(id) : false, l.need);
            }
            assert.ok(l.text.length <= 140, l.text);
        }
    }
});

test('the card shows each line with its picture, and one button that marks it read', () => {
    const html = renderWhatsNew({ id: CHANGES[0].id, lines: CHANGES.flatMap(r => r.lines).slice(0, 2) });   // (two lines, whatever the newest release holds)
    assert.match(html, /What's new/);
    assert.equal((html.match(/class="wn-line"/g) || []).length, 2);
    assert.match(html, /onclick="FI\.seeChanges\(\)"/);
    assert.match(html, /\bpainted|paint-/, 'it stands on a painting');
});
