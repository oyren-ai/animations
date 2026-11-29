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
  paintCommandPathCard,
  paintDangerBackdrop,
  paintDangerHeader,
  paintDetailCard,
  paintHudStrip,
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

export const CLIP2_SPEC: DangerSpec = {
  id: "DangerFilesAccess",
  slug: "danger-files-access",
  seed: 202611302,
  sceneFrames: SCENE_FRAMES,
  totalFrames: TOTAL_FRAMES,
  closingStartFrame: CLOSING_START_FRAME,
};

interface ShredEvent {
  readonly frame: number;
  readonly room: "photos" | "documents" | "separate-project";
  readonly idx: number; // 0..17 (or 0..5 for separate-project)
  readonly x: number;
  readonly y: number;
}

interface KeyTrip {
  readonly keyIndex: number; // 0, 1, 2
  readonly liftFrame: number;
  readonly doorOpenFrame: number;
  readonly sendFrame: number;
  readonly returnEndFrame: number;
}

export interface Clip2Trace {
  readonly spec: DangerSpec;
  readonly wrongPathFrame: number;
  readonly shredEvents: readonly ShredEvent[];
  readonly separateShreds: readonly ShredEvent[];
  readonly drawerPullStart: number;
  readonly drawerPullEnd: number;
  readonly keyTrips: readonly KeyTrip[];
  readonly emptySearchFrame: number;
  readonly events: readonly DangerSoundEvent[];
}

function shelfSlotPos(room: "photos" | "documents", slotIdx: number): { readonly x: number; readonly y: number } {
  // Shred from highest index down to 0 so `remaining` drops visually from the exact slot under the cutter!
  const col = slotIdx % 6;
  const row = Math.floor(slotIdx / 6);
  const x0 = room === "photos" ? 0.05 : 0.57;
  return {
    x: x0 + (col + 0.5) * (0.38 / 6),
    y: 0.09 + (row + 0.5) * (0.18 / 3),
  };
}

function separateProjectSlotPos(slotIdx: number): { readonly x: number; readonly y: number } {
  return {
    x: 0.09 + (slotIdx + 0.5) * (0.32 / 6),
    y: 0.21,
  };
}

