"""Render an Oyren studio film from its manifest and source physics."""
import argparse
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path
from urllib.parse import urlencode

STUDIO = Path(__file__).resolve().parent
ROOT = STUDIO.parent
# Manifests can select a renderer, but only these films ship Python entry points.
PYTHON_FILMS = {'prism-gravity', 'ink-reversal', 'ink-reversal-xl'}


def check_movie(movie):
    ffmpeg = os.environ.get('FFMPEG_BIN') or shutil.which('ffmpeg')
    if not ffmpeg:
        sys.exit('Set FFMPEG_BIN or install FFmpeg to check the full export.')
    command = [
        ffmpeg, '-nostdin', '-hide_banner', '-xerror', '-threads', '1',
        '-i', str(movie), '-map', '0:v:0', '-map', '0:a:0', '-filter_threads',
        '1', '-af', 'volumedetect', '-nostats', '-progress', 'pipe:1', '-f', 'null', '-',
    ]
    run = subprocess.run(command, capture_output=True, text=True)
    if run.returncode:
        sys.exit(run.stderr[-1400:])
    video = next((line for line in run.stderr.splitlines() if 'Video: h264' in line), '')
    required = ('1080x1920', 'yuv420p', '60 fps')
    if any(value not in video for value in required) or 'Audio: aac' not in run.stderr:
        sys.exit('Expected a portrait 1080 × 1920 H.264 60 fps film with AAC audio.')
    peaks = re.findall(r'max_volume: ([-.0-9]+) dB', run.stderr)
    frames = re.findall(r'^frame=(\d+)$', run.stdout, re.MULTILINE)
    if not frames or int(frames[-1]) < 2 or not peaks or float(peaks[-1]) < -45:
        sys.exit('Export is missing a usable picture or soundtrack.')
    print(f'{movie.name}: {frames[-1]} frames, 1080 × 1920 at 60 fps, audio peak {peaks[-1]} dBFS')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    modes = parser.add_mutually_exclusive_group(required=True)
    modes.add_argument('slug', nargs='?', help='Film directory from --list')
    modes.add_argument('--list', action='store_true', help='List available films')
    modes.add_argument('--check', metavar='SLUG', help='Decode and check a finished export')
    modes.add_argument('--caption', metavar='SLUG', help='Print the social caption and attributed Oyren launch link')
    parser.add_argument('--output', type=Path, help='Override studio/review/<slug>.mp4')
    parser.add_argument('--workers', type=int, help='Remotion frame workers or Python render threads')
    parser.add_argument('--low-memory', action='store_true', help='Use one browser-free renderer and one encoding thread')
    args = parser.parse_args()
    if args.low_memory and args.workers:
        parser.error('--low-memory renders one frame at a time; omit --workers.')
    if args.workers is not None and args.workers < 1:
        parser.error('--workers must be positive.')
    films = {}
    for manifest in sorted((STUDIO / 'films').glob('*/film.json')):
        info = json.loads(manifest.read_text())
        if info['slug'] != manifest.parent.name:
            parser.error(f'Slug and directory differ in {manifest}')
        films[info['slug']] = info
    if args.list:
        for name, info in films.items():
            detail = f"seed {info['seed']}" if info.get('seed') is not None else 'fixed model'
            print(f"{name:21} {info['id']:17} {detail}")
        return
    if args.caption:
        if args.caption not in films:
            parser.error('Unknown film. Run --list for available names.')
        link = 'https://oyren.ai/workspaces?' + urlencode({
            'product': 'development',
            'repo': 'https://github.com/oyren-ai/animations',
            'utm_source': 'instagram', 'utm_medium': 'organic_social',
            'utm_campaign': 'animation_studio', 'utm_content': args.caption.replace('-', '_'),
        })
        print(films[args.caption]['caption'], link, sep='\n\n')
        return
    if args.check:
        if args.check not in films:
            parser.error('Unknown film. Run --list for available names.')
        check_movie(args.output or STUDIO / 'review' / (args.check + '.mp4'))
        return
    if args.slug not in films:
        parser.error('Unknown film. Run --list for available names.')
    film = films[args.slug]
    python_film = film.get('renderer') == 'python'
    env = None
    if python_film:
        if args.slug not in PYTHON_FILMS:
            parser.error(f'No registered Python renderer for {args.slug}.')
        if type(film.get('seed')) is not int:
            parser.error(f'{args.slug} needs an integer seed.')
        if not (STUDIO / 'films' / args.slug / 'render.py').is_file():
            parser.error(f'Missing render.py for {args.slug}.')
        if args.low_memory or args.workers:
            env = dict(os.environ, OYREN_RENDER_THREADS=str(args.workers or 1))
    elif not shutil.which('pnpm'):
        sys.exit('Install Node 24 and pnpm, then run pnpm install --frozen-lockfile.')
    target = (args.output or STUDIO / 'review' / (args.slug + '.mp4')).resolve()
    target.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix='.render-', dir=target.parent) as temp:
        movie = Path(temp) / target.name
        if python_film:
            command = [sys.executable, '-m', f'studio.films.{args.slug}.render',
                       '--output', str(movie), '--seed', str(film['seed'])]
        elif args.low_memory:
            command = ['node', '--import', 'tsx', 'studio/native/render.ts', args.slug, str(movie)]
        else:
            command = ['pnpm', 'render:fast', film['id'], str(movie)]
            if args.workers:
                command.append(f'--concurrency={args.workers}')
        subprocess.run(command, cwd=ROOT, env=env, check=True)
        if not movie.is_file() or movie.stat().st_size == 0:
            sys.exit('The renderer returned without a movie.')
        movie.replace(target)
    print(target)


if __name__ == '__main__':
    main()
