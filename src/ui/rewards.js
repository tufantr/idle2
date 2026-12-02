// Reward moments: a celebration card for the big steps (milestone levels, new tabs, pets, uniques,
// prestige), the daily crate opened like a chest, and what each level brings. Presentation only:
// main.js calls these from its event handler, and nothing here changes the game.

import { SKILLS } from '../data/skills.js';
import { RESOURCES } from '../data/resources.js';
import { SMELTING_RECIPES, JEWEL_BARS, GEM_TIERS, TOOLS, ANVIL_LEVEL_PER_UPGRADE } from '../data/workshop.js';
import { CROPS } from '../data/farming.js';
import { AGILITY_SLOTS } from '../data/agility.js';
import { fmt, escapeHtml as esc } from './format.js';
import { sprite, resIcon, toolIcon } from './sprites.js';
import { feature, artStyle, paintStyle, FEATURE_TAB } from './features.js';
import { GREAT_CRATE_EVERY } from '../systems/daily.js';

const SHOW_MS = 2800;
const UNLOCK_MS = 7000;   // a new place comes with a picture and a line to read
const ARM_MS = 600;       // a card that can be tapped ignores taps for its first moment
const MAX_QUEUE = 4;
const CONFETTI = 26;
const CONFETTI_COLORS = ['#fcd34d', '#f59e0b', '#fde68a', '#f472b6', '#60a5fa', '#34d399', '#c084fc'];

/** What reaching `level` in `skill` opens up: nodes, recipes, metals, gems, crops, tools and obstacle slots. */
export function unlocksAtLevel(skill, level) {
    const found = [];
    const add = (icon, name) => found.push({ icon, name });
    for (const n of SKILLS[skill]?.nodes || []) if (n.levelReq === level) add(n.produces ? resIcon(n.produces) : n.bonfireLog ? resIcon(n.bonfireLog) : SKILLS[skill].icon, n.name);   // a log to burn shows as its log
    if (skill === 'smithing') {
        for (const r of SMELTING_RECIPES) if (r.levelReq === level) add(resIcon(r.produces), r.name);
        if (level === ANVIL_LEVEL_PER_UPGRADE) add(sprite('item/Weapon/3', { scale: 0.625, cls: 'soft res-spr', fallback: '⚒️' }), 'The anvil');
    }
    if (skill === 'crafting') {
        for (const g of GEM_TIERS) if (g.levelReq === level) add(resIcon(g.gem), `${RESOURCES[g.gem]?.name || g.gem} jewellery`);
        for (const b of JEWEL_BARS) if (b.levelReq === level) add(resIcon(b.bar), `${b.name} settings`);
    }
    for (const [id, tool] of Object.entries(TOOLS)) {   // the next tool for this skill is for sale in the Shop (systems/tools.js)
        if (tool.skill !== skill) continue;
        for (const t of tool.tiers) if (t.levelReq === level) add(toolIcon(id), `${t.name}, in the Shop`);
    }
    if (skill === 'farming') for (const c of CROPS) if (c.levelReq === level) add(resIcon(c.produces), c.name);
    if (skill === 'agility') AGILITY_SLOTS.forEach((slot, i) => { if (slot.levelReq === level) add(sprite(slot.obstacles[0] ? `obstacle/${slot.obstacles[0].id}` : feature('agility').icon, { scale: 0.625, cls: 'soft res-spr', fallback: '🧱' }), `Obstacle slot ${i + 1}`); });
    return found;
}

/**
 * A level-up worth a celebration: a milestone (every tenth level, and 99) or one that opens something.
 * Returns the card, or null for an ordinary level (a toast is enough).
 */
