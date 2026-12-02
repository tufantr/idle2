// API tests against an in-memory stand-in for the data layer (test/helpers/memory-store.cjs).
// The real `api/store.js` is replaced in the require cache before the app loads; with
// API_TEST_DATABASE_URL set (below), the same tests run the real SQL against a Postgres instead.

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { createMemoryStore } = require('./helpers/memory-store.cjs');

// By default the data layer is the in-memory store. With API_TEST_DATABASE_URL set (and the `pg`
// package resolvable), the same tests run the real api/store.js SQL against that Postgres instead:
//   API_TEST_DATABASE_URL=postgres://postgres@127.0.0.1:5499/idle2test NODE_PATH=... node --test test/api.test.cjs
const realDb = process.env.API_TEST_DATABASE_URL || null;
let memory = null;
let pool = null;
if (realDb) {
    const { Pool } = require('pg');
    pool = new Pool({ connectionString: realDb });
    // The same tagged-template shape as @vercel/postgres: sql`...${value}...` -> { rows }.
    const sql = (strings, ...values) => pool.query(strings.reduce((text, part, i) => text + '$' + i + part), values);
    const dbPath = require.resolve(path.join(__dirname, '..', 'api', 'database.js'));
    require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: { sql } };
} else {
    memory = createMemoryStore();
    const storePath = require.resolve(path.join(__dirname, '..', 'api', 'store.js'));
    require.cache[storePath] = { id: storePath, filename: storePath, loaded: true, exports: memory };
}
process.env.JWT_SECRET = 'test-secret';
const app = require('../api/index.js');

// Mail goes to this box instead of Resend (api/mail.js); `mailDown` makes the service fail.
const mailbox = [];
let mailDown = false;
require('../api/mail.js').setMailer(async message => { if (mailDown) throw new Error('the mail service is down (test)'); mailbox.push(message); });
/** The 6-digit code in the last mail to `to`, or null. */
const codeFor = to => { const m = [...mailbox].reverse().find(x => x.to === to); return m ? (m.text.match(/\b(\d{6})\b/) || [])[1] || null : null; };
const mailsTo = to => mailbox.filter(x => x.to === to).length;

// Two things the tests reach into the data for, in both modes.
const peek = {
    async flags(username) {
        if (memory) return JSON.parse(memory.db.users.find(u => u.username === username).flags);
        const { rows } = await pool.query('SELECT flags FROM users WHERE username = $1', [username]);
        return JSON.parse(rows[0].flags);
    },
    async bossHpToOne() {
        if (memory) { memory.db.bosses.forEach(boss => { if (boss.hp > 0) boss.hp = 1; }); return; }
        await pool.query('UPDATE clan_bosses SET hp = 1 WHERE hp > 0');
    },
    /** A player's stored numbers, as an older server left them. */
    async setMetrics(username, metrics) {
        if (memory) { memory.db.users.find(u => u.username === username).metrics = JSON.stringify(metrics); return; }
        await pool.query('UPDATE users SET metrics = $1 WHERE username = $2', [JSON.stringify(metrics), username]);
    },
    /** When an account began to play (its address confirmed): the tests' players began a month before their first save. */
    async verifiedAt(username, at) {
        if (memory) { memory.db.users.find(u => u.username === username).email_verified_at = at; return; }
        await pool.query('UPDATE users SET email_verified_at = $1 WHERE username = $2', [at, username]);
    },
    async metrics(username) {
        if (memory) return JSON.parse(memory.db.users.find(u => u.username === username).metrics);
        const { rows } = await pool.query('SELECT metrics FROM users WHERE username = $1', [username]);
        return JSON.parse(rows[0].metrics);
    },
    /** A player's rows on the growth check's review list (the store's own reading, every row ever). */
    async reviews(username) {
        return (await (memory || require('../api/store.js')).reviewsSince(0)).filter(r => r.username === username);
    },
    /** When a player last uploaded, as if then. */
    async lastSaved(username, at) {
        if (memory) { memory.db.users.find(u => u.username === username).last_saved = at; return; }
        await pool.query('UPDATE users SET last_saved = $1 WHERE username = $2', [at, username]);
    },
    /** When a player joined their clan, as if then. */
    async joinedAt(username, at) {
        if (memory) { const user = memory.db.users.find(u => u.username === username); memory.db.members.find(m => m.userId === user.id).joinedAt = at; return; }
        await pool.query('UPDATE clan_members SET joined_at = $1 WHERE user_id = (SELECT id FROM users WHERE username = $2)', [at, username]);
    },
    /** A player's stored flags, as an older server or the owner wrote them. */
    async setFlags(username, flags) {
        if (memory) { memory.db.users.find(u => u.username === username).flags = JSON.stringify(flags); return; }
        await pool.query('UPDATE users SET flags = $1 WHERE username = $2', [JSON.stringify(flags), username]);
    },
    /** A clan's boss and attacks this week as if the boss had been made `factor` times its size (before CLAN_BOSS changed). */
    async bossBigger(username, factor) {
        if (memory) {
            const user = memory.db.users.find(u => u.username === username);
            const clanId = memory.db.members.find(m => m.userId === user.id).clanId;
            const boss = memory.db.bosses.find(b => b.clanId === clanId);
            Object.assign(boss, { maxHp: Math.round(boss.maxHp * factor), hp: Math.round(boss.hp * factor) });
            memory.db.attacks.filter(a => a.clanId === clanId).forEach(a => { a.damage = Math.round(a.damage * factor); });
            return;
        }
        const clan = '(SELECT clan_id FROM clan_members WHERE user_id = (SELECT id FROM users WHERE username = $2))';
        await pool.query(`UPDATE clan_bosses SET max_hp = ROUND(max_hp * $1::double precision), hp = ROUND(hp * $1::double precision) WHERE clan_id = ${clan}`, [factor, username]);
        await pool.query(`UPDATE clan_attacks SET damage = ROUND(damage * $1::double precision) WHERE clan_id = ${clan}`, [factor, username]);
    }
};
peek.hallWork = async (username, rooms) => {   // a clan's hall with each room at this much work (seconds), as if built so far
    if (memory) {
        const user = memory.db.users.find(u => u.username === username);
        const clanId = memory.db.members.find(m => m.userId === user.id).clanId;
        memory.db.hall = memory.db.hall.filter(h => h.clanId !== clanId);
        for (const [room, secs] of Object.entries(rooms)) memory.db.hall.push({ clanId, room, given: secs * 10 });
        return;
    }
    const clan = '(SELECT clan_id FROM clan_members WHERE user_id = (SELECT id FROM users WHERE username = $1))';
    await pool.query(`DELETE FROM clan_hall WHERE clan_id = ${clan}`, [username]);
    for (const [room, secs] of Object.entries(rooms)) await pool.query(`INSERT INTO clan_hall (clan_id, room, given) VALUES (${clan}, $2, $3)`, [username, room, secs * 10]);
};
/** Two figures alike to a part in a thousand (the boss is kept in thousandths of an attack). */
const near = (a, b, why = '') => assert.ok(Math.abs(a - b) <= 1e-3 * Math.max(Math.abs(a), Math.abs(b), 1), `${a} vs ${b} ${why}`);
/** When an account was made (0: a date it never had), set as if then, or read. */
peek.createdAt = async (username, at = undefined) => {
    if (memory) { const u = memory.db.users.find(x => x.username === username); if (at !== undefined) u.created_at = at; return u.created_at; }
    if (at !== undefined) await pool.query('UPDATE users SET created_at = $1 WHERE username = $2', [at, username]);
    return Number((await pool.query('SELECT created_at FROM users WHERE username = $1', [username])).rows[0].created_at);
};
/** What a clan's gifts add up to where their rows have gone: { room: [work, gifts] }. */
peek.giftTotals = async clanId => {
    const rows = memory ? memory.db.giftTotals.filter(t => t.clanId === clanId) : (await pool.query('SELECT room, work, gifts FROM clan_gift_totals WHERE clan_id = $1', [clanId])).rows;
    return Object.fromEntries(rows.map(r => [r.room, [Number(r.work), Number(r.gifts)]]));
};
/** How many rows are tied to an account, table by table (only those with any), its login counters and a boss it last struck too. */
peek.tied = async (id, username) => {
    const name = username.toLowerCase();
    const isItsKey = key => [`mail:user:${id}`, `taken:user:${id}`, `delete:user:${id}`, `login:name:${name}`].includes(key) || key.startsWith(`login:name:${name}:`);
    let counts;
    if (memory) {
        const { db } = memory;
        const of = list => list.filter(r => r.userId === id).length;
        counts = { users: db.users.filter(u => u.id === id).length, clan_members: of(db.members), clan_boss_shares: of(db.shares), clan_attacks: of(db.attacks), rewards: of(db.rewards), weekly_snapshots: of(db.snapshots),
            email_codes: of(db.codes), clan_endless: of(db.endless), clan_gifts: of(db.gifts), flag_reviews: of(db.reviews), clan_feed: of(db.feed), clan_charges: db.charges.has(id) ? 1 : 0,
            auth_attempts: [...db.auth.keys()].filter(isItsKey).length, last_hit: db.bosses.filter(b => b.lastHitUser === id).length };
    } else {
        counts = { users: Number((await pool.query('SELECT COUNT(*) AS n FROM users WHERE id = $1', [id])).rows[0].n) };
        for (const table of ['clan_members', 'clan_boss_shares', 'clan_attacks', 'rewards', 'weekly_snapshots', 'email_codes', 'clan_endless', 'clan_gifts', 'flag_reviews', 'clan_feed', 'clan_charges']) {
            counts[table] = Number((await pool.query(`SELECT COUNT(*) AS n FROM ${table} WHERE user_id = $1`, [id])).rows[0].n);
        }
        counts.auth_attempts = (await pool.query('SELECT key FROM auth_attempts')).rows.filter(r => isItsKey(r.key)).length;
        counts.last_hit = Number((await pool.query('SELECT COUNT(*) AS n FROM clan_bosses WHERE last_hit_user = $1', [id])).rows[0].n);
    }
    return Object.fromEntries(Object.entries(counts).filter(([, n]) => n > 0));
};

// The server reads Date.now(); tests move the clock to cross days and weeks.
const realNow = Date.now;
let clock = Date.UTC(2026, 8, 29, 12, 0, 0); // Tuesday of ISO week 2026-W40
Date.now = () => clock;
app.questRules.from = 0;   // clan quests from the start of the tests' calendar (live: from 30 November 2026)
app.bannerRules.from = 0;   // a newcomer's banner waits from the start of the tests' calendar (live: from its release)

let server;
let base;
before(async () => {
    if (pool) await pool.query('DROP TABLE IF EXISTS users, clans, clan_members, clan_bosses, clan_boss_shares, clan_attacks, rewards, weekly_snapshots, auth_attempts, email_codes, clan_endless, clan_rankings, clan_hall, clan_gifts, flag_reviews, signup_sources');
    if (pool) await pool.query('DROP TABLE IF EXISTS clan_charges, team_log, clan_gift_totals, clan_endless_kept, clan_quests, clan_feed');
    server = app.listen(0);
    await new Promise(resolve => server.once('listening', resolve));
    base = `http://127.0.0.1:${server.address().port}/api`;
});
after(async () => { server.close(); Date.now = realNow; if (pool) await pool.end(); });

const post = (p, body, token, headers = {}) => fetch(base + p, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...headers }, body: JSON.stringify(body) });
const get = (p, token) => fetch(base + p, { headers: token ? { Authorization: `Bearer ${token}` } : {} });

// Each test player registers from an address of their own, as real players do (one address may only
// make a few accounts a day), with an email of their own, and enters the code mailed there. Their saves arrive
// part-way through a game, so they began to play a month ago (an account's first upload is measured from then),
// unless `fresh`: a player who has only just made the account.
let addresses = 0;
const emailOf = username => `${username.toLowerCase()}@example.test`;
async function register(username, { fresh = false } = {}) {
    const from = { 'X-Forwarded-For': `10.0.${Math.floor(++addresses / 250)}.${addresses % 250}` };
    const res = await post('/register', { username, password: 'correct horse', email: emailOf(username) }, null, from);
    assert.equal(res.status, 200, `register ${username}`);
    const confirmed = await post('/verify', { username, code: codeFor(emailOf(username)) }, null, from);
    assert.equal(confirmed.status, 200, `confirm ${username}'s email`);
    if (!fresh) await peek.verifiedAt(username, clock - 30 * 24 * 3600 * 1000);
    return (await confirmed.json()).token;
}

/** A small but valid save: the server migrates whatever it gets, so a partial state is enough. `camp`: its levels (a run's end). */
function heroSave({ tokens = 0, bestStage = 1, playtimeMs = 0, xp = 0, camp = null } = {}) {
    return { version: 3, meta: { playtimeMs, savedAt: clock }, prestige: { tokens }, combat: { bestStage, maxStage: bestStage }, skills: { combat: { xp } }, ...(camp ? { camp } : {}) };
}

test('register validates username and password', async () => {
    assert.equal((await post('/register', { username: 'ab', password: 'longenough' })).status, 400);
    assert.equal((await post('/register', { username: 'bad name!', password: 'longenough' })).status, 400);
    assert.equal((await post('/register', { username: 'hero', password: 'short' })).status, 400);
});

test('a compressed body is refused before it is unpacked, and a broken one gets a JSON answer', async () => {
    const zlib = require('node:zlib');
    const packed = await fetch(base + '/login', { method: 'POST', headers: { 'Content-Type': 'application/json', 'Content-Encoding': 'gzip' }, body: zlib.gzipSync(JSON.stringify({ username: 'hero', password: 'longenough' })) });
    assert.equal(packed.status, 415);
    assert.match((await packed.json()).error, /Compressed/);
    const broken = await fetch(base + '/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"username":' });
    assert.equal(broken.status, 400);
    assert.match((await broken.json()).error, /not valid JSON/);
});

test('register, login, save and load round-trip, with the server clock', async () => {
    const token = await register('hero_1');
    const again = await post('/register', { username: 'hero_1', password: 'correct horse', email: 'someone.else@example.test' });
    assert.equal(again.status, 400, 'duplicate username');
    assert.match((await again.json()).error, /Username already exists/);
    assert.equal((await post('/login', { username: 'hero_1', password: 'wrong password' })).status, 400);
    assert.equal((await post('/login', { username: 'hero_1', password: 'correct horse' })).status, 200);

    assert.equal((await post('/save', { state: { gold: 1 } }, token)).status, 400, 'save without version rejected');
    assert.equal((await post('/save', { state: { version: 99 } }, token)).status, 400, 'future version rejected');
    const save = await post('/save', { state: { version: 3, gold: 1234 } }, token);
    assert.equal(save.status, 200);

    clock += 3 * 3600 * 1000;
    const data = await (await get('/load', token)).json();
    assert.equal(data.state.gold, 1234);
    assert.equal(data.serverNow - data.lastSaved, 3 * 3600 * 1000, 'time away is measured on the server');
});

test('protected routes reject missing and forged tokens', async () => {
    assert.equal((await get('/load')).status, 401);
    const jwt = require('../api/node_modules/jsonwebtoken');
    const forged = jwt.sign({ id: 1, username: 'hero_1' }, 'not-the-secret');
    assert.equal((await get('/load', forged)).status, 403);
});

test('implausible uploads are kept but flagged; honest ones are not', async () => {
    const token = await register('speedy');
    assert.equal((await post('/save', { state: heroSave({ playtimeMs: 1000, bestStage: 50, tokens: 100 }) }, token)).status, 200);
    clock += 1000;
    // Uploads a second apart can't carry 99 in every skill or 950 new stages: inside the ceilings, they are listed for the
    // owner, not flagged (only numbers beyond any possible save flag at once)
    const at99 = { xp: 13_034_431 };
    const res = await (await post('/save', { state: { ...heroSave({ bestStage: 1000 }), skills: { combat: at99, woodcutting: at99, mining: at99 } } }, token)).json();
    assert.equal(res.flagged, false);
    assert.deepEqual(await peek.flags('speedy'), []);
    const listed = await peek.reviews('speedy');
    assert.deepEqual(listed.map(r => r.metric).sort(), ['bestStage', 'totalXp']);
    const stage = listed.find(r => r.metric === 'bestStage');
    assert.deepEqual([stage.value, stage.from, stage.uploads], [1000, 50, 1], 'what it reached, from where');
    assert.ok(stage.share > 1 && Math.abs(stage.share - 950 / stage.allowed) < 1e-9, `${stage.share} of its allowance`);
    const loaded = await (await get('/load', token)).json();
    assert.equal(loaded.state.combat.bestStage, 1000, 'the save itself is accepted');

    // A first upload is checked against what no save can reach (a skill's XP past where every skill stops).
    const fresh = await register('fresh_cheat');
    assert.equal((await (await post('/save', { state: { ...heroSave(), skills: { combat: { xp: 0 }, mining: { xp: 1e12 } } } }, fresh)).json()).flagged, true);

    // A save played with the developer switches on (they only work on a local host) is flagged.
    const dev = await register('dev_switches');
    assert.equal((await (await post('/save', { state: { ...heroSave(), settings: { devUnlockAll: true } } }, dev)).json()).flagged, true);
    const event = await register('forced_event');
    assert.equal((await (await post('/save', { state: { ...heroSave(), settings: { forceEvent: 'gold_fever' } } }, event)).json()).flagged, true);
    assert.equal((await (await post('/save', { state: { ...heroSave(), settings: { devUnlockAll: false, forceEvent: null } } }, await register('honest_settings'))).json()).flagged, false);

    // Trial tiers the best stage could not have cleared are flagged; earned ones are not.
    const trialsAt = (bestStage, cleared) => ({ ...heroSave({ bestStage }), trials: { active: null, cleared } });
    assert.equal((await (await post('/save', { state: trialsAt(120, { brutes: 5 }) }, await register('forged_trials'))).json()).flagged, true);
    assert.equal((await (await post('/save', { state: trialsAt(280, { brutes: 5 }) }, await register('earned_trials'))).json()).flagged, false);

    // The numbers checked are the server's own reading of the save: a raw field can't be dressed up. A far stage under a
    // modest best stage is read as the best stage it makes (the save's own wall, MAX_STAGE), and checked as that: on a new
    // account, far past what its first minutes allow, so listed.
    const sneaky = await register('sneaky_stage', { fresh: true });
    const sneakySave = { ...heroSave(), combat: { stage: 999999, bestStage: 1, maxStage: 1 } };
    assert.equal((await post('/save', { state: sneakySave }, sneaky)).status, 200);
    assert.equal((await peek.metrics('sneaky_stage')).bestStage, 10000);
    assert.deepEqual((await peek.reviews('sneaky_stage')).map(r => [r.metric, r.value, r.from]), [['bestStage', 10000, 0]], 'a far stage under a modest best stage');

    // Growth is measured from each number's highest value and when it was reached. (`said`: whatever the check says of a
    // save, flagged or listed; growth is only ever listed.)
    const { plausibilityFlags } = app;
    const { plausibleAttackDamage, honestClimb } = await import('../src/core/power.js');
    const hour = 3600 * 1000;
    const t0 = clock;
    const m = (o = {}) => ({ bestStage: 1, titanKills: 0, dungeonClears: 0, totalXp: 0, tokens: 0, attackDamage: 0, ...o });
    const run = (peaks, metrics, at) => plausibilityFlags(peaks, metrics, at, plausibleAttackDamage, honestClimb);
    const said = r => [...r.flags, ...r.review.map(g => g.reason)];
    const listedFor = (r, reason) => r.review.some(g => g.reason === reason) && !r.flags.includes(reason);
    const highs = metrics => run(null, metrics, t0).peaks;
    assert.deepEqual(said(run(highs(m({ bestStage: 40 })), m({ bestStage: 90, totalXp: 2e6 }), t0 + hour)), [], 'a good hour is fine');
    const today = m({ bestStage: 90, tokens: 900, titanKills: 10, totalXp: 9e6 });
    const restored = run(highs(today), m({ bestStage: 60, tokens: 10, titanKills: 4, totalXp: 5e6 }), t0 + 2 * 60 * 1000);
    assert.deepEqual(said(restored), [], 'going back (a restored backup) is not cheating');
    assert.deepEqual(said(run(restored.peaks, today, t0 + 4 * 60 * 1000)), [], 'nor is coming forward to the newer save again');
    assert.deepEqual(said(run(highs(m()), m({ totalXp: 30e6 }), t0 + 12 * hour)), [], 'a long absence allows a long replay');
    assert.ok(listedFor(run(highs(m()), m({ totalXp: 30e6 }), t0 + 60 * 1000), 'total XP grew faster than any play could'), 'but not a minute later');
    assert.ok(run(null, m({ bestStage: 5, attackDamage: 1e12 }), t0).flags.includes('attack beyond what its best stage allows'), 'a weapon no play could make');
    // Stars come with Ascensions only: a few a day, and none past what any save could hold.
    assert.ok(run(null, m({ stars: 200000 }), t0).flags.includes('Stars beyond any possible save'));
    assert.deepEqual(said(run(highs(m({ stars: 20 })), m({ stars: 50 }), t0 + 24 * hour)), [], 'an Ascension a day');
    assert.ok(listedFor(run(highs(m({ stars: 20 })), m({ stars: 400 }), t0 + hour), 'Stars grew faster than any play could'));
    // What honest players were flagged for (November 2026): one Ascension of a deep hero, a stock of bars worked at the anvil,
    // and a full bank of Titans won in a row, each upload a minute apart
    assert.deepEqual(said(run(highs(m({ stars: 300 })), m({ stars: 350 }), t0 + 60 * 1000)), [], "100 million tokens' Ascension");
    assert.deepEqual(said(run(highs(m({ totalXp: 70e6 })), m({ totalXp: 80e6 }), t0 + 60 * 1000)), [], 'bars worked at the anvil');
    // (a bank of eight since R29: data/dungeons.js TITAN_BANK)
    let titans = highs(m({ titanKills: 10 }));
    for (const [i, titanKills] of [11, 12, 13, 14, 15, 16, 17, 18].entries()) {
        const up = run(titans, m({ titanKills }), t0 + (i + 1) * 60 * 1000);
        assert.deepEqual(said(up), [], `Titan ${i + 1} of a full bank`);
        titans = up.peaks;
    }
    assert.ok(listedFor(run(titans, m({ titanKills: 20 }), t0 + 9 * 60 * 1000), 'Titans defeated grew faster than any play could'), 'more than a bank holds');
    // Combat's levels past 99 (the War Tree's points): seven at once for a hero at the old cap, then a few a day at most
    assert.deepEqual(said(run(highs(m()), m({ warLevel: 7 }), t0 + 60 * 1000)), [], 'the old cap brings seven at once');
    assert.ok(listedFor(run(highs(m({ warLevel: 7 })), m({ warLevel: 40 }), t0 + hour), 'combat levels past 99 grew faster than any play could'));
    assert.deepEqual(said(run(highs(m({ warLevel: 7 })), m({ warLevel: 21 }), t0 + 5 * 24 * hour)), [], 'level 120 in five days');
    // A prestige pays more with Stars, so the tokens may grow as much faster.
    const tokensIn = (gain, tokens) => listedFor(run(highs(m({ bestStage: 300, tokens: 0 })), m({ bestStage: 300, tokens, tokenGain: gain }), t0 + hour), 'prestige tokens grew faster than any play could');
    assert.equal(tokensIn(1, 30_000), true);
    assert.equal(tokensIn(11, 30_000), false);
    // The best stage may grow by what its depth allows: fast early, slowly late.
    const climbed = (from, to, hours) => listedFor(run(highs(m({ bestStage: from })), m({ bestStage: to }), t0 + hours * hour), 'best stage grew faster than any play could');
    assert.equal(climbed(1, 120, 2), false, 'a new player\'s first hours');
    assert.equal(climbed(250, 300, 24), false, 'a good day late in the game');
    assert.equal(climbed(300, 400, 168), false, 'a week late in the game');
    assert.equal(climbed(250, 900, 24), true, 'six hundred and fifty stages in a day, late');
    assert.equal(climbed(300, 450, 1), true, 'a hundred and fifty stages in an hour, late');
    assert.equal(climbed(400, 450, 24), false, 'fifty in a day past 400, where the monsters grow more slowly');
    assert.equal(climbed(600, 750, 1), false, 'a hundred and fifty in an hour past 600, a run fresh from a prestige in the dense deep');
    assert.equal(climbed(600, 1500, 24), true, 'nine hundred in a day past 600');
    assert.equal(climbed(2000, 2400, 24), true, 'four hundred in a day past 2,000');
});

