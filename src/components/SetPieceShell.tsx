import { useCallback, useMemo } from "react";
import { getSetPiece, type SetPieceSlug } from "../setpieces/index.ts";
import { CanvasSceneShell } from "./CanvasSceneShell.tsx";

const SETPIECE_FONT_SPECS = ["500 24px", "700 28px", "900 66px"] as const;

/** Deterministic physics set pieces with the shared OyrenBrandLayer last. */
export function SetPieceShell({ slug }: { slug: SetPieceSlug }) {
  const mod = useMemo(() => getSetPiece(slug), [slug]);
  const simulate = useCallback(() => mod.simulate(), [mod]);
  const paint = useCallback(
    (ctx: CanvasRenderingContext2D, trace: unknown, frame: number) => mod.paint(ctx, trace, frame),
    [mod],
  );

  return (
    <CanvasSceneShell
      audioSlug={slug}
      background="#03070b"
      fontSpecs={SETPIECE_FONT_SPECS}
      fontLabel={`Load bundled font for ${slug}`}
      totalFrames={mod.spec.totalFrames}
      simulate={simulate}
      paint={paint}
    />
  );
}
