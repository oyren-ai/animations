import { CR_COLORS, CR_FONT, clamp01, drawRoundedRect, paintCodeReelBackdrop } from "../code-reels/chrome.ts";
import { BP_COLORS, drawFlatPersonAvatar, drawMatchArc, drawMiniFlatPerson, drawSparkle } from "./art.ts";
import {
  DAYS_IN_YEAR,
  HIST_MAX,
  HIST_MIN,
  MONTH_INITIALS,
  MONTH_LENGTHS,
  MONTH_STARTS,
  computeHistogramUpTo,
  computeMatchDayHeat,
  formatDayOfYear,
  formatInt,
  formatPct,
  frameViewAt,
  monthOfDay,
  pairCount,
  readRoom,
  type BirthdayTrace,
  type FrameView,
  type RoomRecord,
  type SpeedTierId,
} from "./sim.ts";

/**
 * Canvas 2D painter for BirthdayParadox10000 (1080 x 1920, 30 fps).
 * Keeps OyrenBrandLayer top band (y < 172) and bottom band (y > 1705) completely clear.
 * Every text label on screen is >= 30 px for clean phone readability.
 */
export const MIN_TEXT_PX = 30;

export const BIRTHDAY_LAYOUT = {
  width: 1080,
  height: 1920,
  centerX: 540,
  safeTop: 172,
  safeBottom: 1705,
  hookY1: 214,
  hookY2: 270,
  hookY3: 326,
  statusY: 396,
  cardLeft: 54,
  cardRight: 1026,
  cardWidth: 972,
  roomTop: 438,
  roomBottom: 946,
  calTop: 962,
  calBottom: 1180,
  histTop: 1196,
  histBottom: 1680,
} as const;

const easeOutCubic = (v: number): number => 1 - (1 - clamp01(v)) ** 3;
const easeOutBack = (v: number): number => {
  const t = clamp01(v);
  const c1 = 1.5;
  const c3 = c1 + 1;
  return 1 + c3 * (t - 1) ** 3 + c1 * (t - 1) ** 2;
};

function fitFont(
  ctx: CanvasRenderingContext2D,
  text: string,
  weight: number,
  size: number,
  maxW: number,
  minPx = MIN_TEXT_PX,
): number {
  let px = size;
  ctx.font = `${weight} ${px}px ${CR_FONT}`;
  while (px > minPx && ctx.measureText(text).width > maxW) {
    px -= 1;
    ctx.font = `${weight} ${px}px ${CR_FONT}`;
  }
  return px;
}

function paintCardShell(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  borderColor: string = BP_COLORS.cardBorder,
  radius = 24,
): void {
  ctx.save();
  drawRoundedRect(ctx, x, y, w, h, radius);
  ctx.fillStyle = BP_COLORS.cardBg;
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = borderColor;
  ctx.stroke();
  ctx.restore();
}

function paintHeader(ctx: CanvasRenderingContext2D): void {
  const cx = BIRTHDAY_LAYOUT.centerX;
  ctx.save();
  ctx.textBaseline = "middle";

  // Line 1: "how many people until"
  const line1 = "how many people until";
  fitFont(ctx, line1, 800, 50, 960);
  ctx.textAlign = "center";
  ctx.fillStyle = BP_COLORS.ink;
  ctx.fillText(line1, cx, BIRTHDAY_LAYOUT.hookY1);

  // Line 2: "two " + "share a birthday?" (electric lime highlight)
  const pre2 = "two ";
  const hi2 = "share a birthday?";
  const px2 = fitFont(ctx, pre2 + hi2, 800, 50, 960);
  ctx.font = `800 ${px2}px ${CR_FONT}`;
  const wPre2 = ctx.measureText(pre2).width;
  const wAll2 = ctx.measureText(pre2 + hi2).width;
  const x2 = cx - wAll2 / 2;
  ctx.textAlign = "left";
  ctx.fillStyle = BP_COLORS.ink;
  ctx.fillText(pre2, x2, BIRTHDAY_LAYOUT.hookY2);
  ctx.fillStyle = BP_COLORS.lime;
  ctx.fillText(hi2, x2 + wPre2, BIRTHDAY_LAYOUT.hookY2);

  // Line 3: "guess before the end."
  const line3 = "guess before the end.";
  fitFont(ctx, line3, 600, 32, 960);
  ctx.textAlign = "center";
  ctx.fillStyle = BP_COLORS.cyan;
  ctx.fillText(line3, cx, BIRTHDAY_LAYOUT.hookY3);
  ctx.restore();
}

function speedPillStyle(tier: SpeedTierId): { bg: string; border: string; ink: string } {
  switch (tier) {
    case "intro":
    case "room1":
      return { bg: "rgba(12, 24, 38, 0.94)", border: "rgba(56, 189, 248, 0.58)", ink: BP_COLORS.ink };
    case "fast":
      return { bg: BP_COLORS.cyan, border: BP_COLORS.cyan, ink: BP_COLORS.darkInk };
    case "rapid":
      return { bg: BP_COLORS.gold, border: BP_COLORS.gold, ink: "#1a1204" };
    case "turbo":
      return { bg: "#f59e0b", border: "#fde047", ink: "#1a1204" };
    case "hyper":
    case "done":
      return { bg: BP_COLORS.lime, border: BP_COLORS.lime, ink: BP_COLORS.darkInk };
  }
}

function paintStatusRow(ctx: CanvasRenderingContext2D, trace: BirthdayTrace, view: FrameView): void {
  const y = BIRTHDAY_LAYOUT.statusY;
  ctx.save();
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";

  // Left: live rooms counter
  const isAct1 = view.tier === "intro" || view.tier === "room1";
  const prefix = isAct1 ? "ROOM " : "ROOMS ";
  const countStr = isAct1 ? "1" : formatInt(view.completedRooms);
  const suffix = ` / ${formatInt(trace.totalRooms)}`;

  let x = BIRTHDAY_LAYOUT.cardLeft + 4;
  ctx.font = `700 30px ${CR_FONT}`;
  ctx.fillStyle = BP_COLORS.muted;
  ctx.fillText(prefix, x, y);
  x += ctx.measureText(prefix).width;

  ctx.font = `800 32px ${CR_FONT}`;
  ctx.fillStyle = view.isComplete ? BP_COLORS.lime : BP_COLORS.ink;
  ctx.fillText(countStr, x, y);
  x += ctx.measureText(countStr).width;

  ctx.font = `600 30px ${CR_FONT}`;
  ctx.fillStyle = BP_COLORS.muted;
  ctx.fillText(suffix, x, y);

  // Right: speed tier pill
  const style = speedPillStyle(view.tier);
  ctx.font = `800 30px ${CR_FONT}`;
  const labelW = ctx.measureText(view.speedLabel).width;
  const pillW = Math.max(210, labelW + 40);
  const pillH = 48;
  const pillX = BIRTHDAY_LAYOUT.cardRight - pillW;
  const pillY = y - pillH / 2;

  drawRoundedRect(ctx, pillX, pillY, pillW, pillH, 24);
  ctx.fillStyle = style.bg;
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = style.border;
  ctx.stroke();

  ctx.textAlign = "center";
  ctx.fillStyle = style.ink;
  ctx.fillText(view.speedLabel, pillX + pillW / 2, y + 1);
  ctx.restore();
}

