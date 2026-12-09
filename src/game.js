// The Game facade: owns the state, drives the tick, and exposes every player action.
// It never touches the DOM, so tools/simulate.mjs and the tests drive it the same way the UI does.

import { createDefaultState, migrateState, clampTimers } from './core/state.js';
import { collectModifiers, deriveStats, isFocused, bonfireLit } from './core/modifiers.js';
import { tickAction, startNodeAction, startSmelting, startCrafting, startAgility, stopAction, resolveAction } from './systems/skilling.js';
import { buyTool } from './systems/tools.js';
import { tickCombat, enterCombat, leaveCombat, clickAttack, setAutoEat, setStage, travelTo, spawnEnemy } from './systems/combat.js';
import { setPotion, setDungeonPotion, setWorkPotion, spendWorkPotion } from './systems/potions.js';
import { equipItem, equipAll, unequipItem, sellItem, sellAllItems, sellResource, buyGoldShopItem, salvageItem, salvageAll, salvageWeaker, toggleLock, setAutoSalvage, buyBagUpgrade, flushSalvageLine, lastUndo, undoLast } from './systems/inventory.js';
import { upgradeJewel, rerollJewel } from './systems/bench.js';
import { reinforceItem, rerollItem, practise } from './systems/anvil.js';
import { doPrestige, prestigePreview, buyPerk, canPrestige, tickAutoPrestige, setAutoPrestige, autoPrestigeIn, autoPrestigeEarned, prestigeReady } from './systems/prestige.js';
import { checkAchievements, checkUnlocks, checkDisclosures, openPlaceOnReturn, bumpStat } from './systems/progress.js';
import { evaluateDisclosures } from './systems/disclosure.js';
import { tickMinigame, startMinigame, resolveMinigame, failMinigame, pumpHeat, tickChallenge, setDragValue, expireMinigames } from './systems/minigame.js';
import { offlineReplay } from './systems/offline.js';
import { claimDaily, dailyReady, accrueDaily } from './systems/daily.js';
import { buyCampUpgrade } from './systems/camp.js';
import { enterDungeon, returnToStages, setDungeonRepeat, keepGoing, endDungeon, assembleUnique, sealDungeons, challengeTitan, giveUpTitan, titanReady, scoreTitanCutShort } from './systems/dungeon.js';
import { startClanFight, giveUpClanFight, clearClanResult, setClanBanner } from './systems/clanfight.js';
import { markChangesTold } from './systems/changes.js';
import { runningFestival, startFestival } from './systems/festivals.js';
import { plant, plantAll, harvest, harvestAll } from './systems/farming.js';
import { buildObstacle, upgradeObstacle } from './systems/agility.js';
import { applyReward } from './systems/social.js';
import { eventStatus, buyEventItem, buyEventCharm, buyFestivalCloak } from './systems/events.js';
import { heroName } from './core/text.js';
import { lookById, lookOpen } from './data/looks.js';
import { capeEarned } from './data/capes.js';
import { noteChronicle } from './systems/chronicle.js';
import { playtestEvent, notePlaytest } from './systems/playtest.js';
import { startTrial, syncWeekly } from './systems/trials.js';
import { trialBite } from './data/trials.js';
import { learnTalent, unlearnTalents, chooseBuild } from './systems/talents.js';
import { startHunt, startLandHunt, stopHunt, dropHunt } from './systems/hunt.js';
import { challengeUnsung, giveUpUnsung, unsungFalls } from './systems/endboss.js';
import { landKnown } from './data/bestiary.js';
import { petHeld, companionPet } from './data/pets.js';
import { buyCharm } from './systems/charms.js';
import { setClanHall, applyHallGifts } from './systems/clanhall.js';
import { doAscend, ascendPreview } from './systems/ascension.js';
import { cleanOptions } from './data/settings.js';

