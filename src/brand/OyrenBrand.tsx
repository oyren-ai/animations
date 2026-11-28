import { useEffect, useState, type CSSProperties } from "react";
import {
  AbsoluteFill,
  cancelRender,
  continueRender,
  delayRender,
  interpolate,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { VIDEO } from "../settings.ts";
import { theme } from "../theme.ts";

/**
 * Oyren brand layer for the vertical clips. This is ONE shared file: keep it consistent across every branch.
 * The wordmark paths are the official logo, copied from docs/oyren-button.svg (lime O, white YREN).
 * Layout is symmetric about x = width / 2. Defaults assume a 1080 x 1920 frame whose title starts near y = 190.
 * Every clip ends with the "Open this in OYREN" pill followed by the 3-second repository end card.
 */
export const OYREN_BRAND = {
  lime: "#c8ff00",
  white: "#ffffff",
  ink: "#03080a",
  url: "oyren.ai",
  ctaLead: "Open this in",
  repoSlug: "oyren-ai/animations",
  repoUrl: "github.com/oyren-ai/animations",
  attribution: "Built with Oyren · oyren.ai",
  endCardSeconds: 3,
  endCardTransitionSeconds: 0.35,
  endCardAudioFadeSeconds: 2.0,
  markWidth: 595.49,
  markHeight: 66.93,
} as const;

/** Exact frame count (at 60 fps) appended to compositions for the shared repository end card. */
export const OYREN_END_CARD_FRAMES = VIDEO.fps * OYREN_BRAND.endCardSeconds;

export const WORDMARK_PATHS: ReadonlyArray<{ d: string; fill: string }> = [
  { d: "M33.4337 0H95.0688C103.936 1.32263e-07 112.44 3.52598 118.71 9.80227C124.98 16.0786 128.503 24.591 128.503 33.467C128.503 42.3431 124.98 50.8555 118.71 57.1318C112.44 63.4081 103.936 66.9341 95.0688 66.9341H33.4337C24.5665 66.9341 16.0625 63.4081 9.7925 57.1318C3.52247 50.8555 0 42.3431 0 33.467C0 24.591 3.52247 16.0786 9.7925 9.80227C16.0625 3.52598 24.5665 1.32263e-07 33.4337 0ZM42.0256 21.0312H86.477C89.7719 21.0312 92.9318 22.3414 95.2617 24.6736C97.5915 27.0057 98.9004 30.1689 98.9004 33.467C98.9004 36.7652 97.5915 39.9283 95.2617 42.2605C92.9318 44.5927 89.7719 45.9029 86.477 45.9029H42.0256C38.7307 45.9029 35.5707 44.5927 33.2409 42.2605C30.911 39.9283 29.6021 36.7652 29.6021 33.467C29.6021 30.1689 30.911 27.0057 33.2409 24.6736C35.5707 22.3414 38.7307 21.0312 42.0256 21.0312Z", fill: OYREN_BRAND.lime },
  { d: "M191.178 65.4711H162.86V42.4282L120.383 1.46307H155.735L177.019 22.5857L198.303 1.46307H233.655L191.178 42.4282V65.4711Z", fill: OYREN_BRAND.white },
  { d: "M266.907 65.4711H238.588V1.46307H329.663C336.179 1.46307 341.173 2.91087 344.644 5.80647C348.116 8.70207 349.851 12.6797 349.851 17.7394C349.851 21.6408 348.664 24.8108 346.289 27.2492C343.914 29.6876 340.199 31.364 335.144 32.2784V34.1072C340.686 34.5948 344.858 36.1646 347.659 38.8163C350.46 41.4681 351.861 44.8971 351.861 49.1033V65.4711H322.264V50.0177C322.264 48.9204 321.929 48.0365 321.259 47.366C320.589 46.6954 319.676 46.3601 318.519 46.3601H266.907V65.4711ZM266.907 20.9398H316.692C317.727 20.9398 318.61 21.2751 319.341 21.9456C320.072 22.6162 320.437 23.622 320.437 24.9632C320.437 26.1824 320.102 27.1577 319.432 27.8892C318.762 28.6208 317.849 28.9865 316.692 28.9865H266.907V20.9398Z", fill: OYREN_BRAND.white },
  { d: "M473.355 65.4711H360.083V1.46307H473.355V19.934H388.401V25.6032H463.489V41.3309H388.401V47.0002H473.355V65.4711Z", fill: OYREN_BRAND.white },
  { d: "M510.533 65.4711H482.215V1.46307H510.168L567.17 36.7589V1.46307H595.488V65.4711H567.535L510.533 30.1752V65.4711Z", fill: OYREN_BRAND.white },
];

const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
const easeOut = (v: number) => 1 - (1 - Math.max(0, Math.min(1, v))) ** 3;
const cosineFade = (v: number) => 0.5 + 0.5 * Math.cos(Math.PI * Math.max(0, Math.min(1, v)));

export function OyrenWordmark({ height, style }: { height: number; style?: CSSProperties }) {
  const width = (height * OYREN_BRAND.markWidth) / OYREN_BRAND.markHeight;
  return (
    <svg
      width={width}
      height={height}
      viewBox={"0 0 " + OYREN_BRAND.markWidth + " " + OYREN_BRAND.markHeight}
      role="img"
      aria-label="Oyren"
      style={{ display: "block", ...style }}
    >
      {WORDMARK_PATHS.map((p, i) => (
        <path key={i} d={p.d} fill={p.fill} fillRule="evenodd" clipRule="evenodd" />
      ))}
    </svg>
  );
}

/**
 * Smooth cosine audio fade-out multiplier during the repository end card window.
 * Keeps volume at 1.0 throughout the scene and CTA pill, then fades smoothly to 0 under the card.
 */
export function oyrenEndCardAudioVolume(
  frame: number,
  fps: number,
  durationInFrames: number,
  endCardSeconds: number = OYREN_BRAND.endCardSeconds,
): number {
  if (endCardSeconds <= 0) return 1;
  const t = frame / fps;
  const endCardStart = Math.max(0, durationInFrames / fps - endCardSeconds);
  if (t <= endCardStart) return 1;
  const fadeDur = Math.min(OYREN_BRAND.endCardAudioFadeSeconds, endCardSeconds);
  return cosineFade((t - endCardStart) / Math.max(0.05, fadeDur));
}

export type OyrenRepoEndCardProps = {
  /** Frame relative to the start of the end card (0..durationSeconds*fps). */
  frame: number;
  fps?: number;
  /** Duration of the end card in seconds (defaults to 3). */
  durationSeconds?: number;
  /** Overall opacity of the backdrop layer (used to fade over a finished scene). */
  backdropOpacity?: number;
  /** Show the top Oyren wordmark inside the standalone card (false when OyrenBrandLayer already draws it). */
  showWordmark?: boolean;
  topY?: number;
  markHeight?: number;
};

/**
 * Shared 3-second repository end card (1080 x 1920, phone-readable, symmetric about x = 540).
 * States only where the library lives (`oyren-ai/animations`, `github.com/oyren-ai/animations`,
 * `Built with Oyren · oyren.ai`) without claiming a specific draft clip is already on main.
 */
export function OyrenRepoEndCardView({
  frame,
  fps = VIDEO.fps,
  backdropOpacity = 1,
  showWordmark = false,
  topY = 112,
  markHeight = 50,
}: OyrenRepoEndCardProps) {
  const C = theme.colors;
  const t = Math.max(0, frame) / fps;
  const enter = (delay: number): CSSProperties => {
    const p = easeOut(interpolate(t, [delay, delay + 0.42], [0, 1], clamp));
    const drift = Math.sin(t * 1.4) * 1.5;
    return {
      opacity: p,
      transform: "translateY(" + ((1 - p) * 24 + drift) + "px) scale(" + (0.96 + 0.04 * p) + ")",
    };
  };
  const row: CSSProperties = {
    position: "absolute",
    left: 0,
    right: 0,
    display: "flex",
    justifyContent: "center",
    pointerEvents: "none",
  };

  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        pointerEvents: "none",
        fontFamily: theme.fontFamily,
        opacity: backdropOpacity,
        background: C.background,
        color: OYREN_BRAND.white,
        overflow: "hidden",
      }}
    >
      {/* Ambient radial depth matching the older Oyren end card look */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          background:
            "radial-gradient(ellipse at 50% 45%, rgba(116,185,209,0.16), rgba(8,13,18,0) 64%), radial-gradient(ellipse at 50% 48%, rgba(200,255,0,0.06), rgba(8,13,18,0) 48%)",
        }}
      />
      <div
        style={{
          position: "absolute",
          inset: 0,
          backgroundImage: "repeating-linear-gradient(0deg, rgba(0,0,0,0) 0px 3px, " + C.grain + " 3px 4px)",
          opacity: 0.22,
        }}
      />
      <div
        style={{
          position: "absolute",
          inset: 0,
          background: "radial-gradient(ellipse at center, rgba(0,0,0,0) 48%, rgba(0,0,0,0.42) 100%)",
        }}
      />

      {showWordmark ? (
        <div style={{ ...row, top: topY - markHeight / 2 }}>
          <OyrenWordmark height={markHeight} style={{ filter: "drop-shadow(0 3px 8px rgba(0,0,0,0.55))" }} />
        </div>
      ) : null}

      {/* Phone-readable centered repository lockup, safely clear of bottom/side social app chrome */}
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          top: 0,
          bottom: 140,
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          alignItems: "center",
          textAlign: "center",
          gap: 36,
          padding: "0 56px",
          boxSizing: "border-box",
        }}
      >
        <div
          style={{
            ...enter(0.02),
            width: 84,
            height: 5,
            borderRadius: 999,
            background: OYREN_BRAND.lime,
            boxShadow: "0 0 22px rgba(200,255,0,0.45)",
          }}
        />
        <div
          style={{
            ...enter(0.06),
            fontSize: 78,
            fontWeight: 800,
            letterSpacing: -1.8,
            lineHeight: 1.08,
            color: OYREN_BRAND.white,
            whiteSpace: "nowrap",
            textShadow: "0 6px 26px rgba(0,0,0,0.55)",
          }}
        >
          {OYREN_BRAND.repoSlug}
        </div>
        <div
          style={{
            ...enter(0.14),
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            fontSize: 44,
            fontWeight: 700,
            letterSpacing: -0.6,
            lineHeight: 1.15,
            color: OYREN_BRAND.lime,
            whiteSpace: "nowrap",
            padding: "22px 46px",
            borderRadius: 999,
            background: "rgba(16,27,36,0.94)",
            border: "2.5px solid rgba(200,255,0,0.52)",
            boxShadow: "0 12px 36px rgba(0,0,0,0.45)",
          }}
        >
          {OYREN_BRAND.repoUrl}
        </div>
        <div
          style={{
            ...enter(0.22),
            fontSize: 34,
            fontWeight: 500,
            letterSpacing: 0.3,
            color: C.muted,
            whiteSpace: "nowrap",
          }}
        >
          {OYREN_BRAND.attribution}
        </div>
      </div>
    </div>
  );
}

