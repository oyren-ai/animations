import { score as tiltScore } from "../gravity/score.ts";
import { paint as paintTilt } from "../gravity/paint.ts";
import { CARD as tiltCard, TOTAL_FRAMES as tiltFrames } from "../gravity/sim.ts";
import tiltInfo from "../films/tilt-swarm/film.json" with { type: "json" };
import { createCanvas, loadImage } from "@napi-rs/canvas";
import { fileURLToPath } from "node:url";
import { VIDEO } from "../../src/settings.ts";
import { getArenaMatch, drawArena, paintAvatar } from "../arena/index.ts";
import { cupLength, films, resultHold, type CupFilm } from "../wire-cups.ts";
import { wireScore } from "../wire-score.ts";
import { synthesizeMaterialDropWav } from "../material/audio.ts";
import { paintMaterialDrop } from "../material/paint.ts";
import {
  simulateMaterialDrop,
  MATERIAL_TOTAL_FRAMES,
  MATERIAL_SCENE_FRAMES,
} from "../material/sim.ts";
import { buildWav as swarmWav } from "../swarm/score.ts";
import { paint as swarm } from "../swarm/paint.ts";
import { CARD, TOTAL_FRAMES } from "../swarm/sim.ts";
import swarmInfo from "../films/gate-swarm/film.json" with { type: "json" };
import { logo, text, repoCard, swarmCard, materialOverlay } from "./overlay.ts";

type Ctx = CanvasRenderingContext2D;
export interface NativeScene {
  frames: number;
  score: () => Uint8Array;
  paint: (ctx: Ctx, frame: number) => void;
}
const W = VIDEO.width,
  H = VIDEO.height;
async function wireScene(film: CupFilm): Promise<NativeScene> {
  const match = getArenaMatch(film.kind, film.seed);
  const winner = match.definition.names[match.winnerId],
    endStart = match.finishFrame + 1 + resultHold;
  const firstOut = match.events.find((e) => e.kind === "out");
  const bg = createCanvas(W, H);
  const plate = bg.getContext("2d");
  const bezel = await loadImage(
    fileURLToPath(new URL("../arena/art/bezel.png", import.meta.url)),
  );
  plate.save();
  plate.translate(W * 0.52, H * 0.4);
  plate.scale(0.62, 1);
  const grad = plate.createRadialGradient(0, 0, 0, 0, 0, 1605);
  for (const [offset, color] of [
    [0, "#193b42"],
    [0.33, "#0c2228"],
    [0.68, "#07161b"],
    [1, "#030a0d"],
  ] as const)
    grad.addColorStop(offset, color);
  plate.fillStyle = grad;
  plate.fillRect(-W * 2, -H, W * 4, H * 2);
  plate.restore();
  plate.drawImage(bezel, 64, 420, 952, 952);
  const base = plate as unknown as Ctx;
  logo(base, 76, 115, 25);
  text(base, "WIRE CUP", 1004, 127, 21, 650, "#c8d4d7", "right", 2.2);
  plate.fillStyle = "#385056";
  plate.fillRect(76, 164, 928, 2);
  plate.fillStyle = "#9bc2c642";
  plate.fillRect(64, 1519, 952, 2);
  return {
    frames: cupLength(film),
    score: () => wireScore(film),
    paint(ctx, f) {
      if (f >= endStart) {
        repoCard(ctx, f - endStart, film.remix + " Change the seed in Oyren.");
        return;
      }
      ctx.drawImage(bg as unknown as HTMLCanvasElement, 0, 0);
      const finished = f >= match.finishFrame;
      const st = match.frames[Math.min(match.finishFrame, f)];
      const atRisk = st.balls.find((b, i) => b.alive && st.hudCounts[i] === 1);
      const duel = firstOut && f >= firstOut.frame && !finished;
      const line = finished
        ? st.hudCounts[match.winnerId] === 1
          ? "wins on one wire."
          : "wins the round."
        : film.hook[1];
      text(
        ctx,
        finished ? winner : film.hook[0],
        76,
        234,
        76,
        800,
        "#fff",
        "left",
        -3,
      );
      text(
        ctx,
        line,
        76,
        312,
        76,
        800,
        finished ? "#c8ff00" : "#eaf3ef",
        "left",
        -3,
      );
      text(
        ctx,
        finished
          ? "Last contender with a wire attached."
          : "Cut their wires. Hit the rim to grow one back.",
        78,
        385,
        29,
        480,
        "#bcd2d4",
      );
      drawArena(ctx, match, Math.min(f, match.totalRoundFrames - 1), {
        x: 64,
        y: 420,
        size: 952,
      });
      for (const b of st.balls) {
        const x = 64 + b.id * 320,
          count = st.hudCounts[b.id];
        ctx.save();
        ctx.globalAlpha = b.alive ? 1 : 0.52;
        paintAvatar(ctx, b, x + 37, 1441, 32);
        ctx.restore();
        text(
          ctx,
          b.name,
          x + 83,
          1421,
          28,
          650,
          b.alive ? "#ffffff" : "#a6b4b7",
        );
        const color = b.alive ? b.color : "#a6b4b7",
          n = b.alive ? String(count) : "OUT";
        text(ctx, n, x + 83, 1467, 41, 800, color);
        if (b.alive)
          text(
            ctx,
            count === 1 ? "wire" : "wires",
            x + 90 + ctx.measureText(n).width,
            1474,
            19,
            540,
            color,
          );
      }
      const status = finished
        ? "Match complete"
        : atRisk
          ? atRisk.name + " is down to one wire"
          : duel
            ? "Final two · " +
              match.definition.names[firstOut.owner] +
              " is out"
            : "Three contenders · one survivor";
      text(ctx, status, 76, 1578, 27, 600, duel ? "#ffc676" : "#c8ff00");
      text(ctx, "SEED " + film.seed, 1004, 1578, 22, 600, "#b5c5c8", "right");
    },
  };
}
export async function nativeScene(slug: string): Promise<NativeScene> {
  const cup = films.find((f) => f.slug === slug);
  if (cup) return wireScene(cup);
  if (slug === "material-drop") {
    const trace = simulateMaterialDrop();
    return {
      frames: MATERIAL_TOTAL_FRAMES,
      score: synthesizeMaterialDropWav,
      paint(ctx, f) {
        const end = f - MATERIAL_SCENE_FRAMES;
        if (end < 21) {
          paintMaterialDrop(ctx, trace, Math.min(f, MATERIAL_SCENE_FRAMES - 1));
          materialOverlay(ctx, f, MATERIAL_SCENE_FRAMES);
        }
        if (end >= 0) {
          ctx.save();
          ctx.globalAlpha = Math.min(1, (end + 1) / 21);
          repoCard(ctx, end, "Try a lower gate in Oyren.", 86, 44);
          ctx.restore();
        }
      },
    };
  }
  if (slug === "tilt-swarm")
    return {
      frames: tiltFrames,
      score: tiltScore,
      paint(ctx, f) {
        if (f < tiltCard) {
          paintTilt(ctx, f);
          logo(ctx, 78, 85, 35);
        } else swarmCard(ctx, f - tiltCard, tiltInfo.remix);
      },
    };
  if (slug === "gate-swarm")
    return {
      frames: TOTAL_FRAMES,
      score: swarmWav,
      paint(ctx, f) {
        if (f < CARD) {
          swarm(ctx, f);
          logo(ctx, 80, 107, 18);
        } else swarmCard(ctx, f - CARD, swarmInfo.remix);
      },
    };
  throw new Error("Unknown studio film " + slug);
}
