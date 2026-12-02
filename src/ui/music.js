// The music's player (R36; src/data/music.js says which piece a moment has). Each piece is one file, streamed when it is first wanted and
// never before: a player who keeps the music off downloads none of it. Two decks at most: a piece is looped by starting it again on the
// other deck OVERLAP before its end, its end and its beginning crossing, so it needs no exact loop point; and a new place's piece comes in
// the same way, once the place has held for STEADY (tabs and bosses flick by faster than music should).
//
// It is quiet whenever the page is out of sight, the fight's small window or not, and comes back where it was. On an iPhone it mixes with what the
// player is listening to already (audioSession 'ambient') instead of stopping it. A browser plays nothing before a first touch: unlock().

import { PIECES, MUSIC_READY } from '../data/music.js';

const BASE = 'assets/music/';
export const FADE_MS = 3500;        // one place's piece into the next's
export const OVERLAP_MS = 5000;     // a piece's end over its own beginning
export const STEADY_MS = 5000;      // how long a place holds before its piece is called for
const HUSH_MS = 500;                // out of sight, or turned down to nothing: gone this quickly
const BACK_MS = 1500;               // and back

/**
 * `volume()`: 0 to 1, the player's slider (0 when the game is muted). `ready`: the pieces are there. `make`: the browser's parts, the tests pass their own:
 * { context() -> AudioContext, audio(url) -> HTMLAudioElement }.
 */
export function createMusic({ volume, ready = MUSIC_READY, make = browserParts } = {}) {
    let ctx = null;
    let out = null;
    let unlocked = false;
    let deck = null;        // the one playing, or coming in: { id, audio, gain, endAt }
    const leaving = new Set();
    let wanted = null;
    let wantedAt = 0;
    let level = -1;         // the volume the output was last set to
    let blocked = 0;        // a piece that would not play (a file missing, the browser's no): when to ask again

    const ramp = (param, to, ms) => {
        const t = ctx.currentTime;
        param.cancelScheduledValues(t);
        param.setValueAtTime(param.value, t);
        param.linearRampToValueAtTime(to, t + ms / 1000);
    };

    function begin(id, fadeMs, now) {
        const audio = make.audio(`${BASE}${id}.mp3`);
        const gain = ctx.createGain();
        gain.gain.value = 0;
        ctx.createMediaElementSource(audio).connect(gain).connect(out);
        const next = { id, audio, gain };
        const failed = () => { if (deck === next) { deck = null; blocked = now + 30000; } drop(next); };
        audio.addEventListener('error', failed, { once: true });
        Promise.resolve(audio.play()).catch(failed);
        ramp(gain.gain, 1, fadeMs);
        if (deck) leave(deck, fadeMs, now);
        deck = next;
    }
    function leave(old, ms, now) {
        ramp(old.gain.gain, 0, ms);
        old.endAt = now + ms;
        leaving.add(old);
    }
    function drop(old) {
        leaving.delete(old);
        try { old.audio.pause(); old.gain.disconnect(); old.audio.removeAttribute('src'); old.audio.load(); } catch { /* already gone */ }
    }

    return {
        /** A touch or a key: from now on the browser lets it play. */
        unlock() {
            unlocked = true;
            if (ctx?.state === 'suspended' && level > 0) ctx.resume().catch(() => {});
        },
        /** The game's clock: the piece this moment has (data/music.js pieceFor), and whether the page is in sight. */
        tick(now, piece, inView) {
            if (!ready || !unlocked || !PIECES[piece]) return;
            if (piece !== wanted) { wanted = piece; wantedAt = now; }
            const to = inView ? Math.max(0, Math.min(1, volume())) ** 1.5 : 0;   // (a slider's halfway sounds like half)
            if (!ctx) {
                if (!(to > 0)) return;   // (nothing made, nothing downloaded, until there is something to hear)
                ctx = make.context();
                if (!ctx) { ready = false; return; }
                out = ctx.createGain();
                out.gain.value = 0;
                out.connect(ctx.destination);
            }
            if (to !== level) {
                ramp(out.gain, to, to > 0 ? (level > 0 ? 150 : BACK_MS) : HUSH_MS);
                if (to > 0) ctx.resume?.().catch?.(() => {});
                if (to > 0 && !(level > 0)) { deck?.audio.play()?.catch?.(() => {}); }
                if (!(to > 0)) wantedAt = Math.min(wantedAt, now);
                level = to;
                if (!(to > 0)) this.quietAt = now + HUSH_MS;
            }
            for (const old of [...leaving]) if (now >= old.endAt) drop(old);
            if (!(level > 0)) {   // hushed: once the fade is done nothing plays (a phone's battery), and it goes on from here when it comes back
                if (now >= (this.quietAt || 0)) { for (const old of [...leaving]) drop(old); if (deck && !deck.audio.paused) deck.audio.pause(); }
                return;
            }
            if (now < blocked) return;
            if (!deck) { begin(wanted, BACK_MS, now); return; }
            if (deck.id !== wanted && now - wantedAt >= STEADY_MS && !leaving.size) { begin(wanted, FADE_MS, now); return; }
            const { duration, currentTime } = deck.audio;
            if (deck.id === wanted && duration > OVERLAP_MS / 250 && (duration - currentTime) * 1000 <= OVERLAP_MS && !leaving.size) begin(deck.id, OVERLAP_MS, now);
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
    audio(url) {
        const audio = new Audio();
        audio.preload = 'auto';
        audio.src = url;
        return audio;
    }
};
