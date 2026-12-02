// Hunts on the bestiary (R34, the research loop's P-032; Landing 6, December 2026). The stars of the ten lands froze deep in
// the climb: a run starts at a tenth of the best stage, so from best 1,000 no run meets the lands again, and their kinds
// stayed at five or eight defeats (research 014). Now a kind's card in the bestiary sends the hero after it: he goes to the
// stage it stands on, stays there until its next star, and goes back to where he was climbing. A land's hunt takes its
// kinds one after another, each to its last star. It goes on while the player is away, as the fight does.
//
// While he hunts he stays on the stage (combat.farmMode, as "Stay on this stage"), so Auto prestige waits and a monster there
// pays as it does on any stage stayed on: a hunt brings stars, no power. `combat.hunt` is { name, to, back, stay, land }: the
// kind and the defeats its star asks, the stage he left and whether he was staying on it, and the land when the whole of it
// is hunted. A fall or a boss that holds out calls it off; so do a prestige and going to another stage by hand.

import { BESTIARY, KILL_STARS, nextStarAt } from '../data/bestiary.js';
import { enemyForStage, BALANCE } from '../core/formulas.js';
import { BASE } from '../core/modifiers.js';
import { enterCombat, spawnEnemy } from './combat.js';
import { log } from './progress.js';

const LANDS = BESTIARY.filter(g => g.kind !== 'dungeon');
const KINDS = new Map(LANDS.flatMap(g => g.monsters.map(m => [m.name, { ...m, land: g }])));

/** A kind that can be hunted, { name, at, boss, land } (the ladder's: a dungeon's are met in it), or null. */
export const huntKind = name => KINDS.get(name) || null;

const killsOf = (state, name) => state.stats?.killsByMonster?.[name] || 0;

/** Has this run cleared the way to a kind? To its stage, or past it for a boss (one he has yet to beat isn't for hunting). */
const withinReach = (state, kind) => (kind.boss ? kind.at < state.combat.maxStage : kind.at <= state.combat.maxStage);

/** How long one of a kind takes the hero to fell, at his usual damage (ms). */
function felledIn(derived, kind) {
    const swing = derived.atk * (1 + Math.min(BASE.caps.critChance, derived.critChance) * (derived.critDmg - 1));
    return Math.max(1, Math.ceil(enemyForStage(kind.at).hp / Math.max(1, swing))) * derived.attackInterval;
}

/**
 * Why the hero can't hunt a kind now: 'place' (a dungeon's), 'done' (every star), 'far' (this run isn't there yet), 'weak' (one of
 * them takes him longer than a boss's clock: after a build or gear put aside), 'busy' (another fight), or null.
 */
export function huntBlock(state, name, derived = null) {
    const kind = huntKind(name);
    if (!kind) return 'place';
    if (nextStarAt(killsOf(state, name)) === null) return 'done';
    if (!withinReach(state, kind)) return 'far';
    if (derived && felledIn(derived, kind) > BALANCE.combat.bossTimeMs) return 'weak';
    return state.combat.mode === 'stages' ? null : 'busy';
}

/** A land's kinds this run can hunt that still lack a star, in the order they are met. */
export const landPrey = (state, id) => (LANDS.find(g => g.id === id)?.monsters || [])
    .filter(m => nextStarAt(killsOf(state, m.name)) !== null && withinReach(state, m)).sort((a, b) => a.at - b.at);

/** About how long the hero takes to defeat a kind until it has fallen `to` times (ms), at his usual damage. */
export function huntMs(state, derived, name, to = nextStarAt(killsOf(state, name))) {
    const kind = huntKind(name);
    return kind && derived && to > 0 ? Math.max(0, to - killsOf(state, name)) * felledIn(derived, kind) : 0;
}

function setOut(game, kind, to, land) {
    const c = game.state.combat;
    const from = c.hunt || { back: c.stage, stay: !!c.farmMode };   // one hunt turned into another: back to where the first began
    c.hunt = { name: kind.name, to, back: from.back, stay: from.stay, land: land || null };
    c.farmMode = true;
    c.regroupLeft = 0;
    c.pack = null;
    c.stage = kind.at;
    spawnEnemy(game);
    enterCombat(game);
    log(game, `🏹 The hunt is on: ${land ? `${kind.land.name}, ${kind.name} first` : kind.name}.`, 'combat');
    game.emit({ type: 'huntStart', name: kind.name, land: land || null, stage: kind.at });
    game.markDirty();
    return true;
}

const BLOCKED = {
    place: 'Those are met in their dungeon.', done: 'Every star of theirs is earned.',
    far: "This run hasn't come that far yet.", weak: 'He is too weak for those now.', busy: 'Finish the fight you are in first.'
};

