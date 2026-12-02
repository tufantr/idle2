// The hero's chronicle: the firsts of a life, each with its date (shown in the Hall's Records). Noted
// from the game's own events as they happen, also while away (the game notes them before deciding
// whether anyone is watching): a new land, a pet, a unique, a dungeon's first clear, a Seal, the first Titan,
// the first prestige and each rank after, a skill at 99; and the story (R33, data/story.js): each Lord's first
// fall with its words, the two acts, the climb's medals and each Ascension. Each first once.
// A land's later rounds (The Weeping Dark II, III...) are not noted: past stage 500 they filled the chronicle with
// repeats (P-119). Past CHRONICLE_MAX a land's later rounds go first, then the oldest, but never the start or the story's turns (STORY_KINDS).

import { rankFor } from '../data/ranks.js';
import { uniqueKey } from '../data/dungeons.js';
import { ACTS, SPEAKING_LORDS, lordWords } from '../data/story.js';

// 240 (200 until Landing 5: a full chronicle then takes the story's turns without dropping a first, and an older game reading it
// back keeps all it had)
export const CHRONICLE_MAX = 240;
export const CHRONICLE_KINDS = new Set(['start', 'zone', 'pet', 'unique', 'dungeon', 'titan', 'prestige', 'rank', 'skill99', 'seal', 'lord', 'act', 'medal', 'ascension', 'unsung']);
/** Entries the cap never drops while others remain: where the story began and its turns. */
const STORY_KINDS = new Set(['start', 'prestige', 'lord', 'act', 'ascension', 'unsung']);

/** The chronicle entry an event makes ({ kind, id }), or null. Reads the state as it is after the event. */
export function chronicleEntry(state, ev) {
    switch (ev.type) {
        case 'zoneReached': return /-\d+$/.test(String(ev.zone)) ? null : { kind: 'zone', id: ev.zone };   // (a land's later round: not again)
        case 'pet': return ev.pet?.id ? { kind: 'pet', id: ev.pet.id } : null;
        case 'unique': return ev.fresh ? { kind: 'unique', id: uniqueKey(ev.item.uniqueId, ev.item.uniqueTier || 1) } : null;   // the first ever found, not a spare
        case 'dungeonSeal': return { kind: 'seal', id: String(ev.tier) };
        case 'dungeonClear': return ev.clears === 1 ? { kind: 'dungeon', id: ev.dungeon } : null;
        case 'titan': return ev.won && state.titan?.kills === 1 ? { kind: 'titan', id: String(ev.level) } : null;
        case 'prestige': {
            const n = state.prestige?.count || 0;
            if (n === 1) return { kind: 'prestige', id: '1' };
            const rank = rankFor(n);
            return rank !== rankFor(n - 1) ? { kind: 'rank', id: rank.name } : null;
        }
        case 'levelUp': return ev.level >= 99 && ev.from < 99 ? { kind: 'skill99', id: ev.skill } : null;
        case 'lordFell': return lordWords(ev.stage) ? { kind: 'lord', id: lordWords(ev.stage).lord } : null;   // a speaking Lord's first fall
        case 'act': return ACTS.some(a => a.id === ev.id) ? { kind: 'act', id: ev.id } : null;
        case 'achievement': return /^deep_\d+$/.test(String(ev.id)) ? { kind: 'medal', id: ev.id } : null;   // the climb's medals
        case 'unsung': return ev.won ? { kind: 'unsung', id: String((ev.n || 0) + 1) } : null;   // the end boss, and each Echo (data/endboss.js)
        case 'ascend': return Number(ev.count) >= 1 ? { kind: 'ascension', id: String(Math.floor(ev.count)) } : null;
        default: return null;
    }
}

/** A land's later round (The Weeping Dark II...), noted before rounds were left out: the first to go past the cap. */
const isRound = e => e.kind === 'zone' && /-\d+$/.test(String(e.id));

/** The chronicle cut to CHRONICLE_MAX: a land's later rounds go first, then the oldest of the rest, the story's turns last. */
export function trimChronicle(list) {
    let over = list.length - CHRONICLE_MAX;
    if (over <= 0) return list;
    for (const drop of [isRound, e => !STORY_KINDS.has(e.kind)]) {
        if (over <= 0) break;
        list = list.filter(e => (over > 0 && drop(e) ? (over--, false) : true));
    }
    return list.length > CHRONICLE_MAX ? list.slice(-CHRONICLE_MAX) : list;
}

/** Note what event `ev` means for the chronicle, at time `now` (a first not yet in it). */
export function noteChronicle(state, ev, now) {
    if (!Array.isArray(state?.chronicle)) return;
    const entry = chronicleEntry(state, ev);
    if (!entry || state.chronicle.some(e => e.kind === entry.kind && e.id === entry.id)) return;
    state.chronicle.push({ t: now, kind: entry.kind, id: String(entry.id) });
    if (state.chronicle.length > CHRONICLE_MAX) state.chronicle = trimChronicle(state.chronicle);
}

/**
 * The story a hero met before it was told (a save from before Landing 5): each speaking Lord already felled and each act
 * already passed, noted once as remembered (`old`: undated, shown apart in the Records), so a veteran can read it all.
 */
export function rememberStory(state, now) {
    if (!Array.isArray(state?.chronicle)) return;
    const has = (kind, id) => state.chronicle.some(e => e.kind === kind && e.id === id);
    const felled = Number(state.combat?.lordsBeaten) || 0;
    const best = Number(state.combat?.bestStage) || 0;
    const add = [];
    for (const act of ACTS) if (best > act.after && !has('act', act.id)) add.push({ t: now, kind: 'act', id: act.id, old: true });
    for (const w of SPEAKING_LORDS) if (w.stage <= felled && !has('lord', w.lord)) add.push({ t: now, kind: 'lord', id: w.lord, old: true });
    if (add.length) state.chronicle = trimChronicle([...state.chronicle, ...add]);
}

/** The Unsung's falls the Chronicle has lost to a page running an older game, which knows no such line: back, the first on its day. */
export function rememberUnsung(state, now) {
    if (!Array.isArray(state?.chronicle)) return;
    const add = [];
    for (let n = 1; n <= (state.unsung?.falls || 0); n++) {
        if (state.chronicle.some(e => e.kind === 'unsung' && e.id === String(n))) continue;
        const day = n === 1 && state.unsung.firstAt > 0 ? Math.min(now, state.unsung.firstAt) : 0;
        add.push(day ? { t: day, kind: 'unsung', id: '1' } : { t: now, kind: 'unsung', id: String(n), old: true });
    }
    if (add.length) state.chronicle = trimChronicle([...state.chronicle, ...add].sort((a, b) => (a.old ? 1 : 0) - (b.old ? 1 : 0) || a.t - b.t));
}
