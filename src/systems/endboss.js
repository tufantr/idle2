// The Unsung's fight (data/endboss.js says what it is): begun by hand at its door, one boss in one go, like the Titan's, and the
// hero goes back to what he was doing when it ends (systems/resume.js). There is no limit on the tries and nothing is spent on
// one; the run's camp, his food, the combat potion and the War Tree all count, so the time to try is at his wall. It never begins
// by itself, and a reload in the middle ends the try (core/state.js). The most a try took of its health is kept. When it falls: a
// record (core/modifiers.js recordsOf), the first time a medal and a crown, a line in the Chronicle, and the next door shows, a
// round of the strata deeper.

import { UNSUNG, doorAfter, doorName } from '../data/endboss.js';
import { enemyForStage } from '../core/formulas.js';
import { MAX_STAGE } from '../core/state.js';
import { wallStage } from './worth.js';
import { spawnEnemy, enterCombat } from './combat.js';
import { failDungeon, returnToStages, fightPreview, beginRested } from './dungeon.js';
import { doingNow, resumeDoing, FIGHT_NAMES, specialFight } from './resume.js';
import { seen } from './disclosure.js';
import { log, bumpStat } from './progress.js';

/** How many times it has fallen: the Unsung, then each Echo. */
export const unsungFalls = state => Math.max(0, Math.floor(Number(state?.unsung?.falls)) || 0);
/** The door before him: { n, stage, strength }, or null past the stages' end. */
export const unsungDoor = state => doorAfter(unsungFalls(state), MAX_STAGE);
/** Does its door show (shut, at first)? */
export const doorInSight = state => seen(state, 'cradle') || state.combat.bestStage >= UNSUNG.sight;
/** Is it open to him? */
export function doorOpen(state) {
    const door = unsungDoor(state);
    return !!door && (state.combat.bestStage >= door.stage || !!state.settings?.devUnlockAll);
}

/** What waits behind the door, as a monster: a stage boss of the door's strength, its health and its blow multiplied. */
export function unsungEnemy(state, door = unsungDoor(state)) {
    const boss = enemyForStage(wallStage(door?.strength || UNSUNG.from));
    const hp = Math.floor(boss.maxHp * UNSUNG.hp);
    return {
        name: doorName(door?.n || 0), baseName: UNSUNG.name, icon: '👁️', zoneName: UNSUNG.place, zoneTier: boss.zoneTier, stage: boss.stage, boss: true, unsung: true,
        hp, maxHp: hp, worth: boss.worth || boss.maxHp, atk: Math.floor(boss.atk * UNSUNG.blow), interval: boss.interval, timeLimit: UNSUNG.timeMs
    };
}

/**
 * How he stands before the door now, without food, regeneration, lifesteal or strikes: `short`, about how many stages deeper
 * he would have to be to fell it in its time (0: he can), and `seconds` he would last against it.
 */
export function unsungOdds(state, derived, door = unsungDoor(state)) {
    if (!door) return null;
    const enemy = unsungEnemy(state, door);
    const p = fightPreview(derived, enemy);
    const deep = enemyForStage(enemy.stage).maxHp;
    const growth = Math.log(deep / enemyForStage(enemy.stage - 100).maxHp) / 100;   // a stage's, at its depth
    const short = Math.max(0, Math.log(p.killSeconds * 1000 / UNSUNG.timeMs) / growth);
    // its first form to half its health, then the risen one's harder blows
    const first = p.killSeconds * (1 - UNSUNG.riseAt);
    const seconds = p.surviveSeconds <= first ? p.surviveSeconds : first + (p.surviveSeconds - first) / UNSUNG.risenBlow;
    return { short: Number.isFinite(short) ? Math.ceil(short) : Infinity, seconds };
}

