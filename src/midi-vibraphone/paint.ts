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
  buildVibePlan,
  malletPoseAt,
  preludeSectionLabelAt,
  VIBE_MOTOR_HZ,
  VIBE_STAGE,
  vibeBarStateAt,
  vibeStrikeCountAt,
  type VibeBar,
  type VibeBarState,
  type VibePlan,
} from "./sim.ts";

export const VIBRAPHONE_DISPLAY_TITLE = "Prelude in C Major";

const MALLET_COLORS = ["#38bdf8", "#fbbf24", "#c8ff00", "#f8fafc"] as const;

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
    ctx.strokeStyle = progress > 0.55 ? "#c8ff00" : "#38bdf8";
    ctx.lineWidth = 6;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.arc(cx, cy, radius, start, end);
    ctx.stroke();

    const tipX = cx + Math.cos(end) * radius;
    const tipY = cy + Math.sin(end) * radius;
    ctx.globalCompositeOperation = "lighter";
    drawGlow(ctx, tipX, tipY, 22, progress > 0.55 ? 74 : 196, 0.72);
    ctx.globalCompositeOperation = "source-over";
  }

  ctx.fillStyle = "#e0f2fe";
  ctx.beginPath();
  ctx.arc(cx, cy, 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawResonatorsAndMotor(
  ctx: CanvasRenderingContext2D,
  plan: VibePlan,
  states: readonly VibeBarState[],
  t: number,
) {
  const { frameLeft: L, frameRight: R, fanRailY, resTop } = VIBE_STAGE;

  ctx.save();

  // Horizontal motorized pulsator drive shaft running across all resonator mouths
  ctx.fillStyle = "#475569";
  ctx.fillRect(L + 10, fanRailY - 3, R - L - 20, 6);

  // Left-side electric vibraphone motor housing with spinning pulley indicator
  const motorX = L + 22;
  ctx.fillStyle = "#0f172a";
  ctx.strokeStyle = "#38bdf8";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(L + 4, fanRailY - 18, 36, 36, 8);
  ctx.fill();
  ctx.stroke();
  const motorAngle = t * VIBE_MOTOR_HZ * Math.PI * 2;
  ctx.strokeStyle = "#c8ff00";
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(motorX - Math.cos(motorAngle) * 10, fanRailY - Math.sin(motorAngle) * 10);
  ctx.lineTo(motorX + Math.cos(motorAngle) * 10, fanRailY + Math.sin(motorAngle) * 10);
  ctx.stroke();

  // Draw all 39 graduated metallic resonator tubes + visible spinning butterfly pulsator discs!
  // Accidental (back) pipes first, then natural (front) pipes on top for clean 3D depth
  const ordered = [...plan.accidentalBars, ...plan.naturalBars];
  for (const bar of ordered) {
    const st = states[bar.index];
    const pipeW = bar.accidental ? bar.width * 0.62 : bar.width * 0.74;
    const topY = resTop + (bar.accidental ? -12 : 0);
    const botY = bar.resBottomY - (bar.accidental ? 34 : 0);
    const h = Math.max(40, botY - topY);

    // Brushed champagne-gold / pewter tubular resonator body
    const g = ctx.createLinearGradient(bar.cx - pipeW / 2, 0, bar.cx + pipeW / 2, 0);
    if (bar.accidental) {
      g.addColorStop(0, "#1e293b");
      g.addColorStop(0.45, "#475569");
      g.addColorStop(1, "#0f172a");
    } else {
      g.addColorStop(0, "#5c441e");
      g.addColorStop(0.35, "#c59b49");
      g.addColorStop(0.65, "#9a742e");
      g.addColorStop(1, "#3d2c10");
    }
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.roundRect(bar.cx - pipeW / 2, topY, pipeW, h, [4, 4, pipeW * 0.45, pipeW * 0.45]);
    ctx.fill();

    // Shimmering tremolo light glow down the pipe when sounding!
    if (st.tremoloGlow > 0.04) {
      const glowGrad = ctx.createLinearGradient(0, topY, 0, botY);
      glowGrad.addColorStop(0, hsla(bar.hue, 96, 72, st.tremoloGlow * 0.85));
      glowGrad.addColorStop(0.65, hsla(bar.hue, 90, 56, st.tremoloGlow * 0.34));
      glowGrad.addColorStop(1, hsla(bar.hue, 90, 50, 0.04));
      ctx.fillStyle = glowGrad;
      ctx.beginPath();
      ctx.roundRect(bar.cx - pipeW / 2, topY, pipeW, h, [4, 4, pipeW * 0.45, pipeW * 0.45]);
      ctx.fill();
    }

    // Visible circular resonator aperture & spinning butterfly pulsator disc!
    const discPhase = t * VIBE_MOTOR_HZ * Math.PI * 2 + bar.index * 0.08;
    const discScaleY = Math.max(0.14, Math.abs(Math.cos(discPhase)));
    const discR = pipeW * 0.42;
    const discY = fanRailY;
    ctx.fillStyle = "#04080e";
    ctx.beginPath();
    ctx.arc(bar.cx, discY, discR + 1.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = st.tremoloGlow > 0.12 ? hsla(bar.hue, 96, 76, 0.92) : "#cbd5e1";
    ctx.beginPath();
    ctx.ellipse(bar.cx, discY, discR, discR * discScaleY, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

function drawAlloyToneBars(
  ctx: CanvasRenderingContext2D,
  plan: VibePlan,
  states: readonly VibeBarState[],
) {
  const drawTier = (bars: readonly VibeBar[]) => {
    for (const bar of bars) {
      const st = states[bar.index];
      const dropY = st.recoil * 6;
      const x = bar.cx - bar.width / 2;
      const y = bar.topY + dropY;
      const h = bar.bottomY - bar.topY;

      // Crisp drop shadow beneath suspended alloy bar
      ctx.fillStyle = "rgba(0, 0, 0, 0.5)";
      ctx.beginPath();
      ctx.roundRect(x + 2, y + 5, bar.width, h, 7);
      ctx.fill();

      // Brushed anodized aluminum-gold alloy bar body
      const grad = ctx.createLinearGradient(x, y, x + bar.width, y + h);
      if (st.glow > 0.08) {
        grad.addColorStop(0, hsla(bar.hue, 96, lerp(64, 86, st.glow), 1));
        grad.addColorStop(0.55, hsla(bar.hue, 88, lerp(48, 68, st.glow), 1));
        grad.addColorStop(1, hsla(bar.hue, 80, 38, 1));
      } else if (bar.accidental) {
        grad.addColorStop(0, "#cbd5e1");
        grad.addColorStop(0.5, "#94a3b8");
        grad.addColorStop(1, "#64748b");
      } else {
        grad.addColorStop(0, "#f5d78e");
        grad.addColorStop(0.5, "#d4a84e");
        grad.addColorStop(1, "#9a732b");
      }
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.roundRect(x, y, bar.width, h, 7);
      ctx.fill();

      ctx.strokeStyle = st.glow > 0.15 ? "#ffffff" : "rgba(15, 23, 42, 0.72)";
      ctx.lineWidth = st.glow > 0.15 ? 2 : 1.2;
      ctx.stroke();

      // Dual acoustic suspension cord grommets
      ctx.fillStyle = "#0f172a";
      ctx.beginPath();
      ctx.arc(bar.cx, y + h * 0.22, 2.4, 0, Math.PI * 2);
      ctx.arc(bar.cx, y + h * 0.78, 2.4, 0, Math.PI * 2);
      ctx.fill();

      // Crisp pitch stamp on natural bars
      if (!bar.accidental) {
        ctx.fillStyle = st.glow > 0.25 ? "#03080a" : "rgba(15, 23, 42, 0.78)";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.font = '800 13px ui-monospace, "JetBrains Mono", monospace';
        ctx.fillText(bar.label, bar.cx, y + h - 18);
      }

      // Luminous strike burst right at the mallet strike point!
      if (st.strikeFlash > 0.04) {
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        drawGlow(ctx, bar.cx, bar.strikeY + dropY, 26 + st.strikeFlash * 32, bar.hue, st.strikeFlash * 0.85);
        ctx.restore();
      }
    }
  };

  drawTier(plan.accidentalBars);
  drawTier(plan.naturalBars);
}

function drawYarnMallets(
  ctx: CanvasRenderingContext2D,
  plan: VibePlan,
  t: number,
) {
  const anchorXs = [220, 410, 670, 860];
  const anchorY = VIBE_STAGE.lowerBarBottom + 135;

  ctx.save();
  for (let m = 0; m < 4; m++) {
    const pose = malletPoseAt(plan, m, t);
    const col = MALLET_COLORS[m];
    const headX = pose.x;
    const headY = pose.y - pose.lift * 26;
    const headR = 13.5 + pose.lift * 2.5;

    // Soft cast shadow on tone bar
    ctx.fillStyle = "rgba(0, 0, 0, 0.38)";
    ctx.beginPath();
    ctx.ellipse(pose.x + pose.lift * 6, pose.y + 8, headR * 0.9, headR * 0.55, 0, 0, Math.PI * 2);
    ctx.fill();

    // Slender rattan mallet shaft
    ctx.strokeStyle = "#e2c799";
    ctx.lineWidth = 4.2;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(anchorXs[m], anchorY);
    ctx.lineTo(headX, headY);
    ctx.stroke();

    // Cord-wrapped yarn mallet head
    ctx.beginPath();
    ctx.arc(headX, headY, headR + 2.2, 0, Math.PI * 2);
    ctx.fillStyle = "#04080e";
    ctx.fill();

    ctx.beginPath();
    ctx.arc(headX, headY, headR, 0, Math.PI * 2);
    ctx.fillStyle = pose.hitting > 0.2 ? "#ffffff" : col;
    ctx.fill();

    // Yarn-wrap highlight arcs
    ctx.strokeStyle = "rgba(255, 255, 255, 0.45)";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(headX - 3, headY - 3, headR * 0.48, -Math.PI * 0.8, 0.2);
    ctx.stroke();
  }
  ctx.restore();
}

function drawSustainPedalBar(ctx: CanvasRenderingContext2D, t: number, endSec: number) {
  const { pedalTop, pedalBottom } = VIBE_STAGE;
  const cx = 540;
  // Pedal sustains through each bar's 4-beat harmony (96 BPM) and briefly clears right at every barline
  const barSec = (4 / 96) * 60;
  const barPhase = t >= 0 && t <= endSec ? (t % barSec) / barSec : 1;
  const pressed = t >= 0 && t <= endSec + 1.8 && barPhase > 0.045;
  const y = pedalTop + (pressed ? 10 : 0);

  ctx.save();
  ctx.fillStyle = "rgba(10, 16, 24, 0.88)";
  ctx.strokeStyle = pressed ? "#c8ff00" : "rgba(148, 163, 184, 0.35)";
  ctx.lineWidth = pressed ? 3 : 1.5;
  ctx.beginPath();
  ctx.roundRect(cx - 295, y, 590, pedalBottom - pedalTop - 16, 14);
  ctx.fill();
  ctx.stroke();

  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = '700 20px ui-monospace, "JetBrains Mono", monospace';
  ctx.fillStyle = pressed ? "#c8ff00" : "#94a3b8";
  ctx.fillText(
    pressed ? "DAMPER PEDAL · SUSTAIN ON  ·  MOTOR 5.4 Hz" : "DAMPER PEDAL · HARMONY CLEAR",
    cx,
    y + (pedalBottom - pedalTop - 16) / 2 + 1,
  );
  ctx.restore();
}

export function createVibraphonePainter(scene: MidiSceneData, label: string): MidiPainter {
  const plan = buildVibePlan(scene.notes);
  const accents = buildAccents(scene.notes);

  return (ctx, frame) => {
    const t = pieceTime(scene, frame);
    const pulse = accentPulse(accents, t, 0.28);
    const states = plan.bars.map((_, idx) => vibeBarStateAt(plan.byBar[idx], t));
    let totalEnergy = 0;
    for (const st of states) totalEnergy += st.glow;

    // Deep midnight concert-stage backdrop
    const bg = ctx.createLinearGradient(0, 0, 0, scene.height);
    bg.addColorStop(0, "#070c14");
    bg.addColorStop(0.5, "#050911");
    bg.addColorStop(1, "#03060a");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, scene.width, scene.height);

    drawSoft(ctx, 540, 880, 720, 196, 0.06 + Math.min(0.08, totalEnergy * 0.015 + pulse * 0.04));

    const kick = cameraKick(accents, t);
    ctx.save();
    ctx.translate(540 + kick.dx * 0.35, 940 + kick.dy * 0.35);
    ctx.rotate(kick.rotation * 0.25);
    ctx.scale(1 + kick.zoom * 0.4, 1 + kick.zoom * 0.4);
    ctx.translate(-540, -940);

    // Outer metallic vibraphone frame card
    ctx.fillStyle = "rgba(8, 14, 22, 0.9)";
    ctx.strokeStyle = "rgba(56, 189, 248, 0.28)";
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.roundRect(VIBE_STAGE.frameLeft, 386, VIBE_STAGE.frameRight - VIBE_STAGE.frameLeft, VIBE_STAGE.bottom - 404, 18);
    ctx.fill();
    ctx.stroke();

    drawResonatorsAndMotor(ctx, plan, states, t);
    drawAlloyToneBars(ctx, plan, states);
    drawYarnMallets(ctx, plan, t);
    drawSustainPedalBar(ctx, t, scene.endSec);

    ctx.restore();

    // Top HUD strip (y = 290..366)
    const strikes = vibeStrikeCountAt(plan, t);
    const total = plan.events.length;
    const progress = clamp01(t / Math.max(0.1, scene.endSec));
    const section = preludeSectionLabelAt(t, scene.endSec);

    ctx.save();
    ctx.fillStyle = "rgba(8, 14, 22, 0.88)";
    ctx.strokeStyle = "rgba(56, 189, 248, 0.32)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(VIBE_STAGE.frameLeft, VIBE_STAGE.top + 8, VIBE_STAGE.frameRight - VIBE_STAGE.frameLeft, 58, 12);
    ctx.fill();
    ctx.stroke();

    ctx.textBaseline = "middle";
    const hudMidY = VIBE_STAGE.top + 37;
    ctx.textAlign = "left";
    ctx.font = '700 22px ui-monospace, "JetBrains Mono", monospace';
    ctx.fillStyle = "#e2e8f0";
    ctx.fillText(`MALLETS ${String(strikes).padStart(3, "0")} / ${total}`, VIBE_STAGE.frameLeft + 24, hudMidY);

    drawProgressRing(ctx, 540, hudMidY, 17, progress);

    ctx.textAlign = "right";
    ctx.font = '700 21px ui-monospace, "JetBrains Mono", monospace';
    ctx.fillStyle = "#7dd3fc";
    ctx.fillText(section, VIBE_STAGE.frameRight - 24, hudMidY);
    ctx.restore();

    drawSceneTitle(ctx, { ...scene, title: VIBRAPHONE_DISPLAY_TITLE }, label, frame);
    drawVignette(ctx, scene.width, scene.height, 0.36);
  };
}
