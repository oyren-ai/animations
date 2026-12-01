/**
 * Named presets for the ring escape, version 3. A preset holds labels, the credit line, the output name,
 * the look, the licence rule and a few tuning knobs. It never holds audio, an audio path or a time: the music
 * is passed at render time (`--music <file>`) and every cue comes from that file.
 *
 * To add a track: add ONE entry to PRESETS below, then run the command with --preset <name> --music <file>.
 * - licence { kind: "licence-file" }: the licence (a LICENCE.txt beside the recording, the publisher's
 *   permission...) is passed at render time with --licence <file>. Without it the command renders only a
 *   private 720p preview into the private folder; with it, every file including the upload copy.
 * - licence { kind: "public-domain", sha1, file }: a public-domain recording pinned by the SHA-1 of the exact
 *   file (`sha1sum <file>`), with a note in this repository (docs/music-licences/) holding its source page and
 *   licence text. A file whose SHA-1 differs is treated as unlicensed unless --licence is passed.
 */
import { DEFAULT_LOOK, findLook } from "./looks.ts";

export type PublicDomain = {
  kind: "public-domain";
  /** SHA-1 of the one recording file this licence covers */
  sha1: string;
  /** note in this repository with the source page and the licence text, relative to the repository root */
  file: string;
};
export type LicenceFile = { kind: "licence-file" };

export type Tuning = {
  /** music level while the ball is inside a ring (the owner's rule: about 20 %) */
  quietGain: number;
  /** after each escape the music eases back to quietGain over this many seconds */
  easeSeconds: number;
  /** excerpt length: at least, at most, and preferred (s); with the 3 s end card the clip stays at most 50 s */
  minSeconds: number;
  maxSeconds: number;
  targetSeconds: number;
  /** how far before the resolution the build peak is looked for (s) */
  buildLookback: number;
};

export type Preset = {
  name: string;
  title: string;
  composer: string;
  performer?: string;
  /** shown small on the end card and written beside the outputs (several lines allowed, joined with " / ") */
  credit: string;
  /** file name stem of every output */
  outputName: string;
  /** a name from LOOKS (looks.ts) */
  look: string;
  licence: PublicDomain | LicenceFile;
  tuning?: Partial<Tuning>;
};

export const DEFAULT_TUNING: Tuning = { quietGain: 0.2, easeSeconds: 0.6, minSeconds: 40, maxSeconds: 47, targetSeconds: 45, buildLookback: 20 };

const LICENCE_AT_RENDER: LicenceFile = { kind: "licence-file" };

