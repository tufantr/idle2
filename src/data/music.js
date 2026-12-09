// The game's music (R36, the research loop's P-012; Landing 6b): ten instrumental pieces, each for a kind of place, made for the
// game with Taksym, the owner's own music service (AI music: the credits say so). A piece is one file of
// about two and a half minutes in assets/music, made into a loop by tools/music.py; the player (ui/music.js) lets it go round and
// crosses slowly from one place's to the next's. Which piece a moment has is decided here, purely.

import { zoneForStage } from './zones.js';

/** Its volume until the player moves the slider. The game's own sounds sit under it (`LEVELS` in ui/sound.js, measured against it). */
export const MUSIC_VOLUME = 0.3;

export const PIECES = Object.freeze({
    hearth: 'the menus, the camp and the work at a skill',
    meadow: 'the Sunlit Meadow and the Whispering Forest',
    wilds: 'the caves, the marsh and the drowned ruins',
    heights: 'the highlands, the ice and the sky, and the strata like them',
    fire: 'the volcano, and the strata that burn',
    abyss: 'the Abyss, and the strata where it is quiet',
    deep: 'the strata that were built: halls, a throne, a maze, Pandemonium',
    dungeon: 'the dungeons',
    titan: 'the Titan and the clan\'s boss',
    cradle: 'the Unsung'
});

/** How long each piece's loop is, in seconds: what the browser repeats of its file. Written by tools/music.py. */
/* lengths:begin */
export const PIECE_SECONDS = Object.freeze({ hearth: 152.4663, meadow: 128.009, wilds: 172.079, heights: 171.081, fire: 122.453, abyss: 161.8229, deep: 150.677, dungeon: 129.231, titan: 145.005, cradle: 161.245 });
/* lengths:end */
/** Is there music? Once the menus' piece is there: a place whose own isn't yet has that one (pieceFor). Until then Settings has no slider for it. */
export const MUSIC_READY = !!PIECE_SECONDS.hearth;

const LANDS = {
    meadow: 'meadow', forest: 'meadow', caves: 'wilds', marsh: 'wilds', ruins: 'wilds', highland: 'heights', frost: 'heights', skyreach: 'heights', volcano: 'fire', abyss: 'abyss'
};
// (the rest of the strata, the Weeping Dark and the Bone Reaches, the Starless Sea and the Rotting Deep, have the Abyss's)
const STRATA_PIECES = {
    ember: 'fire', choir: 'fire', frozen: 'heights', storm: 'heights', glass: 'heights',
    writhing: 'deep', shadow: 'deep', iron: 'deep', hollow: 'deep', rift: 'deep', pandemonium: 'deep'
};

/** The piece of a moment, or the menus' where its own isn't made yet (`have`: the pieces there are). */
export function pieceFor(state, where, have = PIECE_SECONDS) {
    const piece = placePiece(state, where);
    return have[piece] ? piece : 'hearth';
}

/** The piece made for a moment: the fight's, by what he fights and where, or the hearth's away from it. `fight`: the fight is what the player has before them. */
export function placePiece(state, { fight = true } = {}) {
    if (!fight) return 'hearth';
    const c = state.combat;
    if (c.mode === 'unsung') return 'cradle';
    if (c.mode === 'titan' || c.mode === 'clan') return 'titan';
    if (c.mode === 'dungeon') return 'dungeon';
    const zone = zoneForStage(c.stage);
    return (zone.depth > 0 ? STRATA_PIECES[zone.stratum] : LANDS[zone.id]) || 'abyss';
}

/**
 * The music's volume in a save's settings: the slider's, or the game's own until it is moved. (The sound's switch mutes it with the rest.) Until then there is none for a
 * player who turned the game's sounds down to nothing, nor in a browser that asks for little data (`littleData`): what Settings' slider shows too.
 */
export function musicVolume(settings, littleData = false) {
    const set = settings?.music;
    if (typeof set === 'number' && set >= 0 && set <= 1) return set;
    return littleData || settings?.volume === 0 ? 0 : MUSIC_VOLUME;
}