const MAX_TICK_MS = 5000;        // the longest single simulation step; longer gaps are split into steps
// Gaps longer than this are replayed as offline progress (with its welcome-back report). A background
// tab ticks about once a minute, so this sits well above that: those minutes run as ordinary play.
const OFFLINE_GAP_MS = 5 * 60000;
// Attended time (meta.attendedMs) paces the new places (data/unlocks.js): it runs while the page is in
// view (the UI says so with setAttending) or the player gave input in the last ATTEND_INPUT_MS.
const ATTEND_INPUT_MS = 3 * 60000;
// A return after at least this long away opens one place that was waiting (openPlaceOnReturn).
const RETURN_MS = 10 * 60000;
// Events that happen many times a second in combat; they don't warrant re-rendering a tab.
const QUIET_EVENTS = new Set(['hit', 'enemyHit', 'dodge', 'eat']);

/**
 * Time away replayed a slice at a time (systems/offline.js offlineReplay), for a page that draws between slices
 * (main.js catchUp): Game.beginResume and beginGap make one. step(stop) replays slices until stop() says so and
 * says whether the replay is over (`summary` is its report then); finish() replays the rest at once. Meanwhile the
 * game is mid-replay, so whatever acts on it (a tick, an action, a save) finishes the replay first: the game always
 * ends where resumeFromSave, or a tick over the gap, would have taken it in one go.
 */
class CatchUp {
    constructor(game, replay, end) {
        this.game = game;
        this.replay = replay;
        this.end = end;
        this.done = false;
        this.summary = null;
        this.where = null;     // where the replay stands: { from, to, at, mode } (offlineReplay), after a first slice
    }
    step(stop = () => false) {
        while (!this.done) {
            const next = this.replay.next();
            if (next.done) {
                this.done = true;
                this.game.catchingUp = null;
                this.summary = this.end(next.value);
            } else {
                this.where = next.value;
                if (stop()) break;
            }
        }
        return this.done;
    }
    finish() { this.step(); return this.summary; }
}

export class Game {
    constructor(state = null, now = Date.now()) {
        this.state = state ? migrateState(state, now) : createDefaultState(now);
        if (this.state.action && !resolveAction(this.state)) this.state.action = null;   // an order the game no longer takes (forging iron, say)
        this.now = now;
        this.events = [];
        this.revision = 0;     // bumps whenever something visible changes; the UI re-renders on change
        this.silent = false;   // offline replay runs silently and reports a summary instead
        this.catchingUp = null; // the replay of time away under way a slice at a time (CatchUp), if any
        this.attending = true; // the page is in view (the UI sets it; headless runs count as attended)
        this.dirty = true;
        this.derived = null;
        this.mods = null;
        this.recompute();
        // a Titan fight the page closed on is scored as a Give up (its attempt was spent as it began)
        if (state?.combat?.mode === 'titan') scoreTitanCutShort(this, state.combat.enemy);
        if (!this.state.combat.enemy) spawnEnemy(this);
        evaluateDisclosures(this.state); // a loaded save opens with what it has earned, without fanfare
    }

    /** Back from time away: one waiting place opens, and the welcome-back report names it. */
    _returned(summary) {
        if (summary && summary.simulated >= 60000) notePlaytest(this.state, { kind: 'return', what: `${Math.round(summary.simulated / 60000)} min away`, cls: 'minor' }, this.now);
        if (!summary || !(summary.simulated >= RETURN_MS)) return;
        const id = openPlaceOnReturn(this);
        if (id) summary.place = id;
    }

    /** The page is in view, or not (attended time paces the new places; the playtest log notes it). */
    setAttending(on) {
        this._caughtUp();
        if (!!on !== this.attending) notePlaytest(this.state, { kind: on ? 'show' : 'hide', what: '', cls: 'minor' }, this.now);
        this.attending = !!on;
    }
    /** Turn the playtest log on or off (Settings); turning it on starts it afresh. */
    setPlaytestLog(on) {
        this._caughtUp();
        this.state.settings.playtestLog = !!on;
        if (on) { this.state.playtest = []; notePlaytest(this.state, { kind: 'start', what: `best stage ${this.state.combat.bestStage}`, cls: 'minor' }, this.now); }
        this.markDirty();
    }

