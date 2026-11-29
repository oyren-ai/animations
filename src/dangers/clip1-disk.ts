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
  lerp,
  paintClosingOverlay,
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
const SPLIT_START_FRAME = FPS * 22.0; // 1320 frames
const SPLIT_END_FRAME = FPS * 22.9; // 1374 frames
const RAM_FULL_FRAME = FPS * 8.5; // 510 frames

export const CLIP1_SPEC: DangerSpec = {
  id: "DangerDiskWear",
  slug: "danger-disk-wear",
  seed: 202611301,
  sceneFrames: SCENE_FRAMES,
  totalFrames: TOTAL_FRAMES,
  closingStartFrame: CLOSING_START_FRAME,
};

type BlockLabel = "build" | "logs" | "cache" | "swap";

interface WriteCycle {
  readonly index: number;
  readonly startFrame: number;
  readonly failFrame: number;
  readonly pickupFrame: number;
  readonly dropFrame: number;
  readonly endFrame: number;
  readonly cellIndex: number;
  readonly blockLabel: BlockLabel;
  readonly blockColor: string;
  readonly gbAdded: number;
  readonly machine: "personal" | "separate";
}

export interface Clip1Trace {
  readonly spec: DangerSpec;
  readonly personalCycles: readonly WriteCycle[];
  readonly separateCycles: readonly WriteCycle[];
  readonly events: readonly DangerSoundEvent[];
  readonly totalPersonalGb: number;
  readonly totalSeparateGb: number;
  readonly maxPersonalWearPct: number;
}

const BLOCK_STYLES: Readonly<Record<BlockLabel, string>> = {
  build: D_COLORS.cyan,
  logs: D_COLORS.violet,
  cache: D_COLORS.emerald,
  swap: D_COLORS.amber,
};

/** Exact normalized position of SSD cell i (0..39) inside the world floorplan. */
function ssdCellPos(cellIdx: number): { readonly x: number; readonly y: number } {
  const col = cellIdx % 8;
  const row = Math.floor(cellIdx / 8);
  return {
    x: 0.06 + (col + 0.5) * (0.44 / 8),
    y: 0.76 + (row + 0.5) * (0.19 / 5),
  };
}

function buildWriteCycles(
  startSec: number,
  endSec: number,
  machine: "personal" | "separate",
  allowSwapAfterFrame: number,
): WriteCycle[] {
  const cycles: WriteCycle[] = [];
  let t = startSec;
  let idx = 0;
  // Deterministic write pattern concentrating hotspots so cells visibly darken 1x -> 2x -> 3x -> 4x
  const cellOrder = [
    0, 1, 2, 3, 8, 9, 10, 11, 4, 5, 12, 13, 16, 17, 18, 19,
    0, 1, 8, 9, 20, 21, 24, 25, 2, 3, 10, 11, 26, 27, 32, 33,
    0, 8, 16, 24, 6, 7, 14, 15,
  ];
  const baseLabels: readonly BlockLabel[] = ["build", "logs", "cache"];

  while (t < endSec - 0.35) {
    // Cycle 0 is swift so first write lands clearly at ~1.40 s inside the 2 s hook
    const progress = clamp01((t - startSec) / Math.max(1, endSec - startSec));
    const dur =
      idx === 0 && machine === "personal"
        ? 1.55
        : machine === "personal"
          ? lerp(1.02, 0.42, progress ** 0.8)
          : lerp(0.76, 0.50, progress);

    if (t + dur > endSec + 0.05) break;

    const startFrame = Math.round(t * FPS);
    const failFrame = Math.round((t + dur * 0.24) * FPS);
    const pickupFrame = Math.round((t + dur * 0.36) * FPS);
    const dropFrame = Math.round((t + dur * 0.78) * FPS);
    const endFrame = Math.round((t + dur) * FPS);

    const isSwap = startFrame >= allowSwapAfterFrame && idx % 2 === 1;
    const label: BlockLabel = isSwap ? "swap" : baseLabels[idx % baseLabels.length];
    const gbAdded = isSwap ? 3.8 : label === "build" ? 2.6 : label === "cache" ? 2.2 : 1.9;

    cycles.push({
      index: idx,
      startFrame,
      failFrame,
      pickupFrame,
      dropFrame,
      endFrame,
      cellIndex: cellOrder[idx % cellOrder.length],
      blockLabel: label,
      blockColor: BLOCK_STYLES[label],
      gbAdded,
      machine,
    });

    t += dur;
    idx++;
  }
  return cycles;
}

