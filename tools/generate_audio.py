"""Generate original Number Sort audio. Requires NumPy and FFmpeg (PATH or FFMPEG).

Original procedural compositions with no third-party samples. Note tails wrap
around the eight-bar cycle so music loops have no artificial fade or gap.
"""
from pathlib import Path
import json
import os
import subprocess
import uuid
import wave
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'assets/resources/audio'
RATE = 22050
RNG = np.random.default_rng(27)


def meta(path, importer):
    target = Path(str(path) + '.meta')
    if not target.exists():
        target.write_text(json.dumps({
            'ver': '1.0.0' if importer == 'audio-clip' else '1.2.0',
            'importer': importer, 'imported': True, 'uuid': str(uuid.uuid4()),
            'files': ['.json', path.suffix] if importer == 'audio-clip' else [],
            'subMetas': {}, 'userData': {},
        }, indent=2) + '\n', encoding='utf-8')


def note(midi, duration, kind='bell'):
    t = np.arange(int(duration * RATE)) / RATE
    f = 440 * 2 ** ((midi - 69) / 12)
    if kind == 'pad':
        signal = np.sin(2 * np.pi * f * t) + 0.18 * np.sin(4 * np.pi * f * t)
        env = np.minimum(t / 0.14, 1) * np.minimum((duration - t) / 0.22, 1)
    elif kind == 'bass':
        signal = np.sin(2 * np.pi * f * t) + 0.12 * np.sin(4 * np.pi * f * t)
        env = (1 - np.exp(-t * 100)) * np.exp(-t * 3)
    else:
        signal = np.sin(2 * np.pi * f * t) + 0.28 * np.sin(4 * np.pi * f * t) * np.exp(-t * 9)
        env = (1 - np.exp(-t * 180)) * np.exp(-t * 4.8)
    return signal * env * np.minimum((duration - t) / 0.025, 1)


def mix(buf, signal, seconds, gain=1, wrap=False):
    start = int(seconds * RATE)
    if wrap:
        np.add.at(buf, (start + np.arange(len(signal))) % len(buf), signal * gain)
    else:
        count = min(len(signal), len(buf) - start)
        if count > 0:
            buf[start:start + count] += signal[:count] * gain


def save(name, buf):
    peak = np.max(np.abs(buf))
    if peak > 0.92:
        buf = buf * (0.92 / peak)
    music = name.startswith('music-')
    folder = ROOT / 'tools/music-originals' if music else OUT
    folder.mkdir(parents=True, exist_ok=True)
    path = folder / (name + '.wav')
    with wave.open(str(path), 'wb') as stream:
        stream.setparams((1, 2, RATE, 0, 'NONE', 'not compressed'))
        stream.writeframes(np.round(buf * 32767).astype('<i2').tobytes())
    if music:
        target = ROOT / 'assets/music' / (name + '.mp3')
        target.parent.mkdir(parents=True, exist_ok=True)
        subprocess.run([os.environ.get('FFMPEG', 'ffmpeg'), '-v', 'error', '-y', '-i', str(path),
                        '-map_metadata', '-1', '-c:a', 'libmp3lame', '-b:a', '32k', str(target)], check=True)
        path = target
    meta(path, 'audio-clip')
    print(f'{path.name}: {len(buf) / RATE:.2f}s, peak {np.max(np.abs(buf)):.3f}')


def music(name, bpm, transpose=0, energy=1):
    beat = 60 / bpm
    buf = np.zeros(round(32 * beat * RATE))
    chords = [(48, 55, 60, 64), (45, 52, 57, 60), (41, 48, 53, 57), (43, 50, 55, 59)]
    melody = [[76, 79, 83, 79, 76, 74, 72, 74], [72, 76, 79, 76, 72, 71, 69, 71],
              [69, 72, 76, 72, 77, 76, 72, 69], [71, 74, 79, 74, 77, 74, 71, 74]]
    for bar in range(8):
        chord = chords[bar % 4]
        offset = bar * 4 * beat
        for pitch in chord:
            mix(buf, note(pitch + transpose, 4 * beat + 0.3, 'pad'), offset, 0.035, True)
        for step in range(8):
            pitch = melody[bar % 4][(step + (2 if bar >= 4 else 0)) % 8] + transpose
            mix(buf, note(pitch, 0.8), offset + step * beat / 2, 0.085 * energy, True)
            if step % 2 == 0:
                mix(buf, note(chord[(step // 2) % 4] + 12 + transpose, 0.65),
                    offset + step * beat / 2 + beat / 4, 0.025, True)
        for step in (0, 2):
            mix(buf, note(chord[0] - 12 + transpose, 0.8, 'bass'), offset + step * beat, 0.11, True)
        if energy > 0.8:
            for step in (1, 3):
                t = np.arange(int(0.08 * RATE)) / RATE
                tick = RNG.normal(0, 1, len(t)) * np.exp(-t * 80)
                mix(buf, tick, offset + step * beat, 0.008, True)
    save('music-' + name, buf)


def cue(name, notes, spacing=0.07, duration=0.22, gain=0.24):
    buf = np.zeros(int((len(notes) * spacing + duration) * RATE))
    for i, pitch in enumerate(notes):
        mix(buf, note(pitch, duration), i * spacing, gain)
    save(name, buf)


if __name__ == '__main__':
    OUT.mkdir(parents=True, exist_ok=True)
    meta(OUT.parent, 'directory')
    meta(OUT, 'directory')
    music('home', 88, energy=0.8)
    music('levels', 100, transpose=5, energy=0.9)
    music('game', 96, energy=0.65)
    music('victory', 112, transpose=12, energy=1)
    for name, notes, spacing, duration, gain in [
        ('tap', [84], .02, .10, .18), ('pickup', [79], .02, .09, .12),
        ('slide', [60, 57, 55], .025, .11, .13), ('place', [84, 91], .055, .22, .22),
        ('nope', [48, 46], .055, .12, .16), ('back', [76, 72], .055, .13, .18),
        ('start', [72, 76, 79], .08, .24, .21), ('win', [72, 76, 79, 84, 88, 91], .10, .48, .24),
        ('page', [79, 81], .045, .14, .16), ('open', [76, 83], .065, .23, .17),
        ('close', [83, 76], .06, .15, .16), ('shuffle', [79, 74, 72, 76, 79], .045, .16, .17),
        ('star', [91, 96], .06, .27, .18), ('record', [84, 88, 91, 96], .07, .34, .19),
    ]:
        cue(name, notes, spacing, duration, gain)
