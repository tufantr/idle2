// The music's player (R36; src/data/music.js says which piece a moment has). Each piece is one file, fetched when it is first wanted and never
// before: a player who keeps the music off downloads none of it. The file is a loop already (tools/music.py crossed its end over its own
// beginning, on the beat), a little of it repeated at both ends, so going round is the browser's own exact looping of `seconds` anywhere inside it.
// (Two players crossed live were 80 to 200 ms off the beat in Safari's engine, which doesn't say to the moment where a file is.) A new place's piece
// comes in over the old one's going, once the place has held for STEADY: tabs and bosses flick by faster than music should.
//
// It is quiet whenever the page is out of sight, the fight's small window or not, and comes back where it was. On an iPhone it mixes with what the
// player is listening to already (audioSession 'ambient') instead of stopping it. A browser plays nothing before a first touch (unlock).

import { PIECES, PIECE_SECONDS, MUSIC_READY } from '../data/music.js';

const BASE = 'assets/music/';
export const FADE_MS = 3500;        // one place's piece into the next's
export const STEADY_MS = 5000;      // how long a place holds before its piece is called for
export const EDGE = 0.25;           // s of the loop repeated at each end of the file (tools/music.py): where in it the loop begins
const HUSH_MS = 500;                // out of sight, or turned down to nothing: gone this quickly
const BACK_MS = 1500;               // and back
const RETRY_MS = 30000;             // a piece that would not come is asked for again after this
const KEPT = 2;                     // pieces kept unpacked: the menus' and a place's, so a look at another tab unpacks nothing again (some 35 MB each)
const RATE = 32000;                 // Hz they are unpacked at: all an MP3 of this size holds, in a quarter less room than the usual 44,100

/**
 * `volume()`: 0 to 1, the player's slider (0 when the game is muted). `ready`: the pieces are there. `make`: the browser's parts, the tests pass their own:
 * { context() -> AudioContext, piece(url, ctx) -> a promise of its AudioBuffer }.
 */
export function createMusic({ volume, ready = MUSIC_READY, make = browserParts, seconds = PIECE_SECONDS } = {}) {
    let ctx = null;
    let out = null;
    let unlocked = false;
    let deck = null;                // what plays, or is coming in: { id, source, gain }
    const leaving = new Set();      // what fades: the same, with `endAt`
    const unpacked = new Map();     // id -> AudioBuffer, the last KEPT
    let fetching = null;            // the piece on its way: its id
    let wanted = null;
    let wantedAt = 0;
    let level = -1;                 // the volume the output was last set to
    let quietAt = 0;                // hushed: when the fade is done and nothing needs to run
    let resting = false;            // the context put to sleep
    let blocked = 0;                // a piece that would not come (a file missing, no line): when to ask again

    const ramp = (param, to, ms) => {
        const t = ctx.currentTime;
        param.cancelScheduledValues(t);
        param.setValueAtTime(param.value, t);
        param.linearRampToValueAtTime(to, t + ms / 1000);
    };
    const wakeUp = () => { resting = false; ctx.resume?.().catch?.(() => {}); };
    function open() {
        if (ctx || !ready) return;
        ctx = make.context();
        if (!ctx) { ready = false; return; }
        out = ctx.createGain();
        out.gain.value = 0;
        out.connect(ctx.destination);
    }
    function stop(old) {
        leaving.delete(old);
        try { old.source.stop(); old.source.disconnect(); old.gain.disconnect(); } catch { /* already gone */ }
    }
    function fetchPiece(id, now) {
        if (fetching) return;
        fetching = id;
        make.piece(`${BASE}${id}.mp3`, ctx).then(buffer => {
            unpacked.set(id, buffer);
            for (const old of [...unpacked.keys()]) if (unpacked.size > KEPT && old !== id && old !== deck?.id) unpacked.delete(old);
        }, () => { blocked = now + RETRY_MS; }).finally(() => { fetching = null; });
    }
    /** A piece from its beginning, over what plays. */
    function begin(id, now, fadeMs) {
        const buffer = unpacked.get(id);
        unpacked.delete(id);
        unpacked.set(id, buffer);   // (the last used goes last: the one before it is let go first)
        const source = ctx.createBufferSource();
        const gain = ctx.createGain();
        gain.gain.value = 0;
        source.buffer = buffer;
        source.loop = true;
        source.loopStart = EDGE;
        source.loopEnd = EDGE + (seconds[id] || Math.max(1, buffer.duration - 2 * EDGE));
        source.connect(gain).connect(out);
        source.start(0, EDGE);
        ramp(gain.gain, 1, fadeMs);
        if (deck) { ramp(deck.gain.gain, 0, fadeMs); deck.endAt = now + fadeMs; leaving.add(deck); }
        deck = { id, source, gain };
    }

    return {
        /** A touch or a key: from now on the browser lets it play. */
        unlock() {
            unlocked = true;
            if (!(volume() > 0)) return;
            open();
            if (ctx && !resting && ctx.state !== 'running') wakeUp();
        },
        /** The game's clock: the piece this moment has (data/music.js pieceFor), and whether the page is in sight. */
        tick(now, piece, inView) {
            if (!ready || !unlocked || !PIECES[piece]) return;
            if (piece !== wanted) { wanted = piece; wantedAt = now; }
            const to = inView ? Math.max(0, Math.min(1, volume())) ** 1.5 : 0;   // (a slider's halfway sounds like half)
            if (!ctx) {
                if (!(to > 0)) return;   // (nothing made, nothing downloaded, until there is something to hear)
                open();
                if (!ctx) return;
            }
            if (to !== level) {
                if (to > 0 && !(level > 0)) wakeUp();
                ramp(out.gain, to, to > 0 ? (level > 0 ? 150 : BACK_MS) : HUSH_MS);
                if (!(to > 0)) { wantedAt = Math.min(wantedAt, now); quietAt = now + HUSH_MS; }
                level = to;
            }
            for (const old of [...leaving]) if (now >= old.endAt) stop(old);
            if (!(level > 0)) {   // hushed: once the fade is done nothing runs (a phone's battery), and it goes on from there when it comes back
                if (now >= quietAt && !resting) { resting = true; for (const old of [...leaving]) stop(old); ctx.suspend?.().catch?.(() => {}); }
                return;
            }
            if (deck?.id === wanted || (deck && now - wantedAt < STEADY_MS)) return;
            if (!unpacked.has(wanted)) { if (now >= blocked) fetchPiece(wanted, now); return; }   // (what plays goes on until the next is here)
            if (!leaving.size) begin(wanted, now, deck ? FADE_MS : BACK_MS);
        },
        /** What plays now, for the tests and the curious. */
        get playing() { return level > 0 ? deck?.id || null : null; },
        get decks() { return (deck ? 1 : 0) + leaving.size; }
    };
}

const browserParts = {
    context() {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        try { if (navigator.audioSession) navigator.audioSession.type = 'ambient'; } catch { /* only Safari has it */ }
        return new AC({ latencyHint: 'playback' });
    },
    async piece(url, ctx) {
        const res = await fetch(url);
        if (!res.ok) throw new Error(`${url}: ${res.status}`);
        const file = await res.arrayBuffer();
        let at = ctx;
        try { at = new OfflineAudioContext(2, 1, RATE); } catch { /* a browser that only unpacks at its own rate */ }
        return at.decodeAudioData(file);
    }
};
