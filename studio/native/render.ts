/** Stream one RGBA frame at a time from native Skia into a single-threaded encoder. */
import { spawn } from "node:child_process";
import { writeFile, mkdir, mkdtemp, rename, rm } from "node:fs/promises";
import {
  availableParallelism,
  constants,
  getPriority,
  setPriority,
} from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { once } from "node:events";

process.env.RAYON_NUM_THREADS ??= "1";
process.env.TOKIO_WORKER_THREADS ??= "1";
process.env.UV_THREADPOOL_SIZE ??= "1";
try {
  const nice = constants.priority.PRIORITY_LOW;
  if (getPriority(0) < nice) setPriority(0, nice);
} catch {
  /* Scheduling policy may be managed by the host. */
}

const [slug, output, range, ...extra] = process.argv.slice(2);
if (
  !slug ||
  !output ||
  extra.length ||
  (range && !/^--frames=\d+:\d+$/.test(range))
) {
  throw new Error(
    "Usage: node --import tsx studio/native/render.ts <slug> <output.mp4> [--frames=FIRST:LAST]",
  );
}
const { createCanvas, Path2D } = await import("@napi-rs/canvas");
const { nativeScene } = await import("./scenes.ts");
const { VIDEO } = await import("../../src/settings.ts");
Object.defineProperty(globalThis, "Path2D", {
  value: Path2D,
  configurable: true,
});
const { registerStudioFont } = await import("./font.ts");
registerStudioFont();
const scene = await nativeScene(slug);
const [first, last] = range
  ? range.slice(9).split(":").map(Number)
  : [0, scene.frames - 1];
if (first > last || last >= scene.frames)
  throw new Error(`Frame range must be within 0–${scene.frames - 1}.`);
const target = resolve(output),
  n = last - first + 1;
await mkdir(dirname(target), { recursive: true });
const temporary = await mkdtemp(join(dirname(target), ".native-"));
const movie = join(temporary, basename(target)),
  wav = join(temporary, "score.wav");
const canvas = createCanvas(VIDEO.width, VIDEO.height),
  ctx = canvas.getContext("2d") as unknown as CanvasRenderingContext2D;
let subprocess: ReturnType<typeof spawn> | undefined;
const terminate = () => {
  subprocess?.kill();
  process.exitCode = 130;
};
process.once("SIGINT", terminate);
process.once("SIGTERM", terminate);
try {
  await writeFile(wav, scene.score());
  const args = [
    "-nostdin",
    "-hide_banner",
    "-loglevel",
    "error",
    "-y",
    "-filter_threads",
    "1",
    "-filter_complex_threads",
    "1",
    "-f",
    "rawvideo",
    "-pixel_format",
    "rgba",
    "-video_size",
    `${VIDEO.width}x${VIDEO.height}`,
    "-framerate",
    String(VIDEO.fps),
    "-threads",
    "1",
    "-i",
    "pipe:0",
    "-ss",
    String(first / VIDEO.fps),
    "-threads",
    "1",
    "-i",
    wav,
    "-t",
    String(n / VIDEO.fps),
    "-map",
    "0:v:0",
    "-map",
    "1:a:0",
    "-c:v",
    "libx264",
    "-preset",
    "veryfast",
    "-crf",
    "18",
    "-tune",
    "zerolatency",
    "-threads:v",
    "1",
    "-pix_fmt",
    "yuv420p",
    "-color_primaries",
    "bt709",
    "-color_trc",
    "bt709",
    "-colorspace",
    "bt709",
    "-c:a",
    "aac",
    "-b:a",
    "160k",
    "-threads:a",
    "1",
    "-movflags",
    "+faststart",
    movie,
  ];
  const encoder = spawn(process.env.FFMPEG_BIN || "ffmpeg", args, {
    stdio: ["pipe", "inherit", "inherit"],
  });
  subprocess = encoder;
  const exited = once(encoder, "close");
  exited.catch(() => {});
  encoder.stdin.on("error", () => {}); // Individual write callbacks propagate errors, including early encoder failure.
  console.log(
    `Native ${slug}: ${n} frames, one encoder thread, ${availableParallelism()} available CPUs.`,
  );
  for (let f = first; f <= last; f++) {
    if (process.exitCode === 130) throw new Error("Render interrupted.");
    scene.paint(ctx, f);
    const bytes = canvas.data();
    await new Promise<void>((ok, fail) =>
      encoder.stdin.write(bytes, (error) => (error ? fail(error) : ok())),
    );
    if ((f - first + 1) % 240 === 0)
      console.log(`Rendered ${f - first + 1}/${n}`);
  }
  encoder.stdin.end();
  const [code, signal] = await exited;
  if (code !== 0) throw new Error(`FFmpeg exited ${code ?? signal}.`);
  await rename(movie, target);
  console.log(target);
} finally {
  if (
    subprocess &&
    subprocess.exitCode === null &&
    subprocess.signalCode === null
  )
    subprocess.kill();
  process.removeListener("SIGINT", terminate);
  process.removeListener("SIGTERM", terminate);
  await rm(temporary, { force: true, recursive: true });
}