    /** One of Settings' choices of how the game looks, sounds and reads (data/settings.js): what it doesn't know isn't kept. */
    setOption(key, value) {
        this.state.settings[key] = value;
        cleanOptions(this.state.settings);
        this.markDirty();
    }

    /** One effect on or off, under Reduce motion (data/settings.js EFFECTS). */
    setEffect(id, on) {
        this.setOption('effects', { ...this.state.settings.effects, [id]: on ? undefined : false });
    }

    // ----- infrastructure -----
    emit(event) {
        // (a card shown again for something noted as it happened while away is not noted twice)
        if (!event.replayed) {
            noteChronicle(this.state, event, this.now);   // the hero's story is kept while away too
            playtestEvent(this.state, event, this.now);   // and the playtest log, when it is on
        }
        if (this.silent) return;
        this.events.push(event);
        if (!QUIET_EVENTS.has(event.type)) this.revision++;
    }
    drainEvents() { const e = this.events; this.events = []; return e; }
    markDirty() { this.dirty = true; this.revision++; }

    /** Any click or key press: ends focus (the idle bonus) until the player leaves the game alone again. */
    noteInput(now = Date.now()) {
        if (!Number.isFinite(now)) return;
        this._caughtUp();
        if (now > this.now) this.tick(now); // the time up to this input was still idle: simulate it first
        this.state.meta.lastInputAt = now;
        if (this.derived?.focused) { this.recompute(); this.revision++; }
    }
    recompute() {
        this.state.meta.lastActiveAt = this.now;
        this.mods = collectModifiers(this.state);
        this.derived = deriveStats(this.state, this.mods);
        if (this.state.combat.hp > this.derived.maxHp) this.state.combat.hp = this.derived.maxHp;
        this.dirty = false;
    }

    /** Advance the simulation to `now`. Returns the offline summary if a long gap was replayed. */
    tick(now) {
        if (!Number.isFinite(now)) return null;   // a clock that isn't a number would spoil every time kept
        this._caughtUp();
        let dt = now - this.now;
        if (dt < -5000) {   // the clock was turned back: carry on from the new time (it used to freeze until it caught up)
            clampTimers(this.state, now);
            this.now = now;
            this.markDirty();
            return null;
        }
        if (dt <= 0) return null;
        if (dt > OFFLINE_GAP_MS) return this.beginGap(now).finish();
        this._play(now, dt);
        return null;
    }

    /** Would tick(now) replay a gap as time away (the machine slept, a background tab was paused)? */
    gapAt(now) { return Number.isFinite(now) && now - this.now > OFFLINE_GAP_MS; }

    /** tick(now) over a gap (gapAt) a slice at a time: a CatchUp whose finish() is that tick, or null when there is no gap. */
    beginGap(now) {
        this._caughtUp();
        if (!this.gapAt(now)) return null;
        // Tab was suspended or the machine slept: replay as offline progress from the last active moment.
        this.state.meta.savedAt = this.now;
        this.now = now;
        this.recompute();
        return this._catchUp(offlineReplay(this, now, { minMs: OFFLINE_GAP_MS }), summary => {
            this._returned(summary);
            this._play(now, 0);
            return summary;
        });
    }

    /** The replay under way finished at once, before anything else acts on the game (CatchUp). */
    _caughtUp() { this.catchingUp?.finish(); }
    _catchUp(replay, end) { return (this.catchingUp = new CatchUp(this, replay, end)); }

