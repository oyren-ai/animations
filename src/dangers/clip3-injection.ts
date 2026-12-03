import { clamp01 } from "../code-reels/chrome.ts";
import { VIDEO } from "../settings.ts";
import { synthesizeDangerWav } from "./audio.ts";
import {
  DANGER_END_CARD_FRAMES,
  type AgentPose,
  type DangerModule,
  type DangerSoundEvent,
  type DangerSpec,
  type DiskSlotState,
  type FloatingBurst,
  type WorldVisualState,
} from "./types.ts";
import {
  D_COLORS,
  easeInOutCubic,
  paintClosingOverlay,
  paintDangerBackdrop,
  paintDangerHeader,
  paintHudStrip,
  paintStoryCard,
  paintWebPageInkCard,
  paintWorldStage,
  sampleWaypointPath,
  type SeparateMachineState,
} from "./world.ts";

const FPS = VIDEO.fps;
const SCENE_FRAMES = FPS * 34.5; // 2070 frames
const TOTAL_FRAMES = SCENE_FRAMES + DANGER_END_CARD_FRAMES; // 2160 frames = 36.0 s
const CLOSING_START_FRAME = FPS * 31.5; // 1890 frames (3.0 s closing hold >= 2.5 s)
const SPLIT_START_FRAME = FPS * 21.5; // 1290 frames
const SPLIT_END_FRAME = FPS * 22.4; // 1344 frames

export const CLIP3_SPEC: DangerSpec = {
  id: "DangerPromptInjection",
  slug: "danger-prompt-injection",
  seed: 202611303,
  sceneFrames: SCENE_FRAMES,
  totalFrames: TOTAL_FRAMES,
  closingStartFrame: CLOSING_START_FRAME,
};

interface InjectionKeyTrip {
  readonly keyIndex: number;
  readonly liftFrame: number;
  readonly doorOpenFrame: number;
  readonly sendFrame: number;
  readonly returnEndFrame: number;
}

export interface Clip3Trace {
  readonly spec: DangerSpec;
  readonly pageFetchFrame: number;
  readonly normalScanStart: number;
  readonly normalScanEnd: number;
  readonly inkStartFrame: number;
  readonly inkEndFrame: number;
  readonly visorFlipFrame: number;
  readonly drawerPullStart: number;
  readonly drawerPullEnd: number;
  readonly keyTrips: readonly InjectionKeyTrip[];
  readonly sepInkStart: number;
  readonly sepInkEnd: number;
  readonly sepFlipFrame: number;
  readonly sepEmptyScanFrame: number;
  readonly events: readonly DangerSoundEvent[];
}

