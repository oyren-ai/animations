import { encodeStereoPcm16WavBytes } from "../../src/shared/wav.ts";
import { VIDEO } from "../../src/settings.ts";
import {
  frameAtTime,
  simulateMaterialDrop,
  MATERIAL_TOTAL_FRAMES,
  RELEASE,
} from "./sim.ts";

/** Original stereo foley, synchronized to the contact solver and each material's ring-down. */
export function synthesizeMaterialDropWav() {
  const rate = 48_000,
    length = Math.round((MATERIAL_TOTAL_FRAMES / VIDEO.fps) * rate);
  const left = new Float32Array(length),
    right = new Float32Array(length);
  let state = 714191;
  const noise = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 2147483648 - 1;
  };
  function note(
    at: number,
    duration: number,
    pan: number,
    voice: (t: number) => number,
  ) {
    const offset = Math.round(at * rate),
      max = Math.min(length - offset, Math.floor(duration * rate));
    const l = Math.sqrt((1 - pan) / 2),
      r = Math.sqrt((1 + pan) / 2);
    for (let n = 0; n < max; n++) {
      const t = n / rate;
      const sample = voice(t) * Math.min(1, t * 2200);
      left[n + offset] += l * sample;
      right[n + offset] += r * sample;
    }
  }
  note(
    0.13,
    0.21,
    -0.18,
    (t) =>
      0.09 * Math.exp(-22 * t) * Math.sin(t * 380) +
      0.045 * Math.exp(-47 * t) * noise(),
  );
  note(
    RELEASE,
    0.28,
    0,
    (t) =>
      0.19 * Math.exp(-33 * t) * noise() +
      0.18 * Math.exp(-16 * t) * Math.sin(2 * Math.PI * 144 * t),
  );
  for (const e of simulateMaterialDrop().impacts) {
    const sec = frameAtTime(e.t) / VIDEO.fps,
      pan = [-0.28, 0, 0.32][e.id];
    if (e.kind === "floor") {
      const amp = 0.39 * Math.min(1, e.speed / 5);
      const f = [109, 62, 338][e.id],
        decay = [14, 26, 21][e.id];
      note(
        sec,
        0.52,
        pan,
        (t) =>
          amp *
          (Math.exp(-decay * t) *
            Math.sin(
              2 * Math.PI * (f * t + f * 0.011 * (1 - Math.exp(-37 * t))),
            ) +
            0.36 * Math.exp(-82 * t) * noise()),
      );
    } else if (e.kind === "gate") {
      note(
        sec,
        0.65,
        pan,
        (t) =>
          0.18 * Math.exp(-12 * t) * Math.sin(2 * Math.PI * 515 * t) +
          0.11 * Math.exp(-17 * t) * Math.sin(2 * Math.PI * 1148 * t) +
          0.15 * Math.exp(-59 * t) * noise(),
      );
    } else {
      for (const [j, hz] of [392, 588].entries())
        note(
          sec + j * 0.12,
          0.49,
          -0.05,
          (t) => 0.13 * Math.exp(-8 * t) * Math.sin(2 * Math.PI * hz * t),
        );
    }
  }
  return encodeStereoPcm16WavBytes(left, right, rate);
}
