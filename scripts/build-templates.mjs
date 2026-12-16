#!/usr/bin/env node
import { fork, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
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

const VIEWS = ["tsconfig.tsbuildinfo", "../trails-tsc/tsconfig.tsbuildinfo"];

/**
 * What each step reads and writes, relative to its package. A step whose
 * `inputs` hash to what its last successful run stored, and whose `outputs`
 * all exist, is skipped. A step that runs `trails-tsc-views` also reads the
 * declarations its views type-check against and the compiler itself, so it
 * takes the package's and trails-tsc's `tsc --build` info files, which change
 * whenever a file in either program does. The package script is always an
 * input.
 */
export const IO = {
  "actionpack build:templates": {
    inputs: [
      "lib/action-dispatch/journey/visualizer",
      "lib/action-dispatch/middleware/templates",
      ...VIEWS,
    ],
    outputs: [
      "dist/action-dispatch/journey/visualizer",
      "dist/action-dispatch/middleware/templates",
    ],
  },
  "trailties build:templates": {
    inputs: ["lib/generators", "lib/commands", "lib/templates", ...VIEWS],
    outputs: ["dist/generators", "dist/commands/test/USAGE", "dist/templates"],
  },
  "devise build:templates": {
    inputs: ["app/views", "lib/generators", "lib/config/locales/en.ts", ...VIEWS],
    outputs: ["dist/app/views", "dist/generators", "dist/config/locales/en.ts"],
  },
  "actiontext build:templates": {
    inputs: ["app/views", "lib/generators", "lib/trails/generators", ...VIEWS],
    outputs: [
      "dist/app/views",
      "dist/generators/action-text/install/templates",
      "dist/trails/generators/test-unit/install/templates",
    ],
  },
  "actionmailbox build:templates": {
    inputs: ["app/views", "lib/trails/generators", ...VIEWS],
    outputs: ["dist/app/views", "dist/trails/generators"],
  },
  "turbo build:templates": { inputs: ["app/views", ...VIEWS], outputs: ["dist/app/views"] },
  "lexxy build:templates": { inputs: ["app/views", ...VIEWS], outputs: ["dist/app/views"] },
  "stimulus build:templates": {
    inputs: ["lib/install/app", "lib/generators", ...VIEWS],
    outputs: ["dist/install/app", "dist/generators"],
  },
  "solid-queue build:templates": {
    inputs: ["lib/generators/solid-queue", ...VIEWS],
    outputs: [
      "dist/generators/solid-queue/install/templates",
      "dist/generators/solid-queue/update/templates",
    ],
  },
  "solid-cable build:templates": {
    inputs: ["lib/generators/solid-cable", ...VIEWS],
    outputs: [
      "dist/generators/solid-cable/install/templates",
      "dist/generators/solid-cable/update/templates",
    ],
  },
  "jbuilder build:templates": {
    inputs: ["lib/generators", ...VIEWS],
    outputs: ["dist/generators"],
  },
  "solid-cache build:templates": {
    inputs: ["lib/generators/solid-cache/install/templates", ...VIEWS],
    outputs: ["dist/generators/solid-cache/install/templates"],
  },
  "responders build:templates": {
    inputs: ["lib/generators", "lib/responders/locales/en.ts", ...VIEWS],
    outputs: ["dist/generators", "dist/responders/locales/en.ts"],
  },
  "activestorage build:templates": { inputs: ["lib/image-magick"], outputs: ["dist/image-magick"] },
  "mail build:values": {
    inputs: ["lib/values/unicode_tables.dat"],
    outputs: ["dist/values/unicode_tables.dat"],
  },
  "mini-mime build:db": { inputs: ["lib/db"], outputs: ["dist/db"] },
};

const STAMPS = path.resolve(PACKAGES, "../node_modules/.cache/build-templates");

async function hashInto(hash, root, rel) {
  const file = path.join(root, rel);
  let info;
  try {
    info = await stat(file);
  } catch {
    hash.update(`missing ${rel}\0`);
    return;
  }
  if (info.isDirectory()) {
    for (const name of (await readdir(file)).sort()) await hashInto(hash, root, `${rel}/${name}`);
  } else {
    hash
      .update(`${rel}\0`)
      .update(await readFile(file))
      .update("\0");
  }
}

/**
 * The content hash of a step's declared inputs and its script, or null when
 * one of its outputs is missing.
 *
 * @param {string[]} step
 * @param {string} [packages]
 */
export async function inputsHash([name, script], packages = PACKAGES) {
  const cwd = path.join(packages, name);
  const io = IO[`${name} ${script}`];
  const manifest = JSON.parse(await readFile(path.join(cwd, "package.json"), "utf8"));
  for (const out of io.outputs) {
    try {
      await stat(path.join(cwd, out));
    } catch {
      return null;
    }
  }
  const hash = createHash("sha256").update(`${manifest.scripts[script]}\0`);
  for (const rel of io.inputs) await hashInto(hash, cwd, rel);
  return hash.digest("hex");
}

/**
 * Runs `run(step)` unless the step's inputs are unchanged since its last
 * success. A failed run drops the stamp, so the next build retries it.
 *
 * @param {string[]} step
 * @param {(step: string[]) => Promise<number>} run
 */
export async function runCached(
  step,
  run,
  { packages = PACKAGES, stamps = STAMPS, log = console.log } = {},
) {
  const stamp = path.join(stamps, step.join("-").replace(/[/:]/g, "-"));
  const before = await inputsHash(step, packages);
  if (before !== null && (await readFile(stamp, "utf8").catch(() => null)) === before) {
    log(`${step.join(" ")}: unchanged`);
    return 0;
  }
  await rm(stamp, { force: true });
  const code = await run(step);
  if (code !== 0) return code;
  const after = await inputsHash(step, packages);
  if (after !== null) {
    await mkdir(stamps, { recursive: true });
    await writeFile(stamp, after);
  }
  return 0;
}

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
    const workers = Array.from({ length: jobs }, () => {
      const worker = startWorker();
      return { run: (step) => runCached(step, worker.run), stop: worker.stop };
    });
    const failed = await runSteps(STEPS, workers);
    for (const worker of workers) worker.stop();
    console.log(`template steps: ${((performance.now() - start) / 1000).toFixed(1)}s`);
    for (const step of failed) console.error(`build failed: packages/${step}`);
    if (failed.length > 0) process.exitCode = 1;
  }
}
