import { useCallback, useMemo } from "react";
import { getContestDefinition, getContestTiming, simulateContestDefinition } from "../contests/definitions.ts";
import { paintContestFrame } from "../contests/paint.ts";
import type { ContestSlug } from "../contests/types.ts";
import { CanvasSceneShell } from "./CanvasSceneShell.tsx";

const CONTEST_FONT_SPECS = ["600 30px", "700 34px", "800 40px", "900 84px"] as const;

/** Real-world WHO WINS contest clips: play out -> 3 s winner card -> 3 s repository end card. */
export function ContestShell({ slug }: { slug: ContestSlug }) {
  const definition = useMemo(() => getContestDefinition(slug), [slug]);
  const timing = useMemo(() => getContestTiming(slug), [slug]);
  const simulate = useCallback(() => simulateContestDefinition(slug), [slug]);
  const paint = useCallback(
    (ctx: CanvasRenderingContext2D, trace: ReturnType<typeof simulateContestDefinition>, frame: number) => {
      paintContestFrame(ctx, definition, trace, Math.min(frame, trace.totalFrames - 1));
    },
    [definition],
  );

  return (
    <CanvasSceneShell
      audioSlug={slug}
      background="#03080a"
      fontSpecs={CONTEST_FONT_SPECS}
      fontLabel={`Load bundled font for ${slug}`}
      totalFrames={timing.totalFrames}
      simulate={simulate}
      paint={paint}
    />
  );
}
