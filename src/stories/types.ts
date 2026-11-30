export type StoryKind = "mystery" | "humour";

export type StorySlug = "m1" | "m2" | "m3" | "h1" | "h2" | "h3";

export interface StoryShotSpec {
  /** Base filename inside the staged story media directory (e.g. `m1-browser.mp4`). */
  readonly file: string;
  /** Start time on the composition timeline in seconds. */
  readonly startSec: number;
  /** End time on the composition timeline in seconds. */
  readonly endSec: number;
  /** Offset into the source clip in seconds. */
  readonly sourceInSec?: number;
  /** Corner label shown strictly below the shot frame (always "shown on a test machine"). */
  readonly label: string;
}

export interface StoryCaptionSpec {
  /** Start time in seconds. */
  readonly startSec: number;
  /** End time in seconds. */
  readonly endSec: number;
  /** Exact caption text (grouped into at most two lines at >= 56 px). */
  readonly text: string;
  /** Optional emphasis mode (e.g. punchline or reveal). */
  readonly tone?: "default" | "reveal" | "punchline";
}

export interface StoryCountdownSpec {
  /** Three 1-second timestamps for 3, 2, 1 ticks. */
  readonly startSec: number;
  readonly endSec: number;
  readonly counts: readonly number[];
}

export interface StoryAudioEvents {
  /** Timestamps (sec) of crisp clock tick/tock sounds (mystery look windows). */
  readonly ticksSec: readonly number[];
  /** Timestamps (sec) of sharp reveal cues. */
  readonly revealsSec: readonly number[];
  /** Timestamps (sec) of soft neutral pings (e.g. A/B surviving). */
  readonly pingsSec: readonly number[];
  /** Timestamps (sec) of subtle scene transitions. */
  readonly cutsSec: readonly number[];
}

export interface StoryDefinition {
  readonly id: string;
  readonly slug: StorySlug;
  readonly kind: StoryKind;
  readonly badge: string;
  readonly title: string;
  readonly durationSec: number;
  readonly closeStartSec: number;
  readonly closeTaglineLines: readonly [string, string];
  readonly closeUrl: string;
  readonly shots: readonly StoryShotSpec[];
  readonly captions: readonly StoryCaptionSpec[];
  readonly countdown?: StoryCountdownSpec;
  readonly audioEvents: StoryAudioEvents;
  /** Full spoken narration text for H1-H3 (60-90 words); omitted for silent/SFX mystery M1-M3. */
  readonly narrationScript?: string;
}

export interface StoryShellProps {
  readonly slug: StorySlug;
  /** Optional relative path under public/ for staged shot files (defaults to `generated/stories/<slug>`). */
  readonly mediaBase?: string;
  /** Optional relative path under public/ for mastered WAV audio (defaults to `generated/stories/<slug>/audio.wav`). */
  readonly audioFile?: string;
  /** Set true only when AI voiceover audio is attached (e.g. after oyren:11 adds voice to H1-H3). */
  readonly voiceoverDisclosure?: boolean;
}
