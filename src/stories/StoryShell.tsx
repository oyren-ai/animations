import type { CSSProperties } from "react";
import {
  AbsoluteFill,
  Audio,
  OffthreadVideo,
  Sequence,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { OyrenWordmark } from "../brand/OyrenBrand.tsx";
import { useBundledFonts } from "../shared/useBundledFonts.ts";
import { easeOut, theme } from "../theme.ts";
import { getStoryBySlug } from "./catalog.ts";
import type { StoryCaptionSpec, StoryDefinition, StoryShellProps, StoryShotSpec } from "./types.ts";

export const STORY_SAFE_BOUNDS = {
  left: 60,
  right: 900,
  top: 220,
  bottom: 1560,
} as const;

export const STORY_SHOT_FRAME = {
  left: 60,
  top: 294,
  width: 960,
  height: 900,
  bottom: 1194,
  radius: 28,
} as const;

export const STORY_CAPTION_PANEL = {
  left: 60,
  top: 1246,
  width: 840,
  height: 300,
  paddingX: 28,
  paddingY: 22,
  minFontSize: 56,
  defaultFontSize: 58,
  maxLines: 2,
} as const;

const STORY_COLORS = {
  background: "#080d12",
  shotBackdrop: "#05090e",
  shotBorder: "rgba(116,185,209,0.34)",
  captionFill: "rgba(6,11,16,0.92)",
  captionBorder: "rgba(200,255,0,0.34)",
  revealBorder: "rgba(248,113,113,0.68)",
  badgeFill: "rgba(16,27,36,0.94)",
  badgeBorder: "rgba(200,255,0,0.52)",
  labelFill: "rgba(5,9,14,0.88)",
  labelBorder: "rgba(241,245,249,0.22)",
  ink: "#f8fafc",
  softInk: "rgba(241,245,249,0.84)",
  muted: "rgba(241,245,249,0.52)",
  lime: "#c8ff00",
  red: "#f87171",
} as const;

const FONT_SPECS = [
  "500 26px",
  "600 22px",
  "700 24px",
  "700 28px",
  "700 44px",
  "800 56px",
  "800 58px",
  "800 60px",
] as const;

const SANS = `"${theme.fontFamily}", Inter, sans-serif`;

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);

export interface CaptionWordMark {
  readonly text: string;
  readonly startSec: number;
  readonly endSec: number;
}

export interface LayoutCaptionResult {
  readonly lines: readonly (readonly CaptionWordMark[])[];
  readonly fontSize: number;
}

/**
 * Split a caption cleanly into 1 or 2 balanced lines at >= 56 px inside the 840 px safe panel,
 * assigning smooth proportional word highlight timings across [startSec, endSec].
 */
