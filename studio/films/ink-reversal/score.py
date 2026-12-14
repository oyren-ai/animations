"""Original score. Sine partials, short transients and filtered noise only."""

import wave

import numpy as np

from .physics import FLIP

RATE = 48000


def soundtrack(path, events, length, finish):
    rng = np.random.default_rng(45)
    mix = np.zeros((round(length * RATE), 2))

    def note(t, pitch, level, dur, side=0, kind="wood"):
        a = max(0, round(t * RATE))
        b = min(len(mix), a + round(dur * RATE))
        if a >= b:
            return
        x = np.arange(b - a) / RATE
        phase = np.pi * 2 * x * pitch
        if kind == "bell":
            val = (
                np.sin(phase)
                + 0.35 * np.sin(phase * 2.005) * np.exp(-10 * x)
                + 0.16 * np.sin(phase * 4.01) * np.exp(-25 * x)
            )
        elif kind == "drop":
            val = np.sin(phase * (1 - 0.21 * np.exp(-x * 58))) + 0.16 * np.sin(
                phase * 2.01
            )
        elif kind == "air":
            val = np.convolve(rng.normal(size=b - a), np.ones(32) / 6, "same")
            val *= np.sin(x / dur * np.pi) ** 2
        elif kind == "drum":
            val = np.sin(phase + 2 * (1 - np.exp(-42 * x))) + 0.16 * np.sin(
                phase * 2.01
            )
        else:
            val = np.sin(phase) + 0.27 * np.sin(phase * 2.72) * np.exp(-x * 42)
            val += 0.16 * rng.normal(size=b - a) * np.exp(-x * 110)
        env = np.minimum(1, x / 0.0025) * np.minimum(
            1, (b - a - x * RATE) / (0.02 * RATE)
        )
        if kind != "air":
            env *= np.exp(-5 * x / dur)
        mix[a:b] += (
            level * (val * env)[:, None] * np.array([1 - 0.49 * side, 1 + 0.49 * side])
        )

    for j, t in enumerate(np.arange(0.09, finish - 0.2, 1.35)):
        note(t, [146.83, 110, 98, 110][j % 4], 0.16, 2.05, 0, "bell")
        note(t + 0.38, [293.66, 329.63, 392, 440][j % 4], 0.07, 1.2, 0.3, "bell")
    note(0, 587.33, 0.29, 1.16, 0, "bell")
    note(FLIP - 0.78, 210, 0.092, 1.7, 0, "air")
    note(FLIP, 77, 0.48, 1.32, 0, "drum")
    for j, p in enumerate([293.66, 392, 440, 587.33, 880]):
        note(FLIP - 0.28 + j * 0.118, p, 0.135, 0.91, -0.7 + j * 0.29, "bell")
    last = [-1] * 4
    for t, p, k, impact in events:
        if t - last[k] < (0.112 if k < 0 else 0.082) or t > finish + 0.02:
            continue
        last[k] = t
        amp = min(0.29, 0.10 + 0.00034 * impact)
        pan = p.real / 450
        if k < 0:
            note(t, 205 + pan * 24, 0.62 * amp, 0.093, pan)
        elif k == 0:
            note(t, 147, amp, 0.32, pan, "drum")
        elif k == 1:
            note(t, 587, amp, 0.245, pan, "drop")
        else:
            note(t, 440, amp, 0.19, pan)
    for j, p in enumerate([146.83, 293.66, 440, 587.33, 880]):
        note(finish + j * 0.089, p, 0.36 - j * 0.03, 1.94, j * 0.18 - 0.35, "bell")
    mix[-6600:] *= np.linspace(1, 0, 6600)[:, None]
    mix = np.tanh(mix * 1.13 / max(0.3, np.max(np.abs(mix))))
    with wave.open(str(path), "wb") as fp:
        fp.setparams((2, 2, RATE, 0, "NONE", "not compressed"))
        fp.writeframes((32760 * mix).astype("<i2").tobytes())
