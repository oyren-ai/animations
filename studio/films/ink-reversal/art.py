"""Ink, paper and the circular arena, all built from procedural marks."""

import random
from functools import lru_cache
from math import cos, sin

import numpy as np
from PIL import Image, ImageDraw, ImageFont

from ..portrait import logo
from .physics import FLIP, FPS, R

W, H = 1080, 1920
X, Y = 540, 868
PAPER = "#faf1db"
INK = "#19333a"
TINT = ["#cc3214", "#045ca5", "#14733c"]
NAMES = ["Fire", "Water", "Leaf"]


@lru_cache(None)
def font(size, weight=""):
    return ImageFont.truetype("DejaVuSerif" + weight + ".ttf", size)


def label(d, xy, s, size, colour=INK, weight=""):
    d.text(xy, s, fill=colour, font=font(size, weight), anchor="mm")


def grain(im, seed, depth):
    rng = np.random.default_rng(seed)
    w, h = im.size
    a = np.asarray(im, dtype=np.int16).copy()
    noise = rng.normal(0, depth, (h, w)).astype(np.int16)
    for scale, amp in [(3, 0.73), (12, 0.44), (38, 0.39)]:
        field = rng.normal(
            120, depth * amp, (max(2, h // scale), max(2, w // scale))
        ).astype("uint8")
        noise += (
            np.asarray(Image.fromarray(field).resize(im.size), dtype=np.int16) - 120
        )
    a[:, :, :3] += noise[:, :, None]
    return Image.fromarray(a.clip(0, 255).astype("uint8"))


def emblem(k):
    im = Image.new("RGBA", (432, 432))
    d = ImageDraw.Draw(im)

    def mark(colour, x, y, *curves, stroke=0):
        seq = []
        for x1, y1, x2, y2, x3, y3 in curves:
            for u in range(33):
                t = u / 32
                q = 1 - t
                a = q**3
                b = 3 * q * q * t
                c = 3 * q * t * t
                e = t**3
                seq.append(
                    (
                        (a * x + b * x1 + c * x2 + e * x3) * 4,
                        (a * y + b * y1 + c * y2 + e * y3) * 4,
                    )
                )
            x, y = x3, y3
        if stroke:
            d.line(seq, fill=colour, width=round(stroke * 4))
        else:
            d.polygon(seq, fill=colour)

    if k == 0:
        mark(
            "#b72e12",
            51,
            4,
            (85, 23, 64, 36, 79, 45),
            (85, 43, 83, 32, 82, 29),
            (115, 64, 85, 98, 55, 98),
            (15, 99, 3, 60, 30, 38),
            (28, 51, 34, 52, 35, 51),
            (30, 30, 66, 26, 51, 4),
        )
        mark(
            "#f34816",
            54,
            10,
            (76, 34, 62, 44, 78, 54),
            (84, 52, 86, 45, 86, 41),
            (99, 70, 80, 92, 55, 96),
            (26, 97, 11, 72, 26, 49),
            (29, 58, 35, 56, 39, 64),
            (29, 32, 70, 36, 54, 10),
        )
        mark(
            "#ff9622",
            54,
            27,
            (66, 55, 81, 51, 71, 74),
            (78, 68, 83, 68, 84, 58),
            (88, 88, 59, 98, 46, 92),
            (24, 85, 25, 62, 27, 63),
            (46, 86, 41, 53, 54, 27),
        )
        mark(
            "#fff0a3",
            55,
            51,
            (55, 70, 77, 77, 59, 91),
            (43, 98, 33, 80, 48, 68),
            (47, 76, 58, 67, 55, 51),
        )
        mark("#f35914", 34, 12, (47, 18, 37, 28, 31, 30), (36, 21, 29, 22, 34, 12))
    elif k == 1:
        mark(
            "#063d78",
            54,
            6,
            (45, 29, 14, 45, 17, 68),
            (19, 108, 86, 109, 91, 68),
            (94, 43, 59, 26, 54, 6),
        )
        mark(
            "#056bc6",
            54,
            9,
            (43, 32, 14, 48, 20, 70),
            (26, 103, 81, 99, 88, 68),
            (90, 49, 65, 33, 54, 9),
        )
        mark(
            "#20aef1",
            54,
            14,
            (42, 36, 13, 51, 25, 73),
            (44, 105, 77, 75, 73, 54),
            (69, 32, 54, 31, 54, 14),
        )
        mark(
            "#86dbf8",
            52,
            27,
            (39, 41, 19, 54, 32, 72),
            (39, 76, 37, 60, 47, 51),
            (56, 42, 48, 35, 52, 27),
        )
        mark("#fff9e7", 46, 37, (17, 63, 35, 79, 33, 60), (34, 53, 42, 44, 46, 37))
        mark("#e5fafa", 42, 83, (59, 91, 75, 79, 80, 71), stroke=2)
    else:
        mark("#0d572f", 14, 85, (5, 38, 40, 27, 94, 11), (86, 37, 106, 101, 14, 85))
        mark("#278243", 16, 80, (8, 44, 40, 29, 91, 14), (83, 51, 100, 90, 16, 80))
        mark("#75b63b", 16, 80, (6, 44, 52, 28, 88, 16), (73, 39, 44, 72, 16, 80))
        mark("#104b27", 7, 98, (25, 75, 65, 51, 85, 24), stroke=5)
        mark("#eafaaf", 9, 97, (25, 75, 65, 51, 85, 24), stroke=2.8)
        for x, y in [(30, 75), (46, 62), (63, 47)]:
            mark("#c8e18a", x, y, (x, y - 13, x + 2, y - 18, x + 5, y - 23), stroke=1.6)
            mark("#c8e18a", x, y, (x + 8, y, x + 15, y + 1, x + 22, y - 5), stroke=1.6)
    return grain(im.resize((108, 108), Image.Resampling.LANCZOS), 320 + k, 13)


SPRITES = [emblem(k) for k in range(3)]


@lru_cache(300)
def sprite(k, angle, size):
    img = SPRITES[k]
    if size != 108:
        img = img.resize((size, size), Image.Resampling.LANCZOS)
    if angle:
        img = img.rotate(angle, Image.Resampling.BICUBIC)
    return img


def paste(im, x, y, k, size=108, a=0):
    p = sprite(k, int(a / 3) * 3, size)
    im.paste(p, (round(x - size / 2), round(y - size / 2)), p)


def base():
    im = Image.new("RGB", (W, H), PAPER)
    d = ImageDraw.Draw(im)
    rand = random.Random(94)
    # Clouds and layered ridges in the margin of the print.
    d.ellipse((85, 1496, 296, 1707), fill="#df5c3f")
    for j in range(6):
        edge = []
        for x in range(-8, 1090, 5):
            y = (
                1600
                + j * 63
                + 87 * sin(x * 0.005 + j * 4)
                + 32 * sin(x * 0.011 + j * 0.85)
                + 11 * cos(x * 0.034 + j * 2)
            )
            y += rand.uniform(-4, 4)
            edge.append((x, y))
        d.polygon(
            edge + [(W, H), (0, H)],
            fill=["#e4d9b8", "#c4c6ac", "#9cad98", "#71928b", "#41676a", "#1d414a"][j],
        )
        for m in range(210):
            x, y = rand.choice(edge)
            d.line(
                (x, y + 5, x - rand.uniform(10, 42), y + rand.uniform(6, 38)),
                fill=["#eee5c9", "#d3d5bd", "#acbaa5", "#86a298", "#537675", "#34565b"][
                    j
                ],
                width=rand.randint(1, 4),
            )
    for y in (1669, 1754, 1791, 1860):
        for i in range(18):
            x = rand.uniform(-40, W)
            h = y + rand.uniform(-6, 6)
            d.line(
                (x, h, x + rand.uniform(25, 380), h),
                fill="#f9e9c9",
                width=rand.randint(1, 3),
            )
    for i in range(2500):
        x = rand.randint(0, W)
        y = rand.randint(0, 1550)
        d.line(
            (x, y, x + rand.randint(0, 12), y + rand.randint(-4, 4)),
            fill="#ebdfc4",
            width=1,
        )
    for i in range(110):
        offset = rand.uniform(-4, 36)
        phase = rand.uniform(0.02, 0.48)
        a0 = -1.03 + rand.uniform(-0.15, 0.11)
        span = rand.uniform(4.8, 6.32)
        pts = []
        for j in range(380):
            a = a0 + span * j / 379
            r = (
                R
                + offset * (1 - j / 430) ** 0.7
                + sin(a * 4 + phase) * 2
                + rand.uniform(-0.6, 0.6)
            )
            pts.append((X + r * cos(a), Y + r * sin(a)))
        d.line(
            pts,
            fill=rand.choice(["#20393b", "#233335", "#0c222a", "#283f40", "#374444"]),
            width=rand.randint(1, 3),
        )
    d.ellipse((X - R, Y - R, X + R, Y + R), outline=INK, width=2)
    for j in range(115):
        a = rand.gauss(-1.05, 0.21)
        r = R + abs(rand.gauss(22, 24))
        x = X + r * cos(a)
        y = Y + r * sin(a)
        s = abs(rand.gauss(1.5, 2))
        d.ellipse((x - s, y - s, x + s, y + s), fill=INK)
    label(d, (540, 194), "Who wins?", 115, INK, "-Bold")
    label(d, (540, 303), "Fire burns leaf. Leaf drinks water. Water puts out fire.", 34)
    mark = logo(INK)
    im.paste(mark, ((W - mark.width) // 2, 85), mark)
    for k, x in enumerate((215, 540, 865)):
        paste(im, x - 54, 1435, k, 88)
    return grain(im, 22, 4.0)


def draw(bg, f, state, events, finish):
    im = bg.copy()
    d = ImageDraw.Draw(im, "RGBA")
    t = f / FPS
    # Fine ink motes flow with the field, suspended for a moment as it turns.
    direction = 1 if t < FLIP else -1
    for i in range(99):
        x = (i * 149) % 860 - 430
        y = (i * 211 + (FLIP - abs(t - FLIP)) * (115 + i % 6 * 18)) % 890 - 445
        if x * x + y * y < (R - 12) ** 2:
            d.line(
                (X + x, Y + y, X + x - 1, Y + y + direction * 8),
                fill=(116, 88, 35, 54),
                width=2,
            )
    for sec, p, k, v in events:
        a = t - sec
        if not 0 < a < 0.35:
            continue
        x = X + p.real
        y = Y + p.imag
        col = TINT[k] if k >= 0 else "#644435"
        for j in range(8 if k >= 0 else 3):
            q = j * 2.41 + sec
            r = (45 + j % 3 * 12) * (a / 0.35) ** 0.65
            u = x + cos(q) * r
            w = y + sin(q) * r + direction * 93 * a * a
            b = (5 + j % 3) * (1 - a / 0.35)
            d.ellipse((u - b, w - b, u + b, w + b), fill=col)
    counts = [0] * 3
    for i, (p, k, v) in enumerate(state):
        counts[k] += 1
        x = X + p.real
        y = Y + p.imag
        angle = sin(3 * t + i) * 14 if k == 2 else max(-17, min(17, v.real / 17))
        paste(im, x, y, k, 108, angle)
    for k, x in enumerate((215, 540, 865)):
        label(d, (x + 48, 1430), str(counts[k]), 75, TINT[k], "-Bold")
    if finish is not None and f >= finish:
        msg = NAMES[counts.index(18)] + " wins"
    elif abs(t - FLIP) < 1.05:
        msg = "Gravity flips"
    else:
        msg = "Gravity " + ("↓" if t < FLIP else "↑")
    label(d, (540, 1562), msg, 57, INK, "-Bold")
    return im
