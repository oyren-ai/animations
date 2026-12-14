"""Original elemental silhouettes sculpted as miniature glass reliefs."""

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

COLORS = [(255, 102, 34), (48, 179, 255), (115, 237, 91)]
NAMES = ["Fire", "Water", "Leaf"]
SHAPES = [
    [
        (-0.14, -1.10),
        (0.08, -0.85, 0.70, -0.44, 0.35, -0.1),
        (0.52, -0.14, 0.64, -0.31, 0.65, -0.52),
        (0.92, 0.03, 1.03, 0.91, 0.02, 0.94),
        (-0.67, 0.97, -1.12, 0.36, -0.61, -0.45),
        (-0.61, -0.13, -0.43, -0.12, -0.43, -0.08),
        (-0.45, -0.55, -0.03, -0.57, -0.14, -1.10),
    ],
    [
        (0, -1.08),
        (0.24, -0.65, 0.78, -0.21, 0.78, 0.24),
        (0.78, 1.20, -0.78, 1.20, -0.78, 0.24),
        (-0.78, -0.21, -0.24, -0.65, 0, -1.08),
    ],
    [
        (0.84, -0.92),
        (0.61, -0.64, -1.05, -0.85, -0.70, 0.52),
        (-0.45, 1.08, 0.87, 1.0, 0.84, -0.92),
    ],
]


def curve(commands):
    p = complex(*commands[0])
    coords = [p]
    for segment in commands[1:]:
        a = complex(*segment[:2])
        b = complex(*segment[2:4])
        c = complex(*segment[4:])
        for t in np.linspace(0.05, 1, 20):
            coords.append(
                (1 - t) ** 3 * p
                + 3 * t * (1 - t) ** 2 * a
                + 3 * t * t * (1 - t) * b
                + t**3 * c
            )
        p = c
    return [(round(240 + p.real * 129), round(240 + p.imag * 129)) for p in coords]


def piece(kind):
    size = 480
    mask = Image.new("L", (size, size))
    d = ImageDraw.Draw(mask)
    d.polygon(curve(SHAPES[kind]), fill=255)
    if kind == 2:
        d.line([(132, 355), (243, 229)], 255, width=14)
    y, x = (np.mgrid[0:size, 0:size] - 240) / 129

    def blur(r):
        return np.asarray(mask.filter(ImageFilter.GaussianBlur(r)), dtype=float) / 255

    inside = blur(0.65)
    field = 0.18 * blur(6) + 0.36 * blur(26) + 0.46 * blur(69)
    dy, dx = np.gradient(field * 132)
    light = (dx * 0.59 + dy * 0.68 + 0.51) / np.sqrt(dx * dx + dy * dy + 1)
    rim = blur(7) - inside
    facets = 0.5 + 0.5 * np.cos(
        np.floor((x * 0.5 + y) * 5) + np.floor(6 * x - 4 * y) * 2
    )
    base = np.array([(245, 65, 3), (0, 137, 255), (66, 222, 36)][kind])
    ref = np.array([(255, 202, 63), (32, 228, 254), (191, 255, 47)][kind])
    color = base[None, None, :] * (0.59 + light * 0.44 + facets * 0.14)[:, :, None]
    color += (
        ref[None, None, :]
        * ((0.5 + 0.5 * np.sin(5 * field + 0.8 * y)) * 0.38 + 0.26 * (y + 0.4))[
            :, :, None
        ]
    )
    color += (
        160 * np.exp(-(((light - 0.98) / 0.073) ** 2))
        + 107 * np.exp(-(((light + 0.64) / 0.083) ** 2))
        + 0.72 * 255 * np.abs(rim)
    )[:, :, None]
    halo = blur(40)
    color = color * inside[:, :, None] + (1 - inside[:, :, None]) * base
    alpha = np.maximum(inside, 0.96 * halo)
    icon = Image.fromarray(
        np.uint8(
            np.clip(np.concatenate([color, 255 * alpha[:, :, None]], axis=2), 0, 255)
        )
    )
    g = ImageDraw.Draw(icon)
    if kind == 0:
        g.polygon(
            curve(
                [
                    (-0.04, -0.44),
                    (0.02, -0.08, 0.57, 0.22, 0.33, 0.59),
                    (0.09, 0.96, -0.59, 0.63, -0.36, 0.15),
                    (-0.28, 0.34, -0.05, 0.1, -0.04, -0.44),
                ]
            ),
            fill="#ffdf49",
        )
        g.polygon(
            curve(
                [
                    (0.01, 0.09),
                    (-0.04, 0.33, -0.33, 0.40, -0.12, 0.65),
                    (0.28, 0.93, 0.26, 0.32, 0.01, 0.09),
                ]
            ),
            fill="#fffac6",
        )
    if kind == 1:
        g.arc((164, 187, 314, 333), 76, 165, fill="#d6ffff", width=11)
        g.ellipse((196, 209, 221, 240), fill="#c8feff")
        g.ellipse((225, 193, 235, 203), fill="#e0ffff")
    if kind == 2:
        for a, b in [
            ((133, 353), (317, 162)),
            ((218, 265), (217, 198)),
            ((250, 232), (253, 186)),
            ((224, 263), (290, 263)),
            ((198, 291), (258, 294)),
        ]:
            g.line([a, b], fill="#0a742c", width=10)
            g.line(
                [(a[0] + 4, a[1] + 4), (b[0] + 3, b[1] + 4)], fill="#dbff77", width=5
            )
    return icon.resize((174, 174), Image.Resampling.LANCZOS)
