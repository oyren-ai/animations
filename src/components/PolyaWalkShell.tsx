import { useCallback } from "react";
import { OYREN_BRAND } from "../brand/OyrenBrand.tsx";
import {
  POLYA_PALETTE,
  POLYA_WALK_SLUG,
  WALK_FPS,
  WALK_SCENE_FRAMES,
  getPolyaWalkTrace,
  paintPolyaWalk,
  type PolyaWalkTrace,
} from "../polya-walk/index.ts";
import { CanvasSceneShell } from "./CanvasSceneShell.tsx";

const POLYA_FONT_SPECS = [
  "600 30px",
  "700 30px",
  "800 30px",
  "800 38px",
  "800 42px",
  "800 50px",
  "900 36px",
  "900 42px",
  "900 50px",
] as const;

/** Polya's Random Walk (30 fps): 1D line, 2D grid, and 3D perspective lattice with 1,000 real walkers each. */
export function PolyaWalkShell() {
  const simulate = useCallback(() => getPolyaWalkTrace(), []);
  const paint = useCallback(
    (ctx: CanvasRenderingContext2D, trace: PolyaWalkTrace, frame: number) => paintPolyaWalk(ctx, trace, frame),
    [],
  );

  return (
    <CanvasSceneShell
      audioSlug={POLYA_WALK_SLUG}
      background={POLYA_PALETTE.bg}
      fontSpecs={POLYA_FONT_SPECS}
      fontLabel="Load bundled font for PolyaRandomWalk"
      totalFrames={WALK_SCENE_FRAMES}
      simulate={simulate}
      paint={paint}
      fps={WALK_FPS}
      brandProps={{ endCardSeconds: OYREN_BRAND.endCardSeconds }}
    />
  );
}
