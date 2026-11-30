import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createMockCanvas } from "../hits/mockCanvas.ts";
import {
  getGlassFloorsSpec,
  paintGlassFloorsFrame,
  simulateGlassFloors,
  synthesizeGlassFloorsAudio,
} from "./glass-floors.ts";
import {
  getHexChainSpec,
  HEX_CORES,
  paintHexChainFrame,
  simulateHexChain,
  synthesizeHexChainAudio,
  TOTAL_CORES,
} from "./hex-chain.ts";
import {
  getCornerGridSpec,
  paintCornerGridFrame,
  simulateCornerGrid,
  synthesizeCornerGridAudio,
} from "./corner-grid.ts";
import {
  getMarbleVaultSpec,
  MARBLE_PINS,
  paintMarbleVaultFrame,
  simulateMarbleVault,
  synthesizeMarbleVaultAudio,
} from "./marble-vault.ts";
import {
  getRingEscapeSpec,
  paintRingEscapeFrame,
  simulateRingEscape,
  synthesizeRingEscapeAudio,
} from "./ring-escape.ts";
import {
  getStarForgeSpec,
  paintStarForgeFrame,
  simulateStarForge,
  synthesizeStarForgeAudio,
} from "./star-forge.ts";
import { SETPIECE_COMPOSITIONS } from "./index.ts";

