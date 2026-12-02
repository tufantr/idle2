// The game's music (R36): which piece a moment has (src/data/music.js), and the player that crosses them (src/ui/music.js), on a made-up browser.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PIECES, MUSIC_READY, MUSIC_VOLUME, pieceFor, musicVolume } from '../src/data/music.js';
import { createMusic, FADE_MS, OVERLAP_MS, STEADY_MS } from '../src/ui/music.js';
import { STRATA, STRATA_FROM, STRATUM_STAGES } from '../src/data/strata.js';
import { ZONES, STAGES_PER_ZONE } from '../src/data/zones.js';
import { cleanOptions } from '../src/data/settings.js';

const T0 = 1764600000000;
const at = (stage, mode = 'stages') => ({ combat: { stage, mode } });

test('every place has a piece: the lands, the strata and their rounds, and each special fight its own', () => {
    for (const [i] of ZONES.entries()) assert.ok(PIECES[pieceFor(at(i * STAGES_PER_ZONE + 5))], `zone ${i}`);
    const heard = new Set();
    for (let i = 0; i < STRATA.length * 2; i++) { const p = pieceFor(at(STRATA_FROM + i * STRATUM_STAGES + 3)); assert.ok(PIECES[p]); heard.add(p); }
    assert.deepEqual([...heard].sort(), ['abyss', 'deep', 'fire', 'heights'], 'the strata change what is heard on the way down');
    assert.equal(pieceFor(at(5)), 'meadow');
    assert.equal(pieceFor(at(5, 'dungeon')), 'dungeon');
    assert.equal(pieceFor(at(5, 'titan')), 'titan');
    assert.equal(pieceFor(at(5, 'clan')), 'titan');
    assert.equal(pieceFor(at(2200, 'unsung')), 'cradle');
    assert.equal(pieceFor(at(2200, 'unsung'), { fight: false }), 'hearth', 'away from the fight\'s tab, the hearth\'s');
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
    assert.ok(tool.includes(`OVERLAP = ${OVERLAP_MS / 1000} `), 'and how long the player crosses a piece over its beginning');
});

test('the game says it has music only when every piece is there', () => {
    const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'music');
    const files = existsSync(dir) ? readdirSync(dir) : [];
    if (MUSIC_READY) for (const id of Object.keys(PIECES)) assert.ok(files.includes(`${id}.mp3`), id);
});

/** A browser's audio as far as the player asks of it: ramps end at once, a file plays `seconds` long. */
function fakeParts({ seconds = 150, refuse = false } = {}) {
    const made = [];
    let t = 0;
    const param = () => ({ value: 0, cancelScheduledValues() {}, setValueAtTime(v) { this.value = v; }, linearRampToValueAtTime(v) { this.value = v; } });
    const node = () => ({ connect: x => x, disconnect() { this.gone = true; }, gain: param() });
    const context = { state: 'running', destination: {}, get currentTime() { return t; }, createGain: node, createMediaElementSource: () => ({ connect: x => x }), resume: () => Promise.resolve() };
    return {
        made, context: null, contexts: 0,
        pass(s) { t += s; for (const a of made) if (!a.paused) a.currentTime = Math.min(a.duration, a.currentTime + s); },
        make: {
            context() { this.n = (this.n || 0) + 1; return context; },
            audio(url) {
                const a = { url, paused: true, currentTime: 0, duration: seconds, handlers: {}, addEventListener(type, fn) { this.handlers[type] = fn; },
                    play() { if (refuse) return Promise.reject(new Error('NotAllowedError')); this.paused = false; return Promise.resolve(); }, pause() { this.paused = true; }, removeAttribute() { this.url = ''; }, load() {} };
                made.push(a);
                return a;
            }
        }
    };
}
const player = (parts, volume) => createMusic({ volume, ready: true, make: parts.make });
/** Let `ms` go by, a tick every quarter second. */
function run(music, parts, clock, ms, piece, inView = true) {
    for (let i = 0; i < ms / 250; i++) { clock.now += 250; parts.pass(0.25); music.tick(clock.now, piece, inView); }
}

