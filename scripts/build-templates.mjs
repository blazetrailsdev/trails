#!/usr/bin/env node
import { fork, spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import { availableParallelism } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SELF = fileURLToPath(import.meta.url);
const PACKAGES = path.resolve(path.dirname(SELF), "../packages");
const MAX_JOBS = 4;

/** `[package, script]`, the longest first. */
export const STEPS = [
  ["actionpack", "build:templates"],
  ["trailties", "build:templates"],
  ["devise", "build:templates"],
  ["actiontext", "build:templates"],
  ["actionmailbox", "build:templates"],
  ["turbo", "build:templates"],
  ["lexxy", "build:templates"],
  ["stimulus", "build:templates"],
  ["solid-queue", "build:templates"],
  ["solid-cable", "build:templates"],
  ["jbuilder", "build:templates"],
  ["solid-cache", "build:templates"],
  ["responders", "build:templates"],
  ["activestorage", "build:templates"],
  ["mail", "build:values"],
  ["mini-mime", "build:db"],
];

function shell(command, cwd) {
  return new Promise((resolve) => {
    const bin = path.join(cwd, "node_modules/.bin");
    const child = spawn(command, {
      cwd,
      shell: true,
      stdio: ["ignore", "inherit", "inherit"],
      env: { ...process.env, PATH: `${bin}${path.delimiter}${process.env.PATH}` },
    });
    child.on("error", () => resolve(1));
    child.on("close", (code) => resolve(code ?? 1));
  });
}

/**
 * Runs, after `tsc --build`, each package's script that puts templates and data
 * files in its `dist/`. No package's script reads a file another one writes, so
 * the packages go to a few worker processes, the longest first.
 *
 * Most of a `trails-tsc-views` run is start-up: loading the compiler, and
 * parsing the declaration files every view imports. So a worker runs the script
 * from the package's manifest command by command, and runs `trails-tsc-views`
 * itself, keeping both between packages. `pnpm -C packages/<name> <script>`
 * does the same work alone.
 *
 * This runs `script` as a shell would run its `&&` list.
 *
 * @param {string} script
 * @param {(command: string) => Promise<number>} sh
 * @param {(argv: string[]) => Promise<number>} views `trails-tsc-views`, in this process
 * @returns {Promise<number>} the first non-zero exit code, or 0
 */
export async function runScript(script, sh, views) {
  for (const command of script.split(" && ")) {
    const [bin, ...argv] = command.split(" ");
    const code = bin === "trails-tsc-views" ? await views(argv) : await sh(command);
    if (code !== 0) return code;
  }
  return 0;
}

/**
 * Gives each step to the next free worker.
 *
 * @param {string[][]} steps
 * @param {{ run(step: string[]): Promise<number> }[]} workers
 * @returns {Promise<string[]>} the failed steps, as `<package> <script>`
 */
export async function runSteps(steps, workers, log = console.log) {
  const queue = [...steps];
  const failed = [];
  await Promise.all(
    workers.map(async (worker) => {
      for (let step = queue.shift(); step; step = queue.shift()) {
        const start = performance.now();
        const code = await worker.run(step);
        log(`${step.join(" ")}: ${((performance.now() - start) / 1000).toFixed(1)}s`);
        if (code !== 0) failed.push(step.join(" "));
      }
    }),
  );
  return failed;
}

/**
 * A child process that runs one step at a time. A child that exits during a
 * step fails that step alone: the next one gets a new child.
 *
 * @param {string} [file] the module the child runs
 */
export function startWorker(file = SELF) {
  let child = null;
  return {
    run: (step) =>
      new Promise((resolve) => {
        child ??= fork(file, ["--worker"]);
        const current = child;
        const exited = (code, signal) => {
          console.error(`${step.join(" ")}: its worker exited with ${signal ?? code}`);
          child = null;
          resolve(1);
        };
        current.once("exit", exited);
        current.once("message", (code) => {
          current.off("exit", exited);
          resolve(code);
        });
        current.send(step, () => {});
      }),
    stop: () => child?.connected && child.disconnect(),
  };
}

async function runStep([name, script], sourceFiles) {
  const cwd = path.join(PACKAGES, name);
  const manifest = JSON.parse(await readFile(path.join(cwd, "package.json"), "utf8"));
  process.chdir(cwd);
  return runScript(
    manifest.scripts[script],
    (command) => shell(command, cwd),
    async (argv) => {
      const { runCli } = await import("../packages/trails-tsc/dist/cli.js");
      return runCli(argv, { sourceFiles });
    },
  );
}

if (process.argv[1] === SELF) {
  if (process.argv[2] === "--worker") {
    const sourceFiles = new Map();
    process.on("disconnect", () => process.exit());
    process.on("message", (step) => {
      runStep(step, sourceFiles)
        .catch((error) => (console.error(error), 1))
        .then((code) => process.send(code));
    });
  } else {
    const start = performance.now();
    const jobs = Math.min(MAX_JOBS, availableParallelism());
    const workers = Array.from({ length: jobs }, () => startWorker());
    const failed = await runSteps(STEPS, workers);
    for (const worker of workers) worker.stop();
    console.log(`template steps: ${((performance.now() - start) / 1000).toFixed(1)}s`);
    for (const step of failed) console.error(`build failed: packages/${step}`);
    if (failed.length > 0) process.exitCode = 1;
  }
}