export const PRESETS: readonly Preset[] = [
  {
    name: "nocturne",
    title: "Nocturne in E-flat major, Op. 9 No. 2",
    composer: "Frédéric Chopin",
    performer: "Frank Lévy (Musopen, Set Chopin Free)",
    credit: "Music: Chopin, Nocturne Op. 9 No. 2, played by Frank Lévy (Musopen, public domain)",
    outputName: "ring-escape-v3",
    look: "classic",
    licence: { kind: "public-domain", sha1: "c10c1175bb0955df8083bc1d67c8897114e9baf0", file: "docs/music-licences/chopin-op9-no2-frank-levy.md" },
  },
  {
    name: "bu-ask",
    title: "Bu Aşk",
    composer: "Gökhan Kırdar",
    credit: "Music: Gökhan Kırdar, Bu Aşk (licensed)",
    outputName: "ring-escape-bu-ask",
    look: "classic",
    licence: LICENCE_AT_RENDER,
  },
  // The energetic series (coordinator's ENERGETIC.md and BRIEF-RINGS-SERIES.md): one entry per piece.
  {
    name: "william-tell",
    title: "William Tell Overture, finale",
    composer: "Gioachino Rossini",
    performer: "The President's Own United States Marine Band",
    credit: "William Tell Overture, Rossini, performed by The President's Own United States Marine Band (US government work)",
    outputName: "ring-escape-01-classic",
    look: "classic",
    licence: LICENCE_AT_RENDER,
  },
  {
    name: "can-can",
    title: "Galop infernal (Can-Can), Orpheus in the Underworld",
    composer: "Jacques Offenbach",
    performer: "Musopen",
    credit: "Galop infernal from Orpheus in the Underworld, Offenbach; recording via Musopen (CC0)",
    outputName: "ring-escape-02-cabaret",
    look: "cabaret",
    licence: LICENCE_AT_RENDER,
  },
  {
    name: "jingle-bells",
    title: "Jingle Bells",
    composer: "James Lord Pierpont",
    performer: "Kevin MacLeod",
    credit:
      '"Jingle Bells" Kevin MacLeod (incompetech.com) / Licensed under Creative Commons: By Attribution 4.0 License / http://creativecommons.org/licenses/by/4.0/',
    outputName: "ring-escape-03-frost",
    look: "frost",
    licence: LICENCE_AT_RENDER,
  },
  {
    name: "entertainer",
    title: "The Entertainer",
    composer: "Scott Joplin",
    performer: "Kevin MacLeod",
    credit:
      '"The Entertainer" Kevin MacLeod (incompetech.com) / Licensed under Creative Commons: By Attribution 4.0 License / http://creativecommons.org/licenses/by/4.0/',
    outputName: "ring-escape-04-sepia",
    look: "sepia",
    licence: LICENCE_AT_RENDER,
  },
  {
    name: "rondo-alla-turca",
    title: "Rondo alla turca (Piano Sonata No. 11, K. 331)",
    composer: "Wolfgang Amadeus Mozart",
    performer: "Romuald Greiss",
    credit: "Rondo alla turca by Mozart, played by Romuald Greiss (public domain)",
    outputName: "ring-escape-05-turquoise",
    look: "turquoise",
    licence: LICENCE_AT_RENDER,
  },
  {
    name: "stars-and-stripes",
    title: "The Stars and Stripes Forever",
    composer: "John Philip Sousa",
    performer: "The U.S. Marine Band",
    credit: "The Stars and Stripes Forever by John Philip Sousa, performed by The U.S. Marine Band",
    outputName: "ring-escape-06-parade",
    look: "parade",
    licence: LICENCE_AT_RENDER,
  },
  {
    name: "mountain-king",
    title: "In the Hall of the Mountain King (Peer Gynt)",
    composer: "Edvard Grieg",
    performer: "Musopen Symphony Orchestra",
    credit: "In the Hall of the Mountain King by Edvard Grieg, performed by the Musopen Symphony Orchestra (public domain)",
    outputName: "ring-escape-07-emerald",
    look: "emerald",
    licence: LICENCE_AT_RENDER,
    // the series brief: the build is the whole clip, so look for the build peak across all of it
    tuning: { buildLookback: 45 },
  },
  {
    name: "bumblebee",
    title: "Flight of the Bumblebee",
    composer: "Nikolai Rimsky-Korsakov",
    performer: "The U.S. Army Band",
    credit: "Flight of the Bumblebee by Rimsky-Korsakov, performed by The U.S. Army Band",
    outputName: "ring-escape-08-amber",
    look: "amber",
    licence: LICENCE_AT_RENDER,
  },
  {
    name: "radetzky",
    title: "Radetzky March",
    composer: "Johann Strauss I",
    performer: "The President's Own United States Marine Band",
    credit: "Radetzky March by Johann Strauss I, performed by The President's Own United States Marine Band",
    outputName: "ring-escape-09-gold",
    look: "gold",
    licence: LICENCE_AT_RENDER,
  },
  {
    name: "trepak",
    title: "Trepak (Russian Dance), The Nutcracker",
    composer: "Pyotr Tchaikovsky",
    performer: "The U.S. Marine Band",
    credit: "Trepak from The Nutcracker by Tchaikovsky, performed by The U.S. Marine Band",
    outputName: "ring-escape-10-nutcracker",
    look: "nutcracker",
    licence: LICENCE_AT_RENDER,
  },
  {
    name: "csardas",
    title: "Csárdás",
    composer: "Vittorio Monti",
    performer: "United States Air Force Band",
    credit: "Csardas by Vittorio Monti, performed by the United States Air Force Band",
    outputName: "ring-escape-11-ember",
    look: "ember",
    licence: LICENCE_AT_RENDER,
  },
  {
    name: "vivaldi-spring",
    title: "Spring, I. Allegro (The Four Seasons)",
    composer: "Antonio Vivaldi",
    performer: "The Modena Chamber Orchestra",
    credit: "Spring, I. Allegro, Vivaldi, performed by The Modena Chamber Orchestra (public domain)",
    outputName: "ring-escape-12-blossom",
    look: "blossom",
    licence: LICENCE_AT_RENDER,
  },
];

/** The series presets, in the order of the shortlist (01 to 12). */
export const SERIES_PRESETS = PRESETS.filter((p) => /^ring-escape-\d\d-/.test(p.outputName)).map((p) => p.name);

