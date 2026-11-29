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
