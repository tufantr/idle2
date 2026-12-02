#!/usr/bin/env node
// How deep a door's Unsung a hero fells (src/data/endboss.js), for heroes the simulator saved at their walls:
//
//   node tools/unsung.mjs runs/hero-1-1700.json runs/hero-1-2000.json [--tries=12]
//   [--build=blade31|bulwark31|...] [--food=none|20|plenty]   (a War Tree build of tools/simlib.mjs learned first; his dishes)
//   [--blow=150] [--hp=3.6] [--risen=1.6]                     (try other strengths)
//
// Each hero fights it as he was saved, with the camp he had pushed his best stage with, without strikes, at doors of one strength
// after another; the table gives the deepest he fells in half of his tries or more, against his best stage. A door is as strong
// as the stages a tenth past it (UNSUNG.reach), so it should fall about where the two meet: strength ≈ best.

import { readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { Game } from '../src/game.js';
import { rng, seededRandom } from '../src/core/rng.js';
import { UNSUNG } from '../src/data/endboss.js';
import { unsungEnemy, unsungOdds } from '../src/systems/endboss.js';
import { returnToStages } from '../src/systems/dungeon.js';
import { xpForCombatLevel } from '../src/core/xp.js';
import { RESOURCES } from '../src/data/resources.js';
import { BUILDS } from './simlib.mjs';

const args = Object.fromEntries(process.argv.slice(2).filter(a => a.startsWith('--')).map(a => { const [k, v] = a.slice(2).split('='); return [k, v === undefined ? true : v]; }));
const files = process.argv.slice(2).filter(a => !a.startsWith('--'));
if (!files.length) { console.error('node tools/unsung.mjs <save.json>... [--tries=12] [--build=...] [--food=none|20|plenty] [--blow=] [--hp=] [--risen=]'); process.exit(2); }
const TRIES = Number(args.tries || 12);
const BUILD = args.build ? BUILDS[args.build] : null;
if (args.build && !BUILD) { console.error(`--build: one of ${Object.keys(BUILDS).join(', ')}`); process.exit(2); }
const FOODS = Object.values(RESOURCES).filter(r => r.heal > 0).sort((a, b) => b.heal - a.heal);
const HP = Number(args.hp || UNSUNG.hp) / UNSUNG.hp;
const BLOW = Number(args.blow || UNSUNG.blow) / UNSUNG.blow;
const RISEN = Number(args.risen || UNSUNG.risenBlow) / UNSUNG.risenBlow;

/** One try: did it fall, how long it took, the share of its health dealt, dishes eaten. */
function attempt(text, strength, seed) {
    rng.setSource(seededRandom(seed));
    const raw = JSON.parse(text);
    let now = Number(raw.meta?.lastActiveAt) || 0;
    const game = new Game(raw.state || raw, now);
    const s = game.state;
    s.settings.autoPrestige = false;
    s.trials.active = null;
    if (s.combat.mode !== 'stages') returnToStages(game);
    if (BUILD) {
        s.talents.ranks = {};
        s.skills.combat.xp = Math.max(s.skills.combat.xp, xpForCombatLevel(99 + BUILD.length));
        game.recompute();
        for (const id of BUILD) if (!game.learnTalent(id)) throw new Error(`can't learn ${id}`);
    }
    if (args.food) { for (const f of FOODS) s.resources[f.id] = 0; s.resources[FOODS[0].id] = args.food === 'plenty' ? 1e7 : args.food === 'none' ? 0 : Number(args.food); s.combat.autoEat = 'auto'; }
    s.settings.devUnlockAll = true;   // (its door open to a hero of any depth)
    game.recompute();
    if (!game.challengeUnsung()) return null;
    const e = unsungEnemy(s, { n: 0, stage: UNSUNG.from, strength });
    Object.assign(s.combat.enemy, e, { hp: Math.floor(e.maxHp * HP), maxHp: Math.floor(e.maxHp * HP), atk: e.atk * BLOW });
    const meals = FOODS.reduce((n, f) => n + s.resources[f.id], 0);
    const start = now;
    let dealt = 0;
    let rose = false;
    while (s.combat.mode === 'unsung' && now - start < UNSUNG.timeMs + 5000) {
        const enemy = s.combat.enemy;
        dealt = 1 - Math.max(0, enemy.hp) / enemy.maxHp;
        if (enemy.risen && !rose) { rose = true; enemy.atk *= RISEN; }
        now += 100;
        game.tick(now);
        game.drainEvents();
    }
    return { won: s.unsung.falls > 0, ms: now - start, dealt, ate: meals - FOODS.reduce((n, f) => n + s.resources[f.id], 0) };
}

console.log('| Hero | Best stage | Fells a door as strong as stage | Against his best | Takes | Dishes | Why not ten deeper |');
console.log('|---|---|---|---|---|---|---|');
for (const file of files) {
    const text = readFileSync(file, 'utf8');
    const raw = JSON.parse(text);
    const best = (raw.state || raw).combat.bestStage;
    const tryAt = strength => Array.from({ length: TRIES }, (_, i) => attempt(text, strength, 1000 + i)).filter(Boolean);
    const wins = list => list.filter(t => t.won).length;
    let deepest = null;
    let last = null;
    let above = null;
    for (let strength = Math.max(100, Math.floor(best / 10) * 10 - 200); strength <= best + 200; strength += 10) {
        const list = tryAt(strength);
        if (wins(list) * 2 >= list.length) { deepest = strength; last = list; above = null; } else { above ||= list; if (deepest !== null && strength > deepest + 30) break; }
    }
    const mean = (list, f) => list.reduce((n, t) => n + f(t), 0) / Math.max(1, list.length);
    const won = last?.filter(t => t.won) || [];
    const why = above ? (mean(above, t => (t.ms >= UNSUNG.timeMs - 200 ? 1 : 0)) > 0.5 ? `its clock (${(mean(above, t => t.dealt) * 100).toFixed(0)}% dealt)` : `he falls after ${(mean(above, t => t.ms) / 1000).toFixed(0)} s (${(mean(above, t => t.dealt) * 100).toFixed(0)}% dealt)`) : '';
    console.log(`| ${basename(file, '.json')} | ${best} | ${deepest ?? 'none'} | ${deepest === null ? '' : deepest - best} | ${won.length ? `${(mean(won, t => t.ms) / 1000).toFixed(0)} s` : ''} | ${last ? mean(last, t => t.ate).toFixed(0) : ''} | ${why} |`);
}
