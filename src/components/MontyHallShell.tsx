import { useCallback } from "react";
import { OYREN_BRAND } from "../brand/OyrenBrand.tsx";
import {
  MONTY_FPS,
  MONTY_SLUG,
  SCENE_FRAMES,
  getMontyHallTrace,
  paintMontyHall,
  type MontyHallTrace,
} from "../monty-hall/index.ts";
import { CanvasSceneShell } from "./CanvasSceneShell.tsx";

const MONTY_FONT_SPECS = ["600 30px", "700 32px", "800 36px", "800 56px", "900 76px"] as const;

/** MontyHall10000: "Should you switch doors? We played 10,000 times." (1080x1920, 30 fps). */
export function MontyHallShell() {
  const simulate = useCallback(() => getMontyHallTrace(), []);
  const paint = useCallback(
    (ctx: CanvasRenderingContext2D, trace: MontyHallTrace, frame: number) => paintMontyHall(ctx, trace, frame),
    [],
  );

  return (
    <CanvasSceneShell
      audioSlug={MONTY_SLUG}
      background="#03070b"
      fontSpecs={MONTY_FONT_SPECS}
      fontLabel="Load bundled font for MontyHall10000"
      totalFrames={SCENE_FRAMES}
      simulate={simulate}
      paint={paint}
      fps={MONTY_FPS}
      brandProps={{ endCardSeconds: OYREN_BRAND.endCardSeconds }}
    />
  );
}
