import { theme } from "../../src/theme.ts";
import { drawSprite } from "../../src/swarm/sprites.ts";
import { getSwarmDefinition } from "../../src/swarm/themes.ts";
import {
  END,
  FPS,
  GATE,
  H,
  N,
  R,
  W,
  RAIL,
  gap,
  type Trace,
  experiment,
} from "./sim.ts";
import film from "../films/gate-swarm/film.json" with { type: "json" };

type Ctx = CanvasRenderingContext2D;
const skins = getSwarmDefinition("swarm-elements").skin.types;
const elements = [skins[0], skins[2], skins[1]];
const ivory = "#f4f0df",
  muted = "#b9c9cb",
  mint = "#bdf3d9";
const left = 80;
function label(
  c: Ctx,
  s: string,
  x: number,
  y: number,
  size: number,
  weight = 620,
  color = ivory,
) {
  c.font = weight + " " + size + 'px "' + theme.fontFamily + '"';
  c.fillStyle = color;
  c.fillText(s, x, y);
}
function line(
  c: Ctx,
  x: number,
  y: number,
  xx: number,
  yy: number,
  color: string,
  width = 1,
) {
  c.beginPath();
  c.moveTo(x, y);
  c.lineTo(xx, yy);
  c.lineWidth = width;
  c.strokeStyle = color;
  c.stroke();
}
function box(
  c: Ctx,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  fill: string | CanvasGradient,
) {
  c.beginPath();
  c.roundRect(x, y, w, h, r);
  c.fillStyle = fill;
  c.fill();
}
function disc(c: Ctx, x: number, y: number, r: number, color: string) {
  c.beginPath();
  c.arc(x, y, r, 0, 2 * Math.PI);
  c.fillStyle = color;
  c.fill();
}
function glyph(c: Ctx, t: number, x: number, y: number, size: number, id = 0) {
  const el = elements[t];
  drawSprite(c, el.icon, x, y, size, 0, el.color, id);
}

