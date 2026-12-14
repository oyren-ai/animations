"""Original plucked-string miniature with percussion driven by the contact trace."""

import wave

import numpy as np

RATE = 48000


def soundtrack(path, events, length, finish):
    rng = np.random.default_rng(45)
    mix = np.zeros((round(length * RATE), 2))

    def note(t, pitch, gain, dur, pan, voice):
        start = round(t * RATE)
        stop = min(len(mix), start + round(dur * RATE))
        if start >= stop:
            return
        x = np.arange(stop - start) / RATE
        phase = 2 * np.pi * pitch * x
        attack = 0.0012
        if voice == "string":
            # A small pitch bend at the pick, then an open string ringing out.
            phase += 0.23 * (1 - np.exp(-62 * x))
            tone = np.sin(phase) + 0.28 * np.sin(phase * 1.004)
            tone += 0.47 * np.sin(phase * 2.001) * np.exp(-4 * x)
            tone += 0.24 * np.sin(phase * 3.01) * np.exp(-9 * x)
            attack = 0.006
        elif voice == "silk":
            tone = np.sin(phase) + 0.48 * np.sin(phase * 1.006)
            tone += 0.33 * np.sin(2 * phase + 0.23 * np.sin(14 * x))
            attack = 0.37
        elif voice == "porcelain":
            tone = np.sin(phase) + 0.36 * np.sin(phase * 2.47) * np.exp(-18 * x)
            tone += 0.14 * np.sin(phase * 3.88) * np.exp(-42 * x)
        elif voice == "drop":
            tone = np.sin(phase - 14 * (1 - np.exp(-86 * x)))
            tone += 0.21 * np.sin(phase * 2.01) * np.exp(-30 * x)
        elif voice == "drum":
            tone = np.sin(phase + 4 * (1 - np.exp(-48 * x)))
            tone += 0.27 * np.sin(phase * 2.07) * np.exp(-12 * x)
        else:
            # Short paper scuff over a wooden shell. The narrow pulse makes
            # a soft same-team touch distinct from the deeper knock at a wall.
            tone = np.sin(phase) + 0.34 * np.sin(phase * 2.72) * np.exp(-42 * x)
            noise = rng.normal(size=len(x))
            tone += 0.33 * (noise + np.roll(noise, 1)) * np.exp(-136 * x)
        release = np.minimum(1, (stop - start - x * RATE) / (0.018 * RATE))
        env = np.minimum(1, x / attack) * np.exp(-4.3 * x / dur) * release
        angle = (1 + pan) * np.pi / 4
        stereo = np.array([np.cos(angle), np.sin(angle)])
        mix[start:stop] += (gain * tone * env)[:, None] * stereo

    # A pentatonic phrase, with space between the upper notes for the impacts.
    beat = 0.42
    roots = (146.83, 110, 130.81, 98)
    melody = (440, 392, 293.66, 261.63, 392, 523.25, 587.33, 440)
    for bar, t in enumerate(np.arange(0, finish - 0.32, 4 * beat)):
        root = roots[bar % len(roots)]
        note(t, root, 0.23, 3.8, 0.05, "silk")
        note(t, root * 2, 0.15, 1.9, -0.24, "string")
        note(t + 0.028, melody[bar % 8], 0.15, 1.5, 0.26, "string")
        if t + 2.5 * beat < finish - 0.4:
            note(t + 2.5 * beat, melody[(bar + 1) % 8], 0.09, 1.2, -0.15, "string")

    # Keep the strongest contact of each material in a short cluster.
    # Its onset and position always come from the corresponding real hit.
    materials = {
        -3: ("paper", 710, 0.057, 0.060),
        -2: ("porcelain", 587.33, 0.41, 0.167),
        -1: ("wood", 231, 0.117, 0.185),
        0: ("drum", 146.83, 0.25, 0.254),
        1: ("drop", 659.26, 0.19, 0.197),
        2: ("wood", 392, 0.153, 0.224),
    }
    clusters = {}
    for hit in events:
        t, _, kind, speed = hit
        if t > finish + 0.02:
            continue
        key = kind, int(t / (0.092 if kind < 0 else 0.061))
        if key not in clusters or speed > clusters[key][3]:
            clusters[key] = hit
    for t, p, kind, speed in clusters.values():
        voice, pitch, dur, level = materials[kind]
        strength = min(1, max(0, speed / 1350)) ** 0.55
        pitch *= 1 + rng.uniform(-0.013, 0.013)
        if kind in (-3, -1):
            pitch *= 1.17 - 0.3 * strength
        pan = np.clip(p.real / 590, -0.82, 0.82)
        note(t, pitch, level * (0.18 + 0.82 * strength), dur, pan, voice)

    note(finish, 146.83, 0.30, 2.7, 0, "silk")
    for j, pitch in enumerate((146.83, 220, 293.66, 440, 587.33)):
        note(finish + j * 0.081, pitch, 0.182, 2.13, j * 0.13 - 0.26, "string")

    # Quiet cross-channel reflections place the contacts in one small room.
    for delay, amount in ((0.029, 0.114), (0.047, 0.078), (0.079, 0.05)):
        n = round(RATE * delay)
        mix[n:] += amount * mix[:-n, ::-1]
    fade = min(14400, len(mix))
    mix[-fade:] *= np.linspace(1, 0, fade)[:, None]
    rms = np.sqrt(np.mean(mix**2))
    mix = 0.77 * np.tanh(mix * (0.212 / max(0.001, rms)))
    with wave.open(str(path), "wb") as fp:
        fp.setparams((2, 2, RATE, 0, "NONE", "not compressed"))
        fp.writeframes((32760 * mix).astype("<i2").tobytes())
