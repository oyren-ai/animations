import { useCallback } from "react";
import { OYREN_BRAND } from "../brand/OyrenBrand.tsx";
import {
  LANGTON_ANT_SLUG,
  LANGTON_FPS,
  LANGTON_SCENE_FRAMES,
  getLangtonTrace,
  paintLangtonAnt,
  type LangtonTrace,
} from "../langton-ant/index.ts";
import { CanvasSceneShell } from "./CanvasSceneShell.tsx";

const LANGTON_FONT_SPECS = ["600 30px", "700 30px", "700 36px", "800 34px", "800 42px", "800 56px", "900 50px"] as const;

/** Langton's Ant (30 fps): "one ant. two rules. watch step 10,000." -> highway marching off screen. */
export function LangtonsAntShell() {
  const simulate = useCallback(() => getLangtonTrace(), []);
  const paint = useCallback(
    (ctx: CanvasRenderingContext2D, trace: LangtonTrace, frame: number) => paintLangtonAnt(ctx, trace, frame),
    [],
  );

  return (
    <CanvasSceneShell
      audioSlug={LANGTON_ANT_SLUG}
      background="#020509"
      fontSpecs={LANGTON_FONT_SPECS}
      fontLabel="Load bundled font for LangtonsAnt"
      totalFrames={LANGTON_SCENE_FRAMES}
      simulate={simulate}
      paint={paint}
      fps={LANGTON_FPS}
      brandProps={{ endCardSeconds: OYREN_BRAND.endCardSeconds }}
    />
  );
}
