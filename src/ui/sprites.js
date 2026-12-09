// Sprites from the atlas (assets/sprites.png, see tools/atlas.py): which cell stands for a monster,
// an item or a layer of the hero. Everything draws as a 32x32 cell scaled up crisp (CSS .spr).

import { petSprite, petById, petGilt } from '../data/pets.js';
import { ATLAS, SPRITES } from '../data/sprites.js';
import { TITAN_NAMES } from '../data/dungeons.js';
import { RESOURCES } from '../data/resources.js';
import { TOOLS } from '../data/workshop.js';
import { rankFor } from '../data/ranks.js';
import { lookById } from '../data/looks.js';
import { capeWorn, capeFor, capeTrimmed, CLAN_CLOAK } from '../data/capes.js';
import { BANNER_COLOURS, bannerColour } from '../data/clanhall.js';
import { escapeHtml as esc } from './format.js';

const TIERS = 7;
const clampTier = tier => Math.max(1, Math.min(TIERS, Math.round(Number(tier) || 1)));

// A key 'tint/<colour>/<key>' is sprite <key> in a banner colour (data/clanhall.js): the clan's cloak is the white cloak in
// its clan's colour, through an SVG filter that multiplies its shading by the colour (tintDefs, put in the page once).
const TINTED = /^tint\/([a-z]+)\/(.+)$/;
const untinted = key => TINTED.exec(key)?.[2] ?? key;
const tintClass = key => (TINTED.test(key) ? ' tinted' : '');
/** The white cloak in the clan's colour, as a sprite key (the hero's layer when he wears the clan's cloak). */
export const clanCloakKey = colour => `tint/${bannerColour(colour).id}/hero/cloaks/white`;

/** How tall sprite `key` is before scaling (32 px, or a taller cell's). */
export const spriteHeight = key => SPRITES[untinted(key)]?.[2] || ATLAS.cell;

export function hasSprite(key) {
    return Object.hasOwn(SPRITES, untinted(key));
}

