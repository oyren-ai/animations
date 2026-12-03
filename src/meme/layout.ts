import { OYREN_BRAND } from "../brand/OyrenBrand.tsx";
import { theme } from "../theme.ts";
import {
  getMemeSafeZone,
  MEME_FONT_FAMILY,
  MEME_LABEL_FONT_FAMILY,
  MEME_SHAPES,
  type MemeCaption,
  type MemeCorner,
  type MemeLabel,
  type MemeLabelTheme,
  type MemeSafeZone,
  type MemeShape,
  type MemeTextStyle,
} from "./types.ts";

export interface MemeBox {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

export type TextWidthMeasurer = (text: string, fontSize: number, fontFamily: string, weight: number) => number;

/** Deterministic fallback width estimator used in Node unit tests without a browser DOM. */
export function estimateTextWidth(
  text: string,
  fontSize: number,
  fontFamily: string,
  _weight: number,
): number {
  const isCondensed = fontFamily.toLowerCase().includes("anton");
  const baseFactor = isCondensed ? 0.48 : 0.56;
  let units = 0;
  for (const ch of text) {
    if (ch === " ") units += 0.42;
    else if ("ilI1!.,:;'|".includes(ch)) units += 0.48;
    else if ("mwMW@#%&".includes(ch)) units += 1.32;
    else if (ch >= "A" && ch <= "Z") units += 1.08;
    else units += 1.0;
  }
  return units * fontSize * baseFactor;
}

export function createCanvasWidthMeasurer(ctx: CanvasRenderingContext2D): TextWidthMeasurer {
  return (text, fontSize, fontFamily, weight) => {
    ctx.font = `${weight} ${fontSize}px ${JSON.stringify(fontFamily)}, sans-serif`;
    return ctx.measureText(text).width;
  };
}

export function isBoxWithinSafeZone(box: MemeBox, safe: MemeSafeZone, tol = 0.5): boolean {
  return (
    Number.isFinite(box.left) &&
    Number.isFinite(box.top) &&
    Number.isFinite(box.right) &&
    Number.isFinite(box.bottom) &&
    box.right >= box.left &&
    box.bottom >= box.top &&
    box.left >= safe.left - tol &&
    box.top >= safe.top - tol &&
    box.right <= safe.right + tol &&
    box.bottom <= safe.bottom + tol
  );
}

export function assertMemeSafeBox(box: MemeBox, safe: MemeSafeZone, label: string): void {
  if (!isBoxWithinSafeZone(box, safe)) {
    throw new RangeError(
      `Meme element ${JSON.stringify(label)} overflows safe zone ${JSON.stringify(safe)}: ${JSON.stringify(box)}`,
    );
  }
}

export function boxesOverlap(a: MemeBox, b: MemeBox, pad = 0): boolean {
  return !(
    a.right + pad <= b.left ||
    b.right + pad <= a.left ||
    a.bottom + pad <= b.top ||
    b.bottom + pad <= a.top
  );
}

function wrapParagraph(
  paragraph: string,
  maxWidth: number,
  fontSize: number,
  fontFamily: string,
  weight: number,
  measure: TextWidthMeasurer,
): string[] {
  const words = paragraph.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [""];

  const lineW = (s: string) => measure(s, fontSize, fontFamily, weight);
  const full = words.join(" ");
  if (lineW(full) <= maxWidth) return [full];

  // Prefer balanced two-line split when the text fits cleanly in two lines
  if (words.length >= 2) {
    let best: { diff: number; lines: [string, string] } | null = null;
    for (let i = 1; i < words.length; i++) {
      const a = words.slice(0, i).join(" ");
      const b = words.slice(i).join(" ");
      const wa = lineW(a);
      const wb = lineW(b);
      if (wa <= maxWidth && wb <= maxWidth) {
        const diff = Math.abs(wa - wb);
        if (!best || diff < best.diff) {
          best = { diff, lines: [a, b] };
        }
      }
    }
    if (best) return best.lines;
  }

  // Greedy word wrapping with character break for oversized single tokens
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    const cand = current ? `${current} ${word}` : word;
    if (lineW(cand) <= maxWidth) {
      current = cand;
      continue;
    }
    if (current) {
      lines.push(current);
      current = "";
    }
    if (lineW(word) <= maxWidth) {
      current = word;
    } else {
      let chunk = "";
      for (const ch of word) {
        if (chunk && lineW(chunk + ch) > maxWidth) {
          lines.push(chunk);
          chunk = ch;
        } else {
          chunk += ch;
        }
      }
      current = chunk;
    }
  }
  if (current) lines.push(current);
  return lines;
}

