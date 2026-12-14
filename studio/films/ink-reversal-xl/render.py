"""Run the larger drum with the same physics, art and score as Ink Reversal."""

import argparse
from importlib import import_module
from pathlib import Path

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--seed", type=int, default=2186)
    parser.add_argument("--output", type=Path, default=Path("ink-reversal-xl.mp4"))
    args = parser.parse_args()
    ink = import_module("..ink-reversal.render", __package__)
    ink.render(args.output, args.seed, extended=True)
