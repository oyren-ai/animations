"""Shared Oyren wordmark and streaming MP4 writer for vertical Python films."""

import os
import subprocess
from pathlib import Path
from xml.etree import ElementTree

import numpy as np
from fontTools.pens.recordingPen import RecordingPen
from fontTools.svgLib.path import parse_path
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[2]


def xy(z):
    return round(z.real), round(z.imag)


def logo(ink=None):
    img = Image.new("RGBA", (1200, 136))
    d = ImageDraw.Draw(img)
    doc = ElementTree.parse(ROOT / "docs/oyren-button.svg")
    for path in doc.findall(".//{*}path"):
        pen = RecordingPen()
        parse_path(path.attrib["d"], pen)
        color = ink or path.attrib["fill"]
        for cmd, args in pen.value:
            if cmd == "moveTo":
                pts = [complex(*args[0])]
            if cmd == "lineTo":
                pts.append(complex(*args[0]))
            if cmd == "curveTo":
                p = pts[-1]
                a, b, c = [complex(*v) for v in args]
                for t in np.linspace(0.05, 1, 20):
                    pts.append(
                        (1 - t) ** 3 * p
                        + 3 * t * (1 - t) ** 2 * a
                        + 3 * t * t * (1 - t) * b
                        + t**3 * c
                    )
            if cmd == "closePath":
                d.polygon([xy(q * 2) for q in pts], fill=color)
                color = (0, 0, 0, 0)
    return img.resize((315, 36), Image.Resampling.LANCZOS)


def encode(output, audio, fps, count, draw):
    """Write one full-resolution RGB frame at a time and mux its stereo score."""
    output.parent.mkdir(parents=True, exist_ok=True)
    # fmt: off
    cmd = [
        os.environ.get("FFMPEG_BIN") or "ffmpeg", "-nostdin", "-hide_banner", "-loglevel", "error", "-y",
        "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", "1080x1920", "-r", str(fps), "-i", "pipe:0",
        "-i", str(audio), "-map", "0:v", "-map", "1:a", "-filter_threads", "1",
        "-vf", "scale=out_color_matrix=bt709,setsar=1", "-colorspace", "bt709",
        "-color_primaries", "bt709", "-color_trc", "bt709", "-c:v", "libx264",
        "-threads", os.getenv("OYREN_RENDER_THREADS", "2"), "-preset", "veryfast",
        "-crf", "16", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "192k",
        "-ar", "48000", "-movflags", "+faststart", str(output),
    ]
    # fmt: on
    with subprocess.Popen(cmd, stdin=subprocess.PIPE) as process:
        for f in range(count):
            process.stdin.write(draw(f).tobytes())
            if f % 180 == 0:
                print(f"{f}/{count}", flush=True)
        process.stdin.close()
        if process.wait() != 0:
            raise RuntimeError("Encoder failed")