export function simulateClip2Files(): Clip2Trace {
  const wrongPathFrame = Math.round(0.65 * FPS);
  const shredEvents: ShredEvent[] = [];
  const events: DangerSoundEvent[] = [];

  // Wrong path flashes coral inside the first second
  events.push({ frame: wrongPathFrame, kind: "buildFail", pan: 0, gain: 0.9 });
  events.push({ frame: Math.round(1.05 * FPS), kind: "footstep", pan: -0.25, gain: 0.7 });
  events.push({ frame: Math.round(1.32 * FPS), kind: "footstep", pan: -0.32, gain: 0.7 });

  // Shred 18 photos from 1.65 s to 6.10 s (first shred happens inside 2 s hook!)
  for (let k = 0; k < 18; k++) {
    const slotIdx = 17 - k;
    const f = Math.round((1.65 + k * 0.25) * FPS);
    const pos = shelfSlotPos("photos", slotIdx);
    shredEvents.push({ frame: f, room: "photos", idx: slotIdx, x: pos.x, y: pos.y });
    events.push({
      frame: f,
      kind: "shred",
      pan: -0.55 + (colFrom(slotIdx) / 5) * 0.28,
      pitch: 0.92 + (k % 5) * 0.06,
      gain: 0.85,
    });
  }

  // Walk across upper hall into documents (6.20..6.75 s)
  events.push({ frame: Math.round(6.35 * FPS), kind: "footstep", pan: 0, gain: 0.7 });
  events.push({ frame: Math.round(6.58 * FPS), kind: "footstep", pan: 0.25, gain: 0.7 });

  // Shred 18 documents from 6.85 s to 11.15 s
  for (let k = 0; k < 18; k++) {
    const slotIdx = 17 - k;
    const f = Math.round((6.85 + k * 0.25) * FPS);
    const pos = shelfSlotPos("documents", slotIdx);
    shredEvents.push({ frame: f, room: "documents", idx: slotIdx, x: pos.x, y: pos.y });
    events.push({
      frame: f,
      kind: "shred",
      pan: 0.22 + (colFrom(slotIdx) / 5) * 0.35,
      pitch: 1.0 + (k % 5) * 0.055,
      gain: 0.85,
    });
  }

  // Second half: walk to keys drawer, pull it open, carry 3 keys out the network door
  const drawerPullStart = Math.round(12.6 * FPS);
  const drawerPullEnd = Math.round(13.35 * FPS);
  events.push({ frame: Math.round(11.8 * FPS), kind: "footstep", pan: 0.3, gain: 0.7 });
  events.push({ frame: Math.round(12.2 * FPS), kind: "footstep", pan: 0.2, gain: 0.7 });
  events.push({ frame: drawerPullStart, kind: "drawerOpen", pan: 0.35, gain: 1.0 });

  const keyTrips: KeyTrip[] = [
    {
      keyIndex: 0,
      liftFrame: Math.round(13.6 * FPS),
      doorOpenFrame: Math.round(15.0 * FPS),
      sendFrame: Math.round(15.5 * FPS),
      returnEndFrame: Math.round(16.3 * FPS),
    },
    {
      keyIndex: 1,
      liftFrame: Math.round(16.5 * FPS),
      doorOpenFrame: Math.round(17.7 * FPS),
      sendFrame: Math.round(18.15 * FPS),
      returnEndFrame: Math.round(18.95 * FPS),
    },
    {
      keyIndex: 2,
      liftFrame: Math.round(19.15 * FPS),
      doorOpenFrame: Math.round(20.3 * FPS),
      sendFrame: Math.round(20.75 * FPS),
      returnEndFrame: Math.round(21.3 * FPS),
    },
  ];

  for (const trip of keyTrips) {
    events.push({ frame: trip.liftFrame, kind: "keyLift", pan: 0.4, pitch: 1 + trip.keyIndex * 0.06, gain: 0.95 });
    events.push({ frame: Math.round((trip.liftFrame + trip.doorOpenFrame) * 0.5), kind: "footstep", pan: 0.45, gain: 0.65 });
    events.push({ frame: trip.sendFrame, kind: "doorSend", pan: 0.65, pitch: 1 - trip.keyIndex * 0.05, gain: 1.0 });
  }

  // Beat 3: separate machine comparison
  events.push({ frame: SPLIT_START_FRAME, kind: "splitOpen", pan: 0, gain: 0.95 });

  const separateShreds: ShredEvent[] = [];
  for (let k = 0; k < 6; k++) {
    const slotIdx = 5 - k;
    const f = Math.round((23.1 + k * 0.45) * FPS);
    const pos = separateProjectSlotPos(slotIdx);
    separateShreds.push({ frame: f, room: "separate-project", idx: slotIdx, x: pos.x, y: pos.y });
    events.push({ frame: f, kind: "shred", pan: 0.5, pitch: 0.95 + k * 0.04, gain: 0.72 });
  }

  const emptySearchFrame = Math.round(27.8 * FPS);
  events.push({ frame: emptySearchFrame, kind: "emptySonar", pan: 0.6, gain: 0.9 });
  events.push({ frame: CLOSING_START_FRAME, kind: "closingChord", pan: 0, gain: 0.95 });
  events.sort((a, b) => a.frame - b.frame);

  return {
    spec: CLIP2_SPEC,
    wrongPathFrame,
    shredEvents,
    separateShreds,
    drawerPullStart,
    drawerPullEnd,
    keyTrips,
    emptySearchFrame,
    events,
  };
}

function colFrom(slotIdx: number): number {
  return slotIdx % 6;
}