export function wrapMemeText(
  text: string,
  maxWidth: number,
  fontSize: number,
  fontFamily: string,
  weight: number,
  measure: TextWidthMeasurer,
): string[] {
  const paragraphs = text.replace(/\\n/g, "\n").split(/\r?\n/);
  const out: string[] = [];
  for (const para of paragraphs) {
    const trimmed = para.trim();
    if (!trimmed) continue;
    out.push(...wrapParagraph(trimmed, maxWidth, fontSize, fontFamily, weight, measure));
  }
  return out.length > 0 ? out : [text.trim()];
}

export interface FittedTextBlock {
  readonly text: string;
  readonly fontFamily: string;
  readonly fontWeight: number;
  readonly fontSize: number;
  readonly strokeWidth: number;
  readonly lines: readonly string[];
  readonly lineWidths: readonly number[];
  readonly lineHeight: number;
  readonly padX: number;
  readonly padY: number;
  readonly shadowDy: number;
  readonly width: number;
  readonly height: number;
}

export function fitMemeTextBlock(opts: {
  text: string;
  fontFamily: string;
  fontWeight: number;
  style: MemeTextStyle;
  maxWidth: number;
  maxHeight: number;
  maxSize: number;
  minSize: number;
  maxLines?: number;
  measure?: TextWidthMeasurer;
}): FittedTextBlock {
  const measure = opts.measure ?? estimateTextWidth;
  const maxLines = opts.maxLines ?? 3;

  const evaluate = (size: number): FittedTextBlock => {
    const strokeWidth = opts.style === "outline" ? Math.max(5, Math.round(size * 0.14)) : 0;
    const padX = opts.style === "outline" ? Math.ceil(strokeWidth * 0.65) : Math.max(20, Math.round(size * 0.44));
    const padY = opts.style === "outline" ? Math.ceil(strokeWidth * 0.55) : Math.max(14, Math.round(size * 0.28));
    const shadowDy = opts.style === "outline" ? Math.max(3, Math.round(size * 0.06)) : 0;
    const innerMaxW = Math.max(40, opts.maxWidth - padX * 2);
    const lines = wrapMemeText(opts.text, innerMaxW, size, opts.fontFamily, opts.fontWeight, measure);
    const lineWidths = lines.map((line) => measure(line, size, opts.fontFamily, opts.fontWeight));
    const contentW = Math.max(0, ...lineWidths);
    const lineHeight = Math.round(size * 1.16);
    const contentH = lines.length * lineHeight;
    return {
      text: opts.text,
      fontFamily: opts.fontFamily,
      fontWeight: opts.fontWeight,
      fontSize: size,
      strokeWidth,
      lines,
      lineWidths,
      lineHeight,
      padX,
      padY,
      shadowDy,
      width: Math.min(opts.maxWidth, Math.ceil(contentW + padX * 2)),
      height: Math.ceil(contentH + padY * 2 + shadowDy),
    };
  };

  let fallback: FittedTextBlock | null = null;
  for (let size = opts.maxSize; size >= opts.minSize; size -= 2) {
    const block = evaluate(size);
    fallback = block;
    if (
      block.width <= opts.maxWidth &&
      block.height <= opts.maxHeight &&
      block.lines.length <= maxLines
    ) {
      return block;
    }
  }

  // Relax maxLines while strictly fitting inside maxWidth x maxHeight
  for (let size = opts.maxSize; size >= Math.max(16, opts.minSize - 10); size -= 2) {
    const block = evaluate(size);
    fallback = block;
    if (block.width <= opts.maxWidth && block.height <= opts.maxHeight) {
      return block;
    }
  }

  return fallback ?? evaluate(opts.minSize);
}

export interface PlacedTextBlock {
  readonly kind: "top" | "bottom" | "caption" | "label";
  readonly style: MemeTextStyle;
  readonly block: FittedTextBlock;
  readonly box: MemeBox;
  readonly theme?: MemeLabelTheme;
  /** Optional anchor pointer when a label box shifted clear of its target point. */
  readonly pointer?: { readonly fromX: number; readonly fromY: number; readonly toX: number; readonly toY: number };
}

export interface WatermarkPlacement {
  readonly box: MemeBox;
  readonly fontSize: number;
  readonly corner: MemeCorner;
  readonly text: string;
}

export interface MemeLayout {
  readonly shape: MemeShape;
  readonly width: number;
  readonly height: number;
  readonly safeZone: MemeSafeZone;
  readonly items: readonly PlacedTextBlock[];
  readonly watermark: WatermarkPlacement | null;
  readonly allFit: boolean;
}

