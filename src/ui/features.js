// What each place in the game is, as a picture and a few words. One entry serves the card shown when
// the place unlocks, the "next" slot in the sidebar, the banner on its tab and the About card behind
// every "?" button (which is where the old "How it works" paragraphs went). Paintings come from
// assets/paint (docs/art/gemini.md); sprites from the atlas.

import { UNSUNG } from '../data/endboss.js';
import { CLAN_QUESTS, QUEST_MIN_MEMBERS, QUEST_SHARE_CAP, QUEST_STEP_WORK } from '../data/clanquests.js';
import { FEED_DAYS } from '../data/clanfeed.js';
import { FESTIVALS } from '../data/festivals.js';
import { SKILLS } from '../data/skills.js';
import { AUTHORED_STAGES } from '../data/zones.js';
import { BALANCE } from '../core/formulas.js';
import { BASE } from '../core/modifiers.js';
import { ACHIEVEMENT_GLOBAL_BONUS } from '../data/achievements.js';
import { DUNGEON_BOSS_TIME_MS, DUNGEON_CHOICE_MS, TITAN_TIME_MS, TITAN_BONUS, TITAN_LATE_FROM, TITAN_BANK, FRAGMENTS_PER_UNIQUE, DUNGEON_TIER_CLEARS, DUNGEON_TIER_STAGES, SEAL_RECORDS } from '../data/dungeons.js';
import { EVENT_ACTIONS_PER_TOKEN, EVENT_DAILY_CAP } from '../data/events.js';
import { MAX_OBSTACLE_LEVEL } from '../data/agility.js';
import { BAIT_EXTRA_CHANCE } from '../systems/skilling.js';
import { CLAN_ATTACK_SECONDS, CLAN_ATTACKS_PER_DAY, CLAN_ATTACK_BANK, CLAN_GUARD, CLAN_BANNER, CLAN_BOSS, CLAN_POWER, ENDLESS, CLAN_DIVISIONS, WIKI_URL, LEADER_AWAY_DAYS, clanBossHealth } from '../data/social.js';
import { isoWeek, rankedAsTable, clanTableDay } from '../data/social.js';
import { strikeWorth } from '../core/power.js';
import { MASTERY_PER_LEVEL, MASTERY_CHECKPOINTS } from '../data/mastery.js';
import { CAPES } from '../data/capes.js';
import { MAX_UPGRADE, PITY_MARKS, BAG_SIZE, BAG_UPGRADE } from '../data/items.js';
import { TIERS as POTION_TIERS, doseWords } from '../data/potions.js';
import { ANVIL_LEVEL_PER_UPGRADE, FORGE_STEP, PLAIN_XP_SHARE, BENCH_LEVEL_PER_UPGRADE } from '../data/workshop.js';
import { TRIALS_FROM, TRIAL_TIERS, TRIAL_STEP, TRIAL_LADDER, PACTS_FROM, PACT_MAX } from '../data/trials.js';
import { ROW_POINTS, ROWS, RESPEC } from '../data/talents.js';
import { CHARMS } from '../data/charms.js';
import { HALL, HALL_ROOMS, HALL_STAGES, HALL_LEVELS, CLOAK_STAGE, giftWorth } from '../data/clanhall.js';
import { ASCEND_FROM, STAR_BASE, STARS_PER_DECADE, STAR_TOKEN_GAIN, ASCEND_REST_MS } from '../data/ascension.js';
import { CAMP_GOLD } from '../data/camp.js';
import { REST_AFTER_MS } from './saver.js';
import { escapeHtml as esc, shareInWords } from './format.js';

const pc = (value, digits = 0) => `${(value * 100).toFixed(digits).replace(/\.0+$/, '')}%`;
export const ordinal = n => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th'}`;   // 25th, 21st
const secs = ms => Math.round(ms / 1000);
const hours = ms => (ms === 3600000 ? 'an hour' : `${ms / 3600000} hours`);
const andList = list => (list.length > 1 ? `${list.slice(0, -1).join(', ')} and ${list.at(-1)}` : `${list[0] ?? ''}`);
// The clan boss's levels in attacks of an average member (the server sizes them so: data/social.js clanBossHealth), and what
// striking through every opening makes an attack worth at attack speed's cap (core/power.js strikeWorth)
const CLAN_LEVEL_ATTACKS = Array.from({ length: CLAN_BOSS.levels }, (_, i) => Math.round(clanBossHealth(i + 1) / 1000));
const STRIKE_WORTH = strikeWorth(BASE.baseAttackInterval / (1 + BASE.caps.attackSpeed));

