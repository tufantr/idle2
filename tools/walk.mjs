#!/usr/bin/env node
// The whole game walked through in real browsers: every land, every stratum, a dungeon, the Titan and the Unsung in both its forms,
// each long enough for its scene's slowest show (the Highlands' lightning comes every nine seconds), then every tab and the big
// dialogs. Does the browser live, does anything throw, does a page scroll sideways, and is the piece of music that plays the place's?
// Exits 1 if not. The other tools play the meadow or look in Chromium only: in December 2026 the lightning shut down Safari's engine,
// the whole browser, and nothing had ever been there with it.
//
//   node tools/walk.mjs                              # WebKit (Safari's engine), Firefox and Chromium at 1280 px: about six minutes each
//   node tools/walk.mjs webkit --width=390           # one of them, as a phone
//   node tools/walk.mjs webkit,firefox --places=highland,titan,unsung --each=12    # some places, 12 seconds in each
//
// Firefox is the installed one (Playwright's own doesn't start on the owner's Mac).

import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { serve } from './bootlib.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const opt = Object.fromEntries(args.filter(a => a.startsWith('--')).map(a => a.slice(2).split('=')));
const engines = (args.find(a => !a.startsWith('--')) || 'webkit,firefox,chromium').split(',');
const width = Number(opt.width || 1280);
const phone = width < 600;
const eachMs = Math.max(10.5, Number(opt.each) || 0) * 1000;   // (never shorter: a place's music takes nine seconds to come in)
const only = opt.places ? new Set(opt.places.split(',')) : null;

let pw;
try { pw = createRequire(import.meta.url)('playwright'); } catch { console.error('Playwright is missing: npm i --no-save playwright && npx playwright install chromium webkit'); process.exit(2); }
const START = {
    webkit: () => pw.webkit.launch({ timeout: 150000 }),
    firefox: () => pw.firefox.launch({ channel: 'moz-firefox', headless: true, timeout: 150000 }),
    chromium: () => pw.chromium.launch({ timeout: 150000 })
};

/** In the page: a hero no place can stop, monsters that don't fall at once where a fight should last, and what music is heard. */
function helpers() {
    const begun = new Set();
    const { start, stop } = AudioBufferSourceNode.prototype;
    AudioBufferSourceNode.prototype.start = function (...a) { if (this.loop && this.buffer?.duration > 20) begun.add(this); return start.apply(this, a); };
    AudioBufferSourceNode.prototype.stop = function (...a) { begun.delete(this); return stop.apply(this, a); };
    window.walk = {
        /** The loops that sound, in seconds. */
        heard: () => [...begun].map(s => s.loopEnd - s.loopStart),
        strong() {
            const g = FI.game();
            const s = g.state;
            Object.assign(s.combat, { bestStage: 2250, maxStage: 2200 });
            s.trials.active = null; s.prestige.tokens = 3e43; s.resources.cooked_shark = 60; s.titan.readyAt = 0;
            g.recompute();
            return g;
        },
        lasting(share = 0.9) { const e = FI.game().state.combat.enemy; if (e) { e.maxHp = 1e300; e.hp = 1e300 * share; } },
        stage(stage) {
            const g = walk.strong();
            const c = g.state.combat;
            if (c.mode === 'dungeon') g.leaveDungeon();
            Object.assign(c, { mode: 'stages', stage, farmMode: true, enemy: null });
            FI.switchTab('combat');
            if (!c.active) FI.toggleCombat();
        },
        /** The Titan's or the Unsung's fight, left going to look at it, brought to its end: the next can begin. */
        finish() { const e = FI.game().state.combat.enemy; if (e) { e.maxHp = 1; e.hp = 0.1; } }
    };
}

