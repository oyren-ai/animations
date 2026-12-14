"""Render the original print in an isolated working directory."""

import argparse
import tempfile
from pathlib import Path

from ..portrait import encode
from .art import base, draw
from .physics import CLASSIC, FPS, SEED, XL, simulate
from .score import soundtrack
from .timing import edit


def render(output, seed, extended=False):
    drum = XL if extended else CLASSIC
    history, hits, finish = simulate(seed, drum)
    if finish is None:
        raise ValueError(
            f"This seed has no winner in {drum.limit} seconds. Try a different seed."
        )
    history, hits, finish = edit(history, hits, finish)
    layer = base(drum)
    with tempfile.TemporaryDirectory() as work:
        audio = Path(work) / "score.wav"
        soundtrack(audio, hits, len(history) / FPS, finish / FPS, extended=extended)

        def frame(index):
            return draw(layer, index, history[index], hits, finish, drum)

        encode(output, audio, FPS, len(history), frame)
    print(f"{output} completed with {len(history)} frames in the timeline.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, default=Path("ink-reversal.mp4"))
    parser.add_argument("--seed", type=int, default=SEED)
    args = parser.parse_args()
    render(args.output, args.seed)