/** The clan card's lines on the week's ranking, as this week is ranked: one table from data/social.js CLAN_TABLE, divisions before it. */
function clanRankingPoints(now = Date.now()) {
    const hydra = ENDLESS.name.replace(/^The /, 'the ');
    const awake = 'awake from Saturday 00:00 UTC to the Monday reset, its heads grow back, so it never falls';
    const fights = `Each member who was in the clan when the week began has ${ENDLESS.attacks} fights at it, and the deepest counts: how many of its levels the hit breaks through, each a fifth tougher than the last, so a far stronger hero goes only somewhat deeper. A clan's depth is its best ${ENDLESS.counted} members' together`;
    return rankedAsTable(isoWeek(now))
        ? [`Every week the clans are ranked in one table: most levels felled first, and between clans that felled as many, ${hydra} decides: ${awake}.`,
            `${fights}, and the 1st, 2nd and 3rd of the table wear a crown through the next week.`]
        : [`Every week the clans are ranked. The levels felled put a clan in its division (${CLAN_DIVISIONS.map(d => `${d.name} ${d.min ? `from ${d.min}` : 'below'}`).join(', ')}), and ${hydra} decides inside it: ${awake}.`,
            `${fights}, and the top three of each division wear a crown through the next week. From ${clanTableDay()} all clans stand in one table, and its top three wear the crowns.`];
}

