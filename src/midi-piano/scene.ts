import type { MidiSceneSpec } from "../components/MidiShell.tsx";
import { createPianoPainter, PIANO_DISPLAY_TITLE } from "./paint.ts";

/**
 * Scott Joplin's The Entertainer (1902, public domain) performed on a cutaway concert grand piano:
 * 58 ivory & ebony keys drive pivoted wooden shanks and crimson-and-ivory felt hammers upward to
 * strike graduated copper bass and steel treble strings while felt dampers lift and seat on cue.
 */
export const MIDI_ENTERTAINER_PIANO: MidiSceneSpec = {
  id: "MidiEntertainerPiano",
  defaultTitle: PIANO_DISPLAY_TITLE,
  label: "Scott Joplin  \u00b7  Concert Grand Piano",
  leadFrames: 66,
  tailSec: 2.2,
  createPainter: createPianoPainter,
};
