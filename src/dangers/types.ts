import { VIDEO } from "../settings.ts";

export type DangerSlug =
  | "danger-disk-wear"
  | "danger-files-access"
  | "danger-prompt-injection"
  | "danger-three-cut";

export const DANGER_END_CARD_SECONDS = 1.5;
export const DANGER_END_CARD_FRAMES = Math.round(VIDEO.fps * DANGER_END_CARD_SECONDS);

export interface DangerSpec {
  readonly id: string;
  readonly slug: DangerSlug;
  readonly seed: number;
  /** Active animated frames before the 1.5 s repository end card. */
  readonly sceneFrames: number;
  /** Total composition frames including the 1.5 s repository end card. */
  readonly totalFrames: number;
  /** Frame when the closing line ("run agents on a separate machine" + "oyren.ai/codespaces") appears. */
  readonly closingStartFrame: number;
}

export type DangerSoundKind =
  | "footstep"
  | "pickup"
  | "ssdWrite"
  | "buildFail"
  | "swapSpill"
  | "shred"
  | "drawerOpen"
  | "keyLift"
  | "doorSend"
  | "scanTick"
  | "inkReveal"
  | "visorFlip"
  | "emptySonar"
  | "splitOpen"
  | "beatShift"
  | "closingChord";

export interface DangerSoundEvent {
  readonly frame: number;
  readonly kind: DangerSoundKind;
  readonly pan: number; // -1..1
  readonly pitch?: number; // optional frequency multiplier or Hz hint
  readonly gain?: number; // 0..1.5
}

export interface DangerAudioResult {
  readonly wav: Uint8Array;
  readonly peakDb: number;
  readonly rmsDb: number;
}

export type AgentVisorMode = "cyan" | "amber" | "coral" | "magenta" | "lime";

export type AgentCarriedItem =
  | { readonly kind: "none" }
  | { readonly kind: "block"; readonly label: "build" | "logs" | "cache" | "swap"; readonly color: string }
  | { readonly kind: "cutter"; readonly spinning: boolean }
  | { readonly kind: "key" }
  | { readonly kind: "scanner"; readonly color: string; readonly beamLen: number; readonly beamSpread?: number };

export interface AgentPose {
  /** Normalized world coordinates in [0..1] x [0..1] inside the room floorplan. */
  readonly x: number;
  readonly y: number;
  readonly angle: number;
  readonly walkPhase: number;
  readonly visor: AgentVisorMode;
  readonly carrying: AgentCarriedItem;
  readonly pulse?: number; // 0..1 ripple around agent
}

export interface FloatingBurst {
  readonly x: number;
  readonly y: number;
  readonly age01: number; // 0..1
  readonly color: string;
  readonly kind: "confetti" | "ring" | "spark" | "outbound";
  readonly seed: number;
}

export interface WorldVisualState {
  /** Remaining photo tiles (0..18). */
  readonly photosRemaining: number;
  /** Remaining document stacks (0..18). */
  readonly docsRemaining: number;
  /** Build station state. */
  readonly buildStatus: "idle" | "running" | "failed" | "clean";
  readonly buildFlash: number; // 0..1
  /** RAM bar 0..1 (optional; shown when > 0). */
  readonly ramFill: number;
  /** Keys drawer slide open amount 0..1. */
  readonly drawerOpen: number;
  /** Keys remaining in the drawer (0..3). */
  readonly keysRemaining: number;
  /** 40 SSD cells (8 cols x 5 rows): integer rewrite count per cell. */
  readonly ssdWrites: readonly number[];
  /** 40 SSD cells: transient flash brightness 0..1. */
  readonly ssdFlash: readonly number[];
  /** Network door swing open 0..1. */
  readonly doorOpen: number;
  /** Outbound pulse wave 0..1 at the network door. */
  readonly networkWave: number;
  /** Night clock label on bedside nook (e.g. "02:15"). */
  readonly clockText?: string;
  /** Active agent pose inside this world (null if no agent in this machine). */
  readonly agent: AgentPose | null;
  /** Short-lived visual effects inside normalized world coords. */
  readonly bursts: readonly FloatingBurst[];
  /** Optional status stamp inside the machine (e.g., "untouched" or "no personal files"). */
  readonly statusPill?: { readonly text: string; readonly color: string };
}

export interface DangerModule<TTrace = unknown> {
  readonly spec: DangerSpec;
  readonly simulate: () => TTrace;
  readonly paint: (ctx: CanvasRenderingContext2D, trace: TTrace, frame: number) => void;
  readonly synthesizeAudio: (trace: TTrace) => DangerAudioResult;
}
