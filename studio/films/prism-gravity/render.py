"""Render a kinetic glass sculpture with an impact-driven stereo score."""

from argparse import ArgumentParser
from functools import lru_cache
from io import BytesIO
from math import cos, pi, tau
from pathlib import Path
from tempfile import TemporaryDirectory

import numpy as np
from fontTools.ttLib import TTFont
from PIL import Image, ImageDraw, ImageFont

from ..portrait import ROOT, encode, logo, xy
from .motion import FPS, SPD, R, simulate, u
from .tokens import COLORS, NAMES, piece

C = 540 + 864j
WHITE = (246, 250, 253)


def line(d, ps, c, w=1):
    d.line([xy(z) for z in ps], fill=c, width=w)


def mix(a, b, v):
    return tuple(round(x + (y - x) * v) for x, y in zip(a, b))


def place(img, z, s):
    img.paste(s, xy(z - complex(s.width, s.height) / 2), s)


@lru_cache
def typeface():
    f = TTFont(
        ROOT
        / "node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2"
    )
    stream = BytesIO()
    f.flavor = None
    f.save(stream)
    return stream.getvalue()


@lru_cache
def font(size, weight):
    face = ImageFont.truetype(BytesIO(typeface()), size)
    face.set_variation_by_axes([weight])
    return face


def text(d, x, y, msg, size, weight=600, col=WHITE):
    d.text((x, y), msg, fill=col, font=font(size, weight), anchor="mm")


def stage():
    y, x = np.ogrid[:1920, :1080]
    dist = np.hypot(y - 864, x - 540)
    glow = np.exp(-((dist / 550) ** 2))
    light = np.exp(-(((dist - 448) / 60) ** 2))
    aurora = np.exp(-(((x - 55) / 360) ** 2) - ((y - 510) / 620) ** 2)
    rng = np.random.default_rng(301)
    grain = rng.normal(0, 1, (1920, 1080))
    data = np.stack(
        [
            base + a * glow + b * light + k * aurora + grain
            for base, a, b, k in [(4, 8, 7, 6), (8, 18, 21, 13), (19, 35, 34, 16)]
        ],
        axis=2,
    )
    img = Image.fromarray(np.uint8(np.clip(data, 0, 255)))
    d = ImageDraw.Draw(img)
    for i in range(700):
        p = C + u(rng.random() * tau) * rng.uniform(70, 750)
        size = rng.uniform(0.5, 2.2)
        d.ellipse(
            [xy(p - size * (1 + 1j)), xy(p + size * (1 + 1j))],
            fill=mix((22, 35, 46), (169, 209, 255), rng.random() ** 4 * 0.58),
        )
    place(img, 540 + 133j, logo())
    for i, col in enumerate(COLORS):
        x = 242 + i * 298
        text(d, x + 30, 1449, NAMES[i], 44, 630, col)
        if i > 0:
            line(d, [x - 149 + 1429j, x - 149 + 1552j], (47, 60, 80), 2)
    text(d, 540, 1676, "oyren.ai", 34, 530, (175, 195, 209))
    return img


def chamber(d, t):
    """Specular highlights change as each polished bevel turns past fixed lights."""
    a = t * SPD
    lights = (109, 234, 254), (194, 181, 255), (118, 146, 229)
    for j in range(8):
        q = a + j * pi / 4 - pi / 8
        z = u(q)
        w = u(q + pi / 4)

        def band(r, s, z=z, w=w):
            return [C + z * r, C + w * r, C + w * s, C + z * s]

        def facet(ps, color):
            d.polygon([xy(p) for p in ps], fill=color)

        strength = 0.5 + 0.49 * cos(3 * q - 0.6)
        cold = mix(lights[0], lights[1], 0.5 + 0.5 * cos(2 * q + 0.12))
        facet(band(R, R + 32), mix((13, 34, 66), cold, 0.08 + 0.17 * strength))
        facet(
            [C + R * z, C + R * w, C + (R + 11) * w],
            mix((9, 40, 61), cold, 0.12 + 0.46 * strength),
        )
        facet(
            [C + (R + 11) * z, C + (R + 11) * w, C + (R + 28) * z],
            mix((15, 33, 64), cold, 0.09 + 0.35 * (1 - strength)),
        )
        for r, width, power in [
            (R, 4, 0.75),
            (R + 9, 2, 0.37),
            (R + 26, 2, 0.64),
            (R + 33, 2, 0.45),
        ]:
            line(
                d,
                [C + z * r, C + w * r],
                mix((49, 76, 119), cold, power * (0.27 + 0.73 * strength)),
                width,
            )
        p = C + z * (R + 15)
        facet(
            [p - 13 * z, p - 9j * z, p + 15 * z, p + 11j * z],
            mix(cold, WHITE, strength),
        )
        facet([p - 13 * z, p - 9j * z, p + 15 * z], (34, 79, 136))
        # Sliding glint across each edge
        for k in range(-3, 4):
            phase = (q * 1.3 / pi) % 1 + k * 0.017
            if 0.02 < phase < 0.98:
                b = C + R * (z * (1 - phase) + w * phase)
                line(
                    d, [b, b + R * (w - z) * 0.018], mix(cold, WHITE, 1 - abs(k) / 4), 3
                )


