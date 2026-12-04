export {
  FOURIER_MAX_CIRCLES,
  FOURIER_MAX_K,
  computeMatchPercent,
  computePortraitDft,
  evaluateEpicycles,
  evaluateTip,
  sampleFourierCurve,
  type EpicycleLink,
  type FourierMode,
  type FourierModel,
} from "./dft.ts";
export {
  CURVE_SAMPLES,
  DRAWING_END_FRAME,
  END_CARD_FRAMES,
  FOURIER_FPS,
  FOURIER_STAGES,
  REVEAL_FRAMES,
  REVEAL_SLIDE_FRAMES,
  REVEAL_START_FRAME,
  SCENE_FRAMES,
  TOTAL_FRAMES,
  frameStateAt,
  getFourierPortraitTrace,
  simulateFourierPortrait,
  type FourierPortraitTrace,
  type FrameState,
  type StageCurve,
  type StageSpec,
} from "./sim.ts";
export {
  FOURIER_LAYOUT,
  HOOK_LINE_1,
  HOOK_LINE_2,
  MIN_TEXT_PX,
  paintFourierPortrait,
  type PaintingSource,
  type Rect,
} from "./paint.ts";
export { FOURIER_SR, heightToPentatonicHz, synthesizeFourierPortraitAudio } from "./audio.ts";
export { PORTRAIT_META, PORTRAIT_PATH_XY } from "./portraitPath.ts";
