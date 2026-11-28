import type { MidiPainter } from "../components/MidiShell.tsx";
import {
  accentPulse,
  buildAccents,
  cameraKick,
  clamp01,
  drawGlow,
  drawSceneTitle,
  drawSoft,
  drawVignette,
  hsla,
  lerp,
} from "../midi/kit.ts";
import { pieceTime, type MidiSceneData } from "../midi/timeline.ts";
import {
  buildPianoPlan,
  entertainerSectionLabelAt,
  hammerCountAt,
  PIANO_STAGE,
  pianoKeyStateAt,
  pianoProgressAt,
  type PianoKeyState,
  type PianoPlan,
  type PianoString,
} from "./sim.ts";

export const PIANO_DISPLAY_TITLE = "The Entertainer";

function drawProgressRing(ctx: CanvasRenderingContext2D, cx: number, cy: number, radius: number, progress: number) {
  ctx.save();
  ctx.strokeStyle = "rgba(148, 163, 184, 0.28)";
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.stroke();

  if (progress > 0.002) {
    const start = -Math.PI / 2;
    const end = start + Math.PI * 2 * progress;
    ctx.strokeStyle = progress > 0.56 ? "#c8ff00" : "#f59e0b";
    ctx.lineWidth = 6;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.arc(cx, cy, radius, start, end);
    ctx.stroke();

    const tipX = cx + Math.cos(end) * radius;
    const tipY = cy + Math.sin(end) * radius;
    ctx.globalCompositeOperation = "lighter";
    drawGlow(ctx, tipX, tipY, 22, progress > 0.56 ? 74 : 42, 0.72);
    ctx.globalCompositeOperation = "source-over";
  }

  ctx.fillStyle = "#fde68a";
  ctx.beginPath();
  ctx.arc(cx, cy, 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawGrandPianoCaseAndHarp(
  ctx: CanvasRenderingContext2D,
  plan: PianoPlan,
  totalEnergy: number,
  pulse: number,
) {
  const { caseLeft: L, caseRight: R, harpTop: T, bridgeBottom, bottom } = PIANO_STAGE;
  const W = R - L;
  const first = plan.strings[0];
  const last = plan.strings[plan.strings.length - 1];

  ctx.save();

  // Outer glossy ebony concert-grand rim
  ctx.beginPath();
  ctx.roundRect(L, T - 12, W, bottom - 14 - (T - 12), 18);
  const rimGrad = ctx.createLinearGradient(L, T, R, bottom);
  rimGrad.addColorStop(0, "#17181f");
  rimGrad.addColorStop(0.5, "#0d0f14");
  rimGrad.addColorStop(1, "#07090d");
  ctx.fillStyle = rimGrad;
  ctx.fill();
  ctx.strokeStyle = "rgba(217, 178, 95, 0.45)";
  ctx.lineWidth = 2.2;
  ctx.stroke();

  // Sitka spruce acoustic soundboard inside the curved grand bentside
  const soundboardPath = () => {
    ctx.beginPath();
    ctx.moveTo(L + 14, bridgeBottom);
    ctx.lineTo(L + 14, first.bridgeY - 16);
    for (const s of plan.strings) {
      ctx.lineTo(s.stringX, s.bridgeY - 14);
    }
    ctx.lineTo(R - 14, last.bridgeY - 10);
    ctx.lineTo(R - 14, bridgeBottom);
    ctx.closePath();
  };

  const spruce = ctx.createLinearGradient(L, T, R, bridgeBottom);
  spruce.addColorStop(0, "#6d451e");
  spruce.addColorStop(0.42, "#8c5b29");
  spruce.addColorStop(0.76, "#653e19");
  spruce.addColorStop(1, "#3b230c");
  soundboardPath();
  ctx.fillStyle = spruce;
  ctx.fill();

  // Fine spruce wood-grain + champagne-gold cast-iron harp struts
  ctx.save();
  soundboardPath();
  ctx.clip();
  ctx.strokeStyle = "rgba(254, 240, 199, 0.07)";
  ctx.lineWidth = 1.2;
  for (let gx = L + 22; gx < R - 14; gx += 16) {
    ctx.beginPath();
    ctx.moveTo(gx, T);
    ctx.lineTo(gx, bridgeBottom);
    ctx.stroke();
  }

  // Iconic cast-iron champagne-gold harp frame struts & circular soundboard cutouts
  const goldGrad = ctx.createLinearGradient(L, T, R, bridgeBottom);
  goldGrad.addColorStop(0, "rgba(217, 173, 86, 0.48)");
  goldGrad.addColorStop(0.5, "rgba(245, 211, 132, 0.56)");
  goldGrad.addColorStop(1, "rgba(180, 134, 56, 0.44)");
  ctx.strokeStyle = goldGrad;
  ctx.lineWidth = 11;
  for (const frac of [0.24, 0.52, 0.78]) {
    const sx = lerp(L + 30, R - 30, frac);
    ctx.beginPath();
    ctx.moveTo(sx, T);
    ctx.lineTo(sx - 28 * (frac - 0.5), bridgeBottom);
    ctx.stroke();
  }
  // Decorative cast-iron harp port rings
  ctx.lineWidth = 5;
  for (const [cx, cy, rr] of [
    [250, 620, 44],
    [435, 695, 42],
    [640, 770, 38],
    [830, 845, 32],
  ] as const) {
    ctx.fillStyle = "rgba(38, 22, 8, 0.42)";
    ctx.beginPath();
    ctx.arc(cx, cy, rr, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();

  // Warm ambient acoustic resonance glow when chords hit
  if (totalEnergy > 0.05 || pulse > 0.05) {
    ctx.save();
    soundboardPath();
    ctx.clip();
    const glowA = Math.min(0.28, totalEnergy * 0.03 + pulse * 0.16);
    const rg = ctx.createRadialGradient(540, 840, 40, 540, 840, 470);
    rg.addColorStop(0, `rgba(251, 191, 36, ${glowA.toFixed(3)})`);
    rg.addColorStop(0.6, `rgba(200, 255, 0, ${(glowA * 0.42).toFixed(3)})`);
    rg.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = rg;
    ctx.fillRect(L, T, W, bridgeBottom - T);
    ctx.restore();
  }

  // Curved champagne-gold cast-iron hitch-pin bridge rail
  ctx.beginPath();
  for (let i = 0; i < plan.strings.length; i++) {
    const s = plan.strings[i];
    if (i === 0) ctx.moveTo(s.stringX - 10, s.bridgeY);
    else ctx.lineTo(s.stringX, s.bridgeY);
  }
  ctx.lineTo(last.stringX + 10, last.bridgeY);
  ctx.strokeStyle = "#e2b963";
  ctx.lineWidth = 8;
  ctx.lineCap = "round";
  ctx.stroke();

  // Crimson hitch-pin felt strip
  ctx.strokeStyle = "#991b1b";
  ctx.lineWidth = 3;
  ctx.stroke();

  // Lower cast-iron agraffe / strike bar at bridgeBottom
  const barGrad = ctx.createLinearGradient(L, bridgeBottom - 10, L, bridgeBottom + 6);
  barGrad.addColorStop(0, "#d4a84e");
  barGrad.addColorStop(1, "#7c5b1e");
  ctx.fillStyle = barGrad;
  ctx.fillRect(L + 14, bridgeBottom - 8, W - 28, 12);

  ctx.restore();
}

function drawStringsAndDampers(
  ctx: CanvasRenderingContext2D,
  plan: PianoPlan,
  states: readonly PianoKeyState[],
  t: number,
) {
  const { bridgeBottom } = PIANO_STAGE;

  for (let i = 0; i < plan.strings.length; i++) {
    const s = plan.strings[i];
    const st = states[i];
    const topY = s.bridgeY + 4;
    const botY = bridgeBottom - 6;
    const len = botY - topY;
    const amp = st.vibration * (s.isBassWound ? 5.6 : 4.2);

    // Standing-wave vibrating string
    ctx.save();
    ctx.beginPath();
    if (amp > 0.12) {
      const steps = 16;
      const phase = t * s.vibHz * Math.PI * 2;
      for (let k = 0; k <= steps; k++) {
        const v = k / steps;
        const y = topY + v * len;
        const wave = Math.sin(v * Math.PI) * Math.sin(phase) * amp
          + 0.25 * Math.sin(v * Math.PI * 2) * Math.cos(phase * 1.98) * amp;
        const x = s.stringX + wave;
        if (k === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
    } else {
      ctx.moveTo(s.stringX, topY);
      ctx.lineTo(s.stringX, botY);
    }

    const activeGlow = Math.max(st.vibration, st.strikeFlash);
    if (activeGlow > 0.08) {
      ctx.strokeStyle = hsla(s.hue, 96, lerp(62, 86, activeGlow), 0.95);
      ctx.lineWidth = s.isBassWound ? 3.2 : 2.3;
    } else {
      ctx.strokeStyle = s.isBassWound ? "rgba(217, 140, 74, 0.72)" : "rgba(214, 224, 236, 0.56)";
      ctx.lineWidth = s.isBassWound ? 2.2 : 1.45;
    }
    ctx.stroke();

    // Luminous hammer-strike flash halo right on the exact strike point!
    if (st.strikeFlash > 0.04) {
      ctx.globalCompositeOperation = "lighter";
      drawGlow(ctx, s.stringX, s.strikeY, 18 + st.strikeFlash * 24, s.hue, st.strikeFlash * 0.85);
      ctx.globalCompositeOperation = "source-over";
    }

    // Black felt damper head sitting just above the strike line — visibly lifts off string when note is held!
    const damperY = s.strikeY - 38 - st.damperLift * 14;
    ctx.fillStyle = st.damperLift > 0.25 ? "#334155" : "#111827";
    ctx.strokeStyle = st.damperLift > 0.25 ? "#c8ff00" : "rgba(148, 163, 184, 0.35)";
    ctx.lineWidth = st.damperLift > 0.25 ? 1.5 : 1;
    ctx.beginPath();
    ctx.roundRect(s.stringX - 4.2, damperY - 7, 8.4, 14, 2);
    ctx.fill();
    ctx.stroke();

    ctx.restore();
  }
}

function drawCutawayHammerAction(
  ctx: CanvasRenderingContext2D,
  plan: PianoPlan,
  states: readonly PianoKeyState[],
) {
  const { caseLeft: L, caseRight: R, actionTop, actionBottom } = PIANO_STAGE;
  const W = R - L;

  ctx.save();
  // Dark mahogany cutaway action bay
  const bayGrad = ctx.createLinearGradient(L, actionTop, L, actionBottom);
  bayGrad.addColorStop(0, "#120d10");
  bayGrad.addColorStop(0.5, "#1d1417");
  bayGrad.addColorStop(1, "#0d0a0c");
  ctx.fillStyle = bayGrad;
  ctx.fillRect(L + 14, actionTop, W - 28, actionBottom - actionTop);
  ctx.strokeStyle = "rgba(217, 178, 95, 0.32)";
  ctx.lineWidth = 1.5;
  ctx.strokeRect(L + 14, actionTop, W - 28, actionBottom - actionTop);

  // Horizontal brass action pivot rail
  const railY = actionBottom - 26;
  ctx.fillStyle = "#8a6d3b";
  ctx.fillRect(L + 20, railY - 3, W - 40, 6);

  // Crimson hammer rest cushion rail
  const restY = actionBottom - 76;
  ctx.fillStyle = "rgba(153, 27, 27, 0.72)";
  ctx.fillRect(L + 20, restY, W - 40, 7);

  // 58 individual pivoted hardwood shanks + teardrop ivory-and-crimson felt hammer heads!
  for (let i = 0; i < plan.strings.length; i++) {
    const s = plan.strings[i];
    const st = states[i];
    const x = s.stringX;
    // When hammerThrow = 0: head rests on the crimson cushion rail; when hammerThrow = 1: leaps straight up to strike the string!
    const headY = lerp(restY - 8, s.strikeY + 8, st.hammerThrow);

    // Hardwood hammer shank from pivot rail to felt head
    ctx.strokeStyle = st.hammerThrow > 0.3 ? "#f5d08a" : "#8c653a";
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(x, railY);
    ctx.lineTo(x, headY + 12);
    ctx.stroke();

    // Small brass flange pivot pin
    ctx.fillStyle = "#d4a84e";
    ctx.beginPath();
    ctx.arc(x, railY, 2.3, 0, Math.PI * 2);
    ctx.fill();

    // Crimson underfelt core
    ctx.fillStyle = st.hammerThrow > 0.5 ? "#ef4444" : "#991b1b";
    ctx.beginPath();
    ctx.roundRect(x - 4.4, headY + 3, 8.8, 12, 3);
    ctx.fill();

    // Teardrop ivory wool hammer felt tip (glows lime-gold at exact impact!)
    ctx.fillStyle = st.strikeFlash > 0.25 ? "#c8ff00" : st.hammerThrow > 0.45 ? "#ffffff" : "#e7e0d2";
    ctx.beginPath();
    ctx.ellipse(x, headY, 5.2, 10.5, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

function drawConcertKeyboard(
  ctx: CanvasRenderingContext2D,
  plan: PianoPlan,
  states: readonly PianoKeyState[],
) {
  const { caseLeft: L, caseRight: R, keyboardTop: top, keyboardBottom: bot } = PIANO_STAGE;
  const W = R - L;
  const natH = bot - top;
  const accH = natH * 0.6;

  ctx.save();
  // Keybed crimson felt nameboard strip
  ctx.fillStyle = "#7f1d1d";
  ctx.fillRect(L + 14, top - 10, W - 28, 10);

  // Pass 1: 34 Concert Ivory Natural Keys
  for (const s of plan.naturalStrings) {
    const st = states[s.index];
    const x = s.keyX - s.keyWidth / 2;
    const pressY = st.keyDown * 8;
    const g = ctx.createLinearGradient(x, top, x, bot);
    if (st.keyDown > 0.08) {
      g.addColorStop(0, "#d9f99d");
      g.addColorStop(0.5, "#c8ff00");
      g.addColorStop(1, "#a3e635");
    } else {
      g.addColorStop(0, "#f8fafc");
      g.addColorStop(0.85, "#e2e8f0");
      g.addColorStop(1, "#cbd5e1");
    }
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.roundRect(x, top + pressY, s.keyWidth, natH - pressY, [2, 2, 5, 5]);
    ctx.fill();
    ctx.strokeStyle = "rgba(15, 23, 42, 0.55)";
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  // Pass 2: 24 Ebony Accidental Keys
  for (const s of plan.accidentalStrings) {
    const st = states[s.index];
    const x = s.keyX - s.keyWidth / 2;
    const pressY = st.keyDown * 6;
    const g = ctx.createLinearGradient(x, top, x, top + accH);
    if (st.keyDown > 0.08) {
      g.addColorStop(0, "#fde047");
      g.addColorStop(1, "#c8ff00");
    } else {
      g.addColorStop(0, "#1e293b");
      g.addColorStop(0.85, "#0f172a");
      g.addColorStop(1, "#020617");
    }
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.roundRect(x, top + pressY, s.keyWidth, accH - pressY, [1, 1, 4, 4]);
    ctx.fill();
    ctx.strokeStyle = st.keyDown > 0.08 ? "#ffffff" : "rgba(148, 163, 184, 0.28)";
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  ctx.restore();
}

export function createPianoPainter(scene: MidiSceneData, label: string): MidiPainter {
  const plan = buildPianoPlan(scene.notes);
  const accents = buildAccents(scene.notes);

  return (ctx, frame) => {
    const t = pieceTime(scene, frame);
    const pulse = accentPulse(accents, t, 0.24);
    const states = plan.strings.map((_, idx) => pianoKeyStateAt(plan.byString[idx], t));
    let totalEnergy = 0;
    for (const st of states) totalEnergy += st.vibration;

    // Warm dark concert-hall backdrop
    const bg = ctx.createLinearGradient(0, 0, 0, scene.height);
    bg.addColorStop(0, "#0b0c12");
    bg.addColorStop(0.5, "#07080d");
    bg.addColorStop(1, "#040508");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, scene.width, scene.height);

    // Subtle golden hall backlight behind the harp
    drawSoft(ctx, 540, 880, 680, 40, 0.07 + Math.min(0.08, pulse * 0.06));

    // Subtle kinetic camera kick on strong ragtime chords (< 2% safe framing standard)
    const kick = cameraKick(accents, t);
    ctx.save();
    ctx.translate(540 + kick.dx * 0.4, 940 + kick.dy * 0.4);
    ctx.rotate(kick.rotation * 0.3);
    ctx.scale(1 + kick.zoom * 0.48, 1 + kick.zoom * 0.48);
    ctx.translate(-540, -940);

    drawGrandPianoCaseAndHarp(ctx, plan, totalEnergy, pulse);
    drawStringsAndDampers(ctx, plan, states, t);
    drawCutawayHammerAction(ctx, plan, states);
    drawConcertKeyboard(ctx, plan, states);

    ctx.restore();

    // Top HUD strip inside stage (y = 290..366) — centred cleanly between title and harp
    const strikes = hammerCountAt(plan, t);
    const total = plan.events.length;
    const progress = pianoProgressAt(t, scene.endSec);
    const section = entertainerSectionLabelAt(t, scene.endSec);

    ctx.save();
    ctx.fillStyle = "rgba(10, 13, 20, 0.84)";
    ctx.strokeStyle = "rgba(217, 178, 95, 0.32)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(PIANO_STAGE.caseLeft, PIANO_STAGE.top + 8, PIANO_STAGE.caseRight - PIANO_STAGE.caseLeft, 58, 12);
    ctx.fill();
    ctx.stroke();

    ctx.textBaseline = "middle";
    const hudMidY = PIANO_STAGE.top + 37;
    ctx.textAlign = "left";
    ctx.font = '700 22px ui-monospace, "JetBrains Mono", monospace';
    ctx.fillStyle = "#e2e8f0";
    ctx.fillText(`HAMMERS ${String(strikes).padStart(3, "0")} / ${total}`, PIANO_STAGE.caseLeft + 24, hudMidY);

    drawProgressRing(ctx, 540, hudMidY, 17, progress);

    ctx.textAlign = "right";
    ctx.font = '700 21px ui-monospace, "JetBrains Mono", monospace';
    ctx.fillStyle = "#fde68a";
    ctx.fillText(section, PIANO_STAGE.caseRight - 24, hudMidY);
    ctx.restore();

    // Framing-standard scene title (centred on x = 540, well below top OyrenBrandLayer)
    drawSceneTitle(ctx, { ...scene, title: PIANO_DISPLAY_TITLE }, label, frame);
    drawVignette(ctx, scene.width, scene.height, 0.34);
  };
}
