"""A rotating six-sided drum, three lifting vanes and an opposing paddle.

Distances are in pixels. Positive y points down and positive angular speeds
turn clockwise. Every collision uses the speed of the surface at contact.
"""

import random
from dataclasses import dataclass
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


@dataclass(frozen=True)
class Drum:
    radius: int = R
    limit: int = LIMIT
    size: int = SIZE
    vane: int = VANE
    arm: int = ARM
    speed: float = DRUM
    rotor_speed: float = ROTOR
    change_speed: float = 0
    spacing: int = 218
    rows: tuple[int, int] = (-239, -105)
    jitter: tuple[int, int] = (26, 11)

    @property
    def apothem(self):
        return self.radius * cos(pi / 6)


CLASSIC = Drum()
XL = Drum(
    radius=485,
    limit=35,
    size=68,
    vane=99,
    arm=139,
    speed=1.01,
    rotor_speed=-1.50,
    change_speed=550,
    spacing=223,
    rows=(-235, -92),
    jitter=(15, 3),
)


def unit(angle):
    return complex(cos(angle), sin(angle))


def dot(a, b):
    return a.real * b.real + a.imag * b.imag


def shell(t, drum=CLASSIC):
    """Outward face normals, doubled as the axes of every other vane."""
    return tuple(unit(drum.speed * t + pi / 6 + j * pi / 3) for j in range(6))


def rotor(t, drum=CLASSIC):
    return unit(-0.1 + drum.rotor_speed * t)


def simulate(seed=SEED, drum=CLASSIC):
    size, arm, vane, apothem = drum.size, drum.arm, drum.vane, drum.apothem
    xj, yj = drum.jitter
    rng = random.Random(seed)
    pos = [
        complex(x + rng.uniform(-xj, xj), y + rng.uniform(-yj, yj))
        for y in drum.rows
        for x in (-drum.spacing, 0, drum.spacing)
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
        contact = pos[i] - size * n
        relative = vel[i] - 1j * omega * contact
        impact = -dot(relative, n)
        if impact <= 0:
            return
        restitution = 0.34 if kind == -1 else 0.43
        impulse = impact * (1 + restitution if impact > 105 else 1)
        # For a solid disc, I=mr²/2. At the rim the effective tangential
        # inverse mass is three times the centre's inverse mass.
        slip = dot(relative, 1j * n) - spin[i] * size
        friction = max(-0.38 * impulse, min(0.38 * impulse, -slip / 3))
        vel[i] += n * complex(impulse, friction)
        spin[i] -= 2 * friction / size
        if impact > 145:
            hits.append((t, contact, kind, impact))

    for step in range(1, HZ * drum.limit + LEAD + 1):
        t = step * STEP
        faces = shell(t, drum)
        axis = rotor(t, drum)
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
                    if dist >= 2 * size or not dist:
                        continue
                    n = d / dist
                    correction = (size - dist / 2) * n
                    pos[i] += correction
                    pos[j] -= correction
                    relative = vel[i] - vel[j]
                    impact = -dot(relative, n)
                    if impact <= 0:
                        continue
                    normal = impact * (0.72 if impact > 105 else 0.5)
                    slip = dot(relative, 1j * n) - (spin[i] + spin[j]) * size
                    friction = max(-0.26 * normal, min(0.26 * normal, -slip / 6))
                    delta = n * complex(normal, friction)
                    vel[i] += delta
                    vel[j] -= delta
                    spin[i] -= 2 * friction / size
                    spin[j] -= 2 * friction / size
                    # Resting contact is a single meeting, even if a
                    # neighbour changes team while the stack is at rest.
                    if (i, j) in active:
                        continue
                    active.add((i, j))
                    contact = (pos[i] + pos[j]) * 0.5
                    if teams[i] != teams[j] and impact >= drum.change_speed:
                        win, lose = (i, j) if teams[i] == (teams[j] + 1) % 3 else (j, i)
                        teams[lose] = teams[win]
                        hits.append((t, contact, teams[win], impact))
                    elif impact > 190:
                        hits.append((t, contact, -3, impact))
                p = pos[i]
                if abs(p) < arm + BLADE + size:
                    near = axis * max(-arm, min(arm, dot(p, axis)))
                    d = p - near
                    if 0 < abs(d) < BLADE + size:
                        surface(
                            i, d / abs(d), BLADE + size - abs(d), drum.rotor_speed, -2
                        )
                if abs(p) < apothem - vane - RAIL - size:
                    continue
                for side, n in enumerate(faces):
                    h = dot(pos[i], n)
                    if h > apothem - size:
                        surface(i, -n, h - apothem + size, drum.speed, -1)
                    if side % 2 == 0 and h > apothem - vane - RAIL - size:
                        tip = n * max(apothem - vane, min(h, apothem))
                        d = pos[i] - tip
                        if 0 < abs(d) < RAIL + size:
                            surface(i, d / abs(d), RAIL + size - abs(d), drum.speed, -1)
        active = {(i, j) for i, j in active if abs(pos[i] - pos[j]) < 2 * size + 1.0}
        if step < LEAD:
            continue
        history.append(tuple(zip(pos, teams, vel, angles)))
        if finish is None and len(set(teams)) == 1:
            finish = step - LEAD
        if finish is not None and step - LEAD >= finish + round(HOLD * HZ):
            break
    recorded = [(t - LEAD * STEP, p, k, s) for t, p, k, s in hits if t >= LEAD * STEP]
    return history, recorded, finish
