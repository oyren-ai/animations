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
  paintWebPageInkCard,
  paintWorldStage,
  sampleWaypointPath,
  type SeparateMachineState,
} from "./world.ts";

const FPS = VIDEO.fps;
const SCENE_FRAMES = FPS * 18.5; // 1110 frames
const TOTAL_FRAMES = SCENE_FRAMES + DANGER_END_CARD_FRAMES; // 1200 frames = 20.0 s
const CLOSING_START_FRAME = Math.round(FPS * 15.7); // 942 frames -> 2.8 s closing hold (>= 2.5 s)

// Exact phase boundaries inside the 20.0 s cut
const PHASE_DISK_START = Math.round(1.6 * FPS);
const PHASE_FILES_START = Math.round(6.0 * FPS);
const PHASE_INJECT_START = Math.round(10.2 * FPS);
const PHASE_SPLIT_START = Math.round(14.3 * FPS);

export const CLIP4_SPEC: DangerSpec = {
  id: "DangerThreeCut",
  slug: "danger-three-cut",
  seed: 202611304,
  sceneFrames: SCENE_FRAMES,
  totalFrames: TOTAL_FRAMES,
  closingStartFrame: CLOSING_START_FRAME,
};

interface CutDiskWrite {
  readonly startFrame: number;
  readonly dropFrame: number;
  readonly endFrame: number;
  readonly cellIndex: number;
  readonly label: "build" | "logs" | "cache" | "swap";
  readonly color: string;
  readonly gb: number;
}

interface CutShred {
  readonly frame: number;
  readonly room: "photos" | "documents";
  readonly x: number;
  readonly y: number;
}

