/**
 * The recording used by RingEscape2.
 *
 * Chopin, Nocturne in E-flat major, Op. 9 No. 2, played by Frank Lévy, recorded for Musopen's
 * "Set Chopin Free" project. Wikimedia Commons marks the RECORDING itself public domain
 * ({{PD-author|Musopen}}: released into the public domain by its author, worldwide, for any purpose),
 * and the composition is public domain (Chopin died in 1849). No attribution is required; we credit it anyway.
 *
 * Only the 43 s the clip plays is committed, as Opus, with the licence text beside it
 * (public/audio/ring-escape-2/). scripts/ring-escape-2-music.ts cuts it from the full recording and
 * decodes it for the mix at asset time.
 */
export const MUSIC = {
  title: "Nocturne in E-flat major, Op. 9 No. 2",
  composer: "Frédéric Chopin",
  performer: "Frank Lévy (Musopen, Set Chopin Free)",
  licence: "Public domain (recording: PD-author Musopen; composition: PD-old)",
  credit: "Music: Chopin, Nocturne Op. 9 No. 2, played by Frank Lévy (Musopen, public domain)",
  commonsPage: "https://commons.wikimedia.org/wiki/File:Chopin_-_Nocturne_No._2_in_E-flat_major,_Op._9_No._2_(Frank_Levy).flac",
  fileUrl:
    "https://upload.wikimedia.org/wikipedia/commons/8/89/Chopin_-_Nocturne_No._2_in_E-flat_major%2C_Op._9_No._2_%28Frank_Levy%29.flac",
  /** SHA-1 and size of the full recording (FLAC, 96 kHz, 24 bit, 4:31.47) the excerpt is cut from. */
  sha1: "c10c1175bb0955df8083bc1d67c8897114e9baf0",
  bytes: 62508283,
  /**
   * Where the clip starts inside the recording (s), and how much it plays. From 185 s the piece builds
   * through its last return of the theme into the "con forza" climax: the loudest bars of the whole
   * recording come 28.75 to 30 s into the clip (213.75 to 215 s), which is where the seed search puts the
   * biggest run of escapes.
   */
  offsetSeconds: 185.0,
  excerptSeconds: 43.0,
  /** The loudest moment of the excerpt, in clip seconds (RMS peak at 214.0 s of the recording). */
  climaxSeconds: 29.0,
} as const;

/** The committed excerpt, relative to public/ (Opus, 48 kHz stereo). */
export const MUSIC_EXCERPT_OPUS = "audio/ring-escape-2/chopin-op9-no2-frank-levy-185s-228s.opus";
/** The excerpt decoded for the mix, relative to public/generated/ (48 kHz stereo 16-bit WAV, not committed). */
export const MUSIC_EXCERPT_WAV = "ring-escape-2-excerpt.wav";

export type PcmStereo = { left: Float32Array; right: Float32Array; sampleRate: number };

/** Minimal RIFF/WAVE reader for 16-bit PCM, mono or stereo. */
export function readPcm16Wav(bytes: Uint8Array): PcmStereo {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tag = (o: number) => String.fromCharCode(bytes[o], bytes[o + 1], bytes[o + 2], bytes[o + 3]);
  if (tag(0) !== "RIFF" || tag(8) !== "WAVE") throw new Error("not a RIFF/WAVE file");
  let off = 12;
  let channels = 0;
  let sampleRate = 0;
  let bits = 0;
  while (off + 8 <= bytes.length) {
    const id = tag(off);
    const size = view.getUint32(off + 4, true);
    const body = off + 8;
    if (id === "fmt ") {
      const format = view.getUint16(body, true);
      channels = view.getUint16(body + 2, true);
      sampleRate = view.getUint32(body + 4, true);
      bits = view.getUint16(body + 14, true);
      if ((format !== 1 && format !== 0xfffe) || bits !== 16) throw new Error(`unsupported WAV format ${format}/${bits} bit`);
    } else if (id === "data") {
      if (!channels) throw new Error("WAV data before fmt");
      const frames = Math.floor(Math.min(size, bytes.length - body) / (2 * channels));
      const left = new Float32Array(frames);
      const right = new Float32Array(frames);
      for (let i = 0; i < frames; i++) {
        const l = view.getInt16(body + i * 2 * channels, true) / 32768;
        left[i] = l;
        right[i] = channels > 1 ? view.getInt16(body + i * 2 * channels + 2, true) / 32768 : l;
      }
      return { left, right, sampleRate };
    }
    off = body + size + (size % 2);
  }
  throw new Error("WAV has no data chunk");
}
