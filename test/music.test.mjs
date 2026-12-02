// The game's music (R36): which piece a moment has (src/data/music.js), and the player that crosses them (src/ui/music.js), on a made-up browser.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PIECES, PIECE_SECONDS, MUSIC_READY, MUSIC_VOLUME, pieceFor, placePiece, musicVolume } from '../src/data/music.js';
import { createMusic, FADE_MS, EDGE, RATE, STEADY_MS } from '../src/ui/music.js';
import { STRATA, STRATA_FROM, STRATUM_STAGES } from '../src/data/strata.js';
import { ZONES, STAGES_PER_ZONE } from '../src/data/zones.js';
import { cleanOptions } from '../src/data/settings.js';

const T0 = 1764600000000;
const at = (stage, mode = 'stages') => ({ combat: { stage, mode } });

test('every place has a piece: the lands, the strata and their rounds, and each special fight its own', () => {
    for (const [i] of ZONES.entries()) assert.ok(PIECES[placePiece(at(i * STAGES_PER_ZONE + 5))], `zone ${i}`);
    const heard = new Set();
    for (let i = 0; i < STRATA.length * 2; i++) { const p = placePiece(at(STRATA_FROM + i * STRATUM_STAGES + 3)); assert.ok(PIECES[p]); heard.add(p); }
    assert.deepEqual([...heard].sort(), ['abyss', 'deep', 'fire', 'heights'], 'the strata change what is heard on the way down');
    assert.equal(placePiece(at(5)), 'meadow');
    assert.equal(placePiece(at(5, 'dungeon')), 'dungeon');
    assert.equal(placePiece(at(5, 'titan')), 'titan');
    assert.equal(placePiece(at(5, 'clan')), 'titan');
    assert.equal(placePiece(at(2200, 'unsung')), 'cradle');
    assert.equal(placePiece(at(2200, 'unsung'), { fight: false }), 'hearth', 'away from the fight\'s tab, the hearth\'s');
});

test('a place whose piece isn\'t made yet has the menus\' one, and there is music from that one on', () => {
    const all = Object.fromEntries(Object.keys(PIECES).map(id => [id, 140]));
    for (const [stage, mode, piece] of [[5, 'stages', 'meadow'], [5, 'dungeon', 'dungeon'], [2200, 'unsung', 'cradle']]) {
        assert.equal(pieceFor(at(stage, mode), {}, all), piece);
        assert.equal(pieceFor(at(stage, mode), {}, { hearth: 140 }), 'hearth');
        assert.equal(pieceFor(at(stage, mode), { fight: false }, all), 'hearth');
    }
    assert.equal(MUSIC_READY, !!PIECE_SECONDS.hearth);
});

test('its volume is the slider\'s, or the game\'s own low one until it is moved', () => {
    assert.equal(musicVolume({}), MUSIC_VOLUME);
    assert.equal(musicVolume({ music: 0 }), 0);
    assert.equal(musicVolume({ music: 0.8 }), 0.8);
    assert.deepEqual(cleanOptions({ music: 0.5 }), { music: 0.5 });
    for (const bad of ['loud', -1, 2, NaN, null]) assert.deepEqual(cleanOptions({ music: bad }), {});
});

test('the tool that asks for the pieces and makes them into files knows each of them, and no other', () => {
    const tool = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'tools', 'music.py'), 'utf8');
    const list = tool.slice(tool.indexOf('PIECES = {'), tool.indexOf('def prompt_of'));
    assert.deepEqual([...list.matchAll(/^ {4}'(\w+)': \(/gm)].map(m => m[1]), Object.keys(PIECES));
    assert.ok(tool.includes(`EDGE = ${EDGE} `), 'and how much of a loop is repeated at the file\'s ends');
    assert.ok(tool.includes(`RATE = ${RATE} `), 'and the rate the player runs at, so nothing is converted');
});

test('all ten pieces are there: no place falls back on the menus\' one', () => {
    assert.deepEqual(Object.keys(PIECE_SECONDS).sort(), Object.keys(PIECES).sort());
    for (const mode of ['stages', 'dungeon', 'titan', 'clan', 'unsung']) assert.equal(pieceFor(at(5, mode)), placePiece(at(5, mode)));
});

test('a piece with a length has its file, about as long as a piece is, and the other way round', () => {
    const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'music');
    const files = existsSync(dir) ? readdirSync(dir) : [];
    for (const id of Object.keys(PIECE_SECONDS)) assert.ok(PIECES[id] && files.includes(`${id}.mp3`) && PIECE_SECONDS[id] > 60 && PIECE_SECONDS[id] < 240, `${id} has a length and no file, or an odd one`);
    for (const name of files.filter(f => f.endsWith('.mp3'))) assert.ok(PIECE_SECONDS[name.slice(0, -4)], `${name} has no length: import it with tools/music.py`);
});