/** Hunt one kind, to its next star. True if he set out. */
export function startHunt(game, name) {
    const block = huntBlock(game.state, name, game.derived);
    if (block) { game.emit({ type: 'error', text: BLOCKED[block] }); return false; }
    return setOut(game, huntKind(name), nextStarAt(killsOf(game.state, name)), null);
}

/** Hunt a whole land: each of its kinds in turn, to its last star. True if he set out. */
export function startLandHunt(game, id) {
    const prey = landPrey(game.state, id)[0];
    const block = prey ? huntBlock(game.state, prey.name, game.derived) : 'far';
    if (block) { game.emit({ type: 'error', text: BLOCKED[block] }); return false; }
    return setOut(game, huntKind(prey.name), KILL_STARS.at(-1), id);
}

/** Let go of a hunt where he stands (a fall, a prestige, a stage picked by hand): he stays on a stage only if he did before it. */
export function dropHunt(state) {
    const c = state.combat;
    if (!c.hunt) return false;
    c.farmMode = !!c.hunt.stay;
    c.hunt = null;
    return true;
}

/** The hunt is over: back to the stage he left. */
function goBack(game) {
    const c = game.state.combat;
    const back = c.hunt.back;
    dropHunt(game.state);
    c.stage = Math.max(1, Math.min(c.maxStage, back));
}

/** Stop a hunt before its star, and go back. True if there was one. */
export function stopHunt(game) {
    const c = game.state.combat;
    if (!c.hunt) return false;
    goBack(game);
    if (c.mode === 'stages') spawnEnemy(game);
    game.markDirty();
    return true;
}

/** Called off by the fight itself (a fall, or a boss that held out): back to the stage he left. True if there was a hunt. */
export function callOffHunt(game) {
    const name = game.state.combat.hunt?.name;
    if (!name) return false;
    goBack(game);
    log(game, `🏹 The hunt for ${name} is called off.`, 'info');
    game.emit({ type: 'huntOff', name });
    return true;
}

/**
 * A monster fell (systems/combat.js onEnemyDeath): when it was the last the hunt asked for, on to the land's next kind, or
 * back to the climb. True if the hero goes elsewhere now (the caller spawns what stands there).
 */
export function huntKill(game, enemy) {
    const state = game.state;
    const c = state.combat;
    const h = c.hunt;
    if (!h || c.mode !== 'stages' || enemy.baseName !== h.name || killsOf(state, h.name) < h.to) return false;
    const next = h.land ? landPrey(state, h.land)[0] : null;
    if (next) {
        c.hunt = { ...h, name: next.name, to: KILL_STARS.at(-1) };
        c.stage = next.at;
    } else goBack(game);
    log(game, next ? `🏹 ${h.name}: hunted. Next, ${next.name}.` : `🏹 The hunt is over: ${h.name}. Back to stage ${c.stage}.`, 'combat');
    game.emit({ type: 'hunted', name: h.name, land: h.land, next: next?.name || null, stage: c.stage });
    return true;
}

/** A hunt as a save should hold it: a kind that can be hunted and still lacks the star, whole numbers in range, or null. */
function soundHunt(hunt, state, maxStage) {
    if (!hunt || typeof hunt !== 'object' || !huntKind(hunt.name)) return null;
    const to = Number(hunt.to);
    const back = Math.floor(Number(hunt.back));
    if (!KILL_STARS.includes(to) || killsOf(state, hunt.name) >= to || !(back >= 1)) return null;
    return { name: hunt.name, to, back: Math.min(back, maxStage), stay: hunt.stay === true, land: LANDS.some(g => g.id === hunt.land) ? hunt.land : null };
}

/**
 * A save's hunt as it loads: the one he is on, or none. A page running the older game keeps `combat.hunt` and plays on without it,
 * so it is his only while he stands on its stage, staying there. One that is over (its star won on that page, or broken) sends him
 * back to the climb if that is where he still stands; if he has gone elsewhere since, only the hunt goes.
 */
export function settleHunt(state) {
    const c = state.combat;
    const saved = c.hunt;
    const sound = soundHunt(saved, state, c.maxStage);
    const kind = huntKind(saved?.name);
    const there = c.farmMode === true && c.stage === kind?.at;
    c.hunt = sound && there ? sound : null;
    if (c.hunt || !saved) return;
    if (!kind) { c.farmMode = false; return; }   // (no such kind: he climbs on from where he stands)
    if (!there) return;
    c.farmMode = saved.stay === true;
    c.stage = Math.max(1, Math.min(c.maxStage, Math.floor(Number(saved.back)) || c.maxStage));
}