/** Paint Act 1 Room #1: 4x4 grid of friendly flat people entering one by one until #6 & #16 share Apr 22. */
function paintRoom1Stage(ctx: CanvasRenderingContext2D, room: RoomRecord, view: FrameView): void {
  const { cardLeft: x, cardWidth: w, roomTop: y, roomBottom } = BIRTHDAY_LAYOUT;
  const h = roomBottom - y;
  const borderColor = view.showingMatch
    ? "rgba(200, 255, 0, 0.72)"
    : view.activeNearMiss
      ? "rgba(251, 191, 36, 0.55)"
      : BP_COLORS.cardBorder;
  paintCardShell(ctx, x, y, w, h, borderColor);

  ctx.save();
  ctx.textBaseline = "middle";

  // Card header row
  const headerY = y + 36;
  ctx.textAlign = "left";
  ctx.font = `700 30px ${CR_FONT}`;
  ctx.fillStyle = BP_COLORS.muted;
  const pLabel = "PEOPLE ";
  ctx.fillText(pLabel, x + 28, headerY);
  const pLabelW = ctx.measureText(pLabel).width;
  ctx.font = `800 34px ${CR_FONT}`;
  ctx.fillStyle = view.showingMatch ? BP_COLORS.lime : BP_COLORS.ink;
  ctx.fillText(String(view.visiblePeopleCount), x + 28 + pLabelW, headerY);

  // Right status: match callout, near-miss callout, or live pairs checked
  ctx.textAlign = "right";
  if (view.showingMatch) {
    const matchText = `MATCH! #${room.matchA + 1} & #${room.matchB + 1} · ${formatDayOfYear(room.matchDay)}`;
    fitFont(ctx, matchText, 800, 31, 640);
    ctx.fillStyle = BP_COLORS.lime;
    ctx.fillText(matchText, x + w - 28, headerY);
  } else if (view.activeNearMiss) {
    const dayA = formatDayOfYear(room.birthdays[view.activeNearMiss.a]);
    const dayB = formatDayOfYear(room.birthdays[view.activeNearMiss.b]);
    const nearText = `1 DAY OFF! ${dayA} & ${dayB}`;
    fitFont(ctx, nearText, 800, 30, 640);
    ctx.fillStyle = BP_COLORS.gold;
    ctx.fillText(nearText, x + w - 28, headerY);
  } else {
    const pairs = pairCount(view.visiblePeopleCount);
    const numStr = formatInt(pairs);
    ctx.font = `800 32px ${CR_FONT}`;
    const numW = ctx.measureText(numStr).width;
    ctx.fillStyle = pairs > 0 ? BP_COLORS.cyan : BP_COLORS.muted;
    ctx.fillText(numStr, x + w - 28, headerY);
    ctx.font = `700 30px ${CR_FONT}`;
    ctx.fillStyle = BP_COLORS.muted;
    ctx.fillText("PAIRS CHECKED  ", x + w - 28 - numW, headerY);
  }

  // Subtle divider line below card header
  ctx.fillStyle = "rgba(148, 174, 198, 0.14)";
  ctx.fillRect(x + 24, y + 62, w - 48, 1.5);

  // 4 x 4 grid of friendly flat person tiles (dynamically adapts if alternate seed has >16 people)
  const totalSlots = Math.max(16, room.peopleCount);
  const cols = totalSlots <= 16 ? 4 : totalSlots <= 25 ? 5 : 6;
  const rows = Math.ceil(totalSlots / cols);
  const gridLeft = x + 22;
  const gridTop = y + 76;
  const gridW = w - 44;
  const gridH = h - 94;
  const colGap = 12;
  const rowGap = 12;
  const tileW = (gridW - (cols - 1) * colGap) / cols;
  const tileH = (gridH - (rows - 1) * rowGap) / rows;

  let matchAx = 0;
  let matchAy = 0;
  let matchBx = 0;
  let matchBy = 0;

  const drawRoom1Tile = (i: number): void => {
    const col = i % cols;
    const row = Math.floor(i / cols);
    const tx = gridLeft + col * (tileW + colGap);
    const ty = gridTop + row * (tileH + rowGap);

    const isMatched = view.showingMatch && (i === room.matchA || i === room.matchB);
    const isFresh = !view.showingMatch && i === view.visiblePeopleCount - 1;
    const isNear =
      !view.showingMatch &&
      view.activeNearMiss !== null &&
      (i === view.activeNearMiss.a || i === view.activeNearMiss.b);

    const enterP = isFresh ? easeOutBack(view.latestArrivalProgress) : 1;
    const dimAlpha = view.showingMatch && !isMatched ? 0.38 : 1;

    const avRadius = Math.min(31, tileH * 0.34);
    const avCx = tx + avRadius + 14;
    const avCy = ty + tileH * 0.5;

    ctx.save();
    ctx.globalAlpha = dimAlpha;
    ctx.translate(tx + tileW / 2, ty + tileH / 2);
    ctx.scale(0.84 + 0.16 * enterP, 0.84 + 0.16 * enterP);
    ctx.translate(-(tx + tileW / 2), -(ty + tileH / 2));

    // Person tile surface
    drawRoundedRect(ctx, tx, ty, tileW, tileH, 16);
    ctx.fillStyle = isMatched
      ? "rgba(24, 48, 18, 0.96)"
      : isNear
        ? "rgba(54, 40, 14, 0.86)"
        : isFresh
          ? "rgba(16, 44, 68, 0.92)"
          : BP_COLORS.cardInner;
    ctx.fill();
    ctx.lineWidth = isMatched ? 3 : isFresh || isNear ? 2.2 : 1.5;
    ctx.strokeStyle = isMatched
      ? BP_COLORS.lime
      : isNear
        ? BP_COLORS.gold
        : isFresh
          ? BP_COLORS.cyan
          : "rgba(148, 174, 198, 0.22)";
    ctx.stroke();

    // Friendly flat person portrait
    drawFlatPersonAvatar(ctx, {
      cx: avCx,
      cy: avCy,
      radius: avRadius,
      styleSeed: i + 1,
      mood: isMatched ? "matched" : isNear ? "nearMiss" : isFresh ? "fresh" : "normal",
      matchProgress: view.matchProgress,
    });

    // Person index & birthday label (>= 30 px)
    const textX = tx + avRadius * 2 + 24;
    const textMaxW = tx + tileW - textX - 8;
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";

    ctx.font = `700 30px ${CR_FONT}`;
    ctx.fillStyle = isMatched ? BP_COLORS.lime : isNear ? BP_COLORS.gold : isFresh ? BP_COLORS.cyan : BP_COLORS.muted;
    ctx.fillText(`#${i + 1}`, textX, ty + tileH * 0.31);

    const bdayStr = formatDayOfYear(room.birthdays[i]);
    fitFont(ctx, bdayStr, 800, 30, Math.max(80, textMaxW), 30);
    ctx.fillStyle = isMatched ? "#ffffff" : isNear ? BP_COLORS.gold : BP_COLORS.ink;
    ctx.fillText(bdayStr, textX, ty + tileH * 0.69);

    ctx.restore();
  };

  // Pass 1: empty ghost slots + all non-matched tiles
  for (let i = 0; i < totalSlots; i++) {
    const col = i % cols;
    const row = Math.floor(i / cols);
    const tx = gridLeft + col * (tileW + colGap);
    const ty = gridTop + row * (tileH + rowGap);

    if (i >= view.visiblePeopleCount) {
      drawRoundedRect(ctx, tx, ty, tileW, tileH, 16);
      ctx.fillStyle = "rgba(15, 27, 42, 0.34)";
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = "rgba(148, 174, 198, 0.11)";
      ctx.stroke();
      continue;
    }

    const isMatched = view.showingMatch && (i === room.matchA || i === room.matchB);
    if (isMatched) {
      const cxTile = tx + tileW * 0.5;
      const cyTile = ty + tileH * 0.5;
      if (i === room.matchA) {
        matchAx = cxTile;
        matchAy = cyTile;
      } else {
        matchBx = cxTile;
        matchBy = cyTile;
      }
      continue;
    }
    drawRoom1Tile(i);
  }

  // Pass 2: glowing match ribbon arc cleanly UNDER the two highlighted tiles
  if (view.showingMatch && matchAx > 0 && matchBx > 0) {
    drawMatchArc(ctx, matchAx, matchAy, matchBx, matchBy, easeOutCubic(view.matchProgress), x + w / 2);
  }

  // Pass 3: draw the two celebrating matched tiles cleanly ON TOP so faces & dates are 100% crisp
  if (view.showingMatch) {
    if (room.matchA < view.visiblePeopleCount) drawRoom1Tile(room.matchA);
    if (room.matchB < view.visiblePeopleCount) drawRoom1Tile(room.matchB);
    const sp = clamp01(view.matchProgress);
    const twinkle = 0.72 + 0.28 * Math.sin(view.frame * 0.35);
    const avR = Math.min(31, tileH * 0.34);
    for (const idx of [room.matchA, room.matchB]) {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const tx = gridLeft + col * (tileW + colGap);
      const ty = gridTop + row * (tileH + rowGap);
      drawSparkle(ctx, tx + 10, ty + 8, 11 * sp, BP_COLORS.lime, twinkle);
      drawSparkle(ctx, tx + avR * 2 + 16, ty + 10, 9 * sp, BP_COLORS.gold, twinkle);
    }
  }

  // Intro prompt overlay when room is still empty (frames 0..23)
  if (view.visiblePeopleCount === 0) {
    const cx = x + w / 2;
    const cy = gridTop + gridH / 2;
    drawRoundedRect(ctx, cx - 310, cy - 46, 620, 92, 22);
    ctx.fillStyle = "rgba(8, 17, 28, 0.92)";
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = "rgba(56, 189, 248, 0.45)";
    ctx.stroke();
    ctx.textAlign = "center";
    ctx.font = `700 34px ${CR_FONT}`;
    ctx.fillStyle = BP_COLORS.ink;
    ctx.fillText("filling room #1 one by one...", cx, cy + 1);
  }

  ctx.restore();
}

