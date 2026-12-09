// Sound and touch: every action answers with a short synthesized sound (Web Audio, no files) and,
// on a phone, a tap of the motor. Nothing plays until the player has interacted once (browsers
// insist), and each has its own setting. Sounds are built from oscillators and filtered noise, so
// they are tiny, instant and never out of tune with each other.

import { inSight } from './smallwindow.js';

const MAX_PER_WINDOW = 5;     // a background tab catching up can fire hundreds of events at once
const WINDOW_MS = 120;
const MASTER_VOLUME = 0.42;

/**
 * The mix: each sound's level, in dB against the sound as it is built below. Set in December 2026, when the owner found the sounds drowned the music, by measuring
 * every one as heard (EBU R128, `node tools/mix.mjs`) against the music at its own slider's start (about -32 LUFS): the more often a sound comes, the further
 * under the music it sits. A blow, forty a minute in a fight, some 12 LU under; a crit, a coin or a find 6 to 8; a level, a boss or a fanfare 1 to 4. A sound
 * that isn't here (a skill's work, a click, a drop, a footfall) was that far under already and keeps its level. Nothing is louder than it was.
 */
export const LEVELS = Object.freeze({
    hit: -11.5, hurt: -12.5, crit: -10.5, kill: -3, double: -3,
    coin: -4.5, buy: -4.5, gold: -4, craft: -3.5, anvil: -7, upgrade: -4, gem: -5, chance: -5.5, perfect: -5, rare: -4.5, pet: -4,
    levelUp: -6.5, unlock: -4, chest: -3.5, achievement: -2, victory: -4.5, defeat: -5.5, boss: -15,
    epic: -4.5, legendary: -3.5, mythic: -4.5, radiance: -4.5, prestige: -5.5
});

/**
 * Wakes an audio context. A browser starts no sound before a press it counts (a mouse button or a key going down, a finger lifted, a click; never a finger going down), and an
 * ask it doesn't count is simply never answered. So no ask waits for the one before it: until December 2026 one did, the finger's, and phones had no sounds. Each kind of
 * press (`by`) asks at most four times a second, as an auto-clicker presses thousands of times.
 */
export function createWaker() {
    const asked = {};   // what asked -> when it last did
    return (ctx, by = 'game', everyMs = 250) => {
        if (!ctx || ctx.state === 'running' || ctx.state === 'closed') return;   // ('suspended', or an iPhone's 'interrupted' after a call)
        const now = performance.now();
        if (now - (asked[by] ?? -Infinity) < everyMs) return;
        asked[by] = now;
        try { ctx.resume()?.catch?.(() => {}); } catch { /* not this time */ }
    };
}

