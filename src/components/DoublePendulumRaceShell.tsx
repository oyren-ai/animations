import { useCallback } from "react";
import { OYREN_BRAND } from "../brand/OyrenBrand.tsx";
import {
  PENDULUM_FPS,
  PENDULUM_RACE_SLUG,
  SCENE_FRAMES,
  getDoublePendulumTrace,
  paintDoublePendulumRace,
  type DoublePendulumTrace,
} from "../pendulum-race/index.ts";
import { CanvasSceneShell } from "./CanvasSceneShell.tsx";

const PENDULUM_FONT_SPECS = [
  "600 30px",
  "700 30px",
  "700 32px",
  "700 38px",
  "800 30px",
  "800 34px",
  "800 36px",
  "800 38px",
  "800 44px",
  "900 34px",
  "900 48px",
  "900 76px",
] as const;

/** Double-pendulum chaos race (30 fps): 3 pendulums 0.001° apart, live flip scoreboard, 40s finish. */
export function DoublePendulumRaceShell() {
  const simulate = useCallback(() => getDoublePendulumTrace(), []);
  const paint = useCallback(
    (ctx: CanvasRenderingContext2D, trace: DoublePendulumTrace, frame: number) =>
      paintDoublePendulumRace(ctx, trace, frame),
    [],
  );

  return (
    <CanvasSceneShell
      audioSlug={PENDULUM_RACE_SLUG}
      background="#020508"
      fontSpecs={PENDULUM_FONT_SPECS}
      fontLabel="Load bundled font for DoublePendulumRace"
      totalFrames={SCENE_FRAMES}
      simulate={simulate}
      paint={paint}
      fps={PENDULUM_FPS}
      brandProps={{ ctaSeconds: 2.0, endCardSeconds: OYREN_BRAND.endCardSeconds }}
    />
  );
}