export function activeCaptionsAtSec(
  captions: readonly MemeCaption[] | undefined,
  sec: number,
): MemeCaption[] {
  if (!captions || captions.length === 0) return [];
  return captions.filter((c) => sec >= c.startSec && sec < c.endSec);
}

export function activeLabelsAtSec(
  labels: readonly MemeLabel[] | undefined,
  sec: number,
): MemeLabel[] {
  if (!labels || labels.length === 0) return [];
  return labels.filter((l) => {
    if (l.startSec === undefined || l.endSec === undefined) return true;
    return sec >= l.startSec && sec < l.endSec;
  });
}

export function computeWatermarkPlacement(
  shape: MemeShape,
  safe: MemeSafeZone,
  corner: MemeCorner,
  measure: TextWidthMeasurer = estimateTextWidth,
): WatermarkPlacement {
  const { width, height } = MEME_SHAPES[shape];
  const shortEdge = Math.min(width, height);
  const fontSize = Math.max(22, Math.round(shortEdge * 0.024));
  const text = OYREN_BRAND.url;
  const textW = measure(text, fontSize, MEME_LABEL_FONT_FAMILY, 700);
  const dotSpace = Math.round(fontSize * 0.85);
  const padX = Math.max(16, Math.round(fontSize * 0.65));
  const padY = Math.max(9, Math.round(fontSize * 0.34));
  const totalW = Math.ceil(textW + dotSpace + padX * 2);
  const totalH = Math.ceil(fontSize * 1.15 + padY * 2);

  let left: number;
  let top: number;
  if (corner === "tl") {
    left = safe.left;
    top = safe.top;
  } else if (corner === "tr") {
    left = safe.right - totalW;
    top = safe.top;
  } else if (corner === "bl") {
    left = safe.left;
    top = safe.bottom - totalH;
  } else {
    left = safe.right - totalW;
    top = safe.bottom - totalH;
  }

  return {
    box: { left, top, right: left + totalW, bottom: top + totalH },
    fontSize,
    corner,
    text,
  };
}

