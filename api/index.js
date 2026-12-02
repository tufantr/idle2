const express = require('express');
const cors = require('cors');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const store = require('./store');
const crypto = require('node:crypto');
const { sendCounted, codeMail, passwordChangedMail, signUpTakenMail } = require('./mail');
const { COMMON_PASSWORDS } = require('./common-passwords');

const app = express();
app.disable('x-powered-by');
// Browsers may call the API from the game's own pages only (the research loop's P-100, November 2026; it was open to every
// site): the live site, its www name and the staging copy, and a local development host on any port (tools/serve.py, the
// tools). A request with no Origin (the page's own GETs, curl, the deploy's check) is answered as before; another site's
// gets no CORS headers, so its page can't read the answer.
const GAME_ORIGINS = new Set(['https://fantasyidle.com', 'https://www.fantasyidle.com', 'https://staging.fantasyidle.com']);
const LOCAL_ORIGIN = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\]|([a-z0-9-]+\.)+(localhost|test))(:\d{1,5})?$/i;
const gameOrigin = origin => !origin || GAME_ORIGINS.has(origin) || LOCAL_ORIGIN.test(origin);
app.use(cors({ origin: (origin, done) => done(null, gameOrigin(origin)) }));
// (inflate: false: the game never compresses what it sends, so a compressed body is refused before it is unpacked)
app.use(express.json({ limit: '1mb', inflate: false }));

// A known secret would let anyone forge tokens, so the fallback exists only for local development
// (`vercel dev` sets NODE_ENV=development); anywhere else the API refuses to sign in without one.
const JWT_SECRET = process.env.JWT_SECRET || (process.env.NODE_ENV === 'development' ? 'dev-only-insecure-secret' : null);
const JWT_ALGORITHM = 'HS256';
const TOKEN_TTL = '30d';
const USERNAME_RE = /^[A-Za-z0-9_-]{3,24}$/;
const MIN_PASSWORD = 8;
const MAX_PASSWORD = 72; // bcrypt only uses the first 72 bytes
const MAX_SAVE_VERSION = 3;

// The game's own stat code (ES modules), loaded once per instance: the server computes every number
// that other players see from the save it stores, never from a number a client sends.
let enginePromise = null;
const engine = () => (enginePromise ||= import('../src/core/power.js'));

// The schema is created on the first request of each instance (idempotent).
let schemaPromise = null;
function ensureSchema() {
    if (!schemaPromise) schemaPromise = store.ensureSchema().catch(err => { schemaPromise = null; throw err; });
    return schemaPromise;
}
// Whether the online side works, for the owner and the deploy check: the database answers (and has
// its tables), the signing secret is set, and the game's stat code loads in the function. Booleans
// only, nothing secret; it answers before the schema gate below so it can say which part is missing.
app.get('/api/health', async (req, res) => {
    const ok = fn => fn().then(() => true, err => { console.error('health:', err && err.message); return false; });
    // the database asked every time (the schema is made once per instance, and said yes ever after)
    const [db, game] = await Promise.all([ok(() => ensureSchema().then(() => store.ping())), ok(engine)]);
    const secret = !!JWT_SECRET;
    res.set('Cache-Control', 'no-store');
    res.status(db && secret && game ? 200 : 503).json({ ok: db && secret && game, db, secret, game, region: process.env.VERCEL_REGION || null });
});

app.use('/api', async (req, res, next) => {
    try { await ensureSchema(); next(); } catch (err) {
        console.error('schema failed', err);
        res.status(503).json({ error: 'Database unavailable' });
    }
});

function requireSecret(res) {
    if (JWT_SECRET) return true;
    res.status(500).json({ error: 'Server misconfigured: JWT_SECRET is not set.' });
    return false;
}

/** A token for an account, carrying its token version now (`v`: one below the account's is refused, tokenStillValid). */
function signToken(user) {
    return jwt.sign({ id: user.id, username: user.username, v: user.tokenVersion || 0 }, JWT_SECRET, { expiresIn: TOKEN_TTL, algorithm: JWT_ALGORITHM });
}

function validateCredentials(body) {
    const { username, password } = body || {};
    if (typeof username !== 'string' || !USERNAME_RE.test(username)) return 'Username must be 3-24 letters, numbers, _ or -.';
    if (typeof password !== 'string' || password.length < MIN_PASSWORD || Buffer.byteLength(password) > MAX_PASSWORD) {
        return `Password must be ${MIN_PASSWORD}-${MAX_PASSWORD} characters.`;
    }
    return weakPassword(password, username);
}

// Passwords too easy to guess are refused at sign-up and reset, past the length rule (the research loop's P-101, November
// 2026; NIST asks for a blocklist): the most common ones (api/common-passwords.js), one character or a short run repeated,
// a run of letters, digits or keys in a row (forwards or backwards, round again), and the username itself.
const KEY_RUNS = ['1234567890', 'qwertyuiop', 'asdfghjkl', 'zxcvbnm', 'abcdefghijklmnopqrstuvwxyz'].flatMap(row => [row + row, [...row + row].reverse().join('')]);
const steadyRun = p => { const step = p.charCodeAt(1) - p.charCodeAt(0); return Math.abs(step) === 1 && [...p].every((c, i) => i === 0 || p.charCodeAt(i) - p.charCodeAt(i - 1) === step); };
/** Why a password is too easy to guess, in the player's words, or null. */
function weakPassword(password, username = null) {
    const p = String(password).toLowerCase();
    if (username && p === String(username).toLowerCase()) return "Your password can't be your username.";
    if (COMMON_PASSWORDS.has(p)) return 'That password is one of the most common: pick another.';
    if (/^(.{1,4})\1+$/su.test(p) || KEY_RUNS.some(run => run.includes(p)) || steadyRun(p)) return 'That password is too easy to guess: pick another.';
    return null;
}

// A token names an account by id and name; the name must still be that id's (a database made anew under
// the same secret would otherwise hand an old token whoever has that id now). It also carries the account's token version
// when it was signed (`v`; tokens from before versions carry none and count as 0, as every account began): one below the
// account's version now is refused, so a password reset or "Sign out everywhere" (store.setPassword, bumpTokenVersion) ends
// every session made before it (the research loop's P-096, November 2026: a 30-day token outlived a reset). Kept a while
// per instance; a bump here puts the new version in at once (noteVersion).
const NAME_CHECK_MS = 10 * 60 * 1000;
const namesSeen = new Map();
const tokenVersionOf = user => (Number.isSafeInteger(user.v) && user.v > 0 ? user.v : 0);
async function tokenStillValid(user) {
    let seen = namesSeen.get(user.id);
    if (!seen || Date.now() - seen.at >= NAME_CHECK_MS) {
        const account = await store.tokenAccount(user.id);
        seen = { name: account ? account.username : null, version: account ? account.tokenVersion : 0, at: Date.now() };
        namesSeen.set(user.id, seen);
    }
    return seen.name !== null && seen.name === user.username && tokenVersionOf(user) >= seen.version;
}
/** An account's sessions after a bump of its version (`account`: { username, tokenVersion } from the store), known here at once. */
const noteVersion = (userId, account) => namesSeen.set(userId, { name: account.username, version: account.tokenVersion, at: Date.now() });

const authenticateToken = (req, res, next) => {
    if (!requireSecret(res)) return;
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.split(' ')[1];
    if (!token) return res.sendStatus(401);

    jwt.verify(token, JWT_SECRET, { algorithms: [JWT_ALGORITHM] }, (err, user) => {
        if (err || !user || !Number.isInteger(user.id)) return res.sendStatus(403);
        tokenStillValid(user).then(valid => {
            if (!valid) return res.sendStatus(401);
            req.user = user;
            next();
        }, error => {
            console.error('token check failed', error);
            res.status(503).json({ error: 'Database unavailable' });
        });
    });
};

/** Wrap an async route so a thrown error becomes a 500 with a log line. */
const route = (label, fn) => async (req, res) => {
    try { await fn(req, res); } catch (err) {
        console.error(`${label} failed`, err);
        if (!res.headersSent) res.status(500).json({ error: 'Internal server error' });
    }
};

// ---------- time ----------

const HOUR = 3600 * 1000;
const DAY = 24 * HOUR;