/** The keys a preset may have: labels, credit, output name, look, licence, tuning. Nothing else (tested). */
export const PRESET_KEYS = ["name", "title", "composer", "performer", "credit", "outputName", "look", "licence", "tuning"] as const;

export function findPreset(name: string): Preset {
  const p = PRESETS.find((x) => x.name === name);
  if (!p) throw new Error(`unknown preset "${name}" (known: ${PRESETS.map((x) => x.name).join(", ")})`);
  return p;
}

export function slugOf(text: string): string {
  return (
    text
      .normalize("NFKD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 48) || "track"
  );
}

/** The preset used when none is named: labels from the file name, licence from --licence only. */
export function presetForFile(baseName: string): Preset {
  const stem = baseName.replace(/\.[^.]+$/, "");
  return { name: "custom", title: stem, composer: "", credit: "", outputName: `ring-escape-${slugOf(stem)}`, look: DEFAULT_LOOK, licence: LICENCE_AT_RENDER };
}

export function tuningOf(p: Preset): Tuning {
  return { ...DEFAULT_TUNING, ...p.tuning };
}

/** Problems with a preset entry (empty when it is valid). */
export function presetProblems(p: Preset): string[] {
  const out: string[] = [];
  for (const k of Object.keys(p)) if (!(PRESET_KEYS as readonly string[]).includes(k)) out.push(`${p.name}: unexpected key "${k}"`);
  if (!/^[a-z0-9][a-z0-9-]*$/.test(p.name)) out.push(`${p.name}: name must be lower-case letters, digits and dashes`);
  if (!/^[a-z0-9][a-z0-9-]*$/.test(p.outputName)) out.push(`${p.name}: outputName must be lower-case letters, digits and dashes`);
  if (!p.title.trim()) out.push(`${p.name}: empty title`);
  if (p.name !== "custom" && !p.credit.trim()) out.push(`${p.name}: empty credit line`);
  try {
    findLook(p.look);
  } catch (e) {
    out.push(`${p.name}: ${(e as Error).message}`);
  }
  if (p.licence.kind === "public-domain") {
    if (!/^[0-9a-f]{40}$/.test(p.licence.sha1)) out.push(`${p.name}: sha1 must be 40 lower-case hex digits`);
    if (!/^[\w./-]+\.(md|txt)$/.test(p.licence.file) || p.licence.file.startsWith("/") || p.licence.file.includes(".."))
      out.push(`${p.name}: licence file must be a .md or .txt path inside the repository`);
  }
  const t = tuningOf(p);
  if (!(t.quietGain > 0 && t.quietGain < 1)) out.push(`${p.name}: quietGain must be between 0 and 1`);
  if (!(t.easeSeconds > 0 && t.easeSeconds <= 3)) out.push(`${p.name}: easeSeconds must be in (0, 3]`);
  if (!(t.minSeconds >= 20 && t.minSeconds <= t.targetSeconds && t.targetSeconds <= t.maxSeconds && t.maxSeconds <= 57))
    out.push(`${p.name}: need 20 <= minSeconds <= targetSeconds <= maxSeconds <= 57`);
  if (!(t.buildLookback >= 5 && t.buildLookback <= 120)) out.push(`${p.name}: buildLookback must be 5 to 120 s`);
  return out;
}

export type GateDecision = {
  /** render the master, the upload copy, the preview, the sheet and the cover into the output folder */
  full: boolean;
  /** why, in one line (written into the cue sheet and printed) */
  reason: string;
};

/**
 * The licence gate. `musicSha1` is the SHA-1 of the supplied file; `licenceFile` the file given with
 * --licence (already checked to exist and be non-empty), if any.
 */
export function licenceGate(p: Preset, musicSha1: string, licenceFile: string | null): GateDecision {
  if (p.licence.kind === "public-domain") {
    if (musicSha1 === p.licence.sha1) return { full: true, reason: `public-domain recording (SHA-1 matches; licence note ${p.licence.file})` };
    if (licenceFile) return { full: true, reason: `not the preset's public-domain recording, but a licence was supplied (${licenceFile})` };
    return { full: false, reason: `SHA-1 ${musicSha1} is not the public-domain recording of preset "${p.name}" (${p.licence.sha1}): private preview only` };
  }
  if (licenceFile) return { full: true, reason: `licence supplied (${licenceFile})` };
  return { full: false, reason: "no --licence given for this recording: private preview only" };
}
