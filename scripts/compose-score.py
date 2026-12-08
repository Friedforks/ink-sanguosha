"""Render the two original cyclic scores. Requires Python, NumPy, SciPy and FFmpeg.

All instruments are synthesized here. Notes use MIDI numbering and times in beats.
"""

from pathlib import Path
import subprocess
import tempfile

import numpy as np
from scipy import signal
from scipy.io import wavfile


RATE = 44100
TAU = 2 * np.pi
OUT = Path(__file__).resolve().parents[1] / "public" / "audio"


def time_axis(seconds):
    return np.arange(round(seconds * RATE)) / RATE


def hz(note):
    return 440 * 2 ** ((note - 69) / 12)


def noise(rng, count, band):
    sos = signal.butter(2, band, btype="bandpass", fs=RATE, output="sos")
    return signal.sosfilt(sos, rng.standard_normal(count))


def soften_end(samples, seconds=0.022):
    n = min(len(samples), round(RATE * seconds))
    samples[-n:] *= np.linspace(1, 0, n)
    return samples


def string(rng, note, voice, held=None, slide=0.0):
    lute = voice == "pipa"
    bass = voice == "bass"
    ring = 2.45 if lute else 4.4
    duration = min(ring, held + 0.11) if held is not None else ring
    t = time_axis(duration)
    f = hz(note) * 2 ** (rng.normal(0, 1.6) / 1200)
    # The pluck pulls sharp at the bridge then settles. Stopped notes can slide in.
    bend = 0.007 * np.exp(-t * 34) - slide * np.exp(-t * 9)
    bend += (0.0021 if slide else 0.00045) * np.sin(t * TAU * 4.8) * (1 - np.exp(-t * 5))
    phase = TAU * f * np.cumsum(1 + bend) / RATE
    point = rng.uniform(0.12, 0.17) if lute else rng.uniform(0.17, 0.25)
    y = np.zeros_like(t)
    for h in range(1, min(30 if lute else 23, int(15500 / f)) + 1):
        stiff = (0.000014 if lute else 0.000009) * h * h
        partial = np.sin(phase * h * np.sqrt(1 + stiff) + rng.uniform(-0.22, 0.22))
        shape = np.sin(np.pi * point * h) / (h ** (1.08 if lute else 1.34))
        # Wooden soundboard emphasis, with faster damping of the higher modes.
        body = 1 + 0.43 * np.exp(-((f * h - (1200 if lute else 530)) / 340) ** 2)
        y += shape * body * partial * np.exp(-t * ((2.15 if lute else 1.18) + 0.22 * h ** 1.32))
    y *= 1 - np.exp(-t * 680)
    y += (0.13 if lute else 0.065) * noise(rng, len(t), [850, 6100]) * np.exp(-t * 102)
    if bass:
        y += 0.20 * np.sin(phase) * (1 - np.exp(-t * 21)) * np.exp(-1.85 * t)
    if held is not None:
        y *= np.exp(-np.maximum(t - held, 0) * 46)
    return soften_end(y)


def flute(rng, note, length, scoop=0.0):
    t = time_axis(length + 0.16)
    slow = np.interp(t, np.arange(0, t[-1] + 0.04, 0.035),
                     rng.normal(0, 1, len(np.arange(0, t[-1] + 0.04, 0.035))))
    vib = 0.0029 * np.sin(TAU * t * 4.75 + 0.22 * slow) * (1 - np.exp(-3.4 * t))
    pitch = hz(note) * (1 + vib + 0.001 * slow - scoop * np.exp(-t * 13))
    phase = TAU * np.cumsum(pitch) / RATE
    env = (1 - np.exp(-t * 13)) ** 1.35 * np.exp(-np.maximum(t - length + 0.04, 0) * 22)
    env *= 0.94 + 0.06 * np.sin(TAU * t / (length + 0.1)) + 0.012 * slow
    air = noise(rng, len(t), [660, 4500])
    y = np.sin(phase) + (0.28 + 0.06 * env) * np.sin(2 * phase + 0.4)
    y += 0.17 * np.sin(3 * phase) + 0.037 * np.sin(4 * phase + 0.9)
    y += 0.16 * air * (1 + 0.5 * np.sin(phase)) + 0.26 * air * np.exp(-t * 20)
    return soften_end(y * env)


def percussion(rng, kind):
    if kind == "wood":
        t = time_axis(0.21)
        y = sum(np.sin(TAU * t * f) * a * np.exp(-t * d)
                for f, a, d in [(630, .55, 33), (1010, .23, 47), (1560, .17, 55)])
        y += noise(rng, len(t), [950, 5500]) * .30 * np.exp(-t * 105)
    elif kind == "bronze":
        t = time_axis(4.1)
        y = sum(a * np.sin(TAU * f * (t - 0.032 * (1 - np.exp(-2.2 * t)))) * np.exp(-t * d)
                for f, a, d in [(168, .35, 1.1), (276, .5, 1.5), (430, .23, 2.1),
                                (692, .32, 2.4), (956, .21, 2.6), (1544, .13, 4.3)])
        y *= 1 - np.exp(-t * 32)
    else:
        deep = kind == "deep"
        f = (68 if deep else 124) * rng.uniform(.975, 1.025)
        t = time_axis(1.7 if deep else .85)
        phase = TAU * f * (t + .020 * (1 - np.exp(-t * 23)))
        y = sum(a * np.sin(phase * ratio) * np.exp(-t * damp)
                for ratio, a, damp in [(1, .95, 4.1), (1.51, .43, 6.2), (2.03, .28, 8.6),
                                       (2.66, .17, 11), (3.89, .12, 16)])
        y += .55 * noise(rng, len(t), [240, 3900]) * np.exp(-56 * t)
    return soften_end(y * (1 - np.exp(-t * 1000)))


