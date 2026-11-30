import { useLayoutEffect, useMemo, useRef, type CSSProperties } from "react";
import {
  AbsoluteFill,
  Img,
  OffthreadVideo,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { OYREN_BRAND } from "../brand/OyrenBrand.tsx";
import { useBundledFonts } from "../shared/useBundledFonts.ts";
import { theme } from "../theme.ts";
import {
  computeMemeLayout,
  computeWatermarkPlacement,
  createCanvasWidthMeasurer,
  paintMemeOverlay,
  resolvePadColor,
} from "./layout.ts";
import {
  getMemeSafeZone,
  MEME_FONT_FAMILY,
  MEME_LABEL_FONT_FAMILY,
  type MemeCorner,
  type MemeImageProps,
  type MemeShape,
  type MemeVideoProps,
} from "./types.ts";

const ANTON_FONT_SPECS = ["400 72px"] as const;
const INTER_FONT_SPECS = ["700 28px", "800 44px"] as const;

function resolveMediaSrc(src: string): string {
  const trimmed = src.trim();
  if (!trimmed) return "";
  if (/^(https?:|data:|blob:)/i.test(trimmed)) return trimmed;
  return staticFile(trimmed.replace(/^\/+/, ""));
}

function StudioFallbackBackdrop({ width, height }: { width: number; height: number }) {
  return (
    <AbsoluteFill
      style={{
        background:
          "radial-gradient(ellipse at 50% 42%, rgba(116,185,209,0.22), rgba(8,13,18,1) 70%)",
        backgroundColor: theme.colors.background,
      }}
    >
      <div
        style={{
          position: "absolute",
          inset: 0,
          backgroundImage:
            "linear-gradient(rgba(116,185,209,0.08) 1px, transparent 1px), " +
            "linear-gradient(90deg, rgba(116,185,209,0.08) 1px, transparent 1px)",
          backgroundSize: `${Math.round(width / 12)}px ${Math.round(width / 12)}px`,
        }}
      />
      <div
        style={{
          position: "absolute",
          left: "50%",
          top: "50%",
          transform: "translate(-50%, -50%)",
          color: "rgba(241,245,249,0.34)",
          fontFamily: theme.fontFamily,
          fontSize: Math.round(Math.min(width, height) * 0.03),
          fontWeight: 600,
          letterSpacing: 1,
          textTransform: "uppercase",
        }}
      >
        Pass --src to render your photo or clip
      </div>
    </AbsoluteFill>
  );
}

/** Pure view for the small `oyren.ai` corner badge (testable outside a Remotion timeline). */
export function OyrenMemeCornerMarkView({
  shape,
  width,
  height,
  corner = "br",
}: {
  shape: MemeShape;
  width: number;
  height: number;
  corner?: MemeCorner;
}) {
  const safe = getMemeSafeZone(shape);
  const placement = useMemo(
    () => computeWatermarkPlacement(shape, safe, corner),
    [shape, safe, corner],
  );

  const posStyle: CSSProperties = {
    position: "absolute",
    pointerEvents: "none",
    display: "inline-flex",
    alignItems: "center",
    gap: Math.max(8, Math.round(placement.fontSize * 0.36)),
    padding: `${Math.max(8, Math.round(placement.fontSize * 0.32))}px ${Math.max(15, Math.round(placement.fontSize * 0.62))}px`,
    borderRadius: 999,
    background: "rgba(8, 13, 18, 0.80)",
    border: "1.5px solid rgba(241, 245, 249, 0.24)",
    color: OYREN_BRAND.white,
    fontFamily: theme.fontFamily,
    fontSize: placement.fontSize,
    fontWeight: 700,
    letterSpacing: 0.3,
    lineHeight: 1.1,
    boxShadow: "0 4px 14px rgba(0, 0, 0, 0.35)",
  };

  if (corner === "tl" || corner === "bl") {
    posStyle.left = safe.left;
  } else {
    posStyle.right = width - safe.right;
  }
  if (corner === "tl" || corner === "tr") {
    posStyle.top = safe.top;
  } else {
    posStyle.bottom = height - safe.bottom;
  }

  const ringSize = Math.max(10, Math.round(placement.fontSize * 0.48));

  return (
    <div style={posStyle}>
      <span
        style={{
          width: ringSize,
          height: ringSize,
          borderRadius: 999,
          border: `${Math.max(2.5, Math.round(ringSize * 0.28))}px solid ${OYREN_BRAND.lime}`,
          boxSizing: "border-box",
          display: "inline-block",
          flexShrink: 0,
        }}
      />
      <span>{OYREN_BRAND.url}</span>
    </div>
  );
}

/** Small `oyren.ai` corner badge reusing `OYREN_BRAND` tokens strictly inside the safe zone. */
export function OyrenMemeCornerMark({
  shape,
  corner = "br",
}: {
  shape: MemeShape;
  corner?: MemeCorner;
}) {
  const { width, height } = useVideoConfig();
  return <OyrenMemeCornerMarkView shape={shape} width={width} height={height} corner={corner} />;
}

function MemeOverlayCanvas({
  props,
  timeSec,
  fontsReady,
}: {
  props: MemeVideoProps;
  timeSec: number;
  fontsReady: boolean;
}) {
  const { width, height } = useVideoConfig();
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useLayoutEffect(() => {
    if (!fontsReady) return;
    const ctx = canvasRef.current?.getContext("2d");
    if (!ctx) return;
    const layout = computeMemeLayout({
      shape: props.shape,
      top: props.top,
      bottom: props.bottom,
      captions: props.captions,
      labels: props.labels,
      style: props.style ?? "outline",
      captionStyle: props.captionStyle ?? "box",
      uppercase: props.uppercase ?? false,
      watermark: props.watermark ?? false,
      watermarkCorner: props.watermarkCorner ?? "br",
      timeSec,
      measure: createCanvasWidthMeasurer(ctx),
    });
    paintMemeOverlay(ctx, layout);
  }, [fontsReady, props, timeSec, width, height]);

  return (
    <AbsoluteFill style={{ pointerEvents: "none" }}>
      <canvas
        ref={canvasRef}
        width={width}
        height={height}
        style={{ width: "100%", height: "100%", display: "block" }}
      />
    </AbsoluteFill>
  );
}

function MemeMediaLayer({
  src,
  mediaKind,
  fit,
  cropX = 0.5,
  cropY = 0.5,
  startSec = 0,
  endSec,
  audio = "keep",
}: {
  src: string;
  mediaKind: "image" | "video";
  fit: "crop" | "pad";
  cropX?: number;
  cropY?: number;
  startSec?: number;
  endSec?: number;
  audio?: "keep" | "drop";
}) {
  const { width, height, fps } = useVideoConfig();
  const resolved = resolveMediaSrc(src);
  if (!resolved) {
    return <StudioFallbackBackdrop width={width} height={height} />;
  }

  const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
  const mediaStyle: CSSProperties = {
    width: "100%",
    height: "100%",
    objectFit: fit === "crop" ? "cover" : "contain",
    objectPosition: `${(clamp01(cropX) * 100).toFixed(2)}% ${(clamp01(cropY) * 100).toFixed(2)}%`,
    display: "block",
  };

  if (mediaKind === "video") {
    const startFrom = Math.max(0, Math.round(startSec * fps));
    const endAt = endSec !== undefined ? Math.max(startFrom + 1, Math.round(endSec * fps)) : undefined;
    return (
      <OffthreadVideo
        src={resolved}
        startFrom={startFrom}
        endAt={endAt}
        muted={audio === "drop"}
        style={mediaStyle}
      />
    );
  }

  return <Img src={resolved} style={mediaStyle} />;
}

/** Still meme composition (`PNG` / `JPEG`) from an image or a video frame at `startSec`. */
export function MemeImage(props: MemeImageProps) {
  const antonReady = useBundledFonts(ANTON_FONT_SPECS, "Load Anton font for MemeImage", MEME_FONT_FAMILY);
  const interReady = useBundledFonts(INTER_FONT_SPECS, "Load Inter font for MemeImage", MEME_LABEL_FONT_FAMILY);
  const fontsReady = antonReady && interReady;

  return (
    <AbsoluteFill style={{ backgroundColor: resolvePadColor(props.padColor), overflow: "hidden" }}>
      <MemeMediaLayer
        src={props.src}
        mediaKind={props.mediaKind ?? "image"}
        fit={props.fit}
        cropX={props.cropX}
        cropY={props.cropY}
        startSec={props.startSec ?? 0}
        audio="drop"
      />
      <MemeOverlayCanvas props={props} timeSec={0} fontsReady={fontsReady} />
      {props.watermark && fontsReady ? (
        <OyrenMemeCornerMark shape={props.shape} corner={props.watermarkCorner ?? "br"} />
      ) : null}
    </AbsoluteFill>
  );
}

/** Animated meme video composition (`MP4`, H.264 + AAC) with trimming, timed captions, and object labels. */
export function MemeVideo(props: MemeVideoProps) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const antonReady = useBundledFonts(ANTON_FONT_SPECS, "Load Anton font for MemeVideo", MEME_FONT_FAMILY);
  const interReady = useBundledFonts(INTER_FONT_SPECS, "Load Inter font for MemeVideo", MEME_LABEL_FONT_FAMILY);
  const fontsReady = antonReady && interReady;
  const timeSec = frame / fps;

  return (
    <AbsoluteFill style={{ backgroundColor: resolvePadColor(props.padColor), overflow: "hidden" }}>
      <MemeMediaLayer
        src={props.src}
        mediaKind={props.mediaKind ?? "video"}
        fit={props.fit}
        cropX={props.cropX}
        cropY={props.cropY}
        startSec={props.startSec ?? 0}
        endSec={props.endSec}
        audio={props.audio ?? "keep"}
      />
      <MemeOverlayCanvas props={props} timeSec={timeSec} fontsReady={fontsReady} />
      {props.watermark && fontsReady ? (
        <OyrenMemeCornerMark shape={props.shape} corner={props.watermarkCorner ?? "br"} />
      ) : null}
    </AbsoluteFill>
  );
}
