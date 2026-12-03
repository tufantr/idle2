// The music's player (R36; src/data/music.js says which piece a moment has). Each piece is one file, fetched when it is first wanted and never
// before: a player who keeps the music off downloads none of it. The file is a loop already (tools/music.py crossed its end over its own
// beginning, on the beat), a little of it repeated at both ends, so going round is the browser's own exact looping of `seconds` anywhere inside it.
// (Two players crossed live were 80 to 200 ms off the beat in Safari's engine, which doesn't say to the moment where a file is.) A new place's piece
// comes in over the old one's going, once the place has held for STEADY: tabs and bosses flick by faster than music should.
//
// It is quiet whenever the page is out of sight, the fight's small window or not, and comes back where it was. On an iPhone it mixes with what the
// player is listening to already (audioSession 'ambient') instead of stopping it. A browser plays nothing before a first touch (unlock). Whatever
// goes wrong with the sound here stays here: the game's loop calls tick, and hears of nothing.

import { PIECES, PIECE_SECONDS, MUSIC_READY } from '../data/music.js';
import { createWaker } from './sound.js';

const BASE = 'assets/music/';
export const FADE_MS = 3500;        // one place's piece into the next's
export const STEADY_MS = 5000;      // how long a place holds before its piece is called for
export const EDGE = 0.25;           // s of the loop repeated at each end of the file (tools/music.py): where in it the loop begins
export const HUSH_MS = 500;         // out of sight, or turned down to nothing: gone this quickly
export const BACK_MS = 1500;        // and back
export const STEP_MS = 150;         // a step of the slider
export const RETRY_MS = 30000;      // a piece that would not come is asked for again after this
export const STALL_MS = 30000;      // a download that stands still for this long is given up
export const RATE = 32000;          // Hz of the files (tools/music.py), and so of the whole player: nothing is converted as a piece is unpacked

/**
 * `volume()`: 0 to 1, the player's slider (0 when the game is muted). `ready`: the pieces are there. `make`: the browser's parts, the tests pass their own:
 * { context() -> AudioContext, piece(url, ctx) -> a promise of its AudioBuffer, free(AudioBuffer), kept: how many pieces stay unpacked }.
 */
