// Clan quests (R26, the research loop's P-004; DESIGN §3.18): four a week, the same four kinds, Monday to Monday (UTC).
// Nobody picks, rerolls or claims anything: they fill from what members do anyway, as their saves upload (the server
// reckons each member's part from their first upload of the week, weekly_snapshots, to their latest) and from the clan
// boss's attacks, and they pay by themselves: hall work for the clan's hall, a third at each third of the goal.
//
// Sized from the live game's last full week before them (docs/patch-2026-12.md): skill XP gained, a member's median 3.4
// million (the lowest quarter 1.0 million); Titans 53 (38); dungeon clears, 0 for many and thousands for a few; clan
// attacks, 16 each among those who attacked. Idle Clans sized its quests by the roster and its small clans couldn't
// finish (research loop 048), so a goal counts the members who played this week, never fewer than two; and each member
// counts up to twice their share, so one player can't fill a quest alone. Only members who were in the clan when the week
// began count and are paid, as at the Endless Hydra.

export const CLAN_QUESTS = [
    // (a skill's XP stops at twice level 99's, and work in it goes on: `xpPast` counts what it earns then. Without it the quest gave the most active nothing: in December 2026
    // every hero past stage 1,800 had two to five skills at their last)
    { id: 'work', name: 'Work', icon: 'perk/scholar', metrics: ['totalXp', 'xpPast'], each: 1_000_000, unit: 'skill XP' },
    { id: 'titans', name: 'Titans', icon: 'titan/0', metrics: ['titanKills'], each: 20, unit: 'Titans felled' },
    { id: 'dungeons', name: 'Dungeons', icon: 'mon/Skeleton', metrics: ['dungeonClears'], each: 200, unit: 'dungeon clears' },
    { id: 'boss', name: 'The boss', icon: 'item/Shield/4', attacks: true, each: 8, unit: 'clan boss attacks' }
];

/** A quest pays a third of its reward at each third of its goal. */
export const QUEST_STEPS = 3;
/** Each third pays this much hall work, in seconds (three hours a quest, twelve a week: about what four members give). */
export const QUEST_STEP_WORK = 3600;
/** A goal counts at least this many members. */
export const QUEST_MIN_MEMBERS = 2;
/** A member counts for up to this many times their share. */
export const QUEST_SHARE_CAP = 2;

export const clanQuestById = id => CLAN_QUESTS.find(q => q.id === id) || null;

/** A quest's goal for a clan of `active` members who played this week. */
export const questGoal = (quest, active) => quest.each * Math.max(QUEST_MIN_MEMBERS, Math.floor(Number(active) || 0));

/** What a member's `amount` this week counts for in a quest: never below nothing, at most twice their share. */
export const questPart = (quest, amount) => Math.max(0, Math.min(QUEST_SHARE_CAP * quest.each, Math.floor(Number(amount) || 0)));

/** The thirds a quest has reached (0 to QUEST_STEPS). */
export const questSteps = (done, goal) => (goal > 0 ? Math.max(0, Math.min(QUEST_STEPS, Math.floor((QUEST_STEPS * done) / goal + 1e-9))) : 0);

/**
 * The clan's quests this week from its counted members, each { active, amounts: { <quest id>: amount }, userId }:
 * [{ id, goal, done, steps, parts: { <userId>: part } }], `done` the sum of the parts.
 */
export function questBoard(members) {
    const list = Array.isArray(members) ? members : [];
    const active = list.filter(m => m && m.active).length;
    return CLAN_QUESTS.map(quest => {
        const parts = {};
        for (const m of list) if (m) parts[m.userId] = questPart(quest, m.amounts?.[quest.id]);
        const done = Object.values(parts).reduce((sum, p) => sum + p, 0);
        const goal = questGoal(quest, active);
        return { id: quest.id, goal, done: Math.min(done, goal), steps: questSteps(done, goal), parts };
    });
}

/**
 * A member's amounts this week from their numbers at its start and now, and their clan boss attacks this week. (A number the
 * week's start was kept without counts from nothing: `xpPast` began with the release that brought it, within that week.)
 */
export function questAmounts(start, now, attacks = 0) {
    const n = (m, q) => q.metrics.reduce((sum, k) => sum + Math.max(0, Number(m?.[k]) || 0), 0);
    const amounts = {};
    for (const q of CLAN_QUESTS) amounts[q.id] = q.attacks ? Math.max(0, Math.floor(Number(attacks) || 0)) : start ? Math.max(0, n(now, q) - n(start, q)) : 0;
    return amounts;
}
