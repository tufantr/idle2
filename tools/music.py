#!/usr/bin/env python3
"""The game's music: the ten pieces' prompts, and their takes made into the game's files (docs/art/music.md).

    python3 tools/music.py --prompts            # what to ask the music model for, as JSON { piece: { title, prompt } }
    python3 tools/music.py art/music --look     # measure every take in the folder, write nothing
    python3 tools/music.py art/music --to=DIR   # every take as the game would have it, under its own name in DIR: to listen and choose
    python3 tools/music.py art/music            # import <piece>.wav/.mp3/.flac/.m4a as assets/music/<piece>.mp3

A take is a file named by its piece, with or without more after a dash: hearth.mp3, hearth-a.wav. An import wants one file for a
piece (--pick=hearth-a,meadow-b names them when there are more), cuts it to where the music is (a near-silent beginning and an ending
that dies away go; --whole leaves takes that were cut on their bars already exactly as long as they are), and makes a loop of it: its
last 5 seconds crossed over its first 5, so a take goes round on the beat when its length less 5 s is a whole number of bars. The loop
is brought to one loudness (-16 LUFS, one gain for the whole file: nothing is squeezed) and written as an MP3 at 112 kbps with a
quarter of a second of itself repeated at both ends, and its length goes into src/data/music.js: the player (src/ui/music.js) lets the
browser repeat exactly that much. Then it says what would be heard as a fault under the game: too short, a level that jumps, a
climax. Needs ffmpeg and numpy.
"""

import argparse
import json
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'assets' / 'music'
DATA = ROOT / 'src' / 'data' / 'music.js'
KINDS = {'.wav', '.mp3', '.flac', '.m4a'}
RATE = 32000                # Hz: all that 112 kbps hold of a soft piece, unpacked without converting in a quarter less room (the player's own rate)
LUFS, PEAK = -16.0, -1.5    # the game's own sounds sit under it (ui/sound.js LEVELS), and no clipping once it is an MP3
KBPS = 112
OVERLAP = 5                 # seconds of a take's end crossed over its beginning
EDGE = 0.25                 # seconds of the loop repeated at each end of the file (EDGE in src/ui/music.js)
SILENCE = -50               # dB: quieter than this is nothing
FAINT = 14                  # dB under the piece's own middle level: fainter than this at either end isn't the piece yet, or any more

# What every piece keeps to: one small band in one room, under a game that is heard for hours, and a beginning and an end that are the same quiet bed.
ROOM = 'One small folk ensemble recorded live in a wooden room; warm, close and natural, light tape saturation, soft highs, gentle stereo width'
BED = 'Background music for a game that is played for hours, so it stays unobtrusive: short phrases with long rests between them, always a little movement underneath'
AVOID = 'singing or words, solos, big climaxes, sudden accents, cymbal crashes, modern drum kit, synth leads, a final chord, slowing down, a fade-out'
FOUR = 'a falling figure of four notes (D, C, A, F)'


def going_round(bed, level):
    """The arrangement of a piece that keeps one level all the way and can begin again where it ends."""
    return (f'[0:00-0:08] {bed} alone, intensity {level}. [0:08-2:20] the phrases come and go over it, intensity {level + 1} throughout. '
            f'[2:20-2:30] {bed} alone again as in the opening, intensity {level}, same tempo, ending open so the piece can repeat seamlessly')