// `art` is the painting, `focus` where its crop looks (CSS background-position), `icon` a sprite key
// or an emoji for small places, `blurb` one line, `points` the rules in a few short lines.
export const FEATURES = {
    combat: { name: 'Combat', art: 'meadow', icon: 'item/Weapon/3', blurb: SKILLS.combat.desc,
        points: [`Your hero fights automatically. Click the monster (or press Space) to strike as well: ${shareInWords(BALANCE.combat.manualHitMult)} of an attack, up to ${1000 / BALANCE.combat.strikeGapMs} a second, and each strike builds a combo of up to +${pc(BALANCE.combat.comboMax * BALANCE.combat.comboDmgPerStack)} damage. A new monster can't be struck until it has landed.`,
            'Every tenth stage is a boss on a timer. Beat it to reach the next zone.', 'If you fall, you go back to the start of the zone (from its first stage, two stages back, never onto a boss), rest at the campfire, and fight on.',
            `Weapons and armour only drop, mostly of the zone's own tier and for the slots you lack. A boss that leaves no upgrade fills a mark of the gold ring round the boss's node; the ${ordinal(PITY_MARKS)} brings a sure piece for your weakest slot.`,
            `Deeper stages teach more. Past combat level ${BALANCE.rewards.xpPace.from}, each kill teaches less the higher you rise (from ${BALANCE.rewards.xpPace.to}, a ${ordinal(BALANCE.rewards.xpPace.slow)} as much), so level 99 is a long road.`] },
    mining: { name: 'Mining', art: 'caves', icon: 'res/copper_ore', blurb: SKILLS.mining.desc,
        points: ['Pick a vein and your hero keeps digging, even while you are away.', 'Ore becomes bars in Smithing. Now and then a gem turns up.'] },
    smithing: { name: 'Smithing', art: 'forge', icon: 'res/copper_bar', blurb: SKILLS.smithing.desc,
        points: ['Smelt: ore becomes bars.', 'Every weapon and piece of armour drops in the fight; Smithing makes the ones you wear stronger.',
            `Anvil (from Smithing ${ANVIL_LEVEL_PER_UPGRADE}): bars and essence reinforce the slots of what you wear, with no top, and reroll a piece's bonuses. Each step takes more bars, more essence and more Smithing: ${ANVIL_LEVEL_PER_UPGRADE} levels a step to +${MAX_UPGRADE}, one past it, up to 99; mastery of a metal takes bars off.`,
            `The levels belong to the slot: every piece you wear there has them. Up to +${MAX_UPGRADE} a level adds 5% of a piece's base stats; past it, each multiplies them by ${FORGE_STEP}.`,
            'A level is priced in the metal of the best piece the slot has held. Salvaged weapons and armour give bars of their metal back.', 'Bars also buy tools in the Shop.'] },
    woodcutting: { name: 'Woodcutting', art: 'forest', icon: 'res/oak_log', blurb: SKILLS.woodcutting.desc, points: ['Logs feed the kitchen fire, tool handles and bows.'] },
    hunting: { name: 'Hunting', art: 'meadow', focus: 'center 62%', icon: 'res/raw_rabbit', blurb: SKILLS.hunting.desc,
        points: ['Game and fish are cooked into food, and food keeps you alive in long fights.', 'The river opens a little after the forest, once the kitchen is in use.',
            `At the river each catch uses one bait, if you have any, for a ${pc(BAIT_EXTRA_CHANCE)} chance of a second fish. Bait drops in the Fever Marsh, the Drowned Ruins and the Frozen Wastes, and the Shop sells it.`] },
    cooking: { name: 'Cooking', art: 'camp', icon: 'res/cabbage_soup', blurb: 'Turns raw meat and fish into food that keeps you alive in combat.',
        points: ['Every dish burns a log, the better the dish the better the log: plain logs for the first dishes, oak, willow, maple and yew after them, magic logs for the finest.', 'In a fight your hero eats when health runs low, and just before a blow that would fell him: food carries him past the monsters that hit too hard to stand.',
            'He spends no food on a blow bigger than his whole health, or on a boss he can\'t bring down before its time runs out.'] },
    firemaking: { name: 'Firemaking', art: 'camp', focus: 'right 70%', icon: 'mon/Magma Slime', blurb: 'Burn logs to light the bonfire.',
        points: [`While the bonfire burns, every skill earns more XP, combat included (from +${pc(BASE.bonfireXp)}, growing with your level).`, `And every skill that makes something may make two at once: a ${pc(BASE.bonfireDouble)} chance at first, up to ${pc(BASE.bonfireDoubleAt99)} at level 99.`, `Each log adds ${BASE.bonfireSecondsPerLogTier} seconds times its tier, up to ${hours(BASE.bonfireMaxMs)}.`] },
    alchemy: { name: 'Alchemy', art: 'lab', icon: 'res/combat_potion_3', blurb: SKILLS.alchemy.desc,
        points: [`Three potions, each in ${POTION_TIERS.length} tiers: the better the herb, the stronger the potion. From tier ${POTION_TIERS[3]} a brew takes two herbs.`,
            'A combat potion is picked on the Combat and Clan tabs, a dungeon potion on the Dungeons tab (a combat potion works there too, at half its strength), a skill potion on every skill\'s tab.',
            `A bottle lasts ${doseWords()} of its work, and the next is drunk as it runs out. The pick shows how long the bottles you carry will last.`] },
    crafting: { name: 'Crafting', art: 'workshop', icon: 'item/Ring/4', blurb: SKILLS.crafting.desc,
        points: ['Jewellery is a precious bar set with a gem. It adds a little attack and defence and carries the most bonuses.', 'Gems turn up while mining and drop from monsters.',
            `Out of gems? A plain piece is the setting alone, a bar and no gem, for ${pc(PLAIN_XP_SHARE)} of the XP of your best gem.`,
            `From level ${BENCH_LEVEL_PER_UPGRADE}, the bench upgrades the jewellery you wear and rerolls its bonuses, with gems of its tier and essence.`] },
    farming: { name: 'Farming', art: 'farm', icon: 'farm/growing', blurb: 'Plots grow on the clock while you do something else.',
        points: ['Seeds are bought with gold when you plant.', 'Herbs go to Alchemy; potatoes, cabbages, pumpkins and starfruit to Cooking.', 'A hoe makes crops grow faster.'] },
    agility: { name: 'Agility', art: 'course', icon: 'item/Boots/3', blurb: 'Build an obstacle course, then run it to train.',
        points: ['Every obstacle is a permanent bonus that survives prestige.', `Each can be upgraded to level ${MAX_OBSTACLE_LEVEL}; its bonus counts once per level.`, 'Replacing one tears the old one down without a refund.'] },
    inventory: { name: 'Inventory', art: 'workshop', icon: 'item/Body/3', blurb: 'Your hero, the gear and everything you carry.', points: ['Tap a piece of gear to see it, wear it, salvage it or sell it.', 'A green arrow marks gear that beats what you wear.', 'Weapons and armour are reinforced at the anvil in Smithing; jewellery at the jeweller\'s bench in Crafting, with gems and essence.', `The bag holds ${BAG_SIZE}, and ${BAG_UPGRADE.slots} more for each upgrade, bought with gold or with essence.`] },
    shop: { name: 'Shop', art: 'market', icon: 'gold', blurb: 'Supplies for gold, tools for bars and logs, perks for skill points.',
        points: ['Supplies are priced in gold by the furthest stage this run has reached: a pack costs about as long in the fight as it takes to gather.',
            `Each pack has a stock of ${BALANCE.shop.stock}, refilled over the hour.`,
            'Tools cost bars and logs. Each tier waits for a level of the skill it serves, and makes that skill faster with more doubles.',
            'Perks are bought with skill points and last forever. A perk\'s levels cost more as it climbs: a point each for the first five, then two, and so on.'] },
    prestige: { name: 'Prestige', art: 'shrine', icon: 'res/essence', blurb: 'Trade a run for permanent power.',
        points: [`Your best stage this run becomes tokens. Each token is +${pc(BASE.tokenAtk, 1)} attack and defence and +${pc(BASE.tokenHp, 1)} health, forever.`,
            `Records make every token stronger: each ${BASE.recordStages} stages of your best ever, each ${BASE.recordSkillLevels} levels of your skills together, each dungeon unique you hold and each Trial tier you clear multiply what tokens give by ${BASE.recordMult}.`,
            `Every prestige you make adds to your Legacy: ×${1 + BASE.legacyPerPrestige} attack, defence and health, multiplied together, forever (an Ascension keeps it).`,
            'Gold, the camp and your stage start over. Skills, gear and materials stay.', `You also earn skill points for perks. After the first prestige, a run lasts at least ${BALANCE.prestige.minRunMs / 60000} minutes.`, 'Prestiges earn your hero a rank, worn as the colour of the cloak.',
            `After ${BALANCE.prestige.autoAfter} prestiges, or two days after your first, the fight's dock gets an Auto switch: it prestiges a run that has spent ${BALANCE.prestige.autoStallMs / 60000} minutes climbing without a new best stage, even while you are away.`] },
    ascension: { name: 'Ascension', art: 'skyreach', icon: 'token', blurb: 'Give up every token for Stars, and climb again faster.',
        points: [`From stage ${ASCEND_FROM}, the prestige dialog offers to ascend: a prestige that also takes your tokens back to nothing.`,
            `It pays Stars: ${STARS_PER_DECADE} for every tenfold of the tokens given up, past ${STAR_BASE.toLocaleString('en-US')}. Each Star makes every prestige pay +${Math.round(STAR_TOKEN_GAIN * 100)}% tokens, forever.`,
            'Your best stage and its records, skills, gear, perks, mastery, Trials and collections all stay.',
            'The first Ascensions each open something new as well: the dialog names it.',
            `After an Ascension it rests for ${ASCEND_REST_MS / 3600000} hours.`] },
    trials: { name: 'Trials', art: 'citadel', icon: 'mon/Mountain Troll', blurb: 'A run under one hard rule, for records that last forever.',
        points: [`From stage ${TRIALS_FROM}, the prestige dialog offers Trials: pick one, and the next run plays under its rule.`,
            `Each Trial has ${TRIAL_TIERS} tiers, ${TRIAL_STEP} stages apart. Reach a tier's stage in the Trial and it is cleared for good: a record, so your tokens grow ×${BASE.recordMult} stronger.`,
            `Past the ${TRIAL_TIERS} tiers each Trial's ladder goes on: a rung at stage ${TRIAL_LADDER.from}, then one every ${TRIAL_LADDER.step} stages, each a record.`,
            `From stage ${PACTS_FROM} a run may take up to ${PACT_MAX} Trials at once, a Pact: all their rules together, and the stage it reaches counts on each one's ladder. A card's heat says how hard its rule is.`,
            'The run earns its tokens as any run does, from the stage it reaches. The next prestige ends the Trial.',
            `Each week one Trial is the week's: open even when its tiers are cleared, and beating your best in it wins a laurel, a record too; in a Pact, a laurel for each Trial it holds, up to ${PACT_MAX} a week.`,
            "A week's laurels you don't win wait one week more: last week's Trial stays open, against your best in it from before that week."] },
    talents: { name: 'War Tree', art: 'armory', icon: 'item/Weapon/6', blurb: 'A talent point for every combat level past 99, in three trees.',
        points: ["Combat's levels go on past 99, each slower to come than the last, and each one brings a talent point.",
            `Three trees: Blade for his attack, Bulwark for staying up, Hunt for the boss's clock, the loot and the climb. A row opens with ${ROW_POINTS} more points in its tree; the last row's capstone takes ${ROW_POINTS * (ROWS - 1) + 1}.`,
            'Bridges run down each tree: a talent opens once one joined to it from above is full, and the bridge turns gold.',
            `Unlearning the whole tree gives every point back, for ${RESPEC.essence.toLocaleString('en-US')} essence the first time and more each time after.`,
            `From the second Ascension your hero keeps two builds, each with all his points. Pick the one for the next run in the prestige dialog: the switch is free, and comes with the prestige.`,
            "The talents' rules stay out of the clan boss's fight."] },
    charms: { name: 'Charms', art: 'charms', icon: 'item/Gloves/3', blurb: 'Kits with charges that make one skill go further.',
        points: ['Each charm opens in the Shop once its skill meets what it eases, and is bought with essence.',
            `A purchase brings its charges (${CHARMS.map(c => `${c.name} ${c.charges}`).join(', ')}); more stack on what is left, and they stay through every prestige.`,
            "Each piece of the charm's work uses a charge: a rock, a bar, a dish, a harvest. Its skill's header shows how many are left.",
            'A weekend event\'s shop sells the charms you have opened for Festival Tokens too.'] },
    clanhall: { name: 'Clan Hall', art: 'clangreathall', icon: 'res/runite_bar', blurb: 'The clan builds a hall together, from what its members make.',
        points: [`Each of its six rooms takes some of what members make: ${HALL_ROOMS.map(r => `the ${r.name} ${r.takesText}`).join('; ')}.`,
            `A gift counts in work, the time its things take to make (a copper bar ${giftWorth('copper_bar')} seconds, a runite bar ${Math.round(giftWorth('runite_bar'))}), so everyone's hour of work counts the same. Each member gives up to ${HALL.weeklyHours} hours of work a week.`,
            `Each room has ${HALL_LEVELS} levels, taking ${HALL.levelHours.slice(0, -1).join(', ')} and ${HALL.levelHours.at(-1)} hours of work in turn, and every level gives every member a bonus while they stay in the clan. A level of ${HALL_ROOMS.map(r => `the ${r.name}: ${r.text(1)}`).join('; ')}.`,
            `As its rooms are built the hall grows: ${HALL_STAGES.slice(1).map((st, i) => `the ${st.name} at ${st.levels}${i ? '' : ' room levels'}`).join(', ')} (every room built). Each stage brings more colours and emblems for the clan's banner, which its leader picks.`,
            `From the ${HALL_STAGES[CLOAK_STAGE].name}, a member who has given ${HALL.cloakHours} hours of work wears the clan's cloak, in its colour, if they like.`,
            'Nothing decays, and gifts stay with the clan: a member who leaves leaves theirs behind.'] },
    achievements: { name: 'Achievements', art: 'hall', icon: 'uniq/goblin_crown', blurb: 'A trophy for every deed, with a reward that lasts forever.',
        points: [`Every medal has its own reward, and each one also adds +${pc(ACHIEVEMENT_GLOBAL_BONUS)} attack, defence and skill speed.`, 'The bestiary counts every kind of monster you defeat, with a star at 10, 100 and 1,000. Tap one for its card: past stage ' + AUTHORED_STAGES + ' your hero can hunt it there, up to its next star, or a whole land.',
            'With every kind of a land at three stars, your portrait can stand in it (Settings).', 'Pets, unique items and every kind of gear you find are kept here too. Some medals stay secret until earned.'] },
    dungeons: { name: 'Dungeons', art: 'dungeon', icon: 'mon/Skeleton', blurb: 'Elite monsters, a chest at the end and pieces of unique gear.',
        points: [`A row of elites, then a boss with a ${secs(DUNGEON_BOSS_TIME_MS)} second timer, fought with the gear you walk in with.`, 'Dying, leaving or running out of time loses the run.', `Every clear opens a chest with a fragment: ${FRAGMENTS_PER_UNIQUE} fragments make the dungeon's unique item. Each unique is a record the moment it is found: it makes your tokens stronger for good, kept or not.`, `After the first clear you choose: keep going (it runs again and again until you leave) or end the dungeon. With no answer in ${secs(DUNGEON_CHOICE_MS)} seconds, it keeps going.`, 'Clear counts unlock permanent bonuses.',
            `With ${DUNGEON_TIER_CLEARS} clears in every dungeon and their eight uniques in hand, hand the uniques in for a Seal, worth ${SEAL_RECORDS} records. The dungeons go ${DUNGEON_TIER_STAGES} stages deeper, with a rule for their monsters and new uniques; their clears, fragments and milestones start again: the bonuses already earned stay, and the new tier's add to them.`] },
    titan: { name: 'The Titan', art: 'titan', icon: 'titan/0', blurb: `Once an hour: a ${secs(TITAN_TIME_MS)} second damage race.`,
        points: ['Deal as much damage as you can before the time runs out. Clicking helps.', `Each Titan you bring down is gone for good and leaves +${pc(TITAN_BONUS.atkMult)} attack and health. From the ${TITAN_LATE_FROM + 1}st, they stand closer together and leave half as much.`,
            `One attempt an hour; unused ones wait for you, up to ${TITAN_BANK}.`, 'When the fight is over, your hero goes back to what he was doing.'] },
    // the Unsung (data/endboss.js), on the Dungeons tab and the map
    unsung: { name: UNSUNG.place, art: UNSUNG.art, icon: 'crown', blurb: 'A door beside the stair, and what the Choir was singing to sleep.',
        points: [`One boss, in one fight of ${UNSUNG.timeMs / 60000} minutes, begun by you. At half its health it rises, and hits ${UNSUNG.risenBlow} times as hard.`,
            `It is as strong as the bosses a tenth past its door: at stage ${UNSUNG.from.toLocaleString('en-US')}, a hero of about ${Math.round(UNSUNG.from * UNSUNG.reach).toLocaleString('en-US')} fells it.`,
            'Its blows count again, so bring food, or a War Tree build that stays up. Your camp counts too: go in at the end of a run, at your wall.',
            'There is no limit on the tries, and losing costs nothing: your hero goes back to what he was doing.',
            `Its fall is a record, so your tokens grow ×${BASE.recordMult} stronger, and leaves you its crown. An Echo of it then stands ${UNSUNG.step.toLocaleString('en-US')} stages deeper.`] },
    // the clan's quests this week (data/clanquests.js), on the Clan tab
    clanquests: { name: 'Clan quests', art: 'clanhall', icon: 'perk/scholar', blurb: 'Four goals a week, filled by what the clan does anyway, paying the hall.',
        get points() { return [`Four quests every week, Monday to Monday (UTC): ${CLAN_QUESTS.map(q => q.unit).join(', ')}. They fill from what members do anyway, as their saves upload: nobody picks or claims anything.`,
            `A goal counts the members who played this week, never fewer than ${QUEST_MIN_MEMBERS}, and each member counts for up to ${QUEST_SHARE_CAP} times their share.`,
            `Each third of a goal pays the clan's hall ${QUEST_STEP_WORK / 3600} hour of work, to the room furthest behind. A member counts from the first week that begins with them in the clan.`]; } },
    // the calendar's festivals (data/festivals.js), on the Events tab: Midwinter first
    festival: { name: 'Festivals', art: 'frost', icon: 'res/starfruit', blurb: 'A few times a year, a festival of a fortnight beside the weekend events.',
        get points() { return FESTIVALS.flatMap(fx => [`${fx.icon} ${fx.name} opens on ${fx.day} ${['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'][fx.month]}. Begin it when you choose within ${fx.startWithin} days, or it begins by itself after them; it runs ${fx.days} days from then.`]).concat([
            'While it runs: its bonuses on top of a weekend event\'s, Festival Tokens every day (the same daily most), the event shop open with its cloak, and its own milestones.']); } },
    events: { name: 'Events', art: 'festival', icon: 'res/starfruit', blurb: 'A festival every weekend, with its own tokens and shop.',
        points: ['One event runs each weekend, Friday to Monday (UTC), and brings its own bonuses.', `Every ${EVENT_ACTIONS_PER_TOKEN} actions or kills earn a Festival Token, up to ${EVENT_DAILY_CAP} a day.`, 'Tokens keep between events. The event shop opens while one runs.'] },
    clan: { name: 'Clan', art: 'clanhall', icon: 'item/Shield/4', blurb: 'Join a clan and fight a weekly boss together.',
        get points() { return [`Each week the clan fights one shared boss, a land's ruler. Each time it falls it comes back the next day (midnight UTC) a level stronger, ${CLAN_BOSS.levels} levels at most, and its levels take about ${andList(CLAN_LEVEL_ATTACKS)} attacks of an average member. Monday brings a new one.`,
            `Every member's attack counts. The deeper your best stage against your clan's, the more: four times as deep counts twice as much, and no one counts more than ${CLAN_POWER.max / CLAN_POWER.min} times another. The boss's health is shown in your own hits, so a stronger attack or better gear doesn't take more of it: your depth, your strikes and your combat potion do.`,
            `An attack is a ${CLAN_ATTACK_SECONDS} second fight against it, by your hero at his best of the past seven days, so it doesn't matter where in a run you attack. Strike when its guard drops: only then do strikes land, ${CLAN_GUARD.mult} times as hard. Striking fast through every opening makes an attack worth about ×${STRIKE_WORTH.toFixed(2)} one you only watch (at full attack speed; more for a hero who swings slower). The War Tree's rules, Patient Hunter's seconds among them, stay out of it.`,
            `${CLAN_ATTACKS_PER_DAY} attacks a day; those not used wait, up to ${CLAN_ATTACK_BANK}. The server works out the damage from your saved hero.`,
            `Each level felled raises the clan banner for every member, fought or not, until the week ends: ×${CLAN_BANNER[1]} attack, defence and health at the first, ×${CLAN_BANNER[CLAN_BANNER.length - 1]} at the last. The more members fight, the further it goes. Joined mid-week, it is yours from Monday (a clan's first week, at once).`,
            ...clanRankingPoints(),
            `A clan's owner who hasn't played for ${LEADER_AWAY_DAYS} days hands it to the longest-serving member who plays.`,
            `Clan life lists members' moments as their games upload: a new best stage at each hundred, a skill at 99, a pet, a unique, Trial tiers, an Ascension, the Unsung's fall. Each stays ${FEED_DAYS} days.`]; } },
    // behind the "?" of the hero's power panel (ui/render.js renderPowerModal; systems/powerledger.js)
    power: { name: 'Sources of power', art: 'armory', focus: 'center 62%', icon: 'item/Weapon/6', blurb: "What each source adds to your hero's attack, defence and health, right now.",
        points: ["Each share is that source's part of how far your hero can climb: its attack counted in the stages it is worth against a boss's clock, its defence and health in the stages they are worth against a boss's blow.",
            'Sources multiply one another, so a share is not a share of the numbers on top: gear at 40% can be a hundred times your attack.',
            'Only what works on him right now is listed: a potion while a dose runs, the camp until your next prestige, the clan banner until Monday.',
            'Crits, attack speed, dodge and lifesteal are left out: they shape a fight, not these three numbers. Tap a row to see what it multiplies.'] },
    settings: { name: 'Settings', icon: 'gear', blurb: 'Saves, sound and motion.', points: [] },
    // behind the "?" of Settings' options: what the game offers, said in one place (GAG: players don't look for options)
    accessibility: { name: 'Accessibility', art: 'study', focus: 'center 45%', icon: 'gear', blurb: 'Ways to make the game fit you, all in these options.',
        points: ["Motion: Reduce motion stills the fight, the numbers and the cards, and your device's own setting counts too. Effects, under it, turns them off one by one.",
            `Battery saver: left alone for ${REST_AFTER_MS / 1000} seconds, the game draws fewer frames and its glows stand still. On by default on phones, for each device.`,
            'Sound: Sound and, on a phone with a motor, Vibration have a switch each. Blows heard plays every hit, or only crits and kills.',
            'Reading: Text size goes to 150% on each device, and pinch zoom works. Big numbers, once you have them: letters (1.23B), Mixed (letters up to No, then 1.23e33) or Scientific (1.23e9).',
            'Keys: Tab moves between controls, Enter or Space presses one, Esc closes a dialog or folds the fight. In the fight Space strikes and M opens the map; Keyboard shortcuts turns those two off.',
            `Hold to strike, once you have struck: a press held on the monster, or Space held, strikes as often as clicking could (one every ${BALANCE.combat.strikeGapMs / 1000} s). Off unless chosen, on each device.`,
            'Screen readers: every control is named, the fight has a summary under the heading "The fight in words", and what the screen tells in passing is read out one polite line at a time.',
            'On a phone a tap on a number or a picture shows its tip, and a long press a button\'s. Rarity is told by pips as well as colour.'] },
    // behind the "?" of Settings' line while the account is flagged (the server's check, api/index.js; the 1% is its FLAGGED_ATTACK_SHARE)
    flagged: { name: 'A flagged account', icon: 'gear', blurb: "One of your saves showed numbers the game's check doesn't allow.",
        points: ['While your account is flagged, each clan attack counts for at most 1% of the boss, your fights at the Endless Hydra stay out of the clan ranking, and you are left off the leaderboards.',
            'Your game plays and saves as always, and nothing is taken away.',
            "A save is flagged for numbers no save can reach. One that only grew faster than the check allows is looked at by the team first, and never flagged by itself.",
            'A flag lasts 30 days from the save that showed the numbers.',
            "Think it's a mistake? Tell the team on the Discord, with your username."] },
    camp: { name: 'Camp', art: 'camp', icon: 'mon/Magma Slime', blurb: 'Upgrades for this run, bought with gold.',
        points: ['The whetstone, the armour rack and the hearth multiply your attack, defence and health.', 'The camp is packed up when you prestige, so every run is a climb.',
            `Once you have gone far, ${CAMP_GOLD.from} levels of each follow your best stage in price: each run buys its camp again as it nears its best.`,
            `The levels never end: the others cost a set price in gold, ×${CAMP_GOLD.growth} the last, so the deeper you go, the more of them a run buys.`,
            'The cheaper of the two kinds always comes next, so a price never drops.'] },
    mastery: { name: 'Mastery', art: 'caves', icon: 'res/diamond', blurb: 'Every action gets better the more you do it.',
        points: [`Each mastery level adds +${pc(MASTERY_PER_LEVEL.speed, 1)} speed to that action.`, `Gathering and cooking also gain +${pc(MASTERY_PER_LEVEL.double, 2)} chance of a double; recipes gain +${pc(MASTERY_PER_LEVEL.preserve, 1)} chance to keep the ingredients.`,
            `At ${MASTERY_CHECKPOINTS.map(c => `${Math.round(c.at * 100)}%`).join(', ')} of a skill's whole mastery, every action of it gets faster: ${MASTERY_CHECKPOINTS.map(c => `+${Math.round(c.speed * 100)}%`).join(', ')}.`, 'Mastery is permanent.'] },
    minigames: { name: 'A chance to play', art: 'forest', icon: 'res/topaz', blurb: 'Every few minutes of work, a short game appears.',
        points: [`Win it and that skill works ×${BALANCE.minigame.speedMult} as fast for ${secs(BALANCE.minigame.boostMs)} seconds; when it ends, a line says what it added.`,
            `Hit the zone's gold centre, or hold the heat or the brew in its band without slipping once, for a Perfect: ${secs(BALANCE.minigame.perfectMs)} seconds more, and always a find. An ordinary win brings one about one time in ${Math.round(1 / BALANCE.minigame.findChance)}: a gem, a bird's nest, game or bait, dishes, potions, or a longer bonfire.`,
            'Better resources play faster and narrower, and their finds are worth more; every level you have above one makes it easier.',
            `A chance waits ${secs(BALANCE.minigame.opportunityWindowMs)} seconds, with a chime you can turn off in Settings. Each win in a row makes the next boost ${secs(BALANCE.minigame.streakMs)} seconds longer. Letting a chance pass costs nothing; a miss or a skip ends the streak. Playing keeps your Focus.`] }
};

