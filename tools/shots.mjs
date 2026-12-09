#!/usr/bin/env node
// Screenshots of the game at a desktop and a phone width, with the two checks a layout change most
// often breaks: nothing may scroll sideways, and the page may not throw or log an error. Tabs are
// shot in a late-game save so that every one of them has something in it.
//
//   node tools/shots.mjs                          # the default tabs
//   node tools/shots.mjs combat,mining,inventory  # just these (any tab id: farming, events, settings...;
//                                                 # 'battle' is the fight filling the screen; 'map' and
//                                                 # 'prestige' are those dialogs over the game, 'signup' the
//                                                 # ('cradleshut', 'cradle' and 'cradlemap' the Unsung's door, 'unsung' and 'unsungrisen' its fight,
//                                                 # 'unsungfalls' its card and 'crown' Settings' crown: data/endboss.js;
//                                                 # 'whatsnew' the newest release's card; 'dungeonwall' the dock's dungeon at a wall: systems/wall.js;
//                                                 # 'lordwords' a Lord's words, 'act' an act's card and
//                                                 # 'chronicle' a veteran's story in the Records: data/story.js)
//                                                 # account dialog's register form, 'power'
//                                                 # the hero's Sources of power; 'anvil'
//                                                 # is Smithing's anvil step; 'options' Settings' options;
//                                                 # 'trials' is the prestige
//                                                 # dialog with Trials cleared and one picked, 'pact'
//                                                 # the same deep, rungs cleared and a Pact of two
//                                                 # with the week's picked, and 'trialfight' a fight
//                                                 # in a Pact; 'ascend' the
//                                                 # dialog's Ascend row with what it opens ('ascend3' and 'ascend4' before
//                                                 # those two), 'ascended' its card, 'shieldarm' a fight in Shield Arm, 'tiersatonce' a deep hero's first and
//                                                 # 'shieldpick' its card in the dialog,
//                                                 # 'pets' the Collection, 'capes' Settings' capes, 'medals' their
//                                                 # ladders, 'petfight' a gilded pet in the fight;
//                                                 # 'beasts' the bestiary with hunts, 'beastcard' a
//                                                 # kind's card, 'hunting' the fight in a hunt and
//                                                 # 'landpicks' Settings' lands to stand in;
//                                                 # 'holdline' a boss in Hold the Line, 'builds' the War
//                                                 # Tree's two builds and 'buildrow' the pick of one; 'refit' a new piece in the
//                                                 # bag compared with the reinforced one it would replace;
//                                                 # 'banner' the fight under a clan banner of ×2;
//                                                 # 'clantable' the Clan tab's one table and its
//                                                 # crowns, 'clanswitch' its first week, last week's
//                                                 # crowns still the divisions';
//                                                 # 'clanhall' the Clan tab signed in ('clanquests' its quests, 'clanlife' its life), its hall at the
//                                                 # Longhouse, 'hallgive' a gift to its Forge picked
//                                                 # and 'bannerpick' its banner picker, 'clanwords'
//                                                 # its owner's dialog for its words; 'account'
//                                                 # Settings signed in and flagged, 'clancapped' a
//                                                 # flagged account's attack card, 'clanlist' the
//                                                 # clans to find: the API is answered by the
//                                                 # tool, CLAN_API below; 'catchup' is the bar a
//                                                 # day away is replayed behind, and 'reentry' the
//                                                 # welcome-back after it, with the world's strip:
//                                                 # RETURN_SHOTS below)
//   node tools/shots.mjs --fresh                  # a brand-new player's first minutes: the title card, the first
//                                                 # fight, the first skill at work, the first place to open
//   node tools/shots.mjs <tabs> --reduced         # with reduced motion asked for (<name>-still-<width>.png)
//   node tools/shots.mjs <tabs> --on=2026-12-20   # as it looks that day, by the browser's clock (a festival, a week's end)
//
// Writes shots/<name>-<width>.png (git-ignored) and exits 1 on overflow or errors.
// Needs Playwright, once:  npm i --no-save playwright && npx playwright install chromium

import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { extname, join, normalize, dirname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'shots');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
    '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.woff2': 'font/woff2' };
