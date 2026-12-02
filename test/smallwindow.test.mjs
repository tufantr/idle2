// The fight in a small window of its own (R37, src/ui/smallwindow.js): where it is offered, the styles it takes along, and
// the scene's way out of the page and back, whatever closes the window. The real thing is opened and played in a browser by
// tools/smallwindow.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { canPopOut, inSight, withWholeUrls, bodyClasses, createSmallWindow } from '../src/ui/smallwindow.js';
import { battleMode, renderHeader, renderCombat, renderSceneAway } from '../src/ui/render.js';
import { seen, evaluateDisclosures } from '../src/systems/disclosure.js';
import { createSound } from '../src/ui/sound.js';
import { Game } from '../src/game.js';

const T0 = 1764600000000;
const tickOf = () => new Promise(resolve => setTimeout(resolve, 0));

test('it is offered where the browser has one and the page may open it', () => {
    const has = { documentPictureInPicture: { requestWindow() {} } };
    const page = { ...has }; page.top = page;
    assert.equal(canPopOut(page), true);
    const framed = { ...has, top: {} };
    assert.equal(canPopOut(framed), false, 'not inside another page (itch.io)');
    const phone = {}; phone.top = phone;
    assert.equal(canPopOut(phone), false, 'not where the browser has none');
});

