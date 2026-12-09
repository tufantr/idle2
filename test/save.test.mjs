// Persistence tests with an in-memory localStorage.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

class MemoryStorage {
    constructor() { this.map = new Map(); }
    getItem(k) { return this.map.has(k) ? this.map.get(k) : null; }
    setItem(k, v) { this.map.set(k, String(v)); }
    removeItem(k) { this.map.delete(k); }
    clear() { this.map.clear(); }
}
globalThis.localStorage = new MemoryStorage();

const { loadLocal, saveLocal, clearLocal, rotateBackup, writeBackup, listBackups, readBackup, restoreBackup, CloudClient, syncChoice, syncFacts, aheadOf, startsOver, progressed, LOCAL_KEY, LEGACY_KEY, TOKEN_KEY, CLOUD_BASE_KEY } = await import('../src/core/save.js');
const { Game } = await import('../src/game.js');
const { createDefaultState } = await import('../src/core/state.js');

beforeEach(() => localStorage.clear());

test('regression: hard reset clears the real save key and the legacy key', () => {
    saveLocal(new Game(null, 1).serialize());
    localStorage.setItem(LEGACY_KEY, '{"resources":{"gold":5}}');
    clearLocal();
    assert.equal(localStorage.getItem(LOCAL_KEY), null);
    assert.equal(localStorage.getItem(LEGACY_KEY), null);
    assert.equal(loadLocal(), null);
});

test('regression: logging out never touches the local save', () => {
    const game = new Game(null, 1);
    game.state.gold = 12345;
    saveLocal(game.serialize());
    localStorage.setItem(TOKEN_KEY, 'x.eyJ1c2VybmFtZSI6ImEifQ.y');
    const cloud = new CloudClient('/api');
    cloud.logout();
    assert.equal(localStorage.getItem(TOKEN_KEY), null);
    assert.equal(loadLocal().gold, 12345);
});

test('loadLocal prefers the v2 save and falls back to migrating the prototype save', () => {
    localStorage.setItem(LEGACY_KEY, JSON.stringify({ resources: { gold: 50, copper: 3 } }));
    assert.equal(loadLocal().resources.copper_ore, 3);
    const game = new Game(null, 1);
    game.state.gold = 9;
    saveLocal(game.serialize());
    assert.equal(loadLocal().gold, 9);
});

test('a corrupted save is kept under a backup key instead of being overwritten', () => {
    localStorage.setItem(LOCAL_KEY, '{not json');
    assert.equal(loadLocal(42), null);
    assert.equal(localStorage.getItem(`${LOCAL_KEY}.corrupt.42`), '{not json');
});

test("signed in, the server's save is the game: this device's is kept only when it is that one carried on", () => {
    const server = createDefaultState(1);
    server.stats.kills = 50; server.meta.playtimeMs = 3_600_000; server.combat.bestStage = 20;
    const here = structuredClone(server);   // the same game, played on
    here.stats.kills = 60; here.meta.playtimeMs = 3_700_000;
    assert.equal(syncChoice(here, null, 0, null), 'local', 'no server save yet: this game is the account\'s first');
    assert.equal(syncChoice(createDefaultState(1), server, 500, 500), 'cloud', 'nothing played here: the server\'s');
    assert.equal(syncChoice(here, server, 500, 500), 'local', 'the server unchanged since this device saw it: this game goes up');
    // regression (the owner's report, "Two saves found"): the page uploaded as it closed, a second after its
    // last local save, and the next load asked which to keep. Both hold the same play: no question, nothing lost.
    const closing = structuredClone(here);
    closing.meta.savedAt += 1000;
    assert.equal(syncChoice(here, closing, 900, 500), 'local');
    // another device played on: the server's save, whatever this one has, more play time included
    const elsewhere = structuredClone(server);
    elsewhere.stats.kills = 70; elsewhere.combat.bestStage = 25;
    assert.equal(syncChoice(here, elsewhere, 900, 500), 'cloud');
    here.meta.playtimeMs = 9_000_000;
    assert.equal(syncChoice(here, elsewhere, 900, 500), 'cloud');
    // a guest's game meeting an account's save (another game): the account's, even with nothing changed there
    const guest = createDefaultState(2);
    guest.stats.kills = 999;
    assert.equal(syncChoice(guest, server, 500, 500), 'cloud');
    assert.equal(syncChoice(guest, server, 500, null), 'cloud');
    // a device that never saw this account's save, holding all of it and more of the same game: kept
    assert.equal(syncChoice(here, server, 500, null), 'local');
    assert.equal(aheadOf(here, server), true);
    assert.equal(aheadOf(server, here), false);
});

