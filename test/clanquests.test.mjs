// Clan quests (R26; src/data/clanquests.js): four a week, sized by the members who played, a member counting up to twice
// their share, a third of the reward at each third.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CLAN_QUESTS, QUEST_STEPS, QUEST_MIN_MEMBERS, QUEST_SHARE_CAP, questGoal, questPart, questSteps, questBoard, questAmounts } from '../src/data/clanquests.js';

test('four quests, each sized by the members who played this week, never fewer than two', () => {
    assert.deepEqual(CLAN_QUESTS.map(q => q.id), ['work', 'titans', 'dungeons', 'boss']);
    const titans = CLAN_QUESTS[1];
    assert.equal(questGoal(titans, 0), titans.each * QUEST_MIN_MEMBERS);
    assert.equal(questGoal(titans, 1), titans.each * QUEST_MIN_MEMBERS, 'a clan of one still has a goal two can fill');
    assert.equal(questGoal(titans, 7), titans.each * 7);
});

test('a member counts for up to twice their share, never below nothing', () => {
    const work = CLAN_QUESTS[0];
    assert.equal(questPart(work, -5), 0);
    assert.equal(questPart(work, 300_000), 300_000);
    assert.equal(questPart(work, 1e12), QUEST_SHARE_CAP * work.each);
});

test('a third of the reward at each third of the goal', () => {
    assert.deepEqual([0, 32, 33, 34, 66, 67, 99, 100, 150].map(d => questSteps(d, 100)), [0, 0, 0, 1, 1, 2, 2, 3, 3]);
    assert.equal(questSteps(5, 0), 0);
});

test('the board: one heavy player fills at most twice their share; a clan that played fills its quests', () => {
    const heavy = { userId: 1, active: true, amounts: { work: 1e9, titans: 500, dungeons: 9e4, boss: 21 } };
    const idle = { userId: 2, active: false, amounts: {} };
    const alone = questBoard([heavy, idle]);
    for (const q of alone) assert.equal(q.steps, QUEST_STEPS, `${q.id}: twice a share fills a goal of two`);
    const crowd = Array.from({ length: 6 }, (_, i) => ({ userId: 10 + i, active: true, amounts: {} }));
    const carried = questBoard([heavy, ...crowd]);
    const t = carried.find(q => q.id === 'titans');
    assert.equal(t.goal, 7 * 20);
    assert.equal(t.done, 40, 'one member, twice his share');
    assert.equal(t.steps, 0, 'one player cannot carry seven');
    const busy = questBoard(Array.from({ length: 5 }, (_, i) => ({ userId: i, active: true, amounts: { work: 1.2e6, titans: 25, dungeons: 0, boss: 9 } })));
    assert.deepEqual(busy.map(q => q.steps), [3, 3, 0, 3]);
});

test("a member's amounts: what grew since the week's first upload, the boss's attacks counted", () => {
    const start = { totalXp: 1e6, titanKills: 10, dungeonClears: 5 };
    const now = { totalXp: 3.5e6, titanKills: 40, dungeonClears: 5 };
    assert.deepEqual(questAmounts(start, now, 6), { work: 2.5e6, titans: 30, dungeons: 0, boss: 6 });
    assert.deepEqual(questAmounts(null, now, 2), { work: 0, titans: 0, dungeons: 0, boss: 2 }, 'no upload this week: only attacks');
    assert.deepEqual(questAmounts({ totalXp: 9 }, { totalXp: 3 }, 0).work, 0, 'never below nothing');
});