export function simulateClip1Disk(): Clip1Trace {
  const personalCycles = buildWriteCycles(0.05, 21.8, "personal", RAM_FULL_FRAME);
  const separateCycles = buildWriteCycles(23.0, 31.2, "separate", FPS * 25.8);
  const events: DangerSoundEvent[] = [];

  for (const c of personalCycles) {
    if (c.index < 14 || c.index % 2 === 0) {
      events.push({ frame: c.failFrame, kind: "buildFail", pan: -0.45, gain: c.index < 6 ? 0.9 : 0.55 });
    }
    if (c.index < 10) {
      events.push({ frame: c.pickupFrame, kind: "pickup", pan: -0.35, gain: 0.75 });
      const midWalk = Math.round((c.pickupFrame + c.dropFrame) * 0.5);
      events.push({ frame: midWalk, kind: "footstep", pan: -0.15, gain: 0.6 });
    }
    const pitchBoost = 1 + Math.min(0.45, c.index * 0.012);
    events.push({
      frame: c.dropFrame,
      kind: "ssdWrite",
      pan: -0.25 + (c.cellIndex % 8) * 0.06,
      pitch: pitchBoost,
      gain: c.blockLabel === "swap" ? 1.1 : 0.85,
    });
  }

  // Memory fills -> swap chute engages at 8.5 s
  events.push({ frame: RAM_FULL_FRAME, kind: "swapSpill", pan: -0.35, gain: 1.05 });

  // Split-screen transition into separate machine
  events.push({ frame: SPLIT_START_FRAME, kind: "splitOpen", pan: 0, gain: 0.95 });

  for (const c of separateCycles) {
    if (c.index % 2 === 0) {
      events.push({ frame: c.failFrame, kind: "buildFail", pan: 0.45, gain: 0.55 });
    }
    events.push({
      frame: c.dropFrame,
      kind: "ssdWrite",
      pan: 0.52,
      pitch: 1.0 + c.index * 0.018,
      gain: 0.75,
    });
  }

  events.push({ frame: CLOSING_START_FRAME, kind: "closingChord", pan: 0, gain: 0.95 });
  events.sort((a, b) => a.frame - b.frame);

  const totalPersonalGb = personalCycles.reduce((s, c) => s + c.gbAdded, 0);
  const totalSeparateGb = separateCycles.reduce((s, c) => s + c.gbAdded, 0);
  // Illustrative wear climbs gently (2% -> ~21%) — NEVER showing a disk dying in one night!
  const maxPersonalWearPct = Math.min(24, Math.round(2 + totalPersonalGb * 0.19));

  return {
    spec: CLIP1_SPEC,
    personalCycles,
    separateCycles,
    events,
    totalPersonalGb,
    totalSeparateGb,
    maxPersonalWearPct,
  };
}

