import { CanvasSceneShell } from "../../src/components/CanvasSceneShell.tsx";
import { simulateMaterialDrop, MATERIAL_SCENE_FRAMES } from "./sim.ts";
import { paintMaterialDrop } from "./paint.ts";

const fonts = ["520 28px", "650 44px", "780 86px"];
export function MaterialDrop() {
  return (
    <CanvasSceneShell
      audioSlug="material-drop"
      background="#152024"
      fontSpecs={fonts}
      fontLabel="Material Drop"
      totalFrames={MATERIAL_SCENE_FRAMES}
      simulate={simulateMaterialDrop}
      paint={paintMaterialDrop}
      brandProps={{ topY: 108, markHeight: 44, footerY: 1708 }}
    />
  );
}