/** Paint Act 2 Live Room Monitor: crowd of flat people icons + matching pair arc + recent rooms tape. */
function paintLiveRoomMonitor(ctx: CanvasRenderingContext2D, trace: BirthdayTrace, room: RoomRecord, view: FrameView): void {
  const { cardLeft: x, cardWidth: w, roomTop: y, roomBottom } = BIRTHDAY_LAYOUT;
  const h = roomBottom - y;
  const isLe23 = room.peopleCount <= 23;
  const borderColor = view.isComplete ? "rgba(200, 255, 0, 0.62)" : BP_COLORS.cardBorder;
  paintCardShell(ctx, x, y, w, h, borderColor);

  ctx.save();
  ctx.textBaseline = "middle";

  // Header row: current room number, people count, and exact matching date
  const headerY = y + 36;
  ctx.textAlign = "left";
  const rLabel = `ROOM #${formatInt(room.roomNumber)}`;
  ctx.font = `800 30px ${CR_FONT}`;
  ctx.fillStyle = BP_COLORS.ink;
  ctx.fillText(rLabel, x + 28, headerY);
  const rLabelW = ctx.measureText(rLabel).width;

  const peopleTag = `  ·  ${room.peopleCount} people`;
  ctx.font = `800 30px ${CR_FONT}`;
  ctx.fillStyle = isLe23 ? BP_COLORS.lime : BP_COLORS.cyan;
  ctx.fillText(peopleTag, x + 28 + rLabelW, headerY);

  ctx.textAlign = "right";
  const mLabel = `MATCH · ${formatDayOfYear(room.matchDay)}`;
  fitFont(ctx, mLabel, 800, 30, 360);
  ctx.fillStyle = BP_COLORS.lime;
  ctx.fillText(mLabel, x + w - 28, headerY);

  ctx.fillStyle = "rgba(148, 174, 198, 0.14)";
  ctx.fillRect(x + 24, y + 62, w - 48, 1.5);

  // Crowd area (y + 74 .. y + 382)
  const crowdX = x + 34;
  const crowdY = y + 80;
  const crowdW = w - 68;
  const crowdH = 294;
  const n = room.peopleCount;

  const cols = n <= 24 ? 8 : n <= 40 ? 10 : n <= 60 ? 12 : 14;
  const rows = Math.max(1, Math.ceil(n / cols));
  const cellW = crowdW / cols;
  const cellH = Math.min(92, crowdH / rows);
  const startY = crowdY + (crowdH - rows * cellH) / 2;
  const iconSize = Math.min(54, Math.min(cellW, cellH) * 0.72);

  let matchAx = 0;
  let matchAy = 0;
  let matchBx = 0;
  let matchBy = 0;

  // Pass 1: draw non-matched crowd silhouettes, recording matched pair coordinates
  for (let i = 0; i < n; i++) {
    const col = i % cols;
    const row = Math.floor(i / cols);
    const itemsInRow = row === rows - 1 ? n - row * cols : cols;
    const rowOffsetX = ((cols - itemsInRow) * cellW) / 2;
    const cx = crowdX + rowOffsetX + (col + 0.5) * cellW;
    const cy = startY + (row + 0.5) * cellH;
    const isMatched = i === room.matchA || i === room.matchB;

    if (i === room.matchA) {
      matchAx = cx;
      matchAy = cy;
      continue;
    }
    if (i === room.matchB) {
      matchBx = cx;
      matchBy = cy;
      continue;
    }

    drawMiniFlatPerson(ctx, cx, cy, iconSize, i + room.roomNumber * 7, false);
  }

  // Pass 2: draw glowing arc UNDER the two celebrating matched icons (bows sideways if stacked vertically)
  if (matchAx > 0 && matchBx > 0) {
    drawMatchArc(ctx, matchAx, matchAy, matchBx, matchBy, 0.94, x + w / 2);
  }

  // Pass 3: draw the two matched twins ON TOP so their glowing badges & party hats stay 100% crisp
  if (matchAx > 0) {
    drawMiniFlatPerson(ctx, matchAx, matchAy, iconSize * 1.14, room.matchA + room.roomNumber * 7, true);
  }
  if (matchBx > 0) {
    drawMiniFlatPerson(ctx, matchBx, matchBy, iconSize * 1.14, room.matchB + room.roomNumber * 7, true);
  }

  // Recent Rooms Tape at the bottom of Card 1
  const tapeTop = y + 392;
  ctx.fillStyle = "rgba(148, 174, 198, 0.14)";
  ctx.fillRect(x + 24, tapeTop - 8, w - 48, 1.5);

  ctx.textAlign = "left";
  ctx.font = `700 30px ${CR_FONT}`;
  ctx.fillStyle = BP_COLORS.muted;
  ctx.fillText("RECENT ROOMS", x + 28, tapeTop + 20);

  // Legend: <=23 lime vs >23 cyan
  ctx.textAlign = "right";
  ctx.font = `700 30px ${CR_FONT}`;
  ctx.fillStyle = BP_COLORS.cyan;
  ctx.fillText(">23", x + w - 28, tapeTop + 20);
  const gtW = ctx.measureText(">23").width;
  ctx.fillStyle = BP_COLORS.muted;
  ctx.fillText(" · ", x + w - 28 - gtW, tapeTop + 20);
  const sepW = ctx.measureText(" · ").width;
  ctx.fillStyle = BP_COLORS.lime;
  ctx.fillText("≤23", x + w - 28 - gtW - sepW, tapeTop + 20);

  // Up to 13 crisp integer chips of the most recent rooms
  const chipCount = 13;
  const chipGap = 8;
  const chipW = (w - 56 - (chipCount - 1) * chipGap) / chipCount;
  const chipH = 48;
  const chipY = tapeTop + 48;
  const startIdx = Math.max(0, view.completedRooms - chipCount);
  const visibleChips = Math.min(chipCount, view.completedRooms);

  for (let c = 0; c < visibleChips; c++) {
    const rIdx = startIdx + c;
    const rn = trace.roomSizes[rIdx];
    const isLatest = c === visibleChips - 1;
    const le23 = rn <= 23;
    const cx = x + 28 + c * (chipW + chipGap);

    drawRoundedRect(ctx, cx, chipY, chipW, chipH, 12);
    ctx.fillStyle = le23
      ? isLatest
        ? BP_COLORS.lime
        : "rgba(200, 255, 0, 0.22)"
      : isLatest
        ? BP_COLORS.cyan
        : "rgba(56, 189, 248, 0.20)";
    ctx.fill();

    if (isLatest) {
      ctx.lineWidth = 2;
      ctx.strokeStyle = "#ffffff";
      ctx.stroke();
    }

    ctx.textAlign = "center";
    ctx.font = `800 30px ${CR_FONT}`;
    ctx.fillStyle = isLatest ? BP_COLORS.darkInk : le23 ? BP_COLORS.lime : BP_COLORS.cyan;
    ctx.fillText(String(rn), cx + chipW / 2, chipY + chipH / 2 + 1);
  }

  ctx.restore();
}

