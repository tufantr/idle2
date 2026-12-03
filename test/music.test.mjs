// The game's music (R36): which piece a moment has (src/data/music.js), and the player that crosses them (src/ui/music.js), on a made-up browser.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PIECES, PIECE_SECONDS, MUSIC_READY, MUSIC_VOLUME, pieceFor, placePiece, musicVolume } from '../src/data/music.js';
import { createMusic, browserParts, FADE_MS, EDGE, RATE, STEADY_MS, BACK_MS, HUSH_MS } from '../src/ui/music.js';
import { createWaker, createSound } from '../src/ui/sound.js';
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

test('until its slider is moved there is none for a player who silenced the game\'s sounds, nor where the browser asks for little data', () => {
    assert.equal(musicVolume({ volume: 0 }), 0);
    assert.equal(musicVolume({ volume: 0.05 }), MUSIC_VOLUME);
    assert.equal(musicVolume({}, true), 0);
    assert.equal(musicVolume({ volume: 0, music: 0.4 }, true), 0.4, 'the slider has the last word');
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

/** An audio parameter as the strictest browser has it (Firefox): plans that are cancelled take what they set with them, and it says its default, 1, of itself. */
function param(now) {
    let plans = [];   // { at, value, glide }
    const plan = (at, value, glide = false) => { plans.push({ at, value, glide }); plans.sort((a, b) => a.at - b.at); };
    return {
        get value() {
            let last = { at: NaN, value: 1 };
            for (const p of plans) {
                if (p.at <= now()) last = p;
                else return p.glide ? last.value + (p.value - last.value) * (now() - last.at) / (p.at - last.at) : last.value;
            }
            return last.value;
        },
        set value(v) { plan(now(), v); },
        cancelScheduledValues(t) { plans = plans.filter(p => p.at < t); },
        setValueAtTime(v, t) { plan(t, v); },
        linearRampToValueAtTime(v, t) { plan(t, v, true); }
    };
}
/**
 * A browser's audio as far as the player asks of it: its clock (`pass`), its nodes and how loud what comes out of them is (`heard`). A piece comes as it is asked for, or
 * once `deliver` is called (`slow`), or not at all (`refuse`).
 */
function fakeParts({ seconds = 145, kept = 2, slow = false } = {}) {
    const sources = [];   // every piece begun: { file, startedAt, from, loop, loopStart, loopEnd, stopped }
    const asked = [];     // every file asked for
    const freed = [];     // every file whose samples were given back
    let t = 0;
    let waiting = [];
    const node = more => ({ connect(x) { this.to = x; return x; }, disconnect() { this.to = null; }, ...more });
    const parts = {
        sources, asked, freed, contexts: 0, refuse: false, broken: false,
        get sounding() { return sources.filter(s => s.startedAt !== undefined && !s.stopped); },
        /** What reaches the ear now: each piece that does, and how loud, through every gain on its way. */
        get heard() {
            const loud = {};
            for (const s of parts.sounding) {
                let gain = parts.context.state === 'running' ? 1 : 0;
                let at = s.to;
                for (; at && at !== parts.context.destination; at = at.to) gain *= at.gain ? at.gain.value : 1;
                if (at) loud[s.file.slice('assets/music/'.length, -4)] = gain;
            }
            return loud;
        },
        pass(s) { if (parts.context?.state === 'running') t += s; },
        deliver() { for (const go of waiting) go(); waiting = []; },
        /** Where in its file a source is: going round between its loop's ends. */
        at: s => { let x = s.from + (t - s.startedAt); while (x >= s.loopEnd) x -= s.loopEnd - s.loopStart; return x; },
        make: {
            kept,
            context() {
                parts.contexts++;
                if (parts.broken) throw new Error('no sound here');
                parts.context = { state: 'suspended', destination: {}, get currentTime() { return t; }, createGain: () => node({ gain: param(() => t) }),
                    createBufferSource: () => { const s = node({ start(when, from) { this.startedAt = t; this.from = from; this.file = this.buffer.file; }, stop() { this.stopped = true; } }); sources.push(s); return s; },
                    resume() { if (this.state !== 'closed') this.state = 'running'; return Promise.resolve(); }, suspend() { this.state = 'suspended'; return Promise.resolve(); }, close() { this.state = 'closed'; return Promise.resolve(); } };
                return parts.context;
            },
            piece(url) {
                asked.push(url);
                if (parts.refuse) return Promise.reject(new Error('404'));
                const buffer = { file: url, duration: seconds + 2 * EDGE };
                return slow ? new Promise(done => waiting.push(() => done(buffer))) : Promise.resolve(buffer);
            },
            free(buffer) { assert.ok(!parts.sounding.some(s => s.buffer === buffer), `${buffer.file} sounds, and its samples were given back`); freed.push(buffer.file); }
        }
    };
    return parts;
}
const player = (parts, volume, more = {}) => createMusic({ volume, ready: true, make: parts.make, seconds: {}, ...more });
/** Let `ms` go by, a tick every quarter second (what was asked for comes between two ticks); `each` is called after every one. */
async function run(music, parts, clock, ms, piece, { inView = true, each = null } = {}) {
    for (let i = 0; i < ms / 250; i++) { clock.now += 250; parts.pass(0.25); music.tick(clock.now, piece, inView); for (let k = 0; k < 6; k++) await null; each?.(); }
}
const file = id => `assets/music/${id}.mp3`;
const loud = volume => volume ** 1.5;
const near = (a, b, what) => assert.ok(Math.abs(a - b) < 1e-9, `${what || 'level'}: ${a}, not ${b}`);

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

test('a touch wakes the sound there and then, as a phone asks: the context is made in it, and one that a call stopped is woken by the next, or by itself', async () => {
    const parts = fakeParts();
    const music = player(parts, () => 0.5);
    const clock = { now: T0 };
    music.unlock('touchend');
    assert.equal(parts.contexts, 1);
    assert.equal(parts.context.state, 'running');
    parts.context.state = 'interrupted';   // (a call came in)
    music.unlock('click');
    assert.equal(parts.context.state, 'running');
    await run(music, parts, clock, 3000, 'hearth');
    parts.context.state = 'interrupted';
    await run(music, parts, clock, 250, 'hearth');
    assert.equal(parts.context.state, 'running', 'nobody touched anything');
});

test('it comes up from silence, never louder than the slider says, and is that loud', async () => {
    const parts = fakeParts();
    const music = player(parts, () => 0.3);
    const clock = { now: T0 };
    music.unlock();
    const heard = [];
    await run(music, parts, clock, 250 + BACK_MS + 1000, 'hearth', { each: () => heard.push(parts.heard.hearth ?? 0) });
    assert.equal(heard[0], 0, 'silence first');
    assert.ok(heard[2] > 0 && heard[2] < loud(0.3) / 2, `then a little (${heard[2]})`);
    for (let i = 1; i < heard.length; i++) assert.ok(heard[i] >= heard[i - 1] && heard[i] <= loud(0.3) + 1e-9, `${i}: ${heard[i]}`);
    near(heard.at(-1), loud(0.3));
});

test('hidden, or its slider moved, while it is still coming up: it goes on from where it is, without a jump', async () => {
    for (const [inView, after, goal] of [[false, 0.6, 0], [true, 0.9, loud(0.9)]]) {
        const parts = fakeParts();
        let volume = 0.6;
        const music = player(parts, () => volume);
        const clock = { now: T0 };
        music.unlock();
        await run(music, parts, clock, 750, 'hearth');
        const was = parts.heard.hearth;
        assert.ok(was > 0 && was < loud(0.6) / 2, `on its way up (${was})`);
        volume = after;
        music.tick(clock.now += 1, 'hearth', inView);   // (the same moment, on the sound's own clock)
        near(parts.heard.hearth, was, 'the moment it turns');
        await run(music, parts, clock, 500, 'hearth', { inView });
        if (inView) assert.ok(parts.heard.hearth > was); else near(parts.heard.hearth ?? 0, 0);
        await run(music, parts, clock, 2000, 'hearth', { inView });
        near(parts.heard.hearth ?? 0, goal);
    }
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
    let mid = false;
    await run(music, parts, clock, FADE_MS - 1000, 'meadow', { each() {
        const { hearth, meadow } = parts.heard;
        near(hearth + meadow, loud(0.5), 'the two together');
        mid ||= Math.abs(hearth - meadow) < 0.1 * loud(0.5);
    } });
    assert.ok(mid, 'half and half on the way');
    await run(music, parts, clock, 1500, 'meadow');
    assert.equal(music.decks, 1);
    assert.deepEqual(parts.sounding.map(s => s.file), [file('meadow')], 'and the one before is let go');
    near(parts.heard.meadow, loud(0.5));
});

test('a third place in the middle of a crossing waits for its end: never more than two at once', async () => {
    const parts = fakeParts();
    const music = player(parts, () => 0.5);
    const clock = { now: T0 };
    let most = 0;
    const each = () => { most = Math.max(most, parts.sounding.length); };
    music.unlock();
    await run(music, parts, clock, 3000, 'hearth', { each });
    await run(music, parts, clock, STEADY_MS + 500, 'meadow', { each });
    assert.equal(music.decks, 2);
    await run(music, parts, clock, STEADY_MS + FADE_MS + 500, 'titan', { each });
    assert.equal(most, 2);
    assert.equal(music.playing, 'titan');
    near(parts.heard.titan, loud(0.5));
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

test('a page still open as a new version brings another file of the same name goes by that file\'s own length', async () => {
    const parts = fakeParts({ seconds: 90 });
    const music = player(parts, () => 0.5, { seconds: { fire: 122.453 } });
    const clock = { now: T0 };
    music.unlock();
    await run(music, parts, clock, 2000, 'fire');
    near(parts.sources[0].loopEnd, EDGE + 90, 'its end');
});

test('two pieces are kept unpacked, the menus\' and a place\'s; a third lets the one used longest ago go, its samples given back', async () => {
    const parts = fakeParts();
    const music = player(parts, () => 0.5);
    const clock = { now: T0 };
    music.unlock();
    const stay = id => run(music, parts, clock, STEADY_MS + FADE_MS + 1500, id);
    for (const id of ['hearth', 'meadow', 'hearth', 'meadow']) await stay(id);
    assert.deepEqual(parts.asked, [file('hearth'), file('meadow')], 'back and forth: fetched once each');
    assert.deepEqual(parts.freed, []);
    await stay('wilds');
    assert.deepEqual(parts.freed, [file('hearth')]);
    await stay('meadow');
    assert.deepEqual(parts.asked.slice(2), [file('wilds')], 'the place before it is still there');
    await stay('hearth');
    assert.deepEqual(parts.asked.slice(2), [file('wilds'), file('hearth')], 'the one before that is fetched again');
    assert.deepEqual(parts.freed, [file('hearth'), file('wilds')]);
    assert.equal(music.playing, 'hearth');
    // a small phone keeps the one that plays
    const small = fakeParts({ kept: 1 });
    const phone = player(small, () => 0.5);
    phone.unlock();
    for (const id of ['hearth', 'meadow', 'hearth']) await run(phone, small, clock, STEADY_MS + FADE_MS + 1500, id);
    assert.deepEqual(small.asked, [file('hearth'), file('meadow'), file('hearth')]);
    assert.deepEqual(small.freed, [file('hearth'), file('meadow')]);
    assert.equal(phone.playing, 'hearth');
});

test('the slider is heard at once; turned down to nothing, or out of sight, it fades and everything rests; back, it goes on from where it was', async () => {
    const parts = fakeParts();
    let volume = 0.5;
    const music = player(parts, () => volume);
    const clock = { now: T0 };
    music.unlock();
    await run(music, parts, clock, 10000, 'abyss');
    volume = 0.8;
    await run(music, parts, clock, 500, 'abyss');   // (one tick to hear of it, and it is there by the next)
    near(parts.heard.abyss, loud(0.8));
    const falls = [];
    await run(music, parts, clock, 1000, 'abyss', { inView: false, each: () => falls.push(parts.heard.abyss) });
    near(falls[1], loud(0.8) * (1 - 250 / HUSH_MS), 'half of it gone');
    near(falls[2], 0);
    await run(music, parts, clock, 60000, 'abyss', { inView: false });
    assert.equal(parts.context.state, 'suspended');
    assert.equal(music.playing, null);
    const [s] = parts.sources;
    const left = parts.at(s);
    assert.ok(left < 12, 'it didn\'t run on unheard');
    music.unlock('click');   // (a touch elsewhere wakes nothing that is meant to be quiet)
    assert.equal(parts.context.state, 'suspended');
    await run(music, parts, clock, 250, 'abyss');
    assert.equal(parts.context.state, 'running');
    near(parts.heard.abyss, 0, 'from silence');
    await run(music, parts, clock, BACK_MS, 'abyss');
    near(parts.heard.abyss, loud(0.8));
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

test('hidden in the middle of a crossing, the one that was going is gone', async () => {
    const parts = fakeParts();
    const music = player(parts, () => 0.5);
    const clock = { now: T0 };
    music.unlock();
    await run(music, parts, clock, 3000, 'hearth');
    await run(music, parts, clock, STEADY_MS + 500, 'meadow');
    assert.equal(parts.sounding.length, 2);
    await run(music, parts, clock, 1500, 'meadow', { inView: false });
    assert.deepEqual(parts.sounding.map(s => s.file), [file('meadow')]);
    await run(music, parts, clock, FADE_MS + BACK_MS, 'meadow');
    near(parts.heard.meadow, loud(0.5), 'and the one that came is there in full');
});

test('one piece is fetched at a time, and one that comes for a place already left isn\'t played', async () => {
    const parts = fakeParts({ slow: true });
    const music = player(parts, () => 0.5);
    const clock = { now: T0 };
    music.unlock();
    await run(music, parts, clock, 3000, 'hearth');
    assert.deepEqual(parts.asked, [file('hearth')]);
    await run(music, parts, clock, 8000, 'fire');
    assert.deepEqual(parts.asked, [file('hearth')], 'the first is still on its way');
    parts.deliver();
    await run(music, parts, clock, 1000, 'fire');
    assert.deepEqual(parts.asked, [file('hearth'), file('fire')]);
    assert.deepEqual(parts.sounding, [], 'not the menus\' piece in the volcano');
    parts.deliver();
    await run(music, parts, clock, BACK_MS + 500, 'fire');
    assert.deepEqual(Object.keys(parts.heard), ['fire']);
    near(parts.heard.fire, loud(0.5));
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

test('where no sound is to be had the game hears nothing of it, and it isn\'t tried again', async () => {
    const parts = fakeParts();
    parts.broken = true;
    const music = player(parts, () => 0.5);
    const clock = { now: T0 };
    music.unlock();
    await run(music, parts, clock, 60000, 'hearth');
    music.unlock();
    assert.deepEqual([parts.contexts, parts.asked.length], [1, 0]);
});

test('if it breaks in the middle it begins again later, and the third time is the last', async () => {
    const parts = fakeParts();
    const music = player(parts, () => 0.5);
    const clock = { now: T0 };
    music.unlock();
    await run(music, parts, clock, 3000, 'hearth');
    for (const time of [1, 2]) {
        parts.context.createBufferSource = () => { throw new Error('gone'); };
        await run(music, parts, clock, STEADY_MS + FADE_MS, time === 1 ? 'fire' : 'abyss');
        assert.equal(parts.context.state, 'closed');
        assert.equal(music.playing, null);
        assert.equal(parts.contexts, time, 'not at once');
        await run(music, parts, clock, 32000, time === 1 ? 'fire' : 'abyss');
        assert.equal(parts.contexts, time + 1);
        assert.equal(music.playing, time === 1 ? 'fire' : 'abyss');
        near(parts.heard[music.playing], loud(0.5));
    }
    parts.context.createBufferSource = () => { throw new Error('gone'); };
    await run(music, parts, clock, 120000, 'hearth');
    assert.deepEqual([parts.contexts, music.playing], [3, null]);
});

test('a download that stands still is given up, one that only takes long isn\'t; a refused one says so', async t => {
    const real = globalThis.fetch;
    t.after(() => { globalThis.fetch = real; });
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const turn = () => new Promise(go => setImmediate(go));
    let feed = null;
    globalThis.fetch = (url, { signal }) => Promise.resolve({ ok: true, status: 200, body: new ReadableStream({ start(c) { feed = c; signal.addEventListener('abort', () => c.error(new Error('given up'))); } }) });
    const ctx = { decodeAudioData: bytes => Promise.resolve({ bytes: bytes.byteLength }) };
    let ends = null;
    const ask = async () => { ends = null; browserParts.piece('x.mp3', ctx).then(b => { ends = b; }, err => { ends = err.message; }); await turn(); };
    await ask();
    for (let i = 0; i < 20; i++) { feed.enqueue(new Uint8Array(1000)); await turn(); t.mock.timers.tick(browserParts.stallMs - 1000); await turn(); }
    assert.equal(ends, null, 'ten minutes, and it is still coming');
    feed.close(); await turn(); await turn();
    assert.deepEqual(ends, { bytes: 20000 });
    await ask();
    feed.enqueue(new Uint8Array(300)); await turn();
    t.mock.timers.tick(browserParts.stallMs - 1); await turn();
    assert.equal(ends, null);
    t.mock.timers.tick(1); await turn(); await turn();
    assert.equal(ends, 'given up');
    globalThis.fetch = () => Promise.resolve({ ok: false, status: 404 });
    await ask();
    assert.match(String(ends), /404/);
});

test('a piece let go gives its samples back at once, and a browser that won\'t have it is left alone', () => {
    const sides = [new Float32Array(64), new Float32Array(64)];
    browserParts.free({ numberOfChannels: 2, getChannelData: c => sides[c] });
    assert.deepEqual(sides.map(s => s.length), [0, 0]);
    browserParts.free({ numberOfChannels: 1, getChannelData() { throw new Error('no'); } });
});

test('an ask the browser never answers isn\'t the last: every kind of press asks for itself, a few times a second at most', t => {
    const was = performance.now;
    t.after(() => { performance.now = was; });
    let now = 5000;
    performance.now = () => now;
    let asks = 0;
    const ctx = { state: 'suspended', resume() { asks++; return new Promise(() => {}); } };   // (a finger going down, to a browser)
    const wake = createWaker();
    wake(ctx, 'pointerup');
    wake(ctx, 'touchend');
    wake(ctx, 'click');
    assert.equal(asks, 3, 'the one that counts is among them');
    for (let i = 0; i < 1000; i++) { now += 0.5; wake(ctx, 'click'); }   // (half a second of an auto-clicker)
    assert.ok(asks <= 3 + 2, `${asks} asks`);
    asks = 0;
    for (let i = 0; i < 40; i++) { now += 250; wake(ctx, 'clock', 1000); }
    assert.equal(asks, 10, 'the game\'s clock once a second');
    ctx.state = 'running';
    now += 5000;
    wake(ctx, 'click');
    assert.equal(asks, 10, 'and none once it runs');
    wake({ state: 'suspended', resume() { throw new Error('no'); } });
    wake(null);
});

test('the game\'s own sounds wake on a phone: the finger lifted asks although the ask before it was never answered', t => {
    t.after(() => { delete globalThis.window; });
    let asks = 0;
    let counts = false;
    const gain = () => ({ gain: { value: 1 }, frequency: {}, connect: x => x });
    globalThis.window = { AudioContext: class { state = 'suspended'; sampleRate = 100; destination = {}; createGain = gain; createBiquadFilter = gain; createBuffer = () => ({ getChannelData: () => new Float32Array(50) });
        resume() { asks++; if (!counts) return new Promise(() => {}); this.state = 'running'; return Promise.resolve(); } } };
    const sfx = createSound(() => true);
    sfx.unlock('pointerdown');
    counts = true;
    sfx.unlock('touchend');
    sfx.unlock('click');
    assert.equal(asks, 2, 'asked, not answered; asked, and running from then on');
    // and where a context can't be made, a press is still only a press
    globalThis.window = { AudioContext: class { constructor() { throw new Error('too many'); } } };
    const none = createSound(() => true);
    none.unlock('click');
    none.unlock('click');
});
