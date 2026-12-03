import { useCallback, useMemo } from "react";
import { DANGER_END_CARD_SECONDS, getDangerClip, type DangerSlug } from "../dangers/index.ts";
import { CanvasSceneShell } from "./CanvasSceneShell.tsx";

const DANGER_FONT_SPECS = ["600 20px", "700 24px", "800 38px", "800 44px"] as const;

/**
 * Shared shell for the Agent Dangers series (3 full clips + 20 s cut):
 * deterministic top-down computer world canvas -> 48 kHz stereo cause-and-effect WAV -> unmodified OyrenBrandLayer
 * with standard 1.5 s repository end card.
 */
export function DangerClipShell({ slug }: { slug: DangerSlug }) {
  const mod = useMemo(() => getDangerClip(slug), [slug]);
  const simulate = useCallback(() => mod.simulate(), [mod]);
  const paint = useCallback(
    (ctx: CanvasRenderingContext2D, trace: unknown, frame: number) => mod.paint(ctx, trace, frame),
    [mod],
  );

  return (
    <CanvasSceneShell
      audioSlug={slug}
      background="#03070b"
      fontSpecs={DANGER_FONT_SPECS}
      fontLabel={`Load bundled font for ${slug}`}
      totalFrames={mod.spec.sceneFrames}
      simulate={simulate}
      paint={paint}
      brandProps={{ endCardSeconds: DANGER_END_CARD_SECONDS, ctaSeconds: 2.5 }}
    />
  );
}