/** Paint Card 2: 365-Day 12-Month Calendar Strip with live pins & glowing match collision. */
function paintCalendarStrip(
  ctx: CanvasRenderingContext2D,
  trace: BirthdayTrace,
  room: RoomRecord,
  view: FrameView,
): void {
  const { cardLeft: x, cardWidth: w, calTop: y, calBottom } = BIRTHDAY_LAYOUT;
  const h = calBottom - y;
  const borderColor = view.showingMatch && view.tier === "room1" ? "rgba(200, 255, 0, 0.72)" : BP_COLORS.cardBorder;
  paintCardShell(ctx, x, y, w, h, borderColor);

  ctx.save();
  ctx.textBaseline = "middle";

  // Header row
  const headerY = y + 32;
  ctx.textAlign = "left";
  ctx.font = `700 30px ${CR_FONT}`;
  ctx.fillStyle = BP_COLORS.muted;
  ctx.fillText("365-DAY CALENDAR", x + 28, headerY);

  // Right live date indicator
  ctx.textAlign = "right";
  const isAct1 = view.tier === "intro" || view.tier === "room1";
  let activeMonth = -1;
  if (view.showingMatch) {
    activeMonth = monthOfDay(room.matchDay);
    const txt = `${formatDayOfYear(room.matchDay)} · SAME DAY!`;
    fitFont(ctx, txt, 800, 30, 460);
    ctx.fillStyle = BP_COLORS.lime;
    ctx.fillText(txt, x + w - 28, headerY);
  } else if (isAct1 && view.visiblePeopleCount > 0) {
    const latestDay = room.birthdays[view.visiblePeopleCount - 1];
    activeMonth = monthOfDay(latestDay);
    const txt = `#${view.visiblePeopleCount} · ${formatDayOfYear(latestDay)}`;
    fitFont(ctx, txt, 800, 30, 420);
    ctx.fillStyle = view.activeNearMiss ? BP_COLORS.gold : BP_COLORS.cyan;
    ctx.fillText(txt, x + w - 28, headerY);
  } else {
    ctx.font = `600 30px ${CR_FONT}`;
    ctx.fillStyle = BP_COLORS.muted;
    ctx.fillText("Jan 1 — Dec 31", x + w - 28, headerY);
  }

  // Strip geometry
  const stripX = x + 24;
  const stripY = y + 60;
  const stripW = w - 48;
  const stripH = 102;

  ctx.save();
  drawRoundedRect(ctx, stripX, stripY, stripW, stripH, 14);
  ctx.clip();

  // 12 exact proportional month bands
  for (let m = 0; m < 12; m++) {
    const mx = stripX + (MONTH_STARTS[m] / DAYS_IN_YEAR) * stripW;
    const mw = (MONTH_LENGTHS[m] / DAYS_IN_YEAR) * stripW;
    ctx.fillStyle = m === activeMonth ? "rgba(56, 189, 248, 0.14)" : m % 2 === 0 ? "#0b1623" : "#0f1e2f";
    ctx.fillRect(mx, stripY, mw + 0.5, stripH);

    if (m > 0) {
      ctx.fillStyle = "rgba(148, 174, 198, 0.22)";
      ctx.fillRect(mx, stripY, 1.5, stripH);
    }
  }

  // During Act 2, draw subtle real cumulative uniform match-day glow across all 365 days
  if (view.completedRooms > 15) {
    const heat = computeMatchDayHeat(trace, view.completedRooms);
    let maxHeat = 1;
    for (let d = 0; d < DAYS_IN_YEAR; d++) {
      if (heat[d] > maxHeat) maxHeat = heat[d];
    }
    const dayW = stripW / DAYS_IN_YEAR;
    for (let d = 0; d < DAYS_IN_YEAR; d++) {
      const c = heat[d];
      if (c === 0) continue;
      const frac = c / maxHeat;
      const bh = Math.max(4, frac * stripH * 0.42);
      ctx.fillStyle = `rgba(56, 189, 248, ${(0.12 + 0.2 * frac).toFixed(3)})`;
      ctx.fillRect(stripX + d * dayW, stripY + stripH - bh, Math.max(2, dayW), bh);
    }
  }

  // Plot every visible person's exact birthday pin on the 365-day strip
  const visibleN = Math.min(view.visiblePeopleCount, room.birthdays.length);
  for (let i = 0; i < visibleN; i++) {
    const d = room.birthdays[i];
    const px = stripX + ((d + 0.5) / DAYS_IN_YEAR) * stripW;
    const isMatchedPin = view.showingMatch && d === room.matchDay;
    const isLatestPin = isAct1 && !view.showingMatch && i === visibleN - 1;
    const isNearPin =
      isAct1 &&
      !view.showingMatch &&
      view.activeNearMiss !== null &&
      (i === view.activeNearMiss.a || i === view.activeNearMiss.b);

    if (isMatchedPin) continue; // drawn last on top with blazing lime halo

    const pinH = isLatestPin ? stripH * easeOutCubic(view.latestArrivalProgress) : stripH * 0.72;
    const pinTop = stripY + stripH - pinH;

    if (isLatestPin || isNearPin) {
      ctx.fillStyle = isNearPin ? "rgba(251, 191, 36, 0.30)" : "rgba(56, 189, 248, 0.34)";
      ctx.fillRect(px - 7, stripY, 14, stripH);
    }

    ctx.fillStyle = isNearPin ? BP_COLORS.gold : isLatestPin ? "#ffffff" : BP_COLORS.cyan;
    const pw = isAct1 ? 4.2 : 3.0;
    ctx.fillRect(px - pw / 2, pinTop + 10, pw, Math.max(8, pinH - 10));

    // Crisp dot head on top of pin
    ctx.beginPath();
    ctx.arc(px, pinTop + 10, isLatestPin ? 6.5 : isAct1 ? 4.5 : 3.2, 0, Math.PI * 2);
    ctx.fill();
  }

  // Blazing electric-lime collision beam on the exact matching day
  if (view.showingMatch) {
    const px = stripX + ((room.matchDay + 0.5) / DAYS_IN_YEAR) * stripW;
    const mp = easeOutCubic(view.matchProgress);

    const halo = ctx.createLinearGradient(px - 28, 0, px + 28, 0);
    halo.addColorStop(0, "rgba(200, 255, 0, 0)");
    halo.addColorStop(0.5, `rgba(200, 255, 0, ${(0.55 * mp).toFixed(3)})`);
    halo.addColorStop(1, "rgba(200, 255, 0, 0)");
    ctx.fillStyle = halo;
    ctx.fillRect(px - 28, stripY, 56, stripH);

    // Core beam
    ctx.fillStyle = BP_COLORS.lime;
    ctx.fillRect(px - 3.5, stripY + 6, 7, stripH - 6);

    // Twin stacked dots symbolizing TWO people landing on the exact same day!
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(px, stripY + 24, 7.5 * mp, 0, Math.PI * 2);
    ctx.arc(px, stripY + 46, 7.5 * mp, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = BP_COLORS.lime;
    ctx.stroke();
  }

  ctx.restore(); // end strip clip

  // Outer strip rim
  drawRoundedRect(ctx, stripX, stripY, stripW, stripH, 14);
  ctx.lineWidth = 1.8;
  ctx.strokeStyle = view.showingMatch ? "rgba(200, 255, 0, 0.48)" : "rgba(148, 174, 198, 0.28)";
  ctx.stroke();

  // 12 Month initial labels (30 px bold, cleanly centered in each month column)
  const labelY = stripY + stripH + 28;
  ctx.textAlign = "center";
  ctx.font = `700 30px ${CR_FONT}`;
  for (let m = 0; m < 12; m++) {
    const mcx = stripX + ((MONTH_STARTS[m] + MONTH_LENGTHS[m] * 0.5) / DAYS_IN_YEAR) * stripW;
    ctx.fillStyle =
      m === activeMonth
        ? view.showingMatch
          ? BP_COLORS.lime
          : BP_COLORS.cyan
        : BP_COLORS.muted;
    ctx.fillText(MONTH_INITIALS[m], mcx, labelY);
  }

  ctx.restore();
}

/** Paint Card 3: Live 10,000-room Histogram + Dancing→Locked 50% Median Marker settling at 23. */
function paintHistogramCard(
  ctx: CanvasRenderingContext2D,
  trace: BirthdayTrace,
  room: RoomRecord,
  view: FrameView,
): void {
  const { cardLeft: x, cardWidth: w, histTop: y, histBottom } = BIRTHDAY_LAYOUT;
  const h = histBottom - y;
  const borderColor = view.isComplete ? "rgba(200, 255, 0, 0.65)" : BP_COLORS.cardBorder;
  paintCardShell(ctx, x, y, w, h, borderColor);

  ctx.save();
  ctx.textBaseline = "middle";

  // Header row
  const headerY = y + 34;
  ctx.textAlign = "left";
  ctx.font = `700 30px ${CR_FONT}`;
  ctx.fillStyle = BP_COLORS.muted;
  ctx.fillText("HOW MANY PEOPLE IT TOOK", x + 28, headerY);

  // Right badge: live 50% threshold readout
  ctx.textAlign = "right";
  if (view.completedRooms > 0) {
    const medText = `50% MARK: ${view.currentMedian}`;
    ctx.font = `800 30px ${CR_FONT}`;
    ctx.fillStyle = view.currentMedian === 23 && view.completedRooms >= 50 ? BP_COLORS.lime : BP_COLORS.cyan;
    ctx.fillText(medText, x + w - 28, headerY);
  } else {
    ctx.font = `600 30px ${CR_FONT}`;
    ctx.fillStyle = BP_COLORS.dim;
    ctx.fillText("50% MARK: —", x + w - 28, headerY);
  }

  // Plot geometry (dedicated flag lane at y+60..y+102, generous gap above bars at y+122..y+372)
  const plotLeft = x + 28;
  const plotRight = x + w - 28;
  const plotW = plotRight - plotLeft;
  const flagLaneY = y + 82;
  const plotTop = y + 124;
  const plotBottom = y + 372;
  const plotH = plotBottom - plotTop;

  const numBins = HIST_MAX - HIST_MIN + 1; // 83 discrete bins (2..84)
  const binPitch = plotW / numBins;
  const barW = Math.max(4, binPitch - 2.4);
  const binCenterX = (people: number): number =>
    plotLeft + ((people - HIST_MIN + 0.5) / numBins) * plotW;

  // Subtle horizontal gridlines + baseline
  ctx.strokeStyle = "rgba(148, 174, 198, 0.11)";
  ctx.lineWidth = 1.5;
  for (let g = 1; g <= 3; g++) {
    const gy = plotBottom - (plotH * g) / 4;
    ctx.beginPath();
    ctx.moveTo(plotLeft, gy);
    ctx.lineTo(plotRight, gy);
    ctx.stroke();
  }
  ctx.strokeStyle = "rgba(148, 174, 198, 0.28)";
  ctx.beginPath();
  ctx.moveTo(plotLeft, plotBottom);
  ctx.lineTo(plotRight, plotBottom);
  ctx.stroke();

  if (view.completedRooms > 0) {
    const counts = computeHistogramUpTo(trace, view.completedRooms);
    let maxCount = 1;
    for (let k = HIST_MIN; k <= HIST_MAX; k++) {
      if (counts[k] > maxCount) maxCount = counts[k];
    }
    const yScaleMax = Math.max(3, maxCount * 1.18);

    // Subtle shaded half-area tint under the <= 50% region
    const markerX = Math.max(plotLeft, Math.min(plotRight, binCenterX(view.markerPeoplePos)));
    const shadeGrad = ctx.createLinearGradient(0, plotTop, 0, plotBottom);
    shadeGrad.addColorStop(0, "rgba(200, 255, 0, 0.09)");
    shadeGrad.addColorStop(1, "rgba(200, 255, 0, 0.02)");
    ctx.fillStyle = shadeGrad;
    ctx.fillRect(plotLeft, plotTop, Math.max(0, markerX - plotLeft), plotH);

    // Draw every integer bin bar 2..84
    const activeN = room.peopleCount;
    for (let k = HIST_MIN; k <= HIST_MAX; k++) {
      const c = counts[k];
      if (c === 0) continue;
      const frac = Math.min(1, c / yScaleMax);
      const bh = Math.max(5, frac * plotH);
      const bx = plotLeft + (k - HIST_MIN) * binPitch + (binPitch - barW) / 2;
      const by = plotBottom - bh;

      const isLeftHalf = k <= view.currentMedian;
      const isActiveBin = !view.isComplete && k === activeN;

      const grad = ctx.createLinearGradient(0, by, 0, plotBottom);
      if (isActiveBin) {
        grad.addColorStop(0, "#ffffff");
        grad.addColorStop(0.25, BP_COLORS.gold);
        grad.addColorStop(1, isLeftHalf ? "#86efac" : BP_COLORS.cyan);
      } else if (isLeftHalf) {
        grad.addColorStop(0, BP_COLORS.lime);
        grad.addColorStop(1, "rgba(132, 204, 22, 0.58)");
      } else {
        grad.addColorStop(0, BP_COLORS.cyan);
        grad.addColorStop(1, "rgba(56, 189, 248, 0.38)");
      }
      ctx.fillStyle = grad;
      drawRoundedRect(ctx, bx, by, barW, bh, Math.min(4, barW / 2));
      ctx.fill();
    }

    // Vertical glowing 50% Median Marker Line
    ctx.save();
    const glow = ctx.createLinearGradient(markerX - 18, 0, markerX + 18, 0);
    glow.addColorStop(0, "rgba(200, 255, 0, 0)");
    glow.addColorStop(0.5, "rgba(200, 255, 0, 0.28)");
    glow.addColorStop(1, "rgba(200, 255, 0, 0)");
    ctx.fillStyle = glow;
    ctx.fillRect(markerX - 18, plotTop - 8, 36, plotH + 8);

    ctx.strokeStyle = BP_COLORS.lime;
    ctx.lineWidth = 3.5;
    ctx.setLineDash([10, 6]);
    ctx.beginPath();
    ctx.moveTo(markerX, plotTop - 10);
    ctx.lineTo(markerX, plotBottom);
    ctx.stroke();
    ctx.setLineDash([]);

    // Floating Marker Pill inside dedicated flag lane (never overlaps header or bars)
    const flagText = `50% → ${view.currentMedian} people`;
    ctx.font = `800 30px ${CR_FONT}`;
    const flagTextW = ctx.measureText(flagText).width;
    const flagW = flagTextW + 30;
    const flagH = 42;
    const flagX = Math.max(plotLeft, Math.min(plotRight - flagW, markerX - flagW / 2));
    const flagY = flagLaneY - flagH / 2;

    drawRoundedRect(ctx, flagX, flagY, flagW, flagH, 21);
    ctx.fillStyle = BP_COLORS.lime;
    ctx.fill();

    // Small downward triangle pointer from pill to marker line
    ctx.beginPath();
    ctx.moveTo(markerX, flagY + flagH + 8);
    ctx.lineTo(markerX - 8, flagY + flagH - 1);
    ctx.lineTo(markerX + 8, flagY + flagH - 1);
    ctx.closePath();
    ctx.fill();

    ctx.textAlign = "center";
    ctx.fillStyle = BP_COLORS.darkInk;
    ctx.fillText(flagText, flagX + flagW / 2, flagLaneY + 1);
    ctx.restore();

    // Right-side intrigue callout once the curve fills in: max never even nears 183!
    if (view.completedRooms >= 250) {
      const fade = clamp01((view.completedRooms - 250) / 1500);
      ctx.save();
      ctx.globalAlpha = fade;
      ctx.textAlign = "right";
      ctx.font = `700 30px ${CR_FONT}`;
      ctx.fillStyle = BP_COLORS.muted;
      ctx.fillText(`longest room: ${view.currentMaxN}`, plotRight - 6, plotTop + 34);

      if (view.isComplete) {
        ctx.font = `800 30px ${CR_FONT}`;
        ctx.fillStyle = BP_COLORS.coral;
        ctx.fillText("183 is way off screen →", plotRight - 6, plotTop + 76);
      }
      ctx.restore();
    }
  } else {
    // Empty state before Room #1 completes
    ctx.textAlign = "center";
    ctx.font = `600 31px ${CR_FONT}`;
    ctx.fillStyle = BP_COLORS.dim;
    ctx.fillText("histogram builds as 10,000 rooms finish", x + w / 2, plotTop + plotH * 0.48);
  }

  // X-axis tick labels (>= 30 px, well separated)
  const tickY = plotBottom + 30;
  const ticks: readonly { val: number; highlight?: boolean }[] = [
    { val: 2 },
    { val: 23, highlight: view.completedRooms >= 25 },
    { val: 50 },
    { val: 80 },
  ];
  ctx.textAlign = "center";
  for (const tick of ticks) {
    const tx = binCenterX(tick.val);
    ctx.fillStyle = tick.highlight ? BP_COLORS.lime : "rgba(148, 174, 198, 0.34)";
    ctx.fillRect(tx - 1.5, plotBottom, 3, 9);
    ctx.font = `${tick.highlight ? 800 : 600} 30px ${CR_FONT}`;
    ctx.fillStyle = tick.highlight ? BP_COLORS.lime : BP_COLORS.muted;
    ctx.fillText(String(tick.val), tx, tickY);
  }

  // Bottom exact proof line inside Card 3
  const footY = y + h - 32;
  ctx.fillStyle = "rgba(148, 174, 198, 0.14)";
  ctx.fillRect(x + 24, footY - 28, w - 48, 1.5);

  if (view.completedRooms > 0) {
    ctx.textAlign = "left";
    let lx = x + 28;
    const pre = "≤ 23 people: ";
    ctx.font = `700 30px ${CR_FONT}`;
    ctx.fillStyle = BP_COLORS.muted;
    ctx.fillText(pre, lx, footY);
    lx += ctx.measureText(pre).width;

    const val = `${formatInt(view.currentLe23)} (${formatPct(view.currentLe23, view.completedRooms, 1)})`;
    ctx.font = `800 30px ${CR_FONT}`;
    ctx.fillStyle = BP_COLORS.lime;
    ctx.fillText(val, lx, footY);

    ctx.textAlign = "right";
    ctx.font = `600 30px ${CR_FONT}`;
    ctx.fillStyle = BP_COLORS.muted;
    ctx.fillText(`seed ${formatInt(trace.seed)}`, x + w - 28, footY);
  } else {
    ctx.textAlign = "center";
    ctx.font = `600 30px ${CR_FONT}`;
    ctx.fillStyle = BP_COLORS.muted;
    ctx.fillText(`true counts · seeded generator (seed ${formatInt(trace.seed)})`, x + w / 2, footY);
  }

  ctx.restore();
}

/** Paint Act 3 Final Payoff Reveal Card: "just 23 people. most guess 183." + 365-day visual scale bar + exact counts. */
function paintPayoffCard(ctx: CanvasRenderingContext2D, trace: BirthdayTrace, reveal01: number): void {
  const p = easeOutCubic(reveal01);
  if (p <= 0.001) return;

  const { cardLeft: x, cardWidth: w } = BIRTHDAY_LAYOUT;
  const y = 444;
  const h = 1230;
  const cx = x + w / 2;

  ctx.save();
  ctx.globalAlpha = p;
  ctx.translate(cx, y + h / 2 + (1 - p) * 28);
  ctx.scale(0.95 + 0.05 * p, 0.95 + 0.05 * p);
  ctx.translate(-cx, -(y + h / 2));

  // Outer card with subtle glowing lime frame
  drawRoundedRect(ctx, x, y, w, h, 30);
  ctx.fillStyle = "rgba(6, 13, 21, 0.97)";
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = "rgba(200, 255, 0, 0.65)";
  ctx.stroke();

  // Radial lime spotlight behind the hero 23
  const glow = ctx.createRadialGradient(cx, y + 190, 20, cx, y + 190, 290);
  glow.addColorStop(0, "rgba(200, 255, 0, 0.22)");
  glow.addColorStop(0.55, "rgba(200, 255, 0, 0.05)");
  glow.addColorStop(1, "rgba(200, 255, 0, 0)");
  ctx.fillStyle = glow;
  ctx.fillRect(x + 6, y + 6, w - 12, 460);

  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  // Kicker
  ctx.font = `800 32px ${CR_FONT}`;
  ctx.fillStyle = BP_COLORS.cyan;
  ctx.fillText(`10,000 REAL ROOMS · SEED ${formatInt(trace.seed)}`, cx, y + 58);

  // Giant Hero Number: 23
  ctx.font = `900 184px ${CR_FONT}`;
  ctx.fillStyle = BP_COLORS.lime;
  ctx.fillText(String(trace.finalMedian), cx, y + 194);

  // Verbatim payoff punchline: "just 23 people." / "most guess 183."
  ctx.font = `900 62px ${CR_FONT}`;
  ctx.fillStyle = "#ffffff";
  ctx.fillText("just 23 people.", cx, y + 324);

  ctx.font = `800 50px ${CR_FONT}`;
  ctx.fillStyle = BP_COLORS.coral;
  ctx.fillText("most guess 183.", cx, y + 398);

  // 365-Day Reality Scale Bar (23 vs 83 vs 183 out of 365)
  const barCardX = x + 42;
  const barCardY = y + 456;
  const barCardW = w - 84;
  const barCardH = 236;
  drawRoundedRect(ctx, barCardX, barCardY, barCardW, barCardH, 22);
  ctx.fillStyle = "rgba(13, 24, 37, 0.92)";
  ctx.fill();
  ctx.lineWidth = 1.8;
  ctx.strokeStyle = "rgba(148, 174, 198, 0.22)";
  ctx.stroke();

  ctx.font = `700 30px ${CR_FONT}`;
  ctx.fillStyle = BP_COLORS.muted;
  ctx.fillText("OUT OF 365 DAYS IN A YEAR", cx, barCardY + 32);

  const trackX = barCardX + 34;
  const trackW = barCardW - 68;
  const trackY = barCardY + 104;
  const trackH = 44;

  // Background 365-day track
  drawRoundedRect(ctx, trackX, trackY, trackW, trackH, 14);
  ctx.fillStyle = "#08121d";
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = "rgba(148, 174, 198, 0.24)";
  ctx.stroke();

  const x23 = trackX + (23 / DAYS_IN_YEAR) * trackW;
  const xMax = trackX + (trace.finalMax / DAYS_IN_YEAR) * trackW;
  const x183 = trackX + (183 / DAYS_IN_YEAR) * trackW;

  // All 10,000 rooms range (0..83) in soft cyan
  drawRoundedRect(ctx, trackX, trackY, Math.max(12, xMax - trackX), trackH, 14);
  ctx.fillStyle = "rgba(56, 189, 248, 0.36)";
  ctx.fill();

  // Crisp cyan tick & "max 83" label cleanly above the cyan bar end
  ctx.fillStyle = BP_COLORS.cyan;
  ctx.fillRect(xMax - 2, trackY - 10, 4, trackH + 10);
  ctx.textAlign = "center";
  ctx.font = `700 30px ${CR_FONT}`;
  ctx.fillText(`max ${trace.finalMax}`, xMax, trackY - 28);

  // First 50% range (0..23) in electric lime
  drawRoundedRect(ctx, trackX, trackY, Math.max(12, x23 - trackX), trackH, 14);
  ctx.fillStyle = BP_COLORS.lime;
  ctx.fill();

  // Coral vertical marker at 183 (half of 365 — what most people guess!)
  ctx.fillStyle = BP_COLORS.coral;
  ctx.fillRect(x183 - 3, trackY - 12, 6, trackH + 24);
  ctx.beginPath();
  ctx.arc(x183, trackY - 12, 7, 0, Math.PI * 2);
  ctx.fill();

  // Clean non-overlapping callout labels below track
  const lblY = trackY + trackH + 44;
  ctx.textAlign = "left";
  ctx.font = `800 30px ${CR_FONT}`;
  ctx.fillStyle = BP_COLORS.lime;
  ctx.fillText("23 (50%)", trackX, lblY);

  ctx.textAlign = "center";
  ctx.fillStyle = BP_COLORS.coral;
  ctx.fillText("183 (most guess)", x183, lblY);

  ctx.textAlign = "right";
  ctx.font = `700 30px ${CR_FONT}`;
  ctx.fillStyle = BP_COLORS.muted;
  ctx.fillText("365", trackX + trackW, lblY);

  // Two Side-by-Side True-Count Proof Tiles
  const tilesY = y + 712;
  const tileGap = 24;
  const tileW = (barCardW - tileGap) / 2;
  const tileH = 210;

  // Left Tile: Exact empirical 23-person match rate
  drawRoundedRect(ctx, barCardX, tilesY, tileW, tileH, 22);
  ctx.fillStyle = "rgba(18, 34, 18, 0.85)";
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = "rgba(200, 255, 0, 0.45)";
  ctx.stroke();

  const lx = barCardX + tileW / 2;
  ctx.textAlign = "center";
  ctx.font = `700 30px ${CR_FONT}`;
  ctx.fillStyle = BP_COLORS.muted;
  ctx.fillText("MATCHED BY 23", lx, tilesY + 42);
  ctx.font = `900 66px ${CR_FONT}`;
  ctx.fillStyle = BP_COLORS.lime;
  ctx.fillText(formatPct(trace.finalLe23, trace.totalRooms, 1), lx, tilesY + 112);
  ctx.font = `700 30px ${CR_FONT}`;
  ctx.fillStyle = BP_COLORS.ink;
  ctx.fillText(`${formatInt(trace.finalLe23)} / ${formatInt(trace.totalRooms)}`, lx, tilesY + 170);

  // Right Tile: Longest room of all 10,000
  const rxBox = barCardX + tileW + tileGap;
  drawRoundedRect(ctx, rxBox, tilesY, tileW, tileH, 22);
  ctx.fillStyle = "rgba(13, 28, 44, 0.88)";
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = "rgba(56, 189, 248, 0.42)";
  ctx.stroke();

  const rx = rxBox + tileW / 2;
  ctx.font = `700 30px ${CR_FONT}`;
  ctx.fillStyle = BP_COLORS.muted;
  ctx.fillText("LONGEST OF 10K", rx, tilesY + 42);
  ctx.font = `900 66px ${CR_FONT}`;
  ctx.fillStyle = BP_COLORS.cyan;
  ctx.fillText(`${trace.finalMax} ppl`, rx, tilesY + 112);
  ctx.font = `700 30px ${CR_FONT}`;
  ctx.fillStyle = BP_COLORS.ink;
  ctx.fillText("never once hit 183", rx, tilesY + 170);

  // Bottom Intuition Box ("23 people = 253 pairs") with friendly flat matching avatars
  const whyY = y + 950;
  const whyH = 236;
  drawRoundedRect(ctx, barCardX, whyY, barCardW, whyH, 24);
  ctx.fillStyle = "rgba(12, 22, 34, 0.94)";
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = "rgba(200, 255, 0, 0.34)";
  ctx.stroke();

  // Pair of celebrating flat avatars linked by a tiny sparkle on the left of the intuition headline
  drawSparkle(ctx, barCardX + 127, whyY + 46, 10, BP_COLORS.lime, 0.92);
  drawFlatPersonAvatar(ctx, {
    cx: barCardX + 86,
    cy: whyY + 90,
    radius: 34,
    styleSeed: 6,
    mood: "matched",
    matchProgress: 1,
  });
  drawFlatPersonAvatar(ctx, {
    cx: barCardX + 168,
    cy: whyY + 90,
    radius: 34,
    styleSeed: 16,
    mood: "matched",
    matchProgress: 1,
  });

  ctx.textAlign = "left";
  const whyTitle = "23 people = 253 pairs";
  fitFont(ctx, whyTitle, 900, 42, barCardW - 252, 30);
  ctx.fillStyle = BP_COLORS.lime;
  ctx.fillText(whyTitle, barCardX + 232, whyY + 70);

  const whySub = "every pair is a chance to match.";
  fitFont(ctx, whySub, 600, 31, barCardW - 252, 30);
  ctx.fillStyle = BP_COLORS.ink;
  ctx.fillText(whySub, barCardX + 232, whyY + 116);

  // Clean bottom summary stats row (100% live from trace)
  ctx.textAlign = "center";
  const summaryLine = `average ${trace.finalMean.toFixed(1)} · peak ${trace.finalMode} · ${formatPct(trace.finalLe50, trace.totalRooms, 1)} by 50`;
  fitFont(ctx, summaryLine, 600, 30, barCardW - 40, 30);
  ctx.fillStyle = BP_COLORS.muted;
  ctx.fillText(summaryLine, cx, whyY + 190);

  ctx.restore();
}

/** Master frame renderer for BirthdayParadox10000 (1080 x 1920, 30 fps). */
export function paintBirthdayParadox(
  ctx: CanvasRenderingContext2D,
  trace: BirthdayTrace,
  frame: number,
): void {
  const view = frameViewAt(trace, frame);
  const room = readRoom(trace, view.activeRoomIndex);

  // 1. Studio dark-ink backdrop with subtle cyan/lime glow
  const accentRgb = view.showingMatch || view.isComplete ? "200, 255, 0" : "56, 189, 248";
  paintCodeReelBackdrop(ctx, frame * 2, accentRgb);

  // 2. Always-visible hook header ("how many people until two share a birthday? guess before the end.")
  paintHeader(ctx);

  // 3. Status bar (Room counter + speed pill)
  paintStatusRow(ctx, trace, view);

  // 4. Simulation cards (gracefully dim out when final payoff card enters)
  if (view.cardReveal < 0.999) {
    ctx.save();
    ctx.globalAlpha = 1 - easeOutCubic(view.cardReveal);
    if (view.tier === "intro" || view.tier === "room1") {
      paintRoom1Stage(ctx, room, view);
    } else {
      paintLiveRoomMonitor(ctx, trace, room, view);
    }
    paintCalendarStrip(ctx, trace, room, view);
    paintHistogramCard(ctx, trace, room, view);
    ctx.restore();
  }

  // 5. Payoff reveal card ("just 23 people. most guess 183.")
  if (view.cardReveal > 0.001) {
    paintPayoffCard(ctx, trace, view.cardReveal);
  }
}

// Keep CR_COLORS referenced cleanly for downstream styling consistency checks
export const BIRTHDAY_THEME_ACCENT = CR_COLORS.lime;