const VIEWPORTS = [{ width: 1280, height: 900 }, { width: 390, height: 844 }];
// 'battle' is not a tab: it is the combat tab with the fight on, which fills the screen.
const DEFAULT_TABS = ['combat', 'battle', 'mining', 'smithing', 'anvil', 'cooking', 'farming', 'inventory', 'shop', 'achievements', 'dungeons', 'map'];
// A step inside a tab, shot like a tab.
const STEPS = {
    anvil: () => { FI.switchTab('smithing'); FI.smithView('anvil'); },
    // work with materials under way: the header's XP an hour and time to the next level, and how long the materials last
    smelting: () => { FI.switchTab('smithing'); FI.smithView('smelt'); FI.smelt('iron_bar'); document.querySelector('.node-card.active')?.scrollIntoView({ block: 'center' }); },
    options: () => { const st = FI.game().state.stats; st.strikes = Math.max(1, st.strikes || 0); FI.switchTab('settings'); document.querySelector('.opt-groups')?.scrollIntoView({ block: 'center' }); },   // Settings' options, in their groups (hold to strike's once he has struck)
    // the Hall's Records with Trials tried and runs behind it: a Trial's, a Pact's, one from a save that kept no start time
    records: () => {
        const g = FI.game(); const s = g.state; const HOUR = 3600000; const now = g.now;
        s.trials.best = { brutes: 214, glass: 188, rusted: 231, faithless: 142 };
        s.prestige.runs = [[50, 96, 0, 0], [30, 184, 5400000], [20, 201, 7200000, ['brutes']], [10, 236, 9300000], [5, 218, 4100000, ['glass', 'fasting']], [1, 241, 2400000]]
            .map(([ago, stage, ms, trials]) => ({ at: now - ago * HOUR, stage, tokens: Math.round(stage ** 2 / 3), ms, ...(trials ? { trials } : {}) }));
        FI.switchTab('achievements'); FI.hallView('records');
        document.querySelector('.run-log')?.closest('section')?.scrollIntoView({ block: 'center' });
    },
    // a run at its wall, without Auto: the dock offers the dungeon he clears, beside Prestige (systems/wall.js, R31)
    dungeonwall: async () => {
        const g = FI.game(); const s = g.state; const c = s.combat;
        Object.assign(s.prestige, { count: 1, firstAt: g.now, tokens: Math.max(s.prestige.tokens, 5e4) });   // (one prestige: Auto not earned yet)
        s.settings.autoPrestige = false;
        FI.switchTab('combat'); if (!c.active) FI.toggleCombat();
        c.stallMs = 4 * 60 * 1000;
        g.recompute();
        await new Promise(r => setTimeout(r, 400));
        document.querySelector('.dock-dungeon')?.scrollIntoView({ block: 'center' });
    },
    // the story (data/story.js): a Lord's words on its first fall, an act's card, and a veteran's Chronicle (its remembered story,
    // then a Lord, a medal and an Ascension dated)
    lordwords: async () => {
        const { lordWords } = await import('/src/data/story.js');
        document.head.insertAdjacentHTML('beforeend', '<style>#celebrate { display: block !important; }</style>');
        FI.game().emit({ type: 'lordFell', ...lordWords(1500) });
        // (it waits behind the cards the late-game save brought, a few seconds each)
        for (let i = 0; i < 120 && !document.querySelector('.celebration.lord-words'); i++) await new Promise(r => setTimeout(r, 250));
        await new Promise(r => setTimeout(r, 600));
    },
    act: async () => {
        document.head.insertAdjacentHTML('beforeend', '<style>#celebrate { display: block !important; }</style>');
        FI.game().emit({ type: 'act', id: 'act2', stage: 501 });
        for (let i = 0; i < 120 && !document.querySelector('.celebration.act-card'); i++) await new Promise(r => setTimeout(r, 250));
        await new Promise(r => setTimeout(r, 600));
    },
    // the Unsung (data/endboss.js): its panel on the Dungeons tab shut, then open with a best try; the map's door; the fight in its
    // first form and risen; the card as it falls; the crown's switch
    cradleshut: () => { const g = FI.game(); const s = g.state; Object.assign(s.combat, { bestStage: 1620, maxStage: 1500 }); s.seen.cradle = true; s.settings.devUnlockAll = false; for (const id of ['dungeons', 'achievements', 'shop', 'clan']) s.unlocks[id] = true; g.recompute(); FI.switchTab('dungeons'); document.querySelector('.cradle-panel')?.scrollIntoView({ block: 'center' }); },
    cradle: () => { const g = FI.game(); const s = g.state; Object.assign(s.combat, { bestStage: 2110, maxStage: 2090 }); Object.assign(s.unsung, { tries: 6, best: 0.37 }); s.prestige.tokens = 1e36; g.recompute(); FI.switchTab('dungeons'); document.querySelector('.cradle-panel')?.scrollIntoView({ block: 'center' }); },
    cradlemap: () => { const g = FI.game(); const s = g.state; Object.assign(s.combat, { bestStage: 2110, maxStage: 2090 }); g.recompute(); FI.openMap('cradle'); },
    unsung: async () => {
        const g = FI.game(); const s = g.state;
        Object.assign(s.combat, { bestStage: 2250, maxStage: 2200 }); s.trials.active = null; s.prestige.tokens = 3e43; s.resources.cooked_shark = 60; g.recompute();
        FI.challengeUnsung(); const e = s.combat.enemy; e.maxHp *= 1e5; e.hp = e.maxHp * 0.83; await new Promise(r => setTimeout(r, 4200));   // (a hero who holds his ground, whatever the save's strength)
    },
    unsungrisen: async () => {
        const g = FI.game(); const s = g.state;
        Object.assign(s.combat, { bestStage: 2250, maxStage: 2200 }); s.trials.active = null; s.prestige.tokens = 3e43; g.recompute();
        FI.challengeUnsung(); await new Promise(r => setTimeout(r, 1200));
        const e = s.combat.enemy; e.maxHp *= 1e5; e.hp = Math.floor(e.maxHp * 0.5) * (1 + 1e-9);
        for (let i = 0; i < 60 && !e.risen; i++) await new Promise(r => setTimeout(r, 100));
        await new Promise(r => setTimeout(r, 500));
    },
    unsungfalls: async () => {
        document.head.insertAdjacentHTML('beforeend', '<style>#celebrate { display: block !important; }</style>');
        const g = FI.game(); const s = g.state;
        Object.assign(s.combat, { bestStage: 2250, maxStage: 2200 }); s.trials.active = null; s.prestige.tokens = 1e45; s.unsung.tries = 13; g.recompute();
        FI.challengeUnsung(); await new Promise(r => setTimeout(r, 900));
        s.combat.enemy.hp = 1;
        for (let i = 0; i < 160 && !document.querySelector('.celebration.legend.act-card'); i++) await new Promise(r => setTimeout(r, 250));
        await new Promise(r => setTimeout(r, 900));
    },
    crown: () => { const g = FI.game(); const s = g.state; Object.assign(s.combat, { bestStage: 2300 }); s.unsung.falls = 1; s.hero.crown = true; s.skills.mining.xp = 14e6; g.recompute(); FI.switchTab('settings'); document.querySelector('.cape-picks')?.scrollIntoView({ block: 'center' }); },
    // the "What's new" card of the newest release, to a player who has met all of it (data/changes.js)
    whatsnew: async () => {
        const { CHANGES } = await import('/src/data/changes.js');
        const { changesToTell } = await import('/src/systems/changes.js');
        const { renderWhatsNew } = await import('/src/ui/render.js');
        const s = FI.game().state;
        s.meta.changesSeen = CHANGES[1]?.id || '';
        const overlay = Object.assign(document.createElement('div'), { className: 'modal-overlay active', innerHTML: renderWhatsNew(changesToTell(s)) });
        document.getElementById('modal-root').append(overlay);
        await new Promise(r => setTimeout(r, 900));
    },
    chronicle: async () => {
        const { rememberStory } = await import('/src/systems/chronicle.js');
        const g = FI.game(); const s = g.state; const now = g.now;
        Object.assign(s.combat, { lordsBeaten: Math.max(s.combat.lordsBeaten || 0, 1000), bestStage: Math.max(s.combat.bestStage, 1050) });
        s.chronicle = s.chronicle.filter(e => !(e.kind === 'lord' && e.id === 'Iron Dragon'));
        rememberStory(s, now);
        s.chronicle.push({ t: now - 3600000, kind: 'medal', id: 'deep_1000' }, { t: now - 1800000, kind: 'ascension', id: '2' }, { t: now - 60000, kind: 'lord', id: 'Iron Dragon' });
        FI.switchTab('achievements'); FI.hallView('records');
        document.querySelector('.chronicle')?.closest('section')?.scrollIntoView({ block: 'start' });
    },
    bestiary: () => { const c = FI.game().state.combat; c.bestStage = Math.max(c.bestStage, 190); FI.switchTab('achievements'); FI.hallView('bestiary'); },
    stratum: () => { const g = FI.game(); const c = g.state.combat; c.bestStage = Math.max(c.bestStage, 190); c.maxStage = 187; g.setStage(187); g.state.trials.active = null; g.recompute(); FI.switchTab('combat'); if (!c.active) FI.toggleCombat(); },
    // a hero past 99 back in the fight: the purse's talent points, the dock's Perks card and his level past 99
    warfight: async () => {
        const { xpForCombatLevel } = await import('/src/core/xp.js');
        const g = FI.game(); const s = g.state;
        s.skills.combat.xp = xpForCombatLevel(112) + 1000; s.seen.talents = true; g.recompute();
        FI.switchTab('combat'); if (!s.combat.active) FI.toggleCombat();
    },
    // the Shop's Charms (data/charms.js), some held, and Mining's header with its gloves' charges
    charms: () => {
        const g = FI.game(); const s = g.state;
        s.charms = { gem_gloves: 432, compost_sack: 4 }; s.resources.essence = Math.max(s.resources.essence, 2500); g.recompute();
        FI.switchTab('shop');
        document.querySelector('.charms-panel')?.scrollIntoView({ block: 'center' });
    },
    // the event shop during an event: the charms opened, for tokens
    eventcharms: () => { const g = FI.game(); g.state.settings.forceEvent = 'guild_fair'; g.state.events.tokens = 60; g.recompute(); FI.switchTab('events'); document.querySelector('.token-btn[onclick*="buyEventCharm"]')?.scrollIntoView({ block: 'center' }); },
    gemgloves: () => { const g = FI.game(); g.state.charms = { gem_gloves: 432 }; g.recompute(); FI.switchTab('mining'); },
    // the first Ascension's card, with what it opened (data/ascension.js ascensionOpens)
    ascended: async () => {
        document.head.insertAdjacentHTML('beforeend', '<style>#celebrate { display: block !important; }</style>');
        const g = FI.game(); const s = g.state;
        Object.assign(s.combat, { bestStage: 520, maxStage: 500 }); Object.assign(s.prestige, { tokens: 104000, runStartedAt: 0 }); Object.assign(s.ascension, { lastAt: 0, count: 0, stars: 0 });
        g.recompute(); g.ascend();
        for (let i = 0; i < 160 && !/Ascension 1/i.test(document.querySelector('.celebration')?.textContent || ''); i++) await new Promise(r => setTimeout(r, 250));
        await new Promise(r => setTimeout(r, 600));
    },
    // the bestiary with hunts open (systems/hunt.js): a land hunted, a kind under way, and a land known whose painting stands behind him
    beasts: async () => {
        const { BESTIARY } = await import('/src/data/bestiary.js');
        const g = FI.game(); const s = g.state; const kills = s.stats.killsByMonster;
        Object.assign(s.combat, { bestStage: 620, maxStage: 520, stage: 512 }); s.trials.active = null;
        BESTIARY.slice(0, 22).forEach((group, i) => group.monsters.forEach((m, j) => { kills[m.name] = i === 0 ? 1000 + 37 * j : [1480, 237, 64, 8, 5][(i + j) % 5]; }));
        s.hero.land = 'meadow'; g.recompute(); g.startHunt('Wolf'); FI.switchTab('achievements'); FI.hallView('bestiary');
    },
    hunting: async () => { const g = FI.game(); const s = g.state; Object.assign(s.combat, { bestStage: 620, maxStage: 520 }); s.trials.active = null; s.stats.killsByMonster.Wolf = 237; g.setStage(512); g.startHunt('Wolf'); g.recompute(); FI.switchTab('combat'); },
    landpicks: async () => {
        const { BESTIARY } = await import('/src/data/bestiary.js');
        const g = FI.game(); const s = g.state; const kills = s.stats.killsByMonster;
        for (const id of ['meadow', 'ember', 'starless', 'crystal_depths', 'pandemonium']) for (const m of BESTIARY.find(b => b.id === id).monsters) kills[m.name] = 1000;
        g.setHeroLand('ember'); FI.switchTab('settings'); document.querySelector('.land-picks')?.scrollIntoView({ block: 'center' });
    },
    // collections without power (R34): the pets with two gilded (Pebble back in his plain coat) and the dungeons' companions, one at his side; Settings' capes, two trimmed; the medals' ladders
    pets: async () => {
        const g = FI.game(); const s = g.state; Object.assign(s.combat, { bestStage: 620 }); for (const id of ['pebble', 'twig', 'scout', 'fang', 'finn', 'crumb', 'sprout']) s.pets[id] = true;
        s.gildedPets = { pebble: true, fang: true }; s.plainPets = { pebble: true }; s.bossPets = { kinglet: true, junior: true, nibbles: true, puddle: true }; g.setCompanion('nibbles'); FI.switchTab('achievements'); FI.hallView('collection');
    },
    capes: () => { const g = FI.game(); const s = g.state; for (const id of ['mining', 'combat', 'cooking']) s.skills[id].xp = 2 * 13034431; s.skills.smithing.xp = 14e6; g.recompute(); g.setHeroCape('mining'); FI.switchTab('settings'); document.querySelector('.cape-picks')?.scrollIntoView({ block: 'center' }); },
    medals: () => { const g = FI.game(); if (g.state.combat.active) FI.toggleCombat(); g.state.unlocks.achievements = true; g.state.settings.devUnlockAll = false; FI.switchTab('achievements'); FI.hallView('medals'); },
    companions: () => { const g = FI.game(); const s = g.state; if (s.combat.active) FI.toggleCombat(); s.settings.devUnlockAll = true; Object.assign(s.combat, { bestStage: 620 }); s.bossPets = { kinglet: true, junior: true, nibbles: true, puddle: true }; g.setCompanion('nibbles'); FI.switchTab('achievements'); FI.hallView('collection'); [...document.querySelectorAll('.pet-grid')][1]?.closest('section')?.scrollIntoView({ block: 'center' }); },
    petfight: () => { const g = FI.game(); const s = g.state; s.bossPets = { nibbles: true }; s.pets.fang = true; s.gildedPets = { fang: true }; g.setCompanion('fang'); FI.switchTab('combat'); if (!s.combat.active) FI.toggleCombat(); },
    // Hold the Line (data/trials.js): a boss on its last sliver, the hero with seconds still to stand
    holdline: () => {
        const g = FI.game(); const s = g.state;
        Object.assign(s.ascension, { count: 1, stars: 20 }); s.trials.active = ['hold_the_line'];
        Object.assign(s.combat, { bestStage: 640, maxStage: 560, farmMode: false, regroupLeft: 0 }); g.recompute();
        g.setStage(560); FI.switchTab('combat'); if (!s.combat.active) FI.toggleCombat();
        const c = s.combat; const d = g.derived; d.atk = 1e40; d.maxHp = 1e40; c.hp = 7.4e39; d.dodge = 0;
    },
    // Shield Arm (data/trials.js): the run's numbers, the Armour Rack worth the stages, a better sword and a better plate in the bag
    shieldarm: async () => {
        const { generateDrop } = await import('/src/core/formulas.js');
        const { xpForLevel } = await import('/src/core/xp.js');
        const g = FI.game(); const s = g.state;
        Object.assign(s.ascension, { count: 3, stars: 50 }); s.trials.active = ['shield_arm']; s.gold = 4e90; s.skills.combat.xp = xpForLevel(99);
        Object.assign(s.combat, { bestStage: 1240, maxStage: 712, farmMode: false, regroupLeft: 0 }); s.inventory = [];
        for (const type of ['Weapon', 'Body']) s.inventory.push(generateDrop(7, true, s.idCounter++, 5, [{ type, weight: 1 }], { rarity: 'legendary' }));
        g.recompute(); g.setStage(712); FI.switchTab('combat'); if (!s.combat.active) FI.toggleCombat();
        s.combat.hp = g.derived.maxHp;
    },
    // a deep hero's first run in Shield Arm: it begins past its first tiers, and one monster clears them
    tiersatonce: async () => {
        document.head.insertAdjacentHTML('beforeend', '<style>#celebrate { display: block !important; }</style>');
        const g = FI.game(); const s = g.state;
        Object.assign(s.ascension, { count: 17, stars: 300 }); Object.assign(s.combat, { bestStage: 3450, maxStage: 3400 }); Object.assign(s.prestige, { tokens: 1e60, runStartedAt: 0 }); s.trials.active = null; s.trials.cleared = { brutes: 15 };
        const { ACHIEVEMENTS } = await import('/src/data/achievements.js');
        for (const a of ACHIEVEMENTS) s.achievements[a.id] = true;   // (a hero this deep has his medals: their cards would come first)
        s.equipped.Body = { ...s.equipped.Body, def: 3e24 }; s.combat.bestStage = 3460; s.combat.lordsBeaten = 3400;
        g.recompute(); FI.switchTab('combat'); g.startTrial('shield_arm'); if (!s.combat.active) FI.toggleCombat();
        for (let i = 0; i < 120 && !/at once/i.test(document.querySelector('.celebration')?.textContent || ''); i++) await new Promise(r => setTimeout(r, 250));
        await new Promise(r => setTimeout(r, 500));
    },
    trialfight: () => { const g = FI.game(); g.state.trials.active = ['no_camp', 'brutes']; g.recompute(); FI.switchTab('combat'); if (!g.state.combat.active) FI.toggleCombat(); },
    banner: async () => {   // three levels of this week's clan boss felled: the chip under the hero says ×2
        const { isoWeek } = await import('/src/data/social.js');
        const g = FI.game();
        g.setClanBanner({ week: isoWeek(Date.now()), kills: 3 });
        FI.switchTab('combat'); if (!g.state.combat.active) FI.toggleCombat();
    },
    refit: async () => {   // a better body armour in the bag than the worn one at +7: its detail compares it refitted
        const { generateEquipment } = await import('/src/core/formulas.js');
        const { GEAR_TIERS, RARITIES } = await import('/src/data/items.js');
        const g = FI.game(); const s = g.state;
        const piece = generateEquipment({ type: 'Body', tier: 4, power: GEAR_TIERS[3].power, materialName: 'Adamant', rarity: RARITIES[1], source: 'drop' }, s.idCounter++);
        s.inventory.push(piece); g.markDirty();
        FI.switchTab('inventory'); FI.selectItem(piece.id);
    }
};
// Dialogs over the game, shot like tabs.
const DIALOGS = {
    map: () => { FI.switchTab('combat'); FI.openMap(); },
    signup: () => { FI.openAuth(); FI.authMode('register'); },   // the account dialog's register form, with the line on what the email is for
    // Sources of power (the hero's panel in Inventory), with a potion, a camp and a clan banner at work
    power: async () => {
        const { isoWeek } = await import('/src/data/social.js');
        const g = FI.game(); const s = g.state;
        s.camp = { whetstone: 22, armory: 20, hearth: 18 }; s.combat.potion = 'combat_potion_3'; s.combat.potionMs = 60000;
        g.setClanBanner({ week: isoWeek(Date.now()), kills: 3 }); g.recompute();
        FI.switchTab('inventory'); FI.openPower();
    },
    prestige: () => { FI.game().state.prestige.runStartedAt = 0; FI.openPrestige(); },
    ascend: () => {
        const g = FI.game(); const s = g.state;
        s.combat.bestStage = Math.max(s.combat.bestStage, 312); s.prestige.tokens = 104000; Object.assign(s.ascension, { count: 0, stars: 0, lastAt: 0 }); s.prestige.runStartedAt = 0;   // (a hero's first)
        g.recompute(); FI.openPrestige();
        document.querySelector('.pg-ascend')?.scrollIntoView({ block: 'center' });
    },
    // the row before the third Ascension and before the fourth: what each opens, the fourth's deeper start in its preview
    ascend3: () => { const g = FI.game(); const s = g.state; s.combat.bestStage = 640; s.prestige.tokens = 104000; Object.assign(s.ascension, { count: 2, stars: 40, lastAt: 0 }); s.prestige.runStartedAt = 0; g.recompute(); FI.openPrestige(); document.querySelector('.pg-ascend')?.scrollIntoView({ block: 'center' }); },
    ascend4: () => { const g = FI.game(); const s = g.state; s.combat.bestStage = 640; s.prestige.tokens = 104000; Object.assign(s.ascension, { count: 3, stars: 60, lastAt: 0 }); s.prestige.runStartedAt = 0; g.recompute(); FI.openPrestige(); document.querySelector('.pg-ascend')?.scrollIntoView({ block: 'center' }); },
    shieldpick: () => {
        const g = FI.game(); const s = g.state; s.combat.bestStage = 640; s.trials.active = null; s.trials.cleared = { hold_the_line: 5, shield_arm: 2, brutes: 6 }; Object.assign(s.ascension, { count: 4, stars: 60, lastAt: Date.now() }); s.prestige.runStartedAt = 0; g.recompute(); FI.openPrestige();
        const pick = document.querySelector('.prestige-modal input[value="shield_arm"]'); if (pick) { pick.checked = true; FI.pickTrial(pick); } pick?.closest('label')?.scrollIntoView({ block: 'center' });
    },
    trials: () => {
        const g = FI.game(); const s = g.state;
        s.prestige.runStartedAt = 0; s.trials.cleared = { brutes: 2, faithless: 5, glass: 1 }; s.trials.active = ['fasting']; s.combat.bestStage = 236;
        s.settings.devUnlockAll = false; s.unlocks.prestige = true; s.seen.trials = true;   // (as a player at 236 sees it: no Pacts yet)
        g.recompute(); FI.openPrestige(); s.settings.devUnlockAll = true;
        const pick = document.querySelector('.prestige-modal input[value="swift_bosses"]');
        if (pick) { pick.checked = true; FI.pickTrial(pick); }
        document.querySelector('.pg-trials')?.scrollIntoView({ block: 'start' });   // the Trials, and the buttons over them
    },
    // the War Tree (data/talents.js): a hero at combat level 131, a Hunt capstone build under way, Execute picked
    talents: async () => {
        const { xpForCombatLevel } = await import('/src/core/xp.js');
        const g = FI.game(); const s = g.state;
        s.skills.combat.xp = xpForCombatLevel(131) + 1000;
        s.talents.ranks = { patient_hunter: 5, scavenger: 5, treasure_sense: 5, essence_drinker: 3, second_chance: 2, gilded_eye: 1, long_draught: 3, lords_due: 2, sharpened_edge: 3 };
        g.recompute(); FI.openTalents(); FI.pickTalent('execute');
    },
    // a kind's card, from its tile in the bestiary
    beastcard: () => { const g = FI.game(); const s = g.state; Object.assign(s.combat, { bestStage: 620, maxStage: 520 }); g.stopHunt(); s.trials.active = null; s.stats.killsByMonster['Flame Tyrant'] = 237; g.setStage(512); g.recompute(); FI.beast('Flame Tyrant'); },
    // two builds (from the second Ascension): the one set aside shown, picked for the next run
    builds: async () => {
        const { xpForCombatLevel } = await import('/src/core/xp.js');
        const g = FI.game(); const s = g.state;
        s.skills.combat.xp = xpForCombatLevel(131) + 1000; s.ascension.count = 2; s.ascension.stars = 40;
        Object.assign(s.talents, { ranks: { patient_hunter: 5, scavenger: 5, sharpened_edge: 5, keen_eye: 5, opening_blow: 3, execute: 3 }, other: { thick_skin: 5, iron_hide: 5, brace: 3, second_wind: 1, lifeblood: 2, hamstring: 3, light_feet: 1 }, build: 0, swap: true });
        g.recompute(); FI.openTalents(); FI.talentBuild(1); FI.pickTalent('stalwart');
    },
    buildrow: async () => {
        const { xpForCombatLevel } = await import('/src/core/xp.js');
        const g = FI.game(); const s = g.state;
        s.skills.combat.xp = xpForCombatLevel(131) + 1000; s.ascension.count = 2; s.ascension.stars = 40; s.prestige.runStartedAt = 0; s.trials.active = null; s.trials.cleared = { hold_the_line: 2, brutes: 4 };
        Object.assign(s.talents, { ranks: { patient_hunter: 5, scavenger: 5, sharpened_edge: 5 }, other: { thick_skin: 5, iron_hide: 5, brace: 3, second_wind: 1, lifeblood: 2, hamstring: 3, light_feet: 1 }, build: 0, swap: true });
        g.recompute(); FI.openPrestige();
        const pick = document.querySelector('.prestige-modal input[value="hold_the_line"]'); if (pick) { pick.checked = true; FI.pickTrial(pick); }
        document.querySelector('.pg-build')?.scrollIntoView({ block: 'end' });
    },
    pact: () => {
        const g = FI.game(); const s = g.state;
        s.prestige.runStartedAt = 0; s.combat.bestStage = Math.max(s.combat.bestStage, 820);
        s.trials.cleared = { brutes: 7, thick_hides: 6, glass: 6, rusted: 7, swift_bosses: 6, no_camp: 5, fasting: 6, faithless: 5 }; s.trials.active = ['glass', 'fasting'];
        s.trials.best = { brutes: 790, thick_hides: 640, glass: 610, rusted: 805, swift_bosses: 700, no_camp: 560, fasting: 655, faithless: 420 }; s.trials.weekly = null;
        g.recompute(); FI.openPrestige();
        const week = document.querySelector('.prestige-modal .trial-card.weekly input');
        const other = [...document.querySelectorAll('.prestige-modal input[name="trial"]')].find(i => i !== week && i.value !== 'faithless');
        for (const pick of [week, other]) if (pick) { pick.checked = true; FI.pickTrial(pick); }
        document.querySelector('.pg-trials')?.scrollIntoView({ block: 'start' });
    }
};

