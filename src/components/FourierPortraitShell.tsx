import { useCallback, useEffect, useState } from "react";
import { cancelRender, continueRender, delayRender, staticFile } from "remotion";
import { OYREN_BRAND } from "../brand/OyrenBrand.tsx";
import {
  FOURIER_FPS,
  PORTRAIT_META,
  TOTAL_FRAMES,
  getFourierPortraitTrace,
  paintFourierPortrait,
  type FourierPortraitTrace,
} from "../fourier-portrait/index.ts";
import { createRenderGate } from "../shared/renderGate.ts";
import { CanvasSceneShell } from "./CanvasSceneShell.tsx";

const FOURIER_FONT_SPECS = [
  "600 30px",
  "700 34px",
  "800 42px",
  "800 56px",
  "900 58px",
] as const;

function useLoadedPortraitImage(srcPath: string): HTMLImageElement | null {
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [gate] = useState(() =>
    createRenderGate(() => delayRender("Load public-domain portrait for FourierPortrait"), continueRender, cancelRender),
  );

  useEffect(() => {
    let active = true;
    gate.start();
    const image = new Image();
    image.onload = () => {
      if (!active) return;
      setImg(image);
      gate.release();
    };
    image.onerror = () => {
      if (active) gate.fail(new Error(`Failed to load portrait image: ${srcPath}`));
    };
    image.src = staticFile(srcPath);
    return () => {
      active = false;
      gate.release();
    };
  }, [gate, srcPath]);

  return img;
}

/**
 * FourierPortraitVanGogh: "300 spinning circles. guess what they draw." (30 fps, 38 s).
 */
export function FourierPortraitShell() {
  const painting = useLoadedPortraitImage(PORTRAIT_META.image);
  const simulate = useCallback(() => getFourierPortraitTrace(), []);
  const paint = useCallback(
    (ctx: CanvasRenderingContext2D, trace: FourierPortraitTrace, frame: number) =>
      paintFourierPortrait(ctx, trace, frame, painting),
    [painting],
  );

  if (!painting) return null;

  return (
    <CanvasSceneShell
      audioSlug={PORTRAIT_META.slug}
      background="#03070b"
      fontSpecs={FOURIER_FONT_SPECS}
      fontLabel="Load bundled font for FourierPortrait"
      totalFrames={TOTAL_FRAMES}
      simulate={simulate}
      paint={paint}
      fps={FOURIER_FPS}
      brandProps={{ endCardSeconds: OYREN_BRAND.endCardSeconds }}
    />
  );
}
