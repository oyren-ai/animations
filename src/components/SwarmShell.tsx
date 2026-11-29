import { useCallback, useMemo } from "react";
import { paintSwarmFrame } from "../swarm/paint.ts";
import { getSwarmDefinition, getSwarmTiming, simulateSwarmDefinition, type SwarmSlug } from "../swarm/themes.ts";
import { CanvasSceneShell } from "./CanvasSceneShell.tsx";

const SWARM_FONT_SPECS = ["500 28px", "600 28px", "800 66px", "900 124px"] as const;

/** Cyclic-chase swarm clips: the run plays out, then the winner caption holds for 3 s. */
export function SwarmShell({ slug }: { slug: SwarmSlug }) {
  const definition = useMemo(() => getSwarmDefinition(slug), [slug]);
  const timing = useMemo(() => getSwarmTiming(slug), [slug]);
  const simulate = useCallback(() => simulateSwarmDefinition(slug), [slug]);
  const paint = useCallback(
    (ctx: CanvasRenderingContext2D, trace: ReturnType<typeof simulateSwarmDefinition>, frame: number) => {
      paintSwarmFrame(ctx, definition, trace, Math.min(frame, trace.totalFrames - 1));
    },
    [definition],
  );

  return (
    <CanvasSceneShell
      audioSlug={slug}
      background="#03080a"
      fontSpecs={SWARM_FONT_SPECS}
      fontLabel={`Load bundled font for ${slug}`}
      totalFrames={timing.totalFrames}
      simulate={simulate}
      paint={paint}
    />
  );
}
