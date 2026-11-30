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
  lerp,
  paintClosingOverlay,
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
const SPLIT_START_FRAME = FPS * 22.0; // 1320 frames
const SPLIT_END_FRAME = FPS * 22.9; // 1374 frames

// Personal disk starts at 60% occupied (24 / 40 existing slots); 16 cycles fill slots 24..39 -> 100% (`disk full`)!
const PERSONAL_INITIAL_SLOTS = 24;
const SEPARATE_INITIAL_SLOTS = 28; // Separate project disk starts at 70% so 12 cycles visibly hit 100% inside Beat 3

export const CLIP1_SPEC: DangerSpec = {
  id: "DangerDisk",
  slug: "danger-disk",
  seed: 202611301,
  sceneFrames: SCENE_FRAMES,
  totalFrames: TOTAL_FRAMES,
  closingStartFrame: CLOSING_START_FRAME,
};

interface FillCycle {
  readonly index: number;
  readonly startFrame: number;
  readonly failFrame: number;
  readonly pickupFrame: number;
  readonly dropFrame: number;
  readonly endFrame: number;
  readonly slotIndex: number; // 0..39
  readonly blockLabel: DiskBlockKind;
  readonly slotCode: DiskSlotState;
  readonly blockColor: string;
}

export interface Clip1Trace {
  readonly spec: DangerSpec;
  readonly personalCycles: readonly FillCycle[];
  readonly separateCycles: readonly FillCycle[];
  readonly diskFullFrame: number;
  readonly buildBounceStart: number;
  readonly buildBounceHit: number;
  readonly buildBounceEnd: number;
  readonly docBounceStart: number;
  readonly docBounceHit: number;
  readonly docBounceEnd: number;
  readonly crawlStartFrame: number;
  readonly separateFullFrame: number;
  readonly events: readonly DangerSoundEvent[];
}

const BLOCK_META: Readonly<Record<DiskBlockKind, { readonly code: DiskSlotState; readonly color: string }>> = {
  build: { code: 2, color: D_COLORS.cyan },
  logs: { code: 3, color: D_COLORS.violet },
  cache: { code: 4, color: D_COLORS.emerald },
  copy: { code: 5, color: D_COLORS.amber },
};

function diskSlotPos(slotIdx: number): { readonly x: number; readonly y: number } {
  const col = slotIdx % 8;
  const row = Math.floor(slotIdx / 8);
  return {
    x: 0.06 + (col + 0.5) * (0.44 / 8),
    y: 0.76 + (row + 0.5) * (0.19 / 5),
  };
}

function buildFillCycles(
  startSec: number,
  endSec: number,
  initialUsed: number,
): FillCycle[] {
  const count = 40 - initialUsed;
  const span = endSec - startSec;
  const order: readonly DiskBlockKind[] = ["build", "logs", "cache", "copy"];
  const cycles: FillCycle[] = [];

  // Slightly faster pace over time while ensuring first drop lands inside the 2 s hook (at ~1.35 s!)
  const weights: number[] = [];
  let sumW = 0;
  for (let i = 0; i < count; i++) {
    const w = i === 0 ? 1.45 : lerp(1.15, 0.72, i / Math.max(1, count - 1));
    weights.push(w);
    sumW += w;
  }

  let t = startSec;
  for (let i = 0; i < count; i++) {
    const dur = (weights[i] / sumW) * span;
    const label = order[i % order.length];
    const meta = BLOCK_META[label];
    const startFrame = Math.round(t * FPS);
    const failFrame = Math.round((t + dur * 0.22) * FPS);
    const pickupFrame = Math.round((t + dur * 0.34) * FPS);
    const dropFrame = Math.round((t + dur * 0.78) * FPS);
    const endFrame = Math.round((t + dur) * FPS);
    cycles.push({
      index: i,
      startFrame,
      failFrame,
      pickupFrame,
      dropFrame,
      endFrame,
      slotIndex: initialUsed + i,
      blockLabel: label,
      slotCode: meta.code,
      blockColor: meta.color,
    });
    t += dur;
  }
  return cycles;
}