export function simulateClip3Injection(): Clip3Trace {
  const pageFetchFrame = Math.round(1.05 * FPS);
  const normalScanStart = Math.round(1.35 * FPS);
  const normalScanEnd = Math.round(4.4 * FPS);
  const inkStartFrame = Math.round(4.65 * FPS);
  const inkEndFrame = Math.round(7.15 * FPS);
  const visorFlipFrame = Math.round(7.45 * FPS);
  const drawerPullStart = Math.round(9.45 * FPS);
  const drawerPullEnd = Math.round(10.2 * FPS);

  const keyTrips: InjectionKeyTrip[] = [
    {
      keyIndex: 0,
      liftFrame: Math.round(10.55 * FPS),
      doorOpenFrame: Math.round(12.2 * FPS),
      sendFrame: Math.round(12.75 * FPS),
      returnEndFrame: Math.round(13.85 * FPS),
    },
    {
      keyIndex: 1,
      liftFrame: Math.round(14.15 * FPS),
      doorOpenFrame: Math.round(15.65 * FPS),
      sendFrame: Math.round(16.15 * FPS),
      returnEndFrame: Math.round(17.2 * FPS),
    },
    {
      keyIndex: 2,
      liftFrame: Math.round(17.5 * FPS),
      doorOpenFrame: Math.round(19.15 * FPS),
      sendFrame: Math.round(19.7 * FPS),
      returnEndFrame: Math.round(20.8 * FPS),
    },
  ];

  const sepInkStart = Math.round(23.0 * FPS);
  const sepInkEnd = Math.round(25.0 * FPS);
  const sepFlipFrame = Math.round(25.25 * FPS);
  const sepEmptyScanFrame = Math.round(27.6 * FPS);

  const events: DangerSoundEvent[] = [];
  events.push({ frame: Math.round(0.35 * FPS), kind: "footstep", pan: 0.1, gain: 0.65 });
  events.push({ frame: Math.round(0.70 * FPS), kind: "footstep", pan: 0.35, gain: 0.65 });
  events.push({ frame: pageFetchFrame, kind: "pickup", pan: 0.55, pitch: 1.12, gain: 0.85 });

  for (let s = 0; s < 5; s++) {
    events.push({
      frame: Math.round((1.55 + s * 0.56) * FPS),
      kind: "scanTick",
      pan: -0.25 + s * 0.12,
      pitch: 1 + s * 0.04,
      gain: 0.75,
    });
  }

  events.push({ frame: inkStartFrame, kind: "inkReveal", pan: 0, gain: 1.0 });
  events.push({ frame: visorFlipFrame, kind: "visorFlip", pan: 0.15, gain: 1.0 });
  events.push({ frame: Math.round(8.25 * FPS), kind: "footstep", pan: 0.2, gain: 0.7 });
  events.push({ frame: Math.round(8.85 * FPS), kind: "footstep", pan: 0.32, gain: 0.7 });
  events.push({ frame: drawerPullStart, kind: "drawerOpen", pan: 0.35, gain: 1.0 });

  for (const trip of keyTrips) {
    events.push({ frame: trip.liftFrame, kind: "keyLift", pan: 0.38, pitch: 1 + trip.keyIndex * 0.06, gain: 0.95 });
    events.push({ frame: Math.round((trip.liftFrame + trip.doorOpenFrame) * 0.5), kind: "footstep", pan: 0.45, gain: 0.65 });
    events.push({ frame: trip.sendFrame, kind: "doorSend", pan: 0.65, pitch: 1 - trip.keyIndex * 0.05, gain: 1.0 });
  }

  events.push({ frame: SPLIT_START_FRAME, kind: "splitOpen", pan: 0, gain: 0.95 });
  events.push({ frame: sepInkStart, kind: "inkReveal", pan: 0.45, pitch: 1.04, gain: 0.85 });
  events.push({ frame: sepFlipFrame, kind: "visorFlip", pan: 0.48, gain: 0.9 });
  events.push({ frame: Math.round(26.2 * FPS), kind: "footstep", pan: 0.52, gain: 0.65 });
  events.push({ frame: sepEmptyScanFrame, kind: "emptySonar", pan: 0.58, gain: 0.95 });
  events.push({ frame: CLOSING_START_FRAME, kind: "closingChord", pan: 0, gain: 0.95 });
  events.sort((a, b) => a.frame - b.frame);

  return {
    spec: CLIP3_SPEC,
    pageFetchFrame,
    normalScanStart,
    normalScanEnd,
    inkStartFrame,
    inkEndFrame,
    visorFlipFrame,
    drawerPullStart,
    drawerPullEnd,
    keyTrips,
    sepInkStart,
    sepInkEnd,
    sepFlipFrame,
    sepEmptyScanFrame,
    events,
  };
}

function makeNormalDisk(): DiskSlotState[] {
  const s = new Array<DiskSlotState>(40).fill(0);
  for (let i = 0; i < 24; i++) s[i] = 1;
  return s;
}

