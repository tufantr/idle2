#!/usr/bin/env node
// The fight's small window (src/ui/smallwindow.js) opened and played in a real browser: out of the page and back, at every size
// a player may give it, with the page in sight, behind another tab and left alone. Pictures go to shots/smallwindow-*.png
// (git-ignored); it exits 1 on a failed check or a page error.
//
//   node tools/smallwindow.mjs                     # Playwright's Chromium
//   node tools/smallwindow.mjs --channel=chrome    # the installed Chrome

import { mkdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromiumOrExit, serve } from './bootlib.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'shots');
const channel = process.argv.slice(2).find(a => a.startsWith('--channel='))?.slice(10);
const SIZES = [[440, 300], [360, 220], [300, 170], [240, 120], [240, 60], [700, 420]];
const REST_MS = 33000;   // (src/ui/saver.js REST_AFTER_MS, and a little)

await mkdir(OUT, { recursive: true });
const { server, url } = await serve(ROOT);
const browser = await chromiumOrExit().launch({ ...(channel ? { channel } : {}), timeout: 120000 });
const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const page = await context.newPage();
page.setDefaultTimeout(60000);
const errors = [];
const listen = (p, name) => { p.on('pageerror', e => errors.push(`${name}: ${e.message}`)); p.on('console', m => { if (['error', 'warning'].includes(m.type())) errors.push(`${name}: ${m.text()}`); }); };
listen(page, 'the page');
let failed = 0;
const check = (ok, what) => { if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); };
const shot = (p, name) => p.screenshot({ path: join(OUT, `smallwindow-${name}.png`) });
const strikes = () => page.evaluate(() => FI.game().state.stats.strikes || 0);

await page.addInitScript(() => { for (const key of ['introSeen', 'authSeen', 'guest']) try { localStorage.setItem(`fantasyIdle.${key}`, '1'); } catch { /* no storage */ } });
await page.goto(`${url}?dev=1`, { waitUntil: 'load', timeout: 120000 });
await page.waitForFunction(() => window.FI?.game?.()?.state?.combat);
// a hero who holds his ground at stage 147, in the fight on the whole screen
await page.evaluate(() => {
    const g = FI.game();
    const s = g.state;
    s.prestige.count = 12; s.prestige.tokens = 8e6; s.gold = 1e9;
    for (const id of Object.keys(s.camp)) s.camp[id] = 40;
    Object.assign(s.combat, { bestStage: 240, maxStage: 152, hp: 1e12 });
    s.skills.combat.xp = 2e7;
    g.setStage(147); g.recompute();
    FI.closeModal?.(); FI.switchTab('combat');
    if (!s.combat.active) FI.toggleCombat();
    FI.battleFull(true);
});
for (let i = 0; i < 8; i++) { await page.evaluate(() => { FI.seeChanges?.(); if (document.querySelector('#modal-root .modal-overlay')) FI.closeModal(); }); await page.waitForTimeout(250); }

const open = async () => {
    const [small] = await Promise.all([context.waitForEvent('page'), page.locator('button[onclick="FI.popOut()"]').first().click()]);
    await page.waitForFunction(() => !!document.getElementById('scene-away'));
    return small;
};
const button = await page.locator('button[onclick="FI.popOut()"]').count();
check(button === 1, 'the top bar has its button while the fight fills the screen');
const small = await open();
listen(small, 'the small window');
check(await small.evaluate(() => document.compatMode) === 'CSS1Compat', 'it is in standards mode, as the page is');
for (const [width, height] of SIZES) {
    await small.setViewportSize({ width, height });
    await page.waitForTimeout(1300);   // (drawn anew once a second)
    await shot(small, `${width}x${height}`);
    const over = await small.evaluate(() => [document.documentElement.scrollWidth - innerWidth, document.documentElement.scrollHeight - innerHeight]);
    const inside = await small.evaluate(() => { const bars = document.querySelector('.foe .fighter-bars').getBoundingClientRect(); const foe = document.querySelector('.foe .foe-icon').getBoundingClientRect(); return bars.top >= -1 && foe.bottom <= innerHeight + 1 && foe.height >= 32; });
    check(over[0] <= 0 && over[1] <= 0 && inside, `${width}×${height}: nothing scrolls, and the monster and its health are in it`);
}
await small.setViewportSize({ width: 440, height: 300 });
await shot(page, 'page');
await page.evaluate(() => FI.switchTab('mining'));
await page.waitForTimeout(500);
check(await page.evaluate(() => document.getElementById('scene-away').hidden), 'its note stands on the fight\'s tab alone');

