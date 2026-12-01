// The story (R33; the research loop's P-027, P-028 and P-119; Landing 5, December 2026). The climb had places and numbers
// and no voice: past the ten lands nothing said why the stair goes on (NGU's blank bosses and Soda Dungeon 2's silent end
// show the cost; Trimps tells its story in lines met on the way). Now:
//   - the fifteen Lords (data/zones.js LORDS, stages 200 to 1,600; from 1,700 they come round again) each say one line on
//     their first fall, on a card of their own under their sprite, and the Chronicle keeps it;
//   - two acts: where the ten lands end (the first step past stage 100) and below Pandemonium (past 500) each get a card
//     with a line that the stair goes on.
// The lines were written at the owner's ask (1 December 2026) from the game's own world, and the owner reads them before a
// release. Each answers its land's card (data/strata.js: the Choir's one long note, the drowned dead that soften, the world's
// seams) or the hero's own road (the meadow and its rats, the falls and the comebacks, the kills). In order they lead toward
// the end below (R30, Landing 6) without naming it: something sleeps under Pandemonium (the Choir sang it to sleep, Pandemonium
// was its lid), it wakes (the Orb sees one eye open, the Weaver's seams let it look through), the stair is still being made
// (the Iron Halls), and a crown is waiting for someone (the Hollow King only kept its throne warm). A new line keeps to that,
// and to plain words: no line says the climb ends.

import { LORDS, zoneForStage } from './zones.js';

/** What each Lord says as it first falls, by its name. */
export const LORD_LINES = {
    'Flame Tyrant': 'You still smell of grass and sunlight. That burns off, further down.',
    'Storm Dragon': 'They buried a sky down here, and me with it.',
    'Choirmaster': 'That note was not for you. We were singing something to sleep.',
    'Pandemonium Lord': 'This was never the bottom. It was the lid.',
    'Ice Dragon': 'Others came this far before you. Look down, into the ice.',
    'Abyssal Hydra': 'One head says you won. The rest are still arguing.',
    'Great Orb of Eyes': 'Below us, something has opened one eye. I would know.',
    'Dread Lich': 'You die and come back, again and again. I only managed it once.',
    'Tentacled Monstrosity': '(It has no words. As it falls, the walls of the maze stop moving.)',
    'Iron Dragon': 'Every step you have come down was forged in these halls. We are not finished.',
    'Stoker': 'I waited for you to soften, like the rest. You only got harder.',
    'Bone Dragon': 'Most of the bones on this plain are your doing.',
    'Blood Prince': 'Beaten by a rat-catcher. Not a word of this to the court.',
    'Hollow King': 'The crown would not have me. I only kept the throne warm.',
    'Entropy Weaver': 'The seams are open now, and something is looking through.'
};

/** The last stage whose Lord speaks: past it the Lords come round again, with nothing new to say. */
export const LORD_LINES_TO = LORDS.from + (Object.keys(LORD_LINES).length - 1) * LORDS.every;

/** The Lord of a Lord's stage, its place and its line ({ stage, lord, place, line }), or null past the speaking Lords. */
export function lordWords(stage) {
    if (!Number.isInteger(stage) || stage < LORDS.from || stage > LORD_LINES_TO || stage % LORDS.every) return null;
    const zone = zoneForStage(stage);
    const line = LORD_LINES[zone.boss];
    return line ? { stage, lord: zone.boss, place: zone.name, line } : null;
}

/** Every speaking Lord in the order they are met. */
export const SPEAKING_LORDS = Array.from({ length: Object.keys(LORD_LINES).length }, (_, i) => lordWords(LORDS.from + i * LORDS.every)).filter(Boolean);

/** The two acts: met on the first step ever past `after` (its boss's first fall). */
export const ACTS = [
    { id: 'act1', after: 100, kicker: 'The ten lands end', line: 'The maps end here. The stair does not.' },
    { id: 'act2', after: 500, kicker: 'Below Pandemonium', line: 'The lands begin again, deeper now, and not quite the colour you remember.' }
];

export const actById = id => ACTS.find(a => a.id === id) || null;

/** A line as shown: spoken words in quotes; one in brackets is told, not said, and shows without them. */
export const storyWords = line => (/^\(.*\)$/.test(String(line)) ? String(line).slice(1, -1) : `“${line}”`);