describe("Round 4 physics set pieces", () => {
  it("SetPieceGlassFloors shatters all 10 floors, splits 1 -> 512 balls, and reaches the Core cleanly", () => {
    const trace = simulateGlassFloors();
    const spec = getGlassFloorsSpec();
    assert.equal(spec.slug, "setpiece-glass-floors");
    assert.equal(trace.shatterEvents.length, 10, "all 10 floors must shatter");
    assert.ok(trace.shatterEvents[0].t <= 2.2, `Floor 1 must break inside hook window (got ${trace.shatterEvents[0].t}s)`);
    assert.equal(trace.ballCounts[0], 1, "starts with exactly 1 ball");
    assert.equal(trace.ballCounts[trace.totalFrames - 1], 512, "reaches 512 balls across 9 x2 gates");
    assert.ok(trace.totalFrames >= 35 * 60 && trace.totalFrames <= 50 * 60, `duration ${trace.totalFrames / 60}s in 35..50s`);

    const audio = synthesizeGlassFloorsAudio(trace);
    assert.equal(Buffer.from(audio.wav.subarray(0, 4)).toString("ascii"), "RIFF");
    assert.ok(audio.peakDb <= -1.4 && audio.peakDb >= -12, `peak ${audio.peakDb} dBFS in healthy range`);
    assert.ok(audio.rmsDb <= -8 && audio.rmsDb >= -26, `rms ${audio.rmsDb} dBFS in healthy range`);

    const ctx = createMockCanvas().ctx;
    for (const f of [0, 30, Math.floor(trace.payoffFrame * 0.5), trace.payoffFrame, trace.totalFrames - 1]) {
      paintGlassFloorsFrame(ctx as unknown as CanvasRenderingContext2D, trace, f);
    }
  });

  it("SetPieceHexChain has 120 6-fold-symmetric cores, clears all 120 -> 121 balls, and triggers inside 2.5 s", () => {
    assert.equal(TOTAL_CORES, 120);
    assert.equal(HEX_CORES.length, 120);
    const trace = simulateHexChain();
    const spec = getHexChainSpec();
    assert.equal(spec.slug, "setpiece-hex-chain");
    assert.equal(trace.clearedCounts[0], 0);
    assert.equal(trace.clearedCounts[trace.totalFrames - 1], 120, "all 120 cores must clear");
    assert.equal(trace.ballCounts[0], 1, "starts with 1 ball");
    assert.equal(trace.ballCounts[trace.totalFrames - 1], 121, "ends with 121 balls");
    assert.ok(trace.shatterEvents[0].t <= 2.5, `first core must break quickly (got ${trace.shatterEvents[0].t}s)`);
    assert.ok(trace.totalFrames >= 34 * 60 && trace.totalFrames <= 50 * 60, `duration ${trace.totalFrames / 60}s in 34..50s`);

    const audio = synthesizeHexChainAudio(trace);
    assert.equal(Buffer.from(audio.wav.subarray(0, 4)).toString("ascii"), "RIFF");
    assert.ok(audio.peakDb <= -1.4 && audio.peakDb >= -12, `peak ${audio.peakDb} dBFS in healthy range`);
    assert.ok(audio.rmsDb <= -8 && audio.rmsDb >= -26, `rms ${audio.rmsDb} dBFS in healthy range`);

    const ctx = createMockCanvas().ctx;
    for (const f of [0, 30, Math.floor(trace.payoffFrame * 0.5), trace.payoffFrame, trace.totalFrames - 1]) {
      paintHexChainFrame(ctx as unknown as CanvasRenderingContext2D, trace, f);
    }
  });

  it("SetPieceRingEscape shatters all 12 spinning rings, spawns 1 -> 25 balls, and escapes cleanly", () => {
    const trace = simulateRingEscape();
    const spec = getRingEscapeSpec();
    assert.equal(spec.slug, "setpiece-ring-escape");
    assert.equal(trace.shatterEvents.length, 12, "all 12 rings must shatter");
    assert.ok(trace.shatterEvents[0].t <= 2.2, `Ring 1 must shatter inside hook window (got ${trace.shatterEvents[0].t}s)`);
    assert.equal(trace.ballCounts[0], 1, "starts with 1 striker ball");
    assert.equal(trace.ballCounts[trace.totalFrames - 1], 25, "releases 2 balls per shattered ring -> 25 balls");
    assert.ok(trace.totalFrames >= 33 * 60 && trace.totalFrames <= 50 * 60, `duration ${trace.totalFrames / 60}s in 33..50s`);

    const audio = synthesizeRingEscapeAudio(trace);
    assert.equal(Buffer.from(audio.wav.subarray(0, 4)).toString("ascii"), "RIFF");
    assert.ok(audio.peakDb <= -1.4 && audio.peakDb >= -12, `peak ${audio.peakDb} dBFS in healthy range`);
    assert.ok(audio.rmsDb <= -8 && audio.rmsDb >= -26, `rms ${audio.rmsDb} dBFS in healthy range`);

    const ctx = createMockCanvas().ctx;
    for (const f of [0, 30, Math.floor(trace.payoffFrame * 0.5), trace.payoffFrame, trace.totalFrames - 1]) {
      paintRingEscapeFrame(ctx as unknown as CanvasRenderingContext2D, trace, f);
    }
  });

  it("SetPieceStarForge drops 64 H atoms, performs all 63 binary fusions, and ignites the STAR", () => {
    const trace = simulateStarForge();
    const spec = getStarForgeSpec();
    assert.equal(spec.slug, "setpiece-star-forge");
    assert.equal(trace.drops.length, 64, "all 64 Hydrogen atoms must inject");
    assert.equal(trace.fusions.length, 63, "all 63 binary fusions must complete");
    assert.ok(trace.fusions[0].t <= 2.4, `first fusion inside hook window (got ${trace.fusions[0].t}s)`);
    assert.equal(trace.maxTierAt[trace.totalFrames - 1], 6, "reaches Tier 6 STAR");
    assert.equal(trace.activeCountAt[trace.totalFrames - 1], 1, "ends with 1 blazing STAR");
    assert.ok(trace.totalFrames >= 33 * 60 && trace.totalFrames <= 50 * 60, `duration ${trace.totalFrames / 60}s in 33..50s`);

    const audio = synthesizeStarForgeAudio(trace);
    assert.equal(Buffer.from(audio.wav.subarray(0, 4)).toString("ascii"), "RIFF");
    assert.ok(audio.peakDb <= -1.4 && audio.peakDb >= -12, `peak ${audio.peakDb} dBFS in healthy range`);
    assert.ok(audio.rmsDb <= -8 && audio.rmsDb >= -26, `rms ${audio.rmsDb} dBFS in healthy range`);

    const ctx = createMockCanvas().ctx;
    for (const f of [0, 30, Math.floor(trace.payoffFrame * 0.5), trace.payoffFrame, trace.totalFrames - 1]) {
      paintStarForgeFrame(ctx as unknown as CanvasRenderingContext2D, trace, f);
    }
  });

  it("SetPieceCornerGrid plays 256-tile 4-team conquest with fast opening flips and decisive winner", () => {
    const trace = simulateCornerGrid();
    const spec = getCornerGridSpec();
    assert.equal(spec.slug, "setpiece-corner-grid");
    assert.ok(trace.flips.length >= 180, `expected lively tile flips, got ${trace.flips.length}`);
    assert.ok(trace.flips[0].t <= 2.0, `first tile flip inside hook window (got ${trace.flips[0].t}s)`);
    assert.ok(trace.leadChanges >= 5, `expected multiple lead swings, got ${trace.leadChanges}`);
    const lastBase = (trace.totalFrames - 1) * 4;
    const sum = trace.counts[lastBase] + trace.counts[lastBase + 1] + trace.counts[lastBase + 2] + trace.counts[lastBase + 3];
    assert.equal(sum, 256, "tile counts must conserve 256 tiles");
    assert.ok(trace.totalFrames >= 35 * 60 && trace.totalFrames <= 46 * 60, `duration ${trace.totalFrames / 60}s in 35..46s`);

    const audio = synthesizeCornerGridAudio(trace);
    assert.equal(Buffer.from(audio.wav.subarray(0, 4)).toString("ascii"), "RIFF");
    assert.ok(audio.peakDb <= -1.4 && audio.peakDb >= -12, `peak ${audio.peakDb} dBFS in healthy range`);
    assert.ok(audio.rmsDb <= -8 && audio.rmsDb >= -26, `rms ${audio.rmsDb} dBFS in healthy range`);

    const ctx = createMockCanvas().ctx;
    for (const f of [0, 30, Math.floor(trace.payoffFrame * 0.5), trace.payoffFrame, trace.totalFrames - 1]) {
      paintCornerGridFrame(ctx as unknown as CanvasRenderingContext2D, trace, f);
    }
  });

  it("SetPieceMarbleVault cascades through 33 pins + x2 gates and fills the 1,000-marble vault", () => {
    assert.equal(MARBLE_PINS.length, 33);
    const trace = simulateMarbleVault();
    const spec = getMarbleVaultSpec();
    assert.equal(spec.slug, "setpiece-marble-vault");
    assert.ok(trace.splits.length >= 120, `expected abundant x2 splits, got ${trace.splits.length}`);
    assert.ok(trace.splits[0].t <= 2.2, `first split inside hook window (got ${trace.splits[0].t}s)`);
    assert.equal(trace.vaultCountAt[0], 0);
    assert.equal(trace.vaultCountAt[trace.totalFrames - 1], 1000, "vault must reach 1,000 marbles");
    assert.ok(trace.totalFrames >= 32 * 60 && trace.totalFrames <= 46 * 60, `duration ${trace.totalFrames / 60}s in 32..46s`);

    const audio = synthesizeMarbleVaultAudio(trace);
    assert.equal(Buffer.from(audio.wav.subarray(0, 4)).toString("ascii"), "RIFF");
    assert.ok(audio.peakDb <= -1.4 && audio.peakDb >= -12, `peak ${audio.peakDb} dBFS in healthy range`);
    assert.ok(audio.rmsDb <= -8 && audio.rmsDb >= -26, `rms ${audio.rmsDb} dBFS in healthy range`);

    const ctx = createMockCanvas().ctx;
    for (const f of [0, 30, Math.floor(trace.payoffFrame * 0.5), trace.payoffFrame, trace.totalFrames - 1]) {
      paintMarbleVaultFrame(ctx as unknown as CanvasRenderingContext2D, trace, f);
    }
  });

  it("SETPIECE_COMPOSITIONS exports all Round 4, Round 5, and Round 6 set pieces with unique slugs and ids", () => {
    assert.equal(SETPIECE_COMPOSITIONS.length, 6);
    assert.deepEqual(
      SETPIECE_COMPOSITIONS.map((c) => c.spec.id),
      [
        "SetPieceGlassFloors",
        "SetPieceHexChain",
        "SetPieceRingEscape",
        "SetPieceStarForge",
        "SetPieceCornerGrid",
        "SetPieceMarbleVault",
      ],
    );
  });
});
