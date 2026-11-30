// In-memory implementation of api/store.js for the API tests. Same functions, same return shapes,
// and the same unique-constraint errors (code 23505) as Postgres, so routes can be tested without a
// database. With API_TEST_DATABASE_URL set, test/api.test.cjs runs the real SQL against Postgres instead.

function createMemoryStore() {
    const db = { users: [], clans: [], members: [], bosses: [], shares: [], attacks: [], rewards: [], snapshots: [], auth: new Map(), charges: new Map(), codes: [], endless: [], rankings: [], hall: [], gifts: [], reviews: [], sources: new Map() };
    let seq = { users: 0, clans: 0, attacks: 0, rewards: 0, codes: 0, gifts: 0 };
    const unique = (constraint = null) => { const err = new Error('duplicate key value violates unique constraint'); err.code = '23505'; err.constraint = constraint; return err; };
    // the team's log, and what a clan keeps of the rows that go (api/store.js)
    Object.assign(db, { teamLog: [], giftTotals: [], endlessKept: [], feed: [] });   // (feed: the clan's life, R35)
    seq.teamLog = 0;
    /** Gifts leaving the table add to their clan's totals. */
    const foldGifts = gifts => {
        for (const g of gifts) {
            let row = db.giftTotals.find(t => t.clanId === g.clanId && t.room === g.room);
            if (!row) db.giftTotals.push(row = { clanId: g.clanId, room: g.room, work: 0, gifts: 0 });
            row.work += g.work;
            row.gifts += 1;
        }
    };

    const hallOf = clanId => Object.fromEntries(db.hall.filter(h => h.clanId === clanId).map(h => [h.room, h.given]));
    const store = {
        db,
        async ensureSchema() {},
        async ping() {},

        async createUser(username, hash, email = null, now = Date.now()) {
            if (db.users.some(u => u.username.toLowerCase() === username.toLowerCase())) throw unique('users_username_lower');
            if (email && db.users.some(u => (u.email || '').toLowerCase() === email.toLowerCase())) throw unique('users_email_lower');
            const row = { id: ++seq.users, username, password_hash: hash, email, email_verified_at: 0, game_state: null, last_saved: 0, flags: '[]', optIn: false, metrics: null, token_version: 0, created_at: now };
            db.users.push(row);
            return row.id;
        },
        async findUserByName(username) {
            const same = db.users.filter(x => x.username.toLowerCase() === username.toLowerCase())
                .sort((a, b) => (b.username === username) - (a.username === username) || a.id - b.id);
            const u = same[0];
            return u ? { id: u.id, username: u.username, password_hash: u.password_hash, email: u.email || null, emailVerifiedAt: u.email_verified_at || 0, tokenVersion: u.token_version || 0 } : null;
        },
        async findUserByEmail(email) {
            const u = db.users.find(x => (x.email || '').toLowerCase() === String(email).toLowerCase());
            return u ? { id: u.id, username: u.username, password_hash: u.password_hash, email: u.email || null, emailVerifiedAt: u.email_verified_at || 0, tokenVersion: u.token_version || 0 } : null;
        },
        async setEmailVerified(userId, now) { const u = db.users.find(x => x.id === userId); if (u) u.email_verified_at = now; },
        async setPassword(userId, hash) {
            const u = db.users.find(x => x.id === userId);
            if (!u) return 0;
            Object.assign(u, { password_hash: hash, token_version: (u.token_version || 0) + 1 });
            return u.token_version;
        },
        async tokenAccount(userId) {
            const u = db.users.find(x => x.id === userId);
            return u ? { username: u.username, tokenVersion: u.token_version || 0 } : null;
        },
        async bumpTokenVersion(userId) {
            const u = db.users.find(x => x.id === userId);
            if (!u) return null;
            u.token_version = (u.token_version || 0) + 1;
            return { username: u.username, tokenVersion: u.token_version };
        },
        async putEmailCode(userId, purpose, codeHash, expiresAt, now) {
            db.codes = db.codes.filter(c => !(c.userId === userId && c.purpose === purpose));
            db.codes.push({ id: ++seq.codes, userId, purpose, codeHash, expiresAt, attempts: 0, createdAt: now });
        },
        async getEmailCode(userId, purpose) {
            const c = db.codes.filter(x => x.userId === userId && x.purpose === purpose).sort((a, b) => b.id - a.id)[0];
            return c ? { id: c.id, codeHash: c.codeHash, expiresAt: c.expiresAt, attempts: c.attempts, createdAt: c.createdAt } : null;
        },
        async bumpEmailCodeAttempts(id) { const c = db.codes.find(x => x.id === id); if (!c) return Infinity; c.attempts += 1; return c.attempts; },
        async expireEmailCode(id) { const c = db.codes.find(x => x.id === id); if (c) c.expiresAt = 0; },
        async deleteEmailCodes(userId, purpose) { db.codes = db.codes.filter(c => !(c.userId === userId && c.purpose === purpose)); },
        async userNameOf(userId) {
            return db.users.find(x => x.id === userId)?.username ?? null;
        },
        async getSave(userId) {
            const u = db.users.find(x => x.id === userId);
            return u ? { state: u.game_state, lastSaved: u.last_saved, flags: u.flags, optIn: u.optIn, metrics: u.metrics, verifiedAt: u.email_verified_at || 0 } : null;
        },
        async putSave(userId, stateJson, savedAt, flagsJson, metricsJson, base = null) {
            const u = db.users.find(x => x.id === userId);
            if (!u || (base !== null && (u.last_saved || 0) !== base)) return false;
            Object.assign(u, { game_state: stateJson, last_saved: savedAt, flags: flagsJson, metrics: metricsJson });
            return true;
        },
        async setOptIn(userId, optIn) {
            const u = db.users.find(x => x.id === userId);
            if (u) u.optIn = !!optIn;
        },
        async leaderboardRows(week) {
            return db.users.filter(u => u.optIn && u.metrics).map(u => ({
                userId: u.id, username: u.username, flags: u.flags, metrics: u.metrics,
                weekMetrics: db.snapshots.find(sn => sn.userId === u.id && sn.week === week)?.metrics || null
            }));
        },

        async countSignupSource(tag) { db.sources.set(tag, (db.sources.get(tag) || 0) + 1); },
        async signupSources() {
            return [...db.sources].map(([tag, count]) => ({ tag, count })).sort((a, b) => b.count - a.count || (a.tag < b.tag ? -1 : 1));
        },
        async addReview({ userId, day, metric, value, from, allowed, share, now, check }) {
            const row = db.reviews.find(r => r.userId === userId && r.day === day && r.metric === metric);
            if (!row) { db.reviews.push({ userId, day, metric, value, from, allowed, share, uploads: 1, firstAt: now, lastAt: now, check }); return; }
            if (share > row.share) Object.assign(row, { value, from, allowed, share });
            Object.assign(row, { uploads: row.uploads + 1, lastAt: Math.max(row.lastAt, now), check: Math.max(row.check, check) });
        },
        async reviewsSince(since) {
            return db.reviews.filter(r => r.lastAt >= since)
                .map(r => ({ ...r, username: db.users.find(u => u.id === r.userId)?.username }))
                .filter(r => r.username !== undefined)   // (a join: an account gone takes its rows with it)
                .sort((a, b) => (a.username < b.username ? -1 : a.username > b.username ? 1 : 0) || a.metric.localeCompare(b.metric) || a.day.localeCompare(b.day));
        },

        async getSnapshot(userId, week) {
            return db.snapshots.find(s => s.userId === userId && s.week === week)?.metrics || null;
        },
        async putSnapshotIfMissing(userId, week, metricsJson) {
            if (!db.snapshots.some(s => s.userId === userId && s.week === week)) db.snapshots.push({ userId, week, metrics: metricsJson });
        },

        async listClans(search, limit, activeSince = 0) {
            const q = (search || '').toLowerCase();
            const played = m => (db.users.find(u => u.id === m.userId)?.last_saved || 0) > activeSince;
            return db.clans
                .filter(c => c.name.toLowerCase().includes(q) || c.tag.toLowerCase().includes(q))
                .map(c => {
                    const members = db.members.filter(m => m.clanId === c.id);
                    return { id: c.id, name: c.name, tag: c.tag, description: c.description, lookingFor: c.lookingFor, members: members.length, active: members.filter(played).length, hall: hallOf(c.id) };
                })
                .sort((a, b) => b.active - a.active || b.members - a.members || a.id - b.id)
                .slice(0, limit);
        },
        async createClan({ name, tag, description, lookingFor, ownerId, now }) {
            if (db.clans.some(c => c.name === name)) throw unique();
            const clan = { id: ++seq.clans, name, tag, description, lookingFor, ownerId, createdAt: now, colour: null, emblem: null };
            db.clans.push(clan);
            return clan.id;
        },
        async getClan(clanId) {
            const c = db.clans.find(x => x.id === clanId);
            return c ? { ...c } : null;
        },
        async setClanOwner(clanId, ownerId) {
            const c = db.clans.find(x => x.id === clanId);
            if (c) c.ownerId = ownerId;
        },
        async passClan(clanId, fromId, toId) {
            const c = db.clans.find(x => x.id === clanId && x.ownerId === fromId);
            if (c) c.ownerId = toId;
            return !!c;
        },
        async deleteClan(clanId) {
            db.bosses = db.bosses.filter(b => b.clanId !== clanId);
            db.shares = db.shares.filter(s => s.clanId !== clanId);
            db.hall = db.hall.filter(h => h.clanId !== clanId);   // its gifts stay: they count each giver's week
            db.clans = db.clans.filter(c => c.id !== clanId);   // the attacks stay: they count a player's three a day
        },
        async membershipOf(userId) {
            const m = db.members.find(x => x.userId === userId);
            return m ? { clanId: m.clanId, joinedAt: m.joinedAt } : null;
        },
        async addMember(clanId, userId, now, maxMembers) {
            if (db.members.some(m => m.userId === userId)) throw unique('clan_members_pkey');
            const taken = new Set(db.members.filter(m => m.clanId === clanId).map(m => m.slot));
            if (taken.size >= maxMembers) return false;
            let slot = 1;
            while (taken.has(slot)) slot++;
            db.members.push({ userId, clanId, joinedAt: now, slot });
            return true;
        },
        async removeMember(userId) {
            db.members = db.members.filter(m => m.userId !== userId);
        },
        async clanMembers(clanId) {
            return db.members.filter(m => m.clanId === clanId)
                .sort((a, b) => a.joinedAt - b.joinedAt || a.userId - b.userId)
                .map(m => {
                    const u = db.users.find(x => x.id === m.userId);
                    return { userId: u.id, username: u.username, metrics: u.metrics, flags: u.flags, lastSaved: u.last_saved, joinedAt: m.joinedAt };
                });
        },

        async getBoss(clanId, week) {
            const b = db.bosses.find(x => x.clanId === clanId && x.week === week);
            return b ? { ...b } : null;
        },
        async createBoss(clanId, week, maxHp, shares = [], unit = 0, day = 0) {
            if (!db.bosses.some(x => x.clanId === clanId && x.week === week)) {
                db.bosses.push({ clanId, week, level: 1, maxHp, hp: maxHp, killedAt: 0, lastHitUser: null, settled: false, killPaid: false, unit, unitDay: day });
                for (const s of shares) db.shares.push({ clanId, week, userId: s.userId, share: s.share });
            }
            return store.getBoss(clanId, week);
        },
        async bossShares(clanId, week) {
            return db.shares.filter(s => s.clanId === clanId && s.week === week).map(s => ({ userId: s.userId, share: s.share }));
        },
        async resizeBoss(clanId, week, maxHp) {
            const b = db.bosses.find(x => x.clanId === clanId && x.week === week && x.hp > 0);
            if (b) { b.hp = Math.max(1, b.hp + (maxHp - b.maxHp)); b.maxHp = maxHp; }
        },
        async nextLevel(clanId, week, level, killedAt, maxHp) {
            const b = db.bosses.find(x => x.clanId === clanId && x.week === week && x.level === level && x.killedAt === killedAt && x.killPaid);
            if (!b) return false;
            Object.assign(b, { level: level + 1, maxHp, hp: maxHp, killedAt: 0, lastHitUser: null, killPaid: false });
            return true;
        },
        async markKillPaid(clanId, week) {
            const b = db.bosses.find(x => x.clanId === clanId && x.week === week);
            if (b) b.killPaid = true;
        },
        async takeAttempt(key, now, windowMs) {
            const r = db.auth.get(key);
            const next = r && now - r.since < windowMs ? { count: r.count + 1, since: r.since } : { count: 1, since: now };
            db.auth.set(key, next);
            return next.count;
        },
        async refundAttempt(key) {
            const r = db.auth.get(key);
            if (r) r.count = Math.max(0, r.count - 1);
        },
        async authFailures(key, now, windowMs) {
            const r = db.auth.get(key);
            return r && now - r.since < windowMs ? r.count : 0;
        },
        async noteAuthFailure(key, now, windowMs) {
            const r = db.auth.get(key);
            db.auth.set(key, r && now - r.since < windowMs ? { count: r.count + 1, since: r.since } : { count: 1, since: now });
        },
        async clearAuthFailures(key) { db.auth.delete(key); },
        async rescaleBoss(clanId, week, fromMaxHp, maxHp) {
            const b = db.bosses.find(x => x.clanId === clanId && x.week === week && x.maxHp === fromMaxHp);
            if (!b) return false;
            const factor = maxHp / Math.max(1, fromMaxHp);
            Object.assign(b, { maxHp, hp: b.hp > 0 ? Math.max(1, Math.round(b.hp * factor)) : 0 });
            for (const a of db.attacks.filter(x => x.clanId === clanId && x.week === week)) a.damage = Math.max(1, Math.round(a.damage * factor));
            return true;
        },
        async damageBoss(clanId, week, damage) {
            const b = db.bosses.find(x => x.clanId === clanId && x.week === week && x.hp > 0);
            if (!b) return null;
            b.hp = Math.max(0, b.hp - damage);
            return { ...b };
        },
        async markBossKilled(clanId, week, userId, now) {
            const b = db.bosses.find(x => x.clanId === clanId && x.week === week && x.killedAt === 0 && x.hp === 0);
            if (!b) return false;
            b.killedAt = now;
            b.lastHitUser = userId;
            return true;
        },
        async unsettledBosses(clanId, beforeWeek) {
            return db.bosses.filter(b => b.clanId === clanId && b.week < beforeWeek && !b.settled).map(b => ({ ...b }));
        },
        async claimSettlement(clanId, week) {
            const b = db.bosses.find(x => x.clanId === clanId && x.week === week && !x.settled);
            if (!b) return false;
            b.settled = true;
            return true;
        },
        async levelFighters(clanId, week, level) {
            return [...new Set(db.attacks.filter(a => a.clanId === clanId && a.week === week && (a.level || 1) === level).map(a => a.userId))];
        },
        async recordAttack({ clanId, userId, week, day, damage, dealt = null, now, fightAt = null, level = 1 }) {
            if (fightAt !== null && db.attacks.some(a => a.userId === userId && a.fightAt === fightAt)) throw unique('clan_attacks_fight');
            const slot = Math.max(0, ...db.attacks.filter(a => a.userId === userId && a.day === day).map(a => a.slot)) + 1;
            db.attacks.push({ id: ++seq.attacks, clanId, userId, week, day, slot, damage, dealt, at: now, fightAt, level });
            return slot;
        },
        async attackByFight(userId, fightAt) {
            const a = db.attacks.find(x => x.userId === userId && x.fightAt === fightAt);
            return a ? { clanId: a.clanId, week: a.week, damage: a.damage, dealt: a.dealt ?? null, at: a.at } : null;
        },
        async deleteAttack(userId, day, slot) {
            db.attacks = db.attacks.filter(a => !(a.userId === userId && a.day === day && a.slot === slot));
        },
        async attacksToday(userId, day) {
            return db.attacks.filter(a => a.userId === userId && a.day === day).length;
        },
        async chargesNow(userId, day, perDay, bank) {
            const row = db.charges.get(userId);
            return row ? Math.min(bank, row.charges + perDay * Math.max(0, day - row.day)) : perDay;
        },
        async spendCharge(userId, day, perDay, bank) {
            const row = db.charges.get(userId) || { charges: perDay, day };
            const waiting = Math.min(bank, row.charges + perDay * Math.max(0, day - row.day));
            if (waiting <= 0) return null;
            db.charges.set(userId, { charges: waiting - 1, day: Math.max(row.day, day) });
            return waiting - 1;
        },
        async refundCharge(userId, bank) {
            const row = db.charges.get(userId);
            if (row) row.charges = Math.min(bank, row.charges + 1);
        },
        async weeklyDamage(clanId, week) {
            const byUser = new Map();
            for (const a of db.attacks.filter(x => x.clanId === clanId && x.week === week)) {
                const row = byUser.get(a.userId) || { userId: a.userId, username: db.users.find(u => u.id === a.userId).username, damage: 0, attacks: 0, dealt: 0, undealt: 0 };
                row.damage += a.damage;
                row.attacks += 1;
                if (a.dealt === null || a.dealt === undefined) row.undealt += a.damage;
                else row.dealt += a.dealt;
                byUser.set(a.userId, row);
            }
            return [...byUser.values()].sort((a, b) => b.damage - a.damage);
        },

        async recordEndless({ userId, week, clanId, damage, depth, now, fightAt = null, max }) {
            if (fightAt !== null && db.endless.some(e => e.userId === userId && e.fightAt === fightAt)) throw unique('clan_endless_fight');
            const mine = db.endless.filter(e => e.userId === userId && e.week === week);
            if (mine.length >= max) return null;
            const slot = Math.max(0, ...mine.map(e => e.slot)) + 1;
            db.endless.push({ userId, week, slot, clanId, damage, depth, at: now, fightAt });
            return slot;
        },
        async endlessByFight(userId, fightAt) {
            const e = db.endless.find(x => x.userId === userId && x.fightAt === fightAt);
            return e ? { clanId: e.clanId, week: e.week, damage: e.damage, depth: e.depth, at: e.at } : null;
        },
        async endlessOf(userId, week) {
            const mine = db.endless.filter(e => e.userId === userId && e.week === week);
            return { used: mine.length, best: Math.max(0, ...mine.map(e => e.depth)) };
        },
        async endlessWeek(week) {
            const best = new Map();
            for (const e of db.endless.filter(x => x.week === week)) {
                const key = `${e.clanId}:${e.userId}`;
                if (!best.has(key) || e.depth > best.get(key).depth) best.set(key, { clanId: e.clanId, userId: e.userId, depth: e.depth });
            }
            return [...best.values()].filter(r => db.users.some(u => u.id === r.userId)).map(r => ({ ...r, flags: db.users.find(u => u.id === r.userId).flags || '[]' }))
                .concat(db.endlessKept.filter(k => k.week === week).map(k => ({ clanId: k.clanId, userId: null, depth: k.depth, flags: '[]' })));
        },
        async weekBosses(week) {
            return db.bosses.filter(b => b.week === week).map(b => ({ ...b }));
        },
        async allClans() {
            return db.clans.map(c => ({ id: c.id, name: c.name, tag: c.tag }));
        },
        async getRanking(week) {
            return db.rankings.filter(r => r.week === week).map(r => ({ clanId: r.clanId, name: r.name, tag: r.tag, division: r.division, rank: r.rank, kills: r.kills, score: r.score, counted: r.counted, place: r.place || 0 }));
        },
        async putRanking(week, rows) {
            for (const r of rows) if (!db.rankings.some(x => x.week === week && x.clanId === r.clanId)) db.rankings.push({ week, clanId: r.clanId, name: r.name, tag: r.tag, division: r.division, rank: r.rank, kills: r.kills, score: r.score, counted: r.counted, place: r.place || null });
        },
        async clanBestScore(clanId) {
            return Math.max(0, ...db.rankings.filter(r => r.clanId === clanId).map(r => r.score));
        },

        async hallRooms(clanId) {
            return hallOf(clanId);
        },
        async addFeed(clanId, userId, at, moments) {
            for (const m of moments) db.feed.push({ id: db.feed.length + 1, clanId, userId, at, kind: String(m.kind).slice(0, 12), value: String(m.value).slice(0, 40) });
        },
        async clanFeed(clanId, since, limit) {
            return db.feed.filter(f => f.clanId === clanId && f.at >= since && db.members.some(m => m.userId === f.userId && m.clanId === clanId))
                .sort((a, b) => b.at - a.at || b.id - a.id).slice(0, limit).map(f => ({ userId: f.userId, at: f.at, kind: f.kind, value: f.value }));
        },
        async snapshotsOf(userIds, week) {
            return Object.fromEntries(db.snapshots.filter(sn => sn.week === week && userIds.includes(sn.userId)).map(sn => [sn.userId, sn.metrics]));
        },
        async attacksByMember(clanId, week) {
            const out = {};
            for (const a of db.attacks) if (a.clanId === clanId && a.week === week) out[a.userId] = (out[a.userId] || 0) + 1;
            return out;
        },
        async questsPaid(clanId, week) {
            return Object.fromEntries((db.quests || []).filter(q => q.clanId === clanId && q.week === week).map(q => [q.quest, q.paid]));
        },
        async payQuest({ clanId, week, quest, was, steps, room, work, cap }) {
            db.quests = db.quests || [];
            let q = db.quests.find(x => x.clanId === clanId && x.week === week && x.quest === quest);
            if (!q) db.quests.push(q = { clanId, week, quest, paid: 0 });
            if (q.paid !== was) return false;
            q.paid = steps;
            let row = db.hall.find(h => h.clanId === clanId && h.room === room);
            if (!row) db.hall.push(row = { clanId, room, given: 0 });
            row.given = Math.min(row.given + work, cap);
            return true;
        },
        async addGift({ userId, seq: n, clanId, week, room, resource, qty, work, now, cap }) {
            if (db.gifts.some(g => g.userId === userId && g.seq === n)) throw unique('clan_gifts_seq');
            db.gifts.push({ id: ++seq.gifts, userId, seq: n, clanId, week, room, resource, qty, work, at: now });
            let row = db.hall.find(h => h.clanId === clanId && h.room === room);
            if (!row) db.hall.push(row = { clanId, room, given: 0 });
            row.given = Math.min(row.given + work, cap);
            return row.given;
        },
        async giftTotals(userId, clanId, week) {
            const mine = db.gifts.filter(g => g.userId === userId);
            const sum = list => list.reduce((t, g) => t + g.work, 0);
            return { last: Math.max(0, ...mine.map(g => g.seq)), week: sum(mine.filter(g => g.week === week)), clan: sum(mine.filter(g => g.clanId === clanId)) };
        },
        async giftsAfter(userId, after) {
            return db.gifts.filter(g => g.userId === userId && g.seq > after).sort((a, b) => a.seq - b.seq).slice(0, 500).map(g => ({ seq: g.seq, resource: g.resource, qty: g.qty }));
        },
        async hallBuilders(clanId, week) {
            const rows = new Map();
            for (const g of db.gifts.filter(x => x.clanId === clanId)) {
                const key = `${g.userId}:${g.room}`;
                if (!rows.has(key)) rows.set(key, { userId: g.userId, room: g.room, total: 0, week: 0 });
                const r = rows.get(key);
                r.total += g.work;
                if (g.week === week) r.week += g.work;
            }
            return [...rows.values()];
        },
        async recentGifts(clanId, limit) {
            return db.gifts.filter(g => g.clanId === clanId).sort((a, b) => b.id - a.id).slice(0, limit)
                .map(g => ({ username: db.users.find(u => u.id === g.userId)?.username, room: g.room, resource: g.resource, qty: g.qty, at: g.at }));
        },
        async setClanBanner(clanId, colour, emblem) {
            const c = db.clans.find(x => x.id === clanId);
            if (c) Object.assign(c, { colour, emblem });
        },

        async addReward(userId, kind, payloadJson, now, dedupe = null) {
            if (dedupe && db.rewards.some(r => r.dedupe === dedupe)) return;
            db.rewards.push({ id: ++seq.rewards, userId, kind, payload: payloadJson, createdAt: now, claimedAt: 0, dedupe });
        },
        async unclaimedRewards(userId) {
            return db.rewards.filter(r => r.userId === userId && !r.claimedAt && r.kind !== 'gift').map(r => ({ id: r.id, kind: r.kind, payload: r.payload, createdAt: r.createdAt }));
        },
        async claimRewards(userId, ids, now) {
            const claimed = [];
            for (const id of ids) {
                const r = db.rewards.find(x => x.id === id && x.userId === userId && !x.claimedAt && x.kind !== 'gift');
                if (r) { r.claimedAt = now; claimed.push({ id: r.id, kind: r.kind, payload: r.payload }); }
            }
            return claimed;
        },
        async unclaimedGiftCount(userId) {
            return db.rewards.filter(r => r.userId === userId && r.kind === 'gift' && !r.claimedAt).length;
        },
        async deleteAccount(userId, username, { keepDepths = false, fromWeek = '' } = {}) {
            foldGifts(db.gifts.filter(g => g.userId === userId));
            db.gifts = db.gifts.filter(g => g.userId !== userId);
            const best = new Map();
            for (const e of db.endless.filter(x => x.userId === userId && x.week >= fromWeek)) {
                const key = `${e.week}:${e.clanId}`;
                if (!best.has(key) || e.depth > best.get(key).depth) best.set(key, { week: e.week, clanId: e.clanId, depth: e.depth });
            }
            if (keepDepths) db.endlessKept.push(...best.values());
            db.endless = db.endless.filter(e => e.userId !== userId);
            for (const b of db.bosses) if (b.lastHitUser === userId) b.lastHitUser = null;
            for (const table of ['attacks', 'shares', 'members', 'rewards', 'snapshots', 'codes', 'reviews', 'feed']) db[table] = db[table].filter(r => r.userId !== userId);
            db.charges.delete(userId);
            db.teamLog = db.teamLog.filter(e => !(e.kind === 'player' && e.subject === userId));
            const name = String(username).toLowerCase().slice(0, 64);
            for (const key of [...db.auth.keys()]) {
                if ([`mail:user:${userId}`, `taken:user:${userId}`, `delete:user:${userId}`, `login:name:${name}`].includes(key) || key.startsWith(`login:name:${name}:`)) db.auth.delete(key);
            }
            const had = db.users.some(u => u.id === userId);
            db.users = db.users.filter(u => u.id !== userId);
            return had;
        },
        async setClanWords(clanId, description, lookingFor) {
            const c = db.clans.find(x => x.id === clanId);
            if (c) Object.assign(c, { description, lookingFor });
        },
        async clansOwnedBy(userId) { return db.clans.filter(c => c.ownerId === userId).map(c => c.id); },
        async teamClans(search = '') {
            const q = String(search || '').toLowerCase();
            return db.clans.filter(c => c.name.toLowerCase().includes(q) || c.tag.toLowerCase().includes(q)).sort((a, b) => b.createdAt - a.createdAt || b.id - a.id).map(c => {
                const owner = db.users.find(u => u.id === c.ownerId);
                return { id: c.id, name: c.name, tag: c.tag, description: c.description || '', lookingFor: c.lookingFor || '', createdAt: c.createdAt, owner: owner?.username || null, ownerSaved: owner?.last_saved || 0, members: db.members.filter(m => m.clanId === c.id).length };
            });
        },
        async teamClan(id, name) {
            const same = n => name !== null && n.toLowerCase() === String(name).toLowerCase();
            const c = db.clans.filter(x => x.id === id || same(x.name)).sort((a, b) => (b.name === name) - (a.name === name) || a.id - b.id)[0];
            if (c) {
                const owner = db.users.find(u => u.id === c.ownerId);
                return { id: c.id, name: c.name, tag: c.tag, description: c.description || '', lookingFor: c.lookingFor || '', open: true, owner: owner?.username || null, ownerEmail: owner?.email || null };
            }
            const k = db.rankings.filter(r => r.clanId === id || same(r.name)).sort((a, b) => (b.name === name) - (a.name === name) || (a.week < b.week ? 1 : a.week > b.week ? -1 : 0) || a.clanId - b.clanId)[0];
            return k ? { id: k.clanId, name: k.name, tag: k.tag, description: '', lookingFor: '', open: false, owner: null, ownerEmail: null } : null;
        },
        async teamEditClan({ clanId, name, tag, description, lookingFor, action, reason, oldWords, newWords, now }) {
            const clan = db.clans.find(c => c.id === clanId);
            if (clan && db.clans.some(c => c.id !== clanId && c.name === name)) throw unique('clans_name_key');
            if (clan) Object.assign(clan, { name, tag, description, lookingFor });
            const kept = db.rankings.filter(r => r.clanId === clanId);
            for (const r of kept) Object.assign(r, { name, tag });
            const entry = { id: ++seq.teamLog, at: now, kind: 'clan', subject: clanId, action, reason, oldWords, newWords };
            db.teamLog.push(entry);
            return { id: entry.id, clans: clan ? 1 : 0, rankings: kept.length };
        },
        async teamRenamePlayer({ userId, name, reason, oldWords, newWords, now }) {
            const user = db.users.find(u => u.id === userId);
            if (!user) return null;
            if (db.users.some(u => u.id !== userId && u.username.toLowerCase() === name.toLowerCase())) throw unique('users_username_lower');
            user.username = name;
            return store.teamLogAdd({ kind: 'player', subject: userId, action: 'rename', reason, oldWords, newWords, now });
        },
        async teamLogAdd({ kind, subject, action, reason, oldWords, newWords, now }) {
            const entry = { id: ++seq.teamLog, at: now, kind, subject, action, reason, oldWords, newWords };
            db.teamLog.push(entry);
            return entry.id;
        },
        async teamLog(limit) { return [...db.teamLog].sort((a, b) => b.id - a.id).slice(0, limit).map(e => ({ ...e })); },
        async teamLogEntry(id) { const e = db.teamLog.find(x => x.id === id); return e ? { ...e } : null; },

        async sweepAttempts(before, apply) {
            const doomed = [...db.auth].filter(([, r]) => r.since < before).map(([key]) => key);
            if (apply) for (const key of doomed) db.auth.delete(key);
            return doomed.length;
        },
        async sweepEmailCodes(before, apply) {
            const doomed = c => c.expiresAt < before && c.createdAt < before;
            const n = db.codes.filter(doomed).length;
            if (apply) db.codes = db.codes.filter(c => !doomed(c));
            return n;
        },
        async dateUnconfirmed(now) {
            for (const u of db.users) if (u.email && !u.email_verified_at && !u.created_at) u.created_at = now;
        },
        async staleSignups(before) {
            return db.users.filter(u => u.email && !u.email_verified_at && u.created_at > 0 && u.created_at < before && u.game_state === null && !u.last_saved && !db.members.some(m => m.userId === u.id))
                .map(u => ({ id: u.id, username: u.username }));
        },
        async deleteStaleSignup(userId, username, before) {
            const u = db.users.find(x => x.id === userId && x.email && !x.email_verified_at && x.created_at > 0 && x.created_at < before && x.game_state === null && !x.last_saved && !db.members.some(m => m.userId === x.id));
            if (!u) return false;
            db.users = db.users.filter(x => x !== u);
            db.codes = db.codes.filter(c => c.userId !== userId);
            const name = String(username).toLowerCase().slice(0, 64);
            for (const key of [...db.auth.keys()]) if ([`mail:user:${userId}`, `taken:user:${userId}`, `login:name:${name}`].includes(key) || key.startsWith(`login:name:${name}:`)) db.auth.delete(key);
            return true;
        },
        async flaggedAccounts() {
            return db.users.filter(u => u.flags && u.flags !== '[]').map(u => ({ id: u.id, flags: u.flags }));
        },
        async setFlagsIf(userId, was, flagsJson) {
            const u = db.users.find(x => x.id === userId && x.flags === was);
            if (u) u.flags = flagsJson;
            return !!u;
        },
        async sweepFeed(before, apply) {
            const n = db.feed.filter(r => r.at < before).length;
            if (apply) db.feed = db.feed.filter(r => !(r.at < before));
            return n;
        },
        async sweepSnapshots(week, apply) {
            const n = db.snapshots.filter(r => r.week < week).length;
            if (apply) db.snapshots = db.snapshots.filter(r => !(r.week < week));
            return n;
        },
        async sweepAttacks(week, lapsed, apply) {
            const doomed = r => r.week < week && (r.week < lapsed || db.rankings.some(x => x.week === r.week));
            const n = db.attacks.filter(doomed).length;
            if (apply) db.attacks = db.attacks.filter(r => !doomed(r));
            return n;
        },
        async sweepEndless(week, lapsed, apply) {
            const doomed = r => r.week < week && (r.week < lapsed || db.rankings.some(x => x.week === r.week));
            const n = db.endless.filter(doomed).length;
            if (apply) { db.endless = db.endless.filter(r => !doomed(r)); db.endlessKept = db.endlessKept.filter(r => !doomed(r)); }
            return n;
        },
        async closedClanGivers(week) {
            return [...new Set(db.gifts.filter(g => g.week < week && !db.clans.some(c => c.id === g.clanId)).map(g => g.userId))];
        },
        async foldClosedGifts(userId, taken, week, apply) {
            const last = Math.max(0, ...db.gifts.filter(g => g.userId === userId).map(g => g.seq));
            const doomed = db.gifts.filter(g => g.userId === userId && g.week < week && g.seq <= taken && g.seq < last && !db.clans.some(c => c.id === g.clanId));
            if (apply) { foldGifts(doomed); db.gifts = db.gifts.filter(g => !doomed.includes(g)); }
            return doomed.length;
        },

        async claimGifts(userId, now) {
            const waiting = db.rewards.filter(r => r.userId === userId && r.kind === 'gift' && !r.claimedAt);
            for (const r of waiting) r.claimedAt = now;
            return waiting.map(r => ({ id: r.id, kind: r.kind, payload: r.payload }));
        }
    };
    return store;
}

module.exports = { createMemoryStore };
