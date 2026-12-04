# Oyren animation studio

[Watch the cuts awaiting review](review/) · [Open the editable film sources](films/) · [Remix this repository in Oyren](https://oyren.ai/workspaces?product=development&repo=https://github.com/oyren-ai/animations)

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

The [coding-agent edition](films/agent-wire-cup/film.json) (`AgentWireCup`) and [programming-language edition](films/language-wire-cup/film.json) (`LanguageWireCup`) use the same [wire simulation](../src/string-arena/sim.ts) and Blender-made arena. Each film manifest picks its roster and seed and carries its hook, remix prompt and social caption. Render either edition with its directory slug.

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

Run commands from the repository root using Python 3, Node 24 and pnpm 10. When reviewing a pull request, use its branch in the workspace. Install dependencies on a fresh checkout, list the current film slugs, then rebuild one by name.

```sh
pnpm install --frozen-lockfile --ignore-scripts
python3 studio/render.py --list
python3 studio/render.py flag-wire-cup
python3 studio/render.py --caption flag-wire-cup
```

The caption command prints the social copy and a film-specific Instagram campaign link. The gallery’s Oyren links use a separate GitHub referral tag. To speed up a render on a machine with spare memory, append `--workers 4`. To keep an experiment separate from the reviewed cut, append `--output out/rematch.mp4`.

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