/** ISO-8601 week id in UTC, e.g. "2026-W40" (sorts correctly as a string). */
function isoWeek(ms) {
    const d = new Date(ms);
    const date = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
    const dayNum = (date.getUTCDay() + 6) % 7; // Monday = 0
    date.setUTCDate(date.getUTCDate() - dayNum + 3); // Thursday of this week
    const firstThursday = new Date(Date.UTC(date.getUTCFullYear(), 0, 4));
    const week = 1 + Math.round(((date - firstThursday) / DAY - 3 + ((firstThursday.getUTCDay() + 6) % 7)) / 7);
    return `${date.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}
const dayId = ms => new Date(ms).toISOString().slice(0, 10);
const dayNumber = ms => Math.floor(ms / DAY);   // UTC days since 1970: clan attacks come with each new one
/** Milliseconds until the next Monday 00:00 UTC. */
/** Time left until the next UTC midnight (a new day: attacks come, and a felled boss comes back). */
const msToDayEnd = ms => (Math.floor(ms / DAY) + 1) * DAY - ms;

function msToWeekEnd(ms) {
    const d = new Date(ms);
    const dayNum = (d.getUTCDay() + 6) % 7;
    const monday = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - dayNum);
    return monday + 7 * DAY - ms;
}

// ---------- accounts and saves ----------

// Rate limits: password guessing stops after a few tries per name from one address, and a looser limit
// per name from everywhere and per address; one address cannot make accounts by the hundred. Each try is
// counted before the password is checked, in one statement (counted after, a burst of parallel tries all
// got in). Ten wrong tries from anywhere no longer lock a player out: from their own address they still
// get in. A name with no account still costs a bcrypt check, so the time a wrong guess takes doesn't tell
// whether the name exists.
const AUTH_WINDOW_MS = 15 * 60 * 1000;
const MAX_NAME_FAILURES = 10;    // per name, from one address
const MAX_NAME_TOTAL = 100;      // per name, from every address
const MAX_IP_FAILURES = 50;
// one address makes at most three accounts a day (ten an hour until the game opened to strangers, October 2026): each
// one is a mail out of the day's hundred, and a pile of fresh accounts is how a clan is carried or a board is filled
const REGISTER_WINDOW_MS = DAY;
const MAX_REGISTRATIONS = 3;
const DUMMY_HASH = '$2b$10$ZMk5iy8eHTrQrJ0rEb/AOeTQMn3zrYOomc0x/UMLwi242hMY5Ytoe';
const clientIp = req => String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || (req.socket && req.socket.remoteAddress) || 'unknown';
const TOO_MANY = { error: 'Too many attempts. Try again in a few minutes.' };
const TOO_MANY_ACCOUNTS = { error: 'This address has made enough accounts for today: try again tomorrow.' };

// ---------- sign-up by email ----------
// An account is made with an email address and plays once a 6-digit code sent there is entered (the owner,
// October 2026, on the fantasyidle.com server; a code, not a link: on a phone a link opens in another browser than
// the game's). The same kind of code sets a new password. A code lives 15 minutes and takes 5 tries, and is kept only
// as a hash keyed with the server's secret; a new one can go once a minute, 5 an hour to an account and 20 an hour
// from an address. One account an email, whatever its case; no address is ever shown to another player.
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const SOURCE_RE = /^[a-z0-9-]{1,32}$/;   // a listing's link tag (`?src=reddit1`), as the game keeps it
const CODE_MS = 15 * 60 * 1000;
const CODE_TRIES = 5;
const RESEND_GAP_MS = 60 * 1000;
const MAIL_WINDOW_MS = 60 * 60 * 1000;
const MAX_MAILS_PER_ACCOUNT = 5;
const MAX_MAILS_PER_IP = 20;
const MAX_FORGOT_PER_IP = 10;

const cleanEmail = v => (typeof v === 'string' ? v.trim().toLowerCase() : '');
const validEmail = e => e.length > 0 && e.length <= 254 && EMAIL_RE.test(e);
/** An address as the player is shown it: enough to know it, not all of it. */
const maskEmail = e => { const [local = '', domain = ''] = String(e).split('@'); return `${local.slice(0, 2)}${local.length > 2 ? '***' : ''}@${domain}`; };
const codeHash = (userId, purpose, code) => crypto.createHmac('sha256', JWT_SECRET).update(`${userId}:${purpose}:${code}`).digest('hex');
const CODE_WORDS = { wrong: 'That code is wrong.', expired: 'That code has run out: ask for a new one.', tries: 'Too many tries: ask for a new code.' };

/** Mail a new code ('verify' or 'reset') to an account: { sent }, or { wait } (seconds) under a minute after the last, or { tooMany }. */
async function mailCode(user, email, purpose, ip, now) {
    const last = await store.getEmailCode(user.id, purpose);
    if (last && now - last.createdAt < RESEND_GAP_MS) return { wait: Math.ceil((RESEND_GAP_MS - (now - last.createdAt)) / 1000) };
    if (await store.takeAttempt(`mail:user:${user.id}`, now, MAIL_WINDOW_MS) > MAX_MAILS_PER_ACCOUNT) return { tooMany: true };
    if (await store.takeAttempt(`mail:ip:${ip}`.slice(0, 120), now, MAIL_WINDOW_MS) > MAX_MAILS_PER_IP) return { tooMany: true };
    const code = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
    await store.putEmailCode(user.id, purpose, codeHash(user.id, purpose, code), now + CODE_MS, now);
    try { await sendCounted(store, { to: email, ...codeMail({ username: user.username, code, purpose, minutes: CODE_MS / 60000 }) }, now); } catch (err) {
        await store.deleteEmailCodes(user.id, purpose);   // never delivered: it mustn't hold the next one back a minute
        throw err;
    }
    return { sent: true };
}

/** A code given for an account and a purpose: 'ok' (and spent, unless `spend` is false), or 'wrong', 'expired', 'tries'. */
async function checkCode(user, purpose, code, now, { spend = true } = {}) {
    const c = await store.getEmailCode(user.id, purpose);
    if (!c || c.expiresAt <= now) return 'expired';
    const tries = await store.bumpEmailCodeAttempts(c.id);
    if (tries > CODE_TRIES) { await store.expireEmailCode(c.id); return 'tries'; }   // (kept, run out: the next one still waits its minute)
    const given = typeof code === 'string' || typeof code === 'number' ? String(code).replace(/\D/g, '') : '';
    if (given.length !== 6 || !crypto.timingSafeEqual(Buffer.from(codeHash(user.id, purpose, given)), Buffer.from(c.codeHash))) return 'wrong';
    if (spend) await store.deleteEmailCodes(user.id, purpose);
    return 'ok';
}

app.post('/api/register', async (req, res) => {
    if (!requireSecret(res)) return;
    const invalid = validateCredentials(req.body);
    if (invalid) return res.status(400).json({ error: invalid });
    const { username, password } = req.body;
    const email = cleanEmail(req.body.email);
    if (!validEmail(email)) return res.status(400).json({ error: 'An email address is needed: the game sends a code there.' });
    const ip = clientIp(req);

    try {
        // every registration counts, before any work is done
        if (await store.takeAttempt(`register:${ip}`.slice(0, 120), Date.now(), REGISTER_WINDOW_MS) > MAX_REGISTRATIONS) return res.status(429).json(TOO_MANY_ACCOUNTS);
        const hash = await bcrypt.hash(password, 10);
        const pending = { pending: true, username, email: maskEmail(email) };
        const unsent = () => res.status(502).json({ ...pending, error: "The account is made, but its code couldn't be sent: ask for a new one in a moment." });
        let id;
        try { id = await store.createUser(username, hash, email); } catch (err) {
            if (err.code !== '23505' || err.constraint !== 'users_email_lower') throw err;
            // An address that has an account gets the same answer as a new one, as a reset does, so a sign-up never tells
            // whose address has one (the research loop's P-103, November 2026). Its owner hears of the try instead, once a
            // day, and may sign in or reset; no account is made.
            const owner = await store.findUserByEmail(email);
            if (owner && await store.takeAttempt(`taken:user:${owner.id}`, Date.now(), DAY) === 1) {
                try { await sendCounted(store, { to: owner.email || email, ...signUpTakenMail({ username: owner.username }) }); } catch (mailErr) {
                    console.error('sign-up notice failed', mailErr && mailErr.message);
                    return unsent();
                }
            }
            return res.json({ ...pending, message: 'Check your email for the code' });
        }
        // the listing's link the player came by (`src`, kept by the game from its address), counted with the account made:
        // a tag and a count, nothing that ties it to the account (the research loop's P-067, November 2026)
        const src = typeof req.body.src === 'string' && SOURCE_RE.test(req.body.src) ? req.body.src : null;
        if (src) { try { await store.countSignupSource(src); } catch (err) { console.error('sign-up source not counted', err && err.message); } }
        try { await mailCode({ id, username }, email, 'verify', ip, Date.now()); } catch (err) {
            console.error('sign-up mail failed', err && err.message);
            return unsent();
        }
        res.json({ ...pending, message: 'Check your email for the code' });
    } catch (err) {
        if (err.code === '23505') return res.status(400).json({ error: 'Username already exists' });   // (Postgres unique violation: the name)
        console.error('register failed', err);
        res.status(500).json({ error: 'Internal server error' });
    }
});

/** The code from the sign-up mail: the address is confirmed and the account plays (a token, as a login gives). */
app.post('/api/verify', route('verify', async (req, res) => {
    if (!requireSecret(res)) return;
    const { username, code } = req.body || {};
    const user = typeof username === 'string' ? await store.findUserByName(username) : null;
    if (!user || !user.email) return res.status(400).json({ error: CODE_WORDS.wrong });
    if (user.emailVerifiedAt) return res.status(400).json({ error: 'This email is confirmed already: log in.' });
    const now = Date.now();
    const result = await checkCode(user, 'verify', code, now);
    if (result !== 'ok') return res.status(400).json({ error: CODE_WORDS[result] });
    await store.setEmailVerified(user.id, now);
    res.json({ token: signToken(user), message: 'Email confirmed' });
}));

/** Another sign-up code, for an account not confirmed yet. */
app.post('/api/verify/resend', route('resend code', async (req, res) => {
    if (!requireSecret(res)) return;
    const { username } = req.body || {};
    const user = typeof username === 'string' ? await store.findUserByName(username) : null;
    if (!user || !user.email || user.emailVerifiedAt) return res.status(400).json({ error: 'There is no code to send for that account.' });
    let sent;
    try { sent = await mailCode(user, user.email, 'verify', clientIp(req), Date.now()); } catch (err) {
        console.error('resend mail failed', err && err.message);
        return res.status(502).json({ error: "The code couldn't be sent: try again in a moment." });
    }
    if (sent.wait) return res.status(429).json({ error: `A new code can go in ${sent.wait} s.` });
    if (sent.tooMany) return res.status(429).json(TOO_MANY);
    res.json({ sent: true, email: maskEmail(user.email) });
}));

/** A code to set a new password, mailed to the account with this address. The same answer whether one has it or not. */
app.post('/api/password/forgot', route('forgot password', async (req, res) => {
    if (!requireSecret(res)) return;
    const email = cleanEmail((req.body || {}).email);
    if (!validEmail(email)) return res.status(400).json({ error: 'Which email address?' });
    const now = Date.now();
    const ip = clientIp(req);
    if (await store.takeAttempt(`forgot:ip:${ip}`.slice(0, 120), now, MAIL_WINDOW_MS) > MAX_FORGOT_PER_IP) return res.status(429).json(TOO_MANY);
    const user = await store.findUserByEmail(email);
    if (user) { try { await mailCode(user, email, 'reset', ip, now); } catch (err) { console.error('reset mail failed', err && err.message); } }
    res.json({ sent: true, email: maskEmail(email) });
}));

/** The reset code and a new password: set, and the account plays (an unconfirmed address is confirmed: the code reached it). */
app.post('/api/password/reset', route('reset password', async (req, res) => {
    if (!requireSecret(res)) return;
    const { code, password } = req.body || {};
    if (typeof password !== 'string' || password.length < MIN_PASSWORD || Buffer.byteLength(password) > MAX_PASSWORD) {
        return res.status(400).json({ error: `Password must be ${MIN_PASSWORD}-${MAX_PASSWORD} characters.` });
    }
    const weak = weakPassword(password);
    if (weak) return res.status(400).json({ error: weak });
    const email = cleanEmail((req.body || {}).email);
    const user = validEmail(email) ? await store.findUserByEmail(email) : null;
    const now = Date.now();
    const result = user ? await checkCode(user, 'reset', code, now, { spend: false }) : 'wrong';
    if (result !== 'ok') return res.status(400).json({ error: CODE_WORDS[result] });
    // the username itself is said only to one who holds the code (said before it, it would tell whose address this is),
    // and the code still holds for a better password
    const own = weakPassword(password, user.username);
    if (own) return res.status(400).json({ error: own });
    await store.deleteEmailCodes(user.id, 'reset');
    // the new password ends every session made before it (its token version goes up); this device signs in with a fresh one
    const tokenVersion = await store.setPassword(user.id, await bcrypt.hash(password, 10));
    noteVersion(user.id, { username: user.username, tokenVersion });
    if (!user.emailVerifiedAt) await store.setEmailVerified(user.id, now);
    // and the account's own address hears of it, in one line (a mail that can't go doesn't undo the change)
    try { await sendCounted(store, { to: user.email, ...passwordChangedMail({ username: user.username }) }, now); } catch (err) { console.error('password mail failed', err && err.message); }
    res.json({ token: signToken({ ...user, tokenVersion }), message: 'Password changed' });
}));

/** "Sign out everywhere" (Settings): every session of the account ends but this one, which gets a fresh token. */
app.post('/api/account/signout-all', authenticateToken, route('sign out everywhere', async (req, res) => {
    const account = await store.bumpTokenVersion(req.user.id);
    if (!account) return res.sendStatus(401);
    noteVersion(req.user.id, account);
    res.json({ token: signToken({ id: req.user.id, ...account }), message: 'Signed out everywhere else' });
}));

// "Delete my account" (Settings; the research loop's P-070, November 2026), with the password asked again, the tries counted as
// a login's are: everything tied to the account goes at once, its clan passes on or closes, and what it gave the clan stays the
// clan's (closeAccount). Its sessions end with it; other players see it gone from the boards and the clan at their next look.
app.post('/api/account/delete', authenticateToken, route('delete account', async (req, res) => {
    const password = (req.body || {}).password;
    if (typeof password !== 'string' || !password) return res.status(400).json({ error: 'Enter your password.' });
    const now = Date.now();
    if (await store.takeAttempt(`delete:user:${req.user.id}`, now, AUTH_WINDOW_MS) > MAX_NAME_FAILURES) return res.status(429).json(TOO_MANY);
    const user = await store.findUserByName(req.user.username);
    if (!user || user.id !== req.user.id) return res.sendStatus(401);
    if (!await bcrypt.compare(password, user.password_hash)) return res.status(400).json({ error: "That password isn't right." });
    await closeAccount(user, now);
    res.json({ deleted: true });
}));

app.post('/api/login', route('login', async (req, res) => {
    if (!requireSecret(res)) return;
    const { username, password } = req.body || {};
    if (typeof username !== 'string' || typeof password !== 'string') return res.status(400).json({ error: 'Invalid credentials' });
    const now = Date.now();
    const name = username.toLowerCase().slice(0, 64);
    const ip = clientIp(req);
    const keys = { nameIp: `login:name:${name}:${ip}`.slice(0, 120), name: `login:name:${name}`, ip: `login:ip:${ip}`.slice(0, 120) };
    const counts = {};
    for (const [k, key] of Object.entries(keys)) counts[k] = await store.takeAttempt(key, now, AUTH_WINDOW_MS);
    if (counts.nameIp > MAX_NAME_FAILURES || counts.name > MAX_NAME_TOTAL || counts.ip > MAX_IP_FAILURES) return res.status(429).json(TOO_MANY);
    const user = await store.findUserByName(username);
    const validPassword = await bcrypt.compare(password, user ? user.password_hash : DUMMY_HASH);
    if (!user || !validPassword) return res.status(400).json({ error: 'Invalid credentials' });
    // the right password: the tries from here are forgotten, and this one is given back to the others
    await store.clearAuthFailures(keys.nameIp);
    await store.refundAttempt(keys.name);
    await store.refundAttempt(keys.ip);
    // an address not confirmed yet: the code first (409, not 403: a 403 is the game's word for a session gone)
    if (user.email && !user.emailVerifiedAt) {
        return res.status(409).json({ error: 'Confirm your email first: enter the code we sent.', pending: true, username: user.username, email: maskEmail(user.email) });
    }
    res.json({ token: signToken(user), message: 'Login successful' });
}));

// Uploads are never rejected for looking odd (the save is the player's), but impossible numbers are flagged on the account:
// numbers beyond any possible save. Flagged accounts are left out of leaderboards and the clan ranking, and their clan
// attacks are capped. A number that grew faster than play allows, inside the ceilings, goes on a list for the owner instead
// (flag_reviews, mailed each week by api/review.js; the research loop's R1, November 2026): limits set too tight had capped
// 6 of 43 accounts for days on 4 November, unseen. Offline progress happens inside the real time between two uploads, so
// that time is the allowance.
const XP_PER_HOUR_CEILING = 3_000_000;        // far above any skill's real rate, summed over skills
const SLACK_MS = 30 * 60 * 1000;              // clock drift and upload delays
const FLAG_MEMORY_MS = 30 * DAY;
// The check's version, stored with each flag it writes (`check`). Raise it when the check is loosened, so that what it
// flagged and would no longer flag stops counting at once: flags from an older version lapse (on 4 November five were
// cleared by hand after the limits changed). 1 is the check before versions (its flags carry none); 2 lists growth for the
// owner instead of flagging it, with the best stage's ceiling at the save's own (November 2026). A flag the owner adds by
// hand (`"by": "owner"`, README "Flags") lasts its 30 days whatever the version.
const FLAG_CHECK = 2;

function totalXp(state) {
    return Object.values(state.skills || {}).reduce((sum, s) => sum + (Number(s && s.xp) || 0), 0);
}
const num = v => (Number.isFinite(Number(v)) ? Number(v) : 0);
// Tokens one prestige can pay at a stage (BALANCE.prestige in src/core/formulas.js).
const tokensPerRun = stage => Math.pow(Math.max(0, (stage - 5) / 5), 1.5);
// Mirrored from the game, whose ES modules this file can't load before RANKED is built (test/api.test.cjs checks that they
// agree): the deepest stage a save holds (MAX_STAGE in src/core/state.js: a load clamps the best stage there), the game's
// skills (src/data/skills.js) and where a skill's XP stops, twice level 99's (src/systems/progress.js; Combat's past it is
// the War Tree's, counted by its levels in warLevel).
const MAX_STAGE = 10000;
const SKILL_COUNT = 11;
const SKILL_XP_STOP = 2 * 13_034_431;

// Ranked numbers, read from the server's own reading of the save (powerSummary on the migrated save,
// the numbers the boards show; a raw field can't be dressed up): how fast each can honestly grow per
// hour of real time (plus a flat allowance; the best stage by its depth, `honestClimb` in
// src/core/power.js), and a ceiling no save reaches at all, checked on every upload including the first. Growth is measured from each number's highest value so far and when it
// was reached, so restoring a backup and coming forward again is never flagged, and from where the day's window began
// (plausibilityFlags); an account's first upload from when it began to play (firstPeaks).
const RANKED = [
    // (perHour, flat: only without honestClimb; the ceiling the save's own wall, MAX_STAGE. It was 6,000 until November 2026,
    // which the deepest live hero, 460 stages a week then, would have met within weeks, with the medals at 7,500 and 10,000 past it)
    { key: 'bestStage', label: 'best stage', perHour: 60, flat: 30, ceiling: MAX_STAGE, byDepth: true },
    // (`flat`: a full bank of attempts won one after another, data/dungeons.js TITAN_BANK, 8 since R29; test/api.test.cjs checks they agree)
    { key: 'titanKills', label: 'Titans defeated', perHour: 1, flat: 8, ceiling: 20000 },
    { key: 'dungeonClears', label: 'dungeon clears', perHour: 3600, flat: 200, ceiling: 1e8 },
    // (`flat`: a whole skill's XP at once, twice level 99's where it stops: the anvil and the bench pay for a stock of bars in minutes;
    // the ceiling every skill stopped, which counted 13 skills until November 2026, where the game has 11)
    { key: 'totalXp', label: 'total XP', perHour: XP_PER_HOUR_CEILING, flat: SKILL_XP_STOP, ceiling: SKILL_COUNT * SKILL_XP_STOP },
    { key: 'tokens', label: 'prestige tokens', perHour: null, flat: 0, ceiling: 1e12 },   // (a few hundred million after 1,200 simulated hours)
    // Combat's levels past 99, the War Tree's points (src/data/talents.js): a hero at the old cap had 7 at once, and each later
    // level takes longer than the last (hours at the start, weeks by 150); 134 fill the tree
    { key: 'warLevel', label: 'combat levels past 99', perHour: 0.5, flat: 8, ceiling: 200 },
    // Stars come only with an Ascension (data/ascension.js): ten for each tenfold of tokens, all at once, one a day: 90 at the
    // tokens' ceiling (a real hero's 100 million tokens pay 50), so a few years of them at the most for the ceiling
    { key: 'stars', label: 'Stars', perHour: 4, flat: 90, ceiling: 100000 }
];

/**
 * A save's numbers against the check: the reasons they are impossible (`flags`: beyond a ceiling, or at odds with each
 * other, which no save can be), the numbers that grew faster than play allows (`review`: [{ key, reason, value, from,
 * allowed, share }], `share` the growth over its allowance, more than one: listed for the owner, not flagged), and the new
 * highs. Each number may grow from its highest value (`v`, reached `at`) by what play allows in the time since, and also
 * from where the day's window began (`day`): measured from the last upload alone, a burst allowed at each could be chained
 * a minute apart (a made-up save reached stage 6,000 in 22 minutes), but over a day it counts once. A window begins again
 * a day after the last one, from the highest value then. Highs from before the windows begin one at their next upload.
 */
function plausibilityFlags(peaks, metrics, now, plausibleAttackDamage, honestClimb = null) {
    const flags = [];
    const review = [];
    const next = {};
    for (const r of RANKED) {
        const value = num(metrics[r.key]);
        const peak = peaks && peaks[r.key];
        if (value > r.ceiling) { flags.push(`${r.label} beyond any possible save`); if (peak) next[r.key] = peak; continue; }
        const day = peak && peak.day && Number.isFinite(peak.day.v) ? peak.day : null;
        if (peak && Number.isFinite(peak.v)) {
            // Tokens: at most one prestige every 10 minutes, each paying for the best stage reached, times
            // what the save's Stars and medals make a prestige pay (tokenGain, at least 1).
            const perHour = r.perHour ?? 6 * 2 * tokensPerRun(Math.max(10, num(metrics.bestStage))) * Math.max(1, num(metrics.tokenGain));
            const allowed = (from, at) => {
                const hours = (Math.max(0, now - num(at)) + SLACK_MS) / HOUR;
                return r.byDepth && honestClimb ? honestClimb(from, hours) : r.flat + perHour * hours;
            };
            // the worse of the two: from the highest so far, and from where the day's window began
            const over = [peak, day].filter(Boolean).map(base => ({ from: base.v, allowed: allowed(base.v, base.at) }))
                .filter(g => value - g.from > g.allowed).map(g => ({ ...g, share: (value - g.from) / Math.max(g.allowed, 1e-9) }))
                .sort((a, b) => b.share - a.share)[0];
            if (over) review.push({ key: r.key, reason: `${r.label} grew faster than any play could`, value, ...over });
        }
        const high = peak && peak.v >= value ? { v: peak.v, at: peak.at } : { v: value, at: now };
        high.day = day && now - num(day.at) < DAY ? day : { v: high.v, at: now };
        next[r.key] = high;
    }
    if (num(metrics.attackDamage) > plausibleAttackDamage(metrics.bestStage)) flags.push('attack beyond what its best stage allows');
    if (num(metrics.trialTiersBeyondBest) > 0) flags.push('Trial tiers beyond its best stage');
    if (num(metrics.laurelsBeyondWeeks) > 0) flags.push('more laurels than weeks played');
    if (num(metrics.weeklyTrial) > num(metrics.bestStage)) flags.push("the week's Trial past the best stage");
    return { flags, review, peaks: next };
}

/**
 * The highs an account's first upload is measured from: nothing, since it began to play (`startedAt`, when its address
 * was confirmed). A new hero starts from nothing, so a first save that arrives far along was not played here; before,
 * it was checked against the ceilings only, and a made-up save could start at the top of the boards.
 */
const firstPeaks = startedAt => Object.fromEntries(RANKED.map(r => [r.key, { v: 0, at: startedAt, day: { v: 0, at: startedAt } }]));

/** A stored flag that still counts: from the last 30 days, written by this version of the check (or later), or by the owner. */
const standing = (f, now) => !!f && now - num(f.at) < FLAG_MEMORY_MS && (f.by === 'owner' || num(f.check || 1) >= FLAG_CHECK);

function recentlyFlagged(flagsJson, now) {
    try { return JSON.parse(flagsJson || '[]').some(f => standing(f, now)); } catch { return false; }
}

/** When an account's flags stop counting (its latest standing flag's 30 days), or 0: the game tells a flagged player (Settings). */
function flaggedUntil(flagsJson, now) {
    let flags = [];
    try { flags = JSON.parse(flagsJson || '[]'); } catch { flags = []; }
    return Array.isArray(flags) ? Math.max(0, ...flags.filter(f => standing(f, now)).map(f => num(f.at) + FLAG_MEMORY_MS)) : 0;
}

app.post('/api/save', authenticateToken, route('save', async (req, res) => {
    const state = req.body && req.body.state;
    if (!state || typeof state !== 'object' || Array.isArray(state)) return res.status(400).json({ error: 'No state provided' });
    if (!Number.isInteger(state.version) || state.version < 1 || state.version > MAX_SAVE_VERSION) {
        return res.status(400).json({ error: 'Unsupported save version' });
    }
    // The cloud save the game had seen (`base`, its last_saved): an upload made over another device's
    // newer one is refused, and the game asks the player which to keep (src/main.js). A page from before
    // this sends none, and its upload is stored as before.
    const base = Number.isSafeInteger(req.body.base) && req.body.base >= 0 ? req.body.base : null;
    const savedAt = Date.now();
    const current = await store.getSave(req.user.id);
    if (base !== null && current && (current.lastSaved || 0) !== base) return res.status(409).json({ error: 'Another device saved since this game last looked.', lastSaved: current.lastSaved || 0 });
    // The numbers other players see (boards, clan damage) are computed here, once per upload.
    const eng = await engine();
    const previous = parseMetrics(current && current.metrics);
    let metrics = null;
    try { metrics = eng.powerSummary(state, savedAt); } catch (err) { console.error('metrics failed', err); }
    let newFlags = [];
    let grew = [];
    if (metrics) {
        // (an account's first upload, from when it began to play; one from before the addresses were confirmed, as before)
        const startedAt = num(current && current.verifiedAt);
        const peaks = previous ? previous.peaks : startedAt > 0 ? firstPeaks(startedAt) : null;
        const checked = plausibilityFlags(peaks, metrics, savedAt, eng.plausibleAttackDamage, eng.honestClimb);
        newFlags = checked.flags;
        grew = checked.review;
        metrics.peaks = checked.peaks;
    } else if (previous) {
        // a save the server can't read keeps the numbers (and the highs) it had: wiping them let the next
        // forged save skip the growth checks
        metrics = previous;
        newFlags.push('a save the server could not read');
    }
    // The developer switches (every place open, a weekend event forced on) only work on a local host;
    // a save that carries them was not played by the rules the boards compare.
    const settings = state.settings && typeof state.settings === 'object' ? state.settings : {};
    if (settings.devUnlockAll === true || (typeof settings.forceEvent === 'string' && settings.forceEvent)) newFlags.push('developer switches on');
    // the hero's plain attack at its best, day by day this past week: a clan attack is the best of them (and the boss is
    // shown in his figures from it), so it doesn't depend on how far into a run he is, nor on a weak save just before
    // Monday (an Ascension's dip lasts a week). A save flagged for impossible numbers adds nothing to them.
    if (metrics && metrics !== previous) metrics.attackDays = attackDays(previous, newFlags.length ? 0 : metrics.attackDamage, savedAt);
    // when the Unsung and each of its Echoes fell to him (src/data/endboss.js), by how many it made: the upload it first came in, kept for good (a
    // save from before it, restored and then left again, must not move the day); the Cradle's board ranks by it
    if (metrics && metrics !== previous) metrics.felled = felledDays(previous?.felled, newFlags.length ? 0 : num(metrics.unsung), savedAt);
    let flags = [];
    try { flags = JSON.parse((current && current.flags) || '[]'); } catch { flags = []; }
    if (!Array.isArray(flags)) flags = [];
    if (newFlags.length) flags = [...flags, ...newFlags.map(reason => ({ at: savedAt, reason, check: FLAG_CHECK }))].slice(-20);
    const stored = await store.putSave(req.user.id, JSON.stringify(state), savedAt, JSON.stringify(flags), metrics ? JSON.stringify(metrics) : null, base);
    if (!stored) return res.status(409).json({ error: 'Another device saved since this game last looked.' });   // a parallel upload got there first
    // grown faster than play allows, inside the ceilings: on the owner's list for the week (one row a number a day, its worst
    // upload's figures), never a reason to refuse or fail the upload
    for (const g of grew) {
        try { await store.addReview({ userId: req.user.id, day: dayId(savedAt), metric: g.key, value: g.value, from: g.from, allowed: g.allowed, share: g.share, now: savedAt, check: FLAG_CHECK }); }
        catch (err) { console.error('review list failed', err && err.message); }
    }
    // The clan's life (src/data/clanfeed.js, R35): this upload's moments, from the numbers before it and after, in the member's
    // clan; none from an upload flagged for impossible numbers, or one whose numbers the server couldn't read.
    if (metrics && metrics !== previous && previous && !newFlags.length) {
        try {
            const moments = eng.feedMoments(previous, metrics);
            const mine = moments.length ? await store.membershipOf(req.user.id) : null;
            if (mine) await store.addFeed(mine.clanId, req.user.id, savedAt, moments);
        } catch (err) { console.error('clan feed failed', err && err.message); }   // (never at the cost of the upload)
    }
    // "This week" leaderboards and a clan's quests count from where the player stood when the week began: the numbers stored
    // before this upload (the first upload of the week, an empty one say, made the whole week's gain). Kept for a player on the
    // boards or in a clan, where it is used. (Before 30 November 2026 for the boards only: a member off the boards counted
    // nothing in their clan's quests but attacks, and the rehearsal on the live data found it.)
    if (metrics && current && (current.optIn || await store.membershipOf(req.user.id))) await store.putSnapshotIfMissing(req.user.id, isoWeek(savedAt), JSON.stringify(previous || metrics));
    // (`flagged`: this upload was; `flaggedUntil`: until when the account is, which the game tells the player)
    res.json({ success: true, timestamp: savedAt, flagged: newFlags.length > 0, flaggedUntil: flaggedUntil(JSON.stringify(flags), savedAt),
        gifts: await store.unclaimedGiftCount(req.user.id), ...await clanNews(req.user.id, savedAt, state) });
}));

app.get('/api/load', authenticateToken, route('load', async (req, res) => {
    const current = await store.getSave(req.user.id);
    const gifts = await store.unclaimedGiftCount(req.user.id);   // waiting gifts: the game claims them next
    const state = current && current.state ? JSON.parse(current.state) : null;
    // the clan's banner this week (src/data/social.js CLAN_BANNER), its hall, and the hall's gifts the save has yet to give
    const news = await clanNews(req.user.id, Date.now(), state);
    const until = flaggedUntil(current && current.flags, Date.now());   // (the account flagged until then: the game says so)
    // serverNow lets the client measure time away on the server's clock, not its own.
    if (!state) return res.json({ state: null, serverNow: Date.now(), gifts, flaggedUntil: until, ...news });
    res.json({ state, lastSaved: current.lastSaved, serverNow: Date.now(), optIn: current.optIn, gifts, flaggedUntil: until, ...news });
}));

// ---------- clans ----------
// A clan fights one shared boss a week. An attack is a short fight against it in the game
// (CLAN_ATTACK_SECONDS, src/systems/clanfight.js): the page sends only when the player struck, and the
// damage is reckoned here (src/core/power.js clanAttackFromSave) from the hero at his best of the past week
// (bestAttack), never sent by the client. Three attacks come each day and wait, up to six. The boss is the
// clan's, counted in its attacks (the owner, October 2026): level 1 takes CLAN_BOSS.first attacks of an average
// member, each level CLAN_BOSS.growth times the last, its health kept in thousandths of an attack, so no hero is
// too strong for its numbers. An attack counts how the fight went (its damage over the hero's own plain attack at
// his best: 1 for a whole fight without a strike or a potion) times the member's clan power (src/data/social.js
// clanPowerOf: from their best stage against the clan's, the members averaging one), so a deeper hero counts for
// more but never for the whole clan. Until 26 October 2026 an attack counted its damage over the members' average
// attack, sized at each day's first look: heroes a million times apart left one member the whole clan, and a hero
// who grew through the day felled a level in one attack. Each member sees the boss in their own figures (their best
// attack over their power), so their hits take as much of its bar as they count. When it falls it comes back at
// the next UTC midnight as the next level, until Monday brings a new boss: one kill a day. Each kill raises the
// clan's banner (src/data/social.js CLAN_BANNER) for every member until the week ends: that is the whole reward
// (no crate, essence or diamonds since).

const CLAN_NAME_RE = /^[A-Za-z0-9 '_-]{3,32}$/;
const CLAN_TAG_RE = /^[A-Za-z0-9]{2,5}$/;
const MAX_MEMBERS = 20;
const ACTIVE_WITHIN = 7 * DAY;    // a member is in the clan's power (whose stages the others are measured against) only if they played (uploaded) this past week
// An account whose saves showed impossible numbers (recentlyFlagged) deals at most this share of the boss's
// health an attack: a forged save once felled a boss with one attack of the 100T ceiling. Everyone else
// deals what their hero does (a cap of a seventh for all came first, and hid honest players' real damage).
const FLAGGED_ATTACK_SHARE = 0.01;
// A damage figure from a save, as a plain number (deep heroes deal past 10^20: the boss is counted in attacks, not damage).
const safeDamage = v => (Number.isFinite(v) && v > 0 ? v : 0);

const cleanText = (value, max) => String(value || '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, max);

/** A member's stored numbers (computed when they last saved), or null. */
function parseMetrics(json) {
    try { const m = json ? JSON.parse(json) : null; return m && typeof m === 'object' ? m : null; } catch { return null; }
}

// A hero's plain attack at its best, kept for each of the past BEST_DAYS days (UTC) with his stored numbers. A clan
// attack is his best of them (core/power.js clanAttackScale): the camp is packed up at every prestige and grows
// through a run, and the same hero once hit seven times harder at a run's end than after a prestige (the owner,
// October 2026).
const BEST_DAYS = 7;

/** The days' bests to store with a save's numbers: those of the past week, this save's plain attack in today's. */
function attackDays(previous, attack, savedAt) {
    const today = dayNumber(savedAt);
    const days = {};
    const keep = (day, value) => { if (day <= today && today - day < BEST_DAYS && safeDamage(value) > 0) days[day] = Math.max(days[day] || 0, safeDamage(value)); };
    if (previous?.attackDays && typeof previous.attackDays === 'object') for (const [day, value] of Object.entries(previous.attackDays)) keep(Number(day), value);
    else if (previous?.attackPeak) keep(dayNumber(num(previous.attackPeak.at)), previous.attackPeak.v);   // numbers stored before: their one high
    keep(today, attack);
    return days;
}

/** A hero's best plain attack of the past week, from his stored numbers (his plain attack now, if none was kept). */
function bestAttack(metrics, now) {
    const today = dayNumber(now);
    let best = safeDamage(metrics?.attackDamage);
    if (metrics?.attackDays && typeof metrics.attackDays === 'object') {
        for (const [day, value] of Object.entries(metrics.attackDays)) if (today - Number(day) < BEST_DAYS) best = Math.max(best, safeDamage(value));
    } else if (metrics?.attackPeak && now - num(metrics.attackPeak.at) < BEST_DAYS * DAY) best = Math.max(best, safeDamage(metrics.attackPeak.v));
    return best;
}

/**
 * Whole days since a member last played (uploaded), which their clan is shown (the research loop's P-009, November 2026): days
 * and no finer, so clanmates can tell who still plays but not when anyone does. null: no upload yet.
 */
const seenDays = (lastSaved, now) => (lastSaved > 0 ? Math.max(0, Math.floor((now - lastSaved) / DAY)) : null);

/** The week's board: each member's share of what the clan dealt (in its attacks), highest first. */
function boardOf(rows) {
    const total = rows.reduce((sum, r) => sum + Math.max(0, r.damage), 0);
    return rows.map(r => ({ ...r, share: total > 0 ? Math.max(0, r.damage) / total : 0 })).sort((a, b) => b.damage - a.damage);
}

/**
 * A member's clan power (src/data/social.js clanPowerOf) at best stage `stage`, among the members who count now
 * (`members` from store.clanMembers): the flagged don't, nor those who haven't played this past week.
 */
async function powerIn(members, stage, now) {
    const { clanPowerOf } = await engine();
    const counted = members.filter(m => !recentlyFlagged(m.flags, now) && now - (m.lastSaved || 0) < ACTIVE_WITHIN);
    return clanPowerOf(num(stage), counted.map(m => num(parseMetrics(m.metrics)?.bestStage)));
}

/** Thousandths of an attack as damage in a member's figures (`unit`: their best attack over their clan power), for the screen. */
const asDamage = (milli, unit) => (unit > 0 ? (milli / 1000) * unit : milli);

/** Levels of the week's boss the clan has felled (its banner: src/data/social.js CLAN_BANNER). */
const killsOf = (boss, levels) => (boss ? Math.min(levels, (boss.level || 1) - 1 + (boss.killedAt > 0 ? 1 : 0)) : 0);

/**
 * The player's clan, if it still exists: a member left in a clan deleted under them (its last member
 * left as they joined) is taken out of it, so they can make or join another.
 */
async function clanOf(userId) {
    const membership = await store.membershipOf(userId);
    if (!membership) return null;
    const clan = await store.getClan(membership.clanId);
    if (clan) return { membership, clan };
    await store.removeMember(userId);
    return null;
}
const validId = id => Number.isInteger(id) && id > 0 && id < 2 ** 31;   // a Postgres integer (a bigger one was a 500)

/** This week's boss of a clan: made the first time it is looked at, moved to its next level the day after a kill. */
async function currentBoss(clanId, now) {
    const week = isoWeek(now);
    const { clanBossHealth } = await engine();
    let boss = await store.getBoss(clanId, week);
    if (!boss) boss = await store.createBoss(clanId, week, clanBossHealth(1));
    // Felled on an earlier day of this week: it is back as the next level (the store moves it once, whoever asks
    // at the same time; the kill's mark, which once waited for its rewards, is set first).
    if (boss.killedAt > 0 && dayNumber(now) > dayNumber(boss.killedAt)) {
        if (!boss.killPaid) await store.markKillPaid(clanId, week);
        await store.nextLevel(clanId, week, boss.level, boss.killedAt, clanBossHealth(boss.level + 1));
        boss = await store.getBoss(clanId, week);
    }
    // A boss of its level's size before that changed (CLAN_BOSS.first was 30 until attacks counted the clan power,
    // 26 October 2026) keeps the same share of its health left, its attacks this week scaled with it, so the board's
    // shares and the bar agree (once, whoever asks first).
    const size = clanBossHealth(boss.level);
    if (boss.maxHp > 0 && boss.maxHp !== size) {
        await store.rescaleBoss(clanId, week, boss.maxHp, size);
        boss = await store.getBoss(clanId, week);
    }
    return boss;
}

/**
 * What every save and load says of the player's clan: its banner this week ({ week, kills }) and its hall (hallOf), both
 * null outside a clan, and the hall's gifts the save `state` has yet to take from its bank (`hallGifts`: the game takes them).
 */
async function clanNews(userId, now, state) {
    const mine = await clanOf(userId);
    const hallGifts = await store.giftsAfter(userId, giftsTaken(state));
    if (!mine) return { banner: null, hall: null, hallGifts };
    const week = isoWeek(now);
    const { CLAN_BOSS } = await engine();
    return { banner: bannerOf(mine.clan, mine.membership, killsOf(await store.getBoss(mine.clan.id, week), CLAN_BOSS.levels), now), hall: await hallOf(mine.clan, userId, now), hallGifts };
}

// A newcomer's banner from the next week (R35, the research loop's P-015): a member who joined an older clan this week flies its
// banner (CLAN_BANNER) from the next Monday, so nobody joins a strong clan for its banner; a clan's first week flies it for
// everyone in it, its founder first. Only memberships begun from `from` on: none lost a banner they flew when it began. `from` is
// just after the release (Landing 5, 1 December 2026): a member who joined before it flies the banner as before.
const BANNER_RULES = { from: Date.UTC(2026, 11, 2) };
const newcomer = (clan, membership, now) => membership.joinedAt >= Math.max(weekStartOf(now), BANNER_RULES.from) && (Number(clan.createdAt) || 0) < weekStartOf(now);
/** The banner a member flies this week: the clan's levels felled, none for a newcomer until the next week. */
const bannerOf = (clan, membership, kills, now) => ({ week: isoWeek(now), kills: newcomer(clan, membership, now) ? 0 : kills });

/** Who takes a clan on (`members` from store.clanMembers, the longest-serving first): the first who played this past week and isn't flagged, or null. */
const heirOf = (members, now, leaving = null) => members.find(m => m.userId !== leaving && now - (m.lastSaved || 0) < ACTIVE_WITHIN && !recentlyFlagged(m.flags, now)) || null;

/**
 * An owner away LEADER_AWAY_DAYS (src/data/social.js) hands the clan to the longest-serving member who plays (the research loop's P-009, November
 * 2026: an absent owner stayed for good, with the only hand on its words, its banner and who is in it). Settled when a member
 * looks at the clan, once however many look at the same time; with nobody playing it waits. Away is since the owner's last
 * upload, or since they joined (one who has just started a clan hasn't uploaded yet). Returns the clan as it is now.
 */
async function handOverIfAway(clan, members, now) {
    const heir = await dueHeir(clan, members, now);
    if (!heir) return clan;
    await store.passClan(clan.id, clan.ownerId, heir.userId);
    return (await store.getClan(clan.id)) || clan;
}
/** Who an away owner's clan is due to pass to now, or null: its owner is here, or nobody plays. */
async function dueHeir(clan, members, now) {
    const { LEADER_AWAY_DAYS } = await engine();
    const owner = members.find(m => m.userId === clan.ownerId);
    if (owner && now - Math.max(owner.lastSaved || 0, owner.joinedAt || 0) < LEADER_AWAY_DAYS * DAY) return null;
    return heirOf(members, now, clan.ownerId);
}

// ---------- the clan hall ----------
// The clan builds a hall together from what its members make (the owner, 27 October 2026; src/data/clanhall.js): six rooms
// of five levels, each level a small bonus to skilling or supplies for every member while they stay. A gift counts in work
// (the seconds its things take to make), at most HALL.weeklyHours of it a member a week, whatever the clan. The things come
// out of the bank of the save stored here (the game uploads before it gives). Each player's gifts are numbered (`seq`), and a
// save says how many of them its bank has given (state.clanHall.lastGift): the others are taken from that bank here, so a
// thing is never given twice, and every save, load and gift answer hands them to the game to take from its own (`hallGifts`).
// Nothing decays; a member who leaves leaves their gifts behind.

const TENTHS = 10;   // work is kept in tenths of a second (a runite bar is 15.8 s)

/** How many of the player's hall gifts a save's bank has given (state.clanHall.lastGift, or its copy in `meta` an older page keeps). */
const giftsTaken = state => {
    const n = Math.max(...[state?.clanHall?.lastGift, state?.meta?.hallGift].map(v => (Number.isSafeInteger(Number(v)) && Number(v) > 0 ? Number(v) : 0)));
    return Math.min(n, 2 ** 31 - 1);
};

/** The clan's banner as its owner set it, if the hall's stage has it (the first colour and emblem otherwise). */
function heraldry(eng, clan, stage) {
    const pick = (list, id) => (list.find(x => x.id === id && x.stage <= stage) || list[0]).id;
    return { colour: pick(eng.BANNER_COLOURS, clan.colour), emblem: pick(eng.BANNER_EMBLEMS, clan.emblem) };
}

/**
 * A clan's hall as the player sees it: each room's work (seconds), its stage, its banner, what the player gave (this week to
 * any clan, and to this one in all) and the week's allowance, and whether they wear its cloak.
 */
async function hallOf(clan, userId, now) {
    const eng = await engine();
    const [work, mine] = await Promise.all([store.hallRooms(clan.id), store.giftTotals(userId, clan.id, isoWeek(now))]);
    const rooms = Object.fromEntries(eng.HALL_ROOMS.map(r => [r.id, (work[r.id] || 0) / TENTHS]));
    const level = eng.hallLevels(rooms);
    const stage = eng.hallStage(level);
    return {
        clan: clan.id, rooms, level, stage, ...heraldry(eng, clan, stage),
        given: { week: mine.week / TENTHS, total: mine.clan / TENTHS }, weekly: eng.WEEKLY_SECONDS, endsInMs: msToWeekEnd(now),
        cloak: stage >= eng.CLOAK_STAGE && mine.clan >= eng.HALL.cloakHours * 3600 * TENTHS
    };
}

/** What the members gave the hall (`members` from store.clanMembers): each one's work this week and in all, each room's builders. */
async function hallBuildersOf(clanId, members, now) {
    const rows = await store.hallBuilders(clanId, isoWeek(now));
    const name = id => members.find(m => m.userId === id)?.username || null;
    const byMember = new Map();
    for (const r of rows) {
        const m = byMember.get(r.userId) || { week: 0, total: 0 };
        byMember.set(r.userId, { week: m.week + r.week / TENTHS, total: m.total + r.total / TENTHS });
    }
    const { HALL_ROOMS } = await engine();
    // each room's three who gave it most, members and those who have left alike (by name while they are members)
    const builders = Object.fromEntries(HALL_ROOMS.map(room => [room.id, rows.filter(r => r.room === room.id && name(r.userId)).sort((a, b) => b.total - a.total).slice(0, 3)
        .map(r => ({ username: name(r.userId), work: r.total / TENTHS }))]));
    return { byMember, builders };
}

// ---------- clan quests (src/data/clanquests.js, R26) ----------

/**
 * A clan's quests in the week that begins at `start` (ms, Monday 00:00 UTC), and their thirds paid: the members counted are
 * those in the clan when the week began (`members`: store.clanMembers); each one's part is what grew from their first upload
 * of the week to their first of the next or, while it runs, their latest, and their clan boss attacks in it. The thirds
 * reached and not yet paid go to the hall's room furthest behind, once each (store.payQuest). Returns { week, board, paid }.
 */
// The first week of clan quests: R26 went live in the ISO week of Monday 30 November 2026 (the owner's "right after its test",
// 29 November). A week before it is neither shown nor paid, so the week before the release isn't paid backwards. (Move it if
// the release slips past Sunday 6 December; the tests move it to the start of their own calendar.)
const QUEST_RULES = { from: Date.UTC(2026, 10, 30) };

async function questsOf(clan, members, start) {
    const eng = await engine();
    const week = isoWeek(start);
    const counted = members.filter(m => m.joinedAt < start);
    const ids = counted.map(m => m.userId);
    const [first, next, attacks, paid] = await Promise.all([store.snapshotsOf(ids, week), store.snapshotsOf(ids, isoWeek(start + 7 * DAY)),
        store.attacksByMember(clan.id, week), store.questsPaid(clan.id, week)]);
    const rows = counted.map(m => {
        const from = first[m.userId] ? parseMetrics(first[m.userId]) : null;
        const to = next[m.userId] ? parseMetrics(next[m.userId]) : parseMetrics(m.metrics);
        return { userId: m.userId, active: !!from, amounts: eng.questAmounts(from, to, attacks[m.userId] || 0) };
    });
    const board = eng.questBoard(rows);
    const cap = eng.ROOM_SECONDS * TENTHS;
    for (const q of board) {
        const was = paid[q.id] || 0;
        if (q.steps <= was) continue;
        const work = await store.hallRooms(clan.id);
        // the room furthest behind (the first in the hall's order among the least built), while one still takes work
        const room = eng.HALL_ROOMS.map(r => ({ id: r.id, given: work[r.id] || 0 })).sort((x, y) => x.given - y.given)[0];
        const add = (q.steps - was) * eng.QUEST_STEP_WORK * TENTHS;
        if (await store.payQuest({ clanId: clan.id, week, quest: q.id, was, steps: q.steps, room: room.id, work: room.given < cap ? add : 0, cap })) paid[q.id] = q.steps;
    }
    return { week, board, paid };
}

// A gift: { room, resource, qty }. The quantity is cut to what the stored bank holds (less the gifts it has yet to give), to
// the week's work left and to what the room still takes (each by its last thing, which may go a little over); its answer is
// the gift, the hall, and the gifts to take.
app.post('/api/clan/hall/give', authenticateToken, route('hall gift', async (req, res) => {
    const now = Date.now();
    const eng = await engine();
    const mine = await clanOf(req.user.id);
    if (!mine) return res.status(400).json({ error: 'You are not in a clan.' });
    const body = req.body || {};
    const room = eng.hallRoom(String(body.room || ''));
    const resource = String(body.resource || '');
    if (!room) return res.status(400).json({ error: 'No such room.' });
    if (!eng.roomTakes(room, resource)) return res.status(400).json({ error: `The ${room.name} doesn't take that.` });
    const wanted = Number(body.qty);
    if (!Number.isSafeInteger(wanted) || wanted < 1) return res.status(400).json({ error: 'Give one or more.' });
    const worth = Math.round(eng.giftWorth(resource) * TENTHS);
    const week = isoWeek(now);
    const cap = eng.ROOM_SECONDS * TENTHS;
    for (let tries = 0; ; tries++) {
        const [save, totals, work] = await Promise.all([store.getSave(req.user.id), store.giftTotals(req.user.id, mine.clan.id, week), store.hallRooms(mine.clan.id)]);
        let state = null;
        try { state = save && save.state ? JSON.parse(save.state) : null; } catch { state = null; }
        const owed = (await store.giftsAfter(req.user.id, giftsTaken(state))).filter(g => g.resource === resource).reduce((t, g) => t + g.qty, 0);
        const held = Math.max(0, Math.floor(num(state?.resources?.[resource])) - owed);
        const roomLeft = cap - (work[room.id] || 0);
        const weekLeft = eng.WEEKLY_SECONDS * TENTHS - totals.week;
        if (roomLeft <= 0) return res.status(400).json({ error: `The ${room.name} is finished.` });
        if (held < 1) return res.status(400).json({ error: 'Your saved bank has none of that.' });
        if (weekLeft <= 0) return res.status(400).json({ error: `This week's ${eng.HALL.weeklyHours} hours of work are given: more on Monday.` });
        // the week's last gift may run past its hours by less than one of its things, as a room's last level does: no
        // scraps of a week are left that nothing fits (the owner's first gift left 9 seconds, and every slider grey)
        const qty = Math.min(wanted, held, Math.ceil(weekLeft / worth), Math.ceil(roomLeft / worth));
        const seq = totals.last + 1;
        try {
            await store.addGift({ userId: req.user.id, seq, clanId: mine.clan.id, week, room: room.id, resource, qty, work: qty * worth, now, cap });
        } catch (err) {
            if (err.code === '23505' && err.constraint === 'clan_gifts_seq' && tries < 5) continue;   // a gift sent at the same time took its number: look again
            throw err;
        }
        return res.json({ gift: { seq, room: room.id, resource, qty, work: qty * worth / TENTHS }, hall: await hallOf(mine.clan, req.user.id, now), hallGifts: await store.giftsAfter(req.user.id, giftsTaken(state)) });
    }
}));