# piece: its title, what to compose and its mood, key and tempo, who plays, what they play, and how it goes
PIECES = {
    'hearth': ('By the Guild Fire', 'medieval folk ambient piece. Mood: home, rest, a guild hall in the evening, unhurried', 'D Dorian. Tempo: 72 BPM, four in a bar, relaxed',
               'lute, nyckelharpa, low strings, soft frame drum',
               f'The bed is soft lute arpeggios over one held low string note, with a slow, very soft pulse on the frame drum. Now and then the nyckelharpa plays {FOUR} and answers it',
               going_round('the lute and the low note', 3)),
    'meadow': ('Grass and Sunlight', 'light pastoral folk piece. Mood: a first morning outdoors, fresh, curious, easy walking', 'G major. Tempo: 96 BPM, four in a bar, a light walking step',
               'wooden flute, lute, fingertips on a frame drum, a few low strings',
               'The bed is the lute in a gentle walking pattern with the frame drum. The flute plays small airy phrases and rests; a low string note warms the chord now and then',
               going_round('the lute and the drum', 3)),
    'wilds': ('Water Under Stone', 'mysterious folk ambient piece. Mood: caves, marsh water and drowned ruins, curious, a little damp', 'E minor. Tempo: 80 BPM, four in a bar, floating',
              'hammered dulcimer, long low strings, bass flute, a small bell far away',
              'The bed is dulcimer notes falling like drops over the long low strings. The bass flute breathes short low phrases; the bell is heard once in a while',
              going_round('the dulcimer and the strings', 3)),
    'heights': ('Above the Weather', 'wide, cold ambient folk piece. Mood: high mountains, ice and open sky, lonely and clear', 'A Dorian. Tempo: 76 BPM, four in a bar, very open',
                'bowed strings, a far-off horn, nyckelharpa, soft wind in the room, no drums',
                'The bed is strings holding long open fifths with the wind behind them. The horn plays two or three long notes from far away, and the nyckelharpa answers quietly',
                going_round('the long open fifths', 3)),
    'fire': ('What the Mountain Keeps', 'dark, driven folk piece. Mood: the inside of a volcano, heat, steady determination, never shouting', 'C minor. Tempo: 108 BPM, four in a bar, steady and insistent',
             'cello, soft skin drums, low brass, nyckelharpa',
             'The bed is one low cello figure that repeats without stopping, with the skin drums under it. Low brass swells slowly like heat and is gone; the nyckelharpa scrapes short phrases',
             going_round('the cello figure and the drums', 5)),
    'abyss': ('The Stair', 'deep dark ambient piece. Mood: an endless stair going down, quiet, patient, watched', 'D minor. Tempo: 60 BPM, very slow, nearly still',
              'low string drone, a big frame drum played very softly, cello harmonics, nyckelharpa far away',
              f'The bed is the drone with a slow, soft heartbeat on the drum. Cello harmonics appear and fade; once in a while, far down in the mix, the nyckelharpa plays {FOUR}',
              going_round('the drone and the heartbeat', 2)),
    'deep': ('Halls Below', 'eerie baroque folk piece. Mood: a court dance in a buried hall, elegant and wrong', 'F minor. Tempo: 84 BPM, three in a bar, a slow dance',
             'clavichord, plucked low strings, nyckelharpa, a hammer on iron two rooms away',
             'The bed is the clavichord turning round a small dance figure over the plucked strings. The nyckelharpa slides through short crooked phrases; the hammer is soft and falls on a few of the bars',
             going_round('the clavichord and the plucked strings', 4)),
    'dungeon': ('Doors in the Dark', 'tense, light-footed folk piece. Mood: creeping through corridors with a torch, alert, sure of the way', 'B minor. Tempo: 100 BPM, four in a bar, on tiptoe',
                'plucked strings, lute, double bass, hands on small drums, low wooden flute',
                'The bed is the plucked strings and the lute in a quiet stepping pattern, the double bass walking under them. The flute plays short questions and waits',
                going_round('the stepping pattern', 4)),
    'titan': ('One Minute', 'urgent orchestral folk piece. Mood: a race against a giant, resolve, speed', 'C minor. Tempo: 128 BPM, four in a bar, driving',
              'big skin drums, low strings, brass, nyckelharpa',
              'The bed is the drums running steadily with the low strings repeating one figure. The brass climbs in short steps and the nyckelharpa runs; it drives all the way through and never peaks',
              going_round('the drums and the low figure', 6)),
    'cradle': ('Lullaby for Something Else', 'dark lullaby. Mood: a cradle song for something enormous that should stay asleep', 'D minor. Tempo: 66 BPM, three in a bar, rocking',
               'music box, a far-off choir humming without words, low strings, a big soft drum',
               f'The music box plays {FOUR} round and round over one low hummed chord. Later the low strings stand up behind it and the rocking turns heavy and solemn',
               '[0:00-0:45] the music box and the hum, intensity 3. [0:45-2:00] the low strings and the drum rise slowly behind them, intensity 6. '
               '[2:00-2:30] the music box and the hum alone again, intensity 3, same tempo, ending open so the piece can repeat seamlessly'),
}


def prompt_of(piece):
    _, kind, time, band, plays, goes = PIECES[piece]
    return '. '.join([f'Compose an original {kind}', f'Key: {time}', f'Instrumentation: {band}', plays, BED, f'Arrangement: {goes}',
                      'Instrumental, no lead vocals', f'Avoid: {AVOID}', f'Production: {ROOM}', 'Target length about 2 minutes 30 seconds. [High-fidelity stereo mix]']) + '.'


def piece_of(path):
    """The piece a file's name says it is a take of, or None."""
    name = re.split(r'[-_ .]', path.stem.lower())[0]
    return name if name in PIECES and path.suffix.lower() in KINDS else None


def samples(path):
    """The whole file as numpy float32 [n, 2]."""
    import numpy as np
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', str(path), '-f', 'f32le', '-ac', '2', '-ar', str(RATE), '-'], capture_output=True, check=True).stdout
    return np.frombuffer(raw, dtype='<f4').reshape(-1, 2)


