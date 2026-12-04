import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { AbsoluteFill, Audio, cancelRender, continueRender, delayRender, interpolate, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import type { CalculateMetadataFunction } from "remotion";
import { OyrenBrandLayer } from "../brand/OyrenBrand.tsx";
import { useBundledFonts } from "../shared/useBundledFonts.ts";
import { theme } from "../theme.ts";
import { DISCLAIMER, H, paintRingBattle, storyOf, W } from "./paint.ts";
import { battleFromJson, type BattleTrace } from "./sim.ts";

export const RING_BATTLE_ID = "RingBattle";
export const RING_BATTLE_FPS = 30;
export const END_CARD_SECONDS = 3;

/**
 * What the render command (scripts/ring-battle.ts) passes with --props. The trace and the soundtrack are written
 * by that command into public/generated/ring-battle/<slug>/ (not committed).
 */
export type RingBattleProps = {
  slug: string;
  sceneFrames: number;
  totalFrames: number;
  /** shown small on the end card; lines separated by " / " */
  credit: string;
  /** a visible label for test renders on stand-in audio, or null */
  standIn: string | null;
};

export const RING_BATTLE_DEFAULTS: RingBattleProps = {
  slug: "ring-battle-william-tell",
  sceneFrames: 1305,
  totalFrames: 1305 + END_CARD_SECONDS * RING_BATTLE_FPS,
  credit: "",
  standIn: null,
};

export const ringBattleMetadata: CalculateMetadataFunction<RingBattleProps> = ({ props }) => ({
  durationInFrames: props.totalFrames,
  fps: RING_BATTLE_FPS,
  width: W,
  height: H,
});

const FONT_SPECS = ["600 30px", "700 32px", "700 34px", "600 36px", "700 42px", "700 50px", "700 52px", "700 54px", "800 64px", "800 84px", "800 96px"] as const;

function useBattleTrace(slug: string): BattleTrace | null {
  const [trace, setTrace] = useState<BattleTrace | null>(null);
  const [handle] = useState(() => delayRender("Load ring-battle trace"));
  useEffect(() => {
    let alive = true;
    const url = staticFile(`generated/ring-battle/${slug}/trace.json`);
    fetch(url)
      .then((r) => {
        if (!r.ok) throw new Error(`${url}: HTTP ${r.status} (run pnpm ring-battle:render first)`);
        return r.text();
      })
      .then((text) => {
        if (!alive) return;
        setTrace(battleFromJson(text));
        continueRender(handle);
      })
      .catch((err) => cancelRender(err));
    return () => {
      alive = false;
    };
  }, [handle, slug]);
  return trace;
}

function Stage({ trace, props }: { trace: BattleTrace; props: RingBattleProps }) {
  const frame = useCurrentFrame();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const story = useMemo(() => storyOf(trace, props.sceneFrames, RING_BATTLE_FPS), [trace, props.sceneFrames]);
  const paint = useCallback((ctx: CanvasRenderingContext2D, f: number) => paintRingBattle(ctx, trace, story, f, { standIn: props.standIn }), [trace, story, props.standIn]);
  useLayoutEffect(() => {
    const ctx = canvasRef.current?.getContext("2d");
    if (!ctx) throw new Error("2D canvas context unavailable");
    // the end card covers the last 3 s; the scene holds its final frame underneath
    paint(ctx, Math.min(frame, props.sceneFrames));
  }, [frame, paint, props.sceneFrames]);
  return <canvas ref={canvasRef} width={W} height={H} style={{ width: "100%", height: "100%", display: "block" }} />;
}

/** The disclaimer and the credit (or courtesy) line, small, on the repository end card. */
function EndCardLines({ credit, sceneFrames }: { credit: string; sceneFrames: number }) {
  const frame = useCurrentFrame();
  if (frame < sceneFrames) return null;
  const opacity = interpolate(frame, [sceneFrames, sceneFrames + 10], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const base = { position: "absolute", left: 60, right: 60, textAlign: "center", fontFamily: theme.fontFamily, color: "#ffffff" } as const;
  return (
    <>
      <div style={{ ...base, top: 1380, fontSize: 36, fontWeight: 600, opacity: 0.86 * opacity }}>{DISCLAIMER}</div>
      {credit ? (
        <div style={{ ...base, top: 1500, fontSize: 30, fontWeight: 600, lineHeight: 1.35, opacity: 0.82 * opacity }}>
          {credit.split(" / ").map((line, i) => (
            <div key={i}>{line}</div>
          ))}
        </div>
      ) : null}
    </>
  );
}

/**
 * Ring battle at 30 fps: the canvas stage drawn from the simulated race, the mixed soundtrack (only for the Studio:
 * the render command renders this muted and muxes the soundtrack itself, so the audio is exactly the mix it
 * measured), the Oyren brand layer, the repository end card with the disclaimer and the credit line.
 */
export function RingBattleShell(props: RingBattleProps) {
  const { fps } = useVideoConfig();
  if (fps !== RING_BATTLE_FPS) throw new Error(`RingBattle must render at ${RING_BATTLE_FPS} fps (got ${fps})`);
  const ready = useBundledFonts(FONT_SPECS, "Load bundled font for ring-battle");
  const trace = useBattleTrace(props.slug);
  return (
    <AbsoluteFill style={{ background: "#000000" }}>
      {ready && trace && (
        <>
          <Stage trace={trace} props={props} />
          <Audio src={staticFile(`generated/ring-battle/${props.slug}/mix.wav`)} />
          <OyrenBrandLayer topY={96} markHeight={30} footerY={1800} />
          <EndCardLines credit={props.credit} sceneFrames={props.sceneFrames} />
        </>
      )}
    </AbsoluteFill>
  );
}
