import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { AbsoluteFill, Audio, cancelRender, continueRender, delayRender, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import type { CalculateMetadataFunction } from "remotion";
import { OyrenBrandLayer } from "../brand/OyrenBrand.tsx";
import { useBundledFonts } from "../shared/useBundledFonts.ts";
import { buildCourse } from "./course.ts";
import { paintBallRace } from "./paint.ts";
import { BALL_RACE_FIELD } from "./racers.ts";
import { BALL_RACE_SLUG, BALL_RACE_TOTAL_FRAMES } from "./seed.ts";
import { buildStory, END_CARD_SECONDS, FRAME_H, FRAME_W, RACE_FPS, type RaceStory } from "./story.ts";
import { traceFromJson } from "./trace.ts";

export const BALL_RACE_ID = "BallRaceLanguages";

/**
 * What the render command (scripts/ball-race.ts) passes with --props. It writes the recorded race and the
 * soundtrack into public/generated/ball-race/<slug>/ (not committed).
 */
export type BallRaceProps = {
  slug: string;
  /** Computed by the render command from the same trace (timelineFor). */
  totalFrames: number;
};

export const BALL_RACE_DEFAULTS: BallRaceProps = { slug: BALL_RACE_SLUG, totalFrames: BALL_RACE_TOTAL_FRAMES };

export const ballRaceMetadata: CalculateMetadataFunction<BallRaceProps> = ({ props }) => ({
  durationInFrames: props.totalFrames,
  fps: RACE_FPS,
  width: FRAME_W,
  height: FRAME_H,
});

const FONT_SPECS = ["600 32px", "700 40px", "800 34px", "800 56px", "900 78px", "900 132px"] as const;

function useStory(slug: string): RaceStory | null {
  const [story, setStory] = useState<RaceStory | null>(null);
  const [handle] = useState(() => delayRender("Load ball-race trace"));
  useEffect(() => {
    let alive = true;
    const url = staticFile(`generated/ball-race/${slug}/trace.json`);
    fetch(url)
      .then((r) => {
        if (!r.ok) throw new Error(`${url}: HTTP ${r.status} (run pnpm ball-race first)`);
        return r.text();
      })
      .then((text) => {
        if (!alive) return;
        setStory(buildStory(traceFromJson(text), buildCourse()));
        continueRender(handle);
      })
      .catch((err) => cancelRender(err));
    return () => {
      alive = false;
    };
  }, [handle, slug]);
  return story;
}

function Stage({ story }: { story: RaceStory }) {
  const frame = useCurrentFrame();
  const ref = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const ctx = ref.current?.getContext("2d");
    if (!ctx) throw new Error("2D canvas context unavailable");
    paintBallRace(ctx, story, BALL_RACE_FIELD, frame);
  }, [frame, story]);
  return <canvas ref={ref} width={FRAME_W} height={FRAME_H} style={{ width: "100%", height: "100%", display: "block" }} />;
}

/**
 * Ball race at 30 fps: the canvas stage drawn from the recorded physics, the soundtrack (for the Studio only;
 * the render command renders muted and muxes the measured mix itself), the Oyren brand layer and end card.
 */
export function BallRaceShell(props: BallRaceProps) {
  const { fps, durationInFrames } = useVideoConfig();
  if (fps !== RACE_FPS) throw new Error(`BallRace must render at ${RACE_FPS} fps (got ${fps})`);
  const ready = useBundledFonts(FONT_SPECS, "Load bundled font for ball-race");
  const story = useStory(props.slug);
  const mismatch = useMemo(() => (story && story.totalFrames !== durationInFrames ? `${story.totalFrames} != ${durationInFrames}` : null), [story, durationInFrames]);
  if (mismatch) throw new Error(`BallRace: the trace needs ${mismatch} frames; pass the render command's totalFrames`);
  return (
    <AbsoluteFill style={{ background: "#03070b" }}>
      {ready && story && (
        <>
          <Stage story={story} />
          <Audio src={staticFile(`generated/ball-race/${props.slug}/mix.wav`)} />
          <OyrenBrandLayer topY={100} markHeight={40} endCardSeconds={END_CARD_SECONDS} />
        </>
      )}
    </AbsoluteFill>
  );
}
