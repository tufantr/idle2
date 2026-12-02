// The Unsung (R30, the research loop's P-021; Landing 6, December 2026): the boss the Lords' lines have led to, behind a door
// beside the stair. The Choir was singing something to sleep (stage 400), Pandemonium was its lid (500), the Orb of Eyes saw it
// open one (800), and through the Weaver's seams it looks out (1,600). It closes a chapter and not the game: it stands off the
// ladder, bars no way, the climb goes on before and after it, and a deeper door shows the moment it falls (the owner: no credits,
// nothing that reads as the end).
//
// One fixed boss, begun by hand and fought in one go, without limit on the tries. It is as strong as the stage bosses a tenth past
// its door, so the door opens on something he can't beat yet. Its first form is a great eye; at half its health it rises, whoever
// strikes it, and hits harder. Deep down no stage boss's blow counts (0.03 to 0.1% of the health of heroes at their walls past
// 2,000, live and simulated), so its blows are `blow` times theirs: he needs food, or a build that stays up, as well as attack.

import { roman } from './strata.js';

export const UNSUNG = Object.freeze({
    name: 'The Unsung',
    risen: 'The Unsung, risen',   // its second form (tall sprites: data/sprites.js mon/<name>)
    place: 'The Cradle',
    sight: 1500,                  // the door shows from this best stage, shut: the Hollow King has fallen, who only kept a throne warm
    from: 2000,                   // and opens at this one
    step: 1500,                   // each Echo's door stands a round of the strata deeper, where Pandemonium ends on a Lord again
    reach: 1.1,                   // as strong as the bosses a tenth past the door
    timeMs: 120_000,              // its clock, four times a stage boss's
    hp: 3.6,                      // its health in theirs: the clock's four, less the luck of the dice
    blow: 150,                    // its blow in theirs: about a twelfth of a hero's health where it falls
    riseAt: 0.5,                  // the share of its health left when it rises
    risenBlow: 1.6,               // and how much harder it hits then
    art: 'cradle'                 // its place: a crib's ribs of stone, a mobile of small bells, and a round door shut like an eye
});

/** Its few words: on the card as a door opens, as it rises, and as it falls (an Echo's are its own). */
export const UNSUNG_WORDS = Object.freeze({
    opens: 'The Choir has stopped singing.',
    rises: 'It stands up.',
    falls: 'It lies down again. Far above, the Choir finds its note.',
    echo: 'The same eye, further down. It knew your step.'
});

/** The door after `falls` falls: { n, stage, strength } (where it stands, and the stage whose bosses it is as strong as), or null past the stages' end. */
export function doorAfter(falls, last = Infinity) {
    const n = Math.max(0, Math.floor(Number(falls) || 0));
    const stage = UNSUNG.from + n * UNSUNG.step;
    return stage < last ? { n, stage, strength: Math.min(last, Math.round(stage * UNSUNG.reach)) } : null;
}

/** How many doors stand at `best` or above it: the most times it can have fallen to a hero who has come that far. */
export const doorsDownTo = best => (best >= UNSUNG.from ? Math.floor((best - UNSUNG.from) / UNSUNG.step) + 1 : 0);

/** What waits behind it: the Unsung, then its Echoes. */
export const doorName = n => (n > 0 ? `Echo of the Unsung${n > 1 ? ` ${roman(n)}` : ''}` : UNSUNG.name);