// The clan's owner picks its banner's colour and emblem, from those its hall's stage has.
app.post('/api/clan/banner', authenticateToken, route('clan banner', async (req, res) => {
    const now = Date.now();
    const mine = await clanOf(req.user.id);
    if (!mine) return res.status(400).json({ error: 'You are not in a clan.' });
    if (mine.clan.ownerId !== req.user.id) return res.status(409).json({ error: 'Only the clan owner can change the banner.' });   // 409: see the kick
    const eng = await engine();
    const body = req.body || {};
    const colour = eng.BANNER_COLOURS.find(c => c.id === body.colour);
    const emblem = eng.BANNER_EMBLEMS.find(e => e.id === body.emblem);
    if (!colour || !emblem) return res.status(400).json({ error: 'No such colour or emblem.' });
    const { stage } = await hallOf(mine.clan, req.user.id, now);
    if (colour.stage > stage || emblem.stage > stage) return res.status(400).json({ error: `That one comes with the ${eng.HALL_STAGES[Math.max(colour.stage, emblem.stage)].name}.` });
    await store.setClanBanner(mine.clan.id, colour.id, emblem.id);
    res.json({ hall: await hallOf({ ...mine.clan, colour: colour.id, emblem: emblem.id }, req.user.id, now) });
}));

/** A clan losing its owner passes to the longest-serving member who plays (of all, if none does); the last one out closes it. */
async function passOnClan(clanId, ownerLeft, now) {
    const rest = await store.clanMembers(clanId);
    if (!rest.length) await store.deleteClan(clanId);
    else if (ownerLeft) await store.setClanOwner(clanId, (heirOf(rest, now) || rest[0]).userId);
}

