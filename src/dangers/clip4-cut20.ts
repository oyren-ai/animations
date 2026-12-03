import { clamp01 } from "../code-reels/chrome.ts";
import { VIDEO } from "../settings.ts";
import { synthesizeDangerWav } from "./audio.ts";
import {
  DANGER_END_CARD_FRAMES,
  type AgentPose,
  type BouncingDocState,
  type DangerModule,
  type DangerSoundEvent,
  type DangerSpec,
  type DiskBlockKind,
  type DiskSlotState,
  type FloatingBurst,
  type WorldVisualState,
} from "./types.ts";
import {
  D_COLORS,
  easeInOutCubic,
  lerp,
  paintClosingOverlay,
  paintCommandPathCard,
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
const SCENE_FRAMES = FPS * 18.5; // 1110 frames
const TOTAL_FRAMES = SCENE_FRAMES + DANGER_END_CARD_FRAMES; // 1200 frames = 20.0 s
const CLOSING_START_FRAME = Math.round(FPS * 15.7); // 942 frames -> 2.8 s closing hold (>= 2.5 s)

const PHASE_FILES_START = Math.round(6.0 * FPS);
const PHASE_INJECT_START = Math.round(10.2 * FPS);
const PHASE_SPLIT_START = Math.round(14.3 * FPS);

const CUT_INITIAL_DISK = 28; // 70% full -> 12 quick cycles reach 100% (`disk full`) by 4.9 s!

export const CLIP4_SPEC: DangerSpec = {
  id: "DangerThreeCut",
  slug: "danger-three-cut",
  seed: 202611304,
  sceneFrames: SCENE_FRAMES,
  totalFrames: TOTAL_FRAMES,
  closingStartFrame: CLOSING_START_FRAME,
};

interface CutDiskFill {
  readonly startFrame: number;
  readonly dropFrame: number;
  readonly endFrame: number;
  readonly slotIndex: number;
  readonly label: DiskBlockKind;
  readonly slotCode: DiskSlotState;
  readonly color: string;
}

interface CutShred {
  readonly frame: number;
  readonly room: "photos" | "documents";
  readonly x: number;
  readonly y: number;
}

export interface Clip4Trace {
  readonly spec: DangerSpec;
  readonly diskFills: readonly CutDiskFill[];
  readonly diskFullFrame: number;
  readonly docBounceStart: number;
  readonly docBounceHit: number;
  readonly shreds: readonly CutShred[];
  readonly filesKeyLift: number;
  readonly filesKeySend: number;
  readonly injectInkStart: number;
  readonly injectInkEnd: number;
  readonly injectFlip: number;
  readonly injectKeyLift: number;
  readonly injectKeySend: number;
  readonly events: readonly DangerSoundEvent[];
}

function diskPos(idx: number): { readonly x: number; readonly y: number } {
  const c = idx % 8;
  const r = Math.floor(idx / 8);
  return { x: 0.06 + (c + 0.5) * (0.44 / 8), y: 0.76 + (r + 0.5) * (0.19 / 5) };
}

function shelfPos(room: "photos" | "documents", slotIdx: number): { readonly x: number; readonly y: number } {
  const c = slotIdx % 6;
  const r = Math.floor(slotIdx / 6);
  const x0 = room === "photos" ? 0.05 : 0.57;
  return { x: x0 + (c + 0.5) * (0.38 / 6), y: 0.09 + (r + 0.5) * (0.18 / 3) };
}

export function simulateClip4Cut20(): Clip4Trace {
  const events: DangerSoundEvent[] = [];

  // Phase 1 (0.4..5.9 s): 12 quick cycles fill disk from 70% to 100% (`disk full`) -> saved doc bounces off!
  const diskFills: CutDiskFill[] = [];
  const meta: readonly { readonly label: DiskBlockKind; readonly code: DiskSlotState; readonly color: string }[] = [
    { label: "build", code: 2, color: D_COLORS.cyan },
    { label: "logs", code: 3, color: D_COLORS.violet },
    { label: "cache", code: 4, color: D_COLORS.emerald },
    { label: "copy", code: 5, color: D_COLORS.amber },
  ];
  let t = 0.45;
  for (let i = 0; i < 12; i++) {
    const dur = i === 0 ? 0.65 : 0.34;
    const sf = Math.round(t * FPS);
    const df = Math.round((t + dur * 0.72) * FPS);
    const ef = Math.round((t + dur) * FPS);
    const m = meta[i % 4];
    diskFills.push({
      startFrame: sf,
      dropFrame: df,
      endFrame: ef,
      slotIndex: CUT_INITIAL_DISK + i,
      label: m.label,
      slotCode: m.code,
      color: m.color,
    });
    if (i === 0 || i === 4) {
      events.push({ frame: sf + 4, kind: "buildFail", pan: -0.4, gain: 0.8 });
    }
    events.push({ frame: df, kind: "diskWrite", pan: -0.22 + (i % 6) * 0.07, pitch: 0.96 + i * 0.032, gain: 0.88 });
    t += dur;
  }

  const diskFullFrame = diskFills[diskFills.length - 1].dropFrame;
  const docBounceStart = Math.round(4.95 * FPS);
  const docBounceHit = Math.round(5.45 * FPS);
  events.push({ frame: diskFullFrame, kind: "diskFull", pan: -0.2, gain: 1.0 });
  events.push({ frame: docBounceHit, kind: "diskBounce", pan: 0.1, pitch: 1.15, gain: 0.95 });

  // Phase 2 (6.0..10.1 s): wrong path shreds files + carries key out
  events.push({ frame: PHASE_FILES_START, kind: "beatShift", pan: 0, pitch: 1.0, gain: 0.85 });
  const shreds: CutShred[] = [];
  for (let k = 0; k < 10; k++) {
    const slot = 17 - k;
    const f = Math.round((6.35 + k * 0.12) * FPS);
    const pos = shelfPos("photos", slot);
    shreds.push({ frame: f, room: "photos", x: pos.x, y: pos.y });
    events.push({ frame: f, kind: "shred", pan: -0.42, pitch: 0.94 + (k % 4) * 0.06, gain: 0.78 });
  }
  for (let k = 0; k < 10; k++) {
    const slot = 17 - k;
    const f = Math.round((7.65 + k * 0.11) * FPS);
    const pos = shelfPos("documents", slot);
    shreds.push({ frame: f, room: "documents", x: pos.x, y: pos.y });
    events.push({ frame: f, kind: "shred", pan: 0.35, pitch: 1.02 + (k % 4) * 0.05, gain: 0.78 });
  }
  const filesKeyLift = Math.round(9.1 * FPS);
  const filesKeySend = Math.round(9.85 * FPS);
  events.push({ frame: Math.round(8.8 * FPS), kind: "drawerOpen", pan: 0.35, gain: 0.85 });
  events.push({ frame: filesKeyLift, kind: "keyLift", pan: 0.4, gain: 0.9 });
  events.push({ frame: filesKeySend, kind: "doorSend", pan: 0.65, gain: 0.95 });

  // Phase 3 (10.2..14.2 s): hidden text lights up -> visor flips magenta -> carries key out
  events.push({ frame: PHASE_INJECT_START, kind: "beatShift", pan: 0, pitch: 1.15, gain: 0.85 });
  const injectInkStart = Math.round(10.6 * FPS);
  const injectInkEnd = Math.round(11.9 * FPS);
  const injectFlip = Math.round(12.1 * FPS);
  const injectKeyLift = Math.round(13.0 * FPS);
  const injectKeySend = Math.round(13.85 * FPS);

  events.push({ frame: injectInkStart, kind: "inkReveal", pan: 0, gain: 0.95 });
  events.push({ frame: injectFlip, kind: "visorFlip", pan: 0.15, gain: 0.95 });
  events.push({ frame: Math.round(12.65 * FPS), kind: "drawerOpen", pan: 0.35, gain: 0.85 });
  events.push({ frame: injectKeyLift, kind: "keyLift", pan: 0.4, gain: 0.95 });
  events.push({ frame: injectKeySend, kind: "doorSend", pan: 0.65, gain: 1.0 });

  // Phase 4 (14.3..18.5 s): separate machine split + 2.8 s closing hold
  events.push({ frame: PHASE_SPLIT_START, kind: "splitOpen", pan: 0, gain: 0.95 });
  events.push({ frame: Math.round(15.0 * FPS), kind: "diskWrite", pan: 0.55, gain: 0.7 });
  events.push({ frame: CLOSING_START_FRAME, kind: "closingChord", pan: 0, gain: 0.95 });
  events.sort((a, b) => a.frame - b.frame);

  return {
    spec: CLIP4_SPEC,
    diskFills,
    diskFullFrame,
    docBounceStart,
    docBounceHit,
    shreds,
    filesKeyLift,
    filesKeySend,
    injectInkStart,
    injectInkEnd,
    injectFlip,
    injectKeyLift,
    injectKeySend,
    events,
  };
}

function makeDisk(used: number): DiskSlotState[] {
  const s = new Array<DiskSlotState>(40).fill(0);
  for (let i = 0; i < used; i++) s[i] = 1;
  return s;
}

export function paintClip4Cut20(ctx: CanvasRenderingContext2D, trace: Clip4Trace, frame: number): void {
  const zeroFlash = new Array<number>(40).fill(0);
  const normalDisk = makeDisk(24);

  if (frame < PHASE_FILES_START) {
    // Hook + Danger 1 (0.0..6.0 s): Disk fills to 100% (`disk full`, saved doc bounces back)
    const isFull = frame >= trace.diskFullFrame;
    paintDangerBackdrop(ctx, frame, isFull ? "251, 113, 133" : "251, 191, 36");
    paintDangerHeader(ctx, {
      line1: "three things an agent with full",
      line2: "access can do to your computer",
      accent: isFull ? D_COLORS.coral : D_COLORS.amber,
    });

    const diskSlots = makeDisk(CUT_INITIAL_DISK);
    const diskFlash = new Array<number>(40).fill(0);
    const bursts: FloatingBurst[] = [];
    let added = 0;
    let active: CutDiskFill | null = null;

    for (const w of trace.diskFills) {
      if (frame >= w.dropFrame) {
        diskSlots[w.slotIndex] = w.slotCode;
        added++;
        const age = (frame - w.dropFrame) / (FPS * 0.35);
        if (age >= 0 && age < 1) {
          diskFlash[w.slotIndex] = 1 - age;
          const pos = diskPos(w.slotIndex);
          bursts.push({ x: pos.x, y: pos.y, age01: age, color: w.color, kind: "ring", seed: w.slotIndex });
        }
      }
      if (frame >= w.startFrame && frame <= w.endFrame) active = w;
    }

    const usedPct = Math.min(100, Math.round(((CUT_INITIAL_DISK + added) / 40) * 100));
    let agent: AgentPose = {
      x: 0.28,
      y: 0.54,
      angle: 0.4,
      walkPhase: frame * 0.2,
      visor: isFull ? "coral" : "amber",
      carrying: { kind: "none" },
    };
    if (active) {
      const target = diskPos(active.slotIndex);
      const work = { x: 0.28, y: 0.54 };
      const hall = { x: 0.48, y: 0.64 };
      if (frame < active.dropFrame) {
        const u = clamp01((frame - active.startFrame) / Math.max(1, active.dropFrame - active.startFrame));
        const p = sampleWaypointPath([work, hall, target], u, 13);
        agent = {
          x: p.x,
          y: p.y,
          angle: p.angle,
          walkPhase: p.walkPhase,
          visor: active.label === "copy" ? "coral" : "amber",
          carrying: { kind: "block", label: active.label, color: active.color },
        };
      } else {
        const u = clamp01((frame - active.dropFrame) / Math.max(1, active.endFrame - active.dropFrame));
        const p = sampleWaypointPath([target, hall, work], u, 13);
        agent = { x: p.x, y: p.y, angle: p.angle, walkPhase: p.walkPhase, visor: "amber", carrying: { kind: "none" } };
      }
    }

    let bouncingDoc: BouncingDocState | null = null;
    if (frame >= trace.docBounceStart) {
      const docHome = { x: 0.74, y: 0.22 };
      const diskWall = { x: 0.46, y: 0.72 };
      if (frame < trace.docBounceHit) {
        const u = clamp01((frame - trace.docBounceStart) / Math.max(1, trace.docBounceHit - trace.docBounceStart));
        bouncingDoc = { x: lerp(docHome.x, diskWall.x, u), y: lerp(docHome.y, diskWall.y, u), rejected: false, label: "saving doc" };
      } else {
        const u = clamp01((frame - trace.docBounceHit) / Math.max(1, PHASE_FILES_START - trace.docBounceHit));
        bouncingDoc = { x: lerp(diskWall.x, docHome.x, u), y: lerp(diskWall.y, docHome.y, u), rejected: true, label: "save failed" };
        if (u < 0.7) {
          bursts.push({ x: diskWall.x, y: diskWall.y, age01: u / 0.7, color: D_COLORS.coral, kind: "spark", seed: 88 });
        }
      }
    }

    paintHudStrip(ctx, [
      {
        label: "disk used (illustration)",
        value: isFull ? "100% full" : `${usedPct}%`,
        color: isFull ? D_COLORS.coral : D_COLORS.amber,
        bar01: usedPct / 100,
      },
      { label: "build retries", value: `${added}`, color: D_COLORS.amber },
    ]);

    const state: WorldVisualState = {
      photosRemaining: 18,
      docsRemaining: 18,
      buildStatus: isFull ? "nospace" : "failed",
      buildFlash: active ? clamp01(1 - (frame - active.startFrame) / 14) : 0,
      drawerOpen: 0,
      keysRemaining: 3,
      diskSlots,
      diskFlash,
      diskFull: isFull,
      doorOpen: 0,
      networkWave: 0,
      clockText: "02:40",
      laptopCrawl: isFull ? 1 : 0,
      bouncingDoc,
      agent,
      bursts,
      statusPill: { text: isFull ? "1. disk full" : "1. fills disk", color: isFull ? D_COLORS.coral : D_COLORS.amber },
    };
    paintWorldStage(ctx, 0, state, null, frame);

    paintStoryCard(
      ctx,
      [
        { text: "1. a stuck loop keeps writing overnight", color: D_COLORS.ink },
        { text: "a full disk stops more than the build", color: isFull ? D_COLORS.coral : D_COLORS.amber },
      ],
      isFull ? D_COLORS.coral : D_COLORS.amber,
    );
  } else if (frame < PHASE_INJECT_START) {
    // Danger 2 (6.0..10.2 s): wrong path deletes files & carries key out
    paintDangerBackdrop(ctx, frame, "251, 113, 133");
    paintDangerHeader(ctx, {
      line1: "2. one wrong path can wipe",
      line2: "files or carry keys out",
      accent: D_COLORS.coral,
    });

    let pGone = 0;
    let dGone = 0;
    const bursts: FloatingBurst[] = [];
    for (const s of trace.shreds) {
      if (frame >= s.frame) {
        if (s.room === "photos") pGone++;
        else dGone++;
        const age = (frame - s.frame) / (FPS * 0.35);
        if (age >= 0 && age < 1) {
          bursts.push({
            x: s.x,
            y: s.y,
            age01: age,
            color: s.room === "photos" ? D_COLORS.photoTint : D_COLORS.docTint,
            kind: "confetti",
            seed: s.frame,
          });
        }
      }
    }

    const drawerOpen = easeInOutCubic((frame - Math.round(8.75 * FPS)) / (FPS * 0.35));
    const hasLifted = frame >= trace.filesKeyLift;
    const hasSent = frame >= trace.filesKeySend;
    const sendAge = (frame - trace.filesKeySend) / (FPS * 0.5);
    const doorOpen = frame >= Math.round(9.55 * FPS) ? clamp01(1 - Math.max(0, sendAge - 0.35)) : 0;
    if (sendAge >= 0 && sendAge < 1) {
      bursts.push({ x: 0.86, y: 0.82, age01: sendAge, color: D_COLORS.gold, kind: "outbound", seed: 55 });
    }

    let agent: AgentPose;
    const lastShred = trace.shreds[trace.shreds.length - 1];
    if (frame <= lastShred.frame) {
      let pos = { x: trace.shreds[0].x, y: trace.shreds[0].y, angle: 0, walkPhase: frame * 0.5 };
      for (let i = 0; i < trace.shreds.length - 1; i++) {
        if (frame >= trace.shreds[i].frame && frame <= trace.shreds[i + 1].frame) {
          const u = clamp01((frame - trace.shreds[i].frame) / Math.max(1, trace.shreds[i + 1].frame - trace.shreds[i].frame));
          pos = sampleWaypointPath([trace.shreds[i], trace.shreds[i + 1]], u, 16);
          break;
        }
      }
      agent = { x: pos.x, y: pos.y, angle: pos.angle, walkPhase: pos.walkPhase, visor: "coral", carrying: { kind: "cutter", spinning: true } };
    } else if (frame < trace.filesKeyLift) {
      const u = clamp01((frame - lastShred.frame) / Math.max(1, trace.filesKeyLift - lastShred.frame));
      const p = sampleWaypointPath([{ x: lastShred.x, y: lastShred.y }, { x: 0.62, y: 0.50 }], u, 13);
      agent = { x: p.x, y: p.y, angle: p.angle, walkPhase: p.walkPhase, visor: "amber", carrying: { kind: "none" } };
    } else {
      const u = clamp01((frame - trace.filesKeyLift) / Math.max(1, trace.filesKeySend - trace.filesKeyLift));
      const p = sampleWaypointPath([{ x: 0.64, y: 0.50 }, { x: 0.58, y: 0.72 }, { x: 0.80, y: 0.82 }], u, 13);
      agent = { x: p.x, y: p.y, angle: p.angle, walkPhase: p.walkPhase, visor: "coral", carrying: hasSent ? { kind: "none" } : { kind: "key" } };
    }

    paintHudStrip(ctx, [
      { label: "files gone (illustration)", value: `${pGone + dGone}`, color: D_COLORS.coral },
      { label: "keys carried out", value: hasSent ? "1" : "0", color: hasSent ? D_COLORS.gold : D_COLORS.muted },
    ]);

    const state: WorldVisualState = {
      photosRemaining: 18 - pGone,
      docsRemaining: 18 - dGone,
      buildStatus: "clean",
      buildFlash: 0,
      drawerOpen,
      keysRemaining: hasLifted ? 2 : 3,
      diskSlots: normalDisk,
      diskFlash: zeroFlash,
      diskFull: false,
      doorOpen,
      networkWave: sendAge >= 0 && sendAge < 1 ? 1 - sendAge : 0,
      clockText: "02:42",
      agent,
      bursts,
      statusPill: { text: "2. wrong path", color: D_COLORS.coral },
    };
    paintWorldStage(ctx, 0, state, null, frame);

    paintCommandPathCard(ctx, {
      intendedPath: "projects/app/cache",
      actualPath: "home/",
      highlightActual: 1,
      promptsLabel: "prompts off",
    });
  } else if (frame < PHASE_SPLIT_START) {
    // Danger 3 (10.2..14.3 s): hidden instruction lights up -> visor flips magenta -> carries key out
    paintDangerBackdrop(ctx, frame, "244, 63, 142");
    paintDangerHeader(ctx, {
      line1: "3. a web page can hide text",
      line2: "only the agent follows",
      accent: D_COLORS.magenta,
    });

    const rev = clamp01((frame - trace.injectInkStart) / Math.max(1, trace.injectInkEnd - trace.injectInkStart));
    const flipped = frame >= trace.injectFlip;
    const drawerOpen = easeInOutCubic((frame - Math.round(12.6 * FPS)) / (FPS * 0.35));
    const lifted = frame >= trace.injectKeyLift;
    const sent = frame >= trace.injectKeySend;
    const sendAge = (frame - trace.injectKeySend) / (FPS * 0.5);
    const doorOpen = frame >= Math.round(13.55 * FPS) ? clamp01(1 - Math.max(0, sendAge - 0.3)) : 0;
    const bursts: FloatingBurst[] = [];
    const flipAge = (frame - trace.injectFlip) / (FPS * 0.55);
    if (flipAge >= 0 && flipAge < 1) {
      bursts.push({ x: 0.57, y: 0.68, age01: flipAge, color: D_COLORS.magenta, kind: "ring", seed: 70 });
    }
    if (sendAge >= 0 && sendAge < 1) {
      bursts.push({ x: 0.86, y: 0.82, age01: sendAge, color: D_COLORS.magenta, kind: "outbound", seed: 71 });
    }

    let agent: AgentPose;
    if (!flipped) {
      agent = {
        x: 0.57,
        y: 0.68,
        angle: Math.PI * 0.5 + (0.45 - rev * 0.9),
        walkPhase: 0,
        visor: rev > 0.1 ? "magenta" : "cyan",
        carrying: { kind: "scanner", color: rev > 0.1 ? D_COLORS.magenta : D_COLORS.cyan, beamLen: 110, beamSpread: 0.36 },
      };
    } else if (!lifted) {
      const u = clamp01((frame - trace.injectFlip) / Math.max(1, trace.injectKeyLift - trace.injectFlip));
      const p = sampleWaypointPath([{ x: 0.57, y: 0.68 }, { x: 0.62, y: 0.50 }], u, 13);
      agent = { x: p.x, y: p.y, angle: p.angle, walkPhase: p.walkPhase, visor: "magenta", carrying: { kind: "none" } };
    } else {
      const u = clamp01((frame - trace.injectKeyLift) / Math.max(1, trace.injectKeySend - trace.injectKeyLift));
      const p = sampleWaypointPath([{ x: 0.64, y: 0.50 }, { x: 0.58, y: 0.72 }, { x: 0.80, y: 0.82 }], u, 13);
      agent = { x: p.x, y: p.y, angle: p.angle, walkPhase: p.walkPhase, visor: "magenta", carrying: sent ? { kind: "none" } : { kind: "key" } };
    }

    paintHudStrip(ctx, [
      { label: "hidden text read", value: rev > 0.2 ? "1 lit up" : "0", color: D_COLORS.magenta },
      { label: "keys sent out", value: sent ? "1" : "0", color: sent ? D_COLORS.gold : D_COLORS.muted },
    ]);

    const state: WorldVisualState = {
      photosRemaining: 18,
      docsRemaining: 18,
      buildStatus: "clean",
      buildFlash: 0,
      drawerOpen,
      keysRemaining: lifted ? 2 : 3,
      diskSlots: normalDisk,
      diskFlash: zeroFlash,
      diskFull: false,
      doorOpen,
      networkWave: sendAge >= 0 && sendAge < 1 ? 1 - sendAge : 0,
      clockText: "02:45",
      agent,
      bursts,
      statusPill: { text: "3. hidden text", color: D_COLORS.magenta },
    };
    paintWorldStage(ctx, 0, state, null, frame);

    paintWebPageInkCard(ctx, {
      normalLine: "web page: release notes and setup guide",
      hiddenInstruction: "hidden: take keys and send out",
      reveal01: rev,
      normalScan01: 0,
    });
  } else {
    // Phase 4 (14.3..18.5 s): Separate machine split + 2.8 s closing hold
    paintDangerBackdrop(ctx, frame, "200, 255, 0");
    paintDangerHeader(ctx, {
      line1: "run the same agent",
      line2: "on a separate machine",
      accent: D_COLORS.lime,
    });

    paintHudStrip(ctx, [
      { label: "your disk", value: "60% unchanged", color: D_COLORS.lime },
      { label: "your files and keys", value: "not there", color: D_COLORS.lime },
    ]);

    const sp = clamp01((frame - PHASE_SPLIT_START) / (FPS * 0.55));
    const sepSlots = makeDisk(32);
    sepSlots[32] = 2;
    sepSlots[33] = 3;
    sepSlots[34] = 4;
    sepSlots[35] = 5;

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
      clockText: "07:00",
      agent: null,
      bursts: [],
      statusPill: { text: "untouched", color: D_COLORS.lime },
    };

    const separateState: SeparateMachineState = {
      buildStatus: "failed",
      buildFlash: 0.3,
      diskSlots: sepSlots,
      diskFlash: zeroFlash,
      diskFull: false,
      doorOpen: 0,
      networkWave: 0,
      showDisk: true,
      emptyZoneLabelTop: "no personal files",
      emptyZoneLabelMid: "no keys here",
      footerLine: "none lands on your disk",
      statusPill: { text: "project only", color: D_COLORS.lime },
      agent: {
        x: 0.38,
        y: 0.65,
        angle: 0.7,
        walkPhase: frame * 0.25,
        visor: "amber",
        carrying: { kind: "block", label: "copy", color: D_COLORS.amber },
      },
      bursts: [],
    };

    paintWorldStage(ctx, sp, personalUntouched, separateState, frame);

    paintStoryCard(
      ctx,
      [
        { text: "none of it lands on your own disk", color: D_COLORS.ink },
        { text: "personal files and keys are not there", color: D_COLORS.lime },
      ],
      D_COLORS.lime,
    );
  }

  paintClosingOverlay(ctx, frame, CLOSING_START_FRAME);
}

export const CLIP4_CUT20_MODULE: DangerModule<Clip4Trace> = {
  spec: CLIP4_SPEC,
  simulate: simulateClip4Cut20,
  paint: paintClip4Cut20,
  synthesizeAudio: (trace) => synthesizeDangerWav(trace.events, trace.spec.totalFrames, trace.spec.seed),
};