class Score:
    def __init__(self, tempo, bars, seed):
        self.beat = 60 / tempo
        self.frames = round(RATE * bars * 4 * self.beat)
        self.rng = np.random.default_rng(seed)
        self.stereo = np.zeros((self.frames, 2))

    def place(self, beat, y, volume, pan, humanize=.01):
        offset = round(RATE * (beat * self.beat + self.rng.normal(0, humanize))) % self.frames
        angle = np.pi * (pan + 1) / 4
        y = y[:, None] * np.array([np.cos(angle), np.sin(angle)]) * volume
        first = min(len(y), self.frames - offset)
        self.stereo[offset:offset + first] += y[:first]
        self.stereo[:len(y) - first] += y[first:]

    def pluck(self, beat, midi, volume, pan, voice="qin", held=None, slide=0):
        held = None if held is None else held * self.beat
        self.place(beat, string(self.rng, midi, voice, held, slide), volume, pan)

    def wind(self, beat, midi, beats, volume, scoop=.016):
        self.place(beat, flute(self.rng, midi, beats * self.beat, scoop), volume, .17)

    def hit(self, beat, kind, volume, pan=0):
        self.place(beat, percussion(self.rng, kind), volume, pan, .005)

    def export(self, file, title, wet):
        dry = self.stereo
        sound = dry.copy()
        # Circular convolution places the decay of the preceding bar at the loop entrance.
        for ch in [0, 1]:
            mono = dry[:, ch] * .72 + dry[:, 1 - ch] * .28
            t = time_axis(1.72)
            impulse = np.zeros(len(t))
            for ms, level in [(28, .31), (48, .25), (77, .13), (109, .11)]:
                impulse[round(RATE * (ms + ch * 5.2) / 1000)] += level
            tail = noise(self.rng, len(t), [140, 4100]) * np.exp(-t * 4)
            tail *= (1 - np.exp(-t * 9)) * (t > .08)
            impulse += .77 * tail / np.sqrt(np.sum(tail ** 2))
            sound[:, ch] += wet * np.fft.irfft(np.fft.rfft(mono) * np.fft.rfft(impulse, self.frames),
                                               n=self.frames)
        sound = np.tanh(sound * 1.07)
        sound *= .84 / np.max(np.abs(sound))
        OUT.mkdir(exist_ok=True)
        with tempfile.TemporaryDirectory() as folder:
            wav = Path(folder) / "master.wav"
            wavfile.write(wav, RATE, (32767 * sound).astype(np.int16))
            subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", str(wav), "-c:a", "libmp3lame",
                            "-q:a", "3", "-write_xing", "1", "-metadata", "title=" + title,
                            "-metadata", "artist=墨阵三国杀 · 原创配乐", str(OUT / file)], check=True)
        print(f"{file}: {self.frames / RATE:.2f}s")


# 大厅《江亭候弈》：琴句与箫声互答，六段四小节，末段归入起首的泛音。
def courtyard():
    s = Score(72, 24, 730)
    bass = [50, 45, 47, 45, 50, 47, 43, 45, 47, 43, 50, 45,
            55, 50, 47, 45, 47, 43, 45, 45, 50, 47, 45, 50]
    strings = [
        [(0, 62), (.8, 69), (2.1, 66)], [(.35, 64), (2.65, 59)],
        [(0, 66), (1.5, 69), (2.75, 71)], [(.55, 69), (2.2, 64)],
        [(0, 62), (1, 66), (2.52, 74)], [(0, 71), (1.78, 69)],
        [(.25, 67), (1.6, 62), (3, 64)], [(0, 69), (2, 64)],
    ]
    for bar, low in enumerate(bass):
        start = 4 * bar
        s.pluck(start, low, .53 if bar % 4 == 0 else .39, -.20, "bass")
        if bar % 4 in [1, 2]:
            s.pluck(start + 2.85, low + 7, .20, -.38, "bass")
        for i, (pos, midi) in enumerate(strings[bar % 8]):
            s.pluck(start + pos + .09, midi, (.29 if i == 0 else .22) * (1 if bar < 16 else .86),
                    -.33 + i * .13, slide=.046 if i == 0 and bar % 4 == 1 else 0)
        if bar in [3, 11, 17, 23]:
            for j, pitch in enumerate([69, 74, 78]):
                s.pluck(start + 3.05 + j * .20, pitch, .10 - .017 * j, .43)
    # Phrasing is in beats; space between lines gives the strings their response.
    lines = [
        (8.4, [(69, 1.35), (71, .57), (74, 2.55), (71, .72), (69, 1.25)]),
        (19.2, [(66, 1.64), (69, .68), (71, 1.22), (69, 1.9)]),
        (29.1, [(64, .65), (66, 1.26), (69, 2.3)]),
        (37.5, [(71, 1.12), (74, 1.72), (76, .64), (74, 2.24)]),
        (48.4, [(78, 2.13), (76, .74), (74, 1.42), (71, 1.15), (69, 1.76)]),
        (59.7, [(74, 1.42), (71, .72), (69, 1.77)]),
        (70.3, [(66, 1.15), (69, 1.68), (64, 2.27)]),
        (81.3, [(69, 1.16), (71, .54), (74, 1.75), (69, 1.29), (66, 1.94)]),
        (91.0, [(64, 1.12), (62, 2.39)]),
    ]
    for start, notes in lines:
        for i, (midi, length) in enumerate(notes):
            s.wind(start, midi, length - .10, .235 if i == 0 else .207, .035 if i == 0 else .009)
            start += length
    s.export("courtyard.mp3", "江亭候弈", .43)


