import { useCallback, useMemo } from "react";
import { getCodeReel, type CodeReelSlug } from "../code-reels/index.ts";
import { CanvasSceneShell } from "./CanvasSceneShell.tsx";

const CODE_REEL_FONT_SPECS = ["500 21px", "600 24px", "700 24px", "800 42px", "900 38px"] as const;

/** Instagram-inspired Code Reels: kinetic physics/algorithm stage + live syntax-highlighted code strip + OyrenBrandLayer. */
export function CodeReelShell({ slug }: { slug: CodeReelSlug }) {
  const mod = useMemo(() => getCodeReel(slug), [slug]);
  const simulate = useCallback(() => mod.simulate(), [mod]);
  const paint = useCallback(
    (ctx: CanvasRenderingContext2D, trace: unknown, frame: number) => mod.paint(ctx, trace, frame),
    [mod],
  );

  return (
    <CanvasSceneShell
      audioSlug={slug}
      background="#03070b"
      fontSpecs={CODE_REEL_FONT_SPECS}
      fontLabel={`Load bundled font for ${slug}`}
      totalFrames={mod.spec.totalFrames}
      simulate={simulate}
      paint={paint}
    />
  );
}