/**
 * An account closes for good (`user`: { id, username }): it leaves its clan as anyone would, which passes on or closes, then
 * every row tied to it goes (store.deleteAccount), with its deepest Hydra fight of the week kept for its clan unless it is flagged.
 */
async function closeAccount(user, now) {
    const mine = await clanOf(user.id);
    if (mine) {
        await store.removeMember(user.id);
        await passOnClan(mine.membership.clanId, mine.clan.ownerId === user.id, now);
    }
    for (const clanId of await store.clansOwnedBy(user.id)) await passOnClan(clanId, true, now);   // (one it owns without being in it: an old mishap)
    const save = await store.getSave(user.id);
    const closed = await store.deleteAccount(user.id, user.username, { keepDepths: !recentlyFlagged(save && save.flags, now), fromWeek: isoWeek(now - 7 * DAY) });
    namesSeen.delete(user.id);   // its tokens are refused from now on (the next look finds no account)
    boardCache.clear();
    rankingCache = null;
    return closed;
}

// ---------- the week's clan ranking ----------
// Clans are put in divisions by the levels of the week's boss they felled (src/data/social.js CLAN_DIVISIONS) and ranked
// inside each by the Endless Hydra (ENDLESS), an eighth boss with no end to its health, awake for every clan from
// Saturday 00:00 UTC to the Monday reset (the owner, October 2026). Each member who was in the clan when the week began
// has ENDLESS.attacks fights at it, reckoned here from the stored hero like any clan attack (clanAttackFromSave), and
// their deepest counts (endlessDepth: how many levels deep the hit reaches). A clan's score is its best ENDLESS.counted
// members' depths together; accounts flagged for impossible numbers are left out. A finished week's standings are kept
// once (clan_rankings), and its top three of each division wear a crown through the next week.
// From CLAN_TABLE.from (data/social.js) a week is ranked as one table, and the crowns are its top three. That is decided by
// the week's own id, and a week's kept rows say which it was (`place`), so nothing already played or kept is rewritten. The
// answers keep every field of the divisions, worked out as ever, for pages still running the older game.

