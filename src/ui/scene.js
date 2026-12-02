// The battle scene: a living stage above the combat tab. It is built once and animated from game
// events (hits, kills, deaths), so the tab's re-renders never interrupt an animation. Everything
// here is presentation: the game state is only read, and the player's clicks go out through
// the `actions` callbacks.

import { festivalById } from '../data/festivals.js';
import { ZONES, zoneForStage, STAGES_PER_ZONE, isBossStage, isLordStage } from '../data/zones.js';
import { clanBossFor, ENDLESS, endlessDepth, endlessDamageAt } from '../data/social.js';
import { clanGuardOpen } from '../systems/clanfight.js';
import { dungeonById, dungeonAt, dungeonTierInfo } from '../data/dungeons.js';
import { RARITIES, PITY_MARKS } from '../data/items.js';
import { laggingSlot, PITY_LAG, isUpgrade, canWear, equipGain } from '../systems/inventory.js';
import { RESOURCES, foodsByHealing } from '../data/resources.js';
import { companionPet } from '../data/pets.js';
import { BALANCE, enemyForStage, goldForKill } from '../core/formulas.js';
import { clanBannerMult } from '../core/modifiers.js';
import { killPayout, packSize } from '../systems/combat.js';
import { titanLevel, foundUnique } from '../systems/dungeon.js';
import { doseMs } from '../systems/potions.js';
import { seen } from '../systems/disclosure.js';
import { specialFight } from '../systems/resume.js';
import { fmt, seconds, duration, escapeHtml as esc, shareInWords, gainParts } from './format.js';
import { sprite, spriteHeight, heroSprite, heroLayers, monsterSpriteKey, itemSpriteKey, resIcon, glyph, petFigure } from './sprites.js';
import { DUNGEON_ART, fightTab } from './features.js';
import { activeTrials, nextTrialTarget } from '../systems/trials.js';
import { combatLevelForXp } from '../core/xp.js';
import { fightSummary } from './announce.js';
import { inSight } from './smallwindow.js';
import { UNSUNG, UNSUNG_WORDS } from '../data/endboss.js';
import { unsungDoor } from '../systems/endboss.js';

const STRIKE_SHARE = shareInWords(BALANCE.combat.manualHitMult);   // a strike's share of an attack, in words

// Backdrop per place: zone ids, each dungeon's own painting (DUNGEON_ART) and the Titan (see style.css, .battle[data-scene]).
const PARTICLES = { meadow: 'motes', forest: 'fireflies', caves: 'sparkles', marsh: 'bubbles', highland: 'rain', ruins: 'bubbles', volcano: 'embers', frost: 'snow', skyreach: 'motes', abyss: 'void', dungeon: 'embers', titan: 'rain',
    warren: 'embers', depths: 'sparkles', stronghold: 'embers', lair: 'embers', citadel: 'void', maw: 'void', necropolis: 'bubbles', hellforge: 'embers',
    // the Abyss's strata (data/strata.js)
    weeping: 'motes', bone: 'motes', ember: 'embers', frozen: 'snow', writhing: 'fireflies', shadow: 'motes', storm: 'rain', starless: 'bubbles',
    iron: 'embers', hollow: 'motes', choir: 'embers', glass: 'sparkles', rot: 'fireflies', rift: 'void', pandemonium: 'embers' };
/** A place's painting: a zone's own, or below the Abyss's first ten stages the stratum's (data/strata.js). */
const landScene = zone => (zone.depth > 0 ? zone.stratum || 'abyss' : zone.id);
const PARTICLE_COUNT = 18;
const ATLAS_CELL = 32;        // a sprite is 32 px before scaling
const MAX_FX_PER_FRAME = 8;   // a background tab catching up can deliver hundreds of hits at once
// The monster flashes at most three times a second (WCAG 2.3.1): strikes come four a second and the hero's own blows
// besides, five flashes a second in all, on up to 90% of the area WCAG allows. A blow sooner than this after the last
// flash knocks it back without the light; its number and its sound come as ever.
const FLASH_GAP_MS = 340;
const SAME_FLASH_MS = 50;      // (a killing blow and the fall it starts light up together: one flash)
const MAX_COINS_IN_FLIGHT = 14;
// Loot worth seeing (playLoot): how long it glows on the ground before it flies off, and its sparks.
const LOOT_HOLD = { rare: 950, epic: 1300, legendary: 2000, mythic: 2600, primal: 3200 };
const LOOT_SPARKS = { rare: 5, epic: 8, legendary: 14, mythic: 20, primal: 28 };
const TOP_RANK = 4;            // legendary and above (Mythic, Primal): the halo, the rays, the name, the moment
const LOOT_GAP = 900;          // the next piece while this one still glows
const LOOT_MAX_QUEUED = 3;     // a tab catching up shows its best few
// the boss's pip on the path, the boss clock and the regroup line
const SKULL = glyph('skull');
const CROWN = sprite('crown', { scale: 0.5, cls: 'res-spr glyph soft' });   // a Lord's stage (data/zones.js LORDS)
const bossName = name => name.replace(/ \((Boss|Lord)\)$/, '');
/** A round of the strata past Pandemonium (data/strata.js) casts its painting in new hues. */
const landHue = zone => (zone?.cycle ? ((zone.cycle - 1) * 47) % 360 : 0);
const CLOCK = glyph('time');
const STAND = glyph('keep');   // Hold the Line: the seconds he has still to stand before a boss can fall
const CAMPFIRE = sprite('campfire', { scale: 0.5, cls: 'soft res-spr' });
const CTA_ICON = sprite('item/Weapon/3', { scale: 0.75, cls: 'soft' });

// One-shot motions, played with the Web Animations API so they layer over the idle loops in
// style.css (which run on an inner element) instead of replacing them. A higher `rank` isn't
// interrupted by a lower one: a monster's entrance isn't cut short by the first hit on it. A monster's
// drop-in (`spawn`) is as long as the game's own (BALANCE.combat.dropInMs): no strike reaches it meanwhile.
const MOVES = {
    lunge:     { ms: 260, rank: 1, frames: [{ transform: 'none' }, { transform: 'translateX(26px) rotate(7deg)', offset: 0.35 }, { transform: 'none' }] },
    lungeLeft: { ms: 260, rank: 1, frames: [{ transform: 'none' }, { transform: 'translateX(-26px) rotate(-7deg)', offset: 0.35 }, { transform: 'none' }] },
    jab:       { ms: 150, rank: 1, frames: [{ transform: 'none' }, { transform: 'translateX(12px) rotate(4deg)', offset: 0.4 }, { transform: 'none' }] },   // the hero's answer to a strike: quick, so taps can follow fast
    // (`dim`: the same move without its flash of light, for a blow that comes too soon after the last flash: foeMayFlash)
    hurt:      { ms: 240, rank: 1, dim: 'hurtDim', frames: [{ transform: 'none', filter: 'none' }, { transform: 'translateX(9px) scale(0.96)', filter: 'brightness(2.4) saturate(0.3)', offset: 0.2 }, { transform: 'none', filter: 'none' }] },
    hurtDim:   { ms: 240, rank: 1, frames: [{ transform: 'none' }, { transform: 'translateX(9px) scale(0.96)', offset: 0.2 }, { transform: 'none' }] },
    crit:      { ms: 360, rank: 1, dim: 'critDim', frames: [{ transform: 'none', filter: 'none' }, { transform: 'translateX(16px) rotate(8deg) scale(0.9)', filter: 'brightness(3) saturate(0)', offset: 0.18 }, { transform: 'translateX(-4px) rotate(-3deg)', offset: 0.55 }, { transform: 'none', filter: 'none' }] },
    critDim:   { ms: 360, rank: 1, frames: [{ transform: 'none' }, { transform: 'translateX(16px) rotate(8deg) scale(0.9)', offset: 0.18 }, { transform: 'translateX(-4px) rotate(-3deg)', offset: 0.55 }, { transform: 'none' }] },
    heroHurt:  { ms: 280, rank: 1, frames: [{ transform: 'none', filter: 'none' }, { transform: 'translateX(-9px)', filter: 'drop-shadow(0 0 10px rgba(239, 68, 68, 0.95)) brightness(1.3)', offset: 0.2 }, { transform: 'none', filter: 'none' }] },
    dodge:     { ms: 340, rank: 1, frames: [{ transform: 'none', opacity: 1 }, { transform: 'translateX(-22px) skewX(-8deg)', opacity: 0.5, offset: 0.4 }, { transform: 'none', opacity: 1 }] },
    cheer:     { ms: 700, rank: 2, frames: [{ transform: 'none', filter: 'none' }, { transform: 'translateY(-14px) scale(1.06)', filter: 'drop-shadow(0 0 14px rgba(125, 255, 178, 0.9))', offset: 0.35 }, { transform: 'none', filter: 'none' }] },
    spawn:     { ms: BALANCE.combat.dropInMs, rank: 2, easing: 'cubic-bezier(.3,1.4,.6,1)', frames: [{ transform: 'translateY(-28px) scale(0.5)', opacity: 0 }, { transform: 'translateY(3px) scale(1.06)', opacity: 1, offset: 0.7 }, { transform: 'none', opacity: 1 }] },
    bossSpawn: { ms: 900, rank: 2, dim: 'bossSpawnDim', frames: [{ transform: 'scale(0.2)', opacity: 0, filter: 'brightness(4)' }, { transform: 'scale(1.2)', opacity: 1, filter: 'brightness(1.6)', offset: 0.55 }, { transform: 'none', opacity: 1, filter: 'none' }] },
    bossSpawnDim: { ms: 900, rank: 2, frames: [{ transform: 'scale(0.2)', opacity: 0 }, { transform: 'scale(1.2)', opacity: 1, offset: 0.55 }, { transform: 'none', opacity: 1 }] },
    // Falls back onto the ground: lifted by the half of the body that would otherwise swing below the feet.
    fallen:    { ms: 1800, rank: 3, frames: [{ transform: 'none' }, { transform: 'translate(-6px, -40%) rotate(-80deg)', offset: 0.18 }, { transform: 'translate(-6px, -40%) rotate(-80deg)', offset: 0.72 }, { transform: 'none' }] },
    shake:     { ms: 380, rank: 1, easing: 'linear', frames: [{ transform: 'none' }, { transform: 'translate(-5px, 2px)' }, { transform: 'translate(5px, -2px)' }, { transform: 'translate(-4px, -1px)' }, { transform: 'translate(3px, 2px)' }, { transform: 'none' }] },
    wounded:   { ms: 700, rank: 1, frames: [{ boxShadow: 'inset 0 0 0 rgba(220, 38, 38, 0)' }, { boxShadow: 'inset 0 0 90px rgba(220, 38, 38, 0.75)', offset: 0.2 }, { boxShadow: 'inset 0 0 0 rgba(220, 38, 38, 0)' }] }
};


