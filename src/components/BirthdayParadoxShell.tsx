import { useCallback } from "react";
import { OYREN_BRAND } from "../brand/OyrenBrand.tsx";
import {
  BIRTHDAY_FPS,
  BIRTHDAY_SLUG,
  SCENE_FRAMES,
  getBirthdayTrace,
  paintBirthdayParadox,
  type BirthdayTrace,
} from "../birthday/index.ts";
import { CanvasSceneShell } from "./CanvasSceneShell.tsx";

const BIRTHDAY_FONT_SPECS = ["600 30px", "700 32px", "800 50px", "900 66px", "900 184px"] as const;

/** BirthdayParadox10000: "how many people until two share a birthday? guess before the end." (1080x1920, 30 fps). */
export function BirthdayParadoxShell() {
  const simulate = useCallback(() => getBirthdayTrace(), []);
  const paint = useCallback(
    (ctx: CanvasRenderingContext2D, trace: BirthdayTrace, frame: number) => paintBirthdayParadox(ctx, trace, frame),
    [],
  );

  return (
    <CanvasSceneShell
      audioSlug={BIRTHDAY_SLUG}
      background="#03070b"
      fontSpecs={BIRTHDAY_FONT_SPECS}
      fontLabel="Load bundled font for BirthdayParadox10000"
      totalFrames={SCENE_FRAMES}
      simulate={simulate}
      paint={paint}
      fps={BIRTHDAY_FPS}
      brandProps={{ endCardSeconds: OYREN_BRAND.endCardSeconds }}
    />
  );
}