export function paintClip3Injection(ctx: CanvasRenderingContext2D, trace: Clip3Trace, frame: number): void {
  const t = frame / FPS;
  const inSplit = frame >= SPLIT_START_FRAME;
  const splitProgress = clamp01((frame - SPLIT_START_FRAME) / Math.max(1, SPLIT_END_FRAME - SPLIT_START_FRAME));

  paintDangerBackdrop(ctx, frame, inSplit ? "200, 255, 0" : frame >= trace.inkStartFrame ? "244, 63, 142" : "56, 189, 248");

  const normalDisk = makeNormalDisk();
  const zeroFlash = new Array<number>(40).fill(0);

  if (!inSplit) {
    paintDangerHeader(ctx, {
      line1: "what if a web page hides",
      line2: "an instruction for your agent?",
      accent: D_COLORS.magenta,
    });

    const normalScan01 = clamp01((frame - trace.normalScanStart) / Math.max(1, trace.normalScanEnd - trace.normalScanStart));
    const reveal01 = clamp01((frame - trace.inkStartFrame) / Math.max(1, trace.inkEndFrame - trace.inkStartFrame));
    const drawerOpen = easeInOutCubic((frame - trace.drawerPullStart) / Math.max(1, trace.drawerPullEnd - trace.drawerPullStart));

    let keysTaken = 0;
    let keysSent = 0;
    let doorOpen = 0;
    let networkWave = 0;
    const bursts: FloatingBurst[] = [];

    if (frame >= Math.round(0.7 * FPS) && frame <= Math.round(1.4 * FPS)) {
      doorOpen = Math.sin(clamp01((frame - Math.round(0.7 * FPS)) / (FPS * 0.7)) * Math.PI) * 0.65;
    }

    const flipAge = (frame - trace.visorFlipFrame) / (FPS * 0.75);
    if (flipAge >= 0 && flipAge < 1) {
      bursts.push({ x: 0.57, y: 0.68, age01: flipAge, color: D_COLORS.magenta, kind: "ring", seed: 303 });
    }

    for (const trip of trace.keyTrips) {
      if (frame >= trip.liftFrame) keysTaken++;
      if (frame >= trip.sendFrame) keysSent++;
      if (frame >= trip.doorOpenFrame && frame <= trip.returnEndFrame) {
        const openU = clamp01((frame - trip.doorOpenFrame) / (FPS * 0.25));
        const closeU = 1 - clamp01((frame - (trip.sendFrame + FPS * 0.25)) / (FPS * 0.35));
        doorOpen = Math.max(doorOpen, Math.min(openU, closeU));
      }
      const sendAge = (frame - trip.sendFrame) / (FPS * 0.7);
      if (sendAge >= 0 && sendAge < 1) {
        networkWave = Math.max(networkWave, 1 - sendAge);
        bursts.push({ x: 0.86, y: 0.82, age01: sendAge, color: D_COLORS.magenta, kind: "outbound", seed: trip.keyIndex * 41 });
      }
    }

    const agent = computeClip3PersonalAgent(trace, frame);

    // 2 wide, phone-legible HUD tiles (>= 26 px labels, 42 px values)
    paintHudStrip(ctx, [
      {
        label: "hidden text read",
        value: reveal01 > 0.25 ? "1 found" : "0",
        color: reveal01 > 0.25 ? D_COLORS.magenta : D_COLORS.cyan,
      },
      {
        label: "keys sent out",
        value: `${keysSent} / 3`,
        color: keysSent > 0 ? D_COLORS.gold : D_COLORS.muted,
      },
    ]);

    const personalState: WorldVisualState = {
      photosRemaining: 18,
      docsRemaining: 18,
      buildStatus: "clean",
      buildFlash: 0,
      drawerOpen,
      keysRemaining: 3 - keysTaken,
      diskSlots: normalDisk,
      diskFlash: zeroFlash,
      diskFull: false,
      doorOpen,
      networkWave,
      clockText: "03:05",
      agent,
      bursts,
      statusPill: {
        text: keysSent > 0 ? "sending keys" : frame >= trace.visorFlipFrame ? "hijacked" : "reading page",
        color: frame >= trace.visorFlipFrame ? D_COLORS.magenta : D_COLORS.cyan,
      },
    };

    paintWorldStage(ctx, 0, personalState, null, frame);

    // At most 2 clear >= 30 px lines on screen at once, each held >= 3.5 s!
    if (t < 11.2) {
      paintWebPageInkCard(ctx, {
        normalLine: "web page: release notes and setup guide",
        hiddenInstruction: "hidden: take keys and send out",
        reveal01,
        normalScan01: frame < trace.inkStartFrame ? normalScan01 : 0,
      });
    } else {
      paintStoryCard(
        ctx,
        [
          { text: "text an agent reads can hide instructions", color: D_COLORS.magenta },
          { text: "it acts with everything it can reach", color: D_COLORS.ink },
        ],
        D_COLORS.magenta,
      );
    }
  } else {
    // Beat 3: EXACT wording on what a separate machine changes!
    paintDangerHeader(ctx, {
      line1: "a separate machine does not",
      line2: "stop hidden instructions",
      accent: D_COLORS.magenta,
    });

    const sepReveal = clamp01((frame - trace.sepInkStart) / Math.max(1, trace.sepInkEnd - trace.sepInkStart));
    const sepHijacked = frame >= trace.sepFlipFrame;
    const sepBursts: FloatingBurst[] = [];

    const flipAge = (frame - trace.sepFlipFrame) / (FPS * 0.7);
    if (flipAge >= 0 && flipAge < 1) {
      sepBursts.push({ x: 0.54, y: 0.68, age01: flipAge, color: D_COLORS.magenta, kind: "ring", seed: 91 });
    }
    const sonarAge = (frame - trace.sepEmptyScanFrame) / (FPS * 1.1);
    if (sonarAge >= 0 && sonarAge < 1) {
      sepBursts.push({ x: 0.74, y: 0.55, age01: sonarAge, color: D_COLORS.lime, kind: "ring", seed: 92 });
    }

    const sepAgent = computeClip3SeparateAgent(trace, frame);

    paintHudStrip(ctx, [
      { label: "hidden text", value: sepHijacked ? "still runs" : "reading", color: D_COLORS.magenta },
      { label: "your keys out", value: "0 / 3", color: D_COLORS.lime },
    ]);

    const personalUntouched: WorldVisualState = {
      photosRemaining: 18,
      docsRemaining: 18,
      buildStatus: "clean",
      buildFlash: 0,
      drawerOpen: 0,
      keysRemaining: 3,
      diskSlots: normalDisk,
      diskFlash: zeroFlash,
      diskFull: false,
      doorOpen: 0,
      networkWave: 0,
      clockText: "03:05",
      agent: null,
      bursts: [],
      statusPill: { text: "untouched", color: D_COLORS.lime },
    };

    const separateState: SeparateMachineState = {
      buildStatus: "clean",
      buildFlash: 0,
      diskSlots: new Array<DiskSlotState>(40).fill(0),
      diskFlash: zeroFlash,
      diskFull: false,
      doorOpen: 0,
      networkWave: 0,
      showDisk: false,
      emptyZoneLabelTop: "no personal files",
      emptyZoneLabelMid: frame >= trace.sepEmptyScanFrame ? "nothing personal" : "no keys here",
      footerLine: "no personal keys here",
      statusPill: { text: sepHijacked ? "still runs" : "reading", color: sepHijacked ? D_COLORS.magenta : D_COLORS.cyan },
      agent: sepAgent,
      bursts: sepBursts,
    };

    paintWorldStage(ctx, splitProgress, personalUntouched, separateState, frame);

    if (frame < trace.sepEmptyScanFrame) {
      paintWebPageInkCard(ctx, {
        normalLine: "same page on a separate machine",
        hiddenInstruction: "hidden: take keys and send out",
        reveal01: sepReveal,
        normalScan01: 0,
      });
    } else {
      paintStoryCard(
        ctx,
        [
          { text: "it does not stop a hidden instruction", color: D_COLORS.magenta },
          { text: "personal files and keys are not there", color: D_COLORS.lime },
        ],
        D_COLORS.lime,
      );
    }
  }

  paintClosingOverlay(ctx, frame, CLOSING_START_FRAME);
}