test('work in a skill that is at its last XP counts for the Work quest, from the first day on', async () => {
    const { Game } = await import('../src/game.js');
    const { grantXp } = await import('../src/systems/progress.js');
    const { powerSummary } = await import('../src/core/power.js');
    const { XP_FOR_MAX_LEVEL } = await import('../src/core/xp.js');
    const T0 = Date.UTC(2026, 11, 9, 12);
    const game = new Game(null, T0);
    const LAST = 2 * XP_FOR_MAX_LEVEL;
    game.state.skills.firemaking.xp = LAST - 100;
    game.state.skills.mining.xp = 5000;
    game.state.skills.combat.xp = LAST + 5e6;
    const before = powerSummary(JSON.parse(JSON.stringify(game.state)), T0);
    grantXp(game, 'firemaking', 1100);
    grantXp(game, 'firemaking', 2000);
    grantXp(game, 'mining', 700);
    grantXp(game, 'combat', 9e6);
    assert.equal(game.state.skills.firemaking.xp, LAST, 'its XP stops where it did');
    assert.equal(game.state.stats.xpPast, 3000, 'what went past is counted, and only a skill\'s at work');
    const raw = JSON.parse(JSON.stringify(game.state));
    const after = powerSummary(raw, T0);
    assert.equal(after.totalXp - before.totalXp, 800);
    assert.equal(questAmounts(before, after).work, 3800);
    const { xpPast, ...early } = before;   // (a week that began before the release that counts it)
    assert.equal(questAmounts(early, after).work, 3800);
    // Combat's own end is the War Tree's: nothing past it is counted
    const { COMBAT_XP_CAP } = await import('../src/core/xp.js');
    game.state.skills.combat.xp = COMBAT_XP_CAP - 10;
    grantXp(game, 'combat', 5e9);
    assert.equal(game.state.stats.xpPast, 3000);
    // it is kept in the save, and a save without it or with nonsense in it starts from nothing
    const { migrateState } = await import('../src/core/state.js');
    const load = s => { const m = migrateState(JSON.parse(JSON.stringify(s)), T0); return m.state || m; };
    assert.deepEqual([load(game.state).stats.xpPast, load(game.state).meta.xpPast], [3000, 3000]);
    for (const bad of [undefined, -5, 'lots', null]) { const s = load({ ...raw, stats: { ...raw.stats, xpPast: bad }, meta: { ...raw.meta, xpPast: bad } }); assert.deepEqual([s.stats.xpPast, s.meta.xpPast], [0, undefined], String(bad)); }
    // a page running the game from before it drops the count as it loads, and not what is in `meta`: nothing of the week is lost
    const { xpPast: gone, ...older } = raw.stats;
    const back = load({ ...raw, stats: older });
    assert.equal(back.stats.xpPast, 3000);
    const again = new Game(back, T0);
    grantXp(again, 'firemaking', 500);
    assert.equal(questAmounts(before, powerSummary(JSON.parse(JSON.stringify(again.state)), T0)).work, 4300);
});

test("on the Clan tab: four cards, the clan's bar and its thirds as pips, and your part; nothing without the server's answer", async () => {
    const { Game } = await import('../src/game.js');
    const { renderClan } = await import('../src/ui/render.js');
    const T0 = Date.UTC(2026, 11, 9, 12);
    const quests = { week: '2026-W50', endsInMs: 3 * 86400000, steps: 3, stepWork: 3600, counted: true,
        list: [{ id: 'work', goal: 2e6, done: 2e6, steps: 3, paid: 3, mine: 2e6, most: 2e6 }, { id: 'titans', goal: 40, done: 35, steps: 2, paid: 2, mine: 30, most: 40 },
            { id: 'dungeons', goal: 400, done: 0, steps: 0, paid: 0, mine: 0, most: 400 }, { id: 'boss', goal: 16, done: 6, steps: 1, paid: 1, mine: 4, most: 16 }] };
    const view = extra => renderClan(new Game(null, T0), { social: { loaded: true, clan: { id: 7, name: 'Wolves', tag: 'WLF' }, members: [], ...extra } }, { loggedIn: true });
    const html = view({ quests });
    assert.equal((html.match(/class="quest-card/g) || []).length, 4);
    assert.match(html, /quest-card done/, 'a quest paid to its last third glows');
    assert.match(html, /35 \/ 40 Titans felled/);
    assert.equal((html.match(/<i class="on"><\/i>/g) || []).length, 6, 'the thirds paid, lit');
    assert.match(html, /yours 2\.00M \(your most\)/);
    assert.match(html, /Each third pays the hall 1 h of work\./);
    assert.match(html, /FI\.about\('clanquests'\)|aboutButton|about-btn/, 'its rules behind a "?"');
    assert.match(view({ quests: { ...quests, counted: false } }), /you count from next week/);
    assert.doesNotMatch(view({}), /quest-card/, 'no answer yet: no panel');
});

test("a clan's level: its hall's room levels added up, on its header and on its row in the list", async () => {
    const { Game } = await import('../src/game.js');
    const { renderClan } = await import('../src/ui/render.js');
    const { HALL_ROOMS, LEVEL_AT } = await import('../src/data/clanhall.js');
    const game = new Game(null, Date.UTC(2026, 11, 9, 12));
    const rooms = Object.fromEntries(HALL_ROOMS.map((r, i) => [r.id, i < 2 ? LEVEL_AT[2] : 0]));   // two rooms at level 3
    const mine = renderClan(game, { social: { loaded: true, clan: { id: 7, name: 'Wolves', tag: 'WLF' }, members: [], hall: { rooms, stage: 1 } } }, { loggedIn: true });
    assert.match(mine, /class="hall-chip clan-level"[^>]*>Lv 6<\/span>/);
    const list = renderClan(game, { social: { loaded: true, clan: null, clans: [{ id: 3, name: 'Hawks', tag: 'HWK', members: 4, level: 9, stage: 1 }] } }, { loggedIn: true });
    assert.match(list, /class="hall-chip clan-level"[^>]*>Lv 9 · /);
    const bare = renderClan(game, { social: { loaded: true, clan: null, clans: [{ id: 4, name: 'Newts', tag: 'NWT', members: 1, level: 0, stage: 0 }] } }, { loggedIn: true });
    assert.doesNotMatch(bare, /clan-level/, 'a clan that built nothing yet shows no level');
});