// The Clan tab needs an account and the API: those shots sign in with a made-up token, and the tool answers the API with a
// clan of four whose hall stands at the Longhouse (api/index.js's answers, in their shape). A gift and a new banner change
// the hall as the server would.
const CLAN_SHOTS = {
    clanhall: null,
    clanmembers: () => document.querySelector('.clan-members')?.scrollIntoView({ block: 'center' }),
    // the week's quests (data/clanquests.js): four cards under the standings
    clanquests: () => document.querySelector('.clan-quests')?.scrollIntoView({ block: 'center' }),
    clanlife: () => document.querySelector('.clan-life')?.scrollIntoView({ block: 'center' }),   // the clan's life (R35)
    // the week's one table (data/social.js CLAN_TABLE), last week's three crowns over it
    clantable: async () => {
        await fetch('/api/__shots', { method: 'POST', body: JSON.stringify({ table: 'later' }) });
        FI.refreshSocial();
        await new Promise(resolve => setTimeout(resolve, 900));
        document.querySelector('.clan-ranking')?.scrollIntoView({ block: 'center' });
    },
    // the first week of the table: last week's crowns are still the divisions', as they were given
    clanswitch: async () => {
        await fetch('/api/__shots', { method: 'POST', body: JSON.stringify({ table: 'first' }) });
        FI.refreshSocial();
        await new Promise(resolve => setTimeout(resolve, 900));
        document.querySelector('.clan-ranking')?.scrollIntoView({ block: 'center' });
    },
    hallgive: () => { FI.openHallGive('forge'); FI.hallGivePick('runite_bar'); },
    bannerpick: () => { FI.openBannerPicker(); FI.bannerPick('colour', 'gold'); },
    clanwords: () => FI.openClanWords(),
    // the hall at the Great Hall and the clan's cloak earned: the hero wears it, azure, in Settings' cloaks and in the fight
    clancloak: () => {
        FI.game().setClanHall({ clan: 7, rooms: { forge: 82800, stores: 82800, kitchen: 28800, apothecary: 28800, garden: 7200, library: 82800 }, stage: 2, colour: 'azure', emblem: 'griffin', cloak: true });
        FI.switchTab('settings');
        document.querySelector('.cape-picks')?.scrollIntoView({ block: 'center' });
    },
    clanfight: () => {
        FI.game().setClanHall({ clan: 7, rooms: { forge: 82800 }, stage: 2, colour: 'azure', emblem: 'griffin', cloak: true });
        FI.switchTab('combat'); if (!FI.game().state.combat.active) FI.toggleCombat();
    },
    // the week's whole work given to the Forge at once, then Give again: the dialog says the week is given, and when more comes
    hallweek: async () => {
        for (const [room, resource] of [['forge', 'runite_bar'], ['library', 'essence']]) {
            FI.openHallGive(room); FI.hallGivePick(resource);
            const slider = document.getElementById('give-qty');
            slider.value = slider.max; FI.hallGiveQty(slider.max, slider.dataset.worth);
            FI.hallGive();
            await new Promise(resolve => setTimeout(resolve, 900));
        }
        FI.openHallGive('stores');
    },
    // Settings signed in, the account flagged (the tool's server says until when): the account panel's line and its "?"
    account: async () => {
        await fetch('/api/__shots', { method: 'POST', body: JSON.stringify({ flagged: true }) });
        FI.cloudSaveNow();
        await new Promise(resolve => setTimeout(resolve, 500));
        FI.switchTab('settings');
        scrollTo(0, 0);   // (from wherever the clan's shots left the page)
    },
    // a player in no clan: the clans to find, each with its members and who of them played this past week
    clanlist: async () => {
        await fetch('/api/__shots', { method: 'POST', body: JSON.stringify({ noClan: true }) });
        FI.refreshSocial();
        await new Promise(resolve => setTimeout(resolve, 900));
    },
    // Settings' "Delete my account": its dialog
    deleteaccount: async () => { FI.switchTab('settings'); FI.openDeleteAccount(); },
    // a flagged account's clan attack, answered held back: its card (shown, not hidden as in the other shots)
    clancapped: async () => {
        document.head.insertAdjacentHTML('beforeend', '<style>#celebrate { display: block !important; }</style>');
        FI.game().state.clanResult = { strikes: [], ms: 30000, at: Date.now(), week: '2026-W44' };
        // (it waits behind the cards the late-game save brought, a few seconds each)
        for (let i = 0; i < 100 && !document.querySelector('.celebration .cel-note'); i++) await new Promise(resolve => setTimeout(resolve, 250));
    },
    // the Forge given 100 runite bars (the tool's server takes them): the bank holds 100 fewer, the Forge's bar has grown
    hallgiven: async () => {
        const before = FI.game().state.resources.runite_bar;
        FI.openHallGive('forge'); FI.hallGivePick('runite_bar'); FI.hallGiveQty(100, 15.8);
        document.getElementById('give-qty').value = 100;
        FI.hallGive();
        await new Promise(resolve => setTimeout(resolve, 900));
        document.querySelector('.hall-panel')?.scrollIntoView({ block: 'start' });
        if (FI.game().state.resources.runite_bar !== before - 100) throw new Error(`the gift left ${FI.game().state.resources.runite_bar} runite bars of ${before}`);
    }
};
const FAKE_TOKEN = `x.${Buffer.from(JSON.stringify({ id: 1, username: 'Hero' })).toString('base64url')}.x`;
function clanApi() {
    const week = '2026-W44';
    const hall = { clan: 7, rooms: { forge: 30500, stores: 12000, kitchen: 7400, apothecary: 2100, garden: 0, library: 41000 }, stage: 1, colour: 'forest', emblem: 'troll',
        given: { week: 4200, total: 26000 }, weekly: 10800, endsInMs: 3 * 864e5, cloak: false };
    let seq = 0;
    let shotMode = {};   // a shot's own answers (CLAN_SHOTS: `flagged` the account flagged), set by the shot and reset before each one
    const members = [['Hero', true, 412, 1180, 26000, 4200, 0], ['Ironwick', false, 388, 1104, 31000, 10800, 0], ['Moss', false, 251, 870, 9800, 0, 3], ['Brightmoor', false, 96, 512, 0, 0, 34]];
    const answer = () => ({
        clan: { id: 7, name: 'Iron Wolves', tag: 'IWF', description: 'Casual, EU evenings', lookingFor: 'anyone past stage 50', isOwner: true, crown: null },
        // each as he looks (core/power.js heroDoll), for the hall's folk (R35)
        members: members.map(([username, owner, bestStage, totalLevel, total, w, seenDays], i) => ({ username, owner, you: owner, bestStage, totalLevel, attackDamage: 1e6, seenDays, built: { total, week: w },
            doll: [{ look: 'brown', cape: 'clan', pet: 'fang', prestiges: 40, gear: { Body: { tier: 6 }, Legs: { tier: 5 }, Boots: { tier: 5 }, Head: { tier: 6 }, Weapon: { tier: 6 }, Shield: { tier: 5 } } },
                { look: 'raven', cape: '', pet: 'junior', prestiges: 25, gear: { Body: { tier: 5 }, Legs: { tier: 4 }, Weapon: { tier: 5 } } },
                { look: 'elf', cape: '', pet: 'sprout', gilt: true, prestiges: 8, gear: { Body: { tier: 3 }, Weapon: { tier: 3 }, Shield: { tier: 2 } } },
                { look: 'umber', cape: '', prestiges: 1, gear: { Weapon: { tier: 1 } } }][i % 4] })),
        hall: { ...hall, builders: { forge: [{ username: 'Ironwick', work: 18000 }, { username: 'Hero', work: 12500 }], library: [{ username: 'Hero', work: 41000 }] },
            feed: [{ username: 'Ironwick', room: 'forge', resource: 'runite_bar', qty: 240, at: Date.now() - 36e5 }, { username: 'Hero', room: 'library', resource: 'essence', qty: 4200, at: Date.now() - 72e5 },
                { username: 'Moss', room: 'kitchen', resource: 'cooked_shark', qty: 180, at: Date.now() - 864e5 }] },
        boss: { week, level: 2, maxHp: 9.6e8, hp: 4.1e8, killed: false, lastHit: null, endsInMs: 3 * 864e5, nextInMs: 5e7, kills: 1, levels: 7 },
        banner: { week, kills: 1 }, board: [{ username: 'Ironwick', share: 0.46, damage: 4.4e8, attacks: 5, you: false }, { username: 'Hero', share: 0.38, damage: 3.6e8, attacks: 4, you: true }],
        attackScale: 1, attacksLeft: 2, attacksPerDay: 3, attackBank: 6, fightSeconds: 30, maxMembers: 20,
        standing: { division: 'bronze', divisionName: 'Bronze', rank: 3, of: 9, score: 0, counted: 0, kills: 1, record: 14.2, ...(shotMode.table ? { table: { rank: 2, of: 6 } } : {}) },
        endless: { open: false, opensInMs: 2 * 864e5, endsInMs: 3 * 864e5, attacks: 2, attacksLeft: 2, best: 0, eligible: true },
        // the clan's life (data/clanfeed.js, R35): its members' moments, newest first
        life: [{ username: 'Ironwick', you: false, kind: 'stage', value: '1300', agoMs: 25 * 60e3 }, { username: 'Hero', you: true, kind: 'pet', value: 'pebble', agoMs: 3 * 36e5 },
            { username: 'Moss', you: false, kind: 'skill99', value: 'cooking', agoMs: 9 * 36e5 }, { username: 'Ironwick', you: false, kind: 'unique', value: 'goblin_crown@2', agoMs: 26 * 36e5 },
            { username: 'Moss', you: false, kind: 'trial', value: '12', agoMs: 50 * 36e5 }, { username: 'Ironwick', you: false, kind: 'ascension', value: '2', agoMs: 5 * 864e5 }],
        // the week's clan quests (data/clanquests.js): one done, one two-thirds, one barely begun, one not yet
        quests: { week, endsInMs: 3 * 864e5, steps: 3, stepWork: 3600, counted: true, list: [
            { id: 'work', goal: 3e6, done: 3e6, steps: 3, paid: 3, mine: 1.4e6, most: 2e6 }, { id: 'titans', goal: 60, done: 44, steps: 2, paid: 2, mine: 18, most: 40 },
            { id: 'dungeons', goal: 600, done: 120, steps: 0, paid: 0, mine: 0, most: 400 }, { id: 'boss', goal: 24, done: 9, steps: 1, paid: 1, mine: 4, most: 16 }] }
    });
    return async route => {
        const request = route.request();
        const path = new URL(request.url()).pathname.replace(/^\/api/, '');
        const json = body => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
        const news = () => ({ banner: { week, kills: 1 }, hall: { ...hall }, hallGifts: [] });
        const flaggedUntil = shotMode.flagged ? Date.now() + 12 * 864e5 : 0;
        if (path === '/__shots') { shotMode = JSON.parse(request.postData() || '{}'); return json({}); }
        if (path === '/load') return json({ state: null, serverNow: Date.now(), gifts: 0, flaggedUntil, ...news() });
        if (path === '/save') return json({ success: true, timestamp: Date.now(), flagged: false, flaggedUntil, gifts: 0, ...news() });
        if (path === '/clan') {
            const mine = answer();
            if (shotMode.table === 'later') mine.clan.crowned = { rank: 2, week };   // (second in last week's table)
            return json(shotMode.noClan ? { clan: null } : mine);
        }
        if (path === '/clans') {   // (api/index.js's list: the clans that play first)
            return json({ maxMembers: 20, clans: [
                { id: 3, name: 'Night Watch', tag: 'NW', description: 'Daily players, EU evenings', lookingFor: 'anyone past stage 300', members: 12, active: 11, stage: 2, crown: { division: 'gold', rank: 1, week } },
                { id: 7, name: 'Iron Wolves', tag: 'IWF', description: 'Casual, EU evenings', lookingFor: 'anyone past stage 50', members: 18, active: 6, stage: 1, crown: null },
                { id: 9, name: 'Slow Burn', tag: 'SLO', description: 'Idle when we can', lookingFor: '', members: 4, active: 0, stage: 0, crown: null }] });
        }
        if (path === '/clan/attack') {   // a flagged account's attack, held back (api/index.js FLAGGED_ATTACK_SHARE)
            return json({ damage: 9.6e6, capped: true, strikes: 0, hp: 4.0e8, maxHp: 9.6e8, level: 2, killed: false, attacksLeft: 1, kills: 1,
                banner: { week, kills: 1 }, rank: 2, of: 4, week });
        }
        if (path === '/rewards') return json({ rewards: [] });
        if (path === '/leaderboard') return json({ entries: [], optIn: false, label: 'Best stage', period: 'all' });
        if (path === '/clans/ranking') {
            if (!shotMode.table) return json({ week, divisions: [], last: { week, divisions: [] } });
            // a week of one table (api/index.js), with the fields older pages read beside it
            const clan = (rank, name, tag, kills, score, you = false) => ({ rank, name, tag, kills, score, counted: Math.min(15, Math.round(score / 60)), you });
            const table = [clan(1, 'Night Watch', 'NW', 7, 1204.5), clan(2, 'Iron Wolves', 'IWF', 6, 642.1, true), clan(3, 'Ember Court', 'EMB', 6, 610.8), clan(4, 'Deep Divers', 'DEEP', 4, 955.2), clan(5, 'Slow Burn', 'SLO', 2, 88.4), clan(6, 'Quiet Ones', 'QUI', 1, 0)];
            const last = shotMode.table === 'first'
                ? { week, divisions: [{ id: 'gold', name: 'Gold', clans: [clan(1, 'Night Watch', 'NW', 6, 980), clan(2, 'Ember Court', 'EMB', 5, 455)] }, { id: 'bronze', name: 'Bronze', clans: [clan(1, 'Iron Wolves', 'IWF', 2, 310, true), clan(2, 'Slow Burn', 'SLO', 1, 40)] }] }
                : { week, divisions: [], table: table.slice(0, 3) };
            return json({ week, endsInMs: 3 * 864e5, endless: { open: false, opensInMs: 2 * 864e5 }, divisions: [], table, last });
        }
        if (path === '/clan/hall/give') {
            const { room, resource, qty } = JSON.parse(request.postData() || '{}');
            const { giftWorth } = await import('../src/data/clanhall.js');
            const work = qty * giftWorth(resource);
            hall.rooms[room] = (hall.rooms[room] || 0) + work;
            hall.given = { week: hall.given.week + work, total: hall.given.total + work };
            const { hallLevels, hallStage } = await import('../src/data/clanhall.js');
            hall.stage = hallStage(hallLevels(hall.rooms));
            return json({ gift: { seq: ++seq, room, resource, qty, work }, hall: { ...hall }, hallGifts: [{ seq, resource, qty }] });
        }
        if (path === '/clan/banner') { Object.assign(hall, JSON.parse(request.postData() || '{}')); return json({ hall: { ...hall } }); }
        return route.fulfill({ status: 404, contentType: 'application/json', body: '{"error":"not answered by the shots"}' });
    };
}

