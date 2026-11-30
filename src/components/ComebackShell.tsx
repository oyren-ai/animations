import { useLayoutEffect, useMemo, useRef } from "react";
import {
  AbsoluteFill,
  Audio,
  Sequence,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import {
  buildComebackFeatures,
  COMEBACK_COMPOSITIONS,
  paintComebackFrame,
  simulateComeback,
  type ComebackSlug,
} from "../comebacks/index.ts";
import { VIDEO } from "../settings.ts";
import { REEL_SAFE_BOUNDS } from "../shared/reelUtils.ts";
import { useBundledFonts } from "../shared/useBundledFonts.ts";
import { theme } from "../theme.ts";
import { END_CARD_COPY, GetTheCodeEndCard } from "./GetTheCodeEndCard.tsx";

const COMEBACK_FONT_SPECS = ["600 18px", "700 22px", "800 28px", "900 36px"] as const;

function ComebackClosingCard({ closingFrames }: { closingFrames: number }) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return (
    <GetTheCodeEndCard
      frame={frame}
      fps={fps}
      heading={END_CARD_COPY.mapHeading}
      durationSeconds={closingFrames / VIDEO.fps}
      safeBounds={REEL_SAFE_BOUNDS}
    />
  );
}

function ComebackRaceStage({ slug }: { slug: ComebackSlug }) {
  const frame = useCurrentFrame();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const trace = useMemo(() => simulateComeback(slug), [slug]);
  const features = useMemo(() => buildComebackFeatures(slug), [slug]);

  useLayoutEffect(() => {
    const ctx = canvasRef.current?.getContext("2d");
    if (!ctx) throw new Error("2D canvas context unavailable");
    paintComebackFrame(ctx, trace, features, frame, VIDEO.width, VIDEO.height);
  }, [features, frame, trace]);

  return (
    <canvas
      ref={canvasRef}
      width={VIDEO.width}
      height={VIDEO.height}
      style={{ width: "100%", height: "100%", display: "block" }}
    />
  );
}

export function ComebackShell({ slug }: { slug: ComebackSlug }) {
  const { fps } = useVideoConfig();
  if (fps !== VIDEO.fps) {
    throw new Error("ComebackShell requires 60 fps");
  }
  const def = COMEBACK_COMPOSITIONS.find((c) => c.slug === slug);
  if (!def) {
    throw new Error(`Unknown comeback composition slug: ${slug}`);
  }

  const ready = useBundledFonts(COMEBACK_FONT_SPECS, `Load bundled font for ${slug}`);

  return (
    <AbsoluteFill style={{ background: theme.colors.comebackHudShellBackground }}>
      {ready && (
        <>
          <Sequence durationInFrames={def.raceFrames}>
            <ComebackRaceStage slug={slug} />
          </Sequence>
          <Sequence from={def.raceFrames} durationInFrames={def.closingFrames}>
            <ComebackClosingCard closingFrames={def.closingFrames} />
          </Sequence>
          <Audio src={staticFile("generated/" + slug + ".wav")} volume={1} />
        </>
      )}
    </AbsoluteFill>
  );
}