// Every skill's card ends with what its 99 brings: its cape (data/capes.js), worn by the hero.
for (const cape of CAPES) FEATURES[cape.skill]?.points?.push(`At level 99, the ${SKILLS[cape.skill].name} cape: ${cape.perk.charAt(0).toLowerCase()}${cape.perk.slice(1)}, for good.`);

// Each weekend event's sprite: the harvest, the Titan, a pickaxe, a bar from the guild halls, gold, a fox.
export const EVENT_ART = { harvest_festival: 'res/pumpkin', titans_fury: 'titan/0', miners_rush: 'tool/pickaxe', guild_fair: 'res/mithril_bar', gold_fever: 'gold', lucky_paws: 'pet/scout' };

// Each land's one line, said once: on the card that greets the hero's first step into it.
export const ZONE_LINES = {
    meadow: 'Wildflowers, a windmill, and slimes in the long grass.',
    forest: 'Old trees that whisper, and wolves that listen.',
    caves: 'Crystals glow in the dark, and something is mining them.',
    marsh: 'Warm mud, thick air, and a hydra in the reeds.',
    highland: 'Thunder on the peaks, where the orcs keep their warbands.',
    ruins: 'A sunken city where the drowned still keep watch.',
    volcano: 'The mountain breathes fire, and a drake sleeps inside it.',
    frost: 'Endless ice, and a titan frozen at its heart.',
    skyreach: 'A spire above the clouds, where the storms are born.',
    abyss: 'The edge of the world, falling forever into the dark.'
};

