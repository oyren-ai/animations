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
  paintCommandPathCard,
  paintDangerBackdrop,
  paintDangerHeader,
  paintHudStrip,
  paintStoryCard,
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
  readonly idx: number;
  readonly x: number;
  readonly y: number;
}

interface KeyTrip {
  readonly keyIndex: number;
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
    x: 0.11 + (slotIdx + 0.5) * (0.34 / 6),
    y: 0.21,
  };
}

export function simulateClip2Files(): Clip2Trace {
  const wrongPathFrame = Math.round(0.65 * FPS);
  const shredEvents: ShredEvent[] = [];
  const events: DangerSoundEvent[] = [];

  events.push({ frame: wrongPathFrame, kind: "buildFail", pan: 0, gain: 0.9 });
  events.push({ frame: Math.round(1.05 * FPS), kind: "footstep", pan: -0.25, gain: 0.7 });
  events.push({ frame: Math.round(1.32 * FPS), kind: "footstep", pan: -0.32, gain: 0.7 });

  for (let k = 0; k < 18; k++) {
    const slotIdx = 17 - k;
    const f = Math.round((1.65 + k * 0.25) * FPS);
    const pos = shelfSlotPos("photos", slotIdx);
    shredEvents.push({ frame: f, room: "photos", idx: slotIdx, x: pos.x, y: pos.y });
    events.push({
      frame: f,
      kind: "shred",
      pan: -0.55 + ((slotIdx % 6) / 5) * 0.28,
      pitch: 0.92 + (k % 5) * 0.06,
      gain: 0.85,
    });
  }

  events.push({ frame: Math.round(6.35 * FPS), kind: "footstep", pan: 0, gain: 0.7 });
  events.push({ frame: Math.round(6.58 * FPS), kind: "footstep", pan: 0.25, gain: 0.7 });

  for (let k = 0; k < 18; k++) {
    const slotIdx = 17 - k;
    const f = Math.round((6.85 + k * 0.25) * FPS);
    const pos = shelfSlotPos("documents", slotIdx);
    shredEvents.push({ frame: f, room: "documents", idx: slotIdx, x: pos.x, y: pos.y });
    events.push({
      frame: f,
      kind: "shred",
      pan: 0.22 + ((slotIdx % 6) / 5) * 0.35,
      pitch: 1.0 + (k % 5) * 0.055,
      gain: 0.85,
    });
  }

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

function makeNormalDisk(): DiskSlotState[] {
  const s = new Array<DiskSlotState>(40).fill(0);
  for (let i = 0; i < 24; i++) s[i] = 1;
  return s;
}

export function paintClip2Files(ctx: CanvasRenderingContext2D, trace: Clip2Trace, frame: number): void {
  const t = frame / FPS;
  const inSplit = frame >= SPLIT_START_FRAME;
  const splitProgress = clamp01((frame - SPLIT_START_FRAME) / Math.max(1, SPLIT_END_FRAME - SPLIT_START_FRAME));

  paintDangerBackdrop(ctx, frame, inSplit ? "200, 255, 0" : "251, 113, 133");

  const normalDisk = makeNormalDisk();
  const zeroFlash = new Array<number>(40).fill(0);

  if (!inSplit) {
    paintDangerHeader(ctx, {
      line1: "what if a cleanup command",
      line2: "uses the wrong path?",
      accent: D_COLORS.coral,
    });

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

    const agent = computeClip2PersonalAgent(trace, frame);

    // 2 wide, phone-legible HUD tiles (>= 26 px labels, 42 px values)
    paintHudStrip(ctx, [
      {
        label: "files gone (illustration)",
        value: `${photosGone + docsGone}`,
        color: photosGone + docsGone > 0 ? D_COLORS.coral : D_COLORS.ink,
      },
      {
        label: "keys carried out",
        value: `${keysSent} / 3`,
        color: keysSent > 0 ? D_COLORS.gold : D_COLORS.muted,
      },
    ]);

    const keyLabel = keysSent === 1 ? "1 key out" : `${keysSent} keys out`;
    const personalState: WorldVisualState = {
      photosRemaining: 18 - photosGone,
      docsRemaining: 18 - docsGone,
      buildStatus: "clean",
      buildFlash: 0,
      drawerOpen,
      keysRemaining: 3 - keysTaken,
      diskSlots: normalDisk,
      diskFlash: zeroFlash,
      diskFull: false,
      doorOpen,
      networkWave,
      clockText: "02:18",
      agent,
      bursts,
      statusPill: {
        text: keysSent > 0 ? keyLabel : t >= 11.4 ? "reading keys" : frame >= trace.wrongPathFrame ? "wrong path" : "full access",
        color: keysSent > 0 ? D_COLORS.gold : D_COLORS.coral,
      },
    };

    paintWorldStage(ctx, 0, personalState, null, frame);

    // At most 2 clear >= 30 px lines on screen at once, each held >= 3.5 s!
    if (t < 7.2) {
      paintCommandPathCard(ctx, {
        intendedPath: "projects/app/cache",
        actualPath: "home/",
        highlightActual: clamp01((frame - trace.wrongPathFrame) / 18),
        promptsLabel: "prompts off",
      });
    } else if (t < 11.5) {
      paintStoryCard(
        ctx,
        [
          { text: "full access runs any command you can", color: D_COLORS.ink },
          { text: "prompts off means nobody checks first", color: D_COLORS.coral },
        ],
        D_COLORS.coral,
      );
    } else {
      paintStoryCard(
        ctx,
        [
          { text: "anything you can read, it can read too", color: D_COLORS.ink },
          { text: "it can carry keys out the network door", color: D_COLORS.gold },
        ],
        D_COLORS.gold,
      );
    }
  } else {
    paintDangerHeader(ctx, {
      line1: "now run the same bad command",
      line2: "on a separate machine",
      accent: D_COLORS.lime,
    });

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
      sepBursts.push({ x: 0.74, y: 0.54, age01: sonarAge, color: D_COLORS.cyan, kind: "ring", seed: 77 });
    }

    const sepAgent = computeClip2SeparateAgent(trace, frame);

    paintHudStrip(ctx, [
      { label: "your files gone", value: "0", color: D_COLORS.lime },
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
      clockText: "02:18",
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
      projectFilesRemaining: 6 - sepGone,
      emptyZoneLabelTop: sepGone >= 6 ? "project files only" : "no personal files",
      emptyZoneLabelMid: "no keys here",
      footerLine: "wrong path hits project only",
      statusPill: { text: "project only", color: D_COLORS.lime },
      agent: sepAgent,
      bursts: sepBursts,
    };

    paintWorldStage(ctx, splitProgress, personalUntouched, separateState, frame);

    paintStoryCard(
      ctx,
      [
        { text: "only the project lives on that machine", color: D_COLORS.ink },
        { text: "your photos, docs, and keys stay untouched", color: D_COLORS.lime },
      ],
      D_COLORS.lime,
    );
  }

  paintClosingOverlay(ctx, frame, CLOSING_START_FRAME);
}

function computeClip2PersonalAgent(trace: Clip2Trace, frame: number): AgentPose {
  const firstPhoto = trace.shredEvents[0];
  const lastPhoto = trace.shredEvents[17];
  const firstDoc = trace.shredEvents[18];
  const lastDoc = trace.shredEvents[35];

  if (frame < trace.wrongPathFrame) {
    return { x: 0.30, y: 0.52, angle: -Math.PI * 0.5, walkPhase: frame * 0.12, visor: "cyan", carrying: { kind: "cutter", spinning: false } };
  }

  if (frame < firstPhoto.frame) {
    const u = clamp01((frame - trace.wrongPathFrame) / Math.max(1, firstPhoto.frame - trace.wrongPathFrame));
    const p = sampleWaypointPath(
      [{ x: 0.30, y: 0.52 }, { x: 0.48, y: 0.46 }, { x: 0.48, y: 0.32 }, { x: firstPhoto.x, y: firstPhoto.y }],
      u,
      14,
    );
    return { x: p.x, y: p.y, angle: p.angle, walkPhase: p.walkPhase, visor: "coral", carrying: { kind: "cutter", spinning: true } };
  }

  if (frame <= lastPhoto.frame) return interpolateShredPath(trace.shredEvents.slice(0, 18), frame);

  if (frame < firstDoc.frame) {
    const u = clamp01((frame - lastPhoto.frame) / Math.max(1, firstDoc.frame - lastPhoto.frame));
    const p = sampleWaypointPath([{ x: lastPhoto.x, y: lastPhoto.y }, { x: 0.50, y: 0.32 }, { x: firstDoc.x, y: firstDoc.y }], u, 14);
    return { x: p.x, y: p.y, angle: p.angle, walkPhase: p.walkPhase, visor: "coral", carrying: { kind: "cutter", spinning: true } };
  }

  if (frame <= lastDoc.frame) return interpolateShredPath(trace.shredEvents.slice(18, 36), frame);

  const drawerHandle = { x: 0.54, y: 0.50 };
  const drawerInside = { x: 0.64, y: 0.50 };
  if (frame < trace.drawerPullStart) {
    const u = clamp01((frame - lastDoc.frame) / Math.max(1, trace.drawerPullStart - lastDoc.frame));
    const p = sampleWaypointPath([{ x: lastDoc.x, y: lastDoc.y }, { x: 0.52, y: 0.34 }, drawerHandle], u, 12);
    return { x: p.x, y: p.y, angle: p.angle, walkPhase: p.walkPhase, visor: "amber", carrying: { kind: "none" } };
  }

  if (frame < trace.keyTrips[0].liftFrame) {
    const pullU = easeInOutCubic((frame - trace.drawerPullStart) / Math.max(1, trace.drawerPullEnd - trace.drawerPullStart));
    return { x: drawerHandle.x - pullU * 0.04, y: drawerHandle.y, angle: 0, walkPhase: pullU * 6, visor: "amber", carrying: { kind: "none" } };
  }

  const doorSpot = { x: 0.80, y: 0.82 };
  const lowerMid = { x: 0.56, y: 0.72 };
  for (const trip of trace.keyTrips) {
    if (frame <= trip.sendFrame) {
      const u = clamp01((frame - trip.liftFrame) / Math.max(1, trip.sendFrame - trip.liftFrame));
      const p = sampleWaypointPath([drawerInside, lowerMid, doorSpot], u, 13);
      return { x: p.x, y: p.y, angle: p.angle, walkPhase: p.walkPhase, visor: "coral", carrying: { kind: "key" } };
    }
    if (frame <= trip.returnEndFrame) {
      const u = clamp01((frame - trip.sendFrame) / Math.max(1, trip.returnEndFrame - trip.sendFrame));
      const p = sampleWaypointPath([doorSpot, lowerMid, drawerInside], u, 13);
      return { x: p.x, y: p.y, angle: p.angle, walkPhase: p.walkPhase, visor: "amber", carrying: { kind: "none" } };
    }
  }

  return { x: doorSpot.x, y: doorSpot.y, angle: 0, walkPhase: 0, visor: "coral", carrying: { kind: "none" } };
}

function interpolateShredPath(slice: readonly ShredEvent[], frame: number): AgentPose {
  for (let i = 0; i < slice.length - 1; i++) {
    const a = slice[i];
    const b = slice[i + 1];
    if (frame >= a.frame && frame <= b.frame) {
      const u = clamp01((frame - a.frame) / Math.max(1, b.frame - a.frame));
      const p = sampleWaypointPath([{ x: a.x, y: a.y }, { x: b.x, y: b.y }], u, 18);
      return { x: p.x, y: p.y, angle: p.angle, walkPhase: p.walkPhase + i * 2.1, visor: "coral", carrying: { kind: "cutter", spinning: true } };
    }
  }
  const last = slice[slice.length - 1];
  return { x: last.x, y: last.y, angle: 0, walkPhase: frame * 0.3, visor: "coral", carrying: { kind: "cutter", spinning: true } };
}

function computeClip2SeparateAgent(trace: Clip2Trace, frame: number): AgentPose {
  const shreds = trace.separateShreds;
  const first = shreds[0];
  const last = shreds[shreds.length - 1];
  const start = { x: 0.28, y: 0.52 };
  const emptyKeysSpot = { x: 0.74, y: 0.55 };

  if (frame < first.frame) {
    const u = clamp01((frame - SPLIT_START_FRAME) / Math.max(1, first.frame - SPLIT_START_FRAME));
    const p = sampleWaypointPath([start, { x: first.x, y: first.y }], u, 12);
    return { x: p.x, y: p.y, angle: p.angle, walkPhase: p.walkPhase, visor: "coral", carrying: { kind: "cutter", spinning: true } };
  }
  if (frame <= last.frame) return interpolateShredPath(shreds, frame);
  if (frame < trace.emptySearchFrame) {
    const u = clamp01((frame - last.frame) / Math.max(1, trace.emptySearchFrame - last.frame));
    const p = sampleWaypointPath([{ x: last.x, y: last.y }, { x: 0.50, y: 0.38 }, emptyKeysSpot], u, 11);
    return { x: p.x, y: p.y, angle: p.angle, walkPhase: p.walkPhase, visor: "amber", carrying: { kind: "none" } };
  }
  const sweepAngle = Math.sin((frame - trace.emptySearchFrame) * 0.08) * 0.65;
  return { x: emptyKeysSpot.x, y: emptyKeysSpot.y, angle: sweepAngle, walkPhase: 0, visor: "cyan", carrying: { kind: "scanner", color: D_COLORS.cyan, beamLen: 64, beamSpread: 0.42 } };
}

export const CLIP2_FILES_MODULE: DangerModule<Clip2Trace> = {
  spec: CLIP2_SPEC,
  simulate: simulateClip2Files,
  paint: paintClip2Files,
  synthesizeAudio: (trace) => synthesizeDangerWav(trace.events, trace.spec.totalFrames, trace.spec.seed),
};
