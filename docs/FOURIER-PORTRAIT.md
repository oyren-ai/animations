# FourierPortraitVanGogh: "300 spinning circles. guess what they draw."

Composition `FourierPortraitVanGogh` (folder **Originals**), 1080 × 1920, **30 fps**, **38.0 s** (1,140 frames, including the 3 s repository end card). Source: `src/fourier-portrait/`.

## What happens

1. **Automated offline contour extraction (`scripts/extract-portrait-path.py`):**
   - Reads `public/images/van-gogh-self-portrait-1889.jpg`, downscales to a 260 × 316 working canvas, and applies a bilateral filter (Tomasi & Manduchi 1998) to smooth low-contrast background brushwork while preserving crisp portrait boundaries.
   - Extracts edges via luminance + RGB Sobel gradients with exact non-maximum suppression and Canny hysteresis, combined with a Difference-of-Gaussians dark-ridge pass for interior facial features (eyes, brow, nose, mustache, beard, shirt collar, jacket lapels).
   - Thins to a 1-pixel graph (3×3 morphological close + Zhang–Suen thinning), prunes short hair spurs and isolated speckles, links contour components with Prim's Minimum Spanning Tree at exact closest pixels (1.31% bridge length), augments odd-degree vertices along shortest graph paths (Chinese Postman), and extracts one continuous closed loop via Hierholzer's Eulerian circuit starting at the crown of the head.
   - Resamples uniformly by arc length to **2,048 points** in `src/fourier-portrait/portraitPath.ts`. Nothing is traced by hand.

2. **Real complex Discrete Fourier Transform (`src/fourier-portrait/dft.ts`):**
   - Projects the 2,048 points into an isotropic complex plane (`x ∈ [0, aspect]`, `y ∈ [0, 1]`) so every epicycle is a true Euclidean circle when scaled to screen pixels.
   - Computes exact complex DFT modes `c_k` for `k ∈ {-150, …, -1, +1, …, +150}` (300 rotating circles) plus DC center `c_0`, sorted descending by amplitude `|c_k|`.
   - Live match percentages on screen come directly from Parseval's identity `(1 - relRMSE) × 100%` (verified against direct sample-by-sample reconstruction in unit tests).

3. **Progressive sharpening and reveal (`src/fourier-portrait/sim.ts`, `paint.ts`):**
   - **0.0–4.0 s:** 5 spinning circles trace a mysterious abstract loop.
   - **4.0–9.0 s:** 20 circles bloom onto the chain and outline a silhouette.
   - **9.0–15.0 s:** 75 circles sharpen the head, brow, beard, and coat.
   - **15.0–26.0 s:** All 300 circles trace every facial feature to 98.7% outline fidelity.
   - **26.0–35.0 s:** The completed 300-circle drawing glides left while the original 1889 painting slides in beside it, followed by a brief 1:1 alignment shimmer and provenance card.
   - **35.0–38.0 s:** Shared 3-second Oyren repository end card.

4. **Sound (`src/fourier-portrait/audio.ts`):**
   - Calm generated 48 kHz stereo tones driven by the live epicycle trajectory: a warm D-major-9 harmonic pad modulated by pen velocity and horizontal position, gentle celesta/harp notes triggered at real curvature turns mapped by portrait height onto a 2.5-octave D-major pentatonic ladder, soft ascending chimes at each circle tier bloom, and a resolving chord on the reveal.

## Image source and licence

- File: `public/images/van-gogh-self-portrait-1889.jpg`, a 640 × 778 px Lanczos downscale of the Wikimedia Commons 960 px thumbnail.
- File page: https://commons.wikimedia.org/wiki/File:Vincent_van_Gogh_-_Self-Portrait_-_Google_Art_Project.jpg
- Work: *Self-Portrait*, Vincent van Gogh (1853–1890), 1889, Musée d'Orsay, Paris.
- Licence: **Public domain** (Wikimedia Commons marks it `Public domain`, `Copyrighted: False`; author died more than 100 years ago, faithful reproduction of a two-dimensional public-domain work).

## Re-extract and render

```sh
python3 scripts/extract-portrait-path.py
pnpm render:fast FourierPortraitVanGogh out/fourier-portrait-van-gogh.mp4
```
