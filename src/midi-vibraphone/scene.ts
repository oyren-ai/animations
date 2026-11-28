import type { MidiSceneSpec } from "../components/MidiShell.tsx";
import { createVibraphonePainter, VIBRAPHONE_DISPLAY_TITLE } from "./paint.ts";

/**
 * Johann Sebastian Bach's Prelude in C Major (BWV 846, mm. 1-19, public domain) performed on a
 * 39-bar motorized concert vibraphone: four yarn mallets glide between brushed alloy tone bars
 * suspended above tubular resonators with visible 5.4 Hz spinning butterfly pulsator discs.
 */
export const MIDI_PRELUDE_VIBRAPHONE: MidiSceneSpec = {
  id: "MidiPreludeVibraphone",
  defaultTitle: VIBRAPHONE_DISPLAY_TITLE,
  label: "Johann Sebastian Bach  \u00b7  Motorized Vibraphone",
  leadFrames: 66,
  tailSec: 2.2,
  createPainter: createVibraphonePainter,
};
