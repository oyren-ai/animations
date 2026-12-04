import { useLayoutEffect, useMemo, useRef } from "react";
import {
  AbsoluteFill,
  Audio,
  Img,
  staticFile,
  useCurrentFrame,
} from "remotion";
import {
  OyrenWordmark,
  OyrenRepoEndCardView,
} from "../src/brand/OyrenBrand.tsx";
import { theme } from "../src/theme.ts";
import { VIDEO } from "../src/settings.ts";
import {
  drawArena,
  getArenaMatch,
  paintAvatar,
  type ArenaMatch,
} from "./arena/index.ts";
import { films, resultHold } from "./wire-cups.ts";

function Arena({ match, frame }: { match: ArenaMatch; frame: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const ctx = ref.current?.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, 952, 952);
    drawArena(ctx, match, frame, { x: 0, y: 0, size: 952 });
  }, [frame, match]);
  return (
    <div
      style={{
        position: "absolute",
        left: 64,
        top: 420,
        width: 952,
        height: 952,
      }}
    >
      <Img
        src={staticFile("generated/wire-bezel.png")}
        style={{ width: "100%", height: "100%", position: "absolute" }}
      />
      <canvas
        ref={ref}
        width={952}
        height={952}
        style={{ position: "absolute" }}
      />
    </div>
  );
}

function Score({ match, frame }: { match: ArenaMatch; frame: number }) {
  const state = match.frames[Math.min(match.finishFrame, frame)];
  const icons = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const ctx = icons.current?.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, 960, 88);
    state.balls.forEach((b, i) => {
      ctx.save();
      ctx.globalAlpha = b.alive ? 1 : 0.52;
      paintAvatar(ctx, b, 37 + i * 320, 38, 32);
      ctx.restore();
    });
  }, [state]);
  return (
    <div
      style={{
        position: "absolute",
        left: 64,
        top: 1403,
        width: 952,
        height: 154,
      }}
    >
      <div style={{ display: "flex", height: 108 }}>
        {state.balls.map((b, i) => (
          <div
            key={b.id}
            style={{
              position: "relative",
              width: 320,
              color: b.alive ? "white" : "#a6b4b7",
            }}
          >
            <div style={{ marginLeft: 83, fontSize: 28, fontWeight: 650 }}>
              {b.name}
            </div>
            <div
              style={{
                marginLeft: 83,
                marginTop: 2,
                color: b.alive ? b.color : "#a6b4b7",
                fontWeight: 800,
                fontSize: 41,
                fontVariantNumeric: "tabular-nums",
              }}
            >
              {b.alive ? state.hudCounts[i] : "OUT"}
              {b.alive && (
                <span style={{ fontSize: 19, marginLeft: 7, fontWeight: 540 }}>
                  {state.hudCounts[i] === 1 ? "wire" : "wires"}
                </span>
              )}
            </div>
          </div>
        ))}
      </div>
      <canvas
        ref={icons}
        width={960}
        height={88}
        style={{ position: "absolute", top: 0, left: 0 }}
      />
      <div
        style={{
          marginTop: 8,
          width: "100%",
          height: 2,
          background: "rgba(155,194,198,.26)",
        }}
      />
    </div>
  );
}

export function WireCup({ slug }: { slug: string }) {
  const frame = useCurrentFrame();
  const film = films.find((f) => f.slug === slug)!;
  const match = useMemo(() => getArenaMatch(film.kind, film.seed), [film]);
  const endStart = match.finishFrame + 1 + resultHold;
  const finished = frame >= match.finishFrame;
  const winner = match.definition.names[match.winnerId];
  const firstOut = match.events.find((e) => e.kind === "out");
  const finalDuel = firstOut && frame >= firstOut.frame && !finished;
  const lead = finished ? winner : film.hook[0];
  const state = match.frames[Math.min(frame, match.finishFrame)];
  const winnerWires = match.frames[match.finishFrame].hudCounts[match.winnerId];
  const line = finished
    ? winnerWires === 1
      ? "wins on one wire."
      : "wins the round."
    : film.hook[1];
  const atRisk = state.balls.find(
    (ball, i) => ball.alive && state.hudCounts[i] === 1,
  );
  const status = finished
    ? "Match complete"
    : atRisk
      ? atRisk.name + " is down to one wire"
      : finalDuel
        ? "Final two · " + match.definition.names[firstOut.owner] + " is out"
        : "Three contenders · one survivor";
  const energy = finalDuel ? "#ffc676" : "#c8ff00";
  return (
    <AbsoluteFill
      style={{
        background: "#07161b",
        fontFamily: theme.fontFamily,
        color: "white",
      }}
    >
      <Audio src={staticFile("generated/" + film.slug + ".wav")} />
      {frame >= endStart ? (
        <>
          <OyrenRepoEndCardView
            frame={frame - endStart}
            fps={VIDEO.fps}
            showWordmark
          />
          <div
            style={{
              position: "absolute",
              top: 1290,
              left: 95,
              right: 95,
              textAlign: "center",
              fontSize: 36,
              color: "#d1e3dd",
              fontWeight: 560,
            }}
          >
            {film.remix} Change the seed in Oyren.
          </div>
        </>
      ) : (
        <AbsoluteFill
          style={{
            background:
              "radial-gradient(ellipse at 52% 40%, #193b42 0%, #0c2228 33%, #07161b 68%, #030a0d 100%)",
          }}
        >
          <div
            style={{
              position: "absolute",
              left: 76,
              right: 76,
              top: 115,
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              paddingBottom: 24,
              borderBottom: "2px solid #385056",
            }}
          >
            <OyrenWordmark height={25} />
            <span
              style={{
                fontSize: 21,
                fontWeight: 650,
                letterSpacing: 2.2,
                color: "#c8d4d7",
              }}
            >
              WIRE CUP
            </span>
          </div>
          <div
            style={{
              position: "absolute",
              top: 196,
              left: 76,
              right: 52,
              lineHeight: 1.02,
              fontSize: 76,
              fontWeight: 800,
              letterSpacing: -3,
            }}
          >
            <div>{lead}</div>
            <div style={{ color: finished ? "#c8ff00" : "#eaf3ef" }}>
              {line}
            </div>
          </div>
          <div
            style={{
              position: "absolute",
              top: 367,
              left: 78,
              fontSize: 29,
              color: "#bcd2d4",
              fontWeight: 480,
            }}
          >
            {finished
              ? "Last contender with a wire attached."
              : "Cut their wires. Hit the rim to grow one back."}
          </div>
          <Arena
            match={match}
            frame={Math.min(frame, match.totalRoundFrames - 1)}
          />
          <Score match={match} frame={frame} />
          <div
            style={{
              position: "absolute",
              left: 76,
              right: 76,
              top: 1562,
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              fontWeight: 600,
              fontSize: 27,
              color: energy,
            }}
          >
            <span>{status}</span>
            <span style={{ fontSize: 22, color: "#b5c5c8" }}>
              SEED {film.seed}
            </span>
          </div>
        </AbsoluteFill>
      )}
    </AbsoluteFill>
  );
}