export function createSound(isOn, volume = () => 1, canBuzz = () => false) {
    let ctx = null;
    let master = null;
    let noiseBuffer = null;
    let recent = [];
    let unlocked = false;
    let none = false;
    let trim = 1;   // the level of the sound being made (LEVELS), as a factor of its gains: set as play() makes it

    function ensure() {
        if (ctx) return ctx;
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC || none) return null;
        try { ctx = new AC(); } catch { none = true; return null; }   // (no sound to be had here)
        master = ctx.createGain();
        master.gain.value = MASTER_VOLUME * volume();
        // A gentle high shelf keeps the synth sounds from being shrill on phone speakers.
        const shelf = ctx.createBiquadFilter();
        shelf.type = 'highshelf';
        shelf.frequency.value = 5000;
        shelf.gain.value = -6;
        master.connect(shelf).connect(ctx.destination);
        noiseBuffer = ctx.createBuffer(1, ctx.sampleRate * 0.5, ctx.sampleRate);
        const data = noiseBuffer.getChannelData(0);
        for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
        return ctx;
    }

    /** Called at the player's presses (`by`: the event's type): creates the audio context and wakes it. */
    const wake = createWaker();
    function unlock(by) {
        unlocked = true;
        wake(ensure(), by);
    }

    /** Room for one more answer in this moment? Never before the first gesture or out of sight (`own`: the player's press in the fight's small window, the page behind it hidden). */
    function roomNow(own) {
        if (!unlocked || (document.hidden && !(own && inSight()))) return false;
        const now = performance.now();
        recent = recent.filter(t => now - t < WINDOW_MS);
        if (recent.length >= MAX_PER_WINDOW) return false;
        recent.push(now);
        return true;
    }
    function audible() {
        if (!isOn()) return false;
        const c = ensure();
        return !!c && c.state === 'running';
    }
    /** A tap of the motor, on a device that has one. */
    function buzz(name) {
        const pattern = HAPTICS[name];
        if (pattern && canBuzz() && navigator.vibrate && window.matchMedia?.('(hover: none)').matches) { try { navigator.vibrate(pattern); } catch { /* not supported */ } }
    }

    // ----- building blocks -----

    /** A tone: `type` wave from `f0` to `f1` Hz over `ms`, with an attack and an exponential release. */
    function tone({ type = 'sine', f0 = 440, f1 = f0, ms = 120, gain = 0.3, at = 0, attack = 0.004, curve = 'exp' }) {
        const t = ctx.currentTime + at;
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(f0, t);
        if (f1 !== f0) {
            if (curve === 'exp') osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + ms / 1000);
            else osc.frequency.linearRampToValueAtTime(f1, t + ms / 1000);
        }
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(gain * trim, t + attack);
        g.gain.exponentialRampToValueAtTime(0.0001, t + ms / 1000);
        osc.connect(g).connect(master);
        osc.start(t);
        osc.stop(t + ms / 1000 + 0.02);
    }

    /** A burst of noise through a filter: thuds, whooshes, crackles. */
    function noise({ ms = 80, gain = 0.25, at = 0, filter = 'lowpass', f0 = 800, f1 = f0, q = 0.8 }) {
        const t = ctx.currentTime + at;
        const src = ctx.createBufferSource();
        src.buffer = noiseBuffer;
        const flt = ctx.createBiquadFilter();
        flt.type = filter;
        flt.Q.value = q;
        flt.frequency.setValueAtTime(f0, t);
        if (f1 !== f0) flt.frequency.exponentialRampToValueAtTime(Math.max(40, f1), t + ms / 1000);
        const g = ctx.createGain();
        g.gain.setValueAtTime(gain * trim, t);
        g.gain.exponentialRampToValueAtTime(0.0001, t + ms / 1000);
        src.connect(flt).connect(g).connect(master);
        src.start(t);
        src.stop(t + ms / 1000 + 0.02);
    }

    const vary = (f, cents = 60) => f * Math.pow(2, ((Math.random() * 2 - 1) * cents) / 1200);
    const NOTE = n => 440 * Math.pow(2, (n - 69) / 12); // MIDI note number to Hz

    // ----- the sounds -----

    // A finished action, in each skill's own voice (a clink, a chop, a bubble), about as loud as the plain one they replace.
    const VOICES = {
        action() { noise({ ms: 60, gain: 0.14, filter: 'bandpass', f0: vary(1400, 120), q: 2 }); tone({ type: 'triangle', f0: vary(520, 90), f1: 380, ms: 70, gain: 0.1 }); },
        mining() { noise({ ms: 30, gain: 0.12, filter: 'highpass', f0: 3200 }); tone({ type: 'triangle', f0: vary(2200, 70), f1: 1900, ms: 110, gain: 0.05 }); tone({ type: 'sine', f0: vary(3300, 70), ms: 70, gain: 0.03 }); tone({ type: 'sine', f0: 150, f1: 90, ms: 60, gain: 0.09 }); },
        woodcutting() { noise({ ms: 70, gain: 0.14, filter: 'bandpass', f0: vary(520, 100), f1: 240, q: 1.6 }); tone({ type: 'triangle', f0: vary(210, 60), f1: 120, ms: 90, gain: 0.11 }); },
        hunting() { tone({ type: 'triangle', f0: vary(330, 60), f1: 240, ms: 110, gain: 0.11 }); noise({ ms: 120, gain: 0.07, filter: 'bandpass', f0: 3000, f1: 1200, q: 1 }); },   // a bowstring, and the arrow
        fishing() { tone({ type: 'sine', f0: vary(240, 60), f1: 620, ms: 90, gain: 0.13 }); noise({ ms: 130, gain: 0.06, filter: 'lowpass', f0: 1200, f1: 300, at: 0.03 }); },   // a plop, and the water closing
        cooking() { noise({ ms: 170, gain: 0.15, filter: 'highpass', f0: 4200, f1: 6000 }); noise({ ms: 60, gain: 0.1, filter: 'bandpass', f0: 2200, q: 3, at: 0.05 }); },   // a sizzle
        firemaking() { for (const at of [0, 0.05, 0.11]) noise({ ms: 28, gain: 0.16, filter: 'bandpass', f0: vary(2600, 300), q: 2.5, at }); tone({ type: 'sine', f0: 90, f1: 70, ms: 140, gain: 0.09 }); },   // the logs crackle
        alchemy() { tone({ type: 'sine', f0: vary(340, 80), f1: 760, ms: 90, gain: 0.11 }); tone({ type: 'sine', f0: vary(520, 80), f1: 1100, ms: 70, gain: 0.08, at: 0.07 }); },   // bubbles rising
        smithing() { noise({ ms: 40, gain: 0.16, filter: 'highpass', f0: 2400 }); tone({ type: 'triangle', f0: vary(880, 40), ms: 160, gain: 0.08 }); tone({ type: 'sine', f0: vary(1320, 40), ms: 110, gain: 0.05 }); },   // metal on metal
        crafting() { tone({ type: 'triangle', f0: vary(2600, 60), f1: 2100, ms: 50, gain: 0.13 }); tone({ type: 'sine', f0: vary(3900, 60), ms: 60, gain: 0.08, at: 0.06 }); noise({ ms: 20, gain: 0.12, filter: 'highpass', f0: 5000 }); },   // a jeweller's tap
        agility() { for (const at of [0, 0.09]) { noise({ ms: 45, gain: 0.14, filter: 'lowpass', f0: 700, f1: 200, at }); tone({ type: 'sine', f0: vary(130, 60), f1: 80, ms: 60, gain: 0.1, at }); } }   // two footfalls
    };

    const SOUNDS = {
        click() { tone({ type: 'triangle', f0: vary(1800, 40), f1: 1200, ms: 45, gain: 0.12 }); noise({ ms: 25, gain: 0.08, filter: 'highpass', f0: 3000 }); },
        tick() { tone({ type: 'sine', f0: vary(900, 80), ms: 40, gain: 0.08 }); },
        // a finished action, in `voice`'s voice; `double`: two came of it, and a bright note says so
        work(voice) { (VOICES[voice] || VOICES.action)(); },
        double(voice) { SOUNDS.work(voice); tone({ type: 'sine', f0: 1320, f1: 1760, ms: 120, gain: 0.14, at: 0.05 }); },
        hit() { tone({ type: 'sine', f0: vary(190), f1: 55, ms: 110, gain: 0.5 }); noise({ ms: 50, gain: 0.22, filter: 'lowpass', f0: 1800, f1: 300 }); },
        crit() { tone({ type: 'sine', f0: vary(240), f1: 50, ms: 160, gain: 0.6 }); tone({ type: 'sawtooth', f0: 900, f1: 180, ms: 90, gain: 0.12 }); noise({ ms: 110, gain: 0.3, filter: 'bandpass', f0: 2600, f1: 500, q: 1.2 }); },
        hurt() { tone({ type: 'sine', f0: vary(140), f1: 45, ms: 150, gain: 0.45 }); noise({ ms: 90, gain: 0.18, filter: 'lowpass', f0: 900, f1: 200 }); },
        dodge() { noise({ ms: 160, gain: 0.2, filter: 'bandpass', f0: 600, f1: 2600, q: 1.5 }); },
        eat() { noise({ ms: 55, gain: 0.18, filter: 'bandpass', f0: vary(900, 80), q: 1.4 }); noise({ ms: 50, gain: 0.14, filter: 'bandpass', f0: vary(700, 80), q: 1.4, at: 0.08 }); tone({ type: 'sine', f0: vary(330, 40), f1: 520, ms: 120, gain: 0.1, at: 0.15 }); },
        kill() { tone({ type: 'square', f0: 420, f1: 140, ms: 120, gain: 0.1 }); noise({ ms: 180, gain: 0.22, filter: 'lowpass', f0: 2400, f1: 200 }); },
        coin() { const f = vary(NOTE(83), 15); tone({ type: 'sine', f0: f, ms: 70, gain: 0.16 }); tone({ type: 'sine', f0: f * 1.335, ms: 260, gain: 0.16, at: 0.07 }); },
        gold() { for (let i = 0; i < 3; i++) tone({ type: 'sine', f0: NOTE(84 + i * 4), ms: 160, gain: 0.12, at: i * 0.045 }); },
        combo(count = 1) { tone({ type: 'triangle', f0: 500 * Math.pow(2, Math.min(30, count) / 24), ms: 60, gain: 0.14 }); },
        drop() { tone({ type: 'triangle', f0: vary(660, 80), f1: 520, ms: 90, gain: 0.12 }); },
        rare() { [0, 4, 7, 12].forEach((n, i) => tone({ type: 'sine', f0: NOTE(79 + n), ms: 220, gain: 0.14, at: i * 0.07 })); noise({ ms: 300, gain: 0.05, filter: 'highpass', f0: 6000 }); },
        // an epic piece: a mystic climb between the rare chime and the legendary fanfare
        epic() { [0, 3, 7, 10, 15].forEach((n, i) => tone({ type: 'sine', f0: NOTE(76 + n), ms: 300, gain: 0.13, at: i * 0.075 })); tone({ type: 'triangle', f0: NOTE(91), ms: 700, gain: 0.06, at: 0.38 }); noise({ ms: 450, gain: 0.05, filter: 'highpass', f0: 7000, at: 0.1 }); },
        // Mythic and Primal: the legendary fanfare an octave down first, a choir's chord swelling under it
        mythic() { [0, 7, 12].forEach((n, i) => tone({ type: 'sine', f0: NOTE(60 + n), ms: 1400, gain: 0.08, attack: 0.25, at: i * 0.05 })); [0, 4, 7, 12, 16, 19, 24].forEach((n, i) => tone({ type: 'triangle', f0: NOTE(67 + n), ms: 460, gain: 0.13, at: 0.15 + i * 0.085 })); noise({ ms: 1200, gain: 0.05, filter: 'highpass', f0: 6000, f1: 10000, at: 0.2 }); },
        legendary() { [0, 4, 7, 12, 16, 19].forEach((n, i) => tone({ type: 'triangle', f0: NOTE(72 + n), ms: 420, gain: 0.14, at: i * 0.08 })); tone({ type: 'sine', f0: NOTE(96), ms: 900, gain: 0.08, at: 0.5 }); },
        // a plainer piece that beats what he wears: a bright step up
        upgrade() { tone({ type: 'sine', f0: NOTE(84), ms: 120, gain: 0.13 }); tone({ type: 'sine', f0: NOTE(91), ms: 300, gain: 0.13, at: 0.09 }); tone({ type: 'triangle', f0: NOTE(72), ms: 200, gain: 0.06, at: 0.09 }); },
        // a dropped piece landing in the dock or in his hands
        pickup() { noise({ ms: 50, gain: 0.1, filter: 'bandpass', f0: 1600, q: 2 }); tone({ type: 'sine', f0: vary(1400, 50), f1: 1900, ms: 80, gain: 0.07, at: 0.02 }); },
        // a legendary upgrade's moment: the light swells (the fanfare plays over it)
        radiance() { tone({ type: 'sine', f0: 110, f1: 220, ms: 900, gain: 0.22, attack: 0.08 }); noise({ ms: 900, gain: 0.06, filter: 'highpass', f0: 5000, f1: 9000, at: 0.05 }); },
        gem() { [0, 7, 12].forEach((n, i) => tone({ type: 'sine', f0: NOTE(88 + n), ms: 200, gain: 0.12, at: i * 0.06 })); },
        // a mini-game chance appears: a soft two-note bell (Settings can turn it off)
        chance() { tone({ type: 'sine', f0: NOTE(88), ms: 420, gain: 0.1 }); tone({ type: 'sine', f0: NOTE(95), ms: 560, gain: 0.08, at: 0.13 }); },
        // a mini-game's Perfect: a quick bright climb with a shimmer
        perfect() { [0, 7, 12, 19].forEach((n, i) => tone({ type: 'sine', f0: NOTE(84 + n), ms: 190, gain: 0.12, at: i * 0.045 })); noise({ ms: 280, gain: 0.05, filter: 'highpass', f0: 7000, at: 0.1 }); },
        levelUp() { [0, 4, 7, 12].forEach((n, i) => tone({ type: 'triangle', f0: NOTE(72 + n), ms: 380, gain: 0.18, at: i * 0.11 })); tone({ type: 'sine', f0: NOTE(84), ms: 700, gain: 0.1, at: 0.33 }); },
        unlock() { [0, 5, 9, 12, 16].forEach((n, i) => tone({ type: 'triangle', f0: NOTE(67 + n), ms: 420, gain: 0.16, at: i * 0.1 })); noise({ ms: 500, gain: 0.05, filter: 'highpass', f0: 5000, at: 0.3 }); },
        achievement() { [0, 7, 12, 19].forEach((n, i) => tone({ type: 'square', f0: NOTE(72 + n), ms: 200, gain: 0.06, at: i * 0.09 })); SOUNDS.gold(); },
        boss() { tone({ type: 'sine', f0: 72, f1: 38, ms: 1400, gain: 0.7, attack: 0.02 }); tone({ type: 'sawtooth', f0: 110, f1: 55, ms: 700, gain: 0.08 }); noise({ ms: 900, gain: 0.25, filter: 'lowpass', f0: 500, f1: 80 }); },
        victory() { [0, 4, 7, 12, 7, 12].forEach((n, i) => tone({ type: 'square', f0: NOTE(72 + n), ms: 220, gain: 0.07, at: i * 0.09 })); [0, 4, 7, 12].forEach((n, i) => tone({ type: 'triangle', f0: NOTE(60 + n), ms: 800, gain: 0.12, at: 0.5 + i * 0.02 })); },
        defeat() { tone({ type: 'triangle', f0: NOTE(64), f1: NOTE(57), ms: 500, gain: 0.2 }); tone({ type: 'triangle', f0: NOTE(60), f1: NOTE(52), ms: 900, gain: 0.2, at: 0.25 }); noise({ ms: 600, gain: 0.1, filter: 'lowpass', f0: 600, f1: 120 }); },
        // the same wall again (systems/walls.js): one soft falling note where the defeat's jingle was
        again() { tone({ type: 'triangle', f0: NOTE(57), f1: NOTE(52), ms: 320, gain: 0.07 }); },
        chest() { noise({ ms: 260, gain: 0.2, filter: 'bandpass', f0: 300, f1: 1400, q: 3 }); [0, 4, 7, 12, 16].forEach((n, i) => tone({ type: 'sine', f0: NOTE(76 + n), ms: 260, gain: 0.13, at: 0.3 + i * 0.07 })); },
        prestige() { tone({ type: 'sawtooth', f0: 110, f1: 1760, ms: 900, gain: 0.08, curve: 'exp' }); [0, 4, 7, 11, 14].forEach((n, i) => tone({ type: 'triangle', f0: NOTE(60 + n), ms: 1400, gain: 0.12, at: 0.8 + i * 0.03 })); noise({ ms: 1200, gain: 0.08, filter: 'highpass', f0: 4000, at: 0.8 }); },
        pet() { [0, 3, 7, 10, 12].forEach((n, i) => tone({ type: 'sine', f0: NOTE(84 + n), ms: 160, gain: 0.12, at: i * 0.06 })); },
        error() { tone({ type: 'square', f0: 160, f1: 120, ms: 160, gain: 0.08 }); },
        equip() { noise({ ms: 90, gain: 0.2, filter: 'bandpass', f0: 1800, f1: 900, q: 1.5 }); tone({ type: 'triangle', f0: 700, f1: 420, ms: 110, gain: 0.12 }); },
        anvil() { noise({ ms: 35, gain: 0.32, filter: 'highpass', f0: 3200 }); tone({ type: 'sine', f0: vary(1650, 40), ms: 520, gain: 0.15 }); tone({ type: 'sine', f0: vary(2470, 60), ms: 340, gain: 0.08 }); tone({ type: 'sine', f0: vary(3950, 80), ms: 200, gain: 0.05 }); tone({ type: 'sine', f0: 110, f1: 70, ms: 90, gain: 0.3 }); },
        craft() { noise({ ms: 70, gain: 0.3, filter: 'highpass', f0: 2500 }); tone({ type: 'sine', f0: vary(2400, 100), f1: 1700, ms: 140, gain: 0.14 }); },
        buy() { SOUNDS.coin(); noise({ ms: 60, gain: 0.1, filter: 'bandpass', f0: 1200, q: 2, at: 0.08 }); }
    };

    /** Vibration patterns (ms) for phones; nothing on devices without a motor. */
    const HAPTICS = { perfect: [10, 20, 10], hit: 8, crit: 22, hurt: 14, kill: [12, 30, 12], levelUp: [20, 40, 20, 40, 30], unlock: [20, 40, 30], boss: [40, 60, 40], legendary: [15, 30, 15, 30, 40], mythic: [20, 40, 20, 40, 20, 60], epic: [12, 24, 12], upgrade: [10, 20, 10], chest: [10, 40, 20], victory: [20, 40, 20], prestige: [30, 50, 30, 50, 60] };

    return {
        unlock,
        /** Play a named sound and buzz, where there is a pattern for it, each by its own switch. Unknown names are ignored. `own`: it answers the player's own press. */
        play(name, arg, { own = false } = {}) {
            const fn = SOUNDS[name];
            if (!fn || (!isOn() && !(canBuzz() && HAPTICS[name])) || !roomNow(own)) return;
            if (audible()) {
                master.gain.value = MASTER_VOLUME * Math.max(0, Math.min(1, volume()));   // the Settings slider
                trim = 10 ** ((LEVELS[name] ?? 0) / 20);   // (what it calls on, as the achievement's gold, is at its level)
                try { fn(arg); } catch { /* an odd browser state is not worth a crash */ }
            }
            buzz(name);
        },
        /** The motor alone: the answer to its own switch turned on. */
        buzz,
        names: Object.keys(SOUNDS),
        voices: Object.keys(VOICES)
    };
}
