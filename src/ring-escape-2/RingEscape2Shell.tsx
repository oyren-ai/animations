import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { AbsoluteFill, Audio, cancelRender, continueRender, delayRender, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { OyrenBrandLayer, oyrenEndCardAudioVolume } from "../brand/OyrenBrand.tsx";
import { useBundledFonts } from "../shared/useBundledFonts.ts";
import { H, paintRingEscape2, storyOf, W } from "./paint.ts";
import { RING_FPS, SCENE_FRAMES, TRACE_FILE, traceFromJson, type RingTrace } from "./sim.ts";

export const RING_ESCAPE_2_ID = "RingEscapeNocturne";
export const RING_ESCAPE_2_SLUG = "ring-escape-nocturne";
/**
 * The same clip with the music removed: identical picture, identical bounce taps and escape chimes, and no
 * recording under them, so a song from the app's own library can be added on Instagram or TikTok. Only the
 * soundtrack file differs (scripts/generate-assets.ts writes it; see synthesizeRingEscape2Audio).
 */
export const RING_ESCAPE_2_NO_MUSIC_ID = "RingEscapeNocturneNoMusic";
export const RING_ESCAPE_2_NO_MUSIC_SLUG = "ring-escape-nocturne-no-music";

const FONT_SPECS = ["700 40px", "700 60px", "800 118px"] as const;

/** Loads the run simulated in Node by scripts/generate-assets.ts (see TRACE_FILE in sim.ts). */
function useTrace(): RingTrace | null {
  const [trace, setTrace] = useState<RingTrace | null>(null);
  const [handle] = useState(() => delayRender("Load ring-escape-2 trace"));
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
  const story = useMemo(() => storyOf(trace), [trace]);
  const paint = useCallback((ctx: CanvasRenderingContext2D, f: number) => paintRingEscape2(ctx, trace, story, f), [trace, story]);
  useLayoutEffect(() => {
    const ctx = canvasRef.current?.getContext("2d");
    if (!ctx) throw new Error("2D canvas context unavailable");
    // the end card covers the last 3 s; the scene holds its final frame underneath
    paint(ctx, Math.min(frame, SCENE_FRAMES));
  }, [frame, paint]);
  return <canvas ref={canvasRef} width={W} height={H} style={{ width: "100%", height: "100%", display: "block" }} />;
}

/**
 * Ring escape, second version, at 30 fps: canvas stage, the mixed soundtrack (a public-domain recording of
 * Chopin's Nocturne Op. 9 No. 2 whose volume follows the escapes, plus soft bounce sounds), the Oyren brand
 * layer kept small, and the repository end card. `audioSlug` names the soundtrack in public/generated/: the
 * default is the full mix; RingEscapeNocturneNoMusic passes the music-free one and nothing else changes.
 */
export function RingEscape2Shell({ audioSlug = RING_ESCAPE_2_SLUG }: { audioSlug?: string }) {
  const { fps, durationInFrames } = useVideoConfig();
  if (fps !== RING_FPS) throw new Error(`RingEscape2 must render at ${RING_FPS} fps (got ${fps})`);
  const ready = useBundledFonts(FONT_SPECS, "Load bundled font for ring-escape-2");
  const trace = useTrace();
  return (
    <AbsoluteFill style={{ background: "#000000" }}>
      {ready && trace && (
        <>
          <Stage trace={trace} />
          <Audio src={staticFile(`generated/${audioSlug}.wav`)} volume={(f) => oyrenEndCardAudioVolume(f, fps, durationInFrames)} />
          <OyrenBrandLayer topY={96} markHeight={30} footerY={1800} />
        </>
      )}
    </AbsoluteFill>
  );
}
