# Ink Reversal

Six pieces start above a red paddle. Three scoops on the rotating hexagon lift the pieces until they roll off. The paddle turns the other way, so the same drop can land a piece in a different pocket on each revolution. Gravity always points down.

[Watch the 12-second cut](../../review/ink-reversal.mp4) · [Caption and seed](film.json) · [Render setup](../../README.md#fire-water-leaf-under-gravity)

## Replay and remix

Run `python3 studio/render.py ink-reversal --low-memory` at the repository root. Change `DRUM` or `ROTOR` in [physics.py](physics.py) to alter the spin in radians per second. The two speeds have opposite signs. For a different opening, change `seed` in the manifest. Save an experiment with `--output out/ink-remix.mp4`.

The solver advances 240 times a second. Each impact uses the motion of the surface at the point of contact. Pieces lose energy on each bounce, roll under friction and can gain speed from the moving scoops or paddle. Two pieces resting against each other count as one encounter until they separate. The gold dots on each piece show its rotation. The faces of the pieces stay readable.

[Timing](timing.py) speeds up quiet stretches of at least 0.57 seconds. It protects the opening, fast falls, hard paddle hits, every team change and the ending. Set `FAST` to 1 to watch the whole match in real time. The [painted frame](art.py) and [soundtrack](score.py) use the same timing, so the plucks and taps follow the contacts.

<details>
<summary>Check the result for seed 200</summary>

The edit reaches 2.5× twice. All 15 conversions play at normal speed. Leaf takes the last drop on frame 612 at 10.20 seconds and holds the result through frame 719. Run `python3 -m unittest studio.films.test_gravity` to check the fall, clearances, timing and scores.

</details>
