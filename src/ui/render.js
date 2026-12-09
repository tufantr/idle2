// All DOM rendering. Renderers are pure functions of (game, ui) returning HTML strings; the
// active tab is re-rendered on a short interval, and a few live elements (progress bars, HP)
// are patched every frame. Nothing in here mutates game state — handlers call window.FI.

import { clanQuestById } from '../data/clanquests.js';
import { SKILLS, SKILL_IDS, NON_COMBAT_SKILLS, GATHERING_SKILLS } from '../data/skills.js';
import { RESOURCES, orderedByTier, foodsByHealing, foodHeal, sellValue } from '../data/resources.js';
import { POTIONS, TIERS, potionsFor, potionsForSlot, potionEffectText } from '../data/potions.js';
import { doseMs } from '../systems/potions.js';
import { SMELTING_RECIPES, JEWEL_BARS, GEM_TIERS, TOOLS, TOOL_SPEED_PER_TIER, TOOL_DOUBLE_PER_TIER, PLAIN, METALS, forgeMult } from '../data/workshop.js';
import { anvilCost, onAnvil, forgeLevel, forgeStepGain, practiseCost } from '../systems/anvil.js';
import { benchCost, onBench, benchLevel, benchSlotOf } from '../systems/bench.js';
import { SMITHING_TYPES, CRAFTING_TYPES, SMITHING_BAR_COST, TYPE_NAMES, TYPE_ICONS, EQUIP_SLOTS, TYPE_SLOTS, RARITIES, TIER_WEAR_LEVEL, AUTO_SALVAGE_OPTIONS, GEAR_TIERS, CODEX_TYPES, CODEX_SIZE } from '../data/items.js';
import { PERKS, GOLD_SHOP, perkLevelCost } from '../data/perks.js';
import { ACHIEVEMENTS, ACHIEVEMENT_GLOBAL_BONUS, medalShown, achievementById } from '../data/achievements.js';
import { isUnlocked, nextGoals, goalProgress } from '../data/unlocks.js';
import { ZONES, zoneForStage, STAGES_PER_ZONE } from '../data/zones.js';
import { stratumById, roman } from '../data/strata.js';
import { SPEAKING_LORDS, actById, storyWords } from '../data/story.js';
import { dungeonAtWall } from '../systems/wall.js';
import { levelProgress, levelForXp, MAX_LEVEL } from '../core/xp.js';
import { actionInterval, skillLevel, bonfireBonus, bonfireDouble, bonfireLit, skillLevelsTotal, SKILL_RECORDS_MAX, legacyMult } from '../core/modifiers.js';
import { describeAffix, itemSellValue, tokensForStage, BALANCE } from '../core/formulas.js';
import { canComplete, resolveAction, intervalFor, actionXp } from '../systems/skilling.js';
import { masteryProgress, masteryBonus, skillMastery } from '../systems/mastery.js';
import { MASTERY_SKILLS, MASTERY_MAX_LEVEL, MASTERY_CHECKPOINTS, masteryShare, checkpointsAt, forgeKey } from '../data/mastery.js';
import { CHALLENGE_MS, PERFECT_SHARE, hasOpportunity, animatedPosition, minigameConfig, bandAt } from '../systems/minigame.js';
import { toolsOnOffer, toolPurchase, toolReady } from '../systems/tools.js';
import { goldShopPrice, goldShopOpen, goldShopStock, canWear, isUpgrade, salvagePreview, bagSize, bagUpgradePrice, bagUpgradeEssence, findUpgrade, gearIsLocked, weakerInBag, bagByWorth, upgradesWaiting } from '../systems/inventory.js';
import { judgeOf, wallJudge } from '../systems/worth.js';
import { nextCampCost, campPrice } from '../systems/camp.js';
import { achievementProgress } from '../systems/progress.js';
import { DUNGEONS, dungeonById, DUNGEON_MILESTONES, FRAGMENTS_PER_UNIQUE, TITAN_TIME_MS, TITAN_UNLOCK_STAGE, TITAN_BONUS, DUNGEON_CHOICE_MS, titanBonusUnits, dungeonAt, dungeonTierInfo, dungeonBossTime, uniqueAt, parseUniqueKey, DUNGEON_TIER_CLEARS, DUNGEON_TIER_STAGES, SEAL_RECORDS } from '../data/dungeons.js';
import { dungeonUnlocked, titanReady, titanCharges, titanUnlocked, titanLevel, titanEnemy, fightPreview, dungeonPreview, ownsUnique, choosingAfterClear, dungeonTier, dungeonNow, sealProgress, sealsOf, foundUnique } from '../systems/dungeon.js';
import { PETS, PET_BASE, companionPet, petById, petSprite, petToFind, bossPetOf, BOSS_PET_HOURS, GILDED_PET_ODDS, petGilt } from '../data/pets.js';
import { FARMING_PLOTS, CROPS, cropById } from '../data/farming.js';
import { AGILITY_SLOTS, obstacleById } from '../data/agility.js';
import { plotUnlocked, seedCost, growTime, plotReady } from '../systems/farming.js';
import { obstacleCost, courseDef, obstacleLevel, upgradeInfo } from '../systems/agility.js';
import { BAIT_EXTRA_CHANCE } from '../systems/skilling.js';
import { DISCORD_INVITE, WIKI_URL, ALBUM_URL, CONTACT_EMAIL, clanReportHref, clanBossFor, CLAN_BANNER, ENDLESS, CLAN_DIVISIONS } from '../data/social.js';
import { EVENTS, EVENT_DAILY_CAP, EVENT_MILESTONES, EVENT_SHOP, FESTIVAL_CLOAK_COST } from '../data/events.js';
import { eventStatus } from '../systems/events.js';
import { festivalNow, runningFestival, openFestival } from '../systems/festivals.js';
import { FESTIVALS } from '../data/festivals.js';
import { DAILY_MAX_BANKED, GREAT_CRATE_EVERY, cratesTowardGreat } from '../systems/daily.js';
import { listBackups } from '../core/save.js';
import { BASE } from '../core/modifiers.js';
import { fmt, fixed, numbersIn, pct, seconds, duration, escapeHtml as esc, gainWords, gainMarkup, stagesWords, seenWords } from './format.js';
import { sprite, heroSprite, dollSprite, dollPet, itemSpriteKey, slotSpriteKey, resIcon, toolIcon, monsterSpriteKey, glyph, coinIcon, clanCloakKey, petFigure } from './sprites.js';
import { STAGE_SKILLS } from './stage.js';
import { CARD_ART } from '../data/cardart.js';
import { rankFor, nextRank, RANKS } from '../data/ranks.js';
import { LOOKS, lookOpen, lookForMedal } from '../data/looks.js';
import { CAPES, capeFor, capeEarned, capesEarned, capeWorn, festivalCloaksOwned, CLAN_CLOAK, capeTrimmed, TRIM_XP } from '../data/capes.js';
import { HALL, HALL_ROOMS, HALL_STAGES, HALL_LEVELS, LEVEL_AT, ROOM_SECONDS, WEEKLY_SECONDS, CLOAK_STAGE, BANNER_COLOURS, BANNER_EMBLEMS, bannerColour, bannerEmblem, roomLevel, hallLevels, hallRoom, giftWorth, roomTakes } from '../data/clanhall.js';
import { HERO_NAME_MAX, withArticle } from '../core/text.js';
import { BESTIARY, BESTIARY_SIZE, BESTIARY_MAX_STARS, KILL_STARS, starsFor, nextStarAt, bestiaryStars, landOf, landKnown, landsKnown } from '../data/bestiary.js';
import { huntBlock, huntMs, landPrey } from '../systems/hunt.js';
import { UNSUNG, UNSUNG_WORDS, doorName, doorAfter } from '../data/endboss.js';
import { MUSIC_READY, musicVolume } from '../data/music.js';
import { unsungFalls, unsungDoor, unsungOdds, doorInSight, doorOpen } from '../systems/endboss.js';
import { FIGHT_NAMES, specialFight } from '../systems/resume.js';
import { FEATURES, feature, artStyle, aboutButton, DUNGEON_ART, EVENT_ART, ASCENSION_OPENS, paintStyle, placeArt, fightTab } from './features.js';
import { seen } from '../systems/disclosure.js';
import { campOnOffer } from '../systems/guide.js';
import { trialBoard, trialsOpen, activeTrials, pactSize } from '../systems/trials.js';
import { ascensionOpen } from '../systems/ascension.js';
import { starGain, ascensionOpens } from '../data/ascension.js';
import { completion } from '../systems/completion.js';
import { powerLedger, powerShares } from '../systems/powerledger.js';
import { skillPace, materialsLast } from '../systems/rates.js';
import { TRIALS, TRIAL_TIERS, trialBite, trialById } from '../data/trials.js';
import { TREES, TALENTS, ROWS, talentById, treeById, rowOpensAt, respecPrice, talentBlock, talentParents, bridgeOpen } from '../data/talents.js';
import { warLevel, talentPoints, talentPointsSpent, talentRank, learnBlock, buildsOpen, buildNow, buildNext, asBuild } from '../systems/talents.js';
import { charmForSkill, CHARM_TOKEN_COST } from '../data/charms.js';
import { vibrationOn, EFFECTS, effectOn, NOTATIONS, TEXT_SIZES } from '../data/settings.js';
import { charmsOnOffer, charmCharges } from '../systems/charms.js';
import { combatProgress, MAX_COMBAT_LEVEL } from '../core/xp.js';
import { VERSION } from '../version.js';

// The menu's order. The clan comes first (the online side, the heart of the game), then the shop and
// the bag (the owner's order), in a group of their own above the headings; the rest follow by group.
export const TABS = [
    { id: 'clan', name: 'Clan', icon: '🛡️', group: 'TOP' },
    { id: 'shop', name: 'Shop', icon: '🔮', group: 'TOP' },
    { id: 'inventory', name: 'Inventory', icon: '🎒', group: 'TOP' },
    { id: 'combat', name: 'Combat', icon: '⚔️', group: 'COMBAT' },
    { id: 'dungeons', name: 'Dungeons', icon: '🏰', group: 'COMBAT' },
    { id: 'mining', name: 'Mining', icon: '⛏️', group: 'SKILLS', skill: 'mining' },
    { id: 'woodcutting', name: 'Woodcutting', icon: '🌳', group: 'SKILLS', skill: 'woodcutting' },
    { id: 'hunting', name: 'Hunting', icon: '🏹', group: 'SKILLS', skill: 'hunting' },
    { id: 'cooking', name: 'Cooking', icon: '🍳', group: 'SKILLS', skill: 'cooking' },
    { id: 'firemaking', name: 'Firemaking', icon: '🔥', group: 'SKILLS', skill: 'firemaking' },
    { id: 'alchemy', name: 'Alchemy', icon: '🧪', group: 'SKILLS', skill: 'alchemy' },
    { id: 'farming', name: 'Farming', icon: '🌾', group: 'SKILLS', skill: 'farming' },
    { id: 'smithing', name: 'Smithing', icon: '⚒️', group: 'SKILLS', skill: 'smithing' },
    { id: 'crafting', name: 'Crafting', icon: '💍', group: 'SKILLS', skill: 'crafting' },
    { id: 'agility', name: 'Agility', icon: '🤸', group: 'SKILLS', skill: 'agility' },
    { id: 'achievements', name: 'Achievements', icon: '🏆', group: 'MANAGEMENT' },
    { id: 'events', name: 'Events', icon: '🎉', group: 'MANAGEMENT' },
    { id: 'settings', name: 'Settings', icon: '⚙️', group: 'MANAGEMENT' }
];

const rarityColor = id => RARITIES.find(r => r.id === id)?.color || '#e2e8f0';
const res = id => RESOURCES[id];
const resTag = (id, qty = null) => `<span class="res-tag" style="color:${res(id)?.color || '#e2e8f0'}">${resIcon(id)} ${qty !== null ? `${fmt(qty)}× ` : ''}${esc(res(id)?.name || id)}</span>`;

// The two halves of one switch: the fight fills the screen, or sits in the page. Drawn, because the
// one glyph there is for this (⛶) reads as "full screen" both ways.
const ICON_EXPAND = '<svg class="ico" viewBox="0 0 16 16" aria-hidden="true"><path d="M2 6V2h4M10 2h4v4M14 10v4h-4M6 14H2v-4"/></svg>';
const ICON_SHRINK = '<svg class="ico" viewBox="0 0 16 16" aria-hidden="true"><path d="M6 2v4H2M14 6h-4V2M10 14v-4h4M2 10h4v4"/></svg>';
// The header's and the orders' controls, drawn in the same hand: they are switches, not things.
const svg = d => `<svg class="ico" viewBox="0 0 16 16" aria-hidden="true"><path d="${d}"/></svg>`;
const CLOUD = 'M4.6 12.5h6.9a3 3 0 0 0 .4-6 4 4 0 0 0-7.6-.7 3.4 3.4 0 0 0 .3 6.7z';
const ICON_SOUND_ON = svg('M2 6h3l4-3v10l-4-3H2zM11.3 5.6a3.4 3.4 0 0 1 0 4.8M13.4 3.6a6.2 6.2 0 0 1 0 8.8');
const ICON_MUSIC = svg('M6 12.5V3.5l7-1.3v8.8M6 12.5a2 1.7 0 1 1-4 0 2 1.7 0 0 1 4 0zM13 11a2 1.7 0 1 1-4 0 2 1.7 0 0 1 4 0z');
const ICON_SOUND_OFF = svg('M2 6h3l4-3v10l-4-3H2zM11.2 6.2l3.6 3.6M14.8 6.2l-3.6 3.6');
const ICON_CLOUD_UP = svg(`${CLOUD}M8 11V7.6M6.6 9 8 7.6 9.4 9`);
const ICON_CLOUD_OK = svg(`${CLOUD}M6.2 9.4l1.3 1.3 2.5-2.7`);
const ICON_POP = svg('M14.5 7.5v-4h-13v9H7M9 9.5h5.5v4H9z');   // a small window over a larger one
const ICON_MAP = svg('M1.5 3.6 5.5 2l5 1.6 4-1.6v10.4l-4 1.6-5-1.6-4 1.6zM5.5 2v10.4M10.5 3.6V14');
const ICON_FLAG = svg('M3.5 14.5V2M3.5 2.6h8.4l-2 3 2 3H3.5');
const ICON_MOON = svg('M12.6 10.4A5.6 5.6 0 0 1 5.6 3.4a5.6 5.6 0 1 0 7 7z');
const ICON_CHECK = svg('M3 8.6l3.2 3.2L13 4.6');
const ICON_RELOAD = svg('M12.3 5.5A5 5 0 1 1 8.9 3.1M7.2 1.1l1.7 2-2.3 1.3');
// attack and defence beside their numbers: a sword and a shield from the atlas (health is glyph('heart'))
const ATK_ICON = sprite('item/Weapon/3', { scale: 0.5, cls: 'soft res-spr' });
const DEF_ICON = sprite('item/Shield/3', { scale: 0.5, cls: 'soft res-spr' });

/** A weekend event's picture (src/ui/features.js EVENT_ART), small enough for a pill or a line. */
const eventIcon = (e, scale = 0.5) => sprite(EVENT_ART[e.id], { scale, cls: scale < 1 ? 'soft res-spr' : '', fallback: e.icon });

/**
 * Is the fight filling the screen? On the fight's tab (Combat, Dungeons during a run, Clan against its boss: fightTab), while
 * fighting (or resting after a fall, before going on), unless the player folded it away or it is in its small window.
 */
export function battleMode(game, ui) {
    if (ui.popped) return false;
    const c = game.state.combat;
    // a fight that just ended keeps the screen a moment (battleHoldUntil: the Titan's and the clan boss's, for their banners)
    return ui.tab === fightTab(game, ui) && (c.active || c.recovering || (ui.battleHoldUntil || 0) > game.now) && ui.battleFull !== false;
}

// ---------- sidebar ----------

/** A tab's picture: its sprite from the atlas (an emoji where the atlas has none). */
export function tabIcon(id, scale = 0.75) {
    const key = FEATURES[id]?.icon || '';
    const tab = TABS.find(t => t.id === id);
    return key.includes('/') || key === 'gold' || key === 'gear'
        ? sprite(key, { scale, cls: scale < 1 ? 'soft' : '', fallback: tab?.icon || '' })
        : `<span class="nav-emoji" aria-hidden="true">${key || tab?.icon || ''}</span>`;
}

/**
 * What is waiting in a place, shown on its tab (show what is ready where it lives, never as advice):
 * ripe plots on the farm, an awake Titan the hero can beat or a unique ready to assemble in the
 * dungeons, and better gear in the bag.
 */
function readyBadge(game, id) {
    const state = game.state;
    // (the glyph for the eye, its words for a screen reader: the tab read "Shop▲")
    const pill = (text, tip, kind = '') => `<span class="nav-ready ${kind}" title="${esc(tip)}"><span aria-hidden="true">${text}</span><span class="sr-only">, ${esc(tip)}</span></span>`;
    if (id === 'farming') {
        const n = state.farming.plots.filter(p => p.crop && plotReady(p, game.now)).length;
        return n ? pill(n, `${n} plot${n > 1 ? 's' : ''} ready to harvest`) : '';
    }
    if (id === 'dungeons') {
        if (titanUnlocked(state) && titanReady(state, game.now)) {   // only when he can be beaten: a badge always on would say nothing
            const f = fightPreview(game.derived, titanEnemy(state));
            if (f.killSeconds <= Math.min(TITAN_TIME_MS / 1000, f.surviveSeconds)) return pill('!', 'The Titan is awake, and you can beat him', 'gold');
        }
        if (sealProgress(state).ready) return pill('!', 'The Seal is ready', 'gold');
        const tier = dungeonTier(state);
        const whole = DUNGEONS.find(d => state.dungeons[d.id]?.fragments >= FRAGMENTS_PER_UNIQUE && !ownsUnique(state, d.unique, tier));
        return whole ? pill('!', `${uniqueAt(whole.unique, tier)?.name || 'A unique'} is ready to assemble`, 'gold') : '';
    }
    if (id === 'inventory') return !gearIsLocked(state) && state.inventory.some(i => canWear(state, i) && isUpgrade(state, i, judgeOf(game))) ? pill('▲', 'Better gear is in the bag') : '';
    if (id === 'shop') return toolReady(state) ? pill('▲', 'A better tool is ready to buy') : '';
    if (id === 'events') {   // a calendar festival waiting to be begun (data/festivals.js)
        const open = isUnlocked(state, 'events') ? openFestival(state, game.now) : null;
        return open ? pill('!', `${open.festival.name} is here: begin it when you choose`, 'gold') : '';
    }
    return '';
}

// The sidebar lists the places the player has opened, and nothing else: no padlocks. One slot at
// the end shows the next place to open, with its picture and how far along it is. Group headings
// arrive once the list is long enough to need them.
const NAV_HEADINGS_FROM = 7;

export function renderNav(game, ui) {
    const state = game.state;
    const groups = ['TOP', 'COMBAT', 'SKILLS', 'MANAGEMENT'];
    const action = resolveAction(state);
    const open = TABS.filter(tab => isUnlocked(state, tab.id) || tab.id === 'settings');
    const headings = open.length >= NAV_HEADINGS_FROM;
    let html = '';
    for (const group of groups) {
        const tabs = open.filter(t => t.group === group);
        if (!tabs.length) continue;
        if (headings && group !== 'TOP') html += `<h3>${group}</h3>`;   // the top three need no heading
        for (const tab of tabs) {
            const active = ui.tab === tab.id ? 'active' : '';
            const working = (action && (action.skill === tab.skill)) || (tab.id === fightTab(game, ui) && state.combat.active) ? 'action-active' : '';
            let badge = '';
            let xpBar = '';
            const levelled = tab.skill || (tab.id === 'combat' ? 'combat' : null);
            if (levelled) {
                // Combat's levels go on past 99 (the War Tree's points, data/talents.js): its badge counts them too
                const combat = levelled === 'combat';
                const lp = combat ? combatProgress(state.skills.combat.xp) : levelProgress(state.skills[levelled].xp);
                const top = combat ? MAX_COMBAT_LEVEL : MAX_LEVEL;
                badge = `<span class="nav-level${lp.level >= top ? ' max' : ''}" title="${lp.level >= top ? 'Max level' : `${fmt(lp.xpInto)} / ${fmt(lp.xpNeeded)} XP`}"><span class="sr-only">, level </span>${lp.level}</span>`;
                xpBar = lp.level >= top ? '' : `<i class="nav-xp" style="--p:${(lp.fraction * 100).toFixed(1)}%" aria-hidden="true"></i>`;
            }
            const fresh = ui.fresh?.has(tab.id) ? '<span class="nav-new" title="Just unlocked">New</span>' : '';
            const color = levelled ? SKILLS[levelled]?.color : null;   // the medallion's ring and the XP bar wear the skill's colour
            html += `<button id="nav-${tab.id}" class="nav-btn ${active} ${working}${fresh ? ' fresh' : ''}"${color ? ` style="--c:${color}"` : ''} onclick="FI.switchTab('${tab.id}')"><span class="nav-icon">${tabIcon(tab.id, 1)}</span><span class="nav-name">${tab.name}</span>${readyBadge(game, tab.id)}${fresh || badge}${xpBar}</button>`;
        }
    }
    return html;
}

/**
 * The next place to open: its picture, its name, what to do and how far along. A sidebar card of its
 * own (under the tabs on a desktop; beside the title on a phone, where the tabs are a scrolling strip
 * and the end of it is out of sight).
 */
export function renderNavNext(game) {
    const state = game.state;
    const [goal] = nextGoals(state, 1);
    if (!goal) return '';
    const f = feature(goal.id);
    const where = isUnlocked(state, goal.tab) ? goal.tab : 'combat';
    const coming = goal.requires?.(state);   // earned: it opens when its breather is over (data/unlocks.js)
    return `<button class="nav-next${coming ? ' coming' : ''}" onclick="FI.switchTab('${where}')" title="${esc(coming ? `${f.name} is on its way` : goal.hint)}" style="${artStyle(goal.id)}">
        <span class="nav-next-kicker">Next</span>
        <span class="nav-next-name">${esc(f.name)}</span>
        <span class="nav-next-task">${esc(coming ? 'On its way' : goal.task || goal.hint)}</span>
        <i class="goal-bar" style="--p:${(goalProgress(state, goal) * 100).toFixed(1)}%" aria-hidden="true"></i>
    </button>`;
}

// ---------- phone hotbar ----------

/** Four thumb-sized shortcuts along the bottom of a phone: the fight, the current work, the inventory, the crate. */
export function renderHotbar(game, ui) {
    const state = game.state;
    const action = resolveAction(state);
    const fighting = state.combat.active;
    const banked = state.daily.banked;
    const upgrade = !gearIsLocked(state) && state.inventory.some(i => canWear(state, i) && isUpgrade(state, i, judgeOf(game)));
    const button = (icon, label, onclick, { active = false, live = false, badge = '', disabled = false } = {}) =>
        `<button class="hot-btn${active ? ' active' : ''}${live ? ' live' : ''}" onclick="${onclick}" ${disabled ? 'disabled' : ''}><span class="hot-icon" aria-hidden="true">${icon}</span><span class="hot-label">${label}</span>${badge ? `<b class="hot-badge"><span aria-hidden="true">${badge}</span><span class="sr-only">, ${badge === '▲' ? 'an upgrade is waiting' : `${badge} waiting`}</span></b>` : ''}</button>`;
    const work = action && SKILLS[action.skill]
        ? button(tabIcon(action.skill, 1), esc(SKILLS[action.skill].name), `FI.switchTab('${action.skill}')`, { active: ui.tab === action.skill, live: true })
        : button(tabIcon('mining', 1), 'Work', "FI.switchTab('mining')", { active: ui.tab === 'mining' });
    return [
        button(tabIcon('combat', 1), fighting ? 'Fighting' : 'Battle', `FI.switchTab('${fightTab(game, ui)}')`, { active: ui.tab === fightTab(game, ui), live: fighting }),
        work,
        button(tabIcon('inventory', 1), 'Inventory', "FI.switchTab('inventory')", { active: ui.tab === 'inventory', badge: upgrade ? '▲' : '' }),
        button(sprite('crate', { scale: 1, fallback: '📦' }), banked > 0 ? (cratesTowardGreat(state) === GREAT_CRATE_EVERY - 1 ? 'Great!' : 'Crate') : duration(state.daily.nextAt - game.now), 'FI.claimDaily()', { badge: banked > 0 ? String(banked) : '', disabled: banked < 1 })
    ].join('');
}

// ---------- header ----------

/**
 * What Focus gives now, in words (core/modifiers.js): skill speed, and in the fight attack speed, or past attack speed's
 * cap damage instead.
 */
export function focusTip(d) {
    const shown = x => x >= 0.005;   // (never "+0%")
    const parts = [`+${pct(BASE.focusSkillSpeed)} skill speed`];
    if (shown(d.focusSpeed)) parts.push(`+${pct(d.focusSpeed)} attack speed`);
    if (shown(d.focusDamage)) parts.push(`+${pct(d.focusDamage)} damage`);
    const gives = parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}` : parts[0];
    return `You've left the game alone for a minute: ${gives}${shown(d.focusDamage) ? " (past attack speed's cap, Focus adds damage instead)" : ''}. Any click or key press ends it.`;
}

// The header is the purse and a few pills. A currency shows once the player holds some
// (systems/disclosure.js); the status pill only says what is running somewhere else than the tab in
// view; the next goal lives in the sidebar's Next card; the hero's numbers are in the Inventory.
export function renderHeader(game, ui, cloud) {
    const state = game.state;
    const d = game.derived;
    const action = resolveAction(state);
    // Stars multiply every prestige's tokens, and medals and gear add their share on top (core/modifiers.js tokenMult): the
    // tip gives the Stars' own figure, as the chip does, then the whole (a player read the whole as the Stars', 20 November 2026)
    const starMult = starGain(d.stars);
    const otherTokens = d.tokenMult / starMult - 1;
    const starsTip = `Stars, from Ascensions: ×${fixed(starMult, 1)} tokens from every prestige${otherTokens > 0.0005 ? `; ×${fixed(d.tokenMult, 1)} in all with your other token bonuses (+${pct(otherTokens)})` : ''}`;
    const chips = [
        `<div class="chip gold" title="Gold: earned in combat, spent at the camp and the shop (a prestige starts it over)"><span>Gold</span><b id="hdr-gold"></b></div>`, // painted every frame by main.js (it rolls up)
        seen(state, 'essence') ? `<div class="chip essence" title="Monster essence: upgrades and reforges equipment"><span>Essence</span><b>${fmt(state.resources.essence)}</b></div>` : '',
        seen(state, 'tokens') ? `<div class="chip tokens" title="Prestige tokens: permanent +${BASE.tokenAtk * 100}% ATK/DEF each${d.records.count ? `, ×${fixed(d.records.mult)} from ${d.records.count} record${d.records.count === 1 ? '' : 's'} (every ${BASE.recordStages} stages of your best, every ${BASE.recordSkillLevels} skill levels, each dungeon unique found${d.records.seals ? ', each dungeon Seal' : ''}${d.records.unsung ? ', each fall in the Cradle' : ''}${d.records.trials ? ' and each Trial tier' : ''})` : ''}"><span>Tokens</span><b>${fmt(state.prestige.tokens)}</b><i>+${fmt(d.tokenPowerPct)}%</i></div>` : '',
        seen(state, 'stars') ? `<div class="chip stars" title="${starsTip}"><span>Stars</span><b>${fmt(d.stars)}</b><i>×${fixed(starMult, 1)}</i></div>` : '',
        seen(state, 'skill_points') ? `<button class="chip sp" onclick="FI.openPerks()" title="Skill points: tap to spend them on perks" aria-label="${state.prestige.skillPoints} skill point${state.prestige.skillPoints === 1 ? '' : 's'}: open the perks"><span>SP</span><b>${state.prestige.skillPoints}</b></button>` : '',
        // the War Tree's points (data/talents.js): one for each combat level past 99
        seen(state, 'talents') ? `<button class="chip tp" onclick="FI.openTalents()" title="Talent points: one for each combat level past 99; tap for the War Tree" aria-label="${talentPoints(state)} talent point${talentPoints(state) === 1 ? '' : 's'}: open the War Tree"><span>Talents</span><b>${talentPoints(state)}</b></button>` : ''
    ];
    const banked = state.daily.banked;
    const greatNext = cratesTowardGreat(state) === GREAT_CRATE_EVERY - 1;   // the crate waiting is a great one
    const daily = banked > 0
        ? `<button class="daily-btn ready${greatNext ? ' great' : ''}" onclick="FI.claimDaily()" title="A crate ripens every 20 hours; up to ${DAILY_MAX_BANKED} wait for you. ${banked >= DAILY_MAX_BANKED ? 'The bank is full.' : `Next in ${duration(state.daily.nextAt - game.now)}.`}">${sprite('crate', { scale: 0.75, cls: 'soft', fallback: '📦' })}<span class="daily-word">${greatNext ? 'Great crate' : 'Daily crate'}</span>${banked > 1 ? ` <b>×${banked}</b>` : ''}</button>`
        : `<button class="daily-btn" hidden aria-hidden="true" tabindex="-1">${sprite('crate', { scale: 0.75, cls: 'soft', fallback: '📦' })}<span class="daily-word">Daily crate</span></button>`;   // its place in the bar, kept for when one ripens (ui/topbar.js)
    const fireLevel = skillLevel(state, 'firemaking');
    const bonfirePill = bonfireLit(state, game.now)
        ? `<span class="bonfire-pill" title="The bonfire: +${Math.round(bonfireBonus(fireLevel) * 100)}% XP in every skill, and a ${Math.round(bonfireDouble(fireLevel) * 100)}% chance of a double in every one that makes something, for ${duration(state.bonfire.until - game.now)} more. Burning logs in Firemaking keeps it going (up to ${BASE.bonfireMaxMs / 3600000} h)">${sprite(FEATURES.firemaking.icon, { scale: 0.5, cls: 'soft res-spr' })} <span class="pill-long">+${Math.round(bonfireBonus(fireLevel) * 100)}% XP · ${Math.round(bonfireDouble(fireLevel) * 100)}% doubles · </span>${duration(state.bonfire.until - game.now)}</span>`   // on a phone, the time it has left (as the event's pill), the bonus in its title
        : '';
    const ev = eventStatus(state, game.now);
    const eventPill = ev.active && isUnlocked(state, 'events')
        ? `<button class="event-pill" style="--accent:${ev.event.color}" onclick="FI.switchTab('events')" title="${esc(ev.event.name)}: ${esc(ev.event.desc)}" aria-label="${esc(ev.event.name)}, ${duration(ev.endsAt - game.now)} left">${eventIcon(ev.event)} <span class="pill-text"><span class="pill-long">${esc(ev.event.name)} · </span>${duration(ev.endsAt - game.now)}<span class="pill-long"> left</span></span></button>`
        : '';
    // a calendar festival running (data/festivals.js), beside the weekend's pill
    const fest = isUnlocked(state, 'events') ? runningFestival(state, game.now) : null;
    const festivalPill = fest
        ? `<button class="event-pill festival-pill" style="--accent:${fest.festival.color}" onclick="FI.switchTab('events')" title="${esc(fest.festival.name)}: ${esc(fest.festival.desc)}" aria-label="${esc(fest.festival.name)}, ${duration(fest.endsAt - game.now)} left">${fest.festival.icon} <span class="pill-text"><span class="pill-long">${esc(fest.festival.name)} · </span>${duration(fest.endsAt - game.now)}<span class="pill-long"> left</span></span></button>`
        : '';
    const focusPill = game.derived.focused
        ? `<span class="focus-pill" title="${esc(focusTip(game.derived))}">${glyph('spark')}<span class="pill-long"> Focused</span> +${Math.round(BASE.focusSkillSpeed * 100)}%</span>`
        : '';
    // What the hero is doing, when that is not what the tab in view already shows.
    const here = ui.tab === fightTab(game, ui) || STAGE_SKILLS.includes(ui.tab); // tabs with a scene or a stage of their own
    let status = '';
    if (action) {
        if (ui.tab !== action.skill) status = `<button class="status-pill working" onclick="FI.switchTab('${action.skill}')">${tabIcon(action.skill, 0.625)} <span class="pill-text">${esc(action.label)}${state.action?.stalled ? ' — <b class="warn">waiting for materials</b>' : ''}</span></button>`;
    } else if (state.combat.active) {
        if (ui.tab !== fightTab(game, ui)) status = `<button class="status-pill fighting" onclick="FI.switchTab('${fightTab(game, ui)}')">${tabIcon(fightTab(game, ui), 0.625)} <span class="pill-text">${esc(fightingWhere(state))}</span></button>`;
    } else if (!here) {
        status = `<button class="status-pill idle" onclick="FI.switchTab('combat')">${ICON_MOON} Resting</button>`;
    }
    const user = cloud?.loggedIn ? `<span class="cloud-pill" title="Cloud save">${ICON_CLOUD_OK} <span class="cloud-name">${esc(cloud.username || 'signed in')}</span></span>`
        : `<button class="cloud-pill local" onclick="FI.openAuth()" aria-label="Guest: sign in or make an account" title="Playing as a guest: this game is kept in this browser only">${ICON_CLOUD_UP}<span class="cloud-word">Guest</span></button>`;
    const soundOn = state.settings.sound !== false;
    const mute = `<button class="mini-btn icon-btn" onclick="FI.toggleSound()" aria-pressed="${soundOn}" aria-label="${soundOn ? 'Mute sound' : 'Unmute sound'}" title="${soundOn ? 'Sound on' : 'Sound off'}">${soundOn ? ICON_SOUND_ON : ICON_SOUND_OFF}</button>`;
    // While the fight fills the screen, the sidebar is out of sight. The header carries the way back,
    // said two ways for two habits: Menu (with a dot when a new place is waiting there) and the
    // leave-full-screen button. Both fold the fight back into the page; it goes on.
    const full = battleMode(game, ui);
    const menu = full ? `<button class="mini-btn menu-btn" onclick="FI.battleFull(false)" title="Back to the menu (Esc). The fight goes on."><span aria-hidden="true">☰</span><span class="menu-word"> Menu</span>${[...(ui.fresh || [])].some(id => isUnlocked(state, id)) ? '<i class="menu-dot" aria-hidden="true"></i><span class="sr-only">, a new place is waiting</span>' : ''}</button>` : '';
    const screen = full ? `<button class="mini-btn icon-btn screen-btn" onclick="FI.battleFull(false)" aria-label="Leave full screen" title="Leave full screen (Esc). The fight goes on.">${ICON_SHRINK}</button>` : '';
    const pop = full && canPop(state, ui) ? `<button class="mini-btn icon-btn screen-btn" onclick="FI.popOut()" aria-label="${POP_TITLE}" title="${POP_TITLE}">${ICON_POP}</button>` : '';
    // a newer version of the game is live (ui/update.js): one press saves and loads it, never by itself
    const update = ui.newVersion
        ? `<button class="update-pill${ui.reloading ? ' busy' : ''}" onclick="FI.reloadForUpdate()" ${ui.reloading ? 'disabled' : ''} aria-label="A new version of the game is out: save and load it" title="A new version of the game is out. Press to save your game and load it.">${ICON_RELOAD}<span class="update-word">${ui.reloading ? 'Saving…' : 'New version'}</span></button>`
        : '';
    return `
        <div class="header-row">
            ${menu}
            <div class="header-main">
                <div class="chips">${chips.join('')}</div>
                <div class="pills">${status}${focusPill}${bonfirePill}${eventPill}${festivalPill}</div>
            </div>
            <div class="header-right">${update}${daily}${pop}${screen}${mute}${user}</div>
        </div>`;
}

// ---------- combat ----------

/**
 * The browser tab's title: what the hero is doing, for a player who keeps the game in a background
 * tab, with a ★ when something waits for them (a ripe crate, ripe crops, an awake Titan).
 */
export function pageTitle(game) {
    const state = game.state;
    const action = resolveAction(state);
    const doing = state.combat.active ? fightingWhere(state) : action ? action.label : '';
    const waits = state.daily.banked > 0 || ['farming', 'dungeons'].some(id => isUnlocked(state, id) && readyBadge(game, id));
    return `${waits ? '★ ' : ''}${doing ? `${doing} · ` : ''}Fantasy Idle`;
}

function fightingWhere(state) {
    const c = state.combat;
    if (specialFight(c.mode)) return c.enemy?.name || (c.mode === 'clan' ? 'the clan boss' : c.mode === 'unsung' ? UNSUNG.name : 'the Titan');
    const run = c.mode === 'dungeon' ? dungeonAt(c.dungeon?.id, c.dungeon?.tier) : null;
    if (run) return choosingAfterClear(state) ? `${run.name} cleared` : `${run.name} ${Math.min(c.dungeon.index + 1, run.monsters.length + 1)}/${run.monsters.length + 1}`;
    return `${zoneForStage(c.stage).name} stage ${c.stage}`;
}

/** Food and potion for the fight, picked from tiles of what you carry (a loadout, not a form). Each row arrives with its skill. */
function renderLoadout(game) {
    const state = game.state;
    const c = state.combat;
    const d = game.derived;
    const showFood = seen(state, 'food');
    const showPotions = seen(state, 'potions');
    if (!showFood && !showPotions) return '';
    // `state`: '' or 'in-play' (Auto eats it: lit softly) or 'idle' (it won't be used: dimmed)
    const pick = (on, onclick, inner, title, state = '') => `<button class="pick${on ? ' on' : ''}${state ? ` ${state}` : ''}" onclick="${onclick}" title="${esc(title)}" aria-label="${esc(title)}" aria-pressed="${on}">${inner}</button>`;
    const word = w => `<span class="pick-word">${w}</span>`;
    const foods = foodsByHealing().filter(f => state.resources[f.id] > 0 || c.autoEat === f.id);
    // With none in the bag, the row ends in one more tile that goes to where they are made.
    const goTile = (tab, word, label) => (isUnlocked(state, tab)
        ? `<button class="pick pick-go" onclick="FI.switchTab('${tab}')" title="${label}" aria-label="${label}">${tabIcon(tab, 1)}<span class="pick-sub">${word}</span></button>`
        : '');
    const noFood = !foods.some(f => state.resources[f.id] > 0);
    // Auto eats from every food carried, so those tiles light up with it; food that won't be eaten
    // (None picked, or another food) is dimmed. (In the Fasting Trial nothing is eaten: the row says so.)
    const fasting = !!trialBite(state).noFood;
    const foodState = f => (fasting ? 'idle' : c.autoEat === 'auto' ? (state.resources[f.id] > 0 ? 'in-play' : '') : c.autoEat === f.id ? '' : 'idle');
    const foodRow = [
        pick(c.autoEat === 'auto', "FI.setAutoEat('auto')", word('Auto'), 'Auto: eat from all your food, whichever best fits the missing health'),
        pick(c.autoEat === 'none', "FI.setAutoEat('none')", word('None'), 'Never eat automatically'),
        ...foods.map(f => pick(c.autoEat === f.id, `FI.setAutoEat('${f.id}')`,
            `${resIcon(f.id, { scale: 1.25 })}<span class="pick-qty">${shortQty(state.resources[f.id] || 0)}</span><span class="pick-sub">+${pct(f.heal * d.foodMult)}</span>`,
            `${f.name}: heals ${pct(f.heal * d.foodMult)} of your health, ${fmt(foodHeal(f, d))} now (${fmt(state.resources[f.id] || 0)} left)${fasting ? '. Nothing is eaten in this Trial' : c.autoEat === 'auto' ? '. Auto eats it when it fits best' : '. Pick it to eat only this'}`,
            foodState(f))),
        noFood ? goTile('cooking', 'Cook', 'No food left: cook some') : ''
    ].join('');
    return `${showFood ? `<div class="loadout">
            <div class="loadout-label">Food <span class="muted small">${fasting ? 'none is eaten in this Trial' : `eaten below ${pct(d.autoEatThreshold)} or before a killing blow`}</span></div>
            <div class="pick-row">${foodRow}</div>
        </div>` : ''}
        ${showPotions ? potionPicker(game, c.mode === 'dungeon' ? 'dungeon' : 'combat') : ''}`;
}

// The three picks (data/potions.js): the place each works in, its setter, what its tip calls the time it runs.
const POTION_SLOTS = {
    combat:  { label: 'Combat potion',  set: 'FI.setPotion',        of: 'fighting',        get: s => ({ id: s.combat.potion, ms: s.combat.potionMs }) },
    dungeon: { label: 'Dungeon potion', set: 'FI.setDungeonPotion', of: "a run's fighting", get: s => ({ id: s.combat.dungeonPotion, ms: s.combat.dungeonPotionMs }) },
    skill:   { label: 'Skill potion',   set: 'FI.setWorkPotion',    of: 'work',            get: s => ({ id: s.workPotion?.id || 'none', ms: s.workPotion?.ms || 0 }) }
};

/**
 * A place's potion pick (the owner, October 2026: one on the Combat and Clan tabs and in the fight's dock, one on
 * the Dungeons tab and in a run's dock, one on every skill tab): the bottles it can take that are carried, each
 * with its tier, and what it does there; with none in the bag, a tile to Alchemy.
 */
function potionPicker(game, slot, cls = '') {
    const state = game.state;
    const conf = POTION_SLOTS[slot];
    const { id: picked, ms } = conf.get(state);
    const pick = (on, onclick, inner, title, look = '') => `<button class="pick${on ? ' on' : ''}${look ? ` ${look}` : ''}" onclick="${onclick}" title="${esc(title)}" aria-label="${esc(title)}" aria-pressed="${on}">${inner}</button>`;
    const potions = potionsForSlot(slot).filter(id => state.resources[id] > 0 || picked === id);
    const none = !potions.some(id => state.resources[id] > 0);
    const does = id => potionEffectText(id, slot);
    // what the bottles carried will last: the dose at work and the rest, a dose each (systems/potions.js doseMs)
    const lasts = id => (id === picked ? ms : 0) + (state.resources[id] || 0) * doseMs(game.derived);
    const row = [
        pick(picked === 'none', `${conf.set}('none')`, '<span class="pick-word">None</span>', 'No potion'),
        ...potions.map(id => pick(picked === id, `${conf.set}('${id}')`,
            `${resIcon(id, { scale: 1.25 })}<span class="pick-qty">${shortQty(state.resources[id] || 0)}</span><span class="pick-tier">${TIERS[POTIONS[id].tier - 1]}</span>`,
            `${res(id).name}: ${does(id)}, ${duration(doseMs(game.derived))} of ${conf.of} a bottle (${fmt(state.resources[id] || 0)} left: ${duration(lasts(id))})`, picked === id ? '' : 'idle')),
        none && isUnlocked(state, 'alchemy') ? `<button class="pick pick-go" onclick="FI.switchTab('alchemy')" title="No potions left: brew some" aria-label="No potions left: brew some">${tabIcon('alchemy', 1)}<span class="pick-sub">Brew</span></button>` : ''
    ].join('');
    // (the Fasting Trial: no potion works in its run, data/trials.js; the clan's fight leaves the Trial out)
    const fasting = slot !== 'skill' && cls !== 'clan-potion' && !!trialBite(state).noPotion;
    const note = fasting ? 'none works in this Trial' : picked !== 'none' ? (lasts(picked) > 0 ? `${does(picked)} · ${duration(lasts(picked))} left` : 'none left') : '';
    return `<div class="loadout ${cls}"><div class="loadout-label">${conf.label}${note ? ` <span class="muted small">${note}</span>` : ''}</div><div class="pick-row">${row}</div></div>`;
}

/**
 * The skill potion as a chip in a skill's header, beside the mastery (the owner, October 2026: a whole row
 * took too much room). Like a slot it is there once Alchemy is open (systems/disclosure.js 'work_potions'):
 * the bottle at work with its tier and time left, or an empty flask. A tap opens a small tray of the bottles
 * carried ("None carried" when there are none); picking one closes it. It never sends to Alchemy.
 */
function skillPotionChip(game, ui) {
    const state = game.state;
    if (!seen(state, 'work_potions')) return '';
    const w = state.workPotion || { id: 'none', ms: 0 };
    const picked = POTIONS[w.id] ? w.id : null;
    const owned = potionsFor('skill').filter(id => state.resources[id] > 0);
    const open = ui.potionMenu === true;
    const lasts = picked ? (w.ms || 0) + (state.resources[picked] || 0) * doseMs(game.derived) : 0;   // the bottles carried, the one at work too
    const label = picked
        ? `${TIERS[POTIONS[picked].tier - 1]}${lasts > 0 ? ` · ${duration(lasts)}` : ' · none left'}`
        : 'Potion';
    const tip = picked
        ? `${res(picked).name}: ${potionEffectText(picked)}${lasts > 0 ? `, ${duration(lasts)} of work left in the bottles carried` : ', none left'}. Tap to change`
        : owned.length ? 'A skill potion: tap to pick one' : 'A skill potion: none carried';
    const chip = `<button class="potion-chip${picked ? ' on' : ''}${open ? ' open' : ''}" onclick="FI.togglePotionMenu()" title="${esc(tip)}" aria-label="${esc(tip)}" aria-expanded="${open}">${resIcon(picked || owned[owned.length - 1] || 'skill_potion_1', { scale: 0.75, cls: picked ? '' : 'dim' })}<span>${label}</span></button>`;
    if (!open) return chip;
    const tile = (id, inner, title) => `<button class="pick${w.id === id ? ' on' : ''}" onclick="FI.setWorkPotion('${id}')" title="${esc(title)}" aria-label="${esc(title)}" aria-pressed="${w.id === id}">${inner}</button>`;
    const tiles = [
        tile('none', '<span class="pick-word">None</span>', 'No potion'),
        ...owned.map(id => tile(id, `${resIcon(id, { scale: 1 })}<span class="pick-qty">${shortQty(state.resources[id])}</span><span class="pick-tier">${TIERS[POTIONS[id].tier - 1]}</span>`,
            `${res(id).name}: ${potionEffectText(id)}, for ${duration(doseMs(game.derived))} of work (${fmt(state.resources[id])} left)`))
    ].join('');
    const empty = owned.length ? '' : '<span class="potion-tray-empty">None carried</span>';
    return `<span class="potion-chip-wrap">${chip}<span class="potion-tray" role="group" aria-label="Skill potion">${tiles}${empty}</span></span>`;
}

/** A camp level's worth in stages, short: "+1.4 stages", "+12 stages", "+0 stages" (P-091: said even when it is nothing). */
function campStages(n) {
    if (!Number.isFinite(n) || n < 0.05) return '+0 stages';
    return `+${n >= 9.95 ? Math.round(n) : n.toFixed(1)} stages`;
}

/**
 * The camp's three upgrades as tokens: the picture with its level, what a level gives, its next level's worth in
 * stages at the wall that binds (systems/worth.js, on the camp this run has bought: the research loop's P-091, as most
 * of a deep run's camp gold bought defence past its cap and health past any threat) and its price, all one button;
 * Max beside it buys as many levels as the gold allows. The combat tab and the fight's dock show the same tokens.
 */
function campTokens(game) {
    const state = game.state;
    // the No Camp Trial (data/trials.js): the camp is packed for the run, nothing on offer
    if (trialBite(state).noCamp) return `<p class="camp-packed">${sprite('campfire', { scale: 1 })}<span>Packed for the Trial</span></p>`;
    const judge = wallJudge(state, game, { camp: 'run' });
    return campOnOffer(state, game.derived).map(u => {   // the Armour Rack once there is defence to raise
        const level = state.camp[u.id] || 0;
        const cost = nextCampCost(state, u.id);
        const can = cost !== null && state.gold >= cost;
        const canTwo = can && level + 1 < u.max && state.gold >= cost + campPrice(state, u, level + 1);
        const mult = Math.pow(1 + u.bonus, level);
        const total = mult >= 10 ? `×${fmt(mult)}` : `+${Math.round((mult - 1) * 100)}%`;
        const worth = cost === null ? null : judge.stagesOf({ [u.stat]: u.bonus });
        const stages = worth === null ? '' : campStages(worth);
        return `<div class="camp-token${can ? ' can' : ''}" data-camp="${u.id}">
            <button class="camp-buy" onclick="FI.buyCamp('${u.id}', 1)" ${can ? '' : 'disabled'} title="${esc(u.name)}: ${esc(u.short)} a level${level ? ` (now ${total})` : ''}${stages ? `; the next is worth ${stages} at your wall` : ''}" aria-label="${cost === null ? `${esc(u.name)} is at its highest level` : `Raise ${esc(u.name)} for ${fmt(cost)} gold: ${esc(u.short)}, ${stages} at your wall`}">
                <span class="camp-medal">${sprite(u.art, { scale: 1, fallback: u.icon })}${level ? `<b class="camp-lv">${level}</b>` : ''}</span>
                <span class="camp-token-text"><b>${esc(u.short)}</b>${stages ? `<span class="camp-worth${worth < 0.05 ? ' nil' : ''}">${esc(stages)}</span>` : ''}<span class="camp-price">${cost === null ? 'Max' : `${sprite('gold', { scale: 0.5, cls: 'soft', fallback: '🪙' })} ${fmt(cost)}`}</span></span>
            </button>
            ${canTwo ? `<button class="mini-btn camp-max" onclick="FI.buyCamp('${u.id}', 'max')" title="Buy as many levels of the ${esc(u.name)} as your gold allows">Max</button>` : ''}
        </div>`;
    }).join('');
}

/** The camp on the combat tab: one strip on its painting. It arrives with the gold for the first upgrade. */
function renderCamp(game) {
    if (!seen(game.state, 'camp')) return '';
    return `<section class="glass-panel camp-panel" style="${artStyle('camp')}">
        <h2>Camp ${aboutButton('camp')}</h2>
        <div class="camp-tokens">${campTokens(game)}</div>
    </section>`;
}

/** What a prestige waits for (a prestige would end it): "Titan fight" or "dungeon run". */
const afterWhat = preview => (specialFight(preview.blockedBy) ? `${FIGHT_NAMES[preview.blockedBy]} fight` : 'dungeon run');

/** Prestige, in one line: what a prestige would pay now, and the button. The rules are behind the "?". */
function renderPrestigeStrip(game) {
    const state = game.state;
    if (!isUnlocked(state, 'prestige')) return '';
    const c = state.combat;
    const preview = game.prestigePreview();
    const line = preview.allowed ? `<b>+${fmt(preview.tokens)}</b> tokens if you prestige now`
        : c.maxStage < BALANCE.prestige.minStage ? `Reach stage ${BALANCE.prestige.minStage} first`
        : preview.blockedBy ? `After the ${afterWhat(preview)}`
        : `Ready in ${duration(preview.waitMs)}`;
    return `<section class="glass-panel prestige-strip" style="${artStyle('prestige')}">
        <div class="prestige-strip-text">
            <h2>Prestige ${aboutButton('prestige')}</h2>
            <span class="small">${line} <span class="muted">· stage ${Math.ceil((c.maxStage + 1) / STAGES_PER_ZONE) * STAGES_PER_ZONE} pays ${fmt(preview.nextZoneTokens)}</span></span>
        </div>
        <div class="strip-actions">
            ${seen(state, 'skill_points') ? `<button class="shop-btn${state.prestige.skillPoints > 0 ? ' ready' : ''}" onclick="FI.openPerks()">Perks${state.prestige.skillPoints > 0 ? ` · ${state.prestige.skillPoints} SP` : ''}</button>` : ''}
            <button class="prestige-btn arcane" onclick="FI.openPrestige()" ${preview.allowed ? '' : 'disabled'}>Prestige</button>
        </div>
    </section>`;
}

/** The battle log, folded away: its last line shows, the rest opens on a tap. */
// A log line's picture by its kind; the emoji its saved text may start with is left out.
const LOG_ART = { combat: 'item/Weapon/3', death: 'mon/Skeleton', loot: 'crate', prestige: 'res/essence' };
const LEADING_EMOJI = /^(?:[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}\uFE0F\u200D]+\s*)+/u;
const logLine = (l, cls) => `<span class="${cls} ${l.type}">${sprite(LOG_ART[l.type] || 'item/Weapon/3', { scale: 0.5, cls: 'soft res-spr' })} ${esc(numbersIn(l.text.replace(LEADING_EMOJI, '')))}</span>`;

function renderBattleLog(state, ui) {
    const lines = [...state.log].reverse().filter(l => ['combat', 'death', 'loot', 'prestige'].includes(l.type)).slice(0, 8);
    if (!lines.length) return '';
    return `<details class="glass-panel log-drawer" ${ui.open?.log ? 'open' : ''} ontoggle="FI.setOpen('log', this.open)">
        <summary><span class="log-title">Battle log</span>${logLine(lines[0], 'log-last')}</summary>
        <div class="log-list">${lines.map(l => logLine(l, 'log-line')).join('')}</div>
    </details>`;
}

/** What this place drops and the tier of its gear (or what a dungeon run or the Titan is about). */
function zoneFacts(game) {
    const state = game.state;
    const c = state.combat;
    const run = c.mode === 'dungeon' ? dungeonById(c.dungeon?.id) : null;
    if (run) return '';   // the run panel (renderRunPanel) has the clears, the fragments and the repeat switch
    if (c.mode === 'titan') return '<div class="muted small">Deal as much damage as you can before the timer runs out. Clicking the Titan helps.</div>';
    if (c.mode === 'clan') return '<div class="muted small">Strike when its guard drops: only then do strikes land.</div>';
    if (c.mode === 'unsung') return `<div class="muted small">${UNSUNG.timeMs / 60000} minutes. At half its health it rises, and hits harder: food keeps you up.</div>`;
    const zone = zoneForStage(c.stage);
    return `<div class="zone-facts"><span class="muted small">Drops here</span>${zone.loot.map(l => `<span class="fact" title="${esc(res(l.id).name)}">${resIcon(l.id, { scale: 0.75 })}</span>`).join('')}${seen(state, 'gear') ? `<span class="fact-text muted small" title="Gear that drops here is usually of this tier, sometimes one below, rarely one above">· gear tier <b>${zone.gearTier}</b></span>` : ''}</div>`;
}

/** The fight's main column: food and potion first, then what drops here. */
function combatMain(game) {
    const loadout = renderLoadout(game);
    return `${loadout ? `<div class="combat-controls">${loadout}</div>` : ''}${zoneFacts(game)}`;
}

/**
 * The orders, on the side: leave the fight, bring the full screen back, the map, and stay on this
 * stage. Moving between stages is the map's job (and the stones on the scene's path).
 */
function combatOrders(game, ui) {
    const state = game.state;
    const c = state.combat;
    const leave = c.mode === 'dungeon' ? 'Leave dungeon' : specialFight(c.mode) ? 'Give up' : 'Retreat';
    const orders = [
        // at the chest after a clear the run panel offers the two ways on instead
        c.active && !choosingAfterClear(state) ? `<button class="mini-btn retreat-btn" onclick="FI.toggleCombat()">${ICON_FLAG} ${leave}</button>` : '',
        // fallen and resting: he goes back in by himself, unless told to stay
        !c.active && c.recovering ? `<button class="mini-btn retreat-btn" onclick="FI.stayAtCamp()" title="Rest without going back into the fight">${ICON_MOON} Stay at camp</button>` : '',
        // Folded away mid-fight: one button brings the full screen back.
        c.active && !ui.popped && !battleMode(game, ui) ? `<button class="mini-btn expand-btn" onclick="FI.battleFull(true)" title="Let the fight fill the screen">${ICON_EXPAND} Full screen</button>` : '',
        c.active && !battleMode(game, ui) && canPop(state, ui) ? `<button class="mini-btn expand-btn" onclick="FI.popOut()" title="${POP_TITLE}">${ICON_POP} Small window</button>` : '',
        !specialFight(c.mode) && seen(state, 'world_map') ? `<button class="mini-btn map-btn" onclick="FI.openMap()">${ICON_MAP} Map</button>` : '',
        c.mode === 'stages' && c.hunt ? `<button class="mini-btn hunt-stop" onclick="FI.stopHunt()" title="Stop the hunt, and go back to stage ${fmt(c.hunt.back)}">${sprite('tool/bow', { scale: 0.5 })} Stop the hunt</button>`
        : c.mode === 'stages' && seen(state, 'stage_nav') ? `<label class="toggle stay-toggle" title="Stay on this stage instead of moving on: for gathering its loot"><input type="checkbox" onchange="FI.toggleFarm(this.checked)" ${c.farmMode ? 'checked' : ''}> Stay on this stage</label>` : ''
    ].filter(Boolean);
    return orders.length ? `<div class="combat-side">${orders.join('')}</div>` : '';
}

// The fight's small window (ui/smallwindow.js): where the browser has one, once a run is behind the player (systems/disclosure.js).
const POP_TITLE = 'The fight in a small window that stays on top';
const canPop = (state, ui) => !!ui.canPop && !ui.popped && seen(state, 'small_window');

/** What stands in the scene's place while the fight is in its small window: the place it goes on in, and the way back. */
export function renderSceneAway(game) {
    const c = game.state.combat;
    const zone = zoneForStage(c.stage);
    const place = c.mode === 'dungeon' ? placeArt(c.dungeon?.id) : c.mode === 'titan' ? 'titan' : c.mode === 'clan' ? 'stronghold' : c.mode === 'unsung' ? UNSUNG.art : zone.stratum || (zone.depth > 0 ? 'abyss' : zone.id);
    return `<section class="glass-panel scene-away ${painted(place, 'center 60%')}">
        <span class="scene-away-mark" aria-hidden="true">${ICON_POP}</span>
        <p>The fight is in its small window.</p>
        <button class="mini-btn" onclick="FI.popBack()">Bring it back</button>
    </section>`;
}

export function renderCombat(game, ui) {
    if (battleMode(game, ui)) return renderBattleDock(game, ui);
    const state = game.state;
    // The battle scene above the tab (src/ui/scene.js) shows the fight and starts it; this panel holds the orders.
    return `
    <section class="glass-panel combat-panel ${painted('supplies', 'center 55%')}">
        <div class="combat-main">${combatMain(game)}</div>
        ${combatOrders(game, ui)}
    </section>
    ${renderRunPanel(game, 'glass-panel')}
    ${renderCamp(game)}
    ${renderPrestigeStrip(game)}
    ${renderBattleLog(state, ui)}`;
}

// ---------- the fight on the whole screen ----------

// While the fight fills the screen (battleMode), everything a run needs sits in one dock under the
// scene: the orders, the food and the potion, the camp, prestige, perks and the best piece of gear
// waiting in the bag. A player can fight, spend, prestige and fight on without leaving it.

/**
 * A dungeon run, in the dock (and the combat tab): how many times it has been won and the unique's
 * fragments (Assemble once there are enough). After the first clear of a visit the hero waits at the
 * chest and the panel offers Keep going or End the dungeon, with the time left before keeping going
 * on its own; once the player keeps going, an ∞ says the runs go on until the hero leaves.
 */
function renderRunPanel(game, cls = 'dock-group', orders = '') {
    const state = game.state;
    const c = state.combat;
    const d = c.mode === 'dungeon' ? dungeonAt(c.dungeon?.id, c.dungeon?.tier) : null;
    if (!d) return '';
    const record = state.dungeons[d.id];
    const choosing = choosingAfterClear(state);
    return `<div class="${cls} dock-run${choosing ? ' choosing' : ''} ${painted(DUNGEON_ART[d.id] || 'dungeon', 'center 55%')}">
        <div class="run-clears" title="Each clear opens a chest and gives a fragment">${sprite('crate', { scale: 1 })}<span><b>${fmt(record.clears)}</b> ${record.clears === 1 ? 'clear' : 'clears'}</span>${c.dungeon.repeat ? '<span class="run-loop" title="Runs again after each clear, until you leave">∞</span>' : ''}</div>
        ${uniqueProgress(state, d)}
        ${choosing ? `${runChoiceButtons(game)}${runCountdown(c)}` : ''}
        ${orders ? `<div class="run-orders">${orders}</div>` : ''}
    </div>`;
}

/** A dungeon's painting turned to its tier's hues (an inline style's tail: data/dungeons.js dungeonTierInfo). */
const tierHue = tier => { const hue = dungeonTierInfo(tier).hue; return hue ? `;--land-hue:${hue}deg` : ''; };

/** A dungeon's unique (of the dungeon's tier, `d.tier`): its fragments as a bar, and Assemble once there are enough. */
function uniqueProgress(state, d) {
    const record = state.dungeons[d.id];
    const unique = uniqueAt(d.unique, d.tier || 1);
    const owned = ownsUnique(state, d.unique, d.tier || 1);
    return `${fragmentRow(state, d)}
        ${record.fragments >= FRAGMENTS_PER_UNIQUE ? `<button class="prestige-btn run-assemble" onclick="FI.assembleUnique('${d.id}')">${owned ? 'Assemble a spare' : `Assemble the ${esc(unique.name)}`}</button>` : ''}`;
}

/**
 * A dungeon's unique and its fragments: a clear's chest holds one (now and then three), FRAGMENTS_PER_UNIQUE
 * make the unique and Assemble spends them, so they run apart from the clears. The bar fills toward the
 * next, and the words say fragments (the owner read "221/50" beside "251 clears" as a wrong count of clears).
 * Also the world map's (ui/worldmap.js).
 */
export function fragmentRow(state, d, { scale = 1, tag = 'div' } = {}) {
    const unique = uniqueAt(d.unique, d.tier || 1);
    const have = state.dungeons[d.id]?.fragments || 0;
    const enough = Math.floor(have / FRAGMENTS_PER_UNIQUE);
    const cls = [scale < 1 ? 'soft' : '', foundUnique(state, d.unique, d.tier || 1) ? '' : 'silhouette'].filter(Boolean).join(' ');
    const title = enough
        ? `${fmt(have)} fragments of the ${unique.name}: enough for ${enough === 1 ? 'one' : fmt(enough)} (${FRAGMENTS_PER_UNIQUE} make one)`
        : `${fmt(have)} of the ${FRAGMENTS_PER_UNIQUE} fragments that make the ${unique.name}: a clear's chest holds one`;
    return `<${tag} class="frag-row" title="${esc(title)}">${sprite(`uniq/${unique.id}`, { scale, cls, fallback: '🌟' })}<span class="frag-bar"><i style="--p:${Math.min(100, have / FRAGMENTS_PER_UNIQUE * 100).toFixed(1)}%"></i></span><span class="small frag-count">${enough ? fmt(have) : `${fmt(have)}/${FRAGMENTS_PER_UNIQUE}`} fragments</span></${tag}>`;
}

/** The choice after a clear: run it again and again, or end the dungeon (back to the stage the hero left). */
function runChoiceButtons(game) {
    const c = game.state.combat;
    const back = `${zoneForStage(c.stage).name}, stage ${c.stage}`;
    return `<div class="run-choice-btns">
        <button class="prestige-btn run-keep" onclick="FI.dungeonKeepGoing()"><b>Keep going</b><span>Again and again, until you leave</span></button>
        <button class="modal-btn btn-cancel run-end" onclick="FI.dungeonEnd()"><b>End the dungeon</b><span>Your hero fights on at ${esc(back)}</span></button>
    </div>`;
}

/** The time left at the chest, a bar that drains (patchLive keeps it moving) before the hero keeps going. */
const runCountdown = c => `<div class="run-countdown" style="--p:${(c.dungeon.choiceLeft / DUNGEON_CHOICE_MS * 100).toFixed(1)}%"><i></i><span>Keeps going on its own in <b>${Math.ceil(c.dungeon.choiceLeft / 1000)}</b> s</span></div>`;

/** After the first clear of a visit: the dungeon won, its clears and the unique's fragments, and the choice. */
export function renderRunChoiceModal(game) {
    const state = game.state;
    const c = state.combat;
    const d = choosingAfterClear(state) ? dungeonAt(c.dungeon.id, c.dungeon.tier) : null;
    if (!d) return '';
    const record = state.dungeons[d.id];
    return `<div class="modal-content narrow about-card run-choice">
        <div class="about-art" style="${paintStyle(DUNGEON_ART[d.id] || 'dungeon', 'center 55%')}${dungeonTierInfo(d.tier).hue ? `;filter:hue-rotate(${dungeonTierInfo(d.tier).hue}deg)` : ''}" aria-hidden="true"></div>
        <div class="run-choice-head"><span class="run-kicker">Dungeon cleared</span><div class="modal-header">${esc(d.name)}</div></div>
        <div class="run-choice-facts">
            <div class="run-clears">${sprite('crate', { scale: 1 })}<span><b>${fmt(record.clears)}</b> ${record.clears === 1 ? 'clear' : 'clears'}</span></div>
            ${uniqueProgress(state, d)}
        </div>
        ${runChoiceButtons(game)}
        ${runCountdown(c)}
    </div>`;
}

/** The camp in the fight's dock: the same tokens as the combat tab. */
function renderCampTokens(game) {
    if (!seen(game.state, 'camp')) return '';
    return `<div class="dock-group dock-camp ${painted('camp', 'center 60%')}"><div class="dock-title">Camp ${aboutButton('camp')}</div><div class="camp-tokens">${campTokens(game)}</div></div>`;
}

/** Prestige, perks and the upgrade in the bag: the steps of the loop that used to need another tab. */
function renderLoopActions(game) {
    const state = game.state;
    const c = state.combat;
    const parts = [];
    if (isUnlocked(state, 'prestige')) {
        const preview = game.prestigePreview();
        const line = preview.allowed ? `+${fmt(preview.tokens)} tokens${preview.skillPoints ? `, +${preview.skillPoints} SP` : ''}`
            : c.maxStage < BALANCE.prestige.minStage ? `at stage ${BALANCE.prestige.minStage}`
            : preview.blockedBy ? `after the ${afterWhat(preview)}`
            : `ready in ${duration(preview.waitMs)}`;
        // The earned switch: Auto prestiges a run that has stalled (systems/prestige.js), and says when.
        const autoIn = game.autoPrestigeIn();
        const auto = seen(state, 'auto_prestige')
            ? `<button class="dock-auto${state.settings.autoPrestige ? ' on' : ''}" onclick="FI.setAutoPrestige(${!state.settings.autoPrestige})" aria-pressed="${!!state.settings.autoPrestige}" title="Prestige by itself when a run goes ${BALANCE.prestige.autoStallMs / 60000} minutes without a new best stage">${glyph('away')}<b>Auto</b><span>${state.settings.autoPrestige ? (autoIn === null ? 'on' : `in ${duration(autoIn)}`) : 'off'}</span></button>` : '';
        // Ready, on the button itself: the first prestige at once, a later one at its wall (systems/prestige.js)
        const ready = game.prestigeReady();
        parts.push(`<div class="dock-prestige-row"><button class="prestige-btn arcane dock-prestige${ready ? ' ready' : ''}" onclick="FI.openPrestige()" ${preview.allowed ? '' : 'disabled'} title="Start a new run with permanent tokens. Stage ${Math.ceil((c.maxStage + 1) / STAGES_PER_ZONE) * STAGES_PER_ZONE} would pay ${fmt(preview.nextZoneTokens)}."><b>Prestige</b><span>${line}</span></button>${auto}</div>`);
    }
    // a run at its wall, for a player without Auto: a dungeon he clears, beside Prestige and never in its place (systems/wall.js,
    // R31); the Map opens on its gate. Its line says what a visit builds: the unique's fragments, while it isn't his
    const wall = dungeonAtWall(state, game.derived, game.now);
    if (wall) {
        const unique = ownsUnique(state, wall.unique, wall.tier) ? null : uniqueAt(wall.unique, wall.tier);
        const pieces = Math.min(FRAGMENTS_PER_UNIQUE, Math.floor(state.dungeons[wall.id]?.fragments || 0));
        parts.push(`<button class="shop-btn dock-dungeon" onclick="FI.openMap('${esc(wall.id)}')" title="${esc(`${wall.name}: its boss falls well inside its time`)}">${sprite(`mon/${wall.boss.name}`, { scale: 1, fallback: esc(wall.icon || '') })}<span><b>${esc(wall.name)}</b><span>${unique ? `${fmt(pieces)}/${fmt(FRAGMENTS_PER_UNIQUE)} ${esc(unique.name)}` : 'a sure clear'}</span></span></button>`);
    }
    if (seen(state, 'skill_points')) {
        const sp = state.prestige.skillPoints;
        const tp = seen(state, 'talents') ? talentPoints(state) : 0;   // and the War Tree's points (data/talents.js), on the same card
        const words = [sp > 0 ? `${sp} SP` : '', tp > 0 ? `${tp} talent point${tp === 1 ? '' : 's'}` : ''].filter(Boolean);
        parts.push(`<button class="shop-btn dock-perks${sp > 0 || tp > 0 ? ' ready' : ''}" onclick="FI.openPerks('${tp > 0 && !sp ? 'talents' : 'perks'}')" title="Spend skill points on perks that last forever${seen(state, 'talents') ? ', and talent points on the War Tree' : ''}"><b>Perks</b><span>${words.length ? `${words.join(' · ')} to spend` : 'no SP now'}</span></button>`);
    }
    const judge = judgeOf(game);   // what a piece is worth at the wall that binds (systems/worth.js)
    const upgrade = gearIsLocked(state) ? null : findUpgrade(state, judge);
    if (upgrade) {
        const gain = judge.gain(upgrade.item, upgrade.slot);   // what it does to him, all bonuses counted
        const words = gainWords(gain);
        const stages = stagesWords(upgrade.stages);   // and about how far it takes him
        const equip = `<button class="mini-btn dock-equip" data-item="${Number(upgrade.item.id)}" onclick="FI.equip(${Number(upgrade.item.id)})" title="It beats what you are wearing${words ? `: ${esc(words)}` : ''}">${sprite(itemSpriteKey(upgrade.item), { scale: 1, fallback: esc(upgrade.item.icon) })}<span><b>▲ Equip</b><span>${esc(upgrade.item.name)}</span>${words ? `<i class="dock-gain">${gainMarkup(gain)}${stages ? ` <b class="dock-stages">${esc(stages)}</b>` : ''}</i>` : ''}</span></button>`;
        // Equip all, beside it once two or more pieces wait (systems/inventory.js upgradesWaiting), as Auto sits by Prestige
        const waiting = upgradesWaiting(state, judge).length;
        parts.push(waiting < 2 ? equip : `<div class="dock-equip-row">${equip}<button class="mini-btn dock-equip-all" onclick="FI.equipAll()" title="Put on the best waiting piece for every slot: ${waiting} pieces"><b>▲ All</b><span>${waiting} pieces</span></button></div>`);
    }
    return parts.length ? `<div class="dock-group dock-loop ${painted('shrine', 'center 45%')}">${parts.join('')}</div>` : '';
}

function renderBattleDock(game, ui) {
    const state = game.state;
    const orders = combatOrders(game, ui);
    const inRun = state.combat.mode === 'dungeon' && !!dungeonById(state.combat.dungeon?.id);   // a dungeon's orders go in its own panel
    return `<section class="battle-dock" aria-label="Orders for the fight">
        ${inRun ? renderRunPanel(game, 'dock-group', orders) : ''}
        <div class="dock-group dock-main ${painted('supplies', 'center 55%')}">${combatMain(game)}</div>
        ${renderCampTokens(game)}
        ${renderLoopActions(game)}
        ${orders && !inRun ? `<div class="dock-group dock-orders ${painted('wartable', 'center 50%')}">${orders}</div>` : ''}
    </section>
    ${renderBattleLog(state, ui)}`;
}

// ---------- banners ----------

/** A place's banner: its painting, its name, one line and the "?" (for the tabs without a scene of their own). */
// A panel stands in its place: a painting (assets/paint) behind it, dimmed from the top down so the
// cards and words on it read (CSS .painted). Skill panels continue the painting of their stage above.
// It ends a class attribute and adds the style: class="glass-panel ${painted('market')}".
const painted = (name, focus = 'center 35%') => `painted" style="${paintStyle(name, focus)}`;
const skillPainted = id => painted(FEATURES[id]?.art || 'camp', 'center 22%');

function banner(id, { title = null, sub = null, extra = '' } = {}) {
    const f = feature(id);
    return `<div class="tab-banner" style="${artStyle(id)}">
        <div class="tab-banner-text"><h2>${title ?? esc(f.name)} ${aboutButton(id)}</h2><p>${sub ?? esc(f.blurb)}</p></div>
        ${extra ? `<div class="tab-banner-extra">${extra}</div>` : ''}
    </div>`;
}

// ---------- skills ----------

/** The pace of the work under way in this skill (systems/rates.js): XP an hour and the time to the next level. Nothing when none is. */
function paceChips(game, skillId) {
    const pace = skillPace(game.state, game.derived, skillId);
    if (!pace) return '';
    const hour = `<span ${tipAttrs('XP an hour', `About ${fmt(pace.perHour)} ${SKILLS[skillId].name} XP an hour at this pace, with the bonuses at work now`)}>${glyph('xp')} <b>${fmt(pace.perHour)}</b>/h</span>`;
    const next = pace.nextLevel ? `<span ${tipAttrs(`Level ${pace.nextLevel}`, `In about ${duration(pace.toNextMs)} at this pace`)}>${glyph('up')} <b>${duration(pace.toNextMs)}</b></span>` : '';
    return `<span class="skill-pace">${hour}${next}</span>`;
}

/** On the card being worked: how long what the hero holds lasts, with the material that runs out first. Nothing for work that takes none. */
function materialsChip(game, def) {
    const left = materialsLast(game.state, game.derived, def, game.state.action?.progress || 0);
    return left ? `<span ${tipAttrs('Materials', `${res(left.first).name} runs out first: what you hold lasts about ${duration(left.ms)} at this pace`)}>${resIcon(left.first, { scale: 0.5 })} ${duration(left.ms)}</span>` : '';
}

function xpHeader(game, skillId, extra = '') {
    const state = game.state;
    const skill = SKILLS[skillId];
    const lp = levelProgress(state.skills[skillId].xp);
    let mastery = '';
    if (MASTERY_SKILLS.includes(skillId) && seen(state, 'mastery')) {
        // the skill's whole mastery as a bar, with a mark at its next checkpoint (data/mastery.js)
        const m = skillMastery(state, skillId);
        const share = masteryShare(state, skillId);
        const next = MASTERY_CHECKPOINTS.find(c => share < c.at);
        const sped = checkpointsAt(share).reduce((sum, c) => sum + c.speed, 0);
        const where = skillId === 'smithing' ? `: ${SMELTING_RECIPES.length} bars to smelt and ${METALS.length} metals at the anvil` : '';
        const tip = `${fmt(m.levels)} mastery levels across this skill's ${m.actions} actions${where} (${m.maxed} at ${MASTERY_MAX_LEVEL})${sped ? `; its actions are ${Math.round(sped * 100)}% faster` : ''}${next ? `. At ${Math.round(next.at * 100)}%: +${Math.round(next.speed * 100)}% speed` : ''}`;
        mastery = `<button class="mastery-total" style="--share:${(share * 100).toFixed(1)}%${next ? `;--next:${next.at * 100}%` : ''}" onclick="FI.about('mastery')" title="${esc(tip)}">Mastery ${share < 0.01 && share > 0 ? '<1' : Math.floor(share * 100)}%</button>`;
    }
    return `<div class="panel-header">
        <h2><span class="h-icon">${tabIcon(skillId, 1)}</span>${skill.name} ${aboutButton(skillId)}</h2>
        <div class="skill-info">
            ${extra}${mastery}
            <span class="skill-level" style="color:color-mix(in srgb, ${skill.color} 62%, #fff); background:${skill.color}22">Level ${lp.level}${lp.level >= MAX_LEVEL ? ' ★' : ''}</span>
            <div class="xp-bar-container"><div class="xp-bar-fill" style="width:${(lp.fraction * 100).toFixed(1)}%; background:${skill.color}"></div></div>
            <span class="skill-xp">${lp.level >= MAX_LEVEL ? fmt(state.skills[skillId].xp) + ' XP' : `${fmt(lp.xpInto)} / ${fmt(lp.xpNeeded)} XP`}</span>
            ${paceChips(game, skillId)}
        </div>
    </div>`;
}

/** One action's mastery: its level, a thin bar, and (on hover) what it gives. It shows once mastery has opened. */
function masteryRow(state, skillId, mastery, label = 'Mastery') {
    if (!mastery || !seen(state, 'mastery')) return '';
    const p = masteryProgress(state, skillId, mastery.key);
    const maxed = p.level >= MASTERY_MAX_LEVEL;
    const gives = [`+${pct(mastery.speed, 1)} speed`];
    if (mastery.double) gives.push(`+${pct(mastery.double, 1)} double chance`);
    if (mastery.preserve) gives.push(`${pct(mastery.preserve, 1)} chance to keep ${skillId === 'firemaking' ? 'the log' : skillId === 'cooking' ? 'the ingredients and the log' : 'the ingredients'}`);
    const line = `${p.level > 1 ? gives.join(', ') : 'No bonus yet: every level adds a little'}. `
        + (maxed ? 'Mastered!' : p.xpNeeded - p.xpInto < 1 ? 'Next level with the next one.' : `Next level after ${duration((p.xpNeeded - p.xpInto) * 1000)} more practice (at base speed).`);
    return `<div class="mastery-row" ${tipAttrs(`${label} ${p.level}`, line)}><span class="mastery-lvl ${maxed ? 'max' : ''}">${esc(label)} ${p.level}</span><div class="mastery-bar"><div style="width:${(p.fraction * 100).toFixed(1)}%"></div></div></div>`;
}

/** XP and time in an action's card, each naming itself on hover: what it is, and what your bonuses make of it. */
function xpTimeStats(skill, xp, baseXp, interval, baseInterval) {
    const more = baseXp > 0 ? xp / baseXp - 1 : 0;
    const quicker = baseInterval > 0 ? 1 - interval / baseInterval : 0;
    const xpTip = tipAttrs('Experience', `${fmt(xp)} ${SKILLS[skill].name} XP each time${more > 0.005 ? ` (${fmt(baseXp)} at base, +${pct(more)} from your XP bonuses)` : ''}`);
    const timeTip = tipAttrs('Time', `${seconds(interval)} each time${quicker > 0.005 ? ` (${seconds(baseInterval)} at base, ${pct(quicker)} quicker with your tools, mastery and bonuses)` : ''}`);
    return `<span ${xpTip}>${glyph('xp')} ${fmt(xp)} XP</span><span ${timeTip}>${glyph('time')} ${seconds(interval)}</span>`;
}

/** The chance line for an action's stats: doubling (skill + mastery) and keeping ingredients. */
function luckStats(d, def) {
    const doubles = def.kind !== 'smith' && def.kind !== 'craft';
    const fromSkill = doubles ? d.doubleChance[def.skill] || 0 : 0;
    const fromMastery = doubles ? def.mastery?.double || 0 : 0;
    const dbl = fromSkill + fromMastery;
    const keep = def.mastery?.preserve || 0;
    const what = def.output ? `a second ${res(def.output).name}` : def.bonfireLog ? 'the log burning twice' : 'a double';
    const parts = [fromSkill > 0 && `${pct(fromSkill)} from your tools and bonuses`, fromMastery > 0 && `${pct(fromMastery, 1)} from mastery`].filter(Boolean).join(', ');
    const kept = def.bonfireLog ? 'the log' : def.skill === 'cooking' ? 'the ingredients and the log' : 'the ingredients';
    return `${dbl ? `<span ${tipAttrs('Double chance', `${pct(dbl)} chance of ${what}${parts ? ` (${parts})` : ''}`)}>${glyph('dice')} ${pct(dbl)}</span>` : ''}`
        + `${keep ? `<span ${tipAttrs('Keep chance', `${pct(keep, 1)} chance to keep ${kept} (from mastery)`)}>${glyph('keep')} ${pct(keep)}</span>` : ''}`;
}

/** What a tool tier does, in words (the "double" means something different per skill). */
function toolEffect(toolId, tier) {
    const tool = TOOLS[toolId];
    const speed = Math.round(TOOL_SPEED_PER_TIER * tier * 100);
    const dbl = Math.round(TOOL_DOUBLE_PER_TIER * tier * 100);
    if (toolId === 'hoe') return `+${speed}% crop growth speed, +${dbl}% chance of a double harvest`;
    if (toolId === 'tinderbox') return `+${speed}% firemaking speed, +${dbl}% chance a log burns twice`;
    return `+${speed}% ${SKILLS[tool.skill].name} speed, +${dbl}% double yield`;   // a speed bonus, as for the hoe and tinderbox (the time falls by less)
}

/** The tool in hand, once there is one (the Shop sells the next: systems/tools.js). */
/** A charm's picture (data/charms.js): its thing, with what it does in the corner. */
function charmIcon(charm, scale = 1) {
    return `<span class="charm-icon">${sprite(charm.icon, { scale })}<i class="charm-mark">${sprite(charm.badge, { scale: scale / 2 })}</i></span>`;
}

/** The skill's charm in its header while it has charges (data/charms.js): its picture and the charges left. */
function charmBadge(game, skillId) {
    const charm = charmForSkill(skillId);
    const left = charm ? charmCharges(game.state, charm.id) : 0;
    return left ? `<span class="tool-badge charm-badge" title="${esc(`${charm.name}: ${charm.does} ${fmt(left)} charge${left === 1 ? '' : 's'} left`)}">${charmIcon(charm, 0.5)} ${fmt(left)}</span>` : '';
}

function toolBadge(game, skillId) {
    const skill = SKILLS[skillId];
    if (!skill.tool) return '';
    const tool = TOOLS[skill.tool];
    const tier = game.state.tools[skill.tool] || 0;
    const def = tool.tiers.find(t => t.tier === tier);
    return def ? `<span class="tool-badge" title="${toolEffect(skill.tool, tier)}">${toolIcon(skill.tool)} ${esc(def.name)}</span>` : '';
}

/** Cooking lists three kinds of dish, and Hunting the forest's game and the river's fish: each line reads as a ladder. */
const RIVER_CATCH = new Set(SKILLS.hunting.nodes.filter(n => n.fish).map(n => n.produces));
function nodeGroup(skillId, node) {
    if (skillId === 'hunting') return node.fish ? 'River' : 'Forest';
    if (skillId !== 'cooking') return null;
    const input = Object.keys(node.consumes || {})[0];
    if (RESOURCES[input]?.category === 'crop') return 'From the farm';
    if (RIVER_CATCH.has(input)) return 'Fish';
    return 'Meat';
}
// A ladder shows once its place has opened: the river (and its fish in the kitchen) a little after the
// forest (systems/disclosure.js 'river'), crops with Farming; or once its ingredients are in the bag.
const GROUP_NEEDS = { River: s => seen(s, 'river'), Fish: s => seen(s, 'river'), 'From the farm': s => isUnlocked(s, 'farming') };

function skillExtras(game, skillId) {
    const state = game.state;
    if (skillId === 'firemaking') {
        const lit = bonfireLit(state, game.now);
        const bonus = Math.round(bonfireBonus(skillLevel(state, 'firemaking')) * 100);
        const doubles = Math.round(bonfireDouble(skillLevel(state, 'firemaking')) * 100);
        return `<div class="info-strip ${lit ? 'lit' : ''}">${glyph('flame')} ${lit ? `The bonfire burns for <b>${duration(state.bonfire.until - game.now)}</b>: <b>+${bonus}% XP</b> in every skill, and <b>${doubles}% doubles</b> in every skill that makes something.` : `The bonfire is out. Burn logs to light it: <b>+${bonus}% XP</b> in every skill and <b>${doubles}% doubles</b> where something is made.`}</div>`;
    }
    return '';
}

// Where an item comes from, for the tooltips on what an action needs ("from Hunting").
let itemSources = null;
function sourceOf(id) {
    if (!itemSources) {
        itemSources = {};
        for (const skill of Object.values(SKILLS)) for (const n of skill.nodes || []) if (n.produces) itemSources[n.produces] ||= skill.name;
        for (const r of SMELTING_RECIPES) itemSources[r.produces] ||= SKILLS.smithing.name;
        for (const c of CROPS) itemSources[c.produces] ||= SKILLS.farming.name;
    }
    return itemSources[id] || (RESOURCES[id]?.category === 'gem' ? `${SKILLS.mining.name}, now and then` : null);
}

/** A tooltip of the game's own (main.js shows it at once on hover, on a tap on a phone): a name in bold, then a line. */
export const tipAttrs = (title, line) => `data-tip-title="${esc(title)}" data-tip="${esc(line)}" aria-label="${esc(`${title}: ${line}`)}"`;

/** What an action needs, as small chips: the item's icon, then how many you hold of how many it takes (red when short). Hovered, a chip names its item. */
function needChips(state, consumes) {
    return Object.entries(consumes || {}).map(([id, q]) => {
        const have = state.resources[id] || 0;
        const from = sourceOf(id);
        return `<span class="need ${have >= q ? 'ok' : 'missing'}" ${tipAttrs(res(id).name, `Needs ${fmt(q)}, you have ${fmt(have)}${from ? ` · from ${from}` : ''}`)}>${resIcon(id, { scale: 0.75 })}<b>${shortQty(have)}</b><i>/${fmt(q)}</i></span>`;
    }).join(' ');
}

/**
 * One action as a card. At rest it shows only its art, its name, what it needs and how long it takes;
 * the card being worked opens up with its numbers (yield, XP, luck, mastery) and the progress bar.
 * The same numbers sit in the tooltip of the others. A locked card is the next one to earn.
 */
/** An action card's own picture (tools/cards.py), or its workshop's when it has none; null if neither. */
const cardPic = (name, fallback = null) => (CARD_ART.has(name) ? name : CARD_ART.has(fallback) ? fallback : null);
const picBand = pic => (pic ? `<div class="card-pic" style="--pic:url(assets/paint/cards/${pic}.webp)" aria-hidden="true"></div>` : '');

function actionCard(c) {
    const pic = picBand(c.pic);
    if (c.locked) {
        return `<div class="node-card locked${pic ? ' has-pic' : ''}" aria-disabled="true" style="--accent:${c.color}">
            ${pic}<div class="skill-action-art">${c.art}</div>
            <div class="node-name">${esc(c.title)}</div>
            <div class="req">${esc(c.locked)}</div>
        </div>`;
    }
    const bar = c.active
        ? `<div class="action-progress-container"><div class="action-progress-fill" ${c.progressId ? `id="${c.progressId}"` : 'data-progress="1"'} style="width:${c.progress || 0}%; background:${c.stalled ? '#ef4444' : c.color}"></div></div>`
        : '';
    return `<div ${c.id ? `id="${c.id}"` : ''} class="node-card ${c.active ? 'active' : ''} ${c.active && c.stalled ? 'stalled' : ''}${pic ? ' has-pic' : ''}" onclick="${c.onclick}" role="button" tabindex="0" aria-pressed="${!!c.active}" style="--accent:${c.color}" ${c.tip ? `title="${esc(c.tip)}"` : ''}>
        ${pic}<div class="skill-action-art" style="color:${c.color}">${c.art}</div>
        <div class="node-name">${esc(c.title)}</div>
        ${c.note ? `<div class="node-io muted small">${c.note}</div>` : ''}
        ${c.heal ? `<div class="node-io small">${c.heal}</div>` : ''}
        ${c.inputs ? `<div class="node-io small">${c.inputs}</div>` : ''}
        ${c.active
            ? `${c.have !== undefined ? `<div class="node-have" ${tipAttrs(c.haveName || c.title, `You have ${fmt(c.have)}`)}>${c.haveIcon || ''}<b>${fmt(c.have)}</b></div>` : ''}<div class="node-stats">${c.stats}</div>${c.mastery || ''}${bar}`
            : `<div class="node-time muted small">${glyph('time')} ${seconds(c.time)}</div>`}
    </div>`;
}

/** The unlocked entries of a ladder plus the next one to earn (the rest stay out of sight). */
function withNext(entries, levelOf, level) {
    const open = entries.filter(e => levelOf(e) <= level);
    const next = entries.filter(e => levelOf(e) > level).sort((a, b) => levelOf(a) - levelOf(b))[0];
    return next ? [...open, next] : open;
}

export function renderSkill(game, ui, skillId) {
    const state = game.state;
    const skill = SKILLS[skillId];
    const level = skillLevel(state, skillId);
    const d = game.derived;
    const action = state.action;
    // Group the nodes (only the kitchen has more than one ladder), and show each ladder up to its next step.
    const ladders = new Map();
    for (const node of skill.nodes) {
        const name = nodeGroup(skillId, node) || '';
        if (!ladders.has(name)) ladders.set(name, []);
        ladders.get(name).push(node);
    }
    let cards = '';
    for (const [name, nodes] of ladders) {
        if (GROUP_NEEDS[name] && !GROUP_NEEDS[name](state) && !nodes.some(n => Object.keys(n.consumes || {}).some(id => state.resources[id] > 0))) continue;
        if (name && ladders.size > 1) cards += `<h3 class="section-title grid-span">${esc(name)}</h3>`;
        for (const node of withNext(nodes, n => n.levelReq, level)) {
            const out = res(node.produces || node.bonfireLog);
            const art = resIcon(node.produces || node.bonfireLog, { scale: 1.5 });
            const pic = cardPic(node.id, skillId === 'cooking' ? 'kitchen' : POTIONS[node.produces] ? `${POTIONS[node.produces].kind}_potion` : null);   // a potion's tiers share their kind's
            if (level < node.levelReq) { cards += actionCard({ locked: `Level ${node.levelReq}`, art, pic, title: node.name, color: skill.color }); continue; }
            const active = action?.kind === 'node' && action.skill === skillId && action.id === node.id;
            const def = resolveAction(state, { kind: 'node', skill: skillId, id: node.id });
            const interval = intervalFor(def, d);
            const check = canComplete(state, def);
            const inputs = needChips(state, node.consumes);   // (a dish's log among them)
            const xp = Math.round(actionXp(node.xp, d));   // as paid: a skill potion's XP too (systems/skilling.js)
            const heals = node.produces && out.heal > 0 ? { share: out.heal * d.foodMult, hp: foodHeal(out, d) } : null;   // a dish: what it heals in the fight
            const gives = node.produces ? `${out.name}${heals ? `, heals ${pct(heals.share)} of your health (${fmt(heals.hp)} now)` : ''}${skillId === 'mining' ? ', with a 2% chance of a gem' : ''}` : `+${BASE.bonfireSecondsPerLogTier * out.tier} s of bonfire`;
            cards += actionCard({
                id: `node-${skillId}-${node.id}`, art, pic, title: node.name, color: skill.color, inputs, time: interval,
                heal: heals ? `<span class="node-heal" title="Heals ${pct(heals.share)} of your health in the fight: ${fmt(heals.hp)} now">${glyph('heart')} +${pct(heals.share)} <i>${fmt(heals.hp)}</i></span>` : '',
                tip: `${gives} · +${xp} XP · ${seconds(interval)}`,
                active, stalled: active && (action.stalled || !check.ok), onclick: `FI.startNode('${skillId}','${node.id}')`,
                have: node.produces ? state.resources[node.produces] : undefined, haveIcon: node.produces ? resIcon(node.produces) : '', haveName: node.produces ? res(node.produces).name : '',
                stats: `${xpTimeStats(skillId, xp, node.xp, interval, node.interval)}${luckStats(d, def)}${active ? materialsChip(game, def) : ''}`,
                mastery: masteryRow(state, skillId, def.mastery),
                progressId: `progress-${skillId}-${node.id}`, progress: active ? Math.min(100, action.progress / interval * 100) : 0
            });
        }
    }
    const bait = skillId === 'hunting' && seen(state, 'river') && state.resources.fishing_bait > 0 ? `<span class="tool-badge" title="Each catch at a river spot uses one bait for a ${Math.round(BAIT_EXTRA_CHANCE * 100)}% chance of a second fish">${resIcon('fishing_bait')} ${fmt(state.resources.fishing_bait)} bait</span>` : '';
    return `<section class="glass-panel skill-panel ${skillPainted(skillId)}">
        ${xpHeader(game, skillId, bait + toolBadge(game, skillId) + charmBadge(game, skillId) + (skillId !== 'farming' ? skillPotionChip(game, ui) : ''))}
        ${skillExtras(game, skillId)}
        ${NON_COMBAT_SKILLS.includes(skillId) ? renderMinigame(game, skillId) : ''}
        <div class="node-grid${state.minigame[skillId]?.boostUntil > game.now ? ' boosted' : ''}">${cards}</div>
    </section>`;
}


/** The mini-game. It arrives with the first chance to play; between chances it is one quiet line. */
export function renderMinigame(game, skillId) {
    const state = game.state;
    if (!seen(state, 'minigames')) return '';
    const conf = minigameConfig(state, skillId);   // (Hunting at a river spot plays the angler's)
    const mg = state.minigame[skillId];
    const now = game.now;
    const boostLeft = Math.max(0, mg.boostUntil - now);
    const training = state.action?.kind === 'node' && state.action.skill === skillId;
    const opportunity = hasOpportunity(state, skillId, now);
    const ch = mg.challenge;
    if (!ch && !opportunity) {
        if (boostLeft > 0) return `<div class="minigame-line live" style="--minigame-accent:${conf.accent}">${glyph('spark')} ${conf.label}: <b>×${mg.mult || BALANCE.minigame.speedMult} speed</b> · ${Math.ceil(boostLeft / 1000)}s</div>`;
        if (!training) return '';
        const wait = Math.max(0, (mg.nextOpportunityAt || now) - now);
        return `<div class="minigame-line" style="--minigame-accent:${conf.accent}">${tabIcon(skillId, 0.625)} ${conf.label} <span class="muted">· next chance ${wait < 1000 ? 'in a moment' : `in about ${duration(wait)}`}</span> ${aboutButton('minigames')}</div>`;
    }
    let body;
    if (ch) {
        // the time left, as a bar draining under the prompt
        const left = Math.max(0, Math.min(1, (ch.expiresAt - now) / CHALLENGE_MS));
        const timer = `<i class="mg-time" style="--p:${(left * 100).toFixed(1)}%" aria-label="${Math.max(0, Math.ceil((ch.expiresAt - now) / 1000))} seconds left"></i>`;
        if (ch.type === 'timing' || ch.type === 'moving-target') {
            // the zone's gold centre is Perfect (systems/minigame.js PERFECT_SHARE)
            const perfect = `<i class="minigame-perfect" style="left:${((1 - PERFECT_SHARE) / 2) * 100}%; width:${PERFECT_SHARE * 100}%"></i>`;
            body = `<div class="minigame-prompt">${ch.type === 'timing' ? 'Tap when the marker is in the zone.' : esc(conf.desc)} <span class="muted">Its gold centre is Perfect.</span></div>${timer}
                <div class="minigame-timing-track"><div class="minigame-timing-zone" style="left:${ch.zoneStart * 100}%; width:${ch.zoneWidth * 100}%; background:${conf.accent}">${perfect}</div>
                <div class="minigame-timing-marker" id="mg-marker-${skillId}" style="left:${animatedPosition(ch, now) * 100}%; background:${conf.accent}">${conf.marker ? sprite(conf.marker, { scale: 0.75, cls: 'soft' }) : ''}</div></div>
                <div class="minigame-actions"><button class="minigame-action-btn" onclick="FI.resolveMinigame('${skillId}')">${ch.type === 'timing' ? 'Tap now' : conf.button || 'Strike'}</button><button class="minigame-secondary-btn" onclick="FI.failMinigame('${skillId}')">Skip</button></div>`;
        } else {
            // a held game: the band moves; held inside it, the bar under it fills (patchLive moves them each frame)
            const { lo, hi } = bandAt(ch, now);
            const band = `<div class="${ch.type === 'drag' ? 'minigame-drag-zone' : 'minigame-band'}" id="mg-band-${skillId}" style="left:${lo * 100}%; width:${(hi - lo) * 100}%; background:${conf.accent}"></div>`;
            const hold = `<div class="minigame-hold" title="Held in the band, this fills; out of it, it slips back"><i id="mg-hold-${skillId}" style="width:${(ch.progress || 0) * 100}%; background:${conf.accent}"></i></div>`;
            body = ch.type === 'heat'
                ? `<div class="minigame-prompt">${esc(conf.desc)}</div>${timer}
                <div class="minigame-heat-track${ch.inside ? ' inside' : ''}" id="mg-track-${skillId}">${band}<div class="minigame-heat-fill" id="mg-heat-${skillId}" style="width:${ch.heat * 100}%; background:${conf.accent}"></div></div>${hold}
                <div class="minigame-actions"><button class="minigame-action-btn" onclick="FI.pumpHeat('${skillId}')">${glyph('flame')} Tap heat</button><button class="minigame-secondary-btn" onclick="FI.failMinigame('${skillId}')">Skip</button></div>`
                : `<div class="minigame-prompt">${esc(conf.desc)}</div>${timer}
                <div class="minigame-drag-shell${ch.inside ? ' inside' : ''}" id="mg-track-${skillId}">${band}
                <input type="range" min="0" max="1" step="0.005" value="${ch.dragValue.toFixed(3)}" class="minigame-drag-slider" aria-label="The stabiliser" oninput="FI.setDragValue('${skillId}', this.value)"></div>${hold}
                <div class="minigame-actions"><button class="minigame-secondary-btn" onclick="FI.failMinigame('${skillId}')">Vent</button></div>`;
        }
    } else {
        body = `<div class="minigame-prompt pulse">A chance appears! <span class="muted">${esc(conf.desc)} (${Math.ceil((mg.opportunityUntil - now) / 1000)}s)</span></div>
            <button class="minigame-action-btn" onclick="FI.startMinigame('${skillId}')">${conf.actionText}</button>`;
    }
    return `<div class="minigame-panel" style="--minigame-accent:${conf.accent}">
        <div class="minigame-header">
            <div class="minigame-title">${tabIcon(skillId, 0.75)} ${conf.label} ${aboutButton('minigames')}</div>
            <div class="minigame-boost-pill ${boostLeft > 0 ? 'live' : ''}">${boostLeft > 0 ? `×${mg.mult || BALANCE.minigame.speedMult} speed · ${Math.ceil(boostLeft / 1000)}s` : `Win: ×${BALANCE.minigame.speedMult} speed for ${Math.round((BALANCE.minigame.boostMs + Math.max(0, mg.streak) * BALANCE.minigame.streakMs) / 1000)}s`}${mg.streak > 1 ? ` · streak ${mg.streak}` : ''}</div>
        </div>
        ${body}
    </div>`;
}

// ---------- smithing & crafting ----------

/** A recipe (smelting, forging, jewellery, a tool) as an action card. */
function recipeCard({ title, icon, pic = null, color, inputs, note = '', have, haveIcon, haveName = '', skill, xp, baseXp, interval, baseInterval, active, stalled, onclick, disabled, reqText, luck = '', mastery = '', tip = '' }, state) {
    if (disabled) return actionCard({ locked: reqText, art: icon, pic, title, color });
    return actionCard({
        id: `card-${title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`, art: icon, pic, title, color, note, inputs: needChips(state, Object.fromEntries(inputs)), time: interval,
        tip: tip || `+${xp} XP · ${seconds(interval)}`, active, stalled: active && stalled, onclick, have, haveIcon, haveName,
        stats: `${xpTimeStats(skill, xp, baseXp ?? xp, interval, baseInterval ?? interval)}${luck}`, mastery
    });
}

/** The steps of a workshop as a row of tabs: one step on screen at a time. */
// A view may carry a picture (HTML) to show instead of its step number, when the views are not steps.
function segments(views, current, handler, label) {
    return `<div class="seg" role="group" aria-label="${esc(label)}">${views.map(([id, text, pic], i) =>
        `<button class="seg-btn${current === id ? ' on' : ''}" onclick="${handler}('${id}')" aria-pressed="${current === id}">${pic ? `<span class="seg-pic">${pic}</span>` : `<b>${i + 1}</b>`}${esc(text)}</button>`).join('')}</div>`;
}

export function renderSmithing(game, ui) {
    const state = game.state;
    const d = game.derived;
    const level = skillLevel(state, 'smithing');
    const action = state.action;
    const anvil = seen(state, 'anvil');
    // smelting, and the anvil once it opens (forging is gone: every weapon and piece of armour drops; tools are bought in the Shop)
    const view = anvil && ui.smithView === 'anvil' ? 'anvil' : 'smelt';
    let body = '';
    if (view === 'smelt') {
        body = `<div class="node-grid">${withNext(SMELTING_RECIPES, r => r.levelReq, level).map(r => {
            const def = resolveAction(state, { kind: 'smelt', id: r.id });
            const active = action?.kind === 'smelt' && action.id === r.id;
            return recipeCard({
                title: r.name, icon: resIcon(r.produces, { scale: 1.5 }), pic: cardPic(r.id, 'smithy'), color: res(r.produces).color, inputs: Object.entries(r.consumes),
                have: state.resources[r.produces], haveIcon: resIcon(r.produces), haveName: res(r.produces).name,
                skill: 'smithing', xp: Math.round(actionXp(r.xp, d)), baseXp: r.xp, interval: intervalFor(def, d), baseInterval: r.interval, luck: luckStats(d, def) + (active ? materialsChip(game, def) : ''), mastery: masteryRow(state, 'smithing', def.mastery),
                active, stalled: action?.stalled,
                onclick: `FI.smelt('${r.id}')`, disabled: level < r.levelReq, reqText: `Level ${r.levelReq}`
            }, state);
        }).join('')}</div>`;
    } else if (view === 'anvil') {
        body = renderAnvil(state, ui);
    }
    return `<section class="glass-panel skill-panel ${skillPainted('smithing')}">
        ${xpHeader(game, 'smithing', charmBadge(game, 'smithing') + skillPotionChip(game, ui))}
        ${anvil ? segments([['smelt', 'Smelt'], ['anvil', 'Anvil']], view, 'FI.smithView', 'Smithing steps') : ''}
        ${body}
    </section>`;
}

/**
 * The anvil (systems/anvil.js): every weapon and piece of armour the hero wears, with its two jobs,
 * reinforcing (+1) and rerolling its bonuses, and the bars and essence each takes. A job that can be
 * done now glows; one that waits on Smithing names the level.
 */
function renderAnvil(state, ui = {}) {
    const worn = SMITHING_TYPES.map(type => state.equipped[type]).filter(Boolean);
    if (!worn.length) return '<p class="muted small anvil-empty">Wear a weapon or a piece of armour to work it here.</p>';
    // a reroll just made (main.js FI.reroll): its piece's new bonuses glow a few seconds
    const rolled = ui.anvilRolled && Date.now() - ui.anvilRolled.at < ANVIL_ROLL_GLOW_MS ? ui.anvilRolled : null;
    return `${anvilMastery(state)}<div class="anvil-grid">${worn.map(item => anvilCard(state, item, rolled && Number(rolled.id) === Number(item.id) ? rolled.before : null)).join('')}</div>`;
}
/**
 * Each open metal's mastery (data/mastery.js forgeKey): the work at the anvil trains it, a second of practice a bar, and each
 * level takes bars off that metal's jobs (systems/anvil.js anvilCost). Smithing's other actions show theirs on their cards.
 * Practise (systems/anvil.js practise, the research loop's P-058): with bars of a metal held, a tap works them for its
 * mastery alone, to its next level, so a lower metal trains without a worn piece of it.
 */
function anvilMastery(state) {
    if (!seen(state, 'mastery')) return '';
    const level = skillLevel(state, 'smithing');
    const metals = METALS.filter(m => m.levelReq <= level).map(m => {
        const p = masteryProgress(state, 'smithing', forgeKey(m.bar));
        const off = masteryBonus(p.level, { produces: false, hasInputs: true }).preserve;
        const tip = tipAttrs(`${m.name} at the anvil: mastery ${p.level}`, `${off ? `Its jobs take ${pct(off, 1)} fewer ${m.name.toLowerCase()} bars` : 'No bonus yet: every level adds a little'}. Each bar worked is a second of practice.`);
        const drill = practiseCost(state, m.bar);
        const practise = drill && drill.why !== 'max' && drill.why !== 'level'
            ? `<button class="anvil-practise${drill.ok ? ' ready' : ''}" onclick="FI.practise('${m.bar}')" ${drill.ok ? '' : 'aria-disabled="true"'} title="${esc(drill.ok ? `Practise: ${fmt(drill.bars)} ${m.name.toLowerCase()} bar${drill.bars === 1 ? '' : 's'} for its mastery alone${drill.bars < drill.need ? '' : `, to ${p.level + 1}`} (no slot's levels)` : `Practise needs ${m.name.toLowerCase()} bars`)}" aria-label="Practise ${esc(m.name)}: ${fmt(drill.ok ? drill.bars : drill.need)} bars">${glyph('up')}<span>Practise</span><b>${fmt(drill.ok ? drill.bars : drill.need)}</b></button>` : '';
        return `<div class="anvil-metal" id="metal-${m.bar}" ${tip}>${resIcon(m.bar)}<span class="mastery-lvl${p.level >= MASTERY_MAX_LEVEL ? ' max' : ''}">${p.level}</span><div class="mastery-bar"><div style="width:${(p.fraction * 100).toFixed(1)}%"></div></div>${off ? `<span class="anvil-metal-off">−${pct(off, 1)} bars</span>` : ''}${practise}</div>`;
    }).join('');
    return `<div class="anvil-metals" aria-label="Mastery of each metal at the anvil"><span class="loadout-label">Mastery</span>${metals}</div>`;
}
/** How long a reroll's new bonuses glow on the anvil. */
export const ANVIL_ROLL_GLOW_MS = 4000;

// The forge's levels belong to the slot (data/workshop.js): the card is the slot's, with the piece worn there, its
// plate (+14), its bonuses (each one a reroll just brought glowing: `before`, the bonuses it had), what the next level
// does ("Weapon slot +14 → +15: +5% attack") and the jobs.
function anvilCard(state, item, before = null) {
    const id = Number(item.id);
    const slot = item.type;
    const up = forgeLevel(state, slot);
    const stat = (value, mult) => fmt(Math.round((value || 0) * mult));
    const now = forgeMult(up);
    const next = forgeMult(up + 1);
    const step = pct(forgeStepGain(up), forgeStepGain(up) < 0.1 ? 1 : 0).replace('.0%', '%');
    const what = item.atk && item.def ? 'attack and defence' : item.atk ? 'attack' : 'defence';
    const slotName = TYPE_NAMES[slot] === 'Sword' ? 'Weapon' : TYPE_NAMES[slot];
    const job = (kind, art, label, tip) => {
        const cost = anvilCost(state, item, kind);
        if (cost.why === 'none') return '';
        if (cost.why === 'max') return '<span class="anvil-done">As strong as the forge makes it</span>';
        if (cost.why === 'level') return `<span class="req">Smithing ${cost.level}</span>`;
        return `<button class="anvil-btn${cost.ok ? ' ready' : ''}" onclick="FI.${kind}(${id})" ${cost.ok ? '' : 'aria-disabled="true"'} title="${esc(tip)}">
            <span class="anvil-job">${art}<b>${label}</b></span><span class="anvil-cost">${needChips(state, { [cost.bar]: cost.bars, essence: cost.essence })}</span></button>`;
    };
    const lines = [item.atk ? `${ATK_ICON} ${stat(item.atk, now)} <i>→ ${stat(item.atk, next)}</i>` : '', item.def ? `${DEF_ICON} ${stat(item.def, now)} <i>→ ${stat(item.def, next)}</i>` : ''].filter(Boolean);
    const bonuses = item.affixes?.length ? item.affixes.map(describeAffix).join(', ') : '';
    const rung = `${slotName} slot +${up} → +${up + 1}: +${step} ${what}`;
    return `<div class="anvil-card" id="anvil-${id}" style="--r:${esc(item.color || '#e2e8f0')}">
        <div class="anvil-art">${sprite(itemSpriteKey(item), { scale: 2, fallback: esc(item.icon) })}${up ? `<span class="anvil-plus" title="${esc(`The ${slotName.toLowerCase()} slot's forge levels: every piece worn there has them`)}">+${up}</span>` : ''}</div>
        <div class="anvil-name">${esc(item.name)}</div>
        <div class="anvil-stats small">${lines.join(' ')}</div>
        ${bonusList(item, before)}
        <div class="anvil-next small">${esc(rung)}</div>
        <div class="anvil-jobs">
            ${job('reinforce', glyph('up'), `+${up + 1}`, rung)}
            ${job('reroll', glyph('dice'), 'Reroll', `New bonuses in place of ${bonuses || 'these'}`)}
        </div>
    </div>`;
}

/** A piece's bonuses on an anvil's or a bench's card, each one a reroll just brought glowing ("new"): `before`, the bonuses it had. */
function bonusList(item, before = null) {
    if (!item.affixes?.length) return '<div class="anvil-bonuses muted small">No bonuses</div>';
    const kept = new Set(before || []);
    return `<ul class="anvil-bonuses small${before ? ' rolled' : ''}">${item.affixes.map(a => { const text = describeAffix(a); const fresh = before && !kept.has(text); return `<li${fresh ? ' class="new"' : ''}>${esc(text)}</li>`; }).join('')}</ul>`;
}

/**
 * The jeweller's bench (systems/bench.js): every piece of jewellery the hero wears, with its two jobs, upgrading it a
 * level and rerolling its bonuses, and the gems and essence each takes. A job that can be done now glows; one that
 * waits on Crafting names the level.
 */
function renderBench(state, ui = {}) {
    const worn = ['Neck', 'Ring1', 'Ring2', 'Ear1', 'Ear2'].map(slot => state.equipped[slot]).filter(Boolean);
    if (!worn.length) return '<p class="muted small anvil-empty">Wear a ring, an earring or an amulet to work it here.</p>';
    // a reroll just made (main.js FI.benchReroll): its piece's new bonuses glow a few seconds
    const rolled = ui.benchRolled && Date.now() - ui.benchRolled.at < ANVIL_ROLL_GLOW_MS ? ui.benchRolled : null;
    return `<div class="anvil-grid">${worn.map(item => benchCard(state, item, rolled && Number(rolled.id) === Number(item.id) ? rolled.before : null)).join('')}</div>`;
}

// The bench's levels belong to the slot (data/workshop.js), as the anvil's do: the card is the slot's, with the piece
// worn there, its plate (+14), what the next level does ("Ring slot +14 → +15: +5% attack and defence"), its bonuses
// and the jobs, priced in gems of the best tier the slot has held and essence.
function benchCard(state, item, before = null) {
    const id = Number(item.id);
    const slot = benchSlotOf(state, item);
    const up = benchLevel(state, slot);
    const stat = (value, level) => fmt(Math.round((value || 0) * forgeMult(level)));
    const line = (value, icon) => (value ? `${icon} ${stat(value, up)} <i>→ ${stat(value, up + 1)}</i>` : '');
    const step = pct(forgeStepGain(up), forgeStepGain(up) < 0.1 ? 1 : 0).replace('.0%', '%');
    const slotName = TYPE_NAMES[item.type] || item.type;
    const job = (kind, art, label, tip) => {
        const cost = benchCost(state, item, kind);
        if (cost.why === 'none') return '';
        if (cost.why === 'max') return '<span class="anvil-done">As strong as the bench makes it</span>';
        if (cost.why === 'level') return `<span class="req">Crafting ${cost.level}</span>`;
        return `<button class="anvil-btn${cost.ok ? ' ready' : ''}" onclick="FI.${kind === 'upgrade' ? 'benchUpgrade' : 'benchReroll'}(${id})" ${cost.ok ? '' : 'aria-disabled="true"'} title="${esc(tip)}">
            <span class="anvil-job">${art}<b>${label}</b></span><span class="anvil-cost">${needChips(state, { [cost.gem]: cost.gems, essence: cost.essence })}</span></button>`;
    };
    const bonuses = item.affixes?.length ? item.affixes.map(describeAffix).join(', ') : '';
    const rung = `${slotName} slot +${up} → +${up + 1}: +${step} attack and defence`;
    return `<div class="anvil-card bench-card" id="bench-${id}" style="--r:${esc(item.color || '#e2e8f0')}">
        <div class="anvil-art">${sprite(itemSpriteKey(item), { scale: 2, fallback: esc(item.icon) })}${up ? `<span class="anvil-plus" title="${esc(`The ${slotName.toLowerCase()} slot's bench levels: every piece worn there has them`)}">+${up}</span>` : ''}</div>
        <div class="anvil-name">${esc(item.name)}</div>
        <div class="anvil-stats small">${[line(item.atk, ATK_ICON), line(item.def, DEF_ICON)].filter(Boolean).join(' ')}</div>
        ${bonusList(item, before)}
        <div class="anvil-next small">${esc(rung)}</div>
        <div class="anvil-jobs">
            ${job('upgrade', glyph('up'), `+${up + 1}`, rung)}
            ${job('reroll', glyph('dice'), 'Reroll', `New bonuses in place of ${bonuses || 'these'}`)}
        </div>
    </div>`;
}

/**
 * Picture tiles to pick a material for the anvil or the bench (a metal, a setting, a gem): each with
 * how many you hold, the picked one lit. Its small label says what is being picked. An option that is no
 * material (the bench's plain piece) brings its own `icon` and `sub` line, and `title`.
 */
function materialPicks(label, options, picked, handler) {
    if (!options.length) return '';
    const tiles = options.map(o => {
        const title = o.title || `${o.name}: ${fmt(o.have)}`;
        return `<button class="pick${o.id === picked ? ' on' : ''}${o.have > 0 ? '' : ' empty'}" onclick="${handler}('${o.id}')" title="${esc(title)}" aria-label="${esc(title)}" aria-pressed="${o.id === picked}">${o.icon || resIcon(o.id, { scale: 1.25 })}<span class="pick-sub">${o.sub ?? shortQty(o.have)}</span></button>`;
    }).join('');
    return `<div class="material-picks"><span class="loadout-label">${label}</span><div class="pick-row" role="group" aria-label="${label}">${tiles}</div></div>`;
}

/**
 * A tool in the Shop (systems/tools.js): its next tier, what it does for its skill, and its bars and logs as the price
 * (each one short shown dim); the skill's level it waits for, if it does. At its best, said so.
 */
function toolShopItem(game, toolId) {
    const state = game.state;
    const tool = TOOLS[toolId];
    const buy = toolPurchase(state, toolId);
    const icon = toolIcon(toolId, { scale: 1.5 });
    if (!buy.next) return `<div class="shop-item tool-item best"><div class="shop-art">${icon}</div>
        <div class="shop-item-info"><span class="shop-item-name">${esc(tool.tiers[tool.tiers.length - 1].name)}</span><span class="shop-item-desc">The best there is: ${toolEffect(toolId, tool.tiers.length)}</span></div></div>`;
    const price = Object.entries(buy.next.consumes).map(([id, qty]) => `<span class="${(state.resources[id] || 0) < qty ? 'short' : ''}" title="${esc(`${qty} ${res(id).name} (you have ${fmt(state.resources[id] || 0)})`)}">${fmt(qty)} ${resIcon(id)}</span>`).join(' ');
    const waits = buy.why === 'level' ? `<span class="shop-item-req">${esc(SKILLS[tool.skill].name)} ${buy.next.levelReq}</span>` : '';
    return `<div class="shop-item tool-item${buy.ok ? ' ready' : ''}" title="${esc(`${buy.next.name}: ${toolEffect(toolId, buy.next.tier)}`)}">
        <div class="shop-art">${icon}</div>
        <div class="shop-item-info"><span class="shop-item-name">${esc(buy.next.name)}</span><span class="shop-item-desc">${toolEffect(toolId, buy.next.tier)}</span>${waits}</div>
        <button class="gold-btn tool-price" onclick="FI.buyTool('${toolId}')" ${buy.ok ? '' : 'disabled'} aria-label="${esc(`Buy ${buy.next.name}`)}">${price}</button>
    </div>`;
}

/** A charm in the Shop (data/charms.js): what it does, its charges, the ones held, and its essence price. */
function charmShopItem(game, charm) {
    const state = game.state;
    const held = charmCharges(state, charm.id);
    const can = (state.resources.essence || 0) >= charm.essence;
    return `<div class="shop-item charm-item${can ? ' ready' : ''}" title="${esc(`${charm.name}: ${charm.does} ${charm.charges} charges a purchase; they stack, and stay through every prestige`)}">
        <div class="shop-art">${charmIcon(charm, 1.5)}</div>
        <div class="shop-item-info"><span class="shop-item-name">${esc(charm.name)}${held ? ` <span class="muted small">${fmt(held)} left</span>` : ''}</span><span class="shop-item-desc">${esc(charm.does)} ${tabIcon(charm.skill, 0.5)} +${fmt(charm.charges)} charges</span></div>
        <button class="gold-btn" onclick="FI.buyCharm('${charm.id}')" ${can ? '' : 'disabled'} aria-label="${esc(`Buy ${charm.name} for ${charm.essence} essence`)}">${resIcon('essence')} ${fmt(charm.essence)}</button>
    </div>`;
}

export function renderCrafting(game, ui) {
    const state = game.state;
    const bench = seen(state, 'bench');
    const view = bench && ui.craftView === 'bench' ? 'bench' : 'craft';
    return `<section class="glass-panel skill-panel ${skillPainted('crafting')}">
        ${xpHeader(game, 'crafting', skillPotionChip(game, ui))}
        ${bench ? segments([['craft', 'Craft'], ['bench', 'Bench']], view, 'FI.craftView', 'Crafting steps') : ''}
        ${view === 'bench' ? renderBench(state, ui) : renderCraftStep(game, ui)}
    </section>`;
}

/** Crafting's first step: the setting and the gem picked, and a card for each piece they make. */
function renderCraftStep(game, ui) {
    const state = game.state;
    const d = game.derived;
    const level = skillLevel(state, 'crafting');
    const action = state.action;
    const bars = JEWEL_BARS.filter(b => level >= b.levelReq);
    const gems = GEM_TIERS.filter(g => level >= g.levelReq);
    const bar = bars.find(b => b.bar === ui.craftBar) || [...bars].reverse().find(b => state.resources[b.bar] > 0) || bars[0] || JEWEL_BARS[0];
    // the gem picked, else the best one held; with none held, the plain piece (the setting alone, data/workshop.js PLAIN)
    const plain = ui.craftGem === PLAIN || (!gems.some(g => g.gem === ui.craftGem) && !gems.some(g => state.resources[g.gem] > 0));
    const gem = plain ? null : gems.find(g => g.gem === ui.craftGem) || [...gems].reverse().find(g => state.resources[g.gem] > 0) || gems[gems.length - 1] || GEM_TIERS[0];
    const gemId = plain ? PLAIN : gem.gem;
    const recipes = CRAFTING_TYPES.map(type => ({ type, recipe: resolveAction(state, { kind: 'craft', type, bar: bar.bar, gem: gemId }) }));
    const cards = withNext(recipes, r => r.recipe.levelReq, level).sort((a, b) => a.recipe.levelReq - b.recipe.levelReq).map(({ type, recipe }) => {
        const active = action?.kind === 'craft' && action.type === type && action.bar === bar.bar && action.gem === gemId;
        return recipeCard({
            title: `${plain ? bar.name : res(gem.gem).name} ${TYPE_NAMES[type]}`, icon: sprite(`item/${type}/${plain ? 1 : res(gem.gem).tier}`, { scale: 1.5, fallback: TYPE_ICONS[type] }), pic: cardPic(`craft_${type}`, 'jeweller'), color: res(plain ? bar.bar : gem.gem).color,
            inputs: Object.entries(recipe.consumes), skill: 'crafting', xp: Math.round(actionXp(recipe.xp, d)), baseXp: recipe.xp, interval: intervalFor(recipe, d), baseInterval: recipe.interval, luck: luckStats(d, recipe) + (active ? materialsChip(game, recipe) : ''),
            active, stalled: action?.stalled,
            onclick: `FI.craft('${type}','${bar.bar}','${gemId}')`, disabled: level < recipe.levelReq, reqText: `Level ${recipe.levelReq}`
        }, state);
    }).join('');
    const plainPick = { id: PLAIN, name: 'No gem', have: state.resources[bar.bar], icon: sprite('item/Ring/1', { scale: 1.25, fallback: TYPE_ICONS.Ring }), sub: 'plain',
        title: 'No gem: a plain piece, the setting alone, for less XP' };
    return `<div class="forge-bar">
            ${materialPicks('Setting', bars.map(b => ({ id: b.bar, name: `${b.name} setting`, have: state.resources[b.bar] })), bar.bar, 'FI.selectCraftBar')}
            ${materialPicks('Gem', [plainPick, ...gems.map(g => ({ id: g.gem, name: res(g.gem).name, have: state.resources[g.gem] }))], gemId, 'FI.selectCraftGem')}
            ${masteryRow(state, 'crafting', resolveAction(state, { kind: 'craft', type: CRAFTING_TYPES[0], bar: bar.bar, gem: gemId }).mastery, plain ? 'Plain jewellery' : `${res(gem.gem).name} jewellery`)}
        </div>
        <div class="node-grid">${cards}</div>`;
}

// ---------- inventory ----------

// The inventory is an armory: the hero with a slot for each piece of gear, the bag as a grid of tiles,
// and the item on the table (the one picked, or hovered) with everything that can be done with it.
const SLOT_LABELS = { Ring1: 'Ring', Ring2: 'Ring', Ear1: 'Earring', Ear2: 'Earring' };
// The jewellery slots join the doll once jewellery exists for the player (Crafting, or a first ring).
const DOLL = {
    plain: { left: ['Head', 'Body', 'Legs'], right: ['Gloves', 'Boots'] },
    jewelled: { left: ['Head', 'Neck', 'Body', 'Legs', 'Boots'], right: ['Gloves', 'Ring1', 'Ring2', 'Ear1', 'Ear2'] }
};
const DOLL_HANDS = ['Weapon', 'Shield'];

/** An item anywhere: worn (with its slot) or in the bag. */
function findItem(state, id) {
    if (id === null || id === undefined) return null;
    for (const slot of EQUIP_SLOTS) if (state.equipped[slot]?.id === id) return { item: state.equipped[slot], slot };
    const item = state.inventory.find(i => i.id === id);
    return item ? { item, slot: null } : null;
}

function itemTile(state, item, { slot = null, selected = false, judge = null } = {}) {
    const id = Number(item.id);
    // a worn piece's plate is its slot's levels (the anvil's forge, the jeweller's bench); one in the bag has none of its own
    const up = !slot ? 0 : onAnvil(item) ? forgeLevel(state, slot) : benchLevel(state, slot);
    const rarity = RARITIES.find(r => r.id === item.rarity);
    const steps = Math.max(0, RARITIES.indexOf(rarity));   // its rarity told twice: a pip for each step above Common, beside the colour
    const wearable = canWear(state, item);
    const better = !slot && wearable && isUpgrade(state, item, judge || undefined);
    const label = `${item.name}${up ? ` +${up}` : ''}, ${rarity?.name || item.rarity}${better ? ', better than what you wear' : ''}${item.locked ? ', locked' : ''}`;
    return `<button class="tile r-${esc(item.rarity)}${selected ? ' selected' : ''}${wearable ? '' : ' unwearable'}" style="--r:${esc(item.color || rarity?.color || '#e2e8f0')}" onclick="FI.selectItem(${id})" onmouseenter="FI.previewItem(${id})" onmouseleave="FI.previewItem(null)" aria-label="${esc(label)}" aria-pressed="${selected}">${sprite(itemSpriteKey(item), { scale: 1.5, cls: 'tile-icon', fallback: esc(item.icon) })}${steps ? `<i class="tile-pips" style="--pips:${steps}" aria-hidden="true"></i>` : ''}${up ? `<b class="tile-up">+${up}</b>` : ''}${item.locked ? `<i class="tile-lock" aria-hidden="true">${glyph('lock', { scale: 0.5 })}</i>` : ''}${better ? '<i class="tile-better" aria-hidden="true">▲</i>' : ''}</button>`;
}

function dollSlot(state, slot, selectedId) {
    const item = state.equipped[slot];
    const label = SLOT_LABELS[slot] || slot;
    const forge = forgeLevel(state, slot) || benchLevel(state, slot);   // (an empty slot keeps its levels for the next piece)
    const tile = item
        ? itemTile(state, item, { slot, selected: item.id === selectedId })
        : `<div class="tile empty" title="${label}: empty${forge ? `, +${forge} kept for the next piece` : ''}">${sprite(slotSpriteKey(slot.replace(/\d$/, '')), { scale: 1.5, cls: 'tile-icon', fallback: TYPE_ICONS[slot.replace(/\d$/, '')] })}${forge ? `<b class="tile-up">+${forge}</b>` : ''}</div>`;
    return `<div class="doll-slot">${tile}<span class="doll-label">${label}</span></div>`;
}

/** The item on the table: stats, affixes, how it compares with what is worn, and what can be done with it. */
/** A count that fits in a tile's corner: 240, 4.5K, 12K, 3.10M. */
function shortQty(n) {
    if (n < 1000) return String(Math.floor(n));
    if (n < 1e6) return `${(n / 1000).toFixed(n < 1e4 ? 1 : 0)}K`;
    return fmt(n);
}

/** One material in the bank: its icon and how many. */
function bankTile(id, state, picked) {
    const r = res(id);
    return `<button class="tile bank-tile${picked === id ? ' selected' : ''}" style="--r:${r.color}" onclick="FI.selectRes('${id}')" title="${esc(r.name)}" aria-label="${esc(r.name)}: ${fmt(state.resources[id])}" aria-pressed="${picked === id}">${resIcon(id, { scale: 1.5, cls: 'tile-icon' })}<span class="bank-qty">${shortQty(state.resources[id])}</span></button>`;
}

/** The picked material: what it is, how many, and selling it. */
function bankDetail(id, state, derived) {
    const r = res(id);
    // food heals as the fight heals it: a share of max health (Chef and Gourmet included)
    const about = [r.category, r.heal > 0 && derived ? `heals ${pct(r.heal * (derived.foodMult || 1))} of your health (${fmt(foodHeal(r, derived))} now)` : '', r.desc ? esc(r.desc) : ''].filter(Boolean).join(' · ');
    const sell = id === 'essence'
        ? '<span class="muted small">Upgrades and reforges gear</span>'
        : !(sellValue(id) > 0) ? '<span class="muted small">No one buys it: it is kept for its use</span>'
        : `<div class="res-actions"><span class="muted small">${coinIcon()} ${sellValue(id)} each</span><button class="mini-btn" onclick="FI.sellRes('${id}',1)">Sell 1</button><button class="mini-btn" onclick="FI.sellRes('${id}',10)">10</button><button class="mini-btn" onclick="FI.sellRes('${id}',1e9)">All</button></div>`;
    return `<div class="bank-detail" style="--r:${r.color}">
        <div class="bank-detail-art">${resIcon(id, { scale: 2 })}</div>
        <div class="bank-detail-text"><b style="color:${r.color}">${esc(r.name)}</b><span class="muted small">${about}</span><span class="bank-detail-qty">×${fmt(state.resources[id])}</span></div>
        ${sell}
    </div>`;
}

// Attack speed, crit chance, dodge and lifesteal stop at their caps (core/modifiers.js BASE.caps): a small, quiet mark says
// so where they show, its rule in a tip a phone opens with a tap (every deep hero the simulator made sat 7 to 48 points past
// attack speed's, adding nothing; a player asked for the other three, 19 November 2026).
const capMark = line => `<i class="cap-mark" ${tipAttrs('At the cap', line)}>cap</i>`;
/** The capped stats: how a tip names each and writes its cap (attack speed is a bonus on the base swing, the rest are chances). */
const CAPPED = {
    attackSpeed: { name: 'speed', cap: () => `+${pct(BASE.caps.attackSpeed)}` },
    critChance: { name: 'crit chance', cap: () => pct(BASE.caps.critChance) },
    dodge: { name: 'dodge', cap: () => pct(BASE.caps.dodge) },
    lifesteal: { name: 'lifesteal', cap: () => pct(BASE.caps.lifesteal) }
};
/** A capped stat as the hero has it before its cap (attack speed without Focus's, which turns to damage past it). */
const beforeCap = (d, stat) => (stat === 'attackSpeed' ? d.attackSpeedBonus : d.uncapped[stat]);
const atCap = (value, stat) => value >= BASE.caps[stat] - 1e-9;   // (small bonuses added up: 0.05 + 0.7 must reach 0.75)
/** The mark on the hero's own figure at a cap: the cap, and what his comes to. */
const heroCapMark = (d, stat, label) => (atCap(beforeCap(d, stat), stat)
    ? capMark(`${label} stops at ${CAPPED[stat].cap()}, and yours comes to ${stat === 'attackSpeed' ? '+' : ''}${pct(beforeCap(d, stat))}: more adds nothing.`) : '');
/** A piece of gear's bonus to a stat as it counts now (a Trial's share of gear too); 0 for none. */
const gearBonus = (state, item, stat) => (item?.affixes || []).reduce((n, a) => n + (a.stat === stat ? a.value : 0), 0) * (trialBite(state).gear ?? 1);

export function renderItemDetail(game, id) {
    const state = game.state;
    const found = findItem(state, id);
    if (!found) {
        return `<div class="detail-empty"><p class="muted">Tap a piece of gear to look at it here.</p></div>`;
    }
    const { item, slot } = found;
    const itemId = Number(item.id);
    // every piece has its slot's levels (the anvil's forge, the jeweller's bench), worn or as it would be worn: in the
    // slot of the weakest of its kind worn, where an Equip puts it
    const forged = onAnvil(item);
    const judge = judgeOf(game);   // (what a piece is worth at the wall: systems/worth.js)
    const target = slot || judge.place(item).slot;
    const up = forged ? forgeLevel(state, item.type) : benchLevel(state, target);
    const mult = forgeMult(up);
    const rarity = RARITIES.find(r => r.id === item.rarity);
    const wearable = canWear(state, item);
    const locked = gearIsLocked(state);   // inside a dungeon run
    const atk = Math.round((item.atk || 0) * mult);
    const def = Math.round((item.def || 0) * mult);
    // Worn gear is worked where its skill works it: weapons and armour at the anvil (a step of Smithing), jewellery at
    // the bench (a step of Crafting); the detail says so with a button that goes there.
    const anvilBtn = onAnvil(item) && slot && seen(state, 'anvil') && isUnlocked(state, 'smithing')
        ? `<button class="mini-btn" onclick="FI.toAnvil(${itemId})" title="Reinforce it and reroll its bonuses with bars">${glyph('up')} Anvil</button>` : '';
    const benchBtn = onBench(item) && slot && seen(state, 'bench') && isUnlocked(state, 'crafting')
        ? `<button class="mini-btn" onclick="FI.toBench(${itemId})" title="Upgrade it and reroll its bonuses with gems">${glyph('up')} Bench</button>` : '';
    const upgradeBtn = forged ? anvilBtn : benchBtn;
    const salvage = salvagePreview(item);
    // a capped bonus adds nothing when the hero is at its cap without it (worn here, or in place of what an Equip replaces)
    const replaced = slot ? item : state.equipped[target];
    const spent = stat => stat in CAPPED && atCap(beforeCap(game.derived, stat) - gearBonus(state, replaced, stat), stat);
    // what comes back, said (a crafted piece's share of a bar or gem is a chance) and shown: the button carries its icons,
    // since a phone has no title (a player read a crafted ring's salvage as nothing, 29 October 2026)
    const share = (q, name) => (q >= 1 ? `~${Number.isInteger(q) ? q : q.toFixed(1)} ${name}` : `a ${pct(q, 0)} chance of ${withArticle(name)}`);
    const salvageText = [salvage.essence ? `${salvage.essence} essence` : '', ...Object.entries(salvage.materials).map(([mid, q]) => share(q, RESOURCES[mid].name))].filter(Boolean).join(', ') || 'nothing';
    const salvageIcons = [salvage.essence || !Object.keys(salvage.materials).length ? 'essence' : null, ...Object.keys(salvage.materials)].filter(Boolean).slice(0, 3).map(mid => resIcon(mid)).join('');
    const source = item.source === 'drop' ? 'dropped' : item.source === 'unique' ? 'unique' : 'crafted';
    let compare = '';
    if (!slot) {
        const worn = state.equipped[target];
        const wornMult = !worn ? 0 : mult;   // (the slot's levels go to whichever is worn)
        const delta = (value, icon) => value ? `<span class="${value > 0 ? 'up' : 'down'}">${icon} ${value > 0 ? '+' : '−'}${fmt(Math.abs(value))}</span>` : '';
        const deltas = delta(Math.round((item.atk || 0) * mult) - Math.round((worn?.atk || 0) * wornMult), ATK_ICON) + delta(Math.round((item.def || 0) * mult) - Math.round((worn?.def || 0) * wornMult), DEF_ICON);
        compare = `<div class="detail-compare">${worn ? `Against your ${esc(worn.name)}${up ? ` +${up}` : ''}` : 'That slot is empty'}${up ? `, both with the slot's +${up}` : ''}: ${deltas || '<span class="muted">same stats</span>'}</div>`;
        // and what it does to the hero, every bonus counted (a +900 sword is +40% attack, or +4%)
        const worth = canWear(state, item) ? judge.gain(item, target) : null;
        const gain = worth ? gainMarkup(worth) : '';
        const stages = worth ? stagesWords(judge.worth(item, target)) : '';
        if (gain) compare += `<div class="detail-gain">Worn: ${gain}${stages ? ` · <b class="${stages.startsWith('+') ? 'up' : 'down'}">${esc(stages)}</b>` : ''}</div>`;
    }
    return `<div class="detail" style="--r:${esc(item.color || rarity?.color || '#e2e8f0')}">
        <button class="detail-close" onclick="FI.selectItem(null)" aria-label="Close">✕</button>
        <div class="detail-head">
            <div class="detail-art">${sprite(itemSpriteKey(item), { scale: 2, fallback: esc(item.icon) })}</div>
            <div class="detail-title">
                <div class="detail-name">${esc(item.name)}${up && slot ? ` +${up}` : ''}</div>
                <div class="detail-sub">${esc(rarity?.name || item.rarity)} ${esc(TYPE_NAMES[item.type] || item.type)} · tier ${Number(item.tier)}${item.depth ? ` · depth ${Number(item.depth)}` : ''} · ${source}${slot ? ' · worn' : ''}</div>
            </div>
            <button class="lock-btn ${item.locked ? 'on' : ''}" onclick="FI.toggleLock(${itemId})" aria-pressed="${!!item.locked}" aria-label="${item.locked ? 'Unlock' : 'Lock'} ${esc(item.name)}" title="${item.locked ? 'Locked: never sold or salvaged' : 'Lock to protect it from selling and salvage'}">${glyph('lock', { scale: 0.75 })}</button>
        </div>
        <div class="detail-stats">${atk ? `<span class="item-atk">${ATK_ICON} ${fmt(atk)} ATK</span>` : ''}${def ? `<span class="item-def">${DEF_ICON} ${fmt(def)} DEF</span>` : ''}${def * BASE.hpPerDef >= 1 ? `<span class="item-hp" title="Armour adds health: one for every ${Math.round(1 / BASE.hpPerDef)} defence, raised by your health bonuses">${glyph('heart')} +${fmt(Math.floor(def * BASE.hpPerDef))}</span>` : ''}${atk || def ? '' : '<span class="muted">No base stats</span>'}</div>
        ${item.affixes?.length ? `<ul class="detail-affixes">${item.affixes.map(a => `<li>${esc(describeAffix(a))}${spent(a.stat) ? capMark(`Without this piece's ${CAPPED[a.stat].name}, yours is already at the cap of ${CAPPED[a.stat].cap()}: it adds nothing.`) : ''}</li>`).join('')}</ul>` : ''}
        ${compare}
        ${wearable ? '' : `<div class="req">Needs combat level ${TIER_WEAR_LEVEL[item.tier]}</div>`}
        ${locked ? '<div class="req">Gear is locked until the dungeon run ends</div>' : ''}
        <div class="detail-actions">
            ${slot ? `<button class="mini-btn" onclick="FI.unequip('${slot}')" ${locked ? 'disabled' : ''}>Take off</button>` : `<button class="prestige-btn" onclick="FI.equip(${itemId})" ${wearable && !locked ? '' : 'disabled'}>Equip</button>`}
            ${upgradeBtn}
            ${slot ? '' : `<button class="mini-btn" onclick="FI.salvage(${itemId})" ${item.locked ? 'disabled' : ''} title="Salvage for ${esc(salvageText)}">${salvageIcons} Salvage${forged && salvage.essence ? `: +${fmt(salvage.essence)} essence for the forge` : ''}</button><button class="sell-btn mini-btn" onclick="FI.sellItem(${itemId})" ${item.locked ? 'disabled' : ''}>${sprite('gold', { scale: 0.5, cls: 'soft res-spr' })} Sell for ${fmt(itemSellValue(item))}</button>`}
        </div>
    </div>`;
}

export function renderInventory(game, ui) {
    const state = game.state;
    const d = game.derived;
    const selectedId = findItem(state, ui.invSelected) ? ui.invSelected : null;
    const shownId = findItem(state, ui.invPreview) ? ui.invPreview : selectedId;
    const judge = judgeOf(game);   // the bag in order of what each piece adds at the wall (systems/worth.js)
    const items = bagByWorth(state, judge).map(e => e.item);
    const size = bagSize(state);
    const roomPrice = bagUpgradePrice(game);   // null once the bag is as big as it gets
    const roomEssence = bagUpgradeEssence(state);   // or for essence (data/items.js BAG_UPGRADE)
    const hasGear = items.length > 0 || EQUIP_SLOTS.some(slot => state.equipped[slot]);
    // A new bag shows a row or two of cells; the whole grid comes once the bag is in use.
    const cells = seen(state, 'bag_tools') ? size : Math.min(size, Math.max(8, Math.ceil((items.length + 1) / 8) * 8));
    const bag = items.map(i => itemTile(state, i, { selected: i.id === selectedId, judge })).join('')
        + Array.from({ length: Math.max(0, cells - items.length) }, () => '<div class="tile empty" aria-hidden="true"></div>').join('');
    const owned = Object.keys(RESOURCES).filter(id => state.resources[id] > 0);
    const categories = ['ore', 'bar', 'gem', 'log', 'raw', 'food', 'crop', 'herb', 'potion', 'material'].filter(c => owned.some(id => RESOURCES[id].category === c));
    const filters = owned.length > 12 && categories.length > 1;   // a handful of materials needs no sorting
    const filter = filters && categories.includes(ui.invFilter) ? ui.invFilter : 'all';
    const resources = owned.filter(id => filter === 'all' || RESOURCES[id].category === filter);
    const picked = ui.resSelected && state.resources[ui.resSelected] > 0 ? ui.resSelected : null;
    const auto = state.settings.autoSalvage || 'off';
    const hasCommons = items.some(i => i.rarity === 'common' && !i.locked);
    const hasWeaker = weakerInBag(state, judge).length > 0;
    // (one copy of each dungeon unique stays in the bag for the Seal: systems/inventory.js keptForSeal)
    const keeps = !Object.keys(state.uniques || {}).length ? '' : `, and one of each dungeon unique stays${seen(state, 'dungeon_seal') ? ' for the Seal' : ''}`;
    const doll = seen(state, 'jewellery') ? DOLL.jewelled : DOLL.plain;
    const stat = (icon, value, label, title) => `<span title="${title}">${icon} <b>${value}</b> ${label}</span>`;
    return `<div class="armory${hasGear ? '' : ' bare'}">
        <section class="glass-panel doll-panel ${state.hero?.land ? painted(placeArt(state.hero.land), 'center 62%') : painted('armory', 'center 62%')}">
            <div class="panel-header"><h2>${esc(state.hero?.name || 'Your hero')}</h2>${rankBadge(state)}<span class="muted small">Combat level ${MAX_LEVEL_SHOWN(state)}</span></div>
            <div class="doll">
                <div class="doll-col">${doll.left.map(sl => dollSlot(state, sl, selectedId)).join('')}</div>
                <div class="doll-figure">${heroSprite(state, { scale: 6 })}</div>
                <div class="doll-col">${doll.right.map(sl => dollSlot(state, sl, selectedId)).join('')}</div>
                <div class="doll-hands">${DOLL_HANDS.map(sl => dollSlot(state, sl, selectedId)).join('')}</div>
            </div>
            <div class="doll-stats">
                ${stat(ATK_ICON, fmt(d.atk), 'attack', 'Attack: the damage of a hit, before the monster\'s defence')}
                ${stat(DEF_ICON, fmt(d.def), 'defence', 'Defence: taken off every hit you receive')}
                ${stat(glyph('heart'), fmt(d.maxHp), 'health', `Health: from your level, your armour (one for every ${Math.round(1 / BASE.hpPerDef)} defence) and your health bonuses`)}
                ${seen(state, 'power_sources') ? `<button class="power-open" onclick="FI.openPower()" title="Where your hero's power comes from">${glyph('spark')} Sources</button>` : ''}
            </div>
            <div class="doll-stats minor">
                <span title="Critical hits: how often, and how much harder they hit">${glyph('crit')} ${pct(d.critChance, 1)} crit${heroCapMark(d, 'critChance', 'Crit chance')} × ${d.critDmg.toFixed(2)}</span>
                <span title="Time between your attacks">${glyph('time')} ${seconds(d.attackInterval)}${heroCapMark(d, 'attackSpeed', 'Attack speed')}</span>
                ${d.dodge > 0 ? `<span title="Chance to dodge a hit">${glyph('dodge')} ${pct(d.dodge, 1)}${heroCapMark(d, 'dodge', 'Dodge')}</span>` : ''}
                ${d.lifesteal > 0 ? `<span title="Lifesteal: each hit heals ${pct(d.lifesteal, 1)} of the damage it deals, ${pct(BASE.lifestealPerSecond, 0)} of your health a second at most">${glyph('heart')} ${pct(d.lifesteal, 1)} lifesteal${heroCapMark(d, 'lifesteal', 'Lifesteal')}</span>` : ''}
                <span title="How long your hero keeps going while you are away">${glyph('away')} ${Math.round(d.offlineMs / 3600000)}h away</span>
            </div>
        </section>
        ${hasGear ? `<section class="glass-panel detail-panel${shownId !== null ? ' has-item' : ''} ${painted('vault', 'center 55%')}" id="item-detail" aria-live="polite">${renderItemDetail(game, shownId)}</section>` : ''}
        <section class="glass-panel bag-panel ${painted('chest', 'center 50%')}">
            <div class="panel-header"><h2>Bag <span class="muted">${items.length}/${size}</span></h2>
                ${seen(state, 'bag_tools') ? `<div class="btn-row">
                    <button class="mini-btn" onclick="FI.salvageAll('common')" ${hasCommons ? '' : 'disabled'}>${resIcon('essence')} Salvage commons</button>
                    <button class="mini-btn" onclick="FI.salvageWeaker()" ${hasWeaker ? '' : 'disabled'} title="Salvage everything in the bag that wouldn't improve what you wear (never a locked item${keeps})">${resIcon('essence')} Salvage weaker</button>
                    <button class="mini-btn" onclick="FI.sellAll('common')" ${hasCommons ? '' : 'disabled'}>${sprite('gold', { scale: 0.5, cls: 'soft res-spr' })} Sell commons</button>
                    ${roomPrice !== null ? `<button class="gold-btn bag-room" onclick="FI.buyBagUpgrade('gold')" ${state.gold >= roomPrice ? '' : 'disabled'} title="Five more slots in the bag (it holds ${size} now), for gold">+5 slots ${sprite('gold', { scale: 0.5, cls: 'soft', fallback: '🪙' })} ${fmt(roomPrice)}</button>
                    <button class="mini-btn bag-room" onclick="FI.buyBagUpgrade('essence')" ${(state.resources.essence || 0) >= roomEssence ? '' : 'disabled'} title="Five more slots in the bag (it holds ${size} now), for essence">+5 slots ${resIcon('essence')} ${fmt(roomEssence)}</button>` : ''}
                </div>` : ''}
            </div>
            <div class="bag-grid">${bag}</div>
            ${items.length ? '' : '<p class="muted small bag-hint">No spare gear yet. Monsters drop it, bosses most often.</p>'}
            ${seen(state, 'auto_salvage') ? `<div class="muted small auto-salvage" title="Dropped gear up to this quality (or with Weaker, any drop weaker than what you wear) is salvaged for essence as it lands: never an upgrade or a locked item${keeps}. When the bag is full the weakest item is salvaged. So far ${state.stats.itemsDropped} items dropped, ${state.stats.itemsSalvaged} salvaged (${state.stats.itemsAutoSalvaged} automatically).">
                <span>${resIcon('essence')} Auto-salvage drops up to</span>
                <span class="rarity-pills" role="group" aria-label="Auto-salvage drops up to">${AUTO_SALVAGE_OPTIONS.map(o => {
                    const r = RARITIES.find(x => x.id === o);
                    // Weaker glows from the bag's first fill until it is picked once (systems/disclosure.js bag_full, weaker_tried)
                    const glow = o === 'weaker' && o !== auto && seen(state, 'bag_full') && !state.seen?.weaker_tried;
                    return `<button class="rarity-pill${o === auto ? ' on' : ''}${glow ? ' glow' : ''}" style="--r:${r ? r.color : '#94a3b8'}" onclick="FI.setAutoSalvage('${o}')" aria-pressed="${o === auto}"${o === 'weaker' ? ' title="Any drop weaker than what you wear, whatever its rarity; with it on, putting a piece on also salvages what it made weaker"' : ''}>${o === 'off' ? 'Off' : o === 'weaker' ? 'Weaker' : esc(r.name)}</button>`;
                }).join('')}</span>
            </div>` : ''}
        </section>
    </div>
    <section class="glass-panel ${painted('storeroom', 'center 45%')}">
        <div class="panel-header"><h2>Materials</h2>
            ${filters ? `<div class="filter-row">${['all', ...categories].map(c => `<button class="mini-btn ${filter === c ? 'active' : ''}" onclick="FI.invFilter('${c}')">${c}</button>`).join('')}</div>` : ''}
        </div>
        ${resources.length ? `<div class="bank-grid">${resources.map(id => bankTile(id, state, picked)).join('')}</div>
        ${picked ? bankDetail(picked, state, game.derived) : '<p class="muted small bank-hint">Tap a material to see it and sell it.</p>'}`
        : '<div class="empty-state">Nothing here yet. What you mine, cut, hunt and win in fights lands here.</div>'}
    </section>`;
}

// ---------- ranks ----------

// The cloak's colour as a dot (the rank names it; the colour is what the hero wears).
const CLOAK_COLORS = { red: '#c0362c', green: '#3fa34d', blue: '#3b6fd8', purple: '#a35ad6', gold: '#e9b23a', white: '#e8e4da', black: '#26222b', dragon: '#b4532a', cyan: '#3cc8d8', void: '#5b2a86' };

/** The hero's rank (data/ranks.js), with how far the next one is: a small badge in his cloak's colour. */
function rankBadge(state) {
    const count = state.prestige.count;
    const rank = rankFor(count);
    const next = nextRank(count);
    const tip = `${rank.name}: ${count} prestige${count === 1 ? '' : 's'}${next ? `. ${next.name} at ${next.prestiges}, in a ${next.cloak} cloak` : '. The highest rank'}`;
    return `<span class="rank-badge" style="--cloak:${CLOAK_COLORS[rank.cloak] || '#c0362c'}" title="${esc(tip)}"><i aria-hidden="true"></i>${esc(rank.name)}${next ? ` <span class="rank-next">${count}/${next.prestiges}</span>` : ''}</span>`;
}

// ---------- shop ----------

/** The perks as item cards (the Shop shows them, and so does the dialog opened from the fight). */
// A level costs more as a perk climbs (perkLevelCost): a row's button says what it does (Learn, then
// Upgrade) and what its next level costs, and is lit only while there are points enough.
function perkList(state) {
    const sp = state.prestige.skillPoints;
    return PERKS.map(p => {
        const level = state.perks[p.id] || 0;
        const cost = perkLevelCost(level + 1, p);
        const action = level >= p.max ? '<span class="perk-max">Max</span>'
            : `<button class="shop-btn" onclick="FI.buyPerk('${p.id}')" ${sp >= cost ? '' : 'disabled'} title="${sp >= cost ? `Costs ${cost} skill point${cost === 1 ? '' : 's'}` : `Needs ${cost} skill point${cost === 1 ? '' : 's'}: a prestige whose run reached half your best brings one`}">${level ? 'Upgrade' : 'Learn'} <span class="perk-cost">${cost} SP</span></button>`;
        return `<div class="shop-item">
            <div class="perk-art">${sprite(`perk/${p.id}`, { scale: 2, fallback: p.icon })}${level ? `<b class="camp-lv">${level}</b>` : ''}</div>
            <div class="shop-item-info"><span class="shop-item-name">${esc(p.name)} <span class="muted small">${level}/${p.max}</span></span><span class="shop-item-desc">${esc(p.desc)}</span></div>
            ${action}
        </div>`;
    }).join('');
}

/** The line above the perks: how many points there are, and what a level costs. */
function perkPurse(state) {
    const sp = state.prestige.skillPoints;
    return sp > 0
        ? `You have <b class="sp-text">${sp} skill point${sp === 1 ? '' : 's'}</b><span class="purse-rule">. A level costs more as a perk climbs, and lasts forever</span>.`
        : 'No skill points now. A prestige whose run reached half your best brings one; perks last forever.';
}

/**
 * Perks in a window, opened from the SP chip on any screen, the prestige strip or the fight's dock; once Combat has passed
 * 99, the War Tree beside them (`view` 'talents': data/talents.js), with the talent `pick`ed and, on a phone, the `tree` shown.
 */
/** A multiplier in few digits: ×1.32, ×12.4, ×457, ×1.20M. */
const timesWord = x => `×${x >= 1000 ? fmt(x) : x >= 100 ? Math.round(x) : x.toFixed(x >= 10 ? 1 : 2)}`;
/** A source's picture in the power panel: `scale` 1 on a full row, smaller on a small one's. */
function powerArt(state, id, scale = 1) {
    const pic = key => sprite(key, { scale, cls: scale < 1 ? 'soft' : '' });
    switch (id) {
        case 'gear': return pic(itemSpriteKey(state.equipped.Body || state.equipped.Weapon) || 'item/Body/1');
        case 'tokens': return '<i class="coin-dot tokens" aria-hidden="true"></i>';
        case 'legacy': return '<i class="coin-dot legacy" aria-hidden="true"></i>';
        case 'camp': return pic('campfire');
        case 'banner': return pic(FEATURES.clan.icon);
        case 'potion': return pic(`res/${state.combat.mode === 'dungeon' ? state.combat.dungeonPotion : state.combat.potion}`);
        case 'level': return pic(FEATURES.combat.icon);
        case 'perks': return pic('perk/knight');
        case 'talents': return pic(FEATURES.talents.icon);
        case 'medals': return pic('crown');
        case 'pets': return pic('pet/fang');
        case 'titans': return pic(FEATURES.titan.icon);
        case 'dungeons': return pic(FEATURES.dungeons.icon);
        case 'seals': return pic(FEATURES.achievements.icon);
        default: return pic('obstacle/rope_swing');
    }
}
/** What a source does, in the tip of its row: what it multiplies, what it comes to in stages, and what it is made of. */
function powerTip(p, ledger) {
    const gear = p.id === 'gear';
    const what = [p.atk >= 1.005 && `${timesWord(p.atk)} attack`, (gear ? p.def > 1 : p.def >= 1.005) && (gear ? 'all of your defence' : `${timesWord(p.def)} defence`), p.hp >= 1.005 && `${timesWord(p.hp)} health`].filter(Boolean).join(', ');
    const stages = n => `${fmt(n)} stage${n === 1 ? '' : 's'}`;
    const [boss, blow] = [Math.round(p.boss), Math.round(p.blow)];
    const walls = boss > 0 && blow > 0 ? `About ${stages(boss)} at a boss's clock and ${fmt(blow)} at its blow`
        : boss > 0 ? `About ${stages(boss)} at a boss's clock` : blow > 0 ? `About ${stages(blow)} at a boss's blow` : 'Under a stage';
    const facts = { tokens: `${fmt(ledger.tokens)} tokens, each worth ${timesWord(ledger.records.mult)} by your ${fmt(ledger.records.count)} records` }[p.id]
        || (['camp', 'legacy', 'banner', 'level', 'talents', 'medals', 'titans'].includes(p.id) ? p.note : '');
    return `${what}. ${walls}${facts ? `. ${facts.charAt(0).toUpperCase()}${facts.slice(1)}` : ''}.`;
}
/**
 * Where the hero's power comes from: each source at work on him with its share of his strength (systems/powerledger.js, the
 * reckoning tools/ledger.mjs prints), biggest first, what it multiplies in a tip. Worked out as the panel opens.
 */
export function renderPowerModal(game) {
    const state = game.state;
    const ledger = powerLedger(state);
    const shares = powerShares(ledger);
    const percent = x => (x < 0.01 ? '&lt;1%' : `${Math.round(x * 100)}%`);
    const rows = shares.map(p => {
        const name = p.id === 'potion' ? p.note : p.name;
        const small = p.share < 0.01;   // (a long list of them stays short: two to a line, no bar to fill)
        return `<li class="power-row${small ? ' small' : ''}" ${tipAttrs(name, powerTip(p, ledger))}><span class="power-art">${powerArt(state, p.id, small ? 0.75 : 1)}</span><span class="power-name">${esc(name)}</span><b class="power-share">${percent(p.share)}</b>${small ? '' : `<span class="power-bar" aria-hidden="true"><i style="width:${(p.share * 100).toFixed(1)}%"></i></span>`}</li>`;
    }).join('');
    return `<div class="modal-content narrow power-modal ${painted('armory', 'center 62%')}">
        <div class="modal-header">Sources of power ${aboutButton('power')}</div>
        <div class="power-totals"><span>${ATK_ICON} <b>${fmt(ledger.total.atk)}</b></span><span>${DEF_ICON} <b>${fmt(ledger.total.def)}</b></span><span>${glyph('heart')} <b>${fmt(ledger.total.hp)}</b></span></div>
        ${rows ? `<ul class="power-list">${rows}</ul>` : '<p class="about-blurb">Only his own two hands, so far.</p>'}
        <div class="modal-footer"><button class="modal-btn btn-confirm" data-autofocus onclick="FI.closeModal()">Done</button></div>
    </div>`;
}

export function renderPerksModal(game, { view = 'perks', pick = null, tree = null, build = null } = {}) {
    const state = game.state;
    const war = view === 'talents' && seen(state, 'talents');
    const tabs = seen(state, 'talents') ? segments([['perks', 'Perks', sprite('perk/knight', { scale: 0.5 })], ['talents', 'War Tree', sprite(FEATURES.talents.icon, { scale: 0.5 })]], war ? 'talents' : 'perks', 'FI.perksView', 'Perks or the War Tree') : '';
    return `<div class="modal-content perks-modal${war ? ' war-modal' : ''} ${painted(war ? 'wartable' : 'library', 'center 40%')}">
        <div class="modal-header">${war ? `War Tree ${aboutButton('talents')}` : 'Perks'}</div>
        ${tabs}
        ${war ? renderWarTree(game, pick, tree, build) : `<p class="about-blurb">${perkPurse(state)}</p><div class="shop-list">${perkList(state)}</div>`}
        <div class="modal-footer"><button class="modal-btn btn-confirm" data-autofocus onclick="FI.closeModal()">Done</button></div>
    </div>`;
}

/** A War Tree build's picture: the tree with the most of its points (a sword, a shield or a bow), a sword while it has none. */
function buildArt(state, i) {
    const view = asBuild(state, i);
    const most = TREES.map(tree => [talentPointsSpent(view, tree.id), tree]).sort((a, b) => b[0] - a[0])[0];
    return sprite((most[0] > 0 ? most[1] : TREES[0]).icon, { scale: 0.5 });
}

/** What blocks a talent, in words for its detail line (systems/talents.js learnBlock). */
function talentBlockWords(t, block) {
    if (block === 'row') return `Opens with ${rowOpensAt(t.row)} points in ${treeById(t.tree).name}`;
    if (block === 'needs') return `Needs ${talentById(t.needs).name} full first`;
    if (block === 'bridge') return `Needs ${talentParents(t).map(id => talentById(id).name).join(' or ')} full first`;
    if (block === 'points') return 'No talent points now: each combat level past 99 brings one';
    return '';
}

/**
 * The War Tree (data/talents.js): three trees of seven rows, as in WoW Classic. Each talent a picture with its rank; a lit
 * frame when a point can go there, a full one gold, one not yet open dim; bridges from each talent to those it opens. A
 * tap picks a talent: the line under the trees says what it does now and at its next rank, and Learn spends a point. On a
 * phone one tree shows at a time. From the second Ascension there are two builds (systems/talents.js): `build` is the one shown, his
 * own unless he looks at the other, and each has a tick for the next run.
 */
function renderWarTree(game, pick, shown, build) {
    const mine = game.state;
    const two = buildsOpen(mine);
    const n = two && (build === 0 || build === 1) ? build : buildNow(mine);
    const state = asBuild(mine, n);   // the tree as it stands in the build shown
    const points = talentPoints(state);
    const level = MAX_LEVEL_SHOWN(state);
    const next = combatProgress(state.skills.combat.xp);
    const spent = talentPointsSpent(state);
    const picked = talentById(pick);
    const open = shown && treeById(shown) ? shown : (picked ? picked.tree : TREES[0].id);
    const trees = TREES.map(tree => {
        const inTree = talentPointsSpent(state, tree.id);
        const cells = TALENTS.filter(t => t.tree === tree.id).map(t => {
            const rank = talentRank(state, t.id);
            const block = learnBlock(state, t.id);
            const gate = talentBlock(state, t, 1);   // what stands in its way, a free point or not
            const cls = rank >= t.max ? 'full' : !block ? 'ready' : gate ? 'shut' : rank ? 'part' : 'open';
            // a talent a point can go to is told by a + as well as its green frame (gold when full looks the same to a deuteranope)
            return `<button class="talent ${cls}${pick === t.id ? ' picked' : ''}${t.row === ROWS ? ' capstone' : ''}" style="grid-row:${t.row};grid-column:${t.col}" onclick="FI.pickTalent('${t.id}')"
                title="${esc(`${t.name}: ${t.text(Math.max(1, rank))}`)}" aria-label="${esc(`${t.name}, rank ${rank} of ${t.max}${cls === 'ready' ? ', a point can go here' : ''}`)}">${sprite(t.icon, { scale: 1 })}<b class="talent-rank">${rank}/${t.max}</b>${cls === 'ready' ? '<i class="talent-plus" aria-hidden="true">+</i>' : ''}</button>`;
        }).join('');
        // the bridges: a line from each talent to each one it opens, centre to centre behind them, in the grid's own
        // squares (one a cell: the svg stretches over the grid); those crossed drawn last, over the rest
        const bridges = TALENTS.filter(t => t.tree === tree.id).flatMap(t => talentParents(t).map(id => {
            const from = talentById(id);
            return { on: bridgeOpen(state, id), at: `x1="${from.col - 0.5}" y1="${from.row - 0.5}" x2="${t.col - 0.5}" y2="${t.row - 0.5}"` };
        })).sort((a, b) => a.on - b.on);
        const links = `<svg class="war-links" viewBox="0 0 3 ${ROWS}" preserveAspectRatio="none" aria-hidden="true">${bridges.map(b => `<line class="casing${b.on ? ' on' : ''}" ${b.at}/>`).join('')}${bridges.map(b => `<line class="bridge${b.on ? ' on' : ''}" ${b.at}/>`).join('')}</svg>`;
        return `<section class="war-col${open === tree.id ? ' shown' : ''}" data-tree="${tree.id}">
            <div class="war-head">${sprite(tree.icon, { scale: 1 })}<b>${esc(tree.name)}</b><span class="war-spent">${inTree}</span></div>
            <div class="war-grid">${links}${cells}</div>
        </section>`;
    }).join('');
    const detail = picked ? (() => {
        const rank = talentRank(state, picked.id);
        const block = learnBlock(state, picked.id);
        const now = rank ? `Now: ${esc(picked.text(rank))}.` : '';
        const then = rank < picked.max ? `${rank ? 'Next' : 'Rank 1'}: ${esc(picked.text(rank + 1))}.` : 'Full.';
        const why = block && block !== 'full' ? `<span class="muted">${esc(talentBlockWords(picked, block))}.</span>` : '';
        return `<div class="talent-detail">${sprite(picked.icon, { scale: 1 })}<div><b>${esc(picked.name)}</b> <span class="muted small">${rank}/${picked.max}</span><p class="small">${now} ${then} ${why}</p></div>
            <button class="prestige-btn talent-learn" onclick="FI.learnTalent('${picked.id}')" ${block ? 'disabled' : ''}>Learn</button></div>`;
    })() : '<div class="talent-detail empty"><p class="small muted">Tap a talent to see what it does.</p></div>';
    const price = respecPrice(state);
    const phoneTabs = segments(TREES.map(t => [t.id, `${t.name} ${talentPointsSpent(state, t.id)}`, sprite(t.icon, { scale: 0.5 })]), open, 'FI.talentTree', 'Which tree');
    const when = i => (i === buildNow(mine) ? ' · this run' : i === buildNext(mine) ? ' · next run' : '');
    const builds = two ? `<div class="war-builds">${segments([0, 1].map(i => [String(i), `Build ${roman(i + 1)}${when(i)}`, buildArt(mine, i)]), String(n), 'FI.talentBuild', 'Which build')}
            <label class="war-next-run"><input type="checkbox" onchange="FI.chooseBuild(this.checked ? ${n} : ${1 - n})"${buildNext(mine) === n ? ' checked' : ''}> Fight with it next run</label></div>` : '';
    return `<div class="war-tree">
        ${builds}
        <p class="about-blurb war-purse">Combat level <b>${level}</b>${next.xpNeeded ? ` <span class="war-next" title="${fmt(next.xpInto)} of ${fmt(next.xpNeeded)} XP to the next level"><i style="width:${(next.fraction * 100).toFixed(1)}%"></i></span>` : ''} · <b class="tp-text">${points} talent point${points === 1 ? '' : 's'}</b>
            ${spent ? `<button class="mini-btn war-unlearn" onclick="FI.unlearnTalents()" ${(state.resources.essence || 0) < price ? 'disabled' : ''} title="Every point back, for essence (more each time)">Unlearn all · ${resIcon('essence')} ${fmt(price)}</button>` : ''}</p>
        ${detail}
        <div class="war-tabs">${phoneTabs}</div>
        <div class="war-cols">${trees}</div>
    </div>`;
}

/** Combat's level, past 99 too (core/xp.js combatProgress): the War Tree's points are the levels above 99. */
const MAX_LEVEL_SHOWN = state => Math.min(MAX_COMBAT_LEVEL, combatProgress(state.skills.combat.xp).level);

export function renderShop(game, ui) {
    const state = game.state;
    const d = game.derived;
    const perks = perkList(state);
    const goods = GOLD_SHOP.filter(e => goldShopOpen(state, e)).map(e => {   // a gem pouch once Crafting is open
        const price = goldShopPrice(game, e);
        const [resId] = Object.keys(e.gives);
        // a pack's stock (BALANCE.shop.stock, refilled over the hour): said only once it is short of full, and when it is out
        const left = goldShopStock(state, e, game.now);
        const full = Math.max(0, Math.floor(BALANCE.shop?.stock || 0));
        const each = full ? 3600000 / full : 0;
        const back = left < 1 && each ? each - ((game.now - (Number(state.shopStock?.[e.id]) || 0)) % each) : 0;
        const stock = left === Infinity || left >= full ? '' : left < 1 ? ` <span class="stock-left out">Sold out: more in ${duration(back)}</span>` : ` <span class="stock-left">${left} left</span>`;
        return `<div class="shop-item" title="Priced at ${e.costKills} kills' worth of gold at the furthest stage of this run${full ? `; ${full} in stock, coming back over the hour` : ''}">
            <div class="shop-art">${resIcon(resId, { scale: 1.5 })}</div>
            <div class="shop-item-info"><span class="shop-item-name">${esc(e.name)}</span><span class="shop-item-desc">${esc(e.desc)}${stock}</span></div>
            <button class="gold-btn" onclick="FI.buyShop('${e.id}')" ${state.gold >= price && left >= 1 ? '' : 'disabled'}>${sprite('gold', { scale: 0.5, cls: 'soft', fallback: '🪙' })} ${fmt(price)}</button>
        </div>`;
    }).join('');
    const preview = game.prestigePreview();
    // Prestige shows here once its place has opened, and the perks once there are skill points to know
    // of (DESIGN §3.22): the Shop opens first, and offered a 1-token prestige past the guided first one.
    const prestigeOpen = isUnlocked(state, 'prestige');
    const perksOpen = seen(state, 'skill_points');
    const prestigePanel = !prestigeOpen ? '' : `
        <section class="glass-panel prestige-panel" style="${artStyle('prestige')}">
            <div class="panel-header"><h2>Prestige ${aboutButton('prestige')}</h2>${rankBadge(state)}</div>
            <div class="prestige-stats">
                <div><b>${fmt(state.prestige.tokens)}</b><span>tokens held: +${fmt(d.tokenPowerPct)}% attack and defence</span></div>
                ${seen(state, 'legacy') ? `<div><b>×${fmt(d.legacy)}</b><span>Legacy from ${fmt(state.prestige.count)} prestiges: attack, defence and health</span></div>` : ''}
                <div><b>${state.prestige.skillPoints}</b><span>skill points to spend</span></div>
                <div><b>+${fmt(preview.tokens)}</b><span>tokens if you prestige now (highest stage this run: ${fmt(state.combat.maxStage)})</span></div>
                <div><b>${preview.startStage}</b><span>is the stage the next run starts at</span></div>
            </div>
            <button class="prestige-btn arcane" onclick="FI.openPrestige()" ${preview.allowed ? '' : 'disabled'}>${preview.allowed ? `Prestige for +${fmt(preview.tokens)} tokens, +${preview.skillPoints} SP` : state.combat.maxStage < BALANCE.prestige.minStage ? `Reach stage ${BALANCE.prestige.minStage} to prestige` : preview.blockedBy ? `Prestige after the ${afterWhat(preview)}` : `Ready to prestige in ${duration(preview.waitMs)}`}</button>
        </section>`;
    const perksPanel = !perksOpen ? '' : `
        <section class="glass-panel ${painted('library', 'center 40%')}">
            <div class="panel-header"><h2>Perks</h2>${seen(state, 'talents') ? `<button class="mini-btn${talentPoints(state) > 0 ? ' ready' : ''}" onclick="FI.openTalents()">${sprite(FEATURES.talents.icon, { scale: 0.5, cls: 'soft' })} War Tree${talentPoints(state) > 0 ? ` · ${talentPoints(state)}` : ''}</button>` : ''}</div>
            <p class="small perk-purse" title="+1 skill point for a prestige whose run reached half your best stage, +1 per ${BALANCE.prestige.spStageStep} stages of your record">${perkPurse(state)}</p>
            <div class="shop-list">${perks}</div>
        </section>`;
    // the tools (systems/tools.js): each whose skill has opened, its next tier for the bars and logs it takes
    const tools = toolsOnOffer(state).map(id => toolShopItem(game, id)).join('');
    // the charms (data/charms.js), each once its skill has met what it eases
    const charms = charmsOnOffer(state).map(c => charmShopItem(game, c)).join('');
    return `${banner('shop')}
    <section class="glass-panel ${painted('market', 'center 55%')}">
        <div class="panel-header"><h2>Supplies</h2></div>
        <div class="shop-grid">${goods}</div>
    </section>
    ${tools ? `<section class="glass-panel ${painted('workshop', 'center 45%')}">
        <div class="panel-header"><h2>Tools</h2></div>
        <div class="shop-grid">${tools}</div>
    </section>` : ''}
    ${charms ? `<section class="glass-panel charms-panel ${painted('charms', 'center 50%')}">
        <div class="panel-header"><h2>Charms ${aboutButton('charms')}</h2></div>
        <div class="shop-grid">${charms}</div>
    </section>` : ''}
    ${prestigePanel || perksPanel ? `<div class="two-col">${prestigePanel}${perksPanel}</div>` : ''}`;
}

// ---------- achievements ----------

// What each achievement's medal shows: a sprite key (or an emoji) for its kind of deed.
const MEDAL_ART = {
    kills: 'item/Weapon/3', goldEarned: 'gold', itemsCrafted: 'item/Body/4', petsFound: 'pet/fang', uniquesFound: 'uniq/goblin_crown',
    titanKills: 'titan/0', unsungFalls: 'crown', dungeonClears: 'mon/Goblin King', legendariesEquipped: 'item/Neck/7',
    prestiges: 'res/essence', ascensions: 'token', trialTiers: 'mon/Mountain Troll', obstaclesBuilt: 'obstacle/hurdles', minigameWins: 'res/topaz', masteryLevels: 'res/diamond', bestiaryStars: 'mon/Griffin', gildedKills: 'gold',
    masteries99: 'uniq/crystal_heart', skills99: 'crown', petPats: 'pet/fang', greatCrates: 'crate', recoveries: 'campfire', codexFound: 'item/Head/5'
};
const SKILL_MEDAL = {
    mining: 'res/runite_ore', woodcutting: 'res/magic_log', hunting: 'res/raw_dragon', firemaking: 'campfire',
    farming: 'res/starfruit', agility: 'item/Boots/5', cooking: 'res/cooked_shark', alchemy: 'res/combat_potion_4',
    smithing: 'res/runite_bar', crafting: 'item/Ring/6', combat: 'item/Weapon/7'
};

/** A medal that also brings a look: the hero in it on the disc's rim (a silhouette until the medal is won). */
function medalLook(state, a, won) {
    const look = lookForMedal(a.id);
    if (!look) return '';
    return `<span class="medal-look" title="${esc(`Also a look for your hero: ${look.name}`)}">${heroSprite({ ...state, equipped: {}, hero: { ...state.hero, look: look.id, crown: false } }, { scale: 1, cls: won ? '' : 'silhouette' })}</span>`;
}

/** A medal's picture: its deed's sprite (`scale` 1.5 in the Hall, 2 on the card that announces it). */
export function medalArt(a, scale = 1.5) {
    let key = a.req.type === 'skillLevel' ? SKILL_MEDAL[a.req.skill] : MEDAL_ART[a.req.key];
    if (a.req.key === 'maxStage') key = `mon/${zoneForStage(Math.max(1, a.req.value - 1)).boss}`;   // the boss of where it is won (a stratum's, deep down)
    return sprite(key || 'crown', { scale, fallback: '🏆' });
}

/** The hall of trophies: the medals, the bestiary and the collection (pets, unique items), one at a time. */
export function renderHall(game, ui) {
    const view = ['medals', 'bestiary', 'collection', 'records'].includes(ui.hallView) ? ui.hallView : 'medals';
    const pic = key => sprite(key, { scale: 0.75, cls: 'soft' });
    const seg = segments([['medals', 'Medals', pic('crown')], ['bestiary', 'Bestiary', pic('mon/Griffin')], ['collection', 'Collection', pic('pet/scout')], ['records', 'Records', pic('perk/scholar')]], view, 'FI.hallView', 'Hall of trophies');
    const body = view === 'bestiary' ? renderBestiary(game) : view === 'collection' ? renderCollection(game) : view === 'records' ? renderRecords(game) : renderAchievements(game);
    return `${hallBanner(game)}<div class="hall-seg">${seg}</div>${body}`;
}

function hallBanner(game) {
    const done = ACHIEVEMENTS.filter(a => game.state.achievements[a.id]).length;
    const whole = completion(game.state).share;
    return banner('achievements', { extra: `<span class="banner-count" title="Each medal also gives +${Math.round(ACHIEVEMENT_GLOBAL_BONUS * 100)}% attack, defence and skill speed: +${done}% so far"><b>${done}</b> medal${done === 1 ? '' : 's'}</span>
        <button class="banner-count completion-pill" onclick="FI.hallView('records')" title="How much of the game you have done: the parts are under Records"><b>${pctDone(whole)}</b> done</button>` });
}

/** A completion share as a percentage that moves: one decimal place (never 100% before it is). */
const pctDone = share => `${(share >= 1 ? 100 : Math.min(99.9, Math.floor(share * 1000) / 10)).toFixed(share >= 1 ? 0 : 1)}%`;

/**
 * Completion (systems/completion.js): the whole, big, and the parts the player has met, each a bar with
 * its picture and count. The parts not met yet count in the whole but are not named.
 */
function renderCompletion(game) {
    const state = game.state;
    const c = completion(state);
    const met = {
        mastery: seen(state, 'mastery'), codex: seen(state, 'gear'), pets: true, medals: true, bestiary: true, skills: true,
        uniques: isUnlocked(state, 'dungeons'), titans: titanUnlocked(state), trials: seen(state, 'trials'), course: isUnlocked(state, 'agility'),
        cloaks: isUnlocked(state, 'events')
    };
    const rows = c.parts.filter(p => met[p.id]).map(p => `<div class="done-row" title="${esc(p.name)}: ${fmt(p.have)} of ${fmt(p.of)}">
        <span class="done-art">${sprite(p.art, { scale: 1 })}</span>
        <span class="done-name">${esc(p.name)}</span>
        <span class="done-bar"><i style="width:${(p.share * 100).toFixed(1)}%"></i></span>
        <span class="done-count">${fmt(p.have)}/${fmt(p.of)}</span>
    </div>`).join('');
    return `<section class="glass-panel completion-panel ${painted('hall', 'center 40%')}">
        <div class="panel-header"><h2>Completion</h2><b class="done-whole">${pctDone(c.share)}</b></div>
        <div class="done-rows">${rows}</div>
    </section>`;
}

// A bestiary star: filled once the kind has fallen 10, 100 or 1,000 times.
const ICON_STAR = '<svg class="star" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 1.2l2.05 4.3 4.7.55-3.47 3.2.95 4.65L8 11.55 3.77 13.9l.95-4.65L1.25 6.05l4.7-.55z"/></svg>';
const starRow = n => `<span class="beast-stars" role="img" aria-label="${n} of ${KILL_STARS.length} stars">${KILL_STARS.map((_, i) => `<i class="${i < n ? 'on' : ''}">${ICON_STAR}</i>`).join('')}</span>`;

/**
 * The bestiary: every kind of monster met, by place, with how many have fallen and its stars. The
 * places reached are shown, and the next one as silhouettes; a kind not met yet is a silhouette.
 */
function renderBestiary(game) {
    const state = game.state;
    const best = Math.max(state.combat.bestStage || 1, state.stats.maxStage || 1);
    const kills = state.stats.killsByMonster || {};
    const open = DUNGEONS.filter(d => dungeonUnlocked(state, d)).length;
    // the places (zones, then the Abyss's strata) reached, and the next one as silhouettes
    const placeReached = g => best >= g.from;
    const nextPlace = BESTIARY.find(g => g.kind !== 'dungeon' && !placeReached(g));
    const shown = BESTIARY.filter(g => (g.kind === 'dungeon' ? DUNGEONS.findIndex(d => d.id === g.id) <= open : placeReached(g) || g === nextPlace));
    // Met: one has fallen, or (for saves from before the counts) the hero has stood on its stage.
    const met = (g, m) => (kills[m.name] || 0) > 0 || (g.kind === 'dungeon' ? (state.dungeons[g.id]?.clears || 0) > 0 : best >= m.at);
    let metCount = 0;
    const c = state.combat;
    const hunts = seen(state, 'hunts');
    const hunt = c.hunt;
    const groups = shown.map(g => {
        const reached = g.kind === 'dungeon' ? DUNGEONS.findIndex(d => d.id === g.id) < open : placeReached(g);
        let stars = 0;
        const tiles = g.monsters.map(m => {
            const k = kills[m.name] || 0;
            const seen = reached && met(g, m);
            if (seen) metCount++;
            const s = starsFor(k);
            stars += s;
            const next = nextStarAt(k);
            const tip = seen ? `${m.name}: ${fmt(k)} defeated${next ? ` · the next star at ${fmt(next)}` : ' · every star earned'}` : 'Not met yet';
            const hunted = hunt?.name === m.name;
            const tag = seen ? 'button' : 'div';   // a kind met opens its card (renderBeastCard)
            return `<${tag}${seen ? ` type="button" onclick="FI.beast('${esc(m.name).replace(/&#39;/g, "\\'")}')"` : ''} class="beast${seen ? '' : ' unmet'}${m.boss ? ' boss' : ''}${s === KILL_STARS.length ? ' gold' : ''}${hunted ? ' hunted' : ''}" title="${esc(tip)}">
                ${hunted ? `<span class="beast-hunt">${sprite('tool/bow', { scale: 0.5 })}</span>` : ''}
                <span class="beast-art">${sprite(`mon/${m.name}`, { scale: 2, cls: seen ? '' : 'silhouette', fallback: '👾' })}</span>
                <b class="beast-name">${seen ? esc(m.name) : '???'}</b>
                ${seen ? `${starRow(s)}<span class="beast-kills">${fmt(k)}${next ? `<i class="beast-next" style="--p:${Math.min(100, (k - (KILL_STARS[s - 1] || 0)) / (next - (KILL_STARS[s - 1] || 0)) * 100).toFixed(1)}%"></i>` : ''}</span>` : ''}
            </${tag}>`;
        }).join('');
        // the land's own hunt, its kinds in turn (systems/hunt.js); one he knows, every kind at three stars, says so
        const known = landKnown(kills, g.id);
        const landHunt = !known && reached && g.kind !== 'dungeon' && hunts && (hunt?.land === g.id || landPrey(state, g.id).length)
            ? `<button class="mini-btn hunt-land" onclick="${hunt?.land === g.id ? 'FI.stopHunt()' : `FI.huntLand('${g.id}')`}"${hunt?.land === g.id || c.mode === 'stages' ? '' : ' disabled'} title="${hunt?.land === g.id ? 'Stop, and go back to the climb' : 'Hunt every kind here in turn, each to its third star, then back to the climb'}">${sprite('tool/bow', { scale: 0.5 })} ${hunt?.land === g.id ? 'Stop' : 'Hunt'}</button>` : '';
        return `<section class="glass-panel bestiary-group${reached ? '' : ' unreached'}${known ? ' known' : ''} ${painted(placeArt(g.id), 'center 60%')}">
            <div class="panel-header"><h2>${esc(g.name)}</h2>${landHunt}${reached ? `<span class="beast-sum"${known ? ' title="Every kind known: your hero\'s portrait can stand here (Settings)"' : ''}>${ICON_STAR} ${stars} / ${g.monsters.length * KILL_STARS.length}</span>` : '<span class="muted small">Not reached yet</span>'}</div>
            <div class="beast-grid">${tiles}</div>
        </section>`;
    }).join('');
    const total = bestiaryStars(kills);
    return `<section class="glass-panel bestiary-summary ${painted('library', 'center 45%')}">
        <div class="beast-total"><b>${metCount}</b><span>of ${BESTIARY_SIZE} kinds met</span></div>
        <div class="beast-total"><b>${ICON_STAR} ${total}</b><span>of ${BESTIARY_MAX_STARS} stars: one for 10, 100 and 1,000 of a kind</span></div>
    </section>${groups}`;
}

/**
 * A kind's card, from its tile: where it stands, its count and stars, and its Hunt (systems/hunt.js), once hunts have opened. A
 * hunt is the kind's own button, on a page that already shows what it is for: never an offer of the game's.
 */
export function renderBeastCard(game, name) {
    const state = game.state;
    const g = landOf(name);
    if (!g) return '';
    const m = g.monsters.find(x => x.name === name);
    const k = state.stats.killsByMonster?.[name] || 0;
    const s = starsFor(k);
    const next = nextStarAt(k);
    const from = KILL_STARS[s - 1] || 0;
    const where = g.kind === 'dungeon' ? `${m.boss ? 'The boss of the' : 'Met in the'} ${g.name}` : `${m.boss ? 'The boss of' : 'Met in'} ${g.name.replace(/^The /, 'the ')}, stage ${fmt(m.at)}`;
    const block = huntBlock(state, name, game.derived);
    const on = state.combat.hunt?.name === name;
    const button = !seen(state, 'hunts') || block === 'place' || (block === 'done' && !on) ? ''
        : on ? '<button class="modal-btn btn-confirm" onclick="FI.stopHunt()">Stop the hunt</button>'
        : `<button class="modal-btn btn-confirm" onclick="FI.hunt('${esc(name).replace(/&#39;/g, "\\'")}')"${block ? ' disabled' : ''}>${sprite('tool/bow', { scale: 0.75 })} Hunt</button>`;
    const note = !button || on ? '' : block === 'far' ? `This run hasn't come to stage ${fmt(m.at)}${m.boss ? ' and beaten it' : ''} yet.`
        : block === 'weak' ? 'He is too weak for those now.' : block === 'busy' ? 'Finish the fight you are in first.' : `About ${duration(Math.max(60_000, huntMs(state, game.derived, name)))} to the ${['first', 'second', 'third'][s]} star, then back to stage ${fmt(state.combat.hunt?.back || state.combat.stage)}.`;
    return `<div class="modal-content narrow about-card beast-card">
        <div class="about-art" style="${paintStyle(placeArt(g.id), 'center 62%')}" aria-hidden="true"><span class="beast-stand">${sprite(`mon/${name}`, { scale: 4, fallback: '👾' })}</span></div>
        <div class="modal-header">${esc(name)}</div>
        <p class="about-blurb">${esc(where)}</p>
        <div class="beast-tally">${starRow(s)}<b>${fmt(k)}</b><span class="muted small">${next ? `of ${fmt(next)} for the next star` : 'every star earned'}</span></div>
        ${next ? `<span class="beast-bar" aria-hidden="true"><i style="width:${Math.min(100, (k - from) / (next - from) * 100).toFixed(1)}%"></i></span>` : ''}
        ${note ? `<p class="muted small beast-note">${esc(note)}</p>` : ''}
        <div class="modal-footer"><button class="modal-btn ${button ? 'btn-cancel' : 'btn-confirm'}" onclick="FI.closeModal()">Done</button>${button}</div>
    </div>`;
}

/** The hero's records: what he has done in all his runs, as big numbers with a picture each. */
function renderRecords(game) {
    const state = game.state;
    const s = state.stats;
    const best = Math.max(s.maxStage || 1, state.combat.bestStage || 1);
    const zone = zoneForStage(best);
    const clears = Math.max(s.dungeonClears || 0, Object.values(state.dungeons || {}).reduce((sum, d) => sum + (d.clears || 0), 0));   // (every tier's)
    const hours = (state.meta.playtimeMs || 0) / 3600000;
    const totalLevel = SKILL_IDS.reduce((sum, id) => sum + levelForXp(state.skills[id]?.xp || 0), 0);
    const capes = capesEarned(state);
    const records = [
        [`mon/${zone.boss}`, fmt(best), 'best stage'],
        ['perk/scholar', `${fmt(totalLevel)}/${fmt(SKILL_IDS.length * MAX_LEVEL)}`, 'total level'],
        ...(seen(state, 'tokens') ? [
            ['token', fmt(game.derived.records.count), `records: tokens ×${fixed(game.derived.records.mult)}`],
            // the next skill record while there is one (Combat isn't counted, so the last is at 950 of 990, never 1,000)
            game.derived.records.skills < SKILL_RECORDS_MAX
                ? ['perk/forager', `${fmt(skillLevelsTotal(state))}/${fmt((game.derived.records.skills + 1) * BASE.recordSkillLevels)}`, 'skill levels to the next record']
                : ['perk/forager', fmt(SKILL_RECORDS_MAX), 'skill records: every one there is']
        ] : []),
        [`hero/capes/${capeWorn(state)?.skill || capes[0]?.skill || 'combat'}`, `${capes.length}/${CAPES.length}`, 'skill capes'],
        ['item/Weapon/3', fmt(s.kills || 0), 'monsters defeated'],
        ['mon/Goblin Chieftain', fmt(s.bossKills || 0), 'bosses defeated'],
        ['gold', fmt(s.gildedKills || 0), 'gilded monsters'],
        ['res/gold_bar', fmt(s.goldEarned || 0), 'gold earned'],
        ['res/essence', fmt(state.prestige.count || 0), seen(state, 'legacy') ? `prestiges: Legacy ×${fmt(game.derived.legacy)}` : 'prestiges'],
        ['titan/0', fmt(state.titan?.kills || 0), 'Titans felled'],
        ...(unsungFalls(state) ? [['crown', fmt(unsungFalls(state)), unsungFalls(state) > 1 ? 'The Unsung and its Echoes felled' : 'The Unsung felled']] : []),
        ['crate', fmt(clears), 'dungeons cleared'],
        ...(sealsOf(state) ? [['crown', fmt(sealsOf(state)), `dungeon Seals: ${fmt(sealsOf(state) * SEAL_RECORDS)} records`]] : []),
        ['item/Body/4', fmt(s.itemsCrafted || 0), 'pieces of gear made'],
        ['item/Head/5', `${fmt(Object.keys(state.codex || {}).length)}/${CODEX_SIZE}`, 'codex pages'],
        ...(s.mythicsFound ? [['item/Weapon/7', fmt(s.mythicsFound), 'Mythic pieces found']] : []),
        ['crate', fmt(state.daily?.claimed || 0), 'daily crates opened'],
        ['res/raw_trout', fmt(s.fishCaught || 0), 'fish caught'],
        ['res/pumpkin', fmt(s.cropsHarvested || 0), 'crops harvested'],
        ['res/diamond', fmt(s.masteryLevels || 0), 'mastery levels'],
        ...(seen(state, 'trials') ? [['mon/Mountain Troll', fmt(state.trials?.laurels || 0), 'laurels from the week\'s Trial']] : []),
        ['perk/endurance', hours >= 1 ? `${fmt(Math.floor(hours))} h` : `${Math.floor(hours * 60)} min`, 'played'],
        ['mon/Skeleton', fmt(s.deaths || 0), 'falls']
    ];
    return `${renderCompletion(game)}<section class="glass-panel ${painted('library', 'center 50%')}">
        <div class="record-grid">${records.map(([art, value, label]) => `<div class="record">
            <span class="record-art">${sprite(art, { scale: 1.5 })}</span>
            <b class="record-value">${value}</b>
            <span class="record-label">${esc(label)}</span>
        </div>`).join('')}</div>
    </section>
    ${renderTrialBests(state)}${renderRunLog(game)}${renderChronicle(state)}`;
}

/** Each Trial the hero has tried, with the best stage reached in it (nothing before the first). */
function renderTrialBests(state) {
    const tried = TRIALS.filter(t => state.trials.best[t.id] > 0);
    if (!tried.length) return '';
    return `<section class="glass-panel ${painted('citadel', 'center 40%')}">
        <div class="panel-header"><h2>Trials ${aboutButton('trials')}</h2><span class="muted small">Best stage in each</span></div>
        <div class="record-grid">${tried.map(t => `<div class="record" title="${esc(t.rule)}">
            <span class="record-art">${sprite(t.icon, { scale: 1.5 })}</span>
            <b class="record-value">${fmt(state.trials.best[t.id])}</b>
            <span class="record-label">${esc(t.name)}</span>
        </div>`).join('')}</div>
    </section>`;
}

/** The last runs, newest first (systems/prestige.js doPrestige; nothing before the first prestige that kept one). */
function renderRunLog(game) {
    const runs = game.state.prestige.runs;
    if (!runs.length) return '';
    const now = new Date(game.now);
    const small = { scale: 0.5, cls: 'soft res-spr' };
    const rows = [...runs].reverse().map(r => {
        const d = new Date(r.at);
        const when = d.toDateString() === now.toDateString() ? TIME_OF_DAY.format(d) : (d.getFullYear() === now.getFullYear() ? DAY_MONTH : DAY_MONTH_YEAR).format(d);
        const trials = (r.trials || []).map(trialById).filter(Boolean);
        return `<li>
            <time datetime="${d.toISOString()}" title="${esc(FULL_DATE.format(d))}">${esc(when)}</time>
            <span class="run-stage">Stage <b>${fmt(r.stage)}</b></span>
            <span class="run-tokens" title="Tokens earned"><i class="coin-dot tokens" aria-hidden="true"></i><b>+${fmt(r.tokens)}</b><span class="sr-only"> tokens</span></span>
            <span class="run-took" title="How long the run took">${r.ms > 0 ? `${glyph('time')}<span class="sr-only">took </span>${duration(r.ms)}` : ''}</span>
            ${trials.length ? `<span class="run-rule">${trials.map(t => sprite(t.icon, small)).join('')}<span>${trials.length > 1 ? 'Pact' : 'Trial'}: ${esc(trials.map(t => t.name).join(', '))}</span></span>` : ''}
        </li>`;
    }).join('');
    return `<section class="glass-panel ${painted('wartable', 'center 40%')}">
        <div class="panel-header"><h2>Last runs</h2></div>
        <ol class="run-log">${rows}</ol>
    </section>`;
}

/** What a chronicle entry (systems/chronicle.js) shows: [sprite key, line], or null for one no longer known. */
function chronicleLine(e) {
    switch (e.kind) {
        case 'start': return ['campfire', 'The adventure began'];
        case 'zone': {   // a zone, or a stratum of the Abyss below its first (data/strata.js)
            const z = ZONES.find(x => x.id === e.id) || stratumById(e.id);
            return z ? [`mon/${z.boss}`, `Reached ${z.name}`] : null;
        }
        case 'pet': { const p = petById(e.id); return p ? [petSprite(p.id), `${p.name} joined the hero`] : null; }
        case 'unique': { const k = parseUniqueKey(e.id); const u = k && uniqueAt(k.id, k.tier); return u ? [`uniq/${k.id}`, `Won the ${u.name}`] : null; }
        case 'seal': { const t = Number(e.id) || 1; return ['crown', `The Seal of the dungeons' tier ${dungeonTierInfo(t).numeral || 'I'}: they went deeper`]; }
        case 'dungeon': { const d = dungeonById(e.id); return d ? [`mon/${d.boss.name}`, `First clear of the ${d.name}`] : null; }
        case 'titan': return ['titan/0', 'Felled the first Titan'];
        case 'prestige': return ['res/essence', 'The first prestige'];
        case 'rank': { const r = RANKS.find(x => x.name === e.id); return r ? [`hero/cloaks/${r.cloak}`, `Rose to ${r.name}`] : null; }
        case 'skill99': return SKILLS[e.id] ? [capeFor(e.id) ? `hero/capes/${e.id}` : FEATURES[e.id]?.icon || 'crown', `${SKILLS[e.id].name} 99, and its cape`] : null;
        // the story (data/story.js): a Lord's words, the acts, the climb's medals, each Ascension
        case 'lord': { const w = SPEAKING_LORDS.find(x => x.lord === e.id); return w ? [`mon/${w.lord}`, `${w.lord} fell at stage ${fmt(w.stage)}: ${storyWords(w.line)}`] : null; }
        case 'act': { const a = actById(e.id); return a ? [`mon/${zoneForStage(a.after).boss}`, `Past stage ${fmt(a.after)}: ${a.line}`] : null; }
        case 'medal': { const m = achievementById(e.id); return m ? [`mon/${zoneForStage(Math.max(1, m.req.value - 1)).boss}`, `Won the medal ${m.name}, at stage ${fmt(m.req.value)}`] : null; }
        case 'unsung': { const n = Math.floor(Number(e.id)) || 0; return n >= 1 ? ['crown', n === 1 ? `${UNSUNG.name} fell. ${UNSUNG_WORDS.falls}` : `An ${doorName(n - 1)} fell`] : null; }
        case 'ascension': { const n = Math.floor(Number(e.id)) || 0; return n >= 1 ? [FEATURES.ascension?.icon || 'token', n === 1 ? 'The first Ascension' : `Ascension ${roman(n)}`] : null; }
        default: return null;
    }
}

/** Where a remembered entry (systems/chronicle.js rememberStory) stands in the story: the acts and Lords in the order they are met. */
const storyOrder = e => (e.kind === 'unsung' ? doorAfter(Number(e.id) - 1).stage : e.kind === 'act' ? (actById(e.id)?.after ?? 0) + 0.5 : SPEAKING_LORDS.find(w => w.lord === e.id)?.stage ?? 0);

/** The hero's story, newest first: a date, a picture and a line for each first. */
// (made once: a formatter built for every line made the Records slow to draw with many firsts)
const DAY_MONTH = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' });
const TIME_OF_DAY = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' });
const FULL_DATE = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });
const DAY_MONTH_YEAR = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
function renderChronicle(state) {
    const year = new Date().getFullYear();
    const all = state.chronicle || [];
    const rows = all.filter(e => !e.old).reverse().map(e => {
        const line = chronicleLine(e);
        const d = new Date(e.t);
        if (!line || Number.isNaN(d.getTime())) return '';
        const date = (d.getFullYear() === year ? DAY_MONTH : DAY_MONTH_YEAR).format(d);
        return `<li class="ch-${e.kind}"><time datetime="${d.toISOString()}">${esc(date)}</time><span class="ch-art">${sprite(line[0], { scale: 1 })}</span><span class="ch-text">${esc(line[1])}</span></li>`;
    }).join('');
    // the story met before it was told (rememberStory): undated, in the order it was met, under the dated firsts
    const before = all.filter(e => e.old).sort((a, b) => storyOrder(a) - storyOrder(b)).map(e => {
        const line = chronicleLine(e);
        return line ? `<li class="ch-${e.kind}"><span class="ch-when muted">Earlier</span><span class="ch-art">${sprite(line[0], { scale: 1 })}</span><span class="ch-text">${esc(line[1])}</span></li>` : '';
    }).join('');
    return rows || before ? `<section class="glass-panel ${painted('study', 'center 40%')}">
        <div class="panel-header"><h2>Chronicle</h2></div>
        ${rows ? `<ol class="chronicle">${rows}</ol>` : ''}
        ${before ? `<h3 class="section-title">Before the Chronicle kept it</h3><ol class="chronicle remembered">${before}</ol>` : ''}
    </section>` : '';
}

export function renderAchievements(game) {
    const state = game.state;
    const medals = ACHIEVEMENTS.filter(a => medalShown(state, a)).map(a => {
        const won = !!state.achievements[a.id];
        const { have, need } = achievementProgress(state, a.req);
        const pct = Math.min(100, (have / Math.max(1, need)) * 100);
        return `<div class="medal${won ? ' won' : ''}" title="${esc(numbersIn(a.desc))}: ${esc(a.reward)}">
            <div class="medal-disc">${medalArt(a)}${medalLook(state, a, won)}</div>
            <div class="medal-name">${esc(a.name)}</div>
            <div class="medal-desc">${esc(numbersIn(a.desc))}</div>
            ${won ? `<div class="medal-reward">${esc(a.reward)}</div>`
                : `<div class="medal-bar"><i style="--p:${pct.toFixed(1)}%"></i></div><div class="medal-count">${fmt(Math.min(have, need))} / ${fmt(need)}</div>`}
        </div>`;
    }).join('');
    return `<section class="glass-panel ${painted('hall', 'center 40%')}">
        <div class="medal-grid">${medals}</div>
    </section>`;
}

// ---------- events ----------

export function renderEvents(game) {
    const state = game.state;
    const status = eventStatus(state, game.now);
    const ev = state.events;
    const e = status.event;
    // a calendar festival (data/festivals.js): open to begin, or running; the shop is open while it or the weekend runs
    const fest = FESTIVALS.map(f => festivalNow(state, f, game.now)).find(f => f.phase === 'open' || f.phase === 'running') || null;
    const shopOpen = status.active || fest?.phase === 'running';
    const sameInstance = status.active && ev.instance === status.instance;
    const earned = sameInstance ? ev.instanceEarned : 0;
    const today = ev.day === new Date(game.now).toISOString().slice(0, 10) ? ev.earnedToday : 0;
    const token = scale => sprite('token', { scale, cls: scale < 1 ? 'soft' : '', fallback: '🎟️' });
    // The milestones as a reward track: three medals on a bar that fills with this event's tokens,
    // the next one lit with how far there is to go.
    const ms = EVENT_MILESTONES;
    const at = ms.findIndex(m => earned < m.tokens);   // the next milestone (-1: all reached)
    const last = at < 0 ? ms.length - 1 : at - 1;      // the last one reached (-1: none yet)
    const fill = last < 0 ? 0 : last >= ms.length - 1 ? 1 : (last + (earned - ms[last].tokens) / (ms[last + 1].tokens - ms[last].tokens)) / (ms.length - 1);
    const nodes = ms.map((m, i) => {
        const done = sameInstance && ev.milestones.includes(m.tokens);
        const next = i === at;
        const from = i ? ms[i - 1].tokens : 0;
        return `<div class="ms-node${done ? ' done' : next ? ' next' : ''}" role="listitem" title="${m.tokens} tokens this event: ${esc(m.desc)}">
            <span class="ms-medal">${Object.keys(m.reward).map(id => resIcon(id, { scale: 1 })).join('')}${done ? `<i class="ms-check">${ICON_CHECK}</i>` : ''}</span>
            <b class="ms-at">${token(0.5)} ${m.tokens}</b>
            <span class="ms-desc">${esc(m.desc)}</span>
            ${next && sameInstance ? `<span class="ms-left"><i style="width:${Math.round((earned - from) / (m.tokens - from) * 100)}%"></i></span>` : ''}
        </div>`;
    }).join('');
    const milestones = `<div class="ms-track" role="list" aria-label="Milestones: ${earned} tokens earned this event" style="--f:${fill.toFixed(3)}">${nodes}</div>`;
    // the event's festival cloak first (data/capes.js): a look to keep, until it is owned
    const owned = !!ev.cloaks?.[e.id];
    const cloak = e.cloak ? `<div class="shop-item cloak-item${owned ? ' owned' : ''}">
            <div class="shop-art">${sprite(`hero/capes/fest_${e.id}`, { scale: 1.5 })}</div>
            <div class="shop-item-info"><span class="shop-item-name">${esc(e.name)} cloak</span><span class="shop-item-desc">${owned ? 'Yours: wear it from Settings' : 'A look to keep; it comes back with its event'}</span></div>
            ${owned ? `<span class="owned-mark">${ICON_CHECK}</span>` : `<button class="gold-btn token-btn" onclick="FI.buyFestivalCloak()" ${status.active && ev.tokens >= FESTIVAL_CLOAK_COST ? '' : 'disabled'} aria-label="Buy the ${esc(e.name)} cloak for ${FESTIVAL_CLOAK_COST} tokens">${token(0.75)} ${FESTIVAL_CLOAK_COST}</button>`}
        </div>` : '';
    // the event's goods, then the charms the hero has opened (data/charms.js), for tokens too
    // the running festival's cloak, beside the weekend's
    const festOwned = !!(fest && ev.cloaks?.[fest.festival.id]);
    const festCloak = fest?.phase === 'running' ? `<div class="shop-item cloak-item${festOwned ? ' owned' : ''}">
            <div class="shop-art">${sprite(`hero/capes/fest_${fest.festival.id}`, { scale: 1.5 })}</div>
            <div class="shop-item-info"><span class="shop-item-name">${esc(fest.festival.name)} cloak</span><span class="shop-item-desc">${festOwned ? 'Yours: wear it from Settings' : `A look to keep; it comes back with ${esc(fest.festival.name)}`}</span></div>
            ${festOwned ? `<span class="owned-mark">${ICON_CHECK}</span>` : `<button class="gold-btn token-btn" onclick="FI.buyFestivalCloak('${fest.festival.id}')" ${ev.tokens >= FESTIVAL_CLOAK_COST ? '' : 'disabled'} aria-label="Buy the ${esc(fest.festival.name)} cloak for ${FESTIVAL_CLOAK_COST} tokens">${token(0.75)} ${FESTIVAL_CLOAK_COST}</button>`}
        </div>` : '';
    const shop = festCloak + cloak + EVENT_SHOP.map(item => {
        const [resId] = Object.keys(item.gives);
        return `<div class="shop-item">
            <div class="shop-art">${resIcon(resId, { scale: 1.5 })}</div>
            <div class="shop-item-info"><span class="shop-item-name">${esc(item.name)}</span><span class="shop-item-desc">${esc(item.desc)}</span></div>
            <button class="gold-btn token-btn" onclick="FI.buyEventItem('${item.id}')" ${shopOpen && ev.tokens >= item.cost ? '' : 'disabled'} aria-label="Buy ${esc(item.name)} for ${item.cost} tokens">${token(0.75)} ${item.cost}</button>
        </div>`;
    }).join('') + charmsOnOffer(state).map(c => `<div class="shop-item">
            <div class="shop-art">${charmIcon(c, 1.5)}</div>
            <div class="shop-item-info"><span class="shop-item-name">${esc(c.name)}</span><span class="shop-item-desc">${esc(c.does)} +${fmt(c.charges)} charges</span></div>
            <button class="gold-btn token-btn" onclick="FI.buyEventCharm('${c.id}')" ${shopOpen && ev.tokens >= CHARM_TOKEN_COST ? '' : 'disabled'} aria-label="Buy ${esc(c.name)} for ${CHARM_TOKEN_COST} tokens">${token(0.75)} ${CHARM_TOKEN_COST}</button>
        </div>`).join('');
    const rotation = EVENTS.map(x => `<span class="${x.id === e.id ? 'b' : 'muted'}">${eventIcon(x)} ${esc(x.name)}</span>`).join(' → ');
    return `${banner('events', { title: `${eventIcon(e, 1)} ${esc(e.name)}`, sub: status.active ? `Running now: ends in ${duration(status.endsAt - game.now)}` : `The next event: starts in ${duration(status.startsAt - game.now)}`,
        extra: `<div class="chip festival" title="Festival tokens${status.active ? `: ${today} of ${EVENT_DAILY_CAP} earned today` : ''}">${token(0.75)}<span>Tokens</span><b>${fmt(ev.tokens)}</b></div>` })}
    <section class="glass-panel event-panel painted" style="--accent:${e.color};${paintStyle('festival', 'center 30%')}">
        <p>${esc(e.desc)}</p>
        <p class="muted small event-rotation">${rotation}</p>
    </section>
    ${fest ? renderFestivalPanel(game, fest, token) : ''}
    <div class="two-col">
        <section class="glass-panel ${painted('festival', 'left 60%')}"><div class="panel-header"><h2>Milestones</h2><span class="muted small">${token(0.5)} ${earned} earned this event</span></div>${milestones}</section>
        <section class="glass-panel ${painted('festival', 'right 60%')}"><div class="panel-header"><h2>Event shop</h2><span class="muted small">${shopOpen ? 'Open' : 'Opens with the next event'}</span></div><div class="shop-list">${shop}</div></section>
    </div>`;
}

/**
 * A calendar festival on the Events tab (data/festivals.js): open, one button to begin it and when it begins by itself;
 * running, the time left and its milestones as a track (the next one lit), on its own painting.
 */
function renderFestivalPanel(game, fest, token) {
    const f = fest.festival;
    const about = aboutButton('festival');
    if (fest.phase === 'open') {
        return `<section class="glass-panel event-panel festival-panel painted" style="--accent:${f.color};${paintStyle(f.art, 'center 40%')}">
            <div class="panel-header"><h2>${f.icon} ${esc(f.name)} ${about}</h2><span class="muted small">Begins by itself in ${duration(fest.startBy - game.now)}</span></div>
            <p>${esc(f.desc)} ${f.days} days, from when you begin.</p>
            <button class="prestige-btn festival-go" onclick="FI.startFestival('${f.id}')">${f.icon} Begin ${esc(f.name)}</button>
        </section>`;
    }
    const ms = f.milestones;
    const earned = fest.earned;
    const at = ms.findIndex(m => earned < m.tokens);
    const nodes = ms.map((m, i) => {
        const done = fest.milestones.includes(m.tokens);
        const next = i === at;
        const from = i ? ms[i - 1].tokens : 0;
        return `<div class="ms-node${done ? ' done' : next ? ' next' : ''}" role="listitem" title="${m.tokens} tokens in ${esc(f.name)}: ${esc(m.desc)}">
            <span class="ms-medal">${Object.keys(m.reward).map(id => resIcon(id, { scale: 1 })).join('')}${done ? `<i class="ms-check">${ICON_CHECK}</i>` : ''}</span>
            <b class="ms-at">${token(0.5)} ${m.tokens}</b>
            <span class="ms-desc">${esc(m.desc)}</span>
            ${next ? `<span class="ms-left"><i style="width:${Math.round((earned - from) / (m.tokens - from) * 100)}%"></i></span>` : ''}
        </div>`;
    }).join('');
    const last = at < 0 ? ms.length - 1 : at - 1;
    const fill = last < 0 ? 0 : last >= ms.length - 1 ? 1 : (last + (earned - ms[last].tokens) / (ms[last + 1].tokens - ms[last].tokens)) / (ms.length - 1);
    return `<section class="glass-panel event-panel festival-panel painted" style="--accent:${f.color};${paintStyle(f.art, 'center 40%')}">
        <div class="panel-header"><h2>${f.icon} ${esc(f.name)} ${about}</h2><span class="muted small">Ends in ${duration(fest.endsAt - game.now)}</span></div>
        <p>${esc(f.desc)}</p>
        <div class="ms-track" role="list" aria-label="Milestones: ${earned} tokens earned in ${esc(f.name)}" style="--f:${fill.toFixed(3)}">${nodes}</div>
    </section>`;
}

// ---------- farming ----------

// The farm: a bag of seeds as tiles (the crops this level can plant, and the next as a silhouette) and
// the plots. Pick a seed, then tap an empty plot to plant it, or a ready one to harvest it.
export function renderFarming(game, ui) {
    const state = game.state;
    const d = game.derived;
    const level = skillLevel(state, 'farming');
    const ready = state.farming.plots.filter(p => plotReady(p, game.now)).length;
    const choices = CROPS.filter(c => c.levelReq <= level);
    const picked = cropById(ui.lastCrop);
    const seed = picked && picked.levelReq <= level ? picked : choices[choices.length - 1] || null;
    const price = seed ? seedCost(state, seed) : 0;
    const affordable = seed && state.gold >= price;
    const empty = state.farming.plots.filter((p, i) => !p.crop && plotUnlocked(state, i)).length;
    const coin = sprite('gold', { scale: 0.5, cls: 'soft', fallback: '🪙' });
    const seeds = withNext(CROPS, c => c.levelReq, level).map(c => {
        if (c.levelReq > level) {
            return `<div class="pick seed locked" title="${esc(c.name)} opens at Farming ${c.levelReq}" aria-label="${esc(c.name)} opens at Farming ${c.levelReq}">${resIcon(c.produces, { scale: 1.25, cls: 'silhouette' })}<span class="pick-sub">Lv ${c.levelReq}</span></div>`;
        }
        const tip = `${c.name}: grows in ${duration(growTime(d, c))}, ${Math.round(c.yield[0] * d.farmYield)}–${Math.round(c.yield[1] * d.farmYield)} a harvest, seeds ${fmt(seedCost(state, c))} gold`;
        return `<button class="pick seed${c === seed ? ' on' : ''}" onclick="FI.pickSeed('${c.id}')" title="${esc(tip)}" aria-label="${esc(tip)}" aria-pressed="${c === seed}">${resIcon(c.produces, { scale: 1.25 })}<span class="pick-sub">${fmt(seedCost(state, c))}</span></button>`;
    }).join('');
    const plots = state.farming.plots.map((plot, i) => {
        if (!plotUnlocked(state, i)) {
            if (i > 0 && !plotUnlocked(state, i - 1)) return ''; // only the next plot to earn
            return `<div class="plot-card locked"><div class="plot-art">${sprite('farm/soil', { scale: 1.5, cls: 'silhouette', fallback: '🟫' })}</div><div class="node-name">Plot ${i + 1}</div><div class="req">Level ${FARMING_PLOTS[i]}</div></div>`;
        }
        if (!plot.crop) {
            if (!seed) return `<div class="plot-card empty"><div class="plot-art">${sprite('farm/soil', { scale: 1.5, fallback: '🟫' })}</div><div class="node-name">Plot ${i + 1}</div></div>`;
            return `<button class="plot-card empty" onclick="FI.plant(${i}, '${seed.id}')" ${affordable ? '' : 'disabled'} title="${affordable ? `Plant ${esc(seed.name)} here` : `${esc(seed.name)} seeds cost ${fmt(price)} gold`}">
                <span class="plot-art">${sprite('farm/soil', { scale: 1.5, fallback: '🟫' })}</span>
                <span class="node-name">Plot ${i + 1}</span>
                <span class="plot-do">Plant ${resIcon(seed.produces)} <span class="camp-price${affordable ? '' : ' missing'}">${coin} ${fmt(price)}</span></span>
            </button>`;
        }
        const crop = cropById(plot.crop);
        const pic = picBand(cardPic(crop.produces));   // the crop's own picture once it is in the ground
        const total = Math.max(1, plot.readyAt - plot.plantedAt);
        const done = plotReady(plot, game.now);
        const pctDone = done ? 100 : Math.min(100, (game.now - plot.plantedAt) / total * 100);
        if (done) {
            return `<button class="plot-card ready${pic ? ' has-pic' : ''}" onclick="FI.harvest(${i})" title="Harvest the ${esc(crop.name.toLowerCase())}">
                ${pic}<span class="plot-art">${resIcon(crop.produces, { scale: 1.5 })}</span>
                <span class="node-name">${esc(crop.name)}</span>
                <span class="plot-do">Harvest</span>
            </button>`;
        }
        return `<div class="plot-card growing${pic ? ' has-pic' : ''}">${pic}<div class="plot-art">${sprite(pctDone < 50 ? 'farm/sprout' : 'farm/growing', { scale: 1.5, fallback: '🌱' })}</div>
            <div class="node-name">${esc(crop.name)}</div>
            <div class="muted small">${duration(plot.readyAt - game.now)}</div>
            <div class="action-progress-container"><div class="action-progress-fill" style="width:${pctDone}%; background:${SKILLS.farming.color}"></div></div></div>`;
    }).join('');
    const rows = CROPS.map(c => {
        const unlocked = level >= c.levelReq;
        const avg = (c.yield[0] + c.yield[1]) / 2 * d.farmYield;
        return `<tr class="${unlocked ? '' : 'locked-row'}"><td>${resIcon(c.produces)} ${esc(c.name)}</td><td>${c.levelReq}</td><td>${duration(growTime(d, c))}</td>
            <td>${Math.round(c.yield[0] * d.farmYield)}–${Math.round(c.yield[1] * d.farmYield)}× ${esc(res(c.produces).name)}</td><td>${fmt(Math.round(c.xp * avg * d.xpMult))}</td><td>${fmt(seedCost(state, c))}</td></tr>`;
    }).join('');
    const quick = [
        ready ? `<button class="prestige-btn" onclick="FI.harvestAll()">Harvest ${ready} and replant</button>` : '',
        empty > 1 && seed ? `<button class="prestige-btn" onclick="FI.plantAll('${seed.id}')" ${affordable ? '' : 'disabled'}>Plant ${empty} plots</button>` : ''
    ].join('');
    return `<section class="glass-panel skill-panel ${skillPainted('farming')}">
        ${xpHeader(game, 'farming', toolBadge(game, 'farming') + charmBadge(game, 'farming'))}
        <div class="seed-bag">
            <div class="loadout-label">Seeds</div>
            <div class="pick-row">${seeds}</div>
        </div>
        ${quick ? `<div class="btn-row">${quick}</div>` : ''}
        <div class="plot-grid">${plots}</div>
        <details class="drawer" ${ui.open?.crops ? 'open' : ''} ontoggle="FI.setOpen('crops', this.open)">
            <summary>All crops</summary>
            <div class="table-wrap"><table class="data-table">
                <thead><tr><th>Crop</th><th>Level</th><th>Grows in</th><th>Harvest</th><th>XP / harvest</th><th>Seeds (gold)</th></tr></thead>
                <tbody>${rows}</tbody></table></div>
        </details>
    </section>`;
}

// ---------- agility ----------

// The course: one card per obstacle slot. A built obstacle shows its picture, level and bonus, with
// Upgrade; an open slot shows its price and the three obstacles to pick from, as tiles; the next slot
// to earn is a padlock. Swapping a built obstacle (no refund) is behind a small ↺ on its card.
export function renderAgility(game, ui) {
    const state = game.state;
    const d = game.derived;
    const level = skillLevel(state, 'agility');
    const course = courseDef(state);
    const running = state.action?.kind === 'agility';
    const interval = course ? actionInterval(course.interval, d, 'agility') : 0;
    const coin = sprite('gold', { scale: 0.5, cls: 'soft', fallback: '🪙' });
    const medal = (art, lvl = 0) => `<span class="camp-medal obstacle-medal">${art}${lvl ? `<b class="camp-lv">${lvl}</b>` : ''}</span>`;
    const art = o => sprite(`obstacle/${o.id}`, { scale: 1, fallback: o.icon });
    const slots = AGILITY_SLOTS.map((slot, i) => {
        const open = level >= slot.levelReq;
        if (!open) {
            if (i > 0 && level < AGILITY_SLOTS[i - 1].levelReq) return ''; // only the next slot to earn
            return `<div class="course-slot locked">${medal(glyph('lock', { scale: 1 }))}<span class="req">Agility ${slot.levelReq}</span></div>`;
        }
        const built = state.agility.built[i] ? obstacleById(state.agility.built[i]) : null;
        if (built && ui.agilitySwap !== i) {
            const lvl = obstacleLevel(state, i);
            const up = upgradeInfo(state, i);
            const upgrade = !up ? '<span class="perk-max">Max</span>'
                : level >= up.levelReq
                    ? `<button class="gold-btn obstacle-up" onclick="FI.upgradeObstacle(${i})" ${state.gold >= up.gold ? '' : 'disabled'} title="Level ${up.toLevel}: the bonus once more">⬆ ${coin} ${fmt(up.gold)}</button>`
                    : `<span class="req" title="Level ${up.toLevel} needs Agility ${up.levelReq}">${glyph('up')} at Agility ${up.levelReq}</span>`;
            return `<div class="course-slot built">
                <button class="slot-swap" onclick="FI.agilitySwap(${i})" title="Swap for another obstacle (no refund)" aria-label="Swap the ${esc(built.name)} for another obstacle">↺</button>
                ${medal(art(built), lvl)}
                <b class="slot-name">${esc(built.name)}</b>
                <span class="slot-bonus">${esc(built.desc)}${lvl > 1 ? ` ×${lvl}` : ''}</span>
                ${upgrade}
            </div>`;
        }
        const cost = obstacleCost(state, i);
        const affordable = state.gold >= cost.gold && Object.entries(cost.materials).every(([id, q]) => (state.resources[id] || 0) >= q);
        const others = slot.obstacles.filter(o => o.id !== built?.id);
        const picks = others.map(o =>
            `<button class="obstacle-pick" onclick="FI.buildObstacle('${o.id}')" ${affordable ? '' : 'disabled'} title="${esc(o.name)}: ${esc(o.desc)} · ${seconds(o.interval)} and ${o.xp} XP a run" aria-label="Build the ${esc(o.name)}: ${esc(o.desc)}">${medal(art(o))}<span class="slot-bonus">${esc(o.desc)}</span></button>`).join('');
        return `<div class="course-slot open">
            <div class="slot-price"><span class="camp-price${state.gold >= cost.gold ? '' : ' missing'}">${coin} ${fmt(cost.gold)}</span>${needChips(state, cost.materials)}</div>
            <div class="obstacle-picks" style="--n:${others.length}">${picks}</div>
            ${built ? `<button class="mini-btn" onclick="FI.agilitySwap(null)">Keep the ${esc(built.name)}</button>` : ''}
        </div>`;
    }).join('');
    return `<section class="glass-panel skill-panel ${skillPainted('agility')}">
        ${xpHeader(game, 'agility')}
        ${course ? `<div class="course-run ${running ? 'active' : ''}">
            <div><b>Run the course</b><div class="muted small">${seconds(interval)} a run · ${fmt(Math.round(actionXp(course.xp, d)))} XP</div></div>
            <button class="prestige-btn" onclick="FI.runCourse()">${running ? 'Stop' : 'Run'}</button>
            ${running ? `<div class="action-progress-container"><div class="action-progress-fill" id="progress-agility-course" style="width:${Math.min(100, state.action.progress / interval * 100)}%; background:${SKILLS.agility.color}"></div></div>` : ''}
        </div>` : ''}
        <div class="course-grid">${slots}</div>
    </section>`;
}

// ---------- dungeons & titan ----------

/** Colour a fight estimate: green if you win comfortably, amber if it's close, red if not. */
function readinessClass(killSeconds, limitSeconds, surviveSeconds) {
    const need = Math.min(limitSeconds, surviveSeconds);
    if (killSeconds <= need * 0.7) return 'ready-good';
    if (killSeconds <= need) return 'ready-close';
    return 'ready-bad';
}

function fmtSeconds(value) {
    if (!Number.isFinite(value) || value > 3600) return 'forever';
    return value < 10 ? `${value.toFixed(1)} s` : `${Math.round(value)} s`;
}

/** Who waits in dungeon `d`, room by room: little portraits (a silhouette for an elite never met), the boss last. */
function dungeonLineup(state, d) {
    const kills = state.stats.killsByMonster || {};
    const face = (name, boss) => {
        const met = boss || (kills[name] || 0) > 0;   // the boss is already on the card's painting
        return `<span class="lineup-face${boss ? ' boss' : ''}" title="${met ? esc(name) : 'Not met yet'}">${sprite(`mon/${name}`, { scale: 0.75, cls: `soft${met ? '' : ' silhouette'}` })}</span>`;
    };
    return `<div class="lineup" aria-label="${d.monsters.length} elites, then the ${esc(d.boss.name)}">${d.monsters.map(m => face(m.name, false)).join('')}${face(d.boss.name, true)}</div>`;
}

/** How a run at dungeon `d` (at the open tier) would end at its boss, in words and a colour (an estimate without food). */
export function dungeonVerdict(game, d) {
    const at = dungeonNow(game.state, d);
    const limit = dungeonBossTime(at.tier) / 1000;
    const fight = dungeonPreview(game.derived, at).bossFight;
    const cls = readinessClass(fight.killSeconds, limit, fight.surviveSeconds);
    const text = cls === 'ready-good' ? (fight.killSeconds < 1 ? 'You are ready: the boss falls in under a second' : `You are ready: the boss falls in ~${fmtSeconds(fight.killSeconds)}`)
        : cls === 'ready-close' ? `It will be close: the boss takes ~${fmtSeconds(fight.killSeconds)} of your ${limit} s`
        : fight.surviveSeconds < limit ? `Too strong for now: you would last ~${fmtSeconds(fight.surviveSeconds)}`
        : `Too tough for now: the boss needs ~${fmtSeconds(fight.killSeconds)}, and you have ${limit} s`;
    return { cls, text };
}

/**
 * The open tier and its Seal (systems/dungeon.js sealProgress): the tier's numeral and its monsters' rule, and the eight
 * dungeons as their uniques, each lit while held at this tier and ringed once its clears are done; the Seal's button
 * glows when all eight are both. Shown once a dungeon has had its tier's clears (disclosure 'dungeon_seal').
 */
function sealRow(state) {
    const tier = dungeonTier(state);
    const look = dungeonTierInfo(tier);
    const next = dungeonTierInfo(tier + 1);
    const progress = sealProgress(state);
    const slots = DUNGEONS.map(d => {
        const clears = state.dungeons[d.id]?.clears || 0;
        const held = ownsUnique(state, d.unique, tier);
        const unique = uniqueAt(d.unique, tier);
        const title = `${dungeonNow(state, d).name}: ${fmt(Math.min(clears, DUNGEON_TIER_CLEARS))}/${DUNGEON_TIER_CLEARS} clears · ${unique.name}: ${held ? 'in hand' : 'not in hand'}`;
        return `<span class="seal-slot${held ? ' held' : ''}${clears >= DUNGEON_TIER_CLEARS ? ' cleared' : ''}" style="--p:${Math.min(100, clears / DUNGEON_TIER_CLEARS * 100).toFixed(1)}%" title="${esc(title)}">${sprite(`uniq/${d.unique}`, { scale: 0.75, cls: held ? '' : 'silhouette' })}</span>`;
    }).join('');
    const rule = look.rule ? `<span class="seal-rule" title="${esc(look.rule.desc)}">${esc(look.rule.name)}</span>` : '';
    const button = progress.ready
        ? `<button class="prestige-btn seal-btn ready" onclick="FI.sealDungeons()" title="Hand in the eight uniques: the dungeons go ${DUNGEON_TIER_STAGES} stages deeper${next.rule ? `, and ${next.rule.name.toLowerCase()}` : ''}">${sprite('crown', { scale: 0.75, cls: 'res-spr' })} Make the Seal</button>`
        : `<span class="seal-count muted small" title="Every dungeon at ${DUNGEON_TIER_CLEARS} clears, and its unique of this tier in hand">${progress.cleared}/${progress.of} cleared · ${progress.held}/${progress.of} in hand</span>`;
    return `<div class="seal-row">
        <span class="seal-tier" title="Tier ${look.numeral || 'I'} of the dungeons${look.rule ? `: ${esc(look.rule.desc.toLowerCase())}` : ''}">${look.numeral || 'I'}</span>${rule}
        <span class="seal-slots">${slots}</span>
        ${button}
    </div>`;
}

/**
 * The Cradle (data/endboss.js): the Unsung's door on the Dungeons tab, once it is in sight. Shut, it says where it opens; open, how
 * the hero stands before it, in stages and seconds, and the way in; after its fall, its Echo's door, deeper.
 */
export function cradleView(game) {
    const state = game.state;
    const falls = unsungFalls(state);
    const door = unsungDoor(state);
    if (!door) return { falls, door: null, open: false, line: '' };
    const open = doorOpen(state);
    if (!open) return { falls, door, open, line: `Its door opens at stage ${fmt(door.stage)}.`, cls: 'muted' };
    const odds = unsungOdds(state, game.derived, door);
    const clock = UNSUNG.timeMs / 1000;
    const span = odds.seconds < 1 ? 'under a second' : `about ${Math.round(odds.seconds)} s`;
    const lasts = odds.seconds < clock ? `, and last ${span} without food` : '';
    const line = odds.short > 0 ? `About ${fmt(odds.short)} stage${odds.short === 1 ? '' : 's'} short of felling it in its ${clock / 60} minutes${lasts ? `; you would last ${span} without food` : ''}.`
        : `You would fell it in time${lasts}.`;
    return { falls, door, open, line, cls: odds.short > 60 ? 'ready-bad' : odds.short > 0 || odds.seconds < clock * 0.6 ? 'ready-close' : 'ready-good' };
}
export const cradleCard = paintStyle(UNSUNG.art, 'center 30%');   // (its door and the bells)
function renderCradle(game) {
    const state = game.state;
    if (!doorInSight(state)) return '';
    const v = cradleView(game);
    const u = state.unsung;
    const c = state.combat;
    const won = v.falls ? ` · felled${v.falls > 1 ? ` ${v.falls} times` : ''}` : '';
    const name = v.door ? (v.open ? doorName(v.door.n) : v.falls ? doorName(v.door.n) : 'Something sleeps here') : UNSUNG.name;
    return `<section class="glass-panel titan-panel cradle-panel" style="${paintStyle(UNSUNG.art, 'center 34%')}">
        <div class="panel-header"><h2>${UNSUNG.place} ${aboutButton('unsung')}</h2></div>
        <div class="titan-row">
            <span class="dungeon-icon cradle-face">${sprite(`mon/${UNSUNG.name}`, { scale: 2, cls: v.open || v.falls ? '' : 'silhouette', fallback: '👁️' })}</span>
            <div class="titan-text"><b>${esc(name)}</b>${won}${u.best > 0 ? ` · best try ${Math.floor(u.best * 100)}%` : ''}
                <div class="small ${v.cls || 'muted'}">${esc(v.line)}</div></div>
            ${c.mode === 'unsung' ? '<span class="status-pill fighting">Fighting now</span>'
                : !v.open ? ''
                : specialFight(c.mode) ? `<span class="muted small">After the ${FIGHT_NAMES[c.mode]} fight</span>`
                : `<button class="prestige-btn war" onclick="FI.challengeUnsung()">Go in (${UNSUNG.timeMs / 60000} min)</button>`}
        </div>
    </section>`;
}

export function renderDungeons(game) {
    const state = game.state;
    const c = state.combat;
    const tl = titanLevel(state);
    const titanFight = fightPreview(game.derived, titanEnemy(state));
    const titanPct = Math.min(1, (TITAN_TIME_MS / 1000) / titanFight.killSeconds);
    const titanCard = !titanUnlocked(state)
        ? `<p class="muted small">Reach stage ${TITAN_UNLOCK_STAGE} to wake the first Titan.</p>`
        : `<div class="titan-row">
            <span class="dungeon-icon titan-face">${sprite(monsterSpriteKey(titanEnemy(state)), { scale: 2, fallback: '🗿' })}</span>
            <div class="titan-text"><b>${esc(titanEnemy(state).name)}</b> · level ${tl}${state.titan.kills ? ` · ${state.titan.kills} defeated: +${Math.round(TITAN_BONUS.atkMult * 100 * titanBonusUnits(state.titan.kills))}% attack and health` : ''}${state.titan.bestPct ? ` · best try ${Math.round(state.titan.bestPct * 100)}%` : ''}
                <div class="small ${readinessClass(titanFight.killSeconds, TITAN_TIME_MS / 1000, titanFight.surviveSeconds)}">You would deal about ${Math.round(titanPct * 100)}% of its health in ${TITAN_TIME_MS / 1000} s${titanFight.surviveSeconds < TITAN_TIME_MS / 1000 ? `, and last about ${Math.round(titanFight.surviveSeconds)} s without food` : ''}.</div></div>
            ${c.mode === 'titan' ? '<span class="status-pill fighting">Fighting now</span>'
                : specialFight(c.mode) ? `<span class="muted small">After the ${FIGHT_NAMES[c.mode]} fight</span>`
                : titanReady(state, game.now) ? `<button class="prestige-btn" onclick="FI.challengeTitan()">${sprite('titan/0', { scale: 0.625, cls: 'soft res-spr' })} Challenge (${TITAN_TIME_MS / 1000} s)${titanCharges(state, game.now) > 1 ? ` ×${titanCharges(state, game.now)}` : ''}</button>`
                : `<button class="mini-btn" disabled>Rests for ${duration(state.titan.readyAt - game.now)}</button>`}
        </div>`;
    const tier = dungeonTier(state);
    const nextDungeon = DUNGEONS.find(d => !dungeonUnlocked(state, d));
    const cards = DUNGEONS.filter(d => dungeonUnlocked(state, d) || d === nextDungeon).map(base => {
        const d = dungeonNow(state, base);   // at the open tier: its name, its stages, its gate
        const record = state.dungeons[d.id];
        const open = dungeonUnlocked(state, d);
        const here = c.mode === 'dungeon' && c.dungeon?.id === d.id;
        const next = DUNGEON_MILESTONES.find(m => record.clears < m.clears);
        const done = DUNGEON_MILESTONES.filter(m => record.clears >= m.clears).map(m => m.desc);
        const unique = uniqueAt(d.unique, tier);
        const { cls: ready, text: verdict } = dungeonVerdict(game, d);
        return `<div class="dungeon-card ${open ? '' : 'locked'} ${here ? 'active' : ''}">
            <div class="dungeon-art" style="${paintStyle(DUNGEON_ART[d.id] || 'dungeon')}${tierHue(tier)}">
                <span class="dungeon-icon">${sprite(`mon/${d.boss.name}`, { scale: 2, cls: open ? '' : 'silhouette', fallback: d.icon })}</span>
                <div class="dungeon-title"><b>${esc(d.name)}</b><span class="small" title="Like stages ${d.stage}–${d.stage + d.monsters.length}; the chest holds tier ${d.chestTier} loot">${d.monsters.length} elites, then the ${esc(d.boss.name)}</span></div>
            </div>
            <div class="dungeon-body">
            ${open ? `${dungeonLineup(state, d)}<div class="small ${ready}" title="An estimate without food, regeneration, lifesteal or combo">${verdict}</div>
                <div class="dungeon-clears" title="Each clear opens a chest">${sprite('crate', { scale: 0.75, cls: 'soft' })}<span><b>${fmt(record.clears)}</b> ${record.clears === 1 ? 'clear' : 'clears'}</span><span class="muted small">${next ? `at ${next.clears}: ${next.desc}${tier > 1 ? ' again' : ''}` : 'every bonus earned'}${done.length ? ` · earned: ${done.join('; ')}` : ''}</span></div>
                ${fragmentRow(state, d)}
                <div class="btn-row">
                    ${here ? (choosingAfterClear(state) ? '<button class="prestige-btn" onclick="FI.openRunChoice()">Cleared: keep going?</button>' : '<button class="mini-btn danger" onclick="FI.toggleCombat()">Leave dungeon</button>') : specialFight(c.mode) ? '<span class="muted small">After the fight</span>' : `<button class="prestige-btn" onclick="FI.enterDungeon('${d.id}')">Enter</button>`}
                    ${record.fragments >= FRAGMENTS_PER_UNIQUE ? `<button class="mini-btn" onclick="FI.assembleUnique('${d.id}')" ${ownsUnique(state, d.unique, tier) ? 'title="You already own one: a spare comes unlocked, to salvage for essence"' : ''}>${ownsUnique(state, d.unique, tier) ? 'Assemble a spare' : `Assemble the ${esc(unique.name)}`}</button>` : ''}
                </div>`
                : `<div class="req">Opens at stage ${d.unlockStage}</div>`}
            </div>
        </div>`;
    }).join('');
    return `${banner('dungeons')}
    <section class="glass-panel ${painted('dungeon', 'center 50%')}">
        ${seen(state, 'dungeon_seal') ? sealRow(state) : ''}
        ${seen(state, 'potions') ? potionPicker(game, 'dungeon', 'dungeon-potion') : ''}
        <div class="dungeon-grid">${cards}</div>
    </section>
    ${renderCradle(game)}
    <section class="glass-panel titan-panel" style="${artStyle('titan')}">
        <div class="panel-header"><h2>The Titan ${aboutButton('titan')}</h2></div>
        ${titanCard}
    </section>`;
}

function renderCollection(game) {
    const state = game.state;
    const companion = companionPet(state);
    const pets = PETS.map(p => {
        const found = !!state.pets[p.id];
        const level = Math.max(1, skillLevel(state, p.skill));
        // the time to a pet counts what makes one likelier now (a weekend's Lucky Paws, perks), as the work's own chance does
        const petMult = Math.max(1, Number(game.derived?.petMult) || 1);
        const hours = Math.max(1, Math.round(PET_BASE / level / petMult / 3600));
        const hint = `~${fmt(hours)} h of ${p.skill} at level ${level} on average${petMult > 1 ? `, with pets ×${fixed(petMult, 1)} as likely now` : ''}; the chance grows with your level (~${Math.round(PET_BASE / 99 / petMult / 3600)} h at 99)`;
        const gold = !!state.gildedPets?.[p.id];
        const body = `<span class="pet-icon">${petFigure(state, p.id, { scale: 1.5, cls: found ? '' : 'silhouette', fallback: found ? p.icon : '❔' })}</span><div><b>${found ? `${gold ? 'Gilded ' : ''}${esc(p.name)}` : 'Unknown pet'}</b><div class="muted small">${esc(p.skill)} · ${found ? esc(p.desc) : `~${fmt(hours)} h at Lv ${level}`}</div></div>`;
        if (!found) return `<div class="pet-card" title="${esc(hint)}">${body}</div>`;
        // a found pet is a button: the one tapped follows the hero into the fight
        const at = companion === p.id;
        const card = `<button type="button" class="pet-card found${at ? ' companion' : ''}" onclick="FI.setCompanion('${p.id}')" aria-pressed="${at}" title="${at ? 'At your side in the fight' : 'Tap to take into the fight'}${gold || petToFind(state, p.skill) ? '' : `. Its gilded form: ~${fmt(hours * GILDED_PET_ODDS)} h more of ${p.skill} on average`}">${body}${at ? `<span class="pet-at">${glyph('heart')}</span>` : ''}</button>`;
        if (!gold) return card;
        // a gilded pet's coat, beside his card (not in it: a button holds no other): gold, or his plain one again
        const gilt = petGilt(state, p.id);
        return `<div class="pet-slot">${card}<button type="button" id="pet-coat-${p.id}" class="pet-coat${gilt ? ' on' : ''}" onclick="FI.petCoat('${p.id}', ${!gilt})" aria-pressed="${gilt}" aria-label="${esc(p.name)}'s gilded coat" title="${gilt ? 'In its gilded coat: tap for its plain one' : 'In its plain coat: tap for its gilded one'}">${sprite('gold', { scale: 0.75 })}</button></div>`;
    }).join('');
    // the dungeons' companions (data/pets.js BOSS_PETS), of the dungeons open to him: a small one of each boss, for looks only
    const bossPets = DUNGEONS.filter(d => dungeonUnlocked(state, d)).map(d => {
        const p = bossPetOf(d.id);
        if (!p) return '';
        const found = !!state.bossPets?.[p.id];
        const body = `<span class="pet-icon">${sprite(petSprite(p.id), { scale: 1.5, cls: found ? '' : 'silhouette', fallback: '❔' })}</span><div><b>${found ? esc(p.name) : 'Unknown companion'}</b><div class="muted small">${found ? `A small ${esc(p.boss)}` : `~${BOSS_PET_HOURS} h in the ${esc(d.name.replace(/^The /, ''))}`}</div></div>`;
        if (!found) return `<div class="pet-card" title="${esc(`Each clear of the ${d.name.replace(/^The /, '')} may bring it, about ${BOSS_PET_HOURS} hours of it on average`)}">${body}</div>`;
        const at = companion === p.id;
        return `<button type="button" class="pet-card found${at ? ' companion' : ''}" onclick="FI.setCompanion('${p.id}')" aria-pressed="${at}" title="${at ? 'At your side in the fight' : 'Tap to take into the fight'}">${body}${at ? `<span class="pet-at">${glyph('heart')}</span>` : ''}</button>`;
    }).join('');
    // the uniques of the dungeons met, and the next dungeon's as an unnamed silhouette: a ladder shows its next rung only
    // (the open tier's: each unique found is a record, kept or not)
    const tier = dungeonTier(state);
    const nextDungeon = DUNGEONS.find(d => !dungeonUnlocked(state, d));
    const uniques = DUNGEONS.map(base => {
        const d = dungeonNow(state, base);
        const u = uniqueAt(d.unique, tier);
        const found = foundUnique(state, d.unique, tier);
        const known = found || dungeonUnlocked(state, d);
        if (!known && base !== nextDungeon) return '';
        return `<div class="pet-card ${found ? 'found' : ''}"><span class="pet-icon">${sprite(`uniq/${d.unique}`, { scale: 1.5, cls: found ? '' : 'silhouette', fallback: found ? '🌟' : '❔' })}</span><div><b style="color:#f97316">${known ? esc(u.name) : 'Unknown unique'}</b><div class="muted small">${esc(d.name)} · ${known ? `${state.dungeons[d.id].fragments}/${FRAGMENTS_PER_UNIQUE} fragments${found ? ' · found' : ''}` : `opens at stage ${d.unlockStage}`}</div></div></div>`;
    }).join('');

    return `<section class="glass-panel ${painted('forest', 'center 45%')}">
        <div class="panel-header"><h2>Pets</h2><span class="muted small">${PETS.filter(p => state.pets[p.id]).length}/${PETS.length} · rare finds while training, kept forever</span></div>
        <div class="pet-grid">${pets}</div>
    </section>
    ${bossPets ? `<section class="glass-panel ${painted('dungeon', 'center 45%')}">
        <div class="panel-header"><h2>Dungeon companions</h2><span class="muted small">A small one of each boss, for looks only</span></div>
        <div class="pet-grid">${bossPets}</div>
    </section>` : ''}
    <section class="glass-panel ${painted('vault', 'center 40%')}">
        <div class="panel-header"><h2>Unique items</h2><span class="muted small">Assembled from dungeon fragments, or found in a chest; each is a record once found</span></div>
        <div class="pet-grid">${uniques}</div>
    </section>
    ${renderCodex(state)}`;
}

/** The gear codex: every kind of gear at every tier, a silhouette until one has been found or made. */
function renderCodex(state) {
    const tiers = GEAR_TIERS;
    const rows = CODEX_TYPES.map(type => {
        const jewel = CRAFTING_TYPES.includes(type);
        const cells = tiers.map(t => {
            const found = !!state.codex[`${type}/${t.tier}`];
            const name = `${jewel ? t.jewel : t.name} ${TYPE_NAMES[type] || type}`;
            return `<span class="codex-cell${found ? ' found' : ''}" title="${found ? esc(name) : `Tier ${t.tier} · not found yet`}">${sprite(`item/${type}/${t.tier}`, { scale: 1, cls: found ? '' : 'silhouette', fallback: '?' })}</span>`;
        }).join('');
        return `<div class="codex-row"><span class="codex-type">${esc(TYPE_NAMES[type] || type)}</span>${cells}</div>`;
    }).join('');
    const found = Object.keys(state.codex).length;
    return `<section class="glass-panel ${painted('armory', 'center 45%')}">
        <div class="panel-header"><h2>Gear codex</h2><span class="muted small">${found}/${CODEX_SIZE} · every kind at every tier, found or made</span></div>
        <div class="codex-grid">${rows}</div>
    </section>`;
}

// ---------- settings / clan ----------

/**
 * The looks in Settings: a portrait of each the hero can wear, the worn one lit, and the next earned
 * look as a silhouette (its medal named on hover or a tap): a ladder shows its next rung only.
 */
/**
 * The cloaks in Settings, once a skill cape is earned: the rank's cloak and each cape earned, the worn
 * one lit, and the next cape (the skill nearest 99) as a silhouette.
 */
function capePicks(state) {
    // skill capes, festival cloaks bought, and the clan's cloak (data/clanhall.js)
    const earned = [...capesEarned(state), ...festivalCloaksOwned(state), ...(capeEarned(state, CLAN_CLOAK.skill) ? [CLAN_CLOAK] : [])];
    // the Unsung's crown (data/endboss.js), in the helm's place: on or off, whatever cape he wears
    const crown = unsungFalls(state) ? `<button class="cape-pick crown-pick${state.hero.crown ? ' on' : ''}" onclick="FI.setCrown(${!state.hero.crown})" aria-label="The crown of the Cradle" aria-pressed="${!!state.hero.crown}" title="The crown of the Cradle, worn in your helm's place">${sprite('crown', { scale: 2 })}</button>` : '';
    if (!earned.length) return crown ? `<div class="cape-picks" role="group" aria-label="Your hero's crown">${crown}</div>` : '';
    const worn = capeWorn(state)?.skill || '';
    const rank = rankFor(state.prestige?.count || 0);
    const pick = (skill, key, name, tip, trim = false) => `<button class="cape-pick${worn === skill ? ' on' : ''}" onclick="FI.setHeroCape('${skill}')" aria-label="${esc(name)}" aria-pressed="${worn === skill}" title="${esc(tip)}">${trim ? `<span class="cape-trim">${sprite(key, { scale: 2 })}${sprite('hero/capes/trim', { scale: 2 })}</span>` : sprite(key, { scale: 2 })}</button>`;
    const picks = [pick('', `hero/cloaks/${rank.cloak}`, `${rank.name}'s cloak`, `The ${rank.cloak} cloak of a ${rank.name}`)];
    for (const c of earned) picks.push(c === CLAN_CLOAK ? pick(c.skill, clanCloakKey(state.clanHall?.colour), c.name, "Your clan's cloak, in its banner's colour")
        : c.event ? pick(c.skill, `hero/capes/${c.skill}`, c.name, `${c.name}, from its weekend event`)
        : pick(c.skill, `hero/capes/${c.skill}`, `${SKILLS[c.skill].name} cape`, `${SKILLS[c.skill].name} cape: ${c.perk}. ${capeTrimmed(state, c.skill) ? 'Trimmed in gold: trained to its very end' : `Trimmed in gold at ${fmt(TRIM_XP)} XP (${pct((state.skills[c.skill].xp || 0) / TRIM_XP)} of the way)`}`, capeTrimmed(state, c.skill)));
    const next = CAPES.filter(c => !capeEarned(state, c.skill)).sort((a, b) => state.skills[b.skill].xp - state.skills[a.skill].xp)[0];
    if (next) picks.push(`<span class="cape-pick locked" title="${esc(`${SKILLS[next.skill].name} cape, at level 99 in ${SKILLS[next.skill].name}: ${next.perk}`)}">${sprite(`hero/capes/${next.skill}`, { scale: 2, cls: 'silhouette' })}</span>`);
    return `<div class="cape-picks" role="group" aria-label="Your hero's cloak">${picks.join('')}${crown}</div>`;
}

/**
 * Where the hero's portrait stands, in Settings once he knows a land (data/bestiary.js landKnown): the meadow and each land known,
 * the one in force lit, and the land nearest to it as a dim one with its stars (the next rung only).
 */
function landPicks(state) {
    const kills = state.stats.killsByMonster;
    const known = landsKnown(kills);
    if (!known.length) return '';
    const now = state.hero?.land || '';
    const starsIn = g => g.monsters.reduce((n, m) => n + starsFor(kills[m.name] || 0), 0);
    const pick = (id, name, art) => `<button class="land-pick${now === id ? ' on' : ''}" onclick="FI.setHeroLand('${id}')" aria-label="${esc(name)}" aria-pressed="${now === id}" title="${esc(name)}" style="${paintStyle(art, 'center 70%')}"></button>`;
    const next = BESTIARY.filter(g => !landKnown(kills, g.id) && starsIn(g) > 0).sort((a, b) => starsIn(b) / b.monsters.length - starsIn(a) / a.monsters.length)[0];
    return `<div class="land-picks" role="group" aria-label="Where your hero's portrait stands">${pick('', 'The meadow he began in', 'meadow')}${known.filter(g => g.id !== 'meadow').map(g => pick(g.id, g.name, placeArt(g.id))).join('')}${next
        ? `<span class="land-pick locked" style="${paintStyle(placeArt(next.id), 'center 70%')}" title="${esc(`${next.name}: every kind there at three stars (${starsIn(next)} of ${next.monsters.length * KILL_STARS.length} in the bestiary)`)}"></span>` : ''}</div>`;
}

function lookPicks(state) {
    const worn = state.hero?.look || LOOKS[0].id;
    // each look as itself, without the gear worn over it (a helmet would hide the hair that tells them apart)
    const dressed = (id, cls = '') => heroSprite({ ...state, equipped: {}, hero: { ...state.hero, look: id, crown: false } }, { scale: 3, cls });
    const open = LOOKS.filter(l => lookOpen(state, l)).map((l, i) => {
        const on = worn === l.id;
        return `<button class="look-pick${on ? ' on' : ''}" onclick="FI.setHeroLook('${l.id}')" aria-label="${esc(l.name || `Look ${i + 1}`)}" aria-pressed="${on}">${dressed(l.id)}</button>`;
    });
    const next = LOOKS.find(l => !lookOpen(state, l) && !achievementById(l.medal)?.secret);   // a secret medal's look stays a surprise
    const medal = next && achievementById(next.medal);
    if (medal) open.push(`<span class="look-pick locked" title="${esc(`A look earned with the medal ${medal.name}: ${medal.desc}`)}">${dressed(next.id, 'silhouette')}</span>`);
    return open.join('');
}

export function renderSettings(game, ui, cloud) {
    const state = game.state;
    const played = duration(state.meta.playtimeMs);
    const signedIn = !!cloud?.loggedIn;
    return `<div class="two-col">
        <section class="glass-panel ${painted('study', 'left 45%')}">
            <div class="panel-header"><h2>Account</h2><span class="muted small">${signedIn ? `Signed in as ${esc(cloud.username || '')}` : 'Guest'}</span></div>
            <p class="muted small">${signedIn ? 'Your game is kept on the server, and any device you sign in on plays it.' : 'This game is kept in this browser only. An account plays a game of its own, kept on the server for any device.'}</p>
            ${signedIn && cloud.flaggedUntil > Date.now() ? `<p class="warn small flag-line">Flagged until ${esc(new Date(cloud.flaggedUntil).toLocaleDateString(undefined, { day: 'numeric', month: 'long' }))}: a save showed numbers the game's check doesn't allow. ${aboutButton('flagged')}</p>` : ''}
            ${signedIn ? `<div class="btn-row"><button class="mini-btn" onclick="FI.cloudSaveNow()">Save now</button><button class="mini-btn danger" onclick="FI.logout()">Log out</button><button class="mini-btn" onclick="FI.signOutEverywhere()">Sign out everywhere</button></div>` : `<div class="btn-row"><button class="prestige-btn" onclick="FI.openAuth()">Log in / register</button></div>`}
            <div class="muted small" id="cloud-status">${esc(ui.cloudStatus || '')}</div>
            ${signedIn ? '<div class="btn-row"><button class="mini-btn danger" onclick="FI.openDeleteAccount()">Delete my account</button></div>' : ''}
        </section>
        <section class="glass-panel ${painted('study', 'right 45%')}">
            <div class="panel-header"><h2>Your save</h2><span class="muted small">Played ${played}</span></div>
            <div class="btn-row"><button class="mini-btn danger" onclick="FI.hardReset()">Hard reset (wipe save)</button></div>
            ${signedIn ? '' : renderBackups()}
        </section>
    </div>
    ${DISCORD_INVITE ? `<section class="glass-panel ${painted('study', 'left 70%')}">
        <div class="panel-header"><h2>The beta</h2><span class="muted small">Tell us anything</span></div>
        <p class="muted small">Fantasy Idle is in beta. What's fun, what's confusing, what's too slow, any bug: every word helps.</p>
        <div class="btn-row"><a class="btn-link prestige-btn" href="${esc(DISCORD_INVITE)}" target="_blank" rel="noopener">Join the Discord</a><a class="btn-link" href="${esc(WIKI_URL)}" target="_blank" rel="noopener">Read the wiki</a></div>
        ${CONTACT_EMAIL ? `<p class="muted small contact-line">Or write to us: <a href="mailto:${esc(CONTACT_EMAIL)}" target="_blank" rel="noopener">${esc(CONTACT_EMAIL)}</a></p>` : ''}
    </section>` : ''}
    <section class="glass-panel ${painted('study', 'center 70%')}">
        <div class="panel-header"><h2>Options ${aboutButton('accessibility')}</h2></div>
        <label class="hero-name-field">Your hero's name <input id="hero-name" class="text-input" maxlength="${HERO_NAME_MAX}" placeholder="You" value="${esc(state.hero?.name || '')}" onchange="FI.setHeroName(this.value)" autocomplete="off" spellcheck="false"></label>
        <div class="look-picks" role="group" aria-label="Your hero's look">${lookPicks(state)}</div>
        ${capePicks(state)}
        ${landPicks(state)}
        <div class="opt-groups">${optionGroups(game, ui)}</div>
        <p class="muted small">${VERSION ? `Game version ${esc(VERSION)} · save` : 'Save'} version ${state.version}</p>
    </section>
    ${madeWith()}`;
}

// Settings' options, in groups: a row for each thing the player has met, the rules behind the "?".
const optSwitch = (label, onchange, on, attrs = '') => `<label class="toggle"${attrs}><input type="checkbox" onchange="${onchange}" ${on ? 'checked' : ''}> ${label}</label>`;
/** A choice of a few, in words: a row of buttons, the one in force marked. `onpick` is the handler's start: FI.setOption('blows', */
const optChoice = (label, options, current, onpick) => `<div class="opt-choice"><span class="opt-label">${label}</span><div class="seg opt-seg" role="group" aria-label="${label}">${options
    .map(([id, text]) => `<button class="seg-btn${id === current ? ' on' : ''}" onclick="${onpick}'${id}')" aria-pressed="${id === current}">${text}</button>`).join('')}</div></div>`;
const optGroup = (name, rows) => `<fieldset class="opt-group"><legend>${name}</legend>${rows.filter(Boolean).join('')}</fieldset>`;
/** One switch per effect, folded under Reduce motion (which stills them all, so it hides them), each once it has been met. */
function effectSwitches(state, ui) {
    const met = EFFECTS.filter(e => seen(state, e.met));
    if (!met.length) return '';
    return `<details class="drawer opt-drawer" ${ui?.open?.effects ? 'open' : ''} ontoggle="FI.setOpen('effects', this.open)"><summary>Effects</summary>
        ${met.map(e => optSwitch(esc(e.name), `FI.setEffect('${e.id}', this.checked)`, effectOn(state.settings, e.id))).join('')}</details>`;
}
function optionGroups(game, ui) {
    const state = game.state;
    const s = state.settings;
    const soundOn = s.sound !== false;
    return [
        optGroup('Sound', [
            optSwitch('Sound', "FI.setSetting('sound', this.checked)", soundOn),
            soundOn ? `<label class="volume-row">${ICON_SOUND_ON}<input type="range" id="volume-sounds" min="0" max="1" step="0.05" value="${Number(s.volume ?? 1).toFixed(2)}" aria-label="Volume" title="The game's sounds" oninput="FI.setVolume(this.value)" onchange="FI.setVolume(this.value, true)"></label>` : '',
            soundOn && MUSIC_READY ? `<label class="volume-row">${ICON_MUSIC}<input type="range" id="volume-music" min="0" max="1" step="0.05" value="${musicVolume(s, ui?.littleData).toFixed(2)}" aria-label="Music volume" title="Music" oninput="FI.setMusic(this.value)" onchange="FI.setMusic(this.value, true)"></label>` : '',
            ui?.canVibrate ? optSwitch('Vibration', "FI.setOption('vibration', this.checked)", vibrationOn(s)) : '',
            seen(state, 'fx_coins') && (soundOn || (ui?.canVibrate && vibrationOn(s)))
                ? optChoice('Blows heard', [['all', 'Every hit'], ['big', 'Crits and kills']], s.blows === 'big' ? 'big' : 'all', "FI.setOption('blows', ") : '',
            seen(state, 'minigames') ? optSwitch('Chime when a mini-game chance appears', "FI.setSetting('minigameChime', this.checked)", s.minigameChime !== false) : ''
        ]),
        optGroup('Motion and battery', [
            optSwitch('Reduce motion', "FI.setSetting('reducedMotion', this.checked)", s.reducedMotion),
            s.reducedMotion || ui?.systemStill ? '' : effectSwitches(state, ui),
            optSwitch('Battery saver', 'FI.setSaver(this.checked)', ui?.saver, ' title="On this device only: after half a minute untouched, the game draws less"')
        ]),
        optGroup('Reading', [
            optChoice('Text size', TEXT_SIZES.map(n => [n, `${n}%`]), ui?.textSize ?? 100, 'FI.setTextSize('),
            seen(state, 'big_numbers') ? optChoice('Big numbers', NOTATIONS, s.numberFormat, "FI.setOption('numberFormat', ") : ''
        ]),
        optGroup('Keys and log', [
            optSwitch(`Keyboard shortcuts: Space strikes${seen(state, 'world_map') ? ', M opens the map' : ''}`, 'FI.setShortcuts(this.checked)', ui?.shortcuts !== false, ' title="On this device only"'),
            // (R37: once the player has struck)
            (state.stats.strikes || 0) > 0 ? optSwitch('Hold to strike: keep pressing the monster, or Space', 'FI.setHoldStrike(this.checked)', !!ui?.holdStrike, ' title="On this device only: a held press strikes as often as clicking could"') : '',
            optSwitch('Keep a playtest log', 'FI.setPlaytestLog(this.checked)', s.playtestLog, ` title="A timeline of what happens in play, kept on this device, to send to the game's maker if you like"`),
            s.playtestLog ? `<div class="playtest-row"><span class="muted small">${fmt((state.playtest || []).length)} moments noted</span><button class="mini-btn" onclick="FI.exportPlaytest()">Export the log</button></div>` : '',
            s.devUnlockAll ? optSwitch('Developer mode: unlock every tab and mini-game', "FI.setSetting('devUnlockAll', this.checked)", true) : ''
        ])
    ].join('');
}

// How the game was made, said in full at the foot of Settings (P-020 in the research loop: a disclosure that
// understates draws anger). PAINTINGS counts the files under assets/paint/ (a test keeps it true); assets/CREDITS.md
// names every source.
export const PAINTINGS = 162;
function madeWith() {
    return `<section class="glass-panel made-with ${painted('study', 'center 85%')}">
        <div class="panel-header"><h2>How it was made</h2></div>
        <ul class="made-list small">
            <li>The ${PAINTINGS} paintings were made with Google Gemini, an AI, then cut, cropped and scaled by script; one was retouched by hand.</li>
            <li>The pixel sprites are tiles from Dungeon Crawl Stone Soup, drawn by its artists and free for anyone to use (CC0). The ores, bars, logs, fish, crops and a few other pictures are drawn by the game's code in the same style.</li>
            ${MUSIC_READY ? `<li>The music is <a href="${esc(ALBUM_URL)}" target="_blank" rel="noopener">an album</a> made for the game with Taksym, its owner's own music project, by an AI (Google's Lyria).</li>
            <li>The other sounds are made by the game's code as you play.</li>` : `<li>The sounds are made by the game's code as you play. There are no recordings.</li>`}
            <li>The game's code and its words were written with an AI, Claude.</li>
            <li>The type is Cinzel and Outfit, under the SIL Open Font License.</li>
        </ul>
    </section>`;
}

function renderBackups() {
    const backups = listBackups();
    if (!backups.length) return '<p class="muted small">Backups appear here every 10 minutes, on load and before each prestige you make.</p>';
    return `<h3 class="section-title">Backups</h3><div class="backup-list">${backups.map(b => `<div class="backup-row">
        <div><b>${esc(b.label || b.slot)}</b><div class="muted small">${new Date(b.at).toLocaleString()} · best stage ${b.summary?.bestStage ?? '?'} · ${duration(b.summary?.playtimeMs || 0)} played</div></div>
        <button class="mini-btn" onclick="FI.restoreBackup('${b.slot}')">Restore</button>
    </div>`).join('')}</div>`;
}

export function renderClan(game, ui, cloud) {
    const social = ui.social || {};
    const form = social.form || { name: '', tag: '', description: '', lookingFor: '', search: '' };
    if (!cloud?.loggedIn) {
        // before signing in: what a clan is, in three pictures (the rules are behind the "?")
        const tile = (art, name, line) => `<div class="clan-tile"><span class="clan-tile-art">${art}</span><b>${name}</b><span class="muted small">${line}</span></div>`;
        return `${banner('clan', { extra: `<button class="prestige-btn" onclick="FI.openAuth()">Sign in to join a clan</button>` })}
        <section class="glass-panel ${painted('clanhall', 'center 40%')}">
            <div class="clan-tiles">
                ${tile(sprite('mon/Elder Dragon', { scale: 3, fallback: '🐉' }), 'A boss each week', 'fought by the whole clan')}
                ${tile(heroSprite(game.state, { scale: 3 }), 'Three attacks a day', 'by your saved hero')}
                ${tile(sprite('item/Shield/4', { scale: 3, fallback: '🛡️' }), 'A banner for all', 'stronger until the week ends')}
            </div>
        </section>`;
    }
    if (cloud.available === false) {
        return `${banner('clan')}<section class="glass-panel ${painted('clanhall')}"><p class="warn">The clan server can't be reached just now.</p><div class="btn-row"><button class="mini-btn" onclick="FI.refreshSocial()">Try again</button></div></section>`;
    }
    const status = social.error ? `<p class="warn small">${esc(social.error)}</p>` : social.loading && !social.loaded ? '<p class="muted small">Loading…</p>' : '';
    const rewards = (social.rewards || []).length
        ? `<div class="info-strip lit">${sprite('crate', { scale: 0.5, cls: 'soft res-spr' })} ${social.rewards.length} clan reward${social.rewards.length > 1 ? 's' : ''} waiting: ${social.rewards.map(r => esc(r.text || r.kind)).join(' · ')}
            <div class="btn-row"><button class="prestige-btn" onclick="FI.claimRewards()">Claim</button></div></div>`
        : '';
    const discord = DISCORD_INVITE ? `<a class="btn-link mini-btn" href="${esc(DISCORD_INVITE)}" target="_blank" rel="noopener">Clan chat on Discord</a>` : '';
    let body = '';
    // the first look at the server: not the forms to find or start a clan, which a member saw for a moment
    if (!social.loaded && !social.error) body = `<section class="glass-panel ${painted('clanhall', 'center 40%')}"><p class="muted small">Loading your clan…</p></section>`;
    else if (!social.clan) {
        const rows = (social.clans || []).map(c => `<tr><td class="wrap">${crownMark(wornCrown(c))}<b>${esc(c.name)}</b> <span class="muted">[${esc(c.tag)}]</span>${Number(c.level) > 0 ? ` <span class="hall-chip clan-level" title="The clan's level: its hall's room levels added up${c.stage > 0 && HALL_STAGES[c.stage] ? `; its hall is a ${esc(HALL_STAGES[c.stage].name)}` : ''}">Lv ${fmt(Number(c.level))}${c.stage > 0 && HALL_STAGES[c.stage] ? ` · ${esc(HALL_STAGES[c.stage].name)}` : ''}</span>` : c.stage > 0 && HALL_STAGES[c.stage] ? ` <span class="hall-chip" title="Its hall">${esc(HALL_STAGES[c.stage].name)}</span>` : ''}<div class="muted small">${esc(c.description || '')}${c.lookingFor ? ` · looking for: ${esc(c.lookingFor)}` : ''}</div>${CONTACT_EMAIL || DISCORD_INVITE ? `<a class="clan-report small" href="${esc(clanReportHref(c))}" target="_blank" rel="noopener" aria-label="${esc(`Report ${c.name} to the team`)}"${CONTACT_EMAIL ? '' : ` title="Report this clan on the game's Discord: say its name and tag, and what is wrong."`}>Report</a>` : ''}</td>
            <td>${Number(c.members)}/${Number(social.maxMembers || 20)}${c.active !== undefined ? `<div class="muted small" title="Members who played this past week">${Number(c.active) || 0} this week</div>` : ''}</td><td><button class="mini-btn" onclick="FI.joinClan(${Number(c.id)})" ${c.members >= (social.maxMembers || 20) ? 'disabled' : ''}>Join</button></td></tr>`).join('');
        body = `<div class="two-col">
            <section class="glass-panel ${painted('clanhall', 'left 50%')}"><div class="panel-header"><h2>Find a clan</h2></div>
                <div class="btn-row"><input id="clan-search" class="text-input" placeholder="Name or tag" value="${esc(form.search)}" oninput="FI.clanForm('search', this.value)" onkeydown="if (event.key === 'Enter') FI.searchClans()" aria-label="Search clans">
                <button class="mini-btn" onclick="FI.searchClans()">Search</button></div>
                ${rows ? `<div class="table-wrap"><table class="data-table"><thead><tr><th>Clan</th><th>Members</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>` : '<p class="muted small">No clans found — start one.</p>'}
            </section>
            <section class="glass-panel ${painted('clanhall', 'right 50%')}"><div class="panel-header"><h2>Start a clan</h2></div>
                <label class="small">Name <input id="clan-name" class="text-input" maxlength="32" placeholder="Iron Wolves" value="${esc(form.name)}" oninput="FI.clanForm('name', this.value)"></label>
                <label class="small">Tag <input id="clan-tag" class="text-input" maxlength="5" placeholder="IWF" value="${esc(form.tag)}" oninput="FI.clanForm('tag', this.value)"></label>
                <label class="small">Description <input id="clan-desc" class="text-input" maxlength="200" placeholder="Casual, EU evenings" value="${esc(form.description)}" oninput="FI.clanForm('description', this.value)"></label>
                <label class="small">Looking for <input id="clan-looking" class="text-input" maxlength="100" placeholder="Anyone past stage 50" value="${esc(form.lookingFor)}" oninput="FI.clanForm('lookingFor', this.value)"></label>
                ${CLAN_WORDS_LINE()}
                <div class="btn-row"><button class="prestige-btn" onclick="FI.createClan()">Create clan</button></div>
            </section>
        </div>`;
    } else {
        const c = social.clan;
        const boss = social.boss;
        const pct = boss ? Math.max(0, boss.hp / Math.max(1, boss.maxHp) * 100) : 0;
        // each member's share of the week's damage (data/social.js CLAN_POWER: an attack counts the fight and the hero's depth)
        const share = r => (Number.isFinite(r.share) ? (r.share > 0 && r.share < 0.01 ? '<1%' : `${Math.round(r.share * 100)}%`) : fmt(Number(r.damage) || 0));
        const board = (social.board || []).map((r, i) => `<tr class="${r.you ? 'you-row' : ''}"><td>${i + 1}</td><td>${esc(r.username)}</td><td>${share(r)}</td><td>${Number(r.attacks) || 0}</td></tr>`).join('');
        const canKick = !!c.isOwner;
        // (and what each gave the hall: in all, and this week on hover)
        const built = m => { const b = m.built || {}; return Number(b.total) > 0 ? `<span title="${esc(`${workTime(Number(b.week) || 0)} this week`)}">${workTime(Number(b.total))}</span>` : '<span class="muted">·</span>'; };
        // (and when each of the others last played, in whole days)
        const lastSeen = m => (!m.you && Number.isFinite(m.seenDays) ? `<div class="muted small member-seen">${esc(seenWords(m.seenDays))}</div>` : '');
        const members = (social.members || []).map(m => `<tr class="${m.you ? 'you-row' : ''}"><td>${m.owner ? `${sprite('crown', { scale: 0.5, cls: 'soft res-spr', title: 'Leader' })} ` : ''}${esc(m.username)}${canKick && !m.you ? ` <button class="mini-btn danger" data-username="${esc(m.username)}" onclick="FI.kickMember(this.dataset.username)" aria-label="Remove ${esc(m.username)} from the clan">Remove</button>` : ''}${lastSeen(m)}</td><td>${fmt(Number(m.bestStage) || 0)}</td><td>${fmt(Number(m.totalLevel) || 0)}</td><td>${built(m)}</td></tr>`).join('');
        body = `<section class="glass-panel ${painted('clanhall', 'center 40%')}">
            <div class="panel-header"><div class="clan-head"><h2>${DEF_ICON} ${esc(c.name)} <span class="muted">[${esc(c.tag)}]</span>${crownMark(wornCrown(c))}${social.hall && hallLevels(social.hall.rooms) > 0 ? ` <span class="hall-chip clan-level" title="The clan's level: its hall's room levels added up">Lv ${fmt(hallLevels(social.hall.rooms))}</span>` : ''}</h2><div class="muted small">${esc(c.description || '')}${c.lookingFor ? ` · looking for: ${esc(c.lookingFor)}` : ''}</div></div>
                <div class="btn-row">${discord}${c.isOwner ? '<button class="mini-btn" onclick="FI.openClanWords()">Edit words</button>' : ''}<button class="mini-btn danger" onclick="FI.leaveClan()">Leave clan</button></div></div>
            ${boss ? clanBossPanel(game, social, boss, pct) : ''}
            ${boss ? endlessPanel(game, social) : ''}
            ${boss && seen(game.state, 'potions') ? potionPicker(game, 'combat', 'clan-potion') : ''}
            ${clanStandings(social)}
            ${clanQuestsPanel(social)}
            ${clanLifePanel(social)}
            <div class="two-col">
                <div><h3 class="section-title">This week's damage</h3>${board ? `<div class="table-wrap"><table class="data-table clan-board"><thead><tr><th>#</th><th>Member</th><th>Share</th><th>Attacks</th></tr></thead><tbody>${board}</tbody></table></div>` : '<p class="muted small">No attacks yet this week.</p>'}</div>
                <div><h3 class="section-title">Members (${(social.members || []).length}/${social.maxMembers || 20})</h3><div class="table-wrap"><table class="data-table clan-members"><thead><tr><th>Member</th><th>Best stage</th><th>Total level</th><th title="Work given to the hall">Hall</th></tr></thead><tbody>${members}</tbody></table></div></div>
            </div>
        </section>
        ${hallPanel(game, social)}`;
    }
    return `${banner('clan', { extra: `<button class="mini-btn" onclick="FI.refreshSocial()">↻ Refresh</button>` })}
        ${status || rewards ? `<section class="glass-panel ${painted('clanhall', 'center 70%')}">${status}${rewards}</section>` : ''}
        ${body}
        ${renderLeaderboard(social, game.state)}`;
}

/**
 * The clan's quests this week (data/clanquests.js, from the server's answer): four cards, each its picture, name and what
 * counts, the clan's bar toward its goal with its thirds as pips (lit as they pay the hall), and the player's own part. What
 * a third pays is said once, under them; the rules are behind the "?".
 */
function clanQuestsPanel(social) {
    const q = social.quests;
    if (!q || !Array.isArray(q.list) || !q.list.length) return '';
    const cards = q.list.map(x => {
        const def = clanQuestById(x.id);
        if (!def) return '';
        const share = x.goal > 0 ? Math.min(1, x.done / x.goal) : 0;
        const pips = Array.from({ length: q.steps }, (_, i) => `<i class="${i < x.paid ? 'on' : ''}"></i>`).join('');
        return `<div class="quest-card${x.paid >= q.steps ? ' done' : ''}">
            <span class="quest-art">${sprite(def.icon, { scale: 1.5, fallback: '📜' })}</span>
            <div class="quest-body"><b class="quest-name">${esc(def.name)}</b><span class="muted small">${fmt(x.done)} / ${fmt(x.goal)} ${esc(def.unit)}</span>
                <span class="quest-bar" role="img" aria-label="${Math.round(share * 100)}% done"><i style="width:${(share * 100).toFixed(1)}%"></i></span>
                <span class="quest-foot"><span class="quest-pips" aria-label="${x.paid} of ${q.steps} thirds paid">${pips}</span>${q.counted ? `<span class="muted small">yours ${fmt(x.mine)}${x.mine >= x.most ? ' (your most)' : ''}</span>` : ''}</span></div>
        </div>`;
    }).join('');
    return `<div class="clan-quests"><h3 class="section-title">This week's quests ${aboutButton('clanquests')} <span class="muted small">${duration(q.endsInMs)} left</span></h3>
        <div class="quest-grid">${cards}</div>
        <p class="muted small quest-note">Each third pays the hall ${workTime(q.stepWork)} of work${q.counted ? '' : '; you count from next week'}.</p></div>`;
}

/** What a moment of the clan's life (data/clanfeed.js) shows: [sprite key, words after the member's name], or null for one unknown. */
function lifeLine(e) {
    const n = Math.floor(Number(e.value)) || 0;
    switch (e.kind) {
        case 'stage': return n >= 100 ? [`mon/${zoneForStage(n).boss}`, `reached stage ${fmt(n)}`] : null;
        case 'skill99': return SKILLS[e.value] ? [capeFor(e.value) ? `hero/capes/${e.value}` : FEATURES[e.value]?.icon || 'crown', `reached 99 ${SKILLS[e.value].name}`] : null;
        case 'pet': { const p = petById(e.value); return p ? [petSprite(p.id), `found ${p.name}`] : null; }
        case 'unique': { const k = parseUniqueKey(e.value); const u = k && uniqueAt(k.id, k.tier); return u ? [`uniq/${k.id}`, `won the ${u.name}`] : null; }
        case 'trial': return n >= 1 ? [FEATURES.trials?.icon || 'crown', `has cleared ${fmt(n)} Trial tier${n === 1 ? '' : 's'}`] : null;
        case 'unsung': return n >= 1 ? ['crown', n === 1 ? 'felled the Unsung' : `felled an ${doorName(n - 1)}`] : null;
        case 'ascension': return n >= 1 ? [FEATURES.ascension?.icon || 'token', n === 1 ? 'Ascended for the first time' : `Ascended: Ascension ${roman(n)}`] : null;
        default: return null;
    }
}

/** How long ago, in its largest unit: just now, 25m, 3h, 2d. */
const agoWords = ms => (ms < 60e3 ? 'just now' : ms < 36e5 ? `${Math.floor(ms / 60e3)}m ago` : ms < 864e5 ? `${Math.floor(ms / 36e5)}h ago` : `${Math.floor(ms / 864e5)}d ago`);

/** The clan's life (R35): its members' latest moments, newest first, a picture and a line each; nothing until there is one. */
function clanLifePanel(social) {
    const rows = (social.life || []).map(e => {
        const line = lifeLine(e);
        return line ? `<li class="${e.you ? 'you-row' : ''}"><span class="ch-art">${sprite(line[0], { scale: 1 })}</span><span class="life-text"><b>${esc(e.username)}</b> ${esc(line[1])}</span><span class="muted small life-when">${esc(agoWords(Math.max(0, Number(e.agoMs) || 0)))}</span></li>` : '';
    }).join('');
    return rows ? `<div class="clan-life"><h3 class="section-title">Clan life</h3><ol class="life-list">${rows}</ol></div>` : '';
}

// ---------- the clan hall (data/clanhall.js) ----------

/** Seconds of work in words: seconds, minutes below an hour, then hours (to a tenth below ten). */
export const workTime = s => (s < 60 ? `${Math.max(0, Math.round(s))} s` : s < 3600 ? `${Math.round(s / 60)} min` : `${s < 36000 ? Math.round(s / 360) / 10 : Math.round(s / 3600)} h`);

/** The clan's banner: a pennant in its colour bearing its emblem. */
function clanFlag(colourId, emblemId, scale = 1.5) {
    return `<span class="clan-flag" style="--flag:${bannerColour(colourId).hex};--fk:${scale}" aria-hidden="true">${sprite(bannerEmblem(emblemId).icon, { scale, fallback: '⚔️' })}</span>`;
}

/** What the bank holds that `room` takes, the most work first. */
const hallGoods = (state, room) => Object.keys(RESOURCES).filter(id => (state.resources[id] || 0) >= 1 && roomTakes(room, id)).sort((a, b) => giftWorth(b) - giftWorth(a));

/** The work this week still holds for the player to give, in seconds. */
const hallWeekLeft = hall => Math.max(0, (Number(hall.weekly) || WEEKLY_SECONDS) - (Number(hall.given?.week) || 0));
/** Time until the week's work comes again (Monday 00:00 UTC), counted down from when the server said it (`at`). */
const hallWeekEnds = hall => Math.max(0, (Number(hall.endsInMs) || 0) - (Date.now() - (Number(hall.at) || Date.now())));

/**
 * The clan's hall: its stage painted (the same clearing, the hall grown on it), the banner (its owner changes it), the six
 * rooms, the week's work left to give, the clan's cloak and the latest gifts. The rules are behind its "?".
 */
function hallPanel(game, social) {
    const hall = social.hall;
    if (!hall) return '';
    const stage = HALL_STAGES[hall.stage] || HALL_STAGES[0];
    const next = HALL_STAGES[(hall.stage || 0) + 1];
    const levels = hallLevels(hall.rooms);
    const flag = social.clan?.isOwner
        ? `<button class="flag-btn" onclick="FI.openBannerPicker()" aria-label="Change the clan's banner" title="Change the banner">${clanFlag(hall.colour, hall.emblem, 2)}</button>`
        : `<span class="flag-btn" title="The clan's banner">${clanFlag(hall.colour, hall.emblem, 2)}</span>`;
    const weekLeft = hallWeekLeft(hall);
    return `<section class="glass-panel hall-panel">
        <div class="hall-scene" style="${paintStyle(stage.art, 'center 58%')}">
            ${hallFolk(social, hall.colour)}
            <div class="hall-title">${flag}<div><h2>The ${esc(stage.name)} ${aboutButton('clanhall')}</h2><span class="small">${levels} room level${levels === 1 ? '' : 's'}${next ? ` · the ${esc(next.name)} at ${next.levels}` : ''}</span></div></div>
            <div class="hall-week" title="${esc(`Each member gives up to ${HALL.weeklyHours} hours of work a week`)}">${glyph('time')} ${weekLeft > 0
                ? `<b>${workTime(weekLeft)}</b> <span class="small">to give this week</span>`
                : `<span class="small">All given this week · more in</span> <b>${duration(hallWeekEnds(hall))}</b>`}</div>
        </div>
        <div class="hall-rooms">${HALL_ROOMS.map(room => hallRoomCard(game.state, hall, room, weekLeft)).join('')}</div>
        ${hallFoot(game.state, hall)}
    </section>`;
}

/**
 * The clan's members standing in its hall (R35, P-038), as each looks (core/power.js heroDoll) and with the pet at his side, the
 * player in the middle: up to 20, those whose look the server has. A small clan stands wider apart, and as big on a phone.
 */
function hallFolk(social, colour) {
    const folk = (social.members || []).filter(m => m.doll && typeof m.doll === 'object').slice(0, 20);
    if (!folk.length) return '';
    const you = folk.findIndex(m => m.you);
    if (you >= 0) folk.splice(Math.floor((folk.length - 1) / 2), 0, ...folk.splice(you, 1));
    return `<div class="hall-folk${folk.length <= 8 ? ' few' : ''}" aria-hidden="true">${folk.map(m => {
        const pet = dollPet(m.doll);
        return `<span class="hall-hero${m.you ? ' you' : ''}" title="${esc(m.username)}">${dollSprite(m.doll, { scale: 2, colour })}${pet ? `<span class="hall-pet">${pet}</span>` : ''}</span>`;
    }).join('')}</div>`;
}

/** A room: its painting and goods, its level as pips, the work to the next level, its bonus, and Give (lit when the bank has some). */
function hallRoomCard(state, hall, room, weekLeft) {
    const work = Number(hall.rooms?.[room.id]) || 0;
    const level = roomLevel(work);
    const done = level >= HALL_LEVELS;
    const from = level ? LEVEL_AT[level - 1] : 0;
    const to = LEVEL_AT[Math.min(level, HALL_LEVELS - 1)];
    const share = done ? 1 : Math.max(0, Math.min(1, (work - from) / (to - from)));
    const pips = Array.from({ length: HALL_LEVELS }, (_, i) => `<i class="${i < level ? 'on' : ''}"></i>`).join('');
    const goods = hallGoods(state, room);
    const ready = !done && goods.length > 0 && weekLeft >= giftWorth(goods[goods.length - 1]);
    // its builders: who gave it most (on hover)
    const builders = (hall.builders?.[room.id] || []).map(b => `${b.username} ${workTime(Number(b.work) || 0)}`).join(', ');
    return `<div class="hall-room${done ? ' done' : ''}"${builders ? ` title="${esc(`Built most by ${builders}`)}"` : ''}>
        <div class="hall-room-art" style="${paintStyle(room.art, 'center 55%')}">${sprite(room.icon, { scale: 2 })}<span class="hall-pips" title="Level ${level} of ${HALL_LEVELS}">${pips}</span></div>
        <div class="hall-room-body">
            <div class="hall-room-name"><b>${esc(room.name)}</b><span class="muted small">${done ? 'built' : `${work > from ? workTime(work - from) : '0'} / ${workTime(to - from)}`}</span></div>
            <div class="hall-bar"><div class="hall-fill" style="width:${(share * 100).toFixed(1)}%"></div></div>
            <div class="hall-room-foot"><span class="small hall-bonus${level ? '' : ' muted'}">${esc(room.text(Math.max(1, level)))}</span>
                ${done ? '' : `<button class="mini-btn${ready ? ' ready' : ''}" onclick="FI.openHallGive('${room.id}')">Give</button>`}</div>
        </div>
    </div>`;
}

/** The clan's cloak (worn, or how far toward it) and the latest gifts. */
function hallFoot(state, hall) {
    const given = Number(hall.given?.total) || 0;
    const need = HALL.cloakHours * 3600;
    const worn = capeWorn(state)?.skill === CLAN_CLOAK.skill;
    const art = sprite(clanCloakKey(hall.colour), { scale: 1.5, cls: hall.cloak ? '' : 'dim' });
    const cloak = hall.cloak
        ? `<div class="hall-cloak on">${art}<div><b>Clan cloak</b><span class="muted small">${worn ? 'worn' : 'yours'}</span></div>${worn ? '' : `<button class="mini-btn" onclick="FI.setHeroCape('${CLAN_CLOAK.skill}')">Wear it</button>`}</div>`
        : `<div class="hall-cloak">${art}<div><b>Clan cloak</b><span class="muted small">${workTime(Math.min(given, need))} / ${HALL.cloakHours} h given${hall.stage >= CLOAK_STAGE ? '' : ` · the ${esc(HALL_STAGES[CLOAK_STAGE].name)}`}</span></div></div>`;
    const feed = (hall.feed || []).slice(0, 5).filter(g => RESOURCES[g.resource]).map(g => `<li>${resIcon(g.resource)} <b>${fmt(Number(g.qty) || 0)}</b> <span class="muted">${esc(res(g.resource).name)} · ${esc(g.username || '')} · ${esc(hallRoom(g.room)?.name || '')}</span></li>`).join('');
    return `<div class="hall-foot">${cloak}${feed ? `<ul class="hall-feed" aria-label="The latest gifts">${feed}</ul>` : ''}</div>`;
}

/**
 * Giving to a room (FI.openHallGive): what the bank holds that it takes, each with the work it counts, one picked, how
 * many (one to begin with; no more than the bank, the week's work left and the room's last level take: the last of either
 * may go a little over, as the server allows), and what that comes to, on the Give button too. A week given says so.
 */
export function renderHallGive(game, ui) {
    const state = game.state;
    const hall = ui.social?.hall;
    const room = hallRoom(ui.hallGive?.room);
    if (!room || !hall) return '';
    const goods = hallGoods(state, room);
    const pick = goods.includes(ui.hallGive.resource) ? ui.hallGive.resource : goods[0] || null;
    const weekLeft = hallWeekLeft(hall);
    const roomLeft = Math.max(0, ROOM_SECONDS - (Number(hall.rooms?.[room.id]) || 0));
    const worth = pick ? giftWorth(pick) : 0;
    const max = pick ? Math.max(0, Math.min(Math.floor(state.resources[pick] || 0), Math.ceil(weekLeft / worth - 1e-9), Math.ceil(roomLeft / worth))) : 0;
    const qty = Math.max(Math.min(1, max), Math.min(max, Math.floor(Number(ui.hallGive.qty)) || 1));
    const tiles = goods.map(id => `<button class="give-item${id === pick ? ' on' : ''}" onclick="FI.hallGivePick('${id}')" aria-pressed="${id === pick}" title="${esc(`${res(id).name}: ${workTime(giftWorth(id))} of work each`)}">${resIcon(id, { scale: 1.25 })}<span class="pick-qty">${shortQty(state.resources[id] || 0)}</span></button>`).join('');
    const field = `id="give-qty" data-res="${pick}" data-worth="${worth}"`;
    const amount = weekLeft <= 0 ? `<p class="give-done">${glyph('time')} This week's ${HALL.weeklyHours} hours of work are given. More on Monday, in ${duration(hallWeekEnds(hall))}.</p>`
        : pick ? `<div class="give-amount">
            <div class="give-what">${resIcon(pick)} <b>${esc(res(pick).name)}</b> <span class="muted small">${workTime(worth)} of work each</span></div>
            ${max > 1 ? `<input type="range" ${field} min="1" max="${max}" value="${qty}" oninput="FI.hallGiveQty(this.value, this.dataset.worth)" aria-label="How many to give">` : `<input type="hidden" ${field} value="${qty}">`}
            <div class="give-sum"><b id="give-count">${fmt(qty, { short: false })}</b> · <span id="give-work">${workTime(qty * worth)}</span> of work <span class="muted small">· ${workTime(weekLeft)} left this week</span></div>
        </div>` : `<p class="muted">Nothing in your bank for the ${esc(room.name)} yet: it takes ${esc(room.takesText)}.</p>`;
    return `<div class="modal-content narrow about-card hall-give">
        <div class="about-art" style="${paintStyle(room.art, 'center 55%')}" aria-hidden="true">${sprite(room.icon, { scale: 2 })}</div>
        <div class="modal-header">The ${esc(room.name)}</div>
        ${goods.length ? `<div class="give-items" role="group" aria-label="What to give">${tiles}</div>` : ''}
        ${amount}
        <div class="modal-footer"><button class="modal-btn" onclick="FI.closeModal()">Cancel</button><button class="modal-btn btn-confirm" onclick="FI.hallGive()" ${qty > 0 && weekLeft > 0 ? '' : 'disabled'}>Give<span id="give-label">${qty > 0 && weekLeft > 0 ? ` ${fmt(qty, { short: false })} · ${workTime(qty * worth)}` : ''}</span></button></div>
    </div>`;
}

/** The banner picker, for the clan's owner (FI.openBannerPicker): the colours and emblems its hall's stage has. */
export function renderBannerPicker(game, ui) {
    const hall = ui.social?.hall;
    if (!hall) return '';
    const colour = ui.bannerPick?.colour || bannerColour(hall.colour).id;
    const emblem = ui.bannerPick?.emblem || bannerEmblem(hall.emblem).id;
    const open = list => list.filter(x => x.stage <= (hall.stage || 0));
    const next = HALL_STAGES[(hall.stage || 0) + 1];
    const swatches = open(BANNER_COLOURS).map(c => `<button class="swatch${c.id === colour ? ' on' : ''}" style="--swatch:${c.hex}" onclick="FI.bannerPick('colour', '${c.id}')" aria-label="${esc(c.id)}" aria-pressed="${c.id === colour}" title="${esc(c.id)}"></button>`).join('');
    const emblems = open(BANNER_EMBLEMS).map(e => `<button class="emblem-pick${e.id === emblem ? ' on' : ''}" onclick="FI.bannerPick('emblem', '${e.id}')" aria-label="${esc(e.id)}" aria-pressed="${e.id === emblem}" title="${esc(e.id)}">${sprite(e.icon, { scale: 1.5 })}</button>`).join('');
    return `<div class="modal-content narrow about-card banner-picker">
        <div class="modal-header">The clan's banner</div>
        <div class="banner-preview">${clanFlag(colour, emblem, 3)}</div>
        <div class="swatches" role="group" aria-label="Colour">${swatches}</div>
        <div class="emblem-picks" role="group" aria-label="Emblem">${emblems}</div>
        ${next ? `<p class="muted small">More at the ${esc(next.name)}.</p>` : ''}
        <div class="modal-footer"><button class="modal-btn" onclick="FI.closeModal()">Cancel</button><button class="modal-btn btn-confirm" onclick="FI.saveBanner()">Raise it</button></div>
    </div>`;
}

/**
 * The clan's banner on the boss's panel (data/social.js CLAN_BANNER): what the levels felled this week give every
 * member until Monday, and what the next would.
 */
function clanBannerLine(boss, waits = false) {
    const kills = Math.max(0, Math.min(CLAN_BANNER.length - 1, Number(boss.kills) || 0));
    const now = CLAN_BANNER[kills];
    const next = CLAN_BANNER[kills + 1];
    const shield = sprite('item/Shield/4', { scale: 0.5, cls: 'soft res-spr' });
    const what = 'attack, defence and health for everyone in the clan until the week ends';
    return `<div class="clan-banner-line small" title="${esc(`The clan banner: ${what}`)}">${shield} ${kills
        ? `Clan banner <b>×${now}</b>${waits ? ' · yours from Monday' : next ? ` · level ${kills + 1} brings ×${next}` : ' · the most it goes'}`
        : `Fell it for a clan banner of <b>×${next}</b>: ${what}`}</div>`;   // (waits: joined an older clan this week, the server's P-015)
}

/**
 * The week's clan boss (data/social.js clanBossFor): its portrait and health, the fight button (a clan
 * attack is a short fight on screen, systems/clanfight.js) and the attacks waiting as pips. The rules
 * are behind the Clan's "?".
 */
function clanBossPanel(game, social, boss, pct) {
    const look = clanBossFor(boss.week);
    const waiting = Math.max(0, Number(social.attacksLeft) || 0);
    const bank = Math.max(waiting, Number(social.attackBank) || 6);
    const fighting = game.state.combat.mode === 'clan';
    const titanFight = ['titan', 'unsung'].includes(game.state.combat.mode);   // refused meanwhile (systems/clanfight.js)
    const pending = !!game.state.clanResult;
    const pips = Array.from({ length: bank }, (_, i) => `<i class="clan-pip${i < waiting ? ' on' : ''}"></i>`).join('');
    const ready = waiting > 0 && !boss.killed && !social.attacking && !fighting && !titanFight && !pending;
    // the server's times, as of when they came (social.bossAt), counted down to now between refreshes
    const since = Math.max(0, Date.now() - (Number(social.bossAt) || Date.now()));
    const endsMs = Math.max(0, (Number(boss.endsInMs) || 0) - since);
    const dayEndMs = boss.nextInMs > 0 ? Math.max(0, boss.nextInMs - since) : 86400000 - (Date.now() % 86400000);
    // felled: back at midnight UTC as the next level, or (on the week's last day) a new boss on Monday
    const lastDay = !(boss.nextInMs > 0) || boss.nextInMs >= boss.endsInMs;
    const comes = lastDay ? `A new boss in ${duration(endsMs)}` : `Level ${(boss.level || 1) + 1} in ${duration(dayEndMs)}`;
    // attacks come at midnight UTC, `perDay` of them up to the bank: when, always (a full bank's would be lost)
    const perDay = Number(social.attacksPerDay) || 3;
    const refill = `<span class="clan-refill" title="${perDay} attacks come each day at midnight UTC, up to ${bank} waiting">${glyph('time')} ${waiting < bank ? `+${Math.min(perDay, bank - waiting)} in` : 'Full · refill in'} ${duration(dayEndMs)}</span>`;
    return `<div class="clan-boss${ready ? ' ready' : ''}">
        <span class="clan-boss-face">${sprite(`mon/${look.name}`, { scale: 2, cls: boss.killed ? 'soft silhouette' : 'soft', fallback: '🐉' })}</span>
        <div class="clan-boss-text">
            <div><b>${esc(look.name)}</b>${boss.level ? ` <span class="clan-level">Level ${boss.level}</span>` : ''} <span class="muted small">${boss.killed ? `defeated${boss.lastHit ? ` · last hit by ${esc(boss.lastHit)}` : ''}` : `this week's boss · ends in ${duration(endsMs)}`}</span></div>
            ${clanBannerLine(boss, !!social.bannerWaits)}
            <div class="combat-bar"><div class="combat-fill enemy-fill" style="width:${pct}%"></div></div>
            <div class="small">${fmt(boss.hp)} / ${fmt(boss.maxHp)} HP</div>
            <div class="btn-row">${fighting ? '<span class="status-pill fighting">Fighting now</span>'
                : boss.killed && !pending ? `<span class="status-pill clan-next">${glyph('time')} ${comes}</span>`
                : `<button class="prestige-btn" onclick="FI.clanFight()" ${ready ? '' : 'disabled'}>${ATK_ICON} ${pending ? 'Sending…' : waiting > 0 ? 'Fight the boss' : `Attacks in ${duration(dayEndMs)}`}</button>`}
                <span class="clan-attacks" title="${waiting} attack${waiting === 1 ? '' : 's'} waiting: ${perDay} more come each day, up to ${bank}">${pips}</span>${refill}</div>
        </div>
    </div>`;
}

/**
 * A crown for a place in the clans' ranking: gold for the 1st, silver for the 2nd, bronze for the 3rd (style.css), the place
 * in words in a tip a phone opens with a tap (a player read three crowns of a like colour as "everybody 2nd").
 */
const clanCrown = (rank, where) => `<span class="clan-crown rank-${Number(rank) || 0}" ${tipAttrs(['', '1st', '2nd', '3rd'][rank] || `#${rank}`, where)}>${sprite('crown', { scale: 0.5, cls: 'soft res-spr' })}</span>`;

/** The crown a clan wears (api/index.js crownsFor): `crowned`; a server from before the one table sends only `crown`. */
const wornCrown = clan => (clan.crowned !== undefined ? clan.crowned : clan.crown);

/** A crown for a clan in last week's top three: of the one table (data/social.js CLAN_TABLE), or of its division in the weeks before it. */
function crownMark(crown) {
    if (!crown) return '';
    if (!crown.division) return clanCrown(crown.rank, 'of all clans last week');
    const division = CLAN_DIVISIONS.find(d => d.id === crown.division);
    return clanCrown(crown.rank, `in the ${division?.name || crown.division} division last week`);
}

/**
 * The Endless Hydra (data/social.js ENDLESS), the week's ranking: awake at the weekend, two fights for each member who
 * was in the clan when the week began, the deepest counting; asleep, when it wakes. Beside it, the clan's place in the one
 * table (in the weeks before it, in its division: the levels of the week's boss it felled) and its best week. The rules are
 * behind the Clan's "?".
 */
function endlessPanel(game, social) {
    const e = social.endless;
    const standing = social.standing;
    if (!e || !standing) return '';
    const since = Math.max(0, Date.now() - (Number(social.bossAt) || Date.now()));
    const opensMs = Math.max(0, (Number(e.opensInMs) || 0) - since);
    const open = !!e.open || (Number(e.opensInMs) > 0 && opensMs === 0);
    const endsMs = Math.max(0, (Number(e.endsInMs) || 0) - since);
    const left = Math.max(0, Number(e.attacksLeft) || 0);
    const fighting = game.state.combat.mode === 'clan';
    const pending = !!game.state.clanResult;
    const ready = open && e.eligible && left > 0 && !social.attacking && !fighting && !pending && !['titan', 'unsung'].includes(game.state.combat.mode);
    const pips = Array.from({ length: Number(e.attacks) || 2 }, (_, i) => `<i class="clan-pip${i < left ? ' on' : ''}"></i>`).join('');
    const action = !open ? `<span class="status-pill clan-next">${glyph('time')} Wakes in ${duration(opensMs)}</span>`
        : !e.eligible ? '<span class="muted small">Counts members who were in the clan when the week began: next week, you are</span>'
        : fighting ? '<span class="status-pill fighting">Fighting now</span>'
        : `<button class="prestige-btn" onclick="FI.clanFight(true)" ${ready ? '' : 'disabled'}>${ATK_ICON} ${pending ? 'Sending…' : left > 0 ? 'Fight the Hydra' : 'Both fights made'}</button>${open && e.eligible ? `<span class="clan-attacks" title="${left} fight${left === 1 ? '' : 's'} left this week: the deepest counts">${pips}</span>` : ''}`;
    const division = CLAN_DIVISIONS.find(d => d.id === standing.division) || CLAN_DIVISIONS[CLAN_DIVISIONS.length - 1];
    const where = standing.table || standing;
    const place = where.rank ? `<b>#${where.rank}</b> of ${where.of}` : 'not ranked yet';
    const record = standing.record > standing.score ? ` · best week ${fmt(standing.record)}` : '';
    return `<div class="clan-boss endless${ready ? ' ready' : ''}">
        <span class="clan-boss-face">${sprite(`mon/${ENDLESS.look}`, { scale: 2, cls: 'soft', fallback: '🐉' })}</span>
        <div class="clan-boss-text">
            <div><b>${esc(ENDLESS.name)}</b> <span class="muted small">${open ? `the week's ranking · until the reset in ${duration(endsMs)}` : "the week's ranking · awake at the weekend"}</span></div>
            <div class="clan-standing small">${standing.table ? '' : `<span class="clan-division div-${esc(division.id)}">${esc(division.name)}</span> `}${place}${standing.score > 0 ? ` · depth <b>${fmt(standing.score)}</b> (${standing.counted} counted)` : ''}${record}${e.best > 0 ? ` · your deepest ${Number(e.best).toFixed(1)}` : ''}</div>
            <div class="btn-row">${action}</div>
        </div>
    </div>`;
}

/**
 * The week's standings (the server's), the player's clan marked: one table with crowns for its top three (data/social.js
 * CLAN_TABLE), or, in a week from before it, each division's clans by the Hydra's depth. Then last week's crowns, as they were given.
 */
function clanStandings(social) {
    const ranking = social.ranking;
    if (!ranking) return '';
    const medal = (rank, where) => (rank <= 3 ? clanCrown(rank, where) : '');
    const row = (c, where) => `<tr class="${c.you ? 'you-row' : ''}"><td>${medal(c.rank, where)}${c.rank}</td><td class="clan-name">${esc(c.name)} <span class="muted">[${esc(c.tag)}]</span></td><td>${Number(c.kills) || 0}</td><td>${fmt(Number(c.score) || 0)}</td></tr>`;
    const crowned = (c, where) => `${medal(c.rank, where)}<span class="${c.you ? 'up' : ''}">${esc(c.name)}</span>`;
    const divisions = (ranking.divisions || []).filter(d => d.clans.length);
    const rows = ranking.table ? ranking.table.map(c => row(c, 'of all clans this week')).join('')
        : divisions.map(d => `<tr class="division-row"><td colspan="4"><span class="clan-division div-${esc(d.id)}">${esc(d.name)}</span></td></tr>`
            + d.clans.map(c => row(c, `in the ${d.name} division this week`)).join('')).join('');
    const last = ranking.last?.table ? (ranking.last.table.length ? `<span class="last-crowns">${ranking.last.table.map(c => crowned(c, 'of all clans last week')).join(' ')}</span>` : '')
        : (ranking.last?.divisions || []).map(d => `<span class="last-crowns"><span class="clan-division div-${esc(d.id)}">${esc(d.name)}</span> ${d.clans.map(c => crowned(c, `in the ${d.name} division last week`)).join(' ')}</span>`).join('');
    return `<h3 class="section-title">This week's ranking</h3>
        ${rows ? `<div class="table-wrap"><table class="data-table clan-ranking"><thead><tr><th>#</th><th>Clan</th><th>Bosses</th><th>Depth</th></tr></thead><tbody>${rows}</tbody></table></div>` : '<p class="muted small">No clan has felled a boss yet this week.</p>'}
        ${last ? `<div class="small muted last-week">Last week: ${last}</div>` : ''}`;
}

const BOARD_METRICS = { bestStage: 'Best stage', totalLevel: 'Total level', titanKills: 'Titans', dungeonClears: 'Dungeon clears', weeklyTrial: "Week's Trial", unsung: UNSUNG.place };
const NO_WEEK = new Set(['weeklyTrial', 'unsung']);   // (one is the week's already, the other is for good)

function renderLeaderboard(social, state) {
    // (the Cradle's, once its door is in sight)
    const metrics = Object.entries(BOARD_METRICS).filter(([id]) => id !== 'unsung' || doorInSight(state));
    const board = social.leaderboard;
    const consent = social.optIn
        ? `<p class="small">You are listed by your username with numbers the server works out from your cloud save. <button class="mini-btn" onclick="FI.setLeaderboardConsent(false)">Leave the leaderboards</button></p>`
        : `<p class="small">Leaderboards are opt-in. Joining lists your <b>username</b> with your best stage, total level, Titans and dungeon clears${doorInSight(state) ? ', and the day you felled the Unsung' : ''} — worked out on the server from your cloud save, never from numbers the game sends. You can leave at any time. <button class="prestige-btn" onclick="FI.setLeaderboardConsent(true)">Join the leaderboards</button></p>`;
    // the week's Trial ranks a run by its share of the player's own best stage (api/index.js): the share, then the stage
    const value = e => (board.metric === 'unsung' ? `${esc(doorName(e.value - 1))}${e.at ? ` <small class="muted">${esc(DAY_MONTH.format(new Date(e.at)))}</small>` : ''}` : Number.isFinite(e.share) ? `${Math.round(e.share * 100)}% <small class="muted">stage ${fmt(e.value)}</small>` : fmt(e.value));
    const shared = board?.entries?.some(e => Number.isFinite(e.share));
    const rows = board ? board.entries.map(e => `<tr class="${e.you ? 'you-row' : ''}"><td>${e.rank}</td><td>${esc(e.username)}</td><td>${value(e)}</td></tr>`).join('') : '';
    return `<section class="glass-panel ${painted('hall', 'center 60%')}">
        <div class="panel-header"><h2>Leaderboards</h2>
            <div class="btn-row">${metrics.map(([id, label]) => `<button class="mini-btn ${social.metric === id ? 'active' : ''}" onclick="FI.boardMetric('${id}')">${esc(label)}</button>`).join('')}
            ${NO_WEEK.has(social.metric) ? '' : `<button class="mini-btn ${social.period === 'week' ? 'active' : ''}" onclick="FI.boardPeriod('${social.period === 'week' ? 'all' : 'week'}')">${social.period === 'week' ? 'This week' : 'All time'}</button>`}</div></div>
        ${consent}
        ${board ? (rows ? `<div class="table-wrap"><table class="data-table"><thead><tr><th>#</th><th>Player</th><th>${shared ? 'Share of best stage' : `${esc(board.label)}${board.period === 'week' ? ' (this week)' : ''}`}</th></tr></thead><tbody>${rows}</tbody></table></div>${board.me && board.me.rank > 50 ? `<p class="small">You: #${board.me.rank} (${value(board.me)})</p>` : ''}` : '<p class="muted small">Nobody on this board yet.</p>') : ''}
    </section>`;
}

export function renderPrestigeModal(game) {
    const p = game.prestigePreview();
    const state = game.state;
    const count = state.prestige.count;
    const rank = rankFor(count + 1);
    const newRank = rank !== rankFor(count);
    const campLevels = Object.values(state.camp).reduce((a, b) => a + b, 0);
    // What stays, as pictures of the things this player has met (each with its name on hover).
    const has = id => isUnlocked(state, id);
    const owned = [...state.inventory, ...Object.values(state.equipped)].filter(Boolean);
    const keep = [
        [tabIcon('mining', 1), 'Every skill and level'],
        owned.length ? [sprite(itemSpriteKey(owned[0]) || 'item/Body/1', { scale: 1 }), 'All your gear, its upgrades and your tools'] : null,
        [resIcon('iron_bar', { scale: 1 }), 'Materials, essence, food and potions'],
        has('achievements') ? [sprite('crown', { scale: 1 }), 'Medals'] : null,
        [sprite('perk/knight', { scale: 1 }), 'Perks and tokens'],
        Object.keys(state.pets || {}).some(id => state.pets[id]) ? [sprite('pet/fang', { scale: 1 }), 'Pets'] : null,
        owned.some(i => i.uniqueId) ? [sprite('uniq/goblin_crown', { scale: 1 }), 'Uniques'] : null,
        has('dungeons') ? [sprite('crate', { scale: 1 }), 'Dungeon clears and fragments'] : null,
        titanUnlocked(state) ? [sprite('titan/0', { scale: 1 }), 'Titans defeated'] : null,
        has('agility') ? [sprite('obstacle/rope_swing', { scale: 1 }), 'The agility course'] : null,
        has('farming') ? [sprite('farm/growing', { scale: 1 }), 'The farm'] : null
    ].filter(Boolean).map(([art, name]) => `<span class="pg-keep-item" role="img" title="${esc(name)}" aria-label="${esc(name)}">${art}</span>`).join('');
    const nextSp = Math.ceil(BALANCE.prestige.fullRunFraction * state.combat.bestStage);
    const trials = activeTrials(state);
    return `<div class="modal-content about-card prestige-modal">
        <div class="about-art" style="${artStyle('prestige')}" aria-hidden="true"></div>
        <div class="modal-header">Prestige</div>
        <div class="modal-body">
            <div class="pg-gain">
                <div class="pg-get"><i class="coin-dot tokens" aria-hidden="true"></i><b>+${fmt(p.tokens)} <span>tokens</span></b><small>${fmt(p.tokensAfter)} in all: +${fmt(Math.round(p.tokensAfter * BASE.tokenAtk * game.derived.records.mult * 100))}% attack and defence${game.derived.records.count ? ` (records ×${fixed(game.derived.records.mult)})` : ''}</small></div>
                ${seen(state, 'legacy') ? `<div class="pg-get legacy"><i class="coin-dot legacy" aria-hidden="true"></i><b>+${pct(BASE.legacyPerPrestige, 1)} <span>Legacy</span></b><small>×${fmt(legacyMult({ prestige: { count: count + 1 } }))} attack, defence and health from ${fmt(count + 1)} prestiges, for good</small></div>` : ''}
                ${p.skillPoints > 0 ? `<div class="pg-get sp"><i class="coin-dot sp" aria-hidden="true"></i><b>+${p.skillPoints} <span>skill point${p.skillPoints === 1 ? '' : 's'}</span></b><small>for perks that last forever</small></div>` : ''}
                ${newRank ? `<div class="pg-rank">${heroSprite({ ...state, prestige: { ...state.prestige, count: count + 1 }, hero: { ...state.hero, cape: '' } }, { scale: 2 })}<span><small>A new rank</small><b>${esc(rank.name)}</b><small>and a ${esc(rank.cloak)} cloak</small></span></div>` : ''}
                ${p.fullRun ? '' : `<div class="pg-note muted small">A skill point comes with a run that reaches stage ${nextSp}</div>`}
            </div>
            <div class="pg-row"><h4>Starts over</h4>
                <span class="pg-item"><span class="pg-pip">${p.startStage}</span> back to stage ${p.startStage}</span>
                <span class="pg-item">${coinIcon(1)} ${fmt(state.gold)} gold</span>
                ${campLevels ? `<span class="pg-item">${sprite('campfire', { scale: 1 })} the camp (${campLevels} level${campLevels === 1 ? '' : 's'})</span>` : ''}
                ${trials.length ? `<span class="pg-item">${trials.map(t => sprite(t.icon, { scale: 1 })).join('')} ${trials.length > 1 ? 'the Pact' : 'the Trial'}: ${esc(trials.map(t => t.name).join(', '))}</span>` : ''}
            </div>
            <div class="pg-row"><h4>Everything else stays</h4><span class="pg-keep">${keep}</span></div>
            ${seen(state, 'ascension') && ascensionOpen(state) ? renderAscendRow(game) : ''}
            ${seen(state, 'trials') && trialsOpen(state) ? renderTrialPicks(game) : ''}
            ${renderBuildRow(game)}
        </div>
        <div class="modal-footer"><button class="modal-btn btn-cancel" onclick="FI.closeModal()">Cancel</button><button class="modal-btn btn-confirm" onclick="FI.confirmPrestige()">Prestige now</button></div>
    </div>`;
}

/** What the next Ascension opens besides its Stars (data/ascension.js ascensionOpens), in its row of the prestige dialog: the next one only. */
function renderOpens(state) {
    const opens = ASCENSION_OPENS[ascensionOpens((state.ascension?.count || 0) + 1)];
    return opens ? `<span class="pg-item pg-opens">${sprite(opens.icon, { scale: 1 })} ${esc(opens.text)}</span>` : '';
}

/** The War Tree build for the next run, in the prestige dialog: once there are two to pick from (systems/talents.js). */
export function renderBuildRow(game) {
    const state = game.state;
    if (!seen(state, 'talents') || !buildsOpen(state)) return '';
    const spent = i => talentPointsSpent(asBuild(state, i));
    return `<div class="pg-row pg-build"><h4>War Tree for the next run ${aboutButton('talents')}</h4>
        ${segments([0, 1].map(i => [String(i), `Build ${roman(i + 1)} · ${spent(i)}/${warLevel(state)}`, buildArt(state, i)]), String(buildNext(state)), 'FI.chooseBuild', 'The War Tree build for the next run')}
    </div>`;
}

/**
 * Ascension in the prestige dialog (systems/ascension.js): the Stars it would pay, big, what every
 * prestige would pay after, what it opens besides, and a button that asks first (it gives the tokens up).
 */
function renderAscendRow(game) {
    const a = game.ascendPreview();
    return `<div class="pg-row pg-ascend"><h4>Or ascend ${aboutButton('ascension')}</h4>
        <div class="pg-get stars"><i class="coin-dot stars" aria-hidden="true"></i><b>+${fmt(a.stars)} <span>Stars</span></b><small>${fmt(a.tokens)} tokens back to nothing; every prestige then pays ×${fixed(a.gainAfter)} tokens${a.gainNow > 1 ? ` (now ×${fixed(a.gainNow)})` : ''}</small></div>
        ${renderOpens(game.state)}
        <button class="modal-btn btn-ascend" onclick="FI.askAscend()"${a.allowed ? '' : ' disabled'}>${a.restMs > 0 ? `Rests ${duration(a.restMs)}` : 'Ascend…'}</button>
    </div>`;
}

/**
 * The Trials in the prestige dialog (systems/trials.js): each its place's painting, its icon, name and
 * rule, the tiers cleared as pips (and the ladder's rungs past them) and the stage the next one asks for.
 * Picking one (main.js pickTrial) turns the dialog's button into "Prestige into ..." and says what the next tier
 * gives; once Pacts are open (from the ladder's first rung) up to PACT_MAX may be picked, each card showing its heat.
 */
function renderTrialPicks(game) {
    const state = game.state;
    const board = trialBoard(state, game.now);
    const most = pactSize(state);
    // the week's Trial first (data/trials.js weeklyTrialAt): open even when cleared, its laurel a stage to beat; then last
    // week's, while its laurels wait (systems/trials.js waitingGoal)
    const cards = [...board.filter(r => r.weekly), ...board.filter(r => !r.weekly && r.waiting), ...board.filter(r => !r.weekly && !r.waiting)].map(({ trial: t, tier, target, weekly, waiting }) => {
        const late = !weekly && waiting ? waiting : null;
        const goal = weekly || late;
        const laurel = goal && !goal.won ? goal.target : null;
        const done = target === null && laurel === null;
        const pips = Array.from({ length: TRIAL_TIERS }, (_, i) => `<i${i < tier ? ' class="on"' : ''}></i>`).join('');
        const rungs = tier > TRIAL_TIERS ? `<b class="trial-rungs">+${tier - TRIAL_TIERS}</b>` : '';
        const foot = target !== null ? `Stage ${fmt(target)}${laurel !== null ? ` ${ICON_LAUREL}` : ''}` : laurel !== null ? `${ICON_LAUREL} Stage ${fmt(laurel)}` : weekly ? `${ICON_LAUREL} Won` : 'Cleared';
        // (once Pacts are open the week has up to PACT_MAX laurels: one for each Trial a run holding it takes)
        const left = laurel !== null && most > 1 ? ` title="${most - goal.laurels} of ${late ? "last week's" : "this week's"} ${most} laurels left: a Pact holding it wins one for each Trial in it"` : '';
        const heat = most > 1 ? `<span class="trial-heat" title="Heat ${t.heat}: how hard its rule is deep in the climb">${glyph('flame')}${t.heat}</span>` : '';
        return `<label class="trial-card${done ? ' done' : ''}${weekly ? ' weekly' : ''}${late ? ' weekly late' : ''}" style="${paintStyle(t.art, 'center 60%')}">
            ${weekly ? `<span class="trial-week" title="This week's Trial, until ${esc(new Date(weekly.end).toUTCString().slice(0, 11))}: beat your best in it for a laurel, a record${most > 1 ? `; in a Pact, a laurel for each Trial it holds` : ''}">This week</span>` : ''}
            ${late ? `<span class="trial-week late" title="Last week's Trial: what it didn't give waits until ${esc(new Date(late.end).toUTCString().slice(0, 11))}. Beat your best in it from before last week for a laurel, a record${most > 1 ? `; in a Pact, a laurel for each Trial it holds` : ''}">Last week</span>` : ''}
            <input type="checkbox" name="trial" value="${t.id}" data-name="${esc(t.name)}" data-target="${target ?? ''}" data-laurel="${laurel ?? ''}" data-won="${goal ? goal.laurels : ''}" data-late="${late ? '1' : ''}" data-heat="${t.heat}" onchange="FI.pickTrial(this)"${done ? ' disabled' : ''}>
            <span class="trial-icon">${sprite(t.icon, { scale: 1 })}${heat}</span><b class="trial-name">${esc(t.name)}</b>
            <small class="trial-rule">${esc(t.rule)}</small>
            <span class="trial-foot"><span class="trial-pips" role="img" aria-label="${tier} tiers cleared${tier > TRIAL_TIERS ? `: the five and ${tier - TRIAL_TIERS} more` : ` of ${TRIAL_TIERS}`}">${pips}${rungs}</span><small${left}>${foot}</small></span>
        </label>`;
    }).join('');
    const head = most > 1 ? `Or prestige into a Trial, or a Pact of up to ${most}` : 'Or prestige into a Trial';
    return `<div class="pg-row pg-trials" data-most="${most}"><h4>${head} ${aboutButton('trials')}</h4><div class="trial-grid">${cards}</div><p class="trial-pick-line" aria-live="polite"></p></div>`;
}

// A laurel (the week's Trial beaten): two sprigs of leaves.
const ICON_LAUREL = '<svg class="laurel" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 14.6C4.4 13.9 2.2 10.9 2.5 6.6M8 14.6c3.6-.7 5.8-3.7 5.5-8" fill="none" stroke="currentColor" stroke-width="1.1" stroke-linecap="round"/><g fill="currentColor"><ellipse cx="2.9" cy="11.2" rx="1.6" ry=".75" transform="rotate(-50 2.9 11.2)"/><ellipse cx="2.2" cy="8.4" rx="1.6" ry=".75" transform="rotate(-80 2.2 8.4)"/><ellipse cx="4.9" cy="13.4" rx="1.6" ry=".75" transform="rotate(-25 4.9 13.4)"/><ellipse cx="13.1" cy="11.2" rx="1.6" ry=".75" transform="rotate(50 13.1 11.2)"/><ellipse cx="13.8" cy="8.4" rx="1.6" ry=".75" transform="rotate(80 13.8 8.4)"/><ellipse cx="11.1" cy="13.4" rx="1.6" ry=".75" transform="rotate(25 11.1 13.4)"/></g></svg>';

/** An in-page yes/no; confirm() is blocked when the game runs inside another page. */
export function renderConfirmModal(title, text, confirmLabel) {
    return `<div class="modal-content ${painted('study', 'center 40%')}">
        <div class="modal-header">${esc(title)}</div>
        <div class="modal-body"><p>${esc(text)}</p></div>
        <div class="modal-footer"><button class="modal-btn btn-cancel" onclick="FI.closeModal()">Cancel</button><button class="modal-btn btn-confirm" onclick="FI.confirmYes()">${esc(confirmLabel)}</button></div>
    </div>`;
}

/** "Delete my account" (Settings): what goes, what stays with the clan, and the password. */
export function renderDeleteAccount() {
    return `<div class="modal-content narrow ${painted('study', 'left 45%')}">
        <div class="modal-header">Delete my account</div>
        <div class="modal-body">
            <p>This deletes your account and your game from the server, for good: your username, email, password and save, your place in your clan and on the boards, and your clan fights and gifts.</p>
            <p class="muted small just-in-time">What you gave your clan stays with it. If you lead it, it passes to another member. Backups already made don't change: they lose your account as they expire, within a year (${wikiPage('/privacy#your-rights', 'Privacy')}).</p>
            <div class="auth-error" id="delete-error"></div>
            <form class="auth-form" onsubmit="event.preventDefault(); FI.deleteAccount()">
                <input type="password" id="delete-pass" placeholder="Your password" aria-label="Your password" autocomplete="current-password" class="text-input" data-autofocus>
                <div class="btn-row"><button type="submit" class="modal-btn btn-danger">Delete it for good</button><button type="button" class="modal-btn btn-cancel" onclick="FI.closeModal()">Keep it</button></div>
            </form>
        </div>
    </div>`;
}

/** The clan's words, for its owner (FI.openClanWords): what the Start a clan form asks, as they stand now. */
/**
 * The lines on a clan attack's card, from the server's answer: the boss down, or how much of it still stands (a player
 * took a boss for felled that held on: the card says it either way), the place in the clan, the strikes, a flag's cap.
 */
export function clanAttackLines(answer) {
    const share = answer.maxHp > 0 ? Math.max(0, Math.min(1, answer.hp / answer.maxHp)) : null;
    return [answer.killed ? 'The boss is down! It comes back at midnight UTC, a level stronger'
        : share !== null ? `It still stands: ${share > 0 && share < 0.01 ? 'under 1%' : `${Math.round(share * 100)}%`} of its health left` : '',
        answer.rank ? `#${answer.rank} of ${answer.of} in the clan this week` : '',
        answer.strikes ? `${answer.strikes} strike${answer.strikes === 1 ? '' : 's'} through its guard` : '',
        answer.capped ? 'Flagged: at most 1% of the boss' : ''].filter(Boolean);
}

export function renderClanWords(clan) {
    return `<div class="modal-content narrow ${painted('clanhall', 'center 40%')}">
        <div class="modal-header">Your clan's words</div>
        <div class="modal-body"><div class="auth-error" id="clan-words-error"></div>
            <form class="auth-form" onsubmit="event.preventDefault(); FI.saveClanWords()">
                <label class="small">Description <input id="clan-words-desc" class="text-input" maxlength="200" value="${esc(clan?.description || '')}" data-autofocus></label>
                <label class="small">Looking for <input id="clan-words-looking" class="text-input" maxlength="100" value="${esc(clan?.lookingFor || '')}"></label>
                <div class="btn-row"><button type="submit" class="modal-btn btn-confirm">Save</button><button type="button" class="modal-btn btn-cancel" onclick="FI.closeModal()">Cancel</button></div>
            </form>
        </div>
    </div>`;
}

/** The best piece found while away (systems/offline.js bestFind), in its rarity's frame, and how many more came. */
function welcomeBestFind(summary, i) {
    const best = summary.best;
    const rarity = RARITIES.find(r => r.id === best.rarity) || RARITIES[0];
    const more = summary.items - 1;
    const rest = [more > 0 ? `and ${more} more ${summary.mode === 'combat' ? 'found' : 'made'}` : '', summary.salvaged > 0 ? `${summary.salvaged} salvaged` : ''].filter(Boolean).join(', ');
    return `<div class="wb-find best r-${esc(rarity.id)}" style="--i:${i};--r:${esc(best.color || rarity.color)}">
        <span class="wb-loot">${sprite(itemSpriteKey(best), { scale: 1, fallback: esc(best.icon || '') })}</span>
        <span><b>${esc(best.name)}</b> <span class="wb-rarity">${esc(rarity.name)}</span>${best.upgrade ? ' <span class="wb-up">▲ better than yours</span>' : ''}${rest ? `<small>${esc(rest.charAt(0).toUpperCase() + rest.slice(1))}</small>` : ''}</span>
    </div>`;
}

/**
 * Welcome back: what the hero did while you were away, as a haul to look at rather than a list:
 * each skill's XP with its bar (a level-up stands out), the materials as tiles popping in one by
 * one, gold, finds (pets, uniques, items, dungeon clears) and what was used up.
 */
export function renderWelcomeBack(summary, game, { strip = null } = {}) {
    const state = game.state;
    // The time away, and past the cap the hours that counted (systems/offline.js: `elapsed` was all of it, `simulated` was
    // replayed): "30h away, 24h counted", so the hours the cap cut are said, not lost without a word.
    const span = ms => {
        const mins = Math.floor(ms / 60000), h = Math.floor(mins / 60);
        return h >= 48 ? `${Math.floor(h / 24)}d${h % 24 ? ` ${h % 24}h` : ''}` : h ? `${h}h${mins % 60 ? ` ${mins % 60}m` : ''}` : `${mins}m`;
    };
    const capTip = tipAttrs('Time away', `Your hero keeps at it for up to ${span(summary.simulated)} while you are away${seen(state, 'skill_points') ? '; the Endurance perk adds more' : ''}`);
    const awayLine = summary.capped && summary.elapsed - summary.simulated >= 60000   // (a few seconds past the cap read as one figure)
        ? `<b>${span(summary.elapsed)}</b> away, <b ${capTip}>${span(summary.simulated)}</b> counted`
        : `You were away <b>${span(summary.simulated)}</b>`;
    const story = summary.mode === 'rest' ? 'Your hero rested at camp the whole time: nothing was under way when you left.'
        : summary.mode === 'skill' ? (summary.stalledReason ? `Work stopped early: ${esc(summary.stalledReason)}.` : 'Your hero kept working the whole time.')
        : `${fmt(summary.kills)} monsters defeated${summary.stages > 0 ? `, ${fmt(summary.stages)} stage${summary.stages === 1 ? '' : 's'} gained` : ''}${summary.deaths ? `; ${summary.startedInDungeon ? 'a dungeon run failed, ' : ''}${summary.deaths === 1 ? 'one fall' : `${fmt(summary.deaths)} falls`}, and up again each time` : ''}.`;
    let i = 0;
    const next = () => i++;
    const skills = Object.entries(summary.skills).map(([id, s]) => {
        const lp = (id === 'combat' ? combatProgress : levelProgress)(state.skills[id]?.xp || 0);   // (Combat past 99 too)
        const up = s.to > s.from;
        return `<div class="wb-skill${up ? ' up' : ''}" style="--i:${next()};--c:${SKILLS[id]?.color || '#d6aa5c'}">
            <span class="wb-skill-icon" aria-hidden="true">${tabIcon(id, 0.75)}</span>
            <span class="wb-skill-name">${esc(SKILLS[id]?.name || id)}</span>
            <span class="wb-skill-xp">+${fmt(s.xp)} XP</span>
            <span class="wb-skill-lv">${up ? `Lv ${s.from} → <b>${s.to}</b>` : `Lv ${s.to}`}</span>
            <i class="wb-bar" style="--p:${(lp.fraction * 100).toFixed(1)}%"></i>
        </div>`;
    }).join('');
    const gains = Object.entries(summary.resources).filter(([, d]) => d > 0).sort((a, b) => b[1] - a[1]);
    const used = Object.entries(summary.resources).filter(([, d]) => d < 0);
    const tile = (id, text, cls = '') => `<div class="wb-tile${cls}" style="--i:${next()};--r:${res(id)?.color || '#e2e8f0'}" title="${esc(res(id)?.name || id)}">${resIcon(id, { scale: 1.25 })}<span>${text}</span></div>`;
    const finds = [
        summary.place ? `<div class="wb-find place" style="--i:${next()}">${sprite(feature(summary.place).icon, { scale: 1, fallback: '🔓' })}<span>Ready for you: <b>${esc(feature(summary.place).name)}</b></span></div>` : '',
        summary.prestiges > 0 ? `<div class="wb-find" style="--i:${next()}">${sprite(FEATURES.prestige.icon, { scale: 1 })}<span>Prestiged <b>${summary.prestiges === 1 ? 'once' : `${fmt(summary.prestiges)} times`}</b> on its own: +${fmt(summary.tokens)} tokens</span></div>` : '',
        ...(summary.petIds || []).map(id => { const p = petById(id); return `<div class="wb-find pet" style="--i:${next()}">${sprite(petSprite(id), { scale: 1.5, fallback: p?.icon || '🐾' })}<span>A pet found you: <b>${esc(p?.name || id)}</b></span></div>`; }),
        summary.uniques > 0 ? `<div class="wb-find unique" style="--i:${next()}">${sprite(FEATURES.achievements.icon, { scale: 1 })}<span><b>${summary.uniques}</b> unique item${summary.uniques > 1 ? 's' : ''} found</span></div>` : '',
        summary.items > 0 && summary.best ? welcomeBestFind(summary, next())
            : summary.items > 0 ? `<div class="wb-find" style="--i:${next()}">${sprite(FEATURES.inventory.icon, { scale: 1 })}<span><b>${summary.items}</b> ${summary.items > 1 ? 'items' : 'item'} ${summary.mode === 'combat' ? 'found' : 'made'}${summary.salvaged > 0 ? ` (${summary.salvaged} more salvaged)` : ''}</span></div>`
            : summary.salvaged > 0 ? `<div class="wb-find" style="--i:${next()}">${resIcon('essence', { scale: 1 })}<span><b>${summary.salvaged}</b> items salvaged for essence and bars</span></div>` : '',
        ...(summary.dungeonClears || []).map(d => `<div class="wb-find" style="--i:${next()}">${sprite(FEATURES.dungeons.icon, { scale: 1 })}<span><b>${fmt(d.clears)}</b> ${esc(d.name)} clear${d.clears > 1 ? 's' : ''} (+${d.fragments} fragment${d.fragments === 1 ? '' : 's'})</span></div>`),
        summary.gilded > 0 ? `<div class="wb-find gilded" style="--i:${next()}">${sprite('gold', { scale: 1 })}<span><b>${summary.gilded}</b> gilded monster${summary.gilded > 1 ? 's' : ''} defeated</span></div>` : '',
        summary.stars > 0 ? `<div class="wb-find" style="--i:${next()}">${sprite(FEATURES.achievements.icon, { scale: 1 })}<span><b>${summary.stars}</b> new bestiary star${summary.stars > 1 ? 's' : ''}</span></div>` : '',
        summary.plotsReady ? `<div class="wb-find" style="--i:${next()}">${sprite('farm/growing', { scale: 1, fallback: '🌾' })}<span><b>${summary.plotsReady}</b> farm plot${summary.plotsReady > 1 ? 's are' : ' is'} ready to harvest</span></div>` : '',
        summary.mastery && summary.mastery.to > summary.mastery.from ? `<div class="wb-find" style="--i:${next()}">${sprite(FEATURES.mastery.icon, { scale: 1 })}<span>${esc(summary.mastery.name)} mastery ${summary.mastery.from} → <b>${summary.mastery.to}</b></span></div>` : ''
    ].filter(Boolean).join('');
    // Where the run stopped: it climbed, then held its wall (the share of the time away, as a bar).
    const run = summary.run;
    const wall = run && run.stallMs >= 10 * 60000 && summary.simulated > 0
        ? `<div class="wb-wall"><span>Climbed to stage <b>${fmt(run.stage)}</b>, then held there for <b>${duration(Math.min(run.stallMs, summary.simulated))}</b></span><i class="wb-wall-bar" style="--climb:${(100 * Math.max(0, 1 - run.stallMs / summary.simulated)).toFixed(0)}%" aria-hidden="true"></i></div>` : '';
    // What is ready now, each one a tap away (it closes this and does the thing).
    const ready = [];
    // (only what the hero can do now: places opened, and nothing a fight under way refuses)
    const special = specialFight(state.combat.mode);
    const preview = isUnlocked(state, 'prestige') && game.canPrestige() && !state.settings.autoPrestige ? game.prestigePreview() : null;
    if (preview && preview.tokens > 0) ready.push(['FI.openPrestige()', sprite(FEATURES.prestige.icon, { scale: 0.75 }), `Prestige: +${fmt(preview.tokens)} tokens`]);
    if (state.daily?.banked > 0) ready.push(['FI.claimDaily()', sprite('crate', { scale: 0.75 }), `${state.daily.banked > 1 ? `${state.daily.banked} crates` : 'A crate'} to open`]);
    if (isUnlocked(state, 'dungeons') && !special && game.titanReady()) ready.push(['FI.challengeTitan()', sprite('titan/0', { scale: 0.75 }), 'The Titan is awake']);
    if (state.prestige.skillPoints > 0) ready.push(['FI.openPerks()', sprite('perk/knight', { scale: 0.75 }), `${state.prestige.skillPoints} skill point${state.prestige.skillPoints === 1 ? '' : 's'} to spend`]);
    if (seen(state, 'talents') && talentPoints(state) > 0) ready.push(['FI.openTalents()', sprite(FEATURES.talents.icon, { scale: 0.75 }), `${talentPoints(state)} talent point${talentPoints(state) === 1 ? '' : 's'} to spend`]);
    const upgrade = gearIsLocked(state) ? null : findUpgrade(state);
    if (upgrade) ready.push([`FI.equip(${Number(upgrade.item.id)})`, sprite(itemSpriteKey(upgrade.item), { scale: 0.75, fallback: esc(upgrade.item.icon) }), `Wear the ${esc(upgrade.item.name)}`]);
    const readyRow = ready.length ? `<div class="wb-ready">${ready.map(([act, art, text]) => `<button class="wb-ready-btn" onclick="FI.collectOffline(); ${act}">${art}<span>${text}</span></button>`).join('')}</div>` : '';
    // the hero who did the work, with the tool of it in hand (the sword after a fight), and the pet
    const pet = companionPet(state);
    const hero = `<div class="wb-hero" aria-hidden="true">${heroSprite(state, { scale: 2, tool: summary.mode === 'skill' ? state.action?.skill || null : null })}${pet ? petFigure(state, pet, { scale: 1, cls: 'wb-pet' }) : ''}</div>`;
    return `<div class="modal-content welcome-back ${painted('guildhall', 'center 45%')}">
        ${hero}
        <div class="modal-header">Welcome back</div>
        <p class="wb-away">${awayLine}</p>
        <p class="wb-story">${story}</p>
        ${wall}
        ${readyRow}
        ${summary.gold > 0 ? `<div class="wb-gold" style="--i:${next()}">${sprite('gold', { scale: 1.25 })}<b>+${fmt(summary.gold)}</b> gold</div>` : ''}
        ${skills ? `<div class="wb-skills">${skills}</div>` : ''}
        ${gains.length ? `<div class="wb-tiles">${gains.map(([id, d]) => tile(id, `+${shortQty(d)}`)).join('')}</div>` : ''}
        ${finds ? `<div class="wb-finds">${finds}</div>` : ''}
        ${used.length ? `<div class="wb-used"><span class="muted small">Used</span>${used.map(([id, d]) => tile(id, `−${shortQty(-d)}`, ' spent')).join('')}</div>` : ''}
        ${strip ? strip(ready.length) : ''}
        <div class="modal-footer"><button class="modal-btn btn-confirm" onclick="FI.collectOffline()">Collect</button></div>
    </div>`;
}

/**
 * The "What's new" card (systems/changes.js changesToTell): after a new version, its changes the player has met, a picture
 * and a line each, once. Closed by its one button, which marks the releases told.
 */
export function renderWhatsNew(tell) {
    const lines = tell.lines.map((l, i) => `<li class="wn-line" style="--i:${i}">${sprite(FEATURES[l.place]?.icon || 'gold', { scale: 1, cls: 'soft' })}<span>${esc(l.text)}</span></li>`).join('');
    return `<div class="modal-content whats-new ${painted('guildhall', 'center 40%')}" aria-labelledby="wn-title">
        <div class="modal-header" id="wn-title">What's new</div>
        <ul class="wn-lines">${lines}</ul>
        <div class="modal-footer"><button class="modal-btn btn-confirm" data-autofocus onclick="FI.seeChanges()">Got it</button></div>
    </div>`;
}

/** A new player's first screen: the title over the meadow, the hero and a slime, one button to begin (`signedIn`: a new account's, with no sign-in link). */
export function renderIntroModal(state, { signedIn = false } = {}) {
    const motes = Array.from({ length: 14 }, (_, i) => `<i style="--x:${(i * 53 + 7) % 100}%;--y:${(i * 31 + 11) % 70}%;--d:${(i * 0.7) % 5}s"></i>`).join('');
    return `<div class="intro" aria-labelledby="intro-title">
        <div class="intro-scene">
            <div class="intro-layer sky" aria-hidden="true"></div><div class="intro-layer far" aria-hidden="true"></div><div class="intro-layer near" aria-hidden="true"></div>
            <div class="intro-motes" aria-hidden="true">${motes}</div>
            <div class="intro-hero" aria-hidden="true">${heroSprite(state, { scale: 5 })}</div>
            <button type="button" class="look-turn prev" onclick="FI.turnLook(-1)" aria-label="Another look for your hero">‹</button>
            <button type="button" class="look-turn next" onclick="FI.turnLook(1)" aria-label="Another look for your hero">›</button>
            <div class="intro-foe" aria-hidden="true">${sprite('mon/Slime', { scale: 4 })}</div>
        </div>
        <h1 id="intro-title" class="intro-logo">Fantasy Idle</h1>
        <p class="intro-tag">Fight monsters, gather, upgrade your gear. Your hero keeps at it while you're away.</p>
        <input id="intro-name" class="text-input intro-name" maxlength="${HERO_NAME_MAX}" placeholder="Name your hero" aria-label="Your hero's name (optional; Settings can change it)" autocomplete="off" spellcheck="false" onkeydown="if (event.key === 'Enter') FI.beginAdventure()">
        <button class="modal-btn btn-confirm intro-go" data-autofocus onclick="FI.beginAdventure()">${sprite('item/Weapon/3', { scale: 0.75, cls: 'soft' })} Begin your adventure</button>
        ${signedIn ? '' : '<button class="intro-login" onclick="FI.openAuth()">Have an account? Sign in</button>'}
    </div>`;
}

/**
 * The account dialog (src/main.js FI.auth and the rest): log in; make an account (a username, an email and a password;
 * a 6-digit code goes to the email, and the account plays once it is entered here); the code; a forgotten password (a
 * code to the email, then a new password). `ctx.mode` says which; `email` is the address as shown (part hidden).
 * `required`: the game waits behind it until the player signs in or plays as a guest; `register`: a new player from
 * the title card, so Register is the button Enter presses. `keep`: an iPhone or iPad not playing from its Home Screen,
 * where Safari clears a guest's game after seven days away: the dialog that offers the guest's game says so (P-069).
 */
// What is done with what a player gives, said where it is given (docs/safety/just-in-time-lines.md; wording for the owner's OK).
// The links open a new tab, so a half-filled form isn't lost.
const wikiPage = (path, text) => `<a href="${esc(WIKI_URL)}${path}" target="_blank" rel="noopener">${text}</a>`;
const EMAIL_LINE = () => `<p class="muted small just-in-time">Your <b>email</b> gets a 6-digit code to start playing, another if you forget your password, and a short note if something happens to your account. No other player sees it, and we send no news or ads. ${wikiPage('/rules', 'Rules')} · ${wikiPage('/privacy', 'Privacy')}</p>`;
const CLAN_WORDS_LINE = () => `<p class="muted small just-in-time">Every signed-in player can read your clan's <b>name, tag, description and "looking for" line</b>. They follow the ${wikiPage('/rules', 'rules')}, and we read every new clan.</p>`;

export function renderAuthModal(message = '', { required = false, register = false, mode = register ? 'register' : 'login', username = '', email = '', keep = false } = {}) {
    const header = { login: required ? 'Sign in to play' : 'Sign in', register: 'Make your account', verify: 'Check your email', forgot: 'Forgot your password?', reset: 'Set a new password' }[mode] || 'Sign in to play';
    const error = `<div class="auth-error" id="auth-error">${esc(message)}</div>`;
    const back = `<p class="auth-links small"><a href="#" onclick="event.preventDefault(); FI.authMode('login')">Back to log in</a></p>`;
    const codeField = '<input type="text" id="auth-code" placeholder="123456" inputmode="numeric" pattern="[0-9]*" autocomplete="one-time-code" maxlength="6" class="text-input code-input" aria-label="The 6-digit code" data-autofocus>';
    let body;
    if (mode === 'verify') {
        body = `<p class="muted small">We sent a 6-digit code to <b>${esc(email)}</b>. Enter it here to start playing (it may take a minute, and can land among spam).</p>${error}
            <form class="auth-form" onsubmit="event.preventDefault(); FI.verifyCode()">${codeField}
                <div class="btn-row"><button type="submit" class="modal-btn btn-confirm">Confirm</button><button type="button" class="modal-btn" onclick="FI.resendCode()">Send a new code</button></div>
            </form>${back}`;
    } else if (mode === 'forgot') {
        body = `<p class="muted small">Enter your account's email address: a code to set a new password goes there.</p>${error}
            <form class="auth-form" onsubmit="event.preventDefault(); FI.forgotPassword()">
                <input type="email" id="auth-email" placeholder="Email" autocomplete="email" class="text-input" data-autofocus>
                <div class="btn-row"><button type="submit" class="modal-btn btn-confirm">Send a code</button></div>
            </form>${back}`;
    } else if (mode === 'reset') {
        body = `<p class="muted small">If an account has <b>${esc(email)}</b>, a 6-digit code is on its way there. Enter it with your new password.</p>${error}
            <form class="auth-form" onsubmit="event.preventDefault(); FI.resetPassword()">${codeField}
                <input type="password" id="auth-pass" placeholder="New password" autocomplete="new-password" class="text-input">
                <div class="btn-row"><button type="submit" class="modal-btn btn-confirm">Set password</button><button type="button" class="modal-btn" onclick="FI.forgotPassword(true)">Send a new code</button></div>
            </form>${back}`;
    } else {
        const first = mode === 'register' ? 'register' : 'login';
        const other = first === 'login' ? 'register' : 'login';
        const label = { login: 'Log in', register: 'Register' };
        body = `<p class="muted small">${required ? 'Your game is kept on the server, and any device you sign in on plays it. A guest plays in this browser only, and an account made later starts a new game.' : 'An account plays a game of its own, kept on the server for any device. A new one starts from the beginning: this guest game isn\'t moved to it.'}</p>${error}
            <form class="auth-form" onsubmit="event.preventDefault(); FI.auth('${first}')">
                <input type="text" id="auth-user" placeholder="Username" autocomplete="username" class="text-input" value="${esc(username)}">
                ${first === 'register' ? `<input type="email" id="auth-email" placeholder="Email (for your code)" autocomplete="email" class="text-input">${EMAIL_LINE()}` : ''}
                <input type="password" id="auth-pass" placeholder="Password" autocomplete="${first === 'register' ? 'new-password' : 'current-password'}" class="text-input">
                <div class="btn-row"><button type="submit" class="modal-btn btn-confirm">${label[first]}</button><button type="button" class="modal-btn btn-${other}" onclick="FI.authMode('${other}')">${first === 'register' ? 'Log in instead' : label[other]}</button></div>
            </form>
            ${first === 'login' ? '<p class="auth-links small"><a href="#" onclick="event.preventDefault(); FI.authMode(\'forgot\')">Forgot your password?</a></p>' : ''}
            ${keep ? '<p class="muted small auth-keep">On an iPhone or iPad, Safari clears a guest\'s game after seven days away, unless the game is on your Home Screen.</p>' : ''}`;
    }
    return `<div class="modal-content narrow ${painted('study', 'left 45%')}">
        <div class="modal-header">${header}</div>
        <div class="modal-body">${body}</div>
        ${!required ? '<div class="modal-footer"><button class="modal-btn btn-cancel" onclick="FI.closeModal()">Keep playing as guest</button></div>'
            : mode === 'login' || mode === 'register' ? '<div class="modal-footer"><button class="modal-btn btn-cancel" onclick="FI.playAsGuest()">Play as guest</button></div>' : ''}
    </div>`;
}

// ---------- live patches (every frame) ----------

export function patchLive(game, ui) {
    const state = game.state;
    const d = game.derived;
    const action = resolveAction(state);
    set2('hdr-hp', fmt(state.combat.hp));
    if (choosingAfterClear(state)) {   // the wait at the chest, draining
        const left = state.combat.dungeon.choiceLeft;
        for (const el of document.querySelectorAll('.run-countdown')) {
            el.style.setProperty('--p', `${(left / DUNGEON_CHOICE_MS * 100).toFixed(1)}%`);
            const n = el.querySelector('b');
            if (n) n.textContent = String(Math.ceil(left / 1000));
        }
    }
    if (action && state.action) {
        const interval = intervalFor(action, d);
        const fillId = action.kind === 'node' ? `progress-${action.skill}-${action.id}` : action.kind === 'agility' ? 'progress-agility-course' : null;
        const el = fillId ? document.getElementById(fillId) : document.querySelector('.node-card.active .action-progress-fill');
        if (el) el.style.width = `${Math.min(100, state.action.progress / interval * 100)}%`;
    }
    for (const id of NON_COMBAT_SKILLS) {
        const ch = state.minigame[id]?.challenge;
        if (!ch) continue;
        const marker = document.getElementById(`mg-marker-${id}`);
        if (marker && (ch.type === 'timing' || ch.type === 'moving-target')) marker.style.left = `${animatedPosition(ch, Date.now()) * 100}%`;   // smooth: the clock of this frame, not the last tick's
        const heat = document.getElementById(`mg-heat-${id}`);
        if (heat && ch.type === 'heat') heat.style.width = `${ch.heat * 100}%`;
        if (ch.type === 'heat' || ch.type === 'drag') {   // a held game: its band moves, its bar fills
            const band = document.getElementById(`mg-band-${id}`);
            if (band) { const { lo, hi } = bandAt(ch, Date.now()); band.style.left = `${lo * 100}%`; band.style.width = `${(hi - lo) * 100}%`; }
            const hold = document.getElementById(`mg-hold-${id}`);
            if (hold) hold.style.width = `${(ch.progress || 0) * 100}%`;
            document.getElementById(`mg-track-${id}`)?.classList.toggle('inside', !!ch.inside);
        }
    }
}
function set2(id, text) { const el = document.getElementById(id); if (el) el.textContent = text; }

export function renderTab(game, ui, cloud) {
    switch (ui.tab) {
        case 'combat': return renderCombat(game, ui);
        case 'smithing': return renderSmithing(game, ui);
        case 'crafting': return renderCrafting(game, ui);
        case 'inventory': return renderInventory(game, ui);
        case 'shop': return renderShop(game, ui);
        case 'achievements': return renderHall(game, ui);
        case 'dungeons': return fightTab(game, ui) === 'dungeons' ? renderCombat(game, ui) : renderDungeons(game);   // a run is fought here
        case 'farming': return renderFarming(game, ui);
        case 'events': return renderEvents(game);
        case 'agility': return renderAgility(game, ui);
        case 'settings': return renderSettings(game, ui, cloud);
        case 'clan': return fightTab(game, ui) === 'clan' ? renderCombat(game, ui) : renderClan(game, ui, cloud);   // the clan boss is fought here
        default: return NON_COMBAT_SKILLS.includes(ui.tab) ? renderSkill(game, ui, ui.tab) : renderCombat(game, ui);
    }
}