// the player's hands, in it
const before = await strikes();
for (let i = 0; i < 6; i++) { await small.locator('.foe .fighter-stand').click({ force: true }); await small.waitForTimeout(330); }
const clicked = await strikes();
check(clicked > before, `clicks in it strike (${before} to ${clicked})`);
for (let i = 0; i < 6; i++) { await small.keyboard.press('Space'); await small.waitForTimeout(330); }
const spaced = await strikes();
check(spaced > clicked, `so does Space (${clicked} to ${spaced})`);
check(await small.evaluate(() => !document.querySelector('.foe').matches(':focus-visible')), 'with no keyboard frame round the monster after a click');

// the page behind another tab: hidden, its own clock would slow to a stop
const hide = hidden => page.evaluate(h => {
    if (h) { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' }); }
    else { delete document.hidden; delete document.visibilityState; }
    document.dispatchEvent(new Event('visibilitychange'));
}, hidden);
await hide(true);
const t0 = await page.evaluate(() => FI.game().now);
const looks = new Set();
for (let i = 0; i < 8; i++) { looks.add(await small.evaluate(() => [...document.querySelectorAll('.attack-bar i')].map(e => e.style.width).join('|'))); await small.waitForTimeout(170); }
const t1 = await page.evaluate(() => ({ now: FI.game().now, attending: FI.game().attending }));
check(t1.now > t0 && t1.attending && looks.size > 3, `with the page hidden the fight goes on in it (${t1.now - t0} ms, ${looks.size} of 8 looks differ) and counts as attended`);
await small.waitForTimeout(REST_MS);
const loops = () => small.evaluate(() => ({ classes: document.body.className, running: document.getAnimations().filter(a => 'animationName' in a && a.effect.getComputedTiming().iterations === Infinity && a.playState === 'running').length }));
const rest = await loops();
check(/at-rest/.test(rest.classes) && rest.running === 0, `left alone it draws less (${rest.classes}; ${rest.running} endless animations run)`);
await shot(small, 'at-rest');
await small.mouse.move(100, 100); await small.mouse.move(140, 130);
await small.waitForTimeout(500);
const woken = await loops();
check(!/at-rest/.test(woken.classes) && woken.running > 0, `the mouse over it wakes it (${woken.classes}; ${woken.running} run)`);
await hide(false);

// home again: by the note, and by the window's own cross
await page.evaluate(() => FI.switchTab('combat'));
await page.locator('#scene-away button').click();
await page.waitForTimeout(900);
const home = () => page.evaluate(() => ({ scene: document.getElementById('scene')?.hidden === false, note: !!document.getElementById('scene-away'), full: document.body.classList.contains('battle-full'), open: !!documentPictureInPicture.window }));
let at = await home();
check(at.scene && !at.note && at.full && !at.open, 'the note\'s button brings the fight back to the whole screen');
await shot(page, 'back');
const again = await open();
await page.waitForTimeout(500);
await again.close();
await page.waitForTimeout(900);
at = await home();
check(at.scene && !at.note && !at.open, 'closing the window brings it back too');
await page.evaluate(() => FI.battleFull(false));
await page.waitForTimeout(400);
check(await page.locator('#tab button[onclick="FI.popOut()"]').count() === 1, 'folded into the page, its button is with the fight\'s orders');
await shot(page, 'folded');
check(!errors.length, `no errors${errors.length ? `: ${errors.slice(0, 4).join(' | ')}` : ''}`);
await browser.close();
server.close();
console.log(failed ? `${failed} failed` : `all well; pictures in ${OUT}`);
process.exit(failed ? 1 : 0);