    /** Play the `dt` ms up to `now` as ordinary play (a gap's end plays none), then what every tick looks at. */
    _play(now, dt) {
        // Work through the gap in steps of at most MAX_TICK_MS: a background tab may only tick once a
        // minute, and every millisecond of it counts.
        do {
            // (in Hold the Line a second at a time, as the replay: a boss that comes on in the middle of a longer step had its stand cut short)
            const step = Math.min(dt, trialBite(this.state).hold ? 1000 : MAX_TICK_MS);
            dt -= step;
            this.now = now - dt;
            this.state.meta.playtimeMs += step;
            if (this.attending || this.now - (this.state.meta.lastInputAt || 0) < ATTEND_INPUT_MS) this.state.meta.attendedMs = (this.state.meta.attendedMs || 0) + step;
            expireMinigames(this);
            if (this.dirty || isFocused(this.state, this.now) !== this.derived.focused || bonfireLit(this.state, this.now) !== this.derived.bonfire || this.eventId(this.now) !== this.derived.event || this.festivalId(this.now) !== this.derived.festival) this.recompute();
            this.state.meta.lastActiveAt = this.now;
            accrueDaily(this.state, this.now);
            syncWeekly(this.state, this.now);   // a new week notes what its Trial's laurel asks (systems/trials.js)
            if (step > 0) {
                const action = resolveAction(this.state);
                if (action) {
                    tickAction(this, step);
                    if (this.state.action && !this.state.action.stalled) spendWorkPotion(this, step);   // its dose runs while he works
                    tickMinigame(this, action.skill);
                    tickChallenge(this, action.skill, step);   // a held game: the heat falls, the band moves, the dish fills
                }
                tickCombat(this, step);
                tickAutoPrestige(this);
            }
        } while (dt > 0);
        flushSalvageLine(this);   // the automatic salvage's line, once its minute is up (systems/inventory.js)

        if (this.dirty) this.recompute();
        checkAchievements(this);
        checkUnlocks(this);
        checkDisclosures(this);
        if (this.dirty) this.recompute();
    }

    /** Apply offline progress from the saved timestamp (call once after loading). */
    resumeFromSave(now) {
        return this.beginResume(now)?.finish() ?? null;
    }

    /** resumeFromSave a slice at a time: a CatchUp whose finish() is resumeFromSave (null for a clock that isn't a number). */
    beginResume(now) {
        if (!Number.isFinite(now)) return null;
        this._caughtUp();
        this.now = now;
        this.recompute();
        return this._catchUp(offlineReplay(this, now), summary => {
            accrueDaily(this.state, now);   // the crates that ripened while away wait now (the welcome-back offers them)
            checkAchievements(this);
            this._returned(summary);
            checkUnlocks(this);
            evaluateDisclosures(this.state);
            if (this.dirty) this.recompute();
            this.state.meta.savedAt = now;
            return summary;
        });
    }

    // ----- player actions (thin wrappers so the UI has one import) -----
    // Each action recomputes derived stats immediately, so callers can read game.derived right after.
    // (A replay under way a slice at a time is finished first: CatchUp.)
    _act(fn) { this._caughtUp(); const result = fn(); if (this.dirty) this.recompute(); return result; }

    /** Name the hero (one line of plain text; '' makes him "You" again). */
    setHeroName(name) { return this._act(() => { this.state.hero.name = heroName(name); this.markDirty(); return true; }); }
    /** Pick the pet that follows the hero into the fight (one found); '' goes back to the default. */
    setCompanion(id) {
        return this._act(() => {
            if (id && !petHeld(this.state, id)) return false;
            this.state.hero.pet = id || '';
            this.markDirty();
            return true;
        });
    }
    /** A gilded pet's coat: gold (`gilt`), or his plain one again (data/pets.js petGilt). A look only. */
    setPetCoat(id, gilt) {
        return this._act(() => {
            if (!this.state.gildedPets?.[id]) return false;
            if (gilt) delete this.state.plainPets[id]; else this.state.plainPets[id] = true;
            // (in `meta` too, which a page running the older game leaves alone: core/state.js)
            if (Object.keys(this.state.plainPets).length) this.state.meta.plainPets = { ...this.state.plainPets }; else delete this.state.meta.plainPets;
            this.markDirty();
            return true;
        });
    }
    /** A pat for the pet (the scene's and the stage's); counted for a secret medal. */
    patPet() { return this._act(() => { if (!companionPet(this.state)) return false; bumpStat(this, 'petPats'); this.markDirty(); return true; }); }
    /** Wear the cape of skill `skill` (data/capes.js), once earned; '' wears the rank's cloak again. */
    setHeroCape(skill) {
        return this._act(() => {
            if (skill && !capeEarned(this.state, skill)) return false;
            this.state.hero.cape = skill || '';
            this.markDirty();
            return true;
        });
    }
    /** Where the hero's portrait stands: a place he knows (data/bestiary.js landKnown), '' for the meadow he began in. */
    setHeroLand(id) {
        return this._act(() => {
            if (id && !landKnown(this.state.stats.killsByMonster, id)) return false;
            this.state.hero.land = id || '';
            this.markDirty();
            return true;
        });
    }
    /** Dress the hero in look `id` (data/looks.js); an unknown id is the first look. */
    setHeroLook(id) {
        return this._act(() => {
            const look = lookById(id);
            if (!lookOpen(this.state, look)) return false;   // earned with a medal not won yet
            this.state.hero.look = look.id;
            this.markDirty();
            return true;
        });
    }
    startNodeAction(skill, node) { return this._act(() => startNodeAction(this, skill, node)); }
    startSmelting(recipe) { return this._act(() => startSmelting(this, recipe)); }
    startCrafting(type, bar, gem) { return this._act(() => startCrafting(this, type, bar, gem)); }
    buyTool(toolId) { return this._act(() => buyTool(this, toolId)); }
    startAgility() { return this._act(() => startAgility(this)); }
    stopAction() { return this._act(() => stopAction(this)); }
    currentAction() { return resolveAction(this.state); }