def loudness(path, start=0.0, end=None, sound=None):
    """How loud (EBU R128, ffmpeg's ebur128) a file or a part of it is, or `sound` as numpy: { lufs, range, peak }."""
    given = ['-f', 'f32le', '-ar', str(RATE), '-ac', '2', '-i', '-'] if sound is not None else ['-ss', f'{start:.3f}', *(['-to', f'{end:.3f}'] if end else []), '-i', str(path)]
    said = subprocess.run(['ffmpeg', '-hide_banner', '-nostats', *given, '-af', 'ebur128=peak=true:framelog=quiet', '-f', 'null', '-'],
                          input=None if sound is None else sound.astype('<f4').tobytes(), capture_output=True, check=True).stderr.decode()
    said = said[said.rindex('Summary:'):]
    value = lambda name: float(re.search(rf'{name}:\s+(-?[\d.]+|-inf)', said).group(1))
    return {'lufs': value('I'), 'range': value('LRA'), 'peak': value('Peak')}


def levels(x, seconds):
    """The level (dB) of each stretch of `seconds`."""
    import numpy as np
    n = int(RATE * seconds)
    whole = x[: len(x) // n * n].reshape(-1, n * 2)
    return 10 * np.log10(np.mean(whole.astype('float64') ** 2, axis=1) + 1e-12)


def measure(path, whole=False):
    """Where the music starts and ends in a take, how loud it is, and what would be heard as a fault."""
    import numpy as np
    x = samples(path)
    fine = levels(x, 0.05)
    heard = np.flatnonzero(fine > SILENCE)
    start, end = (heard[0] * 0.05, (heard[-1] + 1) * 0.05 if heard[-1] < len(fine) - 1 else len(x) / RATE) if len(heard) else (0, 0)
    if whole:
        start, end = 0.0, len(x) / RATE
    elif end - start > 4 * OVERLAP:   # and where it is the piece: the first and the last two seconds that stay near its middle level
        by1 = levels(x[int(start * RATE): int(end * RATE)], 1)
        there = by1 > np.median(by1) - FAINT
        both = np.flatnonzero(there[:-1] & there[1:])
        if len(both):
            start, end = start + max(0.0, both[0] - 0.4), min(end, start + both[-1] + 2.4)
    if end - start < 2 * OVERLAP:
        return {'start': start, 'end': end, 'seconds': 0, 'faults': ['nothing to hear in it' if not len(heard) else f'only {end - start:.0f} s of it can be heard']}
    m = {'start': start, 'end': end, 'seconds': end - start, **loudness(path, start, end)}
    body = x[int(start * RATE): int(end * RATE)]
    by3 = levels(body, 3)
    middle = float(np.median(by3))
    m['head'], m['tail'] = float(levels(body[: OVERLAP * RATE], OVERLAP)[0]) - middle, float(levels(body[-OVERLAP * RATE:], OVERLAP)[0]) - middle
    m['jump'] = float(np.max(np.abs(np.diff(by3)))) if len(by3) > 1 else 0.0
    by15 = np.array([float(np.median(by3[i:i + 5])) for i in range(max(1, len(by3) - 4))])
    m['climax'], m['climax_at'] = float(by15.max()) - middle, int(by15.argmax()) * 3
    m['cut'] = (start, len(x) / RATE - end)
    m['faults'] = [said for said, bad in [
        (f'short ({m["seconds"]:.0f} s)', m['seconds'] < 100), (f'long ({m["seconds"]:.0f} s)', m['seconds'] > 200),
        (f'swings between quiet and loud ({m["range"]:.0f} LU)', m['range'] > 10), (f'jumps by {m["jump"]:.0f} dB', m['jump'] > 9),
        (f'rises to a climax ({m["climax"]:+.1f} dB at {m["climax_at"] // 60}:{m["climax_at"] % 60:02d})', m['climax'] > 2.5)] if bad]
    return m


def loop_of(path, m):
    """The take between its cuts as a loop: numpy [n, 2], its end crossed over its beginning with the curve that keeps the level there."""
    import numpy as np
    x = samples(path)[int(round(m['start'] * RATE)): int(round(m['end'] * RATE))].astype('float64')
    k = OVERLAP * RATE
    n = len(x) - k
    t = (np.arange(k) + 0.5)[:, None] / k
    power = lambda y: float(np.mean(y ** 2))
    around = (power(x[k: 2 * k]) + power(x[n - k: n])) / 2
    best = None
    a, b = x[:k], x[n:]
    same = float(np.sum(a * b) / np.sqrt(np.sum(a ** 2) * np.sum(b ** 2) + 1e-12))
    # (the end is the beginning again, as Taksym cuts them: the straight line gives it back as it was. Else from 0.5, for music that differs, to 1: whichever leaves no dip and no swell)
    for p in [1.0] if same > 0.9 else np.linspace(0.5, 1, 11):
        mixed = x[:k] * t ** p + x[n:] * (1 - t) ** p
        off = abs(10 * np.log10(power(mixed) / around + 1e-12))
        if best is None or off < best[0]:
            best = (off, mixed)
    return np.concatenate([best[1], x[k:n]])


def bring_in(path, piece, m, out):
    """The loop, at one gain for the whole of it (to LUFS, or as near as its peaks allow), a little of itself repeated at both ends."""
    import numpy as np
    loop = loop_of(path, m)
    e = int(EDGE * RATE)
    body = np.concatenate([loop[-e:], loop, loop[:e]])
    m['loop'] = len(loop) / RATE
    out.parent.mkdir(parents=True, exist_ok=True)
    now = loudness(None, sound=body)
    gain = min(LUFS - now['lufs'], PEAK - now['peak'])
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(RATE), '-ac', '2', '-i', '-', '-ar', str(RATE), '-codec:a', 'libmp3lame', '-b:a', f'{KBPS}k',
                    '-metadata', f'title={PIECES[piece][0]}', '-metadata', 'album=Fantasy Idle', str(out)], input=(body * 10 ** (gain / 20)).astype('<f4').tobytes(), check=True)
    return gain


