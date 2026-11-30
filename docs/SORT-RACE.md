# SortRace: which sorting algorithm puts the Mona Lisa back together first?

Composition `SortRaceMonaLisa` (folder **Originals**), 1080 × 1920, **30 fps**, about 34 s including the 3 s
repository end card. Source: `src/sort-race/`.

## What happens

- The Mona Lisa is cut into **150 vertical strips** (2 px each, 300 × 447 px per panel) and shuffled once with
  Fisher–Yates driven by the shared `mulberry32` PRNG (seed **1201**). All six panels start from the same shuffle.
- Six textbook algorithms sort their own copy and record every comparison, swap and write
  (`src/sort-race/algorithms.ts`): bubble sort (early exit), insertion sort (adjacent exchanges), selection sort,
  top-down merge sort (auxiliary buffer, writes back), quicksort (Lomuto partition, last-element pivot) and
  heapsort (bottom-up heap build, sift-down).
- **Common budget:** in the live segment every unfinished algorithm gets the same **4 comparisons per frame**; the
  swaps or writes a comparison triggers happen in the same frame. The live segment ends 1.5 s after half the field
  has finished; then the budget is multiplied by an integer factor derived from the real remaining work (×13 for
  seed 1201) and the screen says **SPED UP ×13**.
- Counters under each panel are the running totals of the recorded operations. Because every algorithm spends
  comparisons at the same rate, finishing order is exactly comparison-count order; the final card shows those counts.
- Sound: each swap/write plays a short tone whose pitch comes from the strip's value (3-octave A-major pentatonic
  ladder). At most 3 tones per panel per frame are voiced; when a frame has more real swaps, the voiced ones are
  evenly sampled from them. A finished panel plays an ascending sweep plus a bell for its place.

## Why these six

Everyone has heard of bubble sort, and the field splits into two tiers that make a readable race: three
O(n log n) algorithms (merge, quick, heap) that finish in the live segment, and three O(n²) ones (insertion,
bubble, selection) that need the sped-up finish. Within each tier the result is not obvious: quicksort is often
assumed fastest but merge sort needs fewer comparisons here, and bubble and selection sort finish within a frame
of each other (photo finish), although selection sort makes about 40 times fewer swaps.

Real counts for seed 1201, n = 150:

| Place | Algorithm | Comparisons | Swaps / writes |
| ---: | --- | ---: | ---: |
| 1 | Merge sort | 896 | 1,094 writes |
| 2 | Quicksort | 1,198 | 433 swaps |
| 3 | Heapsort | 1,708 | 949 swaps |
| 4 | Insertion sort | 5,934 | 5,789 swaps |
| 5 | Bubble sort | 11,097 | 5,789 swaps |
| 6 | Selection sort | 11,175 | 143 swaps |

(Bubble and insertion sort both make exactly one swap per inversion of the shuffle: 5,789. Selection sort always
makes n(n−1)/2 = 11,175 comparisons. The unit tests check both identities.)

## Image source and licence

- File: `public/images/mona-lisa-600.jpg`, a 600 × 894 px downscale (Lanczos) of the Wikimedia Commons 960 px
  thumbnail.
- File page: https://commons.wikimedia.org/wiki/File:Mona_Lisa,_by_Leonardo_da_Vinci,_from_C2RMF_retouched.jpg
- Work: *Mona Lisa*, Leonardo da Vinci (1452–1519); photograph from C2RMF, cropped and relevelled.
- Licence: **public domain** (Commons: "Public domain", the work's author died more than 100 years ago; faithful
  reproduction of a two-dimensional public-domain work).

## Render

```sh
pnpm render:fast SortRaceMonaLisa out/sort-race.mp4
```
