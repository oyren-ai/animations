import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { AbsoluteFill, Audio, cancelRender, continueRender, delayRender, interpolate, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import type { CalculateMetadataFunction } from "remotion";
import { OyrenBrandLayer } from "../brand/OyrenBrand.tsx";
import { useBundledFonts } from "../shared/useBundledFonts.ts";
import { theme } from "../theme.ts";
import { findLook } from "./looks.ts";
import { H, paintRingEscape3, paletteOf, storyOf, W } from "./paint.ts";
import { traceFromJson, type RingTrace } from "./sim.ts";

export const RING_ESCAPE_3_ID = "RingEscape3";
export const RING_FPS = 30;
export const END_CARD_SECONDS = 3;

/**
 * What the render command (scripts/ring-escape-3.ts) passes with --props. The trace and the soundtrack are
 * written by that command into public/generated/ring-escape-3/<slug>/ (not committed).
 */
export type RingEscape3Props = {
  slug: string;
  look: string;
  sceneFrames: number;
  totalFrames: number;
  /** shown small on the end card; lines separated by " / " */
  credit: string;
  /** a visible label for test renders on stand-in audio, or null */
  standIn: string | null;
};

export const RING_ESCAPE_3_DEFAULTS: RingEscape3Props = {
  slug: "ring-escape-v3",
  look: "classic",
  sceneFrames: 1314,
  totalFrames: 1314 + END_CARD_SECONDS * RING_FPS,
  credit: "",
  standIn: null,
};

export const ringEscape3Metadata: CalculateMetadataFunction<RingEscape3Props> = ({ props }) => ({
  durationInFrames: props.totalFrames,
  fps: RING_FPS,
  width: W,
  height: H,
});

const FONT_SPECS = ["700 32px", "600 38px", "700 40px", "700 60px", "800 118px"] as const;

function useTrace(slug: string): RingTrace | null {
  const [trace, setTrace] = useState<RingTrace | null>(null);
  const [handle] = useState(() => delayRender("Load ring-escape-3 trace"));
  useEffect(() => {
    let alive = true;
    const url = staticFile(`generated/ring-escape-3/${slug}/trace.json`);
    fetch(url)
      .then((r) => {
        if (!r.ok) throw new Error(`${url}: HTTP ${r.status} (run pnpm ring-escape:render first)`);
        return r.text();
      })
      .then((text) => {
        if (!alive) return;
        setTrace(traceFromJson(text));
        continueRender(handle);
      })
      .catch((err) => cancelRender(err));
    return () => {
      alive = false;
    };
  }, [handle, slug]);
  return trace;
}

function Stage({ trace, props }: { trace: RingTrace; props: RingEscape3Props }) {
  const frame = useCurrentFrame();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const story = useMemo(() => storyOf(trace, props.sceneFrames, RING_FPS), [trace, props.sceneFrames]);
  const palette = useMemo(() => paletteOf(findLook(props.look)), [props.look]);
  const paint = useCallback(
    (ctx: CanvasRenderingContext2D, f: number) => paintRingEscape3(ctx, trace, story, f, { palette, standIn: props.standIn }),
    [trace, story, palette, props.standIn],
  );
  useLayoutEffect(() => {
    const ctx = canvasRef.current?.getContext("2d");
    if (!ctx) throw new Error("2D canvas context unavailable");
    // the end card covers the last 3 s; the scene holds its final frame underneath
    paint(ctx, Math.min(frame, props.sceneFrames));
  }, [frame, paint, props.sceneFrames]);
  return <canvas ref={canvasRef} width={W} height={H} style={{ width: "100%", height: "100%", display: "block" }} />;
}

/** The credit (or courtesy) line, small, on the repository end card. */
function EndCardCredit({ credit, sceneFrames }: { credit: string; sceneFrames: number }) {
  const frame = useCurrentFrame();
  if (!credit || frame < sceneFrames) return null;
  const opacity = interpolate(frame, [sceneFrames, sceneFrames + 10], [0, 0.82], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  return (
    <div
      style={{
        position: "absolute",
        left: 60,
        right: 60,
        top: 1500,
        textAlign: "center",
        fontFamily: theme.fontFamily,
        fontSize: 30,
        fontWeight: 600,
        lineHeight: 1.35,
        color: "#ffffff",
        opacity,
      }}
    >
      {credit.split(" / ").map((line, i) => (
        <div key={i}>{line}</div>
      ))}
    </div>
  );
}

/**
 * Ring escape, version 3, at 30 fps: canvas stage drawn from the simulated run, the mixed soundtrack (only for
 * the Studio: the render command renders this muted and muxes the soundtrack itself, so the audio is exactly
 * the mix it measured), the Oyren brand layer, the repository end card and the credit line on it.
 */
export function RingEscape3Shell(props: RingEscape3Props) {
  const { fps } = useVideoConfig();
  if (fps !== RING_FPS) throw new Error(`RingEscape3 must render at ${RING_FPS} fps (got ${fps})`);
  const ready = useBundledFonts(FONT_SPECS, "Load bundled font for ring-escape-3");
  const trace = useTrace(props.slug);
  return (
    <AbsoluteFill style={{ background: "#000000" }}>
      {ready && trace && (
        <>
          <Stage trace={trace} props={props} />
          <Audio src={staticFile(`generated/ring-escape-3/${props.slug}/mix.wav`)} />
          <OyrenBrandLayer topY={96} markHeight={30} footerY={1800} />
          <EndCardCredit credit={props.credit} sceneFrames={props.sceneFrames} />
        </>
      )}
    </AbsoluteFill>
  );
}