/** Through the door: the fight begins at full health. True if it did. */
export function challengeUnsung(game) {
    const state = game.state;
    const c = state.combat;
    if (c.mode === 'unsung') return false;
    if (!doorOpen(state)) {
        const door = unsungDoor(state);
        game.emit({ type: 'error', text: door ? `Its door opens at stage ${door.stage.toLocaleString('en-US')}.` : 'No deeper door has been found.' });
        return false;
    }
    if (specialFight(c.mode)) { game.emit({ type: 'error', text: `Finish the ${FIGHT_NAMES[c.mode]} fight first.` }); return false; }
    const before = doingNow(state);
    if (c.mode === 'dungeon') failDungeon(game, 'you left for the Cradle');
    state.unsung = { ...state.unsung, tries: (state.unsung?.tries || 0) + 1, before };
    c.mode = 'unsung';
    c.dungeon = null;
    c.regroupLeft = 0;
    spawnEnemy(game);
    enterCombat(game);
    beginRested(game);
    c.combo = 0;
    log(game, `👁️ ${UNSUNG.place}: ${c.enemy.name}. ${UNSUNG.timeMs / 1000} seconds.`, 'combat');
    game.markDirty();
    return true;
}

/** A blow has landed (systems/combat.js: a swing, a strike, a Riposte): at its mark or past it the first form is beaten, and it rises, whole for its second, and hits harder. */
export function unsungRises(game) {
    const e = game.state.combat.enemy;
    if (!e?.unsung || e.risen || e.hp > e.maxHp * UNSUNG.riseAt) return false;
    e.risen = true;
    e.hp = Math.floor(e.maxHp * UNSUNG.riseAt);   // (however hard the blow: both its forms are fought)
    e.baseName = UNSUNG.risen;
    e.atk = Math.floor(e.atk * UNSUNG.risenBlow);
    game.emit({ type: 'unsungRises', name: e.name });
    return true;
}

/**
 * The fight is over: it fell (`won`), or `reason` says how it held out ('time', 'fell': the hero did, 'left': Give up or other
 * work). He goes back to what he was doing; returns whether that is fighting.
 */
export function endUnsung(game, won, reason = won ? 'won' : 'time') {
    const state = game.state;
    const enemy = state.combat.enemy;
    const door = unsungDoor(state);
    const dealt = enemy?.unsung ? Math.max(0, Math.min(1, 1 - Math.max(0, enemy.hp) / enemy.maxHp)) : 0;
    const u = state.unsung;
    if (won) {
        u.falls = unsungFalls(state) + 1;
        u.best = 0;   // the next door's is stronger: no try against it yet
        if (!u.firstAt) u.firstAt = game.now;
        if (u.falls === 1) state.hero.crown = true;   // put on as it is won, like a cape
        bumpStat(game, 'unsungFalls');
        keepUnsung(state);
        const next = unsungDoor(state);
        log(game, `👁️ ${enemy.name} falls.${next ? ` Its Echo stands at stage ${next.stage.toLocaleString('en-US')}.` : ''}`, 'achievement');
        game.emit({ type: 'unsung', won: true, reason, n: door?.n || 0, name: enemy.name, tries: u.tries, next: next?.stage || null });
        u.tries = 0;   // (the next door's are its own)
    } else {
        u.best = Math.max(u.best || 0, dealt);
        log(game, `👁️ ${enemy?.name || UNSUNG.name} stands, with ${Math.ceil((1 - dealt) * 100)}% of its health.`, 'combat');
        game.emit({ type: 'unsung', won: false, reason, n: door?.n || 0, name: enemy?.name || UNSUNG.name, dealt });
    }
    const before = u.before;
    u.before = null;
    returnToStages(game);
    if (won) game.recompute();   // the record counts at once
    return resumeDoing(game, before);
}

/** Its falls, kept in `meta` too: a page still running the older game drops what it doesn't know (as the second build and the finds: core/state.js). */
export const keepUnsung = state => { state.meta.unsung = { falls: unsungFalls(state), firstAt: state.unsung.firstAt || 0 }; };

/** Give up the try: it ends by what it took of its health, and he goes back to what he was doing. */
export function giveUpUnsung(game) {
    const c = game.state.combat;
    if (c.mode !== 'unsung' || !c.active) return false;
    endUnsung(game, false, 'left');
    game.markDirty();
    return true;
}