test('a made-up climb is caught: bursts chained a minute apart, and a new account whose first save arrives far along', async () => {
    const { plausibilityFlags } = app;
    const { plausibleAttackDamage, honestClimb } = await import('../src/core/power.js');
    const minute = 60 * 1000;
    const t0 = clock;
    const m = (o = {}) => ({ bestStage: 1, titanKills: 0, dungeonClears: 0, totalXp: 0, tokens: 0, attackDamage: 0, ...o });
    const run = (peaks, metrics, at) => plausibilityFlags(peaks, metrics, at, plausibleAttackDamage, honestClimb);
    const said = r => [...r.flags, ...r.review.map(g => g.reason)];
    // each upload as far as the one before allows: from stage 300 the second is caught, the day's window counting the burst once
    let { peaks } = run(null, m({ bestStage: 300 }), t0);
    let stage = 300, caught = 0;
    for (let i = 1; i <= 30 && !caught; i++) {
        stage += Math.floor(honestClimb(stage, (minute + 30 * minute) / (60 * minute))) - 1;
        const r = run(peaks, m({ bestStage: stage }), t0 + i * minute);
        if (r.review.some(g => g.key === 'bestStage')) caught = i;
        peaks = r.peaks;
    }
    assert.ok(caught > 0 && caught <= 3, `caught at upload ${caught}`);
    // an honest day is never caught: from stage 300, a hundred stages over a day's uploads, an hour apart
    ({ peaks } = run(null, m({ bestStage: 300 }), t0));
    for (let h = 1; h <= 48; h++) {
        const r = run(peaks, m({ bestStage: 300 + Math.round(100 * Math.min(1, h / 24)) }), t0 + h * 60 * minute);
        assert.deepEqual(said(r), [], `hour ${h}`);
        peaks = r.peaks;
    }
    // highs kept before the windows: nothing said, and a window begins
    const old = { bestStage: { v: 300, at: t0 } };
    const begun = run(old, m({ bestStage: 310 }), t0 + 60 * minute);
    assert.deepEqual(said(begun), []);
    assert.equal(begun.peaks.bestStage.day.v, 310);

    // A new account's first save is measured from when it began to play: one that arrives far along is listed for the
    // owner, its numbers kept (a flag acts on numbers beyond any possible save only)
    const forger = await register('fresh_forger', { fresh: true });
    const forged = await (await post('/save', { state: heroSave({ bestStage: 2000, tokens: 1e6 }) }, forger)).json();
    assert.equal(forged.flagged, false);
    assert.deepEqual((await peek.reviews('fresh_forger')).map(r => r.metric).sort(), ['bestStage', 'tokens']);
    // each upload past the allowance that day counts on the day's row, which keeps its worst figures
    clock += 60 * 1000;
    await post('/save', { state: heroSave({ bestStage: 2100, tokens: 1e6 }) }, forger);
    const row = (await peek.reviews('fresh_forger')).find(r => r.metric === 'bestStage');
    assert.deepEqual([row.uploads, row.value, row.from], [2, 2100, 0], 'from where the day began, its worst');
    const newcomer = await register('fresh_newcomer', { fresh: true });
    assert.equal((await (await post('/save', { state: heroSave({ bestStage: 3, playtimeMs: 60000 }) }, newcomer)).json()).flagged, false, 'a real first minute');
    clock += 2 * 60 * 60 * 1000;
    assert.equal((await (await post('/save', { state: heroSave({ bestStage: 60, playtimeMs: 2 * 3600000 }) }, newcomer)).json()).flagged, false, 'and a good first two hours');
    assert.deepEqual(await peek.reviews('fresh_newcomer'), [], 'and not listed');
});

test("flags list before they act: a fixed check's old flags lapse, the owner's by hand stand, and only today's check flags", async () => {
    // the November false flags (012's bug 6): stored flags outlasted the fix, and five were cleared by hand
    const host = await register('lapse_host');
    const old = await register('old_flag');
    const owned = await register('owner_flag');
    for (const t of [host, old, owned]) await post('/save', { state: heroSave({ tokens: 400, bestStage: 60 }) }, t);
    const { clanId } = await (await post('/clans', { name: 'Lapsed Flags', tag: 'LAP' }, host)).json();
    for (const t of [old, owned]) await post('/clans/join', { clanId }, t);
    await peek.setFlags('old_flag', [{ at: clock - 3600 * 1000, reason: 'best stage grew faster than any play could' }]);   // the check before versions
    await peek.setFlags('owner_flag', [{ at: clock - 3600 * 1000, reason: 'flagged by the owner after review', by: 'owner' }]);
    const lapsed = await (await post('/clan/attack', { strikes: [], ms: 30000 }, old)).json();
    assert.equal(lapsed.capped, false, 'a flag of the check before this one counts no more');
    const held = await (await post('/clan/attack', { strikes: [], ms: 30000 }, owned)).json();
    assert.equal(held.capped, true, "the owner's own flag stands");
    // what this check writes carries its version, and stands
    const forger = await register('new_flag');
    const saved = await (await post('/save', { state: { ...heroSave({ tokens: 400, bestStage: 60 }), skills: { combat: { xp: 0 }, mining: { xp: 1e12 } } } }, forger)).json();   // beyond any possible save
    const [flag] = await peek.flags('new_flag');
    assert.deepEqual([flag.reason, flag.check], ['total XP beyond any possible save', 2]);
    await post('/clans/join', { clanId }, forger);
    assert.equal((await (await post('/clan/attack', { strikes: [], ms: 30000 }, forger)).json()).capped, true);
    // the game is told until when an account is flagged (Settings says so): on every save and load, 0 when it isn't
    const month = 30 * 24 * 3600 * 1000;
    assert.equal(saved.flaggedUntil, saved.timestamp + month);
    assert.equal((await (await get('/load', forger)).json()).flaggedUntil, saved.timestamp + month);
    assert.equal((await (await get('/load', owned)).json()).flaggedUntil, clock - 3600 * 1000 + month, "the owner's flag");
    assert.equal((await (await get('/load', old)).json()).flaggedUntil, 0, 'a lapsed flag');
    assert.equal((await (await post('/save', { state: heroSave({ tokens: 400, bestStage: 60 }) }, host)).json()).flaggedUntil, 0);
    await peek.setFlags('new_flag', [{ ...flag, at: clock - month - 1000 }]);   // (as if made thirty days ago)
    assert.equal((await (await post('/save', { state: heroSave({ tokens: 400, bestStage: 60 }) }, forger)).json()).flaggedUntil, 0, 'thirty days on, and a save no longer impossible');
});

test("the week's review list goes to the owner by mail (api/review.js): each account by name with its numbers, nothing else; no address, no mail", async () => {
    const { weeklyReview, LABELS } = require('../api/review.js');
    assert.deepEqual(app.RANKED.map(r => LABELS[r.key]), app.RANKED.map(r => r.label), "every ranked number in the check's words");
    const store = memory || require('../api/store.js');
    const quick = await register('quick_climber', { fresh: true });
    await post('/save', { state: heroSave({ bestStage: 900, playtimeMs: 3600 * 1000 }) }, quick);
    const sent = [];
    const send = async message => { sent.push(message); };
    const quiet = await weeklyReview({ store, send, to: '', now: clock });
    assert.deepEqual([quiet.sent, quiet.why, sent.length], [false, 'OWNER_ALERT_EMAIL is not set', 0], 'no address: no mail');
    const mailed = await weeklyReview({ store, send, to: 'owner@example.test', now: clock });
    assert.equal(mailed.sent, true);
    assert.ok(mailed.accounts >= 1);
    const [mail] = sent;
    assert.equal(mail.to, 'owner@example.test');
    assert.match(mail.subject, /^Fantasy Idle review list: \d+ accounts? this week$/);
    assert.match(mail.text, /\nquick_climber\n {2}best stage: 0 to 900, where [\d,]+ more was allowed \([\d.]+ times\), 1 day, 1 upload\n/);
    assert.ok(!mail.text.includes('@'), 'nobody\'s address, nor anything but names and numbers');
    // a week with nothing on it says so
    await weeklyReview({ store, send, to: 'owner@example.test', now: clock + 8 * 24 * 3600 * 1000 });
    assert.equal(sent[1].subject, 'Fantasy Idle review list: nothing this week');
});

test("the ceilings are the save's own: the best stage at its wall (MAX_STAGE), total XP at every skill stopped", async () => {
    // the best stage's was 6,000, weeks ahead of the deepest live hero, with two medals past it; total XP counted 13 skills
    const { MAX_STAGE } = await import('../src/core/state.js');
    const { SKILLS } = await import('../src/data/skills.js');
    const { XP_FOR_MAX_LEVEL } = await import('../src/core/xp.js');
    const { plausibleAttackDamage } = await import('../src/core/power.js');
    const ceiling = key => app.RANKED.find(r => r.key === key).ceiling;
    assert.equal(ceiling('bestStage'), MAX_STAGE, 'the mirror agrees with the game');
    const { TITAN_BANK } = await import('../src/data/dungeons.js');
    assert.equal(app.RANKED.find(r => r.key === 'titanKills').flat, TITAN_BANK, 'a full bank of Titans won in a row is allowed at a return');
    const everySkill = Object.keys(SKILLS).length * 2 * XP_FOR_MAX_LEVEL;
    assert.equal(ceiling('totalXp'), everySkill);
    const impossible = metrics => app.plausibilityFlags(null, { bestStage: 1, ...metrics }, clock, plausibleAttackDamage, null).flags;
    assert.deepEqual(impossible({ bestStage: MAX_STAGE }), [], 'the deepest a save can hold');
    assert.ok(impossible({ bestStage: MAX_STAGE + 1 }).includes('best stage beyond any possible save'));
    assert.deepEqual(impossible({ totalXp: everySkill }), [], 'every skill at its stop');
    assert.ok(impossible({ totalXp: everySkill + 1 }).includes('total XP beyond any possible save'));
    // a hero past the old ceiling, a month into his account: not flagged for it
    const deep = await register('past_six_thousand');
    const res = await (await post('/save', { state: heroSave({ bestStage: 7600, playtimeMs: 600 * 3600 * 1000 }) }, deep)).json();
    assert.equal(res.flagged, false);
    assert.deepEqual(await peek.flags('past_six_thousand'), []);
});