// Back after a day (src/main.js catchUp): the late-game save, fighting in a clan during a weekend event, saved 26 hours ago and
// loaded again under Chrome's 4× CPU throttle, so its replay lasts: 'catchup' is the bar mid-replay, 'reentry' the report after.
const RETURN_SHOTS = { catchup: true, reentry: true };
async function shootReturn(viewport, which) {
    const page = await open(viewport, `${base}?dev=1&event=guild_fair`);
    await lateGame(page);
    await page.evaluate(async () => {
        const { isoWeek } = await import('/src/data/social.js');
        const g = FI.game();
        g.setClanHall({ clan: 7, rooms: { forge: 30500 }, stage: 1, colour: 'forest', emblem: 'troll', cloak: false });
        g.setClanBanner({ week: isoWeek(Date.now()), kills: 3 });
        FI.closeModal(); FI.switchTab('combat'); if (!g.state.combat.active) FI.toggleCombat();
        localStorage.setItem('fantasyIdle.save.v2', g.serialize(Date.now() - 26 * 3600000));
        localStorage.setItem('fantasyIdle.owner', 'shots');   // this page gives the save up: leaving, it doesn't save over it
    });
    // (this hero's day is short work, so the replay is held back a little, a moment between its slices, for the picture)
    await page.addInitScript(() => {
        const post = MessagePort.prototype.postMessage;
        window.__sliceWait = 100;
        MessagePort.prototype.postMessage = function (...a) { setTimeout(() => post.apply(this, a), window.__sliceWait); };
    });
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    await page.reload({ waitUntil: 'domcontentloaded' });
    await quiet(page);
    if (which.includes('catchup')) {
        await page.waitForFunction(() => Number(document.querySelector('.cu-bar:not(.waiting)')?.getAttribute('aria-valuenow')) >= 25, null, { timeout: 30000, polling: 50 }).catch(() => {});
        await page.evaluate(() => { window.__sliceWait = 1200; });   // (it stays about there for the picture)
        await page.waitForTimeout(300);
        if (!(await page.$('.cu-bar'))) problems.push(`no catch-up bar at ${viewport.width}px`);
        await shoot(page, 'catchup', viewport.width);
    }
    await page.evaluate(() => { window.__sliceWait = 0; });
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
    await page.waitForSelector('.welcome-back', { timeout: 60000 }).catch(() => {});
    if (!(await page.$('.welcome-back'))) problems.push(`no welcome-back after the catch-up at ${viewport.width}px`);
    await page.waitForTimeout(1800);   // the haul pops in
    if (which.includes('reentry')) {
        if (!(await page.$('.welcome-back .wb-world'))) problems.push(`no re-entry strip on the welcome-back at ${viewport.width}px`);
        await page.evaluate(() => document.querySelector('.welcome-back .wb-world')?.scrollIntoView({ block: 'center' }));
        await shoot(page, 'reentry', viewport.width);
    }
    await page.context().close();
}

