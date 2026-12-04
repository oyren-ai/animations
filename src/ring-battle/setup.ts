/**
 * The race setup: version 3's field (the classic look, timed to the music by fieldForCues exactly as the series
 * is) with three balls that bounce off each other.
 */
import { findLook, type Look } from "../ring-escape-3/looks.ts";
import { DEFAULT_TIMING, fieldForCues, fieldForLook, V3_FIELD, type FieldTiming, type TakeCues } from "../ring-escape-3/search.ts";
import type { BattleParams } from "./sim.ts";

export const BATTLE_LOOK = "classic";
export const BATTLE_BALLS = 3;

export function battleParams(take: TakeCues, look: Look = findLook(BATTLE_LOOK), timing: FieldTiming = DEFAULT_TIMING): BattleParams {
  return { ...fieldForCues(fieldForLook(V3_FIELD, look), take, timing), balls: BATTLE_BALLS, collide: true };
}
