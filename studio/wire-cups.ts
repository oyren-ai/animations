import agents from "./films/agent-wire-cup/film.json";
import flags from "./films/flag-wire-cup/film.json";
import languages from "./films/language-wire-cup/film.json";
import { getArenaMatch } from "./arena/index.ts";
import { VIDEO } from "../src/settings.ts";
import { OYREN_END_CARD_FRAMES } from "../src/brand/OyrenBrand.tsx";

export type CupKind = "coding" | "flags" | "languages";
export interface CupFilm {
  slug: string;
  id: string;
  kind: CupKind;
  seed: number;
  title: string;
  hook: string[];
  remix: string;
  caption: string;
}
export const films = [agents, flags, languages] as CupFilm[];
export const resultHold = Math.round(2.25 * VIDEO.fps);
export const cupLength = (film: CupFilm, seed = film.seed) =>
  getArenaMatch(film.kind, seed).finishFrame +
  1 +
  resultHold +
  OYREN_END_CARD_FRAMES;