export function simulateClip1Disk(): Clip1Trace {
  // 16 cycles fill personal disk from 60% (24/40) to 100% (40/40) cleanly at 15.4 s!
  const personalCycles = buildFillCycles(0.05, 15.65, PERSONAL_INITIAL_SLOTS);
  const diskFullFrame = personalCycles[personalCycles.length - 1].dropFrame;

  // Full-disk payoff sequence (15.65..21.9 s): three visible physical events!
  const buildBounceStart = Math.round(15.9 * FPS);
  const buildBounceHit = Math.round(16.75 * FPS);
  const buildBounceEnd = Math.round(17.75 * FPS);

  const docBounceStart = Math.round(17.95 * FPS);
  const docBounceHit = Math.round(18.85 * FPS);
  const docBounceEnd = Math.round(19.95 * FPS);

  const crawlStartFrame = Math.round(20.0 * FPS);

  // Beat 3: 12 cycles fill separate machine's cloud disk from 70% to 100% while personal stays at 60%!
  const separateCycles = buildFillCycles(23.0, 30.8, SEPARATE_INITIAL_SLOTS);
  const separateFullFrame = separateCycles[separateCycles.length - 1].dropFrame;

  const events: DangerSoundEvent[] = [];

  for (const c of personalCycles) {
    if (c.index < 10 || c.index % 2 === 0) {
      events.push({ frame: c.failFrame, kind: "buildFail", pan: -0.45, gain: c.index < 4 ? 0.88 : 0.55 });
    }
    if (c.index < 8) {
      events.push({ frame: c.pickupFrame, kind: "pickup", pan: -0.35, gain: 0.72 });
      events.push({ frame: Math.round((c.pickupFrame + c.dropFrame) * 0.5), kind: "footstep", pan: -0.15, gain: 0.58 });
    }
    events.push({
      frame: c.dropFrame,
      kind: "diskWrite",
      pan: -0.25 + (c.slotIndex % 8) * 0.06,
      pitch: 0.94 + c.index * 0.032,
      gain: 0.9,
    });
  }

  // Disk full payoff audio (cause -> effect!)
  events.push({ frame: diskFullFrame, kind: "diskFull", pan: -0.2, gain: 1.05 });
  events.push({ frame: buildBounceHit, kind: "diskBounce", pan: -0.3, pitch: 0.92, gain: 1.0 });
  events.push({ frame: docBounceHit, kind: "diskBounce", pan: 0.15, pitch: 1.18, gain: 1.0 });
  for (let k = 0; k < 5; k++) {
    events.push({ frame: Math.round((20.15 + k * 0.34) * FPS), kind: "crawlTick", pan: 0, pitch: 0.95 - k * 0.03, gain: 0.85 });
  }

  // Beat 3 split
  events.push({ frame: SPLIT_START_FRAME, kind: "splitOpen", pan: 0, gain: 0.95 });
  for (const c of separateCycles) {
    if (c.index % 3 === 0) {
      events.push({ frame: c.failFrame, kind: "buildFail", pan: 0.42, gain: 0.52 });
    }
    events.push({
      frame: c.dropFrame,
      kind: "diskWrite",
      pan: 0.52,
      pitch: 0.96 + c.index * 0.032,
      gain: 0.78,
    });
  }
  events.push({ frame: separateFullFrame, kind: "diskFull", pan: 0.5, gain: 0.85 });
  events.push({ frame: CLOSING_START_FRAME, kind: "closingChord", pan: 0, gain: 0.95 });
  events.sort((a, b) => a.frame - b.frame);

  return {
    spec: CLIP1_SPEC,
    personalCycles,
    separateCycles,
    diskFullFrame,
    buildBounceStart,
    buildBounceHit,
    buildBounceEnd,
    docBounceStart,
    docBounceHit,
    docBounceEnd,
    crawlStartFrame,
    separateFullFrame,
    events,
  };
}

function makeInitialDisk(usedCount: number): DiskSlotState[] {
  const slots = new Array<DiskSlotState>(40).fill(0);
  for (let i = 0; i < usedCount; i++) slots[i] = 1;
  return slots;
}