// Each dungeon's painting (assets/paint): on its card, and behind its fight (src/ui/scene.js).
export const DUNGEON_ART = { goblin_warren: 'warren', crystal_depths: 'depths', orc_stronghold: 'stronghold', dragons_lair: 'lair', void_citadel: 'citadel', abyssal_maw: 'maw',
    sunken_necropolis: 'necropolis', hellforge: 'hellforge' };

/** The inline style that puts painting `name` behind an element (as --art, with its focus). */
export const paintStyle = (name, focus = 'center 70%') => `--art:url(assets/paint/${name}.webp);--art-at:${focus}`;

/** A place's painting (assets/paint): a zone's and a stratum's are named by it, a dungeon's above. */
export const placeArt = id => DUNGEON_ART[id] || id;

/** What an Ascension opens besides its Stars (data/ascension.js ascensionOpens), with its picture: the prestige dialog's line and the Ascension's card. */
export const ASCENSION_OPENS = {
    trial: { icon: 'item/Shield/6', text: 'Opens Hold the Line, a ninth Trial', name: 'A ninth Trial: Hold the Line' },
    build: { icon: 'item/Weapon/6', text: 'Opens a second War Tree build', name: 'A second War Tree build' },
    shield: { icon: 'item/Shield/5', text: 'Opens Shield Arm, a tenth Trial', name: 'A tenth Trial: Shield Arm' },
    deeper: { icon: 'item/Boots/7', text: 'Your runs then start at a fifth of your best stage', name: 'Runs start at a fifth of your best stage' }
};