let endCardFontsPromise: Promise<FontFace[][]> | undefined;
function ensureEndCardFontsLoaded() {
  const family = JSON.stringify(theme.fontFamily);
  endCardFontsPromise ??= Promise.all([
    document.fonts.load("500 34px " + family),
    document.fonts.load("700 44px " + family),
    document.fonts.load("800 78px " + family),
  ]);
  return endCardFontsPromise;
}

/** Standalone Remotion composition for rendering the shared 3-second repository end card. */
export function OyrenRepoEndCardComposition() {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const [ready, setReady] = useState(false);
  const [handle] = useState(() => delayRender("Load bundled font for OyrenRepoEndCard"));

  useEffect(() => {
    ensureEndCardFontsLoaded()
      .then((sets) => {
        if (!sets.every((s) => s.length > 0)) {
          throw new Error("Bundled font failed to load for OyrenRepoEndCard");
        }
        setReady(true);
        continueRender(handle);
      })
      .catch(cancelRender);
  }, [handle]);

  return (
    <AbsoluteFill style={{ background: theme.colors.background }}>
      {ready ? (
        <OyrenRepoEndCardView
          frame={frame}
          fps={fps}
          durationSeconds={durationInFrames / fps}
          showWordmark={true}
        />
      ) : null}
    </AbsoluteFill>
  );
}

