import { theme } from "../theme.ts";

export const MEME_FONT_FAMILY = "Anton";
export const MEME_LABEL_FONT_FAMILY = theme.fontFamily;

export type MemeShape = "vertical" | "square" | "wide";
export type MemeFit = "crop" | "pad";
export type MemeTextStyle = "outline" | "box";
export type MemeAudioMode = "keep" | "drop";
export type MemeCorner = "tl" | "tr" | "bl" | "br";
export type MemeCaptionPosition = "top" | "center" | "bottom";
export type MemeLabelTheme = "dark" | "light";
export type MemeMediaKind = "image" | "video";

export interface MemeDimensions {
  readonly width: number;
  readonly height: number;
}

export interface MemeSafeZone {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

export const MEME_SHAPES: Record<MemeShape, MemeDimensions> = {
  vertical: { width: 1080, height: 1920 },
  square: { width: 1080, height: 1080 },
  wide: { width: 1920, height: 1080 },
} as const;

/**
 * Mobile-safe margins per shape.
 * Vertical (`1080 x 1920`) clears Instagram Reels / Threads top bar (`>= 220 px`)
 * and bottom caption / action stack (`>= 360 px`, aligned with `REEL_SAFE_BOUNDS`).
 */
export function getMemeSafeZone(shape: MemeShape): MemeSafeZone {
  const { width, height } = MEME_SHAPES[shape];
  if (shape === "vertical") {
    return { left: 72, top: 220, right: width - 72, bottom: height - 360 };
  }
  if (shape === "square") {
    return { left: 68, top: 68, right: width - 68, bottom: height - 68 };
  }
  return { left: 108, top: 68, right: width - 108, bottom: height - 68 };
}

export interface MemeCaption {
  readonly startSec: number;
  readonly endSec: number;
  readonly text: string;
  readonly position?: MemeCaptionPosition;
}

export interface MemeLabel {
  /** Normalized `0..1` fraction of canvas width, or pixel X when `> 1`. */
  readonly x: number;
  /** Normalized `0..1` fraction of canvas height, or pixel Y when `> 1`. */
  readonly y: number;
  readonly text: string;
  readonly startSec?: number;
  readonly endSec?: number;
  readonly theme?: MemeLabelTheme;
  /** Fraction of safe width allowed for the label box (default `0.42`). */
  readonly maxWidthFrac?: number;
}

export type MemeBaseProps = {
  /** Relative asset path under `public/` (for `staticFile`) or `http(s)://` URL. Empty renders a Studio grid. */
  src: string;
  mediaKind?: MemeMediaKind;
  shape: MemeShape;
  fit: MemeFit;
  /** Horizontal crop focal point `0..1` (default `0.5`). */
  cropX?: number;
  /** Vertical crop focal point `0..1` (default `0.5`). */
  cropY?: number;
  /** Background color behind padded media (`fit: "pad"`). */
  padColor?: string;
  top?: string;
  bottom?: string;
  labels?: readonly MemeLabel[];
  style?: MemeTextStyle;
  uppercase?: boolean;
  /** Optional small `oyren.ai` mark in a safe corner. */
  watermark?: boolean;
  watermarkCorner?: MemeCorner;
  /** Start time in seconds (frame seek for video stills; trim start for videos). */
  startSec?: number;
};

export type MemeImageProps = MemeBaseProps;

export type MemeVideoProps = MemeBaseProps & {
  endSec?: number;
  /** Explicit clip duration in seconds (used for still-image videos or probed full videos). */
  durationSec?: number;
  fps?: number;
  audio?: MemeAudioMode;
  captions?: readonly MemeCaption[];
  captionStyle?: MemeTextStyle;
};

export const MEME_DEFAULT_FPS = 30;

export const DEFAULT_MEME_IMAGE_PROPS: MemeImageProps = {
  src: "",
  mediaKind: "image",
  shape: "square",
  fit: "crop",
  cropX: 0.5,
  cropY: 0.5,
  padColor: theme.colors.background,
  top: "Closes the laptop lid",
  bottom: "Agent pauses mid-refactor",
  style: "outline",
  uppercase: false,
  watermark: true,
  watermarkCorner: "br",
};

export const DEFAULT_MEME_VIDEO_PROPS: MemeVideoProps = {
  src: "",
  mediaKind: "video",
  shape: "vertical",
  fit: "crop",
  cropX: 0.5,
  cropY: 0.5,
  padColor: theme.colors.background,
  style: "outline",
  captionStyle: "box",
  uppercase: false,
  audio: "keep",
  watermark: true,
  watermarkCorner: "br",
  fps: MEME_DEFAULT_FPS,
  startSec: 0,
  durationSec: 6,
  captions: [
    { startSec: 0, endSec: 3, text: "11:45 PM: one small refactor", position: "bottom" },
    { startSec: 3, endSec: 6, text: "7:00 AM: 14 open branches", position: "bottom" },
  ],
};

export function resolveMemeVideoTiming(props: MemeVideoProps): {
  fps: number;
  startSec: number;
  clipDurationSec: number;
  durationInFrames: number;
} {
  const fps = Math.max(1, Math.round(props.fps ?? MEME_DEFAULT_FPS));
  const startSec = Math.max(0, props.startSec ?? 0);

  let clipDurationSec: number;
  if (props.endSec !== undefined) {
    if (props.endSec <= startSec) {
      throw new RangeError(`endSec (${props.endSec}) must be greater than startSec (${startSec})`);
    }
    clipDurationSec = props.endSec - startSec;
  } else if (props.durationSec !== undefined && props.durationSec > 0) {
    clipDurationSec = props.mediaKind === "image"
      ? props.durationSec
      : Math.max(0.2, props.durationSec - startSec);
  } else {
    let maxEnd = 5;
    for (const c of props.captions ?? []) {
      if (c.endSec > maxEnd) maxEnd = c.endSec;
    }
    for (const l of props.labels ?? []) {
      if (l.endSec !== undefined && l.endSec > maxEnd) maxEnd = l.endSec;
    }
    clipDurationSec = maxEnd;
  }

  return {
    fps,
    startSec,
    clipDurationSec,
    durationInFrames: Math.max(1, Math.round(clipDurationSec * fps)),
  };
}

export function calculateMemeImageMetadata({ props }: { props: MemeImageProps }) {
  const dims = MEME_SHAPES[props.shape ?? "square"];
  return {
    width: dims.width,
    height: dims.height,
    fps: MEME_DEFAULT_FPS,
    durationInFrames: 1,
  };
}

export function calculateMemeVideoMetadata({ props }: { props: MemeVideoProps }) {
  const dims = MEME_SHAPES[props.shape ?? "vertical"];
  const timing = resolveMemeVideoTiming(props);
  return {
    width: dims.width,
    height: dims.height,
    fps: timing.fps,
    durationInFrames: timing.durationInFrames,
  };
}
