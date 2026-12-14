# Tilt Swarm

The arrow and the bright edge show which wall pulls the 120 pieces. Watch for a ring around the last piece of any team. The action slows to one third speed for a close look at a late comeback.

[Watch the film](../../review/tilt-swarm.mp4) · [Caption and timing](film.json) · [Render setup](../../README.md#fire-water-leaf-under-gravity)

Run `python3 studio/render.py tilt-swarm --low-memory` at the repository root. To scrub the Remotion composition, run `pnpm codespace TiltSwarm` in Oyren. The [simulation](../../gravity/sim.ts) records each conversion and the [score](../../gravity/score.ts) plays selected contacts in stereo. The [painter](../../gravity/paint.ts) uses the original [Oyren swarm artwork](../../../src/swarm/sprites.ts).

## Replay and remix

Keep `seed` at 128. Change `turnSeconds` from 3.2 to 3 in [film.json](film.json). The initial positions and velocities stay the same. Render with `--output out/tilt-remix.mp4` to compare both runs. The simulation stops after 40 seconds if two or more teams remain.

<details>
<summary>Check the two outcomes</summary>

At 3.2 seconds per turn there is one flame against four drops and 115 leaves at simulation frame 830. Fire takes the last leaf at frame 948. Slow motion adds 98 frames before the result, and the full film runs for 1,339 frames. At 3 seconds per turn, Leaf wins at simulation frame 534.

</details>
