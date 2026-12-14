# Oyren animation studio

[Watch the cuts awaiting review](review/) · [Open the editable film sources](films/) · [Remix this repository in Oyren](https://oyren.ai/workspaces?product=development&repo=https://github.com/oyren-ai/animations)

## Fire, Water, Leaf under gravity

![A turning glass octagon, an ink hexagon with a red paddle and a swarm falling toward the left wall](review/gravity.jpg)

Pick a team before the first collision. Fire burns leaf, leaf absorbs water and water puts out fire. The losing piece changes sides. Each film starts with three equal teams and keeps the same number of pieces throughout.

| Watch | What to look for | Try a rematch |
| --- | --- | --- |
| [Prism Gravity](review/prism-gravity.mp4) · 16.35 s | Twelve glass pieces fall as the octagon turns. Pause at 6.1 seconds to see two teams down to a single piece each. | [Change the rotation speed](films/prism-gravity/) or [edit the seed](films/prism-gravity/film.json). |
| [Ink Reversal XL](review/ink-reversal-xl.mp4) · 25.78 s | Six larger pieces trade places in the lead. Only hard hits change teams. Pause halfway through to reconsider your pick. | [Change the impact threshold](films/ink-reversal-xl/) or [choose a seed](films/ink-reversal-xl/film.json). |
| [Ink Reversal](review/ink-reversal.mp4) · 12.00 s | A spinning hexagon lifts six pieces. A red paddle turns the other way. Two quiet stretches speed up to 2.5×. | [Change the spin](films/ink-reversal/) or [change the launch velocities](films/ink-reversal/film.json). |
| [Tilt Swarm](review/tilt-swarm.mp4) · 22.32 s | The bright edge pulls all 120 pieces toward a new wall. Slow motion follows the last survivor of a team. | [Keep the same start](films/tilt-swarm/) and [shorten the turn interval](films/tilt-swarm/film.json) to 3 seconds. |

### Render the gravity films

Use the [usual studio setup](#render-and-check-a-cut) with FFmpeg. Tilt Swarm supports both Remotion and the native renderer. Prism Gravity and both Ink Reversal cuts use Python for the picture and soundtrack. Install their [dependencies](films/requirements.txt) in a Python 3.10–3.12 environment. Prism Gravity uses the Inter files from pnpm. Ink Reversal uses DejaVu Serif regular and bold (`fonts-dejavu-core` on Ubuntu).

```sh
pnpm install --frozen-lockfile --ignore-scripts
python3 -m venv out/gravity-env
. out/gravity-env/bin/activate
python3 -m pip install -r studio/films/requirements.txt
python3 -m unittest studio.films.test_gravity
pnpm test gravity
for film in prism-gravity ink-reversal ink-reversal-xl tilt-swarm
do
  python3 studio/render.py "$film" --low-memory
  python3 studio/render.py --check "$film"
  python3 studio/render.py --caption "$film"
done
```

Each manifest supplies a replay seed and a caption. For the Python films, `--workers` controls the FFmpeg encoder thread count. Pass `--output out/remix.mp4` when experimenting to keep the reviewed cut intact.

## Three films to watch and remix

![Two swarm boards, three bouncing materials and a circular flag arena shown side by side](review/lineup.jpg)

Oyren’s Fire / Water / Leaf reel showed 3.3M views on the Instagram grid on 4 December 2026. It opens with a prediction, lets the counters move as pieces collide, and leaves the winner on screen. The films below test which of those devices can lead viewers into a project they can run. [Original reel and field notes](REFERENCES.md)

| Play the film | What changes on screen | Remix in Oyren |
| --- | --- | --- |
| [The gate experiment](review/gate-swarm.mp4) · `GateSwarm` | The same fire, leaf and water swarm runs twice. Only the lower board opens a gate. Can a few extra contacts change the winner? | Change `gateSeconds` in the [film manifest](films/gate-swarm/film.json), predict the outcome, and replay both boards. [Simulation](swarm/sim.ts) · [Open the gate experiment in Oyren][gate-project] |
| [Which ball clears the gate?](review/material-drop.mp4) · `MaterialDrop` | Rubber, putty and wood hit the floor from the same height. Their rebounds have to clear a 65 cm gate. | Change `GATE.height` or the illustrative material parameters in the [simulation](material/sim.ts). Predict which ball clears next time. [Film and caption](films/material-drop/film.json) · [Open the drop experiment in Oyren][drop-project] |
| [Flag wire cup](review/flag-wire-cup.mp4) · `FlagWireCup` | Japan, Brazil and France hit the rim to earn wires and cut each other’s lines. Which flag survives on its last wire? | Change the seed in the [film manifest](films/flag-wire-cup/film.json) and replay the same three flags. [Rosters](arena/matches.ts) · [Give the flags a rematch in Oyren][flag-project] |

[gate-project]: https://oyren.ai/workspaces?product=development&repo=https%3A%2F%2Fgithub.com%2Foyren-ai%2Fanimations&utm_source=github&utm_medium=referral&utm_campaign=animation_studio&utm_content=gate_swarm
[drop-project]: https://oyren.ai/workspaces?product=development&repo=https%3A%2F%2Fgithub.com%2Foyren-ai%2Fanimations&utm_source=github&utm_medium=referral&utm_campaign=animation_studio&utm_content=material_drop
[flag-project]: https://oyren.ai/workspaces?product=development&repo=https%3A%2F%2Fgithub.com%2Foyren-ai%2Fanimations&utm_source=github&utm_medium=referral&utm_campaign=animation_studio&utm_content=flag_wire_cup

### Alternate wire cups

Watch [Claude Code, Codex and Qwen Code](review/agent-wire-cup.mp4) or [Rust, Python and TypeScript](review/language-wire-cup.mp4) compete in the same Blender-made arena. The [coding-agent manifest](films/agent-wire-cup/film.json) and [language manifest](films/language-wire-cup/film.json) hold the seeds, hooks and captions. Both use the [wire simulation](../src/string-arena/sim.ts).

### Two pitches for the next shoot

- **The wheel that backs up.** A robotics student sees a motor turning backward in camera footage, even though its shaft encoder counts forward. The opening shot shows a red stripe ticking backward. Pull out to see the actual wheel and the camera view side by side. The wheel turns clockwise nine times per second. At ten frames per second, each shot catches the stripe one tenth of a turn behind its previous position. The viewer can change the capture rate to 9 Hz in Oyren and predict where the stripe will appear. The payoff is the moment the stripe freezes while the shaft keeps turning.
- **When will the gold teeth meet again?** A mechanical engineering student is trying to reproduce a click in a gearbox. Two marked teeth stamp a dot on a moving strip whenever they mesh. A 12:18 rig stamps every 36 tooth advances. Swap one gear for a 17-tooth gear and roll a fresh strip beside the first. The first rig keeps stamping until the second finally clicks at 204. The viewer can model 12:16 in Oyren and predict where its next dot lands.

## Pick a starting point

Use Remotion when a viewer should be able to change a rule and replay a simulated result, compare counters, or scrub music and events frame by frame. Use Blender when the explanation depends on a camera moving around an object, a mechanical stop engaging, or a change of perspective. Keep the rule in code or data so the same result can be checked under either camera.

| What you want the viewer to see | Start here |
| --- | --- |
| A line of code changes a visible outcome | [Code reels and their simulations](../src/code-reels/) |
| A wall shatters, a queue overflows, or two objects merge | [Physics set pieces](../src/setpieces/), [short-form hit simulations](../src/hits/), [Patate merges](../src/patate/) |
| A lead changes hands, or a crowd follows a local rule | [Comeback races](../src/comebacks/), [swarm contests](../src/swarm/) |
| A moving part makes an audible note | [MIDI instrument registry](../src/midi/compositions.tsx), [score sources](../midi/README.md), [music-driven machines](../src/music/), [GPU and audio-reactive scenes](../src/gpu-scenes/) |
| A recognizable outline emerges from mathematics | [Fourier maps](../src/country-maps/) |
| A constraint changes how balls or strings move | [Ball-drop simulation](../src/ball-drop/), [drop arenas](../src/drop-arenas/), [string arenas](../src/string-arena/), [pendulum wave](../src/pendulum-wave/) |
| The viewer sees exactly what they can do in Oyren | [Narrated repository showcase](../src/repo-showcase/), [film sources and briefs](films/) |

The [Remotion registry](../src/Root.tsx) defines the composition IDs accepted by the existing renderer. The [gallery](../README.md#the-compositions-grouped-in-remotion-studio) shows sample frames and individual remix ideas.

## Produce one film

1. **Find the question.** Name the intended viewer and the situation in which they encounter it. Watch the reference with the sound off. Record its URL, creator, observation date, visible metric and label, opening action, and payoff. A view count describes that reel. Write the reason you think the format might attract an Oyren user as a separate hypothesis.
2. **Write one rule and one payoff.** Put the hook into a first-frame action the viewer can follow. Show the rule operating once, introduce the condition that changes the outcome, then hold the result long enough to recognize it. For a research film, keep the paper, inputs and actual output. For a simulation, save the starting state, event rule and any seed. Another agent should be able to repeat the pivotal event.
3. **Make the product action concrete.** Pick one change the viewer can try in the shared project. A good end card might say “Open the maze in Oyren. Change the seed. Does A* still win?” Give the caption the project link and the parameter to change. Pick an outcome to measure if the film is published, such as project opens that lead to a first run. Report observed views, clicks and activations separately.
4. **Build picture and sound together.** Keep scene inputs, attribution and the caption with the film. Reserve the opening for the action and bring in labels when they answer a question. Keep speech and important text inside the safe area. Sync impacts or notes to visible events. For narration, annotate Oyren as “OY-ren” and listen back to its first mention. Use owned or licensed sound for cross-platform cuts. Use the repo’s [official wordmark and brand layer](../src/brand/OyrenBrand.tsx) and [Inter typography](../src/theme.ts). Put the CTA over a settled picture so the payoff is easy to see.
5. **Review the export.** Watch at phone size with sound off, then with sound on. Inspect the opening, the frame where the rule matters and the end card. Check the visible result against the trace or source data. Fully decode the exported audio and video. The [review folder](review/) is tracked for finished MP4s. Keep intermediate encodes in `out/` and the source and social caption under [films/](films/). Record publication links and outcomes when a cut is actually published.

### A short brief to copy into the next film

```text
Viewer and actual question
Reference link, date, observed metric and visual beat
Why this might attract an Oyren user
First action → rule → turning point → final image
Source data or seed, replay check, asset credits
Oyren action, editable parameter and destination
Social caption
```

## Render and check a cut

Run commands from the repository root using Python 3, Node 24 and pnpm 10. Use FFmpeg from your `PATH`, or set `FFMPEG_BIN` to its executable, for the low-memory renderer and export check. Oyren opens the repository on its default branch. While reviewing a draft, run `git fetch origin` and switch to the branch named on the pull request before rendering. Install dependencies on a fresh checkout, list the current film slugs, then rebuild one by name.

```sh
pnpm install --frozen-lockfile --ignore-scripts
python3 studio/render.py --list
python3 studio/render.py flag-wire-cup --low-memory
python3 studio/render.py --check flag-wire-cup
python3 studio/render.py --caption flag-wire-cup
```

The low-memory path uses a single browser-free renderer and one encoding thread. For a Remotion render, omit `--low-memory`; `--workers 4` enables four frame renderers on a machine with spare memory. Use `--output out/rematch.mp4` to keep an experiment separate from the reviewed cut. The check command fully decodes the exported picture and sound. The caption command prints the social copy and its Instagram campaign link. The gallery’s Oyren links use a separate GitHub referral tag.

For a new wire cup, copy an existing directory under `studio/films/`. Set `slug` to the new directory name and choose a unique PascalCase `id`. Set `kind` to the roster you want, then edit `seed`, `title`, `hook`, `remix` and `caption`. Import the new manifest in [wire-cups.ts](wire-cups.ts) and append it to `films` so the [Remotion registry](../src/Root.tsx) can render it. Confirm the slug appears in `python3 studio/render.py --list`, then render it. For an alternate encode, run `pnpm render:fast AgentWireCup out/agent-test.mp4`.

For a new format, follow the [material drop](material/) example. Keep the rule and measured events in `sim.ts`, draw their state at a given frame, and score the same events for sound. Add the composition to [Root.tsx](../src/Root.tsx) and its assets to [generate-assets.ts](../scripts/generate-assets.ts) so selective and full renders work. Add a test for the claim the viewer sees, such as the clearance at a gate. The folder under `studio/films/` supplies the CLI with the slug, ID and shareable caption.

The arena uses a [procedural Blender source](arena/art/build_bezel.py) and [rendered plate](arena/art/bezel.png). Editing a lineup reuses that plate. After an art change, rebuild it with Blender 5.2 LTS and the command below. The optional flag writes an editable scene to `out/blender/wire-arena.blend`.

```sh
blender -b --factory-startup --python-exit-code 1 --python "$PWD/studio/arena/art/build_bezel.py" -- --save-blend
```

The square plate is 1024 × 1024. Its center is (512, 512) and the inner metal rim has a radius of 0.43 times the plate width. Map the simulated boundary to that radius when placing the plate in a portrait frame. The original bezel model script and plate are available under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/).

For an existing Remotion composition, use Node 24 and pnpm 10. Its individual fast-render command generates the audio assets for that composition. This example also samples the midpoint so you can inspect the maze, labels and code on screen.

```sh
pnpm install --frozen-lockfile --ignore-scripts
pnpm render:fast AlgoRaceMaze out/algo-race-maze.mp4
pnpm exec remotion still src/index.ts AlgoRaceMaze out/maze-check.jpg --frame=600 --scale=0.5
pnpm typecheck
pnpm test code-reels
```

Run `pnpm test` after edits affecting shared rendering, timing or branding. See the [short-form timing examples](../docs/TIKTOK-IG-HITS.md) and [audio and safe-area specifications](../docs/VIDEO-AUDIO-STACK.md) when adapting an existing animation family.
