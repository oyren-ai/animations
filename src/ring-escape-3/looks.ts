/**
 * Named looks for the ring escape (the series table in the coordinator's brief). A look changes only the
 * colours, the number of rings (the hook follows it), how fast the rings turn, and whether escapes throw a few
 * tiny white sparkles. Everything else is the version 2 style: pure black, thin rings, a soft glow on the
 * innermost ring, one glowing ball, a clean white counter.
 */

export type Look = {
  name: string;
  /** colour of the thin rings */
  ring: string;
  /** glow on the innermost ring, the dust inside it and the break streaks */
  glow: string;
  /** the ball */
  ball: string;
  rings: number;
  /** multiplies how fast the rings turn (1 = version 2) */
  spin: number;
  /** tiny white sparkles where a ring breaks */
  sparkles: boolean;
};

export const LOOKS: readonly Look[] = [
  { name: "classic", ring: "#FFFFFF", glow: "#FFFFFF", ball: "#C8F02E", rings: 3000, spin: 1, sparkles: false },
  { name: "cabaret", ring: "#F3E6C8", glow: "#FFC857", ball: "#FF3B3B", rings: 3000, spin: 1, sparkles: false },
  { name: "frost", ring: "#DDEEFF", glow: "#9FD3FF", ball: "#FF3344", rings: 2500, spin: 1, sparkles: true },
  { name: "sepia", ring: "#EAD7B7", glow: "#FFB347", ball: "#FF8C42", rings: 3000, spin: 1, sparkles: false },
  { name: "turquoise", ring: "#CFF7F2", glow: "#30D5C8", ball: "#FFD24D", rings: 3000, spin: 1, sparkles: false },
  { name: "parade", ring: "#FFFFFF", glow: "#4D7CFF", ball: "#FF3B3B", rings: 3000, spin: 1, sparkles: false },
  { name: "emerald", ring: "#D6F5E3", glow: "#2ECC71", ball: "#B266FF", rings: 4000, spin: 1, sparkles: false },
  { name: "amber", ring: "#FFF1C1", glow: "#FFD60A", ball: "#FFD60A", rings: 3000, spin: 1.3, sparkles: false },
  { name: "gold", ring: "#F7E7B4", glow: "#E8B931", ball: "#FFFFFF", rings: 3000, spin: 1, sparkles: false },
  { name: "nutcracker", ring: "#FFE3E3", glow: "#E63946", ball: "#FFC300", rings: 2500, spin: 1, sparkles: false },
  { name: "ember", ring: "#FFE0CC", glow: "#FF6B35", ball: "#D7263D", rings: 3000, spin: 1, sparkles: false },
  { name: "blossom", ring: "#F2FFF0", glow: "#8BE28B", ball: "#FF8FB1", rings: 3000, spin: 0.8, sparkles: false },
];

export const DEFAULT_LOOK = "classic";

export function findLook(name: string): Look {
  const l = LOOKS.find((x) => x.name === name);
  if (!l) throw new Error(`unknown look "${name}" (known: ${LOOKS.map((x) => x.name).join(", ")})`);
  return l;
}

/** "#C8F02E" -> "200,240,46" (for rgba() strings). */
export function rgbOf(hex: string): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) throw new Error(`not a #RRGGBB colour: ${hex}`);
  const v = parseInt(m[1], 16);
  return `${(v >> 16) & 255},${(v >> 8) & 255},${v & 255}`;
}

/** The hook names the real ring count. */
export function hookText(rings: number): string {
  return `can it escape all ${rings.toLocaleString("en-US")}?`;
}
