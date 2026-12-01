import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { AbsoluteFill, Audio, cancelRender, continueRender, delayRender, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { OyrenBrandLayer, oyrenEndCardAudioVolume } from "../brand/OyrenBrand.tsx";
import { useBundledFonts } from "../shared/useBundledFonts.ts";
import { computeCamera, H, paintRingEscape, storyOf, W } from "./paint.ts";
import { RING_FPS, SCENE_FRAMES, TRACE_FILE, traceFromJson, type RingTrace } from "./sim.ts";

export const RING_ESCAPE_OWN_MUSIC_ID = "RingEscapeOwnMusic";
export const RING_ESCAPE_NO_MUSIC_ID = "RingEscapeNoMusic";
export const RING_ESCAPE_OWN_MUSIC_SLUG = "ring-escape-own-music";
export const RING_ESCAPE_NO_MUSIC_SLUG = "ring-escape-no-music";

const FONT_SPECS = ["700 34px", "900 52px", "900 70px", "900 132px"] as const;

/** Loads the run simulated in Node by scripts/generate-assets.ts (see TRACE_FILE in sim.ts). */
function useTrace(): RingTrace | null {
  const [trace, setTrace] = useState<RingTrace | null>(null);
  const [handle] = useState(() => delayRender("Load ring-escape trace"));
  useEffect(() => {
    let alive = true;
    fetch(staticFile(`generated/${TRACE_FILE}`))
      .then((r) => {
        if (!r.ok) throw new Error(`${TRACE_FILE}: HTTP ${r.status} (run pnpm assets)`);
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
  }, [handle]);
  return trace;
}

function Stage({ trace }: { trace: RingTrace }) {
  const frame = useCurrentFrame();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const model = useMemo(() => ({ trace, camera: computeCamera(trace), story: storyOf(trace) }), [trace]);
  const paint = useCallback(
    (ctx: CanvasRenderingContext2D, f: number) => paintRingEscape(ctx, model.trace, model.camera, model.story, f),
    [model],
  );
  useLayoutEffect(() => {
    const ctx = canvasRef.current?.getContext("2d");
    if (!ctx) throw new Error("2D canvas context unavailable");
    // the end card covers the last 3 s; the scene holds its final frame underneath
    paint(ctx, Math.min(frame, SCENE_FRAMES));
  }, [frame, paint]);
  return <canvas ref={canvasRef} width={W} height={H} style={{ width: "100%", height: "100%", display: "block" }} />;
}

export type RingEscapeProps = { music: boolean };

/** Ring escape at 30 fps: canvas stage, generated WAV (own music or effects only), Oyren brand layer and end card. */
export function RingEscapeShell({ music }: RingEscapeProps) {
  const { fps, durationInFrames } = useVideoConfig();
  if (fps !== RING_FPS) throw new Error(`RingEscape must render at ${RING_FPS} fps (got ${fps})`);
  const ready = useBundledFonts(FONT_SPECS, "Load bundled font for ring-escape");
  const trace = useTrace();
  const slug = music ? RING_ESCAPE_OWN_MUSIC_SLUG : RING_ESCAPE_NO_MUSIC_SLUG;
  return (
    <AbsoluteFill style={{ background: "#020407" }}>
      {ready && trace && (
        <>
          <Stage trace={trace} />
          <Audio src={staticFile(`generated/${slug}.wav`)} volume={(f) => oyrenEndCardAudioVolume(f, fps, durationInFrames)} />
          <OyrenBrandLayer />
        </>
      )}
    </AbsoluteFill>
  );
}