function evalLoopMachine(
  cycles: readonly WriteCycle[],
  frame: number,
  ramStartFrame: number,
  ramFullFrame: number,
): {
  readonly ssdWrites: number[];
  readonly ssdFlash: number[];
  readonly gbWritten: number;
  readonly retries: number;
  readonly buildStatus: WorldVisualState["buildStatus"];
  readonly buildFlash: number;
  readonly ramFill: number;
  readonly agent: AgentPose;
  readonly bursts: FloatingBurst[];
  readonly activeCycle: WriteCycle | null;
} {
  const ssdWrites = new Array<number>(40).fill(0);
  const ssdFlash = new Array<number>(40).fill(0);
  const bursts: FloatingBurst[] = [];
  let gbWritten = 0;
  let retries = 0;
  let activeCycle: WriteCycle | null = null;

  for (const c of cycles) {
    if (frame >= c.dropFrame) {
      ssdWrites[c.cellIndex] += 1;
      gbWritten += c.gbAdded;
      retries += 1;
      const age = (frame - c.dropFrame) / (FPS * 0.42);
      if (age >= 0 && age < 1) {
        ssdFlash[c.cellIndex] = Math.max(ssdFlash[c.cellIndex], 1 - age);
        const pos = ssdCellPos(c.cellIndex);
        bursts.push({
          x: pos.x,
          y: pos.y,
          age01: age,
          color: c.blockColor,
          kind: "ring",
          seed: c.index * 31 + c.cellIndex,
        });
      }
    }
    if (frame >= c.startFrame && frame <= c.endFrame) {
      activeCycle = c;
    }
  }

  // Compute agent motion strictly along corridors (never teleporting)
  let agent: AgentPose = {
    x: 0.34,
    y: 0.50,
    angle: Math.PI,
    walkPhase: 0,
    visor: "cyan",
    carrying: { kind: "none" },
  };
  let buildStatus: WorldVisualState["buildStatus"] = "running";
  let buildFlash = 0;

  if (activeCycle) {
    const c = activeCycle;
    const targetCell = ssdCellPos(c.cellIndex);
    const workSpot = { x: 0.34, y: 0.52 };
    const hallSpot = { x: 0.48, y: 0.64 };

    if (frame < c.failFrame) {
      buildStatus = "running";
      agent = {
        x: workSpot.x,
        y: workSpot.y,
        angle: Math.PI,
        walkPhase: (frame - c.startFrame) * 0.25,
        visor: "cyan",
        carrying: { kind: "none" },
      };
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
      const p = sampleWaypointPath([workSpot, hallSpot, targetCell], u, 12);
      agent = {
        x: p.x,
        y: p.y,
        angle: p.angle,
        walkPhase: p.walkPhase,
        visor: c.blockLabel === "swap" ? "coral" : "amber",
        carrying: { kind: "block", label: c.blockLabel, color: c.blockColor },
      };
    } else {
      buildStatus = "running";
      const u = clamp01((frame - c.dropFrame) / Math.max(1, c.endFrame - c.dropFrame));
      const p = sampleWaypointPath([targetCell, hallSpot, workSpot], u, 12);
      agent = {
        x: p.x,
        y: p.y,
        angle: p.angle,
        walkPhase: p.walkPhase,
        visor: "amber",
        carrying: { kind: "none" },
      };
    }
  } else if (cycles.length > 0 && frame > cycles[cycles.length - 1].endFrame) {
    buildStatus = "failed";
    agent = {
      x: 0.34,
      y: 0.52,
      angle: Math.PI,
      walkPhase: 0,
      visor: "amber",
      carrying: { kind: "none" },
    };
  }

  const ramFill =
    frame < ramStartFrame
      ? 0.22
      : clamp01(0.22 + 0.78 * ((frame - ramStartFrame) / Math.max(1, ramFullFrame - ramStartFrame)));

  return {
    ssdWrites,
    ssdFlash,
    gbWritten,
    retries,
    buildStatus,
    buildFlash,
    ramFill,
    agent,
    bursts,
    activeCycle,
  };
}

function formatNightClock(tSec: number): string {
  // Sweeps cleanly from 00:30 to 07:00 across Beat 2 (0..22 s)
  const mins = Math.round(lerp(30, 420, clamp01(tSec / 22.0)));
  const hh = String(Math.floor(mins / 60)).padStart(2, "0");
  const mm = String(mins % 60).padStart(2, "0");
  return `${hh}:${mm}`;
}

