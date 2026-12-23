#!/usr/bin/env node
import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runCached } from "./build-templates.mjs";

const SELF = fileURLToPath(import.meta.url);
const ROOT = path.resolve(path.dirname(SELF), "..");

const IO = {
  inputs: ["../../vendor/tzinfo-data/v1.2026.5/lib", "../../scripts/generate-tzinfo-data.ts"],
  outputs: ["dist/tzinfo-data"],
};

function run([name, script]) {
  return new Promise((resolve) => {
    const child = spawn("pnpm", ["-C", `packages/${name}`, script], {
      cwd: ROOT,
      stdio: "inherit",
    });
    child.on("error", (error) => {
      console.error(error.message);
      resolve(1);
    });
    child.on("close", (code) => resolve(code ?? 1));
  });
}

/**
 * Generates `@blazetrails/tzinfo/data`, which `tsc --build` cannot, unless its
 * script, its inputs and what it wrote are unchanged since its last run here.
 *
 * @returns {Promise<number>} the exit code
 */
export function buildTzinfoData(options = {}) {
  return runCached(["tzinfo", "build:data"], options.run ?? run, {
    log: () => {},
    ...options,
    io: IO,
  });
}

if (process.argv[1] === SELF) process.exitCode = await buildTzinfoData();