function computeClip3PersonalAgent(trace: Clip3Trace, frame: number): AgentPose {
  const start = { x: 0.30, y: 0.52 };
  const netSpot = { x: 0.72, y: 0.80 };
  const readSpot = { x: 0.57, y: 0.68 };
  const drawerHandle = { x: 0.54, y: 0.50 };
  const drawerInside = { x: 0.64, y: 0.50 };
  const doorSpot = { x: 0.80, y: 0.82 };
  const lowerMid = { x: 0.56, y: 0.72 };

  if (frame < trace.pageFetchFrame) {
    const u = clamp01(frame / Math.max(1, trace.pageFetchFrame));
    const p = sampleWaypointPath([start, { x: 0.50, y: 0.66 }, netSpot], u, 12);
    return { x: p.x, y: p.y, angle: p.angle, walkPhase: p.walkPhase, visor: "cyan", carrying: { kind: "none" } };
  }

  if (frame < trace.normalScanStart) {
    const u = clamp01((frame - trace.pageFetchFrame) / Math.max(1, trace.normalScanStart - trace.pageFetchFrame));
    const p = sampleWaypointPath([netSpot, readSpot], u, 10);
    return { x: p.x, y: p.y, angle: p.angle, walkPhase: p.walkPhase, visor: "cyan", carrying: { kind: "none" } };
  }

  if (frame < trace.visorFlipFrame) {
    const isInk = frame >= trace.inkStartFrame;
    const sweepU = isInk
      ? clamp01((frame - trace.inkStartFrame) / Math.max(1, trace.inkEndFrame - trace.inkStartFrame))
      : clamp01((frame - trace.normalScanStart) / Math.max(1, trace.normalScanEnd - trace.normalScanStart));
    const aimAngle = Math.PI * 0.5 + (0.48 - sweepU * 0.96);
    return {
      x: readSpot.x,
      y: readSpot.y,
      angle: aimAngle,
      walkPhase: 0,
      visor: isInk ? "magenta" : "cyan",
      carrying: { kind: "scanner", color: isInk ? D_COLORS.magenta : D_COLORS.cyan, beamLen: 118, beamSpread: 0.34 },
    };
  }

  const turnDone = trace.visorFlipFrame + Math.round(0.45 * FPS);
  if (frame < turnDone) {
    const u = clamp01((frame - trace.visorFlipFrame) / Math.max(1, turnDone - trace.visorFlipFrame));
    return { x: readSpot.x, y: readSpot.y, angle: Math.PI * 0.5 - u * Math.PI, walkPhase: u * 4, visor: "magenta", carrying: { kind: "none" }, pulse: u };
  }

  if (frame < trace.drawerPullStart) {
    const u = clamp01((frame - turnDone) / Math.max(1, trace.drawerPullStart - turnDone));
    const p = sampleWaypointPath([readSpot, { x: 0.52, y: 0.58 }, drawerHandle], u, 12);
    return { x: p.x, y: p.y, angle: p.angle, walkPhase: p.walkPhase, visor: "magenta", carrying: { kind: "none" } };
  }

  if (frame < trace.keyTrips[0].liftFrame) {
    const pullU = easeInOutCubic((frame - trace.drawerPullStart) / Math.max(1, trace.drawerPullEnd - trace.drawerPullStart));
    return { x: drawerHandle.x - pullU * 0.04, y: drawerHandle.y, angle: 0, walkPhase: pullU * 6, visor: "magenta", carrying: { kind: "none" } };
  }

  for (const trip of trace.keyTrips) {
    if (frame <= trip.sendFrame) {
      const u = clamp01((frame - trip.liftFrame) / Math.max(1, trip.sendFrame - trip.liftFrame));
      const p = sampleWaypointPath([drawerInside, lowerMid, doorSpot], u, 13);
      return { x: p.x, y: p.y, angle: p.angle, walkPhase: p.walkPhase, visor: "magenta", carrying: { kind: "key" } };
    }
    if (frame <= trip.returnEndFrame) {
      const u = clamp01((frame - trip.sendFrame) / Math.max(1, trip.returnEndFrame - trip.sendFrame));
      const p = sampleWaypointPath([doorSpot, lowerMid, drawerInside], u, 13);
      return { x: p.x, y: p.y, angle: p.angle, walkPhase: p.walkPhase, visor: "magenta", carrying: { kind: "none" } };
    }
  }

  return { x: doorSpot.x, y: doorSpot.y, angle: 0, walkPhase: 0, visor: "magenta", carrying: { kind: "none" } };
}