def build(seed, preview):
    frames, changes, hits, end = simulate(seed)
    if end is None:
        raise ValueError("No winner within 24 simulated seconds. Choose another seed.")
    # One display frame per simulation step, so collisions play at half speed.
    last = round(end * 120)
    n = last + 151
    champ = changes[-1][3]
    print(
        "Seed",
        seed,
        "frames",
        n,
        "champion",
        NAMES[champ],
        "last change",
        end * 2,
        flush=True,
    )
    bg = stage()
    pieces = [piece(i) for i in range(3)]
    small = [p.resize((106, 106), Image.Resampling.LANCZOS) for p in pieces]
    for i, p in enumerate(small):
        place(bg, complex(242 + i * 298 - 67, 1448), p)

    def draw(f):
        t = f / 120
        img = bg.copy()
        d = ImageDraw.Draw(img)
        pos, team = frames[f]
        if f <= last:
            text(d, 540, 246, "Who wins?", 114, 790)
            text(
                d,
                540,
                367,
                "Fire burns leaf. Leaf drinks water. Water douses fire.",
                34,
                520,
                (212, 224, 243),
            )
        else:
            text(d, 540, 246, NAMES[champ] + " wins!", 112, 790, COLORS[champ])
            text(d, 540, 367, "Change the seed in Oyren to play again.", 37, 550)
        chamber(d, t)
        for j, (event, idx, where, k, counts) in enumerate(changes):
            age = (t - event) * 2
            if not 0 <= age < 0.45:
                continue
            power = (1 - age / 0.45) ** 1.15
            c = COLORS[k]
            p = C + where
            for a in range(18):
                ray = u(a * 2.4 + j)
                start = p + ray * (12 + age * (155 + (a * 65) % 245)) + 230j * age**2
                col = mix((19, 38, 60), mix(c, WHITE, (a % 5) / 5), power**0.45)
                line(d, [start, start + ray * 21 * power], col, 1 + round(5 * power))
            radius = 10 + age * 239
            d.ellipse(
                [xy(p - radius * (1 + 1j)), xy(p + radius * (1 + 1j))],
                outline=mix((17, 31, 54), c, power),
                width=2,
            )
        for i, p in enumerate(pos):
            place(img, C + p, pieces[team[i]])
        x = 134
        for i, k in enumerate(COLORS):
            count = team.count(i)
            text(
                d,
                242 + i * 298,
                1539,
                str(count),
                76,
                640,
                k if count else (76, 86, 105),
            )
            if count:
                length = round(812 * count / 12)
                d.rounded_rectangle((x, 1380, x + length - 4, 1392), radius=6, fill=k)
                x += length
        return img

    if preview:
        grid = Image.new("RGB", (1440, 640))
        for j, f in enumerate((0, last // 3, last - 107, last + 65)):
            im = draw(f)
            if j == 0:
                im.save("prism-preview.jpg", quality=94, subsampling=0)
            grid.paste(im.resize((360, 640), Image.Resampling.LANCZOS), (360 * j, 0))
        grid.save("review.jpg", quality=94)
    return draw, n, changes, hits


if __name__ == "__main__":
    parser = ArgumentParser()
    parser.add_argument("--seed", type=int, default=70)
    parser.add_argument("--preview", action="store_true")
    parser.add_argument("--output", type=Path, default=Path("prism-gravity.mp4"))
    args = parser.parse_args()
    draw, n, changes, hits = build(args.seed, args.preview)
    if not args.preview:
        from .sound import score

        with TemporaryDirectory() as tmp:
            audio = Path(tmp) / "glass.wav"
            score(audio, n / FPS, changes, hits)
            encode(args.output, audio, FPS, n, draw)