// Each "?" card's page on the player wiki (wiki/content, wiki/pages), its foot's "More on the wiki" link: the card says the
// rules in a few lines, the page says all of them, with the numbers (test/wiki.test.mjs checks every one lands).
export const WIKI_PAGES = {
    combat: '/combat', camp: '/camp', dungeons: '/dungeons', titan: '/titan', unsung: '/the-cradle', inventory: '/equipment', shop: '/shop', charms: '/shop#charms',
    prestige: '/prestige', ascension: '/ascension', trials: '/trials', talents: '/talents', mastery: '/mastery', achievements: '/medals', power: '/combat#sources-of-power',
    events: '/events', festival: '/events#on-the-calendar', clan: '/clans', clanhall: '/clans#the-clan-hall', clanquests: '/clans#clan-quests', minigames: '/mini-games',
    flagged: '/faq#settings-says-my-account-is-flagged-what-does-that-mean',
    accessibility: '/accessibility',
    ...Object.fromEntries(Object.keys(SKILLS).filter(id => id !== 'combat').map(id => [id, `/skills/${id}`]))
};
/** The wiki page behind a "?" card, as an address, or '' where it has none. */
export const wikiUrl = id => (WIKI_PAGES[id] ? `${WIKI_URL}${WIKI_PAGES[id]}` : '');

