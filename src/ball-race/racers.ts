/**
 * Ball race: who is racing, in one list. Swap `BALL_RACE_FIELD` for countries or AI agents and nothing else
 * changes (the hook line, labels, results and music all come from here).
 *
 * Every theme is a public-domain or CC0 recording that stays OUTSIDE the repository: the render command
 * (scripts/ball-race.ts) finds `file` inside the music folders it is given and checks the SHA-1 pinned here.
 * Nothing in this file is a machine path.
 */

export type ThemeLicence = "public-domain" | "cc0";

export interface RaceTheme {
  /** "<folder>/<file name>" inside one of the music folders passed to the render command. */
  readonly file: string;
  /** SHA-1 of that exact recording. */
  readonly sha1: string;
  /** Shown on screen next to the leader's name. */
  readonly short: string;
  readonly title: string;
  readonly composer: string;
  readonly performer: string;
  readonly licence: ThemeLicence;
  /** Courtesy credit (none of these licences requires one). */
  readonly credit: string;
  readonly source: string;
  /** Seconds into the recording where the race theme starts (a loud, steady, recognisable stretch). */
  readonly bodyStart: number;
  /** Seconds into the recording where the final chord's attack is (measured); the winner's theme ends on it. */
  readonly finalChord: number;
}

export interface Racer {
  readonly id: string;
  readonly name: string;
  /** Ball and text colour; must read on the dark background. */
  readonly color: string;
  readonly theme: RaceTheme;
}

export interface RaceField {
  /** Plural noun for the hook line: "6 languages. 1 winner." */
  readonly noun: string;
  readonly racers: readonly Racer[];
}

const WILLIAM_TELL: RaceTheme = {
  file: "01-william-tell-finale/Gioachino_Rossini,_William_Tell_Overture_(military_band_version,_2000).ogg",
  sha1: "089b205580fc4ac5844333837bd9784f49811433",
  short: "William Tell Overture",
  title: "William Tell Overture (finale)",
  composer: "Gioachino Rossini",
  performer: "The President's Own United States Marine Band",
  licence: "public-domain",
  credit: "William Tell Overture by Gioachino Rossini, performed by The President's Own United States Marine Band (US government work)",
  source: "https://commons.wikimedia.org/wiki/File:Gioachino_Rossini,_William_Tell_Overture_(military_band_version,_2000).ogg",
  bodyStart: 582.5,
  finalChord: 653.45,
};

const CAN_CAN: RaceTheme = {
  file: "02-can-can-galop-infernal/Offenbach_-_Orpheus_in_the_Underworld_-_Overture.ogg",
  sha1: "1da312628f15b59c8c808fecc382815af0a0e096",
  short: "Can-Can",
  title: "Galop infernal (Can-Can), Orpheus in the Underworld",
  composer: "Jacques Offenbach",
  performer: "Musopen",
  licence: "cc0",
  credit: "Orpheus in the Underworld, Galop infernal, by Jacques Offenbach; recording via Musopen (CC0)",
  source: "https://commons.wikimedia.org/wiki/File:Offenbach_-_Orpheus_in_the_Underworld_-_Overture.ogg",
  bodyStart: 469.0,
  finalChord: 554.75,
};

const BUMBLEBEE: RaceTheme = {
  file: "08-flight-of-the-bumblebee/flight_of_the_bumblebee_2.mp3",
  sha1: "6daa590c0a58680adc8775ebe663792daf64016d",
  short: "Flight of the Bumblebee",
  title: "Flight of the Bumblebee",
  composer: "Nikolai Rimsky-Korsakov",
  performer: 'The U.S. Army Band "Pershing\'s Own"',
  licence: "public-domain",
  credit: 'Flight of the Bumblebee by Nikolai Rimsky-Korsakov, performed by The U.S. Army Band "Pershing\'s Own" (US government work)',
  source: "https://archive.org/details/FlightOfTheBumblebee",
  bodyStart: 0.45,
  finalChord: 72.25,
};

const MOUNTAIN_KING: RaceTheme = {
  file: "07-hall-of-the-mountain-king/Grieg_-_Peer_Gynt_Suite_No._1,_Op._46_-_IV._In_the_Hall_of_the_Mountain_King_(Musopen_Symphony).flac",
  sha1: "7d34c97620149eff83bc14a1e838ef5d8e66746b",
  short: "Hall of the Mountain King",
  title: "In the Hall of the Mountain King (Peer Gynt)",
  composer: "Edvard Grieg",
  performer: "Musopen Symphony Orchestra",
  licence: "public-domain",
  credit: "In the Hall of the Mountain King by Edvard Grieg, performed by the Musopen Symphony Orchestra (public domain)",
  source: "https://commons.wikimedia.org/wiki/File:Grieg_-_Peer_Gynt_Suite_No._1,_Op._46_-_IV._In_the_Hall_of_the_Mountain_King_(Musopen_Symphony).flac",
  bodyStart: 100.1,
  finalChord: 148.3,
};

const RADETZKY: RaceTheme = {
  file: "09-radetzky-march/USMC_Band_-_Radetzky_March.mp3",
  sha1: "bfe8f2080936ac74465a3b33da8d0ace3afa9979",
  short: "Radetzky March",
  title: "Radetzky March",
  composer: "Johann Strauss I",
  performer: "The President's Own United States Marine Band",
  licence: "public-domain",
  credit: "Radetzky March by Johann Strauss I, performed by The President's Own United States Marine Band (US government work)",
  source: "https://commons.wikimedia.org/wiki/File:USMC_Band_-_Radetzky_March.mp3",
  bodyStart: 15.4,
  finalChord: 147.0,
};

const CSARDAS: RaceTheme = {
  file: "11-alt-csardas-monti/USAFB_Czardas.ogg",
  sha1: "b70b11b8eb0bf1112a02e59444b8d09f937537a7",
  short: "Csardas",
  title: "Csardas",
  composer: "Vittorio Monti",
  performer: "United States Air Force Band",
  licence: "public-domain",
  credit: "Csardas by Vittorio Monti, performed by the United States Air Force Band (US government work)",
  source: "https://commons.wikimedia.org/wiki/File:USAFB_Czardas.ogg",
  bodyStart: 63.0,
  finalChord: 194.5,
};

/** Six programming languages, each a ball in its own colour with its own theme. */
export const LANGUAGES_FIELD: RaceField = {
  noun: "languages",
  racers: [
    { id: "python", name: "Python", color: "#4ade80", theme: MOUNTAIN_KING },
    { id: "javascript", name: "JavaScript", color: "#facc15", theme: CAN_CAN },
    { id: "rust", name: "Rust", color: "#fb923c", theme: WILLIAM_TELL },
    { id: "go", name: "Go", color: "#22d3ee", theme: BUMBLEBEE },
    { id: "java", name: "Java", color: "#f43f5e", theme: RADETZKY },
    { id: "cpp", name: "C++", color: "#c084fc", theme: CSARDAS },
  ],
};

export const BALL_RACE_FIELD: RaceField = LANGUAGES_FIELD;

/** "6 languages. 1 winner." */
export function hookLine(field: RaceField = BALL_RACE_FIELD): string {
  return `${field.racers.length} ${field.noun}. 1 winner.`;
}