/** A browser's audio as far as the player asks of it: ramps end at once, a piece comes `late` ticks of the loop after it is asked for, or not at all (`refuse`). */
function fakeParts({ seconds = 145, refuse = false, kept = 2 } = {}) {
    const sources = [];   // every piece begun: { file, startedAt, from, loop, loopStart, loopEnd, stopped }
    const asked = [];     // every file asked for
    let t = 0;
    const param = () => ({ value: 0, cancelScheduledValues() {}, setValueAtTime(v) { this.value = v; }, linearRampToValueAtTime(v) { this.value = v; } });
    const node = more => ({ connect(x) { this.to = x; return x; }, disconnect() { this.gone = true; }, ...more });
    const parts = {
        sources, asked, contexts: 0, refuse,
        get sounding() { return sources.filter(s => s.startedAt !== undefined && !s.stopped); },
        pass(s) { if (parts.context?.state === 'running') t += s; },
        /** Where in its file a source is: going round between its loop's ends. */
        at: s => { let x = s.from + (t - s.startedAt); while (x >= s.loopEnd) x -= s.loopEnd - s.loopStart; return x; },
        make: {
            kept,
            context() {
                parts.contexts++;
                parts.context = { state: 'suspended', destination: {}, get currentTime() { return t; }, createGain: () => node({ gain: param() }),
                    createBufferSource: () => { const s = node({ start(when, from) { this.startedAt = t; this.from = from; this.file = this.buffer.file; }, stop() { this.stopped = true; } }); sources.push(s); return s; },
                    resume() { this.state = 'running'; return Promise.resolve(); }, suspend() { this.state = 'suspended'; return Promise.resolve(); } };
                return parts.context;
            },
            piece(url) { asked.push(url); return parts.refuse ? Promise.reject(new Error('404')) : Promise.resolve({ file: url, duration: seconds + 2 * EDGE }); }
        }
    };
    return parts;
}
const player = (parts, volume, more = {}) => createMusic({ volume, ready: true, make: parts.make, seconds: {}, ...more });
/** Let `ms` go by, a tick every quarter second (what was asked for comes between two ticks). */
async function run(music, parts, clock, ms, piece, inView = true) {
    for (let i = 0; i < ms / 250; i++) { clock.now += 250; parts.pass(0.25); music.tick(clock.now, piece, inView); await null; await null; await null; await null; }
}
const file = id => `assets/music/${id}.mp3`;

test('nothing is made or downloaded before a first touch, at no volume, or with no pieces', async () => {
    const clock = { now: T0 };
    for (const [touched, volume, ready] of [[false, 0.5, true], [true, 0, true], [true, 0.5, false]]) {
        const parts = fakeParts();
        const music = createMusic({ volume: () => volume, ready, make: parts.make });
        if (touched) music.unlock();
        await run(music, parts, clock, 5000, 'hearth');
        assert.deepEqual([parts.contexts, parts.asked.length, parts.sources.length], [0, 0, 0]);
    }
});

test('a touch wakes the sound there and then, as a phone asks: the context is made in it, and one that sleeps is woken by the next', async () => {
    const parts = fakeParts();
    const music = player(parts, () => 0.5);
    music.unlock();
    assert.equal(parts.contexts, 1);
    assert.equal(parts.context.state, 'running');
    parts.context.state = 'interrupted';   // (a call came in)
    music.unlock();
    assert.equal(parts.context.state, 'running');
});

test('a place\'s piece comes in once the place has held, crossing slowly, and a tab flicked through changes nothing', async () => {
    const parts = fakeParts();
    const music = player(parts, () => 0.5);
    const clock = { now: T0 };
    music.unlock();
    await run(music, parts, clock, 1000, 'hearth');
    assert.equal(music.playing, 'hearth', 'the first at once');
    await run(music, parts, clock, 2000, 'meadow');
    await run(music, parts, clock, 10000, 'hearth');
    assert.deepEqual(parts.asked, [file('hearth')], 'two seconds on another tab: the same piece plays on, and nothing is fetched');
    await run(music, parts, clock, STEADY_MS + 750, 'meadow');
    assert.equal(music.playing, 'meadow');
    assert.equal(music.decks, 2, 'both, crossing');
    await run(music, parts, clock, FADE_MS + 500, 'meadow');
    assert.equal(music.decks, 1);
    assert.deepEqual(parts.sounding.map(s => s.file), [file('meadow')], 'and the one before is let go');
});