test('what the choice reads of a game can be kept aside: the same answer, whatever the game does next', () => {
    const server = createDefaultState(1);
    server.stats.kills = 50; server.meta.playtimeMs = 3_600_000; server.combat.bestStage = 20; server.skills.mining.xp = 400;
    const here = structuredClone(server);
    here.stats.kills = 60; here.meta.playtimeMs = 3_700_000;
    const elsewhere = structuredClone(server);
    elsewhere.stats.kills = 70; elsewhere.combat.bestStage = 25;
    const other = createDefaultState(2);
    other.stats.kills = 999;
    const fresh = createDefaultState(1);
    for (const live of [here, server, elsewhere, other, fresh]) {
        for (const remote of [null, server, here, elsewhere, other]) {
            for (const [lastSaved, known] of [[500, 500], [900, 500], [500, null]]) {
                assert.equal(syncChoice(syncFacts(live), remote, lastSaved, known), syncChoice(live, remote, lastSaved, known));
            }
        }
    }
    // kept aside before a replay (main.js playPending): the game then climbing past the server's doesn't change the answer
    const saved = syncFacts(here);
    const replayed = structuredClone(here);
    replayed.stats.kills = 5000; replayed.combat.bestStage = 90; replayed.skills.mining.xp = 90000;
    assert.equal(syncChoice(replayed, elsewhere, 900, 500), 'local', "played on past the other device's save, it would pass for ahead");
    assert.equal(syncChoice(saved, elsewhere, 900, 500), 'cloud', 'as it was saved, it is behind');
});

test("signing in never takes a guest's game: the account starts over, unless the game is its own", () => {
    const fresh = createDefaultState(1);
    fresh.meta.playtimeMs = 5 * 60000;   // a new hero waiting on the sign-in while the account is made: nothing done
    assert.equal(progressed(fresh), false);
    assert.equal(startsOver(fresh), false, 'the title card\'s hero (its name and look) goes to the new account');
    const played = createDefaultState(1);
    played.skills.woodcutting.xp = 1;
    assert.equal(progressed(played), true);
    assert.equal(startsOver(played), true, 'a game with anything done in it, played without the account');
    assert.equal(startsOver(played, { own: true }), false, 'the account\'s own game, signed in again after the session ran out');
    assert.equal(startsOver(fresh, { guest: true }), true, 'a guest\'s game, however little was played');
    played.skills.woodcutting.xp = 0;
    played.stats.kills = 3;
    assert.equal(startsOver(played), true);
});

test("the account's own game is the one this device last saw on its server, for that account", async () => {
    const realFetch = globalThis.fetch;
    const mine = createDefaultState(111);
    let stored = mine;
    globalThis.fetch = async url => new Response(JSON.stringify(url.endsWith('/load') ? { state: stored, lastSaved: 50, serverNow: 60 } : { success: true, timestamp: 70 }),
        { status: 200, headers: { 'content-type': 'application/json' } });
    try {
        const cloud = new CloudClient('/api');
        cloud.setToken('a.eyJ1c2VybmFtZSI6InR1ZmFuIn0.b');   // tufan
        assert.equal(cloud.ownsGame(mine), false, 'nothing seen of this account here yet');
        await cloud.pull(100);
        assert.equal(cloud.ownsGame(mine), true);
        assert.equal(cloud.ownsGame(createDefaultState(222)), false, 'another game (a guest\'s)');
        cloud.logout();   // the session ran out: the same account signs in again
        cloud.setToken('a.eyJ1c2VybmFtZSI6InR1ZmFuIn0.b');
        assert.equal(cloud.ownsGame(mine), true);
        cloud.setToken('a.eyJ1c2VybmFtZSI6Im90aGVyIn0.b');   // another account on this device
        assert.equal(cloud.ownsGame(mine), false);
        stored = null;   // an account with no save yet: none of its own until one goes up
        await cloud.pull(100);
        assert.equal(cloud.ownsGame(mine), false);
        const first = createDefaultState(333);
        await cloud.push(first);
        assert.equal(cloud.ownsGame(first), true);
    } finally {
        globalThis.fetch = realFetch;
    }
});

