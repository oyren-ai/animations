"""Downward gravity, moving-wall reflection and equal-mass impulses in a turning octagon."""

import random
from math import cos, pi, sin, tau

FPS = 60
R = 433
RAD = 46
SPD = 0.58
G = 668
REST = 0.973
TICKS = 2
STEP = 1 / (FPS * TICKS)


def dot(v, w):
    return v.real * w.real + v.imag * w.imag


def u(a):
    return complex(cos(a), sin(a))


def simulate(seed):
    rng = random.Random(seed)
    pos = [
        complex(x, y) + complex(rng.uniform(-7, 7), rng.uniform(-7, 7))
        for y in [-170, -55, 60, 175]
        for x in [-175, 0, 175]
    ]
    team = [0, 1, 2] * 4
    vel = [u(rng.random() * tau) * rng.uniform(270, 440) for p in pos]
    changes = []
    hits = []
    frames = []
    finish = None
    for n in range(24 * FPS * TICKS):
        t = n * STEP
        frames.append((pos[:], team[:]))
        normal = [u(t * SPD + j * tau / 8) for j in range(8)]
        for i in range(12):
            vel[i] += 1j * G * STEP
            pos[i] += vel[i] * STEP
            if abs(pos[i]) > R * cos(pi / 8) - RAD:
                for w in normal:
                    overlap = dot(pos[i], w) + RAD - R * cos(pi / 8)
                    if overlap > 0:
                        pos[i] -= w * overlap
                        rel = vel[i] - 1j * SPD * pos[i]
                        q = dot(rel, w)
                        if q > 0:
                            vel[i] -= (1 + 0.992) * q * w + 0.012 * (rel - q * w)
                            if q > 85:
                                hits.append((t, i, pos[i] + w * RAD, q, team[i]))
            for j in range(i):
                d = pos[i] - pos[j]
                distance = abs(d)
                if distance > 2 * RAD:
                    continue
                w = d / distance
                v = dot(vel[i] - vel[j], w)
                pos[i] += w * (RAD - distance / 2)
                pos[j] -= w * (RAD - distance / 2)
                if v < 0:
                    swap = w * v * (1 + REST) * 0.5
                    vel[i] -= swap
                    vel[j] += swap
                    if team[i] != team[j]:
                        # 0 fire, 1 water, 2 leaf. Each defeats the one before it modulo three.
                        lose, win = (j, i) if (team[i] - team[j]) % 3 == 1 else (i, j)
                        team[lose] = team[win]
                        changes.append(
                            (
                                t,
                                lose,
                                (pos[i] + pos[j]) / 2,
                                team[win],
                                tuple(team.count(k) for k in range(3)),
                            )
                        )
                        if len(set(team)) == 1:
                            finish = t
        if finish is not None and t > finish + 2:
            break
    return frames, changes, hits, finish