function evalFillMachine(
  cycles: readonly FillCycle[],
  initialUsed: number,
  frame: number,
): {
  readonly diskSlots: DiskSlotState[];
  readonly diskFlash: number[];
  readonly usedPct: number;
  readonly retries: number;
  readonly diskFull: boolean;
  readonly buildStatus: WorldVisualState["buildStatus"];
  readonly buildFlash: number;
  readonly agent: AgentPose;
  readonly bursts: FloatingBurst[];
} {
  const diskSlots = makeInitialDisk(initialUsed);
  const diskFlash = new Array<number>(40).fill(0);
  const bursts: FloatingBurst[] = [];
  let added = 0;
  let activeCycle: FillCycle | null = null;

  for (const c of cycles) {
    if (frame >= c.dropFrame) {
      diskSlots[c.slotIndex] = c.slotCode;
      added++;
      const age = (frame - c.dropFrame) / (FPS * 0.42);
      if (age >= 0 && age < 1) {
        diskFlash[c.slotIndex] = 1 - age;
        const pos = diskSlotPos(c.slotIndex);
        bursts.push({
          x: pos.x,
          y: pos.y,
          age01: age,
          color: c.blockColor,
          kind: "ring",
          seed: c.index * 31 + c.slotIndex,
        });
      }
    }
    if (frame >= c.startFrame && frame <= c.endFrame) activeCycle = c;
  }

  const totalUsed = Math.min(40, initialUsed + added);
  const usedPct = Math.round((totalUsed / 40) * 100);
  const diskFull = totalUsed >= 40;

  let agent: AgentPose = {
    x: 0.28,
    y: 0.54,
    angle: Math.PI,
    walkPhase: 0,
    visor: diskFull ? "coral" : "cyan",
    carrying: { kind: "none" },
  };
  let buildStatus: WorldVisualState["buildStatus"] = diskFull ? "nospace" : "running";
  let buildFlash = 0;

  if (activeCycle) {
    const c = activeCycle;
    const target = diskSlotPos(c.slotIndex);
    const workSpot = { x: 0.28, y: 0.54 };
    const hallSpot = { x: 0.48, y: 0.64 };

    if (frame < c.failFrame) {
      buildStatus = "running";
      agent = { x: workSpot.x, y: workSpot.y, angle: Math.PI, walkPhase: (frame - c.startFrame) * 0.2, visor: "cyan", carrying: { kind: "none" } };
    } else if (frame < c.pickupFrame) {
      buildStatus = "failed";
      buildFlash = 1 - clamp01((frame - c.failFrame) / Math.max(1, c.pickupFrame - c.failFrame));
      agent = {
        x: workSpot.x,
        y: workSpot.y,
        angle: Math.PI * 0.35,
        walkPhase: 0,
        visor: "amber",
        carrying: { kind: "block", label: c.blockLabel, color: c.blockColor },
      };
    } else if (frame < c.dropFrame) {
      buildStatus = "failed";
      const u = clamp01((frame - c.pickupFrame) / Math.max(1, c.dropFrame - c.pickupFrame));
      const p = sampleWaypointPath([workSpot, hallSpot, target], u, 12);
      agent = {
        x: p.x,
        y: p.y,
        angle: p.angle,
        walkPhase: p.walkPhase,
        visor: c.blockLabel === "copy" ? "coral" : "amber",
        carrying: { kind: "block", label: c.blockLabel, color: c.blockColor },
      };
    } else {
      buildStatus = diskFull ? "nospace" : "running";
      const u = clamp01((frame - c.dropFrame) / Math.max(1, c.endFrame - c.dropFrame));
      const p = sampleWaypointPath([target, hallSpot, workSpot], u, 12);
      agent = {
        x: p.x,
        y: p.y,
        angle: p.angle,
        walkPhase: p.walkPhase,
        visor: diskFull ? "coral" : "amber",
        carrying: { kind: "none" },
      };
    }
  }

  return { diskSlots, diskFlash, usedPct, retries: added, diskFull, buildStatus, buildFlash, agent, bursts };
}

function formatNightClock(tSec: number): string {
  const mins = Math.round(lerp(30, 420, clamp01(tSec / 22.0)));
  const hh = String(Math.floor(mins / 60)).padStart(2, "0");
  const mm = String(mins % 60).padStart(2, "0");
  return `${hh}:${mm}`;
}