export type OyrenBrandLayerProps = {
  /** Centre line of the top wordmark, px from the top. */
  topY?: number;
  /** Height of the top wordmark in px (50 is about 445 px wide). */
  markHeight?: number;
  /** Centre line of the footer url and of the closing pill, px from the top. */
  footerY?: number;
  /** The closing "Open this in Oyren" pill replaces the plain url during the last this many seconds before the end card. */
  ctaSeconds?: number;
  /** Duration of the shared repository end card at the very end of the clip (0 disables it). */
  endCardSeconds?: number;
  /** false leaves out the footer url and the closing pill, so only the top wordmark (and end card if enabled) remain. */
  footer?: boolean;
};

/** Pure frame input, so it also renders outside a Remotion timeline (tests, stills). */
export function OyrenBrandLayerView({
  frame,
  fps,
  durationInFrames,
  topY = 112,
  markHeight = 50,
  footerY = 1768,
  ctaSeconds = 2.5,
  endCardSeconds = OYREN_BRAND.endCardSeconds,
  footer = true,
}: OyrenBrandLayerProps & { frame: number; fps: number; durationInFrames: number }) {
  const t = frame / fps;
  const totalSec = durationInFrames / fps;
  const activeEndCardSec = Math.max(0, endCardSeconds);
  const endCardStart = Math.max(0, totalSec - activeEndCardSec);
  const ctaStart = Math.max(0, endCardStart - ctaSeconds);

  const urlOpacity = 1 - interpolate(t, [ctaStart - 0.2, ctaStart + 0.1], [0, 1], clamp);
  const pillIn = easeOut(interpolate(t, [ctaStart, ctaStart + 0.35], [0, 1], clamp));
  const endCardFade =
    activeEndCardSec > 0
      ? easeOut(interpolate(t, [endCardStart, endCardStart + OYREN_BRAND.endCardTransitionSeconds], [0, 1], clamp))
      : 0;
  const pillOpacity = pillIn * (1 - endCardFade);
  const endCardLocalFrame = Math.max(0, frame - Math.round(endCardStart * fps));

  const row: CSSProperties = {
    position: "absolute",
    left: 0,
    right: 0,
    display: "flex",
    justifyContent: "center",
    pointerEvents: "none",
  };

  return (
    <div style={{ position: "absolute", inset: 0, pointerEvents: "none", fontFamily: theme.fontFamily }}>
      {footer && endCardFade < 0.999 ? (
        <>
          <div
            style={{
              ...row,
              top: footerY - 20,
              height: 40,
              alignItems: "center",
              opacity: urlOpacity * (1 - endCardFade),
              fontSize: 30,
              fontWeight: 600,
              letterSpacing: 0.5,
              color: "rgba(241,245,249,0.92)",
              textShadow: "0 2px 6px rgba(0,0,0,0.6)",
            }}
          >
            {OYREN_BRAND.url}
          </div>
          {pillOpacity > 0.001 ? (
            <div style={{ ...row, top: footerY - 56, height: 112, alignItems: "center" }}>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 22,
                  height: 112,
                  padding: "0 44px",
                  boxSizing: "border-box",
                  borderRadius: 26,
                  background: "rgba(3,8,10,0.94)",
                  border: "3px solid rgba(200,255,0,0.55)",
                  color: OYREN_BRAND.white,
                  fontSize: 40,
                  fontWeight: 700,
                  whiteSpace: "nowrap",
                  opacity: pillOpacity,
                  transform: "translateY(" + (1 - pillIn) * 14 + "px) scale(" + (0.94 + 0.06 * pillIn) + ")",
                }}
              >
                <span>{OYREN_BRAND.ctaLead}</span>
                <OyrenWordmark height={40} />
              </div>
            </div>
          ) : null}
        </>
      ) : null}

      {activeEndCardSec > 0 && endCardFade > 0.001 ? (
        <OyrenRepoEndCardView
          frame={endCardLocalFrame}
          fps={fps}
          durationSeconds={activeEndCardSec}
          backdropOpacity={endCardFade}
          showWordmark={false}
          topY={topY}
          markHeight={markHeight}
        />
      ) : null}

      {/* Top wordmark stays rock-steady on top of both the scene and the closing repository end card */}
      <div style={{ ...row, top: topY - markHeight / 2 }}>
        <OyrenWordmark height={markHeight} style={{ filter: "drop-shadow(0 3px 8px rgba(0,0,0,0.55))" }} />
      </div>
    </div>
  );
}

/** Put this as the LAST child of a composition so it sits on top of the scene. */
export function OyrenBrandLayer(props: OyrenBrandLayerProps) {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  return <OyrenBrandLayerView {...props} frame={frame} fps={fps} durationInFrames={durationInFrames} />;
}
