// The game's sound as it is heard (src/ui/sound.js LEVELS, December 2026): every effect alone, made as the game makes it and measured as EBU R128 does
// (ffmpeg's ebur128: its loudest moment, 0.4 s) against the music at its own slider's start; it fails when an effect is over the music, or a sound that comes
// many times a minute is less than 10 LU under it. With --play: the real game in a fight, a fast climb and at work, its effects and its music recorded apart
// (each has its own audio context), measured, and a file of each scene as heard written to runs/mix/.
//
//   node tools/mix.mjs                      # every effect alone, in Chromium (--browser=firefox or webkit)
//   node tools/mix.mjs --play               # the three scenes; --music=0.6 --sounds=0.5 for other sliders
//
// Needs ffmpeg and Playwright (tools/shots.mjs says how).

import { spawnSync } from 'node:child_process';
import { mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { serve } from './bootlib.mjs';
import { MUSIC_VOLUME } from '../src/data/music.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'runs', 'mix');
const RATE = 48000;
const UNDER = 10;   // LU under the music: where a sound that comes many times a minute sits at least
const MANY = ['hit', 'hurt', 'kill', 'click', 'tick', 'drop', 'pickup', 'combo', 'dodge', 'eat', 'again', 'equip', 'error'];   // and every skill's work
const { values: opts } = parseArgs({ options: { play: { type: 'boolean' }, browser: { type: 'string', default: 'chromium' }, music: { type: 'string' }, sounds: { type: 'string', default: '1' } } });

/** EBU R128 of a WAV: integrated, the short-term (3 s) median, the momentary (0.4 s) spread and loudest, the peak; and the moments themselves. */
export function loudness(file) {
    const said = spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-i', file, '-af', 'ebur128=framelog=info:peak=sample', '-f', 'null', '-'], { encoding: 'utf8', maxBuffer: 1 << 28 }).stderr;
    if (!said) throw new Error('ffmpeg is missing (brew install ffmpeg)');
    const frames = [...said.matchAll(/t:\s*([\d.]+)\s+TARGET:\S+ LUFS\s+M:\s*(-?[\d.]+)\s+S:\s*(-?[\d.]+)/g)].map(m => ({ t: +m[1], M: +m[2], S: +m[3] }));
    const at = (list, p) => { const s = list.filter(v => v > -70).sort((a, b) => a - b); return s.length ? s[Math.min(s.length - 1, Math.floor(p * s.length))] : -Infinity; };
    const summary = said.slice(said.lastIndexOf('Summary:'));
    const M = frames.map(f => f.M);
    return { I: +summary.match(/I:\s*(-?[\d.]+)/)[1], peak: +summary.match(/Peak:\s*(-?[\d.]+)/)[1], S50: at(frames.filter(f => f.t >= 3).map(f => f.S), 0.5),
        M50: at(M, 0.5), M90: at(M, 0.9), Mmax: Math.max(...M.filter(v => v > -70), -Infinity), frames };
}

/** The music at its slider's start: the files' own loudness, at the player's volume (a slider's x is heard at x^1.5, ui/music.js). */
function musicAtStart() {
    const dir = join(ROOT, 'assets', 'music');
    const files = readdirSync(dir).filter(f => f.endsWith('.mp3'));
    const mean = files.reduce((sum, f) => sum + loudness(join(dir, f)).I, 0) / files.length;
    return mean + 20 * Math.log10(MUSIC_VOLUME ** 1.5);
}

/** 16-bit stereo. */
function wav(left, right, rate) {
    const n = left.length, buf = Buffer.alloc(44 + n * 4);
    buf.write('RIFF', 0); buf.writeUInt32LE(36 + n * 4, 4); buf.write('WAVEfmt ', 8); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(2, 22);
    buf.writeUInt32LE(rate, 24); buf.writeUInt32LE(rate * 4, 28); buf.writeUInt16LE(4, 32); buf.writeUInt16LE(16, 34); buf.write('data', 36); buf.writeUInt32LE(n * 4, 40);
    const s = v => Math.round(Math.max(-1, Math.min(1, v)) * 32767);
    for (let k = 0; k < n; k++) { buf.writeInt16LE(s(left[k]), 44 + k * 4); buf.writeInt16LE(s(right[k]), 46 + k * 4); }
    return buf;
}
const floats = b64 => { const b = Buffer.from(b64, 'base64'); return new Float32Array(b.buffer, b.byteOffset, b.length / 4); };
// (in the page: samples to base64, a piece at a time)
const PACK = 'f => { let s = ""; const u = new Uint8Array(f.buffer, f.byteOffset, f.byteLength); for (let k = 0; k < u.length; k += 0x8000) s += String.fromCharCode(...u.subarray(k, k + 0x8000)); return btoa(s); }';

const pw = createRequire(join(ROOT, 'tools', 'shots.mjs'))('playwright');
mkdirSync(OUT, { recursive: true });
const music = musicAtStart();
const { server, url } = await serve(ROOT);
const LAUNCH = {
    chromium: { args: ['--autoplay-policy=no-user-gesture-required'] },
    firefox: { channel: 'moz-firefox', headless: true, timeout: 150000 },   // the installed one (Playwright's own doesn't start on this Mac)
    webkit: {}
};
const browser = await pw[opts.browser].launch(LAUNCH[opts.browser]);
let failed = false;
try {
    if (opts.play) await scenes(); else await alone();
} finally { await browser.close(); server.close(); }
process.exit(failed ? 1 : 0);

/** Every effect by itself, slider at 1, made offline exactly as the game makes it. */
async function alone() {
    const page = await browser.newPage();
    await page.goto(`${url}__nothing.html`);   // (an empty page of the game's own address: the module comes from there)
    const items = await page.evaluate(async () => {
        const { createSound } = await import('/src/ui/sound.js');
        const s = createSound(() => true, () => 1);
        return [...s.names.filter(n => n !== 'work' && n !== 'double'), ...s.voices.map(v => `work:${v}`), 'double:mining'];
    });
    console.log(`The music at its slider's start (${MUSIC_VOLUME * 100}%): ${music.toFixed(1)} LUFS. Each effect alone, in ${opts.browser}, at its loudest moment:`);
    const rows = [];
    for (const item of items) {
        const { left, right } = await page.evaluate(async ({ item, RATE, PACK }) => {
            const pack = eval(PACK);
            const [name, arg] = item.split(':');
            const off = new OfflineAudioContext(2, RATE * 3, RATE);
            Object.defineProperty(off, 'state', { get: () => 'running' });
            off.resume = () => Promise.resolve();
            window.AudioContext = function () { return off; };
            const { createSound } = await import('/src/ui/sound.js');
            const s = createSound(() => true, () => 1);
            s.unlock('click');
            s.play(name, arg ?? (name === 'combo' ? 8 : undefined));
            const made = await off.startRendering();
            return { left: pack(made.getChannelData(0)), right: pack(made.getChannelData(1)) };
        }, { item, RATE, PACK });
        const file = join(OUT, `${item.replace(':', '-')}.wav`);
        writeFileSync(file, wav(floats(left), floats(right), RATE));
        const m = loudness(file);
        const name = item.split(':')[0];
        const need = MANY.includes(name) || name === 'work' ? UNDER : 0;
        const ok = m.Mmax <= music - need;
        if (!ok) failed = true;
        rows.push({ item, loud: m.Mmax, peak: m.peak, line: `${item.padEnd(17)} ${m.Mmax.toFixed(1).padStart(6)} LUFS  ${(m.Mmax - music).toFixed(1).padStart(6)} LU against the music  peak ${m.peak.toFixed(1).padStart(6)} dBFS${ok ? '' : `   <- should be ${need ? `${need} LU ` : ''}under it`}` });
    }
    rows.sort((a, b) => b.loud - a.loud).forEach(r => console.log(r.line));
    writeFileSync(join(OUT, `alone-${opts.browser}.json`), JSON.stringify(rows.map(({ item, loud, peak }) => ({ item, loud, peak })), null, 1));
}

/** The real game, its two contexts recorded apart: each context's output goes through a tap that keeps it, and on to nothing. */
async function scenes() {
    const page = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
    page.on('pageerror', e => { failed = true; console.log('page error:', e.message); });
    await page.addInitScript(() => {
        window.__rec = [];
        const AC = window.AudioContext || window.webkitAudioContext;
        window.AudioContext = class extends AC {
            constructor(...a) {
                super(...a);
                const bus = { music: !!a[0]?.sampleRate, rate: this.sampleRate, chunks: [], times: [] };   // (the music's player asks for its rate: ui/music.js)
                __rec.push(bus);
                this.__tap = super.createGain();
                this.__keep = super.createScriptProcessor(4096, 2, 2);
                this.__tap.connect(this.__keep).connect(super.destination);
                this.__keep.onaudioprocess = e => { bus.chunks.push([new Float32Array(e.inputBuffer.getChannelData(0)), new Float32Array(e.inputBuffer.getChannelData(1))]); bus.times.push(performance.now()); };
            }
            get destination() { return this.__tap; }
        };
    });
    await page.goto(`${url}?dev=1`, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(2500);
    await page.addStyleTag({ content: '#celebrate, #toast-area { display: none !important; }' });
    await page.evaluate(async ({ musicAt, soundsAt }) => {   // a hero well into the game (as tools/shots.mjs has him), sound on, the sliders as asked
        FI.closeModal();
        const { generateEquipment } = await import('/src/core/formulas.js');
        const { xpForLevel } = await import('/src/core/xp.js');
        const { GEAR_TIERS, RARITIES } = await import('/src/data/items.js');
        const g = FI.game(); const s = g.state;
        for (const id of Object.keys(s.skills)) s.skills[id].xp = xpForLevel(id === 'combat' ? 62 : 48);
        s.combat.bestStage = 64; s.combat.maxStage = 58;
        for (const r of Object.keys(s.resources)) s.resources[r] = 240;
        ['Weapon', 'Shield', 'Head', 'Body', 'Legs'].forEach((type, i) => { s.equipped[type] = generateEquipment({ type, tier: 3, power: GEAR_TIERS[2].power, materialName: 'Mithril', rarity: RARITIES[i % 4], source: 'drop' }, s.idCounter++); });
        Object.assign(s.settings, { sound: true, volume: soundsAt, blows: 'all', autoPrestige: false });
        if (musicAt === null) delete s.settings.music; else s.settings.music = musicAt;
        g.markDirty(); g.recompute(); g.setStage(56);
    }, { musicAt: opts.music === undefined ? null : Number(opts.music), soundsAt: Number(opts.sounds) });
    await page.waitForTimeout(1500);
    await page.evaluate(() => FI.closeModal());
    await page.mouse.click(640, 12);   // a press the browser counts
    const marks = {};
    const scene = async (name, setup, settle, seconds) => {
        await page.evaluate(setup);
        await page.waitForTimeout(settle * 1000);   // (a new place's piece comes in after five seconds, over three and a half)
        await page.evaluate(() => FI.closeModal());
        const from = await page.evaluate(() => performance.now());
        await page.waitForTimeout(seconds * 1000);
        marks[name] = [from, await page.evaluate(() => performance.now())];
    };
    await scene('fight', () => { FI.switchTab('combat'); if (!FI.game().state.combat.active) FI.toggleCombat(); }, 10, 40);
    await scene('climb', () => FI.game().setStage(6), 8, 30);   // far under his best: a kill a blow, a boss every few seconds
    await scene('work', () => { const g = FI.game(); if (g.state.combat.active) FI.toggleCombat(); FI.switchTab('mining'); g.startNodeAction('mining', 'mithril_ore'); }, 10, 30);
    const buses = await page.evaluate(() => __rec.map((b, i) => ({ i, music: b.music, rate: b.rate })));
    console.log(`Sliders: the sounds at ${opts.sounds}, the music at ${opts.music ?? `its start (${MUSIC_VOLUME})`}. Integrated, and the moments (0.4 s) half the time / a tenth of the time over:`);
    for (const [name, [from, to]] of Object.entries(marks)) {
        const files = {};
        for (const bus of buses) {
            const { left, right } = await page.evaluate(({ i, from, to, PACK }) => {
                const pack = eval(PACK);
                const b = __rec[i], kept = b.chunks.filter((_, k) => b.times[k] >= from && b.times[k] <= to);
                const join = c => { const all = new Float32Array(kept.length * 4096); kept.forEach((ch, k) => all.set(ch[c], k * 4096)); return all; };
                return { left: pack(join(0)), right: pack(join(1)) };
            }, { i: bus.i, from, to, PACK });
            files[bus.music ? 'music' : 'sounds'] = join(OUT, `${name}-${bus.music ? 'music' : 'sounds'}.wav`);
            writeFileSync(files[bus.music ? 'music' : 'sounds'], wav(floats(left), floats(right), bus.rate));
        }
        const sounds = loudness(files.sounds), heard = files.music ? loudness(files.music) : null;
        const line = (what, m) => `${what.padEnd(7)} ${m.I.toFixed(1).padStart(6)} LUFS   moments ${m.M50.toFixed(1)} / ${m.M90.toFixed(1)}, loudest ${m.Mmax.toFixed(1)}`;
        console.log(`${name.padEnd(6)} ${line('sounds', sounds)}`);
        if (heard) {
            const beside = new Map(heard.frames.map(f => [f.t.toFixed(1), f.M]));
            const over = sounds.frames.filter(f => f.M > (beside.get(f.t.toFixed(1)) ?? Infinity)).length / Math.max(1, sounds.frames.length);
            console.log(`${''.padEnd(6)} ${line('music', heard)}   -> the sounds ${(heard.I - sounds.I).toFixed(1)} LU under it, over it ${(100 * over).toFixed(0)}% of the time`);
            spawnSync('ffmpeg', ['-y', '-hide_banner', '-loglevel', 'error', '-i', files.sounds, '-i', files.music, '-filter_complex',
                '[0]aresample=48000[s];[1]aresample=48000[m];[s][m]amix=inputs=2:normalize=0:duration=shortest', '-b:a', '160k', join(OUT, `${name}-heard.mp3`)]);
        }
    }
    console.log(`Listen: ${OUT}/<scene>-heard.mp3`);
}