const RANKING_CACHE_MS = 60 * 1000;
let rankingCache = null;   // this week's standings, worked out at most once a minute (an Endless attack or a kill clears it)
const crownCache = new Map();   // a finished week's crowns: { clanId → { crown, crowned } } (crownsFor)

/** Monday 00:00 UTC of the week holding `ms`. */
const weekStartOf = ms => ms + msToWeekEnd(ms) - 7 * DAY;
/** Is the Endless Hydra awake (from `opensOnDay` days into the ISO week, Saturday, to the Monday reset)? */
const endlessOpen = (ms, opensOnDay) => ms >= weekStartOf(ms) + opensOnDay * DAY;
/** Time until it wakes this week (0 while it is awake). */
const msToEndlessOpen = (ms, opensOnDay) => Math.max(0, weekStartOf(ms) + opensOnDay * DAY - ms);

/** A week's standings: every clan that felled a level or fought the Endless Hydra, division by division, best score first, and the one table if the week has one. */
async function computeRanking(week, now) {
    const { CLAN_BOSS, CLAN_DIVISIONS, divisionOf, clanDepthScore, rankedAsTable, clanTable } = await engine();
    const [bosses, hits, clans] = await Promise.all([store.weekBosses(week), store.endlessWeek(week), store.allClans()]);
    const names = new Map(clans.map(c => [c.id, c]));
    const byClan = new Map();
    const entry = clanId => { if (!byClan.has(clanId)) byClan.set(clanId, { clanId, kills: 0, depths: [] }); return byClan.get(clanId); };
    for (const boss of bosses) { const kills = killsOf(boss, CLAN_BOSS.levels); if (kills > 0) entry(boss.clanId).kills = kills; }
    for (const hit of hits) if (hit.depth > 0 && !recentlyFlagged(hit.flags, now)) entry(hit.clanId).depths.push(hit.depth);
    const rows = [...byClan.values()].filter(e => names.has(e.clanId)).map(e => {
        const { name, tag } = names.get(e.clanId);
        return { clanId: e.clanId, name, tag, kills: e.kills, division: divisionOf(e.kills).id, ...clanDepthScore(e.depths) };
    });
    const order = (a, b) => b.score - a.score || b.kills - a.kills || a.name.localeCompare(b.name);
    const table = rankedAsTable(week) ? clanTable(rows) : null;
    const placeOf = new Map((table || []).map(r => [r.clanId, r.place]));
    return { week, table, divisions: CLAN_DIVISIONS.map(d => ({ id: d.id, name: d.name, clans: rows.filter(r => r.division === d.id).sort(order).map((r, i) => ({ ...r, rank: i + 1, place: placeOf.get(r.clanId) || 0 })) })) };
}