    enterCombat() { return this._act(() => enterCombat(this)); }
    leaveCombat() { return this._act(() => leaveCombat(this)); }
    /** Into the fight, or out of it; out of a special fight (the Titan's, the clan boss's, the Unsung's) is its Give up (back to what he was doing). */
    toggleCombat() {
        return this._act(() => {
            const c = this.state.combat;
            if (!c.active) return enterCombat(this);
            return c.mode === 'titan' ? giveUpTitan(this) : c.mode === 'clan' ? giveUpClanFight(this) : c.mode === 'unsung' ? giveUpUnsung(this) : leaveCombat(this);
        });
    }
    clickAttack() { return this._act(() => clickAttack(this)); }
    setPotion(id) { return this._act(() => setPotion(this, id)); }
    setDungeonPotion(id) { return this._act(() => setDungeonPotion(this, id)); }
    setWorkPotion(id) { return this._act(() => setWorkPotion(this, id)); }
    setAutoEat(rule) { return this._act(() => setAutoEat(this, rule)); }
    // (a stage picked by hand, or staying on one, lets go of a hunt: systems/hunt.js)
    setStage(stage) { return Number.isFinite(stage) ? this._act(() => { if (this.state.combat.mode !== 'stages') return false; dropHunt(this.state); return setStage(this, stage); }) : false; }
    travel(stage) { return Number.isFinite(stage) ? this._act(() => { const went = travelTo(this, stage); if (went) dropHunt(this.state); return went; }) : false; }   // (refused, in the middle of another fight, it leaves the hunt be)
    setFarmMode(on) { this._caughtUp(); dropHunt(this.state); this.state.combat.farmMode = !!on; }
    /** Hunt a kind of the bestiary to its next star, or a whole land to its last ones; stop, and go back (systems/hunt.js). */
    startHunt(name) { return this._act(() => startHunt(this, name)); }
    startLandHunt(id) { return this._act(() => startLandHunt(this, id)); }
    stopHunt() { return this._act(() => stopHunt(this)); }