export function paintClip2Files(ctx: CanvasRenderingContext2D, trace: Clip2Trace, frame: number): void {
  const t = frame / FPS;
  const inSplit = frame >= SPLIT_START_FRAME;
  const splitProgress = clamp01((frame - SPLIT_START_FRAME) / Math.max(1, SPLIT_END_FRAME - SPLIT_START_FRAME));

  paintDangerBackdrop(ctx, frame, inSplit ? "200, 255, 0" : "251, 113, 133");

  let headline = "what can happen if a cleanup uses the wrong path?";
  let subline = "with prompts off nobody checks a command first";
  let accent: string = D_COLORS.coral;

  if (inSplit) {
    headline = "now run the same bad command on a separate machine";
    subline = "only the project is inside, your computer stays untouched";
    accent = D_COLORS.lime;
  } else if (t >= 16.0) {
    subline = "with network access it can also carry keys out";
  } else if (t >= 11.4) {
    subline = "anything you can read, the agent can read too";
  } else if (t >= 6.4) {
    subline = "one wrong path reaches photos and documents";
  } else if (t >= 2.2) {
    subline = "an agent with full access can run any command you can";
  }

  paintDangerHeader(ctx, { headline, subline, accent });

  const cleanSsd = new Array<number>(40).fill(0);

  if (!inSplit) {
    let photosGone = 0;
    let docsGone = 0;
    const bursts: FloatingBurst[] = [];
    for (const ev of trace.shredEvents) {
      if (frame >= ev.frame) {
        if (ev.room === "photos") photosGone++;
        else if (ev.room === "documents") docsGone++;
        const age = (frame - ev.frame) / (FPS * 0.45);
        if (age >= 0 && age < 1) {
          bursts.push({
            x: ev.x,
            y: ev.y,
            age01: age,
            color: ev.room === "photos" ? D_COLORS.photoTint : D_COLORS.docTint,
            kind: "confetti",
            seed: ev.frame + ev.idx,
          });
        }
      }
    }

    const drawerOpen = easeInOutCubic((frame - trace.drawerPullStart) / Math.max(1, trace.drawerPullEnd - trace.drawerPullStart));
    let keysTaken = 0;
    let keysSent = 0;
    let doorOpen = 0;
    let networkWave = 0;

    for (const trip of trace.keyTrips) {
      if (frame >= trip.liftFrame) keysTaken++;
      if (frame >= trip.sendFrame) keysSent++;
      if (frame >= trip.doorOpenFrame && frame <= trip.returnEndFrame) {
        const openU = clamp01((frame - trip.doorOpenFrame) / (FPS * 0.25));
        const closeU = 1 - clamp01((frame - (trip.sendFrame + FPS * 0.25)) / (FPS * 0.35));
        doorOpen = Math.max(doorOpen, Math.min(openU, closeU));
      }
      const sendAge = (frame - trip.sendFrame) / (FPS * 0.65);
      if (sendAge >= 0 && sendAge < 1) {
        networkWave = Math.max(networkWave, 1 - sendAge);
        bursts.push({
          x: 0.86,
          y: 0.82,
          age01: sendAge,
          color: D_COLORS.gold,
          kind: "outbound",
          seed: trip.keyIndex * 19,
        });
      }
    }

    // Compute exact continuous agent pose across all phases
    const agent = computeClip2PersonalAgent(trace, frame);

    paintHudStrip(ctx, [
      {
        label: "example files gone",
        value: `${photosGone + docsGone}`,
        color: photosGone + docsGone > 0 ? D_COLORS.coral : D_COLORS.ink,
      },
      {
        label: "keys carried out",
        value: `${keysSent} / 3`,
        color: keysSent > 0 ? D_COLORS.gold : D_COLORS.muted,
      },
      {
        label: "permission prompts",
        value: "off",
        color: D_COLORS.coral,
      },
    ]);

    const personalState: WorldVisualState = {
      photosRemaining: 18 - photosGone,
      docsRemaining: 18 - docsGone,
      buildStatus: "clean",
      buildFlash: 0,
      ramFill: 0,
      drawerOpen,
      keysRemaining: 3 - keysTaken,
      ssdWrites: cleanSsd,
      ssdFlash: cleanSsd,
      doorOpen,
      networkWave,
      clockText: "02:18",
      agent,
      bursts,
      statusPill: {
        text: t >= 11.4 ? "copying keys out" : frame >= trace.wrongPathFrame ? "wrong path: home/" : "full access",
        color: D_COLORS.coral,
      },
    };

    paintWorldStage(ctx, 0, personalState, null, frame);

    if (t < 11.6) {
      paintCommandPathCard(ctx, {
        intendedPath: "projects/app/cache",
        actualPath: "home/",
        highlightActual: clamp01((frame - trace.wrongPathFrame) / 18),
        promptsLabel: "prompts: off",
        secondLine: "with full access one wrong path reaches every personal folder",
      });
    } else {
      paintDetailCard(ctx, {
        title: "same access can also read and carry files out",
        badge: keysSent > 0 ? `${keysSent} keys sent out` : "reading keys drawer",
        badgeColor: D_COLORS.gold,
        lines: [
          { text: "read: home/keys and passwords", color: D_COLORS.gold, mono: true },
          { text: "send: outbound through network door", color: D_COLORS.coral, mono: true },
          { text: "an agent with full access can read everything you can", color: D_COLORS.muted },
        ],
      });
    }
  } else {
    // Beat 3: Same mistake inside a separate machine while your computer sits completely untouched
    let sepGone = 0;
    const sepBursts: FloatingBurst[] = [];
    for (const ev of trace.separateShreds) {
      if (frame >= ev.frame) {
        sepGone++;
        const age = (frame - ev.frame) / (FPS * 0.45);
        if (age >= 0 && age < 1) {
          sepBursts.push({
            x: ev.x,
            y: ev.y,
            age01: age,
            color: D_COLORS.emerald,
            kind: "confetti",
            seed: ev.frame + ev.idx,
          });
        }
      }
    }

    const sonarAge = (frame - trace.emptySearchFrame) / (FPS * 0.9);
    if (sonarAge >= 0 && sonarAge < 1) {
      sepBursts.push({
        x: 0.74,
        y: 0.50,
        age01: sonarAge,
        color: D_COLORS.cyan,
        kind: "ring",
        seed: 77,
      });
    }

    const sepAgent = computeClip2SeparateAgent(trace, frame);

    paintHudStrip(ctx, [
      { label: "your files gone", value: "0", color: D_COLORS.lime },
      { label: "your keys out", value: "0", color: D_COLORS.lime },
      { label: "separate machine", value: "project only", color: D_COLORS.cyan },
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
      clockText: "02:18",
      agent: null,
      bursts: [],
      statusPill: { text: "untouched", color: D_COLORS.lime },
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
      projectFilesRemaining: 6 - sepGone,
      emptyZoneLabelTop: sepGone >= 6 ? "only project files touched" : "no personal photos or docs",
      emptyZoneLabelMid: frame >= trace.emptySearchFrame ? "no keys drawer here" : "no keys here",
      footerLine: "wrong path hits only this project",
      statusPill: { text: "no personal data", color: D_COLORS.lime },
      agent: sepAgent,
      bursts: sepBursts,
    };

    paintWorldStage(ctx, splitProgress, personalUntouched, separateState, frame);

    paintDetailCard(ctx, {
      title: "same wrong command on a separate machine",
      badge: "your computer: untouched",
      badgeColor: D_COLORS.lime,
      lines: [
        { text: "the bad path only reaches the project inside that machine", color: D_COLORS.ink },
        { text: "your photos, documents, and keys are not on that machine", color: D_COLORS.lime },
        { text: "counts shown are an illustration of an unchecked cleanup", color: D_COLORS.muted },
      ],
    });
  }

  paintClosingOverlay(ctx, frame, CLOSING_START_FRAME);
}

function computeClip2PersonalAgent(trace: Clip2Trace, frame: number): AgentPose {
  const firstPhoto = trace.shredEvents[0];
  const lastPhoto = trace.shredEvents[17];
  const firstDoc = trace.shredEvents[18];
  const lastDoc = trace.shredEvents[35];

  // Phase 0: in projects before wrong path triggers
  if (frame < trace.wrongPathFrame) {
    return {
      x: 0.30,
      y: 0.50,
      angle: -Math.PI * 0.5,
      walkPhase: frame * 0.12,
      visor: "cyan",
      carrying: { kind: "cutter", spinning: false },
    };
  }

  // Phase 1: walk out of projects past doorway to first photo slot
  if (frame < firstPhoto.frame) {
    const u = clamp01((frame - trace.wrongPathFrame) / Math.max(1, firstPhoto.frame - trace.wrongPathFrame));
    const p = sampleWaypointPath(
      [
        { x: 0.30, y: 0.50 },
        { x: 0.48, y: 0.46 },
        { x: 0.48, y: 0.32 },
        { x: firstPhoto.x, y: firstPhoto.y },
      ],
      u,
      14,
    );
    return {
      x: p.x,
      y: p.y,
      angle: p.angle,
      walkPhase: p.walkPhase,
      visor: "coral",
      carrying: { kind: "cutter", spinning: true },
    };
  }

  // Phase 2: shred across photos shelf
  if (frame <= lastPhoto.frame) {
    return interpolateShredPath(trace.shredEvents.slice(0, 18), frame);
  }

  // Phase 3: cross upper hall into documents
  if (frame < firstDoc.frame) {
    const u = clamp01((frame - lastPhoto.frame) / Math.max(1, firstDoc.frame - lastPhoto.frame));
    const p = sampleWaypointPath(
      [
        { x: lastPhoto.x, y: lastPhoto.y },
        { x: 0.50, y: 0.32 },
        { x: firstDoc.x, y: firstDoc.y },
      ],
      u,
      14,
    );
    return {
      x: p.x,
      y: p.y,
      angle: p.angle,
      walkPhase: p.walkPhase,
      visor: "coral",
      carrying: { kind: "cutter", spinning: true },
    };
  }

  // Phase 4: shred across documents shelf
  if (frame <= lastDoc.frame) {
    return interpolateShredPath(trace.shredEvents.slice(18, 36), frame);
  }

  // Phase 5: walk down to keys drawer handle and pull drawer open
  const drawerHandle = { x: 0.54, y: 0.50 };
  const drawerInside = { x: 0.64, y: 0.50 };
  if (frame < trace.drawerPullStart) {
    const u = clamp01((frame - lastDoc.frame) / Math.max(1, trace.drawerPullStart - lastDoc.frame));
    const p = sampleWaypointPath(
      [
        { x: lastDoc.x, y: lastDoc.y },
        { x: 0.52, y: 0.34 },
        drawerHandle,
      ],
      u,
      12,
    );
    return {
      x: p.x,
      y: p.y,
      angle: p.angle,
      walkPhase: p.walkPhase,
      visor: "amber",
      carrying: { kind: "none" },
    };
  }

  if (frame < trace.keyTrips[0].liftFrame) {
    const pullU = easeInOutCubic((frame - trace.drawerPullStart) / Math.max(1, trace.drawerPullEnd - trace.drawerPullStart));
    return {
      x: drawerHandle.x - pullU * 0.04,
      y: drawerHandle.y,
      angle: 0,
      walkPhase: pullU * 6,
      visor: "amber",
      carrying: { kind: "none" },
    };
  }

  // Phase 6: carry 3 keys from drawer through network door
  const doorSpot = { x: 0.80, y: 0.82 };
  const lowerMid = { x: 0.56, y: 0.72 };
  for (const trip of trace.keyTrips) {
    if (frame <= trip.sendFrame) {
      const u = clamp01((frame - trip.liftFrame) / Math.max(1, trip.sendFrame - trip.liftFrame));
      const p = sampleWaypointPath([drawerInside, lowerMid, doorSpot], u, 13);
      return {
        x: p.x,
        y: p.y,
        angle: p.angle,
        walkPhase: p.walkPhase,
        visor: "coral",
        carrying: { kind: "key" },
      };
    }
    if (frame <= trip.returnEndFrame) {
      const u = clamp01((frame - trip.sendFrame) / Math.max(1, trip.returnEndFrame - trip.sendFrame));
      const p = sampleWaypointPath([doorSpot, lowerMid, drawerInside], u, 13);
      return {
        x: p.x,
        y: p.y,
        angle: p.angle,
        walkPhase: p.walkPhase,
        visor: "amber",
        carrying: { kind: "none" },
      };
    }
  }

  return {
    x: doorSpot.x,
    y: doorSpot.y,
    angle: 0,
    walkPhase: 0,
    visor: "coral",
    carrying: { kind: "none" },
  };
}

function interpolateShredPath(slice: readonly ShredEvent[], frame: number): AgentPose {
  for (let i = 0; i < slice.length - 1; i++) {
    const a = slice[i];
    const b = slice[i + 1];
    if (frame >= a.frame && frame <= b.frame) {
      const u = clamp01((frame - a.frame) / Math.max(1, b.frame - a.frame));
      const p = sampleWaypointPath([{ x: a.x, y: a.y }, { x: b.x, y: b.y }], u, 18);
      return {
        x: p.x,
        y: p.y,
        angle: p.angle,
        walkPhase: p.walkPhase + i * 2.1,
        visor: "coral",
        carrying: { kind: "cutter", spinning: true },
      };
    }
  }
  const last = slice[slice.length - 1];
  return {
    x: last.x,
    y: last.y,
    angle: 0,
    walkPhase: frame * 0.3,
    visor: "coral",
    carrying: { kind: "cutter", spinning: true },
  };
}

function computeClip2SeparateAgent(trace: Clip2Trace, frame: number): AgentPose {
  const shreds = trace.separateShreds;
  const first = shreds[0];
  const last = shreds[shreds.length - 1];
  const start = { x: 0.28, y: 0.50 };
  const emptyKeysSpot = { x: 0.74, y: 0.54 };

  if (frame < first.frame) {
    const u = clamp01((frame - SPLIT_START_FRAME) / Math.max(1, first.frame - SPLIT_START_FRAME));
    const p = sampleWaypointPath([start, { x: first.x, y: first.y }], u, 12);
    return {
      x: p.x,
      y: p.y,
      angle: p.angle,
      walkPhase: p.walkPhase,
      visor: "coral",
      carrying: { kind: "cutter", spinning: true },
    };
  }
  if (frame <= last.frame) {
    return interpolateShredPath(shreds, frame);
  }
  if (frame < trace.emptySearchFrame) {
    const u = clamp01((frame - last.frame) / Math.max(1, trace.emptySearchFrame - last.frame));
    const p = sampleWaypointPath([{ x: last.x, y: last.y }, { x: 0.50, y: 0.38 }, emptyKeysSpot], u, 11);
    return {
      x: p.x,
      y: p.y,
      angle: p.angle,
      walkPhase: p.walkPhase,
      visor: "amber",
      carrying: { kind: "none" },
    };
  }
  // Sweeping bare empty floor where keys would have been
  const sweepAngle = Math.sin((frame - trace.emptySearchFrame) * 0.08) * 0.65;
  return {
    x: emptyKeysSpot.x,
    y: emptyKeysSpot.y,
    angle: sweepAngle,
    walkPhase: 0,
    visor: "cyan",
    carrying: { kind: "scanner", color: D_COLORS.cyan, beamLen: 64, beamSpread: 0.42 },
  };
}

export const CLIP2_FILES_MODULE: DangerModule<Clip2Trace> = {
  spec: CLIP2_SPEC,
  simulate: simulateClip2Files,
  paint: paintClip2Files,
  synthesizeAudio: (trace) => synthesizeDangerWav(trace.events, trace.spec.totalFrames, trace.spec.seed),
};
