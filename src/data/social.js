// Social settings the owner may fill in. An empty Discord invite hides the link.
import { ZONES } from './zones.js';

// The game's Discord (the owner's, made for the beta, 22 October 2026): feedback of any kind, bug reports, the clans'
// talk. Shown on the Clan tab, in Settings and on the wiki's front page. It never expires and opens on #general.
export const DISCORD_INVITE = 'https://discord.gg/Pxa2bHYcDg';
// The one address that reaches the team, for anyone, with an account or without (the research loop's P-110): shown in Settings
// and on the wiki, behind each clan's Report link, and where a reply to the game's mail goes (api/mail.js). It is the owner's to
// confirm (Cloudflare's Email Routing delivers it). This is its only place in the game: change it here. Empty hides it, and then
// the Report link opens the game's Discord: the owner's answer for now (25 November 2026: "they can report on discord for now,
// until i make an email account"), so it is empty, and the wiki's pages point to the Discord.
export const CONTACT_EMAIL = '';
/** A clan's Report link: a mail to the team naming the clan, with what a report needs (which clan, what is wrong, and that it is
 * true); with no address, the game's Discord, where the player says the same. */
export function clanReportHref({ id, name, tag }, address = CONTACT_EMAIL) {
    if (!address) return DISCORD_INVITE;
    const subject = `Report: clan ${name} [${tag}]`;
    const body = `Clan: ${name} [${tag}], number ${id}\n\nWhat is wrong:\n\n\nWhat I say here is true as far as I know.\n`;
    return `mailto:${address}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}
// The player wiki (wiki/, built from the game's own data; README "The server"): linked in Settings beside the Discord, and
// at the foot of each "?" card that has a page of its own there (src/ui/features.js WIKI_PAGES).
export const WIKI_URL = 'https://wiki.fantasyidle.com';
/** The game's music as an album (data/music.js), on the owner's own music site: whole performances, with their beginnings and endings. */
export const ALBUM_URL = 'https://www.taksym.com/album/fantasy-idle';
// What a clan's words (its description and "looking for" line) may not hold: a way to reach anyone elsewhere (the owner's
// decision, November 2026; the research loop's P-125, against grooming and steering players to other apps). No web addresses,
// "@" handles, invite codes or contact details; a clan's talk has the game's Discord, which may be named or linked. A sieve
// for the plain cases, not a guarantee: the team reads every new clan. The server applies it (api/index.js).
export const CLAN_WORDS_REFUSED = "Clan words can't hold links, handles or invite codes: your clan has the game's Discord.";
const CONTACT_APPS = 'discord|telegram|tg|whats ?app|wa|snap(?:chat)?|insta(?:gram)?|ig|kik|tik ?tok|twitter|fb|facebook|messenger|wechat|skype|steam|reddit|roblox|youtube|twitch|e-?mail|gmail|mail';
const NO_CONTACT = [
    /\b[a-z][a-z0-9+.-]*:\/\//,                                 // http://, hxxp://
    /\bwww\b/,
    /\b[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.[a-z]{2,}\b/,          // example.com, t.me, discord.gg ("e.g." and "1.5k" pass)
    /@[a-z0-9_.-]/,                                              // @someone, an email address
    /[a-z0-9_.-]#\d{4}\b/,                                      // someone#1234
    new RegExp(`\\b(?:${CONTACT_APPS})(?:\\s+(?:id|name|tag|handle|user(?:name)?))?\\s*[:=]\\s*\\S`),   // snap: someone
    /\b(?:dm|pm|message|msg|text|whisper)\s+(?:me|us)\b/,
    /\b(?:add|contact|find|follow|reach)\s+(?:me|us)\s+(?:on|at|via)\b/,
    /\b(?:invite|join|server)\s+(?:code|link)\b/,
    /\bcode\s*[:=]\s*\S/
];
/** May these words stand as a clan's? (Spelled-out and spaced-out addresses count as addresses; so do nine digits in a row, a phone number.) */
export function clanWordsOk(text) {
    const plain = String(text || '').replaceAll(DISCORD_INVITE, '').replaceAll(DISCORD_INVITE.replace(/^https?:\/\//, ''), '')
        .normalize('NFKC').toLowerCase().replace(/[\u00ad\u200b-\u200f\u2060\ufeff]/g, '')
        .replace(/[[({]\s*(?:\.|dot)\s*[\])}]/g, '.')                       // example[.]com, example (dot) com
        .replace(/\s+dot\s+(?=(?:com|net|org|gg|io|me)\b)/g, '.')            // example dot com
        .replace(/\s*[.,]\s*(?=(?:com|net|org|io)\b)/g, '.')                 // example . com
        .replace(/\bdiscord\s*[,.]?\s*gg\b/g, 'discord.gg');
    if (NO_CONTACT.some(rule => rule.test(plain))) return false;
    return !(plain.match(/\+?\d[\d\s().-]{7,}\d/g) || []).some(run => run.replace(/\D/g, '').length >= 9);
}
export const CLAN_POLL_MS = 60 * 1000; // the Clan tab refreshes at most once a minute, and only while open and in view
export const LEADER_AWAY_DAYS = 30;    // a clan's owner who hasn't played for this long hands it over (api/index.js handOverIfAway)
// The leaderboards open on This week (each player counted from their first upload of the week), so a stranger meets a board
// a week of play can climb rather than the beta's head start (P-129); while the week's board holds fewer than BOARD_WEEK_MIN
// names they open on All time. Decided at the first look; a tap on the period chooses for good (main.js).
export const BOARD_WEEK_MIN = 5;
/** The period the boards open on, from the week's board as the server sent it ({ entries }): 'week' or 'all'. */
export const boardOpensOn = weekBoard => ((weekBoard?.entries?.length || 0) >= BOARD_WEEK_MIN ? 'week' : 'all');

// Clan attacks (api/index.js): three a day, and those not used wait, up to six. An attack is a fight of
// CLAN_ATTACK_SECONDS against the week's clan boss (systems/clanfight.js); the boss's health is sized
// from what members deal in it without a strike. The boss drops its guard for `open` ms every `every`
// ms from `first`: only then do strikes land (`mult` times a strike in a fight) and build the combo; at
// other times they glance off its guard. So clicking fast in the openings is all an auto-clicker can do
// too: at most about 1.5 times a hero who only watches (test/clanfight.test.mjs), as with strikes in
// any fight (BALANCE.combat).
export const CLAN_ATTACKS_PER_DAY = 3;
export const CLAN_ATTACK_BANK = 6;
export const CLAN_ATTACK_SECONDS = 30;
export const CLAN_FIGHT_MS = CLAN_ATTACK_SECONDS * 1000;
export const CLAN_GUARD = { first: 4000, every: 6000, open: 2000, mult: 2.5 };

// The clan banner (the owner, October 2026: clearing the clan's bosses should make its members stronger, and
// every member, fought or not, so a clan sees to it that its members fight; DESIGN §3.18): each level of the
// week's boss the clan fells raises it, for everyone in the clan, until the week ends (Monday 00:00 UTC), and a
// new week starts it again from nothing. The first kill is the big step, so every clan wants one a week. It
// multiplies attack, defence and health (core/modifiers.js); the boards and the clan boss leave it out.
export const CLAN_BANNER = [1, 1.5, 1.75, 2, 2.25, 2.5, 2.75, 3];

// The boss counted in the clan's attacks (api/index.js): level 1 takes `first` attacks of an average member (a
// whole 30-s fight without a strike or a potion, at clan power 1: CLAN_POWER), each level `growth` times the last,
// `levels` a week at most (one a day). Striking and a combat potion make an attack worth up to six plain ones, so
// twenty members who use every attack fell all seven even if they only watch, two who strike with a strong potion
// five or six, and a player alone one to four (DESIGN §3.18). It was each member's own twelve attacks, twice as many
// each level: a clan of one kept pace with a full one, and level 7 was out of everyone's reach. Level 1 was 30 until
// 26 October 2026, while an attack also counted how much the hero had grown since the day began (its damage over the
// members' average, sized at the day's first look): the active clans felled six levels a week, and 20 keeps that pace.
export const CLAN_BOSS = { first: 20, growth: 1.2, levels: 7 };
// A member's clan power (the owner, October 2026: heroes orders of magnitude apart, and only the strongest member's
// attacks moved the boss): an attack counts by how far the hero has climbed, not by its raw damage. It is the square
// root of the hero's best stage over the clan's (their geometric mean), held between CLAN_POWER.min and .max, and
// scaled so the members average exactly one: an average member's attack is one of the boss's attacks, so a clan whose
// members all fight fells it as fast whoever is strong (tools/clanpower.mjs checks it on random clans). A hero four times as deep counts twice
// as much, sixteen times as deep (or more) four times; the shallowest still counts a quarter of the deepest. How the
// fight went (strikes in the openings, the potion) multiplies it as it always did (api/index.js).
export const CLAN_POWER = { min: 0.5, max: 2 };
const rawPower = (stage, reference) => Math.max(CLAN_POWER.min, Math.min(CLAN_POWER.max, Math.sqrt(Math.max(1, stage) / reference)));
/** The clan power of a hero at best stage `stage` among members at `stages` (those who count): 1 for an average member. */
export function clanPowerOf(stage, stages) {
    const list = (stages || []).map(Number).filter(x => Number.isFinite(x) && x >= 1);
    if (!list.length) return 1;
    const reference = Math.exp(list.reduce((sum, x) => sum + Math.log(x), 0) / list.length);
    const mean = list.reduce((sum, x) => sum + rawPower(x, reference), 0) / list.length;
    return rawPower(Number(stage) || 1, reference) / mean;
}

/** A level's health in thousandths of the clan's average plain attack (the server keeps it so, a whole number). */
export const clanBossHealth = level => Math.round(1000 * CLAN_BOSS.first * Math.pow(CLAN_BOSS.growth, Math.max(1, level) - 1));

// The week's clan ranking (the owner, October 2026; DESIGN §3.18). Clans are put in divisions by the levels of the
// week's boss they felled, and ranked inside each by the Endless Hydra: an eighth boss whose heads grow back, so its
// health never ends, awake for every clan at the weekend (Saturday 00:00 UTC, `opensOnDay` days into the ISO week,
// to the Monday reset). Each member who was in the clan when the week began has `attacks` fights at it and the best
// counts, as depth: how many levels deep the hit reaches into a stack of levels each a fifth tougher than the last
// (`growth`), the first as tough as a new hero's whole fight (`base`). So a hero a thousand times stronger goes about
// 38 levels deeper, not a thousand times as far, and the whole clan counts: its score is its best `counted` members'
// depths together. The top three of each division wear a crown through the next week; from CLAN_TABLE.from, the top
// three of one table.
export const ENDLESS = { name: 'The Endless Hydra', look: 'Abyssal Hydra', zone: 'abyss', base: 100, growth: 1.2, attacks: 2, counted: 15, opensOnDay: 5 };
export const CLAN_DIVISIONS = [
    { id: 'champion', name: 'Champion', min: 7 },
    { id: 'gold', name: 'Gold', min: 5 },
    { id: 'silver', name: 'Silver', min: 3 },
    { id: 'bronze', name: 'Bronze', min: 0 }
];
// One table and three crowns (P-010, the November patch's decision 14). With a handful of clans four divisions crowned
// nearly every one of them, so from the week below there is one table: most levels felled first, the Hydra's depth between
// clans that felled as many, and the crowns go to its 1st, 2nd and 3rd.
// THE DATE IS SET AT THE LANDING: the Monday (UTC) after it, written as YYYY-MM-DD. A week is ranked by the rule of its own id,
// never by today's: a finished week is worked out and kept by the first look after it ends (api/index.js settledRanking), which
// for the last week of divisions is a look in the first week of the table. So the week under way when this lands stays as it
// began, its crowns are the divisions' and are worn through the first table week, and every week kept before stays as kept.
export const CLAN_TABLE = { from: '2026-11-30' };
/** The first week ranked as one table ('2026-W49'). */
export const clanTableWeek = () => isoWeek(Date.parse(`${CLAN_TABLE.from}T00:00:00Z`));
/** Is this week ('2026-W49': week ids sort as strings) ranked as one table? */
export const rankedAsTable = week => week >= clanTableWeek();
/** The day the table begins, in words: '30 November 2026'. */
export const clanTableDay = () => new Date(`${CLAN_TABLE.from}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
/** A week's clans ({ kills, score, name }) as the one table: in its order, each with its `place` from 1. */
export const clanTable = rows => [...rows].sort((a, b) => b.kills - a.kills || b.score - a.score || a.name.localeCompare(b.name)).map((r, i) => ({ ...r, place: i + 1 }));

/** The division of a clan that felled `kills` levels of the week's boss. */
export const divisionOf = kills => CLAN_DIVISIONS.find(d => (Number(kills) || 0) >= d.min) || CLAN_DIVISIONS[CLAN_DIVISIONS.length - 1];
/** The damage it takes to reach `depth` into the Endless Hydra: its first `depth` levels together. */
export const endlessDamageAt = depth => ENDLESS.base * (Math.pow(ENDLESS.growth, Math.max(0, depth)) - 1) / (ENDLESS.growth - 1);
/** A clan's depth from its members' deepest fights: the best ENDLESS.counted of them together (to a tenth), and how many counted. */
export function clanDepthScore(depths) {
    const counted = (depths || []).filter(d => Number.isFinite(d) && d > 0).sort((a, b) => b - a).slice(0, ENDLESS.counted);
    return { score: Math.round(counted.reduce((sum, d) => sum + d, 0) * 10) / 10, counted: counted.length };
}
/** How deep a hit of `damage` reaches into the Endless Hydra: its whole levels and the share of the next (1 = its first level). */
export function endlessDepth(damage) {
    const d = Number(damage);
    if (!(d > 0) || !Number.isFinite(d)) return 0;
    return Math.log(1 + d * (ENDLESS.growth - 1) / ENDLESS.base) / Math.log(ENDLESS.growth);
}

/** The ISO-8601 week of a moment in UTC ('2026-W42'), as the server counts the clan's weeks. */
export function isoWeek(ms) {
    const d = new Date(ms);
    const date = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
    const dayNum = (date.getUTCDay() + 6) % 7;   // Monday 0
    date.setUTCDate(date.getUTCDate() - dayNum + 3);   // the week's Thursday
    const firstThursday = new Date(Date.UTC(date.getUTCFullYear(), 0, 4));
    const week = 1 + Math.round(((date - firstThursday) / 86400000 - 3 + ((firstThursday.getUTCDay() + 6) % 7)) / 7);
    return `${date.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

/**
 * The week's clan boss: the ten lands' rulers in turn, one a week (ISO weeks, as the server counts
 * them, '2026-W41'), each fought on its own land's painting. The name is its look; the server keeps
 * only the boss's health.
 */
export function clanBossFor(week) {
    const n = Number(String(week || '').split('-W')[1]) || 0;
    const zone = ZONES[n % ZONES.length];
    return { name: zone.boss, zone: zone.id, zoneName: zone.name };
}