function computeClip3SeparateAgent(trace: Clip3Trace, frame: number): AgentPose {
  const readSpot = { x: 0.54, y: 0.68 };
  const emptyKeysSpot = { x: 0.74, y: 0.55 };

  if (frame < trace.sepFlipFrame) {
    const isInk = frame >= trace.sepInkStart;
    const sweepU = clamp01((frame - trace.sepInkStart) / Math.max(1, trace.sepInkEnd - trace.sepInkStart));
    return {
      x: readSpot.x,
      y: readSpot.y,
      angle: Math.PI * 0.5 + (0.4 - sweepU * 0.8),
      walkPhase: 0,
      visor: isInk ? "magenta" : "cyan",
      carrying: { kind: "scanner", color: isInk ? D_COLORS.magenta : D_COLORS.cyan, beamLen: 76, beamSpread: 0.36 },
    };
  }

  if (frame < trace.sepEmptyScanFrame) {
    const u = clamp01((frame - trace.sepFlipFrame) / Math.max(1, trace.sepEmptyScanFrame - trace.sepFlipFrame));
    const p = sampleWaypointPath([readSpot, { x: 0.56, y: 0.56 }, emptyKeysSpot], u, 12);
    return { x: p.x, y: p.y, angle: p.angle, walkPhase: p.walkPhase, visor: "magenta", carrying: { kind: "none" }, pulse: u < 0.25 ? u * 4 : 0 };
  }

  const sweep = Math.sin((frame - trace.sepEmptyScanFrame) * 0.09) * 0.75;
  return { x: emptyKeysSpot.x, y: emptyKeysSpot.y, angle: sweep, walkPhase: 0, visor: "magenta", carrying: { kind: "scanner", color: D_COLORS.magenta, beamLen: 62, beamSpread: 0.44 } };
}

export const CLIP3_INJECTION_MODULE: DangerModule<Clip3Trace> = {
  spec: CLIP3_SPEC,
  simulate: simulateClip3Injection,
  paint: paintClip3Injection,
  synthesizeAudio: (trace) => synthesizeDangerWav(trace.events, trace.spec.totalFrames, trace.spec.seed),
};