// The 'prestige' unlock has no tab of its own: its card goes to the fight, whose dock holds Prestige (and
// where the guide's hand points at it the first time); the Shop shows it too.
export const FEATURE_TAB = { prestige: 'combat', titan: 'dungeons', unsung: 'dungeons', camp: 'combat', mastery: null, minigames: null };

/**
 * The tab a fight is on: the Dungeons tab for the fights begun there, a dungeon run and the Titan, the Clan tab
 * for the clan boss, and the Combat tab for every other (the owner, October 2026: mid-run the Dungeons tab showed
 * the list as if no run were on, a Titan felled took the screen to Combat, and after a clan attack the screen went
 * on to the stages instead of back to the Clan tab). A fight there that just ended while watched keeps the tab a
 * moment, for its end to show (ui.dungeonHoldUntil, ui.clanHoldUntil; without `ui`, no moment is counted).
 */
export function fightTab(game, ui) {
    const mode = game.state.combat.mode;
    if (mode === 'clan' || (ui?.clanHoldUntil || 0) > game.now) return 'clan';
    return mode === 'dungeon' || mode === 'titan' || mode === 'unsung' || (ui?.dungeonHoldUntil || 0) > game.now ? 'dungeons' : 'combat';
}

export const feature = id => FEATURES[id] || { name: id.charAt(0).toUpperCase() + id.slice(1), icon: '🔓', blurb: '', points: [] };
export const artUrl = id => (FEATURES[id]?.art ? `assets/paint/${FEATURES[id].art}.webp` : '');

