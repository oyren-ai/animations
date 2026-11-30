import assert from "node:assert/strict";
import test from "node:test";
import { createMulberry32, mulberry32 } from "./prng.ts";
import { createRenderGate } from "./renderGate.ts";
import { asNodeBuffer, encodeMonoPcm16WavBytes, encodeStereoPcm16WavBytes } from "./wav.ts";

test("mulberry32 is deterministic and matches both signed and unsigned mulberry32 reference steps", () => {
  for (const seed of [0, 1, 42, 20261117, 0xdeadbeef, -1234567]) {
    const a = mulberry32(seed);
    const b = createMulberry32(seed);
    let refState = seed | 0;
    const refNext = () => {
      refState = (refState + 0x6d2b79f5) | 0;
      let t = Math.imul(refState ^ (refState >>> 15), 1 | refState);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    for (let i = 0; i < 32; i++) {
      const va = a();
      const vb = b();
      const vr = refNext();
      assert.equal(va, vb);
      assert.equal(va, vr);
      assert.ok(va >= 0 && va < 1);
    }
  }
});

test("encodeMonoPcm16WavBytes and encodeStereoPcm16WavBytes emit valid RIFF PCM16 headers and clamp extremes", () => {
  const mono = encodeMonoPcm16WavBytes(new Float32Array([-2, -1, 0, 0.5, 2]), 48000);
  const monoBuf = asNodeBuffer(mono);
  assert.equal(monoBuf.toString("ascii", 0, 4), "RIFF");
  assert.equal(monoBuf.toString("ascii", 8, 16), "WAVEfmt ");
  assert.equal(monoBuf.readUInt16LE(22), 1);
  assert.equal(monoBuf.readUInt32LE(24), 48000);
  assert.equal(monoBuf.readUInt32LE(40), 10);
  assert.equal(monoBuf.readInt16LE(44), -32767);
  assert.equal(monoBuf.readInt16LE(48), 0);
  assert.equal(monoBuf.readInt16LE(52), 32767);

  const stereo = encodeStereoPcm16WavBytes(
    new Float32Array([-1.5, 0.25]),
    new Float32Array([1.5, -0.25]),
    44100,
  );
  const stereoBuf = asNodeBuffer(stereo);
  assert.equal(stereoBuf.readUInt16LE(22), 2);
  assert.equal(stereoBuf.readUInt32LE(24), 44100);
  assert.equal(stereoBuf.readUInt32LE(40), 8);
  assert.equal(stereoBuf.readInt16LE(44), -32767);
  assert.equal(stereoBuf.readInt16LE(46), 32767);

  assert.throws(
    () => encodeStereoPcm16WavBytes(new Float32Array(2), new Float32Array(3), 48000),
    RangeError,
  );
});

test("createRenderGate acquires once, releases cleanly on unmount, and ignores duplicate releases", () => {
  const events: string[] = [];
  let nextHandle = 1;
  const gate = createRenderGate(
    () => {
      const id = nextHandle++;
      events.push(`acquire:${id}`);
      return id;
    },
    (id) => events.push(`resume:${id}`),
    (err) => events.push(`cancel:${err.message}`),
  );
  gate.start();
  gate.start();
  gate.release();
  gate.release();
  gate.fail(new Error("late"));
  assert.deepEqual(events, ["acquire:1", "resume:1"]);
});