export function computeMemeLayout(opts: {
  shape: MemeShape;
  top?: string;
  bottom?: string;
  captions?: readonly MemeCaption[];
  labels?: readonly MemeLabel[];
  style?: MemeTextStyle;
  captionStyle?: MemeTextStyle;
  uppercase?: boolean;
  watermark?: boolean;
  watermarkCorner?: MemeCorner;
  timeSec?: number;
  measure?: TextWidthMeasurer;
}): MemeLayout {
  const { width, height } = MEME_SHAPES[opts.shape];
  const safe = getMemeSafeZone(opts.shape);
  const safeW = safe.right - safe.left;
  const safeH = safe.bottom - safe.top;
  const measure = opts.measure ?? estimateTextWidth;
  const style = opts.style ?? "outline";
  const captionStyle = opts.captionStyle ?? "box";
  const corner = opts.watermarkCorner ?? "br";
  const timeSec = opts.timeSec ?? 0;
  const formatText = (s: string) => (opts.uppercase ? s.toUpperCase() : s);

  const watermark = opts.watermark ? computeWatermarkPlacement(opts.shape, safe, corner, measure) : null;
  const wmTopReserve =
    watermark && (corner === "tl" || corner === "tr") ? watermark.box.bottom - safe.top + 18 : 0;
  const wmBotReserve =
    watermark && (corner === "bl" || corner === "br") ? safe.bottom - watermark.box.top + 18 : 0;

  const maxMainSize = opts.shape === "vertical" ? 86 : opts.shape === "wide" ? 82 : 76;
  const minMainSize = 34;
  const maxMainH = Math.floor((safeH - wmTopReserve - wmBotReserve) * 0.34);

  const items: PlacedTextBlock[] = [];
  const occupied: MemeBox[] = watermark ? [watermark.box] : [];

  if (opts.top && opts.top.trim().length > 0) {
    const block = fitMemeTextBlock({
      text: formatText(opts.top.trim()),
      fontFamily: MEME_FONT_FAMILY,
      fontWeight: 400,
      style,
      maxWidth: safeW,
      maxHeight: maxMainH,
      maxSize: maxMainSize,
      minSize: minMainSize,
      maxLines: 3,
      measure,
    });
    const left = safe.left + Math.round((safeW - block.width) / 2);
    const top = safe.top + wmTopReserve;
    const box: MemeBox = { left, top, right: left + block.width, bottom: top + block.height };
    items.push({ kind: "top", style, block, box });
    occupied.push(box);
  }

  if (opts.bottom && opts.bottom.trim().length > 0) {
    const block = fitMemeTextBlock({
      text: formatText(opts.bottom.trim()),
      fontFamily: MEME_FONT_FAMILY,
      fontWeight: 400,
      style,
      maxWidth: safeW,
      maxHeight: maxMainH,
      maxSize: maxMainSize,
      minSize: minMainSize,
      maxLines: 3,
      measure,
    });
    const left = safe.left + Math.round((safeW - block.width) / 2);
    const top = safe.bottom - wmBotReserve - block.height;
    const box: MemeBox = { left, top, right: left + block.width, bottom: top + block.height };
    items.push({ kind: "bottom", style, block, box });
    occupied.push(box);
  }

  // Active timed captions
  const activeCaps = activeCaptionsAtSec(opts.captions, timeSec);
  const maxCapSize = opts.shape === "vertical" ? 66 : opts.shape === "wide" ? 64 : 60;
  for (const cap of activeCaps) {
    const block = fitMemeTextBlock({
      text: formatText(cap.text.trim()),
      fontFamily: captionStyle === "box" ? MEME_LABEL_FONT_FAMILY : MEME_FONT_FAMILY,
      fontWeight: captionStyle === "box" ? 800 : 400,
      style: captionStyle,
      maxWidth: Math.floor(safeW * 0.96),
      maxHeight: Math.floor(safeH * 0.28),
      maxSize: maxCapSize,
      minSize: 28,
      maxLines: 3,
      measure,
    });
    const left = safe.left + Math.round((safeW - block.width) / 2);
    const pos = cap.position ?? "bottom";
    let top: number;
    if (pos === "top") {
      top = safe.top + wmTopReserve;
    } else if (pos === "center") {
      top = safe.top + Math.round((safeH - block.height) / 2);
    } else {
      top = safe.bottom - wmBotReserve - block.height;
    }
    top = Math.max(safe.top, Math.min(safe.bottom - block.height, top));
    let box: MemeBox = { left, top, right: left + block.width, bottom: top + block.height };

    for (let step = 0; step < 8; step++) {
      const hit = occupied.find((occ) => boxesOverlap(box, occ, 10));
      if (!hit) break;
      const above = hit.top - 12 - block.height;
      const below = hit.bottom + 12;
      if (pos === "top" && below + block.height <= safe.bottom) {
        top = below;
      } else if (above >= safe.top) {
        top = above;
      } else if (below + block.height <= safe.bottom) {
        top = below;
      } else {
        break;
      }
      box = { left, top, right: left + block.width, bottom: top + block.height };
    }

    items.push({ kind: "caption", style: captionStyle, block, box });
    occupied.push(box);
  }

  // Active object labels ("label on an object" boxes)
  const activeLbls = activeLabelsAtSec(opts.labels, timeSec);
  const shortEdge = Math.min(width, height);
  const maxLabelSize = Math.max(34, Math.round(shortEdge * 0.039));
  for (const lbl of activeLbls) {
    const targetX = lbl.x >= 0 && lbl.x <= 1 ? Math.round(lbl.x * width) : Math.round(lbl.x);
    const targetY = lbl.y >= 0 && lbl.y <= 1 ? Math.round(lbl.y * height) : Math.round(lbl.y);
    const maxW = Math.max(240, Math.min(safeW, Math.round(safeW * (lbl.maxWidthFrac ?? 0.42))));
    const block = fitMemeTextBlock({
      text: formatText(lbl.text.trim()),
      fontFamily: MEME_LABEL_FONT_FAMILY,
      fontWeight: 800,
      style: "box",
      maxWidth: maxW,
      maxHeight: Math.floor(safeH * 0.24),
      maxSize: maxLabelSize,
      minSize: 22,
      maxLines: 3,
      measure,
    });

    let left = Math.round(targetX - block.width / 2);
    let top = Math.round(targetY - block.height / 2);
    left = Math.max(safe.left, Math.min(safe.right - block.width, left));
    top = Math.max(safe.top, Math.min(safe.bottom - block.height, top));
    let box: MemeBox = { left, top, right: left + block.width, bottom: top + block.height };

    for (let step = 0; step < 12; step++) {
      const hit = occupied.find((occ) => boxesOverlap(box, occ, 10));
      if (!hit) break;
      const below = hit.bottom + 12;
      const above = hit.top - 12 - block.height;
      if (below + block.height <= safe.bottom) {
        top = below;
      } else if (above >= safe.top) {
        top = above;
      } else {
        break;
      }
      box = { left, top, right: left + block.width, bottom: top + block.height };
    }

    let pointer: PlacedTextBlock["pointer"];
    const insideBox =
      targetX >= box.left && targetX <= box.right && targetY >= box.top && targetY <= box.bottom;
    if (!insideBox) {
      pointer = {
        fromX: Math.max(box.left + 16, Math.min(box.right - 16, targetX)),
        fromY: Math.max(box.top + 16, Math.min(box.bottom - 16, targetY)),
        toX: Math.max(12, Math.min(width - 12, targetX)),
        toY: Math.max(12, Math.min(height - 12, targetY)),
      };
    }

    items.push({
      kind: "label",
      style: "box",
      block,
      box,
      theme: lbl.theme ?? "dark",
      pointer,
    });
    occupied.push(box);
  }

  let allFit = true;
  for (const item of items) {
    if (!isBoxWithinSafeZone(item.box, safe)) allFit = false;
  }
  if (watermark && !isBoxWithinSafeZone(watermark.box, safe)) {
    allFit = false;
  }
  for (let i = 0; i < occupied.length; i++) {
    for (let j = i + 1; j < occupied.length; j++) {
      if (boxesOverlap(occupied[i]!, occupied[j]!, 0)) {
        allFit = false;
      }
    }
  }

  return { shape: opts.shape, width, height, safeZone: safe, items, watermark, allFit };
}

