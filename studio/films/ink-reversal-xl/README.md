# Ink Reversal XL

<img src="../../review/ink-reversal-xl.jpg" alt="Two teams riding the left wall while the paddle swings past" width="270" />

[Watch the extended match](../../review/ink-reversal-xl.mp4) · [Original 12-second cut](../ink-reversal/) · [Caption and seed](film.json)

Six pieces start in the same three teams. Fire burns leaf, leaf absorbs water and water puts out fire. A glancing tap makes the pieces bounce. A hard hit converts the losing piece. Pick a team at the start and check your choice again at 12.5 seconds.

| Setting | Original | XL |
| --- | ---: | ---: |
| Piece diameter | 102 px | 136 px |
| Hexagon radius | 461 px | 485 px |
| Minimum closing speed for a conversion | 0 px/s | 550 px/s |
| Team changes | 15 | 30 |
| Runtime | 12.00 s | 25.78 s |

## Change one rule

Keep seed 2186 in [film.json](film.json). Lower `XL.change_speed` in [physics.py](../ink-reversal/physics.py) to make gentle taps count. The solver measures the relative speed along the line between the two centres. The same six bodies keep moving after a change. Each contact counts once, so two touching pieces can ride a ledge together.

Follow the [studio setup](../../README.md#fire-water-leaf-under-gravity), then run these commands from the repository root.

```sh
python3 -m unittest studio.films.test_gravity
python3 studio/render.py ink-reversal-xl --workers 3 --output out/ink-remix.mp4
python3 studio/render.py --check ink-reversal-xl --output out/ink-remix.mp4
```

The [art](../ink-reversal/art.py) and [score](../ink-reversal/score.py) share the [timing](../ink-reversal/timing.py) of the recorded match. Five quiet rides accelerate to 2.5×. All 30 team changes play at normal speed. The score adds a lower plucked melody in the middle and lands a chord on the winning hit. The soundtrack and artwork are original.

<details>
<summary>Check the outcome of the reviewed cut</summary>

All three teams last through 21 seconds. At frame 750, water leads four to one to one. Leaf takes the final drop at frame 1,439. The result remains visible through frame 1,546.

</details>
