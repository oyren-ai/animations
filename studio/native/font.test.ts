import test from "node:test";
import assert from "node:assert/strict";
import { createCanvas } from "@napi-rs/canvas";
import { registerStudioFont } from "./font.ts";
test("native canvas honors a fractional hundred-step Inter weight at the specified pixel size", () => {
  registerStudioFont();
  const ctx = createCanvas(4, 4).getContext("2d");
  const width = (weight: number) => {
    ctx.font = `${weight} 79px "Inter Variable"`;
    return ctx.measureText("Can one gate").width;
  };
  const regular = width(400);
  const medium = width(650);
  const heavy = width(770);
  assert.ok(
    heavy > 480 && heavy < 550,
    `Expected a 79 px heading; measured ${heavy}`,
  );
  assert.ok(regular < medium && medium < heavy);
  assert.equal(ctx.fontVariationSettings, '"wght" 770');
});