/** Paint all placed meme text blocks onto a transparent Canvas 2D overlay. */
export function paintMemeOverlay(ctx: CanvasRenderingContext2D, layout: MemeLayout): void {
  ctx.clearRect(0, 0, layout.width, layout.height);

  for (const item of layout.items) {
    const { block, box, style } = item;

    if (item.pointer) {
      const { fromX, fromY, toX, toY } = item.pointer;
      ctx.save();
      ctx.lineCap = "round";
      ctx.strokeStyle = "rgba(8, 13, 18, 0.92)";
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(fromX, fromY);
      ctx.lineTo(toX, toY);
      ctx.stroke();

      ctx.strokeStyle = OYREN_BRAND.lime;
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(fromX, fromY);
      ctx.lineTo(toX, toY);
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(toX, toY, 8, 0, Math.PI * 2);
      ctx.fillStyle = OYREN_BRAND.lime;
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = OYREN_BRAND.ink;
      ctx.stroke();
      ctx.restore();
    }

    if (style === "box") {
      const isLight = item.kind === "label" && item.theme === "light";
      const radius = Math.max(14, Math.round(block.fontSize * 0.28));
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(box.left, box.top, box.right - box.left, box.bottom - box.top, radius);
      ctx.fillStyle = isLight ? "rgba(248, 250, 252, 0.94)" : "rgba(8, 13, 18, 0.88)";
      ctx.fill();
      ctx.lineWidth = item.kind === "label" ? 2.5 : 2;
      ctx.strokeStyle = isLight
        ? "rgba(8, 13, 18, 0.88)"
        : item.kind === "label"
          ? "rgba(200, 255, 0, 0.72)"
          : "rgba(241, 245, 249, 0.26)";
      ctx.stroke();
      ctx.restore();
    }

    ctx.save();
    ctx.font = `${block.fontWeight} ${block.fontSize}px ${JSON.stringify(block.fontFamily)}, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const centerX = (box.left + box.right) / 2;
    const isLightText = !(item.kind === "label" && item.theme === "light");
    const fillCol = isLightText ? OYREN_BRAND.white : OYREN_BRAND.ink;

    for (let i = 0; i < block.lines.length; i++) {
      const line = block.lines[i]!;
      const cy = box.top + block.padY + i * block.lineHeight + block.lineHeight / 2;

      if (style === "outline") {
        ctx.lineJoin = "round";
        ctx.miterLimit = 2;
        ctx.lineWidth = block.strokeWidth;
        // Soft dark drop shadow beneath stroke for crisp phone legibility
        ctx.strokeStyle = "rgba(0, 0, 0, 0.65)";
        ctx.fillStyle = "rgba(0, 0, 0, 0.65)";
        ctx.strokeText(line, centerX, cy + block.shadowDy);
        ctx.fillText(line, centerX, cy + block.shadowDy);
        // Classic thick black outline + crisp white fill
        ctx.strokeStyle = "#000000";
        ctx.fillStyle = fillCol;
        ctx.strokeText(line, centerX, cy);
        ctx.fillText(line, centerX, cy);
      } else {
        ctx.fillStyle = fillCol;
        ctx.fillText(line, centerX, cy);
      }
    }
    ctx.restore();
  }
}

/** Background color helper for padded canvases. */
export function resolvePadColor(padColor?: string): string {
  return padColor && padColor.trim().length > 0 ? padColor.trim() : theme.colors.background;
}