/**
 * What came out of a dungeon chest, as pictures with their counts that pop out one after another:
 * the gear kept, the unique's fragments (a silhouette until the unique is owned), essence, the rest.
 */
function chestLoot(ev, state) {
    const d = dungeonAt(ev.dungeon, ev.tier || 1);
    const loot = ev.loot;
    if (!d || !loot) return ev.item ? `<span>${esc(ev.item.name)}</span>` : '';
    const bits = [];
    if (ev.item) {
        const color = ev.item.color || RARITIES.find(r => r.id === ev.item.rarity)?.color || '#e2e8f0';
        bits.push({ pic: sprite(itemSpriteKey(ev.item), { scale: 1, fallback: esc(ev.item.icon || '') }), cls: 'gear', style: `;--r:${esc(color)}`, title: ev.item.name });
    }
    bits.push({ pic: sprite(`uniq/${d.unique}`, { scale: 1, cls: foundUnique(state, d.unique, d.tier) ? '' : 'silhouette' }), count: `×${loot.fragments}`, title: 'Fragments' });
    if (loot.essence) bits.push({ pic: resIcon('essence', { scale: 1 }), count: `+${fmt(loot.essence)}`, title: RESOURCES.essence?.name });
    for (const [id, qty] of Object.entries(loot.materials || {})) bits.push({ pic: resIcon(id, { scale: 1 }), count: `×${fmt(qty)}`, title: RESOURCES[id]?.name });
    return `<span class="chest-loot">${bits.map((b, i) => `<span class="cl ${b.cls || ''}" style="--i:${i}${b.style || ''}" title="${esc(b.title || '')}">${b.pic}${b.count ? `<b>${b.count}</b>` : ''}</span>`).join('')}</span>`;
}

// What stands in the monster's place while the hero waits at a cleared dungeon's chest.
const CHEST = Object.freeze({ chest: true, name: 'The chest', hp: 1, maxHp: 1, interval: 1000 });
const SUMMARY_MS = 1500;      // the fight in words, for screen readers, is written anew this often at most

// Deterministic scatter for the ambient particles (positions, delays, sizes), so the markup is stable.
const PARTICLE_HTML = Array.from({ length: PARTICLE_COUNT }, (_, i) =>
    `<i style="--x:${(i * 53 + 7) % 100}%;--y:${(i * 37 + 11) % 90}%;--d:${((i * 0.73) % 7).toFixed(2)}s;--s:${(0.6 + ((i * 7) % 5) / 5).toFixed(2)};--t:${(0.8 + ((i * 3) % 5) / 10).toFixed(2)}"></i>`
).join('');

/**
 * Builds the scene into `root` and returns its controls.
 * `actions`: { strike() -> bool (a click on the monster; true if it landed), toggle() (enter or leave combat), stage(n) (go to stage n), map() (open the world map),
 *   holdStrike() -> bool (Settings' hold to strike on), strikeGapMs() (the least time between strikes) }.
 */
