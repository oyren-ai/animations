"""The ink landscape, lacquered drum and six porcelain pieces."""

import random
from functools import lru_cache
from math import cos, pi, sin

import numpy as np
from PIL import Image, ImageDraw, ImageFont

from ..portrait import logo
from .physics import (
    BLADE,
    CLASSIC,
    COUNT,
    FPS,
    RAIL,
    XL,
    rotor,
    shell,
    unit,
)
from .timing import FAST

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


def base(drum=CLASSIC):
    im = Image.new("RGB", (W, H), PAPER)
    d = ImageDraw.Draw(im)
    rand = random.Random(94)
    # Clouds and layered ridges in the margin of the print.
    sun_top = 1549 if drum == XL else 1496
    d.ellipse((85, sun_top, 296, sun_top + 211), fill="#df5c3f")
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
    # A pale dry-brush circle behind the drum. The paper and hills stay fixed.
    for j in range(53):
        start = rand.uniform(-1.42, -0.92)
        sweep = rand.uniform(3.2, 6.15)
        sha = rand.choice(["#e6d9bb", "#e3d8b8", "#e9dbbc", "#dcd6b5"])
        radius = rand.uniform(drum.radius + 13, drum.radius + 46)
        pts = []
        for i in range(306):
            a = start + i * sweep / 305
            length = radius + 2 * sin(4 * a) + rand.uniform(-1, 1)
            pts.append((X + length * cos(a), Y + length * sin(a)))
        d.line(pts, fill=sha, width=rand.randint(1, 3))
    mark = logo(INK)
    im.paste(mark, ((W - mark.width) // 2, 85), mark)
    for k, x in enumerate((215, 540, 865)):
        if drum == XL:
            paste(im, x - 55, 1457, k, 106)
        else:
            paste(im, x - 43, 1449, k, 87)
    return grain(im, 22, 4.0)


def mechanism(im, t, drum=CLASSIC):
    # Draw at three times the delivery resolution so the fine inlays stay
    # smooth as the woodwork rotates past the stationary paper texture.
    extent, scale = drum.radius + 49, 3
    corner = (X - extent, Y - extent)
    layer = im.crop((*corner, X + extent, Y + extent)).resize(
        (2 * extent * scale,) * 2, Image.Resampling.NEAREST
    )
    d = ImageDraw.Draw(layer)

    def xy(z):
        return round((extent + z.real) * scale), round((extent + z.imag) * scale)

    def disk(z, r, color):
        d.ellipse((*xy(z - r * (1 + 1j)), *xy(z + r * (1 + 1j))), fill=color)

    def stroke(start, end, width, color):
        d.line([xy(start), xy(end)], width=round(width * scale), fill=color)
        for z in (start, end):
            disk(z, width / 2, color)

    def stud(z, r):
        for factor, col in (
            (1, INK),
            (0.82, "#a16c35"),
            (0.70, "#f4d88a"),
            (0.49, "#cb934d"),
            (0.27, "#384c4a"),
        ):
            disk(z, r * factor, col)
        disk(z - r * 0.35 * (1 + 1j), r * 0.135, "#fff7d1")

    def rim(radius, width, color, offset=0):
        points = [xy(c * radius + offset) for c in corners]
        d.line(
            points + points[:2], width=round(width * scale), fill=color, joint="curve"
        )

    normals = shell(t, drum)
    corners = [n * unit(-pi / 6) for n in normals]
    # Relief cut under the six rails and the three scoops.
    rim(drum.radius + 13, 29, "#d9c69d", 5 + 10j)
    rim(drum.radius + 13, 24, "#ac9972", 3 + 6j)
    for n in normals[::2]:
        foot = n * (drum.apothem + 10)
        tip = n * (drum.apothem - drum.vane)
        stroke(foot + 4 + 7j, tip + 4 + 7j, RAIL * 2 + 3, "#cdbb98")
        stroke(foot, tip, RAIL * 2, INK)
        stroke(foot, tip, RAIL * 2 - 6, "#336668")
        stroke(foot, tip, 4, "#ddba77")
        stud(tip, RAIL)
    rim(drum.radius + 13, 23, "#102f33")
    rim(drum.radius + 13, 16, "#265258")
    rim(drum.radius + 6.8, 2, "#a0ac92")
    rim(drum.radius + 16, 2.7, "#d6a55d")
    for c in corners:
        stud(c * (drum.radius + 13), 13)
    for n in normals[::2]:
        stud(n * (drum.apothem + 10), 13)
    # The vermilion arm runs in the opposite direction to the drum.
    v = rotor(t, drum)
    end = v * drum.arm
    stroke(-end + 5 + 9j, end + 5 + 9j, 2 * BLADE + 3, "#cebb96")
    stroke(-end, end, 2 * BLADE, "#652e24")
    stroke(-end, end, 2 * BLADE - 6, "#b13b22")
    stroke(-end, end, 2 * BLADE - 12, "#d34f27")
    for sign in (-1, 1):
        a = sign * 1j * v * 8
        stroke(-end + a, end + a, 2.2, "#ffd596")
        stud(end * sign, 11)
        for i in range(3):
            m = (98 - 14 * i) * v * sign
            stroke(m - 4j * v, m + 4j * v, 3, "#852d1b")
    stud(0, 32)
    for j in range(6):
        disk(v * unit(pi * j / 3) * 20, 2.1, "#986431")
    im.paste(layer.reduce(scale), corner)


@lru_cache(None)
def stone(k, size):
    # Face of a glazed token, with a radius matching its collision geometry.
    span = 2 * (size + 13)
    img = Image.new("RGBA", (3 * span, 3 * span))
    d = ImageDraw.Draw(img)

    def ring(r, color, dx=0, dy=0):
        x, y = 3 * span // 2 + dx * 3, 3 * span // 2 + dy * 3
        d.ellipse((x - r * 3, y - r * 3, x + r * 3, y + r * 3), fill=color)

    ring(size, "#54291854", 2, 6)
    ring(size, "#6240266f", 1, 4)
    ring(size, TINT[k])
    ring(size - 2, "#aa8051")
    ring(size - 4, "#fff7d4", 0, -1)
    ring(size - 6, ["#ffe1be", "#d9f2ee", "#e5efc6"][k])
    ring(size - 7, "#fffbed", 0, -1)
    return img.resize((span, span), Image.Resampling.LANCZOS)


def draw(bg, f, frame, events, finish, drum=CLASSIC):
    big = drum == XL
    im = bg.copy()
    mechanism(im, frame.time, drum)
    d = ImageDraw.Draw(im, "RGBA")
    counts = [0, 0, 0]
    for pos, k, vel, angle in frame.state:
        counts[k] += 1
        x, y = round(X + pos.real), round(Y + pos.imag)
        face = stone(k, drum.size)
        im.paste(face, (x - face.width // 2, y - face.height // 2), face)
        # The gold marks follow the real roll while each emblem stays legible.
        for off in (0, pi):
            z = unit(angle + off) * (drum.size - 5)
            cx = x + z.real
            cy = y + z.imag
            d.ellipse((cx - 3, cy - 3, cx + 3, cy + 3), fill="#755128")
        paste(im, x, y, k, 118 if big else 86, max(-10, min(10, vel.real / -65)))
    for sec, p, k, speed in events:
        age = f / FPS - sec
        if not 0 < age < 0.24 or (k < 0 and speed < 690):
            continue
        for j in range(8 if k >= 0 else 3):
            offset = (
                unit(2.4 * j + sec) * (15 + age * (180 + 80 * (j % 3))) + 440j * age**2
            )
            z = p + offset
            r = (5 + j % 3) * (1 - age / 0.24)
            x, y = X + z.real, Y + z.imag
            d.ellipse(
                (x - r, y - r, x + r, y + r), fill=TINT[k] if k >= 0 else "#896139"
            )
    for k, x in enumerate((215, 540, 865)):
        label(
            d,
            (x + 53 if big else x + 47, 1452 if big else 1444),
            str(counts[k]),
            91 if big else 76,
            TINT[k],
            "-Bold",
        )
    if f >= finish:
        winner = counts.index(COUNT)
        label(d, (540, 192), NAMES[winner] + " wins!", 110, TINT[winner], "-Bold")
        label(d, (540, 305), "Change the spin in Oyren and try again.", 38)
    else:
        label(d, (540, 194), "Who wins?", 115, INK, "-Bold")
        label(
            d,
            (540, 303),
            "Only hard hits change teams."
            if big and f < 3 * FPS
            else "Fire burns leaf. Leaf drinks water. Water puts out fire.",
            41 if big and f < 3 * FPS else 34,
        )
        if frame.rate > 1.1:
            label(d, (540, 1554), f"» {FAST:g}×", 49, INK, "-Bold")
    return im
