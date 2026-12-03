import { CLIP1_DISK_MODULE } from "./clip1-disk.ts";
import { CLIP2_FILES_MODULE } from "./clip2-files.ts";
import { CLIP3_INJECTION_MODULE } from "./clip3-injection.ts";
import { CLIP4_CUT20_MODULE } from "./clip4-cut20.ts";
import type { DangerModule, DangerSlug } from "./types.ts";

export { DANGER_END_CARD_FRAMES, DANGER_END_CARD_SECONDS } from "./types.ts";
export type { DangerAudioResult, DangerModule, DangerSlug, DangerSoundEvent, DangerSpec } from "./types.ts";
export { CLIP1_DISK_MODULE, simulateClip1Disk } from "./clip1-disk.ts";
export { CLIP2_FILES_MODULE, simulateClip2Files } from "./clip2-files.ts";
export { CLIP3_INJECTION_MODULE, simulateClip3Injection } from "./clip3-injection.ts";
export { CLIP4_CUT20_MODULE, simulateClip4Cut20 } from "./clip4-cut20.ts";

export const DANGER_COMPOSITIONS: readonly DangerModule<any>[] = [
  CLIP1_DISK_MODULE,
  CLIP2_FILES_MODULE,
  CLIP3_INJECTION_MODULE,
  CLIP4_CUT20_MODULE,
];

export function getDangerClip(slug: DangerSlug): DangerModule<any> {
  const found = DANGER_COMPOSITIONS.find((c) => c.spec.slug === slug);
  if (!found) throw new Error(`Unknown danger clip slug: ${slug}`);
  return found;
}