export function levelCelebration(ev) {
    const skill = SKILLS[ev.skill];
    if (!skill) return null;
    const from = Number.isFinite(ev.from) ? ev.from : ev.level - 1;
    const opened = [];
    for (let level = from + 1; level <= ev.level; level++) opened.push(...unlocksAtLevel(ev.skill, level));
    const milestone = ev.level >= 99 || Math.floor(ev.level / 10) > Math.floor(from / 10);
    if (!milestone && !opened.length) return null;
    return {
        key: `level:${ev.skill}`,
        kind: ev.level >= 99 ? 'legend' : 'level',
        icon: sprite(feature(ev.skill).icon, { scale: 2, fallback: skill.icon }),
        art: artStyle(ev.skill),   // the skill's place, painted
        kicker: ev.level >= 99 ? 'Mastered' : 'Level up',
        title: `${skill.name} ${ev.level}`,
        lines: opened.slice(0, 4).map(o => `${o.icon} ${esc(o.name)}`)
    };
}

/**
 * New places, as one card: a single unlock shows its painting, its name and what it is for; several
 * at once (the first boss opens four) share a card of small pictures, so nothing queues up. A click
 * on the card, or on one of its pictures, goes there.
 */
export function unlockCelebration(ids) {
    const places = ids.map(id => ({ id, tab: Object.hasOwn(FEATURE_TAB, id) ? FEATURE_TAB[id] : id, ...feature(id) }));
    if (places.length === 1) {
        const [p] = places;
        return { key: `unlock:${p.id}`, kind: 'unlock', art: artStyle(p.id), kicker: 'Unlocked', title: p.name, note: p.blurb, go: p.tab, ms: UNLOCK_MS };
    }
    return { key: `unlock:${ids.join('+')}`, kind: 'unlock', kicker: 'Unlocked', title: `${places.length} new places`,
        tiles: places.map(p => ({ art: artStyle(p.id), name: p.name, go: p.tab })), ms: UNLOCK_MS + 1000 * places.length };
}

/** The daily crate, opened: the loot comes out one piece at a time. `banked` crates are still waiting. */
/**
 * The crate opened: its contents popping out one by one, and seven little crates for the way to the
 * next great one (`toward`: crates opened since the last; a great crate fills them all).
 */
export function renderCrateModal(result, banked, toward = 0) {
    const loot = [
        { icon: sprite('gold', { scale: 0.75, cls: 'soft', fallback: '🪙' }), text: `+${fmt(result.gold)} gold`, cls: 'gold' },
        { icon: resIcon('essence', { scale: 0.75 }), text: `+${fmt(result.essence)} essence`, cls: 'essence' },
        ...Object.entries(result.materials).map(([id, qty]) => ({ icon: resIcon(id, { scale: 0.75 }), text: `${fmt(qty)}× ${esc(RESOURCES[id]?.name || id)}`, cls: RESOURCES[id]?.category === 'gem' ? 'gem' : '' }))
    ];
    const lit = result.great ? GREAT_CRATE_EVERY : toward;
    const pips = Array.from({ length: GREAT_CRATE_EVERY }, (_, i) => `<i class="${i < lit ? 'on' : ''}${i === GREAT_CRATE_EVERY - 1 ? ' great' : ''}">${sprite('crate', { scale: i === GREAT_CRATE_EVERY - 1 ? 0.75 : 0.5, cls: 'soft' })}</i>`).join('');
    const left = GREAT_CRATE_EVERY - toward;
    return `<div class="modal-content narrow crate-modal painted${result.great ? ' great' : ''}" style="${paintStyle('vault', 'center 45%')}">
        <div class="crate-stage" aria-hidden="true"><span class="crate-rays"></span><span class="crate-box">${sprite('crate', { scale: 3, fallback: '📦' })}</span></div>
        <div class="modal-header">${result.great ? 'A great crate' : 'Daily crate'}</div>
        <ul class="crate-loot">${loot.map((l, i) => `<li class="${l.cls}" style="--i:${i}"><span>${l.icon}</span>${l.text}</li>`).join('')}</ul>
        <div class="crate-way" title="Every ${GREAT_CRATE_EVERY}th crate opened is a great crate: three times the gold, twice the rest, and a better gem">
            <span class="crate-pips" aria-hidden="true">${pips}</span>
            <span class="muted small">${result.great ? 'Three times the gold, twice the rest, and a better gem' : `${left === 1 ? 'The next crate is' : `${left} more crates to`} a great one`}</span>
        </div>
        <div class="modal-footer">
            ${banked > 0 ? `<button class="modal-btn btn-cancel" onclick="FI.claimDaily()">Next crate (${banked})</button>` : ''}
            <button class="modal-btn btn-confirm" onclick="FI.closeModal()">Collect</button>
        </div>
    </div>`;
}

