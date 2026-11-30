import { CORNER_GRID_SETPIECE } from "./corner-grid.ts";
import { GLASS_FLOORS_SETPIECE } from "./glass-floors.ts";
import { HEX_CHAIN_SETPIECE } from "./hex-chain.ts";
import { MARBLE_VAULT_SETPIECE } from "./marble-vault.ts";
import { RING_ESCAPE_SETPIECE } from "./ring-escape.ts";
import { STAR_FORGE_SETPIECE } from "./star-forge.ts";
import type { SetPieceModule, SetPieceSpec } from "./types.ts";

export type SetPieceSlug = SetPieceSpec["slug"];

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const SETPIECE_COMPOSITIONS: readonly SetPieceModule<any>[] = [
  GLASS_FLOORS_SETPIECE,
  HEX_CHAIN_SETPIECE,
  RING_ESCAPE_SETPIECE,
  STAR_FORGE_SETPIECE,
  CORNER_GRID_SETPIECE,
  MARBLE_VAULT_SETPIECE,
];

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function getSetPiece(slug: SetPieceSlug): SetPieceModule<any> {
  const found = SETPIECE_COMPOSITIONS.find((c) => c.spec.slug === slug);
  if (!found) throw new Error(`Unknown set piece: ${slug}`);
  return found;
}
