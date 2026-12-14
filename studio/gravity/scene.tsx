import React, { useLayoutEffect, useRef } from "react";
import { AbsoluteFill, Audio, staticFile, useCurrentFrame } from "remotion";
import { OyrenWordmark } from "../../src/brand/OyrenBrand.tsx";
import { GetTheCodeEndCard } from "../../src/components/GetTheCodeEndCard.tsx";
import { useBundledFonts } from "../../src/shared/useBundledFonts.ts";
import { paint } from "./paint.ts";
import { CARD, FPS, TOTAL_FRAMES } from "./sim.ts";
import film from "../films/tilt-swarm/film.json" with { type: "json" };

const fontSpecs = ["550 34px", "750 26px", "900 120px"];
export function TiltSwarm() {
  const frame = useCurrentFrame();
  const ready = useBundledFonts(fontSpecs, "TiltSwarm Inter");
  const canvas = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const ctx = canvas.current?.getContext("2d");
    if (ctx && ready) paint(ctx, frame);
  }, [frame, ready]);
  return (
    <AbsoluteFill style={{ background: "#14282e" }}>
      <Audio src={staticFile("generated/tilt-swarm.wav")} />
      {ready &&
        (frame < CARD ? (
          <>
            <canvas width={1080} height={1920} ref={canvas} />
            <OyrenWordmark
              height={35}
              style={{ position: "absolute", left: 78, top: 85 }}
            />
          </>
        ) : (
          <>
            <GetTheCodeEndCard
              frame={frame - CARD}
              fps={FPS}
              durationSeconds={(TOTAL_FRAMES - CARD) / FPS + 0.25}
              heading={film.remix}
              safeBounds={{ left: 80, right: 1000, top: 570, bottom: 1300 }}
            />
            <OyrenWordmark
              height={42}
              style={{
                position: "absolute",
                left: "50%",
                top: 555,
                transform: "translateX(-50%)",
              }}
            />
          </>
        ))}
    </AbsoluteFill>
  );
}