test('a save cannot reach the server\'s own objects', async () => {
    const villain = await register('proto_villain');
    const bystander = await register('bystander');
    await post('/save', { state: heroSave() }, bystander);
    const body = '{"state":{"version":3,"__proto__":{"toString":1,"ignoreExpiration":true,"polluted":"yes"},"combat":{"constructor":{"prototype":{"polluted":"yes"}}}}}';
    const res = await fetch(base + '/save', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${villain}` }, body });
    assert.equal(res.status, 200);
    await post('/leaderboard/consent', { optIn: true }, villain);
    await get('/leaderboard', villain);
    assert.equal(({}).polluted, undefined);
    assert.equal((await get('/load', bystander)).status, 200, 'everyone else still gets in');
});

test('clans: create, list, join, the member cap, leaving hands the clan on', async () => {
    const owner = await register('owner_1');
    const friend = await register('friend_1');
    assert.equal((await post('/clans', { name: 'x', tag: 'AB' }, owner)).status, 400, 'name too short');
    assert.equal((await post('/clans', { name: 'Iron Wolves', tag: 'A' }, owner)).status, 400, 'tag too short');
    const created = await post('/clans', { name: 'Iron Wolves', tag: 'iwf', description: 'Casual <b>fun</b>', lookingFor: 'anyone' }, owner);
    assert.equal(created.status, 200);
    const { clanId } = await created.json();
    assert.equal((await post('/clans', { name: 'Iron Wolves', tag: 'IW' }, friend)).status, 400, 'name taken');
    assert.equal((await post('/clans', { name: 'Second', tag: 'SEC' }, owner)).status, 400, 'already in a clan');

    const list = await (await get('/clans?search=wolves', friend)).json();
    assert.equal(list.clans.length, 1);
    assert.equal(list.clans[0].tag, 'IWF');
    assert.equal(list.clans[0].description, 'Casual bfun/b', 'markup stripped');

    assert.equal((await post('/clans/join', { clanId }, friend)).status, 200);
    const mine = await (await get('/clan', friend)).json();
    assert.equal(mine.members.length, 2);
    assert.equal(mine.clan.isOwner, false);

    // Owner leaves: the longest-serving member takes over; the last one out closes the clan.
    assert.equal((await post('/clans/leave', {}, owner)).status, 200);
    assert.equal((await (await get('/clan', friend)).json()).clan.isOwner, true);
    assert.equal((await post('/clans/leave', {}, friend)).status, 200);
    assert.equal((await (await get('/clans?search=wolves', friend)).json()).clans.length, 0);

    // The cap.
    const big = await register('captain');
    const { clanId: bigId } = await (await post('/clans', { name: 'Big Guild', tag: 'BIG' }, big)).json();
    for (let i = 0; i < 19; i++) assert.equal((await post('/clans/join', { clanId: bigId }, await register(`member_${i}`))).status, 200);
    assert.equal((await post('/clans/join', { clanId: bigId }, await register('one_too_many'))).status, 400, 'full at 20');
});

test("the clan list says who plays: each clan's members who played this past week, and the clans that play first", async () => {
    const giants = [await register('pulse_giant_0')];
    const { clanId: big } = await (await post('/clans', { name: 'Pulse Giants', tag: 'PLG' }, giants[0])).json();
    for (let i = 1; i < 4; i++) { giants.push(await register(`pulse_giant_${i}`)); await post('/clans/join', { clanId: big }, giants[i]); }
    const few = [await register('pulse_few_0'), await register('pulse_few_1')];
    const { clanId: small } = await (await post('/clans', { name: 'Pulse Few', tag: 'PLF' }, few[0])).json();
    await post('/clans/join', { clanId: small }, few[1]);
    for (const t of [...giants, ...few]) await post('/save', { state: heroSave({ bestStage: 30 }) }, t);
    for (const i of [0, 1, 3]) await peek.lastSaved(`pulse_giant_${i}`, clock - 8 * 24 * 3600 * 1000);   // a week and a day without a save (one still plays)
    const { clans } = await (await get('/clans?search=pulse', few[1])).json();
    assert.deepEqual(clans.map(c => [c.name, c.members, c.active]), [['Pulse Few', 2, 2], ['Pulse Giants', 4, 1]], 'the clan that plays first, though smaller');
    for (const key of ['id', 'name', 'tag', 'description', 'lookingFor', 'members', 'crown', 'stage']) assert.ok(key in clans[0], `${key} kept`);
    // members alike in who plays: the bigger first, as before
    await post('/save', { state: heroSave({ bestStage: 30 }) }, giants[1]);
    assert.deepEqual((await (await get('/clans?search=pulse', few[1])).json()).clans.map(c => c.name), ['Pulse Giants', 'Pulse Few']);
});

test("a clan's members are shown when they last played, in whole days and no finer", async () => {
    const lead = await register('seen_lead');
    const mate = await register('seen_mate');
    const fresh = await register('seen_fresh');
    const { clanId } = await (await post('/clans', { name: 'Seen Lately', tag: 'SEEN' }, lead)).json();
    await post('/clans/join', { clanId }, mate);
    await post('/clans/join', { clanId }, fresh);
    await post('/save', { state: heroSave({ bestStage: 30 }) }, lead);
    await post('/save', { state: heroSave({ bestStage: 30 }) }, mate);
    const seen = async hoursAgo => {
        await peek.lastSaved('seen_mate', clock - hoursAgo * 3600 * 1000);
        const { members } = await (await get('/clan', lead)).json();
        return members.find(m => m.username === 'seen_mate').seenDays;
    };
    assert.equal(await seen(0), 0, 'just now');
    assert.equal(await seen(23), 0, 'under a day says no more than that');
    assert.equal(await seen(24), 1);
    assert.equal(await seen(24 * 9 + 5), 9);
    const { members } = await (await get('/clan', mate)).json();
    assert.equal(members.find(m => m.username === 'seen_fresh').seenDays, null, 'no upload yet');
    assert.ok(!/"lastSaved"|"joinedAt"/.test(JSON.stringify(members)), 'no times, only the days');
});

test("the boss is the clan's, counted in its attacks: level 1 is CLAN_BOSS.first attacks of an average member, each seeing it in their own hits", async () => {
    const { CLAN_BOSS, clanPowerOf } = await import('../src/core/power.js');
    const solo = await register('lone_wolf');
    const { clanId } = await (await post('/clans', { name: 'Lone Wolves', tag: 'LONE' }, solo)).json();
    assert.ok(clanId);
    await post('/save', { state: heroSave({ tokens: 3000, bestStage: 200, playtimeMs: 200 * 3600 * 1000 }) }, solo);
    const view = await (await get('/clan', solo)).json();
    near(view.boss.maxHp, CLAN_BOSS.first * view.members[0].attackDamage, 'alone: that many of their own attacks');
    // a second member: the same attacks for the clan (not twice as many), each member seeing them in their own hits,
    // fewer of the deeper one's (their clan power is above one) and more of the other's
    const pal = await register('wolf_pal');
    await post('/save', { state: heroSave({ tokens: 300, bestStage: 120 }) }, pal);
    await post('/clans/join', { clanId }, pal);
    assert.deepEqual([await peek.flags('lone_wolf'), await peek.flags('wolf_pal')], [[], []]);
    const mine = await (await get('/clan', solo)).json();
    const theirs = await (await get('/clan', pal)).json();
    const attackOf = (v, name) => v.members.find(m => m.username === name).attackDamage;
    const stages = [200, 120];
    assert.ok(clanPowerOf(200, stages) > 1 && clanPowerOf(120, stages) < 1);
    near(mine.boss.maxHp, CLAN_BOSS.first * attackOf(mine, 'lone_wolf') / clanPowerOf(200, stages));
    near(theirs.boss.maxHp, CLAN_BOSS.first * attackOf(theirs, 'wolf_pal') / clanPowerOf(120, stages));
    assert.deepEqual([mine.boss.kills, mine.boss.levels, mine.banner.kills], [0, CLAN_BOSS.levels, 0]);
});

test('two members far apart share the boss by how deep they are, not by their damage, and fell it as fast together', async () => {
    // the owner's report (October 2026): heroes a million times apart, and only the strongest member's attacks moved it
    const { CLAN_BOSS, clanPowerOf } = await import('../src/core/power.js');
    const deep = await register('deep_one');
    const shallow = await register('shallow_one');
    await post('/save', { state: heroSave({ tokens: 1e6, bestStage: 480, playtimeMs: 400 * 3600 * 1000 }) }, deep);
    await post('/save', { state: heroSave({ tokens: 20, bestStage: 30 }) }, shallow);
    assert.deepEqual([await peek.flags('deep_one'), await peek.flags('shallow_one')], [[], []]);
    const { clanId } = await (await post('/clans', { name: 'Far Apart', tag: 'FAR' }, deep)).json();
    await post('/clans/join', { clanId }, shallow);
    const view = await (await get('/clan', deep)).json();
    const attackOf = name => view.members.find(m => m.username === name).attackDamage;
    assert.ok(attackOf('deep_one') > 1000 * attackOf('shallow_one'), 'their damage is thousands of times apart');
    const a = await (await post('/clan/attack', { strikes: [], ms: 30000 }, deep)).json();
    const b = await (await post('/clan/attack', { strikes: [], ms: 30000 }, shallow)).json();
    const [strong, weak] = [clanPowerOf(480, [480, 30]), clanPowerOf(30, [480, 30])];
    near(strong / weak, 4, 'sixteen times as deep: four times as much');
    near(1 - a.hp / a.maxHp, strong / CLAN_BOSS.first, 'the deeper one: their power\'s share of one attack');
    near(1 - b.hp / b.maxHp, (strong + weak) / CLAN_BOSS.first, 'together, two attacks: as fast as two average members');
    near(a.damage, attackOf('deep_one'), 'each sees their own damage');
    near(b.damage, attackOf('shallow_one'));
    const board = (await (await get('/clan', shallow)).json()).board;
    assert.deepEqual(board.map(r => r.username), ['deep_one', 'shallow_one']);
    near(board[0].share, 0.8);
    near(board[1].share, 0.2);
});

test('the clan boss: damage comes from the stored save, three attacks a day, and a kill raises the banner of every member, fought or not', async () => {
    const a = await register('striker_a');
    const b = await register('striker_b');
    const { clanId } = await (await post('/clans', { name: 'Boss Hunters', tag: 'BH' }, a)).json();
    await post('/clans/join', { clanId }, b);

    assert.equal((await post('/clan/attack', {}, a)).status, 400, 'no stored save yet');
    await post('/save', { state: heroSave({ tokens: 400, bestStage: 60 }) }, a);
    const quiet = await (await post('/save', { state: heroSave({ tokens: 0, bestStage: 1 }) }, b)).json();
    assert.deepEqual(quiet.banner, { week: '2026-W40', kills: 0 }, 'every save says the clan\'s banner');

    const view = await (await get('/clan', a)).json();
    assert.equal(view.attacksLeft, 3);
    const strong = view.members.find(m => m.username === 'striker_a').attackDamage;
    const weak = view.members.find(m => m.username === 'striker_b').attackDamage;
    assert.ok(strong > weak, 'tokens show up in the server-computed damage');
    const { CLAN_BOSS, clanPowerOf } = await import('../src/core/power.js');
    near(view.boss.maxHp, CLAN_BOSS.first * strong / clanPowerOf(60, [60, 1]), 'in the striker\'s own hits');

    const hit = await (await post('/clan/attack', { damage: 1e15 }, a)).json();
    near(hit.damage, strong, 'a damage number sent by the client is ignored');
    await post('/clan/attack', {}, a);
    await post('/clan/attack', {}, a);
    assert.equal((await post('/clan/attack', {}, a)).status, 400, 'three a day');

    // next day: the boss falls to a
    await peek.bossHpToOne();
    clock += 24 * 3600 * 1000;
    const kill = await (await post('/clan/attack', {}, a)).json();
    assert.equal(kill.killed, true);
    assert.deepEqual(kill.banner, { week: '2026-W40', kills: 1 });
    // b never fought: the banner is theirs as well, in every save and load
    assert.equal((await (await post('/save', { state: heroSave({ tokens: 0, bestStage: 1 }) }, b)).json()).banner.kills, 1);
    assert.equal((await (await get('/load', b)).json()).banner.kills, 1);
    // and that is the whole reward: nothing to claim
    assert.equal((await (await get('/rewards', a)).json()).rewards.length, 0);
    assert.equal((await (await get('/rewards', b)).json()).rewards.length, 0);
    assert.equal((await post('/clan/attack', {}, a)).status, 400, 'no attacking a dead boss');
});

test('the banner is the week\'s: a new week starts it from nothing, and pays nothing at its end', async () => {
    const leader = await register('weekly_a');
    const helper = await register('weekly_b');
    const { clanId } = await (await post('/clans', { name: 'Weeklies', tag: 'WK' }, leader)).json();
    await post('/clans/join', { clanId }, helper);
    await post('/save', { state: heroSave({ tokens: 200 }) }, leader);
    await post('/save', { state: heroSave({ tokens: 10 }) }, helper);
    await get('/clan', leader);   // (the week's boss is made on the clan's first look)
    await peek.bossHpToOne();
    await post('/clan/attack', {}, leader);
    const week = (await (await get('/clan', leader)).json()).banner;
    assert.equal(week.kills, 1);
    clock += 8 * 24 * 3600 * 1000; // next week
    const next = (await (await post('/save', { state: heroSave({ tokens: 10 }) }, helper)).json()).banner;
    assert.notEqual(next.week, week.week);
    assert.equal(next.kills, 0);
    await get('/clan', leader);
    assert.equal((await (await get('/rewards', leader)).json()).rewards.length, 0, 'no participation or top-three rewards');
    assert.equal((await (await get('/rewards', helper)).json()).rewards.length, 0);
});

test('leaderboards: opt-in only, server-computed, flagged accounts left out, a weekly view', async () => {
    const shy = await register('shy_one');
    const proud = await register('proud_one');
    const cheat = await register('cheater');
    const quick = await register('quick_one');
    await post('/save', { state: heroSave({ bestStage: 90 }) }, shy);
    await post('/save', { state: heroSave({ bestStage: 70 }) }, proud);
    await post('/save', { state: heroSave({ bestStage: 50, playtimeMs: 0 }) }, cheat);
    await post('/save', { state: heroSave({ bestStage: 50, playtimeMs: 0 }) }, quick);
    clock += 1000;
    await post('/save', { state: { ...heroSave({ bestStage: 60 }), skills: { combat: { xp: 0 }, mining: { xp: 1e12 } } } }, cheat);   // beyond any possible save
    await post('/save', { state: heroSave({ bestStage: 500, playtimeMs: 50 * 3600 * 1000 }) }, quick);   // too fast, inside the ceilings: listed

    for (const t of [proud, cheat, quick]) await post('/leaderboard/consent', { optIn: true }, t);
    const board = await (await get('/leaderboard?metric=bestStage', proud)).json();
    const names = board.entries.map(e => e.username);
    assert.ok(names.includes('proud_one'));
    assert.ok(!names.includes('shy_one'), 'not opted in');
    assert.ok(!names.includes('cheater'), 'recently flagged');
    assert.ok(names.includes('quick_one'), 'listed for the owner, not flagged: on the board until the owner acts');
    assert.equal(board.me.value, 70);

    // Weekly: counts from the first save of the week.
    await post('/save', { state: heroSave({ bestStage: 70 }) }, proud);
    clock += 3600 * 1000;
    await post('/save', { state: heroSave({ bestStage: 85, playtimeMs: 3600 * 1000 }) }, proud);
    clock += 61 * 1000; // past the board cache
    const weekly = await (await get('/leaderboard?metric=bestStage&period=week', proud)).json();
    assert.equal(weekly.me.value, 15);

    await post('/leaderboard/consent', { optIn: false }, proud);
    const after = await (await get('/leaderboard?metric=bestStage', proud)).json();
    assert.equal(after.me, null, 'opting out removes you at once');
});

test('the Cradle\'s board: who felled the Unsung and its Echoes, the first to it above, for good', async () => {
    const felled = (best, falls) => ({ ...heroSave({ bestStage: best, playtimeMs: 900 * 3600 * 1000 }), unsung: { falls, best: 0, tries: 3, firstAt: clock, before: null } });
    const early = await register('cradle_early');
    const late = await register('cradle_late');
    const deep = await register('cradle_deep');
    const none = await register('cradle_none');
    const shy = await register('cradle_shy');
    for (const t of [early, late, none, shy]) await post('/save', { state: felled(2300, 0) }, t);
    await post('/save', { state: felled(3900, 1) }, deep);
    for (const t of [early, late, deep, none]) await post('/leaderboard/consent', { optIn: true }, t);
    clock += 3600 * 1000;
    await post('/save', { state: felled(2300, 1) }, shy);
    await post('/save', { state: felled(2300, 1) }, early);
    const day = clock;
    clock += 3600 * 1000;
    await post('/save', { state: felled(2300, 1) }, late);
    await post('/save', { state: felled(2310, 1) }, early);   // (a later upload doesn't move his day)
    clock += 3600 * 1000;
    await post('/save', { state: felled(3900, 2) }, deep);
    clock += 61 * 1000;
    const board = await (await get('/leaderboard?metric=unsung&period=week', late)).json();
    assert.equal(board.period, 'all', 'no week of it: a fall is for good');
    const mine = board.entries.filter(e => /^cradle_/.test(e.username));
    assert.deepEqual(mine.map(e => [e.username, e.value]), [['cradle_deep', 2], ['cradle_early', 1], ['cradle_late', 1]], 'an Echo above, then whoever was first; none without a fall, none not opted in');
    assert.equal(mine[1].at, day);
    assert.ok(mine[2].at > day);
    // a save from before the fall, restored and then left again, doesn't move his day
    await post('/save', { state: felled(2300, 0) }, early);
    clock += 3600 * 1000;
    await post('/save', { state: felled(2300, 1) }, early);
    clock += 61 * 1000;
    const kept = await (await get('/leaderboard?metric=unsung', early)).json();
    assert.equal(kept.entries.find(e => e.username === 'cradle_early').at, day, 'the first stays the first');
    // no more falls than the doors a best stage has come to
    await post('/save', { state: felled(2300, 9) }, none);
    clock += 61 * 1000;
    const again = await (await get('/leaderboard?metric=unsung', none)).json();
    assert.equal(again.me.value, 1);
});

test('parallel attacks fell a level once: the banner counts it once', async () => {
    const a = await register('race_a');
    const b = await register('race_b');
    await post('/save', { state: heroSave({ tokens: 50 }) }, a);
    await post('/save', { state: heroSave({ tokens: 50 }) }, b);
    const { clanId } = await (await post('/clans', { name: 'Racers One', tag: 'RC1' }, a)).json();
    await post('/clans/join', { clanId }, b);
    await get('/clan', a);
    await peek.bossHpToOne();
    const answers = await Promise.all([a, a, b, b].map(t => post('/clan/attack', {}, t).then(r => r.json())));
    assert.equal(answers.filter(r => r.killed).length, 1, 'one kill');
    assert.equal((await (await get('/clan', b)).json()).banner.kills, 1);
});

test('an absurd save cannot break its clan', async () => {
    const owner = await register('giant_owner');
    const giant = await register('giant');
    const { clanId } = await (await post('/clans', { name: 'Giants', tag: 'GNT' }, owner)).json();
    await post('/clans/join', { clanId }, giant);
    await post('/save', { state: heroSave({ tokens: 10 }) }, owner);
    await post('/save', { state: heroSave({ tokens: 1e19, bestStage: 1 }) }, giant);
    const view = await get('/clan', owner);
    assert.equal(view.status, 200);
    const data = await view.json();
    assert.ok(Number.isFinite(data.boss.maxHp) && data.boss.maxHp > 0, `boss HP ${data.boss.maxHp}`);
    const hit = await post('/clan/attack', {}, giant);
    assert.equal(hit.status, 200);
    const answer = await hit.json();
    assert.ok(Number.isFinite(answer.damage) && answer.damage <= answer.maxHp * 0.011, 'flagged: a sliver of the boss');
    const seen = (await (await get('/clan', owner)).json()).boss;
    assert.ok(data.boss.hp - seen.hp <= data.boss.maxHp * 0.011, 'and the owner sees no more of it gone');
    // The owner can remove them.
    assert.equal((await post('/clan/kick', { username: 'giant_owner' }, giant)).status, 409, 'only the owner removes members (409: a 403 would log the player out)');
    assert.equal((await post('/clan/kick', { username: 'giant' }, owner)).status, 200);
    assert.equal((await (await get('/clan', owner)).json()).members.length, 1);
    assert.equal((await (await get('/clan', giant)).json()).clan, null);
});

test("a clan's words hold no links, handles or invite codes; the game's own Discord may be named", async () => {
    const founder = await register('words_founder');
    for (const words of [{ description: 'Join us at discord.gg/abc123' }, { lookingFor: 'add me: @someone' }, { description: 'see https://example.com' }]) {
        const refused = await post('/clans', { name: 'Linked Up', tag: 'LNK', ...words }, founder);
        assert.equal(refused.status, 400, JSON.stringify(words));
        assert.match((await refused.json()).error, /links, handles or invite codes/);
    }
    assert.equal((await (await get('/clan', founder)).json()).clan, null, 'none was made');
    assert.equal((await post('/clans', { name: 'Linked Up', tag: 'LNK', description: "We talk on the game's Discord", lookingFor: 'Stage 1.5k, active' }, founder)).status, 200);
});

test('clan races: parallel creates leave no empty clan, parallel joins respect the cap', async () => {
    const solo = await register('double_founder');
    const results = await Promise.all([
        post('/clans', { name: 'Twin One', tag: 'TW1' }, solo),
        post('/clans', { name: 'Twin Two', tag: 'TW2' }, solo)
    ]);
    assert.equal(results.filter(r => r.status === 200).length, 1);
    const twins = (await (await get('/clans?search=twin', solo)).json()).clans;
    assert.equal(twins.length, 1, 'the losing clan is removed');
    assert.equal(twins[0].members, 1);

    const host = await register('crowded_host');
    const { clanId } = await (await post('/clans', { name: 'Crowded', tag: 'CRWD' }, host)).json();
    const joiners = [];
    for (let i = 0; i < 25; i++) joiners.push(await register(`crowd_${i}`));
    await Promise.all(joiners.map(t => post('/clans/join', { clanId }, t)));
    const view = await (await get('/clan', host)).json();
    assert.equal(view.members.length, 20, 'never past 20');
});

test("the week's Trial has a board of this week's runs only, and a stage past the best is flagged", async () => {
    const { trialWeekStart } = await import('../src/core/power.js');
    const { weeklyTrialAt } = await import('../src/data/trials.js');
    const week = weeklyTrialAt(clock);
    const trialSave = (bestStage, weekly) => ({ ...heroSave({ bestStage }), trials: { active: null, cleared: {}, best: { [week.trial.id]: weekly?.best || 0 }, laurels: 0, weekly } });
    const now = { start: week.start, id: week.trial.id, bar: 0, won: false, best: 240 };
    const stale = { ...now, start: week.start - 7 * 24 * 3600 * 1000, best: 270 };
    const keen = await register('keen_trialist');
    const old = await register('last_week');
    await post('/save', { state: trialSave(260, now) }, keen);
    await post('/save', { state: trialSave(280, stale) }, old);
    await post('/leaderboard/consent', { optIn: true }, keen);
    await post('/leaderboard/consent', { optIn: true }, old);
    clock += 61 * 1000;   // past the board cache
    const board = await (await get('/leaderboard?metric=weeklyTrial&period=week', keen)).json();
    assert.equal(board.metric, 'weeklyTrial');
    assert.equal(board.period, 'all', "the week's Trial is a weekly number already");
    assert.equal(board.me.value, 240);
    near(board.me.share, 240 / 260, 'shown as a share of the hero\'s own best stage');
    assert.ok(!board.entries.some(e => e.username === 'last_week'), "last week's run is not on this week's board");
    assert.equal(trialWeekStart(clock), week.start);
    // ranked by that share (the owner's go, 27 October 2026): a newer hero's good run tops a deeper hero's
    const deep = await register('deep_trialist');
    const fresh = await register('fresh_trialist');
    await post('/save', { state: trialSave(1260, { ...now, best: 1150 }) }, deep);
    await post('/save', { state: trialSave(400, { ...now, best: 390 }) }, fresh);
    await post('/leaderboard/consent', { optIn: true }, deep);
    await post('/leaderboard/consent', { optIn: true }, fresh);
    clock += 61 * 1000;
    const ranked = (await (await get('/leaderboard?metric=weeklyTrial', deep)).json()).entries.map(e => e.username);
    // 390 of 400 (98%), then 240 of 260 (92%), then 1,150 of 1,260 (91%)
    assert.deepEqual(['fresh_trialist', 'keen_trialist', 'deep_trialist'].map(n => ranked.indexOf(n)).sort((a, b) => a - b), ['fresh_trialist', 'keen_trialist', 'deep_trialist'].map(n => ranked.indexOf(n)), ranked.join(','));
    // a run in the week's Trial past the hero's best stage is impossible
    const forger = await register('trial_forger');
    assert.equal((await (await post('/save', { state: trialSave(100, { ...now, best: 400 }) }, forger)).json()).flagged, true);
});

test('leaderboards ignore inherited metric names', async () => {
    const t = await register('curious');
    const res = await (await get('/leaderboard?metric=constructor', t)).json();
    assert.equal(res.metric, 'bestStage');
});

test('password guessing stops after ten tries per name, and one address makes only three accounts a day', async () => {
    await register('guarded_hero');
    const from = { 'X-Forwarded-For': '203.0.113.7' };
    for (let i = 0; i < 10; i++) assert.equal((await post('/login', { username: 'guarded_hero', password: `wrong ${i}` }, null, from)).status, 400);
    assert.equal((await post('/login', { username: 'guarded_hero', password: 'correct horse' }, null, from)).status, 429, 'even the right password waits');
    clock += 16 * 60 * 1000;
    assert.equal((await post('/login', { username: 'guarded_hero', password: 'correct horse' }, null, from)).status, 200, 'after the window it works again');
    const farm = { 'X-Forwarded-For': '198.51.100.9' };
    for (let i = 0; i < 3; i++) assert.equal((await post('/register', { username: `farm_${i}`, password: 'correct horse', email: `farm_${i}@example.test` }, null, farm)).status, 200);
    const fourth = await post('/register', { username: 'farm_3', password: 'correct horse', email: 'farm_3@example.test' }, null, farm);
    assert.equal(fourth.status, 429);
    assert.match((await fourth.json()).error, /enough accounts for today/);
    clock += 25 * 60 * 60 * 1000;
    assert.equal((await post('/register', { username: 'farm_4', password: 'correct horse', email: 'farm_4@example.test' }, null, farm)).status, 200, 'the next day, another');
});

test("a member who leaves changes the clan's power, not the boss's health in attacks", async () => {
    const { CLAN_BOSS } = await import('../src/core/power.js');
    const owner = await register('honest_owner');
    const strong = await register('drive_by');
    await post('/save', { state: heroSave({ tokens: 50, bestStage: 30 }) }, owner);
    await post('/save', { state: heroSave({ tokens: 900, bestStage: 120 }) }, strong);
    const { clanId } = await (await post('/clans', { name: 'Honest Folk', tag: 'HF' }, owner)).json();
    await post('/clans/join', { clanId }, strong);
    const sized = (await (await get('/clan', owner)).json()).boss;
    await post('/clans/leave', {}, strong);
    const after = (await (await get('/clan', owner)).json());
    const own = after.members.find(m => m.username === 'honest_owner').attackDamage;
    assert.ok(after.boss.maxHp < sized.maxHp, `alone, the owner counts as an average member again: ${after.boss.maxHp} < ${sized.maxHp}`);
    near(after.boss.maxHp, CLAN_BOSS.first * own, 'that many attacks of the one who stayed');
    near(after.boss.hp / after.boss.maxHp, sized.hp / sized.maxHp);
});

test('a deleted clan does not hand out fresh attacks, and a huge item id cannot freeze the server', async () => {
    const solo = await register('solo_striker');
    await post('/save', { state: heroSave({ tokens: 10, bestStage: 20 }) }, solo);
    let landed = 0;
    for (let round = 0; round < 2; round++) {
        await post('/clans', { name: `Solo Band ${round}`, tag: `SB${round}` }, solo);
        for (let i = 0; i < 3; i++) if ((await post('/clan/attack', {}, solo)).status === 200) landed++;
        await post('/clans/leave', {}, solo);   // the last member: the clan is deleted
    }
    assert.equal(landed, 3, 'three a day, clan or no clan');
    const started = realNow();
    const res = await post('/save', { state: { version: 3, idCounter: Number.MAX_SAFE_INTEGER, inventory: [{ type: 'Ring' }, { type: 'Ring' }, { type: 'Ring' }] } }, solo);
    assert.equal(res.status, 200);
    assert.ok(realNow() - started < 5000, 'answered at once');
});

test('the health check says the database, the secret and the game code are all there', async () => {
    const res = await get('/health');
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('cache-control'), 'no-store');
    const body = await res.json();
    assert.deepEqual({ ok: body.ok, db: body.db, secret: body.secret, game: body.game }, { ok: true, db: true, secret: true, game: true });
});

test('with no database the connection fails on first use, not when the API loads; DATABASE_URL counts too, a Neon address or our own', { skip: !!realDb && 'the real-database run replaces this module' }, async () => {
    const saved = { POSTGRES_URL: process.env.POSTGRES_URL, DATABASE_URL: process.env.DATABASE_URL };
    delete process.env.POSTGRES_URL;
    delete process.env.DATABASE_URL;
    try {
        const { sql } = require('../api/database.js');   // loads with nothing set
        await assert.rejects(async () => sql`SELECT 1`, /DATABASE_URL/);
        // the Neon integration's own name for it is read too (this one is unpooled, so it is refused, unused)
        process.env.DATABASE_URL = 'postgresql://player:not-a-password@ep-quiet-sky-123456.eu-central-1.aws.neon.tech/game';
        await assert.rejects(async () => sql`SELECT 1`, /pooled connection string/);
        // any other address is a Postgres of our own (the fantasyidle.com server's, by its socket), through `pg`:
        // it fails when first asked, here for want of a server at all
        process.env.DATABASE_URL = 'postgresql://fantasyidle@/fantasyidle?host=/nonexistent-socket-dir';
        await assert.rejects(async () => sql`SELECT 1`, /ENOENT|connect/);
    } finally {
        for (const [key, value] of Object.entries(saved)) { if (value === undefined) delete process.env[key]; else process.env[key] = value; }
    }
});

/** The owner's gift (README "The API"): one row in rewards, as the SQL there adds it. */
async function giveGift(username, payload, dedupe = null) {
    if (memory) {
        const user = memory.db.users.find(u => u.username === username);
        return memory.addReward(user.id, 'gift', payload, clock, dedupe);
    }
    await pool.query('INSERT INTO rewards (user_id, kind, payload, created_at, dedupe) SELECT id, $2, $3, $4, $5 FROM users WHERE username = $1 ON CONFLICT (dedupe) DO NOTHING',
        [username, 'gift', payload, clock, dedupe]);
}

test("the owner's gifts: counted on save and load, claimed once by the game, never through the clan's list", async () => {
    const token = await register('gift_taker');
    assert.equal((await (await post('/save', { state: heroSave({ bestStage: 30 }) }, token)).json()).gifts, 0);
    await giveGift('gift_taker', JSON.stringify({ gold: 12000000, text: 'A gift from tufan' }), 'gift:test:first-gold');
    await giveGift('gift_taker', JSON.stringify({ gold: 12000000 }), 'gift:test:first-gold');   // the same key again: nothing
    const saved = await (await post('/save', { state: heroSave({ bestStage: 30 }) }, token)).json();
    assert.equal(saved.gifts, 1, 'the save answer says one waits');
    assert.equal((await (await get('/load', token)).json()).gifts, 1, 'so does the load answer');

    // a page running older code sees only the clan's rewards and cannot claim a gift by its id
    const listed = await (await get('/rewards', token)).json();
    assert.equal(listed.rewards.length, 0);
    const giftId = memory ? memory.db.rewards.find(r => r.kind === 'gift').id : (await pool.query("SELECT id FROM rewards WHERE kind = 'gift'")).rows[0].id;
    assert.equal((await (await post('/rewards/claim', { ids: [giftId] }, token)).json()).rewards.length, 0);

    const first = await (await post('/gifts/claim', {}, token)).json();
    assert.equal(first.gifts.length, 1);
    assert.equal(first.gifts[0].kind, 'gift');
    assert.equal(first.gifts[0].gold, 12000000);
    assert.equal(first.gifts[0].text, 'A gift from tufan');
    assert.equal((await (await post('/gifts/claim', {}, token)).json()).gifts.length, 0, 'paid once');
    assert.equal((await (await get('/load', token)).json()).gifts, 0);

    // a payload that isn't JSON claims as an empty gift, and can't rename itself
    await giveGift('gift_taker', 'not json', 'gift:test:broken');
    await giveGift('gift_taker', JSON.stringify({ kind: 'lastHit', id: 1, essence: 5 }), 'gift:test:renamed');
    const odd = (await (await post('/gifts/claim', {}, token)).json()).gifts;
    assert.equal(odd.length, 2);
    assert.ok(odd.every(g => g.kind === 'gift'));
    assert.equal(odd.find(g => g.essence).essence, 5);
    assert.equal((await post('/gifts/claim', {})).status, 401, 'a token is needed');
});

test('a clan attack is a fight: strikes in the openings add, a forged list no more than a perfect one, attacks wait up to six', async () => {
    const a = await register('guard_breaker');
    await post('/clans', { name: 'Guard Breakers', tag: 'GB' }, a);
    await post('/save', { state: heroSave({ tokens: 400, bestStage: 60 }) }, a);
    const view = await (await get('/clan', a)).json();
    assert.equal(view.attacksLeft, 3);
    assert.equal(view.attackBank, 6);
    assert.equal(view.fightSeconds, 30);
    const plain = view.members[0].attackDamage;
    const quarters = Array.from({ length: 121 }, (_, i) => i * 250);
    const openings = quarters.filter(t => t >= 4000 && (t - 4000) % 6000 < 2000);

    const fought = await (await post('/clan/attack', { strikes: openings, ms: 30000 }, a)).json();
    assert.ok(fought.damage > plain, `strikes in the openings add (${fought.damage} > ${plain})`);
    assert.equal(fought.strikes, openings.length, 'every strike in an opening landed');
    assert.deepEqual([fought.rank, fought.of, fought.attacksLeft], [1, 1, 2]);
    const forged = await (await post('/clan/attack', { strikes: Array.from({ length: 5000 }, (_, i) => i * 6), ms: 30000, damage: 1e15 }, a)).json();
    assert.ok(forged.damage <= fought.damage, 'a forged list deals no more than a perfect player');
    const early = await (await post('/clan/attack', { strikes: [], ms: 5000 }, a)).json();
    assert.ok(early.damage < plain, 'a fight given up early deals less');
    const none = await post('/clan/attack', {}, a);
    assert.equal(none.status, 400);
    assert.match((await none.json()).error, /3 more come each day/);

    // two quiet days: six wait, and not more
    clock += 2 * 24 * 3600 * 1000;
    assert.equal((await (await get('/clan', a)).json()).attacksLeft, 6);
    clock += 3 * 24 * 3600 * 1000;
    assert.equal((await (await get('/clan', a)).json()).attacksLeft, 6, 'the bank holds six');
    for (let i = 0; i < 6; i++) assert.equal((await post('/clan/attack', {}, a)).status, 200, `attack ${i + 1} of the six waiting`);
    assert.equal((await post('/clan/attack', {}, a)).status, 400, 'then none');
    clock += 24 * 3600 * 1000;
    assert.equal((await (await get('/clan', a)).json()).attacksLeft, 3, 'a new day brings three');
});

test('attacks given back by hand still land: each attack takes the next free slot of the day', async () => {
    // regression (the owner's report): slots were the attacks waiting plus ten, so two attacks given back
    // by hand collided with the morning's slots and every send was refused ("Sending…" for good)
    const t = await register('given_back');
    await post('/clans', { name: 'Second Wind', tag: 'SW' }, t);
    await post('/save', { state: heroSave({ tokens: 50, bestStage: 30 }) }, t);
    for (let i = 0; i < 3; i++) assert.equal((await post('/clan/attack', {}, t)).status, 200);
    assert.equal((await post('/clan/attack', {}, t)).status, 400);
    if (memory) memory.db.charges.get(memory.db.users.find(u => u.username === 'given_back').id).charges += 2;
    else await pool.query("UPDATE clan_charges SET charges = charges + 2 WHERE user_id = (SELECT id FROM users WHERE username = 'given_back')");
    assert.equal((await post('/clan/attack', {}, t)).status, 200, 'the first given back');
    assert.equal((await post('/clan/attack', {}, t)).status, 200, 'and the second');
    assert.equal((await post('/clan/attack', {}, t)).status, 400, 'then none');
});

const WEEK_MS = 7 * 24 * 3600 * 1000;
const DAY_MS = 24 * 3600 * 1000;
/** Move the test clock to the next Monday, `hours` into it (UTC). */
function toMonday(hours = 1) {
    const monday = Date.UTC(2026, 8, 28);
    clock = monday + Math.ceil((clock + 1 - monday) / WEEK_MS) * WEEK_MS + hours * 3600 * 1000;
}

test('honest attacks deal their full damage; an account flagged for impossible numbers deals at most 1% of the boss', async () => {
    // regression (the owner's report): a forged save joined after the boss appeared and felled it with one
    // attack of 100T, the most any attack could deal. A cap of a seventh for everyone hid honest players' real
    // damage, so only a flagged account is held back now.
    toMonday();
    const host = await register('full_host');
    const { clanId } = await (await post('/clans', { name: 'Full Swings', tag: 'FUL' }, host)).json();
    await post('/save', { state: heroSave({ tokens: 400, bestStage: 60 }) }, host);
    const forger = await register('flagged_giant');
    await post('/save', { state: heroSave({ tokens: 1e19, bestStage: 400 }) }, forger);   // tokens beyond any possible save
    await post('/clans/join', { clanId }, forger);
    const { maxHp } = (await (await get('/clan', host)).json()).boss;
    for (let i = 0; i < 3; i++) {
        const hit = await (await post('/clan/attack', { strikes: [], ms: 30000 }, forger)).json();
        near(hit.damage, hit.maxHp * 0.01, `attack ${i + 1}: 1% of ${hit.maxHp}`);
        assert.equal(hit.capped, true);
    }
    // the host's perfect fight: its full damage, whatever share of the boss that is
    const quarters = Array.from({ length: 121 }, (_, i) => i * 250);
    const best = await (await post('/clan/attack', { strikes: quarters, ms: 30000 }, host)).json();
    assert.equal(best.capped, false, `${best.damage} of ${maxHp}`);
    assert.ok(best.damage > maxHp * 0.01);
});

test('a felled boss comes back the next day a level stronger (x1.2), one kill a day; each kill raises the banner; Monday starts over', async () => {
    toMonday();
    const host = await register('level_host');
    const sleeper = await register('level_sleeper');
    const { clanId } = await (await post('/clans', { name: 'Level Climbers', tag: 'LVL' }, host)).json();
    await post('/save', { state: heroSave({ tokens: 2000, bestStage: 90 }) }, sleeper);
    await post('/clans/join', { clanId }, sleeper);
    toMonday();   // a week on: the sleeper hasn't played since
    await post('/save', { state: heroSave({ tokens: 400, bestStage: 60 }) }, host);
    const first = (await (await get('/clan', host)).json());
    const hostAttack = first.members.find(m => m.username === 'level_host').attackDamage;
    assert.equal(first.boss.level, 1);
    const { CLAN_BOSS } = await import('../src/core/power.js');
    near(first.boss.maxHp, CLAN_BOSS.first * hostAttack, 'Monday\'s boss: the host is the clan\'s average, the only one who played this week');

    // felled on Monday: down until midnight UTC
    await peek.bossHpToOne();
    assert.equal((await (await post('/clan/attack', {}, host)).json()).killed, true);
    const refused = await post('/clan/attack', {}, host);
    assert.equal(refused.status, 400);
    assert.match((await refused.json()).error, /midnight UTC/);
    const down = (await (await get('/clan', host)).json());
    assert.deepEqual([down.boss.killed, down.boss.level, down.banner.kills], [true, 1, 1]);
    assert.ok(down.boss.nextInMs > 0 && down.boss.nextInMs <= DAY_MS && down.boss.nextInMs < down.boss.endsInMs);

    // Tuesday: level 2, a fifth more health, full; the sleeper has the banner too
    clock += DAY_MS;
    const tuesday = (await (await get('/clan', host)).json()).boss;
    assert.deepEqual([tuesday.level, tuesday.killed], [2, false]);
    near(tuesday.maxHp, first.boss.maxHp * 1.2);
    near(tuesday.hp, tuesday.maxHp);
    assert.equal((await (await get('/load', sleeper)).json()).banner.kills, 1, 'every member, fought or not');

    // level 2 felled: two levels on the banner
    await post('/clan/attack', {}, host);
    await peek.bossHpToOne();
    const second = await (await post('/clan/attack', {}, host)).json();
    assert.deepEqual([second.killed, second.banner.kills], [true, 2]);

    // Wednesday: level 3 (x1.44). Not felled: Thursday keeps it as it is, damage and all
    clock += DAY_MS;
    const wednesday = (await (await get('/clan', host)).json()).boss;
    assert.equal(wednesday.level, 3);
    near(wednesday.maxHp, first.boss.maxHp * 1.44);
    const hit = await (await post('/clan/attack', {}, host)).json();
    assert.equal(hit.killed, false);
    clock += DAY_MS;
    const thursday = (await (await get('/clan', host)).json());
    assert.equal(thursday.boss.level, 3);
    near(thursday.boss.hp, wednesday.maxHp - hit.damage);
    assert.equal(thursday.banner.kills, 2);

    // Monday: a new boss at level 1, and the banner starts again
    toMonday();
    const next = (await (await get('/clan', host)).json());
    assert.equal(next.boss.level, 1);
    assert.notEqual(next.boss.week, first.boss.week);
    assert.equal(next.banner.kills, 0);
});

test('an upload made over a cloud save the game had not seen is refused (409), and one over the right one is stored', async () => {
    const t = await register('two_devices');
    const first = await (await post('/save', { state: heroSave({ bestStage: 40 }) }, t)).json();
    const laptop = (await (await get('/load', t)).json()).lastSaved;
    clock += 60 * 1000;
    // the phone saves on top of what it saw
    const phone = await post('/save', { state: heroSave({ bestStage: 80 }), base: laptop }, t);
    assert.equal(phone.status, 200);
    clock += 60 * 1000;
    // the laptop, left open, uploads its older game over the cloud save it last saw: refused
    const stale = await post('/save', { state: heroSave({ bestStage: 40 }), base: laptop }, t);
    assert.equal(stale.status, 409);
    assert.equal((await (await get('/load', t)).json()).state.combat.bestStage, 80, 'the newer game stays');
    // after looking again (load), its upload goes over the save it now has seen
    const seen = (await (await get('/load', t)).json()).lastSaved;
    assert.equal((await post('/save', { state: heroSave({ bestStage: 81 }), base: seen }, t)).status, 200);
    // a page from before the check sends no base, and is stored as ever
    assert.equal((await post('/save', { state: heroSave({ bestStage: 82 }) }, t)).status, 200);
    // two uploads over the same save at once: one is stored, the other refused
    const now = (await (await get('/load', t)).json()).lastSaved;
    clock += 1000;
    const both = await Promise.all([post('/save', { state: heroSave({ bestStage: 90 }), base: now }, t), post('/save', { state: heroSave({ bestStage: 91 }), base: now }, t)]);
    assert.deepEqual(both.map(r => r.status).sort(), [200, 409]);
    assert.ok(first.success);
});

test('password guesses sent all at once are counted before they are checked: ten get an answer, the rest wait', async () => {
    await register('rushed_hero');
    const from = { 'X-Forwarded-For': '192.0.2.44' };
    const answers = await Promise.all(Array.from({ length: 30 }, (_, i) => post('/login', { username: 'rushed_hero', password: `guess ${i}` }, null, from)));
    assert.ok(answers.filter(r => r.status === 400).length <= 10, `${answers.filter(r => r.status === 400).length} checked`);
    assert.ok(answers.filter(r => r.status === 429).length >= 20);
    // the player, from their own address, still gets in: ten wrong guesses elsewhere don't lock them out
    assert.equal((await post('/login', { username: 'rushed_hero', password: 'correct horse' }, null, { 'X-Forwarded-For': '198.51.100.200' })).status, 200);
    // and accounts made all at once from one address are counted the same way
    const farm = { 'X-Forwarded-For': '203.0.113.99' };
    const made = await Promise.all(Array.from({ length: 25 }, (_, i) => post('/register', { username: `rush_farm_${i}`, password: 'correct horse', email: `rush_farm_${i}@example.test` }, null, farm)));
    assert.ok(made.filter(r => r.status === 200).length <= 3, `${made.filter(r => r.status === 200).length} accounts`);
    clock += 25 * 60 * 60 * 1000;
});

test("a clan's owner changes its words, by the same rule as at its start; nobody else can", async () => {
    const owner = await register('scribe_owner');
    const mate = await register('scribe_mate');
    const { clanId } = await (await post('/clans', { name: 'Quill Bearers', tag: 'QUIL', description: 'Old words', lookingFor: 'Old wish' }, owner)).json();
    await post('/clans/join', { clanId }, mate);
    const edit = (token, words) => post('/clan/words', words, token);
    assert.equal((await edit(mate, { description: 'Mine now' })).status, 409, 'a member');
    assert.equal((await edit(await register('scribe_stranger'), { description: 'Mine now' })).status, 400, 'no clan');
    const refused = await edit(owner, { description: 'New words', lookingFor: 'see t.me/somewhere' });
    assert.equal(refused.status, 400);
    assert.match((await refused.json()).error, /links, handles or invite codes/);
    const seen = async () => { const { clan } = await (await get('/clan', mate)).json(); return [clan.description, clan.lookingFor, clan.name, clan.tag]; };
    assert.deepEqual(await seen(), ['Old words', 'Old wish', 'Quill Bearers', 'QUIL'], 'nothing changed');

    const saved = await edit(owner, { description: 'New <words>', lookingFor: '', name: 'Stolen Name', tag: 'STOL' });
    assert.equal(saved.status, 200);
    assert.deepEqual(await saved.json(), { description: 'New words', lookingFor: '' });
    assert.deepEqual(await seen(), ['New words', '', 'Quill Bearers', 'QUIL'], 'the name and tag stay');
    const { clans } = await (await get('/clans?search=quill', mate)).json();
    assert.equal(clans[0].description, 'New words', 'on the list of clans too');
    await edit(owner, { lookingFor: 'Anyone' });
    assert.deepEqual((await seen()).slice(0, 2), ['New words', 'Anyone'], 'a line not sent stays as it was');
    await post('/clans/leave', {}, owner);
    assert.equal((await edit(mate, { description: 'The heir writes' })).status, 200, 'and one who takes the clan over');
});

test("leaving and coming back leaves the week's boss as it was; a strong stranger's hits count, and leaving takes nothing back", async () => {
    const owner = await register('steady_owner');
    const friend = await register('steady_friend');
    await post('/save', { state: heroSave({ tokens: 300, bestStage: 60 }) }, owner);
    await post('/save', { state: heroSave({ tokens: 300, bestStage: 60 }) }, friend);
    const { clanId } = await (await post('/clans', { name: 'Steady Hands', tag: 'STDY' }, owner)).json();
    await post('/clans/join', { clanId }, friend);
    const sized = (await (await get('/clan', owner)).json()).boss;
    await post('/clans/leave', {}, friend);
    await post('/clans/join', { clanId }, friend);
    const again = (await (await get('/clan', owner)).json()).boss;
    near(again.maxHp, sized.maxHp, 'the same boss as before');

    const host = await register('wary_host');
    const stranger = await register('drive_by_two');
    await post('/save', { state: heroSave({ tokens: 50, bestStage: 30 }) }, host);
    await post('/save', { state: heroSave({ tokens: 900, bestStage: 120 }) }, stranger);
    const wary = (await (await post('/clans', { name: 'Wary Folk', tag: 'WARY' }, host)).json()).clanId;
    await post('/clans/join', { clanId: wary }, stranger);
    const hit = await (await post('/clan/attack', { strikes: [], ms: 0 }, stranger)).json();   // given up at once: the least damage
    await post('/clans/leave', {}, stranger);
    const after = (await (await get('/clan', host)).json());
    const own = after.members.find(m => m.username === 'wary_host').attackDamage;
    // in the clan's attacks the boss is as it was, less the stranger's hit, in the host's own hits now
    const { CLAN_BOSS } = await import('../src/core/power.js');
    near(after.boss.maxHp, CLAN_BOSS.first * own);
    near(after.boss.hp / after.boss.maxHp, hit.hp / hit.maxHp, 'the hit stays dealt');
});

test('a clan fight sent twice (its answer lost) is one attack: answered again, one attack spent', async () => {
    const t = await register('twice_sent');
    await post('/save', { state: heroSave({ tokens: 50, bestStage: 30 }) }, t);
    await post('/clans', { name: 'Once Only', tag: 'ONCE' }, t);
    const fight = { strikes: [4100, 4400], ms: 30000, fightAt: clock - 1000 };
    const first = await post('/clan/attack', fight, t);
    assert.equal(first.status, 200);
    const one = await first.json();
    const again = await post('/clan/attack', fight, t);
    assert.equal(again.status, 200);
    const two = await again.json();
    assert.equal(two.damage, one.damage);
    assert.equal(two.attacksLeft, one.attacksLeft, 'no second attack spent');
    assert.equal((await (await get('/clan', t)).json()).board[0].attacks, 1);
    // both at once: still one
    const other = { ...fight, fightAt: clock - 500 };
    const pair = await Promise.all([post('/clan/attack', other, t), post('/clan/attack', other, t)]);
    assert.deepEqual(pair.map(r => r.status), [200, 200]);
    assert.equal((await (await get('/clan', t)).json()).board[0].attacks, 2);
});

test('a name is one account whatever its case', async () => {
    await register('CaseHero');
    assert.equal((await post('/register', { username: 'casehero', password: 'correct horse', email: 'case.other@example.test' })).status, 400);
    const res = await post('/login', { username: 'CASEHERO', password: 'correct horse' });
    assert.equal(res.status, 200);
});

test('a member left in a clan deleted under them is let out of it', async () => {
    const t = await register('left_behind');
    const { clanId } = await (await post('/clans', { name: 'Vanished', tag: 'VAN' }, t)).json();
    // its last member left as this one joined: the clan is gone, the membership not (made by hand here)
    if (memory) memory.db.clans = memory.db.clans.filter(c => c.id !== clanId);
    else await pool.query('DELETE FROM clans WHERE id = $1', [clanId]);
    const view = await get('/clan', t);
    assert.equal(view.status, 200);
    assert.equal((await view.json()).clan, null);
    assert.equal((await post('/clans', { name: 'Found Again', tag: 'FND' }, t)).status, 200, 'free to start another');
});

test("an owner away 30 days hands the clan to the longest-serving member who plays, once; with nobody playing it waits", async () => {
    const DAYS = n => n * 24 * 3600 * 1000;
    const lead = await register('away_lead');
    const first = await register('away_first');
    const second = await register('away_second');
    const third = await register('away_third');
    const { clanId } = await (await post('/clans', { name: 'Absent Lords', tag: 'ABS' }, lead)).json();
    assert.equal((await (await get('/clan', lead)).json()).clan.isOwner, true, 'one who has just started a clan, with no upload yet, is not away');
    await post('/clans/join', { clanId }, first);
    clock += 1000;
    await post('/clans/join', { clanId }, second);
    clock += 1000;
    await post('/clans/join', { clanId }, third);
    for (const t of [lead, first, second, third]) await post('/save', { state: heroSave({ bestStage: 30 }) }, t);
    for (const [i, name] of ['away_lead', 'away_first', 'away_second', 'away_third'].entries()) await peek.joinedAt(name, clock - DAYS(50) + i);
    const ownerSeenBy = async t => (await (await get('/clan', t)).json()).members.find(m => m.owner)?.username;

    await peek.lastSaved('away_lead', clock - DAYS(30) + 60000);
    assert.equal(await ownerSeenBy(second), 'away_lead', 'a minute short of thirty days');
    await peek.lastSaved('away_lead', clock - DAYS(30));
    await peek.lastSaved('away_first', clock - DAYS(8));   // the longest-serving hasn't played this past week,
    await peek.setFlags('away_second', [{ at: clock, reason: 'flagged by the owner after review', by: 'owner' }]);   // the next is flagged
    const looks = await Promise.all([get('/clan', third), get('/clan', first), get('/clan', lead)].map(p => p.then(r => r.json())));
    for (const view of looks) assert.equal(view.members.find(m => m.owner).username, 'away_third', 'whoever looks, at the same moment');
    assert.deepEqual(looks.map(v => v.clan.isOwner), [true, false, false]);
    assert.equal((await post('/clan/kick', { username: 'away_first' }, lead)).status, 409, 'the one who left it has no say now');

    await post('/save', { state: heroSave({ bestStage: 30 }) }, lead);
    assert.equal(await ownerSeenBy(lead), 'away_third', 'coming back, a member like any other');

    // the new owner goes too, and nobody plays: it waits, and the first to play takes it
    for (const [name, days] of [['away_third', 40], ['away_lead', 9], ['away_first', 9]]) await peek.lastSaved(name, clock - DAYS(days));
    await peek.setFlags('away_second', []);
    await peek.lastSaved('away_second', clock - DAYS(9));
    assert.equal(await ownerSeenBy(first), 'away_third', 'no one to take it');
    await post('/save', { state: heroSave({ bestStage: 30 }) }, first);
    assert.equal(await ownerSeenBy(second), 'away_first');
});

test("an owner who leaves hands the clan to the longest-serving member who plays, or the longest-serving of all", async () => {
    const lead = await register('heir_lead');
    const old = await register('heir_old');
    const young = await register('heir_young');
    const { clanId } = await (await post('/clans', { name: 'Next In Line', tag: 'NXT' }, lead)).json();
    await post('/clans/join', { clanId }, old);
    clock += 1000;
    await post('/clans/join', { clanId }, young);
    await post('/save', { state: heroSave({ bestStage: 30 }) }, young);
    await post('/clans/leave', {}, lead);
    assert.equal((await (await get('/clan', young)).json()).clan.isOwner, true, 'the one who plays, though newer');
    await post('/clans/leave', {}, young);
    assert.equal((await (await get('/clan', old)).json()).clan.isOwner, true, 'nobody plays: the one left');
});

test("a boss made at another size for its level moves to its size once: the same share of its health left, its attacks scaled with it", async () => {
    const { CLAN_BOSS } = await import('../src/core/power.js');
    const t = await register('patient_slayer');
    await post('/save', { state: heroSave({ tokens: 50, bestStage: 30 }) }, t);
    await post('/clans', { name: 'Patient Ones', tag: 'PAT' }, t);
    const hit = await (await post('/clan/attack', { strikes: [], ms: 30000 }, t)).json();
    await peek.bossBigger('patient_slayer', 1.5);   // as a level 1 of thirty attacks was, before 26 October 2026
    const moved = await (await get('/clan', t)).json();
    near(moved.boss.maxHp, CLAN_BOSS.first * moved.members[0].attackDamage, 'its size now');
    near(moved.boss.hp / moved.boss.maxHp, hit.hp / hit.maxHp, 'as far down as it was');
    near(moved.board[0].damage, hit.damage, 'the attack scaled with it');
    const again = (await (await get('/clan', t)).json()).boss;
    near(again.hp, moved.boss.hp, 'once');
});

test('a token whose name is no longer its account\'s is refused', async () => {
    const t = await register('renamed_one');
    assert.equal((await get('/load', t)).status, 200);
    if (memory) memory.db.users.find(u => u.username === 'renamed_one').username = 'someone_else';
    else await pool.query("UPDATE users SET username = 'someone_else' WHERE username = 'renamed_one'");
    clock += 11 * 60 * 1000;   // past the instance's memory of names
    assert.equal((await get('/load', t)).status, 401);
});

test('tokens can be revoked: "Sign out everywhere" and a password reset end every session before them; a token from before versions still plays', async () => {
    const jwt = require('../api/node_modules/jsonwebtoken');
    const phone = await register('many_devices');
    const laptop = (await (await post('/login', { username: 'many_devices', password: 'correct horse' })).json()).token;
    assert.equal(jwt.decode(phone).v, 0);
    // a token signed before tokens carried a version counts as version 0, as every account began
    const old = jwt.sign({ id: jwt.decode(phone).id, username: 'many_devices' }, 'test-secret', { expiresIn: '30d', algorithm: 'HS256' });
    for (const t of [old, phone, laptop]) assert.equal((await get('/load', t)).status, 200);   // (each checked, and kept in the instance's memory)
    // from the phone: every other session ends at once, the instance's memory too; the phone plays on with a fresh token
    const out = await post('/account/signout-all', {}, phone);
    assert.equal(out.status, 200);
    const fresh = (await out.json()).token;
    assert.equal(jwt.decode(fresh).v, 1);
    assert.equal((await get('/load', laptop)).status, 401, 'the other device');
    assert.equal((await get('/load', phone)).status, 401, "this device's old token");
    assert.equal((await get('/load', old)).status, 401, 'one from before versions');
    assert.equal((await get('/load', fresh)).status, 200, 'the fresh one plays');
    assert.equal((await post('/account/signout-all', {}, laptop)).status, 401, 'a device signed out signs no one out');
    assert.equal((await post('/account/signout-all', {})).status, 401, 'nor does nobody');
    // a password reset ends them too, and the account's own address hears of it in a line
    const from = { 'X-Forwarded-For': '192.0.2.40' };
    await post('/password/forgot', { email: emailOf('many_devices') }, null, from);
    const reset = await post('/password/reset', { email: emailOf('many_devices'), code: codeFor(emailOf('many_devices')), password: 'a whole new phrase' }, null, from);
    assert.equal(reset.status, 200);
    const afterReset = (await reset.json()).token;
    assert.equal((await get('/load', fresh)).status, 401, 'the session before the reset');
    assert.equal((await get('/load', afterReset)).status, 200, 'the device that reset it');
    const told = mailbox.at(-1);
    assert.deepEqual([told.to, told.subject], [emailOf('many_devices'), 'Your Fantasy Idle password was changed']);
    assert.match(told.text, /was just changed.*Forgot your password/s);
    const again = (await (await post('/login', { username: 'many_devices', password: 'a whole new phrase' })).json()).token;
    assert.equal(jwt.decode(again).v, 2, 'a login signs at the version now');
    assert.equal((await get('/load', again)).status, 200);
});

test("the team's tool says which clans are due to pass on, and can do it", async () => {
    const { team } = require('../api/team.js');
    const data = memory || require('../api/store.js');
    const lead = await register('due_lead');
    const heir = await register('due_heir');
    const { clanId } = await (await post('/clans', { name: 'Due To Pass', tag: 'DUE' }, lead)).json();
    await post('/clans/join', { clanId }, heir);
    await post('/save', { state: heroSave({ bestStage: 30 }) }, heir);
    await peek.joinedAt('due_lead', clock - 40 * 24 * 3600 * 1000);
    await peek.lastSaved('due_lead', clock - 31 * 24 * 3600 * 1000);
    const ownerNow = async () => (await data.getClan(clanId)).ownerId;
    const lines = [];
    const run = (...argv) => team(argv, { store: data, send: async () => {}, now: clock, print: l => lines.push(l) });
    const before = await ownerNow();
    assert.equal(await run('handovers'), 0);
    assert.ok(lines.includes(`#${clanId} Due To Pass: due_lead is due to hand it to due_heir`), lines.join(' / '));
    assert.equal(await ownerNow(), before, 'only said');
    assert.equal(await run('handovers', '--apply'), 0);
    assert.equal(await ownerNow(), (await data.findUserByName('due_heir')).id);
    assert.ok(lines.includes(`#${clanId} Due To Pass: due_lead handed it to due_heir`));
});

test("the team's tool clears and renames a clan, its kept rankings too, with a log and a word to its owner, and can put it back", async () => {
    const { team } = require('../api/team.js');
    const data = memory || require('../api/store.js');
    const run = async (...argv) => {
        const lines = [];
        const sent = [];
        const code = await team(argv, { store: data, send: async m => { sent.push(m); }, now: clock, print: l => lines.push(l), contact: 'team@example.test' });
        return { code, out: lines.join('\n'), sent };
    };
    const owner = await register('takedown_owner');
    const mate = await register('takedown_mate');
    const { clanId } = await (await post('/clans', { name: 'Rude Words', tag: 'RUDE', description: 'Something rude', lookingFor: 'More rudeness' }, owner)).json();
    await post('/clans/join', { clanId }, mate);
    const lastWeek = app.isoWeek(clock - 7 * 24 * 3600 * 1000);
    const kept = { clanId, name: 'Rude Words', tag: 'RUDE', division: 'bronze', rank: 1, kills: 1, score: 5, counted: 1 };
    await data.putRanking(lastWeek, [kept]);
    await data.putRanking('2026-W01', [kept]);
    const seen = async () => {
        const { clan } = await (await get('/clan', mate)).json();
        const shown = (await (await get('/clans/ranking', mate)).json()).last.divisions.flatMap(d => d.clans).filter(c => c.you).map(c => `${c.name} [${c.tag}]`);
        const old = (await data.getRanking('2026-W01')).filter(r => r.clanId === clanId).map(r => `${r.name} [${r.tag}]`);
        return { name: clan.name, tag: clan.tag, description: clan.description, lookingFor: clan.lookingFor, shown, old };
    };
    const logged = async () => (await data.teamLog(1000)).filter(e => e.subject === clanId && e.kind === 'clan');

    const listed = await run('list', 'rude words');
    assert.equal(listed.code, 0);
    assert.match(listed.out, new RegExp(`#${clanId} Rude Words \\[RUDE\\], 2 members, .*owner takedown_owner`));
    assert.match(listed.out, /description: Something rude/);
    assert.ok(!/@example\.test/.test(listed.out), 'never an address');
    assert.equal((await run('clear', String(clanId))).code, 1, 'no reason, no change');
    assert.equal((await run('clear', 'No Such Clan', '--reason', 'x')).code, 1);
    assert.equal((await seen()).description, 'Something rude');

    const cleared = await run('clear', 'RUDE WORDS', '--reason', 'it was rude');
    assert.equal(cleared.code, 0, cleared.out);
    assert.deepEqual([cleared.sent.length, cleared.sent[0].to], [1, 'takedown_owner@example.test'], 'its owner hears of it');
    assert.match(cleared.sent[0].text, /We cleared the description[\s\S]*Why: it was rude[\s\S]*reply to this mail/);
    assert.deepEqual([(await seen()).description, (await seen()).lookingFor, (await seen()).name], ['', '', 'Rude Words']);

    assert.equal((await run('clear', String(clanId), '--reason', 'r', '--description', 'see example.com')).code, 1, 'the words rule holds for the team too');
    const put = await run('clear', String(clanId), '--reason', 'kinder words', '--description', 'A kinder line', '--no-mail');
    assert.deepEqual([put.code, put.sent.length, (await seen()).description], [0, 0, 'A kinder line']);

    await post('/clans', { name: 'Taken Name', tag: 'TKN' }, await register('takedown_other'));
    const before = (await logged()).length;
    const taken = await run('rename', String(clanId), '--reason', 'r', '--name', 'Taken Name');
    assert.equal(taken.code, 1);
    assert.match(taken.out, /Another clan is called Taken Name/);
    assert.equal((await logged()).length, before, 'nothing logged');
    assert.equal((await seen()).name, 'Rude Words', 'nothing changed');
    assert.equal((await run('rename', String(clanId), '--reason', 'r', '--name', 'x')).code, 1, 'a name as any clan must have');

    const renamed = await run('rename', String(clanId), '--reason', 'a slur', '--name', 'Polite Words', '--tag', 'pol');
    assert.equal(renamed.code, 0, renamed.out);
    assert.match(renamed.out, /2 kept weeks rewritten/);
    assert.match(renamed.sent[0].text, /We renamed your clan Rude Words \[RUDE\]\. It is now Polite Words \[POL\]/);
    assert.deepEqual(await seen(), { name: 'Polite Words', tag: 'POL', description: 'A kinder line', lookingFor: '', shown: ['Polite Words [POL]'], old: ['Polite Words [POL]'] });

    const neutral = await run('rename', String(clanId), '--reason', 'again');
    assert.equal(neutral.code, 0, neutral.out);
    assert.equal((await seen()).name, `Clan ${clanId}`, 'no name given: a plain one');

    // an appeal: the log's entries put it back, each to what it found
    const log = await logged();
    assert.deepEqual(log.slice(0, 4).map(e => e.action), ['rename', 'rename', 'clear', 'clear'], 'the newest first');
    assert.deepEqual(JSON.parse(log[1].oldWords), { name: 'Rude Words', tag: 'RUDE', description: 'A kinder line', lookingFor: '' });
    assert.equal((await run('restore', String(log[1].id), '--reason', 'the appeal was right')).code, 0);
    assert.deepEqual(await seen(), { name: 'Rude Words', tag: 'RUDE', description: 'A kinder line', lookingFor: '', shown: ['Rude Words [RUDE]'], old: ['Rude Words [RUDE]'] });
    assert.equal((await run('restore', String(log[3].id), '--reason', 'all of it')).code, 0);
    assert.equal((await seen()).description, 'Something rude');
    assert.equal((await run('restore', '999999', '--reason', 'r')).code, 1);
    assert.match((await run('log', '3')).out, /restore clan \d+: all of it\n {4}was \{.*\n {4}now \{.*"Something rude"/);

    // a closed clan keeps its name in the rankings it left: that can still be changed
    await post('/clans/leave', {}, mate);
    await post('/clans/leave', {}, owner);
    assert.equal((await run('clear', String(clanId), '--reason', 'r')).code, 1, 'it has no words left');
    const gone = await run('rename', 'Rude Words', '--reason', 'even closed', '--name', 'Closed Clan', '--tag', 'CLO');
    assert.equal(gone.code, 0, gone.out);
    assert.match(gone.out, /no mail: nobody to tell/);
    assert.deepEqual((await data.getRanking('2026-W01')).filter(r => r.clanId === clanId).map(r => r.name), ['Closed Clan']);
});

test("the team's tool takes a clan named exactly so before one that differs in case; its log takes any count", async () => {
    const { team } = require('../api/team.js');
    const data = memory || require('../api/store.js');
    const lines = [];
    const run = (...argv) => team(argv, { store: data, send: async () => {}, now: clock, print: l => lines.push(l) });
    const first = await (await post('/clans', { name: 'Twin Band', tag: 'TWN', description: 'the first' }, await register('twin_first'))).json();
    const second = await (await post('/clans', { name: 'TWIN BAND', tag: 'TWB', description: 'the second' }, await register('twin_second'))).json();
    const wordsOf = async id => (await data.getClan(id)).description;
    assert.equal(await run('clear', 'TWIN BAND', '--reason', 'r', '--no-mail'), 0);
    assert.deepEqual([await wordsOf(first.clanId), await wordsOf(second.clanId)], ['the first', ''], 'the one spelled so');
    assert.equal(await run('clear', 'twin band', '--reason', 'r', '--no-mail'), 0);
    assert.equal(await wordsOf(first.clanId), '', 'neither spelled so: the older');
    for (const count of ['2.5', '-1', 'many']) assert.equal(await run('log', count), 0, count);
});

test("the team's tool can leave a copy of what it clears out of its log: what must not be kept", async () => {
    const { team } = require('../api/team.js');
    const data = memory || require('../api/store.js');
    const lines = [];
    const run = (...argv) => team(argv, { store: data, send: async () => {}, now: clock, print: l => lines.push(l) });
    const owner = await register('nocopy_owner');
    const { clanId } = await (await post('/clans', { name: 'Unkeepable', tag: 'NOPE', description: 'Words not to keep' }, owner)).json();
    assert.equal(await run('clear', String(clanId), '--reason', 'see the steps', '--no-copy', '--no-mail'), 0);
    const [entry] = await data.teamLog(1);
    assert.equal(entry.oldWords, '{}');
    assert.ok(!JSON.stringify(entry).includes('Words not to keep'));
    assert.equal(await run('restore', String(entry.id), '--reason', 'r'), 1, 'nothing to put back');
    assert.match(lines.at(-1), /kept no copy/);
});

test("with no address for a reply (the owner's \"not now\", 25 November 2026), the team's tool makes the change and mails nobody", async () => {
    const { team } = require('../api/team.js');
    const data = memory || require('../api/store.js');
    const owner = await register('quiet_owner');
    const { clanId } = await (await post('/clans', { name: 'Quiet Words', tag: 'QWT', description: 'Something rude', lookingFor: 'More rudeness' }, owner)).json();
    const lines = [], sent = [];
    const code = await team(['clear', String(clanId), '--reason', 'it was rude'], { store: data, send: async m => { sent.push(m); }, now: clock, print: l => lines.push(l) });
    assert.equal(code, 0, lines.join('\n'));
    assert.equal(sent.length, 0, 'nobody is mailed');
    assert.match(lines.join('\n'), /no mail: the game has no address for a reply yet/);
    assert.equal((await data.teamClan(clanId, null)).description, '', 'the change is made');
});

test("the team's tool changes a player's name and closes an account, with a log and a word to them", async () => {
    const { team } = require('../api/team.js');
    const data = memory || require('../api/store.js');
    const run = async (...argv) => {
        const lines = [];
        const sent = [];
        const code = await team(argv, { store: data, send: async m => { sent.push(m); }, now: clock, print: l => lines.push(l), contact: 'team@example.test' });
        return { code, out: lines.join('\n'), sent };
    };
    const rude = await register('rude_handle');
    await register('taken_handle');
    const { id } = await data.findUserByName('rude_handle');
    const entries = async () => (await data.teamLog(1000)).filter(e => e.kind === 'player' && e.subject === id);
    assert.equal((await run('rename-player', 'rude_handle', '--name', 'plain_handle')).code, 1, 'no reason');
    assert.equal((await run('rename-player', 'rude_handle', '--name', 'bad name!', '--reason', 'r')).code, 1, 'no such name');
    assert.equal((await run('rename-player', 'rude_handle', '--name', 'TAKEN_handle', '--reason', 'r')).code, 1, 'taken, in any case');
    assert.equal((await run('rename-player', 'nobody_here', '--name', 'plain_handle', '--reason', 'r')).code, 1);
    const renamed = await run('rename-player', 'RUDE_handle', '--name', 'plain_handle', '--reason', 'a slur');
    assert.equal(renamed.code, 0, renamed.out);
    assert.equal(renamed.sent[0].to, emailOf('rude_handle'));
    assert.match(renamed.sent[0].text, /We changed your username from rude_handle to plain_handle\.[\s\S]*Why: a slur/);
    assert.equal((await post('/login', { username: 'plain_handle', password: 'correct horse' })).status, 200);
    assert.equal((await post('/login', { username: 'rude_handle', password: 'correct horse' })).status, 400);
    clock += 11 * 60 * 1000;
    assert.equal((await get('/load', rude)).status, 401, "a token in the old name is no one's now");
    const fresh = (await (await post('/login', { username: 'plain_handle', password: 'correct horse' })).json()).token;
    assert.deepEqual((await entries()).map(e => [e.action, JSON.parse(e.oldWords).username, JSON.parse(e.newWords).username]), [['rename', 'rude_handle', 'plain_handle']]);

    const closed = await run('close-account', 'plain_handle', '--reason', 'it broke the rules badly');
    assert.equal(closed.code, 0, closed.out);
    assert.match(closed.sent[0].text, /We closed your Fantasy Idle account\.[\s\S]*Why: it broke the rules badly[\s\S]*look at it again/);
    assert.ok(!/put it back/.test(closed.sent[0].text), 'nothing to put back');
    assert.equal((await get('/load', fresh)).status, 401);
    assert.deepEqual(await peek.tied(id, 'plain_handle'), {});
    assert.deepEqual((await entries()).map(e => [e.action, JSON.parse(e.oldWords).username]), [['close', 'plain_handle']], 'only the record of its closing');
    assert.equal((await run('close-account', 'plain_handle', '--reason', 'again')).code, 1, 'gone');
});

test('the health check asks the database every time, and a body that is not JSON gets a JSON answer', async () => {
    if (memory) {
        const ping = memory.ping;
        memory.ping = async () => { throw new Error('down'); };
        const res = await get('/health');
        assert.equal(res.status, 503);
        assert.equal((await res.json()).db, false);
        memory.ping = ping;
    }
    const t = await register('broken_json');
    const res = await fetch(`${base}/save`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${t}` }, body: '{"state": {' });
    assert.equal(res.status, 400);
    assert.match(res.headers.get('content-type') || '', /json/);
});

test("browsers may call the API from the game's own pages only; a request with no Origin is answered as before; no X-Powered-By", async () => {
    const from = origin => fetch(`${base}/health`, { headers: { Origin: origin } });
    for (const origin of ['https://fantasyidle.com', 'https://www.fantasyidle.com', 'https://staging.fantasyidle.com',
        'http://localhost:8000', 'http://127.0.0.1:5173', 'http://[::1]:3000', 'http://game.localhost', 'https://fantasy.test:8443']) {
        assert.equal((await from(origin)).headers.get('access-control-allow-origin'), origin, origin);
    }
    for (const origin of ['https://evil.example', 'https://fantasyidle.com.evil.example', 'http://fantasyidle.com', 'null', 'https://localhost.evil.example']) {
        const res = await from(origin);
        assert.equal(res.status, 200, 'answered (a browser keeps it from the page)');
        assert.equal(res.headers.get('access-control-allow-origin'), null, origin);
    }
    const preflight = origin => fetch(`${base}/save`, { method: 'OPTIONS', headers: { Origin: origin, 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'authorization,content-type' } });
    assert.equal((await preflight('https://evil.example')).headers.get('access-control-allow-origin'), null, "another site's upload is never sent");
    assert.equal((await preflight('https://fantasyidle.com')).headers.get('access-control-allow-origin'), 'https://fantasyidle.com');
    const plain = await get('/health');
    assert.equal(plain.status, 200);
    assert.equal(plain.headers.get('access-control-allow-origin'), null);
    assert.equal(plain.headers.get('x-powered-by'), null, 'Express says nothing of itself');
});

test("the owner hears once a day when the day's mails reach 80 of the mail plan's 100; without OWNER_ALERT_EMAIL nobody does", async () => {
    const { sendCounted, MAIL_ALERT_AT, DAILY_MAIL_CAP } = require('../api/mail.js');
    assert.deepEqual([MAIL_ALERT_AT, DAILY_MAIL_CAP], [80, 100]);
    const store = memory || require('../api/store.js');
    const kept = process.env.OWNER_ALERT_EMAIL;
    process.env.OWNER_ALERT_EMAIL = 'owner@example.test';
    const alerts = () => mailbox.filter(m => m.to === 'owner@example.test' && /mails sent$/.test(m.subject));
    const mailMany = async n => { for (let i = 0; i < n; i++) await sendCounted(store, { to: `reader${i}@example.test`, subject: 'A notice', text: 'x' }); };
    try {
        clock = (Math.floor(clock / DAY_MS) + 1) * DAY_MS + 3600 * 1000;   // a new day (UTC), counted from nothing
        await mailMany(MAIL_ALERT_AT - 1);
        assert.equal(alerts().length, 0, 'seventy-nine: not yet');
        await register('eightieth_mail');   // a sign-up's code counts as any mail
        assert.equal(alerts().length, 1, 'the eightieth');
        assert.equal(alerts()[0].subject, "Fantasy Idle: 80 of today's 100 mails sent");
        await mailMany(10);
        assert.equal(alerts().length, 1, 'once that day');
        clock += DAY_MS;
        await mailMany(MAIL_ALERT_AT);
        assert.equal(alerts().length, 2, 'and once the next');
        delete process.env.OWNER_ALERT_EMAIL;
        clock += DAY_MS;
        await mailMany(MAIL_ALERT_AT);
        assert.equal(alerts().length, 2, 'no address, no alert');
        // the count and the alert are the server's bookkeeping: a failure there is never the mail's
        process.env.OWNER_ALERT_EMAIL = 'owner@example.test';
        const broken = { takeAttempt: async () => { throw new Error('the database is down (test)'); } };
        await sendCounted(broken, { to: 'still.sent@example.test', subject: 'A notice', text: 'x' });
        assert.equal(mailsTo('still.sent@example.test'), 1);
    } finally {
        if (kept === undefined) delete process.env.OWNER_ALERT_EMAIL; else process.env.OWNER_ALERT_EMAIL = kept;
    }
});

test("this week's board counts from where the player stood when the week began, not from the week's first upload", async () => {
    const t = await register('weekly_honest');
    await post('/leaderboard/consent', { optIn: true }, t);
    await post('/save', { state: heroSave({ bestStage: 200 }) }, t);
    clock += 7 * 24 * 3600 * 1000;   // a new week
    await post('/save', { state: heroSave({ bestStage: 1 }) }, t);    // an empty save first
    await post('/save', { state: heroSave({ bestStage: 205 }) }, t);
    clock += 61 * 1000;
    const board = await (await get('/leaderboard?metric=bestStage&period=week', t)).json();
    assert.equal(board.me.value, 5, 'five stages this week, not 204');
});

test("the boss is shown in the member's attack at its best this week (a weak save just before Monday doesn't shrink it)", async () => {
    const t = await register('sly_sizer');
    await post('/save', { state: heroSave({ tokens: 900, bestStage: 120 }) }, t);
    const { plainAttack } = await import('../src/core/power.js');
    const strong = plainAttack(heroSave({ tokens: 900, bestStage: 120 }), clock);
    await post('/save', { state: heroSave({ tokens: 0, bestStage: 120 }) }, t);   // weak, just before the boss is made
    await post('/clans', { name: 'Sly Ones', tag: 'SLY' }, t);
    const view = await (await get('/clan', t)).json();
    near(view.members[0].attackDamage, strong, 'the member\'s attack is their best of the week');
    const { CLAN_BOSS } = await import('../src/core/power.js');
    near(view.boss.maxHp, CLAN_BOSS.first * strong);
});

test("a clan attack is the hero's best of the past week, wherever in a run it is made (the owner's report: a run's end hit 7x harder)", async () => {
    toMonday(2);
    const { plainAttack } = await import('../src/core/power.js');
    const hero = await register('run_ender');
    await post('/clans', { name: 'Run Enders', tag: 'END' }, hero);
    // at a run's end: forty whetstone levels; then a prestige packs the camp up
    await post('/save', { state: heroSave({ tokens: 500, bestStage: 120, camp: { whetstone: 40 } }) }, hero);
    const atBest = (await (await get('/clan', hero)).json()).members[0].attackDamage;
    await post('/save', { state: heroSave({ tokens: 500, bestStage: 120 }) }, hero);
    const view = await (await get('/clan', hero)).json();
    assert.equal(view.members[0].attackDamage, atBest, 'the Clan tab shows the attack that counts');
    const now = plainAttack(heroSave({ tokens: 500, bestStage: 120 }), clock);
    near(view.attackScale, atBest / now, 'the fight on screen hits as hard');
    assert.ok(view.attackScale > 6, `x${view.attackScale}`);
    const hit = await (await post('/clan/attack', { strikes: [], ms: 30000 }, hero)).json();
    near(hit.damage, atBest, 'just after a prestige, the attack is the one at the run\'s end');
    const half = await (await post('/clan/attack', { strikes: [], ms: 15000 }, hero)).json();
    assert.ok(half.damage > atBest * 0.4 && half.damage < atBest * 0.6, `half a fight: ${half.damage} of ${atBest}`);
    // that best is kept a week, then the attack is the hero as he is
    clock += 8 * DAY_MS;
    await post('/save', { state: heroSave({ tokens: 500, bestStage: 120 }) }, hero);
    const later = await (await get('/clan', hero)).json();
    near(later.members[0].attackDamage, now);
    assert.equal(later.attackScale, 1);
});

test("an attack counts the fight, not how far the hero grew that day: the boss follows the hero's figures, the board keeps shares", async () => {
    // until 26 October 2026 the boss was sized at the day's first look, and a hero who grew through the day felled a level in one attack
    toMonday(3);
    const { CLAN_BOSS } = await import('../src/core/power.js');
    const grower = await register('fast_grower');
    await post('/clans', { name: 'Fast Growers', tag: 'GROW' }, grower);
    await post('/save', { state: heroSave({ tokens: 200, bestStage: 100 }) }, grower);
    const monday = await (await get('/clan', grower)).json();
    const weak = monday.members[0].attackDamage;
    near(monday.boss.maxHp, CLAN_BOSS.first * weak);
    const hit = await (await post('/clan/attack', { strikes: [], ms: 30000 }, grower)).json();
    near(hit.damage, weak);
    near(hit.hp / hit.maxHp, 1 - 1 / CLAN_BOSS.first, 'a whole fight without a strike or a potion: one of its attacks');
    // stronger the same day (a run's end): the boss is as far down, in the bigger figures of the hero he is now
    await post('/save', { state: heroSave({ tokens: 200, bestStage: 100, camp: { whetstone: 30 } }) }, grower);
    const evening = await (await get('/clan', grower)).json();
    const strong = evening.members[0].attackDamage;
    assert.ok(strong > 3 * weak, `${strong} vs ${weak}`);
    near(evening.boss.maxHp, CLAN_BOSS.first * strong);
    near(evening.boss.hp / evening.boss.maxHp, hit.hp / hit.maxHp, 'what was dealt stays dealt');
    const second = await (await post('/clan/attack', { strikes: [], ms: 30000 }, grower)).json();
    near(second.damage, strong, 'it hits as the stronger hero');
    near(second.hp / second.maxHp, 1 - 2 / CLAN_BOSS.first, 'and counts one attack, as the first did');
    clock += DAY_MS;
    const board = (await (await get('/clan', grower)).json()).board;
    assert.deepEqual([board[0].share, board[0].attacks], [1, 2]);
});

test("a save flagged for impossible numbers adds nothing to the hero's best of the week", async () => {
    toMonday(6);
    const sly = await register('one_big_save');
    await post('/clans', { name: 'Big Savers', tag: 'BIG' }, sly);
    await post('/save', { state: heroSave({ tokens: 100, bestStage: 60 }) }, sly);
    const honest = (await (await get('/clan', sly)).json()).members[0].attackDamage;
    const forged = await (await post('/save', { state: heroSave({ tokens: 1e19, bestStage: 60 }) }, sly)).json();
    assert.equal(forged.flagged, true);
    await post('/save', { state: heroSave({ tokens: 100, bestStage: 60 }) }, sly);
    near((await (await get('/clan', sly)).json()).members[0].attackDamage, honest, 'the forged save left no best behind');
});

test("numbers stored before the days' bests were kept: their one high still counts, and joins the days", async () => {
    toMonday(4);
    const old = await register('old_timer');
    await post('/clans', { name: 'Old Timers', tag: 'OLD' }, old);
    await post('/save', { state: heroSave({ tokens: 100, bestStage: 80 }) }, old);
    const { attackDamage, bestStage } = await peek.metrics('old_timer');
    const high = attackDamage * 5;
    await peek.setMetrics('old_timer', { attackDamage, bestStage, attackPeak: { v: high, at: clock - 2 * DAY_MS } });
    clock += DAY_MS;
    near((await (await get('/clan', old)).json()).members[0].attackDamage, high, 'read as it was');
    await post('/save', { state: heroSave({ tokens: 100, bestStage: 80 }) }, old);
    const kept = await peek.metrics('old_timer');
    assert.equal(Object.values(kept.attackDays).length, 2, 'its day and today');
    near((await (await get('/clan', old)).json()).members[0].attackDamage, high);
});

// ---------- sign-up by email (the owner, October 2026; README "The API") ----------

test('sign-up needs an email, and the account plays once the code mailed there is entered', async () => {
    const from = { 'X-Forwarded-For': '192.0.2.10' };
    assert.equal((await post('/register', { username: 'mail_hero', password: 'correct horse' }, null, from)).status, 400, 'no email');
    assert.equal((await post('/register', { username: 'mail_hero', password: 'correct horse', email: 'not an address' }, null, from)).status, 400);
    const made = await post('/register', { username: 'mail_hero', password: 'correct horse', email: '  Mail.Hero@Example.TEST ' }, null, from);
    assert.equal(made.status, 200);
    const body = await made.json();
    assert.equal(body.pending, true);
    assert.equal(body.token, undefined, 'no token before the code');
    assert.equal(body.email, 'ma***@example.test', 'the address shown in part, lowercase');
    const code = codeFor('mail.hero@example.test');
    assert.match(code, /^\d{6}$/);
    assert.match(mailbox.at(-1).subject, new RegExp(code));
    assert.match(mailbox.at(-1).html, new RegExp(code));
    // the right password, but not confirmed: the code first (409, which the game doesn't take for a lost session)
    const early = await post('/login', { username: 'mail_hero', password: 'correct horse' }, null, from);
    assert.equal(early.status, 409);
    assert.equal((await early.json()).pending, true);
    assert.equal((await post('/verify', { username: 'mail_hero', code: code === '000000' ? '000001' : '000000' }, null, from)).status, 400, 'a wrong code');
    const confirmed = await post('/verify', { username: 'mail_hero', code }, null, from);
    assert.equal(confirmed.status, 200);
    assert.ok((await confirmed.json()).token);
    assert.equal((await post('/login', { username: 'mail_hero', password: 'correct horse' }, null, from)).status, 200);
    assert.equal((await post('/verify', { username: 'mail_hero', code }, null, from)).status, 400, 'confirmed already');
    // one account an address, whatever its case: a second sign-up with it makes none (and says so to nobody but the address)
    const twice = await post('/register', { username: 'mail_twin', password: 'correct horse', email: 'MAIL.hero@example.test' }, null, from);
    assert.equal(twice.status, 200);
    assert.equal(await (memory || require('../api/store.js')).findUserByName('mail_twin'), null);
});

test('where accounts come from: a listing\'s link tag is counted with each account made from it, and nothing else is kept', async () => {
    const store = memory || require('../api/store.js');
    const count = async tag => (await store.signupSources()).find(s => s.tag === tag)?.count || 0;
    let n = 0;
    const signUp = (src, email = null) => post('/register', { username: `src_hero_${++n}`, password: 'correct horse', email: email || `src.hero.${n}@example.test`, ...(src === undefined ? {} : { src }) },
        null, { 'X-Forwarded-For': `192.0.2.${70 + n}` });
    for (const src of ['reddit1', 'reddit1', 'itch']) assert.equal((await signUp(src)).status, 200);
    assert.deepEqual([await count('reddit1'), await count('itch')], [2, 1]);
    // a tag that isn't one ([a-z0-9-], up to 32) counts nothing, and the account is made all the same
    for (const src of ['Bad Tag!', 'x'.repeat(33), 42, '']) assert.equal((await signUp(src)).status, 200, String(src));
    assert.equal((await store.signupSources()).some(s => !/^[a-z0-9-]{1,32}$/.test(s.tag)), false);
    assert.equal((await signUp(undefined)).status, 200, 'none at all');
    // an address that has an account makes none, so counts none
    await register('src_owner');
    assert.equal((await signUp('reddit1', emailOf('src_owner'))).status, 200);
    assert.equal(await count('reddit1'), 2);
});

test("a sign-up says the same whether its address has an account or not; that address's owner hears of the try instead, once a day", async () => {
    const from = { 'X-Forwarded-For': '192.0.2.60' };
    await register('address_owner');
    const fresh = await post('/register', { username: 'fresh_name', password: 'correct horse', email: 'fresh.name@example.test' }, null, from);
    const taken = await post('/register', { username: 'copy_name', password: 'correct horse', email: 'Address_Owner@Example.test' }, null, from);
    assert.deepEqual([fresh.status, taken.status], [200, 200]);
    const [a, b] = [await fresh.json(), await taken.json()];
    assert.deepEqual(Object.keys(b).sort(), Object.keys(a).sort(), 'the same answer');
    assert.deepEqual([b.pending, b.username, b.email, b.message], [true, 'copy_name', 'ad***@example.test', a.message]);
    assert.equal(await (memory || require('../api/store.js')).findUserByName('copy_name'), null, 'no account made');
    const notice = mailbox.at(-1);
    assert.deepEqual([notice.to, notice.subject], ['address_owner@example.test', 'Someone tried to make a Fantasy Idle account with your email']);
    assert.match(notice.text, /already has one: yours, address_owner\..*Forgot your password/s);
    assert.ok(!/\b\d{6}\b/.test(notice.text), 'no code in it');
    // again the same day: the same answer, and no second mail
    const told = mailsTo('address_owner@example.test');
    assert.equal((await post('/register', { username: 'copy_again', password: 'correct horse', email: 'address_owner@example.test' }, null, from)).status, 200);
    assert.equal(mailsTo('address_owner@example.test'), told, 'once a day');
    // the name that was never made: any code is a wrong one, as for a real account
    assert.match((await (await post('/verify', { username: 'copy_name', code: '123456' }, null, from)).json()).error, /wrong/);
    // the game's sign-up still reaches the code step: its answer is the one it always had
    assert.ok(b.pending && b.email);
});

test('passwords too easy to guess are refused at sign-up and reset: the most common, a repeat, a run of keys, the username', async () => {
    const { COMMON_PASSWORDS } = require('../api/common-passwords.js');
    assert.ok(COMMON_PASSWORDS.size >= 300, `${COMMON_PASSWORDS.size} on the list`);
    assert.deepEqual([...COMMON_PASSWORDS].filter(p => p.length < 8 || p !== p.toLowerCase()), [], 'eight characters or more (the length rule takes the rest), lowercase');
    const from = { 'X-Forwarded-For': '192.0.2.50' };
    const signUp = (username, password) => post('/register', { username, password, email: `${username.toLowerCase()}@example.test` }, null, from);
    for (const password of ['password1', 'Password123', 'iloveyou', 'FantasyIdle', '12345678', 'qwertyuiop', 'poiuytrewq', '8901234567', 'aaaaaaaa', 'abababab', 'abcdefgh', 'hgfedcba', '98765432']) {
        const res = await signUp('weak_hero', password);
        assert.equal(res.status, 400, password);
        assert.match((await res.json()).error, /most common|too easy to guess/, password);
    }
    const same = await signUp('Plain_Hero', 'PLAIN_HERO');
    assert.equal(same.status, 400);
    assert.equal((await same.json()).error, "Your password can't be your username.");
    assert.match((await (await signUp('weak_hero', 'short')).json()).error, /8-72 characters/, "today's length rule stands");
    assert.equal((await signUp('weak_hero', 'correct horse battery')).status, 200, 'a passphrase is fine (and the refusals cost no sign-up of the day)');
    // at a reset the same, the username only once the code is right; the code then still holds for a better one
    const email = 'weak_hero@example.test';
    clock += 61 * 1000;
    await post('/password/forgot', { email }, null, from);
    const code = codeFor(email);
    const resetTo = password => post('/password/reset', { email, code, password }, null, from);
    assert.match((await (await resetTo('sunshine')).json()).error, /most common/);
    assert.match((await (await resetTo('Weak_Hero')).json()).error, /can't be your username/);
    assert.equal((await resetTo('a better phrase')).status, 200, 'the same code, a better password');
});

test('a code takes five tries and lives fifteen minutes; a new one goes once a minute, five an hour', async () => {
    const from = { 'X-Forwarded-For': '192.0.2.11' };
    const email = 'tries@example.test';
    assert.equal((await post('/register', { username: 'try_hero', password: 'correct horse', email }, null, from)).status, 200);
    const code = codeFor(email);
    const wrong = code === '111111' ? '222222' : '111111';
    for (let i = 0; i < 5; i++) assert.match((await (await post('/verify', { username: 'try_hero', code: wrong }, null, from)).json()).error, /wrong/);
    assert.match((await (await post('/verify', { username: 'try_hero', code }, null, from)).json()).error, /Too many tries/, 'even the right one, after five');
    // a new one: not within a minute of the last
    const soon = await post('/verify/resend', { username: 'try_hero' }, null, from);
    assert.equal(soon.status, 429);
    clock += 61 * 1000;
    assert.equal((await post('/verify/resend', { username: 'try_hero' }, null, from)).status, 200);
    const second = codeFor(email);
    // it runs out after fifteen minutes
    clock += 16 * 60 * 1000;
    assert.match((await (await post('/verify', { username: 'try_hero', code: second }, null, from)).json()).error, /run out/);
    // five mails an hour to an account: the sign-up's, then four more
    const sent = mailsTo(email);
    for (let i = 0; i < 3; i++) { clock += 61 * 1000; assert.equal((await post('/verify/resend', { username: 'try_hero' }, null, from)).status, 200); }
    clock += 61 * 1000;
    assert.equal((await post('/verify/resend', { username: 'try_hero' }, null, from)).status, 429, 'the sixth in the hour');
    assert.equal(mailsTo(email), sent + 3);
    clock += 61 * 60 * 1000;
    assert.equal((await post('/verify/resend', { username: 'try_hero' }, null, from)).status, 200, 'an hour on');
    assert.equal((await post('/verify', { username: 'try_hero', code: codeFor(email) }, null, from)).status, 200);
});

test('a forgotten password: a code to the address, then a new password; the same answer for an address nobody has', async () => {
    const from = { 'X-Forwarded-For': '192.0.2.12' };
    await register('forgetful');
    const before = mailbox.length;
    const nobody = await post('/password/forgot', { email: 'nobody.here@example.test' }, null, from);
    assert.equal(nobody.status, 200);
    assert.equal((await nobody.json()).sent, true);
    assert.equal(mailbox.length, before, 'no mail for an address no account has');
    assert.equal((await post('/password/forgot', { email: emailOf('forgetful') }, null, from)).status, 200);
    const code = codeFor(emailOf('forgetful'));
    assert.match(mailbox.at(-1).subject, /password/);
    assert.equal((await post('/password/reset', { email: emailOf('forgetful'), code, password: 'short' }, null, from)).status, 400, 'a password too short');
    assert.equal((await post('/password/reset', { email: emailOf('forgetful'), code: code === '333333' ? '444444' : '333333', password: 'a brand new one' }, null, from)).status, 400);
    const reset = await post('/password/reset', { email: emailOf('forgetful'), code, password: 'a brand new one' }, null, from);
    assert.equal(reset.status, 200);
    assert.ok((await reset.json()).token);
    assert.equal((await post('/login', { username: 'forgetful', password: 'correct horse' }, null, from)).status, 400, 'the old password is gone');
    assert.equal((await post('/login', { username: 'forgetful', password: 'a brand new one' }, null, from)).status, 200);
    // an account whose address was never confirmed: the reset code reached it, so it is confirmed now
    assert.equal((await post('/register', { username: 'never_confirmed', password: 'correct horse', email: 'never@example.test' }, null, from)).status, 200);
    clock += 61 * 1000;
    await post('/password/forgot', { email: 'never@example.test' }, null, from);
    assert.equal((await post('/password/reset', { email: 'never@example.test', code: codeFor('never@example.test'), password: 'another new one' }, null, from)).status, 200);
    assert.equal((await post('/login', { username: 'never_confirmed', password: 'another new one' }, null, from)).status, 200);
});

test("a reply to the game's mail goes to the team's one address", async () => {
    const { CONTACT_EMAIL } = await import('../src/data/social.js');
    const before = mailbox.length;
    await register('mail_replier');
    assert.ok(mailbox.length > before);
    assert.ok(mailbox.slice(before).every(m => m.replyTo === CONTACT_EMAIL));
});

test('when the mail service fails the account waits, and a new code can be asked for at once', async () => {
    const from = { 'X-Forwarded-For': '192.0.2.13' };
    mailDown = true;
    const made = await post('/register', { username: 'unlucky', password: 'correct horse', email: 'unlucky@example.test' }, null, from);
    mailDown = false;
    assert.equal(made.status, 502);
    assert.equal((await made.json()).pending, true);
    assert.equal(mailsTo('unlucky@example.test'), 0);
    assert.equal((await post('/verify/resend', { username: 'unlucky' }, null, from)).status, 200, 'the failed one holds nothing back');
    assert.equal((await post('/verify', { username: 'unlucky', code: codeFor('unlucky@example.test') }, null, from)).status, 200);
});

test("no answer another player sees carries anyone's email", async () => {
    const a = await register('private_one');
    const b = await register('private_two');
    await post('/save', { state: heroSave({ bestStage: 20 }) }, a);
    await post('/save', { state: heroSave({ bestStage: 20 }) }, b);
    await post('/leaderboard/consent', { optIn: true }, a);
    const { clanId } = await (await post('/clans', { name: 'Quiet Ones', tag: 'QUI' }, a)).json();
    await post('/clans/join', { clanId }, b);
    for (const answer of [await get('/clan', b), await get('/clans', b), await get('/leaderboard?metric=bestStage', b), await get('/load', b)]) {
        const text = await answer.text();
        assert.ok(!/@example\.test/.test(text), `an address in ${answer.url}`);
    }
});

test("the week's ranking: divisions by the levels felled, the Endless Hydra at the weekend, two fights and the deepest counting, crowns the next week", async () => {
    toMonday();
    const a1 = await register('rank_a1');
    const a2 = await register('rank_a2');
    const b1 = await register('rank_b1');
    const flag = await register('rank_flag');
    const { clanId: clanA } = await (await post('/clans', { name: 'Deep Divers', tag: 'DEEP' }, a1)).json();
    const { clanId: clanB } = await (await post('/clans', { name: 'Hydra Hunters', tag: 'HYD' }, b1)).json();
    await post('/clans/join', { clanId: clanA }, a2);
    await post('/clans/join', { clanId: clanB }, flag);
    const saves = [[a1, { tokens: 400, bestStage: 60 }], [a2, { tokens: 50, bestStage: 30 }], [b1, { tokens: 400, bestStage: 60 }], [flag, { tokens: 1e19, bestStage: 400 }]];
    toMonday();   // a new week: all four were in their clans when it began
    for (const [token, hero] of saves) await post('/save', { state: heroSave(hero) }, token);

    // before the weekend the Hydra sleeps
    const asleep = (await (await get('/clan', a1)).json()).endless;
    assert.deepEqual([asleep.open, asleep.eligible, asleep.attacksLeft, asleep.attacks], [false, true, 2, 2]);
    assert.ok(asleep.opensInMs > 4 * DAY_MS && asleep.opensInMs <= 5 * DAY_MS, `wakes in ${asleep.opensInMs} ms`);
    const early = await post('/clan/attack', { endless: true, strikes: [], ms: 30000 }, a1);
    assert.equal(early.status, 400);
    assert.match((await early.json()).error, /Saturday/);

    // the week's boss: clan B fells three levels (Monday to Wednesday), clan A one
    await get('/clan', b1);
    await peek.bossHpToOne();
    assert.equal((await (await post('/clan/attack', {}, a1)).json()).killed, true);
    assert.equal((await (await post('/clan/attack', {}, b1)).json()).killed, true);
    for (let day = 2; day <= 3; day++) {
        clock += DAY_MS;
        await get('/clan', b1);
        await peek.bossHpToOne();
        assert.equal((await (await post('/clan/attack', {}, b1)).json()).killed, true, `clan B's level ${day}`);
    }

    // Saturday: awake. One who joined this week isn't counted
    clock += 3 * DAY_MS;
    const awake = (await (await get('/clan', a1)).json()).endless;
    assert.deepEqual([awake.open, awake.attacksLeft], [true, 2]);
    const late = await register('rank_late');
    await post('/save', { state: heroSave({ tokens: 400, bestStage: 60 }) }, late);
    await post('/clans/join', { clanId: clanA }, late);
    assert.equal((await (await get('/clan', late)).json()).endless.eligible, false);
    const refused = await post('/clan/attack', { endless: true }, late);
    assert.equal(refused.status, 400);
    assert.match((await refused.json()).error, /when the week began/);

    // two fights each, and the deepest counts; the same fight sent again is the same attack
    const quarters = Array.from({ length: 121 }, (_, i) => i * 250);
    const deep = await (await post('/clan/attack', { endless: true, strikes: quarters, ms: 30000, fightAt: clock }, a1)).json();
    assert.equal(deep.endless, true);
    assert.ok(deep.depth > 1, `depth ${deep.depth}`);
    assert.equal(deep.attacksLeft, 1);
    const again = await (await post('/clan/attack', { endless: true, strikes: quarters, ms: 30000, fightAt: clock }, a1)).json();
    assert.deepEqual([again.again, again.depth, again.attacksLeft], [true, deep.depth, 1]);
    clock += 1000;
    const shallow = await (await post('/clan/attack', { endless: true, strikes: [], ms: 5000 }, a1)).json();
    assert.ok(shallow.depth < deep.depth, `${shallow.depth} < ${deep.depth}`);
    assert.deepEqual([shallow.best, shallow.attacksLeft], [deep.depth, 0], 'the deepest counts');
    const third = await post('/clan/attack', { endless: true }, a1);
    assert.equal(third.status, 400);
    assert.match((await third.json()).error, /2 attacks/);
    const a2hit = await (await post('/clan/attack', { endless: true, strikes: [], ms: 30000 }, a2)).json();
    const b1hit = await (await post('/clan/attack', { endless: true, strikes: [], ms: 30000 }, b1)).json();
    const flagged = await (await post('/clan/attack', { endless: true, strikes: [], ms: 30000 }, flag)).json();
    assert.equal(flagged.counted, false, 'an account flagged for impossible numbers is left out');

    // the standings: B in Silver (three levels), A in Bronze (one), each clan's depth its members' deepest together
    const ranking = await (await get('/clans/ranking', a1)).json();
    const division = id => ranking.divisions.find(d => d.id === id).clans;
    assert.deepEqual(division('silver').map(c => [c.name, c.kills, c.rank, c.you]), [['Hydra Hunters', 3, 1, false]]);
    assert.deepEqual(division('bronze').map(c => [c.name, c.kills, c.rank, c.you]), [['Deep Divers', 1, 1, true]]);
    assert.equal(division('bronze')[0].score, Math.round((deep.depth + a2hit.depth) * 10) / 10);
    assert.equal(division('silver')[0].score, Math.round(b1hit.depth * 10) / 10, 'the flagged member left out');
    assert.deepEqual([division('silver')[0].counted, division('gold').length, division('champion').length], [1, 0, 0]);
    const standing = (await (await get('/clan', a1)).json()).standing;
    assert.deepEqual([standing.division, standing.rank, standing.of], ['bronze', 1, 1]);

    // the next week: last week's top three of each division wear a crown, its best week is the clan's record, and the
    // Hydra sleeps again
    toMonday();
    const listed = (await (await get('/clans?search=', a1)).json()).clans;
    const crownOf = name => { const c = listed.find(x => x.name === name).crown; return c && [c.division, c.rank]; };
    assert.deepEqual([crownOf('Deep Divers'), crownOf('Hydra Hunters')], [['bronze', 1], ['silver', 1]]);
    const next = await (await get('/clan', a1)).json();
    assert.deepEqual([next.clan.crown.division, next.clan.crown.rank], ['bronze', 1]);
    assert.equal(next.standing.record, division('bronze')[0].score, "its best week kept");
    assert.equal(next.endless.open, false);
    const last = (await (await get('/clans/ranking', a1)).json()).last;
    assert.deepEqual(last.divisions.map(d => [d.id, d.clans.map(c => c.name)]), [['silver', ['Hydra Hunters']], ['bronze', ['Deep Divers']]]);
});

test('one table and three crowns from the dated Monday: the week before stays as it was played, its crowns too, and the old fields stay for older pages', async () => {
    const { CLAN_TABLE, isoWeek } = await import('../src/data/social.js');
    const date = CLAN_TABLE.from;
    const kept = async week => {   // a week's rows as the store keeps them, in both stores
        const rows = memory ? memory.db.rankings.filter(r => r.week === week) : (await pool.query('SELECT name, division, rank, kills, score, place FROM clan_rankings WHERE week = $1', [week])).rows;
        return rows.map(r => ({ name: r.name, division: r.division, rank: Number(r.rank), kills: Number(r.kills), score: Number(r.score), place: Number(r.place) || 0 })).sort((a, b) => a.name.localeCompare(b.name));
    };
    try {
        toMonday();
        const hero = { Alder: 400, Birch: 50, Cedar: 200, Dogwood: 100, Elm: 300 };   // what each one's Hydra fight will reach follows these tokens
        const player = {};
        for (const name of Object.keys(hero)) {
            player[name] = await register(`table_${name.toLowerCase()}`);
            assert.equal((await post('/clans', { name: `${name} Grove`, tag: name.slice(0, 4).toUpperCase() }, player[name])).status, 200);
        }
        const all = Object.values(player);
        const { Alder: alder, Birch: birch, Cedar: cedar, Dogwood: dogwood, Elm: elm } = player;
        const fell = async (...who) => {   // a level of each one's boss falls to their attack
            for (const token of who) await get('/clan', token);
            await peek.bossHpToOne();
            for (const token of who) assert.equal((await (await post('/clan/attack', {}, token)).json()).killed, true);
        };
        const listed = async () => Object.fromEntries((await (await get('/clans?search=Grove', alder)).json()).clans.map(c => [c.name.split(' ')[0], c]));
        const ranking = async () => (await get('/clans/ranking', alder)).json();
        const noWeek = c => c && Object.fromEntries(Object.entries(c).filter(([k]) => k !== 'week'));

        // the last week of divisions: the table begins next Monday, set as the landing sets it
        toMonday();
        const week0 = isoWeek(clock);
        CLAN_TABLE.from = new Date(clock + 7 * DAY_MS).toISOString().slice(0, 10);
        for (const [name, tokens] of Object.entries(hero)) await post('/save', { state: heroSave({ tokens, bestStage: 60 }) }, player[name]);
        await fell(...all);
        clock += DAY_MS; await fell(alder);
        clock += DAY_MS; await fell(alder);
        const before = await ranking();
        assert.equal('table' in before, false, 'a week before the table has none');
        assert.deepEqual(before.divisions.find(d => d.id === 'silver').clans.map(c => [c.name, c.rank]), [['Alder Grove', 1]]);
        assert.equal('table' in (await (await get('/clan', alder)).json()).standing, false);

        // the first week of the table: the week before is settled now, after the switch, and by its own rule
        toMonday();
        const week1 = isoWeek(clock);
        assert.equal(CLAN_TABLE.from, new Date(clock - 3600 * 1000).toISOString().slice(0, 10));
        let clans = await listed();
        assert.deepEqual(noWeek(clans.Alder.crowned), { division: 'silver', rank: 1 }, "last week's crowns are the divisions'");
        assert.deepEqual(['Birch', 'Cedar', 'Dogwood', 'Elm'].map(n => clans[n].crowned?.rank ?? 0), [1, 2, 3, 0], "bronze's top three, by the name with nothing to tell them apart");
        for (const c of Object.values(clans)) assert.deepEqual(c.crowned, c.crown, 'the old field says the same');
        const firstLook = await ranking();
        assert.deepEqual(firstLook.table, [], 'the new week has its table, empty so far');
        assert.equal('table' in firstLook.last, false);
        assert.deepEqual(firstLook.last.divisions.map(d => [d.id, d.clans.map(c => c.name)]), [['silver', ['Alder Grove']], ['bronze', ['Birch Grove', 'Cedar Grove', 'Dogwood Grove']]]);
        const week0Rows = await kept(week0);
        assert.deepEqual(week0Rows.map(r => [r.name, r.division, r.rank, r.place]), [['Alder Grove', 'silver', 1, 0], ['Birch Grove', 'bronze', 1, 0], ['Cedar Grove', 'bronze', 2, 0], ['Dogwood Grove', 'bronze', 3, 0], ['Elm Grove', 'bronze', 4, 0]]);

        // the week's table: most levels felled first, the Hydra's depth between clans that felled as many
        await fell(alder, birch, cedar, dogwood);
        clock += DAY_MS; await fell(birch);
        clock += 4 * DAY_MS;   // Saturday: the Hydra is awake
        for (const token of all) {
            const hit = await (await post('/clan/attack', { endless: true, strikes: [], ms: 30000 }, token)).json();
            assert.equal(hit.endless, true);
            assert.ok(hit.table.rank >= 1 && hit.table.of >= 1, 'the answer says the place in the table');
            assert.ok(hit.rank >= 1 && hit.division, 'and the old fields');
        }
        const live = await ranking();
        assert.deepEqual(live.table.map(c => [c.rank, c.name, c.kills, c.you]), [[1, 'Birch Grove', 2, false], [2, 'Alder Grove', 1, true], [3, 'Cedar Grove', 1, false], [4, 'Dogwood Grove', 1, false], [5, 'Elm Grove', 0, false]]);
        assert.ok(live.table[1].score > live.table[2].score && live.table[2].score > live.table[3].score, 'depth decides between equals');
        assert.ok(live.table[4].score > live.table[0].score, 'levels felled come before depth');
        // what an older page reads is what it always was: each division's own order and ranks
        const bronze = live.divisions.find(d => d.id === 'bronze').clans;
        assert.deepEqual(bronze.map(c => [c.rank, c.name]), [[1, 'Alder Grove'], [2, 'Elm Grove'], [3, 'Cedar Grove'], [4, 'Dogwood Grove'], [5, 'Birch Grove']]);
        assert.deepEqual(Object.keys(bronze[0]).sort(), ['counted', 'kills', 'name', 'rank', 'score', 'tag', 'you']);
        const standing = (await (await get('/clan', alder)).json()).standing;
        assert.deepEqual([standing.division, standing.divisionName, standing.rank, standing.of, standing.table], ['bronze', 'Bronze', 1, 5, { rank: 2, of: 5 }]);

        // the next week: the table's top three wear the crowns; the old field still says each division's
        toMonday();
        const week2 = isoWeek(clock);
        clans = await listed();
        assert.deepEqual(['Birch', 'Alder', 'Cedar', 'Dogwood', 'Elm'].map(n => noWeek(clans[n].crowned)), [{ rank: 1 }, { rank: 2 }, { rank: 3 }, null, null]);
        assert.equal(clans.Birch.crowned.week, week1);
        assert.deepEqual(['Alder', 'Elm', 'Cedar', 'Birch'].map(n => noWeek(clans[n].crown)), [{ division: 'bronze', rank: 1 }, { division: 'bronze', rank: 2 }, { division: 'bronze', rank: 3 }, null]);
        const mine = (await (await get('/clan', alder)).json()).clan;
        assert.deepEqual([mine.crowned.rank, mine.crown.rank, mine.crown.division], [2, 1, 'bronze']);
        const after = await ranking();
        assert.deepEqual(after.last.table.map(c => [c.rank, c.name, c.you]), [[1, 'Birch Grove', false], [2, 'Alder Grove', true], [3, 'Cedar Grove', false]]);
        assert.deepEqual(after.last.divisions.map(d => [d.id, d.clans.map(c => [c.rank, c.name])]), [['bronze', [[1, 'Alder Grove'], [2, 'Elm Grove'], [3, 'Cedar Grove']]]]);
        assert.deepEqual(after.table, []);
        assert.deepEqual((await kept(week1)).map(r => [r.name, r.rank, r.place]), [['Alder Grove', 1, 2], ['Birch Grove', 5, 1], ['Cedar Grove', 3, 3], ['Dogwood Grove', 4, 4], ['Elm Grove', 2, 5]]);

        // what was kept stays as kept, whatever the date says afterwards
        assert.deepEqual(await kept(week0), week0Rows);
        CLAN_TABLE.from = '2099-01-05';
        assert.equal((await ranking()).last.table.length, 3, "a kept table week doesn't turn back into divisions");
        assert.equal(week2 > week1 && week1 > week0, true);
    } finally {
        CLAN_TABLE.from = date;
    }
});

test('the clan hall: gifts come from the stored bank, count in work, three hours a member a week; rooms level, the hall grows, ten hours give the cloak', async () => {
    const { giftWorth, HALL, LEVEL_AT, ROOM_SECONDS, HALL_ROOMS } = await import('../src/data/clanhall.js');
    toMonday();
    const a = await register('hall_a');
    const b = await register('hall_b');
    const { clanId } = await (await post('/clans', { name: 'Hall Builders', tag: 'HALL' }, a)).json();
    await post('/clans/join', { clanId }, b);
    const bank = { copper_bar: 10000, runite_bar: 40, cooked_shark: 5, potato: 0 };
    await post('/save', { state: { ...heroSave(), resources: bank } }, a);
    const week = HALL.weeklyHours * 3600;

    const fresh = (await (await get('/clan', a)).json()).hall;
    assert.deepEqual([fresh.stage, fresh.colour, fresh.emblem, fresh.cloak, fresh.weekly], [0, 'crimson', 'sword', false, week]);
    assert.deepEqual(Object.values(fresh.rooms), [0, 0, 0, 0, 0, 0]);

    // a hundred copper bars to the Forge: 5 s of work each (the ore's mining and the smelting)
    const give = (token, room, resource, qty) => post('/clan/hall/give', { room, resource, qty }, token);
    assert.equal(giftWorth('copper_bar'), 5);
    const first = await (await give(a, 'forge', 'copper_bar', 100)).json();
    assert.deepEqual([first.gift.seq, first.gift.qty, first.gift.work, first.hall.rooms.forge, first.hall.given.week], [1, 100, 500, 500, 500]);
    assert.deepEqual(first.hallGifts, [{ seq: 1, resource: 'copper_bar', qty: 100 }], 'the stored save has yet to give them');

    // what a room takes, and what the bank holds
    assert.match((await (await give(a, 'forge', 'cooked_shark', 1)).json()).error, /doesn't take/);
    assert.match((await (await give(a, 'garden', 'potato', 1)).json()).error, /none of that/);
    assert.equal((await give(a, 'cellar', 'potato', 1)).status, 400, 'no such room');
    assert.equal((await give(a, 'forge', 'copper_bar', 0)).status, 400);
    assert.equal((await give(b, 'forge', 'copper_bar', 1)).status, 400, "another member's bank is their own");

    // the stored bank less what it has yet to give, and the week's three hours: no more than either
    const rest = await (await give(a, 'forge', 'copper_bar', 1e9)).json();
    assert.equal(rest.gift.qty, (week - 500) / 5);
    assert.equal(rest.hall.given.week, week);
    assert.deepEqual(rest.hallGifts.map(g => g.seq), [1, 2]);
    const spent = await give(a, 'kitchen', 'cooked_shark', 1);
    assert.equal(spent.status, 400);
    assert.match((await spent.json()).error, /more on Monday/);

    // the game takes them from its bank and says so in its next save: nothing waits any more; three hours are a level
    const left = bank.copper_bar - 100 - rest.gift.qty;
    const saved = await (await post('/save', { state: { ...heroSave(), resources: { ...bank, copper_bar: left }, clanHall: { lastGift: 2 } } }, a)).json();
    assert.deepEqual([saved.hallGifts, saved.hall.rooms.forge, saved.hall.stage], [[], week, 0]);
    assert.ok(week >= LEVEL_AT[0] && week < LEVEL_AT[1], 'the Forge at level 1');
    const loaded = await (await get('/load', a)).json();
    assert.deepEqual([loaded.hallGifts, loaded.hall.rooms.forge, loaded.banner.kills], [[], week, 0]);
    // a page running the older game drops `clanHall` but keeps `meta`: its copy of the number counts
    const older = await (await post('/save', { state: { ...heroSave(), meta: { playtimeMs: 0, savedAt: clock, hallGift: 2 }, resources: { ...bank, copper_bar: left } } }, a)).json();
    assert.deepEqual(older.hallGifts, []);
    assert.equal((await (await get('/load', b)).json()).hall.given.week, 0, 'the allowance is each member\'s');

    // a new week: three hours more. Each member's work shows in the list, each room's builders, the latest gifts
    toMonday();
    const runite = await (await give(a, 'forge', 'runite_bar', 1000)).json();
    assert.deepEqual([runite.gift.seq, runite.gift.qty, runite.gift.work], [3, 40, 40 * giftWorth('runite_bar')]);
    const view = await (await get('/clan', b)).json();
    const total = week + runite.gift.work;
    assert.deepEqual(view.members.map(m => [m.username, m.built.total, m.built.week]), [['hall_a', total, runite.gift.work], ['hall_b', 0, 0]]);
    assert.deepEqual(view.hall.builders.forge, [{ username: 'hall_a', work: total }]);
    assert.deepEqual(view.hall.feed.map(g => [g.username, g.resource, g.qty]), [['hall_a', 'runite_bar', 40], ['hall_a', 'copper_bar', rest.gift.qty], ['hall_a', 'copper_bar', 100]]);
    assert.deepEqual([view.hall.given.total, view.hall.cloak], [0, false], "b's own");

    // the owner picks the banner, from what the hall's stage has
    assert.equal((await post('/clan/banner', { colour: 'azure', emblem: 'shield' }, b)).status, 409, 'only the owner');
    assert.match((await (await post('/clan/banner', { colour: 'forest', emblem: 'sword' }, a)).json()).error, /Longhouse/);
    assert.equal((await post('/clan/banner', { colour: 'plaid', emblem: 'sword' }, a)).status, 400);
    const picked = await (await post('/clan/banner', { colour: 'azure', emblem: 'shield' }, a)).json();
    assert.deepEqual([picked.hall.colour, picked.hall.emblem], ['azure', 'shield']);

    // three more weeks of copper (the stored bank still less what the save has yet to give), then the hall at the Great
    // Hall: ten hours given wear the cloak, nothing given doesn't
    for (let w = 0; w < 3; w++) { toMonday(); assert.equal((await give(a, 'forge', 'copper_bar', 1e9)).status, 200); }
    const out = await give(a, 'forge', 'copper_bar', 1);
    assert.match((await out.json()).error, /more on Monday/, "the week's three hours given");
    await peek.hallWork('hall_a', Object.fromEntries(HALL_ROOMS.map(r => [r.id, LEVEL_AT[2]])));
    const great = (await (await get('/clan', a)).json()).hall;
    assert.equal(great.stage, 2, 'eighteen room levels: the Great Hall');
    assert.ok(great.given.total >= HALL.cloakHours * 3600, `${great.given.total} s given`);
    assert.equal(great.cloak, true);
    assert.equal((await (await get('/clan', b)).json()).hall.cloak, false);
    assert.equal((await (await get('/clans?search=Builders', b)).json()).clans[0].stage, 2, "the list shows the hall's stage");
    assert.equal((await (await post('/clan/banner', { colour: 'violet', emblem: 'griffin' }, a)).json()).hall.colour, 'violet');

    // a finished room takes nothing more; leaving leaves the gifts behind
    await peek.hallWork('hall_a', { forge: ROOM_SECONDS });   // (the same week: a finished room says so before the week's work does)
    assert.match((await (await give(a, 'forge', 'copper_bar', 1)).json()).error, /finished/);
    assert.equal((await post('/clans/leave', {}, a)).status, 200);
    assert.equal((await (await get('/clan', b)).json()).hall.rooms.forge, ROOM_SECONDS);
    const outside = await (await get('/load', a)).json();
    assert.deepEqual([outside.hall, outside.banner], [null, null]);
    assert.ok(outside.hallGifts.length > 0, 'the gifts its save has yet to give still wait for the game');
});

test('gifts sent at once each take their own number: the bank gives each thing once', async () => {
    toMonday();
    const p = await register('hall_rush');
    await post('/clans', { name: 'Rushers', tag: 'RUSH' }, p);
    await post('/save', { state: { ...heroSave(), resources: { runite_bar: 10 } } }, p);
    const answers = await Promise.all(Array.from({ length: 4 }, () => post('/clan/hall/give', { room: 'forge', resource: 'runite_bar', qty: 3 }, p)));
    const given = [];
    for (const r of answers) if (r.status === 200) given.push((await r.json()).gift);
    assert.equal(given.reduce((t, g) => t + g.qty, 0), 10, 'ten bars, no more');
    assert.deepEqual(given.map(g => g.seq).sort((x, y) => x - y), given.map((_, i) => i + 1));
    assert.ok(answers.every(r => r.status === 200 || r.status === 400));
});

test('Delete my account: with the password, every row tied to it goes at once; its clan passes on and keeps what it was given', async () => {
    const data = memory || require('../api/store.js');
    toMonday();
    const leaver = await register('leaver_owner');
    const mate = await register('leaver_mate');
    const { clanId } = await (await post('/clans', { name: 'Leavers Hall', tag: 'LVH' }, leaver)).json();
    await post('/clans/join', { clanId }, mate);
    toMonday();   // a new week: both were in the clan when it began
    const hero = { ...heroSave({ tokens: 400, bestStage: 60 }), resources: { runite_bar: 50 } };
    await post('/save', { state: hero }, leaver);
    await post('/save', { state: hero }, mate);
    await post('/leaderboard/consent', { optIn: true }, leaver);
    await post('/save', { state: hero }, leaver);   // (the week's snapshot)
    const { gift } = await (await post('/clan/hall/give', { room: 'forge', resource: 'runite_bar', qty: 5 }, leaver)).json();
    await post('/clan/hall/give', { room: 'forge', resource: 'runite_bar', qty: 2 }, mate);
    await get('/clan', leaver);
    await peek.bossHpToOne();
    assert.equal((await (await post('/clan/attack', {}, leaver)).json()).killed, true, 'its last hit felled the boss');
    clock += 5 * DAY_MS;   // Saturday: the Hydra is awake
    for (const t of [leaver, mate]) await post('/save', { state: hero }, t);
    const fought = await (await post('/clan/attack', { endless: true, strikes: [], ms: 30000 }, leaver)).json();
    assert.equal(fought.endless, true);
    await post('/clan/attack', { endless: true, strikes: [], ms: 5000 }, mate);
    await data.addReward((await data.findUserByName('leaver_owner')).id, 'gift', '{"gold":1}', clock, 'test:leaver');
    await data.addReview({ userId: (await data.findUserByName('leaver_owner')).id, day: '2026-01-01', metric: 'bestStage', value: 9, from: 1, allowed: 1, share: 8, now: clock, check: 2 });
    await post('/password/forgot', { email: emailOf('leaver_owner') });   // (a code and the mail counters under its id)
    assert.equal((await post('/login', { username: 'LEAVER_OWNER', password: 'wrong password' })).status, 400);   // (a login counter under its name)
    const { id } = await data.findUserByName('leaver_owner');
    assert.ok(Object.keys(await peek.tied(id, 'leaver_owner')).length >= 11, 'rows to go');

    const score = async t => (await (await get('/clans/ranking', t)).json()).divisions.flatMap(d => d.clans).find(c => c.you);
    const before = { standing: await score(mate), clan: await (await get('/clan', mate)).json() };
    assert.equal(before.standing.counted, 2);

    assert.equal((await post('/account/delete', {}, leaver)).status, 400, 'no password');
    const wrong = await post('/account/delete', { password: 'not the password' }, leaver);
    assert.equal(wrong.status, 400);
    assert.match((await wrong.json()).error, /password/);
    assert.equal((await get('/load', leaver)).status, 200, 'still there');
    assert.equal((await post('/account/delete', { password: 'correct horse' })).status, 401, 'nor without a session');

    const done = await post('/account/delete', { password: 'correct horse' }, leaver);
    assert.equal(done.status, 200);
    assert.deepEqual(await done.json(), { deleted: true });
    assert.deepEqual(await peek.tied(id, 'leaver_owner'), {}, 'nothing left under its id or name');
    assert.ok(!(await data.teamLog(1000)).some(e => e.kind === 'player' && e.subject === id), 'nor in the team\'s log');
    assert.equal((await get('/load', leaver)).status, 401, 'its sessions ended with it');
    assert.equal((await post('/login', { username: 'leaver_owner', password: 'correct horse' })).status, 400);

    // the clan: another's to lead, its boss, hall and week's score as they were, its board without the one gone
    const after = await (await get('/clan', mate)).json();
    assert.deepEqual([after.clan.isOwner, after.members.map(m => m.username)], [true, ['leaver_mate']]);
    assert.deepEqual([after.boss.killed, after.boss.level, after.boss.lastHit], [before.clan.boss.killed, before.clan.boss.level, null]);
    assert.deepEqual(after.hall.rooms, before.clan.hall.rooms, "the hall's work stays");
    assert.ok(after.hall.feed.every(g => g.username === 'leaver_mate'), 'its gifts no longer name it');
    assert.ok(after.board.every(r => r.username !== 'leaver_owner'));
    assert.deepEqual(await peek.giftTotals(clanId), { forge: [gift.work * 10, 1] }, 'its gifts folded into the clan\'s totals');
    const standing = await score(mate);
    assert.deepEqual([standing.score, standing.counted, standing.kills], [before.standing.score, 2, before.standing.kills], "the week's score stands");
    assert.ok(!(await (await get('/leaderboard?metric=bestStage', mate)).json()).entries.some(e => e.username === 'leaver_owner'), 'off the boards at once');

    // the name and the address are free again: a new account, with nothing of the old one
    const again = await register('leaver_owner');
    const fresh = await (await get('/load', again)).json();
    assert.equal(fresh.state, null);
    assert.equal((await (await get('/clan', again)).json()).clan, null);
    assert.equal((await post('/account/delete', { password: 'correct horse' }, again)).status, 200, 'an account with no save goes too');
});

test('the last member deleting an account closes the clan; a flagged one leaves no depth; an account with no clan just goes', async () => {
    const data = memory || require('../api/store.js');
    toMonday();
    const alone = await register('closer_alone');
    const cheat = await register('closer_flagged');
    const friend = await register('closer_friend');
    const { clanId } = await (await post('/clans', { name: 'Last Light', tag: 'LAST' }, alone)).json();
    const { clanId: other } = await (await post('/clans', { name: 'Marked Men', tag: 'MRK' }, friend)).json();
    await post('/clans/join', { clanId: other }, cheat);
    toMonday();
    clock += 5 * DAY_MS;
    for (const t of [alone, friend, cheat]) await post('/save', { state: heroSave({ tokens: 400, bestStage: 60 }) }, t);
    await peek.setFlags('closer_flagged', [{ at: clock, reason: 'flagged by the owner after review', by: 'owner' }]);
    for (const t of [cheat, friend, alone]) assert.equal((await post('/clan/attack', { endless: true, strikes: [], ms: 30000 }, t)).status, 200);
    const rowOf = async (t, name) => (await (await get('/clans/ranking', t)).json()).divisions.flatMap(d => d.clans).find(c => c.name === name);
    const was = await rowOf(friend, 'Marked Men');
    assert.equal(was.counted, 1, 'the flagged member was never counted');
    assert.equal((await post('/account/delete', { password: 'correct horse' }, cheat)).status, 200);
    const still = await rowOf(friend, 'Marked Men');
    assert.deepEqual([still.score, still.counted], [was.score, 1], 'and leaves nothing behind');

    assert.equal((await post('/account/delete', { password: 'correct horse' }, alone)).status, 200);
    assert.equal(await data.getClan(clanId), null, 'closed with its last member');
    assert.ok((await rowOf(friend, 'Last Light')) === undefined, 'a closed clan is not ranked, as when its last member leaves');
    assert.equal((await post('/clans/leave', {}, friend)).status, 200);
});

test('an account cannot be deleted by guessing: the tries are counted as a login\'s', async () => {
    const t = await register('delete_guess');
    for (let i = 0; i < 10; i++) assert.equal((await post('/account/delete', { password: `wrong guess ${i}` }, t)).status, 400);
    assert.equal((await post('/account/delete', { password: 'correct horse' }, t)).status, 429, 'even the right one has to wait');
    assert.equal((await get('/load', t)).status, 200);
    clock += 16 * 60 * 1000;
    assert.equal((await post('/account/delete', { password: 'correct horse' }, t)).status, 200);
});

test('every table with a row for a player is emptied of it when the account goes', () => {
    const source = require('node:fs').readFileSync(path.join(__dirname, '..', 'api', 'store.js'), 'utf8');
    const statement = /async function deleteAccount[\s\S]*?\n}\n/.exec(source)[0];
    const tables = [...source.matchAll(/CREATE TABLE IF NOT EXISTS (\w+) \(([\s\S]*?)\n\s*\)\s*;?\s*`/g)].filter(([, , columns]) => /\buser_id\b/.test(columns)).map(([, table]) => table);
    assert.ok(tables.length >= 10, tables.join());
    for (const table of tables) assert.match(statement, new RegExp(`DELETE FROM ${table} WHERE user_id`), `${table} is not emptied by deleteAccount`);
});

test("the week's last gift may run a little past its hours: no scraps of a week left that nothing fits (the owner's first gift)", async () => {
    const { HALL, giftWorth } = await import('../src/data/clanhall.js');
    toMonday();
    const p = await register('hall_scraps');
    await post('/clans', { name: 'Scrap Makers', tag: 'SCRAP' }, p);
    await post('/save', { state: { ...heroSave(), resources: { runite_bar: 1000, essence: 50 } } }, p);
    const all = await (await post('/clan/hall/give', { room: 'forge', resource: 'runite_bar', qty: 1e9 }, p)).json();
    const week = HALL.weeklyHours * 3600;
    assert.equal(all.gift.qty, Math.ceil(week / giftWorth('runite_bar')), '684 bars, not 683 and 9 seconds over');
    assert.ok(all.hall.given.week >= week && all.hall.given.week < week + giftWorth('runite_bar'));
    const more = await post('/clan/hall/give', { room: 'library', resource: 'essence', qty: 1 }, p);
    assert.equal(more.status, 400);
    assert.match((await more.json()).error, /more on Monday/);
});

// ---------- the night's cleanup (api/cleanup.js): last in this file, for it clears what the tests above leave behind ----------

test("the cleanup's flags: those past their 30 days go, an account's last one stays, and what can't be read is left alone", () => {
    const { prunedFlags } = require('../api/cleanup.js');
    const now = Date.UTC(2026, 10, 2);
    const ago = days => ({ at: now - days * DAY_MS, reason: `${days} days ago` });
    const pruned = list => { const out = prunedFlags(JSON.stringify(list), now); return out === null ? null : JSON.parse(out); };
    assert.equal(prunedFlags('[]', now), null);
    assert.equal(prunedFlags('not json', now), null);
    assert.equal(prunedFlags('{"at":1}', now), null);
    assert.equal(pruned([ago(40)]), null, 'the only one is the last one');
    assert.equal(pruned([ago(29), ago(2)]), null, 'all still act');
    assert.deepEqual(pruned([ago(90), ago(40)]), [ago(40)]);
    assert.deepEqual(pruned([ago(30), ago(29)]), [ago(29)], 'thirty days is past them, as for the flag itself');
    assert.deepEqual(pruned([ago(90), ago(10), ago(2)]), [ago(10), ago(2)]);
    assert.deepEqual(pruned([ago(2), ago(90)]), [ago(2)], 'the last by its time, wherever it stands');
    assert.deepEqual(pruned([{ reason: 'no date' }, ago(40)]), [ago(40)]);
});

test('the cleanup takes what its rules say, to the edge, and says the same in a dry run', async () => {
    const { runCleanup } = require('../api/cleanup.js');
    const data = memory || require('../api/store.js');
    for (let i = 0; i < 6; i++) toMonday();   // weeks no test has ranked yet
    const week = back => app.isoWeek(clock - back * WEEK_MS);
    const clean = async (apply = true) => { const r = await runCleanup({ store: data, now: clock, apply, log: m => assert.fail(m) }); assert.deepEqual(r.failed, []); return r.counts; };
    const account = async name => { await register(name); return (await data.findUserByName(name)).id; };
    const has = async key => (await data.authFailures(key, clock, 1000 * DAY_MS)) > 0;

    // counters: a day after they began
    await data.takeAttempt('register:sweep-old', clock - DAY_MS - 1000, DAY_MS);
    await data.takeAttempt('register:sweep-young', clock - DAY_MS + 60000, DAY_MS);

    // codes: a minute past their time, and a minute old (one used up by its tries has expired at 0: it still holds the next back)
    const coder = await account('sweep_coder');
    await data.putEmailCode(coder, 'reset', 'h1', clock - 61000, clock - 16 * 60000);
    await data.putEmailCode(coder, 'verify', 'h2', clock - 30000, clock - 16 * 60000);
    const spent = await account('sweep_spent');
    await data.putEmailCode(spent, 'reset', 'h3', clock + 60000, clock - 20000);
    await data.expireEmailCode((await data.getEmailCode(spent, 'reset')).id);

    // sign-ups: 30 days unconfirmed, with nothing played and no clan
    const signUp = async name => { assert.equal((await post('/register', { username: name, password: 'correct horse', email: emailOf(name) }, null, { 'X-Forwarded-For': `10.9.${++addresses % 250}.1` })).status, 200); return (await data.findUserByName(name)).id; };
    const stale = await signUp('sweep_stale');
    await peek.createdAt('sweep_stale', clock - 30 * DAY_MS - 1000);
    await signUp('sweep_waiting');
    await peek.createdAt('sweep_waiting', clock - 29 * DAY_MS);
    await signUp('sweep_undated');
    await peek.createdAt('sweep_undated', 0);
    const played = await signUp('sweep_played');
    await peek.createdAt('sweep_played', clock - 90 * DAY_MS);
    await data.putSave(played, '{}', clock - 90 * DAY_MS, '[]', null);
    await account('sweep_confirmed');
    await peek.createdAt('sweep_confirmed', clock - 90 * DAY_MS);
    await data.createUser('sweep_before_email', 'not-a-hash', null);
    await peek.createdAt('sweep_before_email', clock - 90 * DAY_MS);

    // flags
    await account('sweep_flagged');
    await peek.setFlags('sweep_flagged', [{ at: clock - 90 * DAY_MS, reason: 'old' }, { at: clock - 40 * DAY_MS, reason: 'last' }]);

    // the boards' weekly copies
    const player = await account('sweep_player');
    for (const back of [0, 1, 2, 9]) await data.putSnapshotIfMissing(player, week(back), '{"bestStage":1}');

    // clan attacks and Hydra fights: this week, last week, a week ranked, a week not ranked yet, one too old ever to be
    const { clanId } = await (await post('/clans', { name: 'Sweep Clan', tag: 'SWP' }, await register('sweep_lead'))).json();
    const dayOf = back => `sweep-${back}`;
    const leaver = await account('sweep_leaver');
    for (const back of [0, 1, 2, 3, 5]) {
        await data.recordAttack({ clanId, userId: player, week: week(back), day: dayOf(back), damage: 1, dealt: 1, now: clock, level: 1 });
        await data.recordEndless({ userId: player, week: week(back), clanId, damage: 1, depth: 2, now: clock, max: 9 });
        await data.recordEndless({ userId: leaver, week: week(back), clanId, damage: 1, depth: 3, now: clock, max: 9 });
    }
    await data.deleteAccount(leaver, 'sweep_leaver', { keepDepths: true, fromWeek: '' });
    for (const back of [1, 2]) await data.putRanking(week(back), [{ clanId, name: 'Sweep Clan', tag: 'SWP', division: 'bronze', rank: 1, kills: 1, score: 2, counted: 1 }]);
    const keptDepths = async back => (await data.endlessWeek(week(back))).filter(r => r.userId === null && r.clanId === clanId).length;

    // hall gifts: to a clan since closed, this player's save having taken two of them
    const giver = await register('sweep_giver');
    const giverId = (await data.findUserByName('sweep_giver')).id;
    const { clanId: closed } = await (await post('/clans', { name: 'Sweep Closed', tag: 'SWC' }, giver)).json();
    await post('/clans/leave', {}, giver);
    const gift = (userId, seq, toClan, back) => data.addGift({ userId, seq, clanId: toClan, week: week(back), room: 'forge', resource: 'copper_bar', qty: 1, work: 100, now: clock, cap: 1e9 });
    for (const seq of [1, 2, 3, 4]) await gift(giverId, seq, closed, 3);
    await post('/save', { state: { ...heroSave(), clanHall: { lastGift: 2 } } }, giver);
    // another's, all recent or to an open clan: every one stays, the week's allowance counts them
    const other = await register('sweep_other');
    const otherId = (await data.findUserByName('sweep_other')).id;
    await post('/save', { state: { ...heroSave(), clanHall: { lastGift: 9 } } }, other);
    await gift(otherId, 1, closed, 0);
    await gift(otherId, 2, closed, 1);
    await gift(otherId, 3, clanId, 4);
    await gift(otherId, 4, clanId, 0);

    // one whose save has taken all of them: their highest number stays, for the next gift to count on from
    const done = await register('sweep_done');
    const doneId = (await data.findUserByName('sweep_done')).id;
    await post('/save', { state: { ...heroSave(), clanHall: { lastGift: 3 } } }, done);
    for (const seq of [1, 2, 3]) await gift(doneId, seq, closed, 3);

    // a dry run counts all that, and takes nothing
    const said = await clean(false);
    assert.ok(said['sign-in counters'] >= 1 && said['email codes'] >= 1 && said['unconfirmed sign-ups'] >= 1 && said['old flags'] >= 1 && said['weekly snapshots'] >= 2 && said['clan attacks'] >= 2 && said['Hydra fights'] >= 2, JSON.stringify(said));
    assert.equal(said["closed clans' gifts"], 4);
    assert.equal(await has('register:sweep-old'), true);
    assert.equal(await data.userNameOf(stale), 'sweep_stale');
    assert.deepEqual(await clean(), said, 'the run takes what the dry run said');

    assert.deepEqual([await has('register:sweep-old'), await has('register:sweep-young')], [false, true], 'a counter over a day old');
    assert.equal(await data.getEmailCode(coder, 'reset'), null, 'a code a minute past its time');
    assert.equal((await data.getEmailCode(coder, 'verify')).codeHash, 'h2', 'less than a minute past it');
    assert.equal((await data.getEmailCode(spent, 'reset')).codeHash, 'h3', 'used up, but its minute is not over');
    assert.equal(await data.userNameOf(stale), null, 'the sign-up never confirmed');
    assert.equal(await data.deleteStaleSignup((await data.findUserByName('sweep_confirmed')).id, 'sweep_confirmed', clock), false, 'one confirmed by now is left alone, whatever the list said');
    assert.deepEqual(await peek.tied(stale, 'sweep_stale'), {}, 'and all it left');
    for (const name of ['sweep_waiting', 'sweep_played', 'sweep_confirmed', 'sweep_before_email', 'sweep_undated']) assert.ok(await data.findUserByName(name), `${name} stays`);
    assert.equal(await peek.createdAt('sweep_undated'), clock, 'one with no date counts from now');
    assert.deepEqual((await peek.flags('sweep_flagged')).map(f => f.reason), ['last']);
    assert.deepEqual([await data.getSnapshot(player, week(0)), await data.getSnapshot(player, week(1)), await data.getSnapshot(player, week(2)), await data.getSnapshot(player, week(9))].map(Boolean), [true, true, false, false], 'this week\'s and last week\'s');
    const attacks = [];
    const fights = [];
    const kept = [];
    for (const back of [0, 1, 2, 3, 5]) { attacks.push(await data.attacksToday(player, dayOf(back))); fights.push((await data.endlessOf(player, week(back))).used); kept.push(await keptDepths(back)); }
    assert.deepEqual(attacks, [1, 1, 0, 1, 0], 'attacks: this week, last week, and one not ranked yet (but not for ever)');
    assert.deepEqual(fights, [1, 1, 0, 1, 0]);
    assert.deepEqual(kept, [1, 1, 0, 1, 0], 'the depths kept for a clan go with them');

    assert.deepEqual((await data.giftsAfter(giverId, 0)).map(g => g.seq), [3, 4], 'kept: one its save has yet to take, and the highest number');
    assert.deepEqual((await data.giftsAfter(doneId, 0)).map(g => g.seq), [3], 'the highest number');
    assert.deepEqual([(await data.giftTotals(giverId, clanId, week(0))).last, (await data.giftTotals(doneId, clanId, week(0))).last, (await data.giftTotals(otherId, clanId, week(0))).week], [4, 3, 200]);
    assert.deepEqual((await data.giftsAfter(otherId, 0)).map(g => g.seq), [1, 2, 3, 4]);
    assert.deepEqual(await peek.giftTotals(closed), { forge: [400, 4] }, 'the clan\'s totals hold what went');
    const again = await clean();
    assert.equal(again["closed clans' gifts"], 0, 'and a second night finds nothing new');
    assert.deepEqual(await peek.giftTotals(closed), { forge: [400, 4] });

    // a week on the undated sign-up is still young; a month on, it goes
    clock += 31 * DAY_MS;
    await clean();
    assert.equal(await data.findUserByName('sweep_undated'), null);
});

test('the cleanup changes no answer the game gives: boards, crowns, the running week and the hall read the same after it', async () => {
    const { runCleanup } = require('../api/cleanup.js');
    const data = memory || require('../api/store.js');
    toMonday();
    const a = await register('keeper_a');
    const b = await register('keeper_b');
    const c = await register('keeper_c');
    const idOf = async name => (await data.findUserByName(name)).id;
    const { clanId } = await (await post('/clans', { name: 'Keepers', tag: 'KEEP', description: 'We stay' }, a)).json();
    await post('/clans/join', { clanId }, b);
    await post('/clans', { name: 'Short Lived', tag: 'SHRT' }, c);
    toMonday();
    const ranked = app.isoWeek(clock);
    const hero = { ...heroSave({ tokens: 400, bestStage: 60 }), resources: { runite_bar: 500 } };
    for (const t of [a, b, c]) await post('/save', { state: hero }, t);
    await post('/leaderboard/consent', { optIn: true }, a);
    await post('/leaderboard/consent', { optIn: true }, b);
    for (const t of [a, b]) await post('/save', { state: hero }, t);
    await post('/clan/hall/give', { room: 'forge', resource: 'runite_bar', qty: 3 }, a);
    await post('/clan/hall/give', { room: 'forge', resource: 'runite_bar', qty: 2 }, c);   // to a clan about to close:
    await post('/clans/leave', {}, c);
    await post('/clans/join', { clanId }, c);                                             // what it gave still counts this week
    await get('/clan', a);
    await peek.bossHpToOne();
    assert.equal((await (await post('/clan/attack', { strikes: [], ms: 30000 }, b)).json()).killed, true);
    clock += 5 * DAY_MS;
    for (const t of [a, b]) assert.equal((await post('/clan/attack', { endless: true, strikes: [], ms: 30000 }, t)).status, 200);

    const reads = ['/clan', '/clans?search=', '/clans/ranking', '/leaderboard?metric=bestStage', '/leaderboard?metric=bestStage&period=week', '/load', '/rewards'];
    const timeless = value => JSON.parse(JSON.stringify(value, (key, v) => (/InMs$|^serverNow$/.test(key) ? undefined : v)));
    const answers = async () => { const out = {}; for (const [i, t] of [a, b, c].entries()) for (const path of reads) out[`${i} ${path}`] = timeless(await (await get(path, t)).json()); return out; };
    const clean = async () => { const { failed } = await runCleanup({ store: data, now: clock, log: m => assert.fail(m) }); assert.deepEqual(failed, []); };
    const unchangedBy = async (what, job = clean) => {
        await answers();                       // (what a first look makes: this week's boss, last week's ranking)
        const before = await answers();
        await job();
        clock += 2 * 60 * 1000;                // past the minute the boards and the standings are remembered
        const after = await answers();
        for (const key of Object.keys(before)) assert.deepEqual(after[key], before[key], `${what}: ${key}`);
    };

    // Saturday, the Hydra awake: nothing of the running week is touched
    await unchangedBy('the running week');

    // Monday: the job runs before anyone has asked for last week's ranking, which is worked out from its rows at the first look
    toMonday();
    await clean();
    assert.equal((await data.getRanking(ranked)).length, 0, 'not stored yet');
    assert.equal((await data.endlessOf(await idOf('keeper_a'), ranked)).used, 1, 'so its fights are all there');
    const last = (await (await get('/clans/ranking', a)).json()).last;
    const mine = last.divisions.flatMap(d => d.clans).find(x => x.name === 'Keepers');
    assert.deepEqual([mine.kills, mine.you, mine.rank], [1, true, 1]);
    assert.ok(mine.score > 0, 'the fights counted');
    const crowned = (await (await get('/clans?search=Keepers', a)).json()).clans[0];
    assert.equal(crowned.crown.rank, 1, 'its crown');
    await unchangedBy('the Monday after');

    // the week after that: its rows go, its ranking stays, and everything shown stays as it was
    toMonday();
    await get('/clans/ranking', a);
    const record = (await (await get('/clan', a)).json()).standing.record;
    assert.ok(record > 0);
    await unchangedBy('a fortnight on');
    assert.equal((await data.endlessOf(await idOf('keeper_a'), ranked)).used, 0, "the ranked week's fights have gone");
    assert.ok((await data.getRanking(ranked)).some(r => r.name === 'Keepers'), 'its ranking has not');
    assert.equal((await (await get('/clan', a)).json()).standing.record, record, "the clan's best week stands");
    assert.ok(((await (await get('/clan', a)).json()).hall.given.total) > 0, 'nor is anything of the hall gone');
});

/** A player's snapshot of a week (their first upload of it), as if they had uploaded these numbers first. */
peek.snapshot = async (username, week, metrics) => {
    if (memory) {
        const user = memory.db.users.find(u => u.username === username);
        memory.db.snapshots = memory.db.snapshots.filter(s => !(s.userId === user.id && s.week === week));
        memory.db.snapshots.push({ userId: user.id, week, metrics: JSON.stringify(metrics) });
        return;
    }
    await pool.query('DELETE FROM weekly_snapshots WHERE week = $2 AND user_id = (SELECT id FROM users WHERE username = $1)', [username, week]);
    await pool.query('INSERT INTO weekly_snapshots (user_id, week, metrics) SELECT id, $2, $3 FROM users WHERE username = $1', [username, week, JSON.stringify(metrics)]);
};

test("clan quests: sized by the members who played, a member up to twice their share, each third paid to the hall once", async () => {
    toMonday(2);
    const week = app.isoWeek(clock);
    const lead = await register('quest_lead');
    const mate = await register('quest_mate');
    const late = await register('quest_late');
    const { clanId } = await (await post('/clans', { name: 'Questers', tag: 'QST' }, lead)).json();
    await post('/clans/join', { clanId }, mate);
    for (const [name, token] of [['quest_lead', lead], ['quest_mate', mate]]) {
        await post('/save', { state: heroSave({ bestStage: 60 }) }, token);
        await peek.joinedAt(name, clock - 8 * DAY_MS);   // in the clan before the week began
    }
    await post('/clans/join', { clanId }, late);         // joined this week: not counted
    const base = await peek.metrics('quest_lead');
    const at = (o) => ({ ...base, ...o });
    await peek.snapshot('quest_lead', week, at({ totalXp: 1e6, titanKills: 10, dungeonClears: 0 }));
    await peek.snapshot('quest_mate', week, at({ totalXp: 1e6, titanKills: 10, dungeonClears: 0 }));
    await peek.setMetrics('quest_lead', at({ totalXp: 9e6, titanKills: 40, dungeonClears: 0 }));   // 8M XP: twice his share counts
    await peek.setMetrics('quest_mate', at({ totalXp: 1.6e6, titanKills: 15, dungeonClears: 0 }));
    const hallSum = h => Object.values(h.rooms).reduce((s, x) => s + x, 0);
    const first = await (await get('/clan', lead)).json();
    const q = id => first.quests.list.find(x => x.id === id);
    assert.equal(first.quests.week, week);
    assert.equal(q('work').goal, 2e6, 'two members played: two shares');
    assert.equal(q('work').mine, 2e6, "the lead's 8M counts as twice his share");
    assert.deepEqual([q('work').steps, q('work').paid], [3, 3], '2.6M of 2M: done, all three thirds paid');
    assert.equal(q('titans').goal, 40);
    assert.deepEqual([q('titans').done, q('titans').steps], [35, 2], '30 and 5');
    assert.equal(q('dungeons').steps, 0);
    assert.equal(hallSum(first.hall), 5 * 3600, 'five thirds paid: five hours of hall work');
    // a second look pays nothing again
    const again = await (await get('/clan', mate)).json();
    assert.equal(hallSum(again.hall), 5 * 3600);
    const lateView = await (await get('/clan', late)).json();
    assert.equal(lateView.quests.counted, false, 'joined this week: counted from the next');
    assert.equal(lateView.quests.list.find(x => x.id === 'work').mine, 0);
    // more Titans before the week ends: the last third waits for the next look, or the next week's first
    await peek.setMetrics('quest_mate', at({ totalXp: 1.6e6, titanKills: 20, dungeonClears: 0 }));
    toMonday(1);
    await peek.snapshot('quest_mate', app.isoWeek(clock), at({ totalXp: 1.6e6, titanKills: 20, dungeonClears: 0 }));
    const settled = await (await get('/clan', lead)).json();
    assert.equal(hallSum(settled.hall), 6 * 3600, "last week's third paid at the new week's first look");
    assert.equal(settled.quests.week, app.isoWeek(clock), 'a new week, its own quests');
    assert.ok(settled.quests.list.every(x => x.paid === 0 && x.done === 0 || x.id === 'boss'));
});

test("clan quests start with their first week: none before it, and the week before isn't paid backwards", async () => {
    toMonday(2);
    const week = app.isoWeek(clock);
    const lead = await register('quest_first');
    const mate = await register('quest_first_mate');
    const { clanId } = await (await post('/clans', { name: 'Firsters', tag: 'FST' }, lead)).json();
    await post('/clans/join', { clanId }, mate);
    for (const [name, token] of [['quest_first', lead], ['quest_first_mate', mate]]) {
        await post('/save', { state: heroSave({ bestStage: 60 }) }, token);
        await peek.joinedAt(name, clock - 8 * DAY_MS);
    }
    const base = await peek.metrics('quest_first');
    const at = (o) => ({ ...base, ...o });
    for (const name of ['quest_first', 'quest_first_mate']) {
        await peek.snapshot(name, week, at({ totalXp: 1e6, titanKills: 10, dungeonClears: 0 }));
        await peek.setMetrics(name, at({ totalXp: 3e6, titanKills: 50, dungeonClears: 400 }));   // every quest done this week
    }
    const hallSum = h => Object.values(h.rooms).reduce((s, x) => s + x, 0);
    const was = app.questRules.from;
    try {
        app.questRules.from = clock - 2 * 3600 * 1000 + 7 * DAY_MS;   // the quests' first week is the next one
        const before = await (await get('/clan', lead)).json();
        assert.equal(before.quests, null, 'no quests before their first week');
        assert.equal(hallSum(before.hall), 0);
        toMonday(1);
        for (const name of ['quest_first', 'quest_first_mate']) await peek.snapshot(name, app.isoWeek(clock), at({ totalXp: 3e6, titanKills: 50, dungeonClears: 400 }));
        const first = await (await get('/clan', lead)).json();
        assert.equal(first.quests.week, app.isoWeek(clock), 'their first week, shown');
        assert.equal(hallSum(first.hall), 0, "the week before the first isn't paid backwards");
    } finally { app.questRules.from = was; }
});

/** Has a player a snapshot of this week (the numbers their week counts from)? */
peek.hasSnapshot = async (username, week) => {
    if (memory) {
        const user = memory.db.users.find(u => u.username === username);
        return memory.db.snapshots.some(s => s.userId === user.id && s.week === week);
    }
    const { rows } = await pool.query('SELECT 1 FROM weekly_snapshots WHERE week = $2 AND user_id = (SELECT id FROM users WHERE username = $1)', [username, week]);
    return rows.length > 0;
};

test("clan quests count a member who isn't on the boards: the week's first upload is kept for a clan's members too", async () => {
    // regression (the rehearsal of 30 November 2026 on the live data): the week's first numbers were kept only for players on
    // the boards, so 3 of the 8 clan members who played that week would have counted nothing in their clan's quests but attacks
    toMonday(2);
    const week = app.isoWeek(clock);
    const lead = await register('quest_quiet');
    const mate = await register('quest_quiet_mate');
    const loner = await register('quest_loner');
    const { clanId } = await (await post('/clans', { name: 'Off the Boards', tag: 'OTB' }, lead)).json();
    await post('/clans/join', { clanId }, mate);
    for (const name of ['quest_quiet', 'quest_quiet_mate']) await peek.joinedAt(name, clock - 8 * DAY_MS);   // in the clan before the week began
    // none of them joined the boards: each makes the week's first upload, and the lead makes 1.5M skill XP more a day later
    for (const token of [lead, mate, loner]) assert.equal((await post('/save', { state: heroSave({ bestStage: 60, xp: 1e6 }) }, token)).status, 200);
    clock += DAY_MS;
    const later = await post('/save', { state: heroSave({ bestStage: 60, xp: 2.5e6 }) }, lead);
    assert.equal(later.status, 200);
    assert.equal((await later.json()).flagged, false);
    const view = await (await get('/clan', mate)).json();
    const work = view.quests.list.find(x => x.id === 'work');
    assert.equal(work.goal, 2e6, 'both played this week, neither on the boards: two shares');
    assert.equal(work.done, 1.5e6, "the lead's 1.5M skill XP counts");
    assert.equal(work.mine, 0, "the mate's own part: nothing yet");
    assert.equal(await peek.hasSnapshot('quest_quiet', week), true);
    assert.equal(await peek.hasSnapshot('quest_loner', week), false, 'in no clan and off the boards: no weekly copy kept');
});

test("the clan's life: a member's moments from their uploads, one line a kind, none from a flagged or a first upload", async () => {
    toMonday(3);
    const lead = await register('life_lead');
    const mate = await register('life_mate');
    const loner = await register('life_loner');
    const { clanId } = await (await post('/clans', { name: 'Lively Ones', tag: 'LIV' }, lead)).json();
    await post('/clans/join', { clanId }, mate);
    const life = async token => (await (await get('/clan', token)).json()).life;
    // a first upload: nothing before it to compare with
    for (const token of [lead, mate, loner]) await post('/save', { state: heroSave({ bestStage: 60, xp: 1e6 }) }, token);
    assert.deepEqual(await life(mate), []);
    // a day later the lead's best passes 100: one line, the hundred
    clock += DAY_MS;
    const up = await (await post('/save', { state: heroSave({ bestStage: 104, xp: 2e6 }) }, lead)).json();
    assert.equal(up.flagged, false);
    const seen = await life(mate);
    assert.deepEqual(seen.map(e => [e.username, e.kind, e.value, e.you]), [['life_lead', 'stage', '100', false]]);
    assert.ok(seen[0].agoMs >= 0);
    assert.equal((await life(lead))[0].you, true);
    // an upload flagged for impossible numbers makes none
    clock += 60e3;
    const forged = await (await post('/save', { state: { ...heroSave({ bestStage: 300, xp: 2.2e6 }), settings: { devUnlockAll: true } } }, mate)).json();   // (a developer's switches: flagged)
    assert.equal(forged.flagged, true);
    assert.ok(!(await life(lead)).some(e => e.username === 'life_mate'), "a forged climb isn't the clan's news");
    // the same hundred again, or a loner's climb outside a clan: nothing new
    clock += 3600e3;
    await post('/save', { state: heroSave({ bestStage: 110, xp: 2.1e6 }) }, lead);
    await post('/save', { state: heroSave({ bestStage: 104, xp: 2e6 }) }, loner);
    assert.equal((await life(mate)).length, 1);
    // the account's moments are tied to it (they go with it: the deletion test counts every table it lists)
    const data = memory || require('../api/store.js');
    const leadId = (await data.findUserByName('life_lead')).id;
    assert.ok((await peek.tied(leadId, 'life_lead')).clan_feed >= 1);
    // two weeks on, the night's cleanup takes them
    const { runCleanup } = require('../api/cleanup.js');
    clock += 15 * DAY_MS;
    assert.equal(app.cleanupRules.FEED_MS, (await import('../src/data/clanfeed.js')).FEED_DAYS * DAY_MS, "the cleanup's age is the feed's");
    const swept = await runCleanup({ store: data, now: clock, apply: true, log: m => assert.fail(m) });
    assert.deepEqual(swept.failed, []);
    assert.ok(swept.counts['clan life'] >= 1, JSON.stringify(swept.counts));
    assert.deepEqual(await life(mate), []);
});

test("a newcomer flies an older clan's banner from the next week; a clan's first week flies it for all", async () => {
    toMonday(1);
    const founder = await register('banner_founder');
    const { clanId } = await (await post('/clans', { name: 'Old Banner', tag: 'OLD' }, founder)).json();
    await post('/save', { state: heroSave({ tokens: 100, bestStage: 60 }) }, founder);
    // a week on, the clan fells its boss's first level
    toMonday(1);
    clock += 3600e3;
    await (await get('/clan', founder)).json();   // (the week's boss, made)
    await peek.bossHpToOne();
    const kill = await (await post('/clan/attack', {}, founder)).json();
    assert.equal(kill.killed, true);
    assert.equal(kill.banner.kills, 1, "the founder's banner");
    // a newcomer that week: the clan's banner is shown, theirs from Monday
    const newcomer = await register('banner_newcomer');
    await post('/clans/join', { clanId }, newcomer);
    const view = await (await get('/clan', newcomer)).json();
    assert.equal(view.boss.kills, 1, "the clan's levels felled");
    assert.deepEqual([view.banner.kills, view.bannerWaits], [0, true]);
    assert.equal((await (await post('/save', { state: heroSave({ bestStage: 30 }) }, newcomer)).json()).banner.kills, 0, 'no banner in their saves yet');
    assert.equal((await (await get('/load', newcomer)).json()).banner.kills, 0);
    assert.equal((await (await get('/clan', founder)).json()).bannerWaits, false);
    // the next week it flies for them too
    toMonday(1);
    assert.equal((await (await get('/clan', newcomer)).json()).bannerWaits, false);
    // a clan made this week: its first week flies it for everyone in it
    const first = await register('banner_first');
    const fresh = (await (await post('/clans', { name: 'Fresh Banner', tag: 'FRB' }, first)).json()).clanId;
    const mate = await register('banner_first_mate');
    await post('/clans/join', { clanId: fresh }, mate);
    assert.equal((await (await get('/clan', mate)).json()).bannerWaits, false, "a clan's first week");
    // and a membership from before the rule began keeps its banner
    const was = app.bannerRules.from;
    try {
        app.bannerRules.from = clock + 1;
        const late = await register('banner_before');
        await post('/clans/join', { clanId }, late);
        assert.equal((await (await get('/clan', late)).json()).bannerWaits, false, 'joined before the rule');
    } finally { app.bannerRules.from = was; }
});
