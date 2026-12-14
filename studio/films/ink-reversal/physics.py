"""A rotating six-sided drum, three lifting vanes and an opposing paddle.

Distances are in pixels. Positive y points down and positive angular speeds
turn clockwise. Every collision uses the speed of the surface at contact.
"""

import random
from math import cos, pi, sin

FPS = 60
HZ = 240
STEP = 1 / HZ
# Give the launch slots two frames to clear the moving vanes before recording.
LEAD = 2 * HZ // FPS
SEED = 200
COUNT = 6
SIZE = 51
G = 2900
R = 461
APOTHEM = R * cos(pi / 6)
DRUM = 0.86
ROTOR = -1.49
VANE = 108
RAIL = 12
ARM = 149
BLADE = 17
HOLD = 1.8
LIMIT = 25


def unit(angle):
    return complex(cos(angle), sin(angle))


def dot(a, b):
    return a.real * b.real + a.imag * b.imag


def shell(t):
    """Outward face normals, doubled as the axes of every other vane."""
    return tuple(unit(DRUM * t + pi / 6 + j * pi / 3) for j in range(6))


def rotor(t):
    return unit(-0.1 + ROTOR * t)


def simulate(seed=SEED):
    rng = random.Random(seed)
    pos = [
        complex(x + rng.uniform(-26, 26), y + rng.uniform(-11, 11))
        for y in (-239, -105)
        for x in (-218, 0, 218)
    ]
    vel = [complex(rng.uniform(-110, 110), rng.uniform(0, 45)) for _ in pos]
    spin = [0.0] * COUNT
    angles = [0.0] * COUNT
    teams = [2, 0, 1, 2, 0, 1]
    rng.shuffle(teams)
    history, hits = [], []
    active = set()
    finish = None

    def surface(i, n, overlap, omega, kind):
        # n points away from the solid. A driven edge transfers energy only
        # when the piece and the edge are approaching one another.
        pos[i] += overlap * n
        contact = pos[i] - SIZE * n
        relative = vel[i] - 1j * omega * contact
        impact = -dot(relative, n)
        if impact <= 0:
            return
        restitution = 0.34 if kind == -1 else 0.43
        impulse = impact * (1 + restitution if impact > 105 else 1)
        # For a solid disc, I=mr²/2. At the rim the effective tangential
        # inverse mass is three times the centre's inverse mass.
        slip = dot(relative, 1j * n) - spin[i] * SIZE
        friction = max(-0.38 * impulse, min(0.38 * impulse, -slip / 3))
        vel[i] += n * complex(impulse, friction)
        spin[i] -= 2 * friction / SIZE
        if impact > 145:
            hits.append((t, contact, kind, impact))

    for step in range(1, HZ * LIMIT + LEAD + 1):
        t = step * STEP
        faces = shell(t)
        axis = rotor(t)
        for i in range(COUNT):
            vel[i] += 1j * G * STEP
            pos[i] += vel[i] * STEP
            angles[i] += spin[i] * STEP
        # Multiple contact passes let a stack ride a ledge under load.
        for _ in range(4):
            for i in range(COUNT):
                for j in range(i):
                    d = pos[i] - pos[j]
                    dist = abs(d)
                    if dist >= 2 * SIZE or not dist:
                        continue
                    n = d / dist
                    correction = (SIZE - dist / 2) * n
                    pos[i] += correction
                    pos[j] -= correction
                    relative = vel[i] - vel[j]
                    impact = -dot(relative, n)
                    if impact <= 0:
                        continue
                    normal = impact * (0.72 if impact > 105 else 0.5)
                    slip = dot(relative, 1j * n) - (spin[i] + spin[j]) * SIZE
                    friction = max(-0.26 * normal, min(0.26 * normal, -slip / 6))
                    delta = n * complex(normal, friction)
                    vel[i] += delta
                    vel[j] -= delta
                    spin[i] -= 2 * friction / SIZE
                    spin[j] -= 2 * friction / SIZE
                    # Resting contact is a single meeting, even if a
                    # neighbour changes team while the stack is at rest.
                    if (i, j) in active:
                        continue
                    active.add((i, j))
                    contact = (pos[i] + pos[j]) * 0.5
                    if teams[i] != teams[j]:
                        win, lose = (i, j) if teams[i] == (teams[j] + 1) % 3 else (j, i)
                        teams[lose] = teams[win]
                        hits.append((t, contact, teams[win], impact))
                    elif impact > 190:
                        hits.append((t, contact, -3, impact))
                p = pos[i]
                if abs(p) < ARM + BLADE + SIZE:
                    near = axis * max(-ARM, min(ARM, dot(p, axis)))
                    d = p - near
                    if 0 < abs(d) < BLADE + SIZE:
                        surface(i, d / abs(d), BLADE + SIZE - abs(d), ROTOR, -2)
                if abs(p) < APOTHEM - VANE - RAIL - SIZE:
                    continue
                for side, n in enumerate(faces):
                    h = dot(pos[i], n)
                    if h > APOTHEM - SIZE:
                        surface(i, -n, h - APOTHEM + SIZE, DRUM, -1)
                    if side % 2 == 0 and h > APOTHEM - VANE - RAIL - SIZE:
                        tip = n * max(APOTHEM - VANE, min(h, APOTHEM))
                        d = pos[i] - tip
                        if 0 < abs(d) < RAIL + SIZE:
                            surface(i, d / abs(d), RAIL + SIZE - abs(d), DRUM, -1)
        active = {(i, j) for i, j in active if abs(pos[i] - pos[j]) < 2 * SIZE + 1.0}
        if step < LEAD:
            continue
        history.append(tuple(zip(pos, teams, vel, angles)))
        if finish is None and len(set(teams)) == 1:
            finish = step - LEAD
        if finish is not None and step - LEAD >= finish + round(HOLD * HZ):
            break
    recorded = [(t - LEAD * STEP, p, k, s) for t, p, k, s in hits if t >= LEAD * STEP]
    return history, recorded, finish
