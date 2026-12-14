# Prism Gravity

Four flames, four drops and four leaves fall inside a rotating glass octagon. Gravity always pulls down. A moving wall can lift a piece and send it back through the group.

[Watch the film](../../review/prism-gravity.mp4) · [Caption and seed](film.json) · [Render setup](../../README.md#fire-water-leaf-under-gravity)

Run `python3 studio/render.py prism-gravity --low-memory` at the repository root. The renderer uses the Inter font installed by pnpm. The [emblems](tokens.py), [lighting](render.py) and [stereo score](sound.py) are generated from code. The taps follow the wall and piece contacts.

## Replay and remix

Change `seed` in the manifest to vary the starts, or change `SPD` in [motion.py](motion.py) to turn the chamber faster. Each simulation step lasts 1/120 second. Showing one step per frame at 60 fps plays the action at half speed. If a seed has no winner after 24 simulated seconds, try another.

<details>
<summary>Check the result for seed 70</summary>

The score is one flame, one drop and ten leaves at 6.1 seconds. There are 72 conversions. Frame 831 is the first frame with twelve drops. The complete cut runs for 981 frames.

</details>