test('the cloud keeps until when the account is flagged, as its last save or load said (Settings tells the player); another account starts with none', async () => {
    const realFetch = globalThis.fetch;
    let answer = { flaggedUntil: 5000 };
    globalThis.fetch = async url => new Response(JSON.stringify(url.endsWith('/load') ? { state: null, serverNow: 5, ...answer } : { success: true, timestamp: 6, ...answer }),
        { status: 200, headers: { 'content-type': 'application/json' } });
    try {
        const cloud = new CloudClient('/api');
        cloud.setToken('a.eyJ1c2VybmFtZSI6Imhlcm8ifQ.b');
        assert.equal(cloud.flaggedUntil, 0);
        await cloud.pull(10);
        assert.equal(cloud.flaggedUntil, 5000);
        answer = { flaggedUntil: 0 };
        await cloud.push({ version: 3 });
        assert.equal(cloud.flaggedUntil, 0, 'lapsed: the next answer says so');
        answer = { flaggedUntil: 7000 };
        await cloud.push({ version: 3 });
        answer = {};   // a server from before says nothing of it: an upload changes nothing
        await cloud.push({ version: 3 });
        assert.equal(cloud.flaggedUntil, 7000);
        cloud.setToken('a.eyJ1c2VybmFtZSI6InNvbWVvbmUifQ.b');
        assert.equal(cloud.flaggedUntil, 0, 'another account');
    } finally {
        globalThis.fetch = realFetch;
    }
});

test('"Sign out everywhere" keeps this device signed in, on a fresh token, with what it has seen of its cloud', async () => {
    const realFetch = globalThis.fetch;
    const calls = [];
    globalThis.fetch = async (url, init) => {
        calls.push({ url, init });
        const body = url.endsWith('/account/signout-all') ? { token: 'a.eyJ1c2VybmFtZSI6Imhlcm8iLCJ2IjoxfQ.c', message: 'Signed out everywhere else' } : { success: true, timestamp: 9, flaggedUntil: 0 };
        return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
    };
    try {
        const cloud = new CloudClient('/api');
        cloud.setToken('a.eyJ1c2VybmFtZSI6Imhlcm8ifQ.b');
        await cloud.push({ version: 3 });
        await cloud.signOutEverywhere();
        assert.equal(calls.at(-1).init.method, 'POST');
        assert.equal(calls.at(-1).init.headers.Authorization, 'Bearer a.eyJ1c2VybmFtZSI6Imhlcm8ifQ.b', 'asked with the token it had');
        assert.equal(cloud.token, 'a.eyJ1c2VybmFtZSI6Imhlcm8iLCJ2IjoxfQ.c');
        assert.equal(localStorage.getItem(TOKEN_KEY), cloud.token, 'kept for the next visit');
        assert.deepEqual([cloud.username, cloud.base], ['hero', 9], 'the same account, its cloud as this page saw it');
    } finally {
        globalThis.fetch = realFetch;
    }
});