export function layoutStoryCaption(cue: StoryCaptionSpec): LayoutCaptionResult {
  const rawWords = cue.text.trim().split(/\s+/).filter(Boolean);
  const weights = rawWords.map((w) => Math.max(2, w.replace(/[.,:;!?"']/g, "").length));
  const totalWeight = Math.max(1, weights.reduce((a, b) => a + b, 0));
  const dur = Math.max(0.2, cue.endSec - cue.startSec);

  let cursor = cue.startSec;
  const words: CaptionWordMark[] = rawWords.map((text, idx) => {
    const startSec = cursor;
    cursor += (dur * weights[idx]) / totalWeight;
    const endSec = idx === rawWords.length - 1 ? cue.endSec : cursor;
    return { text, startSec, endSec };
  });

  const fullChars = cue.text.length;
  // Choose balanced 1-line or 2-line split so lines stay well inside inner width (784 px)
  const innerWidthPx = STORY_CAPTION_PANEL.width - STORY_CAPTION_PANEL.paddingX * 2;
  const estimateLinePx = (ws: readonly CaptionWordMark[], fs: number) =>
    ws.map((w) => w.text).join(" ").length * fs * 0.56;

  let lines: CaptionWordMark[][];
  if (words.length <= 3 && fullChars <= 20) {
    lines = [words];
  } else {
    // Pick split index minimizing max(line1Len, line2Len)
    let bestSplit = Math.ceil(words.length / 2);
    let bestScore = Infinity;
    for (let s = 1; s < words.length; s++) {
      const l1 = words.slice(0, s).map((w) => w.text).join(" ").length;
      const l2 = words.slice(s).map((w) => w.text).join(" ").length;
      const score = Math.max(l1, l2) + Math.abs(l1 - l2) * 0.15;
      if (score < bestScore) {
        bestScore = score;
        bestSplit = s;
      }
    }
    lines = [words.slice(0, bestSplit), words.slice(bestSplit)];
  }

  let fontSize = STORY_CAPTION_PANEL.defaultFontSize;
  const maxLinePxAt = (fs: number) => Math.max(...lines.map((ln) => estimateLinePx(ln, fs)));
  while (fontSize > STORY_CAPTION_PANEL.minFontSize && maxLinePxAt(fontSize) > innerWidthPx) {
    fontSize -= 2;
  }
  return { lines, fontSize };
}

function BrandBackdrop() {
  return (
    <AbsoluteFill style={{ background: STORY_COLORS.background, overflow: "hidden" }}>
      <div
        style={{
          position: "absolute",
          inset: 0,
          background:
            "radial-gradient(ellipse at 50% 34%, rgba(116,185,209,0.14), rgba(8,13,18,0) 64%), radial-gradient(ellipse at 50% 56%, rgba(200,255,0,0.05), rgba(8,13,18,0) 50%)",
        }}
      />
      <div
        style={{
          position: "absolute",
          inset: 0,
          backgroundImage: `repeating-linear-gradient(0deg, rgba(0,0,0,0) 0px 3px, ${theme.colors.grain} 3px 4px)`,
          opacity: 0.2,
        }}
      />
      <div
        style={{
          position: "absolute",
          inset: 0,
          background: "radial-gradient(ellipse at center, rgba(0,0,0,0) 48%, rgba(0,0,0,0.44) 100%)",
        }}
      />
    </AbsoluteFill>
  );
}

function ShotFrameLayer({
  shot,
  mediaBase,
  fps,
}: {
  shot: StoryShotSpec;
  mediaBase: string;
  fps: number;
}) {
  const localFrame = useCurrentFrame();
  const enterOpacity = 0.88 + 0.12 * easeOut(localFrame / 3);
  const srcPath = `${mediaBase}/${shot.file}`;

  return (
    <>
      <div
        style={{
          position: "absolute",
          left: STORY_SHOT_FRAME.left,
          top: STORY_SHOT_FRAME.top,
          width: STORY_SHOT_FRAME.width,
          height: STORY_SHOT_FRAME.height,
          borderRadius: STORY_SHOT_FRAME.radius,
          overflow: "hidden",
          background: STORY_COLORS.shotBackdrop,
          border: `2px solid ${STORY_COLORS.shotBorder}`,
          boxShadow: "0 24px 64px rgba(0,0,0,0.56)",
          opacity: enterOpacity,
        }}
      >
        <OffthreadVideo
          src={staticFile(srcPath)}
          startFrom={Math.max(0, Math.round((shot.sourceInSec ?? 0) * fps))}
          muted
          style={{
            width: STORY_SHOT_FRAME.width,
            height: STORY_SHOT_FRAME.height,
            objectFit: "cover",
            display: "block",
          }}
        />
      </div>

      {/* Label strictly below the shot frame so it never covers any terminal/browser content */}
      <div
        style={{
          position: "absolute",
          left: STORY_SHOT_FRAME.left + 4,
          top: STORY_SHOT_FRAME.bottom + 6,
          padding: "6px 14px",
          borderRadius: 10,
          background: STORY_COLORS.labelFill,
          border: `1px solid ${STORY_COLORS.labelBorder}`,
          color: STORY_COLORS.softInk,
          fontFamily: SANS,
          fontSize: 22,
          fontWeight: 600,
          letterSpacing: 0.2,
          lineHeight: 1.15,
          opacity: enterOpacity,
        }}
      >
        {shot.label}
      </div>
    </>
  );
}

function CountdownBadge({ story, t }: { story: StoryDefinition; t: number }) {
  const cd = story.countdown;
  if (!cd || t < cd.startSec || t >= cd.endSec) return null;
  const elapsed = t - cd.startSec;
  const idx = Math.min(cd.counts.length - 1, Math.floor(elapsed));
  const value = cd.counts[idx];
  const frac = elapsed - Math.floor(elapsed);
  const pulse = 1 + 0.08 * Math.exp(-frac * 9);

  return (
    <div
      style={{
        position: "absolute",
        right: 60,
        top: STORY_SHOT_FRAME.bottom + 4,
        height: 40,
        padding: "0 18px",
        borderRadius: 999,
        background: "rgba(16,27,36,0.95)",
        border: `2px solid ${STORY_COLORS.lime}`,
        display: "inline-flex",
        alignItems: "center",
        gap: 10,
        fontFamily: SANS,
        fontSize: 22,
        fontWeight: 800,
        color: STORY_COLORS.lime,
        transform: `scale(${pulse.toFixed(4)})`,
        boxShadow: "0 8px 24px rgba(0,0,0,0.45)",
      }}
    >
      <span
        style={{
          width: 10,
          height: 10,
          borderRadius: 999,
          background: STORY_COLORS.lime,
          opacity: frac < 0.35 ? 1 : 0.4,
        }}
      />
      <span>{value}s</span>
    </div>
  );
}

function CaptionPanelLayer({ cue, t }: { cue: StoryCaptionSpec; t: number }) {
  const layout = layoutStoryCaption(cue);
  const fadeIn = clamp01((t - cue.startSec + 0.03) / 0.1);
  const fadeOut = clamp01((cue.endSec - t) / 0.1);
  const opacity = Math.min(fadeIn, fadeOut);
  const isReveal = cue.tone === "reveal";
  const isPunchline = cue.tone === "punchline";

  return (
    <div
      style={{
        position: "absolute",
        left: STORY_CAPTION_PANEL.left,
        top: STORY_CAPTION_PANEL.top,
        width: STORY_CAPTION_PANEL.width,
        height: STORY_CAPTION_PANEL.height,
        borderRadius: 32,
        background: STORY_COLORS.captionFill,
        border: `2px solid ${isReveal ? STORY_COLORS.revealBorder : STORY_COLORS.captionBorder}`,
        boxShadow: "0 18px 46px rgba(0,0,0,0.5)",
        display: "flex",
        flexDirection: "column",
        justifyContent: "center",
        alignItems: "center",
        padding: `${STORY_CAPTION_PANEL.paddingY}px ${STORY_CAPTION_PANEL.paddingX}px`,
        boxSizing: "border-box",
        opacity,
      }}
    >
      {layout.lines.map((line, lineIdx) => (
        <div
          key={lineIdx}
          style={{
            display: "flex",
            flexDirection: "row",
            justifyContent: "center",
            alignItems: "baseline",
            flexWrap: "nowrap",
            gap: Math.round(layout.fontSize * 0.25),
            fontFamily: SANS,
            fontSize: layout.fontSize,
            fontWeight: 800,
            lineHeight: 1.2,
            letterSpacing: -0.8,
            whiteSpace: "nowrap",
          }}
        >
          {line.map((word, wordIdx) => {
            const isActive = t >= word.startSec && t < word.endSec;
            const isPast = t >= word.endSec;
            const color = isActive
              ? STORY_COLORS.lime
              : isPast
                ? isPunchline
                  ? STORY_COLORS.lime
                  : STORY_COLORS.ink
                : STORY_COLORS.muted;
            return (
              <span
                key={`${word.text}-${wordIdx}`}
                style={{
                  color,
                  textShadow: isActive ? "0 0 24px rgba(200,255,0,0.34)" : "0 2px 8px rgba(0,0,0,0.5)",
                }}
              >
                {word.text}
              </span>
            );
          })}
        </div>
      ))}
    </div>
  );
}

function StoryCloseCard({
  story,
  localSec,
  voiceoverDisclosure,
}: {
  story: StoryDefinition;
  localSec: number;
  voiceoverDisclosure: boolean;
}) {
  if (localSec < 0) return null;
  const backdropOpacity = easeOut(localSec / 0.28);
  const enter = (delaySec: number): CSSProperties => {
    const p = easeOut((localSec - delaySec) / 0.36);
    return {
      opacity: p,
      transform: `translateY(${((1 - p) * 24).toFixed(1)}px) scale(${(0.96 + 0.04 * p).toFixed(4)})`,
    };
  };

  return (
    <AbsoluteFill style={{ opacity: backdropOpacity, pointerEvents: "none" }}>
      <BrandBackdrop />
      <div
        style={{
          position: "absolute",
          left: 0,
          top: STORY_SAFE_BOUNDS.top,
          width: 1080,
          height: STORY_SAFE_BOUNDS.bottom - STORY_SAFE_BOUNDS.top,
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          alignItems: "center",
          textAlign: "center",
          gap: 38,
          fontFamily: SANS,
        }}
      >
        <div style={enter(0.02)}>
          <OyrenWordmark height={64} style={{ filter: "drop-shadow(0 6px 24px rgba(0,0,0,0.55))" }} />
        </div>

        <div
          style={{
            ...enter(0.08),
            width: 88,
            height: 5,
            borderRadius: 999,
            background: STORY_COLORS.lime,
            boxShadow: "0 0 22px rgba(200,255,0,0.45)",
          }}
        />

        <div
          style={{
            ...enter(0.14),
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: 6,
            fontSize: 60,
            fontWeight: 800,
            letterSpacing: -1.2,
            lineHeight: 1.18,
            color: STORY_COLORS.ink,
            textShadow: "0 4px 18px rgba(0,0,0,0.45)",
          }}
        >
          <span>{story.closeTaglineLines[0]}</span>
          <span style={{ color: STORY_COLORS.lime }}>{story.closeTaglineLines[1]}</span>
        </div>

        <div
          style={{
            ...enter(0.24),
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "20px 44px",
            borderRadius: 999,
            background: "rgba(16,27,36,0.94)",
            border: `2.5px solid ${STORY_COLORS.badgeBorder}`,
            color: STORY_COLORS.lime,
            fontSize: 44,
            fontWeight: 700,
            letterSpacing: -0.5,
            boxShadow: "0 14px 36px rgba(0,0,0,0.48)",
          }}
        >
          {story.closeUrl}
        </div>

        {voiceoverDisclosure ? (
          <div
            style={{
              ...enter(0.32),
              marginTop: 24,
              fontSize: 26,
              fontWeight: 500,
              letterSpacing: 0.3,
              color: STORY_COLORS.muted,
            }}
          >
            Voiceover: AI-generated
          </div>
        ) : null}
      </div>
    </AbsoluteFill>
  );
}

export function StoryShell(props: StoryShellProps) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const fontsReady = useBundledFonts(FONT_SPECS, "Load bundled Inter font for StoryShell");
  const story = getStoryBySlug(props.slug);
  const t = frame / fps;
  const mediaBase = props.mediaBase ?? `generated/stories/${story.slug}`;
  const audioFile = props.audioFile ?? `generated/stories/${story.slug}/audio.wav`;

  const closeStartFrame = Math.round(story.closeStartSec * fps);
  const inClose = frame >= closeStartFrame;
  const headerOpacity = inClose ? 1 - easeOut((frame - closeStartFrame) / 6) : 1;
  const activeCue = inClose
    ? undefined
    : story.captions.find((c) => t >= c.startSec && t < c.endSec);

  return (
    <AbsoluteFill style={{ background: STORY_COLORS.background, fontFamily: SANS }}>
      <BrandBackdrop />

      {fontsReady ? (
        <>
          {story.shots.map((shot, idx) => {
            const from = Math.round(shot.startSec * fps);
            const to = Math.round(shot.endSec * fps);
            return (
              <Sequence key={`${shot.file}-${idx}`} from={from} durationInFrames={Math.max(1, to - from)}>
                <ShotFrameLayer shot={shot} mediaBase={mediaBase} fps={fps} />
              </Sequence>
            );
          })}

          {headerOpacity > 0.01 ? (
            <>
              {/* Steady Oyren wordmark at top during picture beats; fades cleanly into close card */}
              <div
                style={{
                  position: "absolute",
                  left: 0,
                  right: 0,
                  top: 88,
                  display: "flex",
                  justifyContent: "center",
                  opacity: headerOpacity,
                  pointerEvents: "none",
                }}
              >
                <OyrenWordmark height={48} style={{ filter: "drop-shadow(0 3px 8px rgba(0,0,0,0.55))" }} />
              </div>

              {/* Series badge pill top-left inside safe bounds */}
              <div
                style={{
                  position: "absolute",
                  left: STORY_SAFE_BOUNDS.left,
                  top: 226,
                  height: 46,
                  padding: "0 18px",
                  borderRadius: 999,
                  background: STORY_COLORS.badgeFill,
                  border: `2px solid ${STORY_COLORS.badgeBorder}`,
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  color: STORY_COLORS.lime,
                  fontFamily: SANS,
                  fontSize: 22,
                  fontWeight: 700,
                  letterSpacing: 1.5,
                  opacity: headerOpacity,
                  boxShadow: "0 8px 24px rgba(0,0,0,0.42)",
                }}
              >
                {story.badge}
              </div>

              {/* Hook question beside the badge: visible from frame 0 */}
              <div
                style={{
                  position: "absolute",
                  left: 256,
                  right: 60,
                  top: 226,
                  height: 46,
                  display: "flex",
                  alignItems: "center",
                  color: "#F4F6EE",
                  fontFamily: SANS,
                  fontSize: 27,
                  fontWeight: 700,
                  letterSpacing: -0.2,
                  whiteSpace: "nowrap",
                  overflow: "hidden",
                  opacity: headerOpacity,
                  textShadow: "0 2px 10px rgba(0,0,0,0.6)",
                }}
              >
                {story.title}
              </div>

              <CountdownBadge story={story} t={t} />
            </>
          ) : null}

          {activeCue ? <CaptionPanelLayer cue={activeCue} t={t} /> : null}

          {inClose ? (
            <StoryCloseCard
              story={story}
              localSec={t - story.closeStartSec}
              voiceoverDisclosure={Boolean(props.voiceoverDisclosure)}
            />
          ) : null}
        </>
      ) : null}

      {audioFile ? <Audio src={staticFile(audioFile)} volume={1} /> : null}
    </AbsoluteFill>
  );
}