/** This week's standings, as of at most a minute ago. */
async function liveRanking(week, now) {
    if (rankingCache && rankingCache.week === week && now - rankingCache.at < RANKING_CACHE_MS && now >= rankingCache.at) return rankingCache.value;
    const value = await computeRanking(week, now);
    rankingCache = { week, at: now, value };
    return value;
}

/** A finished week's standings, as they were kept (worked out and kept by the first to ask after it ended). */
async function settledRanking(week, now) {
    let rows = await store.getRanking(week);
    if (!rows.length && week < isoWeek(now)) {
        const done = await computeRanking(week, now);
        const all = done.divisions.flatMap(d => d.clans);
        if (all.length) { await store.putRanking(week, all); rows = await store.getRanking(week); }
    }
    return rows;
}

/**
 * Last week's crowns, by clan: { crown, crowned }. `crowned` is the one the clan wears: its place in the week's one table if the
 * week had one, else in its division. `crown` is always the top three of each division, for pages running the older game.
 */
async function crownsFor(now) {
    const week = isoWeek(now - 7 * DAY);
    if (crownCache.has(week)) return crownCache.get(week);
    const rows = await settledRanking(week, now);
    const table = rows.some(r => r.place > 0);
    const crowns = new Map();
    for (const r of rows) {
        const crown = r.rank <= 3 ? { division: r.division, rank: r.rank, week } : null;
        const crowned = table ? (r.place > 0 && r.place <= 3 ? { rank: r.place, week } : null) : crown;
        if (crown || crowned) crowns.set(r.clanId, { crown, crowned });
    }
    if (crowns.size) crownCache.set(week, crowns);   // (kept: a finished week's standings never move)
    return crowns;
}

/** A clan's place this week: its division, rank among how many, score and the members counted in it; in a week of one table, `table`: its place there. */
async function standingOf(ranking, clanId, kills) {
    const { divisionOf } = await engine();
    const table = ranking.table ? { table: { rank: ranking.table.find(c => c.clanId === clanId)?.place || 0, of: ranking.table.length } } : {};
    for (const d of ranking.divisions) {
        const row = d.clans.find(c => c.clanId === clanId);
        if (row) return { division: d.id, divisionName: d.name, rank: row.rank, of: d.clans.length, score: row.score, counted: row.counted, kills: row.kills, ...table };
    }
    const d = divisionOf(kills);
    return { division: d.id, divisionName: d.name, rank: 0, of: ranking.divisions.find(x => x.id === d.id)?.clans.length || 0, score: 0, counted: 0, kills, ...table };
}

// The clans to find: by name or tag, those whose members play first (`active`: who uploaded this past week, as a clan's
// power counts them), then the biggest.
app.get('/api/clans', authenticateToken, route('clans', async (req, res) => {
    const search = cleanText(req.query.search, 32);
    const now = Date.now();
    const crowns = await crownsFor(now);
    const { hallStage, hallLevels } = await engine();
    // each clan's level: its hall's room levels added up (R26, the research loop's P-034), and the hall's stage they make
    res.json({ clans: (await store.listClans(search, 50, now - ACTIVE_WITHIN)).map(({ hall, ...c }) => { const level = hallLevels(Object.fromEntries(Object.entries(hall).map(([room, work]) => [room, work / TENTHS]))); return { ...c, crown: crowns.get(c.id)?.crown || null, crowned: crowns.get(c.id)?.crowned || null, level, stage: hallStage(level) }; }), maxMembers: MAX_MEMBERS });
}));

app.get('/api/clans/ranking', authenticateToken, route('clan ranking', async (req, res) => {
    const now = Date.now();
    const week = isoWeek(now);
    const { ENDLESS, CLAN_DIVISIONS } = await engine();
    const mine = await clanOf(req.user.id);
    const clanId = mine ? mine.clan.id : 0;
    const live = await liveRanking(week, now);
    const lastWeek = isoWeek(now - 7 * DAY);
    const last = await settledRanking(lastWeek, now);
    const lastTable = last.some(r => r.place > 0) ? last.filter(r => r.place > 0 && r.place <= 3).sort((a, b) => a.place - b.place) : null;
    res.json({
        week, endsInMs: msToWeekEnd(now),
        endless: { open: endlessOpen(now, ENDLESS.opensOnDay), opensInMs: msToEndlessOpen(now, ENDLESS.opensOnDay) },
        // a week of one table (data/social.js CLAN_TABLE): its clans in order. `divisions` and `last.divisions` stay for older pages.
        ...(live.table ? { table: live.table.slice(0, 50).map(c => ({ rank: c.place, name: c.name, tag: c.tag, kills: c.kills, score: c.score, counted: c.counted, you: c.clanId === clanId })) } : {}),
        divisions: live.divisions.map(d => ({ id: d.id, name: d.name, clans: d.clans.slice(0, 50).map(c => ({ rank: c.rank, name: c.name, tag: c.tag, kills: c.kills, score: c.score, counted: c.counted, you: c.clanId === clanId })) })),
        last: { week: lastWeek, divisions: CLAN_DIVISIONS.map(d => ({ id: d.id, name: d.name, clans: last.filter(r => r.division === d.id && r.rank <= 3).sort((a, b) => a.rank - b.rank).map(r => ({ rank: r.rank, name: r.name, tag: r.tag, kills: r.kills, score: r.score, you: r.clanId === clanId })) })).filter(d => d.clans.length),
            ...(lastTable ? { table: lastTable.map(r => ({ rank: r.place, name: r.name, tag: r.tag, kills: r.kills, score: r.score, you: r.clanId === clanId })) } : {}) }
    });
}));

app.post('/api/clans', authenticateToken, route('create clan', async (req, res) => {
    const body = req.body || {};
    const name = cleanText(body.name, 32);
    const tag = cleanText(body.tag, 5).toUpperCase();
    if (!CLAN_NAME_RE.test(name)) return res.status(400).json({ error: 'Clan names are 3-32 letters, numbers, spaces, \' _ or -.' });
    if (!CLAN_TAG_RE.test(tag)) return res.status(400).json({ error: 'Tags are 2-5 letters or numbers.' });
    const description = cleanText(body.description, 200);
    const lookingFor = cleanText(body.lookingFor, 100);
    const { clanWordsOk, CLAN_WORDS_REFUSED } = await engine();
    if (!clanWordsOk(description) || !clanWordsOk(lookingFor)) return res.status(400).json({ error: CLAN_WORDS_REFUSED });
    if (await clanOf(req.user.id)) return res.status(400).json({ error: 'Leave your clan first.' });
    const now = Date.now();
    let clanId;
    try {
        clanId = await store.createClan({ name, tag, description, lookingFor, ownerId: req.user.id, now });
    } catch (err) {
        if (err.code === '23505') return res.status(400).json({ error: 'That clan name is taken.' });
        throw err;
    }
    try {
        await store.addMember(clanId, req.user.id, now, MAX_MEMBERS);
    } catch (err) {
        await store.deleteClan(clanId); // a parallel request put this player in another clan: no empty clans
        if (err.code === '23505') return res.status(400).json({ error: 'Leave your clan first.' });
        throw err;
    }
    res.json({ clanId });
}));

app.post('/api/clans/join', authenticateToken, route('join clan', async (req, res) => {
    const clanId = parseInt((req.body || {}).clanId, 10);
    const clan = validId(clanId) ? await store.getClan(clanId) : null;
    if (!clan) return res.status(404).json({ error: 'No such clan.' });
    if (await clanOf(req.user.id)) return res.status(400).json({ error: 'Leave your clan first.' });
    let joined;
    try { joined = await store.addMember(clanId, req.user.id, Date.now(), MAX_MEMBERS); } catch (err) {
        if (err.code === '23505') return res.status(400).json({ error: 'Leave your clan first.' });
        throw err;
    }
    if (!joined) return res.status(400).json({ error: 'That clan is full.' });
    // its last member may have left it as this one joined: then it is gone, and so is the membership
    if (!(await store.getClan(clanId))) { await store.removeMember(req.user.id); return res.status(404).json({ error: 'No such clan.' }); }
    res.json({ clanId });
}));

