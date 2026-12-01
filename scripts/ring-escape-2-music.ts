/**
 * The music of RingEscape2, a public-domain recording (see src/ring-escape-2/music.ts).
 *
 * - decodeRingEscape2Music(): decodes the committed 43 s Opus excerpt into public/generated/ as 48 kHz
 *   stereo 16-bit WAV for the mix (called by scripts/generate-assets.ts; no network).
 * - CLI: re-cuts the committed excerpt from the full recording, after checking its SHA-1:
 *     node --import tsx scripts/ring-escape-2-music.ts <the full FLAC from the Commons page>
 * Both use the ffmpeg that ships with Remotion (`remotion ffmpeg`).
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { MUSIC, MUSIC_EXCERPT_OPUS, MUSIC_EXCERPT_WAV } from "../src/ring-escape-2/music.ts";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export const excerptOpusPath = resolve(root, "public", MUSIC_EXCERPT_OPUS);

function ffmpeg(args: readonly string[]): void {
  const r = spawnSync(resolve(root, "node_modules/.bin/remotion"), ["ffmpeg", "-v", "error", "-y", ...args], { stdio: "inherit" });
  if (r.error) throw r.error;
  if (r.status !== 0) throw new Error(`ffmpeg exited with ${r.status}`);
}

export function decodeRingEscape2Music(): string {
  if (!existsSync(excerptOpusPath)) throw new Error(`missing ${MUSIC_EXCERPT_OPUS}`);
  const out = resolve(root, "public/generated", MUSIC_EXCERPT_WAV);
  mkdirSync(dirname(out), { recursive: true });
  ffmpeg(["-i", excerptOpusPath, "-ac", "2", "-ar", "48000", "-c:a", "pcm_s16le", out]);
  return out;
}

export function cutRingEscape2Excerpt(flacPath: string): string {
  const sha1 = createHash("sha1").update(readFileSync(flacPath)).digest("hex");
  if (sha1 !== MUSIC.sha1) throw new Error(`SHA-1 ${sha1} is not the recording's (${MUSIC.sha1}); get it from ${MUSIC.commonsPage}`);
  mkdirSync(dirname(excerptOpusPath), { recursive: true });
  const from = MUSIC.offsetSeconds;
  const to = MUSIC.offsetSeconds + MUSIC.excerptSeconds;
  ffmpeg([
    "-i",
    flacPath,
    "-af",
    `atrim=start=${from}:end=${to},asetpts=PTS-STARTPTS`,
    "-ac",
    "2",
    "-ar",
    "48000",
    "-c:a",
    "libopus",
    "-b:a",
    "160k",
    "-vbr",
    "on",
    "-application",
    "audio",
    "-map_metadata",
    "-1",
    excerptOpusPath,
  ]);
  return excerptOpusPath;
}

const isMain = Boolean(process.argv[1]) && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const flac = process.argv[2];
  if (!flac) {
    console.error("usage: node --import tsx scripts/ring-escape-2-music.ts <recording.flac>");
    process.exit(2);
  }
  console.log(`wrote ${cutRingEscape2Excerpt(resolve(flac))}`);
}