test('"Delete my account" signs this device out and forgets the account, once the server has done it; a wrong password changes nothing', async () => {
    const realFetch = globalThis.fetch;
    let wrong = true;
    const calls = [];
    globalThis.fetch = async (url, init) => {
        calls.push({ url, body: JSON.parse(init.body) });
        const refused = wrong && url.endsWith('/account/delete');
        return new Response(JSON.stringify(refused ? { error: "That password isn't right." } : { deleted: true, success: true, timestamp: 9 }), { status: refused ? 400 : 200, headers: { 'content-type': 'application/json' } });
    };
    try {
        const cloud = new CloudClient('/api');
        cloud.setToken('a.eyJ1c2VybmFtZSI6Imhlcm8ifQ.b');
        await cloud.push({ version: 3 });
        assert.ok(localStorage.getItem(CLOUD_BASE_KEY));
        await assert.rejects(cloud.deleteAccount('nope'), /isn't right/);
        assert.equal(cloud.loggedIn, true, 'still signed in');
        assert.ok(localStorage.getItem(CLOUD_BASE_KEY));
        wrong = false;
        assert.deepEqual(await cloud.deleteAccount('right'), { deleted: true, success: true, timestamp: 9 });
        assert.deepEqual(calls.at(-1), { url: '/api/account/delete', body: { password: 'right' } });
        assert.equal(cloud.loggedIn, false);
        assert.equal(localStorage.getItem(TOKEN_KEY), null);
        assert.equal(localStorage.getItem(CLOUD_BASE_KEY), null);
    } finally {
        globalThis.fetch = realFetch;
    }
});

test("a sign-up sends the listing's tag it was given, and none without one", async () => {
    const realFetch = globalThis.fetch;
    const bodies = [];
    globalThis.fetch = async (url, init) => {
        bodies.push(JSON.parse(init.body));
        return new Response(JSON.stringify({ pending: true, username: 'hero', email: 'he***@example.test' }), { status: 200, headers: { 'content-type': 'application/json' } });
    };
    try {
        const cloud = new CloudClient('/api');
        await cloud.register('hero', 'correct horse', 'hero@example.test', 'reddit1');
        await cloud.register('hero', 'correct horse', 'hero@example.test');
        assert.equal(bodies[0].src, 'reddit1');
        assert.equal('src' in bodies[1], false);
    } finally {
        globalThis.fetch = realFetch;
    }
});

test("a guest's game put aside at sign-in is listed among the backups and outlasts a reset", () => {
    const game = new Game(null, 1);
    game.state.gold = 77;
    writeBackup(game.serialize(), 'guest', 'Before signing in', 30);
    rotateBackup(game.serialize(), 10);
    clearLocal();
    assert.deepEqual(listBackups().map(b => b.slot), ['guest']);
    assert.equal(restoreBackup('guest').gold, 77);
});

test('backups rotate through three slots and can be restored', () => {
    for (let i = 1; i <= 5; i++) {
        const game = new Game(null, 1);
        game.state.gold = i;
        rotateBackup(game.serialize(), i * 1000);
    }
    const autos = listBackups().filter(b => b.slot.startsWith('auto'));
    assert.equal(autos.length, 3);
    assert.deepEqual(autos.map(b => JSON.parse(readBackup(b.slot).json).gold), [5, 4, 3], 'newest first, oldest overwritten');
    assert.equal(restoreBackup(autos[0].slot).gold, 5);
});

test('hard reset clears backups except the one written just before it', () => {
    const game = new Game(null, 1);
    rotateBackup(game.serialize(), 10);
    writeBackup(game.serialize(), 'reset', 'Before hard reset', 20);
    clearLocal();
    assert.deepEqual(listBackups().map(b => b.slot), ['reset']);
});

test("a gift from the owner adds gold to this run, uncounted as earned; nonsense amounts add nothing", () => {
    const game = new Game(null, 1);
    const earned = game.state.stats.goldEarned;
    const rewards = game.state.stats.clanRewards || 0;
    const text = game.applyReward({ id: 7, kind: 'gift', gold: 12000000, text: 'A gift from tufan' });
    assert.equal(game.state.gold, 12000000);
    assert.equal(text, 'A gift from tufan: +12,000,000 gold');
    assert.equal(game.state.stats.goldEarned, earned, 'a gift is not gold earned (the Capitalist medal)');
    assert.equal(game.state.stats.clanRewards || 0, rewards, 'nor a clan reward');
    const before = { gold: game.state.gold, essence: game.state.resources.essence };
    assert.equal(game.applyReward({ kind: 'gift', gold: Infinity, essence: -5, diamond: 'lots' }), 'A gift: nothing');
    assert.deepEqual({ gold: game.state.gold, essence: game.state.resources.essence }, before);
    assert.equal(game.applyReward({ kind: 'participation', essence: 3, text: 'Clan reward' }), 'Clan reward: +3 essence');
    assert.equal(game.state.stats.clanRewards, rewards + 1);
});

test('cloud uploads ask the page to outlive the request only when the body fits; the load answer carries the gifts waiting', async () => {
    const calls = [];
    const realFetch = globalThis.fetch;
    globalThis.fetch = async (url, init) => {
        calls.push({ url, init });
        const body = url.endsWith('/load') ? { state: null, serverNow: 5, gifts: 2 } : { success: true, gifts: 0 };
        return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
    };
    try {
        const cloud = new CloudClient('/api');
        cloud.setToken('a.eyJ1c2VybmFtZSI6InR1ZmFuIn0.b');
        await cloud.push({ version: 3, note: 'small' }, { keepalive: true });
        assert.equal(calls.at(-1).init.keepalive, true);
        await cloud.push({ version: 3, note: 'x'.repeat(70000) }, { keepalive: true });
        assert.equal(calls.at(-1).init.keepalive, false, 'over the 64 KB a closing page may send: a plain request');
        await cloud.push({ version: 3 });
        assert.equal(calls.at(-1).init.keepalive, false);
        assert.equal((await cloud.pull(10)).gifts, 2);
        await cloud.claimGifts();
        assert.equal(calls.at(-1).url, '/api/gifts/claim');
        assert.equal(calls.at(-1).init.method, 'POST');
    } finally {
        globalThis.fetch = realFetch;
    }
});

test('a request the server never answers is given up after its limit, so the next can go; the server is not called unreachable for it', async () => {
    const realFetch = globalThis.fetch;
    const inits = [];
    let mode = 'hang';
    globalThis.fetch = async (url, init) => {
        inits.push(init);
        const aborted = () => new Promise((_, reject) => init.signal?.addEventListener('abort', () => reject(new DOMException('The operation was aborted.', 'AbortError'))));
        if (mode === 'hang') return aborted();   // no answer at all
        if (mode === 'slow body') {   // an answer begun, its body never finished
            const body = new ReadableStream({ start(c) { init.signal?.addEventListener('abort', () => c.error(new DOMException('The operation was aborted.', 'AbortError'))); } });
            return new Response(body, { status: 200, headers: { 'content-type': 'application/json' } });
        }
        return new Response(JSON.stringify({ success: true, timestamp: 70 }), { status: 200, headers: { 'content-type': 'application/json' } });
    };
    try {
        const { REQUEST_LIMIT_MS } = await import('../src/core/save.js');
        const cloud = new CloudClient('/api');
        assert.equal(cloud.limitMs, REQUEST_LIMIT_MS);
        assert.ok(REQUEST_LIMIT_MS >= 30000 && REQUEST_LIMIT_MS <= 120000, 'long enough for a whole save on a slow line, short enough to free the next');
        cloud.token = 'x';
        cloud.limitMs = 30;
        const started = Date.now();
        await assert.rejects(cloud.push({ meta: {} }), err => err.timeout === true && /too long/.test(err.message));
        assert.ok(Date.now() - started < 2000, 'given up at the limit');
        assert.notEqual(cloud.available, false, 'the server may well be there');
        assert.equal(cloud.base, null, 'nothing known to have landed');
        mode = 'slow body';
        await assert.rejects(cloud.push({ meta: {} }), err => err.timeout === true);
        mode = 'answer';
        const answer = await cloud.push({ meta: { savedAt: 5, createdAt: 1 } });
        assert.equal(answer.timestamp, 70, 'the next goes through');
        assert.equal(cloud.base, 70);
        assert.ok(inits.slice(0, 3).every(i => i.signal), 'each with its limit');
        // the upload sent as the page is hidden has the limit too (a closing page's timer never fires: that one outlives it), and so
        // has one too big to go as keepalive; one that never comes back frees the next all the same
        await cloud.push({ meta: {} }, { keepalive: true });
        assert.equal(inits.at(-1).keepalive, true);
        assert.ok(inits.at(-1).signal);
        mode = 'hang';
        await assert.rejects(cloud.push({ meta: {} }, { keepalive: true }), err => err.timeout === true);
        await assert.rejects(cloud.push({ meta: {}, pad: 'x'.repeat(70000) }, { keepalive: true }), err => err.timeout === true);
        assert.equal(inits.at(-1).keepalive, false, 'too big to outlive the page');
        assert.ok(inits.at(-1).signal);
    } finally {
        globalThis.fetch = realFetch;
    }
});