// The owner can remove a member (a griefer, or someone long gone). Their damage stays on the board.
app.post('/api/clan/kick', authenticateToken, route('kick', async (req, res) => {
    const mine = await clanOf(req.user.id);
    if (!mine) return res.status(400).json({ error: 'You are not in a clan.' });
    const { membership, clan } = mine;
    // 409, not 403: the client reads 401 and 403 as a lost session and would log the player out.
    if (clan.ownerId !== req.user.id) return res.status(409).json({ error: 'Only the clan owner can remove members.' });
    const username = String((req.body || {}).username || '');
    const target = (await store.clanMembers(membership.clanId)).find(m => m.username === username);
    if (!target) return res.status(404).json({ error: 'No such member.' });
    if (target.userId === req.user.id) return res.status(400).json({ error: 'Leave the clan instead.' });
    await store.removeMember(target.userId);
    res.json({ removed: username });
}));

// The owner changes the clan's words (the research loop's P-113, November 2026: one who took a clan over kept its founder's
// for good). Its name and tag stay as they were made.
app.post('/api/clan/words', authenticateToken, route('clan words', async (req, res) => {
    const mine = await clanOf(req.user.id);
    if (!mine) return res.status(400).json({ error: 'You are not in a clan.' });
    if (mine.clan.ownerId !== req.user.id) return res.status(409).json({ error: "Only the clan owner can change the clan's words." });   // 409: see the kick
    const body = req.body || {};   // (a line not sent stays as it is)
    const description = body.description === undefined ? mine.clan.description : cleanText(body.description, 200);
    const lookingFor = body.lookingFor === undefined ? mine.clan.lookingFor : cleanText(body.lookingFor, 100);
    const { clanWordsOk, CLAN_WORDS_REFUSED } = await engine();
    if (!clanWordsOk(description) || !clanWordsOk(lookingFor)) return res.status(400).json({ error: CLAN_WORDS_REFUSED });
    await store.setClanWords(mine.clan.id, description, lookingFor);
    res.json({ description, lookingFor });
}));

app.post('/api/clans/leave', authenticateToken, route('leave clan', async (req, res) => {
    const mine = await clanOf(req.user.id);
    if (!mine) return res.status(400).json({ error: 'You are not in a clan.' });
    const { membership, clan } = mine;
    await store.removeMember(req.user.id);
    const rest = await store.clanMembers(membership.clanId);
    if (!rest.length) await store.deleteClan(membership.clanId);
    else if (clan.ownerId === req.user.id) await store.setClanOwner(membership.clanId, (heirOf(rest, Date.now()) || rest[0]).userId);   // the longest-serving member who plays (of all, if none does)
    res.json({ left: true });
}));

app.get('/api/clan', authenticateToken, route('clan', async (req, res) => {
    const now = Date.now();
    const mine = await clanOf(req.user.id);
    if (!mine) return res.json({ clan: null });
    const { membership } = mine;
    const clanId = mine.clan.id;
    const [rawMembers, boss] = await Promise.all([store.clanMembers(clanId), currentBoss(clanId, now)]);
    const clan = await handOverIfAway(mine.clan, rawMembers, now);
    const members = rawMembers.map(m => ({ ...m, power: parseMetrics(m.metrics) }));
    const board = boardOf(await store.weeklyDamage(clanId, boss.week));
    const { CLAN_ATTACKS_PER_DAY: perDay, CLAN_ATTACK_BANK: bank, CLAN_ATTACK_SECONDS: seconds, CLAN_BOSS, ENDLESS, clanAttackScale } = await engine();
    const me = members.find(m => m.userId === req.user.id);
    // the boss in the player's own figures: their best attack over their clan power
    const unit = me ? bestAttack(me.power, now) / await powerIn(rawMembers, me.power?.bestStage, now) : 0;
    const kills = killsOf(boss, CLAN_BOSS.levels);
    const attacksLeft = await store.chargesNow(req.user.id, dayNumber(now), perDay, bank);
    const lastHit = boss.lastHitUser ? members.find(m => m.userId === boss.lastHitUser) : null;
    // the week's ranking: last week's crown (its standings kept first, so the clan's best week counts it), the clan's place
    // and best week, and the player's fights at the Endless Hydra
    const crowns = await crownsFor(now);
    // the clan's quests (R26): last week's thirds settled, then this week's, before the hall is read (they pay into it)
    const weekStart = weekStartOf(now);
    if (weekStart - 7 * DAY >= QUEST_RULES.from) await questsOf(clan, rawMembers, weekStart - 7 * DAY);
    const quests = weekStart >= QUEST_RULES.from ? await questsOf(clan, rawMembers, weekStart) : null;
    const questEng = await engine();
    const [standing, record, endlessMine, hall, built, feed, life] = await Promise.all([
        liveRanking(boss.week, now).then(r => standingOf(r, clanId, kills)), store.clanBestScore(clanId), store.endlessOf(req.user.id, boss.week),
        hallOf(clan, req.user.id, now), hallBuildersOf(clanId, rawMembers, now), store.recentGifts(clanId, 8),
        store.clanFeed(clanId, now - questEng.FEED_DAYS * DAY, questEng.FEED_SHOWN)]);
    const nameOf = id => members.find(m => m.userId === id)?.username || null;
    res.json({
        clan: { ...clan, isOwner: clan.ownerId === req.user.id, crown: crowns.get(clanId)?.crown || null, crowned: crowns.get(clanId)?.crowned || null },
        // a member's attack: their best of the past week (what an attack deals before its strikes and potion)
        members: members.map(m => ({ username: m.username, owner: m.userId === clan.ownerId, you: m.userId === req.user.id, bestStage: num(m.power?.bestStage), totalLevel: num(m.power?.totalLevel), attackDamage: bestAttack(m.power, now),
            seenDays: seenDays(m.lastSaved, now), built: built.byMember.get(m.userId) || { week: 0, total: 0 }, doll: m.power?.doll || null })),   // (doll: how they look, for the hall's folk)
        // the hall: its rooms, stage and banner, each room's builders, and its latest gifts
        hall: { ...hall, builders: built.builders, feed },
        // health as damage in the player's figures (the screen's); the server keeps it in the clan's attacks
        boss: { week: boss.week, level: boss.level, maxHp: asDamage(boss.maxHp, unit), hp: asDamage(boss.hp, unit), killed: boss.killedAt > 0, lastHit: lastHit ? lastHit.username : null, endsInMs: msToWeekEnd(now), nextInMs: msToDayEnd(now), kills, levels: CLAN_BOSS.levels },
        banner: bannerOf(clan, membership, kills, now),
        bannerWaits: newcomer(clan, membership, now),   // (the clan's banner flies for this member from Monday)
        // each member's share of the week's damage (and their part of the boss in the player's figures)
        board: board.map(r => ({ username: r.username, share: r.share, damage: asDamage(r.damage, unit), attacks: r.attacks, you: r.userId === req.user.id })),
        // how much harder than the hero is now your attack lands (your best of the week): the fight on screen hits so
        attackScale: me ? clanAttackScale(bestAttack(me.power, now), safeDamage(me.power?.attackDamage)) : 1,
        attacksLeft,
        attacksPerDay: perDay,
        attackBank: bank,
        fightSeconds: seconds,
        maxMembers: MAX_MEMBERS,
        standing: { ...standing, record: Math.max(record, standing.score) },
        // the clan's life (R35): its members' latest moments, newest first, with how long ago
        life: life.filter(e => nameOf(e.userId)).map(e => ({ username: nameOf(e.userId), you: e.userId === req.user.id, kind: e.kind, value: e.value, agoMs: Math.max(0, now - e.at) })),
        // the week's quests: each one's goal, how far the clan is, the thirds paid, and the player's own part and its most
        quests: quests && { week: quests.week, endsInMs: msToWeekEnd(now), steps: questEng.QUEST_STEPS, stepWork: questEng.QUEST_STEP_WORK, counted: membership.joinedAt < weekStart,
            list: quests.board.map(q => { const def = questEng.CLAN_QUESTS.find(x => x.id === q.id); return { id: q.id, goal: q.goal, done: q.done, steps: q.steps, paid: quests.paid[q.id] || 0, mine: q.parts[req.user.id] || 0, most: questEng.QUEST_SHARE_CAP * def.each }; }) },
        endless: {
            open: endlessOpen(now, ENDLESS.opensOnDay), opensInMs: msToEndlessOpen(now, ENDLESS.opensOnDay), endsInMs: msToWeekEnd(now),
            attacks: ENDLESS.attacks, attacksLeft: Math.max(0, ENDLESS.attacks - endlessMine.used), best: endlessMine.best,
            // counted only for a member since the week began (Monday 00:00 UTC): no joining a strong clan for its weekend
            eligible: membership.joinedAt < weekStartOf(now)
        }
    });
}));

app.post('/api/clan/attack', authenticateToken, route('clan attack', async (req, res) => {
    const now = Date.now();
    const eng = await engine();
    const { CLAN_ATTACKS_PER_DAY: perDay, CLAN_ATTACK_BANK: bank } = eng;
    const mine = await clanOf(req.user.id);
    if (!mine) return res.status(400).json({ error: 'Join a clan first.' });
    const clanId = mine.clan.id;
    const body = req.body || {};
    // The fight's own mark (when it ended, in the game): sent again after an answer was lost, it is the
    // attack already made, answered again as it was, and no second attack is spent.
    const fightAt = Number.isSafeInteger(body.fightAt) && body.fightAt > 0 ? body.fightAt : null;
    const answerAgain = async earlier => {
        const boss = await store.getBoss(earlier.clanId, earlier.week);
        const members = await store.clanMembers(earlier.clanId);
        const metrics = parseMetrics(members.find(m => m.userId === req.user.id)?.metrics);
        const unit = bestAttack(metrics, now) / await powerIn(members, metrics?.bestStage, now);
        const board = boardOf(await store.weeklyDamage(earlier.clanId, earlier.week));
        return res.json({
            damage: earlier.dealt ?? asDamage(earlier.damage, unit), strikes: 0, hp: boss ? asDamage(boss.hp, unit) : 0, maxHp: boss ? asDamage(boss.maxHp, unit) : 0,
            killed: !!boss && boss.killedAt === earlier.at && boss.lastHitUser === req.user.id, kills: killsOf(boss, eng.CLAN_BOSS.levels),
            attacksLeft: await store.chargesNow(req.user.id, dayNumber(now), perDay, bank),
            rank: board.findIndex(r => r.userId === req.user.id) + 1, of: board.length, week: earlier.week, again: true
        });
    };
    if (body.endless === true) return endlessAttack(req, res, { now, eng, mine, body, fightAt });
    if (fightAt) { const earlier = await store.attackByFight(req.user.id, fightAt); if (earlier) return answerAgain(earlier); }
    const save = await store.getSave(req.user.id);
    if (!save || !save.state) return res.status(400).json({ error: 'Save to the cloud first: the attack uses your stored hero.' });
    const boss = await currentBoss(clanId, now);
    const defeated = () => res.status(400).json({ error: 'The boss is down: it comes back at midnight UTC, a level stronger.' });
    if (boss.hp <= 0) return defeated();
    // The fight as the player fought it: when they struck, and how long it lasted (a page from before
    // the fight sends neither: a whole fight without a strike). The damage is reckoned here, from the
    // stored hero raised to his best of the past week (bestAttack); no save can deal more than twice what its
    // best stage allows, and an account flagged for impossible numbers no more than a sliver of the boss
    // (FLAGGED_ATTACK_SHARE).
    const metrics = parseMetrics(save.metrics);
    let fight = null;
    try { fight = eng.clanAttackFromSave(JSON.parse(save.state), body.strikes, body.ms, now, bestAttack(metrics, now)); } catch (err) { console.error('clan fight failed', err); }
    const cap = safeDamage(eng.plausibleAttackDamage(metrics?.bestStage) * 2) || Infinity;
    const dealt = Math.min(safeDamage(fight?.damage), cap);
    // In the clan's attacks: how the fight went (its damage over the hero's plain attack at his best, the same fight
    // without a strike or a potion) times his clan power among the members now. `unit` is the boss in his own figures.
    const best = safeDamage(fight?.plain * fight?.scale) || bestAttack(metrics, now) || 1;
    const unit = best / await powerIn(await store.clanMembers(clanId), metrics?.bestStage, now);
    const reckoned = Math.max(1, Math.min(boss.maxHp, Math.round((dealt / unit) * 1000)));   // no attack counts for more than the whole boss
    const damage = recentlyFlagged(save.flags, now) ? Math.min(reckoned, Math.max(1, Math.ceil(boss.maxHp * FLAGGED_ATTACK_SHARE))) : reckoned;
    const left = await store.spendCharge(req.user.id, dayNumber(now), perDay, bank);
    if (left === null) return res.status(400).json({ error: `No attacks waiting: ${perDay} more come each day (midnight UTC), up to ${bank}.` });
    const day = dayId(now);
    let slot;
    try {
        slot = await store.recordAttack({ clanId, userId: req.user.id, week: boss.week, day, damage, dealt: asDamage(damage, unit), now, fightAt, level: boss.level });
    } catch (err) {
        await store.refundCharge(req.user.id, bank);   // not recorded: the attack waits again
        if (err.code === '23505' && err.constraint === 'clan_attacks_fight') {   // the same fight, sent twice at once
            const earlier = await store.attackByFight(req.user.id, fightAt);
            if (earlier) return answerAgain(earlier);
        }
        throw err;
    }
    const after = await store.damageBoss(clanId, boss.week, damage);
    if (!after) { await store.deleteAttack(req.user.id, day, slot); await store.refundCharge(req.user.id, bank); return defeated(); } // it fell to a parallel hit
    const killed = after.hp <= 0 && await store.markBossKilled(clanId, boss.week, req.user.id, now);
    if (killed) rankingCache = null;   // a level felled moves the clan's division
    const board = boardOf(await store.weeklyDamage(clanId, boss.week));
    const levels = eng.CLAN_BOSS.levels;
    res.json({
        damage: asDamage(damage, unit), capped: damage < reckoned, strikes: fight?.guarded || 0, hp: asDamage(after.hp, unit), maxHp: asDamage(boss.maxHp, unit), level: boss.level, killed, attacksLeft: left,
        kills: killsOf(killed ? { ...after, killedAt: now } : after, levels), banner: bannerOf(mine.clan, mine.membership, killsOf(killed ? { ...after, killedAt: now } : after, levels), now),
        rank: board.findIndex(r => r.userId === req.user.id) + 1, of: board.length, week: boss.week
    });
}));

