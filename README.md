<p align="center">
  <a href="https://oyren.ai/workspaces?product=development&repo=https://github.com/oyren-ai/animations">
    <img src="docs/oyren-button.svg" alt="Open this in Oyren" width="280" />
  </a>
</p>

<h1 align="center">animations</h1>

<p align="center">
  <strong>74 deterministic 1080 × 1920 · 60 fps code-driven animations</strong> built with TypeScript, Canvas 2D, WebGL2 shaders, and synthesized 48 kHz audio.<br />
  Open the repo in an <a href="https://oyren.ai/workspaces?product=development&repo=https://github.com/oyren-ai/animations">Oyren Codespace</a>, tweak the equations, scrub any frame in Remotion Studio, and render a fresh 60 fps MP4.
</p>

---

## Featured reels (with live executing code)

Every **Code Reel** pairs a visible, deterministic simulation with the exact TypeScript rule highlighted line-by-line underneath so you can see the code behind the motion and jump straight to the file to remix it.

| 4 Algorithms, 1 Maze (`AlgoRaceMaze`) | 64× Swarm vs Fibonacci (`MathGrowthSmash`) | Token Bucket Rate Limiter (`TokenBucketFlow`) |
| --- | --- | --- |
| <img src="docs/previews/AlgoRaceMaze.jpg" width="270" alt="2x2 identical maze race comparing BFS, DFS, Greedy, and A* with a live highlighted stepSearch() code card"> | <img src="docs/previews/MathGrowthSmash.jpg" width="270" alt="Twin titanium shafts: 64 linear cyan orbs racing one molten-gold Fibonacci orb toward a 100M vault with live onFloorBounce() code"> | <img src="docs/previews/TokenBucketFlow.jpg" width="270" alt="Mechanical token dispenser filling a calibrated 8-token glass reservoir above an API request rail with live allowRequest() code"> |

---

## Open & remix in an Oyren Codespace

<p align="center">
  <a href="https://oyren.ai/workspaces?product=development&repo=https://github.com/oyren-ai/animations">
    <img src="docs/oyren-button-mark.svg" alt="Open this in Oyren" width="192" />
  </a>
</p>

Launch a cloud Linux environment with browser VS Code, a terminal, preview routing, and coding agents (`Claude Code`, `Codex`, `Gemini CLI`, `opencode`) — nothing to install locally.