/** The inline style that puts a feature's painting behind an element (as --art, with its focus). */
export function artStyle(id) {
    const f = FEATURES[id];
    return f?.art ? `--art:url(${artUrl(id)});--art-at:${f.focus || 'center 70%'}` : '';
}

/** The About card: the painting, the name, one line, and the rules in a few short points. */
export function renderAboutCard(id, { button = 'Got it' } = {}) {
    const f = feature(id);
    return `<div class="modal-content narrow about-card">
        ${f.art ? `<div class="about-art" style="${artStyle(id)}" aria-hidden="true"></div>` : ''}
        <div class="modal-header">${esc(f.name)}</div>
        ${f.blurb ? `<p class="about-blurb">${esc(f.blurb)}</p>` : ''}
        ${f.points?.length ? `<ul class="about-points">${f.points.map(p => `<li>${esc(p)}</li>`).join('')}</ul>` : ''}
        ${wikiUrl(id) ? `<p class="about-wiki"><a href="${esc(wikiUrl(id))}" target="_blank" rel="noopener">More on the wiki</a></p>` : ''}
        <div class="modal-footer"><button class="modal-btn btn-confirm" onclick="FI.closeModal()">${esc(button)}</button></div>
    </div>`;
}

/** The small "?" that opens a feature's About card. */
export function aboutButton(id) {
    return `<button class="about-btn" onclick="event.stopPropagation(); FI.about('${id}')" aria-label="About ${esc(feature(id).name)}" title="How it works">?</button>`;
}