/**
 * An attack at the Endless Hydra (ENDLESS): the same fight as any clan attack, reckoned the same way from the stored hero
 * and its strikes, counted as the depth it reaches. ENDLESS.attacks a week, at the weekend only, and only for a member
 * who was in the clan when the week began. The fight's mark makes a resend the same attack.
 */
async function endlessAttack(req, res, { now, eng, mine, body, fightAt }) {
    const { ENDLESS, endlessDepth } = eng;
    const week = isoWeek(now);
    const answer = async (row, extra = {}) => {
        const [used, ranking] = await Promise.all([store.endlessOf(req.user.id, row.week), liveRanking(row.week, now)]);
        const boss = await store.getBoss(row.clanId, row.week);
        const standing = await standingOf(ranking, row.clanId, killsOf(boss, eng.CLAN_BOSS.levels));
        return res.json({ endless: true, damage: row.damage, depth: row.depth, best: used.best, attacksLeft: Math.max(0, ENDLESS.attacks - used.used), week: row.week,
            division: standing.division, divisionName: standing.divisionName, rank: standing.rank, of: standing.of, score: standing.score, ...(standing.table ? { table: standing.table } : {}), ...extra });
    };
    if (fightAt) { const earlier = await store.endlessByFight(req.user.id, fightAt); if (earlier) return answer(earlier, { again: true }); }
    if (!endlessOpen(now, ENDLESS.opensOnDay)) return res.status(400).json({ error: `${ENDLESS.name} wakes on Saturday at 00:00 UTC.` });
    if (!(mine.membership.joinedAt < weekStartOf(now))) return res.status(400).json({ error: `${ENDLESS.name} counts members who were in the clan when the week began: next week, you are.` });
    const save = await store.getSave(req.user.id);
    if (!save || !save.state) return res.status(400).json({ error: 'Save to the cloud first: the attack uses your stored hero.' });
    const metrics = parseMetrics(save.metrics);
    let fight = null;
    try { fight = eng.clanAttackFromSave(JSON.parse(save.state), body.strikes, body.ms, now, bestAttack(metrics, now)); } catch (err) { console.error('endless fight failed', err); }
    const cap = safeDamage(eng.plausibleAttackDamage(metrics?.bestStage) * 2) || Infinity;   // no save deals more than twice what its best stage allows
    const damage = Math.min(safeDamage(fight?.damage), cap);
    const depth = Math.round(endlessDepth(damage) * 100) / 100;
    let slot;
    try {
        slot = await store.recordEndless({ userId: req.user.id, week, clanId: mine.clan.id, damage, depth, now, fightAt, max: ENDLESS.attacks });
    } catch (err) {
        if (err.code === '23505' && err.constraint === 'clan_endless_fight') {   // the same fight, sent twice at once
            const earlier = await store.endlessByFight(req.user.id, fightAt);
            if (earlier) return answer(earlier, { again: true });
        }
        throw err;
    }
    if (slot === null) return res.status(400).json({ error: `You have made your ${ENDLESS.attacks} attacks at ${ENDLESS.name.replace(/^The /, 'the ')} this week.` });
    rankingCache = null;
    return answer({ week, clanId: mine.clan.id, damage, depth }, { strikes: fight?.guarded || 0, counted: !recentlyFlagged(save.flags, now) });
}

// ---------- rewards ----------

app.get('/api/rewards', authenticateToken, route('rewards', async (req, res) => {
    const rows = await store.unclaimedRewards(req.user.id);
    res.json({ rewards: rows.map(r => ({ id: r.id, kind: r.kind, ...JSON.parse(r.payload) })) });
}));

// Gifts from the owner (README "The API"), claimed all at once by the game when a save or load says some
// wait. A payload that isn't JSON claims as an empty gift rather than failing after the claim.
app.post('/api/gifts/claim', authenticateToken, route('claim gifts', async (req, res) => {
    const claimed = await store.claimGifts(req.user.id, Date.now());
    const parse = text => { try { const v = JSON.parse(text); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; } catch { return {}; } };
    res.json({ gifts: claimed.map(r => ({ ...parse(r.payload), id: r.id, kind: r.kind })) });
}));

app.post('/api/rewards/claim', authenticateToken, route('claim rewards', async (req, res) => {
    const ids = Array.isArray((req.body || {}).ids) ? req.body.ids.map(n => parseInt(n, 10)).filter(validId).slice(0, 100) : [];
    const claimed = await store.claimRewards(req.user.id, ids, Date.now());
    res.json({ rewards: claimed.map(r => ({ id: r.id, kind: r.kind, ...JSON.parse(r.payload) })) });
}));

// ---------- leaderboards (opt-in) ----------
// Only players who opted in are listed, only by username, only with numbers the server computed
// from their stored save; accounts flagged in the last 30 days are left out.

/** The day each of `falls` falls first came in: those kept from before, and the new ones' now. */
function felledDays(before, falls, now) {
    const days = {};
    for (const [n, at] of Object.entries(before && typeof before === 'object' ? before : {})) if (num(at) > 0) days[n] = num(at);
    for (let n = 1; n <= Math.min(99, falls); n++) days[n] ||= now;
    return days;
}

const METRICS = { bestStage: 'Best stage', totalLevel: 'Total level', titanKills: 'Titans defeated', dungeonClears: 'Dungeon clears', weeklyTrial: "This week's Trial", unsung: 'The Cradle' };
// The Cradle's board (src/data/endboss.js): who felled the Unsung and how many of its Echoes, whoever did it first above (P-029: first to fell).
const ALL_TIME_ONLY = new Set(['weeklyTrial', 'unsung']);
// The week's Trial (src/data/trials.js) is a weekly number already: only this week's saves count on its board.
const BOARD_CACHE_MS = 60 * 1000;
const boardCache = new Map();

app.post('/api/leaderboard/consent', authenticateToken, route('consent', async (req, res) => {
    const optIn = !!(req.body || {}).optIn;
    await store.setOptIn(req.user.id, optIn);
    boardCache.clear();
    res.json({ optIn });
}));

app.get('/api/leaderboard', authenticateToken, route('leaderboard', async (req, res) => {
    const metric = Object.hasOwn(METRICS, req.query.metric) ? req.query.metric : 'bestStage';
    const period = req.query.period === 'week' && !ALL_TIME_ONLY.has(metric) ? 'week' : 'all';
    const now = Date.now();
    const week = isoWeek(now);
    const trialWeek = metric === 'weeklyTrial' ? (await engine()).trialWeekStart(now) : 0;
    const key = `${metric}:${period}:${week}:${trialWeek}`;
    let rows = boardCache.get(key);
    if (!rows || now - rows.at > BOARD_CACHE_MS) {
        const entries = [];
        for (const r of await store.leaderboardRows(week)) {
            if (recentlyFlagged(r.flags, now)) continue;
            const metrics = parseMetrics(r.metrics);
            let value = num(metrics?.[metric]);
            if (metric === 'weeklyTrial' && (num(metrics?.weeklyTrialWeek) !== trialWeek || value <= 0)) continue;   // last week's, or none
            if (metric === 'unsung' && value <= 0) continue;
            if (period === 'week') {
                const snap = parseMetrics(r.weekMetrics);
                if (!snap) continue;
                value -= num(snap[metric]);
            }
            // the week's Trial ranks a run by its share of the player's own best stage (the owner's go, 27 October 2026):
            // a good Trial run, not the deepest hero, tops it
            const share = metric === 'weeklyTrial' ? Math.min(1, value / Math.max(1, num(metrics?.bestStage))) : null;
            entries.push({ userId: r.userId, username: r.username, value, ...(share !== null ? { share } : {}), ...(metric === 'unsung' ? { at: num(metrics?.felled?.[value]) } : {}) });
        }
        const rank = e => (e.share ?? e.value);
        entries.sort((a, b) => rank(b) - rank(a) || b.value - a.value || (a.at || 0) - (b.at || 0) || a.username.localeCompare(b.username));   // (the Cradle's: the first to it above)
        rows = { at: now, entries };
        boardCache.set(key, rows);
    }
    const mine = rows.entries.findIndex(e => e.userId === req.user.id);
    res.json({
        metric, label: METRICS[metric], period, week, optIn: !!(await store.getSave(req.user.id))?.optIn,
        entries: rows.entries.slice(0, 50).map((e, i) => ({ rank: i + 1, username: e.username, value: e.value, ...(e.share !== undefined ? { share: e.share } : {}), ...(e.at ? { at: e.at } : {}), you: e.userId === req.user.id })),
        me: mine >= 0 ? { rank: mine + 1, value: rows.entries[mine].value, ...(rows.entries[mine].share !== undefined ? { share: rows.entries[mine].share } : {}), ...(rows.entries[mine].at ? { at: rows.entries[mine].at } : {}) } : null
    });
}));

// A body that isn't JSON (or is too big) is the sender's mistake: a JSON answer saying so, not Express's
// own HTML page (which shows its stack outside production, and which the game reads as "no cloud here").
app.use((err, req, res, next) => {   // eslint-disable-line no-unused-vars
    if (err && err.type === 'entity.parse.failed') return res.status(400).json({ error: 'That request was not valid JSON.' });
    if (err && err.type === 'entity.too.large') return res.status(413).json({ error: 'That save is too large.' });
    if (err && err.type === 'encoding.unsupported') return res.status(415).json({ error: 'Compressed requests are not accepted.' });
    console.error('request failed', err);
    if (!res.headersSent) res.status(500).json({ error: 'Internal server error' });
});

// VERY IMPORTANT FOR VERCEL
module.exports = app;
module.exports.clanRules = { CLAN_NAME_RE, CLAN_TAG_RE, cleanText, dueHeir };   // what a clan's name, tag and words may be, and who is due to take it on (api/team.js)
module.exports.accountRules = { USERNAME_RE, closeAccount };            // what a username may be, and an account closing (api/team.js)
// (FEED_MS is src/data/clanfeed.js FEED_DAYS, here for the cleanup, which can't wait for the engine: a test keeps them equal)
module.exports.cleanupRules = { FLAG_MEMORY_MS, CODE_GAP_MS: RESEND_GAP_MS, giftsTaken, FEED_MS: 14 * DAY };   // what the night's cleanup goes by (api/cleanup.js)
module.exports.plausibilityFlags = plausibilityFlags;
module.exports.RANKED = RANKED;
module.exports.questRules = QUEST_RULES;   // the first week of clan quests (the tests move it)
module.exports.bannerRules = BANNER_RULES;   // when a newcomer's banner began waiting (the tests move it)
module.exports.firstPeaks = firstPeaks;
module.exports.flagStands = standing;
module.exports.isoWeek = isoWeek;
