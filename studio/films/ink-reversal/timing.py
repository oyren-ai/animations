"""Shorten the rides between drops, using one edit for geometry and audio."""

from bisect import bisect_right
from math import ceil
from typing import NamedTuple

from .physics import FPS, HZ, LEAD, STEP

FAST = 2.5


class Frame(NamedTuple):
    time: float
    state: tuple
    rate: float


def speeds(history, hits, finish):
    # Protect the opening, all conversions, hard paddle strikes, free falls
    # and the entire ending. Do not chase brief pauses between two impacts.
    busy = [max(v.imag for _, _, v, _ in row) > 860 for row in history]
    for t, _, kind, impact in hits:
        if kind >= 0 or (kind == -2 and impact > 490):
            step = round(t * HZ)
            for j in range(max(0, step - 58), min(len(busy), step + 34)):
                busy[j] = True
    result = [1.0] * len(busy)
    i = round(0.82 * HZ)
    stop = finish - round(0.62 * HZ)
    while i < stop:
        if busy[i]:
            i += 1
            continue
        start = i
        while i < stop and not busy[i]:
            i += 1
        if i - start < round(0.57 * HZ):
            continue
        for k in range(start, i):
            u = min(1, (k - start) / (0.2 * HZ), (i - k) / (0.2 * HZ))
            result[k] = 1 + (FAST - 1) * u * u * (3 - 2 * u)
    return result


def edit(history, hits, finish):
    rates = speeds(history, hits, finish)
    clock = [0.0]
    for speed in rates[:-1]:
        clock.append(clock[-1] + STEP / speed)
    frames = []
    for f in range(ceil(clock[-1] * FPS)):
        t = f / FPS
        i = min(len(history) - 2, bisect_right(clock, t) - 1)
        u = (t - clock[i]) / (clock[i + 1] - clock[i])
        state = tuple(
            (x + (y - x) * u, k, v + (w - v) * u, a + (b - a) * u)
            for (x, k, v, a), (y, _, w, b) in zip(history[i], history[i + 1])
        )
        frames.append(Frame((LEAD + i + u) * STEP, state, rates[i]))
    audio = [(clock[round(t * HZ)], p, k, speed) for t, p, k, speed in hits]
    return frames, audio, ceil(clock[finish] * FPS)