export function createScene(root, actions) {
    root.innerHTML = `
    <section class="battle" data-scene="meadow" data-particles="motes" aria-label="The fight">
        <h2 class="sr-only">The fight in words</h2>
        <p class="sr-only battle-words"></p>
        <div class="battle-sky"></div>
        <div class="battle-far"></div>
        <div class="battle-near"></div>
        <div class="battle-particles" aria-hidden="true">${PARTICLE_HTML}</div>
        <header class="battle-top">
            <div class="battle-title">
                <button type="button" class="battle-zone" disabled></button>
                <span class="battle-sub"><span class="battle-stage"></span><span class="battle-trial" hidden></span><span class="battle-hunt" hidden></span><span class="battle-regroup" hidden></span></span>
            </div>
            <ol class="stage-path" aria-label="Stages in this zone"></ol>
        </header>
        <div class="battle-field">
            <div class="fighter hero">
                <div class="fighter-bars"><span class="fbar-text"></span><div class="fbar"><i class="trail"></i><i class="fill"></i></div></div>
                <div class="fighter-stand"><span class="campfire" aria-hidden="true">${sprite('campfire', { scale: 1, fallback: '🔥' })}</span><span class="pet-figure" aria-hidden="true"></span><div class="fighter-sprite"><span class="hero-figure"></span></div></div>
                <div class="fighter-name"></div>
                <div class="fighter-meta"></div>
                <div class="attack-bar" aria-hidden="true"><i></i></div>
            </div>
            <div class="fighter foe" role="button" tabindex="0">
                <div class="fighter-bars"><span class="fbar-text"></span><div class="fbar"><i class="trail"></i><i class="fill"></i></div></div>
                <div class="fighter-stand"><div class="fighter-sprite"><span class="foe-aura"></span><span class="foe-icon"></span></div></div>
                <div class="fighter-name"></div>
                <div class="fighter-meta"></div>
                <div class="attack-bar" aria-hidden="true"><i></i></div>
                <div class="boss-clock" hidden><i></i><span></span></div>
            </div>
            <div class="fx-layer" aria-hidden="true"></div>
        </div>
        <div class="battle-banner"></div>
        <div class="battle-combo" hidden><b></b><span>Combo</span><em></em></div>
        <button class="battle-cta" type="button" hidden>${sprite('item/Weapon/3', { scale: 0.75, cls: 'soft' })} Enter combat</button>
    </section>`;

    const $ = sel => root.querySelector(sel);
    const el = {
        battle: $('.battle'), words: $('.battle-words'), zone: $('.battle-zone'), stage: $('.battle-stage'), trial: $('.battle-trial'), hunt: $('.battle-hunt'), regroup: $('.battle-regroup'), path: $('.stage-path'),
        hero: $('.hero'), heroStand: $('.hero .fighter-stand'), heroSprite: $('.hero .fighter-sprite'), petFigure: $('.hero .pet-figure'), heroFigure: $('.hero-figure'), heroBar: $('.hero .fill'), heroTrail: $('.hero .trail'), heroText: $('.hero .fbar-text'),
        heroName: $('.hero .fighter-name'), heroMeta: $('.hero .fighter-meta'), heroAtk: $('.hero .attack-bar i'),
        foe: $('.foe'), foeStand: $('.foe .fighter-stand'), foeSprite: $('.foe .fighter-sprite'), foeBar: $('.foe .fill'), foeTrail: $('.foe .trail'), foeText: $('.foe .fbar-text'),
        foeName: $('.foe .fighter-name'), foeMeta: $('.foe .fighter-meta'), foeIcon: $('.foe-icon'), foeAtkBar: $('.foe .attack-bar'), foeAtk: $('.foe .attack-bar i'),
        clock: $('.boss-clock'), clockBar: $('.boss-clock i'), clockText: $('.boss-clock span'),
        fx: $('.fx-layer'), banner: $('.battle-banner'), combo: $('.battle-combo'), comboN: $('.battle-combo b'), comboBuffs: $('.battle-combo em'), cta: $('.battle-cta')
    };
    let lastEnemy = null;
    let preview = null;       // the monster waiting on this stage before the first fight
    let quiet = true;         // the next monster appears without an entrance (first frame, back from another tab)
    let lastPathKey = '';
    let lastHeroLayers = '';  // the hero is redrawn only when his gear (or the size of the stage) changes
    let lastPet = '';         // and his pet only when it changes
    let lastFoeScale = 0;     // the monster is redrawn when the stage changes size
    let lastBossScale = 0;    // (a boss when its room does)
    let bannerTimer = 0;
    let fxBudget = MAX_FX_PER_FRAME;
    let coinsInFlight = 0;
    let anchors = null;       // where the fighters stand in the effects layer, measured once per frame when needed
    // The pale "damage trail" behind each health bar: it holds for a moment after a hit, then slides down.
    const trails = { hero: { shown: 100, last: 100, holdUntil: 0 }, foe: { shown: 100, last: 100, holdUntil: 0 } };
    let lastFrameAt = 0;
    const running = new WeakMap();
    const reduced = () => document.body.classList.contains('reduced-motion') || !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const quietNow = () => !inSight() || reduced();
    // Where the scene is now: the page, or the small window it can be moved into (ui/smallwindow.js), which has its own size.
    const here = () => root.ownerDocument;
    const view = () => here().defaultView || window;
    const poppedOut = () => here() !== document;
    const wanted = id => actions.effect?.(id) !== false;   // an effect Settings hasn't turned off (data/settings.js EFFECTS)

    // Text and markup writes only when something changed, so a frame costs next to nothing.
    const setText = (node, text) => { if (node.textContent !== text) node.textContent = text; };
    const setMarkup = (node, html) => { if (node.__html !== html) { node.innerHTML = html; node.__html = html; } };

    function move(node, name) {
        if (!node?.animate || quietNow()) return;
        let m = MOVES[name];
        const current = running.get(node);
        if (current && current.anim.playState === 'running') {
            if (current.rank > m.rank) return;
            current.anim.cancel();
        }
        if (m.dim && node === el.foeSprite && !foeMayFlash()) m = MOVES[m.dim];
        running.set(node, { anim: node.animate(m.frames, { duration: m.ms, easing: m.easing || 'ease-out' }), rank: m.rank });
    }

    /** May the monster flash now? Yes once FLASH_GAP_MS have passed since its last flash began (or in the same moment). */
    let foeFlashAt = -Infinity;
    function foeMayFlash() {
        const now = performance.now();
        if (now - foeFlashAt < SAME_FLASH_MS) return true;
        if (now - foeFlashAt < FLASH_GAP_MS) return false;
        foeFlashAt = now;
        return true;
    }

    /** The fighters' spots in % of the effects layer: x (centre), top (head room), mid and bottom (feet). */
    function anchor() {
        if (anchors) return anchors;
        const f = el.fx.getBoundingClientRect();
        const at = node => {
            const b = node.getBoundingClientRect();
            return { x: (b.left + b.width / 2 - f.left) / f.width * 100, top: (b.top - f.top) / f.height * 100, mid: (b.top + b.height / 2 - f.top) / f.height * 100, bottom: (b.bottom - f.top) / f.height * 100 };
        };
        anchors = f.width && f.height
            ? { hero: at(el.heroStand), foe: at(el.foeStand) }
            : { hero: { x: 25, top: 25, mid: 50, bottom: 80 }, foe: { x: 75, top: 25, mid: 50, bottom: 80 } };
        return anchors;
    }
    const jitter = spread => (Math.random() - 0.5) * spread;

    /**
     * How big the fighters are drawn, in whole pixels per sprite pixel: 4 on a desktop and 3 on a
     * phone in the page; while the fight fills the screen (body.battle-full) they grow with it.
     */
    function fighterScale() {
        if (poppedOut()) return Math.max(1, Math.min(5, standRoom() > 2 ? standRoom() - 1 : standRoom()));   // as the small window has room, a boss one size up
        const phone = !!window.matchMedia?.('(max-width: 600px)').matches;
        const short = !!window.matchMedia?.('(max-height: 560px)').matches;   // a phone on its side
        if (!document.body.classList.contains('battle-full')) return phone || short ? 3 : 4;
        // The stand's height follows the scene's (style.css); a boss is one size up and should fit it too.
        // A short window draws them smaller rather than over their health bars.
        const fit = Math.floor((el.foeStand.clientHeight || 0) / ATLAS_CELL) - 1;
        return Math.max(Math.min(short ? 2 : phone ? 3 : 4, standRoom()), 2, Math.min(phone ? 4 : 6, fit));
    }
    /** How many sprite cells the stand holds, one on another (half a cell may stick out: sprites have bare edges). */
    const standRoom = () => Math.floor(((el.foeStand.clientHeight || 0) + ATLAS_CELL / 2) / ATLAS_CELL);
    /** A boss is drawn one size up, where the stand has room for it (a short window keeps it at the others' size). */
    function bossScale(scale) {
        // in the page as on the full screen: drawn one size up regardless, its head covered its own health
        return Math.max(scale, Math.min(scale + 1, standRoom()));
    }

    /** A figure taller than a cell (the Unsung's: sprites.js spriteHeight) is drawn as big as the stand has room for, like the others. */
    function fitTall(key, scale) {
        const high = key ? spriteHeight(key) : ATLAS_CELL;
        return high > ATLAS_CELL ? Math.max(1, Math.min(scale, Math.floor(((el.foeStand.clientHeight || 0) + ATLAS_CELL / 2) / high))) : scale;
    }

    function trailFor(t, pct, now, dt) {
        if (pct < t.last - 0.01) t.holdUntil = now + 320;
        t.last = pct;
        if (pct >= t.shown) t.shown = pct;
        else if (now >= t.holdUntil) t.shown = Math.max(pct, t.shown - dt * 0.09);
        return t.shown;
    }
    function resetTrail(t, pct) { t.shown = t.last = pct; t.holdUntil = 0; }

    function spawnFx(className, html, x, y, ms = 900) {
        if (quietNow() || fxBudget <= 0) return null;
        // the numbers and words that float up (not the clan boss's "Strike now!", which tells when to strike)
        if (/^(dmg|drop-pop)\b/.test(className) && !className.includes('guard-cue') && !wanted('numbers')) return null;
        fxBudget--;
        const node = document.createElement('div');
        node.className = className;
        node.innerHTML = html;
        node.style.left = `${x}%`;
        node.style.top = `${y}%`;
        el.fx.appendChild(node);
        setTimeout(() => node.remove(), ms);
        return node;
    }

    function banner(html, kind = '', ms = 1800) {
        actions.say?.(html);   // (and in words, for a screen reader: main.js's announcer)
        el.banner.innerHTML = html;
        el.banner.className = `battle-banner ${kind}`;
        void el.banner.offsetWidth; // restart the entrance when a banner replaces another
        el.banner.classList.add('show');
        clearTimeout(bannerTimer);
        bannerTimer = setTimeout(() => el.banner.classList.remove('show'), ms);
    }

    /** Coins from the monster to the gold counter in the header (in the small window, which has none, to the hero). */
    function coinBurst(count) {
        if (quietNow() || !wanted('coins')) return;
        const target = poppedOut() ? el.heroSprite : document.querySelector('.chip.gold b');
        if (!target) return;
        const from = el.foeSprite.getBoundingClientRect();
        const to = target.getBoundingClientRect();
        if (!from.width || !to.width) return;
        for (let i = 0; i < count && coinsInFlight < MAX_COINS_IN_FLIGHT; i++) {
            coinsInFlight++;
            const coin = document.createElement('div');
            coin.className = 'flying-coin';
            coin.innerHTML = sprite('gold', { scale: 1, fallback: '🪙' });
            const x0 = from.left + from.width / 2 + (Math.random() - 0.5) * 40;
            const y0 = from.top + from.height / 2 + (Math.random() - 0.5) * 30;
            coin.style.left = `${x0}px`;
            coin.style.top = `${y0}px`;
            here().body.appendChild(coin);
            const dx = to.left + to.width / 2 - x0;
            const dy = to.top + to.height / 2 - y0;
            const anim = coin.animate([
                { transform: 'translate(0, 0) scale(0.6)', opacity: 0 },
                { transform: `translate(${(Math.random() - 0.5) * 70}px, -50px) scale(1.15)`, opacity: 1, offset: 0.3 },
                { transform: `translate(${dx}px, ${dy}px) scale(0.55)`, opacity: 0.9 }
            ], { duration: 700 + i * 80, easing: 'cubic-bezier(.45,0,.35,1)' });
            const done = () => {
                coinsInFlight = Math.max(0, coinsInFlight - 1);
                coin.remove();
                const chip = target.closest('.chip');
                chip?.animate?.([{ transform: 'scale(1)' }, { transform: 'scale(1.12)', boxShadow: '0 0 18px rgba(251, 191, 36, 0.6)' }, { transform: 'scale(1)' }], { duration: 260 });
            };
            anim.onfinish = done;
            anim.oncancel = done;
        }
    }

    // ---------- loot ----------
    // A piece worth seeing (rare or better, an upgrade, the first sword) pops out of the falling monster in an
    // arc, bounces, and glows on the ground in its rarity's colour: a ring for rare, a pillar for epic, a tall
    // gold pillar with rays for legendary. An upgrade says what it does ("▲ +38% attack"). Then it flies to the
    // fight's ▲ Equip (an upgrade), the phone's Inventory button, or into the hero's hands. A legendary upgrade
    // also gets a moment: gold at the screen's edges and the fight holding its breath (main.js shows its card).
    // The owner, October 2026: a good drop should be felt. One at a time, the best first.
    const lootQueue = [];
    let lootBusy = false;

    /** What the scene makes of a dropped piece: { tier, color, rank, upgrade } or null for a plain one. */
    function lootLook(item, state, first = false) {
        const rank = RARITIES.findIndex(r => r.id === item.rarity);
        const upgrade = !first && canWear(state, item) && isUpgrade(state, item);
        if (first) return { tier: 'rare', color: '#fcd34d', rank: 2, upgrade: false };   // the first sword rises like a rare find
        if (rank < 2 && !upgrade) return null;   // a plain piece: the bag counts it
        return { tier: rank >= 2 ? RARITIES[rank].id : 'upgrade', color: rank >= 2 ? RARITIES[rank].color : '#4ade80', rank, upgrade };
    }

    /** The colour the falling monster flashes: its best piece worth seeing (the kill comes after the drops). */
    function lootShine(ev, game) {
        let best = null;
        for (const dr of ev.drops || []) {
            if (!dr.item || !dr.kept) continue;
            const look = lootLook(dr.item, game.state, game.state.stats.kills === 1);
            if (look && (!best || look.rank > best.rank)) best = look;
        }
        return best && !quietNow() ? best.color : '';
    }

    function queueLoot(ev, game) {
        const look = lootLook(ev.item, game.state, !!ev.first);
        if (!look || quietNow() || root.hidden) return;   // (the toast and the log keep the record)
        lootQueue.push({ item: ev.item, ...look, gain: look.upgrade ? equipGain(game.state, ev.item) : null });
        lootQueue.sort((a, b) => b.rank + (b.upgrade ? 0.5 : 0) - (a.rank + (a.upgrade ? 0.5 : 0)));
        lootQueue.length = Math.min(lootQueue.length, LOOT_MAX_QUEUED);
        if (!lootBusy) { lootBusy = true; setTimeout(nextLoot, 220); }   // after the monster's flash
    }

    function nextLoot() {
        const entry = lootQueue.shift();
        if (!entry || quietNow() || root.hidden) { lootQueue.length = 0; lootBusy = false; return; }
        playLoot(entry);
        setTimeout(nextLoot, LOOT_GAP);
    }

    /** The biggest gain of an upgrade, in words: "+38% attack". */
    function topGain(gain) {
        const up = gainParts(gain).filter(p => p.up);
        if (!up.length) return '';
        const order = ['attack', 'defence', 'health'];
        const value = p => { const k = order.find(w => p.text.endsWith(w)); return k === 'attack' ? gain.atk : k === 'defence' ? gain.def : gain.hp; };
        return up.reduce((a, b) => (value(b) > value(a) ? b : a)).text;
    }

    function playLoot({ item, tier, color, rank, upgrade, gain }) {
        const box = el.fx.getBoundingClientRect();
        if (!box.width || !box.height) return;
        const { foe } = anchor();
        const lx = Math.min(90, Math.max(10, foe.x - 9));   // on the ground in front of where the monster stood
        const ly = foe.bottom - 2;
        const sy = foe.bottom - (foe.bottom - foe.top) * 0.45;   // out of its body
        const dx = (foe.x - lx) / 100 * box.width;
        const dy = (sy - ly) / 100 * box.height;
        const scale = Math.max(2, Math.round(fighterScale() / 2));
        const big = rank >= 2 && tier !== 'upgrade';
        const sparks = big ? Array.from({ length: LOOT_SPARKS[tier] }, (_, i) => {
            const a = i * 360 / LOOT_SPARKS[tier] + Math.random() * 24;
            return `<i class="loot-spark" style="--a:${a.toFixed(0)}deg;--far:${Math.round(30 + Math.random() * 34)}px;--t:${(0.55 + Math.random() * 0.5).toFixed(2)}s"></i>`;
        }).join('') : '';
        const words = upgrade ? topGain(gain) : '';
        const node = document.createElement('div');
        node.className = `loot r-${tier}${rank >= TOP_RANK ? ' top' : ''}`;
        node.style.left = `${lx}%`;
        node.style.top = `${ly}%`;
        node.style.setProperty('--r', color);
        node.style.setProperty('--fh', `${Math.round(box.height)}px`);
        node.style.setProperty('--ih', `${32 * scale}px`);
        const legendary = rank >= TOP_RANK;   // (Mythic and Primal too)
        const said = [legendary ? `<em class="loot-rarity">${esc(RARITIES[rank].name)}</em>` : '', words ? `<b class="loot-gain">▲ ${esc(words)}</b>` : ''].join('');
        node.innerHTML = `${legendary ? '<i class="loot-halo"></i>' : ''}<i class="loot-ground"></i>${big ? '<i class="loot-pillar"></i>' : ''}${legendary ? '<i class="loot-rays"></i>' : ''}${sparks}`
            + `<span class="loot-item">${sprite(itemSpriteKey(item), { scale, fallback: esc(item.icon) })}</span>${said ? `<span class="loot-words">${said}</span>` : ''}`;
        el.fx.appendChild(node);
        const piece = node.querySelector('.loot-item');
        const turn = rank >= 3 ? 360 : 0;
        piece.animate([
            { transform: `translate(calc(-50% + ${dx.toFixed(1)}px), ${dy.toFixed(1)}px) scale(0.35) rotate(0deg)`, opacity: 0 },
            { opacity: 1, offset: 0.12 },
            { transform: `translate(calc(-50% + ${(dx * 0.45).toFixed(1)}px), ${(Math.min(dy, 0) - 72).toFixed(1)}px) scale(1.08) rotate(${turn / 2}deg)`, offset: 0.48 },
            { transform: `translate(-50%, 0) scale(1) rotate(${turn}deg)`, offset: 0.78 },
            { transform: `translate(-50%, -12px) scale(1) rotate(${turn}deg)`, offset: 0.89 },
            { transform: `translate(-50%, 0) scale(1) rotate(${turn}deg)`, opacity: 1 }
        ], { duration: 640, easing: 'ease-out', fill: 'forwards' });
        setTimeout(() => {
            if (!node.isConnected) return;
            node.classList.add('landed');
            if (legendary && upgrade) radiance(color);
        }, 560);
        setTimeout(() => flyLoot(node, piece, item, upgrade, color), 640 + (LOOT_HOLD[tier] || 700));
    }

    /** A legendary (or better) upgrade: its colour at the screen's edges, the fight holding its breath a moment. */
    function radiance(color = '#fcd34d') {
        actions.sound?.('radiance');
        const flash = document.createElement('div');
        flash.className = 'loot-flash';
        flash.style.setProperty('--r', color);
        here().body.appendChild(flash);
        setTimeout(() => flash.remove(), 1100);
        el.battle.classList.add('slowmo');
        setTimeout(() => el.battle.classList.remove('slowmo'), 650);
    }

    /** Where a piece goes: the fight's ▲ Equip for this very piece, else the phone's Inventory button, else his hands. */
    function lootTarget(item, upgrade) {
        const shown = node => {
            if (!node || !node.isConnected) return null;
            const r = node.getBoundingClientRect();
            return r.width && r.height && r.bottom > 0 && r.top < innerHeight ? node : null;
        };
        if (poppedOut()) return el.heroSprite;   // (the page's buttons are in another window)
        return (upgrade && shown(document.querySelector(`.dock-equip[data-item="${Number(item.id)}"]`)))
            || shown(document.querySelector('.hot-btn[onclick*="\'inventory\'"]'))
            || el.heroSprite;
    }

    function flyLoot(node, piece, item, upgrade, color) {
        if (!node.isConnected) return;
        node.classList.add('leaving');   // the glow fades as the piece leaves
        setTimeout(() => node.remove(), 450);
        const target = lootTarget(item, upgrade);
        const from = piece.getBoundingClientRect();
        const to = target.getBoundingClientRect();
        if (quietNow() || !from.width || !to.width) return;
        const flyer = document.createElement('div');
        flyer.className = 'flying-loot';
        flyer.innerHTML = piece.innerHTML;
        flyer.style.setProperty('--r', color);
        const x0 = from.left + from.width / 2;
        const y0 = from.top + from.height / 2;
        flyer.style.left = `${x0}px`;
        flyer.style.top = `${y0}px`;
        here().body.appendChild(flyer);
        piece.style.visibility = 'hidden';
        const hands = target === el.heroSprite;
        const dx = to.left + to.width / 2 - x0;
        const dy = to.top + to.height * (hands ? 0.55 : 0.5) - y0;
        const anim = flyer.animate([
            { transform: 'translate(-50%, -50%) scale(1)', opacity: 1 },
            { transform: `translate(calc(-50% + ${(dx * 0.4).toFixed(1)}px), calc(-50% + ${(Math.min(0, dy) - 64).toFixed(1)}px)) scale(1.12)`, offset: 0.4 },
            { transform: `translate(calc(-50% + ${dx.toFixed(1)}px), calc(-50% + ${dy.toFixed(1)}px)) scale(${hands ? 0.3 : 0.55})`, opacity: hands ? 0.2 : 0.95 }
        ], { duration: 640, easing: 'cubic-bezier(.45,0,.35,1)' });
        anim.onfinish = () => { flyer.remove(); arrive(hands ? el.heroSprite : lootTarget(item, upgrade), color, hands); };
        anim.oncancel = () => flyer.remove();
    }

    /** It lands: a ring where it went (its own node: the dock is redrawn every second), and a soft sound. */
    function arrive(target, color, hands) {
        actions.sound?.('pickup');
        if (hands) { move(el.heroSprite, 'cheer'); return; }
        const r = target.getBoundingClientRect();
        if (!r.width) return;
        const ring = document.createElement('div');
        ring.className = 'loot-arrive';
        ring.style.cssText = `left:${r.left + r.width / 2}px;top:${r.top + r.height / 2}px;width:${Math.max(44, r.width)}px;height:${Math.max(44, r.height)}px;--r:${color}`;
        here().body.appendChild(ring);
        setTimeout(() => ring.remove(), 750);
    }

    let wordsAt = -Infinity;  // when the fight in words was last written
    let sceneDrawn = false;   // the first draw sets the place without fading it in
    let lastTick = 0;         // the boss clock's last second ticked
    let lastGuard = false;    // the clan boss's guard was down at the last frame

    // A few stages before a new land (a zone, or a stratum of the Abyss), fetch its painting, so stepping
    // into it shows it at once.
    const preloaded = new Set();
    function preloadNextLand(state) {
        const c = state.combat;
        if (c.mode !== 'stages') return;
        const scene = landScene(zoneForStage(c.stage + 3));
        if (preloaded.has(scene)) return;
        preloaded.add(scene);
        const img = new Image();
        img.decoding = 'async';
        img.src = `assets/paint/${scene}.webp`;
    }

    function sceneFor(state) {
        const c = state.combat;
        if (c.mode === 'titan') return 'titan';
        if (c.mode === 'unsung') return UNSUNG.art;
        if (c.mode === 'clan') return landScene(ZONES.find(z => z.id === (state.clanFight?.endless ? ENDLESS.zone : clanBossFor(state.clanFight?.week).zone)) || ZONES[0]);   // the week's boss on its own land (the Endless Hydra in the Abyss)
        if (c.mode === 'dungeon') return DUNGEON_ART[c.dungeon?.id] || 'dungeon';
        return landScene(zoneForStage(c.stage));
    }

    function currentEnemy(state) {
        const c = state.combat;
        if (c.mode === 'dungeon' && !c.enemy && c.dungeon?.choiceLeft > 0) return CHEST;   // the run won: its chest stands there
        if (c.enemy && (c.mode !== 'stages' || c.enemy.stage === c.stage)) return c.enemy;
        if (!preview || preview.stage !== c.stage) preview = enemyForStage(c.stage);
        return preview;
    }

    function renderPath(state) {
        const c = state.combat;
        let nodes;
        if (c.mode === 'dungeon') {
            // a run's rooms as the portraits of who waits in them: beaten ones grey, a kind never met a silhouette
            const d = dungeonAt(c.dungeon?.id, c.dungeon?.tier);
            const total = d ? d.monsters.length + 1 : 1;
            const at = c.dungeon?.index || 0;
            const kills = state.stats.killsByMonster || {};
            nodes = Array.from({ length: total }, (_, i) => {
                const name = d ? (i < d.monsters.length ? d.monsters[i].name : d.boss.name) : '';
                const st = i < at ? 'done' : i === at ? 'now' : 'next';
                const met = st !== 'next' || (kills[name] || 0) > 0;
                const boss = i === total - 1;
                return { label: i + 1, state: st, boss, portrait: name ? sprite(`mon/${name}`, { scale: 0.75, cls: `soft${met ? '' : ' silhouette'}` }) : '', title: `${boss ? 'The boss' : `Room ${i + 1}`}${met && name ? `: ${name}` : ''}` };
            });
        } else if (c.mode === 'titan') {
            nodes = [{ label: 'T', state: 'now', boss: true, title: 'The Titan', portrait: sprite(monsterSpriteKey(c.enemy) || 'titan/0', { scale: 0.75, cls: 'soft' }) }];
        } else if (c.mode === 'unsung') {
            nodes = [{ label: 'U', state: 'now', boss: true, title: c.enemy?.name || UNSUNG.name, portrait: sprite(`mon/${UNSUNG.name}`, { scale: 0.5, cls: 'soft' }) }];
        } else if (c.mode === 'clan') {
            nodes = [{ label: 'C', state: 'now', boss: true, title: 'The clan boss', portrait: sprite(`mon/${c.enemy?.baseName || ''}`, { scale: 0.75, cls: 'soft', fallback: '' }) }];
        } else {
            const start = Math.floor((c.stage - 1) / STAGES_PER_ZONE) * STAGES_PER_ZONE + 1;
            // The bosses' due (data/items.js PITY_MARKS): a gold ring round the boss fills a mark with each
            // boss at the hero's frontier that left no upgrade; it shows where the marks count.
            const pity = seen(state, 'pity') && laggingSlot(state, zoneForStage(c.stage)).ratio < PITY_LAG ? c.pity || 0 : null;
            // a pack on new ground (systems/combat.js packSize): pips under the stage, gold for each monster beaten
            const pack = packSize(state);
            const beaten = c.pack?.stage === c.stage ? c.pack.killed : 0;
            nodes = Array.from({ length: STAGES_PER_ZONE }, (_, i) => {
                const s = start + i;
                const boss = isBossStage(s);
                const lord = boss && isLordStage(s) && s > (c.lordsBeaten || 0);   // a Lord whose due is still to come
                const due = boss && pity !== null ? ` · ${pity} of ${PITY_MARKS} marks toward a sure piece of gear` : '';
                const here = s === c.stage && pack > 1;
                return { label: s, state: s === c.stage ? 'now' : s <= c.maxStage ? 'done' : 'next', boss, lord, go: s !== c.stage && s <= c.maxStage,
                    title: `${lord ? 'A Lord · its first fall leaves a sure piece of top gear · ' : boss ? 'Boss · ' : ''}Stage ${s}${due}${here ? ` · a pack of ${pack}, ${beaten} beaten` : ''}`, pity: boss && pity !== null ? pity : undefined,
                    pack: here ? [pack, beaten] : undefined };
            });
        }
        const key = JSON.stringify(nodes);
        if (key === lastPathKey) return;
        lastPathKey = key;
        el.path.innerHTML = nodes.map(n => {
            const face = n.portrait || (n.lord ? CROWN : n.boss ? SKULL : `<span>${n.label}</span>`);
            const ring = n.pity !== undefined ? ` pity" style="--pity:${(n.pity / PITY_MARKS).toFixed(3)}` : '';
            const pips = n.pack ? `<i class="pack" aria-hidden="true">${Array.from({ length: n.pack[0] }, (_, k) => `<i class="${k < n.pack[1] ? 'on' : k === n.pack[1] ? 'up' : ''}"></i>`).join('')}</i>` : '';
            return `<li class="${n.state}${n.boss ? ' boss' : ''}${n.lord ? ' lord' : ''}${n.portrait ? ' portrait' : ''}${ring}">${n.go
                ? `<button type="button" data-stage="${n.label}" title="Go to ${n.title}" aria-label="Go to ${n.title}">${face}</button>`
                : `<b title="${n.title}${n.state === 'now' ? ' (here)' : n.state === 'next' ? ' (not reached yet)' : ''}">${face}</b>`}${pips}</li>`;
        }).join('');
    }

    function heroKit(state, derived) {
        const c = state.combat;
        const parts = [];
        if (c.autoEat !== 'none' && seen(state, 'food')) { // before food exists for the player, there is nothing to warn about
            const foods = foodsByHealing().filter(f => (c.autoEat === 'auto' || f.id === c.autoEat) && state.resources[f.id] > 0);
            const count = foods.reduce((n, f) => n + state.resources[f.id], 0);
            parts.push(count > 0
                ? `<span title="Food for auto-eat">${resIcon(foods[foods.length - 1].id)} ${fmt(count)}</span>`
                : `<span class="warn" title="Nothing to eat: cook some food">${resIcon('cooked_rabbit')} no food</span>`);
        }
        // the potion of the place he fights in: the dungeon's in a run, the combat potion elsewhere
        const [potion, potionMs] = c.mode === 'dungeon' ? [c.dungeonPotion, c.dungeonPotionMs] : [c.potion, c.potionMs];
        if (potion && potion !== 'none') {
            const p = RESOURCES[potion];
            // what the bottles carried will last, the one at work too (a dose is a minute: data/potions.js)
            const lasts = (potionMs || 0) + (state.resources[potion] || 0) * doseMs(derived);
            parts.push(`<span${lasts > 0 ? '' : ' class="warn"'} title="${esc(p?.name || 'Potion')}: ${fmt(state.resources[potion] || 0)} bottles, ${duration(lasts)} of fighting">${resIcon(potion)} ${lasts > 0 ? duration(lasts) : 'none left'}</span>`);
        }
        // the clan's banner this week (data/social.js CLAN_BANNER): not in the clan boss's own fight
        const banner = c.mode === 'clan' ? 1 : clanBannerMult(state);
        if (banner > 1) parts.push(`<span class="hero-banner" title="Clan banner: ×${banner} attack, defence and health, until the week ends">${sprite('item/Shield/4', { scale: 0.5, cls: 'soft res-spr' })} ×${banner}</span>`);
        return parts.join('');
    }

    // the monster's line: its attack, the time between its blows, and the gold it is worth
    const META_ICON = { atk: sprite('item/Weapon/3', { scale: 0.5, cls: 'soft res-spr' }), time: sprite('perk/endurance', { scale: 0.5, cls: 'soft res-spr' }), gold: sprite('gold', { scale: 0.5, cls: 'soft res-spr' }) };
    function foeMeta(state, d, enemy) {
        if (enemy.clan) return '<span class="clan-guard-hint" title="Strikes land only while its guard is down">Strike when its guard drops</span>';
        const payout = killPayout(state, enemy);
        const gold = goldForKill(payout.full ? enemy : { ...enemy, boss: false }, d.goldMult) * (enemy.gilded ? BALANCE.rewards.gildedGoldMult : 1);
        return `<span title="Attack">${META_ICON.atk} ${fmt(enemy.atk)}</span><span title="Time between its attacks">${META_ICON.time} ${seconds(enemy.interval)}</span><span title="Gold for the kill">${META_ICON.gold} ${fmt(gold)}</span>`;
    }

    function showEnemy(game, enemy, silent, risen = false) {
        const c = game.state.combat;
        lastFoeScale = fighterScale();
        lastBossScale = 0;
        el.foe.classList.toggle('chest', !!enemy.chest);
        if (enemy.chest) {   // after a clear: the open chest where the boss fell, a tap away from the choice
            el.foeIcon.innerHTML = sprite('crate', { scale: Math.max(2, lastFoeScale - 2), fallback: '📦' });   // a box fills its cell: smaller than a monster
            setText(el.foeName, 'Cleared!');
            el.foe.classList.remove('boss', 'elite', 'gilded');
            el.foe.setAttribute('aria-label', 'The chest: keep going, or end the dungeon');
            el.foe.title = 'Keep going, or end the dungeon';
            setMarkup(el.foeMeta, '');
            if (!silent) move(el.foeSprite, 'spawn');
            return;
        }
        if (enemy.boss) lastBossScale = bossScale(lastFoeScale);
        const key = monsterSpriteKey(enemy);
        el.foeIcon.innerHTML = sprite(key, { scale: fitTall(key, lastBossScale || lastFoeScale), fallback: esc(enemy.icon || '👾') });
        el.foe.classList.toggle('unsung', !!enemy.unsung);
        el.foe.classList.toggle('risen', !!enemy.risen);
        setText(el.foeName, bossName(enemy.name));
        el.foe.classList.toggle('boss', !!enemy.boss);
        el.foe.classList.toggle('elite', !!enemy.elite);
        el.foe.classList.toggle('gilded', !!enemy.gilded);
        el.foe.setAttribute('aria-label', `Strike ${enemy.name}: ${STRIKE_SHARE} of an attack, builds your combo`);
        el.foe.title = `Click to strike ${enemy.name}: ${STRIKE_SHARE} of an attack, builds your combo`;
        setMarkup(el.foeMeta, foeMeta(game.state, game.derived, enemy));
        resetTrail(trails.foe, Math.max(0, Math.min(100, enemy.hp / enemy.maxHp * 100))); // a fresh monster has no damage trail
        if (silent) return;
        move(el.foeSprite, enemy.boss ? 'bossSpawn' : 'spawn');
        if (enemy.gilded && c.active) {   // a rare sight: say so, once, as it arrives
            banner(`<small>A rare sight</small><strong>${esc(enemy.name)}</strong><span>Five times the gold, and a gem</span>`, 'gilded', 1600);
            actions.sound?.('rare');
        }
        if (enemy.boss && c.active) {
            const label = enemy.unsung ? UNSUNG.place : enemy.titan ? `Titan · level ${titanLevel(game.state)}` : enemy.endless ? 'The week\'s ranking' : enemy.clan ? 'Clan boss' : c.mode === 'dungeon' ? 'Dungeon boss' : enemy.lord ? `A Lord · stage ${c.stage}` : `Boss · stage ${c.stage}`;
            const due = enemy.lord && c.mode === 'stages' && enemy.stage > (c.lordsBeaten || 0) ? '<span>Its first fall leaves a sure piece of top gear</span>' : '';
            banner(`<small>${label}</small><strong>${risen ? UNSUNG_WORDS.rises : esc(bossName(enemy.name))}</strong>${due}`, 'boss', due ? 2800 : 2200);
            if (wanted('shake')) move(el.battle, 'shake');
            actions.sound?.('boss');
        }
    }

    // ---------- the player's hands ----------

    /** A strike at the monster, from a click or a held press at (x, y) on screen (none: the keyboard's). */
    const strikeAt = (x, y) => {
        if (!actions.strike()) return;
        // a strike the clan boss's guard blocks ("Blocked") doesn't make it flinch
        if (!lastEnemy?.clan || el.battle.classList.contains('guard-down')) move(el.foeSprite, 'hurt');
        if (x === undefined || (x === 0 && y === 0)) return; // keyboard
        const box = el.fx.getBoundingClientRect();
        fxBudget = Math.max(fxBudget, 1);
        spawnFx('click-spark', '✦', (x - box.left) / box.width * 100, (y - box.top) / box.height * 100, 450);
    };
    el.foe.addEventListener('click', event => {
        if (lastEnemy?.chest) { actions.chest?.(); return; }   // the chest after a clear: the choice again
        strikeAt(event.clientX, event.clientY);
    });
    // Hold to strike (R37, the research loop's P-041; Settings, on this device): a press held on the monster strikes as often
    // as clicking could (BALANCE.combat.strikeGapMs, which the strike itself keeps), for hands that can't click fast or long.
    // The click and its combo are as ever; a held press asks twice a gap, and a strike inside the gap costs nothing.
    let held = null;
    const letGo = () => { if (held) { held.win.clearInterval(held.timer); held = null; } };
    el.foe.addEventListener('pointerdown', event => {
        if (!actions.holdStrike?.() || lastEnemy?.chest || (event.pointerType === 'mouse' && event.button !== 0)) return;
        letGo();
        const win = view();   // (the window it is pressed in: the page's timers slow while it is hidden behind the small window)
        held = { id: event.pointerId, x: event.clientX, y: event.clientY, win, timer: win.setInterval(() => strikeAt(held?.x, held?.y), Math.max(50, (actions.strikeGapMs?.() || 250) / 2)) };
        try { el.foe.setPointerCapture?.(event.pointerId); } catch { /* a pointer the page can't hold (gone already): the press still strikes until let go */ }
    });
    el.foe.addEventListener('pointermove', event => { if (held && event.pointerId === held.id) { held.x = event.clientX; held.y = event.clientY; } });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) el.foe.addEventListener(type, letGo);
    el.foe.addEventListener('contextmenu', event => { if (actions.holdStrike?.()) event.preventDefault(); });   // (a long press on a phone)
    window.addEventListener('blur', letGo);
    document.addEventListener('visibilitychange', () => { if (document.hidden) letGo(); });
    el.cta.addEventListener('click', () => actions.toggle());
    // A pat for the pet at the hero's feet: it hops, a heart floats up, and it chirps.
    el.petFigure.addEventListener('click', () => {
        const pet = el.petFigure.firstElementChild;
        if (!pet) return;
        actions.pat?.();
        actions.sound?.('pet');
        if (quietNow()) return;
        pet.animate?.([{ transform: 'none' }, { transform: 'translateY(-14px) scale(1.12)', offset: 0.4 }, { transform: 'none' }], { duration: 480, easing: 'cubic-bezier(.3,1.4,.6,1)' });
        const box = el.fx.getBoundingClientRect();
        const at = el.petFigure.getBoundingClientRect();
        if (!box.width || !at.width) return;
        fxBudget = Math.max(fxBudget, 1);
        spawnFx('dmg heart', '♥', (at.left + at.width / 2 - box.left) / box.width * 100, (at.top - box.top) / box.height * 100, 1100);
    });
    el.zone.addEventListener('click', () => actions.map?.());
    el.path.addEventListener('click', event => {
        const node = event.target.closest?.('button[data-stage]');
        if (node) actions.stage(Number(node.dataset.stage));
    });

    return {
        element: root,

        /** Moved into its small window, or back into the page: what was under way there is over, and all of it is drawn anew for the new size. */
        moved() {
            letGo();
            el.fx.innerHTML = '';
            el.banner.classList.remove('show');
            lootQueue.length = 0;
            coinsInFlight = 0;   // (those still in the air went with the window: their flight never ends)
            anchors = null;
            lastEnemy = null;
            lastHeroLayers = lastPet = '';
            lastFoeScale = 0;
            quiet = true;
        },

        /** After each render: visibility, place, path, names and kit. Cheap when nothing changed. */
        /** `frozen`: a fight that just ended keeps its last moment on screen (main.js endHeld), whatever the hero does meanwhile. */
        sync(game, ui, { frozen = false } = {}) {
            const onCombat = poppedOut() || ui.tab === fightTab(game, ui);   // Combat, Dungeons during a run, or Clan against its boss; always in its small window
            if (root.hidden && onCombat) { quiet = true; lastEnemy = null; }   // (the same monster may have changed meanwhile: the Unsung risen)
            root.hidden = !onCombat;
            if (!onCombat || frozen) return;
            const state = game.state;
            const c = state.combat;
            const d = game.derived;
            if (performance.now() - wordsAt >= SUMMARY_MS) { wordsAt = performance.now(); setText(el.words, fightSummary(game)); }
            const scene = sceneFor(state);
            const hue = c.mode === 'stages' ? landHue(zoneForStage(c.stage)) : c.mode === 'dungeon' ? dungeonTierInfo(c.dungeon?.tier).hue : c.mode === 'unsung' ? UNSUNG.hue : 0;   // a deeper tier's dungeons (data/dungeons.js)
            if (el.battle.style.getPropertyValue('--land-hue') !== `${hue}deg`) el.battle.style.setProperty('--land-hue', `${hue}deg`);
            preloadNextLand(state);
            // the air of the place, or a running festival's in every place (data/festivals.js: Midwinter's snow)
            const air = (game.derived.festival && festivalById(game.derived.festival)?.particles) || PARTICLES[scene] || 'motes';
            if (el.battle.dataset.particles !== air) el.battle.dataset.particles = air;
            if (el.battle.dataset.scene !== scene) {
                const arriving = sceneDrawn && !quietNow();   // not on the first draw
                el.battle.dataset.scene = scene;
                // a new place fades in out of the dark, like arriving there
                if (arriving) el.battle.querySelector('.battle-sky')?.animate?.([{ opacity: 0, filter: 'brightness(0.3)' }, { opacity: 1, filter: 'none' }], { duration: 700, easing: 'ease-out' });
            }
            sceneDrawn = true;
            if (c.mode === 'dungeon') {
                const dg = dungeonAt(c.dungeon?.id, c.dungeon?.tier);
                setMarkup(el.zone, esc(dg ? dg.name : 'Dungeon'));
                setText(el.stage, dg ? (c.dungeon?.choiceLeft > 0 ? 'Cleared' : `Room ${Math.min((c.dungeon?.index || 0) + 1, dg.monsters.length + 1)} of ${dg.monsters.length + 1}`) : '');
            } else if (c.mode === 'titan') {
                setMarkup(el.zone, `${sprite('titan/0', { scale: 0.75, cls: 'soft res-spr' })} Titan challenge`);
                setText(el.stage, `Level ${titanLevel(state)}`);
            } else if (c.mode === 'unsung') {
                setMarkup(el.zone, esc(UNSUNG.place));
                setText(el.stage, `Beside stage ${fmt(unsungDoor(state)?.stage || UNSUNG.from)}`);
            } else if (c.mode === 'clan') {
                const clan = ui?.social?.clan;
                setMarkup(el.zone, state.clanFight?.endless ? `${sprite(`mon/${ENDLESS.look}`, { scale: 0.75, cls: 'soft res-spr' })} ${esc(ENDLESS.name)}` : `${sprite('item/Shield/4', { scale: 0.75, cls: 'soft res-spr' })} Clan boss`);
                setText(el.stage, clan ? `${clan.name} [${clan.tag}]` : 'This week');
            } else {
                setMarkup(el.zone, esc(zoneForStage(c.stage).name));   // a stratum's name in the Abyss (data/strata.js)
                setText(el.stage, `Stage ${c.stage}${c.maxStage > c.stage ? ` · best ${c.maxStage}` : ''}`);
            }
            // a run in a Trial wears it beside the stage: its icon, its name, and the stage the next tier asks for
            // the run's Trial, or a Pact's several (systems/trials.js): their icons, a name, and the nearest stage to reach
            const trials = c.mode === 'stages' ? activeTrials(state) : [];
            const trial = trials[0];
            el.trial.hidden = !trial;
            if (trial) {
                const targets = trials.map(t => nextTrialTarget(state, t)).filter(x => x !== null);
                const target = targets.length ? Math.min(...targets) : null;
                const name = trials.length > 1 ? `Pact of ${trials.length}` : trial.name;
                setMarkup(el.trial, `${trials.map(t => sprite(t.icon, { scale: 0.5, cls: 'res-spr' })).join('')} ${esc(name)}${target ? ` · to ${fmt(target)}` : ''}`);
                const rule = trials.map(t => `${t.name}: ${t.rule}`).join(' ');
                if (el.trial.title !== rule) el.trial.title = rule;
            }
            // a hunt (systems/hunt.js): the kind, and its count to the star
            const hunt = c.mode === 'stages' ? c.hunt : null;
            el.hunt.hidden = !hunt;
            if (hunt) setMarkup(el.hunt, `${sprite('tool/bow', { scale: 0.5, cls: 'res-spr' })} Hunting · ${fmt(state.stats.killsByMonster[hunt.name] || 0)}/${fmt(hunt.to)}`);
            // The zone's name opens the world map, once there is a second zone to travel to.
            const mapped = !specialFight(c.mode) && seen(state, 'world_map');   // in a dungeon too: its gate is on the map
            el.zone.disabled = !mapped;
            el.zone.title = mapped ? 'Open the world map' : '';
            renderPath(state);
            // his name and level ("Combat Lv" on a wide screen, "Lv" on a phone, so a long name still fits)
            const lv = combatLevelForXp(state.skills.combat.xp);   // past 99 too: the War Tree's levels (data/talents.js)
            const nameHtml = `${esc(state.hero?.name || 'You')}<span class="lv-long"> · Combat Lv ${lv}</span><span class="lv-short"> · Lv ${lv}</span>`;
            if (el.heroName.__html !== nameHtml) { el.heroName.innerHTML = nameHtml; el.heroName.__html = nameHtml; }
            setMarkup(el.heroMeta, heroKit(state, d));
            const enemy = currentEnemy(state);
            if (enemy === lastEnemy && !enemy.chest) setMarkup(el.foeMeta, foeMeta(state, d, enemy)); // payouts change with farm mode
            const scale = fighterScale();
            const layers = `${scale}|${heroLayers(state).join(',')}`;
            // A pet keeps him company: Fang, the fighting pet, or else the first pet he found.
            const pet = companionPet(state);
            const petNow = `${scale}|${pet}|${state.gildedPets?.[pet] ? 'gold' : ''}`;
            if (petNow !== lastPet) {
                lastPet = petNow;
                el.petFigure.innerHTML = pet ? petFigure(state, pet, { scale: Math.max(1, Math.floor(scale / 2)) }) : '';
                el.petFigure.style.setProperty('--hk', scale);
            }
            if (layers !== lastHeroLayers) {
                lastHeroLayers = layers;
                el.heroFigure.innerHTML = heroSprite(state, { scale });
            }
            if (lastEnemy && (scale !== lastFoeScale || (lastBossScale && bossScale(scale) !== lastBossScale))) showEnemy(game, lastEnemy, true); // the stage changed size: redraw the monster to match
            el.battle.classList.toggle('idle', !c.active);
            el.cta.hidden = c.active;
            if (!c.active) setMarkup(el.cta, `${CTA_ICON} ${c.recovering ? 'Fight now' : 'Enter combat'}`);   // resting after a fall: go back in at once
        },

        /** Every animation frame: bars, timers, combo and a newly arrived monster (none while `frozen`: sync above). */
        frame(game, { frozen = false } = {}) {
            if (root.hidden || frozen) return;
            fxBudget = MAX_FX_PER_FRAME;
            anchors = null;
            const now = performance.now();
            const dt = Math.min(100, now - (lastFrameAt || now));
            lastFrameAt = now;
            const state = game.state;
            const c = state.combat;
            const d = game.derived;
            const enemy = currentEnemy(state);
            const heroPct = Math.max(0, Math.min(100, c.hp / d.maxHp * 100));
            if (quiet) resetTrail(trails.hero, heroPct);
            if (enemy !== lastEnemy) { lastEnemy = enemy; showEnemy(game, enemy, quiet); }
            quiet = false;

            el.heroBar.style.width = `${heroPct}%`;
            el.heroTrail.style.width = `${trailFor(trails.hero, heroPct, now, dt)}%`;
            setText(el.heroText, `${fmt(Math.max(0, c.hp))} / ${fmt(d.maxHp)}`);
            const lowLine = Math.max(30, d.autoEatThreshold * 100);   // (red from the eat line, if it is higher)
            el.hero.classList.toggle('low', heroPct < lowLine);
            el.battle.classList.toggle('danger', c.active && heroPct < lowLine);
            el.battle.classList.toggle('boss-fight', c.active && !!c.enemy?.boss);   // the place darkens while a boss stands
            // the clan boss's guard (systems/clanfight.js): its openings glow, and the first moment of each says so
            const guard = c.active && clanGuardOpen(state);
            el.battle.classList.toggle('guard-down', guard);
            if (guard && !lastGuard) {
                const { hero, foe } = anchor();   // between the two, clear of the boss's health and the hits
                spawnFx('dmg guard-cue', 'Strike now!', (hero.x + foe.x) / 2, foe.mid - 4, 1300);
                actions.sound?.('tick');
            }
            lastGuard = guard;
            el.heroAtk.style.width = c.active ? `${Math.min(100, c.playerTimer / d.attackInterval * 100)}%` : '0%';

            // the Endless Hydra never falls: its bar is the level the hits are breaking through, full again at each new one
            const depth = enemy.endless ? endlessDepth(state.clanFight?.dealt || 0) : 0;
            const level = Math.floor(depth);
            const foePct = enemy.endless ? Math.max(0, Math.min(100, (1 - ((state.clanFight?.dealt || 0) - endlessDamageAt(level)) / Math.max(1, endlessDamageAt(level + 1) - endlessDamageAt(level))) * 100))
                : Math.max((enemy.clan || enemy.holds !== undefined) && enemy.hp > 0 ? 1 : 0, Math.min(100, enemy.hp / enemy.maxHp * 100));   // (a clan boss holding on, or one he has still to stand before, keeps a sliver: systems/combat.js)
            el.foeBar.style.width = `${foePct}%`;
            el.foeTrail.style.width = `${trailFor(trails.foe, foePct, now, dt)}%`;
            setText(el.foeText, enemy.endless ? `Depth ${depth.toFixed(1)}` : `${fmt(Math.max(0, enemy.hp))} / ${fmt(enemy.maxHp)}`);
            el.foeAtk.style.width = c.active && enemy === c.enemy ? `${Math.min(100, c.enemyTimer / enemy.interval * 100)}%` : '0%';

            const timed = enemy.boss && c.active && enemy === c.enemy;
            el.clock.hidden = !timed;
            el.foeAtkBar.hidden = timed; // the boss clock takes its place, so nothing below moves
            if (timed) {
                const limit = enemy.timeLimit || BALANCE.combat.bossTimeMs;
                el.clockBar.style.width = `${Math.max(0, c.bossTimeLeft / limit * 100)}%`;
                // Hold the Line (data/trials.js): a mark on the clock where the boss can first fall, and the seconds to it
                const mark = enemy.holds !== undefined ? `${enemy.holds / limit * 100}%` : '';
                if (el.clock.__mark !== mark) { el.clock.__mark = mark; el.clock.style.setProperty('--stand', mark); el.clock.classList.toggle('marked', !!mark); }
                const stands = !!mark && c.bossTimeLeft > enemy.holds;
                el.clock.classList.toggle('stands', stands);
                const secs = Math.ceil(Math.max(0, c.bossTimeLeft - (stands ? enemy.holds : 0)) / 1000);
                setMarkup(el.clockText, stands ? `${STAND} Hold ${secs}s` : `${CLOCK} ${secs}s`);
                el.clock.classList.toggle('urgent', c.bossTimeLeft < 8000);
                // the last five seconds tick, one soft tick each
                if (!stands && secs <= 5 && secs > 0 && secs !== lastTick) actions.sound?.('tick');
                lastTick = secs;
            } else lastTick = 0;

            const regroup = c.mode === 'stages' && c.regroupLeft > 0;
            // fallen: he rests at the campfire, and is back in the fight when his health is full
            const resting = !c.active && c.recovering;
            el.battle.classList.toggle('regroup', regroup);
            el.regroup.hidden = !regroup && !resting;
            if (regroup) setMarkup(el.regroup, `${CAMPFIRE} Regrouping · boss in ${Math.ceil(c.regroupLeft / 1000)}s`);
            else if (resting) setMarkup(el.regroup, `${CAMPFIRE} Resting · back in the fight in ${Math.max(1, Math.ceil((game.derived.maxHp - c.hp) / (game.derived.maxHp * BALANCE.combat.regenResting)))}s`);

            const combo = Math.floor(c.combo || 0);
            el.combo.hidden = combo <= 0;
            if (combo > 0) {
                setText(el.comboN, `${combo}×`);
                const most = BALANCE.combat.comboMax;
                setText(el.comboBuffs, `+${Math.round(Math.min(most, combo) * BALANCE.combat.comboDmgPerStack * 100)}% damage`);
                el.combo.dataset.tier = combo >= most ? 3 : combo >= most * 2 / 3 ? 2 : combo >= most / 3 ? 1 : 0;
            }
        },

        /** One game event (from the tick's event list). `quiet`: a fall or a timeout at a wall that repeats (main.js): no banner, no red edge. */
        event(ev, game, { quiet = false } = {}) {
            if (root.hidden) return;
            switch (ev.type) {
                case 'hit': {
                    const { foe } = anchor();
                    if (ev.manual) {   // the player's strike: the hero swings with it, a light slash
                        move(el.heroSprite, 'jab');
                        spawnFx('slash light', '', foe.x + jitter(14), foe.mid + jitter(18), 220);
                        spawnFx('dmg manual', fmt(ev.dmg), foe.x + jitter(30), foe.top + 6 + Math.random() * 16, 800);
                        break;
                    }
                    // the War Tree's big swings (data/talents.js): a word over the number, small, and the crit's bounce
                    const talent = ev.executed ? 'Execute' : ev.deathblow ? 'Deathblow' : ev.opening ? 'Opening blow' : ev.riposte ? 'Riposte' : '';
                    const big = ev.crit || !!talent && !ev.riposte;
                    move(el.heroSprite, ev.riposte ? 'jab' : 'lunge');
                    move(el.foeSprite, big ? 'crit' : 'hurt');
                    spawnFx(`dmg${big ? ' crit' : ''}`, big ? `${fmt(ev.dmg)}!` : fmt(ev.dmg), foe.x + jitter(22), foe.top + Math.random() * 12, big ? 1100 : 900);
                    if (talent) spawnFx('dmg talent-word', talent, foe.x + jitter(8), foe.top - 16, 1100);
                    spawnFx('slash', '', foe.x, foe.mid + 6, 320);
                    break;
                }
                case 'secondWind': {   // Bulwark's Second Wind: a felling blow, and he stands
                    const { hero } = anchor();
                    spawnFx('dmg heal', 'Second wind', hero.x, hero.top - 4, 1300);
                    break;
                }
                case 'yield': {   // Hold the Line: he has stood long enough, and the boss falls
                    const { foe } = anchor();
                    spawnFx('dmg guard-cue', 'It yields!', foe.x, foe.mid - 4, 1300);
                    break;
                }
                case 'enemyHit': {
                    const { hero } = anchor();
                    move(el.foeSprite, 'lungeLeft');
                    move(el.heroSprite, 'heroHurt');
                    spawnFx('dmg taken', `−${fmt(ev.dmg)}`, hero.x + jitter(24), hero.top + Math.random() * 12);
                    break;
                }
                case 'dodge': {
                    const { hero } = anchor();
                    move(el.heroSprite, 'dodge');
                    spawnFx('dmg dodge', 'Dodge!', hero.x, hero.top + 4);
                    break;
                }
                case 'equip': {   // a piece put on: what it did to him, all bonuses counted (systems/inventory.js equipGain)
                    const parts = gainParts(ev.gain);
                    if (ev.forge > 0) parts.unshift({ text: `+${ev.forge} kept`, up: true });   // the slot's forge levels, on the new piece at once
                    if (!parts.length) break;
                    const { hero } = anchor();
                    fxBudget = Math.max(fxBudget, 1);
                    const down = Object.values(ev.gain).reduce((a, b) => a + b, 0) < 0;   // a weaker piece put on: said, not celebrated
                    // a line a part, so it stays narrow on a phone; rising over his head, under his health bar
                    spawnFx(`dmg gear${down ? ' down' : ''}`, parts.map(p => esc(p.text)).join('<br>'), hero.x, hero.top + 8, 1800);
                    break;
                }
                case 'eat': {   // auto-eat: the dish and the health it gave back, green over the hero
                    const { hero } = anchor();
                    spawnFx('dmg heal', `${RESOURCES[ev.food] ? resIcon(ev.food, { scale: 0.75 }) : ''}+${fmt(ev.heal)}${ev.count > 1 ? `<small>×${ev.count}</small>` : ''}`, hero.x + 7 + jitter(6), hero.top + 12, 1100);
                    break;
                }
                case 'glance': {   // a strike while the clan boss's guard is up
                    const { foe } = anchor();
                    move(el.heroSprite, 'jab');
                    spawnFx('dmg glance', 'Blocked', foe.x + jitter(20), foe.top + 8 + Math.random() * 10, 600);
                    break;
                }
                case 'clanFight':   // over: the server reckons the attack, and its card follows
                    if (ev.endless) banner(`<small>${esc(ENDLESS.name)}</small><strong>Depth ${endlessDepth(ev.dealt).toFixed(1)}</strong><span>To the clan…</span>`, 'boss', 2400);
                    else banner(`<small>Clan boss</small><strong>${ev.reason === 'felled' ? 'It staggers!' : ev.reason === 'left' ? 'You step back' : 'Time is up'}</strong><span>To the clan…</span>`, ev.reason === 'felled' ? 'victory' : 'boss', 2400);
                    break;
                case 'kill': {
                    const { foe } = anchor();
                    const body = foe.bottom - (foe.bottom - foe.top) * 0.35;
                    const shine = lootShine(ev, game);   // it leaves a piece worth seeing: it flashes in that colour as it falls
                    const calm = !quietNow() && !foeMayFlash() ? ' calm' : '';   // (too soon after a flash: it falls without the light)
                    const key = monsterSpriteKey(ev.enemy);
                    const corpse = spawnFx(`corpse${ev.enemy.boss ? ' boss' : ''}${ev.enemy.gilded ? ' gilded' : ''}${shine ? ' loot' : ''}${calm}`, sprite(key, { scale: fitTall(key, ev.enemy.boss ? bossScale(fighterScale()) : fighterScale()), fallback: esc(ev.enemy.icon || '👾') }), foe.x, body, 700);
                    if (corpse && shine) corpse.style.setProperty('--loot', shine);
                    if (corpse) spawnFx('puff', '', foe.x, body, 650);
                    coinBurst(ev.enemy.boss ? 7 : ev.enemy.gilded ? 6 : 1);
                    if (ev.enemy.gilded) spawnFx('dmg gilded-gold', `+${fmt(ev.gold)}`, foe.x, foe.top - 6, 1400);
                    ev.drops.filter(dr => !dr.item).slice(0, 3).forEach((dr, i) => spawnFx('drop-pop', `+${fmt(dr.qty)} ${resIcon(dr.id)}`, foe.x - 14 + i * 14, foe.bottom - 4, 1200));
                    if (ev.enemy.boss && !ev.enemy.titan && game.state.combat.mode === 'stages') {
                        banner(`<small>Victory</small><strong>${esc(bossName(ev.enemy.name))} falls</strong><span>+${fmt(ev.gold)} gold</span>`, 'victory', 1800);
                    }
                    break;
                }
                case 'itemDropped':
                    queueLoot(ev, game);
                    break;
                case 'levelUp': {
                    if (ev.skill !== 'combat') break;
                    const { hero } = anchor();
                    move(el.heroSprite, 'cheer');
                    spawnFx('dmg levelup', `Level ${ev.level}!`, hero.x, hero.top - 2, 1500);
                    break;
                }
                case 'death':
                    move(el.heroSprite, 'fallen');
                    if (quiet) break;   // (he falls as ever; the wall's first fall was the moment)
                    move(el.battle, 'wounded');
                    banner(ev.mode === 'stages'
                        ? `<small>Defeated at stage ${ev.stage}</small><strong>You fall back</strong><span>A rest at the campfire, then on again</span>`
                        : `<small>Defeated</small><strong>${ev.mode === 'titan' ? 'The Titan stands' : ev.mode === 'unsung' ? 'It stands' : 'The run is lost'}</strong>`, 'defeat', 2400);
                    break;
                case 'recovered':
                    move(el.heroSprite, 'cheer');
                    break;
                case 'bossTimeout':   // (Second Chance: tried again sooner, the farming it skips paid at once, with its coins)
                    if (ev.paid > 0) coinBurst(4);   // (coins even at a quiet wall: the gold is real)
                    if (quiet) break;
                    banner(`<small>Out of time</small><strong>The boss holds out</strong><span>${ev.regroupMs === 0 ? 'Again at once' : 'Regroup, then try again'}${ev.paid > 0 ? ` · ${sprite('gold', { scale: 0.5, cls: 'soft' })} +${fmt(ev.paid)}` : ''}</span>`, 'defeat', 2200);
                    break;
                case 'unsungRises':   // its first form is beaten: the second stands where it was, and the place shakes (data/endboss.js)
                    showEnemy(game, game.state.combat.enemy, false, true);
                    break;
                case 'unsung':
                    if (ev.won) banner(`<small>${esc(UNSUNG.place)}</small><strong>${esc(ev.name)} falls</strong>`, 'victory', 2400);
                    else if (ev.reason === 'time') banner(`<small>Time is up</small><strong>It stands</strong><span>${Math.floor((ev.dealt || 0) * 100)}% of its health taken</span>`, 'defeat', 2400);
                    break;
                case 'titan':
                    if (ev.won) banner(`<small>Titan defeated</small><strong>+${+((ev.bonus || 0) * 100).toFixed(1)}% ATK and HP, forever</strong>`, 'victory', 2400);
                    else if (ev.reason === 'time') banner(`<small>Time is up</small><strong>The Titan stands</strong><span>${Math.round((ev.dealt || 0) * 100)}% of its health dealt</span>`, 'defeat', 2400);
                    break;
                case 'dungeonClear':
                    banner(`<small>${esc(dungeonAt(ev.dungeon, ev.tier || 1)?.name || 'Dungeon')} cleared${ev.clears > 1 ? ` · ${fmt(ev.clears)}×` : ''}</small><strong>${sprite('crate', { scale: 0.75, cls: 'soft' })} The chest</strong>${chestLoot(ev, game.state)}`, 'victory', 2600);
                    break;
                case 'prestige':   // an Ascension's tokens were given up for Stars: no tokens banner (main.js shows its card)
                    if (!ev.ascend) banner(`<small>Prestige</small><strong>+${fmt(ev.tokens)} tokens</strong>`, 'victory', 2400);
                    break;
                default:
                    break;
            }
        }
    };
}
