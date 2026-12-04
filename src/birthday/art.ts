import { clamp01, drawRoundedRect } from "../code-reels/chrome.ts";

/**
 * Friendly flat vector artwork for BirthdayParadox10000, drawn purely in Canvas 2D code.
 * Zero external sprites or raster images; every avatar, birthday badge, party hat,
 * and match beam is rendered from crisp geometric paths.
 */
export const BP_COLORS = {
  bg: "#03070b",
  cardBg: "rgba(9, 17, 27, 0.90)",
  cardInner: "rgba(15, 27, 42, 0.84)",
  cardBorder: "rgba(148, 174, 198, 0.24)",
  ink: "#f4f7fa",
  muted: "#9eb2c4",
  dim: "#5d7184",
  lime: "#c8ff00",
  limeSoft: "rgba(200, 255, 0, 0.16)",
  gold: "#fbbf24",
  goldSoft: "rgba(251, 191, 36, 0.18)",
  cyan: "#38bdf8",
  cyanSoft: "rgba(56, 189, 248, 0.15)",
  coral: "#fb7185",
  coralSoft: "rgba(251, 113, 133, 0.16)",
  darkInk: "#04090e",
} as const;

const SHIRT_PALETTE = [
  "#38bdf8", // sky
  "#34d399", // mint
  "#a78bfa", // lavender
  "#fb923c", // tangerine
  "#f472b6", // blossom
  "#60a5fa", // periwinkle
] as const;

const SKIN_PALETTE = [
  "#fde0c8",
  "#f4c49c",
  "#d99b6c",
  "#a86c46",
] as const;

const HAIR_PALETTE = [
  "#1e293b",
  "#451a03",
  "#78350f",
  "#334155",
  "#27272a",
] as const;

export type PersonMood = "normal" | "fresh" | "nearMiss" | "matched";

export interface AvatarOptions {
  /** Center X of the circular avatar frame. */
  readonly cx: number;
  /** Center Y of the circular avatar frame. */
  readonly cy: number;
  /** Outer circle radius in px. */
  readonly radius: number;
  /** Deterministic appearance index (person index + room offset). */
  readonly styleSeed: number;
  /** Visual state of this person. */
  readonly mood: PersonMood;
  /** 0..1 celebration progress for party hat & sparkles when mood === "matched". */
  readonly matchProgress?: number;
}