1. Click **[Open this in Oyren](https://oyren.ai/workspaces?product=development&repo=https://github.com/oyren-ai/animations)** (if the *Public repository* field is blank, paste `github.com/oyren-ai/animations`) and click **Launch**.
2. Install dependencies and start Studio + public preview routing in **one command**:

   ~~~sh
   pnpm install --frozen-lockfile --ignore-scripts && pnpm codespace
   ~~~

   `pnpm codespace` synthesizes deterministic audio (pass a composition name such as `pnpm codespace AlgoRaceMaze` for an instant single-scene boot), registers `oyren route add / 3000 "Animation Studio"`, and starts Remotion Studio on port `3000`.
3. Open the Codespace preview to scrub any frame, edit any constant, or hand a coding agent a bounded remix prompt:

   > In `src/code-reels/math-growth-smash.ts`, swap the Fibonacci orb for a Tribonacci or `2^n` orb, add a 7th vault floor at 500M, run `pnpm typecheck && pnpm test`, and render with `pnpm render:fast MathGrowthSmash out/remix.mp4`.

   > In `src/code-reels/token-bucket-flow.ts`, raise bucket capacity to 12 and double the Phase 2 burst rate to 6 req/s, verify `pnpm test code-reels`, and render a 60 fps preview.

   > In `PinballBumperMatrix`, make the bumper grid wider and lower gravity by 15%. Keep the seeded simulation, conservation tests, safe text bounds, and code end card.

Commit and push remixes to keep them across sessions. Leave the source end card (`github.com/oyren-ai/animations`) intact so the next viewer can find and remix your clip.

---

## Run locally

Use Node.js 24 and pnpm 10.33.0. A Chromium browser is needed for rendering; Remotion provisions one on first render (or select one via `REMOTION_BROWSER_EXECUTABLE`).

~~~sh
git clone https://github.com/oyren-ai/animations.git
cd animations
pnpm install --frozen-lockfile --ignore-scripts
pnpm studio
~~~

Fast single-composition render (synthesizes only that composition's WAV instead of all 70+):

~~~sh
pnpm render:fast AlgoRaceMaze out/algo-race.mp4
pnpm render:fast MathGrowthSmash out/math-smash.mp4
pnpm render:fast TokenBucketFlow out/token-bucket.mp4
~~~

Full asset build + render (H.264, limited-range BT.709, `yuv420p`, single render worker):

~~~sh
pnpm render SplitLaneFunnelMerge out/funnel.mp4
pnpm render VortexSpiralBowl out/vortex-preview.mp4 --scale=0.5
pnpm still AlgoRaceMaze out/frame.jpg --frame=600 --scale=0.5
~~~

Output goes in `out/`; generated WAV files and manifests go in `public/generated/` (both gitignored).

### Preview a hit composition without a browser

The four short-video compositions under `src/hits/` can be inspected without Chromium via `scripts/preview-hit.mjs` (optional `@napi-rs/canvas`):

~~~sh
pnpm add -D @napi-rs/canvas
node --import tsx scripts/preview-hit.mjs overflow-arena 0,40,420,900,1180 out/overflow.png 0.25
~~~

---

## More frames across the library

| Physics set piece: 10 glass floors | Physics set piece: 120 crystal cores | Shared repository end card |
| --- | --- | --- |
| <img src="docs/previews/SetPieceGlassFloors.jpg" width="270" alt="Vertical tempered-glass breaker shaft with ten cracking floors and x2 prism splitter gates multiplying one ball to 512"> | <img src="docs/previews/SetPieceHexChain.jpg" width="270" alt="Hexagonal reactor chamber holding 120 concentric crystal cores shattered in a chain reaction from one launched ball"> | <img src="docs/previews/code-end-card.png" width="270" alt="Get the code for this animation at github.com/oyren-ai/animations"> |

| Minuet in G Major (Concert Marimba) | Ode to Joy (Belfry Carillon) | Toccata in D Minor (Pipe Organ) |
| --- | --- | --- |
| <img src="docs/previews/MidiMinuetMarimba.jpg" width="270" alt="Four articulated concert mallets striking a two-tier rosewood marimba above graduated brass tubular resonators"> | <img src="docs/previews/MidiOdeToJoyCarillon.jpg" width="270" alt="Twenty-two cast-bronze tower bells swinging on oak beams inside a stone belfry with glowing acoustic shockwaves"> | <img src="docs/previews/MidiToccataOrgan.jpg" width="270" alt="Forty-five cathedral organ pipes driven by depressed manual keys, mechanical rollerboard tracker rods, and open brass pallet valves"> |

| Sugar Plum Fairy (Concert Kalimba) | Turkish March (Harpsichord) | Spring (Concert Pedal Harp) |
| --- | --- | --- |
| <img src="docs/previews/MidiSugarPlumKalimba.jpg" width="270" alt="Carved two-tier chromatic mahogany concert kalimba with four articulated plucking thumbs vibrating spring-steel tines"> | <img src="docs/previews/MidiTurkishMarchHarpsichord.jpg" width="270" alt="Cutaway mechanical concert harpsichord with reversed ebony-and-ivory manual keys, rising pearwood jacks, and 41 vibrating brass strings"> | <img src="docs/previews/MidiSpringHarp.jpg" width="270" alt="Gilded 29-string E-major concert pedal harp with red C# and blue F# strings plucked by four articulated fingers"> |

| Flight of the Bumblebee | Canon in D (five voices) | Für Elise (music box) |
| --- | --- | --- |
| <img src="docs/previews/MidiBumblebee.jpg" width="270" alt="Falling MIDI note bars and a growing bumblebee swarm over a piano keyboard"> | <img src="docs/previews/MidiCanonVoices.jpg" width="270" alt="Five colour-coded horizontal voice lanes entering one at a time across a central playhead"> | <img src="docs/previews/MidiFurEliseMusicBox.jpg" width="270" alt="A rotating pinned brass cylinder plucking a tuned steel comb with a progress ring"> |

| Mugham Nocturne (original) | Baku Nights (original) | Arshin Mal Alan — "Askar's Song" |
| --- | --- | --- |
| <img src="docs/previews/MidiMughamNocturne.jpg" width="270" alt="Fretted horizontal Tar with sympathetic strings above grand-piano hammers and a 7/8 jazz-brush medallion"> | <img src="docs/previews/MidiBakuNights.jpg" width="270" alt="Silhouetted nocturnal lamplighter igniting seaside boulevard lamps beneath a 96-window terraced stone skyline"> | <img src="docs/previews/MidiArshinMalAlan.jpg" width="270" alt="Dusk street-market cloth peddler measuring jewel-toned silks along an engraved brass arshin stick beneath three overhead lines"> |

| Cyber synth shader tunnel (WebGL2) | Polyphonic wall cascade | Harmonic sorting matrix |
| --- | --- | --- |
| <img src="docs/previews/CyberSynthShaderTunnel.png" width="270" alt="Full-bleed 1080x1920 WebGL2 raymarched octagonal synthwave tunnel pulsing to a 124 BPM stereo score"> | <img src="docs/previews/PolyphonicWallCascade.png" width="270" alt="Full-screen 1080x1920 acoustic chamber with glowing outer rails, eight harmonic strings, and luminous orbs"> | <img src="docs/previews/HarmonicSortingMatrix.png" width="270" alt="Full-bleed three-band Radix, Quick, and Max-Heap Sort race over 96 neon channels"> |

| Tower: linear vs exponential | Titan hammer vs swarm | Splitter wall escape |
| --- | --- | --- |
| <img src="docs/previews/TowerLinearVsExponential.png" width="270" alt="Twin vaults: 5,000 balls at +600 per second against one ball that multiplies by ten every 4.5 seconds"> | <img src="docs/previews/TitanHammerVsSwarm.png" width="270" alt="A 4,000-ball swarm against one Titan orb that doubles its damage on every bounce"> | <img src="docs/previews/SplitterWallEscape.png" width="270" alt="A steady laser against a splitter that triples its balls at every wall"> |

| Swarm: fire water leaf | Swarm: chess rivals | Swarm: battery magnet gear |
| --- | --- | --- |
| <img src="docs/previews/SwarmElements.png" width="270" alt="Fire, water and leaf armies clashing inside an Oyren workspace arena above a live share bar"> | <img src="docs/previews/SwarmChess.png" width="270" alt="Five chess piece armies in a five-way chase inside an Oyren workspace arena above a live share bar"> | <img src="docs/previews/SwarmCircuits.jpg" width="270" alt="Charged battery, horseshoe magnet and precision gear armies clashing inside an Oyren workspace arena above a live share bar"> |

| Bumper matrix | Pendulum cascade | Azerbaijan (Fourier map) |
| --- | --- | --- |
| <img src="docs/previews/PinballBumperMatrix.png" width="270" alt="Discs bouncing through a field of circular bumpers"> | <img src="docs/previews/PendulumCascade.png" width="270" alt="Falling discs meeting a cascade of swinging paddles"> | <img src="docs/previews/MapOfAzerbaijan.png" width="270" alt="Sovereign borders of Azerbaijan reconstructed with complex Fourier harmonics"> |

| Zero-G string arenas | Patate Merge: Coding Agents | Afterburner lap comeback |
| --- | --- | --- |
| <img src="docs/previews/StringArenasCombined.png" width="270" alt="Five zero-gravity contenders gaining anchored strings on rim bounces and cutting rival lines"> | <img src="docs/previews/PatateMergeCodingAgents.png" width="270" alt="Costumed coding-agent potatoes merging inside a rainbow-rimmed boiling flask"> | <img src="docs/previews/AfterburnerLapComeback.png" width="270" alt="A steady 900 km/h cruiser against a racer that gains 18 percent speed on every bounce"> |

---

## The compositions (grouped in Remotion Studio)

Every composition renders at `1080 × 1920` and `60 fps` with deterministic local audio (except `MapOfIndia`, which is a silent KaTeX explainer, and `AnimationsRepoShowcase`, which uses Speechify voiceover documented in [`docs/REPO-SHOWCASE.md`](docs/REPO-SHOWCASE.md)).

### Code Reels (`Code-Reels`)

| Composition ID | What happens | Good first remix |
| --- | --- | --- |
| `AlgoRaceMaze` | Four search algorithms (`BFS`, `DFS`, `Greedy`, `A*`) race simultaneously through four identical `19 × 17` braided labyrinths on the same step clock, tracing optimal vs suboptimal routes with distance-mapped stereo chimes and a live highlighted `stepSearch()` code card. | Change `MAZE_SEED`, grid size, or heuristic weight in `src/code-reels/algo-race-maze.ts`. |
| `MathGrowthSmash` | Split-screen asymmetric smash race: `64` constant-damage cyan orbs (`250 dmg/hit`) race ahead through Floors 1–3 while `1` lone Fibonacci orb (`dmg = Fib(hits)`) starts at `1, 1, 2, 3, 5...` before igniting past `14.9M -> 102.3M` to cleave the `100M` vault — paired with live `onFloorBounce()` code. | Swap Fibonacci for Tribonacci or `2^n` in `src/code-reels/math-growth-smash.ts`. |
| `TokenBucketFlow` | Physical API rate-limiter machine: an overhead nozzle drips `2 tokens/sec` into a calibrated 8-slot glass reservoir feeding a horizontal request rail; steady traffic gets `200 OK` chimes until a `4.0 req/s` burst drains the tank and triggers crimson `HTTP 429` rejections, synchronized line-for-line with `allowRequest()`. | Adjust `BUCKET_CAPACITY`, `REFILL_RATE`, or burst cadence in `src/code-reels/token-bucket-flow.ts`. |

### Physics Set Pieces (`Physics-Set-Pieces`)

| Composition ID | What happens | Good first remix |
| --- | --- | --- |
| `SetPieceGlassFloors` | *10 Glass Floors: Will It Reach The Core?* One dropped ball cracks 10 tempered-glass decks through `×2` prism splitter gates (`1 -> 512` balls) into the Oyren Core Vault. | Tune deck HP or splitter spread in `src/setpieces/glass-floors.ts`. |
| `SetPieceHexChain` | *120 Cores: Will 1 Ball Trigger Them All?* One spring-launched striker shatters 120 hexagonal crystal cores in six armor rings, spawning `+1` striker per broken core (`1 -> 121`). | Adjust `RING_MAX_HP` or launcher angle in `src/setpieces/hex-chain.ts`. |
| `SetPieceRingEscape` | *12 Spinning Rings: Will It Escape?* Concentric alternating rotating vault rings shatter when struck through their illuminated gaps, multiplying strikers outward. | Change gap arc widths or angular speeds in `src/setpieces/ring-escape.ts`. |
| `SetPieceStarForge` | *64 Atoms: Will It Ignite The Star?* Orbiting nuclei fuse up a stellar ladder inside a magnetic containment ring until ignition. | Tune fusion thresholds in `src/setpieces/star-forge.ts`. |
| `SetPieceCornerGrid` | *256 Tiles: Which Corner Claims The Board?* Four corner launchers capture a 256-tile architectural territory grid. | Adjust grid dimensions or launch speeds in `src/setpieces/corner-grid.ts`. |
| `SetPieceMarbleVault` | *1,000 Marbles: Will The Vault Overflow?* Cascading marbles trip mechanical gates and fill a multi-stage vault chamber. | Tune marble count or chute geometry in `src/setpieces/marble-vault.ts`. |

### Proven-Format Viral Hits (`Viral-Hits`)

| Composition ID | What happens | Good first remix |
| --- | --- | --- |
| `OverflowArena` | *Will it overflow?* A spinning turbine splits a ball on every hit (`1 -> 10,000`) until the walls crack and spill out. | Change turbine arms or ball speed in `src/hits/overflow/sim.ts`. |
| `BrickEscape` | *Will it get out in time?* Every bounce lays a brick and plays the next note of a public-domain tune while shrinking the exit door. | Change brick thickness or door width in `src/hits/brick/`. |
| `FunnelMerge` | *Will it merge into its final form?* Only tier-1 pieces drop; equal tiers merge across seven tiers with a live chain counter. | Tune tier radii or drop cadence in `src/hits/merge/`. |
| `ColourWarV4` | *Which colour takes the board?* Four colours paint a full-screen board; every 5 s the smallest colour doubles its balls. | Change cell size or underdog cadence in `src/hits/war/`. |

### MIDI Instruments (`MIDI-Instruments`) & Music-Driven (`Music-Driven`)

Fifteen deterministic MIDI scenes in `src/midi/compositions.tsx` (`MidiBumblebee`, `MidiCanonVoices`, `MidiFurEliseMusicBox`, `MidiMughamNocturne`, `MidiBakuNights`, `MidiArshinMalAlan`, `MidiMinuetMarimba`, `MidiOdeToJoyCarillon`, `MidiToccataOrgan`, `MidiToccataOpeningOrgan`, `MidiSugarPlumKalimba`, `MidiTurkishMarchHarpsichord`, `MidiSpringHarp`, `MidiEntertainerPiano`, `MidiPreludeVibraphone`) plus three music-driven machines (`MusicCarpetLoom`, `MusicFireworkKing`, `MusicRopeHarp`). See [`midi/README.md`](midi/README.md) for public-domain score provenance and arrangements.

### Originals (`Originals`, 30 fps)

| Composition ID | What happens | Good first remix |
| --- | --- | --- |
| `RingEscapeNocturne` | *Can it escape all 3,000?* A glowing ball bounces inside 3,000 thin turning rings, each with one gap, and breaks a ring every time it slips through one. Real physics with a searched seed: the biggest run (543 rings in 1.8 s) lands on the climax of Chopin's Nocturne Op. 9 No. 2 (a public-domain recording), whose volume rises from 20 % to full at every escape. | Change the gap speeds, `GAP` or `RING_SEED` in `src/ring-escape-2/sim.ts` and re-run `scripts/ring-escape-2-search.ts`. |
| `RingEscapeNocturneNoMusic` | The same clip, picture and timing unchanged, with the recording removed: only the soft bounce taps and escape chimes remain, so a song from Instagram's or TikTok's own library can be added on top. | Add a song of your own in the app and start it so its loudest part lands on the biggest run (27.9 s to 29.7 s into the clip). |
| `RingEscape3` | The ring escape, version 3, built from **any local recording** by one command: one continuous take whose longest run of escapes comes last and breaks its final ring on the attack of the piece's final chord (within one frame), then holds while the chord rings. Cues (the final chord, the build, beats, the excerpt) come from the audio; the seed comes from a search; the music plays at 20 % inside the rings and full at every escape. | `pnpm ring-escape:render --music <file> --preset <name>` (see below); add a track as one entry in `src/ring-escape-3/presets.ts`. |
| `RingBattle` | *3 AIs. 3,000 rings. Who escapes the most?* Three balls, named Claude, Codex and Gemini (plain text, no logos), race in version 3's field: every ring a ball slips through is credited to that ball, a live scoreboard counts them, and the scoreboard pulses when the lead changes. Real physics (the balls also bounce off each other); the seed comes from a search for a real race (two or more lead changes, a close last third, a narrow win, the last ring on the final chord) whose ranking never looks at who wins. Just physics, not a benchmark. | `pnpm ring-battle:render --music <file> --preset <name>` (same options as `ring-escape:render`); names and colours are `CONTESTANTS` in `src/ring-battle/paint.ts`. |

#### The ring escape command (`RingEscape3`)

```
pnpm ring-escape:render --music <file or folder with one audio file> [--preset <name>] [--licence <file>] \
  [--out <dir>] [--private-dir <dir>] [--seed <n>] [--preview-width 720] [--preview-max-mb <MB>] [--until <m:ss.s>]
```

It writes `<name>-cues.txt/.json` (every edit point in track and clip time), searches seeds, mixes, renders, and writes
`<name>.mp4`, `<name>-upload.mp4` (under 40 MB), `<name>-<width>p.mp4`, `<name>-sheet.jpg`, `<name>-cover.jpg`,
`<name>-credit.txt` and `<name>-timing.txt` (beat hit rate, final escape against the final chord in ms, run windows,
envelope timing, loudness and the measured A/V lag). It fails loudly when the ending rule or the sync check misses.
Presets (`src/ring-escape-3/presets.ts`) hold labels, credit lines, the look and the licence rule, never audio or
times. A recording that is not pinned as public domain needs `--licence <file>`; without it only a private preview
goes to `--private-dir`. The recordings are never committed: pass them at render time.

#### The ring battle command (`RingBattle`)

```
pnpm ring-battle:render --music <file or folder with one audio file> [--preset <name>] [--licence <file>] \
  [--out <dir>] [--private-dir <dir>] [--seed <n>] [--seeds <max>] [--want <n>] [--preview-width 540] [--preview-max-mb <MB>]
```

The same pipeline and licence gate as the ring escape command, with three balls: it writes `ring-battle-<preset>-*`
(the cue sheet, the master, the upload copy, the preview, the contact sheet, the cover, the credit line) and
`ring-battle-<preset>-race.txt`: the final score, every lead change with its time and score, the bursts, the final
escape against the final chord in ms, the envelope, loudness and the measured A/V lag.

### Swarm Contests, Comebacks, GPU Shaders, Patate, Fourier Maps & Foundations

- **`Swarm-Contests` (12)**: `SwarmRpsClassic`, `SwarmFiveRivals`, `SwarmElements`, `SwarmChess`, `SwarmWeapons`, `SwarmCosmos`, `SwarmVault`, `SwarmOcean`, `SwarmCircuits`, `SwarmMeadow`, `SwarmStudio`, `SwarmOrchard` (`src/swarm/themes.ts`).
- **`Comeback-Races` (4)**: `TowerLinearVsExponential`, `TitanHammerVsSwarm`, `SplitterWallEscape`, `AfterburnerLapComeback` (`docs/COMEBACK-SHORTS.md`).
- **`GPU-and-Audio` (3)**: `CyberSynthShaderTunnel` (WebGL2 raymarched tunnel), `PolyphonicWallCascade`, `HarmonicSortingMatrix` (`docs/VIDEO-AUDIO-STACK.md`).
- **`Patate-Merge` (3)**: `PatateMergeCodingAgents`, `PatateMergeWorldToCode`, `PatateMergeLanguages` (`src/patate/`).
- **`Fourier-Maps` (5)**: `MapOfAzerbaijan`, `MapOfTurkey`, `MapOfIndia` (82 s KaTeX Fourier explainer), `MapOfItaly`, `MapOfJapan` (`src/country-maps/`).
- **`Foundations-and-Arenas` (16)**: `PinballBumperMatrix`, `PendulumCascade`, `VortexSpiralBowl`, `SplitLaneFunnelMerge`, `PendulumWave`, `StringArenasCombined`, `StringArenaCodingClis`, `StringArenaLanguages`, `StringArenaFrameworks`, `DropPlinkoGates`, `DropBreakableRings`, `DropLogoFunnelMerge`, `DropPinballBumpers`, `BallDropCombined`, `AnimationsRepoShowcase`, `OyrenRepoEndCard`.

---

## Architecture & where to change things

| File / Folder | Responsibility |
| --- | --- |
| `src/Root.tsx` | Grouped Remotion `<Folder>` composition registry |
| `src/settings.ts` & `src/theme.ts` | Dimensions (`1080 × 1920`, `60 fps`), palette, typography, and easing |
| `src/shared/prng.ts` | Canonical `mulberry32` seeded PRNG shared across all simulations & synths |
| `src/shared/wav.ts` | Zero-`Buffer` mono & stereo PCM16 RIFF/WAVE encoders for Node and browser |
| `src/shared/renderGate.ts` & `src/shared/useBundledFonts.ts` | Leak-free `delayRender` handle gate and cached bundled-font loader hook |
| `src/components/CanvasSceneShell.tsx` | Reusable full-bleed canvas + generated WAV + `OyrenBrandLayer` shell |
| `src/brand/OyrenBrand.tsx` | Shared top wordmark, `"Open this in OYREN"` pill, and 3 s `github.com/oyren-ai/animations` end card |
| `src/code-reels/` | Instagram-inspired kinetic reels with live syntax-highlighted code (`AlgoRaceMaze`, `MathGrowthSmash`, `TokenBucketFlow`) |
| `src/setpieces/` | Six deterministic physics set pieces (`SetPieceShell.tsx`) |
| `src/hits/` | Four proven-format hit shorts + design contract (`docs/TIKTOK-IG-HITS.md`) |
| `src/midi/` & `src/midi-*/` | Zero-dependency SMF parser/writer, offline multi-voice synth, and 15 visible-instrument scenes |
| `src/music/` & `src/music-*/` | Stereo Karplus-Strong / bowed-string / FM bell synth + Loom, Fireworks, and Rope Harp |
| `src/swarm/` | Shared cyclic-chase tournament engine, vector sprites, and seed search (`scripts/search-swarm-seed.ts`) |
| `src/comebacks/`, `src/gpu-scenes/`, `src/patate/`, `src/country-maps/`, `src/ball-drop/`, `src/string-arena/`, `src/drop-arenas/` | Comeback races, WebGL2 shaders, Patate Merge, complex Fourier maps, and foundational physics |
| `scripts/run-tests.mjs` | Auto-discovering test runner (`pnpm test [filter]`) across all `*.test.ts` files |
| `scripts/generate-assets.ts` | Deterministic WAV & manifest builder supporting `--only <id\|slug>` selective synthesis |
| `scripts/codespace-start.mjs` | One-command Oyren Codespace bootstrap (`pnpm codespace [CompositionId]`) |
| `scripts/render.mjs` | H.264 / BT.709 / `yuv420p` render wrapper (`pnpm render` and selective `pnpm render:fast`) |

---

## Verify a remix

~~~sh
pnpm typecheck
pnpm test
pnpm assets
~~~

Run a focused test subset while iterating:

~~~sh
pnpm test code-reels
pnpm test shared
~~~

Tests automatically discover every `*.test.ts` file under `src/` and `scripts/`, covering seeded determinism, mass and area conservation, moving contacts, curved boundaries, safe text bounds, complex Fourier convergence, swarm invariants, MIDI parsing/synthesis, live code-card rendering, deterministic stereo WAV peaks, and end-card repository links.

Always render and visually inspect frames (`pnpm still <Id> out/check.jpg --frame=...`) after changing layout or motion — a passing typecheck does not inspect pixels.

## License

The source in this repository is [MIT licensed](LICENSE), copyright 2026 Oyren. Dependencies retain their own licenses, including [Remotion's licensing terms](https://www.remotion.dev/license) and the MIT-licensed [KaTeX](https://katex.org) used to typeset `MapOfIndia` formulas. The music excerpt in `public/audio/ring-escape-2/` is a public-domain recording (Frank Lévy for Musopen, via Wikimedia Commons); its source and licence are in [`LICENCE.md`](public/audio/ring-escape-2/LICENCE.md) beside it. Licence notes for the recordings the `RingEscape3` presets pin are in [`docs/music-licences/`](docs/music-licences/).