let chromium;
try { ({ chromium } = createRequire(import.meta.url)('playwright')); } catch {
    console.error('Playwright is missing. Once: npm i --no-save playwright && npx playwright install chromium');
    process.exit(2);
}

const args = process.argv.slice(2);
const fresh = args.includes('--fresh');
const reduced = args.includes('--reduced');   // as a player who asks for less motion sees it (pictures named <name>-still-<width>.png)
const on = args.find(a => a.startsWith('--on='))?.slice(5);   // the day it is for the page (noon UTC)
if (on && !Number.isFinite(Date.parse(`${on}T12:00:00Z`))) { console.error(`--on wants a day, as 2026-12-20: ${on}`); process.exit(2); }
const tabs = (args.find(a => !a.startsWith('--')) || DEFAULT_TABS.join(',')).split(',').filter(Boolean);

// The game is ES modules, which need HTTP and the right content types: a small static server.
const server = createServer(async (req, res) => {
    const path = normalize(decodeURIComponent(new URL(req.url, 'http://local').pathname)).replace(/^[/\\]+/, '');
    const file = join(ROOT, path || 'index.html');
    if (file !== ROOT && !file.startsWith(ROOT + sep)) { res.writeHead(403).end(); return; }
    try {
        const body = await readFile(file);
        res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream' }).end(body);
    } catch { res.writeHead(404).end(); }
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const base = `http://127.0.0.1:${server.address().port}/`;

await mkdir(OUT, { recursive: true });
const browser = await chromium.launch();
const errors = [];
const problems = [];

/** A page that records errors; requests the static server can't answer (the API) don't count. (The fonts are the game's own.) */
async function open(viewport, url, { clan = false } = {}) {
    const ctx = await browser.newContext({ viewport, ...(reduced ? { reducedMotion: 'reduce' } : {}) });
    if (on) await ctx.clock.install({ time: new Date(`${on}T12:00:00Z`) });
    if (clan) {   // signed in, the API answered here (CLAN_SHOTS)
        await ctx.addInitScript(token => localStorage.setItem('fantasyIdle.jwt', token), FAKE_TOKEN);
        await ctx.route('**/api/**', clanApi());
    }
    const page = await ctx.newPage();
    page.on('pageerror', e => errors.push(`${viewport.width}px: ${e.message}`));
    page.on('console', m => {
        const where = m.location()?.url || '';
        if (m.type() === 'error' && !where.includes('/api/')) errors.push(`${viewport.width}px: ${m.text()}`);
    });
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(1200);
    return page;
}

/** Celebrations and toasts come and go; keep them out of the pictures. */
const quiet = page => page.addStyleTag({ content: '#celebrate, #toast-area { display: none !important; }' });

async function shoot(page, name, width) {
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    await page.screenshot({ path: join(OUT, `${name}${reduced ? '-still' : ''}-${width}.png`) });
    console.log(`${String(width).padStart(4)}px  ${name.padEnd(14)} overflow ${overflow}`);
    if (overflow > 0) problems.push(`${name} at ${width}px scrolls sideways by ${overflow}px`);
}

/** A save well into the game: levels in the 40s and 60s, gear, a full bag, materials, mining under way. */
const lateGame = page => page.evaluate(async () => {
    FI.closeModal();
    const { generateDrop, generateEquipment } = await import('/src/core/formulas.js');
    const { xpForLevel } = await import('/src/core/xp.js');
    const g = FI.game(); const s = g.state;
    for (const id of Object.keys(s.skills)) s.skills[id].xp = xpForLevel(id === 'combat' ? 62 : 48);
    s.combat.bestStage = 64; s.combat.maxStage = 58; s.combat.stage = 56;
    s.prestige.tokens = 420; s.prestige.count = 24; s.prestige.skillPoints = 2; s.settings.autoPrestige = true;   // a veteran: the dock's Auto switch is on
    for (const r of Object.keys(s.resources)) s.resources[r] = 240;
    s.resources.essence = 3200; s.gold = 4.8e6;
    const { GEAR_TIERS, RARITIES } = await import('/src/data/items.js');
    ['Weapon', 'Shield', 'Head', 'Body', 'Legs'].forEach((type, i) => { s.equipped[type] = generateEquipment({ type, tier: 3, power: GEAR_TIERS[2].power, materialName: 'Mithril', rarity: RARITIES[i % 4], source: 'drop' }, s.idCounter++); s.forge[type].level = [4, 0, 2, 7, 14][i]; });
    s.combat.pity = 3;
    for (let i = 0; i < 12; i++) s.inventory.push(generateDrop(2 + (i % 3), i % 4 === 0, s.idCounter++));
    s.daily.banked = 1;
    const { masteryActions, MASTERY_XP_DIVISOR } = await import('/src/data/mastery.js');
    masteryActions('mining').forEach((a, i) => { s.mastery.mining[a.key] = xpForLevel([90, 70, 55, 30, 12, 1, 1, 1][i] || 1) / MASTERY_XP_DIVISOR; });   // a sixth of Mining mastered: one checkpoint passed
    g.markDirty(); g.recompute(); g.setStage(56);
    g.startNodeAction('mining', 'mithril_ore');
});

/** A new player two minutes in: mining under way, four ores up, so the fifth opens Smithing on camera. */
const firstSkill = page => page.evaluate(() => {
    const g = FI.game();
    FI.switchTab('mining');
    FI.startNode('mining', 'copper_ore');
    g.state.stats.actionsBySkill.mining = 4;
    g.state.resources.copper_ore = 4;
    g.state.meta.attendedMs = Math.max(g.state.meta.attendedMs, 120000);   // two minutes in: past the minute and a half a place earned by work waits
    g.markDirty();
});

for (const viewport of VIEWPORTS) {
    if (fresh) {
        const page = await open(viewport, base);
        await quiet(page);
        await shoot(page, 'title', viewport.width);
        if (await page.$('.intro-go')) {
            await page.click('.intro-go');
            await page.waitForTimeout(2500);
            await shoot(page, 'first-fight', viewport.width);
            await firstSkill(page);
            await page.waitForTimeout(1500);
            await shoot(page, 'first-skill', viewport.width);
            await page.addStyleTag({ content: '#celebrate { display: block !important; }' }); // this picture is of the card
            await page.waitForTimeout(2600);
            if (!(await page.$('.celebration'))) problems.push(`no card for the first unlock at ${viewport.width}px`);
            await shoot(page, 'first-unlock', viewport.width);
        } else problems.push(`no title card for a new player at ${viewport.width}px`);
        await page.context().close();
        continue;
    }
    const clanTabs = tabs.filter(t => t in CLAN_SHOTS);
    if (clanTabs.length) {   // a page of its own, signed in
        const page = await open(viewport, `${base}?dev=1`, { clan: true });
        await lateGame(page);
        await quiet(page);
        await page.waitForTimeout(1600);
        for (const tab of clanTabs) {
            await page.evaluate(() => fetch('/api/__shots', { method: 'POST', body: '{}' }));   // the tool's server as it answers every shot
            await page.evaluate(() => { FI.closeModal(); FI.switchTab('clan'); FI.refreshSocial(); });   // (the clan back after a shot without one)
            await page.waitForTimeout(900);
            if (CLAN_SHOTS[tab]) { await page.evaluate(CLAN_SHOTS[tab]); await page.waitForTimeout(700); }
            else await page.evaluate(() => { document.querySelector('.hall-panel')?.scrollIntoView({ block: 'start' }); if (innerWidth < 900) window.scrollBy(0, -(document.querySelector('#sidebar')?.offsetHeight || 0) - 8); });
            if (!['clancloak', 'clanfight', 'account', 'deleteaccount', 'clanlist'].includes(tab) && !(await page.$('.hall-panel'))) problems.push(`no hall on the Clan tab at ${viewport.width}px`);
            if (tab === 'clanlist' && !(await page.$('#clan-search'))) problems.push(`no list of clans at ${viewport.width}px`);
            if (tab === 'account' && !(await page.$('.flag-line'))) problems.push(`no flagged line in Settings at ${viewport.width}px`);
            if (tab === 'clancapped' && !(await page.$('.celebration .cel-note'))) problems.push(`no card for a held-back attack at ${viewport.width}px`);
            await shoot(page, tab, viewport.width);
        }
        await page.context().close();
    }
    const returnTabs = tabs.filter(t => t in RETURN_SHOTS);
    if (returnTabs.length) await shootReturn(viewport, returnTabs);
    if (!tabs.some(t => !(t in CLAN_SHOTS) && !(t in RETURN_SHOTS))) continue;
    const page = await open(viewport, `${base}?dev=1`);
    await lateGame(page);
    await quiet(page);
    await page.waitForTimeout(1600); // everything this save has earned opens at once and glows: let that pass
    for (const tab of tabs) {
        if (tab in CLAN_SHOTS || tab in RETURN_SHOTS) continue;
        if (DIALOGS[tab]) {
            await page.evaluate(DIALOGS[tab]);
            await page.waitForTimeout(700);
            if (!(await page.$('#modal-root .modal-content'))) problems.push(`the ${tab} dialog did not open at ${viewport.width}px`);
            await shoot(page, tab, viewport.width);
            await page.evaluate(() => FI.closeModal());
            continue;
        }
        if (STEPS[tab]) {
            await page.evaluate(STEPS[tab]);
            await page.waitForTimeout(700);
            await shoot(page, tab, viewport.width);
            continue;
        }
        await page.evaluate(t => {
            const fighting = FI.game().state.combat.active;
            FI.switchTab(t === 'battle' ? 'combat' : t);
            if ((t === 'battle') !== fighting && (t === 'battle' || t === 'combat')) FI.toggleCombat(); // 'combat' shows the tab at rest
        }, tab);
        await page.waitForTimeout(700);
        await shoot(page, tab, viewport.width);
    }
    await page.context().close();
}

await browser.close();
server.close();
for (const e of errors) console.log(`error  ${e}`);
for (const p of problems) console.log(`problem  ${p}`);
console.log(`\n${errors.length || problems.length ? 'FAILED' : 'ok'} · pictures in shots/`);
process.exit(errors.length || problems.length ? 1 : 0);