export function paintClip1Disk(ctx: CanvasRenderingContext2D, trace: Clip1Trace, frame: number): void {
  const t = frame / FPS;
  const inSplit = frame >= SPLIT_START_FRAME;
  const splitProgress = clamp01((frame - SPLIT_START_FRAME) / Math.max(1, SPLIT_END_FRAME - SPLIT_START_FRAME));

  paintDangerBackdrop(ctx, frame, inSplit ? "200, 255, 0" : frame >= trace.diskFullFrame ? "251, 113, 133" : "251, 191, 36");

  if (!inSplit) {
    paintDangerHeader(ctx, {
      line1: "what can a stuck agent do",
      line2: "to your disk overnight?",
      accent: frame >= trace.diskFullFrame ? D_COLORS.coral : D_COLORS.amber,
    });

    const sim = evalFillMachine(trace.personalCycles, PERSONAL_INITIAL_SLOTS, frame);
    let agent = sim.agent;
    let buildStatus = sim.buildStatus;
    let buildFlash = sim.buildFlash;
    const bursts = [...sim.bursts];
    let bouncingDoc: BouncingDocState | null = null;

    // Visible full-disk payoff Event 1: build block tries to drop into full disk and bounces back!
    if (frame >= trace.buildBounceStart && frame <= trace.buildBounceEnd) {
      buildStatus = "nospace";
      const workSpot = { x: 0.28, y: 0.54 };
      const wallSpot = { x: 0.36, y: 0.69 };
      if (frame < trace.buildBounceHit) {
        const u = clamp01((frame - trace.buildBounceStart) / Math.max(1, trace.buildBounceHit - trace.buildBounceStart));
        const p = sampleWaypointPath([workSpot, wallSpot], u, 12);
        agent = { x: p.x, y: p.y, angle: p.angle, walkPhase: p.walkPhase, visor: "coral", carrying: { kind: "block", label: "build", color: D_COLORS.coral } };
      } else {
        const u = clamp01((frame - trace.buildBounceHit) / Math.max(1, trace.buildBounceEnd - trace.buildBounceHit));
        const p = sampleWaypointPath([wallSpot, workSpot], u, 10);
        agent = { x: p.x, y: p.y, angle: p.angle, walkPhase: p.walkPhase, visor: "coral", carrying: { kind: "block", label: "build", color: D_COLORS.coral } };
        buildFlash = 1 - u;
        if (u < 0.75) {
          bursts.push({ x: wallSpot.x, y: wallSpot.y + 0.03, age01: u / 0.75, color: D_COLORS.coral, kind: "spark", seed: 101 });
        }
      }
    }

    // Visible full-disk payoff Event 2: saved document lifts out of `documents`, hits full disk wall, and bounces back!
    if (frame >= trace.docBounceStart && frame <= trace.docBounceEnd) {
      const docHome = { x: 0.74, y: 0.22 };
      const diskWall = { x: 0.46, y: 0.72 };
      if (frame < trace.docBounceHit) {
        const u = clamp01((frame - trace.docBounceStart) / Math.max(1, trace.docBounceHit - trace.docBounceStart));
        bouncingDoc = {
          x: lerp(docHome.x, diskWall.x, u),
          y: lerp(docHome.y, diskWall.y, u),
          rejected: false,
          label: "saving doc",
        };
      } else {
        const u = clamp01((frame - trace.docBounceHit) / Math.max(1, trace.docBounceEnd - trace.docBounceHit));
        bouncingDoc = {
          x: lerp(diskWall.x, docHome.x, u),
          y: lerp(diskWall.y, docHome.y, u),
          rejected: true,
          label: "save failed",
        };
        if (u < 0.75) {
          bursts.push({ x: diskWall.x, y: diskWall.y, age01: u / 0.75, color: D_COLORS.coral, kind: "spark", seed: 202 });
        }
      }
    }

    const laptopCrawl = frame >= trace.crawlStartFrame ? clamp01((frame - trace.crawlStartFrame) / (FPS * 0.4)) : 0;

    // 2 wide, phone-legible HUD tiles (>= 26 px labels, 38..42 px values)
    paintHudStrip(ctx, [
      {
        label: "disk used (illustration)",
        value: sim.diskFull ? "100% full" : `${sim.usedPct}%`,
        color: sim.diskFull ? D_COLORS.coral : sim.usedPct >= 85 ? D_COLORS.amber : D_COLORS.cyan,
        bar01: sim.usedPct / 100,
      },
      {
        label: "build retries",
        value: `${sim.retries}`,
        color: sim.diskFull ? D_COLORS.coral : D_COLORS.amber,
      },
    ]);

    const personalState: WorldVisualState = {
      photosRemaining: 18,
      docsRemaining: 18,
      buildStatus,
      buildFlash,
      drawerOpen: 0,
      keysRemaining: 3,
      diskSlots: sim.diskSlots,
      diskFlash: sim.diskFlash,
      diskFull: sim.diskFull,
      doorOpen: 0,
      networkWave: 0,
      clockText: formatNightClock(t),
      laptopCrawl,
      bouncingDoc,
      agent,
      bursts,
      statusPill: sim.diskFull
        ? { text: "disk full", color: D_COLORS.coral }
        : { text: "retry loop", color: D_COLORS.amber },
    };

    paintWorldStage(ctx, 0, personalState, null, frame);

    // At most 2 clear explanatory lines, each >= 30 px and held >= 2.9 s!
    if (t < 4.5) {
      paintStoryCard(
        ctx,
        [
          { text: "a loop that runs all night keeps writing", color: D_COLORS.ink },
          { text: "each retry leaves builds, logs, caches, copies", color: D_COLORS.amber },
        ],
        D_COLORS.amber,
      );
    } else if (t < 9.5) {
      paintStoryCard(
        ctx,
        [
          { text: "each cycle takes more of your free space", color: D_COLORS.ink },
          { text: "build output, logs, caches, another copy", color: D_COLORS.cyan },
        ],
        D_COLORS.amber,
      );
    } else if (t < 12.5) {
      // One quiet line about wear, NO number, NO bar (2 balanced lines, held 3.0 s)
      paintStoryCard(
        ctx,
        [
          { text: "every write also uses a little", color: D_COLORS.muted },
          { text: "of an ssd's limited write life", color: D_COLORS.muted },
        ],
        D_COLORS.amber,
      );
    } else if (t < 15.4) {
      paintStoryCard(
        ctx,
        [
          { text: "makers rate ssd write endurance", color: D_COLORS.ink },
          { text: "in TBW (terabytes written)", color: D_COLORS.amber },
        ],
        D_COLORS.amber,
      );
    } else if (t < 18.8) {
      paintStoryCard(
        ctx,
        [
          { text: "disk full: builds stop, docs bounce back", color: D_COLORS.coral },
          { text: "a full disk stops more than the build", color: D_COLORS.ink },
        ],
        D_COLORS.coral,
      );
    } else {
      paintStoryCard(
        ctx,
        [
          { text: "a full disk stops more than the build", color: D_COLORS.coral },
          { text: "saves fail and your laptop crawls", color: D_COLORS.amber },
        ],
        D_COLORS.coral,
      );
    }
  } else {
    // Beat 3: Separate machine takes the full disk while your own disk stays at 60%!
    paintDangerHeader(ctx, {
      line1: "now run the same loop",
      line2: "on a separate machine",
      accent: D_COLORS.lime,
    });

    const sepSim = evalFillMachine(trace.separateCycles, SEPARATE_INITIAL_SLOTS, frame);

    paintHudStrip(ctx, [
      {
        label: "your disk",
        value: "60%",
        color: D_COLORS.lime,
        bar01: 0.6,
      },
      {
        label: "separate disk (illustration)",
        value: sepSim.diskFull ? "100% full" : `${sepSim.usedPct}%`,
        color: sepSim.diskFull ? D_COLORS.coral : D_COLORS.amber,
        bar01: sepSim.usedPct / 100,
      },
    ]);

    const zeroFlash = new Array<number>(40).fill(0);
    const personalUntouched: WorldVisualState = {
      photosRemaining: 18,
      docsRemaining: 18,
      buildStatus: "clean",
      buildFlash: 0,
      drawerOpen: 0,
      keysRemaining: 3,
      diskSlots: makeInitialDisk(PERSONAL_INITIAL_SLOTS),
      diskFlash: zeroFlash,
      diskFull: false,
      doorOpen: 0,
      networkWave: 0,
      clockText: "07:00",
      agent: null,
      bursts: [],
      statusPill: { text: "60% unchanged", color: D_COLORS.lime },
    };

    const separateState: SeparateMachineState = {
      buildStatus: sepSim.buildStatus,
      buildFlash: sepSim.buildFlash,
      diskSlots: sepSim.diskSlots,
      diskFlash: sepSim.diskFlash,
      diskFull: sepSim.diskFull,
      doorOpen: 0,
      networkWave: 0,
      showDisk: true,
      emptyZoneLabelTop: "no personal files",
      emptyZoneLabelMid: "no keys here",
      footerLine: sepSim.diskFull ? "cloud disk full" : "fills cloud disk",
      statusPill: { text: sepSim.diskFull ? "100% full" : `${sepSim.usedPct}%`, color: sepSim.diskFull ? D_COLORS.coral : D_COLORS.amber },
      agent: sepSim.agent,
      bursts: sepSim.bursts,
    };

    paintWorldStage(ctx, splitProgress, personalUntouched, separateState, frame);

    paintStoryCard(
      ctx,
      [
        { text: "the same loop fills the separate machine", color: D_COLORS.ink },
        { text: "none of it lands on your own disk", color: D_COLORS.lime },
      ],
      D_COLORS.lime,
    );
  }

  paintClosingOverlay(ctx, frame, CLOSING_START_FRAME);
}

export const CLIP1_DISK_MODULE: DangerModule<Clip1Trace> = {
  spec: CLIP1_SPEC,
  simulate: simulateClip1Disk,
  paint: paintClip1Disk,
  synthesizeAudio: (trace) => synthesizeDangerWav(trace.events, trace.spec.totalFrames, trace.spec.seed),
};