function board(c: Ctx, t: Trace, f: number, top: number, isOpen: boolean) {
  c.save();
  c.translate(left, top);
  const aperture = isOpen ? gap(f, GATE) : 0;
  label(c, isOpen ? "B   Experimental" : "A   Control", 0, -47, 37, 720);
  label(
    c,
    isOpen
      ? aperture
        ? "Gate opened"
        : "Opens at " + GATE / FPS + " s"
      : "Gate sealed",
    0,
    -14,
    27,
    520,
    muted,
  );
  for (let i = 0; i < 3; i++) {
    const xx = 588 + i * 105;
    glyph(c, i, xx, -42, 34);
    label(c, String(t.counts[f * 3 + i]), xx + 25, -29, 36, 730);
  }
  // Milled frame with a recessed, ruled enamel bed.
  box(c, -11, -4, W + 22, H + 20, 17, "#071419");
  box(c, -9, -8, W + 18, H + 17, 14, "#85a5a1");
  box(c, -6, -5, W + 12, H + 11, 12, "#364e53");
  const bed = c.createLinearGradient(0, 0, W, H);
  bed.addColorStop(0, "#699295");
  bed.addColorStop(0.46, "#a2beb1");
  bed.addColorStop(1, "#689294");
  box(c, 0, 0, W, H, 8, bed);
  c.save();
  c.beginPath();
  c.roundRect(0, 0, W, H, 8);
  c.clip();
  for (let x = 0; x < W; x += 46) line(c, x, 0, x, H, "#1a3a4215");
  for (let y = 0; y < H; y += 44) line(c, 0, y, W, y, "#1a3a4215");
  for (let x = 23; x < W; x += 92)
    for (let y = 22; y < H; y += 88) {
      line(c, x - 3, y, x + 3, y, "#2e535963");
      line(c, x, y - 3, x, y + 3, "#2e535963");
    }
  // Brass telescoping gate, the same aperture used in the physics step.
  const mid = W / 2,
    half = H / 2;
  const rail = (y: number, yy: number) => {
    c.lineCap = "round";
    line(c, mid + 3, y + 2, mid + 3, yy + 2, "#18262c66", 11);
    line(c, mid, y, mid, yy, "#24383b", RAIL * 2);
    line(c, mid - 1, y, mid - 1, yy, "#f9df95", 4);
    c.lineCap = "butt";
  };
  rail(0, half - aperture);
  rail(half + aperture, H);
  for (const polarity of [-1, 1]) {
    const y = polarity < 0 ? 0 : H - 62;
    box(c, mid - 7, y, 14, 62, 4, "#31434a");
    for (let n = 6; n < 61; n += 8)
      line(c, mid - 5, y + n, mid + 5, y + n, "#8eafa8", 2);
  }
  // Trails use earlier sampled positions, including after wall bounces.
  for (let id = 0; id < N; id++) {
    const k = f * N + id;
    c.beginPath();
    for (let j = 8; j >= 0; j -= 2) {
      const p = Math.max(0, f - j) * N + id;
      if (j === 8) c.moveTo(t.x[p], t.y[p]);
      else c.lineTo(t.x[p], t.y[p]);
    }
    c.lineCap = "round";
    c.lineWidth = 6;
    c.strokeStyle = "#233d4450";
    c.stroke();
    const x = t.x[k],
      y = t.y[k],
      kind = t.type[k];
    disc(c, x + 1, y + 3, R + 0.5, "#243a4188");
    disc(c, x, y, R, "#23363c");
    disc(c, x, y - 0.6, R - 1.6, "#c8d6c4");
    disc(c, x, y, R - 3, "#33464a");
    glyph(c, kind, x, y - 0.7, 25.5, id);
    if (kind === 2 && t.counts[f * 3 + 2] === 1) {
      c.strokeStyle = "#e6ffff";
      c.lineWidth = 3;
      c.beginPath();
      c.arc(x, y, R + 5 + 2 * Math.sin(f / 7), 0, 2 * Math.PI);
      c.stroke();
    }
  }
  for (const hit of t.hits) {
    const age = f - hit.frame;
    if (age < 0) break;
    if (age > 10) continue;
    c.globalAlpha = 1 - age / 11;
    for (let i = 0; i < 5; i++) {
      const a = (i * 2 * Math.PI) / 5 + hit.id,
        dx = Math.cos(a),
        dy = Math.sin(a),
        r = 5 + age * 1.8;
      line(
        c,
        hit.x + dx * r,
        hit.y + dy * r,
        hit.x + dx * (r + 5),
        hit.y + dy * (r + 5),
        "#fff9d7",
        2.6,
      );
    }
  }
  c.globalAlpha = 1;
  for (const pass of t.crossings) {
    const age = f - pass.frame;
    if (age < 0) break;
    if (age > 14) continue;
    c.globalAlpha = 0.8 - age / 18;
    c.strokeStyle = "#eaffed";
    c.lineWidth = 3;
    c.beginPath();
    c.ellipse(mid, pass.y, 4 + age, 8 + age * 1.25, 0, 0, Math.PI * 2);
    c.stroke();
  }
  c.restore();
  c.restore();
}

