import { Composition, Folder } from "remotion";
import { OYREN_END_CARD_FRAMES, OyrenRepoEndCardComposition } from "./brand/OyrenBrand.tsx";
import { STYLES } from "./ball-drop/sim.ts";
import { CODE_REEL_COMPOSITIONS } from "./code-reels/index.ts";
import { COMEBACK_COMPOSITIONS } from "./comebacks/index.ts";
import { AnimationShell } from "./components/AnimationShell.tsx";
import { CodeReelShell } from "./components/CodeReelShell.tsx";
import { ComebackShell } from "./components/ComebackShell.tsx";
import { ContestShell } from "./components/ContestShell.tsx";
import { CONTEST_DEFINITIONS, getContestTiming } from "./contests/definitions.ts";
import { FourierExplainerShell } from "./components/FourierExplainerShell.tsx";
import { GpuAudioSceneShell } from "./components/GpuAudioSceneShell.tsx";
import { HitShell } from "./components/HitShell.tsx";
import { PatateShell } from "./components/PatateShell.tsx";
import { getReelArenaTiming, ReelArenaShell } from "./components/ReelArenaShell.tsx";
import { RepoShowcaseShell } from "./components/RepoShowcaseShell.tsx";
import { SetPieceShell } from "./components/SetPieceShell.tsx";
import { SwarmShell } from "./components/SwarmShell.tsx";
import { TriadShell } from "./components/TriadShell.tsx";
import { getTriadTiming, TRIAD_DEFINITIONS } from "./swarm/triads.ts";
import { EXPLAINER_FRAMES, EXPLAINER_SLUG } from "./country-maps/explainer.ts";
import { COUNTRY_MAPS } from "./country-maps/fourier.ts";
import { DROP_STYLES } from "./drop-arenas/sim.ts";
import { GPU_AUDIO_COMPOSITIONS } from "./gpu-scenes/index.ts";
import { HIT_COMPOSITIONS } from "./hits/index.ts";
import { MidiCompositions } from "./midi/compositions.tsx";
import { MusicShell } from "./music/MusicShell.tsx";
import { CARPET_TOTAL_FRAMES } from "./music-carpet/score.ts";
import { FIREWORK_TOTAL_FRAMES } from "./music-fireworks/score.ts";
import { ROPE_HARP_TOTAL_FRAMES } from "./music-rope-harp/score.ts";
import { PATATE_COMPOSITIONS, PATATE_TOTAL_FRAMES } from "./patate/themes.ts";
import { SHOWCASE_TOTAL_FRAMES } from "./repo-showcase/timing.ts";
import { SETPIECE_COMPOSITIONS } from "./setpieces/index.ts";
import { TOTAL_FRAMES, VIDEO } from "./settings.ts";
import { STRING_ROUNDS } from "./string-arena/sim.ts";
import { getSwarmTiming, SWARM_DEFINITIONS } from "./swarm/themes.ts";

const FRAME_SPEC = { width: VIDEO.width, height: VIDEO.height, fps: VIDEO.fps } as const;