/**
 * The celebration layer in `root`: one card at a time, a short queue, confetti. While `blocked()`
 * (a dialog is open) cards wait in the queue; `resume()` shows them once it closes.
 */
/** What comes once in a life: the story's cards, a pet, and what says so itself (`once`: a unique, a new rank; a card that stays until it is tapped). */
const onceOnly = card => !!(card.sticky || card.once) || /\b(pet|act-card|lord-words)\b/.test(card.kind || '');
/** Does it wait for the player's return while the page is out of sight? What comes once, and a new place. */
const waitsFor = card => onceOnly(card) || /^unlock\b/.test(card.kind || '');

export function createRewards(root, { blocked = () => false, go = () => {}, confetti: wantConfetti = () => true, say = () => {} } = {}) {
    const queue = [];
    let showing = null;
    let timer = 0;
    const reduced = () => document.body.classList.contains('reduced-motion') || !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    function confetti(x, y) {
        if (reduced() || !wantConfetti() || !document.body.animate) return;
        for (let i = 0; i < CONFETTI; i++) {
            const bit = document.createElement('i');
            bit.className = 'confetti';
            bit.style.left = `${x}px`;
            bit.style.top = `${y}px`;
            bit.style.background = CONFETTI_COLORS[i % CONFETTI_COLORS.length];
            root.appendChild(bit);
            const angle = (i / CONFETTI) * Math.PI * 2 + Math.random() * 0.4;
            const speed = 120 + Math.random() * 150;
            const dx = Math.cos(angle) * speed;
            const dy = Math.sin(angle) * speed * 0.7 - 60;
            const spin = (Math.random() - 0.5) * 900;
            const anim = bit.animate([
                { transform: 'translate(0, 0) rotate(0deg)', opacity: 1 },
                { transform: `translate(${dx}px, ${dy}px) rotate(${spin / 2}deg)`, opacity: 1, offset: 0.45 },
                { transform: `translate(${dx * 1.25}px, ${dy + 190}px) rotate(${spin}deg)`, opacity: 0 }
            ], { duration: 1300 + Math.random() * 500, easing: 'cubic-bezier(.2,.7,.4,1)' });
            anim.onfinish = () => bit.remove();
            anim.oncancel = () => bit.remove();
        }
    }

    function show(card) {
        showing = card;
        clearTimeout(timer);
        root.querySelector('.celebration')?.remove();
        const node = document.createElement('div');
        const tappable = !!(card.go || card.tiles || card.act || card.sticky);   // (what stays until it is tapped can be)
        node.className = `celebration ${card.kind || ''}${card.art ? ' pictured' : ''}${tappable ? ' clickable' : ''}`;
        say([card.kicker, card.title, ...(card.lines || []), card.note].filter(Boolean).join('. '));   // (a screen reader hears it: main.js's announcer)
        // The words in one box: under the picture on a wide screen, beside it on a phone (a banner).
        node.innerHTML = `${card.art ? `<span class="cel-art" style="${card.art}" aria-hidden="true"></span>` : '<span class="cel-rays" aria-hidden="true"></span>'}
            ${card.icon ? `<span class="cel-icon" aria-hidden="true">${card.icon}</span>` : ''}
            <span class="cel-text">
                <span class="cel-kicker">${esc(card.kicker)}</span>
                <strong class="cel-title">${esc(card.title)}</strong>
                ${card.lines?.length ? `<span class="cel-lines">${card.lines.map(l => `<span>${l}</span>`).join('')}</span>` : ''}
                ${card.note ? `<span class="cel-note">${esc(card.note)}</span>` : ''}
                ${card.go ? '<span class="cel-go">Take a look →</span>' : ''}
                ${card.act ? `<button type="button" class="cel-act">${esc(card.act.label)}</button>` : ''}
            </span>
            ${card.tiles ? `<span class="cel-tiles">${card.tiles.map((t, i) => `<button type="button" class="cel-tile" data-tile="${i}" style="${t.art}"><span>${esc(t.name)}</span></button>`).join('')}</span>` : ''}
            ${tappable ? '<button type="button" class="cel-close" aria-label="Dismiss">✕</button>' : ''}`;
        // A card with somewhere to go is a button: the whole card, or each of its pictures; one with an action
        // (`act`: { label, run }, a legendary's Equip) has a button for it, and a tap elsewhere dismisses it. It
        // ignores the first moment after it appears, so a tap already on its way to the monster doesn't count.
        if (tappable) {
            const shownAt = Date.now();
            node.addEventListener('click', event => {
                if (Date.now() - shownAt < ARM_MS) return;
                if (card.act && event.target.closest?.('.cel-act')) { clearTimeout(timer); next(); card.act.run(); return; }
                const close = event.target.closest?.('.cel-close');
                const tile = event.target.closest?.('[data-tile]');
                const where = close ? null : tile ? card.tiles[Number(tile.dataset.tile)]?.go : card.go;
                if (card.tiles && !tile && !close) return;
                clearTimeout(timer);
                next();
                if (where) go(where);
            });
        }
        root.appendChild(node);
        requestAnimationFrame(() => {
            // a card already replaced (two in one moment) or a hidden page measures as the corner: no confetti from there
            if (!node.isConnected || document.hidden) return;
            const box = node.getBoundingClientRect();
            confetti(box.left + box.width / 2, box.top + box.height * 0.35);
        });
        if (!card.sticky) timer = setTimeout(next, card.ms || SHOW_MS);   // a sticky card stays until it is tapped
    }

    function next() {
        // nobody is looking: the cards wait for the player's return instead of passing unseen
        if (document.hidden) { clearTimeout(timer); timer = setTimeout(next, 1000); return; }
        if (blocked()) { // a dialog came up: let the current card go, keep the rest for later
            showing = null;
            const node = root.querySelector('.celebration');
            if (node) { node.classList.add('leaving'); setTimeout(() => node.remove(), 400); }
            return;
        }
        const card = queue.shift();
        if (card) { show(card); return; }
        showing = null;
        const node = root.querySelector('.celebration');
        if (!node) return;
        node.classList.add('leaving');
        setTimeout(() => node.remove(), 400);
    }

    return {
        /** Queue a card: { key?, kind, icon, kicker, title, lines?: [html pills], note?: text, act?: { label, run }, ms?, sticky?, once? }. A card with the same key replaces the queued one; a sticky one stays until it is tapped; `once` comes once in a life and waits for a page out of sight. */
        celebrate(card) {
            // nobody is watching: the toast and the log keep the record, but a new place's card and what comes once wait for the return
            // (the Lords' and the acts' were lost to a hidden tab until December 2026: their kind says more than 'unlock')
            if (document.hidden && !waitsFor(card)) return;
            if (showing && card.key && showing.key === card.key) { show(card); return; }
            const same = card.key ? queue.findIndex(q => q.key === card.key) : -1;
            if (same >= 0) queue[same] = card; else queue.push(card);
            while (queue.length > MAX_QUEUE) { const i = queue.findIndex(q => !onceOnly(q)); queue.splice(Math.max(0, i), 1); }   // (too many: the oldest goes, what comes once last)
            if (!showing && !blocked()) next();
        },
        /** The dialog that held the cards back has closed. */
        resume() {
            if (!showing && queue.length && !blocked() && !document.hidden) next();
        }
    };
}