def write_lengths(new):
    """How long the loops are, in src/data/music.js (PIECE_SECONDS), those not imported now as they were."""
    text = DATA.read_text()
    a, b = text.index('/* lengths:begin */'), text.index('/* lengths:end */')
    now = {k: float(v) for k, v in re.findall(r'(\w+): ([\d.]+)', text[a:b])}
    now.update(new)
    line = ', '.join(f'{p}: {round(now[p], 4)}' for p in PIECES if p in now)
    DATA.write_text(f'{text[:a]}/* lengths:begin */\nexport const PIECE_SECONDS = Object.freeze({{ {line} }});\n{text[b:]}')


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('folder', nargs='?', type=Path)
    ap.add_argument('--prompts', action='store_true')
    ap.add_argument('--look', action='store_true')
    ap.add_argument('--to', type=Path, help='a folder for every take as the game would have it')
    ap.add_argument('--whole', action='store_true', help='cut nothing: the takes begin and end on their bars')
    ap.add_argument('--pick', default='', help='the takes to import, by file name without its ending: hearth-a,meadow-b')
    args = ap.parse_args()
    if args.prompts:
        print(json.dumps({p: {'title': PIECES[p][0], 'prompt': prompt_of(p)} for p in PIECES}, indent=1, ensure_ascii=False))
        return 0
    if not args.folder:
        ap.error('name a folder with the takes, or --prompts')
    picks = {p.strip() for p in args.pick.split(',') if p.strip()}
    takes = {}
    for path in sorted(args.folder.iterdir()):
        piece = piece_of(path)
        if piece and (not picks or path.stem in picks):
            takes.setdefault(piece, []).append(path)
    unknown = picks - {p.stem for paths in takes.values() for p in paths}
    if unknown:
        sys.exit(f'no such take: {", ".join(sorted(unknown))}')
    twice = {piece: paths for piece, paths in takes.items() if len(paths) > 1 and not args.look and not args.to}
    if twice:
        sys.exit('name one take each with --pick: ' + '; '.join(f'{piece} has {", ".join(p.stem for p in paths)}' for piece, paths in twice.items()))
    lengths = {}
    for piece, paths in sorted(takes.items(), key=lambda t: list(PIECES).index(t[0])):
        for path in paths:
            m = measure(path, args.whole)
            line = f'{path.stem:<12} {m["seconds"]:6.1f} s' + (f'  {m["lufs"]:6.1f} LUFS  range {m["range"]:4.1f}  peak {m["peak"]:5.1f}  head {m["head"]:+5.1f}  tail {m["tail"]:+5.1f}  jump {m["jump"]:4.1f}  cut {m["cut"][0]:.1f} + {m["cut"][1]:.1f} s' if m['seconds'] else '')
            if not args.look and m['seconds']:
                out = args.to / f'{path.stem}.mp3' if args.to else OUT / f'{piece}.mp3'
                gain = bring_in(path, piece, m, out)
                lengths[path.stem if args.to else piece] = round(m['loop'], 4)
                now = loudness(out)
                line += f'  -> {out.name if args.to else out.relative_to(ROOT)} {out.stat().st_size / 1e6:.1f} MB, {gain:+.1f} dB, now {now["lufs"]:.1f} LUFS'
            print(line + ('  !! ' + '; '.join(m['faults']) if m['faults'] else ''))
    if lengths and args.to:
        kept = args.to / 'lengths.json'
        kept.write_text(json.dumps({**(json.loads(kept.read_text()) if kept.exists() else {}), **lengths}, indent=1))
    elif lengths:
        write_lengths(lengths)
    missing = [p for p in PIECES if p not in takes]
    if missing:
        print(f'no take for: {", ".join(missing)}')
    return 0


if __name__ == '__main__':
    sys.exit(main())