/** The inline style that shows cell `key`; null when the atlas has no such sprite. */
export function spriteStyle(key) {
    const cell = SPRITES[untinted(key)];
    if (!cell) return null;
    const colour = TINTED.exec(key)?.[1];
    return `--sx:${cell[0]};--sy:${cell[1]}${cell[2] ? `;--ph:${cell[2]}` : ''}${colour ? `;--tint:url(#tint-${colour})` : ''}`;   // (a taller cell's height: tools/atlas.py TALL)
}

/** An element showing sprite `key` at `scale` (integer, crisp), or `fallback` HTML (an emoji) when unknown. */
export function sprite(key, { scale = 2, cls = '', fallback = '', title = '' } = {}) {
    const style = spriteStyle(key);
    if (!style) return fallback ? `<span class="sp-fallback ${cls}" style="--k:${scale}" ${title ? `title="${esc(title)}"` : ''}>${fallback}</span>` : '';
    return `<i class="spr ${cls}${tintClass(key)}" style="${style};--k:${scale}" ${title ? `title="${esc(title)}"` : ''} aria-hidden="true"></i>`;
}

/** The banner colours as SVG filters, for the page once (src/main.js): `filter: url(#tint-<colour>)` multiplies by the colour. */
export function tintDefs() {
    const part = (hex, i) => (parseInt(hex.slice(1 + 2 * i, 3 + 2 * i), 16) / 255).toFixed(3);
    const filter = c => `<filter id="tint-${c.id}" color-interpolation-filters="sRGB"><feColorMatrix type="matrix" values="${part(c.hex, 0)} 0 0 0 0 0 ${part(c.hex, 1)} 0 0 0 0 0 ${part(c.hex, 2)} 0 0 0 0 0 1 0"/></filter>`;
    return `<svg class="tint-defs" aria-hidden="true" focusable="false">${BANNER_COLOURS.map(filter).join('')}</svg>`;
}

/**
 * A resource's icon (tools/resource_art.py): inline beside text by default (20px), bigger in a
 * medallion. Below 1x it is scaled smooth rather than crisp; the emoji stands in if the cell is missing.
 */
export function resIcon(id, { scale = 0.625, cls = '', title = '' } = {}) {
    const classes = ['res-spr', scale < 1 ? 'soft' : '', cls].filter(Boolean).join(' ');
    return sprite(`res/${id}`, { scale, cls: classes, fallback: esc(RESOURCES[id]?.icon || '📦'), title });
}

/** A tool's icon (pickaxe, axe, bow, rod, tinderbox, hoe), sized like resIcon. */
export function toolIcon(id, { scale = 0.625, cls = '' } = {}) {
    const classes = ['res-spr', scale < 1 ? 'soft' : '', cls].filter(Boolean).join(' ');
    return sprite(`tool/${id}`, { scale, cls: classes, fallback: esc(TOOLS[id]?.icon || '🛠️') });
}

/**
 * A small picture beside a number, sized like resIcon (tools/resource_art.py build_glyphs): heart,
 * time, xp, crit, dodge, up, flame, spark, away, skull, lock, dice, keep.
 */
export function glyph(id, { scale = 0.5, title = '' } = {}) {
    return sprite(`icon/${id}`, { scale, cls: `res-spr glyph${scale < 1 ? ' soft' : ''}`, title });
}

/** Gold's coins, sized like resIcon. */
export const coinIcon = (scale = 0.5) => sprite('gold', { scale, cls: `res-spr${scale < 1 ? ' soft' : ''}`, fallback: '🪙' });

export function monsterSpriteKey(enemy) {
    if (!enemy) return null;
    if (enemy.titan) {
        const face = TITAN_NAMES.indexOf(String(enemy.baseName || enemy.name).replace(/^Titan of /, '').replace(/ \d+$/, ''));
        return `titan/${((face < 0 ? 0 : face) % 5)}`;
    }
    const key = `mon/${enemy.baseName || String(enemy.name).replace(' (Boss)', '')}`;
    return hasSprite(key) ? key : null;
}

export function itemSpriteKey(item) {
    if (!item) return null;
    if (item.uniqueId && hasSprite(`uniq/${item.uniqueId}`)) return `uniq/${item.uniqueId}`;
    const key = `item/${item.type}/${clampTier(item.tier)}`;
    return hasSprite(key) ? key : null;
}

/** Sprite for an equipment type with nothing in it (the empty slot's ghost): the tier-1 piece. */
export function slotSpriteKey(type) {
    const key = `item/${type}/1`;
    return hasSprite(key) ? key : null;
}

/**
 * The hero, as atlas keys from the back layer to the front: the look picked (data/looks.js), dressed
 * in what is equipped, the cloak in the rank's colour (data/ranks.js) or the skill cape worn instead.
 * `tool` (a skill id) puts that skill's tool in the hand instead of the weapon; `bare` leaves both
 * hands empty (on the agility course).
 */
export function heroLayers(state, { tool = null, bare = false, cape: worn, trim, crown } = {}) {
    const eq = state.equipped || {};
    const tierOf = slot => (eq[slot] ? clampTier(eq[slot].tier) : 0);
    const cape = worn !== undefined ? worn : capeWorn(state);   // a skill's cape (data/capes.js), the clan's cloak, or the rank's cloak (`cape`: as told, a clanmate's)
    const cloak = cape?.skill === CLAN_CLOAK.skill ? clanCloakKey(state.clanHall?.colour)
        : cape && hasSprite(`hero/capes/${cape.skill}`) ? `hero/capes/${cape.skill}` : `hero/cloaks/${rankFor(state.prestige?.count || 0).cloak}`;
    const look = lookById(state.hero?.look);   // the body and hair the player picked (data/looks.js)
    const base = `hero/look/${look.id}/base`;
    // a skill cape trained to its end is edged in gold (data/capes.js capeTrimmed; `trim`: as told, a clanmate's)
    const trimmed = trim !== undefined ? trim : !!cape && capeTrimmed(state, cape.skill);
    const layers = [hasSprite(cloak) ? cloak : 'hero/cloak', ...(trimmed && cloak.startsWith('hero/capes/') ? ['hero/capes/trim'] : []), hasSprite(base) ? base : 'hero/base'];
    const boots = tierOf('Boots');
    if (boots) layers.push(`hero/boots/${boots}`);
    const legs = tierOf('Legs');
    layers.push(legs ? `hero/legs/${legs}` : 'hero/legs_none');
    // a unique worn shows as itself where the atlas has a layer for it (hero/<layer>_unique/<id>)
    const uniq = (slot, layer) => (eq[slot]?.uniqueId && hasSprite(`hero/${layer}_unique/${eq[slot].uniqueId}`) ? `hero/${layer}_unique/${eq[slot].uniqueId}` : null);
    const body = tierOf('Body');
    layers.push(uniq('Body', 'body') || (body ? `hero/body/${body}` : 'hero/body_none'));
    const gloves = tierOf('Gloves');
    if (gloves) layers.push(`hero/gloves/${gloves}`);
    const head = tierOf('Head');
    const crowned = crown !== undefined ? crown : !!state.hero?.crown && (state.unsung?.falls || 0) > 0;   // the Unsung's crown, in the helm's place (`crown`: as told, a clanmate's)
    if (crowned && look.hair) layers.push(hasSprite(`hero/look/${look.id}/hair`) ? `hero/look/${look.id}/hair` : 'hero/hair');
    if (crowned) layers.push('hero/crown');
    else if (head) layers.push(uniq('Head', 'head') || `hero/head/${head}`);
    else if (look.hair) layers.push(hasSprite(`hero/look/${look.id}/hair`) ? `hero/look/${look.id}/hair` : 'hero/hair');
    if (bare) return layers.filter(hasSprite);
    if (tool && hasSprite(`hero/tool/${tool}`)) layers.push(`hero/tool/${tool}`);
    else if (eq.Weapon) layers.push(eq.Weapon.uniqueId && hasSprite(`hero/weapon_unique/${eq.Weapon.uniqueId}`) ? `hero/weapon_unique/${eq.Weapon.uniqueId}` : `hero/weapon/${clampTier(eq.Weapon.tier)}`);
    if (!tool && eq.Shield) layers.push(uniq('Shield', 'shield') || `hero/shield/${tierOf('Shield')}`);
    return layers.filter(hasSprite);
}

/** A pet as he is: a skill's or a dungeon's companion (data/pets.js petSprite), in gold once his gilded form is found (unless put back in his plain coat). */
export const petFigure = (state, id, { scale = 1, cls = '', fallback = '' } = {}) => sprite(petSprite(id), { scale, cls: `${cls}${petGilt(state, id) ? ' gilded-pet' : ''}`.trim(), fallback });

/** The hero drawn from his layers, at `scale`. */
export function heroSprite(state, { scale = 3, tool = null, bare = false, cls = '' } = {}) {
    return `<span class="hero-doll ${cls}" style="--k:${scale}" aria-hidden="true">${heroLayers(state, { tool, bare }).map(key => `<i class="spr${tintClass(key)}" style="${spriteStyle(key)}"></i>`).join('')}</span>`;
}

/**
 * A clanmate drawn from the server's doll of him (core/power.js heroDoll: his look, the cape he wears, his prestiges and his
 * gear's tiers), the clan's cloak in its colour (R35, P-038: the hall's folk). Nothing for a doll that isn't one.
 */
export function dollSprite(doll, { scale = 1, colour = null, cls = '' } = {}) {
    if (!doll || typeof doll !== 'object' || !doll.gear || typeof doll.gear !== 'object') return '';
    const equipped = {};
    for (const [slot, g] of Object.entries(doll.gear)) if (g && Number.isFinite(Number(g.tier))) equipped[slot] = { tier: Number(g.tier), ...(g.uniqueId ? { uniqueId: String(g.uniqueId) } : {}) };
    const state = { equipped, hero: { look: String(doll.look || '') }, prestige: { count: Math.max(0, Number(doll.prestiges) || 0) }, clanHall: { colour } };
    const cape = doll.cape ? capeFor(String(doll.cape)) : null;
    return `<span class="hero-doll ${cls}" style="--k:${scale}" aria-hidden="true">${heroLayers(state, { cape, trim: doll.trim === true, crown: doll.crown === true }).map(key => `<i class="spr${tintClass(key)}" style="${spriteStyle(key)}"></i>`).join('')}</span>`;
}

/** The pet at a clanmate's side, from the same doll of him: one this game knows, in gold once his gilded form is found; nothing for none. */
export function dollPet(doll, { scale = 1, cls = '' } = {}) {
    const pet = petById(String(doll?.pet || ''));
    return pet ? petFigure({ gildedPets: { [pet.id]: doll.gilt === true } }, pet.id, { scale, cls }) : '';
}

export { ATLAS };
