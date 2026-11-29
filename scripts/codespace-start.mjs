import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = resolve(fileURLToPath(new URL("..", import.meta.url)));

function commandExists(cmd) {
  const probe = spawnSync("which", [cmd], { stdio: "ignore" });
  return probe.status === 0;
}

const onlyTarget = process.argv[2];
const assetArgs = ["--import", "tsx", "scripts/generate-assets.ts"];
if (onlyTarget) assetArgs.push("--only", onlyTarget);

console.log(
  onlyTarget
    ? `[codespace] Synthesizing audio assets matching "${onlyTarget}"...`
    : "[codespace] Synthesizing deterministic audio assets...",
);
const assetRun = spawnSync(process.execPath, assetArgs, {
  cwd: rootDir,
  stdio: "inherit",
  env: process.env,
});
if (assetRun.status !== 0) {
  process.exit(assetRun.status ?? 1);
}

if (commandExists("oyren")) {
  console.log('[codespace] Exposing port 3000 via `oyren route add / 3000 "Animation Studio"`...');
  spawnSync("oyren", ["route", "add", "/", "3000", "Animation Studio"], {
    cwd: rootDir,
    stdio: "inherit",
    env: process.env,
  });
} else {
  console.log("[codespace] Starting Remotion Studio on http://localhost:3000 (use `oyren route add / 3000` inside an Oyren Codespace).");
}

const require = createRequire(import.meta.url);
const remotionCli = join(dirname(require.resolve("@remotion/cli/package.json")), "remotion-cli.js");
const studio = spawnSync(
  process.execPath,
  [remotionCli, "studio", "src/index.ts", "--port=3000"],
  { cwd: rootDir, stdio: "inherit", env: process.env },
);
if (studio.error) throw studio.error;
process.exitCode = studio.status ?? 1;