export function createMusic({ volume, ready = MUSIC_READY, make = browserParts, seconds = PIECE_SECONDS } = {}) {
    let ctx = null;
    let out = null;
    let unlocked = false;
    let deck = null;                // what plays, or is coming in: { id, source, gain }
    const leaving = new Set();      // what fades: the same, with `endAt`
    const unpacked = new Map();     // id -> AudioBuffer, the last `make.kept`
    let fetching = null;            // the piece on its way: its id
    let wanted = null;
    let wantedAt = 0;
    let level = -1;                 // the volume the output was last set to
    let quietAt = 0;                // hushed: when the fade is done and nothing needs to run
    let resting = false;            // the context put to sleep
    let blocked = 0;                // a piece that would not come (a file missing, no line): when to ask again
    let failures = 0;
    const wake = createWaker();

    // A volume and where it is going: reckoned here and never read from the browser, as Firefox says the default, 1, of one whose plans were just cancelled (a piece would come in
    // at full volume). The browser's own objects are kept beside it: Safari makes new ones for the same node as it likes.
    function fader(level) {
        const node = ctx.createGain();
        node.gain.value = level;
        return { node, param: node.gain, from: level, to: level, start: 0, end: 0 };
    }
    function glide(f, to, ms) {
        const start = ctx.currentTime;
        const from = start >= f.end ? f.to : f.from + (f.to - f.from) * (start - f.start) / (f.end - f.start);
        const end = start + ms / 1000;
        f.param.cancelScheduledValues(start);
        f.param.setValueAtTime(from, start);
        f.param.linearRampToValueAtTime(to, end);
        Object.assign(f, { from, to, start, end });
    }
    function open() {
        if (ctx || !ready) return;
        try {
            ctx = make.context();
            if (ctx) { out = fader(0); out.node.connect(ctx.destination); }
        } catch { ctx = null; }
        if (!ctx) ready = false;   // (no sound to be had here: the game goes on without music)
    }
    function stop(old) {
        leaving.delete(old);
        try { old.source.stop(); old.source.disconnect(); old.gain.node.disconnect(); } catch { /* already gone */ }
        tidy();
    }
    /** Let the pieces unpacked longest ago go, past the number kept: never one that sounds or is wanted. */
    function tidy() {
        const used = new Set([wanted, deck?.id, ...[...leaving].map(d => d.id)]);
        for (const [id, buffer] of [...unpacked]) if (unpacked.size > make.kept && !used.has(id)) { unpacked.delete(id); make.free?.(buffer); }
    }
    function fetchPiece(id, now) {
        if (fetching) return;
        fetching = id;
        make.piece(`${BASE}${id}.mp3`, ctx).then(buffer => {
            unpacked.set(id, buffer);
            tidy();
        }, () => { blocked = now + RETRY_MS; }).finally(() => { fetching = null; });
    }
    /** How long a piece goes before it comes round: as it was made, or as long as the file is that came (a newer game's, put there while this page was open). */
    function loopOf(id, buffer) {
        const long = buffer.duration - 2 * EDGE;
        return Math.abs(long - seconds[id]) < 0.2 ? seconds[id] : Math.max(1, long);
    }
    /** A piece from its beginning, over what plays. */
    function begin(id, now, fadeMs) {
        const buffer = unpacked.get(id);
        unpacked.delete(id);
        unpacked.set(id, buffer);   // (the last used goes last: the one before it is let go first)
        const source = ctx.createBufferSource();
        const gain = fader(0);
        source.buffer = buffer;
        source.loop = true;
        source.loopStart = EDGE;
        source.loopEnd = EDGE + loopOf(id, buffer);
        source.connect(gain.node).connect(out.node);
        source.start(0, EDGE);
        glide(gain, 1, fadeMs);
        if (deck) { glide(deck.gain, 0, fadeMs); deck.endAt = now + fadeMs; leaving.add(deck); }
        deck = { id, source, gain };
    }

    /** Something broke: all of it is let go, and begun again later; the third time is the last of this visit. */
    function startOver(now) {
        for (const d of [deck, ...leaving]) { try { d?.source.stop(); } catch { /* it never began */ } }
        try { ctx?.close?.()?.catch?.(() => {}); } catch { /* closed already */ }
        ctx = out = deck = null;
        leaving.clear();
        level = -1;
        resting = false;
        blocked = now + RETRY_MS;
        if (++failures >= 3) ready = false;
    }

    function step(now, piece, inView) {
        if (piece !== wanted) { wanted = piece; wantedAt = now; }
        const to = inView ? Math.max(0, Math.min(1, volume())) ** 1.5 : 0;   // (a slider's halfway sounds like half)
        if (!ctx) {
            if (!(to > 0) || now < blocked) return;   // (nothing made, nothing downloaded, until there is something to hear)
            open();
            if (!ctx) return;
        }
        if (to !== level) {
            const back = to > 0 && !(level > 0);
            if (back) { resting = false; ctx.resume?.()?.catch?.(() => {}); }   // (asked whatever its state says: it may be on its way to sleep)
            glide(out, to, back ? BACK_MS : to > 0 ? STEP_MS : HUSH_MS);
            if (!(to > 0)) { wantedAt = Math.min(wantedAt, now); quietAt = now + HUSH_MS; }
            level = to;
        }
        for (const old of [...leaving]) if (now >= old.endAt) stop(old);
        if (!(level > 0)) {   // hushed: once the fade is done nothing runs (a phone's battery), and it goes on from there when it comes back
            if (now >= quietAt && !resting) { resting = true; for (const old of [...leaving]) stop(old); ctx.suspend?.()?.catch?.(() => {}); }
            return;
        }
        wake(ctx, 'clock', 1000);   // (stopped by something else, a call on a phone: asked again every second until it runs)
        if (deck?.id === wanted || (deck && now - wantedAt < STEADY_MS)) return;
        if (!unpacked.has(wanted)) { if (now >= blocked) fetchPiece(wanted, now); return; }   // (what plays goes on until the next is here)
        if (!leaving.size) begin(wanted, now, deck ? FADE_MS : BACK_MS);
    }

    return {
        /** A press the browser counts (main.js; `by`: the event's type): from now on it lets the music play. */
        unlock(by) {
            unlocked = true;
            if (!(volume() > 0)) return;
            open();
            if (!resting) wake(ctx, by);
        },
        /** The game's clock (one that never goes back): the piece this moment has (data/music.js pieceFor), and whether the page is in sight. */
        tick(now, piece, inView) {
            if (!ready || !unlocked || !PIECES[piece]) return;
            try { step(now, piece, inView); } catch { startOver(now); }
        },
        /** What plays now, for the tests and the curious. */
        get playing() { return ready && level > 0 ? deck?.id || null : null; },
        get decks() { return (deck ? 1 : 0) + leaving.size; }
    };
}

export const browserParts = {
    // the menus' piece and a place's, so a look at another tab unpacks nothing again: some 40 MB each; on a small phone, and on a touch screen that doesn't say how much memory it
    // has (an iPhone), the one that plays
    kept: (globalThis.navigator?.deviceMemory ?? (globalThis.matchMedia?.('(pointer: coarse)').matches ? 4 : 8)) <= 4 ? 1 : 2,
    stallMs: STALL_MS,
    context() {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        try { if (navigator.audioSession) navigator.audioSession.type = 'ambient'; } catch { /* only Safari has it */ }
        try { return new AC({ latencyHint: 'playback', sampleRate: RATE }); } catch { return new AC(); }   // (a browser that only knows its own rate converts them)
    },
    async piece(url, ctx) {
        const quit = new AbortController();
        let timer = null;
        const alive = () => { clearTimeout(timer); timer = setTimeout(() => quit.abort(), this.stallMs); };   // (by how long it stands still, not how long it takes: a slow line gets its piece)
        try {
            alive();
            const res = await fetch(url, { signal: quit.signal });
            if (!res.ok) throw new Error(`${url}: ${res.status}`);
            const parts = [];
            for (const reader = res.body.getReader(); ;) {
                const { done, value } = await reader.read();
                if (done) break;
                parts.push(value);
                alive();
            }
            clearTimeout(timer);
            return await ctx.decodeAudioData(await new Blob(parts).arrayBuffer());
        } finally { clearTimeout(timer); }
    },
    /** A piece let go: its samples given back there and then. (Firefox kept them, 40 MB a piece, as long as the page was open.) */
    free(buffer) {
        try {
            for (let c = 0; c < buffer.numberOfChannels; c++) {
                const samples = buffer.getChannelData(c).buffer;
                if (samples.transfer) samples.transfer(0); else structuredClone(samples, { transfer: [samples] });
            }
        } catch { /* in the browser's own time, then */ }
    }
};