export function Root() {
  const stringCombinedTiming = getReelArenaTiming({ kind: "string-combined" });
  const dropCombinedTiming = getReelArenaTiming({ kind: "drop-combined" });

  return (
    <>
      <Folder name="Code-Reels">
        {CODE_REEL_COMPOSITIONS.map((reel) => (
          <Composition
            key={reel.spec.id}
            id={reel.spec.id}
            component={CodeReelShell}
            {...FRAME_SPEC}
            durationInFrames={reel.spec.totalFrames + OYREN_END_CARD_FRAMES}
            defaultProps={{ slug: reel.spec.slug }}
          />
        ))}
      </Folder>

      <Folder name="Physics-Set-Pieces">
        {SETPIECE_COMPOSITIONS.map((sp) => (
          <Composition
            key={sp.spec.id}
            id={sp.spec.id}
            component={SetPieceShell}
            {...FRAME_SPEC}
            durationInFrames={sp.spec.totalFrames + OYREN_END_CARD_FRAMES}
            defaultProps={{ slug: sp.spec.slug }}
          />
        ))}
      </Folder>

      <Folder name="Viral-Hits">
        {HIT_COMPOSITIONS.map((hit) => (
          <Composition
            key={hit.spec.id}
            id={hit.spec.id}
            component={HitShell}
            {...FRAME_SPEC}
            durationInFrames={hit.spec.totalFrames}
            defaultProps={{ slug: hit.spec.slug }}
          />
        ))}
      </Folder>

      <Folder name="MIDI-Instruments">
        <MidiCompositions />
      </Folder>

      <Folder name="Music-Driven">
        <Composition
          id="MusicCarpetLoom"
          component={MusicShell}
          {...FRAME_SPEC}
          durationInFrames={CARPET_TOTAL_FRAMES + OYREN_END_CARD_FRAMES}
          defaultProps={{ slug: "music-carpet-loom" }}
        />
        <Composition
          id="MusicFireworkKing"
          component={MusicShell}
          {...FRAME_SPEC}
          durationInFrames={FIREWORK_TOTAL_FRAMES + OYREN_END_CARD_FRAMES}
          defaultProps={{ slug: "music-firework-king" }}
        />
        <Composition
          id="MusicRopeHarp"
          component={MusicShell}
          {...FRAME_SPEC}
          durationInFrames={ROPE_HARP_TOTAL_FRAMES + OYREN_END_CARD_FRAMES}
          defaultProps={{ slug: "music-rope-harp" }}
        />
      </Folder>

      <Folder name="Viral-Triads">
        {TRIAD_DEFINITIONS.map((triad) => (
          <Composition
            key={triad.id}
            id={triad.id}
            component={TriadShell}
            {...FRAME_SPEC}
            durationInFrames={getTriadTiming(triad.slug).totalFrames + OYREN_END_CARD_FRAMES}
            defaultProps={{ slug: triad.slug }}
          />
        ))}
      </Folder>

      <Folder name="Who-Wins-Contests">
        {CONTEST_DEFINITIONS.map((contest) => (
          <Composition
            key={contest.id}
            id={contest.id}
            component={ContestShell}
            {...FRAME_SPEC}
            durationInFrames={getContestTiming(contest.slug).totalFrames + OYREN_END_CARD_FRAMES}
            defaultProps={{ slug: contest.slug }}
          />
        ))}
      </Folder>

      <Folder name="Swarm-Contests">
        {SWARM_DEFINITIONS.map((swarm) => (
          <Composition
            key={swarm.id}
            id={swarm.id}
            component={SwarmShell}
            {...FRAME_SPEC}
            durationInFrames={getSwarmTiming(swarm.slug).totalFrames + OYREN_END_CARD_FRAMES}
            defaultProps={{ slug: swarm.slug }}
          />
        ))}
      </Folder>

      <Folder name="Comeback-Races">
        {COMEBACK_COMPOSITIONS.map((comeback) => (
          <Composition
            key={comeback.id}
            id={comeback.id}
            component={ComebackShell}
            {...FRAME_SPEC}
            durationInFrames={comeback.totalFrames}
            defaultProps={{ slug: comeback.slug }}
          />
        ))}
      </Folder>

      <Folder name="GPU-and-Audio">
        {GPU_AUDIO_COMPOSITIONS.map((gpuScene) => (
          <Composition
            key={gpuScene.id}
            id={gpuScene.id}
            component={GpuAudioSceneShell}
            {...FRAME_SPEC}
            durationInFrames={gpuScene.totalFrames}
            defaultProps={{ slug: gpuScene.slug }}
          />
        ))}
      </Folder>

      <Folder name="Patate-Merge">
        {PATATE_COMPOSITIONS.map((patate) => (
          <Composition
            key={patate.id}
            id={patate.id}
            component={PatateShell}
            {...FRAME_SPEC}
            durationInFrames={PATATE_TOTAL_FRAMES}
            defaultProps={{ slug: patate.slug }}
          />
        ))}
      </Folder>

      <Folder name="Fourier-Maps">
        {COUNTRY_MAPS.map((map) =>
          map.slug === EXPLAINER_SLUG ? (
            <Composition
              key={map.id}
              id={map.id}
              component={FourierExplainerShell}
              {...FRAME_SPEC}
              durationInFrames={EXPLAINER_FRAMES}
            />
          ) : (
            <Composition
              key={map.id}
              id={map.id}
              component={AnimationShell}
              {...FRAME_SPEC}
              durationInFrames={TOTAL_FRAMES}
              defaultProps={{ countryMap: map.slug }}
            />
          ),
        )}
      </Folder>

      <Folder name="Foundations-and-Arenas">
        {STYLES.map((style) => (
          <Composition
            key={style.id}
            id={style.id}
            component={AnimationShell}
            {...FRAME_SPEC}
            durationInFrames={TOTAL_FRAMES}
            defaultProps={{ style: style.slug }}
          />
        ))}
        <Composition
          id="PendulumWave"
          component={AnimationShell}
          {...FRAME_SPEC}
          durationInFrames={TOTAL_FRAMES}
          defaultProps={{}}
        />
        <Composition
          id="StringArenasCombined"
          component={ReelArenaShell}
          {...FRAME_SPEC}
          durationInFrames={stringCombinedTiming.totalFrames}
          defaultProps={{ mode: { kind: "string-combined" } }}
        />
        {STRING_ROUNDS.map((round) => {
          const timing = getReelArenaTiming({ kind: "string-round", slug: round.slug });
          return (
            <Composition
              key={round.id}
              id={round.id}
              component={ReelArenaShell}
              {...FRAME_SPEC}
              durationInFrames={timing.totalFrames}
              defaultProps={{ mode: { kind: "string-round", slug: round.slug } }}
            />
          );
        })}
        {DROP_STYLES.map((drop) => {
          const timing = getReelArenaTiming({ kind: "drop-standalone", slug: drop.slug });
          return (
            <Composition
              key={drop.id}
              id={drop.id}
              component={ReelArenaShell}
              {...FRAME_SPEC}
              durationInFrames={timing.totalFrames}
              defaultProps={{ mode: { kind: "drop-standalone", slug: drop.slug } }}
            />
          );
        })}
        <Composition
          id="BallDropCombined"
          component={ReelArenaShell}
          {...FRAME_SPEC}
          durationInFrames={dropCombinedTiming.totalFrames}
          defaultProps={{ mode: { kind: "drop-combined" } }}
        />
        <Composition
          id="AnimationsRepoShowcase"
          component={RepoShowcaseShell}
          {...FRAME_SPEC}
          durationInFrames={SHOWCASE_TOTAL_FRAMES}
          defaultProps={{}}
        />
        <Composition
          id="OyrenRepoEndCard"
          component={OyrenRepoEndCardComposition}
          {...FRAME_SPEC}
          durationInFrames={OYREN_END_CARD_FRAMES}
          defaultProps={{}}
        />
      </Folder>
    </>
  );
}
