"""Equal-mass particles with a global field inversion and cyclic conversions."""

import random
from math import tanh

FPS = 60
FLIP = 5.5
R = 449
SIZE = 42
G = 220
SEED = 23


def dot(a, b):
    return a.real * b.real + a.imag * b.imag


def simulate(seed=SEED):
    rng = random.Random(seed)
    pos = [
        complex(x, y) for x in (-270, -176, -47, 47, 176, 270) for y in (-114, 0, 114)
    ]
    team = [i // 6 for i in range(18)]
    vel = [complex(rng.uniform(-85, 85), rng.uniform(-125, 105)) for p in pos]
    history = []
    hits = []
    finish = None
    sub = 2
    dt = 1 / (FPS * sub)
    for f in range(19 * FPS):
        t = f / FPS
        history.append(list(zip(pos, team, vel)))
        if finish is not None and f == finish + 108:
            break
        for step in range(sub):
            time = t + step * dt
            g = -tanh((time - FLIP) * 12) * 1j * G
            for i in range(18):
                vel[i] += dt * g
                pos[i] += vel[i] * dt
            for _ in range(2):
                for i in range(18):
                    for j in range(i):
                        d = pos[i] - pos[j]
                        length = abs(d)
                        if length >= 2 * SIZE:
                            continue
                        n = d / length
                        cor = (SIZE - 0.5 * length) * n
                        pos[i] += cor
                        pos[j] -= cor
                        imp = dot(vel[i] - vel[j], n)
                        if imp >= 0:
                            continue
                        vel[i] -= 0.997 * imp * n
                        vel[j] += 0.997 * imp * n
                        if team[i] != team[j]:
                            win, lose = (
                                (i, j) if team[i] == (team[j] + 1) % 3 else (j, i)
                            )
                            team[lose] = team[win]
                            hits.append((time, (pos[i] + pos[j]) / 2, team[win], -imp))
                    if abs(pos[i]) > R - SIZE:
                        n = pos[i] / abs(pos[i])
                        pos[i] = n * (R - SIZE)
                        imp = dot(vel[i], n)
                        if imp <= 0:
                            continue
                        vel[i] -= n * (imp * 1.998)
                        if imp > 117:
                            hits.append((time, R * n, -1, imp))
        if len(set(team)) == 1 and finish is None:
            finish = f + 1
    return history, hits, finish