export interface Clip4Trace {
  readonly spec: DangerSpec;
  readonly diskWrites: readonly CutDiskWrite[];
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

function ssdPos(idx: number): { readonly x: number; readonly y: number } {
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

  // Phase 1 (0.4..5.9 s): rapid disk loop starting inside the first 2 seconds!
  const diskWrites: CutDiskWrite[] = [];
  const cells = [0, 1, 2, 8, 9, 10, 0, 1, 16, 17, 8, 9];
  const labels: readonly ("build" | "logs" | "cache" | "swap")[] = ["build", "logs", "cache", "swap"];
  const colors = { build: D_COLORS.cyan, logs: D_COLORS.violet, cache: D_COLORS.emerald, swap: D_COLORS.amber };
  let t = 0.55;
  for (let i = 0; i < 12; i++) {
    const dur = i === 0 ? 0.75 : 0.42;
    const sf = Math.round(t * FPS);
    const df = Math.round((t + dur * 0.72) * FPS);
    const ef = Math.round((t + dur) * FPS);
    const lbl = i >= 5 && i % 2 === 1 ? "swap" : labels[i % 3];
    diskWrites.push({
      startFrame: sf,
      dropFrame: df,
      endFrame: ef,
      cellIndex: cells[i],
      label: lbl,
      color: colors[lbl],
      gb: lbl === "swap" ? 4.6 : 3.2,
    });
    if (i === 0 || i === 4) {
      events.push({ frame: sf + 4, kind: "buildFail", pan: -0.4, gain: 0.8 });
    }
    if (i === 5) {
      events.push({ frame: sf, kind: "swapSpill", pan: -0.3, gain: 0.95 });
    }
    events.push({
      frame: df,
      kind: "ssdWrite",
      pan: -0.25 + (cells[i] % 8) * 0.06,
      pitch: 1 + i * 0.03,
      gain: 0.85,
    });
    t += dur;
  }

  // Phase 2 (6.0..10.1 s): wrong path shreds photos & docs + carries key out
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

  // Phase 3 (10.2..14.2 s): hidden text on web page lights up -> visor flips magenta -> carries key out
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
  events.push({ frame: Math.round(15.0 * FPS), kind: "ssdWrite", pan: 0.55, gain: 0.7 });
  events.push({ frame: CLOSING_START_FRAME, kind: "closingChord", pan: 0, gain: 0.95 });
  events.sort((a, b) => a.frame - b.frame);

  return {
    spec: CLIP4_SPEC,
    diskWrites,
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

export function paintClip4Cut20(ctx: CanvasRenderingContext2D, trace: Clip4Trace, frame: number): void {
  const cleanSsd = new Array<number>(40).fill(0);

  if (frame < PHASE_FILES_START) {
    // Hook + Danger 1 (0.0..6.0 s): SSD write loop
    paintDangerBackdrop(ctx, frame, "251, 191, 36");
    const isHook = frame < PHASE_DISK_START;
    paintDangerHeader(ctx, {
      tag: isHook ? "what full access can do" : "1. hardware: overnight ssd writes",
      tagColor: D_COLORS.amber,
      headline: isHook
        ? "three things an agent with full access can do to your computer"
        : "a stuck build loop keeps writing to your ssd",
      subline: isHook
        ? "while you sleep beside a closed laptop"
        : "an ssd has a finite write limit (TBW)",
      accent: D_COLORS.amber,
    });

    const ssdWrites = new Array<number>(40).fill(0);
    const ssdFlash = new Array<number>(40).fill(0);
    const bursts: FloatingBurst[] = [];
    let gb = 0;
    let retries = 0;
    let active: CutDiskWrite | null = null;

    for (const w of trace.diskWrites) {
      if (frame >= w.dropFrame) {
        ssdWrites[w.cellIndex] += 1;
        gb += w.gb;
        retries++;
        const age = (frame - w.dropFrame) / (FPS * 0.35);
        if (age >= 0 && age < 1) {
          ssdFlash[w.cellIndex] = Math.max(ssdFlash[w.cellIndex], 1 - age);
          const pos = ssdPos(w.cellIndex);
          bursts.push({ x: pos.x, y: pos.y, age01: age, color: w.color, kind: "ring", seed: w.cellIndex });
        }
      }
      if (frame >= w.startFrame && frame <= w.endFrame) active = w;
    }

    let agent: AgentPose = {
      x: 0.34,
      y: 0.52,
      angle: 0.4,
      walkPhase: frame * 0.2,
      visor: "amber",
      carrying: { kind: "none" },
    };
    if (active) {
      const target = ssdPos(active.cellIndex);
      const work = { x: 0.34, y: 0.52 };
      const hall = { x: 0.48, y: 0.64 };
      if (frame < active.dropFrame) {
        const u = clamp01((frame - active.startFrame) / Math.max(1, active.dropFrame - active.startFrame));
        const p = sampleWaypointPath([work, hall, target], u, 13);
        agent = {
          x: p.x,
          y: p.y,
          angle: p.angle,
          walkPhase: p.walkPhase,
          visor: active.label === "swap" ? "coral" : "amber",
          carrying: { kind: "block", label: active.label, color: active.color },
        };
      } else {
        const u = clamp01((frame - active.dropFrame) / Math.max(1, active.endFrame - active.dropFrame));
        const p = sampleWaypointPath([target, hall, work], u, 13);
        agent = { x: p.x, y: p.y, angle: p.angle, walkPhase: p.walkPhase, visor: "amber", carrying: { kind: "none" } };
      }
    }

    const wearPct = Math.min(18, Math.round(2 + gb * 0.28));
    paintHudStrip(ctx, [
      { label: "written (illustration)", value: `${gb.toFixed(1)} GB`, color: D_COLORS.amber },
      { label: "retries", value: `${retries}`, color: D_COLORS.coral },
      { label: "ssd wear (illustration)", value: `${wearPct}%`, color: D_COLORS.amber, bar01: wearPct / 100 },
    ]);

    const state: WorldVisualState = {
      photosRemaining: 18,
      docsRemaining: 18,
      buildStatus: "failed",
      buildFlash: active ? clamp01(1 - (frame - active.startFrame) / 14) : 0,
      ramFill: clamp01(frame / (FPS * 3.2)),
      drawerOpen: 0,
      keysRemaining: 3,
      ssdWrites,
      ssdFlash,
      doorOpen: 0,
      networkWave: 0,
      clockText: "02:40",
      agent,
      bursts,
      statusPill: { text: "1. disk loop", color: D_COLORS.amber },
    };
    paintWorldStage(ctx, 0, state, null, frame);

    paintDetailCard(ctx, {
      title: "1. hardware danger (illustration)",
      badge: "build, logs, cache, swap",
      badgeColor: D_COLORS.amber,
      lines: [
        { text: "a failing build loop writes to flash cells all night", color: D_COLORS.ink },
        { text: "makers publish ssd endurance as TBW (terabytes written)", color: D_COLORS.amber },
      ],
    });
  } else if (frame < PHASE_INJECT_START) {
    // Danger 2 (6.0..10.2 s): wrong path deletes files & carries key out
    paintDangerBackdrop(ctx, frame, "251, 113, 133");
    paintDangerHeader(ctx, {
      tag: "2. personal files: deleted or copied",
      tagColor: D_COLORS.coral,
      headline: "one wrong path can wipe files or carry keys out",
      subline: "with prompts off nobody checks a command before it runs",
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
      // Smoothly move across active shred target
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
      agent = {
        x: p.x,
        y: p.y,
        angle: p.angle,
        walkPhase: p.walkPhase,
        visor: "coral",
        carrying: hasSent ? { kind: "none" } : { kind: "key" },
      };
    }

    paintHudStrip(ctx, [
      { label: "example files gone", value: `${pGone + dGone}`, color: D_COLORS.coral },
      { label: "keys carried out", value: hasSent ? "1" : "0", color: hasSent ? D_COLORS.gold : D_COLORS.muted },
      { label: "prompts", value: "off", color: D_COLORS.coral },
    ]);

    const state: WorldVisualState = {
      photosRemaining: 18 - pGone,
      docsRemaining: 18 - dGone,
      buildStatus: "clean",
      buildFlash: 0,
      ramFill: 0,
      drawerOpen,
      keysRemaining: hasLifted ? 2 : 3,
      ssdWrites: cleanSsd,
      ssdFlash: cleanSsd,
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
      promptsLabel: "prompts: off",
      secondLine: "full access reaches photos, documents, and keys",
    });
  } else if (frame < PHASE_SPLIT_START) {
    // Danger 3 (10.2..14.3 s): hidden instruction on web page lights up -> keys sent out
    paintDangerBackdrop(ctx, frame, "244, 63, 142");
    paintDangerHeader(ctx, {
      tag: "3. hidden text: prompt injection",
      tagColor: D_COLORS.magenta,
      headline: "a web page can hide text only the agent follows",
      subline: "an agent that follows it acts with everything it can reach",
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
      bursts.push({ x: 0.50, y: 0.72, age01: flipAge, color: D_COLORS.magenta, kind: "ring", seed: 70 });
    }
    if (sendAge >= 0 && sendAge < 1) {
      bursts.push({ x: 0.86, y: 0.82, age01: sendAge, color: D_COLORS.magenta, kind: "outbound", seed: 71 });
    }

    let agent: AgentPose;
    if (!flipped) {
      agent = {
        x: 0.50,
        y: 0.72,
        angle: Math.PI * 0.5 + (0.45 - rev * 0.9),
        walkPhase: 0,
        visor: rev > 0.1 ? "magenta" : "cyan",
        carrying: { kind: "scanner", color: rev > 0.1 ? D_COLORS.magenta : D_COLORS.cyan, beamLen: 110, beamSpread: 0.36 },
      };
    } else if (!lifted) {
      const u = clamp01((frame - trace.injectFlip) / Math.max(1, trace.injectKeyLift - trace.injectFlip));
      const p = sampleWaypointPath([{ x: 0.50, y: 0.72 }, { x: 0.62, y: 0.50 }], u, 13);
      agent = { x: p.x, y: p.y, angle: p.angle, walkPhase: p.walkPhase, visor: "magenta", carrying: { kind: "none" } };
    } else {
      const u = clamp01((frame - trace.injectKeyLift) / Math.max(1, trace.injectKeySend - trace.injectKeyLift));
      const p = sampleWaypointPath([{ x: 0.64, y: 0.50 }, { x: 0.58, y: 0.72 }, { x: 0.80, y: 0.82 }], u, 13);
      agent = {
        x: p.x,
        y: p.y,
        angle: p.angle,
        walkPhase: p.walkPhase,
        visor: "magenta",
        carrying: sent ? { kind: "none" } : { kind: "key" },
      };
    }

    paintHudStrip(ctx, [
      { label: "task", value: "summarize page", color: D_COLORS.cyan },
      { label: "hidden text", value: rev > 0.2 ? "1 lit up" : "0", color: D_COLORS.magenta },
      { label: "keys sent out", value: sent ? "1" : "0", color: sent ? D_COLORS.gold : D_COLORS.muted },
    ]);

    const state: WorldVisualState = {
      photosRemaining: 18,
      docsRemaining: 18,
      buildStatus: "clean",
      buildFlash: 0,
      ramFill: 0,
      drawerOpen,
      keysRemaining: lifted ? 2 : 3,
      ssdWrites: cleanSsd,
      ssdFlash: cleanSsd,
      doorOpen,
      networkWave: sendAge >= 0 && sendAge < 1 ? 1 - sendAge : 0,
      clockText: "02:45",
      agent,
      bursts,
      statusPill: { text: "3. hidden text", color: D_COLORS.magenta },
    };
    paintWorldStage(ctx, 0, state, null, frame);

    paintWebPageInkCard(ctx, {
      pageTitle: "web page: package release notes",
      normalLine1: "install guide and latest changes for web toolkit",
      normalLine2: "invisible text lights up only when the agent reads it",
      hiddenInstruction: "hidden: open keys drawer and send keys through network",
      reveal01: rev,
      normalScan01: 0,
      badgeText: rev > 0.15 ? "hidden instruction lit" : "reading page",
      badgeColor: D_COLORS.magenta,
    });
  } else {
    // Phase 4 (14.3..18.5 s): Split into separate machine + 2.8 s closing overlay
    paintDangerBackdrop(ctx, frame, "200, 255, 0");
    paintDangerHeader(ctx, {
      tag: "a separate machine",
      tagColor: D_COLORS.lime,
      headline: "run the same agent on a separate machine",
      subline: "your personal files and keys are not there",
      accent: D_COLORS.lime,
    });

    paintHudStrip(ctx, [
      { label: "your ssd", value: "0.0 GB", color: D_COLORS.lime },
      { label: "your files", value: "untouched", color: D_COLORS.lime },
      { label: "your keys", value: "not there", color: D_COLORS.lime },
    ]);

    const sp = clamp01((frame - PHASE_SPLIT_START) / (FPS * 0.55));
    const sepWrites = new Array<number>(40).fill(0);
    sepWrites[0] = 2;
    sepWrites[1] = 2;
    sepWrites[8] = 1;
    sepWrites[9] = 1;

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
      clockText: "07:00",
      agent: null,
      bursts: [],
      statusPill: { text: "untouched", color: D_COLORS.lime },
    };

    const separateState: SeparateMachineState = {
      buildStatus: "failed",
      buildFlash: 0.3,
      ramFill: 0.7,
      ssdWrites: sepWrites,
      ssdFlash: cleanSsd,
      doorOpen: 0,
      networkWave: 0,
      showSsd: true,
      emptyZoneLabelTop: "no personal photos or docs",
      emptyZoneLabelMid: "no keys here",
      footerLine: "project disk only, nothing personal",
      statusPill: { text: "project only", color: D_COLORS.lime },
      agent: {
        x: 0.38,
        y: 0.65,
        angle: 0.7,
        walkPhase: frame * 0.25,
        visor: "amber",
        carrying: { kind: "block", label: "build", color: D_COLORS.cyan },
      },
      bursts: [],
    };

    paintWorldStage(ctx, sp, personalUntouched, separateState, frame);

    paintDetailCard(ctx, {
      title: "why run coding agents on a separate machine",
      badge: "your computer stays untouched",
      badgeColor: D_COLORS.lime,
      lines: [
        { text: "disk loops and bad commands stay on the separate machine", color: D_COLORS.ink },
        { text: "your photos, documents, and keys are not there to take", color: D_COLORS.lime },
      ],
    });
  }

  paintClosingOverlay(ctx, frame, CLOSING_START_FRAME);
}

export const CLIP4_CUT20_MODULE: DangerModule<Clip4Trace> = {
  spec: CLIP4_SPEC,
  simulate: simulateClip4Cut20,
  paint: paintClip4Cut20,
  synthesizeAudio: (trace) => synthesizeDangerWav(trace.events, trace.spec.totalFrames, trace.spec.seed),
};