/** Draw a friendly flat-illustrated circular portrait avatar with geometric hair, smile, and match party hat. */
export function drawFlatPersonAvatar(ctx: CanvasRenderingContext2D, opts: AvatarOptions): void {
  const { cx, cy, radius: r, styleSeed, mood, matchProgress = 1 } = opts;
  const shirt = SHIRT_PALETTE[((styleSeed * 5 + 1) % SHIRT_PALETTE.length + SHIRT_PALETTE.length) % SHIRT_PALETTE.length];
  const skin = SKIN_PALETTE[((styleSeed * 3 + 2) % SKIN_PALETTE.length + SKIN_PALETTE.length) % SKIN_PALETTE.length];
  const hair = HAIR_PALETTE[((styleSeed * 7 + 3) % HAIR_PALETTE.length + HAIR_PALETTE.length) % HAIR_PALETTE.length];
  const hairStyle = ((styleSeed % 5) + 5) % 5;

  ctx.save();
  ctx.translate(cx, cy);

  // Soft outer glow for matched or fresh arrival
  if (mood === "matched") {
    const p = clamp01(matchProgress);
    ctx.beginPath();
    ctx.arc(0, 0, r * (1.16 + 0.06 * Math.sin(p * Math.PI)), 0, Math.PI * 2);
    ctx.fillStyle = "rgba(200, 255, 0, 0.24)";
    ctx.fill();
  } else if (mood === "nearMiss") {
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.14, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(251, 191, 36, 0.22)";
    ctx.fill();
  } else if (mood === "fresh") {
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.12, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(56, 189, 248, 0.22)";
    ctx.fill();
  }

  // Circular badge backdrop
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fillStyle =
    mood === "matched"
      ? "#152b18"
      : mood === "nearMiss"
        ? "#2a2010"
        : mood === "fresh"
          ? "#10283d"
          : "#132030";
  ctx.fill();

  // Clip character cleanly inside circular frame
  ctx.save();
  ctx.beginPath();
  ctx.arc(0, 0, r - 1.5, 0, Math.PI * 2);
  ctx.clip();

  // Back hair layer (for bob / curly puff / bun)
  ctx.fillStyle = hair;
  if (hairStyle === 1) {
    // Cheerful bob behind head
    ctx.beginPath();
    ctx.arc(0, -r * 0.12, r * 0.48, 0, Math.PI * 2);
    ctx.fill();
    drawRoundedRect(ctx, -r * 0.47, -r * 0.14, r * 0.94, r * 0.56, r * 0.22);
    ctx.fill();
  } else if (hairStyle === 2) {
    // Top bun
    ctx.beginPath();
    ctx.arc(0, -r * 0.64, r * 0.2, 0, Math.PI * 2);
    ctx.fill();
  } else if (hairStyle === 3) {
    // Curly puff crown
    for (let k = -2; k <= 2; k++) {
      ctx.beginPath();
      ctx.arc(k * r * 0.17, -r * 0.44 + Math.abs(k) * r * 0.05, r * 0.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Rounded flat shoulders / shirt
  ctx.fillStyle = mood === "matched" ? BP_COLORS.lime : shirt;
  ctx.beginPath();
  ctx.ellipse(0, r * 0.84, r * 0.72, r * 0.52, 0, Math.PI, Math.PI * 2);
  ctx.lineTo(r * 0.72, r * 1.15);
  ctx.lineTo(-r * 0.72, r * 1.15);
  ctx.closePath();
  ctx.fill();

  // Subtle flat collar highlight
  ctx.fillStyle = mood === "matched" ? "rgba(4, 9, 14, 0.22)" : "rgba(255, 255, 255, 0.22)";
  ctx.beginPath();
  ctx.arc(0, r * 0.36, r * 0.2, 0, Math.PI);
  ctx.fill();

  // Neck
  ctx.fillStyle = skin;
  drawRoundedRect(ctx, -r * 0.13, r * 0.16, r * 0.26, r * 0.28, r * 0.08);
  ctx.fill();

  // Head (clean flat circle)
  const headY = -r * 0.1;
  const headR = r * 0.38;
  ctx.fillStyle = skin;
  ctx.beginPath();
  ctx.arc(0, headY, headR, 0, Math.PI * 2);
  ctx.fill();

  // Front hair bangs
  ctx.fillStyle = hair;
  if (hairStyle === 0) {
    // Clean short crop cap
    ctx.beginPath();
    ctx.arc(0, headY - headR * 0.08, headR * 1.04, Math.PI * 1.05, Math.PI * 1.95);
    ctx.quadraticCurveTo(0, headY - headR * 0.22, -headR * 1.02, headY - headR * 0.18);
    ctx.closePath();
    ctx.fill();
  } else if (hairStyle === 1 || hairStyle === 2) {
    // Side-parted smooth bangs
    ctx.beginPath();
    ctx.arc(0, headY - headR * 0.06, headR * 1.03, Math.PI * 1.04, Math.PI * 1.96);
    ctx.quadraticCurveTo(headR * 0.25, headY - headR * 0.25, -headR * 1.0, headY - headR * 0.1);
    ctx.closePath();
    ctx.fill();
  } else if (hairStyle === 3) {
    // Fluffy front hairline
    ctx.beginPath();
    ctx.arc(0, headY - headR * 0.15, headR * 1.0, Math.PI * 1.08, Math.PI * 1.92);
    ctx.fill();
  } else {
    // Swoop wave
    ctx.beginPath();
    ctx.arc(0, headY - headR * 0.1, headR * 1.05, Math.PI * 1.02, Math.PI * 1.95);
    ctx.quadraticCurveTo(-headR * 0.2, headY - headR * 0.15, headR * 0.95, headY - headR * 0.35);
    ctx.closePath();
    ctx.fill();
  }

  // Soft warm cheeks
  ctx.fillStyle = "rgba(251, 113, 133, 0.28)";
  ctx.beginPath();
  ctx.arc(-headR * 0.48, headY + headR * 0.22, headR * 0.15, 0, Math.PI * 2);
  ctx.arc(headR * 0.48, headY + headR * 0.22, headR * 0.15, 0, Math.PI * 2);
  ctx.fill();

  // Eyes & Smile
  const eyeY = headY + headR * 0.04;
  const eyeX = headR * 0.34;
  ctx.strokeStyle = "#182230";
  ctx.fillStyle = "#182230";
  ctx.lineCap = "round";

  if (mood === "matched") {
    // Joyful laughing crescent eyes ^ ^
    ctx.lineWidth = Math.max(2, r * 0.075);
    for (const sign of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(sign * eyeX, eyeY + headR * 0.06, headR * 0.15, Math.PI * 1.15, Math.PI * 1.85);
      ctx.stroke();
    }
    // Big joyful open smile
    ctx.beginPath();
    ctx.arc(0, headY + headR * 0.24, headR * 0.28, 0.1 * Math.PI, 0.9 * Math.PI);
    ctx.closePath();
    ctx.fill();
  } else {
    // Friendly dot eyes
    const eyeR = Math.max(1.8, headR * 0.12);
    ctx.beginPath();
    ctx.arc(-eyeX, eyeY, eyeR, 0, Math.PI * 2);
    ctx.arc(eyeX, eyeY, eyeR, 0, Math.PI * 2);
    ctx.fill();

    // Gentle friendly smile
    ctx.lineWidth = Math.max(1.8, r * 0.068);
    ctx.beginPath();
    ctx.arc(0, headY + headR * 0.16, headR * 0.24, 0.18 * Math.PI, 0.82 * Math.PI);
    ctx.stroke();
  }

  ctx.restore(); // end circular clip

  // Crisp avatar ring border
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.lineWidth = mood === "matched" ? 3.5 : mood === "fresh" || mood === "nearMiss" ? 2.8 : 2;
  ctx.strokeStyle =
    mood === "matched"
      ? BP_COLORS.lime
      : mood === "nearMiss"
        ? BP_COLORS.gold
        : mood === "fresh"
          ? BP_COLORS.cyan
          : "rgba(158, 178, 196, 0.36)";
  ctx.stroke();

  // Festive flat party hat popping onto BOTH matching birthday twins!
  if (mood === "matched") {
    const p = clamp01(matchProgress);
    const bounce = p < 1 ? 1 - (1 - p) ** 3 : 1;
    const hatScale = 0.2 + 0.8 * bounce;
    ctx.save();
    ctx.translate(r * 0.34, -r * 0.74 - (1 - bounce) * 14);
    ctx.rotate(0.28);
    ctx.scale(hatScale, hatScale);

    // Hat cone
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.56);
    ctx.lineTo(r * 0.28, r * 0.08);
    ctx.lineTo(-r * 0.28, r * 0.08);
    ctx.closePath();
    ctx.fillStyle = BP_COLORS.gold;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = BP_COLORS.darkInk;
    ctx.stroke();

    // Lime diagonal stripe
    ctx.beginPath();
    ctx.moveTo(-r * 0.12, -r * 0.28);
    ctx.lineTo(r * 0.17, -r * 0.12);
    ctx.lineWidth = Math.max(2.5, r * 0.09);
    ctx.strokeStyle = BP_COLORS.lime;
    ctx.stroke();

    // Cute pom-pom on tip
    ctx.beginPath();
    ctx.arc(0, -r * 0.58, r * 0.11, 0, Math.PI * 2);
    ctx.fillStyle = BP_COLORS.lime;
    ctx.fill();
    ctx.restore();
  }

  ctx.restore();
}

/** Draw a compact friendly flat person icon for the Act 2 crowd monitor (handles 2..83 people cleanly). */
export function drawMiniFlatPerson(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
  styleSeed: number,
  isMatched: boolean,
): void {
  const shirt = SHIRT_PALETTE[((styleSeed * 5 + 1) % SHIRT_PALETTE.length + SHIRT_PALETTE.length) % SHIRT_PALETTE.length];
  const r = size * 0.5;

  ctx.save();
  ctx.translate(cx, cy);

  if (isMatched) {
    // Glowing lime badge behind the matched twin
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.48, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(200, 255, 0, 0.24)";
    ctx.fill();
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.18, 0, Math.PI * 2);
    ctx.fillStyle = "#162d16";
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = BP_COLORS.lime;
    ctx.stroke();
  }

  // Shoulders
  ctx.fillStyle = isMatched ? BP_COLORS.lime : shirt;
  ctx.globalAlpha = isMatched ? 1 : 0.76;
  ctx.beginPath();
  ctx.arc(0, r * 0.56, r * 0.58, Math.PI, Math.PI * 2);
  ctx.closePath();
  ctx.fill();

  // Head
  ctx.fillStyle = isMatched ? "#ffffff" : "#d8e6f3";
  ctx.beginPath();
  ctx.arc(0, -r * 0.24, r * 0.34, 0, Math.PI * 2);
  ctx.fill();

  // Tiny gold party hat on matched twins
  if (isMatched) {
    ctx.globalAlpha = 1;
    ctx.beginPath();
    ctx.moveTo(0, -r * 1.06);
    ctx.lineTo(r * 0.28, -r * 0.52);
    ctx.lineTo(-r * 0.28, -r * 0.52);
    ctx.closePath();
    ctx.fillStyle = BP_COLORS.gold;
    ctx.fill();
  }

  ctx.restore();
}

/** Draw a crisp 4-point flat star sparkle for match highlights. */
export function drawSparkle(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  color: string,
  alpha = 1,
): void {
  if (alpha <= 0.01 || radius <= 0.5) return;
  ctx.save();
  ctx.translate(x, y);
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const ang = (i * Math.PI) / 4;
    const dist = i % 2 === 0 ? radius : radius * 0.28;
    const px = Math.cos(ang) * dist;
    const py = Math.sin(ang) * dist;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/** Draw a smooth glowing curved ribbon arc between two matching people in the room. */
export function drawMatchArc(
  ctx: CanvasRenderingContext2D,
  ax: number,
  ay: number,
  bx: number,
  by: number,
  progress: number,
  bowCenterX = 540,
): void {
  const p = clamp01(progress);
  if (p <= 0.01) return;

  const dx = bx - ax;
  const dy = by - ay;
  const dist = Math.hypot(dx, dy);
  let mx = (ax + bx) / 2;
  let my = Math.min(ay, by) - Math.max(38, dist * 0.24);

  // If the two matching people share a column, bow gracefully sideways toward room center
  if (Math.abs(dx) < 48) {
    const sideDir = ax > bowCenterX ? -1 : 1;
    mx = (ax + bx) / 2 + sideDir * Math.max(58, dist * 0.55);
    my = (ay + by) / 2;
  }

  ctx.save();
  ctx.lineCap = "round";

  // Soft lime outer glow
  ctx.beginPath();
  ctx.moveTo(ax, ay);
  ctx.quadraticCurveTo(mx, my, bx, by);
  ctx.strokeStyle = `rgba(200, 255, 0, ${(0.36 * p).toFixed(3)})`;
  ctx.lineWidth = 13;
  ctx.stroke();

  // Crisp bright lime-gold core
  const grad = ctx.createLinearGradient(ax, ay, bx, by);
  grad.addColorStop(0, BP_COLORS.lime);
  grad.addColorStop(0.5, BP_COLORS.gold);
  grad.addColorStop(1, BP_COLORS.lime);
  ctx.beginPath();
  ctx.moveTo(ax, ay);
  ctx.quadraticCurveTo(mx, my, bx, by);
  ctx.strokeStyle = grad;
  ctx.globalAlpha = p;
  ctx.lineWidth = 4.5;
  ctx.stroke();
  ctx.restore();
}