# 对局《列阵鸣弦》：低弦分组重音、不同鼓口和轮指构成三段推进及回转。
def formation():
    s = Score(96, 24, 821)
    bass = [40, 43, 45, 40, 40, 47, 43, 45, 43, 45, 47, 40,
            45, 48, 47, 45, 40, 43, 45, 47, 43, 45, 47, 40]
    # Each tuple is attack position, melody pitch, duration.
    lines = [
        [(0, 64, .7), (.78, 67, .32), (1.5, 69, 1.12), (3, 67, .58)],
        [(.26, 62, .57), (1, 64, .8), (2.48, 67, .98)],
        [(0, 69, .45), (.67, 71, .38), (1.5, 74, .88), (2.75, 71, .67)],
        [(0, 67, .65), (1.02, 64, 1.15), (3.55, 62, .28)],
        [(0, 76, .9), (1.28, 74, .48), (2, 71, 1.32)],
        [(0, 69, .48), (.63, 67, .53), (1.55, 64, .77), (2.8, 67, .84)],
        [(0, 71, .82), (1.1, 74, .61), (2.05, 76, .72), (3.15, 79, .47)],
        [(0, 76, .55), (.78, 71, .64), (1.85, 69, .55), (2.7, 64, 1.05)],
    ]
    for bar, low in enumerate(bass):
        start = bar * 4
        section = bar // 8
        s.pluck(start, low, .51, -.21, "bass", 1.65)
        s.pluck(start + 2.53, low + 7, .28, -.26, "bass", .89)
        for pos, pitch, gain in [(.5, low + 19, .16), (1.25, low + 12, .22),
                                 (2, low + 19, .20), (3.33, low + 12, .16)]:
            if bar % 4 != 3 or pos < 2:
                s.pluck(start + pos, pitch, gain, .47, "pipa", .32)
        # Four answering bars in the middle register, then an upper-register crest.
        row = (bar + (3 if section == 1 else 0)) % 8
        for i, (pos, midi, held) in enumerate(lines[row]):
            s.pluck(start + pos, midi, .41 if i == 0 else .36, -.29, "pipa", held,
                    slide=.052 if i == 0 and bar % 3 == 2 else 0)
            if held > .8 and (bar + i) % 3 != 1:
                for j in range(1, int(held / .14)):
                    s.pluck(start + pos + .14 * j, midi, .20 + .035 * np.sin(j * 1.8),
                            -.28, "pipa", .21)
        for pos, gain in ([(0, .50), (2.5, .34)] if bar % 4 != 2
                          else [(0, .42), (1.75, .27), (3.05, .36)]):
            s.hit(start + pos, "deep", gain, -.06)
        if section != 1 or bar % 2 == 0:
            s.hit(start + 1.51, "rim", .24, .26)
        if bar % 4 == 3:
            for j, pos in enumerate([2.75, 3.17, 3.52, 3.78]):
                s.hit(start + pos, "rim", .13 + j * .033, .22)
        if bar % 2 == 0 and bar != 0:
            s.hit(start + 3.5, "wood", .19, .47)
        if bar in [0, 8, 16, 22]:
            s.hit(start + .02, "bronze", .16, .32)
    for beat, note, length in [(18.5, 71, 2.7), (22, 69, 1.8), (35, 67, 2.8), (39, 69, 2.9),
                               (45, 71, 2.6), (48.5, 74, 2.4), (53, 71, 2.7),
                               (68, 76, 2.3), (72, 74, 3), (79, 71, 2.6),
                               (85.5, 69, 2.0), (91, 64, 2.9)]:
        s.wind(beat, note, length, .118)
    s.export("formation.mp3", "列阵鸣弦", .30)


if __name__ == "__main__":
    courtyard()
    formation()
