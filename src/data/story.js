// The story (R33; the research loop's P-027, P-028 and P-119; Landing 5, December 2026). The climb had places and numbers
// and no voice: past the ten lands nothing said why the stair goes on (NGU's blank bosses and Soda Dungeon 2's silent end
// show the cost; Trimps tells its story in lines met on the way). Now:
//   - the fifteen Lords (data/zones.js LORDS, stages 200 to 1,600; from 1,700 they come round again) each say one line on
//     their first fall, on a card of their own under their sprite, and the Chronicle keeps it;
//   - two acts: where the ten lands end (the first step past stage 100) and below Pandemonium (past 500) each get a card
//     with a line that the stair goes on.
// The words are the owner's: drafted for their edit (the report doc's tab "Landing 5: your words") and written by them, as
// players are quick to spot words a machine wrote (the research's Lowmoor lost most of its good will that way).

import { LORDS, zoneForStage } from './zones.js';

/** What each Lord says as it first falls, by its name. */
export const LORD_LINES = {
    'Flame Tyrant': 'Burn bright, little climber. The deep has put out brighter fires.',
    'Storm Dragon': 'I ruled the sky. Below, there is no sky to rule.',
    'Choirmaster': 'Our song was a warning. You heard only noise.',
    'Pandemonium Lord': 'You think this is the bottom? The stair goes on.',
    'Ice Dragon': 'Others climbed this far. I keep them, frozen, in the ice.',
    'Abyssal Hydra': 'Cut one throat and the sea grows two.',
    'Great Orb of Eyes': 'I have watched you since your first step. So has something else.',
    'Dread Lich': 'Death is only a door. I know what waits behind it.',
    'Tentacled Monstrosity': '(It has no words. Only the sound of the sea, saying your name.)',
    'Iron Dragon': 'These forges were lit for the war you are walking into.',
    'Stoker': 'I fed the fires below for an age. They are hungry still.',
    'Bone Dragon': 'Every bone on these plains once climbed, as you climb.',
    'Blood Prince': 'My court will mourn me for a night. Who will mourn you?',
    'Hollow King': 'The crown was never mine. It waits at the bottom, for you.',
    'Entropy Weaver': 'The seams are open. What sleeps below has opened its eyes.'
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
    { id: 'act1', after: 100, kicker: 'The ten lands end', line: 'The ten lands are behind you. Below them, the stair goes down into the dark.' },
    { id: 'act2', after: 500, kicker: 'Below Pandemonium', line: 'Pandemonium was not the bottom. The strata begin again, deeper and stranger.' }
];

export const actById = id => ACTS.find(a => a.id === id) || null;

/** A line as shown: spoken words in quotes; one in brackets is told, not said, and shows without them. */
export const storyWords = line => (/^\(.*\)$/.test(String(line)) ? String(line).slice(1, -1) : `“${line}”`);
