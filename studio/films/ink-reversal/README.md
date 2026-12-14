# Ink Reversal

Six flames, six drops and six leaves begin inside a brush circle. Watch the flecks of ink when gravity reverses at 5.5 seconds.

[Watch the film](../../review/ink-reversal.mp4) · [Caption and seed](film.json) · [Render setup](../../README.md#fire-water-leaf-under-gravity)

Run `python3 studio/render.py ink-reversal --low-memory` at the repository root. The paper grain, mountains, circle and emblems come from [art.py](art.py). The [score](score.py) uses the recorded contacts to place wooden taps, drops and bells in stereo. It accents the gravity flip with a low drum.

## Replay and remix

Change `FLIP` in [physics.py](physics.py) to move the reversal, or `G` to change its strength. The same reversal time drives the physics, drifting flecks, labels and music. Change `seed` in the manifest for new launch velocities. The solver advances two steps per frame. Choose a different seed if a run has no winner within 19 seconds.

<details>
<summary>Check the result for seed 23</summary>

At the reversal there are two flames, eight drops and eight leaves. Frame 846 is the first frame with eighteen leaves. The complete cut runs for 955 frames.

</details>