test('the styles go along with their addresses whole', () => {
    const css = ".a{background:url(assets/paint/meadow.webp)} .b{background:url('../x.png?v=2')} @font-face{src:url(\"cinzel.woff2\") format('woff2')} .c{background:url(\"data:image/svg+xml,%3Csvg%3E\")} .d{mask:url(#m)} .e{background:url(https://other.example/y.png)}";
    const out = withWholeUrls(css, 'https://game.example/assets/fonts/fonts.css');
    assert.match(out, /url\("https:\/\/game\.example\/assets\/fonts\/assets\/paint\/meadow\.webp"\)/);
    assert.match(out, /url\("https:\/\/game\.example\/assets\/x\.png\?v=2"\)/);
    assert.match(out, /url\("https:\/\/game\.example\/assets\/fonts\/cinzel\.woff2"\) format\('woff2'\)/);
    assert.match(out, /url\("data:image\/svg\+xml,%3Csvg%3E"\)/, 'what is whole already stays as it is');
    assert.match(out, /url\(#m\)/);
    assert.match(out, /url\(https:\/\/other\.example\/y\.png\)/);
});

test('its body has the page\'s switches and not the page\'s layout', () => {
    const list = names => ({ contains: c => names.includes(c) });
    assert.equal(bodyClasses(list([])), 'small-window');
    assert.equal(bodyClasses(list(['battle-full', 'reduced-motion', 'at-rest'])), 'small-window reduced-motion at-rest');
});

/** A page and a browser that has small windows, as far as the module asks of them. */
function fakePage(t, { refuse = false, shutAtOnce = false, sheet = true } = {}) {
    const listeners = {};
    const parent = { children: [] };
    const el = name => ({
        name, hidden: false, parent: null,
        replaceWith(other) { const i = this.parent.children.indexOf(this); this.parent.children[i] = other; other.parent = this.parent; this.parent = null; }
    });
    const root = el('scene'); root.parent = parent; parent.children.push(root);
    const body = name => ({ name, children: [], className: '', append(node) { if (node.parent) { const i = node.parent.children.indexOf(node); if (i >= 0) node.parent.children.splice(i, 1); } node.parent = this; this.children.push(node); } });
    const timers = [];
    const win = {
        closed: false, asked: 0,
        document: { head: { append(node) { this.styles = [...(this.styles || []), node]; } }, body: body('small'), documentElement: { style: {} }, createElement: () => ({}) },
        addEventListener(type, fn) { listeners[type] = fn; },
        setInterval(fn) { timers.push(fn); return timers.length; }, setTimeout(fn) { timers.push(fn); },
        requestAnimationFrame(fn) { this.next = fn; },
        close() { if (this.closed) return; this.closed = true; listeners.pagehide?.(); }
    };
    if (shutAtOnce) win.closed = true;
    const g = globalThis;
    g.document = {
        hidden: false, title: 'Fantasy Idle', baseURI: 'https://game.example/', body: { classList: { contains: c => c === 'reduced-motion' } },
        documentElement: { lang: 'en', style: { cssText: '--atlas: url(a.png)' } },
        createElement: () => el('away'),
        querySelectorAll: () => [{ localName: 'link', href: 'https://game.example/style.css' }]
    };
    g.window = { documentPictureInPicture: { async requestWindow() { win.asked++; if (refuse) throw new Error('NotAllowedError'); return win; } }, FI: { yes: true } };
    g.window.top = g.window;
    g.MutationObserver = class { observe() { this.on = true; } disconnect() { this.on = false; } };
    const was = g.fetch;
    g.fetch = async (url, init) => { assert.equal(init.cache, 'force-cache', 'the browser\'s own copy, never a newer file'); if (!sheet) throw new Error('offline'); return { ok: true, text: async () => '.a{background:url(x.png)}' }; };
    t.after(() => { delete g.document; delete g.window; delete g.MutationObserver; g.fetch = was; });
    return { root, parent, win, timers };
}

test('the scene goes out into it, and comes back by the button or by the window\'s own cross', async t => {
    const { root, parent, win, timers } = fakePage(t);
    const log = [];
    const small = createSmallWindow(root, { opened: w => log.push(['out', w === win]), closed: () => log.push(['in']), tick: () => log.push(['tick']), frame: () => log.push(['frame']) });
    assert.equal(inSight(), true);
    assert.equal(await small.open(), true);
    assert.deepEqual(parent.children.map(c => c.name), ['away'], 'a note stands in its place');
    assert.deepEqual(win.document.body.children, [root]);
    assert.equal(win.document.body.className, 'small-window reduced-motion');
    assert.match(win.document.documentElement.style.cssText, /--atlas: url\(a\.png\)/);
    assert.match(win.document.head.styles[0].textContent, /https:\/\/game\.example\/x\.png/);
    assert.equal(small.window, win);
    win.next(); assert.deepEqual(log.pop(), ['frame'], 'its frames draw the fight');
    timers[0](); assert.deepEqual(log, [['out', true]], 'with the page in sight, its own clock is enough');
    document.hidden = true;
    timers[0](); assert.deepEqual(log.pop(), ['tick'], 'with the page hidden, the small window\'s runs the game');
    assert.equal(inSight(), true, 'and the game is in sight still');
    assert.equal(await small.open(), true); assert.equal(win.asked, 1, 'asked for once');
    small.close();
    assert.deepEqual(parent.children, [root], 'the button brings it home');
    assert.equal(win.closed, true);
    assert.deepEqual(log, [['out', true], ['in']], 'once');
    assert.equal(inSight(), false, 'the page hidden, and no window');
    document.hidden = false; win.closed = false;
    await small.open();
    win.close();   // (its own cross, the way back in its bar, or the browser's)
    assert.deepEqual(parent.children, [root]);
    assert.equal(small.window, null);
});

test('two presses while it opens are one window', async t => {
    const { root, win } = fakePage(t);
    const small = createSmallWindow(root, { tick() {}, frame() {} });
    const both = await Promise.all([small.open(), small.open()]);
    assert.deepEqual(both, [true, true], 'neither is told it failed');
    assert.equal(win.asked, 1);
    small.close();
});

test('a browser that says no, a window shut at once or styles that can\'t be read leave the fight in the page', async t => {
    for (const how of [{ refuse: true }, { shutAtOnce: true }, { sheet: false }]) {
        const { root, parent } = fakePage(t, how);
        const warn = console.warn; console.warn = () => {};
        try {
            const small = createSmallWindow(root, { opened: () => assert.fail('it never opened'), tick() {}, frame() {} });
            assert.equal(await small.open(), false, JSON.stringify(how));
            assert.deepEqual(parent.children, [root]);
            assert.equal(inSight(), true);
        } finally { console.warn = warn; }
    }
    await tickOf();
});

test('its button waits for a first prestige, and the page keeps its menus while the fight is out', () => {
    const game = new Game(null, T0);
    const s = game.state;
    game.toggleCombat();
    const ui = { tab: 'combat', canPop: true, popped: false, open: {}, fresh: new Set() };
    const buttons = html => (html.match(/FI\.popOut\(\)/g) || []).length;
    evaluateDisclosures(s);
    assert.equal(seen(s, 'small_window'), false);
    assert.equal(buttons(renderHeader(game, ui, null)), 0, 'a new player\'s bar has none');
    s.prestige.count = 1;
    evaluateDisclosures(s);
    assert.equal(battleMode(game, ui), true);
    assert.equal(buttons(renderHeader(game, ui, null)), 1, 'beside the full screen\'s own');
    assert.equal(buttons(renderCombat(game, ui)), 0, 'and once');
    ui.battleFull = false;
    assert.equal(buttons(renderHeader(game, ui, null)), 0);
    assert.equal(buttons(renderCombat(game, ui)), 1, 'folded away: with the fight\'s orders');
    assert.equal(buttons(renderCombat(game, { ...ui, canPop: false })), 0, 'never where the browser has none');
    Object.assign(ui, { battleFull: true, popped: true });
    assert.equal(battleMode(game, ui), false, 'the page doesn\'t give itself over to a fight that isn\'t in it');
    const tab = renderCombat(game, ui);
    assert.equal(buttons(tab), 0);
    assert.doesNotMatch(tab, /FI\.battleFull\(true\)/);
    assert.match(renderSceneAway(game), /FI\.popBack\(\)/);
});

test('with the page hidden, only the player\'s own strikes in the small window are heard', async t => {
    const { root } = fakePage(t);
    let heard = 0;
    const node = () => ({ connect: x => x, gain: param(), frequency: param(), Q: param(), type: '', start: () => { heard++; }, stop() {}, buffer: null });
    const param = () => ({ value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {}, linearRampToValueAtTime() {} });
    window.AudioContext = class { constructor() { Object.assign(this, { state: 'running', sampleRate: 8000, currentTime: 0, destination: {} }); } createGain() { return node(); } createBiquadFilter() { return node(); } createOscillator() { return node(); } createBufferSource() { return node(); } createBuffer() { return { getChannelData: () => new Float32Array(8) }; } };
    const sfx = createSound(() => true);
    sfx.unlock();
    const play = own => { heard = 0; sfx.play('combo', 3, { own }); return heard > 0; };
    assert.equal(play(false), true, 'in sight: everything');
    document.hidden = true;
    assert.equal(play(true), false, 'out of sight: nothing');
    const small = createSmallWindow(root, { tick() {}, frame() {} });
    document.hidden = false; await small.open(); document.hidden = true;
    assert.equal(play(false), false, 'the fight goes on quietly beside another app');
    assert.equal(play(true), true, 'a strike answers');
    small.close();
});
