import { VIDEO } from "../settings.ts";

export type DangerSlug =
  | "danger-disk"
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
  | "diskWrite"
  | "diskFull"
  | "diskBounce"
  | "crawlTick"
  | "buildFail"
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
  readonly pitch?: number;
  readonly gain?: number;
}

export interface DangerAudioResult {
  readonly wav: Uint8Array;
  readonly peakDb: number;
  readonly rmsDb: number;
}

export type AgentVisorMode = "cyan" | "amber" | "coral" | "magenta" | "lime";

export type DiskBlockKind = "build" | "logs" | "cache" | "copy";

/** Storage slot code in the 40-cell disk bay: 0=free, 1=existing user data, 2=build, 3=logs, 4=cache, 5=copy. */
export type DiskSlotState = 0 | 1 | 2 | 3 | 4 | 5;

export type AgentCarriedItem =
  | { readonly kind: "none" }
  | { readonly kind: "block"; readonly label: DiskBlockKind; readonly color: string }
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
  readonly pulse?: number;
}

export interface FloatingBurst {
  readonly x: number;
  readonly y: number;
  readonly age01: number; // 0..1
  readonly color: string;
  readonly kind: "confetti" | "ring" | "spark" | "outbound";
  readonly seed: number;
}

export interface BouncingDocState {
  readonly x: number;
  readonly y: number;
  readonly rejected: boolean;
  readonly label?: string;
}

export interface WorldVisualState {
  /** Remaining photo tiles (0..18). */
  readonly photosRemaining: number;
  /** Remaining document stacks (0..18). */
  readonly docsRemaining: number;
  /** Build station state. */
  readonly buildStatus: "idle" | "running" | "failed" | "nospace" | "clean";
  readonly buildFlash: number; // 0..1
  /** Keys drawer slide open amount 0..1. */
  readonly drawerOpen: number;
  /** Keys remaining in the drawer (0..3). */
  readonly keysRemaining: number;
  /** 40 disk capacity blocks (8 cols x 5 rows): 0=free, 1=existing, 2..5=agent output. */
  readonly diskSlots: readonly DiskSlotState[];
  /** 40 disk cells transient write flash 0..1. */
  readonly diskFlash: readonly number[];
  /** True once disk reaches 100% capacity (40/40). */
  readonly diskFull: boolean;
  /** Network door swing open 0..1. */
  readonly doorOpen: number;
  /** Outbound pulse wave 0..1 at the network door. */
  readonly networkWave: number;
  /** Night clock label on bedside nook (e.g. "02:15"). */
  readonly clockText?: string;
  /** When > 0, bedside laptop shows stuttering crawl spinner. */
  readonly laptopCrawl?: number;
  /** Optional visible document attempting to save and bouncing off a full disk. */
  readonly bouncingDoc?: BouncingDocState | null;
  /** Active agent pose inside this world (null if no agent in this machine). */
  readonly agent: AgentPose | null;
  /** Short-lived visual effects inside normalized world coords. */
  readonly bursts: readonly FloatingBurst[];
  /** Optional concise header status pill on chassis bar. */
  readonly statusPill?: { readonly text: string; readonly color: string };
}

export interface DangerModule<TTrace = unknown> {
  readonly spec: DangerSpec;
  readonly simulate: () => TTrace;
  readonly paint: (ctx: CanvasRenderingContext2D, trace: TTrace, frame: number) => void;
  readonly synthesizeAudio: (trace: TTrace) => DangerAudioResult;
}
