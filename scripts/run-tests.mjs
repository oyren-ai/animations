import { spawnSync } from "node:child_process";
import { readdirSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = resolve(fileURLToPath(new URL("..", import.meta.url)));

/** Recursively discover all `*.test.ts` files in deterministic sorted POSIX order. */
export function discoverTestFiles(searchRoots = ["src", "scripts", "studio"]) {
  const found = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.name.startsWith(".") || entry.name === "node_modules") continue;
      const full = join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else if (entry.isFile() && entry.name.endsWith(".test.ts")) {
        found.push(relative(rootDir, full).split("\\").join("/"));
      }
    }
  };
  for (const rel of searchRoots) {
    walk(join(rootDir, rel));
  }
  return found.sort();
}

const isMain =
  Boolean(process.argv[1]) &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  const filters = process.argv.slice(2).map((arg) => arg.toLowerCase());
  const allFiles = discoverTestFiles();
  const files =
    filters.length === 0
      ? allFiles
      : allFiles.filter((file) => filters.some((f) => file.toLowerCase().includes(f)));

  if (files.length === 0) {
    console.error(`No test files matched filter(s): ${filters.join(", ")}`);
    process.exit(1);
  }

  const result = spawnSync(
    process.execPath,
    ["--import", "tsx", "--test", "--test-concurrency=1", ...files],
    { cwd: rootDir, stdio: "inherit", env: process.env },
  );
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
}