async function walk(engine, url) {
    const name = `${engine} ${width}`;
    let failed = 0;
    let gone = false;
    const say = (ok, what) => { if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}  ${what}`); return ok; };
    const browser = await START[engine]();
    browser.on('disconnected', () => { gone = true; });
    const context = await browser.newContext({ viewport: { width, height: phone ? 844 : 900 }, hasTouch: phone, isMobile: phone && engine !== 'firefox' });
    await context.addInitScript(helpers);
    const page = await context.newPage();
    page.on('crash', () => { gone = true; });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(`${url}?dev=1`, { waitUntil: 'load', timeout: 120000 });
    await page.waitForFunction(() => window.FI?.game?.()?.state?.combat);
    await page.waitForTimeout(1500);
    await page.evaluate(() => FI.closeModal());
    if (phone) await page.touchscreen.tap(200, 400); else await page.mouse.click(700, 500);   // (the press the sound waits for)

    const places = await page.evaluate(async () => {
        const { zoneForStage } = await import('/src/data/zones.js');
        const { MAX_STAGE } = await import('/src/core/state.js');
        const seen = new Map();
        for (let s = 5; s < Math.min(MAX_STAGE, 1400); s += 5) { const z = zoneForStage(s); const id = z.depth > 0 ? z.stratum : z.id; if (!seen.has(id)) seen.set(id, s); }
        return [...seen];
    });
    const steps = [
        ...places.map(([id, stage]) => [id, `walk.stage(${stage})`]),
        ['dungeon', `walk.strong(); FI.enterDungeon('goblin_warren'); walk.lasting()`],
        ['titan', `{ const g = walk.strong(); if (g.state.combat.mode === 'dungeon') g.leaveDungeon(); FI.challengeTitan(); walk.lasting(); }`],
        ['unsung', `walk.finish()`, `walk.strong(); FI.challengeUnsung(); walk.lasting()`],
        ['unsung risen', `{ const c = FI.game().state.combat; if (c.mode !== 'unsung') { walk.strong(); FI.challengeUnsung(); } walk.lasting(0.499); }`]
    ].filter(([id]) => !only || only.has(id));

    for (const [id, ...does] of steps) {
        const t0 = Date.now();
        try {
            for (const js of does) { await page.evaluate(js); if (does.length > 1) await page.waitForTimeout(js === does.at(-1) ? 0 : 4000); }
            while (Date.now() - t0 < eachMs && !gone) await page.waitForTimeout(200);
            if (gone) throw new Error('gone');
            const at = await page.evaluate(async () => {
                const { pieceFor, PIECE_SECONDS } = await import('/src/data/music.js');
                const c = FI.game().state.combat;
                const piece = pieceFor(FI.game().state, { fight: true });
                return { mode: c.mode, scene: document.querySelector('.battle')?.dataset.scene, piece, right: walk.heard().some(s => Math.abs(s - PIECE_SECONDS[piece]) < 0.01), over: document.documentElement.scrollWidth - innerWidth };
            });
            say(at.right && at.over <= 0, `${id.padEnd(13)} ${at.mode}, scene ${at.scene}; ${at.right ? `"${at.piece}" plays` : `"${at.piece}" DOES NOT PLAY`}${at.over > 0 ? `; ${at.over} px sideways` : ''}`);
        } catch (err) {
            say(false, `${id.padEnd(13)} ${gone ? `the browser shut down after ${((Date.now() - t0) / 1000).toFixed(1)} s` : err.message.slice(0, 200)}`);
            if (gone) break;
        }
    }

    if (!gone && !only) {
        const wide = [];
        let n = 0;
        let where = '';
        try {
            const tabs = await page.evaluate(() => [...document.querySelectorAll('#nav [id^=nav-]')].map(b => b.id.slice(4)));
            for (const id of tabs) {
                where = id;
                await page.evaluate(id => FI.switchTab(id), id);
                await page.waitForTimeout(1300);
                const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
                if (over > 0) wide.push(`${id} ${over} px`);
                n++;
            }
            for (const open of ['openMap', 'openPerks', 'openPrestige', 'openHelp']) {
                where = open;
                if (!(await page.evaluate(f => (typeof FI[f] === 'function' ? (FI[f](), true) : false), open))) continue;
                await page.waitForTimeout(1500);
                await page.evaluate(() => FI.closeModal());
                n++;
            }
            say(!wide.length, `${n} tabs and dialogs${wide.length ? `, sideways: ${wide.join(', ')}` : ''}`);
        } catch (err) { say(false, `the tabs: ${gone ? `the browser shut down at ${where}` : `${where}: ${err.message.slice(0, 200)}`}`); }
    }
    say(!errors.length, errors.length ? `${errors.length} page errors, the first: ${errors[0].slice(0, 300)}` : 'no page errors');
    await browser.close().catch(() => {});
    return failed;
}

const { server, url } = await serve(ROOT);
let failed = 0;
for (const engine of engines) {
    if (!START[engine]) { console.error(`${engine}: not a browser this knows (webkit, firefox, chromium)`); failed++; continue; }
    try { failed += await walk(engine, url); } catch (err) { failed++; console.log(`FAIL ${engine} ${width}  ${err.message.slice(0, 300)}`); }
}
server.close();
console.log(failed ? `${failed} failed` : 'all well');
process.exit(failed ? 1 : 0);
