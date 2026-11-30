import { useCallback, useEffect, useState } from "react";
import { cancelRender, continueRender, delayRender, staticFile } from "remotion";
import { OYREN_BRAND } from "../brand/OyrenBrand.tsx";
import { createRenderGate } from "../shared/renderGate.ts";
import {
  SORT_FPS,
  SORT_LAYOUT,
  SORT_RACE_IMAGE,
  SORT_RACE_SLUG,
  STRIP_PX,
  SORT_STRIPS,
  paintSortRace,
  getSortRaceTrace,
  type SortRaceTrace,
} from "../sort-race/index.ts";
import { CanvasSceneShell } from "./CanvasSceneShell.tsx";

const SORT_RACE_FONT_SPECS = ["600 30px", "700 34px", "800 37px", "900 44px", "900 64px"] as const;

/** Loads the public-domain painting once and pre-scales it to exactly STRIP_PX * SORT_STRIPS pixels wide. */
function useStripSource(): HTMLCanvasElement | null {
  const [source, setSource] = useState<HTMLCanvasElement | null>(null);
  const [gate] = useState(() =>
    createRenderGate(() => delayRender("Load Mona Lisa for SortRace"), continueRender, cancelRender),
  );
  useEffect(() => {
    let active = true;
    gate.start();
    const img = new Image();
    img.onload = () => {
      if (!active) return;
      const canvas = document.createElement("canvas");
      canvas.width = STRIP_PX * SORT_STRIPS;
      canvas.height = SORT_LAYOUT.imgH;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        gate.fail(new Error("2D context unavailable for strip source"));
        return;
      }
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      setSource(canvas);
      gate.release();
    };
    img.onerror = () => {
      if (active) gate.fail(new Error("Failed to load " + SORT_RACE_IMAGE));
    };
    img.src = staticFile(SORT_RACE_IMAGE);
    return () => {
      active = false;
      gate.release();
    };
  }, [gate]);
  return source;
}

/** SortRace: "Which sorting algorithm rebuilds the Mona Lisa first?" (30 fps). */
export function SortRaceShell() {
  const source = useStripSource();
  const simulate = useCallback(() => getSortRaceTrace(), []);
  const paint = useCallback(
    (ctx: CanvasRenderingContext2D, trace: SortRaceTrace, frame: number) => paintSortRace(ctx, trace, frame, source),
    [source],
  );
  if (!source) return null;
  return (
    <CanvasSceneShell
      audioSlug={SORT_RACE_SLUG}
      background="#03070b"
      fontSpecs={SORT_RACE_FONT_SPECS}
      fontLabel="Load bundled font for SortRace"
      totalFrames={getSortRaceTrace().totalFrames}
      simulate={simulate}
      paint={paint}
      fps={SORT_FPS}
      brandProps={{ endCardSeconds: OYREN_BRAND.endCardSeconds }}
    />
  );
}
