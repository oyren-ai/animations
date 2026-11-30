import { useLayoutEffect, useMemo, useRef } from "react";
import { AbsoluteFill, Audio, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { OyrenBrandLayer, oyrenEndCardAudioVolume, type OyrenBrandLayerProps } from "../brand/OyrenBrand.tsx";
import { VIDEO } from "../settings.ts";
import { useBundledFonts } from "../shared/useBundledFonts.ts";

export interface CanvasSceneShellProps<TTrace> {
  readonly audioSlug: string;
  readonly background?: string;
  readonly fontSpecs: readonly string[];
  readonly fontLabel: string;
  readonly totalFrames: number;
  readonly simulate: () => TTrace;
  readonly paint: (ctx: CanvasRenderingContext2D, trace: TTrace, frame: number) => void;
  readonly brandProps?: OyrenBrandLayerProps;
  /** Frame rate the composition must run at (defaults to the library-wide VIDEO.fps). */
  readonly fps?: number;
}

function CanvasSceneStage<TTrace>({
  totalFrames,
  simulate,
  paint,
}: {
  totalFrames: number;
  simulate: () => TTrace;
  paint: (ctx: CanvasRenderingContext2D, trace: TTrace, frame: number) => void;
}) {
  const frame = useCurrentFrame();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const trace = useMemo(() => simulate(), [simulate]);

  useLayoutEffect(() => {
    const ctx = canvasRef.current?.getContext("2d");
    if (!ctx) throw new Error("2D canvas context unavailable");
    paint(ctx, trace, Math.min(frame, Math.max(0, totalFrames - 1)));
  }, [frame, paint, totalFrames, trace]);

  return (
    <canvas
      ref={canvasRef}
      width={VIDEO.width}
      height={VIDEO.height}
      style={{ width: "100%", height: "100%", display: "block" }}
    />
  );
}

/**
 * Shared 1080x1920 60 fps canvas composition shell:
 * leak-free bundled font gate -> full-bleed 2D canvas -> generated WAV with end-card fade -> OyrenBrandLayer.
 */
export function CanvasSceneShell<TTrace>({
  audioSlug,
  background = "#03070b",
  fontSpecs,
  fontLabel,
  totalFrames,
  simulate,
  paint,
  brandProps,
  fps: expectedFps = VIDEO.fps,
}: CanvasSceneShellProps<TTrace>) {
  const { fps, durationInFrames } = useVideoConfig();
  if (fps !== expectedFps) {
    throw new Error(`CanvasSceneShell (${audioSlug}) requires ${expectedFps} fps`);
  }
  const ready = useBundledFonts(fontSpecs, fontLabel);
  const endCardSeconds = brandProps?.endCardSeconds;

  return (
    <AbsoluteFill style={{ background }}>
      {ready && (
        <>
          <CanvasSceneStage totalFrames={totalFrames} simulate={simulate} paint={paint} />
          <Audio
            src={staticFile(`generated/${audioSlug}.wav`)}
            volume={(f) => oyrenEndCardAudioVolume(f, fps, durationInFrames, endCardSeconds)}
          />
          <OyrenBrandLayer {...brandProps} />
        </>
      )}
    </AbsoluteFill>
  );
}
