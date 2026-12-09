// The sounds' mix (src/ui/sound.js LEVELS, December 2026): each sound is played at its own level, set by measuring it as heard against the music
// (node tools/mix.mjs). Here: what the levels name are sounds, nothing got louder, and a sound's level stays with it and with nothing after it.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSound, LEVELS } from '../src/ui/sound.js';

// A browser as far as sound.js touches it, keeping the levels each of a sound's gains is sent to.
function recorder() {
    const gains = [];
    const param = list => ({ value: 0, setValueAtTime(v) { list?.push(v); }, exponentialRampToValueAtTime(v) { list?.push(v); }, linearRampToValueAtTime(v) { list?.push(v); } });
    const node = extra => ({ connect(next) { return next; }, start() {}, stop() {}, ...extra });
    class Context {
        state = 'running'; currentTime = 0; sampleRate = 8000; destination = {};
        resume() { return Promise.resolve(); }
        createGain() { const levels = []; gains.push(levels); return node({ gain: param(levels) }); }
        createBiquadFilter() { return node({ type: '', Q: param(), frequency: param(), gain: param() }); }
        createBuffer() { return { getChannelData: () => new Float32Array(16) }; }
        createOscillator() { return node({ type: '', frequency: param() }); }
        createBufferSource() { return node({ buffer: null }); }
    }
    globalThis.window = { AudioContext: Context, matchMedia: () => ({ matches: false }) };
    globalThis.document = { hidden: false };
    const sound = createSound(() => true, () => 1);
    sound.unlock('click');
    let clock = 0;
    globalThis.performance ??= { now: () => 0 };
    /** The loudest each of the sound's own gains goes (the master's is set apart and isn't among them). */
    const heard = name => { const from = gains.length; clock += 1000; const now = performance.now; performance.now = () => clock; sound.play(name); performance.now = now; return gains.slice(from).map(l => Math.max(...l)); };
    return { sound, heard };
}
const at = db => 10 ** (db / 20);
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} is not ${b}`);

test('the mix names only sounds the game has, and turns none of them up', t => {
    t.after(() => { delete globalThis.window; delete globalThis.document; });
    const { sound } = recorder();
    for (const [name, db] of Object.entries(LEVELS)) {
        assert.ok(sound.names.includes(name), `${name} is no sound`);
        assert.ok(db <= 0 && db >= -24, `${name} at ${db} dB`);
    }
    assert.ok(LEVELS.hit <= -10 && LEVELS.hurt <= -10, 'the blows, forty a minute, are the deepest cut but the boss');
    assert.ok(LEVELS.boss <= -12, "the boss's rumble was the loudest of all by 7 LU");
});

test("a sound plays at its level, what it calls on at the same, and the next at its own", t => {
    t.after(() => { delete globalThis.window; delete globalThis.document; });
    const { heard } = recorder();
    const [tone, thud] = heard('hit');   // (built at 0.5 and 0.22)
    near(tone, 0.5 * at(LEVELS.hit));
    near(thud, 0.22 * at(LEVELS.hit));
    near(heard('tick')[0], 0.08);   // (none of its own: as built)
    const fanfare = heard('achievement');   // four notes at 0.06, then the gold's three at 0.12: all at the achievement's level, not the gold's
    assert.equal(fanfare.length, 7);
    fanfare.slice(0, 4).forEach(g => near(g, 0.06 * at(LEVELS.achievement)));
    fanfare.slice(4).forEach(g => near(g, 0.12 * at(LEVELS.achievement)));
    near(heard('gold')[0], 0.12 * at(LEVELS.gold));
    near(heard('tick')[0], 0.08);
});