function plot(c: Ctx, a: Trace, b: Trace, f: number) {
  const x = left,
    y = 1534,
    w = W,
    h = 103;
  label(c, "Water population", x, y - 23, 33, 680);
  const key = (xx: number, text: string, color: string, dash: boolean) => {
    c.setLineDash(dash ? [7, 5] : []);
    line(c, xx, y - 34, xx + 32, y - 34, color, 4);
    c.setLineDash([]);
    label(c, text, xx + 42, y - 25, 25, 560, color);
  };
  key(640, "Sealed", ivory, true);
  key(820, "Opened", "#69d8ff", false);
  [0, 0.5, 1].forEach((v) =>
    line(c, x, y + v * h, x + w, y + v * h, "#47616b", 1),
  );
  line(c, x + (w * GATE) / END, y, x + (w * GATE) / END, y + h, "#b7a881", 2);
  const path = (t: Trace, col: string, dashed: boolean) => {
    c.beginPath();
    c.setLineDash(dashed ? [8, 6] : []);
    c.lineWidth = dashed ? 3 : 5;
    c.strokeStyle = col;
    for (let j = 0; j <= f; j++) {
      const xx = x + (w * j) / END,
        yy = y + h * (1 - t.counts[j * 3 + 2] / N);
      if (!j) c.moveTo(xx, yy);
      else if (t.counts[j * 3 + 2] !== t.counts[(j - 1) * 3 + 2]) {
        c.lineTo(xx, y + h * (1 - t.counts[(j - 1) * 3 + 2] / N));
        c.lineTo(xx, yy);
      } else if (j === f) c.lineTo(xx, yy);
    }
    c.stroke();
    c.setLineDash([]);
    disc(c, x + (w * f) / END, y + h * (1 - t.counts[f * 3 + 2] / N), 5, col);
  };
  label(c, "36", x - 34, y + 8, 21, 600, muted);
  label(c, "0", x - 23, y + h + 6, 21, 600, muted);
  path(b, "#69d8ff", false);
  path(a, ivory, true);
  label(c, "0 s", x, y + h + 32, 23, 550, muted);
  label(c, "Gate opens", x + (w * GATE) / END - 54, y + h + 32, 23, 550, muted);
  label(c, "16 s", x + w - 48, y + h + 32, 23, 550, muted);
}
export function paint(c: Ctx, frame: number) {
  const { sealed, open } = experiment(),
    f = Math.min(END, frame),
    final = frame >= END;
  const bg = c.createLinearGradient(0, 0, 1080, 1920);
  bg.addColorStop(0, "#20353b");
  bg.addColorStop(0.55, "#14282e");
  bg.addColorStop(1, "#0e2029");
  c.fillStyle = bg;
  c.fillRect(0, 0, 1080, 1920);
  label(c, "ELEMENT LAB", left + 187, 126, 25, 680, muted);
  label(
    c,
    "SEED " +
      film.seed +
      "   /   " +
      (f / FPS).toFixed(1).padStart(4, "0") +
      " s",
    701,
    126,
    27,
    620,
    mint,
  );
  line(c, left, 151, 1000, 151, "#577174", 2);
  const leader = (t: Trace) => {
    const row = t.counts.subarray(3 * f, 3 * f + 3),
      max = Math.max(...row);
    if (row.filter((v) => v === max).length !== 1) return "Tie at " + max;
    const name = elements[row.indexOf(max)].name;
    return name[0].toUpperCase() + name.slice(1) + " " + max + "/" + N;
  };
  label(
    c,
    final ? "Sealed: " + leader(sealed) : film.hook[0],
    left,
    244,
    final ? 69 : 79,
    770,
  );
  label(
    c,
    final ? "Opened: " + leader(open) : film.hook[1],
    left,
    333,
    final ? 69 : 79,
    770,
    final ? "#85ddff" : ivory,
  );
  label(
    c,
    final
      ? "Final counts at 16 seconds."
      : "Identical starts. Only the lower gate opens.",
    left,
    384,
    33,
    500,
    muted,
  );
  const names = ["Fire burns Leaf", "Leaf drinks Water", "Water douses Fire"];
  [0, 1, 2].forEach((i) => {
    const xx = [left, 369, 689][i];
    glyph(c, i, xx + 15, 442, 34);
    label(c, names[i], xx + 39, 452, 25, 650);
  });
  board(c, sealed, f, 570, false);
  board(c, open, f, 1059, true);
  plot(c, sealed, open, f);
  const n = open.crossings.filter((e) => e.frame <= f).length;
  let observation =
    n === 1 ? "First badge through the gate" : n + " gate crossings";
  if (f < GATE) observation = "Same positions and velocities";
  else if (n === 0) observation = "Lower gate opening";
  else if (open.counts[f * 3 + 2] === 1)
    observation = "One Water badge left on board B";
  label(c, observation, left, 1746, 33, 620, mint);
  label(
    c,
    "36 badges per board   /   Conversion on contact",
    left,
    1793,
    27,
    490,
    muted,
  );
}