    equipItem(id, slot) { return this._act(() => equipItem(this, id, slot)); }
    /** Equip all: the best waiting piece for every slot (systems/inventory.js); how many went on. */
    equipAll() { return this._act(() => equipAll(this)); }
    unequipItem(slot) { return this._act(() => unequipItem(this, slot)); }
    sellItem(id) { return this._act(() => sellItem(this, id)); }
    sellAllItems(rarity) { return this._act(() => sellAllItems(this, rarity)); }
    sellResource(id, amount) { return Number.isFinite(amount) ? this._act(() => sellResource(this, id, amount)) : 0; }
    buyGoldShopItem(id) { return this._act(() => buyGoldShopItem(this, id)); }
    salvageItem(id) { return this._act(() => salvageItem(this, id)); }
    salvageAll(rarity) { return this._act(() => salvageAll(this, rarity)); }
    salvageWeaker() { return this._act(() => salvageWeaker(this)); }
    /** The last sale or salvage, while it can still be taken back (its toast's Undo), else null. */
    lastUndo(id = null) { return lastUndo(this, id); }
    /** Take back the last sale or salvage (`id`: only that one): systems/inventory.js undoLast. */
    undoLast(id = null) { return this._act(() => undoLast(this, id)); }
    buyBagUpgrade(currency = 'gold') { return this._act(() => buyBagUpgrade(this, currency)); }
    reinforceItem(id) { return this._act(() => reinforceItem(this, id)); }
    rerollItem(id) { return this._act(() => rerollItem(this, id)); }
    /** Practise at the anvil: a metal's bars for its mastery alone (systems/anvil.js). */
    practise(bar) { return this._act(() => practise(this, bar)); }
    /** The jeweller's bench (systems/bench.js): a worn piece of jewellery upgraded one level, or its bonuses rerolled. */
    upgradeJewel(id) { return this._act(() => upgradeJewel(this, id)); }
    rerollJewel(id) { return this._act(() => rerollJewel(this, id)); }
    toggleLock(id) { return this._act(() => toggleLock(this, id)); }
    setAutoSalvage(rarity) { return this._act(() => setAutoSalvage(this, rarity)); }

    buyCampUpgrade(id, count) { return this._act(() => buyCampUpgrade(this, id, count)); }

    plant(plot, crop) { return this._act(() => plant(this, plot, crop)); }
    plantAll(crop) { return this._act(() => plantAll(this, crop)); }
    harvest(plot) { return this._act(() => harvest(this, plot)); }
    harvestAll(opts) { return this._act(() => harvestAll(this, opts ?? undefined)); }
    buildObstacle(id) { return this._act(() => buildObstacle(this, id)); }
    upgradeObstacle(slot) { return this._act(() => upgradeObstacle(this, slot)); }
    applyReward(reward) { return reward && typeof reward === 'object' ? this._act(() => applyReward(this, reward)) : null; }
    eventId(now = this.now) { const s = eventStatus(this.state, now); return s.active ? s.event.id : null; }
    /** The calendar festival running for this player, or null (systems/festivals.js). */
    festivalId(now = this.now) { return runningFestival(this.state, now)?.festival.id || null; }
    /** Start a calendar festival now, within its first week (systems/festivals.js). */
    startFestival(id) { return this._act(() => startFestival(this, id)); }
    eventStatus() { return eventStatus(this.state, this.now); }
    buyEventItem(id) { return this._act(() => buyEventItem(this, id)); }
    buyEventCharm(id) { return this._act(() => buyEventCharm(this, id)); }
    /** Buy the running event's festival cloak (data/capes.js), a look to keep. */
    buyFestivalCloak(id = null) { return this._act(() => buyFestivalCloak(this, id)); }

