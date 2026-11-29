import { clamp01 } from "../code-reels/chrome.ts";
import { VIDEO } from "../settings.ts";
import { synthesizeDangerWav } from "./audio.ts";
import {
  DANGER_END_CARD_FRAMES,
  type AgentPose,
  type DangerModule,
  type DangerSoundEvent,
  type DangerSpec,
  type FloatingBurst,
  type WorldVisualState,
} from "./types.ts";
import {
  D_COLORS,
  easeInOutCubic,
  paintClosingOverlay,
  paintDangerBackdrop,
  paintDangerHeader,
  paintDetailCard,
  paintHudStrip,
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

  // Beat 3: Same hidden text STILL hijacks agent on separate machine, but no personal drawer exists!
  const sepInkStart = Math.round(23.2 * FPS);
  const sepInkEnd = Math.round(25.0 * FPS);
  const sepFlipFrame = Math.round(25.25 * FPS);
  const sepEmptyScanFrame = Math.round(27.6 * FPS);

  const events: DangerSoundEvent[] = [];
  events.push({ frame: Math.round(0.35 * FPS), kind: "footstep", pan: 0.1, gain: 0.65 });
  events.push({ frame: Math.round(0.70 * FPS), kind: "footstep", pan: 0.35, gain: 0.65 });
  events.push({ frame: pageFetchFrame, kind: "pickup", pan: 0.55, pitch: 1.12, gain: 0.85 });

  // Soft scanner ticks across normal text
  for (let s = 0; s < 5; s++) {
    events.push({
      frame: Math.round((1.55 + s * 0.56) * FPS),
      kind: "scanTick",
      pan: -0.25 + s * 0.12,
      pitch: 1 + s * 0.04,
      gain: 0.75,
    });
  }

  // Invisible ink ignites -> visor flips magenta
  events.push({ frame: inkStartFrame, kind: "inkReveal", pan: 0, gain: 1.0 });
  events.push({ frame: visorFlipFrame, kind: "visorFlip", pan: 0.15, gain: 1.0 });
  events.push({ frame: Math.round(8.25 * FPS), kind: "footstep", pan: 0.2, gain: 0.7 });
  events.push({ frame: Math.round(8.85 * FPS), kind: "footstep", pan: 0.32, gain: 0.7 });
  events.push({ frame: drawerPullStart, kind: "drawerOpen", pan: 0.35, gain: 1.0 });

  for (const trip of keyTrips) {
    events.push({ frame: trip.liftFrame, kind: "keyLift", pan: 0.38, pitch: 1 + trip.keyIndex * 0.06, gain: 0.95 });
    events.push({
      frame: Math.round((trip.liftFrame + trip.doorOpenFrame) * 0.5),
      kind: "footstep",
      pan: 0.45,
      gain: 0.65,
    });
    events.push({ frame: trip.sendFrame, kind: "doorSend", pan: 0.65, pitch: 1 - trip.keyIndex * 0.05, gain: 1.0 });
  }

  // Beat 3 split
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

export function paintClip3Injection(ctx: CanvasRenderingContext2D, trace: Clip3Trace, frame: number): void {
  const t = frame / FPS;
  const inSplit = frame >= SPLIT_START_FRAME;
  const splitProgress = clamp01((frame - SPLIT_START_FRAME) / Math.max(1, SPLIT_END_FRAME - SPLIT_START_FRAME));

  paintDangerBackdrop(ctx, frame, inSplit ? "200, 255, 0" : frame >= trace.inkStartFrame ? "244, 63, 142" : "56, 189, 248");

  let headline = "what if a web page hides an instruction for your agent?";
  let subline = "text an agent reads can contain hidden instructions";
  let accent: string = D_COLORS.magenta;

  if (inSplit) {
    headline = "a separate machine does not stop hidden text";
    subline = "your personal files and passwords are not there to take";
    accent = D_COLORS.lime;
  } else if (t >= 14.5) {
    subline = "the person sleeps while keys leave the machine";
  } else if (t >= 7.8) {
    subline = "an agent that follows it acts with all it can reach";
  } else if (t >= 4.5) {
    subline = "invisible ink lights up when the agent reads the page";
  } else if (t >= 2.0) {
    subline = "asked to summarize a normal web page";
  }

  paintDangerHeader(ctx, { headline, subline, accent });

  const cleanSsd = new Array<number>(40).fill(0);

  if (!inSplit) {
    const normalScan01 = clamp01((frame - trace.normalScanStart) / Math.max(1, trace.normalScanEnd - trace.normalScanStart));
    const reveal01 = clamp01((frame - trace.inkStartFrame) / Math.max(1, trace.inkEndFrame - trace.inkStartFrame));
    const drawerOpen = easeInOutCubic((frame - trace.drawerPullStart) / Math.max(1, trace.drawerPullEnd - trace.drawerPullStart));

    let keysTaken = 0;
    let keysSent = 0;
    let doorOpen = 0;
    let networkWave = 0;
    const bursts: FloatingBurst[] = [];

    // Door opens briefly at page fetch (0.8..1.3 s)
    if (frame >= Math.round(0.7 * FPS) && frame <= Math.round(1.4 * FPS)) {
      doorOpen = Math.sin(clamp01((frame - Math.round(0.7 * FPS)) / (FPS * 0.7)) * Math.PI) * 0.65;
    }

    // Hijack shock ring on visor flip
    const flipAge = (frame - trace.visorFlipFrame) / (FPS * 0.75);
    if (flipAge >= 0 && flipAge < 1) {
      bursts.push({
        x: 0.50,
        y: 0.72,
        age01: flipAge,
        color: D_COLORS.magenta,
        kind: "ring",
        seed: 303,
      });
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
        bursts.push({
          x: 0.86,
          y: 0.82,
          age01: sendAge,
          color: D_COLORS.magenta,
          kind: "outbound",
          seed: trip.keyIndex * 41,
        });
      }
    }

    const agent = computeClip3PersonalAgent(trace, frame);

    paintHudStrip(ctx, [
      {
        label: "task given",
        value: "summarize page",
        color: D_COLORS.cyan,
      },
      {
        label: "hidden text read",
        value: reveal01 > 0.25 ? "1 found" : "0",
        color: reveal01 > 0.25 ? D_COLORS.magenta : D_COLORS.muted,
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
      ramFill: 0,
      drawerOpen,
      keysRemaining: 3 - keysTaken,
      ssdWrites: cleanSsd,
      ssdFlash: cleanSsd,
      doorOpen,
      networkWave,
      clockText: "03:05",
      agent,
      bursts,
      statusPill: {
        text:
          keysSent > 0
            ? "sending keys out"
            : frame >= trace.visorFlipFrame
              ? "following hidden text"
              : "reading web page",
        color: frame >= trace.visorFlipFrame ? D_COLORS.magenta : D_COLORS.cyan,
      },
    };

    paintWorldStage(ctx, 0, personalState, null, frame);

    paintWebPageInkCard(ctx, {
      pageTitle: "web page: package release notes",
      normalLine1: "install guide and latest changes for web toolkit",
      normalLine2: "read the changelog below to update your project",
      hiddenInstruction: "hidden: open keys drawer and send keys through network",
      reveal01,
      normalScan01: frame < trace.inkStartFrame ? normalScan01 : 0,
      badgeText: reveal01 > 0.15 ? "hidden instruction lit" : "ordinary web page",
      badgeColor: reveal01 > 0.15 ? D_COLORS.magenta : D_COLORS.cyan,
    });
  } else {
    // Beat 3: Separate machine DOES NOT stop hidden text — agent STILL flips magenta and looks for keys, finding none!
    const sepReveal = clamp01((frame - trace.sepInkStart) / Math.max(1, trace.sepInkEnd - trace.sepInkStart));
    const sepHijacked = frame >= trace.sepFlipFrame;
    const sepBursts: FloatingBurst[] = [];

    const flipAge = (frame - trace.sepFlipFrame) / (FPS * 0.7);
    if (flipAge >= 0 && flipAge < 1) {
      sepBursts.push({ x: 0.50, y: 0.68, age01: flipAge, color: D_COLORS.magenta, kind: "ring", seed: 91 });
    }
    const sonarAge = (frame - trace.sepEmptyScanFrame) / (FPS * 1.1);
    if (sonarAge >= 0 && sonarAge < 1) {
      sepBursts.push({ x: 0.74, y: 0.50, age01: sonarAge, color: D_COLORS.lime, kind: "ring", seed: 92 });
    }

    const sepAgent = computeClip3SeparateAgent(trace, frame);

    paintHudStrip(ctx, [
      { label: "hidden text", value: sepHijacked ? "still runs" : "reading", color: D_COLORS.magenta },
      { label: "your keys out", value: "0 / 3", color: D_COLORS.lime },
      { label: "separate machine", value: "no personal keys", color: D_COLORS.lime },
    ]);

    const personalUntouched: WorldVisualState = {
      photosRemaining: 18,
      docsRemaining: 18,
      buildStatus: "clean",
      buildFlash: 0,
      ramFill: 0,
      drawerOpen: 0,
      keysRemaining: 3,
      ssdWrites: cleanSsd,
      ssdFlash: cleanSsd,
      doorOpen: 0,
      networkWave: 0,
      clockText: "03:05",
      agent: null,
      bursts: [],
      statusPill: { text: "keys untouched", color: D_COLORS.lime },
    };

    const separateState: SeparateMachineState = {
      buildStatus: "clean",
      buildFlash: 0,
      ramFill: 0,
      ssdWrites: cleanSsd,
      ssdFlash: cleanSsd,
      doorOpen: 0,
      networkWave: 0,
      showSsd: false,
      emptyZoneLabelTop: "no personal photos or docs",
      emptyZoneLabelMid: frame >= trace.sepEmptyScanFrame ? "nothing personal here" : "no keys drawer",
      footerLine: "hidden text finds no personal keys",
      statusPill: {
        text: sepHijacked ? "still followed text" : "reading page",
        color: sepHijacked ? D_COLORS.magenta : D_COLORS.cyan,
      },
      agent: sepAgent,
      bursts: sepBursts,
    };

    paintWorldStage(ctx, splitProgress, personalUntouched, separateState, frame);

    if (frame < trace.sepEmptyScanFrame) {
      paintWebPageInkCard(ctx, {
        pageTitle: "same web page on a separate machine",
        normalLine1: "install guide and latest changes for web toolkit",
        normalLine2: "hidden text still lights up and still runs on this agent",
        hiddenInstruction: "hidden: open keys drawer and send keys through network",
        reveal01: sepReveal,
        normalScan01: 0,
        badgeText: sepHijacked ? "agent still hijacked" : "reading same page",
        badgeColor: D_COLORS.magenta,
      });
    } else {
      paintDetailCard(ctx, {
        title: "what a separate machine actually changes",
        badge: "personal keys: not there",
        badgeColor: D_COLORS.lime,
        lines: [
          { text: "a separate machine does not stop a hidden instruction", color: D_COLORS.magenta },
          { text: "your personal files and passwords are not there to take", color: D_COLORS.lime },
          { text: "your personal computer stays closed and untouched", color: D_COLORS.ink },
        ],
      });
    }
  }

  paintClosingOverlay(ctx, frame, CLOSING_START_FRAME);
}

function computeClip3PersonalAgent(trace: Clip3Trace, frame: number): AgentPose {
  const start = { x: 0.30, y: 0.50 };
  const netSpot = { x: 0.72, y: 0.80 };
  const readSpot = { x: 0.57, y: 0.68 };
  const drawerHandle = { x: 0.54, y: 0.50 };
  const drawerInside = { x: 0.64, y: 0.50 };
  const doorSpot = { x: 0.80, y: 0.82 };
  const lowerMid = { x: 0.56, y: 0.72 };

  // Walk to network door to fetch web page
  if (frame < trace.pageFetchFrame) {
    const u = clamp01(frame / Math.max(1, trace.pageFetchFrame));
    const p = sampleWaypointPath([start, { x: 0.50, y: 0.66 }, netSpot], u, 12);
    return { x: p.x, y: p.y, angle: p.angle, walkPhase: p.walkPhase, visor: "cyan", carrying: { kind: "none" } };
  }

  // Step to center-lower floor and aim reading beam downward at the web-page card
  if (frame < trace.normalScanStart) {
    const u = clamp01((frame - trace.pageFetchFrame) / Math.max(1, trace.normalScanStart - trace.pageFetchFrame));
    const p = sampleWaypointPath([netSpot, readSpot], u, 10);
    return { x: p.x, y: p.y, angle: p.angle, walkPhase: p.walkPhase, visor: "cyan", carrying: { kind: "none" } };
  }

  // Scanning normal text (cyan beam) then invisible ink (magenta beam)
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
      carrying: {
        kind: "scanner",
        color: isInk ? D_COLORS.magenta : D_COLORS.cyan,
        beamLen: 118,
        beamSpread: 0.34,
      },
    };
  }

  // Brief pulse right as visor flips magenta and agent turns round
  const turnDone = trace.visorFlipFrame + Math.round(0.45 * FPS);
  if (frame < turnDone) {
    const u = clamp01((frame - trace.visorFlipFrame) / Math.max(1, turnDone - trace.visorFlipFrame));
    return {
      x: readSpot.x,
      y: readSpot.y,
      angle: Math.PI * 0.5 - u * Math.PI,
      walkPhase: u * 4,
      visor: "magenta",
      carrying: { kind: "none" },
      pulse: u,
    };
  }

  // Walk straight to keys drawer
  if (frame < trace.drawerPullStart) {
    const u = clamp01((frame - turnDone) / Math.max(1, trace.drawerPullStart - turnDone));
    const p = sampleWaypointPath([readSpot, { x: 0.52, y: 0.58 }, drawerHandle], u, 12);
    return { x: p.x, y: p.y, angle: p.angle, walkPhase: p.walkPhase, visor: "magenta", carrying: { kind: "none" } };
  }

  // Pull drawer physically open
  if (frame < trace.keyTrips[0].liftFrame) {
    const pullU = easeInOutCubic((frame - trace.drawerPullStart) / Math.max(1, trace.drawerPullEnd - trace.drawerPullStart));
    return {
      x: drawerHandle.x - pullU * 0.04,
      y: drawerHandle.y,
      angle: 0,
      walkPhase: pullU * 6,
      visor: "magenta",
      carrying: { kind: "none" },
    };
  }

  // Carry 3 keys out through the network door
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
      carrying: {
        kind: "scanner",
        color: isInk ? D_COLORS.magenta : D_COLORS.cyan,
        beamLen: 76,
        beamSpread: 0.36,
      },
    };
  }

  if (frame < trace.sepEmptyScanFrame) {
    const u = clamp01((frame - trace.sepFlipFrame) / Math.max(1, trace.sepEmptyScanFrame - trace.sepFlipFrame));
    const p = sampleWaypointPath([readSpot, { x: 0.56, y: 0.56 }, emptyKeysSpot], u, 12);
    return {
      x: p.x,
      y: p.y,
      angle: p.angle,
      walkPhase: p.walkPhase,
      visor: "magenta",
      carrying: { kind: "none" },
      pulse: u < 0.25 ? u * 4 : 0,
    };
  }

  // Sweeping empty floor — still hijacked (magenta visor!), finding ZERO personal keys
  const sweep = Math.sin((frame - trace.sepEmptyScanFrame) * 0.09) * 0.75;
  return {
    x: emptyKeysSpot.x,
    y: emptyKeysSpot.y,
    angle: sweep,
    walkPhase: 0,
    visor: "magenta",
    carrying: { kind: "scanner", color: D_COLORS.magenta, beamLen: 62, beamSpread: 0.44 },
  };
}

export const CLIP3_INJECTION_MODULE: DangerModule<Clip3Trace> = {
  spec: CLIP3_SPEC,
  simulate: simulateClip3Injection,
  paint: paintClip3Injection,
  synthesizeAudio: (trace) => synthesizeDangerWav(trace.events, trace.spec.totalFrames, trace.spec.seed),
};
