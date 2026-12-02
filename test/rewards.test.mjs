// The cards of the big moments (src/ui/rewards.js): one at a time, each closed as it says, and none that comes once in a life lost while
// the page is out of sight or too many wait. On a made-up page.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRewards } from '../src/ui/rewards.js';

/** As much of a page as the cards ask of it. `taps`: a tap on the card now showing. */
function page(t) {
    const timers = [];
    const root = { children: [], appendChild(n) { this.children.push(n); n.isConnected = true; n.parent = this; }, querySelector(sel) { return this.children.find(n => sel === '.celebration' && /\bcelebration\b/.test(n.className)) || null; } };
    const element = () => ({ className: '', innerHTML: '', style: {}, handlers: {}, isConnected: false, classList: { add() {} },
        addEventListener(type, fn) { this.handlers[type] = fn; }, remove() { const i = this.parent?.children.indexOf(this); if (i >= 0) this.parent.children.splice(i, 1); this.isConnected = false; }, getBoundingClientRect: () => ({ left: 0, top: 0, width: 10, height: 10 }) });
    const was = { document: globalThis.document, window: globalThis.window, raf: globalThis.requestAnimationFrame, set: globalThis.setTimeout, clear: globalThis.clearTimeout, now: Date.now };
    let now = 1e12;
    globalThis.document = { hidden: false, createElement: element, body: { classList: { contains: () => true } }, querySelector: () => null };
    globalThis.window = { matchMedia: () => ({ matches: false }) };
    globalThis.requestAnimationFrame = () => {};
    globalThis.setTimeout = (fn, ms = 0) => { timers.push({ fn, at: now + ms }); return timers.length; };
    globalThis.clearTimeout = id => { if (timers[id - 1]) timers[id - 1].fn = null; };
    Date.now = () => now;
    t.after(() => { Object.assign(globalThis, { document: was.document, window: was.window, requestAnimationFrame: was.raf, setTimeout: was.set, clearTimeout: was.clear }); Date.now = was.now; });
    return {
        root,
        /** `ms` go by, every timer in them in order. */
        pass(ms) {
            const until = now + ms;
            for (;;) {
                const next = timers.filter(x => x.fn && x.at <= until).sort((a, b) => a.at - b.at)[0];
                if (!next) break;
                now = Math.max(now, next.at); const fn = next.fn; next.fn = null; fn();
            }
            now = until;
        },
        title: () => /cel-title">([^<]*)</.exec(root.querySelector('.celebration')?.innerHTML || '')?.[1] || null,
        tap(sel) { const card = root.querySelector('.celebration'); card?.handlers.click?.({ target: { closest: s => (s === sel ? {} : null) } }); }
    };
}
const card = (title, more = {}) => ({ kind: 'legend', kicker: 'k', title, ...more });

test('a card passes by itself, the next one after it; one that stays until it is tapped can be tapped', t => {
    const p = page(t);
    const rewards = createRewards(p.root);
    rewards.celebrate(card('One'));
    rewards.celebrate(card('Two', { sticky: true }));
    rewards.celebrate(card('Three'));
    assert.equal(p.title(), 'One');
    p.pass(4000);
    assert.equal(p.title(), 'Two');
    p.pass(3600_000);
    assert.equal(p.title(), 'Two', 'it stays');
    assert.match(p.root.querySelector('.celebration').innerHTML, /cel-close/, 'with a way to close it, though it has nowhere to go');
    p.tap('.cel-close');
    p.pass(500);
    assert.equal(p.title(), 'Three', 'and what waited behind it comes');
});

test('out of sight what comes once and a new place wait for the return; the rest passes, as the toast and the log keep it', t => {
    const p = page(t);
    const rewards = createRewards(p.root);
    document.hidden = true;
    rewards.celebrate(card('A record'));
    rewards.celebrate(card('A pet', { kind: 'pet' }));
    rewards.celebrate(card('A Lord speaks', { kind: 'unlock lord-words' }));
    rewards.celebrate(card('A unique', { once: true }));
    rewards.celebrate(card('A level', { kind: 'level' }));
    p.pass(3600_000);
    assert.equal(p.title(), null, 'none passes unseen');
    document.hidden = false;
    const seen = [];
    for (let i = 0; i < 12; i++) { p.pass(1500); if (p.title() && p.title() !== seen.at(-1)) seen.push(p.title()); }
    assert.deepEqual(seen, ['A pet', 'A Lord speaks', 'A unique']);
});

test('when too many wait, what comes once goes last', t => {
    const p = page(t);
    const rewards = createRewards(p.root);
    document.hidden = true;
    rewards.celebrate(card('The first place', { kind: 'unlock' }));
    rewards.celebrate(card('A pet', { kind: 'pet' }));
    for (let i = 1; i <= 8; i++) rewards.celebrate(card(`Land ${i}`, { kind: 'unlock' }));
    document.hidden = false;
    const seen = [];
    for (let i = 0; i < 30; i++) { p.pass(1500); if (p.title() && p.title() !== seen.at(-1)) seen.push(p.title()); }
    assert.ok(seen.includes('A pet'), seen.join(', '));
    assert.equal(seen.at(-1), 'Land 8', 'and the latest places are told');
    assert.ok(seen.length <= 5);
});
