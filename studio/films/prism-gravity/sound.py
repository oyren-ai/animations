"""Synthesize glass taps and a soft chord bed using the exact contact times."""

import wave
from math import pi, tau

import numpy as np

RATE = 48000
CHORDS = [[38, 45, 54, 61], [35, 42, 50, 57], [31, 38, 47, 54], [33, 40, 50, 57]]


def score(path, duration, changes, hits):
    buf = np.zeros((round(RATE * duration), 2))
    rng = np.random.default_rng(700)

    def voice(time, midi, volume, pan, duration=0.98, pad=False):
        start = round(time * RATE)
        length = min(len(buf) - start, round(RATE * duration))
        if length <= 0:
            return
        frequency = 440 * 2 ** ((midi - 69) / 12)
        t = np.arange(length) / RATE
        phase = t * tau * frequency
        if pad:
            s = (
                np.sin(phase)
                + 0.17 * np.sin(phase * 1.998)
                + 0.1 * np.sin(phase * 2.997)
            ) * np.sin(pi * t / duration) ** 2
        else:
            harmonic = 0.34 * np.sin(2.02 * phase) * np.exp(-7 * t) + 0.12 * np.sin(
                4.04 * phase
            ) * np.exp(-7 * t)
            s = np.exp(-6 * t) * (np.sin(phase) + harmonic)
            s += 0.085 * rng.normal(size=length) * np.exp(-135 * t) + 0.29 * np.sin(
                tau * 143 * t
            ) * np.exp(-32 * t)
            s *= np.minimum(1, t * 650)
        s *= volume
        buf[start : start + length] += s[:, None] * np.sqrt(
            [0.5 - 0.32 * pan, 0.5 + 0.32 * pan]
        )

    for j in range(int(duration // 1.95) + 1):
        for i, key in enumerate(CHORDS[j % 4]):
            voice(
                1.95 * j + 0.02 * i,
                key,
                0.11 if i == 0 else 0.07,
                0.45 * (-1) ** i,
                2.85,
                True,
            )
    for i, k in enumerate([66, 69, 76]):
        voice(0.09 * i, k, 0.165, 0)
    for t, _, point, strength, kind in hits:
        tone = [50, 54, 57][kind]
        voice(
            t * 2, tone, 0.026 + 0.046 * min(strength / 610, 1), point.real / 433, 0.68
        )
    for t, _, point, kind, counts in changes:
        tone = [62, 66, 69][kind] + (12 if counts[kind] > 7 else 0)
        voice(t * 2, tone, 0.20, point.real / 433)
    for j, midi in enumerate([50, 57, 62, 66, 69, 74, 78, 81]):
        voice(changes[-1][0] * 2 + 0.115 * j, midi, 0.24, 0)
    audio = np.tanh(buf)
    audio *= 0.78 / np.max(abs(audio))
    audio[-RATE:] *= np.linspace(1, 0, RATE)[:, None]
    with wave.open(str(path), "wb") as out:
        out.setparams((2, 2, RATE, 0, "NONE", "not compressed"))
        out.writeframes(np.int16(audio * 32767).tobytes())
