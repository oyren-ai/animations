"""Render a catalogued film through the same entry point as Remotion Studio."""
import argparse
import json
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path
from urllib.parse import urlencode

STUDIO = Path(__file__).resolve().parent
ROOT = STUDIO.parent


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    modes = parser.add_mutually_exclusive_group(required=True)
    modes.add_argument('slug', nargs='?', help='Film directory from --list')
    modes.add_argument('--list', action='store_true', help='List available films')
    modes.add_argument('--caption', metavar='SLUG', help='Print the social caption and attributed Oyren launch link')
    parser.add_argument('--output', type=Path, help='Override studio/review/<slug>.mp4')
    parser.add_argument('--workers', type=int, help='Number of parallel frame renderers')
    args = parser.parse_args()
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
    if args.slug not in films:
        parser.error('Unknown film. Run --list for available names.')
    if not shutil.which('pnpm'):
        sys.exit('Install Node 24 and pnpm, then run pnpm install --frozen-lockfile.')
    target = (args.output or STUDIO / 'review' / (args.slug + '.mp4')).resolve()
    target.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix='.render-', dir=target.parent) as temp:
        movie = Path(temp) / target.name
        command = ['pnpm', 'render:fast', films[args.slug]['id'], str(movie)]
        if args.workers:
            command.append(f'--concurrency={args.workers}')
        subprocess.run(command, cwd=ROOT, check=True)
        if not movie.is_file() or movie.stat().st_size == 0:
            sys.exit('Remotion returned without a movie.')
        movie.replace(target)
    print(target)


if __name__ == '__main__':
    main()
