export { OP_CMP, OP_SWAP, OP_WRITE, applyOp, recordSort, type OpLog, type SortAlgorithmId } from "./algorithms.ts";
export { synthesizeSortRaceAudio, stripFrequency, SORT_SR } from "./audio.ts";
export { paintSortRace, rankingFootnotes, SORT_LAYOUT, MIN_TEXT_PX, type StripSource } from "./paint.ts";
export {
  END_CARD_FRAMES,
  INTRO_FRAMES,
  LIVE_BUDGET,
  SORT_ALGORITHMS,
  SORT_FPS,
  SORT_SEED,
  SORT_STRIPS,
  STRIP_PX,
  getSortRaceTrace,
  shuffleStrips,
  simulateSortRace,
  type PanelTrace,
  type SortRaceTrace,
} from "./sim.ts";

export const SORT_RACE_ID = "SortRaceMonaLisa";
export const SORT_RACE_SLUG = "sort-race-mona-lisa";
/** Public-domain source image (Wikimedia Commons), downscaled to 600 px wide; see docs/SORT-RACE.md. */
export const SORT_RACE_IMAGE = "images/mona-lisa-600.jpg";