test('a piece goes round by itself: the browser repeats its loop, as long as it was made, anywhere inside the file', async () => {
    const parts = fakeParts({ seconds: 120 });
    const music = player(parts, () => 0.5, { seconds: { cradle: 119.987 } });
    const clock = { now: T0 };
    music.unlock();
    await run(music, parts, clock, 10 * 60000, 'cradle');
    assert.equal(parts.sources.length, 1, 'ten minutes, one start');
    const [s] = parts.sources;
    assert.equal(s.loop, true);
    assert.equal(s.from, EDGE);
    assert.ok(s.loopStart === EDGE && Math.abs(s.loopEnd - s.loopStart - 119.987) < 1e-9);
    assert.ok(s.loopEnd <= s.buffer.duration, 'inside the file');
    assert.ok(parts.at(s) >= EDGE && parts.at(s) < s.loopEnd);
});

test('two pieces are kept unpacked, the menus\' and a place\'s; a third lets the one used longest ago go', async () => {
    const parts = fakeParts();
    const music = player(parts, () => 0.5);
    const clock = { now: T0 };
    music.unlock();
    const stay = id => run(music, parts, clock, STEADY_MS + FADE_MS + 1500, id);
    for (const id of ['hearth', 'meadow', 'hearth', 'meadow']) await stay(id);
    assert.deepEqual(parts.asked, [file('hearth'), file('meadow')], 'back and forth: fetched once each');
    await stay('wilds');
    await stay('meadow');
    assert.deepEqual(parts.asked.slice(2), [file('wilds')], 'the place before it is still there');
    await stay('hearth');
    assert.deepEqual(parts.asked.slice(2), [file('wilds'), file('hearth')], 'the one before that is fetched again');
    assert.equal(music.playing, 'hearth');
    // a small phone keeps the one that plays
    const small = fakeParts({ kept: 1 });
    const phone = player(small, () => 0.5);
    phone.unlock();
    for (const id of ['hearth', 'meadow', 'hearth']) await run(phone, small, clock, STEADY_MS + FADE_MS + 1500, id);
    assert.deepEqual(small.asked, [file('hearth'), file('meadow'), file('hearth')]);
    assert.equal(phone.playing, 'hearth');
});

test('out of sight, or turned down to nothing, it stops and everything rests; back, it goes on from where it was', async () => {
    const parts = fakeParts();
    let volume = 0.5;
    const music = player(parts, () => volume);
    const clock = { now: T0 };
    music.unlock();
    await run(music, parts, clock, 10000, 'abyss');
    await run(music, parts, clock, 60000, 'abyss', false);
    assert.equal(parts.context.state, 'suspended');
    assert.equal(music.playing, null);
    const [s] = parts.sources;
    const left = parts.at(s);
    assert.ok(left < 12, 'it didn\'t run on unheard');
    music.unlock();   // (a touch elsewhere wakes nothing that is meant to be quiet)
    assert.equal(parts.context.state, 'suspended');
    await run(music, parts, clock, 1000, 'abyss', true);
    assert.equal(parts.context.state, 'running');
    assert.equal(music.playing, 'abyss');
    assert.ok(parts.sources.length === 1 && parts.at(s) >= left && parts.at(s) < left + 3);
    volume = 0;
    await run(music, parts, clock, 2000, 'abyss');
    assert.equal(parts.context.state, 'suspended');
    // another place by the time it is back: that one's piece, without the old one's first
    volume = 0.5;
    await run(music, parts, clock, STEADY_MS + 1500, 'titan');
    assert.equal(music.playing, 'titan');
});

test('a piece that won\'t come is asked for again later, not every tick, and what plays goes on meanwhile', async () => {
    const parts = fakeParts();
    const music = player(parts, () => 0.5);
    const clock = { now: T0 };
    music.unlock();
    await run(music, parts, clock, 1000, 'hearth');
    parts.refuse = true;
    await run(music, parts, clock, STEADY_MS + 20000, 'fire');
    assert.deepEqual(parts.asked, [file('hearth'), file('fire')]);
    assert.equal(music.playing, 'hearth');
    parts.refuse = false;
    await run(music, parts, clock, 16000, 'fire');
    assert.deepEqual(parts.asked, [file('hearth'), file('fire'), file('fire')]);
    assert.equal(music.playing, 'fire');
});
