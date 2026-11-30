import { useCallback, useLayoutEffect, useMemo, useRef } from "react";
import { AbsoluteFill, Audio, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { OyrenBrandLayer, oyrenEndCardAudioVolume } from "../brand/OyrenBrand.tsx";
import { useBundledFonts } from "../shared/useBundledFonts.ts";
import { H, paintPrimeSpiral, W } from "./paint.ts";
import { PRIME_FPS, SCENE_FRAMES, simulatePrimeSpiral, type PrimeSpiralTrace } from "./sim.ts";

export const PRIME_SPIRAL_ID = "PrimeSpiral";
export const PRIME_SPIRAL_SLUG = "prime-spiral";

const FONT_SPECS = ["600 34px", "700 40px", "800 60px", "900 72px"] as const;

function Stage() {
  const frame = useCurrentFrame();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const trace = useMemo<PrimeSpiralTrace>(() => simulatePrimeSpiral(), []);
  const paint = useCallback(
    (ctx: CanvasRenderingContext2D, f: number) => paintPrimeSpiral(ctx, trace, f),
    [trace],
  );
  useLayoutEffect(() => {
    const ctx = canvasRef.current?.getContext("2d");
    if (!ctx) throw new Error("2D canvas context unavailable");
    // the end card covers the last 3 s; the scene holds its final frame underneath
    paint(ctx, Math.min(frame, SCENE_FRAMES - 1));
  }, [frame, paint]);
  return <canvas ref={canvasRef} width={W} height={H} style={{ width: "100%", height: "100%", display: "block" }} />;
}

/** Ulam prime spiral at 30 fps: canvas stage, generated WAV, Oyren brand layer with the repository end card. */
export function PrimeSpiralShell() {
  const { fps, durationInFrames } = useVideoConfig();
  if (fps !== PRIME_FPS) throw new Error(`PrimeSpiral must render at ${PRIME_FPS} fps (got ${fps})`);
  const ready = useBundledFonts(FONT_SPECS, "Load bundled font for prime-spiral");
  return (
    <AbsoluteFill style={{ background: "#03070b" }}>
      {ready && (
        <>
          <Stage />
          <Audio
            src={staticFile(`generated/${PRIME_SPIRAL_SLUG}.wav`)}
            volume={(f) => oyrenEndCardAudioVolume(f, fps, durationInFrames)}
          />
          <OyrenBrandLayer />
        </>
      )}
    </AbsoluteFill>
  );
}