test('nothing is made or downloaded before a first touch, at no volume, or with no pieces', () => {
    const clock = { now: T0 };
    for (const [touched, volume, ready] of [[false, 0.5, true], [true, 0, true], [true, 0.5, false]]) {
        const parts = fakeParts();
        const music = createMusic({ volume: () => volume, ready, make: parts.make });
        if (touched) music.unlock();
        run(music, parts, clock, 5000, 'hearth');
        assert.equal(parts.made.length, 0);
        assert.equal(parts.make.n, undefined);
    }
});

test('a place\'s piece comes in once the place has held, crossing slowly, and a tab flicked through changes nothing', () => {
    const parts = fakeParts();
    const music = player(parts, () => 0.5);
    const clock = { now: T0 };
    music.unlock();
    run(music, parts, clock, 1000, 'hearth');
    assert.equal(music.playing, 'hearth', 'the first at once');
    run(music, parts, clock, 2000, 'meadow');
    run(music, parts, clock, 10000, 'hearth');
    assert.equal(parts.made.length, 1, 'two seconds on another tab: the same piece plays on');
    run(music, parts, clock, STEADY_MS + 500, 'meadow');
    assert.equal(music.playing, 'meadow');
    assert.equal(music.decks, 2, 'both, crossing');
    run(music, parts, clock, FADE_MS + 500, 'meadow');
    assert.equal(music.decks, 1);
    assert.equal(parts.made[0].paused, true, 'and the one before is let go');
    assert.equal(parts.made.length, 2);
});

test('a piece goes round by crossing its end over its own beginning', () => {
    const parts = fakeParts({ seconds: 60 });
    const music = player(parts, () => 0.5);
    const clock = { now: T0 };
    music.unlock();
    run(music, parts, clock, 60000 - OVERLAP_MS - 1000, 'cradle');
    assert.equal(parts.made.length, 1);
    run(music, parts, clock, 2000, 'cradle');
    assert.equal(parts.made.length, 2, 'begun again before it ends');
    assert.equal(music.decks, 2);
    run(music, parts, clock, 4 * 60000, 'cradle');
    assert.equal(music.playing, 'cradle');
    assert.ok(music.decks <= 2 && parts.made.filter(a => !a.paused).length <= 2, 'never more than two at a time');
});

test('out of sight, or turned down to nothing, it stops; back, it goes on from where it was', () => {
    const parts = fakeParts();
    let volume = 0.5;
    const music = player(parts, () => volume);
    const clock = { now: T0 };
    music.unlock();
    run(music, parts, clock, 10000, 'abyss');
    const a = parts.made[0];
    run(music, parts, clock, 60000, 'abyss', false);
    assert.equal(a.paused, true);
    assert.equal(music.playing, null);
    const left = a.currentTime;
    assert.ok(left < 12, 'it didn\'t run on unheard');
    run(music, parts, clock, 1000, 'abyss', true);
    assert.equal(a.paused, false);
    assert.equal(music.playing, 'abyss');
    assert.ok(a.currentTime >= left && a.currentTime < left + 3);
    volume = 0;
    run(music, parts, clock, 2000, 'abyss');
    assert.equal(a.paused, true);
    assert.equal(parts.made.length, 1);
});

test('a piece that won\'t play is asked for again later, not every tick', async () => {
    const parts = fakeParts({ refuse: true });
    const music = player(parts, () => 0.5);
    const clock = { now: T0 };
    music.unlock();
    run(music, parts, clock, 250, 'fire');
    await new Promise(r => setTimeout(r, 0));
    run(music, parts, clock, 20000, 'fire');
    await new Promise(r => setTimeout(r, 0));
    assert.equal(parts.made.length, 1);
    run(music, parts, clock, 12000, 'fire');
    assert.equal(parts.made.length, 2);
});