    enterDungeon(id) { return this._act(() => enterDungeon(this, id)); }
    leaveDungeon() { return this._act(() => { if (this.state.combat.mode === 'dungeon') { leaveCombat(this); } }); }
    setDungeonRepeat(on) { this._caughtUp(); return setDungeonRepeat(this, on); }
    /** After a clear: run the dungeon again and again, until the hero leaves. */
    dungeonKeepGoing() { return this._act(() => keepGoing(this)); }
    /** After a clear: end the dungeon, back to the stages. */
    dungeonEnd() { return this._act(() => endDungeon(this)); }
    assembleUnique(id) { return this._act(() => assembleUnique(this, id)); }
    /** Hand in the open tier's eight uniques for its Seal, and open the next tier (systems/dungeon.js). */
    sealDungeons() { return this._act(() => sealDungeons(this)); }
    titanReady() { return titanReady(this.state, this.now); }
    challengeTitan() { return this._act(() => challengeTitan(this)); }
    /** Through the door of the Cradle, to the Unsung or its next Echo (systems/endboss.js). */
    challengeUnsung() { return this._act(() => challengeUnsung(this)); }
    /** Wear the crown it left, or put it by (a look: data/endboss.js). */
    setCrown(on) { return this._act(() => { if (!unsungFalls(this.state)) return false; this.state.hero.crown = !!on; this.markDirty(); return true; }); }
    /** A clan attack: a short fight against the week's clan boss ({ week, hp, maxHp }, the server's; systems/clanfight.js). */
    startClanFight(boss) { return this._act(() => startClanFight(this, boss)); }
    /** The server has the last clan attack: forget it. */
    clearClanResult() { return this._act(() => clearClanResult(this)); }
    /** The "What's new" card was read: every release up to the newest is told (systems/changes.js). */
    seeChanges() { return this._act(() => { if (markChangesTold(this.state)) this.markDirty(); return true; }); }
    setClanBanner(banner) { return this._act(() => setClanBanner(this, banner)); }
    /** The server's word on the clan's hall (null outside a clan): its rooms' bonuses, its banner, the clan's cloak. */
    setClanHall(hall) { return this._act(() => setClanHall(this, hall)); }
    /** The hall's gifts the server says were given, taken out of the bank once each (systems/clanhall.js). */
    applyHallGifts(gifts) { return this._act(() => applyHallGifts(this, gifts)); }

    canPrestige() { return canPrestige(this.state, this.now); }
    /** The dock's Prestige glows: the first as soon as it may be made, a later one at its wall (systems/prestige.js). */
    prestigeReady() { return prestigeReady(this.state, this.now); }
    prestigePreview() { return prestigePreview(this); }
    /** Prestige. With `resume`, a hero who was fighting (or resting to fight on) walks straight into the new run's first fight. */
    prestige(opts) {
        const resume = !!opts?.resume;
        return this._act(() => {
            const fighting = this.state.combat.active || this.state.combat.recovering;
            const done = doPrestige(this);
            if (done && resume && fighting) enterCombat(this);
            return done;
        });
    }
    buyPerk(id) { return this._act(() => buyPerk(this, id)); }
    setAutoPrestige(on) { return this._act(() => setAutoPrestige(this, on)); }
    /** Prestige into a Trial (data/trials.js): the next run plays under its rule. */
    startTrial(id) { return this._act(() => startTrial(this, id)); }
    learnTalent(id, build) { return this._act(() => learnTalent(this, id, build)); }
    unlearnTalents(build) { return this._act(() => unlearnTalents(this, build)); }
    chooseBuild(build) { return this._act(() => chooseBuild(this, build)); }
    buyCharm(id) { return this._act(() => buyCharm(this, id)); }
    /** Ascend (data/ascension.js): a prestige that gives the tokens up for Stars. */
    ascend() { return this._act(() => doAscend(this)); }
    ascendPreview() { return ascendPreview(this); }
    autoPrestigeEarned() { return autoPrestigeEarned(this.state, this.now); }
    /** Milliseconds until the auto-prestige goes for this run, or null while it can't. */
    autoPrestigeIn() { return autoPrestigeIn(this.state, this.now); }

    startMinigame(skill) { return this._act(() => startMinigame(this, skill)); }
    resolveMinigame(skill) { return this._act(() => resolveMinigame(this, skill)); }
    failMinigame(skill) { return this._act(() => failMinigame(this, skill)); }
    pumpHeat(skill) { this._caughtUp(); return pumpHeat(this, skill); }
    setDragValue(skill, value) { this._caughtUp(); return setDragValue(this, skill, value); }

    dailyReady() { return dailyReady(this.state, this.now); }
    claimDaily() { return this._act(() => claimDaily(this)); }

    /** Serialisable snapshot for saving. */
    serialize(now) {
        this._caughtUp();   // (never a game mid-replay: its clock then is the replay's)
        this.state.meta.savedAt = now === undefined ? this.now : now;
        return JSON.stringify(this.state);
    }
}