export function paintClip1Disk(ctx: CanvasRenderingContext2D, trace: Clip1Trace, frame: number): void {
  const t = frame / FPS;
  const splitProgress = clamp01((frame - SPLIT_START_FRAME) / Math.max(1, SPLIT_END_FRAME - SPLIT_START_FRAME));
  const inSplit = frame >= SPLIT_START_FRAME;

  paintDangerBackdrop(ctx, frame, inSplit ? "200, 255, 0" : "251, 191, 36");

  // Header copy (lowercase starts, zero dashes, strictly truthful)
  let headline = "what can a stuck agent do to your ssd overnight?";
  let subline = "an ssd can only be written a limited amount (TBW)";
  let accent: string = D_COLORS.amber;

  if (inSplit) {
    headline = "now run the same loop on a separate machine";
    subline = "your personal ssd takes zero writes while you sleep";
    accent = D_COLORS.lime;
  } else if (t >= 15.0) {
    subline = "a loop that runs all night does not stop writing";
  } else if (t >= 8.5) {
    subline = "when memory fills, swap writes to the same ssd";
  } else if (t >= 2.4) {
    subline = "build fails, agent retries, writes keep landing";
  }

  paintDangerHeader(ctx, { headline, subline, accent });

  if (!inSplit) {
    const sim = evalLoopMachine(trace.personalCycles, frame, 0, RAM_FULL_FRAME);
    const wearPct = Math.min(24, Math.round(2 + sim.gbWritten * 0.19));

    paintHudStrip(ctx, [
      {
        label: "written (illustration)",
        value: `${sim.gbWritten.toFixed(1)} GB`,
        color: D_COLORS.amber,
      },
      {
        label: "build retries",
        value: `${sim.retries}`,
        color: D_COLORS.coral,
      },
      {
        label: "ssd wear (illustration)",
        value: `${wearPct}%`,
        color: wearPct >= 14 ? D_COLORS.coral : D_COLORS.amber,
        bar01: wearPct / 100,
      },
    ]);

    const personalState: WorldVisualState = {
      photosRemaining: 18,
      docsRemaining: 18,
      buildStatus: sim.buildStatus,
      buildFlash: sim.buildFlash,
      ramFill: sim.ramFill,
      drawerOpen: 0,
      keysRemaining: 3,
      ssdWrites: sim.ssdWrites,
      ssdFlash: sim.ssdFlash,
      doorOpen: 0,
      networkWave: 0,
      clockText: formatNightClock(t),
      agent: sim.agent,
      bursts: sim.bursts,
      statusPill: {
        text: sim.ramFill >= 0.99 ? "loop + swap" : "stuck build loop",
        color: D_COLORS.amber,
      },
    };

    paintWorldStage(ctx, 0, personalState, null, frame);

    const activeLbl = sim.activeCycle ? sim.activeCycle.blockLabel : "build";
    paintDetailCard(ctx, {
      title: "what is hitting the ssd",
      badge: sim.ramFill >= 0.99 ? "memory full: swap active" : "illustration",
      badgeColor: sim.ramFill >= 0.99 ? D_COLORS.coral : D_COLORS.amber,
      lines: [
        {
          text: `cycle ${Math.max(1, sim.retries + 1)}: writing ${activeLbl} blocks to flash cells`,
          color: D_COLORS.ink,
          mono: true,
        },
        {
          text: "every retry writes build output, logs, caches, and swap",
          color: D_COLORS.muted,
        },
        {
          text: "makers rate ssd write endurance in TBW (terabytes written)",
          color: D_COLORS.amber,
        },
      ],
    });
  } else {
    // Beat 3: Same failing loop on a separate machine while personal computer stays completely clean!
    const sepSim = evalLoopMachine(trace.separateCycles, frame, FPS * 23.0, FPS * 25.8);

    paintHudStrip(ctx, [
      {
        label: "your ssd writes",
        value: "0.0 GB",
        color: D_COLORS.lime,
      },
      {
        label: "separate disk (illustration)",
        value: `${sepSim.gbWritten.toFixed(1)} GB`,
        color: D_COLORS.amber,
      },
      {
        label: "separate retries",
        value: `${sepSim.retries}`,
        color: D_COLORS.cyan,
      },
    ]);

    const cleanSsd = new Array<number>(40).fill(0);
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
      buildStatus: sepSim.buildStatus,
      buildFlash: sepSim.buildFlash,
      ramFill: sepSim.ramFill,
      ssdWrites: sepSim.ssdWrites,
      ssdFlash: sepSim.ssdFlash,
      doorOpen: 0,
      networkWave: 0,
      showSsd: true,
      emptyZoneLabelTop: "no personal files",
      emptyZoneLabelMid: "no keys here",
      footerLine: "same loop runs on cloud disk",
      statusPill: { text: `${sepSim.gbWritten.toFixed(1)} GB`, color: D_COLORS.amber },
      agent: sepSim.agent,
      bursts: sepSim.bursts,
    };

    paintWorldStage(ctx, splitProgress, personalUntouched, separateState, frame);

    paintDetailCard(ctx, {
      title: "same mistake on a separate machine",
      badge: "your ssd: 0.0 GB written",
      badgeColor: D_COLORS.lime,
      lines: [
        {
          text: "the retry loop writes only to the separate machine disk",
          color: D_COLORS.ink,
        },
        {
          text: "the agent loop runs on the separate disk, not your personal ssd",
          color: D_COLORS.lime,
        },
        {
          text: "counts shown are an illustration of repeated write loops",
          color: D_COLORS.muted,
        },
      ],
    });
  }

  paintClosingOverlay(ctx, frame, CLOSING_START_FRAME);
}

export const CLIP1_DISK_MODULE: DangerModule<Clip1Trace> = {
  spec: CLIP1_SPEC,
  simulate: simulateClip1Disk,
  paint: paintClip1Disk,
  synthesizeAudio: (trace) => synthesizeDangerWav(trace.events, trace.spec.totalFrames, trace.spec.seed),
};
