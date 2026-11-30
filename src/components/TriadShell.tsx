import { useCallback, useMemo } from "react";
import {
  getTriadDefinition,
  getTriadTiming,
  paintTriadFrame,
  simulateTriadDefinition,
  type TriadSlug,
} from "../swarm/triads.ts";
import { CanvasSceneShell } from "./CanvasSceneShell.tsx";

const TRIAD_FONT_SPECS = ["600 30px", "800 66px", "900 136px"] as const;

/** Viral three-way triad clips built on the SwarmElements engine: play -> 3 s winner hold -> 3 s repo end card. */
export function TriadShell({ slug }: { slug: TriadSlug }) {
  const definition = useMemo(() => getTriadDefinition(slug), [slug]);
  const timing = useMemo(() => getTriadTiming(slug), [slug]);
  const simulate = useCallback(() => simulateTriadDefinition(slug), [slug]);
  const paint = useCallback(
    (ctx: CanvasRenderingContext2D, trace: ReturnType<typeof simulateTriadDefinition>, frame: number) => {
      paintTriadFrame(ctx, definition, trace, Math.min(frame, trace.totalFrames - 1));
    },
    [definition],
  );

  return (
    <CanvasSceneShell
      audioSlug={slug}
      background="#03080a"
      fontSpecs={TRIAD_FONT_SPECS}
      fontLabel={`Load bundled font for ${slug}`}
      totalFrames={timing.totalFrames}
      simulate={simulate}
      paint={paint}
    />
  );
}
